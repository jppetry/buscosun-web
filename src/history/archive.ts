/**
 * Weather archive — the daily values of one station, indexed by date, with everything the pages ask for (pure, no I/O).
 *
 * Coverage rule: a year counts only when 95 % of its days carry the value (a season or a month 85 %). Sums are scaled to the full
 * length, so a few missing days do not read as a dry year. Before, a month added up whatever was there: 60 h of sunshine for a
 * whole year of which two months were measured (audit/wetterarchiv-neu.md §2).
 */
import {
  kenntagDef, mean, percentile, variableMeta, NORMAL_PERIODS,
  type DailyRecord, type KenntagKey, type ModelFilledField, type VariableKey,
} from './historyModel';

export interface YearValue { year: number; value: number }
/** Years a value is compared with. `norm`: one of the usual 30-year periods, else years of this station. */
export interface RefYears { start: number; end: number; norm: boolean }
export interface SeriesSpec { variable: VariableKey; kenntag?: KenntagKey | null; threshold?: number | null; months?: readonly number[] }
export interface DayMark { rec: DailyRecord; value: number }

const MS_DAY = 86_400_000;
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
export const dimOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const YEAR_COVER = 0.95, PART_COVER = 0.85;
/** From how many years on a period may serve as "the usual". */
const MIN_REF_YEARS = 15;

export type Archive = ReturnType<typeof makeArchive>;

export function makeArchive(raw: readonly DailyRecord[]) {
  // Wind: gusts and daily means must not share a series. Gusts if there are ten years of them, else the means.
  const windIsMean = new Set(raw.filter((d) => d.windMaxKmh != null && !d.windIsMean).map((d) => d.year)).size < 10;
  // Many long series report highs and lows for all years but the daily mean only for some. Then the mean is (high + low) / 2 for
  // ALL years of the station — mixed, the change of method would look like a change of climate.
  let onlyMean = 0, onlyEnds = 0;
  for (const d of raw) { const e = d.tMaxC != null && d.tMinC != null; if (e && d.tMeanC == null) onlyEnds++; else if (!e && d.tMeanC != null) onlyMean++; }
  const meanFromEnds = onlyEnds - onlyMean > 3650;
  const days: DailyRecord[] = raw.map((d) => ({
    ...d,
    ...(meanFromEnds ? { tMeanC: d.tMaxC != null && d.tMinC != null ? (d.tMaxC + d.tMinC) / 2 : null } : {}),
    ...(!!d.windIsMean !== windIsMean ? { windMaxKmh: null } : {}),
  }));
  const t0 = Date.UTC(days[0].year, 0, 1);
  const idx = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m - 1, d) - t0) / MS_DAY);
  const slots: (DailyRecord | undefined)[] = [];
  for (const d of days) slots[idx(d.year, d.month, d.day)] = d;
  const day = (y: number, m: number, d: number): DailyRecord | null => slots[idx(y, m, d)] ?? null;
  const withTemp = days.filter((d) => d.tMaxC != null);
  const first = withTemp[0] ?? days[0], last = withTemp[withTemp.length - 1] ?? days[days.length - 1];
  const y0 = first.year, y1 = last.year;

  const read = (d: DailyRecord | null, v: VariableKey): number | null => {
    const x = d?.[variableMeta(v).field];
    return isNum(x) ? x : null;
  };

  function monthValues(y: number, m: number, v: VariableKey): number[] {
    const out: number[] = [];
    for (let d = 1, n = dimOf(y, m); d <= n; d++) { const x = read(day(y, m, d), v); if (x != null) out.push(x); }
    return out;
  }

  const memo = new Map<string, YearValue[]>();
  /** One value per year: mean, sum or number of days; years with too many gaps are left out. */
  function series({ variable, kenntag, threshold, months }: SeriesSpec): YearValue[] {
    const part = months && months.length > 0 && months.length < 12 ? months : null;
    const key = `${kenntag ?? variable}|${threshold ?? ''}|${part?.join() ?? ''}`;
    const hit = memo.get(key);
    if (hit) return hit;
    const def = kenntag ? kenntagDef(kenntag) : null;
    const v: VariableKey = def ? (def.basis === 'tMaxC' ? 'tmax' : 'tmin') : variable;
    const limit = threshold ?? def?.threshold ?? 0;
    const sums = !def && variableMeta(v).agg === 'sum';
    const out: YearValue[] = [];
    for (let y = days[0].year; y <= y1; y++) {
      const vals: number[] = []; let n = 0;
      for (const m of part ?? ALL_MONTHS) { n += dimOf(y, m); vals.push(...monthValues(y, m, v)); }
      if (vals.length < n * (part ? PART_COVER : YEAR_COVER)) continue;
      const total = vals.reduce((s, x) => s + x, 0);
      out.push({ year: y, value: def ? vals.filter((x) => (def.cmp === 'ge' ? x >= limit : x < limit)).length : sums ? (total * n) / vals.length : total / vals.length });
    }
    memo.set(key, out);
    return out;
  }

  const temp = series({ variable: 'tmean' });
  const inYears = (s: readonly YearValue[], r: { start: number; end: number }) => s.filter((x) => x.year >= r.start && x.year <= r.end);
  const covered = (p: { start: number; end: number }) => inYears(temp, p).length >= MIN_REF_YEARS;

  /** "Earlier" for the question what has changed: 1961–1990, else the first 15 years of a series of at least 25, else nothing. */
  const early: RefYears | null = covered(NORMAL_PERIODS[0]) ? { start: NORMAL_PERIODS[0].start, end: NORMAL_PERIODS[0].end, norm: true }
    : temp.length >= 25 ? { start: temp[0].year, end: temp[14].year, norm: false } : null;

  /** "Usual": the chosen period if the station covers it, else `early`, else all years. */
  function refOf(id: string): RefYears {
    const p = NORMAL_PERIODS.find((x) => x.id === id);
    if (p && covered(p)) return { start: p.start, end: p.end, norm: true };
    return early ?? { start: temp[0]?.year ?? y0, end: temp[temp.length - 1]?.year ?? y1, norm: false };
  }
  const avgOf = (s: readonly YearValue[], r: { start: number; end: number }) => mean(inYears(s, r).map((x) => x.value));
  const recentOf = (s: readonly YearValue[]) => mean(s.slice(-10).map((x) => x.value));

  /** Days with this date in all years. */
  function sameDate(m: number, d: number): DailyRecord[] {
    const out: DailyRecord[] = [];
    for (let y = y0; y <= y1; y++) { if (d > dimOf(y, m)) continue; const r = day(y, m, d); if (r?.tMaxC != null) out.push(r); }
    return out;
  }
  /** Spread of the highs seven days around a date, all years. */
  function usual(m: number, d: number) {
    const w: number[] = [];
    for (let y = y0; y <= y1; y++) for (let k = -7; k <= 7; k++) { const x = slots[idx(y, m, Math.min(d, dimOf(y, m))) + k]?.tMaxC; if (isNum(x)) w.push(x); }
    return { lo: Math.min(...w), p10: percentile(w, 0.1)!, p50: percentile(w, 0.5)!, p90: percentile(w, 0.9)!, hi: Math.max(...w) };
  }

  function monthOf(y: number, m: number) {
    const n = dimOf(y, m), ds = Array.from({ length: n }, (_, i) => day(y, m, i + 1));
    const enough = (a: number[]) => a.length >= n * PART_COVER;
    const avg = (v: VariableKey) => { const a = monthValues(y, m, v); return enough(a) ? mean(a) : null; };
    const total = (v: VariableKey) => { const a = monthValues(y, m, v); return enough(a) ? (a.reduce((s, x) => s + x, 0) * n) / a.length : null; };
    return { year: y, month: m, days: ds, mean: avg('tmean'), high: avg('tmax'), rain: total('precip'), sun: total('sunshine'), wet: ds.filter((d) => (d?.precipMm ?? 0) >= 1).length };
  }
  const normMemo = new Map<string, { mean: number | null; rain: number | null; sun: number | null }>();
  function monthNorm(m: number, r: RefYears) {
    const key = `${m}|${r.start}|${r.end}`;
    let hit = normMemo.get(key);
    if (!hit) {
      const all = Array.from({ length: r.end - r.start + 1 }, (_, i) => monthOf(r.start + i, m));
      const g = (k: 'mean' | 'rain' | 'sun') => mean(all.map((x) => x[k]).filter(isNum));
      hit = { mean: g('mean'), rain: g('rain'), sun: g('sun') };
      normMemo.set(key, hit);
    }
    return hit;
  }

  /** Records since the series began; values a provider filled in from a model do not count. */
  function extreme(field: 'tMaxC' | 'tMinC' | 'precipMm', sign: 1 | -1): DayMark | null {
    let best: DayMark | null = null;
    for (const rec of days) {
      const v = rec[field];
      if (!isNum(v) || rec.modelFilled?.includes(field as ModelFilledField)) continue;
      if (!best || sign * (v - best.value) > 0) best = { rec, value: v };
    }
    return best;
  }
  let sunniest: ReturnType<typeof monthOf> | null = null;
  for (let y = y0; y <= y1; y++) for (let m = 4; m <= 9; m++) { const x = monthOf(y, m); if (x.sun != null && (!sunniest || x.sun > sunniest.sun!)) sunniest = x; }
  const records = { hot: extreme('tMaxC', 1), cold: extreme('tMinC', -1), wet: extreme('precipMm', 1), sunniest };

  return { days, y0, y1, first, last, day, read, windIsMean, meanFromEnds, series, temp, early, refOf, covered, avgOf, recentOf, sameDate, usual, monthOf, monthNorm, records };
}

/** Straight line through the yearly values. */
export function trendOf(s: readonly YearValue[]): ((year: number) => number) | null {
  if (s.length < 10) return null;
  const mx = mean(s.map((r) => r.year))!, my = mean(s.map((r) => r.value))!;
  let a = 0, b = 0;
  for (const r of s) { a += (r.year - mx) * (r.value - my); b += (r.year - mx) ** 2; }
  return (y) => my + (a / b) * (y - mx);
}
