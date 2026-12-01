#!/usr/bin/env node
/**
 * F17 step 2 — replay of buscosun Fusion 15 day 0 at the SLF manual sites (freeze-f17.json `data`), the NS replay rule unchanged
 * (eight issues per day on the day-0 series, lead 1..3 h; engine of the repository HEAD, stage 15, tables of fusion-12x, climatology
 * of the archive point / nearest archive point). Per hour of every window W(D) it stores the hour record of
 * `snowStageHour` (src/pointForecast/fusion/alpineSnow.ts) — full double precision, so the scripts and the engine read the same
 * numbers — and the raw members d2, ch1, eu, ifs, aifs (precipitation, snow water at the site's elevation, temperature rule).
 * No measurement is read here.
 *
 *   near (19 sites, vault):  node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/fusion-17/f17-replay.mjs --set=near
 *   far  (83 sites, hc2):    $env:HINDCAST_ROOT='C:/dev/buscosun-glacier-cache/slf/hc2'; … --set=far
 * One month after the other, resumable (a finished month is skipped); stops below 3 GB free memory.
 * Source of the measurements (not read here): WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { HINDCAST_ROOT, H, DAY, SLF_ATTRIBUTION, args, distKm, sha256 } from '../neuschnee-slf/ns-lib.mjs';
import { F17, F17_CACHE, loadF17Freeze } from './f17-lib.mjs';
import { loadEngine, features } from '../../scripts/pruefstand/lib/replay.mjs';
import { seriesFromSlotTier, inputFromSlot } from '../../scripts/fusionfit/lib/slotAdapter.mjs';
import { losoClimaProduct } from '../../scripts/fusionfit/lib/archiveAdapter.mjs';
import { readHcv, loadExtract, loadTierCells } from '../../scripts/hindcast/lib/cellsio.mjs';
import { fusionStage, FUSION_CURRENT } from '../../src/pointForecast/fusion/fusionRelease.ts';
import { terrainScales } from '../../src/pointForecast/fusion/terrainScale.ts';
import { snowStageHour } from '../../src/pointForecast/fusion/alpineSnow.ts';
import { solidFraction, LINE_LAPSE_STANDARD } from '../../scripts/glacier/lib/weathercore.mjs';

const { hash: freezeHash } = loadF17Freeze();
const REPO = join(F17, '..', '..');
const SET = args.set;
if (SET !== 'near' && SET !== 'far') throw new Error('--set=near|far');
const FAR = SET === 'far';
if (FAR !== HINDCAST_ROOT.replace(/\\/g, '/').endsWith('slf/hc2')) throw new Error(`--set=${SET} does not match HINDCAST_ROOT ${HINDCAST_ROOT}`);
const OUT = join(F17_CACHE, `replay-${SET}`); mkdirSync(OUT, { recursive: true });
const MIN_FREE = 3 * 1024 ** 3;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const fin = Number.isFinite;
const r2 = (x) => (fin(x) ? Math.round(x * 100) / 100 : null);

// --- sites (manual only), as in ns-replay ---
const inv = JSON.parse(readFileSync(join(REPO, 'audit/neuschnee-slf/inventory.json'), 'utf8'));
const active = (s) => ['2023/24', '2024/25', '2025/26'].some((w) => s.winters[w].hn >= inv.siteWinterMinReadings);
const sites = (FAR ? inv.sites.filter((s) => !s.map.hindcastNear && active(s)).map((s) => ({ ...s, point: `slf-${s.id}`, km: 0 }))
  : inv.sites.filter((s) => s.map.hindcastNear && active(s)).map((s) => ({ ...s, point: s.map.hindcastNear.id, km: s.map.hindcastNear.km })))
  .map((s) => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, point: s.point, km: s.km }));

// --- engine (stage 15) ---
const eng = await loadEngine(REPO);
const stage15 = fusionStage();
if (stage15.version !== 15 || FUSION_CURRENT !== 15) throw new Error(`stage is ${stage15.version}, expected 15`);
const OPTS = { learned: true, stationValue: true, anomalyInterp: true, ...stage15.options, hourly: true, tail: true };
const reg = JSON.parse(readFileSync(join(REPO, 'scripts/pruefstand/register/fusion-12x.json'), 'utf8'));
const tables = {};
for (const [k, t] of Object.entries(reg.tables)) { const buf = readFileSync(t.from); if (sha256(buf) !== t.sha256) throw new Error(`table ${k}: hash differs`); tables[k] = JSON.parse(buf.toString('utf8')); }
const feat = features().byPoint;
const flatTerrain = (h, lat, lon) => ({ elevationM: h, tpi500M: 0, tpi2000M: 0, svf: 1, slopeDeg: 0, aspectDeg: null, horizonDeg: new Array(8).fill(0), scales: terrainScales(() => h, lon, lat), sinkDepthM: 0 });
const climaIds = new Set(Object.keys(tables.loso?.climaMu?.byPoint ?? {}));
const archivePts = JSON.parse(readFileSync(join(REPO, 'scripts/punktarchiv/points.json'), 'utf8')).points.filter((p) => climaIds.has(p.id));
const nearestClima = (lat, lon) => { let best = null; for (const p of archivePts) { const d = distKm(lat, lon, p.lat, p.lon); if (!best || d < best.km) best = { id: p.id, km: d }; } return best; };
for (const s of sites) {
  const row = feat[s.point]; if (!row) throw new Error(`no feature row for ${s.point}`);
  s.row = { ...row, id: s.point, lat: s.lat, lon: s.lon, elevM: s.elev, terrain: flatTerrain(s.elev, s.lat, s.lon) };
  const cl = FAR ? nearestClima(s.lat, s.lon) : { id: s.point, km: s.km };
  s.extra = { country: row.country ?? null, learned: tables.learned, learnedClima: losoClimaProduct(tables.loso, { ...row, id: cl.id }), stack: tables.stack };
  if (!s.extra.learnedClima) throw new Error(`no climatology for ${s.id}`);
}

// --- raw members (day-0 series of the vault at the store cells of the point's cube cell); AIFS added for F17 ---
const MEMBERS = { d2: { src: 'icon_d2', grid: 'icon_d2', model: 'dwd_icon_d2' }, ch1: { src: 'icon_ch1_eps', grid: 'icon_ch1_om', model: 'meteoswiss_icon_ch1' }, eu: { src: 'icon_eu', grid: 'icon_eu', model: 'dwd_icon_eu' }, ifs: { src: 'ifs_hres', grid: 'ecmwf025', model: 'ecmwf_ifs025' }, aifs: { src: 'aifs', grid: 'ecmwf025', model: 'ecmwf_aifs025_single' } };
const t1cells = loadTierCells('t1');
for (const m of Object.values(MEMBERS)) {
  m.extract = loadExtract(m.grid);
  const hs = JSON.parse(readFileSync(join(HINDCAST_ROOT, 'cells', `hsurf-${m.model}.json`), 'utf8'));
  if (hs.cellsHash !== m.extract.hash) throw new Error(`hsurf of ${m.model} does not belong to the extract list`);
  m.hsurf = hs.values; m.files = new Map(); m.meta = {};
}
const srcKeysSeen = new Set();
for (const s of sites) {
  const pc = t1cells.points[s.point].cell, cell = t1cells.cells[`${pc.iy}_${pc.ix}`];
  for (const k of Object.keys(cell?.sources ?? {})) srcKeysSeen.add(k);
  s.members = {};
  for (const [key, m] of Object.entries(MEMBERS)) {
    // the AIFS has no t1 source entry of its own: it reads the IFS store cells (same 0.25-degree grid)
    const src = cell?.sources?.[m.src] ?? (key === 'aifs' ? cell?.sources?.ifs_hres : null);
    if (!src?.covered || !src.store?.length) { s.members[key] = null; continue; }
    const ks = src.store.map(([r, c]) => m.extract.idx.get(`${r}_${c}`)).filter((k) => k != null);
    const hv = ks.map((k) => m.hsurf[k]).filter((v) => v != null && fin(v)).map((v) => (v === -999 ? 0 : v));
    s.members[key] = ks.length && hv.length ? { ks, hsurf: hv.reduce((a, b) => a + b, 0) / hv.length } : null;
  }
}
function memberFile(m, varName, validMs) {
  const mk = `${m.model}|${varName}`;
  if (!(mk in m.meta)) { const dir = join(HINDCAST_ROOT, 'cache', m.model, varName, 'series'); let L = null; for (const n of [3900, 10200, 2500, 1550, 4000, 4100]) { const p = join(dir, `chunk_${n}.hcv.gz`); if (existsSync(p)) { L = readHcv(p).header.chunkSeconds; break; } } m.meta[mk] = L; }
  const L = m.meta[mk]; if (!L) return null;
  const n = Math.floor(validMs / 1000 / L), key = `${mk}|${n}`;
  if (!m.files.has(key)) {
    const p = join(HINDCAST_ROOT, 'cache', m.model, varName, 'series', `chunk_${n}.hcv.gz`);
    m.files.set(key, existsSync(p) ? readHcv(p) : null);
    for (const k of [...m.files.keys()]) if (k.startsWith(`${mk}|`) && Math.abs(+k.split('|')[2] - n) > 1) m.files.delete(k);
  }
  return m.files.get(key);
}
function memberVal(m, varName, ks, validMs) {
  const f = memberFile(m, varName, validMs); if (!f) return null;
  const ti = (validMs / 1000 - f.header.times[0]) / f.header.stepSeconds;
  if (!Number.isInteger(ti) || ti < 0 || ti >= f.header.nt) return null;
  let sum = 0, n = 0;
  for (const k of ks) { const qv = f.data[k * f.header.nt + ti]; if (qv === -32768) continue; sum += qv / f.header.scale + (f.header.offset ?? 0); n++; }
  return n ? sum / n : null;
}
/** Window W(D) of a member at its native step (1, 3 or 6 h, from the file header): precipitation, snow water, mean T; null unless complete. */
function memberWindow(key, s, dMs) {
  const m = MEMBERS[key], c = s.members[key]; if (!c) return null;
  const f = memberFile(m, 'precipitation', dMs); if (!f) return null;
  const stepH = f.header.stepSeconds / 3600, lapse = LINE_LAPSE_STANDARD * (s.elev - c.hsurf);
  if (![1, 3, 6].includes(stepH)) return null;
  let p = 0, sw = 0, tSum = 0, n = 0;
  for (let ms = dMs - 18 * H + stepH * H; ms <= dMs + 6 * H; ms += stepH * H) {
    const pv = memberVal(m, 'precipitation', c.ks, ms), t1 = memberVal(m, 'temperature_2m', c.ks, ms), t0 = stepH > 1 ? memberVal(m, 'temperature_2m', c.ks, ms - stepH * H) : t1;
    if (pv == null || t1 == null || t0 == null) return null;
    const T = (t0 + t1) / 2 + lapse;
    p += Math.max(0, pv); sw += Math.max(0, pv) * solidFraction(T); tSum += T; n++;
  }
  return n === 24 / stepH ? { p: r2(p), sw: r2(sw), t: r2(tSum / n), stepH } : null;
}

// --- engine calls: day 0, eight issues per day, lead 1..3 h (ns-replay) ---
const stat = { calls: 0, errors: 0, firstErrors: [], ms: 0, kinds: {} };
function call(slot, s, cube, nowMs, toMs) {
  const input = { ...inputFromSlot(slot, s.row, cube, eng.clima, { nowMs, window: { fromMs: nowMs, toMs, stepH: 1 } }), ...s.extra };
  const t0 = performance.now();
  try { const res = eng.fuseCubePoint(input, OPTS); stat.calls++; stat.ms += performance.now() - t0; return res; } catch (e) { stat.errors++; if (stat.firstErrors.length < 5) stat.firstErrors.push(`${s.id} ${isoDay(nowMs)}: ${String(e?.message ?? e).slice(0, 200)}`); return null; }
}
const REC = ['p', 'p10', 'p90', 't', 'td', 'ws', 'wd', 'rh850', 'rh2', 'hMod'];
const mergeSeries = (prev, next) => {
  if (!prev || !next?.steps?.length) return null;
  const nb = prev.neighbours.map((a) => { const b = next.neighbours.find((x) => x.dy === a.dy && x.dx === a.dx); return b ? { ...a, values: [...a.values, b.values[0]] } : null; });
  if (nb.some((x) => !x)) return null;
  return { ...prev, steps: [...prev.steps, { ...next.steps[0], leadH: 24 }], neighbours: nb };
};
function readSlot(day) {
  const p = join(HINDCAST_ROOT, 'slots', day, '0000.json.gz');
  if (!existsSync(p)) return null;
  const s = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8'));
  return s.kind === 'hindcast/slot' ? s : null;
}

const months = (args.months ? args.months.split(',') : ['2023-11', '2023-12', '2024-01', '2024-02', '2024-03', '2024-04', '2024-11', '2024-12', '2025-01', '2025-02', '2025-03', '2025-04', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04']);
for (const month of months) {
  const outP = join(OUT, `${month}.json`);
  if (existsSync(outP) && !args.force) { console.log(`${month}: exists`); continue; }
  const first = Date.parse(`${month}-01T00:00:00Z`), d0 = new Date(first);
  let last = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 0);
  if (args.days) last = Math.min(last, first + (Number(args.days) - 1) * DAY);
  const inMonth = (ms) => ms >= first && ms <= last;
  const t0 = Date.now(), rows = {}, slotsRead = [], missing = [];
  const hours = new Map(sites.map((s) => [s.id, new Map()]));
  const prev = new Map();
  const rowOf = (s, dMs) => ((rows[s.id] ??= {})[isoDay(dMs)] ??= {});
  for (let S = first - DAY; S <= last; S += DAY) {
    for (let w = 0; os.freemem() < MIN_FREE; w++) {
      global.gc?.();
      if (w >= 45) { console.error(`${month}: stopped at ${isoDay(S)} — free memory < 3 GB for 15 minutes`); process.exit(3); }
      if (w === 0) console.error(`${month} ${isoDay(S)}: waiting, free memory ${(os.freemem() / 1024 ** 3).toFixed(1)} GB < 3 GB`);
      await new Promise((r) => setTimeout(r, 20_000));
    }
    const slot = readSlot(isoDay(S));
    if (!slot) { missing.push(isoDay(S)); prev.clear(); continue; }
    slotsRead.push(isoDay(S));
    if (slot.cube.t1?.route !== 'day0') { prev.clear(); continue; }
    for (const s of sites) {
      const cur = slot.cube.t1 ? seriesFromSlotTier(slot, 't1', s.point) : null;
      const merged = mergeSeries(prev.get(s.id), cur);
      const hm = hours.get(s.id);
      const take = (res, nowMs) => {
        if (!res) return;
        for (const st of res.steps) if (st.fused && st.validAtMs > nowMs && st.validAtMs <= nowMs + 3 * H) {
          const r = snowStageHour(st); if (!r) continue;
          const k = st.fused.precipitation.dist.kind; stat.kinds[k] = (stat.kinds[k] ?? 0) + 1;
          hm.set(st.validAtMs, REC.map((f) => r[f]));
        }
      };
      if (merged) { const now = S - 3 * H; take(call(slot, s, { t1: merged }, now, now + 3 * H), now); }
      if (cur) for (let b = 0; b < 7; b++) { const now = S + b * 3 * H; take(call(slot, s, { t1: cur }, now, now + 3 * H), now); }
      if (inMonth(S)) {
        const recs = []; for (let ms = S - 17 * H; ms <= S + 6 * H; ms += H) { const x = hm.get(ms); if (!x) break; recs.push(x); }
        if (recs.length === 24) rowOf(s, S).h = recs;
        for (const key of Object.keys(MEMBERS)) { const w = memberWindow(key, s, S); if (w) rowOf(s, S)[key] = w; }
      }
      for (const k of [...hm.keys()]) if (k < S + 7 * H - DAY) hm.delete(k);
      prev.set(s.id, cur);
    }
  }
  const doc = {
    kind: 'f17/replay', month, set: SET, builtAt: new Date().toISOString(), freeze: freezeHash, attribution: SLF_ATTRIBUTION, root: HINDCAST_ROOT,
    engine: { root: 'repository HEAD (alpineSnow not wired)', stage: stage15.label, options: OPTS, tables: Object.fromEntries(Object.entries(reg.tables).map(([k, t]) => [k, t.sha256])) },
    columns: { h: `24 hour records of W(D) (D-1 07 .. D 06 UTC), fields ${REC.join(', ')} (snowStageHour, full precision)`, 'd2 / ch1 / eu / ifs / aifs': 'raw members of the day-0 series: p, sw (temperature rule at the site elevation), t, stepH' },
    sites: sites.map((s) => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, point: s.point, members: Object.fromEntries(Object.entries(s.members).map(([k, v]) => [k, v && { cells: v.ks.length, hsurf: Math.round(v.hsurf) }])) })),
    slots: slotsRead.length, missingSlots: missing, stat: { ...stat, msPerCall: stat.calls ? Math.round((stat.ms / stat.calls) * 10) / 10 : null, seconds: Math.round((Date.now() - t0) / 1000) }, rows,
  };
  writeFileSync(outP, JSON.stringify(doc));
  console.log(`${month}: ${slotsRead.length} slots, ${Object.values(rows).reduce((n, r) => n + Object.values(r).filter((x) => x.h).length, 0)} site-days with 24 h, ${stat.calls} calls, ${stat.errors} errors, kinds ${JSON.stringify(stat.kinds)}, ${doc.stat.seconds} s, free ${(os.freemem() / 1024 ** 3).toFixed(1)} GB`);
  if (stat.errors) console.log(stat.firstErrors.join('\n'));
  stat.calls = 0; stat.ms = 0; stat.errors = 0; stat.kinds = {}; stat.firstErrors = [];
}
console.log(`t1 source keys seen: ${[...srcKeysSeen].join(', ')}`);
