/**
 * The terrain block of the dossier's tab "Lage": ground with the satellite picture as a block to turn (WebGL), above it a 2D layer with
 * the heat signals, the edge the wind pushes on, wind, waters and ways. No library; two canvases, one frame loop that stops when
 * nothing moves or the block is out of sight.
 */
import { blowsTo, frontOf, type EdgePoint, type Frame, type Km, type Outline } from './lageGeo';
import { heightAt, type Ground, type Heights } from './ground';

export type Focus = 'wind' | 'wasser' | 'wege';
export interface Pin { x: number; y: number; colour: string; text: string }
export interface SceneState {
  ms: number; fire: Outline | null; wind: { w: number; d: number } | null;
  /** The wind after its next change, with the label for its side. */
  next: { d: number; text: string } | null;
  lee: { x: number; y: number; name: string; text: string } | null;
  focus: Focus; pins: Pin[]; /** Show the picture taken during the fire. */ during: boolean;
}
export interface SceneInput { frame: Frame; heights: Heights; signals: ReadonlyArray<{ x: number; y: number; ms: number; frp: number | null }>; middle: Km }
export interface Scene {
  set(s: SceneState): void; ground(g: Ground): void; dots(hydrants: readonly Km[], rescue: readonly Km[]): void;
  picture(slot: 0 | 1, c: HTMLCanvasElement | ImageBitmap): void; size(): void; show(on: boolean): void; kick(): void;
  /** Toggles between slanted and from above; returns true when seen from above. */
  turn(): boolean; destroy(): void;
  /** For tests: the camera and where a point lands on the screen. */
  probe(): { rot: number; tilt: number; dist: number; w: number; h: number; at: (x: number, y: number) => number[] };
}

const WORLD_W = 8.56, FLOOR = -0.62;
const VS = 'attribute vec3 p;attribute vec2 t;attribute vec4 n;uniform mat4 m;varying vec2 uv;varying vec4 nn;void main(){uv=t;nn=n;gl_Position=m*vec4(p,1.);}';
const FS = `precision mediump float;varying vec2 uv;varying vec4 nn;uniform sampler2D a,b;uniform float k;
void main(){ if(nn.w>.5){ float s=.86+.14*nn.x; float y=nn.y; vec3 c=mix(vec3(.31,.22,.14),vec3(.62,.50,.35),smoothstep(0.,1.,y)); c=mix(c,vec3(.20,.15,.10),step(.93,y)); c*=.96+.05*sin(y*46.+uv.x*31.+uv.y*27.); gl_FragColor=vec4(c*s,1.); return; }
 vec3 c=mix(texture2D(a,uv).rgb,texture2D(b,uv).rgb,k); c=pow(c,vec3(.74)); float l=dot(normalize(nn.xyz),normalize(vec3(-.55,.55,.72))); c*=.62+.56*l; gl_FragColor=vec4(c,1.); }`;

const mul = (a: Float32Array, b: Float32Array): Float32Array => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };

/** `null` when the browser has no WebGL. `lost` is called when the browser takes the context away later. */
export function createScene(glc: HTMLCanvasElement, ov: HTMLCanvasElement, q: SceneInput, lost: () => void): Scene | null {
  const gl = glc.getContext('webgl', { antialias: true, alpha: false }), g = ov.getContext('2d');
  if (!gl || !g) return null;
  const { frame: f, heights } = q, S = WORLD_W / f.w, scale = f.w / WORLD_W, hm = (heights.min + heights.max) / 2, relief = ((heights.max - heights.min) / 1000) * S, EX = Math.max(1, Math.min(2.1, 2.2 / Math.max(0.01, relief)));
  const HX = f.w / 2, HY = f.h / 2, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const zOf = (x: number, y: number) => ((heightAt(heights, f, x, y) - hm) / 1000) * S * EX, low = ((heights.min - hm) / 1000) * S * EX + FLOOR;
  const P3 = (x: number, y: number, dz = 0): number[] => [x * S, y * S, zOf(x, y) + dz * 0.0021], inB = (x: number, y: number) => x > -HX && x < HX && y > -HY && y < HY;
  type Cam = { rot: number; tilt: number; dist: number; x: number; y: number; dx: number; dy: number };
  const HOME: Cam = { rot: -0.3, tilt: 0.86, dist: 13, x: 0, y: 0, dx: 0, dy: 0 }, FLAT: Cam = { rot: 0, tilt: 0, dist: 13, x: 0, y: 0, dx: 0, dy: 0 }, cam: Cam = { ...HOME };
  const pad = { t: 26, b: 10 };
  let W = 1, H = 1, dpr = 1, fit = 1, M = new Float32Array(16), mix = 0, st: SceneState | null = null, dirty = true, flat = false, goal: Partial<Cam> | null = null, run = false, raf = 0, last = 0, dt = 0.016, dead = false;
  let land: Ground | null = null, hyd: readonly Km[] = [], resc: readonly Km[] = [];
  const parts = Array.from({ length: 190 }, () => ({ x: (Math.random() - 0.5) * f.w, y: (Math.random() - 0.5) * f.h, a: Math.random() * 3, l: 2 + Math.random() * 2 }));

  function matrix() {
    const F = 1 / Math.tan(0.31), n = 0.5, fr = 60, c = Math.cos(cam.rot), s = Math.sin(cam.rot), ct = Math.cos(cam.tilt), sn = Math.sin(cam.tilt), as = W / H;
    const ox = ((W / 2 + cam.dx) / W) * 2 - 1, oy = 1 - ((pad.t + (H - pad.t - pad.b) / 2 + cam.dy) / H) * 2, k = F * fit;
    const Pm = new Float32Array([k / as, 0, 0, 0, 0, k, 0, 0, -ox, -oy, -(fr + n) / (fr - n), -1, 0, 0, (-2 * fr * n) / (fr - n), 0]);
    const T = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -cam.x, -cam.y, 0, 1]), R = new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), X = new Float32Array([1, 0, 0, 0, 0, ct, -sn, 0, 0, sn, ct, 0, 0, 0, -cam.dist, 1]);
    M = mul(Pm, mul(X, mul(R, T)));
  }
  const proj = (p: number[]): number[] => { const x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; return [((x / w + 1) / 2) * W, ((1 - y / w) / 2) * H, w]; };
  const pr = (x: number, y: number, dz = 0) => proj(P3(x, y, dz));
  /** Scale and middle so that the block fills the stage; on a phone it may stand out at the sides and leans towards the fire. */
  function fitIn() {
    const keep = { ...cam }, fh = H - pad.t - pad.b;
    const box = () => { matrix(); let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const x of [-HX, HX]) for (const y of [-HY, HY]) for (const z of [0, 1]) { const p = P3(x, y); if (z) p[2] = low; const s = proj(p); a = Math.min(a, s[0]); b = Math.max(b, s[0]); c = Math.min(c, s[1]); d = Math.max(d, s[1]); } return [a, b, c, d]; };
    Object.assign(cam, HOME, { dx: 0, dy: 0 }); fit = 1;
    const r = box(), tight = W < 500, fw1 = W / (r[1] - r[0]), fh1 = fh / (r[3] - r[2]);
    fit = tight ? Math.min(fw1 * 1.38, fh1 * 1.3) : Math.min(fw1 * (W < 900 ? 1.05 : 0.96), fh1 * 0.98);
    const mid = () => { const b = box(), p = tight ? proj(P3(...q.middle)) : [0, (b[2] + b[3]) / 2]; if (tight) p[1] = 0.45 * p[1] + 0.275 * (b[2] + b[3]); return { dx: W / 2 - (tight ? 0.5 * p[0] + 0.25 * (b[0] + b[1]) : (b[0] + b[1]) / 2), dy: pad.t + fh / 2 - p[1] }; };
    Object.assign(HOME, mid());
    Object.assign(cam, { tilt: 0, rot: 0, dist: 13, dx: 0, dy: 0 });
    const o = box(); FLAT.dist = cam.dist = Math.min(15, 13 * Math.max((o[1] - o[0]) / (W * 0.96), tight ? 0 : (o[3] - o[2]) / (fh * 0.96)));
    Object.assign(FLAT, mid());
    if (goal) { Object.assign(cam, keep); goal = { ...(flat ? FLAT : HOME) }; } else Object.assign(cam, keep, flat ? FLAT : { dx: HOME.dx, dy: HOME.dy });
  }

  // --- the block -----------------------------------------------------------------------------------------------------------------
  const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; }, prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const NX = heights.nx - 1, NY = heights.ny - 1, vs: number[] = [], ix: number[] = [], e = f.w / NX;
  const put = (x: number, y: number, z: number, n: number[], w: number) => vs.push(x * S, y * S, z, x / f.w + 0.5, 0.5 - y / f.h, n[0], n[1], n[2], w);
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const x = (i / NX - 0.5) * f.w, y = (0.5 - j / NY) * f.h; put(x, y, zOf(x, y), [-(zOf(x + e, y) - zOf(x - e, y)) / (2 * e * S), -(zOf(x, y + e) - zOf(x, y - e)) / (2 * e * S), 1], 0); }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * (NX + 1) + i; ix.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); }
  const wall = (at: (t: number) => Km, n: number, s: number) => { for (let i = 0; i <= n; i++) { const [x, y] = at(i / n), k = vs.length / 9; put(x, y, zOf(x, y), [s, 1, 0], 1); put(x, y, low, [s, 0, 0], 1); if (i < n) ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } };
  wall((t) => [(t - 0.5) * f.w, -HY], NX, 1); wall((t) => [(t - 0.5) * f.w, HY], NX, 0.3); wall((t) => [-HX, (0.5 - t) * f.h], NY, 0.55); wall((t) => [HX, (0.5 - t) * f.h], NY, 0.1);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  for (const [n, c, o] of [['p', 3, 0], ['t', 2, 12], ['n', 4, 20]] as const) { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 36, o); }
  gl.enable(gl.DEPTH_TEST); gl.uniform1i(gl.getUniformLocation(prog, 'a'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'b'), 1);
  const uM = gl.getUniformLocation(prog, 'm'), uK = gl.getUniformLocation(prog, 'k'), tex = [0, 1].map((i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([84, 96, 66, 255])); return t; }), has = [false, false];
  function picture(slot: 0 | 1, src: HTMLCanvasElement | ImageBitmap) {
    if (dead) return;
    const n = Math.min(src.width > 1100 ? 2048 : 1024, gl!.getParameter(gl!.MAX_TEXTURE_SIZE) as number), c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, n, n);
    gl!.activeTexture(gl!.TEXTURE0 + slot); gl!.bindTexture(gl!.TEXTURE_2D, tex[slot]); gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, c); gl!.generateMipmap(gl!.TEXTURE_2D); gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE); gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    const an = gl!.getExtension('EXT_texture_filter_anisotropic'); if (an) gl!.texParameterf(gl!.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    has[slot] = true; kick();
  }
  function paint() {
    matrix(); gl!.viewport(0, 0, glc.width, glc.height); gl!.clearColor(0.878, 0.839, 0.745, 1); gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.uniformMatrix4fv(uM, false, M); gl!.uniform1f(uK, mix); gl!.drawElements(gl!.TRIANGLES, ix.length, gl!.UNSIGNED_SHORT, 0);
  }

  // --- the layer above ---------------------------------------------------------------------------------------------------------------
  const glow = document.createElement('canvas'); glow.width = glow.height = 64;
  { const c = glow.getContext('2d')!, r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,190,84,.85)'); r.addColorStop(0.45, 'rgba(240,92,28,.5)'); r.addColorStop(1, 'rgba(200,40,10,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); }
  const line = (l: readonly Km[]) => { let on = false; for (const [x, y] of l) { if (!inB(x, y)) { on = false; continue; } const p = pr(x, y, 4); if (on) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); on = true; } };
  const FONT = '"League Spartan", "Segoe UI", sans-serif';
  type Look = { bg?: string; ink?: string; bold?: boolean };
  function label(t: string, x: number, y: number, o: Look) { const w = g!.measureText(t).width; if (o.bg) { g!.fillStyle = o.bg; g!.beginPath(); g!.roundRect(x - 8, y - 15, w + 16, 22, 11); g!.fill(); } else { g!.lineWidth = 3.4; g!.lineJoin = 'round'; g!.strokeStyle = 'rgba(24,22,16,.82)'; g!.strokeText(t, x, y); } g!.fillStyle = o.ink ?? '#fff'; g!.fillText(t, x, y); }
  function draw(now: number) {
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (!st) return;
    const s = st, F = s.fire, ways = s.focus === 'wege', wet = s.focus === 'wasser', zoom = 13 / cam.dist;
    g.lineCap = g.lineJoin = 'round';
    if (land) {
      g.strokeStyle = 'rgba(255,250,235,.34)'; g.lineWidth = 1.1; g.beginPath(); land.roads.forEach(line); g.stroke();
      if (ways) { g.strokeStyle = 'rgba(28,24,16,.7)'; g.lineWidth = 3.6; g.beginPath(); land.tracks.forEach(line); g.stroke(); g.strokeStyle = '#ffd68a'; g.lineWidth = 1.7; g.stroke(); g.strokeStyle = '#fff6de'; g.lineWidth = 2; g.beginPath(); land.roads.forEach(line); g.stroke(); }
      g.strokeStyle = wet ? '#7fd0ff' : 'rgba(120,190,230,.42)'; g.lineWidth = wet ? 1.8 : 1; g.beginPath(); land.streams.forEach(line); g.stroke();
      if (wet) for (const w of land.waters) { if (!w.ring.some(([x, y]) => inB(x, y))) continue; g.beginPath(); line(w.ring); g.fillStyle = 'rgba(64,170,240,.72)'; g.fill(); g.strokeStyle = '#d6f0ff'; g.lineWidth = 1.5; g.stroke(); }
    }
    const wind = s.wind;
    if (wind && wind.w > 0.8) {
      const d = blowsTo(wind.d), sp = (0.1 + wind.w * 0.016) * scale, ln = (0.1 + wind.w * 0.022) * scale;
      g.lineWidth = 1.7;
      for (const p of parts) {
        if (!calm) { p.x += d[0] * sp * dt; p.y += d[1] * sp * dt; p.a += dt; if (p.a > p.l || !inB(p.x, p.y)) { p.x = (Math.random() - 0.5) * f.w; p.y = (Math.random() - 0.5) * f.h; p.a = 0; } }
        const x2 = p.x - d[0] * ln, y2 = p.y - d[1] * ln; if (!inB(x2, y2)) continue;
        const a = pr(p.x, p.y, 45), b = pr(x2, y2, 45), k = calm ? 0.5 : Math.sin(Math.min(1, p.a / p.l) * Math.PI) * (s.focus === 'wind' ? 0.85 : 0.4), gr = g.createLinearGradient(b[0], b[1], a[0], a[1]);
        gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, `rgba(255,255,255,${k})`); g.strokeStyle = gr; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(a[0], a[1]); g.stroke();
      }
    }
    if (F) {
      const pt = F.e.map((p) => pr(p.x, p.y, 6)), poly = () => { g.beginPath(); pt.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
      const along = (l: readonly EdgePoint[], off: number) => { g.beginPath(); l.forEach((p, i) => { const a = pr(p.x + p.n[0] * off, p.y + p.n[1] * off, 8); if (i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); }); };
      poly(); g.fillStyle = 'rgba(58,22,10,.34)'; g.fill();
      g.save(); poly(); g.clip(); g.globalCompositeOperation = 'lighter';
      const r = Math.max(7, (17 * zoom * (H > 700 ? 1 : 0.8)) / scale);
      for (const d of q.signals) { if (d.ms > s.ms) continue; const k = Math.exp(-(s.ms - d.ms) / 36e5 / 6) * Math.min(0.62, 0.16 + (d.frp ?? 5) / 110); if (k < 0.03) continue; const p = pr(d.x, d.y, 6); g.globalAlpha = k; g.drawImage(glow, p[0] - r, p[1] - r, 2 * r, 2 * r); }
      g.restore();
      poly(); g.strokeStyle = 'rgba(255,240,214,.85)'; g.lineWidth = 1.6; g.stroke();
      if (s.next) { const f2 = frontOf(F, s.next.d, 0.62); if (f2.length > 1) { g.setLineDash([2, 8]); g.strokeStyle = '#fff'; g.lineWidth = 5; along(f2, 0.09 * scale); g.stroke(); g.setLineDash([]); } }
      const f1 = wind && wind.w > 2.5 ? frontOf(F, wind.d, 0.5) : [];
      if (wind && f1.length > 1) {
        const w = blowsTo(wind.d), ph = calm ? 0.55 : (now / 1300) % 1;
        g.strokeStyle = 'rgba(40,10,0,.55)'; g.lineWidth = 9; along(f1, 0); g.stroke(); g.strokeStyle = '#ff5a1f'; g.lineWidth = 6; g.stroke();
        for (let i = 0; i < 5; i++) {
          const p = f1[Math.round(((i + 0.5) / 5) * (f1.length - 1))], o = (0.1 + ph * 0.26 + wind.w * 0.006) * scale, o2 = o + 0.13 * scale, a = pr(p.x + w[0] * o, p.y + w[1] * o, 20), b = pr(p.x + w[0] * o2, p.y + w[1] * o2, 20), an = Math.atan2(b[1] - a[1], b[0] - a[0]);
          g.strokeStyle = `rgba(255,214,150,${Math.sin((calm ? 0.5 : ph) * Math.PI)})`; g.lineWidth = 3.4; g.beginPath(); g.moveTo(b[0] - 9 * Math.cos(an - 0.75), b[1] - 9 * Math.sin(an - 0.75)); g.lineTo(b[0], b[1]); g.lineTo(b[0] - 9 * Math.cos(an + 0.75), b[1] - 9 * Math.sin(an + 0.75)); g.stroke();
        }
      }
    }
    const used: number[][] = [], free = (x: number, y: number, w: number) => { if (x < 6 || x + w > W - 6 || y < pad.t + 6 || y > H - pad.b - 6) return false; for (const u of used) if (x < u[0] + u[2] && x + w > u[0] && Math.abs(y - u[1]) < 20) return false; used.push([x, y, w]); return true; };
    const dot = (x: number, y: number, c: string, r = 5) => { const p = pr(x, y, 12); g.fillStyle = c; g.strokeStyle = 'rgba(20,18,12,.85)'; g.lineWidth = 1.6; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); g.stroke(); return p; };
    const tag = (t: string, p: number[], o: Look = {}) => { g.font = `${o.bold ? 700 : 600} 14px ${FONT}`; const w = g.measureText(t).width; for (const [dx, dy] of [[10, 5], [-w - 10, 5], [-w / 2, -14], [-w / 2, 24]]) if (free(p[0] + dx - 6, p[1] + dy, w + 14)) { label(t, p[0] + dx, p[1] + dy, o); return true; } return false; };
    if (wet) for (const [x, y] of hyd) if (inB(x, y)) dot(x, y, '#4fb4f0', 3);
    if (ways) for (const [x, y] of resc) if (inB(x, y)) dot(x, y, '#3f9a5a', 4.5);
    if (s.lee && inB(s.lee.x, s.lee.y) && tag(s.lee.text, pr(s.lee.x, s.lee.y, 10), { bg: '#ffd68a', ink: '#2c2a26', bold: true })) dot(s.lee.x, s.lee.y, '#ffd68a');
    const pins = s.pins.map((k) => ({ k, p: dot(k.x, k.y, k.colour, 6.5) }));
    for (const { k, p } of pins) tag(k.text, p, { bg: '#faf6ea', ink: '#2c2a26' });
    const side = (from: number, off: number, t: string, o: Look) => { const l = F ? frontOf(F, from, 0.62) : []; if (l.length) { const m = l[l.length >> 1]; tag(t, pr(m.x + m.n[0] * off * scale, m.y + m.n[1] * off * scale, 8), o); } };
    if (wind && wind.w > 2.5) side(wind.d, 0.5, 'Front', { bg: '#ff5a1f', ink: '#2a0d02', bold: true });
    if (s.next) side(s.next.d, 0.34, s.next.text, { bg: '#fff', ink: '#2c2a26', bold: true });
    for (const v of land?.places ?? []) if (inB(v.x, v.y) && s.lee?.name !== v.name) tag(v.name, pr(v.x, v.y, 10));
  }

  const loop = (t: number) => {
    raf = 0; if (!run || dead) return;
    dt = Math.min(0.06, (t - last) / 1000 || 0.016); last = t;
    let more = !calm && !!st?.wind;
    if (goal) { let far = false; for (const k of Object.keys(goal) as (keyof Cam)[]) { const d = goal[k]! - cam[k]; cam[k] += d * (calm ? 1 : Math.min(1, dt * 6)); if (Math.abs(d) > 0.003) far = true; } if (far) more = true; else goal = null; dirty = true; }
    const want = st?.during && has[1] ? 1 : 0, d = want - mix;
    if (Math.abs(d) > 0.01) { mix += d * (calm ? 1 : Math.min(1, dt * 5)); dirty = more = true; }
    if (dirty) { paint(); dirty = false; }
    draw(t); if (more) raf = requestAnimationFrame(loop);
  };
  function kick() { dirty = true; if (run && !raf && !dead) raf = requestAnimationFrame(loop); }
  function size() { const r = glc.parentElement!.getBoundingClientRect(); if (r.width < 10) return; W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1); for (const c of [glc, ov]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); } fitIn(); kick(); }

  // --- hands -----------------------------------------------------------------------------------------------------------------------
  const ac = new AbortController(), on = { signal: ac.signal }, pt = new Map<number, [number, number]>();
  let two: { d: number; x: number; y: number } | null = null;
  const clamp = () => { cam.dist = Math.max(4, Math.min(15, cam.dist)); cam.tilt = Math.max(0, Math.min(1.2, cam.tilt)); cam.x = Math.max(-3.2, Math.min(3.2, cam.x)); cam.y = Math.max(-2.8, Math.min(2.8, cam.y)); };
  const pan = (dx: number, dy: number) => { const k = cam.dist / 900, c = Math.cos(cam.rot), s = Math.sin(cam.rot), a = -dx * k, b = dy * k; cam.x += a * c + b * s; cam.y += -a * s + b * c; };
  ov.addEventListener('pointerdown', (ev) => { ov.setPointerCapture(ev.pointerId); pt.set(ev.pointerId, [ev.clientX, ev.clientY]); two = null; goal = null; }, on);
  ov.addEventListener('pointermove', (ev) => {
    const a = pt.get(ev.pointerId); if (!a) return;
    const dx = ev.clientX - a[0], dy = ev.clientY - a[1]; pt.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (pt.size === 1) { cam.rot += dx * 0.006; if (ev.pointerType === 'mouse') cam.tilt -= dy * 0.005; }
    else { const [p, r] = [...pt.values()], n = { d: Math.hypot(p[0] - r[0], p[1] - r[1]) || 1, x: (p[0] + r[0]) / 2, y: (p[1] + r[1]) / 2 }; if (two) { cam.dist *= two.d / n.d; pan(n.x - two.x, n.y - two.y); } two = n; }
    clamp(); kick();
  }, on);
  const up = (ev: PointerEvent) => { pt.delete(ev.pointerId); two = null; };
  ov.addEventListener('pointerup', up, on); ov.addEventListener('pointercancel', up, on);
  ov.addEventListener('wheel', (ev) => { if (!ev.ctrlKey) return; ev.preventDefault(); goal = null; cam.dist *= Math.exp(ev.deltaY * 0.0012); clamp(); kick(); }, { passive: false, signal: ac.signal });
  ov.addEventListener('keydown', (ev) => {
    const o: Record<string, () => void> = { ArrowLeft: () => { cam.rot -= 0.12; }, ArrowRight: () => { cam.rot += 0.12; }, ArrowUp: () => { cam.tilt -= 0.08; }, ArrowDown: () => { cam.tilt += 0.08; }, '+': () => { cam.dist *= 0.88; }, '-': () => { cam.dist *= 1.14; } };
    if (o[ev.key]) { ev.preventDefault(); goal = null; o[ev.key](); clamp(); kick(); }
  }, on);
  glc.addEventListener('webglcontextlost', () => { if (!dead) { dead = true; lost(); } }, on);

  size();
  return {
    set: (s) => { st = s; kick(); }, ground: (l) => { land = l; kick(); }, dots: (h, r) => { hyd = h; resc = r; kick(); }, picture, size, kick,
    show: (v) => { run = v; if (v) { last = performance.now(); kick(); } else { cancelAnimationFrame(raf); raf = 0; } },
    turn: () => { flat = cam.tilt > 0.3; goal = { ...(flat ? FLAT : HOME) }; kick(); return flat; },
    destroy: () => { dead = true; run = false; cancelAnimationFrame(raf); ac.abort(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    probe: () => ({ rot: cam.rot, tilt: cam.tilt, dist: cam.dist, w: W, h: H, at: (x, y) => pr(x, y) }),
  };
}

/** Stand-in for a missing satellite picture: hillsides in greens and browns by height. The page says that it is no photograph. */
export function reliefPicture(h: Heights): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = h.nx; c.height = h.ny;
  const x = c.getContext('2d')!, im = x.createImageData(h.nx, h.ny), span = Math.max(60, h.max - h.min);
  for (let i = 0; i < h.z.length; i++) { const t = (h.z[i] - h.min) / span, sea = h.z[i] <= 0; im.data.set(sea ? [70, 112, 140, 255] : [92 + 70 * t, 104 + 26 * t, 62 + 30 * t, 255], i * 4); }
  x.putImageData(im, 0, 0);
  return c;
}
