#!/usr/bin/env node
// GM-T7 freeze — the height rule proposed after GM-T6 (V-GM-199), measured only: above the model surface the free-atmosphere temperature
// from the cube's pressure levels, on or below it the engine as today. Written BEFORE any score; reads only the slot list (paths + blobs).
// Read-only: buscosun Fusion is not changed; a candidate (new number, prüfstand, Jan's word) is a separate step.
//   node freeze7.mjs <archiveRepo> <outDir>   → <outDir>/freeze7.json (LF) + freeze7.sha256
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [repo, outDir] = process.argv.slice(2);
const FROM = '2026-09-14', TO = '2026-12-04', SEEN_FROM = '2026-11-01';
const tree = execFileSync('git', ['-C', repo, 'ls-tree', '-r', 'origin/main'], { encoding: 'utf8', maxBuffer: 64 << 20 })
  .split('\n').map((l) => l.match(/^\d+ blob ([0-9a-f]{40})\t(\d{4}-\d{2}-\d{2})\/(\d{4})\.json\.gz$/)).filter(Boolean)
  .filter((m) => m[2] >= FROM && m[2] <= TO).map((m) => ({ path: `${m[2]}/${m[3]}.json.gz`, blob: m[1], period: m[2] >= SEEN_FROM ? 'seen' : 'unseen' }));
const head = execFileSync('git', ['-C', repo, 'rev-parse', 'origin/main'], { encoding: 'utf8' }).trim();
const freeze = {
  test: 'GM-T7',
  what: 'Measurement of a height rule for the temperature of buscosun Fusion (V-GM-199) against stations in the point archive. Read-only; no engine change, no switch, no candidate number.',
  frozenAt: new Date().toISOString(),
  honesty: 'The rule and the primary thresholds were chosen AFTER seeing GM-T6 (01.11.–04.12.). The verdicts therefore come from the UNSEEN period 14.09.–31.10.; 01.11.–04.12. is reported, never judged. The hindcast carries no 700 hPa (checked 05.12.), so summer is not measurable with this rule.',
  sources: {
    archive: `buscosun-archiv origin/main ${head}, point slots ${FROM} … ${TO} (${tree.length}; unseen ${tree.filter((s) => s.period === 'unseen').length}, seen ${tree.filter((s) => s.period === 'seen').length})`,
    slots: tree,
    engine: 'src/pointForecast/fusion/vertical.ts verticalCorrection, profile exactly as cubeSource.cubeSampleOf builds it (as GM-T6)',
  },
  points: 'every points[] entry of each slot (all countries, all elevations) with a measured hourly temperature (smn, else tawes, else poi; obsAtMs = valid time exactly)',
  variants: {
    A: 'engine (verticalCorrection with the tier\'s profile), as GM-T6',
    C: 'free atmosphere, exactly as GM-T6 freeze6 variant C (ps hydrostatic to the station, T linear in ln p between the available 925/850/700 levels, above 700 hPa from t700 with 6.5 K/km; undefined ⇒ the rule falls back to A)',
    R: 'the rule: dh = station elevation − hModEff; w = clamp((dh − d0) / (d1 − d0), 0, 1); T = (1 − w)·A + w·C (C undefined ⇒ A). Primary d0 = 100 m, d1 = 500 m',
    Rprof: 'like R, but in t1 steps WITH a profile the rule does not act (T = A) — the cautious form',
    sensitivity: 'R with (d0, d1) = (0, 300), (200, 800) and (100, 500) without the t1 steps: reported, never judged',
  },
  units: 'point × slot × tier step (t1, t2, t3), valid = runAt + lead; a step without measurement is left out',
  night: 'local solar hour = UTC hour + lon/15: night 21–5, day 10–16',
  questions: {
    G1: 'unseen period, units where the rule acts (dh > d0 = 100 m), per tier t2 and t3: ΔMAE = MAE_R − MAE_A. Upper bound < 0 ⇒ "rule better"; lower > 0 ⇒ "rule worse"; else "not distinguishable"',
    G1n: 'as G1, night units only (where AP15 failed)',
    G1hi: 'as G1, stations ≥ 2 000 m only (glaciers, summits)',
    G2: 'unseen period, t1: ΔMAE for R and for Rprof (two lines, same wording)',
    G3: 'unseen period, units where the rule acts and the station is below 1 500 m (hill sites above a coarse model surface, not mountains): ΔMAE_R per tier t2/t3 — "rule worse" here is a stop sign',
    G4: 'unseen period, every unit of every point (the rule acts or not), per tier: ΔMAE_R — the whole-domain effect',
    interval: { text: '90 % interval from a bootstrap over stations', draws: 2000, seed: 20261207, level: 0.9, minStations: 10, minUnits: 200 },
  },
  describe: 'per period × tier × dh band (≤ 100, 100–300, 300–600, > 600 m) × day/night: n, stations, bias and MAE for A, C, R; per country (DE, AT, CH, other) for G1; sensitivity lines',
  limits: 'raw cube (no anchor, station value, terrain terms, learned stage); autumn only (no summer: hindcast without 700 hPa); stations stand on summits and ridges, not on ice; the effect in the published product is smaller where the anchor acts (short leads).',
};
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(freeze, null, 1).replace(/\r\n/g, '\n') + '\n';
writeFileSync(join(outDir, 'freeze7.json'), text);
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(outDir, 'freeze7.sha256'), `${sha}  freeze7.json\n`);
console.log(sha, tree.length, tree.filter((s) => s.period === 'unseen').length);
