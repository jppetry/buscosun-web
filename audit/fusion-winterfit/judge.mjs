// fusion-winterfit: aggregation of fit.mjs eval. Rule: freeze-w.json.
//   node audit/fusion-winterfit/judge.mjs choose|judge|season|other <dir>
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'; import { join } from 'node:path';
const [mode, dir] = process.argv.slice(2), F = JSON.parse(readFileSync(new URL('freeze-w.json', import.meta.url)));
const acc = {}; let names;
for (const f of readdirSync(dir).filter((f) => f.startsWith('acc-'))) { const d = JSON.parse(readFileSync(join(dir, f))); names = d.names; for (const [k, a] of Object.entries(d.acc)) { const b = acc[k]; if (!b) acc[k] = a; else a.forEach((x, i) => { b[i] += x; }); } }
const E = Object.entries(acc).map(([k, a]) => { const [v, per, g, band, pt, day] = k.split('|'); return { v, per, g: +g, band: +band, pt: +pt, day: +day, a }; });
const BN = ['< −300', '−300…−100', '±100', '100–300', '300–600', '> 600'], GN = { 1: '0–48 h', 2: '49–120 h', 3: '121–240 h', 4: '241–336 h' };
/** Station-balanced mean: first per station, then over stations. */
const stat = (rows, i) => { const p = new Map(); for (const e of rows) { const q = p.get(e.pt) ?? [0, 0, 0]; q[0] += e.a[0]; q[1] += e.a[1 + 2 * i]; q[2] += e.a[2 + 2 * i]; p.set(e.pt, q); } let m = 0, b = 0; for (const q of p.values()) { m += q[1] / q[0]; b += q[2] / q[0]; } return { st: p.size, mae: m / p.size, bias: b / p.size }; };
const sel = (v, pers, g, band) => E.filter((e) => e.v === v && pers.includes(e.per) && e.g === g && (band == null || e.band === band));
let seed = 17; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function boot(rows, i, j, draws = 1000) { // difference i − j, resampled blocks of 5 issue days
  const by = new Map(); for (const e of rows) { const b = Math.floor(e.day / 5); if (!by.has(b)) by.set(b, new Map()); const m = by.get(b), q = m.get(e.pt) ?? [0, 0]; q[0] += e.a[0]; q[1] += e.a[1 + 2 * i] - e.a[1 + 2 * j]; m.set(e.pt, q); }
  const bl = [...by.values()], out = []; for (let d = 0; d < draws; d++) { const s = new Map(); for (let k = 0; k < bl.length; k++) for (const [pt, q] of bl[Math.floor(rnd() * bl.length)]) { const r = s.get(pt) ?? [0, 0]; r[0] += q[0]; r[1] += q[1]; s.set(pt, r); } let m = 0; for (const r of s.values()) m += r[1] / r[0]; out.push(m / s.size); }
  out.sort((a, b) => a - b); return [out[Math.floor(draws * 0.05)], out[Math.floor(draws * 0.95)]];
}
const f2 = (x) => (x >= 0 ? ' ' : '') + x.toFixed(2);
if (mode === 'choose') {
  const cand = names.t.map((n, i) => ({ n, i })).filter((c) => !c.n.includes('~s'));
  const score = (pers, i) => { let s = 0, n = 0; for (const g of [1, 2, 3, 4]) for (let b = 0; b < 6; b++) { const r = sel('t', pers, g, b); if (!r.length) continue; const q = stat(r, i); if (q.st < 8) continue; s += q.mae; n++; } return s / n; };
  const list = cand.map((c) => { const si = names.t.indexOf(c.n.replace(/^(\w+?)(\+f)?$/, '$1~s$2')); return { ...c, cv: score(['cv', 'cvN'], c.i), nov: score(['cvN'], c.i), season: si >= 0 ? score(['cvN'], si) : null }; }).sort((a, b) => a.cv - b.cv);
  console.log('Variante  MAE ungesehen Sep–Nov | nur Nov | Nov, gelernt bis Sep'); for (const c of list) console.log(c.n.padEnd(8), c.cv.toFixed(3), c.nov.toFixed(3), c.season?.toFixed(3) ?? '–');
  const elig = list.filter((c) => c.season != null && c.cv <= 1.02 * list.find((x) => x.season != null).cv).sort((a, b) => a.season - b.season)[0];
  writeFileSync(join(dir, 'choice.json'), JSON.stringify({ variant: elig.n, cand: elig.n.replace('+f', ''), fade: elig.n.endsWith('+f') })); console.log('gewählt:', elig.n);
}
if (mode === 'judge') {
  const ch = JSON.parse(readFileSync(join(dir, 'choice.json'))), res = [];
  for (const v of ['t', 'td']) { const ni = names[v].indexOf(v === 't' ? ch.variant : ch.cand); for (const g of [1, 2, 3, 4]) { const all = sel(v, ['judge'], g), A = stat(all, 0), B = stat(all, ni), ci = boot(all, ni, 0); let harm = false; const lines = [];
    for (let b = 0; b < 6; b++) { const r = sel(v, ['judge'], g, b); if (!r.length) continue; const a = stat(r, 0), q = stat(r, ni), c = boot(r, ni, 0, 400), bad = a.st >= 8 && q.mae - a.mae > 0.05 && c[0] > 0; harm ||= bad; lines.push({ band: BN[b], stations: a.st, now: a.mae, new: q.mae, biasNow: a.bias, biasNew: q.bias, ci: c, bad }); }
    const ok = ci[1] < 0 && !harm; res.push({ v, g, now: A.mae, new: B.mae, biasNow: A.bias, biasNew: B.bias, ci, harm, ok, lines });
    console.log(`\n${v} ${GN[g]}: ${A.mae.toFixed(2)} (${f2(A.bias)}) → ${B.mae.toFixed(2)} (${f2(B.bias)})  Δ [${f2(ci[0])}, ${f2(ci[1])}] ${ok ? 'BESSER' : harm ? 'SCHADEN in einem Band' : 'kein Nachweis'}`);
    for (const l of lines) console.log(`   ${l.band.padEnd(11)} ${String(l.stations).padStart(3)} St. ${l.now.toFixed(2)} (${f2(l.biasNow)}) → ${l.new.toFixed(2)} (${f2(l.biasNew)}) [${f2(l.ci[0])}, ${f2(l.ci[1])}]${l.bad ? ' !' : ''}`); } }
  writeFileSync(join(dir, 'judge.json'), JSON.stringify({ choice: ch, res }, null, 1));
}
if (mode === 'season') { const ch = JSON.parse(readFileSync(join(dir, 'choice.json'))); for (const per of ['proxy', 'run']) for (const v of ['t', 'td']) { const ni = names[v].indexOf(v === 't' ? ch.variant : ch.cand); for (const g of [1, 2, 3, 4]) { const r = sel(v, [per], g); if (!r.length) continue; const a = stat(r, 0), b = stat(r, ni); console.log(per, v, GN[g], `${a.mae.toFixed(2)} (${f2(a.bias)}) → ${b.mae.toFixed(2)} (${f2(b.bias)})`); } } }
if (mode === 'other') for (const v of ['u', 'v', 'gust', 'clct']) for (const g of [1, 2, 3, 4]) { const r = sel(v, ['judge'], g); if (!r.length) continue; console.log(v, GN[g], ['now', 'K', 'Kp'].map((n, i) => { const q = stat(r, i); return `${n} ${q.mae.toFixed(2)} (${f2(q.bias)})`; }).join(' · '), 'K−now', boot(r, 1, 0).map(f2).join(' … ')); }
