#!/usr/bin/env node
// GM-T2 extract — per pair and window the inputs the scores need, from the files fetch.mjs copied (pinned commits, blob-hash checked).
// Same computation as score.mjs (GM-T), kept per pair instead of per station, plus C (Σ sn without the country factor) and the pair's `at`/own.
// Output pairs2.json is committed, so score2.mjs re-runs from the repo alone.
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-schneemodell/gmt/extract2.mjs <dataDir> <gmtDir> <repoRoot>
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const [data, dir, repo] = process.argv.slice(2);
const FZ = JSON.parse(readFileSync(join(dir, 'freeze.json'), 'utf8'));
const { atElevation } = await import(pathToFileURL(join(repo, 'scripts/glacier/lib/snowpackcore.mjs')).href);
const H = 3_600_000;
const J = (p) => JSON.parse((p.endsWith('.gz') ? gunzipSync(readFileSync(p)) : readFileSync(p)).toString('utf8'));
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const stations = new Set(FZ.stations.list.map((s) => s.id));
const wxRuns = FZ.sources['buscosun-data'].runs.slice().sort();
const rows = (run) => { const p = [join(data, 'rows', `${run}.json`), join(data, 'rows-cache', `${run}.json`)].find(existsSync); return J(p); };
const memo = new Map();
const chunks = (run) => {
  if (memo.has(run)) return memo.get(run);
  const d = join(data, 'wx', run), m = new Map();
  for (const f of readdirSync(d).filter((f) => f.endsWith('.json') && !f.startsWith('col-'))) { const x = J(join(d, f)); for (const [id, g] of Object.entries(x.glaciers)) m.set(id, { region: f.slice(0, -5), g }); }
  memo.set(run, m); return m;
};
const out = [];
for (const w of FZ.period.windows) {
  const tA = runMs(w.A), tB = runMs(w.B), hourRun = [];
  for (let t = tA; t < tB; t += H) { const r = wxRuns.filter((x) => runMs(x) <= t).pop(); hourRun.push({ r, h: Math.round((t - runMs(r)) / H) }); }
  const RB = rows(w.B), RHO = RB.rules.density.rhoNew, Freg = RB.rules.precip.regions, rowB = new Map(RB.glaciers.map((g) => [g.id, g]));
  const pa = J(join(data, 'archive', `pairs-${w.A}.json.gz`)), pb = J(join(data, 'archive', `pairs-${w.B}.json.gz`));
  const byA = new Map(pa.pairs.map((p) => [`${p.g}|${p.s}`, p]));
  for (const p of pb.pairs) {
    if (!stations.has(p.s)) continue;
    const q = byA.get(`${p.g}|${p.s}`); if (!q) continue;
    let dv = null, dvSrc = null;
    if (p.v != null && q.v != null) { dv = p.v - q.v; dvSrc = 'v'; } else if (p.hsd?.h24 != null) { dv = p.hsd.h24; dvSrc = 'hsd'; }
    if (dv == null) continue;
    const gb = rowB.get(p.g);
    let fresh = null, c = null, P = null, F = null, own = null;
    if (gb) {
      own = gb.f === 'own';
      const owner = own ? p.g : gb.f, ro = rowB.get(owner) ?? gb;
      const lev = [0, 1, 2].map((l) => { if (owner === p.g) return l; let k = 0; for (let j = 1; j < 3; j++) if (Math.abs(ro.z[j] - gb.z[l]) < Math.abs(ro.z[k] - gb.z[l])) k = j; return k; });
      const S = [0, 0, 0]; let PP = 0, ok = true, region = null;
      for (const { r, h } of hourRun) {
        const ch = chunks(r).get(owner);
        if (!ch || h >= ch.g.p.length) { ok = false; break; }
        region = ch.region; PP += ch.g.p[h];
        for (let l = 0; l < 3; l++) S[l] += ch.g.sn[lev[l]][h];
      }
      F = region ? Freg[region]?.F ?? null : null;
      if (ok && F) { fresh = atElevation(gb.z, S.map((s) => (F * s * 100) / RHO), p.z).v; c = atElevation(gb.z, S.map((s) => (s * 100) / RHO), p.z).v; P = PP; }
    }
    out.push({ A: w.A, B: w.B, s: p.s, g: p.g, at: p.at, own, F, dv: r2(dv), dvSrc, hsd24: p.hsd?.h24 ?? null, dm: r2(p.m - q.m), hn24: p.hn[0], fresh: r2(fresh), c: r2(c), P: r2(P) });
  }
}
const doc = { kind: 'gm-t2/pairs', builtAt: new Date().toISOString(), freeze: createHash('sha256').update(readFileSync(join(dir, 'freeze.json'), 'utf8').replace(/\r\n/g, '\n')).digest('hex'), rounding: 'cm and mm to 0.01', pairs: out };
writeFileSync(join(dir, 'pairs2.json'), JSON.stringify(doc) .replace(/\},\{/g, '},\n{') + '\n');
console.log(JSON.stringify({ pairs: out.length, own: out.filter((x) => x.own).length, inside: out.filter((x) => x.at === 'inside').length, noModel: out.filter((x) => x.fresh == null).length }));
