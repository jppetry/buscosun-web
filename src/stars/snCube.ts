/**
 * Stargazing — the steps of the chance from the point cube. The producer of the map (`scripts/stars/build-night.mjs`) and the place
 * (`snWeather.ts`) both go through here, on the same 0.1° cell and rounded to the same full percent, so map and place cannot disagree.
 */
import { dequantize, planeOffset, TIER_BY_ID, type CubeChunk, type TierId } from '../point/cubeFormat';
import type { PointIndex } from '../point/client/cubePoint';
import { snChance, snInput, snLead } from './snChance';
import type { SnStep } from './snNight';

export interface SnAxisStep { tier: TierId; it: number; ms: number }
const ORDER: TierId[] = ['t1', 't2', 't3'];
export const tierRunMs = (index: PointIndex, tier: TierId): number => Date.parse(index.latestByTier[tier]?.runAt ?? '');
/** One axis from the newest run of each tier: hourly as far as it goes, then three-hourly, then six-hourly. */
export function snAxis(index: PointIndex, fromMs: number, toMs: number): SnAxisStep[] {
  const out: SnAxisStep[] = [];
  let last = -Infinity;
  for (const tier of ORDER) {
    const run = tierRunMs(index, tier);
    if (!Number.isFinite(run)) continue;
    TIER_BY_ID[tier].leadHours.forEach((h, it) => { const ms = run + h * 3_600_000; if (ms > last) out.push({ tier, it, ms }); });
    last = Math.max(last, out.length ? out[out.length - 1].ms : last);
  }
  return out.filter((s) => s.ms >= fromMs && s.ms <= toMs);
}
type Plane = { id: string; scale: number; offset: number };
/** Values of the wanted planes at a cell (absolute numbers of the tier's grid) and step. */
export function cubeValues(chunk: CubeChunk, planes: readonly Plane[], it: number, iy: number, ix: number): Record<string, number | null> {
  const at = planeOffset(chunk, it, iy - chunk.y0, ix - chunk.x0), v: Record<string, number | null> = {};
  planes.forEach((p, i) => { const raw = chunk.planes[i]; if (raw.length) v[p.id] = dequantize(raw[at], p); });
  return v;
}
/** Chance in full percent, as 0..1. `runMs` = start of the hourly run: the lead time counts from there for every tier. */
export function snPercent(v: Record<string, number | null>, runMs: number, ms: number): number | null {
  const p = snChance(snInput(v), snLead(runMs, ms));
  return p == null ? null : Math.round(p * 100) / 100;
}
export const snStepOf = (v: Record<string, number | null>, runMs: number, s: SnAxisStep): SnStep => ({ ms: s.ms, p: snPercent(v, runMs, s.ms), about: s.tier !== 't1' });
