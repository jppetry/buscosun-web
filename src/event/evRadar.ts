/** Event planner — rain on the day itself, from the radar and its extrapolation (up to two hours), apart from the forecast. */
import type { RadarNowcastSampler } from '../pointForecast/radarNowcast';
import type { EvPoint } from './evPlan';
import { evMs } from './evTime';

const MIN = 60_000, LOOK_MIN = 120, STEP_MIN = 5, WET_MMH = 0.1, LAST_PICTURE_MIN = 15;
export type EvRain =
  | { kind: 'none' }
  /** One measured picture, no look ahead. */
  | { kind: 'now'; wet: boolean }
  /** `changeMin`: minutes until it starts or stops; `null` = no change within `horizonMin`. */
  | { kind: 'ahead'; wet: boolean; changeMin: number | null; horizonMin: number };

export function evRain(s: RadarNowcastSampler | null, lat: number, lon: number, nowMs: number): EvRain {
  if (!s) return { kind: 'none' };
  const horizonMin = Math.min(LOOK_MIN, Math.floor((s.meta.validUntilMs - nowMs) / MIN / STEP_MIN) * STEP_MIN);
  const first = s.sample(lat, lon, nowMs) ?? (nowMs - s.meta.validUntilMs <= LAST_PICTURE_MIN * MIN && nowMs > s.meta.validUntilMs ? s.sample(lat, lon, s.meta.validUntilMs) : null);
  if (first === null) return { kind: 'none' };
  const wet = first >= WET_MMH;
  if (s.meta.frameCount <= 1 || horizonMin < STEP_MIN) return { kind: 'now', wet };
  for (let m = STEP_MIN; m <= horizonMin; m += STEP_MIN) {
    const v = s.sample(lat, lon, nowMs + m * MIN);
    if (v !== null && v >= WET_MMH !== wet) return { kind: 'ahead', wet, changeMin: m, horizonMin };
  }
  return { kind: 'ahead', wet, changeMin: null, horizonMin };
}

/** Would an hour later help? Only with a look ahead, and when something outside is still to begin in the rain or has it coming. */
export function evHoldOff(points: readonly EvPoint[], dateISO: string, r: EvRain, nowMs: number): boolean {
  if (r.kind !== 'ahead' || (!r.wet && r.changeMin === null)) return false;
  const from = nowMs + (r.wet ? 0 : r.changeMin ?? 0) * MIN, to = nowMs + (r.wet ? r.changeMin ?? r.horizonMin : r.horizonMin) * MIN;
  return points.some((p) => p.spot === 'out' && evMs(dateISO, p.start) > nowMs && evMs(dateISO, p.start) < to && evMs(dateISO, p.start + p.hours) > from);
}

export function evRainText(r: EvRain): string | null {
  if (r.kind === 'none') return null;
  if (r.kind === 'now') return r.wet ? 'Es regnet gerade' : 'Gerade trocken';
  const span = r.horizonMin >= LOOK_MIN ? '2 Stunden' : `${r.horizonMin} Minuten`;
  if (r.changeMin === null) return r.wet ? `Es regnet, auch die nächsten ${span}` : `Die nächsten ${span} trocken`;
  return r.wet ? `Der Regen hört in etwa ${r.changeMin} Minuten auf` : `Regen in etwa ${r.changeMin} Minuten`;
}
