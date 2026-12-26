/**
 * Shrinks the globe's Natural Earth outlines (`public/globe/*.geojson`): coordinates to 2 decimals (error ≤ 0.005° = under half
 * a pixel at the globe's largest zoom, 6), repeated points and the unused attributes dropped. Idempotent; the line count stays.
 *
 *   node scripts/round-globe-outlines.mjs            (writes)
 *   node scripts/round-globe-outlines.mjs --check    (red if a file is not in this form)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FILES = ['coastline-50m', 'borders-50m'].map((n) => new URL(`../public/globe/${n}.geojson`, import.meta.url));
const r2 = (v) => Math.round(v * 100) / 100;
const line = (pts) => {
  const out = pts.map(([x, y]) => [r2(x), r2(y)]);
  const slim = out.filter((p, i) => i === 0 || p[0] !== out[i - 1][0] || p[1] !== out[i - 1][1]);
  return slim.length > 1 ? slim : out.slice(0, 2);
};
const check = process.argv.includes('--check');
let bad = 0;
for (const f of FILES) {
  const src = readFileSync(f, 'utf8');
  const fc = JSON.parse(src);
  const features = fc.features.map((x) => {
    const g = x.geometry;
    if (g.type !== 'LineString' && g.type !== 'MultiLineString') throw new Error(`unexpected geometry ${g.type}`);
    return { type: 'Feature', properties: {}, geometry: { type: g.type, coordinates: g.type === 'LineString' ? line(g.coordinates) : g.coordinates.map(line) } };
  });
  const out = JSON.stringify({ type: 'FeatureCollection', features });
  if (check) { if (out !== src) { bad++; console.log(`not rounded: ${f.pathname}`); } } else writeFileSync(f, out);
  console.log(`${f.pathname.split('/').pop()}: ${features.length} lines, ${src.length} -> ${out.length} bytes`);
}
process.exit(bad ? 1 : 0);
