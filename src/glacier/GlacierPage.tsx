/**
 * GL-1 — Glacier page, Command-Deck (D-27), design `reference/gletscher-desktop-lage.dc.html` (+ mobile). Rail 62 · topbar 60 ·
 * dock 250 · map + chart · readout 400; mobile: header, map, metric chips, one scrolling column.
 *
 * Stage 1 shows everything that needs no model: inventories with their reference year, length and mass series of the measuring
 * networks, official numbers verbatim with date and source. Melt and snow-cover metrics are visible but LOCKED (no placeholder
 * numbers). Data: `buscosun-data` `glacier/v1` via `glacierClient.ts` (raw-first pointer, CDN + raw hedge, contract checks).
 * `glacierDeck.css` is imported only here (lazy chunk).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { FeatureRail, type RailFeature } from '../nav/featureRail';
import ShareButton from '../share/ShareButton';
import { useAppNav } from '../router/useAppNav';
import AppLoader from '../router/AppLoader';
import { usePageCover } from '../router/usePageCover';
import { useMediaQuery } from '../mobile/useIsMobile';
import {
  glacierBasesFrom, loadCatalog, loadFeed, loadIndex, loadMelt, loadOfficial, loadOutline, loadPoints, loadSatLatest, loadSources, loadStatus, loadSummary, takeGlacierStart,
  type GlacierIndex, type GlacierPointsDoc, type GlacierSatIndex, type GlacierSatLatest, type GlacierSourceRow, type GlacierSummary, type LoadedCatalog,
} from './glacierClient';
import { GLACIER_REGIONS, type GlacierOfficialItem } from './glacierContract';
import {
  GLACIER_RAMPS, defsFor, fmt0, fmtRefYear, inLand, matchesQuery, metricValue, rankGlaciers, seasonStatus,
} from './glacierView';
import {
  glacierIdOfSegment, glacierSegmentOf, GLACIER_LANDS, type GlacierLand, type GlacierMetric, type GlacierUrlState,
} from './glacierState';
import { GlacierSourcesTile } from './GlacierSourcesTile';
import GlacierMap, { type GlacierMapFeature, type RegionBoxes } from './GlacierMap';
import GlacierMapCard from './GlacierMapCard';
import MapGestureHint, { type HintSpot } from '../map/MapGestureHint';
import GlacierDock from './GlacierDock';
import GlacierMetricToggles from './GlacierMetricToggles';
import GlacierList from './GlacierList';
import { IcoBarMap, IcoBarLayers, IcoBarSettings } from '../fire/fireIcons';
import GlacierFilters, { NO_FILTER, passesFilter, type GlacierFilter } from './GlacierFilters';
/** Phase GD: the new dossier is the default, `?gldos=0` loads the former one; both take the same props. */
const NEW_DOSSIER = glacierDossierFrom();
const loadDossier = () => (NEW_DOSSIER ? import('./GlacierDossier') : import('./GlacierBrief'));
const GlacierBrief = lazy(loadDossier);
import { FollowList } from './GlacierFeedView';
import { readFavs, writeFavs, toggleFav, readLast, writeLast, newSinceLastVisit } from './glacierFollow';
import type { GlacierFeedEvent } from './glacierFeedContract';
import { glacierMeltFresh } from './glacierContract';
import { OriginChip, LockNote } from './GlacierParts';
import { glacierDossierFrom } from './glacierFlag';
import './glacierDeck.css';

export interface GlacierPageProps {
  initial: GlacierUrlState;
  invalid: string[];
  onUrlState: (s: GlacierUrlState) => void;
  onGlacier: (s: GlacierUrlState, initial: boolean) => void;
  popState?: (GlacierUrlState & { key: string }) | null;
}

/** The sheet (five tabs, GL-4): `/gletscher/<slug>`; the situation page's button opens it. */
export const GLACIER_BRIEF_READY = true;
/** Titles of the mobile bottom-bar pages (each one is a full page with an X, Jan 2026-10-25). */
const M_TAB_TITLE = { glacier: 'Gletscher', layer: 'Layer', settings: 'Einstellungen' } as const;
const REFRESH_MS = 30 * 60_000;

type Loaded = {
  build: string; cat: LoadedCatalog; points: GlacierPointsDoc; summary: GlacierSummary | null; official: GlacierOfficialItem[]; builtAt: string; satIndex: GlacierSatIndex | null; melt: GlacierIndex['melt'] | null; feed: GlacierIndex['feed'] | null;
  /** Phase GW: pointer to the newest run with "Wetter am Gletscher". */
  weather: GlacierIndex['weather'] | null;
  /** Phase GO: pointer to the station measurements (`null` = the store names none). */
  stations: GlacierIndex['stations'] | null;
  /** Phase GV: pointer to the newest day of the snow analysis (`null` = the store names none). */
  snow: GlacierIndex['snow'] | null;
  /** Phase GH: the build whose `dhdt/` files the pointer names (`index.static.dhdt`), `null` = none. */
  elevBuild: string | null;
  /** Phase GH, second product: the build whose `hugonnet/` files the pointer names (`index.static.hugonnet`), `null` = none. */
  hugBuild: string | null;
};

export default function GlacierPage({ initial, onUrlState, onGlacier, popState }: GlacierPageProps) {
  const nav = useAppNav();
  const isMobile = useMediaQuery('(max-width: 767px), (max-width: 1439px) and (pointer: coarse)');
  const bases = useMemo(() => glacierBasesFrom(), []);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapInst, setMapInst] = useState<maplibregl.Map | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [load, setLoad] = useState<{ s: 'loading' } | { s: 'error'; why: string } | { s: 'killed'; why: string } | { s: 'ready'; d: Loaded }>({ s: 'loading' });
  const [land, setLand] = useState<GlacierLand>(initial.land);
  const [metric, setMetric] = useState<GlacierMetric>(initial.m);
  const [query, setQuery] = useState(initial.q);
  const [filter, setFilter] = useState<GlacierFilter>(NO_FILTER);
  const [mTab, setMTab] = useState<'glacier' | 'layer' | 'settings' | null>(null);
  /** New dossier, desktop: the list of glaciers as a drawer over the page (the dossier takes the full width). */
  const [listOpen, setListOpen] = useState(false);
  // a region of another country makes no sense after a country switch
  useEffect(() => { setFilter((f) => (f.region && land !== 'alle' && GLACIER_REGIONS[f.region]?.country.toLowerCase() !== land ? { ...f, region: '' } : f)); }, [land]);
  const [selSeg, setSelSeg] = useState<string | null>(initial.glacier ?? initial.sel);
  const [stage, setStage] = useState<'map' | 'dossier'>(initial.dossier ? 'dossier' : 'map');
  const [sat, setSat] = useState<ReadonlyMap<string, GlacierSatLatest>>(() => new Map());
  const [meltToday, setMeltToday] = useState<ReadonlyMap<string, [number, number, number]> | null>(null);
  const [feed, setFeed] = useState<GlacierFeedEvent[] | null>(null);
  const [favs, setFavs] = useState<string[]>(() => readFavs());
  const lastVisit = useRef<number | null | undefined>(undefined);
  if (lastVisit.current === undefined) lastVisit.current = readLast();
  useEffect(() => { writeLast(Date.now()); }, []);
  const [sheet, setSheet] = useState<Pick<GlacierUrlState, 'tab' | 't' | 'v' | 'e' | 'o'>>({ tab: initial.glacier ? initial.tab : 'wetter', t: initial.t, v: initial.v, e: initial.e, o: initial.o });
  const briefSeg = initial.glacier;
  const allow3d = useMemo(() => { try { return new URLSearchParams(window.location.search).get('gl3d') !== '0'; } catch { return true; } }, []);
  // overview map: 3D terrain by default, 2D stays one click away; `?gl3d=0` or a terrain failure keeps it flat
  const [mapView, setMapView] = useState<'2d' | '3d'>(allow3d ? '3d' : '2d');
  const [map3dFailed, setMap3dFailed] = useState(false);

  // Start cover like the fire radar (buscosun mark + ring), see usePageCover.
  const pageCover = usePageCover(mapInst, load.s !== 'loading');
  const pageShown = pageCover.done;
  // data sets for the „Quellen“ tile (optional: without them the tile still names the base map)
  const [srcRows, setSrcRows] = useState<GlacierSourceRow[] | null>(null);
  const buildId = load.s === 'ready' ? load.d.build : null;
  useEffect(() => {
    if (!buildId) return;
    const ac = new AbortController();
    loadSources(buildId, ac.signal, bases).then((r) => { if (!ac.signal.aborted) setSrcRows(r); }, () => { /* stays null */ });
    return () => ac.abort();
  }, [buildId, bases]);

  // --- Data -----------------------------------------------------------------------------------------------------
  useEffect(() => {
    const ac = new AbortController();
    const run = async () => {
      try {
        // First run: pointer and kill switch may already be on their way (early start in the route wrapper, `warmGlacierStart`).
        const warm = takeGlacierStart(bases);
        const statusP = warm?.status ?? loadStatus(ac.signal, bases);
        const index = (await (warm?.index ?? loadIndex(ac.signal, bases))) ?? (warm ? await loadIndex(ac.signal, bases) : null);
        if (ac.signal.aborted) return;
        // The documents start as soon as the pointer is in — they do not wait for the kill switch (up to 4 s on a slow raw host).
        const docsP = index ? Promise.all([
          loadCatalog(index.static.build, ac.signal, bases), loadPoints(index.static.build, ac.signal, bases), loadSummary(index.static.build, ac.signal, bases), loadOfficial(index.static.build, ac.signal, bases),
        ]) : null;
        const status = await statusP;
        if (ac.signal.aborted) return;
        if (status?.killed) { setLoad({ s: 'killed', why: status.killReason ?? 'Die Gletscher-Daten sind abgeschaltet.' }); return; }
        if (!index || !docsP) { setLoad({ s: 'error', why: 'Der Datenspeicher antwortet nicht (index.json).' }); return; }
        const build = index.static.build;
        const [cat, points, summary, official] = await docsP;
        if (ac.signal.aborted) return;
        if (!cat || !points) { setLoad({ s: 'error', why: 'Katalog oder Punktliste nicht ladbar.' }); return; }
        setLoad({ s: 'ready', d: { build, cat, points, summary, official: official ?? [], builtAt: index.builtAt, satIndex: index.sat ?? null, melt: index.melt ?? null, feed: index.feed ?? null, weather: index.weather ?? null, stations: index.stations ?? null, snow: index.snow ?? null, elevBuild: index.static.dhdt ?? null, hugBuild: index.static.hugonnet ?? null } });
        // the satellite line is optional: a failure leaves "Ausaperung" locked and every other number untouched
        if (index.sat) loadSatLatest(index.sat, cat.byId, ac.signal, bases).then((m) => { if (!ac.signal.aborted) setSat(m); }, () => { /* stays locked */ });
        // the melt line (GL-3): only a FRESH run (≤ 30 h) colours the map; its index is today's value, never a unit
        if (index.melt && glacierMeltFresh(Date.parse(index.melt.runAt), Date.now())) {
          void loadMelt(index.melt.run, new Set(cat.byId.keys()), ac.signal, bases).then((doc) => {
            if (!doc || ac.signal.aborted) return;
            const day = Math.min(doc.glaciers[0]?.idx.length ? doc.glaciers[0].idx.length - 1 : 0, Math.max(0, Math.floor((Date.now() - Date.parse(doc.runAt)) / 86_400_000)));
            setMeltToday(new Map(doc.glaciers.map((r) => [r.id, r.idx[day]])));
          }, () => { /* the metric stays locked */ });
        }
        // the change feed (GL-5)
        if (index.feed) void loadFeed(index.feed, official ?? [], new Set(cat.byId.keys()), ac.signal, bases).then((ev) => { if (!ac.signal.aborted) setFeed(ev); }, () => { /* no feed list */ });
      } catch (e) { if ((e as Error)?.name !== 'AbortError') setLoad({ s: 'error', why: 'Der Datenspeicher antwortet nicht.' }); }
    };
    void run();
    const t = window.setInterval(() => { setNowMs(Date.now()); void run(); }, REFRESH_MS);
    return () => { ac.abort(); window.clearInterval(t); };
  }, [bases]);

  // browser back/forward between states
  useEffect(() => {
    if (!popState) return;
    setLand(popState.land); setMetric(popState.m); setQuery(popState.q); setSelSeg(popState.glacier ?? popState.sel); setStage(popState.dossier ? 'dossier' : 'map');
    setSheet({ tab: popState.glacier ? popState.tab : 'wetter', t: popState.t, v: popState.v, e: popState.e, o: popState.o });
  }, [popState]);

  // --- Derived ---------------------------------------------------------------------------------------------------
  const d = load.s === 'ready' ? load.d : null;
  const glaciers = d?.cat.catalog.glaciers ?? [];
  const selId = selSeg ? glacierIdOfSegment(selSeg) : null;
  const sel = selId && d ? d.cat.byId.get(selId) ?? null : null;

  const caps = useMemo(() => ({ sat: sat.size > 0, melt: meltToday != null }), [sat, meltToday]);
  const defs = useMemo(() => defsFor(caps), [caps]);
  const satCtx = useMemo(() => ({ sat, nowMs, defs, melt: meltToday }), [sat, nowMs, defs, meltToday]);
  const values = useMemo(() => {
    const m = new Map<string, ReturnType<typeof metricValue>>();
    if (!d) return m;
    for (const g of glaciers) m.set(g.id, metricValue(metric, d.summary?.latest[g.id], g, satCtx));
    return m;
  }, [d, glaciers, metric, satCtx]);

  const features = useMemo<GlacierMapFeature[]>(() => {
    if (!d) return [];
    const out: GlacierMapFeature[] = [];
    for (const [id, lat, lon, k, km2] of d.points.rows) {
      const g = d.cat.byId.get(id);
      if (!g || !inLand(g, land) || !matchesQuery(g, query) || !passesFilter(g, filter, d.summary?.latest[id])) continue;
      out.push({ id, lon, lat, km2, k, b: values.get(id)?.bucket ?? -1, name: g.name });
    }
    return out;
  }, [d, land, query, values, filter]);

  const regionBoxes = useMemo<RegionBoxes>(() => {
    const r: RegionBoxes = {};
    for (const g of glaciers) {
      const b = r[g.region] ?? [g.lon, g.lat, g.lon, g.lat];
      r[g.region] = [Math.min(b[0], g.lon), Math.min(b[1], g.lat), Math.max(b[2], g.lon), Math.max(b[3], g.lat)];
    }
    for (const k of Object.keys(r)) { const b = r[k]; r[k] = [b[0] - 0.12, b[1] - 0.08, b[2] + 0.12, b[3] + 0.08]; }
    return r;
  }, [glaciers]);

  const pass = useCallback((g: (typeof glaciers)[number]) => passesFilter(g, filter, d?.summary?.latest[g.id]), [filter, d]);
  const allRanked = useMemo(() => rankGlaciers(glaciers.filter(pass), d?.summary ?? null, metric, land, query, Infinity, satCtx), [glaciers, pass, d, metric, land, query, satCtx]);
  const allRest = useMemo(() => {
    const inRank = new Set(allRanked.map((r) => r.g.id));
    return glaciers.filter((g) => !inRank.has(g.id) && inLand(g, land) && matchesQuery(g, query) && pass(g))
      .sort((a, b) => b.area.km2 - a.area.km2 || (a.id < b.id ? -1 : 1))
      .map((g) => ({ g, value: values.get(g.id) }));
  }, [allRanked, glaciers, land, query, values, pass]);
  // Rows of the phone / tablet search page: the list's glaciers in the list's order.
  const listGlaciers = useMemo(() => [...allRanked.map((r) => r.g), ...allRest.map((r) => r.g)], [allRanked, allRest]);

  const def = defs[metric];
  const season = seasonStatus(nowMs);

  // --- URL state -------------------------------------------------------------------------------------------------
  const stateNow = useCallback((patch: Partial<GlacierUrlState> = {}): GlacierUrlState => ({
    ...initial, glacier: briefSeg, ...sheet, land, m: metric, q: query, sel: briefSeg ? null : selSeg, dossier: !briefSeg && stage === 'dossier', ...patch,
  }), [initial, briefSeg, sheet, land, metric, query, selSeg, stage]);
  useEffect(() => { onUrlState(stateNow()); }, [stateNow, onUrlState]);

  const pick = useCallback((id: string) => {
    setSelSeg(glacierSegmentOf(id));
    // Warm the dossier on the pick: its lazy chunk and the region's outline file (memoised in the client), so "Detailansicht" opens with
    // the map drawable at once instead of fetching both only then.
    void loadDossier().catch(() => null);
    const g = d?.cat.byId.get(id);
    if (d && g) void loadOutline(d.build, g.region, 3, undefined, bases).catch(() => null);
  }, [d, bases]);
  useEffect(() => { setListOpen(false); }, [selSeg, stage]);
  useEffect(() => {
    if (!listOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setListOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [listOpen]);
  // Map hint: highlight candidates = the largest glaciers currently on the map.
  const hintSpots = useCallback((): HintSpot[] => features.filter((f) => f.name).sort((a, b) => b.km2 - a.km2).slice(0, 40)
    .map((f) => ({ lng: f.lon, lat: f.lat, name: f.name as string, onPick: () => pick(f.id) })), [features, pick]);
  const follow = useCallback((id: string) => setFavs((cur) => { const next = toggleFav(cur, id); writeFavs(next); return next; }), []);
  const fresh = useMemo(() => newSinceLastVisit(feed ?? [], favs, lastVisit.current ?? null), [feed, favs]);
  const favValue = useCallback((id: string) => { const g = d?.cat.byId.get(id); if (!g) return null; const v = metricValue(metric, d?.summary?.latest[id], g, satCtx); return v.v == null ? null : { text: v.text ?? '', origin: defs[metric].origin, label: defs[metric].label }; }, [d, metric, satCtx, defs]);
  const openBrief = () => { if (GLACIER_BRIEF_READY && selSeg) onGlacier(stateNow({ glacier: selSeg, sel: null, tab: 'heute', t: 'heute', v: '2d', e: ['o'], o: 0 }), false); };
  const closeBrief = () => onGlacier(stateNow({ glacier: null, sel: briefSeg, tab: 'wetter', t: 'heute', v: '2d', e: ['o'], o: 0 }), false);
  const bucketOf = useCallback((id: string) => values.get(id)?.bucket ?? -1, [values]);
  const loadOutlineFn = useCallback((region: string, level: 1 | 2 | 3) => (d ? loadOutline(d.build, region, level, undefined, bases) : Promise.resolve(null)), [d, bases]);

  // --- Pieces ----------------------------------------------------------------------------------------------------
  const selVal = sel ? values.get(sel.id) : null;
  const ramp = GLACIER_RAMPS[def.ramp];
  const bounds = def.bounds;
  /** Text colour on a ramp tile (the compact mobile legend prints the value ON the tile). */
  const inkOn = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 140 ? '#2C2A26' : '#FFFFFF'; };
  const rampLabels = [`<${bounds[0]}`, `${bounds[0]}`, `${bounds[1]}`, `${bounds[2]}`, `≥${bounds[3]}`];

  // Map card of the picked glacier (shape of the Brandradar's map card): "Detailansicht öffnen" opens the dossier level — in
  // the middle on desktop, over the map on mobile (Jan 26.10.); the sheet `/gletscher/<slug>` is one click further ("Steckbrief").
  const pill = sel && stage === 'map' && (
    <GlacierMapCard
      g={sel} def={def} value={selVal ?? undefined}
      followed={favs.includes(sel.id)} onFollow={() => follow(sel.id)}
      onOpenDetail={() => setStage('dossier')}
      onClose={() => setSelSeg(null)}
    />
  );
  // Legend (bar at the bottom of the map since Jan 2026-10-24): title and origin, then the five-step scale.
  const legend = (
    <div className="gl-legend gl-legend-bar" aria-label="Legende">
      <div className="gl-legend-main">
        <div className="gl-legend-head"><b>{def.legendTitle}</b><OriginChip origin={def.origin} /></div>
        {def.locked ? <LockNote>{def.locked}</LockNote> : (
          <div className="gl-ramp" aria-hidden="true">{ramp.map((c, i) => <div key={c}><i style={{ background: c }} /><span style={{ color: inkOn(c) }}>{rampLabels[i]}</span></div>)}</div>
        )}
      </div>
    </div>
  );
  const note = load.s === 'loading' ? <div className="gl-map-note" role="status">Gletscher werden geladen …</div>
    : load.s === 'error' ? <div className="gl-map-note" role="status"><strong>Keine Daten.</strong> {load.why}</div>
    : load.s === 'killed' ? <div className="gl-map-note" role="status"><strong>Keine Daten.</strong> {load.why}</div> : null;

  const map = d && (
    <GlacierMap features={features} ramp={def.ramp} selectedId={selId} onSelect={pick} regionBoxes={regionBoxes} loadOutline={loadOutlineFn} bucketOf={bucketOf}
      padding={isMobile ? { top: 0, bottom: 200, left: 0, right: 0 } : { top: 0, bottom: 0, left: 300, right: 0 }} onMap={(m) => { mapRef.current = m; setMapInst(m); }}
      view={map3dFailed ? '2d' : mapView} onView3dFailed={() => setMap3dFailed(true)} />
  );
  const viewSeg = d && allow3d && !map3dFailed && (
    <div className="gl-seg2 gl-view-seg" role="group" aria-label="Ansicht der Karte">
      <button type="button" aria-pressed={mapView === '2d'} onClick={() => setMapView('2d')}>2D</button>
      <button type="button" aria-pressed={mapView === '3d'} onClick={() => setMapView('3d')}>3D</button>
    </div>
  );
  const zoom = !isMobile && (
    <div className="gl-zoom">
      <button type="button" aria-label="Hineinzoomen" onClick={() => mapRef.current?.zoomIn()}>+</button>
      <button type="button" aria-label="Herauszoomen" onClick={() => mapRef.current?.zoomOut()}>−</button>
    </div>
  );
  const rankHint = metric === 'laenge' ? 'größter Rückzug zuerst' : metric === 'ausaperung' ? 'größte Ausaperung zuerst' : metric === 'schmelze' ? 'stärkste Schmelze zuerst · ab 0,1 km²' : 'größter Verlust zuerst';
  const dock = (
    <GlacierDock query={query} onQuery={setQuery} land={land} onLand={setLand} metric={metric} onMetric={setMetric}
      refYears={`CH ${fmtRefYear('2021-2024')} · AT 2021–23 · DE 2025`} defs={defs} />
  );
  const readout = (
    <aside className={`gl-readout${listOpen ? ' is-drawer' : ''}`} aria-label="Gletscher der Auswahl">
      {listOpen && <button autoFocus type="button" className="gl-btn gl-nd-listx" onClick={() => setListOpen(false)}>Schließen</button>}
      <div className="gl-readout-head"><h2>Gletscher</h2><p>Alle Gletscher der Auswahl, jeder Wert mit Herkunft</p></div>
      <div className="gl-readout-scroll">
        {d && <GlacierFilters query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} land={land} count={allRanked.length + allRest.length} glaciers={listGlaciers} onPick={pick} />}
        {d && <GlacierList ranked={allRanked} rest={allRest} def={def} hint={rankHint} selectedId={selId} onPick={pick} onOpen={(id) => { pick(id); setStage('dossier'); }} />}
        {d && <FollowList ids={favs} byId={d.cat.byId} valueText={favValue} onPick={pick} onUnfollow={follow} fresh={fresh} />}
      </div>
    </aside>
  );
  const topbar = (
    <header className="gl-topbar">
      <a className="gl-brand" href="/" onClick={(e) => { e.preventDefault(); nav.goHome(); }} aria-label="Zur Startseite">
        <img src="/buscosun-mark.svg" width={isMobile ? 22 : 24} height={isMobile ? 22 : 24} alt="" /><span>buscosun</span>
      </a>
      <span className="gl-topdiv" aria-hidden="true" />
      <div className="gl-title"><b>Gletscher DACH</b><span>rund {fmt0(glaciers.length || 2199)} Gletscher im Atlas</span></div>
      {!isMobile && (
        <div className="gl-seg2 gl-stage-seg" role="group" aria-label="Bühne der Mitte">
          <button type="button" aria-pressed={stage === 'map'} onClick={() => setStage('map')}>Karte</button>
          <button type="button" aria-pressed={stage === 'dossier'} onClick={() => setStage('dossier')}>Dossier</button>
        </div>
      )}
      {/* Mobile (Jan 2026-10-25, like the Brandradar's map row): logo left, 2D | 3D in the middle at the same height, share right. */}
      {isMobile && <div className="gl-m-topmid">{viewSeg}</div>}
      <div className="gl-grow" />
      {!isMobile && <span className="gl-season">{season.label}</span>}
      <ShareButton className="gl-share" text={isMobile ? undefined : 'Teilen'} compact={isMobile} />
    </header>
  );
  /** The dossier level of the picked glacier (desktop: in the centre instead of the map; mobile: over the map, above the bottom bar). */
  const dossierStage = (
    <div className={`gl-ds-stage${NEW_DOSSIER && sel ? ' is-neu' : ''}`}>
      {sel && d ? (
        <Suspense fallback={<div className="gl-empty" role="status">Dossier wird geladen …</div>}>
          <GlacierBrief key={sel.id} layout="dossier" g={sel} build={d.build} elevBuild={d.elevBuild} hugBuild={d.hugBuild} byId={d.cat.byId} satIndex={d.satIndex} meltPointer={d.melt} weatherPointer={d.weather} stationPointer={d.stations} snowPointer={d.snow} official={d.official} nowMs={nowMs} isMobile={isMobile} bases={bases}
            state={sheet} onState={(patch) => setSheet((s) => ({ ...s, ...patch }))} onBack={() => setStage('map')} allow3d={allow3d} followed={favs.includes(sel.id)} onFollow={() => follow(sel.id)}
            onOpenSheet={GLACIER_BRIEF_READY ? openBrief : undefined} onSwitch={NEW_DOSSIER ? () => { if (isMobile) setMTab('glacier'); else setListOpen(true); } : undefined} />
        </Suspense>
      ) : (
        <div className="gl-ds-emptycard">
          <span className="gl-label">Dossier</span>
          <p><strong>Kein Gletscher markiert.</strong> Ein Klick auf eine Kachel rechts oder auf einen Gletscher der Karte öffnet hier sein Dossier: Heute, Saison, Langzeit, Tour und Quellen, dazu Karte und Steckbrief.</p>
          <button type="button" className="gl-btn" onClick={() => setStage('map')}>Zur Karte</button>
        </div>
      )}
    </div>
  );
  const rail = (
    <FeatureRail active={'glacier' as RailFeature} onOpenFeature={(id) => nav.openFeature(id)} onHome={nav.goHome}
      navClass="gl-rail gl-rail-desktop" btnClass="gl-rail-btn" activeClass="is-active" spacerClass="gl-rail-spacer" />
  );

  if (briefSeg) {
    const bg = d ? d.cat.byId.get(glacierIdOfSegment(briefSeg)) ?? null : null;
    return (
      <div className={`gl-root${isMobile ? ' is-mobile' : ''}`}>
        {!isMobile && rail}
        {load.s !== 'ready' ? (
          <div className="gl-main"><div className="gl-empty gl-sheet-state" role="status">{load.s === 'loading' ? 'Steckbrief wird geladen …' : <><strong>Keine Daten.</strong> {load.why}</>}</div></div>
        ) : !bg ? (
          <div className="gl-main"><div className="gl-empty gl-sheet-state" role="status"><strong>Diesen Gletscher gibt es im Atlas nicht.</strong> <button type="button" className="gl-btn" onClick={closeBrief}>Zur DACH-Lage</button></div></div>
        ) : (
          <Suspense fallback={<div className="gl-main"><div className="gl-empty gl-sheet-state" role="status">Steckbrief wird geladen …</div></div>}><GlacierBrief key={bg.id} g={bg} build={d!.build} elevBuild={d!.elevBuild} hugBuild={d!.hugBuild} byId={d!.cat.byId} satIndex={d!.satIndex} meltPointer={d!.melt} weatherPointer={d!.weather} stationPointer={d!.stations} snowPointer={d!.snow} official={d!.official} nowMs={nowMs} isMobile={isMobile} bases={bases}
            state={sheet} onState={(patch) => setSheet((s) => ({ ...s, ...patch }))} onBack={closeBrief} allow3d={allow3d} followed={favs.includes(bg.id)} onFollow={() => follow(bg.id)} /></Suspense>
        )}
      </div>
    );
  }
  if (isMobile) {
    // The dossier covers the map once a glacier is picked ("Detailansicht"); without one the map stays.
    const dossierOn = stage === 'dossier' && !!sel;
    return (
      <div className="gl-root is-mobile">
        <AppLoader cover {...pageCover} />
        <div className={`gl-main${!dossierOn && !mTab ? ' is-floattop' : ''}`}>
          {topbar}
          <div className="gl-body">
            <div className="gl-center">
              <section className={`gl-map msl-host${dossierOn ? ' is-offstage' : ''}`} aria-label="Karte" aria-hidden={dossierOn ? true : undefined}>
                {map}{note}
                <MapGestureHint map={mapInst} feature="gletscher" subject="glacier" accent="#1E87A8" pickSpots={hintSpots} always enabled={!dossierOn && !mTab} />
                <div className="gl-m-overlay"><span className="gl-season">{season.label}</span></div>
                {/* Compact legend above the bottom bar while no glacier card covers the map (Jan 2026-10-25). */}
                {!sel && <div className="gl-m-maplegend">{legend}</div>}
                <GlacierSourcesTile sources={srcRows} ready={pageShown} />
                <div className="gl-pill-slot">{pill}</div>
              </section>
              {dossierOn && dossierStage}
            </div>
            {/* Bottom bar like the Brandradar's (Jan 2026-10-25): Gletscher (the desktop list), Layer (colour the map by), Einstellungen. */}
            {mTab && (
            <section className="gl-m-page" aria-label={M_TAB_TITLE[mTab]}>
              <header className="gl-m-head">
                <div><div className="gl-label">Gletscher DACH</div><h1 className="gl-m-title">{M_TAB_TITLE[mTab]}</h1></div>
                <button type="button" className="gl-m-x" aria-label="Seite schließen" onClick={() => setMTab(null)}>
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                </button>
              </header>
              <div className="gl-m-scroll">
              {mTab === 'glacier' && (
                <>
                  {d && <GlacierFilters query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} land={land} count={allRanked.length + allRest.length}
                    glaciers={listGlaciers} onPick={(id) => { pick(id); setMTab(null); }} />}
                  {d && <GlacierList ranked={allRanked} rest={allRest} def={def} hint={rankHint} selectedId={selId} onPick={(id) => { pick(id); setMTab(null); }}
                    onOpen={(id) => { pick(id); setStage('dossier'); setMTab(null); }} />}
                  {d && <FollowList ids={favs} byId={d.cat.byId} valueText={favValue} onPick={(id) => { pick(id); setMTab(null); }} onUnfollow={follow} fresh={fresh} />}
                </>
              )}
              {mTab === 'layer' && (
                <>
                  <div className="gl-label">Karte färben nach</div>
                  <GlacierMetricToggles metric={metric} onMetric={setMetric} defs={defs} />
                  {def.locked && <LockNote>{def.locked}</LockNote>}
                  <div className="gl-m-only gl-m-legend">{legend}</div>
                </>
              )}
              {mTab === 'settings' && (
                <>
                  <div className="gl-field">
                    <div className="gl-label" id="gl-m-land">Land</div>
                    <div className="gl-seg" role="group" aria-labelledby="gl-m-land">
                      {GLACIER_LANDS.map((l) => <button key={l} type="button" aria-pressed={land === l} onClick={() => setLand(l)}>{l === 'alle' ? 'Alle' : l.toUpperCase()}</button>)}
                    </div>
                  </div>
                  <div className="gl-dock-foot">Bezugsjahre der Flächen: CH {fmtRefYear('2021-2024')} · AT 2021–23 · DE 2025</div>
                </>
              )}
              </div>
            </section>
            )}
          </div>
          <nav className="gl-bar" aria-label="Gletscher-Bereiche">
            {([
              ['map', 'Karte', <IcoBarMap key="i" />],
              ['glacier', 'Gletscher', <svg key="i" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 20 9 8.5l3 4.5 2.5-3.5L21.5 20Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>],
              ['layer', 'Layer', <IcoBarLayers key="i" />],
              ['settings', 'Einstellungen', <IcoBarSettings key="i" />],
            ] as const).map(([id, label, icon]) => (
              <button key={id} type="button" className={`gl-bar-btn${(mTab ?? 'map') === id ? ' is-active' : ''}`} aria-current={(mTab ?? 'map') === id ? 'page' : undefined} onClick={() => { if (id === 'map') setStage('map'); setMTab(id === 'map' ? null : id); }}>
                {icon}<span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>
    );
  }
  // The new dossier uses the whole width; the dock colours the map and returns with it, the list opens as a drawer.
  const wideDossier = NEW_DOSSIER && stage === 'dossier' && !!sel;
  return (
    <div className="gl-root">
      <AppLoader cover {...pageCover} />
      {rail}
      <div className="gl-main">
        {topbar}
        <div className="gl-body">
          {!wideDossier && dock}
          <div className="gl-center">
            <section className={`gl-map msl-host${stage === 'dossier' ? ' is-offstage' : ''}`} aria-label="Karte aller Gletscher" aria-hidden={stage === 'dossier' ? true : undefined}>
              {map}{zoom}{viewSeg}{legend}{pill}{note}
              <MapGestureHint map={mapInst} feature="gletscher" subject="glacier" accent="#1E87A8" pickSpots={hintSpots} always enabled={stage === 'map'} />
              <GlacierSourcesTile sources={srcRows} ready={pageShown} />
            </section>
            {stage === 'dossier' && dossierStage}
          </div>
          {wideDossier && listOpen && <div className="gl-nd-veil" onClick={() => setListOpen(false)} />}
          {(!wideDossier || listOpen) && readout}
        </div>
      </div>
    </div>
  );
}
