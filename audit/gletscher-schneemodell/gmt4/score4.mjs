#!/usr/bin/env node
// GM-T4 score — applies freeze4.json (sha256 checked, LF) to the two replays and the archived pairs / station slots. Verdicts come from this script only.
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs score4.mjs <gmt4Dir> <rp-A.json> <rp-B.json> <archiveDir> [<snowgridDir>]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const [dir, fa, fb, arch, sgDir] = process.argv.slice(2);
const text = readFileSync(join(dir, 'freeze4.json'), 'utf8');
const want = readFileSync(join(dir, 'freeze4.sha256'), 'utf8').split(' ')[0];
if (createHash('sha256').update(text).digest('hex') !== want) throw new Error('freeze4.json does not match its sha256');
const FZ = JSON.parse(text);
const { atElevation } = await import(pathToFileURL('C:/dev/buscosun-web/scripts/glacier/lib/snowpackcore.mjs').href);
const A = JSON.parse(readFileSync(fa, 'utf8')), B = JSON.parse(readFileSync(fb, 'utf8'));
const H = 3_600_000;
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const gz = (p) => JSON.parse(gunzipSync(readFileSync(p)).toString('utf8'));
const runs = FZ.units.pairRuns;
const pairDocs = new Map(runs.map((r) => [r, gz(join(arch, `pairs-${r}.json.gz`))]));
const slotMemo = new Map();
const slot = (h) => { if (!slotMemo.has(h)) { const p = join(arch, `stn-${h}.json.gz`); slotMemo.set(h, existsSync(p) ? (() => { const d = gz(p); return { ...d.stations, ...(d.ext?.stations ?? {}) }; })() : null); } return slotMemo.get(h); };
const slotHs = (s, ms) => { const e = slot(runOf(ms))?.[s]; if (!e || !Number.isFinite(e.v?.snow)) return null; const age = (ms - Date.parse(e.t)) / 60_000; return age <= 60 && age >= -15 ? e.v.snow : null; };
const countryOf = (g) => g.slice(3, 5).toUpperCase();
// units: station × run
const units = new Map();   // key s|run → { s, run, country, z, band, at, v, a, b, fa24, fb24, fa48, fb48 }
for (const run of runs) {
  const by = new Map();
  for (const p of pairDocs.get(run).pairs) {
    if (!A.z[p.g] || !Number.isFinite(p.v) || !A.hs[run]?.[p.g] || !B.hs[run]?.[p.g]) continue;
    const z = A.z[p.g], at = (V, k) => (V[k][run]?.[p.g] ? atElevation(z, V[k][run][p.g], p.z).v : NaN);
    const L = by.get(p.s) ?? by.set(p.s, { s: p.s, run, z: p.z, v: p.v, inside: p.at === 'inside', cc: [], a: [], b: [], fa24: [], fb24: [], fa48: [], fb48: [] }).get(p.s);
    L.cc.push(countryOf(p.g)); L.a.push(at(A, 'hs')); L.b.push(at(B, 'hs'));
    L.fa24.push(at(A, 'f24')); L.fb24.push(at(B, 'f24')); L.fa48.push(at(A, 'f48')); L.fb48.push(at(B, 'f48'));
  }
  for (const L of by.values()) {
    const cc = Object.entries(L.cc.reduce((m, c) => ((m[c] = (m[c] ?? 0) + 1), m), {})).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0];
    units.set(`${L.s}|${run}`, { s: L.s, run, country: cc, z: L.z, band: Math.floor(L.z / 500) * 500, inside: L.inside, v: L.v, a: median(L.a), b: median(L.b), fa24: median(L.fa24), fb24: median(L.fb24), fa48: median(L.fa48), fb48: median(L.fb48) });
  }
}
const U = [...units.values()];
// bootstrap over stations of ΔMAE(x − y) on error fields ex, ey
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function boot(L, ex, ey) {
  const st = [...new Set(L.map((u) => u.s))].sort(), by = new Map(st.map((s) => [s, L.filter((u) => u.s === s)]));
  const d = (set) => mean(set.map((u) => Math.abs(u[ex]))) - mean(set.map((u) => Math.abs(u[ey])));
  const r = rng(FZ.criterion.seed), D = [];
  for (let i = 0; i < FZ.criterion.draws; i++) { const set = []; for (let k = 0; k < st.length; k++) set.push(...by.get(st[Math.floor(r() * st.length)])); D.push(d(set)); }
  D.sort((x, y) => x - y);
  const lo = D[Math.floor(((1 - FZ.criterion.level) / 2) * D.length)], hi = D[Math.ceil(((1 + FZ.criterion.level) / 2) * D.length) - 1];
  return { delta: d(L), lo, hi, stations: st.length, units: L.length };
}
const verdictAB = (b) => (b.stations < FZ.criterion.minStations || b.units < FZ.criterion.minUnits ? 'too thin' : b.hi < 0 ? 'without factor closer' : b.lo > 0 ? 'with factor closer' : 'not distinguishable');
const verdictP = (b) => (b.stations < FZ.criterion.minStations || b.units < FZ.criterion.minUnits ? 'too thin' : b.hi < 0 ? 'beats persistence' : b.lo > 0 ? 'worse than persistence' : 'not distinguishable');
const stat = (L, e) => ({ mae: mean(L.map((u) => Math.abs(u[e]))), bias: mean(L.map((u) => u[e])) });
const groups = (L) => ({ all: L, AT: L.filter((u) => u.country === 'AT'), CH: L.filter((u) => u.country === 'CH') });
const report = { test: 'GM-T4', freeze4Sha256: want, scoredAt: new Date().toISOString(), units: U.length, stations: new Set(U.map((u) => u.s)).size, L: {}, D: {}, F: {}, descriptive: {} };
// L: level
for (const u of U) { u.eA = u.a - u.v; u.eB = u.b - u.v; }
for (const [k, L] of Object.entries(groups(U))) { const b = boot(L, 'eB', 'eA'); report.L[k] = { A: stat(L, 'eA'), B: stat(L, 'eB'), station: median(L.map((u) => u.v)), modelA: median(L.map((u) => u.a)), modelB: median(L.map((u) => u.b)), dBminusA: b, verdict: verdictAB(b) }; }
report.descriptive.Lband = Object.fromEntries([...new Set(U.map((u) => u.band))].sort().map((bd) => { const L = U.filter((u) => u.band === bd); return [bd, { units: L.length, stations: new Set(L.map((u) => u.s)).size, station: median(L.map((u) => u.v)), A: median(L.map((u) => u.a)), B: median(L.map((u) => u.b)), maeA: stat(L, 'eA').mae, maeB: stat(L, 'eB').mae }]; }));
report.descriptive.Linside = (() => { const L = U.filter((u) => u.inside); return { units: L.length, stations: new Set(L.map((u) => u.s)).size, A: stat(L, 'eA'), B: stat(L, 'eB'), station: median(L.map((u) => u.v)), modelA: median(L.map((u) => u.a)), modelB: median(L.map((u) => u.b)) }; })();
report.descriptive.Lbyrun = Object.fromEntries(runs.map((r) => { const L = U.filter((u) => u.run === r); return [r, { units: L.length, station: median(L.map((u) => u.v)), A: median(L.map((u) => u.a)), B: median(L.map((u) => u.b)), biasA: stat(L, 'eA').bias, biasB: stat(L, 'eB').bias }]; }));
// D: change since the station's first unit
const first = new Map(); for (const u of U.slice().sort((x, y) => (x.run < y.run ? -1 : 1))) if (!first.has(u.s)) first.set(u.s, u);
const UD = U.filter((u) => first.get(u.s).run !== u.run).map((u) => { const f = first.get(u.s); return { ...u, dv: u.v - f.v, dA: u.a - f.a, dB: u.b - f.b, eA: u.a - f.a - (u.v - f.v), eB: u.b - f.b - (u.v - f.v) }; });
for (const [k, L] of Object.entries(groups(UD))) { const b = boot(L, 'eB', 'eA'); report.D[k] = { A: stat(L, 'eA'), B: stat(L, 'eB'), station: median(L.map((u) => u.dv)), modelA: median(L.map((u) => u.dA)), modelB: median(L.map((u) => u.dB)), dBminusA: b, verdict: verdictAB(b) }; }
// F: forecast of the change
for (const lead of [24, 48]) {
  const UF = [];
  for (const u of U) {
    const t = runMs(u.run) + lead * H, r2 = runOf(t);
    let later = units.get(`${u.s}|${r2}`)?.v ?? null;
    if (later == null) later = slotHs(u.s, t);
    const fa = u[`fa${lead}`], fb = u[`fb${lead}`];
    if (later == null || !Number.isFinite(fa) || !Number.isFinite(fb)) continue;
    const dv = later - u.v;
    UF.push({ s: u.s, run: u.run, country: u.country, dv, tA: fa - u.a, tB: fb - u.b, eA: fa - u.a - dv, eB: fb - u.b - dv, eP: -dv });
  }
  report.F[lead] = {};
  for (const [k, L] of Object.entries(groups(UF))) {
    const ab = boot(L, 'eB', 'eA'), ap = boot(L, 'eA', 'eP'), bp = boot(L, 'eB', 'eP');
    report.F[lead][k] = { A: stat(L, 'eA'), B: stat(L, 'eB'), P: stat(L, 'eP'), station: mean(L.map((u) => u.dv)), modelA: mean(L.map((u) => u.tA)), modelB: mean(L.map((u) => u.tB)), dBminusA: ab, verdict: verdictAB(ab), AvsP: { ...ap, verdict: verdictP(ap) }, BvsP: { ...bp, verdict: verdictP(bp) } };
  }
  // sign table of the forecast change (descriptive): station rose ≥ 2 cm, fell, flat
  const cls = (x) => (x >= 2 ? 'up' : x <= -2 ? 'down' : 'flat');
  report.descriptive[`Fsigns${lead}`] = UF.reduce((m, u) => { const k = `station ${cls(u.dv)} / A ${cls(u.tA)} / B ${cls(u.tB)}`; m[k] = (m[k] ?? 0) + 1; return m; }, {});
}
// descriptive: SNOWGRID at the median elevation of Austrian glaciers
if (sgDir) {
  const out = {};
  for (const run of A.runs.filter((r) => r.endsWith('05'))) {
    const day = run.slice(0, 8), p = join(sgDir, `${day}.json`); if (!existsSync(p)) continue;
    const sg = JSON.parse(readFileSync(p, 'utf8')), cols = sg.cols, iH = cols.indexOf('hs');
    const rowsOf = sg.rows ?? sg.glaciers; const get = (id) => (Array.isArray(rowsOf) ? null : rowsOf[id]);
    const S = [], a = [], b = [];
    for (const id of A.ids.filter((x) => x.startsWith('gl_at_'))) { const r = get(id); if (!r || !Number.isFinite(r[iH])) continue; S.push(r[iH]); a.push(A.hs[run][id][1]); b.push(B.hs[run][id][1]); }
    if (S.length) out[day] = { glaciers: S.length, snowgrid: median(S), A: median(a), B: median(b), maeA: mean(a.map((x, i) => Math.abs(x - S[i]))), maeB: mean(b.map((x, i) => Math.abs(x - S[i]))) };
  }
  report.descriptive.snowgrid = out;
}
writeFileSync(join(dir, 'report4.json'), JSON.stringify(report, null, 1));
const f1 = (x) => (x == null ? '–' : x.toFixed(1)), bt = (b) => `${f1(b.delta)} [${f1(b.lo)}, ${f1(b.hi)}] st ${b.stations} u ${b.units}`;
console.log('units', report.units, 'stations', report.stations);
for (const [k, c] of Object.entries(report.L)) console.log(`L ${k}: station ${f1(c.station)} | A ${f1(c.modelA)} MAE ${f1(c.A.mae)} bias ${f1(c.A.bias)} | B ${f1(c.modelB)} MAE ${f1(c.B.mae)} bias ${f1(c.B.bias)} | B−A ${bt(c.dBminusA)} → ${c.verdict}`);
for (const [k, c] of Object.entries(report.D)) console.log(`D ${k}: station ${f1(c.station)} | A ${f1(c.modelA)} MAE ${f1(c.A.mae)} | B ${f1(c.modelB)} MAE ${f1(c.B.mae)} | B−A ${bt(c.dBminusA)} → ${c.verdict}`);
for (const lead of [24, 48]) for (const [k, c] of Object.entries(report.F[lead])) console.log(`F+${lead} ${k}: Δstation ${f1(c.station)} ΔA ${f1(c.modelA)} ΔB ${f1(c.modelB)} | MAE A ${f1(c.A.mae)} B ${f1(c.B.mae)} P ${f1(c.P.mae)} | B−A ${bt(c.dBminusA)} → ${c.verdict} | A vs P → ${c.AvsP.verdict} | B vs P → ${c.BvsP.verdict}`);
console.log('band', JSON.stringify(report.descriptive.Lband));
console.log('inside', JSON.stringify(report.descriptive.Linside));
console.log('snowgrid', JSON.stringify(report.descriptive.snowgrid));
console.log('signs24', JSON.stringify(report.descriptive.Fsigns24));
