/**
 * CRKD × DeckForge brand mark.
 *
 * A guitar-pick silhouette filled with the Blueberry Burst radial gradient
 * (electric sky/cobalt center → deep indigo/violet edges), crossed by five
 * colored fret bars (green/red/yellow/blue/orange) with circuit/string
 * traces, and set above the CRKD / PRO / DeckForge Studio wordmark.
 *
 * Used in the app header and mirrored to a static asset for the Decky
 * plugin (frontend/public/logo.svg is generated from this design).
 */
export function BrandLogo({ size = 32, withWordmark = false }: { size?: number; withWordmark?: boolean }) {
  const id = size + (withWordmark ? 'w' : '');
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        role="img"
        aria-label="CRKD DeckForge logo"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id={`bb${id}`} cx="50%" cy="38%" r="72%">
            <stop offset="0%" stopColor="#7ec8ff" />
            <stop offset="34%" stopColor="#4da6ff" />
            <stop offset="62%" stopColor="#6d5bd0" />
            <stop offset="100%" stopColor="#2a1a6e" />
          </radialGradient>
          <linearGradient id={`edge${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f5efe0" />
            <stop offset="100%" stopColor="#cfc4a8" />
          </linearGradient>
        </defs>

        {/* pick silhouette with cream binding */}
        <path
          d="M32 4 C 48 4, 58 14, 58 26 C 58 42, 44 52, 32 61 C 20 52, 6 42, 6 26 C 6 14, 16 4, 32 4 Z"
          fill={`url(#bb${id})`}
          stroke={`url(#edge${id})`}
          strokeWidth="2.4"
        />

        {/* circuit / string traces */}
        <g stroke="#b9c8ff" strokeWidth="0.9" opacity="0.55" fill="none">
          <path d="M12 22 H 52" />
          <path d="M12 32 H 52" />
          <path d="M12 42 H 52" />
          <circle cx="12" cy="22" r="1.4" fill="#b9c8ff" />
          <circle cx="52" cy="32" r="1.4" fill="#b9c8ff" />
          <circle cx="12" cy="42" r="1.4" fill="#b9c8ff" />
        </g>

        {/* five fret bars */}
        <g>
          <rect x="18" y="18.5" width="28" height="3.6" rx="1.8" fill="#3ddc84" />
          <rect x="18" y="24.5" width="28" height="3.6" rx="1.8" fill="#ff4d4d" />
          <rect x="18" y="30.5" width="28" height="3.6" rx="1.8" fill="#ffd23d" />
          <rect x="18" y="36.5" width="28" height="3.6" rx="1.8" fill="#4da6ff" />
          <rect x="18" y="42.5" width="28" height="3.6" rx="1.8" fill="#ff9a3d" />
        </g>

        {/* pick sparkle */}
        <path
          d="M32 8.5 l1.6 3.4 3.4 1.6 -3.4 1.6 -1.6 3.4 -1.6 -3.4 -3.4 -1.6 3.4 -1.6 Z"
          fill="#ffffff"
          opacity="0.9"
        />
      </svg>
      {withWordmark && (
        <span className="leading-tight">
          <span className="block font-black tracking-widest text-white">
            CRKD <span className="text-berry-light">PRO</span>
          </span>
          <span className="block text-[10px] uppercase tracking-[0.3em] text-slate-400">
            DeckForge Studio
          </span>
        </span>
      )}
    </span>
  );
}

export default BrandLogo;