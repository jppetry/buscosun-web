/**
 * GL-4 — Map of the glacier sheet: the glacier's outline (newest level), the earlier outline as a red line without fill, the snow zone of the newest clear scene as a
 * pixel image (white above the satellite snow line, ice blue below), a compare slider (earlier outline on one side of the divider, the current one on the
 * other) and the 3D view: the SAME map with Terrarium terrain (`setTerrain`) and a tilted camera — built-in MapLibre means, no shader, no custom layer.
 * `view = '3d'` falls back to 2D when WebGL terrain cannot be set up (`?gl3d=0` forces 2D in the page).
 * `basemap = 'satellit'` shows the mountain itself: the Esri World Imagery tiles of the Brandradar under the outlines (the style's own layers hidden,
 * the current outline with a white casing so it stays readable on rock and ice).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GlacierCatalogEntry } from './glacierContract';
import { demDecode, demSample, type GlacierDemGrid } from './glacierSatContract';
import { bboxOf, clipAtLng, mercY, renderSnowZoneAsync } from './glacierGeo';
import { ExpandButton, useExpandedFrame } from '../components/ExpandButton';
import { HERO_MAX_ZOOM, heroZoom, type HeroView } from './glacierHeroView';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const DEM_TILES = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
/** Same imagery as the Brandradar's "Satellit" basemap (`src/fire/FireMap.tsx`). */
const SAT_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export type SheetBasemap = 'karte' | 'satellit';
const LINE_INK = '#145A70', LINE_ON_SAT = '#5FD3F3', EARLIER_LINE = '#D62828', EARLIER_ON_SAT = '#FF4A4A';
export const SHEET_EXAGGERATION = 1.3;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const feat = (g: GeoJSON.Geometry | null): GeoJSON.FeatureCollection => (g ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: g }] } : EMPTY);

export interface SheetSnow { sla: number; lo: number | null; hi: number | null; state: 0 | 1 | 2; date: string }
interface Props {
  g: GlacierCatalogEntry;
  geometry: GeoJSON.Geometry | null;
  earlier: { year: number; geometry: GeoJSON.Geometry } | null;
  showEarlier: boolean;
  snow: SheetSnow | null;
  showSnow: boolean;
  dem: GlacierDemGrid | null;
  view: '2d' | '3d';
  basemap: SheetBasemap;
  /** Divider position as a share of the map width (0–1); `null` = compare off. */
  compare: number | null;
  onCompare: (v: number) => void;
  onSnowShare?: (share: number | null) => void;
  onMap?: (m: maplibregl.Map | null) => void;
  onView3dFailed?: () => void;
  /** Dossier: the map neither zooms nor pans in place (the page scrolls over it) — that starts with the enlarge button (top right). */
  gated?: boolean;
  /**
   * Phase DK-H: the frame of the map instead of the outline's box (level Heute of the dossier: outline plus every station, with room
   * for the cards above the markers). `null`/absent = framing as before.
   */
  frame?: SheetFrame | null;
  /** Phase GD (new dossier) — everything below is optional; without it the map is the one of the sheet as before. */
  extra?: SheetExtra;
}
/** An outline of one year as a coloured line, and the point its label stands at. */
export interface SheetYear { year: number; geometry: GeoJSON.Geometry; colour: string }
export interface SheetTip { year: number; lon: number; lat: number; colour: string }
/** Colour by elevation inside today's outline (snow depth, thaw); `key` names the content, a new key draws it again. */
export interface SheetTint { key: string; colour: (z: number) => readonly [number, number, number, number] | null }
export interface SheetMapApi { zoom: (by: number) => void; turn: (deg: number) => void; reset: () => void }
export interface SheetExtra {
  years: readonly SheetYear[];
  tips: readonly SheetTip[];
  /** Area that was ice in `from` and is no ice of ANY glacier today. */
  lost: { key: string; from: GeoJSON.Geometry; ice: readonly GeoJSON.Geometry[] } | null;
  tint: SheetTint | null;
  /** Enlarged state, held by the page. */
  full: boolean;
  onFull: (v: boolean) => void;
  /** Drawn over the map (zoom buttons, title) and, enlarged only, in the bar below it. */
  overlay: ReactNode;
  bar: ReactNode;
  api: MutableRefObject<SheetMapApi | null>;
  onProbe: (p: { lon: number; lat: number; z: number | null }) => void;
  /** Computed best view of this glacier; in place the map is a still picture of it (no gesture moves it, a tap opens the large view). */
  hero: HeroView | null;
  /** The still picture stands: camera in place, imagery and terrain drawn. */
  onStill: () => void;
}
export interface SheetFrame {
  bounds: [[number, number], [number, number]]; padding: { top: number; right: number; bottom: number; left: number };
  /** Phase GD: places the tilted camera has to show; with them the 3D view is fitted to what is really seen (terrain and perspective included). */
  points?: readonly (readonly [number, number])[];
}
/** Closer than this the tilted camera of a small glacier ends up inside the next slope (half of the catalogue is below 0,1 km²). */
const TILTED_MAX_ZOOM = 14.2;
/**
 * Moves the camera frame by frame until the points fill the free part of the canvas. A flat bounds fit leaves a tilted glacier far too small, and the
 * height of the ground below the centre is only known once a frame is drawn — so each drawn frame is measured and corrected a little (a soft glide).
 * The elevation of the centre stays frozen meanwhile: following the ground, a slope steeper than the view would turn every correction into its opposite.
 */
function fitTilted(map: maplibregl.Map, points: readonly (readonly [number, number])[], pad: SheetFrame['padding'], alive: () => boolean, done?: () => void, frame = 0, still = false): void {
  if (!alive()) return;
  const w = map.getContainer().clientWidth, h = map.getContainer().clientHeight;
  const tw = Math.max(40, w - pad.left - pad.right), th = Math.max(40, h - pad.top - pad.bottom);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [lng, lat] of points) { const p = map.project([lng, lat]); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  if (!Number.isFinite(x0 + x1 + y0 + y1)) return;
  const dx = (x0 + x1) / 2 - (pad.left + tw / 2), dy = (y0 + y1) / 2 - (pad.top + th / 2);
  const max = still ? HERO_MAX_ZOOM : TILTED_MAX_ZOOM, room = Math.log2(Math.min(tw / Math.max(1, x1 - x0), th / Math.max(1, y1 - y0)));
  const k = Math.min(room, max - map.getZoom());
  if ((Math.abs(dx) < w * 0.01 && Math.abs(dy) < h * 0.012 && Math.abs(k) < 0.03) || frame > 110) { done?.(); return; }
  const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v)), soft = still ? 0.5 : 0.22;
  map.panBy([lim(dx * soft, w * 0.05), lim(dy * soft, h * 0.05)], { duration: 0, freezeElevation: true });
  // not `setZoom`: it asks for the ground at a fractional zoom, gets 0 and drops the centre to sea level
  map.easeTo({ zoom: map.getZoom() + lim(k * soft, 0.09), duration: 0, freezeElevation: true });
  // the still picture is corrected in one go, before it is shown
  if (still) { fitTilted(map, points, pad, alive, done, frame + 1, true); return; }
  map.once('render', () => fitTilted(map, points, pad, alive, done, frame + 1));
  map.triggerRepaint();
}
/**
 * Where the tilted camera looks: the middle of the points, at half their height, and — for a glacier in a steep face — from the valley side up the
 * slope. Small glaciers mostly lie in north faces; from the south the ridge would hide them.
 */
function tiltedTarget(map: maplibregl.Map, points: readonly (readonly [number, number])[]): { center: [number, number]; elevation: number; bearing: number } | null {
  const at = points.map(([lng, lat]) => ({ lng, lat, z: map.queryTerrainElevation([lng, lat]) })).filter((p): p is { lng: number; lat: number; z: number } => p.z != null && Number.isFinite(p.z));
  if (at.length < 3) return null;
  const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const lng = mid(at.map((p) => p.lng)), lat = mid(at.map((p) => p.lat)), kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const mx = mean(at.map((p) => p.lng)), my = mean(at.map((p) => p.lat)), mz = mean(at.map((p) => p.z));
  let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0;
  for (const p of at) { const x = (p.lng - mx) * kx, y = (p.lat - my) * 111_320, z = (p.z - mz) / SHEET_EXAGGERATION; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; }
  const det = xx * yy - xy * xy, a = det > 0 ? (xz * yy - yz * xy) / det : 0, b = det > 0 ? (yz * xx - xz * xy) / det : 0;
  return { center: [lng, lat], elevation: mid(at.map((p) => p.z)), bearing: Math.hypot(a, b) > 0.36 ? (Math.atan2(a, b) * 180) / Math.PI : -20 };
}
/** The computed view of a glacier, moved into the free part of the canvas. */
function lookFrom(map: maplibregl.Map, v: HeroView, pad: SheetFrame['padding']): void {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  map.jumpTo({ center: [v[2], v[3]], elevation: v[4] * SHEET_EXAGGERATION, bearing: v[0], pitch: v[1], zoom: heroZoom(v, w - pad.left - pad.right, h - pad.top - pad.bottom) - 0.4 }); // the near end looks larger than the middle
  map.panBy([(pad.right - pad.left) / 2, (pad.bottom - pad.top) / 2], { duration: 0, freezeElevation: true });
}
/** Padding shrunk to fit the container (MapLibre refuses a fit whose padding is larger than the canvas). */
function fitPadding(map: maplibregl.Map, p: SheetFrame['padding']): SheetFrame['padding'] {
  const w = map.getContainer().clientWidth || 1, h = map.getContainer().clientHeight || 1;
  const fx = Math.min(1, (w * 0.6) / Math.max(1, p.left + p.right)), fy = Math.min(1, (h * 0.6) / Math.max(1, p.top + p.bottom));
  return { top: Math.round(p.top * fy), bottom: Math.round(p.bottom * fy), left: Math.round(p.left * fx), right: Math.round(p.right * fx) };
}

/** 3D only: two buttons turn the view by 45° and a compass resets north (right mouse drag / two fingers still rotate freely). */
function makeRotateControl(): maplibregl.IControl {
  let el: HTMLDivElement | null = null;
  return {
    onAdd(map) {
      el = document.createElement('div');
      el.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      const mk = (label: string, text: string, on: () => void) => {
        const b = document.createElement('button');
        b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.textContent = text;
        b.style.cssText = 'font-size:18px;line-height:1;font-weight:600;';
        b.addEventListener('click', on);
        el!.appendChild(b);
      };
      mk('Ansicht nach links drehen', '↺', () => map.easeTo({ bearing: map.getBearing() - 45, duration: 450 }));
      mk('Ansicht nach rechts drehen', '↻', () => map.easeTo({ bearing: map.getBearing() + 45, duration: 450 }));
      mk('Norden oben', 'N', () => map.easeTo({ bearing: 0, duration: 450 }));
      return el;
    },
    onRemove() { el?.remove(); el = null; },
  };
}

export default function GlacierSheetMap({ g, geometry, earlier, showEarlier, snow, showSnow, dem, view, basemap, compare, onCompare, onSnowShare, onMap, onView3dFailed, gated = false, frame = null, extra }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const latest = useRef({ geometry, earlier, showEarlier, snow, showSnow, dem, view, basemap, compare, frame, extra });
  latest.current = { geometry, earlier, showEarlier, snow, showSnow, dem, view, basemap, compare, frame, extra };
  /** The box the camera frames: the DK-H frame when given, else the outline's box (as before). */
  const frameBox = (): { bounds: [[number, number], [number, number]]; padding: SheetFrame['padding'] | null } | null => {
    const fr = latest.current.frame;
    if (fr) return { bounds: fr.bounds, padding: fr.padding };
    const bb = latest.current.geometry ? bboxOf(latest.current.geometry) : null;
    return bb ? { bounds: [[bb[0], bb[1]], [bb[2], bb[3]]], padding: null } : null;
  };
  /** Visibility of the style's own layers as loaded — restored when the imagery goes off again. */
  const styleVis = useRef<Map<string, 'visible' | 'none'>>(new Map());
  /** Phase GD: started on imagery alone; the layers of the base map come with the first "Karte". */
  const bare = useRef(false);
  const [dividerPx, setDividerPx] = useState<number | null>(null);
  const raf = useRef(0);

  // Gated (dossier): the map lives in a host element that moves between its place in the card and the page root (enlarged); the map itself is never rebuilt.
  const [ownFull, setOwnFull] = useState(false);
  const full = extra ? extra.full : ownFull;
  const setFull = (v: boolean) => { if (extra) extra.onFull(v); else setOwnFull(v); };
  useExpandedFrame(full, () => setFull(false));
  const slot = useRef<HTMLDivElement | null>(null);
  const host = useMemo(() => {
    if (!gated || typeof document === 'undefined') return null;
    const d = document.createElement('div');
    d.className = extra ? 'gl-sheet-map-wrap has-bar' : 'gl-sheet-map-wrap has-expand';
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gated]);
  const interactive = useRef(!gated);
  /** Pan, zoom, rotate on or off (off: the page scrolls over the map). */
  const setInteractive = (on: boolean) => {
    const m = mapRef.current;
    interactive.current = on;
    if (!m) return;
    for (const h of [m.scrollZoom, m.boxZoom, m.dragPan, m.dragRotate, m.keyboard, m.doubleClickZoom, m.touchZoomRotate, m.touchPitch]) { if (on) h.enable(); else h.disable(); }
  };

  /** Snow-zone image from the grid; re-made when the scene, the grid or the geometry change. */
  const snowGen = useRef(0);
  const applySnow = async () => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    const gen = ++snowGen.current;
    const { geometry: geo, snow: sn, showSnow: on, dem: grid } = latest.current;
    const src = map.getSource('gls-snow') as maplibregl.ImageSource | undefined;
    const lay = map.getLayer('gls-snow-img');
    if (!src || !lay) return;
    if (!on || !sn || !grid || !geo) { map.setLayoutProperty('gls-snow-img', 'visibility', 'none'); onSnowShare?.(null); return; }
    const sla = sn.state === 0 ? -1e9 : sn.state === 2 ? 1e9 : sn.sla;
    const zone = await renderSnowZoneAsync({ geometry: geo, grid, sla, lo: sn.state === 1 ? sn.lo : null, hi: sn.state === 1 ? sn.hi : null }, () => snowGen.current === gen && mapRef.current === map);
    if (snowGen.current !== gen || mapRef.current !== map) return;   // a newer scene or another glacier took over
    if (!zone) { map.setLayoutProperty('gls-snow-img', 'visibility', 'none'); onSnowShare?.(null); return; }
    const c = document.createElement('canvas');
    c.width = zone.width; c.height = zone.height;
    c.getContext('2d')!.putImageData(new ImageData(zone.data, zone.width, zone.height), 0, 0);
    src.updateImage({ url: c.toDataURL('image/png'), coordinates: zone.coordinates });
    map.setLayoutProperty('gls-snow-img', 'visibility', 'visible');
    onSnowShare?.(zone.snowShare);
  };

  /** Fill data of the two outlines: whole, or split at the divider. */
  const applyOutlines = () => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    const { geometry: geo, earlier: ear, showEarlier: showE, compare: cmp } = latest.current;
    (map.getSource('gls-now') as maplibregl.GeoJSONSource | undefined)?.setData(feat(geo));
    (map.getSource('gls-earlier-line') as maplibregl.GeoJSONSource | undefined)?.setData(feat(ear && (showE || cmp != null) ? ear.geometry : null));
    let nowFill: GeoJSON.Geometry | null = geo, earFill: GeoJSON.Geometry | null = null;
    if (cmp != null && geo && ear) {
      const w = map.getContainer().clientWidth || 1, h = map.getContainer().clientHeight || 1;
      const lng = map.unproject([cmp * w, h / 2]).lng;
      earFill = clipAtLng(ear.geometry, lng, 'west');
      nowFill = clipAtLng(geo, lng, 'east');
      // Phase GD: the lines end at the divider too, so each side shows one year only
      if (latest.current.extra) {
        (map.getSource('gls-now') as maplibregl.GeoJSONSource | undefined)?.setData(feat(nowFill));
        (map.getSource('gls-earlier-line') as maplibregl.GeoJSONSource | undefined)?.setData(feat(earFill));
      }
    } else if (showE && ear) earFill = ear.geometry;
    (map.getSource('gls-now-fill') as maplibregl.GeoJSONSource | undefined)?.setData(feat(nowFill));
    (map.getSource('gls-earlier-fill') as maplibregl.GeoJSONSource | undefined)?.setData(feat(earFill));
  };

  const fit = (animate: boolean) => {
    const map = mapRef.current;
    const fb = frameBox();
    if (!map) return;
    if (fb) map.fitBounds(fb.bounds, { padding: fb.padding ? fitPadding(map, fb.padding) : 48, maxZoom: 15, duration: animate ? 600 : 0 });
    else map.easeTo({ center: [g.lon, g.lat], zoom: g.klass === 'A' ? 13 : 14, duration: animate ? 600 : 0 });
  };

  /** Imagery under the outlines: the style's layers off, the raster and the casing on (and back). */
  const applyBasemap = () => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    const sat = latest.current.basemap === 'satellit';
    if (!sat && bare.current) {
      bare.current = false;
      void fetch(STYLE).then((r) => r.json()).then((s: maplibregl.StyleSpecification) => {
        if (mapRef.current !== map) return;
        if (s.glyphs) map.setGlyphs(s.glyphs);
        if (s.sprite) map.setSprite(s.sprite as string);
        for (const [id, src] of Object.entries(s.sources)) map.addSource(id, src);
        for (const l of s.layers) { styleVis.current.set(l.id, l.layout?.visibility === 'none' ? 'none' : 'visible'); map.addLayer(l, 'gls-sat-l'); }
        applyBasemap();
      }).catch(() => { bare.current = true; });
    }
    for (const [id, vis] of styleVis.current) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', sat ? 'none' : vis);
    map.setLayoutProperty('gls-sat-l', 'visibility', sat ? 'visible' : 'none');
    map.setLayoutProperty('gls-now-casing-l', 'visibility', sat ? 'visible' : 'none');
    map.setLayoutProperty('gls-hill', 'visibility', latest.current.view === '3d' && !sat ? 'visible' : 'none');
    map.setPaintProperty('gls-now-line-l', 'line-color', sat ? LINE_ON_SAT : LINE_INK);
    if (latest.current.extra) map.setPaintProperty('gls-now-casing-l', 'line-color', '#10181B');
    map.setPaintProperty('gls-earlier-line-l', 'line-color', sat ? EARLIER_ON_SAT : EARLIER_LINE);
  };

  // --- Phase GD: lines of several years, the lost area, colour by elevation, year labels -------------------------------------------------
  const hideImage = (id: string) => { const m = mapRef.current; if (m?.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none'); };
  const applyYears = () => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    (map.getSource('gld-years') as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection', features: (latest.current.extra?.years ?? []).map((y) => ({ type: 'Feature', properties: { colour: y.colour }, geometry: y.geometry })),
    });
  };
  const drawn = useRef<{ lost: string | null; tint: string | null }>({ lost: null, tint: null });
  const applyLost = () => {
    const map = mapRef.current, lost = latest.current.extra?.lost ?? null;
    if (!map || !ready.current) return;
    const bb = lost ? bboxOf(lost.from) : null;
    if (!lost || !bb) { hideImage('gld-lost-l'); return; }
    if (drawn.current.lost !== lost.key) {
      const mPerLon = 111_320 * Math.cos((((bb[1] + bb[3]) / 2) * Math.PI) / 180);
      const wM = (bb[2] - bb[0]) * mPerLon, hM = (bb[3] - bb[1]) * 111_320, k = Math.min(1 / 6, 1600 / Math.max(wM, hM, 1));
      const c = document.createElement('canvas');
      c.width = Math.max(16, Math.round(wM * k)); c.height = Math.max(16, Math.round(hM * k));
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const yN = mercY(bb[3]), yS = mercY(bb[1]);
      const fill = (geo: GeoJSON.Geometry) => {
        const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
        for (const poly of polys) {
          ctx.beginPath();
          for (const ring of poly) { ring.forEach((p, i) => { const x = ((p[0] - bb[0]) / (bb[2] - bb[0])) * c.width, y = ((yN - mercY(p[1])) / (yN - yS)) * c.height; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); }
          ctx.fill('evenodd');
        }
      };
      ctx.fillStyle = '#FF7A45';
      fill(lost.from);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      for (const g2 of lost.ice) { const b2 = bboxOf(g2); if (b2 && b2[0] <= bb[2] && b2[2] >= bb[0] && b2[1] <= bb[3] && b2[3] >= bb[1]) fill(g2); }
      (map.getSource('gld-lost') as maplibregl.ImageSource | undefined)?.updateImage({ url: c.toDataURL('image/png'), coordinates: [[bb[0], bb[3]], [bb[2], bb[3]], [bb[2], bb[1]], [bb[0], bb[1]]] });
      drawn.current.lost = lost.key;
    }
    map.setLayoutProperty('gld-lost-l', 'visibility', 'visible');
  };
  const tintGen = useRef(0);
  const applyTint = async () => {
    const map = mapRef.current, { extra: ex, dem: grid, geometry: geo } = latest.current;
    if (!map || !ready.current || !ex) return;
    const gen = ++tintGen.current;
    if (!ex.tint || !grid || !geo) { hideImage('gld-tint-l'); return; }
    if (drawn.current.tint !== ex.tint.key) {
      const img = await renderSnowZoneAsync({ geometry: geo, grid, sla: -1e9, colour: ex.tint.colour }, () => tintGen.current === gen && mapRef.current === map);
      if (tintGen.current !== gen || mapRef.current !== map) return;
      if (!img) { hideImage('gld-tint-l'); return; }
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
      (map.getSource('gld-tint') as maplibregl.ImageSource | undefined)?.updateImage({ url: c.toDataURL('image/png'), coordinates: img.coordinates });
      drawn.current.tint = ex.tint.key;
    }
    map.setLayoutProperty('gld-tint-l', 'visibility', 'visible');
  };
  const tipMarks = useRef<maplibregl.Marker[]>([]);
  /** A label that would cover an earlier one (the oldest year first, today last) is hidden until the camera gives it room. */
  const spreadTips = () => {
    const map = mapRef.current;
    if (!map) return;
    const kept: { x: number; y: number }[] = [];
    for (const m of tipMarks.current) {
      m.setLngLat(m.getLngLat()); // finer terrain may have arrived since the last move: put the label back on its line
      const p = map.project(m.getLngLat()), hit = kept.some((k) => Math.abs(k.x - p.x) < 52 && Math.abs(k.y - p.y) < 18);
      m.getElement().classList.toggle('is-hidden', hit);
      if (!hit) kept.push(p);
    }
  };
  const applyTips = () => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    tipMarks.current.forEach((m) => m.remove());
    tipMarks.current = (latest.current.extra?.tips ?? []).map((t) => {
      const el = document.createElement('span');
      el.className = 'gl-nd-tip'; el.textContent = String(t.year); el.style.setProperty('--c', t.colour); el.setAttribute('aria-hidden', 'true');
      return new maplibregl.Marker({ element: el, anchor: 'left', opacityWhenCovered: latest.current.extra?.full ? '0.2' : '0' }).setLngLat([t.lon, t.lat]).addTo(map);
    });
    spreadTips();
  };

  const still = () => latest.current.extra?.onStill();
  const rotCtl = useRef<maplibregl.IControl | null>(null);
  const fitGen = useRef(0);
  const apply3d = (on: boolean) => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    try {
      if (on) {
        if (!rotCtl.current && !latest.current.extra) { rotCtl.current = makeRotateControl(); map.addControl(rotCtl.current, 'top-right'); }
        if (interactive.current) { map.dragRotate.enable(); map.touchZoomRotate.enableRotation(); }
        // setting it again would start with empty terrain and drop the frozen centre to sea level
        if (!latest.current.extra || !map.getTerrain()) map.setTerrain({ source: 'gls-dem', exaggeration: SHEET_EXAGGERATION });
        map.setLayoutProperty('gls-hill', 'visibility', latest.current.basemap === 'satellit' ? 'none' : 'visible');
        // Jan 04.11.: frame the whole glacier in the tilted camera. The bounds fit ignores the terrain height (the peaks sit nearer to the camera),
        // so the zoom is taken back a little (0.45) and the top padding is larger — no manual zooming out after switching to 3D.
        // The camera moves only once the terrain tiles are in (else the height of the peaks shifts the distance after the move).
        const go = () => {
          if (latest.current.view !== '3d') return;
          const fb = frameBox();
          if (!fb && latest.current.extra) return; // the outline is still loading, its frame comes back here
          const p3 = fb?.padding ? fitPadding(map, { top: Math.max(110, fb.padding.top), bottom: Math.max(60, fb.padding.bottom), left: Math.max(60, fb.padding.left), right: Math.max(60, fb.padding.right) }) : { top: 110, bottom: 60, left: 60, right: 60 };
          const cam = fb ? map.cameraForBounds(fb.bounds, { padding: p3, bearing: -20, pitch: 62, maxZoom: 15 }) : null;
          const pts = latest.current.extra ? latest.current.frame?.points : null;
          if (cam && cam.center && cam.zoom != null && pts?.length && fb?.padding) {
            const mine = ++fitGen.current, pad = fitPadding(map, fb.padding);
            const alive = () => fitGen.current === mine && latest.current.view === '3d' && mapRef.current === map;
            const to = tiltedTarget(map, pts);
            const ex = latest.current.extra, v = ex?.hero;
            map.setCenterClampedToGround(false);
            if (ex && !ex.full) {
              lookFrom(map, v ?? [to?.bearing ?? -20, 58, g.lon, g.lat, g.z[1], 2000, 2000, 0], pad);
              // from farther away: a point behind the camera would be measured on the wrong side
              map.easeTo({ zoom: map.getZoom() - 1.2, duration: 0, freezeElevation: true });
              fitTilted(map, pts, pad, alive, () => { map.once(v ? 'render' : 'idle', still); map.triggerRepaint(); }, 0, true);
              return;
            }
            if (to) map.setCenterElevation(to.elevation);
            map.easeTo({ center: to?.center ?? cam.center, zoom: Math.max(map.getMinZoom(), Math.min(TILTED_MAX_ZOOM, cam.zoom - 0.45)), pitch: v?.[1] ?? 58, bearing: v?.[0] ?? to?.bearing ?? -20, duration: 600, freezeElevation: true });
            // finer terrain arrives at the new place while the camera glides: a second look once everything is drawn
            map.once('moveend', () => fitTilted(map, pts, pad, alive, () => map.once('idle', () => fitTilted(map, pts, pad, alive))));
          } else if (cam && cam.center && cam.zoom != null) map.easeTo({ center: cam.center, zoom: Math.max(map.getMinZoom(), cam.zoom - 0.45), pitch: 62, bearing: -20, duration: 700 });
          else map.easeTo({ pitch: 62, bearing: -20, duration: 700 });
        };
        map.once('idle', go);
        map.triggerRepaint();
      } else {
        if (rotCtl.current) { map.removeControl(rotCtl.current); rotCtl.current = null; }
        if (latest.current.extra) map.setCenterClampedToGround(true);
        map.setTerrain(null);
        map.setLayoutProperty('gls-hill', 'visibility', 'none');
        map.once('idle', still);
        const fb2 = frameBox();
        const cam2 = fb2 ? map.cameraForBounds(fb2.bounds, { padding: fb2.padding ? fitPadding(map, fb2.padding) : 48, bearing: 0, pitch: 0, maxZoom: 15 }) : null;
        if (cam2 && cam2.center && cam2.zoom != null) map.easeTo({ center: cam2.center, zoom: cam2.zoom, pitch: 0, bearing: 0, duration: 500 });
        else map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
      }
    } catch { onView3dFailed?.(); }
  };

  useEffect(() => {
    if (!box.current) return;
    const bb = geometry ? bboxOf(geometry) : null;
    const map = new maplibregl.Map({
      container: box.current, attributionControl: { compact: false }, maxPitch: 75, dragRotate: true, maxZoom: 16, minZoom: 8,
      ...(bb ? { bounds: [[bb[0], bb[1]], [bb[2], bb[3]]] as [[number, number], [number, number]], fitBoundsOptions: { padding: 48, maxZoom: 15 } } : { center: [g.lon, g.lat] as [number, number], zoom: 13 }),
    });
    const start = latest.current.extra;
    if (start && latest.current.basemap === 'satellit') {
      // the camera stands in its final place before the first tile is asked for
      bare.current = true;
      map.setStyle({ version: 8, sources: {}, layers: [] });
      if (start.hero && latest.current.view === '3d') { map.setCenterClampedToGround(false); lookFrom(map, start.hero, fitPadding(map, latest.current.frame?.padding ?? { top: 0, right: 0, bottom: 0, left: 0 })); }
    } else
    // Starting on imagery: the style's own layers go in hidden (their authored visibility is kept for "Karte"), so the vector tiles of the
    // first frames — large at zoom 13–15 — are never fetched only to be hidden again on `load`. A source without a visible layer loads no tiles.
    map.setStyle(STYLE, latest.current.basemap === 'satellit' ? {
      transformStyle: (_prev, next) => {
        for (const l of next.layers) styleVis.current.set(l.id, l.layout?.visibility === 'none' ? 'none' : 'visible');
        return { ...next, layers: next.layers.map((l) => ({ ...l, layout: { ...(l.layout ?? {}), visibility: 'none' as const } })) as typeof next.layers };
      },
    } : undefined);
    mapRef.current = map;
    if (gated) setInteractive(false);
    onMap?.(map);
    map.on('load', () => {
      if (mapRef.current !== map) return;
      const styleLayers = map.getStyle().layers ?? [];
      for (const l of styleLayers) if (!styleVis.current.has(l.id)) styleVis.current.set(l.id, l.layout?.visibility === 'none' ? 'none' : 'visible');
      map.addSource('gls-sat', { type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 19, attribution: 'Esri World Imagery' });
      map.addLayer({ id: 'gls-sat-l', type: 'raster', source: 'gls-sat', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0 } }, styleLayers[0]?.id);
      map.addSource('gls-dem', { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: latest.current.extra ? 512 : 256, maxzoom: 14 });
      map.addLayer({ id: 'gls-hill', type: 'hillshade', source: 'gls-dem', layout: { visibility: 'none' }, paint: { 'hillshade-exaggeration': 0.5, 'hillshade-shadow-color': '#4A4234', 'hillshade-accent-color': '#6B5A45', 'hillshade-illumination-anchor': 'map', 'hillshade-illumination-direction': 315 } });
      for (const id of ['gls-now', 'gls-now-fill', 'gls-earlier-fill', 'gls-earlier-line']) map.addSource(id, { type: 'geojson', data: EMPTY });
      const c0 = bb ? [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2] : [g.lon, g.lat];
      const d = 0.002;
      map.addSource('gls-snow', { type: 'image', url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', coordinates: [[c0[0] - d, c0[1] + d], [c0[0] + d, c0[1] + d], [c0[0] + d, c0[1] - d], [c0[0] - d, c0[1] - d]] });
      map.addLayer({ id: 'gls-snow-img', type: 'raster', source: 'gls-snow', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-resampling': 'nearest' } });
      map.addLayer({ id: 'gls-now-fill-l', type: 'fill', source: 'gls-now-fill', paint: { 'fill-color': '#7FC1D6', 'fill-opacity': 0.16 } });
      map.addLayer({ id: 'gls-earlier-line-l', type: 'line', source: 'gls-earlier-line', paint: { 'line-color': EARLIER_LINE, 'line-width': 2, 'line-opacity': 0.95 } });
      map.addLayer({ id: 'gls-now-casing-l', type: 'line', source: 'gls-now', layout: { visibility: 'none' }, paint: { 'line-color': '#FFFFFF', 'line-width': 5, 'line-opacity': 0.75 } });
      map.addLayer({ id: 'gls-now-line-l', type: 'line', source: 'gls-now', paint: { 'line-color': LINE_INK, 'line-width': 2.4 } });
      if (latest.current.extra) {
        const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
        const at: [[number, number], [number, number], [number, number], [number, number]] = [[c0[0] - d, c0[1] + d], [c0[0] + d, c0[1] + d], [c0[0] + d, c0[1] - d], [c0[0] - d, c0[1] - d]];
        for (const id of ['gld-lost', 'gld-tint']) {
          map.addSource(id, { type: 'image', url: px, coordinates: at });
          map.addLayer({ id: `${id}-l`, type: 'raster', source: id, layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-opacity': id === 'gld-lost' ? 0.42 : 0.9 } }, 'gls-now-fill-l');
        }
        map.addSource('gld-years', { type: 'geojson', data: EMPTY });
        map.addLayer({ id: 'gld-years-case', type: 'line', source: 'gld-years', layout: { 'line-join': 'round' }, paint: { 'line-color': '#10181B', 'line-width': 4.6, 'line-opacity': 0.6 } }, 'gls-now-casing-l');
        map.addLayer({ id: 'gld-years-l', type: 'line', source: 'gld-years', layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'colour'], 'line-width': 2.4 } }, 'gls-now-casing-l');
      }
      ready.current = true;
      applyBasemap(); applyOutlines(); void applySnow();
      if (latest.current.extra) { applyYears(); applyLost(); void applyTint(); applyTips(); map.on('moveend', spreadTips); map.on('idle', spreadTips); }
      if (latest.current.view === '3d') apply3d(true);
      else if (latest.current.frame) fit(false);
    });
    const onMove = () => { if (latest.current.compare != null) { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(applyOutlines); } };
    map.on('move', onMove);
    if (latest.current.extra) {
      latest.current.extra.api.current = {
        zoom: (by) => { fitGen.current++; map.easeTo({ zoom: map.getZoom() + by, duration: 300, freezeElevation: true }); },
        turn: (deg) => { fitGen.current++; map.easeTo({ bearing: map.getBearing() + deg, duration: 450, freezeElevation: true }); },
        reset: () => { if (latest.current.view === '3d') apply3d(true); else fit(true); },
      };
      // a turned phone or a resized window gets the picture framed again, unless the visitor has moved it
      let moved = false, later = 0;
      map.on('movestart', (e) => { if ((e as { originalEvent?: Event }).originalEvent) moved = true; });
      map.on('resize', () => { window.clearTimeout(later); later = window.setTimeout(() => { if (mapRef.current === map && !moved) latest.current.extra?.api.current?.reset(); }, 350); });
      map.on('click', (e) => {
        if (!interactive.current) { if (!(e.originalEvent.target as Element).closest('.maplibregl-marker')) latest.current.extra?.onFull(true); return; }
        const { lng, lat } = e.lngLat, grid = latest.current.dem;
        const t = map.queryTerrainElevation(e.lngLat);
        const z = t != null ? t / SHEET_EXAGGERATION : grid ? demSample(grid, demDecode(grid), lng, lat) : null;
        latest.current.extra?.onProbe({ lon: lng, lat, z });
      });
    }
    return () => {
      cancelAnimationFrame(raf.current); ready.current = false; rotCtl.current = null; onMap?.(null);
      // MapLibre 5.24 `remove()` leaves the terrain textures behind: hundreds of MB per map, a phone then drops the page
      try { if (map.getTerrain()) map.setTerrain(null); } catch { /* the style is still loading: remove() below is all there is to do */ }
      map.remove(); if (mapRef.current === map) mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { applyOutlines(); if (geometry && !(extra && view === '3d')) fit(false); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry, earlier, showEarlier]);
  useEffect(() => { void applySnow(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snow, showSnow, dem, geometry]);
  const yearsKey = extra?.years.map((y) => `${y.year}${y.colour}`).join() ?? '', tipsKey = extra?.tips.map((t) => t.year).join() ?? '';
  useEffect(() => { applyYears(); applyTips(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearsKey, tipsKey]);
  useEffect(() => { applyLost(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extra?.lost?.key]);
  useEffect(() => { void applyTint(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extra?.tint?.key, dem, geometry]);
  // A gesture in the large view ends a camera move that is still under way.
  const turns = !!extra;
  useEffect(() => {
    const el = box.current;
    if (!turns || !el) return;
    const mine = () => { if (interactive.current) fitGen.current++; };
    el.addEventListener('wheel', mine, { passive: true }); el.addEventListener('pointerdown', mine);
    return () => { el.removeEventListener('wheel', mine); el.removeEventListener('pointerdown', mine); };
  }, [turns]);
  // DK-H: a new frame (stations loaded, the layer switched) frames the map again — flat at once, in 3D with the tilted camera
  const frameKey = frame ? JSON.stringify(frame) : '';
  const firstFrame = useRef(true);
  useEffect(() => {
    if (firstFrame.current) { firstFrame.current = false; if (!frameKey) return; }
    if (!ready.current) return;
    if (latest.current.view === '3d') apply3d(true); else fit(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey]);
  useEffect(() => { apply3d(view === '3d'); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  useEffect(() => { applyBasemap(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);
  useEffect(() => { applyOutlines(); const w = box.current?.clientWidth ?? 0; setDividerPx(compare == null ? null : compare * w); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compare]);

  useLayoutEffect(() => {
    if (!host) return;
    const parent = full ? (slot.current?.closest('.gl-root') ?? document.body) : slot.current;
    if (parent && host.parentElement !== parent) parent.appendChild(host);
    host.classList.toggle('is-full', full);
    mapRef.current?.resize();
    const id = requestAnimationFrame(() => mapRef.current?.resize());
    return () => cancelAnimationFrame(id);
  }, [full, host]);
  useEffect(() => () => { host?.remove(); }, [host]);
  useEffect(() => {
    if (!gated) return;
    setInteractive(full);
    if (!full && latest.current.view !== '3d') fit(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, gated]);

  // the divider is dragged with the pointer (mouse and touch), moved with the arrow keys
  const drag = useRef(false);
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    onCompare(Math.min(0.97, Math.max(0.03, (clientX - r.left) / r.width)));
  };

  const pane = (
    <>
      <div ref={box} className="gl-map-canvas" role="img" aria-label={`Karte des Gletschers ${g.name ?? g.id}${view === '3d' ? ', 3D-Ansicht' : ''}${gated && !full ? ' — zum Zoomen oben rechts vergrößern' : ''}`} />
      {compare != null && dividerPx != null && (
        <div className="gl-divider" style={{ left: `${compare * 100}%` }}>
          <button type="button" className="gl-divider-handle" role="slider" aria-label="Vergleichsregler: früherer Umriss links, heutiger rechts" aria-valuemin={3} aria-valuemax={97} aria-valuenow={Math.round(compare * 100)}
            onPointerDown={(e) => { drag.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { if (drag.current) move(e.clientX); }}
            onPointerUp={(e) => { drag.current = false; (e.target as HTMLElement).releasePointerCapture(e.pointerId); }}
            onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); onCompare(Math.max(0.03, compare - 0.03)); } else if (e.key === 'ArrowRight') { e.preventDefault(); onCompare(Math.min(0.97, compare + 0.03)); } }}>
            <span aria-hidden="true">⇆</span>
          </button>
        </div>
      )}
      {gated && !extra && <ExpandButton expanded={full} onClick={() => setFull(!full)} label={full ? 'Kleiner machen' : 'Vergrößern — dann zoombar'} />}
    </>
  );
  const inner = extra ? <><div className="gl-nd-pane">{pane}{extra.overlay}</div>{full ? extra.bar : null}</> : pane;
  if (gated && host) return <div ref={slot} className="gl-sheet-map-slot">{createPortal(inner, host)}</div>;
  return <div className="gl-sheet-map-wrap">{inner}</div>;
}
