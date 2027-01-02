/** Event planner — what is usual on a calendar day, for dates beyond the forecast. Only a station that speaks for the place counts. */
import type { Archive } from '../history/archive';
import type { RankedStation } from '../history/meteostatSource';

const MAX_KM = 40, MAX_HEIGHT_M = 300, MIN_YEARS = 15, WET_MM = 1;

export function evStation(ranked: readonly RankedStation[], heightM: number | null): RankedStation | null {
  if (heightM === null) return null;
  return ranked.find((s) => s.distanceKm <= MAX_KM && s.elevation !== null && Math.abs(s.elevation - heightM) <= MAX_HEIGHT_M) ?? null;
}

export interface EvUsual {
  /** Highs within a week around the date: the usual span and the extremes, °C. */
  p10: number; p90: number; lo: number; hi: number;
  /** Years in which it rained at least 1 mm on this date, of the years that measured it. */
  wetYears: number; years: number;
}
export function evUsualOf(a: Archive, month: number, day: number): EvUsual | null {
  // 29 February comes too rarely to count on: the day before speaks for it.
  const rain = a.sameDate(month, month === 2 ? Math.min(28, day) : day).map((d) => d.precipMm).filter((x): x is number => x !== null);
  if (rain.length < MIN_YEARS) return null;
  const { p10, p90, lo, hi } = a.usual(month, day);
  return { p10, p90, lo, hi, wetYears: rain.filter((x) => x >= WET_MM).length, years: rain.length };
}
