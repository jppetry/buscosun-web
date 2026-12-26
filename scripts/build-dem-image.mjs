/**
 * build-dem-image.mjs — bakes the height picture of the temperature layer into ONE file: `public/dem/icon-d2-z7-700.png`.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/build-dem-image.mjs [--check]
 *
 * The client built it on every first visit from 90 Terrarium tiles of s3.amazonaws.com (≈ 5 s, the temperature waited for it).
 * Same code here (`buildDemRgba`), same bounds (ICON-D2 repack grid), same tiles ⇒ the same bytes; terrain does not change.
 * Another grid or a missing file ⇒ the client builds the picture from the tiles as before (`iconD2TempSource.ts`).
 * `--check`: build again and compare with the file, write nothing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodePng, encodePng, toRgba } from './lib/png.mjs';
import { buildDemRgba } from '../src/sources/demGrid.ts';
import { DEM_IMAGE_FILE, DEM_IMAGE_KEY, DEM_ROWS, DEM_ZOOM, demBoundsKey } from '../src/sources/demImage.ts';
import { TEMP_DEM_MAX } from '../src/sources/tempFrameBuild.ts';

const index = await (await fetch('https://cdn.buscosun-data.com/index.json')).json();
const find = (o) => { if (!o || typeof o !== 'object') return null; if (o.grid?.corners) return o.grid.corners; for (const v of Object.values(o)) { const r = find(v); if (r) return r; } return null; };
const c = find(index);
const bounds = { lngMin: c.nw[0], lngMax: c.ne[0], latMin: c.se[1], latMax: c.nw[1] };
if (demBoundsKey(bounds) !== DEM_IMAGE_KEY) { console.error(`grid ${demBoundsKey(bounds)} is not ${DEM_IMAGE_KEY}`); process.exit(1); }

const n = 1 << DEM_ZOOM;
const tx = (lng) => Math.floor(((lng + 180) / 360) * n);
const ty = (lat) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); };
const x0 = tx(bounds.lngMin), x1 = tx(bounds.lngMax), y0 = ty(bounds.latMax), y1 = ty(bounds.latMin);
const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
const data = new Array(nx * ny).fill(null);
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < data.length) {
    const k = next++;
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${DEM_ZOOM}/${x0 + (k % nx)}/${y0 + Math.floor(k / nx)}.png`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);   // a gap would be baked in for good
    data[k] = toRgba(decodePng(Buffer.from(await res.arrayBuffer())));
    data[k] = data[k].data ?? data[k];
  }
}));
const { width, height, rgba } = await buildDemRgba({ zoom: DEM_ZOOM, x0, y0, nx, ny, data }, bounds, DEM_ROWS, TEMP_DEM_MAX, { yieldFn: async () => {} });
const grey = new Uint8Array(width * height);
for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4];
const file = `public${DEM_IMAGE_FILE}`;
if (process.argv.includes('--check')) {
  const old = existsSync(file) ? decodePng(readFileSync(file)) : null;
  const diff = old && old.width === width && old.height === height ? grey.reduce((a, v, i) => a + (v !== old.data[i] ? 1 : 0), 0) : -1;
  console.log(diff === 0 ? `ok — ${width} × ${height}, identical` : `DIFFERENT (${diff})`);
  process.exit(diff === 0 ? 0 : 1);
}
mkdirSync('public/dem', { recursive: true });
const png = encodePng(width, height, grey, 1);
writeFileSync(file, png);
console.log(`${file}: ${width} × ${height}, ${Math.round(png.length / 1024)} KB, ${data.length} tiles, max ${grey.reduce((a, v) => Math.max(a, v), 0)}`);
