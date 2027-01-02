/**
 * Stargazing — the five nights and what the chance means for each of them. Pure. Only the dark time counts (sun more than 12° down); where
 * it does not get that dark, the two hours around the lowest sun. Nothing that is missing or already over becomes a chance.
 */
import { snAddDays, snHour, snMs, snPair, snToday } from './snTime';
import { skyAt } from './snSky';
import { SN_GOOD, SN_OPEN, snHit, snLead, type SnStage } from './snChance';

const H = 3_600_000, HALF = H / 2;
/** Nights the page shows. Further ahead the chance does not hold (`audit/sternennacht-wolken.md`). */
export const SN_NIGHTS = 5;

/** `dateISO` = the evening it starts; `bright` = it never gets fully dark. */
export interface SnNight { n: number; dateISO: string; setMs: number; riseMs: number; darkFrom: number; darkTo: number; bright: boolean }

/** When the sun passes `alt` between `a` and `b`, or null. */
function crossing(lat: number, lon: number, alt: number, a: number, b: number): number | null {
  const up = (ms: number) => skyAt(lat, lon, ms).sun > alt, want = up(a);
  if (up(b) === want) return null;
  while (b - a > 15_000) { const c = (a + b) / 2; if (up(c) === want) a = c; else b = c; }
  return Math.round(b / 60_000) * 60_000;
}
export function snNight(n: number, dateISO: string, lat: number, lon: number): SnNight {
  const noon = snMs(dateISO, 12), next = snMs(snAddDays(dateISO, 1), 12);
  // lowest sun: middle between two equal heights, close enough through the quarter hours
  let low = noon;
  for (let t = noon; t <= next; t += H / 4) if (skyAt(lat, lon, t).sun < skyAt(lat, lon, low).sun) low = t;
  const from = crossing(lat, lon, -12, noon, low), to = crossing(lat, lon, -12, low, next);
  // less than two hours of it is no dark night either
  const bright = from == null || to == null || to - from < 2 * H;
  return { n, dateISO, setMs: crossing(lat, lon, -0.833, noon, low) ?? noon, riseMs: crossing(lat, lon, -0.833, low, next) ?? next, darkFrom: bright ? low - H : from, darkTo: bright ? low + H : to, bright };
}

/** The same five evenings everywhere, so map and place always speak of the same night: a night ends at sunrise in the middle of Germany. */
export function snDates(nowMs: number): string[] {
  const last = snAddDays(snToday(nowMs), -1), first = nowMs < snNight(0, last, 50.5, 10.5).riseMs ? last : snToday(nowMs);
  return Array.from({ length: SN_NIGHTS }, (_, i) => snAddDays(first, i));
}
export const snNights = (nowMs: number, lat: number, lon: number): SnNight[] => snDates(nowMs).map((d, n) => snNight(n, d, lat, lon));
/** After midnight the running night began yesterday, so the next one starts this evening. */
export const nightName = (x: { n: number; dateISO: string }, nowMs: number): string => (x.n === 0 ? 'Heute Nacht' : x.n > 1 ? snPair(x.dateISO) : x.dateISO === snToday(nowMs) ? 'Heute Abend' : 'Morgen');

/** The chance at one time step of the forecast; `about` = from the three-hourly part. */
export interface SnStep { ms: number; p: number | null; about: boolean }
/** Chance between the steps. A missing neighbour gives nothing. */
export function chanceAt(steps: SnStep[], ms: number): { p: number; about: boolean } | null {
  const i = steps.findIndex((s) => s.ms >= ms);
  if (i < 0) return null;
  const b = steps[i], a = b.ms === ms ? b : steps[i - 1];
  if (!a || a.p == null || b.p == null || b.ms - a.ms > 6 * H) return null;
  const t = b.ms === a.ms ? 0 : (ms - a.ms) / (b.ms - a.ms);
  return { p: a.p + (b.p - a.p) * t, about: a.about || b.about };
}

export interface SnWindow { a: number; b: number; sum: number }
/** `gone` = why there is no stage, `stars` 0..3, `hit` = of 100 hours with this stage so far ahead, how many were clear, `score` sorts places. */
export interface SnJudge { stage: SnStage | null; gone: 'vorbei' | 'fehlt' | null; windows: SnWindow[]; hours: number; peak: { ms: number; p: number } | null; limit: number | null; stars: 0 | 1 | 2 | 3; sentence: string; hit: number | null; about: boolean; score: number }

export function judgeNight(night: SnNight, steps: SnStep[], limitAt: (ms: number) => number, runMs: number, nowMs: number): SnJudge {
  const from = Math.max(night.darkFrom, nowMs), windows: SnWindow[] = [];
  const none = (gone: 'vorbei' | 'fehlt', sentence: string): SnJudge => ({ stage: null, gone, windows: [], hours: 0, peak: null, limit: null, stars: 0, sentence, hit: null, about: false, score: 0 });
  if (from >= night.darkTo) return none('vorbei', 'Die dunkle Zeit ist vorbei.');
  let run: SnWindow | null = null, peak: { ms: number; p: number } | null = null, got = 0, all = 0, about = false, first = 0, last = 0;
  for (let t = Math.ceil(from / HALF) * HALF; t <= night.darkTo; t += HALF) {
    const c = chanceAt(steps, t);
    all++; first ||= t; last = t;
    if (!c) { run = null; continue; }
    got++; about ||= c.about;
    if (!peak || c.p > peak.p + 1e-9) peak = { ms: t, p: c.p };
    if (c.p < SN_GOOD) { run = null; continue; }
    if (!run) windows.push((run = { a: t, b: t, sum: 0 }));
    run.b = t; run.sum += c.p;
  }
  if (!peak || got * 2 < all) return none('fehlt', 'Für diese Nacht fehlt die Vorhersage.');
  const good = windows.filter((w) => w.b - w.a >= H), hours = good.reduce((a, w) => a + (w.b - w.a) / H, 0);
  const stage: SnStage = good.length ? 'gut' : peak.p >= SN_OPEN ? 'offen' : 'dicht';
  const times: number[] = [];
  for (const w of good) for (let t = w.a; t <= w.b; t += HALF) times.push(t);
  if (!times.length) times.push(peak.ms);
  const limit = times.reduce((a, t) => a + limitAt(t), 0) / times.length, mid = times[times.length >> 1];
  const stars = stage === 'dicht' ? 0 : stage === 'offen' ? 1 : hours >= 3 && limit >= 5.6 ? 3 : hours >= 1.5 && limit >= 4.6 ? 2 : 1;
  const hour = (ms: number) => snHour(about ? Math.round(ms / H) * H : ms);
  // three-hourly values: full hours inside the window, never outside; when the clocks go back, two o'clock comes twice
  const span = (w: SnWindow) => { const a = about ? Math.ceil(w.a / H) * H : w.a, b = about ? Math.max(a + H, Math.floor(w.b / H) * H) : w.b; const x = snHour(a), y = snHour(b); return x === y ? `gegen ${x}` : `von ${x} bis ${y}`; };
  const best = [...good].sort((x, y) => y.sum - x.sum).slice(0, 2).sort((x, y) => x.a - y.a);
  const whole = good.length === 1 && got === all && good[0].a === first && good[0].b === last;
  const sentence = stage === 'dicht' ? 'Eher bedeckt.' : stage === 'offen' ? `Offen, am ehesten gegen ${hour(peak.ms)} Uhr.` : whole ? (night.bright ? (from > night.darkFrom ? 'Bis zum Ende der dunkelsten Zeit gute Chance.' : 'In den zwei dunkelsten Stunden gute Chance.') : from > night.darkFrom ? 'Bis zum Morgen gute Chance.' : 'Die ganze Nacht gute Chance.')
    : `Gute Chance ${about ? 'etwa ' : ''}${best.map(span).join(' und ')} Uhr.`;
  const sum = good.reduce((a, w) => a + w.sum, 0);
  return { stage, gone: null, windows: good, hours, peak, limit, stars, sentence, hit: snHit(snLead(runMs, mid), stage), about, score: (good.length ? sum : peak.p * 0.5) * (0.5 + limit / 8) };
}
