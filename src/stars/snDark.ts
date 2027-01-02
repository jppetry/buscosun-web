/**
 * Stargazing — how bright the sky overhead is and how many stars are left. Pure. Light is counted in units of the natural night sky
 * (22 mag/arcsec²), so the parts simply add up. Values hold for a good night: snow, haze, lamps next to you and mountains are not in it.
 */
const mag = (units: number) => 22 - 2.5 * Math.log10(units), units = (m: number) => 10 ** ((22 - m) / 2.5);

/** Light of towns. `s` = sum of satellite light within 150 km (`scripts/stars/build-light.py`); fitted to 35 published measurements. */
const cityGlow = (s: number) => 0.2 + 0.014 * Math.max(0, s);
export const cityBrightness = (s: number): number => mag(1 + cityGlow(s));

/** Moonlight overhead after Krisciunas & Schaefer 1991 (extinction 0.25). `ill` = lit share 0..1. */
export function moonGlow(moonAlt: number, ill: number): number {
  if (moonAlt <= 0 || ill <= 0) return 0;
  const k = 0.25, z = 90 - moonAlt, rad = Math.PI / 180, air = (1 - 0.96 * Math.sin(z * rad) ** 2) ** -0.5, a = Math.acos(2 * Math.min(1, ill) - 1) / rad;
  const moon = 10 ** (-0.4 * (3.84 + 0.026 * a + 4e-9 * a ** 4)), scatter = 10 ** 5.36 * (1.06 + Math.cos(z * rad) ** 2) + 10 ** (6.15 - z / 40);
  return scatter * moon * 10 ** (-0.4 * k * air) * (1 - 10 ** (-0.4 * k)) / (34.08 * Math.exp(20.7233 - 0.92104 * 22));
}

/**
 * Twilight overhead, V band, Patat et al. 2006 (A&A 455, 385): 11.84 + 1.518 x − 0.057 x² for a sun 5° + x below the horizon, x up to 10;
 * their night level (21.6) taken off. Low places are brighter by 1/0.7 (same paper). Brighter than that the first slope goes on, beyond 15° it fades out
 * (the paper finds night level at 15° to 16°).
 */
export function twilightGlow(sunAlt: number): number {
  const x = -5 - sunAlt, at = (v: number) => (units(11.84 + 1.518 * v - (v > 0 ? 0.057 * v * v : 0)) - units(21.6)) / 0.7;
  return x <= 10 ? at(x) : at(10) * 0.25 ** (x - 10);
}

export interface SnLightIn { city: number; moonAlt: number; ill: number; sunAlt: number }
/** mag/arcsec² overhead: natural sky, towns, moon and twilight together. */
export const skyBrightness = (x: SnLightIn): number => mag(1 + cityGlow(x.city) + moonGlow(x.moonAlt, x.ill) + twilightGlow(x.sunAlt));
/** Faintest star the eye still sees. */
export const limitMag = (sb: number): number => 7.93 - 5 * Math.log10(10 ** (4.316 - sb / 5) + 1);

/** Stars of the catalogue up to magnitude −1, −0.5 … 6. */
const COUNT = [1, 2, 4, 10, 15, 23, 49, 93, 177, 288, 519, 921, 1627, 2851, 5044];
/** Visible stars up to a magnitude: half the sky, less near the horizon (0.36 of the catalogue). */
export function starCount(limit: number): number {
  const x = Math.min(15, Math.max(0, (limit + 1) * 2)), i = Math.min(13, Math.floor(x));
  return 0.36 * (x <= 14 ? COUNT[i] + (COUNT[i + 1] - COUNT[i]) * (x - i) : COUNT[14] * (1 + (x - 14) * 0.667));
}
/** „rund 1.250“ */
export const roundStars = (n: number): number => (n < 30 ? Math.round(n) : n < 300 ? Math.round(n / 10) * 10 : Math.round(n / 50) * 50);
