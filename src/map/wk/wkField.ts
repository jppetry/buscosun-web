/**
 * Values of the weather map at a point, read from the very pictures the map draws (numbers on the map, sentences, small pictures).
 * Nothing here fetches: a field that is not loaded is `null`, a point without data is `null`.
 */
import { TemperatureSampler } from '../../temperatureLabels';
import { bracketAtValidTime } from '../../sources/frameAtValidTime';
import { bilinear, decodeImage } from '../../wind/windPointSample';
import { sampleCloudsAt, sampleDemAt, type CloudSample } from '../../qa/layerSampler';
import { sampleRadarIndex, sampleRadarPoint } from '../../pointForecast/radarSample';
import { pickCompositeFrames, type CompositeSources } from '../../scalar/precipComposite';
import { precipFromU8Log } from '../../scalar/RainLayer';
import type { IconD2Temp } from '../../sources/iconD2TempSource';
import type { IconD2Wind } from '../../wind/iconD2WindSource';
import type { IconD2CloudStack } from '../../sources/iconD2Clouds';
import type { SnowField } from '../../scalar/snowLine';
import type { ChanceHour } from '../../precipChance/chanceMapEngine';
import { countryAt } from './wkGeo';
import type { WkId } from './wkMaps';

export type Field = (lon: number, lat: number, country?: 'DE' | 'AT' | 'CH') => number | null;
export interface WindValue { kmh: number; /** Where it comes from, degrees. */ dir: number }
export type WindField = (lon: number, lat: number) => WindValue | null;

/** A grid product as the map keeps it (gust, thunder, lightning index, rotation, snow). */
export interface GridProduct {
  /** Start of the model run. */
  runAt?: Date;
  frames: { validAt: Date; stepHours: number; image: HTMLCanvasElement | HTMLImageElement }[];
  uvBounds: [number, number, number, number]; vMin: number; vMax: number;
}
export interface FieldSources {
  temp: IconD2Temp | null; gust: GridProduct | null; thunder: GridProduct | null; lpi: GridProduct | null; rot: GridProduct | null;
  snowd: GridProduct | null; snowf: GridProduct | null;
  wind: IconD2Wind | null; w850: IconD2Wind | null; w700: IconD2Wind | null; w500: IconD2Wind | null;
  clouds: IconD2CloudStack | null; radar: CompositeSources;
  /** Chance of any rain or snow 0…1 per clock hour (map fields of buscosun Fusion). */
  pop: readonly ChanceHour[] | null;
  /** Degrees above the snow/rain threshold, the very field the drawn line comes from. */
  snowline: SnowField | null;
}

const samplers = new WeakMap<object, TemperatureSampler>();
function samplerOf(p: GridProduct, image: HTMLCanvasElement | HTMLImageElement, dem: HTMLCanvasElement | HTMLImageElement | null): TemperatureSampler {
  let s = samplers.get(image);
  if (!s) {
    s = new TemperatureSampler({ tempImage: image, tempUvBounds: p.uvBounds, vMin: p.vMin, vMax: p.vMax, demImage: dem, demUvBounds: p.uvBounds, demMax: 4500, lapseRatePerM: dem ? 0.0065 : 0 } as ConstructorParameters<typeof TemperatureSampler>[0]);
    // the height picture arrives later than the first temperature frames: remember only the finished pair
    if (dem || p.vMin >= 0) samplers.set(image, s);
  }
  return s;
}

function gridField(p: GridProduct | null, ms: number, minStep: number, k: number, dem: HTMLCanvasElement | HTMLImageElement | null = null): Field | null {
  if (!p || !p.frames.length) return null;
  const { a, b, frac } = bracketAtValidTime(p.frames, ms, minStep);
  const sa = samplerOf(p, a.image, dem), sb = frac > 0.001 && a !== b ? samplerOf(p, b.image, dem) : null;
  return (lon, lat) => {
    const x = sa.sample(lon, lat);
    if (x == null || !Number.isFinite(x)) return null;
    if (!sb) return x * k;
    const y = sb.sample(lon, lat);
    return (y == null || !Number.isFinite(y) ? x : x + (y - x) * frac) * k;
  };
}

export function windField(w: IconD2Wind | null, ms: number): WindField | null {
  if (!w || !w.frames.length) return null;
  const { a, b, frac } = bracketAtValidTime(w.frames, ms);
  const [x0, y0, x1, y1] = w.uvBounds;
  const uv = (f: typeof a, tu: number, tv: number): [number, number] => {
    const d = decodeImage(f.image);
    return [f.uMin + (bilinear(d, tu, tv, 0) / 255) * (f.uMax - f.uMin), f.vMin + (bilinear(d, tu, tv, 1) / 255) * (f.vMax - f.vMin)];
  };
  return (lon, lat) => {
    const tu = ((lon + 180) / 360 - x0) / (x1 - x0), tv = ((90 - lat) / 180 - y0) / (y1 - y0);
    if (tu < 0 || tu > 1 || tv < 0 || tv > 1) return null;
    const [ua, va] = uv(a, tu, tv);
    let u = ua, v = va, speed = Math.hypot(ua, va);
    if (frac > 0.001 && a !== b) {
      const [ub, vb] = uv(b, tu, tv);
      // speed is mixed as speed, like the map does — two opposite winds do not cancel to a calm
      speed += (Math.hypot(ub, vb) - speed) * frac;
      u += (ub - ua) * frac; v += (vb - va) * frac;
    }
    return { kmh: speed * 3.6, dir: (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360 };
  };
}

/** Rain in mm/h from the radar of the country the point lies in; 0 = dry, null = no radar picture. */
function radarField(s: CompositeSources, ms: number, nowMs: number): Field | null {
  const p = pickCompositeFrames(Math.max(0, (ms - nowMs) / 3600_000), s, nowMs);
  const rvSize = s.rv?.frames[0];
  if (!p.rv && !p.inca && !p.rzc) return null;
  const read = (kind: 'radolan_rv' | 'inca_grid' | 'meteoswiss_rzc', f: { values: Uint8Array; values2?: Uint8Array }, w: number, h: number, corners: Parameters<typeof sampleRadarPoint>[4], lat: number, lon: number) => {
    const v = sampleRadarPoint(kind, f.values, w, h, corners, lat, lon);
    if (v == null || v < 19 || !f.values2) return v;
    const i = sampleRadarIndex(kind, w, h, corners, lat, lon);   // the linear plane ends at 20 mm/h, the second one goes on
    return i == null ? v : Math.max(v, precipFromU8Log(f.values2[i]));
  };
  return (lon, lat, country) => {
    const c = country ?? countryAt(lon, lat);
    if (c === 'AT') return p.inca && s.inca ? read('inca_grid', p.inca, p.inca.width, p.inca.height, s.inca.corners, lat, lon) : null;
    if (c === 'CH') return p.rzc ? read('meteoswiss_rzc', p.rzc, p.rzc.width, p.rzc.height, p.rzc.corners, lat, lon) : null;
    return p.rv && rvSize && s.rv ? read('radolan_rv', p.rv, rvSize.width, rvSize.height, s.rv.corners, lat, lon) : null;
  };
}

/** The clock hour around `ms`, bilinear between the cells (5 km, north first); a missing cell stays missing. */
function popField(p: FieldSources['pop'], ms: number): Field | null {
  const h = p?.find((x) => ms >= x.fromMs && ms < x.validAt.getTime());
  if (!h) return null;
  const { grid: g, values: f } = h, w = g.width;
  return (lon, lat) => {
    const x = (lon - g.lon0) / g.deg, y = g.height - 1 - (lat - g.lat0) / g.deg;
    if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= g.height - 1)) return null;
    const i = Math.min(w - 2, x | 0), j = Math.min(g.height - 2, y | 0), a = x - i, b = y - j, o = j * w + i;
    const v = (f[o] * (1 - a) + f[o + 1] * a) * (1 - b) + (f[o + w] * (1 - a) + f[o + w + 1] * a) * b;
    return Number.isFinite(v) ? v * 100 : null;
  };
}

/** Bilinear in the field of the snow line; positive = snow, negative = rain (degrees). */
function snowlineField(s: SnowField | null): Field | null {
  if (!s) return null;
  const [x0, y0, x1, y1] = s.uvBounds, { field: f, width: w, height: h } = s;
  return (lon, lat) => {
    const x = ((lon + 180) / 360 - x0) / (x1 - x0) * (w - 1), y = ((90 - lat) / 180 - y0) / (y1 - y0) * (h - 1);
    if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1)) return null;
    const i = Math.min(w - 2, x | 0), j = Math.min(h - 2, y | 0), a = x - i, b = y - j, o = j * w + i;
    const v = (f[o] * (1 - a) + f[o + 1] * a) * (1 - b) + (f[o + w] * (1 - a) + f[o + w + 1] * a) * b;
    return Number.isFinite(v) ? -v : null;
  };
}

export const windOf = (s: FieldSources, id: WkId): IconD2Wind | null =>
  id === 'w850' ? s.w850 : id === 'w700' ? s.w700 : id === 'w500' ? s.w500 : s.wind;

/** The field a map shows, in the unit of its scale; null while it is not loaded or when the map has no values. */
export function fieldOf(s: FieldSources, id: WkId, ms: number, nowMs: number): Field | null {
  switch (id) {
    case 'rain': return radarField(s.radar, ms, nowMs);
    case 'temp': return s.temp ? gridField(s.temp as unknown as GridProduct, ms, 0, 1, (s.temp.demImage as HTMLCanvasElement | HTMLImageElement | null) ?? null) : null;
    case 'gust': return gridField(s.gust, ms, 1, 3.6);
    case 'thunder': return gridField(s.thunder, ms, 0, 1);
    case 'lpi': return gridField(s.lpi, ms, 1, 1);
    case 'rot': return gridField(s.rot, ms, 1, 1);
    case 'snowd': return gridField(s.snowd, ms, 0, 1);
    case 'snowf': return gridField(s.snowf, ms, 1, 1);
    case 'pop': return popField(s.pop, ms);
    case 'wolk': return s.clouds?.frames.length ? (lon, lat) => cloudCover(s, ms, lon, lat) : null;
    case 'grenze': return snowlineField(s.snowline);
    case 'w10': case 'w850': case 'w700': case 'w500': {
      const w = windField(windOf(s, id), ms);
      return w && ((lon, lat) => w(lon, lat)?.kmh ?? null);
    }
    default: return null;
  }
}

/** Total cloud cover in percent from the three layers (random overlap). */
export function cloudCover(s: FieldSources, ms: number, lon: number, lat: number): number | null {
  const c: CloudSample | null = sampleCloudsAt(s.clouds, ms, lon, lat);
  return c && Math.round(100 * (1 - (1 - c.low / 100) * (1 - c.mid / 100) * (1 - c.high / 100)));
}
export const heightAt = (s: FieldSources, lon: number, lat: number): number | null => sampleDemAt(s.temp, lon, lat);
