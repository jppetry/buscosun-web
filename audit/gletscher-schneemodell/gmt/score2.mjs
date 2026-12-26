#!/usr/bin/env node
// GM-T2 score — applies freeze2.json (sha256 checked, LF) to pairs2.json. Verdicts come from this script only. Runs from the repo alone:
//   node audit/gletscher-schneemodell/gmt/score2.mjs audit/gletscher-schneemodell/gmt   → report2.json + table on stdout
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'audit/gletscher-schneemodell/gmt';
const lf = (p) => readFileSync(join(dir, p), 'utf8').replace(/\r\n/g, '\n');
const text = lf('freeze2.json'), sha = createHash('sha256').update(text).digest('hex');
if (sha !== lf('freeze2.sha256').trim().split(/\s+/)[0]) throw new Error(`freeze2.json changed: ${sha}`);
const FZ = JSON.parse(text), P = JSON.parse(lf('pairs2.json'));
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const sum = (a) => a.reduce((s, v) => s + v, 0);
const st = new Map(FZ.stations.list.map((s) => [s.id, s]));
const ev = new Set(FZ.classification.events), dry = new Set(FZ.classification.dry);
const K = FZ.criteria, MIN = K.a.minEvents, MINC = K.c.minEventsPerCountry, MINB = K.b.minStationDays;
const sgn = (x) => (Math.abs(x) < K.b.signTolerance ? 0 : Math.sign(x));
const inSubset = (p, sub) => (sub === 'all' ? true : sub === 'S1' ? p.at === 'inside' : sub === 'S2' ? !!st.get(p.s)?.inS2 : p.at === 'inside' && !!st.get(p.s)?.inS2);
function cell(def) {
  const pick = P.pairs.filter((p) => inSubset(p, def.subset) && (!def.own || p.own === true));
  const by = new Map(); for (const p of pick) { const k = `${p.B}|${p.s}`; (by.get(k) ?? by.set(k, []).get(k)).push(p); }
  const sw = [...by].map(([k, L]) => { const s = st.get(L[0].s); return { k, s: s.id, country: s.country, z: s.z, n: L.length, dv: median(L.map((x) => x.dv)), m: median(L.map((x) => (def.measure === 'C' ? x.c : x.fresh))), dm: median(L.map((x) => x.dm)) }; });
  const E = sw.filter((x) => ev.has(x.k) && x.m != null).map((x) => ({ ...x, ratio: x.m / x.dv })), D = sw.filter((x) => dry.has(x.k));
  for (const x of E) x.within = x.ratio >= K.a.within[0] && x.ratio <= K.a.within[1];
  const out = { cell: def.cell, subset: def.subset, measure: def.measure, own: !!def.own, pairs: pick.length, stationWindows: sw.length, stations: new Set(sw.map((x) => x.s)).size, events: E.length, eventStations: new Set(E.map((x) => x.s)).size };
  if (def.criteria.includes('a')) {
    const w = E.filter((x) => x.within).length;
    out.a = { events: E.length, within: w, share: E.length ? w / E.length : null, medianRatio: median(E.map((x) => x.ratio)), over: E.filter((x) => x.ratio > K.a.within[1]).length, under: E.filter((x) => x.ratio < K.a.within[0]).length,
      verdict: E.length < MIN ? 'too thin' : w / E.length >= K.a.minShare ? 'pass' : 'fail' };
  }
  if (def.criteria.includes('b')) {
    const same = D.filter((x) => sgn(x.dm) === sgn(x.dv)).length;
    out.b = { stationDays: D.length, same, share: D.length ? same / D.length : null, medianModel: median(D.map((x) => x.dm)), medianStation: median(D.map((x) => x.dv)), verdict: D.length < MINB ? 'too thin' : same / D.length >= K.b.minShare ? 'pass' : 'fail' };
  }
  if (def.criteria.includes('c')) {
    const byC = {}; for (const x of E) (byC[x.country] ??= []).push(x);
    const cc = Object.fromEntries(Object.entries(byC).sort().map(([c, L]) => [c, { events: L.length, within: L.filter((x) => x.within).length, sumModel: sum(L.map((x) => x.m)), sumStation: sum(L.map((x) => x.dv)), bias: sum(L.map((x) => x.m)) / sum(L.map((x) => x.dv)) - 1, medianRatio: median(L.map((x) => x.ratio)), enough: L.length >= MINC }]));
    const q = Object.values(cc).filter((x) => x.enough);
    out.c = { byCountry: cc, thin: Object.entries(cc).filter(([, x]) => !x.enough).map(([c]) => c), verdict: !q.length ? 'too thin' : q.some((x) => Math.abs(x.bias) > K.c.maxAbs) ? 'fail' : 'pass' };
  }
  return out;
}
const cells = FZ.cells.map(cell);
const report = { test: 'GM-T2', freeze2Sha256: sha, pairsBuiltAt: P.builtAt, scoredAt: new Date().toISOString(), cells };
writeFileSync(join(dir, 'report2.json'), JSON.stringify(report, null, 1) + '\n');
const f = (x, d = 2) => (x == null ? '–' : (Math.round(x * 10 ** d) / 10 ** d).toString());
const pc = (x) => (x == null ? '–' : `${Math.round(100 * x)} %`);
for (const c of cells) {
  const cb = c.c ? Object.entries(c.c.byCountry).map(([k, v]) => `${k} ${v.events} ev ${pc(v.bias)} med ${f(v.medianRatio)} within ${v.within}${v.enough ? '' : ' THIN'}`).join('; ') : '';
  console.log(`${c.cell} | pairs ${c.pairs} sw ${c.stationWindows} st ${c.stations} | ev ${c.events} (${c.eventStations} st) | a ${c.a ? `${c.a.within}/${c.a.events} ${pc(c.a.share)} med ${f(c.a.medianRatio)} over ${c.a.over} under ${c.a.under} → ${c.a.verdict}` : '–'} | b ${c.b ? `${c.b.same}/${c.b.stationDays} ${pc(c.b.share)} m ${f(c.b.medianModel)} s ${f(c.b.medianStation)} → ${c.b.verdict}` : '–'} | c ${c.c ? `${cb} → ${c.c.verdict}` : '–'}`);
}
