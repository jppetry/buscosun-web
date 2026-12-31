/**
 * HD rain radar (`audit/hd-regenradar.md`) — the loaded pictures in time and the value at a place. Pure: no DOM, no network
 * (`verify:hd-radar` runs it in Node). Times `t` are minutes relative to the newest measurement; positions are cells of the
 * picture (`sources/radarDach.ts`).
 */
import { DACH_H, DACH_W, dachFlowAt, dachMm, dachStampMs, type DachHail, type DachMeta } from '../../sources/radarDach';

export interface HdFrame {
  id: string;
  ms: number;
  /** two bytes per cell: rate (log), share of snow */
  data: Uint8Array;
}
export interface HdStack { meta: DachMeta; now: number; /** ascending */ frames: readonly HdFrame[] }
/** Two neighbouring pictures: `f` = way from a to b, `dt` = their distance in steps of 10 minutes (0 = one picture). */
export interface HdPair { a: HdFrame; b: HdFrame; f: number; dt: number }
export interface HdSample { t: number; mm: number; snow: number; hail: boolean }

const MIN = 60_000;
/** Pictures further apart than this are not blended into each other (the ones in between are still on their way). */
const GAP_MS = 21 * MIN;

export function hdPair(s: HdStack, t: number): HdPair {
  const ms = s.now + t * MIN, q = s.frames, n = q.length;
  let i = 0;
  while (i < n - 1 && q[i + 1].ms <= ms) i++;
  const a = q[i], b = q[i + 1];
  if (!b || ms <= a.ms) return { a, b: a, f: 0, dt: 0 };
  const gap = b.ms - a.ms, f = (ms - a.ms) / gap;
  if (gap > GAP_MS) { const c = f < 0.5 ? a : b; return { a: c, b: c, f: 0, dt: 0 }; }
  return { a, b, f, dt: gap / (10 * MIN) };
}

/** Bilinear byte of channel c at a position in cells; dry outside. */
export function hdByte(d: Uint8Array, x: number, y: number, c: 0 | 1): number {
  const u = x - 0.5, v = y - 0.5;
  if (!(u >= 0 && v >= 0 && u < DACH_W - 1 && v < DACH_H - 1)) return 0;
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = (j * DACH_W + i) * 2 + c, w = DACH_W * 2;
  return (d[k] * (1 - a) + d[k + 2] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 2] * a) * b;
}

/** Hail cells of the measurement nearest to `t` (none for the forecast: there is no hail forecast). */
export function hdHailAt(s: HdStack, t: number): readonly DachHail[] {
  if (t > 2.5) return [];
  let best = '', d = 6 * MIN;
  for (const st of s.meta.past) { const q = Math.abs(dachStampMs(st) - s.now - t * MIN); if (q < d) { d = q; best = st; } }
  return s.meta.hail[best] ?? [];
}

export function hdAt(s: HdStack, t: number, x: number, y: number): HdSample {
  const { a, b, f, dt } = hdPair(s, t), [vx, vy] = dachFlowAt(s.meta.flow, x, y);
  const xa = x - vx * f * dt, ya = y - vy * f * dt, xb = x + vx * (1 - f) * dt, yb = y + vy * (1 - f) * dt;
  const mix = (c: 0 | 1) => hdByte(a.data, xa, ya, c) * (1 - f) + (f ? hdByte(b.data, xb, yb, c) * f : 0);
  return { t, mm: dachMm(mix(0)), snow: mix(1) / 255, hail: hdHailAt(s, t).some((h) => Math.hypot(h[0] + 0.5 - x, h[1] + 0.5 - y) < 1.8) };
}

/** The place from −2 h to the last picture, every 5 minutes. */
export function hdSeries(s: HdStack, x: number, y: number): HdSample[] {
  const out: HdSample[] = [], from = Math.max(-120, Math.ceil((s.frames[0].ms - s.now) / (5 * MIN)) * 5), to = hdEnd(s);
  for (let t = from; t <= to; t += 5) out.push(hdAt(s, t, x, y));
  return out;
}
/** Minutes of forecast there are. */
export const hdEnd = (s: HdStack): number => Math.round((s.frames[s.frames.length - 1].ms - s.now) / MIN);

/**
 * Which measured slots to hold: the newest, then one every 10 minutes back to −2 h. After a new slot (every 5 minutes) the ones already
 * loaded are kept as long as no gap is wider than 10 minutes, so that a refresh fetches one measured picture and not thirteen.
 */
export function hdPastPick(past: readonly string[], have: ReadonlySet<string>): string[] {
  const ms = past.map(dachStampMs), out = [past.length - 1], first = ms[past.length - 1] - 120 * MIN;
  for (;;) {
    const cur = out[out.length - 1];
    let next = -1, loaded = -1;
    for (let i = cur - 1; i >= 0 && ms[i] >= first && (next < 0 || ms[i] >= ms[cur] - 10 * MIN); i--) { next = i; if (have.has(past[i])) loaded = i; }
    if (next < 0 || (loaded < 0 && ms[cur] - ms[next] < 10 * MIN && ms[next] - first < 5 * MIN)) break;   // no download for the last five minutes of the two hours
    out.push(loaded >= 0 ? loaded : next);
  }
  return out.map((i) => past[i]);
}
