/**
 * Decky QAM (Quick Access Menu) frontend for CRKD DeckForge.
 *
 * Self-contained (no decky-api import): Decky loads dist/index.js as an
 * ES module and calls the default export when the plugin is opened.
 * Shows: CRKD mode badge (Mode 1 gamepad vs Mode 9 KeyJam), connection
 * transport, active profile, and one-press profile switching between
 * Stage Tour / Clone Hero (universal XInput) / KeyJam fallback.
 *
 * The backend port is discovered, never hardcoded: candidates [8765, 8766]
 * are probed in order and the first answering one is cached (matches the
 * backend's own fallback when an existing DeckForge Input Studio holds 8765).
 */
const CANDIDATE_PORTS = [8765, 8766];
let cachedBackend: string | null = null;

async function probeBackend(): Promise<string | null> {
  if (cachedBackend) return cachedBackend;
  for (const port of CANDIDATE_PORTS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1200);
      const r = await fetch(`http://127.0.0.1:${port}/api/devices`, { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) {
        cachedBackend = `http://127.0.0.1:${port}`;
        return cachedBackend;
      }
    } catch { /* try next port */ }
  }
  return null;
}

const PROFILES = [
  { id: 'stage_tour_4452700', label: '🎸 Stage Tour (4452700)', appid: '4452700' },
  { id: 'standard_xinput', label: '🎮 Universal Rhythm (Clone Hero / YARG)', appid: '0' },
  { id: 'keyjam_mode9', label: '⌨️ KeyJam Mode 9 fallback', appid: '0' },
];

interface Status {
  ok: boolean;
  detected?: boolean;
  mode?: string;
  connection?: string;
  active_profile?: string | null;
  error?: string;
  hint?: string;
}

const LOGO_SVG = `<svg width="26" height="26" viewBox="0 0 64 64" style="vertical-align:-6px;margin-right:6px" aria-hidden="true">
  <defs><radialGradient id="bbqam" cx="50%" cy="38%" r="72%">
    <stop offset="0%" stop-color="#7ec8ff"/><stop offset="34%" stop-color="#4da6ff"/>
    <stop offset="62%" stop-color="#6d5bd0"/><stop offset="100%" stop-color="#2a1a6e"/>
  </radialGradient></defs>
  <path d="M32 4 C 48 4, 58 14, 58 26 C 58 42, 44 52, 32 61 C 20 52, 6 42, 6 26 C 6 14, 16 4, 32 4 Z"
        fill="url(#bbqam)" stroke="#f5efe0" stroke-width="2.4"/>
  <rect x="18" y="18.5" width="28" height="3.6" rx="1.8" fill="#3ddc84"/>
  <rect x="18" y="24.5" width="28" height="3.6" rx="1.8" fill="#ff4d4d"/>
  <rect x="18" y="30.5" width="28" height="3.6" rx="1.8" fill="#ffd23d"/>
  <rect x="18" y="36.5" width="28" height="3.6" rx="1.8" fill="#4da6ff"/>
  <rect x="18" y="42.5" width="28" height="3.6" rx="1.8" fill="#ff9a3d"/>
</svg>`;

async function fetchStatus(): Promise<Status> {
  const backend = await probeBackend();
  if (!backend) return { ok: false, error: 'no backend on ports 8765/8766', hint: 'backend offline' };
  try {
    const devs = await fetch(`${backend}/api/devices`).then((r) => r.json());
    const active = await fetch(`${backend}/api/active-profile`).then((r) => r.json());
    return {
      ok: true,
      detected: devs.crkd?.detected,
      mode: devs.crkd?.mode,
      connection: devs.crkd?.connection,
      active_profile: active.profile_id,
    };
  } catch (e) {
    cachedBackend = null; // stale cache — re-probe next refresh
    return { ok: false, error: String(e), hint: 'backend offline' };
  }
}

async function applyProfile(id: string, appid: string) {
  const backend = await probeBackend();
  if (!backend) return;
  await fetch(`${backend}/api/profiles/${id}/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile_id: id, appid }),
  });
}

function render(root: HTMLElement, s: Status) {
  root.innerHTML = `
    <div style="font-family:system-ui;padding:12px;color:#eee;background:#111827;border-radius:12px">
      <h2 style="margin:0 0 8px">${LOGO_SVG}CRKD DeckForge</h2>
      <p style="margin:0 0 12px;font-size:13px;color:${s.ok ? (s.detected ? '#3ddc84' : '#ffd23d') : '#ff4d4d'}">
        ${s.ok
          ? `${s.detected ? `Connected — ${s.mode === 'gamepad' ? 'Mode 1 Gamepad' : s.mode === 'keyjam' ? 'Mode 9 KeyJam' : s.mode} via ${s.connection}` : 'No CRKD device detected'}`
          : `Backend unreachable: ${s.error ?? ''} ${s.hint ?? ''}`}
      </p>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${PROFILES.map((p) => `
          <button data-id="${p.id}" data-appid="${p.appid}"
            style="padding:10px;border-radius:8px;border:1px solid ${s.active_profile === p.id ? '#8b7ce8' : '#374151'};
                   background:${s.active_profile === p.id ? '#4a3a9e' : '#1f2937'};color:#fff;text-align:left;cursor:pointer">
            ${p.label} ${s.active_profile === p.id ? '✓ active' : ''}
          </button>`).join('')}
      </div>
    </div>`;
  root.querySelectorAll<HTMLButtonElement>('button[data-id]').forEach((b) =>
    b.addEventListener('click', () => { void applyProfile(b.dataset.id!, b.dataset.appid!); setTimeout(refresh, 600); }));
}

let timer: number | undefined;
async function refresh() {
  const root = document.getElementById('decky-root') ?? document.body;
  render(root, await fetchStatus());
}

export default function pluginMain() {
  void refresh();
  timer = window.setInterval(() => void refresh(), 5000);
  return () => { if (timer) clearInterval(timer); };
}