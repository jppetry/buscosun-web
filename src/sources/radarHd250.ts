/**
 * Phase R250 (`audit/radar-250m.md`) — contract and algebra of the 250-m precipitation product for Germany:
 * the RV analysis (1 km, official DWD composite) downscaled to the 250-m structure measured by the 17 DWD site
 * radars (`px250`, `dwdPx250.ts`). ONE file for the producer (`scripts/radar-mirror/radar-derive.mjs hd250`), the
 * client (`src/scalar/radarHd250.ts`, `MapView`) and the verifier (`verify:radar-250m`).
 *
 * Product (per RV slot, only the ANALYSIS — the extrapolation 5…120 min stays 1 km):
 *   radar/img/v1/rv-past/<YYMMDDHHMM>/hd250.json                  meta (schema 1, builder/checker below)
 *   radar/img/v1/rv-past/<YYMMDDHHMM>/h<ty><tx>.png               up to 16 tiles 1100 × 1200, grey 8 bit = `precipToU8Log`
 *                                                                 (dry tiles are not written; the meta lists the present ones)
 *   radar/img/v1/rv-past/<YYMMDDHHMM>/o<ty><tx>.png               up to 4 tiles 1100 × 1200 of the 500-m overview, same log
 *                                                                 bytes (only with `RADAR_HD250_SMOOTH=1`; meta field `overview`)
 *
 * Grid: the DE1200 grid of RV divided by four — 4400 × 4800 cells of 250 m in the same polar-stereographic plane; tile
 * (tx, ty) covers columns tx·1100 … and rows ty·1200 … of it, i.e. exactly the quarter (tx/4 … (tx+1)/4, ty/4 … (ty+1)/4)
 * of the DE1200 footprint (`de1200Node`). 1-km cell (i, j) = the 4 × 4 block of 250-m cells (4i … 4i+3, 4j … 4j+3).
 *
 * Algebra (§3/§4 of the audit, every constant with its origin):
 *   1. each site image is shifted into the target grid (same projection, same scale: a pure translation — the nearest
 *      cell, offset ≤ 125 m, no interpolation);
 *   2. per 250-m cell the value of the NEAREST site that covers it (lowest beam; `set`, the usual compositing rule);
 *   3. dBZ → mm/h with Z = 256 · R^1,42 (the DWD parameters, wradlib documentation) — used only as a RATIO inside a
 *      1-km cell: the exponent sets the contrast, not the amount;
 *   4. anchoring: every 250-m cell = RV(1-km cell) · R(cell) / mean R over the covered cells of the block; a block with no
 *      site echo keeps the flat 1-km value; RV dry ⇒ dry. The block mean equals RV exactly (float).
 *      With `RADAR_HD250_SMOOTH=1` steps 3 and 4 are `anchorToRvSoft` instead: the structure is smoothed to the beam width and
 *      anchored bilinearly between the block centres (no steps at the 1-km blocks, no rays); the meta says `smooth: 1`.
 *   5. log quantisation 0,06 … 200 mm/h (`precipToU8Log`, the HD-3 plane), tiles 1100 × 1200.
 */

import { precipToU8Log, PRECIP_LOG_MIN, PRECIP_LOG_MAX, PRECIP_LOG_STEPS, PRECIP_LOG_EPS } from '../scalar/RainLayer';
import { psFwd } from './radolanGeo';
import { rvPastDir } from './radolanRuns';
import type { Px250Grid } from './dwdPx250';
import type { HxGrid } from './dwdHx';

/** Phase HDR: where the 250-m structure came from — the 17 site images composited here (`px250`, Phase R250) or the
 *  DWD's HX composite (`hx`, E-HDR-2). The producer's switch `RADAR_HD250_SRC` picks; the meta names it. */
export type Hd250Source = 'px250' | 'hx';
export const HD250_SOURCES: readonly Hd250Source[] = Object.freeze(['px250', 'hx']);

// --- grid ---------------------------------------------------------------------------------------------------------
/** 250-m cells per 1-km cell and axis. */
export const HD250_FACTOR = 4;
export const HD250_CELL_M = 250;
export const HD250_COLS = 1100 * HD250_FACTOR;   // 4400
export const HD250_ROWS = 1200 * HD250_FACTOR;   // 4800
/** Tiles per axis and tile size (each tile is one RV-sized texture). */
export const HD250_TILES_X = 4;
export const HD250_TILES_Y = 4;
export const HD250_TILE_W = HD250_COLS / HD250_TILES_X;   // 1100
export const HD250_TILE_H = HD250_ROWS / HD250_TILES_Y;   // 1200
/**
 * False easting/northing of the RV composite's projection (`/where projdef` of `composite_rv_*`, 2026-09-29 … 10-09:
 * `+x_0=543196.83521776402 +y_0=3622588.8619310022`). With them the 1-km cell (i, j) has its centre at the true
 * polar-stereographic coordinates X = i · 1000 − RV_X0, Y = −j · 1000 − RV_Y0 (ODIM corners = outer edges, §3.1).
 */
export const RV_X0 = 543196.83521776402;
export const RV_Y0 = 3622588.8619310022;
/** DWD Z-R parameters (wradlib: "DWD uses a=256, b=1.42"). Only the ratio inside a 1-km block uses them. */
export const HD250_ZR = Object.freeze({ a: 256, b: 1.42 });

/** True polar-stereographic centre of the 250-m cell (k, l): quarter cells of the 1-km cell, centres at ±125/±375 m. */
export function hd250CellXY(k: number, l: number): [number, number] {
  return [HD250_CELL_M * k - 375 - RV_X0, -HD250_CELL_M * l + 375 - RV_Y0];
}

/** Integer shift of a site image into the target grid (column/row of target = site column/row + shift) and the
 *  sub-cell remainder in cells (|frac| ≤ 0,5 ⇔ ≤ 125 m). */
export function px250Shift(g: Pick<Px250Grid, 'x0' | 'y0'>): { dk: number; dl: number; fracX: number; fracY: number } {
  const kx = (RV_X0 - g.x0 + 375) / HD250_CELL_M, ly = (g.y0 - RV_Y0 + 375) / HD250_CELL_M;
  const dk = Math.round(kx), dl = Math.round(ly);
  return { dk, dl, fracX: kx - dk, fracY: ly - dl };
}

// --- composite ----------------------------------------------------------------------------------------------------
export interface Hd250Composite {
  /** mm/h from Z-R per 250-m cell (0 = no echo), NaN = no site covers the cell */
  rate: Float32Array;
  /** distance to the site that supplied the cell (m), +Infinity = not covered */
  dist: Float32Array;
  /** index into `sites` of the supplying site, −1 = none */
  siteIdx: Int8Array;
  sites: string[];
}

/** dBZ → mm/h with Z = a · R^b; no echo → 0; NaN stays NaN. */
export function zrRate(dbz: number, zr: { a: number; b: number } = HD250_ZR): number {
  if (Number.isNaN(dbz)) return NaN;
  if (dbz === -Infinity) return 0;
  return Math.pow(Math.pow(10, dbz / 10) / zr.a, 1 / zr.b);
}

/** Nearest-site composite of the site images on the 250-m target grid (§4 step 1–3). */
export function compositePx250(grids: Px250Grid[]): Hd250Composite {
  const n = HD250_COLS * HD250_ROWS;
  const rate = new Float32Array(n).fill(NaN);
  const dist = new Float32Array(n).fill(Infinity);
  const siteIdx = new Int8Array(n).fill(-1);
  const sites: string[] = [];
  grids.forEach((g, si) => {
    sites.push(g.site);
    const { dk, dl } = px250Shift(g);
    const [sx, sy] = psFwd(g.lon, g.lat);
    const S = g.size;
    const a0 = Math.max(0, -dk), a1 = Math.min(S, HD250_COLS - dk);
    const b0 = Math.max(0, -dl), b1 = Math.min(S, HD250_ROWS - dl);
    if (a1 <= a0 || b1 <= b0) return;
    // squared distance from the site to every target column (x part) once per site
    const dx2 = new Float64Array(a1 - a0);
    for (let a = a0; a < a1; a++) { const X = HD250_CELL_M * (a + dk) - 375 - RV_X0 - sx; dx2[a - a0] = X * X; }
    for (let b = b0; b < b1; b++) {
      const l = b + dl;
      const Y = -HD250_CELL_M * l + 375 - RV_Y0 - sy, dy2 = Y * Y;
      const rowSrc = b * S, rowDst = l * HD250_COLS + dk;
      for (let a = a0; a < a1; a++) {
        const v = g.dbz[rowSrc + a];
        if (Number.isNaN(v)) continue;                      // nodata: this site does not cover the cell
        const d = Math.sqrt(dx2[a - a0] + dy2);
        const t = rowDst + a;
        if (d < dist[t]) { dist[t] = d; siteIdx[t] = si; rate[t] = v === -Infinity ? 0 : Math.pow(Math.pow(10, v / 10) / HD250_ZR.a, 1 / HD250_ZR.b); }
      }
    }
  });
  return { rate, dist, siteIdx, sites };
}

/**
 * Phase HDR (E-HDR-2): the DWD's own 250-m composite `HX` (`dwdHx.ts`) as the structure source instead of the 17 site
 * images — the DWD composited the sites already (`camethod MAXIMUM`), on exactly this grid (shift 0, checked here).
 * Steps 1–2 of §4 fall away; step 3 (Z-R as a ratio) and the anchoring are the same code as for px250.
 * `dist` is not known per cell (the composite does not say which site supplied it): NaN where covered, +Infinity where
 * HX has no data; `siteIdx` −1 everywhere; `sites` = the composite's node list.
 */
export function compositeHx(g: HxGrid): Hd250Composite {
  if (g.cols !== HD250_COLS || g.rows !== HD250_ROWS || g.cellM !== HD250_CELL_M) throw new Error(`hd250: HX-Gitter ${g.cols}×${g.rows} @ ${g.cellM} m`);
  const sh = px250Shift(g);
  if (sh.dk !== 0 || sh.dl !== 0 || Math.abs(sh.fracX) > 1e-6 || Math.abs(sh.fracY) > 1e-6) throw new Error(`hd250: HX liegt um ${sh.dk + sh.fracX} × ${sh.dl + sh.fracY} Zellen neben dem Zielgitter`);
  const n = HD250_COLS * HD250_ROWS;
  const rate = new Float32Array(n);
  const dist = new Float32Array(n);
  const siteIdx = new Int8Array(n).fill(-1);
  for (let k = 0; k < n; k++) {
    const v = g.dbz[k];
    if (Number.isNaN(v)) { rate[k] = NaN; dist[k] = Infinity; continue; }
    dist[k] = NaN;
    rate[k] = v === -Infinity ? 0 : Math.pow(Math.pow(10, v / 10) / HD250_ZR.a, 1 / HD250_ZR.b);
  }
  return { rate, dist, siteIdx, sites: [...g.sites] };
}

// --- anchoring ----------------------------------------------------------------------------------------------------
export interface Hd250Field {
  /** mm/h per 250-m cell, 0 = dry (also outside the RV domain) */
  rate: Float32Array;
  /** 1-km cells that are wet in RV / that received 250-m structure / that stayed flat (no site echo in the block) */
  wetBlocks: number;
  structuredBlocks: number;
  flatBlocks: number;
  /** Phase RG: blocks wet in RV but under the display threshold (only with `minRate`). */
  belowMinBlocks?: number;
}

/**
 * §4 step 4: RV analysis (1100 × 1200 mm/h, NaN outside the radar domain) + composite → 250-m rates whose 4 × 4 block
 * mean equals RV exactly. Pure; the verifier checks mean/dry/flat on synthetic and real inputs.
 */
/**
 * Phase RG (`audit/radar-regenschwelle.md` §6): `minRate` = display threshold on the 1-km value (native RV rates, mm/h) —
 * a block below it stays dry in all 16 cells (counted in `belowMin`); without the option (or 0) byte-identical to R250.
 */
export function anchorToRv(rv: Float32Array, comp: Hd250Composite, opts: { minRate?: number } = {}): Hd250Field {
  if (rv.length !== 1100 * 1200) throw new Error(`hd250: RV-Feld mit ${rv.length} Zellen`);
  const out = new Float32Array(HD250_COLS * HD250_ROWS);
  let wet = 0, structured = 0, flat = 0, belowMin = 0;
  const F = HD250_FACTOR, minRate = opts.minRate ?? 0;
  for (let j = 0; j < 1200; j++) {
    for (let i = 0; i < 1100; i++) {
      const v = rv[j * 1100 + i];
      if (!(v > 0)) continue;                               // dry or NaN ⇒ all 16 cells stay 0
      if (v < minRate - PRECIP_LOG_EPS) { belowMin++; continue; }   // RG: under the display threshold ⇒ dry block (float32 0,06 counts as 0,06)
      wet++;
      // mean of the Z-R rates over the covered cells of the block
      let sum = 0, cnt = 0;
      for (let dy = 0; dy < F; dy++) {
        const row = (j * F + dy) * HD250_COLS + i * F;
        for (let dx = 0; dx < F; dx++) { const r = comp.rate[row + dx]; if (!Number.isNaN(r)) { sum += r; cnt++; } }
      }
      if (cnt > 0 && sum > 0) {
        structured++;
        const mean = sum / cnt;
        for (let dy = 0; dy < F; dy++) {
          const row = (j * F + dy) * HD250_COLS + i * F;
          for (let dx = 0; dx < F; dx++) { const r = comp.rate[row + dx]; out[row + dx] = Number.isNaN(r) ? v : v * (r / mean); }
        }
      } else {
        flat++;
        for (let dy = 0; dy < F; dy++) { const row = (j * F + dy) * HD250_COLS + i * F; for (let dx = 0; dx < F; dx++) out[row + dx] = v; }
      }
    }
  }
  return { rate: out, wetBlocks: wet, structuredBlocks: structured, flatBlocks: flat, ...(minRate > 0 ? { belowMinBlocks: belowMin } : {}) };
}

// --- smooth structure + soft anchoring (producer switch `RADAR_HD250_SMOOTH=1`) --------------------------------------
/** Beam width of the DWD radars: 1° = 0,01745 of the distance. */
export const HD250_BEAM_RAD = 0.01745;
/** Kernel widths (full width at half maximum, m) that are computed; a cell in between mixes its two neighbours by variance.
 *  The widest beam in range is 150 km · 0,01745 ≈ 2,6 km. The first two on the 250-m grid, the others on 500 m. */
const SMOOTH_FWHM_M = [250, 500, 1000, 1800, 2700];
const SMOOTH_FULL_LEVELS = 2;
/** Offset of the structure ratio (mm/h), limits of its factor, corrections towards the RV block means. set. */
const SMOOTH_OFFSET_MMH = 0.05, SMOOTH_FACTOR_MIN = 0.25, SMOOTH_FACTOR_MAX = 4, SMOOTH_PASSES = 2;
const RV_W = HD250_COLS / HD250_FACTOR, RV_H = HD250_ROWS / HD250_FACTOR;
const sigmaM = (fwhm: number): number => fwhm / 2.3548;

/** Per 1-km row the columns [lo, hi) to work on: the needed blocks and `SPAN_MARGIN` around them — more than all kernels
 *  together reach (26 cells), so what lies outside never enters a needed cell. */
const SPAN_MARGIN = 8;
function rowSpans(need: Uint8Array): { lo: Int32Array; hi: Int32Array } {
  const lo = new Int32Array(RV_H).fill(RV_W), hi = new Int32Array(RV_H);
  for (let j = 0; j < RV_H; j++) {
    let a = 0, b = RV_W;
    while (a < RV_W && !need[j * RV_W + a]) a++;
    if (a === RV_W) continue;
    while (!need[j * RV_W + b - 1]) b--;
    for (let y = Math.max(0, j - SPAN_MARGIN); y <= Math.min(RV_H - 1, j + SPAN_MARGIN); y++) {
      lo[y] = Math.min(lo[y], Math.max(0, a - SPAN_MARGIN)); hi[y] = Math.max(hi[y], Math.min(RV_W, b + SPAN_MARGIN));
    }
  }
  return { lo, hi };
}

/** Separable Gauss (`sigma` in cells) over `a` (w × h, zero outside) within the row spans, in place; `tmp` = scratch of the
 *  same length. */
function gauss(a: Float32Array, tmp: Float32Array, w: number, h: number, sigma: number, span: { lo: Int32Array; hi: Int32Array }): void {
  const per = w / RV_W;
  const r = Math.max(1, Math.ceil(2.6 * sigma)), k = new Float64Array(r + 1);
  let sum = 0;
  for (let t = 0; t <= r; t++) { k[t] = Math.exp(-0.5 * (t / sigma) ** 2); sum += t ? 2 * k[t] : k[t]; }
  for (let t = 0; t <= r; t++) k[t] /= sum;
  const line = new Float64Array(w + 2 * r), acc = new Float64Array(w), k0 = k[0];
  for (let y = 0; y < h; y++) {   // along the rows
    const o = y * w, j = (y / per) | 0, x0 = span.lo[j] * per, x1 = span.hi[j] * per;
    if (x1 <= x0) continue;
    line.set(a.subarray(o, o + w), r);
    for (let x = x0; x < x1; x++) acc[x] = k0 * line[x + r];
    for (let t = 1; t <= r; t++) { const kt = k[t], p = r - t, q = r + t; for (let x = x0; x < x1; x++) acc[x] += kt * (line[x + p] + line[x + q]); }
    for (let x = x0; x < x1; x++) tmp[o + x] = acc[x];
  }
  for (let y = 0; y < h; y++) {   // down the columns, row by row (cache-friendly)
    const o = y * w, j = (y / per) | 0, x0 = span.lo[j] * per, x1 = span.hi[j] * per;
    if (x1 <= x0) continue;
    for (let x = x0; x < x1; x++) acc[x] = k0 * tmp[o + x];
    for (let t = 1; t <= r; t++) {
      const kt = k[t], up = (y - t) * w, dn = (y + t) * w;
      if (y >= t && y + t < h) for (let x = x0; x < x1; x++) acc[x] += kt * (tmp[up + x] + tmp[dn + x]);
      else if (y >= t) for (let x = x0; x < x1; x++) acc[x] += kt * tmp[up + x];
      else if (y + t < h) for (let x = x0; x < x1; x++) acc[x] += kt * tmp[dn + x];
    }
    for (let x = x0; x < x1; x++) a[o + x] = acc[x];
  }
}

/** Kernel width (m) per 250-m cell: the beam at the distance of the nearest site, at least one cell. */
function beamWidths(sites: readonly { lon: number; lat: number }[], need: Uint8Array): Float32Array {
  const xy = sites.map((s) => psFwd(s.lon, s.lat)), out = new Float32Array(HD250_COLS * HD250_ROWS).fill(HD250_CELL_M);
  if (!xy.length) return out;
  const F = HD250_FACTOR;
  for (let j = 0; j < RV_H; j++) for (let i = 0; i < RV_W; i++) {
    if (!need[j * RV_W + i]) continue;
    const cx = 1000 * i - RV_X0, cy = -1000 * j - RV_Y0;
    let best = 0, bd = Infinity;
    for (let s = 0; s < xy.length; s++) { const d = (cx - xy[s][0]) ** 2 + (cy - xy[s][1]) ** 2; if (d < bd) { bd = d; best = s; } }
    const ox = cx - 375 - xy[best][0], oy = cy + 375 - xy[best][1];
    for (let dy = 0; dy < F; dy++) for (let dx = 0; dx < F; dx++) {
      const x = ox + HD250_CELL_M * dx, y = oy - HD250_CELL_M * dy, f = Math.sqrt(x * x + y * y) * HD250_BEAM_RAD;
      if (f > HD250_CELL_M) out[(j * F + dy) * HD250_COLS + i * F + dx] = f;
    }
  }
  return out;
}

/**
 * The structure rates smoothed to what the beam resolves: kernel width = max(250 m, distance to the nearest site · 1°).
 * Cells without data do not count (normalised convolution) and stay NaN. `sites` = positions of the radars of the composite;
 * `need` = 1-km blocks whose cells are read (the others stay NaN).
 */
export function smoothStructure(rate: Float32Array, sites: readonly { lon: number; lat: number }[], need: Uint8Array): Float32Array {
  const fwhm = beamWidths(sites, need), span = rowSpans(need), out = new Float32Array(rate.length).fill(NaN);
  let w = HD250_COLS, h = HD250_ROWS, cell = HD250_CELL_M;
  let num = new Float32Array(rate.length), den = new Float32Array(rate.length), tmp = new Float32Array(rate.length);
  for (let k = 0; k < rate.length; k++) { const v = rate[k]; if (v === v) { num[k] = v; den[k] = 1; } }
  let prev: Float32Array | null = null, prevHalf = false, done = 0;   // `done` = variance (m²) already applied
  for (let lv = 0; lv < SMOOTH_FWHM_M.length; lv++) {
    if (lv === SMOOTH_FULL_LEVELS) {   // on to the 500-m grid: sum of 2 × 2 (numerator and weight alike)
      const W = w >> 1, H = h >> 1, n2 = new Float32Array(W * H), d2 = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const a = 2 * y * w + 2 * x, b = a + w;
        n2[y * W + x] = num[a] + num[a + 1] + num[b] + num[b + 1];
        d2[y * W + x] = den[a] + den[a + 1] + den[b] + den[b + 1];
      }
      num = n2; den = d2; tmp = new Float32Array(W * H); w = W; h = H; cell *= 2;
      done += (HD250_CELL_M / 2) ** 2;
    }
    const variance = sigmaM(SMOOTH_FWHM_M[lv]) ** 2, sigma = Math.sqrt(variance - done) / cell;
    done = variance;
    gauss(num, tmp, w, h, sigma, span); gauss(den, tmp, w, h, sigma, span);
    const cur = new Float32Array(w * h), half = lv >= SMOOTH_FULL_LEVELS;
    for (let k = 0; k < cur.length; k++) cur[k] = den[k] > 0 ? num[k] / den[k] : 0;
    const lo = lv ? SMOOTH_FWHM_M[lv - 1] : 0, hi = SMOOTH_FWHM_M[lv], last = lv === SMOOTH_FWHM_M.length - 1;
    for (let l = 0; l < HD250_ROWS; l++) for (let i = 0; i < RV_W; i++) {
      if (!need[(l >> 2) * RV_W + i]) continue;
      for (let c = 4 * i; c < 4 * i + 4; c++) {
        const k = l * HD250_COLS + c, f = fwhm[k];
        if (f <= lo || (f > hi && !last) || rate[k] !== rate[k]) continue;
        const v = half ? sampleHalf(cur, c, l) : cur[k];
        if (!prev || f >= hi) { out[k] = v; continue; }
        const q = (f * f - lo * lo) / (hi * hi - lo * lo);
        out[k] = (prevHalf ? sampleHalf(prev, c, l) : prev[k]) * (1 - q) + v * q;
      }
    }
    prev = cur; prevHalf = half;
  }
  return out;
}
/** Bilinear value of a 500-m field at the centre of the 250-m cell (c, l): weights ¾ and ¼ per axis. */
function sampleHalf(a: Float32Array, c: number, l: number): number {
  const W = HD250_COLS >> 1, H = HD250_ROWS >> 1, x = c >> 1, y = l >> 1;
  const x2 = c & 1 ? Math.min(W - 1, x + 1) : Math.max(0, x - 1), y2 = l & 1 ? Math.min(H - 1, y + 1) : Math.max(0, y - 1);
  return 0.5625 * a[y * W + x] + 0.1875 * (a[y * W + x2] + a[y2 * W + x]) + 0.0625 * a[y2 * W + x2];
}

/** Bilinear weights of the four block centres around each of the 4 × 4 cells between them (order NW, NE, SW, SE). */
const SOFT_W = Array.from({ length: 16 }, (_, c) => {
  const fx = ((c & 3) + 0.5) / HD250_FACTOR, fy = ((c >> 2) + 0.5) / HD250_FACTOR;
  return [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
});
/**
 * Visits every 250-m cell that has a wet block among its four nearest block centres: `cell(k, blocks, weights)`, the weights
 * of dry blocks set to 0 (not normalised). Blocks outside the grid repeat the edge.
 */
function softCells(wet: Uint8Array, cell: (k: number, b: readonly number[], w: readonly number[]) => void): void {
  const b = [0, 0, 0, 0], w = [0, 0, 0, 0];
  for (let j = -1; j < RV_H; j++) for (let i = -1; i < RV_W; i++) {
    const i0 = i < 0 ? 0 : i, i1 = i + 1 < RV_W ? i + 1 : i, j0 = j < 0 ? 0 : j, j1 = j + 1 < RV_H ? j + 1 : j;
    b[0] = j0 * RV_W + i0; b[1] = j0 * RV_W + i1; b[2] = j1 * RV_W + i0; b[3] = j1 * RV_W + i1;
    if (!(wet[b[0]] | wet[b[1]] | wet[b[2]] | wet[b[3]])) continue;
    for (let c = 0; c < 16; c++) {
      const x = 4 * i + 2 + (c & 3), y = 4 * j + 2 + (c >> 2);
      if (x < 0 || y < 0 || x >= HD250_COLS || y >= HD250_ROWS) continue;
      const s = SOFT_W[c];
      for (let q = 0; q < 4; q++) w[q] = wet[b[q]] ? s[q] : 0;
      cell(y * HD250_COLS + x, b, w);
    }
  }
}
/** Mean over the 16 cells of every wet block; NaN cells do not count (NaN = no cell with data). */
function blockMeans(a: Float32Array, wet: Uint8Array): Float32Array {
  const out = new Float32Array(RV_W * RV_H).fill(NaN);
  for (let j = 0; j < RV_H; j++) for (let i = 0; i < RV_W; i++) {
    if (!wet[j * RV_W + i]) continue;
    let s = 0, n = 0;
    for (let c = 0; c < 16; c++) { const v = a[(4 * j + (c >> 2)) * HD250_COLS + 4 * i + (c & 3)]; if (v === v) { s += v; n++; } }
    if (n) out[j * RV_W + i] = s / n;
  }
  return out;
}

/**
 * `anchorToRv` without steps at the block borders: the RV value and the mean of the smoothed structure are read bilinearly
 * between the centres of the wet blocks, rate = RV · (S + 0,05) / (mean S + 0,05) with the factor within ¼ … 4, then pulled
 * twice towards the RV block means (also bilinearly). The rain edge comes from the RV mask alone: a cell is wet where the
 * bilinear share of wet blocks is ≥ ½ (round corners), and never below the display threshold inside it.
 */
export function anchorToRvSoft(rv: Float32Array, comp: Pick<Hd250Composite, 'rate'>, sites: readonly { lon: number; lat: number }[], opts: { minRate?: number } = {}): Hd250Field {
  if (rv.length !== RV_W * RV_H) throw new Error(`hd250: RV-Feld mit ${rv.length} Zellen`);
  const minRate = opts.minRate ?? 0, floor = Math.max(minRate, PRECIP_LOG_MIN);
  const wet = new Uint8Array(rv.length);
  let wetN = 0, belowMin = 0, structured = 0;
  for (let k = 0; k < rv.length; k++) {
    if (!(rv[k] > 0)) continue;
    if (rv[k] < minRate - PRECIP_LOG_EPS) { belowMin++; continue; }
    wet[k] = 1; wetN++;
  }
  const need = new Uint8Array(wet.length);   // the wet blocks and their neighbours
  for (let j = 0; j < RV_H; j++) for (let i = 0; i < RV_W; i++) {
    if (!wet[j * RV_W + i]) continue;
    for (let y = Math.max(0, j - 1); y <= Math.min(RV_H - 1, j + 1); y++) need.fill(1, y * RV_W + Math.max(0, i - 1), y * RV_W + Math.min(RV_W, i + 2));
  }
  const S = smoothStructure(comp.rate, sites, need), mean = blockMeans(S, wet);
  for (let k = 0; k < mean.length; k++) if (mean[k] > 0) structured++;
  const out = new Float32Array(HD250_COLS * HD250_ROWS);
  softCells(wet, (k, b, w) => {
    const share = w[0] + w[1] + w[2] + w[3];
    if (share < 0.5) return;
    let v = 0, m = 0, mw = 0;
    for (let q = 0; q < 4; q++) if (w[q]) { v += w[q] * rv[b[q]]; const x = mean[b[q]]; if (x === x) { m += w[q] * x; mw += w[q]; } }
    const s = S[k], f = mw > 0 && s === s ? (s + SMOOTH_OFFSET_MMH) / (m / mw + SMOOTH_OFFSET_MMH) : 1;
    out[k] = Math.max(floor, (v / share) * Math.min(SMOOTH_FACTOR_MAX, Math.max(SMOOTH_FACTOR_MIN, f)));
  });
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const ratio = blockMeans(out, wet);
    for (let k = 0; k < ratio.length; k++) if (wet[k]) ratio[k] = rv[k] / ratio[k];
    softCells(wet, (k, b, w) => {
      if (!out[k]) return;
      let r = 0;
      for (let q = 0; q < 4; q++) if (w[q]) r += w[q] * ratio[b[q]];
      out[k] = Math.max(floor, (out[k] * r) / (w[0] + w[1] + w[2] + w[3]));
    });
  }
  return { rate: out, wetBlocks: wetN, structuredBlocks: structured, flatBlocks: wetN - structured, ...(minRate > 0 ? { belowMinBlocks: belowMin } : {}) };
}

// --- encoding + tiles ----------------------------------------------------------------------------------------------
export interface Hd250Tile { tx: number; ty: number; data: Uint8Array; wet: boolean }

/** Log bytes (`precipToU8Log`) of the field, split into the 4 × 4 tiles (row-major within each tile). */
export function hd250Tiles(field: Float32Array): Hd250Tile[] {
  if (field.length !== HD250_COLS * HD250_ROWS) throw new Error(`hd250: Feld mit ${field.length} Zellen`);
  const tiles: Hd250Tile[] = [];
  for (let ty = 0; ty < HD250_TILES_Y; ty++) for (let tx = 0; tx < HD250_TILES_X; tx++) {
    const data = new Uint8Array(HD250_TILE_W * HD250_TILE_H);
    let wet = false;
    for (let y = 0; y < HD250_TILE_H; y++) {
      const src = (ty * HD250_TILE_H + y) * HD250_COLS + tx * HD250_TILE_W, dst = y * HD250_TILE_W;
      for (let x = 0; x < HD250_TILE_W; x++) { const u = precipToU8Log(field[src + x]); data[dst + x] = u; if (u) wet = true; }
    }
    tiles.push({ tx, ty, data, wet });
  }
  return tiles;
}

// --- 500-m overview (zoomed out) -----------------------------------------------------------------------------------
/** 2 × 2 cells of 250 m = one overview cell; 2200 × 2400 cells in 2 × 2 tiles of the same size as the 250-m tiles. */
export const HD500_CELL_M = 500;
export const HD500_COLS = HD250_COLS / 2;
export const HD500_ROWS = HD250_ROWS / 2;
export const HD500_TILES_X = 2;
export const HD500_TILES_Y = 2;
/** A cell is wet when at least this many of its four parts are. */
const HD500_MIN_WET = 2;
export function hd500TileFile(tx: number, ty: number): string { return `o${ty}${tx}.png`; }

/** Overview tiles of the 250-m field: mean of the wet parts in mm/h (not of the bytes), as log bytes. */
export function hd500Tiles(field: Float32Array): Hd250Tile[] {
  if (field.length !== HD250_COLS * HD250_ROWS) throw new Error(`hd250: Feld mit ${field.length} Zellen`);
  const tiles: Hd250Tile[] = [], min = PRECIP_LOG_MIN - PRECIP_LOG_EPS;
  for (let ty = 0; ty < HD500_TILES_Y; ty++) for (let tx = 0; tx < HD500_TILES_X; tx++) {
    const data = new Uint8Array(HD250_TILE_W * HD250_TILE_H);
    let wet = false;
    for (let y = 0; y < HD250_TILE_H; y++) for (let x = 0; x < HD250_TILE_W; x++) {
      const a = 2 * (ty * HD250_TILE_H + y) * HD250_COLS + 2 * (tx * HD250_TILE_W + x), b = a + HD250_COLS;
      let s = 0, n = 0;
      if (field[a] >= min) { s += field[a]; n++; }
      if (field[a + 1] >= min) { s += field[a + 1]; n++; }
      if (field[b] >= min) { s += field[b]; n++; }
      if (field[b + 1] >= min) { s += field[b + 1]; n++; }
      if (n < HD500_MIN_WET) continue;
      data[y * HD250_TILE_W + x] = precipToU8Log(s / n);
      wet = true;
    }
    tiles.push({ tx, ty, data, wet });
  }
  return tiles;
}

/** The 1-km cell (i, j) of a 250-m target cell (k, l). */
export function hd250Parent(k: number, l: number): [number, number] { return [Math.floor(k / HD250_FACTOR), Math.floor(l / HD250_FACTOR)]; }

// --- contract ------------------------------------------------------------------------------------------------------
export const HD250_META_FILE = 'hd250.json';
export function hd250TileFile(tx: number, ty: number): string { return `h${ty}${tx}.png`; }
export function hd250Dir(rvStamp: string): string { return rvPastDir(rvStamp); }

export interface Hd250MetaTile { tx: number; ty: number; file: string; bytes: number }
/** The 500-m overview of the slot (`o<ty><tx>.png`), same log bytes; dry tiles are not listed. */
export interface Hd500Meta { cols: number; rows: number; cellM: number; tile: { nx: number; ny: number; w: number; h: number }; tiles: Hd250MetaTile[] }
export interface Hd250Meta {
  schema: 1; source: 'hd250'; stamp: string; validAtMs: number;
  cols: number; rows: number; cellM: number; factor: number;
  tile: { nx: number; ny: number; w: number; h: number };
  log: { min: number; max: number; steps: number };
  zr: { a: number; b: number };
  anchor: 'rv';
  /** sites whose image went into the composite / sites of the table that were missing for this slot */
  sites: string[]; missing: string[];
  /** 1-km blocks: wet in RV, with 250-m structure, flat */
  blocks: { wet: number; structured: number; flat: number; belowMin?: number; clutter?: number };
  tiles: Hd250MetaTile[];
  /** Phase RG: the tiles were anchored on the NATIVE RV rates with this display threshold (mm/h); blocks under it are dry
   *  (`blocks.belowMin`). Absent = anchored on RADOLAN units (slots before RG). */
  displayMin?: number;
  /** Phase HDR: the structure source of the slot. Absent = slots before HDR (always the site images). */
  src?: Hd250Source;
  /** 1 = smoothed to the beam width and softly anchored (`anchorToRvSoft`). Absent = steps at the 1-km blocks. */
  smooth?: 1;
  /** Absent = slot without overview. */
  overview?: Hd500Meta;
}
/* Phase SE (`audit/radar-stoerecho.md` §6): `blocks.clutter` = 1-km blocks the producer's echo filter took out before the
 * anchoring (they are dry in all 16 cells and not counted in `wet`). Absent = no filter ran for the slot. */

export function makeHd250Meta(stamp: string, validAtMs: number, sites: string[], missing: string[], field: Hd250Field, tiles: Hd250MetaTile[], extra?: { displayMin?: number; clutterBlocks?: number; src?: Hd250Source; smooth?: 1; overviewTiles?: Hd250MetaTile[] }): Hd250Meta {
  return {
    schema: 1, source: 'hd250', stamp, validAtMs,
    cols: HD250_COLS, rows: HD250_ROWS, cellM: HD250_CELL_M, factor: HD250_FACTOR,
    tile: { nx: HD250_TILES_X, ny: HD250_TILES_Y, w: HD250_TILE_W, h: HD250_TILE_H },
    log: { min: PRECIP_LOG_MIN, max: PRECIP_LOG_MAX, steps: PRECIP_LOG_STEPS },
    zr: { ...HD250_ZR }, anchor: 'rv', sites, missing,
    blocks: { wet: field.wetBlocks, structured: field.structuredBlocks, flat: field.flatBlocks, ...(field.belowMinBlocks !== undefined ? { belowMin: field.belowMinBlocks } : {}), ...(extra?.clutterBlocks !== undefined ? { clutter: extra.clutterBlocks } : {}) },
    tiles,
    ...(extra?.displayMin !== undefined ? { displayMin: extra.displayMin } : {}),
    ...(extra?.src !== undefined ? { src: extra.src } : {}),
    ...(extra?.smooth ? { smooth: 1 as const } : {}),
    ...(extra?.overviewTiles ? { overview: { cols: HD500_COLS, rows: HD500_ROWS, cellM: HD500_CELL_M, tile: { nx: HD500_TILES_X, ny: HD500_TILES_Y, w: HD250_TILE_W, h: HD250_TILE_H }, tiles: extra.overviewTiles } } : {}),
  };
}

/** Tile list of a grid of nx × ny tiles: well-formed, named by `fileOf`, unique. */
function tilesOk(tiles: unknown, nx: number, ny: number, fileOf: (tx: number, ty: number) => string): boolean {
  if (!Array.isArray(tiles) || tiles.length > nx * ny) return false;
  const seen = new Set<string>();
  for (const t of tiles as Hd250MetaTile[]) {
    if (!t || !Number.isInteger(t.tx) || !Number.isInteger(t.ty) || t.tx < 0 || t.tx >= nx || t.ty < 0 || t.ty >= ny) return false;
    if (t.file !== fileOf(t.tx, t.ty) || !Number.isFinite(t.bytes) || t.bytes <= 0 || seen.has(t.file)) return false;
    seen.add(t.file);
  }
  return true;
}
function overviewOk(o: Hd500Meta | null): boolean {
  return !!o && typeof o === 'object' && o.cols === HD500_COLS && o.rows === HD500_ROWS && o.cellM === HD500_CELL_M
    && !!o.tile && o.tile.nx === HD500_TILES_X && o.tile.ny === HD500_TILES_Y && o.tile.w === HD250_TILE_W && o.tile.h === HD250_TILE_H
    && tilesOk(o.tiles, HD500_TILES_X, HD500_TILES_Y, hd500TileFile);
}

/** Strict checker — the ONE rejection point of the client: constants must match, tiles well-formed and unique. */
export function parseHd250Meta(j: unknown): Hd250Meta | null {
  const m = j as Hd250Meta | null;
  if (!m || typeof m !== 'object' || m.schema !== 1 || m.source !== 'hd250') return null;
  if (typeof m.stamp !== 'string' || !/^\d{10}$/.test(m.stamp) || !Number.isFinite(m.validAtMs)) return null;
  if (m.cols !== HD250_COLS || m.rows !== HD250_ROWS || m.cellM !== HD250_CELL_M || m.factor !== HD250_FACTOR) return null;
  if (!m.tile || m.tile.nx !== HD250_TILES_X || m.tile.ny !== HD250_TILES_Y || m.tile.w !== HD250_TILE_W || m.tile.h !== HD250_TILE_H) return null;
  if (!m.log || m.log.min !== PRECIP_LOG_MIN || m.log.max !== PRECIP_LOG_MAX || m.log.steps !== PRECIP_LOG_STEPS) return null;
  if (!m.zr || m.zr.a !== HD250_ZR.a || m.zr.b !== HD250_ZR.b || m.anchor !== 'rv') return null;
  if (!Array.isArray(m.sites) || !Array.isArray(m.missing) || !m.sites.every((s) => typeof s === 'string')) return null;
  if (!m.blocks || !Number.isInteger(m.blocks.wet) || !Number.isInteger(m.blocks.structured) || !Number.isInteger(m.blocks.flat)) return null;
  if (m.blocks.belowMin !== undefined && !Number.isInteger(m.blocks.belowMin)) return null;
  if (m.blocks.clutter !== undefined && !(Number.isInteger(m.blocks.clutter) && m.blocks.clutter >= 0)) return null;   // Phase SE
  if (m.displayMin !== undefined && !(Number.isFinite(m.displayMin) && m.displayMin >= PRECIP_LOG_MIN)) return null;   // Phase RG
  if (m.src !== undefined && !HD250_SOURCES.includes(m.src)) return null;   // Phase HDR
  if (m.smooth !== undefined && m.smooth !== 1) return null;
  if (m.overview !== undefined && !overviewOk(m.overview)) return null;
  return tilesOk(m.tiles, HD250_TILES_X, HD250_TILES_Y, hd250TileFile) ? m : null;
}
