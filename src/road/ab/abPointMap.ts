/**
 * Autobahn page — the start map: strong measuring points on thin roads, and the map of the own trip. Nothing on it covers anything
 * else: points, names and signs only take free room, and closer in there is room for all. In a computed hour there are no points
 * (nothing is measured there); the road itself carries the colour.
 */
import { AB_BIG, AB_DARK, AB_DARK_NONE as NONE, abBase, abKx, abKy, abLonLat, abRow, abViewColor, type AbCam, type AbView } from './abBigMap';
import { AB_CITIES, abCity } from './abCities';
import { AB_FONT, fit, glyph, type G } from './abDraw';
import { AB_CELL_KM, clamp, kmPoint, type AbCorridor, type AbMsg, type AbNet, type AbNow } from './abNet';
import { AB_LOUD, abCells, abClsState, abTempColor, abVal, type AbModel, type AbMotorway, type AbPoint } from './abRoads';
import type { AbIcon, AbItem } from './abSay';
import { abAcute, type AbDay, type AbTrip } from './abTrip';
import type { AbOdd } from './abKinds';
import { abSightLetter, abWindLetter } from './abWeather';

export interface AbMapHit { x: number; y: number; road: AbMotorway; st?: AbPoint; c?: AbCorridor; k?: number; msg?: AbMsg; /** a point without a value in this view */ none?: boolean }
export interface AbPointMapIn {
  M: AbModel; now: AbNow | null; cam: AbCam; view: AbView; hour: number;
  /** px kept free at the upper and lower edge */ pad: readonly [number, number];
  sel: { p: readonly [number, number]; st: AbPoint | null } | null; jam: boolean; odd: AbOdd;
}

const isDark = (c: string): boolean => { const v = parseInt(c.slice(1), 16); return ((v >> 16) * 299 + ((v >> 8) & 255) * 587 + (v & 255) * 114) / 1000 <= 125; };
/** Colour, number and weight of a point in a view; `loud` ones get their place first. */
function face(p: AbPoint, v: AbView, odd: AbOdd): { c: string; t: string; loud: boolean } {
  const rs = odd.rs.has(p.id) ? null : p.rs, g = p.wg == null || odd.wg.has(p.id) ? null : p.wg * 3.6, s = p.vis == null ? null : p.vis / 1000, z = abClsState(p.cls);
  if (v === 'wind') return { c: abViewColor(v, abWindLetter(g)), t: g == null ? '' : `${Math.round(g)}`, loud: (g ?? 0) >= 65 };
  if (v === 'sight') return { c: abViewColor(v, abSightLetter(s)), t: s == null ? '' : s < 0.985 ? abVal(Math.round(s * 10) / 10) : `${Math.max(1, Math.round(s))}`, loud: (s ?? 9) < 0.985 };
  const t = rs == null ? '' : `${abVal(rs)}°`;
  return v === 'temp' ? { c: rs == null ? NONE : abTempColor(rs), t, loud: (rs ?? 9) < 0 } : { c: AB_DARK[z], t, loud: z === 'ice' };
}
export const abHasValue = (p: AbPoint): boolean => p.rs != null || p.ta != null || p.wg != null || p.vis != null || p.wf != null;

/** Places taken so far, as middle and half size. */
function room() {
  const boxes: number[][] = [];
  return { force: (x: number, y: number, a: number, b: number) => { boxes.push([x, y, a, b]); }, take: (x: number, y: number, a: number, b: number): boolean => { if (boxes.some((q) => Math.abs(q[0] - x) < q[2] + a && Math.abs(q[1] - y) < q[3] + b)) return false; boxes.push([x, y, a, b]); return true; } };
}
function country(g: G, net: AbNet, w: number, H: number, X: (p: readonly number[]) => number, Y: (p: readonly number[]) => number): void {
  g.fillStyle = '#131A26'; g.fillRect(0, 0, w, H);
  g.beginPath(); for (const r of net.de ?? []) { r.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.closePath(); }
  g.fillStyle = '#1C2535'; g.fill(); g.strokeStyle = '#3A475E'; g.lineWidth = 1.2; g.stroke();
  g.lineCap = g.lineJoin = 'round'; g.textAlign = 'center';
}
function name(g: G, t: string, x: number, y: number): void { g.font = `500 14px ${AB_FONT}`; g.lineWidth = 4; g.strokeStyle = '#131A26'; g.strokeText(t, x, y); g.fillStyle = '#EEF1F7'; g.fillText(t, x, y); }

export function drawPointMap(cv: HTMLCanvasElement, { M, now, cam, view, hour, pad, sel, jam, odd }: AbPointMapIn): { hits: AbMapHit[]; used: Set<string> } {
  const f = fit(cv), hits: AbMapHit[] = [], used = new Set<string>();
  if (!f) return { hits, used };
  const [g, w, H] = f, h = H - pad[0] - pad[1], s = abBase(w, h) * cam.z, X = (p: readonly number[]) => w / 2 + (abKx(p) - cam.x) * s, Y = (p: readonly number[]) => pad[0] + h / 2 + (abKy(p) - cam.y) * s;
  const out = (x: number, y: number, m: number) => x < -m || y < -m || x > w + m || y > H + m;
  country(g, M.net, w, H, X, Y);
  const dots = !hour && view !== 'sun', wd = dots ? clamp(s * 2, 2, 6) : clamp(s * 5, 3.4, 9), late: Array<() => void> = [];
  for (const road of [...M.roads].reverse()) for (const { c } of road.cs) {
    const row = abRow(M, now, c, view, hour);
    abCells(c).forEach((q, i) => {
      const x = X(q[2]), y = Y(q[2]);
      if (out(x, y, 30)) return;
      const col = abViewColor(view, row[i] ?? '-');
      used.add(col);
      if (!dots) hits.push({ x, y, road, c, k: Math.min(c.len, (i + 0.5) * AB_CELL_KM) });
      const line = (lw: number, a: number) => { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(col === NONE ? [1, wd * 1.8] : []); g.beginPath(); q.forEach((p, j) => (j ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.stroke(); };
      // Possible ice and snow glow, so they are seen without any symbol on top.
      if (view === 'state' && (col === AB_DARK.ice || col === AB_DARK.snow)) late.push(() => { line(wd + 9, 0.3); line(wd + 2.5, 1); }); else line(wd, dots ? 0.62 : 1);
    });
  }
  late.forEach((x) => x()); g.setLineDash([]); g.globalAlpha = 1;
  const { force, take } = room(), R = clamp(4.2 + s * 1.9, 5.4, 9), coin = s > 2.1, F = `600 14px ${AB_FONT}`;
  if (sel) force(X(sel.p), Y(sel.p), 13, 13);
  const put = (p: AbPoint, road: AbMotorway, a: ReturnType<typeof face>) => {
    const x = X([p.lon, p.lat]), y = Y([p.lon, p.lat]), none = a.c === NONE, r = none ? R * 0.62 : R;
    if (out(x, y, 20) || sel?.st?.id === p.id) return;
    g.font = F;
    const m = coin && a.t ? Math.max(14, g.measureText(a.t).width / 2 + 8) : 0, wide = m > 0 && take(x, y, m + 1, 13);
    if (!wide && !take(x, y, r + 0.4, r + 0.4)) return;
    g.fillStyle = a.c; g.strokeStyle = '#0D131D'; g.lineWidth = 1.6; g.beginPath();
    if (wide) g.roundRect(x - m, y - 12, 2 * m, 24, 12); else g.arc(x, y, r, 0, 7);
    g.fill(); g.stroke();
    if (wide) { g.fillStyle = isDark(a.c) ? '#fff' : '#1B1A17'; g.fillText(a.t, x, y + 5.5); }
    hits.push({ x, y, road, st: p, none });
  };
  if (jam && !hour) for (const road of M.roads) for (const m of road.msg) {
    const c = AB_LOUD.includes(m.k) && abAcute(m, M.now) ? road.cs.find((q) => q.c.id === m.c)?.c : null, p = c && kmPoint(c, (m.a + m.b) / 2);
    if (p && !out(X(p), Y(p), 20) && take(X(p), Y(p), 12, 12)) { glyph(g, m.k as AbIcon, X(p), Y(p), 11); hits.push({ x: X(p), y: Y(p), road, msg: m }); }
  }
  const seen = new Set<string>(), pts = dots ? M.roads.flatMap((road) => road.st.filter((p) => abHasValue(p) && !seen.has(p.id) && seen.add(p.id)).map((p) => ({ p, road, a: face(p, view, odd) }))) : [];
  for (const q of pts) if (q.a.loud) put(q.p, q.road, q.a);
  const names: Array<() => void> = [];
  for (const n of s > 1.5 ? [...AB_BIG, ...AB_CITIES.map((c) => c.n).filter((c) => !AB_BIG.includes(c))] : AB_BIG) {
    const p = abCity(n)?.p, t = n.replace(/ am Main$/, '');
    if (!p || out(X(p), Y(p), 0)) continue;
    g.font = `500 14px ${AB_FONT}`;
    const x = X(p), m = g.measureText(t).width / 2 + 2, y = [-8, 18, -22, 32].map((d) => Y(p) + d).find((v) => take(x, v - 4, m, 8));
    if (y != null) names.push(() => name(g, t, x, y));
  }
  for (const q of pts) if (!q.a.loud && q.a.c !== NONE) put(q.p, q.road, q.a);
  if (s > 1.5) for (const q of pts) if (!q.a.loud && q.a.c === NONE) put(q.p, q.road, q.a);
  names.forEach((x) => x());
  if (s > 1.5) for (const road of M.roads) for (const { c } of road.cs) for (let k = 9; k < c.len; k += 70 / Math.max(1, s / 2)) {
    const p = kmPoint(c, k), x = X(p), y = Y(p);
    if (out(x, y, 0)) continue;
    g.font = `700 12px ${AB_FONT}`;
    const m = g.measureText(road.road).width / 2 + 5;
    if (!take(x, y, m + 2, 11)) continue;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - m - 1.5, y - 10.5, 2 * m + 3, 20, 5); g.fill();
    g.fillStyle = '#1D50A0'; g.beginPath(); g.roundRect(x - m, y - 9, 2 * m, 17, 4); g.fill(); g.fillStyle = '#fff'; g.fillText(road.road, x, y + 4);
  }
  if (sel) {
    const x = X(sel.p), y = Y(sel.p);
    g.fillStyle = sel.st && dots ? face(sel.st, view, odd).c : '#1D50A0'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3.4; g.stroke();
    g.strokeStyle = '#ffffff55'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 14.5, 0, 7); g.stroke();
  }
  return { hits, used };
}
/** What a finger means: the nearest thing; a point without a value only when nothing else is close. */
export function abNearHit(hits: readonly AbMapHit[], x: number, y: number, max: number): AbMapHit | null {
  let b: AbMapHit | null = null, d = max;
  for (const q of hits) { const e = Math.hypot(q.x - x, q.y - y) - (q.msg ? 6 : 0) + (q.none ? 9 : 0); if (e < d) { d = e; b = q; } }
  return b;
}
/** Place on the canvas ↔ place on earth. */
export const abScreen = (p: readonly number[], cam: AbCam, w: number, h: number, top: number): [number, number] => { const s = abBase(w, h) * cam.z; return [w / 2 + (abKx(p) - cam.x) * s, top + h / 2 + (abKy(p) - cam.y) * s]; };
export const abUnscreen = (x: number, y: number, cam: AbCam, w: number, h: number, top: number): [number, number] => { const s = abBase(w, h) * cam.z; return abLonLat((x - w / 2) / s + cam.x, (y - top - h / 2) / s + cam.y); };

// ---- the own trip ------------------------------------------------------------------------------------

export interface AbWay { trip: AbTrip; day: AbDay }
/** The ways on the night map, the chosen one coloured by the road when you get there. Returns places of the ways for tapping. */
export function drawWays(cv: HTMLCanvasElement, net: AbNet, ways: readonly AbWay[], sel: number, items: readonly AbItem[]): Array<[number, number, number]> {
  const f = fit(cv), hit: Array<[number, number, number]> = [];
  if (!f) return hit;
  const [g, w, h] = f, pts = ways.flatMap(({ trip: t }) => t.S.slice(0, Math.ceil(t.len) + 1).map((x) => x.p)), all = pts.length ? pts : [[6, 47.4], [15, 55]], xs = all.map(abKx), ys = all.map(abKy);
  const a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), s = Math.min((w - 90) / (b - a + 6), (h - 96) / (d - c + 6), 5);
  const X = (p: readonly number[]) => w / 2 + (abKx(p) - (a + b) / 2) * s, Y = (p: readonly number[]) => h / 2 + (abKy(p) - (c + d) / 2) * s;
  country(g, net, w, h, X, Y);
  g.strokeStyle = '#3B475C'; g.lineWidth = clamp(s * 2, 1.6, 4);
  for (const q of net.c) { g.beginPath(); q.line.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.stroke(); }
  const { force, take } = room();
  const path = (t: AbTrip, r0: number, r1: number) => { g.beginPath(); for (let r = Math.floor(r0), n = r; r <= Math.min(Math.ceil(r1), Math.ceil(t.len)); r++) { const q = t.S[r]; if (q) { if (r === n) g.moveTo(X(q.p), Y(q.p)); else g.lineTo(X(q.p), Y(q.p)); } } g.stroke(); };
  for (const i of ways.map((_, n) => n).sort((x, y) => Number(x === sel) - Number(y === sel))) {
    const { trip: t, day } = ways[i], on = i === sel;
    g.strokeStyle = on ? '#0B111B' : '#131A26'; g.lineWidth = on ? 14 : 9; path(t, 0, t.len);
    g.globalAlpha = on ? 1 : 0.65; g.lineWidth = on ? 8 : 4;
    for (const x of day.w) { g.strokeStyle = !on ? '#94A1B8' : x.s === 'dry' ? '#D8CFB9' : AB_DARK[x.s]; path(t, x.r, x.r + 2); }
    g.globalAlpha = 1;
    for (let r = 0; r < t.len; r += 4) { const p = t.S[r].p; hit.push([X(p), Y(p), i]); if (on) force(X(p), Y(p), 7, 7); }
  }
  const way = ways[sel];
  if (!way) return hit;
  const t = way.trip, tag = (p: readonly number[], n: string) => {
    g.font = `600 16px ${AB_FONT}`;
    const m = Math.min(w / 2 - 8, g.measureText(n).width / 2 + 10), x = clamp(X(p), m + 6, w - m - 6), y = Y(p) + (Y(p) > h - 60 ? -40 : 14);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(p), Y(p), 8, 0, 7); g.fill(); g.fillStyle = '#1D50A0'; g.beginPath(); g.arc(X(p), Y(p), 4.5, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - m, y, 2 * m, 27, 8); g.fill(); g.fillStyle = '#2C2A26'; g.fillText(n, x, y + 19, 2 * m - 12);
    signs.push([x, y + 13, m]); force(x, y + 13, m, 14);
  }, signs: number[][] = [];
  tag(t.S[0].p, t.A.n.replace(' am Main', '')); tag(t.S[Math.floor(t.len)].p, t.B.n.replace(' am Main', ''));
  for (const x of items) {
    const q = t.S[Math.round(x.r)]?.p;
    if (!q || signs.some((o) => Math.abs(o[0] - X(q)) < o[2] + 15 && Math.abs(o[1] - Y(q)) < 28)) continue;
    signs.push([X(q), Y(q), 15]); force(X(q), Y(q), 14, 14); glyph(g, x.icon, X(q), Y(q), 13);
  }
  // Names last and only where nothing is: they neither cover the way nor are covered by it.
  g.font = `500 14px ${AB_FONT}`;
  for (const n of s > 1.2 ? AB_CITIES.map((q) => q.n) : AB_BIG) {
    const p = abCity(n)?.p, v = n.replace(/ am Main$/, '');
    if (!p || n === t.A.n || n === t.B.n) continue;
    const m = g.measureText(v).width / 2 + 2, spot = [[0, -12], [0, 20], [m + 10, 5], [-m - 10, 5], [0, -24], [0, 32]].map(([x, y]) => [X(p) + x, Y(p) + y]).find(([x, y]) => x > m && x < w - m && y > 14 && y < h - 6 && take(x, y - 4, m, 8));
    if (spot) name(g, v, spot[0], spot[1]);
  }
  return hit;
}
