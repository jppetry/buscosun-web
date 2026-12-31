/**
 * LE1/H2 — Frühstart der Datenabrufe je Route (`audit/layer-erstbild.md` §4).
 *
 * Gemessen (Prod, 2026-08-28): die erste Datenanfrage einer Kartenseite ging
 * erst **2,4 s nach dem Aufruf** raus — nach `index.js`, Route-Chunk, MapView/
 * maplibre und dem React-Mount. Dahinter wartete jeder Layer: Manifest
 * (0,4–0,75 s TTFB) → Zeiger → Bild, bzw. RV-Tar (2,4 MB) → bz2 → Dekode.
 *
 * Dieses Modul wird vom Router aufgerufen, sobald die Route feststeht — also
 * parallel zum Download des Seiten-Chunks, nicht danach. Es kennt nur Pfade und
 * `fetch`; die Verbraucher (`gribManifest`, `iconD2WindSource`, `radolan`) nehmen
 * die laufenden Antworten mit `takeWarm…` entgegen. Läuft kein Frühstart (SSR,
 * andere Route, TTL abgelaufen), holen sie wie bisher selbst — verlustfrei.
 *
 * Bewusst KEINE schweren Importe: dieses Modul landet im index-Chunk.
 */
import { DATA_INDEX_CDN_URL, warmIndexCopy, warmLiveManifest, warmRepackIndex } from '../sources/liveManifest';
import { warmRvTar } from '../sources/radolanRuns';
import { warmFireStart } from '../fire/fireWarm';
import type { RouteId } from './routes';
import { isDashboardSearch } from '../dashboard/viewKey';
import { POINT_INDEX_URL, warmPointIndex } from '../point/client/warmPoint';

export const GRIB_MANIFEST_PATH = '/latest-grib.json';
// BW-13: WIND_MANIFEST_PATH ist entfallen — der Windlayer löst seinen Lauf aus
// dem Index des Daten-Repos auf, es gibt kein `/latest-wind.json` mehr
// (audit/bandbreite.md §32).

/** Slugs der Wetterkarte, die den RADOLAN-RV-Tar brauchen (Nowcast-Familie). */
const RV_SLUGS = new Set(['niederschlag', 'flow-nowcast', 'regen-chance']);

/**
 * Welche Abrufe eine Route beim Start braucht — als reine Entscheidung, damit
 * der Verifier sie ohne Netz prüfen kann.
 */
export function warmPlanFor(routeId: RouteId, pathname: string, search: string): { manifests: string[]; rvTar: boolean } {
  switch (routeId) {
    case 'wetterkarte':
    case 'warnungen': {
      // E-DB-20: the dashboard view shows no map at first — its data comes later, with the map (audit/dashboard.md §11).
      if (routeId === 'wetterkarte' && isDashboardSearch(search)) return { manifests: [], rvTar: false };
      // MapView lädt Wind + Temperatur immer (Stadt-Labels); der RV-Tar nur,
      // wenn ein Layer der Nowcast-Familie über Pfad-Slug oder `l=` aktiv ist.
      const seg = pathname.split('/').filter(Boolean);
      const slug = seg[0] === 'wetterkarte' ? (seg[1] ?? '') : '';
      let extra = '';
      try { extra = new URLSearchParams(search).get('l') ?? ''; } catch { /* kein Query */ }
      const slugs = [slug, ...extra.split(',')].map((s) => s.trim()).filter(Boolean);
      return { manifests: [GRIB_MANIFEST_PATH], rvTar: slugs.some((s) => RV_SLUGS.has(s)) };
    }
    case 'regenradar': {
      // The HD rain radar reads its own small pictures; everything below belongs to the detailed view (audit/hd-regenradar.md).
      if (!/[?&](detail=|rrhd=0|rr=legacy)/.test(search)) return { manifests: [], rvTar: false };
      // V-LE-12 (LE2): der Tar (2,2 MB, `priority: 'high'`) nur, wenn die URL
      // einen Ort trägt UND das Land DE ist. Ohne Ort zeigt die Seite das
      // Suchformular (gemessen: der Tar lief trotzdem); für AT/CH ist RADOLAN
      // die Nachbarquelle, die das Komposit später mit `'low'` holt (H7).
      // Das GRIB-Manifest (`cape`-Familie, Gewittergefahr-Index) bleibt.
      //
      // SH1: Der Ort steht jetzt auch (und bei Tabellenorten NUR) als Slug im
      // Pfad — `/regenradar/muenchen`. Würde hier weiter nur die Query gelesen,
      // fiele der RV-Frühstart für genau die kürzesten, meistgeteilten Links
      // still aus (V-LE-12 rückwärts). Das Land bleibt an `land=` erkennbar:
      // `buildMapSearch` schreibt es auch für Tabellenorte, sobald es von DE
      // abweicht — dieses Modul liegt im index-Chunk und kennt die Ortstabelle
      // bewusst nicht (3,5 KB gzip, Ratsche `eagerJs`).
      let hasPlace = pathname.split('/').filter(Boolean).length >= 2;
      let land = '';
      try {
        const q = new URLSearchParams(search);
        hasPlace = hasPlace || q.has('ort') || (q.has('olat') && q.has('olon'));
        land = (q.get('land') ?? 'de').toLowerCase();
      } catch { /* kein Query */ }
      return { manifests: [GRIB_MANIFEST_PATH], rvTar: hasPlace && land === 'de' };
    }
    default:
      return { manifests: [], rvTar: false };
  }
}

/** Trägt die Dashboard-URL einen Ort (Koordinate in der Query oder ein Slug hinter `/wetterkarte`)? Ohne Ort zeigt die Seite das Suchformular. */
export function hasDashboardPlace(pathname: string, search: string): boolean {
  try {
    const q = new URLSearchParams(search);
    if (q.has('olat') && q.has('olon')) return true;
  } catch { /* kein Query */ }
  return pathname.split('/').filter(Boolean).length >= 2;
}

/** Stößt die Abrufe des Plans an; liefert, was wirklich gestartet wurde (Debug/Verifier). */
export function warmRouteData(routeId: RouteId, pathname: string, search: string, nowMs: number = Date.now()): string[] {
  const plan = warmPlanFor(routeId, pathname, search);
  const started: string[] = [];
  // Base map hints for an in-app visit (a direct visit has them in its shell); a module of its own, so the start chunk stays small.
  if (typeof document !== 'undefined' && !(routeId === 'wetterkarte' && isDashboardSearch(search))) void import('../map/basemapWarm').then((m) => m.warmBasemap(routeId), () => {});
  for (const m of plan.manifests) if (warmLiveManifest(m, nowMs)) started.push(m);
  // Kartenansicht der Wetterkarte und Warnungen: der Index des Daten-Repos (Lauf und Bilder aller Layer) statt des Manifests,
  // solange der Index-Weg gilt — sonst startete auf diesen Routen gar nichts vor (V-BW-53).
  if ((routeId === 'wetterkarte' || routeId === 'warnungen') && plan.manifests.length > 0 && warmRepackIndex(nowMs)) {
    started.push(DATA_INDEX_CDN_URL);
    // … and, as soon as the index is there, the first pictures of the layer in the path (`sources/warmField.ts`).
    const slug = pathname.split('/').filter(Boolean)[1];
    const copy = warmIndexCopy();
    if (routeId === 'wetterkarte' && slug && copy) void import('../sources/warmField').then((m) => m.warmFieldPictures([slug], copy)).catch(() => {});
  }
  if (routeId === 'globus' && !search) void import('../globe/globeWarm').then((m) => m.warmGlobe()).catch(() => {});
  if (plan.rvTar) { const url = warmRvTar(nowMs); if (url) started.push(url); }
  // Dashboard (Jan 08.11., V-DB-19): die Werte kommen von buscosun Fusion — ihr Index startet hier (importfrei), der
  // t1-Chunk des Orts aus einem kleinen Nachlade-Modul, sobald der Index da ist. Vorher ging beides erst nach dem
  // Ausführen des Fusions-Chunks raus (mobil-4G ≈ 1,2 s), der Index davor in Reihe (audit/dashboard.md §11.4).
  if (routeId === 'wetterkarte' && isDashboardSearch(search) && hasDashboardPlace(pathname, search)) {
    if (warmPointIndex(nowMs)) started.push(POINT_INDEX_URL);
    // Jan 15.11.: dazu die übrigen Dateien des Lesers (t2/t3, Tabellen, Stationskatalog) und der Start von buscosun Fusion
    // selbst — vorher erst im Effekt der Route, also nach Route-Chunk und erstem Render. Derselbe Eintrag je Ort
    // (`forecastStore`), die Route und das Dashboard übernehmen ihn.
    void import('../point/client/warmCube').then((m) => {
      void m.warmDashboardCube(pathname, search, nowMs).catch(() => { /* Frühstart ist Bonus */ });
      const p = m.dashboardPlaceOf(pathname, search);
      return p && import('../dashboard/data/forecastStore').then((s) => s.prefetchDashboardForecast({ name: p.name, lat: p.lat, lon: p.lon, country: p.country }));
    }).catch(() => { /* Frühstart ist Bonus */ });
  }
  // Brandradar: satellite detections and the season list start while the page chunk still downloads (`src/fire/fireWarm.ts`).
  if (routeId === 'waldbrand') started.push(...warmFireStart(pathname, search, typeof window !== 'undefined' ? window.location.hash : '', nowMs));
  return started;
}
