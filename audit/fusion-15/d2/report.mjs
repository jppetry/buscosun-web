// D2 report tables from result.json (read only)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const D = process.argv[2];
const J = (f) => JSON.parse(readFileSync(join(D, f), 'utf8'));
const r = J('result.json'), counts = J('counts.json'), groups = J('groups.json');
const f = (x, d = 2) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
const A = r.acc;
const bm = (k) => { const x = A[k]; return x ? { n: x[0], bias: x[1] / x[0], mae: x[2] / x[0] } : null; };
const seasons = ['W23/24', 'S2023', 'W25/26', 'S2026', 'H2026'];
const bins = ['200-400', '400-600', '>600', 'valley', 'control'];
const binKeys = [...new Set(Object.keys(A).map((k) => k.split('|')[1]))];
console.log('binKeys', binKeys.join(' '));
// point 1
console.log('\n## P1 groups');
for (const [track, g] of Object.entries(groups)) {
  const st = Object.values(g.stations ?? {});
  const tally = {};
  for (const s of st) { const k = `${s.group ?? '-'}|${s.bin ?? '-'}|${s.country ?? s.cc ?? '?'}`; tally[k] = (tally[k] ?? 0) + 1; }
  console.log(track, JSON.stringify(tally));
  const v = st.filter((s) => s.group === 'valley').map((s) => s.dh ?? s.dhM).filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length) console.log(' valley dh min/med/max', v[0], v[Math.floor(v.length / 2)], v.at(-1));
  console.log(' sample', JSON.stringify(st[0]));
}
// point 2: stage table per season × bin
const stages = ['mix', 'pap4', 'learned', 'out', 'std', 'noL', 'a'];
console.log('\n## P2 bias/MAE all');
for (const s of seasons) for (const b of binKeys) {
  const row = stages.map((k) => { const m = bm(`${s}|${b}|all|${k}`); return m ? `${f(m.bias)}/${f(m.mae)}` : '–'; });
  const n = bm(`${s}|${b}|all|out`)?.n;
  console.log(`${s}\t${b}\tn=${n}\t${row.join('\t')}`);
}
for (const dim of ['stab', 'hour', 'lead']) {
  console.log(`\n## P2 by ${dim} (valley | control): out bias/MAE, pap4, learned, std, noL`);
  const dims = [...new Set(Object.keys(A).map((k) => k.split('|')[2]).filter((d) => d.startsWith(dim + ':')))].sort();
  for (const s of seasons) for (const g of ['valley', 'control']) for (const d of dims) {
    const m = bm(`${s}|${g}|${d}|out`); if (!m) continue;
    const row = ['pap4', 'learned', 'out', 'std', 'noL', 'a'].map((k) => { const x = bm(`${s}|${g}|${d}|${k}`); return x ? `${f(x.bias)}/${f(x.mae)}` : '–'; });
    console.log(`${s}\t${g}\t${d}\tn=${m.n}\t${row.join('\t')}`);
  }
}
// point 3
console.log('\n## P3 case C');
for (const [k, c] of Object.entries(r.caseC)) {
  if (k.endsWith('|steps')) { console.log(k, c.n, c.C, f(100 * c.C / c.n, 1) + '%'); continue; }
  const m = (p) => `${f(p[0] / c.n)}/${f(p[1] / c.n)}`;
  console.log(k, 'n', c.n, 'pap4', m(c.pap4), 'pap4A', m(c.pap4A), 'out', m(c.out), 'outA', m(c.outA), 'pool', f(c.pool / c.n, 0));
}
// point 4
console.log('\n## P4 counts (t1, dh<=-200) and learnedAdd');
for (const [k, c] of Object.entries(counts.cells).sort()) {
  const [t, b] = k.split('|');
  if (t === 't1' && (b.startsWith('-') || b.startsWith('<'))) console.log(k, JSON.stringify(c));
}
const small = Object.entries(counts.cells).filter(([, c]) => c.n < 1000);
console.log('cells < 1000:', small.length, small.slice(0, 30).map(([k, c]) => `${k}:${c.n}`).join(' '));
console.log('stab keys in counts:', [...new Set(Object.keys(counts.cells).map((k) => k.split('|')[2]))].join(' '));
for (const [k, l] of Object.entries(r.learnedAdd).sort()) {
  const [, , b] = k.split('|');
  if (!(b.startsWith('-') || b.startsWith('<'))) continue;
  const ck = k.split('|').slice(1).join('|');
  console.log(k, 'n', l[0], 'add', f(l[1] / l[0]), 'need(y-pap4)', f(l[2] / l[0]), 'train', counts.cells[ck]?.n ?? 'none');
}
// steps where b skipped: which learnedAdd cells have no/low counts
console.log('\n## learnedAdd cells with counts < 1000 or none');
for (const [k, l] of Object.entries(r.learnedAdd)) { const ck = k.split('|').slice(1).join('|'); const c = counts.cells[ck]; if (!c || c.n < 1000) console.log(k, l[0], c?.n ?? 'none'); }
console.log('\nruleAHits', r.ruleAHits, 'skipped', r.skipped, 'errors', r.errors);
