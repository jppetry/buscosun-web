/**
 * Phase TN — the map of the start page: the examples as pins, or a sheet to draw a route on. Lazy (MapLibre), same style as the
 * other route maps. Drawing: one finger or the mouse draws, two fingers or the wheel move the map; every stroke can be undone.
 */
import { useEffect, useRef, useState } from 'react';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { patchLibertyRefLength } from '../map/libertyStyle';
import { haversine } from './routeModel';
import { de } from './tourLiveModel';

export interface TourExample { id: string; mode: string; name: string; km: number; points: Array<[number, number]> }

/** The examples lie around Freiburg — also the view while they are still loading. */
const HOME: [[number, number], [number, number]] = [[7.74, 47.88], [8.03, 48.08]];
/** Points of a stroke are at least this many pixels apart. */
const STEP_PX = 5;

const line = (strokes: Array<Array<[number, number]>>): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: strokes.flat() } });

export default function TourStartMap({ examples, drawing, onPick, onDrawn, onCancel, isMobile }: {
  examples: TourExample[]; drawing: boolean; onPick: (id: string) => void; onDrawn: (points: Array<[number, number]>) => void; onCancel: () => void; isMobile: boolean;
}) {
  const box = useRef<HTMLDivElement | null>(null), map = useRef<MapLibreMap | null>(null), pick = useRef(onPick);
  pick.current = onPick;
  const strokes = useRef<Array<Array<[number, number]>>>([]);
  const [ready, setReady] = useState(false);
  const [pen, setPen] = useState(false);
  const [km, setKm] = useState(0);

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({
      container: box.current, style: 'https://tiles.openfreemap.org/styles/liberty', bounds: HOME,
      fitBoundsOptions: { padding: isMobile ? 30 : { left: 460, right: 60, top: 60, bottom: 60 } }, attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('style.load', () => patchLibertyRefLength(m));
    m.on('load', () => {
      m.addSource('draw', { type: 'geojson', data: line([]) });
      m.addLayer({ id: 'draw-casing', type: 'line', source: 'draw', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } });
      m.addLayer({ id: 'draw-line', type: 'line', source: 'draw', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1F5A45', 'line-width': 5 } });
      setReady(true);
    });
    map.current = m;
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // pins of the examples
  useEffect(() => {
    const m = map.current;
    if (!m || drawing) return;
    const placed: Array<{ x: number; y: number }> = [];
    const pins = examples.map((x) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'tl-pin';
      el.textContent = x.name.replace(/^Freiburg – /, '');
      el.addEventListener('click', (e) => { e.stopPropagation(); pick.current(x.id); });
      // the goal; of a round trip the point half way
      const last = x.points[x.points.length - 1], first = x.points[0], loop = haversine(first[1], first[0], last[1], last[0]) < 300;
      const at = loop ? x.points[x.points.length >> 1] : last, px = m.project(at);
      // two goals close to each other: the second label goes to the other side
      const left = placed.some((q) => Math.abs(q.y - px.y) < 46 && Math.abs(q.x - px.x) < 140);
      placed.push(px);
      if (left) el.classList.add('is-left');
      return new maplibregl.Marker({ element: el, anchor: left ? 'right' : 'left', offset: left ? [2, -20] : [-15, 0] }).setLngLat(at).addTo(m);
    });
    return () => { for (const p of pins) p.remove(); };
  }, [examples, drawing]);

  // the drawing area changes size with the mode
  useEffect(() => { map.current?.resize(); if (!drawing) { setPen(false); strokes.current = []; setKm(0); } }, [drawing]);

  const show = () => {
    (map.current?.getSource('draw') as maplibregl.GeoJSONSource | undefined)?.setData(line(strokes.current));
    const p = strokes.current.flat();
    let d = 0;
    for (let i = 1; i < p.length; i++) d += haversine(p[i - 1][1], p[i - 1][0], p[i][1], p[i][0]);
    setKm(d / 1000);
  };
  useEffect(() => { if (ready) show(); }, [ready, drawing]);

  useEffect(() => {
    const m = map.current;
    if (!m || !drawing || !pen) return;
    const c = m.getCanvasContainer();
    m.dragPan.disable();
    let cur: Array<[number, number]> | null = null, id = -1, last: [number, number] = [0, 0];
    const fingers = new Set<number>();
    const at = (e: PointerEvent): [number, number] => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const geo = (p: [number, number]): [number, number] => { const g = m.unproject(p); return [g.lng, g.lat]; };
    const down = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('.maplibregl-ctrl')) return;
      fingers.add(e.pointerId);
      if (fingers.size > 1) { // a second finger moves the map: the stroke that just began was not meant
        if (cur && cur.length < 6) { strokes.current.pop(); show(); }
        cur = null;
        m.dragPan.enable();
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      id = e.pointerId;
      last = at(e);
      cur = [geo(last)];
      strokes.current.push(cur);
    };
    const move = (e: PointerEvent) => {
      if (!cur || e.pointerId !== id) return;
      const p = at(e);
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < STEP_PX) return;
      last = p;
      cur.push(geo(p));
      show();
    };
    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) m.dragPan.disable();
      if (e.pointerId === id && cur) {
        // a tap right after a stroke adds a straight piece, a lone tap is nothing
        if (cur.length < 2 && strokes.current.length < 2) strokes.current.pop();
        cur = null;
        show();
      }
    };
    c.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      c.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      m.dragPan.enable();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, pen]);

  const locate = () => navigator.geolocation?.getCurrentPosition((g) => map.current?.jumpTo({ center: [g.coords.longitude, g.coords.latitude], zoom: 13 }), () => { /* refused: the map stays where it is */ });

  return (
    <>
      <div className="tl-smap" ref={box} />
      {drawing && (
        <div className="tl-draw">
          <p role="status">{!pen ? 'Schieb die Karte zu deinem Start' : km > 0 ? `${de(km, 1)} km gezeichnet` : isMobile ? 'Fahr deine Strecke mit dem Finger entlang, zwei Finger schieben die Karte' : 'Fahr deine Strecke mit gedrückter Maustaste entlang'}</p>
          <div className="tl-seg" role="group" aria-label="Karte bewegen oder zeichnen">
            <button type="button" aria-pressed={!pen} onClick={() => setPen(false)}>Karte bewegen</button>
            <button type="button" aria-pressed={pen} onClick={() => setPen(true)}>Zeichnen</button>
          </div>
          <div className="tl-row">
            <button type="button" className="tl-b is-light" onClick={onCancel}>Abbrechen</button>
            {km > 0
              ? <button type="button" className="tl-b is-light" onClick={() => { strokes.current.pop(); show(); }}>Zurück</button>
              : <button type="button" className="tl-b is-light" onClick={locate}>Mein Standort</button>}
            <button type="button" className="tl-b" disabled={km < 0.2} onClick={() => onDrawn(strokes.current.flat())}>Fertig</button>
          </div>
        </div>
      )}
    </>
  );
}
