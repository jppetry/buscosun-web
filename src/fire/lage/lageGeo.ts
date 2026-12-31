/**
 * Geometry of the fire dossier's tabs "Lage" and "Forst" (audit/brand-dossier-lage-forst.md): one local frame per fire (km east and
 * north of its middle, on the UTM grid of the satellite scenes), the outline of the heat signals and what lies around it. Pure.
 */
import { utmFwd, utmInv } from '../detail/sentinelGeo';

/** [x east, y north] in km from the middle of the frame. */
export type Km = [number, number];

export interface Signal { lat: number; lon: number; acqMs: number; frp: number | null }

/** What both dossiers (live and archive) hand to the two tabs. */
export interface DossierTarget {
  id: string; lat: number; lon: number;
  /** [west, south, east, north] of the fire. */
  bbox: readonly [number, number, number, number] | null;
  /** Begin and end of the fire; `null` = unknown. */
  firstMs: number | null; lastMs: number | null;
  country: string | null;
  signals: readonly Signal[];
  /** Mapped burnt area (EFFIS); `polys` may still be empty, the outline is then fetched by `id`. */
  mapped: { id: string; areaHa: number | null; landcover: Record<string, number>; percNa2k: number | null; polys: number[][][][] } | null;
}

export interface Frame { epsg: number; e0: number; n0: number; /** Width and height of the terrain block, km. */ w: number; h: number }

export const ASPECT = 1.16;
export const MAX_BLOCK_KM = 75;

export const utmEpsg = (lat: number, lon: number): number => (lat < 0 ? 32700 : 32600) + Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1));

/** Block around the fire: at least 4.6 km wide; a small fire gets a small block, or its labels would cover it. */
export function frameFor(bbox: readonly [number, number, number, number]): Frame | null {
  const [w, s, e, n] = bbox, lat = (s + n) / 2, lon = (w + e) / 2, epsg = utmEpsg(lat, lon), c = utmFwd(lat, lon, epsg), a = utmFwd(s, w, epsg), b = utmFwd(n, e, epsg);
  if (!c || !a || !b) return null;
  const ex = Math.max(Math.abs(b.e - a.e), Math.abs(b.n - a.n) * ASPECT) / 1000, width = Math.min(MAX_BLOCK_KM, Math.max(4.6, ex * 1.6 + 1.8 + Math.min(1.7, ex * 0.55)));
  return { epsg, e0: c.e, n0: c.n, w: width, h: width / ASPECT };
}
export function toKm(f: Frame, lat: number, lon: number): Km | null {
  const p = utmFwd(lat, lon, f.epsg);
  return p ? [(p.e - f.e0) / 1000, (p.n - f.n0) / 1000] : null;
}
export const toLatLon = (f: Frame, x: number, y: number): { lat: number; lon: number } => utmInv(f.e0 + x * 1000, f.n0 + y * 1000, f.epsg)!;
/** Box [west, south, east, north] that covers the frame plus `pad` km. */
export function frameBox(f: Frame, pad = 0): [number, number, number, number] {
  const x = f.w / 2 + pad, y = f.h / 2 + pad, c = [toLatLon(f, -x, -y), toLatLon(f, x, -y), toLatLon(f, -x, y), toLatLon(f, x, y)];
  return [Math.min(...c.map((p) => p.lon)), Math.min(...c.map((p) => p.lat)), Math.max(...c.map((p) => p.lon)), Math.max(...c.map((p) => p.lat))];
}

export function signalBox(s: readonly Signal[]): [number, number, number, number] | null {
  if (!s.length) return null;
  let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
  for (const p of s) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); so = Math.min(so, p.lat); n = Math.max(n, p.lat); }
  return [w, so, e, n];
}

function hull(pts: Km[]): Km[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o: Km, a: Km, b: Km) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l: Km[]) => { const o: Km[] = []; for (const q of l) { while (o.length > 1 && cr(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return [...half(p), ...half(p.reverse())];
}

export interface EdgePoint { x: number; y: number; /** Outward direction. */ n: Km }
export interface Outline { e: EdgePoint[]; c: Km }

/** Half the edge of a VIIRS pixel (375 m), km: a signal is an area, not a point. */
export const SIGNAL_KM = 0.19;

function edgeOf(ring: Km[], step: number, smooth: number): Outline | null {
  if (ring.length < 3) return null;
  let o: Km[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  for (let r = 0; r < smooth; r++) o = o.map((p, i) => { const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  const c: Km = [0, 0];
  for (const p of o) { c[0] += p[0] / o.length; c[1] += p[1] / o.length; }
  return { c, e: o.map((p, i) => { const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return { x: p[0], y: p[1], n: [dy / l, -dx / l] }; }) };
}

/** Outline of all heat signals (km), rounded. `scale` = block width / 8.56 km: large fires need fewer points. */
export function signalOutline(pts: readonly Km[], scale = 1): Outline | null {
  if (!pts.length) return null;
  const r = SIGNAL_KM;
  return edgeOf(hull(pts.flatMap(([x, y]): Km[] => [[x - r, y], [x + r, y], [x, y - r], [x, y + r]])), 0.07 * scale, 14);
}
/** Outline from a mapped area: its largest ring, run counter-clockwise like the hull. */
export function ringOutline(rings: readonly Km[][], scale = 1): Outline | null {
  let best: Km[] | null = null, area = 0;
  for (const r of rings) { const a = ringArea(r); if (Math.abs(a) > Math.abs(area)) { area = a; best = r; } }
  if (!best) return null;
  return edgeOf(area < 0 ? [...best].reverse() : best, 0.07 * scale, 4);
}
export const ringArea = (r: readonly Km[]): number => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

export function inside(rings: readonly (readonly Km[])[], x: number, y: number): boolean {
  let on = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
  return on;
}
/** Distance (km) from the edge of the fire; 0 inside. */
/** Cells of a net whose middle lies inside the rings (same rule as `inside`), row by row: outlines of large fires have ten thousands of points. Row 0 is the northernmost. */
export function rasterRings(rings: readonly (readonly Km[])[], x0: number, yTop: number, step: number, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h), at: number[][] = Array.from({ length: h }, () => []);
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
    if (lo === hi) continue;
    for (let j = Math.max(0, Math.floor((yTop - hi) / step - 0.5)), e = Math.min(h - 1, Math.ceil((yTop - lo) / step)); j <= e; j++) {
      const y = yTop - (j + 0.5) * step;
      if ((a[1] > y) !== (b[1] > y)) at[j].push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  }
  at.forEach((c, j) => {
    c.sort((p, q) => p - q);
    for (let k = 0; k + 1 < c.length; k += 2) for (let i = Math.max(0, Math.ceil((c[k] - x0) / step - 0.5)); i < w && x0 + (i + 0.5) * step < c[k + 1]; i++) m[j * w + i] = 1;
  });
  return m;
}
export function distTo(o: Outline, x: number, y: number): number {
  if (inside([o.e.map((p): Km => [p.x, p.y])], x, y)) return 0;
  let m = Infinity;
  for (const p of o.e) m = Math.min(m, Math.hypot(p.x - x, p.y - y));
  return m;
}
/** Compass direction from the middle of the fire. */
export const bearingTo = (o: Outline, x: number, y: number): number => ((Math.atan2(x - o.c[0], y - o.c[1]) * 180) / Math.PI + 360) % 360;

/** Unit vector the wind blows to; `from` = where it comes from. */
export const blowsTo = (from: number): Km => { const a = ((from + 180) * Math.PI) / 180; return [Math.sin(a), Math.cos(a)]; };
/** The part of the edge the wind pushes on: outward direction within acos(lim) of the wind. */
export function frontOf(o: Outline, from: number, lim: number): EdgePoint[] {
  const d = blowsTo(from), n = o.e.length, on = o.e.map((p) => p.n[0] * d[0] + p.n[1] * d[1] > lim), s = on.findIndex((x, i) => x && !on[(i + n - 1) % n]);
  if (s < 0) return [];
  let best: EdgePoint[] = [], cur: EdgePoint[] = [];
  for (let i = 0; i <= n; i++) { const k = (s + i) % n; if (i < n && on[k]) cur.push(o.e[k]); else { if (cur.length > best.length) best = cur; cur = []; } }
  return best;
}

export const R8 = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'] as const;
export const K8 = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const;
export const oct = (deg: number): number => Math.round((((deg % 360) + 360) % 360) / 45) % 8;
export const turnOf = (a: number, b: number): number => ((b - a + 540) % 360) - 180;
export const nf = (v: number, d = 0): string => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const NB = '\u00a0';
/** Distance for the reader: metres in tens below 1 km. */
export const kmText = (km: number): string => (km < 0.05 ? 'am Rand' : km < 0.995 ? `${nf(Math.round(km * 100) * 10)}${NB}m` : `${nf(km, km < 10 ? 1 : 0)}${NB}km`);
