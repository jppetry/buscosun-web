#!/usr/bin/env node
// GM-T score — applies the frozen rule (freeze.json, sha256 checked, LF-normalised) to the fetched files. Verdicts come from this script only.
//   node score.mjs <dataDir> <freezeDir> <repoRoot> <outJson>
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const [data, fdir, repo, outJson] = process.argv.slice(2);
const ftext = readFileSync(join(fdir, 'freeze.json'), 'utf8').replace(/\r\n/g, '\n');
const sha = createHash('sha256').update(ftext).digest('hex');
const want = readFileSync(join(fdir, 'freeze.sha256'), 'utf8').trim().split(/\s+/)[0];
if (sha !== want) throw new Error(`freeze.json changed: ${sha} ≠ ${want}`);
const FZ = JSON.parse(ftext);
const { atElevation } = await import(pathToFileURL(join(repo, 'scripts/glacier/lib/snowpackcore.mjs')).href);

const H = 3_600_000;
const J = (p) => JSON.parse((p.endsWith('.gz') ? gunzipSync(readFileSync(p)) : readFileSync(p)).toString('utf8'));
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const sum = (a) => a.reduce((s, v) => s + v, 0);
const stations = new Map(FZ.stations.list.map((s) => [s.id, s]));
const wxRuns = FZ.sources['buscosun-data'].runs.slice().sort();
const pairs = (run) => J(join(data, 'archive', `pairs-${run}.json.gz`));
const rows = (run) => { const p = [join(data, 'rows', `${run}.json`), join(data, 'rows-cache', `${run}.json`)].find(existsSync); if (!p) throw new Error(`no rows for ${run}`); return J(p); };
// forcing chunks: glacier id → { region, g } per run
const chunkMemo = new Map();
const chunks = (run) => {
  if (chunkMemo.has(run)) return chunkMemo.get(run);
  const d = join(data, 'wx', run), m = new Map();
  for (const f of readdirSync(d).filter((f) => f.endsWith('.json') && !f.startsWith('col-'))) { const x = J(join(d, f)); for (const [id, g] of Object.entries(x.glaciers)) m.set(id, { region: f.slice(0, -5), g }); }
  chunkMemo.set(run, m); return m;
};
const rhoOf = new Set();
const sw = [];
const chainOf = {};
for (const w of FZ.period.windows) {
  const tA = runMs(w.A), tB = runMs(w.B);
  // hour → run (latest run at or before the hour)
  const hourRun = [];
  for (let t = tA; t < tB; t += H) { const r = wxRuns.filter((x) => runMs(x) <= t).pop(); hourRun.push({ r, h: Math.round((t - runMs(r)) / H) }); }
  chainOf[`${w.A}-${w.B}`] = [...new Set(hourRun.map((x) => x.r))];
  const RB = rows(w.B); rhoOf.add(RB.rules.density.rhoNew);
  const RHO = RB.rules.density.rhoNew, Freg = RB.rules.precip.regions;
  const rowB = new Map(RB.glaciers.map((g) => [g.id, g]));
  const pa = pairs(w.A), pb = pairs(w.B);
  const byA = new Map(pa.pairs.map((p) => [`${p.g}|${p.s}`, p]));
  const perSt = new Map();
  for (const p of pb.pairs) {
    if (!stations.has(p.s)) continue;
    const q = byA.get(`${p.g}|${p.s}`); if (!q) continue;
    let dv = null, dvSrc = null;
    if (p.v != null && q.v != null) { dv = p.v - q.v; dvSrc = 'v'; } else if (p.hsd?.h24 != null) { dv = p.hsd.h24; dvSrc = 'hsd'; }
    const gb = rowB.get(p.g);
    let fresh = null, P = null;
    if (gb) {
      const owner = gb.f === 'own' ? p.g : gb.f, ro = rowB.get(owner) ?? gb;
      const lev = [0, 1, 2].map((l) => { if (owner === p.g) return l; let k = 0; for (let j = 1; j < 3; j++) if (Math.abs(ro.z[j] - gb.z[l]) < Math.abs(ro.z[k] - gb.z[l])) k = j; return k; });
      const S = [0, 0, 0]; let PP = 0, ok = true, region = null;
      for (const { r, h } of hourRun) {
        const c = chunks(r).get(owner);
        if (!c || h >= c.g.p.length) { ok = false; break; }
        region = c.region; PP += c.g.p[h];
        for (let l = 0; l < 3; l++) S[l] += c.g.sn[lev[l]][h];
      }
      const F = region ? Freg[region]?.F : null;
      if (ok && F) { fresh = atElevation(gb.z, S.map((s) => (F * s * 100) / RHO), p.z).v; P = PP; }
    }
    const e = perSt.get(p.s) ?? []; e.push({ g: p.g, dv, dvSrc, hsd24: p.hsd?.h24 ?? null, dm: p.m - q.m, hn24: p.hn[0], fresh, P }); perSt.set(p.s, e);
  }
  for (const [s, L] of perSt) {
    const st = stations.get(s), withDv = L.filter((x) => x.dv != null);
    if (!withDv.length) continue;
    sw.push({ A: w.A, B: w.B, seed: w.seed, s, net: st.net, z: st.z, band: st.band, country: st.country, n: withDv.length, dvSrc: withDv[0].dvSrc,
      dv: median(withDv.map((x) => x.dv)), hsd24: median(withDv.map((x) => x.hsd24)), dm: median(withDv.map((x) => x.dm)), hn24: median(withDv.map((x) => x.hn24)),
      fresh: median(withDv.map((x) => x.fresh)), P: median(withDv.map((x) => x.P)) });
  }
}
// classification
const ev = FZ.criteria, sgn = (x) => (Math.abs(x) < ev.b.signTolerance ? 0 : Math.sign(x));
for (const x of sw) x.kind = x.dv >= 5 ? 'event' : x.dv < 0.5 && x.P != null && x.P < 1 ? 'dry' : 'neither';
const events = sw.filter((x) => x.kind === 'event' && x.fresh != null), dry = sw.filter((x) => x.kind === 'dry');
for (const x of events) { x.ratio = x.fresh / x.dv; x.within = x.ratio >= ev.a.within[0] && x.ratio <= ev.a.within[1]; }
for (const x of dry) x.same = sgn(x.dm) === sgn(x.dv);
// (a)
const aShare = events.length ? events.filter((x) => x.within).length / events.length : null;
const a = { events: events.length, within: events.filter((x) => x.within).length, share: aShare, medianRatio: median(events.map((x) => x.ratio)),
  verdict: events.length < ev.a.minEvents ? 'too thin' : aShare >= ev.a.minShare ? 'pass' : 'fail' };
// (b)
const bShare = dry.length ? dry.filter((x) => x.same).length / dry.length : null;
const signTab = {}; for (const x of dry) { const k = `model ${sgn(x.dm)} / station ${sgn(x.dv)}`; signTab[k] = (signTab[k] ?? 0) + 1; }
const b = { stationDays: dry.length, same: dry.filter((x) => x.same).length, share: bShare, medianModel: median(dry.map((x) => x.dm)), medianStation: median(dry.map((x) => x.dv)), signs: signTab,
  verdict: dry.length < ev.b.minStationDays ? 'too thin' : bShare >= ev.b.minShare ? 'pass' : 'fail' };
// (c)
const byC = {};
for (const x of events) (byC[x.country] ??= []).push(x);
const cc = Object.fromEntries(Object.entries(byC).sort().map(([k, L]) => [k, { events: L.length, sumModel: sum(L.map((x) => x.fresh)), sumStation: sum(L.map((x) => x.dv)), bias: sum(L.map((x) => x.fresh)) / sum(L.map((x) => x.dv)) - 1, medianRatio: median(L.map((x) => x.ratio)), enough: L.length >= ev.c.minEventsPerCountry }]));
const q = Object.values(cc).filter((x) => x.enough);
const c = { byCountry: cc, verdict: !q.length ? 'too thin' : q.some((x) => Math.abs(x.bias) > ev.c.maxAbs) ? 'fail' : 'pass', thinCountries: Object.entries(cc).filter(([, x]) => !x.enough).map(([k]) => k) };
// breakdowns
const group = (L, key) => { const m = {}; for (const x of L) (m[key(x)] ??= []).push(x); return Object.fromEntries(Object.entries(m).sort().map(([k, G]) => [k, { n: G.length, dv: median(G.map((x) => x.dv)), fresh: median(G.map((x) => x.fresh)), hn24: median(G.map((x) => x.hn24)), P: median(G.map((x) => x.P)), ratio: median(G.map((x) => x.ratio)), sumBias: G[0].ratio != null ? sum(G.map((x) => x.fresh)) / sum(G.map((x) => x.dv)) - 1 : null, same: G[0].same != null ? G.filter((x) => x.same).length / G.length : null, dm: median(G.map((x) => x.dm)) }])); };
const report = {
  test: 'GM-T', freezeSha256: sha, scoredAt: new Date().toISOString(), rhoNew: [...rhoOf], chains: chainOf,
  counts: { stationWindows: sw.length, events: sw.filter((x) => x.kind === 'event').length, eventsWithModel: events.length, dry: dry.length, neither: sw.filter((x) => x.kind === 'neither').length, noP: sw.filter((x) => x.P == null).length, dvFromHsd: sw.filter((x) => x.dvSrc === 'hsd').length,
    perWindow: Object.fromEntries(FZ.period.windows.map((w) => [`${w.A}-${w.B}`, { stationWindows: sw.filter((x) => x.B === w.B).length, events: events.filter((x) => x.B === w.B).length, dry: dry.filter((x) => x.B === w.B).length }])) },
  verdicts: { a, b, c },
  events: { byCountry: group(events, (x) => x.country), byBand: group(events, (x) => String(x.band)), byNet: group(events, (x) => x.net), byWindow: group(events, (x) => x.B) },
  dry: { byCountry: group(dry, (x) => x.country), byBand: group(dry, (x) => String(x.band)), byWindow: group(dry, (x) => x.B) },
  hsdCheck: (() => { const L = sw.filter((x) => x.dvSrc === 'v' && x.hsd24 != null); return { n: L.length, medianAbsDiff: median(L.map((x) => Math.abs(x.dv - x.hsd24))) }; })(),
  eventList: events.map(({ A, B, s, net, z, country, n, dv, fresh, hn24, P, ratio, within, dm }) => ({ A, B, s, net, z, country, n, dv, fresh, hn24, P, ratio, within, dm })),
  stationWindows: sw,
};
writeFileSync(outJson, JSON.stringify(report, null, 1));
const r1 = (x) => (x == null ? null : Math.round(x * 100) / 100);
console.log(JSON.stringify({ sha, counts: report.counts, a: { ...a, share: r1(a.share), medianRatio: r1(a.medianRatio) }, b: { ...b, share: r1(b.share) }, c: { verdict: c.verdict, thin: c.thinCountries, byCountry: Object.fromEntries(Object.entries(cc).map(([k, v]) => [k, { events: v.events, bias: r1(v.bias), medianRatio: r1(v.medianRatio) }])) }, hsd: report.hsdCheck, rho: report.rhoNew, chains: chainOf }, null, 1));
