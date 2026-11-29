#!/usr/bin/env node
// GM-T2 freeze — the second look, frozen BEFORE any subset or comparison is scored. Reads the GM-T freeze and report (classification of the
// station-windows, already scored in GM-T), and the terrain position of the stations (station-terrain.json). Writes freeze2.json (LF) + sha256.
// Do not re-run after scoring: frozenAt and the hash would change.
//   node freeze2.mjs <gmtDir> <station-terrain.json>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, terrainPath] = process.argv.slice(2);
const lf = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const sha = (t) => createHash('sha256').update(t).digest('hex');
const f1 = lf(join(dir, 'freeze.json')), rep = lf(join(dir, 'report.json')), ter = readFileSync(terrainPath);
const FZ = JSON.parse(f1), R = JSON.parse(rep), T = JSON.parse(ter.toString('utf8'));
const tStations = new Map(Array.isArray(T.stations) ? T.stations : Object.entries(T.stations));
const RIDGE = 30;
const stations = FZ.stations.list.map((s) => {
  const t = tStations.get(s.id); const pos500 = t?.pos500 ?? null;
  return { id: s.id, net: s.net, z: s.z, country: s.country, pos500, terrain: pos500 == null ? 'no-terrain' : pos500 >= RIDGE ? 'ridge-summit' : 'not-ridge', inS2: pos500 != null && pos500 < RIDGE };
});
const key = (x) => `${x.B}|${x.s}`;
const freeze2 = {
  test: 'GM-T2',
  what: 'Second look at GM-T, test only. Not a calibration: no factor, density or threshold is changed, fitted or proposed. No change to the model or its switches.',
  frozenAt: new Date().toISOString(),
  base: {
    freeze: { file: 'freeze.json', sha256: sha(f1) },
    report: { file: 'report.json', sha256: sha(rep), note: 'GM-T scores; the station-window classification below is taken from it unchanged' },
    terrain: { file: terrainPath.replace(/\\/g, '/'), sha256: sha(ter), kind: T.kind, builtAt: T.builtAt, build: T.build, dem: T.dem?.source ?? null },
  },
  period: FZ.period,
  classification: {
    rule: 'same events and dry days as GM-T (freeze.json eventRule; kinds as scored in report.json). A subset only removes pairs; a station-window keeps its GM-T kind and drops out when no pair of the subset is left',
    events: R.stationWindows.filter((x) => x.kind === 'event').map(key).sort(),
    dry: R.stationWindows.filter((x) => x.kind === 'dry').map(key).sort(),
  },
  subsets: {
    all: 'every pair, as GM-T',
    S1: 'only pairs with at = "inside" (station between tongue and top of the glacier, as the pair of run B says)',
    S2: `only stations not classed ridge/summit: pos500 (TPI500, station-terrain.json) < +${RIDGE} m, the rule of F1 (audit/fusion-15.md A.2: ridge/summit = TPI500 ≥ +30 m); a station without terrain is not in S2`,
    'S1∩S2': 'both',
  },
  measures: {
    snowpack: 'as GM-T: fresh = F × Σ sn × 100 / rhoNew at station elevation (frozen in freeze.json); Δm for dry days',
    C: 'the new snow the page shows today: Σ sn over the 24 h (melt/wx, solid precipitation of buscosun Fusion at the three elevations, mm water equivalent, NO country factor), hours chained as the snowpack replays them, levels and owner as the snowpack maps them, brought to station elevation with atElevation (linear between levels, clamped), × 100 / rhoNew (96 kg/m³, the density of the snowpack). The page shows no new snow for a glacier without own forcing (glacierSnowView.ts: f ≠ own ⇒ "neighbour"), so C cells use only pairs whose glacier has f = own in run B, and the snowpack is scored beside it on the same pairs',
    unit: 'station-window; values are the median over the station\'s pairs in the subset',
  },
  criteria: {
    a: { ...FZ.criteria.a, minEvents: 10, belowMin: 'too thin (< 10 events) — no verdict' },
    b: { ...FZ.criteria.b, appliesTo: 'snowpack only (C carries no settling, its change is never negative)' },
    c: { ...FZ.criteria.c, minEventsPerCountry: 10, verdict: 'fail if any country with ≥ 10 events exceeds ±30 %; pass if at least one country has ≥ 10 events and all such are within; too thin if none has 10; countries below 10 named as too thin' },
    thin: 'every cell and every country cell with fewer than 10 events is reported as too thin (GM-T2 step 2)',
  },
  cells: [
    { cell: 'snowpack · all', subset: 'all', measure: 'snowpack', criteria: ['a', 'b', 'c'], note: 'reproduces GM-T (with the GM-T2 minimum of 10)' },
    { cell: 'snowpack · S1', subset: 'S1', measure: 'snowpack', criteria: ['a', 'b', 'c'] },
    { cell: 'snowpack · S2', subset: 'S2', measure: 'snowpack', criteria: ['a', 'b', 'c'] },
    { cell: 'snowpack · S1∩S2', subset: 'S1∩S2', measure: 'snowpack', criteria: ['a', 'b', 'c'] },
    { cell: 'snowpack · all · own', subset: 'all', own: true, measure: 'snowpack', criteria: ['a', 'c'], note: 'beside C' },
    { cell: 'C · all', subset: 'all', own: true, measure: 'C', criteria: ['a', 'c'] },
    { cell: 'snowpack · S1 · own', subset: 'S1', own: true, measure: 'snowpack', criteria: ['a', 'c'], note: 'beside C' },
    { cell: 'C · S1', subset: 'S1', own: true, measure: 'C', criteria: ['a', 'c'] },
  ],
  questions: ['does the snowpack\'s overshoot shrink inside the elevation range (S1 against all)?', 'is C closer to the stations than the snowpack, by how much, by country (|Σ-bias| and share within ×1.5, same pairs)?'],
  stations: { ridge: RIDGE, count: stations.length, inS2: stations.filter((s) => s.inS2).length, byTerrain: stations.reduce((m, s) => ((m[s.terrain] = (m[s.terrain] ?? 0) + 1), m), {}), list: stations },
};
const text = JSON.stringify(freeze2, null, 1) + '\n';
writeFileSync(join(dir, 'freeze2.json'), text);
const h = sha(text);
writeFileSync(join(dir, 'freeze2.sha256'), `${h}  freeze2.json\n`);
console.log(JSON.stringify({ sha256: h, events: freeze2.classification.events.length, dry: freeze2.classification.dry.length, stations: freeze2.stations.inS2 + ' of ' + stations.length + ' in S2', byTerrain: freeze2.stations.byTerrain }));
