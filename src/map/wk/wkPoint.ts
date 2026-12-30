/** The weather at the chosen place, from the pictures the map draws. Pure. */
import { cloudCover, windField, type Field, type FieldSources } from './wkField';
import { WK_SCALES, type WkId } from './wkMaps';

export interface PointNow {
  rain: number | null; temp: number | null; wind: number | null; dir: number | null; gust: number | null;
  cloud: number | null; thunder: number | null; snow: number | null; fresh: number | null;
}
export type FieldAt = (id: WkId, minutes: number) => Field | null;
type Cc = 'DE' | 'AT' | 'CH';

export function pointAt(s: FieldSources, at: FieldAt, minutes: number, nowMs: number, p: { lon: number; lat: number; country: Cc }): PointNow {
  const f = (id: WkId) => at(id, minutes)?.(p.lon, p.lat, p.country) ?? null;
  const ms = nowMs + minutes * 60_000, w = windField(s.wind, ms)?.(p.lon, p.lat) ?? null;
  return { rain: f('rain'), temp: f('temp'), wind: w?.kmh ?? null, dir: w?.dir ?? null, gust: f('gust'), cloud: cloudCover(s, ms, p.lon, p.lat), thunder: f('thunder'), snow: f('snowd'), fresh: f('snowf') };
}

export type WxIcon = 'sun' | 'few' | 'partly' | 'cloudy' | 'rain' | 'heavy' | 'snow';
/** Symbol and word for the state of the sky; null without radar and cloud data. */
export function skyOf(q: PointNow): { icon: WxIcon; word: string } | null {
  if (q.rain != null && q.rain >= 0.1) {
    if (q.temp != null && q.temp < 1) return { icon: 'snow', word: 'Schneefall' };
    return q.rain > 4 ? { icon: 'heavy', word: 'kräftiger Regen' } : { icon: 'rain', word: q.rain >= 1 ? 'Regen' : 'leichter Regen' };
  }
  if (q.cloud == null) return null;
  return q.cloud > 85 ? { icon: 'cloudy', word: 'bedeckt' } : q.cloud > 60 ? { icon: 'cloudy', word: 'stark bewölkt' }
    : q.cloud > 30 ? { icon: 'partly', word: 'wolkig' } : q.cloud > 12 ? { icon: 'few', word: 'leicht bewölkt' } : { icon: 'sun', word: 'sonnig' };
}
export const gustWord = (v: number) => (v < 20 ? 'schwach' : v < 39 ? 'mäßig' : v < 62 ? 'stark' : v < 89 ? 'stürmisch' : v < 118 ? 'Sturm' : 'Orkan');
const DIRS = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
export const dirWord = (deg: number) => DIRS[Math.round(deg / 45) % 8];

/** "Regen ab 15:10", "trocken ab …" — only as far as the radar of the country looks ahead. */
export function rainText(rain: (minutes: number) => number | null, minutes: number, hhmm: (m: number) => string): string {
  const now = rain(minutes);
  if (now == null) return minutes ? 'für diese Zeit keine Radardaten' : 'keine Radardaten';
  const wet = now >= 0.1;
  let last = minutes;
  for (let t = minutes + 5; t <= 120; t += 5) {
    const v = rain(t);
    if (v == null) break;
    if ((v >= 0.1) !== wet) return wet ? `trocken ab ${hhmm(t)}` : `Regen ab ${hhmm(t)}`;
    last = t;
  }
  if (last === minutes) return wet ? 'es regnet' : 'trocken';
  return wet ? `hält bis ${hhmm(last)} an` : `trocken bis ${hhmm(last)}`;
}
export const rainWord = (v: number) => (v < 1 ? 'leicht' : v < 4 ? 'mäßig' : 'stark');
export const valueText = (id: WkId, scale: keyof typeof WK_SCALES, v: number | null): string =>
  v == null ? '' : id === 'rain' && v < 0.1 ? 'trocken' : WK_SCALES[scale].format(v) + WK_SCALES[scale].short;
