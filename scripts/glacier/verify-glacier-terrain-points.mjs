#!/usr/bin/env node
/**
 * Phase GW — parity of the point mode of `scripts/glacier/py/terrain_params.py` with the browser's terrain rules.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/glacier/verify-glacier-terrain-points.mjs --dump=<dir of --points-dump>
 *
 * For every glacier of the dump: the GLO-30 window (float32) and the Python result per level. Here the SAME window is read with the same bilinear
 * sampler and the TypeScript functions the browser uses (`src/point/terrainPoint.ts`, `src/pointForecast/fusion/terrainScale.ts`) compute the fields
 * as `loadTerrainAtPoint` (`src/point/client/terrain.ts`) assembles them. Every field must agree: rounded fields exactly (one rounding unit only where the
 * unrounded TS value lies within 1e-9 of a rounding boundary — Python's libm and V8's may differ in the last bit), ring values within 1e-9.
 * Negative controls: a horizon growth of 1.13 instead of 1.12 and a point one cell to the east must each be caught.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tpiAt, horizonAngles, skyViewFactor, slopeAspect, TPI_RADII_M, SX_RADIUS_M } from '../../src/point/terrainPoint.ts';
import { terrainScales } from '../../src/pointForecast/fusion/terrainScale.ts';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const dump = arg('dump');
if (!dump) { console.error('--dump=<dir> fehlt'); process.exit(2); }

/** The sampler of the Python point mode, operation by operation (terrain_params.py `bilinear`). */
function bilinear(Z, nr, nc, T) {
  const [ca, , cc, , ce, cf] = T;
  return (la, lo) => {
    const px = (lo - cc) / ca - 0.5, py = (la - cf) / ce - 0.5;
    const j0 = Math.floor(px), i0 = Math.floor(py);
    if (i0 < 0 || j0 < 0 || i0 + 1 >= nr || j0 + 1 >= nc) return null;
    const fxr = px - j0, fyr = py - i0;
    const e00 = Z[i0 * nc + j0], e10 = Z[i0 * nc + j0 + 1], e01 = Z[(i0 + 1) * nc + j0], e11 = Z[(i0 + 1) * nc + j0 + 1];
    const e0 = e00 * (1 - fxr) + e10 * fxr;
    const e1 = e01 * (1 - fxr) + e11 * fxr;
    const v = e0 * (1 - fyr) + e1 * fyr;
    return Number.isFinite(v) ? v : null;
  };
}

const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
/** `loadTerrainAtPoint` after the tiles: the same calls and the same rounding (terrain.ts lines 259–281). */
function browserTerrain(lat, lon, elev, growth = 1.12) {
  const h = elev(lat, lon);
  const hor = horizonAngles(lat, lon, elev, { radiusM: SX_RADIUS_M, growth });
  const sa = slopeAspect(lat, lon, elev, 90);
  const scales = h == null ? null : terrainScales((lo, la) => { const v = elev(la, lo); return v == null ? NaN : v; }, lon, lat);
  const ring2km = scales ? scales.ringMeanM[2] : null;
  const raw = { tpi500M: tpiAt(lat, lon, TPI_RADII_M.small, elev), tpi2000M: tpiAt(lat, lon, TPI_RADII_M.large, elev), slopeDeg: sa?.slopeDeg ?? null, aspectDeg: sa?.aspectDeg ?? null, svf: hor ? skyViewFactor(hor) : null, h };
  return {
    raw,
    r: {
      elevationM: h == null ? null : Math.round(h * 10) / 10,
      tpi500M: round1(raw.tpi500M), tpi2000M: round1(raw.tpi2000M), slopeDeg: round1(raw.slopeDeg), aspectDeg: round1(raw.aspectDeg),
      horizonDeg: hor ? hor.map((x) => Math.round(x * 100) / 100) : null,
      svf: hor ? Math.round(skyViewFactor(hor) * 1000) / 1000 : null,
      scales: scales && scales.sampledCount > 0 ? scales : null,
      sinkDepthM: h == null || ring2km == null ? null : Math.max(0, Math.min(400, Math.round((ring2km - h) * 10) / 10)),
    },
    hor,
  };
}

/** Distance of `x · unit` to the nearest rounding boundary (k + 0.5) · unit, in units. */
const nearBoundary = (x, unit) => { const y = x / unit; return Math.abs(y - Math.floor(y) - 0.5) < 1e-9 * Math.max(1, Math.abs(y)); };

function compare(py, js) {
  const bad = [];
  const one = (k, unit, rawV) => {
    const a = py[k], b = js.r[k];
    if (a === b) return;
    if (a != null && b != null && Math.abs(a - b) <= unit * 1.000001 && rawV != null && nearBoundary(rawV, unit)) return;
    bad.push(`${k}: py ${a} js ${b}`);
  };
  one('elevationM', 0.1, js.raw.h); one('tpi500M', 0.1, js.raw.tpi500M); one('tpi2000M', 0.1, js.raw.tpi2000M);
  one('slopeDeg', 0.1, js.raw.slopeDeg); one('aspectDeg', 0.1, js.raw.aspectDeg); one('svf', 0.001, js.raw.svf);
  one('sinkDepthM', 0.1, null);
  const hp = py.horizonDeg ?? [], hj = js.r.horizonDeg ?? [];
  if (hp.length !== hj.length) bad.push('horizonDeg length');
  else hp.forEach((v, i) => { if (v !== hj[i] && !(Math.abs(v - hj[i]) <= 0.0100001 && nearBoundary(js.hor[i], 0.01))) bad.push(`horizonDeg[${i}]: py ${v} js ${hj[i]}`); });
  const sp = py.scales, sj = js.r.scales;
  if ((sp == null) !== (sj == null)) bad.push('scales null');
  else if (sp) {
    for (const k of ['ringMeanM', 'spreadM', 'tpiM', 'horizonRad']) sp[k].forEach((v, i) => { if (Math.abs(v - sj[k][i]) > 1e-9) bad.push(`scales.${k}[${i}]: py ${v} js ${sj[k][i]}`); });
    if (Math.abs(sp.elevationM - sj.elevationM) > 1e-9) bad.push('scales.elevationM');
    if (sp.sampledCount !== sj.sampledCount) bad.push('scales.sampledCount');
  }
  return bad;
}

const files = readdirSync(resolve(dump)).filter((f) => f.endsWith('.json'));
let points = 0, ok = 0, exact = 0, boundary = 0, negGrowth = 0, negShift = 0;
const fails = [];
for (const f of files) {
  const d = JSON.parse(readFileSync(join(dump, f), 'utf8'));
  const buf = readFileSync(join(dump, f.replace(/\.json$/, '.f32')));
  const Z = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const [nr, nc] = d.shape;
  if (Z.length !== nr * nc) throw new Error(`${f}: Fenster ${Z.length} ≠ ${nr}×${nc}`);
  const elev = bilinear(Z, nr, nc, d.transform);
  for (const p of d.points) {
    points++;
    const js = browserTerrain(p.lat, p.lon, elev);
    const bad = compare(p.full, js);
    if (!bad.length) { ok++; if (JSON.stringify(p.full.horizonDeg) === JSON.stringify(js.r.horizonDeg) && p.full.svf === js.r.svf && p.full.tpi500M === js.r.tpi500M) exact++; else boundary++; }
    else fails.push(`${d.id} ${p.lat},${p.lon}: ${bad.slice(0, 4).join('; ')}`);
    // negative controls: another rule and another place must not pass
    if (compare(p.full, browserTerrain(p.lat, p.lon, elev, 1.13)).length) negGrowth++;
    if (compare(p.full, browserTerrain(p.lat, p.lon + d.transform[0], elev)).length) negShift++;
  }
}
const lines = [
  [`Parität Python ↔ TypeScript (${files.length} Gletscher, ${points} Punkte)`, ok === points && points > 0, `${ok}/${points} gleich (${exact} ohne Rundungsgrenze, ${boundary} an einer)`],
  ['Negativkontrolle: Horizont-Wachstum 1,13 statt 1,12 wird bemerkt', negGrowth === points && points > 0, `${negGrowth}/${points}`],
  ['Negativkontrolle: Punkt eine Zelle östlich wird bemerkt', negShift === points && points > 0, `${negShift}/${points}`],
];
for (const [name, pass, detail] of lines) console.log(`${pass ? 'OK  ' : 'ROT '} ${name} — ${detail}`);
for (const x of fails.slice(0, 10)) console.log(`     ${x}`);
const passed = lines.filter((l) => l[1]).length;
console.log(`${passed}/${lines.length}`);
process.exit(passed === lines.length ? 0 : 1);
