import { useEffect, useState } from 'react';

type Profile = { id: string; name: string; description: string; mode_dial: string; platform_slider: string; target_appid: string; binding_count: number; error?: string };
type Game = { appid: string; name: string; featured: boolean; category: string };
type Shortcut = { shortcut_id?: string; appid: string; name: string; exe: string; category: string };

export default function SteamProfileEditor() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<string>('');
  const [appid, setAppid] = useState('4452700');
  const [preview, setPreview] = useState<string>('');
  const [applyResult, setApplyResult] = useState<unknown>(null);
  const [backups, setBackups] = useState<{ name: string; path: string; size: number }[]>([]);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    try {
      const [p, g, b] = await Promise.all([
        fetch('/api/profiles').then((r) => r.json()),
        fetch('/api/games').then((r) => r.json()),
        fetch('/api/profiles/backups').then((r) => r.json()),
      ]);
      setProfiles(p ?? []);
      setGames(g?.installed ?? []);
      setShortcuts(g?.shortcuts ?? []);
      setBackups(b ?? []);
      setSelectedProfile((cur) => cur || (p?.[0]?.id ?? ''));
    } catch { /* offline */ }
  };
  useEffect(() => { reload(); }, []);

  useEffect(() => {
    if (!selectedProfile) return;
    fetch(`/api/profiles/${selectedProfile}/preview`).then((r) => r.text()).then(setPreview).catch(() => setPreview(''));
  }, [selectedProfile]);

  const apply = async () => {
    if (!selectedProfile) return;
    setBusy(true);
    setApplyResult(null);
    try {
      const r = await fetch(`/api/profiles/${selectedProfile}/apply`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: selectedProfile, appid: appid || '0' }),
      });
      setApplyResult(await r.json());
      reload();
    } catch (e) {
      setApplyResult({ error: String(e) });
    }
    setBusy(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* left: targets */}
      <section className="bg-oled-panel border border-oled-edge rounded-xl p-4 space-y-4">
        <div>
          <h2 className="font-semibold mb-2 text-berry-light">1 · Target app</h2>
          <input data-nav value={appid} onChange={(e) => setAppid(e.target.value)}
                 placeholder="AppID (e.g. 4452700)"
                 className="w-full bg-oled-card border border-oled-edge rounded px-3 py-2 text-sm mb-2" />
          <div className="flex flex-wrap gap-1">
            <button data-nav onClick={() => setAppid('4452700')}
                    className={`px-2 py-1 rounded text-xs border ${appid === '4452700' ? 'bg-berry border-berry' : 'border-oled-edge hover:bg-oled-edge'}`}>
              ★ Stage Tour 4452700
            </button>
            {games.filter((g) => g.featured).map((g) => (
              <button key={g.appid} data-nav onClick={() => setAppid(g.appid)}
                      className="px-2 py-1 rounded text-xs border border-oled-edge hover:bg-oled-edge">{g.name}</button>
            ))}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-gray-400 mb-1">Installed rhythm titles</h3>
          <ul className="text-xs space-y-1 max-h-40 overflow-auto">
            {games.filter((g) => g.category !== 'other').slice(0, 20).map((g) => (
              <li key={g.appid} className="flex justify-between gap-2">
                <span className={g.featured ? 'text-berry-light font-semibold' : ''}>{g.name}</span>
                <button data-nav className="text-gray-500 hover:text-white" onClick={() => setAppid(g.appid)}>{g.appid}</button>
              </li>
            ))}
            {!games.length && <li className="text-gray-600">No Steam library detected (or Steam not installed here).</li>}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-gray-400 mb-1">Non-Steam shortcuts</h3>
          <ul className="text-xs space-y-1 max-h-32 overflow-auto">
            {shortcuts.map((s) => (
              <li key={s.shortcut_id ?? s.appid} className="text-gray-300">{s.name} <span className="text-gray-600">({s.exe || 'no exe'})</span></li>
            ))}
            {!shortcuts.length && <li className="text-gray-600">None found in shortcuts.vdf.</li>}
          </ul>
        </div>
      </section>

      {/* middle: profile picker + write */}
      <section className="bg-oled-panel border border-oled-edge rounded-xl p-4 space-y-3">
        <h2 className="font-semibold text-berry-light">2 · Profile</h2>
        {profiles.map((p) => (
          <button key={p.id} data-nav onClick={() => setSelectedProfile(p.id)}
                  className={`w-full text-left p-3 rounded-lg border ${selectedProfile === p.id ? 'border-berry bg-berry/10' : 'border-oled-edge bg-oled-card hover:bg-oled-edge'}`}>
            <p className="font-medium text-sm">{p.name}</p>
            <p className="text-xs text-gray-400 mt-1">{p.description}</p>
            <p className="text-[11px] text-gray-500 mt-1">Mode Dial: {p.mode_dial} · Slider: {p.platform_slider} · {p.binding_count} bindings</p>
          </button>
        ))}
        {!profiles.length && <p className="text-sm text-gray-500">No profiles found in backend/profiles/.</p>}
        <button data-nav onClick={apply} disabled={busy || !selectedProfile}
                className="w-full py-3 rounded-lg bg-berry hover:bg-berry-light font-semibold disabled:opacity-40">
          {busy ? 'Writing…' : '⚡ Write .vdf to Steam (with backup)'}
        </button>
        {applyResult !== null && (
          <pre className="text-[11px] font-mono bg-oled-card border border-oled-edge rounded p-2 overflow-auto max-h-48 whitespace-pre-wrap">
            {JSON.stringify(applyResult, null, 2)}
          </pre>
        )}
        {!!backups.length && (
          <div>
            <h3 className="text-sm font-semibold text-gray-400 mb-1">Timestamped backups</h3>
            <ul className="text-[11px] font-mono text-gray-500 space-y-0.5 max-h-28 overflow-auto">
              {backups.map((b) => <li key={b.path}>{b.name} ({b.size}B)</li>)}
            </ul>
          </div>
        )}
      </section>

      {/* right: preview + reload */}
      <section className="bg-oled-panel border border-oled-edge rounded-xl p-4 space-y-3">
        <h2 className="font-semibold text-berry-light">3 · Generated .vdf preview</h2>
        <pre className="text-[11px] font-mono bg-black/60 border border-oled-edge rounded p-3 overflow-auto max-h-[45vh] whitespace-pre text-gray-300">
          {preview || 'Select a profile…'}
        </pre>
        <button data-nav onClick={async () => {
            try { await fetch('/api/steam/reload', { method: 'POST' }); } catch { /* ignore */ }
            alert('Steam URI triggered if possible. In Gaming Mode you may still need to reconnect the controller or restart Steam for controller_config to reload.');
          }}
                className="w-full py-2 rounded-lg bg-oled-card hover:bg-oled-edge border border-oled-edge text-sm">
          🔄 Reload Steam Input / Apply Now
        </button>
      </section>
    </div>
  );
}
