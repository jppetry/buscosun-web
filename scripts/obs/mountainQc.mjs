/**
 * mountainQc.mjs — Fusion 15 (mountain measurements), task B2: which temperature of the mountain networks `imis`, `tirol`, `bz`
 * (`glacier/v1/stn`, phase GO/GI) is usable as a measurement for buscosun Fusion. Pure functions, no I/O, no network.
 *
 * Every rule returns a verdict for ONE temperature value: `keep`, `flag` (usable, but marked) or `drop` (not usable), with the
 * reason. `qcTemperature` runs them in a fixed order and combines them (any drop ⇒ drop, else any flag ⇒ flag, else keep).
 *
 *   contract   the checks of the producer (`checkReading` of `src/glacier/glacierStationContract.ts`, the module
 *              `scripts/glacier/stations.mjs` imports them from): range, jump, stuck against the station's earlier values. Reused by
 *              import, not copied. (Its age limit of 3 h is wider than `MQC_MAX_AGE_MIN` below and never decides here.)
 *   age        decision 4 (Jan 28.11.): only values at most 90 min old when the slot is written.
 *   position   the catalogue elevation differs from the GLO-30 cell at the catalogue coordinates by more than 50 m ⇒ drop (the
 *              coordinates or the elevation are wrong, the lapse reduction to the target would be wrong by > 0,3 K).
 *   buried     over the last 24 h every value lies within ±1 K of 0 °C and the range is below `MQC_BURIED_RANGE_K` ⇒ drop (a sensor
 *              in the snow pack reads the pack, not the air). The second form — the station's own snow depth above the sensor
 *              height — needs a sensor height; none of the three catalogues carries one (`sensorHeightCm` stays null ⇒ no verdict).
 *   radiation  sun above `MQC_RAD_SUN_ELEV_DEG`, a network without forced ventilation, and (where the station measures wind) wind
 *              below `MQC_RAD_WIND_MS` ⇒ flag (never drop: the error is a warm bias of unknown size, not a broken value).
 *   neighbours the value against the median of the other stations within 30 km, each brought to the station's elevation with
 *              6,5 K/km: more than `MQC_NB_FLAG_K` ⇒ flag, more than `MQC_NB_DROP_K` ⇒ drop; fewer than three neighbours ⇒ no verdict.
 *              The caller hands in only neighbour values that passed the other rules (no circular verdicts).
 *
 * Constants carry `origin` as the project uses it: `set` = chosen, not measured.
 */
import { checkReading } from '../../src/glacier/glacierStationContract.ts';
import { cosZenith } from '../glacier/lib/meltcore.mjs';

const MIN = 60_000, HOUR = 3_600_000;

/** Decision 4 (Jan 28.11.2026): the mountain file carries only values at most this old. */
export const MQC_MAX_AGE_MIN = 90;
/** Largest |GLO-30 cell − catalogue elevation| a station may have. */
export const MQC_ELEV_MAX_DIFF_M = 50;
/** Buried sensor: every value of the window within ±this of 0 °C … */
export const MQC_BURIED_ZERO_K = 1;
/** … and the range (max − min) of the window below this. */
export const MQC_BURIED_RANGE_K = 0.5;
/** Window of the buried rule and the least number of values (distinct stamps) it needs. */
export const MQC_BURIED_WINDOW_H = 24;
export const MQC_BURIED_MIN_N = 18;
/** Radiation error: sun elevation above this (degrees) … */
export const MQC_RAD_SUN_ELEV_DEG = 10;
/** … and wind below this (m/s, 10-min/30-min mean of the station) where the station measures wind. */
export const MQC_RAD_WIND_MS = 2;
/** Networks whose temperature sensor is force-ventilated. No catalogue says it; all three are taken as naturally ventilated. */
export const MQC_VENTILATED = Object.freeze({ imis: false, tirol: false, bz: false });
/** Neighbours: radius, lapse rate of the reduction, least number, flag and drop limits (K). */
export const MQC_NB_RADIUS_KM = 30;
export const MQC_LAPSE_K_PER_M = 0.0065;
export const MQC_NB_MIN = 3;
export const MQC_NB_FLAG_K = 4;
export const MQC_NB_DROP_K = 8;

/** The constants with their origin, for reports. Decisions of Jan are `set` by Jan (decision n). */
export const MQC_CONSTANTS = Object.freeze({
  maxAgeMin: { v: MQC_MAX_AGE_MIN, origin: 'set', note: 'decision 4, Jan 28.11.' },
  elevMaxDiffM: { v: MQC_ELEV_MAX_DIFF_M, origin: 'set', note: 'Jan 28.11.' },
  buriedZeroK: { v: MQC_BURIED_ZERO_K, origin: 'set', note: 'Jan 28.11.' },
  buriedRangeK: { v: MQC_BURIED_RANGE_K, origin: 'set' },
  buriedWindowH: { v: MQC_BURIED_WINDOW_H, origin: 'set', note: 'Jan 28.11.' },
  buriedMinN: { v: MQC_BURIED_MIN_N, origin: 'set' },
  radSunElevDeg: { v: MQC_RAD_SUN_ELEV_DEG, origin: 'set' },
  radWindMs: { v: MQC_RAD_WIND_MS, origin: 'set' },
  ventilated: { v: MQC_VENTILATED, origin: 'set', note: 'no catalogue gives the shield type' },
  nbRadiusKm: { v: MQC_NB_RADIUS_KM, origin: 'set', note: 'Jan 28.11.' },
  lapseKPerM: { v: MQC_LAPSE_K_PER_M, origin: 'set', note: 'Jan 28.11.; = STANDARD_LAPSE_PER_M of buscosun Fusion' },
  nbMin: { v: MQC_NB_MIN, origin: 'set', note: 'Jan 28.11.' },
  nbFlagK: { v: MQC_NB_FLAG_K, origin: 'set' },
  nbDropK: { v: MQC_NB_DROP_K, origin: 'set', note: '= ANCHOR_MAX.temperature of buscosun Fusion' },
});

export const MQC_RULES = Object.freeze(['contract', 'age', 'position', 'buried', 'radiation', 'neighbours']);

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const keep = (rule, why) => ({ rule, verdict: 'keep', why });
const flag = (rule, why) => ({ rule, verdict: 'flag', why });
const drop = (rule, why) => ({ rule, verdict: 'drop', why });
const none = (rule, why) => ({ rule, verdict: 'keep', why, noVerdict: true });
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * contract — `checkReading` of the producer on the temperature of one reading. `reading` = `{ id, ms, v: { t, … }, older? }` (the
 * StnReading shape), `history` = the station's earlier accepted values, newest first (`stnHistoryOf`). Only the verdict on `t`.
 */
export function checkContract(reading, src, nowMs, history = []) {
  const { entry, rejected } = checkReading(reading, src, nowMs, history);
  const r = rejected.find(([, what]) => what === 't');
  if (r) return drop('contract', r[2]);
  if (!entry || !(isNum(entry.v?.t) || isNum(entry.older?.t?.v))) return drop('contract', 'no temperature');
  return keep('contract', 'passes');
}

/** age — `valueMs` = the stamp of the temperature, `writtenMs` = when the slot is written. */
export function checkAge(valueMs, writtenMs, maxAgeMin = MQC_MAX_AGE_MIN) {
  if (!isNum(valueMs) || !isNum(writtenMs)) return drop('age', 'no stamp');
  const min = (writtenMs - valueMs) / MIN;
  return min > maxAgeMin ? drop('age', `${Math.round(min)} min old (> ${maxAgeMin})`) : keep('age', `${Math.round(min)} min old`);
}

/** position — `terrain` = the station's row of `station-terrain.json` (`demMinusCat` = GLO-30 cell − catalogue elevation, m). */
export function checkPosition(terrain, maxDiffM = MQC_ELEV_MAX_DIFF_M) {
  const d = terrain?.demMinusCat;
  if (!isNum(d)) return none('position', terrain?.why ? `no DEM verdict (${terrain.why})` : 'no DEM verdict');
  return Math.abs(d) > maxDiffM ? drop('position', `DEM ${d > 0 ? '+' : ''}${r1(d)} m against the catalogue (> ${maxDiffM})`) : keep('position', `DEM ${r1(d)} m`);
}

/**
 * buried — `series` = the station's temperatures `{ ms, t }` (any order) up to and including the value judged at `atMs`. Form 1: in
 * the last `MQC_BURIED_WINDOW_H` hours at least `MQC_BURIED_MIN_N` distinct stamps, every value within ±`MQC_BURIED_ZERO_K` of 0 °C,
 * range < `MQC_BURIED_RANGE_K` ⇒ drop. Form 2: `snowCm` > `sensorHeightCm` ⇒ drop — only when a sensor height is known.
 */
export function checkBuried(series, atMs, { snowCm = null, sensorHeightCm = null } = {}) {
  if (isNum(snowCm) && isNum(sensorHeightCm) && snowCm > sensorHeightCm) return drop('buried', `snow ${Math.round(snowCm)} cm above the sensor at ${Math.round(sensorHeightCm)} cm`);
  const seen = new Set();
  const w = (series ?? []).filter((p) => isNum(p?.t) && isNum(p?.ms) && p.ms <= atMs && atMs - p.ms <= MQC_BURIED_WINDOW_H * HOUR && !seen.has(p.ms) && !!seen.add(p.ms));
  if (w.length < MQC_BURIED_MIN_N) return none('buried', `${w.length} values in ${MQC_BURIED_WINDOW_H} h (< ${MQC_BURIED_MIN_N})`);
  let lo = Infinity, hi = -Infinity;
  for (const p of w) { if (p.t < lo) lo = p.t; if (p.t > hi) hi = p.t; }
  const nearZero = lo >= -MQC_BURIED_ZERO_K && hi <= MQC_BURIED_ZERO_K;
  const range = hi - lo;
  if (nearZero && range < MQC_BURIED_RANGE_K) return drop('buried', `24 h within ${r1(lo)} … ${r1(hi)} °C (range ${r1(range)} K < ${MQC_BURIED_RANGE_K}) at ${w.length} values`);
  return keep('buried', `24 h ${r1(lo)} … ${r1(hi)} °C`);
}

/** Sun elevation in degrees at the place and instant (cos zenith of `scripts/glacier/lib/meltcore.mjs`, Spencer 1971). */
export function sunElevationDeg(lat, lon, ms) {
  const c = Math.max(-1, Math.min(1, cosZenith(lat, lon, ms)));
  return (Math.asin(c) * 180) / Math.PI;
}

/** radiation — `{ lat, lon, ms, net, ff }`: `ff` = the station's wind at the stamp (m/s), `null` where it measures none. */
export function checkRadiation({ lat, lon, ms, net, ff = null }) {
  if (MQC_VENTILATED[net] !== false) return keep('radiation', MQC_VENTILATED[net] ? 'ventilated' : `network ${net} not rated`);
  const el = sunElevationDeg(lat, lon, ms);
  if (!(el > MQC_RAD_SUN_ELEV_DEG)) return keep('radiation', `sun ${r1(el)}°`);
  if (isNum(ff)) return ff < MQC_RAD_WIND_MS ? flag('radiation', `sun ${r1(el)}°, wind ${r1(ff)} m/s (< ${MQC_RAD_WIND_MS}), not ventilated`) : keep('radiation', `sun ${r1(el)}°, wind ${r1(ff)} m/s`);
  return flag('radiation', `sun ${r1(el)}°, no wind measured, not ventilated`);
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

/**
 * neighbours — `st` = `{ id, lat, lon, elev }`, `t` = its value, `others` = `[{ id, lat, lon, elev, t }]` (values that passed the
 * other rules; the station itself is skipped). Each neighbour within `MQC_NB_RADIUS_KM` is brought to the station's elevation:
 * t + (elev_n − elev_s)·6,5 K/km. Returns the verdict plus `ref` (the median) and `n`.
 */
export function checkNeighbours(st, t, others) {
  const adj = [], dz = [];
  for (const o of others ?? []) {
    if (o.id === st.id || !isNum(o.t) || !isNum(o.elev) || !isNum(st.elev)) continue;
    if (distanceKm(st.lat, st.lon, o.lat, o.lon) > MQC_NB_RADIUS_KM) continue;
    adj.push(o.t + (o.elev - st.elev) * MQC_LAPSE_K_PER_M);
    dz.push(st.elev - o.elev);
  }
  if (adj.length < MQC_NB_MIN) return { ...none('neighbours', `${adj.length} neighbours within ${MQC_NB_RADIUS_KM} km (< ${MQC_NB_MIN})`), n: adj.length, ref: null };
  const ref = median(adj), d = t - ref;
  const txt = `${d > 0 ? '+' : ''}${r1(d)} K against the median ${r1(ref)} °C of ${adj.length} neighbours`;
  const v = Math.abs(d) > MQC_NB_DROP_K ? drop('neighbours', txt) : Math.abs(d) > MQC_NB_FLAG_K ? flag('neighbours', txt) : keep('neighbours', txt);
  // `dzMedian` = station elevation minus the median neighbour elevation (m) — positive: the station stands above its neighbours
  return { ...v, n: adj.length, ref, d, dzMedian: median(dz) };
}

/** Any drop ⇒ drop; else any flag ⇒ flag; else keep. The first deciding rule is named as `by`. */
export function combine(results) {
  const d = results.find((r) => r.verdict === 'drop');
  if (d) return { verdict: 'drop', by: d.rule, why: d.why, results };
  const f = results.find((r) => r.verdict === 'flag');
  if (f) return { verdict: 'flag', by: f.rule, why: f.why, results };
  return { verdict: 'keep', by: null, why: null, results };
}

/**
 * The rules before the neighbour check for one temperature value. `x` = `{ reading, src, writtenMs, history, valueMs, terrain,
 * series, snowCm, sensorHeightCm, st: { lat, lon, net }, ff }`. Returns the combined verdict; the neighbour check is added by
 * `withNeighbours` once all stations of the slot are judged.
 */
export function qcOwn(x) {
  const res = [
    checkContract(x.reading, x.src, x.writtenMs, x.history),
    checkAge(x.valueMs, x.writtenMs),
    checkPosition(x.terrain),
    checkBuried(x.series, x.valueMs, { snowCm: x.snowCm ?? null, sensorHeightCm: x.sensorHeightCm ?? null }),
    checkRadiation({ lat: x.st.lat, lon: x.st.lon, ms: x.valueMs, net: x.st.net, ff: x.ff ?? null }),
  ];
  return combine(res);
}

/** Adds the neighbour verdict to an own verdict (`others` = the values of the slot whose own verdict is not `drop`). */
export function withNeighbours(own, st, t, others) {
  const nb = checkNeighbours(st, t, others);
  return { ...combine([...own.results, nb]), nb };
}
