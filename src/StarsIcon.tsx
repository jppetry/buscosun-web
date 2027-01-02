/**
 * Night sky glyph of the Sternennacht tile on the start page, built like the glacier and the airport (src/GlacierIcon.tsx,
 * src/AirportIcon.tsx): a dome of night sky with the Big Dipper and the moon, in front a telescope on a dark ridge. Pure SVG + CSS
 * (.tile-stars-*): the stars twinkle, now and then a meteor crosses. It stands still with reduced motion.
 */
const DIPPER = [[52, 21], [61, 19.5], [69, 24], [77, 27.5], [80.5, 36], [93, 35], [94.5, 26]];
const STARS = [[44, 33, .8], [57, 31, .6], [64, 11.5, .9], [85, 17, .8], [100, 17.5, .7], [108, 38, .9], [103, 29, .6], [70, 41, .7], [88, 43, .6], [116, 47, .6], [38, 45, .7]];

export default function StarsIcon() {
  return (
    <svg className="tile-stars-svg" viewBox="0 0 148 64" aria-hidden="true">
      <defs>
        <linearGradient id="stars-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#141B42" /><stop offset=".62" stopColor="#34438F" /><stop offset="1" stopColor="#8E9BD8" /></linearGradient>
        <radialGradient id="stars-glow" cx="50%" cy="60%" r="50%"><stop offset=".6" stopColor="#8E9BD8" stopOpacity=".45" /><stop offset="1" stopColor="#8E9BD8" stopOpacity="0" /></radialGradient>
        <clipPath id="stars-air"><rect x="-4" y="-12" width="156" height="71" /></clipPath><clipPath id="stars-dome"><path d="M24 58A50 54 0 0 1 124 58Z" /></clipPath>
      </defs>
      <g clipPath="url(#stars-air)"><ellipse className="tile-stars-glow" cx="74" cy="34" rx="68" ry="38" fill="url(#stars-glow)" /></g>
      <g clipPath="url(#stars-dome)">
        <rect x="24" width="100" height="60" fill="url(#stars-sky)" />
        <g className="tile-stars-far">{STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>
        <path className="tile-stars-line" d={`M${DIPPER.map((p) => p.join(' ')).join('L')}L77 27.5`} />
        {DIPPER.map(([x, y]) => <circle key={x} className="tile-stars-star" cx={x} cy={y} r="1.5" />)}
        <path className="tile-stars-moon" d="M110.500 24.500a5.200 5.200 0 1 0 3.500 7.600 4.300 4.300 0 0 1-3.500-7.600z" />
        <path className="tile-stars-meteor" d="M98 9L72 20" />
        <path className="tile-stars-ridge" d="M20 54Q40 46 62 52T104 51T128 55V62H20Z" />
      </g>
      <g className="tile-stars-scope"><path d="M43 50L38 59M43 50L48.500 59M43 50V59" /><path className="tile-stars-tube" d="M36 52.500L53 42.500" /></g>
      <path className="tile-stars-ground" d="M6 59H142" />
    </svg>
  );
}
