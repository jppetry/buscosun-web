/**
 * Event planner — advice: what to do about one point, when a point would fit, the best hours of the day, the best day, the day in
 * one sentence, and what is different since the last visit. Everything follows from `evJudge`; nothing here loads data.
 */
import { evDayRow, evGustNear, evJudge, evRainNear, evSteps, type EvLevel } from './evJudge';
import { EV_LAST_HOUR, type EvLimits, type EvPoint, type EvSpot } from './evPlan';
import { evHour, evIsWeekend, evLead, evMs } from './evTime';
import type { EvWx } from './evWeather';

export interface EvCtx { dateISO: string; wx: readonly EvWx[]; lim: EvLimits; nowMs: number }

const DAY_FROM = 8, DAY_TO = 24, H = 3_600_000;
/** The forecast reaches 14 days from now; up to 12 days ahead that surely covers the whole event day. */
export const EV_DAYS = 14, EV_SURE_DAYS = 12;
const level = (p: EvPoint, c: EvCtx): EvLevel => evJudge(p, c.dateISO, c.wx, c.lim, c.nowMs).level;
const endOf = (p: EvPoint): number => p.start + p.hours;
/** The day lies beyond the forecast: no value yet for any hour of the programme. */
export function evFar(points: readonly EvPoint[], c: EvCtx): boolean {
  const from = points.length ? Math.min(...points.map((p) => p.start)) : DAY_FROM, to = points.length ? Math.max(...points.map(endOf)) : DAY_TO;
  return evLead(c.dateISO, c.nowMs) > EV_SURE_DAYS && !evSteps(c.wx, evMs(c.dateISO, from), evMs(c.dateISO, to)).steps.length;
}
/** First half hour of the event day that is not over yet. */
const firstHour = (c: EvCtx): number => Math.ceil(Math.max(DAY_FROM, evHour(c.dateISO, c.nowMs)) * 2) / 2;

export type EvFix = { kind: 'time'; start: number } | { kind: 'spot'; spot: EvSpot };
/** One proposal for a point that does not fit: the nearest good time between its neighbours, else the tent, else indoors. */
export function evFix(points: readonly EvPoint[], id: string, c: EvCtx): EvFix | null {
  const p = points.find((x) => x.id === id);
  if (!p || !['knapp', 'heikel'].includes(level(p, c))) return null;
  const rest = points.filter((x) => x.id !== id);
  const lo = Math.max(firstHour(c), p.start - 3, ...rest.filter((x) => x.start < p.start).map(endOf));
  const hi = Math.min(DAY_TO, endOf(p) + 3, ...rest.filter((x) => x.start >= p.start).map((x) => x.start)) - p.hours;
  if (evMs(c.dateISO, p.start) > c.nowMs) {
    for (let d = 0.5; d <= 3; d += 0.5) for (const start of [p.start - d, p.start + d]) {
      if (start >= lo && start <= hi && level({ ...p, start }, c) === 'passt') return { kind: 'time', start };
    }
  }
  return p.spot === 'out' && level({ ...p, spot: 'tent' }, c) === 'passt' ? { kind: 'spot', spot: 'tent' } : { kind: 'spot', spot: 'in' };
}

/** Times to begin at which the point fits, as [first, last]. */
export function evGoodStarts(p: EvPoint, c: EvCtx): [number, number][] {
  const out: [number, number][] = [];
  for (let s = firstHour(c); s + p.hours <= Math.max(DAY_TO, endOf(p)); s += 0.5) {
    if (level({ ...p, start: s }, c) !== 'passt') continue;
    const last = out[out.length - 1];
    if (last && last[1] === s - 0.5) last[1] = s; else out.push([s, s]);
  }
  return out;
}

/** Hours by which the whole programme had better move; 0 when that gains nothing, a value is missing or it has begun. */
export function evBestShift(points: readonly EvPoint[], c: EvCtx): number {
  const open = points.filter((p) => p.spot !== 'in');
  if (!open.length || points.some((p) => evMs(c.dateISO, p.start) <= c.nowMs)) return 0;
  const first = Math.min(...points.map((p) => p.start)), last = Math.max(...points.map(endOf));
  const cost = (by: number): number => open.reduce((sum, p) => {
    const v = evJudge({ ...p, start: p.start + by }, c.dateISO, c.wx, c.lim, c.nowMs);
    if (v.level === 'offen' || v.level === 'vorbei') return Infinity;
    return sum + (v.level === 'heikel' ? 2000 : v.level === 'knapp' ? 1000 : 0) + (p.spot === 'out' ? v.rainPct ?? 0 : 0)
      + Math.max(0, (v.gustKmh ?? 0) - 25) + 2 * Math.max(0, 8 - (v.tempC ?? 8));
  }, 3 * Math.abs(by));
  const now = cost(0);
  let best = { by: 0, cost: now };
  for (let d = 0.5; d <= 4; d += 0.5) for (const by of [-d, d]) {
    if (first + by < Math.min(DAY_FROM, first) || last + by > Math.max(DAY_TO, last) || last + by > EV_LAST_HOUR || evMs(c.dateISO, first + by) < c.nowMs) continue;
    const x = cost(by);
    if (x < best.cost && x <= now - 5) best = { by, cost: x };
  }
  return Number.isFinite(now) ? best.by : 0;
}

/** The day with the best verdicts, then the least rain, then the earliest; never a day without a whole forecast or with a point already begun. */
export function evBestDay(points: readonly EvPoint[], days: readonly string[], c: Omit<EvCtx, 'dateISO'>, weekendOnly: boolean): string | null {
  const rows = days.filter((d) => (!weekendOnly || evIsWeekend(d)) && points.every((p) => evMs(d, p.start) > c.nowMs)).map((d) => evDayRow(points, d, c.wx, c.lim, c.nowMs)).filter((r) => !r.open && r.level !== 'vorbei');
  rows.sort((a, b) => a.sum - b.sum || (a.rainPct ?? 0) - (b.rainPct ?? 0) || a.dateISO.localeCompare(b.dateISO));
  return points.length ? rows[0]?.dateISO ?? null : null;
}

const clock = (c: EvCtx, ms: number): string => { const h = Math.round(evHour(c.dateISO, ms)); return String(h > 24 ? h - 24 : h < 0 ? h + 24 : h); };
/** From here on rain is worth a word, whatever the limit. */
const RAIN_TOLD = 30;

/** The day in one sentence, for the hours in which something is outside or in the tent. */
export function evAnswer(points: readonly EvPoint[], c: EvCtx): string {
  if (!points.length) return 'Noch kein Programm';
  const open = points.filter((p) => p.spot !== 'in');
  if (!open.length) return 'Alles drinnen, das Wetter stört nicht';
  if (evFar(points, c)) return 'Dafür ist es noch zu früh';
  const ahead = open.filter((p) => evMs(c.dateISO, endOf(p)) > c.nowMs);
  if (!ahead.length) return 'Draußen ist alles vorbei';
  const span = (p: EvPoint): [number, number] => [Math.max(c.nowMs, evMs(c.dateISO, p.start)), evMs(c.dateISO, endOf(p))];
  const S = [...new Set(ahead.flatMap((p) => evSteps(c.wx, ...span(p)).steps))].sort((a, b) => a.fromMs - b.fromMs);
  const missing = ahead.map((p) => evJudge(p, c.dateISO, c.wx, c.lim, c.nowMs)).filter((v) => v.missing.length);
  if (!S.length) return 'Für diese Zeit fehlt die Vorhersage';
  if (missing.some((v) => v.missing.includes('all'))) return 'Für einen Teil der Zeit fehlt die Vorhersage';
  if (missing.length) return missing.some((v) => v.missing.includes('rain')) ? 'Das Regenrisiko fehlt gerade' : 'Die Böen fehlen gerade';
  const wetAt = (s: EvWx) => ahead.some((p) => p.spot === 'out' && span(p)[0] < s.toMs && span(p)[1] > s.fromMs);
  const wet = (s: EvWx) => wetAt(s) && evRainNear(c.lim, s.rainPct), windy = (s: EvWx) => evGustNear(c.lim, s.gustKmh);
  const bad = S.filter((s) => wet(s) || windy(s)), rain = Math.max(...S.map((s) => s.rainPct ?? 0)), gust = Math.max(...S.map((s) => s.gustKmh ?? 0));
  if (!bad.length) {
    const warmest = Math.max(...S.map((s) => s.tempC ?? 8));
    if (S.some((s) => wetAt(s) && (s.rainPct ?? 0) >= RAIN_TOLD)) return 'Regen möglich, aber unter deiner Grenze';
    if (S.some((s) => s.rainPct === null)) return 'Der Wind passt, das Regenrisiko fehlt gerade';
    return `${rain <= 10 ? 'Es bleibt trocken' : rain >= RAIN_TOLD ? 'Im Zelt bleibt ihr trocken' : 'Es bleibt meist trocken'}${warmest < 8 ? ', aber kalt' : ''}`;
  }
  const onlyWind = !bad.some(wet), snow = bad.some((s) => s.snow);
  const what = onlyWind ? 'windig' : bad.some(windy) ? `${snow ? 'Schnee, Regen' : 'Regen'} und Böen bis ${gust} km/h möglich` : snow ? 'Schnee oder Regen möglich' : 'Regen möglich';
  if (bad.length === S.length) return onlyWind ? `Durchgehend windig, Böen bis ${gust} km/h` : `Durchgehend unsicher, ${what}`;
  const f = S.indexOf(bad[0]), e = S.indexOf(bad[bad.length - 1]), block = bad.length === e - f + 1;
  if (block && e === S.length - 1) return `Bis ${clock(c, S[f].fromMs)} Uhr gut, danach ${what}`;
  if (block && f === 0) return `Erst ${what}, ab ${clock(c, S[e].toMs)} Uhr besser`;
  const top = [...bad].sort((a, b) => (onlyWind ? (b.gustKmh ?? 0) - (a.gustKmh ?? 0) : (b.rainPct ?? 0) - (a.rainPct ?? 0)))[0];
  return `Zwischendurch ${what}, vor allem ${clock(c, top.fromMs)} bis ${clock(c, top.toMs)} Uhr`;
}

/** What to keep in mind for one point; the first sentence that applies. */
export function evTip(p: EvPoint, c: EvCtx): string {
  const v = evJudge(p, c.dateISO, c.wx, c.lim, c.nowMs), { gustKmh: g, rainPct: r, tempC: t } = v, { gustKmh: G, rainPct: R } = c.lim;
  if (v.level === 'vorbei') return 'Dieser Punkt ist vorbei.';
  if (p.spot === 'in') return 'Drinnen spielt das Wetter keine Rolle.';
  if (evFar([p], c)) return 'So weit reicht die Vorhersage noch nicht.';
  const wet = v.snow ? 'Schnee oder Regen' : 'Regen';
  const say = g !== null && g >= G ? `Böen bis ${g} km/h. Deine Grenze liegt bei ${G}.`
    : p.spot === 'out' && r !== null && r >= R ? `${wet} zu ${r} %. Deine Grenze liegt bei ${R} %.`
      : v.missing.includes('all') ? 'Für einen Teil der Zeit fehlt die Vorhersage.'
        : v.missing.length ? [v.missing.includes('rain') && 'Regenrisiko fehlt.', v.missing.includes('gust') && 'Böen fehlen.'].filter(Boolean).join(' ')
          : v.level === 'knapp' ? (evGustNear(c.lim, g) ? `Böen bis ${g} km/h, knapp unter deiner Grenze.` : `${wet} zu ${r} %, knapp unter deiner Grenze.`)
            : r !== null && r >= RAIN_TOLD ? (p.spot === 'tent' ? `${wet} zu ${r} %. Im Zelt bleibt ihr trocken.` : `${wet} zu ${r} %, unter deiner Grenze von ${R} %.`)
            : t !== null && t >= 25 && p.start < 18 ? `${r === null ? 'Warm' : 'Warm und meist trocken'}. Denk an Schatten und Wasser.`
              : t !== null && t < 8 ? 'Kalt. Feuerschale, Decken und warme Getränke helfen.'
                : t !== null && t < 18 && p.start >= 19 ? `${r === null ? 'Kühl' : 'Trocken, aber kühl'}. Decken oder Jacken bereitlegen.`
                  : r === null ? 'Das Regenrisiko fehlt gerade.' : 'Ruhiges Wetter, nichts zu tun.';
  return (v.stepH ?? 0) >= 3 ? `${say} Böen dazwischen können stärker sein.` : say;
}

/** What was there at the last visit, as far as it matters for news. */
export interface EvSeen { atMs: number; dateISO: string; lim: EvLimits; where: string; points: { id: string; start: number; hours: number; spot: EvSpot; level: EvLevel }[]; rainAtMs: number | null; windAtMs: number | null; rainStep?: EvSpan | null; windStep?: EvSpan | null }
/** The forecast step behind such a moment: within it nobody knows when exactly. */
type EvSpan = [number, number];

/** `where`: the place, so that another one is not taken for news. */
export function evSeen(points: readonly EvPoint[], c: EvCtx, where = ''): EvSeen {
  const at = (bad: (s: EvWx) => boolean): { ms: number; step: EvSpan } | null => points.filter((p) => p.spot !== 'in')
    .flatMap((p) => { const from = evMs(c.dateISO, p.start); return evSteps(c.wx, from, evMs(c.dateISO, endOf(p))).steps.filter(bad).map((s) => ({ ms: Math.max(from, s.fromMs), step: [s.fromMs, s.toMs] as EvSpan })); })
    .sort((a, b) => a.ms - b.ms)[0] ?? null;
  const rain = at((s) => (s.rainPct ?? 0) >= c.lim.rainPct), wind = at((s) => (s.gustKmh ?? 0) >= c.lim.gustKmh);
  return {
    atMs: c.nowMs, dateISO: c.dateISO, lim: c.lim, where, points: points.map((p) => ({ id: p.id, start: p.start, hours: p.hours, spot: p.spot, level: level(p, c) })),
    rainAtMs: rain?.ms ?? null, windAtMs: wind?.ms ?? null, rainStep: rain?.step ?? null, windStep: wind?.step ?? null,
  };
}

const SEEN_FOR_MS = 6 * H;
/** The state is kept anew after six hours, or at once after an own change, so that news is always about the plan as it is. */
export function evSeenDue(before: EvSeen | null, now: EvSeen): boolean {
  const own = (s: EvSeen): string => JSON.stringify([s.dateISO, s.where, s.lim.gustKmh, s.lim.rainPct, s.points.map((p) => [p.id, p.start, p.hours, p.spot])]);
  return !before || now.atMs - before.atMs >= SEEN_FOR_MS || own(before) !== own(now);
}

const TOLD: readonly EvLevel[] = ['passt', 'knapp', 'heikel'], WORD = { passt: 'passt', knapp: 'knapp', heikel: 'zu heikel' } as Record<EvLevel, string>;
/** News since the last visit: another verdict, or rain and wind at least two hours earlier or later. Own changes are no news. */
export function evChanges(before: EvSeen, points: readonly EvPoint[], c: EvCtx, where = ''): string[] {
  const now = evSeen(points, c, where), out: string[] = [];
  if (before.dateISO !== now.dateISO || before.where !== where || before.lim.gustKmh !== c.lim.gustKmh || before.lim.rainPct !== c.lim.rainPct) return out;
  const same = (a: EvSeen['points'][number], b: EvSeen['points'][number]) => a.start === b.start && a.hours === b.hours && a.spot === b.spot;
  for (const p of now.points) {
    const old = before.points.find((x) => x.id === p.id);
    // A point under way is judged for its rest only, so another verdict there says nothing about the weather.
    if (old && evMs(c.dateISO, p.start) > c.nowMs && same(old, p) && old.level !== p.level && TOLD.includes(old.level) && TOLD.includes(p.level)) out.push(`${points.find((x) => x.id === p.id)?.name}: jetzt ${WORD[p.level]}, vorher ${WORD[old.level]}`);
  }
  if (out.length || before.points.length !== now.points.length || !now.points.every((p) => before.points.some((x) => x.id === p.id && same(x, p)))) return out;
  const within = (ms: number, s?: EvSpan | null) => !!s && ms >= s[0] && ms < s[1];
  for (const [what, a, b, was, is] of [['Regen kommt', before.rainAtMs, now.rainAtMs, before.rainStep, now.rainStep], ['Starker Wind kommt', before.windAtMs, now.windAtMs, before.windStep, now.windStep]] as const) {
    // No news once it is there, nor when only the steps have become finer.
    const by = a === null || b === null || a <= c.nowMs || b <= c.nowMs || within(b, was) || within(a, is) ? 0 : Math.round((b - a) / H);
    if (Math.abs(by) >= 2) out.push(`${what} ${Math.abs(by)} Stunden ${by < 0 ? 'früher' : 'später'}`);
  }
  return out;
}
