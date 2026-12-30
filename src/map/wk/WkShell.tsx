/**
 * The weather map, new surface (`audit/wetterkarte-neu.md`): eight themes with small live maps, one map at a time, one sentence that
 * says what is on it, a colour scale with a handle, the time bar and a card for the tapped place. It lies over the map of `MapView`
 * and owns no weather data: values are read from the pictures the map already holds (`sources`), missing ones are asked for (`want`).
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { LayerKey } from '../../MapView';
import { alertStartMs, buildWarnFeaturesMulti, type WarnFeatureProperties, type WarnLayerInput, type WarnSummaryTier } from '../../warnings/warnField';
import { countryAt } from './wkGeo';
import {
  WK_BOX,  WK_IDS, WK_MAPS, WK_SCALES, WK_THEMES, colorOf, cssOf, de, lutOf, themeOf, wkInsets, type WkAdd, type WkId, type WkTheme,
} from './wkMaps';
import { fieldOf, heightAt, type Field, type FieldSources } from './wkField';
import { loadWkPlaces, nearestTown, readSaved, samePlace, shortName, writeSaved, type SavedPlace, type WkPlace } from './wkPlaces';
import { say, type Say, type SayInput } from './wkSay';
import { exampleField } from './wkExample';
import { EX_CELL, FLASH, drawCurve, drawMini, drawOverlay, fieldPicture, type MiniInput, type ObsPoint, type OverlayResult } from './wkDraw';
import { pointAt, valueText, type PointNow } from './wkPoint';
import { PlayGlyph, UiGlyph } from './wkIcons';
import WkPlaceCard, { type PlaceWarning } from './WkPlaceCard';
import './wk.css';

export interface WkStation { name: string; lon: number; lat: number; temperature: number | null; windKmh: number | null; rain: number | null; atMs: number | null; source: string }
export interface WkPlaceRef { name: string; lat: number; lon: number; country: 'DE' | 'AT' | 'CH' }
export interface WkLegend { title: string; items: { color: string; label: string }[] }
export interface WkShellProps {
  map: MapLibreMap;
  /** Touch layout: the head floats over the map instead of standing above it. */
  floatHead: boolean;
  /** The start cover is gone. */
  ready: boolean;
  id: WkId | null;
  /** What is on the map when it is none of the shell's maps (old links). */
  other: { name: string; text: string } | null;
  adds: ReadonlySet<WkAdd>;
  onSelect: (id: WkId) => void;
  onAdd: (key: WkAdd, on: boolean) => void;
  minutes: number;
  onMinutes: (m: number) => void;
  playing: boolean;
  onPlaying: (on: boolean) => void;
  nowMs: number;
  /** New identity whenever weather data arrived. */
  rev: unknown;
  sources: () => FieldSources;
  want: (ids: readonly WkId[]) => void;
  errorOf: (layer: LayerKey) => string | null;
  /** Time of the measurement shown by a layer. */
  measuredAt: (layer: LayerKey) => number | null;
  stations: readonly WkStation[] | null;
  lightningCount: number | null;
  cells: SayInput['cells'];
  hail: SayInput['hail'];
  /** Positions for the small pictures of the cell and hail map. */
  dots: Partial<Record<WkId, { lon: number; lat: number; color: string }[]>>;
  hailLegend: WkLegend[];
  cellLegend: WkLegend;
  warn: SayInput['warn'];
  warnInputs: WarnLayerInput[];
  warnTiers: { country: string; tiers: WarnSummaryTier[] }[];
  /** Countries without warnings: not available / still loading. */
  warnLost: readonly string[];
  warnPending: readonly string[];
  /** Ready pictures over the picture box (satellite, lightning) by map. */
  pictures: Partial<Record<WkId, string>>;
  /** Temperature shown for a town of the city list (same number as on the dashboard). */
  cityTemp: (name: string, ms: number) => number | null;
  place: WkPlaceRef | null;
  onPlace: (p: WkPlaceRef) => void;
  onForecast?: () => void;
  /** True when a tap hit something with its own window (cells, hail). */
  blocked: (e: MapMouseEvent) => boolean;
  cut: number | null;
  onCut: (v: number | null) => void;
  example: boolean;
  onExample: (on: boolean) => void;
  info: () => ReactNode;
}

const STEP = 5, MAX = 120;
const NUMBERED = new Set<WkId>(['temp', 'gust', 'w10', 'w850', 'w700', 'w500', 'snowd', 'rain', 'pop', 'wolk']);
/** Maps whose stations measure the same thing. */
const OBS = new Set<WkId>(['stat', 'temp', 'rain', 'w10']);
const CARD_MAPS: WkId[] = ['rain', 'temp', 'w10', 'gust', 'wolk', 'thunder', 'snowd', 'snowf'];
const NOW_TEXT: Partial<Record<WkId, string>> = {
  stat: 'Messwerte gibt es nur für jetzt, sie erneuern sich von selbst.', sat: 'Das Bild zeigt den letzten Stand, alle drei Stunden kommt ein neues.',
  welt: 'Das Bild zeigt den letzten Stand, alle drei Stunden kommt ein neues.', light: 'Vom Satelliten gemessen, ungefähr die letzten fünf Minuten.',
  cells: 'Der Pfeil zeigt, wo eine Zelle in einer Stunde sein kann.', hail: 'Hagel wird gemessen und lässt sich nicht vorhersagen.', poh: 'Aus dem Radar gemessen, nicht vorhergesagt.',
};
/** Minutes ahead that a map shows. */
const timeOf = (id: WkId, min: number) => (WK_MAPS[id].nowOnly ? 0 : min);
const LAND: Record<string, string> = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' };
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const clock = (ms: number) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const upper = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// One small picture per animation frame: a change of the time redraws eight to twenty-three of them.
const queue = new Map<object, () => void>();
let queued = 0;
function later(key: object, draw: () => void): void {
  queue.set(key, draw);
  if (queued) return;
  const run = () => {
    const first = queue.entries().next().value;
    if (first) { queue.delete(first[0]); first[1](); }
    queued = queue.size ? requestAnimationFrame(run) : 0;
  };
  queued = requestAnimationFrame(run);
}
function Mini({ input, rev }: { input: () => MiniInput; rev: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null), get = useRef(input);
  get.current = input;
  useEffect(() => {
    const key = {};
    later(key, () => { if (ref.current) drawMini(ref.current, get.current()); });
    return () => { queue.delete(key); };
  }, [rev]);
  return <canvas ref={ref} aria-hidden="true" />;
}

/** Point in polygon for GeoJSON areas (rings: even-odd). */
function inside(g: GeoJSON.Geometry, lon: number, lat: number): boolean {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some((rings) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    }
    return c;
  });
}
/** Official warnings at a point: in force at `ms`, then announced ones; strongest first. */
function warningsAt(inputs: WarnLayerInput[], ms: number, lon: number, lat: number): PlaceWarning[] {
  const out: PlaceWarning[] = [], seen = new Set<string>();
  const add = (fc: GeoJSON.FeatureCollection, active: boolean) => {
    for (const f of [...fc.features].reverse()) {
      const p = f.properties as WarnFeatureProperties, key = `${p.sourceKey}|${p.event}|${p.onsetMs}|${p.expiresMs}|${p.description}`;
      if (seen.has(key) || !inside(f.geometry, lon, lat)) continue;
      seen.add(key); out.push({ p, active });
    }
  };
  add(buildWarnFeaturesMulti(inputs, ms), true);
  for (const { alerts, source } of inputs) for (const a of alerts) {
    const t = alertStartMs(a);
    if (t != null && t > ms) add(buildWarnFeaturesMulti([{ alerts: [a], source }], t + 1), false);
  }
  return out;
}

function Scale({ id, cut, onCut, mark, legend }: { id: WkId | null; cut: number | null; onCut: (v: number | null) => void; mark: number | null; legend: WkLegend[] | null }) {
  const key = id && !legend ? WK_MAPS[id].scale : undefined, s = key ? WK_SCALES[key] : null;
  const cv = useRef<HTMLCanvasElement | null>(null), bar = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const c = cv.current?.getContext('2d');
    if (!c || !s) return;
    const lut = lutOf(s);
    for (let y = 0; y < 200; y++) {
      const i = Math.floor((199 - y) / 199 * 255) * 4;
      c.fillStyle = '#24221E'; c.fillRect(0, y, 1, 1);
      c.fillStyle = `rgba(${lut[i]},${lut[i + 1]},${lut[i + 2]},${lut[i + 3] / 255})`; c.fillRect(0, y, 1, 1);
    }
  }, [s]);
  if (legend) {
    if (!legend.some((l) => l.items.length)) return null;
    return (
      <aside className="wk-scale" data-wk-panel="scale" aria-label="Farben der Karte">
        {legend.filter((l) => l.items.length).map((l) => (
          <div key={l.title} className="wk-leg"><div className="wk-u">{l.title}</div>
            <div className="wk-key">{l.items.map((x) => <span key={x.label} className="wk-k"><i style={{ background: x.color }} />{x.label}</span>)}</div></div>
        ))}
      </aside>
    );
  }
  if (!s) return null;
  const at = cut == null ? 0 : s.pos(cut);
  const set = (p: number) => {
    const q = clamp(p, 0, 0.96);
    if (q < 0.02) onCut(null); else { const v = s.value(q); onCut(key === 'rain' ? Number(v.toFixed(v < 5 ? 1 : 0)) : Math.round(v)); }
  };
  const drag = (e: React.PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = bar.current!.getBoundingClientRect(); set((r.bottom - e.clientY) / r.height);
  };
  return (
    <aside className="wk-scale" data-wk-panel="scale" aria-label="Farbskala">
      <div className="wk-u">{s.unit}</div>
      <div className="wk-bar" ref={bar}>
        <canvas ref={cv} width={1} height={200} aria-hidden="true" />{!s.fixed && <div className="wk-cut" style={{ height: `${at * 100}%` }} />}
        {s.ticks.map((t) => <span key={t.v} className="wk-t" style={{ top: `${100 - s.pos(t.v) * 100}%` }}>{t.label}{t.word && <small> {t.word}</small>}</span>)}
        {mark != null && <div className="wk-m" style={{ bottom: `${s.pos(mark) * 100}%` }} />}
        {!s.fixed && <div className="wk-h" role="slider" tabIndex={0} aria-label="Nur Werte zeigen ab" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(at * 100)} aria-valuetext={cut == null ? 'alle Werte' : `ab ${s.format(cut)}${s.short}`} style={{ bottom: `${at * 100}%` }}
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={drag}
          onKeyDown={(e) => { const d = { ArrowUp: 0.04, ArrowRight: 0.04, ArrowDown: -0.04, ArrowLeft: -0.04 }[e.key]; if (d) { e.preventDefault(); set(at + d); } }} />}
      </div>
      {!s.fixed && <p className="wk-f">{cut == null ? 'Griff ziehen: nur starke Werte' : <b>nur ab {s.format(cut)}{s.short}</b>}</p>}
    </aside>
  );
}

const Grid = memo(function Grid(g: { id: WkId | null; example: boolean; time: string | null; sayOf: (id: WkId) => Say; mini: (id: WkId) => () => MiniInput; rev: string; onExample: (on: boolean) => void; onPick: (id: WkId) => void; onClose: () => void }) {
  const back = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { back.current?.focus(); }, []);
  return (
    <section className="wk-grid" role="dialog" aria-label="Alle Karten auf einen Blick">
      <div className="wk-grid-hd">
        <div>
          <h2>Alle Karten auf einen Blick</h2>
          <p>So sieht jede Karte {g.time ? `um ${g.time} Uhr` : 'gerade'} aus. Tippe an, was du groß sehen willst.</p>
          <button type="button" className="wk-exb" aria-pressed={g.example} onClick={() => g.onExample(!g.example)}>{g.example ? 'Echtes Wetter zeigen' : 'Beispielwetter einsetzen'}</button>
        </div>
        <button type="button" ref={back} className="wk-back" onClick={g.onClose}>Zurück</button>
      </div>
      <div className="wk-cards">
        {WK_IDS.map((id) => {
          const s = g.sayOf(id), m = WK_MAPS[id];
          return (
            <button key={id} type="button" className={`wk-c${id === g.id ? ' on' : ''}${s.quiet || s.state ? ' quiet' : ''}`} onClick={() => g.onPick(id)}>
              <Mini input={g.mini(id)} rev={g.rev} /><b>{m.title}</b><p>{m.text}</p>
              <small>{s.kind === 'Beispiel' ? 'Beispiel: ' : ''}{s.head}</small>
              <em>Quelle: {m.source}</em>
            </button>
          );
        })}
      </div>
    </section>
  );
});

/** Place layers of the basemap (`weatherBasemap.ts`); some are added later than this component mounts. */
const BASE_NAMES = ['place_other', 'place_suburb', 'place_village', 'place_town', 'place_city', 'place_city_large', 'place_state',
  'place_country_other', 'place_country_minor', 'place_country_major', 'wx-orient-place'];

export default function WkShell(p: WkShellProps) {
  const { map, id, ready, minutes, playing, place, example, cut, want } = p;
  const root = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null), curve = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const phone = size.w > 0 && size.w <= 640;
  const [places, setPlaces] = useState<readonly WkPlace[]>([]);
  const [saved, setSaved] = useState<SavedPlace[]>(readSaved);
  const [grid, setGrid] = useState(false), [info, setInfo] = useState(false), [hint, setHint] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string; v: number | null } | null>(null);
  const [moved, setMoved] = useState(false);
  const [note, setNote] = useState<{ lat: number; lon: number; text: string } | null>(null);
  const [last, setLast] = useState<Partial<Record<WkTheme, WkId>>>({});
  const cur = id ? WK_MAPS[id] : null, world = id === 'welt';
  const at = id ? timeOf(id, minutes) : minutes;

  // ---- time -------------------------------------------------------------------------------------------------------
  const t0 = Math.floor(p.nowMs / 60_000) * 60_000;
  const hhmm = useCallback((m: number) => clock(t0 + m * 60_000), [t0]);
  const hourOf = (min: number) => { const h = new Date(t0 + min * 60_000).getHours(); return `${h} bis ${h + 1} Uhr`; };
  /** Tiles, sentences of the tiles and small pictures follow the slider with a short delay and rest while it plays. */
  const [slow, setSlow] = useState(minutes);
  useEffect(() => {
    if (playing) return;
    const t = window.setTimeout(() => setSlow(minutes), 180);
    return () => window.clearTimeout(t);
  }, [minutes, playing]);

  // ---- data -------------------------------------------------------------------------------------------------------
  const five = Math.floor(p.nowMs / 300_000);
  const srcRef = useRef(p.sources); srcRef.current = p.sources;
  const book = useMemo(() => {
    const fields = new Map<string, Field | null>(), says = new Map<string, Say>();
    const now = Date.now(), s = srcRef.current();
    return {
      s, now, says, height: s.temp ? (lon: number, lat: number) => heightAt(s, lon, lat) : null,
      field: (m: WkId, min: number): Field | null => {
        const k = `${m}|${min}`;
        if (!fields.has(k)) fields.set(k, fieldOf(s, m, now + min * 60_000, now));
        return fields.get(k)!;
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.rev, five]);
  const exOf = useCallback((m: WkId, min: number) => exampleField(m, min, book.height), [book]);
  const shownField = (m: WkId, min: number): Field | null => (example && WK_MAPS[m].example ? exOf(m, min) : book.field(m, min));
  const facts = useMemo(() => ({}), [places, p.stations, p.lightningCount, p.cells, p.hail, p.warn, book, t0]);
  const says = useMemo(() => new Map<string, Say>(), [facts]);
  const sayOf = useCallback((m: WkId, min = slow): Say => {
    const t = timeOf(m, min), ex = example && !!WK_MAPS[m].example, k = `${m}|${t}|${ex}`;
    let r = says.get(k);
    if (!r) {
      says.set(k, r = say({
        id: m, minutes: t, field: ex ? exOf(m, t) : book.field(m, t), places, height: book.height, until: hhmm(MAX), hour: hourOf(t), since: m === 'snowf' && !ex && book.s.snowf?.runAt ? clock(book.s.snowf.runAt.getTime()) : undefined, example: ex, error: p.errorOf(WK_MAPS[m].layer),
        stations: p.stations, lightning: { count: p.lightningCount }, cells: p.cells, hail: p.hail, warn: p.warn,
      }));
    }
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [says, example, slow, book, exOf, hhmm]);

  useEffect(() => { void loadWkPlaces().then(setPlaces).catch(() => undefined); }, []);
  const mapOf = useCallback((t: WkTheme): WkId => (id && WK_MAPS[id].theme === t ? id : last[t] ?? WK_THEMES.find((x) => x.key === t)!.maps[0]), [id, last]);
  useEffect(() => { if (id) setLast((o) => (o[WK_MAPS[id].theme] === id ? o : { ...o, [WK_MAPS[id].theme]: id })); }, [id]);
  // What the tiles show comes after the open map, all maps only for the overview, the place values with the place.
  useEffect(() => {
    if (!ready) return;
    const save = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (id) want([id]);
    if (save) return;
    const t = window.setTimeout(() => want(WK_THEMES.map((x) => mapOf(x.key))), 1200);
    return () => window.clearTimeout(t);
  }, [ready, id, mapOf, want]);
  useEffect(() => { if (ready && place) want(CARD_MAPS); }, [ready, place, want]);
  useEffect(() => { if (grid) want(WK_IDS); }, [grid, want]);

  // ---- ready pictures -----------------------------------------------------------------------------------------------
  const [images, setImages] = useState<Partial<Record<WkId, HTMLImageElement>>>({});
  const picturesKey = JSON.stringify(p.pictures);
  useEffect(() => {
    if (!ready) return;
    let off = false;
    for (const [k, url] of Object.entries(p.pictures) as [WkId, string][]) {
      if ((k === 'welt' && !grid && id !== 'welt') || (k === 'light' && !grid && id !== 'light')) continue;
      if (images[k]?.dataset.u === url) continue;
      const i = new Image(); i.dataset.u = url;
      i.onload = () => { if (!off) setImages((o) => ({ ...o, [k]: i })); };
      i.src = url;
    }
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, picturesKey, grid, id]);
  const warnShapes = useMemo(() => buildWarnFeaturesMulti(p.warnInputs, t0 + slow * 60_000), [p.warnInputs, t0, slow]);
  const mini = (m: WkId) => (): MiniInput => {
    const ex = example && !!WK_MAPS[m].example, t = timeOf(m, slow);
    const stat = m === 'stat' && p.stations ? p.stations.filter((s) => s.temperature != null).map((s) => ({ lon: s.lon, lat: s.lat, color: cssOf(colorOf(WK_SCALES.temp, s.temperature!), 1) })) : null;
    return { id: m, field: ex ? exOf(m, t) : book.field(m, t), example: ex, image: ex ? null : images[m] ?? null, polygons: m === 'warn' ? warnShapes : null, dots: ex ? null : stat ?? p.dots[m] ?? null, accent: themeOf(m).accent };
  };
  const miniTick = useRef(0), miniKeys = useMemo(() => String(++miniTick.current), [facts, slow, example, images, warnShapes, p.dots, size.w]);

  // ---- place ------------------------------------------------------------------------------------------------------
  const [open, setOpen] = useState(false);
  const placeKey = place ? `${place.lat.toFixed(4)},${place.lon.toFixed(4)}` : '';
  const seenPlace = useRef<string | null>(null);
  useEffect(() => {
    if (!size.w) return;
    if (seenPlace.current === null) { seenPlace.current = placeKey; if (placeKey && !phone) setOpen(true); return; }
    if (seenPlace.current !== placeKey) { seenPlace.current = placeKey; setOpen(!!placeKey); }
  }, [placeKey, size.w, phone]);
  const near = useMemo(() => (place && places.length ? nearestTown(places, place.lon, place.lat) : null), [place, places]);
  const placeName = place ? (near && near.km > 4 && near.place.name === place.name ? `Bei ${place.name}` : place.name) : '';
  const placeHeight = place ? book.height?.(place.lon, place.lat) ?? null : null;
  const point = useMemo(() => {
    const m = new Map<number, PointNow>();
    return (t: number): PointNow => {
      let q = m.get(t);
      if (!q) m.set(t, q = pointAt(book.s, book.field, t, book.now, place!));
      return q;
    };
  }, [book, place]);
  const warnings = useMemo(() => (place && open ? warningsAt(p.warnInputs, t0 + slow * 60_000, place.lon, place.lat) : []), [place, open, p.warnInputs, t0, slow]);
  const isSaved = !!place && saved.some((s) => samePlace(s, place));
  const say2 = (t: string) => setToast(t);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), 3200); return () => window.clearTimeout(t); }, [toast]);
  const toggleSaved = () => {
    if (!place) return;
    const next = isSaved ? saved.filter((s) => !samePlace(s, place)) : [{ name: place.name, lat: place.lat, lon: place.lon, country: place.country }, ...saved];
    setSaved(next); writeSaved(next); say2(isSaved ? `${place.name} ist nicht mehr gemerkt.` : `${place.name} ist gemerkt und bleibt auf der Karte.`);
  };

  // ---- choosing ---------------------------------------------------------------------------------------------------
  const choose = useCallback((m: WkId) => {
    setHint(false); setInfo(false); setTip(null); p.onPlaying(false); p.onCut(null);
    if (!WK_MAPS[m].example) p.onExample(false);
    p.onSelect(m);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.onSelect, p.onPlaying, p.onCut, p.onExample]);

  // ---- camera -----------------------------------------------------------------------------------------------------
  const { floatHead } = p;
  const home = useCallback(() => {
    const box = map.getContainer(), pad = wkInsets(box.clientWidth, box.clientHeight, floatHead);
    return map.cameraForBounds(world ? [[-28, 22], [48, 66]] : WK_BOX, { padding: pad });
  }, [map, world, floatHead]);
  const fit = useCallback((ms = 600) => { const c = home(); if (c) map.easeTo({ ...c, padding: { top: 0, right: 0, bottom: 0, left: 0 }, duration: calm() ? 0 : ms }); }, [home, map]);
  const wasWorld = useRef(world);
  useEffect(() => { if (wasWorld.current !== world) { wasWorld.current = world; fit(); } }, [world, fit]);
  useEffect(() => {
    const check = () => {
      const c = home(); if (!c?.center) return;
      const a = map.project(c.center), b = map.project(map.getCenter());
      setMoved(Math.abs((c.zoom ?? 0) - map.getZoom()) > 0.05 || Math.hypot(a.x - b.x, a.y - b.y) > 14);
    };
    check(); map.on('moveend', check);
    return () => { map.off('moveend', check); };
  }, [map, home, size.w, size.h]);
  /** Bring the tapped place out from under the card. */
  const reveal = useCallback((lon: number, lat: number) => {
    const box = map.getContainer(), w = box.clientWidth, h = box.clientHeight, q = map.project([lon, lat]);
    let dx = 0, dy = 0;
    if (w <= 640) {
      if (q.x < 60 || q.x > w - 60) dx = q.x - w / 2;
      if (q.y > h * 0.32 || q.y < 130) dy = q.y - h * 0.25;
    } else {
      const i = wkInsets(w, h, floatHead), a = w <= 960 ? 196 : 252, b = w - (w <= 960 ? 380 : 512);
      if (q.x > b - 70 || q.x < a + 50) dx = q.x - Math.max((a + b) / 2, a + 60);
      if (q.y < i.top + 70 || q.y > h - i.bottom - 20) dy = q.y - h * 0.45;
    }
    if (dx || dy) map.panBy([dx, dy], { duration: calm() ? 0 : 420 });
  }, [map, floatHead]);

  // ---- overlay ----------------------------------------------------------------------------------------------------
  useLayoutEffect(() => {
    const el = root.current; if (!el) return;
    const read = () => setSize((o) => (o.w === el.clientWidth && o.h === el.clientHeight ? o : { w: el.clientWidth, h: el.clientHeight }));
    read(); const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const obsOn = !!id && OBS.has(id) && (id === 'stat' || p.adds.has('stations')) && !world;
  const obs = useMemo((): ObsPoint[] | null => {
    if (!obsOn || !p.stations) return null;
    const pick = (s: WkStation): [number | null, keyof typeof WK_SCALES] => (id === 'rain' ? [s.rain, 'rain'] : id === 'w10' ? [s.windKmh, 'wind'] : [s.temperature, 'temp']);
    return p.stations.flatMap((s, index) => {
      const [v, k] = pick(s);
      if (v == null || (cut != null && v < cut)) return [];
      const c = colorOf(WK_SCALES[k], v), solid = c[3] > 0.45;
      return [{ name: s.name, lon: s.lon, lat: s.lat, text: k === 'temp' ? `${WK_SCALES.temp.format(v)}°` : WK_SCALES[k].format(v), color: solid ? cssOf(c, 1) : null, dark: solid && c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 125, index }];
    });
  }, [obsOn, p.stations, id, cut]);
  const exPicture = useMemo(() => {
    const own = id === 'grenze' || id === 'pop';   // drawn by the shell (the snow line itself is a map layer)
    if (!id || (!own && (!example || !cur?.example))) return null;
    const f = own ? book.field(id, at) : exOf(id, at);
    return { id, picture: f ? fieldPicture(f, WK_SCALES[cur!.exScale ?? cur!.scale!], 460, cut) : null };
  }, [id, example, cur, exOf, book, at, cut]);
  const liveField = id ? shownField(id, at) : null;
  const scaleKey = id ? (example && cur!.exScale ? cur!.exScale : cur!.scale) : undefined;
  const values = useMemo(() => {
    const seen = new Map<WkPlace, string>();
    if (!id || !NUMBERED.has(id) || !liveField || obsOn) return null;
    return (q: WkPlace): string => {
      let s = seen.get(q);
      if (s === undefined) {
        const v = (id === 'temp' ? p.cityTemp(q.name, book.now + at * 60_000) : null) ?? liveField(q.lon, q.lat, q.cc);
        s = v == null || (cut != null && v < cut) || (id === 'rain' && v < 0.1) || (id === 'snowd' && v < 1) || (id === 'pop' && v < 10) ? '' : id === 'temp' ? `${WK_SCALES.temp.format(v)}°` : id === 'rain' || id === 'snowd' || id === 'pop' || id === 'wolk' ? valueText(id, cur!.scale!, v) : WK_SCALES[cur!.scale!].format(v);
        seen.set(q, s);
      }
      return s;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, liveField, obsOn, cut, at, book, p.cityTemp]);
  const placeValue = place && id && scaleKey ? shownField(id, at)?.(place.lon, place.lat, place.country) ?? null : null;
  const pinText = placeValue != null && scaleKey ? (scaleKey === 'grenze' ? WK_SCALES.grenze.format(placeValue) : scaleKey === 'temp' ? `${WK_SCALES.temp.format(placeValue)}°` : id === 'rain' && placeValue < 0.1 ? 'trocken' : WK_SCALES[scaleKey].format(placeValue) + WK_SCALES[scaleKey].short) : '';
  const hits = useRef<OverlayResult>({ places: [], obs: [] });
  const paint = useRef<() => void>(() => undefined);
  paint.current = () => {
    const cv = canvas.current, el = root.current, ctx = cv?.getContext('2d');
    if (!cv || !el || !ctx || !size.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(size.w * dpr), H = Math.round(size.h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const base = el.getBoundingClientRect(), taken: [number, number, number, number][] = [];
    el.querySelectorAll('[data-wk-panel]').forEach((n) => { const r = n.getBoundingClientRect(); if (r.width) taken.push([r.left - base.left - 4, r.right - base.left + 4, r.top - base.top - 4, r.bottom - base.top + 4]); });
    if (floatHead) taken.push([0, size.w, 0, 62]);
    hits.current = drawOverlay({
      map, ctx, w: size.w, h: size.h, dpr, phone, id, value: values, places, saved, obs, obsOnly: id === 'stat',
      pin: place ? { lon: place.lon, lat: place.lat, text: pinText } : null, example: exPicture, taken, bare: world,
    });
  };
  const dirty = useRef(false);
  useEffect(() => {
    const move = () => { dirty.current = true; }, render = () => { if (dirty.current) { dirty.current = false; paint.current(); } };
    map.on('move', move); map.on('render', render); map.on('resize', move);
    return () => { map.off('move', move); map.off('render', render); map.off('resize', move); };
  }, [map]);
  useEffect(() => { const r = requestAnimationFrame(() => paint.current()); return () => cancelAnimationFrame(r); });
  useEffect(() => { let off = false; void document.fonts?.ready.then(() => { if (!off) paint.current(); }); return () => { off = true; }; }, []);

  // Names of the basemap would double ours; the world picture needs the land mask off.
  useEffect(() => {
    const undo: (() => void)[] = [], todo = new Set(BASE_NAMES);
    const hide = () => {
      for (const id of todo) {
        if (!map.getLayer(id)) continue;
        todo.delete(id);
        // villages and districts are not in our own list: they come back when there is room for them
        const show = /village|suburb|other$|orient/.test(id) && id !== 'place_country_other' ? ['step', ['zoom'], 0, 9.5, 1] : 0;
        for (const prop of id === 'wx-orient-place' ? ['circle-opacity', 'circle-stroke-opacity'] : ['text-opacity', 'icon-opacity']) {
          const old = map.getPaintProperty(id, prop);
          if (prop === 'icon-opacity' && old === 0) continue;
          map.setPaintProperty(id, prop, show);
          undo.push(() => { if (map.getLayer(id)) map.setPaintProperty(id, prop, old as number); });
        }
      }
      if (!todo.size) map.off('styledata', hide);
    };
    map.on('styledata', hide); hide();
    undo.push(() => map.off('styledata', hide));
    return () => { try { undo.forEach((f) => f()); } catch { /* map already gone */ } };
  }, [map]);
  // Close up the basemap names the villages and districts: without the ones of our own list, or they would stand there twice.
  // Only on the way in: a new filter makes the map lay out all its tiles again, and the overview does not show these names.
  useEffect(() => {
    if (!places.length) return;
    const own: string[] = [...new Set(places.flatMap((q) => [q.name, shortName(q.name)]))], undo: (() => void)[] = [];
    const filter = () => {
      if (map.getZoom() < 9.2) return;
      map.off('zoom', filter);
      for (const id of ['place_village', 'place_suburb', 'place_other']) {
        if (!map.getLayer(id)) continue;
        const old = map.getFilter(id) as FilterSpecification | undefined;
        const mine: ExpressionSpecification = ['match', ['coalesce', ['get', 'name'], ''], own, false, true];   // `match` looks up, `in` would walk the list per place
        try { map.setFilter(id, old ? ['all', old as ExpressionSpecification, mine] : mine); } catch { continue; }
        undo.push(() => { if (map.getLayer(id)) map.setFilter(id, old); });
      }
    };
    map.on('zoom', filter); filter();
    return () => { map.off('zoom', filter); try { undo.forEach((f) => f()); } catch { /* map already gone */ } };
  }, [map, places]);
  useEffect(() => {
    if (!world || !map.getLayer('country-mask-fill')) return;
    map.setLayoutProperty('country-mask-fill', 'visibility', 'none');
    return () => { try { map.setLayoutProperty('country-mask-fill', 'visibility', 'visible'); } catch { /* map already gone */ } };
  }, [map, world]);

  // ---- tap and hover ------------------------------------------------------------------------------------------------
  const tap = useRef<(e: MapMouseEvent) => void>(() => undefined);
  tap.current = (e) => {
    if (world || p.blocked(e)) return;
    const { x, y } = e.point;
    if (place) { const q = map.project([place.lon, place.lat]); if (Math.hypot(q.x - x, q.y - y) < 20) { setOpen(true); reveal(place.lon, place.lat); return; } }
    const o = hits.current.obs.find((s) => Math.hypot(s.x - x, s.y - y) < 22), st = o && p.stations?.[o.index];
    const n = hits.current.places.map((s) => [Math.hypot((s.x - x) * 0.8, s.y - y), s.place] as const).sort((a, b) => a[0] - b[0])[0];
    const hit = st ? { name: st.name, lon: st.lon, lat: st.lat } : n && n[0] < 30 ? { name: n[1].name, lon: n[1].lon, lat: n[1].lat } : null;
    const lon = hit?.lon ?? e.lngLat.lng, lat = hit?.lat ?? e.lngLat.lat, town = nearestTown(places, lon, lat);
    const country = countryAt(lon, lat) ?? (hit && town && town.km < 4 ? town.place.cc : null);
    if (!country) { say2('Tippe auf einen Ort in Deutschland, Österreich oder der Schweiz.'); return; }
    setHint(false); setTip(null); setInfo(false);
    setNote(st ? { lat, lon, text: [st.temperature != null && `gemessen ${de(st.temperature, 1)}°`, st.windKmh != null && `Wind ${de(st.windKmh)} km/h`, st.atMs != null && `um ${clock(st.atMs)}`, st.source && `(${st.source})`].filter(Boolean).join(' ') } : null);
    setOpen(true);
    p.onPlace({ name: hit?.name ?? town?.place.name ?? 'Gewählter Punkt', lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)), country });
    reveal(lon, lat);
  };
  const hover = useRef<(e: MapMouseEvent) => void>(() => undefined);
  hover.current = (e) => {
    if (!id || playing || world) { setTip(null); return; }
    const { lng, lat } = e.lngLat, inDach = countryAt(lng, lat);
    if (!inDach || (place && open && Math.hypot(map.project([place.lon, place.lat]).x - e.point.x, map.project([place.lon, place.lat]).y - e.point.y) < 80)) { setTip(null); return; }
    let text = '', v: number | null = null;
    if (id === 'warn') {
      const f = [...warnShapes.features].reverse().find((q) => inside(q.geometry, lng, lat));
      text = f ? String((f.properties as WarnFeatureProperties).event || (f.properties as WarnFeatureProperties).headline) : '';
    } else if (scaleKey) {
      v = liveField?.(lng, lat, inDach) ?? null;
      text = v == null ? (liveField ? 'keine Daten' : '') : id === 'rain' && v < 0.1 ? 'trocken' : WK_SCALES[scaleKey].format(v) + (scaleKey === 'grenze' ? '' : WK_SCALES[scaleKey].short);
    }
    setTip(text ? { x: e.point.x, y: e.point.y, text, v } : null);
  };
  useEffect(() => {
    const click = (e: MapMouseEvent) => tap.current(e);
    map.on('click', click);
    if (!matchMedia('(hover: hover)').matches) return () => { map.off('click', click); };
    let raf = 0;
    const move = (e: MapMouseEvent) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => hover.current(e)); }, out = () => { cancelAnimationFrame(raf); setTip(null); };
    map.on('mousemove', move); map.on('mouseout', out); map.on('dragstart', out);
    return () => { cancelAnimationFrame(raf); map.off('click', click); map.off('mousemove', move); map.off('mouseout', out); map.off('dragstart', out); };
  }, [map]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || (e.target instanceof HTMLInputElement && e.target.type !== 'range')) return;
      if (grid) setGrid(false); else if (info) setInfo(false); else if (open) setOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [grid, info, open]);

  // ---- time bar -----------------------------------------------------------------------------------------------------
  const { onMinutes, onPlaying } = p, minRef = useRef(minutes); minRef.current = minutes;
  const setTime = (m: number) => { onPlaying(false); onMinutes(m); };
  const play = () => { if (playing) { onPlaying(false); return; } if (minutes >= MAX) onMinutes(0); onPlaying(true); };
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => { const n = Math.round(minRef.current / STEP) * STEP + STEP; if (n > MAX) onPlaying(false); else onMinutes(n); }, 260);
    return () => window.clearInterval(t);
  }, [playing, onMinutes, onPlaying]);
  useEffect(() => {
    const cv = curve.current; if (!cv || !size.w) return;
    const f = place && id && scaleKey && !cur?.nowOnly;
    drawCurve(cv, id ?? 'rain', f ? Array.from({ length: MAX / STEP + 1 }, (_, i) => shownField(id, i * STEP)?.(place.lon, place.lat, place.country) ?? null) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, id, book, example, size.w]);

  // ---- what stands on the plate ---------------------------------------------------------------------------------------
  const text: Say = id ? sayOf(id, at) : { head: p.other?.name ?? 'Wähle eine Karte', more: p.other?.text ?? (phone ? 'Tippe unten auf ein Thema.' : 'Tippe links auf ein Thema.'), short: '', kind: '' };
  const measured = text.kind === 'gemessen' && cur ? p.measuredAt(cur.layer) : null;
  const stamp = text.kind === 'gemessen' ? (measured != null ? clock(measured) : '') : text.kind === 'Vorhersage' || text.kind === 'amtlich' ? hhmm(at) : '';
  const theme = id ? themeOf(id) : null;
  const legend: WkLegend[] | null = !id || !cur ? []
    : id === 'warn' ? p.warnTiers.map((w) => ({ title: w.country, items: w.tiers.map((t) => ({ color: t.color, label: t.label })) }))
      : id === 'grenze' ? [{ title: 'Wenn etwas fällt', items: [{ color: '#A9CDF2', label: 'als Schnee' }, { color: '#24221E', label: 'als Regen' }, { color: '#FFFFFF', label: 'Grenze' }] }]
      : id === 'light' ? [{ title: 'Blitze, letzte 5 Minuten', items: example ? [{ color: FLASH, label: 'ein Blitz' }] : [{ color: '#FEF9BD', label: 'wenige' }, { color: '#FEC862', label: 'viele' }] }]
        : id === 'cells' ? [example ? { title: 'Gewitter', items: [...EX_CELL].reverse().map((q) => ({ color: q[1], label: q[2] })).concat({ color: '#64492A', label: 'mögliche Bahn' }) } : p.cellLegend]
          : cur.exScale ? (example ? [{ title: id === 'hail' ? 'Korngröße' : 'Hagel-Chance', items: WK_SCALES[cur.exScale].ticks.map((t) => ({ color: cssOf(colorOf(WK_SCALES[cur.exScale!], t.v), 1), label: `${t.label}${WK_SCALES[cur.exScale!].short}` })).reverse() }] : p.hailLegend)
            : cur.scale ? null : [];
  const pills = theme && theme.maps.length > 1 ? (
    <div className="wk-pills" role="group" aria-label={`Karten zu ${theme.name}`}>
      {theme.maps.map((m) => <button key={m} type="button" className={m === id ? 'on' : ''} aria-pressed={m === id} onClick={() => choose(m)}>{WK_MAPS[m].name}</button>)}
    </div>
  ) : null;
  const strip = useRef<HTMLDivElement | null>(null), pillRow = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!phone) return;
    for (const [box, sel] of [[strip.current, '.wk-tile.on'], [pillRow.current, '.on']] as const) {
      const on = box?.querySelector<HTMLElement>(sel);
      if (box && on) box.scrollTo({ left: on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2, behavior: calm() ? 'auto' : 'smooth' });
    }
  }, [phone, id, size.w]);
  const chips: { key: WkAdd; name: string; own: boolean; no: boolean }[] = [
    { key: 'wind', name: 'Windlinien', own: cur?.layer === 'wind', no: world || !id },
    { key: 'stations', name: 'Messwerte', own: id === 'stat', no: !id || !OBS.has(id) },
    { key: 'warnings', name: 'Warnungen', own: id === 'warn', no: world || !id },
  ];
  const pct = at / MAX * 100, card = open && place && !world;
  const bubble = at ? `${hhmm(at)}, in ${at < 60 ? `${at} min` : `${Math.floor(at / 60)} h${at % 60 ? ` ${at % 60}` : ''}`}` : `jetzt, ${hhmm(0)}`;
  /** Only what must not go unseen: a source that is missing. */
  const lost = id === 'warn' && p.warnLost.length ? `Warnungen fehlen: ${p.warnLost.map((c) => LAND[c] ?? c).join(', ')}` : text.state === 'fehlt' ? text.head : null;
  const gap = place && p.warnLost.includes(place.country) ? 'fehlt' as const : place && p.warnPending.includes(place.country) ? 'laden' as const : null;

  return (
    <div ref={root} className={`wk${card ? ' has-card' : ''}${cur?.nowOnly ? ' now-only' : ''}${floatHead ? ' is-float' : ''}`}>
      <canvas ref={canvas} className="wk-ov" aria-hidden="true" />

      <h1 className="wk-sr" aria-live={playing ? 'off' : 'polite'}>{text.head}</h1>
      {info && (
        <section className="wk-info" data-wk-panel="info" aria-label="Über diese Karte">
          <button type="button" className="wk-round" aria-label="Schließen" onClick={() => setInfo(false)}><UiGlyph icon="close" /></button>
          {cur && <><h2>{cur.title}</h2><p className="wk-info-lead">{cur.text}</p></>}
          {id && <p className="wk-info-now"><b>{text.head}</b>{text.kind && <em>{text.kind}{stamp && ` ${stamp}`}</em>}{text.more && <span>{upper(text.more)}</span>}</p>}
          {cur && <><p>{cur.about}</p><p className="wk-info-src"><b>Quelle</b> {cur.source}</p></>}
          {p.info()}
        </section>
      )}

      <Scale id={id} cut={cut} onCut={p.onCut} mark={tip ? tip.v : placeValue} legend={legend} />
      <div className={`wk-zoom${moved ? ' z' : ''}`} data-wk-panel="zoom">
        <button type="button" className="wk-zi" aria-label="Näher heran" onClick={() => map.zoomIn()}>+</button>
        <button type="button" className="wk-zi" aria-label="Weiter weg" onClick={() => map.zoomOut()}>−</button>
        <button type="button" aria-label="Ganze Karte zeigen" onClick={() => fit()}><UiGlyph icon="fit" /></button>
      </div>
      {tip && <div className="wk-tip" style={{ left: tip.x + 16, top: tip.y + 14 }}>{tip.text}</div>}
      {lost ? <div className="wk-hint" data-wk-panel="hint" role="status">{lost}</div>
        : cur?.example && (text.quiet || example) ? (
          <div className="wk-hint wk-ex" data-wk-panel="hint">{example ? 'Erfundenes Wetter' : text.head}
            <button type="button" aria-pressed={example} onClick={() => p.onExample(!example)}>{example ? 'Echtes Wetter' : 'Beispiel ansehen'}</button></div>
        ) : hint && ready && !place && !world && <div className="wk-hint" data-wk-panel="hint"><UiGlyph icon="tap" />Tippe auf einen Ort</div>}

      <nav className="wk-pick" data-wk-panel="pick" aria-label="Was möchtest du sehen?">
        <div className="wk-tiles" ref={strip}>
          {WK_THEMES.map((t) => {
            const m = mapOf(t.key), on = theme?.key === t.key;
            return (
              <div key={t.key} className="wk-w">
                <button type="button" className={`wk-tile${on ? ' on' : ''}`} style={{ '--a': t.accent } as CSSProperties} aria-pressed={on} onClick={() => { if (!on) choose(m); }}>
                  <Mini input={mini(m)} rev={`${miniKeys}|${m}`} /><span><b>{t.name}</b><small>{sayOf(m).short || '…'}</small></span>
                </button>
                {on && !phone && pills}
              </div>
            );
          })}
        </div>
        <button type="button" className="wk-all" onClick={() => { setInfo(false); onPlaying(false); setGrid(true); }}><UiGlyph icon="all" /><span>Alle Karten</span></button>
      </nav>
      {phone && pills && <div className="wk-pillrow" ref={pillRow} data-wk-panel="pills">{pills}</div>}

      <section className="wk-dock" data-wk-panel="dock" aria-label="Zeit">
        {cur?.nowOnly || !id ? <p className="wk-now">{id ? NOW_TEXT[id] : `${text.head}. ${text.more}`}</p> : (
          <>
            <button type="button" className="wk-play" aria-label={playing ? 'Anhalten' : 'Abspielen'} onClick={play}><PlayGlyph on={playing} /></button>
            <div className="wk-track">
              <canvas ref={curve} className="wk-spark" aria-hidden="true" />
              <div className="wk-ticks" aria-hidden="true">{Array.from({ length: phone ? 5 : 9 }, (_, i) => i * (phone ? 30 : 15)).map((t) => <span key={t} style={{ left: `${t / MAX * 100}%` }}>{hhmm(t)}</span>)}</div>
              <i className="wk-fill" style={{ width: `${pct}%` }} /><b className={`wk-bub${pct < 10 ? ' l' : pct > 87 ? ' r' : ''}`} style={{ left: `${pct}%` }} data-t={bubble} />
              <input type="range" min={0} max={MAX} step={STEP} value={Math.round(at / STEP) * STEP} aria-label="Uhrzeit" aria-valuetext={`${hhmm(at)} Uhr`} onChange={(e) => setTime(Number(e.target.value))} />
            </div>
          </>
        )}
        <div className="wk-plus"><span>Dazu zeigen</span>
          <div className="wk-chips">{chips.map((c) => <button key={c.key} type="button" className={c.own || (p.adds.has(c.key) && !c.no) ? 'on' : ''} disabled={c.own || c.no} aria-pressed={c.own || (p.adds.has(c.key) && !c.no)} onClick={() => p.onAdd(c.key, !p.adds.has(c.key))}>{c.name}</button>)}
            <button type="button" className="wk-i" aria-label="Was zeigt diese Karte?" aria-expanded={info} onClick={() => setInfo((o) => !o)}>i</button></div>
        </div>
      </section>

      {card && (
        <WkPlaceCard
          name={placeName} saved={isSaved} minutes={minutes} maxMinutes={MAX} point={point} hhmm={hhmm} current={id} warnings={warnings} warnGap={gap}
          sub={note && samePlace(note, place) ? note.text : placeHeight != null ? `${de(Math.round(Math.max(0, placeHeight) / 10) * 10)} m hoch` : near && near.km > 4 ? `${de(near.km)} km von ${shortName(near.place.name)}` : ''}
          exampleOn={example} onMinutes={setTime} onMap={choose} onSave={toggleSaved} onClose={() => setOpen(false)} onForecast={p.onForecast}
        />
      )}
      {grid && <Grid id={id} example={example} time={slow ? hhmm(slow) : null} sayOf={sayOf} mini={mini} rev={miniKeys} onExample={p.onExample} onPick={(m) => { const ex = example && !!WK_MAPS[m].example; setGrid(false); choose(m); if (ex) p.onExample(true); }} onClose={() => setGrid(false)} />}
      {toast && <div className="wk-toast" role="status">{toast}</div>}
    </div>
  );
}
