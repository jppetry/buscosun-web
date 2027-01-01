// fusion-hoehe: choice and verdict exactly as frozen in freeze-h.json.   node audit/fusion-hoehe/judge.mjs <tmpDir> <parts>
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
const here = new URL('.', import.meta.url), txt = readFileSync(new URL('freeze-h.json', here), 'utf8').replace(/\r\n/g, '\n'), sha = createHash('sha256').update(txt).digest('hex');
if (sha !== readFileSync(new URL('freeze-h.sha256', here), 'utf8').split(/\s+/)[0]) throw new Error('freeze-h.json changed');
const F = JSON.parse(txt), [tmp, parts] = process.argv.slice(2), I = F.verdict.interval;
const rows = []; for (let i = 0; i < +parts; i++) for (const [k, a] of Object.entries(JSON.parse(readFileSync(join(tmp, `acc-${i}.json`))))) { const [period, tier, band, id, day] = k.split('|'); rows.push({ period, tier, band, id, day, a }); }
const C = { now: 1, fade: 2, flat: 3, off: 4 }, TD = { now: 6, fade: { clip: 7, shift: 8 }, flat: { clip: 9, shift: 10 } };
const sel = (p, t, hi) => rows.filter((r) => r.period === p && r.tier === t && (hi ? r.band !== '100-300' : r.band === '100-300'));
const mean = (rs, c, n = 0) => { let s = 0, m = 0; for (const r of rs) { s += r.a[c]; m += r.a[n]; } return m ? s / m : null; };
const T3 = ['t1', 't2', 't3'], avg = (f) => T3.reduce((s, t) => s + f(t), 0) / 3;
function ci(rs, c1, c0, n = 0) {
  const one = (key) => { const g = {}; for (const r of rs) { const x = g[r[key]] ??= [0, 0]; x[0] += r.a[c1] - r.a[c0]; x[1] += r.a[n]; } const v = Object.values(g); let sd = I.seed >>> 0; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 2 ** 32; };
    const xs = []; for (let k = 0; k < I.draws; k++) { let a = 0, b = 0; for (let j = 0; j < v.length; j++) { const q = v[Math.floor(rnd() * v.length)]; a += q[0]; b += q[1]; } xs.push(a / b); } xs.sort((a, b) => a - b); return [xs[Math.floor(xs.length * (1 - I.level) / 2)], xs[Math.ceil(xs.length * (1 + I.level) / 2) - 1], v.length]; };
  const s = one('id'), d = one('day'), w = s[1] - s[0] >= d[1] - d[0] ? s : d; return { est: mean(rs, c1, n) - mean(rs, c0, n), lo: w[0], hi: w[1], stations: s[2], days: d[2], n: rs.reduce((q, r) => q + r.a[n], 0) };
}
const score = Object.fromEntries(['now', 'fade', 'flat', 'off'].map((v) => [v, avg((t) => mean(sel('choose', t, true), C[v]))]));
const pick = score.fade <= score.flat ? 'fade' : 'flat', tdScore = Object.fromEntries(['clip', 'shift'].map((q) => [q, avg((t) => mean(sel('choose', t, true), TD[pick][q], 5))])), tdPick = tdScore.clip <= tdScore.shift ? 'clip' : 'shift';
const table = {}; for (const p of ['choose', 'judge']) for (const t of T3) for (const b of ['100-300', '300-600', '>600']) { const rs = rows.filter((r) => r.period === p && r.tier === t && r.band === b); if (rs.length) table[`${p} ${t} ${b}`] = { n: rs.reduce((q, r) => q + r.a[0], 0), stations: new Set(rs.map((r) => r.id)).size, mae: Object.fromEntries(Object.entries(C).map(([v, c]) => [v, +mean(rs, c).toFixed(2)])), bias: Object.fromEntries(Object.entries(C).map(([v, c]) => [v, +mean(rs, c + 10).toFixed(2)])), td: { now: +mean(rs, 6, 5)?.toFixed(2), clip: +mean(rs, TD[pick].clip, 5)?.toFixed(2), shift: +mean(rs, TD[pick].shift, 5)?.toFixed(2) } }; }
const v = Object.fromEntries(T3.map((t) => [t, { high: ci(sel('judge', t, true), C[pick], C.now), low: ci(sel('judge', t, false), C[pick], C.now), td: ci(sel('judge', t, true), TD[pick][tdPick], TD.now, 5) }]));
const carries = v.t1.high.hi < 0 && v.t2.high.hi < 0 && v.t3.high.lo <= 0 && T3.every((t) => v[t].low.est <= 0.05), tdOk = T3.every((t) => v[t].td.lo <= 0);
writeFileSync(new URL('result-h.json', here), JSON.stringify({ freeze: sha, score, pick, tdScore, tdPick, verdict: { carries, tdOk, ...v }, table }, null, 1));
console.log('Wahl', score, '→', pick, '| Td', tdScore, '→', tdPick); console.log('URTEIL', { carries, tdOk }); for (const t of T3) console.log(t, JSON.stringify(v[t], (k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)));
for (const [k, x] of Object.entries(table)) console.log(k.padEnd(20), x.n, x.stations, 'MAE', JSON.stringify(x.mae), 'Bias', JSON.stringify(x.bias), 'Td', JSON.stringify(x.td));
