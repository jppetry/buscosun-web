/** Stargazing — the sky over a place at a moment: sun, moon and how faint a star may be. Pure. */
import { altAz, moonAt, sidereal, sunAt, type SnMoon } from './snAstro';
import { limitMag, skyBrightness } from './snDark';

export interface SnPlace { lat: number; lon: number }
/** Heights and compass directions in degrees. */
export interface SnSkyAt { lst: number; sun: number; sunAz: number; moon: number; moonAz: number; m: SnMoon }

const known = new Map<string, SnSkyAt>();
export function skyAt(lat: number, lon: number, ms: number): SnSkyAt {
  const key = `${lat}|${lon}|${ms}`, old = known.get(key);
  if (old) return old;
  const lst = sidereal(ms, lon), s = sunAt(ms), m = moonAt(ms), [sun, sunAz] = altAz(s.ra, s.dec, lst, lat), [raw, moonAz] = altAz(m.ra, m.dec, lst, lat);
  const out = { lst, sun, sunAz, moon: m.seenAlt(raw), moonAz, m };
  if (known.size > 20_000) known.clear();
  known.set(key, out);
  return out;
}

/** Faintest star over the time at a place with this much town light (`city` as in `snDark.ts`). */
export const limitOf = (city: number, lat: number, lon: number) => (ms: number): number => {
  const s = skyAt(lat, lon, ms);
  return limitMag(skyBrightness({ city, moonAlt: s.moon, ill: s.m.ill, sunAlt: s.sun }));
};
