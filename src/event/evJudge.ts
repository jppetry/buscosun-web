/**
 * Event planner — does the weather suit a programme point? The worst value of all steps the point touches decides. Whatever is
 * missing never reads as "passt"; hours already gone are not asked for.
 */
import type { EvLimits, EvPoint } from './evPlan';
import { evLead, evMs } from './evTime';
import type { EvWx } from './evWeather';

export type EvLevel = 'passt' | 'knapp' | 'heikel' | 'offen' | 'vorbei';
export const EV_WORD: Record<EvLevel, string> = { passt: 'passt', knapp: 'knapp', heikel: 'zu heikel', offen: 'noch offen', vorbei: 'vorbei' };
export interface EvVerdict {
  level: EvLevel; tempC: number | null; rainPct: number | null; gustKmh: number | null; snow: boolean;
  /** Longest step involved, in hours. */
  stepH: number | null; missing: ('rain' | 'gust' | 'all')[];
}
/** "Knapp": less than 8 km/h or up to 10 points below the limit, for a low rain limit from half of it on; 0 % is never "knapp". */
const NEAR_KMH = 8, NEAR_PCT = 10;
export const evGustNear = (lim: EvLimits, gust: number | null): boolean => (gust ?? -Infinity) > lim.gustKmh - NEAR_KMH;
export const evRainNear = (lim: EvLimits, rain: number | null): boolean => (rain ?? -Infinity) >= Math.max(lim.rainPct / 2, lim.rainPct - NEAR_PCT);
/** From the sixth day on a day is "grob". */
const COARSE_FROM = 5;

const most = (v: readonly (number | null)[]): number | null => { const x = v.filter((n): n is number => n !== null); return x.length ? Math.max(...x) : null; };

/** The steps between two times, and whether they fill them without a gap. */
export function evSteps(wx: readonly EvWx[], fromMs: number, toMs: number): { steps: EvWx[]; whole: boolean } {
  const steps = wx.filter((s) => !s.clima && s.toMs > fromMs && s.fromMs < toMs).sort((a, b) => a.fromMs - b.fromMs);
  let t = fromMs;
  for (const s of steps) if (s.fromMs <= t) t = Math.max(t, s.toMs);
  return { steps, whole: t >= toMs };
}

export function evJudge(p: EvPoint, dateISO: string, wx: readonly EvWx[], lim: EvLimits, nowMs: number): EvVerdict {
  const end = evMs(dateISO, p.start + p.hours), { steps, whole } = evSteps(wx, Math.max(evMs(dateISO, p.start), nowMs), end);
  const v: EvVerdict = {
    level: 'passt', tempC: most(steps.map((s) => s.tempC)), rainPct: most(steps.map((s) => s.rainPct)), gustKmh: most(steps.map((s) => s.gustKmh)),
    snow: steps.some((s) => s.snow && (s.rainPct ?? 0) > 0), stepH: most(steps.map((s) => s.stepH)), missing: [],
  };
  if (end <= nowMs) return { ...v, level: 'vorbei' };
  if (p.spot === 'in') return v;
  if (!whole) v.missing.push('all');
  if (p.spot === 'out' && steps.some((s) => s.rainPct === null)) v.missing.push('rain');
  if (steps.some((s) => s.gustKmh === null)) v.missing.push('gust');
  const rain = p.spot === 'out' ? v.rainPct ?? -Infinity : -Infinity, gust = v.gustKmh ?? -Infinity;
  v.level = gust >= lim.gustKmh || rain >= lim.rainPct ? 'heikel' : v.missing.length ? 'offen'
    : evGustNear(lim, gust) || evRainNear(lim, rain) ? 'knapp' : 'passt';
  return v;
}

export interface EvDayRow { dateISO: string; level: EvLevel; sum: number; tMaxC: number | null; rainPct: number | null; gustKmh: number | null; open: boolean; coarse: boolean }
const WEIGHT: Partial<Record<EvLevel, number>> = { knapp: 1, heikel: 2 };

/** The same programme on a day: values only from the hours that are spent outside or in the tent. */
export function evDayRow(points: readonly EvPoint[], dateISO: string, wx: readonly EvWx[], lim: EvLimits, nowMs: number): EvDayRow {
  const all = points.map((p) => ({ p, v: evJudge(p, dateISO, wx, lim, nowMs) })), ahead = all.filter((x) => x.p.spot !== 'in' && x.v.level !== 'vorbei').map((x) => x.v);
  const has = (l: EvLevel) => all.some((x) => x.v.level === l);
  const level: EvLevel = has('heikel') ? 'heikel' : has('offen') ? 'offen' : has('knapp') ? 'knapp' : all.length && all.every((x) => x.v.level === 'vorbei') ? 'vorbei' : 'passt';
  return {
    dateISO, level, sum: all.reduce((s, x) => s + (WEIGHT[x.v.level] ?? 0), 0), tMaxC: most(ahead.map((v) => v.tempC)), rainPct: most(ahead.map((v) => v.rainPct)),
    gustKmh: most(ahead.map((v) => v.gustKmh)), open: has('offen'), coarse: evLead(dateISO, nowMs) >= COARSE_FROM,
  };
}
