/**
 * Candidate `fusion-17k` of buscosun Fusion — the learned snow stage in the Alps (phase F17, `audit/fusion-17.md`,
 * frozen rule `audit/fusion-17/freeze-f17.json`). Pure: no DOM, no network, no randomness.
 *
 * What it does when the option is on (`FuseCubeOptions.alpineSnow`, OFF by default — the register entry n 17 is a candidate):
 * for a point inside the Alpine mask (`insideAlpineSnowMask`), every COMPLETE window W(D) of the answer — the 24 hourly steps
 * (D−1 06 UTC, D 06 UTC], each with a fused precipitation — whose forecast snow water is a snow day (SW ≥ 0,96 mm) and whose snow
 * share SW/P is at least one half gets ONE factor k from the window's daily features (`snowStageDay`): form A decides only whether
 * the snow day is kept (k = 1) or dropped (k = 0); form B also corrects the amount of a kept window (k = exp(x·β), clamped). Every
 * hourly precipitation distribution of the window is multiplied by k (`scalePrecipDist`), so the hourly shape stays, the mean and
 * every quantile follow. Nothing else changes: other windows, hours, variables and points keep their bytes.
 *
 * The same functions compute the features in the scripts that fitted and judged the forms (`audit/fusion-17/`), so the script and
 * the engine share one code path. The coefficients and the terrain gradient come from the generated table `alpineSnowTable.ts`.
 */
import type { Dist } from './dist';
import { meanOf, quantileOf } from './dist';

// ---------------------------------------------------------------------------
// Mask (set) — freeze-f17 `mask`
// ---------------------------------------------------------------------------

/** set: the box of the mask (degrees). The truth of the fit is Swiss only; the box reaches into Austria and Germany without one. */
export const ALPINE_SNOW_BOX = Object.freeze({ lon0: 5.9, lon1: 16.3, lat0: 45.6, lat1: 48.0 });
/** set: below this elevation of the point the SLF set holds 2 of 102 sites — no truth, no correction. */
export const ALPINE_SNOW_MIN_ELEV_M = 800;
/** set: the alpine split of phases PG / NS (`audit/niederschlag-hoehe/freeze.json`), copied so the mask has one fixed definition. */
export const ALPINE_SNOW_LINES = Object.freeze({
  north: [[6.92, 46.16], [7.19, 46.30], [7.53, 46.40], [8.00, 46.54], [8.42, 46.64], [8.91, 46.81], [9.40, 46.92], [9.70, 47.05], [10.20, 47.15], [10.48, 47.17], [10.95, 47.35], [11.40, 47.40], [12.30, 47.55], [13.00, 47.43], [13.60, 47.47], [15.10, 47.62], [15.80, 47.77]] as ReadonlyArray<readonly [number, number]>,
  south: [[7.17, 45.87], [7.66, 45.98], [7.87, 45.94], [8.11, 46.25], [8.39, 46.48], [8.57, 46.56], [8.80, 46.56], [9.17, 46.50], [9.33, 46.51], [9.70, 46.40], [10.02, 46.41], [10.45, 46.53], [10.51, 46.83], [11.10, 46.90], [11.51, 47.00], [12.20, 47.08], [12.70, 47.08], [13.25, 47.05], [13.60, 47.06], [14.40, 47.05], [15.00, 47.00], [16.00, 47.20]] as ReadonlyArray<readonly [number, number]>,
});
export type AlpineClass = 'foreland' | 'north-alpine' | 'inner-alpine' | 'south-alpine';
const lineLat = (line: ReadonlyArray<readonly [number, number]>, lon: number): number => {
  if (lon <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (lon <= line[i][0]) { const [x0, y0] = line[i - 1], [x1, y1] = line[i]; return y0 + ((y1 - y0) * (lon - x0)) / (x1 - x0); }
  return line[line.length - 1][1];
};
/** The alpine class of PG/NS (`alpineOf` of `audit/neuschnee-slf/ns-lib.mjs`, identical rule). */
export function alpineClassOf(lat: number, lon: number): AlpineClass {
  const n = lineLat(ALPINE_SNOW_LINES.north, lon), s = lineLat(ALPINE_SNOW_LINES.south, lon);
  if (lon < 6.8 || lon > 16.3 || lat > n + 0.5) return 'foreland';
  if (lat > n) return 'north-alpine';
  if (lat >= s) return 'inner-alpine';
  return 'south-alpine';
}
export function insideAlpineSnowMask(lat: number, lon: number, hTrueM: number | null): boolean {
  const B = ALPINE_SNOW_BOX;
  return hTrueM != null && Number.isFinite(hTrueM) && hTrueM >= ALPINE_SNOW_MIN_ELEV_M && lon >= B.lon0 && lon <= B.lon1 && lat >= B.lat0 && lat <= B.lat1 && alpineClassOf(lat, lon) !== 'foreland';
}

// ---------------------------------------------------------------------------
// Hour record and daily features — freeze-f17 `features`
// ---------------------------------------------------------------------------

/** literature/set: the phase rule of the glacier ladder (`MELT.fsWarm`/`fsCold` of meltcore.mjs, 2 and 0 °C) — the snow water of NS. */
export const ALPINE_SNOW_FS_WARM_C = 2;
export const ALPINE_SNOW_FS_COLD_C = 0;
export const solidShareOf = (T: number): number => Math.min(1, Math.max(0, (ALPINE_SNOW_FS_WARM_C - T) / (ALPINE_SNOW_FS_WARM_C - ALPINE_SNOW_FS_COLD_C)));
/** set: a forecast snow day = depth ≥ 1 cm at 96 kg/m³ (NS). */
export const ALPINE_SNOW_WET_MM = 0.96;
/** set: the window is a snow window only when at least this share of its precipitation is snow by the phase rule. */
export const ALPINE_SNOW_MIN_SHARE = 0.5;
/** set: clamp of the factor of form B. */
export const ALPINE_SNOW_K_MIN = 0.25;
export const ALPINE_SNOW_K_MAX = 4;

/** What the stage reads of one hourly step (all from the answer itself). */
export interface SnowHour {
  ms: number;
  /** precipitation mean, p10, p90 (mm in the hour) */
  p: number; p10: number; p90: number;
  /** temperature and dew point means (°C) */
  t: number; td: number | null;
  /** 10-m wind speed mean (m/s), direction FROM (deg) */
  ws: number | null; wd: number | null;
  /** cube cell humidity at 850 hPa (%), fused humidity at 2 m (%) as the fallback */
  rh850: number | null; rh2: number | null;
  /** effective model ground of the step (m) */
  hMod: number | null;
}

/** The shape of a step the stage needs (a structural subset of `CubeStep`, so this module does not import the engine). */
export interface SnowStepLike {
  validAtMs: number;
  fused: {
    precipitation: { dist: Dist } | null; temperature: { dist: Dist } | null; dewPoint: { dist: Dist } | null; humidity: { dist: Dist } | null;
    windSpeed: { dist: Dist } | null; windDirectionDeg: number | null;
  } | null;
  cell: Record<string, number | null>;
  grid: { hModEffM: number | null } | null;
}

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** The hour record of one step, or `null` when the step carries no fused precipitation or temperature. */
export function snowStageHour(step: SnowStepLike): SnowHour | null {
  const f = step.fused;
  if (!f?.precipitation?.dist || !f.temperature?.dist) return null;
  const pd = f.precipitation.dist;
  const p = Math.max(0, meanOf(pd)), t = meanOf(f.temperature.dist);
  if (!fin(p) || !fin(t)) return null;
  const rh = step.cell?.rh850;
  return {
    ms: step.validAtMs, p, p10: Math.max(0, quantileOf(pd, 0.1)), p90: Math.max(0, quantileOf(pd, 0.9)), t,
    td: f.dewPoint?.dist ? meanOf(f.dewPoint.dist) : null,
    ws: f.windSpeed?.dist ? meanOf(f.windSpeed.dist) : null, wd: fin(f.windDirectionDeg) ? f.windDirectionDeg : null,
    rh850: fin(rh) ? rh : null, rh2: f.humidity?.dist ? meanOf(f.humidity.dist) : null,
    hMod: fin(step.grid?.hModEffM) ? step.grid!.hModEffM : null,
  };
}

export type SnowRegion = 'north' | 'inner' | 'south';
export type WindSector = 'N' | 'E' | 'S' | 'W';
export interface SnowDay {
  P: number; SW: number; share: number; lnR: number; T: number; D: number;
  /** precipitation-weighted mean wind vector TOWARD (m/s), its length and sector of the direction FROM */
  u: number; v: number; V: number; sector: WindSector;
  m: number; dz: number; gx: number; gy: number; U20: number;
  region: SnowRegion; season: number;
}

export interface SnowGrad { lon0: number; lat0: number; step: number; nLon: number; nLat: number; at(i: number, j: number): [number, number] }
/** Bilinear gradient (m/km, x east, y north) of a node table; outside the box the nearest edge node. */
export function gradAt(g: SnowGrad, lat: number, lon: number): [number, number] {
  const fx = Math.min(g.nLon - 1, Math.max(0, (lon - g.lon0) / g.step)), fy = Math.min(g.nLat - 1, Math.max(0, (lat - g.lat0) / g.step));
  const i0 = Math.min(g.nLon - 2, Math.floor(fx)), j0 = Math.min(g.nLat - 2, Math.floor(fy)), tx = fx - i0, ty = fy - j0;
  const a = g.at(i0, j0), b = g.at(i0 + 1, j0), c = g.at(i0, j0 + 1), d = g.at(i0 + 1, j0 + 1);
  return [0, 1].map((k) => (a[k] * (1 - tx) + b[k] * tx) * (1 - ty) + (c[k] * (1 - tx) + d[k] * tx) * ty) as [number, number];
}

const DAY_MS = 86_400_000;
/** Day of the season of the window ending at `endMs`: (D − 1 Nov) / 181, clamped to [0, 1] (May–Oct take the nearest end). */
export function seasonOf(endMs: number): number {
  const d = new Date(endMs - 6 * 3_600_000), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const nov1 = Date.UTC(m >= 11 ? y : y - 1, 10, 1);
  const day = Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
  return Math.min(1, Math.max(0, (day - nov1) / DAY_MS / 181));
}
const sectorOf = (dirFrom: number): WindSector => { const a = ((dirFrom % 360) + 360) % 360; return a >= 315 || a < 45 ? 'N' : a < 135 ? 'E' : a < 225 ? 'S' : 'W'; };
const regionOf = (c: AlpineClass): SnowRegion => (c === 'south-alpine' ? 'south' : c === 'inner-alpine' ? 'inner' : 'north');

/** The daily features of one complete window (24 hour records) at a point — freeze-f17 `features.fromRecords`. */
export function snowStageDay(hours: readonly SnowHour[], ctx: { lat: number; lon: number; hTrueM: number; endMs: number }, grad: SnowGrad): SnowDay {
  let P = 0, SW = 0, spread = 0, tSum = 0, dSum = 0, dN = 0, wu = 0, wv = 0, wW = 0, mu = 0, mv = 0, mN = 0, rhW = 0, rhS = 0, rhN = 0, rhP = 0, hSum = 0, hN = 0;
  for (const h of hours) {
    P += h.p; SW += h.p * solidShareOf(h.t); spread += h.p90 - h.p10; tSum += h.t;
    if (fin(h.td)) { dSum += h.t - h.td; dN++; }
    if (fin(h.ws) && fin(h.wd)) {
      const r = (h.wd * Math.PI) / 180, u = -h.ws * Math.sin(r), v = -h.ws * Math.cos(r);
      wu += h.p * u; wv += h.p * v; wW += h.p; mu += u; mv += v; mN++;
    }
    const rh = fin(h.rh850) ? h.rh850 : fin(h.rh2) ? h.rh2 : null;
    if (rh != null) { rhS += h.p * rh; rhW += h.p; rhP += rh; rhN++; }
    if (fin(h.hMod)) { hSum += h.hMod; hN++; }
  }
  const weighted = P >= 0.1;
  const u = weighted && wW > 0 ? wu / wW : mN ? mu / mN : 0, v = weighted && wW > 0 ? wv / wW : mN ? mv / mN : 0;
  const rhMean = weighted && rhW > 0 ? rhS / rhW : rhN ? rhP / rhN : 0;
  const m = Math.min(1.2, Math.max(0, rhMean / 100));
  const [gx, gy] = gradAt(grad, ctx.lat, ctx.lon);
  const V = Math.hypot(u, v);
  // direction FROM of the vector toward (u, v): atan2 of the opposite vector
  const dirFrom = (Math.atan2(-u, -v) * 180) / Math.PI;
  return {
    P, SW, share: P > 0 ? SW / P : 0, lnR: Math.log(1 + spread / Math.max(P, 0.1)), T: tSum / hours.length, D: dN ? dSum / dN : 0,
    u, v, V, sector: sectorOf(dirFrom), m, dz: hN ? (ctx.hTrueM - hSum / hN) / 1000 : 0, gx, gy,
    // gradient in m/km = 1e-3 m/m; U20 in m/s
    U20: ((u * gx + v * gy) / 1000) * m,
    region: regionOf(alpineClassOf(ctx.lat, ctx.lon)), season: seasonOf(ctx.endMs),
  };
}

export const isSnowWindow = (d: Pick<SnowDay, 'SW' | 'share'>): boolean => d.SW >= ALPINE_SNOW_WET_MM && d.share >= ALPINE_SNOW_MIN_SHARE;

// ---------------------------------------------------------------------------
// Forms A and B — freeze-f17 `forms`
// ---------------------------------------------------------------------------

/** Feature vector of form A (probit), in the frozen order. */
export const SNOW_XA = Object.freeze(['1', 'ln(1+SW)', 'ln(1+P-SW)', 'share', 'lnR', 'T', 'D', 'V', 'm', 'U20', 'dz', 'inner', 'south', 'season', 'season^2'] as const);
export const xA = (d: SnowDay): number[] => [1, Math.log1p(d.SW), Math.log1p(Math.max(0, d.P - d.SW)), d.share, d.lnR, d.T, d.D, d.V, d.m, d.U20, d.dz, d.region === 'inner' ? 1 : 0, d.region === 'south' ? 1 : 0, d.season, d.season * d.season];
/** Feature vector of form B (log-linear amount), in the frozen order. */
export const SNOW_XB = Object.freeze(['1', 'U20', 'lnR', 'dz', 'inner', 'south'] as const);
export const xB = (d: SnowDay): number[] => [1, d.U20, d.lnR, d.dz, d.region === 'inner' ? 1 : 0, d.region === 'south' ? 1 : 0];

/** Standard normal cdf (Abramowitz–Stegun 7.1.26 through erf; |error| < 1.5e-7). */
export function probit(z: number): number {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
const dot = (a: readonly number[], b: readonly number[]): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export interface SnowCoefs { a: { beta: readonly number[]; cut: number }; b: { beta: readonly number[] } }
/** The factor of a window: 1 when it is not a snow window; form 1 = A, form 2 = B. */
export function snowFactorOf(d: SnowDay, form: 1 | 2, c: SnowCoefs): number {
  if (!isSnowWindow(d)) return 1;
  if (probit(dot(c.a.beta, xA(d))) < c.a.cut) return 0;
  if (form === 1) return 1;
  return Math.min(ALPINE_SNOW_K_MAX, Math.max(ALPINE_SNOW_K_MIN, Math.exp(dot(c.b.beta, xB(d)))));
}

// ---------------------------------------------------------------------------
// Windows of an answer and the scaling of a precipitation distribution
// ---------------------------------------------------------------------------

const HOUR_MS = 3_600_000;
/** Complete windows W(D) of an hourly step list: end = D 06 UTC, 24 consecutive hours (D−1 07 … D 06) with an hour record each. */
export function completeWindowsOf<S extends { validAtMs: number }>(steps: readonly S[], recordOf: (s: S) => SnowHour | null): Array<{ endMs: number; idx: number[]; hours: SnowHour[] }> {
  const at = new Map<number, number>();
  steps.forEach((s, i) => { if (s.validAtMs % HOUR_MS === 0) at.set(s.validAtMs, i); });
  const ends = new Set<number>();
  for (const ms of at.keys()) { const h = new Date(ms).getUTCHours(); ends.add(ms + (((6 - h + 24) % 24) * HOUR_MS)); }
  const out: Array<{ endMs: number; idx: number[]; hours: SnowHour[] }> = [];
  for (const end of [...ends].sort((a, b) => a - b)) {
    const idx: number[] = [], hours: SnowHour[] = [];
    for (let ms = end - 23 * HOUR_MS; ms <= end; ms += HOUR_MS) {
      const i = at.get(ms); if (i == null) break;
      const r = recordOf(steps[i]); if (!r) break;
      idx.push(i); hours.push(r);
    }
    if (idx.length === 24) out.push({ endMs: end, idx, hours });
  }
  return out;
}

/**
 * k × X for a precipitation distribution X: exact for the hurdle (ln-amount shifts by ln k; k = 0 = dry with certainty). Any other
 * family is returned UNCHANGED and the caller counts it (`null` = not scalable) — the stage then leaves the whole window alone.
 */
export function scalePrecipDist(d: Dist, k: number): Dist | null {
  if (k === 1) return d;
  if (d.kind !== 'hurdleLogNormal') return null;
  if (k <= 0) return { kind: 'hurdleLogNormal', pDry: 1, mu: d.mu, sigma: d.sigma };
  return { kind: 'hurdleLogNormal', pDry: d.pDry, mu: d.mu + Math.log(k), sigma: d.sigma };
}
