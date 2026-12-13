import { app, BrowserWindow, ipcMain, safeStorage, shell } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "fs";
import path from "path";
import { LunaClient, type LunaEvent } from "./luna.js";
import { discoverTvs, probePort } from "./discover.js";
import { TvSsh } from "./ssh.js";
import type { Settings, TvStatus } from "../src/shared/types.js";

const SETTINGS_PATH = path.join(app.getPath("userData"), "settings.json");
const SECRETS_PATH = path.join(app.getPath("userData"), "secrets.json");

const DEFAULT_SETTINGS: Settings = { host: "", clientKey: "", sshUser: "root", sshPass: "" };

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
  if (s.clientKey) writeSecret("clientKey", s.clientKey);
  if (s.sshPass) writeSecret("sshPass", s.sshPass);
  const copy = { ...s, clientKey: "", sshPass: "" };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(copy, null, 2));
};

let win: BrowserWindow | null = null;
let settings = loadSettings();
let luna: LunaClient | null = null;
const ssh = new TvSsh();

const status: TvStatus = { state: "disconnected", ssh: { available: false, connected: false } };

const pushStatus = (patch: Partial<TvStatus> = {}) => {
  Object.assign(status, patch);
  win?.webContents.send("tv:status", status);
};

const pushEvent = (e: LunaEvent) => {
  if (e.kind === "state") {
    pushStatus({ state: e.state === "error" ? "error" : e.state, error: e.error });
  } else if (e.kind === "paired") {
    settings.clientKey = e.clientKey;
    saveSettings(settings);
  } else if (e.kind === "foreground") {
    pushStatus({ foregroundApp: e.appId });
  }
};

const connectTv = async (host?: string): Promise<void> => {
  const target = host ?? settings.host;
  if (!target) throw new Error("no host configured");
  settings.host = target;
  saveSettings(settings);
  luna ??= new LunaClient(pushEvent);
  luna.connect(target, settings.clientKey);
  // Root probe in background — SSH is only there on rooted TVs.
  probePort(target, 22).then(async (up) => {
    status.ssh = { connected: false, ...status.ssh, available: up };
    if (up && settings.sshPass) {
      try { await ssh.connect(target, settings.sshUser, settings.sshPass); status.ssh = { available: true, connected: true }; }
      catch { status.ssh = { available: true, connected: false }; }
    }
    pushStatus();
  });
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

  ipcMain.handle("ssh:connect", async (_e, user: string, pass: string) => {
    settings.sshUser = user; settings.sshPass = pass; saveSettings(settings);
    await ssh.connect(settings.host, user, pass);
    status.ssh = { available: true, connected: true };
    pushStatus();
  });
  ipcMain.handle("ssh:exec", async (_e, cmd: string) => ssh.exec(cmd));

  win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 560,
    backgroundColor: "#0a0a0a",
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.NODE_ENV === "development") {
    win.loadURL("http://localhost:5175");
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }

  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });

  if (settings.host) connectTv().catch(() => {});
});

app.on("window-all-closed", () => {
  luna?.disconnect();
  ssh.disconnect();
  if (process.platform !== "darwin") app.quit();
});
