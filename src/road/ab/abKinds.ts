/**
 * Autobahn page — "Messwerte": the five quantities the stations measure, their scale, and which sensor is plainly broken.
 * Pure, tested by `verify:ab`.
 */
import type { RoadPoint } from '../roadContract';
import { clamp, kmApart } from './abNet';
import { abTempColor, abVal } from './abRoads';
import type { AbView } from './abBigMap';

export type AbKindId = 'rs' | 'ta' | 'wf' | 'wg' | 'vis';
export const AB_KINDS: ReadonlyArray<readonly [AbKindId, string]> = [['rs', 'Fahrbahn'], ['ta', 'Luft'], ['wf', 'Wasser'], ['wg', 'Wind'], ['vis', 'Sicht']];
export type AbOdd = Readonly<Record<'rs' | 'ta' | 'wg', ReadonlySet<string>>>;
type P = Pick<RoadPoint, 'id' | 'lat' | 'lon' | 'h' | 'rs' | 'ta' | 'wg' | 'wf' | 'vis'>;

/** Value of a point as it is shown; gusts in km/h. */
export const abValueOf = (p: P, k: AbKindId): number | null => { const v = p[k]; return v == null ? null : k === 'wg' ? Math.round(v * 3.6) : v; };
/** Many devices only measure up to 1 or 2 km: then the value means "at least that far". */
export const abSightText = (m: number): string => (m < 985 ? `${m} m` : `ab ${Math.max(1, Math.round(m / 1000))} km`);

/** A value far from everything within 80 km (height taken into account) is a broken sensor, not a record. */
export function abOdd(points: readonly P[]): AbOdd {
  const out = { rs: new Set<string>(), ta: new Set<string>(), wg: new Set<string>() };
  for (const k of ['rs', 'ta', 'wg'] as const) {
    const ps = points.filter((p) => p[k] != null), lift = k === 'wg' ? 0 : 0.0065, max = k === 'wg' ? 60 : 8;
    for (const p of ps) {
      const nb: number[] = [];
      for (const o of ps) if (o !== p && Math.abs(o.lat - p.lat) < 0.75 && kmApart([o.lon, o.lat], [p.lon, p.lat]) < 80) nb.push((abValueOf(o, k) as number) + ((o.h ?? 200) - (p.h ?? 200)) * lift);
      if (nb.length > 3 && Math.abs((abValueOf(p, k) as number) - nb.sort((a, b) => a - b)[nb.length >> 1]) > max) out[k].add(p.id);
    }
  }
  return out;
}
/** The points without the values of broken sensors. */
export const abClean = <T extends P>(points: readonly T[], odd: AbOdd): T[] => points.map((p) => (odd.rs.has(p.id) || odd.ta.has(p.id) || odd.wg.has(p.id) ? { ...p, rs: odd.rs.has(p.id) ? null : p.rs, ta: odd.ta.has(p.id) ? null : p.ta, wg: odd.wg.has(p.id) ? null : p.wg } : p));

type Bin = readonly [number, number, string];
export interface AbKind {
  id: AbKindId; bins: Bin[];
  /** Ticks at the left edge of a bin, or in its middle. */
  mid: boolean;
  low: string; high: string; lead: 'low' | 'high'; mark?: readonly [number, string]; view: AbView; note: string;
  txt: (v: number) => string; unit: string; color: (v: number) => string; range: (i: number) => string;
  head: (v: number) => string; sub: (vs: readonly number[]) => string;
}
const LEVEL = ['#FF5B45', '#FFB13B', '#E8DDBE', '#8496AD'];
const some = (n: number, one: string, many: string): string => `${n === 1 ? 'Einer' : n || 'Keiner'} ${n > 1 ? many : one}`;
const steps = (lo: number, hi: number, s: number, t: (x: number) => string): Bin[] => Array.from({ length: Math.max(1, Math.round((hi - lo) / s)) }, (_, i) => [lo + i * s, lo + (i + 1) * s, t(lo + i * s)] as const);
const FILM: Bin[] = [[-1, 0.01, 'kein'], [0.01, 0.15, '0,1'], [0.15, 0.25, '0,2'], [0.25, 0.55, 'bis 0,5'], [0.55, 1.05, 'bis 1'], [1.05, 1e9, 'über 1']];
const SIGHT: Bin[] = [[-1, 50, '< 50 m'], [50, 150, '< 150'], [150, 500, '< 500'], [500, 985, '< 1 km'], [985, 1900, 'ab 1 km'], [1900, 5000, 'ab 2'], [5000, 1e9, 'ab 5 km']];
const SIGHT_SAY = ['Unter 50 m', '50 bis 150 m', '150 bis 500 m', '500 m bis 1 km', 'Mindestens 1 km', 'Mindestens 2 km', 'Mindestens 5 km'];

/** The quantity with a scale that holds the given values. */
export function abKind(id: AbKindId, vs: readonly number[]): AbKind {
  const min = Math.min(...vs, 1e9), max = Math.max(...vs, -1e9);
  if (id === 'rs' || id === 'ta') {
    const road = id === 'rs', bins = steps(vs.length ? Math.min(-2, Math.floor(min / 2) * 2) : -2, vs.length ? Math.max(10, Math.ceil((max + 0.01) / 2) * 2) : 10, 0.5, (x) => (x % 2 ? '' : `${x}°`.replace('-', '−')));
    return { id, bins, mid: false, low: 'Kälteste', high: 'Wärmste', lead: 'low', mark: [0, 'Gefrierpunkt'], view: 'temp', note: '', unit: '', txt: (v) => `${abVal(v)}°`, color: abTempColor, range: (i) => `${abVal(bins[i][0])} bis ${abVal(bins[i][1])} °C`,
      head: (v) => `Kälteste ${road ? 'Fahrbahn' : 'Luft'}: ${abVal(v)} °C`, sub: (a) => { const c = a.filter((v) => v < 0).length; return `${a.length} Messpunkte messen ${road ? 'die Fahrbahn' : 'die Luft'}. ${c ? `${some(c, 'davon liegt', 'davon liegen')} unter null.` : 'Keiner davon liegt unter null.'}`; } };
  }
  if (id === 'wf') return { id, bins: FILM, mid: true, low: 'Trockenste', high: 'Nasseste', lead: 'high', view: 'state', note: '', unit: 'mm', txt: abVal, color: (v) => (v <= 0 ? '#A79E8B' : v < 0.15 ? '#9CCBF5' : v < 0.55 ? '#4C9BEA' : '#2A6BD0'), range: (i) => (i ? `${FILM[i][2]} mm` : 'Kein Wasserfilm'), head: (v) => (v > 0 ? `Meistes Wasser: ${abVal(v)} mm` : 'Nirgends ein Wasserfilm'), sub: (a) => `Dicke des Wasserfilms auf der Fahrbahn. ${a.filter((v) => v > 0).length} von ${a.length} Messpunkten messen gerade einen.` };
  if (id === 'wg') { const bins = steps(0, vs.length ? Math.max(80, Math.ceil((max + 0.01) / 5) * 5) : 80, 5, (x) => (x % 20 ? '' : `${x}`)); return { id, bins, mid: false, low: 'Schwächste', high: 'Stärkste', lead: 'high', mark: [65, 'ab hier spürst du es am Lenkrad'], view: 'wind', note: '', unit: 'km/h', txt: (v) => `${v}`, color: (v) => LEVEL[v >= 90 ? 0 : v >= 65 ? 1 : v >= 40 ? 2 : 3], range: (i) => `${bins[i][0]} bis ${bins[i][1]} km/h`, head: (v) => `Stärkste Böe: ${v} km/h`, sub: (a) => { const c = a.filter((v) => v >= 65).length; return `${a.length} Messpunkte messen den Wind. ${some(c, 'meldet', 'melden')} Böen ab 65 km/h.`; } }; }
  return { id, bins: SIGHT, mid: true, low: 'Schlechteste', high: 'Beste', lead: 'low', view: 'sight', note: 'Viele Geräte messen nur bis 1 oder 2 km. Dort heißt der Wert: mindestens so weit.', unit: '', txt: abSightText, color: (v) => LEVEL[v < 150 ? 0 : v < 985 ? 1 : v < 4000 ? 2 : 3], range: (i) => SIGHT_SAY[i], head: (v) => (v < 985 ? `Schlechteste Sicht: ${v} m` : 'Überall mindestens 1 km Sicht'), sub: (a) => `${a.length} Messpunkte messen die Sicht. ${some(a.filter((v) => v < 985).length, 'meldet', 'melden')} weniger als 1 km.` };
}
export const abBinOf = (k: AbKind, v: number): number => clamp(k.bins.findIndex((b) => v >= b[0] - 1e-9 && v < b[1] - 1e-9), 0, k.bins.length - 1);
