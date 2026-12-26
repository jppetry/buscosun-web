#!/usr/bin/env node
// GM-T6 freeze — why are the cube tiers t2/t3 cold at mountain stations (V-GM-196)? Written BEFORE any score; reads only the list of
// archived point slots (paths + blob ids), never a value. Read-only diagnosis of buscosun Fusion: nothing is changed, fitted or switched.
//   node freeze6.mjs <archiveRepo> <outDir>   → <outDir>/freeze6.json (LF) + freeze6.sha256
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [repo, outDir] = process.argv.slice(2);
const FROM = '2026-11-01', TO = '2026-12-04';
const tree = execFileSync('git', ['-C', repo, 'ls-tree', '-r', 'origin/main'], { encoding: 'utf8', maxBuffer: 64 << 20 })
  .split('\n').map((l) => l.match(/^\d+ blob ([0-9a-f]{40})\t(\d{4}-\d{2}-\d{2})\/(\d{4})\.json\.gz$/)).filter(Boolean)
  .filter((m) => m[2] >= FROM && m[2] <= TO).map((m) => ({ path: `${m[2]}/${m[3]}.json.gz`, blob: m[1] }));
const head = execFileSync('git', ['-C', repo, 'rev-parse', 'origin/main'], { encoding: 'utf8' }).trim();
const freeze = {
  test: 'GM-T6',
  what: 'Diagnosis of the cold of the cube tiers t2/t3 against t1 at mountain stations (V-GM-196, V-GM-189). Read-only: buscosun Fusion, the cube and the glacier producer are only read; no rule, table or switch is changed or proposed from these numbers without Jan.',
  frozenAt: new Date().toISOString(),
  sources: {
    archive: `buscosun-archiv origin/main ${head}, point slots ${FROM} … ${TO} (${tree.length})`,
    slots: tree,
    engine: 'src/pointForecast/fusion/vertical.ts verticalCorrection (as imported at score time) with the profile exactly as cubeSource.cubeSampleOf builds it: gammaEff/zBase/zInv/dTInv when any of them is set, else null',
  },
  points: {
    mountain: 'points[] of the slot with elev ≥ 1500 m (station elevation of the archive)',
    control: 'points[] with elev < 800 m and country AT or CH',
    bands: [[1500, 2000], [2000, 2500], [2500, 9000]],
  },
  forecast: {
    steps: 'every step of cube.t1/t2/t3.byPoint[id] of the slot: valid = tier runAt + leadHours[i]; raw values × scale of scales.cube.<tier>; sentinel −32768 = missing',
    variants: {
      A: 'engine: verticalCorrection({ tMean: t2m, hModEff, hTrue: elev, profile, ps }) — what buscosun Fusion does before anchor, terrain and learned terms',
      B: 'standard lapse forced: t2m − 0.0065 · (elev − hModEff), every tier',
      C: 'free atmosphere: station pressure p = ps · exp(−g·dh / (R·T̄)), T̄ = t2m + 273.15 − 0.00325·dh, dh = elev − hModEff (g 9.80665, R 287.05); T linear in ln p between the available levels 925/850/700; p > the lowest available level ⇒ left out of C; p < 700 hPa ⇒ t700 − 0.0065 · (R·(t700+273.15)/g) · ln(700/p)',
    },
  },
  truth: 'truth.byPoint[id] of ALL slots (smn, else tawes, else poi), the hourly value whose obsAtMs equals the valid time exactly; a step without it is left out',
  groups: 'tier × lead bin (t1: 0–11, 12–23, 24–35, 36–48; t2: 51–72, 75–96, 99–120; t3: 126–168, 174–240, 246–336) × point group/band; per group n, stations, bias (forecast − measurement) and MAE for A, B, C; distribution of dh = elev − hModEff per tier',
  questions: {
    Q1: 'matched overlap, mountain: pairs (point, valid time) carried by t1 AND t2 of the same slot; Δ = bias_A(t2) − bias_A(t1). Upper bound < 0 ⇒ "t2 colder than t1"; lower bound > 0 ⇒ "t2 warmer"; else "not distinguishable"',
    Q2: 'mountain, t2 all leads: ΔMAE = MAE_C − MAE_A. Upper < 0 ⇒ "free atmosphere better than the engine"; lower > 0 ⇒ "worse"; else "not distinguishable". Same for t3 (Q2b) and t1 (Q2c)',
    Q3: 'mountain, t1 all leads: ΔMAE = MAE_B − MAE_A. Lower > 0 ⇒ "the t1 profile helps"; upper < 0 ⇒ "the profile hurts"; else "not distinguishable"',
    Q4: 'control (< 800 m AT/CH), t2: ΔMAE = MAE_C − MAE_A, same wording as Q2 — whether a free-atmosphere value would harm the valleys',
    interval: { text: '90 % interval from a bootstrap over stations', draws: 2000, seed: 20261205, level: 0.9, minStations: 10, minUnits: 200 },
  },
  limits: 'raw cube only: the anchor (decays with lead), the station value, terrain terms and the learned stage of buscosun Fusion are not in A; the glacier rows add their own lapse from the median elevation. A says where the cold enters, not how large it is in the published product. November/early December only (inversion season).',
};
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(freeze, null, 1).replace(/\r\n/g, '\n') + '\n';
writeFileSync(join(outDir, 'freeze6.json'), text);
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(outDir, 'freeze6.sha256'), `${sha}  freeze6.json\n`);
console.log(sha, tree.length);
