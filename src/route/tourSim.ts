/**
 * Phase TN (`audit/tourenplaner-neu.md`) — the tour as a small simulation: a figure walks, runs or rides through the forecast.
 * Plain 2D canvas (no WebGL, no library), about thirty frames a second, and nothing runs while the canvas is off screen — the
 * caller decides when to draw. The picture is an illustration of the values next to it: rain, snow, wind, light and clouds come
 * from the forecast, trees and hills do not.
 */
import type { TourMode } from './tourMode';

/* ============================ colours ============================ */

type Rgb = [number, number, number];
export const mix = (a: Rgb, b: Rgb, f: number): Rgb => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
export const rgb = (c: Rgb, a = 1): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ramp = (l: Array<[number, string]>) => {
  const s = l.map(([v, c]) => [v, hex(c)] as const);
  return (x: number): Rgb => {
    if (x <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) if (x <= s[i][0]) return mix(s[i - 1][1], s[i][1], (x - s[i - 1][0]) / (s[i][0] - s[i - 1][0]));
    return s[s.length - 1][1];
  };
};
export const COLOR = {
  wind: ramp([[10, '#8FC3AE'], [30, '#3F9468'], [45, '#E2A93B'], [65, '#C8482A'], [90, '#7E1F55']]),
  rain: ramp([[0, '#D9D2BD'], [0.05, '#A9CDE8'], [0.5, '#5B9FD3'], [1.5, '#2468AE'], [4, '#13386F']]),
  temp: ramp([[-15, '#4A3C9E'], [-8, '#3E73C4'], [-2, '#7FB4DF'], [4, '#BFE0D8'], [10, '#E4E2A0'], [18, '#F0B552'], [28, '#D25A2D']]),
};

/* ============================ data ============================ */

/** Weather at one of `SIM_STEPS + 1` equal steps along the route; already filled, a gap in the forecast draws calm air. */
export interface SimStep {
  /** km/h, mm/h, %, °C */
  gust: number; rain: number; cloud: number; feel: number; temp: number;
  /** 0 night … 1 day. */
  light: number;
  /** Place of the sun between rise (0) and set (1). */
  day: number;
  snow: boolean;
  /** Direction of the wind relative to the traveller (°), 0 = head-on; `null` = not known. */
  rel: number | null;
}
export const SIM_STEPS = 64;
export interface SimTour {
  mode: TourMode;
  /** Heights (m) at equal distances along the route. */
  heights: number[];
  steps: SimStep[];
  /** Signs: share of the route and the word on it. */
  signs: Array<[number, string]>;
}

/** Seconds a whole tour takes. */
export const SIM_SECONDS: Record<TourMode, number> = { fuss: 32, lauf: 28, rad: 30, ebike: 30 };
const WORLD: Record<TourMode, number> = { fuss: 2700, lauf: 3500, rad: 5200, ebike: 5200 };

interface Scene { gust: number; rain: number; cloud: number; feel: number; temp: number; light: number; day: number; snow: number; along: number; cross: number }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rn = (i: number, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x: number, k: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return rn(i, k) * (1 - u) + rn(i + 1, k) * u; };

function cloudSprite(col: Rgb): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 260; c.height = 130;
  const g = c.getContext('2d')!;
  for (const [x, y, r] of [[72, 84, 40], [112, 62, 54], [164, 72, 48], [212, 88, 34], [36, 94, 28], [132, 82, 46]]) {
    const a = g.createRadialGradient(x, y, 0, x, y, r);
    a.addColorStop(0, rgb(col, 0.95)); a.addColorStop(0.6, rgb(col, 0.62)); a.addColorStop(1, rgb(col, 0));
    g.fillStyle = a;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  return c;
}

export class TourSim {
  private readonly g: CanvasRenderingContext2D;
  private tour: SimTour | null = null;
  private el: number[] = [];
  private snow: number[] = [];
  private signs: Array<[number, string]> = [];
  private world = 1;
  private vs = 0.5;
  private w = 0;
  private h = 0;
  private r = 1;
  private s: Scene | null = null;
  private readonly drops = Array.from({ length: 620 }, () => ({ x: Math.random(), y: Math.random(), t: Math.random(), k: 0.75 + Math.random() * 0.5 }));
  private readonly gusts = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), a: Math.random(), p: Math.random() * 6 }));
  private readonly clouds = Array.from({ length: 16 }, (_, i) => ({ x: Math.random(), y: rn(i, 3), t: (i + 0.5) / 16, s: 0.75 + rn(i, 5) * 0.7 }));
  private readonly white = cloudSprite([255, 255, 255]);
  private readonly grey = cloudSprite([104, 118, 130]);

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /** Pixels one step of the finger moves the world by, as a share of the route. */
  get pixelShare(): number { return 1 / this.world; }

  setTour(t: SimTour): void {
    this.tour = t;
    this.world = WORLD[t.mode];
    const e = t.heights, n = e.length - 1;
    this.el = e.map((_, i) => { let s = 0, c = 0; for (let k = -9; k <= 9; k++) { s += e[clamp(i + k, 0, n)]; c++; } return s / c; });
    this.vs = clamp(330 / Math.max(1, Math.max(...this.el) - Math.min(...this.el)), 0.1, 0.85);
    this.snow = t.steps.map((_, i) => { let s = 0; for (let k = -2; k <= 2; k++) s += t.steps[clamp(i + k, 0, SIM_STEPS)].snow ? 0.2 : 0; return s; });
    this.signs = [];
    for (const [f, word] of t.signs) { const x = f * this.world + (f <= 0 ? -70 : f >= 1 ? 40 : 0); if (!this.signs.some((s) => Math.abs(s[0] - x) < 260)) this.signs.push([x, word]); }
    this.s = null;
  }

  private size(): boolean {
    const c = this.canvas, r = Math.min(window.devicePixelRatio || 1, 1.6);
    this.w = c.clientWidth; this.h = c.clientHeight; this.r = r;
    if (!this.w || !this.h) return false;
    const W = Math.round(this.w * r), H = Math.round(this.h * r);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    return true;
  }

  private height(wx: number): number {
    const n = this.el.length - 1, f = clamp(wx / this.world, 0, 1) * n, i = Math.min(n - 1, Math.floor(f));
    return this.el[i] + (this.el[i + 1] - this.el[i]) * (f - i);
  }
  private snowAt(wx: number): number {
    const f = clamp(wx / this.world, 0, 1) * SIM_STEPS, i = Math.min(SIM_STEPS - 1, Math.floor(f));
    return this.snow[i] + (this.snow[i + 1] - this.snow[i]) * (f - i);
  }

  private aim(f: number): Scene {
    const t = this.tour!.steps, i = Math.min(SIM_STEPS - 1, Math.floor(f * SIM_STEPS)), a = f * SIM_STEPS - i, P = t[i], Q = t[i + 1];
    const z = (k: 'gust' | 'rain' | 'cloud' | 'feel' | 'temp' | 'light' | 'day') => P[k] + (Q[k] - P[k]) * a;
    // head-on wind pushes against the walking direction (negative = to the left); an unknown direction blows across
    const w = (x: SimStep) => { const r = ((x.rel ?? 90) * Math.PI) / 180; return [-Math.cos(r) * x.gust, Math.sin(r) * x.gust]; };
    const u = w(P), v = w(Q);
    return {
      gust: z('gust'), rain: z('rain'), cloud: z('cloud'), feel: z('feel'), temp: z('temp'), light: z('light'), day: Math.abs(Q.day - P.day) > 0.5 ? P.day : z('day'),
      snow: this.snow[i] + (this.snow[i + 1] - this.snow[i]) * a, along: u[0] + (v[0] - u[0]) * a, cross: u[1] + (v[1] - u[1]) * a,
    };
  }

  /** `dt` in seconds; 0 = one still picture (reduced motion). */
  draw(pos: number, dt: number, moving: boolean): void {
    if (!this.tour || !this.size()) return;
    const { g, w, h } = this, mode = this.tour.mode, wheel = mode === 'rad' || mode === 'ebike';
    const aim = this.aim(clamp(pos, 0, 1));
    if (!this.s || !dt) this.s = aim;
    else for (const k of Object.keys(aim) as Array<keyof Scene>) this.s[k] += (aim[k] - this.s[k]) * Math.min(1, dt * 4);
    const s = this.s, cx = pos * this.world, tx = w * (w < 600 ? 0.4 : 0.42), base = h * 0.735, e0 = this.height(cx), move = moving ? 1 : 0;
    const sx = (wx: number) => tx + wx - cx, gy = (wx: number) => base - (this.height(wx) - e0) * this.vs, now = performance.now() / 1000;
    g.setTransform(this.r, 0, 0, this.r, 0, 0);

    // sky, stars, sun
    const cl = smooth(35, 100, s.cloud), wet = clamp(s.rain * 0.5, 0, 0.4), dusk = s.light * (1 - s.light) * 4 * (1 - cl * 0.6);
    const sky = (a: string, b: string, n: string, f: number) => mix(mix(hex(n), mix(mix(hex(a), hex(b), cl), hex('#64747F'), wet), s.light), hex('#F0A266'), dusk * f);
    const top = sky('#3F8FCB', '#8A9BA6', '#0E1A30', 0.1), bot = sky('#DCEFF6', '#D3DADB', '#3A4C66', 0.7);
    const G = g.createLinearGradient(0, 0, 0, h * 0.75);
    G.addColorStop(0, rgb(top)); G.addColorStop(1, rgb(bot));
    g.fillStyle = G; g.fillRect(0, 0, w, h);
    if (s.light < 0.5) for (let i = 0; i < 50; i++) {
      g.fillStyle = `rgba(255,255,255,${(0.5 - s.light) * 1.6 * (1 - cl * 0.8) * rn(i, 9)})`;
      g.fillRect(rn(i, 1) * w, rn(i, 2) * h * 0.45, 1.8, 1.8);
    }
    const up = 1 - smooth(45, 98, s.cloud);
    if (s.day > -0.03 && s.day < 1.03) {
      const x = w * (0.12 + 0.76 * s.day), y = h * (0.46 - 0.3 * Math.sin(Math.PI * clamp(s.day, 0, 1))), R = g.createRadialGradient(x, y, 0, x, y, h * 0.42);
      R.addColorStop(0, `rgba(255,244,205,${0.2 + 0.75 * up})`); R.addColorStop(0.12, `rgba(255,238,185,${0.12 + 0.42 * up})`); R.addColorStop(1, 'rgba(255,238,185,0)');
      g.fillStyle = R; g.fillRect(0, 0, w, h);
      g.fillStyle = `rgba(255,250,228,${up})`;
      g.beginPath(); g.arc(x, y, h * 0.045, 0, 7); g.fill();
    }
    for (const c of this.clouds) {
      c.x = (c.x + dt * (s.along * 0.0004 + 0.002 - move * 0.004) * c.s + 1) % 1;
      const cw = Math.max(230, w * 0.3) * c.s, x = c.x * (w + cw) - cw, y = c.y * h * 0.24 - h * 0.09;
      const a = smooth(c.t * 92 - 14, c.t * 92 + 10, s.cloud) * (0.25 + 0.7 * s.light);
      if (a < 0.02) continue;
      g.globalAlpha = a; g.drawImage(this.white, x, y, cw, cw * 0.5);
      if (s.rain > 0.02) { g.globalAlpha = a * clamp(0.35 + s.rain * 0.5, 0, 0.85); g.drawImage(this.grey, x, y + 6, cw, cw * 0.5); }
    }
    g.globalAlpha = 1;

    // hills in the distance, white on top when it is freezing there
    const cold = Math.max(s.snow, smooth(3, -1, s.temp)), far = mix([58, 104, 112], [40, 52, 66], 1 - s.light);
    const hill = (par: number, y: number, amp: number, sc: number, k: number, f: number) => {
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w + 8; x += 8) { const u = (x + cx * par) / sc; g.lineTo(x, y - amp * (noise(u, k) * 0.7 + noise(u * 2.3, k + 1) * 0.3)); }
      g.lineTo(w, h); g.closePath();
      const c = mix(bot, far, f), q = g.createLinearGradient(0, y - amp, 0, y + 10);
      q.addColorStop(0, rgb(mix(c, [250, 252, 255], cold * 0.8 * (0.3 + 0.7 * s.light)))); q.addColorStop(0.62, rgb(mix(c, [250, 252, 255], cold * 0.25))); q.addColorStop(1, rgb(c));
      g.fillStyle = q; g.fill();
    };
    const lift = (e0 - this.el[0]) * this.vs * 0.16;
    hill(0.05, h * 0.6 + lift * 0.4, h * 0.3, 210, 11, 0.3);
    hill(0.13, h * 0.66 + lift * 0.7, h * 0.22, 170, 21, 0.52);
    g.beginPath(); g.moveTo(0, h);
    for (let x = -((cx * 0.34) % 11) - 11, i = Math.floor((cx * 0.34) / 11) - 1; x < w + 22; x += 11, i++) { const y = h * 0.7 + lift - h * 0.13 * noise(i * 0.05, 31); g.lineTo(x, y); g.lineTo(x + 5.5, y - 13 - rn(i, 7) * 15); }
    g.lineTo(w, h); g.closePath();
    g.fillStyle = rgb(mix(mix(bot, [36, 84, 74], 0.72), [244, 248, 252], s.snow * 0.45)); g.fill();

    // trees beside the path bend with the wind
    const bend = clamp(s.along / 100, -0.9, 0.9) * 0.55, step = 62;
    for (let i = Math.floor((cx - tx) / step) - 2; i <= Math.ceil((cx + w - tx) / step) + 2; i++) {
      if (rn(i, 40) < 0.3) continue;
      const wx = i * step + rn(i, 41) * 40;
      if (this.signs.some((q) => Math.abs(q[0] - wx) < 95)) continue;
      const shake = Math.sin(now * (3 + s.gust / 14) + i * 1.7) * clamp(s.gust / 100, 0, 0.9) * 0.1;
      this.tree(sx(wx), gy(wx) + 5, h * (0.17 + rn(i, 42) * 0.17), bend + shake, this.snowAt(wx), (i & 1) === 1);
    }
    for (const [wx, word] of this.signs) this.sign(sx(wx), gy(wx) + 5, word, this.snowAt(wx) > 0.3);

    // ground and path
    const line = (dy: number, first: boolean) => { for (let x = -6; x <= w + 6; x += 6) { const y = gy(cx + x - tx) + dy; if (x === -6 && first) g.moveTo(x, y); else g.lineTo(x, y); } };
    g.beginPath(); g.moveTo(-6, h + 5); line(0, false); g.lineTo(w + 6, h + 5); g.closePath();
    const Q = g.createLinearGradient(0, base - 30, 0, h);
    Q.addColorStop(0, '#6C9F5E'); Q.addColorStop(0.35, '#437C53'); Q.addColorStop(1, '#235240');
    g.fillStyle = Q; g.fill();
    if (this.snowAt(cx - tx) > 0.01 || this.snowAt(cx + w - tx) > 0.01) {
      const N = g.createLinearGradient(0, 0, w, 0);
      for (let i = 0; i <= 24; i++) N.addColorStop(i / 24, `rgba(244,249,253,${this.snowAt(cx + (w * i) / 24 - tx) * 0.95})`);
      g.fillStyle = N; g.fill();
    }
    g.lineJoin = 'round';
    g.beginPath(); line(9, true);
    g.strokeStyle = rgb(mix(wheel ? [92, 98, 104] : [205, 178, 130], [226, 234, 241], s.snow * 0.75)); g.lineWidth = 17; g.stroke();
    if (wheel) {
      g.setLineDash([22, 20]); g.lineDashOffset = cx % 42;
      g.beginPath(); line(9, true); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    } else for (let i = Math.floor((cx - tx) / 34); i < (cx + w - tx) / 34; i++) {
      const wx = i * 34 + rn(i, 60) * 26;
      g.fillStyle = `rgba(120,98,66,${0.5 * (1 - this.snowAt(wx))})`;
      g.beginPath(); g.ellipse(sx(wx), gy(wx) + 5 + rn(i, 61) * 9, 3 + rn(i, 62) * 3, 1.8, 0, 0, 7); g.fill();
    }

    // the traveller
    const H = clamp(h * 0.29, 92, 158), slope = Math.atan2(gy(cx + 26) - gy(cx - 26), 52);
    g.save(); g.translate(tx, base + 9);
    g.fillStyle = 'rgba(15,30,30,.22)'; g.beginPath(); g.ellipse(0, 2, H * 0.3, H * 0.035, slope, 0, 7); g.fill();
    if (wheel) g.rotate(slope);
    const lamp = wheel ? this.rider(H, cx / (H * 0.42), s, mode === 'ebike') : this.walker(H, cx / (H * (mode === 'lauf' ? 0.86 : 0.58)), s, mode === 'lauf');
    g.restore();

    // night with a lamp, haze in the rain
    if (s.light < 0.98) {
      g.fillStyle = `rgba(9,18,40,${(1 - s.light) * 0.55})`; g.fillRect(0, 0, w, h);
      if (s.light < 0.55) {
        const x = tx + lamp[0], y = base + 9 + lamp[1], k = (0.55 - s.light) * 1.5, R = g.createRadialGradient(x, y, 0, x, y, H * 2.4);
        R.addColorStop(0, `rgba(255,240,190,${0.75 * k})`); R.addColorStop(1, 'rgba(255,240,190,0)');
        g.fillStyle = R; g.beginPath(); g.moveTo(x, y); g.lineTo(x + H * 2.4, y - H * 0.35); g.lineTo(x + H * 2.2, y + H * 1.1); g.closePath(); g.fill();
      }
    }
    if (s.rain > 0.02) { g.fillStyle = `rgba(196,208,216,${clamp(s.rain * 0.14, 0, 0.26) + s.snow * 0.08})`; g.fillRect(0, 0, w, h); }
    this.falling(s, dt, move, now);
    if (s.gust > 18) this.streaks(s, dt);
  }

  private falling(s: Scene, dt: number, move: number, now: number): void {
    if (s.rain <= 0.03) return;
    const { g, w, h } = this, n = Math.min(this.drops.length, (w * h) / 900), dx = s.along * 6.5 - move * 60;
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const p = this.drops[i], flake = p.t < s.snow;
      p.y += (dt * p.k * (flake ? 95 : 780)) / h;
      p.x += (dt * dx * (flake ? 0.42 : 0.85)) / w;
      if (p.y > 1) { p.y = 0; p.x = Math.random(); }
      p.x = ((p.x % 1) + 1) % 1;
      if (rn(i, 77) > 0.3 + s.rain * 0.65) continue;
      const x = p.x * w, y = p.y * h;
      if (flake) { g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(x + Math.sin(now * 1.5 + i) * 6, y, 1.6 + p.k * 1.9, 0, 7); g.fill(); }
      else { g.strokeStyle = s.light > 0.4 ? 'rgba(235,245,252,.8)' : 'rgba(170,200,230,.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x - dx * 0.02, y - 17); g.stroke(); }
    }
  }

  private streaks(s: Scene, dt: number): void {
    const { g, w, h } = this, dir = Math.sign(s.along) || 1, v = s.along * 6 + dir * Math.abs(s.cross) * 3, m = Math.floor(clamp(s.gust / 2.4, 6, 34));
    for (let i = 0; i < m; i++) {
      const p = this.gusts[i];
      p.x += (dt * v) / w; p.y -= (dt * s.cross * 0.35) / h; p.a += dt * 0.55;
      if (p.a > 1) { p.a = 0; p.x = Math.random(); p.y = 0.12 + Math.random() * 0.66; }
      const l = 26 + s.gust * 1.7, x = p.x * w, y = p.y * h;
      g.strokeStyle = `rgba(255,255,255,${Math.max(0, Math.sin(p.a * Math.PI)) * clamp(s.gust / 70, 0.3, 0.85)})`;
      g.lineWidth = clamp(s.gust / 24, 1.4, 3.2);
      g.beginPath();
      for (let j = 0; j <= 8; j++) { const px = x - (dir * l * j) / 8, py = y + Math.sin(j * 0.55 + p.p) * 4 + s.cross * 0.02 * j; if (j) g.lineTo(px, py); else g.moveTo(px, py); }
      g.stroke();
    }
  }

  private tree(x: number, y: number, h: number, lean: number, snow: number, alt: boolean): void {
    const { g } = this;
    g.save(); g.transform(1, 0, -lean, 1, x, y);
    g.fillStyle = '#4C3827'; g.fillRect(-h * 0.03, -h * 0.16, h * 0.06, h * 0.18);
    for (let i = 0; i < 3; i++) {
      const b = -h * (0.12 + i * 0.24), w = h * (0.27 - i * 0.065), t = b - h * 0.42;
      g.fillStyle = rgb(mix(alt ? [38, 92, 66] : [48, 108, 74], [24, 66, 52], i ? 0.1 : 0.45));
      g.beginPath(); g.moveTo(-w, b); g.lineTo(0, t); g.lineTo(w, b); g.closePath(); g.fill();
      if (snow <= 0.02) continue;
      g.fillStyle = `rgba(248,252,255,${0.95 * snow})`;
      g.beginPath(); g.moveTo(-w * 0.72, b - h * 0.115); g.lineTo(0, t); g.lineTo(w * 0.72, b - h * 0.115);
      g.quadraticCurveTo(w * 0.3, b - h * 0.2, 0, b - h * 0.12); g.quadraticCurveTo(-w * 0.35, b - h * 0.2, -w * 0.72, b - h * 0.115); g.fill();
    }
    g.restore();
  }

  private sign(x: number, y: number, word: string, snow: boolean): void {
    const { g, w, h } = this;
    if (x < -300 || x > w + 90) return;
    g.font = "600 17px 'League Spartan', sans-serif";
    const b = g.measureText(word).width + 26, H = h * 0.27;
    g.fillStyle = '#6B5138'; g.fillRect(x - 3.5, y - H, 7, H);
    g.fillStyle = '#F6CF3C'; g.strokeStyle = '#3A3320'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x - 13, y - H + 4); g.lineTo(x + b - 13, y - H + 4); g.lineTo(x + b, y - H + 19); g.lineTo(x + b - 13, y - H + 34); g.lineTo(x - 13, y - H + 34); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#2A2616'; g.textAlign = 'left'; g.fillText(word, x - 3, y - H + 25);
    if (snow) { g.fillStyle = '#fff'; g.fillRect(x - 15, y - H - 1, b, 6); }
  }

  private limb(ax: number, ay: number, bx: number, by: number, l: number, bend: 1 | -1): void {
    const dx = bx - ax, dy = by - ay, d = Math.min(Math.hypot(dx, dy), 2 * l - 0.01), a = Math.atan2(dy, dx), b = Math.acos(d / (2 * l)) * bend, { g } = this;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + Math.cos(a + b) * l, ay + Math.sin(a + b) * l); g.lineTo(ax + Math.cos(a) * d, ay + Math.sin(a) * d); g.stroke();
  }
  private pen(width: number, color: string): void { this.g.lineWidth = width; this.g.strokeStyle = color; }
  private disc(x: number, y: number, r: number, color: string, a = 0, b = 7): void { const { g } = this; g.fillStyle = color; g.beginPath(); g.arc(x, y, r, a, b); g.fill(); }

  /** A scarf that shows where the wind blows to. */
  private scarf(x: number, y: number, l: number, H: number, s: Scene): void {
    const { g } = this, k = (s.along < 0 ? -1 : 1) * clamp(Math.abs(s.along) / 50, 0.5, 1), a = Math.sin(performance.now() / (150 - Math.min(90, s.gust))) * 0.12;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * k * 0.6, y - l * 0.1, x + l * k, y + l * (0.35 - Math.abs(k) * 0.35 + a));
    this.pen(0.045 * H, '#fff'); g.stroke(); this.pen(0.028 * H, '#2C7FB8'); g.stroke();
  }

  private rider(H: number, ph: number, s: Scene, motor: boolean): [number, number] {
    const { g } = this, jacket = s.rain > 0.05 ? '#F2B705' : '#D9402B', R = 0.21 * H, bx = -0.33 * H, fx = 0.33 * H, cy = -R, a = ph * 1.4;
    g.lineCap = g.lineJoin = 'round';
    for (const x of [bx, fx]) {
      g.beginPath(); g.arc(x, cy, R, 0, 7); this.pen(0.032 * H, '#1B2429'); g.stroke();
      this.pen(0.009 * H, '#C9D2D2');
      for (let i = 0; i < 4; i++) { const t = a * 2 + (i * Math.PI) / 4; g.beginPath(); g.moveTo(x - Math.cos(t) * R, cy - Math.sin(t) * R); g.lineTo(x + Math.cos(t) * R, cy + Math.sin(t) * R); g.stroke(); }
    }
    const cx = -0.03 * H, crank = -0.2 * H, hx = -0.15 * H, hy = -0.6 * H, shx = 0.1 * H, shy = -0.87 * H;
    const leg = (o: number, c: string, w: number) => { this.pen(w * H, c); this.limb(hx, hy, cx + Math.cos(a + o) * 0.085 * H, crank + Math.sin(a + o) * 0.085 * H, 0.235 * H, -1); };
    leg(Math.PI, '#1A222A', 0.05);
    this.pen(0.034 * H, '#1F6E54');
    g.beginPath(); g.moveTo(bx, cy); g.lineTo(-0.13 * H, -0.5 * H); g.lineTo(0.22 * H, -0.5 * H); g.lineTo(cx, crank); g.lineTo(bx, cy); g.moveTo(cx, crank); g.lineTo(-0.14 * H, -0.55 * H); g.moveTo(fx, cy); g.lineTo(0.2 * H, -0.58 * H); g.stroke();
    if (motor) { this.pen(0.07 * H, '#22303A'); g.beginPath(); g.moveTo(0.04 * H, -0.27 * H); g.lineTo(0.16 * H, -0.42 * H); g.stroke(); }
    this.pen(0.04 * H, '#1B2429'); g.beginPath(); g.moveTo(-0.2 * H, -0.57 * H); g.lineTo(-0.09 * H, -0.57 * H); g.stroke();
    leg(0, '#26323B', 0.066);
    this.pen(0.15 * H, jacket); g.beginPath(); g.moveTo(hx, hy); g.lineTo(shx, shy); g.stroke();
    this.pen(0.055 * H, jacket); this.limb(shx, shy + 0.02 * H, 0.28 * H, -0.57 * H, 0.18 * H, 1);
    this.disc(0.2 * H, -0.99 * H, 0.072 * H, '#E9B48C');
    g.fillStyle = '#143C2E'; g.beginPath(); g.ellipse(0.19 * H, -1.02 * H, 0.1 * H, 0.066 * H, 0.15, Math.PI, 0); g.fill();
    if (s.feel < 4 || s.gust > 35) this.scarf(0.08 * H, -0.9 * H, 0.2 * H, H, s);
    return [0.27 * H, -0.62 * H];
  }

  private walker(H: number, ph: number, s: Scene, run: boolean): [number, number] {
    const { g } = this, wet = s.rain > 0.05, cold = s.feel < 4, jacket = wet ? '#F2B705' : run ? '#E8552D' : '#D9512C', dark = rgb(hex(jacket).map((v) => v * 0.7) as Rgb);
    g.lineCap = g.lineJoin = 'round';
    const st = (run ? 0.25 : 0.17) * H, lift = (run ? 0.16 : 0.07) * H, bob = Math.abs(Math.sin(ph * Math.PI * 2)) * (run ? 0.03 : 0.012) * H;
    const hy = -0.47 * H - bob, shx = ((run ? 0.09 : 0.05) - clamp(s.along / 60, -1, 1) * 0.06) * H, shy = -0.79 * H - bob, sw = Math.sin(ph * Math.PI * 2 + 1.2);
    const leg = (o: number, c: string) => {
      const t = (((ph + o) % 1) + 1) % 1, fx = t < 0.58 ? st * (1 - (2 * t) / 0.58) : -st + (2 * st * (t - 0.58)) / 0.42, fy = t < 0.58 ? 0 : -Math.sin(((t - 0.58) / 0.42) * Math.PI) * lift;
      this.pen(0.078 * H, c); this.limb(0, hy, fx, fy - 0.03 * H, 0.232 * H, -1);
      this.pen(0.06 * H, '#5A3B28'); g.beginPath(); g.moveTo(fx - 0.015 * H, fy - 0.022 * H); g.lineTo(fx + 0.055 * H, fy - 0.022 * H); g.stroke();
    };
    const arm = (k: number, c: string) => {
      const ax = shx + k * (run ? 0.15 : 0.13) * H + 0.05 * H, ay = shy + (run ? 0.17 : 0.24) * H;
      this.pen(0.056 * H, c); this.limb(shx, shy + 0.03 * H, ax, ay, 0.15 * H, 1);
      if (!run) { this.pen(0.014 * H, '#6E7A80'); g.beginPath(); g.moveTo(ax + 0.01 * H, ay - 0.02 * H); g.lineTo(ax - 0.06 * H + k * 0.05 * H, -0.01 * H); g.stroke(); }
    };
    arm(-sw, dark); leg(0.5, '#1A242C');
    if (!run) { // backpack
      const x = shx - 0.235 * H, y = shy - 0.02 * H;
      g.fillStyle = '#2E6F8E'; g.beginPath(); if (g.roundRect) g.roundRect(x, y, 0.19 * H, 0.3 * H, 0.06 * H); else g.rect(x, y, 0.19 * H, 0.3 * H); g.fill();
      g.fillStyle = '#C9A24B'; g.fillRect(x, y + 0.1 * H, 0.19 * H, 0.025 * H);
    }
    leg(0, '#26323B');
    this.pen(0.165 * H, jacket); g.beginPath(); g.moveTo(0, hy - 0.03 * H); g.lineTo(shx, shy + 0.05 * H); g.stroke();
    arm(sw, jacket);
    const x = shx + 0.03 * H, y = shy - 0.115 * H;
    this.disc(x, y, 0.078 * H, '#E9B48C');
    if (wet && !run) this.disc(x - 0.012 * H, y - 0.006 * H, 0.095 * H, jacket, 0.65 * Math.PI, 1.85 * Math.PI);
    else if (cold) { this.disc(x - 0.004 * H, y - 0.016 * H, 0.085 * H, '#2C7FB8', Math.PI, 0); this.disc(x - 0.01 * H, y - 0.108 * H, 0.025 * H, '#fff'); }
    else this.disc(x - 0.008 * H, y - 0.016 * H, 0.081 * H, '#4A3426', 0.95 * Math.PI, 1.9 * Math.PI);
    if ((cold || s.gust > 35) && !(wet && !run)) this.scarf(shx - 0.03 * H, shy - 0.02 * H, 0.24 * H, H, s);
    return [x + 0.07 * H, y - 0.02 * H];
  }
}
