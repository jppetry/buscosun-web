/**
 * Phase R250 (`audit/radar-250m.md` §5 R250-4) — switches and geometry of the 250-m tiles for Germany on the client.
 *
 * Pure (no DOM, no maplibre): the verifier reads it headless. With the switch off, `MapView` draws exactly as before
 * Phase R250 (the three native 1-km layers of Phase HD); with it on (the default since Phase HDR), the RV ANALYSES (measured frames — now and the
 * look-back, never the extrapolation) are drawn from the 250-m tiles of the mirror, or their 500-m overview, as fine as
 * the screen can show (`radarFineLevel`) once the tiles are loaded; the 1-km DE layer stays underneath as the named fallback (progressive: it shows
 * first, the tiles replace it per slot as they arrive).
 *
 *   `?hd250=1` on · `?hd250=0` off (beats the store) · else `localStorage.radarhd250` · else `RADAR_HD250_DEFAULT_ON`.
 */

import { de1200Node } from '../sources/radolanGeo';
import { warpMeshFromProjection } from './quadWarpMesh';
import { HD250_TILES_X, HD250_TILES_Y, HD250_TILE_W, HD250_TILE_H, HD500_TILES_X, HD500_TILES_Y, hd250TileFile, hd500TileFile } from '../sources/radarHd250';
import type { QuadCorners } from './RainLayer';

/**
 * Phase HDR (`audit/hd-radar.md` §9, Jan 04.11.2026): the 250-m tiles are ON by default (the mirror composes
 * them from the DWD HX composite, `RADAR_HD250_SRC`). `?hd250=0` is the hard off; the switch „1 km" in the layer panel
 * (`setRadarHd250Pref`, kept in `localStorage.radarhd250` and in the share link as `hd250=0`) or the store turn them off.
 * History: default on from zoom 9 (E-R250-1, 09.10.), off unless asked for (Phase RA-250, Jan 13.10.), on again (HDR).
 */
export const RADAR_HD250_DEFAULT_ON = true;
/**
 * Jan 11.11.2026: the 250-m picture is not mature yet — the radar stays on 1 km for everyone and the switch
 * „1 km | 250 m“ is hidden. `false` overrides the default, `localStorage.radarhd250` and `?hd250=1`; `true` = as before.
 */
export const RADAR_HD250_OFFERED = false;
export const RADAR_HD250_STORE_KEY = 'radarhd250';
export const RADAR_HD250_QUERY_KEY = 'hd250';
/** Cell width (m) of the picture shown for Germany: the 1-km layer, the 500-m overview or the 250-m tiles. */
export type RadarFineLevel = 1000 | 500 | 250;
/** Zooming out keeps the finer level this many zoom steps longer, so nothing flips at a threshold. */
export const RADAR_FINE_HYSTERESIS = 0.15;
/** Metres per CSS pixel: MapLibre draws the world 512 px wide at zoom 0 (z9 ≈ 98 m/px at 50° N, not 196). */
export function metersPerCssPixel(lat: number, zoom: number): number {
  return (78271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}
/** Most 250-m tiles in view at a time; more ⇒ the overview. Fewer on touch devices and with up to four cores. */
export function radarFineMaxTiles(): number { return isWeakDevice() ? 6 : 12; }
const isTouch = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const isWeakDevice = (): boolean => isTouch() || (typeof navigator !== 'undefined' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);

/**
 * The level the screen can show: 1 km while a 1-km cell is at most one device pixel wide, 250 m as soon as a 500-m cell is
 * wider than one (and at most `maxTiles` tiles are in view), else 500 m. `prev` = the level so far (hysteresis).
 */
export function radarFineLevel(
  view: [number, number, number, number], lat: number, zoom: number, pixelRatio: number,
  prev?: RadarFineLevel | null, maxTiles: number = radarFineMaxTiles(),
): RadarFineLevel {
  const at = (z: number): RadarFineLevel => {
    const px = pixelRatio / metersPerCssPixel(lat, z);   // device pixels per metre
    return 1000 * px <= 1 ? 1000 : 500 * px > 1 ? 250 : 500;
  };
  let level = at(zoom);
  if (prev && prev < level) level = Math.max(prev, at(zoom + RADAR_FINE_HYSTERESIS)) as RadarFineLevel;
  return level === 250 && hd250VisibleTiles(view).length > maxTiles ? 500 : level;
}
/** Decoded tiles kept in memory (1,32 MB each): 24 slots × up to 4 visible tiles would be 127 MB — the cache holds the
 *  most recently used 40 (≈ 53 MB) and evicts the oldest; on touch devices 12 (≈ 16 MB). */
export const RADAR_HD250_CACHE_TILES = 40;
export const RADAR_HD250_CACHE_TILES_TOUCH = 12;
export function radarHd250CacheTiles(): number { return isTouch() ? RADAR_HD250_CACHE_TILES_TOUCH : RADAR_HD250_CACHE_TILES; }
/** Parallel tile fetches of one slot. */
export const RADAR_HD250_MAX_PARALLEL = 4;
/** Subdivisions of a tile's warp mesh: a quarter of the DE1200 mesh (352) at the same node spacing. */
export const HD250_TILE_WARP_N = 88;
export const radarTileWarpN = (level: RadarTileLevel): number => (level === 250 ? HD250_TILE_WARP_N : HD250_TILE_WARP_N * 2);

export function radarHd250FlagFrom(
  search: string = typeof location !== 'undefined' ? location.search : '',
  stored?: string | null,
): boolean {
  let q: string | null = null;
  try { q = new URLSearchParams(search).get('hd250'); } catch { /* broken query = no vote */ }
  if (q === '0') return false;
  if (q === '1') return true;
  let s = stored;
  if (s === undefined) {
    try { s = typeof localStorage !== 'undefined' ? localStorage.getItem('radarhd250') : null; } catch { s = null; }
  }
  if (s === '0') return false;
  if (s === '1') return true;
  return RADAR_HD250_DEFAULT_ON;
}

/**
 * Phase RA-250: the search string with the switch state written in — `hd250=1` / `hd250=0` only when the state differs
 * from `RADAR_HD250_DEFAULT_ON`, nothing when it is the default (a shared link carries the choice, not the default).
 * Other keys stay byte for byte (no re-encoding: the app's own query keeps commas and colons, `URLSearchParams.toString`
 * would turn them into `%2C`/`%3A`).
 */
export function hd250SearchWith(search: string, on: boolean): string {
  const q = search.startsWith('?') ? search.slice(1) : search;
  const kept = q.split('&').filter((p) => p !== '' && !/^hd250(=|$)/.test(p));
  if (on !== RADAR_HD250_DEFAULT_ON) kept.push(`${RADAR_HD250_QUERY_KEY}=${on ? '1' : '0'}`);
  return kept.length ? `?${kept.join('&')}` : '';
}

const HD250_PREF_EVENT = 'buscosun:radarhd250';
/**
 * Phase RA-250: the switch. Writes the store (`radarhd250` = '1' | '0'), the query of the current page (replaceState,
 * never a history entry) and tells every listener (`onRadarHd250Pref`) — the maps on the page follow without a reload.
 * No DOM (verifier) = no-op.
 */
export function setRadarHd250Pref(on: boolean): void {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(RADAR_HD250_STORE_KEY, on ? '1' : '0'); } catch { /* private mode: the page state still changes */ }
  if (typeof window === 'undefined') return;
  try {
    const { pathname, search, hash } = window.location;
    const next = hd250SearchWith(search, on);
    if (next !== search) window.history.replaceState(window.history.state, '', `${pathname}${next}${hash}`);
  } catch { /* a blocked history API must not stop the switch */ }
  try { window.dispatchEvent(new CustomEvent<boolean>(HD250_PREF_EVENT, { detail: on })); } catch { /* no CustomEvent = no listeners */ }
}
export function onRadarHd250Pref(cb: (on: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const h = (e: Event) => cb(!!(e as CustomEvent<boolean>).detail);
  window.addEventListener(HD250_PREF_EVENT, h);
  return () => window.removeEventListener(HD250_PREF_EVENT, h);
}

/**
 * The level of the German picture on screen (m) — the map publishes it, the status line and the Regenradar panel read it.
 * `forecast` = the drawn frame is the extrapolation (+5 … +120 min), 1 km by design; `null` = no DE frame.
 */
export type RadarHd250Note = RadarFineLevel | 'forecast' | null;
const HD250_NOTE_EVENT = 'buscosun:radarhd250note';
let lastHd250Note: RadarHd250Note = null;
export function publishRadarHd250Note(note: RadarHd250Note): void {
  if (note === lastHd250Note) return;
  lastHd250Note = note;
  if (typeof window === 'undefined') return;
  try { window.dispatchEvent(new CustomEvent<RadarHd250Note>(HD250_NOTE_EVENT, { detail: note })); } catch { /* no listeners */ }
}
export function currentRadarHd250Note(): RadarHd250Note { return lastHd250Note; }
export function onRadarHd250Note(cb: (note: RadarHd250Note) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const h = (e: Event) => cb((e as CustomEvent<RadarHd250Note>).detail ?? null);
  window.addEventListener(HD250_NOTE_EVENT, h);
  return () => window.removeEventListener(HD250_NOTE_EVENT, h);
}
/** The words of the note (status line, Regenradar panel). Austria and Switzerland have no finer source than 1 km. */
export function radarHd250NoteText(note: RadarHd250Note): string {
  switch (note) {
    case 250: return 'DE 250 m · AT/CH 1 km';
    case 500: return 'DE 500 m · AT/CH 1 km';
    case 1000: return '1 km';
    case 'forecast': return 'Vorhersage 1 km';
    default: return '';
  }
}

/** The two tiled levels: 4 × 4 tiles of 250 m, 2 × 2 of the 500-m overview — every tile 1100 × 1200 cells. */
export type RadarTileLevel = 250 | 500;
export interface RadarTile { level: RadarTileLevel; tx: number; ty: number; file: string; id: string }
/** Layer id of tile (tx, ty) — drawn right above the DE 1-km layer of Phase HD. */
export function hd250LayerId(tx: number, ty: number, level: RadarTileLevel = 250): string { return `precip-rain-hd${level}-${ty}${tx}`; }
const tileList = (level: RadarTileLevel, nx: number, ny: number, file: (tx: number, ty: number) => string): readonly RadarTile[] => Object.freeze(
  Array.from({ length: nx * ny }, (_, k) => {
    const tx = k % nx, ty = Math.floor(k / nx);
    return Object.freeze({ level, tx, ty, file: file(tx, ty), id: hd250LayerId(tx, ty, level) });
  }),
);
export const HD250_TILE_LIST = tileList(250, HD250_TILES_X, HD250_TILES_Y, hd250TileFile);
export const HD500_TILE_LIST = tileList(500, HD500_TILES_X, HD500_TILES_Y, hd500TileFile);
const tilesX = (level: RadarTileLevel): number => (level === 250 ? HD250_TILES_X : HD500_TILES_X);
const tilesY = (level: RadarTileLevel): number => (level === 250 ? HD250_TILES_Y : HD500_TILES_Y);

/** Exact lon/lat of the tile's grid point (u, v): its share (tx/4 … (tx+1)/4, ty/4 … (ty+1)/4; halves for 500 m) of the
 *  DE1200 footprint. */
export function hd250TileNode(tx: number, ty: number, level: RadarTileLevel = 250): (u: number, v: number) => [number, number] {
  const nx = tilesX(level), ny = tilesY(level);
  return (u, v) => de1200Node((tx + u) / nx, (ty + v) / ny);
}

const meshCache = new Map<string, Float32Array>();
/** Warp mesh of a tile ((N+1)² lon/lat pairs, uv(0,0) = NW), memoised — the RainLayer rebuilds geometry only on a new reference. */
export function hd250TileMesh(tx: number, ty: number, level: RadarTileLevel = 250): Float32Array {
  const key = hd250LayerId(tx, ty, level);
  let m = meshCache.get(key);
  if (!m) { m = warpMeshFromProjection(hd250TileNode(tx, ty, level), radarTileWarpN(level)); meshCache.set(key, m); }
  return m;
}

/** The four geo corners [NW, NE, SE, SW] of a tile (for `RainFrameData.corners`). */
export function hd250TileCorners(tx: number, ty: number, level: RadarTileLevel = 250): QuadCorners {
  const n = hd250TileNode(tx, ty, level);
  return [n(0, 0), n(1, 0), n(1, 1), n(0, 1)];
}

const bboxCache = new Map<string, [number, number, number, number]>();
/** lon/lat bounding box [west, south, east, north] of a tile, from 9 samples along each edge (the edges are curved). */
export function hd250TileBbox(tx: number, ty: number, level: RadarTileLevel = 250): [number, number, number, number] {
  const key = hd250LayerId(tx, ty, level);
  const hit = bboxCache.get(key);
  if (hit) return hit;
  const n = hd250TileNode(tx, ty, level);
  let w = Infinity, s = Infinity, e = -Infinity, no = -Infinity;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    for (const [lon, lat] of [n(t, 0), n(t, 1), n(0, t), n(1, t)]) {
      if (lon < w) w = lon; if (lon > e) e = lon; if (lat < s) s = lat; if (lat > no) no = lat;
    }
  }
  const box: [number, number, number, number] = [w, s, e, no];
  bboxCache.set(key, box);
  return box;
}

/** Tiles of a level whose bounding box intersects the view [west, south, east, north]. */
export function hd250VisibleTiles(view: [number, number, number, number], level: RadarTileLevel = 250): RadarTile[] {
  return (level === 250 ? HD250_TILE_LIST : HD500_TILE_LIST).filter((t) => {
    const [w, s, e, n] = hd250TileBbox(t.tx, t.ty, level);
    return !(e < view[0] || w > view[2] || n < view[1] || s > view[3]);
  });
}

/** What a view asks for: the level, its tiles in view, the overview tiles in view, and a key that changes with them. */
export interface RadarFineView { level: RadarFineLevel; tiles: RadarTile[]; overview: RadarTile[]; key: string }
export function radarFineView(view: [number, number, number, number], lat: number, zoom: number, pixelRatio: number, prev?: RadarFineLevel | null): RadarFineView {
  const level = radarFineLevel(view, lat, zoom, pixelRatio, prev);
  const overview = hd250VisibleTiles(view, 500), tiles = level === 250 ? hd250VisibleTiles(view) : [];
  return { level, tiles, overview, key: [level, ...overview, ...tiles].map((x) => (typeof x === 'number' ? x : x.file)).join() };
}

/**
 * Ownership mask of a tile from the DE1200 mask of Phase HD (1100 × 1200, 1 = pixel belongs to Germany): each fine
 * cell inherits the byte of its 1-km parent — no new geometry, the border is the same one the 1-km layer uses.
 */
export function hd250TileMask(mask1km: Uint8Array, tx: number, ty: number, level: RadarTileLevel = 250): Uint8Array {
  const sh = level === 250 ? 2 : 1;
  if (mask1km.length !== 1100 * 1200) throw new Error(`hd250: Maske mit ${mask1km.length} Zellen`);
  const out = new Uint8Array(HD250_TILE_W * HD250_TILE_H);
  for (let y = 0; y < HD250_TILE_H; y++) {
    const j = (ty * HD250_TILE_H + y) >> sh, row = y * HD250_TILE_W, srow = j * 1100;
    for (let x = 0; x < HD250_TILE_W; x++) out[row + x] = mask1km[srow + ((tx * HD250_TILE_W + x) >> sh)];
  }
  return out;
}

/**
 * HD-4 morph on a tile: the 1-km motion field of the DE pair (coarse grid `w × h` over the whole DE1200 frame, values in
 * 1-km texels) cropped to the tile and scaled to 250-m texels (× factor). Bilinear resampling of the coarse field onto a
 * tile-local grid of the same density — no new motion is invented, the field is the one the 1-km layer uses.
 */
export function hd250TileFlow(flow: { u: Float32Array; v: Float32Array; w: number; h: number }, tx: number, ty: number, factor: number): { u: Float32Array; v: Float32Array; w: number; h: number } {
  const w = Math.max(2, Math.ceil(flow.w / HD250_TILES_X) + 1), h = Math.max(2, Math.ceil(flow.h / HD250_TILES_Y) + 1);
  const u = new Float32Array(w * h), v = new Float32Array(w * h);
  const sample = (arr: Float32Array, fx: number, fy: number) => {
    const x = Math.min(flow.w - 1, Math.max(0, fx)), y = Math.min(flow.h - 1, Math.max(0, fy));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(flow.w - 1, x0 + 1), y1 = Math.min(flow.h - 1, y0 + 1);
    const ax = x - x0, ay = y - y0;
    return (arr[y0 * flow.w + x0] * (1 - ax) + arr[y0 * flow.w + x1] * ax) * (1 - ay) + (arr[y1 * flow.w + x0] * (1 - ax) + arr[y1 * flow.w + x1] * ax) * ay;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    // tile-local (i, j) in [0, w−1] × [0, h−1] ↔ coarse-grid coordinate of the DE frame (cell centres)
    const fx = (tx + i / (w - 1)) * (flow.w / HD250_TILES_X) - 0.5, fy = (ty + j / (h - 1)) * (flow.h / HD250_TILES_Y) - 0.5;
    u[j * w + i] = sample(flow.u, fx, fy) * factor;
    v[j * w + i] = sample(flow.v, fx, fy) * factor;
  }
  return { u, v, w, h };
}
