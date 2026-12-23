#!/usr/bin/env node
// GM-T3, descriptive after the verdicts (not part of freeze3): temperature error by lead 0…47 h from the published weather rows.
// For every temperature pair (ta present) of the f15-checked-obs runs: Fusion t of the glacier's three published elevations at the station
// elevation (atElevation, as the pairs do) against the station in the archived hour slot (stamp −60/+15 min). Check first: the value at
// lead 24 must equal ta.f[1] of the pair.
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-schneemodell/gmt3/lead3.mjs <dataDir> <repoRoot>
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const [data, repo] = process.argv.slice(2);
const { atElevation } = await import(pathToFileURL(join(repo, 'scripts/glacier/lib/snowpackcore.mjs')).href);
const H = 3_600_000;
const J = (p) => JSON.parse((p.endsWith('.gz') ? gunzipSync(readFileSync(p)) : readFileSync(p)).toString('utf8'));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const man = J(join(data, 'manifest.json'));
const rows = new Map(J(join(data, 'rows', '2026120117.json')).glaciers.map((g) => [g.id, g]));
const slotMemo = new Map();
const slot = (h) => { if (!slotMemo.has(h)) { const p = join(data, 'archive', `stn-${h}.json.gz`); slotMemo.set(h, existsSync(p) ? (() => { const d = J(p); return { ...d.stations, ...(d.ext?.stations ?? {}) }; })() : null); } return slotMemo.get(h); };
const truth = (s, ms) => { const e = slot(runOf(ms))?.[s]; if (!e || !Number.isFinite(e.v?.t)) return null; const a = (ms - Date.parse(e.t)) / 60_000; return a <= 60 && a >= -15 ? e.v.t : null; };
const byLead = Array.from({ length: 48 }, () => []);
let check = { n: 0, maxDiff: 0 };
const cut = process.argv[4] ?? '2026113016', until = process.argv[5] ?? '9999999999';
for (const R of man.pairRuns.filter((r) => r >= cut && r <= until)) {
  const d = J(join(data, 'archive', `pairs-${R}.json.gz`)), t0 = d.atMs;
  const wx = new Map(); for (const f of readdirSync(join(data, 'wx', R))) { const x = J(join(data, 'wx', R, f)); for (const [id, g] of Object.entries(x.glaciers)) wx.set(id, g); }
  const per = new Map(); // station → lead → forecasts
  for (const p of d.pairs) {
    if (!p.ta) continue;
    const w = wx.get(p.g), z = rows.get(p.g)?.z; if (!w?.t || !z) continue;
    for (let h = 0; h < 48; h++) {
      const f = atElevation(z, w.t.map((a) => a[h]), p.z).v;
      if (h === 24 && Number.isFinite(p.ta.f[1])) { check.n++; check.maxDiff = Math.max(check.maxDiff, Math.abs(Math.round(f * 10) / 10 - p.ta.f[1])); }
      const k = `${p.s}|${h}`; (per.get(k) ?? per.set(k, { s: p.s, h, f: [], v0: p.ta.v }).get(k)).f.push(f);
    }
  }
  for (const u of per.values()) { const v = u.h === 0 ? u.v0 : truth(u.s, t0 + u.h * H); if (v == null) continue; byLead[u.h].push({ e: median(u.f) - v, p: u.h === 0 ? null : u.v0 - v }); }
}
const out = byLead.map((L, h) => ({ h, n: L.length, mae: mean(L.map((x) => Math.abs(x.e))), bias: mean(L.map((x) => x.e)), persMae: h ? mean(L.map((x) => Math.abs(x.p))) : null }));
console.log(JSON.stringify(check));
for (let b = 0; b < 48; b += 6) { const L = byLead.slice(b, b + 6).flat(); console.log(`+${b}…${b + 5} h n ${L.length} MAE ${mean(L.map((x) => Math.abs(x.e))).toFixed(2)} bias ${mean(L.map((x) => x.e)).toFixed(2)} pers ${b ? mean(L.map((x) => Math.abs(x.p))).toFixed(2) : '–'}`); }
console.log(out.slice(36).map((x) => `${x.h}:${x.bias?.toFixed(1)}`).join(' '));
if (process.argv[6]) writeFileSync(process.argv[6], JSON.stringify(out, null, 1));
