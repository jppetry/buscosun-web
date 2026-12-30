/**
 * Autobahn page — the road at a kilometre and a time, in one word: from the measured slot (`road/v1/obs`), the hazards per segment
 * (`road/v1/hz`, up to +6 h) and the route forecast (`road/fc/v1`). Pure and shared: the page computes a trip with it, the
 * producer the overview map (`now.json`). Nothing here turns "not measured" into a road state.
 */
import { AB_CELL_KM, type AbCorridor } from './abNet';

const HR = 3_600_000;

export type AbRoadState = 'none' | 'dry' | 'wet' | 'heavy' | 'snow' | 'ice';
export const AB_LETTER: Readonly<Record<AbRoadState, string>> = Object.freeze({ none: '-', dry: 'd', wet: 'w', heavy: 'h', snow: 's', ice: 'i' });
export const abStateOf = (letter: string | undefined): AbRoadState => (Object.keys(AB_LETTER) as AbRoadState[]).find((s) => AB_LETTER[s] === letter) ?? 'none';

/** Hazard groups of the page: g slippery, s snow, r spray/aquaplaning, n fog, w wind, b thunderstorm. */
export type AbHazard = 'g' | 's' | 'r' | 'n' | 'w' | 'b';
const GROUP: Readonly<Record<string, AbHazard>> = Object.freeze({ reif: 'g', nass: 'g', glatteis: 'g', schnee: 's', aqua: 'r', gischt: 'r', nebel: 'n', quer: 'w', baum: 'w', gewitter: 'b', hagel: 'b' });

type Series = ReadonlyArray<number | null>;
/** Forecast of one corridor in the coding of the contract (`roadFc.ts`: t, fx, rs ×10, rr ×100, vs m). */
export interface AbFc { t0: number; run: string; p: Array<{ k: number; t?: Series; rr?: Series; pp?: Series; sn?: Series; fx?: Series; vs?: Series; rs?: Series }> }
export interface AbStation { k: number; id: string; n: string; cls: string; rs: number | null; ta: number | null; /** km/h */ wg: number | null; vis: number | null }
export interface AbCorrWx { fc: AbFc | null; st: AbStation[]; /** Highest level per group and hour, by segment index. */ z: Array<Partial<Record<AbHazard, number[]>> | null>; slotMs: number | null }

interface FcFileLike { run: string; t0Ms: number; points: ReadonlyArray<{ kind: string; km?: number | null; v: Record<string, Series | undefined> | object }> }
/** Axis points and stations of the run in km order; a station right beside its neighbour adds nothing. */
export function abFcOf(file: FcFileLike | null): AbFc | null {
  if (!file) return null;
  const p: AbFc['p'] = [];
  for (const q of [...file.points].filter((x) => x.km != null).sort((a, b) => (a.km as number) - (b.km as number))) {
    if (p.length && (q.km as number) - p[p.length - 1].k < 2.4 && q.kind !== 'axis') continue;
    const v = q.v as Record<string, Series | undefined>;
    p.push({ k: q.km as number, t: v.t, rr: v.rr, pp: v.pp, sn: v.sn, fx: v.fx, vs: v.vs, rs: v.rs });
  }
  return { t0: file.t0Ms, run: file.run, p };
}

interface ObsPointLike { id: string; n: string; cls: string; rs: number | null; ta: number | null; wg: number | null; vis: number | null }
export function abStationsOf(c: AbCorridor, byId: ReadonlyMap<string, ObsPointLike> | null): AbStation[] {
  if (!byId) return [];
  const out: AbStation[] = [];
  for (const [id, k] of c.st) {
    const o = byId.get(id);
    if (o && o.cls !== 'nodata') out.push({ k, id, n: o.n.replace(/^GMA /, ''), cls: o.cls, rs: o.rs, ta: o.ta, wg: o.wg == null ? null : Math.round(o.wg * 3.6), vis: o.vis });
  }
  return out.sort((a, b) => a.k - b.k);
}

export function abHazardsOf(c: AbCorridor, seg: Readonly<Record<string, { lv: Partial<Record<string, ReadonlyArray<number | null>>> }>> | null): AbCorrWx['z'] {
  return c.seg.map((s) => {
    const e = seg?.[s[4]];
    if (!e) return null;
    const out: Partial<Record<AbHazard, number[]>> = {};
    for (const [id, lv] of Object.entries(e.lv)) {
      const g = GROUP[id];
      if (!g || !lv) continue;
      const cur = (out[g] ??= [0, 0, 0, 0, 0, 0, 0]);
      lv.forEach((v, i) => { if (v != null && i < 7) cur[i] = Math.max(cur[i], v); });
    }
    return out;
  });
}

export interface AbWx {
  s: AbRoadState;
  /** Air °C, rain mm/h, probability %, snow share %, gust km/h, sight km, road °C and where it comes from. */
  t: number | null; rr: number | null; pp: number | null; sn: number | null; fx: number | null; vs: number | null; rs: number | null;
  measured: boolean;
  z: Partial<Record<AbHazard, number>>;
  forest: number;
  h: number;
}

/** A forecast point farther away than this says nothing about the place (km). */
const FC_REACH_KM = 12;
const nearest = <T extends { k: number }>(a: readonly T[], k: number, max: number): T | null => {
  let b: T | null = null;
  for (const x of a) if (Math.abs(x.k - k) < max && (!b || Math.abs(x.k - k) < Math.abs(b.k - k))) b = x;
  return b;
};

/** The road of a corridor at `k` km and time `ms`. */
export function abWxAt(c: AbCorridor, d: AbCorrWx | undefined, k: number, ms: number, nowMs: number): AbWx {
  const si = c.seg.findIndex((s) => k >= s[0] && k <= s[1]), seg = c.seg[si];
  const w: AbWx = { s: 'none', t: null, rr: null, pp: null, sn: null, fx: null, vs: null, rs: null, measured: false, z: {}, forest: seg?.[2] ?? 0, h: seg?.[3] ?? 0 };
  if (!d) return w;
  const f = d.fc ? nearest(d.fc.p, k, FC_REACH_KM) : null;
  if (f && d.fc) {
    const h = Math.round((ms - d.fc.t0) / HR), g = (v: Series | undefined, s: number) => { const x = v?.[h]; return x == null ? null : x / s; };
    w.t = g(f.t, 10); w.rr = g(f.rr, 100); w.pp = g(f.pp, 1); w.sn = g(f.sn, 1); w.vs = g(f.vs, 1000); w.rs = g(f.rs, 10);
    const fx = g(f.fx, 10); w.fx = fx == null ? null : Math.round(fx * 3.6);
  }
  const lead = d.slotMs == null ? null : Math.round((ms - d.slotMs) / HR), z = d.z[si];
  if (lead != null && lead <= 6) { if (z) for (const [g, lv] of Object.entries(z)) w.z[g as AbHazard] = lv[Math.max(0, lead)]; }
  if ((lead == null || lead > 6) && w.t != null) {
    // Beyond the hazard file: plain thresholds on the forecast, never the highest level.
    const { fx, rr, sn, t, vs } = w;
    if (fx != null && fx >= 90) w.z.w = 2; else if (fx != null && fx >= 75) w.z.w = 1;
    if (rr != null && rr >= 5) w.z.r = 2;
    if (rr != null && rr >= 0.2 && sn != null && sn >= 50 && t <= 2) w.z.s = 2; else if (rr != null && rr >= 0.1 && t <= 0) w.z.g = 2;
    if (vs != null && vs < 1) w.z.n = 1;
  }
  const st = ms - nowMs < HR * 0.9 ? nearest(d.st, k, 12) : null;
  if (st) { if (st.rs != null) { w.rs = st.rs; w.measured = true; } if (st.vis != null) w.vs = st.vis / 1000; }
  let s: AbRoadState = 'none';
  if (w.t != null) {
    const rr = w.rr ?? 0;
    s = rr >= 2 ? 'heavy' : rr >= 0.15 || (w.pp ?? 0) >= 60 ? 'wet' : 'dry';
    if (st && s !== 'heavy') { if (st.cls === 'wet') s = 'wet'; else if (st.cls === 'dry' && rr < 0.3) s = 'dry'; }
    if (rr >= 0.1 && (w.sn ?? 0) >= 50 && w.t <= 2) s = 'snow';
  } else if (st && (st.cls === 'wet' || st.cls === 'dry')) s = st.cls;
  if ((w.z.s ?? 0) >= 2) s = 'snow';
  if ((w.z.g ?? 0) >= 1 || st?.cls === 'ice' || st?.cls === 'frost') s = 'ice';
  // What lies on the road now does not vanish within the hour: measured ice up to 3 h in the cold, a wet road 1 h.
  if (lead != null && lead > 0 && lead <= 3 && (z?.g?.[0] ?? 0) > 0 && w.t != null && w.t <= 3 && s !== 'snow') { s = 'ice'; w.z.g = Math.max(w.z.g ?? 0, 1); }
  else if (lead != null && lead > 0 && lead <= 1 && s === 'dry' && nearest(d.st, k, 8)?.cls === 'wet') s = 'wet';
  w.s = s;
  return w;
}

/** Letters of a whole corridor for the overview map. */
export function abNowRow(c: AbCorridor, d: AbCorrWx, nowMs: number): string {
  let s = '';
  for (let k = 0; k < c.len; k += AB_CELL_KM) s += AB_LETTER[abWxAt(c, d, Math.min(c.len, k + AB_CELL_KM / 2), nowMs, nowMs).s];
  return s;
}
