/**
 * Autobahn page — which surface an address opens, and the trip in the address:
 * `/autobahnwetter?von=Salzburg&nach=Nürnberg&ab=3` · junction `Irschenberg~a8~34.5` · other town `Hoppstädten~49.6~7.2` ·
 * `ansicht=alle` = the map of all motorways. The measuring view of before stays under `?aw=alt`, and every link it ever wrote
 * (station, hour, tab, segment) keeps opening it.
 */
import { ROAD_TABS } from '../roadState';
import { abCity } from './abCities';
import type { AbPlace } from './abNet';

export const AB_OLD = 'aw=alt';
/** Does this address open the new surface? */
export function abEnabledFrom(search: string, segSlug?: string | null): boolean {
  if (segSlug) return false;
  let q: URLSearchParams;
  try { q = new URLSearchParams(search); } catch { return true; }
  if (q.get('aw') === 'alt') return false;
  if (['st', 't', 'dir', 'seg', 'hf', 'ds'].some((k) => q.has(k))) return false;
  return !(ROAD_TABS as readonly string[]).includes(q.get('tab') ?? '');
}
/** The measuring view keeps its mark in every address it writes, so a reload stays there. */
export function abOldUrl(url: string): string {
  const [path, q = ''] = url.split('?');
  return abEnabledFrom(q, path.split('/')[3]) ? `${path}?${q ? `${q}&` : ''}${AB_OLD}` : url;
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

export interface AbUrl { from: AbPlace | null; to: AbPlace | null; dep: number; all: boolean }
export function parseAbUrl(search: string): AbUrl {
  const q = new URLSearchParams(search), dep = Number(q.get('ab'));
  return { from: abPlaceFrom(q.get('von')), to: abPlaceFrom(q.get('nach')), dep: (AB_DEPARTURES as readonly number[]).includes(dep) ? dep : 0, all: q.get('ansicht') === 'alle' };
}
export function buildAbUrl(s: { from: AbPlace; to: AbPlace; dep: number; all: boolean }, corridor: string | null): string {
  const q: string[] = [];
  if (!corridor) q.push(`von=${encodeURIComponent(placeText(s.from))}`, `nach=${encodeURIComponent(placeText(s.to))}`);
  if (s.dep) q.push(`ab=${s.dep}`);
  if (s.all) q.push('ansicht=alle');
  return `/autobahnwetter${corridor ? `/${corridor}` : ''}${q.length ? `?${q.join('&')}` : ''}`;
}
