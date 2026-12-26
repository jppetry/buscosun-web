#!/usr/bin/env node
/**
 * NS step 2 — replay of buscosun Fusion 15 and 14 and of the raw members on the hindcast vault at the SLF sites of option (a)
 * (freeze.json `hindcast`). Reads the vault and the engine only; writes forecast values per (site, reading day) into
 * C:\dev\buscosun-glacier-cache\slf\replay\<YYYY-MM>.json. No measurement is read here and no score is computed.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/neuschnee-slf/ns-replay.mjs [--months=2023-11,2023-12] [--days=3] [--force]
 * One process, one month after the other; stops with a message when free memory falls below 3 GB.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { CACHE, HERE, HINDCAST_ROOT, H, DAY, SLF_ATTRIBUTION, args, distKm, loadFreeze, sha256 } from './ns-lib.mjs';
import { loadEngine, features } from '../../scripts/pruefstand/lib/replay.mjs';
import { seriesFromSlotTier, inputFromSlot } from '../../scripts/fusionfit/lib/slotAdapter.mjs';
import { losoClimaProduct } from '../../scripts/fusionfit/lib/archiveAdapter.mjs';
import { readHcv, loadExtract, loadTierCells } from '../../scripts/hindcast/lib/cellsio.mjs';
import { fusionStage, FUSION_CURRENT } from '../../src/pointForecast/fusion/fusionRelease.ts';
import { meanOf } from '../../src/pointForecast/fusion/dist.ts';
import { terrainScales } from '../../src/pointForecast/fusion/terrainScale.ts';
import { solidFraction, fillPhase, LINE_LAPSE_STANDARD } from '../../scripts/glacier/lib/weathercore.mjs';

const { hash: freezeHash } = loadFreeze();
const REPO = join(HERE, '..', '..');
// NS2: `--set=far` = the 83 manual sites without a hindcast point within 10 km / ±200 m, each its own pseudo-point `slf-<code>` in the second
// root (HINDCAST_ROOT=C:/dev/buscosun-glacier-cache/slf/hc2, ns2-setup.mjs); day 0 and the raw members only (the root holds no stage 2/3)
const FAR = args.set === 'far';
if (FAR && !HINDCAST_ROOT.replace(/\\/g, '/').endsWith('slf/hc2')) throw new Error(`--set=far needs HINDCAST_ROOT=…/slf/hc2, not ${HINDCAST_ROOT}`);
const OUT = join(CACHE, FAR ? 'replay2' : 'replay'); mkdirSync(OUT, { recursive: true });
const MIN_FREE = 3 * 1024 ** 3;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const fin = Number.isFinite;
const r2 = (x) => (fin(x) ? Math.round(x * 100) / 100 : null);

// --- sites of option (a) ---
const inv = JSON.parse(readFileSync(join(HERE, 'inventory.json'), 'utf8'));
const sites = FAR ? inv.sites.filter((s) => !s.map.hindcastNear && ['2023/24', '2024/25', '2025/26'].some((w) => s.winters[w].hn >= inv.siteWinterMinReadings))
  .map((s) => ({ id: s.id, net: 'manual', name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, point: `slf-${s.id}`, km: 0, dz: 0 })) : [
  ...inv.sites.filter((s) => s.map.hindcastNear &&['2023/24', '2024/25', '2025/26'].some((w) => s.winters[w].hn >= inv.siteWinterMinReadings)).map((s) => ({ ...s, net: 'manual' })),
  ...inv.imis.filter((s) => s.type === 'SNOW_FLAT' && s.daily && s.map.hindcastNear && ['2023/24', '2024/25', '2025/26'].some((w) => s.daily.winters[w].hs >= inv.siteWinterMinReadings)).map((s) => ({ ...s, net: 'imis' })),
].map((s) => ({ id: s.id, net: s.net, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, point: s.map.hindcastNear.id, km: s.map.hindcastNear.km, dz: s.map.hindcastNear.dz }));

// --- engine, options, tables (register entry fusion-12x; unchanged tables since 1aaec969) ---
const eng = await loadEngine(REPO);
const BASE = { learned: true, stationValue: true, anomalyInterp: true };
const stage15 = fusionStage(), stage14 = fusionStage((r) => r.n === 15);
if (stage15.version !== 15 || stage14.version !== 14 || FUSION_CURRENT !== 15) throw new Error(`stages are ${stage15.version}/${stage14.version}, expected 15/14`);
const OPTS = { f15: { ...BASE, ...stage15.options, hourly: true, tail: true }, f14: { ...BASE, ...stage14.options, hourly: true, tail: true } };
const reg = JSON.parse(readFileSync(join(REPO, 'scripts/pruefstand/register/fusion-12x.json'), 'utf8'));
const tables = {};
for (const [k, t] of Object.entries(reg.tables)) { const buf = readFileSync(t.from); if (sha256(buf) !== t.sha256) throw new Error(`table ${k}: hash differs from the register`); tables[k] = JSON.parse(buf.toString('utf8')); }
const feat = features().byPoint;
const flatTerrain = (h, lat, lon) => ({ elevationM: h, tpi500M: 0, tpi2000M: 0, svf: 1, slopeDeg: 0, aspectDeg: null, horizonDeg: new Array(8).fill(0), scales: terrainScales(() => h, lon, lat), sinkDepthM: 0 });
// climatology: the leave-station-out estimate of the hindcast point (freeze `engine`); a far site has no point of its own, so it takes the estimate
// of the NEAREST archive point that carries one (the same kind of value the 19 near sites get from their point, at a larger distance — §13)
const climaIds = new Set(Object.keys(tables.loso?.climaMu?.byPoint ?? {}));
const archivePts = JSON.parse(readFileSync(join(REPO, 'scripts/punktarchiv/points.json'), 'utf8')).points.filter((p) => climaIds.has(p.id));
const nearestClima = (lat, lon) => { let best = null; for (const p of archivePts) { const d = distKm(lat, lon, p.lat, p.lon); if (!best || d < best.km) best = { id: p.id, km: d }; } return best; };
for (const s of sites) {
  const row = feat[s.point];
  if (!row) throw new Error(`no feature row for ${s.point}`);
  s.row = { ...row, id: s.point, lat: s.lat, lon: s.lon, elevM: s.elev, terrain: flatTerrain(s.elev, s.lat, s.lon) };
  const cl = FAR ? nearestClima(s.lat, s.lon) : { id: s.point, km: s.km };
  s.climaFrom = { id: cl.id, km: Math.round(cl.km * 10) / 10 };
  s.extra = { country: row.country ?? null, learned: tables.learned, learnedClima: losoClimaProduct(tables.loso, { ...row, id: cl.id }), stack: tables.stack };
  if (FAR && !s.extra.learnedClima) throw new Error(`no climatology for ${s.id} from ${cl.id}`);
}

// --- raw members: day-0 series of the vault at the store cells of the point's cube cell ---
const MEMBERS = { d2: { src: 'icon_d2', grid: 'icon_d2', model: 'dwd_icon_d2' }, ch1: { src: 'icon_ch1_eps', grid: 'icon_ch1_om', model: 'meteoswiss_icon_ch1' }, eu: { src: 'icon_eu', grid: 'icon_eu', model: 'dwd_icon_eu' }, ifs: { src: 'ifs_hres', grid: 'ecmwf025', model: 'ecmwf_ifs025' } };
const t1cells = loadTierCells('t1');
for (const m of Object.values(MEMBERS)) {
  m.extract = loadExtract(m.grid);
  const hs = JSON.parse(readFileSync(join(HINDCAST_ROOT, 'cells', `hsurf-${m.model}.json`), 'utf8'));
  if (hs.cellsHash !== m.extract.hash) throw new Error(`hsurf of ${m.model} does not belong to the extract list`);
  m.hsurf = hs.values; m.files = new Map(); m.meta = {};
}
for (const s of sites) {
  const pc = t1cells.points[s.point].cell, cell = t1cells.cells[`${pc.iy}_${pc.ix}`];
  s.members = {};
  for (const [key, m] of Object.entries(MEMBERS)) {
    const src = cell?.sources?.[m.src];
    if (!src?.covered || !src.store?.length) { s.members[key] = null; continue; }
    const ks = src.store.map(([r, c]) => m.extract.idx.get(`${r}_${c}`)).filter((k) => k != null);
    const hv = ks.map((k) => m.hsurf[k]).filter((v) => v != null && fin(v)).map((v) => (v === -999 ? 0 : v));
    s.members[key] = ks.length && hv.length ? { ks, hsurf: hv.reduce((a, b) => a + b, 0) / hv.length, via: src.via } : null;
  }
}
function memberFile(m, varName, validMs) {   // a tiny cache: the two newest chunk files per (model, variable)
  const mk = `${m.model}|${varName}`;
  if (!(mk in m.meta)) { const dir = join(HINDCAST_ROOT, 'cache', m.model, varName, 'series'); let L = null; for (const n of [3900, 10200, 2500, 1550]) { const p = join(dir, `chunk_${n}.hcv.gz`); if (existsSync(p)) { L = readHcv(p).header.chunkSeconds; break; } } m.meta[mk] = L; }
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
/** Window W(D) of a member: precipitation sum, snow water (temperature rule at the site's elevation), mean temperature; null unless complete. */
function memberWindow(key, s, dMs) {
  const m = MEMBERS[key], c = s.members[key]; if (!c) return null;
  const stepH = key === 'ifs' ? 3 : 1, lapse = LINE_LAPSE_STANDARD * (s.elev - c.hsurf);
  let p = 0, sw = 0, tSum = 0, n = 0;
  for (let ms = dMs - 18 * H + stepH * H; ms <= dMs + 6 * H; ms += stepH * H) {
    const pv = memberVal(m, 'precipitation', c.ks, ms), t1 = memberVal(m, 'temperature_2m', c.ks, ms), t0 = stepH === 3 ? memberVal(m, 'temperature_2m', c.ks, ms - 3 * H) : t1;
    if (pv == null || t1 == null || t0 == null) return null;
    const T = (t0 + t1) / 2 + lapse;
    p += Math.max(0, pv); sw += Math.max(0, pv) * solidFraction(T); tSum += T; n++;
  }
  return n === 24 / stepH ? { p: r2(p), sw: r2(sw), t: r2(tSum / n) } : null;
}

// --- engine calls ---
const hourOf = (st) => ({ p: st.fused?.precipitation?.dist ? Math.max(0, meanOf(st.fused.precipitation.dist)) : NaN, t: st.fused?.temperature?.dist ? meanOf(st.fused.temperature.dist) : NaN, ps: st.fused?.pSnow ?? NaN });
const stat = { calls: 0, errors: 0, firstErrors: [], ms: 0 };
function call(slot, s, cube, nowMs, toMs, opts) {
  const input = { ...inputFromSlot(slot, s.row, cube, eng.clima, { nowMs, window: { fromMs: nowMs, toMs, stepH: 1 } }), ...s.extra };
  const t0 = performance.now();
  try { const res = eng.fuseCubePoint(input, opts); stat.calls++; stat.ms += performance.now() - t0; return res; } catch (e) { stat.errors++; if (stat.firstErrors.length < 5) stat.firstErrors.push(`${s.id} ${isoDay(nowMs)}: ${String(e?.message ?? e).slice(0, 200)}`); return null; }
}
/** Window W(D) from a map stamp → { p, t, ps }: all 24 stamps or null. */
function windowOf(hours, dMs) {
  const p = [], t = [], ps = [];
  for (let ms = dMs - 17 * H; ms <= dMs + 6 * H; ms += H) { const x = hours.get(ms); if (!x || !fin(x.p) || !fin(x.t)) return null; p.push(x.p); t.push(x.t); ps.push(x.ps); }
  const psf = fillPhase(Float64Array.from(ps));
  let sum = 0, swT = 0, swP = 0, fb = 0, tSum = 0;
  for (let i = 0; i < 24; i++) { const sT = solidFraction(t[i]); sum += p[i]; swT += p[i] * sT; tSum += t[i]; if (fin(psf[i])) swP += p[i] * Math.min(1, Math.max(0, psf[i])); else { swP += p[i] * sT; fb++; } }
  return { p: r2(sum), swT: r2(swT), swP: r2(swP), t: r2(tSum / 24), fb };
}
/** Day 3: the stages 2 and 3 deliver 3-h steps (lead 51, 54, …). W(D) = the eight steps ending D-1 09:00 … D 06:00; a step's amount = rate x 3 h, its share from the mean temperature of both ends (pSnow of the step end). */
function windowOf3(steps, dMs) {
  let sum = 0, swT = 0, swP = 0, fb = 0, tSum = 0;
  for (let ms = dMs - 15 * H; ms <= dMs + 6 * H; ms += 3 * H) {
    const x = steps.get(ms), x0 = steps.get(ms - 3 * H);
    if (!x || !x0 || !fin(x.p) || !fin(x.t) || !fin(x0.t)) return null;
    const amount = x.p * 3, T = (x.t + x0.t) / 2, sT = solidFraction(T);
    sum += amount; swT += amount * sT; tSum += T;
    if (fin(x.ps)) swP += amount * Math.min(1, Math.max(0, x.ps)); else { swP += amount * sT; fb++; }
  }
  return { p: r2(sum), swT: r2(swT), swP: r2(swP), t: r2(tSum / 8), fb };
}
const mergeSeries = (prev, next) => {   // the series of day S with the first step of day S+1 appended (block 21 UTC needs the stamp 00:00 of the next day)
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
  const hours = { f15: new Map(sites.map((s) => [s.id, new Map()])), f14: new Map(sites.map((s) => [s.id, new Map()])) };
  const prev = new Map();   // point → t1 series of the day before
  const rowOf = (s, dMs) => ((rows[s.id] ??= {})[isoDay(dMs)] ??= {});
  for (let S = first - 3 * DAY; S <= last; S += DAY) {
    // below 3 GB free: do nothing (no slot is held here) and wait for the machine; give up after 15 minutes — the month is then redone on the next start
    for (let w = 0; os.freemem() < MIN_FREE; w++) {
      global.gc?.();
      if (w >= 45) { console.error(`${month}: stopped at ${isoDay(S)} — free memory ${(os.freemem() / 1024 ** 3).toFixed(1)} GB < 3 GB for 15 minutes`); process.exit(3); }
      if (w === 0) console.error(`${month} ${isoDay(S)}: waiting, free memory ${(os.freemem() / 1024 ** 3).toFixed(1)} GB < 3 GB`);
      await new Promise((r) => setTimeout(r, 20_000));
    }
    const slot = readSlot(isoDay(S));
    if (!slot) { missing.push(isoDay(S)); prev.clear(); continue; }
    slotsRead.push(isoDay(S));
    const day0 = slot.cube.t1?.route === 'day0';
    const seriesCache = new Map();
    const ser = (tier, pid) => { const k = `${tier}|${pid}`; if (!seriesCache.has(k)) seriesCache.set(k, slot.cube[tier] ? seriesFromSlotTier(slot, tier, pid) : null); return seriesCache.get(k); };
    for (const s of sites) {
      // day 3: stages 2 and 3 of the 00-UTC issue, lead 55..78 h = W(S + 3 d)
      const D3 = S + 3 * DAY;
      if (inMonth(D3)) {
        const cube = {}; for (const t of ['t2', 't3']) { const x = ser(t, s.point); if (x) cube[t] = x; }
        if (Object.keys(cube).length) for (const v of ['f15', 'f14']) {
          const res = call(slot, s, cube, S, S + 78 * H, OPTS[v]);
          if (!res) continue;
          const m = new Map(); for (const st of res.steps) if (st.fused && (st.tier === 't2' || st.tier === 't3') && st.validAtMs - S >= 51 * H) m.set(st.validAtMs, hourOf(st));
          const w = windowOf3(m, D3); if (w) rowOf(s, D3)[`${v}d3`] = w;
        }
      }
      // day 0: eight issues per day on the day-0 series, lead 1..3 h; the 21-UTC issue of the day before is completed with this slot's stamp 00:00
      if (S >= first - DAY && day0) {
        const cur = ser('t1', s.point);
        const merged = mergeSeries(prev.get(s.id), cur);
        for (const v of ['f15', 'f14']) {
          const hm = hours[v].get(s.id);
          const take = (res, nowMs) => { if (res) for (const st of res.steps) if (st.fused && st.validAtMs > nowMs && st.validAtMs <= nowMs + 3 * H) hm.set(st.validAtMs, hourOf(st)); };
          if (merged) { const now = S - 3 * H; take(call(slot, s, { t1: merged }, now, now + 3 * H, OPTS[v]), now); }
          if (cur) for (let b = 0; b < 7; b++) { const now = S + b * 3 * H; take(call(slot, s, { t1: cur }, now, now + 3 * H, OPTS[v]), now); }
          if (inMonth(S)) { const w = windowOf(hm, S); if (w) rowOf(s, S)[`${v}d0`] = w; }
          for (const k of [...hm.keys()]) if (k < S + 7 * H - DAY) hm.delete(k);
        }
        prev.set(s.id, cur);
      } else if (S >= first - DAY) prev.delete(s.id);
      // members (day-0 series)
      if (inMonth(S)) for (const key of Object.keys(MEMBERS)) { const w = memberWindow(key, s, S); if (w) rowOf(s, S)[key] = w; }
    }
  }
  const doc = {
    kind: 'ns/replay', month, builtAt: new Date().toISOString(), freeze: freezeHash, attribution: SLF_ATTRIBUTION,
    engine: { root: 'repository HEAD', f15: stage15.label, f14: stage14.label, options: { f15: OPTS.f15, f14: OPTS.f14 }, tables: Object.fromEntries(Object.entries(reg.tables).map(([k, t]) => [k, t.sha256])) },
    columns: { 'f15d0 / f14d0': 'day 0 (eight issues per day, lead 1..3 h): p = precipitation mm, swT / swP = snow water mm (temperature rule / pSnow), t = mean temperature degC, fb = hours without pSnow', 'f15d3 / f14d3': 'day 3 (00-UTC issue of D-3, stages 2 and 3: eight 3-h steps with lead 57..78 h, amount = rate x 3 h, fb = steps without pSnow)', 'd2 / ch1 / eu / ifs': 'raw members of the day-0 series: p, sw (temperature rule at the site elevation), t' },
    set: FAR ? 'far (NS2, second root)' : 'near (NS)', root: HINDCAST_ROOT,
    sites: sites.map((s) => ({ id: s.id, net: s.net, name: s.name, elev: s.elev, point: s.point, km: s.km, dz: s.dz, climaFrom: s.climaFrom, members: Object.fromEntries(Object.entries(s.members).map(([k, v]) => [k, v && { cells: v.ks.length, hsurf: Math.round(v.hsurf), via: v.via }])) })),
    slots: slotsRead.length, missingSlots: missing, stat: { ...stat, msPerCall: stat.calls ? Math.round((stat.ms / stat.calls) * 10) / 10 : null, seconds: Math.round((Date.now() - t0) / 1000) }, rows,
  };
  writeFileSync(outP, JSON.stringify(doc));
  console.log(`${month}: ${slotsRead.length} slots, ${Object.values(rows).reduce((n, r) => n + Object.keys(r).length, 0)} site-days, ${stat.calls} calls, ${stat.errors} errors, ${doc.stat.seconds} s, free ${(os.freemem() / 1024 ** 3).toFixed(1)} GB`);
  stat.calls = 0; stat.ms = 0; stat.errors = 0;
}
