/**
 * Sun and moon over a place for the sky picture of the dashboard (audit/dashboard.md §14) — pure, low-precision formulas
 * (about 0.3° for the sun, 1° for the moon), good enough for a drawing and for "when does the sun clear the ridge".
 */
const RAD = Math.PI / 180;
const days = (ms: number) => ms / 86_400_000 - 10_957.5; // since J2000

export interface SkyPos { alt: number; az: number }

function horizontal(ms: number, lat: number, lon: number, ra: number, dec: number): SkyPos {
  const h = (280.16 + 360.9856235 * days(ms)) * RAD + lon * RAD - ra, f = lat * RAD;
  return {
    alt: Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(h)) / RAD,
    az: (Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(f) - Math.tan(dec) * Math.cos(f)) / RAD + 540) % 360,
  };
}
function equatorial(l: number, b: number): [number, number] {
  const e = 23.4397 * RAD;
  return [Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))];
}
function sunLongitude(ms: number): number {
  const m = (357.5291 + 0.98560028 * days(ms)) * RAD;
  return m + (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 102.9372 + 180) * RAD;
}

export function sunAt(ms: number, lat: number, lon: number): SkyPos {
  const [ra, dec] = equatorial(sunLongitude(ms), 0);
  return horizontal(ms, lat, lon, ra, dec);
}

/** `phase` = degrees ahead of the sun: 0 new, 90 first quarter, 180 full, 270 last quarter. */
export function moonAt(ms: number, lat: number, lon: number): SkyPos & { phase: number } {
  const d = days(ms), m = (134.963 + 13.064993 * d) * RAD;
  const l = (218.316 + 13.176396 * d) * RAD + 6.289 * RAD * Math.sin(m), b = 5.128 * RAD * Math.sin((93.272 + 13.22935 * d) * RAD);
  const [ra, dec] = equatorial(l, b);
  return { ...horizontal(ms, lat, lon, ra, dec), phase: ((((l - sunLongitude(ms)) / RAD) % 360) + 360) % 360 };
}

/** Upper rim with refraction. */
export const SUNRISE_ALT = -0.833;
const STEP = 3 * 60_000;
export interface SunDay {
  /** Sunrise and sunset over a flat horizon; null where the sun does not cross it that day. */
  up: number | null; down: number | null;
  /** Spans in which the sun stands above the real skyline. */
  seen: Array<[number, number]>;
  /** Azimuth of the sunrise — how wide the picture has to be. */
  upAz: number;
}
export function sunDay(from: number, to: number, lat: number, lon: number, skyline: (az: number) => number): SunDay {
  const out: SunDay = { up: null, down: null, seen: [], upAz: 90 };
  let open: [number, number] | null = null;
  for (let t = from; t < to; t += STEP) {
    const s = sunAt(t, lat, lon);
    if (s.alt > SUNRISE_ALT) { if (out.up == null) { out.up = t; out.upAz = s.az; } out.down = t; }
    if (s.alt > skyline(s.az)) { if (open) open[1] = t; else { open = [t, t]; out.seen.push(open); } } else open = null;
  }
  return out;
}
