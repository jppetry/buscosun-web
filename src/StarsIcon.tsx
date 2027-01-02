/** Picture of the stargazing tile on the start page: a strip of night sky with the Big Dipper, a planet and a dark ridge. Pure SVG, drawn. */
const DOTS = Array.from({ length: 70 }, (_, i) => { const a = Math.sin(i * 127.1 + 3) * 43758.5453, b = Math.sin(i * 311.7 + 7) * 43758.5453, c = Math.sin(i * 74.7) * 43758.5453; return [(a - Math.floor(a)) * 560, (b - Math.floor(b)) * 74, c - Math.floor(c)]; });
const DIPPER = [[150, 24], [182, 32], [208, 46], [244, 46], [256, 68], [306, 66], [316, 40]];

export default function StarsIcon() {
  return (
    <svg className="tile-plan-svg" viewBox="0 0 560 96" aria-hidden="true">
      <clipPath id="stars-box"><rect width="560" height="96" rx="14" /></clipPath>
      <g clipPath="url(#stars-box)">
        <rect width="560" height="96" fill="#121A45" />
        {DOTS.map(([x, y, k], i) => <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={(0.5 + k * 1.1).toFixed(1)} fill="#FFF6E2" opacity={(0.4 + k * 0.5).toFixed(2)} />)}
        <path d={`M${DIPPER.map((p) => p.join(' ')).join('L')}L244 46`} fill="none" stroke="#8E9BD8" strokeWidth="1.2" />
        {DIPPER.map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.5" fill="#FFF" />)}
        <circle cx="440" cy="34" r="15" fill="#F3DFB5" opacity=".18" /><circle cx="440" cy="34" r="5" fill="#F3DFB5" />
        <path d="M0 84Q90 66 180 78T360 72T560 82V96H0Z" fill="#060917" />
      </g>
    </svg>
  );
}
