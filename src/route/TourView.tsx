/**
 * Tour-Ansicht („Wetter entlang deiner Route") gemäß Mockups 02–04.
 *
 * Ablauf: Karte + Kennzahlen → Schritt 1 Bewegungsart → Schritt 2 Konfiguration
 * → CTA „Wetter berechnen" → Ergebnis (Wetter-Strip, Karte + Profil, Stat-Grid,
 * Warn-/Föhn-Banner, Zeit-Scrubber, Zeitplan + Zeit-Übersicht, Daten-Herkunft).
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import RouteMap, { type MapBreak, type WeatherMarker } from './RouteMap';
import MovementPicker from './MovementPicker';
import SpeedProfileConfig from './SpeedProfileConfig';
import StartTimeConfig from './StartTimeConfig';
import BreaksConfig from './BreaksConfig';
import { getMovementType, MOVEMENT_TYPES, type MovementId } from './movementTypes';
import RouteDeckShell, { DeckLive, DeckSectionBar, DeckTabBar, IconChevLeft, type DeckBarItem, type RailFeature } from './RouteDeck';
import { MODELS } from './movementModels';
import { formatHM, type SpeedProfile } from './speedModel';
import { BREAK_DEFAULTS, defaultBreakConfig, type BreakConfig } from './breaks';
import { computeTimingIterated, type Milestone, type SampleETA } from './tourTiming';
import { isLoop, reverseTourTrack, type TourTrack } from './tourTrack';
import { formatStart, horizonState } from './startTime';
import { createWindSampler } from './windSampling';
import { bearingAtDist, headwindComponentMps } from './windEffect';
import EbikeBatteryPanel from './EbikeBatteryPanel';
import { batterySocAtDist, computeEbikeBattery, DEFAULT_EBIKE_CONFIG, type EbikeConfig } from './ebikeBattery';
import { enrichSampleWeather, START_OFFSETS_MIN } from '../pointForecast/weatherEnrichment';
import { packTour, saveTour, tourStoreEnabled, TOUR_SAVE_DEBOUNCE_MS, type StoredPlan } from './tourStore';
import { computeWeatherAggregate } from './weatherAggregate';
import { WeatherStatGrid, WarningBanner, FoehnBanner, tourVerdict } from './WeatherSummary';
import TourWeatherStrip from './TourWeatherStrip';
import RouteScrubber from './RouteScrubber';
import { QuellenOverlay, QualityRow, TimeOverview, Timeline, WindLegend, type WeatherState, type WindState } from './tourResultParts';
import { tourLiveOn, tourResultV2On } from './tourResultFlag';
import { kindFor, LIVE_HOURS, liveStartTimes, modeOf, type TourMode } from './tourMode';
import { RESULT_TABS, type ResultTab } from './tourResultTabs';
import { summarizeStartWindow, weatherChanges } from './tourResultModel';
/** Phase TE: the new result (`?tourv=2`) is its own chunk — with the switch off nothing of it loads. */
const V2_FETCH_DEBOUNCE_MS = 400;
const TourResultV2 = lazy(() => import('./TourResultV2'));
/** Phase TN: the simple view with the simulation (`?tourv=3`, default) — own chunk. */
const TourLive = lazy(() => import('./TourLive'));
// Die 3D-Ansicht lädt erst beim Umschalten (eigener Chunk) — das 2D-Ergebnis
// zahlt nichts dafür. Muster wie `EventZoneMap` (EZ, Entscheidung E7).
const Route3DView = lazy(() => import('./route3d/Route3DView'));
/**
 * Das Ergebnis öffnet mit dem Relief (Jans Entscheidung, R3D-8). Die Karte kommt
 * lazy — wer auf die flache Karte umschaltet, lädt Vorhang und Textur nie.
 */
const RouteTerrainPanel = lazy(() => import('./route3d/RouteTerrainPanel'));
/** Die Kurven hängen an nivo: eigener Chunk, Planung und Upload zahlen nichts dafür. */
const WeatherProfile = lazy(() => import('./WeatherProfile'));

/** Welche Karte das Ergebnis zeigt. Standard: das Gelände. */
type ResultMap = 'terrain' | 'flat';
const RESULT_MAP_KEY = 'bsc.route.resultmap';

function loadResultMap(): ResultMap {
  try {
    return localStorage.getItem(RESULT_MAP_KEY) === 'flat' ? 'flat' : 'terrain';
  } catch {
    return 'terrain';
  }
}
import type { TourViewMode } from './RoutePage';
import type { TourUrlState } from './tourUrl';
import { clock } from './tourUi';
import {
  IconLoop, IconWarning, IconArrowRight,
  IconCalendar, IconRoute, IconBookmark,
} from './routeIcons';
import { useIsMobile } from '../mobile/useIsMobile';
import './verifySamples'; // Dev-only
import './tourTheme.css';
import './movement.css';
import './routeDeck.css';
import '../mobile/safeArea.css';

type Direction = 'forward' | 'reverse';

/**
 * Tour aus dem Gerätespeicher (V-R3D-1, `audit/route-3d.md` §15.4). Trägt den
 * gespeicherten Plan, den Zeitpunkt der Ablage und die Frage, ob die Startzeit
 * dabei auf „jetzt" rücken musste — die Ansicht sagt beides.
 */
export interface RestoredTour {
  plan: StoredPlan;
  savedMs: number;
  startMoved: boolean;
  /** Eintrag löschen und zurück zum Upload. */
  onDiscard: () => void;
}

export default function TourView({ track, fileLabel, onBack, onHome, onOpenFeature, isMobile: isMobileProp, view = '2d', onView, restore, initialUrl, onUrlState, mode }: { track: TourTrack; fileLabel?: string; onBack?: () => void; onHome?: () => void; onOpenFeature?: (id: RailFeature) => void; isMobile?: boolean; view?: TourViewMode; onView?: (v: TourViewMode) => void; restore?: RestoredTour; initialUrl?: TourUrlState | null; onUrlState?: (s: TourUrlState) => void; /** Phase TN: the activity chosen on the start page; it beats the address. */ mode?: TourMode | null }) {
  const isMobileHook = useIsMobile();
  const isMobile = isMobileProp ?? isMobileHook;
  const loop = useMemo(() => isLoop(track), [track]);
  // Vorbelegung: entweder frisch oder aus dem gespeicherten Plan (V-R3D-1).
  // Das Wetter ist NICHT dabei — es waere nach Minuten falsch und wird neu geholt.
  /*
   * SH5: Die URL gewinnt gegen den Gerätespeicher — wer einen Link öffnet, hat
   * sich für dessen Zustand entschieden. Was die URL NICHT nennt (Profil,
   * Pausen, E-Bike), bleibt beim gespeicherten Plan bzw. bei den Vorgaben der
   * Bewegungsart; s. Kopfkommentar von `tourUrl.ts`.
   */
  const [direction, setDirection] = useState<Direction>(initialUrl?.direction ?? restore?.plan.direction ?? 'forward');
  // Phase TN: the simple view shows the tour at once — a movement type is always set, a start is picked unless somebody chose one.
  const live = useMemo(() => tourLiveOn(), []);
  const typeId0: MovementId | null = (live && mode && !(initialUrl?.typeId && modeOf(initialUrl.typeId) === mode) ? kindFor(mode, track.meta) : null) ?? initialUrl?.typeId ?? restore?.plan.typeId ?? (live ? kindFor('fuss', track.meta) : null);
  const [typeId, setTypeId] = useState<MovementId | null>(typeId0);
  const [profile, setProfile] = useState<SpeedProfile | null>(
    restore?.plan.profile ?? (typeId0 && (live || initialUrl?.typeId) ? { ...getMovementType(typeId0).defaults } : null),
  );
  const [breakCfg, setBreakCfg] = useState<BreakConfig | null>(
    restore?.plan.breakCfg ?? (typeId0 && (live || initialUrl?.typeId) ? defaultBreakConfig(BREAK_DEFAULTS[typeId0]) : null),
  );
  const [autoStart, setAutoStart] = useState(() => live && initialUrl?.startMs == null && (!restore || restore.startMoved));
  const [startMs, setStartMs] = useState<number>(() => initialUrl?.startMs ?? (autoStart ? liveStartTimes(Date.now())[0] : restore?.plan.startMs) ?? Date.now());
  const [ebikeCfg, setEbikeCfg] = useState<EbikeConfig>(() => ({ ...(restore?.plan.ebikeCfg ?? DEFAULT_EBIKE_CONFIG) }));
  const [weatherRequested, setWeatherRequested] = useState(live || (restore?.plan.weatherRequested ?? false));
  /** Phase TN: the detailed result of phase TE, opened from the simple view. */
  const [detail, setDetail] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [noteOpen, setNoteOpen] = useState(true);
  const [scrubPos, setScrubPos] = useState<{ lat: number; lon: number } | null>(null);
  // Gekoppelte Scrub-Distanz: Wetter-Strip-Klick ↔ Scrubber-Marker (Mockup 03).
  const [scrubDistM, setScrubDistM] = useState<number | null>(null);
  const handlePickDist = useCallback((distM: number) => setScrubDistM(distM), []);
  // Stabiler Callback + Wert-Guard: verhindert die Render-Schleife (RouteScrubber
  // ruft onPos in einem Effect, der von onPos abhängt — inline-Funktion loopte).
  const handleScrubPos = useCallback((lat: number, lon: number) => {
    setScrubPos((prev) => (prev && prev.lat === lat && prev.lon === lon ? prev : { lat, lon }));
  }, []);

  const eff = useMemo(() => (direction === 'reverse' ? reverseTourTrack(track) : track), [track, direction]);
  const type = typeId ? getMovementType(typeId) : null;

  // Wind-Sampler je effektiver Strecke.
  const [windState, setWindState] = useState<WindState>({ kind: 'pending' });
  useEffect(() => {
    setWindState({ kind: 'pending' });
    const ctrl = new AbortController();
    let cancelled = false;
    createWindSampler(eff, { terrain: eff.meta.terrain, signal: ctrl.signal, ...(live ? { hours: LIVE_HOURS } : {}) })
      .then((s) => { if (!cancelled) setWindState(s ? { kind: 'ready', sampler: s } : { kind: 'unavailable' }); })
      .catch(() => { if (!cancelled) setWindState({ kind: 'unavailable' }); });
    return () => { cancelled = true; ctrl.abort(); };
  }, [eff, live, attempt]);

  // SH5: Zustand ⇒ Wrapper (der schreibt die URL). Nur die drei Werte, die
  // etwas über die TOUR sagen und lesbar sind — nicht die Zahlenprofile.
  const onUrlStateRef = useRef(onUrlState);
  onUrlStateRef.current = onUrlState;
  useEffect(() => {
    onUrlStateRef.current?.({ typeId, startMs, direction });
  }, [typeId, startMs, direction]);

  function selectType(id: MovementId) {
    setTypeId(id);
    setProfile({ ...getMovementType(id).defaults });
    setBreakCfg(defaultBreakConfig(BREAK_DEFAULTS[id]));
  }
  function resetType() { setTypeId(null); setProfile(null); setBreakCfg(null); setWeatherRequested(false); }
  function flipDirection(dir: Direction) {
    if (dir === direction) return;
    const total = track.meta.totalDistanceM;
    setBreakCfg((c) => c ? { ...c, custom: c.custom.map((b) => ({ ...b, dist: total - b.dist })) } : c);
    setDirection(dir);
  }
  const timingResult = useMemo(() => {
    if (!profile || !type || !breakCfg) return null;
    const sampler = windState.kind === 'ready' ? windState.sampler : null;
    return computeTimingIterated(eff, profile, MODELS[type.id], breakCfg, startMs, type.category, sampler);
  }, [eff, profile, type, breakCfg, startMs, windState]);
  const timing = timingResult?.timing ?? null;

  const ebikeResult = useMemo(() => {
    if (!profile || type?.id !== 'ebike') return null;
    return computeEbikeBattery(eff, profile, ebikeCfg);
  }, [eff, profile, type, ebikeCfg]);

  const enrichedSamples: SampleETA[] = useMemo(() => {
    if (!timing) return [];
    if (!ebikeResult) return timing.sampleEtas;
    return timing.sampleEtas.map((s) => ({ ...s, batteryPctRemaining: Math.round(batterySocAtDist(ebikeResult, s.dist) * 1000) / 10 }));
  }, [timing, ebikeResult]);

  if (typeof window !== 'undefined' && import.meta.env.DEV) {
    (window as unknown as { __samples?: SampleETA[] }).__samples = enrichedSamples;
  }

  // Wetter-Anreicherung — erst nach explizitem „Wetter berechnen". Stabiler
  // Fingerprint, damit Slider-Tweaks ohne Positions-/ETA-Wirkung nicht re-fetchen.
  const sampleFingerprint = useMemo(() => enrichedSamples
    .map((s) => `${s.lat.toFixed(3)},${s.lon.toFixed(3)},${Math.round(s.etaMs / 300_000)}`)
    .join('|'), [enrichedSamples]);

  // Phase TE (E-TE-6): with the new view the plan is edited in place — a slider pull would fetch on every step.
  // The fetch waits 400 ms for the plan to settle; with the switch off the key IS the fingerprint (unchanged).
  const v2 = useMemo(() => tourResultV2On(), []);
  const [settledFp, setSettledFp] = useState(sampleFingerprint);
  useEffect(() => {
    if (!v2) return;
    const id = setTimeout(() => setSettledFp(sampleFingerprint), V2_FETCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [v2, sampleFingerprint]);
  const fetchKey = v2 ? settledFp : sampleFingerprint;

  const [weatherState, setWeatherState] = useState<WeatherState>({ kind: 'idle' });
  useEffect(() => {
    if (!weatherRequested || enrichedSamples.length === 0) { setWeatherState({ kind: 'idle' }); return; }
    // Phase TN: the wind shapes the travel times, and both ask for the same forecasts — first the wind, then one fetch for the settled plan.
    if (live && (windState.kind === 'pending' || fetchKey !== sampleFingerprint)) { setWeatherState({ kind: 'loading' }); return; }
    let cancelled = false;
    const ctrl = new AbortController();
    setWeatherState({ kind: 'loading' });
    // `startOffsetsMin` kostet keinen Abruf (audit/route-3d.md B11) und ist die
    // einzige Stelle, an der alternative Startzeiten ueberhaupt bewertbar sind:
    // danach sind Cluster-Forecasts und Radar-Sampler weg.
    enrichSampleWeather(enrichedSamples, {
      signal: ctrl.signal,
      terrain: eff.meta.terrain,
      startOffsetsMin: START_OFFSETS_MIN,
      ...(live ? { startTimesMs: liveStartTimes(Date.now()), minHours: LIVE_HOURS } : {}),
    })
      .then(({ samples, meta }) => { if (!cancelled) setWeatherState({ kind: 'ready', samples, meta, fp: sampleFingerprint }); })
      .catch((err) => { if (!cancelled) setWeatherState({ kind: 'error', message: err instanceof Error ? err.message : String(err) }); });
    return () => { cancelled = true; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey, weatherRequested, live && windState.kind !== 'pending', attempt]);

  // Plan im Geraetespeicher halten (V-R3D-1). Entprellt, weil jeder Reglerzug
  // sonst eine eigene Transaktion auslöst; das Wetter bleibt außen vor.
  useEffect(() => {
    if (!tourStoreEnabled()) return;
    const plan: StoredPlan = { direction, typeId, profile, breakCfg, startMs, ebikeCfg, weatherRequested };
    const id = setTimeout(() => { void saveTour(packTour(track, plan, fileLabel ? { fileLabel } : {})); }, TOUR_SAVE_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [track, fileLabel, direction, typeId, profile, breakCfg, startMs, ebikeCfg, weatherRequested]);

  // Phase TE: values belong to the plan on screen only when they were fetched for exactly these samples (V-R3D-3).
  const wxFresh = weatherState.kind === 'ready' && weatherState.fp === sampleFingerprint;
  const displaySamples: SampleETA[] = weatherState.kind === 'ready' ? weatherState.samples : enrichedSamples;
  const agg = useMemo(() => computeWeatherAggregate(displaySamples), [displaySamples]);
  const verdict = useMemo(() => tourVerdict(displaySamples, agg), [displaySamples, agg]);

  const mapBreaks: MapBreak[] = useMemo(
    () => (timing?.milestones ?? [])
      .filter((m): m is Milestone & { kind: 'rest' | 'meal' | 'custom' } => m.kind === 'rest' || m.kind === 'meal' || m.kind === 'custom')
      .map((m) => ({ lat: m.lat, lon: m.lon, kind: m.kind })),
    [timing],
  );
  const mapWaypoints = useMemo(() => eff.waypoints.map((w) => ({ lat: w.lat, lon: w.lon })), [eff]);
  const weatherMarkers: WeatherMarker[] = useMemo(() => {
    if (weatherState.kind !== 'ready') return [];
    // Karten-Marker gleichmäßig auf ~MAX ausdünnen (Start/Ende dabei) — sonst
    // überlappen Zustands-Icons + Warn-/Föhn-Halos zu einer dichten Masse.
    const withW = displaySamples.filter((s) => s.weather != null);
    const MAX = 10;
    const idxs = withW.length <= MAX
      ? withW.map((_, i) => i)
      : [...new Set(Array.from({ length: MAX }, (_, k) => Math.round((k * (withW.length - 1)) / (MAX - 1))))];
    return idxs.map((i) => {
      const s = withW[i];
      const w = s.weather!;
      // Wind relativ zur Reiserichtung (Mockup: grün Rücken / terracotta Seite / rot Gegen).
      let windRel: 'tail' | 'cross' | 'head' | null = null;
      if (w.windSpeedMps != null && w.windSpeedMps >= 4 && w.windDirectionDeg != null) {
        const comp = headwindComponentMps(bearingAtDist(eff.points, s.dist), w.windDirectionDeg, w.windSpeedMps);
        windRel = comp > 0.7 ? 'tail' : comp < -0.7 ? 'head' : 'cross';
      }
      return {
        lat: s.lat, lon: s.lon, distM: s.dist, etaMs: s.etaMs,
        temperatureC: w.temperatureC, cloudCoverPct: w.cloudCoverPct, precipMmH: w.precipitationMmH, precipType: w.precipitationType,
        precipSource: w.precipitationSource, windSpeedMps: w.windSpeedMps, windDirectionDeg: w.windDirectionDeg, windRel,
        uvIndex: w.uvIndex, hasWarning: w.warnings.length > 0, warningEvent: w.warnings[0]?.event, foehn: w.foehn?.isFoehn ?? false,
      };
    });
  }, [weatherState.kind, displaySamples, eff.points]);

  // R3D: die 3D-Ansicht rendert INNERHALB dieser Komponente — kein Router-Wechsel,
  // deshalb überlebt die hochgeladene Strecke den Moduswechsel (audit/route-3d.md B3).
  // Ohne berechnetes Wetter zeigt sie nichts; der Pfad bleibt stehen und greift,
  // sobald das Ergebnis da ist.
  // V-R3D-3 (§15.3): `show3d` beantwortete ZWEI Fragen mit einem Wert — „ist 3D
  // die aktive Ansicht?" (Rahmen) und „gibt es Daten zum Zeichnen?" (Szene).
  // Nur die zweite hängt am Wetterzustand; sonst baut sich während jeder
  // Neuberechnung das komplette 2D-Ergebnis samt MapLibre-Karte auf und wieder ab.
  // Karte des Ergebnisses. Ohne berechnetes Wetter gibt es keine Szene — dann
  // bleibt es bei der flachen Karte, ohne dass der Umschalter etwas verspricht.
  const [resultMap, setResultMap] = useState<ResultMap>(() => loadResultMap());
  // phase TN: the simple, the detailed and the 3D view share one scroll container — each opens at its top
  useEffect(() => { if (live) for (const e of document.querySelectorAll('.rd-scroll')) e.scrollTop = 0; }, [live, detail, view]);
  useEffect(() => { try { localStorage.setItem(RESULT_MAP_KEY, resultMap); } catch { /* privat */ } }, [resultMap]);
  const canTerrain = weatherState.kind === 'ready';
  const showTerrain = canTerrain && resultMap === 'terrain';

  const showResult = weatherRequested;
  const in3d = showResult && view === '3d';
  const show3d = in3d && weatherState.kind === 'ready';
  // Phase TE: with the new view the fetch waits for the plan to settle — until then the 3D scene waits too (V-R3D-3).
  const scene3dFresh = !v2 || wxFresh;
  const viewToggle = onView ? (
    <span className="r3-toggle" role="group" aria-label="Ansicht">
      <button type="button" className={view === '2d' ? 'is-on' : undefined} aria-pressed={view === '2d'} onClick={() => onView('2d')}>2D</button>
      <button type="button" className={view === '3d' ? 'is-on' : undefined} aria-pressed={view === '3d'} onClick={() => onView('3d')}>3D</button>
    </span>
  ) : null;
  const restoreNote = restore && noteOpen ? (
    <div className="r3-restore" role="status">
      <span className="r3-restore-txt">
        <b>Zuletzt geplante Tour wiederhergestellt</b> — gespeichert auf diesem Gerät, {formatStart(restore.savedMs)}.
        {restore.startMoved ? ' Die gespeicherte Startzeit lag außerhalb der Vorhersage und steht jetzt auf „jetzt".' : ''}
        {' '}Das Wetter wird frisch geholt.
      </span>
      <button type="button" className="r3-restore-drop" onClick={restore.onDiscard}>verwerfen</button>
      <button type="button" className="r3-restore-x" aria-label="Hinweis ausblenden" onClick={() => setNoteOpen(false)}>&#10005;</button>
    </div>
  ) : null;
  const pickStart = useCallback((ms: number | null) => { setAutoStart(false); if (ms != null) setStartMs(ms); }, []);
  const distKm = (eff.meta.totalDistanceM / 1000).toFixed(1).replace('.', ',');
  const homeFn = onHome ?? onBack ?? (() => {});
  const backToPrev = onBack ?? (() => {});
  const tourName = eff.meta.name || 'Deine Tour';

  /* ===== Phase TE: new result view behind `?tourv=2` (audit/tour-ergebnis.md) ===== */
  const [tab, setTab] = useState<ResultTab>('map');
  /**
   * "Teilen" in the mobile head of the result. A tour has no link (the track lives in this browser, a GPX fits no URL —
   * a shared link would open an empty planner), so what is shared is the plan in words: name, time, distance and the
   * verdict of the fresh weather — like the report of the 3D view. Native share sheet first, the clipboard as fallback.
   */
  const [shareDone, setShareDone] = useState(false);
  const shareTour = async () => {
    if (!timing) return;
    const lines = [
      tourName,
      `${type ? `${type.label} · ` : ''}${formatStart(startMs)} → ${clock(timing.arrivalMs)} (${formatHM(timing.totalSec)})`,
      `${distKm} km${eff.meta.elevationAvailable ? ` · ${eff.meta.ascentM} hm hoch` : ''}`,
      ...(wxFresh && verdict ? [`${verdict.lead}${verdict.rest ? ` ${verdict.rest}` : ''}`] : []),
      'Wetter entlang der Route: buscosun.com/tourenplanung',
    ];
    const text = lines.join('\n');
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setShareDone(true);
      window.setTimeout(() => setShareDone(false), 2000);
    } catch { /* cancelled or refused — a cancel is a decision, not a failure */ }
  };
  const [planOpen, setPlanOpen] = useState(false);
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null);
  const v2Badges = useMemo(() => {
    if (!v2 || !wxFresh || weatherState.kind !== 'ready') return null;
    return {
      changes: weatherChanges(weatherState.samples, eff.points).length,
      betterStart: summarizeStartWindow(weatherState.meta.startWindow, START_OFFSETS_MIN, startMs, Date.now()).betterExists,
    };
  }, [v2, wxFresh, weatherState, eff.points, startMs]);
  const resultV2 = v2 && type && profile && breakCfg && timing && timingResult ? (
    <Suspense fallback={<p className="rd-status rd-status--busy" role="status">Ergebnis wird geladen …</p>}>
      <TourResultV2
        isMobile={isMobile}
        tourName={tourName}
        type={type}
        profile={profile}
        breakCfg={breakCfg}
        ebikeCfg={ebikeCfg}
        ebikeResult={ebikeResult}
        track={eff}
        loop={loop}
        direction={direction}
        startMs={startMs}
        timing={timing}
        timingResult={timingResult}
        windState={windState}
        weatherState={weatherState}
        wxFresh={wxFresh}
        planSamples={enrichedSamples}
        mapBreaks={mapBreaks}
        mapWaypoints={mapWaypoints}
        weatherMarkers={weatherMarkers}
        resultMap={resultMap}
        onResultMap={setResultMap}
        viewToggle={viewToggle}
        initialDistM={scrubDistM}
        onDist={setScrubDistM}
        onPos={handleScrubPos}
        onStart={setStartMs}
        onType={selectType}
        onProfile={setProfile}
        onBreaks={setBreakCfg}
        onEbike={setEbikeCfg}
        onDirection={flipDirection}
        onReplan={() => setWeatherRequested(false)}
        tab={tab}
        onTab={setTab}
        planOpen={planOpen}
        onPlanOpen={setPlanOpen}
        dockEl={dockEl}
      />
    </Suspense>
  ) : null;

  /* ===== Phase TN: the simple view with the simulation (audit/tourenplaner-neu.md) ===== */
  const liveView = live && !detail && type && profile && breakCfg && timing ? (
    <Suspense fallback={<p className="rd-status rd-status--busy" role="status">Deine Tour wird geladen …</p>}>
      <TourLive
        tourName={tourName}
        type={type}
        profile={profile}
        breakCfg={breakCfg}
        ebikeCfg={ebikeCfg}
        ebikeResult={ebikeResult}
        track={eff}
        loop={loop}
        direction={direction}
        startMs={startMs}
        timing={timing}
        weatherState={weatherState}
        fresh={wxFresh}
        autoStart={autoStart}
        onAutoStart={pickStart}
        mapBreaks={mapBreaks}
        mapWaypoints={mapWaypoints}
        weatherMarkers={weatherMarkers}
        onStart={pickStart}
        onType={selectType}
        onProfile={setProfile}
        onBreaks={setBreakCfg}
        onEbike={setEbikeCfg}
        onDirection={flipDirection}
        onReplan={() => setWeatherRequested(false)}
        onDetail={() => setDetail(true)}
        on3d={onView ? () => onView('3d') : undefined}
        onShare={() => { void shareTour(); }}
        shareDone={shareDone}
        onNew={backToPrev}
        onRetry={() => setAttempt((n) => n + 1)}
        savedMs={restore?.savedMs ?? null}
      />
    </Suspense>
  ) : null;
  const showLive = showResult && !in3d && liveView != null;

  /* ===== Richtungs-Umschalter / Startzeit (geteilt Desktop + Mobile) ===== */
  const directionBlock = loop ? (
    <div className="tp-block"><span className="tp-loop-badge"><IconLoop size={14} /> Rundtour erkannt — Richtung egal</span></div>
  ) : (
    <div className="tp-block">
      <div className="tp-block-head"><span className="tp-block-title">Richtung</span></div>
      <div className="tp-seg" role="group">
        <button type="button" className={`tp-seg-btn${direction === 'forward' ? ' is-active' : ''}`} onClick={() => flipDirection('forward')}>Hinweg</button>
        <button type="button" className={`tp-seg-btn${direction === 'reverse' ? ' is-active' : ''}`} onClick={() => flipDirection('reverse')}>Rückwärts</button>
      </div>
    </div>
  );

  /* ===== Konfigurations-Panels (Tempo/Richtung/Start · Pausen · E-Bike) ===== */
  const configStage = type && profile && breakCfg ? (
    <>
      <div className="rd-config-cols">
        <div className="rd-config-panel tp">
          <SpeedProfileConfig type={type} profile={profile} track={eff} onChange={setProfile} onChangeType={resetType} showHead={false} />
          {directionBlock}
          <StartTimeConfig value={startMs} onChange={setStartMs} />
        </div>
        <div className="rd-config-panel tp">
          <BreaksConfig track={eff} cfg={breakCfg} onChange={setBreakCfg} />
        </div>
      </div>
      {type.id === 'ebike' && ebikeResult && (
        <div className="rd-ebike-panel"><EbikeBatteryPanel cfg={ebikeCfg} onChange={setEbikeCfg} result={ebikeResult} /></div>
      )}
    </>
  ) : null;

  /* ===== Readout der Planung: die Zeiten laufen beim Einstellen mit, darunter die Haupt-Aktion ===== */
  const configReadout = type && profile && breakCfg ? (
    <div className="rd-readout">
      {timing && <TimeOverview timing={timing} startMs={startMs} category={type.category} />}
      <button type="button" className="rd-cta rd-cta--full" disabled={!timing} onClick={() => setWeatherRequested(true)}>
        Wetter berechnen <IconArrowRight size={17} />
      </button>
    </div>
  ) : null;

  /* ===== Tour-Kachel im Dock: was geplant wird ===== */
  const tourCard = (
    <div className="rd-tourcard">
      <span className="rd-label">Deine Tour</span>
      <strong title={tourName}>{tourName}</strong>
      <span className="rd-tourcard-meta">{distKm} km{eff.meta.elevationAvailable ? ` · ${eff.meta.ascentM} hm hoch · ${eff.meta.descentM} hm runter` : ''}</span>
    </div>
  );

  /* ===== Ergebnis-Body (T5/T7/T10) ===== */
  const resultBody = (
    <>
      <header className="rd-result-head">
        <div className="rd-result-titles">
          <span className="rd-eyebrow">Ergebnis{type ? ` · ${type.label}` : ''}</span>
          <h1 className="rd-result-title">{tourName}</h1>
          {weatherState.kind === 'ready' && verdict && (
            <p className="rd-verdict"><b>{verdict.lead}</b>{verdict.rest ? ` ${verdict.rest}` : ''}</p>
          )}
        </div>
        {timing && (
          <dl className="rd-kpis">
            <div><dt>Start</dt><dd>{formatStart(startMs)}</dd></div>
            <div><dt>Ankunft</dt><dd>{clock(timing.arrivalMs)}</dd></div>
            <div><dt>Gesamt</dt><dd>{formatHM(timing.totalSec)}</dd></div>
            <div><dt>Distanz</dt><dd>{distKm} km</dd></div>
          </dl>
        )}
      </header>

      {weatherState.kind === 'loading' && <p className="rd-status rd-status--busy" role="status">Wetter pro Punkt wird geladen …</p>}
      {weatherState.kind === 'error' && <p className="rd-note rd-note--warn"><IconWarning size={14} /> Wetter-Anreicherung fehlgeschlagen: {weatherState.message}</p>}

      <div className="rd-result-grid">
        <div className="rd-mapcol" id="rd-sec-map">
          {canTerrain && (
            <div className="rd-mapsw">
              <span className="rd-mapsw-seg" role="group" aria-label="Kartenansicht">
                <button
                  type="button"
                  className={resultMap === 'terrain' ? 'is-on' : undefined}
                  aria-pressed={resultMap === 'terrain'}
                  onClick={() => setResultMap('terrain')}
                  title="3D-Relief mit der Wetterlage auf der Strecke"
                >
                  Gelände
                </button>
                <button
                  type="button"
                  className={resultMap === 'flat' ? 'is-on' : undefined}
                  aria-pressed={resultMap === 'flat'}
                  onClick={() => setResultMap('flat')}
                  title="Flache Karte mit Pausen, Wegpunkten und Wetter-Markern"
                >
                  Karte
                </button>
              </span>
              <span className="rd-mapsw-note">
                {showTerrain
                  ? 'Relief mit der Wetterlage auf der Strecke'
                  : 'Flache Karte mit Pausen, Wegpunkten und Wetter-Markern'}
              </span>
              {/* Auf dem Handy trägt die Kopfzeile den Umschalter bereits. */}
              {!isMobile && viewToggle && (
                <span className="rd-mapsw-view" title="3D zeigt Wind, Regen und Wolkenbasis über dem Höhenprofil — Strecke und Zeit bleiben erhalten.">{viewToggle}</span>
              )}
            </div>
          )}

          {showTerrain ? (
            <Suspense fallback={<div className="rd-mapwait">Gelände wird geladen …</div>}>
              <RouteTerrainPanel
                samples={displaySamples}
                points={eff.points}
                countries={weatherState.meta.countries}
                coverage={weatherState.meta.coverage}
                terrain={eff.meta.terrain}
                markerM={scrubDistM ?? 0}
                onPickDist={handlePickDist}
                isMobile={isMobile}
              />
            </Suspense>
          ) : (
            <div className="rd-mapwrap">
              <RouteMap
                points={eff.points}
                samples={eff.samples}
                breaks={mapBreaks}
                waypoints={mapWaypoints}
                weatherSamples={weatherMarkers}
                scrubMarker={scrubPos}
              />
              {weatherState.kind === 'ready' && <QuellenOverlay meta={weatherState.meta} />}
              {weatherState.kind === 'ready' && weatherMarkers.some((m) => m.windRel) && <WindLegend />}
            </div>
          )}
        </div>

        <aside className="rd-fcpanel" id="rd-sec-wx">
          {agg.hasData && (
            <div className="rt-fc-sec">
              <span className="rd-label">Wetter · gesamte Tour</span>
              <WeatherStatGrid agg={agg} />
            </div>
          )}
          {(agg.warnings.count > 0 || agg.foehn) && (
            <div className="rt-fc-banners">
              {agg.warnings.count > 0 && <WarningBanner warnings={agg.warnings.distinct} />}
              {agg.foehn && <FoehnBanner agg={agg} />}
            </div>
          )}
          <div className="rt-fc-actions">
            <button type="button" className="rt-act rt-act-primary"><IconCalendar size={16} /> Als Event</button>
            <button type="button" className="rt-act"><IconRoute size={16} /> Tagesablauf</button>
            <button type="button" className="rt-act"><IconBookmark size={16} /> Speichern</button>
          </div>
        </aside>
      </div>

      {weatherState.kind === 'ready' && (
        <section className="rd-section rd-panel rd-wx">
          <span className="rd-label">Wetter entlang · Verlässlichkeit</span>
          <TourWeatherStrip samples={displaySamples} onPick={handlePickDist} selectedDistM={scrubDistM} />
        </section>
      )}

      {timing && weatherState.kind === 'ready' && (
        <div className="rd-section" id="rd-sec-course">
          <RouteScrubber points={eff.points} samples={displaySamples} milestones={timing.milestones} startMs={startMs} onPos={handleScrubPos} dist={scrubDistM ?? undefined} onDist={setScrubDistM} />
        </div>
      )}

      {timing && (
        <div className="rd-analysis-grid rd-analysis-grid--lr">
          <div className="rd-panel">
            <Suspense fallback={<div className="wp-wait" role="status">Kurven werden geladen …</div>}>
              <WeatherProfile samples={displaySamples} markerM={scrubDistM} onPickDist={handlePickDist} />
            </Suspense>
          </div>
          <TimeOverview timing={timing} startMs={startMs} category={type?.category ?? 'foot'} />
        </div>
      )}

      {timing && weatherState.kind === 'ready' && timingResult && (
        <div className="rd-analysis-grid rd-analysis-grid--rl" id="rd-sec-plan">
          <div className="rt-card rt-timeline">
            <span className="rd-label">Zeitplan</span>
            <Timeline milestones={timing.milestones} />
          </div>
          <div className="rt-quality-sec">
            <span className="rd-label" style={{ display: 'block', marginBottom: '0.6rem' }}>Daten-Herkunft &amp; Qualität</span>
            <QualityRow meta={weatherState.meta} result={timingResult} windState={windState} />
          </div>
        </div>
      )}

      {horizonState(timing?.arrivalMs ?? startMs) === 'far_future' && (
        <p className="rd-note rd-note--warn"><IconWarning size={14} /> Die Ankunft liegt über 14 Tage in der Zukunft — so weit reicht die Vorhersage nicht.</p>
      )}

      <div className="rd-footer"><span className="dot">●</span> Wetter, das seine Arbeit zeigt.</div>
    </>
  );

  /* ===== Body je Zustand (Mobile kombiniert Bewegungsart + Konfiguration) ===== */
  let body: ReactNode;
  if (in3d && !scene3dFresh) {
    // Phase TE: the values on hand belong to another plan — the frame stays, the scene waits (V-R3D-3).
    body = <ThreeDStandby state={{ kind: 'loading' }} onBack2d={() => onView?.('2d')} />;
  } else if (show3d && weatherState.kind === 'ready' && timing) {
    body = (
      <Suspense fallback={<p className="rd-status">3D-Ansicht wird geladen …</p>}>
        <Route3DView
          samples={displaySamples}
          points={eff.points}
          terrain={eff.meta.terrain}
          elevation={{ source: eff.meta.elevationSource, deltaM: eff.meta.elevationDeltaM }}
          meta={weatherState.meta}
          tourName={tourName}
          movementLabel={type?.label ?? null}
          startMs={startMs}
          arrivalMs={timing.arrivalMs}
          isMobile={isMobile}
          distM={scrubDistM}
          onDist={setScrubDistM}
          onPos={handleScrubPos}
          onStart={setStartMs}
          toggle={viewToggle}
        />
      </Suspense>
    );
  } else if (in3d) {
    // Rahmen bleibt stehen, die Szene wartet — kein Rückfall auf 2D.
    body = <ThreeDStandby state={weatherState} onBack2d={() => onView?.('2d')} />;
  } else if (showResult) {
    body = liveView ?? resultV2 ?? resultBody;
  } else if (isMobile) {
    body = (
      <>
        <div className="rd-label">Bewegungsart</div>
        <div className="rd-mvchips" role="radiogroup" aria-label="Bewegungsart">
          {MOVEMENT_TYPES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={typeId === m.id}
              className={`rd-mvchip${typeId === m.id ? ' is-active' : ''}`}
              onClick={() => selectType(m.id)}
            >
              {m.icon}
              <span className="rd-mvchip-name">{m.label}</span>
            </button>
          ))}
        </div>
        {configStage}
        {configReadout ?? <p className="rd-status">Wähle oben deine Bewegungsart, um die Planung zu starten.</p>}
      </>
    );
  } else if (!type) {
    body = (
      <div className="rd-deck">
        <div className="rd-dock">
          <div>
            <span className="rd-eyebrow">Bewegungsart</span>
            <h2 className="rd-h2">Wie bist du unterwegs?</h2>
            <p className="rd-p">Wähle deine Bewegungsart — danach planen wir Zeiten und holen das Wetter entlang der Tour.</p>
          </div>
          {tourCard}
        </div>
        <div className="rd-stage">
          {restoreNote}
          <MovementPicker selected={typeId} onSelect={selectType} />
        </div>
      </div>
    );
  } else {
    body = (
      <div className="rd-deck">
        <div className="rd-dock">
          <span className="rd-eyebrow">Planung</span>
          <div className="rd-config-head">
            <span className="rd-config-dot" />
            <span className="rd-config-name">{type.label}</span>
            <span className="rd-config-blurb">{type.blurb}</span>
            <button type="button" className="rd-config-change" onClick={resetType}>andere Art wählen</button>
          </div>
          {tourCard}
          {configReadout}
        </div>
        <div className="rd-stage">
          {restoreNote}
          {configStage}
        </div>
      </div>
    );
  }

  /* ===== Shell-Chrome (Topbar-Crumb / Mobile-Header / Back) je Zustand ===== */
  const crumb = in3d ? (
    <div className="rd-crumb">
      <button type="button" className="rd-back" onClick={() => onView?.('2d')}><IconChevLeft size={14} /> Ergebnis</button>
      <span className="rd-crumb-txt">· 3D-Ansicht{type ? ` · ${type.label}` : ''}</span>
    </div>
  ) : showLive ? (
    <div className="rd-crumb">
      <button type="button" className="rd-back" onClick={backToPrev}><IconChevLeft size={14} /> Neue Strecke</button>
      <span className="rd-crumb-txt">· {tourName}</span>
    </div>
  ) : live && detail && showResult ? (
    <div className="rd-crumb">
      <button type="button" className="rd-back" onClick={() => setDetail(false)}><IconChevLeft size={14} /> Zur Simulation</button>
      <span className="rd-crumb-txt">· Ausführliche Ansicht</span>
    </div>
  ) : showResult ? (
    <div className="rd-crumb">
      <button type="button" className="rd-back" onClick={() => setWeatherRequested(false)}><IconChevLeft size={14} /> Planung anpassen</button>
      <span className="rd-crumb-txt">· Ergebnis{type ? ` · ${type.label}` : ''}</span>
    </div>
  ) : (
    <div className="rd-crumb">
      <button type="button" className="rd-back" onClick={type ? resetType : backToPrev}>
        <IconChevLeft size={14} /> {type ? 'Zurück' : (fileLabel ? 'Andere Strecke' : 'Zurück')}
      </button>
      <span className="rd-crumb-txt">· {tourName}</span>
    </div>
  );

  const mobileHeader = in3d ? (
    <>
      <button type="button" className="rd-m-back" onClick={() => onView?.('2d')} aria-label="Zurück zum Ergebnis"><IconChevLeft /></button>
      <div className="rd-m-htext">
        <div className="rd-m-eyebrow">3D-Ansicht{type ? ` · ${type.label}` : ''}</div>
        <div className="rd-m-title">{tourName}</div>
      </div>
      {viewToggle}
    </>
  ) : showLive || (live && detail && showResult) ? (
    <>
      <button type="button" className="rd-m-back" onClick={showLive ? backToPrev : () => setDetail(false)} aria-label={showLive ? 'Neue Strecke' : 'Zur Simulation'}><IconChevLeft /></button>
      <div className="rd-m-htext"><div className="rd-m-title">{showLive ? 'Wetter deiner Tour' : tourName}</div></div>
      {!showLive && (
        <button type="button" className="te-m-plan" onClick={() => setPlanOpen(true)} aria-haspopup="dialog" aria-label="Plan ändern" title="Plan ändern">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></svg>
        </button>
      )}
    </>
  ) : showResult && resultV2 && timing ? (
    // Like the mobile views of the other features: the buscosun mark on the left (home), the subject in the middle, one
    // actions on the right: the plan and "Teilen" (the plan in words — a tour has no link, see `shareTour`).
    // The way back to the detailed planning is the link inside the plan sheet.
    <>
      <button type="button" className="te-m-brand" onClick={homeFn} aria-label="Zur Startseite"><img src="/buscosun-mark.svg" width={22} height={22} alt="" /></button>
      <div className="rd-m-htext te-m-htext">
        <div className="rd-m-title">{tourName}</div>
        <div className="te-m-sub">{type ? `${type.label} · ` : ''}{formatStart(startMs)} → {clock(timing.arrivalMs)}</div>
      </div>
      <button type="button" className="te-m-plan" onClick={() => setPlanOpen(true)} aria-haspopup="dialog" aria-label="Plan ändern" title="Plan ändern">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></svg>
      </button>
      <button type="button" className="te-m-plan te-m-share" onClick={() => { void shareTour(); }} aria-label={shareDone ? 'Tour in die Zwischenablage kopiert' : 'Tour teilen'} title="Tour teilen">
        {shareDone ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        ) : (
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="15" cy="4.5" r="2.2" /><circle cx="5" cy="10" r="2.2" /><circle cx="15" cy="15.5" r="2.2" />
            <line x1="6.95" y1="8.95" x2="13.05" y2="5.55" /><line x1="6.95" y1="11.05" x2="13.05" y2="14.45" />
          </svg>
        )}
      </button>
    </>
  ) : showResult ? (
    <>
      <button type="button" className="rd-m-back" onClick={() => setWeatherRequested(false)} aria-label="Planung anpassen"><IconChevLeft /></button>
      <div className="rd-m-htext">
        <div className="rd-m-eyebrow">Ergebnis{type ? ` · ${type.label}` : ''}</div>
        <div className="rd-m-title">{tourName}</div>
      </div>
      {viewToggle}
    </>
  ) : (
    <>
      <button type="button" className="rd-m-back" onClick={backToPrev} aria-label="Zurück"><IconChevLeft /></button>
      <div className="rd-m-htext">
        <div className="rd-m-eyebrow">Schritt {type ? 3 : 2} von 4</div>
        <div className="rd-m-title">{type ? 'Planung' : 'Bewegungsart'}</div>
      </div>
    </>
  );

  // Desktop/Tablet: Bewegungsart und Planung sind Dock + Bühne, der Wiederherstellungs-Hinweis sitzt in der Bühne.
  const deckScreen = !isMobile && !showResult;
  return (
    <RouteDeckShell
      isMobile={isMobile}
      onHome={homeFn}
      onOpenFeature={onOpenFeature}
      crumb={crumb}
      right={showResult ? <DeckLive /> : undefined}
      mobileHeader={mobileHeader}
      flush={showLive}
      contentClass={showLive ? 'rd-content--deck' : showResult ? 'rd-content--result' : deckScreen ? 'rd-content--deck' : undefined}
      step={showLive || (live && detail && showResult) ? undefined : isMobile && showResult && resultV2 && !in3d ? undefined : showResult ? 3 : type ? 2 : 1}
      mobileBar={showLive ? undefined : showResult && !in3d && resultV2 ? (
        <>
          <div ref={setDockEl} className="te-m-dock" />
          <DeckTabBar items={RESULT_TABS} active={tab} onSelect={(id) => setTab(id as ResultTab)} badges={{ chg: v2Badges?.changes ? String(v2Badges.changes) : undefined, start: v2Badges?.betterStart ? 'dot' : undefined }} />
        </>
      ) : showResult && !in3d && weatherState.kind === 'ready' && timing ? <DeckSectionBar items={RESULT_SECTIONS} /> : undefined}
    >
      {!deckScreen && !showLive && restoreNote}
      {body}
    </RouteDeckShell>
  );
}

/** Abschnitte des mobilen Ergebnisses (Bottom-Bar). Die Ids stehen im Ergebnis-Body. */
const RESULT_SECTIONS: readonly DeckBarItem[] = [
  { id: 'rd-sec-map', label: 'Karte', icon: <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 7 9 4zM9 4v13M15 7v12.5" /> },
  { id: 'rd-sec-wx', label: 'Wetter', icon: <path d="M7 18a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 9.2 4.5 4.5 0 0 1 17 18H7z" /> },
  { id: 'rd-sec-course', label: 'Verlauf', icon: <path d="M3 18c3 0 4-9 7-9s3 6 6 6 3-8 5-8" /> },
  { id: 'rd-sec-plan', label: 'Zeitplan', icon: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></> },
];

/**
 * Wartefeld INNERHALB der 3D-Ansicht (V-R3D-3). Es trägt bewusst keine
 * Wetterwerte: während der Neuberechnung gilt der alte Stand für die neue
 * Startzeit nicht mehr, und ein stehengelassenes Bild wäre eine Falschaussage.
 */
function ThreeDStandby({ state, onBack2d }: { state: WeatherState; onBack2d: () => void }) {
  const error = state.kind === 'error' ? state.message : null;
  return (
    <div className="r3-standby">
      <div className="r3-standby-card">
        <span className="r3-standby-eyebrow">3D-Ansicht</span>
        {error ? (
          <>
            <p className="r3-standby-title">Das Wetter konnte nicht geladen werden.</p>
            <p className="r3-standby-sub">{error}</p>
            <button type="button" className="r3-standby-btn" onClick={onBack2d}>Zum 2D-Ergebnis</button>
          </>
        ) : state.kind === 'loading' ? (
          <>
            <p className="r3-standby-title">Wetter entlang der Route wird gerechnet …</p>
            <p className="r3-standby-sub">Die Ansicht bleibt offen — sobald die Werte da sind, zeichnen wir sie an derselben Stelle.</p>
            <span className="r3-standby-bar" aria-hidden="true" />
          </>
        ) : (
          <>
            <p className="r3-standby-title">Die 3D-Ansicht braucht das berechnete Wetter.</p>
            <button type="button" className="r3-standby-btn" onClick={onBack2d}>Zum 2D-Ergebnis</button>
          </>
        )}
      </div>
    </div>
  );
}
