/** Stargazing — how a thing looks by eye, through binoculars and through a small telescope (drawn, never a photo), and the eclipsed sun. */
import { moonAt, planetAt, solarEclipse } from './snAstro';
import { disc, drawMoon, fit, glow, rnd } from './snDraw';
import type { SnObject } from './snObjects';
import type { SnPlace } from './snSky';

/** 0 eye, 1 binoculars, 2 telescope */
export type SnGlass = 0 | 1 | 2;
export const SN_GLASS = ['Auge', 'Fernglas', 'Teleskop'] as const;
const PLEIADES = [[56.87, 24.1, 2.9], [57.29, 24.05, 3.6], [56.22, 24.11, 3.7], [56.46, 24.37, 3.9], [56.58, 23.95, 4.2], [57.3, 24.14, 5], [56.3, 24.47, 4.3]];

export function drawEye(el: HTMLCanvasElement, o: SnObject, glass: SnGlass, ms: number): void {
  const c = fit(el);
  if (!c) return;
  const [x, w, h] = c, X = w / 2, Y = h / 2, R = Math.min(w, h) / 2 - 2, r = rnd(o.name.length * 77 + glass);
  x.save();
  x.beginPath(); x.arc(X, Y, R, 0, 7); x.clip();
  disc(x, X, Y, R, '#070A1C');
  const dots = (n: number, q = 1) => { for (let i = 0; i < n; i++) { x.globalAlpha = 0.25 + 0.6 * r(); disc(x, X + (r() - 0.5) * 2 * R, Y + (r() - 0.5) * 2 * R, (0.5 + r() * 0.9) * q, '#DCE6FF'); } x.globalAlpha = 1; };
  const halo = (a: number, b: number, rx: number, ry: number, col: string, al: number, turn = 0) => { x.save(); x.translate(a, b); x.rotate(turn); x.scale(1, ry / rx); glow(x, 0, 0, rx, [[0, `rgba(${col},${al})`], [0.45, `rgba(${col},${al * 0.4})`], [1, `rgba(${col},0)`]]); x.restore(); };
  /** stars crowding towards a point */
  const swarm = (a: number, b: number, n: number, size: number, big: number, tight: number) => { for (let i = 0; i < n; i++) { const t = r() * 6.28, d = r() ** tight * size; x.globalAlpha = 0.5 + 0.5 * r(); disc(x, a + Math.cos(t) * d, b + Math.sin(t) * d, big * (0.5 + 0.7 * r()), '#E8EEFF'); } x.globalAlpha = 1; };
  dots(glass === 2 ? 14 : 30);
  const half = (q: number) => { const p = planetAt(o.planet!, ms); drawMoon(x, X, Y, q, { ill: (1 + Math.cos(p.phase * Math.PI / 180)) / 2, wax: false }, true); };

  if (o.id === 'mond') {
    const q = [12, R * 0.42, R * 0.86][glass], m = moonAt(ms);
    drawMoon(x, X, Y, q, m, glass < 2);
    if (glass) { x.globalAlpha = 0.16; for (let i = 0; i < 16; i++) { const t = r() * 6.3, d = Math.sqrt(r()) * q * 0.85; disc(x, X + Math.cos(t) * d, Y + Math.sin(t) * d, q * (0.03 + 0.09 * r()), '#6B6350'); } x.globalAlpha = 1; }
  } else if (o.planet && glass < 2) {
    halo(X, Y, glass ? 30 : 22, glass ? 30 : 22, '255,240,210', glass ? 0.55 : 0.9);
    disc(x, X, Y, glass ? (o.id === 'mars' || o.id === 'merkur' ? 4 : 5.5) : o.id === 'merkur' ? 2.4 : 3.4, o.color);
    if (glass && o.id === 'jupiter') for (const d of [-46, -27, 31, 58]) disc(x, X + d, Y - d * 0.18, 1.6, '#fff');
    if (glass && o.id === 'saturn') { x.fillStyle = o.color; x.beginPath(); x.ellipse(X, Y, 9, 3.6, -0.2, 0, 7); x.fill(); }
  } else if (o.id === 'jupiter') {
    const q = R * 0.36;
    disc(x, X, Y, q, '#EAD7B2');
    x.save(); x.beginPath(); x.arc(X, Y, q, 0, 7); x.clip();
    for (const [a, b, f] of [[-0.34, 0.2, '#B98F68'], [0.16, 0.22, '#B98F68'], [-0.8, 0.22, 'rgba(185,143,104,.35)'], [0.62, 0.25, 'rgba(185,143,104,.35)']] as const) { x.fillStyle = f; x.fillRect(X - q, Y + q * a, q * 2, q * b); }
    x.restore();
    for (const d of [-0.82, -0.58, 0.62, 0.9]) disc(x, X + d * R, Y - d * R * 0.1, 2.2, '#fff');
  } else if (o.id === 'saturn') {
    const q = R * 0.26;
    x.strokeStyle = '#CDB780'; x.lineWidth = q * 0.2;
    x.beginPath(); x.ellipse(X, Y, q * 2, q * 0.34, -0.16, 0, 7); x.stroke();
    disc(x, X, Y, q, '#E9D39A');
    x.beginPath(); x.ellipse(X, Y, q * 2, q * 0.34, -0.16, 0, Math.PI); x.stroke();
  } else if (o.id === 'mars') {
    const q = R * 0.2;
    disc(x, X, Y, q, '#E08A58'); halo(X - q * 0.2, Y + q * 0.1, q * 0.7, q * 0.35, '110,60,40', 0.6);
    x.fillStyle = '#FFF3E6'; x.beginPath(); x.ellipse(X, Y - q * 0.88, q * 0.36, q * 0.14, 0, 0, 7); x.fill();
  } else if (o.planet) half(R * (o.id === 'merkur' ? 0.1 : 0.24));
  else if (o.id === 'plejaden') {
    const z = [R * 0.16, R * 0.95, R * 1.9][glass] / 0.75;
    for (const q of PLEIADES) { const a = X - (q[0] - 56.75) * z * 0.91, b = Y - (q[1] - 24.15) * z, s = (5.6 - q[2]) * [0.42, 1, 1.7][glass]; halo(a, b, s * 4, s * 4, '150,180,255', 0.6); disc(x, a, b, s * 0.75, '#E4ECFF'); }
    if (glass) dots(34, 1.1);
  } else if (o.id === 'praesepe') { if (glass) swarm(X, Y, [0, 42, 34][glass], R * [0, 0.55, 1.1][glass], [0, 1.7, 2.4][glass], 0.8); else halo(X, Y, 15, 13, '205,218,250', 0.34); }
  else if (o.id === 'doppelhaufen') {
    const q = R * [0, 0.2, 0.42][glass], d = R * [0, 0.22, 0.46][glass];
    if (glass) for (const k of [-1, 1]) { halo(X + k * d, Y - k * d * 0.2, q * 1.5, q * 1.5, '200,214,250', 0.3); swarm(X + k * d, Y - k * d * 0.2, [0, 26, 90][glass], q * 1.3, [0, 1, 1.4][glass], 1); } else halo(X, Y, 15, 8, '205,218,250', 0.3);
  } else if (o.id === 'm13') {
    const q = [5, 13, R * 0.5][glass];
    halo(X, Y, q * 1.3, q * 1.3, '240,228,204', [0.25, 0.7, 0.8][glass]);
    if (glass === 2) swarm(X, Y, 320, q * 1.25, 1, 1.5);
  } else if (o.id === 'andromeda') { const q = [16, R * 0.55, R * 1.1][glass]; halo(X, Y, q, q * 0.33, '214,214,240', [0.35, 0.7, 0.75][glass], -0.75); if (glass) halo(X, Y, q * 0.3, q * 0.2, '255,244,222', 0.85, -0.75); }
  else if (o.id === 'nebel') {
    const q = [10, R * 0.34, R * 0.95][glass];
    halo(X, Y, q, q * 0.75, '190,206,216', [0.5, 0.6, 0.55][glass], 0.3);
    if (glass === 2) halo(X + q * 0.2, Y - q * 0.1, q * 0.7, q * 0.3, '200,216,222', 0.55, -0.7);
    for (const [a, b] of glass ? [[0, 0], [4, 3], [-4, 4], [1, 8]] : [[0, 0]]) disc(x, X + a * glass, Y + b * glass, glass === 2 ? 1.9 : 1.5, '#fff');
  }
  x.restore();
  x.strokeStyle = '#2B3157'; x.lineWidth = 2; x.beginPath(); x.arc(X, Y, R, 0, 7); x.stroke();
}

/** The sun behind the moon as seen from the place, north up; the sizes and the gap between both are computed. */
export function drawSun(el: HTMLCanvasElement, p: SnPlace, ms: number): void {
  const c = fit(el);
  if (!c) return;
  const [x, w, h] = c, e = solarEclipse(ms, p.lat, p.lon), wide = w > 800, X = wide ? w * 0.68 : w / 2, Y = h / 2, R = Math.min(h * 0.33, w * 0.27), k = R / e.rs;
  x.fillStyle = '#0E1224'; x.fillRect(0, 0, w, h);
  glow(x, X, Y, R * 2, [[0.45, 'rgba(255,170,70,.38)'], [1, 'rgba(255,170,70,0)']]);
  disc(x, X, Y, R, '#FFB347');
  x.save(); x.beginPath(); x.arc(X, Y, R + 1, 0, 7); x.clip(); disc(x, X - e.dx * k, Y - e.dy * k, e.rm * k, '#10121F'); x.restore();
}
