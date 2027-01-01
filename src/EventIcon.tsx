/**
 * Picture of the event planner tile on the start page: one day as a band, from morning light to night, with rain in the evening and three
 * programme points on it. Pure SVG + CSS (.tile-plan-*): a thin line runs slowly through the day; it stands still with reduced motion.
 */
export default function EventIcon() {
  return (
    <svg className="tile-plan-svg" viewBox="0 0 560 96" aria-hidden="true">
      <defs>
        <linearGradient id="plan-sky" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#F3DDBE" /><stop offset="0.12" stopColor="#FBF4DF" /><stop offset="0.6" stopColor="#FBF4DF" />
          <stop offset="0.72" stopColor="#F0BE8C" /><stop offset="0.82" stopColor="#5A5573" /><stop offset="1" stopColor="#33415F" />
        </linearGradient>
        <clipPath id="plan-band"><rect width="560" height="96" rx="16" /></clipPath>
      </defs>
      <g clipPath="url(#plan-band)">
        <rect y="26" width="560" height="70" fill="url(#plan-sky)" />
        <rect width="560" height="26" fill="#F1EADA" />
        <rect x="286" width="118" height="26" fill="#A9C8E0" /><rect x="404" width="52" height="26" fill="#CFDFEA" />
        <rect className="tile-plan-now" width="2" height="96" fill="#A85E2E" />
      </g>
      <g fill="#fff" stroke="#CFC3A6"><rect x="96" y="40" width="92" height="42" rx="9" /><rect x="200" y="40" width="76" height="42" rx="9" /><rect x="410" y="40" width="118" height="42" rx="9" /></g>
      <g fill="none" stroke="#3B5529" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M110 61l5 5 9-10" /><path d="M214 61l5 5 9-10" /><path d="M424 61l5 5 9-10" /></g>
      <g fill="#D9CDB0"><rect x="134" y="58" width="40" height="6" rx="3" /><rect x="238" y="58" width="26" height="6" rx="3" /><rect x="448" y="58" width="64" height="6" rx="3" /></g>
    </svg>
  );
}
