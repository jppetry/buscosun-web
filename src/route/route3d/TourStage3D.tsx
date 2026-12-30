/**
 * Phase TD (`audit/tour-detail-3d.md`) — the third picture on the stage of the route view: the tour on the real terrain, in the
 * colours of the simulation, with the same clock (`pos`) and the same places as „Tour“ and „Karte“.
 *
 * Only built-in MapLibre layers (vector tiles, hillshade, `color-relief` for the zone where snow falls, a dark `background` layer
 * for the evening) and the existing `CurtainLayer` behind „Mehr Ebenen“ — no shader is written or changed here. The exaggeration
 * of the map and of the curtain is ONE constant, otherwise the wall would float.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CurtainLayer } from '../../threed/CurtainLayer';
import { buildStreamlineSegments } from '../../threed/curtainMesh';
import { buildAnnotatedCurtain } from '../../threed/sectionImage';
import type { EnrichmentMeta } from '../../pointForecast/weatherEnrichment';
import type { SampleETA } from '../tourTiming';
import type { TourTrack } from '../tourTrack';
import { de, height, hm, type LivePoint, type LiveStep } from '../tourLiveModel';
import { TOUR_WET_MMH } from '../tourResultModel';
import { COLOR, mix, rgb } from '../tourSim';
import { Ic, ICON, LEVEL_COLOR, levelColor, NO_DATA, SNOW_COLOR, mePath } from '../tourLiveParts';
import { buildScene } from './model';
import { buildGroundLayers, buildRouteSection, CURTAIN_BAND_AGL_M, flowSignAlongLine, interpTrack, nearestDist, segmentCoords, terrainChips } from './routeSection';
import { StageFx, type FxState } from './stageFx';
import './tourStage3d.css';

const EXAGGERATION = 1.5;
const DEM = { type: 'raster-dem' as const, tiles: ['https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium' as const, tileSize: 256, maxzoom: 14 };
const VIEW_PITCH = 60, VIEW_OFFSET_DEG = 42;

type ColorMode = 'all' | 'wind' | 'feel' | 'rain';
const MODES: Array<[ColorMode, string]> = [['all', 'Gesamt'], ['wind', 'Wind'], ['feel', 'Gefühlt'], ['rain', 'Regen']];
type Cam = 'all' | 'go' | null;

/** Special layers. All off at first; the choice stays on the device. */
const EXTRA = ['wall', 'gust', 'wallTemp', 'clouds', 'streamlines', 'warn'] as const;
type Extra = (typeof EXTRA)[number];
const EXTRA_LABEL: Record<Extra, string> = { wall: `Wind bis ${CURTAIN_BAND_AGL_M} m Höhe`, gust: 'Böen statt Wind', wallTemp: 'Temperaturschichten', clouds: 'Wolkenstockwerke', streamlines: 'Windströmung', warn: 'Amtliche Warnzone' };
const EXTRA_KEY = 'bsc.tour3d.extra';
const loadExtra = (): Record<Extra, boolean> => {
  let on: unknown = [];
  try { on = JSON.parse(localStorage.getItem(EXTRA_KEY) ?? '[]'); } catch { /* private mode */ }
  return Object.fromEntries(EXTRA.map((k) => [k, Array.isArray(on) && on.includes(k)])) as Record<Extra, boolean>;
};

export interface TourStage3DProps {
  steps: LiveStep[]; points: LivePoint[]; track: TourTrack; samples: SampleETA[]; meta: EnrichmentMeta;
  s: LiveStep; bike: boolean; calm: boolean;
  pos: { current: number };
  /** Share of the normal playing speed — walking along needs time to look. */
  rate: { current: number };
  /** Where the switches below the stage go. */
  tools: HTMLElement | null;
  big: boolean; onBig: (b: boolean) => void;
  onGo: (f: number) => void; onPoint: (p: LivePoint) => void;
}

const colorAt = (m: ColorMode, s: LiveStep): string => {
  if (m === 'all') return levelColor(s.level);
  if (m === 'wind') { const g = s.gust ?? s.wind; return g == null ? NO_DATA : rgb(COLOR.wind(Math.round(g / 3) * 3)); }
  if (m === 'feel') { const f = s.feel ?? s.temp; return f == null ? NO_DATA : rgb(COLOR.temp(Math.round(f))); }
  return s.rain == null ? NO_DATA : s.snow ? SNOW_COLOR : rgb(COLOR.rain(s.rain < TOUR_WET_MMH ? 0 : Math.round(s.rain * 10) / 10));
};
type Fc = GeoJSON.FeatureCollection<GeoJSON.LineString, { color: string }>;
const fcOf = (l: Array<{ color: string; coords: Array<[number, number]> }>): Fc => ({ type: 'FeatureCollection', features: l.filter((x) => x.coords.length > 1).map((x) => ({ type: 'Feature', properties: { color: x.color }, geometry: { type: 'LineString', coordinates: x.coords } })) });

function styleOf(): maplibregl.StyleSpecification {
  const name: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'name:de'], ['get', 'name']];
  const w = (a: number, b: number): maplibregl.ExpressionSpecification => ['interpolate', ['exponential', 1.4], ['zoom'], 9, a, 15, b];
  const line = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
  const V = { source: 'osm' };
  const label = { 'text-color': '#fff', 'text-halo-color': '#17322b', 'text-halo-width': 1.6, 'text-halo-blur': 0.6 };
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      // two sources with the same tiles: MapLibre asks for it, the shading is finer that way
      dem: { ...DEM, attribution: 'Höhen: Mapzen' }, shade: DEM,
      route: { type: 'geojson', data: fcOf([]) }, warn: { type: 'geojson', data: fcOf([]) },
    },
    terrain: { source: 'dem', exaggeration: EXAGGERATION },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': '#A8BF79' } },
      { id: 'cover', type: 'fill', ...V, 'source-layer': 'landcover', paint: { 'fill-antialias': false, 'fill-color': ['match', ['get', 'class'], 'wood', '#3F7D57', 'grass', '#93B871', 'farmland', '#C6C684', 'ice', '#EEF5F8', 'rock', '#B9B2A2', 'sand', '#E3D6AE', 'wetland', '#8FB59A', '#A8BF79'] } },
      { id: 'towns', type: 'fill', ...V, 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail']]], paint: { 'fill-color': '#DDD2BA' } },
      { id: 'water', type: 'fill', ...V, 'source-layer': 'water', paint: { 'fill-color': '#5E9FBE' } },
      { id: 'rivers', type: 'line', ...V, 'source-layer': 'waterway', layout: line, paint: { 'line-color': '#5E9FBE', 'line-width': w(0.5, 3) } },
      { id: 'shade', type: 'hillshade', source: 'shade', paint: { 'hillshade-exaggeration': 0.5, 'hillshade-shadow-color': '#24423a', 'hillshade-highlight-color': '#fff6da', 'hillshade-accent-color': '#3d5b4b' } },
      { id: 'paths', type: 'line', ...V, 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]], layout: line, paint: { 'line-color': '#EFE6D2', 'line-width': w(0.2, 2.2), 'line-opacity': 0.75 } },
      { id: 'roads', type: 'line', ...V, 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]], layout: line, paint: { 'line-color': '#F6EBCB', 'line-width': w(0.7, 6) } },
      { id: 'houses', type: 'fill', ...V, 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': '#C7A88F' } },
      { id: 'snow', type: 'color-relief', source: 'shade', layout: { visibility: 'none' }, paint: { 'color-relief-color': snowRamp(9000) } },
      { id: 'dusk', type: 'background', paint: { 'background-color': '#16233f', 'background-opacity': 0 } },
      { id: 'warn', type: 'line', source: 'warn', layout: line, paint: { 'line-color': ['get', 'color'], 'line-width': 20, 'line-opacity': 0.5 } },
      { id: 'route-edge', type: 'line', source: 'route', layout: line, paint: { 'line-color': '#fff', 'line-width': 10 } },
      { id: 'route', type: 'line', source: 'route', layout: line, paint: { 'line-color': ['get', 'color'], 'line-width': 5.5 } },
      { id: 'places', type: 'symbol', ...V, 'source-layer': 'place', filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village']]], layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': ['match', ['get', 'class'], 'city', 17, 'town', 15, 13], 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], 'text-padding': 14, 'text-max-width': 8 }, paint: label },
      { id: 'peaks', type: 'symbol', ...V, 'source-layer': 'mountain_peak', minzoom: 10, filter: ['has', 'name'], layout: { 'text-field': ['case', ['has', 'ele'], ['concat', name, '\n', ['to-string', ['round', ['to-number', ['get', 'ele'], 0]]], ' m'], name], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-anchor': 'bottom', 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], 'text-padding': 22, 'text-max-width': 9 }, paint: label },
    ],
  };
}
/** White from just below the snow line upwards — the forecast gives a line, on the mountain it is a zone. */
function snowRamp(line: number): maplibregl.ExpressionSpecification {
  const c = (a: number) => `rgba(234,242,248,${a})`;
  return ['interpolate', ['linear'], ['elevation'], line - 220, c(0), line - 150, c(0.18), line, c(0.62), line + 80, c(0.84)] as unknown as maplibregl.ExpressionSpecification;
}

export default function TourStage3D(p: TourStage3DProps) {
  const { steps, points, track, s, calm, tools, big, onBig, onPoint } = p;
  const box = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null), mapRef = useRef<maplibregl.Map | null>(null), curtain = useRef<CurtainLayer | null>(null);
  const markers = useRef(new Set<maplibregl.Marker>());
  const [ready, setReady] = useState(false), [ground, setGround] = useState(false), [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<ColorMode>('all');
  const [cam, setCamState] = useState<Cam>('all');
  const [show, setShow] = useState({ snow: true, wind: true, cloud: false });
  const [extra, setExtra] = useState(loadExtra), [more, setMore] = useState(false);
  const len = track.points[track.points.length - 1]?.dist || 1;

  // `own`: somebody turned or zoomed since the view was chosen; `hold`: until then the camera leaves the direction alone
  const now = useRef({ p, show, cam, len, hold: 0, own: false, dirty: true });
  now.current = { ...now.current, p, show, cam, len };
  const touch = () => { now.current.dirty = true; };

  /* ---------------------------------------------------------------- camera */
  /** Whole way in the picture, seen from its low end. Measured on the terrain itself, because the tilt changes what fits. */
  const fit = useCallback((animate: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    const pts = now.current.p.track.points, n = 70, line = Array.from({ length: n + 1 }, (_, i) => pts[Math.round((i / n) * (pts.length - 1))]);
    const b = new maplibregl.LngLatBounds();
    line.forEach((q) => b.extend([q.lon, q.lat]));
    const first = line[0], last = line[n], loop = Math.hypot(first.lat - last.lat, first.lon - last.lon) < 0.004;
    const top = loop && Number.isFinite(first.ele) ? line.reduce((x, q) => (q.ele > x.ele ? q : x)) : last;
    const [from, to] = Number.isFinite(first.ele) && Number.isFinite(top.ele) && first.ele > top.ele ? [top, first] : [first, top];
    const bearing = (Math.atan2((to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180), to.lat - from.lat) * 180) / Math.PI - VIEW_OFFSET_DEG;
    const el = map.getContainer(), W = el.clientWidth, H = el.clientHeight, small = W < 700;
    const pad = small ? { l: 34, r: 34, t: 186, b: 96 } : { l: 120, r: 120, t: W < 1000 ? 215 : 172, b: 104 };
    const old = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
    const c = b.getCenter(), pitch = VIEW_PITCH;
    let zoom = (map.cameraForBounds(b, { bearing, padding: 20 })?.zoom ?? 10) - 0.6, center: [number, number] = [c.lng, c.lat];
    for (let k = 0; k < 9; k++) {
      // the ground height below the picture, see the follow camera: without it the way slips down
      map.jumpTo({ center, zoom, bearing, pitch, elevation: map.queryTerrainElevation(center) ?? 0 });
      const q = line.map((x) => map.project([x.lon, x.lat])), x0 = Math.min(...q.map((x) => x.x)), x1 = Math.max(...q.map((x) => x.x)), y0 = Math.min(...q.map((x) => x.y)), y1 = Math.max(...q.map((x) => x.y));
      const scale = Math.min((W - pad.l - pad.r) / Math.max(30, x1 - x0), (H - pad.t - pad.b) / Math.max(30, y1 - y0));
      const dx = (x0 + x1) / 2 - (pad.l + W - pad.r) / 2, dy = ((y0 + y1) / 2 - (pad.t + H - pad.b) / 2) / Math.cos((pitch * Math.PI) / 180), a = (bearing * Math.PI) / 180;
      const deg = 360 / (512 * 2 ** zoom);
      center = [center[0] + (dx * Math.cos(a) - dy * Math.sin(a)) * deg * 0.85, center[1] - (dx * Math.sin(a) + dy * Math.cos(a)) * deg * Math.cos((center[1] * Math.PI) / 180) * 0.85];
      zoom = Math.min(15, Math.max(5, zoom + Math.log2(Math.max(0.2, Math.min(3, scale))) * 0.8));
    }
    if (animate) { map.jumpTo(old); map.easeTo({ center, zoom, bearing, pitch, duration: 900 }); } else map.jumpTo({ center, zoom, bearing, pitch, elevation: map.queryTerrainElevation(center) ?? 0 });
  }, []);
  const setCam = (c: Cam) => { setCamState(c); now.current.hold = 0; now.current.own = false; if (c === 'all') fit(!calm); touch(); };

  /* ---------------------------------------------------------------- map */
  useEffect(() => {
    const el = box.current, cv = canvas.current;
    if (!el || !cv) return;
    const a = now.current.p.track.points[0];
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: el, style: styleOf(), center: [a.lon, a.lat], zoom: 11, pitch: VIEW_PITCH, maxPitch: 78, minZoom: 5, maxZoom: 16,
        attributionControl: { compact: true }, dragPan: false, scrollZoom: false, doubleClickZoom: false, renderWorldCopies: false, fadeDuration: calm ? 0 : 300,
      });
    } catch { setFailed(true); return; } // no WebGL
    mapRef.current = map;
    map.getCanvas().setAttribute('aria-label', 'Gelände in 3D mit deiner Strecke');
    map.touchZoomRotate.enable(); map.touchPitch.enable();
    let raf = 0, last = 0, seen = true, shownPos = -1;
    const fx = new StageFx(map, cv, EXAGGERATION);
    const walkerEl = document.createElement('div');
    walkerEl.className = 't3-pin t3-me';
    walkerEl.innerHTML = `<span class="tl-hz"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${mePath(now.current.p.bike)}"/></svg></span>`;
    const walker = new maplibregl.Marker({ element: walkerEl, anchor: 'bottom', opacityWhenCovered: '0.55' }).setLngLat([a.lon, a.lat]).addTo(map);
    markers.current.add(walker);

    map.on('style.load', () => { fit(false); setReady(true); touch(); });
    // heights arrive after the first picture and lift the way: measure again until the whole way really is in the picture
    let refit = 0, credit = 0;
    map.on('idle', () => {
      setGround(true);
      // the map credit is shown first and then folds into its „i“, as it would after the first drag of the map
      if (!credit) credit = window.setTimeout(() => { const d = el.querySelector('.maplibregl-ctrl-attrib'); d?.classList.remove('maplibregl-compact-show'); d?.removeAttribute('open'); }, 6000);
      if (refit > 3 || now.current.own || now.current.cam !== 'all') return;
      const pts = now.current.p.track.points, h = el.clientHeight, ys = Array.from({ length: 25 }, (_, i) => { const q = pts[Math.round((i / 24) * (pts.length - 1))]; return map.project([q.lon, q.lat]).y; });
      if (refit++ === 0 || Math.min(...ys) < 110 || Math.max(...ys) > h - 74) fit(false);
    });
    map.on('move', touch);
    map.on('click', (e) => { const d = nearestDist(now.current.p.track.points, e.lngLat.lat, e.lngLat.lng); if (d != null) now.current.p.onGo(d / now.current.len); });

    // one finger or the mouse turns the terrain; the page keeps scrolling up and down
    const ptr = new Map<number, [number, number]>();
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; if (e.target !== map.getCanvas()) return; ptr.set(e.pointerId, [e.clientX, e.clientY]); };
    const move = (e: PointerEvent) => {
      const q = ptr.get(e.pointerId);
      if (!q || ptr.size > 1) return;
      const dx = e.clientX - q[0], dy = e.clientY - q[1];
      if (!dx && !dy) return;
      ptr.set(e.pointerId, [e.clientX, e.clientY]);
      now.current.own = true; now.current.hold = performance.now() + 2500;
      map.jumpTo({ bearing: map.getBearing() + dx * 0.35, pitch: Math.max(20, Math.min(78, map.getPitch() - (e.pointerType === 'mouse' || now.current.p.big ? dy * 0.25 : 0))) });
    };
    const up = (e: PointerEvent) => { ptr.delete(e.pointerId); };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    // the wheel belongs to the page until somebody works with the map
    const wheel = (e: WheelEvent) => {
      const mine = e.ctrlKey || now.current.p.big || el.contains(document.activeElement) || performance.now() < now.current.hold + 1500;
      if (mine) { now.current.own = true; now.current.hold = performance.now() + 2500; map.scrollZoom.enable(); } else map.scrollZoom.disable();
    };
    el.addEventListener('wheel', wheel, { capture: true, passive: true });
    map.on('zoomstart', (e) => { if ((e as { originalEvent?: Event }).originalEvent) { now.current.own = true; now.current.hold = performance.now() + 2500; } });

    // flags and hazards at one place stand on poles of different height. MapLibre moves markers only with the camera;
    // heights that arrive later would leave them floating, so every marker is set again once the ground is complete
    const lift = () => {
      for (const m of markers.current) m.setLngLat(m.getLngLat());
      const used: Array<[number, number]> = [];
      for (const m of el.querySelectorAll<HTMLElement>('.t3-pin:not(.t3-me)')) {
        m.style.setProperty('--h', '16px'); m.style.zIndex = '5';
        const r = m.getBoundingClientRect(), x = r.left + r.width / 2;
        let y = r.top, h = 16;
        while (used.some((u) => Math.abs(u[0] - x) < 44 && Math.abs(u[1] - y) < 34) && h < 150) { h += 36; y -= 36; }
        if (h > 16) { m.style.setProperty('--h', `${h}px`); m.style.zIndex = h > 60 ? '3' : '4'; }
        used.push([x, y]);
      }
    };
    map.on('moveend', lift); map.on('idle', lift);

    const tick = (t: number) => {
      raf = seen ? requestAnimationFrame(tick) : 0;
      const n = now.current, follow = n.cam === 'go';
      if (document.hidden || (!follow && t - last < 30)) return;
      const dt = Math.min(0.07, (t - last) / 1000), f = n.p.pos.current, pts = n.p.track.points;
      last = t;
      if (calm && !n.dirty && f === shownPos) return;
      n.dirty = false;
      const me = interpTrack(pts, f * n.len);
      if (f !== shownPos) { walker.setLngLat([me.lon, me.lat]); shownPos = f; }
      if (follow && !map.isEasing()) {
        const span = n.p.bike ? 1400 : 500, q0 = interpTrack(pts, Math.max(0, f * n.len - span * 0.5)), q1 = interpTrack(pts, Math.min(n.len, f * n.len + span));
        const want = (Math.atan2((q1.lon - q0.lon) * Math.cos((me.lat * Math.PI) / 180), q1.lat - q0.lat) * 180) / Math.PI;
        const c = map.getCenter(), k = calm ? 1 : Math.min(1, dt * 4), free = t < n.hold, turn = (((want - map.getBearing() + 540) % 360) + 360) % 360 - 180, z = n.p.bike ? 12.9 : 13.8, dz = z - map.getZoom();
        const far = Math.hypot((me.lon - c.lng) * 70, (me.lat - c.lat) * 111);
        if (far > 0.004 || (!free && (Math.abs(turn) > 0.4 || (Math.abs(dz) > 0.02 && !n.own)))) {
          // MapLibre 5.24 looks the ground height up at a broken zoom level and gets 0; without the right one the walker drifts off
          const to: [number, number] = [c.lng + (me.lon - c.lng) * k, c.lat + (me.lat - c.lat) * k];
          map.jumpTo({ center: to, elevation: map.queryTerrainElevation(to) ?? 0, bearing: map.getBearing() + (free ? 0 : turn * (calm ? 1 : Math.min(1, dt * 0.9))), zoom: map.getZoom() + (n.own ? 0 : dz * k), pitch: map.getPitch() + (n.own ? 0 : (66 - map.getPitch()) * k) });
        }
      }
      const st = n.p.s, area = areaOf(pts, n.len, follow ? me : null, n.p.bike);
      const state: FxState = { rain: st.rain != null && st.rain >= TOUR_WET_MMH ? st.rain : 0, snow: st.snow, wind: st.gust ?? st.wind, from: st.from, cloud: st.cloud ?? 0, showWind: n.show.wind, showCloud: n.show.cloud, ...area };
      fx.draw(state, calm ? 0 : dt);
    };
    const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const io = new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; if (seen) start(); });
    io.observe(el);
    start();
    return () => {
      cancelAnimationFrame(raf); window.clearTimeout(credit); io.disconnect(); setReady(false); setGround(false); curtain.current = null; mapRef.current = null;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      // MapLibre 5.24 `remove()` leaves the terrain textures behind: hundreds of MB per map, a phone then drops the page
      try { if (map.getTerrain()) map.setTerrain(null); } catch { /* the style is still loading */ }
      map.remove(); markers.current.delete(walker);
    };
    // built once; everything else goes through the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // another tour or another way round: look at it anew
  const known = useRef(track);
  useEffect(() => { if (ready && known.current !== track) { known.current = track; setCamState('all'); fit(false); } }, [track, ready, fit]);
  useEffect(() => { box.current?.querySelector('.t3-me path')?.setAttribute('d', mePath(p.bike)); }, [p.bike]);
  useEffect(() => { p.rate.current = cam === 'go' ? Math.min(1, ((p.bike ? 450 : 260) * 32) / len) : 1; return () => { p.rate.current = 1; }; }, [cam, p.bike, p.rate, len]);
  useEffect(() => { const m = mapRef.current; if (!m) return; m.resize(); if (now.current.cam === 'all') fit(false); }, [big, fit]);

  /* ---------------------------------------------------------------- what lies on the terrain */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const runs: Array<{ color: string; from: number; to: number }> = [];
    steps.forEach((x, i) => {
      const color = colorAt(mode, x), from = i === 0 ? 0 : (steps[i - 1].f + x.f) / 2, to = i === steps.length - 1 ? 1 : (x.f + steps[i + 1].f) / 2, l = runs[runs.length - 1];
      if (l?.color === color) l.to = to; else runs.push({ color, from, to });
    });
    (map.getSource('route') as maplibregl.GeoJSONSource).setData(fcOf(runs.map((r) => ({ color: r.color, coords: segmentCoords(track.points, r.from * len, r.to * len) }))));
  }, [ready, steps, mode, track, len]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const first = track.points[0], last = track.points[track.points.length - 1], out: maplibregl.Marker[] = [];
    const pin = (inner: HTMLElement, lon: number, lat: number) => {
      const el = document.createElement('div');
      el.className = 't3-pin'; el.append(inner);
      const m = new maplibregl.Marker({ element: el, anchor: 'bottom', opacityWhenCovered: '0.35' }).setLngLat([lon, lat]).addTo(map);
      out.push(m); markers.current.add(m);
    };
    const flag = (t: string) => { const e = document.createElement('span'); e.className = 't3-flag'; e.textContent = t; return e; };
    if (nearestLoop(first, last)) pin(flag('Start und Ziel'), first.lon, first.lat);
    else { pin(flag('Start'), first.lon, first.lat); pin(flag('Ziel'), last.lon, last.lat); }
    return () => out.forEach((m) => { m.remove(); markers.current.delete(m); });
  }, [ready, track]);
  // hazards are React buttons inside MapLibre markers, so they share icon, name and action with the time line
  const pins = useMemo(() => points.filter((q) => q.at != null && q.level > 0).map((q) => { const el = document.createElement('div'); el.className = 't3-pin'; return { q, el }; }), [points]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const m = pins.map(({ q, el }) => new maplibregl.Marker({ element: el, anchor: 'bottom', opacityWhenCovered: '0.35' }).setLngLat([steps[q.at!].lon, steps[q.at!].lat]).addTo(map));
    m.forEach((x) => markers.current.add(x));
    return () => m.forEach((x) => { x.remove(); markers.current.delete(x); });
  }, [ready, pins, steps]);

  /* ---------------------------------------------------------------- weather of the moment */
  const wet = s.rain != null && s.rain >= TOUR_WET_MMH, line = s.w?.snowLineM ?? s.w?.fusion?.snowLineM ?? null;
  const zone = show.snow && wet && line != null ? Math.round(line / 20) * 20 : null;
  const night = Math.round(Math.max(0, Math.min(1, (-0.8 - s.sunAlt) / 6)) * 20) / 20, grey = Math.round((s.cloud ?? 50) / 10) / 10;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setLayoutProperty('snow', 'visibility', zone == null ? 'none' : 'visible');
    if (zone != null) map.setPaintProperty('snow', 'color-relief-color', snowRamp(zone));
  }, [ready, zone]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const c = (clear: [number, number, number], cloudy: [number, number, number], dark: [number, number, number]) => { const v = mix(mix(clear, cloudy, grey), dark, night); return `rgb(${v.map(Math.round).join(',')})`; };
    map.setPaintProperty('dusk', 'background-opacity', night * 0.56);
    map.setSky({ 'sky-color': c([122, 176, 214], [143, 166, 180], [34, 50, 84]), 'horizon-color': c([214, 230, 234], [198, 209, 210], [74, 88, 120]), 'fog-color': c([222, 231, 224], [206, 214, 208], [58, 72, 102]), 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.55 });
  }, [ready, night, grey]);
  useEffect(touch, [s, show, mode, cam]);

  /* ---------------------------------------------------------------- special layers */
  const need = more || EXTRA.some((k) => extra[k]);
  const deep = useMemo(() => {
    if (!need) return null;
    const scene = buildScene({ samples: p.samples, points: track.points, countries: p.meta.countries, coverage: p.meta.coverage }), section = buildRouteSection(scene.columns, track.points);
    return { section, warn: buildGroundLayers(scene, track.points, 1).warnSegments, chips: terrainChips(scene, { cloudsUsable: section != null && section.cloudsUsable !== false, arrowCount: 1 }) };
  }, [need, p.samples, p.meta, track]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('warn') as maplibregl.GeoJSONSource).setData(fcOf(extra.warn && deep ? deep.warn : []));
    if (!deep?.section) return;
    if (!curtain.current) { if (!extra.wall && !extra.streamlines) return; curtain.current = new CurtainLayer({ id: 'curtain', exaggeration: EXAGGERATION, opacity: 0.72 }); map.addLayer(curtain.current, 'places'); }
    const x = deep.section.section, img = buildAnnotatedCurtain(x, { useGust: extra.gust, temp: extra.wallTemp, clouds: extra.clouds });
    if (img) curtain.current.setCurtain(extra.wall ? x.columns : [], x.topM, img, CURTAIN_BAND_AGL_M);
    curtain.current.setStreamlines(extra.streamlines ? buildStreamlineSegments(x.columns, x.topM, x.terrainMinM, flowSignAlongLine(x)) : []);
  }, [ready, deep, extra]);
  const flip = (k: Extra) => setExtra((o) => {
    const n = { ...o, [k]: !o[k] };
    // these three are painted on the wall
    if (n[k] && (k === 'gust' || k === 'wallTemp' || k === 'clouds')) n.wall = true;
    if (k === 'wall' && !n.wall) n.gust = n.wallTemp = n.clouds = false;
    try { localStorage.setItem(EXTRA_KEY, JSON.stringify(EXTRA.filter((x) => n[x]))); } catch { /* private mode */ }
    return n;
  });
  const chipOf = (k: Extra) => deep?.chips.find((c) => c.key === k);

  /* ---------------------------------------------------------------- full screen */
  useEffect(() => {
    if (!big) return;
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onBig(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [big, onBig]);
  useEffect(() => () => onBig(false), [onBig]);

  if (failed) return <div className="t3-none"><p><b>Dein Browser kann das Gelände nicht in 3D zeichnen.</b> „Tour“ und „Karte“ zeigen dieselben Werte.</p></div>;
  const grad = (f: (v: number) => [number, number, number], a: number, b: number) => `linear-gradient(90deg,${Array.from({ length: 9 }, (_, i) => rgb(f(a + ((b - a) * i) / 8))).join(',')})`;
  return (
    <>
      <div className={`t3-map${big ? ' is-big' : ''}`} ref={box} />
      <canvas className="t3-fx" ref={canvas} aria-hidden="true" />
      {!ground && <p className="t3-wait" role="status">Gelände wird geladen …</p>}
      {pins.map(({ q, el }) => createPortal(<button type="button" className={`tl-hz l${q.level}`} aria-label={`${q.title}, ${hm(steps[q.at!].at)} Uhr`} onClick={(e) => { e.stopPropagation(); onPoint(q); }}>{ICON[q.kind]}</button>, el, q.title))}
      {big && <input className="t3-range" type="range" min={0} max={steps.length - 1} value={s.i} aria-label="Stelle auf der Tour" aria-valuetext={`${hm(s.at)} Uhr`} onChange={(e) => p.onGo(steps[Number(e.target.value)].f)} />}
      <div className="t3-cam">
        <div className="tl-seg" role="group" aria-label="Blick">
          <button type="button" aria-pressed={cam === 'all'} onClick={() => setCam('all')}>Überblick</button>
          <button type="button" aria-pressed={cam === 'go'} onClick={() => setCam('go')}>{p.bike ? 'Mitfahren' : 'Mitgehen'}</button>
        </div>
        <button type="button" className="t3-big" aria-pressed={big} aria-label={big ? 'Klein anzeigen' : 'Groß anzeigen'} onClick={() => onBig(!big)}>{big ? <Ic><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></Ic> : <Ic><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Ic>}</button>
      </div>
      {tools && createPortal(
        <div className="t3-tools">
          <div className="t3-row">
            <div className="tl-seg" role="group" aria-label="Weg einfärben nach">{MODES.map(([id, l]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{l}</button>)}</div>
            <div className="t3-leg">
              {mode === 'all' ? ['unauffällig', 'spürbar', 'fordernd'].map((x, i) => <em key={x} style={{ ['--c' as string]: LEVEL_COLOR[i] }}>{x}</em>)
                : mode === 'wind' ? <>10<i style={{ background: grad(COLOR.wind, 10, 90) }} />{'90 km/h'}</>
                  : mode === 'feel' ? <>−15<i style={{ background: grad(COLOR.temp, -15, 28) }} />{'28 °C'}</>
                    : <>trocken<i style={{ background: grad(COLOR.rain, 0, 4) }} />{'4 mm/h'} <em style={{ ['--c' as string]: SNOW_COLOR }}>Schnee</em></>}
            </div>
            <div className="t3-tg" role="group" aria-label="Zeigen">
              {([['snow', 'Schneefall'], ['wind', 'Windlinien'], ['cloud', 'Wolken']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={show[k]} onClick={() => setShow((o) => ({ ...o, [k]: !o[k] }))}>{l}</button>)}
              <button type="button" className="is-more" aria-expanded={more} onClick={() => setMore((v) => !v)}>Mehr Ebenen</button>
            </div>
          </div>
          {more && (
            <div className="t3-tg t3-extra" role="group" aria-label="Mehr Ebenen">
              {EXTRA.map((k) => { const c = chipOf(k), no = !deep?.section && k !== 'warn' ? 'keine Daten' : c && !c.ok ? c.empty ?? 'keine Daten' : null; return <button key={k} type="button" aria-pressed={extra[k]} disabled={no != null} onClick={() => flip(k)}>{EXTRA_LABEL[k]}{no && <small>{no}</small>}</button>; })}
            </div>
          )}
          <p className="tl-tip">
            {zone != null ? `Um ${hm(s.at)} Uhr fällt ab rund ${height(zone)} Schnee. ` : show.snow && wet && s.snow ? `Um ${hm(s.at)} Uhr schneit es hier. ` : ''}
            Ziehen dreht das Gelände, zwei Finger oder das Mausrad holen es näher. Tippe auf die Strecke, um das Wetter dort zu sehen. Die Höhen sind {de(EXAGGERATION, 1)}-fach überzeichnet.
          </p>
        </div>, tools)}
    </>
  );
}

const nearestLoop = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 74) < 0.15;

/** Where wind lines and clouds are drawn: the whole tour, or around the traveller. */
const areas = new WeakMap<object, { lat: number; lon: number; half: number }>();
function areaOf(pts: TourTrack['points'], len: number, me: { lat: number; lon: number } | null, bike: boolean) {
  if (me) return { lat: me.lat, lon: me.lon, half: bike ? 5 : 2.6 };
  let a = areas.get(pts);
  if (!a) {
    let s = 90, n = -90, w = 180, e = -180;
    for (const q of pts) { if (q.lat < s) s = q.lat; if (q.lat > n) n = q.lat; if (q.lon < w) w = q.lon; if (q.lon > e) e = q.lon; }
    a = { lat: (s + n) / 2, lon: (w + e) / 2, half: Math.max(1.5, len / 20_000, ((n - s) * 111) / 2, ((e - w) * 111 * Math.cos((s * Math.PI) / 180)) / 2) };
    areas.set(pts, a);
  }
  return a;
}
