/**
 * Der Data-Router (React Router 7, `createBrowserRouter`).
 *
 * Jede Seite ist eine `lazy`-Route (eigener Chunk, geladen beim ersten Aufruf);
 * `HydrateFallback` überbrückt den ersten Chunk-Download. Alias-Pfade gibt es
 * auch clientseitig (`<Navigate replace>`), damit `vite dev`/`vite preview` sich
 * wie die Netlify-301 verhalten. `createAppRouter()` ist eine Funktion, weil
 * `main.tsx` VORHER die Legacy-Hash-Migration laufen lässt — der Router liest
 * `window.location` beim Erzeugen.
 */
import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { createBrowserRouter, isRouteErrorResponse, Navigate, useLocation, useRouteError, type LoaderFunctionArgs, type RouteObject } from 'react-router';
import App from '../App';
import AppLoader from './AppLoader';
import { CROSS_ALIASES, ROUTES, ROUTE_BY_ID, routeForPath, type RouteId } from './routes';
import { warmRouteData } from './prefetch';
import { loadMapView } from './mapViewLoader';
import { isDashboardSearch } from '../dashboard/viewKey';
// Lazy: Block + CSS hängen nicht am Start-Bundle (Budget-Ratschen eagerJs/eagerCss).
const RouteSeoBlock = lazy(() => import('./RouteSeoBlock'));

/**
 * `warm`: LE1/H2 — sobald React Router die Route auflöst (beim Erstaufruf: direkt
 * nach `index.js`, VOR dem Download des Seiten-Chunks), startet der Frühstart
 * der Datenabrufe dieser Seite (`prefetch.ts`). Fehler dort bleiben ohne Folge
 * — die Seite lädt dann wie bisher selbst.
 */
/**
 * SEO/GEO 2026 (E2): hinter jede Seite kommt `RouteSeoBlock` („Über diese Ansicht") —
 * derselbe Text wie in der Route-Shell, im gerenderten DOM. Der Block entscheidet
 * selbst, ob er für die Route etwas zeigt (Home/noindex: nichts).
 */
const withSeo = (C: ComponentType): ComponentType => {
  const Wrapped = () => (<><C /><Suspense fallback={null}><RouteSeoBlock /></Suspense></>);
  Wrapped.displayName = `WithSeo(${C.displayName ?? C.name ?? 'Page'})`;
  return Wrapped;
};
const page = (load: () => Promise<{ default: ComponentType }>, warm?: RouteId) => ({
  lazy: {
    Component: async () => {
      if (warm && typeof window !== 'undefined') {
        try { warmRouteData(warm, window.location.pathname, window.location.search); } catch { /* Frühstart ist Bonus */ }
      }
      // React Router drops an error of this loader and renders nothing: hand it to `RouteError` instead.
      try { return withSeo((await load()).default); } catch (e) { return () => { throw e; }; }
    },
  },
});

/**
 * E-DB-20 (audit/dashboard.md §11): `MapView` is a lazy chunk of its own. Map views wait for it in parallel with the
 * route chunk (the loader reads the TARGET URL, also on in-app navigation), so the map arrives as before. The
 * dashboard view (`?ansicht=dashboard`, Wetterkarte only) skips it; the route fetches it in the background later.
 * No revalidation: the loader returns no data, it only gates the first render of a new match.
 */
const mapFirst = (dashboardView: boolean) => ({
  loader: ({ request }: LoaderFunctionArgs) =>
    (dashboardView && isDashboardSearch(new URL(request.url).search) ? null : loadMapView().then(() => null)),
  shouldRevalidate: () => false,
});

/**
 * Regenradar: the `MapView` chunk starts in parallel with the route chunk (it used to start only after the page had
 * rendered, a second round trip), but the route does not wait for it — the deck renders and starts the nowcast fetch at
 * once and shows its own "Karte wird geladen" meanwhile. `?rr=legacy` (own radar map) does not need it.
 */
const mapPrefetch = {
  loader: ({ request }: LoaderFunctionArgs) => {
    // Since the HD rain radar (audit/hd-regenradar.md) only the detailed view needs it.
    if (/[?&](detail=|rrhd=0)/.test(request.url) && !/[?&]rr=legacy/.test(request.url)) void loadMapView().catch(() => {});
    return null;
  },
  shouldRevalidate: () => false,
};

function AliasRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash }} replace />;
}

/**
 * After a deploy a tab that is still open asks for chunk names that no longer exist (Safari: "Importing a module script
 * failed."). Loading the page again fetches the new version — once; within a minute of that the error is shown instead.
 */
let reloading = false;   // outside the view: React may mount the error view twice
function staleChunk(msg: string): boolean {
  if (reloading) return true;
  if (!navigator.onLine || !/module script|dynamically imported|preload CSS/i.test(msg)) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem('bs-reload')) < 60_000) return false;
    sessionStorage.setItem('bs-reload', String(Date.now()));
    return (reloading = true);
  } catch { return false; }   // no storage, no memory of the first try: never risk a loop
}

/**
 * A "not found" answer under `/assets/` carries `immutable` and sticks in the browser, on WebKit even across a reload:
 * ask the network again for every script and style that did not arrive, then load the page.
 */
async function reloadFresh() {
  const bad = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter((e) => /\/assets\/.+\.(js|css)$/.test(e.name) && !(e.responseStatus >= 200 && e.responseStatus < 400));
  await Promise.race([
    Promise.allSettled(bad.map((e) => fetch(e.name, { cache: 'reload' }))),
    new Promise((done) => setTimeout(done, 5000)),
  ]);
  window.location.reload();
}

function RouteError() {
  const err = useRouteError();
  const msg = isRouteErrorResponse(err) ? `${err.status} ${err.statusText}` : err instanceof Error ? err.message : 'Unbekannter Fehler';
  const again = staleChunk(msg);
  useEffect(() => { if (again) void reloadFresh(); }, [again]);
  if (again) return <p style={{ padding: '40vh 1rem', textAlign: 'center' }}>Neue Version wird geladen …</p>;
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--cream-50, #FAF6EA)', color: 'var(--ink-900, #2C2A26)', fontFamily: 'var(--font-base, system-ui, sans-serif)', padding: '1.5rem' }}>
      <div style={{ maxWidth: 560 }}>
        <h1 style={{ fontSize: '1.6rem', margin: '0 0 .5rem' }}>Diese Ansicht konnte nicht geladen werden.</h1>
        <p style={{ color: 'var(--stone-600, #5C5447)' }}>{msg}</p>
        <p><a href="/" style={{ color: 'var(--terracotta-700, #A85E2E)' }}>Zur Startseite</a> · <a href={window.location.pathname} onClick={(e) => { e.preventDefault(); void reloadFresh(); }} style={{ color: 'var(--terracotta-700, #A85E2E)' }}>Neu laden</a></p>
      </div>
    </main>
  );
}

/**
 * Pfadmuster einer Route: optionaler Sub-Parameter, danach — für Routen mit
 * `place: true` (SH1) — ein optionaler Ort-Slug. React Router erlaubt mehrere
 * optionale Segmente hintereinander; welche Kombination wirklich gültig ist,
 * entscheidet `routeForPath()` bzw. die Seite (ein Ort ohne Layer ist keine).
 */
const sub = (id: keyof typeof ROUTE_BY_ID) => {
  const r = ROUTE_BY_ID[id];
  return r.path.slice(1)
    + (r.subParam ? `/:${r.subParam}?` : '')
    + (r.place ? '/:ort?' : '');
};

export function createAppRouter() {
  const aliasRoutes: RouteObject[] = ROUTES.flatMap((r) =>
    r.aliases.map((a) => ({ path: decodeURIComponent(a).slice(1), element: <AliasRedirect to={r.path} /> })),
  );
  // Cross-Aliase, die auf einen ANDEREN Pfad zeigen (`/route/3d` → `/tourenplanung/3d`).
  // In Prod erledigt das die 301 in `netlify.toml`; clientseitig nur für die, die
  // keine echte Route treffen — `/wetterkarte/warnungen` ist eine echte Sub-Route
  // und bleibt bewusst stehen (sonst remountet der Layerwechsel die Karte, RT1).
  const crossAliasRoutes: RouteObject[] = CROSS_ALIASES
    .filter(([from]) => !routeForPath(from, false))
    .map(([from, to]) => ({ path: from.slice(1), element: <AliasRedirect to={to} /> }));
  const routes: RouteObject[] = [
    {
      path: '/',
      Component: App,
      HydrateFallback: AppLoader,
      ErrorBoundary: RouteError,
      children: [
        { index: true, ...page(() => import('./pages/HomeRoute')) },
        { path: sub('wetterkarte'), ...page(() => import('./pages/WetterkarteRoute'), 'wetterkarte'), ...mapFirst(true) },
        { path: sub('warnungen'), ...page(() => import('./pages/WarnungenRoute'), 'warnungen'), ...mapFirst(false) },
        { path: sub('regenradar'), ...page(() => import('./pages/NowcastRoute'), 'regenradar'), ...mapPrefetch },
        { path: sub('tourenplanung'), ...page(() => import('./pages/TourRoute')) },
        { path: sub('wetterarchiv'), ...page(() => import('./pages/HistoryRoute')) },
        { path: sub('atmosphaere'), ...page(() => import('./pages/AtmosphereRoute')) },
        { path: sub('globus'), ...page(() => import('./pages/GlobeRoute'), 'globus') },
        // `/waldbrand/brand/<kennung>`: dieselbe Route (kein Remount beim Wechsel Sicht ↔ Brand), :fire nur hinter `brand` gültig.
        { path: `${sub('waldbrand')}/:fire?`, ...page(() => import('./pages/FireRoute'), 'waldbrand') },
        // `/autobahnwetter/<strecke>/km-<beginn>`: dieselbe Route, :seg nur hinter einer Strecke gültig (RoadRoute prüft).
        { path: `${sub('autobahnwetter')}/:seg?`, ...page(() => import('./pages/RoadRoute')) },
        { path: sub('seewetter'), ...page(() => import('./pages/SeaRoute')) },
        { path: sub('gletscher'), ...page(() => import('./pages/GlacierRoute')) },
        { path: sub('flughafenwetter'), ...page(() => import('./pages/AirportRoute')) },
        { path: sub('eventplaner'), ...page(() => import('./pages/EventRoute')) },
        { path: sub('sternennacht'), ...page(() => import('./pages/StarsRoute')) },
        { path: sub('buscosun-fusion'), ...page(() => import('./pages/FusionExplainerRoute')) },
        { path: sub('feedback'), ...page(() => import('./pages/FeedbackRoute')) },
        { path: sub('validierung'), ...page(() => import('./pages/ValidationRoute')) },
        { path: sub('mobiletest'), ...page(() => import('./pages/MobileTestRoute')) },
        ...aliasRoutes,
        ...crossAliasRoutes,
        { path: '*', ...page(() => import('./pages/NotFoundRoute')) },
      ],
    },
  ];
  return createBrowserRouter(routes);
}
