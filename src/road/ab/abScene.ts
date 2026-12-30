/**
 * Autobahn page — the view through the windscreen: the road at a kilometre of the trip with the light of that hour, rain, snow,
 * fog, wetness, forest, hills, roadworks, queues, signs. A drawing from data, not a photograph; flat canvas, no WebGL.
 */
import { abShort, clamp, type LonLat } from './abNet';
import { abIsLive, abSpot, type AbDay, type AbEvent, type AbTrip } from './abTrip';
import { AB_PATCH, type AbIcon } from './abSay';
import type { AbWx } from './abWeather';
import { AB_FONT, fit, glyph, type G } from './abDraw';

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (a: Rgb): string => `rgb(${Math.round(a[0])},${Math.round(a[1])},${Math.round(a[2])})`;
interface Look { top: Rgb; hor: Rgb; land: Rgb; land2: Rgb; road: Rgb; tree: Rgb; line: Rgb }
const look = (top: string, hor: string, land: string, land2: string, road: string, tree: string, line: string): Look => ({ top: hex(top), hor: hex(hor), land: hex(land), land2: hex(land2), road: hex(road), tree: hex(tree), line: hex(line) });
const DAY = look('#5E9BD3', '#DCE8EE', '#8C9A62', '#7F8D58', '#77757A', '#3F5C3C', '#FFFFFF');
const GREY = look('#8795A3', '#CDD3D6', '#7E8660', '#737B57', '#66666C', '#3B4F3C', '#F2F2F0');
const NIGHT = look('#0D1830', '#3B5273', '#1E2B2C', '#1A2628', '#34373F', '#101B20', '#E4E7EA');
const WHITE = hex('#FFFFFF'), RED = hex('#D22B1F');

/** Height of the sun in degrees. */
export function sunHeight(ms: number, p: LonLat): number {
  const d = new Date(ms), n = (ms - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5, dc = -0.4093 * Math.cos((2 * Math.PI * (n + 10)) / 365);
  const ha = ((d.getUTCHours() + d.getUTCMinutes() / 60 + p[0] / 15 - 12) * Math.PI) / 12, la = (p[1] * Math.PI) / 180;
  return Math.asin(Math.sin(la) * Math.sin(dc) + Math.cos(la) * Math.cos(dc) * Math.cos(ha)) * 57.3;
}
const rnd = (n: number): number => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export interface AbSign { r: number; led?: AbIcon; name?: string; big?: boolean }
/** Blue name boards at the junctions, light boards one kilometre before anything that matters. */
export function abSigns(t: AbTrip, d: AbDay): AbSign[] {
  const out: AbSign[] = [];
  let last = -9;
  for (const l of t.legs) {
    const lo = Math.min(l.a, l.b), hi = Math.max(l.a, l.b), j = t.net.c[l.c].j;
    for (const [k, n] of l.dir > 0 ? j : [...j].reverse()) {
      const r = l.r + Math.abs(k - l.a);
      if (k < lo || k > hi || r - last < 3.5) continue;
      last = r; out.push({ r, name: abShort(n), big: /kreuz|dreieck/i.test(n) });
    }
  }
  for (const e of d.ev) if (e.k === 'zu' || abIsLive(e.k)) out.push({ r: Math.max(0.6, e.r0 - 1), led: e.k as AbIcon });
  for (const p of d.patches) out.push({ r: Math.max(0.6, p.r0 - 1), led: AB_PATCH[p.g][0] });
  return out;
}

/** Metres of road per kilometre of the trip in the picture: the drive is a summary, not real time. */
const VM = 40, DZ = 5, N = 96;
interface Row { z: number; k: number; X: number; Y: number; s: number; f: number; i: number }

export interface SceneIn { trip: AbTrip; day: AbDay; signs: readonly AbSign[]; at: number; cur: AbWx; tm: number; still: boolean }
export function drawScene(cv: HTMLCanvasElement, { trip, day: D, signs, at: km, cur, tm, still }: SceneIn): void {
  const box = fit(cv, 1.5), S = trip.S;
  if (!box || !S.length) return;
  const [g, w, h] = box, LEN = trip.len;
  const sam = (k: number, f: 'forest' | 'h'): number => { const q = clamp(k, 0, S.length - 1.001), i = Math.floor(q), t = q - i; return S[i][f] * (1 - t) + S[i + 1][f] * t; };
  const brg = (k: number): number => { const i = clamp(Math.floor(k), 0, S.length - 2), t = clamp(k - i, 0, 1); return S[i].br + wrap(S[i + 1].br - S[i].br) * t; };
  const hgt = (k: number): number => (sam(k - 1.5, 'h') + sam(k, 'h') + sam(k + 1.5, 'h')) / 3;

  const ms = D.at(km), el = sunHeight(ms, S[clamp(Math.round(km), 0, S.length - 1)].p), light = clamp((el + 7) / 12, 0, 1);
  const wet = cur.s === 'wet' || cur.s === 'heavy', sno = cur.s === 'snow', rr = cur.rr ?? 0, grey = clamp((cur.pp ?? 0) / 60 + (rr > 0.1 ? 0.5 : 0), 0, 1);
  const P = {} as Look;
  for (const c of Object.keys(DAY) as Array<keyof Look>) P[c] = mix(NIGHT[c], mix(DAY[c], GREY[c], grey), light);
  if (light > 0.1 && light < 0.75) P.hor = mix(P.hor, hex('#E59A62'), 0.55 * (1 - grey * 0.7));
  if (sno) { P.land = mix(P.land, mix(hex('#5F7186'), hex('#F3F6F8'), light), 0.85); P.land2 = mix(P.land, hex('#B9C6D0'), 0.15); P.road = mix(P.road, mix(hex('#71809A'), hex('#E6EBEF'), light), 0.5); }
  if (wet) P.road = mix(P.road, mix(hex('#2C4364'), hex('#5C7C9E'), light), 0.6);
  if (cur.s === 'ice') P.road = mix(P.road, mix(hex('#6E6FA0'), hex('#B9BEE2'), light), 0.55);
  const fog = cur.vs == null ? 0 : clamp((4 - cur.vs) / 4, 0, 0.93), hz = h * 0.47, F = Math.min(w * 0.62, h * 1.25), camH = 2.9, camX = 1.9, b0 = brg(km), h0 = hgt(km);
  const far = mix(P.hor, light > 0.5 ? hex('#D9DEE0') : hex('#5A6A80'), fog);

  // sky
  let gr = g.createLinearGradient(0, 0, 0, hz + 20);
  gr.addColorStop(0, rgb(mix(P.top, far, fog))); gr.addColorStop(1, rgb(far)); g.fillStyle = gr; g.fillRect(0, 0, w, hz + 30);
  if (light < 0.35 && grey < 0.5 && fog < 0.3) for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + rnd(i) * 0.5})`; g.fillRect(rnd(i + 50) * w, rnd(i + 90) * hz * 0.8, 1.3, 1.3); }
  if (el > 0 && grey < 0.5) {
    const d = new Date(ms), x = w / 2 + wrap(Math.PI * (1 + (d.getUTCHours() + d.getUTCMinutes() / 60 - 11.3) / 12) - b0) * w * 0.6, y = hz - el * h * 0.018;
    gr = g.createRadialGradient(x, y, 2, x, y, h * 0.3); gr.addColorStop(0, '#fffbe8'); gr.addColorStop(0.12, '#fff0c0c0'); gr.addColorStop(1, '#fff0c000'); g.fillStyle = gr; g.fillRect(0, 0, w, hz);
  }
  for (const [a, s, o] of [[0.045, 0.7, 0.35], [0.028, 1.3, 0.6]]) {
    g.fillStyle = rgb(mix(far, P.tree, o * (1 - fog))); g.beginPath(); g.moveTo(0, hz + 12);
    for (let x = 0; x <= w; x += 8) { const u = (x / w) * s * 6 + b0 * 4 * s; g.lineTo(x, hz - h * a * (1.1 + Math.sin(u) + 0.5 * Math.sin(u * 2.3 + 1))); }
    g.lineTo(w, hz + 12); g.fill();
  }
  g.fillStyle = rgb(mix(P.land, far, 0.8)); g.fillRect(0, hz, w, h - hz);

  // the road as rows from far to near
  const V0 = km * VM, off = V0 % DZ, Q: Row[] = [];
  let x = 0;
  for (let n = 0; n <= N; n++) {
    const z = Math.max(1.7, n * DZ - off + (n ? 0 : 1.7 + off)), k = km + z / VM;
    if (n) x += Math.tan(clamp(wrap(brg(k) - b0), -1, 1) * 0.5) * DZ * 0.55;
    const y = clamp((hgt(k) - h0) * 0.09, -14, 16), s = F / z;
    Q.push({ z, k, X: w / 2 + (x - camX) * s, Y: hz + (camH - y) * s, s, f: clamp((z / (N * DZ)) * (1 - fog) + fog * (1 - Math.exp(-z / (18 + (1 - fog) * 300))) * 1.05, 0, 1), i: Math.floor((V0 + z) / DZ) });
  }
  const quad = (a: Row, b: Row, x0: number, x1: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(a.X + x0 * a.s, a.Y + 0.6); g.lineTo(a.X + x1 * a.s, a.Y + 0.6); g.lineTo(b.X + x1 * b.s, b.Y); g.lineTo(b.X + x0 * b.s, b.Y); g.fill(); };
  const rowOf = (r: number) => Math.floor((r * VM) / DZ), boards = new Map<number, AbSign[]>();
  for (const s of signs) { const i = rowOf(s.r), a = boards.get(i); if (a) a.push(s); else boards.set(i, [s]); }
  // Only what lies in the picture: the rows look 12 km ahead.
  const near = D.ev.filter((e) => e.r1 >= km - 1 && e.r0 <= km + (N * DZ) / VM + 1), works = near.filter((e) => e.k === 'bau' || e.k === 'tag'), jams = near.filter((e) => e.k === 'stau');
  const barrier = new Map(near.filter((e) => e.k === 'zu').map((e): [number, AbEvent] => [rowOf(e.r0), e])), stuck = new Map(near.filter((e) => e.k === 'hin' || e.k === 'unfall').map((e): [number, AbEvent] => [rowOf(e.r0 * 0.6 + e.r1 * 0.4), e]));
  const within = (a: AbEvent[], k: number) => a.some((e) => k >= e.r0 && k <= e.r1);
  for (let n = N; n > 0; n--) {
    const a = Q[n - 1], b = Q[n];
    if (b.k > LEN + 10) continue;
    const c = (q: Rgb) => rgb(mix(q, far, b.f)), { s, X, Y } = b;
    if (Y <= a.Y + 1) {
      g.fillStyle = c(a.i % 6 < 3 ? P.land : P.land2); g.fillRect(0, Y, w, a.Y - Y + 1.5);
      quad(a, b, -18, -7.6, c(P.road)); quad(a, b, -5.3, 6.6, c(P.road));
      const bau = within(works, a.k), ln = bau ? mix(hex('#F2B51E'), P.road, 0.1) : P.line;
      quad(a, b, -3.95, -3.79, c(ln)); quad(a, b, 3.85, 4.04, c(ln));
      if (a.i % 4 < 2) { quad(a, b, -0.07, 0.07, c(ln)); quad(a, b, -12.9, -12.76, c(P.line)); }
      quad(a, b, -8.9, -8.75, c(P.line));
      if (sno) { quad(a, b, 4.2, 6.6, c(mix(P.land, P.road, 0.1))); quad(a, b, -1, -0.4, c(mix(P.land, P.road, 0.4))); }
      g.strokeStyle = c(mix(hex('#B9BEC4'), NIGHT.road, 0.55 * (1 - light))); g.lineWidth = Math.max(0.5, 0.17 * s);
      for (const r of [-6.4, 7.6]) { g.beginPath(); g.moveTo(a.X + r * a.s, a.Y - 0.75 * a.s); g.lineTo(X + r * s, Y - 0.75 * s); g.stroke(); }
      if (bau && a.i % 2 === 0) {
        const bx = X + 4.7 * s, bh = 1.15 * s, bw = 0.34 * s;
        for (let j = 0; j < 5; j++) { g.fillStyle = c(j % 2 ? WHITE : RED); g.fillRect(bx, Y - bh + (j * bh) / 5, bw, bh / 5 + 0.4); }
        if (a.i % 4 === 0) { g.fillStyle = `rgba(255,190,40,${1 - b.f})`; g.beginPath(); g.arc(bx + bw / 2, Y - bh * 1.15, Math.max(0.6, 0.16 * s), 0, 7); g.fill(); }
      }
    }
    const fo = sam(a.k, 'forest') / 100;
    for (const sd of [-1, 1]) {
      if (rnd(a.i * 2 + sd) > fo * 1.3 + 0.04) continue;
      const tx = X + ((sd < 0 ? -21 : 10) + sd * rnd(a.i + 7 * sd) * 16) * s, th = 5 + rnd(a.i * 3 + sd) * 5;
      if (tx < -90 || tx > w + 90) continue;
      g.fillStyle = c(mix(P.tree, P.land, rnd(a.i) * 0.25)); g.beginPath();
      if (rnd(a.i * 5) < 0.6) { g.moveTo(tx - 1.7 * s, Y - 0.8 * s); g.lineTo(tx, Y - th * s); g.lineTo(tx + 1.7 * s, Y - 0.8 * s); } else g.ellipse(tx, Y - th * 0.62 * s, 2.1 * s, th * 0.38 * s, 0, 0, 7);
      g.fill(); g.fillRect(tx - 0.18 * s, Y - 1.5 * s, 0.36 * s, 1.5 * s);
    }
    if (a.i % 2 === 0 && b.z > 9 && within(jams, b.k)) { car(g, b, -1.9, c, rnd(a.i), light); if (rnd(a.i) > 0.2) car(g, b, 1.9, c, rnd(a.i + 3), light); }
    if (barrier.has(a.i)) { for (let j = 0; j < 9; j++) { g.fillStyle = c(j % 2 ? WHITE : RED); g.fillRect(X + (-4 + j * 1.15) * s, Y - 1.3 * s, 1.15 * s, 0.42 * s); } glyph(g, 'zu', X, Y - 2.3 * s, 0.9 * s); }
    const broken = stuck.get(a.i);
    if (broken && b.z > 6) {
      if ((broken.e ?? []).some((t) => /Lkw/.test(t))) truck(g, b, 3.1, c, still || Math.floor(tm / 450) % 2 === 0);
      else { const tri = (r: number, y0: number, y1: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(X + 1.9 * s, Y - y0 * s); g.lineTo(X + (1.9 + r) * s, Y - y1 * s); g.lineTo(X + (1.9 - r) * s, Y - y1 * s); g.fill(); }; tri(1.1, 1.9, 0, '#D22B1F'); tri(0.6, 1.3, 0.28, '#fff'); }
    }
    for (const sign of boards.get(a.i) ?? []) if (b.z >= 7) board(g, b, sign, c);
  }

  if (light < 0.6) {
    gr = g.createRadialGradient(w / 2, h * 1.02, 10, w / 2, h * 0.92, h * 0.62); gr.addColorStop(0, `rgba(255,240,205,${0.34 * (1 - light)})`); gr.addColorStop(1, 'rgba(255,240,205,0)');
    g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(0, hz, w, h - hz); g.globalCompositeOperation = 'source-over';
  }
  if (rr >= 0.1 || sno) {
    const flakes = (cur.sn ?? 0) >= 50, n = Math.round((clamp(40 + rr * 70, 40, 260) * w) / 900), t = still ? 0 : tm / 1000;
    g.strokeStyle = light > 0.5 ? 'rgba(235,243,250,.6)' : 'rgba(190,212,235,.42)'; g.fillStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.2; g.beginPath();
    for (let i = 0; i < n; i++) {
      const an = rnd(i) * 6.283, q = (rnd(i + 9) + t * (flakes ? 0.35 : 1.3)) % 1, r = (0.08 + q * q) * Math.max(w, h) * 0.75, px = w / 2 + Math.cos(an) * r, py = hz + Math.sin(an) * r * 0.8, l = 8 + q * 26;
      g.moveTo(px, py);
      if (flakes) g.arc(px, py, 0.8 + q * 2.4, 0, 7); else g.lineTo(px + Math.cos(an) * l * 0.6, py + Math.sin(an) * l * 0.5 + l * 0.4);
    }
    if (flakes) g.fill(); else g.stroke();
  }
  g.fillStyle = '#14161A'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.955); g.quadraticCurveTo(w / 2, h * 0.895, w, h * 0.955); g.lineTo(w, h); g.fill();
}

type Tint = (q: Rgb) => string;
function board(g: G, b: Row, sign: AbSign, c: Tint): void {
  const { s, X, Y } = b;
  g.globalAlpha = clamp(1 - b.f * 1.05, 0, 1); g.fillStyle = c(hex('#8A8F96'));
  if (sign.led || sign.big) { g.fillRect(X - 5.4 * s, Y - 7.2 * s, 0.3 * s, 7.2 * s); g.fillRect(X + 7 * s, Y - 7.2 * s, 0.3 * s, 7.2 * s); g.fillRect(X - 5.4 * s, Y - 7.3 * s, 12.7 * s, 0.35 * s); }
  if (sign.led) for (const x of [-1.9, 1.9]) { g.fillStyle = '#0C0D0F'; g.fillRect(X + (x - 1.25) * s, Y - 7.7 * s, 2.5 * s, 2.5 * s); glyph(g, sign.led, X + x * s, Y - 6.45 * s, 1.05 * s); }
  else if (sign.name) {
    const z = sign.big ? 1.05 : 0.85, W = Math.max(4, sign.name.length * 0.52 * z + 1), H = (sign.big ? 2 : 1.7) * s, bx = sign.big ? X + (0.9 - W / 2) * s : X + 7.8 * s, by = Y - (sign.big ? 8 : 4.3) * s;
    if (!sign.big) { g.fillRect(bx + 0.5 * s, by, 0.2 * s, 4.3 * s); g.fillRect(bx + (W - 0.7) * s, by, 0.2 * s, 4.3 * s); }
    g.fillStyle = '#fff'; g.fillRect(bx - 0.1 * s, by - 0.1 * s, (W + 0.2) * s, H + 0.2 * s); g.fillStyle = '#1D50A0'; g.fillRect(bx, by, W * s, H);
    if (z * s > 5) { g.fillStyle = '#fff'; g.font = `600 ${z * s}px ${AB_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sign.name, bx + (W * s) / 2, by + H * 0.55, (W - 0.5) * s); g.textBaseline = 'alphabetic'; }
  }
  g.globalAlpha = 1;
}
function car(g: G, b: Row, x: number, c: Tint, r: number, light: number): void {
  const s = b.s, X = b.X + x * s, Y = b.Y;
  g.fillStyle = c(mix([hex('#6B7078'), hex('#A8ADB3'), hex('#2F3A4C'), hex('#7A3A32')][Math.floor(r * 4)], [0, 0, 0], 0.5 * (1 - light)));
  g.beginPath(); g.roundRect(X - 0.95 * s, Y - s, 1.9 * s, 0.85 * s, 0.2 * s); g.roundRect(X - 0.75 * s, Y - 1.5 * s, 1.5 * s, 0.6 * s, 0.2 * s); g.fill();
  g.fillStyle = '#FF3B24'; g.fillRect(X - 0.9 * s, Y - 0.8 * s, 0.42 * s, 0.24 * s); g.fillRect(X + 0.48 * s, Y - 0.8 * s, 0.42 * s, 0.24 * s);
  if (s > 1) { g.fillStyle = 'rgba(255,60,36,.25)'; g.beginPath(); g.arc(X - 0.7 * s, Y - 0.7 * s, 0.5 * s, 0, 7); g.arc(X + 0.7 * s, Y - 0.7 * s, 0.5 * s, 0, 7); g.fill(); }
}
function truck(g: G, b: Row, x: number, c: Tint, on: boolean): void {
  const s = b.s, X = b.X + x * s, Y = b.Y;
  g.fillStyle = c(hex('#D9D6CC')); g.fillRect(X - 1.25 * s, Y - 3.9 * s, 2.5 * s, 3.3 * s); g.fillStyle = '#25282d'; g.fillRect(X - 1.25 * s, Y - 0.6 * s, 2.5 * s, 0.4 * s);
  if (on) { g.fillStyle = '#FFB020'; g.fillRect(X - 1.2 * s, Y - 0.95 * s, 0.4 * s, 0.3 * s); g.fillRect(X + 0.8 * s, Y - 0.95 * s, 0.4 * s, 0.3 * s); }
  g.fillStyle = '#D22B1F'; g.fillRect(X - 1.2 * s, Y - 0.55 * s, 0.35 * s, 0.2 * s); g.fillRect(X + 0.85 * s, Y - 0.55 * s, 0.35 * s, 0.2 * s);
}
/** The road and hour under the car, for the HUD: where the scene stands. */
export const abHere = (t: AbTrip, r: number): { road: string; id: string; seg: string | null } => { const s = abSpot(t, r), c = t.net.c[s.c]; return { road: c.road, id: c.id, seg: c.seg.find((x) => s.k >= x[0] && s.k <= x[1])?.[4] ?? null }; };
