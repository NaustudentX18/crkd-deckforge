/**
 * Interactive SVG schematic of the CRKD Gibson Les Paul Blueberry Burst Pro.
 * Pure presentation: all state arrives via props from useInputSocket.
 */
interface Props {
  frets: Record<string, boolean>;
  strum: { dir: 'up' | 'down' | null; at: number };
  whammy: number; // -1..1
  tilt: boolean;
  sticks: { lx: number; ly: number; rx: number; ry: number };
  dpad: string | null;
  large?: boolean;
}

const FRETS: [string, string][] = [
  ['green', '#3ddc84'], ['red', '#ff4d4d'], ['yellow', '#ffd23d'], ['blue', '#4da6ff'], ['orange', '#ff9a3d'],
];

export default function GuitarVisualizer({ frets, strum, whammy, tilt, sticks, dpad, large }: Props) {
  const strumFlash = strum.dir && performance.now() - strum.at < 220;
  const whammyAngle = whammy * 22;

  return (
    <div className="flex items-center justify-center">
      <svg viewBox="0 0 420 640" className={large ? 'w-full max-w-[520px]' : 'w-full max-w-[340px]'} role="img"
           aria-label="CRKD Blueberry Burst Pro live state">
        <defs>
          <radialGradient id="burst" cx="50%" cy="38%" r="75%">
            <stop offset="0%" stopColor="#8b7ce8" />
            <stop offset="45%" stopColor="#5a48b8" />
            <stop offset="100%" stopColor="#1a1440" />
          </radialGradient>
          <linearGradient id="neck" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#2a2140" />
            <stop offset="50%" stopColor="#3b2f5c" />
            <stop offset="100%" stopColor="#241c38" />
          </linearGradient>
        </defs>

        {/* body — Les Paul single-cut with blueberry burst */}
        <path d="M120 300 C95 320 85 365 92 415 C100 470 130 520 175 545 C215 566 265 566 300 545
                 C345 518 372 468 378 415 C384 368 372 322 348 302 C330 287 300 282 275 288
                 C250 293 235 285 215 283 C185 280 145 283 120 300 Z"
              fill="url(#burst)" stroke="#6d5bd0" strokeWidth="3" />
        {/* pickguard hint */}
        <path d="M150 330 C140 360 140 420 155 465 C175 505 215 525 250 522 C290 518 320 490 332 450
                 C342 415 340 365 328 335 C300 320 260 315 230 318 C200 320 170 322 150 330 Z"
              fill="#0d0a1e" opacity="0.55" />

        {/* neck */}
        <rect x="182" y="40" width="56" height="255" rx="8" fill="url(#neck)" stroke="#4a3a9e" />
        {/* fret wires */}
        {[70, 105, 140, 175, 210, 245].map((y) => (
          <line key={y} x1="184" y1={y} x2="236" y2={y} stroke="#8b7ce8" strokeWidth="1.5" opacity="0.6" />
        ))}
        {/* headstock */}
        <path d="M182 42 L176 14 C176 6 184 2 196 2 L226 2 C238 2 244 8 244 16 L238 42 Z"
              fill="#241c38" stroke="#6d5bd0" strokeWidth="2" />
        <text x="210" y="26" textAnchor="middle" fill="#8b7ce8" fontSize="11" fontWeight="bold">CRKD</text>

        {/* 5 neck fret buttons on the neck sides */}
        {FRETS.map(([name, color], i) => {
          const on = frets[name];
          const y = 78 + i * 42;
          return (
            <g key={name}>
              <circle cx="168" cy={y} r={on ? 15 : 12} fill={on ? color : '#1a1440'}
                      stroke={color} strokeWidth={on ? 3 : 1.5}
                      style={{ filter: on ? `drop-shadow(0 0 8px ${color})` : undefined, transition: 'all 60ms' }} />
              {on && <circle cx="168" cy={y} r="19" fill="none" stroke={color} strokeWidth="1" opacity="0.5" />}
            </g>
          );
        })}

        {/* strum bar (hall-effect) */}
        <g transform={`translate(210 ${strumFlash ? (strum.dir === 'down' ? 478 : 466) : 472})`}>
          <rect x="-52" y="-7" width="104" height="14" rx="7"
                fill={strumFlash ? '#8b7ce8' : '#2a2140'} stroke="#6d5bd0" strokeWidth="2"
                style={{ transition: 'transform 40ms' }} />
          <text x="0" y="4" textAnchor="middle" fontSize="9" fill={strumFlash ? '#fff' : '#8b7ce8'}>
            {strum.dir ? (strum.dir === 'up' ? '▲ UP' : '▼ DOWN') : 'STRUM'}
          </text>
        </g>

        {/* whammy bar */}
        <g transform={`translate(300 500) rotate(${whammyAngle})`}>
          <rect x="-4" y="-6" width="70" height="12" rx="6" fill="#3b2f5c" stroke="#8b7ce8" strokeWidth="1.5" />
          <circle cx="68" cy="0" r="9" fill={Math.abs(whammy) > 0.05 ? '#8b7ce8' : '#241c38'} stroke="#6d5bd0" />
        </g>
        <text x="330" y="536" textAnchor="middle" fontSize="9" fill="#6b7280">WHAMMY {whammy.toFixed(2)}</text>

        {/* tilt indicator */}
        <g transform="translate(120 500)">
          <circle r="16" fill={tilt ? '#ffd23d' : '#1a1440'} stroke="#ffd23d" strokeWidth="2"
                  style={{ filter: tilt ? 'drop-shadow(0 0 8px #ffd23d)' : undefined }} />
          <text y="4" textAnchor="middle" fontSize="8" fill={tilt ? '#000' : '#ffd23d'}>TILT</text>
        </g>

        {/* nav hub: ABXY + bumpers/triggers */}
        {([['A', 268, 350, '#3ddc84'], ['B', 296, 378, '#ff4d4d'], ['X', 240, 378, '#4da6ff'], ['Y', 268, 406, '#ffd23d']] as const).map(([l, x, y, c]) => (
          <g key={l}>
            <circle cx={x} cy={y} r="11" fill="#1a1440" stroke={c} strokeWidth="2" />
            <text x={x} y={y + 4} textAnchor="middle" fontSize="10" fill={c} fontWeight="bold">{l}</text>
          </g>
        ))}
        <text x="268" y="330" textAnchor="middle" fontSize="8" fill="#6b7280">NAV HUB</text>
        {/* LB/RB/LT/RT pills */}
        {([['LB', 140, 300], ['RB', 330, 300], ['LT', 148, 318], ['RT', 322, 318]] as const).map(([l, x, y]) => (
          <g key={l}>
            <rect x={x - 16} y={y - 8} width="32" height="16" rx="8" fill="#241c38" stroke="#4a3a9e" />
            <text x={x} y={y + 3.5} textAnchor="middle" fontSize="8" fill="#8b7ce8">{l}</text>
          </g>
        ))}

        {/* left stick */}
        <g transform={`translate(150 400) translate(${sticks.lx * 8} ${sticks.ly * 8})`}>
          <circle r="20" fill="#1a1440" stroke="#6d5bd0" strokeWidth="2" />
          <circle r="9" fill="#3b2f5c" stroke="#8b7ce8" />
        </g>
        {/* right knob stick */}
        <g transform={`translate(330 420) translate(${sticks.rx * 8} ${sticks.ry * 8})`}>
          <circle r="20" fill="#1a1440" stroke="#6d5bd0" strokeWidth="2" />
          <circle r="9" fill={Math.abs(sticks.rx) + Math.abs(sticks.ry) > 0.1 ? '#8b7ce8' : '#3b2f5c'} stroke="#8b7ce8" />
        </g>

        {/* headstock D-pad */}
        <g transform="translate(210 600)">
          {([['up', 0, -18], ['down', 0, 18], ['left', -18, 0], ['right', 18, 0]] as const).map(([d, x, y]) => (
            <rect key={d} x={x - 8} y={y - 8} width="16" height="16" rx="4"
                  fill={dpad?.includes(d) ? '#8b7ce8' : '#1a1440'} stroke="#4a3a9e" />
          ))}
          <circle r="5" fill="#241c38" />
        </g>
      </svg>
    </div>
  );
}
