import { useCallback, useEffect, useState } from "react";
import { Minus, Plus, Volume2, VolumeX } from "lucide-react";
import type { ExternalInput, TvStatus, VolumeState } from "../shared/types";

const api = window.forgewebos;

export default function DashboardPanel({ status }: { status: TvStatus }) {
  const [volume, setVolume] = useState<VolumeState | null>(null);
  const [inputs, setInputs] = useState<ExternalInput[]>([]);
  const [toast, setToast] = useState("");

  const refresh = useCallback(async () => {
    try {
      const v = await api.getVolume();
      const vs = v?.volumeStatus ?? v;
      setVolume({ volume: vs.volume ?? 0, muted: !!vs.muteStatus, volumeMax: vs.volumeMax });
    } catch {}
    try {
      const r = await api.inputs();
      setInputs(
        (r?.devices ?? []).map((d: Record<string, unknown>) => ({
          id: String(d.id), label: String(d.label ?? d.id), port: Number(d.port ?? 0), connected: !!d.connected,
        })),
      );
    } catch {}
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <InfoCard label="Model" value={status.info?.modelName ?? "—"} />
        <InfoCard label="webOS" value={status.info?.version ?? "—"} />
        <InfoCard label="Serial" value={status.info?.serialNumber ?? "—"} />
        <InfoCard label="SSH" value={status.ssh?.connected ? "connected" : status.ssh?.available ? "port open" : "no root"} mono={false} />
      </section>

      <section className="rounded-xl border border-neutral-800 p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-neutral-300">
          <Volume2 size={15} /> Volume
        </h2>
        {volume ? (
          <div className="flex items-center gap-3">
            <button onClick={() => api.volumeDown().then(refresh)} className="btn"><Minus size={14} /></button>
            <input
              type="range" min={0} max={volume.volumeMax ?? 100} value={volume.volume}
              onChange={(e) => { const v = +e.target.value; setVolume({ ...volume, volume: v }); api.setVolume(v); }}
              className="flex-1 accent-[#cc5c52]"
            />
            <button onClick={() => api.volumeUp().then(refresh)} className="btn"><Plus size={14} /></button>
            <button onClick={() => api.setMute(!volume.muted).then(refresh)} className="btn">
              {volume.muted ? <VolumeX size={14} className="text-red-400" /> : <Volume2 size={14} />}
            </button>
            <span className="w-8 text-right text-sm text-neutral-400">{volume.volume}</span>
          </div>
        ) : (
          <p className="text-sm text-neutral-600">Reading…</p>
        )}
      </section>

      {inputs.length > 0 && (
        <section className="rounded-xl border border-neutral-800 p-4">
          <h2 className="mb-3 text-sm font-medium text-neutral-300">Inputs</h2>
          <div className="flex flex-wrap gap-2">
            {inputs.map((i) => (
              <button
                key={i.id}
                onClick={() => api.switchInput(i.id)}
                className="rounded-lg border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-500 hover:bg-neutral-800"
              >
                {i.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-neutral-800 p-4">
        <h2 className="mb-3 text-sm font-medium text-neutral-300">Toast on TV</h2>
        <div className="flex gap-2">
          <input
            value={toast} onChange={(e) => setToast(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && toast && api.toast(toast)}
            placeholder="Message to show on screen…"
            className="h-9 flex-1 rounded-lg border border-neutral-800 bg-neutral-900 px-3 text-sm outline-none placeholder:text-neutral-600 focus:border-neutral-600"
          />
          <button
            onClick={() => toast && api.toast(toast)}
            className="rounded-lg bg-neutral-800 px-3 text-sm hover:bg-neutral-700"
          >
            Send
          </button>
        </div>
      </section>
    </div>
  );
}

function InfoCard({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-neutral-800 p-3">
      <div className="text-[11px] uppercase tracking-wider text-neutral-500">{label}</div>
      <div className={`mt-1 truncate text-sm ${mono ? "font-mono" : ""}`} title={value}>{value}</div>
    </div>
  );
}
