/** What the tab "Lage" says: things around the fire, places in the wind, the sentence for the chosen time. Pure. */
import { K8, NB, R8, bearingTo, distTo, kmText, nf, oct, turnOf, type Km, type Outline } from './lageGeo';
import type { Place, WaterBody } from './ground';
import type { OsmKind } from './osmFormat';
import type { LageHour, Wx } from './lageWeather';

export interface Near { x: number; y: number; km: number; dir: number; name: string; title: string; kind: 'wasser' | 'wege' | 'wache' }
export interface OsmKm { kind: OsmKind; x: number; y: number; name: string }

const nearest = <T extends { x: number; y: number }>(o: Outline, l: readonly T[], max: number): Array<{ p: T; km: number; dir: number }> => l.map((p) => ({ p, km: distTo(o, p.x, p.y), dir: oct(bearingTo(o, p.x, p.y)) })).filter((q) => q.km <= max).sort((a, b) => a.km - b.km);
export const REACH_KM = 8;

/** Nearest water, ways in and fire station; at most eight lines, each kind once, two rescue points. */
export function around(o: Outline, osm: readonly OsmKm[], waters: readonly WaterBody[]): Near[] {
  const out: Near[] = [], of = (k: OsmKind) => osm.filter((p) => p.kind === k);
  const add = (h: { p: { x: number; y: number }; km: number; dir: number } | undefined, title: string, name: string, kind: Near['kind']) => { if (h) out.push({ x: h.p.x, y: h.p.y, km: h.km, dir: h.dir, title, name, kind }); };
  add(nearest(o, of('pond'), REACH_KM)[0], 'Löschteich', '', 'wasser');
  add(nearest(o, of('tank'), REACH_KM)[0], 'Löschwasserbehälter', '', 'wasser');
  add(nearest(o, of('suction'), REACH_KM)[0], 'Saugstelle', '', 'wasser');
  let sea: { p: { x: number; y: number }; km: number; dir: number; name: string } | null = null;
  for (const w of waters) if (w.ha >= 2) for (const q of ringPoints(w.ring)) { const km = Math.hypot(q[0] - o.c[0], q[1] - o.c[1]); if (km > REACH_KM + 12) continue; const d = distTo(o, q[0], q[1]); if (d <= REACH_KM && (!sea || d < sea.km)) sea = { p: { x: q[0], y: q[1] }, km: d, dir: oct(bearingTo(o, q[0], q[1])), name: w.name }; }
  if (sea) add(sea, sea.name, '', 'wasser');
  add(nearest(o, of('hydrant'), REACH_KM)[0], 'Hydrant', '', 'wasser');
  out.sort((a, b) => a.km - b.km);
  for (const h of nearest(o, of('rescue'), REACH_KM).slice(0, 2)) add(h, 'Rettungspunkt', h.p.name, 'wege');
  const st = nearest(o, of('station'), REACH_KM)[0]; add(st, 'Feuerwache', st?.p.name ?? '', 'wache');
  return out;
}
/** Points every 150 m along a shore, so that a long straight one is not missed. */
function ringPoints(r: readonly Km[]): Km[] { const o: Km[] = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], n = Math.min(40, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.15))); for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return o; }

export const SECTOR_DEG = 38, ROSE_KM = 5;
export interface PlaceNear { x: number; y: number; name: string; km: number; bearing: number }
export function placesNear(o: Outline, places: readonly Place[]): PlaceNear[] {
  const out: PlaceNear[] = [];
  for (const p of places) { const km = distTo(o, p.x, p.y); if (km < ROSE_KM && !out.some((q) => q.name === p.name)) out.push({ x: p.x, y: p.y, name: p.name, km, bearing: bearingTo(o, p.x, p.y) }); }
  return out.sort((a, b) => a.km - b.km);
}
/** Does the place lie where the wind (coming from `from`) blows to? */
export const inWind = (p: PlaceNear, from: number): boolean => Math.abs(turnOf(p.bearing, (from + 180) % 360)) < SECTOR_DEG;

const pad2 = (n: number) => String(n).padStart(2, '0');
export const clock = (ms: number): string => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
export const uhr = (ms: number): string => `${new Date(ms).getHours()}${NB}Uhr`;
export const dayText = (ms: number): string => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });

export function sentence(q: { ms: number; wx: Wx | null; fire: Outline | null; next: { at: number; d: number } | null; lee: PlaceNear | null; firstSignalMs: number | null; dayMs: number }): { head: string; text: string } {
  const w = q.wx;
  if (!q.fire) return { head: 'Noch kein Feuer gesehen', text: q.firstSignalMs == null ? '' : `Der erste Satellit meldet das Feuer um ${clock(q.firstSignalMs)}${NB}Uhr.` };
  if (!w) return { head: 'Keine Winddaten für diese Stunde', text: 'Ohne Wind lässt sich keine Front zeigen.' };
  const air = `${w.g == null ? `Wind ${nf(w.w)}` : `Böen ${nf(w.g)}`}${NB}km/h, Luftfeuchte ${nf(w.rh)}${NB}%.`, to = q.lee ? ` In Windrichtung: ${q.lee.name}, ${kmText(q.lee.km)}.` : '';
  if (q.next) return { head: `Wind dreht bis ${uhr(q.next.at)} von ${R8[oct(w.d)]} auf ${R8[oct(q.next.d)]}`, text: `Dann drückt er auf die ${R8[oct(q.next.d + 180)]}seite.${to}` };
  if (w.w < 3) return { head: 'Kaum Wind', text: `${air} Das Feuer folgt jetzt eher dem Hang.` };
  return { head: `Wind aus ${R8[oct(w.d)]} treibt nach ${R8[oct(w.d + 180)]}`, text: air + to };
}

export interface DayStat { label: string; value: string; note: string }
/** The day in numbers: hours of the local day only. */
export function dayStats(h: readonly LageHour[], dayMs: number): DayStat[] {
  const d = h.filter((x) => x.ms >= dayMs && x.ms < dayMs + 24 * 3_600_000);
  if (d.length < 12) return [];
  const dry = d.reduce((a, b) => (b.rh < a.rh ? b : a)), hot = d.reduce((a, b) => (b.t > a.t ? b : a)), g = d.filter((x) => x.g != null), gu = g.length ? g.reduce((a, b) => (b.g! > a.g! ? b : a)) : null;
  return [
    { label: 'Trockenste Stunde', value: `${nf(dry.rh)}${NB}%`, note: `Luftfeuchte um ${uhr(dry.ms)}` },
    ...(gu ? [{ label: 'Stärkste Böen', value: `${nf(gu.g!)}${NB}km/h`, note: `aus ${R8[oct(gu.d)]}, ${uhr(gu.ms)}` }] : []),
    { label: 'Heißeste Stunde', value: `${nf(hot.t)}${NB}°C`, note: `um ${uhr(hot.ms)}` },
  ];
}
export { K8, R8 };
