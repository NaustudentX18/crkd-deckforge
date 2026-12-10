/**
 * Decky QAM (Quick Access Menu) frontend for CRKD DeckForge.
 *
 * Self-contained (no decky-api import): Decky loads dist/index.js as an
 * ES module and calls the default export when the plugin is opened.
 * Shows: CRKD mode badge (Mode 1 gamepad vs Mode 9 KeyJam), connection
 * transport, active profile, and one-press profile switching between
 * Stage Tour / Clone Hero (universal XInput) / KeyJam fallback.
 */
const BACKEND = 'http://127.0.0.1:8765';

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

async function fetchStatus(): Promise<Status> {
  try {
    const devs = await fetch(`${BACKEND}/api/devices`).then((r) => r.json());
    const active = await fetch(`${BACKEND}/api/active-profile`).then((r) => r.json());
    return {
      ok: true,
      detected: devs.crkd?.detected,
      mode: devs.crkd?.mode,
      connection: devs.crkd?.connection,
      active_profile: active.profile_id,
    };
  } catch (e) {
    return { ok: false, error: String(e), hint: 'backend offline' };
  }
}

async function applyProfile(id: string, appid: string) {
  await fetch(`${BACKEND}/api/profiles/${id}/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile_id: id, appid }),
  });
}

function render(root: HTMLElement, s: Status) {
  root.innerHTML = `
    <div style="font-family:system-ui;padding:12px;color:#eee;background:#111827;border-radius:12px">
      <h2 style="margin:0 0 8px">CRKD DeckForge</h2>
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
