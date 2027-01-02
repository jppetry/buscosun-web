/** Stargazing — districts from the place list (`public/fire/places-dach.json`), and whether a point lies in Germany, Austria or Switzerland. */
import { DACH_PREVIEW_KS, DACH_PREVIEW_LAT1, DACH_PREVIEW_LON0, DACH_PREVIEW_PATHS, DACH_PREVIEW_S } from '../dachPreviewPaths';
import { nearestPlace, type Place, type PlaceIndex } from '../fire/footprint/places';
import { mod } from './snAstro';
import { kmBetween } from './snLight';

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

/** The country of a point. Beside a listed place it is the country of that place: at the border the outline is too rough. */
export function countryOf(idx: PlaceIndex | null, lat: number, lon: number): SnCountry | null {
  const p = idx && nearestPlace(idx, lat, lon), own = p ? p.country as SnCountry : null;
  return p && p.distanceKm < 1.5 ? own : countryAt(lat, lon) ?? (p && p.distanceKm <= 3 ? own : null);
}

/** Marks of the map. `label` = side of the name that stays free. */
export interface SnKnown { name: string; sub: string; cc: SnCountry; lat: number; lon: number; park: boolean; label: 'l' | 'r' | 't' | 'b' }
const known = (name: string, cc: SnCountry, lat: number, lon: number, label: SnKnown['label'], park = ''): SnKnown => ({ name, sub: park || COUNTRY_NAME[cc], cc, lat, lon, park: !!park, label });
export const SN_KNOWN: readonly SnKnown[] = [
  known('Hamburg', 'DE', 53.55, 9.99, 'r'), known('Berlin', 'DE', 52.52, 13.405, 'r'), known('Köln', 'DE', 50.938, 6.96, 't'), known('Frankfurt', 'DE', 50.11, 8.68, 'b'),
  known('München', 'DE', 48.137, 11.575, 't'), known('Wien', 'AT', 48.208, 16.372, 't'), known('Zürich', 'CH', 47.377, 8.54, 'r'), known('Innsbruck', 'AT', 47.268, 11.393, 'b'),
  known('Sternenpark Rhön', 'DE', 50.498, 9.938, 'r', 'Sternenpark an der Wasserkuppe'), known('Westhavelland', 'DE', 52.73, 12.21, 'l', 'Sternenpark bei Gülpe'), known('Eifel', 'DE', 50.585, 6.44, 'b', 'Sternenpark im Nationalpark'),
  known('Winklmoosalm', 'DE', 47.66, 12.58, 'b', 'Sternenpark in den Chiemgauer Alpen'), known('Spiekeroog', 'DE', 53.77, 7.7, 't', 'Sterneninsel in der Nordsee'), known('Attersee-Traunsee', 'AT', 47.8, 13.62, 'r', 'Sternenpark im Salzkammergut'), known('Gantrisch', 'CH', 46.71, 7.45, 'b', 'Sternenpark in den Berner Voralpen'),
];

const SIDE = ['nördlich', 'nordöstlich', 'östlich', 'südöstlich', 'südlich', 'südwestlich', 'westlich', 'nordwestlich'];
/** Compass direction from a to b in degrees. */
export const bearing = (aLat: number, aLon: number, bLat: number, bLon: number): number => mod(Math.atan2((bLon - aLon) * Math.cos((aLat + bLat) * Math.PI / 360), bLat - aLat) * 180 / Math.PI, 360);
/** What a tapped point is called: a mark of the map, a place, „Nahe …“, or only „Dein Punkt“. */
export function pointName(idx: PlaceIndex | null, lat: number, lon: number): { name: string; sub: string } {
  const k = SN_KNOWN.find((p) => kmBetween(p.lat, p.lon, lat, lon) < 0.3);
  if (k) return { name: k.name, sub: k.sub };
  const p = idx && nearestPlace(idx, lat, lon);
  if (!p) return { name: 'Dein Punkt', sub: 'abseits der Orte' };
  if (p.distanceKm >= 1.5) return { name: `Nahe ${p.name}`, sub: `${Math.round(p.distanceKm)} km ${SIDE[Math.round(bearing(p.lat, p.lon, lat, lon) / 45) % 8]} von ${p.name}` };
  const d = p.district ? districtName(p.district) : '';
  return { name: p.name, sub: d && !d.includes(p.name) ? d : COUNTRY_NAME[p.country as SnCountry] ?? '' };
}
