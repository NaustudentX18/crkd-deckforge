import { useCallback, useEffect, useRef, useState } from 'react';

export interface InputEvent {
  type: 'key' | 'rel' | 'abs' | 'axis' | 'misc' | 'other' | 'error' | 'closed' | 'info' | 'hat';
  code?: number | null;
  value?: number | null;
  name?: string;
  ts?: number;
  error?: string;
  msg?: string;
  devices?: unknown;
  polling?: { hz: number | null; samples: number };
}

/** Live guitar state consumed by <GuitarVisualizer />. */
export interface GuitarState {
  connected: boolean;
  frets: Record<string, boolean>;               // green|red|yellow|blue|orange
  strum: { dir: 'up' | 'down' | null; at: number };
  whammy: number;                               // 0.0 (rest) .. 1.0 (full dive)
  tilt: boolean;                                // tilt/overdrive active
  sticks: { lx: number; ly: number; rx: number; ry: number }; // -1..1
  buttons: Record<string, boolean>;             // A B X Y LB RB LT RT VIEW MENU CRKD
  dpad: string | null;                          // e.g. 'up+left'
  polling: { hz: number | null; samples: number } | null;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const clampN = (v: number) => Math.max(-1, Math.min(1, v));
/** Normalize a 16-bit axis value to -1..1. */
const axis = (v: number) => clampN(v / 32767);

/** Nav-hub button mapping by evdev code (gamepad convention). */
const HUB_BY_CODE: Record<number, string> = {
  304: 'A', 305: 'B', 306: 'X', 307: 'Y',
  310: 'LB', 311: 'RB', 312: 'LT', 313: 'RT',
  314: 'VIEW', 315: 'MENU', 316: 'CRKD',
};
const HUB_BY_NAME: [RegExp, string][] = [
  [/^(BTN_SOUTH|GAMEPAD_A|\bA\b)$/, 'A'],
  [/^(BTN_EAST|GAMEPAD_B|\bB\b)$/, 'B'],
  [/^(BTN_NORTH|GAMEPAD_X|\bX\b)$/, 'X'],
  [/^(BTN_WEST|GAMEPAD_Y|\bY\b)$/, 'Y'],
  [/^(BTN_TL|LB|L1)$/, 'LB'],
  [/^(BTN_TR|RB|R1)$/, 'RB'],
  [/^(BTN_TL2|LT|L2)$/, 'LT'],
  [/^(BTN_TR2|RT|R2)$/, 'RT'],
  [/^(BTN_SELECT|VIEW|BACK)$/, 'VIEW'],
  [/^(BTN_START|MENU|OPTIONS)$/, 'MENU'],
  [/^(BTN_MODE|GUIDE|CRKD|HOME)$/, 'CRKD'],
];

/**
 * Connects to the backend WebSocket /ws/input (auto-reconnecting) and keeps
 * a live map of guitar state: 5 frets, strum pulses, whammy 0..1, tilt,
 * both sticks, the 8-button nav hub + View/Menu/CRKD, and the d-pad.
 *
 * Classification rules are anchored on purpose: loose substrings like
 * "UP"/"DOWN"/"RY" used to mis-fire on BTN_DPAD_UP and the nav-hub Y
 * button, which made the strum bar and whammy jump on ordinary navigation.
 */
export function useInputSocket(devicePath: string | null): GuitarState & { events: InputEvent[] } {
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState<InputEvent[]>([]);
  const [frets, setFrets] = useState<Record<string, boolean>>({});
  const [strum, setStrum] = useState<{ dir: 'up' | 'down' | null; at: number }>({ dir: null, at: 0 });
  const [whammy, setWhammy] = useState<number>(0);
  const [tilt, setTilt] = useState<boolean>(false);
  const [sticks, setSticks] = useState<{ lx: number; ly: number; rx: number; ry: number }>({ lx: 0, ly: 0, rx: 0, ry: 0 });
  const [buttons, setButtons] = useState<Record<string, boolean>>({});
  const [dpad, setDpad] = useState<string | null>(null);
  const [polling, setPolling] = useState<{ hz: number | null; samples: number } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const classify = useCallback((ev: InputEvent) => {
    const name = (ev.name ?? '').toUpperCase();
    const code = ev.code ?? -1;
    const v = ev.value ?? 0;
    const pressed = v !== 0;
    if (ev.type === 'info') {
      if (ev.polling) setPolling(ev.polling);
      if (ev.devices) setEvents((e) => [...e.slice(-99), ev]);
      return;
    }
    if (ev.type === 'error' || ev.type === 'closed') { setEvents((e) => [...e.slice(-199), ev]); return; }
    if (ev.type !== 'key' && ev.type !== 'abs' && ev.type !== 'axis' && ev.type !== 'rel') return;

    // --- 5 neck frets -----------------------------------------------------
    const fretMap: [RegExp, string][] = [
      [/(BTN_SOUTH|GREEN|FRET_?1|\bBTN_1$)/, 'green'],
      [/(BTN_EAST|RED|FRET_?2|\bBTN_2$)/, 'red'],
      [/(BTN_NORTH|YELLOW|FRET_?3|\bBTN_3$)/, 'yellow'],
      [/(BTN_WEST|BLUE|FRET_?4|\bBTN_4$)/, 'blue'],
      [/(BTN_TL|ORANGE|FRET_?5)/, 'orange'],
    ];
    for (const [re, fret] of fretMap) {
      if (re.test(name)) { setFrets((f) => ({ ...f, [fret]: pressed })); break; }
    }

    // --- 8-button nav hub + View/Menu/CRKD --------------------------------
    let hub: string | undefined;
    if (HUB_BY_CODE[code]) hub = HUB_BY_CODE[code];
    else for (const [re, b] of HUB_BY_NAME) { if (re.test(name)) { hub = b; break; } }
    if (hub && ev.type === 'key') setButtons((b) => ({ ...b, [hub as string]: pressed }));

    // --- strum bar (anchored: never fires on d-pad or hub buttons) --------
    if (ev.type === 'key') {
      if (/^(BTN_THUMBL|STRUM_UP|STRUM.*UP)$/.test(name) || name === 'KEY_W') {
        if (pressed) setStrum({ dir: 'up', at: performance.now() });
      }
      if (/^(BTN_THUMBR|STRUM_DOWN|STRUM.*DOWN)$/.test(name) || name === 'KEY_SPACE') {
        if (pressed) setStrum({ dir: 'down', at: performance.now() });
      }
      if (/STRUM/.test(name) && !/UP|DOWN/.test(name) && pressed) {
        setStrum({ dir: v > 0 ? 'down' : 'up', at: performance.now() });
      }
    }

    // --- tilt / overdrive --------------------------------------------------
    if (/TILT|OVERDRIVE|STAR|KEY_Q$/.test(name)) setTilt(pressed && ev.type === 'key');

    // --- whammy bar (0.0 rest .. 1.0 full dive) ----------------------------
    // Dedicated whammy axis names, or the Z axes; normalized 0..1.
    if ((ev.type === 'abs' || ev.type === 'axis') &&
        (/WHAMMY|WHEEL|EXPRESSION|PEDAL|SWELL/.test(name) || code === 2 || code === 5)) {
      setWhammy(clamp01((v + 32767) / 65534));
    }

    // --- sticks: left = LX/LY, right knob = RX/RY or KNOB names ------------
    if (ev.type !== 'key') {
      if (/ABS_X$|^LEFT.*X|\bLX\b/.test(name) && code !== 3) setSticks((s) => ({ ...s, lx: axis(v) }));
      if (/ABS_Y$|^LEFT.*Y|\bLY\b/.test(name) && code !== 4) setSticks((s) => ({ ...s, ly: axis(v) }));
      if (/ABS_RX$|KNOB.*X|\bRX\b/.test(name) && code === 3) setSticks((s) => ({ ...s, rx: axis(v) }));
      if (/ABS_RY$|KNOB.*Y|\bRY\b/.test(name) && code === 4) setSticks((s) => ({ ...s, ry: axis(v) }));
    }

    // --- d-pad (ABS_HAT0X=16/ABS_HAT0Y=23, values -1/0/1) -------------------
    if (code === 16 || /HAT0?X|DPAD.*X/.test(name)) {
      setDpad((d) => {
        const parts = (d ?? '').split('+').filter(Boolean);
        const i = parts.indexOf('left'); if (i >= 0) parts.splice(i, 1);
        const j = parts.indexOf('right'); if (j >= 0) parts.splice(j, 1);
        if (v < 0) parts.push('left'); else if (v > 0) parts.push('right');
        return parts.length ? parts.join('+') : null;
      });
    }
    if (code === 23 || /HAT0?Y|DPAD.*Y/.test(name)) {
      setDpad((d) => {
        const parts = (d ?? '').split('+').filter(Boolean);
        const i = parts.indexOf('up'); if (i >= 0) parts.splice(i, 1);
        const j = parts.indexOf('down'); if (j >= 0) parts.splice(j, 1);
        if (v < 0) parts.push('up'); else if (v > 0) parts.push('down');
        return parts.length ? parts.join('+') : null;
      });
    }
    // packed-hat fallback: some controllers emit bit values in ABS_HAT codes;
    // handled above via value bits when |v| > 1.
    if ((code === 16 || code === 23) && Math.abs(v) > 1) {
      const dirs: string[] = [];
      if (v & 1) dirs.push('up');
      if (v & 2) dirs.push('right');
      if (v & 4) dirs.push('down');
      if (v & 8) dirs.push('left');
      setDpad(dirs.length ? dirs.join('+') : null);
    }
  }, []);

  useEffect(() => {
    if (!devicePath) { setConnected(false); return; }
    let closed = false;
    let retry: number;
    const connect = () => {
      if (closed) return;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws/input`);
      wsRef.current = ws;
      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify({ action: 'start', path: devicePath }));
      };
      ws.onmessage = (m) => {
        try {
          const ev = JSON.parse(m.data) as InputEvent;
          classify(ev);
          setEvents((e) => [...e.slice(-199), ev]);
        } catch { /* ignore malformed frames */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!closed) retry = window.setTimeout(connect, 1500);
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      wsRef.current?.close();
    };
  }, [devicePath, classify]);

  return { connected, events, frets, strum, whammy, tilt, sticks, buttons, dpad, polling };
}