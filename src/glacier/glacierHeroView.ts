/**
 * Phase GD — the still picture at the top of the dossier: from where each glacier is seen best. Computed once for the whole catalogue
 * (`scripts/glacier/py/hero_views.py`: free line of sight over the real terrain, picture filled) and shipped as a file; the page only turns it into a camera.
 */
import url from './glacierViews.json?url';

/** Bearing °, pitch °, longitude, latitude and height (m) of the point looked at, half width and half height (m) of the glacier in the picture, half size (m) of its outline from above. */
export type HeroView = readonly [number, number, number, number, number, number, number, number];
// the terrain tiles come from another host: its connection stands before the map asks
if (typeof document !== 'undefined') for (const href of ['https://elevation-tiles-prod.s3.amazonaws.com', 'https://server.arcgisonline.com']) document.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href, crossOrigin: 'anonymous' }));
let all: Promise<Record<string, HeroView>> | null = null;
/** `null` = no entry or not loadable: the map then frames the glacier by its slope as before. */
export function loadHeroView(id: string): Promise<HeroView | null> {
  all ??= fetch(url).then((r) => r.json()).then((d: { views: Record<string, HeroView> }) => d.views).catch(() => ({}));
  return all.then((v) => v[id] ?? null);
}
export const HERO_MAX_ZOOM = 15;
/** Zoom at which the glacier fills `w` × `h` CSS pixels (512-px world tiles). */
export const heroZoom = (v: HeroView, w: number, h: number): number =>
  Math.min(HERO_MAX_ZOOM, Math.log2((40_075_016.686 * Math.cos((v[3] * Math.PI) / 180)) / 512 / Math.max((2 * v[5]) / w, (2 * v[6]) / h)));

/** Imagery tiles from above around a point, shown until the 3D picture is ready; the outline (`halfM`) fits into `free` pixels: `x`/`y` and `xy()` in CSS pixels from the middle, `w`/`h` = how far the picture reaches from there. */
export function stillTiles(lon: number, lat: number, halfM: number, free: number, w: number, h: number): { size: number; tiles: { key: string; x: number; y: number }[]; xy: (lon: number, lat: number) => [number, number] } {
  const c = 40_075_016.686 * Math.cos((lat * Math.PI) / 180), want = Math.log2((c * free) / 512 / halfM), z = Math.max(9, Math.min(16, Math.round(want)));
  const size = 256 * 2 ** (Math.min(want, 16.5) - z), n = 2 ** z, tiles = [];
  const at = (lo: number, la: number): [number, number] => [((lo + 180) / 360) * n, ((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n], [px, py] = at(lon, lat);
  for (let x = Math.floor(px - w / size); x <= px + w / size; x++) for (let y = Math.floor(py - h / size); y <= py + h / size; y++) tiles.push({ key: `${z}/${y}/${x}`, x: (x - px) * size, y: (y - py) * size });
  return { size, tiles, xy: (lo, la) => { const q = at(lo, la); return [(q[0] - px) * size, (q[1] - py) * size]; } };
}
