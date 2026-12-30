/**
 * Phase TN (`audit/tourenplaner-neu.md`) — everything the simple route view says, derived from the enriched samples. Pure: no
 * React, no `window`, so `verify:tour-live` runs it headless. Nothing here computes weather; it classifies, picks and words.
 *
 * Thresholds marked `set` are design choices, not measured. A missing value is `null` all the way to the screen („keine Daten“)
 * and never counts as dry, calm or mild.
 */
import type { SampleETA, TourTiming } from './tourTiming';
import type { SampleWeather } from '../pointForecast/types';
import type { StartSeries } from '../pointForecast/weatherEnrichment';
import type { TourMode } from './tourMode';
import type { DaylightCheck } from './daylight';
import { SUN_CIVIL_DEG, SUN_HORIZON_DEG } from './daylight';
import { bearingAtDist } from './windEffect';
import { sampleDurationsMin } from '../pointForecast/weatherEnrichment';
import { TOUR_WET_MMH } from './tourResultModel';
import { sunAltitudeDeg } from '../photo/sun';

/* ============================ words and numbers ============================ */

const KMH = 3.6;
export const de = (x: number, n = 0): string =>
  x.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n }).replace(/^-(?=0*,?0*$)/, '').replace('-', '−');
export const hm = (ms: number): string => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** Keeps number and unit on one line. */
export const nb = (s: string): string => s.replace(/(\d) (?=(km\/h|km|mm|m|h|min|°C|%|Uhr|hPa)(?![a-zäöü]))/g, '$1\u00a0').replace(/h (?=\d)/g, 'h\u00a0');
export const height = (m: number): string => `${de(Math.round(m / 10) * 10)} m`;
export const durText = (sec: number): string => { const m = Math.round(sec / 300) * 5; return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
/** Where the wind comes from, seen from the traveller: 0 = head-on, 90 = from the right. */
export const fromWord = (rel: number): string =>
  ['vorn', 'rechts vorn', 'rechts', 'rechts hinten', 'hinten', 'links hinten', 'links', 'links vorn'][Math.round((((rel % 360) + 360) % 360) / 45) % 8];
export const compassWord = (deg: number): string =>
  ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
/** Gust words (km/h, `set`; 75 is where the DWD starts to warn of „Sturmböen“ at 65–89). */
export const windWord = (g: number): string => (g >= 75 ? 'Sturmböen' : g >= 60 ? 'sehr windig' : g >= 45 ? 'windig' : g >= 30 ? 'etwas Wind' : 'kaum Wind');
export const feelWord = (f: number): string => (f < -5 ? 'Sehr kalt' : f < 4 ? 'Kalt' : f < 12 ? 'Kühl' : f < 23 ? 'Angenehm' : f < 30 ? 'Warm' : 'Heiß');

/* ============================ steps ============================ */

/** 0 = nothing to note, 1 = noticeable, 2 = demanding, `null` = no forecast. */
export type Level = 0 | 1 | 2;
/** Gusts (km/h) from which the level is 1 and 2 (`set`; bikes react earlier). */
export const GUST_LIMIT: Record<TourMode, readonly [number, number]> = { fuss: [45, 65], lauf: [45, 65], rad: [40, 60], ebike: [40, 60] };

interface Raw { rain: number | null; gust: number | null; feel: number | null; snow: boolean }

export function levelOf(x: Raw, mode: TourMode): Level | null {
  if (x.rain == null && x.gust == null && x.feel == null) return null;
  const [a, b] = GUST_LIMIT[mode];
  let l: Level = 0;
  const put = (k: number) => { if (k > l) l = k as Level; };
  if (x.rain != null) put(x.rain >= 1 ? 2 : x.rain >= TOUR_WET_MMH ? 1 : 0);
  if (x.gust != null) put(x.gust >= b ? 2 : x.gust >= a ? 1 : 0);
  if (x.feel != null) put(x.feel < -12 || x.feel >= 38 ? 2 : x.feel < -6 || x.feel >= 32 ? 1 : 0);
  if (x.snow) put(2);
  return l;
}

export interface LiveStep extends Raw {
  i: number;
  /** Share of the route, 0..1. */
  f: number;
  dist: number; ele: number; at: number; lat: number; lon: number;
  /** Minutes this sample stands for. */
  min: number;
  temp: number | null;
  /** km/h */
  wind: number | null;
  cloud: number | null;
  /** Direction the wind comes from (°). */
  from: number | null;
  /** The same relative to the travel direction, −180..180, 0 = head-on. */
  rel: number | null;
  bearing: number;
  level: Level | null;
  sunAlt: number;
  dark: boolean;
  w: SampleWeather | null;
}

const isSnow = (type: SampleWeather['precipitationType'], rain: number | null) => rain != null && rain >= TOUR_WET_MMH && (type === 'snow' || type === 'sleet');
const kmh = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : v * KMH);

export function buildSteps(samples: readonly SampleETA[], points: Array<{ lat: number; lon: number; dist: number }>, mode: TourMode): LiveStep[] {
  if (!samples.length) return [];
  const d0 = samples[0].dist, len = Math.max(1, samples[samples.length - 1].dist - d0);
  const mins = sampleDurationsMin(samples as SampleETA[]);
  return samples.map((s, i) => {
    const w = s.weather ?? null;
    const rain = w?.precipitationMmH ?? null;
    const gust = kmh(w?.gustMps), feel = w?.apparentTempC ?? null;
    const snow = w ? isSnow(w.precipitationType, rain) : false;
    const bearing = bearingAtDist(points, s.dist);
    const from = w?.windDirectionDeg ?? null;
    const sunAlt = sunAltitudeDeg(new Date(s.etaMs), s.lat, s.lon);
    return {
      i, f: (s.dist - d0) / len, dist: s.dist - d0, ele: s.ele, at: s.etaMs, lat: s.lat, lon: s.lon, min: mins[i],
      temp: w?.temperatureC ?? null, feel, wind: kmh(w?.windSpeedMps), gust, rain, snow, cloud: w?.cloudCoverPct ?? null,
      from, rel: from == null ? null : ((from - bearing + 540) % 360) - 180, bearing,
      level: levelOf({ rain, gust, feel, snow }, mode), sunAlt, dark: sunAlt < SUN_HORIZON_DEG, w,
    };
  });
}

/** Nearest sample to a share of the route — values are shown for this sample only, never between two. */
export function stepAt(steps: readonly LiveStep[], f: number): number {
  let lo = 0, hi = steps.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (steps[mid].f <= f) lo = mid; else hi = mid; }
  return hi >= 0 && Math.abs(steps[hi].f - f) < Math.abs(steps[lo]?.f - f) ? hi : lo;
}

export interface LevelRun { level: LiveStep['level']; from: number; to: number }
/** Stretches of one level. A sample stands for the way to half the distance of its neighbours, so the last one counts too. */
export function levelRuns(steps: readonly LiveStep[]): LevelRun[] {
  const out: LevelRun[] = [], n = steps.length;
  for (let i = 0; i < n;) {
    let j = i;
    while (j < n - 1 && steps[j + 1].level === steps[i].level) j++;
    out.push({ level: steps[i].level, from: i === 0 ? 0 : (steps[i - 1].f + steps[i].f) / 2, to: j === n - 1 ? 1 : (steps[j].f + steps[j + 1].f) / 2 });
    i = j + 1;
  }
  return out;
}

/* ============================ the sentence ============================ */

export interface Facts {
  gust: number | null; gustAt: number;
  feelMin: number | null; feelMinAt: number;
  feelMax: number | null; feelMaxAt: number;
  /** First step with snow (−1 = none), and whether rain falls as well. */
  snowAt: number; rains: boolean;
  /** Share of the time with precipitation, 0..1, among the steps that have a value. */
  wet: number;
  cloud: number | null;
  /** Highest chance of precipitation where the forecast itself stays dry. */
  chance: number | null; chanceAt: number;
  /** Share of the time without a precipitation value, 0..1. */
  missing: number;
}

type FactIn = Raw & { min: number; cloud: number | null; w?: SampleWeather | null };

export function factsOf(v: readonly FactIn[]): Facts {
  const o: Facts = { gust: null, gustAt: -1, feelMin: null, feelMinAt: -1, feelMax: null, feelMaxAt: -1, snowAt: -1, rains: false, wet: 0, cloud: null, chance: null, chanceAt: -1, missing: 1 };
  let all = 0, known = 0, wet = 0, cSum = 0, cMin = 0;
  v.forEach((x, i) => {
    const m = x.min || 1e-6;
    all += m;
    if (x.gust != null && (o.gust == null || x.gust > o.gust)) { o.gust = x.gust; o.gustAt = i; }
    if (x.feel != null && (o.feelMin == null || x.feel < o.feelMin)) { o.feelMin = x.feel; o.feelMinAt = i; }
    if (x.feel != null && (o.feelMax == null || x.feel > o.feelMax)) { o.feelMax = x.feel; o.feelMaxAt = i; }
    if (x.cloud != null) { cSum += x.cloud * m; cMin += m; }
    if (x.rain != null) {
      known += m;
      if (x.rain >= TOUR_WET_MMH) { wet += m; if (x.snow) { if (o.snowAt < 0) o.snowAt = i; } else o.rains = true; }
    }
    const c = x.w?.fusion?.precipChance;
    if (c != null && (o.chance == null || c > o.chance)) { o.chance = c; o.chanceAt = i; }
  });
  o.wet = known > 0 ? wet / known : 0;
  o.missing = all > 0 ? 1 - known / all : 1;
  o.cloud = cMin > 0 ? cSum / cMin : null;
  return o;
}

/** From this chance on a dry forecast is worded „Regen möglich“ (`set`). */
export const CHANCE_NOTE = 0.5;
/** Up to this share of missing values the sentence speaks for the whole tour (`set`, as `START_COVERAGE_MIN`). */
export const MISSING_MAX = 0.1;

export function sentenceOf(steps: readonly LiveStep[], f: Facts): string {
  if (f.missing >= 0.999 && f.gust == null) return 'Keine Vorhersage für diese Zeit';
  let s: string;
  if (f.snowAt >= 0) s = f.rains && Number.isFinite(steps[f.snowAt]?.ele) ? `Regen, ab ${height(steps[f.snowAt].ele)} Schnee` : 'Schneefall';
  else if (f.wet > 0.6) s = 'Regen';
  else if (f.wet > 0) s = 'Zeitweise Regen';
  else if (f.missing > MISSING_MAX) s = 'Vorhersage nicht vollständig';
  else s = (f.chance ?? 0) >= CHANCE_NOTE ? 'Regen möglich' : 'Trocken';
  return f.gust != null && f.gust >= 45 ? `${s}, ${windWord(f.gust)}` : s;
}

/* ============================ what matters ============================ */

export type PointKind = 'wind' | 'regen' | 'schnee' | 'kalt' | 'heiss' | 'nacht' | 'akku' | 'sonne' | 'foehn' | 'gut' | 'licht';
export interface LivePoint {
  kind: PointKind; level: Level;
  title: string; text: string;
  /** Step it belongs to; `null` = the whole tour. */
  at: number | null;
}

export interface PointsInput {
  steps: readonly LiveStep[]; facts: Facts; mode: TourMode; daylight: DaylightCheck;
  /** Distance (m) at which the e-bike battery is empty, if it does not reach the end. */
  batteryEmptyM: number | null;
}

const where = (s: LiveStep) => (Number.isFinite(s.ele) ? `auf ${height(s.ele)}` : `bei Kilometer ${de(s.dist / 1000)}`);
const fromHere = (s: LiveStep) => (s.i === 0 ? 'ab dem Start' : Number.isFinite(s.ele) ? `ab ${height(s.ele)}` : `ab Kilometer ${de(s.dist / 1000)}`);

/** Head-on wind worth a remark for runners and riders: at least this fast (km/h) and this share of the route (`set`). */
const HEADWIND_KMH = 14, HEADWIND_SHARE = 0.1;
/** Gusts (km/h) from which signs of föhn become a remark (`set`, the edge of „etwas Wind“). */
const FOEHN_GUST_KMH = 30;

/** At most three: the hazards by severity, shown in the order of the tour; free places say what is fine. */
export function pointsOf({ steps, facts: f, mode, daylight, batteryEmptyM }: PointsInput): LivePoint[] {
  const e: LivePoint[] = [];
  const wheel = mode === 'rad' || mode === 'ebike';
  const add = (kind: PointKind, at: number, level: Level, title: string, text: string) => e.push({ kind, at, level, title, text });
  if (!steps.length) return [];
  const last = steps[steps.length - 1];

  if (f.snowAt >= 0) add('schnee', f.snowAt, 2, `Schnee ${fromHere(steps[f.snowAt])}`, `${wheel ? 'Die Straße' : 'Der Weg'} kann glatt sein.`);
  else {
    const i = steps.findIndex((x) => x.temp != null && x.temp <= 0);
    if (i >= 0) add('schnee', i, 1, `Frost ${fromHere(steps[i])}`, 'Nasse Stellen können gefroren sein.');
  }

  if (daylight.firstDark) {
    const i = steps.findIndex((x) => x.at >= daylight.firstDark!.etaMs);
    const k = i < 0 ? last : steps[i];
    const left = (last.dist - k.dist) / 1000;
    add('nacht', k.i, left >= 1 ? 2 : 1, 'Du kommst in die Dunkelheit', left >= 0.5 ? `Dann sind es noch ${de(left, left < 10 ? 1 : 0)} km. Licht mitnehmen.` : 'Kurz vor dem Ziel. Licht mitnehmen.');
  } else if (daylight.startDark) add('nacht', 0, 1, 'Du startest im Dunkeln', `Die Sonne geht um ${hm(daylight.startDark.sunriseMs)} Uhr auf.`);
  else if (daylight.status === 'knapp' && daylight.sunsetMs != null) add('nacht', last.i, 1, 'Ankunft knapp vor der Dunkelheit', `Am Ziel um ${hm(last.at)} Uhr, die Sonne geht um ${hm(daylight.sunsetMs)} Uhr unter.`);

  if (batteryEmptyM != null) {
    const i = steps.findIndex((x) => x.dist >= batteryEmptyM);
    add('akku', i < 0 ? last.i : i, 2, `Akku reicht nur ${de(batteryEmptyM / 1000)} km`, 'Unterwegs laden oder weniger Hilfe wählen.');
  }

  if (f.gust != null && f.gust >= GUST_LIMIT[mode][0]) {
    const s = steps[f.gustAt];
    const hi = kmh(s.w?.fusion?.range.gustMps?.[1]);
    const dir = s.rel == null ? `Am stärksten ${where(s)}.` : `Von ${fromWord(s.rel)}, ${where(s)}.`;
    add('wind', f.gustAt, f.gust >= GUST_LIMIT[mode][1] ? 2 : 1, `Böen bis ${de(f.gust)} km/h`, hi != null && hi >= f.gust + 10 ? `${dir} Möglich sind ${de(hi)} km/h.` : dir);
  }
  if (mode !== 'fuss') {
    let best: [number, number] | null = null, s = -1;
    steps.forEach((x, i) => {
      const on = x.rel != null && Math.abs(x.rel) < 60 && (x.wind ?? 0) >= HEADWIND_KMH;
      if (on && s < 0) s = i;
      if (s >= 0 && (!on || i === steps.length - 1)) { if (!best || steps[i].f - steps[s].f > steps[best[1]].f - steps[best[0]].f) best = [s, i]; s = -1; }
    });
    const b = best as [number, number] | null;
    if (b && steps[b[1]].f - steps[b[0]].f >= HEADWIND_SHARE) {
      const kmLong = (steps[b[1]].dist - steps[b[0]].dist) / 1000;
      add('wind', b[0], 1, `${de(kmLong, kmLong < 10 ? 1 : 0)} km Gegenwind`, `${b[0] === 0 ? 'Gleich ab dem Start' : `Ab Kilometer ${de(steps[b[0]].dist / 1000)}`}. Teil dir die Kraft ein.`);
    }
  }

  const r = steps.findIndex((x) => x.rain != null && x.rain >= TOUR_WET_MMH && !x.snow);
  if (r >= 0) add('regen', r, 1, r === 0 ? 'Regen ab dem Start' : `Regen ab ${hm(steps[r].at)} Uhr`, r === 0 ? 'Regenjacke gleich anziehen.' : 'Regenjacke griffbereit halten.');
  else if (f.snowAt < 0 && f.chance != null && f.chance >= CHANCE_NOTE) add('regen', f.chanceAt, 1, 'Regen möglich', `Chance bis ${de(f.chance * 100)} %, am höchsten gegen ${hm(steps[f.chanceAt].at)} Uhr.`);

  if (f.feelMin != null && f.feelMin < 1) add('kalt', f.feelMinAt, f.feelMin < -6 ? 2 : 1, `Gefühlt ${de(f.feelMin)} °C`, wheel ? 'Warme Handschuhe anziehen.' : 'Mütze und Handschuhe anziehen.');
  if (f.feelMax != null && f.feelMax >= 30) add('heiss', f.feelMaxAt, f.feelMax >= 35 ? 2 : 1, `Gefühlt ${de(f.feelMax)} °C`, 'Viel trinken und Pausen im Schatten machen.');
  let uv = 0, uvAt = -1;
  steps.forEach((x, i) => { const u = x.w?.uvIndex; if (u != null && u > uv) { uv = u; uvAt = i; } });
  if (uv >= 5.5) add('sonne', uvAt, 1, 'Starke Sonne', `UV-Index bis ${de(uv)}. Haut und Kopf schützen.`);
  // the heuristic also fires in weak, dry southerly air: a remark only where the wind is felt (all values keep it)
  const fo = steps.findIndex((x) => x.w?.foehn?.isFoehn && (x.gust ?? 0) >= FOEHN_GUST_KMH);
  if (fo >= 0) add('foehn', fo, 1, 'Hinweise auf Föhn', 'Der Wind kann rasch zunehmen. Eine Einschätzung, keine Messung.');

  const top = e.map((p, n) => ({ p, n })).sort((a, b) => b.p.level - a.p.level || a.n - b.n).slice(0, 3).map((x) => x.p).sort((a, b) => a.at! - b.at!);
  const good: LivePoint[] = [];
  const full = f.missing <= MISSING_MAX;
  if (full && !f.wet && (f.chance ?? 0) < CHANCE_NOTE) good.push({ kind: 'gut', level: 0, at: null, title: 'Es bleibt trocken', text: 'Auf der ganzen Strecke.' });
  if (full && f.gust != null && f.gust < 40) good.push({ kind: 'gut', level: 0, at: null, title: 'Wenig Wind', text: `Böen höchstens ${de(f.gust)} km/h.` });
  if (daylight.status === 'ok' && !daylight.firstDark && !daylight.startDark) good.push({ kind: 'licht', level: 0, at: null, title: 'Du bleibst im Hellen', text: `Am Ziel um ${hm(last.at)} Uhr.` });
  return [...top, ...good].slice(0, 3);
}

/* ============================ start times ============================ */

/** 0 best … 3 = in the dark. A warning is named on its own, it never hides behind our words. */
export type StartClass = 0 | 1 | 2 | 3;
export const START_WORD: Record<StartClass, string> = { 0: 'Passt gut', 1: 'Mit Abstrichen', 2: 'Ungemütlich', 3: 'Zu dunkel' };

export interface StartRating {
  startMs: number; endMs: number;
  facts: Facts; cls: StartClass; warned: boolean;
  /** Enough values to compare it with others. */
  complete: boolean;
  /** Lower = better. */
  score: number;
}

export function rateStart(se: StartSeries, steps: readonly LiveStep[], mode: TourMode): StartRating {
  const t0 = steps[0]?.at ?? se.startMs;
  const v = se.points.map((p, i) => {
    const s = steps[i];
    const x = { rain: p.precipitationMmH, gust: kmh(p.gustMps), feel: p.apparentTempC, snow: isSnow(p.precipitationType, p.precipitationMmH), cloud: p.cloudCoverPct, min: s?.min ?? 0 };
    const alt = s ? sunAltitudeDeg(new Date(se.startMs + s.at - t0), s.lat, s.lon) : 90;
    return { ...x, level: levelOf(x, mode), dark: alt < SUN_CIVIL_DEG };
  });
  const all = v.reduce((a, x) => a + x.min, 0) || 1;
  const share = (on: (x: typeof v[number]) => boolean) => v.reduce((a, x) => a + (on(x) ? x.min : 0), 0) / all;
  const s1 = share((x) => (x.level ?? 0) >= 1), s2 = share((x) => x.level === 2), darkH = (share((x) => x.dark) * all) / 60;
  const facts = factsOf(v);
  const last = steps[steps.length - 1];
  const endMs = se.startMs + (last ? last.at - t0 : 0);
  const downAt = (min: number) => !!last && sunAltitudeDeg(new Date(endMs + min * 60_000), last.lat, last.lon) < SUN_HORIZON_DEG;
  let cls: StartClass = darkH > 0.4 ? 3 : s2 > 0.1 ? 2 : s1 > 0.1 ? 1 : 0;
  if (cls < 3) {
    if (facts.gust != null && facts.gust >= 75) cls = 2;
    else if (facts.snowAt >= 0 && cls < 1) cls = 1;
  }
  const warned = se.points.some((p) => p.warned);
  const h = new Date(se.startMs).getHours();
  // before nine, late, or shortly before sunset only when the weather gives a reason
  const score = Math.round((s1 + 1.6 * s2) * 20) / 20 + (darkH > 0.4 ? 2 + darkH : darkH * 0.4) + (warned ? 1 : 0)
    + Math.max(0, 9 - h) * 0.02 + Math.max(0, h - 11) * 0.02 + (downAt(30) ? 0.3 : downAt(60) ? 0.15 : 0);
  return { startMs: se.startMs, endMs, facts, cls, warned, complete: facts.missing <= MISSING_MAX, score };
}

const dayKey = (ms: number) => { const d = new Date(ms); return d.getFullYear() * 10_000 + d.getMonth() * 100 + d.getDate(); };
export const sameDay = (a: number, b: number): boolean => dayKey(a) === dayKey(b);
/** Within a sentence: „heute“, „morgen“, „Freitag“. */
export const dayInText = (ms: number, nowMs: number): string => dayName(ms, nowMs).replace(/^(Heute|Morgen)$/, (s) => s.toLowerCase());
export function dayName(ms: number, nowMs: number): string {
  const t = new Date(nowMs); t.setDate(t.getDate() + 1);
  return sameDay(ms, nowMs) ? 'Heute' : sameDay(ms, t.getTime()) ? 'Morgen' : new Date(ms).toLocaleDateString('de-DE', { weekday: 'long' });
}

/** Best start of all: a later day costs a little, so equal weather means the earlier day. */
export function bestStart(rs: readonly StartRating[]): StartRating | null {
  let best: StartRating | null = null, bs = Infinity;
  const days = [...new Set(rs.map((r) => dayKey(r.startMs)))];
  for (const r of rs) {
    if (!r.complete) continue;
    const s = r.score + days.indexOf(dayKey(r.startMs)) * 0.03;
    if (s < bs - 1e-9) { bs = s; best = r; }
  }
  return best;
}
/** The best start of each day that has a complete one. */
export function bestPerDay(rs: readonly StartRating[]): StartRating[] {
  const m = new Map<number, StartRating>();
  for (const r of rs) { if (!r.complete) continue; const k = dayKey(r.startMs), b = m.get(k); if (!b || r.score < b.score - 1e-9) m.set(k, r); }
  return [...m.values()];
}

export function tileText(f: Facts): string {
  const s = f.snowAt >= 0 ? (f.rains ? 'Regen und Schnee' : 'Schnee') : f.wet > 0 ? 'Regen' : 'Trocken';
  return f.gust == null ? s : `${s}, ${windWord(f.gust)}`;
}

/* ============================ packing list ============================ */

export function packingList(steps: readonly LiveStep[], f: Facts, mode: TourMode, timing: Pick<TourTiming, 'movingSec' | 'totalSec'>, light: DaylightCheck): string[] {
  const wheel = mode === 'rad' || mode === 'ebike', out: string[] = [];
  const cold = f.feelMin, rain = Math.max(0, ...steps.map((s) => s.rain ?? 0)), moveH = timing.movingSec / 3600, totalH = timing.totalSec / 3600;
  if (cold != null) {
    if (mode === 'lauf') out.push(...(cold < 0 ? ['Lange Laufhose', 'Warmes Langarmshirt', 'Laufjacke', 'Mütze und Handschuhe'] : cold < 8 ? ['Lange Laufhose', 'Langarmshirt', 'Dünne Handschuhe'] : cold < 15 ? ['Kurze Hose', 'Langarmshirt'] : ['Kurze Hose', 'T-Shirt']));
    else if (wheel) out.push(...(cold < 5 ? ['Lange Radhose', 'Warme Radjacke', 'Lange Handschuhe', 'Mütze unter dem Helm'] : cold < 13 ? ['Lange Radhose', 'Windweste', 'Handschuhe'] : ['Kurze Radhose', 'Trikot']));
    else out.push(...(cold < 3 ? ['Warme Jacke', 'Mütze und Handschuhe'] : cold < 10 ? ['Warme Jacke'] : ['Leichte Jacke']));
  }
  if (mode === 'fuss') out.push('Feste Schuhe');
  if (rain >= TOUR_WET_MMH) out.push(rain >= 1 && mode !== 'lauf' ? 'Regenjacke und Regenhose' : 'Regenjacke');
  else if ((f.chance ?? 0) >= CHANCE_NOTE) out.push('Regenjacke');
  else if ((f.gust ?? 0) >= 45) out.push('Windjacke');
  if (steps.some((s) => (s.w?.uvIndex ?? 0) >= 3)) out.push('Sonnenschutz');
  if (light.status !== 'ok' || light.firstDark || light.startDark) out.push(wheel ? 'Licht am Rad' : 'Stirnlampe');
  if (mode !== 'lauf' || totalH > 1.2) out.push(`${de(Math.max(0.5, Math.round(moveH * (mode === 'fuss' ? 0.3 : 0.5) * ((f.feelMax ?? 0) >= 25 ? 1.5 : 1) * 2) / 2), 1).replace(',0', '')} Liter zu trinken`);
  if (totalH > 3) out.push('Etwas zu essen');
  if (wheel) out.push('Flickzeug und Pumpe');
  return out;
}

/** Steps for the table: one row about every half hour, on long tours every hour. */
export function tableRows(steps: readonly LiveStep[]): number[] {
  if (!steps.length) return [];
  const t0 = steps[0].at, end = steps[steps.length - 1].at, stepMs = (end - t0 > 7 * 3_600_000 ? 60 : end - t0 < 1.5 * 3_600_000 ? 15 : 30) * 60_000;
  const out: number[] = [];
  for (let t = t0; t < end; t += stepMs) {
    let b = 0;
    for (let i = 1; i < steps.length; i++) if (Math.abs(steps[i].at - t) < Math.abs(steps[b].at - t)) b = i;
    if (out[out.length - 1] !== b) out.push(b);
  }
  if (out[out.length - 1] !== steps.length - 1) out.push(steps.length - 1);
  return out;
}

/* ============================ every quantity of buscosun Fusion ============================ */

export type ParamGroup = 'Temperatur' | 'Wind' | 'Regen und Schnee' | 'Himmel' | 'Luft und Höhe';
export interface ParamDef {
  id: string; group: ParamGroup; label: string;
  /** Number along the route (drawn as a curve); `null` = no data here. */
  num?: (s: LiveStep) => number | null;
  /** 10–90 % range in the same unit. */
  band?: (s: LiveStep) => [number, number] | null;
  text: (s: LiveStep) => string | null;
  /** Second line under the value. */
  sub?: (s: LiveStep) => string | null;
  conf?: keyof SampleWeather['confidence'];
  /** The curve starts at zero (amounts, shares, speeds). */
  zero?: boolean;
}

const fx = (s: LiveStep) => s.w?.fusion ?? null;
const unit = (get: (s: LiveStep) => number | null | undefined, u: string, digits = 0, zero = true) => {
  const num = (s: LiveStep) => { const v = get(s); return v == null || !Number.isFinite(v) ? null : v; };
  return { num, zero, text: (s: LiveStep) => { const v = num(s); return v == null ? null : `${de(v, digits)}${u}`; } };
};
const x36 = (r: [number, number] | null | undefined): [number, number] | null => (r ? [r[0] * KMH, r[1] * KMH] : null);
const share = (get: (s: LiveStep) => number | null | undefined) => unit((s) => { const v = get(s); return v == null ? null : v * 100; }, ' %');
const level = (t: (s: LiveStep) => number | null | undefined, rh: (s: LiveStep) => number | null | undefined) => ({
  ...unit(t, ' °C', 1, false),
  sub: (s: LiveStep) => { const v = rh(s); return v == null ? null : `Luftfeuchte ${de(v)} %`; },
});

export const PARAMS: readonly ParamDef[] = [
  { id: 'temp', group: 'Temperatur', label: 'Temperatur', ...unit((s) => s.temp, ' °C', 1, false), band: (s) => fx(s)?.range.temperatureC ?? null, conf: 'temperature' },
  { id: 'feel', group: 'Temperatur', label: 'Gefühlt', ...unit((s) => s.feel, ' °C', 1, false) },
  { id: 'dew', group: 'Temperatur', label: 'Taupunkt', ...unit((s) => fx(s)?.dewPointC, ' °C', 1, false), band: (s) => fx(s)?.range.dewPointC ?? null },
  { id: 'rh', group: 'Temperatur', label: 'Luftfeuchte', ...unit((s) => s.w?.relativeHumidityPct, ' %'), band: (s) => fx(s)?.range.relativeHumidityPct ?? null, conf: 'humidity' },
  { id: 'wind', group: 'Wind', label: 'Wind', ...unit((s) => s.wind, ' km/h'), band: (s) => x36(fx(s)?.range.windSpeedMps), conf: 'wind' },
  { id: 'gust', group: 'Wind', label: 'Böen', ...unit((s) => s.gust, ' km/h'), band: (s) => x36(fx(s)?.range.gustMps), conf: 'gust' },
  { id: 'dir', group: 'Wind', label: 'Windrichtung', text: (s) => (s.from != null ? `aus ${compassWord(s.from)}` : s.wind != null ? 'wechselnd' : null), sub: (s) => (s.rel == null ? null : `für dich von ${fromWord(s.rel)}`) },
  { id: 'rain', group: 'Regen und Schnee', label: 'Niederschlag', ...unit((s) => s.rain, ' mm/h', 1), band: (s) => (s.w?.precipitationSource === 'radar' ? null : fx(s)?.range.precipitationMmH ?? null), sub: (s) => (s.w?.precipitationSource === 'radar' ? 'aus dem Radar' : null), conf: 'precipitation' },
  { id: 'chance', group: 'Regen und Schnee', label: 'Chance auf Regen oder Schnee', ...share((s) => fx(s)?.precipChance) },
  { id: 'psnow', group: 'Regen und Schnee', label: 'Schnee statt Regen', ...share((s) => fx(s)?.snowChance), sub: () => 'falls etwas fällt' },
  { id: 'snowline', group: 'Regen und Schnee', label: 'Schneefallgrenze', ...unit((s) => s.w?.snowLineM ?? fx(s)?.snowLineM, ' m', 0, false), conf: 'snowLine' },
  { id: 'cloud', group: 'Himmel', label: 'Bewölkung', ...unit((s) => s.cloud, ' %'), band: (s) => fx(s)?.range.cloudCoverPct ?? null, conf: 'clouds' },
  { id: 'clow', group: 'Himmel', label: 'Tiefe Wolken', ...unit((s) => fx(s)?.cloudLowPct, ' %') },
  { id: 'cmid', group: 'Himmel', label: 'Mittelhohe Wolken', ...unit((s) => fx(s)?.cloudMidPct, ' %') },
  { id: 'chigh', group: 'Himmel', label: 'Hohe Wolken', ...unit((s) => fx(s)?.cloudHighPct, ' %') },
  { id: 'uv', group: 'Himmel', label: 'UV-Index', ...unit((s) => s.w?.uvIndex, '', 1), sub: (s) => (s.w?.validityFlags.includes('uv_estimated') ? 'geschätzt aus Sonnenstand und Wolken' : null) },
  { id: 'ps', group: 'Luft und Höhe', label: 'Luftdruck', ...unit((s) => fx(s)?.pressureHpa, ' hPa', 0, false), sub: () => 'auf deiner Höhe' },
  {
    id: 'inv', group: 'Luft und Höhe', label: 'Inversion',
    text: (s) => { const x = fx(s); return !x || !x.hasProfile ? null : x.inversion ? `${height(x.inversion.baseM)} bis ${height(x.inversion.topM)}` : 'keine'; },
    sub: (s) => { const v = fx(s)?.inversion; return v ? `oben ${de(v.deltaK, 1)} Grad wärmer` : null; },
  },
  { id: 't925', group: 'Luft und Höhe', label: 'In rund 750 m Höhe', ...level((s) => fx(s)?.upper.t925C, (s) => fx(s)?.upper.rh925Pct) },
  { id: 't850', group: 'Luft und Höhe', label: 'In rund 1.500 m Höhe', ...level((s) => fx(s)?.upper.t850C, (s) => fx(s)?.upper.rh850Pct) },
  { id: 't700', group: 'Luft und Höhe', label: 'In rund 3.000 m Höhe', ...level((s) => fx(s)?.upper.t700C, (s) => fx(s)?.upper.rh700Pct) },
  {
    id: 'foehn', group: 'Luft und Höhe', label: 'Föhn',
    text: (s) => (!s.w?.foehn ? null : s.w.foehn.isFoehn ? 'Hinweise auf Föhn' : 'keine Hinweise'), sub: (s) => (s.w?.foehn?.isFoehn ? 'Einschätzung, keine Messung' : null),
  },
];

/** Typical spread in words: „meist 3 bis 7“ — the 10–90 % range of the forecast. */
export function bandText(p: ParamDef, s: LiveStep): string | null {
  const b = p.band?.(s);
  if (!b) return null;
  const digits = p.id === 'rain' ? 1 : 0;
  const lo = de(b[0], digits), hi = de(b[1], digits);
  return lo === hi ? null : `meist ${lo} bis ${hi}`;
}
