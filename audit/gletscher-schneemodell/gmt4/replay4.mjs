// Replay of the shadow snowpack from a seed state through the published weather runs, with the producer's core and order of hours.
// Only the factor is a switch: --factor=table (as the producer, per region) or --factor=1. Glaciers with OWN forcing in every run only.
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs <this> --seed=<state.json> --wx=<melt/wx dir> --view=<view> --factor=table|1 --out=<json> [--first=2026112323]
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const repo = 'C:/dev/buscosun-web/';
const imp = (p) => import(pathToFileURL(repo + p).href);
const { stepLevel, normalizeLevel, levelsOfEntry, bareAlbedo } = await imp('scripts/glacier/lib/snowpackcore.mjs');
const { packDepthCm, packSwe, packFromRow, packToRow } = await imp('scripts/glacier/lib/snowcore.mjs');
const { cosZenith, clearSky, cloudFactor } = await imp('scripts/glacier/lib/meltcore.mjs');
const { SNOW, SNOW_ORIGIN } = await imp('scripts/glacier/lib/snowcore.mjs');
const { snowCoreSetup, precipRunOf } = await imp('scripts/glacier/lib/snowcal.mjs');
const H = 3_600_000, PEND = 18;
const a = Object.fromEntries(process.argv.slice(2).map((x) => { const m = /^--([^=]+)=(.*)$/.exec(x); return [m[1], m[2]]; }));
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const table = J(repo + 'scripts/glacier/snow-calibration.json');
const cal = J(repo + 'scripts/glacier/melt-calibration.json').fit;
const cat = new Map(J(join(a.view, 'static/20261120-1/catalog.json')).glaciers.map((g) => [g.id, g]));
const precip = precipRunOf(table, [...new Set([...cat.values()].map((g) => g.region))]);
const c = snowCoreSetup({ density: 'board', base: SNOW, baseOrigin: SNOW_ORIGIN, table }).c;
const seed = J(a.seed);
const first = a.first ?? '2026112323';
const runs = readdirSync(a.wx).filter((f) => /^\d{10}$/.test(f) && f >= first).sort();
// own forcing in every run
const docs = new Map(runs.map((r) => [r, J(join(a.wx, `${r}.json`))]));
let ids = null;
for (const [, d] of docs) { const own = new Set(d.glaciers.filter((g) => (g.f ?? 'own') === 'own').map((g) => g.id)); ids = ids ? new Set([...ids].filter((x) => own.has(x))) : own; }
ids = [...ids].filter((id) => seed.g[id] && cat.has(id)).sort();
const zOf = new Map(); for (const [, d] of docs) for (const g of d.glaciers) if (!zOf.has(g.id)) zOf.set(g.id, g.z);
// drive of one run per glacier: t (0.1 °C), s (0.01 mm, factor included), g (W m-2), 48 h
function drives(run) {
  const out = new Map(), t0 = runMs(run);
  for (const f of readdirSync(join(a.wx, run)).filter((x) => /^(at|ch|de)(-[a-z-]+)?.json$/.test(x))) {
    const ch = J(join(a.wx, run, f));
    for (const [id, w] of Object.entries(ch.glaciers)) {
      const g = cat.get(id); if (!g) continue;
      const F = a.factor === '1' ? 1 : precip.factorOf(g.region), z = zOf.get(id) ?? g.z, n = w.t[1].length;
      const d = { t: [0, 1, 2].map(() => new Array(n)), s: [0, 1, 2].map(() => new Array(n)), g: new Array(n), ok: true };
      for (let h = 0; h < n; h++) {
        const cf = w.c?.[h];
        d.g[h] = Math.max(0, Math.round(clearSky(cosZenith(g.lat, g.lon, t0 + (h + 0.5) * H), z[1]) * (Number.isFinite(cf) ? cloudFactor(cf / 100) : 0.55)));
        for (let l = 0; l < 3; l++) {
          if (!Number.isFinite(w.t[l][h])) { d.ok = false; continue; }
          d.t[l][h] = Math.round(w.t[l][h] * 10);
          d.s[l][h] = Math.round(100 * F * Math.max(0, w.sn?.[l]?.[h] ?? 0));
        }
      }
      out.set(id, d);
    }
  }
  return out;
}
const step3 = (levels, d, t0, from, to, pars) => { for (let h = from; h < to; h++) for (let l = 0; l < 3; l++) stepLevel(levels[l], { tMs: t0 + h * H, T: d.t[l][h] / 10, S: d.s[l][h] / 100, G: d.g[h] }, pars[l], c); };
const r1 = (v) => Math.round(v * 10) / 10;
const st = new Map(ids.map((id) => [id, levelsOfEntry(seed.g[id])]));
const pars = new Map(ids.map((id) => { const g = cat.get(id), z = zOf.get(id) ?? g.z; return [id, z.map((zz) => ({ TF: cal.TF, SRF: cal.SRF, aBare: bareAlbedo(zz, g.z[1]) }))]; }));
const out = { factor: a.factor, seed: a.seed, seedAt: new Date(seed.atMs).toISOString(), runs, ids, z: Object.fromEntries(ids.map((id) => [id, zOf.get(id)])), hs: {}, swe: {}, f24: {}, f48: {}, holes: {} };
let prev = null, prevMs = seed.atMs;
for (const run of runs) {
  const t0 = runMs(run), D = drives(run);
  const gap = Math.round((t0 - prevMs) / H);
  // the hours since the previous run: its drive for at most PEND hours (the producer's pend), the rest are holes
  if (prev) for (const id of ids) { const d = prev.get(id); if (d?.ok) step3(st.get(id), d, prevMs, 0, Math.min(gap, PEND), pars.get(id)); }
  out.holes[run] = prev ? Math.max(0, gap - PEND) : gap;
  const hs = {}, swe = {}, f24 = {}, f48 = {};
  for (const id of ids) {
    const lv = st.get(id); lv.forEach((x) => normalizeLevel(x, c));
    hs[id] = lv.map((x) => r1(packDepthCm(x.pack))); swe[id] = lv.map((x) => r1(packSwe(x.pack)));
    const d = D.get(id); if (!d?.ok) continue;
    const fc = lv.map((x) => ({ pack: packFromRow(packToRow(x.pack)), aS: x.aS }));
    step3(fc, d, t0, 0, 24, pars.get(id)); f24[id] = fc.map((x) => r1(packDepthCm(x.pack)));
    step3(fc, d, t0, 24, 48, pars.get(id)); f48[id] = fc.map((x) => r1(packDepthCm(x.pack)));
  }
  Object.assign(out.hs, { [run]: hs }); out.swe[run] = swe; out.f24[run] = f24; out.f48[run] = f48;
  prev = D; prevMs = t0;
}
writeFileSync(a.out, JSON.stringify(out));
console.log(JSON.stringify({ factor: a.factor, glaciers: ids.length, runs: runs.length, first: runs[0], last: runs.at(-1), holes: Object.entries(out.holes).filter(([, v]) => v) }));
