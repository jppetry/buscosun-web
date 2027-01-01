/**
 * Event planner — the forecast as steps of their true width (1, 3 or 6 hours). The chance of rain belongs to the whole step and is
 * never spread over its hours; a value the forecast does not carry stays `null`.
 */
import type { Dist } from '../pointForecast/fusion/dist';
import type { PointForecastV2, StepV2 } from '../pointForecast/fusion/output';
import type { PointForecastHour } from '../pointForecast/types';
import { chanceBars, chanceStepsFromV2, CHANCE_TIER_STEP_H, type ChanceTier } from '../precipChance/chanceSeries';

const H = 3_600_000;

export interface EvWx {
  fromMs: number; toMs: number;
  /** Length of the forecast step this belongs to, in hours. */
  stepH: number;
  tempC: number | null;
  /** Chance of measurable rain or snow in the step, %. */
  rainPct: number | null;
  /** The cautious gust (p90), km/h. */
  gustKmh: number | null;
  snow: boolean;
  /** Climatology only, no forecast. */
  clima: boolean;
}

/** Gusts are judged as they are shown: whole km/h. */
const kmh = (ms: number | null | undefined): number | null => (ms == null ? null : Math.round(ms * 3.6));
const hoursOf = (s: StepV2): number | undefined => CHANCE_TIER_STEP_H[s.tier as ChanceTier];

export function evWxOf(v2: PointForecastV2, fromMs: number, toMs: number, exceed: (d: Dist, x: number) => number): EvWx[] {
  const native = v2.axis.steps.filter((s) => !s.interpolated && hoursOf(s) !== undefined);
  const at = new Map<string, StepV2>();
  for (const s of native) at.set(`${s.tier}${s.validAtMs}`, s);
  const wx = (a: number, b: number, s: StepV2, rainPct: number | null, clima: boolean): EvWx => ({
    fromMs: a, toMs: b, stepH: hoursOf(s) as number, tempC: s.vars.t2m?.p50 ?? null, rainPct,
    gustKmh: kmh(s.vars.gust?.p90), snow: (s.vars.pSnow?.p50 ?? 0) >= 0.5, clima,
  });
  const out: EvWx[] = [];
  for (const b of chanceBars(chanceStepsFromV2(v2), fromMs, toMs, exceed)) {
    const s = b.tier ? at.get(`${b.tier}${b.stepToMs}`) : undefined;
    if (b.p && s) { out.push(wx(b.fromMs, b.toMs, s, Math.round(b.p.any * 100), b.kind === 'clima')); continue; }
    // No chance of rain here: the step may still carry temperature and gusts. Short steps first.
    let t = b.fromMs;
    while (t < b.toMs) {
      const hit = native.filter((x) => x.validAtMs > t && x.validAtMs - (hoursOf(x) as number) * H <= t)
        .sort((x, y) => (hoursOf(x) as number) - (hoursOf(y) as number) || x.validAtMs - y.validAtMs)[0];
      if (hit) { const e = Math.min(hit.validAtMs, b.toMs); out.push(wx(t, e, hit, null, hit.tier === 'clima')); t = e; } else t += H;
    }
  }
  return out;
}

/** Fallback without `v2` (live path): temperature only, no chance of rain and no cautious gust. */
export function evWxFromHours(hours: readonly PointForecastHour[]): EvWx[] {
  return hours.map((h) => ({ fromMs: h.timestamp.getTime() - H, toMs: h.timestamp.getTime(), stepH: 1, tempC: h.temperature, rainPct: null, gustKmh: null, snow: false, clima: false }));
}
