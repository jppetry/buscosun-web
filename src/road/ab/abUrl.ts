/**
 * Autobahn page — which surface and which level an address opens:
 * `/autobahnwetter` all motorways · `/autobahnwetter/a8` one motorway · `/autobahnwetter/a8/km-034` a segment ·
 * `/autobahnwetter/a8?punkt=P871` a measuring point · `/autobahnwetter?von=Salzburg&nach=Nürnberg&ab=3` the own trip (junction
 * `Irschenberg~a8~34.5`, other town `Hoppstädten~49.6~7.2`), without a chosen one `?ansicht=strecke`; `&weg=2` the second way,
 * `&fahrt=1` the same trip through the windscreen · `?ansicht=autobahnen` the signs · `?ansicht=messwerte&wert=wg` all measured values.
 * The measuring view of before stays under `?aw=alt`, and every query it ever wrote (station, hour, tab, segment) opens it.
 */
import { roadSegIdFromLink, roadSegPath } from '../roadLink';
import { ROAD_TABS } from '../roadState';
import { abCity } from './abCities';
import type { AbPlace } from './abNet';

export const AB_OLD = 'aw=alt';
const ROOT = '/autobahnwetter';
/** Does this address open the new surface? */
export function abEnabledFrom(search: string): boolean {
  let q: URLSearchParams;
  try { q = new URLSearchParams(search); } catch { return true; }
  if (q.get('aw') === 'alt') return false;
  if (['st', 't', 'dir', 'seg', 'hf', 'ds'].some((k) => q.has(k))) return false;
  return !(ROAD_TABS as readonly string[]).includes(q.get('tab') ?? '');
}
/** The measuring view keeps its mark in every address it writes, so a reload stays there. */
export function abOldUrl(url: string): string {
  const [path, q = ''] = url.split('?');
  return abEnabledFrom(q) ? `${path}?${q ? `${q}&` : ''}${AB_OLD}` : url;
}

/** Departures of the page in hours from now. */
export const AB_DEPARTURES = [0, 1, 2, 3, 6, 9, 12] as const;

const placeText = (p: AbPlace): string => (p.c != null ? `${p.n}~${p.c}~${p.k ?? 0}` : abCity(p.n) || !p.p ? p.n : `${p.n}~${p.p[1].toFixed(2)}~${p.p[0].toFixed(2)}`);
export function abPlaceFrom(s: string | null): AbPlace | null {
  if (!s || s.length > 90) return null;
  const [n, a, b] = s.split('~');
  if (a === undefined) return abCity(n) ?? null;
  const y = Number(b);
  if (!n || !Number.isFinite(y)) return null;
  if (/^[a-z][a-z0-9]{0,4}(?:-\d{1,2})?$/.test(a)) return { n, c: a, k: y };
  const lat = Number(a);
  return lat > 45 && lat < 57 && y > 4 && y < 18 ? { n, p: [y, lat] } : null;
}

export interface AbUrl { from: AbPlace | null; to: AbPlace | null; dep: number; /** 1 = the second way */ way: 0 | 1 }
export function parseAbUrl(search: string): AbUrl {
  const q = new URLSearchParams(search), dep = Number(q.get('ab'));
  return { from: abPlaceFrom(q.get('von')), to: abPlaceFrom(q.get('nach')), dep: (AB_DEPARTURES as readonly number[]).includes(dep) ? dep : 0, way: q.get('weg') === '2' ? 1 : 0 };
}
export const AB_TRIP_URL = `${ROOT}?ansicht=strecke`;
export const AB_DRIVE_URL = `${ROOT}?ansicht=strecke&fahrt=1`;
export const AB_SIGNS_URL = `${ROOT}?ansicht=autobahnen`;
export const abValuesUrl = (kind?: string): string => `${ROOT}?ansicht=messwerte${kind ? `&wert=${kind}` : ''}`;
export const buildAbUrl = (s: { from: AbPlace; to: AbPlace; dep?: number; way?: 0 | 1; drive?: boolean }): string =>
  `${ROOT}?von=${encodeURIComponent(placeText(s.from))}&nach=${encodeURIComponent(placeText(s.to))}${s.dep ? `&ab=${s.dep}` : ''}${s.way ? '&weg=2' : ''}${s.drive ? '&fahrt=1' : ''}`;

/** The level an address opens. `road` may also name a corridor ("a8-2"), `seg` is a segment id ("A8-034"). */
export type AbPlaceOf = { level: 'start' } | { level: 'signs' } | { level: 'values' } | { level: 'trip' } | { level: 'drive' } | { level: 'road'; road: string } | { level: 'segment'; road: string; seg: string } | { level: 'point'; road: string | null; point: string };
export function abLevelOf(road: string | null, segSlug: string | null, search: string): AbPlaceOf {
  const q = new URLSearchParams(search), point = q.get('punkt');
  if (point && /^[\w-]{1,20}$/.test(point)) return { level: 'point', road, point };
  if (!road) {
    const v = q.get('ansicht');
    if (v === 'strecke' || q.has('von') || q.has('nach')) return { level: q.get('fahrt') === '1' ? 'drive' : 'trip' };
    return { level: v === 'autobahnen' ? 'signs' : v === 'messwerte' ? 'values' : 'start' };
  }
  const seg = segSlug ? roadSegIdFromLink(road, segSlug) : null;
  return seg ? { level: 'segment', road, seg } : { level: 'road', road };
}
export const abStartUrl = ROOT;
export const abRoadUrl = (road: string): string => `${ROOT}/${road}`;
export const abSegUrl = (segId: string): string => roadSegPath(segId) ?? ROOT;
export const abPointUrl = (road: string, id: string): string => `${ROOT}/${road}?punkt=${encodeURIComponent(id)}`;
