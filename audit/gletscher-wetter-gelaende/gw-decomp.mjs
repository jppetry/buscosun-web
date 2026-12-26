#!/usr/bin/env node
/**
 * Phase GW — decomposition AFTER the frozen verdict (descriptive, not frozen): a fifth variant „Pfad" = flat terrain and no measurements, but the
 * terrain handed to the engine through the terrain reader of the bundle (as every variant of the check does). It differs from „heute" only in what
 * the bundle sees while it picks the station member (`judgeStation`, src/point/client/resolve.ts): with the terrain in the bundle the elevation rule
 * applies, with `terrainOverride` (the published job) it is not checked. The rows, truth, pairs and bootstrap are those of gw-score.mjs.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-wetter-gelaende/gw-decomp.mjs \
 *        --view=<glacier v1 view> --work=<score dir with result.json, pairs-*.json, snap dirs via --snaps> --snaps=<dir with snap-A … snap-D> [--out=<json>]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installNodeShims } from '../../scripts/punktarchiv/lib/nodeShims.mjs';
import { makeIo, dirStore, geoBackend } from '../../scripts/road/road-forecast.mjs';
import { variantOfGlacier } from '../../scripts/glacier/melt.mjs';
import { atElevation } from '../../scripts/glacier/lib/snowpackcore.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
installNodeShims();
const view = arg('view'), work = arg('work'), snaps = arg('snaps');
const FREEZE = J(join(dirname(fileURLToPath(import.meta.url)), 'freeze.json'));
const C = FREEZE.constants;
const res = J(join(work, 'result.json'));
const build = J(join(view, 'index.json')).static.build;
const cat = new Map(J(join(view, 'static', build, 'catalog.json')).glaciers.map((g) => [g.id, g]));
const H = 3_600_000;
const path = new Map();   // `${start}|${g}` → { z, t }
for (const start of FREEZE.starts) {
  const nowMs = Date.parse(start.now), t0Ms = Math.floor(nowMs / H) * H;
  const io0 = makeIo({ store: dirStore(join(snaps, `snap-${start.id}`)), cache: geoBackend(null), nowMs });
  const ids = [...new Set(J(join(work, `pairs-${start.id}.json`)).pairs.map((p) => p.g))];
  for (const id of ids) {
    const g = cat.get(id);
    const h = J(join(view, 'static', build, 'hypso', `${g.region}.json`)).glaciers[id];
    const zb = h.a.map((v, i) => (v > 0 ? h.z0 + 50 * (i + 0.5) : null)).filter((v) => v != null);
    try { const v = await variantOfGlacier({ g, z: [zb[0], g.z[1], zb[zb.length - 1]], io0, points: null, obsHook: null, t0Ms, run: '', phase: 'temperature' }); path.set(`${start.id}|${id}`, v.row); } catch { /* counted below */ }
  }
}
const elevOf = new Map();
for (const s of FREEZE.starts) for (const p of J(join(work, `pairs-${s.id}.json`)).pairs) elevOf.set(`${s.id}|${p.s}`, p.elev);
const rows = [];
for (const r of res.pairs.filter((x) => x.decisive)) {
  const pv = path.get(`${r.start}|${r.g}`);
  if (!pv) continue;
  const f = atElevation(pv.z, pv.t.map((a) => a[r.lead]), elevOf.get(`${r.start}|${r.s}`)).v;
  rows.push({ ...r, err: { ...r.err, path: f - r.obs } });
}
function delta(rs, v, ref) {
  const by = new Map();
  for (const r of rs) { const a = by.get(r.s) ?? [0, 0]; a[0] += Math.abs(r.err[v]) - Math.abs(r.err[ref]); a[1]++; by.set(r.s, a); }
  const ids = [...by.keys()].sort(), sums = ids.map((k) => by.get(k));
  const est = sums.reduce((s, x) => s + x[0], 0) / sums.reduce((s, x) => s + x[1], 0);
  let seed = C.seed >>> 0;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const d = [];
  for (let b = 0; b < C.draws; b++) { let s = 0, n = 0; for (let k = 0; k < ids.length; k++) { const x = sums[Math.floor(rnd() * ids.length)]; s += x[0]; n += x[1]; } d.push(s / n); }
  d.sort((a, b) => a - b);
  const q = (x) => Math.round(x * 1000) / 1000;
  return { est: q(est), lo: q(d[Math.floor(0.05 * C.draws)]), hi: q(d[Math.ceil(0.95 * C.draws) - 1]) };
}
const mae = (rs, v) => Math.round((rs.reduce((s, r) => s + Math.abs(r.err[v]), 0) / rs.length) * 100) / 100;
const bias = (rs, v) => Math.round((rs.reduce((s, r) => s + r.err[v], 0) / rs.length) * 100) / 100;
const out = {
  note: 'descriptive, after the frozen verdict; same decisive rows, truth and bootstrap as gw-score.mjs',
  rows: rows.length, of: res.decisiveRows, pathGlaciers: path.size,
  byLead: Object.fromEntries(C.leads.map((l) => { const rs = rows.filter((r) => r.lead === l); return [l, { n: rs.length, ...Object.fromEntries(['today', 'path', 'terrain', 'obs', 'both'].map((v) => [v, `${mae(rs, v)}/${bias(rs, v)}`])) }]; })),
  delta: { pathVsToday: delta(rows, 'path', 'today'), terrainVsPath: delta(rows, 'terrain', 'path'), obsVsPath: delta(rows, 'obs', 'path'), bothVsPath: delta(rows, 'both', 'path'), bothVsObs: delta(rows, 'both', 'obs') },
};
if (arg('out')) writeFileSync(arg('out'), JSON.stringify(out));
console.log(JSON.stringify(out, null, 1));
