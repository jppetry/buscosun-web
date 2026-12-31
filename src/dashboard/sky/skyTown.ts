/**
 * The real place for the sky picture (audit/dashboard.md §15): footprints, churches, woods, water and roads from OpenStreetMap
 * (vector tiles of OpenFreeMap, the same the map uses) on the real ground, in metres around the place: x east, y north, z above
 * the place. Seen from the north, because the picture looks south. Heights that OSM does not know are set, see `houseHeight`.
 */
import { loadElevationLookup } from '../../fusion/elevation';
import { readTile, type VtLayer } from './mvt';

/** Camera: metres north of the place, metres above it; nearest and farthest ground drawn. */
export const CAM_D = 900, CAM_UP = 85, NEAR = 560, FAR = 1750;
/** The picture may turn aside by this much (m) to take in the churches. */
export const ASIDE = 220;
/** … and step back north by this much when a landmark would otherwise stand too close or behind the viewer. */
export const BACK = 300;
const PLANET = 'https://tiles.openfreemap.org/planet', Z = 14, DEM_Z = 13, MAX_TILES = 6, MAX_HOUSES = 5000;
const LAYERS = ['building', 'poi', 'water', 'waterway', 'landcover', 'landuse', 'transportation'] as const;

export type HouseKind = 'house' | 'flat' | 'church' | 'tower';
export interface House {
  x: number; y: number; kind: HouseKind; colour: string | null;
  /** Height above ground (m), roof included, and height of its foot. */
  h: number; foot: number;
  /** Direction of the long side (unit vector), half length, half width. */
  ux: number; uy: number; a: number; b: number;
  ring: number[];
  /** Belongs to a church: stone, no rows of windows. */
  stone?: boolean;
  /** 0…1, fixed per house: colours and small differences. */
  r: number;
}
export type AreaKind = 'town' | 'grass' | 'field' | 'wood' | 'sand' | 'rock' | 'ice' | 'water';
export interface Town {
  houses: House[]; areas: Array<{ kind: AreaKind; rings: number[][] }>; ways: Array<{ kind: 'road' | 'rail' | 'river'; w: number; line: number[] }>;
  z: (x: number, y: number) => number; half: number;
  /** Height of the place above the sea (m). */
  alt: number;
}

export const ringArea = (r: number[]): number => { let s = 0; for (let i = 0; i < r.length - 3; i += 2) s += r[i] * r[i + 3] - r[i + 2] * r[i + 1]; return s / 2; };
/** Tall relief is flattened softly, so that a slope beside the place does not cover the mountains behind it. */
export const soften = (dz: number): number => Math.sign(dz) * 45 * Math.log1p(Math.abs(dz) / 45);
const hash = (x: number, y: number) => { const s = Math.sin(Math.round(x) * 12.9898 + Math.round(y) * 78.233) * 43758.5453; return s - Math.floor(s); };

/** OSM knows few heights; the tiles then say 5 m. Set: garages 3 m, houses 7–11 m, larger buildings 9–13 m. */
export function houseHeight(tile: number, area: number, r: number): number {
  if (tile !== 5) return Math.min(170, Math.max(2.5, tile));
  return area < 45 ? 3 : area < 400 ? 7 + r * 4 : 9 + r * 4;
}

export function toHouse(ring: number[], tileH: number, colour: string | null): House | null {
  const area = Math.abs(ringArea(ring)), n = ring.length;
  if (area < 18 || n < 8) return null;
  let ux = 1, uy = 0, best = 0;
  for (let i = 0; i < n - 3; i += 2) { const dx = ring[i + 2] - ring[i], dy = ring[i + 3] - ring[i + 1], l = Math.hypot(dx, dy); if (l > best) { best = l; ux = dx / l; uy = dy / l; } }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (let i = 0; i < n; i += 2) { const p = ring[i] * ux + ring[i + 1] * uy, q = ring[i + 1] * ux - ring[i] * uy; a0 = Math.min(a0, p); a1 = Math.max(a1, p); b0 = Math.min(b0, q); b1 = Math.max(b1, q); }
  const p = (a0 + a1) / 2, q = (b0 + b1) / 2, x = p * ux - q * uy, y = p * uy + q * ux, r = hash(x, y);
  let a = (a1 - a0) / 2, b = (b1 - b0) / 2;
  if (b > a) { [a, b] = [b, a]; [ux, uy] = [-uy, ux]; }
  const h = houseHeight(tileH, area, r);
  return { x, y, ux, uy, a, b, h, foot: 0, r, ring, colour, kind: area > 1100 || area < 45 || b > 13 || h > 24 || area / (4 * a * b) < 0.6 ? 'flat' : 'house' };
}

/** A church gets its tower: the slim high part OSM knows, otherwise one at the west end (set). */
export function addChurch(houses: House[], x: number, y: number): void {
  let c: House | null = null, best = 45;
  for (const h of houses) {
    if (Math.abs(h.x - x) > 60 || Math.abs(h.y - y) > 60 || h.a * h.b < 18) continue;
    const d = Math.hypot(h.x - x, h.y - y) - Math.sqrt(h.a * h.b);
    if (d < best) { best = d; c = h; }
  }
  if (!c || c.kind === 'church' || c.kind === 'tower') return;
  const nave = c, near = houses.filter((h) => h !== nave && h.b < (h.h > 90 ? 18 : 9) && h.h > 18 && h.h > nave.h * 1.25 && Math.hypot(h.x - nave.x, h.y - nave.y) < nave.a + 20);
  if (nave.b < 9 && nave.a < 9 && nave.h > 18) { nave.kind = 'tower'; return; }
  const great = near.some((t) => t.h > 60), rim = great ? 14 : 2;
  for (const p of houses) {
    const dx = p.x - nave.x, dy = p.y - nave.y;
    if (p !== nave && Math.abs(dx * nave.ux + dy * nave.uy) < nave.a + rim && Math.abs(dy * nave.ux - dx * nave.uy) < nave.b + rim && (!great || p.h > 18 || p.a < nave.a / 3)) { p.stone = true; p.colour = great ? '#a8a296' : nave.colour; }
  }
  nave.kind = 'church';
  if (nave.b > 16) nave.b = 16;
  nave.h = Math.max(nave.h, Math.min(24, 6 + nave.b * 1.1));
  if (great) { nave.colour = '#a8a296'; nave.r = 0; } // a cathedral: stone and slate
  if (near.length) { for (const t of near) { t.kind = 'tower'; t.r = nave.r; t.colour = nave.colour ?? t.colour; t.b = Math.min(t.b, 11); t.a = Math.min(t.a, 11); } return; }
  const west = nave.ux > 0 ? -1 : 1, s = Math.min(4.5, 1.6 + nave.b * 0.3), k = west * (nave.a - s * 0.6), big = 4 * nave.a * nave.b;
  houses.push({ ...nave, kind: 'tower', x: nave.x + nave.ux * k, y: nave.y + nave.uy * k, a: s, b: s, h: Math.min(62, Math.max(nave.h + 5, 14 + Math.sqrt(big) * 1.25)), ring: [] });
}

/** How far north the viewer steps back (m) so that the towers of the place stand in the picture. Stays where it is when nothing is gained. */
export function stepBack(houses: readonly House[], half: number): number {
  const towers = houses.filter((h) => h.kind === 'tower' && h.h > 14);
  let out = 0, best = -1;
  for (let y0 = 0; y0 <= BACK; y0 += 25) {
    const v = towers.reduce((s, h) => { const d = CAM_D + y0 - h.y; return s + (Math.abs(h.x) < (half * d) / FAR + ASIDE / 2 ? (h.h ** 1.6 / d) * Math.max(0, Math.min(1, (d - 590) / 60)) : 0); }, 0) * (1 - (0.2 * y0) / BACK);
    if (v > best + 1e-9) { best = v; out = y0; }
  }
  return out;
}

const COVER: Record<string, AreaKind> = { grass: 'grass', farmland: 'field', wood: 'wood', sand: 'sand', rock: 'rock', ice: 'ice', wetland: 'grass' };
const ROAD: Record<string, number> = { motorway: 14, trunk: 11, primary: 9, secondary: 8, tertiary: 7, minor: 5.5, service: 3.5, busway: 5 };

export interface TileAt { x: number; y: number; layers: Record<string, VtLayer> }
/** Pure: everything in the picture from the tiles read. */
export function buildTown(lat: number, lon: number, tiles: TileAt[], z: Town['z'], half: number, alt = 0): Town {
  const [X0, Y0] = tileXY(lat, lon), M = tileMetres(lat), town: Town = { houses: [], areas: [], ways: [], z, half: half + ASIDE, alt }, churches: Array<[number, number]> = [];
  for (const t of tiles) {
    const local = (g: number[], e: number) => { const o = new Array<number>(g.length); for (let i = 0; i < g.length; i += 2) { o[i] = (t.x + g[i] / e - X0) * M; o[i + 1] = (Y0 - t.y - g[i + 1] / e) * M; } return o; };
    const each = (name: string, f: (tags: Record<string, unknown>, geom: () => number[][], type: number) => void) => { const l = t.layers[name]; l?.features.forEach((q) => f(q.tags, () => q.geom.map((g) => local(g, l.extent)), q.type)); };
    each('building', (tags, geom, type) => {
      if (type !== 3 || tags.hide_3d) return;
      for (const r of geom()) {
        if (ringArea(r) >= 0) continue; // y points north here: outlines run clockwise, courtyards the other way
        const h = toHouse(r, Number(tags.render_height ?? 5), typeof tags.colour === 'string' ? tags.colour : null);
        if (!h) continue;
        const u = h.x / M + X0 - t.x, v = Y0 - h.y / M - t.y, d = CAM_D - h.y;
        if (u < 0 || u >= 1 || v < 0 || v >= 1 || d < NEAR - BACK || d > FAR || Math.abs(h.x) > (half * (d + BACK)) / FAR + 30 + ASIDE) continue; // borders: the neighbour tile has it too
        town.houses.push(h);
      }
    });
    each('poi', (tags, geom) => { if (tags.class === 'place_of_worship' && tags.subclass === 'christian') { const g = geom()[0]; churches.push([g[0], g[1]]); } });
    each('landuse', (tags, geom, type) => { if (type === 3 && /residential|commercial|industrial|retail|railway|school|hospital|university/.test(String(tags.class))) town.areas.push({ kind: 'town', rings: geom() }); });
    each('landcover', (tags, geom, type) => { const kind = COVER[String(tags.class)]; if (type === 3 && kind) town.areas.push({ kind, rings: geom() }); });
    each('water', (tags, geom, type) => { if (type === 3 && tags.class !== 'swimming_pool' && tags.brunnel !== 'tunnel') town.areas.push({ kind: 'water', rings: geom() }); });
    each('waterway', (tags, geom) => { if (tags.brunnel !== 'tunnel' && /river|canal|stream/.test(String(tags.class))) for (const line of geom()) town.ways.push({ kind: 'river', w: tags.class === 'stream' ? 2.5 : 8, line }); });
    each('transportation', (tags, geom, type) => {
      const w = ROAD[String(tags.class)], rail = tags.class === 'rail';
      if (type === 2 && tags.brunnel !== 'tunnel' && (w || rail)) for (const line of geom()) town.ways.push({ kind: rail ? 'rail' : 'road', w: w ?? 4, line });
    });
  }
  if (town.houses.length > MAX_HOUSES) town.houses = town.houses.sort((p, q) => q.a * q.b * q.h - p.a * p.b * p.h).slice(0, MAX_HOUSES);
  for (const [x, y] of churches) addChurch(town.houses, x, y);
  const back = stepBack(town.houses, half);
  if (back) {
    const move = (r: number[]) => { for (let i = 1; i < r.length; i += 2) r[i] -= back; };
    for (const h of town.houses) { h.y -= back; move(h.ring); }
    for (const a of town.areas) a.rings.forEach(move);
    for (const q of town.ways) move(q.line);
    town.z = (x, y) => z(x, y + back);
  }
  town.houses = town.houses.filter((h) => CAM_D - h.y >= NEAR && CAM_D - h.y <= FAR);
  for (const h of town.houses) h.foot = town.z(h.x, h.y);
  town.houses.sort((p, q) => p.y - q.y); // far (south) first
  return town;
}

export function tileXY(lat: number, lon: number): [number, number] { const n = 2 ** Z; return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n]; }
export const tileMetres = (lat: number): number => (40_075_016.7 * Math.cos((lat * Math.PI) / 180)) / 2 ** Z;

const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });
let template: Promise<string> | null = null;
const tileUrl = () => (template ??= fetch(PLANET).then((r) => { if (!r.ok) throw new Error(`tiles ${r.status}`); return r.json() as Promise<{ tiles: string[] }>; }).then((j) => j.tiles[0]).catch((e) => { template = null; throw e; }));

/** `span` = half the width of the picture at its far edge, in metres. Throws when the buildings cannot be loaded. */
export async function loadTown(lat: number, lon: number, span: number, signal: AbortSignal): Promise<Town> {
  const half = span + ASIDE, url = await tileUrl(), M = tileMetres(lat), [X, Y] = tileXY(lat, lon), want: Array<[number, number, number]> = [];
  for (let x = Math.floor(X - half / M); x <= Math.floor(X + half / M); x++) for (let y = Math.floor(Y - (CAM_D - NEAR + BACK) / M); y <= Math.floor(Y + (FAR - CAM_D) / M); y++) want.push([x, y, Math.hypot(x + 0.5 - X, y + 0.5 - Y)]);
  want.sort((a, b) => a[2] - b[2]);
  const dLat = 1 / 111_320, dLon = dLat / Math.cos((lat * Math.PI) / 180);
  const dem = loadElevationLookup({ latMin: lat - (FAR - CAM_D) * dLat, latMax: lat + (CAM_D + BACK) * dLat, lngMin: lon - half * dLon, lngMax: lon + half * dLon }, DEM_Z, signal);
  const load = Promise.all(want.slice(0, MAX_TILES).map(async ([x, y], i) => {
    try {
      const r = await fetch(url.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal, priority: 'low' });
      if (r.status === 204) return { x, y, buf: new ArrayBuffer(0) };
      if (!r.ok) throw new Error(`tile ${r.status}`);
      return { x, y, buf: await r.arrayBuffer() };
    } catch (e) { if (i === 0 || signal.aborted) throw e; return null; } // a missing edge tile leaves a meadow there, a missing centre has no picture
  }));
  const [grid, bufs] = await Promise.all([dem, load]), zero = grid.sample(lon, lat);
  if (!Number.isFinite(zero)) throw new Error('no ground heights');
  const z = (x: number, y: number) => { const v = grid.sample(lon + x * dLon, lat + y * dLat); return Number.isFinite(v) ? soften(v - zero) : 0; };
  const tiles: TileAt[] = [];
  for (const b of bufs) { if (!b) continue; await pause(); signal.throwIfAborted(); tiles.push({ x: b.x, y: b.y, layers: readTile(b.buf, LAYERS) }); }
  await pause();
  return buildTown(lat, lon, tiles, z, span, zero);
}
