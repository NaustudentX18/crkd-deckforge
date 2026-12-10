import { useEffect, useMemo, useState } from 'react';
import { useGamepadNav } from './hooks/useGamepadNav';
import { useInputSocket } from './hooks/useInputSocket';
import BrandLogo from './components/BrandLogo';
import GuitarVisualizer from './components/GuitarVisualizer';
import ModeGuideModal from './components/ModeGuideModal';
import SteamProfileEditor from './components/SteamProfileEditor';
import UdevFixCard from './components/UdevFixCard';

type DeviceInfo = { path: string; name: string; is_crkd: boolean; is_gamepad: boolean; is_keyboard: boolean; bus: string; vid: string | null; pid: string | null };
type CrkdStatus = { detected: boolean; mode: string; connection: string; devices: DeviceInfo[] };

const TABS = ['Dashboard', 'Live Tester', 'Steam VDF Mapper', 'Diagnostics'] as const;

export default function App() {
  const [tab, setTab] = useState(0);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [crkd, setCrkd] = useState<CrkdStatus | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [evdevOk, setEvdevOk] = useState<boolean | null>(null);
  useGamepadNav(true);

  const refresh = async () => {
    try {
      const r = await fetch('/api/devices');
      const j = await r.json();
      setDevices(j.devices ?? []);
      setCrkd(j.crkd ?? null);
      setEvdevOk(j.evdev_available);
      setSelected((cur) => {
        if (cur && (j.devices ?? []).some((d: DeviceInfo) => d.path === cur)) return cur;
        const crkdDev = (j.devices ?? []).find((d: DeviceInfo) => d.is_crkd);
        return crkdDev?.path ?? (j.devices ?? [])[0]?.path ?? null;
      });
    } catch { /* backend offline */ }
  };

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, []);

  const input = useInputSocket(selected);
  const crkdDev = useMemo(() => devices.find((d) => d.path === selected), [devices, selected]);

  return (
    <div className="h-full flex flex-col">
      {/* header */}
      <header className="flex items-center gap-3 px-4 py-2 border-b border-oled-edge bg-oled-panel">
        <BrandLogo size={34} />
        <h1 className="text-lg font-bold tracking-wide">
          CRKD <span className="text-berry-light">DeckForge</span>
          <span className="ml-2 align-middle text-[9px] font-semibold uppercase tracking-[0.25em] text-slate-500">Studio</span>
        </h1>
        <span className={`ml-2 px-2 py-0.5 rounded text-xs font-semibold ${
          crkd?.detected
            ? crkd.mode === 'gamepad' ? 'bg-green-900 text-green-300' : 'bg-yellow-900 text-yellow-300'
            : 'bg-gray-800 text-gray-400'}`}>
          {crkd?.detected ? `Mode ${crkd.mode === 'gamepad' ? '1–8 Gamepad' : '9 KeyJam'} · ${crkd.connection}` : 'No CRKD detected'}
        </span>
        <span className={`px-2 py-0.5 rounded text-xs ${input.connected ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
          {input.connected ? `WS live${input.polling?.hz ? ` · ~${input.polling.hz}Hz` : ''}` : 'WS offline'}
        </span>
        <div className="flex-1" />
        <select data-nav value={selected ?? ''} onChange={(e) => setSelected(e.target.value || null)}
                className="bg-oled-card border border-oled-edge rounded px-2 py-1 text-sm max-w-[280px]">
          <option value="">— select device —</option>
          {devices.map((d) => (
            <option key={d.path} value={d.path}>{d.name} {d.is_crkd ? '★' : ''} ({d.path})</option>
          ))}
        </select>
        <button data-nav onClick={() => setShowGuide(true)} className="px-3 py-1.5 rounded bg-berry hover:bg-berry-light text-white text-sm">
          Mode Guide
        </button>
      </header>

      {/* tabs */}
      <nav className="flex gap-1 px-4 py-2 bg-oled-bg border-b border-oled-edge">
        {TABS.map((t, i) => (
          <button key={t} data-nav onClick={() => setTab(i)}
                  className={`px-4 py-2 rounded-t text-sm font-medium ${tab === i ? 'tab-active' : 'bg-oled-card hover:bg-oled-edge'}`}>
            {t}
          </button>
        ))}
      </nav>

      <main className="flex-1 overflow-auto p-4">
        {tab === 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="lg:col-span-2 bg-oled-panel border border-oled-edge rounded-xl p-4">
              <h2 className="font-semibold mb-3 text-berry-light">Live Guitar Visualizer</h2>
              <GuitarVisualizer
                frets={input.frets} strum={input.strum} whammy={input.whammy}
                tilt={input.tilt} sticks={input.sticks} buttons={input.buttons} dpad={input.dpad}
              />
            </section>
            <section className="space-y-4">
              <UdevFixCard />
              <section className="bg-oled-panel border border-oled-edge rounded-xl p-4">
                <h2 className="font-semibold mb-2 text-berry-light">Connection</h2>
                <dl className="text-sm space-y-1">
                  <div className="flex justify-between"><dt className="text-gray-400">CRKD detected</dt><dd>{crkd?.detected ? 'Yes ★' : 'No'}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-400">Enumeration</dt><dd>{crkd?.mode ?? '—'}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-400">Transport</dt><dd>{crkd?.connection ?? '—'}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-400">evdev</dt><dd>{evdevOk === null ? '…' : evdevOk ? 'available' : 'missing (fallback mode)'}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-400">Selected</dt><dd className="truncate max-w-[160px]">{crkdDev?.name ?? '—'}</dd></div>
                </dl>
                <PollingButton device={selected} />
              </section>
              <ModeGuideTeaser onOpen={() => setShowGuide(true)} />
            </section>
          </div>
        )}

        {tab === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 h-full">
            <section className="lg:col-span-3 bg-oled-panel border border-oled-edge rounded-xl p-4">
              <h2 className="font-semibold mb-3 text-berry-light">Input Tester — press frets, strum, tilt, move the whammy</h2>
              <GuitarVisualizer
                frets={input.frets} strum={input.strum} whammy={input.whammy}
                tilt={input.tilt} sticks={input.sticks} buttons={input.buttons} dpad={input.dpad} large
              />
            </section>
            <section className="lg:col-span-2 bg-oled-panel border border-oled-edge rounded-xl p-4 flex flex-col">
              <h2 className="font-semibold mb-2 text-berry-light">Raw event log</h2>
              <div className="flex-1 overflow-auto font-mono text-xs space-y-0.5" id="event-log">
                {input.events.slice(-120).map((ev, i) => (
                  <div key={i} className={ev.type === 'error' ? 'text-red-400' : ev.type === 'key' ? 'text-green-300' : 'text-gray-300'}>
                    [{ev.type}] {ev.name ?? ''} = {ev.value ?? ''}
                  </div>
                ))}
                {!input.events.length && <div className="text-gray-500">Waiting for events… select a device in the header.</div>}
              </div>
            </section>
          </div>
        )}

        {tab === 2 && <SteamProfileEditor />}
        {tab === 3 && <Diagnostics evdevOk={evdevOk} />}
      </main>

      {showGuide && <ModeGuideModal onClose={() => setShowGuide(false)} />}
    </div>
  );
}

function PollingButton({ device }: { device: string | null }) {
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-3">
      <button data-nav disabled={!device || busy}
              onClick={async () => {
                if (!device) return;
                setBusy(true); setResult(null);
                try {
                  const r = await fetch(`/api/polling?device=${encodeURIComponent(device)}`);
                  const j = await r.json();
                  setResult(j.verdict ?? JSON.stringify(j));
                } catch { setResult('request failed'); }
                setBusy(false);
              }}
              className="w-full px-3 py-2 rounded bg-oled-card hover:bg-oled-edge border border-oled-edge text-sm disabled:opacity-40">
        {busy ? 'Measuring… (1.5 s)' : 'Verify polling rate'}
      </button>
      {result && <p className="mt-2 text-sm text-berry-light">{result}</p>}
    </div>
  );
}

function ModeGuideTeaser({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="bg-oled-panel border border-oled-edge rounded-xl p-4">
      <h2 className="font-semibold mb-1 text-berry-light">Platform Slider & Mode Dial</h2>
      <p className="text-sm text-gray-400 mb-2">PC / NS / AN / PS slider + Mode Dial 1–9. Mode 1 = XInput gamepad, Mode 9 = KeyJam keyboard+mouse.</p>
      <button data-nav onClick={onOpen} className="px-3 py-2 rounded bg-oled-card hover:bg-oled-edge border border-oled-edge text-sm w-full">
        Open visual cheat-sheet
      </button>
    </section>
  );
}

function Diagnostics({ evdevOk }: { evdevOk: boolean | null }) {
  const [logs, setLogs] = useState<string>('');
  useEffect(() => {
    fetch('/api/devices').then((r) => r.json()).then((j) => setLogs(JSON.stringify(j, null, 2))).catch(() => setLogs('backend unreachable'));
  }, []);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <section className="bg-oled-panel border border-oled-edge rounded-xl p-4">
        <h2 className="font-semibold mb-2 text-berry-light">Environment</h2>
        <ul className="text-sm space-y-1 list-disc list-inside text-gray-300">
          <li>evdev streaming: {evdevOk === null ? 'checking…' : evdevOk ? 'OK' : 'unavailable — UI falls back to /proc parsing'}</li>
          <li>Udev rule: see Udev Fix card on Dashboard</li>
          <li>State dir: ~/.local/share/crkd-deckforge (writable, SteamOS-safe)</li>
          <li>Service: crkd-deckforge.service (systemd user, port {location.port || 8765} — falls back to 8766 if 8765 is taken)</li>
        </ul>
      </section>
      <section className="bg-oled-panel border border-oled-edge rounded-xl p-4">
        <h2 className="font-semibold mb-2 text-berry-light">Raw /api/devices</h2>
        <pre className="text-xs font-mono overflow-auto max-h-[60vh] whitespace-pre-wrap text-gray-300">{logs}</pre>
      </section>
    </div>
  );
}
