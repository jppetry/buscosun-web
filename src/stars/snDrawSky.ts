/**
 * Stargazing — the sky over a place, looking in one direction. Stars as faint as town light, moon and twilight allow, constellations,
 * planets, moon, Milky Way and the cloud of three heights. Horizon and houses are drawn, not measured.
 */
import { altAz, mod, precess } from './snAstro';
import { clamp, disc, drawMoon, fit, FONT, glow, layer, mix, rgb, rnd, type Rgb } from './snDraw';
import { limitMag, skyBrightness } from './snDark';
import { dirName, seenAt, SN_OBJECTS, type SnObject } from './snObjects';
import { skyAt, type SnPlace } from './snSky';

/** `public/stars/sky.json` (`scripts/stars/build-stars.mjs`), brightest star first, positions of the year 2000 */
export interface SnStars { stars: [number, number, number, number][]; names: [number, string][]; lines: [string, [number, number][][]][]; figures: [string, string, number, number][] }
let once: Promise<SnStars> | null = null;
export function loadStars(): Promise<SnStars> {
  once ??= fetch('/stars/sky.json').then((r) => { if (!r.ok) throw new Error(`Sternkarte: ${r.status}`); return r.json() as Promise<SnStars>; });
  once.catch(() => { once = null; });
  return once;
}

const RAD = Math.PI / 180;
/** Direction of the view and its width in degrees */
export interface SnLook { az: number; pit: number; fov: number }
export interface SnSkyDraw extends SnLook {
  stars: SnStars; place: SnPlace; ms: number; /** town light as in `snDark.ts` */ city: number;
  lines: boolean; clouds: { lo: number; mi: number; hi: number } | null; focus: string | null; radiant?: [number, number]; /** free corner for the title, px */ title: [number, number] | null;
}
export interface SnHit { o: SnObject; x: number; y: number }

/** Equal-angle picture: circles in the sky stay circles. */
function projector(az0: number, pit: number, R: number, cx: number, cy: number) {
  const sp = Math.sin(pit * RAD), cp = Math.cos(pit * RAD);
  return (alt: number, az: number): [number, number] | null => {
    const ca = Math.cos(alt * RAD), sa = Math.sin(alt * RAD), cd = Math.cos((az - az0) * RAD), c = sp * sa + cp * ca * cd;
    if (c < -0.35) return null;
    const k = 2 * R / (1 + c);
    return [cx + k * ca * Math.sin((az - az0) * RAD), cy - k * (cp * sa - sp * ca * cd)];
  };
}
const NW = 256, NH = 128;
/** Soft noise for the shape of the clouds, seamless from left to right. */
const NOISE = (() => {
  const r = rnd(7), f = new Float32Array(NW * NH);
  for (const [g, a] of [[8, 0.5], [16, 0.27], [32, 0.15], [64, 0.08]]) {
    const gh = g / 2, t = Array.from({ length: g * (gh + 1) }, r), at = (i: number, j: number) => t[(j % (gh + 1)) * g + (i % g)];
    for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
      const u = x / NW * g, v = y / NH * gh, i = u | 0, j = v | 0, q = u - i, k = v - j, s = q * q * (3 - 2 * q), z = k * k * (3 - 2 * k), top = at(i, j) + (at(i + 1, j) - at(i, j)) * s, low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s;
      f[y * NW + x] += a * (top + (low - top) * z);
    }
  }
  const lo = f.reduce((a, b) => Math.min(a, b), 1), hi = f.reduce((a, b) => Math.max(a, b), 0);
  return f.map((v) => clamp((v - lo) / (hi - lo), 0, 1));
})();
/** Soft patches along the plane of the Milky Way, brighter towards its middle and in Cygnus. */
const BAND = (() => {
  const r = rnd(5), s = (d: number) => Math.sin(d * RAD), c = (d: number) => Math.cos(d * RAD), out: [number, number, number, number][] = [];
  for (let l = 0; l < 360; l += 3) for (let k = 0; k < 3; k++) {
    const b = (r() - 0.5) * 13, L = l + r() * 3, dec = Math.asin(s(b) * s(27.13) + c(b) * c(27.13) * c(122.93 - L)) / RAD, ra = mod(192.86 + Math.atan2(c(b) * s(122.93 - L), s(b) * c(27.13) - c(b) * s(27.13) * c(122.93 - L)) / RAD, 360);
    out.push([ra, dec, 0.35 + 0.9 * Math.exp(-(((mod(l + 180, 360) - 180) / 55) ** 2)) + (l > 60 && l < 100 ? 0.45 : 0) - Math.abs(b) * 0.02, 3 + r() * 4]);
  }
  return out;
})();
const starColor = (b: number) => (b < 0 ? '#BFD3FF' : b < 0.35 ? '#E3ECFF' : b < 0.75 ? '#FFF9EE' : b < 1.2 ? '#FFE6BF' : '#FFC999');

export function drawSky(el: HTMLCanvasElement, a: SnSkyDraw): SnHit[] {
  const c0 = fit(el);
  if (!c0) return [];
  const [x, w, h] = c0, { ms, place: p } = a, s = skyAt(p.lat, p.lon, ms), R = w / 2 / (2 * Math.tan(a.fov / 4 * RAD)), pr = projector(a.az, a.pit, R, w / 2, h / 2);
  const lim = limitMag(skyBrightness({ city: a.city, moonAlt: s.moon, ill: s.m.ill, sunAlt: s.sun })), town = clamp(((22 - (22 - 2.5 * Math.log10(1.2 + 0.014 * a.city))) / 2.5 - 0.114) / 1.55, 0, 1), day = clamp((s.sun + 17) / 17, 0, 1);
  const top = mix(mix([7, 10, 30], [24, 28, 58], town), [38, 74, 140], day ** 1.4), bot = mix(mix([20, 26, 62], [120, 84, 70], town), [226, 150, 104], day ** 1.1), hz = pr(0, a.az), hy = hz ? hz[1] : h;
  const sky = x.createLinearGradient(0, Math.min(0, hy - h * 1.1), 0, Math.max(hy, h * 0.5));
  sky.addColorStop(0, rgb(top)); sky.addColorStop(0.62, rgb(mix(top, bot, 0.25))); sky.addColorStop(1, rgb(bot));
  x.fillStyle = sky; x.fillRect(0, 0, w, h);
  const put = (ra: number, dec: number): [number, number, number] | null => { const q = precess(ra, dec, ms), [al, az] = altAz(q.ra, q.dec, s.lst, p.lat); if (al < -3) return null; const r = pr(al, az); return r && [r[0], r[1], al]; };
  const inb = <T extends readonly number[]>(q: T | null, m = 20): q is T => !!q && q[0] > -m && q[0] < w + m && q[1] > -m && q[1] < h + m;

  const band = clamp((lim - 4.9) / 1.5, 0, 1);
  if (band > 0) {
    const f = 8, mc = document.createElement('canvas'), y = mc.getContext('2d')!;
    mc.width = Math.ceil(w / f); mc.height = Math.ceil(h / f);
    for (const [ra, dec, al, wide] of BAND) { const q = put(ra, dec); if (inb(q, 90)) glow(y, q[0] / f, q[1] / f, R * wide * RAD * 1.7 / f, [[0, `rgba(176,186,236,${Math.max(0, 0.13 * band * al)})`], [1, 'rgba(176,186,236,0)']]); }
    x.globalAlpha = 0.8; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.filter = 'blur(9px)'; x.drawImage(mc, -12, -12, w + 24, h + 24); x.filter = 'none'; x.globalAlpha = 1;
  }
  const con = a.focus ? SN_OBJECTS.find((o) => o.id === a.focus)?.con ?? [] : [];
  if (a.lines || con.length) for (const [id, parts] of a.stars.lines) {
    const on = con.includes(id);
    if (!on && !a.lines) continue;
    x.strokeStyle = on ? 'rgba(255,214,120,.95)' : 'rgba(150,172,240,.34)'; x.lineWidth = on ? 1.8 : 1; x.beginPath();
    for (const part of parts) { let pen = false; for (const [ra, dec] of part) { const q = put(ra, dec); if (!inb(q, 260)) { pen = false; continue; } if (pen) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); pen = true; } }
    x.stroke();
  }
  const sc = clamp(w / 900, 0.82, 1.15) * clamp(95 / a.fov, 0.9, 1.5);
  for (const [ra, dec, mag, bv] of a.stars.stars) {
    if (mag > lim) break;
    const q = put(ra, dec);
    if (!inb(q)) continue;
    const r = Math.max(0.75, (3.5 - 0.53 * mag) * sc * 0.78);
    x.globalAlpha = clamp((lim - mag) * 0.6 + 0.35, 0, 1) * clamp(q[2] / 12, 0.25, 1);
    disc(x, q[0], q[1], r, starColor(bv));
    if (mag < 1.3) glow(x, q[0], q[1], r * 4.5, [[0, 'rgba(210,224,255,.5)'], [1, 'rgba(210,224,255,0)']]);
  }
  x.globalAlpha = 1;
  if (a.radiant) {
    const q = put(...a.radiant) ?? [w * 0.3, h * 0.2], r = rnd(21);
    for (let i = 0; i < 9; i++) {
      const an = r() * 6.28, d = 90 + r() * Math.min(w, h) * 0.5, e = d + 40 + r() * 90, ux = Math.cos(an), uy = Math.sin(an), g = x.createLinearGradient(q[0] + ux * d, q[1] + uy * d, q[0] + ux * e, q[1] + uy * e);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.95)');
      x.strokeStyle = g; x.lineWidth = 1.7; x.beginPath(); x.moveTo(q[0] + ux * d, q[1] + uy * d); x.lineTo(q[0] + ux * e, q[1] + uy * e); x.stroke();
    }
  }
  const all: (SnHit & { seen: boolean; mag: number })[] = [];
  for (const o of SN_OBJECTS) {
    const at = seenAt(o, p, ms, lim);
    if (at.alt < -1) continue;
    const q = pr(at.alt, at.az);
    if (!inb(q, 30)) continue;
    const [X, Y] = q;
    if (o.id === 'mond') drawMoon(x, X, Y, clamp(11 * sc, 10, 17), s.m, true);
    else if (o.planet && at.ok) { const r = Math.max(1.6, (4.6 - 0.68 * at.mag) * sc * 0.66); glow(x, X, Y, r * 5, [[0, o.color], [0.16, o.color], [0.24, `${o.color}66`], [1, `${o.color}00`]]); }
    else if (!o.con && o.tool === 'Fernglas' && at.ok) glow(x, X, Y, 9, [[0, `${o.color}AA`], [1, `${o.color}00`]]);
    all.push({ o, x: X, y: Y, seen: at.ok || o.id === 'mond', mag: at.mag });
  }
  if (a.clouds) {
    const { lo, mi, hi } = a.clouds, low = 1 - (1 - lo) * (1 - mi), tint: Rgb = mix(mix([62, 68, 98], [150, 112, 92], town), [168, 164, 178], day), shift = Math.floor(ms / 900_000) % NW;
    const veil = layer(NW, NH, (d) => {
      for (let y = 0; y < NH; y++) for (let i = 0; i < NW; i++) {
        const n = NOISE[y * NW + (i + shift * 2) % NW], m = NOISE[(y * 2 + 37) % NH * NW + ((i >> 1) + shift) % NW], A = low <= 0.02 ? 0 : clamp((n - (1 - low * 1.16)) / 0.2 + 0.5 * low, 0, 1) * 0.95, B = clamp((m - (1 - hi)) / 0.5, 0, 1) * 0.38, t = 0.78 + 0.34 * n, k = (y * NW + i) * 4;
        d[k] = tint[0] * t; d[k + 1] = tint[1] * t; d[k + 2] = tint[2] * t; d[k + 3] = 255 * (1 - (1 - A) * (1 - B));
      }
    });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(veil, -w * 0.05, -h * 0.08, w * 1.1, Math.max(hy, h * 0.7) + h * 0.1);
  }

  // names: what is chosen first, then the brightest; none over another, none under the title
  x.textAlign = 'center'; x.lineJoin = 'round';
  const label = (t: string, X: number, Y: number, color: string, big: boolean) => { x.font = `${big ? '600 15px' : '500 13px'} ${FONT}`; x.lineWidth = 3.5; x.strokeStyle = 'rgba(8,11,30,.75)'; x.strokeText(t, X, Y); x.fillStyle = color; x.fillText(t, X, Y); };
  const taken: [number, number, number, number][] = a.title ? [[a.title[0] / 2, h - a.title[1] / 2, a.title[0] / 2, a.title[1] / 2]] : [];
  const free = (X: number, Y: number, t: string) => { const W = t.length * 3.9 + 4; if (X - W < 2 || X + W > w - 2 || taken.some((o) => Math.abs(o[0] - X) < o[2] + W && Math.abs(o[1] - Y) < o[3])) return false; taken.push([X, Y, W, 16]); return true; };
  const veil = a.clouds ? clamp((1 - a.clouds.lo) * (1 - a.clouds.mi) * (1 - 0.55 * a.clouds.hi) * 1.3 + 0.25, 0.35, 1) : 1;
  for (const t of [...all].sort((m, n) => Number(n.o.id === a.focus) - Number(m.o.id === a.focus) || m.mag - n.mag)) {
    const on = t.o.id === a.focus, Y = t.y + (t.o.con || t.o.id === 'milchstrasse' ? 0 : on ? 42 : 25);
    if ((!t.seen && !on) || (t.o.con && !a.lines && !on) || (t.o.id === 'milchstrasse' && band < 0.2) || Y < 14 || t.y > hy + 6 || !free(t.x, Y, t.o.name)) continue;
    x.globalAlpha = on ? 1 : veil; label(t.o.name, t.x, Y, on ? '#FFD978' : '#fff', on || !!t.o.planet);
  }
  if (a.lines) {
    const own = SN_OBJECTS.map((o) => o.name), figures = SN_OBJECTS.flatMap((o) => (o.con?.length === 1 ? o.con : []));
    x.globalAlpha = 0.8 * veil;
    for (const [i, t] of a.stars.names) { const [ra, dec, mag] = a.stars.stars[i]; if (mag > lim || own.includes(t)) continue; const q = put(ra, dec); if (inb(q, 0) && q[2] > 4 && free(q[0], q[1] - 11, t)) label(t, q[0], q[1] - 11, '#C9D6FF', false); }
    x.globalAlpha = 0.62 * veil;
    for (const [id, t, ra, dec] of a.stars.figures) { if (figures.includes(id)) continue; const q = put(ra, dec); if (inb(q, -10) && q[2] > 6 && free(q[0], q[1], t)) label(t, q[0], q[1], '#9DB0EE', false); }
  }
  x.globalAlpha = 1;
  const F = all.find((t) => t.o.id === a.focus);
  if (F && !F.o.con && F.o.id !== 'milchstrasse') { x.strokeStyle = '#FFD978'; x.lineWidth = 2; x.beginPath(); x.arc(F.x, F.y, F.o.id === 'mond' ? 24 : 17, 0, 7); x.stroke(); }

  // drawn horizon, houses where there is town light
  const ridge = (z: number) => 1.1 + 0.7 * Math.sin(z * RAD * 3 + p.lat) + 0.5 * Math.sin(z * RAD * 7 + 1) + 0.25 * Math.sin(z * RAD * 17 + 2), wide = Math.min(170, a.fov);
  x.beginPath();
  let first = true;
  for (let d = -wide; d <= wide; d++) { const q = pr(Math.max(0.2, ridge(a.az + d)), a.az + d); if (!q) continue; if (first) x.moveTo(q[0], q[1]); else x.lineTo(q[0], q[1]); first = false; }
  x.lineTo(w + 900, h + 900); x.lineTo(-900, h + 900); x.closePath(); x.fillStyle = rgb(mix([5, 7, 18], [28, 34, 52], day)); x.fill();
  if (town > 0.3) {
    const bw = R * 1.6 * RAD, wall = rgb(mix([7, 9, 22], [30, 36, 54], day));
    // every house keeps its direction, so the row turns with the view
    for (let k = Math.ceil((a.az - wide) / 1.5); k * 1.5 < a.az + wide; k++) {
      const q = pr(0.1, k * 1.5), r = rnd(mod(k, 240) * 7919 + 13), bh = (5 + (r(), r()) * 24) * (w / 1100 + 0.4);
      if (!q) continue;
      x.fillStyle = wall; x.fillRect(q[0], q[1] - bh, bw, bh + 14);
      if (day < 0.8) for (let i = 0; i < 3; i++) { const u = r(), v = r(); if (r() > 0.35) { x.fillStyle = 'rgba(255,206,120,.85)'; x.fillRect(q[0] + 2 + u * (bw - 5), q[1] - bh + 3 + v * Math.max(1, bh - 5), 1.7, 1.7); } }
    }
  }
  x.font = `600 14px ${FONT}`; x.fillStyle = '#E8ECFF';
  for (let k = 0; k < 8; k++) { const q = pr(-2.6, k * 45); if (q && q[0] > 34 && q[0] < w - 34 && Math.abs(mod(k * 45 - a.az + 180, 360) - 180) < 80) x.fillText(dirName(k * 45), q[0], Math.min(h - 10, q[1] + 12)); }
  return all.filter((t) => t.seen || t.o.id === a.focus);
}
