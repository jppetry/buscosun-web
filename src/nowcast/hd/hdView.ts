/**
 * HD rain radar — the map: the weather map's dark base map with its light roads and names, the radar layer below the borders, the
 * sand mask around the three countries, on top the place, the approach line and the hail cells. No React in here.
 */
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadDachMask } from '../../countryMask';
import { WEATHER_BASEMAP_STYLE, addOrientationLayers, firstBoundaryLayerId, germanBasemapLabels, weatherLabelContrast } from '../../map/weatherBasemap';
import reliefUrl from '../../radar/dach/relief.png?url';
import landUrl from '../../radar/dach/land.png?url';
import { DACH_H, DACH_LAT0, DACH_LAT1, DACH_LON0, DACH_LON1, DACH_W, dachLat, dachLon, dachRvStamp, dachX, dachY } from '../../sources/radarDach';
import { hdUrl, type HdFeed } from './hdFeed';
import { HD_TH, HD_TW, HdLayer, hdTex, type HdTiles } from './hdLayer';
import { HD_WET, hdTone, hdUpstream, type HdCountry, type HdKind } from './hdSay';
import { hdAt, hdHailAt, hdPair, type HdStack } from './hdStack';

export interface HdCam { lat: number; lon: number; zoom: number }
/** The three countries with a little air. */
const ALL: [[number, number], [number, number]] = [[5.8, 45.75], [17.2, 55.1]];
/** CSS pixels per cell at zoom 0. */
const CELL_PX = (((DACH_LON1 - DACH_LON0) / DACH_W) * 512) / 360;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const SAND = '#E0D6BE', FONT = ['Noto Sans Bold'];

// --- height and country (two small pictures of the page) ------------------------------------------------------------------
interface Pix { w: number; h: number; d: Uint8ClampedArray; bmp: ImageBitmap }
async function pixels(url: string): Promise<Pix> {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0);
  return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data, bmp };
}
const cell = (p: Pix, x: number, y: number): number => (Math.min(p.h - 1, Math.floor((y / DACH_H) * p.h)) * p.w + Math.min(p.w - 1, Math.floor((x / DACH_W) * p.w))) * 4;
let landP: Promise<Pix> | null = null, reliefP: Promise<Pix> | null = null;
export const hdLand = (): Promise<(x: number, y: number) => HdCountry> => (landP ??= pixels(landUrl).catch((e: unknown) => { landP = null; throw e; }))
  .then((p) => (x, y) => (x < 0 || y < 0 || x >= DACH_W || y >= DACH_H ? 0 : (Math.round((p.d[cell(p, x, y)] + 20) / 80) as HdCountry)));
const relief = (): Promise<Pix> => (reliefP ??= pixels(reliefUrl).catch((e: unknown) => { reliefP = null; throw e; }));
/** Height of a place from the terrain tiles of the weather map (one tile, about 35 m per pixel): the relief above averages 1.7 km, in a valley that is hundreds of metres off. */
export async function hdHeight(lon: number, lat: number): Promise<number> {
  const n = 2 ** 11, r = (lat * Math.PI) / 180, fx = ((lon + 180) / 360) * n, fy = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n, x = Math.floor(fx), y = Math.floor(fy);
  const p = await pixels(`https://elevation-tiles-prod.s3.amazonaws.com/terrarium/11/${x}/${y}.png`), k = (Math.floor((fy - y) * p.h) * p.w + Math.floor((fx - x) * p.w)) * 4;
  p.bmp.close(); return p.d[k] * 256 + p.d[k + 1] + p.d[k + 2] / 256 - 32768;
}

export interface HdViewOpts { host: HTMLElement; cam: HdCam | null; pad: maplibregl.PaddingOptions; calm: boolean; onTap: (lon: number, lat: number) => void; onCam: (c: HdCam) => void; onTouch: () => void; onFail: () => void }

export class HdView {
  readonly map: maplibregl.Map;
  private layer: HdLayer;
  private ready = false;
  private stack: HdStack | null = null;
  private place: { x: number; y: number; name: string } | null = null;
  private t = 0;
  private rest = true;
  private lineOn = true;
  private hdOn = true;
  private hailKey = '';
  private lineKey = '';
  private tileCache = new Map<string, Uint8Array | null>();
  private tileKey = '';
  private lists = new Map<string, Promise<Set<string> | null>>();
  private gone = false;
  feed: HdFeed | null = null;

  constructor(private o: HdViewOpts) {
    this.layer = new HdLayer(o.onFail);
    const map = this.map = new maplibregl.Map({
      container: o.host, style: WEATHER_BASEMAP_STYLE, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
      minZoom: 3.6, maxZoom: 12, maxBounds: [[-6, 41], [29, 59.5]], fadeDuration: o.calm ? 0 : 200, renderWorldCopies: false,
      center: [10.6, 50.7], zoom: 5,
    });
    map.setPadding(o.pad);
    if (o.cam) map.jumpTo({ center: [o.cam.lon, o.cam.lat], zoom: o.cam.zoom }); else this.overview(true);
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.on('style.load', () => this.build());
    map.on('click', (e) => o.onTap(e.lngLat.lng, e.lngLat.lat));
    map.on('movestart', (e) => { if ((e as { originalEvent?: unknown }).originalEvent) o.onTouch(); });
    map.on('zoom', () => { if (this.stack) this.draw(); });
    map.on('moveend', (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) { const c = map.getCenter(); o.onCam({ lat: c.lat, lon: c.lng, zoom: map.getZoom() }); }
      this.sharpen();
    });
    void relief().then((p) => { if (!this.gone) { this.layer.setRelief(p.bmp); this.draw(); } }).catch(() => { /* without it: no 250 m, no tint */ });
  }
  destroy() { this.gone = true; this.map.remove(); }

  private build() {
    const map = this.map; germanBasemapLabels(map); weatherLabelContrast(map);
    const before = firstBoundaryLayerId(map);
    map.addLayer(this.layer, before); addOrientationLayers(map, before);
    map.addSource('hd-mask', { type: 'geojson', data: EMPTY }); map.addSource('hd-line', { type: 'geojson', data: EMPTY }); map.addSource('hd-hail', { type: 'geojson', data: EMPTY }); map.addSource('hd-place', { type: 'geojson', data: EMPTY });
    map.addLayer({ id: 'hd-mask', type: 'fill', source: 'hd-mask', paint: { 'fill-color': SAND } });
    void loadDachMask().then((f) => { if (!this.gone) (map.getSource('hd-mask') as maplibregl.GeoJSONSource | undefined)?.setData(f); }).catch(() => { /* stays unmasked */ });
    map.addLayer({ id: 'hd-hail', type: 'circle', source: 'hd-hail', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3.5, 8, 6, 11, 14], 'circle-color': ['match', ['get', 'k'], 2, '#b8125a', '#ff3d8b'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } });
    const isLine: maplibregl.FilterSpecification = ['==', ['geometry-type'], 'LineString'], isDot: maplibregl.FilterSpecification = ['==', ['geometry-type'], 'Point'];
    const round = { 'line-cap': 'round' as const };
    map.addLayer({ id: 'hd-line-case', type: 'line', source: 'hd-line', filter: isLine, layout: round, paint: { 'line-color': 'rgba(28,26,22,.55)', 'line-width': 6 } });
    map.addLayer({ id: 'hd-line', type: 'line', source: 'hd-line', filter: isLine, layout: round, paint: { 'line-color': '#fff', 'line-width': 2 } });
    map.addLayer({ id: 'hd-mark', type: 'circle', source: 'hd-line', filter: isDot, paint: { 'circle-radius': 6.5, 'circle-color': ['get', 'c'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    const text = { 'text-color': '#fff', 'text-halo-color': 'rgba(28,26,22,.9)', 'text-halo-width': 1.8 };
    map.addLayer({ id: 'hd-mark-text', type: 'symbol', source: 'hd-line', filter: isDot, layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 13, 'text-offset': ['get', 'o'], 'text-allow-overlap': true }, paint: text });
    map.addLayer({ id: 'hd-place', type: 'circle', source: 'hd-place', paint: { 'circle-radius': 7.5, 'circle-color': '#b4532a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
    map.addLayer({ id: 'hd-place-text', type: 'symbol', source: 'hd-place', layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 17, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 0.85, 'text-justify': 'auto', 'text-max-width': 12, 'text-allow-overlap': true }, paint: text });
    this.ready = true; this.hailKey = this.lineKey = ''; this.marker(); this.draw();
  }

  // --- what is shown ---------------------------------------------------------------------------------------------------------
  setStack(s: HdStack) { this.stack = s; this.layer.setMeta(s.meta); this.lineKey = this.hailKey = ''; this.tileKey = ''; this.draw(); this.sharpen(); }
  /** `rest` = neither playing nor being dragged: the 250-m picture and the approach line belong to that. */
  show(t: number, rest: boolean) { this.t = t; this.rest = rest; this.draw(); if (rest) this.sharpen(); }
  setKind(k: HdKind | null) { this.layer.sel = k ? { rain: 1, snow: 2, hail: 3 }[k] : 0; this.layer.up = k === 'snow' ? 1 : 0; this.draw(); }
  setLine(on: boolean) { this.lineOn = on; this.draw(); }
  setHd(on: boolean) { this.hdOn = on; this.draw(); this.sharpen(); }
  setPlace(p: { x: number; y: number; name: string } | null) { this.place = p; this.lineKey = ''; this.marker(); this.draw(); }
  private data(id: string, features: GeoJSON.Feature[]) { (this.map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features }); }
  private marker() {
    if (!this.ready) return; const p = this.place;
    this.data('hd-place', p ? [{ type: 'Feature', properties: { n: p.name }, geometry: { type: 'Point', coordinates: [dachLon(p.x), dachLat(p.y)] } }] : []);
  }
  private draw() {
    const s = this.stack; if (!s) return;
    this.layer.pair = hdPair(s, this.t);
    const at = this.layer.tilesMs, d = at == null ? 9 : (this.t * 60_000 + s.now - at) / 600_000;
    this.layer.sharp = this.hdOn && this.map.getZoom() > 6 ? Math.max(0, Math.min(1, (0.6 - Math.abs(d)) / 0.3)) : 0; this.layer.sharpDt = d; this.zoomed();
    if (this.ready) { this.hail(s); this.line(s); }
    this.map.triggerRepaint();
  }
  private zoomed() { this.layer.blur = Math.max(0, Math.min(1.4, (8.4 - this.map.getZoom()) * 0.9)); }
  private hail(s: HdStack) {
    const l = hdHailAt(s, this.t), key = l.map((h) => h.join()).join(';'); if (key === this.hailKey) return; this.hailKey = key;
    this.data('hd-hail', l.map((h) => ({ type: 'Feature', properties: { k: h[2] }, geometry: { type: 'Point', coordinates: [dachLon(h[0] + 0.5), dachLat(h[1] + 0.5)] } })));
  }
  /** The way from which the weather reaches the place, with what lies there now. */
  private line(s: HdStack) {
    const p = this.place, up = p ? hdUpstream(s, p) : null, on = !!p && !!up && this.lineOn && this.rest && Math.abs(this.t) < 3 && up.kmh > 8 && p.x > 0 && p.y > 0 && p.x < DACH_W && p.y < DACH_H;
    const key = on ? `${s.now}/${p.x}/${p.y}` : '-'; if (key === this.lineKey) return; this.lineKey = key;
    if (!on) { this.data('hd-line', []); return; }
    const at = (m: number): [number, number] => [p.x - up.vx * m, p.y - up.vy * m], geo = (q: [number, number]) => [dachLon(q[0]), dachLat(q[1])], l = Math.hypot(up.vx, up.vy);
    let o = [-up.vy / l, up.vx / l]; if (o[1] < -0.2) o = [-o[0], -o[1]];   // the numbers stand below the line
    const marks = [15, 30, 45, 60].map((m): GeoJSON.Feature => { const q = at(m), v = hdAt(s, 0, ...q); return { type: 'Feature', properties: { c: v.mm >= HD_WET ? hdTone(v) : '#0c0c0c', n: m === 60 ? '60 min' : String(m), o: m === 60 ? [o[0] * 1.5 - (up.vx / l) * 1.1, o[1] * 1.5 - (up.vy / l) * 1.1] : [o[0] * 1.5, o[1] * 1.5] }, geometry: { type: 'Point', coordinates: geo(q) } }; });
    this.data('hd-line', [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [geo(at(0)), geo(at(60))] } }, ...marks]);
    const min = Math.log2(60 / (l * 60 * CELL_PX));   // shorter than 60 px on the screen it is only a blot
    for (const id of ['hd-line-case', 'hd-line', 'hd-mark', 'hd-mark-text']) this.map.setLayerZoomRange(id, Math.max(0, min), 24);
  }

  // --- 250 m over Germany -----------------------------------------------------------------------------------------------------
  /** Fetches the tiles of the view for the measurement shown; only at rest, so that playing costs nothing. */
  private sharpen() {
    const s = this.stack, f = this.feed; if (!s || !f || !this.hdOn || !this.rest || this.t > 2.5 || this.map.getZoom() < 6.4) return;
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const b = this.map.getBounds(), c = this.map.getCenter(), uv = [hdTex(b.getWest(), b.getNorth()), hdTex(b.getEast(), b.getNorth()), hdTex(b.getEast(), b.getSouth()), hdTex(b.getWest(), b.getSouth())], m = hdTex(c.lng, c.lat);
    const pick = (i: 0 | 1) => { const lo = Math.floor(Math.min(...uv.map((q) => q[i])) * 4), hi = Math.floor(Math.max(...uv.map((q) => q[i])) * 4), w = hi - lo < 2 ? lo : Math.round(m[i] * 4) - 1; return Math.max(0, Math.min(2, w)); };
    if (Math.min(...uv.map((q) => q[0])) > 1 || Math.max(...uv.map((q) => q[0])) < 0 || Math.min(...uv.map((q) => q[1])) > 1 || Math.max(...uv.map((q) => q[1])) < 0) return;
    const tx = pick(0), ty = pick(1), ms = Math.round((s.now + this.t * 60_000) / 300_000) * 300_000, key = `${ms}/${tx}/${ty}`;
    if (key === this.tileKey) return; this.tileKey = key;
    void this.tiles(ms, tx, ty, f).then((t) => { if (this.gone || this.tileKey !== key || !t) return; this.layer.setTiles(t); this.draw(); }).catch(() => { if (this.tileKey === key) this.tileKey = ''; });
  }
  private async tiles(ms: number, tx: number, ty: number, feed: HdFeed): Promise<HdTiles | null> {
    const dir = `radar/img/v1/rv-past/${dachRvStamp(ms)}`;
    let list = this.lists.get(dir);
    if (!list) this.lists.set(dir, (list = readList(dir).catch((e: unknown) => { this.lists.delete(dir); throw e; })));
    const files = await list; if (!files) return null;   // this measurement has no 250-m picture: 1 km stays
    const data = await Promise.all([0, 1, 2, 3].map(async (i) => {
      const file = `h${ty + (i >> 1)}${tx + (i % 2)}.png`, id = `${dir}/${file}`;
      if (!files.has(file)) return null;   // dry
      const old = this.tileCache.get(id); if (old) { this.tileCache.delete(id); this.tileCache.set(id, old); return old; }
      const r = await feed.tile(id); if (!r) return null;
      if (r.w !== HD_TW || r.h !== HD_TH) throw new Error('hd250: tile size');
      this.tileCache.set(id, r.data); return r.data;
    }));
    for (const k of this.tileCache.keys()) { if (this.tileCache.size <= 8) break; this.tileCache.delete(k); }
    return { tx, ty, ms, data };
  }

  // --- camera -------------------------------------------------------------------------------------------------------------------
  /** Space taken by the row on top and the sheet: the middle of the map is the middle of what is left. */
  setPad(p: maplibregl.PaddingOptions) { this.map.setPadding(p); }
  /** The place with the way its weather comes from. */
  home(quick = false) {
    const p = this.place; if (!p) return this.overview(quick);
    const w = Math.min(this.map.getContainer().clientWidth, 900), zoom = Math.log2(Math.max(2.1, Math.min(4.2, w / 164)) / CELL_PX), up = this.stack ? hdUpstream(this.stack, p) : { vx: 0, vy: 0 };
    const o = { center: [dachLon(p.x - up.vx * 22), dachLat(p.y - up.vy * 22)] as [number, number], zoom };
    if (quick || this.o.calm) this.map.jumpTo(o); else this.map.flyTo({ ...o, duration: 900 });
  }
  overview(quick = false) { this.map.fitBounds(ALL, { duration: quick || this.o.calm ? 0 : 900 }); }
}

/** Files of the 250-m picture of a slot; null = there is none. */
async function readList(dir: string): Promise<Set<string> | null> {
  const r = await fetch(hdUrl(`${dir}/hd250.json`)); if (r.status === 404 || r.status === 403) return null; if (!r.ok) throw new Error(`hd250: ${r.status}`);
  const j = (await r.json()) as { schema?: number; source?: string; cols?: number; rows?: number; tile?: { w?: number; h?: number }; tiles?: { file: string }[] };
  if (j.schema !== 1 || j.source !== 'hd250' || j.cols !== HD_TW * 4 || j.rows !== HD_TH * 4 || j.tile?.w !== HD_TW || j.tile.h !== HD_TH || !Array.isArray(j.tiles)) return null;
  return new Set(j.tiles.map((t) => t.file));
}
export const hdCells = (lon: number, lat: number): { x: number; y: number } => ({ x: dachX(lon), y: dachY(lat) });
/** Is the point on the picture at all? */
export const hdInside = (lon: number, lat: number): boolean => lon > DACH_LON0 && lon < DACH_LON1 && lat > DACH_LAT0 && lat < DACH_LAT1;
