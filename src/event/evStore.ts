/**
 * Event planner — plans kept in this browser. Every write reads the store again first and replaces one plan only, so a second window
 * loses nothing. Nothing here throws: a full or blocked store answers `false`, and the page says that the plan is not kept.
 */
import type { EvSeen } from './evAdvice';
import { evClean } from './evLink';
import type { EvPlan } from './evPlan';
import { evAddDays } from './evTime';

const PLANS = 'ev.plans', SEEN = 'ev.seen', MAX_PLANS = 20, KEEP_DAYS = 30;
export type EvBox = Pick<Storage, 'getItem' | 'setItem'>;
/** The browser's own store; where it is blocked, nothing is read and every write answers `false`. */
export function evBox(): EvBox {
  try { return window.localStorage; } catch { return { getItem: () => null, setItem: () => { throw new Error('no store'); } }; }
}

function read(box: EvBox, key: string): unknown { try { return JSON.parse(box.getItem(key) ?? 'null'); } catch { return null; } }
function write(box: EvBox, key: string, value: unknown): boolean { try { box.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }

/** Newest first; plans stay until 30 days after their date. */
export function evPlans(box: EvBox, todayISO: string): EvPlan[] {
  const raw = read(box, PLANS);
  return (Array.isArray(raw) ? raw : []).map(evClean).filter((p): p is EvPlan => !!p && evAddDays(p.dateISO, KEEP_DAYS) >= todayISO)
    .sort((a, b) => b.updatedMs - a.updatedMs).slice(0, MAX_PLANS);
}
export const evSave = (box: EvBox, plan: EvPlan, todayISO: string): boolean =>
  write(box, PLANS, [plan, ...evPlans(box, todayISO).filter((p) => p.id !== plan.id)].sort((a, b) => b.updatedMs - a.updatedMs).slice(0, MAX_PLANS));
export function evDelete(box: EvBox, id: string, todayISO: string): boolean {
  const { [id]: _gone, ...rest } = seenAll(box);
  write(box, SEEN, rest);
  return write(box, PLANS, evPlans(box, todayISO).filter((p) => p.id !== id));
}

const seenAll = (box: EvBox): Record<string, EvSeen> => { const x = read(box, SEEN); return x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, EvSeen>) : {}; };
export function evReadSeen(box: EvBox, id: string): EvSeen | null {
  const s = seenAll(box)[id];
  return s && Array.isArray(s.points) && !!s.lim && typeof s.atMs === 'number' ? s : null;
}
/** Kept for the plans that still exist. */
export function evWriteSeen(box: EvBox, id: string, s: EvSeen): boolean {
  const all = { ...seenAll(box), [id]: s }, raw = read(box, PLANS), ids = new Set((Array.isArray(raw) ? raw : []).map((p: { id?: string } | null) => p?.id));
  return write(box, SEEN, Object.fromEntries(Object.entries(all).filter(([k]) => ids.has(k))));
}
