/**
 * Airport weather — the radar: the same pictures as the rain radar (`radar/img/v1/dach`), the newest one for the map and the values now,
 * all of them (−2 h to +2 h) when someone opens the radar of an airport. Values and motion between two pictures come from `hdStack`.
 */
import { hdAt, hdEnd, hdPastPick, type HdFrame, type HdStack } from '../nowcast/hd/hdStack';
import { hdRead } from '../nowcast/hd/hdWorker';
import { DATA_BASE } from '../sources/dataBase';
import { DACH_ANALYSIS, DACH_H, DACH_META, DACH_W, dachForecastFile, dachKm, dachMm, dachPath, dachStampMs, dachX, dachY, parseDachMeta, type DachMeta } from '../sources/radarDach';

const MIN = 60_000, DEAD_MS = 45 * MIN;
const have = new Map<string, Promise<HdFrame | null>>();
function frame(stamp: string, file: string, ms: number): Promise<HdFrame | null> {
  const id = `${stamp}/${file}`, old = have.get(id);
  if (old) return old;
  const p = hdRead(`${DATA_BASE}/${dachPath(stamp, file)}`, true).then((r) => (r.data && r.w === DACH_W && r.h === DACH_H ? { id, ms, data: r.data } : null), () => null);
  have.set(id, p); void p.then((f) => { if (!f) have.delete(id); });
  return p;
}
export async function rainMeta(): Promise<DachMeta | null> {
  try { const r = await fetch(`${DATA_BASE}/${DACH_META}`, { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }), m = r.ok ? parseDachMeta(await r.json()) : null; return m && Date.now() - m.validAtMs < DEAD_MS ? m : null; } catch { return null; }
}
/** The newest picture alone, or all from −2 h to +2 h. */
export async function rainStack(meta: DachMeta, all: boolean): Promise<HdStack | null> {
  const now = meta.validAtMs, list: Array<readonly [string, string, number]> = [[meta.stamp, DACH_ANALYSIS, now]];
  if (all) {
    list.push(...hdPastPick(meta.past, new Set([...have.keys()].filter((k) => k.endsWith(DACH_ANALYSIS)).map((k) => k.split('/')[0]))).slice(1).map((s) => [s, DACH_ANALYSIS, dachStampMs(s)] as const));
    list.push(...meta.leads.map((l) => [meta.stamp, dachForecastFile(l), now + l * MIN] as const));
  }
  const want = new Set(list.map((l) => `${l[0]}/${l[1]}`)), frames = (await Promise.all(list.map((l) => frame(...l)))).filter((f): f is HdFrame => !!f).sort((a, b) => a.ms - b.ms);
  if (all) for (const k of have.keys()) if (!want.has(k)) have.delete(k);
  return frames.some((f) => f.ms === now) ? { meta, now, frames } : null;
}

export interface RainAt { t: number; mm: number; snow: boolean }
export const rainAt = (s: HdStack, lo: number, la: number, t = 0): RainAt => { const q = hdAt(s, t, dachX(lo), dachY(la)); return { t, mm: q.mm, snow: q.snow >= 0.5 }; };
/** Every ten minutes as far as the pictures reach. */
export function rainSeries(s: HdStack, lo: number, la: number): RainAt[] {
  const from = Math.max(-120, Math.ceil((s.frames[0].ms - s.now) / (10 * MIN)) * 10), out: RainAt[] = [];
  for (let t = from; t <= hdEnd(s); t += 10) out.push(rainAt(s, lo, la, t));
  return out;
}
/** Nearest rain of at least 0,3 mm/h within `max` km now, and the share of that circle it covers. */
export function rainNear(s: HdStack, lo: number, la: number, max: number): { km: number; dir: number; pct: number } | null {
  const f = s.frames.find((q) => q.ms === s.now); if (!f) return null;
  const x0 = dachX(lo), y0 = dachY(la), k = dachKm(y0), r = Math.ceil(max / k); let best = Infinity, dir = 0, wet = 0, n = 0;
  for (let j = Math.max(0, Math.floor(y0 - r)); j <= Math.min(DACH_H - 1, y0 + r); j++) for (let i = Math.max(0, Math.floor(x0 - r)); i <= Math.min(DACH_W - 1, x0 + r); i++) {
    const dx = (i + 0.5 - x0) * k, dy = (j + 0.5 - y0) * k, d = Math.hypot(dx, dy); if (d > max) continue;
    n++; if (dachMm(f.data[(j * DACH_W + i) * 2]) < 0.3) continue;
    wet++; if (d < best) { best = d; dir = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360; }
  }
  return wet ? { km: Math.round(best), dir, pct: Math.round((wet / n) * 100) } : null;
}

// --- colours: the same steps as on the rain radar -------------------------------------------------------------------------------
type Stop = readonly [number, number, number, number];
const RAIN: Stop[] = [[0, 36, 84, 153], [0.22, 51, 122, 204], [0.48, 56, 194, 235], [0.72, 255, 219, 102], [1, 245, 97, 46]], SNOW: Stop[] = [[0, 107, 89, 189], [0.23, 143, 122, 230], [0.56, 196, 181, 255], [0.83, 255, 255, 255], [1, 255, 255, 255]];
const ramp = (S: readonly Stop[], x: number): [number, number, number] => { let i = 1; while (i < S.length - 1 && S[i][0] < x) i++; const a = S[i - 1], b = S[i], f = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number]; };
/** byte of the rate → RGBA, rain and snow */
const LUT = [RAIN, SNOW].map((S) => { const o = new Uint8ClampedArray(1024); for (let b = 1; b < 256; b++) { const mm = dachMm(b); if (mm < 0.08) continue; const c = ramp(S, Math.max(0, Math.min(1, Math.log(mm / 0.1) / Math.log(500)))); o.set([...c, mm < 0.2 ? 150 : 225], b * 4); } return o; });
function put(d: Uint8ClampedArray, k: number, b: number, snow: number): void { const L = LUT[snow >= 128 ? 1 : 0], i = Math.round(b) * 4; d[k] = L[i]; d[k + 1] = L[i + 1]; d[k + 2] = L[i + 2]; d[k + 3] = L[i + 3]; }

/** The newest picture as a whole, for the map. */
export function rainPicture(s: HdStack): HTMLCanvasElement | null {
  const f = s.frames.find((q) => q.ms === s.now), c = document.createElement('canvas'), g = c.getContext('2d'); if (!f || !g) return null;
  c.width = DACH_W; c.height = DACH_H; const im = g.createImageData(DACH_W, DACH_H);
  for (let i = 0; i < DACH_W * DACH_H; i++) if (f.data[2 * i]) put(im.data, i * 4, f.data[2 * i], f.data[2 * i + 1]);
  g.putImageData(im, 0, 0); return c;
}
/** A square of ±`r` cells around a place at time `t` (minutes), moving between the pictures. */
export function rainPatch(s: HdStack, x0: number, y0: number, r: number, t: number, c: HTMLCanvasElement): void {
  const n = r * 2; if (c.width !== n) { c.width = n; c.height = n; }
  const g = c.getContext('2d'); if (!g) return;
  const im = g.createImageData(n, n), span = Math.log(200 / 0.06);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = hdAt(s, t, x0 - r + i + 0.5, y0 - r + j + 0.5); if (q.mm > 0.06) put(im.data, (j * n + i) * 4, 1 + (254 * Math.log(q.mm / 0.06)) / span, q.snow * 255); }
  g.putImageData(im, 0, 0);
}
