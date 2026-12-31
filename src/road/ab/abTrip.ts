/**
 * Autobahn page — the trip: the way as one line from 0 to `len` km, what is reported on it, and the road when you get there.
 * Pure, tested by `verify:ab`.
 */
import { AB_CITIES } from './abCities';
import { abOnce, abRoute, abRouteKm, abShort, clamp, kmApart, kmPoint, type AbKind, type AbLeg, type AbMsg, type AbNet, type AbPlace, type LonLat } from './abNet';
import { AB_HAZARDS, AB_NAMED, abWxAt, type AbCorrWx, type AbHazard, type AbRoadState, type AbWx } from './abWeather';

const HR = 3_600_000;
/** Reckoned speed, km/h. */
export const AB_SPEED = 110;
/** Weather is looked at every 2 km of the way. */
export const AB_STEP_KM = 2;

/** Every full kilometre of the way: place, bearing, forest share and height beside the road. */
export interface AbSample { c: number; dir: 1 | -1; k: number; r: number; p: LonLat; br: number; forest: number; h: number }
export interface AbTrip { net: AbNet; A: AbPlace; B: AbPlace; legs: AbLeg[]; len: number; S: AbSample[]; towns: Array<[number, string]> }
/** A message on the way, from `r0` to `r1` km. */
export interface AbEvent extends AbMsg { ci: number; r0: number; r1: number }

export function abSpot(t: Pick<AbTrip, 'legs' | 'len'>, r: number): { c: number; dir: 1 | -1; k: number } {
  const at = clamp(r, 0, t.len);
  let i = 0;
  while (i < t.legs.length - 1 && t.legs[i + 1].r <= at) i++;
  const l = t.legs[i];
  return { c: l.c, dir: l.dir, k: l.a + l.dir * (at - l.r) };
}

export function abTrip(net: AbNet, A: AbPlace, B: AbPlace): AbTrip | null {
  const legs = abRoute(net, A, B);
  if (!legs) return null;
  const t: AbTrip = { net, A, B, legs, len: abRouteKm(legs), S: [], towns: [] };
  for (let k = 0; k <= t.len + 12; k++) {
    const s = abSpot(t, k), c = net.c[s.c], seg = c.seg.find((x) => s.k >= x[0] && s.k <= x[1]);
    const q = kmPoint(c, clamp(s.k + s.dir * 1.5, 0, c.len)), o = kmPoint(c, clamp(s.k - s.dir * 1.5, 0, c.len));
    t.S.push({ ...s, r: k, p: kmPoint(c, s.k), br: Math.atan2((q[0] - o[0]) * 70, (q[1] - o[1]) * 111.2), forest: seg?.[2] ?? 0, h: seg?.[3] ?? 0 });
  }
  for (const c of AB_CITIES) {
    if (c.n === A.n || c.n === B.n || !c.p) continue;
    let best = 99, at = 0;
    for (let i = 0; i <= t.len; i += 2) { const d = kmApart(t.S[i].p, c.p); if (d < best) { best = d; at = i; } }
    if (best < 13) t.towns.push([at, c.n]);
  }
  t.towns.sort((a, b) => a[0] - b[0]);
  return t;
}

/**
 * The shortest way and, where there is one, a really different second one: the middle of its longest stretches is closed one after
 * the other. A detour of more than 30 % (+15 km), or one that is mostly the same road, is no alternative.
 */
export function abWays(net: AbNet, A: AbPlace, B: AbPlace): AbTrip[] {
  const first = abTrip(net, A, B);
  if (!first) return [];
  const cells = (t: AbTrip) => new Set(t.S.slice(0, Math.floor(t.len) + 1).map((s) => `${s.c}:${Math.round(s.k / 6)}`)), own = cells(first), other: AbTrip[] = [];
  for (const l of [...first.legs].sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a)).slice(0, 3)) {
    const m = (l.a + l.b) / 2, w = Math.min(12, Math.abs(l.b - l.a) * 0.2);
    const t = abTrip({ ...net, c: net.c.map((c, i) => (i === l.c ? { ...c, ub: [...(c.ub ?? []), [m - w, m + w] as [number, number]] } : c)) }, A, B);
    if (!t || t.len > first.len * 1.3 + 15) continue;
    const s = cells(t);
    if ([...s].filter((x) => own.has(x)).length / s.size < 0.7) other.push({ ...t, net });
  }
  return other.length ? [first, other.sort((x, y) => x.len - y.len)[0]] : [first];
}

/** Name of the junction nearest to a kilometre of the way. */
/** The motorways of a way in their order, without the few metres of a junction. */
export const abRoadsOf = (t: AbTrip): string[] => t.legs.filter((l) => Math.abs(l.b - l.a) > 3).map((l) => t.net.c[l.c].road).filter((r, i, a) => r !== a[i - 1]);
export function abNameAt(t: AbTrip, r: number): string {
  const s = abSpot(t, r), c = t.net.c[s.c];
  return c.j.length ? abShort(c.j.reduce((m, x) => (Math.abs(x[0] - s.k) < Math.abs(m[0] - s.k) ? x : m))[1]) : c.from;
}
export function abBetween(t: AbTrip, a: number, b: number): string {
  const x = abNameAt(t, a), y = abNameAt(t, b);
  return x === y ? `bei ${x}` : `${x} bis ${y}`;
}

/** Messages of the driven direction, in the order of the way. */
export function abEvents(t: AbTrip, msg: readonly AbMsg[]): AbEvent[] {
  const out: AbEvent[] = [];
  const by = new Map<string, AbMsg[]>();
  for (const m of abOnce(msg)) { const a = by.get(m.c); if (a) a.push(m); else by.set(m.c, [m]); }
  for (const l of t.legs) {
    const lo = Math.min(l.a, l.b), hi = Math.max(l.a, l.b);
    for (const m of by.get(t.net.c[l.c].id) ?? []) {
      if (m.b < lo || m.a > hi || (m.d && m.d !== l.dir)) continue;
      const x = clamp(m.a, lo, hi), y = clamp(m.b, lo, hi), u = l.r + Math.abs((l.dir > 0 ? x : y) - l.a), v = l.r + Math.abs((l.dir > 0 ? y : x) - l.a);
      out.push({ ...m, ci: l.c, r0: u, r1: Math.max(v, u + 0.3) });
    }
  }
  return out.sort((a, b) => a.r0 - b.r0);
}
/** Known for the moment only: jams, accidents, obstructions. */
export const abIsLive = (k: AbKind): boolean => k === 'stau' || k === 'unfall' || k === 'hin';
/** An obstruction reported long ago (road damage since September) is worth a line, not the headline. */
export const abAcute = (m: AbMsg, nowMs: number): boolean => m.k !== 'hin' || !m.s || nowMs - m.s < 24 * HR;

/** A stretch of the way with a hazard of the weather. */
export interface AbPatch { g: AbHazard; r0: number; r1: number; v: number }
/** The trip at one departure. */
export interface AbDay {
  dep: number; now: number;
  /** What holds when you get there. */
  ev: AbEvent[];
  w: Array<AbWx & { r: number }>;
  patches: AbPatch[];
  /** Arrival at a kilometre (ms), reported delays included when leaving now. */
  at: (r: number) => number;
  delayH: number;
}

export function abRoadOn(t: AbTrip, wx: (id: string) => AbCorrWx | undefined, at: (r: number) => number, now: number): AbDay['w'] {
  const w: AbDay['w'] = [];
  for (let r = 0; r <= t.len; r += AB_STEP_KM) { const s = abSpot(t, r), c = t.net.c[s.c]; const q = { r, ...abWxAt(c, wx(c.id), s.k, at(r), now) }; if (q.ld && q.ld !== s.dir) delete q.z.l; w.push(q); }
  return w;
}

export function abDay(t: AbTrip, all: readonly AbEvent[], wx: (id: string) => AbCorrWx | undefined, dep: number, now: number): AbDay {
  const jams = dep ? [] : all.filter((e) => e.m && abIsLive(e.k));
  const at = (r: number) => now + dep * HR + (r / AB_SPEED) * HR + jams.reduce((s, e) => s + (e.r1 < r ? (e.m as number) : 0), 0) * 60_000;
  const ev = all.filter((e) => (abIsLive(e.k) ? !dep : !e.t || e.t.some(([a, b]) => { const x = at(e.r0); return x >= a && x < b; })));
  const w = abRoadOn(t, wx, at, now), patches: AbPatch[] = [];
  for (const g of AB_HAZARDS) {
    let o: AbPatch | null = null;
    for (const x of w) {
      const v = x.z[g] ?? 0;
      if (v < AB_NAMED[g]) continue;
      if (o && x.r - o.r1 <= 10) { o.r1 = x.r + AB_STEP_KM; o.v = Math.max(o.v, v); } else patches.push((o = { g, r0: x.r, r1: x.r + AB_STEP_KM, v }));
    }
  }
  for (const p of patches) p.r1 = Math.min(p.r1, t.len);
  patches.sort((a, b) => a.r0 - b.r0);
  return { dep, now, ev, w, patches, at, delayH: jams.reduce((s, e) => s + (e.m as number), 0) / 60 };
}

/** How unpleasant the road is on average (0 = dry all the way), to compare departures. */
const COST: Readonly<Record<AbRoadState, number>> = Object.freeze({ none: 1, dry: 0, wet: 1, heavy: 3, snow: 6, ice: 7 });
export const abCost = (w: AbDay['w']): number => w.reduce((a, x) => a + COST[x.s] + Math.max(0, ...Object.values(x.z)) * 1.5, 0) / (w.length || 1);
