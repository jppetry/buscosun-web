#!/usr/bin/env node
/**
 * F17 steps 3 + 5 — NS4 (forecast-conditional reliability) and the judgement of A, B, C on the TEST set by freeze-f17.json (marks 1-7,
 * bootstrap over sites, permutation control, leave-one-winter-out view, forecast-conditional view). The fit is read from fit.json
 * (committed before this script first ran); the script refuses another freeze or a fit of another freeze. Verdicts are written here,
 * not by the author. Output: audit/fusion-17/report-f17.json, tables-f17.md.
 *
 *   node --max-old-space-size=3000 --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/fusion-17/f17-judge.mjs
 * Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SLF_ATTRIBUTION } from '../neuschnee-slf/ns-lib.mjs';
import { F17, F17_CACHE, fnv1a32, loadF17Freeze, markStep, mulberry32 } from './f17-lib.mjs';
import { applyForm, rhoOf, wObs, WET } from './f17-forms.mjs';
import { solidShareOf } from '../../src/pointForecast/fusion/alpineSnow.ts';

const { FZ, hash } = loadF17Freeze();
const FIT = JSON.parse(readFileSync(join(F17, 'fit.json'), 'utf8'));
if (FIT.freeze !== hash) throw new Error('fit.json of another freeze');
const doc = JSON.parse(readFileSync(join(F17_CACHE, 'features.json'), 'utf8'));
if (doc.freeze !== hash) throw new Error('features.json of another freeze');
const site = new Map(doc.sites.map((s) => [s.id, s]));
const rowsAll = doc.rows.filter((o) => site.get(o.id).inMask);
for (const o of rowsAll) { const s = site.get(o.id); o.s = s; o.event = o.hn >= 5 || o.hnw >= 5; }
const isTrain = (o) => !o.s.held && FZ.winters.train.includes(o.winter);
const isTest = (o) => o.s.held || o.winter === FZ.winters.test;
const FORMS = ['A', 'B', 'C'];
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const q = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };

// --- band of the forecast snow water: sums of the hourly p10 / p90 times the snow share (comonotone bound, NOT the quantile of the sum) ---
const band = new Map();
for (const set of ['near', 'far']) for (const f of readdirSync(join(F17_CACHE, `replay-${set}`)).filter((x) => /^\d{4}-\d{2}\.json$/.test(x))) {
  const d = JSON.parse(readFileSync(join(F17_CACHE, `replay-${set}`, f), 'utf8'));
  for (const [id, days] of Object.entries(d.rows)) for (const [day, row] of Object.entries(days)) if (row.h) {
    let lo = 0, hi = 0; for (const a of row.h) { const s = solidShareOf(a[3]); lo += a[1] * s; hi += a[2] * s; }
    band.set(`${id}|${day}`, [lo, hi]);
  }
}

// --- marks (freeze-f17 `marks`) ---
function marks(rows, g) {
  const rho = rhoOf(rows);
  const ev = rows.filter((o) => o.event && o.hnw > 0);
  const ratios = ev.map((o) => g(o) / o.hnw), sf = ev.reduce((a, o) => a + g(o), 0), so = ev.reduce((a, o) => a + o.hnw, 0);
  const snowObs = rows.filter((o) => o.hn >= 1), fcSnow = rows.filter((o) => g(o) >= WET), hits = snowObs.filter((o) => g(o) >= WET).length;
  let sumFc = 0, sumObs = 0, ae = 0; for (const o of rows) { const v = g(o), w = wObs(o, rho); sumFc += v; sumObs += w; ae += Math.abs(v - w); }
  const south = ev.filter((o) => o.x.region === 'south'), ssf = south.reduce((a, o) => a + g(o), 0), sso = south.reduce((a, o) => a + o.hnw, 0);
  return {
    readings: rows.length, sites: new Set(rows.map((o) => o.id)).size, events: ev.length, rho: r3(rho),
    within: ev.length ? r3(ratios.filter((x) => x >= 1 / 1.5 && x <= 1.5).length / ev.length) : null, medianRatio: r3(q(ratios, 0.5)), eventBias: so > 0 ? r3(sf / so - 1) : null,
    mae: rows.length ? r3(ae / rows.length) : null, maeEvents: ev.length ? r3(ev.reduce((a, o) => a + Math.abs(g(o) - o.hnw), 0) / ev.length) : null,
    pod: snowObs.length ? r3(hits / snowObs.length) : null, far: fcSnow.length ? r3((fcSnow.length - hits) / fcSnow.length) : null,
    season: sumObs > 0 ? r3(sumFc / sumObs - 1) : null, southEvents: south.length, southBias: sso > 0 ? r3(ssf / sso - 1) : null,
  };
}
const SUB = { all: () => true, ge2000: (o) => o.s.elev >= 2000, north: (o) => o.x.region === 'north', inner: (o) => o.x.region === 'inner', south: (o) => o.x.region === 'south', heldBackSites: (o) => o.s.held, winter2526NotHeld: (o) => !o.s.held && o.winter === FZ.winters.test };
const gOf = (form, fit) => (o) => applyForm(form, fit, o);

// --- marks 1-7 ---
function judge(raw, cand, rawGe, candGe, permGain) {
  const m = {};
  m['1_within'] = { green: cand.within - raw.within >= 0.08, d: r3(cand.within - raw.within) };
  m['2_mae'] = { green: cand.mae / raw.mae - 1 <= -0.10, d: r3(cand.mae / raw.mae - 1) };
  m['3_far'] = { green: cand.far <= raw.far - 0.10 && cand.pod >= 0.90, d: r3(cand.far - raw.far), pod: cand.pod };
  m['4_season'] = { green: Math.abs(cand.season) <= 0.10, v: cand.season };
  m['5_south'] = cand.southEvents < 30 ? { green: false, thin: true, n: cand.southEvents } : { green: Math.abs(cand.southBias) <= 0.5 * Math.abs(raw.southBias), raw: raw.southBias, v: cand.southBias, n: cand.southEvents };
  const worse = [];
  if (candGe.within < rawGe.within) worse.push('within'); if (candGe.mae > rawGe.mae) worse.push('mae'); if (candGe.far > rawGe.far) worse.push('far');
  if (candGe.pod < 0.90) worse.push('pod'); if (Math.abs(candGe.season) > Math.max(Math.abs(rawGe.season), 0.10)) worse.push('season');
  m['6_ge2000'] = { green: worse.length === 0, worse };
  m['7_permutation'] = { green: permGain.within < 0.02 && permGain.mae > -0.03, ...permGain };
  const g15 = ['1_within', '2_mae', '3_far', '4_season', '5_south'].filter((k) => m[k].green);
  const all7 = Object.values(m).every((x) => x.green);
  const word = all7 ? 'switchable on day 0 (mark 8 pending)' : g15.length ? `partly better (${g15.join(', ')})` : 'not better';
  return { marks: m, green15: g15, greenCount16: Object.entries(m).filter(([k, x]) => k !== '7_permutation' && x.green).length, word };
}

// --- bootstrap over sites (2000 draws) of candidate minus raw ---
function bootstrap(rows, g0, g1, tag) {
  const by = new Map(); for (const o of rows) { if (!by.has(o.id)) by.set(o.id, []); by.get(o.id).push(o); }
  const ids = [...by.keys()], rnd = mulberry32(fnv1a32(tag)), acc = { within: [], mae: [], far: [], pod: [], season: [], southBias: [] };
  // per-site sums so a draw costs O(sites)
  const sums = (g) => new Map(ids.map((id) => {
    const t = { ev: 0, win: 0, ae: 0, n: 0, sObs: 0, hit: 0, fcS: 0, fc: 0, A: 0, B: 0, e1: 0, e2: 0, sf: 0, so: 0 };
    for (const o of by.get(id)) {
      const v = g(o); t.n++; t.fc += v;
      if (o.event && o.hnw > 0) { t.ev++; const r = v / o.hnw; if (r >= 1 / 1.5 && r <= 1.5) t.win++; if (o.x.region === 'south') { t.sf += v; t.so += o.hnw; } }
      if (o.hn >= 1) { t.sObs++; if (v >= WET) t.hit++; } if (v >= WET) t.fcS++;
      if (o.event && o.hnw > 0 && o.hn > 0) { t.e1 += o.hnw; t.e2 += o.hn; }
      if (o.hnw > 0) t.A += o.hnw; else t.B += o.hn;
    }
    return [id, t];
  }));
  const s0 = sums(g0), s1 = sums(g1);
  // MAE needs w_obs with the draw's rho; use the scored set's rho (fixed) for speed — the rho of a draw moves MAE only through HN-only days
  const rho = rhoOf(rows), mae = (g) => new Map(ids.map((id) => [id, by.get(id).reduce((a, o) => a + Math.abs(g(o) - wObs(o, rho)), 0)]));
  const a0 = mae(g0), a1 = mae(g1);
  const crit = (S, Ae, pick) => {
    const t = { ev: 0, win: 0, n: 0, sObs: 0, hit: 0, fcS: 0, fc: 0, A: 0, B: 0, e1: 0, e2: 0, sf: 0, so: 0, ae: 0 };
    for (const id of pick) { const x = S.get(id); for (const k in x) t[k] += x[k]; t.ae += Ae.get(id); }
    const rr = t.e2 > 0 ? (100 * t.e1) / t.e2 : rho;
    return { within: t.ev ? t.win / t.ev : null, mae: t.ae / t.n, far: t.fcS ? (t.fcS - t.hit) / t.fcS : null, pod: t.sObs ? t.hit / t.sObs : null, season: t.fc / (t.A + (rr * t.B) / 100) - 1, southBias: t.so > 0 ? t.sf / t.so - 1 : null };
  };
  for (let k = 0; k < 2000; k++) {   // freeze-f17 marks.bootstrap: 2000 draws
    const pick = []; for (let i = 0; i < ids.length; i++) pick.push(ids[(rnd() * ids.length) | 0]);
    const x = crit(s0, a0, pick), y = crit(s1, a1, pick);
    acc.within.push(y.within - x.within); acc.mae.push(y.mae / x.mae - 1); acc.far.push(y.far - x.far); acc.pod.push(y.pod - x.pod); acc.season.push(y.season - x.season);
    if (x.southBias != null && y.southBias != null) acc.southBias.push(y.southBias - x.southBias);
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v.length ? [r3(q(v, 0.05)), r3(q(v, 0.95))] : null]));
}

// --- conditional view ---
const BINS = [[WET, 2], [2, 5], [5, 10], [10, 20], [20, Infinity]];
function conditional(rows, g) {
  const rho = rhoOf(rows), out = [];
  for (const [lo, hi] of BINS) {
    const b = rows.filter((o) => g(o) >= lo && g(o) < hi);
    if (!b.length) { out.push({ bin: `${lo}-${hi}`, n: 0 }); continue; }
    const mf = b.reduce((a, o) => a + g(o), 0) / b.length, mo = b.reduce((a, o) => a + wObs(o, rho), 0) / b.length;
    out.push({ bin: `${lo}-${hi === Infinity ? '' : hi}`, n: b.length, meanFc: r3(mf), meanObs: r3(mo), ratio: r3(mo / mf), snowDay: r3(b.filter((o) => o.hn >= 1).length / b.length) });
  }
  const dry = rows.filter((o) => g(o) < WET);
  out.push({ bin: `dry <${WET}`, n: dry.length, snowDay: r3(dry.filter((o) => o.hn >= 1).length / dry.length) });
  return out;
}

// --- NS4 (step 3): reliability of raw Fusion 15 by forecast bin, band coverage, south side by sector and member ---
function ns4(rows) {
  const g = (o) => o.x.SW, rho = rhoOf(rows);
  const wet = rows.filter((o) => o.x.SW >= WET);
  const inBand = wet.filter((o) => { const b = band.get(`${o.id}|${o.day}`); const w = wObs(o, rho); return b && w >= b[0] && w <= b[1]; }).length;
  const ev = rows.filter((o) => o.event && o.hnw > 0), south = ev.filter((o) => o.x.region === 'south');
  const bias = (set, f) => { const ok = set.filter((o) => f(o) != null); const a = ok.reduce((s, o) => s + f(o), 0), b = ok.reduce((s, o) => s + o.hnw, 0); return { n: ok.length, bias: b > 0 ? r3(a / b - 1) : null }; };
  const bySector = Object.fromEntries(['N', 'E', 'S', 'W', 'none'].map((sec) => [sec, bias(south.filter((o) => (o.x.V > 0 ? o.x.sector : 'none') === sec), g)]));
  const byMember = Object.fromEntries(['d2', 'eu', 'ifs', 'aifs', 'ch1'].map((m) => [m, bias(south, (o) => o.mem[m]?.sw ?? null)]));
  return { readings: rows.length, conditional: conditional(rows, g), bandCoverage: { wetDays: wet.length, insideP10P90: r3(inBand / wet.length), note: 'band = sums of hourly p10/p90 x snow share (comonotone bound)' }, southBySector: bySector, southByMember: { f15: bias(south, g), ...byMember }, windowsWithoutWindDirection: r3(rows.filter((o) => o.x.V === 0).length / rows.length) };
}

// ====== run ======
const train = rowsAll.filter(isTrain), test = rowsAll.filter(isTest);
const out = { kind: 'f17/report', builtAt: new Date().toISOString(), freeze: hash, fitBuiltAt: FIT.builtAt, attribution: SLF_ATTRIBUTION, testReadings: test.length, testSites: new Set(test.map((o) => o.id)).size, ns4: {}, candidates: {}, lowo: {}, conditional: {} };
out.ns4.train = ns4(train);           // step 3: what informs the forms (computed after the fit was frozen; it changed nothing)
out.ns4.all = ns4(rowsAll);           // the full table for the report
const rawG = (o) => o.x.SW;
const sub = (rows) => Object.fromEntries(Object.entries(SUB).map(([k, f]) => [k, rows.filter(f)]));
const T = sub(test);
const rawM = Object.fromEntries(Object.entries(T).map(([k, r]) => [k, marks(r, rawG)]));
out.raw = rawM;
out.conditional.raw = conditional(test, rawG);
for (const form of FORMS) {
  if (form === 'C' && !FIT.main.C.scored) { out.candidates.C = { word: 'not scored (too few train rows with all five members)' }; continue; }
  const g = gOf(form, FIT.main), gp = gOf(form, FIT.perm);
  const M = Object.fromEntries(Object.entries(T).map(([k, r]) => [k, marks(r, g)]));
  const P = marks(test, gp);
  const permGain = { within: r3(P.within - rawM.all.within), mae: r3(P.mae / rawM.all.mae - 1) };
  const J = judge(rawM.all, M.all, rawM.ge2000, M.ge2000, permGain);
  out.candidates[form] = { ...J, subsets: M, permutation: P, bootstrap: { all: bootstrap(test, rawG, g, `f17|all|${form}`), ge2000: bootstrap(T.ge2000, rawG, g, `f17|ge2000|${form}`) } };
  out.conditional[form] = conditional(test, g);
  // leave one winter out: test = all in-mask sites of the left-out winter, fit of that fold
  out.lowo[form] = Object.fromEntries(FZ.winters.all.map((w) => {
    const rows = rowsAll.filter((o) => o.winter === w), fit = FIT.lowo[w];
    if (form === 'C' && !fit.C.scored) return [w, { scored: false }];
    const r = marks(rows, rawG), c = marks(rows, gOf(form, fit));
    return [w, { raw: { within: r.within, mae: r.mae, far: r.far, pod: r.pod, season: r.season, southBias: r.southBias }, cand: { within: c.within, mae: c.mae, far: c.far, pod: c.pod, season: c.season, southBias: c.southBias } }];
  }));
}
// the engine candidate (freeze `engine.candidate`): best of A and B
const rank = (c) => (c.word.startsWith('switchable') ? 2 : c.word.startsWith('partly') ? 1 : 0);
const [ea, eb] = [out.candidates.A, out.candidates.B];
const pick = rank(ea) !== rank(eb) ? (rank(ea) > rank(eb) ? 'A' : 'B') : ea.greenCount16 !== eb.greenCount16 ? (ea.greenCount16 > eb.greenCount16 ? 'A' : 'B') : (ea.subsets.all.mae <= eb.subsets.all.mae ? 'A' : 'B');
out.engineCandidate = rank(out.candidates[pick]) >= 1 ? pick : null;
writeFileSync(join(F17, 'report-f17.json'), `${JSON.stringify(out, null, 1)}\n`);

// --- tables-f17.md ---
const pc = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))} %`), sh = (x) => (x == null ? '–' : `${Math.round(x * 100)} %`), pt = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}`), nm = (x) => (x == null ? '–' : String(x).replace('.', ','));
const L = ['# F17 — test set (freeze-f17.json)', '', `freeze ${hash} · test ${out.testReadings} readings at ${out.testSites} sites · engine candidate ${out.engineCandidate ?? 'none'}`, ''];
L.push('## Verdicts', '', '| form | verdict | 1 within | 2 MAE | 3 FAR (POD) | 4 season | 5 south | 6 ≥ 2000 m | 7 permutation |', '|---|---|---|---|---|---|---|---|---|');
const gm = (x) => (x.green ? '🟢' : '🔴');
for (const f of FORMS) { const c = out.candidates[f]; if (!c.marks) { L.push(`| ${f} | ${c.word} | | | | | | | |`); continue; } const m = c.marks; L.push(`| ${f} | ${c.word} | ${gm(m['1_within'])} ${pt(m['1_within'].d)} | ${gm(m['2_mae'])} ${pc(m['2_mae'].d)} | ${gm(m['3_far'])} ${pt(m['3_far'].d)} (${sh(m['3_far'].pod)}) | ${gm(m['4_season'])} ${pc(m['4_season'].v)} | ${gm(m['5_south'])} ${m['5_south'].thin ? `thin n ${m['5_south'].n}` : `${pc(m['5_south'].raw)} → ${pc(m['5_south'].v)}`} | ${gm(m['6_ge2000'])} ${m['6_ge2000'].worse.join(', ') || 'none worse'} | ${gm(m['7_permutation'])} ${pt(m['7_permutation'].within)} · ${pc(m['7_permutation'].mae)} |`); }
L.push('', '## Marks by subset (water: within · median · event bias · n; MAE all readings / events mm; POD; FAR; season; south bias)', '');
for (const [k] of Object.entries(SUB)) {
  L.push(`### ${k}`, '', '| form | within · median · event bias · n | MAE all / events | POD | FAR | season | south bias (n) |', '|---|---|---|---|---|---|---|');
  const row = (n, m) => L.push(`| ${n} | ${sh(m.within)} · ${nm(m.medianRatio)} · ${pc(m.eventBias)} · ${m.events} | ${nm(m.mae)} / ${nm(m.maeEvents)} | ${sh(m.pod)} | ${sh(m.far)} | ${pc(m.season)} | ${pc(m.southBias)} (${m.southEvents}) |`);
  row('raw', rawM[k]); for (const f of FORMS) if (out.candidates[f].subsets) row(f, out.candidates[f].subsets[k]);
  L.push('');
}
L.push('## Bootstrap over sites, 90 % range of candidate − raw', '', '| form · set | within | MAE (rel.) | FAR | POD | season | south bias |', '|---|---|---|---|---|---|---|');
for (const f of FORMS) for (const s of ['all', 'ge2000']) { const b = out.candidates[f].bootstrap?.[s]; if (!b) continue; const r = (x, fn) => (x ? `${fn(x[0])} … ${fn(x[1])}` : '–'); L.push(`| ${f} · ${s} | ${r(b.within, pt)} | ${r(b.mae, pc)} | ${r(b.far, pt)} | ${r(b.pod, pt)} | ${r(b.season, pt)} | ${r(b.southBias, pt)} |`); }
L.push('', '## Leave one winter out (all in-mask sites of the left-out winter; within · MAE · FAR · POD · season · south bias)', '');
for (const f of FORMS) for (const w of FZ.winters.all) { const x = out.lowo[f]?.[w]; if (!x?.raw) continue; const s = (m) => `${sh(m.within)} · ${nm(m.mae)} · ${sh(m.far)} · ${sh(m.pod)} · ${pc(m.season)} · ${pc(m.southBias)}`; L.push(`- ${f} ${w}: raw ${s(x.raw)} → ${s(x.cand)}`); }
L.push('', '## Forecast-conditional view (test set): when we say X mm, what falls', '', '| bin mm | raw n · mean fc → obs · snow day | A | B | C |', '|---|---|---|---|---|');
for (let i = 0; i < BINS.length + 1; i++) { const c = (k) => { const x = out.conditional[k]?.[i]; return x ? (x.n ? `${x.n} · ${nm(x.meanFc ?? '')}${x.meanObs != null ? ` → ${nm(x.meanObs)}` : ''} · ${sh(x.snowDay)}` : '0') : '–'; }; L.push(`| ${out.conditional.raw[i].bin} | ${c('raw')} | ${c('A')} | ${c('B')} | ${c('C')} |`); }
L.push('', '## NS4 — raw Fusion 15 (train rows / all rows)', '');
for (const k of ['train', 'all']) { const n = out.ns4[k]; L.push(`### ${k} (${n.readings} readings)`, '', `band p10–p90 (comonotone sums) holds the measurement on ${sh(n.bandCoverage.insideP10P90)} of ${n.bandCoverage.wetDays} wet forecast days; windows without any wind direction ${sh(n.windowsWithoutWindDirection)}`, '', '| bin | n | mean fc → obs | ratio | snow day |', '|---|---|---|---|---|'); for (const b of n.conditional) L.push(`| ${b.bin} | ${b.n} | ${b.meanFc != null ? `${nm(b.meanFc)} → ${nm(b.meanObs)}` : ''} | ${nm(b.ratio)} | ${sh(b.snowDay)} |`); L.push('', `south events by wind sector: ${Object.entries(n.southBySector).map(([s, x]) => `${s} ${pc(x.bias)} (n ${x.n})`).join(', ')}`, `south events by member: ${Object.entries(n.southByMember).map(([s, x]) => `${s} ${pc(x.bias)} (n ${x.n})`).join(', ')}`, ''); }
L.push(`Source of the measurements: ${SLF_ATTRIBUTION.source}, ${SLF_ATTRIBUTION.link} (${SLF_ATTRIBUTION.licence}).`, '');
writeFileSync(join(F17, 'tables-f17.md'), L.join('\n'));
markStep('3', { ns4: 'report-f17.json ns4.train / ns4.all, tables-f17.md' });
markStep('5', { report: 'report-f17.json, tables-f17.md', verdicts: Object.fromEntries(FORMS.map((f) => [f, out.candidates[f].word])), engineCandidate: out.engineCandidate });
console.log(JSON.stringify({ verdicts: Object.fromEntries(FORMS.map((f) => [f, out.candidates[f].word])), engineCandidate: out.engineCandidate, raw: rawM.all, A: out.candidates.A.subsets?.all, B: out.candidates.B.subsets?.all, C: out.candidates.C.subsets?.all }, null, 1));
