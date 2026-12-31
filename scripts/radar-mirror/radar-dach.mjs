#!/usr/bin/env node
/**
 * One radar picture for Germany, Austria and Switzerland with the kind of precipitation (`audit/hd-regenradar.md`, contract:
 * `src/sources/radarDach.ts`). Child process of the radar mirror after every RV slot; it reads the pictures the mirror already
 * holds and adds two small sources for the kind:
 *   DE  the DWD's class picture HymecNG (`composite/hymecng/`, 1 km, every 5 min, measured by the dual-polarisation radars)
 *   AT  parameter `pt` of the INCA run (written by `radar-derive.mjs inca` into INCA_PT_DIR)
 *   CH  worked out from terrain height and snow line (MeteoSwiss gives no kind)
 * The snow line is fitted to the measured classes of the last hour, per node of a coarse grid; where nothing falls it follows the
 * 2-m temperature of ICON-D2. Forecast pictures carry the kind from height and snow line (Austria: from INCA).
 *
 *   node --experimental-strip-types --import <app>/scripts/lib/register-ts.mjs radar-dach.mjs <imgRoot> <rvStamp> <cacheDir>
 *
 * Writes `<imgRoot>/dach/<stamp>/{a.png,f010…f120.png,slot.json}` and, last, `<imgRoot>/dach/latest/meta.json`. Missing measured
 * slots of the last two hours are made up from the store (at most BACKFILL per run). Prints one JSON line.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { File as H5File } from 'jsfive';
import { decodePng, encodePng } from '../lib/png.mjs';
import { dataUrl } from '../../src/sources/dataBase.ts';
import { DE1200_CORNERS, psFwd } from '../../src/sources/radolanGeo.ts';
import { rzcFwd } from '../../src/sources/meteoSwissGeo.ts';
import { incaFwd } from '../../src/sources/geosphereIncaGeo.ts';
import { precipFromU8Log, precipToU8Log } from '../../src/scalar/RainLayer.ts';
import {
  DACH_ANALYSIS, DACH_H, DACH_KEEP, DACH_KEEP_FORECAST, DACH_LEADS, DACH_PAST_MIN, DACH_STEP_MIN, DACH_W, dachForecastFile, dachKm, dachLat,
  dachLon, dachNode, dachRvStamp, dachStamp, dachStampMs, parseDachMeta,
} from '../../src/sources/radarDach.ts';

const W = DACH_W, H = DACH_H, N = W * H, W2 = W / 2, H2 = H / 2, MIN = 60_000;
/** `set`: measured slots made up later per run — a fresh store is complete after a few slots without holding up the radar. */
const BACKFILL = Number(process.env.DACH_BACKFILL ?? 8);
const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, '..', '..', 'src', 'radar', 'dach');
const UA = 'buscosun-radar-mirror (buscosun-web/audit/hd-regenradar.md)';
const t0 = Date.now();
const note = (m) => console.error(`dach: ${m}`);

// ---------- small raster helpers ------------------------------------------------------------------------------------
const RATE = Float32Array.from({ length: 256 }, (_, b) => precipFromU8Log(b));
function blur(src, w, h, sigma) {
  if (sigma >= 3) {   // three box passes
    const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
    let a = src; for (let k = 0; k < 3; k++) a = box(a, w, h, r);
    return a;
  }
  const r = Math.ceil(3 * sigma), k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const s = k.reduce((a, b) => a + b, 0), tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = src[y * w + x]; if (v) for (let i = -r; i <= r; i++) { const q = x + i; if (q >= 0 && q < w) tmp[y * w + q] += v * k[i + r]; } }
  for (let y = 0; y < h; y++) for (let i = -r; i <= r; i++) { const q = y + i; if (q < 0 || q >= h) continue; const f = k[i + r] / (s * s), a = y * w, b = q * w; for (let x = 0; x < w; x++) { const v = tmp[a + x]; if (v) out[b + x] += v * f; } }
  return out;
}
function box(src, w, h, r) {
  const n = 2 * r + 1, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = 0; x < Math.min(r, w); x++) s += src[o + x]; for (let x = 0; x < w; x++) { if (x + r < w) s += src[o + x + r]; if (x - r - 1 >= 0) s -= src[o + x - r - 1]; tmp[o + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y < Math.min(r, h); y++) s += tmp[y * w + x]; for (let y = 0; y < h; y++) { if (y + r < h) s += tmp[(y + r) * w + x]; if (y - r - 1 >= 0) s -= tmp[(y - r - 1) * w + x]; out[y * w + x] = s / n; } }
  return out;
}
/** Cells within 3 cells of precipitation (only there the kind matters). */
function near(bytes) {
  const a = new Uint8Array(N), o = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0, last = -9; x < W + 3; x++) { if (x < W && bytes[y * W + x]) last = x; if (x >= 3 && x - 3 < W && last >= x - 6) a[y * W + x - 3] = 1; }
  for (let x = 0; x < W; x++) for (let y = 0, last = -9; y < H + 3; y++) { if (y < H && a[y * W + x]) last = y; if (y >= 3 && y - 3 < H && last >= y - 6) o[(y - 3) * W + x] = 1; }
  return o;
}
/** Bilinear samples of `src` at the positions of a map; outside = 0. */
function sample(src, w, h, map, out = new Float32Array(map.n)) {
  const { u, v, n } = map;
  for (let k = 0; k < n; k++) {
    const x = u[k], y = v[k], i = Math.floor(x), j = Math.floor(y);
    if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) { out[k] = 0; continue; }
    const a = x - i, b = y - j, q = j * w + i;
    out[k] = (src[q] * (1 - a) + src[q + 1] * a) * (1 - b) + (src[q + w] * (1 - a) + src[q + w + 1] * a) * b;
  }
  return out;
}

// ---------- fixed grids ---------------------------------------------------------------------------------------------
const wpng = decodePng(readFileSync(join(ASSETS, 'weights.png'))), rpng = decodePng(readFileSync(join(ASSETS, 'relief.png')));
if (wpng.width !== W || wpng.height !== H || rpng.width !== W2 || rpng.height !== H2) throw new Error('dach: fremdes Gitter in src/radar/dach');
const LON = Float64Array.from({ length: W }, (_, x) => dachLon(x + 0.5)), LAT = Float64Array.from({ length: H }, (_, y) => dachLat(y + 0.5));
const height2 = Float32Array.from({ length: W2 * H2 }, (_, k) => rpng.data[k * 3] * 16 + rpng.data[k * 3 + 1] / 16);
/** Cells of one radar: index in the picture, weight 0..1 and position in the source grid (from the outer corners NW, NE, SE, SW). */
function cells(channel, corners, fwd, cols, rows) {
  const [nw, ne, se, sw] = corners.map(([lo, la]) => fwd(lo, la));
  const west = (nw[0] + sw[0]) / 2, east = (ne[0] + se[0]) / 2, north = (nw[1] + ne[1]) / 2, south = (sw[1] + se[1]) / 2;
  let n = 0; for (let k = 0; k < N; k++) if (wpng.data[k * 3 + channel]) n++;
  const m = { n, i: new Int32Array(n), w: new Float32Array(n), u: new Float32Array(n), v: new Float32Array(n) };
  for (let k = 0, q = 0; k < N; k++) {
    const b = wpng.data[k * 3 + channel]; if (!b) continue;
    const [x, y] = fwd(LON[k % W], LAT[(k / W) | 0]);
    m.i[q] = k; m.w[q] = b / 255; m.u[q] = ((x - west) / (east - west)) * cols - 0.5; m.v[q] = ((y - north) / (south - north)) * rows - 0.5; q++;
  }
  return m;
}

// ---------- the store -----------------------------------------------------------------------------------------------
const [imgRoot, rvStamp, cacheDir] = process.argv.slice(2);
if (!imgRoot || !/^\d{10}$/.test(rvStamp ?? '') || !cacheDir) { console.error('usage: radar-dach.mjs <imgRoot> <rvStamp YYMMDDHHMM> <cacheDir>'); process.exit(2); }
mkdirSync(cacheDir, { recursive: true });
const slotMs = dachStampMs(`20${rvStamp.slice(0, 6)}T${rvStamp.slice(6)}`), root = join(imgRoot, 'dach');
const json = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const slots = (source) => { const d = join(imgRoot, source); return existsSync(d) ? readdirSync(d).filter((s) => /^\d{8}T\d{4}$/.test(s)).sort() : []; };
/** Rate plane (mm/h) of a two-channel picture. */
function plane(path) {
  if (!existsSync(path)) return null;
  try {
    const p = decodePng(readFileSync(path)); if (p.channels !== 2) return null;
    const v = new Float32Array(p.width * p.height); for (let k = 0; k < v.length; k++) v[k] = RATE[p.data[k * 2 + 1]];
    return { v, w: p.width, h: p.height };
  } catch (e) { note(`${path.split(/[\\/]/).slice(-3).join('/')} unlesbar (${e.message})`); return null; }
}

const DE = cells(0, DE1200_CORNERS, psFwd, 1100, 1200);
let AT = null, CH = null;
const inca = slots('inca-5m').map((s) => ({ s, ms: dachStampMs(s), meta: json(join(imgRoot, 'inca-5m', s, 'meta.json')) })).filter((r) => r.meta?.corners && r.meta.frames?.length);
const rzc = slots('rzc').map((s) => ({ s, ms: dachStampMs(s) })), rzcNc = slots('rzc-nc').map((s) => ({ s, ms: dachStampMs(s) }));
if (inca.length) { const m = inca[inca.length - 1].meta; AT = cells(1, m.corners, incaFwd, m.width, m.height); }
const rzcMeta = rzc.length ? json(join(imgRoot, 'rzc', rzc[rzc.length - 1].s, 'meta.json')) : null;
if (rzcMeta?.corners) CH = cells(2, rzcMeta.corners, rzcFwd, rzcMeta.width, rzcMeta.height);

/** Austria at a time: the newest run whose first picture (+15 min) is not later. */
function austria(ms, maxRun) {
  for (let i = inca.length - 1; i >= 0; i--) {
    const r = inca[i], lead = Math.round((ms - r.ms) / MIN); if (r.ms > maxRun || lead < 15 || lead > 180) continue;
    const p = plane(join(imgRoot, 'inca-5m', r.s, `g${String(lead).padStart(3, '0')}.png`)); if (p) return { ...p, run: r.s, lead };
  }
  return null;
}
/** Switzerland at a time: the measured slot, else the extrapolation of the newest slot before it (`late`: minutes beyond its end). */
function swiss(ms, maxSlot) {
  if (ms <= maxSlot && rzc.some((r) => r.ms === ms)) { const p = plane(join(imgRoot, 'rzc', dachStamp(ms), 'g000.png')); if (p) return { ...p, slot: dachStamp(ms), late: 0 }; }
  for (let i = rzcNc.length - 1; i >= 0; i--) {
    const r = rzcNc[i], lead = Math.round((ms - r.ms) / MIN); if (r.ms > maxSlot || lead < 5 || lead > 135) continue;
    const p = plane(join(imgRoot, 'rzc-nc', r.s, `g${String(Math.min(120, lead)).padStart(3, '0')}.png`)); if (p) return { ...p, slot: r.s, late: Math.max(0, lead - 120) };
  }
  return null;
}

// ---------- kind of precipitation -----------------------------------------------------------------------------------
async function get(url, ms = 20_000) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
const text = (x) => String(x ?? '').replace(/\0+$/, '');
/** The DWD's class picture of a slot (HymecNG, grid of RV), from the cache or the DWD; null = not there. */
async function classes(ms) {
  const s = dachStamp(ms), file = join(cacheDir, `hymec-${s}.h5`);
  try {
    if (!existsSync(file)) { const b = await get(`https://opendata.dwd.de/weather/radar/composite/hymecng/composite_HymecNG_${s.replace('T', '_')}_000-hd5`); writeFileSync(file, b); }
    const b = readFileSync(file), f = new H5File(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), 'hymec.h5'), w = f.get('where').attrs, q = f.get('what').attrs;
    if (Number(w.xsize) !== 1100 || Number(w.ysize) !== 1200 || Math.abs(w.UL_lon - DE1200_CORNERS[0][0]) > 1e-4 || Math.abs(w.UL_lat - DE1200_CORNERS[0][1]) > 1e-4) throw new Error('fremdes Gitter');
    if (`${text(q.date)}T${text(q.time).slice(0, 4)}` !== s) throw new Error(`Zeit ${text(q.date)} ${text(q.time)}`);
    const v = f.get('dataset1/data1/data').value; if (v.length !== 1_320_000) throw new Error(`${v.length} Werte`);
    return v;
  } catch (e) { rmSync(file, { force: true }); note(`Klassen ${s}: ${e.message}`); return null; }
}
/** Classes on every second cell of the picture (for the snow line), kept in the cache: 255 = nothing known. */
async function classes2(ms) {
  const file = join(cacheDir, `cls2-${dachStamp(ms)}.bin`);
  if (existsSync(file)) { const b = readFileSync(file); if (b.length === W2 * H2) return b; }
  const c = await classes(ms); if (!c) return null;
  const o = Buffer.alloc(W2 * H2, 255);
  for (let k = 0; k < DE.n; k++) { const i = DE.i[k], x = i % W, y = (i / W) | 0; if ((x | y) & 1 || DE.w[k] < 0.6) continue; const q = c[Math.max(0, Math.min(1199, Math.round(DE.v[k]))) * 1100 + Math.max(0, Math.min(1099, Math.round(DE.u[k])))]; if (q < 11 && KNOWN[q]) o[(y >> 1) * W2 + (x >> 1)] = q; }
  writeFileSync(file, o); return o;
}
// 1 not classified, 2 drizzle, 3 rain, 4/5 freezing, 6 rain and snow, 7 snow, 8 graupel, 9 hail, 10 large hail
const SNOW_OF = [0, 0, 0, 0, 0, 0, 0.55, 1, 0.8, 0, 0], KNOWN = [0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0];
/** Share of snow from single cells: near neighbours count fully, wider ones fill the gaps. */
function share(sw, w, W_, H_, sigma) {
  const a = blur(sw, W_, H_, sigma), b = blur(w, W_, H_, sigma), a2 = blur(sw, W_, H_, 6), b2 = blur(w, W_, H_, 6), o = new Float32Array(a.length);
  for (let k = 0; k < o.length; k++) { const q = b[k] + 0.02 * b2[k]; o[k] = q > 1e-7 ? (a[k] + 0.02 * a2[k]) / q : -1; }
  return o;
}
function splitClasses(c) {
  const sw = new Float32Array(c.length), w = new Float32Array(c.length);
  for (let k = 0; k < c.length; k++) { const q = c[k]; if (q < 11 && KNOWN[q]) { w[k] = 1; sw[k] = SNOW_OF[q]; } }
  return { sw, w };
}
/** Nearest sample without mixing in the marker −1 = unknown. */
function shareAt(src, w, h, map) {
  const o = new Float32Array(map.n);
  for (let k = 0; k < map.n; k++) { const i = Math.round(map.u[k]), j = Math.round(map.v[k]); o[k] = i < 0 || j < 0 || i >= w || j >= h ? -1 : src[j * w + i]; }
  return o;
}
const ptCache = new Map();
/** INCA kind of a run (`incaKindPlane`: count, lead times / 15 min, pictures), written by the derive step. */
function incaKind(run) {
  if (!ptCache.has(run)) {
    let v = null; const f = process.env.INCA_PT_DIR ? join(process.env.INCA_PT_DIR, `${run}.bin.gz`) : '';
    try { if (f && existsSync(f)) v = gunzipSync(readFileSync(f)); } catch (e) { note(`pt ${run}: ${e.message}`); }
    const m = inca.find((r) => r.s === run)?.meta; ptCache.set(run, v && m && v[0] && v.length === 1 + v[0] + v[0] * m.width * m.height ? { v, w: m.width, h: m.height, leads: [...v.subarray(1, 1 + v[0])] } : null);
  }
  return ptCache.get(run);
}
// 1 rain, 3 freezing rain, 5 snow, 7 rain and snow, 255 none
function incaShare(run, lead) {
  const p = incaKind(run); if (!p) return null;
  const n = p.w * p.h, near15 = p.leads.reduce((a, l, i) => (Math.abs(l * 15 - lead) < Math.abs(p.leads[a] * 15 - lead) ? i : a), 0);
  if (Math.abs(p.leads[near15] * 15 - lead) > 30) return null;
  const o = 1 + p.leads.length + near15 * n, sw = new Float32Array(n), w = new Float32Array(n);
  for (let k = 0; k < n; k++) { const q = p.v[o + k]; if (q === 1 || q === 3 || q === 5 || q === 7) { w[k] = 1; sw[k] = q === 5 ? 1 : q === 7 ? 0.5 : 0; } }
  return { sw, w, all: () => share(sw, w, p.w, p.h, 1), cols: p.w, rows: p.h };
}

// ---------- snow line -----------------------------------------------------------------------------------------------
const NX = 25, NY = 21;
/** Height where the 2-m temperature of ICON-D2 passes 1,2 °C (6,5 K per km), mean around each node; null without the model. */
async function modelLine() {
  const file = join(cacheDir, 'temp.json'), hour = Math.floor(slotMs / 3_600_000);
  const old = json(file); if (old?.hour === hour) return old.v;
  try {
    const idx = JSON.parse((await get(dataUrl('index.json'))).toString('utf8')), run = idx.runs.find((r) => r.temp?.steps?.length && Date.parse(r.runAt) <= slotMs);
    if (!run) throw new Error('kein Lauf'); const step = Math.round((slotMs - Date.parse(run.runAt)) / 3_600_000), s = run.temp.steps.find((q) => q.step === step); if (!s) throw new Error(`Schritt ${step} fehlt`);
    const [tb, hb] = await Promise.all([get(dataUrl(`${run.path}/${s.file}`)), get(dataUrl(idx.hsurf ?? 'hsurf-v1.png'))]), t = decodePng(tb), h = decodePng(hb), { nw, se } = run.grid.corners;
    if (t.width !== h.width || t.height !== h.height) throw new Error('Gitter ungleich');
    const v = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const lo = dachLon((i / (NX - 1)) * W), la = dachLat((j / (NY - 1)) * H), cx = ((lo - nw[0]) / (se[0] - nw[0])) * t.width, cy = ((nw[1] - la) / (nw[1] - se[1])) * t.height; let a = 0, n = 0;
      for (let y = Math.max(0, (cy - 10) | 0); y < Math.min(t.height, cy + 10); y++) for (let x = Math.max(0, (cx - 10) | 0); x < Math.min(t.width, cx + 10); x++) {
        const k = y * t.width + x, T = run.temp.vMin + (t.data[k * t.channels] / 255) * (run.temp.vMax - run.temp.vMin), z = (h.data[k * h.channels] / 255) * run.temp.demMax; a += z + (T - 1.2) / 0.0065; n++;
      }
      v.push(n ? Math.round(Math.max(0, Math.min(5000, a / n))) : null);
    }
    writeFileSync(file, JSON.stringify({ hour, v })); return v;
  } catch (e) { note(`Modell-Schneegrenze: ${e.message}`); return old?.v && hour - old.hour <= 6 ? old.v : null; }
}
/** Fit per node (radius 75 km): the height where half of the measured precipitation is snow. */
function fitLine(S, Wt, prior) {
  const L = new Float32Array(NX * NY), ok = new Uint8Array(NX * NY), B = 64;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const cx = (i / (NX - 1)) * W2, cy = (j / (NY - 1)) * H2, km = dachKm(cy * 2) * 2, R = 75 / km, q = j * NX + i, a = new Float64Array(B), n = new Float64Array(B); let m = 0;
    for (let y = Math.max(0, Math.ceil(cy - R)); y < Math.min(H2, cy + R); y++) for (let x = Math.max(0, Math.ceil(cx - R)); x < Math.min(W2, cx + R); x++) {
      const k = y * W2 + x; if (Wt[k] < 0.9 || Math.hypot(x - cx, y - cy) > R) continue;
      const b = Math.min(B - 1, Math.max(0, height2[k] / 50) | 0); a[b] += S[k] / Wt[k]; n[b]++; m++;
    }
    if (m < 150) continue;
    const hh = [], f = []; for (let b = 0; b < B; b++) if (n[b] > 6) { hh.push(b * 50 + 25); f.push(a[b] / n[b]); }
    if (hh.length < 3) continue;
    const c = f.findIndex((x) => x >= 0.5), p = prior?.[q] ?? null; ok[q] = 1;
    L[q] = c > 0 ? hh[c - 1] + ((0.5 - f[c - 1]) / (f[c] - f[c - 1])) * (hh[c] - hh[c - 1])
      : c === 0 ? Math.max(0, Math.min(p ?? Infinity, hh[0] - 60)) : Math.max(p ?? 0, hh[hh.length - 1] + 150);   // snow down to the lowest / rain up to the highest place
  }
  const measured = ok.reduce((x, y) => x + y, 0); if (!measured && !prior) return null;
  const v = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    let a = 0, b = 0;
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const q = y * NX + x; if (!ok[q]) continue; const d = (x - i) ** 2 + (y - j) ** 2, g = Math.exp(-d / 1.28) + 0.08 * Math.exp(-d / 8) + (prior ? 0 : 1e-3); a += L[q] * g; b += g; }
    const p = prior?.[j * NX + i]; if (p != null) { a += p * 0.03; b += 0.03; }
    v.push(Math.round(b ? a / b : 0));
  }
  return { nx: NX, ny: NY, v, measured };
}

// ---------- movement -----------------------------------------------------------------------------------------------
const FX = 9, FY = 12, FSTEP = 96;
/** Shift of the last 40 minutes (three pairs 20 min apart), block by block: normalised correlation at 1/8, refined at 1/4 size. */
function movement(frames) {
  const pairs = [[4, 2], [3, 1], [2, 0]].map(([a, b]) => [frames[a], frames[b]]).filter((p) => p[0] && p[1]);
  const zero = { x0: FSTEP, y0: FSTEP, step: FSTEP, nx: FX, ny: FY, vx: Array(FX * FY).fill(0), vy: Array(FX * FY).fill(0) }; if (!pairs.length) return zero;
  const small = (b, f) => { const w = W / f | 0, h = H / f | 0, o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += RATE[b[(y * f + j) * W + x * f + i]]; o[y * w + x] = Math.log1p((s / (f * f)) * 4); } return { o, w, h }; };
  const lv = [8, 4].map((f) => ({ f, p: pairs.map(([a, b]) => [small(a, f), small(b, f)]) }));
  /** Mean correlation of all pairs for the shift (dx, dy) in cells of the level. */
  const corr = (l, cx, cy, dx, dy, ref) => {
    const r = 48 / l.f; let sum = 0, n = 0;
    l.p.forEach(([A, B], q) => {
      const R = ref[q]; if (!R) return; let sb = 0, sbb = 0, sab = 0;
      for (let y = -r; y < r; y++) { const ya = cy + y, yb = ya + dy; if (ya < 0 || ya >= A.h) continue; for (let x = -r; x < r; x++) { const xa = cx + x; if (xa < 0 || xa >= A.w) continue; const w = R.win[(y + r) * 2 * r + x + r], xb = xa + dx, b = yb < 0 || yb >= B.h || xb < 0 || xb >= B.w ? 0 : B.o[yb * B.w + xb]; sb += w * b; sbb += w * b * b; sab += w * b * A.o[ya * A.w + xa]; } }
      const vb = sbb / R.sw - (sb / R.sw) ** 2; if (vb > 1e-6) sum += (sab / R.sw - R.m * (sb / R.sw)) / Math.sqrt(R.v * vb); n++;
    });
    return n ? sum / n : -1;
  };
  const refOf = (l, cx, cy) => { const r = 48 / l.f; return l.p.map(([A]) => { const win = new Float32Array(4 * r * r); let sw = 0, s = 0, ss = 0; for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) { const xa = cx + x, ya = cy + y; if (xa < 0 || ya < 0 || xa >= A.w || ya >= A.h) continue; const w = Math.cos(((x + 0.5) / (2 * r)) * Math.PI) ** 2 * Math.cos(((y + 0.5) / (2 * r)) * Math.PI) ** 2, a = A.o[ya * A.w + xa]; win[(y + r) * 2 * r + x + r] = w; sw += w; s += w * a; ss += w * a * a; } const m = s / sw, v = ss / sw - m * m; return m > 0.01 && v > 1e-5 ? { win, sw, m, v } : null; }); };
  const vx = new Float32Array(FX * FY), vy = new Float32Array(FX * FY), q = new Float32Array(FX * FY);
  for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) {
    const k = j * FX + i; let best = 0, bx = 0, by = 0;
    { const l = lv[0], cx = Math.round((FSTEP * (i + 1)) / 8), cy = Math.round((FSTEP * (j + 1)) / 8), ref = refOf(l, cx, cy); if (ref.every((r) => !r)) continue; for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { const c = corr(l, cx, cy, dx, dy, ref) - 0.002 * Math.hypot(dx, dy); if (c > best) { best = c; bx = dx; by = dy; } } if (best < 0.25) continue; }
    const l = lv[1], cx = Math.round((FSTEP * (i + 1)) / 4), cy = Math.round((FSTEP * (j + 1)) / 4), ref = refOf(l, cx, cy), C = new Float32Array(49); let m = -1, mx = 0, my = 0; if (ref.every((r) => !r)) continue;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const c = corr(l, cx, cy, bx * 2 + dx, by * 2 + dy, ref); C[(dy + 3) * 7 + dx + 3] = c; if (c > m) { m = c; mx = dx; my = dy; } }
    const peak = (a, b, c) => { const d = a - 2 * b + c; return d < -1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0; }, at = (x, y) => C[(y + 3) * 7 + x + 3];
    const fx = Math.abs(mx) < 3 ? peak(at(mx - 1, my), m, at(mx + 1, my)) : 0, fy = Math.abs(my) < 3 ? peak(at(mx, my - 1), m, at(mx, my + 1)) : 0;
    vx[k] = (bx * 2 + mx + fx) * 2; vy[k] = (by * 2 + my + fy) * 2; q[k] = Math.max(0, m - 0.2);   // cells of 1/4 size per 20 min → cells per 10 min
  }
  const use = [...q.keys()].filter((k) => q[k] > 0); if (!use.length) return zero;
  const med = (a) => { const s = use.map((k) => a[k]).sort((x, y) => x - y); return s[s.length >> 1]; }, mx = med(vx), my = med(vy);
  for (const k of use) if (Math.hypot(vx[k] - mx, vy[k] - my) > 9) q[k] = 0;   // another echo matched by chance
  const ox = [], oy = [];
  for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) { let a = mx * 1e-3, b = my * 1e-3, s = 1e-3; for (const k of use) { const d = ((k % FX) - i) ** 2 + (((k / FX) | 0) - j) ** 2, g = q[k] * (Math.exp(-d / 2.9) + 0.02 * Math.exp(-d / 50)); a += vx[k] * g; b += vy[k] * g; s += g; } ox.push(+(a / s).toFixed(2)); oy.push(+(b / s).toFixed(2)); }
  return { ...zero, vx: ox, vy: oy };
}

// ---------- compose -------------------------------------------------------------------------------------------------
const ramp = new Float32Array(N);   // share of snow from height and snow line, full size
function kindByHeight(line) {
  if (!line) { ramp.fill(0); return; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.max(0, Math.min(W2 - 1.001, x / 2 - 0.25)), v = Math.max(0, Math.min(H2 - 1.001, y / 2 - 0.25)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W2 + i;
    const e = (height2[k] * (1 - a) + height2[k + 1] * a) * (1 - b) + (height2[k + W2] * (1 - a) + height2[k + W2 + 1] * a) * b;
    ramp[y * W + x] = 1 / (1 + Math.exp(-(e - dachNode(line, x, y)) / 70));
  }
}
const Q = 2;   // steps of the rate channel (0,03 of the log scale ≈ 6 %): half the file size, invisible
function picture(parts) {
  const R = new Float32Array(N), F = new Float32Array(N), T = new Float32Array(N);
  for (const p of parts) for (let k = 0; k < p.m.n; k++) { const i = p.m.i[k], w = p.m.w[k], s = p.share ? p.share[k] : -1; R[i] += p.rate[k] * w; F[i] += (s < 0 ? ramp[i] : s) * w; T[i] += w; }
  const r = new Uint8Array(N); for (let k = 0; k < N; k++) { const b = precipToU8Log(R[k]); r[k] = b ? Math.min(255, 1 + Math.round((b - 1) / Q) * Q) : 0; }
  const nb = near(r), px = new Uint8Array(2 * N);
  for (let k = 0; k < N; k++) { px[2 * k] = r[k]; if (nb[k] && T[k] > 0) px[2 * k + 1] = Math.round(Math.max(0, Math.min(1, F[k] / T[k])) * 15) * 17; }
  return { png: encodePng(W, H, px, 2), r };
}
function shift(map, flow, f) {   // positions of a map moved back along the movement by f x 10 min
  const u = new Float32Array(map.n), v = new Float32Array(map.n), at = new Int32Array(N).fill(-1); for (let k = 0; k < map.n; k++) at[map.i[k]] = k;
  for (let k = 0; k < map.n; k++) { const i = map.i[k], x = i % W, y = (i / W) | 0, q = Math.min(FX - 1, Math.max(0, Math.round((x - FSTEP) / FSTEP))) + FX * Math.min(FY - 1, Math.max(0, Math.round((y - FSTEP) / FSTEP))), sx = Math.round(x - flow.vx[q] * f), sy = Math.round(y - flow.vy[q] * f), z = sx >= 0 && sy >= 0 && sx < W && sy < H ? at[sy * W + sx] : -1; u[k] = z < 0 ? map.u[k] : map.u[z]; v[k] = z < 0 ? map.v[k] : map.v[z]; }
  return { ...map, u, v };
}
let bytes = 0, files = 0;
const put = (dir, name, data) => { mkdirSync(dir, { recursive: true }); const f = join(dir, name); writeFileSync(`${f}.tmp`, data); renameSync(`${f}.tmp`, f); bytes += data.length; files++; };
const bytesOf = new Map();
function analysisBytes(ms) {
  if (!bytesOf.has(ms)) { const f = join(root, dachStamp(ms), DACH_ANALYSIS); let r = null; try { if (existsSync(f)) { const p = decodePng(readFileSync(f)); r = new Uint8Array(N); for (let k = 0; k < N; k++) r[k] = p.data[2 * k]; } } catch { r = null; } bytesOf.set(ms, r); }
  return bytesOf.get(ms);
}
async function analysis(ms) {
  const g = plane(join(imgRoot, 'rv-past', dachRvStamp(ms), 'g000.png')); if (!g) return null;
  let c = await classes(ms), at = ms; if (!c) { at = ms - 5 * MIN; c = await classes(at); }
  const parts = [], hail = []; let kind = 'height';
  if (c) {
    const { sw, w } = splitClasses(c); parts.push({ m: DE, rate: sample(g.v, 1100, 1200, DE), share: shareAt(share(sw, w, 1100, 1200, 1.1), 1100, 1200, DE) }); kind = 'measured';
    const seen = new Map(); for (let k = 0; k < DE.n; k++) { if (DE.w[k] < 0.5) continue; const q = c[Math.round(DE.v[k]) * 1100 + Math.round(DE.u[k])]; if (q === 9 || q === 10) seen.set(DE.i[k], q - 8); }
    for (const [i, q] of [...seen].sort((a, b) => b[1] - a[1]).slice(0, 4000)) hail.push([i % W, (i / W) | 0, q]);
  } else parts.push({ m: DE, rate: sample(g.v, 1100, 1200, DE) });
  const a = AT && austria(ms, ms), s = CH && swiss(ms, ms); let aKind = 'height';
  if (a) { const p = incaShare(a.run, a.lead); parts.push({ m: AT, rate: sample(a.v, a.w, a.h, AT), share: p && shareAt(p.all(), p.cols, p.rows, AT) }); if (p) aKind = 'inca'; }
  if (s) parts.push({ m: CH, rate: sample(s.v, s.w, s.h, CH) });
  const pic = picture(parts), dir = join(root, dachStamp(ms)); bytesOf.set(ms, pic.r);
  const src = { de: { kind, classAt: c ? dachStamp(at) : null }, at: { kind: aKind, run: a?.run ?? null }, ch: { kind: 'height', slot: s?.slot ?? null } };
  put(dir, 'slot.json', JSON.stringify({ stamp: dachStamp(ms), hail, src })); put(dir, DACH_ANALYSIS, pic.png);
  return { hail, src };
}

// ---------- run -----------------------------------------------------------------------------------------------------
const hour = await Promise.all(Array.from({ length: 7 }, (_, i) => classes2(slotMs - i * 10 * MIN))), prior = await modelLine();
const S = new Float32Array(W2 * H2), Wt = new Float32Array(W2 * H2);
for (const c of hour) if (c) for (let z = 0; z < c.length; z++) if (c[z] !== 255) { Wt[z]++; S[z] += SNOW_OF[c[z]]; }
const run = inca[inca.length - 1];
if (run && AT) for (const lead of [15, 30, 45]) { const p = incaShare(run.s, lead); if (p) for (let k = 0; k < AT.n; k++) { const i = AT.i[k], x = i % W, y = (i / W) | 0; if ((x | y) & 1 || AT.w[k] < 0.6) continue; const q = Math.max(0, Math.min(p.rows - 1, Math.round(AT.v[k]))) * p.cols + Math.max(0, Math.min(p.cols - 1, Math.round(AT.u[k]))); if (p.w[q]) { const z = (y >> 1) * W2 + (x >> 1); Wt[z]++; S[z] += p.sw[q]; } } }
const line = fitLine(S, Wt, prior); kindByHeight(line);
const tLine = Date.now() - t0;

const now = await analysis(slotMs); if (!now) { console.error(`dach: keine RV-Analyse ${rvStamp} im Bestand`); process.exit(1); }
const order = []; for (let k = 1; k * 5 <= DACH_PAST_MIN; k++) order.push(k); order.sort((a, b) => (a % 2) - (b % 2) || a - b);   // the page shows 10-min steps first
let made = 0; for (const k of order) { if (made >= BACKFILL) break; const ms = slotMs - k * 5 * MIN; if (!existsSync(join(root, dachStamp(ms), DACH_ANALYSIS)) && await analysis(ms)) made++; }
const tPast = Date.now() - t0;

const flow = movement([0, 1, 2, 3, 4].map((k) => analysisBytes(slotMs - k * 10 * MIN)));
const tFlow = Date.now() - t0;
const leads = [], dir = join(root, dachStamp(slotMs)); let late = null;
for (const lead of DACH_LEADS) {
  const g = plane(join(imgRoot, 'rv', rvStamp, `g${String(lead).padStart(3, '0')}.png`)); if (!g) break;
  const ms = slotMs + lead * MIN, a = AT && austria(ms, slotMs), s = CH && swiss(ms, slotMs), parts = [{ m: DE, rate: sample(g.v, g.w, g.h, DE) }];
  if (a) { const p = incaShare(a.run, a.lead); parts.push({ m: AT, rate: sample(a.v, a.w, a.h, AT), share: p && shareAt(p.all(), p.cols, p.rows, AT) }); }
  if (s) { const m = s.late ? (late ??= new Map()).get(s.late) ?? late.set(s.late, shift(CH, flow, s.late / 10)).get(s.late) : CH; parts.push({ m, rate: sample(s.v, s.w, s.h, m) }); }
  put(dir, dachForecastFile(lead), picture(parts).png); leads.push(lead);
}

// retention: 2 h of measured slots, the forecast only of the newest ones
const have = readdirSync(root).filter((s) => /^\d{8}T\d{4}$/.test(s)).sort();
for (const s of have) if (!(dachStampMs(s) >= slotMs - (DACH_KEEP - 1) * 5 * MIN)) rmSync(join(root, s), { recursive: true, force: true });
const past = have.filter((s) => dachStampMs(s) >= slotMs - (DACH_KEEP - 1) * 5 * MIN && dachStampMs(s) <= slotMs && existsSync(join(root, s, DACH_ANALYSIS)));
for (const s of past.slice(0, -DACH_KEEP_FORECAST)) for (const f of readdirSync(join(root, s))) if (/^f\d{3}\.png$/.test(f)) rmSync(join(root, s, f), { force: true });
for (const f of readdirSync(cacheDir)) { const m = /^(?:hymec|cls2)-(\d{8}T\d{4})\./.exec(f); if (m && dachStampMs(m[1]) < slotMs - 150 * MIN) rmSync(join(cacheDir, f), { force: true }); }

const hail = {}; for (const s of past) { const q = json(join(root, s, 'slot.json')); if (q?.hail?.length) hail[s] = q.hail; }
const meta = { schema: 1, stamp: dachStamp(slotMs), validAtMs: slotMs, madeAtMs: Date.now(), past, leads, flow, snowLine: line, hail, src: now.src };
if (!parseDachMeta(JSON.parse(JSON.stringify(meta)))) throw new Error('dach: eigene meta.json besteht den Client-Prüfer nicht');
put(join(root, 'latest'), 'meta.json', JSON.stringify(meta) + '\n');
console.log(JSON.stringify({ ok: true, files, bytes, ms: Date.now() - t0, made, leads: leads.length, nodes: line?.measured ?? 0, src: `${now.src.de.kind}/${now.src.at.kind}`, t: [tLine, tPast, tFlow] }));
