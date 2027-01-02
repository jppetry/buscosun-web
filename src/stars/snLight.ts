/**
 * Stargazing — how dark it is without clouds and moon. `public/stars/light.bin` (built once a year by `scripts/stars/build-light.py` from
 * NASA's night lights) holds the brightness of the sky overhead in steps of 0.05 mag/arcsec² on a grid of 1/60° (1.8 × 1.2 km).
 */
import { cityBrightness, limitMag, starCount } from './snDark';
import { packBytes, readBytes } from './snGrid';

/** Middle of the first cell in the north-west. */
export const LIGHT_GRID = { lat0: 55.6 - 1 / 120, lon0: 5.4 + 1 / 120, per: 60, rows: 612, cols: 732 } as const;
const ZERO = 12, STEP = 0.05;
export interface SnLight { data: Uint8Array }

export async function packLight(sb: (lat: number, lon: number) => number): Promise<Uint8Array> {
  const g = LIGHT_GRID, data = new Uint8Array(g.rows * g.cols);
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) data[r * g.cols + c] = Math.min(254, Math.max(0, Math.round((sb(g.lat0 - r / g.per, g.lon0 + c / g.per) - ZERO) / STEP)));
  return packBytes('SKYL', 1, g.rows, g.cols, data);
}
export const readLight = async (file: Uint8Array): Promise<SnLight> => ({ data: (await readBytes('SKYL', LIGHT_GRID.rows, LIGHT_GRID.cols, file)).data });

const cell = (l: SnLight, r: number, c: number) => ZERO + STEP * l.data[r * LIGHT_GRID.cols + c];
/** mag/arcsec² overhead at a point, between the cells; `null` outside. */
export function sbAt(l: SnLight, lat: number, lon: number): number | null {
  const g = LIGHT_GRID, y = (g.lat0 - lat) * g.per, x = (lon - g.lon0) * g.per;
  if (!(y >= 0 && x >= 0 && y <= g.rows - 1 && x <= g.cols - 1)) return null;
  const r = Math.min(g.rows - 2, Math.floor(y)), c = Math.min(g.cols - 2, Math.floor(x)), v = y - r, u = x - c;
  return (cell(l, r, c) * (1 - u) + cell(l, r, c + 1) * u) * (1 - v) + (cell(l, r + 1, c) * (1 - u) + cell(l, r + 1, c + 1) * u) * v;
}
/** Brightness back to the light sum `snDark.ts` counts with. */
export const cityOf = (sb: number): number => Math.max(0, (10 ** ((22 - sb) / 2.5) - 1.2) / 0.014);
export const starsAt = (sb: number): number => starCount(limitMag(sb));
/** „Sternenhimmel wie …“ in words, by the brightness overhead. */
export const darkWord = (sb: number): string => (sb >= 21.5 ? 'sehr dunkel' : sb >= 21 ? 'dunkel' : sb >= 20 ? 'etwas aufgehellt' : sb >= 19 ? 'aufgehellt' : sb >= 18 ? 'hell' : 'sehr hell');
export { cityBrightness };

export function kmBetween(aLat: number, aLon: number, bLat: number, bLon: number): number {
  return Math.hypot((aLat - bLat) * 111.2, (aLon - bLon) * 111.2 * Math.cos((aLat + bLat) * Math.PI / 360));
}
export interface SnDarker { radius: number; lat: number; lon: number; km: number; sb: number; stars: number }
/** The darkest point within 10, 20 and 50 km, each only if it shows at least 8 % more stars than what is nearer. No moon, no clouds. */
export function darkerNear(l: SnLight, lat: number, lon: number, inside: (lat: number, lon: number) => boolean): SnDarker[] {
  const here = sbAt(l, lat, lon), g = LIGHT_GRID, out: SnDarker[] = [];
  if (here == null) return out;
  let last = starsAt(here);
  const near: { lat: number; lon: number; km: number; sb: number; v: number }[] = [], span = 50 / 111.2;
  for (let r = Math.max(0, Math.floor((g.lat0 - lat - span) * g.per)); r <= Math.min(g.rows - 1, (g.lat0 - lat + span) * g.per); r++) {
    const y = g.lat0 - r / g.per, wide = span / Math.cos(y * Math.PI / 180);
    for (let c = Math.max(0, Math.floor((lon - wide - g.lon0) * g.per)); c <= Math.min(g.cols - 1, (lon + wide - g.lon0) * g.per); c++) {
      const x = g.lon0 + c / g.per, km = kmBetween(lat, lon, y, x), sb = cell(l, r, c);
      // nearer wins when it is nearly as dark
      if (km >= 2 && km <= 50 && sb > here) near.push({ lat: y, lon: x, km, sb, v: sb - km * 0.004 });
    }
  }
  near.sort((a, b) => b.v - a.v);
  for (const radius of [10, 20, 50]) {
    const b = near.find((p) => p.km <= radius && inside(p.lat, p.lon));
    if (!b) continue;
    const stars = starsAt(b.sb);
    if (stars > last * 1.08) { out.push({ radius, lat: b.lat, lon: b.lon, km: b.km, sb: b.sb, stars }); last = stars; }
  }
  return out;
}

let once: Promise<SnLight> | null = null;
export function loadLight(): Promise<SnLight> {
  once ??= fetch('/stars/light.bin').then(async (r) => { if (!r.ok) throw new Error(`Stadtlicht: ${r.status}`); return readLight(new Uint8Array(await r.arrayBuffer())); });
  once.catch(() => { once = null; });
  return once;
}
