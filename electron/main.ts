import { app, BrowserWindow, ipcMain, safeStorage, shell } from "electron";
import { autoUpdater } from "electron-updater";
import { spawn, spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { LunaClient, type LunaEvent } from "./luna.js";
import { discoverTvs, probePort } from "./discover.js";
import { TvSsh } from "./ssh.js";
import { TvTelnet } from "./telnet.js";
import { runSlopbro } from "./slopbro.js";
import { glasshouseStatus, installGlasshouse, latestGlasshouse, openGlasshouse, uninstallGlasshouse } from "./glasshouse.js";
import type { Settings, TvStatus } from "../src/shared/types.js";

const SETTINGS_PATH = path.join(app.getPath("userData"), "settings.json");
const SECRETS_PATH = path.join(app.getPath("userData"), "secrets.json");

const DEFAULT_SETTINGS: Settings = { host: "", clientKey: "", sshUser: "root", sshPass: "", appliedOps: [] };

const readSecrets = (): Record<string, string> => {
  try { return JSON.parse(fs.readFileSync(SECRETS_PATH, "utf8")); } catch { return {}; }
};
const readSecret = (name: string): string =>
  safeStorage.isEncryptionAvailable()
    ? (() => { const v = readSecrets()[name]; return v ? safeStorage.decryptString(Buffer.from(v, "base64")) : ""; })()
    : "";
const writeSecret = (name: string, value: string) => {
  if (!safeStorage.isEncryptionAvailable()) return;
  fs.writeFileSync(SECRETS_PATH, JSON.stringify({ ...readSecrets(), [name]: safeStorage.encryptString(value).toString("base64") }, null, 2));
};

const loadSettings = (): Settings => {
  let s: Settings;
  try { s = { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf8")) }; }
  catch { s = { ...DEFAULT_SETTINGS }; }
  s.clientKey = s.clientKey || readSecret("clientKey");
  s.sshPass = s.sshPass || readSecret("sshPass");
  return s;
};
const saveSettings = (s: Settings) => {
  if (s.sshPass) writeSecret("sshPass", s.sshPass);
  const copy = { ...s, sshPass: "" };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(copy, null, 2));
};

let win: BrowserWindow | null = null;
let settings = loadSettings();
let luna: LunaClient | null = null;
const ssh = new TvSsh();
const telnet = new TvTelnet();

const status: TvStatus = { state: "disconnected", ssh: { available: false, connected: false } };

const pushStatus = (patch: Partial<TvStatus> = {}) => {
  Object.assign(status, patch);
  win?.webContents.send("tv:status", status);
};

const pushEvent = (e: LunaEvent) => {
  if (e.kind === "state") {
    pushStatus({ state: e.state === "error" ? "error" : e.state, error: e.error });
    if (e.state === "connected" && luna) {
      fetchInfo();
      probeRoots();
    }
  } else if (e.kind === "paired") {
    settings.clientKey = e.clientKey;
    saveSettings(settings);
  } else if (e.kind === "foreground") {
    pushStatus({ foregroundApp: e.appId });
  }
};

// Root probe — SSH on :22 (hbchannel/devmode) or the loginless root telnet
// on :23 that SlopBro-style exploits leave open. Re-run periodically while
// connected: telnetd can come up after the webOS services.
const shellExec = (cmd: string, timeoutMs?: number) => ssh.exec(cmd, timeoutMs).catch(() => telnet.exec(cmd, timeoutMs).catch((e) => {
  status.ssh = { available: true, connected: false };
  pushStatus();
  throw e;
}));

const fetchInfo = async () => {
  const si = (await luna?.getSystemInfo().catch(() => ({}))) as Record<string, unknown>;
  let w: Record<string, unknown> = {};
  if (status.ssh?.connected) {
    const grab = async (cmd: string, key: string) => {
      const r = await shellExec(cmd).catch(() => null);
      const out = r?.stdout ?? "";
      for (const m of out.matchAll(/\{[^{}]*\}|\{[\s\S]*?\n\}/g)) {
        try { const j = JSON.parse(m[0]); if (key in j) return j; } catch { /* next candidate */ }
      }
      return {};
    };
    const sw = await grab(`luna-send -n 1 'luna://com.webos.service.update/getCurrentSWInformation' '{}'`, "returnValue");
    const nyx = await grab(`cat /var/run/nyx/device_info.json`, "serial_number");
    w = { ...sw, serialNumber: nyx.serial_number, modelName: nyx.product_id };
  }
  const ver = String(w.product_name ?? "").replace(/^webOSTV\s*/i, "")
    || (w.major_ver && w.minor_ver ? `${w.major_ver}.${w.minor_ver}` : undefined);
  pushStatus({ info: {
    modelName: (si.modelName ?? w.modelName) as string | undefined,
    version: ver,
    serialNumber: w.serialNumber as string | undefined,
  } });
};

const probeRoots = () => {
  const target = settings.host;
  if (!target || status.state !== "connected") return;
  probePort(target, 22).then(async (up) => {
    status.ssh = { connected: false, ...status.ssh, available: up };
    if (up && settings.sshPass) {
      try { await ssh.connect(target, settings.sshUser, settings.sshPass); status.ssh = { available: true, connected: true }; fetchInfo(); }
      catch { status.ssh = { available: true, connected: false }; }
    }
    pushStatus();
  });
  probePort(target, 23).then(async (up) => {
    if (!up || status.ssh?.connected) return;
    try {
      await telnet.connect(target);
      status.ssh = { available: true, connected: true };
      fetchInfo();
    } catch {
      status.ssh = { available: true, connected: false };
    }
    pushStatus();
  });
};
setInterval(() => { if (status.state === "connected" && !status.ssh?.connected) probeRoots(); }, 15000);

const connectTv = async (host?: string): Promise<void> => {
  const target = host ?? settings.host;
  if (!target) throw new Error("no host configured");
  settings.host = target;
  saveSettings(settings);
  luna ??= new LunaClient(pushEvent);
  luna.connect(target, settings.clientKey);
  probeRoots();
};

const call = <T extends unknown[]>(fn: (l: LunaClient, ...a: T) => Promise<unknown>) =>
  async (_e: unknown, ...args: T) => {
    if (!luna) throw new Error("not connected");
    return fn(luna, ...args);
  };

app.whenReady().then(() => {
  ipcMain.handle("tv:discover", () => discoverTvs());
  ipcMain.handle("tv:connect", (_e, host?: string) => connectTv(host));
  ipcMain.handle("tv:disconnect", () => { luna?.disconnect(); pushStatus({ state: "disconnected" }); });
  ipcMain.handle("tv:getStatus", () => status);
  ipcMain.handle("tv:getSettings", () => ({ ...settings, clientKey: "", sshPass: settings.sshPass ? "••••••" : "" }));
  ipcMain.handle("tv:saveSettings", (_e, s: Settings) => { settings = { ...settings, ...s }; saveSettings(settings); });
  ipcMain.handle("tv:forgetPairing", () => { settings.clientKey = ""; saveSettings(settings); });

  ipcMain.handle("tv:systemInfo", call((l) => l.getSystemInfo()));
  ipcMain.handle("tv:launchPoints", call((l) => l.getLaunchPoints()));
  ipcMain.handle("tv:launch", call((l, id: string) => l.launch(id)));
  ipcMain.handle("tv:close", call((l, id: string) => l.close(id)));
  ipcMain.handle("tv:getVolume", call((l) => l.getVolume()));
  ipcMain.handle("tv:setVolume", call((l, v: number) => l.setVolume(v)));
  ipcMain.handle("tv:volumeUp", call((l) => l.volumeUp()));
  ipcMain.handle("tv:volumeDown", call((l) => l.volumeDown()));
  ipcMain.handle("tv:setMute", call((l, m: boolean) => l.setMute(m)));
  ipcMain.handle("tv:inputs", call((l) => l.getExternalInputList()));
  ipcMain.handle("tv:switchInput", call((l, id: string) => l.switchInput(id)));
  ipcMain.handle("tv:turnOff", call((l) => l.turnOff()));
  ipcMain.handle("tv:toast", call((l, msg: string) => l.toast(msg)));
  ipcMain.handle("tv:foregroundApp", call((l) => l.getForegroundApp()));
  ipcMain.handle("tv:button", call((l, name: string) => l.sendButton(name)));
  ipcMain.handle("tv:media", call((l, op: "play" | "pause" | "stop") =>
    op === "play" ? l.mediaPlay() : op === "pause" ? l.mediaPause() : l.mediaStop()));
  ipcMain.handle("tv:channelUp", call((l) => l.channelUp()));
  ipcMain.handle("tv:channelDown", call((l) => l.channelDown()));

  ipcMain.handle("tv:root", async () => {
    if (!luna) throw new Error("not connected");
    return runSlopbro(luna, settings.host, (line) => win?.webContents.send("tv:rootLog", line));
  });
  ipcMain.handle("ssh:probe", () => { probeRoots(); return true; });
  ipcMain.handle("gh:status", async () => {
    if (!status.ssh?.connected) throw new Error("root channel not connected");
    return glasshouseStatus(shellExec);
  });
  ipcMain.handle("gh:install", async () => {
    if (!status.ssh?.connected) throw new Error("root channel not connected");
    return installGlasshouse(settings.host, shellExec, (line) => win?.webContents.send("tv:ghLog", line));
  });
  ipcMain.handle("gh:open", () => { if (!settings.host) throw new Error("not connected"); openGlasshouse(settings.host); return true; });
  ipcMain.handle("gh:latest", () => latestGlasshouse());
  ipcMain.handle("gh:uninstall", async () => {
    if (!status.ssh?.connected) throw new Error("root channel not connected");
    return uninstallGlasshouse(shellExec, (line) => win?.webContents.send("tv:ghLog", line));
  });
  ipcMain.handle("ops:applied", () => settings.appliedOps ?? []);
  ipcMain.handle("ops:mark", (_e, id: string, on: boolean) => {
    const s = new Set(settings.appliedOps ?? []);
    if (on) s.add(id); else s.delete(id);
    settings.appliedOps = [...s];
    saveSettings(settings);
    return true;
  });
  ipcMain.handle("ssh:connect", async (_e, user: string, pass: string) => {
    settings.sshUser = user; settings.sshPass = pass; saveSettings(settings);
    await ssh.connect(settings.host, user, pass);
    status.ssh = { available: true, connected: true };
    pushStatus();
  });
  ipcMain.handle("ssh:exec", (_e, cmd: string) => shellExec(cmd));

  win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 560,
    backgroundColor: "#0d1620",
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  });

  if (process.env.NODE_ENV === "development") {
    win.loadURL("http://localhost:5175");
  } else {
    win.loadFile(path.join(__dirname, "../../dist/index.html"));
    autoUpdater.autoDownload = false;
    const updLog = (m: string) => { try { fs.appendFileSync(path.join(app.getPath("userData"), "updater.log"), `${new Date().toISOString()} ${m}\n`); } catch {} };
    autoUpdater.on("download-progress", (p) => win?.webContents.send("update:event", { type: "progress", percent: Math.round(p.percent) }));
    autoUpdater.on("update-downloaded", (i) => { updLog(`downloaded ${i?.version}`); win?.webContents.send("update:event", { type: "downloaded" }); });
    autoUpdater.on("error", (e) => { updLog(`error: ${e?.stack ?? e}`); win?.webContents.send("update:event", { type: "error", error: String(e?.message ?? e) }); });

    const checkForUpdates = async () => {
      try {
        const res = await fetch("https://api.github.com/repos/huchukato/ForgeWebOS/releases/latest", {
          headers: { "User-Agent": "ForgeWebOS" },
        });
        if (!res.ok) return { error: `HTTP ${res.status}` };
        const rel = await res.json();
        const latest = String(rel.tag_name ?? "").replace(/^v/, "");
        const current = app.getVersion();
        const a = latest.split(".").map(Number), b = current.split(".").map(Number);
        const newer = (() => { for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return false; })();
        if (!latest || !newer) return { upToDate: true, current, latest };
        const pick = (re: RegExp) =>
          (rel.assets ?? []).find((x: { name: string }) => re.test(x.name))?.browser_download_url;
        const downloadUrl =
          process.platform === "darwin" ? pick(/\.dmg$/)
          : process.platform === "win32" ? pick(/\.exe$/)
          : pick(/\.AppImage$/) ?? pick(/\.deb$/);
        const zipUrl = process.platform === "darwin" ? (pick(/arm64-mac\.zip$/) ?? pick(/\.zip$/)) : undefined;
        return {
          upToDate: false,
          current,
          latest,
          releaseUrl: rel.html_url,
          downloadUrl,
          zipUrl,
          notes: String(rel.body ?? "").slice(0, 600),
        };
      } catch (e) {
        return { error: String(e) };
      }
    };

    ipcMain.handle("update:check", async () => {
      const manual = await checkForUpdates();
      if (!app.isPackaged || manual.upToDate || manual.error) return manual;
      if (process.platform === "darwin") return manual.zipUrl ? { ...manual, auto: true } : manual;
      const canAuto = process.platform !== "linux" || !!process.env.APPIMAGE;
      if (!canAuto) return manual;
      try {
        const r = await autoUpdater.checkForUpdates();
        return r ? { ...manual, auto: true } : manual;
      } catch {
        return manual;
      }
    });

    ipcMain.handle("update:download", async (_e, args?: { zipUrl?: string }) => {
      if (process.platform === "darwin") {
        try {
          if (!args?.zipUrl) return { ok: false, error: "no update archive" };
          const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forgewebos-update-"));
          const zipPath = path.join(dir, "update.zip");
          const res = await fetch(args.zipUrl, { redirect: "follow" });
          if (!res.ok || !res.body) return { ok: false, error: `HTTP ${res.status}` };
          const total = Number(res.headers.get("content-length")) || 0;
          const fd = fs.openSync(zipPath, "w");
          let got = 0;
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            fs.writeSync(fd, value);
            got += value.length;
            if (total) win?.webContents.send("update:event", { type: "progress", percent: Math.round((got / total) * 100) });
          }
          fs.closeSync(fd);
          const ex = spawnSync("ditto", ["-x", "-k", zipPath, dir], { encoding: "utf8" });
          fs.unlinkSync(zipPath);
          const entries = fs.readdirSync(dir).filter((n) => n.endsWith(".app"));
          if (ex.status !== 0 || entries.length !== 1) return { ok: false, error: ex.stderr || "extract failed" };
          return { ok: true, newApp: path.join(dir, entries[0]) };
        } catch (e) { return { ok: false, error: String(e) }; }
      }
      try { await autoUpdater.downloadUpdate(); return { ok: true }; }
      catch (e) { return { ok: false, error: String(e) }; }
    });

    ipcMain.handle("update:install", (_e, args?: { newApp?: string }) => {
      if (process.platform === "darwin" && args?.newApp) {
        const target = path.resolve(path.dirname(process.execPath), "..", "..");
        const tmp = path.dirname(args.newApp);
        const sh = path.join(os.tmpdir(), `forgewebos-update-${process.pid}.sh`);
        fs.writeFileSync(sh, [
          "#!/bin/bash",
          `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done`,
          `rm -rf "${target}"`,
          `ditto "${args.newApp}" "${target}" && open "${target}"`,
          `rm -rf "${tmp}" "${sh}"`,
        ].join("\n"), { mode: 0o755 });
        spawn("/bin/bash", [sh], { detached: true, stdio: "ignore" }).unref();
        app.quit();
        return;
      }
      autoUpdater.quitAndInstall();
    });
    ipcMain.on("update:open", (_e, url) => {
      if (typeof url === "string" && url.startsWith("https://")) shell.openExternal(url);
    });
  }

  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });

  if (settings.host) connectTv().catch(() => {});
});

app.on("window-all-closed", () => {
  luna?.disconnect();
  ssh.disconnect();
  if (process.platform !== "darwin") app.quit();
});
