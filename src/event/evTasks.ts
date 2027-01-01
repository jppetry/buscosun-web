/** Event planner — what to do and by when, derived from programme and weather, plus the own notes. */
import type { EvCtx } from './evAdvice';
import { evJudge } from './evJudge';
import type { EvPlan, EvPoint } from './evPlan';
import { evAddDays, evHm, evLead, evMs, evToday } from './evTime';

export interface EvTask {
  id: string; title: string; note: string;
  /** `null`: now. */
  dateISO: string | null;
  /** Only the radar look has a time of day. */
  atMs: number | null; deadline: boolean; done: boolean;
}
const FIRST_FORECAST_DAYS = 14;
const names = (p: readonly EvPoint[]): string => p.map((x) => x.name).join(' und ');

export function evTasks(plan: EvPlan, c: EvCtx, sunset: number | null): EvTask[] {
  const { points, limits } = plan, today = evToday(c.nowMs), lead = evLead(plan.dateISO, c.nowMs), out: EvTask[] = [];
  const isDone = (id: string) => plan.done.some((d) => d.id === id);
  const add = (id: string, daysBefore: number | null, title: string, note: string, deadline = false) => {
    const due = daysBefore === null ? null : evAddDays(plan.dateISO, -daysBefore);
    out.push({ id, title, note, dateISO: due !== null && due > today ? due : null, atMs: null, deadline, done: isDone(id) });
  };
  const tent = points.filter((p) => p.spot === 'tent'), open = points.filter((p) => p.spot === 'out'), end = (p: EvPoint) => p.start + p.hours;
  const temp = (p: EvPoint) => evJudge(p, c.dateISO, c.wx, c.lim, c.nowMs).tempC ?? -Infinity;
  if (tent.length) add('zelt', null, 'Zelt mit Gewichten reservieren', `Für ${names(tent)}`);
  if (tent.length || open.length) add('raum', null, 'Raum zum Ausweichen absprechen', plan.alt ? plan.alt : 'Den Ort trägst du unter Plan B ein');
  if (lead > FIRST_FORECAST_DAYS) add('vorhersage', FIRST_FORECAST_DAYS, 'Erste Vorhersage ansehen', 'Ab hier gibt es Werte für deinen Tag');
  if (tent.length) add('entscheiden', 2, 'Entscheiden: Zelt ja oder nein', `Ab Böen von ${limits.gustKmh} km/h ohne Zelt`, true);
  else if (open.length) add('entscheiden', 2, 'Entscheiden: draußen oder drinnen', `Ab ${limits.rainPct} % Regenrisiko oder Böen von ${limits.gustKmh} km/h drinnen`, true);
  const hot = open.filter((p) => p.start < 18 && temp(p) >= 25);
  if (hot.length) add('schatten', 1, 'Schatten und Wasser besorgen', `Bis ${Math.round(Math.max(...hot.map(temp)))}° am Nachmittag`);
  if (open.some((p) => end(p) > 21)) add('decken', 1, 'Decken bereitlegen', 'Abends wird es kühl');
  if (sunset !== null && [...open, ...tent].some((p) => end(p) > sunset)) add('licht', 1, 'Licht für draußen besorgen', `Die Sonne geht um ${evHm(sunset)} unter`);
  add('bescheid', 1, 'Allen Bescheid geben', 'Uhrzeit, Ort und was man anziehen sollte');
  for (const o of plan.own) out.push({ id: o.id, title: o.title, note: 'Eigene Aufgabe', dateISO: null, atMs: null, deadline: false, done: isDone(o.id) });
  if (points.length) {
    const at = Math.min(...points.map((p) => p.start)) - 2, atMs = evMs(plan.dateISO, at);
    out.push({ id: 'radar', title: 'Letzter Blick aufs Regenradar', note: `Um ${evHm(at < 0 ? at + 24 : at)}, zwei Stunden vor Beginn`, dateISO: evToday(atMs), atMs, deadline: false, done: isDone('radar') });
  }
  for (const d of plan.done) if (!out.some((t) => t.id === d.id)) out.push({ id: d.id, title: d.title, note: 'Nicht mehr nötig', dateISO: null, atMs: null, deadline: false, done: true });
  return out.sort((a, b) => (a.dateISO ?? '').localeCompare(b.dateISO ?? ''));
}

export const evToggle = (plan: EvPlan, t: EvTask): EvPlan => ({
  ...plan, done: plan.done.some((d) => d.id === t.id) ? plan.done.filter((d) => d.id !== t.id) : [...plan.done, { id: t.id, title: t.title }],
});
