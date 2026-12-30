/** Canvas drawing of the weather map shell: names and values at the towns, stations, the pin, example weather, small map pictures. */
import type { Map as MapLibreMap } from 'maplibre-gl';
import { OUTLINE } from './wkGeo';
import type { Field } from './wkField';
import { WK_MAPS, WK_SCALES, colorOf, cssOf, de, lutOf, type WkId, type WkScale } from './wkMaps';
import { cellAt, exampleWeather, offset } from './wkExample';
import { samePlace, type SavedPlace, type WkPlace } from './wkPlaces';

const FONT = "'League Spartan', system-ui, sans-serif";
const INK = '#2C2A26', CREAM = '#F9F5EA', EDGE = '#1C1A16', TERRA = '#C97B47';
export const mercX = (lon: number) => (lon + 180) / 360;
export const mercY = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
export const lonOf = (x: number) => x * 360 - 180;
export const latOf = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;

type XY = (lon: number, lat: number) => [number, number];
type Ctx = CanvasRenderingContext2D;

export const FLASH_AGE: readonly [max: number, color: string, label: string][] = [[10, '#FFF6C8', '0 bis 10'], [30, '#FFC23A', '10 bis 30'], [60, '#D9682C', '30 bis 60']];
export const EX_CELL: readonly [max: number, color: string, label: string][] = [[0.55, '#E3BE3A', 'schwach'], [0.8, '#EE8E34', 'mäßig'], [9, '#E2503A', 'kräftig']];

/** Example flashes and cell tracks. */
export function drawExampleMarks(c: Ctx, id: WkId, xy: XY, k: number): void {
  const w = exampleWeather();
  c.lineJoin = c.lineCap = 'round';
  if (id === 'light') for (const f of w.flashes) {
    const q = FLASH_AGE.find((z) => f.age <= z[0])!, [x, y] = xy(f.lon, f.lat), r = (q === FLASH_AGE[0] ? 1.25 : 1) * k;
    c.beginPath(); c.moveTo(x + 2 * r, y - 7 * r); c.lineTo(x - 3.6 * r, y + 1.2 * r); c.lineTo(x - 0.2 * r, y + 1.2 * r);
    c.lineTo(x - 2 * r, y + 7 * r); c.lineTo(x + 4 * r, y - 1.6 * r); c.lineTo(x + 0.5 * r, y - 1.6 * r); c.closePath();
    c.strokeStyle = 'rgba(20,18,15,.8)'; c.lineWidth = 2.2 * k; c.stroke(); c.fillStyle = q[1]; c.fill();
  }
  if (id === 'cells') for (const z of w.cells) {
    const fill = EX_CELL.find((q) => z.s <= q[0])![1], p0 = cellAt(z, 0), e = cellAt(z, 1), wide = z.kmh * 0.2, P = (p: [number, number]) => xy(p[0], p[1]);
    c.fillStyle = fill; c.globalAlpha = 0.26; c.beginPath();
    c.moveTo(...P(offset(...p0, 5, z.dir - 90))); c.lineTo(...P(offset(...e, wide, z.dir - 90)));
    c.quadraticCurveTo(...P(offset(...e, wide * 0.8, z.dir)), ...P(offset(...e, wide, z.dir + 90)));
    c.lineTo(...P(offset(...p0, 5, z.dir + 90))); c.closePath(); c.fill(); c.globalAlpha = 1;
    c.beginPath(); z.shape.forEach(([km, dg], i) => { const q = P(offset(...p0, km, dg)); if (i) c.lineTo(...q); else c.moveTo(...q); });
    c.closePath(); c.fill(); c.strokeStyle = EDGE; c.lineWidth = 1.4 * k; c.stroke();
    const E = P(e), S = P(p0), an = Math.atan2(E[1] - S[1], E[0] - S[0]);
    c.strokeStyle = '#FFFEFA'; c.lineWidth = 2.6 * k; c.beginPath(); c.moveTo(...S); c.lineTo(...E);
    for (const s of [2.55, -2.55]) { c.moveTo(...E); c.lineTo(E[0] + Math.cos(an + s) * 11 * k, E[1] + Math.sin(an + s) * 11 * k); }
    c.stroke();
  }
}

/** A field as a picture over a Mercator box, transparent outside the three countries. */
export interface FieldPicture { canvas: HTMLCanvasElement; box: [x0: number, y0: number, x1: number, y1: number] }
const BOX: FieldPicture['box'] = [mercX(5.7), mercY(55.15), mercX(17.3), mercY(45.7)];
export function fieldPicture(field: Field, scale: WkScale, width: number, cut: number | null, clip = true): FieldPicture {
  const h = Math.round(width * (BOX[3] - BOX[1]) / (BOX[2] - BOX[0]));
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = h;
  const c = canvas.getContext('2d')!, img = c.createImageData(width, h), lut = lutOf(scale), d = img.data;
  const lons = Array.from({ length: width }, (_, x) => lonOf(BOX[0] + (x + 0.5) / width * (BOX[2] - BOX[0])));
  for (let y = 0; y < h; y++) {
    const lat = latOf(BOX[1] + (y + 0.5) / h * (BOX[3] - BOX[1]));
    for (let x = 0; x < width; x++) {
      const v = field(lons[x], lat);
      if (v == null || (cut != null && v < cut)) continue;
      const i = Math.round(scale.pos(v) * 255) * 4, o = (y * width + x) * 4;
      d[o] = lut[i]; d[o + 1] = lut[i + 1]; d[o + 2] = lut[i + 2]; d[o + 3] = lut[i + 3];
    }
  }
  c.putImageData(img, 0, 0);
  if (clip) {
    c.globalCompositeOperation = 'destination-in';
    outline(c, (x, y) => [(x - BOX[0]) / (BOX[2] - BOX[0]) * width, (y - BOX[1]) / (BOX[3] - BOX[1]) * h]);
    c.fill();
  }
  return { canvas, box: BOX };
}
/** Current path = the outline of the three countries; `to` maps Mercator 0…1 to pixels. */
function outline(c: Ctx, to: (mx: number, my: number) => [number, number]): void {
  c.beginPath();
  for (const r of OUTLINE) {
    for (let i = 0; i < r.length; i += 2) { const q = to(mercX(r[i] / 1000), mercY(r[i + 1] / 1000)); if (i) c.lineTo(...q); else c.moveTo(...q); }
    c.closePath();
  }
}

export interface ObsPoint { name: string; lon: number; lat: number; text: string; color: string | null; dark: boolean; index: number }
export interface Shown { x: number; y: number; place: WkPlace }
export interface ShownObs { x: number; y: number; index: number }
export interface OverlayInput {
  map: MapLibreMap; ctx: Ctx; w: number; h: number; dpr: number; phone: boolean;
  id: WkId | null;
  /** Text of the value chip at a town, '' = name only. */
  value: ((p: WkPlace) => string) | null;
  places: readonly WkPlace[]; saved: readonly SavedPlace[];
  obs: readonly ObsPoint[] | null; obsOnly: boolean;
  pin: { lon: number; lat: number; text: string } | null;
  example: { id: WkId; picture: FieldPicture | null } | null;
  /** Areas under panels where no label may lie: [x0, x1, y0, y1]. */
  taken: readonly [number, number, number, number][];
  /** No place names (world picture). */
  bare: boolean;
}
export interface OverlayResult { places: Shown[]; obs: ShownObs[] }

function halo(c: Ctx, s: string, x: number, y: number): void {
  c.lineWidth = 3.8; c.strokeStyle = 'rgba(24,22,18,.88)'; c.strokeText(s, x, y); c.fillStyle = CREAM; c.fillText(s, x, y);
}
const CAPITAL = /^(Berlin|Wien|Bern)$/;

export function drawOverlay(o: OverlayInput): OverlayResult {
  const { ctx: c, map, w, h, phone } = o, out: OverlayResult = { places: [], obs: [] };
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
  const xy: XY = (lon, lat) => { const p = map.project([lon, lat]); return [p.x, p.y]; };
  const zoom = map.getZoom();
  if (o.example) {
    const { picture: pic, id } = o.example;
    if (pic) {
      const [x0, y0, x1, y1] = pic.box, a = xy(lonOf(x0), latOf(y0)), b = xy(lonOf(x1), latOf(y0)), d = xy(lonOf(x0), latOf(y1));
      const W = pic.canvas.width, H = pic.canvas.height;
      c.save(); c.globalAlpha = 0.93; c.imageSmoothingQuality = 'high';
      c.transform((b[0] - a[0]) / W, (b[1] - a[1]) / W, (d[0] - a[0]) / H, (d[1] - a[1]) / H, a[0], a[1]);
      c.drawImage(pic.canvas, 0, 0); c.restore();
    }
    drawExampleMarks(c, id, xy, Math.min(1.7, Math.max(0.8, 1 + (zoom - 6) * 0.3)) * (phone ? 0.8 : 1));
  }
  if (o.bare) { if (o.pin) drawPin(c, xy, o.pin); return out; }
  const boxes: [number, number, number, number][] = [...o.taken];
  const hit = (a: number, b: number, d: number, e: number) => boxes.some((q) => a < q[1] && b > q[0] && d < q[3] && e > q[2]);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  if (o.pin) { const [x, y] = xy(o.pin.lon, o.pin.lat); boxes.push([x - 34, x + 34, y - 52, y + 12]); }
  if (o.example?.id === 'cells') for (const z of exampleWeather().cells) {
    const [x, y] = xy(z.lon, z.lat), q = xy(...cellAt(z, 1)), t = `${de(z.kmh)} km/h`;
    boxes.push([x - 9, Math.max(x + 9, q[0]), Math.min(y - 9, q[1]), y + 10]);
    c.font = `700 15px ${FONT}`;
    const tw = c.measureText(t).width + 14, yy = y + 17;
    boxes.push([x - tw / 2 - 2, x + tw / 2 + 2, yy - 2, yy + 24]);
    c.fillStyle = '#FFFEFA'; c.beginPath(); c.roundRect(x - tw / 2, yy, tw, 22, 8); c.fill(); c.fillStyle = INK; c.fillText(t, x, yy + 16);
  }
  if (o.obs) for (const s of o.obs) {
    const [x, y] = xy(s.lon, s.lat);
    if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
    c.font = `${o.obsOnly ? 700 : 600} ${o.obsOnly ? 16 : 15}px ${FONT}`;
    const tw = c.measureText(s.text).width + 14;
    if (hit(x - tw / 2 - 5, x + tw / 2 + 5, y - 16, y + 15)) continue;
    boxes.push([x - tw / 2, x + tw / 2, y - 12, y + 11]);
    c.fillStyle = s.color ?? '#fff'; c.strokeStyle = s.color ? EDGE : TERRA; c.lineWidth = 1.6;
    c.beginPath(); c.roundRect(x - tw / 2, y - 12, tw, 23, 7); c.fill(); c.stroke();
    c.fillStyle = s.dark ? '#fff' : INK; c.fillText(s.text, x, y + 5);
    out.obs.push({ x, y, index: s.index });
  }
  // the names come second and only where nothing is in the way: the readings are what this map is about
  if (o.obs) {
    const byIndex = new Map(o.obs.map((s) => [s.index, s]));
    c.font = `400 13px ${FONT}`;
    for (const q of out.obs) {
      const name = byIndex.get(q.index)!.name, half = c.measureText(name).width / 2 + 3;
      if (hit(q.x - half, q.x + half, q.y + 13, q.y + 28)) continue;
      boxes.push([q.x - half, q.x + half, q.y + 13, q.y + 28]);
      halo(c, name, q.x, q.y + 24);
    }
  }
  if (!o.obs || !o.obsOnly) {
    const rel = zoom - (phone ? 4.7 : 5.5);
    const max = phone ? 15 : 34, limit = Math.min(o.places.length, rel < 0.4 ? (phone ? 26 : 70) : rel < 1.1 ? 300 : Infinity);
    const saved = o.saved.map((s): WkPlace => ({ name: s.name, lat: s.lat, lon: s.lon, cc: s.country, pop: 0 }));
    const b = map.getBounds(), inView = (p: WkPlace) => p.lon > b.getWest() && p.lon < b.getEast() && p.lat > b.getSouth() && p.lat < b.getNorth();
    let n = 0;
    const put = (p: WkPlace, kept: boolean) => {
      const [x, y] = xy(p.lon, p.lat);
      if (x < 0 || x > w || y < 10 || y > h) return;
      const v = o.value?.(p) ?? '', big = p.pop > 4e5 || kept, mark = kept || CAPITAL.test(p.name), size = phone ? 14 : 15;
      c.font = `${big ? 600 : 500} ${size}px ${FONT}`;
      const w1 = c.measureText(p.name).width;
      c.font = `700 ${size + 1}px ${FONT}`;
      const w2 = v ? c.measureText(v).width + 16 : 0, half = Math.max(w1, w2) / 2 + 5, top = v ? y - 24 : y - 9, bot = y + (v ? 17 : 22);
      if (hit(x - half, x + half, top, bot)) return;
      boxes.push([x - half, x + half, top - 3, bot + 3]); n++;
      out.places.push({ x, y: v ? y - 8 : y + 4, place: p });
      if (v) {
        c.shadowColor = 'rgba(44,42,38,.28)'; c.shadowBlur = 5 * o.dpr; c.shadowOffsetY = 1.5 * o.dpr;
        c.fillStyle = '#FFFEFA'; c.beginPath(); c.roundRect(x - w2 / 2, y - 23, w2, 23, 8); c.fill(); c.shadowColor = 'transparent';
        c.lineWidth = kept ? 2 : 1; c.strokeStyle = kept ? TERRA : '#D9CEB0'; c.stroke(); c.fillStyle = INK; c.fillText(v, x, y - 6);
      } else {
        if (mark) { c.fillStyle = 'rgba(224,138,80,.4)'; c.beginPath(); c.arc(x, y - 2, 9, 0, 7); c.fill(); }
        c.fillStyle = mark ? '#E08A50' : CREAM; c.strokeStyle = EDGE; c.lineWidth = 2.4;
        c.beginPath(); c.arc(x, y - 2, mark ? 5 : 4, 0, 7); c.stroke(); c.fill();
      }
      c.font = `${big ? 600 : 500} ${size}px ${FONT}`; halo(c, p.name, x, y + (v ? 14 : 18));
    };
    for (const p of saved) put(p, true);
    for (let i = 0; i < limit && n < max; i++) {
      const p = o.places[i];
      if (!inView(p) || saved.some((s) => samePlace(s, p))) continue;
      put(p, false);
    }
  }
  if (o.pin) drawPin(c, xy, o.pin);
  return out;
}

function drawPin(c: Ctx, xy: XY, pin: { lon: number; lat: number; text: string }): void {
  const [x, y] = xy(pin.lon, pin.lat);
  for (const [r, f] of [[15, 'rgba(201,123,71,.3)'], [9, '#fff'], [6, TERRA]] as const) { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  if (!pin.text) return;
  c.font = `700 18px ${FONT}`; c.textAlign = 'center';
  const w = c.measureText(pin.text).width + 22;
  c.fillStyle = INK; c.beginPath(); c.roundRect(x - w / 2, y - 50, w, 30, 9); c.moveTo(x - 6, y - 21); c.lineTo(x + 6, y - 21); c.lineTo(x, y - 13); c.fill();
  c.fillStyle = '#fff'; c.fillText(pin.text, x, y - 29);
}

// ---------------------------------------------------------------------------------------------------------------
// Small map pictures
// ---------------------------------------------------------------------------------------------------------------

export interface MiniInput {
  id: WkId; field: Field | null; example: boolean;
  /** A ready picture over DACH (satellite, lightning) or the world. */
  image: HTMLImageElement | null;
  polygons: GeoJSON.FeatureCollection | null;
  dots: readonly { lon: number; lat: number; color: string }[] | null;
  accent: string;
}
/** Boxes the ready pictures are asked for: Mercator 0…1. */
export const PICTURE_BOX: FieldPicture['box'] = BOX;
export const WORLD_BOX: FieldPicture['box'] = [mercX(-60), mercY(68), mercX(75), mercY(-20)];

export function drawMini(cv: HTMLCanvasElement, m: MiniInput): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.offsetWidth, h = cv.offsetHeight;
  if (!w || !h) return;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  const c = cv.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  if (m.id === 'welt') {
    c.fillStyle = '#1A1D1F'; c.fillRect(0, 0, w, h);
    if (m.image) {
      const r = Math.max(w / m.image.width, h / m.image.height), iw = m.image.width * r, ih = m.image.height * r;
      c.drawImage(m.image, (w - iw) / 2, (h - ih) / 2, iw, ih);
    }
    return;
  }
  const pad = w > 100 ? 8 : 3, k = Math.min((w - 2 * pad) / (BOX[2] - BOX[0]), (h - 2 * pad) / (BOX[3] - BOX[1]));
  const ox = (w - k * (BOX[2] - BOX[0])) / 2, oy = (h - k * (BOX[3] - BOX[1])) / 2;
  const to = (x: number, y: number): [number, number] => [ox + (x - BOX[0]) * k, oy + (y - BOX[1]) * k];
  const xy: XY = (lon, lat) => to(mercX(lon), mercY(lat));
  const iw = k * (BOX[2] - BOX[0]), ih = k * (BOX[3] - BOX[1]), loaded = !!(m.field || m.image || m.polygons || m.dots || m.example);
  c.save(); outline(c, to); c.fillStyle = loaded ? '#2A2723' : m.accent; c.globalAlpha = loaded ? 1 : 0.35; c.fill(); c.globalAlpha = 1; c.clip();
  if (m.field) {
    const pic = fieldPicture(m.field, WK_SCALES[WK_MAPS[m.id].exScale ?? WK_MAPS[m.id].scale!], w > 100 ? 150 : 74, null, false);
    c.imageSmoothingQuality = 'high'; c.drawImage(pic.canvas, ox, oy, iw, ih);
  } else if (m.image) c.drawImage(m.image, ox, oy, iw, ih);
  if (m.polygons) for (const f of m.polygons.features) {
    const g = f.geometry; if (g?.type !== 'Polygon' && g?.type !== 'MultiPolygon') continue;
    c.beginPath();
    for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) for (const ring of poly) {
      ring.forEach((p, i) => { const q = xy(p[0], p[1]); if (i) c.lineTo(...q); else c.moveTo(...q); }); c.closePath();
    }
    c.fillStyle = String(f.properties?.color ?? '#F2C21B'); c.globalAlpha = 0.9; c.fill('evenodd'); c.globalAlpha = 1;
  }
  if (m.example) drawExampleMarks(c, m.id, xy, w > 100 ? 0.5 : 0.28);
  if (m.dots) for (const d of m.dots) { const [x, y] = xy(d.lon, d.lat); c.fillStyle = d.color; c.beginPath(); c.arc(x, y, w > 100 ? 3.4 : 1.6, 0, 7); c.fill(); }
  c.restore();
  outline(c, to); c.strokeStyle = 'rgba(92,84,71,.75)'; c.lineWidth = w > 100 ? 1 : 0.7; c.lineJoin = 'round'; c.stroke();
}

/** Course of a value over the next two hours at the chosen place, above the time slider. */
export function drawCurve(cv: HTMLCanvasElement, id: WkId, values: readonly (number | null)[]): void {
  const w = cv.offsetWidth, h = cv.offsetHeight, g = cv.getContext('2d')!, key = WK_MAPS[id].scale;
  cv.width = w * 2; cv.height = h * 2; g.scale(2, 2); g.clearRect(0, 0, w, h);
  const v = values.filter((x): x is number => x != null);
  if (!key || v.length < 2) return;
  const s = WK_SCALES[key], n = values.length - 1, col = (x: number) => cssOf(colorOf(s, x), 1);
  if (id === 'rain') {
    const bw = w / (n + 1);
    values.forEach((x, i) => {
      if (x == null || x < 0.1) return;
      const q = Math.max(3, s.pos(x) * h);
      g.fillStyle = col(x); g.beginPath(); g.roundRect(i / n * (w - bw) + 0.8, h - q, Math.max(1, bw - 1.6), q, 2); g.fill();
    });
    return;
  }
  const a = Math.min(...v), b = Math.max(...v), mid = (a + b) / 2, span = Math.max(b - a, id === 'temp' ? 4 : id === 'grenze' ? 6 : 20), y = (x: number) => h / 2 - (x - mid) / span * (h - 10);
  g.lineWidth = 4; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const p = values[i], q = values[i + 1];
    if (p == null || q == null) continue;
    g.strokeStyle = col(p); g.beginPath(); g.moveTo(i / n * (w - 6) + 3, y(p)); g.lineTo((i + 1) / n * (w - 6) + 3, y(q)); g.stroke();
  }
}
