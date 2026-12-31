/**
 * Autobahn page — one motorway as one line: its corridors in a row, segments, measuring points and messages on it, and the words
 * and colours the four levels share (all motorways → motorway → segment → measuring point). Pure, tested by `verify:ab`.
 */
import { ROAD_CLASS_LABEL } from '../roadClasses';
import type { RoadPoint } from '../roadContract';
import { AB_CELL_KM, abOnce, abRoad, abShort, kmPoint, type AbCorridor, type AbMsg, type AbNet, type LonLat } from './abNet';
import { abShields, type AbShield } from './abDraw';
import { abAcute } from './abTrip';
import { abNum } from './abSay';
import { AB_HAZARDS, AB_NAMED, abWxAt, type AbCorrWx, type AbHazard, type AbStationFc, type AbWx } from './abWeather';

const HR = 3_600_000;

/** A measuring point on the line of its corridor (at a junction it may stand on two). */
export interface AbPoint extends RoadPoint { k: number; c: AbCorridor }
export interface AbSeg { c: AbCorridor; i: number; id: string; a: number; b: number; from: string; to: string; /** km on the motorway's line */ r0: number; r1: number; st: AbPoint[] }
export interface AbMotorway {
  /** Address part ("a8") and sign ("A 8"). */
  id: string; road: string;
  cs: Array<{ c: AbCorridor; r0: number }>;
  len: number;
  seg: AbSeg[];
  st: Array<AbPoint & { r: number }>;
  /** Short carriageways that run beside a longer corridor. */
  split: AbCorridor[];
  msg: Array<AbMsg & { r0: number; r1: number }>;
  /** What the operator reports, for the small mark on the sign; the sign itself follows the weather (`abLook`). */
  traffic: Pick<AbShield, 'tone' | 'word'>;
}
/** Hazards of every segment of a corridor for seven hours; readable without the forecast of the corridor. */
export interface AbHz { slotMs: number; /** computed with a forecast? without it nothing is known about the sun */ fc: boolean; of: (id: string) => AbCorrWx['z'] }
/** Everything the levels draw from. `slot` = time of the measured slot, `null` = no measurement at all. */
export interface AbModel {
  net: AbNet; now: number; slot: number | null; msg: readonly AbMsg[];
  roads: AbMotorway[];
  st: ReadonlyMap<string, AbPoint>;
  wx: (id: string) => AbCorrWx | undefined;
  fcOf: (id: string) => AbStationFc | undefined;
  hz: AbHz | null;
}

/** The stations write ä, ö, ü as two letters; these names really have them. */
const ASCII_NAME = /^(Soest|Coesfeld|Moers|Raesfeld|Straelen|Itzehoe|Oldesloe|Buchloe|Baerl|Goethe|Michael|Kevelaer|Laer|Poel)/;
/** "GMA Bruecke Nord A1" → "Brücke Nord". */
export const abPointName = (n: string): string => n.replace(/^GMA /, '').replace(/ A\d+$/, '').split(' ').map((w) => (ASCII_NAME.test(w) ? w : w
  .replace(/(^|[^aeqAEQ])([uU])e(?!u)/g, (_, a: string, c: string) => a + (c === 'u' ? 'ü' : 'Ü')).replace(/([aA])e/g, (_, c: string) => (c === 'a' ? 'ä' : 'Ä')).replace(/([oO])e/g, (_, c: string) => (c === 'o' ? 'ö' : 'Ö')))).join(' ');

const near = (p: LonLat, c: AbCorridor): boolean => c.line.some((q) => Math.hypot((q[0] - p[0]) * 70, (q[1] - p[1]) * 111) < 6);
const last = (c: AbCorridor): LonLat => c.line[c.line.length - 1];
/** Space between two corridors on the motorway's line (km). */
const GAP_KM = 6;

export function abPoints(net: AbNet, points: readonly RoadPoint[]): Map<string, AbPoint> {
  const by = new Map(points.map((p) => [p.id, p])), out = new Map<string, AbPoint>();
  for (const c of net.c) for (const [id, k] of c.st) { const p = by.get(id); if (p) out.set(id, { ...p, n: abPointName(p.n), k, c }); }
  return out;
}

/** All motorways, the troubled ones first (order of the signs). */
export function abMotorways(net: AbNet, raw: readonly AbMsg[], known: Parameters<typeof abShields>[2], st: ReadonlyMap<string, AbPoint>, now: number): AbMotorway[] {
  const msg = abOnce(raw).filter((m) => !m.t || m.t.some(([a, b]) => now >= a && now < b)), by = new Map<string, AbCorridor[]>();
  for (const c of net.c) { const l = by.get(abRoad(c.road)); if (l) l.push(c); else by.set(abRoad(c.road), [c]); }
  return abShields(net, msg, known, now).map((sign): AbMotorway => {
    const all = by.get(sign.road) ?? [], no = Number(sign.road.replace(/\D/g, ''));
    const split = all.filter((c) => c.len < 16 && all.some((o) => o !== c && o.len > c.len && near(c.line[0], o) && near(last(c), o)));
    // Even numbers run west → east, odd ones north → south, as every corridor does.
    const key = (c: AbCorridor) => { const p = kmPoint(c, c.len / 2); return no % 2 ? -p[1] : p[0]; };
    let r = 0;
    const cs = all.filter((c) => !split.includes(c)).sort((a, b) => key(a) - key(b)).map((c) => { const x = { c, r0: r }; r += c.len + GAP_KM; return x; });
    const start = new Map(cs.map((x) => [x.c.id, x.r0]));
    const name = (c: AbCorridor, k: number) => c.j.reduce((b, x) => (Math.abs(x[0] - k) < Math.abs(b[0] - k) ? x : b), c.j[0] ?? [0, c.from])[1];
    const seg = cs.flatMap(({ c, r0 }) => c.seg.map((s, i): AbSeg => ({
      c, i, id: s[4], a: s[0], b: s[1], from: name(c, s[0]), to: name(c, s[1]), r0: r0 + s[0], r1: r0 + s[1],
      st: c.st.filter(([, k]) => k >= s[0] && (k < s[1] || i === c.seg.length - 1)).flatMap(([id, k]) => { const p = st.get(id); return p ? [{ ...p, k, c }] : []; }),
    })));
    return {
      id: cs.some((x) => x.c.id === sign.road.replace(/\s/g, '').toLowerCase()) ? sign.road.replace(/\s/g, '').toLowerCase() : cs[0].c.id,
      road: sign.road, cs, len: r - GAP_KM, seg, split,
      st: cs.flatMap(({ c, r0 }) => c.st.flatMap(([id, k]) => { const p = st.get(id); return p ? [{ ...p, k, c, r: r0 + k }] : []; })).sort((a, b) => a.r - b.r),
      msg: msg.filter((m) => start.has(m.c) && abAcute(m, now)).map((m) => ({ ...m, r0: (start.get(m.c) as number) + m.a, r1: (start.get(m.c) as number) + m.b })),
      traffic: { tone: sign.tone, word: sign.word },
    };
  });
}
export const abMotorwayOf = (roads: readonly AbMotorway[], id: string | null): AbMotorway | null =>
  (id ? roads.find((r) => r.id === id) ?? roads.find((r) => r.cs.some((x) => x.c.id === id) || r.split.some((c) => c.id === id)) ?? null : null);

/** Do the two carriageways simply run apart between these segments (else the motorway is interrupted)? */
export const abApart = (r: AbMotorway, a: AbSeg, b: AbSeg): boolean =>
  r.split.some((x) => (near(x.line[0], a.c) && near(last(x), b.c)) || (near(x.line[0], b.c) && near(last(x), a.c)));

// --- the road ------------------------------------------------------------------------------------

/** Value of a measuring point's own forecast. */
export function abFcAt(f: AbStationFc | undefined, s: 't' | 'td' | 'rs' | 'rr' | 'fx', ms: number): number | null {
  const v = f?.v[s]?.[Math.round((ms - f.t0) / HR)];
  return v == null ? null : v / (s === 'rr' ? 100 : 10);
}
const RANK = ['none', 'dry', 'wet', 'heavy', 'snow', 'ice'];
/** Worst of three places on the segment; the road temperature is the coldest one of its own measuring points. */
export function abSegWx(M: AbModel, s: AbSeg, h = 0): AbWx {
  const ms = M.now + h * HR;
  const w = [0.15, 0.5, 0.85].map((f) => abWxAt(s.c, M.wx(s.c.id), s.a + (s.b - s.a) * f, ms, M.now)).sort((a, b) => RANK.indexOf(b.s) - RANK.indexOf(a.s) || (a.rs ?? 99) - (b.rs ?? 99))[0];
  const own = s.st.map((q) => (h ? abFcAt(M.fcOf(q.id), 'rs', ms) : q.rs)).filter((v): v is number => v != null);
  return own.length ? { ...w, rs: Math.min(...own) } : w;
}
/** Hazards worth naming, the most important first; with a direction the low sun only counts where it stands ahead. */
export const abNamed = (w: AbWx, back?: boolean): AbHazard[] => AB_HAZARDS.filter((g) => (w.z[g] ?? 0) >= AB_NAMED[g] && !(g === 'l' && back != null && w.ld && w.ld !== (back ? -1 : 1)));

/** Interrupts the drive (as against roadworks, ramps, load limits). */
export const AB_LOUD: readonly string[] = ['zu', 'stau', 'unfall', 'hin'];
export const abSegMsg = (r: AbMotorway, s: AbSeg, back: boolean): AbMotorway['msg'] => r.msg.filter((m) => m.c === s.c.id && m.b > s.a && m.a < s.b && (m.d === 0 || m.d === (back ? -1 : 1)));

// --- words and colours ---------------------------------------------------------------------------

export function abMsgText(m: AbMsg): string {
  switch (m.k) {
    case 'stau': return `Stau${m.m ? `, ${m.m} min länger` : ''}`;
    case 'zu': return 'Gesperrt';
    case 'unfall': return 'Unfall';
    case 'hin': return m.e?.[0] ?? 'Störung';
    case 'as': return 'Auf- oder Abfahrt gesperrt';
    case 'lkw': return 'Einschränkung für Lkw';
    default: return `Baustelle${m.u ? ` bis ${m.u}` : ''}`;
  }
}
export const abDeg = (v: number | null | undefined): string => (v == null ? '–' : `${abVal(v)}°`);
export const abVal = (v: number | null | undefined, d = 1): string => (v == null ? '–' : abNum(Math.abs(v) < 0.05 ? 0 : v, d));
export const abCelsius = (v: number | null | undefined): string => (v == null ? 'keine Daten' : `${abVal(v)} °C`);
export const abClsState = (cls: string): 'ice' | 'wet' | 'dry' | 'none' => (cls === 'ice' || cls === 'frost' ? 'ice' : cls === 'wet' || cls === 'dry' ? cls : 'none');
export const abClsWord = (p: Pick<AbPoint, 'cls'>): string => (p.cls === 'unknown' ? 'Zustand nicht gemeldet' : p.cls === 'nodata' ? 'Keine Daten' : ROAD_CLASS_LABEL[p.cls].label);
export const abSegName = (s: AbSeg, back = false): string => { const n = [abShort(s.from), abShort(s.to)]; return (back ? n.reverse() : n).join(' – '); };
export const abWindFrom = (d: number | null): string => (d == null ? '' : ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'][Math.round(d / 45) % 8]);

/** Road temperature: cold blue, pale blue around zero, sand to orange above. */
export const AB_TEMP: ReadonlyArray<readonly [number, string]> = [[-3, '#2B50B0'], [0, '#4F8FE0'], [2, '#A5CDF2'], [6, '#EADFC2'], [12, '#EDBE7A'], [Infinity, '#DD8038']];
export const abTempColor = (v: number | null | undefined): string => (v == null ? '#8A8272' : (AB_TEMP.find(([t]) => v < t) as readonly [number, string])[1]);

/** The middle and the ends of every 4-km cell of a corridor, computed once. */
const cells = new WeakMap<AbCorridor, LonLat[][]>();
export function abCells(c: AbCorridor): LonLat[][] {
  let l = cells.get(c);
  if (!l) {
    l = [];
    for (let k = 0; k < c.len; k += AB_CELL_KM) l.push([0, 1, 2, 3, 4].map((u) => kmPoint(c, Math.min(c.len, k + u))));
    cells.set(c, l);
  }
  return l;
}
