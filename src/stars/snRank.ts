/** Stargazing — which districts have the best night, and at which time the clock of the page starts. Pure. */
import type { Place } from '../fire/footprint/places';
import { cityOf, kmBetween, sbAt, type SnLight } from './snLight';
import { judgeNight, snNight, type SnJudge, type SnNight, type SnStep } from './snNight';
import type { SnCountry, SnDistrict } from './snPlaces';
import { limitOf } from './snSky';

const QUARTER = 900_000;
export const toQuarter = (ms: number): number => Math.round(ms / QUARTER) * QUARTER;
/** Now if it is dark, else the middle of the longest good time, else the best moment. Always between sunset and sunrise. */
export function startMs(night: SnNight, j: SnJudge | null, nowMs: number): number {
  if (nowMs >= night.darkFrom && nowMs < night.darkTo) return toQuarter(nowMs);
  const w = j && [...j.windows].sort((a, b) => b.sum - a.sum)[0];
  return toQuarter(w ? (w.a + w.b) / 2 : j?.peak ? j.peak.ms : (night.darkFrom + night.darkTo) / 2);
}

export interface SnRankIn { light: SnLight; date: string; n: number; stepsAt: (lat: number, lon: number) => SnStep[] | null; runMs: number; nowMs: number }
export interface SnRow { key: string; name: string; cc: SnCountry; mid: Place; dark: Place; judge: SnJudge }
const middles = new WeakMap<SnDistrict, Place>();
/** The place nearest to the middle of all places of the district. */
function middle(d: SnDistrict): Place {
  let m = middles.get(d);
  if (!m) {
    const lat = d.places.reduce((a, p) => a + p.lat, 0) / d.places.length, lon = d.places.reduce((a, p) => a + p.lon, 0) / d.places.length;
    middles.set(d, (m = d.places.reduce((a, p) => (kmBetween(lat, lon, p.lat, p.lon) < kmBetween(lat, lon, a.lat, a.lon) ? p : a))));
  }
  return m;
}
export function judgeAt(x: SnRankIn, lat: number, lon: number, night = snNight(x.n, x.date, lat, lon), moonLat = lat, moonLon = lon): SnJudge | null {
  const steps = x.stepsAt(lat, lon), sb = sbAt(x.light, lat, lon);
  return steps && sb != null ? judgeNight(night, steps, limitOf(cityOf(sb), moonLat, moonLon), x.runMs, x.nowMs) : null;
}
/** Districts of more than one place, the best first. Sorted with sun and moon of the nearest full degree, what is shown is counted exactly. */
export function rankDistricts(all: SnDistrict[], x: SnRankIn, count = 25): SnRow[] {
  const nights = new Map<string, SnNight>(), rough: { d: SnDistrict; mid: Place; score: number }[] = [];
  for (const d of all) {
    if (d.places.length < 2) continue;
    const mid = middle(d), la = Math.round(mid.lat), lo = Math.round(mid.lon), key = `${la},${lo}`;
    let night = nights.get(key);
    if (!night) nights.set(key, (night = snNight(x.n, x.date, la, lo)));
    const j = judgeAt(x, mid.lat, mid.lon, night, la, lo);
    if (j?.stage) rough.push({ d, mid, score: j.score });
  }
  return rough.sort((a, b) => b.score - a.score).slice(0, count).flatMap(({ d, mid }) => {
    const judge = judgeAt(x, mid.lat, mid.lon), sb = (p: Place) => sbAt(x.light, p.lat, p.lon) ?? 0;
    return judge?.stage ? [{ key: d.key, name: d.name, cc: d.cc, mid, dark: d.places.reduce((a, p) => (sb(p) > sb(a) ? p : a)), judge }] : [];
  }).sort((a, b) => b.judge.score - a.judge.score);
}
