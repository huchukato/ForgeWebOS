import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp,
  Circle, Home, Minus, Pause, Play, Plus, Square, Undo2, Volume2, VolumeX,
} from "lucide-react";

const api = window.forgewebos;

export default function RemotePanel() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section className="rounded-xl border border-neutral-800 p-5">
          <div className="grid grid-cols-3 gap-2">
            <div />
            <button onClick={() => api.button("UP")} className="padbtn"><ArrowUp size={18} /></button>
            <div />
            <button onClick={() => api.button("LEFT")} className="padbtn"><ArrowLeft size={18} /></button>
            <button onClick={() => api.button("ENTER")} className="flex h-12 items-center justify-center rounded-xl border border-[#a50034] bg-[#a50034]/20 text-white hover:bg-[#a50034]/40">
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
    </div>
  );
}
