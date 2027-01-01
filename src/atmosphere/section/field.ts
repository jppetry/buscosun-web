/**
 * Vertical section — the numbers behind the picture (pure, no network; tests: `scripts/verify-section.mjs`).
 *
 * In the free air: ICON-D2 model levels (`atmo/v1`, one column per 0.1°), bilinear between the columns. At the ground: buscosun Fusion,
 * one own forecast per node (36 columns + every named place). Over the lowest 300 m the ground value fades into the model field.
 * Not in the data and therefore never drawn: updrafts, waves, rotors, jets between two summits.
 */
import type { FusionSource } from '../../pointForecast/fusion/fusionRelease';

/** Columns along the line, terrain samples, hours and the vertical step of the prepared field. */
export const K = 36, N = 360, HOURS = 37, DZ = 100;
/** Up to this height above ground (m) the ground value of Fusion fades into the model. */
export const BLEND_M = 300;
/** Wind shear shown from this vector change (km/h) over 300 m. */
export const SHEAR_KMH = 25;
export const LAPSE = 0.0065;
/** Power law for the estimate without model levels (same exponent as before, `DEFAULT_ALPHA`), held constant above this height. */
export const EST_ALPHA = 0.2, EST_TOP_M = 600;

/** peak, pass, town, h = free air over flat land, x = highest / lowest point of a line without names. */
export type SpotKind = 'p' | 's' | 't' | 'h' | 'x';
export interface GroundHour { w: number; g: number | null; dir: number | null; t: number; low: number | null; mid: number | null; high: number | null }
export interface Spot { n: string; t: SpotKind; /** 0…1 along the line. */ x: number; /** Drawn terrain height. */ z: number; /** Height of the place itself. */ e: number; /** `true`: a settlement („in …"); otherwise „bei …". */ town?: boolean; v?: (GroundHour | null)[] }
export interface Node { x: number; z: number; v: (GroundHour | null)[] }
export interface Balloon { name: string; at: number; x: number; km: number; levels: { z: number; w: number; dir: number | null; t: number | null }[] }
export interface Terrain {
  km: number; ter: number[]; /** Highest terrain behind the line: 3.5–8.5 km and 0.9–3.5 km. */ ridge: [number[], number[]];
  /** The line as [lat, lon], evenly spaced. */ line: [number, number][]; /** Bearing of the line per column (°). */ br: number[]; /** Bearing from start to end. */ be: number;
  map: { la: number; lo: number; km: number; img: string };
}
export interface Model {
  U: Int16Array; V: Int16Array; T: Int16Array; /** Potential temperature, (K − 280) · 100; null without pressure. */ Q: Int16Array | null; R: Uint8Array | null;
  nz: number; H: number; /** Model terrain per column. */ hs: number[] | null; cols: number; run: number | null; /** Estimated from the ground values, no model levels. */ est: boolean; why: string | null;
}
export interface Section extends Terrain, Model {
  t0: number; top: number; bot: number; spots: Spot[]; main: Spot; low: Spot; nodes: Node[]; source: FusionSource | null;
  /** Cloud ceiling of the DWD model per hour and column: m; 0 = none, negative = lies on the ground, null = no value. Undefined while it is still loading. */
  ceil: (number | null)[][] | null | undefined; balloon: Balloon | null; soil: Map<number, Soil>;
}
interface Soil { u: Float32Array; v: Float32Array; g: Float32Array; t: Float32Array }

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const rad = Math.PI / 180;
/** Direction the wind comes from (°). */
export const from = (u: number, v: number) => (Math.atan2(-u, -v) / rad + 360) % 360;
export const vector = (w: number, dir: number): [number, number] => [-w * Math.sin(dir * rad), -w * Math.cos(dir * rad)];

/** Value between evenly spaced samples. */
export const between = (a: ArrayLike<number>, x: number) => { const p = clamp(x, 0, 1) * (a.length - 1), i = Math.min(a.length - 2, p | 0); return mix(a[i], a[i + 1], p - i); };
export const ground = (d: Terrain, x: number) => between(d.ter, x);

/** One prepared field, linear in distance, height and time. */
export function model(d: Section, f: 'U' | 'V' | 'T' | 'Q' | 'R', h: number, x: number, z: number): number {
  const A = d[f];
  if (!A) return NaN;
  const n = d.nz, cx = clamp(x, 0, 1) * (K - 1), c = Math.min(K - 2, cx | 0), fx = cx - c, lz = clamp(z / DZ, 0, n - 1.001), l = lz | 0, g = lz - l;
  const one = (hh: number) => { const o = (hh * K + c) * n + l; return mix(mix(A[o], A[o + 1], g), mix(A[o + n], A[o + n + 1], g), fx); };
  const h0 = clamp(h | 0, 0, d.H - 1), hf = h - h0;
  return hf > 0 && h0 < d.H - 1 ? mix(one(h0), one(h0 + 1), hf) : one(h0);
}

/** The ground along the line for one hour: wind as a vector, gusts, temperature (height-corrected between the nodes). */
export function soil(d: Section, h: number): Soil {
  const key = Math.round(h * 8) / 8, kept = d.soil.get(key);
  if (kept) return kept;
  const h0 = clamp(key | 0, 0, d.H - 1), h1 = Math.min(d.H - 1, h0 + 1), hf = key - h0;
  const o: Soil = { u: new Float32Array(N), v: new Float32Array(N), g: new Float32Array(N), t: new Float32Array(N) };
  const read = (n: Node, hh: number): [number, number, number, number] | null => {
    const a = n.v[hh];
    if (!a) return null;
    // No direction in the forecast: the speed stays, the direction is the one of the model just above (never "north").
    let u: number, v: number;
    if (a.dir == null) { const mu = model(d, 'U', hh, n.x, n.z + 50), mv = model(d, 'V', hh, n.x, n.z + 50), m = Math.hypot(mu, mv) || 1; u = (a.w * mu) / m; v = (a.w * mv) / m; } else [u, v] = vector(a.w, a.dir);
    return [u, v, Math.max(a.w, a.g ?? a.w), a.t + LAPSE * n.z];
  };
  const q = d.nodes.map((n) => { const a = read(n, h0), b = hf ? read(n, h1) : a; return a && b ? ([0, 1, 2, 3].map((k) => mix(a[k], b[k], hf))) : a ?? b; });
  const ok = d.nodes.map((n, i) => ({ x: n.x, q: q[i] })).filter((n): n is { x: number; q: [number, number, number, number] } => !!n.q);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    if (!ok.length) { o.u[i] = model(d, 'U', key, x, d.ter[i]) / 10; o.v[i] = model(d, 'V', key, x, d.ter[i]) / 10; o.g[i] = NaN; o.t[i] = model(d, 'T', key, x, d.ter[i]) / 100; continue; }
    while (j < ok.length - 2 && ok[j + 1].x < x) j++;
    const A = ok[j], B = ok[Math.min(j + 1, ok.length - 1)], f = clamp((x - A.x) / (B.x - A.x || 1), 0, 1), y = (k: number) => mix(A.q[k], B.q[k], f);
    o.u[i] = y(0); o.v[i] = y(1); o.g[i] = y(2); o.t[i] = y(3) - LAPSE * d.ter[i];
  }
  if (d.soil.size > 60) d.soil.delete(d.soil.keys().next().value!);
  d.soil.set(key, o);
  return o;
}

export interface Air { u: number; v: number; w: number; t: number; agl: number }
/** Wind (km/h, vector) and temperature at a point of the section. */
export function air(d: Section, h: number, x: number, z: number): Air {
  const g = ground(d, x), agl = Math.max(0, z - g), w = clamp(1 - agl / BLEND_M, 0, 1);
  let u = model(d, 'U', h, x, z) / 10, v = model(d, 'V', h, x, z) / 10, t = model(d, 'T', h, x, z) / 100;
  if (w) {
    const s = soil(d, h);
    u += w * (between(s.u, x) - model(d, 'U', h, x, g) / 10); v += w * (between(s.v, x) - model(d, 'V', h, x, g) / 10); t += w * (between(s.t, x) - model(d, 'T', h, x, g) / 100);
  }
  return { u, v, w: Math.hypot(u, v), t, agl };
}

/** In the estimate a direction exists only if a ground forecast gave one (model levels always have one). */
export const hasDirection = (d: Section, h: number) => !d.est || d.nodes.some((n) => n.v[clamp(Math.round(h), 0, d.H - 1)]?.dir != null);

export interface Reading { w: number; /** Gust, only at the ground. */ g: number | null; dir: number | null; t: number; agl: number }
export function point(d: Section, h: number, x: number, z: number): Reading {
  const a = air(d, h, x, z), g = a.agl < 25 ? between(soil(d, h).g, x) : NaN;
  return { w: a.w, t: a.t, agl: a.agl, dir: a.w < 3 || !hasDirection(d, h) ? null : from(a.u, a.v), g: Number.isFinite(g) ? Math.max(a.w, g) : null };
}
/** A named place reads its own forecast; without one the section at its height. */
export function atSpot(d: Section, h: number, s: Spot): Reading {
  const q = s.v?.[clamp(Math.round(h), 0, d.H - 1)];
  return q ? { w: q.w, g: q.g == null ? null : Math.max(q.w, q.g), dir: q.w < 3 ? null : q.dir, t: q.t, agl: 0 } : point(d, h, s.x, s.t === 't' ? s.z : s.e);
}

/** Share of the wind along the line (to the right positive) and across (away from the reader positive). */
export function split(d: Terrain, x: number, a: { u: number; v: number }): [number, number] {
  const r = d.br[Math.round(clamp(x, 0, 1) * (d.br.length - 1))] * rad, s = Math.sin(r), c = Math.cos(r);
  return [a.u * s + a.v * c, -a.u * c + a.v * s];
}

/** Cloud cover from humidity (Sundqvist 1989, critical humidity 80 %); below 0 °C saturation between water and ice. */
export function cloudOf(tC: number, rhPct: number): number {
  let r = rhPct / 100;
  if (tC < 0) { const w = 6.112 * Math.exp((17.62 * tC) / (243.12 + tC)), i = 6.112 * Math.exp((22.46 * tC) / (272.62 + tC)), a = clamp((tC + 23) / 23, 0, 1) ** 2; r *= w / (a * w + (1 - a) * i); }
  return 1 - Math.sqrt(1 - clamp((Math.min(1, r) - 0.8) / 0.2, 0, 1));
}
export const cloud = (d: Section, h: number, x: number, z: number) => cloudOf(model(d, 'T', h, x, z) / 100, model(d, 'R', h, x, z));

export const ceiling = (d: Section, h: number, x: number): number | null => d.ceil?.[Math.min(d.H - 1, Math.round(h))]?.[Math.round(clamp(x, 0, 1) * (K - 1))] ?? null;
/** Low, middle and high cloud cover (%) of the nearest forecast; null = no value. */
export function cover(d: Section, h: number, x: number): [number | null, number | null, number | null] {
  let b: GroundHour | null = null, best = Infinity;
  for (const n of d.nodes) { const q = n.v[clamp(Math.round(h), 0, d.H - 1)]; if (q && Math.abs(n.x - x) < best) { best = Math.abs(n.x - x); b = q; } }
  return [b?.low ?? null, b?.mid ?? null, b?.high ?? null];
}
/** Highest height with 0 °C (m), null = frost down to the ground. */
export function zero(d: Section, h: number, x: number): number | null { const g = ground(d, x); for (let z = d.top; z > g; z -= 20) if (air(d, h, x, z).t >= 0) return z; return null; }
export const theta = (d: Section, h: number, x: number, z: number) => model(d, 'Q', h, x, z) / 100 + 280;
/** Change of the wind vector over 300 m around a height (km/h). */
export function shear(d: Section, h: number, x: number, z: number): number { const zb = Math.max(ground(d, x), z - 150), b = air(d, h, x, zb), c = air(d, h, x, zb + 300); return Math.hypot(c.u - b.u, c.v - b.v); }

// ---------- building the field from model columns
export interface Column { hsurf: number; z: ArrayLike<number>; /** Physical values: u, v (m/s), t (°C), rh (%), p (hPa) at hour h and level l. */ get(id: 'u' | 'v' | 't' | 'rh' | 'p', h: number, l: number): number }
/** Index and share of a height between the levels of one column. */
function locate(z: ArrayLike<number>, zq: number): [number, number] {
  const n = z.length;
  if (zq <= z[0]) return [0, 0];
  if (zq >= z[n - 1]) return [n - 2, 1];
  let i = 0;
  while (z[i + 1] < zq) i++;
  return [i, (zq - z[i]) / (z[i + 1] - z[i])];
}
/**
 * Prepared field from the (up to four) weighted model columns of every line column. Wind is taken at the same height above the model
 * terrain of each column and turns into the same height above sea level 2,500 m higher up; temperature, humidity and pressure at the
 * height above sea level, below the model ground with 6.5 K/km.
 */
export async function buildField(need: { c: Column; w: number }[][], H: number, top: number, pause: () => Promise<void>): Promise<Pick<Model, 'U' | 'V' | 'T' | 'Q' | 'R' | 'nz' | 'hs'>> {
  const nz = Math.ceil(top / DZ) + 2, n = H * K * nz;
  const U = new Int16Array(n), V = new Int16Array(n), T = new Int16Array(n), Q = new Int16Array(n), R = new Uint8Array(n), hs: number[] = [];
  const at = need.map((cs) => {
    const hb = cs.reduce((a, { c, w }) => a + c.hsurf * w, 0);
    hs.push(Math.round(hb));
    return cs.map(({ c, w }) => ({ c, w, z: Array.from({ length: nz }, (_, l) => { const z = l * DZ, zw = z <= hb ? c.hsurf + (z - hb) : z + (c.hsurf - hb) * Math.max(0, 1 - (z - hb) / 2500); return { z, wind: locate(c.z, zw), air: locate(c.z, z), below: Math.max(0, c.z[0] - z) }; }) }));
  });
  let o = 0;
  for (let h = 0; h < H; h++) {
    if (h % 6 === 5) await pause();
    for (const cs of at) for (let l = 0; l < nz; l++) {
      let u = 0, v = 0, t = 0, r = 0, lp = 0;
      for (const { c, w, z } of cs) {
        const q = z[l], [i, f] = q.wind, [j, g] = q.air;
        u += w * mix(c.get('u', h, i), c.get('u', h, i + 1), f); v += w * mix(c.get('v', h, i), c.get('v', h, i + 1), f);
        const ta = mix(c.get('t', h, j), c.get('t', h, j + 1), g) + LAPSE * q.below;
        t += w * ta; r += w * mix(c.get('rh', h, j), c.get('rh', h, j + 1), g);
        lp += w * (q.below ? Math.log(c.get('p', h, 0)) + (q.below * 9.80665) / (287.05 * (ta + 273.15)) : mix(Math.log(c.get('p', h, j)), Math.log(c.get('p', h, j + 1)), g));
      }
      U[o] = Math.round(u * 36); V[o] = Math.round(v * 36); T[o] = Math.round(t * 100); R[o] = Math.round(clamp(r, 0, 200));
      Q[o] = Math.round(((t + 273.15) * (1000 / Math.exp(lp)) ** 0.2857 - 280) * 100); o++;
    }
  }
  return { U, V, T, Q, R, nz, hs };
}

/** Without model levels: wind by power law above the ground (constant from 600 m), temperature with 6.5 K/km. No humidity, no layers. */
export function estimateField(t: Terrain, nodes: Node[], H: number, top: number, why: string): Model {
  const nz = Math.ceil(top / DZ) + 2, n = H * K * nz, U = new Int16Array(n), V = new Int16Array(n), T = new Int16Array(n);
  let o = 0;
  for (let h = 0; h < H; h++) {
    const ok = nodes.filter((q) => q.v[h]);
    for (let c = 0; c < K; c++) {
      const x = c / (K - 1), g = ground(t, x);
      let j = 0;
      while (j < ok.length - 2 && ok[j + 1].x < x) j++;
      const A = ok[j], B = ok[Math.min(j + 1, ok.length - 1)], f = A && B ? clamp((x - A.x) / (B.x - A.x || 1), 0, 1) : 0, a = A?.v[h], b = B?.v[h];
      const [u1, v1] = a ? vector(a.w, a.dir ?? 0) : [0, 0], [u2, v2] = b ? vector(b.w, b.dir ?? 0) : [0, 0];
      // A node without a direction takes the one of its neighbour; all without: `hasDirection` is false, no arrows.
      const ua = a?.dir == null && b?.dir != null ? vector(a?.w ?? 0, b.dir) : [u1, v1], ub = b?.dir == null && a?.dir != null ? vector(b?.w ?? 0, a.dir) : [u2, v2];
      const u = mix(ua[0], ub[0], f), v = mix(ua[1], ub[1], f), t0 = a && b ? mix(a.t + LAPSE * A.z, b.t + LAPSE * B.z, f) : 15;
      for (let l = 0; l < nz; l++) { const z = l * DZ, k = (clamp(z - g, 10, EST_TOP_M) / 10) ** EST_ALPHA; U[o] = Math.round(u * k * 10); V[o] = Math.round(v * k * 10); T[o] = Math.round((t0 - LAPSE * z) * 100); o++; }
    }
  }
  return { U, V, T, Q: null, R: null, nz, H, hs: null, cols: 0, run: null, est: true, why };
}

/** Upper edge of the picture: 1,500 m above the highest terrain, at most 4,500 m (higher summits: 600 m above them). */
export const topOf = (ter: number[]) => { const hi = Math.max(...ter); return Math.max(Math.min(4500, hi + 1500), hi + 600); };
export const botOf = (ter: number[], top: number) => { const lo = Math.min(...ter); return lo - (top - lo) * 0.13; };
