import { useEffect, useState } from "react";
import type { Settings, TvStatus } from "../shared/types";

const api = window.forgewebos;

export default function SettingsPanel({ status }: { status: TvStatus }) {
  const [s, setS] = useState<Settings | null>(null);

  useEffect(() => { api.getSettings().then(setS); }, []);

  if (!s) return null;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <section className="rounded-xl border border-neutral-800 p-4">
        <h2 className="mb-3 text-sm font-medium text-neutral-300">Connection</h2>
        <label className="mb-1 block text-xs text-neutral-500">TV host</label>
        <div className="flex gap-2">
          <input
            value={s.host}
            onChange={(e) => setS({ ...s, host: e.target.value })}
            className="inp"
          />
          <button
            onClick={() => api.saveSettings({ ...s, clientKey: "", sshPass: "" })}
            className="rounded-lg bg-neutral-800 px-3 text-sm hover:bg-neutral-700"
          >
            Save
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-neutral-800 p-4">
        <h2 className="mb-3 text-sm font-medium text-neutral-300">Pairing</h2>
        <p className="mb-3 text-xs text-neutral-500">
          The client-key is stored encrypted locally. Forgetting it forces the TV to show
          the pairing prompt again on next connect.
        </p>
        <button
          onClick={() => api.forgetPairing()}
          className="rounded-lg border border-red-900/60 px-3 py-1.5 text-sm text-red-400 hover:bg-red-950/40"
        >
          Forget pairing
        </button>
      </section>

      <section className="rounded-xl border border-neutral-800 p-4">
        <h2 className="mb-2 text-sm font-medium text-neutral-300">Status</h2>
        <pre className="overflow-auto rounded-lg bg-neutral-950 p-3 font-mono text-[11px] text-neutral-500">
          {JSON.stringify(status, null, 2)}
        </pre>
      </section>
    </div>
  );
}
