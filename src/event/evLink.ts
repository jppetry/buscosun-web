/**
 * Event planner — the plan as a link. It sits behind `#`, so it never reaches the server; whoever opens it reads a copy of the plan
 * without tasks. Everything that comes back is checked field by field: a link can be cut off, old or made up.
 */
import type { Location } from '../types';
import { evId, type EvKind, type EvLimits, type EvPlan, type EvPoint, type EvSpot } from './evPlan';

export const MAX_POINTS = 24;
const VERSION = 1, MAX_TEXT = 60;
export const EV_GUST: readonly [number, number] = [20, 90], EV_RAIN: readonly [number, number] = [10, 90];
const KINDS: readonly EvKind[] = ['hochzeit', 'grillen', 'eigen'], SPOTS: readonly EvSpot[] = ['out', 'tent', 'in'], LANDS = ['DE', 'AT', 'CH'];

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown): string => (typeof x === 'string' ? x.slice(0, MAX_TEXT) : '');
const into = (x: unknown, [lo, hi]: readonly [number, number], or: number): number => (num(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : or);
const isDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(`${x}T00:00:00Z`)) && new Date(`${x}T00:00:00Z`).toISOString().startsWith(x);
const isHalf = (x: unknown): x is number => num(x) && Number.isInteger(x * 2);

function placeOf(x: unknown): Location | null {
  const p = x as Partial<Location> | null;
  if (!p || typeof p !== 'object' || !num(p.lat) || !num(p.lon) || !LANDS.includes(p.country as string) || !str(p.name)) return null;
  // A generous frame around the three countries; the land code alone could be made up.
  return p.lat > 45 && p.lat < 56 && p.lon > 5 && p.lon < 18 ? { name: str(p.name), lat: p.lat, lon: p.lon, country: p.country as Location['country'] } : null;
}
function pointOf(x: unknown): EvPoint | null {
  const p = x as Partial<EvPoint> | null;
  if (!p || typeof p !== 'object' || !isHalf(p.start) || !isHalf(p.hours) || p.start < 0 || p.hours < 0.5 || p.start + p.hours > 30 || !SPOTS.includes(p.spot as EvSpot)) return null;
  return { id: typeof p.id === 'string' && p.id ? p.id.slice(0, 20) : evId(), name: str(p.name), start: p.start, hours: p.hours, spot: p.spot as EvSpot };
}
const notesOf = (x: unknown): { id: string; title: string }[] => (Array.isArray(x) ? x : []).flatMap((n: { id?: unknown; title?: unknown } | null) =>
  (n && typeof n.id === 'string' && typeof n.title === 'string' ? [{ id: n.id, title: n.title.slice(0, 80) }] : []));

/** A plan from outside (link, storage) in the form the app relies on, or `null`. A plan without a place is fine, a wrong place is not. */
export function evClean(x: unknown): EvPlan | null {
  const p = x as Partial<EvPlan> | null;
  if (!p || typeof p !== 'object' || !KINDS.includes(p.kind as EvKind) || !isDate(p.dateISO) || !Array.isArray(p.points)) return null;
  const place = p.place === null ? null : placeOf(p.place), points = p.points.slice(0, MAX_POINTS).map(pointOf);
  if ((p.place !== null && !place) || points.some((q) => !q)) return null;
  const L = (p.limits ?? {}) as Partial<EvLimits>;
  return {
    id: typeof p.id === 'string' && p.id ? p.id.slice(0, 20) : evId(), kind: p.kind as EvKind, title: str(p.title) || 'Mein Event', place, dateISO: p.dateISO, points: points as EvPoint[],
    limits: { gustKmh: into(L.gustKmh, EV_GUST, 50), rainPct: into(L.rainPct, EV_RAIN, 40) }, alt: str(p.alt), inside: (Array.isArray(p.inside) ? p.inside : []).filter((i): i is string => typeof i === 'string' && (points as EvPoint[]).some((q) => q.id === i)), done: notesOf(p.done), own: notesOf(p.own), updatedMs: num(p.updatedMs) ? p.updatedMs : 0,
  };
}

export function evEncode(plan: EvPlan): string {
  const q = plan.place, data = [VERSION, KINDS.indexOf(plan.kind), plan.title, q && [q.name, Number(q.lat.toFixed(4)), Number(q.lon.toFixed(4)), q.country], plan.dateISO,
    plan.points.map((p) => [p.name, p.start, p.hours, SPOTS.indexOf(p.spot)]), plan.limits.gustKmh, plan.limits.rainPct, plan.alt];
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return `#p=${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function evDecode(hash: string): EvPlan | null {
  if (!hash.startsWith('#p=')) return null;
  try {
    const raw = atob(hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'));
    const d = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (ch) => ch.charCodeAt(0)))) as unknown[];
    if (!Array.isArray(d) || d[0] !== VERSION || !Array.isArray(d[5])) return null;
    const q = d[3] as unknown[] | null;
    return evClean({
      kind: KINDS[d[1] as number], title: d[2], place: q && { name: q[0], lat: q[1], lon: q[2], country: q[3] }, dateISO: d[4],
      points: (d[5] as unknown[][]).map((p) => ({ name: p[0], start: p[1], hours: p[2], spot: SPOTS[p[3] as number] })), limits: { gustKmh: d[6], rainPct: d[7] }, alt: d[8],
    });
  } catch { return null; }
}

/** Until the planner is open to all, the link carries the switch: without it the guest would find no page. */
export const evShareUrl = (plan: EvPlan, origin: string, live: boolean): string => `${origin}/eventplaner${live ? '' : '?ev=1'}${evEncode(plan)}`;
