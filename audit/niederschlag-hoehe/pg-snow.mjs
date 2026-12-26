#!/usr/bin/env node
/**
 * PG-1 step 3 — the snow line (freeze.json `lineS`): 24-h rises of the station snow depth (IMIS, Land Tirol) against the precipitation of
 * buscosun Fusion in the glacier weather run, without any glacier factor. Read only: GETs on raw.githubusercontent (archive + data repo), local cache.
 *
 *   node audit/niederschlag-hoehe/pg-snow.mjs [--cache=C:/dev/buscosun-glacier-cache/pg] [--from=2026112317] [--offline]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../../scripts/lib/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), '1']; }));
const CACHE = args.cache ?? 'C:/dev/buscosun-glacier-cache/pg';
const SNOW = join(CACHE, 'snow'); mkdirSync(SNOW, { recursive: true });
const GM11 = 'C:/dev/buscosun-glacier-cache/gm11/runs';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const freezeText = readFileSync(join(here, 'freeze.json'), 'utf8').replace(/\r\n/g, '\n');
const freezeHash = sha(Buffer.from(freezeText, 'utf8'));
if (freezeHash !== readFileSync(join(here, 'freeze.sha256'), 'utf8').trim().split(/\s+/)[0]) { console.error('freeze hash mismatch'); process.exit(2); }
const FZ = JSON.parse(freezeText);
const RHO_MM_PER_CM = 0.96, EVENT_MM = 5, H = 3_600_000;
const runMs = (r) => Date.UTC(+r.slice(0, 4), +r.slice(4, 6) - 1, +r.slice(6, 8), +r.slice(8, 10));
const runOf = (ms) => new Date(ms).toISOString().replace(/[-T:]/g, '').slice(0, 10);
const dayOf = (r) => `${r.slice(0, 4)}-${r.slice(4, 6)}-${r.slice(6, 8)}`;
const q = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
function fnv1a32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lineLat = (line, lon) => { if (lon <= line[0][0]) return line[0][1]; for (let i = 1; i < line.length; i++) if (lon <= line[i][0]) { const [x0, y0] = line[i - 1], [x1, y1] = line[i]; return y0 + ((y1 - y0) * (lon - x0)) / (x1 - x0); } return line[line.length - 1][1]; };

async function cached(name, urls) {   // → Buffer | null ; a 404 is a finding and is remembered
  const p = join(SNOW, name);
  if (existsSync(p)) return readFileSync(p);
  if (existsSync(`${p}.404`) || args.offline) return null;
  for (const url of urls) {
    const r = await fetch(url, { headers: { 'User-Agent': 'buscosun-cache' } });
    if (r.status === 404) continue;
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const b = Buffer.from(await r.arrayBuffer()); writeFileSync(p, b); return b;
  }
  writeFileSync(`${p}.404`, urls.join('\n')); return null;
}
const RAW = 'https://raw.githubusercontent.com/jppetry';
async function pairsOf(run) {
  const b = await cached(`pairs-${run}.json.gz`, [`${RAW}/buscosun-archiv/main/glacier/v1/${dayOf(run)}/pairs-${run}.json.gz`]);
  if (b) return { doc: JSON.parse(gunzipSync(b).toString('utf8')), src: 'archive' };
  const c = join(GM11, run, 'pairs.json');
  return existsSync(c) ? { doc: JSON.parse(readFileSync(c, 'utf8')), src: 'gm11 cache' } : null;
}
async function wxOf(run, region) {
  const b = await cached(`wx-${run}-${region}.json`, [`${RAW}/buscosun-data/main/glacier/v1/melt/wx/${run}/${region}.json`, `${RAW}/buscosun-data/glacier/glacier/v1/melt/wx/${run}/${region}.json`]);
  return b ? JSON.parse(b.toString('utf8')) : null;
}

// --- static inputs ---
const glaciers = new Map(JSON.parse(readFileSync(join(CACHE, 'catalog-20261120-1.json'), 'utf8')).glaciers.map((g) => [g.id, g]));
const stnBuf = await cached('stations.json', [`${RAW}/buscosun-data/main/glacier/v1/stn/stations.json`]);
const stnDoc = JSON.parse(stnBuf.toString('utf8'));
const stnMeta = new Map([...stnDoc.stations, ...(stnDoc.ext?.stations ?? [])].map((s) => [s.id, s]));
const hsBuf = readFileSync('C:/dev/buscosun-data/hsurf-v1.png');
const hs = decodePng(hsBuf);   // grey, row 0 = north; every second cell of the regular ICON-D2 grid (0.02 deg, lon -3.94.., lat 43.18..)
const HS = { lon0: -3.94, lat0: 43.18, step: 0.04, demMax: 4500 };
const hsurfAt = (lat, lon) => { const ii = Math.round((lon - HS.lon0) / HS.step), jj = Math.round((lat - HS.lat0) / HS.step); if (ii < 0 || jj < 0 || ii >= hs.width || jj >= hs.height) return null; return (hs.data[(hs.height - 1 - jj) * hs.width * hs.channels + ii * hs.channels] / 255) * HS.demMax; };
const AL = FZ.regions.alpine;
const alpineOf = (lat, lon) => { const n = lineLat(AL.lineNorth, lon), s = lineLat(AL.lineSouth, lon); if (lon < 6.8 || lon > 16.3 || lat > n + 0.5) return 'foreland'; if (lat > n) return 'north-alpine'; if (lat >= s) return 'inner-alpine'; return 'south-alpine'; };

// --- windows ---
const rows = [], windows = [];
for (let a = runMs(args.from ?? '2026112317'); a + 24 * H <= Date.now(); a += 24 * H) {
  const A = runOf(a), B = runOf(a + 24 * H);
  const pA = await pairsOf(A), pB = await pairsOf(B);
  const w = { A, B, pairsA: pA?.src ?? null, pairsB: pB?.src ?? null, stations: 0, events: 0, why: null };
  windows.push(w);
  if (!pA || !pB) { w.why = 'pairs missing'; continue; }
  const atA = new Map(); for (const p of pA.doc.pairs) if (p.v != null) atA.set(p.s, p.v);
  const best = new Map();   // station → pair at B with the smallest km
  for (const p of pB.doc.pairs) { if (!['imis', 'tirol'].includes(p.net) || p.v == null) continue; const c = best.get(p.s); if (!c || p.km < c.km) best.set(p.s, p); }
  const wxCache = new Map();
  for (const [sid, p] of best) {
    const g = glaciers.get(p.g), meta = stnMeta.get(sid);
    if (!g || !meta) continue;
    let rise = null;
    if (p.net === 'tirol' && p.hsd?.h24 != null) rise = p.hsd.h24; else if (atA.has(sid)) rise = p.v - atA.get(sid);
    if (rise == null) continue;
    if (!wxCache.has(g.region)) wxCache.set(g.region, await wxOf(A, g.region));
    const wx = wxCache.get(g.region), gw = wx?.glaciers?.[p.g];
    if (!gw?.p || gw.p.length < 24 || gw.p.slice(0, 24).some((x) => x == null)) continue;
    const F = gw.p.slice(0, 24).reduce((s, x) => s + x, 0), M = rise * RHO_MM_PER_CM;
    const hm = hsurfAt(meta.lat, meta.lon);
    if (hm == null) continue;
    w.stations++;
    if (M >= EVENT_MM) w.events++;
    rows.push({ A, s: sid, net: p.net, g: p.g, km: p.km, z: p.z, hMod: Math.round(hm), dz: Math.round(p.z - hm), riseCm: r3(rise), M: r3(M), F: r3(F), alpine: alpineOf(meta.lat, meta.lon), engine: wx.engine?.version ?? null });
  }
}

// --- split (same rule as the hindcast line, within the alpine class) ---
const stationIds = [...new Set(rows.map((r) => r.s))];
const testSet = new Set();
for (const cls of ['foreland', 'north-alpine', 'inner-alpine', 'south-alpine']) {
  const ids = stationIds.filter((id) => rows.find((r) => r.s === id).alpine === cls).map((id) => [sha(Buffer.from(`PG1:${id}`)), id]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  ids.forEach(([, id], i) => { if (i % 5 === 2) testSet.add(id); });
}
function wls(pts) { let sw = 0, sx = 0, sy = 0; for (const p of pts) { sw += p.w; sx += p.w * p.x; sy += p.w * p.y; } if (!(sw > 0)) return null; const mx = sx / sw, my = sy / sw; let sxx = 0, sxy = 0; for (const p of pts) { sxx += p.w * (p.x - mx) ** 2; sxy += p.w * (p.x - mx) * (p.y - my); } return sxx > 1e-9 ? { a: my - (sxy / sxx) * mx, b: sxy / sxx } : null; }
function stats(evs) { const by = new Map(); for (const e of evs) { let t = by.get(e.s); if (!t) by.set(e.s, (t = { n: 0, M: 0, F: 0, dz: e.dz, z: e.z })); t.n++; t.M += e.M; t.F += e.F; } return [...by.values()].filter((t) => t.n >= FZ.lineS.stationMinEvents && t.F > 0 && t.M > 0).map((t) => ({ ...t, lnR: Math.log(t.M / t.F) })); }
const GROUPS = { 'CH (imis)': (r) => r.net === 'imis', 'AT (tirol)': (r) => r.net === 'tirol', all: () => true };
const results = [];
for (const [key, pred] of Object.entries(GROUPS)) {
  const all = rows.filter(pred), evs = all.filter((r) => r.M >= EVENT_MM), train = evs.filter((r) => !testSet.has(r.s)), test = evs.filter((r) => testSet.has(r.s));
  const st = stats(train), out = { group: key, stationWindows: all.length, events: evs.length, trainEvents: train.length, testEvents: test.length, trainStations: st.length, testStations: new Set(test.map((r) => r.s)).size };
  const noModel = evs.filter((r) => !(r.F > 0)).length; out.eventsWithoutModelPrecip = noModel;
  out.sumRatio = evs.length ? r3(evs.reduce((s, r) => s + r.M, 0) / Math.max(1e-9, evs.reduce((s, r) => s + r.F, 0))) : null;
  const thin = []; if (train.length < FZ.thin.minEvents) thin.push(`training events ${train.length} < ${FZ.thin.minEvents}`); if (test.length < FZ.thin.minEvents) thin.push(`held-back events ${test.length} < ${FZ.thin.minEvents}`); if (st.length < FZ.thin.minTrainStations) thin.push(`training stations ${st.length} < ${FZ.thin.minTrainStations}`);
  out.thin = thin.length ? thin : null;
  const sw = st.reduce((s, r) => s + r.n, 0), a0 = sw ? st.reduce((s, r) => s + r.n * r.lnR, 0) / sw : null;
  out.levelConst = a0 == null ? null : r3(Math.exp(a0));
  for (const form of ['dz', 'z']) {
    const xs = st.map((r) => r[form]), spread = st.length ? q(xs, 0.9) - q(xs, 0.1) : 0;
    const f = st.length >= FZ.thin.minTrainStations && spread >= 200 ? wls(st.map((r) => ({ x: r[form] / 100, y: r.lnR, w: r.n }))) : null;
    if (!f) { out[form] = null; out[`${form}Why`] = `stations ${st.length}, predictor spread ${Math.round(spread)} m`; continue; }
    const rnd = mulberry32(fnv1a32(`snow|${key}|all|${form}`)), bs = [];
    for (let k = 0; k < 2000; k++) { const pts = []; for (let i = 0; i < st.length; i++) { const r = st[(rnd() * st.length) | 0]; pts.push({ x: r[form] / 100, y: r.lnR, w: r.n }); } const g = wls(pts); if (g) bs.push(g.b); }
    out[form] = { b: r3(f.b), per100: r3(Math.exp(f.b)), per100Range: [r3(Math.exp(q(bs, 0.05))), r3(Math.exp(q(bs, 0.95)))], levelAt0: r3(Math.exp(f.a)), spreadM: Math.round(spread) };
    if (form === 'dz' && test.length) {
      const mae = (pr) => test.reduce((s, e) => s + Math.abs(e.M - pr(e)), 0) / test.length;
      const mC = mae((e) => e.F * Math.exp(a0)), mD = mae((e) => e.F * Math.exp(f.a + (f.b * e.dz) / 100)), mR = mae((e) => e.F);
      out.mae = { raw: r3(mR), const: r3(mC), dz: r3(mD) }; out.gainHeight = r3(1 - mD / mC); out.gainRaw = r3(1 - mD / mR);
    }
  }
  out.verdict = out.thin ? 'too thin' : (out.dz && (Math.log(out.dz.per100Range[0]) > 0 || Math.log(out.dz.per100Range[1]) < 0) && out.gainHeight > 0 ? 'supports a slope (secondary line, no verdict of its own)' : 'too uncertain');
  results.push(out);
}
const report = { kind: 'pg/snow-report', builtAt: new Date().toISOString(), freeze: freezeHash, hsurf: sha(hsBuf), stationsFile: sha(stnBuf), windows, counts: { rows: rows.length, stations: stationIds.length, heldBack: testSet.size, byNet: Object.fromEntries(['imis', 'tirol'].map((n) => [n, new Set(rows.filter((r) => r.net === n).map((r) => r.s)).size])) }, results, rows };
writeFileSync(join(here, 'snow-report.json'), `${JSON.stringify(report)}\n`);
console.log(JSON.stringify({ windows, counts: report.counts, results }, null, 1));
