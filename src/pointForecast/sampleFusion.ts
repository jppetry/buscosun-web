/**
 * sampleFusion.ts — the quantities of buscosun Fusion a route sample did not carry before (phase TN, `audit/tourenplaner-neu.md`):
 * dew point, cloud layers, pressure, chance of precipitation and of snow, the 10–90 % ranges, inversion and the upper levels.
 *
 * Pass-through only. Everything is read from the point forecast the route already fetched (`cube.v2`, `cube.cells`); nothing here
 * fuses, weighs or guesses. A quantity the forecast does not carry at that hour stays `null`.
 *
 * Height: the forecast holds for the DEM height of the cluster point. The sample gets the same shift its temperature and wind got
 * (`correctForElevation`), so a range always contains the value it belongs to:
 *   – temperature and dew point move by the same amount (the gap between them, i.e. the humidity, is the forecast's),
 *   – wind and gust ranges take the same speed-up factor,
 *   – pressure is converted with the hydrostatic equation; cloud, chances, inversion and upper levels stay as they are.
 */
import type { PointForecast, SampleFusion } from './types';
import type { PointForecastV2, StepV2, VarIdV2 } from './fusion/output';
import type { Dist } from './fusion/dist';
import type { CubeCellRow } from './cubeSource';

const MIN = 60_000;
/** Two neighbouring values further apart than this are not joined by a line (the coarsest native step is 6 h). */
const MAX_GAP_MS = 6 * 60 * MIN;
/** Alone at the edge of the axis, a value counts up to this far away. */
const EDGE_MS = 90 * MIN;

export interface SampleShift {
  /** Temperature of the sample minus temperature of the forecast (K). */
  dT: number;
  /** Wind speed-up of the sample. */
  windFactor: number;
  /** Height of the forecast minus height of the sample (m); 0 = not corrected. */
  dhM: number;
  /** Temperature at the sample (°C) for the hydrostatic conversion. */
  temperatureC: number | null;
}

type Quantile = 'p10' | 'p50' | 'p90';
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Value at `t` from a series with holes: linear between the neighbours that exist, never across a gap wider than `MAX_GAP_MS`. */
export function valueAt<T extends { validAtMs: number }>(rows: readonly T[], t: number, get: (r: T) => number | null): number | null {
  let a: T | null = null, b: T | null = null;
  for (const r of rows) {
    if (get(r) == null) continue;
    if (r.validAtMs <= t) a = r; else { b = r; break; }
  }
  if (a && a.validAtMs === t) return get(a);
  if (a && b && b.validAtMs - a.validAtMs <= MAX_GAP_MS) {
    const f = (t - a.validAtMs) / (b.validAtMs - a.validAtMs);
    return get(a)! + (get(b)! - get(a)!) * f;
  }
  if (a && t - a.validAtMs <= EDGE_MS) return get(a);
  if (b && b.validAtMs - t <= EDGE_MS) return get(b);
  return null;
}

/** The hour that contains `t`: precipitation stamped T covers (T − 1 h, T] — the rule of `interpolateForecastAt`. */
function containing(steps: readonly StepV2[], t: number): StepV2 | null {
  for (const s of steps) if (s.validAtMs >= t) return s.validAtMs - t <= MAX_GAP_MS ? s : null;
  const last = steps[steps.length - 1];
  return last && t - last.validAtMs <= 30 * MIN ? last : null;
}

/** Nearest native row within half a coarse step — layer heights are not interpolated (`GRID_NEAREST_ONLY`). */
function nearestCell(rows: readonly CubeCellRow[], t: number): CubeCellRow | null {
  let best: CubeCellRow | null = null;
  for (const r of rows) if (!best || Math.abs(r.validAtMs - t) < Math.abs(best.validAtMs - t)) best = r;
  return best && Math.abs(best.validAtMs - t) <= MAX_GAP_MS / 2 ? best : null;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const pct = (x: number | null) => (x == null ? null : clamp(x, 0, 100));

/** `null` when the forecast came over the live path (it has no distributions). */
export function sampleFusionAt(pf: PointForecast | null, etaMs: number, shift: SampleShift, exceed: ((d: Dist, x: number) => number) | null): SampleFusion | null {
  const v2 = pf?.cube?.v2 as PointForecastV2 | undefined;
  const steps = v2?.axis?.steps;
  if (!steps?.length) return null;
  const t0 = steps[0].validAtMs, tN = steps[steps.length - 1].validAtMs;
  if (etaMs < t0 - 30 * MIN || etaMs > tN + 30 * MIN) return null;
  const cells = (pf?.cube?.cells as CubeCellRow[] | undefined) ?? [];

  const q = (id: VarIdV2, k: Quantile) => valueAt(steps, etaMs, (s) => num(s.vars[id]?.[k]));
  const range = (id: VarIdV2, f: (x: number) => number): [number, number] | null => {
    const a = q(id, 'p10'), b = q(id, 'p90');
    return a == null || b == null ? null : [f(a), f(b)];
  };
  const wind = (x: number) => Math.max(0, x * shift.windFactor);
  const temp = (x: number) => x + shift.dT;

  // precipitation belongs to one hour, not to the line between two
  const wet = containing(steps, etaMs);
  const pv = wet?.vars.precip ?? null;
  const chance = pv?.dist && exceed ? exceed(pv.dist, 0) : NaN;
  const pLo = num(pv?.p10), pHi = num(pv?.p90);
  const pSnow = num(wet?.vars.pSnow?.p50) ?? valueAt(steps, etaMs, (s) => num(s.vars.pSnow?.p50));

  const ps = q('ps', 'p50');
  const tv = (shift.temperatureC ?? 5) + 273.15;
  const td = q('td2m', 'p50');

  const cell = nearestCell(cells, etaMs);
  const { zBase = null, zInv = null, dTInv = null } = cell?.v ?? {};
  const level = (k: 't925' | 't850' | 't700' | 'rh925' | 'rh850' | 'rh700') => valueAt(cells, etaMs, (r) => num(r.v[k]));

  return {
    dewPointC: td == null ? null : temp(td),
    cloudLowPct: pct(q('clcl', 'p50')),
    cloudMidPct: pct(q('clcm', 'p50')),
    cloudHighPct: pct(q('clch', 'p50')),
    pressureHpa: ps == null ? null : ps * Math.exp((9.80665 * shift.dhM) / (287.05 * tv)),
    precipChance: Number.isFinite(chance) ? clamp(chance, 0, 1) : null,
    snowChance: pSnow == null ? null : clamp(pSnow, 0, 1),
    range: {
      temperatureC: range('t2m', temp),
      dewPointC: range('td2m', temp),
      relativeHumidityPct: range('rh', (x) => clamp(x, 0, 100)),
      windSpeedMps: range('wind', wind),
      gustMps: range('gust', wind),
      precipitationMmH: pLo == null || pHi == null ? null : [Math.max(0, pLo), Math.max(0, pHi)],
      cloudCoverPct: range('clct', (x) => clamp(x, 0, 100)),
    },
    snowLineM: q('snowline', 'p50'),
    inversion: zBase != null && zInv != null && dTInv != null && zInv > zBase && dTInv > 0 ? { baseM: zBase, topM: zInv, deltaK: dTInv } : null,
    hasProfile: cell != null,
    upper: { t925C: level('t925'), t850C: level('t850'), t700C: level('t700'), rh925Pct: pct(level('rh925')), rh850Pct: pct(level('rh850')), rh700Pct: pct(level('rh700')) },
  };
}
