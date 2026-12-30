/**
 * Example weather: on a quiet day most storm maps are empty. The person can then look at them with invented weather — always the
 * same, always labelled "Beispiel", drawn by the shell on its own canvas and never mixed into the real layers.
 */
import type { Field } from './wkField';
import type { WkId } from './wkMaps';

export interface ExCell { lon: number; lat: number; dir: number; kmh: number; s: number; shape: [km: number, deg: number][] }
export interface ExFlash { lon: number; lat: number; age: number }

const SEEDS: [number, number, number, number, number][] = [
  [9.35, 48.55, 58, 52, 1], [11.6, 49.35, 52, 46, 0.86], [8.1, 47.25, 60, 38, 0.62], [10.9, 47.95, 55, 44, 0.74],
  [13.9, 48.2, 50, 41, 0.7], [9.9, 51.0, 48, 36, 0.48], [15.3, 47.15, 57, 33, 0.45],
];
const RAD = Math.PI / 180;
export const offset = (lon: number, lat: number, km: number, deg: number): [number, number] =>
  [lon + Math.sin(deg * RAD) * km / 111 / Math.cos(lat * RAD), lat + Math.cos(deg * RAD) * km / 111];
export const cellAt = (c: ExCell, hours: number): [number, number] => offset(c.lon, c.lat, c.kmh * hours, c.dir);

let made: { cells: ExCell[]; flashes: ExFlash[]; noise: (x: number, y: number) => number } | null = null;
export function exampleWeather() {
  if (made) return made;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  const cells = SEEDS.map(([lon, lat, dir, kmh, s]): ExCell => ({
    lon, lat, dir, kmh, s, shape: Array.from({ length: 14 }, (_, i) => [(9 + 15 * s) * (0.72 + 0.5 * rnd()), i * 360 / 14] as [number, number]),
  }));
  const flashes: ExFlash[] = [];
  for (const c of cells) for (let i = 0; i < Math.round(75 * c.s * c.s); i++) {
    const age = Math.min(59, rnd() ** 1.3 * 60), p = cellAt(c, -age / 60), r = c.s * 13;
    const [lon, lat] = offset(...offset(...p, gauss() * r, c.dir), gauss() * r, c.dir + 90);
    flashes.push({ lon, lat, age });
  }
  flashes.sort((a, b) => b.age - a.age);
  const W = 64, H = 40, nz = Array.from({ length: W * H }, rnd);
  const n1 = (x: number, y: number) => {
    x = ((x % 62) + 62) % 62; y = ((y % 38) + 38) % 38;
    const i = x | 0, j = y | 0, f = x - i, g = y - j, o = j * W + i;
    return (nz[o] * (1 - f) + nz[o + 1] * f) * (1 - g) + (nz[o + W] * (1 - f) + nz[o + W + 1] * f) * g;
  };
  made = { cells, flashes, noise: (x, y) => n1(x * 0.1, y * 0.1) * 0.6 + n1(x * 0.27 + 9, y * 0.27 + 5) * 0.4 };
  return made;
}

/** The invented field of a map `minutes` from now, in the unit of its scale. `height` = terrain in m, when known (new snow). */
export function exampleField(id: WkId, minutes: number, height: ((lon: number, lat: number) => number | null) | null): Field | null {
  if (id !== 'thunder' && id !== 'lpi' && id !== 'rot' && id !== 'hail' && id !== 'poh' && id !== 'snowf') return null;
  const { cells, noise } = exampleWeather();
  const at = cells.map((c) => { const [lon, lat] = cellAt(c, minutes / 60); return { lon, lat, s: c.s, d: c.dir * RAD }; });
  return (lon, lat) => {
    const n = noise(lon * 40, lat * 48);
    if (id === 'snowf') {
      const h = height?.(lon, lat) ?? Math.max(0, 1900 - Math.abs(lat - 47) * 1300);
      return Math.max(0, Math.min(1, (h - 450 - minutes) / 1500)) * (0.25 + 1.1 * n) * (minutes / 60 + 1) * 10;
    }
    let th = 0, lp = 0, ro = 0, ha = 0;
    for (const q of at) {
      const X = (lon - q.lon) * 40 * Math.cos(lat * RAD) * 1.12, Y = (q.lat - lat) * 40;
      const u = X * Math.sin(q.d) - Y * Math.cos(q.d), v = X * Math.cos(q.d) + Y * Math.sin(q.d), r2 = u * u * 0.45 + v * v;
      if (r2 > 9000) continue;
      th = Math.max(th, q.s * Math.exp(-r2 / 900));
      lp += q.s * q.s * Math.exp(-r2 / 70);
      if (q.s > 0.7) ro = Math.max(ro, (q.s - 0.35) * 1.45 * Math.exp(-r2 / 45));
      if (q.s > 0.6 && u < 6 && u > -46) ha = Math.max(ha, q.s * Math.exp(-v * v / 9) * (u < 0 ? 1 + u / 60 : 1 - u / 7));
    }
    const c01 = (x: number) => Math.max(0, Math.min(1, x));
    return id === 'thunder' ? c01(th * (0.62 + 0.75 * n)) * 98 : id === 'lpi' ? c01(lp * (0.25 + 1.1 * n)) * 27
      : id === 'rot' ? c01(ro * (0.6 + 0.7 * n)) * 98 : c01(ha * (0.3 + 1.15 * n)) * (id === 'poh' ? 98 : 5.4);
  };
}
