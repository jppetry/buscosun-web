/** Vertical section — fetching: terrain, names, height cube, buscosun Fusion per column, cloud ceiling, weather balloon. */
import { readTile } from '../../dashboard/sky/mvt';
import { loadElevationLookup, type ElevationGrid } from '../../fusion/elevation';
import { pickCountry } from '../../pointForecast/clustering';
import { fusionSourceOf } from '../../pointForecast/fusion/fusionRelease';
import { getFusionForecast } from '../../pointForecast/fusionForecast';
import { haversineMeters, lineBounds, lineLengthMeters, resampleLine, type GeoPoint } from '../../threed/sectionGeometry';
import type { Location } from '../../types';
import { ATMO_GRID, ATMO_STEPS, GRID_NX, GRID_NY, TILE_CELLS, checkColumnStep, runMs } from '../atmoContract';
import { loadAtmoIndex, loadAtmoTile, type AtmoTile } from '../atmoSounding';
import { loadThermalField } from '../atmoThermal';
import { fetchMeasuredForLine } from '../radiosonde';
import { DZ, HOURS, K, N, botOf, buildField, estimateField, topOf, type Balloon, type Column, type GroundHour, type Model, type Node, type Section, type Spot, type Terrain } from './field';
import { airSpots, bearing, knownFor, knownSpots, layLines, mainAndLow, pickSpots, toPoints, SEARCH_KM, type Dir, type KnownPlace, type Named } from './line';

const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });
const HOUR = 3_600_000, KM = 111.32, rad = Math.PI / 180;
type Box = { latMin: number; latMax: number; lonMin: number; lonMax: number };

// ---------- terrain
const demCache = new Map<string, Promise<ElevationGrid>>();
/** Failed tiles come back as holes, not as an error: forget the grid, or a second try would find the same holes. */
const noTerrain = () => { demCache.clear(); return new Error('Gelände nicht geladen'); };
function dem(b: Box, zoom: number): Promise<ElevationGrid> {
  const key = [zoom, b.latMin, b.latMax, b.lonMin, b.lonMax].map((v) => v.toFixed(3)).join();
  let p = demCache.get(key);
  if (!p) { p = loadElevationLookup({ lngMin: b.lonMin, lngMax: b.lonMax, latMin: b.latMin, latMax: b.latMax }, zoom); p.catch(() => demCache.delete(key)); demCache.set(key, p); while (demCache.size > 4) demCache.delete(demCache.keys().next().value!); }
  return p;
}

export interface Lines { known: KnownPlace | null; quer: { pts: GeoPoint[]; label: string }; laengs: { pts: GeoPoint[]; label: string }; summit: boolean }
/** The two lines of a place: fixed for the known sections, otherwise laid from the terrain. */
export async function linesFor(l: Location, signal: AbortSignal): Promise<Lines> {
  const q = knownFor(l);
  if (q) return { known: q, quer: { pts: toPoints(q.quer.pts), label: q.quer.label }, laengs: { pts: toPoints(q.laengs.pts), label: q.laengs.label }, summit: q.quer.spots.some(([n, t]) => t !== 't' && n === q.loc.name) };
  const d = SEARCH_KM / KM + 0.01, c = Math.cos(l.lat * rad), g = await dem({ latMin: l.lat - d, latMax: l.lat + d, lonMin: l.lon - d / c, lonMax: l.lon + d / c }, 10);
  signal.throwIfAborted();
  if (!Number.isFinite(g.sample(l.lon, l.lat))) throw noTerrain();
  const r = layLines(l, (lon, lat) => g.sample(lon, lat));
  return { known: null, quer: r.quer, laengs: r.laengs, summit: r.quer.summit };
}

/** Relief of the map square as a picture (light from the north-west). */
function relief(g: ElevationGrid, la: number, lo: number, km: number): string {
  const P = 480, W = P + 2, H = new Float32Array(W * W), c = Math.cos(la * rad), half = km / 2 / KM;
  let mn = Infinity, mx = -Infinity;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const z = g.sample(lo + (((x / (P + 1)) * 2 - 1) * half) / c, la - ((y / (P + 1)) * 2 - 1) * half), v = Number.isFinite(z) ? z : 0; H[y * W + x] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
  const cv = document.createElement('canvas'), o = (cv.width = cv.height = P, cv.getContext('2d'));
  if (!o) return '';
  const im = o.createImageData(P, P), px = (km * 1000) / (P + 1), ex = mx - mn < 400 ? 4 : 1.3;
  const st: [number, number[]][] = [[0, [222, 226, 200]], [0.25, [226, 216, 184]], [0.5, [212, 194, 154]], [0.75, [196, 180, 152]], [1, [246, 243, 234]]];
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const i = (y + 1) * W + x + 1, sx = ((H[i + 1] - H[i - 1]) / (2 * px)) * ex, sy = ((H[i + W] - H[i - W]) / (2 * px)) * ex, s = Math.max(0, (sx * 0.5 + sy * 0.5 + 0.72) / Math.hypot(sx, sy, 1)), f = Math.min(1, Math.max(0, (H[i] - mn) / Math.max(300, mx - mn)));
    let j = 0;
    while (j < 3 && st[j + 1][0] < f) j++;
    const u = (f - st[j][0]) / (st[j + 1][0] - st[j][0]), q = (y * P + x) * 4;
    for (let k = 0; k < 3; k++) im.data[q + k] = Math.min(255, (st[j][1][k] + (st[j + 1][1][k] - st[j][1][k]) * u) * (0.42 + 0.8 * s));
    im.data[q + 3] = 255;
  }
  o.putImageData(im, 0, 0);
  return cv.toDataURL('image/jpeg', 0.82);
}

export async function loadTerrain(pts: GeoPoint[], signal: AbortSignal): Promise<Terrain> {
  const km = lineLengthMeters(pts) / 1000, zoom = km < 50 ? 11 : km < 110 ? 10 : km < 220 ? 9 : 8, b = lineBounds(pts, 0), la = (b.latMin + b.latMax) / 2, lo = (b.lonMin + b.lonMax) / 2, c = Math.cos(la * rad);
  const span = Math.max((b.latMax - b.latMin) * KM, (b.lonMax - b.lonMin) * KM * c, 4) * 1.28, half = Math.max(span / 2, span / 2.56 + 9) / KM + 0.01;
  const g = await dem({ latMin: la - half, latMax: la + half, lonMin: lo - half / c, lonMax: lo + half / c }, zoom);
  signal.throwIfAborted();
  const cs = resampleLine(pts, N), raw = cs.map((q) => g.sample(q.lon, q.lat));
  if (raw.filter(Number.isFinite).length < N * 0.9) throw noTerrain();
  let last = raw.find(Number.isFinite)!;
  const ter = raw.map((v) => Math.round((last = Number.isFinite(v) ? v : last)));
  const be = bearing(pts[0], pts[pts.length - 1]), nx = -Math.cos(be * rad), ny = Math.sin(be * rad);
  // What stands behind the line: the reader looks across it, left = start. Highest terrain per distance band.
  const behind = (d0: number, d1: number) => cs.map((q) => { let m = 0; for (let d = d0; d <= d1; d += 150) { const s = d / 111_320, z = g.sample(q.lon + (nx * s) / c, q.lat + ny * s); if (z > m) m = z; } return Math.round(m); });
  const line = cs.filter((_, i) => i % 3 === 0 || i === N - 1).map((q): [number, number] => [q.lat, q.lon]);
  const kc = resampleLine(pts, K * 4), br = Array.from({ length: K }, (_, i) => { const a = kc[Math.max(0, i * 4 - 2)], e = kc[Math.min(kc.length - 1, i * 4 + 3)]; return bearing(a, e); });
  return { km, ter, ridge: [behind(3500, 8500), behind(900, 3500)], line, br, be, map: { la, lo, km: span, img: relief(g, la, lo, span) } };
}

// ---------- names of places and summits beside the line (OpenStreetMap, OpenFreeMap tiles)
const PLANET = 'https://tiles.openfreemap.org/planet';
let template: Promise<string> | null = null;
const tileUrl = () => (template ??= fetch(PLANET).then((r) => { if (!r.ok) throw new Error(`tiles ${r.status}`); return r.json() as Promise<{ tiles: string[] }>; }).then((j) => j.tiles[0]).catch((e) => { template = null; throw e; }));
const RANK: Record<string, number> = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 5 };
const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z, tileY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * 2 ** z;
async function loadNames(pts: GeoPoint[], signal: AbortSignal): Promise<Named[]> {
  const km = lineLengthMeters(pts) / 1000, url = await tileUrl(), want = new Map<string, [number, number]>();
  let z = 12;
  for (; z >= 8; z--) {
    want.clear();
    const pad = 1.3 / (40_075 * Math.cos(pts[0].lat * rad)) * 2 ** z;
    for (const c of resampleLine(pts, Math.max(12, Math.ceil(km)))) for (const dx of [-pad, pad]) for (const dy of [-pad, pad]) { const x = Math.floor(tileX(c.lon, z) + dx), y = Math.floor(tileY(c.lat, z) + dy); want.set(`${x}/${y}`, [x, y]); }
    if (want.size <= 18) break;
  }
  const out: Named[] = [];
  await Promise.all([...want.values()].map(async ([x, y]) => {
    const r = await fetch(url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal, priority: 'low' } as RequestInit);
    if (r.status === 204 || !r.ok) return;
    const t = readTile(await r.arrayBuffer(), ['place', 'mountain_peak']);
    for (const [layer, l] of Object.entries(t)) for (const f of l.features) {
      const g = f.geom[0], n = String(f.tags['name:de'] ?? f.tags['name:latin'] ?? f.tags.name ?? '').trim();
      if (!g || !n) continue;
      const lon = ((x + g[0] / l.extent) / 2 ** z) * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + g[1] / l.extent)) / 2 ** z))) / rad, cls = String(f.tags.class ?? '');
      if (layer === 'place') { if (RANK[cls] != null && !/^Siedlung\b/.test(n)) out.push({ n, kind: 't', rank: RANK[cls], lat, lon, e: null }); }
      else if (/^(peak|volcano|saddle)$/.test(cls)) out.push({ n, kind: cls === 'saddle' ? 's' : 'p', rank: 0, lat, lon, e: Number(f.tags.ele) || null });
    }
  }));
  const seen = new Set<string>();
  return out.filter((q) => { const key = `${q.n}|${q.lat.toFixed(2)}|${q.lon.toFixed(2)}`; return !seen.has(key) && !!seen.add(key); });
}

// ---------- height cube
interface Cube { need: { c: Column; w: number }[][]; H: number; run: number; cols: number }
async function loadCube(cs: GeoPoint[], t0: number, signal: AbortSignal): Promise<Cube> {
  if (new URLSearchParams(window.location.search).get('snd') === 'eu') throw new Error('abgeschaltet (?snd=eu)');
  const g = ATMO_GRID, at = cs.map((c) => ({ fy: (c.lat - g.latMin) / g.step, fx: (c.lon - g.lonMin) / g.step }));
  if (at.some((p) => !(p.fy >= 0 && p.fx >= 0 && p.fy <= GRID_NY - 1 && p.fx <= GRID_NX - 1))) throw new Error('die Linie liegt außerhalb des Modellgebiets');
  const index = await loadAtmoIndex(signal), runs = [...index.runs].sort((a, b) => runMs(b.run) - runMs(a.run)).filter((r) => runMs(r.run) <= t0);
  const last = ATMO_STEPS[ATMO_STEPS.length - 1], run = runs.find((r) => (t0 - runMs(r.run)) / HOUR <= last - 6);
  if (!run) throw new Error('kein aktueller Modelllauf');
  const s0 = (t0 - runMs(run.run)) / HOUR, H = Math.min(HOURS, last - s0 + 1), tiles = new Map<string, Promise<AtmoTile>>();
  const col = async (y: number, x: number) => {
    const ty = Math.floor(y / TILE_CELLS), tx = Math.floor(x / TILE_CELLS), key = `${ty}_${tx}`;
    if (!tiles.has(key)) tiles.set(key, loadAtmoTile(run.run, ty, tx, signal));
    const { header, columns } = await tiles.get(key)!;
    return columns[(y - header.y0) * header.nx + (x - header.x0)];
  };
  const kept = new Map<string, Column | null>();
  const read = async (y: number, x: number): Promise<Column | null> => {
    const key = `${y}_${x}`;
    if (!kept.has(key)) {
      const c = await col(y, x), n = c?.z.length ?? 0;
      const ok = !!c && Number.isFinite(c.hsurf) && [0, 6, 12, 18, 24, 30, H - 1].every((h) => h >= H || checkColumnStep(c.z, (id, l) => c.values[id][(s0 + h) * n + l], n).length === 0);
      kept.set(key, ok ? { hsurf: c.hsurf, z: c.z, get: (id, h, l) => c.values[id][(s0 + h) * n + l] } : null);
    }
    return kept.get(key) ?? null;
  };
  const need: Cube['need'] = [];
  for (const { fy, fx } of at) {
    const y = Math.min(GRID_NY - 2, Math.floor(fy)), x = Math.min(GRID_NX - 2, Math.floor(fx)), wy = fy - y, wx = fx - x, q: Cube['need'][number] = [];
    for (const [yy, xx, w] of [[y, x, (1 - wy) * (1 - wx)], [y, x + 1, (1 - wy) * wx], [y + 1, x, wy * (1 - wx)], [y + 1, x + 1, wy * wx]]) if (w > 1e-6) { const c = await read(yy, xx); if (c) q.push({ c, w }); }
    const sum = q.reduce((a, b) => a + b.w, 0);
    if (!sum) throw new Error('keine lesbare Modellsäule an der Linie');
    need.push(q.map((v) => ({ c: v.c, w: v.w / sum })));
  }
  return { need, H, run: runMs(run.run), cols: [...kept.values()].filter(Boolean).length };
}

// ---------- ground forecasts
type Fc = Awaited<ReturnType<typeof getFusionForecast>>;
const fcAt = (p: GeoPoint, signal: AbortSignal) => getFusionForecast({ lat: p.lat, lng: p.lon, country: pickCountry(p.lat, p.lon), hours: HOURS + 1, signal }, 'section');
const fin = (v: number | null | undefined) => (v != null && Number.isFinite(v) ? v : null);
/** One value per hour of the axis; a missing hour stays missing. `e` = height the temperature is brought to. */
function hoursOf(f: Fc, t0: number, H: number, e: number | null): (GroundHour | null)[] {
  const by = new Map(f.hours.map((q) => [Math.round(q.timestamp.getTime() / HOUR), q])), dz = e != null && fin(f.query.elevation) != null ? (f.query.elevation as number) - e : 0;
  return Array.from({ length: H }, (_, h) => {
    const q = by.get(Math.round(t0 / HOUR) + h), w = fin(q?.windSpeed), t = fin(q?.temperature);
    return q && w != null && t != null ? { w: w * 3.6, g: fin(q.gustSpeed) == null ? null : (q.gustSpeed as number) * 3.6, dir: fin(q.windDirection), t: t + 0.0065 * dz, low: fin(q.cloudCoverLow), mid: fin(q.cloudCoverMid), high: fin(q.cloudCoverHigh) } : null;
  });
}
/** At most `n` at the same time, in the order they were asked for. */
function gate(n: number) {
  let busy = 0;
  const wait: (() => void)[] = [];
  return async <T,>(job: () => Promise<T>): Promise<T> => { if (busy >= n) await new Promise<void>((r) => { wait.push(r); }); busy++; try { return await job(); } finally { busy--; wait.shift()?.(); } };
}
async function pool<T>(jobs: (() => Promise<T>)[], n: number): Promise<(T | null)[]> {
  const out: (T | null)[] = jobs.map(() => null);
  let i = 0, fail: unknown = null;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => { while (i < jobs.length) { const k = i++; try { out[k] = await jobs[k](); } catch (e) { fail = e; if ((e as Error)?.name === 'AbortError') throw e; } } }));
  if (out.every((v) => v == null) && fail) throw fail;
  return out;
}

export interface Ask { pts: GeoPoint[]; place: Location | null; known: { p: KnownPlace; dir: Dir } | null; summit: boolean }
export type Step = 'gelaende' | 'wind' | 'boden';

/**
 * Loads a section. `show` is called as soon as the picture is usable (ground from a few points) and again when every column has its own
 * ground forecast; the promise resolves with the last one.
 */
export async function loadSection(a: Ask, signal: AbortSignal, show: (d: Section) => void, step: (s: Step) => void): Promise<Section> {
  const t0 = Math.floor(Date.now() / HOUR) * HOUR, cs = resampleLine(a.pts, K), fixed = a.known ? a.known.p[a.known.dir] : null, short = a.place?.name.split(',')[0].trim() ?? '';
  step('gelaende');
  // Forecasts by position on the line, each asked once. What is known before the terrain arrives starts right away.
  const all = resampleLine(a.pts, N), asked = new Map<number, Promise<Fc>>(), queue = gate(5);
  const fcOf = (x: number) => { const i = Math.round(x * (N - 1)); let p = asked.get(i); if (!p) { p = queue(() => { signal.throwIfAborted(); return fcAt({ lat: all[i].lat, lon: all[i].lon }, signal); }); p.catch(() => {}); asked.set(i, p); } return p; };
  const few = [0, 9, 18, 26, 35].filter((c) => !fixed?.spots.some(([, , x]) => Math.abs(x - c / (K - 1)) < 0.03));
  for (const [, , x] of fixed?.spots ?? []) void fcOf(x).catch(() => {});
  for (const c of few) void fcOf(c / (K - 1)).catch(() => {});
  const cubeP = loadCube(cs, t0, signal).then((c) => ({ c, why: null }), (e: unknown) => { if (signal.aborted) throw e; return { c: null, why: e instanceof TypeError || !(e instanceof Error) ? 'nicht erreichbar' : e.message }; });
  const namesP = fixed ? Promise.resolve<Named[]>([]) : Promise.race([loadNames(a.pts, signal), new Promise<Named[]>((r) => { setTimeout(() => r([]), 6000); })]).catch(() => [] as Named[]);
  const rsP = fetchMeasuredForLine(cs, signal).then((r) => r.measured, () => null);
  cubeP.catch(() => {}); rsP.catch(() => {});
  const ter = await loadTerrain(a.pts, signal), top = topOf(ter.ter);
  let spots: Spot[];
  if (fixed) { spots = knownSpots(fixed).map((s) => { const i = Math.round(s.x * (N - 1)); return { ...s, z: ter.ter[i], e: s.t === 't' ? ter.ter[i] : s.e }; }); if (!spots.some((s) => s.t !== 't')) spots.push(...airSpots(ter.ter)); }
  else spots = pickSpots(await namesP, a.pts, ter.ter, a.place && { name: short, at: a.place, summit: a.summit });
  step('wind');
  const { c: cube, why } = await cubeP, H = cube?.H ?? HOURS;
  const field = cube ? await buildField(cube.need, H, top, pause) : null;
  signal.throwIfAborted();
  step('boden');
  const named = spots.filter((s) => s.t !== 'h'), nodes: Node[] = [], fcs: Fc[] = [];
  const node = async (x: number, e: number | null, s?: Spot) => { const f = await fcOf(x), i = Math.round(x * (N - 1)), z = e ?? ter.ter[i], v = hoursOf(f, t0, H, e ?? null); fcs.push(f); nodes.push({ x, z: fin(f.query.elevation) != null && e == null ? (f.query.elevation as number) : z, v }); if (s) s.v = v; return f; };
  const build = (): Section => {
    const sorted = [...nodes].sort((p, q) => p.x - q.x), m: Model = field && cube ? { ...field, H, cols: cube.cols, run: cube.run, est: false, why: null } : estimateField(ter, sorted, H, top, why ?? 'keine Modelldaten');
    return { ...ter, ...m, t0, top: Math.min(top, (m.nz - 2) * DZ), bot: botOf(ter.ter, top), spots, ...mainAndLow(spots, a.known?.dir === 'quer' ? a.known.p.main : undefined, a.known?.p.low, short), nodes: sorted, source: fusionSourceOf(fcs), ceil: field ? undefined : null, balloon, soil: new Map() };
  };
  // First the named places and a few columns: enough for a true picture. Then every column with its own forecast.
  const rest = Array.from({ length: K }, (_, c) => c).filter((c) => !few.includes(c));
  let balloon: Balloon | null = null;
  const probe = await node(named[0].x, named[0].e, named[0]), fast = fusionSourceOf([probe]) === 'fusion';
  await pool([...named.slice(1).map((s) => () => node(s.x, s.e, s)), ...few.map((c) => () => node(c / (K - 1), null))], 9);
  const m = await rsP.catch(() => null);
  if (m) balloon = { name: m.name, at: m.launchMs, x: m.distanceM / 1000 / ter.km, km: m.distanceKm, levels: m.levels.filter((l) => l.windKmh != null && l.zM < top + 400).map((l) => ({ z: l.zM, w: l.windKmh!, dir: l.windDirDeg, t: l.tC })) };
  signal.throwIfAborted();
  let d = build();
  show(d);
  const ceilP = field ? loadCeiling(a.pts, cs, t0, H, signal) : Promise.resolve(null);
  // The live fallback asks many services per point: there the few points stay.
  if (fast) { await pool(rest.map((c) => () => node(c / (K - 1), null)), 4); signal.throwIfAborted(); }
  const ceil = await ceilP;
  signal.throwIfAborted();
  d = { ...build(), ceil };
  show(d);
  return d;
}

/** Cloud ceiling of the DWD model per hour and column; null when the run does not carry it. */
async function loadCeiling(pts: GeoPoint[], cs: GeoPoint[], t0: number, H: number, signal: AbortSignal): Promise<Section['ceil']> {
  const box = lineBounds(pts, 0.03), out: (number | null)[][] = [];
  for (let h = 0; h < H; h++) {
    const { field } = await loadThermalField(box, t0 + h * HOUR, signal);
    if (!field && h === 0) return null;
    out.push(cs.map((c) => { const v = field?.fields(c.lat, c.lon)?.ceiling; return !v || v.value == null ? null : v.value <= 0 || v.value > 15_000 ? 0 : Math.round(v.value) * (v.capped ? -1 : 1); }));
  }
  return out;
}

/** Where a point of the map lies on the line (old links carry a marker as coordinates). */
export const shareOnLine = (m: GeoPoint, line: [number, number][]): number | null => { let b = -1, best = 4000; line.forEach(([lat, lon], i) => { const d = haversineMeters(m, { lat, lon }); if (d < best) { best = d; b = i; } }); return b < 0 ? null : b / (line.length - 1); };
