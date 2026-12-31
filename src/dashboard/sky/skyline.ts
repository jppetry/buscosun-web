/**
 * The real skyline around a place (audit/dashboard.md §14): from Terrarium height tiles, seen from 40 m above the place, as four
 * ridges one behind the other. Two small tile sets (≈ 10 tiles), kept in localStorage — a place is computed once.
 */
import { loadElevationLookup } from '../../fusion/elevation';

export interface Ridge {
  /** Angle above the horizontal (°), height (m) and distance (km) of the highest point per direction. */
  a: number[]; h: number[]; d: number[];
}
export interface Skyline { eye: number; ridges: Ridge[] }

export const AZ0 = 40, AZ1 = 320, AZ_STEP = 0.5;
export const AZ_N = (AZ1 - AZ0) / AZ_STEP + 1;
const EYE_ABOVE_M = 40;
/** Ridge bands: from, to, step in km. The first two read the fine tiles. */
const BANDS: ReadonlyArray<readonly [number, number, number]> = [[0.4, 3, 0.05], [3, 9, 0.1], [9, 24, 0.3], [24, 60, 0.6]];
const NEAR_KM = 9, NEAR_ZOOM = 11, FAR_ZOOM = 9;
const KM_PER_DEG = 111.2;

/** Height of the skyline (°) towards `az`; outside the computed sector 0 (flat). */
export function skylineAt(s: Skyline | null, az: number): number {
  if (!s || az < AZ0 || az > AZ1) return 0;
  const i = Math.round((az - AZ0) / AZ_STEP);
  return Math.max(0, ...s.ridges.map((r) => r.a[i]));
}
/** Highest angle of all ridges — below `FLAT_DEG` the place has no mountains worth naming. */
export const FLAT_DEG = 2;
export const skylineTop = (s: Skyline | null): number => (s ? Math.max(...s.ridges.flatMap((r) => r.a)) : 0);

/** Pure: ridges from a height function. `sample` returns NaN where a tile is missing. */
export function ridgeOf(lat: number, lon: number, eye: number, band: readonly [number, number, number], sample: (lon: number, lat: number) => number): Ridge {
  const [from, to, step] = band, out: Ridge = { a: [], h: [], d: [] }, cos = Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i < AZ_N; i++) {
    const az = ((AZ0 + i * AZ_STEP) * Math.PI) / 180, n = Math.cos(az) / KM_PER_DEG, e = Math.sin(az) / (KM_PER_DEG * cos);
    let best = -2, h = 0, d = from;
    for (let km = from; km < to; km += step) {
      const z = sample(lon + km * e, lat + km * n);
      if (!Number.isFinite(z)) continue;
      const m = km * 1000, a = (Math.atan2(z - eye - ((m * m) / 12_742_000) * 0.87, m) * 180) / Math.PI; // curvature, less refraction
      if (a > best) { best = a; h = z; d = km; }
    }
    out.a.push(Math.round(best * 100) / 100); out.h.push(Math.round(h)); out.d.push(Math.round(d * 10) / 10);
  }
  return out;
}

const KEY = 'buscosun:skyline:1', KEEP = 12;
type Kept = Array<[string, Skyline]>;
const keyOf = (lat: number, lon: number) => `${lat.toFixed(3)},${lon.toFixed(3)}`;
function kept(): Kept { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Kept; } catch { return []; } }

export function keptSkyline(lat: number, lon: number): Skyline | null {
  const k = keyOf(lat, lon), s = kept().find(([q]) => q === k)?.[1];
  return s?.ridges?.length === BANDS.length && s.ridges.every((r) => r.a?.length === AZ_N) ? s : null;
}

const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });
export async function loadSkyline(lat: number, lon: number, elev: number | null, signal: AbortSignal): Promise<Skyline | null> {
  const had = keptSkyline(lat, lon);
  if (had) return had;
  const box = (km: number) => {
    const y = km / KM_PER_DEG, x = y / Math.cos((lat * Math.PI) / 180);
    return { latMin: lat - y, latMax: lat + y * 0.77, lngMin: lon - x, lngMax: lon + x };
  };
  const [near, far] = await Promise.all([loadElevationLookup(box(NEAR_KM), NEAR_ZOOM, signal), loadElevationLookup(box(BANDS[3][1]), FAR_ZOOM, signal)]);
  const ground = near.sample(lon, lat);
  if (!Number.isFinite(ground)) return null;
  const eye = Math.max(ground, elev ?? ground) + EYE_ABOVE_M, ridges: Ridge[] = [];
  for (const b of BANDS) {
    await pause(); // one ridge per task: the page stays responsive on a phone
    if (signal.aborted) return null;
    ridges.push(ridgeOf(lat, lon, eye, b, b[1] <= NEAR_KM ? near.sample : far.sample));
  }
  const s: Skyline = { eye: Math.round(eye), ridges };
  try { localStorage.setItem(KEY, JSON.stringify([[keyOf(lat, lon), s], ...kept().filter(([q]) => q !== keyOf(lat, lon))].slice(0, KEEP))); } catch { /* full or blocked: computed again next time */ }
  return s;
}
