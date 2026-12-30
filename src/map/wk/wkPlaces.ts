/** Places of the weather map: names on the map, "nearest town" for the sentences and for a tap. ~3 200 towns, loaded once. */
import { parseCellPlaces, type CellPlace } from '../../radar/cellPlaces';
import { DACH_CITIES } from '../../temperatureLabels';

export interface WkPlace { name: string; lat: number; lon: number; cc: 'DE' | 'AT' | 'CH'; pop: number; peak?: boolean }

/** Landmark peaks of the city list — they show how cold it is up there. */
const PEAKS: readonly [string, 'DE' | 'AT' | 'CH'][] = [['Zugspitze', 'DE'], ['Sonnblick', 'AT'], ['Jungfraujoch', 'CH']];

let placesP: Promise<WkPlace[]> | null = null;
export function loadWkPlaces(): Promise<WkPlace[]> {
  placesP ??= import('../../radar/cellPlacesDach.json?url')
    .then((m) => fetch(m.default))
    .then((r) => { if (!r.ok) throw new Error(`Ortsliste: HTTP ${r.status}`); return r.json() as Promise<unknown>; })
    .then((j) => {
      const towns = parseCellPlaces(j).map((p: CellPlace): WkPlace => ({ name: p.name, lat: p.lat, lon: p.lon, cc: p.cc, pop: p.pop ?? 0 }));
      const peaks = PEAKS.flatMap(([name, cc]) => {
        const c = DACH_CITIES.find((x) => x.name === name);
        return c ? [{ name, lat: c.lat, lon: c.lng, cc, pop: 0, peak: true } satisfies WkPlace] : [];
      });
      return [...towns, ...peaks];
    })
    .catch((e: unknown) => { placesP = null; throw e; });
  return placesP;
}

/** "Garmisch-Partenkirchen am …" is too long for a sentence. */
export const shortName = (n: string): string => (/^Wetter\b/.test(n) ? n   // the town of Wetter keeps its "(Ruhr)": "am stärksten bei Wetter" reads as weather
  : n.replace(/ (am|im|an der|in der|ob der|a\. ?d\.|bei|vor der|\(|\/).*$/, ''));

export function kmBetween(aLon: number, aLat: number, bLon: number, bLat: number): number {
  return 111.2 * Math.hypot((aLon - bLon) * Math.cos((aLat + bLat) * Math.PI / 360), aLat - bLat);
}
export function nearestTown(places: readonly WkPlace[], lon: number, lat: number): { place: WkPlace; km: number } | null {
  let best: WkPlace | null = null, d = Infinity;
  const k = Math.cos(lat * Math.PI / 180);
  for (const p of places) {
    if (p.peak) continue;
    const q = ((p.lon - lon) * k) ** 2 + (p.lat - lat) ** 2;
    if (q < d) { d = q; best = p; }
  }
  return best && { place: best, km: Math.sqrt(d) * 111.2 };
}

const KEY = 'bs.wk.orte.v1';
export interface SavedPlace { name: string; lat: number; lon: number; country: 'DE' | 'AT' | 'CH' }
export function readSaved(): SavedPlace[] {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedPlace[];
    return Array.isArray(a) ? a.filter((p) => p && typeof p.name === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 12) : [];
  } catch { return []; }
}
export function writeSaved(a: SavedPlace[]): void { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 12))); } catch { /* storage full or blocked */ } }
export const samePlace = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => kmBetween(a.lon, a.lat, b.lon, b.lat) < 1.5;
