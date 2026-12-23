#!/usr/bin/env node
// GM-T6 score — follows gmt6/freeze6.json (checked by sha256 before anything is read). Read-only.
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs score6.mjs <gmt6Dir> <archiveRepo>
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const [dir, repo] = process.argv.slice(2);
const frozenText = readFileSync(join(dir, 'freeze6.json'), 'utf8');
const want = readFileSync(join(dir, 'freeze6.sha256'), 'utf8').split(/\s+/)[0];
const sha = createHash('sha256').update(frozenText).digest('hex');
if (sha !== want) throw new Error(`freeze6.json changed: ${sha} ≠ ${want}`);
const F = JSON.parse(frozenText);
const { verticalCorrection } = await import(pathToFileURL('C:/dev/buscosun-web/src/pointForecast/fusion/vertical.ts').href);

const H = 3_600_000, SENT = -32768, G = 9.80665, R = 287.05, STD = 0.0065;
const BINS = { t1: [[0, 11], [12, 23], [24, 35], [36, 48]], t2: [[51, 72], [75, 96], [99, 120]], t3: [[126, 168], [174, 240], [246, 336]] };
const binOf = (tier, L) => { const b = BINS[tier].find(([a, z]) => L >= a && L <= z); return b ? `${b[0]}–${b[1]}` : null; };
const bandOf = (e) => { const b = F.points.bands.find(([a, z]) => e >= a && e < z); return b ? `${b[0]}–${b[1] === 9000 ? '' : b[1]}` : null; };

// free-atmosphere temperature at the station (variant C)
function freeAtm(t2m, hMod, elev, ps, lv) {
  if (!Number.isFinite(ps)) return null;
  const dh = elev - hMod, Tbar = t2m + 273.15 - 0.00325 * dh;
  const p = ps * Math.exp((-G * dh) / (R * Tbar));
  const L = [[925, lv.t925], [850, lv.t850], [700, lv.t700]].filter(([, t]) => Number.isFinite(t));
  if (!L.length || p > L[0][0]) return null;
  if (p < 700) { if (!Number.isFinite(lv.t700)) return null; return lv.t700 - STD * ((R * (lv.t700 + 273.15)) / G) * Math.log(700 / p); }
  for (let i = 0; i + 1 < L.length; i++) {
    const [p1, t1] = L[i], [p2, t2] = L[i + 1];
    if (p <= p1 && p >= p2) return t1 + ((t2 - t1) * Math.log(p / p1)) / Math.log(p2 / p1);
  }
  return null;
}

const truth = new Map();   // id → Map(ms → °C)
const units = [];          // { id, slot, tier, L, v, A, B, C, dh }
const meta = new Map();    // id → { elev, country, group }
let slotsRead = 0;
for (const { path, blob } of F.sources.slots) {
  const raw = execFileSync('git', ['-C', repo, 'cat-file', 'blob', blob], { maxBuffer: 512 << 20 });
  const d = JSON.parse(gunzipSync(raw).toString('utf8'));
  slotsRead++;
  const sel = d.points.filter((p) => p.elev >= 1500 || (p.elev < 800 && (p.country === 'AT' || p.country === 'CH')));
  const ts = d.scales.truth.t.scale;
  for (const p of sel) {
    if (!meta.has(p.id)) meta.set(p.id, { elev: p.elev, country: p.country, name: p.name, group: p.elev >= 1500 ? 'mountain' : 'control' });
    const tb = d.truth.byPoint?.[p.id]; if (!tb) continue;
    const src = tb.smn ?? tb.tawes ?? tb.poi; if (!src?.obsAtMs) continue;
    const m = truth.get(p.id) ?? truth.set(p.id, new Map()).get(p.id);
    src.obsAtMs.forEach((ms, i) => { const v = src.t?.[i]; if (v != null && v !== SENT && !m.has(ms)) m.set(ms, v * ts); });
  }
  for (const tier of ['t1', 't2', 't3']) {
    const T = d.cube?.[tier]; if (!T?.byPoint) continue;
    const sc = d.scales.cube[tier], runMs = Date.parse(T.runAt);
    const val = (pl, k, i) => { const a = pl[k]; if (!a) return null; const x = a[i]; return x == null || x === SENT ? null : x * (sc[k]?.scale ?? 1) + (sc[k]?.offset ?? 0); };
    for (const p of sel) {
      const x = T.byPoint[p.id]; if (!x?.planes) continue;
      const pl = x.planes;
      T.leadHours.forEach((L, i) => {
        const t2m = val(pl, 't2m', i); if (t2m == null) return;
        const hMod = val(pl, 'hModEff', i) ?? x.hModEffM; if (!Number.isFinite(hMod)) return;
        const ps = val(pl, 'ps', i);
        const prof = { gammaEff: val(pl, 'gammaEff', i), zBase: val(pl, 'zBase', i), zInv: val(pl, 'zInv', i), dTInv: val(pl, 'dTInv', i) };
        const hasProfile = Object.values(prof).some((v) => v != null);
        const A = verticalCorrection({ tMean: t2m, hModEff: hMod, hTrue: p.elev, profile: hasProfile ? prof : null, ps }).t;
        const B = t2m - STD * (p.elev - hMod);
        const C = freeAtm(t2m, hMod, p.elev, ps, { t925: val(pl, 't925', i), t850: val(pl, 't850', i), t700: val(pl, 't700', i) });
        units.push({ id: p.id, slot: path, tier, L, v: runMs + L * H, A, B, C, dh: p.elev - hMod, prof: hasProfile });
      });
    }
  }
  process.stderr.write(`${path} units ${units.length}\n`);
}
// attach truth
const scored = [];
for (const u of units) { const o = truth.get(u.id)?.get(u.v); if (o != null) scored.push({ ...u, o }); }

// --- statistics
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
const quant = (a, q) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.max(0, Math.floor(q * (b.length - 1))))]; };
function boot(list, stat) {   // list: units with id; stat(units) → number; bootstrap over stations
  const Q = F.questions.interval;
  const by = new Map(); for (const u of list) (by.get(u.id) ?? by.set(u.id, []).get(u.id)).push(u);
  const ids = [...by.keys()];
  if (ids.length < Q.minStations || list.length < Q.minUnits) return { n: list.length, stations: ids.length, value: r2(stat(list)), verdict: 'too thin' };
  let s = Q.seed >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  const draws = [];
  for (let k = 0; k < Q.draws; k++) { const pick = []; for (let j = 0; j < ids.length; j++) pick.push(...by.get(ids[Math.floor(rnd() * ids.length)])); draws.push(stat(pick)); }
  const a = (1 - Q.level) / 2;
  return { n: list.length, stations: ids.length, value: r2(stat(list)), lo: r2(quant(draws, a)), hi: r2(quant(draws, 1 - a)) };
}
const say = (r, below, above) => (r.verdict ? r : { ...r, verdict: r.hi < 0 ? below : r.lo > 0 ? above : 'not distinguishable' });
const grp = (u) => meta.get(u.id).group;
const M = scored.filter((u) => grp(u) === 'mountain'), C0 = scored.filter((u) => grp(u) === 'control');

// Q1: matched overlap t1 / t2 of the same slot
const t1Key = new Map(M.filter((u) => u.tier === 't1').map((u) => [`${u.slot}|${u.id}|${u.v}`, u]));
const pairs = M.filter((u) => u.tier === 't2').map((u) => ({ t2: u, t1: t1Key.get(`${u.slot}|${u.id}|${u.v}`) })).filter((p) => p.t1).map((p) => ({ id: p.t2.id, d: p.t2.A - p.t1.A, dB: p.t2.B - p.t1.B, dh2: p.t2.dh, dh1: p.t1.dh, prof1: p.t1.prof, e1: p.t1.A - p.t1.o, e2: p.t2.A - p.t2.o }));
const Q1 = say(boot(pairs, (L) => mean(L.map((p) => p.d))), 't2 colder than t1', 't2 warmer than t1');
Q1.describe = { biasT1: r2(mean(pairs.map((p) => p.e1))), biasT2: r2(mean(pairs.map((p) => p.e2))), stdLapseOnlyDelta: r2(mean(pairs.map((p) => p.dB))), dhT1: r2(mean(pairs.map((p) => p.dh1))), dhT2: r2(mean(pairs.map((p) => p.dh2))), t1WithProfile: r2(mean(pairs.map((p) => (p.prof1 ? 1 : 0)))) };
const dMAE = (a, b) => (L) => mean(L.map((u) => Math.abs(u[a] - u.o) - Math.abs(u[b] - u.o)));
const withC = (L) => L.filter((u) => u.C != null);
const Q2 = say(boot(withC(M.filter((u) => u.tier === 't2')), dMAE('C', 'A')), 'free atmosphere better than the engine', 'free atmosphere worse');
const Q2b = say(boot(withC(M.filter((u) => u.tier === 't3')), dMAE('C', 'A')), 'free atmosphere better than the engine', 'free atmosphere worse');
const Q2c = say(boot(withC(M.filter((u) => u.tier === 't1')), dMAE('C', 'A')), 'free atmosphere better than the engine', 'free atmosphere worse');
const Q3 = say(boot(M.filter((u) => u.tier === 't1'), dMAE('B', 'A')), 'the profile hurts', 'the t1 profile helps');
const Q4 = say(boot(withC(C0.filter((u) => u.tier === 't2')), dMAE('C', 'A')), 'free atmosphere better than the engine', 'free atmosphere worse');

// descriptive table
const table = [];
for (const [gname, L0] of [['mountain', M], ['control', C0]]) for (const tier of ['t1', 't2', 't3']) for (const [a, z] of BINS[tier]) for (const band of [null, ...F.points.bands.map((b) => `${b[0]}–${b[1] === 9000 ? '' : b[1]}`)]) {
  if (band && gname !== 'mountain') continue;
  const L = L0.filter((u) => u.tier === tier && u.L >= a && u.L <= z && (!band || bandOf(meta.get(u.id).elev) === band));
  if (!L.length) continue;
  const LC = withC(L);
  table.push({ group: gname, tier, leads: `${a}–${z}`, band: band ?? 'all', n: L.length, stations: new Set(L.map((u) => u.id)).size,
    biasA: r2(mean(L.map((u) => u.A - u.o))), maeA: r2(mean(L.map((u) => Math.abs(u.A - u.o)))),
    biasB: r2(mean(L.map((u) => u.B - u.o))), maeB: r2(mean(L.map((u) => Math.abs(u.B - u.o)))),
    nC: LC.length, biasC: r2(mean(LC.map((u) => u.C - u.o))), maeC: r2(mean(LC.map((u) => Math.abs(u.C - u.o)))), maeA_onC: r2(mean(LC.map((u) => Math.abs(u.A - u.o)))),
    dh: r2(mean(L.map((u) => u.dh))), withProfile: r2(mean(L.map((u) => (u.prof ? 1 : 0)))) });
}
const report = { test: 'GM-T6', freezeSha256: sha, slotsRead, units: units.length, scored: scored.length, mountainStations: new Set(M.map((u) => u.id)).size, controlStations: new Set(C0.map((u) => u.id)).size, questions: { Q1, Q2, Q2b, Q2c, Q3, Q4 }, table };
writeFileSync(join(dir, 'report6.json'), JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify({ ...report, table: undefined }, null, 1));
for (const r of table) console.log([r.group, r.tier, r.leads, r.band, `n ${r.n}/${r.stations}`, `A ${r.biasA}/${r.maeA}`, `B ${r.biasB}/${r.maeB}`, `C ${r.biasC}/${r.maeC} (A ${r.maeA_onC}, n ${r.nC})`, `dh ${r.dh}`, `prof ${r.withProfile}`].join(' | '));
