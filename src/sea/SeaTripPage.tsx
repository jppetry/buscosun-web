/**
 * SN (`audit/seewetter-neu.md`) — „Ausfahrt planen“ as one full-screen page: draw a route or pick a place on the aerial
 * picture, and the strip „Wann los?“ shows every departure at once against the user's limits. What is said first depends
 * on the craft. All working out is in `seaTripPlan.ts`, all loading in `useTripPlan.ts`.
 *
 * Rules of the module stay: official messages first and in their own words, "passt"/"knapp" only compare with the
 * user's limits, the line is no course, a missing value is "keine Daten", a lake has no class.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SeaSpot } from './seaContract';
import type { SeaAreas } from './seaClient';
import type { SeaCurrentDoc } from './seaCurrent';
import type { SeaReadoutHour } from './SeaReadout';
import type { SeaTextDoc } from './seaText';
import type { SeaLake } from './seaLakes';
import { inLakeGeo, tripLakeOf, type LakeShape } from './lakeTrip';
import { SEA_DRY_MISSING, classify, type SeaLimits, type SeaProfileId, type SeaUnit } from './seaProfiles';
import { planDistKm, type PlanPos } from './seaPlanner';
import { SEA_TRIP_WL_KM, TRIP_WAVE_NOTE, clampSpeedKn, nmText, pointInArea, routePosAt, routeSlice, snapToSpot, tripAreas, tripOfficial, tripRoute, type TripAreaHit, type TripPoint } from './seaTrip';
import { loadTripHour, type TripHourFields } from './seaTripData';
import { wlNearestWithCurve, type WlForecast, type WlGauge } from './waterLevel';
import { loadGaugeForecast } from './waterLevelClient';
import { H, berlinHour, f1, hm } from './seaView';
import { cap, dayWord, spanText, whenText, windTx } from './seaGlance';
import {
  CRAFT_KIND, CRAFT_REACH, CRAFT_SPEED, PLACE_REACH_KM, bestRun, craftLimits, craftProfile, dryStretches, hasRoute, hourTx, levelTrend, longDur, openLimits, planAt, planFindings, planOf, planPieces, rowText, runTrip, runWindow, tripIdeas,
  type Craft, type CraftKind, type FindIcon, type IdeaSpot,
} from './seaTripPlan';
import { lastHourlyWave, useTripPlan, wetAt } from './useTripPlan';
import { SeaLimitsEditor } from './SeaDock';
import { PickBox, TimeStrip, WarnSign, WindArrow } from './SeaGlanceParts';
import SeaTripMap, { type TripMapSpot } from './SeaTripMap';
import './seaDossier.css';
import './seaTripPage.css';

const CREW: ReadonlyArray<readonly [SeaProfileId, string, string]> = [
  ['jolle', 'Jolle', 'M16 2v16M16 3c5 4 7 9 7 13h-7M6 19h21l-3 5H9z'], ['yacht', 'Yacht', 'M15 2v16M15 2 6 17h9M18 5c4 4 6 8 6 12h-6zM4 20h25l-4 5H8z'],
  ['motor', 'Motorboot', 'M3 15h26c-1 4-3 6-6 7H6zM8 15l3-7h8l4 7M14 8v7M2 25h28'], ['angeln', 'Angeln', 'M4 24 24 3c4 2 4 7 3 11v3a3 3 0 0 1-6 0M9 19l4 3'],
  ['kite', 'Kite', 'M5 9C9 1 23 1 27 9c-6-4-16-4-22 0zM5 9l11 12M27 9 16 21M12 24l9-3'], ['wing', 'Wing', 'M3 13C9 2 23 2 29 11c-9-2-17-1-26 2zM16 7l-1 12M8 24h17'], ['sup', 'SUP', 'M3 21c8 4 18 4 26 0M21 3l-9 16M20 2c3 0 4 2 2 5l-3-1.5z'],
];
const svg = (d: string) => `<svg viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;
const SAIL = svg('<path d="M15 3v17H5z" fill="#0F6A78"/><path d="M17.5 7v13H26z" fill="#69A9B2"/><path d="M4 23h24l-4 6H8z" fill="#23302F"/>'), ENGINE = svg('<path d="M9 17l3-8h9l4 8z" fill="#69A9B2"/><path d="M2 17h28c-1 6-4 8-8 9H7z" fill="#0F6A78"/>');
const PADDLE = svg('<path d="M2 21c8 5 20 5 28 0-8-2-20-2-28 0z" fill="#0F6A78"/><path d="M20 4 13 21" stroke="#23302F" stroke-width="3"/>');
const BOAT: Readonly<Record<CraftKind, string>> = { segel: SAIL, motor: ENGINE, angel: ENGINE, brett: PADDLE };
const ASK: Readonly<Record<CraftKind, string>> = { segel: 'Wohin segelst du?', motor: 'Wohin fährst du?', angel: 'Wann ist es am Platz gut?', brett: 'Wann aufs Wasser?' };
const WAVY = 'M2 9c3-4 5-4 7 0s4 4 7 0 4-3 6-1M2 16c3-4 5-4 7 0s4 4 7 0 4-3 6-1';
const ICON: Readonly<Record<FindIcon | 'warn', string>> = {
  wind: 'M2 9h12a3 3 0 1 0-3-3M2 14h17a3 3 0 1 1-3 3M2 19h7', wave: WAVY, sail: 'M11 3v14M11 4l7 11h-7M4 19h16', back: 'M8 6 3 11l5 5M3 11h11a5 5 0 0 1 0 10h-3', tide: 'M12 2v8M9 7l3 3 3-3M2 15c3-4 5-4 7 0s4 4 7 0 4-3 6-1M2 21c3-4 5-4 7 0s4 4 7 0 4-3 6-1',
  sun: 'M2 18h20M6 18a6 6 0 0 1 12 0M12 4v4M4 9l2 2M20 9l-2 2', shore: 'M3 20c4-6 14-6 18 0M12 3v9M9 9l3 3 3-3', temp: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z', warn: 'M12 3 22 20H2zM12 10v5M12 17v1',
};
const Icon = ({ k }: { k: keyof typeof ICON }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[k]} /></svg>;
const RETURN: ReadonlyArray<readonly [string, string]> = [['-1', 'nur hin'], ['0', 'hin und gleich zurück'], ['1', 'zurück nach 1 Stunde'], ['2', 'zurück nach 2 Stunden'], ['4', 'zurück nach 4 Stunden']];
/** `set`: a place this near to a catalogue spot carries its name. */
const NAME_KM = 1.5;

export interface SeaTripPageProps {
  /** Where it starts: a spot, or a tapped point. */
  spotId: string | null; at: PlanPos | null;
  spots: readonly SeaSpot[]; spotGroups: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]>;
  hoursOf: (id: string) => SeaReadoutHour[];
  profile: SeaProfileId; onProfile: (p: SeaProfileId) => void; limits: SeaLimits; onLimits: (l: SeaLimits | null) => void; unit: SeaUnit;
  nowMs: number; nowHour: number; nHours: number;
  run: { run: string; runMs: number } | null; curDoc: SeaCurrentDoc | null; curPrev: SeaCurrentDoc | null;
  areas: SeaAreas | null; wodl: SeaTextDoc | null; wodlStale: boolean; gauges: readonly WlGauge[];
  lakes: readonly SeaLake[]; lakeShapes: readonly LakeShape[] | null | undefined;
  /** The official message at a spot; the water temperature of the page's spot, with its origin. */
  officialAt: (id: string) => { title: string; text: string } | null; waterAt: (id: string) => string | null;
  noData: string | null;
  /** The start changed: the page follows (its warnings and measurements are loaded for this spot). */
  onSpot: (id: string) => void; onClose: () => void;
}

export default function SeaTripPage(p: SeaTripPageProps) {
  const { spots, nowHour, nowMs, unit } = p;
  const root = useRef<HTMLDivElement | null>(null), dlg = useRef<HTMLDialogElement | null>(null);
  const [craft, setCraft] = useState<Craft>(p.profile), kind = CRAFT_KIND[craft];
  const [wantRoute, setWantRoute] = useState(true), rt = wantRoute && hasRoute(craft);
  const at0 = useMemo(() => new Map(spots.map((s) => [s.id, snapToSpot(s)] as const)), [spots]);
  const [startId, setStartId] = useState(() => (p.spotId && at0.has(p.spotId) ? p.spotId : spots[0]?.id ?? ''));
  const start: TripPoint = useMemo(() => at0.get(startId) ?? { lat: 54.4, lon: 10.2 }, [at0, startId]);
  const [pts, setPts] = useState<TripPoint[]>(() => [p.at ? { lat: Math.round(p.at.lat * 1e4) / 1e4, lon: Math.round(p.at.lon * 1e4) / 1e4 } : start]);
  const [pin, setPin] = useState<TripPoint>(pts[0]);
  /** Points or place set by hand: a suggestion no longer replaces them. */
  const [own, setOwn] = useState(!!p.at), [auto, setAuto] = useState(!p.at), [hist, setHist] = useState<TripPoint[][]>([]);
  const [kn, setKn] = useState(CRAFT_SPEED[craft] ?? 5), [ret, setRet] = useState(-1), [dur, setDur] = useState(3);
  const [pick, setPick] = useState<number | null>(null), [prog, setProg] = useState(0.26), [drawing, setDrawing] = useState(false), [card, setCard] = useState<TripMapSpot | null>(null), [hint, setHint] = useState<string | null>(null), [fit, setFit] = useState(0);
  const refit = () => setFit((n) => n + 1);
  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape' || dlg.current?.open) return; if (drawing) setDrawing(false); else p.onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [drawing, p.onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  const mapSpots = useMemo<TripMapSpot[]>(() => spots.map((s) => ({ id: s.id, name: s.name, at: at0.get(s.id)! })), [spots, at0]);
  const near = useCallback((q: PlanPos) => mapSpots.reduce<{ s: TripMapSpot; km: number } | null>((m, s) => { const km = planDistKm(q, s.at); return !m || km < m.km ? { s, km } : m; }, null), [mapSpots]);
  const nameOf = useCallback((q: TripPoint) => { const n = q.spot ? mapSpots.find((s) => s.id === q.spot) : null; if (n) return n.name; const m = near(q); return m && m.km < NAME_KM ? m.s.name : null; }, [mapSpots, near]);

  // --- water: lake or sea, and where there is land
  const ends = rt ? pts : [pin], endsKey = ends.map((q) => `${q.lat},${q.lon}`).join('|');
  const lake = useMemo(() => tripLakeOf(ends, spots, p.lakes, p.lakeShapes), [endsKey, spots, p.lakes, p.lakeShapes]); // eslint-disable-line react-hooks/exhaustive-deps
  const shape = lake ? p.lakeShapes?.find((s) => s.properties.id === lake.lake.id)?.geometry ?? null : null;
  const [mask, setMask] = useState<TripHourFields | null | undefined>();
  useEffect(() => {
    const ac = new AbortController();
    void loadTripHour({ run: p.run?.run ?? null, runMs: p.run?.runMs ?? null, curDoc: p.curDoc, curPrev: p.curPrev, hourMs: nowHour + H, signal: ac.signal }).then((f) => { if (!ac.signal.aborted) setMask(f); }, () => { if (!ac.signal.aborted) setMask(null); });
    return () => ac.abort();
  }, [p.run?.run, p.curDoc?.run]); // eslint-disable-line react-hooks/exhaustive-deps
  const wet = useCallback((q: PlanPos): boolean | null => (lake ? (shape ? inLakeGeo(shape, q.lon, q.lat) : null) : wetAt(mask ?? null, q)), [lake, shape, mask]);

  // --- the plan and all its departures
  const route = useMemo(() => (rt && pts.length > 1 ? tripRoute(pts) : null), [rt, pts]);
  const plan = useMemo(() => planOf({ route: rt ? route : null, pin: rt ? null : pin, speedKn: kn, ret, durH: dur }), [rt, route, pin, kn, ret, dur]);
  const pinSpot = useMemo(() => { if (rt) return null; const m = near(pin); return m && m.km < NAME_KM ? spots.find((s) => s.id === m.s.id) ?? null : null; }, [rt, pin, near, spots]);
  const pinHours = useMemo(() => (pinSpot ? { hours: p.hoursOf(pinSpot.id), normal: pinSpot.normal } : null), [pinSpot, p.hoursOf]);
  const limits = useMemo(() => craftLimits(craft, p.limits), [craft, p.limits]);
  const len = plan ? Math.max(1, Math.ceil(plan.totalH - 0.02)) : 1;
  const [shown, setShown] = useState({ ms: nowHour, n: 1 });
  const load = useTripPlan({ route: rt ? route : null, pin: rt ? null : pin, lake: !!lake, country: lake?.country ?? 'DE', spot: pinHours, run: p.run, curDoc: p.curDoc, curPrev: p.curPrev, nowHour, nHours: p.nHours, firstMs: shown.ms, firstN: shown.n });
  // On the open sea a wave limit can be checked only as far as the hourly wave field reaches; behind it there are gaps.
  const count = useMemo(() => {
    const reach = lake || pinHours || limits.hsMax == null ? p.nHours - 1 : lastHourlyWave(p.run, nowHour, p.nHours);
    return Math.max(6, reach + 2 - len);
  }, [lake, pinHours, limits.hsMax, p.nHours, p.run, nowHour, len]);
  const runs = useMemo(() => (plan ? Array.from({ length: count }, (_, i) => runTrip(i, nowHour, plan, load.data, limits)) : []), [plan, count, nowHour, load.data, limits]);
  // Hours behind the end of the wind forecast are left out once everything is loaded.
  const all = useMemo(() => { if (load.loading) return runs; let n = runs.length; while (n > 6 && runs[n - 1].cls === 'keine') n--; return runs.slice(0, n); }, [runs, load.loading]);
  const best = bestRun(all), day0 = Math.max(0, all.findIndex((r) => r.rows[0]?.daylight));
  const sel = Math.min(Math.max(0, all.length - 1), pick ?? (best >= 0 ? best : day0)), run = all[sel] ?? null;
  useEffect(() => { setShown({ ms: nowHour + sel * H, n: len }); }, [nowHour, sel, len]);

  // --- suggestions
  const from = spots.find((s) => s.id === startId) ?? null;
  const reach = rt ? CRAFT_REACH[craft] ?? 30 : PLACE_REACH_KM;
  const pool = useMemo<IdeaSpot[]>(() => {
    if (!from) return [];
    const lim = rt ? openLimits(limits, true) : limits;
    return spots.filter((s) => (from.lake ? s.lake?.id === from.lake.id : !s.lake) && planDistKm(start, at0.get(s.id)!) <= reach).map((s) => ({
      id: s.id, name: s.name, at: at0.get(s.id)!, hours: s.lake ? [] : p.hoursOf(s.id).map((h) => { const v = classify(h, lim, s.normal, s.lat, s.lon); return { cls: v.cls, gustMs: h.gustMs, daylight: v.daylight }; }),
    }));
  }, [from, spots, start, at0, reach, rt, limits, p.hoursOf]);
  const lakeShape = from?.lake ? p.lakeShapes?.find((s) => s.properties.id === from.lake!.id)?.geometry ?? null : null;
  const ideasReady = from?.lake ? !!p.lakeShapes : mask !== undefined;
  const ideas = useMemo(() => {
    const me = pool.find((s) => s.id === startId);
    if (!me || !ideasReady) return null;
    const water = (q: PlanPos) => (from?.lake ? !!lakeShape && inLakeGeo(lakeShape, q.lon, q.lat) : wetAt(mask ?? null, q) === true);
    const clear = (a: PlanPos, b: PlanPos) => { const r = tripRoute([a, b]); const m = from?.lake ? 0.4 : 1.2; for (let km = m; km < r.km - m; km += from?.lake ? 0.3 : 0.7) { const q = routePosAt(r, km); if (!q || !water(q)) return false; } return true; };
    return tripIdeas({ from: me, spots: pool, route: rt, reachKm: reach, speedKn: kn, ret, durH: dur, lake: !!from?.lake, clear });
  }, [pool, startId, ideasReady, from, lakeShape, mask, rt, reach, kn, ret, dur]);
  // The first destination is the best suggestion; it follows the craft and the start until something is set by hand.
  useEffect(() => {
    if (!rt || !auto || !ideas?.length || pts[1]?.spot === ideas[0].id) return;
    setPts([start, at0.get(ideas[0].id)!]); refit();
  }, [rt, auto, pts, ideas, start, at0]);

  // --- changes
  const change = (next: TripPoint[]) => { setHist((h) => [...h, pts].slice(-30)); setPts(next); setOwn(true); setAuto(false); setPick(null); setHint(null); };
  const begin = (id: string) => { const q = at0.get(id); if (!q) return; setStartId(id); setPts([q]); setPin(q); setHist([]); setOwn(false); setAuto(true); setPick(null); setCard(null); setProg(0.26); refit(); p.onSpot(id); };
  const choose = (c: Craft, route2: boolean) => {
    if (c !== craft) { setCraft(c); if (craftProfile(c) !== p.profile) p.onProfile(craftProfile(c)); setKn(CRAFT_SPEED[c] ?? 5); }
    setWantRoute(route2); setPick(null); setCard(null); setDrawing(false);
    if (!own) { setPts([start]); setPin(start); setAuto(true); }
    if (hasRoute(c) && route2 !== rt) refit();
  };
  useEffect(() => { if (!hint || drawing) return; const t = window.setTimeout(() => setHint(null), 5000); return () => window.clearTimeout(t); }, [hint, drawing]);
  const place = (q: TripPoint) => { setPin(q); setOwn(true); setPick(null); };
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches, tool = touch ? 'dem Finger' : 'der Maus';
  const pen = (on: boolean) => { setDrawing(on); setCard(null); setHint(on ? `Zieh jetzt mit ${tool} vom Start bis zum Ziel.` : null); };
  const drawn = (q: TripPoint[]) => { change(q); if (q[0].spot && q[0].spot !== startId) { setStartId(q[0].spot); p.onSpot(q[0].spot); } setDrawing(false); setProg(0.26); setHint('Zieh an einem Punkt, um die Route zu ändern.'); };
  const speed = (d: 1 | -1) => { setKn((v) => clampSpeedKn(Math.max(1, v + d * (v > 10 || (v === 10 && d > 0) ? 2 : craft === 'sup' ? 0.5 : 1)))); setPick(null); setAuto(false); };
  const sail = (h: number) => setProg(Math.max(0, Math.min(1, h)));
  const boatTo = (k: number) => {
    if (!plan) return;
    // With a way back the same line is passed twice: at the destination the boat turns round.
    const back = plan.ret >= 0 && prog * plan.totalH > plan.oneWayH + plan.ret / 2, h = back ? plan.oneWayH + plan.ret + (1 - k) * plan.oneWayH : plan.ret >= 0 && k > 0.985 ? plan.oneWayH + plan.ret + 0.02 * plan.oneWayH : k * plan.oneWayH;
    sail(h / plan.totalH);
  };

  // --- tides for anglers: the gauge near the place or the destination
  const goal = rt ? pts[pts.length - 1] : pin;
  const gaugeId = useMemo(() => { if (kind !== 'angel' || lake) return null; const g = wlNearestWithCurve(p.gauges, goal.lat, goal.lon); return g && g.km <= SEA_TRIP_WL_KM ? g.gauge.id : null; }, [kind, lake, p.gauges, goal]);
  const [gauge, setGauge] = useState<WlForecast | null>(null);
  useEffect(() => {
    setGauge(null);
    if (!gaugeId) return;
    const ac = new AbortController();
    loadGaugeForecast(gaugeId, ac.signal).then((d) => { if (!ac.signal.aborted) setGauge(d); }, () => {});
    return () => ac.abort();
  }, [gaugeId]);

  // --- official: the message at both ends in one line, the status of every area on the way in its own words
  const endIds = [...new Set(ends.length ? [ends[0], ends[ends.length - 1]].map((q) => near(q)).filter((m) => m && m.km < 25).map((m) => m!.s.id) : [])];
  const messages = endIds.map((id) => p.officialAt(id)).filter((o, i, a): o is { title: string; text: string } => !!o && a.findIndex((q) => q?.text === o.text) === i);
  const official = useMemo(() => {
    if (lake || !p.areas) return [];
    const hits: TripAreaHit[] = route ? tripAreas(route, p.areas.features) : p.areas.features.filter((f) => pointInArea(f, pin.lon, pin.lat)).map((f) => ({ id: f.properties.id, name: f.properties.name, kind: f.properties.kind, fromKm: 0, toKm: 0 }));
    return tripOfficial(hits, p.wodl, p.wodlStale);
  }, [lake, p.areas, route, pin, p.wodl, p.wodlStale]);

  // --- for the map
  const dry = useMemo(() => (route ? dryStretches(route, wet, lake ? 0.4 : 1.2) : []), [route, wet, lake]);
  const pieces = useMemo(() => (plan && run ? planPieces(plan, run) : []), [plan, run]);
  const dryLines = useMemo(() => dry.map(([a, b]) => routeSlice(route!, a, b)), [dry, route]);
  const arrows = useMemo(() => (run?.rows ?? []).filter((r) => r.wind?.windDir != null && !r.at.stop).filter((_, i, a) => a.length < 9 || i % 2 === 0).slice(0, rt ? 12 : 1).map((r) => ({ pos: r.at.pos, to: (r.wind!.windDir! + 180) % 360 })), [run, rt]);
  const boatH = plan ? prog * plan.totalH : 0, boatRow = run?.rows[Math.min(run.rows.length - 1, Math.floor(boatH))] ?? null;
  const trendAt = (t: number) => (kind === 'angel' ? levelTrend(gauge, t) : null);
  const boat = useMemo(() => {
    if (!plan?.route || !run || !boatRow) return null;
    const w = planAt(plan, boatH);
    return { pos: w.pos, title: `${hm(run.t0 + boatH * H)} Uhr${w.back ? ', Rückweg' : ''}`, text: rowText(boatRow, kind, unit, !!lake, null)[0], share: prog };
  }, [plan, run, boatRow, boatH, kind, unit, lake, prog]);

  // --- words
  const what = rt ? 'Abfahrt' : 'Zeit', a = rt ? nameOf(pts[0]) : null, z = nameOf(goal), n0 = near(goal);
  const zName = z ?? (n0 ? `Eigener Punkt, ${Math.round(n0.km)} km von ${n0.s.name}` : 'Eigener Punkt'), way = a || z ? `${a ?? 'Eigener Punkt'} nach ${z ?? 'eigenem Punkt'}` : 'Eigene Route';
  const waiting = load.loading && !!run && run.cls === 'keine';
  let verdict: ReactNode = null;
  if (run) {
    const bad = run.rows.find((r) => r.cls === run.cls && !r.at.stop), gx = run.rows.reduce((m, r) => ((r.wind?.gustMs ?? -1) > (m.wind?.gustMs ?? -1) ? r : m));
    verdict = waiting ? `Vorhersage lädt: Wind an ${load.wind.done} von ${load.wind.of} Punkten, Seegang und Strömung ${load.sea.of ? Math.round((load.sea.done / load.sea.of) * 100) : 100} %.`
      : run.cls === 'see' ? `Böen bis ${windTx(gx.wind?.gustMs, unit)} um ${hourTx(gx.t)}. Für Seen gibt es noch keine Einstufung nach Profil.`
        : run.cls === 'keine' && bad?.reasons.some((q) => q.includes(SEA_DRY_MISSING)) ? `Keine Einstufung. Um ${hourTx(bad.t)} ist es hier im Wellenmodell trocken.`
        : run.cls === 'keine' ? `Keine Einstufung. ${bad ? `Um ${hourTx(bad.t)} gibt es ${rt ? 'auf der Strecke' : 'hier'} keinen Wert für: ${(bad.reasons[0] ?? 'Wind').replace(/ fehlt$/, '')}.` : 'Für diesen Teil fehlen Werte.'}`
          : run.cls === 'passt' ? 'Die ganze Zeit innerhalb deiner Grenzen.'
            : `${run.cls === 'knapp' ? 'Knapp' : 'Außerhalb deiner Grenzen'}. Um ${hourTx(bad!.t)}: ${cap(bad!.reasons[0])}.`;
  }
  const win = best >= 0 ? runWindow(all, best) : null, lastT = all.length ? all[all.length - 1].t0 : nowHour;
  /** Inside a sentence: „morgen 11 Uhr“, „Donnerstag 8 Uhr“. */
  const mid = (t: number) => `${dayWord(t, nowMs).replace(/^(Heute|Morgen)$/, (w) => w.toLowerCase())} ${hourTx(t)}`;
  const maxG = Math.max(15, ...all.map((r) => r.gustMs ?? 0));
  const finds = run && plan ? planFindings(run, plan, { kind, limits, unit, lake: !!lake, gauge, water: pinSpot ? p.waterAt(pinSpot.id) : null }).slice(0, 5) : [];
  const segs = (label: string, list: ReadonlyArray<readonly [string, boolean, () => void]>) => <div className="tp-seg" role="group" aria-label={label}>{list.map(([t, on, go]) => <button key={t} type="button" aria-pressed={on} onClick={go}>{t}</button>)}</div>;
  const guide = hint ?? (!rt ? 'Tippe auf die Karte, um den Platz zu ändern.' : pts.length < 2 && ideas ? `Tippe dein Ziel an oder zeichne mit ${tool}.` : null);
  return (
    <div className="tp sx" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Ausfahrt planen">
      <div className={`tp-map${drawing ? ' is-drawing' : ''}`}>
        <SeaTripMap route={rt} pts={pts} pin={pin} pieces={pieces} dry={dryLines} arrows={arrows} boat={boat} boatSvg={BOAT[kind]} spots={mapSpots} nameOf={nameOf} drawing={drawing} fit={String(fit)}
          onTap={(q, s) => { if (s) { setCard(s); return; } setCard(null); if (!rt) place(q); else if (pts.length < 12) change([...pts, q]); }}
          onPoints={change} onPin={place} onBoat={boatTo} onNudge={(d) => sail(prog + d)} onDrawn={drawn} />
        {guide && <p className="tp-hint" role="status">{guide}</p>}
        {card && (
          <div className="tp-card">
            <b>{card.name}</b>
            <div>
              <button type="button" className="sd-btn" onClick={() => { if (!rt) place(card.at); else if (planDistKm(goal, card.at) > 0.1) change([...(pts.length > 1 && !own ? pts.slice(0, 1) : pts), card.at]); setCard(null); }}>{rt ? 'Hierher' : 'Diesen Platz'}</button>
              <button type="button" className="sd-btn is-light" onClick={() => begin(card.id)}>{rt ? 'Hier starten' : 'Als Startort'}</button>
            </div>
          </div>
        )}
        {rt && (
          <div className="tp-tools">
            <button type="button" className={`sd-btn${drawing ? ' is-light' : ''}`} onClick={() => pen(!drawing)}>{drawing ? 'Abbrechen' : 'Route zeichnen'}</button>
            <button type="button" className="sd-btn is-light" disabled={!hist.length} aria-label="Letzten Schritt zurücknehmen" onClick={() => { setPts(hist[hist.length - 1]); setHist(hist.slice(0, -1)); setPick(null); }}>Zurück</button>
            <button type="button" className="sd-btn is-light" onClick={() => { change([start]); setDrawing(false); }}>Neu</button>
          </div>
        )}
      </div>
      <div className="tp-when">
        <p className="tp-when-hd"><b>Wann los?</b><span>{rt ? 'Jede Säule steht für eine Abfahrt' : 'Jede Säule steht für eine Startzeit'}</span></p>
        {all.length ? <TimeStrip hours={all.map((r) => ({ t: r.t0, h: r.cls === 'keine' ? 0.08 : (r.gustMs ?? 0) / maxG, cls: r.cls, night: !r.rows[0].daylight }))} sel={sel} span={len} nowMs={nowMs} onPick={(i) => { setPick(i); setAuto(false); }} label={`${what} wählen`} valueText={whenText(nowHour + sel * H, nowMs)} />
          : <p className="tp-empty">Lege zuerst ein Ziel fest.</p>}
        <div className="tp-low">
          {lake ? <span className="sd-fine">Säule: Stärke der Böen. Seen haben noch keine Einstufung.</span>
            : <div className="sd-legend"><span><i className="sd-dot is-passt" />passt</span><span><i className="sd-dot is-knapp" />knapp</span><span><i className="sd-dot is-ausserhalb" />außerhalb</span><span><i className="sd-dot is-keine" />keine Daten</span></div>}
          <div className="tp-ctl">
            {rt ? <>
              <div className="tp-step" role="group" aria-label="Fahrt"><button type="button" aria-label="Langsamer" onClick={() => speed(-1)}>−</button><b>{kn % 1 ? f1(kn) : kn} kn</b><button type="button" aria-label="Schneller" onClick={() => speed(1)}>+</button></div>
              <PickBox label="Rückfahrt" value={String(ret)} options={RETURN} onChange={(v) => { setRet(Number(v)); setPick(null); setAuto(false); }} />
            </> : segs('Wie lange?', [2, 3, 4, 6].map((h) => [`${h} Std.`, h === dur, () => { setDur(h); setPick(null); }] as const))}
          </div>
        </div>
      </div>
      <aside className="tp-side">
        <div className="tp-top"><h1>{rt && kind === 'angel' ? 'Wohin fährst du?' : ASK[kind]}</h1><button type="button" className="tp-x" aria-label="Ausfahrt schließen, zurück zur Karte" onClick={p.onClose}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button></div>
        <div className="tp-crew" role="group" aria-label="Womit bist du unterwegs?">
          {CREW.map(([id, label, d]) => <button key={id} type="button" aria-pressed={craftProfile(craft) === id} onClick={() => choose(id, hasRoute(id) && id !== 'angeln')}><svg width="28" height="24" viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg><span>{label}</span></button>)}
        </div>
        <div className="tp-ctl tp-from">
          <PickBox label="Startort" value={startId} groups={p.spotGroups} onChange={begin} />
          {kind === 'angel' ? segs('Wo angelst du?', [['Ufer', craft === 'ufer', () => choose('ufer', false)], ['Boot', craft === 'angeln' && !rt, () => choose('angeln', false)], ['Route', rt, () => choose('angeln', true)]])
            : hasRoute(craft) && segs('Route oder Platz', [['Route', rt, () => choose(craft, true)], ['Ein Platz', !rt, () => choose(craft, false)]])}
        </div>
        <div className="tp-res" aria-live="polite">
          {p.noData && !lake ? <><b>Keine Daten</b><p>{p.noData}</p></>
            : !plan || !run ? <><b>{rt && !own && !ideas ? 'Vorschläge werden gerechnet' : 'Dein Ziel fehlt noch'}</b><p>Zeichne mit {tool}, tippe auf die Karte oder nimm einen Vorschlag.</p></>
              : <>
                <b>{rt ? `${dayWord(run.t0, nowMs)} ${hourTx(run.t0)} los, ${hm(run.t0 + plan.totalH * H)} Uhr ${plan.ret < 0 ? 'da' : 'zurück'}` : spanText(run.t0, run.t0 + plan.totalH * H, nowMs)}</b>
                <p className="tp-sub">{rt ? `${way}, ${nmText(plan.route!.km)}, ${longDur(plan.oneWayH)}${plan.ret < 0 ? '' : ' je Weg'}` : zName}</p>
                <p><i className={`sd-dot is-${run.cls}`} /> {verdict}</p>
                {!lake && !waiting && (best < 0 ? !load.loading && <p className="tp-sub">Bis {mid(lastT)} liegt keine {what} innerhalb deiner Grenzen.</p>
                  : sel !== best ? <button type="button" className="sd-btn is-light" onClick={() => setPick(null)}>Beste {what}: {dayWord(all[best].t0, nowMs)} {hourTx(all[best].t0)}</button>
                    : win && <p className="tp-sub">Beste {what}, möglichst bei Tag.{win[1] > win[0] ? ` Es geht auch bei ${rt ? 'Abfahrt' : 'Start'} zwischen ${mid(all[win[0]].t0)} und ${mid(all[win[1]].t0)}.` : ''}</p>)}
                {load.loading && !waiting && <p className="tp-sub">Weitere Stunden laden noch.</p>}
              </>}
        </div>
        {messages.map((m) => <p key={m.text} className="tp-off"><WarnSign /><span><b>{m.title}:</b> {m.text}</span></p>)}
        <h2>Vorschläge</h2>
        <div className="tp-ideas">
          {ideas == null ? <p>Vorschläge werden gerechnet.</p> : !ideas.length ? <p>{from?.lake ? 'Zeichne deine eigene Route auf dem See.' : rt ? 'Kein Ziel in der Nähe liegt innerhalb deiner Grenzen. Zeichne deine eigene Route.' : `In den nächsten Tagen passt es hier und im Umkreis von ${PLACE_REACH_KM} km nicht zu deinen Grenzen.`}</p>
            : ideas.map((q) => {
              const on = rt ? pts.length === 2 && pts[0].spot === startId && pts[1].spot === q.id : pin.spot === q.id, t = on && best >= 0 ? all[best].t0 : nowHour + q.best * H, c = on && best >= 0 ? all[best].cls : q.cls;
              const far = rt ? `${nmText(q.km)}, ${longDur(q.hours)}` : q.km < 1 ? 'dein Startort' : `${Math.round(q.km)} km entfernt`;
              return (
                <button key={q.id} type="button" aria-pressed={on} onClick={() => { const at = at0.get(q.id)!; if (rt) { setHist((h) => [...h, pts].slice(-30)); setPts([start, at]); } else setPin(at); setOwn(false); setAuto(false); setPick(null); setHint(null); refit(); }}>
                  <i className={`sd-dot is-${c}`} /><b>{rt ? `Nach ${q.name}` : q.name}</b><span>{q.best < 0 ? far : `${dayWord(t, nowMs)} ${berlinHour(t)} Uhr`}</span>{q.best >= 0 && <small>{far}</small>}
                </button>
              );
            })}
        </div>
        {!!(finds.length || dry.length) && (
          <ul className="tp-find">
            {!!dry.length && <li className="is-warn"><Icon k="warn" /><span>Der rot gestrichelte Teil liegt auf Land oder in sehr flachem Wasser. Zieh dort am kleinen Punkt, um die Route zu biegen.</span></li>}
            {!waiting && finds.map(([k, t]) => <li key={t}><Icon k={k} /><span>{t}</span></li>)}
          </ul>
        )}
        {run && !waiting && (
          <details className="tp-hours" open={typeof innerWidth === 'undefined' || innerWidth > 900}>
            <summary>Stunde für Stunde</summary>
            <ol>
              {run.rows.map((r, i) => {
                const [m, s] = rowText(r, kind, unit, !!lake, trendAt(r.t)), dir = kind === 'motor' && !r.at.stop ? r.wave?.dir ?? r.wind?.windDir : r.wind?.windDir;
                return <li key={r.t} className={rt && i === Math.floor(boatH) ? 'is-on' : ''} onClick={() => plan && sail((i + 0.01) / plan.totalH)}><b>{hourTx(r.t)}</b><span className="tp-arr">{dir != null && <WindArrow from={dir} color="#0A4853" size={24} />}</span><span>{m}<small>{s}</small></span><i className={`sd-dot is-${r.cls}`} role="img" aria-label={r.cls === 'see' ? 'ohne Einstufung' : r.cls === 'ausserhalb' ? 'außerhalb' : r.cls === 'keine' ? 'keine Daten' : r.cls} /></li>;
              })}
            </ol>
            <p className="sd-fine">{kind === 'motor' && !lake ? 'Der Pfeil zeigt, wohin die Wellen laufen.' : 'Der Pfeil zeigt, wohin der Wind weht.'}{!lake && !pinHours ? ` ${TRIP_WAVE_NOTE}` : ''}</p>
          </details>
        )}
        {official.length > 0 && (
          <details className="tp-hours"><summary>Amtlicher Warnstatus im Wortlaut</summary>
            <div className="tp-words">{official.map((o) => <p key={o.title}><b>{o.title}</b>{o.text && <span>{o.text}</span>}{(o.issued || o.note) && <small>{[o.issued, o.note].filter(Boolean).join('. ')}</small>}</p>)}</div>
          </details>
        )}
        {!lake && <button type="button" className="sd-link" onClick={() => dlg.current?.showModal()}>Meine Grenzen ändern</button>}
        <p className="sd-fine">{craft === 'ufer' ? 'Am Ufer zählt die Welle nicht zu deinen Grenzen. ' : ''}{!lake && rt ? 'Auf der Route zählen Wind, Böen und der gesamte Seegang; Windsee und Steilheit gibt es dort nicht je Stunde. ' : ''}„Passt“ und „knapp“ vergleichen die Vorhersage nur mit deinen Grenzen. Die Linie ist kein Kurs: Tiefen, Tonnen und Sperrgebiete prüft die Seite nicht. Die Strömung verändert die Ankunft nicht. Wind: buscosun Fusion.{lake ? '' : ' Seegang: DWD-Modell. Strömung: BSH-Modell.'} Keine amtliche Warnung, kein Ersatz für den amtlichen Seewetterbericht und keine Navigationsgrundlage. Amtliche Warnungen gehen vor.</p>
      </aside>
      <dialog ref={dlg} className="sd-dialog" aria-label="Meine Grenzen" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div><h2>Meine Grenzen</h2><SeaLimitsEditor profile={p.profile} limits={p.limits} onLimits={p.onLimits} /><button type="button" className="sd-btn" onClick={() => dlg.current?.close()}>Fertig</button></div>
      </dialog>
    </div>
  );
}
