#!/usr/bin/env node
/**
 * NS5 — forecast-conditional table of buscosun Fusion 15 new snow (day 0) against the SLF manual sites, and the trace threshold of the
 * glacier ladder, by freeze5.json (the script checks its hash). Writes report5.json and tables5.md.
 *
 *   node audit/neuschnee-slf/ns5-conditional.mjs
 * Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, SLF_ATTRIBUTION, alpineOf, sha256 } from './ns-lib.mjs';

const text = readFileSync(join(HERE, 'freeze5.json'), 'utf8').replace(/\r\n/g, '\n');
const hash = sha256(Buffer.from(text, 'utf8'));
if (hash !== readFileSync(join(HERE, 'freeze5.sha256'), 'utf8').trim().split(/\s+/)[0]) throw new Error('freeze5.json hash differs');
const FZ = JSON.parse(text);
const doc = JSON.parse(readFileSync(FZ.data.split(':').slice(0, 2).join(':').split(' ')[0].replace(/:$/, ''), 'utf8'));
const site = new Map(doc.sites.map((s) => [s.id, { ...s, south: alpineOf(s.lat, s.lon) === 'south-alpine' }]));
const rows = doc.rows.map((o) => ({ ...o, s: site.get(o.id), fc: o.x.SW }));
const q = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const rhoOf = (set) => { let a = 0, b = 0; for (const o of set) if ((o.hn >= 5 || o.hnw >= 5) && o.hnw > 0 && o.hn > 0) { a += o.hnw; b += o.hn; } return (100 * a) / b; };
const SETS = { all: () => true, ge2000: (o) => o.s.elev >= 2000, south: (o) => o.s.south, notSouth: (o) => !o.s.south };
const table = {};
for (const [name, f] of Object.entries(SETS)) {
  const set = rows.filter(f), rho = rhoOf(set);
  table[name] = { readings: set.length, sites: new Set(set.map((o) => o.id)).size, rho: r2(rho), bins: FZ.bins.map(([lo, hi]) => {
    const b = set.filter((o) => o.fc >= lo && (hi == null || o.fc < hi));
    const w = b.map((o) => (o.hnw > 0 ? o.hnw : (o.hn * rho) / 100));
    const mf = b.reduce((s, o) => s + o.fc, 0) / b.length, mo = w.reduce((s, x) => s + x, 0) / b.length;
    return { bin: `${lo}–${hi ?? ''}`, n: b.length, thin: b.length < 30, snowShare: r3(b.filter((o) => o.hn >= 1).length / b.length), median: r2(q(w, 0.5)), p10: r2(q(w, 0.1)), p90: r2(q(w, 0.9)), meanFc: r2(mf), meanObs: r2(mo), ratio: r3(mo / mf), medianHn: r2(q(b.map((o) => o.hn), 0.5)) };
  }) };
}
// south gap in this view
const gapBins = [4, 5].map((i) => { const s = table.south.bins[i], ns = table.notSouth.bins[i]; return { bin: s.bin, south: s.ratio, notSouth: ns.ratio, n: s.n, thin: s.thin, gap: r3(s.ratio - ns.ratio) }; });   // freeze5 southGap: south ratio at least 0.15 ABOVE notSouth
const southGap = gapBins.some((g) => g.thin) ? 'thin, not judged' : gapBins.every((g) => g.gap >= 0.15) ? 'survives' : 'does not survive';
// threshold
let T = 0.5;
for (const e of [0.5, 1, 2, 5]) { const below = table.all.bins.filter((b, i) => FZ.bins[i][1] != null && FZ.bins[i][1] <= e); if (below.length && below.every((b) => b.snowShare < 0.5)) T = e; }
const ORD = { 2: 'zweiten', 3: 'dritten', 4: 'vierten', 5: 'fünften', 6: 'sechsten', 7: 'siebten', 8: 'achten', 9: 'neunten', 10: 'zehnten' };
const words = (s) => { const n = Math.round(1 / s); return n > 10 ? 'an weniger als jedem zehnten solchen Tag schneit es' : `an etwa jedem ${ORD[Math.max(2, n)]} solchen Tag schneit es`; };
const traceBins = table.all.bins.map((b, i) => ({ lo: FZ.bins[i][0], hi: FZ.bins[i][1], share: b.snowShare, words: FZ.bins[i][1] != null && FZ.bins[i][1] <= T ? words(b.snowShare) : null })).filter((b) => b.words);
const out = { kind: 'ns5/report', builtAt: new Date().toISOString(), freeze5: hash, attribution: SLF_ATTRIBUTION, table, southGap: { verdict: southGap, bins: gapBins }, threshold: T, traceBins };
writeFileSync(join(HERE, 'report5.json'), `${JSON.stringify(out, null, 1)}\n`);
const pc = (x) => (x == null ? '–' : `${Math.round(x * 100)} %`), nm = (x) => (x == null ? '–' : String(x).replace('.', ','));
const L = ['# NS5 — forecast-conditional table (freeze5.json)', '', `freeze5 ${hash} · buscosun Fusion 15, day 0 (lead 1–3 h), 102 SLF manual sites, winters 2023/24–2025/26`, ''];
for (const [name, t] of Object.entries(table)) {
  L.push(`## ${name} (${t.readings} readings, ${t.sites} sites, ρ ${nm(t.rho)} kg/m³)`, '', '| forecast mm | n | snow day | measured median (p10–p90) mm | mean fc → obs | ratio | median HN cm |', '|---|---|---|---|---|---|---|');
  for (const b of t.bins) L.push(`| ${b.bin} | ${b.n}${b.thin ? ' ⚠' : ''} | ${pc(b.snowShare)} | ${nm(b.median)} (${nm(b.p10)}–${nm(b.p90)}) | ${nm(b.meanFc)} → ${nm(b.meanObs)} | ${nm(b.ratio)} | ${nm(b.medianHn)} |`);
  L.push('');
}
L.push(`## South gap: ${southGap}`, '', ...gapBins.map((g) => `- ${g.bin} mm: south ${nm(g.south)} (n ${g.n}) vs not south ${nm(g.notSouth)} → gap ${nm(g.gap)}`), '', `## Threshold T = ${T} mm`, '', ...traceBins.map((b) => `- ${b.lo}–${b.hi} mm: ${pc(b.share)} → „${b.words}“`), '', `Source of the measurements: ${SLF_ATTRIBUTION.source}, ${SLF_ATTRIBUTION.link} (${SLF_ATTRIBUTION.licence}).`, '');
writeFileSync(join(HERE, 'tables5.md'), L.join('\n'));
console.log(L.join('\n'));
