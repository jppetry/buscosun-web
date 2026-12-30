/**
 * Phase TN (`audit/tourenplaner-neu.md`) — the simple result: the tour as a small simulation, three large values, a coloured
 * time line, the three things that matter and the best start. Every further quantity of buscosun Fusion sits one tap below.
 *
 * Own chunk. State and weather stay in `TourView.tsx`; this file only shows them. While the plan on screen has no fresh values
 * (`fresh` = false) the old picture is veiled and says so — it never stands as the forecast for the new start (V-R3D-3).
 */
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { MapBreak, WeatherMarker } from './RouteMap';
import { PlanControls } from './tourPlanControls';
import type { MovementId, MovementType } from './movementTypes';
import type { SpeedProfile } from './speedModel';
import type { BreakConfig } from './breaks';
import type { EbikeConfig, EbikeResult } from './ebikeBattery';
import type { SampleETA, TourTiming } from './tourTiming';
import type { TourTrack } from './tourTrack';
import type { WeatherState } from './tourResultParts';
import type { EnrichmentMeta } from '../pointForecast/weatherEnrichment';
import { computeWeatherAggregate, type AggregatedWarning } from './weatherAggregate';
import { daylightCheck, sunriseNear, sunsetNear, type DaylightCheck } from './daylight';
import { confidenceWord, flagNotes, TOUR_WET_MMH, tourStand } from './tourResultModel';
import { RouteDetails, RouteElevation, RouteStats } from './RouteSummary';
import { kindFor, modeOf, TOUR_MODES, type TourMode } from './tourMode';
import { ModeIcon } from './tourModeIcons';
import { COLOR, rgb, SIM_SECONDS, SIM_STEPS, TourSim, type SimStep, type SimTour } from './tourSim';
import {
  bandText, bestPerDay, bestStart, buildSteps, dayInText, dayName, de, durText, factsOf, feelWord, fromWord, height, hm, levelRuns, nb, packingList, PARAMS, pointsOf,
  rateStart, sameDay, sentenceOf, START_WORD, stepAt, tableRows, tileText, windWord,
  type Facts, type LivePoint, type LiveStep, type ParamDef, type ParamGroup, type PointKind, type StartRating,
} from './tourLiveModel';
import './tourLive.css';

const RouteMap = lazy(() => import('./RouteMap'));

type Direction = 'forward' | 'reverse';

export interface TourLiveProps {
  tourName: string;
  type: MovementType;
  profile: SpeedProfile;
  breakCfg: BreakConfig;
  ebikeCfg: EbikeConfig;
  ebikeResult: EbikeResult | null;
  track: TourTrack;
  loop: boolean;
  direction: Direction;
  startMs: number;
  timing: TourTiming;
  weatherState: WeatherState;
  /** The values on hand were fetched for exactly this plan. */
  fresh: boolean;
  /** Nobody chose a start yet: this view picks the best one and reports it once. */
  autoStart: boolean;
  onAutoStart: (ms: number | null) => void;
  mapBreaks: MapBreak[];
  mapWaypoints: Array<{ lat: number; lon: number }>;
  weatherMarkers: WeatherMarker[];
  onStart: (ms: number) => void;
  onType: (id: MovementId) => void;
  onProfile: (p: SpeedProfile) => void;
  onBreaks: (c: BreakConfig) => void;
  onEbike: (c: EbikeConfig) => void;
  onDirection: (d: Direction) => void;
  /** Back to the detailed planning (four steps). */
  onReplan: () => void;
  /** The detailed result of phase TE. */
  onDetail: () => void;
  on3d?: () => void;
  onShare: () => void;
  shareDone: boolean;
  onNew: () => void;
  onRetry: () => void;
  /** Set when the tour came from the device storage. */
  savedMs?: number | null;
}

/* ============================ icons ============================ */

const Ic = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICON: Record<PointKind | 'warnung' | 'wolke', ReactNode> = {
  wind: <Ic><path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7" /></Ic>,
  regen: <Ic><path d="M12 3.5c3.500 4.500 5.500 7.300 5.500 10.200a5.500 5.500 0 0 1-11 0c0-2.900 2-5.700 5.500-10.200Z" /></Ic>,
  schnee: <Ic><path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500" /></Ic>,
  kalt: <Ic><path d="M10 14.500V5.500a2.500 2.500 0 0 1 5 0v9a4.300 4.300 0 1 1-5 0ZM12.500 11v6" /></Ic>,
  heiss: <Ic><path d="M10 14.500V5.500a2.500 2.500 0 0 1 5 0v9a4.300 4.300 0 1 1-5 0ZM12.500 7v10" /></Ic>,
  nacht: <Ic><path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z" /></Ic>,
  akku: <Ic><path d="M3 8h15v8H3zM21 11v2M6.500 11v2" /></Ic>,
  sonne: <Ic><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400" /></Ic>,
  licht: <Ic><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400" /></Ic>,
  wolke: <Ic><path d="M7 18.500a4 4 0 0 1 .300-8 5.500 5.500 0 0 1 10.600 1.200A3.500 3.500 0 0 1 17.500 18.500Z" /></Ic>,
  foehn: <Ic><path d="M3 19 9.500 8l4 6.500L16 10l5 9ZM14 4h6M17 7h4" /></Ic>,
  gut: <Ic><path d="M5 12.500l4.500 4.500L19 7.500" /></Ic>,
  warnung: <Ic><path d="M12 4 2.500 20h19ZM12 10v4.500M12 17.300v.2" /></Ic>,
};

function DayIcon({ f }: { f: Facts }) {
  const cloud = f.cloud ?? 50, wet = f.wet > 0;
  return (
    <svg viewBox="4 4 58 58" aria-hidden="true">
      {!wet && cloud < 88 && <circle cx="42" cy="20" r="11" fill="#F6BE3B" />}
      {(wet || cloud >= 30) && <path d="M17 45a10 10 0 0 1 .8-20 15 15 0 0 1 29-1.500A11 11 0 0 1 47 45Z" fill="#fff" stroke="#9FB0B8" strokeWidth="2" />}
      {f.snowAt >= 0
        ? [22, 33, 44].map((x, i) => <circle key={x} cx={x} cy={53 + (i % 2) * 5} r="3" fill="#8C80C8" />)
        : wet && [22, 32, 42].map((x, i) => <path key={x} d={`M${x} ${50 + (i % 2) * 3}l-3 7`} stroke="#2F7FC1" strokeWidth="3.5" strokeLinecap="round" />)}
    </svg>
  );
}

/* ============================ the tour the view shows ============================ */

/** Everything that belongs to one set of values; kept while the next one is on its way. */
interface Shown {
  steps: LiveStep[]; facts: Facts; points: LivePoint[]; light: DaylightCheck; warnings: AggregatedWarning[];
  meta: EnrichmentMeta; samples: SampleETA[]; track: TourTrack; timing: TourTiming; mode: TourMode;
  ratings: StartRating[]; sim: SimTour; sentence: string;
}

const LEVEL_COLOR = ['#6DAE82', '#EDB548', '#CF5733'] as const;
const NO_DATA = '#B9B7AE';
const levelColor = (l: LiveStep['level']) => (l == null ? NO_DATA : LEVEL_COLOR[l]);

function simOf(steps: LiveStep[], track: TourTrack, mode: TourMode, top: number | null): SimTour {
  const last = steps[steps.length - 1];
  // heights at equal distances, from the full track
  const pts = track.points, len = pts[pts.length - 1]?.dist || 1, n = 420, heights: number[] = [];
  let j = 0, prev = pts.find((p) => Number.isFinite(p.ele))?.ele ?? 0;
  for (let i = 0; i <= n; i++) {
    const d = (len * i) / n;
    while (j < pts.length - 2 && pts[j + 1].dist < d) j++;
    const a = pts[j], b = pts[Math.min(j + 1, pts.length - 1)];
    const e = a.ele + (b.ele - a.ele) * (b.dist > a.dist ? Math.max(0, Math.min(1, (d - a.dist) / (b.dist - a.dist))) : 0);
    prev = Number.isFinite(e) ? e : prev;
    heights.push(prev);
  }
  // the sun of the start day, half way along the route
  const mid = steps[steps.length >> 1], noon = new Date(steps[0].at);
  noon.setHours(12, 0, 0, 0);
  const rise = sunriseNear(noon.getTime(), mid.lat, mid.lon), set = sunsetNear(noon.getTime(), mid.lat, mid.lon), DAY = 86_400_000;
  const dayAt = (t: number) => {
    if (rise == null || set == null || set <= rise) return 0.5;
    let x = (((t - rise) % DAY) + DAY) % DAY;
    if (x > DAY - 3_600_000) x -= DAY;
    return x / (set - rise);
  };
  const out: SimStep[] = [];
  let lo = 0;
  for (let k = 0; k <= SIM_STEPS; k++) {
    const f = k / SIM_STEPS;
    while (lo < steps.length - 2 && steps[lo + 1].f < f) lo++;
    const a = steps[lo], b = steps[Math.min(lo + 1, steps.length - 1)];
    const t = b.f > a.f ? Math.max(0, Math.min(1, (f - a.f) / (b.f - a.f))) : 0, near = t < 0.5 ? a : b;
    const v = (get: (s: LiveStep) => number | null, none: number) => { const x = get(a), y = get(b); return x == null ? y ?? none : y == null ? x : x + (y - x) * t; };
    out.push({
      gust: v((s) => s.gust ?? s.wind, 0), rain: v((s) => (s.rain != null && s.rain < TOUR_WET_MMH ? 0 : s.rain), 0), // „Trocken“ draws no drop
       cloud: v((s) => s.cloud, 50), feel: v((s) => s.feel ?? s.temp, 10), temp: v((s) => s.temp, 10),
      light: Math.max(0, Math.min(1, (v((s) => s.sunAlt, 0) + 6) / 9)), day: dayAt(a.at + (b.at - a.at) * t), snow: near.snow, rel: near.rel,
    });
  }
  const short = (s: string) => (s.length > 20 ? `${s.slice(0, 19)}…` : s);
  const signs: SimTour['signs'] = [[1, Number.isFinite(last.ele) ? `Ziel  ${height(last.ele)}` : 'Ziel'], [0, 'Start']];
  for (const w of track.waypoints) if (w.name?.trim()) signs.push([w.dist / len, short(w.name.trim())]);
  if (top != null) signs.push([steps[top].f, height(steps[top].ele)]);
  return { mode, heights, steps: out, signs };
}

function shownOf(p: TourLiveProps, samples: SampleETA[], meta: EnrichmentMeta): Shown {
  const mode = modeOf(p.type.id), steps = buildSteps(samples, p.track.points, mode), facts = factsOf(steps);
  const light = daylightCheck(p.timing, samples);
  const e = p.ebikeResult, empty = p.type.id === 'ebike' && e && !e.reachesEnd ? e.emptyAtDist ?? null : null;
  let top: number | null = null;
  steps.forEach((s, i) => { if (Number.isFinite(s.ele) && s.f > 0.06 && s.f < 0.94 && (top == null || s.ele > steps[top].ele)) top = i; });
  if (top != null && steps[top].ele - Math.min(...steps.filter((s) => Number.isFinite(s.ele)).map((s) => s.ele)) < 80) top = null;
  return {
    steps, facts, light, meta, samples, mode, track: p.track, timing: p.timing,
    points: pointsOf({ steps, facts, mode, daylight: light, batteryEmptyM: empty }),
    warnings: computeWeatherAggregate(samples).warnings.distinct,
    ratings: meta.startSeries.map((s) => rateStart(s, steps, mode)),
    sim: simOf(steps, p.track, mode, top), sentence: sentenceOf(steps, facts),
  };
}

/* ============================ view ============================ */

const calmMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** A hazard is announced from just before its place until this share of the route after it. */
const CAPTION_BEFORE = 0.012, CAPTION_AFTER = 0.085;

export default function TourLive(p: TourLiveProps) {
  const { weatherState: ws, fresh, autoStart, onAutoStart } = p;
  // the last complete set of values stays (veiled) while a new one is on its way
  const held = useRef<Shown | null>(null);
  const now = useMemo(() => {
    if (ws.kind === 'ready' && fresh && ws.samples.length) held.current = shownOf(p, ws.samples, ws.meta);
    return held.current;
    // `ws` is a new object per result; the plan it belongs to is the one on screen while `fresh`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws, fresh, p.ebikeResult, p.type]);

  const best = useMemo(() => (now ? bestStart(now.ratings) : null), [now]);
  useEffect(() => {
    if (!autoStart || !fresh || !now) return;
    onAutoStart(best ? best.startMs : null);
  }, [autoStart, fresh, now, best, onAutoStart]);

  if (!now || autoStart) {
    const failed = ws.kind === 'error';
    return (
      <div className="tl"><div className="tl-wait" role="status">
        {failed ? (
          <>
            <h1>Das Wetter konnte nicht geladen werden</h1>
            <p>Prüfe deine Verbindung und versuche es noch einmal.</p>
            <div className="tl-row"><button type="button" className="tl-b" onClick={p.onRetry}>Noch einmal versuchen</button><button type="button" className="tl-b is-light" onClick={p.onNew}>Neue Strecke</button></div>
          </>
        ) : (
          <>
            <WaitScene mode={modeOf(p.type.id)} track={p.track} />
            <h1>Wir gehen deine Tour schon einmal ab</h1>
            <p>Wetter für jeden Abschnitt und die nächsten drei Tage</p>
          </>
        )}
      </div></div>
    );
  }
  return <Live {...p} now={now} best={best} />;
}

/** While the forecast loads: the figure walks under a plain sky, without any weather in it. */
function WaitScene({ mode, track }: { mode: TourMode; track: TourTrack }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const sim = new TourSim(c), calm = calmMotion();
    const e = track.points.filter((q) => Number.isFinite(q.ele)), n = 420;
    const plain: SimStep = { gust: 0, rain: 0, cloud: 40, feel: 14, temp: 14, light: 1, day: 0.4, snow: false, rel: null };
    sim.setTour({ mode, heights: Array.from({ length: n + 1 }, (_, i) => e[Math.round((i / n) * (e.length - 1))]?.ele ?? 0), steps: Array.from({ length: SIM_STEPS + 1 }, () => plain), signs: [] });
    let raf = 0, last = 0, pos = 0;
    const tick = (t: number) => {
      if (!calm) raf = requestAnimationFrame(tick);
      if (document.hidden || (!calm && t - last < 30)) return;
      const dt = calm ? 0 : Math.min(0.07, (t - last) / 1000);
      last = t;
      pos = (pos + dt / SIM_SECONDS[mode]) % 1;
      sim.draw(pos, dt, true);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, track]);
  return <canvas ref={ref} className="tl-waitsim" aria-hidden="true" />;
}

function Live(p: TourLiveProps & { now: Shown; best: StartRating | null }) {
  const { now, fresh, best } = p;
  const { steps, points } = now;
  const busy = !fresh, failed = p.weatherState.kind === 'error';
  const [stage, setStage] = useState<'sim' | 'map'>('sim');
  const [playing, setPlaying] = useState(() => !calmMotion());
  const [idx, setIdx] = useState(0);
  const [ended, setEnded] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const pos = useRef(0), dirty = useRef(true), knob = useRef<((f: number) => void) | null>(null);
  const playRef = useRef(playing);
  playRef.current = playing && !busy && !adjust;
  const stageRef = useRef<HTMLElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null), topRef = useRef<HTMLDivElement | null>(null);

  const go = useCallback((f: number) => {
    pos.current = Math.max(0, Math.min(1, f));
    dirty.current = true;
    knob.current?.(pos.current);
    setIdx(stepAt(steps, pos.current));
    setEnded(pos.current >= 0.995);
  }, [steps]);
  const jump = useCallback((f: number) => { setPlaying(false); go(f); }, [go]);

  // a new set of values starts at the beginning again
  const firstSet = useRef(true);
  useEffect(() => {
    if (firstSet.current) { firstSet.current = false; return; }
    go(0);
    if (!calmMotion()) setPlaying(true);
  }, [now, go]);

  const near = useMemo(() => {
    const f = steps[Math.min(idx, steps.length - 1)].f;
    return points.find((q) => q.at != null && f >= steps[q.at].f - CAPTION_BEFORE && f < steps[q.at].f + CAPTION_AFTER)
      ?? (f > 0.97 ? points.find((q) => q.at != null && steps[q.at].f > 0.96) : undefined) ?? null;
  }, [idx, steps, points]);
  const slow = useRef(false);
  slow.current = near != null;

  // the simulation: runs only while the stage is on screen
  useEffect(() => {
    const c = canvas.current, box = stageRef.current;
    if (!c || !box) return;
    const sim = new TourSim(c), calm = calmMotion(), secs = SIM_SECONDS[now.mode];
    sim.setTour(now.sim);
    dirty.current = true;
    let raf = 0, last = 0, seen = true;
    const tick = (t: number) => {
      raf = seen ? requestAnimationFrame(tick) : 0;
      if (document.hidden || t - last < 30) return;
      const dt = Math.min(0.07, (t - last) / 1000), run = playRef.current;
      last = t;
      if (run) {
        pos.current = Math.min(1, pos.current + (dt / secs) * (slow.current ? 0.55 : 1));
        knob.current?.(pos.current);
        const i = stepAt(now.steps, pos.current);
        setIdx((v) => (v === i ? v : i));
        if (pos.current >= 1) { setPlaying(false); setEnded(true); }
        dirty.current = true;
      }
      if (stage === 'map' || (calm && !dirty.current)) return;
      dirty.current = false;
      sim.draw(pos.current, calm ? 0 : dt, run);
    };
    const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const io = new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; if (seen) start(); });
    const ro = new ResizeObserver(() => { dirty.current = true; });
    io.observe(box);
    ro.observe(box);
    start();
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
  }, [now, stage]);

  const play = () => { if (!playing && pos.current >= 0.995) go(0); setEnded(false); setPlaying((v) => !v); };
  const drag = useRef<[number, number, number] | null>(null);
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => { drag.current = [e.clientX, pos.current, e.pointerId]; };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d[2] !== e.pointerId || Math.abs(e.clientX - d[0]) < 6) return;
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    jump(d[1] - ((e.clientX - d[0]) / (p.type.category === 'bike' ? 5200 : 2900)) * 2.2);
  };
  const onUp = () => { drag.current = null; };

  const toPoint = useCallback((q: LivePoint) => {
    if (q.at == null) return;
    jump(steps[q.at].f);
    topRef.current?.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'start' });
  }, [jump, steps]);

  const s = steps[Math.min(idx, steps.length - 1)];
  const place = s.i === 0 ? 'Start' : s.i === steps.length - 1 ? 'Am Ziel' : `Kilometer ${de(s.dist / 1000, 1)}`;
  const segments = useMemo(() => {
    const pts = now.track.points, len = pts[pts.length - 1]?.dist || 1;
    const at = (f: number): [number, number] => {
      const d = f * len;
      let j = 1;
      while (j < pts.length - 1 && pts[j].dist < d) j++;
      const a = pts[j - 1], b = pts[j], t = b.dist > a.dist ? Math.max(0, Math.min(1, (d - a.dist) / (b.dist - a.dist))) : 0;
      return [a.lon + (b.lon - a.lon) * t, a.lat + (b.lat - a.lat) * t];
    };
    return levelRuns(steps).map((r) => ({
      color: levelColor(r.level),
      coords: [at(r.from), ...pts.filter((q) => q.dist > r.from * len && q.dist < r.to * len).map((q): [number, number] => [q.lon, q.lat]), at(r.to)],
    }));
  }, [now, steps]);
  const mePos = useMemo(() => ({ lat: s.lat, lon: s.lon }), [s.lat, s.lon]);
  const startWord = `${dayInText(p.startMs, Date.now())}, ${hm(p.startMs)} Uhr`;

  return (
    <div className={`tl${busy ? ' is-busy' : ''}`} ref={topRef}>
      <Warnings list={now.warnings} track={now.track} />
      <header className="tl-head">
        <div>
          <p>{nb(`${p.tourName}, ${startWord}`)}</p>
          <h1>{busy ? (failed ? 'Das Wetter konnte nicht geladen werden' : 'Wird neu berechnet') : nb(now.sentence)}</h1>
        </div>
        <button type="button" className="tl-b is-light tl-adj" aria-label="Tour anpassen" aria-haspopup="dialog" onClick={() => setAdjust(true)}>
          <Ic><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></Ic><span>Anpassen</span>
        </button>
      </header>
      {failed && <p className="tl-retry"><button type="button" className="tl-b" onClick={p.onRetry}>Noch einmal versuchen</button></p>}

      <div className="tl-now" aria-busy={busy}>
        <section className="tl-stage" ref={stageRef} aria-label="Simulation der Tour">
          <canvas ref={canvas} className="tl-sim" aria-hidden="true" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
          {stage === 'map' && (
            <div className="tl-map">
              <Suspense fallback={<p className="tl-mapwait" role="status">Karte wird geladen …</p>}>
                <RouteMap points={now.track.points} samples={now.track.samples} breaks={p.mapBreaks} waypoints={p.mapWaypoints} weatherSamples={p.weatherMarkers} segments={segments} scrubMarker={mePos}
                  onPickPoint={(m) => jump(m / (now.track.points[now.track.points.length - 1]?.dist || 1))} />
              </Suspense>
            </div>
          )}
          <div className="tl-clk"><b>{hm(s.at)}</b><span>{nb(Number.isFinite(s.ele) ? `${place}, ${height(s.ele)}` : place)}</span></div>
          <div className="tl-seg tl-sw" role="group" aria-label="Ansicht">
            <button type="button" aria-pressed={stage === 'sim'} onClick={() => setStage('sim')}>Tour</button>
            <button type="button" aria-pressed={stage === 'map'} onClick={() => setStage('map')}>Karte</button>
          </div>
          <div className={`tl-cap${near && stage === 'sim' ? ' is-on' : ''}`} role="status">
            {near && <><i className={`tl-hz l${near.level}`}>{ICON[near.kind]}</i><span><b>{nb(near.title)}</b>{nb(near.text)}</span></>}
          </div>
          <button type="button" className="tl-play" onClick={play} aria-label={playing ? 'Anhalten' : ended ? 'Noch einmal abspielen' : 'Tour abspielen'}>
            {playing ? <Ic><path d="M8 5v14M16 5v14" strokeWidth="3.5" /></Ic> : ended ? <Ic><path d="M5 12a7 7 0 1 0 2.500-5.300M7 3v4.200h4.200" /></Ic> : <Ic><path d="M8 5l11 7-11 7Z" fill="currentColor" /></Ic>}
          </button>
        </section>
        <Values s={s} />
        <TimeLine steps={steps} track={now.track} points={points} idx={idx} onGo={jump} onPoint={toPoint} bind={knob} pos={pos} />
        <TopThree points={points} onPoint={toPoint} />
      </div>

      <div className="tl-res">
        <Starts ratings={now.ratings} best={best} startMs={p.startMs} onStart={p.onStart} />
        <div className="tl-more">
          <Fold title={`Alle ${PARAMS.length} Wetterwerte von buscosun Fusion`}><AllValues steps={steps} idx={idx} busy={busy} meta={now.meta} /></Fold>
          <Fold title="Packliste"><ul className="tl-bag">{packingList(steps, now.facts, now.mode, now.timing, now.light).map((x) => <li key={x}>{x}</li>)}</ul></Fold>
          <Fold title="Strecke"><RouteStats track={now.track} /><RouteElevation track={now.track} /><RouteDetails track={now.track} /></Fold>
        </div>
        <div className="tl-acts">
          {p.on3d && <button type="button" className="tl-b is-light" onClick={p.on3d}>3D-Karte</button>}
          <button type="button" className="tl-b is-light" onClick={p.onDetail}>Ausführliche Ansicht</button>
          <button type="button" className="tl-b is-light" onClick={p.onShare}>{p.shareDone ? 'In die Zwischenablage kopiert' : 'Teilen'}</button>
          <button type="button" className="tl-b is-light" onClick={p.onNew}>Neue Strecke</button>
        </div>
        <Source meta={now.meta} savedMs={p.savedMs ?? null} />
      </div>
      {adjust && <Adjust {...p} onClose={() => setAdjust(false)} />}
    </div>
  );
}

/* ============================ official warnings ============================ */

/** Verbatim and first. Nothing of the wording is shortened or changed. */
function Warnings({ list, track }: { list: AggregatedWarning[]; track: TourTrack }) {
  if (!list.length) return null;
  const all = track.points[track.points.length - 1]?.dist ?? 0;
  const when = (ms: number) => `${new Date(ms).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })} ${hm(ms)} Uhr`;
  return (
    <section className="tl-warn" aria-label="Amtliche Warnungen">
      {list.map((w) => (
        <details key={w.alertId} open={w.level >= 3}>
          <summary><i>{ICON.warnung}</i><span><b>{w.headline || w.event}</b><small>Deutscher Wetterdienst, Stufe {w.level}, gültig bis {when(w.expiresMs)}</small></span></summary>
          <div>
            {w.description && <p>{w.description}</p>}
            <p className="tl-tip">Gültig von {when(w.onsetMs)} bis {when(w.expiresMs)}. {w.lastDistM - w.firstDistM > all * 0.98 ? 'Betrifft die ganze Tour.' : `Betrifft deine Tour von Kilometer ${de(w.firstDistM / 1000, 1)} bis ${de(w.lastDistM / 1000, 1)}.`}</p>
          </div>
        </details>
      ))}
    </section>
  );
}

/* ============================ three values ============================ */

const Values = memo(function Values({ s }: { s: LiveStep }) {
  const g = s.gust ?? s.wind, word = g == null ? '' : windWord(g), feel = s.feel ?? s.temp;
  const tc = feel == null ? null : COLOR.temp(feel), dark = tc ? tc[0] * 0.3 + tc[1] * 0.59 + tc[2] * 0.11 > 135 : true;
  const wet = s.rain != null && s.rain >= TOUR_WET_MMH;
  const kind: PointKind | 'wolke' = s.snow ? 'schnee' : wet ? 'regen' : s.dark ? 'nacht' : (s.cloud ?? 0) > 45 ? 'wolke' : 'licht';
  return (
    <section className="tl-vals" aria-label="Wetter an dieser Stelle">
      <div>
        <svg viewBox="-32 -32 64 64" aria-hidden="true">
          <circle r="31" fill={g == null ? '#E4DFCF' : rgb(COLOR.wind(g), 0.2)} />
          {g != null && s.rel != null && <g transform={`rotate(${s.rel.toFixed(0)})`}><path d="M0-25V-10m-8-5L0-6.500l8-8.500" fill="none" stroke={rgb(COLOR.wind(g))} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /></g>}
          <path d="M0 2 6 16 0 12.500-6 16Z" fill="#143C2E" />
        </svg>
        <b>{g == null ? 'Wind' : word[0].toUpperCase() + word.slice(1)}</b>
        <span>{g == null ? 'keine Daten' : nb(`${s.rel != null ? `von ${fromWord(s.rel)}, ` : ''}${s.gust != null ? 'Böen' : 'Wind'} ${de(g)} km/h`)}</span>
      </div>
      <div>
        <i style={tc ? { background: rgb(tc), color: dark ? '#152A2C' : '#fff' } : undefined}>{feel == null ? '–' : `${de(feel)}°`}</i>
        <b>{feel == null ? 'Temperatur' : feelWord(feel)}</b>
        <span>{feel == null ? 'keine Daten' : nb(s.feel != null && s.temp != null ? `gefühlt, Luft ${de(s.temp)} °C` : 'Lufttemperatur')}</span>
      </div>
      <div>
        <i style={{ background: s.snow ? '#8C80C8' : wet ? rgb(COLOR.rain(Math.max(0.5, s.rain!))) : '#E9E1CB', color: wet ? '#fff' : '#5A5A4E' }}>{s.rain == null ? '–' : ICON[kind]}</i>
        <b>{s.rain == null ? 'Regen' : s.snow ? 'Schnee' : s.rain >= 2 ? 'Starker Regen' : s.rain >= 0.5 ? 'Regen' : wet ? 'Leichter Regen' : 'Trocken'}</b>
        <span>{s.rain == null ? 'keine Daten' : wet ? nb(`${de(s.rain, 1)} mm pro Stunde`) : s.dark ? 'und dunkel' : s.cloud == null ? '' : s.cloud > 85 ? 'und bedeckt' : s.cloud > 45 ? 'und wolkig' : 'und sonnig'}</span>
      </div>
    </section>
  );
});

/* ============================ time line ============================ */

const TL_H = 116, TL_X = 20;
const TimeLine = memo(function TimeLine({ steps, track, points, idx, onGo, onPoint, bind, pos }: {
  steps: LiveStep[]; track: TourTrack; points: LivePoint[]; idx: number; onGo: (f: number) => void; onPoint: (p: LivePoint) => void;
  bind: { current: ((f: number) => void) | null }; pos: { current: number };
}) {
  const box = useRef<HTMLDivElement | null>(null), knob = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const g = useMemo(() => {
    const all = track.points, len = all[all.length - 1]?.dist || 1, n = 240, prof: Array<[number, number]> = [];
    let j = 0;
    for (let i = 0; i <= n; i++) { const d = (len * i) / n; while (j < all.length - 1 && all[j].dist < d) j++; prof.push([i / n, Number.isFinite(all[j].ele) ? all[j].ele : NaN]); }
    const known = prof.map((q) => q[1]).filter(Number.isFinite), lo = known.length ? Math.min(...known) : 0, hi = Math.max(lo + 220, ...known);
    return { prof, y: (f: number) => { const e = prof[Math.round(Math.max(0, Math.min(1, f)) * n)][1]; return Number.isFinite(e) ? 94 - ((e - lo) / (hi - lo)) * 48 : 94; } };
  }, [track]);
  const X = (f: number) => TL_X + f * (w - 2 * TL_X);
  const place = (f: number) => { const k = knob.current; if (k && w) { k.style.left = `${X(f)}px`; k.style.top = `${g.y(f)}px`; } };
  bind.current = place;
  useEffect(() => { place(pos.current); });
  const areas = useMemo(() => {
    if (!w) return [];
    const x = (f: number) => (TL_X + f * (w - 2 * TL_X)).toFixed(1);
    return levelRuns(steps).map(({ level, from: a, to: b }) => {
      const mid = g.prof.filter((q) => q[0] > a && q[0] < b);
      return { d: `M${x(a)} 102L${x(a)} ${g.y(a).toFixed(1)}${mid.map((q) => `L${x(q[0])} ${g.y(q[0]).toFixed(1)}`).join('')}L${x(b)} ${g.y(b).toFixed(1)}L${x(b)} 102Z`, fill: levelColor(level) };
    });
  }, [w, steps, g]);
  const pins = useMemo(() => {
    const h = points.filter((q) => q.at != null), xs = h.map((q) => TL_X + steps[q.at!].f * (w - 2 * TL_X));
    for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + 38);
    const over = (xs[xs.length - 1] ?? 0) - (w - 18);
    if (over > 0) { xs[xs.length - 1] -= over; for (let i = xs.length - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - 38); }
    return h.map((q, i) => ({ q, x: xs[i] }));
  }, [points, steps, w]);
  const at = (e: PointerEvent<HTMLElement>) => { const r = box.current!.getBoundingClientRect(); onGo((e.clientX - r.left - TL_X) / (r.width - 2 * TL_X)); };
  const down = (e: PointerEvent<HTMLElement>) => { if ((e.target as HTMLElement).closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); at(e); };
  const move = (e: PointerEvent<HTMLElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); };
  const key = (e: KeyboardEvent<HTMLElement>) => {
    const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key];
    if (d) { e.preventDefault(); onGo(steps[Math.max(0, Math.min(steps.length - 1, idx + d))].f); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); onGo(e.key === 'End' ? 1 : 0); }
  };
  const s = steps[Math.min(idx, steps.length - 1)];
  return (
    <section className="tl-line" ref={box}>
      <div role="slider" tabIndex={0} aria-label="Stelle auf der Strecke" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.f * 100)}
        aria-valuetext={`${hm(s.at)} Uhr${s.gust != null ? `, ${windWord(s.gust)}` : ''}${s.feel != null ? `, gefühlt ${de(s.feel)} Grad` : ''}`}
        className="tl-track" onPointerDown={down} onPointerMove={move} onKeyDown={key}>
        {w > 0 && <svg viewBox={`0 0 ${w} ${TL_H}`} height={TL_H} aria-hidden="true">{areas.map((a) => <path key={a.d} d={a.d} fill={a.fill} />)}</svg>}
        <div className="tl-knob" ref={knob} />
      </div>
      {w > 0 && pins.map(({ q, x }) => <button key={q.title} type="button" className={`tl-hz l${q.level}`} style={{ left: x }} aria-label={q.title} onClick={() => onPoint(q)}>{ICON[q.kind]}</button>)}
      <time style={{ left: 16 }}>{hm(steps[0].at)}</time><time style={{ right: 16 }}>{hm(steps[steps.length - 1].at)}</time>
    </section>
  );
});

const TopThree = memo(function TopThree({ points, onPoint }: { points: LivePoint[]; onPoint: (p: LivePoint) => void }) {
  if (!points.length) return null;
  return (
    <section className="tl-top3">
      <h2>Das Wichtigste</h2>
      <ul>
        {points.map((q) => (
          <li key={q.title}>
            <button type="button" disabled={q.at == null} onClick={() => onPoint(q)}>
              <i className={`tl-hz ${q.at == null ? 'ok' : `l${q.level}`}`}>{ICON[q.kind]}</i><span><b>{nb(q.title)}</b>{nb(q.text)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
});

/* ============================ start ============================ */

const Starts = memo(function Starts({ ratings, best, startMs, onStart }: { ratings: StartRating[]; best: StartRating | null; startMs: number; onStart: (ms: number) => void }) {
  const nowMs = Date.now(), days = bestPerDay(ratings);
  const before = ratings.filter((r) => r.startMs < startMs && r.startMs >= nowMs).pop(), after = ratings.find((r) => r.startMs > startMs);
  if (!ratings.length) return null;
  return (
    <section className="tl-days">
      <header>
        <h2>Wann willst du los?</h2>
        <div className="tl-step" role="group" aria-label="Startzeit">
          <button type="button" disabled={!before} aria-label="Eine Stunde früher" onClick={() => before && onStart(before.startMs)}>−</button>
          <b>{hm(startMs)}</b>
          <button type="button" disabled={!after} aria-label="Eine Stunde später" onClick={() => after && onStart(after.startMs)}>+</button>
        </div>
      </header>
      {days.length > 0 ? (
        <div className="tl-dl">
          {days.map((d) => {
            const on = sameDay(d.startMs, startMs), r = (on && ratings.find((x) => x.startMs === startMs)) || d;
            const word = r.warned ? 'Amtliche Warnung' : best && r.startMs === best.startMs && r.cls === 0 ? 'Beste Zeit' : START_WORD[r.cls];
            return (
              <button key={dayName(d.startMs, nowMs)} type="button" aria-pressed={on} onClick={() => onStart(d.startMs)}>
                <DayIcon f={r.facts} /><span><b>{nb(`${dayName(r.startMs, nowMs)}, ${new Date(r.startMs).getHours()} Uhr`)}</b>{tileText(r.facts)}</span>
                <em className={r.warned ? 'v4' : `v${r.cls}`}>{word}</em>
              </button>
            );
          })}
        </div>
      ) : <p className="tl-tip">Für die nächsten Tage reicht die Vorhersage nicht über die ganze Tour.</p>}
    </section>
  );
});

/* ============================ every quantity ============================ */

/** Content is built only once it is open. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={(e) => setOpen(e.currentTarget.open)}><summary>{title}</summary>{open && <div>{children}</div>}</details>;
}

const GROUPS: ParamGroup[] = ['Temperatur', 'Wind', 'Regen und Schnee', 'Himmel', 'Luft und Höhe'];
const SP_W = 200, SP_H = 40;

function AllValues({ steps, idx, busy, meta }: { steps: LiveStep[]; idx: number; busy: boolean; meta: EnrichmentMeta }) {
  const s = steps[Math.min(idx, steps.length - 1)];
  const notes = flagNotes(s.w?.validityFlags ?? []).filter((n) => !n.startsWith('Temperatur und Wind'));
  if (busy) return <p className="tl-tip" role="status">Die Werte werden neu berechnet.</p>;
  return (
    <>
      <p className="tl-tip">{nb(`Werte um ${hm(s.at)} Uhr${Number.isFinite(s.ele) ? ` auf ${height(s.ele)}` : ''}. Verschiebe oben die Zeitleiste, um andere Stellen zu sehen. „Meist“ nennt den Bereich, in dem der Wert in 8 von 10 Fällen liegt.`)}</p>
      {notes.map((n) => <p key={n} className="tl-tip">{n}</p>)}
      {GROUPS.map((g) => (
        <section key={g} className="tl-pg"><h3>{g}</h3>
          <div>{PARAMS.filter((q) => q.group === g).map((q) => <Param key={q.id} q={q} s={s} steps={steps} />)}</div>
        </section>
      ))}
      <section className="tl-pg"><h3>Im Verlauf der Tour</h3><Table steps={steps} /></section>
      <p className="tl-tip">{tourStand(meta).fallback ?? 'Temperatur, Wind und Luftdruck sind auf die Höhe deiner Strecke umgerechnet.'}</p>
    </>
  );
}

function Param({ q, s, steps }: { q: ParamDef; s: LiveStep; steps: LiveStep[] }) {
  const text = q.text(s), conf = q.conf && text != null ? confidenceWord(s.w?.confidence[q.conf]) : null;
  return (
    <div className="tl-p">
      <span>{q.label}</span>
      <b className={text == null ? 'is-none' : undefined}>{text == null ? 'keine Daten' : nb(text)}</b>
      <small>{[bandText(q, s), text == null ? null : q.sub?.(s), conf ? `Verlässlichkeit ${conf}` : null].filter(Boolean).map((x) => <span key={x}>{nb(x!)}</span>)}</small>
      {q.num && <Spark q={q} steps={steps} at={s.f} />}
    </div>
  );
}

const Spark = memo(function Spark({ q, steps, at }: { q: ParamDef; steps: LiveStep[]; at: number }) {
  const g = useMemo(() => {
    const v = steps.map((s) => q.num!(s)), b = steps.map((s) => q.band?.(s) ?? null);
    const known = [...v, ...b.flatMap((x) => x ?? [])].filter((x): x is number => x != null);
    if (!known.length) return null;
    let lo = Math.min(...known), hi = Math.max(...known);
    if (q.zero) lo = Math.min(0, lo);
    if (hi - lo < 1e-6) hi = lo + 1;
    const X = (i: number) => (steps[i].f * SP_W).toFixed(1), Y = (x: number) => (SP_H - 4 - ((x - lo) / (hi - lo)) * (SP_H - 8)).toFixed(1);
    let line = '', band = '';
    for (let i = 0, on = false; i < v.length; i++) { if (v[i] == null) { on = false; continue; } line += `${on ? 'L' : 'M'}${X(i)} ${Y(v[i]!)}`; on = true; }
    for (let i = 0; i < b.length;) {
      if (!b[i]) { i++; continue; }
      let j = i;
      while (j < b.length && b[j]) j++;
      const up: string[] = [], dn: string[] = [];
      for (let k = i; k < j; k++) { up.push(`${X(k)} ${Y(b[k]![1])}`); dn.unshift(`${X(k)} ${Y(b[k]![0])}`); }
      band += `M${up.join('L')}L${dn.join('L')}Z`;
      i = j;
    }
    return { line, band };
  }, [q, steps]);
  if (!g) return null;
  return (
    <svg viewBox={`0 0 ${SP_W} ${SP_H}`} preserveAspectRatio="none" aria-hidden="true">
      {g.band && <path d={g.band} className="tl-sp-b" />}
      <path d={g.line} className="tl-sp-l" />
      <path d={`M${(at * SP_W).toFixed(1)} 0V${SP_H}`} className="tl-sp-x" />
    </svg>
  );
});

const Table = memo(function Table({ steps }: { steps: LiveStep[] }) {
  const cols = useMemo(() => tableRows(steps).map((i) => steps[i]), [steps]);
  return (
    <div className="tl-tab" tabIndex={0} role="region" aria-label="Alle Werte im Verlauf der Tour">
      <table>
        <thead><tr><th scope="col">Uhrzeit</th>{cols.map((c) => <th key={c.i} scope="col" style={{ borderTopColor: levelColor(c.level) }}>{hm(c.at)}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Kilometer</th>{cols.map((c) => <td key={c.i}>{de(c.dist / 1000, 1)}</td>)}</tr>
          <tr><th scope="row">Höhe</th>{cols.map((c) => <td key={c.i}>{Number.isFinite(c.ele) ? height(c.ele) : '–'}</td>)}</tr>
          {PARAMS.map((q) => <tr key={q.id}><th scope="row">{q.label}</th>{cols.map((c) => <td key={c.i}>{nb(q.text(c) ?? '–')}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
});

function Source({ meta, savedMs }: { meta: EnrichmentMeta; savedMs: number | null }) {
  const stand = tourStand(meta), abroad = meta.countries.some((c) => c !== 'DE');
  return (
    <p className="tl-tip tl-src">
      Vorhersage: {stand.text}. {stand.fallback ? `${stand.fallback}. ` : ''}Jeder Ort zu der Uhrzeit, zu der du dort bist. Bäume und Hügel in der Simulation sind gezeichnet, das Wetter ist die Vorhersage.
      {abroad ? ' Amtliche Warnungen zeigen wir hier nur für Deutschland. Sieh für Österreich und die Schweiz bei GeoSphere Austria und MeteoSchweiz nach.' : ''}
      {savedMs != null ? ' Diese Tour war noch auf deinem Gerät gespeichert.' : ''}
    </p>
  );
}

/* ============================ adjust ============================ */

function Adjust(p: TourLiveProps & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null), mode = modeOf(p.type.id);
  const { onClose } = p;
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const close = () => ref.current?.close();
  const pace = p.profile.flatSpeedKmh, r = p.type.flatSpeed;
  return (
    <dialog className="tl-dlg te-root" ref={ref} aria-label="Tour anpassen" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="tl-dlg-b">
        <h1>Anpassen</h1>
        <div className="tl-modes" role="group" aria-label="Sportart">
          {TOUR_MODES.map((m) => <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => { if (mode !== m.id) p.onType(kindFor(m.id, p.track.meta)); }}><ModeIcon id={m.id} />{m.label}</button>)}
        </div>
        <label className="tl-sl"><span>Tempo in der Ebene</span><b>{nb(`${de(pace, 1)} km/h`)}</b>
          <input type="range" min={r.min} max={r.max} step={0.5} value={pace} onChange={(e) => p.onProfile({ ...p.profile, flatSpeedKmh: Number(e.target.value) })} />
        </label>
        <div><h2>Richtung</h2>
          <div className="tl-seg" role="group" aria-label="Richtung">
            <button type="button" aria-pressed={p.direction === 'forward'} onClick={() => p.onDirection('forward')}>{p.loop ? 'Wie aufgezeichnet' : 'Hinweg'}</button>
            <button type="button" aria-pressed={p.direction === 'reverse'} onClick={() => p.onDirection('reverse')}>{p.loop ? 'Andersherum' : 'Umgekehrt'}</button>
          </div>
        </div>
        <Fold title="Genau einstellen">
          {(['start', 'type', 'tempo', 'more'] as const).map((x) => (
            <PlanControls key={x} section={x} type={p.type} profile={p.profile} breakCfg={p.breakCfg} ebikeCfg={p.ebikeCfg} ebikeResult={p.ebikeResult} track={p.track} loop={p.loop} direction={p.direction} startMs={p.startMs}
              onStart={p.onStart} onType={p.onType} onProfile={p.onProfile} onBreaks={p.onBreaks} onEbike={p.onEbike} onDirection={p.onDirection} />
          ))}
          <button type="button" className="tl-link" onClick={() => { close(); p.onReplan(); }}>Zur schrittweisen Planung</button>
        </Fold>
      </div>
      <footer><div><b>{nb(durText(p.timing.totalSec))}</b><span>{dayName(p.startMs, Date.now())} {hm(p.startMs)} bis {hm(p.timing.arrivalMs)} Uhr</span></div><button type="button" className="tl-b" onClick={close}>Fertig</button></footer>
    </dialog>
  );
}
