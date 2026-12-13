import { useEffect, useState } from "react";
import { Play, RefreshCw } from "lucide-react";
import type { LaunchPoint } from "../shared/types";

const api = window.forgewebos;

export default function AppsPanel() {
  const [apps, setApps] = useState<LaunchPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.launchPoints();
      const list = (r?.launchPoints ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        title: String(p.title ?? p.id),
        icon: p.icon as string | undefined,
        appDescription: p.appDescription as string | undefined,
      }));
      list.sort((a: LaunchPoint, b: LaunchPoint) => a.title.localeCompare(b.title));
      setApps(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const shown = apps.filter(
    (a) => !filter || a.title.toLowerCase().includes(filter.toLowerCase()) || a.id.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center gap-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter apps…"
          className="h-9 flex-1 rounded-lg border border-neutral-800 bg-neutral-900 px-3 text-sm outline-none placeholder:text-neutral-600 focus:border-neutral-600"
        />
        <button onClick={load} disabled={loading} className="btn">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((a) => (
          <button
            key={a.id}
            onClick={() => { setBusy(a.id); api.launch(a.id).finally(() => setBusy(null)); }}
            disabled={busy === a.id}
            className="group flex items-center gap-3 rounded-xl border border-neutral-800 p-3 text-left transition-colors hover:border-neutral-600 hover:bg-neutral-900 disabled:opacity-50"
            title={a.id}
          >
            {a.icon ? (
              <img src={a.icon} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-800 text-neutral-500">
                <Play size={14} />
              </div>
            )}
            <span className="min-w-0 truncate text-sm">{a.title}</span>
          </button>
        ))}
      </div>
      {apps.length === 0 && !loading && (
        <p className="mt-8 text-center text-sm text-neutral-600">No launch points returned.</p>
      )}
    </div>
  );
}
