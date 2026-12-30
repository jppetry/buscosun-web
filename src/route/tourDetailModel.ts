/**
 * Phase TD (`audit/tour-detail-3d.md`) — what the page „Die Tour im Detail“ says, derived from the steps of `tourLiveModel.ts`.
 * Pure: no React, no `window`, so `verify:tour-detail` runs it headless. Nothing here computes weather; a missing value stays
 * missing and is counted as such, never as calm, dry or within a limit.
 */
import type { Milestone, TourTiming } from './tourTiming';
import type { StartWindowEntry } from '../pointForecast/weatherEnrichment';
import type { TourMode } from './tourMode';
import { SUN_HORIZON_DEG, sunriseNear, sunsetNear } from './daylight';
import { sunAltitudeDeg } from '../photo/sun';
import { TOUR_WET_MMH } from './tourResultModel';
import {
  de, durText, fromWord, GUST_LIMIT, height, hm, windWord,
  type Facts, type Level, type LiveStep, type PointKind, type StartRating,
} from './tourLiveModel';
import type { LimitId } from './route3d/gonogo';

const MIN = 60_000;

/* ============================ time and place ============================ */

/** Where the tour is at which time. During a break the place stands still, so time → place is unique and place → time is the arrival. */
export interface TimeMap { t0: number; t1: number; len: number; timeAt: (f: number) => number; at: (ms: number) => number }

export function timeMap(track: { points: ReadonlyArray<{ dist: number }> }, timing: Pick<TourTiming, 'milestones' | 'trackPointEtas' | 'arrivalMs' | 'totalSec'>): TimeMap {
  const p = track.points, e = timing.trackPointEtas, len = p[p.length - 1]?.dist || 1;
  const t1 = timing.arrivalMs, t0 = t1 - timing.totalSec * 1000;
  const n: Array<[number, number]> = [[t0, 0]];
  const every = Math.max(1, Math.floor(p.length / 1200));
  for (let i = every; i < p.length - 1; i += every) if (Number.isFinite(e[i])) n.push([e[i], p[i].dist]);
  for (const m of timing.milestones) if (m.departureMs != null) n.push([m.arrivalMs, m.dist], [m.departureMs, m.dist]);
  n.push([t1, len]);
  n.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  // both columns only ever grow
  for (let i = 1; i < n.length; i++) n[i][0] = Math.min(t1, Math.max(n[i][0], n[i - 1][0]));
  const find = (k: 0 | 1, v: number) => { let lo = 0, hi = n.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (n[m][k] < v) lo = m; else hi = m; } return [n[lo], n[hi]] as const; };
  const mix = (a: number, b: number, v: number, x: number, y: number) => (b > a ? x + (y - x) * Math.max(0, Math.min(1, (v - a) / (b - a))) : x);
  return {
    t0, t1, len,
    timeAt: (f) => { const [a, b] = find(1, Math.max(0, Math.min(1, f)) * len); return mix(a[1], b[1], f * len, a[0], b[0]); },
    at: (ms) => { const [a, b] = find(0, ms); return mix(a[0], b[0], ms, a[1], b[1]) / len; },
  };
}

/** Hours to write under the time axis: whole clock times, at least `gapPx` apart. */
export function hourTicks(t0: number, t1: number, width: number, gapPx: number): number[] {
  const steps = [15, 30, 60, 120, 180, 360, 720, 1440], px = (min: number) => (min * MIN / Math.max(1, t1 - t0)) * width;
  const step = steps.find((s) => px(s) >= gapPx) ?? 1440, d = new Date(t0);
  d.setHours(0, 0, 0, 0);
  const out: number[] = [];
  for (let i = 0; i < 4000; i++) {
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, i * step).getTime();
    if (t > t1) break;
    if (t >= t0) out.push(t);
  }
  return out;
}

/* ============================ the run of the day ============================ */

export type MomentIcon = PointKind | 'los' | 'ziel' | 'pause' | 'gipfel' | 'warnung';
export interface Moment { at: number; f: number; icon: MomentIcon; level: Level | null; title: string; text: string; rank: number }

export interface MomentsInput {
  steps: readonly LiveStep[]; facts: Facts; mode: TourMode; map: TimeMap;
  milestones: readonly Milestone[];
  /** Distance (m) at which the e-bike battery is empty. */
  batteryEmptyM: number | null;
}
/** At most this many lines (`set`): breaks, start and arrival always stay. */
export const MOMENTS_MAX = 14;
/** A dry spell shorter than this does not end the rain (`set`). */
const DRY_GAP_MIN = 25;

export function momentsOf({ steps, facts, mode, map, milestones, batteryEmptyM }: MomentsInput): Moment[] {
  if (!steps.length) return [];
  const out: Moment[] = [], first = steps[0], last = steps[steps.length - 1];
  const place = (s: { dist: number; ele: number }) => `Kilometer ${de(s.dist / 1000, 1)}${Number.isFinite(s.ele) ? `, ${height(s.ele)}` : ''}`;
  const put = (s: LiveStep, icon: MomentIcon, level: Level | null, rank: number, title: string, text = place(s)) => out.push({ at: s.at, f: s.f, icon, level, title, text, rank });
  const air = (s: LiveStep) => [s.temp == null ? null : `${de(s.temp)} °C`, s.feel == null || s.temp == null || Math.abs(s.feel - s.temp) < 1.5 ? null : `gefühlt ${de(s.feel)} °C`, s.gust == null ? null : `Böen ${de(s.gust)} km/h`].filter(Boolean).join(', ');
  const wet = (s: LiveStep) => s.rain != null && s.rain >= TOUR_WET_MMH;
  const nearest = (f: number) => steps.reduce((b, s) => (Math.abs(s.f - f) < Math.abs(b.f - f) ? s : b), first);

  put(first, 'los', 0, 9, first.snow ? 'Los geht’s bei Schneefall' : wet(first) ? 'Los geht’s im Regen' : first.dark ? 'Los geht’s im Dunkeln' : 'Los geht’s', air(first) || 'keine Daten');
  put(last, 'ziel', 0, 9, 'Ankunft am Ziel', air(last) || 'keine Daten');

  for (const m of milestones) {
    if (m.kind !== 'rest' && m.kind !== 'meal' && m.kind !== 'custom') continue;
    const min = Math.round((m.durationSec ?? 0) / 60), f = m.dist / map.len, s = nearest(f);
    out.push({ at: m.arrivalMs, f, icon: 'pause', level: null, rank: 8, title: `${m.kind === 'meal' ? 'Essenspause' : 'Pause'}${min ? `, ${min} Minuten` : ''}`, text: place({ dist: m.dist, ele: s.ele }) });
  }

  // rain and snow
  const r0 = steps.findIndex((s) => wet(s) && !s.snow);
  if (r0 > 0) put(steps[r0], 'regen', 1, 6, 'Regen beginnt');
  if (facts.snowAt > 0) { const s = steps[facts.snowAt]; put(s, 'schnee', 2, 7, wet(steps[facts.snowAt - 1]) ? 'Regen geht in Schnee über' : 'Schneefall beginnt'); }
  let lastWet = -1;
  steps.forEach((s, i) => { if (wet(s)) lastWet = i; });
  if (lastWet >= 0 && lastWet < steps.length - 1 && last.at - steps[lastWet].at >= DRY_GAP_MIN * MIN && steps.slice(lastWet + 1).every((s) => s.rain != null)) put(steps[lastWet + 1], 'gut', 0, 4, 'Ab hier bleibt es trocken');

  // wind: first time over each threshold, then the strongest gust
  const [a, b] = GUST_LIMIT[mode], ia = steps.findIndex((s) => (s.gust ?? 0) >= a), ib = steps.findIndex((s) => (s.gust ?? 0) >= b);
  if (ia >= 0 && ia !== facts.gustAt && ia !== ib) put(steps[ia], 'wind', 1, 3, `Böen über ${a} km/h`);
  if (ib >= 0 && ib !== facts.gustAt) put(steps[ib], 'wind', 2, 5, `Böen über ${b} km/h`);
  if (facts.gust != null && facts.gust >= 30) { const s = steps[facts.gustAt]; put(s, 'wind', facts.gust >= b ? 2 : facts.gust >= a ? 1 : 0, 6, `Stärkste Böe, ${de(facts.gust)} km/h`, `${s.rel == null ? '' : `Von ${fromWord(s.rel)}, `}${place(s)}`); }

  // temperature
  const cold = steps.findIndex((s) => s.temp != null && s.temp < 0);
  if (cold > 0) put(steps[cold], 'kalt', 1, 5, 'Unter 0 °C, Nasses kann gefrieren');
  if (facts.feelMax != null && facts.feelMax >= 30) put(steps[facts.feelMaxAt], 'heiss', facts.feelMax >= 35 ? 2 : 1, 5, `Am heißesten, gefühlt ${de(facts.feelMax)} °C`);

  // light: the moment itself, not the next sample
  for (const [find, title, text] of [[sunsetNear, 'Die Sonne geht unter', 'Von hier an brauchst du bald Licht'], [sunriseNear, 'Die Sonne geht auf', 'Ab jetzt geht es ohne Lampe']] as const) {
    for (let day = map.t0; day <= map.t1 + 86_400_000; day += 86_400_000) {
      let t = find(day, first.lat, first.lon);
      if (t != null) { const s = nearest(map.at(t)); t = find(t, s.lat, s.lon) ?? t; }
      if (t != null && t > map.t0 && t < map.t1 && !out.some((m) => m.title === title && Math.abs(m.at - t!) < 12 * 3_600_000)) out.push({ at: t, f: map.at(t), icon: find === sunsetNear ? 'nacht' : 'licht', level: find === sunsetNear ? 1 : 0, title, text, rank: 7 });
    }
  }

  // official warning on the way
  const w = steps.find((s) => s.w?.warnings.length);
  if (w) { const x = w.w!.warnings[0]; put(w, 'warnung', 2, 8, x.headline || x.event, `Amtliche Warnung, ${place(w)}`); }
  if (batteryEmptyM != null) put(steps.find((s) => s.dist >= batteryEmptyM) ?? last, 'akku', 2, 8, 'Der Akku ist leer');

  // highest place, when it is a real one and not simply the start or the finish
  const known = steps.filter((s) => Number.isFinite(s.ele));
  if (known.length) {
    const top = known.reduce((x, s) => (s.ele > x.ele ? s : x)), low = Math.min(...known.map((s) => s.ele));
    if (top.ele - low >= 150 && top.f > 0.05 && top.f < 0.95) put(top, 'gipfel', 0, 4, `Höchster Punkt, ${height(top.ele)}`, `Kilometer ${de(top.dist / 1000, 1)}${top.temp == null ? '' : `, ${de(top.temp)} °C`}`);
  }
  return out.sort((x, y) => y.rank - x.rank).slice(0, MOMENTS_MAX).sort((x, y) => x.at - y.at || y.rank - x.rank);
}

/* ============================ own limits ============================ */

export const limitValue = (id: LimitId, s: LiveStep, warnKnown: boolean): number | null =>
  id === 'gust' ? s.gust : id === 'wind' ? s.wind : id === 'rain' ? s.rain : id === 'apparent' ? s.feel
    : warnKnown ? (s.w?.warnings ?? []).reduce((m, x) => Math.max(m, x.level), 0) : null;

export type LimitState = 'in' | 'over' | 'none';
export interface LimitCheck { spans: Array<{ from: number; to: number; state: LimitState }>; overMin: number; missingMin: number; first: LiveStep | null }

/** Where the forecast lies beyond a limit. Shares are shares of the way, minutes are walking time. */
export function checkLimit(steps: readonly LiveStep[], id: LimitId, limit: number, dir: 'max' | 'min', warnKnown: boolean): LimitCheck {
  const out: LimitCheck = { spans: [], overMin: 0, missingMin: 0, first: null }, n = steps.length;
  steps.forEach((s, i) => {
    const v = limitValue(id, s, warnKnown);
    const state: LimitState = v == null ? 'none' : (dir === 'max' ? v > limit : v < limit) ? 'over' : 'in';
    if (state === 'over') { out.overMin += s.min; out.first ??= s; }
    if (state === 'none') out.missingMin += s.min;
    const from = i === 0 ? 0 : (steps[i - 1].f + s.f) / 2, to = i === n - 1 ? 1 : (s.f + steps[i + 1].f) / 2, l = out.spans[out.spans.length - 1];
    if (l?.state === state) l.to = to; else out.spans.push({ from, to, state });
  });
  return out;
}

/* ============================ where the wind comes from ============================ */

export interface Rose { sectors: Array<{ rel: number; word: string; share: number; gust: number | null }>; front: number; side: number; back: number; none: number }

/** Shares of the way (whole percent, together 100) for the wind from the front, the side, behind, and without a direction. */
export function roseOf(steps: readonly LiveStep[]): Rose {
  const sec = Array.from({ length: 8 }, (_, k) => ({ rel: k * 45, word: fromWord(k * 45), share: 0, gust: null as number | null }));
  let none = 0, all = 0;
  steps.forEach((s, i) => {
    const w = (i === steps.length - 1 ? 1 : (s.f + steps[i + 1].f) / 2) - (i === 0 ? 0 : (steps[i - 1].f + s.f) / 2);
    all += w;
    if (s.rel == null) { none += w; return; }
    const o = sec[Math.round((((s.rel % 360) + 360) % 360) / 45) % 8];
    o.share += w;
    const g = s.gust ?? s.wind;
    if (g != null && (o.gust == null || g > o.gust)) o.gust = g;
  });
  const sum = (k: number[]) => k.reduce((a, i) => a + sec[i].share, 0);
  const raw = [sum([7, 0, 1]), sum([2, 6]), sum([3, 4, 5]), none].map((v) => (v / (all || 1)) * 100), pc = raw.map(Math.floor);
  for (let rest = Math.round(raw.reduce((a, b) => a + b, 0)) - pc.reduce((a, b) => a + b, 0); rest > 0; rest--) { let k = 0; raw.forEach((v, i) => { if (v - pc[i] > raw[k] - pc[k]) k = i; }); pc[k]++; }
  return { sectors: sec, front: pc[0], side: pc[1], back: pc[2], none: pc[3] };
}

/* ============================ when to start ============================ */

export interface StartOption {
  startMs: number; endMs: number; current: boolean;
  /** Minutes with rain or snow; `null` = the forecast does not reach far enough. */
  wetMin: number | null; gust: number | null; warned: boolean;
  /** Minutes after sunset or before sunrise, and the same as shares of the tour for the bar. */
  darkMin: number; dark: Array<[number, number]>;
}

/** Light at a shifted start; travel times stay fixed (as in `StartWindowEntry`). Breaks count, too: you sit in the dark as well. */
export function darkOf(steps: readonly LiveStep[], shiftMs: number, map: TimeMap): Pick<StartOption, 'darkMin' | 'dark'> {
  const total = Math.max(1, map.t1 - map.t0), n = Math.max(2, Math.min(400, Math.round(total / (2 * MIN)))), dark: Array<[number, number]> = [];
  let k = 0, hit = 0;
  for (let i = 0; i < n; i++) {
    const t = map.t0 + ((i + 0.5) / n) * total, f = map.at(t);
    while (k < steps.length - 1 && steps[k + 1].f <= f) k++;
    if (sunAltitudeDeg(new Date(t + shiftMs), steps[k].lat, steps[k].lon) >= SUN_HORIZON_DEG) continue;
    hit++;
    const l = dark[dark.length - 1];
    if (l && Math.abs(l[1] - i / n) < 1e-9) l[1] = (i + 1) / n; else dark.push([i / n, (i + 1) / n]);
  }
  return { darkMin: (hit / n) * (total / MIN), dark };
}

/** The own start with its neighbours (one and two hours) and the best start of the day, in order of time. */
export function startOptions(input: {
  steps: readonly LiveStep[]; map: TimeMap; startMs: number; nowMs: number; window: readonly StartWindowEntry[]; ratings: readonly StartRating[]; best: StartRating | null;
}): StartOption[] {
  const { steps, map, startMs, nowMs, ratings, best } = input, dur = map.t1 - map.t0, moving = steps.reduce((a, s) => a + s.min, 0);
  const day = (ms: number) => new Date(ms).toDateString();
  const want = new Set([-120, -60, 0, 60, 120].map((o) => startMs + o * MIN));
  if (best && day(best.startMs) === day(startMs)) want.add(best.startMs);
  return [...want].filter((t) => t === startMs || t >= nowMs).sort((a, b) => a - b).flatMap((t): StartOption[] => {
    const e = input.window.find((x) => startMs + x.offsetMin * MIN === t), r = ratings.find((x) => x.startMs === t), current = t === startMs;
    const known = e?.complete ? { wetMin: e.wetMin, gust: e.peakGustMps * 3.6 } : r?.complete ? { wetMin: r.facts.wet * moving, gust: r.facts.gust } : null;
    if (!known && !current) return [];
    return [{ startMs: t, endMs: t + dur, current, wetMin: known?.wetMin ?? null, gust: known?.gust ?? null, warned: r?.warned ?? false, ...darkOf(steps, t - startMs, map) }];
  });
}

const minText = (min: number) => (min < 5 ? 'weniger als 5 min' : durText(min * 60));
export const wetText = (o: StartOption) => (o.wetMin == null ? 'Regen: keine Daten' : o.wetMin < 1 ? 'trocken' : `${minText(o.wetMin)} Regen oder Schnee`);
export const darkText = (o: StartOption) => (o.darkMin < 3 ? 'ganz im Hellen' : `${minText(o.darkMin)} im Dunkeln`);

/** One start in two sentences: rain and light together, compared with the own start. */
export function startSay(o: StartOption, own: StartOption): string {
  const s: string[] = [`Ankunft um ${hm(o.endMs)} Uhr.`];
  s.push(o.wetMin == null ? 'Für diese Zeit reicht die Vorhersage nicht über die ganze Tour.' : o.wetMin < 1 ? 'Es bleibt trocken.' : `Regen oder Schnee fällt zusammen ${minText(o.wetMin)}.`);
  s.push(o.darkMin < 3 ? 'Du bist die ganze Zeit im Hellen unterwegs.' : `${o.dark[0]?.[0] === 0 ? (o.dark.length > 1 ? 'Am Anfang und am Ende' : o.dark[0][1] > 0.99 ? 'Auf der ganzen Tour' : 'Am Anfang') : 'Am Ende'} bist du ${minText(o.darkMin)} im Dunkeln unterwegs.`);
  if (o.gust != null && o.gust >= 45) s.push(`Böen bis ${de(o.gust)} km/h, ${windWord(o.gust)}.`);
  if (!o.current && o.wetMin != null && own.wetMin != null) {
    const wet = own.wetMin - o.wetMin, dark = own.darkMin - o.darkMin;
    const p = [Math.abs(wet) >= 10 ? `${minText(Math.abs(wet))} ${wet > 0 ? 'kürzer' : 'länger'} im Regen oder Schnee` : null, Math.abs(dark) >= 10 ? `${minText(Math.abs(dark))} ${dark > 0 ? 'kürzer' : 'länger'} im Dunkeln` : null].filter(Boolean);
    s.push(p.length ? `Gegenüber deinem Start bist du ${p.join(' und ')}.` : 'Gegenüber deinem Start ändert sich wenig.');
  }
  if (o.warned) s.push('Auf der Tour gilt dann eine amtliche Warnung.');
  return s.join(' ');
}

/* ============================ files and text to take along ============================ */

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
export function gpxOf(name: string, points: ReadonlyArray<{ lat: number; lon: number; ele: number }>): string {
  const p = points.map((q) => `<trkpt lat="${q.lat.toFixed(6)}" lon="${q.lon.toFixed(6)}">${Number.isFinite(q.ele) ? `<ele>${q.ele.toFixed(1)}</ele>` : ''}</trkpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="buscosun" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${xml(name)}</name><trkseg>\n${p}\n</trkseg></trk>\n</gpx>\n`;
}

/** Calendar entry (RFC 5545): times in UTC, lines folded at 75 bytes. */
export function icsOf(o: { title: string; startMs: number; endMs: number; text: string; lat: number; lon: number; stampMs: number }): string {
  const t = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const enc = new TextEncoder();
  const fold = (l: string) => { let out = '', n = 0; for (const c of l) { const b = enc.encode(c).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//buscosun//Tour//DE', 'BEGIN:VEVENT', `UID:${o.startMs}-${Math.round(o.lat * 1e4)}-${Math.round(o.lon * 1e4)}@buscosun.com`, `DTSTAMP:${t(o.stampMs)}`,
    `DTSTART:${t(o.startMs)}`, `DTEND:${t(o.endMs)}`, `SUMMARY:${esc(o.title)}`, `DESCRIPTION:${esc(o.text)}`, `GEO:${o.lat.toFixed(5)};${o.lon.toFixed(5)}`, 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

/** The page in words, for a message or a note. */
export function tourText(o: { name: string; day: string; map: TimeMap; km: number; upM: number | null; sentence: string; moments: readonly Moment[]; limits: readonly string[]; stand: string }): string {
  return [
    o.name, `${o.day}, ${hm(o.map.t0)} bis ${hm(o.map.t1)} Uhr (${durText((o.map.t1 - o.map.t0) / 1000)})`, `${de(o.km, 1)} km${o.upM == null ? '' : `, ${de(o.upM)} m hinauf`}`, o.sentence, '',
    'Ablauf', ...o.moments.map((m) => `${hm(m.at)} ${m.title} (${m.text})`),
    ...(o.limits.length ? ['', 'Meine Grenzen', ...o.limits] : []), '', `${o.stand}, keine Messung`, 'buscosun.com/tourenplanung',
  ].join('\n');
}

/** Name for a downloaded file. */
export const fileName = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).toLowerCase() || 'tour';
