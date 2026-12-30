/**
 * Autobahn page — the dark map: every motorway in the colour of the chosen view (road, temperature, sight, wind), the measuring
 * points as lights that show their value once you are close, hazards of the weather as pins, traffic only as small marks. Also the
 * small locator of one motorway.
 */
import { AB_CELL_KM, AB_MORE_H, clamp, kmPoint, type AbCorridor, type AbNow } from './abNet';
import { AB_FONT, fit, glyph } from './abDraw';
import { abCity } from './abCities';
import { abAcute } from './abTrip';
import { AB_PATCH, type AbIcon } from './abSay';
import type { AbLook } from './abLook';
import { AB_LOUD, AB_TEMP, abCells, abClsState, abTempColor, abVal, type AbModel, type AbMotorway, type AbPoint } from './abRoads';
import { abNowRow, abSightLetter, abStateOf, abTempLetter, abWindLetter, abWxAt, type AbRoadState } from './abWeather';

export type AbView = 'state' | 'temp' | 'sight' | 'wind' | 'sun';
export const AB_VIEWS: ReadonlyArray<readonly [AbView, string]> = [['state', 'Fahrbahn'], ['temp', 'Temperatur'], ['sight', 'Sicht'], ['wind', 'Wind'], ['sun', 'Sonne']];
/** Zoom and the shift of the middle in km. */
export interface AbCam { z: number; x: number; y: number }
export interface AbBigHit { x: number; y: number; road: AbMotorway; st?: AbPoint }

const NONE = '#4B5468';
const DARK: Readonly<Record<AbRoadState, string>> = Object.freeze({ none: NONE, dry: '#A79E8B', wet: '#4C9BEA', heavy: '#2A6BD0', snow: '#FFFFFF', ice: '#C06CF0' });
const LEVEL = ['#FF5B45', '#FFB13B', '#E8DDBE', '#6E8297'];
const SUN = ['#FF5B45', '#FFC93B', '#6E8297'];
const at = (l: string): number => l.charCodeAt(0) - 97;
const color = (view: AbView, l: string): string => (view === 'state' ? DARK[abStateOf(l)] : l === '-' || !l ? NONE : view === 'temp' ? AB_TEMP[at(l)]?.[1] ?? NONE : (view === 'sun' ? SUN : LEVEL)[at(l)] ?? NONE);
export const AB_VIEW_KEY: Readonly<Record<AbView, ReadonlyArray<readonly [string, string]>>> = Object.freeze({
  state: [[DARK.dry, 'trocken'], [DARK.wet, 'nass'], [DARK.heavy, 'starker Regen'], [DARK.snow, 'Schnee'], [DARK.ice, 'Glätte möglich']],
  temp: AB_TEMP.map(([, c], i) => [c, ['unter −3 °C', '−3 bis 0', '0 bis 2', '2 bis 6', '6 bis 12', 'darüber'][i]] as const),
  sight: LEVEL.map((c, i) => [c, ['unter 150 m', 'unter 1 km', 'unter 4 km', 'weiter'][i]] as const),
  wind: LEVEL.map((c, i) => [c, ['Böen ab 90 km/h', 'ab 65', 'ab 40', 'darunter'][i]] as const),
  sun: SUN.map((c, i) => [c, ['kann blenden, dazu nass', 'kann blenden', 'blendet nicht'][i]] as const),
});

/**
 * Letters of a corridor's cells in a view and hour. From the producer's file; while that has no such rows (older file, too old,
 * not readable) only the present, from what the measuring points report.
 */
export function abRow(M: AbModel, now: AbNow | null, c: AbCorridor, view: AbView, h: number): string {
  const n = Math.ceil(c.len / AB_CELL_KM), x = now?.x?.[c.id];
  if (view === 'sun') {
    if (!M.hz?.fc) return '-'.repeat(n);
    const i = clamp(Math.round((M.now + h * 3_600_000 - M.hz.slotMs) / 3_600_000), 0, AB_MORE_H), z = M.hz.of(c.id);
    return Array.from({ length: n }, (_, q) => { const k = Math.min(c.len, (q + 0.5) * AB_CELL_KM), v = z[c.seg.findIndex((s) => k >= s[0] && k <= s[1])]?.l?.[i] ?? 0; return v >= 2 ? 'a' : v ? 'b' : 'c'; }).join('');
  }
  if (x && now?.at != null) {
    const i = Math.max(0, Math.round((M.now + h * 3_600_000 - now.at) / 3_600_000)), len = x[0].length / (AB_MORE_H + 1);
    return i > AB_MORE_H ? '-'.repeat(n) : x[AB_VIEWS.findIndex(([v]) => v === view)].slice(i * len, (i + 1) * len);
  }
  if (h) return '-'.repeat(n);
  if (view === 'state' && now?.c[c.id]) return now.c[c.id];
  const pts = c.st.flatMap(([id, k]) => { const p = M.st.get(id); return p && p.cls !== 'nodata' ? [{ k, id, n: p.n, cls: p.cls, rs: p.rs, ta: p.ta, wg: p.wg == null ? null : Math.round(p.wg * 3.6), vis: p.vis }] : []; });
  const d = M.wx(c.id) ?? { fc: null, st: pts, z: c.seg.map(() => null), slotMs: M.slot };
  if (view === 'state') return abNowRow(c, d, M.now);
  let s = '';
  for (let k = 0; k < c.len; k += AB_CELL_KM) {
    const m = Math.min(c.len, k + AB_CELL_KM / 2);
    if (view === 'wind') { const p = pts.filter((q) => q.wg != null && Math.abs(q.k - m) < 12).sort((a, b) => Math.abs(a.k - m) - Math.abs(b.k - m))[0]; s += abWindLetter(p?.wg ?? null); }
    else { const w = abWxAt(c, d, m, M.now, M.now); s += view === 'temp' ? abTempLetter(w.rs) : abSightLetter(w.vs); }
  }
  return s;
}

const BIG = ['Berlin', 'Hamburg', 'München', 'Köln', 'Frankfurt am Main', 'Stuttgart', 'Leipzig', 'Hannover', 'Nürnberg', 'Rostock'];
const MORE = ['Dresden', 'Bremen', 'Dortmund', 'Kassel', 'Erfurt', 'Würzburg', 'Ulm', 'Karlsruhe', 'Freiburg', 'Magdeburg', 'Regensburg', 'Augsburg', 'Saarbrücken', 'Kiel', 'Salzburg'];
const kx = (p: readonly number[]) => (p[0] - 10.45) * 70, ky = (p: readonly number[]) => -(p[1] - 51.13) * 111.2;
/** Pixels per km at zoom 1. */
export const abBase = (w: number, h: number): number => Math.min(w / 700, h / 900);
export const AB_ZOOM = 12;

export interface AbBigIn { M: AbModel; now: AbNow | null; cam: AbCam; view: AbView; hour: number; focus: AbMotorway | null; /** the weather of every motorway at that hour, for the pins */ looks?: readonly AbLook[]; /** the others step back */ only?: ReadonlySet<AbMotorway> | null; /** px kept free at the upper and lower edge */ pad?: readonly [number, number] }
export function drawBigMap(cv: HTMLCanvasElement, { M, now, cam, view, hour, focus, looks = [], only = null, pad = [0, 0] }: AbBigIn): AbBigHit[] {
  const f = fit(cv), hit: AbBigHit[] = [];
  if (!f) return hit;
  const [g, w, H] = f, h = H - pad[0] - pad[1], s = abBase(w, h) * cam.z, X = (p: readonly number[]) => w / 2 + (kx(p) - cam.x) * s, Y = (p: readonly number[]) => pad[0] + h / 2 + (ky(p) - cam.y) * s;
  const out = (x: number, y: number, m: number) => x < -m || y < -m || x > w + m || y > H + m;
  g.fillStyle = '#131A26'; g.fillRect(0, 0, w, H);
  g.beginPath(); for (const r of M.net.de ?? []) { r.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.closePath(); }
  g.fillStyle = '#1C2535'; g.fill(); g.strokeStyle = '#3A475E'; g.lineWidth = 1.2; g.stroke();
  const wd = clamp(s * 2.6, 2.2, 7);
  g.lineCap = 'round';
  for (const road of [...M.roads].reverse()) for (const { c } of road.cs) {
    const row = abRow(M, now, c, view, hour);
    abCells(c).forEach((q, i) => {
      const x = X(q[2]), y = Y(q[2]);
      if (out(x, y, 30)) return;
      hit.push({ x, y, road });
      const col = color(view, row[i] ?? '-');
      g.globalAlpha = (focus ? focus !== road : only && !only.has(road)) ? 0.16 : 1; g.strokeStyle = col; g.lineWidth = focus === road ? wd + 2 : wd; g.setLineDash(col === NONE ? [1, wd * 1.8] : []);
      g.beginPath(); q.forEach((p, j) => (j ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.stroke();
    });
  }
  g.setLineDash([]); g.globalAlpha = 1; g.textAlign = 'center'; g.lineJoin = 'round';
  const boxes: number[][] = [], free = (x: number, y: number, a: number, b: number) => { if (boxes.some((q) => Math.abs(q[0] - x) < q[2] + a && Math.abs(q[1] - y) < q[3] + b)) return false; boxes.push([x, y, a, b]); return true; };
  const roads = focus ? [focus] : M.roads;
  if (!hour && view !== 'sun') for (const road of roads) for (const p of road.st) {
    const x = X([p.lon, p.lat]), y = Y([p.lon, p.lat]);
    if (out(x, y, 20)) continue;
    const gust = p.wg == null ? null : p.wg * 3.6, sight = p.vis == null ? null : p.vis / 1000, r = clamp(1.6 + s * 0.9, 2.2, 8);
    g.fillStyle = view === 'sight' ? color(view, abSightLetter(sight)) : view === 'wind' ? color(view, abWindLetter(gust)) : view === 'temp' ? abTempColor(p.rs) : DARK[abClsState(p.cls)];
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#0D131D'; g.lineWidth = clamp(s * 0.7, 0.8, 2); g.stroke();
    if (r > 3.6) hit.push({ x, y, st: p, road });
    const t = view === 'wind' ? (gust == null ? null : `${Math.round(gust)}`) : view === 'sight' ? (sight == null ? null : abVal(sight)) : p.rs == null ? null : `${abVal(p.rs)}°`;
    if (s > 2.6 && t && free(x, y - r - 12, 19, 10)) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 19, y - r - 22, 38, 20, 6); g.fill(); g.fillStyle = '#2C2A26'; g.font = `600 14px ${AB_FONT}`; g.fillText(t, x, y - r - 7); }
  }
  const pins: Array<[number, number, number, AbIcon, AbMotorway]> = [];
  const shown = (r: AbMotorway) => (focus ? r === focus : !only || only.has(r)), room = (x: number, y: number, r: number) => !out(x, y, 20) && !pins.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 2);
  // Weather first and large. Standing water is everywhere when it rains: its pins only come up close, the colour of the road says it before.
  if (view === 'state') for (const l of looks) if (shown(l.road)) for (const q of l.z) {
    if (q.g === 'r' && s < 1.7) continue;
    const p = kmPoint(q.seg.c, (q.seg.a + q.seg.b) / 2), r = clamp(7 + s * 3, 10, 14);
    if (room(X(p), Y(p), r)) pins.push([X(p), Y(p), r, AB_PATCH[q.g][0], l.road]);
  }
  if (!hour && view === 'state') for (const road of roads) if (shown(road)) for (const m of road.msg) {
    const c = AB_LOUD.includes(m.k) && abAcute(m, M.now) ? road.cs.find((q) => q.c.id === m.c)?.c : null, p = c && kmPoint(c, (m.a + m.b) / 2);
    const r = s > 1.7 ? 9 : 4.5;
    if (p && room(X(p), Y(p), r)) pins.push([X(p), Y(p), r, m.k as AbIcon, road]);
  }
  g.font = `500 14px ${AB_FONT}`;
  for (const n of s > 1.7 ? [...BIG, ...MORE] : BIG) {
    const p = abCity(n)?.p, t = n.replace(/ am Main$/, '');
    if (!p) continue;
    // Above the town, or below it when something reported covers that place.
    const x = X(p), m = g.measureText(t).width / 2 + 3, y = [Y(p) - 7, Y(p) + 18].find((v) => !pins.some((q) => Math.abs(q[0] - x) < m + q[2] && Math.abs(q[1] - v + 4) < 9 + q[2]) && free(x, v - 4, m, 9));
    if (y == null) continue;
    g.lineWidth = 4; g.strokeStyle = '#131A26'; g.strokeText(t, x, y); g.fillStyle = '#D9DFEA'; g.fillText(t, x, y);
  }
  if (s > 1.7) for (const road of M.roads) for (const { c } of road.cs) for (let k = 12; k < c.len; k += 60 / Math.max(1, s / 2)) {
    const p = kmPoint(c, k), x = X(p), y = Y(p);
    if (out(x, y, 0)) continue;
    g.font = `700 12px ${AB_FONT}`;
    const m = g.measureText(road.road).width / 2 + 5;
    if (!free(x, y, m + 2, 11)) continue;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - m - 1.5, y - 10.5, 2 * m + 3, 20, 5); g.fill();
    g.fillStyle = '#1D50A0'; g.beginPath(); g.roundRect(x - m, y - 9, 2 * m, 17, 4); g.fill(); g.fillStyle = '#fff'; g.fillText(road.road, x, y + 4);
  }
  for (const [x, y, r, k, road] of pins) { if (r > 5) glyph(g, k, x, y, r); else { g.fillStyle = '#E5483B'; g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); } hit.push({ x, y, road }); }
  return hit;
}
/** What lies under a finger or the pointer; a measuring point wins over its road. */
export const abHitAt = (hits: readonly AbBigHit[], x: number, y: number): AbBigHit | null => {
  let b: AbBigHit | null = null, best = 22;
  for (const q of hits) { const d = Math.hypot(q.x - x, q.y - y) - (q.st ? 9 : 0); if (d < best) { best = d; b = q; } }
  return b;
};
/** Zooms by `f` around a place of the canvas. */
export function abZoom(cam: AbCam, f: number, px: number, py: number, w: number, h: number): AbCam {
  const s = abBase(w, h), z = clamp(cam.z * f, 1, AB_ZOOM), dx = px - w / 2, dy = py - h / 2;
  return z === 1 ? { z, x: 0, y: 0 } : { z, x: cam.x + dx / (s * cam.z) - dx / (s * z), y: cam.y + dy / (s * cam.z) - dy / (s * z) };
}
/** Camera that shows a whole motorway. */
export function abCamOf(road: AbMotorway, w: number, h: number): AbCam {
  const P = road.cs.flatMap(({ c }) => c.line), xs = P.map(kx), ys = P.map(ky), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
  return { x: (a + b) / 2, y: (c + d) / 2, z: clamp(Math.min((w - 50) / (b - a + 8), (h - 60) / (d - c + 8)) / abBase(w, h), 1, 9) };
}
