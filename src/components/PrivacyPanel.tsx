import { useState } from "react";
import { KeyRound, ShieldCheck, TerminalSquare } from "lucide-react";
import type { TvStatus } from "../shared/types";

const api = window.forgewebos;

// Root-only operations over SSH. Commands verified against webosbrew docs;
// per-model service names may differ — always test on the bench TV first.
const OPS: { id: string; label: string; desc: string; cmd: string; undo?: string }[] = [
  {
    id: "acr",
    label: "Disable ACR (Live Plus)",
    desc: "Stops screen-content recognition data collection",
    cmd: "luna-send -n 1 'luna://com.webos.service.acr/setMode' '{\"mode\":\"off\"}'",
  },
  {
    id: "swupdater",
    label: "Block firmware updates",
    desc: "Disables the software updater service — keeps root and kills forced updates",
    cmd: "chmod -x /usr/sbin/swupdater 2>/dev/null; mount -o remount,rw /; sed -i 's/^.*lgtvsdp.com.*$//;s/^.*lge.com.*$//' /etc/hosts",
  },
  {
    id: "ads",
    label: "Block LG ad domains",
    desc: "Hosts-level block of ad/telemetry endpoints",
    cmd: "mount -o remount,rw /; printf '\\n127.0.0.1 ad.lgappstv.com\\n127.0.0.1 ib.lgappstv.com\\n127.0.0.1 us.info.lgsmartad.com\\n' >> /etc/hosts",
  },
];

export default function PrivacyPanel({ status }: { status: TvStatus }) {
  const [user, setUser] = useState("root");
  const [pass, setPass] = useState("alpine");
  const [out, setOut] = useState<Record<string, string>>({});
  const [cmd, setCmd] = useState("");
  const rooted = !!status.ssh?.connected;

  const run = async (id: string, c: string) => {
    setOut((o) => ({ ...o, [id]: "…" }));
    try {
      const r = await api.sshExec(c);
      setOut((o) => ({ ...o, [id]: `exit ${r.code}${r.stderr ? ` — ${r.stderr.slice(0, 200)}` : ""}` }));
    } catch (e) {
      setOut((o) => ({ ...o, [id]: String(e) }));
    }
  };

  if (!status.ssh?.available) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-neutral-800 p-6 text-center">
        <ShieldCheck className="mx-auto mb-3 text-neutral-600" size={28} />
        <h2 className="text-sm font-semibold">Rooted features live here</h2>
        <p className="mt-2 text-sm text-neutral-500">
          No SSH server detected on this TV. Root it with <code className="text-neutral-300">faultmanager</code>
          {" "}(webOS 4.0+), then ForgeWebOS unlocks debloat, ACR kill-switch,
          update blocking and remote remapping — the vetro-style toolkit.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {!rooted && (
        <section className="rounded-xl border border-neutral-800 p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium"><KeyRound size={15} /> SSH credentials</h2>
          <div className="flex gap-2">
            <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="user (root)" className="inp" />
            <input value={pass} onChange={(e) => setPass(e.target.value)} type="password" placeholder="password (alpine)" className="inp" />
            <button onClick={() => api.sshConnect(user, pass)} className="rounded-lg bg-[#a50034] px-4 text-sm font-medium text-white hover:bg-[#c2003f]">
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
