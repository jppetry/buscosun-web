/**
 * Vertical section — where to cut. Six known sections with fixed lines; for any other place the line is laid from the terrain:
 * across the valley (over the highest summit near by, the place and a height on the other side) and along it; over flat land straight.
 */
import type { GeoPoint } from '../../threed/sectionGeometry';
import { lineLengthMeters } from '../../threed/sectionGeometry';
import type { Location } from '../../types';
import type { Spot, SpotKind } from './field';

export type Dir = 'quer' | 'laengs';
type Known = { pts: [number, number][]; label: string; /** name, kind, position on the line, height */ spots: [string, SpotKind, number, number][] };
export interface KnownPlace { id: string; loc: Location; sub: string; quer: Known; laengs: Known; main?: string; low?: string; /** Small outline: 30 heights, base 36. */ mini: string }

const k = (id: string, loc: Location, sub: string, mini: string, quer: Known, laengs: Known, main?: string, low?: string): KnownPlace => ({ id, loc, sub, mini, quer, laengs, main, low });
export const KNOWN: readonly KnownPlace[] = [
  k('innsbruck', { name: 'Innsbruck', lat: 47.2692, lon: 11.4041, country: 'AT' }, 'Nordkette und Patscherkofel', 'zriplqvohb63000025567afnuqjnst',
    { label: 'Quer zum Tal', pts: [[47.352, 11.372], [47.3125, 11.3836], [47.266, 11.4], [47.2087, 11.4606], [47.178, 11.492]], spots: [['Hafelekarspitze', 'p', 0.2033, 2334], ['Innsbruck', 't', 0.4456, 574], ['Lans', 't', 0.6289, 867], ['Patscherkofel', 'p', 0.8106, 2246]] },
    { label: 'Durch das Inntal', pts: [[47.262, 11.2], [47.268, 11.39], [47.285, 11.505], [47.325, 11.66]], spots: [['Kranebitten', 't', 0.2757, 636], ['Innsbruck', 't', 0.4056, 574], ['Hall in Tirol', 't', 0.6517, 574], ['Terfens', 't', 0.9642, 565]] }, 'Patscherkofel', 'Innsbruck'),
  k('zugspitze', { name: 'Zugspitze', lat: 47.4211, lon: 10.9853, country: 'DE' }, 'Garmisch bis Ehrwald', '9742000121339imimqzxngb754447d',
    { label: 'Garmisch bis Ehrwald', pts: [[47.52, 11.135], [47.4917, 11.0955], [47.4211, 10.9853], [47.402, 10.92], [47.385, 10.86]], spots: [['Garmisch', 't', 0.163, 708], ['Waxenstein', 'p', 0.454, 2276], ['Zugspitze', 'p', 0.6072, 2962], ['Ehrwald', 't', 0.816, 994]] },
    { label: 'Nord nach Süd', pts: [[47.5, 10.93], [47.4211, 10.9853], [47.345, 11.04]], spots: [['Griesen', 't', 0.1384, 822], ['Hohes Egg', 'p', 0.4373, 1626], ['Zugspitze', 'p', 0.507, 2962]] }),
  k('feldberg', { name: 'Feldberg', lat: 47.874, lon: 8.0046, country: 'DE' }, 'Freiburg bis Schluchsee', '00011398eciqojgfjkwzxvtuslkjjk',
    { label: 'Freiburg bis Schluchsee', pts: [[48.02, 7.8], [47.9945, 7.852], [47.9117, 7.8984], [47.874, 8.0046], [47.815, 8.178]], spots: [['Freiburg', 't', 0.119, 278], ['Schauinsland', 'p', 0.3844, 1284], ['Feldberg', 'p', 0.6184, 1494], ['Schluchsee', 't', 0.9935, 952]] },
    { label: 'Nord nach Süd', pts: [[47.97, 8.06], [47.874, 8.0046], [47.775, 7.95]], spots: [['Feldberg', 'p', 0.4958, 1494], ['Brandenberg', 't', 0.6906, 968]] }),
  k('gotthard', { name: 'Gotthard', lat: 46.5565, lon: 8.566, country: 'CH' }, 'Andermatt bis Airolo', '05778ikfcgkturuzuupqnh85bgions',
    { label: 'Über den Pass', pts: [[46.7, 8.6], [46.636, 8.594], [46.5565, 8.566], [46.5285, 8.608], [46.48, 8.66]], spots: [['Göschenen', 't', 0.1334, 1111], ['Andermatt', 't', 0.2681, 1447], ['Gotthardpass', 's', 0.5858, 2106], ['Airolo', 't', 0.7544, 1175]] },
    { label: 'West nach Ost', pts: [[46.575, 8.4], [46.5565, 8.566], [46.545, 8.74]], spots: [['Furkapass', 's', 0.0453, 2429], ['Gotthardpass', 's', 0.4745, 2106], ['Motta', 'p', 0.8301, 2116]] }, 'Gotthardpass'),
  k('brocken', { name: 'Brocken', lat: 51.7991, lon: 10.6156, country: 'DE' }, 'Quer durch den Harz', '101375cdcdgjrwzupighhfccdccb9c',
    { label: 'Nord nach Süd', pts: [[51.9, 10.52], [51.7991, 10.6156], [51.68, 10.72]], spots: [['Brocken', 'p', 0.4624, 1141], ['Schierke', 't', 0.6343, 617], ['Sorge', 't', 0.9294, 488]] },
    { label: 'West nach Ost', pts: [[51.765, 10.42], [51.7991, 10.6156], [51.84, 10.8]], spots: [['Bruchberg', 'p', 0.1894, 927], ['Brocken', 'p', 0.5097, 1141], ['Wernigerode', 't', 0.9599, 240]] }),
  k('hamburg', { name: 'Hamburg', lat: 53.5503, lon: 10.0007, country: 'DE' }, 'Flachland an der Elbe', '112221212221221101000001000100',
    { label: 'Nord nach Süd', pts: [[53.66, 9.9], [53.55, 9.99], [53.43, 10.09]], spots: [['Schnelsen', 't', 0.0984, 15], ['Hamburg', 't', 0.4884, 6], ['Over', 't', 0.9973, -1]] },
    { label: 'Entlang der Elbe', pts: [[53.6, 9.7], [53.545, 9.95], [53.43, 10.25]], spots: [['Rissen', 't', 0.0991, 25], ['Altona', 't', 0.4033, 32], ['Veddel', 't', 0.5514, 4], ['Neuengamme', 't', 0.9562, 0]] }, undefined, 'Hamburg'),
];
export const toPoints = (p: readonly (readonly [number, number])[]): GeoPoint[] => p.map(([lat, lon]) => ({ lat, lon }));
export const knownSpots = (q: Known): Spot[] => q.spots.map(([n, t, x, e]) => ({ n, t, x, z: e, e, town: t === 't' }));

const KM = 111.32, rad = Math.PI / 180;
const kmTo = (a: GeoPoint, b: GeoPoint) => Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(a.lat * rad)) * KM;
const go = (a: GeoPoint, bearing: number, km: number): GeoPoint => ({ lat: a.lat + (km * Math.cos(bearing * rad)) / KM, lon: a.lon + (km * Math.sin(bearing * rad)) / (KM * Math.cos(a.lat * rad)) });
export const bearing = (a: GeoPoint, b: GeoPoint) => (Math.atan2((b.lon - a.lon) * Math.cos(a.lat * rad), b.lat - a.lat) / rad + 360) % 360;
const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** The known section of a place: the same name near by, or a point right beside it. */
export function knownFor(l: Location): KnownPlace | null {
  const first = l.name.split(',')[0].trim().toLowerCase();
  return KNOWN.find((p) => { const km = kmTo(l, p.loc); return km < 1.5 || (km < 15 && first === p.loc.name.toLowerCase()); }) ?? null;
}

/** How far around the place the terrain is searched (km), and where the relief counts as flat (m). */
export const SEARCH_KM = 12, FLAT_M = 180;
const ROSE = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
export const compass = (deg: number) => ROSE[Math.round(deg / 45) % 8];

export interface Laid { pts: GeoPoint[]; label: string; /** The place is itself a height. */ summit: boolean }
/** Start in the north (or in the west), so that the picture reads like a map. */
function orient(p: GeoPoint[]): GeoPoint[] { const a = p[0], b = p[p.length - 1], ns = (b.lat - a.lat) * KM, we = (b.lon - a.lon) * KM * Math.cos(a.lat * rad); return (Math.abs(ns) >= Math.abs(we) ? ns > 0 : we < 0) ? [...p].reverse() : p; }
const label = (p: GeoPoint[]) => { const b = bearing(p[0], p[p.length - 1]); return `${compass((b + 180) % 360)} nach ${compass(b)}`; };
const laid = (p: GeoPoint[], summit: boolean): Laid => { const o = orient(p); return { pts: o.map((q) => ({ lat: Math.round(q.lat * 1e4) / 1e4, lon: Math.round(q.lon * 1e4) / 1e4 })), label: label(o), summit }; };

/** Lays both lines through a place. `h(lon, lat)` = terrain height (m), NaN = no data. */
export function layLines(at: GeoPoint, h: (lon: number, lat: number) => number): Record<Dir, Laid> {
  const h0 = h(at.lon, at.lat), here = Number.isFinite(h0) ? h0 : 0;
  const pts: { p: GeoPoint; km: number; b: number; z: number }[] = [];
  for (let b = 0; b < 360; b += 4) for (let km = 0.6; km <= SEARCH_KM; km += 0.3) { const p = go(at, b, km), z = h(p.lon, p.lat); if (Number.isFinite(z)) pts.push({ p, km, b, z }); }
  const zs = pts.map((q) => q.z), hi = Math.max(here, ...zs), lo = Math.min(here, ...zs);
  const straight = (b: number) => laid([go(at, b, 13), at, go(at, b + 180, 13)], false);
  if (!pts.length || hi - lo < FLAT_M) return { quer: straight(0), laengs: straight(270) };
  // A height counts from 2 km on; the farther away, the less (40 m per km), so that the line stays short.
  const near = pts.filter((q) => q.km < 2.5), summit = near.length > 0 && near.filter((q) => q.z < here).length > near.length * 0.93 && here - lo > FLAT_M;
  const worth = (q: { z: number; km: number }) => (summit ? here - q.z : q.z - here) - 40 * q.km;
  const far = pts.filter((q) => q.km >= 2);
  const best = (list: typeof pts) => list.reduce<(typeof pts)[number] | null>((a, q) => (!a || worth(q) > worth(a) ? q : a), null);
  const one = best(far) ?? pts[0], two = best(far.filter((q) => apart(q.b, one.b) >= 125)) ?? { p: go(at, one.b + 180, 8), km: 8, b: (one.b + 180) % 360, z: here };
  const leg = (q: { p: GeoPoint; km: number; b: number }) => [go(at, q.b, Math.min(SEARCH_KM + 2, q.km + 2.6)), q.p];
  const quer = laid([...leg(one), at, ...leg(two).reverse()], summit);
  // Along: each side follows the direction whose highest point stays lowest (valley) or whose mean stays highest (ridge).
  const axis = bearing(quer.pts[0], quer.pts[quer.pts.length - 1]);
  const side = (mid: number) => {
    let b = mid, score = -Infinity;
    for (let a = -48; a <= 48; a += 4) { const q = pts.filter((v) => apart(v.b, mid + a) < 2.5); if (!q.length) continue; const s = (summit ? q.reduce((m, v) => m + v.z, 0) / q.length : -Math.max(...q.map((v) => v.z))) - Math.abs(a) * 2; if (s > score) { score = s; b = mid + a; } }
    return b;
  };
  return { quer, laengs: laid([go(at, side(axis + 90), 11), at, go(at, side(axis - 90), 11)], summit) };
}

// ---------- names on the line
export interface Named { n: string; kind: 'p' | 's' | 't'; rank: number; lat: number; lon: number; e: number | null }
/** Nearest position on the line: share of the length and distance (km). */
export function onLine(p: GeoPoint, pts: GeoPoint[]): { x: number; off: number } {
  const c = Math.cos(pts[0].lat * rad), total = lineLengthMeters(pts) / 1000;
  let best = { x: 0, off: Infinity }, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1].lon * c, ay = pts[i - 1].lat, bx = pts[i].lon * c, by = pts[i].lat, l2 = (bx - ax) ** 2 + (by - ay) ** 2, km = lineLengthMeters([pts[i - 1], pts[i]]) / 1000;
    const t = l2 ? Math.max(0, Math.min(1, ((p.lon * c - ax) * (bx - ax) + (p.lat - ay) * (by - ay)) / l2)) : 0, off = Math.hypot(ax + t * (bx - ax) - p.lon * c, ay + t * (by - ay) - p.lat) * KM;
    if (off < best.off) best = { x: total ? (run + t * km) / total : 0, off };
    run += km;
  }
  return best;
}
/**
 * Picks the names for a line: the place itself, then summits and passes that really stand on it (their height agrees with the drawn
 * terrain), then settlements. At most `max`, with room between them.
 */
export function pickSpots(names: readonly Named[], pts: GeoPoint[], ter: number[], place: { name: string; at: GeoPoint; summit: boolean } | null, max = 5): Spot[] {
  const n = ter.length, out: Spot[] = [], km = lineLengthMeters(pts) / 1000;
  const top = (x: number) => { const i = Math.round(x * (n - 1)); let b = i; for (let j = Math.max(0, i - 9); j <= Math.min(n - 1, i + 9); j++) if (ter[j] > ter[b]) b = j; return b; };
  const free = (x: number, gap: number) => out.every((s) => Math.abs(s.x - x) >= gap);
  const high = names.filter((q) => q.kind !== 't').map((q) => { const o = onLine(q, pts), i = q.kind === 'p' ? top(o.x) : Math.round(o.x * (n - 1)); return { q, o, i, z: ter[i], e: q.e ?? ter[i] }; })
    .filter((c) => c.o.off < Math.min(0.9, 0.2 + km * 0.03) && c.o.x > 0.01 && c.o.x < 0.99 && Math.abs(c.z - c.e) < 160).sort((a, b) => b.e - a.e);
  if (place) {
    const x = onLine(place.at, pts).x, same = (q: Named) => q.n.toLowerCase() === place.name.toLowerCase();
    const own = high.find((c) => same(c.q)), town = names.some((q) => q.kind === 't' && same(q) && onLine(q, pts).off < 5);
    if (own) out.push({ n: own.q.n, t: own.q.kind, x: own.i / (n - 1), z: own.z, e: Math.round(own.e) });
    else { const i = place.summit && !town ? top(x) : Math.round(x * (n - 1)); out.push({ n: place.name, t: place.summit && !town ? 'p' : 't', x: i / (n - 1), z: ter[i], e: ter[i], town }); }
  }
  let peaks = 0;
  for (const c of high) { const x = c.i / (n - 1); if (peaks >= 2 || out.length >= max) break; if (out.some((s) => s.n === c.q.n) || !free(x, 0.1)) continue; out.push({ n: c.q.n, t: c.q.kind as SpotKind, x, z: c.z, e: Math.round(c.e) }); peaks++; }
  const towns = names.filter((q) => q.kind === 't').map((q) => ({ q, o: onLine(q, pts) })).filter((c) => c.o.off < 1.6 && c.o.x > 0.02 && c.o.x < 0.98).sort((a, b) => a.q.rank - b.q.rank || a.o.off - b.o.off);
  let settled = out.filter((s) => s.t === 't').length;
  for (const { q, o } of towns) { if (settled >= 3 || out.length >= max) break; if (out.some((s) => s.n === q.n) || !free(o.x, 0.13)) continue; const z = ter[Math.round(o.x * (n - 1))]; out.push({ n: q.n, t: 't', x: o.x, z, e: z, town: true }); settled++; }
  // Hilly, but no name for a height (or for the valley): the highest (lowest) point of the line speaks.
  const hi = ter.indexOf(Math.max(...ter)), lo = ter.indexOf(Math.min(...ter));
  if (ter[hi] - ter[lo] >= FLAT_M) {
    if (!out.some((s) => s.t === 'p' || s.t === 's')) out.push({ n: 'Höchster Punkt', t: 'x', x: hi / (n - 1), z: ter[hi], e: ter[hi] });
    if (!out.some((s) => s.t === 't')) out.push({ n: 'Tiefster Punkt', t: 'x', x: lo / (n - 1), z: ter[lo], e: ter[lo] });
  } else {
    if (!out.length) out.push({ n: 'Mitte der Linie', t: 'x', x: 0.5, z: ter[n >> 1], e: ter[n >> 1] });
    if (!out.some((s) => s.t === 'p' || s.t === 's')) out.push(...airSpots(ter));
  }
  return out;
}
/** Flat land has no summit to compare with: two heights in the free air take its part. */
export const airSpots = (ter: number[]): Spot[] => { const base = Math.round(Math.min(...ter) / 100) * 100; return [1000, 500].map((up) => ({ n: `${(base + up).toLocaleString('de-DE')} m Höhe`, t: 'h' as const, x: 0.5, z: base + up, e: base + up })); };
/** Which height and which place below the sentence compares. */
export function mainAndLow(spots: Spot[], main?: string, low?: string, place?: string): { main: Spot; low: Spot } {
  const up = [...spots].sort((a, b) => b.e - a.e), m = spots.find((s) => s.n === main) ?? up.find((s) => s.t !== 't') ?? up[0], rest = up.filter((s) => s !== m && s.t !== 'h');
  const own = rest.find((s) => s.n === place && s.t === 't' && s.e < m.e - 100);
  return { main: m, low: spots.find((s) => s.n === low) ?? own ?? rest.filter((s) => s.t === 't').pop() ?? rest.pop() ?? m };
}
