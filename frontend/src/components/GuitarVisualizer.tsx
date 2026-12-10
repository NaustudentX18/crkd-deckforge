/**
 * CRKD Gibson Les Paul "Blueberry Burst Pro" live visualizer.
 *
 * Detailed single-cutaway SVG: blueberry-burst radial finish with flame-maple
 * shading, cream binding + pickguard, dual humbuckers and bridge hardware.
 * Fully reactive to the WebSocket guitar state:
 *   - 5 neck frets (green/red/yellow/blue/orange) glow on press
 *   - strum bar (up/down/neutral) with vertical offset + highlight
 *   - whammy bar 0.0–1.0 with angular rotation and % readout
 *   - tilt/overdrive badge
 *   - 8-button nav hub (A/B/X/Y/LB/RB/LT/RT)
 *   - right knob stick (x/y) + left stick (x/y)
 *   - headstock d-pad (up/down/left/right) + View/Menu/CRKD buttons
 */
const FRET_COLORS: Record<string, string> = {
  green: '#3ddc84', red: '#ff4d4d', yellow: '#ffd23d', blue: '#4da6ff', orange: '#ff9a3d',
};

interface Props {
  frets?: Record<string, boolean>;
  strum?: { dir: 'up' | 'down' | null; at: number };
  whammy?: number;
  tilt?: boolean;
  sticks?: { lx: number; ly: number; rx: number; ry: number };
  buttons?: Record<string, boolean>;
  dpad?: string | null;
  large?: boolean;
}

export default function GuitarVisualizer({
  frets = {}, strum = { dir: null, at: 0 }, whammy = 0, tilt = false,
  sticks = { lx: 0, ly: 0, rx: 0, ry: 0 }, buttons = {}, dpad = null,
  large = false,
}: Props) {
  const now = performance.now();
  const strumActive = strum.dir && now - strum.at < 220;
  const strumOffset = !strumActive ? 0 : strum.dir === 'up' ? -7 : 7;
  const whammyAngle = -14 + whammy * 44; // 0.0 rest .. 1.0 full dive
  const whammyPct = Math.round(whammy * 100);
  const dpadOn = (d: string) => (dpad ?? '').includes(d);

  const fretBtn = (key: string, i: number) => {
    const on = !!frets[key];
    const color = FRET_COLORS[key];
    return (
      <g key={key} transform={`translate(150 ${96 + i * 40})`}>
        {on && <circle r="21" fill="none" stroke={color} strokeWidth="2" opacity="0.55" />}
        <circle
          r={on ? 15.5 : 12.5}
          fill={on ? color : '#141021'}
          stroke={on ? '#ffffff' : color}
          strokeWidth={on ? 2 : 1.4}
          strokeOpacity={on ? 0.85 : 0.6}
          style={{
            transition: 'all 60ms ease',
            filter: on ? `drop-shadow(0 0 9px ${color})` : 'none',
          }}
        />
        {on && <circle r="4.5" fill="#ffffff" opacity="0.9" />}
      </g>
    );
  };

  const hubBtn = (label: string, x: number, y: number, r = 13) => {
    const on = !!buttons[label];
    return (
      <g key={label} transform={`translate(${x} ${y})`}>
        {on && <circle r={r + 5} fill="none" stroke="#8b7ce8" strokeWidth="2" opacity="0.7" />}
        <circle
          r={r}
          fill={on ? '#6d5bd0' : '#1b1530'}
          stroke={on ? '#b9a8ff' : '#4a3a9e'}
          strokeWidth={on ? 2 : 1.3}
          style={{ transition: 'all 60ms ease', filter: on ? 'drop-shadow(0 0 8px #8b7ce8)' : 'none' }}
        />
        <text textAnchor="middle" dominantBaseline="central" fontSize={label.length > 2 ? 7.5 : 10}
              fontWeight="700" fill={on ? '#ffffff' : '#8b7ce8'} style={{ pointerEvents: 'none' }}>
          {label}
        </text>
      </g>
    );
  };

  const sysBtn = (label: string, x: number, y: number) => {
    const on = !!buttons[label];
    return (
      <g key={label} transform={`translate(${x} ${y})`}>
        <circle r="7.5" fill={on ? '#8b7ce8' : '#221a3d'} stroke={on ? '#c9bcff' : '#4a3a9e'} strokeWidth="1.3"
                style={{ transition: 'all 60ms ease' }} />
        <text textAnchor="middle" dominantBaseline="central" fontSize="6" fontWeight="700"
              fill={on ? '#ffffff' : '#8b7ce8'}>{label}</text>
      </g>
    );
  };

  const padRect = (dir: string, dx: number, dy: number) => {
    const on = dpadOn(dir);
    return (
      <rect key={dir} x={dx - 8} y={dy - 8} width="16" height="16" rx="4"
            fill={on ? '#8b7ce8' : '#221a3d'} stroke={on ? '#c9bcff' : '#4a3a9e'} strokeWidth="1.2"
            style={{ transition: 'all 60ms ease', filter: on ? 'drop-shadow(0 0 6px #8b7ce8)' : 'none' }} />
    );
  };

  return (
    <div className={`flex items-center justify-center ${large ? '' : 'py-1'}`}>
      <svg
        viewBox="0 0 420 660"
        className={large ? 'h-[78vh]' : 'h-[52vh]'}
        role="img"
        aria-label="CRKD Gibson Les Paul Blueberry Burst live state"
      >
        <defs>
          {/* Blueberry Burst: sky/cobalt center → indigo → violet edges */}
          <radialGradient id="burst" cx="46%" cy="40%" r="75%">
            <stop offset="0%" stopColor="#8fd0ff" />
            <stop offset="28%" stopColor="#4da6ff" />
            <stop offset="55%" stopColor="#6d5bd0" />
            <stop offset="80%" stopColor="#3b2a8e" />
            <stop offset="100%" stopColor="#1a1440" />
          </radialGradient>
          {/* flame maple: subtle vertical grain */}
          <linearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.10" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="38%" stopColor="#ffffff" stopOpacity="0.09" />
            <stop offset="58%" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="78%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="neck" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#241c38" />
            <stop offset="50%" stopColor="#3b2f5c" />
            <stop offset="100%" stopColor="#241c38" />
          </linearGradient>
          <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e8e8f0" />
            <stop offset="45%" stopColor="#9a9ab0" />
            <stop offset="55%" stopColor="#6e6e86" />
            <stop offset="100%" stopColor="#c8c8d8" />
          </linearGradient>
        </defs>

        {/* ---------------- body: single-cutaway Les Paul ---------------- */}
        <path
          d="M 96 300
             C 84 330, 82 372, 96 408
             C 108 442, 138 470, 178 482
             C 214 492, 258 492, 296 480
             C 336 468, 364 440, 372 402
             C 380 366, 374 330, 356 306
             C 344 290, 328 282, 312 286
             C 300 289, 292 298, 288 310      /* cutaway scoop */
             C 284 296, 276 286, 262 282
             C 232 272, 190 272, 158 280
             C 128 287, 106 288, 96 300 Z"
          fill="url(#burst)"
          stroke="#f0e8d8"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {/* flame maple sheen over the burst */}
        <path
          d="M 96 300 C 84 330, 82 372, 96 408 C 108 442, 138 470, 178 482
             C 214 492, 258 492, 296 480 C 336 468, 364 440, 372 402
             C 380 366, 374 330, 356 306 C 344 290, 328 282, 312 286
             C 300 289, 292 298, 288 310 C 284 296, 276 286, 262 282
             C 232 272, 190 272, 158 280 C 128 287, 106 288, 96 300 Z"
          fill="url(#flame)"
        />

        {/* cream pickguard */}
        <path
          d="M 150 316 C 140 340, 140 380, 152 410 C 166 442, 200 458, 238 456
             C 272 454, 300 438, 310 408 C 318 384, 316 352, 304 330
             C 292 310, 268 300, 240 300 C 206 300, 168 300, 150 316 Z"
          fill="#f0e8d8"
          opacity="0.14"
          stroke="#f0e8d8"
          strokeOpacity="0.35"
          strokeWidth="1.4"
        />

        {/* neck (through the cutaway) */}
        <rect x="182" y="42" width="56" height="262" rx="9" fill="url(#neck)" stroke="#4a3a9e" strokeWidth="1.6" />
        {/* fret wires */}
        {[86, 126, 166, 206, 246, 284].map((y) => (
          <line key={y} x1="184" x2="236" y1={y} y2={y} stroke="#c8c8d8" strokeWidth="2" opacity="0.75" />
        ))}
        {/* inlay dots */}
        {[106, 186, 265].map((y) => (
          <circle key={y} cx="210" cy={y} r="3.4" fill="#f0e8d8" opacity="0.8" />
        ))}

        {/* headstock */}
        <path
          d="M 190 42 C 186 26, 192 14, 206 12 C 222 10, 234 18, 234 32 L 232 42 Z"
          fill="url(#burst)" stroke="#f0e8d8" strokeWidth="1.6"
        />
        <text x="211" y="24" textAnchor="middle" fontSize="9" fontWeight="800" fill="#f0e8d8" letterSpacing="1">
          CRKD
        </text>
        {/* tuner posts */}
        {[196, 205, 214, 223, 232, 241].slice(0, 3).map((x, i) => (
          <circle key={x} cx={x} cy={16 + i * 2} r="2.6" fill="url(#chrome)" />
        ))}
        {[226, 235, 244].map((x, i) => (
          <circle key={x} cx={x} cy={30 - i * 2} r="2.6" fill="url(#chrome)" />
        ))}

        {/* ---------------- 5 neck frets ---------------- */}
        {['green', 'red', 'yellow', 'blue', 'orange'].map((k, i) => fretBtn(k, i))}

        {/* ---------------- dual humbuckers + bridge ---------------- */}
        <g>
          {/* neck humbucker */}
          <rect x="188" y="318" width="44" height="20" rx="6" fill="#0d0a1e" stroke="url(#chrome)" strokeWidth="1.6" />
          {[196, 204, 212, 220, 228].map((x) => (
            <circle key={x} cx={x} cy="328" r="2.4" fill="url(#chrome)" />
          ))}
          {/* bridge humbucker */}
          <rect x="188" y="356" width="44" height="20" rx="6" fill="#0d0a1e" stroke="url(#chrome)" strokeWidth="1.6" />
          {[196, 204, 212, 220, 228].map((x) => (
            <circle key={x} cx={x} cy="366" r="2.4" fill="url(#chrome)" />
          ))}
          {/* bridge + stopbar */}
          <rect x="182" y="386" width="56" height="9" rx="3" fill="url(#chrome)" />
          <rect x="182" y="404" width="56" height="7" rx="3" fill="url(#chrome)" opacity="0.85" />
          {/* strings over the body */}
          {[196, 203, 210, 217, 224].map((x) => (
            <line key={x} x1={x} x2={x} y1="46" y2="400" stroke="#d8d8e8" strokeWidth="0.8" opacity="0.5" />
          ))}
        </g>

        {/* ---------------- strum bar ---------------- */}
        <g transform={`translate(210 ${438 + strumOffset})`} style={{ transition: 'transform 60ms ease' }}>
          <rect x="-34" y="-8" width="68" height="16" rx="8"
                fill={strumActive ? '#8b7ce8' : '#221a3d'}
                stroke={strumActive ? '#c9bcff' : '#4a3a9e'} strokeWidth={strumActive ? 2 : 1.3}
                style={{ filter: strumActive ? 'drop-shadow(0 0 10px #8b7ce8)' : 'none' }} />
          <text textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="700"
                fill={strumActive ? '#ffffff' : '#8b7ce8'}>
            {strumActive ? (strum.dir === 'up' ? '▲ UP' : '▼ DOWN') : 'STRUM'}
          </text>
        </g>

        {/* ---------------- whammy bar (0..1, % readout) ---------------- */}
        <g transform={`translate(300 452) rotate(${whammyAngle})`}>
          <line x1="0" y1="0" x2="0" y2="46" stroke="url(#chrome)" strokeWidth="5" strokeLinecap="round" />
          <circle cx="0" cy="50" r="7" fill="#8b7ce8" stroke="#c9bcff" strokeWidth="1.4" />
          <circle cx="0" cy="0" r="5" fill="url(#chrome)" />
        </g>
        <text x="336" y="510" textAnchor="middle" fontSize="11" fontWeight="700"
              fill={whammy > 0.02 ? '#8b7ce8' : '#5b5478'}>
          {whammyPct}%
        </text>
        <text x="336" y="524" textAnchor="middle" fontSize="7" fill="#5b5478" letterSpacing="1">WHAMMY</text>

        {/* ---------------- tilt / overdrive badge ---------------- */}
        {tilt && (
          <g transform="translate(72 452)">
            <rect x="-34" y="-12" width="68" height="24" rx="12" fill="#ff9a3d" opacity="0.92" />
            <text textAnchor="middle" dominantBaseline="central" fontSize="9" fontWeight="800" fill="#1a1440">
              ⚡ TILT OD
            </text>
          </g>
        )}

        {/* ---------------- 8-button nav hub ---------------- */}
        {hubBtn('LT', 96, 520)}
        {hubBtn('LB', 96, 556)}
        {hubBtn('A', 150, 520)}
        {hubBtn('B', 150, 556)}
        {hubBtn('X', 204, 520)}
        {hubBtn('Y', 204, 556)}
        {hubBtn('RT', 258, 520)}
        {hubBtn('RB', 258, 556)}

        {/* View / Menu / CRKD system buttons */}
        {sysBtn('VIEW', 150, 596)}
        {sysBtn('MENU', 204, 596)}
        {sysBtn('CRKD', 258, 596)}

        {/* ---------------- headstock d-pad ---------------- */}
        <g transform="translate(350 556)">
          {padRect('up', 0, -20)}
          {padRect('down', 0, 20)}
          {padRect('left', -20, 0)}
          {padRect('right', 20, 0)}
          <circle r="5" fill="#221a3d" stroke="#4a3a9e" strokeWidth="1.2" />
        </g>

        {/* ---------------- sticks ---------------- */}
        {/* left stick */}
        <g transform="translate(72 356)">
          <circle r="24" fill="#141021" stroke="#4a3a9e" strokeWidth="1.6" />
          <circle cx={sticks.lx * 9} cy={sticks.ly * 9} r="11"
                  fill={Math.abs(sticks.lx) + Math.abs(sticks.ly) > 0.1 ? '#6d5bd0' : '#2c2347'}
                  stroke="#8b7ce8" strokeWidth="1.6" style={{ transition: 'all 50ms ease' }} />
        </g>
        {/* right knob stick */}
        <g transform="translate(350 356)">
          <circle r="24" fill="#141021" stroke="#4a3a9e" strokeWidth="1.6" />
          <circle cx={sticks.rx * 9} cy={sticks.ry * 9} r="11"
                  fill={Math.abs(sticks.rx) + Math.abs(sticks.ry) > 0.1 ? '#6d5bd0' : '#2c2347'}
                  stroke="#8b7ce8" strokeWidth="1.6" style={{ transition: 'all 50ms ease' }} />
        </g>
      </svg>
    </div>
  );
}