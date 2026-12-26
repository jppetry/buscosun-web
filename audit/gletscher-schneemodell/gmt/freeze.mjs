#!/usr/bin/env node
// GM-T freeze — writes the frozen test rule BEFORE any score is computed. Reads only the station lists of the pairs (ids, network, elevation,
// glacier) and the manifest of fetched files — no station value, no model value.
//   node freeze.mjs <dataDir> <outDir>   → <outDir>/freeze.json (LF) + freeze.sha256
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [data, outDir] = process.argv.slice(2);
const man = JSON.parse(readFileSync(join(data, 'manifest.json'), 'utf8'));
const H = 3_600_000;
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const newest = man.pairRuns[man.pairRuns.length - 1];
const windows = [];
for (const B of man.pairRuns.filter((r) => r.endsWith('17'))) { const A = runOf(runMs(B) - 24 * H); if (man.pairRuns.includes(A)) windows.push({ A, B }); }
const used = [...new Set(windows.flatMap((w) => [w.A, w.B]))];
const st = new Map();
for (const run of used) {
  const d = JSON.parse(gunzipSync(readFileSync(join(data, 'archive', `pairs-${run}.json.gz`))).toString('utf8'));
  for (const p of d.pairs) {
    const e = st.get(p.s) ?? { id: p.s, net: p.net, z: p.z, glaciers: new Set() };
    e.glaciers.add(p.g); st.set(p.s, e);
  }
}
const stations = [...st.values()].sort((a, b) => a.id.localeCompare(b.id)).map((e) => {
  const gl = [...e.glaciers].sort(); const cc = {}; for (const g of gl) { const c = g.slice(3, 5).toUpperCase(); cc[c] = (cc[c] ?? 0) + 1; }
  const country = Object.entries(cc).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  return { id: e.id, net: e.net, z: e.z, country, band: Math.floor(e.z / 500) * 500, glaciers: gl };
});
const freeze = {
  test: 'GM-T',
  what: 'Test of the shadow snowpack against the last days. A test, not a calibration: no factor, density or threshold is changed, fitted or proposed from these numbers. No change to the model or its switches.',
  frozenAt: new Date().toISOString(),
  sources: {
    'buscosun-archiv': { commit: man.repos['buscosun-archiv'], files: 'glacier/v1/<day>/pairs-<run>.json.gz', runs: man.pairRuns },
    'buscosun-data': { commit: man.repos['buscosun-data'], files: ['glacier/v1/melt/wx/<run>/<region>.json (Fusion forcing: p, sn)', 'glacier/v1/snowpack/<run>.json (rows z, f; rules.precip.regions F; rules.density.rhoNew)'], runs: man.wxRuns },
    cache: 'rows of runs 2026112417/2026112517 from C:\\dev\\buscosun-glacier-cache\\gm11\\runs (gm11-save-runs.mjs, blob-hash checked when saved)',
    blobHashChecked: true,
  },
  period: {
    from: '2026-11-24T17:00:00Z', newestArchivedRun: newest,
    windows: windows.map((w) => ({ ...w, seed: w.A < '2026112617' })),
    windowRule: '24-h windows 17 UTC → 17 UTC, non-overlapping (as gm11-windows.mjs). The hours after the last 17-UTC run up to the newest archived run form no complete 24-h window and are not scored.',
  },
  stations: {
    rule: 'every station of the shadow pairs (snowpack/pairs, pairing rule of GM-4a: station ≤ 5 km from the L1 outline, elevation within the glacier span ±300 m, mapping section ext) in the pair documents of the window runs; this includes the Tirol stations with delivered hsd and the IMIS HS stations',
    count: stations.length,
    byNet: Object.fromEntries(Object.entries(stations.reduce((m, s) => ((m[s.net] = (m[s.net] ?? 0) + 1), m), {})).sort()),
    list: stations,
  },
  measures: {
    unit: 'station-window: one station × one 24-h window; model values are the MEDIAN over the station\'s pairs (glaciers) that have both runs',
    measuredChange: 'Δv = v(B) − v(A) of the pairs (station HS, cm, both within the pair time window 60/15 min); where v(A) or v(B) is missing and the station delivers hsd.h24 at B, Δv = hsd.h24 (Tirol); else no station-window',
    modelNewSnow: 'fresh = F × Σ sn over the 24 h (solid precipitation of the Fusion forcing, mm, of the owner of the forcing, levels mapped as the snowpack maps them) × 100 / rhoNew (96 kg/m³, rules.density.rhoNew of run B), read at station elevation with atElevation (linear between the levels, clamped) — the new snow as the model books it, unsettled. Each hour comes from the latest run at or before it (as the snowpack replays). Reported beside it: hn24 = pairs(B).hn[0] (the model\'s own 24-h new snow, settled)',
    fusionPrecip: 'P = Σ p over the 24 h (buscosun Fusion precipitation without factor, mm, at the glacier point of the forcing owner)',
    modelChange: 'Δm = m(B) − m(A) of the pairs (model HS at station elevation, cm)',
    ratio: 'fresh / Δv',
    band: 'station elevation, 500-m steps (floor)',
  },
  eventRule: {
    snowfallEvent: 'Δv ≥ +5 cm within the 24-h window at a station',
    dryDay: 'no rise (Δv < +0.5 cm) AND P < 1 mm',
    neither: 'all other station-windows are neither events nor dry days',
  },
  criteria: {
    a: { text: 'event sums: model new snow (fresh) at station elevation within a factor 1.5 of the measured rise in at least 2 of 3 events', within: [1 / 1.5, 1.5], minShare: 2 / 3, minEvents: 5, belowMin: 'too thin — no verdict' },
    b: { text: 'dry days: model change and measured change have the same sign on ≥ 70 % of station-days', minShare: 0.7, signTolerance: 0.5, sign: 'sign(x) = 0 if |x| < 0.5 cm, else ±1', minStationDays: 20, belowMin: 'too thin — no verdict' },
    c: { text: 'no systematic bias by country larger than ±30 % on event sums', bias: 'Σ fresh / Σ Δv − 1 over the events of a country (country = majority of the station\'s glaciers)', maxAbs: 0.3, minEventsPerCountry: 5, verdict: 'fail if any country with ≥ 5 events exceeds ±30 %; pass if at least one country has ≥ 5 events and all such are within; too thin if no country has 5 events; countries below 5 are named as too thin' },
  },
  notCompared: 'snow depth on the ice: no station stands on the glacier (stations on rock or ridge next to it; 2/3 of the pairs lie below the tongue)',
};
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(freeze, null, 1).replace(/\r\n/g, '\n') + '\n';
writeFileSync(join(outDir, 'freeze.json'), text);
const sha = createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
writeFileSync(join(outDir, 'freeze.sha256'), `${sha}  freeze.json\n`);
console.log(JSON.stringify({ sha, windows: freeze.period.windows, stations: stations.length, byNet: freeze.stations.byNet }));
