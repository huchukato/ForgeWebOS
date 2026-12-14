import { useEffect, useRef, useState } from "react";
import { Check, FlaskConical, KeyRound, RefreshCw, TerminalSquare } from "lucide-react";
import type { TvStatus } from "../shared/types";

const api = window.forgewebos;

// Root-only operations over SSH. Commands verified against webosbrew docs;
// per-model service names may differ — always test on the bench TV first.
// Rootfs is read-only (verity) — edits go through bind-mounts of writable
// copies in /media/internal (userspace-only, fully reversible via umount).
// Bind-mounts don't survive a reboot — re-apply after power cycle.
const HC = "/media/internal/forgewebos/hostsctl";
const hostsSet = (id: string, names: string) => `${HC} set ${id} "${names}"`;
const hostsUnset = (id: string) => `${HC} unset ${id}`;
const HOSTSCTL = `#!/bin/sh
D=/media/internal/forgewebos/hosts.d
B=/media/internal/forgewebos/hosts.base
H=/media/internal/forgehosts
mkdir -p $D
[ -f $B ] || { while umount /etc/hosts 2>/dev/null; do :; done; cp /etc/hosts $B; }
rebuild() { { cat $B; for f in $D/*; do [ -f "$f" ] && cat "$f"; done; } > $H.new && cat $H.new > $H; rm -f $H.new; while umount /etc/hosts 2>/dev/null; do :; done; mount -o bind $H /etc/hosts; }
case "$1" in
set) rm -f $D/$2; for h in $3; do echo "127.0.0.1 $h" >> $D/$2; done; rebuild ;;
unset) rm -f $D/$2; rebuild ;;
esac`;
const installHostsctl = `mkdir -p /media/internal/forgewebos && cat > ${HC} <<'EOF'
${HOSTSCTL}
EOF
chmod +x ${HC}`;

interface Op { id: string; group?: string; label: string; desc: string; cmd: string; check: string; undo: string }

const INIT_DIR = "/var/lib/webosbrew/init.d";
const persistCmd = (op: Op, on: boolean) => on
  ? `printf '#!/bin/sh\\n%s\\n' '${`${op.undo}; ${op.cmd}`.replace(/'/g, "'\\''")}' > ${INIT_DIR}/50-forgewebos-${op.id} && chmod +x ${INIT_DIR}/50-forgewebos-${op.id}`
  : `rm -f ${INIT_DIR}/50-forgewebos-${op.id}`;

const OPS: Op[] = [
  {
    id: "telemetry",
    label: "Kill telemetry daemons",
    desc: "Stops uploadd + remotelogger — LG's data collection uploaders",
    cmd: "mount -o bind /bin/true /usr/sbin/uploadd && mount -o bind /bin/true /usr/sbin/remotelogger && killall uploadd remotelogger 2>/dev/null; sleep 1; ps aux | grep -E 'uploadd|remotelog' | grep -v grep || echo 'telemetry dead'",
    check: "cmp -s /usr/sbin/uploadd /bin/true",
    undo: "umount /usr/sbin/uploadd /usr/sbin/remotelogger 2>/dev/null; echo undone",
  },
  {
    id: "content",
    label: "Stop content & diagnostics daemons",
    desc: "Stops contentminer (on-screen content scanning for ad profiling) and rdxd (remote diagnostics logger)",
    cmd: "mount -o bind /bin/true /usr/sbin/contentminer && mount -o bind /bin/true /usr/sbin/rdxd && killall contentminer rdxd 2>/dev/null; echo 'content & diagnostics stopped'",
    check: "cmp -s /usr/sbin/contentminer /bin/true && cmp -s /usr/sbin/rdxd /bin/true",
    undo: "umount /usr/sbin/contentminer /usr/sbin/rdxd 2>/dev/null; echo undone",
  },
  {
    id: "liveplus",
    label: "Disable Live Plus (ACR)",
    desc: "Turns off on-screen content recognition in webOS settings",
    cmd: "luna-send -n 1 'luna://com.webos.settingsservice/setSystemSettings' '{\"category\":\"option\",\"settings\":{\"livePlus\":\"off\"}}'",
    check: "luna-send -n 1 'luna://com.webos.settingsservice/getSystemSettings' '{\"category\":\"option\",\"keys\":[\"livePlus\"]}' | grep -q '\"livePlus\":\"off\"'",
    undo: "luna-send -n 1 'luna://com.webos.settingsservice/setSystemSettings' '{\"category\":\"option\",\"settings\":{\"livePlus\":\"on\"}}'",
  },
  {
    id: "updates",
    label: "Block firmware updates",
    desc: "Hosts-level block of LG OTA domains — keeps the exploit unpatched",
    cmd: `${hostsSet("updates", "snu.lge.com nsu.lge.com su.lge.com check.lgtviot.com update.lge.com")} && grep -c 'lge' /etc/hosts`,
    check: "grep -q 'snu.lge.com' /etc/hosts",
    undo: hostsUnset("updates"),
  },
  {
    id: "hbbtv-ads",
    group: "hbbtv",
    label: "Block HbbTV ads only",
    desc: "Kills the smartclip/redbutton ad layer that injects overlay banners — broadcaster HbbTV apps keep working",
    cmd: `${hostsUnset("hbbtv-all")}; ${hostsSet("hbbtv-ads", "scheduler.hbbtv.smartclip.net stats.hbbtv.smartclip.net cdn.hbbtv.smartclip.net hbbtv-track.redbutton.de")} && grep -c 'smartclip\\|redbutton' /etc/hosts`,
    check: "grep -q 'smartclip.net' /etc/hosts && ! grep -q 'hbbtv.mediaset.net' /etc/hosts",
    undo: `${hostsUnset("hbbtv-ads")}; ${hostsUnset("hbbtv-all")}`,
  },
  {
    id: "hbbtv-all",
    group: "hbbtv",
    label: "Kill all HbbTV overlays",
    desc: "Blocks the whole broadcaster overlay apps too (Mediaset, tivùon, La7) — no interactive TV content at all",
    cmd: `${hostsUnset("hbbtv-ads")}; ${hostsSet("hbbtv-all", "scheduler.hbbtv.smartclip.net stats.hbbtv.smartclip.net cdn.hbbtv.smartclip.net hbbtv-track.redbutton.de hbbtv.mediaset.net tivuon.tv www.tivuon.tv ht.la7.it")} && grep -c 'hbbtv\\|tivuon\\|la7' /etc/hosts`,
    check: "grep -q 'hbbtv.mediaset.net' /etc/hosts",
    undo: `${hostsUnset("hbbtv-ads")}; ${hostsUnset("hbbtv-all")}`,
  },
  {
    id: "ads",
    label: "Block LG ad domains",
    desc: "Hosts-level block of ad/telemetry endpoints (home ads, banners, tracking)",
    cmd: `${hostsSet("ads", "ad.lgappstv.com ib.lgappstv.com us.info.lgsmartad.com ngfts.lge.com sts.lge.com")} && grep -c 'lgappstv\\|lge' /etc/hosts`,
    check: "grep -q 'ad.lgappstv.com' /etc/hosts",
    undo: hostsUnset("ads"),
  },
];

export default function PrivacyPanel({ status }: { status: TvStatus }) {
  const [user, setUser] = useState("root");
  const [pass, setPass] = useState("alpine");
  const [out, setOut] = useState<Record<string, string>>({});
  const [cmd, setCmd] = useState("");
  const [rootLog, setRootLog] = useState<string[]>([]);
  const [rooting, setRooting] = useState(false);
  const [applied, setApplied] = useState<Record<string, boolean | undefined>>({});
  const [modes, setModes] = useState<Record<string, string>>({});
  const pickOf = (op: Op) => {
    const members = OPS.filter((o) => o.group === op.group);
    return members.find((o) => applied[o.id]) ?? members.find((o) => o.id === modes[op.group!]) ?? members[0];
  };
  const [refreshing, setRefreshing] = useState(false);
  const rooted = !!status.ssh?.connected;

  useEffect(() => api.onRootLog((line) => setRootLog((l) => [...l, line])), []);

  const checking = useRef(false);
  const pending = useRef(0);
  const checkAll = async () => {
    if (checking.current) { pending.current = Math.max(pending.current, 1); return; }
    checking.current = true;
    try {
      do {
        const retry = pending.current > 0 ? pending.current : 0;
        pending.current = 0;
        if (retry) await new Promise((r) => setTimeout(r, 16000));
        await api.sshExec(installHostsctl).catch(() => {});
        const saved: string[] = await api.opsApplied().catch(() => []);
        let failed = false;
        for (const op of OPS) {
          try {
            let r = await api.sshExec(op.check);
            if (r.code !== 0 && saved.includes(op.id)) {
              await api.sshExec(`${op.undo}; ${op.cmd}`);
              r = await api.sshExec(op.check);
            }
            setApplied((a) => ({ ...a, [op.id]: r.code === 0 }));
            if (r.code === 0) await api.sshExec(persistCmd(op, true)).catch(() => {});
          } catch {
            failed = true;
            api.probeRoot().catch(() => {});
            setApplied((a) => ({ ...a, [op.id]: undefined }));
          }
        }
        if (failed && retry < 2) pending.current = retry + 1;
      } while (pending.current > 0);
    } finally {
      checking.current = false;
    }
  };

  useEffect(() => { if (rooted) checkAll(); }, [rooted]);

  const refresh = async () => {
    setRefreshing(true);
    api.probeRoot();
    await new Promise((r) => setTimeout(r, 1200));
    if (status.ssh?.connected) await checkAll();
    setRefreshing(false);
  };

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

  const run = async (id: string, c: string, thenCheck = true) => {
    setOut((o) => ({ ...o, [id]: "…" }));
    try {
      await api.sshExec(installHostsctl).catch(() => {});
      const r = await api.sshExec(c);
      setOut((o) => ({ ...o, [id]: `exit ${r.code}${r.stderr ? ` — ${r.stderr.slice(0, 200)}` : ""}` }));
      if (thenCheck) {
        const op = OPS.find((x) => x.id === id);
        if (op) {
          const chk = await api.sshExec(op.check);
          setApplied((a) => ({ ...a, [id]: chk.code === 0 }));
          api.opsMark(id, chk.code === 0).catch(() => {});
          api.sshExec(persistCmd(op, chk.code === 0)).catch(() => {});
          OPS.filter((x) => x.group && x.group === op.group && x.id !== id).forEach((x) => {
            setApplied((a) => ({ ...a, [x.id]: false }));
            api.opsMark(x.id, false).catch(() => {});
            api.sshExec(persistCmd(x, false)).catch(() => {});
          });
        }
      }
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
            <button
              onClick={refresh}
              disabled={refreshing || status.state !== "connected"}
              className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-400 hover:bg-neutral-800 disabled:opacity-40"
              title="Re-probe SSH/telnet root channel"
            >
              <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} /> Probe root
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
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-neutral-300">Privacy ops</h2>
              <button
                onClick={refresh}
                disabled={refreshing}
                className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-400 hover:bg-neutral-800 disabled:opacity-40"
                title="Re-check root channel and op status"
              >
                <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
            <p className="text-[11px] text-neutral-600">Ops apply via bind-mounts — they last until TV reboot. Green = live right now.</p>
            {OPS.filter((op) => !op.group || op.id === OPS.find((m) => m.group === op.group)?.id).map((first) => {
              const op = first.group ? pickOf(first) : first;
              return (
              <div key={first.id} className="flex items-center gap-3 rounded-xl border border-neutral-800 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {op.label}
                    {applied[op.id] === true && (
                      <span className="flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                        <Check size={10} /> applied
                      </span>
                    )}
                    {applied[op.id] === false && (
                      <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500">
                        inactive
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-500">{op.desc}</div>
                  {first.group && (
                    <select
                      value={op.id}
                      disabled={!!applied[op.id]}
                      onChange={(e) => setModes((m) => ({ ...m, [first.group!]: e.target.value }))}
                      className="mt-2 rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-300 outline-none disabled:opacity-50 [&>option]:bg-neutral-900"
                    >
                      {OPS.filter((m) => m.group === first.group).map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  )}
                  {out[op.id] && <div className="mt-1 font-mono text-[11px] text-neutral-500">{out[op.id]}</div>}
                </div>
                {applied[op.id] ? (
                  <button onClick={() => run(op.id, op.undo)} className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200">
                    Revert
                  </button>
                ) : (
                  <button onClick={() => run(op.id, op.cmd)} className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-neutral-800">
                    Apply
                  </button>
                )}
              </div>
              );
            })}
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
