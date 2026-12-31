/**
 * HD rain radar — the drawing: one custom layer of the map for rain, sleet and snow (WebGL2). Two pictures are moved along the
 * measured movement and blended; over Germany the 250-m tiles sharpen the measurement; with "Schnee" the land above the snow line
 * is tinted. Colours: rain blue → cyan → yellow → red-orange, snow violet → white, sleet in between (template v3).
 */
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import { psFwd } from '../../sources/radolanGeo';
import { DACH_H, DACH_LOG_SPAN, DACH_MB, DACH_MT, DACH_W, PRECIP_LOG_MIN, PRECIP_LOG_STEPS, dachLat, dachLon, type DachMeta } from '../../sources/radarDach';
import type { HdPair } from './hdStack';

/** 250-m picture of Germany: 4 × 4 tiles of 1100 × 1200 cells (`sources/radarHd250.ts`; `verify:hd-radar` compares the numbers). */
export const HD_COLS = 4400, HD_ROWS = 4800, HD_TW = 1100, HD_TH = 1200, HD_CELL = 250;
const RV_X0 = 543196.83521776402, RV_Y0 = 3622588.8619310022;
/** lon/lat → position in the 250-m picture, 0…1 (outer edges). */
export function hdTex(lon: number, lat: number): [number, number] {
  const [x, y] = psFwd(lon, lat);
  return [((x + RV_X0 + 375) / HD_CELL + 0.5) / HD_COLS, ((375 - RV_Y0 - y) / HD_CELL + 0.5) / HD_ROWS];
}
/** 2 × 2 tiles in one texture; `ms` = measurement time. */
export interface HdTiles { tx: number; ty: number; ms: number; data: (Uint8Array | null)[] }

const VS = `#version 300 es
precision highp float;
uniform mat4 uM; in vec2 aM, aG, aH; out vec2 g, h;
void main(){ g=aG; h=aH; gl_Position=uM*vec4(aM,0.,1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 g, h; out vec4 o;
uniform vec2 uW, uSn, uHO, uFO; uniform mat2 uJ; uniform float uF, uDt, uHd, uHs, uSel, uUp, uFs, uOp, uHb;
uniform sampler2D uA, uB, uH, uFl, uEl, uSl;
float mm(float b){ return ${PRECIP_LOG_MIN.toFixed(4)}*exp(max(b*255.-1.,0.)/${PRECIP_LOG_STEPS.toFixed(1)}*${DACH_LOG_SPAN.toFixed(6)}); }
vec3 ramp(float m, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec4 s){
  float l=log(m); vec4 q=log(s);
  vec3 r=mix(a,b,smoothstep(q.x-1.,q.x,l)); r=mix(r,c,smoothstep(q.x,q.y,l)); r=mix(r,d,smoothstep(q.y,q.z,l)); return mix(r,e,smoothstep(q.z,q.w,l)); }
float inb(vec2 u, float e){ vec2 q=smoothstep(vec2(0.),vec2(e),u)*smoothstep(vec2(0.),vec2(e),1.-u); return q.x*q.y; }
vec4 cub(sampler2D s, vec2 uv){ vec2 n=vec2(textureSize(s,0)), p=uv*n-.5, i=floor(p), f=p-i, w=mix(f,f*f*(3.-2.*f),.7); return texture(s,(i+w+.5)/n); }
void main(){
  vec2 p=g*uW, fl=(texture(uFl,((p-uFO)/uFs+.5)/vec2(textureSize(uFl,0))).rg*255.-128.)/5.;
  vec4 a=cub(uA,(p-fl*uF*uDt)/uW), b=cub(uB,(p+fl*(1.-uF)*uDt)/uW);
  float r=mix(a.r,b.r,uF), sn=smoothstep(.12,.8,mix(a.g,b.g,uF));
  vec4 el=texture(uEl,g);
  if(uHd>0.){ vec2 w=(h-uJ*(fl*uHs))*4.-uHO; w*=.5; float in2=step(0.,w.x)*step(0.,w.y)*step(w.x,1.)*step(w.y,1.); r=mix(r,texture(uH,w,uHb).r,uHd*in2*el.b); }
  r*=inb(g,.004);
  float m=mm(r), al=smoothstep(.038,.1,r);
  vec3 cr=ramp(m,vec3(.14,.33,.60),vec3(.20,.48,.80),vec3(.22,.76,.91),vec3(1.,.86,.40),vec3(.96,.38,.18),vec4(.4,2.,9.,45.));
  vec3 cs=ramp(m,vec3(.42,.35,.74),vec3(.56,.48,.90),vec3(.77,.71,1.),vec3(1.),vec3(1.),vec4(.25,.9,2.6,6.));
  vec3 c=mix(cr,cs,sn); float alp=al*mix(.66,.96,smoothstep(.1,.45,r));
  if(uSel>.5){ float keep=uSel<1.5?1.-sn:uSel<2.5?sn:0.; c=mix(vec3(dot(c,vec3(.3,.55,.15)))*.55+vec3(.05,.05,.06),c,keep); alp*=mix(.30,1.,keep); }
  float up=0.;
  if(uUp>0.){ float sl=texture(uSl,(g*(uSn-1.)+.5)/uSn).r*5100., z=(el.r*16.+el.g/16.)*255.; up=uUp*.34*smoothstep(sl-40.,sl+40.,z); }
  vec3 v=vec3(.60,.57,.78)*up; o=vec4(c*alp+v*(1.-alp),alp+up*(1.-alp))*uOp;
}`;
const NAMES = ['uM', 'uW', 'uSn', 'uHO', 'uFO', 'uJ', 'uF', 'uDt', 'uHd', 'uHs', 'uSel', 'uUp', 'uFs', 'uOp', 'uHb', 'uA', 'uB', 'uH', 'uFl', 'uEl', 'uSl'] as const;
/** Mesh of the picture: fine enough that the 250-m position is right to a few metres between the nodes. */
const MX = 48, MY = 60;

export class HdLayer implements CustomLayerInterface {
  readonly id = 'hd-radar';
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;
  /** What to draw; the owner changes these and asks the map for a repaint. */
  pair: HdPair | null = null;
  sel = 0;
  /** 0…1 tint of the land above the snow line, weight of the 250-m picture and its distance in steps of 10 minutes */
  up = 0;
  sharp = 0;
  sharpDt = 0;
  /** coarser steps of the 250-m picture from further away: single cells would only flicker there */
  blur = 0;
  opacity = 1;

  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private count = 0;
  private u = {} as Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  private frames: { id: string; tex: WebGLTexture; used: number }[] = [];
  private tick = 0;
  private flow: WebGLTexture | null = null;
  private line: WebGLTexture | null = null;
  private relief: WebGLTexture | null = null;
  private hd: WebGLTexture | null = null;
  private blank: WebGLTexture | null = null;
  private meta: DachMeta | null = null;
  private metaNew = false;
  private reliefNew: ImageBitmap | null = null;
  private tiles: HdTiles | null = null;
  private tilesNew = false;
  private onFail: () => void;
  constructor(onFail: () => void) { this.onFail = onFail; }

  setMeta(m: DachMeta) { this.meta = m; this.metaNew = true; }
  setRelief(b: ImageBitmap) { this.reliefNew = b; }
  setTiles(t: HdTiles | null) { this.tiles = t; this.tilesNew = !!t; }
  get tilesMs(): number | null { return this.tiles?.ms ?? null; }

  onAdd(_map: MlMap, g: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = g as WebGL2RenderingContext;
    if (typeof gl.createVertexArray !== 'function') { this.onFail(); return; }
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader'); return x; };
    try {
      const p = gl.createProgram()!; const a = sh(gl.VERTEX_SHADER, VS), b = sh(gl.FRAGMENT_SHADER, FS);
      gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); gl.deleteShader(a); gl.deleteShader(b);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
      this.prog = p;
    } catch (e) { console.warn('[hd-radar]', e); this.onFail(); return; }
    this.gl = gl;
    for (const n of NAMES) this.u[n] = gl.getUniformLocation(this.prog, n);
    const v: number[] = [], ix: number[] = [], my = (y: number) => (1 - (DACH_MT - (y / DACH_H) * (DACH_MT - DACH_MB)) / Math.PI) / 2;
    for (let j = 0; j <= MY; j++) for (let i = 0; i <= MX; i++) {
      const x = (i / MX) * DACH_W, y = (j / MY) * DACH_H, lon = dachLon(x);
      v.push((lon + 180) / 360, my(y), i / MX, j / MY, ...hdTex(lon, dachLat(y)));
      if (i < MX && j < MY) { const k = j * (MX + 1) + i; ix.push(k, k + 1, k + MX + 1, k + 1, k + MX + 2, k + MX + 1); }
    }
    this.count = ix.length;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    ['aM', 'aG', 'aH'].forEach((n, i) => { const l = gl.getAttribLocation(this.prog!, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 24, i * 8); });
    gl.bindVertexArray(null);
    this.blank = this.tex(1, 1, 1, new Uint8Array([0]));
    if (this.meta) this.metaNew = true;
    if (this.tiles) this.tilesNew = true;
  }
  onRemove() {
    const gl = this.gl; if (!gl) return;
    for (const t of [this.flow, this.line, this.relief, this.hd, this.blank, ...this.frames.map((f) => f.tex)]) if (t) gl.deleteTexture(t);
    gl.deleteProgram(this.prog); gl.deleteVertexArray(this.vao);
    this.frames = []; this.flow = this.line = this.relief = this.hd = this.blank = null; this.gl = null; this.prog = null;
  }

  private tex(w: number, h: number, ch: 1 | 2, d: Uint8Array | null): WebGLTexture {
    const gl = this.gl!, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t); this.plain();
    gl.texImage2D(gl.TEXTURE_2D, 0, ch === 1 ? gl.R8 : gl.RG8, w, h, 0, ch === 1 ? gl.RED : gl.RG, gl.UNSIGNED_BYTE, d);
    this.smooth(); return t;
  }
  /** The map leaves its own unpack settings behind. */
  private plain() {
    const gl = this.gl!;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }
  private smooth() {
    const gl = this.gl!;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  /** At most four pictures on the graphics card; the one unused longest gives way. */
  private frame(id: string, d: Uint8Array): WebGLTexture {
    const gl = this.gl!; let f = this.frames.find((q) => q.id === id);
    if (!f) {
      if (this.frames.length < 4) this.frames.push((f = { id, tex: this.tex(DACH_W, DACH_H, 2, d), used: 0 }));
      else { f = this.frames.reduce((p, q) => (q.used < p.used ? q : p)); f.id = id; gl.bindTexture(gl.TEXTURE_2D, f.tex); this.plain(); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, DACH_W, DACH_H, gl.RG, gl.UNSIGNED_BYTE, d); }
    }
    f.used = ++this.tick; return f.tex;
  }

  private upload() {
    const gl = this.gl!, m = this.meta!;
    if (this.metaNew) {
      this.metaNew = false;
      const f = m.flow, n = f.nx * f.ny, b = new Uint8Array(n * 2), by = (v: number) => Math.max(0, Math.min(255, Math.round(v * 5 + 128)));
      for (let i = 0; i < n; i++) { b[2 * i] = by(f.vx[i]); b[2 * i + 1] = by(f.vy[i]); }
      if (this.flow) gl.deleteTexture(this.flow); this.flow = this.tex(f.nx, f.ny, 2, b);
      if (this.line) gl.deleteTexture(this.line); this.line = null;
      if (m.snowLine) this.line = this.tex(m.snowLine.nx, m.snowLine.ny, 1, Uint8Array.from(m.snowLine.v, (v) => Math.max(0, Math.min(255, Math.round(v / 20)))));
    }
    if (this.reliefNew) {
      this.relief = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.relief); this.plain();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.reliefNew); this.smooth(); this.reliefNew = null;
    }
    if (this.tilesNew && this.tiles) {
      this.tilesNew = false; const zero = new Uint8Array(HD_TW * HD_TH);
      this.hd ??= this.tex(HD_TW * 2, HD_TH * 2, 1, null);
      gl.bindTexture(gl.TEXTURE_2D, this.hd); this.plain();
      this.tiles.data.forEach((d, i) => gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % 2) * HD_TW, (i >> 1) * HD_TH, HD_TW, HD_TH, gl.RED, gl.UNSIGNED_BYTE, d ?? zero));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  render(_g: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const gl = this.gl, q = this.pair; if (!gl || !this.prog || !q || !this.meta) return;
    gl.activeTexture(gl.TEXTURE0);
    this.upload();
    const A = this.frame(q.a.id, q.a.data), B = this.frame(q.b.id, q.b.data), sharp = this.tiles && this.hd && this.relief ? this.sharp : 0, f = this.meta.flow, u = this.u;
    gl.useProgram(this.prog);
    [A, B, this.hd ?? this.blank, this.flow, this.relief ?? this.blank, this.line ?? this.blank].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.bindSampler(i, null); });
    (['uA', 'uB', 'uH', 'uFl', 'uEl', 'uSl'] as const).forEach((n, i) => gl.uniform1i(u[n], i));
    gl.uniformMatrix4fv(u.uM, false, args.defaultProjectionData.mainMatrix as unknown as Float32List);
    gl.uniform2f(u.uW, DACH_W, DACH_H); gl.uniform2f(u.uFO, f.x0, f.y0); gl.uniform1f(u.uFs, f.step);
    gl.uniform1f(u.uF, q.f); gl.uniform1f(u.uDt, q.dt); gl.uniform1f(u.uSel, this.sel); gl.uniform1f(u.uOp, this.opacity);
    gl.uniform1f(u.uUp, this.relief && this.line ? this.up : 0); gl.uniform2f(u.uSn, this.meta.snowLine?.nx ?? 2, this.meta.snowLine?.ny ?? 2);
    gl.uniform1f(u.uHd, sharp); gl.uniform1f(u.uHs, this.sharpDt); gl.uniform1f(u.uHb, this.blur); gl.uniform2f(u.uHO, this.tiles?.tx ?? 0, this.tiles?.ty ?? 0);
    gl.uniformMatrix2fv(u.uJ, false, JAC);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false);   // the opaque mask above keeps its place (see `scalar/RainLayer.ts`)
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

/** Change of the 250-m position per cell of the picture, in the middle of Germany (only for shifts of a few kilometres). */
const JAC = (() => {
  const x = 380, y = 480, at = (a: number, b: number) => hdTex(dachLon(a), dachLat(b)), o = at(x, y), p = at(x + 10, y), q = at(x, y + 10);
  return new Float32Array([(p[0] - o[0]) / 10, (p[1] - o[1]) / 10, (q[0] - o[0]) / 10, (q[1] - o[1]) / 10]);
})();
