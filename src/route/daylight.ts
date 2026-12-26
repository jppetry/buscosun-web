/**
 * Daylight check of the route result (phase TE, `audit/tour-ergebnis.md` §5): pure astronomy on the timing that
 * `computeTimingIterated` already produced (sample ETAs incl. breaks and wind). No data source, no React, no window.
 *
 * Thresholds as in `src/sea/seaTrip.ts` (not imported: the sea chunk stays out of the route chunk). The horizon is flat:
 * no terrain shading, a valley or a north slope gets dark earlier — the UI says so.
 */
import { sunAltitudeDeg } from '../photo/sun';

/** Sunset / sunrise including standard refraction (deg). */
export const SUN_HORIZON_DEG = -0.833;
/** End of civil dusk (deg). */
export const SUN_CIVIL_DEG = -6;
/** Arrival less than this before sunset is "knapp" (min). `set` */
export const DAYLIGHT_RESERVE_MIN = 60;

export type Light = 'hell' | 'daemmerung' | 'dunkel';
export type ArrivalLight = 'ok' | 'knapp' | 'daemmerung' | 'dunkel';

/** Chip next to the verdict (status ≠ ok). The verdict itself is not touched. */
export const DAYLIGHT_CHIP: Record<Exclude<ArrivalLight, 'ok'>, string> = {
  knapp: 'knapp vor Dunkelheit',
  daemmerung: 'Ankunft in der Dämmerung',
  dunkel: 'Ankunft im Dunkeln',
};

const MIN = 60_000;
const alt = (ms: number, lat: number, lon: number) => sunAltitudeDeg(new Date(ms), lat, lon);
const upAt = (ms: number, lat: number, lon: number) => alt(ms, lat, lon) > SUN_HORIZON_DEG;

export function lightAt(ms: number, lat: number, lon: number): Light {
  const a = alt(ms, lat, lon);
  return a > SUN_HORIZON_DEG ? 'hell' : a > SUN_CIVIL_DEG ? 'daemmerung' : 'dunkel';
}

/**
 * Minute scan as `seaPlanner.sunAround` (copied, not imported): the first minute of the other state, forward or backward,
 * within 24 h. A backward hit is returned as the first minute of the CURRENT state, so both directions name the same
 * minute for the same crossing.
 */
function flip(t: number, dir: 1 | -1, lat: number, lon: number): number | null {
  const up = upAt(t, lat, lon);
  for (let m = 1; m <= 1440; m++) if (upAt(t + dir * m * MIN, lat, lon) !== up) return dir > 0 ? t + m * MIN : t - m * MIN + MIN;
  return null;
}

/** Sun up: the coming sunset. Sun down: the sunset before. null when there is none within 24 h. */
export function sunsetNear(ms: number, lat: number, lon: number): number | null {
  return flip(ms, upAt(ms, lat, lon) ? 1 : -1, lat, lon);
}

/** Sun down: the coming sunrise. Sun up: the sunrise before. null when there is none within 24 h. */
export function sunriseNear(ms: number, lat: number, lon: number): number | null {
  return flip(ms, upAt(ms, lat, lon) ? -1 : 1, lat, lon);
}

/** Day, or which half of the night: the sun sinks until solar midnight (evening) and rises after it (before dawn). */
type Phase = 'day' | 'evening' | 'predawn';
function phaseAt(ms: number, lat: number, lon: number): Phase {
  const a = alt(ms, lat, lon);
  if (a > SUN_HORIZON_DEG) return 'day';
  return alt(ms + 10 * MIN, lat, lon) < a ? 'evening' : 'predawn';
}

/** Sunset of the day `ms` belongs to (before dawn: the coming evening). */
function sunsetOfDay(ms: number, lat: number, lon: number): number | null {
  const ph = phaseAt(ms, lat, lon);
  if (ph !== 'predawn') return sunsetNear(ms, lat, lon);
  const rise = sunriseNear(ms, lat, lon);
  return rise == null ? null : sunsetNear(rise, lat, lon);
}

export interface DaylightTiming { arrivalMs: number; totalSec: number }
export interface DaylightSample { dist: number; lat: number; lon: number; etaMs: number }

export interface DaylightCheck {
  status: ArrivalLight;
  /** Light at arrival at the finish position. */
  arrivalLight: Light;
  /** Sunset at the finish on the arrival day (header). */
  sunsetMs: number | null;
  /** sunset − arrival (min); negative = after sunset. */
  reserveMin: number | null;
  /** First sample whose ETA lies after sunset at ITS position. */
  firstDark: { km: number; dist: number; etaMs: number; light: Light } | null;
  /** Start before sunrise at the start point (info, alpine start). */
  startDark: { sunriseMs: number } | null;
  /** Start so that the arrival meets the sunset (fixed travel time, no wind recompute). */
  latestStartMs: number | null;
  /** The same with `DAYLIGHT_RESERVE_MIN` reserve. */
  latestStartReserveMs: number | null;
  /** The tour lasts longer than the daylight span of that day. */
  flag: 'nicht_an_einem_tag' | null;
}

const EMPTY: DaylightCheck = {
  status: 'ok', arrivalLight: 'hell', sunsetMs: null, reserveMin: null, firstDark: null, startDark: null,
  latestStartMs: null, latestStartReserveMs: null, flag: null,
};

export function daylightCheck(timing: DaylightTiming, samples: readonly DaylightSample[]): DaylightCheck {
  if (!samples.length || !Number.isFinite(timing.arrivalMs)) return EMPTY;
  const first = samples[0];
  const fin = samples[samples.length - 1];
  const totalMs = Math.max(0, timing.totalSec) * 1000;
  const arrival = timing.arrivalMs;
  const startMs = arrival - totalMs;

  // arrival at the finish
  const arrivalLight = lightAt(arrival, fin.lat, fin.lon);
  const sunsetMs = sunsetOfDay(arrival, fin.lat, fin.lon);
  const reserveMin = sunsetMs == null ? null : (sunsetMs - arrival) / MIN;
  const status: ArrivalLight = arrivalLight !== 'hell' ? arrivalLight
    : reserveMin != null && reserveMin < DAYLIGHT_RESERVE_MIN ? 'knapp' : 'ok';

  // first sample after sunset at its own position (all samples, not only the finish)
  let firstDark: DaylightCheck['firstDark'] = null;
  for (const s of samples) {
    if (phaseAt(s.etaMs, s.lat, s.lon) === 'evening') {
      firstDark = { km: s.dist / 1000, dist: s.dist, etaMs: s.etaMs, light: lightAt(s.etaMs, s.lat, s.lon) };
      break;
    }
  }

  // start before sunrise at the start point
  const startPh = phaseAt(startMs, first.lat, first.lon);
  const rise = startPh === 'predawn' ? sunriseNear(startMs, first.lat, first.lon) : null;
  const startDark = rise != null ? { sunriseMs: rise } : null;

  // latest start: arrival at sunset (finish, arrival day), sunset recomputed once at the new arrival
  let latestStartMs: number | null = null;
  let flag: DaylightCheck['flag'] = null;
  let s = sunsetMs;
  for (let pass = 0; pass < 2 && s != null; pass++) {
    latestStartMs = s - totalMs;
    s = sunsetOfDay(latestStartMs + totalMs, fin.lat, fin.lon);
  }
  if (latestStartMs != null && s != null) latestStartMs = s - totalMs;
  if (s != null) {
    const dayRise = sunriseNear(s - MIN, fin.lat, fin.lon);
    if (dayRise != null && totalMs > s - dayRise) { latestStartMs = null; flag = 'nicht_an_einem_tag'; }
  }
  const latestStartReserveMs = latestStartMs == null ? null : latestStartMs - DAYLIGHT_RESERVE_MIN * MIN;

  return { status, arrivalLight, sunsetMs, reserveMin, firstDark, startDark, latestStartMs, latestStartReserveMs, flag };
}
