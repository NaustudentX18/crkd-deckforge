import { useEffect, useState } from 'react';

type UdevStatus = { path: string; exists: boolean; has_mode_0666: boolean; has_uaccess: boolean; content: string; fix_command: string };

export default function UdevFixCard() {
  const [status, setStatus] = useState<UdevStatus | null>(null);
  const [fixing, setFixing] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const check = () => fetch('/api/udev').then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
  useEffect(() => { check(); }, []);

  const healthy = status?.exists && status.has_mode_0666 && status.has_uaccess;

  return (
    <section className="bg-oled-panel border border-oled-edge rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold text-berry-light">udev permissions</h2>
        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
          status === null ? 'bg-gray-800 text-gray-400' : healthy ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
          {status === null ? '…' : healthy ? 'OK — 0666 + uaccess' : 'MISSING / incomplete'}
        </span>
      </div>
      <p className="text-xs text-gray-400 mb-3">
        Rule: <code className="text-gray-300">{status?.path ?? '/etc/udev/rules.d/99-crkd-guitar.rules'}</code>.
        Without it, Steam Input and evdev can silently drop the guitar in Gaming Mode.
      </p>
      <button data-nav disabled={fixing}
              onClick={async () => {
                setFixing(true); setResult(null);
                try {
                  const r = await fetch('/api/udev/install', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
                  });
                  const j = await r.json();
                  setResult(j.installed ? 'Installed + reloaded. Replug the dongle.' : `Needs sudo — run:\n${j.manual_command}`);
                  check();
                } catch (e) { setResult(`failed: ${e}`); }
                setFixing(false);
              }}
              className="w-full px-3 py-2 rounded bg-berry hover:bg-berry-light text-sm font-semibold disabled:opacity-40">
        {fixing ? 'Applying…' : '🔧 One-click udev fix'}
      </button>
      {result && <p className="mt-2 text-xs font-mono text-berry-light whitespace-pre-wrap">{result}</p>}
      {status && !healthy && (
        <details className="mt-2 text-xs text-gray-500">
          <summary className="cursor-pointer">Manual command</summary>
          <code className="block mt-1 font-mono break-all">{status.fix_command}</code>
        </details>
      )}
    </section>
  );
}
