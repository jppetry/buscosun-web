/**
 * Stargazing — the map: outline of Germany, Austria and Switzerland, town light in orange, the chance of a clear sky as a grey veil and,
 * in the view „Sterne“, as many stars as the place shows. The stars of the map are drawn, not a star chart; the veil is smooth on purpose:
 * it is a probability, not a picture of clouds.
 */
import { DACH_PREVIEW_H, DACH_PREVIEW_PATHS, DACH_PREVIEW_W } from '../dachPreviewPaths';
import type { Place } from '../fire/footprint/places';
import { clamp, fit, FONT, layer, mix, rgb, rnd } from './snDraw';
import { limitMag, skyBrightness } from './snDark';
import { cityOf, LIGHT_GRID, sbAt, type SnLight } from './snLight';
import { SKY_GRID, SKY_MISSING, type SkyNight, type SkyNightEntry } from './snMapFile';
import { mapLatLon, mapXY } from './snPlaces';
import { skyAt } from './snSky';
import type { SnLayer } from './snView';

/** Pixels per map unit and the corner of the map on the canvas. */
export interface SnMapView { s: number; x: number; y: number }
export interface SnZoom { z: number; cx: number; cy: number }
export const SN_WHOLE: SnZoom = { z: 1, cx: 0.5, cy: 0.5 };
/** The map in the free area of the canvas; zoomed in, the point `cx, cy` (0..1) stands in its middle and the map never leaves it. */
export function mapView(w: number, h: number, pad: { t: number; b: number; x: number }, q: SnZoom): SnMapView {
  const fw = w - 2 * pad.x, fh = h - pad.t - pad.b, s = Math.max(0.1, Math.min(fw / DACH_PREVIEW_W, fh / DACH_PREVIEW_H)) * q.z, mw = DACH_PREVIEW_W * s, mh = DACH_PREVIEW_H * s;
  const at = (size: number, map: number, c: number) => (map <= size ? (size - map) / 2 : clamp(size / 2 - c * map, size - map, 0));
  return { s, x: pad.x + at(fw, mw, q.cx), y: pad.t + at(fh, mh, q.cy) };
}

const LAND = (['DE', 'AT', 'CH'] as const).map((c) => DACH_PREVIEW_PATHS[c]);
const SPECKS = (() => { const r = rnd(99); return Array.from({ length: 2600 }, () => { const x = r() * DACH_PREVIEW_W, y = r() * DACH_PREVIEW_H, [lat, lon] = mapLatLon(x, y); return { x, y, faint: 3.4 + 3.1 * r() ** 0.7, k: r(), lat, lon }; }); })();

interface Lit { glow: HTMLCanvasElement; city: Float32Array }
const lit = new WeakMap<SnLight, Lit>();
const warm = (sb: number) => clamp(((22 - sb) / 2.5 - 0.114) / 1.55, 0, 1);
function prepared(l: SnLight): Lit {
  let p = lit.get(l);
  if (p) return p;
  const g = LIGHT_GRID, colors = Array.from({ length: 256 }, (_, v) => { const k = warm(12 + 0.05 * v); return [...mix([190, 110, 50], [255, 214, 140], k), 255 * k ** 1.15]; });
  p = {
    glow: layer(g.cols, g.rows, (d) => { for (let i = 0; i < l.data.length; i++) d.set(colors[l.data[i]], i * 4); }),
    city: Float32Array.from(SPECKS, (s) => cityOf(sbAt(l, s.lat, s.lon) ?? 20)),
  };
  lit.set(l, p);
  return p;
}

/** Chance of every cell at a moment, in percent; `NaN` where a value is missing. */
export function chanceGrid(f: SkyNight, e: SkyNightEntry, ms: number): Float32Array | null {
  const i = e.steps.findIndex((t) => t >= ms), n = SKY_GRID.rows * SKY_GRID.cols;
  if (i < 0 || (i === 0 && e.steps[0] !== ms)) return null;
  const a = e.steps[i] === ms ? i : i - 1, t = a === i ? 0 : (ms - e.steps[a]) / (e.steps[i] - e.steps[a]);
  return Float32Array.from({ length: n }, (_, k) => { const p = f.p[a * n + k], q = f.p[i * n + k]; return p === SKY_MISSING || q === SKY_MISSING ? NaN : p + (q - p) * t; });
}

/** How much of the stars of the map stays: none where clouds are likely or nobody knows, all with a good chance. */
export const starShare = (p: number): number => (Number.isFinite(p) ? clamp((p - 20) / 50, 0, 1) : 0);
/** Hatching for „no forecast“, so it looks neither clear nor cloudy. */
const hatch = (x: CanvasRenderingContext2D) => {
  const c = document.createElement('canvas'), d = (c.width = c.height = 10, c.getContext('2d')!);
  d.fillStyle = 'rgba(70,78,108,.75)'; d.fillRect(0, 0, 10, 10); d.strokeStyle = 'rgba(160,170,205,.55)'; d.lineWidth = 1.6;
  d.beginPath(); for (const k of [-10, 0, 10]) { d.moveTo(k - 1, 11); d.lineTo(k + 11, -1); } d.stroke();
  return x.createPattern(c, 'repeat')!;
};
const chanceNear = (p: Float32Array, lat: number, lon: number) => { const g = SKY_GRID; return p[clamp(Math.round((lat - g.lat0) / g.deg), 0, g.rows - 1) * g.cols + clamp(Math.round((lon - g.lon0) / g.deg), 0, g.cols - 1)]; };

export interface SnMapDraw { view: SnMapView; layer: SnLayer; light: SnLight | null; chance: Float32Array | null; ms: number; zoom: number; places: readonly Place[]; keep: readonly [number, number, number, number][] }
export function drawMap(el: HTMLCanvasElement, a: SnMapDraw): void {
  const c = fit(el);
  if (!c) return;
  const [x, w, h] = c, V = a.view, g = SKY_GRID, all = new Path2D(LAND.join(' ')), L = a.light && prepared(a.light);
  x.fillStyle = '#0A0E20'; x.fillRect(0, 0, w, h);
  x.save(); x.translate(V.x, V.y); x.scale(V.s, V.s);
  x.fillStyle = a.layer === 'klar' ? '#23337A' : '#172352'; x.fill(all);
  x.save(); x.clip(all);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if (L && a.layer !== 'klar') {
    const m = LIGHT_GRID, half = 0.5 / m.per, [x0, y0] = mapXY(m.lat0 + half, m.lon0 - half), [x1, y1] = mapXY(m.lat0 - m.rows / m.per + half, m.lon0 + m.cols / m.per - half);
    x.globalAlpha = a.layer === 'licht' ? 1 : 0.72; x.drawImage(L.glow, x0, y0, x1 - x0, y1 - y0); x.globalAlpha = 1;
  }
  if (a.layer === 'sterne') {
    // sun and moon of the middle of the map are close enough for drawn stars
    const s = skyAt(50.5, 10.5, a.ms), size = Math.max(1.6, V.s);
    SPECKS.forEach((p, i) => {
      const px = V.x + p.x * V.s, py = V.y + p.y * V.s, share = a.chance ? starShare(chanceNear(a.chance, p.lat, p.lon)) : 0;
      if (!share || px < -4 || py < -4 || px > w + 4 || py > h + 4 || limitMag(skyBrightness({ city: L ? L.city[i] : 15, moonAlt: s.moon, ill: s.m.ill, sunAlt: s.sun })) < p.faint) return;
      x.fillStyle = `rgba(255,${250 - p.k * 30 | 0},${235 - p.k * 50 | 0},${(0.5 + 0.5 * p.k) * share})`;
      x.beginPath(); x.arc(p.x, p.y, (0.45 + 1.05 * p.k * p.k) / size * 1.35, 0, 7); x.fill();
    });
  }
  if (a.layer !== 'licht') {
    const p = a.chance, [x0, y0] = mapXY(g.lat0 + (g.rows - 0.5) * g.deg, g.lon0 - g.deg / 2), [x1, y1] = mapXY(g.lat0 - g.deg / 2, g.lon0 + (g.cols - 0.5) * g.deg);
    const veil = p && layer(g.cols, g.rows, (d) => {
      for (let r = 0; r < g.rows; r++) for (let k = 0; k < g.cols; k++) {
        const v = p[(g.rows - 1 - r) * g.cols + k], i = (r * g.cols + k) * 4;
        d[i] = 138; d[i + 1] = 145; d[i + 2] = 166; d[i + 3] = Number.isFinite(v) ? 236 * (1 - v / 100) ** 0.9 : 0;
      }
    });
    if (veil) x.drawImage(veil, x0, y0, x1 - x0, y1 - y0);
    const gap = p ? new Path2D() : all, cw = (x1 - x0) / g.cols, ch = (y1 - y0) / g.rows;
    if (p) for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) gap.rect(x0 + (i % g.cols) * cw, y0 + (g.rows - 1 - Math.floor(i / g.cols)) * ch, cw, ch);
    const pat = hatch(x); pat.setTransform(new DOMMatrix().scale(1 / V.s)); x.fillStyle = pat; x.fill(gap);
  }
  x.restore();
  x.lineWidth = 0.9 / V.s; x.strokeStyle = 'rgba(206,216,255,.55)'; for (const p of LAND) x.stroke(new Path2D(p));
  x.restore();

  // names of places only after zooming in, the large ones first
  if (a.zoom < 1.8) return;
  const least = a.zoom < 3 ? 100_000 : a.zoom < 4.5 ? 30_000 : 9_000, taken = a.keep.map((k) => [...k]);
  x.font = `500 13px ${FONT}`; x.textAlign = 'left'; x.lineJoin = 'round';
  for (const p of a.places) {
    if (p.population < least) break;
    const [mx, my] = mapXY(p.lat, p.lon), X = V.x + mx * V.s, Y = V.y + my * V.s, W = p.name.length * 7 + 10;
    if (X < 0 || Y < 0 || X > w || Y > h || taken.some((t) => X - 4 < t[2] && X + W > t[0] && Y - 9 < t[3] && Y + 9 > t[1])) continue;
    taken.push([X - 4, Y - 9, X + W, Y + 9]);
    x.fillStyle = '#E8ECFF'; x.beginPath(); x.arc(X, Y, 1.8, 0, 7); x.fill();
    x.strokeStyle = 'rgba(8,11,30,.8)'; x.lineWidth = 3.5; x.strokeText(p.name, X + 6, Y + 4.5); x.fillText(p.name, X + 6, Y + 4.5);
  }
}
/** Ramp of the legend, left the word for little, right for much. */
export const SN_LEGEND: Record<SnLayer, readonly [string, string, string]> = {
  sterne: ['eher bedeckt', 'gute Chance', 'linear-gradient(90deg,#868DA2,#3A4470 55%,#172352)'],
  klar: ['eher bedeckt', 'gute Chance', 'linear-gradient(90deg,#868DA2,#4A5688 55%,#23337A)'],
  licht: ['dunkel', 'hell', `linear-gradient(90deg,#172352,${rgb([190, 110, 50])},${rgb([255, 214, 140])})`],
};
