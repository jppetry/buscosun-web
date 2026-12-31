/**
 * Geometry of the small aerial picture on a fire card (pure, DOM-free): which map tiles cover the frame, how large the
 * fire's area is drawn on them, and a scale bar. Web Mercator, 256 px tiles; `scale` 2 loads the next zoom level at half
 * size for dense screens.
 */
export interface ThumbTile { key: string; z: number; x: number; y: number; left: number; top: number; size: number }
export interface ThumbView {
  z: number;
  /** Metres per CSS pixel in the middle of the frame. */
  mpp: number;
  tiles: ThumbTile[];
  /** lon/lat → frame pixels. */
  project: (lon: number, lat: number) => [number, number];
}

const TILE = 256;
const EARTH_MPP0 = 156543.03392;
export const THUMB_MAX_Z = 15;
const THUMB_MIN_Z = 4;
/** Without an area: the surroundings of the spot, about 1.5 km across. */
const NO_AREA_Z = 13;

const worldX = (lon: number, z: number) => ((lon + 180) / 360) * TILE * 2 ** z;
const worldY = (lat: number, z: number) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z;
};
const mppAt = (lat: number, z: number) => (EARTH_MPP0 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;

/** Radius in metres of the circle with the same area. */
export const radiusOfHa = (ha: number) => Math.sqrt((ha * 10_000) / Math.PI);

/** The deepest whole zoom level at which `spanM` metres still fit into 70 % of the shorter side. */
export function zoomFor(lat: number, spanM: number | null, w: number, h: number): number {
  if (spanM == null || !(spanM > 0)) return NO_AREA_Z;
  const z = Math.floor(Math.log2((mppAt(lat, 0) * 0.7 * Math.min(w, h)) / spanM));
  return Math.max(THUMB_MIN_Z, Math.min(THUMB_MAX_Z, z));
}

export function thumbView(lat: number, lon: number, z: number, w: number, h: number, scale: 1 | 2): ThumbView {
  const left = worldX(lon, z) - w / 2;
  const top = worldY(lat, z) - h / 2;
  const tz = z + (scale === 2 ? 1 : 0);
  const size = TILE / scale;
  const n = 2 ** tz;
  const tiles: ThumbTile[] = [];
  for (let y = Math.floor(top / size); y * size < top + h; y++) {
    if (y < 0 || y >= n) continue;
    for (let x = Math.floor(left / size); x * size < left + w; x++) {
      const wx = ((x % n) + n) % n;
      tiles.push({ key: `${tz}/${wx}/${y}`, z: tz, x: wx, y, left: x * size - left, top: y * size - top, size });
    }
  }
  return { z, mpp: mppAt(lat, z), tiles, project: (lo, la) => [worldX(lo, z) - left, worldY(la, z) - top] };
}

const BAR_STEPS = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];
/** A round length that fits into `maxPx`. */
export function scaleBar(mpp: number, maxPx: number): { px: number; label: string } {
  const m = [...BAR_STEPS].reverse().find((s) => s / mpp <= maxPx) ?? BAR_STEPS[0];
  return { px: m / mpp, label: m >= 1000 ? `${m / 1000} km` : `${m} m` };
}

/** SVG path of a (multi)polygon in frame pixels; `null` when the geometry is something else. */
export function shapePath(g: GeoJSON.Geometry, project: ThumbView['project']): string | null {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null;
  if (!polys) return null;
  return polys.map((rings) => rings.map((ring) => {
    let d = '', lx = NaN, ly = NaN;
    for (const [lo, la] of ring) {
      const [x, y] = project(lo, la);
      // Outlines carry far more points than a 116 px picture can show.
      if (d && Math.abs(x - lx) < 0.7 && Math.abs(y - ly) < 0.7) continue;
      d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; lx = x; ly = y;
    }
    return `${d}Z`;
  }).join('')).join('');
}

/** Middle and longest side (m) of a geometry's box. */
export function shapeBox(g: GeoJSON.Geometry): { lat: number; lon: number; spanM: number } | null {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null;
  if (!polys) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const rings of polys) for (const [x, y] of rings[0] ?? []) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  if (!(e >= w)) return null;
  const lat = (s + n) / 2;
  return { lat, lon: (w + e) / 2, spanM: Math.max((n - s) * 111_320, (e - w) * 111_320 * Math.cos((lat * Math.PI) / 180)) };
}

export const THUMB_NOTE = 'Luftbild auf der Karte: das Gelände von oben, ohne Datum – kein Bild vom Brand. Der Kreis ist so groß wie die angegebene Fläche, nicht ihr Umriss; '
  + 'gestrichelt heißt geschätzt oder Obergrenze. Balken in den Farben der Kartenlegende. Luftbild: Esri, Vantor, Earthstar Geographics und die GIS User Community.';
export const THUMB_NOTE_LIVE = 'Luftbild auf der Karte: das Gelände von oben, ohne Datum – kein Bild vom Brand. Durchgezogene Linie: von EFFIS kartierte Fläche; gestrichelt: Schätzung oder Obergrenze aus dem '
  + 'Detektionsraster; ein Kreis steht für die Flächengröße, wenn kein Umriss vorliegt. Luftbild: Esri, Vantor, Earthstar Geographics und die GIS User Community.';
