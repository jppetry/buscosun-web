/**
 * Ground of the terrain block: heights (Terrarium tiles) and places, waters and ways (OpenFreeMap vector tiles, OpenStreetMap data),
 * all in km of the frame (`lageGeo.ts`).
 */
import { loadElevationLookup } from '../../fusion/elevation';
import { readTile } from '../../dashboard/sky/mvt';
import { frameBox, ringArea, toKm, toLatLon, type Frame, type Km } from './lageGeo';

/** Height grid of the block, row 0 = north edge. */
export interface Heights { nx: number; ny: number; z: Float32Array; min: number; max: number }
export const DEM_NX = 150, DEM_NY = 130;

export const heightAt = (h: Heights, f: Frame, x: number, y: number): number => {
  const u = Math.max(0, Math.min(h.nx - 1.001, (x / f.w + 0.5) * (h.nx - 1))), v = Math.max(0, Math.min(h.ny - 1.001, (0.5 - y / f.h) * (h.ny - 1))), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * h.nx + i, z = h.z;
  return (z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + h.nx] * (1 - a) + z[k + h.nx + 1] * a) * b;
};

export async function loadHeights(f: Frame, signal: AbortSignal): Promise<Heights> {
  const [w, s, e, n] = frameBox(f, 0.2), look = await loadElevationLookup({ latMin: s, latMax: n, lngMin: w, lngMax: e }, f.w <= 9 ? 12 : f.w <= 20 ? 11 : 10, signal);
  const nx = DEM_NX + 1, ny = DEM_NY + 1, z = new Float32Array(nx * ny), ll = corners(f);
  let min = Infinity, max = -Infinity, bad = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [lat, lon] = ll(i / (nx - 1), j / (ny - 1)), v = look.sample(lon, lat), ok = Number.isFinite(v);
    if (!ok) bad++;
    const h = ok ? Math.max(-5, v) : 0;
    z[j * nx + i] = h; min = Math.min(min, h); max = Math.max(max, h);
  }
  if (bad > nx * ny * 0.05) throw new Error('no ground heights');
  return { nx, ny, z, min, max };
}
/** Position in the frame (0…1 from the north-west corner) → [lat, lon], bilinear between the corners (error below 5 m at 40 km). */
export function corners(f: Frame): (u: number, v: number) => [number, number] {
  const M = 8, g: Array<[number, number]> = []; // small grid instead of the full projection for each point
  for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) g.push(latLon(f, (i / M - 0.5) * f.w, (0.5 - j / M) * f.h));
  return (u, v) => {
    const x = Math.max(0, Math.min(M - 1e-9, u * M)), y = Math.max(0, Math.min(M - 1e-9, v * M)), i = x | 0, j = y | 0, a = x - i, c = y - j, k = j * (M + 1) + i;
    const m = (q: 0 | 1) => (g[k][q] * (1 - a) + g[k + 1][q] * a) * (1 - c) + (g[k + M + 1][q] * (1 - a) + g[k + M + 2][q] * a) * c;
    return [m(0), m(1)];
  };
}
const latLon = (f: Frame, x: number, y: number): [number, number] => { const p = toLatLon(f, x, y); return [p.lat, p.lon]; };

/** Slope in percent and the downhill direction at every grid point; statistics inside the rings. */
export interface SlopeStats { mean: number; max: number; min: number; top: number; steepShare: number; /** Direction the ground mostly falls to, degrees; `null` when it is flat or falls all ways. */ falls: number | null }
export const STEEP_PCT = 15;
export function slopeAt(h: Heights, f: Frame, x: number, y: number): { pct: number; dx: number; dy: number } {
  const d = Math.max((f.w / (h.nx - 1)) * 0.75, 0.03), gx = (heightAt(h, f, x + d, y) - heightAt(h, f, x - d, y)) / (2000 * d), gy = (heightAt(h, f, x, y + d) - heightAt(h, f, x, y - d)) / (2000 * d);
  return { pct: Math.hypot(gx, gy) * 100, dx: -gx, dy: -gy };
}
export function slopeStats(h: Heights, f: Frame, pts: readonly Km[]): SlopeStats | null {
  if (!pts.length) return null;
  let sum = 0, max = 0, lo = Infinity, hi = -Infinity, steep = 0, sx = 0, sy = 0;
  for (const [x, y] of pts) {
    const s = slopeAt(h, f, x, y), z = heightAt(h, f, x, y);
    sum += s.pct; max = Math.max(max, s.pct); lo = Math.min(lo, z); hi = Math.max(hi, z); sx += s.dx; sy += s.dy;
    if (s.pct > STEEP_PCT) steep++;
  }
  const mean = sum / pts.length, pull = (Math.hypot(sx, sy) / pts.length) * 100;
  return { mean, max, min: lo, top: hi, steepShare: steep / pts.length, falls: mean >= 3 && pull > mean * 0.35 ? ((Math.atan2(sx, sy) * 180) / Math.PI + 360) % 360 : null };
}

export interface Place { x: number; y: number; name: string; rank: number }
export interface WaterBody { ring: Km[]; ha: number; name: string }
export interface Ground { /** Tiles too coarse for hamlets (large fires). */ coarse: boolean; places: Place[]; waters: WaterBody[]; roads: Km[][]; tracks: Km[][]; streams: Km[][] }

const PLANET = 'https://tiles.openfreemap.org/planet', LAYERS = ['place', 'water', 'water_name', 'waterway', 'transportation'] as const, MAX_TILES = 30;
let template: Promise<string> | null = null;
const tileUrl = () => (template ??= fetch(PLANET).then((r) => { if (!r.ok) throw new Error(`tiles ${r.status}`); return r.json() as Promise<{ tiles: string[] }>; }).then((j) => j.tiles[0]).catch((e) => { template = null; throw e; }));
const tx = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z, ty = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });
const RANK: Record<string, number> = { city: 0, town: 1, village: 2, suburb: 2, quarter: 3, hamlet: 3 };
const nameOf = (t: Record<string, unknown>): string => String(t['name:de'] ?? t['name:latin'] ?? t.name ?? '').trim();

/** Everything within `pad` km around the block. Throws when more than a third of the tiles are missing. */
export async function loadGround(f: Frame, pad: number, signal: AbortSignal): Promise<Ground> {
  const [w, s, e, n] = frameBox(f, pad), url = await tileUrl();
  let z = 13, want: Array<[number, number]> = [];
  for (; z >= 9; z--) {
    want = [];
    for (let x = Math.floor(tx(w, z)); x <= Math.floor(tx(e, z)); x++) for (let y = Math.floor(ty(n, z)); y <= Math.floor(ty(s, z)); y++) want.push([x, y]);
    if (want.length <= MAX_TILES) break;
  }
  const bufs = await Promise.all(want.map(async ([x, y]) => {
    try {
      const r = await fetch(url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal, priority: 'low' });
      if (r.status === 204) return new ArrayBuffer(0);
      return r.ok ? await r.arrayBuffer() : null;
    } catch (err) { if (signal.aborted) throw err; return null; }
  }));
  if (bufs.filter((b) => !b).length > want.length / 3) throw new Error('ground tiles missing');
  const out: Ground = { coarse: z < 12, places: [], waters: [], roads: [], tracks: [], streams: [] }, names: Array<{ x: number; y: number; name: string }> = [];
  const X = f.w / 2 + 0.3, Y = f.h / 2 + 0.3, near = (l: Km[]) => l.some(([x, y]) => Math.abs(x) < X && Math.abs(y) < Y);
  for (let k = 0; k < want.length; k++) {
    const buf = bufs[k];
    if (!buf || !buf.byteLength) continue;
    if (k % 4 === 0) { await pause(); signal.throwIfAborted(); }
    const [x0, y0] = want[k], N = 2 ** z, at = tileKm(f, x0, y0, N), t = readTile(buf, LAYERS);
    const each = (name: string, fn: (tags: Record<string, unknown>, lines: Km[][], type: number) => void) => { const l = t[name]; l?.features.forEach((q) => fn(q.tags, q.geom.map((g) => { const o: Km[] = []; for (let i = 0; i + 1 < g.length; i += 2) o.push(at(g[i] / l.extent, g[i + 1] / l.extent)); return o; }), q.type)); };
    each('place', (tags, g) => {
      const rank = RANK[String(tags.class)], name = nameOf(tags), p = g[0]?.[0];
      if (rank == null || !name || !p || /^Siedlung\b/.test(name)) return;
      // The same place comes in the buffer of the neighbouring tile, and some are mapped twice.
      if (!out.places.some((q) => q.name === name && Math.hypot(q.x - p[0], q.y - p[1]) < 4)) out.places.push({ x: p[0], y: p[1], name, rank });
    });
    each('water_name', (tags, g) => { const name = nameOf(tags); if (name) for (const l of g) for (const p of l) names.push({ x: p[0], y: p[1], name }); });
    each('water', (tags, g, type) => {
      if (type !== 3 || tags.class === 'swimming_pool' || tags.brunnel === 'tunnel' || tags.intermittent) return;
      const kind = String(tags.class), fall = kind === 'river' ? 'Fluss' : kind === 'ocean' ? 'Meer' : kind === 'pond' ? 'Teich' : 'See';
      for (const r of g) { const a = ringArea(r); if (a < 0) out.waters.push({ ring: r, ha: -a * 100, name: fall }); }
    });
    each('waterway', (tags, g) => { if (tags.brunnel !== 'tunnel') for (const l of g) if (near(l)) out.streams.push(l); });
    each('transportation', (tags, g, type) => {
      const c = String(tags.class);
      if (type !== 2 || tags.brunnel === 'tunnel') return;
      if (c === 'track') { for (const l of g) if (near(l)) out.tracks.push(l); } else if (/^(motorway|trunk|primary|secondary|tertiary|minor)$/.test(c)) for (const l of g) if (near(l)) out.roads.push(l);
    });
  }
  // Names of lakes come as points of their own.
  for (const b of out.waters) {
    if (b.ha < 1 || b.name === 'Meer') continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const hit = names.find((q) => q.x >= x0 - 0.05 && q.x <= x1 + 0.05 && q.y >= y0 - 0.05 && q.y <= y1 + 0.05);
    if (hit) b.name = hit.name;
  }
  out.places.sort((a, b) => a.rank - b.rank);
  return out;
}
/** Tile fractions → km, bilinear between the tile's corners: a tile of ≤ 20 km bends by a few metres only. */
function tileKm(f: Frame, x: number, y: number, N: number): (u: number, v: number) => Km {
  const c = (i: number, j: number): Km => { const lon = ((x + i) / N) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + j)) / N))) * 180) / Math.PI; return toKm(f, lat, lon)!; };
  const a = c(0, 0), b = c(1, 0), d = c(0, 1), e = c(1, 1);
  return (u, v) => [(a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + e[0] * u) * v, (a[1] * (1 - u) + b[1] * u) * (1 - v) + (d[1] * (1 - u) + e[1] * u) * v];
}
