/**
 * Autobahn page — the pictures of the levels: a motorway as a height profile with its measuring points as posts, a segment from
 * above, a measuring point as a cut through mast and road, its distance to freezing, and 24 h measured + 48 h computed.
 * The SVG pictures are strings; every text in them goes through `esc`.
 */
import { conditionText, visText } from '../roadView';
import { clamp, kmPoint, abShort, type LonLat } from './abNet';
import { AB_COLOR, AB_FONT, fit, glyph } from './abDraw';
import { AB_PATCH, abTime, type AbIcon } from './abSay';
import { sunHeight } from './abScene';
import { AB_LOUD, abCelsius as deg, abClsState, abFcAt, abNamed, abSegWx, abTempColor as tcol, abVal as num, abWindFrom, type AbModel, type AbMotorway, type AbPoint, type AbSeg } from './abRoads';
import { AB_HAZARDS, abWxAt, type AbHazard } from './abWeather';

const HR = 3_600_000;
const FONT = AB_FONT.replace(/'/g, '');
const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Colour of a road state on paper; a stretch without data gets the neutral one. */
export const abPaper = (s: string): string => AB_COLOR[s as 'dry'] ?? '#B9B09B';
/** The last 24 hours of a point in half hours, oldest first; `end` = time of the last value. */
export interface AbRing { end: number; rs: Array<number | null>; ta: Array<number | null>; td: Array<number | null>; k: string }

/** A motorway from end to end: the hills it crosses, the road in its state, the measuring points as posts with their value. */
export function drawProfile(cv: HTMLCanvasElement, box: HTMLElement, M: AbModel, road: AbMotorway, back: boolean, hot: AbSeg | null): (x: number, y: number) => { st?: AbPoint; seg?: AbSeg } {
  cv.style.width = `${Math.max(box.clientWidth, box.clientWidth < 700 ? road.len * 2.6 + 60 : 0)}px`;
  const f = fit(cv);
  if (!f) return () => ({});
  const [g, w, h] = f, x0 = 26, W = w - 52, X = (r: number) => x0 + ((back ? road.len - r : r) / road.len) * W, top = 128, base = h - 74;
  const pts: Array<[number, number]> = [];
  for (const s of road.seg) pts.push([(s.r0 + s.r1) / 2, s.c.seg[s.i][3]]);
  for (const s of road.st) if (s.h != null) pts.push([s.r, s.h]);
  pts.sort((a, b) => a[0] - b[0]);
  const raw = (r: number) => { let i = pts.findIndex((p) => p[0] >= r); if (i < 0) return pts[pts.length - 1]?.[1] ?? 0; if (!i) return pts[0][1]; const [a, b] = [pts[i - 1], pts[i]], t = (r - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t); };
  const hs = Array.from({ length: Math.ceil(road.len) + 1 }, (_, r) => (raw(r - 3) + raw(r) * 2 + raw(r + 3)) / 4), lo = Math.min(...hs), hi = Math.max(...hs, lo + 250), Y = (r: number) => { const q = clamp(r, 0, hs.length - 1.001), i = Math.floor(q); return base - (((hs[i] + (hs[i + 1] - hs[i]) * (q - i)) - lo) / (hi - lo)) * (base - top); };
  g.fillStyle = '#C9D3C6'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 6) g.lineTo(x, base - 46 - Math.sin(x / 90) * 16 - Math.sin(x / 37 + 2) * 6); g.lineTo(w, h); g.fill();
  g.fillStyle = '#A9B184'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, Y(back ? road.len : 0)); for (let r = 0; r <= road.len; r++) { const q = back ? road.len - r : r; g.lineTo(X(q), Y(q) + 4); } g.lineTo(w, Y(back ? 0 : road.len)); g.lineTo(w, h); g.fill();
  g.fillStyle = '#F5F1E8'; g.fillRect(0, h - 44, w, 44);
  g.lineCap = 'butt'; g.lineJoin = 'round';
  for (const { c, r0 } of road.cs) {
    const line = (a: number, b: number) => { g.beginPath(); for (let k = a; k <= b + 0.01; k += 0.5) (k === a ? g.moveTo : g.lineTo).call(g, X(r0 + Math.min(k, b)), Y(r0 + Math.min(k, b))); g.stroke(); };
    g.strokeStyle = '#fff'; g.lineWidth = 15; line(0, c.len);
    for (let k = 0; k < c.len; k += 2) { const s = abWxAt(c, M.wx(c.id), Math.min(c.len, k + 1), M.now, M.now).s; g.strokeStyle = abPaper(s); g.lineWidth = 11; line(k, Math.min(c.len, k + 2.1)); }
    g.strokeStyle = '#ffffffc0'; g.lineWidth = 1.4; g.setLineDash([8, 8]); line(0, c.len); g.setLineDash([]);
  }
  for (const m of road.msg) if (m.k === 'zu' || m.k === 'stau') { // Beside the road, so that its weather stays visible.
    g.strokeStyle = '#C8261C'; g.lineWidth = 4; g.beginPath(); const a = m.r0, b = Math.max(m.r1, m.r0 + 1.5); for (let r = a; r <= b; r += 0.5) (r === a ? g.moveTo : g.lineTo).call(g, X(r), Y(r) + 11); g.stroke(); }
  // posts: the coldest get their label first, the others where there is room
  const lab: Array<[number, number]> = [], seen = [...road.st].sort((a, b) => (a.rs ?? 99) - (b.rs ?? 99)), hit: Array<[number, number, AbPoint]> = [];
  g.textAlign = 'center';
  for (const s of seen) {
    const x = X(s.r), y = Y(s.r), big = s.rs != null && !lab.some(([q]) => Math.abs(q - x) < 48); if (big) lab.push([x, y]);
    const py = big ? Math.min(y - 40, 96) : y - 20;
    g.strokeStyle = '#2C2A26'; g.lineWidth = big ? 1.6 : 1; g.globalAlpha = big ? 1 : 0.55; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x, py); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = tcol(s.rs); g.strokeStyle = '#2C2A26'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, py, big ? 6 : 4, 0, 7); g.fill(); g.stroke(); hit.push([x, py, s]);
    if (big) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(clamp(x, 26, w - 26) - 23, py - 33, 46, 25, 8); g.fill(); g.fillStyle = '#2C2A26'; g.font = `700 16px ${FONT}`; g.fillText(`${num(s.rs)}°`, clamp(x, 26, w - 26), py - 15); }
  }
  const put: number[] = [];
  const mark = (r: number, k: AbIcon, size: number) => { const x = X(r); if (put.some((p) => Math.abs(p - x) < 26)) return; put.push(x); glyph(g, k, x, Y(r) + 27, size); }, found = road.seg.flatMap((s) => abNamed(abSegWx(M, s), back).map((z): [AbHazard, number] => [z, (s.r0 + s.r1) / 2]));
  for (const z of AB_HAZARDS) for (const [q, r] of found) if (q === z) mark(r, AB_PATCH[z][0], 12);
  for (const m of road.msg) if (AB_LOUD.includes(m.k)) mark((m.r0 + m.r1) / 2, m.k as AbIcon, 8);
  // names under the road, the big junctions first
  g.font = `500 14px ${FONT}`; g.fillStyle = '#2C2A26'; const ns: number[][] = [], name = (r: number, n: string, a: CanvasTextAlign = 'center') => { const m = g.measureText(n).width, x = X(r), l = a === 'left' ? x : a === 'right' ? x - m : x - m / 2; if (l < 4 || l + m > w - 4 || ns.some((q) => l < q[1] + 14 && l + m > q[0] - 14)) return; ns.push([l, l + m]); g.textAlign = 'left'; g.fillText(n, l, h - 18); g.fillStyle = '#8A8272'; g.fillRect(x - 0.6, h - 42, 1.2, 8); g.fillStyle = '#2C2A26'; };
  const ends = road.cs.flatMap(({ c, r0 }): Array<[number, string]> => [[r0, c.from], [r0 + c.len, c.to]]);
  ends.forEach(([r, n]) => name(r, abShort(n), X(r) < 90 ? 'left' : X(r) > w - 90 ? 'right' : 'center'));
  for (const big of [true, false]) for (const { c, r0 } of road.cs) for (const [k, n] of c.j) if (/kreuz|dreieck/i.test(n) === big) name(r0 + k, abShort(n));
  g.fillStyle = '#4C533A'; g.textAlign = 'left'; const top1 = hs.indexOf(Math.max(...hs)); if (Math.max(...hs) - lo > 60) { g.textAlign = 'center'; g.font = `500 13px ${FONT}`; g.fillText(`${Math.round(hs[top1])} m`, clamp(X(top1), 30, w - 30), Y(top1) + 50); }
  if (hot) { g.fillStyle = '#2C2A2618'; g.fillRect(Math.min(X(hot.r0), X(hot.r1)), 0, Math.abs(X(hot.r1) - X(hot.r0)), h - 44); }
  return (x, y) => { const s = hit.filter((q) => Math.hypot(q[0] - x, (q[1] - y) * 0.6) < 16).sort((a, b) => Math.abs(a[0] - x) - Math.abs(b[0] - x))[0]; if (s) return { st: s[2] }; const r = back ? road.len - ((x - x0) / W) * road.len : ((x - x0) / W) * road.len; return { seg: road.seg.find((q) => r >= q.r0 && r <= q.r1) }; };
}

/** The segment from above in its true shape, both carriageways; returns where the measuring points stand. */
/** Where the flag of a measuring point stands: foot x/y, pole height, shift of the foot against the flag. */
export interface AbFlag { st: AbPoint; x: number; y: number; h: number; o: number }
export function drawPlan(cv: HTMLCanvasElement, M: AbModel, road: AbMotorway, s: AbSeg, back: boolean): AbFlag[] {
  const f = fit(cv);
  if (!f) return [];
  const [g, w, h] = f, L = s.b - s.a, N = 90, P = Array.from({ length: N + 1 }, (_, i) => { const p = kmPoint(s.c, s.a + (L * i) / N); return [p[0] * 111.32 * Math.cos((p[1] * Math.PI) / 180), -p[1] * 111.2]; });
  const flip = back ? -1 : 1, an = Math.atan2((P[N][1] - P[0][1]) * flip, (P[N][0] - P[0][0]) * flip), R = P.map(([x, y]) => { const a = x - P[0][0], b = y - P[0][1]; return [a * Math.cos(an) + b * Math.sin(an), -a * Math.sin(an) + b * Math.cos(an)]; });
  const xs = R.map((p) => p[0]), ys = R.map((p) => p[1]), mx = Math.min(...xs), Mx = Math.max(...xs), my = Math.min(...ys), My = Math.max(...ys), sc = Math.min((w + 40) / (Mx - mx), (h - 200) / Math.max(0.2, My - my)), cy = h - 84;
  const long = (w + 40) / (Mx - mx), R1 = R.map((_, i) => { const n = Math.min(6, i, N - i), a = R.slice(i - n, i + n + 1); return [a.reduce((q, p) => q + p[0], 0) / a.length, a.reduce((q, p) => q + p[1], 0) / a.length]; }), Q = R1.map(([x, y]) => [-20 + (x - mx) * long, cy - (My - y) * Math.min(sc, long) * 0.8] as [number, number]), at = (k: number, o = 0): [number, number] => { const q = clamp(((k - s.a) / L) * N, 0, N - 0.001), i = Math.floor(q), t = q - i, a = Q[i], b = Q[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) * t + ((b[1] - a[1]) / d) * o, a[1] + (b[1] - a[1]) * t - ((b[0] - a[0]) / d) * o]; };
  g.fillStyle = '#DDE0BD'; g.fillRect(0, 0, w, h);
  const names = () => { g.fillStyle = '#F5F1E8'; g.fillRect(0, h - 40, w, 40); }; const rnd = (n: number) => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); }, fo = (s.c.seg[s.i][2] ?? 0) / 100;
  for (let i = 0; i < 9; i++) { g.fillStyle = ['#D3D9AC', '#E6E3C2', '#CFD6AA'][i % 3]; g.save(); g.translate(rnd(i) * w, rnd(i + 20) * h); g.rotate(rnd(i + 40) - 0.5); g.fillRect(-90, -40, 180, 80); g.restore(); }
  for (let i = 0; i < 520; i++) { if (rnd(i + 300) > fo * 1.25) continue; const x = rnd(i) * w, y = rnd(i + 900) * h; if (Q.some((q) => Math.hypot(q[0] - x, q[1] - y) < 40)) continue; g.fillStyle = i % 2 ? '#7F9A64' : '#8FA872'; g.beginPath(); g.arc(x, y, 6 + rnd(i + 5) * 6, 0, 7); g.fill(); }
  const track = (o: number, a: number, b: number, c: string, lw: number, dash: number[] = []) => { g.strokeStyle = c; g.lineWidth = lw; g.setLineDash(dash); g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= 60; i++) { const p = at(a + ((b - a) * i) / 60, o); if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke(); g.setLineDash([]); };
  for (const o of [-13, 13]) { track(o, s.a, s.b, '#fff', 23); for (let k = s.a; k < s.b; k += L / 24) track(o, k, Math.min(s.b, k + L / 24 + 0.02), abPaper(abWxAt(s.c, M.wx(s.c.id), k + L / 48, M.now, M.now).s), 20); track(o, s.a, s.b, '#ffffffd0', 1.5, [10, 11]); }
  for (const m of road.msg.filter((m) => m.c === s.c.id && m.b > s.a && m.a < s.b)) { const o = m.d === 0 ? [-13, 13] : [m.d === 1 ? -13 : 13], a = Math.max(s.a, m.a), b = Math.min(s.b, Math.max(m.b, m.a + 0.4)); for (const u of o) if (['zu', 'stau'].includes(m.k)) track(u + Math.sign(u) * 14, a, b, '#C8261C', 5); else if (m.k === 'bau' || m.k === 'tag') track(u + Math.sign(u) * 8, a, b, '#EDA21B', 5); }
  for (const m of road.msg.filter((m) => m.c === s.c.id && m.b > s.a && m.a < s.b && !['as', 'lkw', 'tag'].includes(m.k))) glyph(g, m.k as AbIcon, ...at(clamp((m.a + m.b) / 2, s.a + L * 0.05, s.b - L * 0.05), m.d === -1 ? 30 : m.d === 1 ? -30 : 0), 10);
  names(); g.fillStyle = '#2C2A26'; g.font = `600 15px ${FONT}`; const [n0, n1] = back ? [s.to, s.from] : [s.from, s.to]; g.textAlign = 'left'; g.fillText(abShort(n0), 16, h - 14, w / 2 - 24); g.textAlign = 'right'; g.fillText(abShort(n1), w - 16, h - 14, w / 2 - 24); g.textAlign = 'center'; g.font = `500 14px ${FONT}`; g.fillStyle = '#5C5447'; if (w > 460) g.fillText(`${num(L)} km`, w / 2, h - 14);
  const out: AbFlag[] = [], fwd = /[OS]/;
  for (const st of [...s.st].sort((a, b) => at(a.k)[0] - at(b.k)[0])) {
    const o = st.dir == null ? 0 : fwd.test(st.dir) ? -13 : 13, [x, y] = at(st.k, o * 1), px = clamp(x, 52, w - 52); let lvl = 0; while (out.some((q) => Math.abs(q.x - px) < 104 && Math.abs(q.h - (30 + lvl * 56)) < 40) && lvl < 3) lvl++;
    g.fillStyle = tcol(st.rs); g.strokeStyle = '#2C2A26'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.stroke(); out.push({ st, x: px, y: y - 9, h: 30 + lvl * 56, o: clamp(x, 10, w - 10) - px });
  }
  return out;
}

const T = (x: number, y: number, s: string, z: number, w = 500, c = '#2C2A26', a = 'start') => `<text x="${x}" y="${y}" font-size="${z}" font-weight="${w}" fill="${c}" text-anchor="${a}">${esc(s)}</text>`;
/** The measuring point itself: mast and road cut open, every value at the sensor that measures it. */
export function abSensor(s: AbPoint, W: number): string {
  const ph = W < 620, H = ph ? 610 : clamp(W * 0.6, 440, 540), day = clamp((sunHeight(s.t, [s.lon, s.lat] as LonLat) + 7) / 12, 0, 1) > 0.4, fy = H - (ph ? 176 : 150), hz = fy - (ph ? 88 : 110), mx = ph ? 42 : W * 0.1, my = ph ? 40 : 46;
  const ink = day ? '#2C2A26' : '#fff', sub = day ? '#4A4A46' : '#C5D0E2', st = abClsState(s.cls), cold = s.rs != null && s.rs <= 0, rain = (s.pr ?? 0) > 0, wet = (s.wf ?? 0) > 0 || st === 'wet', fog = s.vis != null && s.vis < 1000;
  const x0 = ph ? 16 : W * 0.3, x1 = W - (ph ? 16 : W * 0.04), vx = ph ? W * 0.72 : W * 0.66, e = (x: number) => vx + (x - vx) * 0.16, surf = st === 'ice' ? '#A9AEDB' : wet ? '#587EA8' : day ? '#77757A' : '#4A4D57', px = x0 + (x1 - x0) * (ph ? 0.3 : 0.32);
  let o = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Messpunkt ${esc(s.n)}: Fahrbahn ${deg(s.rs)}, Luft ${deg(s.ta)}, Taupunkt ${deg(s.td)}" font-family="${FONT}"><defs><linearGradient id="abp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${day ? '#7FAFD6' : '#111C33'}"/><stop offset="1" stop-color="${day ? '#E2EBEE' : '#48608A'}"/></linearGradient><linearGradient id="abp-cut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cold ? '#8FB6EE' : '#5A5550'}"/><stop offset="1" stop-color="#4B4642"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#abp-sky)"/>`;
  if (!day) for (let i = 0; i < 40; i++) { const r = (n: number) => { const x = Math.sin((i + 1) * n) * 43758.5; return x - Math.floor(x); }; o += `<circle cx="${(r(12.9) * W).toFixed(0)}" cy="${(r(78.2) * hz * 0.7).toFixed(0)}" r="1" fill="#fff" opacity=".5"/>`; }
  o += `<path d="M0 ${hz} Q${W * 0.2} ${hz - 34} ${W * 0.42} ${hz - 8} T${W} ${hz - 22} V${fy} H0Z" fill="${day ? '#8FA08A' : '#25364A'}"/><path d="M0 ${hz} H${W} V${fy} H0Z" fill="${day ? '#A3AF77' : '#223029'}"/>`;
  // road surface in perspective, then the cut
  o += `<path d="M${x0} ${fy} L${e(x0)} ${hz} H${e(x1)} L${x1} ${fy}Z" fill="${surf}"/>`;
  for (const f of [0.03, 0.97]) o += `<path d="M${x0 + (x1 - x0) * f} ${fy} L${e(x0 + (x1 - x0) * f)} ${hz}" stroke="#fff" stroke-width="4"/>`;
  o += `<path d="M${x0 + (x1 - x0) * 0.62} ${fy} L${e(x0 + (x1 - x0) * 0.62)} ${hz}" stroke="#fff" stroke-width="4" stroke-dasharray="30 20"/>`;
  o += `<rect y="${fy}" width="${W}" height="${H - fy}" fill="${day ? '#8A7455' : '#5C4C39'}"/><rect x="${x0}" y="${fy}" width="${x1 - x0}" height="46" fill="url(#abp-cut)"/><rect x="${x0}" y="${fy + 46}" width="${x1 - x0}" height="${H - fy - 46}" fill="#6D635A"/>`;
  for (let i = 0; i < (ph ? 40 : 110); i++) { const r = (n: number) => { const x = Math.sin((i + 3) * n) * 9358.5; return x - Math.floor(x); }; o += `<circle cx="${(x0 + 8 + r(3.7) * (x1 - x0 - 16)).toFixed(0)}" cy="${(fy + 54 + r(9.1) * (H - fy - 60)).toFixed(0)}" r="${(2 + r(5.3) * 4).toFixed(1)}" fill="#786D63"/>`; }
  if (wet || st === 'ice') o += `<path d="M${x0} ${fy} H${x1} V${fy - 7} H${x0}Z" fill="${st === 'ice' ? '#E9F0FF' : '#7FB6EC'}" opacity=".95"/>`;
  // mast with its sensors
  const no = (v: unknown) => (v == null ? '#8A93A3' : ink), row = (i: number) => my + 26 + i * (ph ? 58 : Math.min(72, (fy - my - 40) / 4)), lx = mx + (ph ? 38 : 58);
  o += `<path d="M${mx} ${fy} V${my}" stroke="${day ? '#5D6470' : '#AEB8C8'}" stroke-width="7" stroke-linecap="round"/>`;
  const wind = s.ws ?? s.wg; o += `<g class="abx-cup" style="--v:${wind ? clamp(9 / wind, 0.6, 9).toFixed(1) : 0}s"><circle cx="${mx}" cy="${my}" r="20" fill="none"/>${[0, 120, 240].map((a) => `<g transform="rotate(${a} ${mx} ${my})"><path d="M${mx} ${my}h15" stroke="${no(wind)}" stroke-width="2.5"/><circle cx="${mx + 16}" cy="${my}" r="5" fill="${no(wind)}"/></g>`).join('')}</g>`;
  const rows: Array<[string, string, unknown]> = [
    [wind == null ? 'Wind: keine Daten' : `${Math.round((s.ws ?? 0) * 3.6)} km/h${s.wd != null ? ` aus ${abWindFrom(s.wd)}` : ''}`, wind == null ? '' : `Wind${s.wg != null ? `, Böen ${Math.round(s.wg * 3.6)} km/h` : ''}`, wind],
    [s.ta == null ? 'Luft: keine Daten' : deg(s.ta), s.ta == null ? '' : 'Luft', s.ta],
    [s.td == null ? 'Taupunkt: keine Daten' : deg(s.td), s.td == null ? '' : `Taupunkt${s.rh != null ? `, Luftfeuchte ${Math.round(s.rh)} %` : ''}`, s.td],
    [s.vis == null && s.pt == null && s.pr == null ? 'Sicht und Niederschlag: keine Daten' : s.vis == null ? (rain ? `${num(s.pr)} mm/h` : s.pr === 0 || s.pt === 0 ? 'Kein Niederschlag' : 'Niederschlag gemeldet') : visText(s.vis), s.vis == null ? (s.pt == null && s.pr == null ? '' : 'Sichtweite wird hier nicht gemessen') : `Sicht${s.pr != null || s.pt != null ? (rain ? `, Niederschlag ${num(s.pr)} mm/h` : ', kein Niederschlag') : ''}`, s.vis ?? s.pt ?? s.pr]];
  rows.forEach(([v, n, k], i) => { const y = i ? row(i) : my; if (i) o += `<path d="M${mx} ${y} H${lx - 10}" stroke="${no(k)}" stroke-width="2"/>${i === 1 ? [0, 6, 12, 18].map((d) => `<rect x="${mx - 13}" y="${y - 12 + d}" width="26" height="4" rx="2" fill="${day ? '#fff' : '#E8EDF5'}"/>`).join('') : `<rect x="${mx - 10}" y="${y - 7}" width="20" height="14" rx="4" fill="${day ? '#fff' : '#E8EDF5'}"/>`}`; const big = k != null; o += T(lx, y + (n ? 3 : 6), v, big ? (ph ? 21 : 24) : 15, big ? 700 : 500, big ? ink : sub) + (n ? T(lx, y + 21, n, 14, 500, sub) : ''); });
  // sensor in the road
  o += `<rect x="${px - 17}" y="${fy - 3}" width="34" height="17" rx="5" fill="#D8DBE0" stroke="#22242A" stroke-width="2"/><circle cx="${px}" cy="${fy + 5}" r="4" fill="${tcol(s.rs)}" stroke="#22242A"/><path d="M${px} ${fy + 14} V${fy + 40}" stroke="#fff" stroke-width="2"/>`;
  const ty = fy + (ph ? 78 : 84); o += T(px - 17, ty, s.rs == null ? 'Keine Daten' : deg(s.rs), s.rs == null ? 24 : ph ? 40 : 46, 700, '#fff') + T(px - 17, ty + 23, s.rs == null ? 'Fahrbahntemperatur' : `Fahrbahn${s.ns > 1 && s.rsHi != null ? `, kältester von ${s.ns} Sensoren` : ''}`, 15, 500, '#EDE6DA');
  const fx = ph ? px - 17 : px + (x1 - px) * 0.5, y2 = ph ? ty + 56 : ty; o += T(fx, y2 - (ph ? 6 : 14), s.cond != null ? `Oberfläche ${conditionText(s.cond) ?? '–'}` : 'Oberfläche nicht gemeldet', ph ? 17 : 20, 600, '#fff') + T(fx, y2 + (ph ? 14 : 10), s.wf == null ? 'Wasserfilm: keine Daten' : s.wf === 0 ? (st === 'dry' ? 'Kein Wasserfilm' : s.wfr ? 'Wasserfilm unter 1 mm' : 'Wasserfilm 0,0 mm') : `Wasserfilm ${num(s.wf)} mm`, 15, 500, '#EDE6DA');
  if (rain && s.vis == null) o += `<g stroke="#D6E6F7" stroke-width="1.4" opacity=".5">${Array.from({ length: 46 }, (_, i) => { const x = (i * 97) % W, y = (i * 53) % hz; return `<path d="M${x} ${y}l-4 13"/>`; }).join('')}</g>`;
  if (fog) o += `<rect width="${W}" height="${fy}" fill="${day ? '#E6EAEA' : '#7C8AA0'}" opacity=".4"/>`;
  return `${o}</svg>`;
}

/** Road, air and dew point on one line with the freezing point. */
export function abScale(s: AbPoint, W: number): string {
  const v = ([['Fahrbahn', s.rs, '#B0561F'], ['Luft', s.ta, '#2F74B5'], ['Taupunkt', s.td, '#6E8F1E']] as Array<[string, number | null, string]>).filter((x) => x[1] != null) as Array<[string, number, string]>;
  if (!v.length) return '';
  const lo = Math.floor(Math.min(-3, ...v.map((x) => x[1])) - 1), hi = Math.ceil(Math.max(5, ...v.map((x) => x[1])) + 1), X = (t: number) => 8 + ((t - lo) / (hi - lo)) * (W - 16), y = 78;
  let o = `<svg viewBox="0 0 ${W} 168" height="168" font-family="${FONT}" role="img" aria-label="${v.map((x) => `${x[0]} ${deg(x[1])}`).join(', ')}"><rect x="8" y="${y}" width="${X(0) - 8}" height="16" rx="5" fill="#A9CBF3"/><rect x="${X(0)}" y="${y}" width="${W - 8 - X(0)}" height="16" rx="5" fill="#EADFC2"/><path d="M${X(0)} ${y - 6} V${y + 26}" stroke="#2C2A26" stroke-width="2.5"/>${s.rs != null && Math.abs(X(s.rs) - X(0)) < 40 ? T(X(0) + (s.rs < 0 ? 26 : -26), y + 36, '0 °C', 15, 600, '#2C2A26', s.rs < 0 ? 'start' : 'end') : T(X(0), y + 42, '0 °C', 15, 600, '#2C2A26', 'middle')}`;
  if (X(0) > 130) o += T(8, y + 42, 'unter dem Gefrierpunkt', 14, 500, '#5C5447').replace(X(0) < 200 ? 'unter dem Gefrierpunkt' : '§', 'Frost');
  const top = v.filter((x) => x[0] !== 'Fahrbahn').sort((a, b) => a[1] - b[1]);
  top.forEach(([n, t, c], i) => { const crowd = top.length === 2 && Math.abs(X(top[0][1]) - X(top[1][1])) < 118, ly = 38, a = crowd ? (i ? 'start' : 'end') : X(t) < 60 ? 'start' : X(t) > W - 60 ? 'end' : 'middle'; o += `<path d="M${X(t)} ${crowd ? ly - 12 : ly + 5} V${y}" stroke="${c}" stroke-width="2"/><circle cx="${X(t)}" cy="${y + 8}" r="7" fill="${c}" stroke="#FAF6EA" stroke-width="2"/>` + T(X(t) + (crowd ? (i ? 5 : -5) : 0), ly - (crowd ? 0 : 0), `${n} ${num(t)}°`, 15, 500, '#2C2A26', a); });
  const r = v.find((x) => x[0] === 'Fahrbahn'); if (r) { const x = X(r[1]), a = x < 80 ? 'start' : x > W - 80 ? 'end' : 'middle'; o += `<circle cx="${x}" cy="${y + 8}" r="11" fill="${r[2]}" stroke="#FAF6EA" stroke-width="3"/><path d="M${x} ${y + 20} V${y + 52}" stroke="${r[2]}" stroke-width="2"/>` + T(x, y + 72, `Fahrbahn ${num(r[1])}°`, 18, 700, '#2C2A26', a); }
  return `${o}</svg>`;
}

/** The last 24 hours measured and the next 48 computed. */
export function abCourse(M: AbModel, s: AbPoint, t: AbRing | null, W: number): { svg: string; read: (x: number) => { x: number; text: string } } {
  const H = 300, L = 38, R = W - 8, own = M.fcOf(s.id), n = t?.rs.length ?? 0, end = t?.end ?? M.slot ?? M.now, t0 = own?.t0 ?? end, C = { rs: '#B0561F', ta: '#2F74B5', td: '#6E8F1E' }, a0 = end - 24 * HR, a1 = own ? Math.min(end + 48 * HR, t0 + (Math.max(2, own.v.t?.length ?? 0) - 1) * HR) : end + 48 * HR, X = (ms: number) => L + ((ms - a0) / (a1 - a0)) * (R - L);
  const seen = (k: 'rs' | 'ta' | 'td') => (t?.[k] ?? []).map((v, i): [number, number | null] => [end - (n - 1 - i) * 0.5 * HR, v]), F = (k: 't' | 'rs' | 'td') => (own?.v[k] ?? []).map((v, i): [number, number | null] => [t0 + i * HR, v == null ? null : v / 10]).filter((p) => p[0] >= end - HR * 0.5 && p[0] <= a1);
  const all = [...seen('rs'), ...seen('ta'), ...seen('td'), ...F('t'), ...F('rs'), ...F('td')].map((p) => p[1]).filter((v): v is number => v != null), lo = Math.floor((Math.min(0, ...all) - 1) / 2) * 2, hi = Math.ceil((Math.max(4, ...all) + 1) / 2) * 2, Y = (v: number) => 14 + ((hi - v) / (hi - lo)) * (H - 84), bot = H - 70;
  const path = (p: Array<[number, number | null]>) => { let d = '', on = false; for (const [x, v] of p) { if (v == null) { on = false; continue; } d += `${on ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(v).toFixed(1)}`; on = true; } return d; };
  let o = `<svg viewBox="0 0 ${W} ${H}" height="${H}" font-family="${FONT}" role="img" aria-label="Verlauf der Temperaturen"><rect x="${X(end)}" y="8" width="${R - X(end)}" height="${bot - 8}" fill="#EFE8D6"/>`;
  if (lo < 0) o += `<rect x="${L}" y="${Y(0)}" width="${R - L}" height="${bot - Y(0)}" fill="#A9CBF3" opacity=".35"/>`;
  const step = hi - lo > 14 ? 5 : 2; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) o += `<path d="M${L} ${Y(v)}H${R}" stroke="${v === 0 ? '#2C2A26' : '#DDD3BB'}" stroke-width="${v === 0 ? 1.6 : 1}"/>${T(L - 6, Y(v) + 5, `${v < 0 ? '−' : ''}${Math.abs(v)}°`, 14, v === 0 ? 600 : 400, '#5C5447', 'end')}`;
  const wd = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'Europe/Berlin' }), hr = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin' });
  for (let ms = Math.ceil(a0 / HR) * HR; ms <= a1; ms += HR) { const h = parseInt(hr.format(ms), 10); if (h % 12) continue; const x = X(ms); if (Math.abs(x - X(end)) < 46) continue; if (h === 0) o += `<path d="M${x} 8V${bot}" stroke="#DDD3BB"/>`; if (x > L + 14 && x < R - 22) o += T(x, H - 4, h === 0 ? wd.format(ms) : '12 Uhr', 14, h === 0 ? 600 : 400, '#5C5447', 'middle'); }
  const line = (p: Array<[number, number | null]>, c: string, w: number, dash = '') => `<path d="${path(p)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : 'stroke-linecap="round"'}/>`;
  o += line(seen('td'), C.td, 1.8) + line(seen('ta'), C.ta, 2) + line(seen('rs'), C.rs, 3.4) + line(F('td'), C.td, 1.8, '6 5') + line(F('t'), C.ta, 2, '6 5') + line(F('rs'), C.rs, 3.4, '7 5');
  o += `<path d="M${X(end)} 4V${H - 20}" stroke="#2C2A26" stroke-width="2"/>${T(X(end), H - 4, 'jetzt', 14, 700, '#2C2A26', 'middle')}`;
  if (!t || t.rs.every((v) => v == null)) o += T((L + X(end)) / 2, 40, 'keine Messung', 14, 500, '#5C5447', 'middle');
  // the road in one strip under the chart
  const code: Record<string, string> = { i: 'ice', f: 'ice', w: 'wet', d: 'dry' }, cell = (a: number, b: number, k: string) => { const x = Math.max(L, X(a)), w = Math.min(R, X(b)) - x; return w <= 0 ? '' : k === 'none' ? `<path d="M${x} ${bot + 24}h${w}" stroke="#B9B09B" stroke-width="3" stroke-dasharray="4 4"/>` : `<rect x="${x}" y="${bot + 14}" width="${w + 0.6}" height="20" shape-rendering="crispEdges" fill="${abPaper(k)}"/>`; };
  [...(t?.k ?? '')].forEach((k, i) => { const e = end - (n - 1 - i) * 0.5 * HR; o += cell(e - 0.5 * HR, e, code[k] ?? 'none'); });
  const stateAt = (ms: number) => { const rr = abFcAt(own, 'rr', ms); if (ms - M.now < 6.4 * HR) return abWxAt(s.c, M.wx(s.c.id), s.k, ms, M.now).s; const ta = abFcAt(own, 't', ms); return ta == null ? 'none' : (rr ?? 0) >= 2 ? 'heavy' : (rr ?? 0) >= 0.15 ? (ta <= 0 ? 'ice' : 'wet') : 'dry'; };
  for (let i = 0; t0 + i * HR < a1; i++) { const b = t0 + i * HR; if (b + HR * 0.5 > end) o += cell(Math.max(end, b - HR * 0.5), b + HR * 0.5, stateAt(b)); }
  o += `<g class="abx-cur" visibility="hidden"><path d="M0 8V${bot + 34}" stroke="#2C2A26" stroke-width="1.2"/></g></svg>`;
  const word: Record<string, string> = { ice: 'Glätte möglich', wet: 'nass', heavy: 'sehr nass', snow: 'Schnee', dry: 'trocken', none: 'Zustand nicht bekannt' }, day = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'Europe/Berlin' });
  return { svg: o, read: (px) => {
    const ms = clamp(a0 + ((px - L) / (R - L)) * (a1 - a0), a0, a1);
    if (ms <= end && !n) return { x: X(ms), text: `${day.format(ms)} ${abTime(ms)}: keine Messung` };
    if (ms <= end) { const i = clamp(Math.round(n - 1 - (end - ms) / (0.5 * HR)), 0, n - 1), e = end - (n - 1 - i) * 0.5 * HR, g = (k: 'rs' | 'ta' | 'td') => t?.[k][i]; return { x: X(e), text: `${day.format(e)} ${abTime(e)}, gemessen: Fahrbahn ${deg(g('rs'))}, Luft ${deg(g('ta'))}, Taupunkt ${deg(g('td'))}, ${word[code[t?.k[i] ?? ''] ?? 'none']}` }; }
    const e = t0 + Math.round((ms - t0) / HR) * HR, rs = abFcAt(own, 'rs', e), rr = abFcAt(own, 'rr', e), fx = abFcAt(own, 'fx', e);
    return { x: X(e), text: `${day.format(e)} ${abTime(e)}, berechnet: ${rs != null ? `Fahrbahn ${deg(rs)}, ` : ''}Luft ${deg(abFcAt(own, 't', e))}, Regen ${num(rr)} mm/h${fx != null ? `, Böen ${Math.round(fx * 3.6)} km/h` : ''}, ${word[stateAt(e)]}` };
  } };
}
/** Road temperature of the last 24 hours, for a card. */
export function abSpark(t: AbRing | undefined): string {
  const v = t?.rs ?? [], q = v.filter((x): x is number => x != null);
  if (q.length < 6) return '';
  const lo = Math.min(...q, 0) - 0.5, hi = Math.max(...q, 1) + 0.5, X = (i: number) => (i / (v.length - 1)) * 230, Y = (y: number) => 4 + ((hi - y) / (hi - lo)) * 34;
  let d = '', on = false;
  v.forEach((y, i) => { if (y == null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(y).toFixed(1)}`; on = true; });
  return `<svg viewBox="0 0 230 42" height="42" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${Y(0)}H230" stroke="#7FA9DC" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" stroke="#B0561F" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg>`;
}
