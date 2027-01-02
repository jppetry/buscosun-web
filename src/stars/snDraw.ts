/** Stargazing — the few drawing helpers the pictures share (`snDrawMap.ts`, `snDrawSky.ts`, `snDrawEye.ts`). */
export type Rgb = readonly [number, number, number];
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as unknown as Rgb;
export const rgb = (c: Rgb, o = 1) => `rgba(${c[0]},${c[1]},${c[2]},${o})`;
/** The same numbers every time, so a picture never jumps between two frames. */
export const rnd = (seed: number) => { let x = seed >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
export const FONT = "'League Spartan',system-ui,sans-serif";

/** Canvas at the size it has on the page, sharp on dense screens. */
export function fit(el: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] | null {
  const w = el.clientWidth, h = el.clientHeight, q = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * q), H = Math.round(h * q), x = el.getContext('2d');
  if (!w || !h || !x) return null;
  if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
  x.setTransform(q, 0, 0, q, 0, 0);
  x.clearRect(0, 0, w, h);
  return [x, w, h];
}
/** A small picture made point by point, to be drawn large. */
export function layer(w: number, h: number, fill: (d: Uint8ClampedArray) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d')!, d = x.createImageData(w, h);
  fill(d.data);
  x.putImageData(d, 0, 0);
  return c;
}
export const disc = (x: CanvasRenderingContext2D, X: number, Y: number, r: number, fill: string) => { x.fillStyle = fill; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); };
export function glow(x: CanvasRenderingContext2D, X: number, Y: number, r: number, stops: readonly (readonly [number, string])[]) {
  const g = x.createRadialGradient(X, Y, 0, X, Y, r);
  for (const [at, c] of stops) g.addColorStop(at, c);
  x.fillStyle = g;
  x.fillRect(X - r, Y - r, 2 * r, 2 * r);
}
/** Disc with its lit share; `wax` = lit on the right. */
export function drawMoon(x: CanvasRenderingContext2D, X: number, Y: number, r: number, m: { ill: number; wax: boolean }, shine: boolean) {
  if (shine) glow(x, X, Y, r * 5, [[0.12, `rgba(255,246,214,${0.15 + 0.4 * m.ill})`], [1, 'rgba(255,246,214,0)']]);
  disc(x, X, Y, r, '#3A3F58');
  x.save(); x.translate(X, Y); if (!m.wax) x.scale(-1, 1);
  const k = 1 - 2 * m.ill;
  x.fillStyle = '#F7F1DD'; x.beginPath(); x.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); x.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); x.fill();
  x.restore();
}
