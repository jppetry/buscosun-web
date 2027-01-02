/** Event planner — the plan: occasions, their first programme, and every change to it (pure). */
import type { Location } from '../types';
import { evDayText, evMs } from './evTime';

export type EvKind = 'hochzeit' | 'grillen' | 'eigen';
export type EvSpot = 'out' | 'tent' | 'in';
export type EvKit = 'Essen' | 'Musik' | 'Kinder' | 'Zelt' | 'Aufbau' | 'Feuer' | 'Abend';
export const EV_KITS: readonly EvKit[] = ['Essen', 'Musik', 'Kinder', 'Zelt', 'Aufbau', 'Feuer', 'Abend'];

/** `start`: wall-clock hours from 0:00 of the event day, up to 30 (6 o'clock next day). */
export interface EvPoint { id: string; name: string; start: number; hours: number; spot: EvSpot }
export interface EvLimits { gustKmh: number; rainPct: number }
export interface EvPlan {
  id: string; kind: EvKind; title: string; place: Location | null; dateISO: string;
  points: EvPoint[]; limits: EvLimits; alt: string;
  /** Points that plan B took inside; the message to all keeps naming them. */
  inside: string[];
  /** Ticked tasks keep their title, so they stay readable when their reason is gone. */
  done: { id: string; title: string }[]; own: { id: string; title: string }[]; updatedMs: number;
}
export interface EvUndo { points: EvPoint[]; dateISO: string }

export const EV_LIMITS: EvLimits = { gustKmh: 50, rainPct: 40 };
export const EV_LAST_HOUR = 30;
const UNDO_STEPS = 20;

let count = 0;
export const evId = (): string => `${(++count).toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const point = (name: string, start: number, hours: number, spot: EvSpot): EvPoint => ({ id: evId(), name, start, hours, spot });

export function evStartPoints(kind: EvKind, kit: readonly EvKit[], name: string): EvPoint[] {
  if (kind === 'hochzeit') return [point('Trauung', 14, 1, 'out'), point('Empfang', 15, 2, 'out'), point('Essen', 18, 2.5, 'tent'), point('Tanz', 21, 3, 'in')];
  if (kind === 'grillen') return [point('Aufbauen', 16, 1, 'out'), point('Grillen', 18, 2, 'out'), point('Zusammensitzen', 20, 3, 'out')];
  const has = (k: EvKit) => kit.includes(k), table: EvSpot = has('Zelt') ? 'tent' : 'out';
  const parts: [string, number, EvSpot][] = [];
  if (has('Aufbau')) parts.push(['Aufbau', 1, 'out']);
  if (has('Kinder')) parts.push(['Spiele', 1.5, 'out']);
  if (has('Essen')) parts.push(['Essen', 2, table]);
  if (has('Musik')) parts.push(['Musik', 2, table]);
  if (has('Feuer')) parts.push(['Lagerfeuer', 2, 'out']);
  if (!parts.length) parts.push([name.trim() || 'Programm', 2, table]);
  let t = Math.min(has('Abend') ? 17 : 13, 24 - parts.reduce((s, p) => s + p[1], 0));
  return parts.map(([n, hours, spot]) => { const p = point(n, t, hours, spot); t += hours; return p; });
}

export function evNewPlan(o: { kind: EvKind; kit: readonly EvKit[]; name: string; place: Location | null; dateISO: string; nowMs: number }): EvPlan {
  const title = o.kind === 'hochzeit' ? 'Hochzeit' : o.kind === 'grillen' ? 'Grillabend' : o.name.trim() || 'Mein Event';
  return { id: evId(), kind: o.kind, title, place: o.place, dateISO: o.dateISO, points: evStartPoints(o.kind, o.kit, o.name), limits: { ...EV_LIMITS }, alt: '', inside: [], done: [], own: [], updatedMs: o.nowMs };
}

const half = (x: number) => Math.round(x * 2) / 2, clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function evEdit(points: readonly EvPoint[], id: string, patch: Partial<Omit<EvPoint, 'id'>>): EvPoint[] {
  return points.map((p) => {
    if (p.id !== id) return p;
    const q = { ...p, ...patch };
    // A longer point stops at the end of the band; a moved one keeps its length.
    q.hours = clamp(half(q.hours), 0.5, patch.start === undefined ? EV_LAST_HOUR - p.start : EV_LAST_HOUR);
    q.start = clamp(half(q.start), 0, EV_LAST_HOUR - q.hours);
    return q;
  });
}
/** A new hour outside, in the first free hour from 8 o'clock on. */
export function evAdd(points: readonly EvPoint[]): EvPoint[] {
  let s = 8;
  while (s < 23 && points.some((p) => p.start < s + 1 && p.start + p.hours > s)) s += 0.5;
  return [...points, point('Neuer Punkt', s, 1, 'out')];
}
export const evRemove = (points: readonly EvPoint[], id: string): EvPoint[] => points.filter((p) => p.id !== id);
/** All points together; the whole programme stays between 0 and 30 o'clock. */
export function evShift(points: readonly EvPoint[], hours: number): EvPoint[] {
  if (!points.length) return [];
  const by = clamp(hours, -Math.min(...points.map((p) => p.start)), EV_LAST_HOUR - Math.max(...points.map((p) => p.start + p.hours)));
  return points.map((p) => ({ ...p, start: p.start + by }));
}
/** On the day itself: what has not begun yet moves an hour later, as far as the band goes. */
export const evLater = (points: readonly EvPoint[], dateISO: string, nowMs: number): EvPoint[] =>
  points.map((p) => (evMs(dateISO, p.start) > nowMs ? { ...p, start: Math.min(EV_LAST_HOUR - p.hours, p.start + 1) } : p));
/** Over: after the last point, without points after midnight. */
export const evPast = (plan: Pick<EvPlan, 'points' | 'dateISO'>, nowMs: number): boolean => nowMs >= evMs(plan.dateISO, plan.points.length ? Math.max(...plan.points.map((p) => p.start + p.hours)) : 24);
/** Plan B: the named points go inside, all others stay. */
export const evIndoors = (points: readonly EvPoint[], ids: readonly string[]): EvPoint[] => points.map((p) => (ids.includes(p.id) ? { ...p, spot: 'in' } : p));
/** The points plan B took inside, as long as they are still there and still inside. */
export const evInside = (plan: EvPlan): string[] => plan.inside.filter((id) => plan.points.some((p) => p.id === id && p.spot === 'in'));
/** Short name of a place. An address may begin with its house number, which alone says nothing. */
export function evPlaceName(p: Location | null): string {
  const [first, street] = (p?.name ?? '').split(',').map((x) => x.trim());
  return street && /^\d+\s?[a-z]?$/i.test(first) ? `${street} ${first}` : first;
}
const listed = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}` : names.join(''));
/** The message to everyone, ready to copy. */
export function evMessage(plan: EvPlan, ids: readonly string[]): string {
  const names = plan.points.filter((p) => ids.includes(p.id)).map((p) => p.name), head = `${plan.title} am ${evDayText(plan.dateISO)}: `;
  return head + (names.length ? `Wegen des Wetters sind wir bei ${listed(names)} drinnen${plan.alt.trim() ? `, ${plan.alt.trim()}` : ''}. Die Uhrzeiten bleiben.` : 'Es bleibt alles wie geplant.');
}
export const evRemember = (stack: readonly EvUndo[], now: EvUndo): EvUndo[] => [...stack, now].slice(-UNDO_STEPS);
