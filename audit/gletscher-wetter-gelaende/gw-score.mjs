#!/usr/bin/env node
/**
 * Phase GW, step 4 — the check of the frozen rule (gw-regel.md, freeze.json). Reads only: the outputs of the glacier job (melt.mjs) per start and
 * variant, the pairs of gw-pairs.mjs, the station slots (truth). Computes MAE and bias with counts, the paired differences and the verdict.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-wetter-gelaende/gw-score.mjs \
 *        --work=<dir with run-<start>-<variant>/ and pairs-<start>.json> --truth=<dir(s) of glacier/v1/stn/h, comma> --freeze=<sha256> [--out=<json>]
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atElevation } from '../../scripts/glacier/lib/snowpackcore.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
// `--freeze-dir` only for the mechanics test of the scorer (its own freeze.json next to copies); the check reads the freeze next to this file
const HERE = arg('freeze-dir') ?? dirname(fileURLToPath(import.meta.url));
const lf = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const sha = (s) => createHash('sha256').update(s).digest('hex');

// --- the freeze: the rule, the two scripts, the constants (hashed with CRLF → LF) -------------------------------------------------------------
const FREEZE = JSON.parse(lf(join(HERE, 'freeze.json')));
const C = FREEZE.constants;
{
  const want = arg('freeze');
  const got = sha(lf(join(HERE, 'freeze.json')));
  if (!want || got !== want) { console.error(`freeze.json hat sha256 ${got}, verlangt ${want ?? '—'}`); process.exit(2); }
  for (const [f, h] of Object.entries(FREEZE.files)) { const g = sha(lf(join(HERE, f))); if (g !== h) { console.error(`${f}: sha256 ${g} ≠ eingefroren ${h}`); process.exit(2); } }
}

const work = arg('work');
const truthDirs = (arg('truth') ?? '').split(',').filter(Boolean);
const H = 3_600_000, MIN = 60_000;
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));

// --- truth: the reading of a station nearest to the valid time within the window, raw value, both sections of a slot ---------------------------
const slotFiles = new Map();   // name → path
for (const d of truthDirs) for (const f of existsSync(d) ? readdirSync(d) : []) if (/^\d{10}(30)?\.json$/.test(f) && !slotFiles.has(f)) slotFiles.set(f, join(d, f));
const slotCache = new Map();
const slotOf = (name) => { if (!slotCache.has(name)) { const p = slotFiles.get(name); let d = null; try { d = p ? J(p) : null; } catch { d = null; } slotCache.set(name, d ? { ...(d.stations ?? {}), ...(d.ext?.stations ?? {}) } : null); } return slotCache.get(name); };
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 12);
function truthAt(sid, validMs) {
  let best = null;
  // slots built from valid − window to valid + window + 1 h (a slot built at :12 / :42 carries readings up to its build time)
  for (let ms = validMs - C.truthWindowMin * MIN - 30 * MIN; ms <= validMs + C.truthWindowMin * MIN + H; ms += 30 * MIN) {
    const s = stamp(Math.floor(ms / (30 * MIN)) * 30 * MIN);
    for (const name of [`${s.slice(0, 10)}.json`, `${s.slice(0, 10)}30.json`]) {
      const e = slotOf(name)?.[sid];
      const v = e?.v?.t, t = e ? Date.parse(e.t) : NaN;
      if (!Number.isFinite(v) || !Number.isFinite(t) || v < C.truthRange[0] || v > C.truthRange[1]) continue;
      const d = Math.abs(t - validMs);
      if (d <= C.truthWindowMin * MIN && (!best || d < best.d)) best = { v, d, t };
    }
  }
  return best;
}

// --- forecasts: today = the published hourly chunk, the parts = the variant files of the three runs -------------------------------------------
const VARIANTS = ['today', 'terrain', 'obs', 'both'];
const RUN_OF = { terrain: 'terrain', obs: 'obs', both: 'both' };
function loadRun(dir) {
  const wx = join(dir, 'out', 'melt', 'wx');
  const run = readdirSync(wx).find((f) => /^\d{10}$/.test(f));
  const pub = new Map(), vr = new Map();
  for (const f of readdirSync(join(wx, run))) {
    const d = J(join(wx, run, f));
    for (const [id, r] of Object.entries(d.glaciers)) (f.startsWith('var-') ? vr : f.startsWith('col-') ? new Map() : pub).set(id, r);
  }
  const doc = J(join(wx, `${run}.json`));
  const zOf = new Map(doc.glaciers.map((r) => [r.id, r.z]));
  return { run, pub, vr, zOf, hashes: Object.fromEntries(readdirSync(join(wx, run)).filter((f) => !f.startsWith('var-')).map((f) => [f, sha(readFileSync(join(wx, run, f)))]).concat([[`${run}.json`, sha(readFileSync(join(wx, `${run}.json`)))]])) };
}

const rows = [];   // { start, lead, s, g, group, country, band, decisive, err: {today, terrain, obs, both} }
const identity = {};
const missing = {};
for (const start of FREEZE.starts) {
  const pairs = J(join(work, `pairs-${start.id}.json`)).pairs;
  const runs = Object.fromEntries(Object.keys(RUN_OF).map((v) => [v, loadRun(join(work, `run-${start.id}-${v}`))]));
  // the published files of the three runs must be byte for byte the same (the variant never reaches them)
  const h0 = JSON.stringify(runs.terrain.hashes);
  identity[start.id] = { publishedEqual: Object.values(runs).every((r) => JSON.stringify(r.hashes) === h0), files: Object.keys(runs.terrain.hashes).length };
  const t0Ms = Math.floor(Date.parse(start.now) / H) * H;
  for (const p of pairs) {
    const tPub = runs.terrain.pub.get(p.g)?.t, zPub = runs.terrain.zOf.get(p.g);
    for (const lead of C.leads) {
      const validMs = t0Ms + lead * H;
      const tr = truthAt(p.s, validMs);
      if (!tr) { missing[`${start.id}+${lead}`] = (missing[`${start.id}+${lead}`] ?? 0) + 1; continue; }
      const f = {};
      if (tPub && zPub) f.today = atElevation(zPub, tPub.map((a) => a[lead]), p.elev).v;
      for (const v of Object.keys(RUN_OF)) { const r = runs[v].vr.get(p.g); if (r) f[v] = atElevation(r.z, r.t.map((a) => a[lead]), p.elev).v; }
      if (!VARIANTS.every((v) => Number.isFinite(f[v]))) { missing[`${start.id}+${lead}:variant`] = (missing[`${start.id}+${lead}:variant`] ?? 0) + 1; continue; }
      const decisive = p.group === 'held' || lead >= C.decisiveLeadMinNonHeld;
      rows.push({ start: start.id, lead, s: p.s, g: p.g, group: p.group, country: p.country, band: Math.floor(p.elev / 500) * 500, decisive, obs: tr.v, err: Object.fromEntries(VARIANTS.map((v) => [v, f[v] - tr.v])) });
    }
  }
}

// --- measures -------------------------------------------------------------------------------------------------------------------------------
const r2 = (x) => Math.round(x * 100) / 100;
const stat = (rs, v) => ({ n: rs.length, mae: rs.length ? r2(rs.reduce((s, r) => s + Math.abs(r.err[v]), 0) / rs.length) : null, bias: rs.length ? r2(rs.reduce((s, r) => s + r.err[v], 0) / rs.length) : null });
const table = (rs) => Object.fromEntries(VARIANTS.map((v) => [v, stat(rs, v)]));
const groupBy = (rs, key) => { const m = {}; for (const r of rs) (m[key(r)] ??= []).push(r); return m; };

/** Paired ΔMAE (variant − today) with a cluster bootstrap over stations: estimate and the 90 % interval. */
function deltaOf(rs, v) {
  const byS = groupBy(rs, (r) => r.s);
  const ids = Object.keys(byS).sort();
  const sums = ids.map((id) => { const a = byS[id]; return [a.reduce((s, r) => s + Math.abs(r.err[v]) - Math.abs(r.err.today), 0), a.length]; });
  const est = sums.reduce((s, x) => s + x[0], 0) / Math.max(1, sums.reduce((s, x) => s + x[1], 0));
  let seed = C.seed >>> 0;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const draws = [];
  for (let b = 0; b < C.draws; b++) { let s = 0, n = 0; for (let k = 0; k < ids.length; k++) { const x = sums[Math.floor(rnd() * ids.length)]; s += x[0]; n += x[1]; } draws.push(s / Math.max(1, n)); }
  draws.sort((a, b) => a - b);
  return { est: Math.round(est * 1000) / 1000, lo: Math.round(draws[Math.floor(0.05 * C.draws)] * 1000) / 1000, hi: Math.round(draws[Math.ceil(0.95 * C.draws) - 1] * 1000) / 1000, stations: ids.length, rows: rs.length };
}

const dec = rows.filter((r) => r.decisive);
const verdict = {};
for (const v of ['terrain', 'obs', 'both']) {
  const d = deltaOf(dec, v);
  const perLead = Object.fromEntries(C.leads.map((l) => { const rs = dec.filter((r) => r.lead === l); return [l, rs.length >= C.minRowsPerLead ? deltaOf(rs, v).est : null]; }));
  const worse = Object.entries(perLead).filter(([, e]) => e != null && e > C.maxLeadWorseK).map(([l]) => Number(l));
  verdict[v] = { ...d, perLead, carries: d.hi < 0 && worse.length === 0, worseLeads: worse };
}

const result = {
  freeze: arg('freeze'), starts: FREEZE.starts.map((s) => s.id), identity, missing,
  rows: rows.length, decisiveRows: dec.length, stations: new Set(rows.map((r) => r.s)).size,
  byLead: Object.fromEntries(C.leads.map((l) => [l, table(rows.filter((r) => r.lead === l))])),
  byLeadDecisive: Object.fromEntries(C.leads.map((l) => [l, table(dec.filter((r) => r.lead === l))])),
  byLeadHeld: Object.fromEntries(C.leads.map((l) => [l, table(rows.filter((r) => r.lead === l && r.group === 'held'))])),
  byGroup: Object.fromEntries(Object.entries(groupBy(rows, (r) => r.group)).map(([k, rs]) => [k, table(rs)])),
  byCountry: Object.fromEntries(Object.entries(groupBy(dec, (r) => r.country)).map(([k, rs]) => [k, table(rs)])),
  byBand: Object.fromEntries(Object.entries(groupBy(dec, (r) => r.band)).sort().map(([k, rs]) => [k, table(rs)])),
  byStart: Object.fromEntries(Object.entries(groupBy(dec, (r) => r.start)).map(([k, rs]) => [k, table(rs)])),
  verdict,
};
const out = arg('out');
if (out) writeFileSync(out, JSON.stringify({ ...result, pairs: rows }, null, 0));
console.log(JSON.stringify(result, null, 1));
