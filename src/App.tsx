import { useCallback, useEffect, useState } from "react";
import {
  Gauge, LayoutDashboard, MonitorSmartphone, Power,
  Search, Settings2, ShieldCheck, SquareStack, Wifi, X,
  Boxes,
} from "lucide-react";
import clsx from "clsx";
import type { DiscoveredTv, TvStatus } from "./shared/types";
import DashboardPanel from "./components/DashboardPanel";
import AppsPanel from "./components/AppsPanel";
import RemotePanel from "./components/RemotePanel";
import PrivacyPanel from "./components/PrivacyPanel";
import GlasshousePanel from "./components/GlasshousePanel";
import SettingsPanel from "./components/SettingsPanel";

const api = window.forgewebos;

type PanelId = "dashboard" | "apps" | "remote" | "privacy" | "glasshouse" | "settings";

interface UpdateInfo {
  upToDate?: boolean; error?: string; current?: string; latest?: string;
  releaseUrl?: string; downloadUrl?: string; zipUrl?: string;
  newApp?: string; auto?: boolean;
}

const NAV: { id: PanelId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "apps", label: "Apps", icon: SquareStack },
  { id: "remote", label: "Remote", icon: MonitorSmartphone },
  { id: "privacy", label: "Privacy & Root", icon: ShieldCheck },
  { id: "glasshouse", label: "Glasshouse", icon: Boxes },
  { id: "settings", label: "Settings", icon: Settings2 },
];

export default function App() {
  const [panel, setPanel] = useState<PanelId>("dashboard");
  const [status, setStatus] = useState<TvStatus>({ state: "disconnected" });
  const [host, setHost] = useState("");
  const [found, setFound] = useState<DiscoveredTv[]>([]);
  const [scanning, setScanning] = useState(false);
  const [update, setUpdate] = useState<(UpdateInfo & { phase?: "ready" | "downloading" | "done"; percent?: number; err?: string }) | null>(null);

  useEffect(() => {
    api.getStatus().then(setStatus);
    api.getSettings().then((s: { host: string }) => setHost(s.host));
    api.checkForUpdates().then((u: UpdateInfo) => { if (u && !u.upToDate && !u.error) setUpdate(u); }).catch(() => {});
    api.onUpdateEvent((e) => {
      if (e.type === "progress") setUpdate((u) => u && { ...u, percent: e.percent });
      if (e.type === "downloaded") setUpdate((u) => u && { ...u, phase: "done" });
      if (e.type === "error") setUpdate((u) => u && { ...u, phase: "ready", err: e.error });
    });
    return api.onStatus((s) => setStatus(s as TvStatus));
  }, []);

  const scan = useCallback(async () => {
    setScanning(true);
    try { setFound(await api.discover()); } finally { setScanning(false); }
  }, []);

  const connected = status.state === "connected";

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-neutral-800/60 bg-[#0d1620]/70 pl-20 pr-4 backdrop-blur-xl [app-region:drag]">
        <span className="font-semibold tracking-tight">Forge<span className="text-[#cc5c52]">WebOS</span></span>
        <div className="flex-1" />
        <div className="flex items-center gap-2 [app-region:no-drag]">
          {connected ? (
            <>
              <Wifi size={14} className="text-emerald-400" />
              <span className="text-xs text-neutral-400">{status.info?.modelName ?? host}</span>
              <span className="text-xs text-neutral-600">webOS {status.info?.version}</span>
              {status.ssh?.connected && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">ROOTED</span>
              )}
              <button
                onClick={() => api.turnOff()}
                className="ml-1 rounded-md p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-red-400"
                title="Power off"
              >
                <Power size={14} />
              </button>
            </>
          ) : (
            <span className={clsx("text-xs", status.state === "error" ? "text-red-400" : "text-neutral-500")}>
              {status.state === "pairing" ? "Accept the prompt on the TV…" : status.state}
              {status.error ? ` — ${status.error}` : ""}
            </span>
          )}
        </div>
      </header>

      {update && (
        <div className="flex items-center justify-between border-b border-neutral-800/60 bg-[#cc5c52]/10 px-5 py-2 text-xs backdrop-blur-md">
          <span className="flex items-center gap-2 text-[#e5814f]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#cc5c52]" />
            ForgeWebOS {update.latest} is available
          </span>
          <span className="flex items-center gap-2">
            {update.phase === "done" ? (
              <button onClick={() => api.installUpdate(update.newApp)} className="rounded-md border border-[#cc5c52]/50 bg-[#cc5c52]/15 px-2.5 py-1 text-[10px] font-semibold text-[#e5814f] hover:bg-[#cc5c52]/25">
                Restart to update
              </button>
            ) : update.auto ? (
              update.phase === "downloading" ? (
                <span className="px-2.5 py-1 text-[10px] font-semibold text-[#e5814f]">Downloading… {update.percent ?? 0}%</span>
              ) : (
                <button
                  onClick={async () => {
                    setUpdate({ ...update, phase: "downloading", percent: 0 });
                    const r = await api.downloadUpdate(update.zipUrl);
                    setUpdate((u) => u && { ...u, phase: r?.ok ? "done" : "ready", newApp: r?.newApp, err: r?.ok ? undefined : r?.error });
                  }}
                  className="rounded-md border border-[#cc5c52]/50 bg-[#cc5c52]/15 px-2.5 py-1 text-[10px] font-semibold text-[#e5814f] hover:bg-[#cc5c52]/25"
                >
                  Download &amp; update
                </button>
              )
            ) : (
              <button onClick={() => api.openExternal(update.downloadUrl ?? update.releaseUrl ?? "")} className="rounded-md border border-[#cc5c52]/50 bg-[#cc5c52]/15 px-2.5 py-1 text-[10px] font-semibold text-[#e5814f] hover:bg-[#cc5c52]/25">
                Download
              </button>
            )}
            {update.err && <span className="max-w-64 truncate text-red-400" title={update.err}>{update.err}</span>}
            <button onClick={() => api.openExternal(update.releaseUrl ?? "")} className="rounded-md border border-neutral-700 px-2.5 py-1 text-[10px] font-medium text-neutral-400 hover:text-neutral-200">
              Details
            </button>
            <button onClick={() => setUpdate(null)} className="rounded p-1 text-neutral-600 hover:text-neutral-300">
              <X size={12} />
            </button>
          </span>
        </div>
      )}

      {!connected ? (
        <ConnectView
          host={host}
          setHost={setHost}
          found={found}
          scanning={scanning}
          onScan={scan}
          state={status.state}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <nav className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-neutral-800/60 p-2">
            {NAV.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setPanel(id)}
                className={clsx(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  panel === id ? "bg-neutral-800 text-white" : "text-neutral-400 hover:bg-neutral-800/50 hover:text-neutral-200",
                )}
              >
                <Icon size={15} />
                {label}
                {id === "privacy" && status.ssh?.connected && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-400" />
                )}
              </button>
            ))}
          </nav>
          <main className="min-w-0 flex-1 overflow-y-auto p-5">
            {panel === "dashboard" && <DashboardPanel status={status} />}
            {panel === "apps" && <AppsPanel />}
            {panel === "remote" && <RemotePanel />}
            {panel === "privacy" && <PrivacyPanel status={status} />}
            {panel === "glasshouse" && <GlasshousePanel status={status} host={host} />}
            {panel === "settings" && <SettingsPanel status={status} />}
          </main>
        </div>
      )}
    </div>
  );
}

function ConnectView({
  host, setHost, found, scanning, onScan, state,
}: {
  host: string;
  setHost: (h: string) => void;
  found: DiscoveredTv[];
  scanning: boolean;
  onScan: () => void;
  state: string;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Gauge className="mx-auto mb-3 text-neutral-600" size={32} />
          <h1 className="text-lg font-semibold">Connect to your TV</h1>
          <p className="mt-1 text-sm text-neutral-500">
            LG webOS TV on the same network. Accept the pairing prompt on the TV the first time.
          </p>
        </div>

        <div className="flex gap-2">
          <input
            value={host}
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && host && api.connect(host)}
            placeholder="TV IP — e.g. 192.168.1.40"
            className="h-10 flex-1 rounded-lg border border-neutral-800 bg-neutral-900 px-3 text-sm outline-none placeholder:text-neutral-600 focus:border-neutral-600"
          />
          <button
            onClick={() => host && api.connect(host)}
            disabled={!host || state === "connecting" || state === "pairing"}
            className="h-10 rounded-lg bg-[#cc5c52] px-4 text-sm font-medium text-white transition-colors hover:bg-[#e06b52] disabled:opacity-40"
          >
            Connect
          </button>
        </div>

        <button
          onClick={onScan}
          disabled={scanning}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-800 py-2 text-sm text-neutral-400 hover:bg-neutral-900 disabled:opacity-40"
        >
          <Search size={14} />
          {scanning ? "Scanning…" : "Scan network for TVs"}
        </button>

        {found.length > 0 && (
          <div className="space-y-1">
            {found.map((t) => (
              <button
                key={t.host}
                onClick={() => { setHost(t.host); api.connect(t.host); }}
                className="flex w-full items-center gap-3 rounded-lg border border-neutral-800 px-3 py-2.5 text-left text-sm hover:border-neutral-600 hover:bg-neutral-900"
              >
                <MonitorSmartphone size={15} className="shrink-0 text-neutral-500" />
                <span className="font-medium">{t.friendlyName ?? "LG TV"}</span>
                <span className="text-neutral-500">{t.modelName}</span>
                <span className="ml-auto text-xs text-neutral-600">{t.host}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
