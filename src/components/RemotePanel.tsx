import { useRef } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp,
  Circle, Home, Minus, MousePointer2, Pause, Play, Plus, Square, Undo2, Volume2, VolumeX,
} from "lucide-react";

const api = window.forgewebos;

export default function RemotePanel() {
  const acc = useRef({ dx: 0, dy: 0, t: 0 });
  const onMove = (e: React.PointerEvent) => {
    acc.current.dx += e.movementX;
    acc.current.dy += e.movementY;
    const now = performance.now();
    if (now - acc.current.t < 30) return;
    acc.current.t = now;
    const { dx, dy } = acc.current;
    acc.current.dx = 0; acc.current.dy = 0;
    if (dx || dy) api.mouseMove(dx * 2, dy * 2).catch(() => {});
  };
  const onWheel = (e: React.WheelEvent) => {
    const dx = Math.max(-4, Math.min(4, Math.round(e.deltaX / 40)));
    const dy = Math.max(-4, Math.min(4, Math.round(e.deltaY / 40)));
    if (dx || dy) api.mouseScroll(dx, dy).catch(() => {});
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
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
        <h2 className="mb-3 flex items-center gap-2 text-sm font-medium"><MousePointer2 size={15} /> Touchpad</h2>
        <div
          onPointerMove={onMove}
          onPointerDown={(e) => e.button === 0 && api.mouseClick().catch(() => {})}
          onWheel={onWheel}
          className="flex h-40 cursor-crosshair touch-none select-none items-center justify-center rounded-xl border border-dashed border-neutral-700 bg-neutral-900/60 text-xs text-neutral-600 transition-colors hover:border-[#cc5c52]/50 hover:bg-[#111b27]"
        >
          move the mouse here — the TV pointer follows · click to click · wheel to scroll
        </div>
      </section>
    </div>
  );
}
