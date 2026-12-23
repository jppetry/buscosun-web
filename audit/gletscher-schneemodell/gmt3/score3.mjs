#!/usr/bin/env node
// GM-T3 score — applies freeze3.json (sha256 checked, LF) to the fetched files. Verdicts come from this script only.
//   node score3.mjs <dataDir> <gmt3Dir> <repoRoot>   → <gmt3Dir>/report3.json + summary on stdout
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const [data, dir, repo] = process.argv.slice(2);
const text = readFileSync(join(dir, 'freeze3.json'), 'utf8').replace(/\r\n/g, '\n');
const sha = createHash('sha256').update(text).digest('hex');
if (sha !== readFileSync(join(dir, 'freeze3.sha256'), 'utf8').trim().split(/\s+/)[0]) throw new Error(`freeze3.json changed: ${sha}`);
const FZ = JSON.parse(text);
const { atElevation } = await import(pathToFileURL(join(repo, 'scripts/glacier/lib/snowpackcore.mjs')).href);

const H = 3_600_000;
const J = (p) => JSON.parse((p.endsWith('.gz') ? gunzipSync(readFileSync(p)) : readFileSync(p)).toString('utf8'));
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const sum = (a) => a.reduce((s, v) => s + v, 0);
const stations = new Map(FZ.stations.list.map((s) => [s.id, s]));
const pairsMemo = new Map();
const pairs = (run) => pairsMemo.get(run) ?? pairsMemo.set(run, J(join(data, 'archive', `pairs-${run}.json.gz`))).get(run);

// ───────────── Part S: snowpack (GM-T rule) ─────────────
const S = FZ.S;
const wxRuns = FZ.sources['buscosun-data'].wxRuns.slice().sort();
const RB = J(join(data, 'rows', '2026120117.json'));
const RHO = RB.rules.density.rhoNew, Freg = RB.rules.precip.regions, rowB = new Map(RB.glaciers.map((g) => [g.id, g]));
const chunkMemo = new Map();
const chunks = (run) => {
  if (chunkMemo.has(run)) return chunkMemo.get(run);
  const d = join(data, 'wx', run), m = new Map();
  for (const f of readdirSync(d).filter((f) => f.endsWith('.json') && !f.startsWith('col-'))) { const x = J(join(d, f)); for (const [id, g] of Object.entries(x.glaciers)) m.set(id, { region: f.slice(0, -5), g }); }
  chunkMemo.set(run, m); return m;
};
const pairRows = [];
for (const w of S.windows) {
  const tA = runMs(w.A), tB = runMs(w.B), hourRun = [];
  for (let t = tA; t < tB; t += H) { const r = wxRuns.filter((x) => runMs(x) <= t).pop(); hourRun.push({ r, h: Math.round((t - runMs(r)) / H) }); }
  const byA = new Map(pairs(w.A).pairs.map((p) => [`${p.g}|${p.s}`, p]));
  for (const p of pairs(w.B).pairs) {
    if (!stations.has(p.s)) continue;
    const q = byA.get(`${p.g}|${p.s}`); if (!q) continue;
    let dv = null;
    if (p.v != null && q.v != null) dv = p.v - q.v; else if (p.hsd?.h24 != null) dv = p.hsd.h24;
    if (dv == null) continue;
    const gb = rowB.get(p.g);
    let fresh = null, c = null, P = null, own = null;
    if (gb) {
      own = gb.f === 'own';
      const owner = own ? p.g : gb.f, ro = rowB.get(owner) ?? gb;
      const lev = [0, 1, 2].map((l) => { if (owner === p.g) return l; let k = 0; for (let j = 1; j < 3; j++) if (Math.abs(ro.z[j] - gb.z[l]) < Math.abs(ro.z[k] - gb.z[l])) k = j; return k; });
      const Ssn = [0, 0, 0]; let PP = 0, ok = true, region = null;
      for (const { r, h } of hourRun) {
        const ch = chunks(r).get(owner);
        if (!ch || h >= ch.g.p.length) { ok = false; break; }
        region = ch.region; PP += ch.g.p[h];
        for (let l = 0; l < 3; l++) Ssn[l] += ch.g.sn[lev[l]][h];
      }
      const F = region ? Freg[region]?.F ?? null : null;
      if (ok && F) { fresh = atElevation(gb.z, Ssn.map((s) => (F * s * 100) / RHO), p.z).v; c = atElevation(gb.z, Ssn.map((s) => (s * 100) / RHO), p.z).v; P = PP; }
    }
    pairRows.push({ A: w.A, B: w.B, part: w.part, s: p.s, g: p.g, own, dv, dm: p.m - q.m, fresh, c, P });
  }
}
// classification on all pairs of a station-window (as GM-T)
const swAll = new Map();
for (const p of pairRows) { const k = `${p.B}|${p.s}`; (swAll.get(k) ?? swAll.set(k, []).get(k)).push(p); }
const klass = new Map();
for (const [k, L] of swAll) { const dv = median(L.map((x) => x.dv)), P = median(L.map((x) => x.P)); klass.set(k, dv >= 5 ? 'event' : dv < 0.5 && P != null && P < 1 ? 'dry' : 'neither'); }
const sgn = (x) => (Math.abs(x) < 0.5 ? 0 : Math.sign(x));
function cell(def) {
  const pick = pairRows.filter((p) => (!def.part || p.part === def.part) && (!def.own || p.own === true));
  const by = new Map(); for (const p of pick) { const k = `${p.B}|${p.s}`; (by.get(k) ?? by.set(k, []).get(k)).push(p); }
  const sw = [...by].map(([k, L]) => { const s = stations.get(L[0].s); return { k, B: L[0].B, s: s.id, country: s.country, z: s.z, dv: median(L.map((x) => x.dv)), m: median(L.map((x) => (def.measure === 'C' ? x.c : x.fresh))), dm: median(L.map((x) => x.dm)) }; });
  const E = sw.filter((x) => klass.get(x.k) === 'event' && x.m != null).map((x) => ({ ...x, ratio: x.m / x.dv })), D = sw.filter((x) => klass.get(x.k) === 'dry');
  for (const x of E) x.within = x.ratio >= 1 / 1.5 && x.ratio <= 1.5;
  const perWin = {}; for (const x of E) perWin[x.B] = (perWin[x.B] ?? 0) + 1;
  const days = Object.entries(perWin).filter(([B, n]) => n >= 5 && new Set(E.filter((x) => x.B === B).map((x) => x.s)).size >= 5);
  const out = { cell: def.cell, pairs: pick.length, stationWindows: sw.length, events: E.length, eventsPerWindow: perWin, snowfallDays: days.length, largestDayShare: E.length ? Math.max(...Object.values(perWin)) / E.length : null };
  if (def.criteria.includes('a')) {
    const w = E.filter((x) => x.within).length;
    out.a = { within: w, share: E.length ? w / E.length : null, medianRatio: median(E.map((x) => x.ratio)), over: E.filter((x) => x.ratio > 1.5).length, under: E.filter((x) => x.ratio < 1 / 1.5).length, verdict: E.length < S.minEventsPerCell ? 'too thin' : w / E.length >= 2 / 3 ? 'pass' : 'fail' };
  }
  if (def.criteria.includes('b')) {
    const same = D.filter((x) => sgn(x.dm) === sgn(x.dv)).length;
    const signs = {}; for (const x of D) { const k = `model ${sgn(x.dm)} / station ${sgn(x.dv)}`; signs[k] = (signs[k] ?? 0) + 1; }
    out.b = { stationDays: D.length, same, share: D.length ? same / D.length : null, medianModel: median(D.map((x) => x.dm)), medianStation: median(D.map((x) => x.dv)), signs, verdict: D.length < S.minDryDays ? 'too thin' : same / D.length >= 0.7 ? 'pass' : 'fail' };
  }
  if (def.criteria.includes('c')) {
    const byC = {}; for (const x of E) (byC[x.country] ??= []).push(x);
    const cc = Object.fromEntries(Object.entries(byC).sort().map(([c, L]) => [c, { events: L.length, within: L.filter((x) => x.within).length, bias: sum(L.map((x) => x.m)) / sum(L.map((x) => x.dv)) - 1, medianRatio: median(L.map((x) => x.ratio)), medianMeasured: median(L.map((x) => x.dv)), medianModel: median(L.map((x) => x.m)), enough: L.length >= S.minEventsPerCountry }]));
    const q = Object.values(cc).filter((x) => x.enough);
    out.c = { byCountry: cc, verdict: !q.length ? 'too thin' : q.some((x) => Math.abs(x.bias) > 0.3) ? 'fail' : 'pass' };
  }
  out.eventList = E.map(({ B, s, country, z, dv, m, ratio }) => ({ B, s, country, z, dv: +dv.toFixed(2), m: +m.toFixed(2), ratio: +ratio.toFixed(2) }));
  return out;
}
const sCells = S.cells.map(cell);

// ───────────── Part T: temperature ─────────────
const T = FZ.T;
const slotMemo = new Map();
const slot = (hour) => {
  if (slotMemo.has(hour)) return slotMemo.get(hour);
  const p = join(data, 'archive', `stn-${hour}.json.gz`);
  let m = null;
  if (existsSync(p)) { const d = J(p); m = { ...(d.stations ?? {}), ...(d.ext?.stations ?? {}) }; }
  slotMemo.set(hour, m); return m;
};
const truthAt = (s, ms) => {
  const m = slot(runOf(ms)); const e = m?.[s];
  if (!e || !Number.isFinite(e.v?.t)) return null;
  const age = (ms - Date.parse(e.t)) / 60_000;
  return age <= 60 && age >= -15 ? e.v.t : null;
};
const regimeOf = (r) => (r <= '2026112905' ? 'f14-unchecked' : r <= '2026113011' ? 'f15-checked-noobs' : 'f15-checked-obs');
const units = [];
let truthMissing = 0;
const stnList = JSON.parse(readFileSync(join(data, 'manifest.json'), 'utf8')).stnHours.filter((h) => h.length === 10).sort();
const lastStnMs = runMs(stnList[stnList.length - 1]);
for (const R of T.runs) {
  const d = pairs(R), t0 = d.atMs;
  const byS = new Map(); for (const p of d.pairs) if (p.ta) (byS.get(p.s) ?? byS.set(p.s, []).get(p.s)).push(p);
  for (const [s, L] of byS) {
    const st = stations.get(s), v0 = L[0].ta.v;
    T.leads.forEach((lead, k) => {
      const f = median(L.map((p) => p.ta.f[k])), g = median(L.map((p) => p.ta.g[k])), fr = median(L.map((p) => p.ta.fr[k]));
      const v = lead === 0 ? v0 : truthAt(s, t0 + lead * H);
      if (v == null) { if (t0 + lead * H <= lastStnMs) truthMissing++; return; }
      if (!Number.isFinite(f)) return;
      units.push({ R, regime: regimeOf(R), lead, s, country: st.country, band: st.band, net: st.net, f, g, fr, v, p: lead === 0 ? null : v0 });
    });
  }
}
// seeded RNG (mulberry32)
let seed = T.criterion.seed >>> 0;
const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function bootDelta(U, a, b) {
  const byS = new Map(); for (const u of U) (byS.get(u.s) ?? byS.set(u.s, []).get(u.s)).push(Math.abs(u[a] - u.v) - Math.abs(u[b] - u.v));
  const keys = [...byS.keys()], all = [...byS.values()].flat();
  const point = mean(all), draws = [];
  for (let i = 0; i < T.criterion.draws; i++) { let s = 0, n = 0; for (let j = 0; j < keys.length; j++) { const L = byS.get(keys[Math.floor(rnd() * keys.length)]); for (const x of L) { s += x; n++; } } draws.push(s / n); }
  draws.sort((x, y) => x - y);
  const lo = draws[Math.floor(((1 - T.criterion.level) / 2) * draws.length)], hi = draws[Math.ceil((1 - (1 - T.criterion.level) / 2) * draws.length) - 1];
  return { delta: point, lo, hi, stations: keys.length, units: all.length };
}
const stat = (U, k) => { const L = U.filter((u) => Number.isFinite(u[k])); return { n: L.length, mae: mean(L.map((u) => Math.abs(u[k] - u.v))), bias: mean(L.map((u) => u[k] - u.v)) }; };
const tCells = [];
for (const regime of ['f14-unchecked', 'f15-checked-obs']) for (const lead of T.leads) {
  const U = units.filter((u) => u.regime === regime && u.lead === lead);
  const c = { regime, lead, units: U.length, stations: new Set(U.map((u) => u.s)).size, fusion: stat(U, 'f'), g: stat(U, 'g'), fr: stat(U, 'fr') };
  if (lead > 0) {
    const UP = U.filter((u) => Number.isFinite(u.p));
    c.persistence = stat(UP, 'p');
    const bd = bootDelta(UP, 'f', 'p');
    c.vsPersistence = { ...bd, verdict: bd.stations < T.criterion.minStations || bd.units < T.criterion.minUnits ? 'too thin' : bd.hi < 0 ? 'beats persistence' : bd.lo > 0 ? 'worse than persistence' : 'not distinguishable' };
  }
  const UG = U.filter((u) => Number.isFinite(u.g)), UF = U.filter((u) => Number.isFinite(u.fr));
  c.gMinusF = UG.length ? bootDelta(UG, 'g', 'f') : null;
  c.frMinusF = UF.length ? bootDelta(UF, 'fr', 'f') : null;
  tCells.push(c);
}
const group = (U, key) => { const m = {}; for (const u of U) (m[key(u)] ??= []).push(u); return Object.fromEntries(Object.entries(m).sort().map(([k, G]) => [k, { n: G.length, stations: new Set(G.map((u) => u.s)).size, fusion: stat(G, 'f'), persistence: stat(G.filter((u) => Number.isFinite(u.p)), 'p') }])); };
const neu = units.filter((u) => u.regime === 'f15-checked-obs' && u.lead > 0);
const tGroups = { byLeadCountry: group(neu, (u) => `${u.lead}h ${u.country}`), byLeadBand: group(neu, (u) => `${u.lead}h ${u.band}`), byLeadNet: group(neu, (u) => `${u.lead}h ${u.net}`), byRun: group(units.filter((u) => u.lead === 24), (u) => u.R) };

const report = { test: 'GM-T3', freeze3Sha256: sha, scoredAt: new Date().toISOString(), S: { cells: sCells, pairRows: pairRows.length }, T: { cells: tCells, groups: tGroups, units: units.length, truthMissing } };
writeFileSync(join(dir, 'report3.json'), JSON.stringify(report, null, 1) + '\n');
const f2 = (x) => (x == null ? '–' : (Math.round(x * 100) / 100).toFixed(2));
const pc = (x) => (x == null ? '–' : `${Math.round(100 * x)} %`);
console.log(`freeze3 ${sha.slice(0, 12)} · pair rows ${pairRows.length}`);
for (const c of sCells) console.log(`S ${c.cell} | sw ${c.stationWindows} ev ${c.events} days ${c.snowfallDays} largest ${pc(c.largestDayShare)} perWin ${JSON.stringify(c.eventsPerWindow)} | a ${c.a ? `${c.a.within}/${c.events} ${pc(c.a.share)} med ${f2(c.a.medianRatio)} over ${c.a.over} under ${c.a.under} → ${c.a.verdict}` : '–'} | b ${c.b ? `${c.b.same}/${c.b.stationDays} ${pc(c.b.share)} → ${c.b.verdict}` : '–'} | c ${c.c ? Object.entries(c.c.byCountry).map(([k, v]) => `${k} ${v.events} ${pc(v.bias)}${v.enough ? '' : ' thin'}`).join(' ') + ' → ' + c.c.verdict : '–'}`);
for (const c of tCells) console.log(`T ${c.regime} +${c.lead}h | units ${c.units} st ${c.stations} | Fusion MAE ${f2(c.fusion.mae)} bias ${f2(c.fusion.bias)} | pers ${c.persistence ? `${f2(c.persistence.mae)}/${f2(c.persistence.bias)}` : '–'} | Δ ${c.vsPersistence ? `${f2(c.vsPersistence.delta)} [${f2(c.vsPersistence.lo)}, ${f2(c.vsPersistence.hi)}] → ${c.vsPersistence.verdict}` : '–'} | g−f ${c.gMinusF ? `${f2(c.gMinusF.delta)} [${f2(c.gMinusF.lo)}, ${f2(c.gMinusF.hi)}]` : '–'} fr−f ${c.frMinusF ? `${f2(c.frMinusF.delta)} [${f2(c.frMinusF.lo)}, ${f2(c.frMinusF.hi)}]` : '–'}`);
console.log('truthMissing', truthMissing);
