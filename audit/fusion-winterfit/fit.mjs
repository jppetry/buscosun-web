// fusion-winterfit: Gram accumulation, fits, evaluation. Rule: freeze-w.json (hash checked).
//   node --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs audit/fusion-winterfit/fit.mjs gram|solve|eval|final <dir> [file]
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync, readdirSync, openSync, readSync, closeSync, statSync } from 'node:fs'; import { join } from 'node:path';
import { Gram, ridge, variancePenalty } from '../../src/point/fusionFit/gram.ts'; import { INTER_NAMES } from '../../src/point/fusionFit/design.ts'; import { Z_NAMES, Z_INDEX, DEWPOINT_LAPSE_PER_M } from '../../src/point/fusionFit/features.ts';
const here = new URL('.', import.meta.url), frz = readFileSync(new URL('freeze-w.json', here), 'utf8').replace(/\r\n/g, '\n');
if (createHash('sha256').update(frz).digest('hex') !== readFileSync(new URL('freeze-w.sha256', here), 'utf8').trim()) throw new Error('freeze-w.json changed');
const [mode, dir, file] = process.argv.slice(2), H = 3_600_000;
const files = readdirSync(dir).filter((f) => /^rows-.*\.f32$/.test(f)).sort(), meta = JSON.parse(readFileSync(join(dir, files[0].replace('.f32', '.json')))), COLS = meta.cols, W = COLS.length, C = Object.fromEntries(COLS.map((c, i) => [c, i]));
export const VARS = ['t', 'td', 'u', 'v', 'gust', 'clct'], MU = { t: 1, td: 1, gust: 1 };
const Z0 = C.z0, NZ = 33, NI = INTER_NAMES.length, P = NZ + 4 + NI + 1, pairs = INTER_NAMES.map((n) => n.split('·').map((a) => Z_INDEX[a]));
export const NAMES = [...Z_NAMES, 'cube', 'cube·dh', 'cube·dTsfc', 'cube·srcCount', ...INTER_NAMES, 'muC'];
const ANNUAL = ['dSin1', 'dCos1', 'dSin2', 'dCos2', 'sink·dCos1', 'dh·dCos1'].map((n) => NAMES.indexOf(n)), LEADFRAC = NAMES.indexOf('leadFrac'), MUC = P - 1;
const grp = (lead) => (lead <= 48 ? 1 : lead <= 120 ? 2 : lead <= 240 ? 3 : 4);
const halfCache = new Map(); const halfOf = (h) => { const d = Math.floor(h / 24); let k = halfCache.get(d); if (!k) { const x = new Date(d * 864e5); k = `${x.toISOString().slice(0, 7)}${x.getUTCDate() <= 15 ? 'a' : 'b'}`; halfCache.set(d, k); } return k; };
const hOf = (d) => Date.parse(d) / H, TRAIN_END = hOf('2026-12-01T00:00:00Z');
function* rows(f) { const p = join(dir, f), n = statSync(p).size / 4 / W, fd = openSync(p, 'r'), B = 20000, buf = Buffer.alloc(B * W * 4); for (let i = 0; i < n; i += B) { const m = Math.min(B, n - i); readSync(fd, buf, 0, m * W * 4, i * W * 4); const a = new Float32Array(buf.buffer, buf.byteOffset, m * W); for (let j = 0; j < m; j++) yield a.subarray(j * W, (j + 1) * W); } closeSync(fd); }
const x = new Float64Array(P);
const pred = (r, v, kind) => (kind === 'K' ? r[C[`k_${v}`]] : v === 't' ? r[C.rule] : Math.min(r[C.k_td] - DEWPOINT_LAPSE_PER_M * r[C.dh], r[C.rule]));
function design(r, v, kind) {
  const y = pred(r, v, kind), mu = MU[v] ? r[C[`c_${v}`]] : 0; if (!Number.isFinite(y) || !Number.isFinite(mu)) return null;
  for (let i = 0; i < NZ; i++) x[i] = r[Z0 + i]; if (r[C.lead] <= 48) x[LEADFRAC] = 0;
  const ts = r[C.dTsfc], sc = r[C.srcCount];
  x[NZ] = y; x[NZ + 1] = y * r[C.dh] / 1000; x[NZ + 2] = Number.isFinite(ts) ? y * ts : 0; x[NZ + 3] = Number.isFinite(sc) ? y * sc / 5 : 0;
  for (let i = 0; i < NI; i++) x[NZ + 4 + i] = x[pairs[i][0]] * x[pairs[i][1]]; x[MUC] = mu; return x;
}
const KINDS = { t: ['K', 'H'], td: ['K', 'H'], u: ['K'], v: ['K'], gust: ['K'], clct: ['K'] };
const ser = (g) => ({ p: g.p, n: g.n, days: [...g.days], xtx: Buffer.from(g.xtx.buffer).toString('base64'), xty: Array.from(g.xty), yty: g.yty }), de = (o) => { const b = Buffer.from(o.xtx, 'base64'), g = new Gram(o.p); g.n = o.n; o.days.forEach((d) => g.days.add(d)); g.xtx.set(new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); g.xty.set(o.xty); g.yty = o.yty; return g; };
if (mode === 'gram') {
  const G = {}; let n = 0;
  for (const r of rows(file)) { n++; const src = r[C.src], hk = halfOf(r[C.validH]), g = grp(r[C.lead]);
    for (const v of VARS) { const y = r[C[`y_${v}`]]; if (!Number.isFinite(y)) continue; for (const kind of KINDS[v]) { const d = design(r, v, kind); if (d) (G[`${v}|${kind}|${g}|${src}|${hk}`] ??= new Gram(P)).add(d, y, Math.floor(r[C.issueH] / 24)); } } }
  writeFileSync(join(dir, `gram-${file}.json`), JSON.stringify(Object.fromEntries(Object.entries(G).map(([k, g]) => [k, ser(g)])))); console.log(file, n, 'rows', Object.keys(G).length, 'grams'); process.exit(0);
}
const loadG = () => { const G = new Map(); for (const f of readdirSync(dir).filter((f) => f.startsWith('gram-'))) for (const [k, o] of Object.entries(JSON.parse(readFileSync(join(dir, f))))) { const g = de(o); if (G.has(k)) G.get(k).merge(g); else G.set(k, g); } return G; };
const LAMBDAS = [0.0001, 0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 3];
/** Ridge on a column subset: dropped columns get beta 0. */
const fitSub = (g, lam, keep, target) => { const q = keep.length, s = new Gram(q); s.n = g.n; for (let i = 0; i < q; i++) { s.xty[i] = g.xty[keep[i]]; for (let j = i; j < q; j++) { const a = Math.min(keep[i], keep[j]), b = Math.max(keep[i], keep[j]); s.xtx[i * q + j] = g.xtx[a * P + b]; } } s.yty = g.yty; const r = ridge(s, lam, variancePenalty(s), Float64Array.from(keep.map((k) => target[k]))); if (!r) return null; const beta = new Float64Array(P); keep.forEach((k, i) => { beta[k] = r.beta[i]; }); return beta; };
function solve(G, v, kind, g, { prox, annual, lastHalf }) {
  const by = new Map(); for (const [k, gr] of G) { const [a, b, c, src, hk] = k.split('|'); if (a !== v || b !== kind || +c !== g || hk > lastHalf || (!prox && src === '3')) continue; if (!by.has(hk)) by.set(hk, { all: new Gram(P), arch: new Gram(P) }); by.get(hk).all.merge(gr); if (src === '1') by.get(hk).arch.merge(gr); }
  const keys = [...by.keys()].sort(), sum = (ks) => Gram.sum(ks.map((k) => by.get(k).all), P), all = sum(keys);
  const keep = [...Array(P).keys()].filter((i) => (annual || !ANNUAL.includes(i)) && !(i === LEADFRAC && g === 1) && !(i === MUC && !MU[v]));
  // forecast-anomaly correlation from the pooled Gram: a = y^ - muC, b = y - muC
  let rho = null; if (MU[v]) { const X = (i, j) => all.xtx[Math.min(i, j) * P + Math.max(i, j)], aa = X(NZ, NZ) - 2 * X(NZ, MUC) + X(MUC, MUC), bb = all.yty - 2 * all.xty[MUC] + X(MUC, MUC), ab = all.xty[NZ] - all.xty[MUC] - X(NZ, MUC) + X(MUC, MUC); rho = Math.min(1, Math.max(0.05, ab / Math.sqrt(aa * bb))); }
  const tg = (rh) => { const t = new Float64Array(P); t[NZ] = rh ?? 1; if (rh != null) t[MUC] = 1 - rh; return t; };
  let best = null; const trains = keys.map((k, i) => sum(keys.filter((_, j) => Math.abs(j - i) > 1)));
  for (const rh of rho == null ? [null] : [null, rho]) for (const lam of LAMBDAS) { let s = 0, n = 0; keys.forEach((k, i) => { const b = fitSub(trains[i], lam, keep, tg(rh)); if (b) { s += by.get(k).all.sse(b); n += by.get(k).all.n; } }); if (n && (!best || s / n < best.mse)) best = { mse: s / n, lam, rh }; }
  const folds = Object.fromEntries(keys.map((k, i) => [k, Array.from(fitSub(trains[i], best.lam, keep, tg(best.rh)))]));
  return { beta: Array.from(fitSub(all, best.lam, keep, tg(best.rh))), folds, lambda: best.lam, rho: best.rh, cvRmse: Math.sqrt(best.mse), n: all.n, days: all.days.size, halves: keys };
}
export const CANDS = { K: ['K', 1, 0], Kp: ['K', 1, 1], H: ['H', 1, 0], Hp: ['H', 1, 1], Hna: ['H', 0, 0], Hnap: ['H', 0, 1] };
if (mode === 'solve') {
  const G = loadG(), out = {};
  for (const v of VARS) for (const [c, [kind, annual, prox]] of Object.entries(CANDS)) { if (!KINDS[v].includes(kind)) continue; for (const g of [1, 2, 3, 4]) {
    const e = solve(G, v, kind, g, { prox, annual, lastHalf: '2026-11b' }); out[`${v}|${c}|${g}`] = e;
    if (v === 't' || v === 'td') out[`${v}|${c}~season|${g}`] = solve(G, v, kind, g, { prox: 0, annual, lastHalf: '2026-09b' });
    console.log(`${v}|${c}|${g} n ${e.n} Tage ${e.days} λ ${e.lambda} ρ ${e.rho?.toFixed(2) ?? '1'} CV-RMSE ${e.cvRmse.toFixed(3)}`); } }
  writeFileSync(join(dir, 'betas.json'), JSON.stringify(out));
}
if (mode === 'final') {
  const pick = JSON.parse(readFileSync(join(dir, 'choice.json'))), G = loadG(), out = {};
  for (const v of ['t', 'td']) for (const g of [1, 2, 3, 4]) { const [kind, annual, prox] = CANDS[pick.cand]; out[`${v}|${g}`] = solve(G, v, kind, g, { prox, annual, lastHalf: '9999' }); }
  writeFileSync(join(dir, 'final.json'), JSON.stringify(out)); console.log('final', Object.entries(out).map(([k, e]) => `${k}: n ${e.n} Tage ${e.days} λ ${e.lambda}`).join(' · '));
}
if (mode === 'eval') {
  // per file: sums per period|group|band|point|issue day for every candidate; aggregation in judge.mjs
  const B = JSON.parse(readFileSync(join(dir, 'betas.json'))), BANDS = JSON.parse(frz).heightBandsM, acc = {}, dot = (b) => { let s = 0; for (let i = 0; i < P; i++) s += b[i] * x[i]; return s; };
  for (const k of Object.keys(B)) { const e = B[k]; e.beta = Float64Array.from(e.beta); for (const h of Object.keys(e.folds)) e.folds[h] = Float64Array.from(e.folds[h]); }
  const names = { t: ['now', ...Object.keys(CANDS).flatMap((c) => [c, `${c}+f`, `${c}~s`, `${c}~s+f`]), 'rule'], td: ['now', ...Object.keys(CANDS).flatMap((c) => [c, `${c}~s`])], o: ['now', 'K', 'Kp'] };
  for (const r of rows(file)) {
    const src = r[C.src], iss = r[C.issueH], vh = r[C.validH]; let per;
    if (src === 1) per = vh < TRAIN_END ? 'cv' : iss >= hOf('2026-12-05T00:00:00Z') && iss < hOf('2026-12-31T00:00:00Z') ? 'judge' : null; else if (src === 3) per = 'proxy'; else per = 'run'; if (!per) continue;
    const g = grp(r[C.lead]), dh = r[C.dh], band = BANDS.filter((b) => dh > b).length, f = Math.min(1, Math.max(0, (dh - 100) / 400)), hk = halfOf(vh), rule = r[C.rule];
    const upd = (v, y, vals) => { const a = acc[`${v}|${per}${per === 'cv' && hk >= '2026-11a' ? 'N' : ''}|${g}|${band}|${r[C.pt]}|${Math.floor(iss / 24)}`] ??= new Float64Array(1 + 2 * vals.length); a[0]++; vals.forEach((q, i) => { a[1 + 2 * i] += Math.abs(q - y); a[2 + 2 * i] += q - y; }); };
    const b = (k) => { const e = B[k]; return per === 'judge' ? e.beta : e.folds[hk] ?? e.beta; };
    if (Number.isFinite(rule) && Number.isFinite(r[C.y_t]) && Number.isFinite(r[C.m_t])) {
      const fade = (q) => (1 - f) * q + f * rule, vals = [fade(r[C.m_t])]; let ok = true;
      let last = null; for (const [c, [kind]] of Object.entries(CANDS)) { if (kind !== last && !design(r, 't', kind)) { ok = false; break; } last = kind; const q = dot(b(`t|${c}|${g}`)), s = dot(B[`t|${c}~season|${g}`].beta); vals.push(q, fade(q), s, fade(s)); }
      if (ok) { vals.push(rule); upd('t', r[C.y_t], vals); }
    }
    if (Number.isFinite(r[C.y_td]) && Number.isFinite(r[C.m_td]) && Number.isFinite(rule)) { const vals = [Math.min(r[C.m_td], (1 - f) * r[C.m_t] + f * rule)]; let ok = true; let last = null; for (const [c, [kind]] of Object.entries(CANDS)) { if (kind !== last && !design(r, 'td', kind)) { ok = false; break; } last = kind; vals.push(dot(b(`td|${c}|${g}`)), dot(B[`td|${c}~season|${g}`].beta)); } if (ok) upd('td', r[C.y_td], vals); }
    for (const v of ['u', 'v', 'gust', 'clct']) { const y = r[C[`y_${v}`]], m = r[C[`m_${v}`]]; if (!Number.isFinite(y) || !Number.isFinite(m) || !design(r, v, 'K')) continue; const cl = v === 'clct' ? (q) => Math.min(100, Math.max(0, q)) : v === 'gust' ? (q) => Math.max(0, q) : (q) => q; upd(v, y, [cl(m), cl(dot(b(`${v}|K|${g}`))), cl(dot(b(`${v}|Kp|${g}`)))]); }
  }
  writeFileSync(join(dir, `acc-${file}.json`), JSON.stringify({ names, acc: Object.fromEntries(Object.entries(acc).map(([k, a]) => [k, Array.from(a)])) })); console.log(file, Object.keys(acc).length);
}
