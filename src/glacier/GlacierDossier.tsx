/**
 * Phase GD (audit/gletscher-dossier-neu.md) — the dossier of one glacier, the short version first: a 3D picture with the state in a sentence, four
 * figures, then weather, snow, ice, change and every value. What the former dossier and the sheet showed stands unchanged in the folds of its topic
 * (nothing is left out); `?gldos=0` brings the former pages back (`GlacierBrief.tsx`).
 *
 * The large view is the SAME map, enlarged (one WebGL context): outlines of every inventory year, the area lost since, tongue and whole glacier,
 * satellite or map, stations, snow line and the before/after divider. Built-in MapLibre means only — no shader, no custom layer.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type maplibregl from 'maplibre-gl';
import './glacierSheet.css';
import './glacierDossier.css';
import { useMediaQuery } from '../mobile/useIsMobile';
import ShareButton from '../share/ShareButton';
import { GLACIER_COUNTRY_LABEL } from './glacierContract';
import { loadOutline, loadSnowpack, loadWeather, loadWeatherHourly } from './glacierClient';
import type { SheetProps } from './GlacierBrief';
import type { GlacierTab } from './glacierState';
import { loadSheetData, pickGeometry, type SheetData } from './glacierSheetData';
import GlacierSheetMap, { type SheetBasemap, type SheetFrame, type SheetMapApi, type SheetSnow, type SheetTint } from './GlacierSheetMap';
import { TabHeute, TabLangzeit, TabQuellen, TabSaison, TabTour } from './GlacierSheetTabs';
import GlacierWeatherCard from './GlacierWeatherCard';
import { useStationView } from './GlacierStationCard';
import { glacierStnSourceRows, STN_MAP_DZ, STN_MAP_KM } from './glacierStationContract';
import { heuteFrame } from './glacierStationMap';
import { bboxOf } from './glacierGeo';
import { loadHeroView, stillTiles, type HeroView } from './glacierHeroView';
import { glacierWeatherFrom } from './glacierFlag';
import { weatherView } from './glacierWeatherView';
import { GLACIER_WEATHER_HOURS, type GlacierWeatherDoc, type GlacierWeatherHourlyDoc } from './glacierWeatherContract';
import type { GlacierSnowpackDoc } from './glacierSnowpackContract';
import { displayName, fmt0, fmt1, fmtKm2, fmtRefYear, fmtSigned } from './glacierView';
import {
  areaChange, cumulativeLength, dateDe, dateDeLong, latestMass, longestLength, massRows, meltView, seasonSummary, seriesCsv, sourceRows, STATE_TEXT, TOUR_DISCLAIMER,
} from './glacierSheetModel';
import {
  areaKm2, atElevation, boxesMeet, changeHeading, cmText, depthRgba, dossierDays, iceHeading, inGeometry, leadSentence, outlinePath, packDepth, outlinePoints, packView, snowHeading, stillPicture, thawBands, thawText, THAW_RGBA, TODAY_COLOUR, tongueBox,
  unionBox, valueRows, YEAR_COLOURS, yearTips, type Box,
} from './glacierDossierView';
import { IcePanel, Mark, NoData, SnowPanel, TrendPanel, ValuesPanel, WeatherPanel } from './GlacierDossierPanels';

const GlacierSatImagery = lazy(() => import('./GlacierSatImagery'));
const GlacierStationsHeute = lazy(() => import('./GlacierStationsHeute'));
const GlacierSnowLadder = lazy(() => import('./GlacierSnowLadder'));

type SectionId = 'wetter' | 'schnee' | 'eis' | 'rueckgang' | 'werte';
const SECTIONS: ReadonlyArray<{ id: SectionId; label: string; tab: GlacierTab }> = [
  { id: 'wetter', label: 'Wetter', tab: 'heute' }, { id: 'schnee', label: 'Schnee', tab: 'heute' }, { id: 'eis', label: 'Eis heute', tab: 'saison' },
  { id: 'rueckgang', label: 'Rückgang', tab: 'langzeit' }, { id: 'werte', label: 'Alle Werte', tab: 'quellen' },
];
const SECTION_OF_TAB: Record<GlacierTab, SectionId> = { wetter: 'wetter', heute: 'wetter', saison: 'eis', tour: 'eis', langzeit: 'rueckgang', quellen: 'werte' };

/** A fold with one of the former building blocks; its content is built when it is opened first (`keep` = at once, the map needs its markers). */
function Fold({ id, title, hint, open: want = false, keep = false, children }: { id: string; title: string; hint: string; open?: boolean; keep?: boolean; children: () => ReactNode }) {
  const [open, setOpen] = useState(want), [seen, setSeen] = useState(want);
  useEffect(() => { if (want) { setOpen(true); setSeen(true); } }, [want]);
  return (
    <details className="gl-nd-fold" id={`gl-nd-${id}`} open={open} onToggle={(e) => { const o = e.currentTarget.open; setOpen(o); if (o) setSeen(true); }}>
      <summary><b>{title}</b><span>{hint}</span></summary>
      {(seen || keep) && <div className="gl-nd-foldbody">{children()}</div>}
    </details>
  );
}
/** Builds its content once it comes near the view (the 10 m satellite picture loads tiles). */
function WhenNear({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '400px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near]);
  return <div ref={ref} className="gl-nd-near">{near ? children : null}</div>;
}
const Toggle = ({ on, off, title, onClick, children }: { on: boolean; off?: boolean; title?: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="gl-nd-tog" aria-pressed={on} disabled={off} title={title} onClick={onClick}>{children}</button>
);
function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: ReadonlyArray<{ v: T; t: string; off?: boolean; title?: string }>; onChange: (v: T) => void }) {
  return <div className="gl-nd-seg" role="group" aria-label={label}>{options.map((o) => <button key={o.v} type="button" aria-pressed={value === o.v} disabled={o.off} title={o.title} onClick={() => onChange(o.v)}>{o.t}</button>)}</div>;
}

export default function GlacierDossier({
  g, build, elevBuild = null, hugBuild = null, byId, satIndex, meltPointer, weatherPointer = null, stationPointer = null, snowPointer = null, official, nowMs, isMobile, bases, state, onState, onBack, allow3d, followed, onFollow, layout = 'page', onOpenSheet, onSwitch,
}: SheetProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const name = displayName(g);

  // --- the still picture: imagery from above at once, the 3D picture over it once it stands ---------------------------------------------
  const [hero, setHero] = useState<HeroView | null | undefined>(undefined);
  const [still, setStill] = useState(false);
  const phone = useMediaQuery('(max-width: 700px)');
  useEffect(() => {
    let alive = true;
    void loadHeroView(g.id).then((v) => { if (alive) setHero(v); });
    const h = window.setTimeout(() => { setHero((v) => v ?? null); }, 2500), show = window.setTimeout(() => setStill(true), 9000);
    return () => { alive = false; window.clearTimeout(h); window.clearTimeout(show); };
  }, [g.id]);
  const above = useMemo(() => stillTiles(hero?.[2] ?? g.lon, hero?.[3] ?? g.lat, Math.max(150, hero?.[7] ?? Math.sqrt(g.area.km2) * 900), phone ? 290 : Math.min(400, window.innerWidth * 0.58 - 130), window.innerWidth / 2 + (phone ? 0 : 220), phone ? 440 : 310), [hero, g, phone]);

  // --- documents: the sheet's own, the run's weather and snowpack, the stations ---------------------------------------------------------
  const [data, setData] = useState<SheetData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setData(null); setLoadError(null);
    void loadSheetData({ g, build, byId, satIndex, meltPointer: meltPointer ?? null, signal: ac.signal, bases, elevBuild, hugBuild })
      .then((d) => { if (!ac.signal.aborted) setData(d); }, (e) => { if (!ac.signal.aborted && (e as Error)?.name !== 'AbortError') setLoadError(String((e as Error)?.message ?? e)); });
    return () => ac.abort();
  }, [g, build, byId, satIndex, meltPointer, bases, elevBuild, hugBuild]);
  const [outlines, setOutlines] = useState<{ own: GeoJSON.Geometry | null; all: GeoJSON.Geometry[] } | null>(null);
  useEffect(() => {
    let alive = true;
    loadOutline(build, g.region, 3, undefined, bases).then((fc) => { if (alive) setOutlines({ own: pickGeometry(fc, g.id), all: fc?.features.map((f) => f.geometry) ?? [] }); }, () => { if (alive) setOutlines({ own: null, all: [] }); });
    return () => { alive = false; };
  }, [g, build, bases]);
  const catalogIds = useMemo(() => new Set(byId.keys()), [byId]);
  const weatherOn = useMemo(() => glacierWeatherFrom(), []);
  const run = weatherOn ? weatherPointer?.run ?? null : null;
  const [daily, setDaily] = useState<GlacierWeatherDoc | null | undefined>(undefined);
  const [hourly, setHourly] = useState<GlacierWeatherHourlyDoc | null | undefined>(undefined);
  const [packDoc, setPackDoc] = useState<GlacierSnowpackDoc | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    setDaily(undefined); setHourly(undefined); setPackDoc(undefined);
    if (!run) { setDaily(null); setHourly(null); setPackDoc(null); return; }
    void loadWeather(run, catalogIds, bases).then((d) => {
      if (!alive) return;
      setDaily(d);
      if (!d) { setHourly(null); return; }
      void loadWeatherHourly(d, g.region, bases).then((h) => { if (alive) setHourly(h); }, () => { if (alive) setHourly(null); });
    }, () => { if (alive) { setDaily(null); setHourly(null); } });
    void loadSnowpack(run, catalogIds, bases).then((d) => { if (alive) setPackDoc(d); }, () => { if (alive) setPackDoc(null); });
    return () => { alive = false; };
  }, [run, g.region, catalogIds, bases]);
  const stn = useStationView(g, stationPointer, byId, nowMs, bases);
  const stnView = stn.state === 'ready' ? stn.view : null;

  // --- derived -----------------------------------------------------------------------------------------------------------------------------
  const wv = useMemo(() => (daily === undefined ? null : !run ? { why: weatherOn ? 'Der Datenspeicher nennt noch keinen Lauf mit dem Wetter am Gletscher.' : 'Das Wetter am Gletscher ist abgeschaltet.' } : weatherView(daily, g.id, nowMs)), [daily, run, weatherOn, g.id, nowMs]);
  const wx = wv && 'row' in wv ? wv : null;
  const pv = useMemo(() => (run ? packView(packDoc, g.id, nowMs) : { why: 'Ohne Wetterlauf gibt es keine Schneehöhe.' }), [packDoc, run, g.id, nowMs]);
  const pack = pv && 'row' in pv ? pv.row : null;
  const today = wx?.day ?? 0;
  const days = useMemo(() => (wx ? dossierDays(wx.t0Ms) : []), [wx]);
  const [day, setDay] = useState(0);
  useEffect(() => { setDay(today); }, [today, g.id]);
  const hourRow = wx && hourly ? hourly.glaciers[g.id] ?? null : null;
  const nowT = useMemo(() => (wx && hourRow && wx.hour >= 0 && wx.hour < GLACIER_WEATHER_HOURS ? hourRow.t.map((a) => a[wx.hour]) : null), [wx, hourRow]);
  const melt = useMemo(() => (data ? meltView(data.melt?.doc ?? null, data.melt?.row ?? null, nowMs) : null), [data, nowMs]);
  const meltWhy = useMemo(() => {
    if (!data) return 'Wird geladen …';
    if (!meltPointer) return 'Der Datenspeicher nennt noch keinen Schmelzlauf.';
    if (data.missing.includes('Schmelzlauf')) return 'Der Schmelzlauf ist nicht ladbar.';
    if (!data.melt) return 'Für diesen Gletscher gibt es in diesem Lauf keine Zeile (kein Nachbar mit Antrieb im Umkreis von 60 km).';
    return melt && !melt.fresh ? `Der letzte Schmelzlauf ist ${melt.ageH} Stunden alt (Grenze 30 Stunden).` : null;
  }, [data, meltPointer, melt]);
  const seasonYear = useMemo(() => { const ys = data ? [...data.seasons.keys()].sort() : []; return ys.length ? ys[ys.length - 1] : null; }, [data]);
  const season = useMemo(() => (data && seasonYear != null && g.klass !== 'C' && g.country !== 'DE' ? seasonSummary(data.seasons.get(seasonYear), g.klass === 'A' ? 'A' : 'B') : null), [data, seasonYear, g]);
  const masses = useMemo(() => (data ? massRows(data.series) : []), [data]);
  const mass = latestMass(masses);
  const lengthSeries = useMemo(() => (data ? longestLength(data.series) : null), [data]);
  const length = useMemo(() => cumulativeLength(lengthSeries), [lengthSeries]);
  const area = useMemo(() => (data ? areaChange(data.series) : null), [data]);
  const areas = useMemo(() => (data?.series.find((s) => s.kind === 'area')?.rows ?? []).flatMap((r) => (r[0] != null && r[1] != null ? [{ year: r[0], v: r[1] }] : [])).sort((a, b) => a.year - b.year), [data]);
  const neighbour = wx && wx.row.f !== 'own' ? byId.get(wx.row.f) : melt && melt.forcing !== 'own' ? byId.get(melt.forcing) : null;
  const neighbourName = neighbour ? displayName(neighbour) : null;

  // --- the map: earlier outlines, lost area, colours by elevation ------------------------------------------------------------------------
  const geometry = data?.geometry ?? outlines?.own ?? null;
  const epochs = useMemo(() => [...(data?.epochs ?? [])].sort((a, b) => a.year - b.year).map((e, i) => ({ ...e, colour: YEAR_COLOURS[i % YEAR_COLOURS.length], km2: areaKm2(e.geometry), shared: (e.ids?.length ?? 0) > 1 })), [data]);
  const oldest = (state.o ? epochs.find((e) => e.year === state.o) : null) ?? epochs[0] ?? null;
  const todayYear = Number(String(g.area.refYear).slice(-4));
  const tipSet = useMemo(() => (geometry && outlines && epochs.length ? yearTips(epochs, geometry, outlines.all, todayYear) : { tips: [], retreatKm: 0 }), [geometry, outlines, epochs, todayYear]);
  const wholeBox = useMemo(() => unionBox([geometry]), [geometry]);
  const tongue = useMemo(() => tongueBox(tipSet.tips, wholeBox), [tipSet, wholeBox]);

  const [full, setFullState] = useState(false);
  const [yearsOn, setYearsOn] = useState<readonly number[] | null>(null);
  const shownYears = useMemo(() => yearsOn ?? (epochs.length > 3 ? [epochs[0].year, epochs.reduce((a, b) => (Math.abs(b.year - 1973) < Math.abs(a.year - 1973) ? b : a)).year] : epochs.map((e) => e.year)), [yearsOn, epochs]);
  const [lostOn, setLostOn] = useState(true);
  const [part, setPart] = useState<'ganz' | 'zunge'>('ganz');
  const [basemap, setBasemap] = useState<SheetBasemap>('satellit');
  const [view3dFailed, setView3dFailed] = useState(false);
  // `v=2d` is the default of the address and therefore not a wish of the visitor: the dossier opens in 3D (V-GD-3)
  const [view, setView] = useState<'2d' | '3d'>(allow3d ? '3d' : '2d');
  const can3d = allow3d && !view3dFailed, view3d = can3d && view === '3d' ? '3d' as const : '2d' as const;
  const [tintKind, setTintKind] = useState<'schnee' | 'tau' | null>(null);
  const [showStations, setShowStations] = useState(false);
  const [selStation, setSelStation] = useState<string | null>(null);
  const [compare, setCompare] = useState<number | null>(null);
  const [snowShare, setSnowShare] = useState<number | null>(null);
  const [mapInst, setMapInst] = useState<maplibregl.Map | null>(null);
  const [probe, setProbe] = useState<string | null>(null);
  const api = useRef<SheetMapApi | null>(null);
  const showEarlier = state.e.includes('o'), showSnowLine = state.e.includes('s');
  const toggleLayer = (l: 'o' | 's') => onState({ e: state.e.includes(l) ? state.e.filter((x) => x !== l) : [...state.e, l] });

  // the enlarged map covers the page: the rest is out of reach for keyboard and screen reader, the focus returns to the button
  /** The divider needs the view from above; without it the former view comes back. */
  const before = useRef<'2d' | '3d' | null>(null);
  const endCompare = useCallback(() => { setCompare(null); if (before.current) { setView(before.current); before.current = null; } }, []);
  const pickView = (v: '2d' | '3d') => { setView(v); onState({ v }); before.current = null; if (v === '3d') setCompare(null); };
  const opener = useRef<HTMLElement | null>(null);
  const setFull = useCallback((v: boolean) => { if (v) opener.current = document.activeElement as HTMLElement | null; else endCompare(); setFullState(v); }, [endCompare]);
  const closeBtn = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!full) return;
    const page = root.current?.closest('.gl-root');
    const others = page ? [...page.children].filter((c) => !c.classList.contains('gl-sheet-map-wrap')) as HTMLElement[] : [];
    others.forEach((c) => { c.inert = true; });
    closeBtn.current?.focus();
    return () => { others.forEach((c) => { c.inert = false; }); opener.current?.focus({ preventScroll: true }); };
  }, [full]);
  const openLarge = (p: 'ganz' | 'zunge') => { setPart(p); setTintKind(null); setProbe(null); setFull(true); };

  const scenes = season?.scenes ?? [];
  const selScene = state.t !== 'heute' ? scenes.find((s) => s.date === state.t) ?? null : null;
  const scene = selScene ?? season?.last ?? null;
  const sceneAge = scene ? Math.floor((nowMs - Date.parse(`${scene.date}T12:00:00Z`)) / 86_400_000) : null;
  const snowLine: SheetSnow | null = useMemo(() => (scene && (sceneAge ?? 99) <= 20 && (scene.state !== 1 || scene.sla != null) ? { sla: scene.sla ?? 0, lo: null, hi: null, state: scene.state, date: scene.date } : null), [scene, sceneAge]);

  const atDay = day === today ? null : day;
  const zf = melt?.fresh ? melt.zf[day] ?? null : null;
  const tint: SheetTint | null = useMemo(() => {
    if (tintKind === 'schnee' && pack) { const v = packDepth(pack, atDay), z = pack.z; return { key: `s${g.id}${atDay ?? 'n'}`, colour: (e) => depthRgba(atElevation(z, v, e)) }; }
    if (tintKind === 'tau' && wx) { const z = wx.row.z, t = wx.row.tx.map((v) => v[day]); return { key: `t${g.id}${day}`, colour: (e) => (atElevation(z, t, e) > 0 ? THAW_RGBA : null) }; }
    if (tintKind === 'tau' && zf != null) return { key: `t${g.id}${zf}`, colour: (e) => (e <= zf ? THAW_RGBA : null) };
    return null;
  }, [tintKind, pack, atDay, zf, g.id, wx, day]);
  const yearLines = useMemo(() => (compare != null ? [] : full ? epochs.filter((e) => shownYears.includes(e.year)) : showEarlier && oldest ? epochs.filter((e) => e.year === oldest.year) : []), [compare, full, epochs, shownYears, showEarlier, oldest]);
  const tips = useMemo(() => (yearLines.length ? tipSet.tips.filter((t) => t.year === todayYear || yearLines.some((y) => y.year === t.year)) : []), [tipSet, yearLines, todayYear]);
  const lostFrom = full && lostOn && compare == null ? yearLines[0] ?? null : null;
  const lost = useMemo(() => (lostFrom && outlines ? { key: `${g.id}${lostFrom.year}`, from: lostFrom.geometry, ice: outlines.all } : null), [lostFrom, outlines, g.id]);
  const lostText = lostFrom && geometry && !lostFrom.shared ? `Seit ${lostFrom.year} sind rund ${fmtKm2(Math.max(0, lostFrom.km2 - areaKm2(geometry)))} verschwunden.` : null;

  // text beside the picture (from 700 px on) or below it
  const wide = !phone;
  const frame = useMemo<SheetFrame | null>(() => {
    const withStations = showStations && stnView;
    const box: Box | null = full && part === 'zunge' && tongue ? tongue : full ? unionBox([geometry, ...yearLines.map((y) => y.geometry)]) : wholeBox;
    if (!box) return null;
    const hf = withStations && part !== 'zunge' ? heuteFrame(geometry ? bboxOf(geometry) : null, stnView.stations) : null;
    const b: [[number, number], [number, number]] = hf ?? [[box[0], box[1]], [box[2], box[3]]];
    const corners = (): [number, number][] => [b[0], b[1], [b[0][0], b[1][1]], [b[1][0], b[0][1]]];
    const line = (x: GeoJSON.Geometry) => { const all = outlinePoints(x), n = Math.ceil(all.length / 160); return all.filter((_, i) => i % n === 0); };
    const points = full && part === 'zunge' && tongue ? tipSet.tips.flatMap((t) => [[t.lon - 0.003, t.lat], [t.lon + 0.003, t.lat], [t.lon, t.lat - 0.002], [t.lon, t.lat + 0.004]] as [number, number][]) : hf || !geometry ? corners() : [...line(geometry), ...(full ? yearLines.flatMap((l) => line(l.geometry)) : [])];
    // a station's sign stands above its point: small on the phone, a card on wide screens
    const [up, side] = !showStations ? [0, 0] : wide ? [190, 70] : [80, 25];
    return { bounds: b, points, padding: full && part === 'zunge' ? { top: 130, right: 200, bottom: 80, left: 120 } : full ? { top: 90 + (wide ? up : 0), right: 80 + side, bottom: 40, left: 50 } : wide ? { top: 40 + up, right: 50 + side, bottom: 40, left: Math.min(490, window.innerWidth * 0.42) } : { top: 28 + up, right: 20 + side, bottom: 290, left: 20 + side } };
  }, [full, part, tongue, tipSet, geometry, yearLines, wholeBox, showStations, stnView, wide]);

  const onProbe = ({ lon, lat, z }: { lon: number; lat: number; z: number | null }) => {
    if (!z || z < 1) { setProbe('Die Höhe an dieser Stelle ist noch nicht geladen.'); return; }
    const h = `Hier: rund ${fmt0(Math.round(z / 10) * 10)} m`;
    if (!geometry || !inGeometry(geometry, lon, lat)) { setProbe(`${h}, neben dem Gletscher.`); return; }
    setProbe(pack ? `${h}, etwa ${cmText(atElevation(pack.z, packDepth(pack, atDay), z))} Schnee im offenen Gelände${atDay != null ? ` Ende ${days[day].long}` : ''} (berechnet, noch nicht nachgemessen).` : `${h}, auf dem Gletscher.`);
  };

  // --- sections: the bar follows the reading position, the address follows the bar ---------------------------------------------------------
  const [active, setActive] = useState<SectionId>('wetter');
  const own = useRef<GlacierTab | null>(null);
  const [openTab, setOpenTab] = useState<GlacierTab | null>(state.tab === 'tour' || state.tab === 'saison' ? state.tab : null);
  const jump = useCallback((id: string) => {
    const el = root.current?.querySelector<HTMLElement>(`#gl-nd-${id}`);
    el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, []);
  const go = (s: (typeof SECTIONS)[number]) => {
    const tab: GlacierTab = layout === 'dossier' && s.tab === 'heute' ? 'wetter' : s.tab;
    own.current = tab; setActive(s.id); onState({ tab }); jump(s.id);
  };
  const ready = data != null;
  const firstTab = useRef(true);
  useEffect(() => {
    // a deep link (`?tab=langzeit`) or browser back moves the page; a click in the bar has moved it already
    if (!ready || own.current === state.tab) return;
    const first = firstTab.current;
    firstTab.current = false; own.current = state.tab;
    if (first && (state.tab === 'heute' || state.tab === 'wetter')) return;
    if (state.tab === 'tour' || state.tab === 'saison') setOpenTab(state.tab);
    const h = window.setTimeout(() => jump(state.tab === 'tour' ? 'tour' : SECTION_OF_TAB[state.tab]), 60);
    return () => window.clearTimeout(h);
  }, [state.tab, ready, jump]);
  useEffect(() => {
    const els = SECTIONS.map((s) => root.current?.querySelector(`#gl-nd-${s.id}`)).filter((e): e is Element => !!e);
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setActive(e.target.id.slice(6) as SectionId); }, { rootMargin: '-25% 0px -65% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  // --- pieces ------------------------------------------------------------------------------------------------------------------------------
  const wait = loadError ? <NoData why={`Das Dossier ist nicht ladbar (${loadError}).`} /> : !data ? <p className="gl-nd-wait" role="status">Wird geladen …</p> : null;
  const lead = leadSentence(melt, pack, days, today);
  const H1 = layout === 'page' ? 'h1' : 'h2';
  const noTint = !data?.dem ? (g.klass === 'C' || g.country === 'DE' ? 'Für diesen Gletscher gibt es kein Höhengitter' : 'Das Höhengitter fehlt') : null;
  const kpis: { id: SectionId; label: string; value: string; note: string; mark: ReactNode; origin: 'model' | 'measured' | 'official' }[] = [
    { id: 'wetter', label: 'Temperatur, Mitte', value: nowT ? `${fmt1(nowT[1])} °C` : wx ? `${fmt0(wx.row.tn[1][today])} bis ${fmt0(wx.row.tx[1][today])} °C` : '—', note: wx ? `${nowT ? 'jetzt' : 'heute'} auf ${fmt0(wx.row.z[1])} m` : wv ? 'keine Daten' : 'wird geladen …', mark: <Mark origin="model" />, origin: 'model' },
    wx?.row.gx ? { id: 'wetter', label: 'Stärkste Böe', value: `${fmt0(wx.row.gx[today])} km/h`, note: 'in 24 Stunden, freie Höhe', mark: <Mark origin="model" />, origin: 'model' }
      : { id: 'wetter', label: 'Nullgradgrenze', value: melt?.fresh && melt.zf[today] != null ? `${fmt0(melt.zf[today]!)} m` : '—', note: melt?.fresh ? 'höchster Stand heute' : data ? 'keine Daten' : 'wird geladen …', mark: <Mark origin="model" />, origin: 'model' },
    { id: 'schnee', label: 'Schnee im Gelände, Mitte', value: pack ? cmText(pack.hs[1]) : '—', note: pack ? 'berechnet, nicht nachgemessen' : pv ? 'keine Daten' : 'wird geladen …', mark: <Mark origin="model" />, origin: 'model' },
    length ? { id: 'rueckgang', label: `Länge seit ${length.from}`, value: `${fmt0(length.total)} m`, note: `gemessen bis ${length.to}`, mark: <Mark origin="measured" />, origin: 'measured' }
      : area ? { id: 'rueckgang', label: `Fläche seit ${area.from[0]}`, value: `${fmtSigned(area.pct, 0)} %`, note: `Inventar ${area.to[0]}`, mark: <Mark origin="official" />, origin: 'official' }
      : { id: 'rueckgang', label: 'Fläche', value: fmtKm2(g.area.km2), note: `Inventar ${fmtRefYear(g.area.refYear)}`, mark: <Mark origin="official" />, origin: 'official' },
  ];
  const follow = <button type="button" className="gl-nd-tog" aria-pressed={followed} onClick={onFollow} aria-label={followed ? `${name} nicht mehr folgen` : `${name} folgen`}><span aria-hidden="true">{followed ? '★' : '☆'}</span>{followed ? ' Gefolgt' : ' Folgen'}</button>;

  const overlay = full && (
    <>
      <div className="gl-nd-ltitle"><b>{name}</b><span>{epochs.length ? `Gletscherrand von ${epochs[0].year} bis ${todayYear}` : `Gletscherrand ${todayYear}, frühere Umrisse gibt es nicht`}</span></div>
      <button ref={closeBtn} type="button" className="gl-nd-lclose" onClick={() => setFull(false)}>Schließen</button>
      <div className="gl-nd-zoom" role="group" aria-label="Karte bewegen">
        <button type="button" aria-label="Näher" onClick={() => api.current?.zoom(0.6)}>+</button>
        <button type="button" aria-label="Weiter weg" onClick={() => api.current?.zoom(-0.6)}>−</button>
        {view3d === '3d' && <button type="button" aria-label="Um 45 Grad drehen" title="Drehen" onClick={() => api.current?.turn(45)}>⟳</button>}
        <button type="button" aria-label="Ansicht zurücksetzen" title="Zurücksetzen" onClick={() => api.current?.reset()}>⌂</button>
      </div>
    </>
  );
  const viewSeg = <Seg label="Ansicht" value={view3d} onChange={pickView} options={[{ v: '3d', t: '3D', off: !can3d, title: can3d ? undefined : '3D ist ausgeschaltet oder wird von diesem Gerät nicht getragen' }, { v: '2d', t: 'Von oben' }]} />;
  const mapNote = compare != null ? `Regler ziehen: links der Umriss ${oldest?.year}, rechts der heutige.`
    : showSnowLine && snowLine ? `Szene ${dateDeLong(snowLine.date)}: ${snowLine.state === 1 ? `Schneegrenze ${fmt0(snowLine.sla)} m` : STATE_TEXT[snowLine.state]}${snowShare != null ? `, ${Math.round(snowShare * 100)} % der Fläche mit Schnee` : ''}.` : null;
  const bar = (
    <div className="gl-nd-lbar">
      {epochs.length > 0 && (
        <div className="gl-nd-years" role="group" aria-label="Gletscherrand im Jahr">
          {epochs.map((e) => (
            <button key={e.year} type="button" aria-pressed={shownYears.includes(e.year)} style={{ ['--c' as string]: e.colour }} title={e.source || undefined}
              onClick={() => setYearsOn(shownYears.includes(e.year) ? shownYears.filter((y) => y !== e.year) : [...shownYears, e.year])}>{e.year}<small>{fmtKm2(e.km2)}{e.shared ? ' *' : ''}</small></button>
          ))}
          <span className="is-today" style={{ ['--c' as string]: TODAY_COLOUR }}>{todayYear}<small>{fmtKm2(g.area.km2)}</small></span>
        </div>
      )}
      <div className="gl-nd-tools">
        {epochs.length > 0 && <Toggle on={lostOn && compare == null} onClick={() => { setLostOn((v) => !v || compare != null); if (compare != null) endCompare(); }}>Verlorene Fläche</Toggle>}
        {viewSeg}
        {tongue && <Seg label="Ausschnitt" value={part} onChange={setPart} options={[{ v: 'ganz', t: 'Ganz' }, { v: 'zunge', t: 'Zunge' }]} />}
        <Seg label="Bild" value={basemap} onChange={setBasemap} options={[{ v: 'satellit', t: 'Satellit' }, { v: 'karte', t: 'Karte' }]} />
        {oldest && <Toggle on={compare != null} onClick={() => { if (compare == null) { before.current = view; setView('2d'); setCompare(0.5); } else endCompare(); }}>Vorher – nachher</Toggle>}
        {stnView && <Toggle on={showStations} onClick={() => setShowStations((v) => !v)}>Stationen</Toggle>}
        {g.klass === 'A' && g.country !== 'DE' && <Toggle on={showSnowLine && !!snowLine} off={!snowLine || !data?.dem} title={snowLine ? undefined : 'keine klare Szene in den letzten 20 Tagen'} onClick={() => toggleLayer('s')}>Schneegrenze</Toggle>}
        {showSnowLine && scenes.length > 0 && <Seg label="Zeitpunkt" value={selScene?.date ?? 'heute'} onChange={(t) => onState({ t })} options={[{ v: 'heute', t: 'Jüngste' }, ...scenes.slice(-3).reverse().map((s) => ({ v: s.date, t: dateDe(s.date) }))]} />}
      </div>
      <p>{[probe, mapNote, lostText, 'Die Linien liegen auf dem heutigen Gelände.', epochs.some((e) => e.shared) ? '* Damals mit Nachbargletschern zusammengewachsen, die Fläche ist nicht direkt vergleichbar.' : null].filter(Boolean).join(' ')}</p>
    </div>
  );
  const map = hero !== undefined && (
    <GlacierSheetMap g={g} geometry={geometry} earlier={oldest} showEarlier={false} snow={snowLine} showSnow={showSnowLine && full} dem={data?.dem ?? null} view={view3d} basemap={basemap} compare={compare} onCompare={setCompare}
      onSnowShare={setSnowShare} onView3dFailed={() => setView3dFailed(true)} gated frame={frame} onMap={setMapInst}
      extra={{ years: yearLines, tips, lost, tint: full ? null : tint, full, onFull: (v) => (v ? openLarge('ganz') : setFull(false)), overlay, bar, api, onProbe, hero, onStill: () => setStill(true) }} />
  );

  // still picture of the lost tongue (imagery export of the same service, lines as SVG): readable without opening the large view
  const pic = useMemo(() => {
    const box = tongue ?? (tipSet.retreatKm > 0.03 ? unionBox([geometry, ...epochs.map((e) => e.geometry)]) : null);
    if (!box || !geometry || !outlines) return null;
    const w = isMobile ? 900 : 1440, h = isMobile ? 780 : 760, still = stillPicture(box, w, h);
    const lines = epochs.length > 3 ? epochs.filter((e) => shownYears.includes(e.year) || e === epochs[0]) : epochs;
    return {
      w, h, url: still.url, tips: tipSet.tips.filter((t) => t.year === todayYear || lines.some((l) => l.year === t.year)).map((t) => ({ ...t, at: still.xy(t.lon, t.lat) })),
      ice: outlines.all.filter((x) => { const b = bboxOf(x); return b != null && boxesMeet(b as Box, still.box); }).map((x) => outlinePath(x, still)).join(''),
      paths: lines.map((e) => ({ year: e.year, colour: e.colour, d: outlinePath(e.geometry, still) })), today: outlinePath(geometry, still), whole: !tongue,
    };
    // the picture keeps its lines while the large view is used
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tongue, tipSet, geometry, outlines, epochs, isMobile, todayYear]);

  const rows = useMemo(() => valueRows({ g, days, engine: daily?.engine.name ?? null, wx: wx?.row ?? null, nowT, pack, melt, stations: stnView, season, area, length, lengthSource: lengthSeries?.source ?? null, mass: masses, hug: data?.hug ?? null, proj: data?.proj ?? null }),
    [g, days, daily, wx, nowT, pack, melt, stnView, season, area, length, lengthSeries, masses, data]);
  const srcRows = useMemo(() => (data ? sourceRows({ g, hasLength: !!length, hasMass: !!mass, area, melt, season, clima: !!data.clima, proj: !!data.proj, anomaly: false, mass, lengthSeries, nowMs, elev: data.elev, hug: data.elev ? data.hug : null }) : []), [data, g, length, mass, area, melt, season, lengthSeries, nowMs]);
  const csv = () => {
    if (!data) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([seriesCsv(g, data.series, new Date(nowMs).toISOString().slice(0, 10))], { type: 'text/csv;charset=utf-8' }));
    a.download = `${g.id}-reihen.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const stnWhy = stn.state === 'loading' ? 'Stationen werden geladen …' : stn.state === 'error' ? 'Die Zuordnung der Messstationen ist nicht ladbar.' : !stationPointer ? 'Der Datenspeicher nennt noch keine Stationsmessungen.'
    : `Bis ${STN_MAP_KM} km vom Rand und höchstens ${STN_MAP_DZ} m über oder unter der Höhenspanne des Gletschers steht keine Messstation.`;

  const body = (
    <div ref={root} className="gl-nd" data-glacier={g.id} data-dossier="neu">
      <header className="gl-nd-hero">
        <div className="gl-nd-above" aria-hidden="true">{above.tiles.map((t) => <img key={t.key} src={`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${t.key}`} alt="" width={above.size + 1} height={above.size + 1} style={{ left: t.x, top: t.y }} />)}{geometry && <svg><path d={outlinePath(geometry, { xy: above.xy, box: [-180, -90, 180, 90] })} fill="none" stroke={TODAY_COLOUR} strokeWidth="2.4" /></svg>}</div>
        <div className={`gl-nd-stage gl-sheet-map${still ? ' is-still' : ''}`}>{map}</div>
        <div className="gl-nd-w gl-nd-herotx">
          <H1 style={{ ['--nd-word' as string]: Math.max(...name.split(/[\s-]/).map((x) => x.length)) }}>{name}</H1>
          <p className="gl-nd-sub">{GLACIER_COUNTRY_LABEL[g.country]}, {fmtKm2(g.area.km2)}, {fmt0(g.z[0])} bis {fmt0(g.z[2])} m</p>
          {lead && <p className="gl-nd-lead" data-origin="model">{lead}</p>}
          <button type="button" className="gl-nd-open" onClick={() => openLarge('ganz')}>{epochs.length ? 'Große Ansicht mit früheren Rändern' : 'Große Ansicht'}</button>
        </div>
      </header>
      <div className="gl-nd-ctl"><div className="gl-nd-w">
        {viewSeg}
        <div className="gl-nd-tools">
          <Toggle on={tintKind === 'schnee'} off={!pack || !!noTint} title={noTint ?? (pv && 'why' in pv ? pv.why : undefined)} onClick={() => setTintKind((v) => (v === 'schnee' ? null : 'schnee'))}>Schneehöhe</Toggle>
          <Toggle on={tintKind === 'tau'} off={(zf == null && !wx) || !!noTint} title={noTint ?? undefined} onClick={() => setTintKind((v) => (v === 'tau' ? null : 'tau'))}>Tauwetter</Toggle>
          {oldest && <Toggle on={showEarlier} onClick={() => toggleLayer('o')}>Umriss {oldest.year}</Toggle>}
          {stnView && <Toggle on={showStations} onClick={() => setShowStations((v) => !v)}>Stationen</Toggle>}
        </div>
        <p className="gl-nd-ctlnote" aria-live="polite">{tintKind === 'schnee' && pack ? <><span className="gl-nd-ramp" aria-hidden="true" /> wenig Schnee bis 4 m, {atDay == null ? 'jetzt' : `Ende ${days[day].long}`}. Offenes Gelände auf dieser Höhe, zwischen drei Modellhöhen verteilt, noch nicht nachgemessen.</>
          : tintKind === 'tau' && wx && days[day] ? `Orange, ${day === today ? 'heute' : days[day].long}: ${thawText(thawBands(wx.row.z, wx.row.tx.map((v) => v[day]), g.z[0], g.z[2]), g.z[0], g.z[2])} am wärmsten Punkt des Tages.`
          : tintKind === 'tau' && zf != null ? `Orange: über 0 °C, bis ${fmt0(zf)} m.` : data && noTint ? `${noTint}, darum fehlen die Farben für Schnee und Tauwetter.` : 'Drehen, zoomen und Höhen ablesen: in der großen Ansicht.'}</p>
      </div></div>
      <div className="gl-nd-kpis">{kpis.map((k) => (
        <button key={k.label} type="button" onClick={() => go(SECTIONS.find((s) => s.id === k.id)!)}><span>{k.label}{k.mark}</span><b data-origin={k.origin}>{k.value}</b><small>{k.note}</small></button>
      ))}</div>
      <nav className="gl-nd-nav" aria-label="Themen des Dossiers"><div className="gl-nd-w">{SECTIONS.map((s) => <button key={s.id} type="button" className={active === s.id ? 'is-on' : ''} aria-current={active === s.id ? 'true' : undefined} onClick={() => go(s)}>{s.label}</button>)}</div></nav>

      <div className="gl-nd-w">
        {data && data.missing.length > 0 && <p className="gl-nd-fine" role="note">Nicht ladbar: {data.missing.join(', ')}.</p>}
        <section id="gl-nd-wetter" aria-label="Wetter" data-tab="wetter">
          <h2>{wx ? `Heute ${fmt0(wx.row.tn[1][today])} bis ${fmt0(wx.row.tx[1][today])} °C in der Mitte des Gletschers` : 'Wetter am Gletscher'}</h2>
          <p className="gl-nd-ans">{wx ? 'Tag antippen: Bild und Werte wechseln mit.' : 'Temperatur, Wind und Niederschlag nach Höhe.'}</p>
          {wx && days[day] ? <WeatherPanel g={g} hyp={data?.hyp ?? null} row={wx.row} pack={pack} melt={melt} days={days} today={today} day={day} onDay={setDay} nowT={nowT} stations={stnView} neighbourName={neighbourName} />
            : <div className="gl-nd-card">{wv && 'why' in wv ? <NoData why={wv.why} /> : <p className="gl-nd-wait" role="status">Wird geladen …</p>}</div>}
          {weatherOn && <Fold id="stunden" title="Stunden und alle Wetterwerte" hint="48 Stunden Verlauf, 14 Tage als Tabelle">{() => <GlacierWeatherCard g={g} pointer={weatherPointer} byId={byId} nowMs={nowMs} bases={bases} />}</Fold>}
          <Fold id="stationen" title="Messstationen in der Nähe" hint={stnView ? `${stnView.stations.length} ${stnView.stations.length === 1 ? 'Station' : 'Stationen'}, gemessen` : 'keine'} keep={!!stnView}>
            {() => (stnView ? <Suspense fallback={<p className="gl-nd-wait" role="status">Stationen werden geladen …</p>}><GlacierStationsHeute g={g} view={stnView} map={mapInst} geometry={geometry} show={showStations} view3d={view3d === '3d'} nowMs={nowMs} selected={selStation} onSelect={setSelStation} /></Suspense> : <p>{stnWhy}</p>)}
          </Fold>
        </section>

        <section id="gl-nd-schnee" aria-label="Schnee" data-tab="schnee">
          <h2>{snowHeading(pack)}</h2>
          <p className="gl-nd-ans">{pack ? 'Schnee im offenen Gelände auf der Höhe von Zunge, Mitte und oberem Rand, daneben ein Mensch zum Vergleich.' : 'Schneehöhe und Neuschnee nach Höhe.'}</p>
          {pack && pv && 'row' in pv && days[day] ? <SnowPanel row={pack} note={pv.note} days={days} today={today} day={day} onDay={setDay} stations={stnView} />
            : <div className="gl-nd-card">{pv && 'why' in pv ? <NoData why={pv.why} /> : wx === null && wv ? <NoData why="Ohne frischen Wetterlauf gibt es keine Schneehöhe." /> : <p className="gl-nd-wait" role="status">Wird geladen …</p>}</div>}
          <Fold id="leiter" title="Schnee nach Höhe im Detail" hint="Neuschnee als Wasserwert, Schneefallgrenze, Stationen, Schneeanalyse">
            {() => <Suspense fallback={<p className="gl-nd-wait" role="status">Wird geladen …</p>}><GlacierSnowLadder g={g} snowPointer={snowPointer} weatherPointer={weatherPointer} byId={byId} stations={stnView?.stations ?? null} nowMs={nowMs} bases={bases} /></Suspense>}
          </Fold>
        </section>

        <section id="gl-nd-eis" aria-label="Eis heute" data-tab="eis">
          <h2>{iceHeading(melt)}</h2>
          <p className="gl-nd-ans">Drei Fragen zum Zustand der Oberfläche, dazu das jüngste Satellitenbild.</p>
          {wait ?? <IcePanel g={g} melt={melt} meltWhy={meltWhy} season={season} nowMs={nowMs} tongueMin={wx?.row.tn[0] ?? null} />}
          <div className="gl-nd-card gl-nd-sat"><h3>Satellitenbild der letzten 30 Tage</h3>
            <WhenNear><Suspense fallback={<p className="gl-nd-wait" role="status">Satellitenbild wird geladen …</p>}><GlacierSatImagery lat={g.lat} lon={g.lon} name={name} nowMs={nowMs} /></Suspense></WhenNear>
          </div>
          {data && <>
            <Fold id="schmelze" title="Schmelzindex im Detail" hint="14 Tage mit Spanne, Nullgradgrenze, Satellitenzahlen">{() => <TabHeute g={g} melt={melt} meltWhy={meltWhy} season={season} nowMs={nowMs} neighbourName={neighbourName} />}</Fold>
            <Fold id="saison" title="Die Saison" hint="Schneegrenze je Szene gegen das Band 2000 bis 2025" open={openTab === 'saison'}>{() => <TabSaison g={g} data={data} year={seasonYear} selDate={selScene?.date ?? null} mass={mass} />}</Fold>
            <Fold id="tour" title="Für die Tourenplanung" hint="Werte ohne Urteil über Begehbarkeit" open={openTab === 'tour'}>{() => <TabTour g={g} melt={melt} season={season} nowMs={nowMs} bandZ={g.z} />}</Fold>
          </>}
        </section>

        <section id="gl-nd-rueckgang" aria-label="Rückgang" data-tab="langzeit">
          <h2>{changeHeading(length, area)}</h2>
          <p className="gl-nd-ans">Blickwinkel wählen, das Diagramm wechselt mit.</p>
          {wait ?? <TrendPanel length={length} areas={areas} areaSrc={g.area.source} hug={data?.hug ?? null} mass={masses} proj={data?.proj ?? null} />}
          {pic && (
            <figure className="gl-nd-pic">
              <div>
                <img src={pic.url} width={pic.w} height={pic.h} loading="lazy" alt={`Satellitenbild ${pic.whole ? 'des Gletschers' : 'der Gletscherzunge'} mit den Rändern von ${pic.paths.map((p) => p.year).join(', ')} und ${todayYear}`} />
                <svg viewBox={`0 0 ${pic.w} ${pic.h}`} aria-hidden="true">
                  <mask id={`m-${g.id}`}><rect width={pic.w} height={pic.h} fill="#fff" /><path d={pic.ice} fill="#000" fillRule="evenodd" /></mask>
                  {pic.paths[0] && <path d={pic.paths[0].d} fill="#FF7A45" fillOpacity=".36" fillRule="evenodd" mask={`url(#m-${g.id})`} />}
                  {[...pic.paths, { year: todayYear, colour: TODAY_COLOUR, d: pic.today }].map((p) => <g key={p.year} fill="none" strokeLinejoin="round"><path d={p.d} stroke="#10181B" strokeOpacity=".6" strokeWidth="7" /><path d={p.d} stroke={p.colour} strokeWidth="3.6" /></g>)}
                </svg>
                {pic.tips.filter((t, i, a) => !a.slice(0, i).some((q) => Math.abs(q.at[0] - t.at[0]) < pic.w * 0.08 && Math.abs(q.at[1] - t.at[1]) < pic.h * 0.05)).map((t) => <span key={t.year} className="gl-nd-tip" style={{ left: `${(t.at[0] / pic.w) * 100}%`, top: `${(t.at[1] / pic.h) * 100}%`, ['--c' as string]: t.colour }}>{t.year}</span>)}
                <button type="button" className="gl-nd-open" onClick={() => openLarge(tongue ? 'zunge' : 'ganz')}>{pic.whole ? 'Groß öffnen' : 'Zunge groß öffnen'}</button>
              </div>
              <figcaption>Orange: Eis aus dem Jahr {pic.paths[0]?.year}, das heute fehlt. Umrisse: {[...new Set(epochs.map((e) => e.source).filter(Boolean))].join(', ') || 'frühere Inventare'} und {g.area.source}. Bild: Esri World Imagery, das Aufnahmedatum wechselt je Gebiet.</figcaption>
            </figure>
          )}
          {data && <Fold id="langzeit" title="Langzeit im Detail" hint="Höhe, Volumen und Masse 2000 bis 2019, amtlicher Status, CSV und Bild">
            {() => <div id="gl-tabpanel"><TabLangzeit g={g} area={area} length={length} proj={data.proj} elev={data.elev} hug={data.hug} compareYear={null} compareOn={false} onCompare={() => undefined} noCompare official={official} status={g.status ?? null} hasSeries={data.series.length > 0} onCsv={csv} /></div>}
          </Fold>}
        </section>

        <section id="gl-nd-werte" aria-label="Alle Werte" data-tab="quellen">
          <h2>Alle Werte, mit Herkunft</h2>
          <p className="gl-nd-ans">Jede Zahl dieses Gletschers, durchsuchbar.</p>
          {wait ?? <ValuesPanel rows={rows} />}
          {data && <Fold id="quellen" title="Quellen und Lizenzen" hint="Herkunft, Stand und Lizenz jeder Zahl">
            {() => <TabQuellen rows={srcRows} sources={data.elev && data.sources ? [...data.sources, (data.hug ?? data.elev).source] : data.sources} more={stationPointer ? glacierStnSourceRows() : undefined} elev={!!data.elev} />}
          </Fold>}
        </section>
      </div>
      <footer className="gl-nd-foot"><div className="gl-nd-w">
        {layout === 'dossier' && (
          <div className="gl-nd-tools gl-nd-acts">
            {onSwitch && <button type="button" className="gl-nd-tog" onClick={onSwitch}>Gletscher wechseln</button>}
            {follow}
            {onOpenSheet && <button type="button" className="gl-nd-tog" onClick={onOpenSheet}>Eigene Seite</button>}
            <button type="button" className="gl-nd-tog" onClick={onBack}>Zur Karte</button>
          </div>
        )}
        <p><strong>Kein Urteil über Begehbarkeit.</strong> {TOUR_DISCLAIMER.replace('Kein Urteil über Begehbarkeit. ', '')}</p>
        <p><a href="https://www.alpenvereinaktiv.com/de/" target="_blank" rel="noopener noreferrer">Alpenvereinaktiv: Touren und Sperrungen ↗</a><a href="https://lawinen.report/" target="_blank" rel="noopener noreferrer">Lawinenreport Euregio (Winter) ↗</a></p>
        <p>Flächen tragen das Bezugsjahr ihres Inventars; Länder sind nicht gleichzeitig. Kein amtliches Warnprodukt.{daily ? ` Rechenlauf ${dateDeLong(daily.runAt.slice(0, 10))}, ${daily.runAt.slice(11, 16)} UTC, ${daily.engine.name}.` : ''}</p>
      </div></footer>
    </div>
  );
  if (layout === 'dossier') return body;
  return (
    <div className="gl-main gl-sheet">
      <header className="gl-topbar gl-sheet-top">
        <button type="button" className="gl-btn" onClick={onBack} aria-label="Zurück zur DACH-Lage"><span aria-hidden="true">←</span> DACH-Lage</button>
        <div className="gl-grow" />
        <button type="button" className={`gl-btn gl-follow${followed ? ' is-on' : ''}`} aria-pressed={followed} onClick={onFollow} aria-label={followed ? `${name} nicht mehr folgen` : `${name} folgen`}><span aria-hidden="true">{followed ? '★' : '☆'}</span>{followed ? ' Gefolgt' : ' Folgen'}</button>
        <ShareButton className="gl-btn" text={isMobile ? undefined : 'Teilen'} compact={isMobile} />
      </header>
      <div className="gl-nd-scroll">{body}</div>
    </div>
  );
}
