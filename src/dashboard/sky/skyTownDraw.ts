/**
 * Draws the real place (`skyTown.ts`) once into still pictures: day, the same at night, and the lit windows. The scene only
 * blends them, so moving through time stays light (audit/dashboard.md §15). Colours, windows and trees are drawn freely.
 */
import { ASIDE, CAM_D, CAM_UP, FAR, NEAR, type AreaKind, type House, type Town } from './skyTown';

type Rgb = [number, number, number];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: Rgb, b: Rgb, f: number): Rgb => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const css = (c: Rgb, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export interface TownPicture { day: HTMLCanvasElement; night: HTMLCanvasElement; lights: HTMLCanvasElement; /** Top of the picture in the scene, px. */ top: number }

/** Pixels per metre at the place itself. */
export const townScale = (w: number, h: number): number => (h / 430) * (w < 700 ? 1.12 : 1.3);
/** Half the width of the picture at its far edge, in metres. */
export const townHalf = (w: number, h: number): number => Math.min(1500, ((w / 2) * FAR) / (townScale(w, h) * CAM_D));

export interface View { w: number; f: number; yc: number; /** Metres east of the place the picture is centred on. */ x0: number }
/** Turns aside a little when that brings church towers into the picture; the place itself stays in it. */
export function viewOf(w: number, h: number, houses: readonly House[] = []): View {
  const f = townScale(w, h) * CAM_D, max = Math.min(ASIDE, (w / 2 / f) * CAM_D * 0.6), towers = houses.filter((o) => o.kind === 'tower' && o.h > 14);
  let x0 = 0, best = -Infinity;
  for (let k = -12; k <= 12; k++) {
    const x = (k / 12) * max, sum = towers.reduce((s, o) => { const d = CAM_D - o.y; return s + (o.h ** 1.6 / d) * clamp((w * 0.47 - Math.abs((f * (o.x - x)) / d)) / (w * 0.08)); }, 0), v = sum * (1 - 0.12 * Math.abs(k / 12)) - Math.abs(k) * 1e-4;
    if (v > best) { best = v; x0 = x; }
  }
  return { w, f, yc: h * 0.925, x0 };
}
/** Metres → scene pixels. West is on the right: the picture looks south. */
export function project(v: View, x: number, y: number, z: number): [number, number] {
  const d = CAM_D - y;
  return [v.w / 2 - (v.f * (x - v.x0)) / d, v.yc + v.f * ((CAM_UP - z) / d - CAM_UP / CAM_D)];
}

const GROUND: Record<AreaKind, Rgb> = { town: [142, 146, 116], grass: [112, 134, 84], field: [148, 144, 100], wood: [62, 86, 60], sand: [196, 182, 146], rock: [140, 136, 128], ice: [226, 234, 240], water: [92, 122, 142] };
const WALLS: Rgb[] = [[238, 231, 216], [229, 216, 192], [244, 241, 234], [222, 206, 180], [232, 224, 214]];
const ROOFS: Rgb[] = [[158, 88, 66], [138, 76, 58], [118, 78, 66], [104, 94, 90], [146, 96, 74]];
const TOWERS: Rgb[] = [[84, 90, 98], [120, 78, 64], [92, 96, 102], [112, 142, 126], [134, 82, 64]]; // slate, tile, copper
const HAZE: Rgb = [168, 182, 190], SNOW: Rgb = [240, 244, 248];
const RES = 3;

const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
let probe: CanvasRenderingContext2D | null = null;
/** A colour name or code of OSM, softened — a bright red hall must not shout. */
function named(c: string | null, base: Rgb): Rgb {
  if (!c) return base;
  probe ??= canvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  probe.fillStyle = '#e8e0d0'; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data;
  return mix([d[0], d[1], d[2]], base, 0.45);
}

/** The ground from above, 3 m per pixel, right = west and down = away from the viewer. */
function groundMap(t: Town, white: boolean): ImageData {
  const c = canvas((2 * t.half) / RES, (FAR - NEAR) / RES), g = c.getContext('2d', { willReadFrequently: true })!, X = (x: number) => (t.half - x) / RES, Y = (y: number) => (CAM_D - NEAR - y) / RES;
  const path = (r: number[]) => { for (let i = 0; i < r.length; i += 2) { if (i) g.lineTo(X(r[i]), Y(r[i + 1])); else g.moveTo(X(r[0]), Y(r[1])); } };
  g.fillStyle = css([124, 140, 94]); g.fillRect(0, 0, c.width, c.height);
  const fill = (kinds: AreaKind[]) => { for (const a of t.areas) if (kinds.includes(a.kind)) { g.fillStyle = css(GROUND[a.kind]); g.beginPath(); a.rings.forEach(path); g.fill('evenodd'); } };
  fill(['town']); fill(['field', 'grass', 'sand', 'rock', 'ice']); fill(['wood']);
  if (white) { g.fillStyle = css(SNOW, 0.84); g.fillRect(0, 0, c.width, c.height); }
  g.lineJoin = g.lineCap = 'round';
  const ways = (kind: string, col: Rgb) => { g.strokeStyle = css(col); for (const q of t.ways) if (q.kind === kind) { g.lineWidth = Math.max(1, q.w / RES); g.beginPath(); path(q.line); g.stroke(); } };
  ways('road', white ? [196, 200, 204] : [178, 174, 164]); ways('rail', [120, 114, 108]); ways('river', GROUND.water); fill(['water']);
  g.fillStyle = 'rgba(38,40,34,.3)'; g.strokeStyle = 'rgba(38,40,34,.22)'; g.lineWidth = 1; // the shade at the foot of the houses
  g.beginPath(); for (const h of t.houses) if (h.ring.length) path(h.ring); g.fill(); g.stroke();
  return g.getImageData(0, 0, c.width, c.height);
}

export async function drawTown(t: Town, w: number, h: number, dpr: number, white: boolean, bare: boolean, signal: AbortSignal): Promise<TownPicture> {
  const v = viewOf(w, h, t.houses), top = Math.floor(h * 0.2), W = Math.round(w * dpr), Hh = Math.round((h - top) * dpr);
  const day = canvas(W, Hh), g = day.getContext('2d')!, lights = canvas(W, Hh), l = lights.getContext('2d')!;
  const map = groundMap(t, white), fog = (d: number) => clamp((d - 700) / 1500) * 0.6;
  let since = performance.now();
  /** Gives the page a turn after 12 ms of drawing. */
  const breathe = async () => { if (performance.now() - since > 12) { await pause(); signal.throwIfAborted(); since = performance.now(); } };
  await breathe();

  // ---- ground: per column from near to far, only what rises above the nearer ground ----
  const im = g.createImageData(W, Hh), STEPS = 230, ratio = (FAR / NEAR) ** (1 / STEPS), COL = 3, cols = Math.ceil(W / COL) + 1, hide = new Float32Array(cols * (STEPS + 1));
  for (let c = 0; c < cols; c++) {
    const sx = (c * COL) / dpr;
    let yb = Hh, d = NEAR, zl = 0;
    for (let k = 0; k <= STEPS; k++, d *= ratio) {
      const x = v.x0 + ((v.w / 2 - sx) * d) / v.f, z = t.z(x, CAM_D - d), y = (project(v, x, CAM_D - d, z)[1] - top) * dpr;
      hide[c * (STEPS + 1) + k] = yb;
      if (y < yb) {
        const mx = clamp(Math.floor((t.half - x) / RES), 0, map.width - 1), my = clamp(Math.floor((d - NEAR) / RES), 0, map.height - 1), o = (my * map.width + mx) * 4;
        const slope = k ? clamp((z - zl) / (d * (ratio - 1)), -0.6, 0.6) : 0, li = 1 + slope * 0.22, f = fog(d), a = 255 * clamp((FAR - d) / 380);
        const r = map.data[o] * li, gr = map.data[o + 1] * li, b = map.data[o + 2] * li;
        for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(Hh, Math.ceil(yb)); yy++) for (let q = 0; q < COL && c * COL + q < W; q++) {
          const i = (yy * W + c * COL + q) * 4;
          im.data[i] = r + (HAZE[0] - r) * f; im.data[i + 1] = gr + (HAZE[1] - gr) * f; im.data[i + 2] = b + (HAZE[2] - b) * f; im.data[i + 3] = a;
        }
        yb = y;
      }
      zl = z;
    }
    if (c % 6 === 5) await breathe();
  }
  g.putImageData(im, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, -top * dpr); l.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);

  /** Lowest visible scene y at a point: behind a rise only the upper part of a house shows. */
  const seen = (sx: number, d: number) => { const c = clamp(Math.round((sx * dpr) / COL), 0, cols - 1), k = clamp(Math.round(Math.log(d / NEAR) / Math.log(ratio)) - 1, 0, STEPS); return hide[c * (STEPS + 1) + k] / dpr + top; };
  const poly = (p: Array<[number, number]>, c: Rgb) => { g.fillStyle = css(c); g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };

  await breathe();
  const items: Array<{ y: number; house?: House; tree?: [number, number, boolean] }> = t.houses.map((house) => ({ y: house.y, house }));
  for (const q of trees(t, map, v)) items.push({ y: q[1], tree: q });
  items.sort((a, b) => a.y - b.y);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.house) house(it.house); else if (it.tree) tree(...it.tree);
    if (i % 15 === 14) await breathe();
  }

  function tree(x: number, y: number, fir: boolean) {
    const d = CAM_D - y, z = t.z(x, y), [sx, sy] = project(v, x, y, z), s = v.f / d, r = Math.abs(Math.sin(x * 3.1 + y * 1.7)), H = (fir ? 15 + r * 9 : 8 + r * 6) * s;
    if (seen(sx, d) < sy - H * 0.8) return;
    const c = mix(white ? mix(fir ? [52, 78, 62] : [118, 112, 100], SNOW, 0.42) : fir ? [46 + r * 16, 74 + r * 14, 54] : bare ? [112 + r * 16, 106 + r * 12, 88] : [80 + r * 22, 104 + r * 16, 62], HAZE, fog(d));
    g.fillStyle = css(c); g.beginPath();
    if (fir) { g.moveTo(sx, sy - H); g.lineTo(sx + H * 0.24, sy); g.lineTo(sx - H * 0.24, sy); } else g.ellipse(sx, sy - H * 0.52, H * 0.4, H * 0.5, 0, 0, 7);
    g.fill();
  }

  function house(o: House) {
    const d = CAM_D - o.y, s = v.f / d, low = seen(...([project(v, o.x, o.y, o.foot)[0], d] as const));
    if (project(v, o.x, o.y, o.foot + o.h)[1] > low) return;
    const f = fog(d), P = (x: number, y: number, z: number): [number, number] => { const p = project(v, x, y, z); return [p[0], Math.min(p[1], low)]; };
    const church = o.kind === 'church' || o.kind === 'tower' || o.stone === true, great = church && o.h > 60, wall = named(o.colour, great ? [168, 162, 150] : church ? [230, 220, 200] : WALLS[Math.floor(o.r * 97) % WALLS.length]);
    const roof = white ? mix(SNOW, [200, 208, 218], o.r * 0.35) : o.kind === 'flat' ? mix(wall, [126, 124, 120], 0.65) : ROOFS[Math.floor(o.r * 31) % ROOFS.length];
    const shade = (nx: number, ny: number) => 0.84 + 0.16 * (nx * 0.8 + ny * 0.6), W3 = (c: Rgb, li: number) => mix([c[0] * li, c[1] * li, c[2] * li], HAZE, f);
    const vx = -o.uy, vy = o.ux, base = o.foot - 1.5, half = Math.min(o.b, o.a);
    const face = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, ze: number, peak?: number) => {
      const p0 = P(x0, y0, base), p1 = P(x1, y1, base), q1 = P(x1, y1, ze), q0 = P(x0, y0, ze), pts = [p0, p1, q1];
      if (peak) pts.push(P((x0 + x1) / 2, (y0 + y1) / 2, peak));
      pts.push(q0); poly(pts, W3(wall, shade(nx, ny))); windows(p0, p1, q0, q1, ze - o.foot);
    };
    const windows = (p0: [number, number], p1: [number, number], q0: [number, number], q1: [number, number], high: number) => {
      const wide = Math.abs(p1[0] - p0[0]), tall = Math.min(p0[1] - q0[1], p1[1] - q1[1]);
      if (wide < 5 || tall < 4 || o.kind === 'tower' || o.stone) return;
      const rows = clamp(Math.floor(high / (church ? 12 : 3.1)), 1, 14), n = clamp(Math.floor(wide / Math.max(3.4, 3.6 * s)), 1, 40), ww = Math.max(1, Math.min(1.7, 1.4 * s)), wh = church ? tall * 0.5 : Math.max(1.1, 1.5 * s);
      for (let a = 0; a < rows; a++) for (let b = 0; b < n; b++) {
        const e = (b + 0.5) / n, u = (a + 0.42) / rows, x = p0[0] + (p1[0] - p0[0]) * e - ww / 2, y0 = p0[1] + (p1[1] - p0[1]) * e, y1 = q0[1] + (q1[1] - q0[1]) * e, y = y1 + (y0 - y1) * u - wh / 2;
        g.fillStyle = `rgba(70,80,92,${0.55 * (1 - f)})`; g.fillRect(x, y, ww, wh);
        const lit = Math.abs(Math.sin(o.r * 913 + a * 7.3 + b * 3.7 + p0[0]));
        if (lit > 0.84) { l.fillStyle = `rgba(255,${200 + ((lit * 40) | 0)},122,${0.55 + 0.45 * lit})`; l.fillRect(x, y, ww * 1.15, wh); }
      }
    };
    l.save(); l.globalCompositeOperation = 'destination-out'; // a nearer house covers the lit windows behind it
    const box = [P(o.x + o.ux * o.a + vx * o.b, o.y + o.uy * o.a + vy * o.b, base), P(o.x - o.ux * o.a - vx * o.b, o.y - o.uy * o.a - vy * o.b, base), P(o.x + o.ux * o.a - vx * o.b, o.y + o.uy * o.a - vy * o.b, base), P(o.x - o.ux * o.a + vx * o.b, o.y - o.uy * o.a + vy * o.b, base)].map((p) => p[0]);
    const yTop = P(o.x, o.y, o.foot + o.h * (o.kind === 'house' ? 0.8 : 1))[1];
    l.fillRect(Math.min(...box), yTop, Math.max(...box) - Math.min(...box), Math.max(0, low - yTop) + 1); l.restore();

    const toCam = (nx: number, ny: number, x: number, y: number) => nx * -x + ny * (CAM_D - y) > 0;
    if (o.kind === 'flat') {
      const r = o.ring, ze = o.foot + o.h, roofPts: Array<[number, number]> = [];
      for (let i = 0; i < r.length - 2; i += 2) roofPts.push(P(r[i], r[i + 1], ze));
      const sides: Array<[number, number, number, number, number, number, number]> = [];
      for (let i = 0; i < r.length - 2; i += 2) { const dx = r[i + 2] - r[i], dy = r[i + 3] - r[i + 1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L; if (toCam(nx, ny, r[i], r[i + 1])) sides.push([r[i], r[i + 1], r[i + 2], r[i + 3], nx, ny, r[i + 1] + r[i + 3]]); }
      poly(roofPts, W3(roof, 1));
      for (const q of sides.sort((a, b) => a[6] - b[6])) face(q[0], q[1], q[2], q[3], q[4], q[5], ze);
      return;
    }
    const spire = o.kind === 'tower', rh = spire ? 0 : Math.min(o.h * 0.5, half * (church ? 1.15 : 0.85)), ze = o.foot + (spire ? o.h * 0.66 : o.h - rh), zr = o.foot + o.h;
    const C = (i: number, j: number): [number, number] => [o.x + o.ux * o.a * i + vx * o.b * j, o.y + o.uy * o.a * i + vy * o.b * j];
    const near = toCam(vx, vy, o.x, o.y) ? 1 : -1, end = toCam(o.ux, o.uy, o.x, o.y) ? 1 : -1, tint = great ? ([98, 104, 108] as Rgb) : church ? TOWERS[Math.floor(o.r * 53) % TOWERS.length] : roof;
    const [a0, a1, b0, b1] = [C(-1, near), C(1, near), C(end, -1), C(end, 1)];
    const slope = (j: number, li: number) => { const p = C(-1, j), q = C(1, j); if (spire) return; poly([P(...p, ze), P(...q, ze), P(...C(1, 0), zr), P(...C(-1, 0), zr)], W3(white ? roof : tint, li)); };
    slope(-near, 0.9);
    face(...b0, ...b1, o.ux * end, o.uy * end, ze, spire ? undefined : zr);
    face(...a0, ...a1, vx * near, vy * near, ze);
    slope(near, 0.92 + 0.1 * vx * near);
    if (spire) {
      const tip = P(o.x, o.y, zr), cap = white ? mix(roof, tint, 0.45) : tint;
      poly([P(...b0, ze), P(...b1, ze), tip], W3(cap, 0.82 + 0.1 * o.ux * end)); poly([P(...a0, ze), P(...a1, ze), tip], W3(cap, 0.95 + 0.1 * vx * near));
    }
  }

  const night = canvas(W, Hh), n = night.getContext('2d')!;
  n.drawImage(day, 0, 0); n.globalCompositeOperation = 'source-atop'; n.fillStyle = 'rgba(16,24,42,.8)'; n.fillRect(0, 0, W, Hh);
  return { day, night, lights, top };
}

/** Trees where the map shows wood, a few in meadows and gardens; none on streets, water and houses. Kind and place are drawn. */
function trees(t: Town, map: ImageData, v: View): Array<[number, number, boolean]> {
  const out: Array<[number, number, boolean]> = [], wood = canvas(map.width, map.height), g = wood.getContext('2d', { willReadFrequently: true })!;
  const layer = (kinds: AreaKind[], c: string) => { g.fillStyle = c; for (const a of t.areas) if (kinds.includes(a.kind)) { g.beginPath(); for (const r of a.rings) for (let i = 0; i < r.length; i += 2) { const x = (t.half - r[i]) / RES, y = (CAM_D - NEAR - r[i + 1]) / RES; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.fill('evenodd'); } };
  g.fillStyle = '#003000'; g.fillRect(0, 0, wood.width, wood.height);
  layer(['town'], '#002000'); layer(['field', 'sand', 'rock', 'ice'], '#000000'); layer(['grass'], '#003000'); layer(['wood'], '#00ff00'); layer(['water'], '#000000');
  g.strokeStyle = '#000'; g.fillStyle = '#000';
  for (const q of t.ways) { g.lineWidth = (q.w + 7) / RES; g.beginPath(); for (let i = 0; i < q.line.length; i += 2) g.lineTo((t.half - q.line[i]) / RES, (CAM_D - NEAR - q.line[i + 1]) / RES); g.stroke(); }
  g.lineWidth = 2; g.beginPath(); for (const h of t.houses) { const r = h.ring; for (let i = 0; i < r.length; i += 2) { const x = (t.half - r[i]) / RES, y = (CAM_D - NEAR - r[i + 1]) / RES; if (i) g.lineTo(x, y); else g.moveTo(x, y); } } g.fill(); g.stroke();
  const m = g.getImageData(0, 0, wood.width, wood.height).data;
  let d = NEAR + 10;
  for (let row = 0; d < FAR - 60; row++) {
    const step = 11 * (d / 900) ** 0.6, half = ((v.w / 2) * d) / v.f;
    for (let x = v.x0 - half, i = 0; x < v.x0 + half; x += step, i++) {
      const r = Math.abs(Math.sin(row * 57.3 + i * 12.99) * 43758.5) % 1, px = x + (r - 0.5) * step, py = CAM_D - d + ((r * 7) % 1 - 0.5) * step, X = Math.floor((t.half - px) / RES), Y = Math.floor((CAM_D - NEAR - py) / RES);
      if (X < 0 || Y < 0 || X >= wood.width || Y >= wood.height) continue;
      const p = m[(Y * wood.width + X) * 4 + 1] / 255;
      if ((r * 13) % 1 < p * (p > 0.9 ? 0.85 : 0.55)) out.push([px, py, t.alt > 1100 || (p > 0.9 && (r * 29) % 1 > 0.4)]);
    }
    d += step;
  }
  return out;
}
