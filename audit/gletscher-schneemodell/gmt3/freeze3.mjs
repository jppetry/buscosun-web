#!/usr/bin/env node
// GM-T3 freeze — the frozen rule for the third look at the glacier line (04.12.2026), written BEFORE any score is computed.
// Reads only run lists, station ids/networks/elevations/glaciers of the pairs and the manifest — no station value, no model value.
//   node freeze3.mjs <dataDir> <outDir>   → <outDir>/freeze3.json (LF) + freeze3.sha256
// Part S (snowpack): the GM-T rule (audit §3s, freeze.json 1df9b53a…) unchanged, on more windows (V-GM-187).
// Part T (temperature): buscosun Fusion at the snow stations next to the glaciers, +24/+48 h, against the station and against persistence.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [data, outDir] = process.argv.slice(2);
const man = JSON.parse(readFileSync(join(data, 'manifest.json'), 'utf8'));
const H = 3_600_000;
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const runs = man.pairRuns.slice().sort();
// windows: greedy chain of 24-h windows between pair runs, from the first run on; the next window starts at or after the end of the last
const windows = [];
let from = runs[0];
for (const A of runs) {
  if (A < from) continue;
  const B = runOf(runMs(A) + 24 * H);
  if (runs.includes(B)) { windows.push({ A, B }); from = B; }
}
const used = [...new Set(windows.flatMap((w) => [w.A, w.B]))];
const st = new Map();
const J = (p) => JSON.parse(gunzipSync(readFileSync(p)).toString('utf8'));
for (const run of runs) {
  const d = J(join(data, 'archive', `pairs-${run}.json.gz`));
  for (const p of d.pairs) { const e = st.get(p.s) ?? { id: p.s, net: p.net, z: p.z, glaciers: new Set() }; e.glaciers.add(p.g); st.set(p.s, e); }
}
const stations = [...st.values()].sort((a, b) => a.id.localeCompare(b.id)).map((e) => {
  const gl = [...e.glaciers].sort(); const cc = {}; for (const g of gl) { const c = g.slice(3, 5).toUpperCase(); cc[c] = (cc[c] ?? 0) + 1; }
  const country = Object.entries(cc).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  return { id: e.id, net: e.net, z: e.z, country, band: Math.floor(e.z / 500) * 500, glaciers: gl };
});
// regimes of the published glacier run (call block of melt/wx/<run>.json and engine.version, read before freezing)
const regimeOf = (r) => (r <= '2026112905' ? 'f14-unchecked' : r <= '2026113011' ? 'f15-checked-noobs' : 'f15-checked-obs');
const tempRuns = runs.filter((r) => r >= '2026112623'); // first pair run with ta
const freeze = {
  test: 'GM-T3',
  what: 'Third look at the glacier line after more days in the archive. A test, not a calibration: no factor, density, threshold or switch is changed, fitted or proposed from these numbers. buscosun Fusion and the producer only read.',
  frozenAt: new Date().toISOString(),
  sources: {
    'buscosun-archiv': { commit: man.repos['buscosun-archiv'], files: ['glacier/v1/<day>/pairs-<run>.json.gz', 'glacier/v1/<day>/stn-<hour>.json.gz'], pairRuns: runs, stnHours: man.stnHours.length },
    'buscosun-data': { commit: man.repos['buscosun-data'], files: ['glacier/v1/melt/wx/<run>/<region>.json (Fusion forcing p, sn)', 'glacier/v1/snowpack/<run>.json (rows z, f; rules F, rhoNew)'], wxRuns: man.wxRuns, rowRuns: man.rowRuns },
    blobHashChecked: true,
  },
  regimes: {
    rule: 'by the run of the pair document (forecast side): published weather run with engine and call block as read from buscosun-data melt/wx/<run>.json',
    'f14-unchecked': 'runs ≤ 2026112905: buscosun Fusion 14, station member WITHOUT elevation check, no measurements',
    'f15-checked-noobs': 'runs 2026112917 … 2026113011: buscosun Fusion 15 (2917 still unchecked); no pair document in this span',
    'f15-checked-obs': 'runs ≥ 2026113016: buscosun Fusion 15, member elevation-checked, measurements obs/v1 + obs/v1m (GLACIER_MEMBER_ELEV=check, GLACIER_OBS=on)',
  },
  stations: { rule: 'every station of the shadow pairs in any pair run of the period', count: stations.length, list: stations },
  S: {
    rule: 'GM-T (audit/gletscher-schneemodell.md §3s, freeze.json sha256 1df9b53a…) unchanged in measures, event rule and criteria (a)–(c); C as in GM-T2 (§3s.1, freeze2.json 48115f53…), own forcing only',
    windows: windows.map((w) => ({ ...w, part: w.B <= '2026112817' ? 'GM-T' : 'new' })),
    windowRule: 'greedy chain of 24-h windows between two pair runs exactly 24 h apart, starting at the first pair run; the next window starts at or after the end of the previous one. The first four are the GM-T windows. Hours between windows are not scored (gaps where the archive holds no pair run 24 h later: 28.11. 17 → 30.11. 23, 01.12. 23 → 02.12. 11 UTC).',
    rowsRule: 'rows (z, f, F, rhoNew) from snowpack/2026120117.json for every window — the data repo no longer holds the rows of the GM-T runs; z, F (CH 1.793, AT 2.326) and rhoNew 96 are unchanged since 23.11. Check: the four GM-T windows must give the GM-T numbers 24/70 · 174/186 · AT +114 % · CH +31 %; if not, the difference is named, not hidden.',
    hourRun: 'each hour from the latest weather run at or before it (melt/wx runs, also runs without a pair document)',
    cells: [
      { cell: 'snowpack · all', measure: 'fresh', criteria: ['a', 'b', 'c'] },
      { cell: 'snowpack · GM-T windows', measure: 'fresh', part: 'GM-T', criteria: ['a', 'b', 'c'] },
      { cell: 'snowpack · new windows', measure: 'fresh', part: 'new', criteria: ['a', 'b', 'c'] },
      { cell: 'snowpack · all · own forcing', measure: 'fresh', own: true, criteria: ['a', 'c'] },
      { cell: 'C · all · own forcing', measure: 'C', own: true, criteria: ['a', 'c'] },
      { cell: 'C · new windows · own forcing', measure: 'C', own: true, part: 'new', criteria: ['a', 'c'] },
    ],
    minEventsPerCell: 10, minEventsPerCountry: 5, minDryDays: 20,
    snowfallDays: 'V-GM-187: a window with ≥ 5 events at ≥ 5 stations counts as one snowfall day; the report names the number of snowfall days per cell and the share of events of the largest one',
  },
  T: {
    unit: 'station × pair run × lead; model values are the MEDIAN over the station\'s pairs (glaciers) with ta in that run',
    runs: tempRuns,
    leads: [0, 24, 48],
    judged: [24, 48],
    forecast: 'f = ta.f[lead] of the pair (buscosun Fusion at station elevation, atElevation between the three published elevations — the published weather row). Descriptive beside it: ta.g (column, ground reference), ta.fr (column, free reference) — the GLACIER_COLUMN shadow',
    truth: 'station air temperature v.t of the station in the archived hour slot stn-<yyyymmddhh> at run hour + lead (full hour file), stamp within 60 min before / 15 min after the valid hour (the pairs\' window); lead 0 = ta.v of the pair itself',
    persistence: 'reference forecast for +24/+48 h = ta.v at the run hour (same station, measured, 24/48 h earlier — same time of day)',
    note0: 'lead 0 is not independent in regime f15-checked-obs: the Tirol, Südtirol and IMIS stations are in obs/v1m and anchor the answer. Reported only, never judged.',
    metrics: 'MAE and bias (forecast − measurement) in K; groups: regime × lead, and within f15-checked-obs: country, band (500 m), network',
    criterion: {
      text: 'per judged lead and regime: ΔMAE = MAE(Fusion) − MAE(persistence) over the same station-run units, 90 % interval from a bootstrap over stations (2000 draws, seed 20261204). Upper bound < 0 ⇒ "beats persistence"; lower bound > 0 ⇒ "worse than persistence"; else "not distinguishable". Fewer than 10 stations or 50 units ⇒ "too thin".',
      draws: 2000, seed: 20261204, level: 0.9, minStations: 10, minUnits: 50,
    },
    descriptive: 'same bootstrap for ΔMAE(g − f) and ΔMAE(fr − f), no verdict',
  },
  notCompared: 'snow depth and temperature on the ice: no station stands on the glacier; temperature pairs exist only where the station lies inside the column of the glacier (stations below the tongue have no ta)',
};
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(freeze, null, 1).replace(/\r\n/g, '\n') + '\n';
writeFileSync(join(outDir, 'freeze3.json'), text);
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(outDir, 'freeze3.sha256'), `${sha}  freeze3.json\n`);
console.log(JSON.stringify({ sha, windows: freeze.S.windows, stations: stations.length, tempRuns: tempRuns.length }));
