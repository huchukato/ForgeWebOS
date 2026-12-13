import { useEffect, useState } from "react";
import { FlaskConical, KeyRound, TerminalSquare } from "lucide-react";
import type { TvStatus } from "../shared/types";

const api = window.forgewebos;

// Root-only operations over SSH. Commands verified against webosbrew docs;
// per-model service names may differ — always test on the bench TV first.
// Rootfs is read-only (verity) — edits go through bind-mounts of writable
// copies in /media/internal (userspace-only, fully reversible via umount).
const H = "/media/internal/forgehosts";
const hosts = (entries: string) =>
  `[ -f ${H} ] || cp /etc/hosts ${H}; printf '${entries}' >> ${H} && mount -o bind ${H} /etc/hosts`;

const OPS: { id: string; label: string; desc: string; cmd: string; undo?: string }[] = [
  {
    id: "telemetry",
    label: "Kill telemetry daemons",
    desc: "Stops uploadd + remotelogger — LG's data collection uploaders (reversible until reboot)",
    cmd: "mount -o bind /bin/true /usr/sbin/uploadd && mount -o bind /bin/true /usr/sbin/remotelogger && killall uploadd remotelogger 2>/dev/null; sleep 1; ps aux | grep -E 'uploadd|remotelog' | grep -v grep || echo 'telemetry dead'",
    undo: "umount /usr/sbin/uploadd /usr/sbin/remotelogger",
  },
  {
    id: "liveplus",
    label: "Disable Live Plus (ACR)",
    desc: "Turns off on-screen content recognition in webOS settings",
    cmd: "luna-send -n 1 'luna://com.webos.settingsservice/setSystemSettings' '{\"category\":\"option\",\"settings\":{\"livePlus\":\"off\"}}'",
  },
  {
    id: "updates",
    label: "Block firmware updates",
    desc: "Hosts-level block of LG OTA domains — keeps the exploit unpatched (until reboot)",
    cmd: hosts("127.0.0.1 snu.lge.com\\n127.0.0.1 nsu.lge.com\\n127.0.0.1 su.lge.com\\n127.0.0.1 check.lgtviot.com\\n127.0.0.1 update.lge.com\\n") + " && grep -c 'lge' /etc/hosts",
  },
  {
    id: "hbbtv-ads",
    label: "Block HbbTV ads only",
    desc: "Kills the smartclip/redbutton ad layer that injects overlay banners — broadcaster HbbTV apps keep working",
    cmd: hosts("127.0.0.1 scheduler.hbbtv.smartclip.net\\n127.0.0.1 stats.hbbtv.smartclip.net\\n127.0.0.1 cdn.hbbtv.smartclip.net\\n127.0.0.1 hbbtv-track.redbutton.de\\n") + " && grep -c 'smartclip\\|redbutton' /etc/hosts",
  },
  {
    id: "hbbtv-all",
    label: "Kill all HbbTV overlays",
    desc: "Blocks the whole broadcaster overlay apps too (Mediaset, tivùon, La7) — no interactive TV content at all",
    cmd: hosts("127.0.0.1 scheduler.hbbtv.smartclip.net\\n127.0.0.1 stats.hbbtv.smartclip.net\\n127.0.0.1 cdn.hbbtv.smartclip.net\\n127.0.0.1 hbbtv-track.redbutton.de\\n127.0.0.1 hbbtv.mediaset.net\\n127.0.0.1 tivuon.tv\\n127.0.0.1 www.tivuon.tv\\n127.0.0.1 ht.la7.it\\n") + " && grep -c 'hbbtv\\|tivuon\\|la7' /etc/hosts",
  },
  {
    id: "ads",
    label: "Block LG ad domains",
    desc: "Hosts-level block of ad/telemetry endpoints (home ads, banners, tracking)",
    cmd: hosts("127.0.0.1 ad.lgappstv.com\\n127.0.0.1 ib.lgappstv.com\\n127.0.0.1 us.info.lgsmartad.com\\n127.0.0.1 ngfts.lge.com\\n127.0.0.1 sts.lge.com\\n") + " && grep -c 'lgappstv\\|lge' /etc/hosts",
  },
];

export default function PrivacyPanel({ status }: { status: TvStatus }) {
  const [user, setUser] = useState("root");
  const [pass, setPass] = useState("alpine");
  const [out, setOut] = useState<Record<string, string>>({});
  const [cmd, setCmd] = useState("");
  const [rootLog, setRootLog] = useState<string[]>([]);
  const [rooting, setRooting] = useState(false);
  const rooted = !!status.ssh?.connected;

  useEffect(() => api.onRootLog((line) => setRootLog((l) => [...l, line])), []);

  const startRoot = async () => {
    setRooting(true);
    setRootLog([]);
    try {
      const r = await api.root();
      setRootLog((l) => [...l, r === "ok" ? "done." : `finished — ${r}`]);
    } catch (e) {
      setRootLog((l) => [...l, `error: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setRooting(false);
    }
  };

  const run = async (id: string, c: string) => {
    setOut((o) => ({ ...o, [id]: "…" }));
    try {
      const r = await api.sshExec(c);
      setOut((o) => ({ ...o, [id]: `exit ${r.code}${r.stderr ? ` — ${r.stderr.slice(0, 200)}` : ""}` }));
    } catch (e) {
      setOut((o) => ({ ...o, [id]: String(e) }));
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {!rooted && (
        <section className="rounded-xl border border-[#cc5c52]/40 bg-[#cc5c52]/5 p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-medium"><FlaskConical size={15} /> Root this TV — SlopBro</h2>
          <p className="text-xs leading-relaxed text-neutral-400">
            One-click root via the jsserver exploit (webOS 4+). The TV will briefly open a
            status page, then show a <b className="text-neutral-200">"Rooting complete"</b> toast and
            install <b className="text-neutral-200">Homebrew Channel</b>. Keep the TV on and don't open other apps while it runs.
            {status.ssh?.available
              ? " SSH is already reachable — just connect below."
              : " No SSH detected yet — this is the way in."}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-600">
            Afterwards: reboot the TV once, then SSH root@tv (password <code>alpine</code>) is live.
            Never install the LG Developer Mode app while rooted — it wipes apps.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <button
              onClick={startRoot}
              disabled={rooting || status.state !== "connected"}
              className="rounded-lg bg-[#cc5c52] px-4 py-2 text-sm font-medium text-white hover:bg-[#e06b52] disabled:opacity-40"
            >
              {rooting ? "Rooting…" : "Root my TV"}
            </button>
            {status.state !== "connected" && <span className="text-xs text-neutral-500">connect to the TV first</span>}
          </div>
          {rootLog.length > 0 && (
            <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-neutral-950 p-3 font-mono text-[11px] text-neutral-400">
              {rootLog.join("\n")}
            </pre>
          )}
        </section>
      )}

      {!status.ssh?.available && !rooted && (
        <p className="text-center text-xs text-neutral-600">
          Once rooted, this panel unlocks: ACR kill-switch, firmware-update block, ad blocking, SSH console.
        </p>
      )}

      {status.ssh?.available && !rooted && (
        <section className="rounded-xl border border-neutral-800 p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium"><KeyRound size={15} /> SSH credentials</h2>
          <div className="flex gap-2">
            <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="user (root)" className="inp" />
            <input value={pass} onChange={(e) => setPass(e.target.value)} type="password" placeholder="password (alpine)" className="inp" />
            <button onClick={() => api.sshConnect(user, pass)} className="rounded-lg bg-[#cc5c52] px-4 text-sm font-medium text-white hover:bg-[#e06b52]">
              Connect
            </button>
          </div>
        </section>
      )}

      {rooted && (
        <>
          <section className="space-y-2">
            {OPS.map((op) => (
              <div key={op.id} className="flex items-center gap-3 rounded-xl border border-neutral-800 p-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{op.label}</div>
                  <div className="text-xs text-neutral-500">{op.desc}</div>
                  {out[op.id] && <div className="mt-1 font-mono text-[11px] text-neutral-500">{out[op.id]}</div>}
                </div>
                <button onClick={() => run(op.id, op.cmd)} className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-neutral-800">
                  Apply
                </button>
              </div>
            ))}
          </section>

          <section className="rounded-xl border border-neutral-800 p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-medium"><TerminalSquare size={15} /> SSH console</h2>
            <div className="flex gap-2">
              <input
                value={cmd} onChange={(e) => setCmd(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && cmd && run("shell", cmd)}
                placeholder="luna-send -n 1 luna://com.webos.service.tv.systemProperty/getSystemInfo '{}'"
                className="h-9 flex-1 rounded-lg border border-neutral-800 bg-neutral-900 px-3 font-mono text-xs outline-none placeholder:text-neutral-700 focus:border-neutral-600"
              />
              <button onClick={() => cmd && run("shell", cmd)} className="rounded-lg bg-neutral-800 px-3 text-sm hover:bg-neutral-700">Run</button>
            </div>
            {out.shell && <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-neutral-950 p-3 font-mono text-[11px] text-neutral-400">{out.shell}</pre>}
          </section>
        </>
      )}
    </div>
  );
}
