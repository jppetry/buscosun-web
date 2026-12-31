/**
 * The sky over the place (audit/dashboard.md §14), drawn on a 2D canvas: the real skyline towards the south, sun and moon where
 * they stand, clouds in three heights by their cover, rain or snow by amount and wind. The place itself comes from `skyTown.ts`
 * (audit/dashboard.md §15); where it cannot be loaded, a village is drawn. Cloud shapes are drawn freely. Rests while out of sight, in a hidden tab, and with reduced motion (then one still picture per change).
 */
import { moonAt, sunAt } from './skyAstro';
import { AZ0, AZ_STEP, FLAT_DEG, skylineTop, type Skyline } from './skyline';
import type { Town } from './skyTown';
import { drawTown, type TownPicture } from './skyTownDraw';

type Rgb = [number, number, number];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const mix = (a: Rgb, b: Rgb, f: number): Rgb => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
const css = (c: Rgb, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const RAD = Math.PI / 180;

/** Sky by sun altitude: altitude, top, horizon. */
const SKY: ReadonlyArray<readonly [number, Rgb, Rgb]> = [
  [-14, [11, 20, 40], [29, 44, 76]], [-6, [27, 44, 82], [109, 90, 120]], [-1, [56, 89, 140], [229, 154, 104]],
  [4, [79, 134, 191], [242, 207, 156]], [14, [60, 130, 203], [185, 216, 238]], [60, [42, 116, 198], [169, 210, 240]],
];
function skyOf(alt: number): [Rgb, Rgb] {
  let i = 0;
  while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
  const f = clamp((alt - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]));
  return [mix(SKY[i][1], SKY[i + 1][1], f), mix(SKY[i][2], SKY[i + 1][2], f)];
}

export interface SceneState {
  ms: number; noon: number; lat: number; lon: number;
  temp: number; rain: number; snow: number; low: number; mid: number; high: number; /** How clearly the sun is to be seen, 0…1. */ sunny: number; wind: number; dir: number | null; snowline: number | null;
  /** Snow fell within the last hours and stays — the meadow is white. */
  white: boolean;
  /** Azimuth of the sunrise: north of east the picture gets wider. */
  upAz: number;
}

const NW = 384, NH = 128;
/** Tileable cloud noise and its sorted values (for a cover share). */
function noise(seed: number, px: number, py: number): { v: Float32Array; q: Float32Array } {
  const v = new Float32Array(NW * NH);
  let amp = 1;
  for (let k = 0; k < 5; k++, amp *= 0.52) {
    const nx = px << k, ny = py << k, g = Float32Array.from({ length: nx * ny }, (_, i) => rnd(seed + i * 1.37 + k * 911));
    for (let y = 0; y < NH; y++) {
      const fy = (y / NH) * ny, j = fy | 0, b = fy - j, w = b * b * (3 - 2 * b), r0 = j * nx, r1 = ((j + 1) % ny) * nx;
      for (let x = 0; x < NW; x++) {
        const fx = (x / NW) * nx, i = fx | 0, a = fx - i, u = a * a * (3 - 2 * a), i1 = (i + 1) % nx;
        v[y * NW + x] += amp * lerp(lerp(g[r0 + i], g[r0 + i1], u), lerp(g[r1 + i], g[r1 + i1], u), w);
      }
    }
  }
  return { v, q: Float32Array.from(v).sort() };
}

export class SkyScene {
  private g: CanvasRenderingContext2D;
  private w = 0; private h = 0; private clock = 0; private last = 0; private raf = 0;
  private dirty = true; private seen = true; private s: SceneState | null = null;
  private line: Skyline | null = null; private rise = 0;
  private noise = [noise(7, 3, 2), noise(31, 6, 4), noise(77, 4, 2)];
  private clouds: Array<{ key: string; c: HTMLCanvasElement } | null> = [null, null, null];
  private town: Town | null = null; private pics = new Map<boolean, TownPicture>(); private job: { white: boolean; ac: AbortController } | null = null; private village = false; private show = 0;
  private ro: ResizeObserver; private io: IntersectionObserver; private calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private cv: HTMLCanvasElement;

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    this.g = cv.getContext('2d')!;
    this.ro = new ResizeObserver(() => this.size());
    this.ro.observe(cv);
    this.io = new IntersectionObserver((e) => { this.seen = e[e.length - 1].isIntersecting; this.wake(); });
    this.io.observe(cv);
    document.addEventListener('visibilitychange', this.wake);
    this.size();
  }
  destroy() { this.job?.ac.abort(); this.job = null; this.town = null; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); document.removeEventListener('visibilitychange', this.wake); }
  set(s: SceneState) { this.s = s; this.dirty = true; this.wake(); }
  setSkyline(l: Skyline | null, atOnce = false) { this.line = l; this.rise = l && !atOnce && !this.calm.matches ? 0 : 1; this.dirty = true; this.wake(); }

  /** The real place; `'village'` = it cannot be loaded, draw one; null = not known yet, only the meadow. */
  setTown(t: Town | 'village' | null) { this.town = t && t !== 'village' ? t : null; this.village = t === 'village'; this.fresh(); this.show = 0; }
  private fresh() { this.job?.ac.abort(); this.job = null; this.pics.clear(); this.dirty = true; this.wake(); }
  /** The still picture for green or white ground; drawn on first need, until then the other one stays. */
  private picture(white: boolean): TownPicture | null {
    const t = this.town, had = this.pics.get(white);
    if (t && !had && this.job?.white !== white) {
      this.job?.ac.abort();
      const ac = new AbortController(); this.job = { white, ac };
      drawTown(t, this.w, this.h, Math.min(2, window.devicePixelRatio || 1), white, this.bare(), ac.signal).then((p) => { if (ac.signal.aborted) return; this.pics.set(white, p); this.job = null; this.dirty = true; this.wake(); }).catch(() => { /* aborted by a newer size or place */ });
    }
    return had ?? this.pics.get(!white) ?? null;
  }

  /** November to March the leaves are off. */
  private bare() { const m = new Date(this.s?.noon ?? 0).getUTCMonth(); return m < 3 || m > 9; }
  private wake = () => { if (!this.raf && this.s && this.seen && !document.hidden) this.raf = requestAnimationFrame(this.tick); };
  private tick = (t: number) => {
    this.raf = 0;
    if (!this.s || !this.seen || document.hidden) return;
    const still = this.calm.matches;
    if (t - this.last > (this.dirty ? 24 : 40) && (this.dirty || !still)) {
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.clock += dt; this.rise = Math.min(1, this.rise + dt / 0.9); if (this.pics.size) this.show = still ? 1 : Math.min(1, this.show + dt / 0.8); this.last = t; this.dirty = false;
      this.draw(this.s);
    }
    if (!still || this.dirty) this.raf = requestAnimationFrame(this.tick);
  };
  private size() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    if (!r.width) return;
    if (r.width !== this.w || r.height !== this.h) this.fresh();
    this.w = r.width; this.h = r.height; this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d);
    this.g.setTransform(d, 0, 0, d, 0, 0); this.dirty = true; this.wake();
  }

  /** One height scale for mountains, sun and moon: the ridge hides the sun exactly when it does so outside. */
  private y(a: number) { const h = this.h; return h * 0.84 - (a >= 0 ? h * 0.72 * (1 - Math.exp(-a / 26)) : a * h * 0.012); }
  private cloud(k: number, cov: number, lit: Rgb, dark: Rgb): HTMLCanvasElement {
    const c = Math.round(cov / 8), key = [c, ...lit.map((v) => v >> 4), ...dark.map((v) => v >> 4)].join(), had = this.clouds[k];
    if (had?.key === key) return had.c;
    const { v, q } = this.noise[k], th = q[Math.min(q.length - 1, Math.max(0, Math.floor((1 - c * 0.08) * q.length)))], cv = had?.c ?? document.createElement('canvas');
    cv.width = NW; cv.height = NH;
    const x = cv.getContext('2d')!, im = x.createImageData(NW, NH), soft = k ? 0.16 : 0.34, extra = c > 11 ? 0.25 : 0, top = 255 * (k ? 0.94 : 0.78);
    for (let i = 0; i < v.length; i++) {
      const y = ((i / NW) | 0) / NH, a = clamp((v[i] - th + extra) / soft) * Math.min(1, y * 5, (1 - y) * 4);
      if (!a) continue;
      const l = clamp(0.55 + (v[i] - v[Math.max(0, i - NW * 5)]) * 3.2);
      im.data[i * 4] = lerp(dark[0], lit[0], l); im.data[i * 4 + 1] = lerp(dark[1], lit[1], l); im.data[i * 4 + 2] = lerp(dark[2], lit[2], l); im.data[i * 4 + 3] = top * a;
    }
    x.putImageData(im, 0, 0);
    this.clouds[k] = { key, c: cv };
    return cv;
  }

  private draw(s: SceneState) {
    const { g, w, h } = this, sun = sunAt(s.ms, s.lat, s.lon), day = clamp((sun.alt + 7) / 14), wet = clamp(s.rain / 3);
    const wide = clamp(90 - s.upAz, 0, 45), X = (az: number) => ((az - 90 + wide) / (180 + 2 * wide)) * w;
    const cov = clamp((s.low * 0.95 + s.mid * 0.8 + s.high * 0.25) / 100), grey = clamp(cov * 1.05 - 0.12) * 0.92;
    let [top, bot] = skyOf(sun.alt);
    top = mix(top, mix(mix([17, 23, 36], [98, 115, 132], day), [60, 72, 88], wet * 0.35 * day), grey);
    bot = mix(bot, mix([38, 46, 62], [172, 184, 190], day), grey);
    let q = g.createLinearGradient(0, 0, 0, h * 0.84);
    q.addColorStop(0, css(top)); q.addColorStop(1, css(bot));
    g.fillStyle = q; g.fillRect(0, 0, w, h);
    const night = 1 - clamp((sun.alt + 9) / 8);
    if (night > 0) for (let i = 0; i < 110; i++) { const c = rnd(i * 3 + 2), r = 0.6 + c * 0.9; g.fillStyle = `rgba(255,250,235,${night * (1 - grey) * (0.35 + c * 0.65)})`; g.fillRect(rnd(i * 3) * w, rnd(i * 3 + 1) * h * 0.58, r, r); }
    if (sun.alt > -3 && s.sunny > 0) { // its path and disc only where the forecast lets the sun through
      g.fillStyle = `rgba(255,244,214,${0.5 * s.sunny})`;
      for (let m = -16; m <= 16; m++) { const p = sunAt(s.noon + m * 1_800_000, s.lat, s.lon); if (p.alt > 0) { g.beginPath(); g.arc(X(p.az), this.y(p.alt), 1.5, 0, 7); g.fill(); } }
    }
    if (night > 0.2 && s.sunny > 0) this.moon(s, X, night * s.sunny);
    if (sun.alt > -4 && s.sunny > 0) {
      const x = X(sun.az), y = this.y(sun.alt), a = s.sunny, c = sun.alt < 6 ? '255,190,120' : '255,240,205';
      q = g.createRadialGradient(x, y, 2, x, y, h * 0.55);
      q.addColorStop(0, `rgba(${c},${0.95 * a})`); q.addColorStop(0.12, `rgba(${c},${0.42 * a})`); q.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = q; g.fillRect(0, 0, w, h);
      g.globalAlpha = a; g.fillStyle = sun.alt < 6 ? '#ffdca6' : '#fffbea'; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.globalAlpha = 1;
    }
    const warm = clamp(1 - Math.abs(sun.alt - 1) / 8) * (1 - grey * 0.6), lit = mix(mix([62, 72, 94], [250, 250, 248], day), [255, 196, 150], warm * 0.7), dark = mix([26, 33, 48], [128, 142, 156], day);
    const drift = (s.dir == null ? 1 : -Math.sin(s.dir * RAD) || 0.2) * (2 + s.wind * 1.6);
    const layers: Array<[number, number, number, number, number]> = [[s.high, -0.02, 0.42, 1.6, 0.35], [s.mid, 0.08, 0.42, 1.3, 0.6], [s.low, 0.3, 0.46, 1.1, 1]]; // cover, top, height, width, speed
    layers.forEach(([c, y0, hh, sx, v], k) => {
      if (c < 5) return;
      const im = this.cloud(k, c, mix(lit, [196, 204, 210], grey * day * 0.55), k === 2 ? mix(dark, [88, 100, 114], wet * day * 0.6) : mix(dark, lit, 0.4));
      const W = Math.round(Math.max(w, 560) * sx), o = Math.round((((this.clock * drift * v + k * 170) % W) + W) % W);
      g.globalAlpha = k === 2 ? 0.95 : 0.85;
      for (let x = o - W; x < w; x += W) g.drawImage(im, x, h * y0, W, h * hh);
      g.globalAlpha = 1;
    });
    const flat = skylineTop(this.line) < FLAT_DEG;
    if (this.line) this.land(this.line, s, X, bot, day, wet, grey, flat, Math.sign(sun.az - 180) || 1);
    this.place(s, day, grey, flat);
    if (s.rain >= 0.1) this.fall(s);
    q = g.createLinearGradient(0, 0, 0, h * 0.62); // keeps the white type readable
    q.addColorStop(0, 'rgba(18,28,44,.34)'); q.addColorStop(1, 'rgba(18,28,44,0)');
    g.fillStyle = q; g.fillRect(0, 0, w, h * 0.62);
  }

  private moon(s: SceneState, X: (az: number) => number, alpha: number) {
    const { g } = this, m = moonAt(s.ms, s.lat, s.lon);
    if (m.alt < -1) return;
    const k = Math.cos(m.phase * RAD), R = 13;
    g.save(); g.globalAlpha = alpha; g.translate(X(m.az), this.y(m.alt));
    if (m.phase > 180) g.scale(-1, 1); // waning: lit from the left
    g.fillStyle = '#f4ecd2'; g.beginPath(); g.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
    g.ellipse(0, 0, Math.abs(k) * R, R, 0, Math.PI / 2, k > 0 ? -Math.PI / 2 : (3 * Math.PI) / 2, k > 0);
    g.fill(); g.restore();
  }

  /** Ridges, far to near: haze by distance, white above the snowfall line, light and shade of the slopes. */
  private land(line: Skyline, s: SceneState, X: (az: number) => number, bot: Rgb, day: number, wet: number, grey: number, flat: boolean, side: number) {
    const { g, h } = this, cols: Rgb[] = [[60, 86, 74], [70, 98, 96], [92, 120, 134], [126, 150, 172]], up = 1 - (1 - this.rise) ** 3;
    for (let k = 3; k >= 0; k--) {
      const L = line.ridges[k], n = L.a.length, fog = [0, 0.16, 0.36, 0.56][k] + wet * 0.18, li = lerp(0.2, 1, day), x = (i: number) => X(AZ0 + i * AZ_STEP);
      const base = mix(mix([0, 0, 0], cols[k], li), bot, Math.min(0.82, fog)), py = L.a.map((a) => this.y(a > 0 ? a * up : a));
      g.beginPath(); g.moveTo(x(0), h);
      for (let i = 0; i < n; i++) g.lineTo(x(i), py[i]);
      g.lineTo(x(n - 1), h); g.closePath();
      const q = g.createLinearGradient(0, Math.min(...py), 0, h * 0.9);
      q.addColorStop(0, css(mix(base, bot, 0.05))); q.addColorStop(1, css(mix(base, bot, 0.4 - 0.08 * k)));
      g.fillStyle = q; g.fill(); g.save(); g.clip();
      if (!flat) {
        const sl = s.snowline;
        if (sl != null) {
          const sn = L.h.map((z, i) => {
            if (z <= sl) return py[i];
            const D = L.d[i] * 1000, a = Math.atan((sl - line.eye - (D * D) / 14.6e6) / D) / RAD, low = Math.min(L.a[i], a);
            return Math.max(py[i], this.y(low > 0 ? low * up : low) + (rnd(i * 7 + k) - 0.5) * h * 0.018);
          });
          g.beginPath(); g.moveTo(x(0), py[0]);
          for (let i = 0; i < n; i++) g.lineTo(x(i), py[i] - 1);
          for (let i = n - 1; i >= 0; i--) g.lineTo(x(i), sn[i]);
          g.closePath(); g.fillStyle = css(mix(mix([92, 104, 130], [246, 249, 252], day), bot, fog * 0.75), 0.94); g.fill();
        }
        for (let i = 0; i < n - 2; i += 2) {
          const d = (py[i + 2] - py[i]) * side, a = clamp(Math.abs(d) / (h * 0.02)) * 0.26 * (0.45 + 0.55 * day);
          if (a < 0.01) continue;
          g.fillStyle = d < 0 ? `rgba(18,28,48,${a})` : `rgba(255,250,235,${a * 0.55 * (1 - grey * 0.6)})`;
          g.beginPath(); g.moveTo(x(i), py[i]); g.lineTo(x(i + 2), py[i + 2]); g.lineTo(x(i + 2) - side * h * 0.05, h); g.lineTo(x(i) - side * h * 0.05, h); g.closePath(); g.fill();
        }
      }
      g.restore();
    }
  }

  private place(s: SceneState, day: number, grey: number, flat: boolean) {
    const p = this.picture(s.white), { g, w, h } = this, up = this.show;
    if (!p || up < 1) this.meadow(s, day, flat);
    if (!p) return;
    const at = (c: HTMLCanvasElement, a: number) => { if (a > 0.004) { g.globalAlpha = a * up; g.drawImage(c, 0, p.top, w, h - p.top); } };
    at(p.day, 1); at(p.night, clamp(1 - day + grey * 0.14 * day)); at(p.lights, clamp((0.45 - day) * 4));
    g.globalAlpha = 1;
  }

  /** Before the real place is there: only the ground; without it: a drawn village. */
  private meadow(s: SceneState, day: number, flat: boolean) {
    const { g, w, h } = this, b = h * 0.915, li = lerp(0.24, 1, day), C = (c: Rgb) => css([c[0] * li, c[1] * li, c[2] * li]), u = h / 430;
    g.fillStyle = C(s.white ? [214, 221, 226] : [84, 104, 72]);
    g.beginPath(); g.moveTo(0, h); g.lineTo(0, b - 3); g.quadraticCurveTo(w * 0.3, b - h * 0.035, w * 0.55, b - h * 0.012); g.quadraticCurveTo(w * 0.8, b + h * 0.01, w, b - h * 0.02); g.lineTo(w, h); g.closePath(); g.fill();
    if (!this.village) return;
    for (let i = 0; i < w / 13; i++) {
      const x = rnd(i + 300) * w, H = (9 + rnd(i + 40) * 13) * u, y = b + (rnd(i + 9) - 0.35) * 10 * u;
      if (Math.abs(x - w * 0.5) < Math.max(w * 0.17, 150 * u)) continue;
      g.fillStyle = C(rnd(i) > 0.5 ? [46, 72, 58] : [58, 84, 62]); g.beginPath();
      if (flat) { g.arc(x, y - H * 0.55, H * 0.45, 0, 7); g.rect(x - u, y - H * 0.4, 2 * u, H * 0.5); } else { g.moveTo(x, y - H * 1.5); g.lineTo(x + H * 0.42, y); g.lineTo(x - H * 0.42, y); }
      g.fill();
    }
    const lamp = clamp((0.45 - day) * 4), walls: Rgb[] = [[236, 226, 206], [222, 204, 176], [240, 234, 222]], roofs: Rgb[] = [[150, 84, 62], [120, 72, 56], [104, 88, 80]];
    for (let i = 0; i < 13; i++) {
      const x = w * 0.5 + (i - 6) * 20 * u + (rnd(i) - 0.5) * 8, y = b + (i % 3) * 6 * u - 2, W = (15 + rnd(i + 3) * 7) * u, H = (9 + rnd(i + 8) * 5) * u;
      if (i === 5) {
        g.fillStyle = C([226, 216, 196]); g.fillRect(x - 4 * u, y - 32 * u, 9 * u, 32 * u);
        g.fillStyle = C([122, 66, 48]); g.beginPath(); g.moveTo(x - 6 * u, y - 31 * u); g.lineTo(x + 0.5 * u, y - 52 * u); g.lineTo(x + 7 * u, y - 31 * u); g.fill();
      }
      g.fillStyle = C(walls[i % 3]); g.fillRect(x - W / 2, y - H, W, H);
      g.fillStyle = C(s.white ? [238, 242, 246] : roofs[i % 3]); g.beginPath(); g.moveTo(x - W / 2 - 2 * u, y - H); g.lineTo(x, y - H - 8 * u); g.lineTo(x + W / 2 + 2 * u, y - H); g.fill();
      for (const o of [-0.26, 0.16]) { g.fillStyle = lamp > 0 && rnd(i * 2 + o * 9) > 0.25 ? `rgba(255,206,120,${0.35 + 0.65 * lamp})` : C([92, 100, 108]); g.fillRect(x + o * W, y - H * 0.68, 2.8 * u, 3.4 * u); }
    }
  }

  private fall(s: SceneState) {
    const { g, w, h } = this, n = Math.min(420, 60 + s.rain * 170) * clamp(w / 700, 0.6, 1), snow = clamp((s.snow - 0.3) / 0.45), W = w * 1.4;
    const lean = clamp((s.dir == null ? 0.12 : -Math.sin(s.dir * RAD) * 0.5) * (s.wind / 6 + 0.4), -0.7, 0.7);
    g.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const flake = rnd(i + 5) < snow, c = rnd(i + 77), y = ((rnd(i + 999) + this.clock * (flake ? 0.1 + c * 0.1 : 1.1 + c * 0.7)) % 1) * h * 1.05;
      const x = ((((rnd(i) + (flake ? Math.sin(this.clock * 0.8 + i) * 0.012 : 0)) * W + lean * y) % W) + W) % W - w * 0.2;
      if (flake) { g.fillStyle = `rgba(255,255,255,${0.5 + c * 0.45})`; g.beginPath(); g.arc(x, y, 1.1 + c * 1.7, 0, 7); g.fill(); }
      else { const l = 9 + c * 13; g.strokeStyle = `rgba(222,236,250,${0.22 + c * 0.33})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x - lean * l, y - l); g.stroke(); }
    }
  }
}
