#!/usr/bin/env node
/**
 * NS3 — distribution correction of the new-snow water equivalent of buscosun Fusion 15 (day 0, day 3), TEST ONLY: nothing is built into an
 * engine or product. Fits the four fixed forms of freeze3.json on the train set, applies them to the held-back test set, scores with the marks
 * of NS and writes the verdict line per form by the frozen rule. The test set is not read before every form is fitted (the code fits first,
 * then filters the test rows; `fitted` is frozen before the first test row is touched).
 *
 *   node audit/neuschnee-slf/ns3-correct.mjs        → report3.json, tables3.md (checks the hashes of freeze.json, freeze3.json and itself)
 *
 * Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CACHE, HERE, DAY, SLF_ATTRIBUTION, args, loadFreeze, q, r1, r2, r3, readStudyPlots, sha256, winterOf } from './ns-lib.mjs';

// --- the frozen rules ---
// `--smoke --freeze3=<draft> --out=<dir>`: a code check BEFORE the freeze — fits on the train set and scores IN-SAMPLE on the same train rows;
// no test row is read, nothing is written to audit/, no hash is checked. Its numbers are never reported.
const SMOKE = !!args.smoke;
const { hash: freezeHash } = loadFreeze();
const f3text = readFileSync(SMOKE ? args.freeze3 : join(HERE, 'freeze3.json'), 'utf8').replace(/\r\n/g, '\n');
const freeze3Hash = sha256(Buffer.from(f3text, 'utf8'));
const F3 = JSON.parse(f3text);
if (!SMOKE) {
  const want3 = readFileSync(join(HERE, 'freeze3.sha256'), 'utf8').trim().split(/\s+/)[0];
  if (freeze3Hash !== want3) throw new Error(`freeze3.json hash ${freeze3Hash} != ${want3}`);
  const selfHash = sha256(Buffer.from(readFileSync(fileURLToPath(import.meta.url), 'utf8').replace(/\r\n/g, '\n'), 'utf8'));
  if (selfHash !== F3.code.ns3Correct) throw new Error(`ns3-correct.mjs hash ${selfHash} != freeze3 code.ns3Correct ${F3.code.ns3Correct}`);
  if (F3.basedOn.freeze !== freezeHash) throw new Error('freeze3 names another NS freeze');
}
const OUTDIR = SMOKE ? args.out : HERE;

const RHO = 96, WET_FC = (1 * RHO) / 100;   // forecast snow day = depth >= 1 cm = water >= 0.96 mm (NS)
const heldBack = (id) => BigInt(`0x${sha256(Buffer.from(`ns-slf:${id}`))}`) % 5n === 0n;
function fnv1a32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// --- data: the replays of NS (19 near sites) and NS2 (83 far sites), the readings by the rule of NS ---
const inv = JSON.parse(readFileSync(join(HERE, 'inventory.json'), 'utf8'));
const meta = new Map(inv.sites.map((s) => [s.id, s]));
const fc = new Map(), siteSet = new Map();
for (const [k, dir] of [['near', join(CACHE, 'replay')], ['far', join(CACHE, 'replay2')]]) {
  for (const f of readdirSync(dir).filter((x) => /^\d{4}-\d{2}\.json$/.test(x)).sort()) {
    const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    if (d.freeze !== freezeHash) throw new Error(`${k}/${f}: replay was built with another freeze`);
    for (const s of d.sites) if (s.net === 'manual') siteSet.set(s.id, k);
    for (const [id, days] of Object.entries(d.rows)) { if (!fc.has(id)) fc.set(id, new Map()); for (const [day, row] of Object.entries(days)) fc.get(id).set(day, row); }
  }
}
const regionOf = (alpine) => (alpine === 'south-alpine' ? 'south' : alpine === 'inner-alpine' ? 'inner' : 'north');   // foreland joins north (freeze3)
const sites = [...siteSet.keys()].map((id) => { const m = meta.get(id); return { id, name: m.name, elev: m.elev, set: siteSet.get(id), held: heldBack(id), region: regionOf(m.map.alpine), alpine: m.map.alpine }; });
const sp = readStudyPlots(join(CACHE, 'raw', 'study-plot-all-stations.csv'), '2023-10-25');
const prevDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
const LEADS = { day0: 'f15d0', day3: 'f15d3' };
const rowsOf = {};   // lead → readings with a forecast of that lead
for (const [lead, col] of Object.entries(LEADS)) {
  rowsOf[lead] = [];
  for (const s of sites) {
    const rows = sp.get(s.id) ?? [], by = new Map(rows.map((r) => [r.day, r]));
    for (const r of rows) {
      const w = winterOf(r.day); if (!w || !F3.winters.all.includes(w) || r.HN == null) continue;
      const p = by.get(prevDay(r.day)); if (!p || p.HN == null) continue;
      const x = fc.get(s.id)?.get(r.day)?.[col]; if (!x || x.swT == null) continue;
      rowsOf[lead].push({ s, day: r.day, winter: w, hn: r.HN, hnw: r.HNW, event: r.HN >= 5 || r.HNW >= 5, snow: r.HN >= 1, dry: r.HN === 0 && !(r.HNW > 0), dryStrict: r.HN === 0 && r.HNW === 0, sw: x.swT });
    }
  }
}
const isTrain = (o) => !o.s.held && F3.winters.train.includes(o.winter);
const isTest = SMOKE ? isTrain : (o) => o.s.held || o.winter === F3.winters.testAllSites;

// --- the forms (freeze3 `forms`) ---
const rhoOf = (rows) => { const ev = rows.filter((o) => o.event && o.hnw > 0 && o.hn > 0); const a = ev.reduce((x, o) => x + o.hnw, 0), b = ev.reduce((x, o) => x + o.hn, 0); return b > 0 ? (100 * a) / b : null; };
const wObs = (o, rho) => (o.hnw > 0 ? o.hnw : (o.hn * rho) / 100);
const KNOTS = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);
function qmFit(fcWet, obsWet) {
  const xf = KNOTS.map((p) => q(fcWet, p)), xo = KNOTS.map((p) => q(obsWet, p));
  const pts = []; for (let i = 0; i < xf.length; i++) { const last = pts.at(-1); if (last && Math.abs(last.f - xf[i]) < 1e-9) { last.os.push(xo[i]); } else pts.push({ f: xf[i], os: [xo[i]] }); }
  return { f: pts.map((p) => r3(p.f)), o: pts.map((p) => r3(p.os.reduce((a, b) => a + b, 0) / p.os.length)), nFc: fcWet.length, nObs: obsWet.length };
}
function qmApply(map, x) {
  const { f, o } = map, n = f.length;
  if (x <= f[0]) return f[0] > 0 ? (x * o[0]) / f[0] : o[0];
  if (x >= f[n - 1]) return (x * o[n - 1]) / f[n - 1];
  let i = 1; while (f[i] < x) i++;
  return o[i - 1] + ((o[i] - o[i - 1]) * (x - f[i - 1])) / (f[i] - f[i - 1]);
}
function fitLead(train) {
  const rho = rhoOf(train);
  const fObs = train.filter((o) => o.snow).length / train.length;
  const t = q(train.map((o) => o.sw), 1 - fObs);
  const obsWet = (rows) => rows.filter((o) => o.snow).map((o) => wObs(o, rho));
  const mapB = qmFit(train.filter((o) => o.sw >= WET_FC).map((o) => o.sw), obsWet(train));
  const byRegion = {};
  for (const reg of ['north', 'inner', 'south']) {
    const rt = train.filter((o) => o.s.region === reg), fw = rt.filter((o) => o.sw >= WET_FC).map((o) => o.sw), ow = obsWet(rt);
    byRegion[reg] = fw.length >= F3.forms.c.minWetDays && ow.length >= F3.forms.c.minWetDays ? { own: true, ...qmFit(fw, ow) } : { own: false, nFc: fw.length, nObs: ow.length, uses: 'map of (b)' };
  }
  const tD = Math.max(t, WET_FC);
  const mapD = qmFit(train.filter((o) => o.sw >= tD).map((o) => o.sw), obsWet(train));
  return { trainReadings: train.length, trainSites: new Set(train.map((o) => o.s.id)).size, rhoTrain: r1(rho), fObsSnowDays: r3(fObs), fFcSnowDays: r3(train.filter((o) => o.sw >= WET_FC).length / train.length), t: r3(t), b: mapB, c: byRegion, d: { t: r3(t), wetFrom: r3(tD), ...mapD } };
}
const FORMS = {
  raw: () => (o) => o.sw,
  a: (P) => (o) => (o.sw < P.t ? 0 : o.sw),
  b: (P) => (o) => (o.sw >= WET_FC ? qmApply(P.b, o.sw) : o.sw),
  c: (P) => (o) => { const m = P.c[o.s.region]; return o.sw >= WET_FC ? qmApply(m.own ? m : P.b, o.sw) : o.sw; },
  d: (P) => (o) => (o.sw < P.t ? 0 : o.sw >= P.d.wetFrom ? qmApply(P.d, o.sw) : o.sw),
};

// --- 1. fit on train only, then freeze the parameters in memory ---
const fitted = Object.freeze(Object.fromEntries(Object.keys(LEADS).map((lead) => [lead, fitLead(rowsOf[lead].filter(isTrain))])));
const fitBytes = Buffer.byteLength(JSON.stringify(fitted));

// --- 2. marks of NS on the test set ---
function marks(rows, g) {
  const set = (truthOf, fcOf) => {
    const ev = rows.filter((o) => o.event && truthOf(o) > 0);
    if (!ev.length) return { n: 0 };
    const ratios = ev.map((o) => fcOf(o) / truthOf(o)), sf = ev.reduce((a, o) => a + fcOf(o), 0), so = ev.reduce((a, o) => a + truthOf(o), 0);
    return { n: ev.length, sites: new Set(ev.map((o) => o.s.id)).size, within: r3(ratios.filter((x) => x >= 1 / 1.5 && x <= 1.5).length / ev.length), medianRatio: r3(q(ratios, 0.5)), bias: r3(sf / so - 1), mae: r2(ev.reduce((a, o) => a + Math.abs(fcOf(o) - truthOf(o)), 0) / ev.length), thin: ev.length < 30 };
  };
  const depth = (o) => (g(o) * 100) / RHO;
  const snowObs = rows.filter((o) => o.snow), snowFc = rows.filter((o) => depth(o) >= 1), hits = snowObs.filter((o) => depth(o) >= 1).length;
  const dry = rows.filter((o) => o.dry), dryS = rows.filter((o) => o.dryStrict);
  const rho = rhoOf(rows), sumFc = rows.reduce((a, o) => a + g(o), 0), sumObs = rho ? rows.reduce((a, o) => a + wObs(o, rho), 0) : null;
  const sumDepthFc = rows.reduce((a, o) => a + depth(o), 0), sumHn = rows.reduce((a, o) => a + o.hn, 0);
  return {
    readings: rows.length, sites: new Set(rows.map((o) => o.s.id)).size, hnw: set((o) => o.hnw, g), hn: set((o) => o.hn, depth),
    pod: snowObs.length ? r3(hits / snowObs.length) : null, far: snowFc.length ? r3((snowFc.length - hits) / snowFc.length) : null, snowDays: snowObs.length, snowDaysForecast: snowFc.length,
    dryAlarm: dry.length ? r3(dry.filter((o) => g(o) >= 1).length / dry.length) : null, dryAlarmStrict: dryS.length ? r3(dryS.filter((o) => g(o) >= 1).length / dryS.length) : null,
    seasonWater: sumObs ? r3(sumFc / sumObs - 1) : null, rhoMeasured: r1(rho), seasonDepth96: sumHn > 0 ? r3(sumDepthFc / sumHn - 1) : null,
  };
}
const crit = (m) => ({ bias: m.hnw.bias ?? null, far: m.far, season: m.seasonWater });
function verdict(raw, cor) {
  const R = crit(raw), C = crit(cor), V = F3.verdict;
  if ([R.bias, R.far, R.season, C.bias, C.far, C.season].some((x) => x == null)) return 'not scored';
  const clearly = Math.abs(C.bias) <= Math.abs(R.bias) * V.clearly.biasFactor && C.far <= R.far - V.clearly.farPoints && Math.abs(C.season) <= V.clearly.seasonWithin;
  if (clearly) return 'clearly better';
  const better = [Math.abs(C.bias) < Math.abs(R.bias), C.far < R.far, Math.abs(C.season) < Math.abs(R.season)].filter(Boolean).length;
  const worse = Math.abs(C.bias) - Math.abs(R.bias) > V.slightly.maxWorse || C.far - R.far > V.slightly.maxWorse || Math.abs(C.season) - Math.abs(R.season) > V.slightly.maxWorse;
  return better >= V.slightly.minImproved && !worse ? 'slightly better' : 'not better';
}
/** Per-site sums of the three criterion marks (the same definitions as `marks`), so a resample costs O(sites). */
function siteSums(rows, g) {
  const by = new Map();
  for (const o of rows) {
    if (!by.has(o.s.id)) by.set(o.s.id, { bf: 0, bo: 0, sFc: 0, hit: 0, e1: 0, e2: 0, A: 0, B: 0, fc: 0 });
    const x = by.get(o.s.id), v = g(o), fcSnow = (v * 100) / RHO >= 1;
    if (o.event && o.hnw > 0) { x.bf += v; x.bo += o.hnw; }
    if (fcSnow) { x.sFc++; if (o.snow) x.hit++; }
    if (o.event && o.hnw > 0 && o.hn > 0) { x.e1 += o.hnw; x.e2 += o.hn; }
    if (o.hnw > 0) x.A += o.hnw; else x.B += o.hn;
    x.fc += v;
  }
  return by;
}
const critOfSums = (list) => {
  const t = list.reduce((a, x) => { for (const k in x) a[k] = (a[k] ?? 0) + x[k]; return a; }, {});
  const rho = t.e2 > 0 ? (100 * t.e1) / t.e2 : null;
  return { bias: t.bo > 0 ? t.bf / t.bo - 1 : null, far: t.sFc > 0 ? (t.sFc - t.hit) / t.sFc : null, season: rho ? t.fc / (t.A + (rho * t.B) / 100) - 1 : null };
};
function gainRange(rows, g0, g1, tag) {   // 5..95 % of (corrected − raw) per criterion mark, sites resampled with all their test readings
  const s0 = siteSums(rows, g0), s1 = siteSums(rows, g1), ids = [...s0.keys()];
  const rnd = mulberry32(fnv1a32(tag)), acc = { bias: [], absBias: [], far: [], season: [], absSeason: [] };
  for (let k = 0; k < F3.bootstrap.reps; k++) {
    const pick = []; for (let i = 0; i < ids.length; i++) pick.push(ids[(rnd() * ids.length) | 0]);
    const a = critOfSums(pick.map((id) => s0.get(id))), b = critOfSums(pick.map((id) => s1.get(id)));
    if ([a.bias, b.bias, a.far, b.far, a.season, b.season].some((x) => x == null)) continue;
    acc.bias.push(b.bias - a.bias); acc.absBias.push(Math.abs(b.bias) - Math.abs(a.bias)); acc.far.push(b.far - a.far); acc.season.push(b.season - a.season); acc.absSeason.push(Math.abs(b.season) - Math.abs(a.season));
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v.length ? [r3(q(v, 0.05)), r3(q(v, 0.95))] : null]));
}
const SUBSETS = { all: () => true, ge2000: (o) => o.s.elev >= 2000, north: (o) => o.s.region === 'north', inner: (o) => o.s.region === 'inner', south: (o) => o.s.region === 'south', heldBackSites: (o) => o.s.held, winter2526NotHeld: (o) => !o.s.held && o.winter === F3.winters.testAllSites };
const out = { kind: 'ns3/report', builtAt: new Date().toISOString(), freeze: freezeHash, freeze3: freeze3Hash, attribution: SLF_ATTRIBUTION, fitted, fitBytes, leads: {} };
for (const lead of Object.keys(LEADS)) {
  const test = rowsOf[lead].filter(isTest), P = fitted[lead], L = (out.leads[lead] = { thin: lead === 'day3', testReadings: test.length, testSites: new Set(test.map((o) => o.s.id)).size, subsets: {}, verdict: {} });
  for (const [sub, pred] of Object.entries(SUBSETS)) {
    const rows = test.filter(pred), raw = marks(rows, FORMS.raw(P));
    L.subsets[sub] = { raw, forms: {} };
    for (const k of ['a', 'b', 'c', 'd']) { const g = FORMS[k](P), m = marks(rows, g); L.subsets[sub].forms[k] = { marks: m, verdict: verdict(raw, m), ...(sub === 'all' || sub === 'ge2000' ? { gain: gainRange(rows, FORMS.raw(P), g, `${lead}|${sub}|${k}`) } : {}) }; }
  }
  for (const k of ['a', 'b', 'c', 'd']) L.verdict[k] = L.subsets.all.forms[k].verdict;
}
writeFileSync(join(OUTDIR, 'report3.json'), `${JSON.stringify(out, null, 1)}\n`);

// --- tables3.md ---
const pc = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))} %`), sh = (x) => (x == null ? '–' : `${Math.round(x * 100)} %`), pt = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}`), num = (x) => (x == null ? '–' : String(x).replace('.', ','));
const cell = (s) => (s.n ? `${sh(s.within)} · ${num(s.medianRatio)} · ${pc(s.bias)} · n ${s.n}${s.thin ? ' ⚠' : ''}` : '–');
const T = ['# NS3 — distribution correction, test set (freeze3.json)\n', `freeze3 ${freeze3Hash} · NS freeze ${freezeHash} · table bytes of all fitted parameters ${fitBytes}\n`];
const NAMES = { raw: 'Fusion 15 uncorrected', a: '(a) trace threshold', b: '(b) quantile map, one for all', c: '(c) quantile map per region', d: '(d) threshold + quantile map' };
for (const [lead, L] of Object.entries(out.leads)) {
  T.push(`## ${lead}${L.thin ? ' — THIN (19 sites only, train = one winter)' : ''}: ${L.testReadings} test readings at ${L.testSites} sites\n`);
  T.push(`fit: ${JSON.stringify({ t: fitted[lead].t, rhoTrain: fitted[lead].rhoTrain, fObsSnowDays: fitted[lead].fObsSnowDays, fFcSnowDays: fitted[lead].fFcSnowDays, ownRegionMaps: Object.entries(fitted[lead].c).filter(([, v]) => v.own).map(([k]) => k), trainReadings: fitted[lead].trainReadings })}\n`);
  for (const [sub, x] of Object.entries(L.subsets)) {
    T.push(`### ${sub}\n`, '| form | water (HNW): within · median · event bias · n | depth (HN) | POD | FAR | dry days ≥ 1 mm | season water (ρ meas.) | season depth (96) | verdict | gain 5–95 %: Δbias · ΔFAR · Δseason |', '|---|---|---|---|---|---|---|---|---|---|');
    const line = (k, m, v, gn) => T.push(`| ${NAMES[k]} | ${cell(m.hnw)} | ${cell(m.hn)} | ${sh(m.pod)} | ${sh(m.far)} | ${sh(m.dryAlarm)} | ${pc(m.seasonWater)} | ${pc(m.seasonDepth96)} | ${v ?? ''} | ${gn ? `${pt(gn.bias?.[0])}…${pt(gn.bias?.[1])} · ${pt(gn.far?.[0])}…${pt(gn.far?.[1])} · ${pt(gn.season?.[0])}…${pt(gn.season?.[1])}` : ''} |`);
    line('raw', x.raw);
    for (const [k, f] of Object.entries(x.forms)) line(k, f.marks, f.verdict, f.gain);
    T.push('');
  }
}
T.push(`Source of the measurements: ${SLF_ATTRIBUTION.source}, ${SLF_ATTRIBUTION.link} (${SLF_ATTRIBUTION.licence}).`, '');
writeFileSync(join(OUTDIR, 'tables3.md'), T.join('\n'));
console.log(JSON.stringify({ freeze3: freeze3Hash, fitBytes, verdicts: Object.fromEntries(Object.entries(out.leads).map(([l, L]) => [l, L.verdict])), all0: Object.fromEntries(['raw', 'a', 'b', 'c', 'd'].map((k) => { const m = k === 'raw' ? out.leads.day0.subsets.all.raw : out.leads.day0.subsets.all.forms[k].marks; return [k, crit(m)]; })) }, null, 1));
