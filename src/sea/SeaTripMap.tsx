/**
 * SN (`audit/seewetter-neu.md`) — the map of the trip page: aerial picture, the route in the colour of each hour, its
 * points to drag, the boat, and drawing with a finger or the mouse. A plain MapLibre map with one raster source and line
 * layers, like `SeaMiniMap.tsx`; it knows nothing of the weather, only what it is given to draw.
 */
import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { PlanPos } from './seaPlanner';
import { SEA_TRIP_MAX_POINTS, routePosAt, tripRoute, type TripPoint } from './seaTrip';
import { simplifyTo, type PlanPiece, type PlanPoint } from './seaTripPlan';
import { GLANCE_FILL } from './seaGlance';

type LL = [number, number];
export interface TripMapSpot { id: string; name: string; at: TripPoint }
interface Props {
  route: boolean; pts: readonly TripPoint[]; pin: TripPoint;
  pieces: readonly PlanPiece[]; dry: readonly LL[][]; arrows: ReadonlyArray<{ pos: PlanPos; to: number }>;
  boat: { pos: PlanPos; title: string; text: string; share: number } | null; boatSvg: string;
  spots: readonly TripMapSpot[]; nameOf: (p: TripPoint) => string | null;
  drawing: boolean; fit: string;
  onTap: (p: TripPoint, spot: TripMapSpot | null) => void; onPoints: (p: TripPoint[]) => void; onPin: (p: TripPoint) => void;
  onBoat: (share: number) => void; onNudge: (d: number) => void; onDrawn: (p: TripPoint[]) => void;
}
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const line = (coordinates: LL[], properties: Record<string, unknown> = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const ll = (p: PlanPos): LL => [p.lon, p.lat];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: { base: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 17, attribution: 'Luftbild: Esri World Imagery' } },
  layers: [{ id: 'base', type: 'raster', source: 'base' }],
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = () => matchMedia('(pointer: coarse)').matches;
/** Arrow for the wind, drawn once: white with a dark edge. */
function arrowImage(): ImageData {
  const c = document.createElement('canvas');
  c.width = 36; c.height = 48;
  const x = c.getContext('2d')!;
  x.scale(2, 2); x.beginPath();
  for (const [a, b] of [[9, 1], [16, 12], [11, 11], [11, 23], [7, 23], [7, 11], [2, 12]]) x.lineTo(a, b);
  x.closePath(); x.lineJoin = 'round'; x.strokeStyle = '#12323A'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#fff'; x.fill();
  return x.getImageData(0, 0, 36, 48);
}

export default function SeaTripMap(p: Props) {
  const el = useRef<HTMLDivElement | null>(null), pen = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null), [zoom, setZoom] = useState(0);
  const now = useRef(p);
  now.current = p;
  const spotNear = (m: maplibregl.Map, q: PlanPoint, r: number): TripMapSpot | null => {
    let best: TripMapSpot | null = null, d = r;
    for (const s of now.current.spots) { const a = m.project(ll(s.at)), k = Math.hypot(a.x - q.x, a.y - q.y); if (k < d) { d = k; best = s; } }
    return best;
  };
  const here = (m: maplibregl.Map, q: PlanPoint): TripPoint => { const g = m.unproject([q.x, q.y]); return { lat: r4(g.lat), lon: r4(g.lng) }; };
  const box = (): maplibregl.LngLatBoundsLike => {
    const { route, pts, pin, spots } = now.current, q0 = route ? pts[0] ?? pin : pin;
    // One point alone: far enough out that the nearest spot is in the picture, on the open sea there is nothing else to aim at.
    const off = (s: TripMapSpot) => [Math.abs(s.at.lon - q0.lon), Math.abs(s.at.lat - q0.lat)] as const;
    const [dx, dy] = spots.map(off).reduce((m, o) => (Math.hypot(o[0] * 0.6, o[1]) < Math.hypot(m[0] * 0.6, m[1]) ? o : m), [9, 9] as readonly [number, number]);
    const x = Math.max(0.28, Math.min(3, dx * 1.15)), y = Math.max(0.13, Math.min(1.5, dy * 1.15));
    const a = route && pts.length > 1 ? pts.map(ll) : [[q0.lon - x, q0.lat - y], [q0.lon + x, q0.lat + y]];
    return [[Math.min(...a.map((q) => q[0])), Math.min(...a.map((q) => q[1]))], [Math.max(...a.map((q) => q[0])), Math.max(...a.map((q) => q[1]))]];
  };
  const PAD = { top: 80, bottom: 100, left: 50, right: 60 };

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: STYLE, attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false, minZoom: 5, maxZoom: 14, bounds: box(), fitBoundsOptions: { padding: PAD, maxZoom: 11 } });
    m.touchZoomRotate.disableRotation();
    m.on('load', () => {
      m.addImage('tp-arrow', arrowImage(), { pixelRatio: 2 });
      for (const s of ['route', 'dry', 'spots', 'arrows', 'draw']) m.addSource(s, { type: 'geojson', data: EMPTY });
      const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
      m.addLayer({ id: 'r0', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#fff', 'line-width': 9, 'line-offset': ['get', 'o'] } });
      m.addLayer({ id: 'r1', type: 'line', source: 'route', layout: round, paint: { 'line-color': ['match', ['get', 'c'], 'passt', GLANCE_FILL.passt, 'knapp', GLANCE_FILL.knapp, 'see', GLANCE_FILL.see, GLANCE_FILL.ausserhalb], 'line-width': 5.5, 'line-offset': ['get', 'o'] } });
      m.addLayer({ id: 'dry', type: 'line', source: 'dry', paint: { 'line-color': '#C7421A', 'line-width': 7.5, 'line-dasharray': [0.9, 0.7] } });
      m.addLayer({ id: 'draw', type: 'line', source: 'draw', layout: round, paint: { 'line-color': '#fff', 'line-width': 6 } });
      m.addLayer({ id: 'spots', type: 'circle', source: 'spots', paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': 'rgba(10,72,83,0.7)', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'arrows', type: 'symbol', source: 'arrows', layout: { 'icon-image': 'tp-arrow', 'icon-rotate': ['get', 'r'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-offset': [0, -20], 'icon-rotation-alignment': 'map' } });
      setMap(m);
    });
    m.on('click', (e) => { const s = spotNear(m, e.point, coarse() ? 24 : 14); now.current.onTap(s ? s.at : here(m, e.point), s); });
    m.on('zoomend', () => setZoom(m.getZoom()));
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); setMap(null); m.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const put = (src: string, data: GeoJSON.FeatureCollection) => (map?.getSource(src) as maplibregl.GeoJSONSource | undefined)?.setData(data);
  useEffect(() => { put('spots', fc(p.spots.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: ll(s.at) } })))); }, [map, p.spots]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    put('route', fc(p.pieces.filter((q) => q.coords.length > 1).map((q) => line(q.coords, { c: q.cls, o: q.side }))));
    put('dry', fc(p.dry.map((c) => line(c))));
    put('arrows', fc(p.arrows.map((a) => ({ type: 'Feature', properties: { r: a.to }, geometry: { type: 'Point', coordinates: ll(a.pos) } }))));
  }, [map, p.pieces, p.dry, p.arrows]); // eslint-disable-line react-hooks/exhaustive-deps
  const fitted = useRef(p.fit);
  useEffect(() => {
    if (!map || fitted.current === p.fit) return;
    fitted.current = p.fit;
    map.fitBounds(box(), { padding: PAD, maxZoom: 11, duration: reduced() ? 0 : 500 });
  }, [map, p.fit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Points of the route (drag; a tap removes a point on the way), a handle in the middle of each stretch, or the place.
  useEffect(() => {
    if (!map) return;
    const marks: maplibregl.Marker[] = [], { route, pts, pin, nameOf } = p;
    const add = (tag: 'button' | 'div', cls: string, at: PlanPos, label: string, o: maplibregl.MarkerOptions = {}) => {
      const e = document.createElement(tag);
      e.className = cls;
      if (tag === 'button') { (e as HTMLButtonElement).type = 'button'; e.setAttribute('aria-label', label); e.append(document.createElement('i')); e.addEventListener('click', (ev) => ev.stopPropagation()); } else e.textContent = label;
      const m = new maplibregl.Marker({ element: e, ...o }).setLngLat(ll(at)).addTo(map);
      marks.push(m);
      return m;
    };
    const dropped = (m: maplibregl.Marker, snap: boolean): TripPoint => { const g = m.getLngLat(), s = snap ? spotNear(map, map.project(g), 24) : null; return s ? s.at : { lat: r4(g.lat), lon: r4(g.lng) }; };
    if (!route) {
      const m = add('button', 'tp-pin', pin, 'Platz verschieben', { draggable: true }), n = nameOf(pin);
      m.on('dragend', () => now.current.onPin(dropped(m, true)));
      if (n) add('div', 'tp-name', pin, n, { anchor: 'top', offset: [0, 18] });
    } else {
      const last = pts.length - 1;
      const wire = (m: maplibregl.Marker, i: number, ins: boolean) => {
        const next = (q: TripPoint) => (ins ? [...pts.slice(0, i), q, ...pts.slice(i)] : pts.map((x, j) => (j === i ? q : x)));
        m.on('drag', () => put('draw', fc([line(next(dropped(m, false)).map(ll))])));
        m.on('dragend', () => { put('draw', EMPTY); now.current.onPoints(next(dropped(m, !ins && (i === 0 || i === last)))); });
      };
      if (pts.length < SEA_TRIP_MAX_POINTS) for (let i = 1; i < pts.length; i++) {
        const a = map.project(ll(pts[i - 1])), b = map.project(ll(pts[i]));
        if (Math.hypot(a.x - b.x, a.y - b.y) > 70) wire(add('button', 'tp-mid', here(map, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), 'Hier ziehen, um die Route zu biegen', { draggable: true }), i, true);
      }
      pts.forEach((q, i) => {
        const end = i === 0 || i === last, m = add('button', `tp-pt${end ? ' is-end' : ''}`, q, i === 0 ? 'Start verschieben' : end ? 'Ziel verschieben' : `Punkt ${i} verschieben, antippen zum Löschen`, { draggable: true });
        wire(m, i, false);
        if (!end) m.getElement().addEventListener('click', () => now.current.onPoints(pts.filter((_, j) => j !== i)));
        const n = end ? nameOf(q) : null, up = i > 0 && pts[0].lat < q.lat;
        if (n) add('div', 'tp-name', q, n, { anchor: up ? 'bottom' : 'top', offset: [0, up ? -16 : 16] });
      });
    }
    return () => { for (const m of marks) m.remove(); };
  }, [map, p.route, p.pts, p.pin, p.nameOf, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // The boat: along the route by hand or with the arrow keys; its label says what is there at that time.
  const boat = useRef<{ m: maplibregl.Marker; tag: maplibregl.Marker } | null>(null), hasBoat = !!p.boat;
  useEffect(() => {
    if (!map || !hasBoat) return;
    const e = document.createElement('button'), tag = document.createElement('div'), at = ll(now.current.boat!.pos);
    e.type = 'button'; e.className = 'tp-boat'; e.innerHTML = p.boatSvg; tag.className = 'tp-tag';
    e.setAttribute('role', 'slider'); e.setAttribute('aria-label', 'Boot entlang der Route ziehen'); e.setAttribute('aria-valuemin', '0'); e.setAttribute('aria-valuemax', '100');
    for (const t of ['mousedown', 'touchstart', 'click'] as const) e.addEventListener(t, (ev) => ev.stopPropagation());
    e.onpointerdown = (ev) => { ev.stopPropagation(); ev.preventDefault(); e.focus({ preventScroll: true }); e.setPointerCapture(ev.pointerId); };
    e.onpointermove = (ev) => {
      if (!e.hasPointerCapture(ev.pointerId)) return;
      const b = map.getContainer().getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, r = tripRoute(now.current.pts);
      let d = Infinity, k = 0;
      for (let q = 0; q <= 150; q++) { const at2 = routePosAt(r, (q / 150) * r.km); if (!at2) return; const z = map.project(ll(at2)), n = Math.hypot(z.x - x, z.y - y); if (n < d) { d = n; k = q / 150; } }
      now.current.onBoat(k);
    };
    e.onkeydown = (ev) => { const d = ({ ArrowRight: 0.04, ArrowUp: 0.04, ArrowLeft: -0.04, ArrowDown: -0.04 } as Record<string, number>)[ev.key]; if (d) { ev.preventDefault(); ev.stopPropagation(); now.current.onNudge(d); } };
    boat.current = { m: new maplibregl.Marker({ element: e }).setLngLat(at).addTo(map), tag: new maplibregl.Marker({ element: tag, anchor: 'bottom', offset: [0, -30] }).setLngLat(at).addTo(map) };
    return () => { boat.current?.m.remove(); boat.current?.tag.remove(); boat.current = null; };
  }, [map, hasBoat, p.boatSvg]);
  useEffect(() => {
    if (!boat.current || !p.boat) return;
    const { m, tag } = boat.current, t = tag.getElement(), small = document.createElement('small');
    m.setLngLat(ll(p.boat.pos)); tag.setLngLat(ll(p.boat.pos));
    small.textContent = p.boat.text;
    t.replaceChildren(p.boat.title, small);
    m.getElement().setAttribute('aria-valuenow', String(Math.round(p.boat.share * 100)));
    m.getElement().setAttribute('aria-valuetext', `${p.boat.title}, ${p.boat.text}`);
  }, [map, p.boat, hasBoat, p.boatSvg]);

  // Drawing: one stroke from the start to the destination; near a spot the ends snap to it.
  const stroke = useRef<PlanPoint[] | null>(null);
  useEffect(() => { if (!p.drawing) { stroke.current = null; put('draw', EMPTY); } }, [p.drawing]); // eslint-disable-line react-hooks/exhaustive-deps
  const xy = (e: { clientX: number; clientY: number }): PlanPoint => { const b = pen.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const end = () => {
    const s = stroke.current;
    stroke.current = null;
    if (!map || !s) return;
    let len = 0;
    for (let i = 1; i < s.length; i++) len += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
    if (len < 24) { put('draw', EMPTY); return; }
    const q = simplifyTo(s, SEA_TRIP_MAX_POINTS), out = q.map((a) => here(map, a)), a = spotNear(map, q[0], 34), z = spotNear(map, q[q.length - 1], 30);
    if (a) out[0] = a.at;
    if (z && z !== a) out[out.length - 1] = z.at;
    p.onDrawn(out);
  };
  return (
    <>
      <div ref={el} className="tp-gl" role="application" aria-label="Karte der Ausfahrt" />
      {p.drawing && <div ref={pen} className="tp-pen"
        onPointerDown={(e) => { if (stroke.current) { stroke.current = null; put('draw', EMPTY); return; } e.currentTarget.setPointerCapture(e.pointerId); stroke.current = [xy(e)]; }}
        onPointerMove={(e) => { const s = stroke.current; if (!s || !map) return; const q = xy(e), l = s[s.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) > 3) { s.push(q); put('draw', fc([line(s.map((a) => ll(here(map, a))))])); } }}
        onPointerUp={end} onPointerCancel={() => { stroke.current = null; put('draw', EMPTY); }} />}
      <div className="tp-zoom"><button type="button" aria-label="Näher heran" onClick={() => map?.zoomIn()}>+</button><button type="button" aria-label="Weiter weg" onClick={() => map?.zoomOut()}>−</button></div>
    </>
  );
}
