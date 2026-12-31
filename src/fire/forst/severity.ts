/**
 * How severely a fire burnt, from two Sentinel-2 scenes (audit/brand-dossier-lage-forst.md): NBR before − NBR after, in the usual US
 * classes. Inside the mapped burnt area (EFFIS) every pixel counts; without a mapping only what shows a clear change inside the
 * outline of the heat signals, and no fields (harvest looks like fire).
 */
import { fetchS2CogRef, fetchS2PreCogRef, fetchS2Scenes, type S2CogRef } from '../detail/fireSatImagery';
import { DNBR_CLASSES } from '../detail/burnIndex';
import { pixelOf } from '../detail/sentinelGeo';
import { isoDayUtc } from '../detail/fireWeatherAtPoint';
import { prepareWcSampler, wcEnabled } from '../detail/worldCover';
import { readRgb, readWindow, type UtmGrid } from '../detail/cogWindow';
import { rasterRings, type Frame, type Km } from '../lage/lageGeo';

/** 0 hardly changed · 1 light · 2 medium · 3 severe · 4 very severe · 5 under clouds. */
export const SEVERITY = [
  { name: 'kaum verändert', colour: '#7fa878' }, { name: 'leicht', colour: '#f0b34a' }, { name: 'mittel', colour: '#ff7a28' },
  { name: 'schwer', colour: '#d62a1e' }, { name: 'sehr schwer', colour: '#7a1050' }, { name: 'unter Wolken', colour: '#c9c2b0' },
] as const;
const RGBA = [[60, 140, 70, 70], [255, 195, 80, 200], [255, 122, 40, 225], [214, 42, 30, 235], [122, 16, 80, 240]];
const EDGE = DNBR_CLASSES.map((c) => c.min);
export const classOf = (d: number): number => { let k = 0; while (k < EDGE.length && d >= EDGE[k]) k++; return k; };

export interface Severity {
  /** Hectares per class of `SEVERITY`. */
  ha: number[];
  mapped: boolean;
  /** Size of the outline everything is counted in, ha. */
  totalHa: number;
  before: string; after: string; /** Second scene that filled cloud gaps. */ fill: string | null;
  /** Pictures on one grid; `sev` is transparent outside the outline. */
  pics: { before: HTMLCanvasElement; after: HTMLCanvasElement; sev: HTMLCanvasElement };
  grid: UtmGrid;
  /** Severe or worse at a point (km); for the share on steep ground. */
  severeAt: (x: number, y: number) => boolean;
}
export type SeverityResult = { kind: 'ok'; data: Severity } | { kind: 'none'; reason: string };

export const AFTER_WINDOW_DAYS = 60;
const DAY = 86_400_000, NODATA = NaN;

/** Clouds, shadow, snow, saturation, no data in the scene classification: such a pixel says nothing about the fire. */
const cloudy = (c: number, pre: boolean): boolean => c === 0 || c === 1 || c === 8 || c === 9 || c === 10 || c === 11 || (pre && c === 3);

export function dnbr(preN: ArrayLike<number>, preS: ArrayLike<number>, postN: ArrayLike<number>, postS: ArrayLike<number>, preC: ArrayLike<number> | null, postC: ArrayLike<number> | null): Float32Array {
  const out = new Float32Array(preN.length);
  for (let i = 0; i < out.length; i++) {
    const a = preN[i], b = preS[i], c = postN[i], d = postS[i];
    out[i] = !a || !b || !c || !d || (preC && cloudy(preC[i], true)) || (postC && cloudy(postC[i], false)) ? NODATA : (a - b) / (a + b) - (c - d) / (c + d);
  }
  return out;
}

/** Hectares per class; scaled to the mapped size when there is one, so that the bars add up to the figure in the tab "Brand". */
export function tally(d: Float32Array, mask: Uint8Array, pxHa: number, mappedHa: number | null, field: ArrayLike<number> | null): { ha: number[]; totalHa: number } {
  const n = [0, 0, 0, 0, 0, 0];
  let all = 0;
  for (let i = 0; i < d.length; i++) {
    if (!mask[i]) continue;
    all++;
    if (Number.isNaN(d[i])) n[5]++; else if (field && (field[i] === 40 || field[i] === 50 || field[i] === 80)) n[0]++; else n[classOf(d[i])]++;
  }
  const totalHa = mappedHa ?? all * pxHa, k = all ? totalHa / all : 0;
  return { ha: n.map((v) => v * k), totalHa };
}

function box(rings: readonly (readonly Km[])[]): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rings) for (const [x, y] of r) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
  return [a, b, c, d];
}
/** Grid around the outline, upright 3:4 to 4:3, with some land around it. */
export function severityGrid(f: Frame, rings: readonly (readonly Km[])[]): UtmGrid {
  const [a, b, c, d] = box(rings), cx = (a + c) / 2, cy = (b + d) / 2;
  let w = Math.max(1.2, (c - a) * 1.25), h = Math.max(1.2, (d - b) * 1.25);
  if (w / h < 0.76) w = h * 0.76; if (w / h > 1.3) h = w / 1.3;
  const step = Math.max(w, h) <= 11 ? 20 : Math.max(w, h) <= 24 ? 40 : 80, e0 = Math.round((f.e0 + (cx - w / 2) * 1000) / step) * step, n0 = Math.round((f.n0 + (cy + h / 2) * 1000) / step) * step;
  return { epsg: f.epsg, e0, n0, w: Math.round((w * 1000) / step), h: Math.round((h * 1000) / step), stepM: step };
}
export const maskOf = (g: UtmGrid, f: Frame, rings: readonly (readonly Km[])[]): Uint8Array => rasterRings(rings, (g.e0 - f.e0) / 1000, (g.n0 - f.n0) / 1000, g.stepM / 1000, g.w, g.h);
const canvasOf = (im: ImageData): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d')!.putImageData(im, 0, 0); return c; };

interface Bands { n: ArrayLike<number>; s: ArrayLike<number>; c: ArrayLike<number> | null }
async function bands(ref: S2CogRef, g: UtmGrid, scl: ArrayLike<number> | null): Promise<Bands> {
  const b = ref.bands!, [n, s, c] = await Promise.all([readWindow(b.nir08, ref, g), readWindow(b.swir22, ref, g), scl ?? (b.scl ? readWindow(b.scl, ref, g).then((x) => x.data).catch(() => null) : null)]);
  return { n: n.data, s: s.data, c };
}

/**
 * Throws only when the sources do not answer; "no clear picture yet" is a result with its reason.
 * `rings` in km of the frame.
 */
export async function loadSeverity(q: { lat: number; lon: number; firstMs: number; lastMs: number }, f: Frame, rings: readonly (readonly Km[])[], mappedHa: number | null, mapped: boolean, nowMs: number): Promise<SeverityResult> {
  const g = severityGrid(f, rings), mask = maskOf(g, f, rings), n = mask.reduce((s, v) => s + v, 0), pxHa = (g.stepM * g.stepM) / 10_000;
  if (n < 25) return { kind: 'none', reason: 'Die Fläche ist zu klein für die Satellitenpixel von 20 m.' };
  const from = q.lastMs + 6 * 3_600_000, to = Math.min(nowMs, q.lastMs + AFTER_WINDOW_DAYS * DAY);
  if (to <= from) return { kind: 'none', reason: 'Es brennt noch oder ist gerade erst vorbei. Ein Bild nach dem Brand gibt es noch nicht.' };
  const scenes = (await fetchS2Scenes(q.lat, q.lon, from, to)).filter((s) => s.cloudPct == null || s.cloudPct < 85);
  const days = [...new Set(scenes.map((s) => isoDayUtc(s.ms)))].sort();
  if (!days.length) return { kind: 'none', reason: 'Seit dem Brand war der Himmel bei jedem Überflug bedeckt.' };
  // Clear share over the fire itself: the cloud figure of a scene covers 110 × 110 km.
  const cloudOf = (d: string) => Math.min(...scenes.filter((s) => isoDayUtc(s.ms) === d).map((s) => s.cloudPct ?? 50));
  // Trees go on dying for weeks after the fire, later the season itself changes the forest: best is a picture from about day 25.
  const off = (d: string) => Math.abs((Date.parse(d) - q.lastMs) / DAY - 25);
  const pick = days.slice().sort((a, b) => cloudOf(a) + off(a) - cloudOf(b) - off(b)).slice(0, 5);
  const seen = (await Promise.all(pick.map(async (day) => {
    const ref = await fetchS2CogRef(q.lat, q.lon, day, pixelOf);
    if (!ref?.bands?.scl) return null;
    const c = (await readWindow(ref.bands.scl, ref, g)).data;
    let ok = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i] && !cloudy(c[i], false)) ok++;
    return { day, ref, c, clear: ok / n };
  }))).filter((x) => x != null).sort((a, b) => b.clear - off(b.day) * 0.01 - (a.clear - off(a.day) * 0.01));
  const base = seen[0];
  if (!base || base.clear < 0.4) return { kind: 'none', reason: 'Seit dem Brand lagen bei jedem Überflug Wolken über der Fläche.' };
  const fireDay = isoDayUtc(q.firstMs), pre = base.ref.square ? await fetchS2PreCogRef(q.lat, q.lon, fireDay, base.ref.square, pixelOf) : null;
  if (!pre?.ref.bands) return { kind: 'none', reason: 'In den fünf Wochen vor dem Brand gibt es kein klares Bild zum Vergleich.' };
  const more = base.clear < 0.98 ? seen.slice(1).find((x) => x.clear > 0.4 && x.ref.square === base.ref.square) ?? null : null;
  const fine: UtmGrid = { ...g, stepM: g.stepM / 2, w: g.w * 2, h: g.h * 2 };
  const [a, b, c, wc, picB, picA] = await Promise.all([
    bands(pre.ref, g, null), bands(base.ref, g, base.c), more ? bands(more.ref, g, more.c).catch(() => null) : null,
    mapped || !wcEnabled() ? null : prepareWcSampler(q.lat, q.lon, () => undefined).then((w) => w?.(g.epsg, g.e0, g.n0, g.stepM, g.w, g.h, () => undefined) ?? null).catch(() => null),
    readRgb(pre.ref, fine), readRgb(base.ref, fine),
  ]);
  const d = dnbr(a.n, a.s, b.n, b.s, a.c, b.c);
  let filled = 0;
  if (c) { const e = dnbr(a.n, a.s, c.n, c.s, a.c, c.c); for (let i = 0; i < d.length; i++) if (Number.isNaN(d[i]) && !Number.isNaN(e[i])) { d[i] = e[i]; if (mask[i]) filled++; } }
  const t = tally(d, mask, pxHa, mappedHa, wc), sev = new ImageData(fine.w, fine.h);
  // Smooth between the 20 m pixels, then into classes: the picture gets soft edges, the hectares above stay per pixel.
  const at = (i: number, j: number) => { const k = Math.max(0, Math.min(g.h - 1, j)) * g.w + Math.max(0, Math.min(g.w - 1, i)); return wc && (wc[k] === 40 || wc[k] === 50 || wc[k] === 80) ? 0 : d[k]; };
  for (let j = 0, o = 0; j < fine.h; j++) for (let i = 0; i < fine.w; i++, o += 4) {
    if (!mask[(j >> 1) * g.w + (i >> 1)]) continue;
    const x = i / 2 - 0.25, y = j / 2 - 0.25, x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0;
    let val = (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
    if (Number.isNaN(val)) val = at(i >> 1, j >> 1);
    if (Number.isNaN(val)) continue;
    const k = classOf(val);
    if (!mapped && k === 0) continue;
    sev.data.set(RGBA[k], o);
  }
  const severeAt = (x: number, y: number): boolean => { const i = Math.floor((x * 1000 + f.e0 - g.e0) / g.stepM), j = Math.floor((g.n0 - f.n0 - y * 1000) / g.stepM); return i >= 0 && j >= 0 && i < g.w && j < g.h && classOf(at(i, j)) >= 3; };
  return { kind: 'ok', data: { ...t, mapped, before: pre.dayIso, after: base.day, fill: filled > n * 0.01 && more ? more.day : null, pics: { before: canvasOf(picB), after: canvasOf(picA), sev: canvasOf(sev) }, grid: g, severeAt } };
}
