/**
 * Phase TD (`audit/tour-detail-3d.md`) — weather in front of the 3D terrain, drawn on a 2D canvas above the map: falling rain or
 * snow, lines that drift with the wind, clouds. Decoration of forecast values only: how much is drawn follows the value of the
 * current sample, and without a value nothing is drawn. The WebGL pipeline of the map stays untouched.
 */
import type { Map as MlMap } from 'maplibre-gl';

export interface FxState {
  /** mm/h at the current place, `null`/0 = nothing falls. */
  rain: number; snow: boolean;
  /** Gust or wind (km/h) and where it comes from (°); `null` = not known, no lines. */
  wind: number | null; from: number | null;
  /** % */
  cloud: number;
  showWind: boolean; showCloud: boolean;
  /** Area the lines and clouds live in: centre and half its height (km). */
  lat: number; lon: number; half: number;
}

const KM_LAT = 111.2;
const LINES = 110, NODES = 6, CLOUDS = 24, DROPS = 150;

export class StageFx {
  private lines = Array.from({ length: LINES }, () => ({ x: 0, y: 0, age: Math.random() * 6, lift: 90 + Math.random() * 260, new: true }));
  private clouds = Array.from({ length: CLOUDS }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, s: 0.6 + Math.random() * 0.8 }));
  private drops = Array.from({ length: DROPS }, () => [Math.random(), Math.random(), 0.5 + Math.random() * 0.5]);
  private puff: HTMLCanvasElement | null = null;
  private clean = true;

  constructor(private map: MlMap, private canvas: HTMLCanvasElement, private exaggeration: number) {}

  /** Something would move on the next frame. */
  active(s: FxState): boolean { return s.rain > 0 || (s.showWind && s.wind != null && s.from != null) || (s.showCloud && s.cloud > 3); }

  draw(s: FxState, dt: number) {
    const on = this.active(s);
    if (!on && this.clean) return;
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), g = c.getContext('2d');
    if (!g || !w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    this.clean = !on;
    if (!on) return;
    const place = this.placer(s, w, h);
    if (s.showCloud && s.cloud > 3) this.drawClouds(g, s, dt, place, w, h);
    if (s.showWind && s.wind != null && s.from != null) this.drawWind(g, s.wind, s.from, s, dt, place);
    if (s.rain > 0) this.drawDrops(g, s, dt, w, h);
  }

  /** Screen place of a point (km east/north of the centre) `lift` metres above the ground; `null` behind the camera or off screen. */
  private placer(s: FxState, w: number, h: number) {
    const map = this.map, z = map.getZoom(), cos = Math.cos((s.lat * Math.PI) / 180), pxKm = (512 * 2 ** z * 1000) / (40_075_016 * cos);
    const pitch = (map.getPitch() * Math.PI) / 180, brg = (map.getBearing() * Math.PI) / 180, c = map.getCenter(), cam = 1.5 * h, kLon = KM_LAT * cos;
    return (x: number, y: number, lift: number): { x: number; y: number; k: number } | null => {
      const lon = s.lon + x / kLon, lat = s.lat + y / KM_LAT;
      const e = (lon - c.lng) * kLon * pxKm, n = (lat - c.lat) * KM_LAT * pxKm;
      // distance along the view: smaller = nearer to the camera
      const depth = cam + (e * Math.sin(brg) + n * Math.cos(brg)) * Math.sin(pitch);
      if (depth < cam * 0.18) return null;
      const k = cam / depth, p = map.project([lon, lat]);
      if (p.x < -80 || p.x > w + 80 || p.y < -120 || p.y > h + 120) return null;
      return { x: p.x, y: p.y - (lift / 1000) * this.exaggeration * pxKm * k * Math.sin(pitch), k: k * pxKm };
    };
  }

  private drawWind(g: CanvasRenderingContext2D, wind: number, from: number, s: FxState, dt: number, place: ReturnType<StageFx['placer']>) {
    const to = ((from + 180) * Math.PI) / 180, dx = Math.sin(to), dy = Math.cos(to), R = s.half * 1.3, speed = s.half * (0.035 + (wind / 56) * 0.09), len = s.half * (0.009 + (wind / 56) * 0.02);
    g.lineWidth = 1.7; g.lineCap = 'round'; g.strokeStyle = '#fff';
    for (const l of this.lines) {
      l.age += dt; l.x += dx * speed * dt; l.y += dy * speed * dt;
      if (l.new || l.age > 7 || Math.abs(l.x) > R || Math.abs(l.y) > R) { l.x = (Math.random() * 2 - 1) * R; l.y = (Math.random() * 2 - 1) * R; l.age = l.new ? Math.random() * 6 : 0; l.new = false; }
      const fade = Math.max(0, Math.min(1, l.age, 7 - l.age)) * 0.6;
      if (fade < 0.03) continue;
      let a = place(l.x, l.y, l.lift);
      for (let i = 1; a && i < NODES; i++) {
        const b = place(l.x - dx * len * i, l.y - dy * len * i, l.lift);
        if (!b) break;
        g.globalAlpha = fade * (1 - (i - 1) / NODES);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
        a = b;
      }
    }
    g.globalAlpha = 1;
  }

  private drawClouds(g: CanvasRenderingContext2D, s: FxState, dt: number, place: ReturnType<StageFx['placer']>, w: number, h: number) {
    const img = (this.puff ??= puffImage()), to = s.from == null ? null : ((s.from + 180) * Math.PI) / 180;
    for (const c of this.clouds) {
      if (to != null && s.wind != null) { const v = (0.006 + s.wind / 5000) * dt; c.x += Math.sin(to) * v; c.y += Math.cos(to) * v; if (Math.abs(c.x) > 1) c.x = -Math.sign(c.x); if (Math.abs(c.y) > 1) c.y = -Math.sign(c.y); }
      const p = place(c.x * s.half * 1.25, c.y * s.half * 1.25, 700);
      if (!p) continue;
      const size = Math.min(w * 0.6, Math.max(60, s.half * 0.42 * c.s * p.k)), y = Math.max(-size * 0.2, Math.min(p.y, h));
      g.globalAlpha = (s.cloud / 100) * 0.8;
      g.drawImage(img, p.x - size / 2, y - size / 3, size, size / 1.8);
    }
    g.globalAlpha = 1;
  }

  private drawDrops(g: CanvasRenderingContext2D, s: FxState, dt: number, w: number, h: number) {
    const n = Math.round(Math.min(DROPS, (s.snow ? 80 : 45) + s.rain * 110) * Math.min(1, w / 900 + 0.35)), slant = ((s.wind ?? 0) / 87) * 0.55;
    g.strokeStyle = '#ffffffa8'; g.fillStyle = '#ffffffd9'; g.lineWidth = 1.5; g.lineCap = 'butt';
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const d = this.drops[i], v = s.snow ? 0.16 : 1.05;
      d[1] += v * d[2] * dt; d[0] += (slant * v * d[2] * dt * h) / w;
      if (d[1] > 1) { d[1] = -0.05; d[0] = Math.random() * 1.3 - 0.3; }
      const x = d[0] * w, y = d[1] * h;
      if (s.snow) { g.moveTo(x + d[2] * 2.2, y); g.arc(x, y, d[2] * 2.2, 0, 6.3); } else { g.moveTo(x, y); g.lineTo(x - slant * 13 * d[2], y - 13 * d[2]); }
    }
    if (s.snow) g.fill(); else g.stroke();
  }
}

function puffImage(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 180; c.height = 100;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * 6.28, d = Math.random(), r = 14 + Math.random() * 20, x = 90 + Math.cos(a) * d * 54, y = 52 + Math.sin(a) * d * 18, f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, '#f3f6f855'); f.addColorStop(1, '#f3f6f800');
    g.fillStyle = f; g.fillRect(0, 0, 180, 100);
  }
  return c;
}
