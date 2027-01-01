/** Event planner — the band: which hours it shows, where points and light lie on it, and its short texts (pure). */
import type { EvVerdict } from './evJudge';
import { EV_LAST_HOUR, type EvPoint, type EvSpot } from './evPlan';
import type { EvSun } from './evSun';

/** 8 to 24 o'clock; earlier and later points make it longer. */
export const evRange = (points: readonly EvPoint[]): [number, number] =>
  [Math.min(8, ...points.map((p) => Math.floor(p.start))), Math.max(24, ...points.map((p) => Math.ceil(p.start + p.hours)))];

/** The new beginning after dragging, in half hours, always inside 0 to 30. */
export const evDrag = (start: number, hours: number, deltaPx: number, pxPerHour: number): number =>
  Math.min(EV_LAST_HOUR - hours, Math.max(0, Math.round((start + deltaPx / pxPerHour) * 2) / 2));

/** Points that overlap stand side by side; each group shares one number of lanes. */
export function evLanes(points: readonly EvPoint[]): Record<string, { lane: number; of: number }> {
  const out: Record<string, { lane: number; of: number }> = {};
  let group: string[] = [], ends: number[] = [], until = -Infinity;
  const close = () => { for (const id of group) out[id].of = ends.length; group = []; ends = []; };
  for (const p of [...points].sort((a, b) => a.start - b.start)) {
    if (p.start >= until) close();
    let lane = ends.findIndex((e) => e <= p.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = p.start + p.hours;
    until = Math.max(until, ends[lane]);
    out[p.id] = { lane, of: 1 };
    group.push(p.id);
  }
  close();
  return out;
}

const DRY = [251, 246, 230], WET = [134, 176, 211];
/** The higher the chance of rain, the deeper the blue; without a value no colour. */
export const evRainColor = (pct: number | null): string => (pct === null ? 'transparent' : `rgb(${DRY.map((x, i) => Math.round(x + ((WET[i] - x) * Math.min(100, pct)) / 100)).join(',')})`);

const NIGHT = '#33415F', GLOW = '#F2C38F', DAY = '#FBF4DF', TURN = 1.2;
/** Daylight along the band, from night over the glow at sunrise and sunset to full day. */
export function evLight(sun: EvSun | null, from: number, to: number, flat: boolean): string {
  if (!sun) return DAY;
  const at = (h: number) => `${(((h - from) / (to - from)) * 100).toFixed(2)}%`, noon = (sun.rise + sun.set) / 2;
  const stops: [string, number][] = [[NIGHT, sun.dawn], [GLOW, sun.rise], [DAY, Math.min(noon, sun.rise + TURN)], [DAY, Math.max(noon, sun.set - TURN)], [GLOW, sun.set], [NIGHT, sun.dusk]];
  return `linear-gradient(to ${flat ? 'right' : 'bottom'}, ${stops.map(([c, h]) => `${c} ${at(h)}`).join(', ')})`;
}

export const evSpotText = (s: EvSpot): string => (s === 'out' ? 'draußen' : s === 'tent' ? 'im Zelt' : 'drinnen');
/** The weather of one point in a few words; empty when nothing is known. */
export function evWxText(p: EvPoint, v: EvVerdict): string {
  const t = v.tempC === null ? null : `${Math.round(v.tempC)}°`;
  if (p.spot === 'in') return t ? `Draußen ${t}` : '';
  return [t, v.rainPct !== null && `${v.snow ? 'Schnee oder Regen' : 'Regen'} ${v.rainPct} %`, v.gustKmh !== null && `Böen ${v.gustKmh} km/h`].filter(Boolean).join(' · ');
}
