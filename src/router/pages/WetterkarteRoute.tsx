/**
 * `/wetterkarte/:layer?/:ort?` und `/warnungen/:ort?` (`fixedPrimary='warnings'`).
 *
 * SH1: Der Ort steht als lesbares letztes Pfadsegment (`/wetterkarte/wind/muenchen`);
 * nur ein Ort außerhalb der Ortstabelle trägt zusätzlich `ort`/`olat`/`olon`/`land`.
 * Der Slug ist NIE kanonisch und nie in der Sitemap — ein Ortssegment hinter einem
 * UNBEKANNTEN Layer-Slug bleibt eine 404 (`routeForPath`), sonst verschwände jeder
 * Tippfehler still in einem „Ort".
 *
 * Übersetzt Pfad + Query in MapView-Props und schreibt den Kartenzustand zurück:
 *  - Layerwechsel ⇒ `navigate` (pushState: Zurück führt zum vorherigen Layer);
 *  - Stunde / Modell / Kamera ⇒ `history.replaceState`, debounced ≥ 300 ms, am
 *    Router vorbei (kein Re-Render je Pan; `history.state` wird durchgereicht,
 *    weil der Router dort seinen Index hält);
 *  - Zurück/Vorwärts (POP) ⇒ Layer/Stunde/Modell aus der URL in die Karte
 *    spiegeln (`routeLayers`/`routeHour`/`routeModelSource`); die Kamera wird
 *    bewusst NICHT zurückgesetzt.
 *
 * EINE Route mit optionalem Param — bei einem Layerwechsel bleibt dieselbe
 * Route-Instanz stehen, MapView wird nicht remountet (kein `key`!).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType, useParams } from 'react-router';
import type { LayerKey } from '../../MapView';
// E-DB-20 (audit/dashboard.md §11): the map is a lazy chunk of its own. Map views get it through the route loader
// (`router.tsx`, in parallel with this chunk); the dashboard fetches it in the background and mounts it on the switch.
import { loadMapView, loadedMapView } from '../mapViewLoader';
import AppLoader from '../AppLoader';
import { DACH_OVERVIEW_LOCATION } from '../../App';
import type { Country, Location } from '../../types';
import type { ModelSourceState } from '../../fusion/modelSource';
import { isWhitelisted } from '../../fusion/modelCatalog';
import { useAppNav } from '../useAppNav';
import {
  buildMapUrl, layersFromRoute, parseMapSearch, routeForLayers,
  DEFAULT_MAP_LAYER, DEFAULT_MAP_LAYERS, LAYER_SLUGS, type MapCamera,
} from '../urlState';
// SH1: Ort-Slug im Pfad (`/wetterkarte/wind/muenchen`). Die Ortstabelle wird hier
// importiert — dieser Wrapper ist ein LAZY Chunk, `urlState.ts` (eager) bekommt
// die Auflösung injiziert.
import { resolveRoutePlace, slugForPlace } from '../../share/placeTable';
// V-SH-2: „der geteilte Zeitpunkt ist vorbei" gehört auf die EMPFÄNGERseite,
// nicht nur ins Sheet des Absenders.
import StaleLinkNotice from '../../share/StaleLinkNotice';
import NotFoundRoute from './NotFoundRoute';
// Phase DB (audit/dashboard.md §5.1): das Dashboard ist eine ANSICHT dieser Route (`?ansicht=dashboard`), kein eigener
// Pfad — ein Routenwechsel baute MapView ab. Der Zustand steht als durchgereichter Query-Schlüssel in `extra`
// (E-DB-3: kein Eingriff in das eager `urlState.ts` und kein Neubau des Edge-Bündels). Code liegt im eigenen Lazy-Chunk.
import { dashViewOf, dashDetailedOf, dashRangeOf, withDashState, dashStateValid, type DashRange } from '../../dashboard/dashUrl';
import type { DashboardView as DashView } from '../../dashboard/ViewToggle';
const DashboardView = lazy(() => import('../../dashboard/DashboardView'));
const MapViewLazy = lazy(loadMapView);
type MapViewComponent = typeof MapViewLazy | NonNullable<ReturnType<typeof loadedMapView>>['default'];

const CAM_DEBOUNCE_MS = 300;
/** E-DB-20: the map's JS follows the dashboard at the latest this long after it opened, even without a forecast. */
const BACKGROUND_MAP_FALLBACK_MS = 15_000;
/** The loading ring over the dashboard leaves at the latest after this long — the same limit as the covers of the feature pages (`usePageCover`). */
const DASH_COVER_MAX_MS = 20_000;

interface UrlRefs {
  layers: LayerKey[];
  primary: LayerKey | null;
  hour: number;
  model: string | null;
  point: 'fusion' | 'native';
  radar: boolean;
  cam: MapCamera | null;
  place: Location | null;
  country: Country | null;
  extra: Array<[string, string]>;
  /** Welcher Zeitpunkt im Link stand (V-SH-2 / V-SH-13). */
  wantedAtMs: number | undefined;
  /** War er beim Ankommen schon vorbei? */
  timePast: boolean;
}

export default function WetterkarteRoute({ fixedPrimary }: { fixedPrimary?: LayerKey }) {
  const params = useParams<{ layer?: string; ort?: string }>();
  const loc = useLocation();
  const navType = useNavigationType();
  const navigate = useNavigate();
  const nav = useAppNav();
  const base: '/wetterkarte' | '/warnungen' = fixedPrimary ? '/warnungen' : '/wetterkarte';
  // Phase DB: das Dashboard gibt es nur auf der Wetterkarte (E-DB-4), nicht auf `/warnungen`.
  const dashEnabled = !fixedPrimary;

  const parsed = useMemo(() => parseMapSearch(loc.search, Date.now(), isWhitelisted), [loc.search]);
  const slug = fixedPrimary ? LAYER_SLUGS[fixedPrimary] : params.layer;
  // Ort: Pfadsegment (Tabellenort) und/oder `ort`/`olat`/`olon` (freier Ort).
  const routePlace = useMemo(() => resolveRoutePlace(params.ort, parsed.place), [params.ort, parsed.place]);
  const route = useMemo(() => layersFromRoute(slug, parsed.l), [slug, parsed.l]);
  const unknownPrimary = !!slug && !route.primary;
  const urlLayers = useMemo<LayerKey[]>(
    // the path's layer first: the map page reads its main map from the order
    () => (route.noLayers || route.all.length > 0 || !!slug) ? (route.primary ? [route.primary, ...route.all.filter((k) => k !== route.primary)] : route.all) : [...DEFAULT_MAP_LAYERS],
    [route, slug],
  );

  // Laufender Zustand (Quelle für jede geschriebene URL). Initial aus der URL.
  const st = useRef<UrlRefs | null>(null);
  if (!st.current) {
    st.current = {
      layers: urlLayers,
      primary: fixedPrimary ?? route.primary ?? (slug || route.noLayers ? null : DEFAULT_MAP_LAYER),
      hour: parsed.hour ?? 0,
      model: parsed.model,
      point: parsed.point ?? 'fusion',
      radar: parsed.radar ?? true,
      cam: parsed.cam,
      place: routePlace.place,
      country: parsed.country ?? routePlace.place?.country ?? null,
      extra: dashEnabled ? withDashState(parsed.extra, {}) : parsed.extra,
      wantedAtMs: parsed.wantedAtMs,
      timePast: !!parsed.timePast,
    };
  }
  // Jede Navigation, die NICHT diese Komponente geschrieben hat (Zurück/Vorwärts,
  // die Normalisierung in App.tsx, ein Alias, ein Link von außen), macht die URL
  // zur Wahrheit: Refs synchron im Render nachziehen, damit auch die
  // Initial-Props der Karte (bei spätem Mount) aus der aktuellen URL kommen.
  const lastWrittenRef = useRef<string | null>(null);
  const syncedKeyRef = useRef<string | null>(null);
  if (syncedKeyRef.current !== loc.key) {
    const ownWrite = syncedKeyRef.current !== null && lastWrittenRef.current === loc.pathname + loc.search;
    syncedKeyRef.current = loc.key;
    // Used up: coming back to the same URL later (browser back) is not our write, the state has to follow the URL then.
    lastWrittenRef.current = null;
    if (!ownWrite) {
      const s = st.current;
      s.layers = urlLayers;
      s.primary = fixedPrimary ?? route.primary ?? (slug || route.noLayers ? null : DEFAULT_MAP_LAYER);
      s.hour = parsed.hour ?? 0;
      s.model = parsed.model; s.point = parsed.point ?? 'fusion'; s.radar = parsed.radar ?? true;
      s.place = routePlace.place; s.country = parsed.country ?? routePlace.place?.country ?? s.country;
      if (parsed.cam) s.cam = parsed.cam;
      s.extra = dashEnabled ? withDashState(parsed.extra, {}) : parsed.extra;
    }
  }
  const init = st.current;
  // Phase DB: die Ansicht folgt der URL (Umschalten = push, also sieht der Router sie); der Zeitraum wird wie die
  // Stunde per replaceState am Router vorbei geschrieben und steht deshalb im laufenden Zustand `st.extra`.
  const view: DashView = dashEnabled ? dashViewOf(parsed.extra) : 'karte';
  const [, setDashTick] = useState(0);
  const range: DashRange = dashRangeOf(init.extra);
  // Die Karte entsteht erst, wenn sie einmal gebraucht wird (ein Dashboard-Link lädt kein MapLibre), und bleibt danach
  // montiert — beim Zurückwechseln keine Neu-Initialisierung (E-DB-5).
  const mapEverRef = useRef(false);
  if (view === 'karte') mapEverRef.current = true;
  // The component type is fixed once per route instance: the loaded module when it is there (map links — the loader
  // awaited it — or a finished background load), else the lazy wrapper. Switching the type later would remount MapView.
  const mapCompRef = useRef<MapViewComponent | null>(null);
  if (mapEverRef.current && !mapCompRef.current) mapCompRef.current = loadedMapView()?.default ?? MapViewLazy;
  const MapComp = mapCompRef.current;

  const urlOf = useCallback(() => {
    const s = st.current!;
    const slugged = s.place ? slugForPlace(s.place) : null;
    return buildMapUrl({
      primary: fixedPrimary ?? s.primary, layers: s.layers, cam: s.cam, hour: s.hour,
      model: s.model, point: s.point, radar: s.radar, place: s.place, country: s.place ? null : s.country,
      placeSlug: slugged?.slug ?? null, placeInTable: !!slugged?.inTable,
    }, Date.now(), base, s.extra);
  }, [fixedPrimary, base]);

  const push = useCallback(() => { const url = urlOf(); lastWrittenRef.current = url; void navigate(url); }, [navigate, urlOf]);
  const unmountedRef = useRef(false);
  const replaceNow = useCallback(() => {
    // Nie auf eine fremde Route schreiben: nach dem Verlassen (oder wenn ein
    // später Callback der Karte noch eintrudelt) gehört die URL dem nächsten Feature.
    if (unmountedRef.current || !window.location.pathname.startsWith(base)) return;
    const url = urlOf();
    if (url === window.location.pathname + window.location.search) return;
    window.history.replaceState(window.history.state, '', url + window.location.hash);
  }, [urlOf, base]);
  const timer = useRef<number | null>(null);
  const replaceDebounced = useCallback(() => {
    if (unmountedRef.current) return;
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = null; replaceNow(); }, CAM_DEBOUNCE_MS);
  }, [replaceNow]);
  useEffect(() => {
    unmountedRef.current = false;
    return () => { unmountedRef.current = true; if (timer.current != null) window.clearTimeout(timer.current); };
  }, []);

  // Kanonische URL nachziehen: `/wetterkarte` ⇒ `/wetterkarte/wind`; ungültige
  // Parameter fallen still auf Defaults zurück und verschwinden aus der URL.
  useEffect(() => {
    if (unknownPrimary) return;
    // Auch: einen Ort in der reinen Query-Form (Alt-Link, `#m=`-Migration,
    // Geo-Seite von vor SH1) einmal auf die Slug-Form ziehen — danach ist
    // `params.ort` gesetzt und die Bedingung greift nicht erneut.
    const wantsSlugForm = !!parsed.place && !params.ort;
    const dashNonCanonical = dashEnabled && !dashStateValid(parsed.extra);
    if (!slug || parsed.invalid.length || route.invalid.length || routePlace.unresolved || wantsSlugForm || dashNonCanonical) {
      const url = urlOf();
      lastWrittenRef.current = url;
      void navigate(url, { replace: true });
    }
    // Bei jedem Routen-/Slug-Wechsel, den nicht diese Komponente geschrieben hat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.key]);

  const isPop = navType === 'POP';

  const place = routePlace.place;
  const country: Country = parsed.country ?? place?.country ?? 'DE';
  const mapLocation = useMemo<Location>(
    () => place ?? { ...DACH_OVERVIEW_LOCATION, country },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [place?.name, place?.lat, place?.lon, place?.country, country],
  );

  const onLayersChange = useCallback((layers: LayerKey[], added: LayerKey | null) => {
    const s = st.current!;
    s.layers = layers;
    s.primary = fixedPrimary ?? (added ?? routeForLayers(layers, s.primary).primary);
    push();
  }, [push, fixedPrimary]);
  /*
   * V-SH-13: Die Karte meldet mit `reason: 'clamped'`, dass sie die verlangte
   * Stunde nicht halten konnte. Gezählt wird nur die ERSTE Meldung nach dem
   * Ankommen und nur, wenn der Link überhaupt eine Stunde verlangt hat — eine
   * spätere Kürzung entsteht, weil der Nutzer selbst einen Layer abschaltet
   * (kürzerer Horizont), und darüber muss ihm niemand einen Hinweis geben.
   */
  const wantedHourRef = useRef(init.hour);
  const arrivalDoneRef = useRef(false);
  const [horizonAt, setHorizonAt] = useState<number | null>(null);
  const onHourChange = useCallback((h: number, reason?: 'clamped') => {
    const first = !arrivalDoneRef.current;
    arrivalDoneRef.current = true;
    if (first && reason === 'clamped' && wantedHourRef.current > h + 0.15) {
      // Nur WAS verlangt war, nicht was stattdessen gilt: die Schieber-Stunde
      // ist nicht die angezeigte Gültigkeitszeit (der Layer kann kürzer sein,
      // am Bild gesehen: Schieber +23 h, Deck „Stand · Do 02:00"). Die genaue
      // Zeit sagt das Zeit-Deck, der Hinweis sagt nur, dass es nicht die
      // geteilte ist.
      const wanted = st.current!.wantedAtMs;
      if (wanted != null) setHorizonAt(wanted);
    }
    st.current!.hour = h;
    replaceDebounced();
  }, [replaceDebounced]);
  const onViewChange = useCallback((cam: MapCamera) => { st.current!.cam = cam; replaceDebounced(); }, [replaceDebounced]);
  const onModelSourceChange = useCallback((m: ModelSourceState) => {
    const s = st.current!;
    s.country = m.country; s.model = m.perCountry[m.country] ?? null; s.point = m.point; s.radar = m.radar;
    replaceDebounced();
  }, [replaceDebounced]);
  const onSelectLocation = useCallback((l: Location) => {
    const s = st.current!;
    s.place = l; s.country = l.country;
    push();
  }, [push]);
  // Phase DB: Umschalten legt einen Verlaufseintrag an (Zurück kehrt zur vorigen Ansicht zurück); alle übrigen
  // Schlüssel (Ort, `t`, Land/Modell, Kamera, Layer) bleiben stehen.
  const onSelectView = useCallback((v: DashView) => {
    const s = st.current!;
    s.extra = withDashState(s.extra, { view: v });
    push();
  }, [push]);
  // §14: sky dashboard ⇄ detailed page, with a history entry like the view switch.
  const onDetailed = useCallback((on: boolean) => {
    const s = st.current!;
    s.extra = withDashState(s.extra, { detailed: on });
    push();
    window.scrollTo(0, 0);
  }, [push]);
  const onOpenDashboard = useCallback(() => onSelectView('dashboard'), [onSelectView]);
  // Phase DB (§5.3): den Abruf von buscosun Fusion schon hier starten — parallel zum Laden des Dashboard-Chunks, statt
  // erst nach ihm. Derselbe Eintrag wird vom Dashboard übernommen (`forecastStore`, ein Abruf je Ort).
  useEffect(() => {
    if (view !== 'dashboard' || !place) return;
    const p = { name: place.name, lat: place.lat, lon: place.lon, country: place.country };
    void import('../../dashboard/data/forecastStore').then((m) => m.prefetchDashboardForecast(p)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, place?.lat, place?.lon, place?.country]);
  // Jan 15.11.: the buscosun loading ring stays over the dashboard until it is complete (`DashboardView.onComplete`), once per
  // visit of this route — later switches between map and dashboard find the data in memory and show no ring again.
  const [dashShown, setDashShown] = useState(false);
  const onDashComplete = useCallback(() => setDashShown(true), []);
  // E-DB-20: dashboard first, then the map's JS in the background. Since 16.11. it waits for the COMPLETE dashboard (ring
  // gone), not only for the whole forecast: the big map chunk no longer loads while warnings and nowcast are still on
  // the line. At the latest after BACKGROUND_MAP_FALLBACK_MS. Only the JS; mounted on the switch.
  useEffect(() => {
    if (view !== 'dashboard' || loadedMapView()) return;
    // A failed load stays silent here; `loadMapView` forgets it, so the switch to the map tries again.
    const go = () => { void loadMapView().catch(() => {}); };
    let idle = 0;
    let t = 0;
    if (!dashShown) t = window.setTimeout(go, BACKGROUND_MAP_FALLBACK_MS);
    else if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(go, { timeout: 2000 }); // not in Safari
    else t = window.setTimeout(go, 200);
    return () => { if (idle) window.cancelIdleCallback(idle); if (t) window.clearTimeout(t); };
  }, [view, dashShown]);
  useEffect(() => {
    if (view !== 'dashboard' || dashShown) return;
    const t = window.setTimeout(() => setDashShown(true), DASH_COVER_MAX_MS);
    return () => window.clearTimeout(t);
  }, [view, dashShown]);
  const onRangeChange = useCallback((r: DashRange) => {
    const s = st.current!;
    s.extra = withDashState(s.extra, { range: r });
    setDashTick((n) => n + 1);
    replaceDebounced();
  }, [replaceDebounced]);

  if (unknownPrimary) return <NotFoundRoute />;

  const popModel = isPop ? { country: parsed.country ?? place?.country ?? null, model: parsed.model, point: parsed.point ?? 'fusion', radar: parsed.radar ?? true } : undefined;

  return (
    <>
      {view === 'karte' && <StaleLinkNotice at={init.timePast ? init.wantedAtMs : null} shows="die Lage für jetzt" />}
      {view === 'karte' && <StaleLinkNotice reason="horizon" at={horizonAt} />}
      {view === 'dashboard' && (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#EDE6D3' }} aria-busy="true" />}>
          <DashboardView
            place={place}
            country={country}
            range={range}
            onRange={onRangeChange}
            detailed={dashDetailedOf(parsed.extra)}
            onDetailed={onDetailed}
            onSelectView={onSelectView}
            onSelectLocation={onSelectLocation}
            onBack={nav.goHome}
            onOpenFeature={nav.openFeature}
            onComplete={onDashComplete}
          />
        </Suspense>
      )}
      {view === 'dashboard' && <AppLoader cover done={dashShown} />}
      {MapComp && <Suspense fallback={<AppLoader />}><MapComp
        suspended={view === 'dashboard'}
        onOpenDashboard={dashEnabled ? onOpenDashboard : undefined}
        location={mapLocation}
        overview={!place}
        initialActive={init.layers}
        initialHour={init.hour}
        initialView={init.cam}
        initialModelSource={{ country: init.country, model: init.model, point: init.point, radar: init.radar }}
        routeLayers={urlLayers}
        routeHour={isPop ? (parsed.hour ?? 0) : undefined}
        routeModelSource={popModel}
        onLayersChange={onLayersChange}
        onHourChange={onHourChange}
        onViewChange={onViewChange}
        onModelSourceChange={onModelSourceChange}
        onSelectLocation={onSelectLocation}
        onBack={nav.goHome}
        onOpenFeature={nav.openFeature}
      /></Suspense>}
    </>
  );
}
