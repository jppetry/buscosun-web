/**
 * Airport weather — the drawings on a canvas: the start map (our own satellite picture, movable, airports as buttons above it), the
 * runways of one airport on the aerial picture with the wind blowing over them, and the radar around an airport.
 */
import { loadCountryRings } from '../countryMask';
import type { HdStack } from '../nowcast/hd/hdStack';
import { DACH_LAT0, DACH_LAT1, DACH_LON0, DACH_LON1, dachKm, dachX, dachY } from '../sources/radarDach';
import type { Ap } from './apModel';
import { rainPatch } from './apRain';
import { clamp, LV_COLOR, RAD } from './apWeather';

/** Extent of `/airport/karte.webp` in Web Mercator metres. */
const BASE = [512069.65764905844, 5653062.5386325, 2048278.6305962338, 7498924.477653491] as const, ER = 6378.137;
/** km in the Mercator plane, from the upper left corner of the picture */
export const mx = (lo: number): number => ER * lo * RAD - BASE[0] / 1e3, my = (la: number): number => BASE[3] / 1e3 - ER * Math.log(Math.tan(Math.PI / 4 + (la * RAD) / 2));
const BW = (BASE[2] - BASE[0]) / 1e3, BH = (BASE[3] - BASE[1]) / 1e3;
const calm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = "'League Spartan', sans-serif";
export const PLANE = 'M0-11C1-11 1.7-9.5 1.7-8V-3.5L11 2.5V5L1.7 2V7.5L4.2 9.5V11L0 9.8-4.2 11V9.5L-1.7 7.5V2L-11 5V2.5L-1.7-3.5V-8C-1.7-9.5-1-11 0-11z';

const pics = new Map<string, { i: HTMLImageElement; ok: boolean }>();
function pic(file: string, then: () => void): HTMLImageElement | null {
  let p = pics.get(file);
  if (!p) { const i = new Image(), n = { i, ok: false }; p = n; pics.set(file, n); i.onload = () => { n.ok = true; }; i.onerror = () => pics.delete(file); i.src = `/airport/${file}.webp`; }
  if (!p.ok) p.i.addEventListener('load', then, { once: true });
  return p.ok ? p.i : null;
}
type Rings = Path2D[];
let rings: Promise<Rings> | null = null;
/** Outlines of the three countries as paths in the plane of the map. */
function borders(): Promise<Rings> {
  return (rings ??= Promise.all((['DE', 'AT', 'CH'] as const).map((c) => loadCountryRings(c))).then((C) => C.map((R) => { const p = new Path2D(); for (const r of R) { r.forEach((q, i) => p[i ? 'lineTo' : 'moveTo'](mx(q[0]), my(q[1]))); p.closePath(); } return p; })).catch((e) => { rings = null; throw e; }));
}
function fit(c: HTMLCanvasElement): { W: number; H: number; d: number } { const b = c.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(b.width * d), h = Math.round(b.height * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return { W: b.width, H: b.height, d }; }
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Airports that keep their label when it gets tight. */
const BIG: Record<string, number> = { FRA: 8, MUC: 8, ZRH: 8, VIE: 8, BER: 5, HAM: 5, DUS: 5, CGN: 4, STR: 4, GVA: 4, INN: 4, SZG: 4, HAJ: 3, LEJ: 3, NUE: 3, GRZ: 3, BRE: 2 };
interface Mark { a: Ap; b: HTMLElement; x: number; y: number; w: number; h: number }
export interface MapView { x: number; y: number; k: number }
export class ApMap {
  private marks: Mark[] = []; private V: MapView = { x: 0, y: 0, k: 1 }; private min = 0.2; private W = 0; private H = 0; private d = 1; private raf = 0; private over = false; private land: Rings = []; private fresh = true;
  private rain: HTMLCanvasElement | null = null; private ro: ResizeObserver; private F = new Map<number, [number, number]>(); private sx = 0; private sy = 0; private off: Array<() => void> = []; private g: CanvasRenderingContext2D;
  /** the finger or mouse moved the map: a click on a button does not count */ moved = false;
  constructor(box: HTMLElement, c: HTMLCanvasElement, start: MapView | null) {
    this.g = c.getContext('2d')!; let keep = start;
    void borders().then((r) => { this.land = r; this.paint(); }, () => undefined);
    this.ro = new ResizeObserver(() => { const first = !this.W || Math.abs(this.V.k - this.min) < 1e-6, s = fit(c); if (!s.W) return; this.W = s.W; this.H = s.H; this.d = s.d; this.fresh = true; if (first) this.home(); if (keep) { this.V = { ...keep }; keep = null; } this.hold(); this.paint(); });
    this.ro.observe(box);
    const on = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window, k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(box, 'pointerdown', (e) => { const t = e.target as HTMLElement; if (t !== c && !t.closest('.ap-mk')) return; if (!this.F.size) { this.moved = false; this.sx = e.clientX; this.sy = e.clientY; } this.F.set(e.pointerId, [e.clientX, e.clientY]); });
    on(window, 'pointermove', (e) => {
      const o = this.F.get(e.pointerId); if (!o) return;
      if (Math.hypot(e.clientX - this.sx, e.clientY - this.sy) > 6) this.moved = true;
      if (!this.moved && this.F.size < 2) return;
      if (this.F.size === 1) { this.V.x += e.clientX - o[0]; this.V.y += e.clientY - o[1]; } else {
        const q = [...this.F].find((z) => z[0] !== e.pointerId)![1], b = box.getBoundingClientRect(), d0 = Math.hypot(o[0] - q[0], o[1] - q[1]), d1 = Math.hypot(e.clientX - q[0], e.clientY - q[1]);
        this.V.x += (e.clientX - o[0]) / 2; this.V.y += (e.clientY - o[1]) / 2; this.moved = true; this.zoom(d1 / Math.max(20, d0), (e.clientX + q[0]) / 2 - b.left, (e.clientY + q[1]) / 2 - b.top);
      }
      this.F.set(e.pointerId, [e.clientX, e.clientY]); this.hold(); this.paint();
    });
    for (const n of ['pointerup', 'pointercancel'] as const) on(window, n, (e) => { this.F.delete(e.pointerId); });
    on(box, 'wheel', (e) => { if ((e.target as HTMLElement).closest('.ap-auf')) return; e.preventDefault(); const b = box.getBoundingClientRect(); this.zoom(Math.exp(-clamp(e.deltaY, -240, 240) * 0.0016), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
    on(c, 'dblclick', (e) => { const b = c.getBoundingClientRect(); this.glide(2.4, e.clientX - b.left, e.clientY - b.top); });
  }
  /** Where the map stands; null as long as it was never laid out. */
  view(): MapView | null { return this.W ? { ...this.V } : null; }
  close(): void { this.over = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.off.forEach((f) => f()); }
  /** The buttons changed (other values or another mode): measure them again. */
  set(list: Array<{ a: Ap; b: HTMLElement }>, rain: HTMLCanvasElement | null): void { this.marks = list.map((m) => ({ ...m, x: mx(m.a.lo), y: my(m.a.la), w: 0, h: 0 })); this.rain = rain; this.fresh = true; this.paint(); }
  paint = (): void => { if (!this.raf && !this.over) this.raf = requestAnimationFrame(this.draw); };
  private home(): void {
    const { W, H } = this, phone = W <= 760, o = phone ? 104 : 56, u = W <= 1020 ? 100 : 24, r = phone ? 24 : W < 1000 ? 40 : 345, l = phone ? 24 : 40, x0 = mx(5.75), x1 = mx(17.35), y0 = my(55.15), y1 = my(45.75), V = this.V;
    V.k = Math.max(0.05, Math.min((W - l - r) / (x1 - x0), (H - o - u) / (y1 - y0))); this.min = V.k; V.x = l + (W - l - r - (x1 - x0) * V.k) / 2 - x0 * V.k; V.y = o + (H - o - u - (y1 - y0) * V.k) / 2 - y0 * V.k;
  }
  private hold(): void { const V = this.V, q = 60; V.k = clamp(V.k, this.min * 0.9, 160); V.x = clamp(V.x, q - mx(17.3) * V.k, this.W - q - mx(5.8) * V.k); V.y = clamp(V.y, q - my(45.7) * V.k, this.H - q - my(55.2) * V.k); }
  zoom(f: number, x = this.W / 2, y = this.H / 2): void { const V = this.V, k = V.k; V.k = clamp(k * f, this.min * 0.9, 160); V.x = x - ((x - V.x) * V.k) / k; V.y = y - ((y - V.y) * V.k) / k; this.hold(); this.paint(); }
  glide(f: number, x?: number, y?: number): void { if (calm()) return this.zoom(f, x, y); let n = 12; const s = Math.pow(f, 1 / n), t = () => { if (this.over) return; this.zoom(s, x, y); if (--n) requestAnimationFrame(t); }; t(); }
  private draw = (): void => {
    this.raf = 0; const { g, V, W, H, d } = this, k = V.k; if (!W) return;
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#1c2a33'; g.fillRect(0, 0, W, H); g.setTransform(d * k, 0, 0, d * k, d * V.x, d * V.y); g.imageSmoothingQuality = 'high';
    const B = pic('karte', this.paint); if (B) g.drawImage(B, 0, 0, BW, BH);
    for (const [km, s, from] of [[44, 'f', 300], [14, 'm', 420], [6.4, 'n', 420]] as const) for (const m of this.marks) {
      const w = km / Math.cos(m.a.la * RAD), X = (m.x - w / 2) * k + V.x, Y = (m.y - w / 2) * k + V.y; if (w * k < from || X > W || Y > H || X + w * k < 0 || Y + w * k < 0) continue;
      const i = pic(`${m.a.p.icao}-${s}`, this.paint); if (i) g.drawImage(i, m.x - w / 2, m.y - w / 2, w, w);
    }
    if (this.rain) { const X = mx(DACH_LON0), Y = my(DACH_LAT1); g.drawImage(this.rain, X, Y, mx(DACH_LON1) - X, my(DACH_LAT0) - Y); }
    const far = 1 - smooth(2.5, 7, k);
    g.fillStyle = `rgba(16,24,34,${0.07 * (1 - smooth(3, 14, k))})`; g.fillRect(-4000, -4000, BW + 8000, BH + 8000);
    if (far > 0 && this.land.length) { const out = new Path2D(); out.rect(-4000, -4000, BW + 8000, BH + 8000); this.land.forEach((p) => out.addPath(p)); g.globalAlpha = far; g.fillStyle = '#E3DAC4'; g.fill(out, 'evenodd'); g.globalAlpha = 1; }
    g.strokeStyle = `rgba(255,255,255,${0.25 + 0.35 * far})`; g.lineWidth = 1.2 / k; g.lineJoin = 'round'; this.land.forEach((p) => g.stroke(p));
    g.setTransform(d, 0, 0, d, 0, 0);
    if (k > 5) for (const m of this.marks) for (const r of m.a.v.runways) {
      const f = k / 1e3 / Math.cos(m.a.la * RAD), X = m.x * k + V.x, Y = m.y * k + V.y; g.lineCap = 'round';
      for (const [c, w] of [['#fff', k > 30 ? 11 : 6], [LV_COLOR[r.lv], k > 30 ? 7 : 3.5]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(X + r.x * f, Y - r.y * f); g.lineTo(X + (r.x + r.ux * r.len) * f, Y - (r.y + r.uy * r.len) * f); g.stroke(); }
    }
    this.place();
  };
  /** The plane sits on the airport, the value to its right, to its left when there is no room, otherwise the plane alone. */
  private place(): void {
    const { V, W, H, marks: P } = this, R = 17;
    if (this.fresh) { for (const p of P) { p.b.classList.remove('is-sm', 'is-li', 'is-nk'); p.b.style.display = ''; p.w = p.b.offsetWidth; p.h = p.b.offsetHeight; } this.fresh = false; }
    type Box = [number, number, number, number];
    const ok: Box[] = [], hit = (r: Box, o: Box) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1], K = P.map((p) => [p.x * V.k + V.x, p.y * V.k + V.y]), rank = (p: Mark) => (BIG[p.a.p.iata] ?? 0) + p.a.v.l * 1.5 + Math.min(1, p.a.flights.length / 20);
    const bad = (r: Box, p: Mark) => ok.some((o) => hit(r, o)) || P.some((q, i) => q !== p && hit((BIG[p.a.p.iata] ?? 0) > 3 ? [r[0], r[1], r[2], r[1] + 2 * R] : r, [K[i][0] - 7, K[i][1] - 7, K[i][0] + 7, K[i][1] + 7]));
    for (const p of [...P].sort((a, b) => rank(b) - rank(a))) {
      const x = p.x * V.k + V.x, y = p.y * V.k + V.y, seen = x > -40 && x < W + 40 && y > -40 && y < H + 40; p.b.style.display = seen ? '' : 'none'; if (!seen) continue;
      let art = 'is-sm';
      for (const [n, a, b] of [['', x - R, x - R + p.w], ['is-li', x + R - p.w, x + R], ...(BIG[p.a.p.iata] ? [['is-nk', x - R, x + R]] : [])] as Array<[string, number, number]>) { if (a < 2 || b > W - 2) continue; const r: Box = [a - 1, y - R, b + 1, y + p.h - R + 1]; if (!bad(r, p)) { art = n; ok.push(r); break; } }
      if (art === 'is-sm') ok.push([x - 11, y - 11, x + 11, y + 11]);
      for (const c of ['is-sm', 'is-li', 'is-nk']) p.b.classList.toggle(c, art === c);
      p.b.style.zIndex = art === 'is-sm' ? '1' : '2'; p.b.style.transform = `translate(${art === 'is-li' ? x + R - p.w : x - R}px,${y - R}px)`;
    }
  }
}

/** Runways on the aerial picture: coloured by crosswind, wind as threads, planes in the directions in use. */
export class ApSat {
  private signs: Array<[number, number, number]> = [];
  private T: Array<[number, number, number]> = []; private raf = 0; private last = 0; private over = false; private W = 0; private H = 0; private d = 1; private g: CanvasRenderingContext2D; private ro: ResizeObserver; private still = calm(); private seen = true; private io: IntersectionObserver;
  constructor(private c: HTMLCanvasElement, private a: Ap, private pick: number, onPick: (i: number) => void) {
    this.g = c.getContext('2d')!; this.ro = new ResizeObserver(() => { const s = fit(c); this.W = s.W; this.H = s.H; this.d = s.d; this.T = []; this.corner(); this.run(); }); this.ro.observe(c);
    this.io = new IntersectionObserver((e) => { this.seen = e[e.length - 1].isIntersecting; this.run(); }); this.io.observe(c); document.addEventListener('visibilitychange', this.run);
    c.onclick = (e) => {
      const r = c.getBoundingClientRect(), { X, Y } = this.frame(), px = e.clientX - r.left, py = e.clientY - r.top; let best = 34, hit: number | null = null;
      for (const b of this.a.v.runways) { const x0 = X(b.x), y0 = Y(b.y), x1 = X(b.x + b.ux * b.len), y1 = Y(b.y + b.uy * b.len), t = clamp(((px - x0) * (x1 - x0) + (py - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2), 0, 1), q = Math.hypot(px - x0 - t * (x1 - x0), py - y0 - t * (y1 - y0)); if (q < best) { best = q; hit = b.i; } }
      if (hit != null) onPick(hit);
    };
  }
  set(a: Ap, pick: number): void { this.a = a; this.pick = pick; this.corner(); this.run(); }
  close(): void { this.over = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); document.removeEventListener('visibilitychange', this.run); this.c.onclick = null; }
  private run = (): void => { if (!this.raf && !this.over && this.seen && !document.hidden) this.raf = requestAnimationFrame(this.draw); };
  private frame(): { s: number; X: (x: number) => number; Y: (y: number) => number } {
    const xs = this.a.ends.map((e) => e.x), ys = this.a.ends.map((e) => e.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), { W, H } = this, s = Math.max(0.01, Math.min((W - 120) / Math.max(300, x1 - x0), (H - 150) / Math.max(300, y1 - y0), 0.36));
    return { s, X: (x) => W / 2 + (x - (x0 + x1) / 2) * s, Y: (y) => H / 2 + 12 - (y - (y0 + y1) / 2) * s };
  }
  /** Puts the wind badge into the first corner that hides no runway and no runway number. */
  private corner(): void {
    const el = this.c.parentElement?.querySelector<HTMLElement>('.ap-glass'); if (!el || !this.W) return;
    const { X, Y } = this.frame(), { W, H } = this, w = el.offsetWidth + 34, h = el.offsetHeight + 28, P = this.a.v.runways.flatMap((r) => Array.from({ length: 21 }, (_, i): [number, number] => { const q = r.len * (-0.06 + (1.12 * i) / 20); return [X(r.x + r.ux * q), Y(r.y + r.uy * q)]; }));
    const hidden = (right: boolean, low: boolean) => P.filter(([x, y]) => (right ? x > W - w : x < w) && (low ? y > H - h : y < h)).length;
    const [best] = ([[false, false], [true, false], [false, true], [true, true]] as const).map(([r, l]) => ({ r, l, n: hidden(r, l) })).sort((p, q) => p.n - q.n);
    el.classList.toggle('is-r', best.r); el.classList.toggle('is-b', best.l);
  }
  private sign(t: string, x: number, y: number, on: boolean): void {
    const g = this.g; g.font = `700 17px ${FONT}`; const w = g.measureText(t).width + 16; x = clamp(x, w / 2 + 5, this.W - w / 2 - 5); y = clamp(y, 17, this.H - 17);
    // Two numbers never cover each other: the later one moves up or down.
    for (const q of this.signs) if (Math.abs(q[0] - x) < (q[2] + w) / 2 && Math.abs(q[1] - y) < 29) y = q[1] + (y < q[1] ? -29 : 29);
    this.signs.push([x, y, w]);
    g.fillStyle = on ? '#2C2A26' : '#FAF6EA'; g.beginPath(); g.roundRect(x - w / 2, y - 14, w, 28, 7); g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = on ? '#fff' : '#2C2A26'; g.fillText(t, x, y + 1.2);
  }
  private draw = (ms: number): void => {
    this.raf = 0; const { g, W, H, a, still } = this; if (!W || this.over) return;
    const dt = Math.min(0.05, (ms - this.last) / 1e3 || 0), { s, X, Y } = this.frame(), m = a.now, R = a.v.runways; this.last = ms;
    g.setTransform(this.d, 0, 0, this.d, 0, 0); g.fillStyle = '#39423a'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
    this.signs = []; const wide = Math.max(Math.abs(X(0) - W / 2) + W / 2, Math.abs(Y(0) - H / 2) + H / 2) > 7000 * s;   // the middle picture does not reach the edge
    for (const [km, k] of [...(wide ? [[44, 'f']] as const : []), [14, 'm'], [6.4, 'n']] as const) { const i = pic(`${a.p.icao}-${k}`, this.run); if (i) g.drawImage(i, X(-km * 500), Y(km * 500), km * 1e3 * s, km * 1e3 * s); }
    g.fillStyle = 'rgba(14,20,28,.34)'; g.fillRect(0, 0, W, H);
    if (m.ff && m.dd != null) {
      const to = (m.dd + 180) * RAD, dx = Math.sin(to), dy = -Math.cos(to), v = 22 + m.ff * 5, l = 12 + m.ff * 1.1; g.lineCap = 'round'; g.lineWidth = 1.8;
      while (this.T.length < Math.round((W * H) / 5200)) this.T.push([Math.random() * W, Math.random() * H, Math.random()]);
      for (const p of this.T) {
        if (!still) { p[0] += dx * v * dt * (0.6 + p[2] * 0.8); p[1] += dy * v * dt * (0.6 + p[2] * 0.8); }
        p[0] = (p[0] + W) % W; p[1] = (p[1] + H) % H; const q = g.createLinearGradient(p[0] - dx * l, p[1] - dy * l, p[0], p[1]); q.addColorStop(0, '#ffffff00'); q.addColorStop(1, `rgba(255,255,255,${0.35 + p[2] * 0.4})`); g.strokeStyle = q; g.beginPath(); g.moveTo(p[0] - dx * l, p[1] - dy * l); g.lineTo(p[0], p[1]); g.stroke();
      }
    }
    const line = (x0: number, y0: number, x1: number, y1: number) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }, f = 4160 * s;
    for (const b of R) {
      const x0 = X(b.x), y0 = Y(b.y), x1 = X(b.x + b.ux * b.len), y1 = Y(b.y + b.uy * b.len), w = clamp(60 * s, 10, 16);
      g.strokeStyle = '#ffffffc0'; g.lineWidth = 2; g.setLineDash([3, 8]); if (b.land) line(x0 - b.ux * f, y0 + b.uy * f, x0, y0); if (b.start) line(x1, y1, x1 + b.ux * f, y1 - b.uy * f); g.setLineDash([]); g.lineCap = 'butt';
      for (const [c, q] of [...(b.i === this.pick ? [['#2C2A26', w + 13]] : []), ['#fff', w + (b.i === this.pick ? 8 : 5)], [LV_COLOR[b.lv], w]] as Array<[string, number]>) { g.strokeStyle = c; g.lineWidth = q; line(x0, y0, x1, y1); }
      g.setLineDash([9, 8]); g.strokeStyle = '#ffffffd0'; g.lineWidth = 1.8; line(x0, y0, x1, y1); g.setLineDash([]);
    }
    const t = still ? 0.55 : (ms / 5200) % 1, plane = new Path2D(PLANE);
    for (const b of R) for (const [on, land, q] of [[b.land, true, (t + b.i * 0.37) % 1], [b.start, false, (t + 0.5 + b.i * 0.37) % 1]] as Array<[number, boolean, number]>) {
      if (!on) continue; const A = land ? -1500 + q * (1500 + b.len * 0.7) : b.len * 0.15 + q * (b.len * 0.85 + 1500);
      g.save(); g.translate(X(b.x + b.ux * A), Y(b.y + b.uy * A)); g.rotate(Math.atan2(b.ux, b.uy)); g.scale(1.25, 1.25); g.globalAlpha = clamp(Math.min(q * 6, (1 - q) * 6), 0, 1); g.fillStyle = '#fff'; g.strokeStyle = '#2C2A26'; g.lineWidth = 1.6; g.stroke(plane); g.fill(plane); g.restore();
    }
    for (const b of R) { const o = 24 / s; this.sign(b.o, X(b.x + b.ux * (b.len + o)), Y(b.y + b.uy * (b.len + o)), false); this.sign(b.n, X(b.x - b.ux * o), Y(b.y - b.uy * o), b.land + b.start > 0); }
    if (!still) this.run();
  };
}

/** Radar within 70 km of an airport at time `t`. */
export function drawRadar(c: HTMLCanvasElement, patch: HTMLCanvasElement, a: Ap, s: HdStack | null, t: number, again: () => void): void {
  const { W, H, d } = fit(c), g = c.getContext('2d'); if (!g || !W) return;
  const f = 1 / Math.cos(a.la * RAD), k = Math.min(W, H) / 2 / (72 * f), cx = mx(a.lo), cy = my(a.la), X = (x: number) => W / 2 + (x - cx) * k, Y = (y: number) => H / 2 + (y - cy) * k;
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#1c2a33'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  const B = pic('karte', again), F = pic(`${a.p.icao}-f`, again), q = 44 * f; if (B) g.drawImage(B, X(0), Y(0), BW * k, BH * k); if (F) g.drawImage(F, X(cx - q / 2), Y(cy - q / 2), q * k, q * k);
  g.fillStyle = 'rgba(14,20,28,.42)'; g.fillRect(0, 0, W, H);
  if (s) { const x = dachX(a.lo), y = dachY(a.la), r = Math.ceil((((Math.max(W, H) / 2) / k) / f) / dachKm(y)) + 2, cell = (mx(DACH_LON1) - mx(DACH_LON0)) / 900 * k; rainPatch(s, x, y, r, t, patch); g.drawImage(patch, W / 2 - r * cell, H / 2 - r * cell, 2 * r * cell, 2 * r * cell); }
  void borders().then((L) => { g.save(); g.setTransform(d * k, 0, 0, d * k, d * (W / 2 - cx * k), d * (H / 2 - cy * k)); g.strokeStyle = '#ffffff90'; g.lineWidth = 1.3 / k; L.forEach((p) => g.stroke(p)); g.restore(); top(); }, top);
  function top(): void {
    if (!g) return; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `600 14px ${FONT}`;
    for (const km of [25, 50]) { const R = km * f * k; g.setLineDash([4, 6]); g.strokeStyle = '#ffffffb0'; g.lineWidth = 1.4; g.beginPath(); g.arc(W / 2, H / 2, R, 0, 7); g.stroke(); g.setLineDash([]); g.lineWidth = 3.5; g.strokeStyle = '#0c121cc0'; g.strokeText(`${km} km`, W / 2, H / 2 - R - 5); g.fillStyle = '#fff'; g.fillText(`${km} km`, W / 2, H / 2 - R - 5); }
    g.font = `700 16px ${FONT}`; const w = g.measureText(a.p.iata).width + 22; g.fillStyle = '#FAF6EA'; g.strokeStyle = '#2C2A26'; g.lineWidth = 2.5; g.beginPath(); g.arc(W / 2, H / 2, 6, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.roundRect(W / 2 - w / 2, H / 2 + 12, w, 25, 7); g.fill(); g.fillStyle = '#2C2A26'; g.fillText(a.p.iata, W / 2, H / 2 + 30);
  }
}
