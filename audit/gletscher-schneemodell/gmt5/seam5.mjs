#!/usr/bin/env node
// GM-T5, descriptive after the verdicts (not part of freeze5): the jump in the last hour of the glacier weather rows (V-GM-196).
// Per lead hour 36…47: forecast − station for temperature (three published elevations → station elevation), wind and gust, and where the hour
// lies relative to the cube tiers of the run (t1 run from the daily document: t1 ends at t1 run + 48 h).
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs seam5.mjs <wxDir> <archiveDir> <mapFile> [<from run>]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const [wxDir, arch, mapFile, fromRun = '2026113016'] = process.argv.slice(2);
const { atElevation } = await import(pathToFileURL('C:/dev/buscosun-web/scripts/glacier/lib/snowpackcore.mjs').href);
const H = 3_600_000;
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const MAP = JSON.parse(readFileSync(mapFile, 'utf8'));
const gmap = { ...MAP.glaciers }; for (const [k, v] of Object.entries(MAP.ext?.glaciers ?? {})) gmap[k] = { ...(gmap[k] ?? {}), ...v };
const smeta = { ...MAP.stations, ...(MAP.ext?.stations ?? {}) };
const memo = new Map();
const slot = (h) => { if (!memo.has(h)) { const p = join(arch, `stn-${h}.json.gz`); memo.set(h, existsSync(p) ? (() => { const d = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8')); return { ...d.stations, ...(d.ext?.stations ?? {}) }; })() : null); } return memo.get(h); };
const meas = (s, k, ms) => { const e = slot(runOf(ms))?.[s]; if (!e || !Number.isFinite(e.v?.[k])) return null; const age = (ms - Date.parse(e.t)) / 60_000; return age <= 60 && age >= -15 ? e.v[k] : null; };
const runs = readdirSync(wxDir).filter((f) => /^\d{10}$/.test(f) && f >= fromRun).sort();
const Q = { t: { sk: 't', mapKey: 't' }, w: { sk: 'ff', mapKey: 'wind', f: 3.6 }, g: { sk: 'fx', mapKey: 'gust', f: 3.6 } };
const acc = {}; const lags = {}; const finiteAt = {};
for (const run of runs) {
  const daily = JSON.parse(readFileSync(join(wxDir, `${run}.json`), 'utf8')), t0 = runMs(run);
  const lag = Math.round((t0 - runMs(daily.cube.t1)) / H), t1End = 48 - lag;   // last glacier hour on a t1 step
  lags[lag] = (lags[lag] ?? 0) + 1;
  const z = new Map(daily.glaciers.map((g) => [g.id, g.z]));
  const rows = new Map();
  for (const f of readdirSync(join(wxDir, run)).filter((x) => /^(at|ch|de)(-[a-z-]+)?\.json$/.test(x))) for (const [id, w] of Object.entries(JSON.parse(readFileSync(join(wxDir, run, f), 'utf8')).glaciers)) rows.set(id, w);
  for (const [q, D] of Object.entries(Q)) {
    const by = new Map();
    for (const [id, a] of Object.entries(gmap)) { const s = a[D.mapKey]?.[0], w = rows.get(id); if (s && w) (by.get(s) ?? by.set(s, []).get(s)).push({ id, w }); }
    for (const [s, ws] of by) for (let h = 36; h < 48; h++) {
      const v = meas(s, D.sk, t0 + h * H); if (v == null) continue;
      const vals = ws.map(({ id, w }) => (q === 't' ? (w.t && z.get(id) && Number.isFinite(smeta[s]?.elev) ? atElevation(z.get(id), w.t.map((a) => a[h]), smeta[s].elev).v : NaN) : w[q]?.[h]));
      const k = `${q}|${h - t1End}`; (finiteAt[k] ??= [0, 0]); finiteAt[k][1]++; if (vals.some(Number.isFinite)) finiteAt[k][0]++;
      const f = median(vals); if (!Number.isFinite(f)) continue;
      (acc[k] ??= []).push(f - v * (D.f ?? 1));
    }
  }
}
console.log('runs', runs.length, 'lag (glacier run − t1 run, h)', JSON.stringify(lags));
for (const q of Object.keys(Q)) {
  const keys = Object.keys(acc).filter((k) => k.startsWith(`${q}|`)).map((k) => +k.split('|')[1]).sort((a, b) => a - b);
  console.log(`== ${q} — hour relative to the last t1 step (0 = last t1 hour, +1 = first hour after it)`);
  for (const r of keys) { const L = acc[`${q}|${r}`]; console.log(`  ${r >= 0 ? '+' : ''}${r}: n ${L.length} bias ${mean(L).toFixed(2)} MAE ${mean(L.map(Math.abs)).toFixed(2)} | with a value ${finiteAt[`${q}|${r}`][0]}/${finiteAt[`${q}|${r}`][1]}`); }
}
