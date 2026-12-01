#!/usr/bin/env node
/**
 * F17 step 4 — fit of the three fixed candidates A, B, C on the TRAIN rows only (freeze-f17.json `split.train`, in-mask sites not held
 * back, winters 2023/24 + 2024/25), plus the leave-one-winter-out folds and the permutation control (truth permuted within each train
 * site, seed fnv1a('f17-perm')). Test rows are filtered out BEFORE anything is computed. Writes audit/fusion-17/fit.json.
 *
 *   node --max-old-space-size=3000 --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/fusion-17/f17-fit.mjs
 * Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SLF_ATTRIBUTION } from '../neuschnee-slf/ns-lib.mjs';
import { F17, F17_CACHE, fnv1a32, loadF17Freeze, markStep, mulberry32 } from './f17-lib.mjs';
import { fitAll } from './f17-forms.mjs';
import { SNOW_XA, SNOW_XB } from '../../src/pointForecast/fusion/alpineSnow.ts';

const { FZ, hash } = loadF17Freeze();
const doc = JSON.parse(readFileSync(join(F17_CACHE, 'features.json'), 'utf8'));
if (doc.freeze !== hash) throw new Error('features.json of another freeze');
const site = new Map(doc.sites.map((s) => [s.id, s]));
const inMask = doc.rows.filter((o) => site.get(o.id).inMask);
const isTrain = (o, winters) => !site.get(o.id).held && winters.includes(o.winter);
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const pack = (f) => ({
  rhoTrain: f.rhoTrain, trainRows: f.trainRows, snowWindows: f.snowWindows,
  A: { names: SNOW_XA, beta: f.A.beta, se: f.A.se, cut: f.A.cut, podTrain: f.A.podTrain, n: f.A.n, converged: f.A.converged },
  B: { names: SNOW_XB, beta: f.B.beta, se: f.B.se, phi: f.B.phi, n: f.B.n, converged: f.B.converged },
  C: f.C.scored ? { scored: true, n: f.C.n, members: f.C.members, weights: f.C.weights, global: f.C.global, glm: { names: SNOW_XB, beta: f.C.glm.beta, se: f.C.glm.se, phi: f.C.glm.phi, n: f.C.glm.n } } : { scored: false, n: f.C.n },
});

// 1. main split
const train = inMask.filter((o) => isTrain(o, FZ.winters.train));
const main = pack(fitAll(train));
// 2. leave one winter out: train = not-held-back sites of the two other winters
const lowo = {};
for (const w of FZ.winters.all) lowo[w] = pack(fitAll(inMask.filter((o) => isTrain(o, FZ.winters.all.filter((x) => x !== w)))));
// 3. permutation control: the truth (hn, hnw) of each train site permuted across that site's train days
const rnd = mulberry32(fnv1a32('f17-perm'));
const bySite = new Map(); for (const o of train) { if (!bySite.has(o.id)) bySite.set(o.id, []); bySite.get(o.id).push(o); }
const permTrain = [];
for (const id of [...bySite.keys()].sort()) {
  const rows = bySite.get(id), truth = rows.map((o) => ({ hn: o.hn, hnw: o.hnw }));
  for (let i = truth.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [truth[i], truth[j]] = [truth[j], truth[i]]; }
  rows.forEach((o, i) => permTrain.push({ ...o, ...truth[i] }));
}
const perm = pack(fitAll(permTrain));

const out = { kind: 'f17/fit', builtAt: new Date().toISOString(), freeze: hash, attribution: SLF_ATTRIBUTION, trainSites: bySite.size, main, lowo, perm };
writeFileSync(join(F17, 'fit.json'), `${JSON.stringify(out, null, 1)}\n`);
const line = (n, b, s) => `${n} ${r4(b)} (${s == null ? '–' : r4(s)})`;
console.log(`train rows ${main.trainRows} at ${bySite.size} sites, snow windows ${main.snowWindows}, rho ${main.rhoTrain?.toFixed(1)}`);
console.log(`A (n ${main.A.n}, conv ${main.A.converged}, cut ${main.A.cut}, POD train ${main.A.podTrain.toFixed(3)}): ${main.A.names.map((n, i) => line(n, main.A.beta[i], main.A.se?.[i])).join(' · ')}`);
console.log(`B (n ${main.B.n}, conv ${main.B.converged}, phi ${main.B.phi.toFixed(2)}): ${main.B.names.map((n, i) => line(n, main.B.beta[i], main.B.se?.[i])).join(' · ')}`);
console.log(`C: ${main.C.scored ? `n ${main.C.n}, global w ${main.C.global.map(r4).join('/')}, glm ${main.C.glm.beta.map(r4).join('/')}` : `not scored (n ${main.C.n})`}`);
console.log(`perm: A cut ${perm.A.cut}, B beta ${perm.B.beta.map(r4).join('/')}`);
markStep('4', { fit: 'audit/fusion-17/fit.json', trainRows: main.trainRows, trainSites: bySite.size, cutA: main.A.cut, cScored: main.C.scored });
