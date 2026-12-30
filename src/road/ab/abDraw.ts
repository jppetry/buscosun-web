/** Autobahn page — symbols and the two flat pictures: the strip of the trip and the map of all motorways. */
import { AB_CELL_KM, abRoad, clamp, kmPoint, type AbMsg, type AbNet, type AbNow, type LonLat } from './abNet';
import { abCity } from './abCities';
import { abAcute, abIsLive, type AbDay, type AbTrip } from './abTrip';
import { AB_PATCH, abTime, type AbIcon } from './abSay';
import { abStateOf, type AbRoadState } from './abWeather';

export type G = CanvasRenderingContext2D;
export const AB_FONT = "'League Spartan',system-ui,sans-serif";

/** Colour and path (24 × 24) of every symbol. */
export const AB_ICON: Readonly<Record<AbIcon, readonly [string, string]>> = Object.freeze({
  zu: ['#C8261C', 'M5 12h14'], stau: ['#C8261C', 'M7 15.5v-3l1.5-3.5h7l1.5 3.5v3zM8.5 15.5v1.8M15.5 15.5v1.8M7 12.5h10'], unfall: ['#C8261C', 'M12 6v7.5M12 17v.4'], hin: ['#D9731A', 'M12 6v7.5M12 17v.4'],
  bau: ['#EDA21B', 'M6 18h12M9 18l3-12 3 12M10 13.5h4'], as: ['#EDA21B', 'M7 17 17 7M10 7h7v7'], rain: ['#2F74B5', 'M8 7 6.5 11M13 7l-1.5 4M18 7l-1.5 4M10 13l-1.5 4M15 13l-1.5 4'],
  snow: ['#5C86A8', 'M12 5v14M6 8.5l12 7M18 8.5l-12 7'], ice: ['#8B4CB4', 'M12 5v14M6 8.5l12 7M18 8.5l-12 7'], fog: ['#6E7885', 'M6 9h12M6 12.5h12M6 16h12'], wind: ['#2E7D74', 'M5 10h9a2 2 0 1 0-2-2M5 14h12a2 2 0 1 1-2 2'],
  storm: ['#5B3F9A', 'M13 5 8 13h4l-1 6 5-8h-4z'], ok: ['#2B7048', 'M6.5 12.5l3.7 3.7L17.5 8.5'], none: ['#7B7466', 'M9 9.5a3 3 0 1 1 4.2 2.7c-.8.4-1.2.900-1.2 1.8M12 17v.3'],
});
export const abIconInk = (k: AbIcon): string => (k === 'bau' || k === 'as' ? '#2C2A26' : '#fff');
const paths = new Map<AbIcon, Path2D>();
export function glyph(g: G, k: AbIcon, x: number, y: number, r: number): void {
  let p = paths.get(k);
  if (!p) paths.set(k, (p = new Path2D(AB_ICON[k][1])));
  g.save(); g.translate(x - r, y - r); g.scale(r / 12, r / 12);
  g.fillStyle = AB_ICON[k][0]; g.beginPath(); g.arc(12, 12, 12, 0, 7); g.fill();
  g.strokeStyle = abIconInk(k); g.lineWidth = 2.2; g.lineCap = g.lineJoin = 'round'; g.stroke(p);
  g.restore();
}

export const AB_COLOR: Readonly<Record<AbRoadState, string | null>> = Object.freeze({ none: null, dry: '#77716A', wet: '#3F86C8', heavy: '#1B4F8F', snow: '#E9F1F7', ice: '#8B4CB4' });

/** Sizes the canvas to its box and clears it. */
export function fit(cv: HTMLCanvasElement, max = 2): [G, number, number] | null {
  const r = Math.min(window.devicePixelRatio || 1, max), w = cv.clientWidth, h = cv.clientHeight, g = cv.getContext('2d');
  if (!g || !w || !h) return null;
  if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
  return [g, w, h];
}

/** The road in colours; a stretch without data is dashed. */
export function drawBand(g: G, x0: number, y: number, w: number, h: number, ws: AbDay['w'], len: number): void {
  for (const p of ws) {
    const x = x0 + (p.r / len) * w, ww = Math.max(1.2, (2 / len) * w + 0.6), c = AB_COLOR[p.s];
    if (c) { g.fillStyle = c; g.fillRect(x, y, ww, h); } else if (Math.round(p.r / 2) % 3) { g.fillStyle = '#B5AC99'; g.fillRect(x, y + h / 2 - 2, ww, 4); }
  }
}

const loud = (d: AbDay) => d.ev.filter((e) => e.k === 'zu' || abIsLive(e.k));
export function drawStrip(cv: HTMLCanvasElement, t: AbTrip, d: AbDay, at: number): void {
  const f = fit(cv);
  if (!f) return;
  const [g, w] = f, x0 = 12, ww = w - 24, X = (r: number) => x0 + (r / t.len) * ww, y = 50, h = 26;
  g.save(); g.beginPath(); g.roundRect(x0, y, ww, h, 8); g.clip();
  drawBand(g, x0, y, ww, h, d.w, t.len);
  for (const e of d.ev) if (e.k === 'bau' || e.k === 'tag') { g.fillStyle = '#EDA21B'; g.fillRect(X(e.r0), y + h - 6, Math.max(2, X(e.r1) - X(e.r0)), 6); }
  for (const e of loud(d)) { g.fillStyle = AB_ICON[e.k as AbIcon][0]; g.fillRect(X(e.r0), y, Math.max(6, X(e.r1) - X(e.r0)), h); }
  g.strokeStyle = '#ffffffb0'; g.lineWidth = 1.5; g.setLineDash([9, 9]); g.beginPath(); g.moveTo(x0, y + h / 2 - 1); g.lineTo(x0 + ww, y + h / 2 - 1); g.stroke(); g.restore();
  const put: number[] = [], pins: Array<[number, AbIcon]> = [...loud(d).filter((e) => abAcute(e, d.now)).map((e): [number, AbIcon] => [(e.r0 + e.r1) / 2, e.k as AbIcon]), ...d.patches.map((p): [number, AbIcon] => [(p.r0 + p.r1) / 2, AB_PATCH[p.g][0]])];
  for (const [r, k] of pins) {
    const x = clamp(X(r), x0 + 11, x0 + ww - 11);
    if (put.some((p) => Math.abs(p - x) < 24)) continue;
    put.push(x); glyph(g, k, x, y - 19, 11); g.fillStyle = AB_ICON[k][0]; g.fillRect(x - 1, y - 9, 2, 9);
  }
  g.font = `500 14px ${AB_FONT}`; g.fillStyle = '#5C5447';
  const half = ww / 2 - 8;
  for (const [r, n, a] of [[0, t.A.n, 'left'], [t.len, t.B.n, 'right']] as const) { const x = a === 'left' ? x0 : x0 + ww; g.textAlign = a; g.fillText(n, x, y + h + 17, half); g.fillText(abTime(d.at(r)), x, y + h + 33); }
  const wide = (n: string) => Math.min(half, g.measureText(n).width);
  let last = wide(t.A.n) + x0 + 16;
  const stop = x0 + ww - wide(t.B.n) - 16;
  g.textAlign = 'center';
  for (const [r, n] of t.towns) { const x = X(r), m = g.measureText(n).width / 2; if (x - m < last || x + m > stop) continue; g.fillText(n, x, y + h + 17); g.fillText(abTime(d.at(r)), x, y + h + 33); last = x + m + 14; }
  const x = X(at);
  g.fillStyle = '#2C2A26'; g.beginPath(); g.roundRect(x - 9, y - 6, 18, h + 12, 6); g.fill();
  g.fillStyle = '#fff'; g.fillRect(x - 5, y + 2, 10, 6); g.fillStyle = '#F05A3C'; g.fillRect(x - 6, y + h - 3, 4, 4); g.fillRect(x + 2, y + h - 3, 4, 4);
}

/** A place on the map that can be tapped: x, y, corridor index. */
export type AbHit = [number, number, number];
const BOX = [5.7, 47.15, 15.2, 55.1] as const;
const ORDER = ['hin', 'unfall', 'zu', 'stau'];
export function drawMap(cv: HTMLCanvasElement, net: AbNet, now: AbNow | null, msg: readonly AbMsg[], border: ReadonlyArray<readonly LonLat[]>, nowMs: number): AbHit[] {
  const f = fit(cv), hit: AbHit[] = [];
  if (!f) return hit;
  const [g, w, h] = f, [x0, y0, x1, y1] = BOX, sc = Math.min(w / ((x1 - x0) * 70), h / ((y1 - y0) * 111.2));
  const X = (p: readonly number[]) => w / 2 + (p[0] - (x0 + x1) / 2) * 70 * sc, Y = (p: readonly number[]) => h / 2 - (p[1] - (y0 + y1) / 2) * 111.2 * sc;
  const way = (ps: ReadonlyArray<readonly number[]>) => ps.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p))));
  g.fillStyle = '#FBF8EF'; g.beginPath(); for (const r of border) { way(r); g.closePath(); } g.fill(); g.strokeStyle = '#CFC4A8'; g.lineWidth = 1.2; g.stroke();
  const wd = Math.max(2.6, sc * 3.2);
  g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = wd + 2.5;
  for (const c of net.c) { g.beginPath(); way(c.line); g.stroke(); }
  g.lineWidth = wd;
  net.c.forEach((c, ci) => {
    const row = now?.c[c.id];
    for (let k = 0, i = 0; k < c.len; k += AB_CELL_KM, i++) {
      const s = abStateOf(row?.[i]), q = kmPoint(c, Math.min(c.len, k + AB_CELL_KM / 2));
      g.setLineDash(AB_COLOR[s] ? [] : [2, 5]); g.strokeStyle = s === 'snow' ? '#9FBFD8' : AB_COLOR[s] ?? '#A79F8E';
      g.beginPath(); way([kmPoint(c, k), q, kmPoint(c, Math.min(c.len, k + AB_CELL_KM))]); g.stroke();
      hit.push([X(q), Y(q), ci]);
    }
  });
  g.setLineDash([]);
  g.font = `500 14px ${AB_FONT}`; g.textAlign = 'center'; g.lineJoin = 'round';
  for (const n of ['Berlin', 'Hamburg', 'München', 'Köln', 'Frankfurt am Main', 'Stuttgart', 'Leipzig', 'Hannover', 'Nürnberg', 'Rostock']) {
    const p = abCity(n)?.p, t = n.replace(' am Main', '');
    if (!p) continue;
    g.lineWidth = 4; g.strokeStyle = '#FBF8EFe0'; g.strokeText(t, X(p), Y(p) - 9); g.fillStyle = '#2C2A26'; g.fillText(t, X(p), Y(p) - 9);
  }
  const at = new Map(net.c.map((c) => [c.id, c]));
  for (const m of msg.filter((x) => ORDER.includes(x.k) && abAcute(x, nowMs)).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k))) { const c = at.get(m.c); if (c) { const p = kmPoint(c, (m.a + m.b) / 2); glyph(g, m.k as AbIcon, X(p), Y(p), w < 500 ? 9 : 12); } }
  return hit;
}

export interface AbShield { road: string; tone: 'zu' | 'warn' | 'none' | ''; word: string }
/** One sign per motorway number, the troubled ones first. `closed`/`live` = were these messages read? */
export function abShields(net: AbNet, msg: readonly AbMsg[], known: { live: boolean; closed: boolean; gap: string[] }, nowMs: number): AbShield[] {
  const roadOf = new Map(net.c.map((c) => [c.id, c.road])), R = new Map<string, { zu: number; jam: number; min: number; other: number }>();
  for (const c of net.c) if (!R.has(c.road)) R.set(c.road, { zu: 0, jam: 0, min: 0, other: 0 });
  for (const m of msg) {
    const r = R.get(roadOf.get(m.c) ?? '');
    if (!r || (m.t && !m.t.some(([a, b]) => nowMs >= a && nowMs < b))) continue;
    if (m.k === 'zu') r.zu++; else if (m.k === 'stau') { r.jam++; r.min += m.m ?? 0; } else if ((m.k === 'unfall' || m.k === 'hin') && abAcute(m, nowMs)) r.other++;
  }
  const free = (road: string) => (known.gap.includes(road) || (!known.live && !known.closed) ? 'keine Daten' : known.live && known.closed ? 'frei' : known.live ? 'kein Stau' : 'offen');
  return [...R].map(([road, r]) => ({ road, o: r.zu ? 0 : r.jam ? 0 : r.other ? 1 : 2, nr: Number(road.slice(1)) || 999, word: r.jam ? (r.min ? `+${r.min} min` : 'Stau') : r.zu ? 'Teil gesperrt' : r.other ? 'Störung' : free(road) }))
    .sort((a, b) => a.o - b.o || a.nr - b.nr).map((x) => ({ road: abRoad(x.road), tone: x.o === 0 ? 'zu' as const : x.o === 1 ? 'warn' as const : x.word === 'keine Daten' ? 'none' as const : '' as const, word: x.word }));
}
