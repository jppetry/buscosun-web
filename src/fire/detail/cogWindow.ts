/**
 * Reads one window of a Sentinel-2 cloud-optimised GeoTIFF onto a UTM grid of our choice — for the dossier's tabs "Lage" (picture on
 * the terrain) and "Forst" (severity). The 10 m viewer draws tile by tile (`FireCogViewer.tsx`); here a whole, small window is needed
 * at once, also across a UTM zone border. Same range requests, same decoders.
 */
import { COG_HEADER_BYTES, COG_HEADER_RETRY_BYTES, decodeTile, decodeTileU16, parseCogIfds, pickLevel, tilesFor, type CogIfd } from './cogTiff';
import { fetchSat, rangeAddress, type S2CogRef, type SatFetchOpts } from './fireSatImagery';
import { utmFwd, utmInv } from './sentinelGeo';

/** Grid of square pixels; `e0`/`n0` = outer north-west corner (m). */
export interface UtmGrid { epsg: number; e0: number; n0: number; w: number; h: number; stepM: number }

const HEAD: SatFetchOpts = { firstByteMs: 10_000, totalMs: 20_000, tries: 2 }, TILE: SatFetchOpts = { firstByteMs: 15_000, totalMs: 45_000, tries: 2 };
const heads = new Map<string, Promise<CogIfd[]>>();
function ifdsOf(href: string): Promise<CogIfd[]> {
  let p = heads.get(href);
  if (p) return p;
  p = (async () => {
    let end = COG_HEADER_BYTES;
    for (let i = 0; i < 3; i++) {
      const r = await fetchSat(rangeAddress(href, 0, end - 1), { headers: { Range: `bytes=0-${end - 1}` } }, HEAD);
      if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status}`);
      const q = parseCogIfds(r.buf);
      if (q.kind === 'ok') return q.ifds;
      if (q.kind === 'unsupported') throw new Error(`cog-unsupported: ${q.reason}`);
      end = Math.max(q.upTo, COG_HEADER_RETRY_BYTES);
    }
    throw new Error('cog-unsupported: header');
  })();
  p.catch(() => heads.delete(href));
  if (heads.size > 40) heads.delete(heads.keys().next().value as string);
  heads.set(href, p);
  return p;
}

/** Grid position (px) → position in the scene as a share of its width and height. Exact at a coarse net, linear in between. */
export function sceneMap(g: UtmGrid, ref: Pick<S2CogRef, 'epsg' | 'transform' | 'shape'>): (x: number, y: number) => [number, number] {
  const [sx, , x0, , sy, y0] = ref.transform, W = sx * ref.shape[1], H = -sy * ref.shape[0];
  if (g.epsg === ref.epsg) return (x, y) => [(g.e0 + x * g.stepM - x0) / W, (y0 - g.n0 + y * g.stepM) / H];
  const M = 8, net: Array<[number, number]> = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) {
    const p = utmInv(g.e0 + (i / M) * g.w * g.stepM, g.n0 - (j / M) * g.h * g.stepM, g.epsg), q = p && utmFwd(p.lat, p.lon, ref.epsg);
    net.push(q ? [(q.e - x0) / W, (y0 - q.n) / H] : [-1, -1]);
  }
  return (x, y) => {
    const u = Math.max(0, Math.min(M - 1e-9, (x / g.w) * M)), v = Math.max(0, Math.min(M - 1e-9, (y / g.h) * M)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * (M + 1) + i;
    const m = (q: 0 | 1) => (net[k][q] * (1 - a) + net[k + 1][q] * a) * (1 - b) + (net[k + M + 1][q] * (1 - a) + net[k + M + 2][q] * a) * b;
    return [m(0), m(1)];
  };
}

export const MAX_WINDOW_TILES = 36;
/**
 * Nearest pixel for each grid cell, `ch` values per cell; 0 outside the scene. Throws when a tile fails: a hole would read as "no data".
 */
export async function readWindow(href: string, ref: Pick<S2CogRef, 'epsg' | 'transform' | 'shape'>, g: UtmGrid): Promise<{ data: Uint8Array | Uint16Array; ch: number }> {
  const ifds = await ifdsOf(href), full = Math.max(...ifds.map((i) => i.width)), fullM = (ref.transform[0] * ref.shape[1]) / full, map = sceneMap(g, ref);
  let levels = [pickLevel(ifds, g.stepM, fullM).ifd, ...[...ifds].sort((a, b) => b.width - a.width)], ifd = levels[0];
  const span = (l: CogIfd): [number, number, number, number] => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const [u, v] = map((i / 8) * g.w, (j / 8) * g.h); a = Math.min(a, u); c = Math.max(c, u); b = Math.min(b, v); d = Math.max(d, v); } return [a * l.width - 1, b * l.height - 1, c * l.width + 1, d * l.height + 1]; };
  levels = levels.filter((l, i) => i === 0 || l.width < ifd.width);
  let tiles = tilesFor(ifd, ...span(ifd));
  for (const l of levels) { ifd = l; tiles = tilesFor(l, ...span(l)); if (tiles.length <= MAX_WINDOW_TILES) break; }
  const ch = ifd.samplesPerPixel, wide = ifd.bitsPerSample === 16, out = wide ? new Uint16Array(g.w * g.h * ch) : new Uint8Array(g.w * g.h * ch);
  const got = new Map<number, Uint8Array | Uint16Array>(), queue = tiles.filter((t) => t.byteCount > 0);
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const end = t.offset + t.byteCount - 1, r = await fetchSat(rangeAddress(href, t.offset, end), { headers: { Range: `bytes=${t.offset}-${end}` } }, TILE);
      if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status}`);
      const bytes = new Uint8Array(r.buf);
      got.set(t.idx, wide ? await decodeTileU16(bytes, ifd) : await decodeTile(bytes, ifd));
    }
  }));
  const { width: W, height: H, tileW, tileH, tilesAcross } = ifd;
  for (let j = 0, o = 0; j < g.h; j++) for (let i = 0; i < g.w; i++, o += ch) {
    const [u, v] = map(i + 0.5, j + 0.5), x = Math.floor(u * W), y = Math.floor(v * H);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const c = (x / tileW) | 0, r = (y / tileH) | 0, t = got.get(r * tilesAcross + c);
    if (!t) continue;
    const k = ((y - r * tileH) * tileW + (x - c * tileW)) * ch;
    for (let q = 0; q < ch; q++) out[o + q] = t[k + q];
  }
  return { data: out, ch };
}

/** True-colour window as canvas pixels. */
export async function readRgb(ref: S2CogRef, g: UtmGrid): Promise<ImageData> {
  const { data, ch } = await readWindow(ref.href, ref, g), out = new ImageData(g.w, g.h), d = out.data;
  for (let i = 0, a = 0, b = 0; i < g.w * g.h; i++, a += ch, b += 4) { d[b] = data[a]; d[b + 1] = data[a + (ch > 2 ? 1 : 0)]; d[b + 2] = data[a + (ch > 2 ? 2 : 0)]; d[b + 3] = 255; }
  return out;
}

/** Share of a picture under dense cloud (or snow): the cloud figure of a scene covers 110 × 110 km and says nothing about one fire. */
export function whiteShare(im: Pick<ImageData, 'data'>): number {
  const d = im.data, n = d.length / 4;
  let w = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 200) w++;
  return n ? w / n : 0;
}
