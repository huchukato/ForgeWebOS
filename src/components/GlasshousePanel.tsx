import { useEffect, useState } from "react";
import { ExternalLink, Globe, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import type { TvStatus } from "../shared/types";

const api = window.forgewebos;

interface GhStatus { installed: boolean; running: boolean; tvApp: boolean; version?: string }

export default function GlasshousePanel({ status, host }: { status: TvStatus; host: string }) {
  const [gh, setGh] = useState<GhStatus | null>(null);
  const [latest, setLatest] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [embed, setEmbed] = useState(true);
  const rooted = !!status.ssh?.connected;
  const url = host ? `http://${host}:8080/` : "";
  const outdated = !!gh?.version && !!latest && gh.version.replace(/^v/, "") !== latest.replace(/^v/, "");

  const refresh = () => {
    if (rooted) api.ghStatus().then(setGh).catch(() => setGh(null));
    api.ghLatest().then((l) => setLatest(l.tag)).catch(() => {});
  };
  useEffect(() => { refresh(); }, [rooted]);
  useEffect(() => api.onGhLog((line) => setLog((l) => [...l, line])), []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e) { setLog((l) => [...l, `error: ${e instanceof Error ? e.message : String(e)}`]); }
    finally { setBusy(false); refresh(); }
  };

  if (gh?.installed && embed && url) {
    return (
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-neutral-300">Glasshouse dashboard</h2>
          <div className="flex gap-2">
            <button onClick={() => { const w = document.querySelector("webview") as unknown as { reload: () => void } | null; if (w) w.reload(); }}
              className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-400 hover:bg-neutral-800">
              <RotateCcw size={12} /> Reload
            </button>
            <button onClick={() => setEmbed(false)}
              className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-400 hover:bg-neutral-800">
              <Globe size={12} /> Open in browser
            </button>
          </div>
        </div>
        <webview src={url} className="min-h-0 w-full flex-1 rounded-xl border border-neutral-800 bg-[#111b27]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="rounded-xl border border-neutral-800 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-neutral-300">Glasshouse</h2>
          <button onClick={refresh} disabled={!rooted}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1 text-xs text-neutral-400 hover:bg-neutral-800 disabled:opacity-40">
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-neutral-500">
          <a href="https://github.com/rorygallagher2024/glasshouse" target="_blank" rel="noreferrer" className="text-[#cc5c52] hover:underline">Glasshouse</a>{" "}
          (MIT) is a server that runs on the rooted TV itself: a live web dashboard with privacy
          controls, debloating, a replacement home screen, screensavers, IPTV and Home Assistant.
          ForgeWebOS roots the TV and installs it; everything after that happens in Glasshouse's
          dashboard at <code className="text-neutral-400">{"http://<tv-ip>:8080"}</code>.
        </p>
        {!rooted ? (
          <p className="rounded-lg border border-[#cc5c52]/40 bg-[#cc5c52]/5 p-3 text-xs text-neutral-400">
            Connect the root channel first (Privacy & Root).
          </p>
        ) : gh?.installed ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-400">installed</span>
              {gh.running && <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-400">server running</span>}
              {gh.tvApp && <span className="rounded bg-neutral-800 px-2 py-0.5 text-neutral-400">TV app on Home</span>}
              {gh.version && <span className="text-neutral-600">v{gh.version}</span>}
              {outdated && <span className="rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-400">update available — v{latest?.replace(/^v/, "")}</span>}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setEmbed(true)} disabled={!url}
                className="flex items-center gap-1.5 rounded-lg bg-[#cc5c52] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#e06b52] disabled:opacity-40">
                <Globe size={13} /> Open dashboard
              </button>
              {outdated && (
                <button onClick={() => run(() => api.ghInstall())} disabled={busy}
                  className="flex items-center gap-1.5 rounded-lg border border-[#cc5c52]/60 px-3 py-1.5 text-xs font-medium text-[#cc5c52] hover:bg-[#cc5c52]/10 disabled:opacity-40">
                  Update to v{latest?.replace(/^v/, "")}
                </button>
              )}
              <button onClick={() => run(() => api.ghUninstall())} disabled={busy}
                className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200 disabled:opacity-40">
                <Trash2 size={13} /> Uninstall
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-neutral-600">
              While Glasshouse runs, leave the hosts-level blocking to its own ad blocker — the two
              bind-mounts over <code>/etc/hosts</code> would fight. The daemon ops here
              (telemetry, content & diagnostics) can stay.
            </p>
          </div>
        ) : (
          <button onClick={() => run(() => api.ghInstall())} disabled={busy}
            className="rounded-lg bg-[#cc5c52] px-4 py-2 text-sm font-medium text-white hover:bg-[#e06b52] disabled:opacity-40">
            {busy ? "Installing…" : "Install Glasshouse"}
          </button>
        )}
        {log.length > 0 && (
          <div className="mt-3 max-h-40 overflow-y-auto rounded-lg bg-neutral-900/60 p-2 font-mono text-[11px] leading-relaxed text-neutral-500">
            {log.map((l, i) => <div key={i}>{l}</div>)}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-neutral-800 p-4">
        <h2 className="mb-2 text-sm font-medium text-neutral-300">What Glasshouse adds</h2>
        <ul className="space-y-1.5 text-xs leading-relaxed text-neutral-500">
          <li>• Web dashboard served by the TV — privacy, apps, picture, service menu, metrics</li>
          <li>• Replacement home screen, screensavers, remote-button remapping</li>
          <li>• IPTV player, OLED care, Home Assistant bridge</li>
        </ul>
        <a href="https://github.com/rorygallagher2024/glasshouse" target="_blank" rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-xs text-[#cc5c52] hover:underline">
          <ExternalLink size={12} /> Upstream project (MIT)
        </a>
      </section>
    </div>
  );
}
