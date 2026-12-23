#!/usr/bin/env node
// GM-T7 score — follows gmt7/freeze7.json (sha256 checked first). Read-only. Two passes over the slots: (1) the measurements, (2) the forecasts,
// aggregated per key and station (so the bootstrap over stations is exact without keeping every unit).
//   node --max-old-space-size=8192 --experimental-strip-types --import ./scripts/lib/register-ts.mjs score7.mjs <gmt7Dir> <archiveRepo>
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const [dir, repo] = process.argv.slice(2);
const frozenText = readFileSync(join(dir, 'freeze7.json'), 'utf8');
const want = readFileSync(join(dir, 'freeze7.sha256'), 'utf8').split(/\s+/)[0];
const sha = createHash('sha256').update(frozenText).digest('hex');
if (sha !== want) throw new Error(`freeze7.json changed: ${sha} ≠ ${want}`);
const F = JSON.parse(frozenText);
const { verticalCorrection } = await import(pathToFileURL('C:/dev/buscosun-web/src/pointForecast/fusion/vertical.ts').href);

const H = 3_600_000, SENT = -32768, G = 9.80665, R = 287.05, STD = 0.0065;
const load = (blob) => JSON.parse(gunzipSync(execFileSync('git', ['-C', repo, 'cat-file', 'blob', blob], { maxBuffer: 512 << 20 })).toString('utf8'));
function freeAtm(t2m, hMod, elev, ps, lv) {   // identical to GM-T6 variant C
  if (!Number.isFinite(ps)) return null;
  const dh = elev - hMod, Tbar = t2m + 273.15 - 0.00325 * dh;
  const p = ps * Math.exp((-G * dh) / (R * Tbar));
  const L = [[925, lv.t925], [850, lv.t850], [700, lv.t700]].filter(([, t]) => Number.isFinite(t));
  if (!L.length || p > L[0][0]) return null;
  if (p < 700) { if (!Number.isFinite(lv.t700)) return null; return lv.t700 - STD * ((R * (lv.t700 + 273.15)) / G) * Math.log(700 / p); }
  for (let i = 0; i + 1 < L.length; i++) { const [p1, t1] = L[i], [p2, t2] = L[i + 1]; if (p <= p1 && p >= p2) return t1 + ((t2 - t1) * Math.log(p / p1)) / Math.log(p2 / p1); }
  return null;
}
const ramp = (dh, d0, d1) => Math.min(1, Math.max(0, (dh - d0) / (d1 - d0)));

// pass 1 — measurements and point metadata (the latest slot wins)
const truth = new Map(), meta = new Map();
for (const s of F.sources.slots) {
  const d = load(s.blob), ts = d.scales?.truth?.t?.scale ?? 0.01;
  for (const p of d.points) {
    meta.set(p.id, { elev: p.elev, country: p.country, lon: p.lon });
    const tb = d.truth?.byPoint?.[p.id]; if (!tb) continue;
    const src = tb.smn ?? tb.tawes ?? tb.poi; if (!src?.obsAtMs) continue;
    const m = truth.get(p.id) ?? truth.set(p.id, new Map()).get(p.id);
    src.obsAtMs.forEach((ms, i) => { const v = src.t?.[i]; if (v != null && v !== SENT && !m.has(ms)) m.set(ms, v * ts); });
  }
  process.stderr.write(`truth ${s.path}\n`);
}

// pass 2 — forecasts, aggregated per key × station
const ACC = new Map();   // key → Map(station → sums)
const VARS = ['A', 'C', 'R', 'Rp', 'R0', 'R2'];
const add = (key, id, e) => {
  const m = ACC.get(key) ?? ACC.set(key, new Map()).get(key);
  const a = m.get(id) ?? m.set(id, { n: 0, nC: 0, ...Object.fromEntries(VARS.flatMap((v) => [[`a${v}`, 0], [`b${v}`, 0]])) }).get(id);
  a.n++;
  for (const v of VARS) { if (v === 'C') continue; a[`a${v}`] += Math.abs(e[v]); a[`b${v}`] += e[v]; }
  if (e.C != null) { a.nC++; a.aC += Math.abs(e.C); a.bC += e.C; }
};
const dhBand = (dh) => (dh <= 100 ? '≤100' : dh <= 300 ? '100–300' : dh <= 600 ? '300–600' : '>600');
const elevClass = (e) => (e < 1500 ? '<1500' : e < 2000 ? '1500–2000' : '≥2000');
const ctry = (c) => (['DE', 'AT', 'CH'].includes(c) ? c : 'other');
let units = 0, withTruth = 0;
for (const s of F.sources.slots) {
  const d = load(s.blob);
  for (const tier of ['t1', 't2', 't3']) {
    const T = d.cube?.[tier]; if (!T?.byPoint) continue;
    const sc = d.scales.cube[tier], runMs = Date.parse(T.runAt);
    const val = (pl, k, i) => { const a = pl[k]; if (!a) return null; const x = a[i]; return x == null || x === SENT ? null : x * (sc[k]?.scale ?? 1) + (sc[k]?.offset ?? 0); };
    for (const p of d.points) {
      const x = T.byPoint[p.id]; if (!x?.planes) continue;
      const tm = truth.get(p.id); if (!tm) continue;
      const pl = x.planes, M = meta.get(p.id);
      T.leadHours.forEach((L, i) => {
        units++;
        const v = runMs + L * H, o = tm.get(v); if (o == null) return;
        const t2m = val(pl, 't2m', i); if (t2m == null) return;
        const hMod = val(pl, 'hModEff', i) ?? x.hModEffM; if (!Number.isFinite(hMod)) return;
        const ps = val(pl, 'ps', i);
        const prof = { gammaEff: val(pl, 'gammaEff', i), zBase: val(pl, 'zBase', i), zInv: val(pl, 'zInv', i), dTInv: val(pl, 'dTInv', i) };
        const hasProfile = Object.values(prof).some((q) => q != null);
        const A = verticalCorrection({ tMean: t2m, hModEff: hMod, hTrue: p.elev, profile: hasProfile ? prof : null, ps }).t;
        const C = freeAtm(t2m, hMod, p.elev, ps, { t925: val(pl, 't925', i), t850: val(pl, 't850', i), t700: val(pl, 't700', i) });
        const dh = p.elev - hMod;
        const mix = (d0, d1) => (C == null ? A : A + ramp(dh, d0, d1) * (C - A));
        const Rv = mix(100, 500);
        const e = { A: A - o, C: C == null ? null : C - o, R: Rv - o, Rp: (tier === 't1' && hasProfile ? A : Rv) - o, R0: mix(0, 300) - o, R2: mix(200, 800) - o };
        const solar = ((new Date(v).getUTCHours() + M.lon / 15) % 24 + 24) % 24;
        const dn = solar >= 21 || solar < 5 ? 'night' : solar >= 10 && solar < 16 ? 'day' : 'other';
        withTruth++;
        add([s.period, tier, dhBand(dh), dn, elevClass(M.elev), ctry(M.country), hasProfile ? 'prof' : 'noprof'].join('|'), p.id, e);
      });
    }
  }
  process.stderr.write(`fc ${s.path} units ${units} with truth ${withTruth}\n`);
}

// --- selection and statistics
const KEYS = [...ACC.keys()].map((k) => { const [period, tier, band, dn, ec, c, pr] = k.split('|'); return { k, period, tier, band, dn, ec, c, pr }; });
function pool(pred) {   // station → summed sums over the matching keys
  const out = new Map();
  for (const K of KEYS) if (pred(K)) for (const [id, a] of ACC.get(K.k)) { const b = out.get(id) ?? out.set(id, Object.fromEntries(Object.keys(a).map((q) => [q, 0]))).get(id); for (const q in a) b[q] += a[q]; }
  return out;
}
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const Q = F.questions.interval;
function dmae(stations, vr, base = 'A') {
  const ids = [...stations.keys()], n = ids.reduce((s, i) => s + stations.get(i).n, 0);
  const stat = (pick) => { let num = 0, den = 0; for (const i of pick) { const a = stations.get(i); num += a[`a${vr}`] - a[`a${base}`]; den += a.n; } return den ? num / den : null; };
  const out = { n, stations: ids.length, value: r2(stat(ids)), maeA: r2(ids.reduce((s, i) => s + stations.get(i).aA, 0) / n), [`mae${vr}`]: r2(ids.reduce((s, i) => s + stations.get(i)[`a${vr}`], 0) / n) };
  if (ids.length < Q.minStations || n < Q.minUnits) return { ...out, verdict: 'too thin' };
  let sd = Q.seed >>> 0; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 2 ** 32; };
  const draws = [];
  for (let k = 0; k < Q.draws; k++) { const pick = []; for (let j = 0; j < ids.length; j++) pick.push(ids[Math.floor(rnd() * ids.length)]); draws.push(stat(pick)); }
  draws.sort((x, y) => x - y);
  const a = (1 - Q.level) / 2, lo = draws[Math.floor(a * (draws.length - 1))], hi = draws[Math.floor((1 - a) * (draws.length - 1))];
  return { ...out, lo: r2(lo), hi: r2(hi), verdict: hi < 0 ? 'rule better' : lo > 0 ? 'rule worse' : 'not distinguishable' };
}
const acts = (K) => K.band !== '≤100';
const U = (K) => K.period === 'unseen';
const questions = {};
for (const t of ['t2', 't3']) {
  questions[`G1 ${t}`] = dmae(pool((K) => U(K) && K.tier === t && acts(K)), 'R');
  questions[`G1n ${t}`] = dmae(pool((K) => U(K) && K.tier === t && acts(K) && K.dn === 'night'), 'R');
  questions[`G1hi ${t}`] = dmae(pool((K) => U(K) && K.tier === t && acts(K) && K.ec === '≥2000'), 'R');
  questions[`G3 ${t}`] = dmae(pool((K) => U(K) && K.tier === t && acts(K) && K.ec === '<1500'), 'R');
  for (const c of ['DE', 'AT', 'CH', 'other']) questions[`G1 ${t} ${c}`] = dmae(pool((K) => U(K) && K.tier === t && acts(K) && K.c === c), 'R');
}
questions['G2 t1 R'] = dmae(pool((K) => U(K) && K.tier === 't1' && acts(K)), 'R');
questions['G2 t1 Rprof'] = dmae(pool((K) => U(K) && K.tier === 't1' && acts(K)), 'Rp');
for (const t of ['t1', 't2', 't3']) { questions[`G4 ${t} R`] = dmae(pool((K) => U(K) && K.tier === t), 'R'); questions[`G4 ${t} Rprof`] = dmae(pool((K) => U(K) && K.tier === t), 'Rp'); }

// descriptive table: period × tier × band × dn (all), plus elevation class
const table = [];
const desc = (label, pred) => {
  const st = pool(pred); const ids = [...st.keys()]; const n = ids.reduce((s, i) => s + st.get(i).n, 0); if (!n) return;
  const S = (q) => ids.reduce((s, i) => s + st.get(i)[q], 0); const nC = S('nC');
  table.push({ ...label, n, stations: ids.length, biasA: r2(S('bA') / n), maeA: r2(S('aA') / n), biasR: r2(S('bR') / n), maeR: r2(S('aR') / n), maeRp: r2(S('aRp') / n), maeR0: r2(S('aR0') / n), maeR2: r2(S('aR2') / n), nC, biasC: nC ? r2(S('bC') / nC) : null, maeC: nC ? r2(S('aC') / nC) : null });
};
for (const period of ['unseen', 'seen']) for (const tier of ['t1', 't2', 't3']) {
  for (const band of ['≤100', '100–300', '300–600', '>600']) for (const dn of ['all', 'night', 'day']) desc({ period, tier, band, dn, ec: 'all' }, (K) => K.period === period && K.tier === tier && K.band === band && (dn === 'all' || K.dn === dn));
  for (const ec of ['<1500', '1500–2000', '≥2000']) desc({ period, tier, band: 'acts', dn: 'all', ec }, (K) => K.period === period && K.tier === tier && acts(K) && K.ec === ec);
}
// the seen period, same questions (reported, never judged)
const seen = {};
for (const t of ['t1', 't2', 't3']) { seen[`G1 ${t}`] = dmae(pool((K) => !U(K) && K.tier === t && acts(K)), 'R'); seen[`G1hi ${t}`] = dmae(pool((K) => !U(K) && K.tier === t && acts(K) && K.ec === '≥2000'), 'R'); seen[`G3 ${t}`] = dmae(pool((K) => !U(K) && K.tier === t && acts(K) && K.ec === '<1500'), 'R'); }

const report = { test: 'GM-T7', freezeSha256: sha, slots: F.sources.slots.length, units, withTruth, questions, seenReportedOnly: seen, table };
writeFileSync(join(dir, 'report7.json'), JSON.stringify(report, null, 1) + '\n');
for (const [k, v] of Object.entries(questions)) console.log(k.padEnd(16), JSON.stringify(v));
console.log('--- seen (reported only)'); for (const [k, v] of Object.entries(seen)) console.log(k.padEnd(16), JSON.stringify(v));
console.log('--- table'); for (const r of table) console.log([r.period, r.tier, r.band, r.dn, r.ec, `n ${r.n}/${r.stations}`, `A ${r.biasA}/${r.maeA}`, `R ${r.biasR}/${r.maeR}`, `Rp ${r.maeRp}`, `R0 ${r.maeR0}`, `R2 ${r.maeR2}`, `C ${r.biasC}/${r.maeC} (${r.nC})`].join(' | '));
