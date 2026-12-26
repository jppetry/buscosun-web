#!/usr/bin/env node
// GM-T5 score — applies freeze5.json (sha256 checked, LF). Verdicts come from this script only.
//   node score5.mjs <gmt5Dir> <wxDir> <archiveDir> <mapFile>
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [dir, wxDir, arch, mapFile] = process.argv.slice(2);
const text = readFileSync(join(dir, 'freeze5.json'), 'utf8');
const want = readFileSync(join(dir, 'freeze5.sha256'), 'utf8').split(' ')[0];
if (createHash('sha256').update(text).digest('hex') !== want) throw new Error('freeze5.json does not match its sha256');
const FZ = JSON.parse(text);
const mapRaw = readFileSync(mapFile);
if (createHash('sha1').update(`blob ${mapRaw.length}\0`).update(mapRaw).digest('hex') !== FZ.sources.map.blob) throw new Error('map blob differs from the freeze');
const MAP = JSON.parse(mapRaw.toString('utf8'));
const H = 3_600_000;
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const regimeOf = (r) => (r <= '2026112905' ? 'f14-unchecked' : r <= '2026113011' ? 'f15-checked-noobs' : 'f15-checked-obs');
// assignment
const gmap = { ...MAP.glaciers }; for (const [k, v] of Object.entries(MAP.ext?.glaciers ?? {})) gmap[k] = { ...(gmap[k] ?? {}), ...v };
const smeta = { ...MAP.stations, ...(MAP.ext?.stations ?? {}) };
// slots
const slotMemo = new Map();
const slot = (h) => { if (!slotMemo.has(h)) { const p = join(arch, `stn-${h}.json.gz`); slotMemo.set(h, existsSync(p) ? (() => { const d = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8')); return { ...d.stations, ...(d.ext?.stations ?? {}) }; })() : null); } return slotMemo.get(h); };
const meas = (s, k, ms) => { const e = slot(runOf(ms))?.[s]; if (!e || !Number.isFinite(e.v?.[k])) return null; const age = (ms - Date.parse(e.t)) / 60_000; return age <= 60 && age >= -15 ? e.v[k] : null; };
// weather runs
const runs = FZ.sources.runs;
const loadRun = (run) => {
  const rows = new Map(), daily = JSON.parse(readFileSync(join(wxDir, `${run}.json`), 'utf8'));
  const zMed = new Map(daily.glaciers.map((g) => [g.id, g.z?.[1]]));
  for (const f of readdirSync(join(wxDir, run)).filter((x) => /^(at|ch|de)(-[a-z-]+)?\.json$/.test(x))) {
    const ch = JSON.parse(readFileSync(join(wxDir, run, f), 'utf8')), region = f.replace(/\.json$/, '');
    for (const [id, w] of Object.entries(ch.glaciers)) rows.set(id, { ...w, region, zMed: zMed.get(id) });
  }
  return rows;
};
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function bootDelta(L, ex, ey, C) {
  const st = [...new Set(L.map((u) => u.s))].sort(), by = new Map(st.map((s) => [s, L.filter((u) => u.s === s)]));
  const d = (set) => mean(set.map((u) => Math.abs(u[ex]))) - mean(set.map((u) => Math.abs(u[ey])));
  const r = rng(C.seed), D = [];
  for (let i = 0; i < C.draws; i++) { const set = []; for (let k = 0; k < st.length; k++) set.push(...by.get(st[Math.floor(r() * st.length)])); D.push(d(set)); }
  D.sort((x, y) => x - y);
  const lo = D[Math.floor(((1 - C.level) / 2) * D.length)], hi = D[Math.ceil(((1 + C.level) / 2) * D.length) - 1];
  const thin = st.length < C.minStations || L.length < C.minUnits;
  return { delta: d(L), lo, hi, stations: st.length, units: L.length, verdict: thin ? 'too thin' : hi < 0 ? 'beats persistence' : lo > 0 ? 'worse than persistence' : 'not distinguishable' };
}
const countryOfStation = (s) => { const n = s.split(':')[0]; return n === 'tirol' ? 'AT' : n === 'bz' ? 'IT' : n === 'imis' ? 'CH' : n.toUpperCase(); };
const dzBand = (dz) => (dz < -300 ? '< −300' : dz < -100 ? '−300…−100' : dz <= 100 ? '−100…+100' : '> +100');
// ---- W: wind and gust
const QW = { wind: { mk: 'w', sk: 'ff', strong: 50 }, gust: { mk: 'g', sk: 'fx', strong: 80 } };
const U = { wind: [], gust: [] };
const runRows = new Map();
for (const run of runs) {
  const rows = loadRun(run); runRows.set(run, rows); const t0 = runMs(run);
  for (const [q, Q] of Object.entries(QW)) {
    const by = new Map();
    for (const [id, a] of Object.entries(gmap)) {
      const st = a[q]?.[0], w = rows.get(id); if (!st || !w?.[Q.mk]) continue;
      (by.get(st) ?? by.set(st, []).get(st)).push(w);
    }
    for (const [s, ws] of by) {
      const p0 = meas(s, Q.sk, t0); if (p0 == null) continue;
      const zs = smeta[s]?.elev, dz = Number.isFinite(zs) ? zs - median(ws.map((w) => w.zMed)) : null;
      for (const lead of FZ.W.leads) {
        const v = meas(s, Q.sk, t0 + lead * H); if (v == null) continue;
        const f = median(ws.map((w) => w[Q.mk][lead])); if (!Number.isFinite(f)) continue;
        const obs = v * 3.6, pers = p0 * 3.6;
        U[q].push({ s, run, regime: regimeOf(run), lead, net: s.split(':')[0], country: countryOfStation(s), dzb: dz == null ? 'unknown' : dzBand(dz), f, v: obs, e: f - obs, eP: pers - obs });
      }
    }
  }
}
const C = FZ.W.criterion;
const stat = (L) => ({ units: L.length, stations: new Set(L.map((u) => u.s)).size, mae: mean(L.map((u) => Math.abs(u.e))), bias: mean(L.map((u) => u.e)), persMae: mean(L.map((u) => Math.abs(u.eP))), obsMean: mean(L.map((u) => u.v)), fcMean: mean(L.map((u) => u.f)) });
const report = { test: 'GM-T5', freeze5Sha256: want, scoredAt: new Date().toISOString(), W: {}, S: null, descriptive: {} };
for (const q of Object.keys(QW)) {
  const R = (report.W[q] = { judged: {}, all: {}, byNet: {}, byCountry: {}, byDz: {}, byLeadBin: {}, strong: {} });
  for (const reg of ['f14-unchecked', 'f15-checked-noobs', 'f15-checked-obs']) for (const lead of FZ.W.leads) {
    const L = U[q].filter((u) => u.regime === reg && u.lead === lead); if (L.length) R.all[`${reg}|${lead}`] = stat(L);
  }
  const J = U[q].filter((u) => u.regime === 'f15-checked-obs');
  for (const lead of FZ.W.judgedLeads) {
    const L = J.filter((u) => u.lead === lead);
    R.judged[lead] = { ...stat(L), vsPersistence: bootDelta(L, 'e', 'eP', C), byCountry: Object.fromEntries(['AT', 'CH', 'IT'].map((c) => { const Lc = L.filter((u) => u.country === c); return [c, Lc.length ? { ...stat(Lc), vsPersistence: bootDelta(Lc, 'e', 'eP', C) } : null]; })) };
  }
  const L0 = J.filter((u) => u.lead === 0 && ['tirol', 'bz', 'imis'].includes(u.net));
  R.judged[0] = { ...stat(L0), vsPersistence: null, note: 'lead 0: no persistence (it is the measurement itself); MAE reported for the networks outside obs/v1' };
  for (const k of ['net', 'country', 'dzb']) { const key = { net: 'byNet', country: 'byCountry', dzb: 'byDz' }[k]; for (const g of [...new Set(J.map((u) => u[k]))].sort()) R[key][g] = stat(J.filter((u) => u[k] === g && u.lead > 0)); }
  for (const lead of FZ.W.leads) R.byLeadBin[lead] = stat(J.filter((u) => u.lead === lead));
  const th = QW[q].strong, Lp = J.filter((u) => u.lead > 0);
  R.strong = { threshold: th, hits: Lp.filter((u) => u.v >= th && u.f >= th).length, misses: Lp.filter((u) => u.v >= th && u.f < th).length, falseAlarms: Lp.filter((u) => u.v < th && u.f >= th).length, quiet: Lp.filter((u) => u.v < th && u.f < th).length };
}
// ---- S: snowfall line (thickness first)
{
  const SC = FZ.S.criterion, wins = []; let from = runs[0];
  for (const A of runs) { if (A < from) continue; const B = runOf(runMs(A) + 24 * H); if (runs.includes(B)) { wins.push({ A, B }); from = B; } }
  const units = [];
  for (const { A } of wins) {
    const rows = runRows.get(A), t0 = runMs(A);
    const byRegion = new Map();
    for (const [id, a] of Object.entries(gmap)) {
      const s = a.snow?.[0], w = rows.get(id); if (!s || !w?.p) continue;
      const s0 = meas(s, 'snow', t0), s1 = meas(s, 'snow', t0 + 24 * H); if (s0 == null || s1 == null) continue;
      const wet = [], wetSl = []; for (let h = 0; h < 24; h++) if (w.p[h] >= 0.1) { const k = w.slk?.[h], o = w.slo?.[h]; wet.push(['1', '2', '4'].includes(k) && Number.isFinite(o) ? o : w.sl?.[h]); wetSl.push(w.sl?.[h]); }
      (byRegion.get(w.region) ?? byRegion.set(w.region, []).get(w.region)).push({ s, id, dv: s1 - s0, line: median(wet), lineSl: median(wetSl), zs: smeta[s]?.elev, A });
    }
    for (const [region, L] of byRegion) {
      if (!L.some((u) => u.dv >= 5)) continue;
      const per = new Map(); for (const u of L) (per.get(u.s) ?? per.set(u.s, []).get(u.s)).push(u);
      for (const [s, us] of per) { const dv = us[0].dv, line = median(us.map((u) => u.line)), lineSl = median(us.map((u) => u.lineSl)); if (line == null || !Number.isFinite(us[0].zs) || (dv > 0 && dv < 2)) continue; units.push({ s, region, A, zs: us[0].zs, line, dv, obs: dv >= 2, fc: us[0].zs >= line, fcSl: lineSl == null ? null : us[0].zs >= lineSl }); }
    }
  }
  const days = new Set(units.map((u) => u.A.slice(0, 8))), rw = new Set(units.map((u) => `${u.region}|${u.A}`)), st = new Set(units.map((u) => u.s));
  const thick = rw.size >= 3 && days.size >= SC.minDays && units.length >= SC.minUnits && st.size >= SC.minStations;
  report.S = { windows: wins.length, wetRegionWindows: rw.size, days: [...days].sort(), units: units.length, stations: st.size, verdict: 'too thin' };
  if (thick) {
    const share = (L, k) => L.filter((u) => u[k] === u.obs).length / L.length;
    const nSnow = units.filter((u) => u.obs).length, major = Math.max(nSnow, units.length - nSnow) / units.length;
    const stl = [...st].sort(), by = new Map(stl.map((s) => [s, units.filter((u) => u.s === s)])), r = rng(SC.seed), D = [];
    for (let i = 0; i < SC.draws; i++) { const set = []; for (let k = 0; k < stl.length; k++) set.push(...by.get(stl[Math.floor(r() * stl.length)])); D.push(share(set, 'fc')); }
    D.sort((x, y) => x - y);
    const lo = D[Math.floor(((1 - SC.level) / 2) * D.length)], hi = D[Math.ceil(((1 + SC.level) / 2) * D.length) - 1], acc = share(units, 'fc');
    const tab = (k) => ({ hit: units.filter((u) => u.obs && u[k]).length, miss: units.filter((u) => u.obs && u[k] === false).length, falseSnow: units.filter((u) => !u.obs && u[k]).length, rightNo: units.filter((u) => !u.obs && u[k] === false).length });
    const Lsl = units.filter((u) => u.fcSl != null);
    Object.assign(report.S, { observedSnow: nSnow, observedNo: units.length - nSnow, majorityClass: nSnow >= units.length - nSnow ? 'snow' : 'no snow', majorityShare: major, correct: acc, lo, hi, table: tab('fc'), verdict: lo > major ? 'carries' : hi < major ? 'worse than the majority class' : 'not distinguishable', descriptiveSlOnly: { units: Lsl.length, correct: share(Lsl, 'fcSl'), table: tab('fcSl') }, byDay: Object.fromEntries([...days].sort().map((d) => { const L = units.filter((u) => u.A.startsWith(d)); return [d, { units: L.length, snow: L.filter((u) => u.obs).length, correct: share(L, 'fc'), medianLine: median(L.map((u) => u.line)), medianStation: median(L.map((u) => u.zs)) }]; })) });
  }
}
writeFileSync(join(dir, 'report5.json'), JSON.stringify(report, null, 1));
const f1 = (x) => (x == null ? '–' : x.toFixed(1));
for (const q of Object.keys(QW)) {
  const R = report.W[q];
  console.log(`== ${q}`);
  for (const lead of [0, ...FZ.W.judgedLeads]) { const c = R.judged[lead]; console.log(`+${lead}h units ${c.units} st ${c.stations} | obs ${f1(c.obsMean)} fc ${f1(c.fcMean)} | MAE ${f1(c.mae)} bias ${f1(c.bias)} | pers ${f1(c.persMae)} | ${c.vsPersistence ? `Δ ${f1(c.vsPersistence.delta)} [${f1(c.vsPersistence.lo)}, ${f1(c.vsPersistence.hi)}] → ${c.vsPersistence.verdict}` : ''}`); if (c.byCountry) for (const [k, v] of Object.entries(c.byCountry)) if (v) console.log(`   ${k} u ${v.units} st ${v.stations} MAE ${f1(v.mae)} bias ${f1(v.bias)} pers ${f1(v.persMae)} → ${v.vsPersistence.verdict} (${f1(v.vsPersistence.delta)} [${f1(v.vsPersistence.lo)}, ${f1(v.vsPersistence.hi)}])`); }
  console.log('byNet', Object.entries(R.byNet).map(([k, v]) => `${k} ${v.units} MAE ${f1(v.mae)} bias ${f1(v.bias)} obs ${f1(v.obsMean)} fc ${f1(v.fcMean)}`).join(' | '));
  console.log('byDz', Object.entries(R.byDz).map(([k, v]) => `${k} ${v.units} MAE ${f1(v.mae)} bias ${f1(v.bias)}`).join(' | '));
  console.log('byLead', Object.entries(R.byLeadBin).map(([k, v]) => `${k}: ${f1(v.mae)}/${f1(v.bias)} p ${f1(v.persMae)}`).join(' | '));
  console.log('strong', JSON.stringify(R.strong));
  for (const [k, v] of Object.entries(R.all)) if (!k.startsWith('f15-checked-obs')) console.log('  other', k, v.units, 'MAE', f1(v.mae), 'bias', f1(v.bias), 'pers', f1(v.persMae));
}
console.log('S', JSON.stringify(report.S));
