/**
 * Stargazing — where sun, moon, planets and stars stand. Computed here, no data source. Pure. Angles in degrees, times in UTC ms.
 * Moon: main terms of the ELP series after Meeus; planets: mean elements 1800–2050 of NASA JPL. Checked against NASA JPL Horizons (0.1°),
 * timeanddate.com (eclipse of the sun) and NASA's table of lunar eclipses in `verify:stars`.
 */
const RAD = Math.PI / 180;
const sin = (x: number) => Math.sin(x * RAD), cos = (x: number) => Math.cos(x * RAD);
export const mod = (x: number, n: number) => ((x % n) + n) % n;
/** Days since J2000.0; `DT` = what the uniform time of the series is ahead of UTC. */
const days = (ms: number) => ms / 86_400_000 + 2440587.5 - 2451545;
const DT = 70_000;

function toEquator(l: number, b: number, d: number): { ra: number; dec: number } {
  const e = 23.4393 - 3.563e-7 * d, x = cos(b) * cos(l), y = cos(b) * sin(l) * cos(e) - sin(b) * sin(e), z = cos(b) * sin(l) * sin(e) + sin(b) * cos(e);
  return { ra: mod(Math.atan2(y, x) / RAD, 360), dec: Math.asin(z) / RAD };
}

export interface SnSpot { ra: number; dec: number }
/** `l` = longitude along the ecliptic, `r` = distance in astronomical units. */
export function sunAt(ms: number): SnSpot & { l: number; r: number } {
  const d = days(ms), g = mod(357.529 + 0.98560028 * d, 360), l = mod(280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g), 360);
  return { ...toEquator(l, 0, d), l, r: 1.00014 - 0.01671 * cos(g) - 0.00014 * cos(2 * g) };
}
/** Longitude of the sun for the equinox of 2000 — the clock of the meteor showers. */
export const solarLongitude = (ms: number): number => mod(sunAt(ms).l - 1.39697 * days(ms) / 36525, 360);

// argument multiples [D, M, N, F], coefficient (1e-6 degrees, for the distance m)
const LON = [[0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618], [0, 1, 0, 0, -185116], [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066], [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758], [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720], [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528], [0, 0, 1, -2, 10980], [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548], [2, 1, -1, 0, -7888], [2, 1, 0, 0, -6766], [1, 0, -1, 0, -5163], [1, 1, 0, 0, 4987], [2, -1, 1, 0, 4036], [2, 0, 2, 0, 3994], [4, 0, 0, 0, 3861], [2, 0, -3, 0, 3665]];
const LAT = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211], [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794], [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475], [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335]];
const DIST = [[0, 0, 1, 0, -20905355], [2, 0, -1, 0, -3699111], [2, 0, 0, 0, -2955968], [0, 0, 2, 0, -569925], [0, 1, 0, 0, 48888], [2, 0, -2, 0, 246158], [2, -1, -1, 0, -152138], [2, 0, 1, 0, -170733], [2, -1, 0, 0, -204586], [0, 1, -1, 0, -129620], [1, 0, 0, 0, 108743], [0, 1, 1, 0, 104755]];

/** `r` in km, `ill` = lit share 0..1, `wax` = growing, `seenAlt` = height as seen from the ground instead of the centre of the earth. */
export interface SnMoon extends SnSpot { l: number; b: number; r: number; ill: number; wax: boolean; seenAlt: (alt: number) => number }
export function moonAt(ms: number): SnMoon {
  const T = days(ms + DT) / 36525, L = 218.3164477 + 481267.88123421 * T, E = 1 - 0.002516 * T;
  const arg = [297.8501921 + 445267.1114034 * T, 357.5291092 + 35999.0502909 * T, 134.9633964 + 477198.8675055 * T, 93.272095 + 483202.0175233 * T];
  const sum = (rows: number[][], f: (x: number) => number) => rows.reduce((a, [d, m, n, k, c]) => a + c * (m ? E : 1) * f(d * arg[0] + m * arg[1] + n * arg[2] + k * arg[3]), 0);
  const l = mod(L + sum(LON, sin) / 1e6, 360), b = (sum(LAT, sin) - 2235 * sin(L)) / 1e6, r = 385000.56 + sum(DIST, cos) / 1000, s = sunAt(ms);
  const away = Math.acos(cos(b) * cos(l - s.l));
  return { ...toEquator(l, b, days(ms)), l, b, r, ill: (1 - Math.cos(away)) / 2, wax: mod(l - s.l, 360) < 180, seenAlt: (alt) => alt - Math.asin(6378.14 / r) / RAD * cos(alt) };
}

export type SnPlanet = 'merkur' | 'venus' | 'mars' | 'jupiter' | 'saturn';
// half axis, eccentricity, tilt, mean longitude, perihelion, node — each with its change per century
const ORBIT: Record<SnPlanet | 'erde', number[]> = {
  merkur: [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.2503235, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
  venus: [0.72333566, 0.0000039, 0.00677672, -0.00004107, 3.39467605, -0.0007889, 181.9790995, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
  erde: [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0, 0],
  mars: [1.52371034, 0.00001847, 0.0933941, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
  jupiter: [5.202887, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
  saturn: [9.53667594, -0.0012506, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
};
function aroundSun(p: SnPlanet | 'erde', T: number): [number, number, number] {
  const e = ORBIT[p], at = (k: number) => e[k] + e[k + 1] * T, a = at(0), ec = at(2), i = at(4), w = at(8), O = at(10), o = w - O, M = mod(at(6) - w, 360);
  let E = M + ec / RAD * sin(M);
  for (let k = 0; k < 8; k++) E += (M - (E - ec / RAD * sin(E))) / (1 - ec * cos(E));
  const x = a * (cos(E) - ec), y = a * Math.sqrt(1 - ec * ec) * sin(E);
  return [(cos(o) * cos(O) - sin(o) * sin(O) * cos(i)) * x + (-sin(o) * cos(O) - cos(o) * sin(O) * cos(i)) * y, (cos(o) * sin(O) + sin(o) * cos(O) * cos(i)) * x + (-sin(o) * sin(O) + cos(o) * cos(O) * cos(i)) * y, sin(o) * sin(i) * x + cos(o) * sin(i) * y];
}
/** `l` = longitude along the ecliptic, `phase` = angle sun–planet–earth, `mag` = brightness (Saturn without its ring). */
export function planetAt(p: SnPlanet, ms: number): SnSpot & { l: number; mag: number; phase: number } {
  const d = days(ms), T = d / 36525, h = aroundSun(p, T), e = aroundSun('erde', T), x = h[0] - e[0], y = h[1] - e[1], z = h[2] - e[2], D = Math.hypot(x, y, z), r = Math.hypot(...h), R = Math.hypot(...e);
  const l = mod(Math.atan2(y, x) / RAD + 1.39697 * T, 360), b = Math.asin(z / D) / RAD;
  const ph = Math.acos(Math.max(-1, Math.min(1, (r * r + D * D - R * R) / (2 * r * D)))) / RAD, q = 5 * Math.log10(r * D);
  const mag = p === 'merkur' ? -0.42 + q + 0.038 * ph - 0.000273 * ph * ph + 2e-6 * ph ** 3 : p === 'mars' ? -1.52 + q + 0.016 * ph : p === 'jupiter' ? -9.4 + q + 0.005 * ph : p === 'saturn' ? -8.9 + q + 0.044 * ph : -4.4 + q + 0.0009 * ph + 0.000239 * ph * ph - 6.5e-7 * ph ** 3;
  return { ...toEquator(l, b, d), l, mag, phase: ph };
}

/** A star's place of the year 2000 → today's. */
export function precess(ra: number, dec: number, ms: number): SnSpot {
  const y = days(ms) / 365.25;
  return { ra: ra + y * (0.0128123 + 0.0055675 * sin(ra) * Math.tan(Math.min(85, Math.max(-85, dec)) * RAD)), dec: dec + y * 0.0055675 * cos(ra) };
}
export const sidereal = (ms: number, lon: number): number => mod(280.46061837 + 360.98564736629 * days(ms) + lon, 360);
/** Height above the horizon and compass direction (0 = north, 90 = east), without the bending of light near the horizon. */
export function altAz(ra: number, dec: number, lst: number, lat: number): [number, number] {
  const h = lst - ra, s = sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(h);
  return [Math.asin(Math.max(-1, Math.min(1, s))) / RAD, mod(Math.atan2(-cos(dec) * sin(h), sin(dec) * cos(lat) - cos(dec) * cos(h) * sin(lat)) / RAD, 360)];
}

/** Eclipse of the sun at a place: covered share 0..1, offset of the moon and both radii in degrees, height of the sun. */
export function solarEclipse(ms: number, lat: number, lon: number): { covered: number; dx: number; dy: number; rs: number; rm: number; alt: number } {
  const s = sunAt(ms), m = moonAt(ms), lst = sidereal(ms, lon), p = 6378.14 / m.r, h = lst - m.ra, u = lat - 0.1924 * sin(2 * lat);
  const ra = m.ra + Math.atan2(-cos(u) * p * sin(h), cos(m.dec) - cos(u) * p * cos(h)) / RAD, dec = Math.atan2((sin(m.dec) - sin(u) * p) * cos(ra - m.ra), cos(m.dec) - cos(u) * p * cos(h)) / RAD;
  const [alt] = altAz(s.ra, s.dec, lst, lat), dx = (mod(ra - s.ra + 180, 360) - 180) * cos(s.dec), dy = dec - s.dec, sep = Math.hypot(dx, dy), rs = 0.26656 / s.r, rm = Math.asin(1737.4 / (m.r * (1 - p * sin(alt)))) / RAD;
  let covered = 0;
  if (sep <= Math.abs(rm - rs)) covered = rm >= rs ? 1 : (rm / rs) ** 2;
  else if (sep < rs + rm) {
    const a = Math.acos((sep * sep + rs * rs - rm * rm) / (2 * sep * rs)), b = Math.acos((sep * sep + rm * rm - rs * rs) / (2 * sep * rm));
    covered = (rs * rs * (a - Math.sin(2 * a) / 2) + rm * rm * (b - Math.sin(2 * b) / 2)) / (Math.PI * rs * rs);
  }
  return { covered, dx, dy, rs, rm, alt };
}
/** Share of the moon's width inside the dark shadow of the earth: from 1 total, below 0 no eclipse the eye would notice. */
export function moonShadow(ms: number): number {
  const s = sunAt(ms), m = moonAt(ms), dl = mod(m.l - s.l, 360) - 180, sep = Math.acos(cos(m.b) * cos(dl)) / RAD;
  const shadow = 1.01 * Math.asin(6378.14 / m.r) / RAD + 0.00244 / s.r - 0.26656 / s.r, rm = Math.asin(1737.4 / m.r) / RAD;
  return (shadow + rm - sep) / (2 * rm);
}
