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
 *   age        decision 4 (Jan 28.11.): only values at most 90 min old when the slot is written. B2b: a value that changed under an
 *              unchanged stamp counts from the previous slot (`freshnessOf`, marked `stampUnreliable`); unchanged value and stamp age on.
 *   position   B2b: the GLO-30 cell at the catalogue coordinates lies more than 50 m ABOVE or more than 150 m BELOW the catalogue
 *              elevation ⇒ drop (the coordinates or the elevation are wrong; a 30-m cell flattens summits, hence the wider margin below).
 *   buried     over the last 24 h every value lies within ±1 K of 0 °C and the range is below `MQC_BURIED_RANGE_K` ⇒ drop (a sensor
 *              in the snow pack reads the pack, not the air). The second form — the station's own snow depth above the sensor
 *              height — needs a sensor height; none of the three catalogues carries one (`sensorHeightCm` stays null ⇒ no verdict).
 *   radiation  sun above `MQC_RAD_SUN_ELEV_DEG`, a network without forced ventilation, and (where the station measures wind) wind
 *              below `MQC_RAD_WIND_MS` ⇒ flag (never drop, no consequence: a marker whose size the report measures).
 *   neighbours the value against the median of the other stations within 40 km AND within ±300 m of the station's elevation, each
 *              brought to it with 6,5 K/km: more than `MQC_NB_FLAG_K` ⇒ flag, more than `MQC_NB_DROP_K` ⇒ drop; fewer than three ⇒ no verdict.
 *              The caller hands in only neighbour values that passed the other rules (no circular verdicts).
 *
 * Constants carry `origin` as the project uses it: `set` = chosen, not measured.
 */
import { checkReading } from '../../src/glacier/glacierStationContract.ts';
import { cosZenith } from '../glacier/lib/meltcore.mjs';

const MIN = 60_000, HOUR = 3_600_000;

/** Decision 4 (Jan 28.11.2026): the mountain file carries only values at most this old. */
export const MQC_MAX_AGE_MIN = 90;
/**
 * B2b: the GLO-30 cell may lie at most this far ABOVE the catalogue elevation … (a cell above the station's stated height means the
 * coordinates or the height are wrong; a summit station can only stand above its 30-m cell, never below it)
 */
export const MQC_DEM_ABOVE_MAX_M = 50;
/** … and at most this far BELOW it (a 30-m cell flattens a summit or ridge by tens of metres; more than this is a wrong position). */
export const MQC_DEM_BELOW_MAX_M = 150;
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
/**
 * Neighbours: radius, elevation band (only stations within ±band of the station's own elevation count — B2b: the first run's hits
 * were mostly valley cold pools and summits above them), lapse rate of the reduction, least number, flag and drop limits (K).
 */
export const MQC_NB_RADIUS_KM = 40;
export const MQC_NB_BAND_M = 300;
export const MQC_LAPSE_K_PER_M = 0.0065;
export const MQC_NB_MIN = 3;
export const MQC_NB_FLAG_K = 4;
export const MQC_NB_DROP_K = 8;

/** The constants with their origin, for reports. Decisions of Jan are `set` by Jan (decision n). */
export const MQC_CONSTANTS = Object.freeze({
  maxAgeMin: { v: MQC_MAX_AGE_MIN, origin: 'set', note: 'decision 4, Jan 28.11.' },
  demAboveMaxM: { v: MQC_DEM_ABOVE_MAX_M, origin: 'set', note: 'Jan 28.11. (B2b)' },
  demBelowMaxM: { v: MQC_DEM_BELOW_MAX_M, origin: 'set', note: 'Jan 28.11. (B2b)' },
  buriedZeroK: { v: MQC_BURIED_ZERO_K, origin: 'set', note: 'Jan 28.11.; not verified, no case in the archive' },
  buriedRangeK: { v: MQC_BURIED_RANGE_K, origin: 'set', note: 'not verified, no case in the archive' },
  buriedWindowH: { v: MQC_BURIED_WINDOW_H, origin: 'set', note: 'Jan 28.11.; not verified, no case in the archive' },
  buriedMinN: { v: MQC_BURIED_MIN_N, origin: 'set', note: 'not verified, no case in the archive' },
  radSunElevDeg: { v: MQC_RAD_SUN_ELEV_DEG, origin: 'set' },
  radWindMs: { v: MQC_RAD_WIND_MS, origin: 'set' },
  ventilated: { v: MQC_VENTILATED, origin: 'set', note: 'no catalogue gives the shield type' },
  nbRadiusKm: { v: MQC_NB_RADIUS_KM, origin: 'set', note: 'Jan 28.11. (B2b)' },
  nbBandM: { v: MQC_NB_BAND_M, origin: 'set', note: 'Jan 28.11. (B2b)' },
  lapseKPerM: { v: MQC_LAPSE_K_PER_M, origin: 'set', note: 'Jan 28.11.; = STANDARD_LAPSE_PER_M of buscosun Fusion' },
  nbMin: { v: MQC_NB_MIN, origin: 'set', note: 'Jan 28.11.' },
  nbFlagK: { v: MQC_NB_FLAG_K, origin: 'set' },
  nbDropK: { v: MQC_NB_DROP_K, origin: 'set', note: '= ANCHOR_MAX.temperature of buscosun Fusion' },
});

export const MQC_RULES = Object.freeze(['contract', 'age', 'position', 'buried', 'radiation', 'neighbours']);

/**
 * B4: stations the mountain file (`obs/v1m`) never carries, each with its reason. The position rule's permanent drops (GLO-30 cell
 * against the catalogue elevation, `station-terrain.json` of 28.11.2026, build 20261120-1; DEM − catalogue in brackets) and the
 * stations that do not measure free air. A new entry is a decision, not a measurement.
 */
export const MQC_EXCLUDED = Object.freeze({
  'bz:42700MS': 'position: St. Veit in Prags, GLO-30 +64 m above the catalogue 1285 m',
  'bz:61720WS': 'position: Abtei Piz Pisciadù, GLO-30 −250 m below the catalogue 2985 m',
  'tirol:72e43789-7f32-05ab-b35e-a1a6aa46353a': 'position: Franz-Senn-Hütte Kl Horntal, GLO-30 +74 m above the catalogue 2503 m',
  'tirol:8766d854-57e3-7431-b2b6-4b7f038cd1f6': 'position: Nachtweide, GLO-30 +79 m above the catalogue 2030 m',
  'tirol:94847e60-bd4c-9ddd-f2e5-6aee95b9f670': 'position: Mosesgipfel Windstation, GLO-30 −1037 m below the catalogue 2550 m',
  'tirol:a0d72b32-48f7-c4c2-c62f-47f637f8de9c': 'position: Silberspitze Schneemessung, GLO-30 +171 m above the catalogue 1941 m',
  'tirol:c7090291-4792-77cd-d84c-25bce6b29118': 'position: Dias, GLO-30 +65 m above the catalogue 2380 m',
  'tirol:d76794f6-f8bd-72ab-a449-99b347e88103': 'position: Medrigkopf, GLO-30 −287 m below the catalogue 2680 m',
  'tirol:dd47ae8b-054e-e7f0-4013-bad33013c3ba': 'position: Ganotzkogel, GLO-30 +188 m above the catalogue 2335 m',
  'tirol:edee7151-0f19-94ed-9e04-d455177dd851': 'position: Eselrücken, GLO-30 −440 m below the catalogue 2450 m',
  'tirol:45868281-809d-7913-e063-40900a0afd0f': 'siting: Felbertauerntunnel-Nordportal reads tunnel air',
});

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

/**
 * B2b — the time a value stands for, when the station's stamp cannot be trusted (Land Tirol: some stations deliver a NEW value under an
 * UNCHANGED stamp in consecutive slots). `cur` = `{ stampMs, t, writtenMs }` of this slot, `prev` = what this function returned for the
 * station's previous archived reading (`{ stampMs, t, writtenMs, effMs, stampUnreliable }`) or null:
 *   stamp moved (or no previous reading)        ⇒ the stamp
 *   stamp did not move, the value changed        ⇒ the previous slot's write time (age = time between the slots), `stampUnreliable`
 *   neither moved                                ⇒ whatever the previous reading stood for (so it ages and turns stale after 90 min)
 */
export function freshnessOf(cur, prev) {
  const base = { stampMs: cur.stampMs, t: cur.t, writtenMs: cur.writtenMs };
  if (!prev || prev.stampMs !== cur.stampMs) return { ...base, effMs: cur.stampMs, stampUnreliable: false };
  if (prev.t !== cur.t) return { ...base, effMs: prev.writtenMs, stampUnreliable: true };
  return { ...base, effMs: prev.effMs, stampUnreliable: prev.stampUnreliable };
}

/**
 * age — `valueMs` = the time the value stands for (its stamp, or `freshnessOf(...).effMs`), `writtenMs` = when the slot is written.
 * `stampUnreliable` only marks the result (verdict unchanged).
 */
export function checkAge(valueMs, writtenMs, maxAgeMin = MQC_MAX_AGE_MIN, { stampUnreliable = false } = {}) {
  if (!isNum(valueMs) || !isNum(writtenMs)) return drop('age', 'no stamp');
  const min = (writtenMs - valueMs) / MIN;
  const tag = stampUnreliable ? ' (stamp unreliable: value changed under the same stamp, age from the previous slot)' : '';
  const r = min > maxAgeMin ? drop('age', `${Math.round(min)} min old (> ${maxAgeMin})${tag}`) : keep('age', `${Math.round(min)} min old${tag}`);
  return stampUnreliable ? { ...r, stampUnreliable: true } : r;
}

/**
 * position — `terrain` = the station's row of `station-terrain.json` (`demMinusCat` = GLO-30 cell − catalogue elevation, m). Drop when
 * the cell lies more than `MQC_DEM_ABOVE_MAX_M` above or more than `MQC_DEM_BELOW_MAX_M` below the catalogue elevation.
 */
export function checkPosition(terrain, aboveMaxM = MQC_DEM_ABOVE_MAX_M, belowMaxM = MQC_DEM_BELOW_MAX_M) {
  const d = terrain?.demMinusCat;
  if (!isNum(d)) return none('position', terrain?.why ? `no DEM verdict (${terrain.why})` : 'no DEM verdict');
  if (d > aboveMaxM) return drop('position', `DEM +${r1(d)} m above the catalogue (> ${aboveMaxM})`);
  if (d < -belowMaxM) return drop('position', `DEM ${r1(d)} m below the catalogue (> ${belowMaxM})`);
  return keep('position', `DEM ${d > 0 ? '+' : ''}${r1(d)} m`);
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
    if (Math.abs(o.elev - st.elev) > MQC_NB_BAND_M) continue;
    if (distanceKm(st.lat, st.lon, o.lat, o.lon) > MQC_NB_RADIUS_KM) continue;
    adj.push(o.t + (o.elev - st.elev) * MQC_LAPSE_K_PER_M);
    dz.push(st.elev - o.elev);
  }
  if (adj.length < MQC_NB_MIN) return { ...none('neighbours', `${adj.length} neighbours within ${MQC_NB_RADIUS_KM} km and ±${MQC_NB_BAND_M} m (< ${MQC_NB_MIN})`), n: adj.length, ref: null };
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
    // B2b: `fresh` = freshnessOf(...) of this reading; without it the stamp decides (as before B2b)
    checkAge(x.fresh ? x.fresh.effMs : x.valueMs, x.writtenMs, MQC_MAX_AGE_MIN, { stampUnreliable: !!x.fresh?.stampUnreliable }),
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
