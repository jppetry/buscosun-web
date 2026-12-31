/**
 * HD rain radar — the words: one line for the place, the three kinds, the clock row. Pure (`verify:hd-radar`).
 * Rules: measured and forecast stay apart, missing is "keine Daten", hail is what the radar sees and never a warning.
 */
import { DACH_H, DACH_W, dachFlowAt, dachKm, dachMm, dachNode } from '../../sources/radarDach';
import { hdEnd, hdHailAt, type HdSample, type HdStack } from './hdStack';

export type HdKind = 'rain' | 'snow' | 'hail';
export type HdPhase = 'rain' | 'mix' | 'snow' | 'hail';
/** 0 = outside, 1 = DE, 2 = AT, 3 = CH and Liechtenstein */
export type HdCountry = 0 | 1 | 2 | 3;
export interface HdPlace { x: number; y: number; /** metres, null = not known yet */ height: number | null; cc: HdCountry }
export interface HdText { h: string; sub: string }

/** Below this it counts as dry in the texts, mm/h. */
export const HD_WET = 0.12;
const MIN = 60_000, NB = '\u00a0';
const FMT = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Berlin' });
export const hdClock = (ms: number): string => FMT.format(ms).replace(/^0(\d:)/, '$1');
export const hdNum = (v: number): string => (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));
export const hdPhase = (s: HdSample): HdPhase => (s.hail ? 'hail' : s.snow > 0.62 ? 'snow' : s.snow > 0.3 ? 'mix' : 'rain');
const NAME: Record<HdPhase, string> = { hail: 'Hagel', snow: 'Schnee', mix: 'Schneeregen', rain: 'Regen' };
const DIR = ['nördlich', 'nordöstlich', 'östlich', 'südöstlich', 'südlich', 'südwestlich', 'westlich', 'nordwestlich'];
const dirOf = (dx: number, dy: number): string => DIR[Math.floor(Math.atan2(dx, -dy) / (Math.PI / 4) + 8.5) % 8];
const r5 = (n: number): number => Math.max(5, Math.round(n / 5) * 5);

interface Run { a: number; b: number; mx: number; k: HdPhase }
const word = (r: Run): string => (r.k === 'rain' ? (r.mx < 2.5 ? 'Leichter Regen' : r.mx < 10 ? 'Regen' : 'Starker Regen') : r.k === 'snow' ? (r.mx < 1 ? 'Leichter Schneefall' : 'Schneefall') : NAME[r.k]);
const low = (r: Run): string => word(r).replace(/^(Leichter|Starker)/, (w) => w.toLowerCase());

/** Wet spells from minute `from` on; gaps of up to 10 minutes and single specks do not count. */
export function hdRuns(series: readonly HdSample[], from: number): Run[] {
  const out: (Run & { n: Partial<Record<HdPhase, number>> })[] = [];
  for (const q of series) {
    if (q.t < from || q.mm < HD_WET) continue;
    let c = out[out.length - 1];
    if (c && q.t - c.b <= 10) c.b = q.t; else out.push((c = { a: q.t, b: q.t, mx: 0, k: 'rain', n: {} }));
    c.mx = Math.max(c.mx, q.mm);
    const k = hdPhase(q); if (k !== 'hail') c.n[k] = (c.n[k] ?? 0) + 1;
  }
  for (const r of out) r.k = (Object.entries(r.n) as [HdPhase, number][]).sort((p, q) => q[1] - p[1])[0]?.[0] ?? 'rain';
  return out.filter((r) => r.b - r.a >= 5 || r.mx > 0.4);
}

export interface HdNear {
  /** strongest within 60 km (everywhere without a place), mm/h */
  mx: number;
  snow: { km: number; dir: string } | null;
  hail: { km: number; dir: string; big: boolean } | null;
  hailCount: number;
}
/** What lies around the place in the newest measurement; `land` gives the country of a cell. */
export function hdNear(s: HdStack, p: HdPlace | null, land: (x: number, y: number) => HdCountry): HdNear {
  const d = s.frames.find((f) => f.ms === s.now)?.data, hail = hdHailAt(s, 0), out: HdNear = { mx: 0, snow: null, hail: null, hailCount: hail.length };
  if (!d) return out;
  const km = p ? dachKm(p.y) : 1, M = p ? 330 / km : Infinity, R = p ? 60 / km : Infinity, cx = p?.x ?? 0, cy = p?.y ?? 0;
  let best = Infinity, top = 0;
  for (let j = Math.max(0, Math.floor(cy - M)), j1 = Math.min(DACH_H, cy + M); j < j1; j++) for (let i = Math.max(0, Math.floor(cx - M)), i1 = Math.min(DACH_W, cx + M); i < i1; i++) {
    const k = (j * DACH_W + i) * 2, r = d[k];
    if (r < 23) continue;   // 0,12 mm/h
    const dx = i + 0.5 - cx, dy = j + 0.5 - cy, l = Math.hypot(dx, dy);
    if (l < R && r > top && land(i, j)) top = r;
    if (p && l < best && d[k + 1] > 170 && land(i, j)) { best = l; out.snow = { km: l * km, dir: dirOf(dx, dy) }; }
  }
  out.mx = top ? dachMm(top) : 0;
  if (p) {
    best = Infinity;
    for (const h of hail) { const dx = h[0] + 0.5 - cx, dy = h[1] + 0.5 - cy, l = Math.hypot(dx, dy); if (l < best) { best = l; out.hail = { km: l * km, dir: dirOf(dx, dy), big: h[2] === 2 }; } }
  }
  return out;
}

/** Snow line at the place, rounded to 50 m; null = not known. */
export const hdSnowLine = (s: HdStack, p: { x: number; y: number }): number | null => (s.meta.snowLine ? Math.max(0, Math.round(dachNode(s.meta.snowLine, p.x, p.y) / 50) * 50) : null);
const hailKnown = (s: HdStack): boolean => s.meta.src.de.kind === 'measured';

export interface HdSayIn { stack: HdStack; place: HdPlace | null; series: readonly HdSample[]; near: HdNear; kind: HdKind | null; /** real time */ clock: number; /** forecast pictures are all there */ ready: boolean }
export function hdSay({ stack: s, place: p, series, near, kind, clock, ready }: HdSayIn): HdText {
  const endT = hdEnd(s), end = hdClock(s.now + endT * MIN), at = (t: number) => hdClock(s.now + t * MIN);
  const age = Math.max(0, Math.min(30, (clock - s.now) / MIN));
  if (!p) return { h: 'Tippe auf deinen Ort', sub: 'Dann siehst du, wann es regnet oder schneit.' };
  if (!p.cc) return { h: 'Hier keine Radardaten', sub: 'Nur Deutschland, Österreich und Schweiz' };
  if (kind === 'snow') {
    const sl = hdSnowLine(s, p), here = p.height == null ? '' : `Hier ${Math.round(p.height / 10) * 10}${NB}m`;
    const far = !near.snow ? 'in der Nähe schneit es nicht' : near.snow.km > 3 ? `Schnee ${Math.round(near.snow.km)}${NB}km ${near.snow.dir}` : 'gerade schneit es';
    return { h: sl == null ? 'Schneegrenze: keine Angabe' : `Schnee ab etwa ${sl}${NB}m`, sub: here ? `${here}, ${far}` : far[0].toUpperCase() + far.slice(1) };
  }
  if (kind === 'hail') {
    if (p.cc === 2) return { h: 'Keine Hageldaten', sub: 'Für Österreich gibt es keine freien Daten' };
    if (p.cc === 3) return { h: 'Keine Hageldaten', sub: 'Für die Schweiz noch nicht eingebunden' };
    if (!hailKnown(s)) return { h: 'Keine Hageldaten', sub: 'Die Messung fehlt gerade' };
    if (!near.hail) return { h: 'Gerade kein Hagel', sub: 'In Deutschland gerade nirgends erkannt' };
    const big = near.hail.big ? 'großen Hagel' : 'Hagel';
    return near.hail.km < 3 ? { h: `Radar erkennt hier ${big}`, sub: `Messung von ${at(0)}` } : { h: `Hagel ${Math.round(near.hail.km)}${NB}km ${near.hail.dir}`, sub: `Vom Radar erkannt um ${at(0)}` };
  }
  if (!ready) return { h: 'Vorhersage wird geladen', sub: `Gemessen um ${at(0)}` };
  const late = clock - s.now > 20 * MIN ? `Letzte Messung um ${at(0)}` : null, rs = hdRuns(series, Math.floor(age / 5) * 5);
  const out = ((): HdText => {
    if (!rs.length) return { h: `Trocken bis mindestens ${end}`, sub: 'Kein Niederschlag im Anflug' };
    const r = rs[0], n = rs[1], long = r.b >= endT - 5, till = long ? `bis mindestens ${end}` : `bis ${at(r.b + 5)}`;
    if (r.a <= age) {
      const left = r5(r.b + 2 - age);
      return {
        h: long || left >= 60 ? `${word(r)} ${till}` : `Noch ${left}${NB}min ${low(r)}`,
        sub: long ? `Am stärksten ${hdNum(r.mx)}${NB}mm/h` : n ? `Nächster Schauer ${at(n.a)}${n.b < endT - 5 ? ` bis ${at(n.b + 5)}` : ''}` : `Danach trocken bis ${end}`,
      };
    }
    return r.a - age <= 10 ? { h: `Gleich ${low(r)}`, sub: till[0].toUpperCase() + till.slice(1) } : { h: `Trocken bis ${at(r.a)}`, sub: `Dann ${low(r)} ${till}` };
  })();
  return late ? { h: out.h, sub: late } : out;
}

/** The three buttons: what there is of each kind. */
export function hdChips(s: HdStack, p: HdPlace | null, near: HdNear): Record<HdKind, string> {
  const sl = p && p.cc ? hdSnowLine(s, p) : null;
  let snow = 'keine Angabe';
  if (sl != null) snow = `ab ${sl}${NB}m`;
  else if (!p && s.meta.snowLine) { const v = [...s.meta.snowLine.v].sort((a, b) => a - b), q = (f: number) => Math.max(0, Math.round(v[Math.floor(f * (v.length - 1))] / 100) * 100); snow = `ab ${q(0.1)}–${q(0.9)}${NB}m`; }
  if (p && !p.cc) return { rain: 'keine Daten', snow: 'keine Daten', hail: 'keine Daten' };
  const hail = (p && p.cc !== 1) || !hailKnown(s) ? 'keine Daten' : !near.hailCount ? 'gerade keiner' : near.hail ? (near.hail.km < 3 ? 'hier erkannt' : `${Math.round(near.hail.km)}${NB}km entfernt`) : 'erkannt';
  return { rain: near.mx ? `bis ${hdNum(near.mx)}${NB}mm/h` : p ? 'keiner im Umkreis' : 'keiner', snow, hail };
}

/** Clock row: value at the place and where it comes from. */
export function hdClockRow(q: HdSample | null, cc: HdCountry): { what: string; how: string } {
  const what = !q ? '' : !cc ? 'keine Daten' : q.hail ? 'Hagel' : q.mm >= HD_WET ? `${NAME[hdPhase(q)]}, ${hdNum(q.mm)}${NB}mm/h` : 'trocken';
  const t = q?.t ?? 0;
  return { what, how: t > 2 ? 'Vorhersage' : cc === 2 ? 'Radaranalyse' : t < -2 ? 'gemessen' : 'zuletzt gemessen' };
}
/** Way upstream of the place, cells per minute (the picture moves with +v). */
export function hdUpstream(s: HdStack, p: { x: number; y: number }): { vx: number; vy: number; kmh: number } {
  const [vx, vy] = dachFlowAt(s.meta.flow, p.x, p.y);
  return { vx: vx / 10, vy: vy / 10, kmh: Math.hypot(vx, vy) * dachKm(p.y) * 6 };
}
/** Colour of a value in the ribbon and on the line. */
const TONE: Record<HdPhase, readonly string[]> = { rain: ['#3277c4', '#37b4dc', '#ecb52b', '#e8622f'], snow: ['#8d7cd8', '#8d7cd8', '#7462c4', '#7462c4'], mix: ['#6a78cf', '#6a78cf', '#6a78cf', '#6a78cf'], hail: ['#ff3d8b', '#ff3d8b', '#ff3d8b', '#ff3d8b'] };
export const hdTone = (s: HdSample): string => TONE[hdPhase(s)][s.mm < 1.2 ? 0 : s.mm < 6 ? 1 : s.mm < 25 ? 2 : 3];
