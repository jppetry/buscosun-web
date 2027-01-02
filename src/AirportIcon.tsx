/**
 * Airport glyph of the Flughafenwetter tile on the start page, reduced like the flame and the glacier (src/FireIcon.tsx,
 * src/GlacierIcon.tsx): a runway, a windsock and one plane coming in. Pure SVG + CSS (.tile-airport-*): the plane sinks onto its
 * path, the windsock sways, two streaks of wind drift by. It stands still with reduced motion.
 */
export default function AirportIcon() {
  return (
    <svg className="tile-airport-svg" viewBox="0 0 148 64" aria-hidden="true">
      <defs>
        <radialGradient id="airport-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#8FB4E3" stopOpacity=".5" /><stop offset="1" stopColor="#8FB4E3" stopOpacity="0" /></radialGradient>
        <linearGradient id="airport-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5B8FCB" /><stop offset="1" style={{ stopColor: 'var(--steel-600)' }} /></linearGradient>
      </defs>
      <ellipse className="tile-airport-glow" cx="84" cy="26" rx="46" ry="22" fill="url(#airport-glow)" />
      <g className="tile-airport-wind"><path d="M34 12c12-4 20 4 32 0s18-4 28 0" /><path d="M78 40c10-3 17 3 27 0s15-3 24 0" /></g>
      <path className="tile-airport-runway" d="M30 50H122L138 59H14Z" />
      <path className="tile-airport-dash" d="M28 54.500H124" />
      <path className="tile-airport-mast" d="M20 53V21" />
      <g className="tile-airport-sock"><path d="M20 21.500l21 3v5l-21 3.500z" fill="#F7F1E3" /><path d="M20 21.500l6 .9v9.600l-6 1zM32 23.200l5 .7v6.200l-5 .8z" fill="#D8452F" /></g>
      <g className="tile-airport-plane">
        <path d="M-25-2L-30-13h6l9 9z" fill="url(#airport-body)" />
        <path d="M-28 0c4-3.500 9-4.500 15-4.500H13C20-4.500 26-2 28 .8 25 3 20 4 13 4H-16c-6 0-10-1.500-12-4z" fill="url(#airport-body)" />
        <path d="M-15-1.300H13" stroke="#F7FBFC" strokeWidth="1.300" strokeDasharray="1.600 2" /><path d="M20.500-2.300l4 1.600h-5z" fill="#F7FBFC" />
        <path d="M-1 .8L-13 11h6L10 1.400z" fill="#2F5E94" />
      </g>
      <path className="tile-airport-ground" d="M6 59H142" />
    </svg>
  );
}
