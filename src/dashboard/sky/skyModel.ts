/**
 * What the sky dashboard says (audit/dashboard.md §14) — pure, from the hourly values the dashboard model already carries
 * (buscosun Fusion, `DayVM.detail`). No new numbers: selection, grouping and wording only. Checked by `verify:sky`.
 */
import { localParts, num } from '../format';
import { DRY_MMH, HEAVY_MMH } from '../model/rules';
import type { DayHour, DayVM, IconVM } from '../model/types';
import type { SunDay } from './skyAstro';

export const H = 3_600_000;
const NB = '\u00a0';
const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

/** Midnight (Europe/Berlin) of the day of `ms`. */
export function midnight(ms: number): number {
  const p = localParts(ms), t = Math.floor(ms / 60_000) * 60_000 - (p.h * 60 + p.mi) * 60_000, q = localParts(t);
  return q.dayKey !== p.dayKey ? t + H : q.h > 0 ? t - q.h * H : t; // clock change within the day
}
export const nextMidnight = (from: number): number => midnight(from + 26 * H);

type NumKey = Exclude<keyof DayHour, 't'>;
const KEYS: readonly NumKey[] = ['t10', 't50', 't90', 'td', 'rh', 'w10', 'w50', 'w90', 'gust', 'pr', 'prP90', 'pWet', 'pSnow', 'clct', 'clcl', 'clcm', 'clch', 'ps', 'snowline'];
/** One gapless hourly line from the current hour on; gaps up to 6 h are bridged linearly, a longer one ends the line. */
export function skyHours(days: ReadonlyArray<Pick<DayVM, 'detail'>>, nowMs: number): DayHour[] {
  const all = days.flatMap((d) => d.detail?.hours ?? []).filter((h) => h.t50 != null && h.t + H > nowMs).sort((a, b) => a.t - b.t), out: DayHour[] = [];
  for (const h of all) {
    const l = out[out.length - 1];
    if (l && h.t <= l.t) continue;
    const n = l ? Math.round((h.t - l.t) / H) : 1;
    if (n > 6) break;
    for (let k = 1; k < n && l; k++) {
      const x: DayHour = { ...l, t: l.t + k * H };
      for (const q of KEYS) { const a = l[q], b = h[q]; x[q] = a == null || b == null ? null : a + ((b - a) * k) / n; }
      out.push(x);
    }
    out.push(h);
  }
  return out;
}

/** Share of snow in the precipitation: the forecast's own value, otherwise by temperature (set: 0 °C / 2 °C). */
export const snowShare = (h: DayHour): number => h.pSnow ?? ((h.t50 ?? 9) < 0 ? 1 : (h.t50 ?? 9) < 2 ? 0.5 : 0);
export const SNOW_MIN = 0.65, SLEET_MIN = 0.3;
export const cover = (h: DayHour, k: 'clcl' | 'clcm' | 'clch'): number => h[k] ?? h.clct ?? 0;

export const deg = (v: number | null | undefined): string => (v == null ? '–' : `${num(v)}°`);
export const kmh = (ms: number | null | undefined): number | null => (ms == null ? null : Math.round(ms * 3.6));
export const near50 = (m: number): string => `${num(Math.round(m / 50) * 50)}${NB}m`;
export const windFrom = (d: number): string => ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'][Math.round(d / 45) % 8];

/** What falls in this hour, for the label beside the amount. */
export const wetWord = (h: DayHour): string => { const s = snowShare(h); return s > SNOW_MIN ? 'Schnee' : s > SLEET_MIN ? 'Schneeregen' : 'Regen'; };

export function skyWord(h: DayHour, night: boolean): string {
  const r = h.pr ?? 0, s = snowShare(h), c = h.clct;
  if (r >= DRY_MMH) return `${r >= HEAVY_MMH ? 'Starker ' : r < 0.4 ? 'Leichter ' : ''}${s > SNOW_MIN ? 'Schneefall' : s > SLEET_MIN ? 'Schneeregen' : 'Regen'}`;
  if (c == null) return '';
  return c > 88 ? 'Bedeckt' : c > 60 ? 'Meist bewölkt' : c > 25 ? 'Wolkig' : night ? 'Klar' : 'Sonnig';
}

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

export interface SkyDay {
  i: number; from: number; to: number; name: string; date: string;
  /** Index range into the hourly line, end excluded. */
  a: number; b: number;
  min: number; max: number; lo: number; hi: number; mm: number;
  icon: IconVM | { kind: 'snow' } | null;
  conf: string; text: string;
}
/** Days with fewer hours are left out — except today. */
const MIN_HOURS = 12;
export function skyDays(hs: readonly DayHour[], vm: ReadonlyArray<Pick<DayVM, 'key' | 'icon' | 'text' | 'conf'>>): SkyDay[] {
  const out: SkyDay[] = [];
  let a = 0;
  while (a < hs.length) {
    const from = midnight(hs[a].t), to = nextMidnight(from), i = out.length;
    let b = a;
    while (b < hs.length && hs[b].t < to) b++;
    if (i && b - a < MIN_HOURS) break;
    const p = localParts(hs[a].t), v = vm.find((d) => d.key === p.dayKey), day = hs.slice(a, b), t = day.map((h) => h.t50 as number);
    const mm = day.reduce((s, h) => s + (h.pr ?? 0), 0), snow = day.reduce((s, h) => s + (h.pr ?? 0) * snowShare(h), 0);
    out.push({
      i, from, to, a, b, name: i === 0 ? 'Heute' : i === 1 ? 'Morgen' : WD[new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay()], date: `${p.d}.${p.mo}.`,
      min: Math.min(...t), max: Math.max(...t), lo: Math.min(...day.map((h) => h.t10 ?? (h.t50 as number))), hi: Math.max(...day.map((h) => h.t90 ?? (h.t50 as number))),
      mm, icon: mm >= 1.5 ? (snow / mm > 0.55 ? { kind: 'snow' } : { kind: 'rain', drops: 2 }) : v?.icon ?? null, conf: v?.conf.text.t ?? '', text: v?.text.t ?? '',
    });
    a = b;
  }
  return out;
}
/** From this day on the forecast is only a direction: the first day named „sehr unsicher", at the latest the seventh. */
export function trendFrom(days: readonly SkyDay[]): number {
  const i = days.findIndex((d) => d.i > 2 && d.conf.startsWith('sehr'));
  return i < 0 ? 6 : Math.min(6, i);
}

/** Spans [from, to) of indexes where `f` holds; a single hour in between does not split them. */
export function spans(a: number, b: number, f: (i: number) => boolean): Array<[number, number]> {
  const o: Array<[number, number]> = [];
  for (let i = a; i < b; i++) if (f(i)) { const l = o[o.length - 1]; if (l && i - l[1] <= 1) l[1] = i + 1; else o.push([i, i + 1]); }
  return o;
}

export interface DayLine { text: string; trust: string }
export function dayLine(hs: readonly DayHour[], d: SkyDay, trend: number): DayLine {
  if (d.i >= trend) {
    return { text: `Eher ${d.text.split(',')[0] || 'wechselhaft'}, ${deg(d.min)} bis ${deg(d.max)}.`, trust: 'So weit im Voraus zeigt die Vorhersage nur eine Richtung. Regenzeiten sind noch nicht verlässlich.' };
  }
  // Late in the evening the day is over: speak about the night until 8 instead.
  const night = d.i === 0 && d.b - d.a <= 3, b = night ? Math.min(hs.length, d.b + 8) : d.b, day = hs.slice(d.a, b), wet = day.filter((h) => (h.pr ?? 0) >= DRY_MMH);
  const sum = wet.reduce((s, h) => s + (h.pr ?? 0), 0), sn = sum ? wet.reduce((s, h) => s + (h.pr ?? 0) * snowShare(h), 0) / sum : 0;
  const what = sn > SNOW_MIN ? 'Schnee' : sn > SLEET_MIN ? 'Regen und Schnee' : 'Regen', R = spans(d.a, b, (i) => (hs[i].pr ?? 0) >= DRY_MMH);
  const at = (i: number, end = false) => { const h = i < hs.length ? localParts(hs[i].t).h : 0; return end && h === 0 ? 24 : h; };
  const first = d.i === 0 && R[0]?.[0] === d.a;
  let s: string;
  if (!R.length) s = 'Es bleibt trocken';
  else if (R.length > 2 || wet.length > 15) s = `Immer wieder ${what}`;
  else if (first && R.length === 1) s = R[0][1] >= b ? `${what}, vorerst ohne Pause` : `${what} bis ${at(R[0][1], true)} Uhr, danach trocken`;
  else s = `${what} ${R.map((r, k) => (first && !k ? `bis ${at(r[1], true)}` : `von ${at(r[0])} bis ${at(r[1], true)} Uhr`)).join(' und ')}`;
  const t = day.map((h) => h.t50 as number), mn = Math.min(...t), mx = Math.max(...t), lo = deg(mn), hi = deg(mx);
  const temp = night ? `In der Nacht bis ${lo}` : `${d.i ? 'Tagsüber' : 'Heute noch'} bis ${hi}${Math.round(mn) < 0 ? `, Frost bis ${lo}` : lo === hi ? '' : `, nicht unter ${lo}`}`;
  const trust = d.conf === 'hoch' ? 'Verlässlichkeit: hoch.' : d.conf === 'mäßig' ? 'Verlässlichkeit: mittel, Zeiten können sich noch verschieben.' : d.conf ? 'Verlässlichkeit: gering, Zeiten und Mengen können sich noch ändern.' : '';
  return { text: `${s}. ${temp}.`, trust };
}

// ---------------------------------------------------------------------------
// The day in four lanes
// ---------------------------------------------------------------------------

/** Clear enough for sun (set), and gusts from Beaufort 6 on. */
export const SUN_CLOUD_MAX = 65, GUST_KMH = 39;
export type LaneId = 'rain' | 'sun' | 'frost' | 'gust';
export interface Lane { id: LaneId; name: string; bars: Array<{ from: number; to: number; snow?: boolean }>; none: string }
export function dayLanes(hs: readonly DayHour[], d: SkyDay, sun: Pick<SunDay, 'seen'>): Lane[] {
  const time = (s: Array<[number, number]>) => s.map(([x, y]) => ({ from: hs[x].t, to: hs[y - 1].t + H })), day = hs.slice(d.a, d.b);
  const has = (f: (h: DayHour) => unknown, none: string) => (day.some((h) => f(h) != null) ? none : 'keine Angabe');
  const rain: Lane['bars'] = [];
  for (let i = d.a; i < d.b; i++) {
    if ((hs[i].pr ?? 0) < DRY_MMH) continue;
    const snow = snowShare(hs[i]) > 0.5, l = rain[rain.length - 1];
    if (l && l.to === hs[i].t && l.snow === snow) l.to += H; else rain.push({ from: hs[i].t, to: hs[i].t + H, snow });
  }
  const seen: Lane['bars'] = [];
  for (const g of time(spans(d.a, d.b, (i) => (hs[i].clct ?? 100) < SUN_CLOUD_MAX))) for (const [x, y] of sun.seen) { const from = Math.max(x, g.from), to = Math.min(y, g.to); if (to - from > 10 * 60_000) seen.push({ from, to }); }
  return [
    { id: 'rain', name: !rain.some((b) => b.snow) ? 'Regen' : rain.every((b) => b.snow) ? 'Schnee' : 'Regen, Schnee', bars: rain, none: has((h) => h.pr, 'bleibt trocken') },
    { id: 'sun', name: 'Sonne', bars: seen, none: has((h) => h.clct, 'kaum Sonne') },
    { id: 'frost', name: 'Frost', bars: time(spans(d.a, d.b, (i) => (hs[i].t50 as number) < 0)), none: 'kein Frost' },
    { id: 'gust', name: 'Böen', bars: time(spans(d.a, d.b, (i) => (kmh(hs[i].gust) ?? 0) >= GUST_KMH)), none: has((h) => h.gust, 'kein starker Wind') },
  ];
}

/** How clearly the sun shows through: full up to half cover, gone from 70 % on (set). */
export const sunny = (clct: number | null): number => (clct == null ? 0 : Math.max(0, Math.min(1, (70 - clct) / 20)));

export interface Sunshine {
  /** Expected hours of sunshine, null when the forecast has no cloud cover. */
  hours: number | null; from: number | null; to: number | null;
  /** Share of each hour of the day's index range with sunshine, 0…1. */
  per: Array<number | null>;
}
/**
 * Expected sunshine of a day (or its rest): the hours of the lane „Sonne", each counted by the part of the sky that is free of
 * cloud. An estimate — the forecast carries no sunshine duration.
 */
export function sunshine(hs: readonly DayHour[], d: SkyDay, sun: Pick<SunDay, 'seen'>, fromMs = 0): Sunshine {
  const bars = (dayLanes(hs, d, sun).find((l) => l.id === 'sun')?.bars ?? []).map((b) => ({ from: Math.max(b.from, fromMs), to: b.to })).filter((b) => b.to > b.from);
  const per = hs.slice(d.a, d.b).map((h) => (h.clct == null ? null : (bars.reduce((s, b) => s + Math.max(0, Math.min(b.to, h.t + H) - Math.max(b.from, h.t)), 0) / H) * Math.max(0, 1 - h.clct / 100)));
  if (per.every((x) => x == null)) return { hours: null, from: null, to: null, per };
  return { hours: per.reduce<number>((s, x) => s + (x ?? 0), 0), from: bars[0]?.from ?? null, to: bars[bars.length - 1]?.to ?? null, per };
}
/** In half hours: „etwa 2½ Std." */
export function sunWord(s: Sunshine): string {
  if (s.hours == null) return 'keine Angabe';
  const n = Math.round(s.hours * 2) / 2;
  return s.from == null ? 'keine Sonne' : n === 0 ? 'kaum Sonne' : `etwa ${n % 1 ? `${n > 1 ? Math.floor(n) : ''}½` : n}${NB}Std.`;
}
/** „zwischen 11 und 14 Uhr", to the full hour. */
export function sunWhen(s: Sunshine): string {
  if (s.from == null || s.to == null) return '';
  const r = (ms: number) => localParts(ms + H / 2).h, a = r(s.from), b = r(s.to);
  return a === b ? `gegen ${a} Uhr` : `zwischen ${a} und ${b} Uhr`;
}

/** „oberhalb 1500 m" as the official text says it — null where it names no height. */
export function warnHeight(text: string | null | undefined): number | null {
  const m = /oberhalb (?:von )?(\d{1,2}[ .\u00a0]?\d{3}|\d{3})\s?(?:m|Meter)\b/.exec(text ?? '');
  return m ? Number(m[1].replace(/\D/g, '')) : null;
}
/** DWD pollen scale 0–3 in half steps. */
export const pollenWord = (l: number | null): string => (l == null || l < 0 ? '–' : ['keine', 'keine bis gering', 'gering', 'gering bis mittel', 'mittel', 'mittel bis hoch', 'hoch'][Math.min(6, Math.round(l * 2))]);
