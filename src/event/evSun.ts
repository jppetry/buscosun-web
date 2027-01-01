/** Event planner — the sun on the event day, in the hours of the event's clock (`computeLightWindows` takes the day of the browser). */
import { sunAltitudeDeg } from '../photo/sun';
import { evMs } from './evTime';

const HORIZON = -0.833, DUSK = -6, STEP_MIN = 2;
export interface EvSun { dawn: number; rise: number; set: number; dusk: number }

export function evSun(dateISO: string, lat: number, lon: number): EvSun | null {
  let prev = sunAltitudeDeg(new Date(evMs(dateISO, 0)), lat, lon), dawn: number | null = null, rise: number | null = null, set: number | null = null, dusk: number | null = null;
  for (let m = STEP_MIN; m <= 30 * 60 && dusk === null; m += STEP_MIN) {
    const h = m / 60, alt = sunAltitudeDeg(new Date(evMs(dateISO, h)), lat, lon);
    if (alt > prev) {
      if (dawn === null && prev < DUSK && alt >= DUSK) dawn = h;
      if (rise === null && prev < HORIZON && alt >= HORIZON) rise = h;
    } else if (rise !== null) {
      if (set === null && prev >= HORIZON && alt < HORIZON) set = h;
      if (prev >= DUSK && alt < DUSK) dusk = h;
    }
    prev = alt;
  }
  return dawn !== null && rise !== null && set !== null && dusk !== null ? { dawn, rise, set, dusk } : null;
}
