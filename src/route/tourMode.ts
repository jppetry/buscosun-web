/**
 * The four activities of the simple route view (phase TN, `audit/tourenplaner-neu.md`) and how they map to the eight movement
 * types the timing works with. Pure and small on purpose: the start page needs it before the result chunk loads.
 */
import type { MovementId } from './movementTypes';

export type TourMode = 'fuss' | 'lauf' | 'rad' | 'ebike';
export const TOUR_MODES: ReadonlyArray<{ id: TourMode; label: string }> = [
  { id: 'fuss', label: 'Wandern' }, { id: 'lauf', label: 'Joggen' }, { id: 'rad', label: 'Radfahren' }, { id: 'ebike', label: 'E-Bike' },
];

const MODE_OF: Record<MovementId, TourMode> = {
  wandern: 'fuss', bergwandern: 'fuss', jogging: 'lauf', trail: 'lauf', rennrad: 'rad', gravel: 'rad', mtb: 'rad', ebike: 'ebike',
};
export const modeOf = (id: MovementId): TourMode => MODE_OF[id];

/** Steep walks count as mountain hikes, hilly runs as trail runs (`set`); the type stays changeable under „Anpassen“. */
export function kindFor(mode: TourMode, t: { totalDistanceM: number; ascentM: number; elevationAvailable: boolean }): MovementId {
  const km = Math.max(0.1, t.totalDistanceM / 1000), up = t.elevationAvailable ? t.ascentM : 0;
  if (mode === 'fuss') return up > 800 || up / km > 100 ? 'bergwandern' : 'wandern';
  if (mode === 'lauf') return up / km > 25 ? 'trail' : 'jogging';
  return mode === 'rad' ? 'gravel' : 'ebike';
}

/** Hours of the day a start is offered for (local time, `set`). */
export const START_FROM_H = 6;
export const START_TO_H = 19;
export const LIVE_DAYS = 3;
/** Horizon the wind sampler and the point forecasts share: the last start of the third day plus a full day on the way. */
export const LIVE_HOURS = 96;

/** Every full hour a tour can be started at: the next three days that still have one. */
export function liveStartTimes(nowMs: number): number[] {
  const out: number[] = [];
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  for (let day = 0, used = 0; day <= LIVE_DAYS && used < LIVE_DAYS; day++, d.setDate(d.getDate() + 1)) {
    let any = false;
    for (let h = START_FROM_H; h <= START_TO_H; h++) {
      const t = new Date(d);
      t.setHours(h);
      if (t.getTime() < nowMs) continue;
      out.push(t.getTime());
      any = true;
    }
    if (any) used++;
  }
  return out;
}
