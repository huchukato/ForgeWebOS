import { useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp,
  Circle, Home, ListVideo, Minus, MousePointer2, Pause, Play, Plus, Settings, Square, Undo2, Volume2, VolumeX,
} from "lucide-react";
import clsx from "clsx";

const api = window.forgewebos;

interface InputDev { id: string; label: string; port: number; connected: boolean }

export default function RemotePanel() {
  const [mouseMode, setMouseMode] = useState(false);
  const [inputs, setInputs] = useState<InputDev[]>([]);

  useEffect(() => {
    api.inputs().then((r) =>
      setInputs((r?.devices ?? []).map((d: Record<string, unknown>) => ({
        id: String(d.id), label: String(d.label ?? d.id), port: Number(d.port ?? 0), connected: !!d.connected,
      }))),
    ).catch(() => {});
  }, []);
  const acc = useRef({ dx: 0, dy: 0, t: 0 });
  const onMove = (e: React.PointerEvent) => {
    acc.current.dx += e.movementX;
    acc.current.dy += e.movementY;
    const now = performance.now();
    if (now - acc.current.t < 30) return;
    acc.current.t = now;
    const { dx, dy } = acc.current;
    acc.current.dx = 0; acc.current.dy = 0;
    if (dx || dy) api.mouseMove(Math.round(dx * 3.5), Math.round(dy * 3.5)).catch(() => {});
  };
  const onWheel = (e: React.WheelEvent) => {
    const dx = Math.max(-4, Math.min(4, Math.round(e.deltaX / 40)));
    const dy = Math.max(-4, Math.min(4, Math.round(e.deltaY / 40)));
    if (dx || dy) api.mouseScroll(dx, dy).catch(() => {});
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2">
          <ListVideo size={14} className="shrink-0 text-neutral-500" />
          <select
            onChange={(e) => e.target.value && api.switchInput(e.target.value)}
            defaultValue=""
            className="w-full bg-transparent text-sm text-neutral-200 outline-none [&>option]:bg-neutral-900"
          >
            <option value="" disabled>Ingressi…</option>
            {inputs.map((i) => (
              <option key={i.id} value={i.id}>
                {i.label}{i.connected ? "" : " (disconnected)"}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={() => api.button("INFO")}
          className="rounded-xl border border-neutral-800 bg-neutral-900 p-2.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          title="Info"
        >
          <span className="text-[11px] font-semibold">i</span>
        </button>
        <button
          onClick={() => api.button("GUIDE")}
          className="rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          title="TV Guide"
        >
          <span className="text-[11px] font-semibold">GUIDE</span>
        </button>
        <button
          onClick={() => api.button("QMENU")}
          className="rounded-xl border border-neutral-800 bg-neutral-900 p-2.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          title="Quick Settings"
        >
          <Settings size={15} />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section className="rounded-xl border border-neutral-800 p-5">
          <div className="grid grid-cols-3 gap-2">
            <div />
            <button onClick={() => api.button("UP")} className="padbtn"><ArrowUp size={18} /></button>
            <div />
            <button onClick={() => api.button("LEFT")} className="padbtn"><ArrowLeft size={18} /></button>
            <button onClick={() => api.button("ENTER")} className="flex h-12 items-center justify-center rounded-xl border border-[#cc5c52] bg-[#cc5c52]/20 text-white hover:bg-[#cc5c52]/40">
              <Circle size={12} fill="currentColor" />
            </button>
            <button onClick={() => api.button("RIGHT")} className="padbtn"><ArrowRight size={18} /></button>
            <div />
            <button onClick={() => api.button("DOWN")} className="padbtn"><ArrowDown size={18} /></button>
            <div />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button onClick={() => api.button("BACK")} className="padbtn"><Undo2 size={15} /></button>
            <button onClick={() => api.button("HOME")} className="padbtn"><Home size={15} /></button>
            <button onClick={() => api.button("EXIT")} className="padbtn text-xs">EXIT</button>
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-xl border border-neutral-800 p-5">
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => api.volumeUp()} className="padbtn gap-2"><Plus size={15} /> VOL</button>
              <button onClick={() => api.channelUp()} className="padbtn gap-2"><ChevronUp size={15} /> CH</button>
              <button onClick={() => api.volumeDown()} className="padbtn gap-2"><Minus size={15} /> VOL</button>
              <button onClick={() => api.channelDown()} className="padbtn gap-2"><ChevronDown size={15} /> CH</button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button onClick={() => api.setMute(true)} className="padbtn"><VolumeX size={15} /></button>
              <button onClick={() => api.setMute(false)} className="padbtn"><Volume2 size={15} /></button>
            </div>
          </div>
          <div className="rounded-xl border border-neutral-800 p-5">
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => api.media("play")} className="padbtn"><Play size={15} /></button>
              <button onClick={() => api.media("pause")} className="padbtn"><Pause size={15} /></button>
              <button onClick={() => api.media("stop")} className="padbtn"><Square size={13} /></button>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-neutral-800 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-medium"><MousePointer2 size={15} /> Touchpad</h2>
          <button
            onClick={() => setMouseMode((m) => !m)}
            className={clsx(
              "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
              mouseMode
                ? "bg-[#cc5c52] text-white hover:bg-[#e06b52]"
                : "border border-neutral-700 text-neutral-400 hover:bg-neutral-800",
            )}
          >
            {mouseMode ? "Pointer mode ON — click to exit" : "Enable pointer mode"}
          </button>
        </div>
        <div
          onPointerMove={mouseMode ? onMove : undefined}
          onPointerDown={mouseMode ? (e) => e.button === 0 && api.mouseClick().catch(() => {}) : undefined}
          onWheel={mouseMode ? onWheel : undefined}
          className={clsx(
            "flex h-40 touch-none select-none items-center justify-center rounded-xl border text-xs transition-colors",
            mouseMode
              ? "cursor-crosshair border-[#cc5c52]/60 bg-[#111b27] text-neutral-400"
              : "border-dashed border-neutral-700 bg-neutral-900/60 text-neutral-600",
          )}
        >
          {mouseMode
            ? "active — moving steers the TV pointer · click to click · wheel to scroll"
            : "enable pointer mode above — the TV won't react until you do"}
        </div>
      </section>
    </div>
  );
}
