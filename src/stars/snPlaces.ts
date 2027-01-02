/** Stargazing — districts from the place list (`public/fire/places-dach.json`), and whether a point lies in Germany, Austria or Switzerland. */
import { DACH_PREVIEW_KS, DACH_PREVIEW_LAT1, DACH_PREVIEW_LON0, DACH_PREVIEW_PATHS, DACH_PREVIEW_S } from '../dachPreviewPaths';
import type { Place, PlaceIndex } from '../fire/footprint/places';

export type SnCountry = 'DE' | 'AT' | 'CH';
export const COUNTRY_NAME: Record<SnCountry, string> = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' };
/** „Kreisfreie Stadt Gera“ → „Gera“, „Politischer Bezirk Baden“ → „Bezirk Baden“ */
export const districtName = (raw: string): string => raw.replace(/^(Kreisfreie Stadt|Landeshauptstadt) /, '').replace(/^Politischer Bezirk /, 'Bezirk ').replace(/^Hamburg, .*/, 'Hamburg');

export interface SnDistrict { key: string; name: string; cc: SnCountry; places: Place[] }
/** Same name in two countries stays two districts; several entries with one name in one country become one. */
export function districtsOf(x: PlaceIndex): SnDistrict[] {
  const m = new Map<string, SnDistrict>();
  for (const p of x.places) {
    if (!p.district) continue;
    const name = districtName(p.district), key = `${p.country}-${name}`;
    let d = m.get(key);
    if (!d) m.set(key, (d = { key, name, cc: p.country as SnCountry, places: [] }));
    d.places.push(p);
  }
  return [...m.values()];
}

// outlines as rings in map units (`src/dachPreviewPaths.ts`: only M, L and Z)
const RINGS: [SnCountry, [number, number][][]][] = (['DE', 'AT', 'CH'] as const).map((cc) => [cc, DACH_PREVIEW_PATHS[cc].split('M').filter(Boolean).map((r) => r.replace(/Z/g, '').split('L').map((p) => p.trim().split(/[ ,]+/).map(Number) as [number, number]))]);
export const mapXY = (lat: number, lon: number): [number, number] => [(lon - DACH_PREVIEW_LON0) * DACH_PREVIEW_KS, (DACH_PREVIEW_LAT1 - lat) * DACH_PREVIEW_S];
export const mapLatLon = (x: number, y: number): [number, number] => [DACH_PREVIEW_LAT1 - y / DACH_PREVIEW_S, DACH_PREVIEW_LON0 + x / DACH_PREVIEW_KS];
/** The country of a point, from the outline of the map (rough to about 2 km). */
export function countryAt(lat: number, lon: number): SnCountry | null {
  const [x, y] = mapXY(lat, lon);
  for (const [cc, rings] of RINGS) {
    let inside = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    if (inside) return cc;
  }
  return null;
}
