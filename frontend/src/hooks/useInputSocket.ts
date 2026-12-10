import { useCallback, useEffect, useRef, useState } from 'react';

export interface InputEvent {
  type: 'key' | 'axis' | 'abs' | 'hat' | 'misc' | 'other' | 'error' | 'closed' | 'info';
  code?: number | null;
  value?: number | null;
  name?: string;
  ts?: number;
  error?: string;
  msg?: string;
  devices?: unknown;
  polling?: { hz: number | null; samples: number };
}

/**
 * Connects to the backend WebSocket /ws/input and keeps a live map of
 * guitar state: frets (button press), strum (up/down pulse), whammy
 * (continuous axis), tilt, sticks, d-pad.
 */
export function useInputSocket(devicePath: string | null) {
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState<InputEvent[]>([]);
  const [frets, setFrets] = useState<Record<string, boolean>>({});
  const [strum, setStrum] = useState<{ dir: 'up' | 'down' | null; at: number }>({ dir: null, at: 0 });
  const [whammy, setWhammy] = useState<number>(0);
  const [tilt, setTilt] = useState<boolean>(false);
  const [sticks, setSticks] = useState<{ lx: number; ly: number; rx: number; ry: number }>({ lx: 0, ly: 0, rx: 0, ry: 0 });
  const [dpad, setDpad] = useState<string | null>(null);
  const [polling, setPolling] = useState<{ hz: number | null; samples: number } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const classify = useCallback((ev: InputEvent) => {
    const name = (ev.name ?? '').toUpperCase();
    const v = ev.value ?? 0;
    const pressed = v !== 0;
    if (ev.type === 'info') {
      if (ev.polling) setPolling(ev.polling);
      if (ev.devices) setEvents((e) => [...e.slice(-99), ev]);
      return;
    }
    if (ev.type === 'error') { setEvents((e) => [...e.slice(-99), ev]); return; }
    if (ev.type !== 'key' && ev.type !== 'axis' && ev.type !== 'abs' && ev.type !== 'hat') return;

    // Frets: BTN_SOUTH/EAST/NORTH/WEST/TL or names containing FRET/GREEN..
    const fretMap: [RegExp, string][] = [
      [/SOUTH|GREEN|BTN_1$/, 'green'], [/EAST|RED|BTN_2$/, 'red'],
      [/NORTH|YELLOW|BTN_3$/, 'yellow'], [/WEST|BLUE|BTN_4$/, 'blue'],
      [/^\s*(BTN_TL|L1|ORANGE)/, 'orange'],
    ];
    for (const [re, fret] of fretMap) {
      if (re.test(name)) {
        setFrets((f) => ({ ...f, [fret]: pressed }));
        break;
      }
    }
    if (/STRUM|THUMBL|UP/.test(name) && ev.type === 'key') {
      if (pressed) setStrum({ dir: 'up', at: performance.now() });
    }
    if (/STRUM|THUMBR|DOWN|SPACE/.test(name) && ev.type === 'key') {
      if (pressed) setStrum({ dir: 'down', at: performance.now() });
    }
    if (/TILT|TL2|L2|STAR|Q\b/.test(name)) setTilt(pressed);
    if (/WHEEL|WHAMMY|R?_?Y\b|RY|ABS_RY/.test(name) && (ev.type === 'axis' || ev.type === 'abs')) {
      setWhammy(Math.max(-1, Math.min(1, v / 255)));
    }
    if (/ABS_X|LEFT.*X|LX/.test(name) && ev.type !== 'key') setSticks((s) => ({ ...s, lx: v / 32767 }));
    if (/ABS_Y|LEFT.*Y|LY/.test(name) && ev.type !== 'key') setSticks((s) => ({ ...s, ly: v / 32767 }));
    if (/ABS_RX|RX/.test(name) && ev.type !== 'key') setSticks((s) => ({ ...s, rx: v / 32767 }));
    if (/ABS_RY|RY(?!H)/.test(name) && ev.type !== 'key') setWhammy(Math.max(-1, Math.min(1, v / 32767)));
    if (ev.type === 'hat' || /HAT|DPAD/.test(name)) {
      const code = ev.code ?? 0;
      const dirs: string[] = [];
      if (code & 1) dirs.push('up');
      if (code & 4) dirs.push('down'); // evdev hat encoding: 0=neutral... use value bits loosely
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
        } catch { /* ignore */ }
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

  return { connected, events, frets, strum, whammy, tilt, sticks, dpad, polling };
}
