/** Vertical section — the picture on the canvas: areas of equal value, mountains behind, terrain, fixed arrows and lines. Nothing moves by itself. */
import { BLEND_M, DZ, K, N, SHEAR_KMH, air, between, ceiling, clamp, cloudOf, ground, hasDirection, mix, shear, soil, split, theta, type Section } from './field';
import { BLANK, GB, GC, TB, TC, WB, WC, classOf, isDark, stepOf, type View } from './words';

export interface Layers { arrow: boolean; zero: boolean; base: boolean; jump: boolean; theta: boolean; balloon: boolean; hs: boolean }
type G = CanvasRenderingContext2D;
type RGB = [number, number, number];
const rgb = (c: string): RGB => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const WRGB = WC.map(rgb), TRGB = TC.map(rgb), SKY = ['#86abc4', '#c3d6dd'].map(rgb), CLOUD: RGB = [250, 249, 245];
const INK = '#2c2a26', STEEL = '#2f628f';
let off: HTMLCanvasElement | null = null;

type Frame = Pick<Section, 'top' | 'bot'>;
export const yOf = (d: Frame, H: number, z: number) => H * (1 - (z - d.bot) / (d.top - d.bot));
export const zOf = (d: Frame, H: number, y: number) => d.bot + (1 - y / H) * (d.top - d.bot);

function outline(g: G, d: Section, W: number, H: number, a: number[]) { g.beginPath(); g.moveTo(0, H); a.forEach((z, i) => g.lineTo((i / (a.length - 1)) * W, yOf(d, H, z))); g.lineTo(W, H); g.closePath(); }

export function draw(cv: HTMLCanvasElement, d: Section, h: number, view: View, on: Layers) {
  const W = cv.clientWidth, H = cv.clientHeight, pr = Math.min(2, window.devicePixelRatio || 1);
  if (!W || !H) return;
  if (cv.width !== Math.round(W * pr)) cv.width = Math.round(W * pr);
  if (cv.height !== Math.round(H * pr)) cv.height = Math.round(H * pr);
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(pr, 0, 0, pr, 0, 0);
  const plain = view === 'g' || (view === 'c' && !d.R);
  if (plain) { g.fillStyle = BLANK; g.fillRect(0, 0, W, H); } else { g.fillStyle = '#3a342b'; g.fillRect(0, 0, W, H); shade(g, d, h, view, W, H); }
  g.strokeStyle = 'rgba(44,42,38,.15)'; g.lineWidth = 1;
  const step = stepOf(d);
  for (let z = Math.ceil(d.bot / step) * step; z < d.top; z += step) { if (z <= 0) continue; const y = Math.round(yOf(d, H, z)) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  d.ridge.forEach((r, i) => { outline(g, d, W, H, r); g.fillStyle = `rgba(50,46,42,${(i ? 0.1 : 0.07) * (view === 'c' ? 1.5 : 1)})`; g.fill(); });

  const nx = Math.max(60, Math.round(W / 9)), ny = Math.round(H / 7);
  const grid = (fn: (x: number, z: number) => number) => { const q = new Float32Array((nx + 1) * (ny + 1)); for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) q[j * (nx + 1) + i] = fn(i / nx, Math.max(zOf(d, ny, j), ground(d, i / nx))); return q; };
  const iso = (q: Float32Array, v: number, c: string, w: number, dash: number[] = []) => contour(g, q, nx, ny, W, H, v, c, w, dash);
  if (view === 'w') { const q = grid((x, z) => air(d, h, x, z).w); for (const v of WB.slice(1)) iso(q, v, 'rgba(44,42,38,.28)', 0.9); }
  if (view === 't' || on.zero) { const q = grid((x, z) => air(d, h, x, z).t); if (view === 't') for (const v of TB.slice(1)) if (v) iso(q, v, 'rgba(44,42,38,.3)', 0.9); iso(q, 0, view === 't' ? INK : STEEL, 2.3); }
  if (on.theta && d.Q) { const q = grid((x, z) => theta(d, h, x, z)); let lo = Infinity, hi = -Infinity; for (const v of q) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let v = Math.ceil(lo / 2) * 2; v <= hi; v += 2) iso(q, v, 'rgba(44,42,38,.62)', 1.1, [6, 4]); }
  if (on.jump && !d.est) shears(g, d, h, W, H);
  if (on.base || view === 'c') trace(g, d, W, H, (x) => { const e = 1 / (K - 1), [a, b, c] = [-1, 0, 1].map((i) => ceiling(d, h, clamp(x + i * e, 0, 1)) ?? 0), v = b > 0 && a > 0 && c > 0 ? (a + b + c) / 3 : b; return v > 0 && v < d.top && v > ground(d, x) ? v : null; }, STEEL, 2, [2, 5]);
  if (on.arrow && view === 'w' && hasDirection(d, h)) arrows(g, d, h, W, H);

  outline(g, d, W, H, d.ter);
  const s = g.createLinearGradient(0, yOf(d, H, Math.max(...d.ter)), 0, H);
  s.addColorStop(0, '#544b3d'); s.addColorStop(0.5, '#3e382e'); s.addColorStop(1, INK); g.fillStyle = s; g.fill();
  const hs = d.hs;
  if (on.hs && hs) trace(g, d, W, H, (x) => between(hs, x), '#c9a86a', 2, [7, 5]);
  if (view === 'g') ribbon(g, d, h, W, H);
  else { g.beginPath(); d.ter.forEach((z, i) => g.lineTo((i / (N - 1)) * W, yOf(d, H, z))); g.strokeStyle = 'rgba(250,246,234,.8)'; g.lineWidth = 1.3; g.stroke(); }
  if (on.balloon && d.balloon && (view === 'w' || view === 't')) balloon(g, d, W, H, view);
}

/** The colour area, calculated on a coarse canvas and drawn smoothly enlarged. */
function shade(g: G, d: Section, h: number, view: View, W: number, H: number) {
  off ??= document.createElement('canvas');
  const rw = Math.min(520, Math.round(W)), rh = Math.max(1, Math.round((H * rw) / W));
  off.width = rw; off.height = rh;
  const o = off.getContext('2d');
  if (!o) return;
  const im = o.createImageData(rw, rh), px = im.data, n = d.nz, s = soil(d, h), wind = view === 'w', fields = wind ? [d.U, d.V] : view === 't' || !d.R ? [d.T] : [d.T, d.R];
  const B = wind ? WB : TB, C = wind ? WRGB : TRGB, c1 = new Float32Array(n), c2 = new Float32Array(n), cs = [c1, c2], h0 = clamp(h | 0, 0, Math.max(0, d.H - 2)), hf = h - h0;
  const ip = (c: Float32Array, z: number) => { const lz = clamp(z / DZ, 0, n - 1.001), l = lz | 0; return mix(c[l], c[l + 1], lz - l); };
  for (let x = 0; x < rw; x++) {
    const fx = x / (rw - 1), cx = fx * (K - 1), c = Math.min(K - 2, cx | 0), f = cx - c, o0 = (h0 * K + c) * n, o1 = d.H > 1 ? o0 + K * n : o0, g0 = ground(d, fx);
    fields.forEach((q, j) => { for (let l = 0; l < n; l++) cs[j][l] = mix(mix(q[o0 + l], q[o0 + n + l], f), mix(q[o1 + l], q[o1 + n + l], f), hf); });
    const du = wind ? between(s.u, fx) - ip(c1, g0) / 10 : view === 't' ? between(s.t, fx) - ip(c1, g0) / 100 : 0, dv = wind ? between(s.v, fx) - ip(c2, g0) / 10 : 0, yg = Math.min(rh, (yOf(d, rh, g0) + 3) | 0);
    for (let y = 0; y < yg; y++) {
      const z = zOf(d, rh, y), w = clamp(1 - Math.max(0, z - g0) / BLEND_M, 0, 1), q = (y * rw + x) * 4;
      let k: RGB;
      if (wind) k = C[classOf(B, Math.hypot(ip(c1, z) / 10 + w * du, ip(c2, z) / 10 + w * dv))];
      else if (view === 't') k = C[classOf(B, ip(c1, z) / 100 + w * du)];
      else { const a = Math.pow(cloudOf(ip(c1, z) / 100, ip(c2, z)), 0.8) * 0.96, v = y / rh; k = [0, 1, 2].map((i) => mix(mix(SKY[0][i], SKY[1][i], v), CLOUD[i], a)) as RGB; }
      px[q] = k[0]; px[q + 1] = k[1]; px[q + 2] = k[2]; px[q + 3] = 255;
    }
  }
  o.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true; g.drawImage(off, 0, 0, W, H);
}

/** Line of equal value (marching squares); dashed lines are joined into strokes first, otherwise the dashes fall apart. */
function contour(g: G, q: Float32Array, nx: number, ny: number, W: number, H: number, v: number, color: string, width: number, dash: number[]) {
  const sx = W / nx, sy = H / ny, seg: [number, number][] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = q[j * (nx + 1) + i], b = q[j * (nx + 1) + i + 1], c = q[(j + 1) * (nx + 1) + i + 1], e = q[(j + 1) * (nx + 1) + i], p: [number, number][] = [];
    if (a < v !== b < v) p.push([i + (v - a) / (b - a), j]);
    if (b < v !== c < v) p.push([i + 1, j + (v - b) / (c - b)]);
    if (c < v !== e < v) p.push([i + 1 - (v - c) / (e - c), j + 1]);
    if (e < v !== a < v) p.push([i, j + 1 - (v - e) / (a - e)]);
    for (let k = 0; k + 1 < p.length; k += 2) seg.push(p[k], p[k + 1]);
  }
  g.save(); g.strokeStyle = color; g.lineWidth = width;
  if (!dash.length) { g.beginPath(); for (let k = 0; k < seg.length; k += 2) { g.moveTo(seg[k][0] * sx, seg[k][1] * sy); g.lineTo(seg[k + 1][0] * sx, seg[k + 1][1] * sy); } g.stroke(); g.restore(); return; }
  const key = (p: [number, number]) => `${p[0].toFixed(3)}|${p[1].toFixed(3)}`, ends = new Map<string, number[]>(), used = new Set<number>();
  seg.forEach((p, e) => { const t = key(p), l = ends.get(t); if (l) l.push(e); else ends.set(t, [e]); });
  g.setLineDash(dash);
  for (let k = 0; k < seg.length; k += 2) {
    if (used.has(k)) continue;
    used.add(k);
    const P = [seg[k], seg[k + 1]];
    for (const tail of [true, false]) for (;;) {
      const e = ends.get(key(tail ? P[P.length - 1] : P[0]))?.find((i) => !used.has(i - (i % 2)));
      if (e == null) break;
      used.add(e - (e % 2));
      const o = seg[e % 2 ? e - 1 : e + 1];
      if (tail) P.push(o); else P.unshift(o);
    }
    g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p[0] * sx, p[1] * sy) : g.moveTo(p[0] * sx, p[1] * sy))); g.stroke();
  }
  g.restore();
}

function trace(g: G, d: Section, W: number, H: number, fn: (x: number) => number | null, color: string, width: number, dash: number[]) {
  g.save(); g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.lineCap = 'round'; g.beginPath();
  let pen = false;
  for (let i = 0; i <= 140; i++) { const z = fn(i / 140); if (z == null) { pen = false; continue; } const x = (i / 140) * W, y = yOf(d, H, z); if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
  g.stroke(); g.restore();
}

/** Fixed arrows on an even raster: the horizontal wind in the plane of the picture. Dot in a circle = towards you, cross = away from you. */
function arrows(g: G, d: Section, h: number, W: number, H: number) {
  const nx = Math.max(5, Math.round(W / 78)), ny = Math.max(5, Math.round(H / 50));
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 1.5;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const X = ((i + 0.5) / nx) * W, y = ((j + 0.5) / ny) * H, x = X / W, z = zOf(d, H, y), g0 = ground(d, x);
    if (z < g0 + 120 || yOf(d, H, g0) - y < 12) continue;
    const a = air(d, h, x, z);
    if (a.w < 4) continue;
    const [al, cr] = split(d, x, a);
    g.strokeStyle = g.fillStyle = isDark(WC[classOf(WB, a.w)]) ? 'rgba(253,251,244,.78)' : 'rgba(44,42,38,.6)';
    if (Math.abs(al) < 0.35 * a.w) {
      g.beginPath(); g.arc(X, y, 5, 0, 7); g.stroke(); g.beginPath();
      if (cr < 0) { g.arc(X, y, 1.7, 0, 7); g.fill(); } else { g.moveTo(X - 3, y - 3); g.lineTo(X + 3, y + 3); g.moveTo(X + 3, y - 3); g.lineTo(X - 3, y + 3); g.stroke(); }
      continue;
    }
    const s = Math.sign(al), L = (clamp(Math.abs(al) * 0.34, 8, W / nx - 16) / 2) * s;
    g.beginPath(); g.moveTo(X - L, y); g.lineTo(X + L, y); g.moveTo(X + L - 4.5 * s, y - 3.4); g.lineTo(X + L, y); g.lineTo(X + L - 4.5 * s, y + 3.4); g.stroke();
  }
  g.restore();
}

function shears(g: G, d: Section, h: number, W: number, H: number) {
  const nx = Math.round(W / 9);
  g.save(); g.strokeStyle = 'rgba(44,42,38,.6)'; g.lineWidth = 1.3; g.beginPath();
  for (let i = 0; i <= nx; i++) { const x = i / nx, g0 = ground(d, x); for (let y = 6 + (i % 2) * 4.5; y < H; y += 9) { const z = zOf(d, H, y); if (z < g0 + 10) break; if (shear(d, h, x, z) >= SHEAR_KMH) { g.moveTo(x * W - 3, y + 3); g.lineTo(x * W + 3, y - 3); } } }
  g.stroke(); g.restore();
}

/** Gusts hold for the ground: a band on the terrain, equally thick everywhere (terrain widened by a circle), also on steep slopes. */
function ribbon(g: G, d: Section, h: number, W: number, H: number) {
  const s = soil(d, h), n = Math.round(W), R = 13, y = Array.from({ length: n + 1 }, (_, i) => yOf(d, H, ground(d, i / n)));
  const top = y.map((_, i) => { let m = Infinity; for (let k = -R; k <= R; k++) { const v = y[clamp(i + k, 0, n)] - Math.sqrt(R * R - k * k); if (v < m) m = v; } return m; });
  const c = y.map((_, i) => { const v = between(s.g, i / n); return Number.isFinite(v) ? GC[classOf(GB, v)] : BLANK; });
  for (let i = 0; i < n;) {
    let j = i + 1;
    while (j < n && c[j] === c[i]) j++;
    g.beginPath(); for (let k = i; k <= j; k++) g.lineTo((k / n) * W, top[k]); for (let k = j; k >= i; k--) g.lineTo((k / n) * W, y[k] + 0.5);
    g.closePath(); g.fillStyle = c[i]; g.fill(); i = j;
  }
  for (const q of [top, y]) { g.beginPath(); q.forEach((v, i) => g.lineTo((i / n) * W, v)); g.strokeStyle = 'rgba(44,42,38,.5)'; g.lineWidth = 1; g.stroke(); }
}

function balloon(g: G, d: Section, W: number, H: number, view: 'w' | 't') {
  const b = d.balloon!, x = clamp(b.x, 0.03, 0.97) * W, l = b.levels.filter((q) => q.z > ground(d, x / W) && q.z < d.top);
  if (l.length < 2) return;
  const y0 = yOf(d, H, l[0].z), y1 = Math.max(0, yOf(d, H, l[l.length - 1].z));
  g.fillStyle = '#fdfbf4'; g.beginPath(); g.rect(x - 10, y1 - 4, 20, y0 - y1 + 8); g.fill();
  for (let i = 0; i < l.length - 1; i++) { const a = yOf(d, H, l[i].z), e = yOf(d, H, l[i + 1].z), t = l[i].t; g.fillStyle = view === 't' ? (t == null ? '#fdfbf4' : TC[classOf(TB, t)]) : WC[classOf(WB, l[i].w)]; g.fillRect(x - 7, e, 14, a - e + 0.6); }
}
