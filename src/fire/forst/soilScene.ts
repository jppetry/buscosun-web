/** Section through the forest floor: litter, humus and soil with the water they hold, and the rain one tries out. 2D canvas, own loop. */
import { HUMUS_DRY, HUMUS_MOIST, LITTER_DAMP, LITTER_DRY, type Water } from './soil';

export interface SoilScene { set(w: Water, rain: number): void; size(): void; show(on: boolean): void; destroy(): void }
type RGB = [number, number, number];
const rnd = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646, lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number) => `rgb(${a.map((x, i) => Math.round(lerp(x, b[i], Math.max(0, Math.min(1, t))))).join()})`;
const wetM = (m: number) => Math.min(1, Math.max(0, (m - 5) / 75));

export function createSoilScene(cv: HTMLCanvasElement): SoilScene | null {
  const g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!g) return null;
  let W = 1, H = 1, dpr = 1, run = false, raf = 0, cur: Water | null = null, tgt: Water | null = null, rain = 0, last = 0, dt = 0.016, base: HTMLCanvasElement | null = null, key = '';
  const drops: number[][] = [];
  function trees(x: CanvasRenderingContext2D, gy: number) {
    const r = rnd(77), tone: RGB[] = [[122, 138, 112], [78, 96, 68], [44, 54, 38]];
    for (let q = 0; q < 3; q++) {
      const n = Math.round(W / [26, 44, 118][q]) + 2;
      for (let i = 0; i < n; i++) {
        const px = ((i + r() * 0.8 - 0.3) * W) / (n - 1), h = gy * [0.52, 0.72, 1.25][q] * (0.8 + r() * 0.4), w = h * 0.15, b = gy + 2, top = b - h, st = h / 15;
        x.fillStyle = `rgb(${tone[q].join()})`; x.fillRect(px - w * 0.045 * (q + 1), b - h, w * 0.09 * (q + 1), h);
        for (let k = 0; k < 12; k++) { const y = top + k * st, s = w * (0.08 + k / 12) * (0.85 + r() * 0.3); x.beginPath(); x.moveTo(px, y - st * 0.8); x.lineTo(px + s, y + st * 0.75); x.lineTo(px + s * 0.35, y + st * 0.5); x.lineTo(px - s * 0.35, y + st * 0.5); x.lineTo(px - s, y + st * 0.75); x.closePath(); x.fill(); }
        if (q === 2) { x.fillStyle = '#3b3026'; x.fillRect(px - w * 0.1, b - h * 0.24, w * 0.2, h * 0.24); }
      }
      x.fillStyle = `rgba(236,226,200,${[0.34, 0.2, 0][q]})`; x.fillRect(0, 0, W, gy);
    }
  }
  function draw(t: number) {
    if (!g || !cur) return;
    const top = -24, free = H - top, gy = Math.round(top + free * (free > 330 ? 0.43 : 0.36)), d1 = Math.max(26, free * 0.1), d2 = Math.max(44, free * 0.19), y1 = gy + d1, y2 = y1 + d2, c = cur, wl = wetM(c.m), wh = c.h / 100, ws = c.s / 100;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, gy); sky.addColorStop(0, mix([232, 200, 146], [168, 186, 190], wl)); sky.addColorStop(1, mix([250, 236, 204], [222, 226, 216], wl)); g.fillStyle = sky; g.fillRect(0, 0, W, gy + 4);
    if (key !== `${W}x${gy}x${dpr}` || !base) { key = `${W}x${gy}x${dpr}`; base = document.createElement('canvas'); base.width = W * dpr; base.height = (gy + 8) * dpr; const x = base.getContext('2d')!; x.scale(dpr, dpr); trees(x, gy); }
    g.drawImage(base, 0, 0, W, gy + 8);
    g.fillStyle = mix([176, 138, 96], [92, 64, 40], ws); g.fillRect(0, y2 - 6, W, H - y2 + 6);
    let r = rnd(9); for (let i = 0; i < W * 0.16; i++) { const x = r() * W, y = y2 + 8 + r() * (H - y2 + 30), s = 2 + r() * r() * 13; g.fillStyle = `rgba(${r() > 0.5 ? '255,240,214' : '40,26,14'},${0.1 + r() * 0.14})`; g.beginPath(); g.ellipse(x, y, s, s * 0.68, r() * 3, 0, 7); g.fill(); }
    if (ws < 0.45) { g.strokeStyle = `rgba(70,44,24,${(0.45 - ws) * 1.1})`; g.lineWidth = 1.5; r = rnd(31); for (let i = 0; i < W / 58; i++) { let x = r() * W, y = y2 + 4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 17; y += 9 + r() * 10; g.lineTo(x, y); } g.stroke(); } }
    g.beginPath(); g.moveTo(0, y1 - 6); g.lineTo(W, y1 - 6); for (let x = W; x >= 0; x -= 14) g.lineTo(x, y2 + Math.sin(x * 0.021 + 1) * 5); g.closePath(); g.fillStyle = mix([124, 88, 58], [44, 30, 22], wh); g.fill();
    r = rnd(5); for (let i = 0; i < W * 0.55; i++) { const x = r() * W, y = y1 - 2 + r() * (d2 - 2); g.fillStyle = `rgba(${r() > 0.45 ? '226,190,142' : '20,12,8'},${0.12 + r() * 0.2 * (1.25 - wh)})`; g.fillRect(x, y, 2 + r() * 5, 1.5 + r() * 2); }
    g.strokeStyle = 'rgba(226,196,150,.42)'; g.lineCap = 'round'; r = rnd(15); for (let i = 0; i < W / 74; i++) { let x = r() * W, y = y1, a = 1.2 + (r() - 0.5) * 1.6, w = 3.4; for (let k = 0; k < 7; k++) { const nx = x + Math.cos(a) * 15, ny = y + Math.sin(a) * 12; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (r() - 0.5) * 0.8; w *= 0.74; } }
    // The litter ignites easily and the humus is dry enough to smoulder.
    const em = Math.max(0, Math.min(1, (LITTER_DRY - c.m) / 6)) * Math.max(0, Math.min(1, (HUMUS_DRY - c.h) / 14));
    if (em > 0.02) { r = rnd(23); for (let i = 0; i < W / 26; i++) { const x = r() * W, y = y1 + 3 + r() * d2 * 0.7, f = calm ? 0.8 : 0.55 + 0.45 * Math.sin(t / 700 + i * 2.1), R = 7 + r() * 9, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(255,150,54,${0.75 * em * f})`); q.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); } }
    g.beginPath(); g.moveTo(0, gy); for (let x = 0; x <= W; x += 12) g.lineTo(x, gy + Math.sin(x * 0.034) * 3); g.lineTo(W, y1); for (let x = W; x >= 0; x -= 14) g.lineTo(x, y1 + Math.sin(x * 0.027 + 2) * 3); g.closePath(); g.fillStyle = mix([208, 162, 96], [84, 60, 38], wl); g.fill();
    r = rnd(3); g.lineWidth = 1.5; for (let i = 0; i < W * 1.5; i++) { const x = r() * W, y = gy - 3 + r() * d1, a = r() * 3.14, l = 5 + r() * 9; g.strokeStyle = r() > 0.5 ? mix([244, 208, 142], [126, 92, 58], wl) : mix([156, 104, 54], [48, 34, 22], wl); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.5); g.stroke(); }
    g.fillStyle = 'rgba(150,208,240,.8)';
    const water = (y: number, h: number, k: number, seed: number, n: number) => { const z = rnd(seed); for (let i = 0; i < n; i++) { const x = z() * W, yy = y + z() * h, on = z() < k * 0.9, R = 1.6 + z() * 2; if (on) { g.beginPath(); g.arc(x, yy, R, 0, 7); g.fill(); } } };
    water(gy + 5, d1 - 8, wl, 41, W * 0.3); water(y1 + 5, d2 - 10, wh, 42, W * 0.42); water(y2 + 8, H - y2 - 8, ws, 43, W * 0.5);
    if (rain > 0) {
      const n = Math.round(Math.min(150, 14 + rain * 5)); while (drops.length < n) drops.push([Math.random() * W, Math.random() * gy, 0.7 + Math.random() * 0.6]); drops.length = n;
      g.strokeStyle = 'rgba(58,108,160,.62)'; g.lineWidth = 1.7; g.beginPath(); for (const p of drops) { if (!calm) { p[1] += 620 * p[2] * dt; if (p[1] > gy) { p[1] = -20; p[0] = Math.random() * W; } } g.moveTo(p[0], p[1]); g.lineTo(p[0] - 2, p[1] + 15 * p[2]); } g.stroke();
    } else drops.length = 0;
    const F = '"League Spartan","Segoe UI",sans-serif', X = W > 760 ? Math.max(24, W * 0.06) : 14;
    const plate = (y: number, h: number, n: string, v: string, s: string) => { g.font = `700 17px ${F}`; const a = g.measureText(n).width; g.font = `600 17px ${F}`; const b = g.measureText(v).width; g.font = `500 14.5px ${F}`; const e = h > 46 && s ? g.measureText(s).width : 0, w = Math.max(a + b + 10, e) + 24, hh = e ? 46 : 28, yy = y + h / 2 - hh / 2; g.fillStyle = 'rgba(250,246,234,.94)'; g.beginPath(); g.roundRect(X, yy, w, hh, 12); g.fill(); g.fillStyle = '#2c2a26'; g.font = `700 17px ${F}`; g.fillText(n, X + 12, yy + 20); g.font = `600 17px ${F}`; g.fillText(v, X + 22 + a, yy + 20); if (e) { g.fillStyle = '#6f5c3b'; g.font = `500 14.5px ${F}`; g.fillText(s, X + 12, yy + 38); } };
    plate(gy, d1, 'Streu', c.m < LITTER_DAMP ? `${Math.round(c.m)} % Wasser` : c.m < 80 ? 'feucht' : 'nass', '');
    plate(y1, d2, 'Humus', `${Math.round(c.h)} % gefüllt`, c.h < HUMUS_DRY ? (c.m < LITTER_DRY ? 'kann glimmen' : 'noch trocken') : c.h < HUMUS_MOIST ? 'trocknet' : 'feucht');
    plate(y2, Math.max(50, H - y2 - 4), 'Boden', `${Math.round(c.s)} % gefüllt`, 'füllt sich in Wochen');
  }
  const loop = (t: number) => {
    raf = 0; if (!run || !cur || !tgt) return;
    dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    let more = !calm && (rain > 0 || (tgt.m < LITTER_DRY && tgt.h < HUMUS_DRY));
    for (const k of ['m', 'h', 's'] as const) { const d = tgt[k] - cur[k]; if (Math.abs(d) > 0.05) { cur[k] += calm ? d : d * Math.min(1, dt * 4); more = true; } else cur[k] = tgt[k]; }
    draw(t); if (more) raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (run && !raf) raf = requestAnimationFrame(loop); };
  return {
    set: (w, r) => { tgt = w; rain = r; if (!cur || calm) cur = { ...w }; kick(); },
    size: () => { const r = cv.parentElement!.getBoundingClientRect(); if (r.width < 10) return; W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); kick(); },
    show: (v) => { run = v; if (v) { last = performance.now(); kick(); } else { cancelAnimationFrame(raf); raf = 0; } },
    destroy: () => { run = false; cancelAnimationFrame(raf); },
  };
}
