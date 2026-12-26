#!/usr/bin/env node
// GM-T4 freeze — the shadow snowpack WITH and WITHOUT the precipitation factor against the snow stations (05.12.2026), written BEFORE any score.
// Reads only run lists and pair keys — no station value, no model value of the factor-1 replay.
//   node freeze4.mjs <archiveDir> <outDir>   → <outDir>/freeze4.json (LF) + freeze4.sha256
import { createHash } from 'node:crypto';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [arch, outDir] = process.argv.slice(2);
const pairRuns = readdirSync(arch).filter((f) => /^pairs-\d{10}\.json\.gz$/.test(f)).map((f) => f.slice(6, 16)).filter((r) => r >= '2026112417').sort();
const freeze = {
  test: 'GM-T4',
  what: 'What the shadow snowpack says with factor 1 (no precipitation factor) against what the snow stations measured, next to the same chain with the factor of the operation. A test, not a calibration: nothing in buscosun Fusion, the producer, a factor, density or switch is changed, fitted or proposed from these numbers.',
  frozenAt: new Date().toISOString(),
  model: {
    core: 'scripts/glacier/lib/snowpackcore.mjs stepLevel / normalizeLevel at HEAD, order of hours as the producer: each hour from the latest weather run at or before it, at most 18 h (pend), the rest holes; forcing = the published weather rows melt/wx/<run>/<region>.json (t at three elevations, sn solid precipitation, c cloud cover → clear sky × cloud factor); variant files var-*.json are not read',
    check: 'the same replay with the factor of the operation, started from the live seed (buscosun-data 4ae73e46), reproduces the published rows (31 581 values) and pair values m / fm (9 029 / 8 750) within 1 cm — run before this freeze',
    variants: {
      A: 'factor of the operation (CH 1.793, AT 2.326, DE 1.854), seed rebuilt by snowpack-seed.mjs from the cache of 23.11. (analyses INCA / MeteoSwiss grid × factor, 1.10. → 23.11. 17 UTC)',
      B: 'factor 1 everywhere, seed rebuilt the same way with factor 1 (table copy with F = 1, density 96 kg/m3 unchanged)',
    },
    note: 'A and B differ ONLY in the factor (seed and replay). The rebuilt seed A differs from the live seed by median −1 cm (p1 −11, p99 +2.5 cm, the Swiss grid cache was rewritten on 25.11.) — named, not hidden.',
    glaciers: 'own forcing in every weather run 2026112323 … last (957)',
  },
  units: {
    pairRuns,
    pair: 'a pair of the archived pair document (buscosun-archiv glacier/v1/<day>/pairs-<run>.json.gz) whose glacier is in the replay and whose station value v is finite',
    model: 'atElevation(z of the weather row, hs at three elevations, station elevation) — as the published pairs read it (clamped at tongue and top)',
    unit: 'station × pair run, model = MEDIAN over the station\'s pairs (glaciers) in that run, station = v',
  },
  measures: {
    L: 'level: e = model − station (cm); MAE, bias, median model / median station; groups all, country (AT, CH), 500-m band, at = inside only (descriptive)',
    D: 'change since the station\'s first unit: (model(t) − model(t0)) − (station(t) − station(t0)); t0 = the first pair run in which the station has a unit; units with t = t0 excluded',
    F: 'forecast of the change: for lead 24 and 48 h, forecast(R+lead) − model(R) against station(R+lead) − station(R); station(R+lead) = v of the same pair in the pair document of run R+lead, else the station\'s snow depth in the archived hour slot stn-<hour> (stamp 60 min before … 15 min after, field v.snow); persistence = no change',
  },
  criterion: {
    text: 'for L, D and F (each lead): ΔMAE = MAE(B) − MAE(A) over the same units, 90 % interval from a bootstrap over stations (2000 draws, seed 20261205). Upper bound < 0 ⇒ "without factor closer"; lower bound > 0 ⇒ "with factor closer"; else "not distinguishable". For F also ΔMAE(variant − persistence) with the same rule. Fewer than 10 stations or 50 units in a cell ⇒ "too thin". Cells by country are judged with the same rule.',
    draws: 2000, seed: 20261205, level: 0.9, minStations: 10, minUnits: 50,
  },
  descriptive: 'SNOWGRID (glacier/v1/snow/<day>.json, analysis, not a measurement) against A and B at the median elevation of the Austrian glaciers, model of the run 05 UTC of that day; no verdict',
  limits: 'stations stand on rock or ridge, not on the ice; most of the period is dry: the level is carried by the seed and the snowfall of 25./26.11.; the new-snow events are scored in GM-T3 (measure C).',
};
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(freeze, null, 1).replace(/\r\n/g, '\n') + '\n';
writeFileSync(join(outDir, 'freeze4.json'), text);
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(outDir, 'freeze4.sha256'), `${sha}  freeze4.json\n`);
console.log(sha, pairRuns.length, pairRuns[0], pairRuns.at(-1));
