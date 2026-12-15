import https from "https";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { execFile } from "child_process";
import { shell } from "electron";
import type { RootProgress } from "./slopbro.js";

// Glasshouse (github.com/rorygallagher2024/glasshouse, MIT) — server + dashboard
// for rooted webOS TVs. ForgeWebOS roots the TV and installs Glasshouse from the
// upstream release IPK, pushed over the root shell the same way upstream's
// deploy.sh --telnet does (bundle as base64, unpacked on the TV).

const REPO = "rorygallagher2024/glasshouse";
const APP_ID = "io.github.rorygallagher2024.lg-webos-dashboard";
const SERVER_DIR = "/var/lib/tvweb";
const STAGE = "/var/lib/tvweb/.deploy";
const BOOT_HOOK = "/var/lib/webosbrew/init.d/50-tvweb";
const CHUNK = 300_000; // raw bytes per telnet round-trip; multiple of 3 so each piece is valid base64

export type ShellExec = (cmd: string, timeoutMs?: number) => Promise<{ code: number; stdout: string; stderr: string }>;

const ghApi = (p: string): Promise<Record<string, unknown>> =>
  new Promise((resolve, reject) => {
    https.get(`https://api.github.com${p}`, { headers: { "user-agent": "ForgeWebOS", accept: "application/vnd.github+json" } },
      (res) => {
        if (res.statusCode !== 200) { res.resume(); return reject(new Error(`GitHub API ${res.statusCode}`)); }
        let raw = "";
        res.on("data", (d) => (raw += d));
        res.on("end", () => { try { resolve(JSON.parse(raw)); } catch (e) { reject(e); } });
      }).on("error", reject);
  });

const download = (url: string, dest: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const get = (u: string) => {
      https.get(u, { headers: { "user-agent": "ForgeWebOS" } }, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume(); return get(res.headers.location);
        }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error(`download ${res.statusCode}`)); }
        const out = fs.createWriteStream(dest);
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve()));
        out.on("error", reject);
      }).on("error", reject);
    };
    get(url);
  });

const run = (cmd: string, args: string[], cwd?: string): Promise<void> =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd }, (err) => (err ? reject(err) : resolve()));
  });

export const latestGlasshouse = async (): Promise<{ tag: string; url: string; name: string; size: number }> => {
  const rel = await ghApi(`/repos/${REPO}/releases/latest`);
  const assets = (rel.assets ?? []) as Array<{ name: string; browser_download_url: string; size: number }>;
  const ipk = assets.find((a) => a.name.endsWith("_all.ipk"));
  if (!ipk) throw new Error("no IPK asset in the latest Glasshouse release");
  return { tag: String(rel.tag_name), url: ipk.browser_download_url, name: ipk.name, size: ipk.size };
};

export const glasshouseStatus = async (exec: ShellExec) => {
  const r = await exec(
    `echo I:$(test -f ${SERVER_DIR}/tvweb.js && echo yes || echo no)` +
    ` R:$(pgrep -f 'node.*tvweb' >/dev/null && echo yes || echo no)` +
    ` A:$(ls /media/cryptofs/apps/usr/palm/applications/${APP_ID} >/dev/null 2>&1 && echo yes || echo no)` +
    ` V:$(grep -o "TVWEB_VERSION = '[^']*'" ${SERVER_DIR}/tvweb.js 2>/dev/null | cut -d"'" -f2)`,
  ).catch(() => null);
  const m = r?.stdout.match(/I:(\S+) R:(\S+) A:(\S+) V:(\S*)/);
  return {
    installed: m?.[1] === "yes",
    running: m?.[2] === "yes",
    tvApp: m?.[3] === "yes",
    version: m?.[4] || undefined,
  };
};

const extractIpk = async (ipk: string, dest: string): Promise<string> => {
  fs.mkdirSync(dest, { recursive: true });
  // bsdtar (macOS, Linux, Windows 10+) reads the ar container the IPK uses
  await run("tar", ["-xf", ipk, "-C", dest]);
  const dataTar = fs.readdirSync(dest).find((f) => f.startsWith("data.tar."));
  if (!dataTar) throw new Error("unexpected IPK layout: no data.tar");
  const flag = dataTar.endsWith(".gz") ? "-xzf" : dataTar.endsWith(".xz") ? "-xJf" : "-xf";
  await run("tar", [flag, dataTar, "-C", dest], dest);
  const serverDir = path.join(dest, "usr", "palm", "applications", APP_ID, "payload", "server");
  if (!fs.existsSync(path.join(serverDir, "tvweb.js"))) throw new Error("unexpected IPK layout: no server payload");
  return serverDir;
};

const makeBundle = async (serverDir: string, out: string): Promise<void> => {
  try {
    await run("tar", ["--format=ustar", "--owner=0", "--group=0", "-cf", out, "-C", serverDir, "."]);
  } catch {
    await run("tar", ["-cf", out, "-C", serverDir, "."]);
  }
};

const installScript = (sum: string): string => `S=${STAGE}
D=${SERVER_DIR}
fail() { echo "TVWEB_FAIL $1"; cd /; rm -rf "$S"; exit 1; }
cd "$S" || fail "the files did not arrive"
FRESH=""
[ -f "$D/tvweb.js" ] || FRESH=1
if [ "$(md5sum < bundle.tar | cut -d' ' -f1)" != "${sum}" ]; then
  fail "the files arrived damaged"
fi
mkdir -p x && tar -xof bundle.tar -C x || fail "the TV could not unpack the files"
cd x
[ -f build.json ] || rm -f "$D/build.json"
for f in $(find . -type f); do
  case "$f" in ./config.seed.json|./50-tvweb.sh) continue ;; esac
  mkdir -p "$D/$(dirname "$f")"
  mv -f "$f" "$D/$f"
done
if [ ! -f "$D/config.json" ] && [ -f config.seed.json ]; then
  mv config.seed.json "$D/config.json"
fi
chmod 600 "$D/config.json" 2>/dev/null
chmod +x "$D/tvwebctl"
mkdir -p /var/lib/webosbrew/init.d
cp 50-tvweb.sh /var/lib/webosbrew/init.d/.50-tvweb.new &&
  chmod +x /var/lib/webosbrew/init.d/.50-tvweb.new &&
  mv -f /var/lib/webosbrew/init.d/.50-tvweb.new /var/lib/webosbrew/init.d/50-tvweb &&
  echo "boot hook installed"
echo "TVWEB_INSTALLED $(wc -c < "$D/tvweb.js")"
cd / && rm -rf "$S"
"$D/tvwebctl" restart
sleep 4
"$D/tvwebctl" status
[ -n "$FRESH" ] && { sh "$D/assets/dashboard-app/install-app.sh" install 2>&1 || true; }
true`;

export async function installGlasshouse(_host: string, exec: ShellExec, log: RootProgress): Promise<string> {
  log("looking up the latest Glasshouse release…");
  const rel = await latestGlasshouse();
  log(`${rel.tag} — ${rel.name} (${Math.round(rel.size / 1024)} KB)`);
  const tmp = path.join(os.tmpdir(), `forgewebos-glasshouse-${rel.tag}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  log("downloading…");
  await download(rel.url, path.join(tmp, rel.name));
  log("unpacking the package…");
  const serverDir = await extractIpk(path.join(tmp, rel.name), path.join(tmp, "x"));
  const bundle = path.join(tmp, "bundle.tar");
  await makeBundle(serverDir, bundle);
  const raw = fs.readFileSync(bundle);
  const sum = crypto.createHash("md5").update(raw).digest("hex");
  const chunks = Math.ceil(raw.length / CHUNK);
  log(`bundle ready (${Math.round(raw.length / 1024)} KB) — pushing over the root shell…`);

  await exec(`PS1=; PS2=; stty -echo 2>/dev/null; mkdir -p ${STAGE}; rm -f ${STAGE}/bundle.tar`);
  for (let i = 0; i < chunks; i++) {
    const b64 = raw.subarray(i * CHUNK, Math.min((i + 1) * CHUNK, raw.length)).toString("base64").replace(/(.{76})/g, "$1\n");
    const r = await exec(`base64 -d >> ${STAGE}/bundle.tar <<'__FWB64__'\n${b64}\n__FWB64__`);
    if (r.code !== 0) throw new Error(`transfer failed at chunk ${i + 1}/${chunks}`);
    if ((i + 1) % 10 === 0 || i === chunks - 1) log(`pushed ${i + 1}/${chunks} chunks…`);
  }

  log("verifying and installing on the TV…");
  const s = await exec(`cat > ${STAGE}/install.sh <<'__FWEOF__'\n${installScript(sum)}\n__FWEOF__\nsh ${STAGE}/install.sh`, 180_000);
  const fail = s.stdout.match(/TVWEB_FAIL (.*)/)?.[1];
  if (fail) throw new Error(fail);
  if (!/TVWEB_INSTALLED \d+/.test(s.stdout)) throw new Error("the TV did not confirm the install");
  log("Glasshouse installed — the dashboard is at http://<tv-ip>:8080");
  fs.rmSync(tmp, { recursive: true, force: true });
  return "ok";
}

export const openGlasshouse = (host: string) => shell.openExternal(`http://${host}:8080/`);

export const uninstallGlasshouse = async (exec: ShellExec, log: RootProgress): Promise<string> => {
  log("stopping the server and removing its files…");
  const r = await exec(
    `${SERVER_DIR}/tvwebctl stop 2>/dev/null; rm -f ${BOOT_HOOK}; ` +
    `luna-send -n 1 'luna://com.webos.appInstallService/dev/uninstall' '{"id":"${APP_ID}","type":"application/vnd.webos.install"}' 2>/dev/null; ` +
    `sleep 2; rm -rf ${SERVER_DIR}; echo done`,
  );
  if (r.code !== 0) throw new Error(r.stderr || "uninstall failed");
  log("removed — the TV app tile disappears at the next Home refresh");
  return "ok";
};
