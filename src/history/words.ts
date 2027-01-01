/** Weather archive — numbers, dates and verdicts in plain German (pure). */
import type { DailyRecord } from './historyModel';

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const fmt = (v: number | null | undefined, n = 1): string => (v == null ? '–'
  : (Math.round(v * 10 ** n) === 0 ? 0 : v).toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n }).replace('-', '−'));
export const longDate = (y: number, m: number, d: number) => `${d}. ${MONTHS[m - 1]} ${y}`;
export const dateOf = (r: DailyRecord) => longDate(r.year, r.month, r.day);
export const weekday = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('de-DE', { weekday: 'long', timeZone: 'UTC' });
export const years = (r: { start: number; end: number }) => `${r.start} bis ${r.end}`;
/** Geocoder names read "Ort, Kreis, Land …"; the page shows the place only. */
export const shortPlace = (name: string) => name.split(',')[0].trim();

export const diffWord = (d: number) => (Math.abs(d) < 0.5 ? 'etwa wie üblich' : `${fmt(Math.abs(d))}\u00a0°C ${d > 0 ? 'wärmer' : 'kühler'} als üblich`);
/** Keeps a number on one line with its unit. */
export const glue = (t: string) => t.replace(/(\d) (?=°C|%|mm|h\b|km|Tage|Jahre)/g, '$1\u00a0').replace(/\b(ab|unter) (?=−?[\d,]+°)/g, '$1\u00a0');
export const rainWord = (mm: number) => (mm < 1 ? 'trocken' : mm < 10 ? 'etwas Regen' : mm < 25 ? 'viel Regen' : 'sehr viel Regen');
export const gustWord = (k: number) => (k < 30 ? 'schwach' : k < 50 ? 'frisch' : k < 62 ? 'kräftig' : 'stürmisch');

/** How a day's high compares with the same date in all years (`rank` 1 = warmest). */
export function dayVerdict(high: number, u: { p10: number; p50: number; p90: number }, rank: number, n: number, date: string, since: number): string {
  if (n >= 20 && rank === 1) return `Der wärmste ${date} seit ${since}`;
  if (n >= 20 && rank === n) return `Der kälteste ${date} seit ${since}`;
  if (high > u.p90) return 'Viel wärmer als üblich';
  if (high < u.p10) return 'Viel kühler als üblich';
  if (high > u.p50 + 2.5) return 'Etwas wärmer als sonst';
  if (high < u.p50 - 2.5) return 'Etwas kühler als sonst';
  return 'Ein ganz normaler Tag für die Jahreszeit';
}
