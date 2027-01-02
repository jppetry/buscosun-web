/**
 * Picture of the airport weather tile on the start page: a runway with a windsock, wind drifting over it and a plane coming in. Pure
 * SVG + CSS (.tile-airport-*); it stands still with reduced motion.
 */
export default function AirportIcon() {
  return (
    <svg className="tile-plan-svg" viewBox="0 0 560 96" aria-hidden="true">
      <defs>
        <linearGradient id="airport-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#A9CBE2" /><stop offset="1" stopColor="#EAF1EE" /></linearGradient>
        <clipPath id="airport-band"><rect width="560" height="96" rx="16" /></clipPath>
      </defs>
      <g clipPath="url(#airport-band)">
        <rect width="560" height="96" fill="url(#airport-sky)" />
        <g fill="#fff" fillOpacity=".85"><path d="M150 30h64a13 13 0 0 0 1-26 20 20 0 0 0-38-5 15 15 0 0 0-27 31z" /><path d="M396 38h52a11 11 0 0 0 1-22 17 17 0 0 0-32-4 13 13 0 0 0-21 26z" /></g>
        <path d="M0 74c60-8 120-10 190-6s150 2 220-3 110-4 150 0v31H0z" fill="#A9B07F" />
        <path d="M96 90L130 74H540L560 90z" fill="#5E5B55" /><path d="M150 82H530" stroke="#fff" strokeWidth="2.4" strokeDasharray="22 16" />
        <g className="tile-airport-wind" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M110 46c40-8 70 8 110 0s70-8 110 0" /><path d="M250 22c40-6 70 6 110 0s60-6 100 0" /><path d="M300 58c40-6 70 6 110 0s60-6 100 0" /></g>
        <path d="M70 90V26" stroke="#2C2A26" strokeWidth="3" strokeLinecap="round" />
        <g className="tile-airport-sock"><path d="M70 27l46 6v9l-46 5z" fill="#F7F1E3" /><path d="M70 27l13 1.700v16.900L70 47zM96 30.400l11 1.400v11.100l-11 1.200z" fill="#D8452F" /></g>
        <g className="tile-airport-plane"><path d="M-26 2C-26-1-23-3-19-3H14c6 0 12 2 14 5-2 2-7 3-14 3H-20c-4 0-6-1-6-3zM-26 1l-5-12h6l8 9zM-4 2l-13 12h7L10 3z" fill="#2C2A26" /><path d="M14-1h6" stroke="#CFE3EE" strokeWidth="2.400" strokeLinecap="round" /></g>
      </g>
    </svg>
  );
}
