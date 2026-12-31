/**
 * `/regenradar[/<ort-slug>]` — der Ort steht seit SH1 als lesbares Pfadsegment
 * in der URL (`/regenradar/muenchen`); nur ein Ort außerhalb der Ortstabelle
 * trägt zusätzlich `ort`/`olat`/`olon`/`land`. Die Kamera (`lat`/`lon`/`z`)
 * bleibt in der Query. Der Ort wechselt per push (neuer Einstieg), die Kamera
 * per replaceState debounced (kein History-Eintrag je Pan).
 *
 * Der Ort-Slug ist NIE kanonisch: `canonicalPath()` schneidet ihn ab, die
 * Sitemap kennt ihn nicht. Ortswetter bleibt Sache von `/wetter/<slug>/`.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import HdRadar from '../../nowcast/hd/HdRadar';
import { HD_CLASSIC, type HdClassic } from '../../nowcast/hd/HdMore';
import { hdEarly } from '../../nowcast/hd/hdFeed';
import type { Location } from '../../types';
import { useAppNav } from '../useAppNav';
import { buildRadarUrl, parseMapSearch, type MapCamera } from '../urlState';
// SH1: Ortstabelle nur im LAZY Chunk — `urlState.ts` (eager) bleibt tabellenfrei.
import { resolveRoutePlace, slugForPlace } from '../../share/placeTable';
import { pfSourceFrom } from '../../pointForecast/pfFlags';

const NowcastPage = lazy(() => import('../../nowcast/NowcastPage'));
const CAM_DEBOUNCE_MS = 300;
/** The detailed view instead of the HD rain radar: a part of it by name, or the switch `?rrhd=0` (and the old map `?rr=legacy`). */
const detailOf = (extra: ReadonlyArray<[string, string]>): HdClassic | null => { const v = extra.find(([k]) => k === 'detail')?.[1]; return HD_CLASSIC.find((c) => c === v) ?? null; };
const switchedOff = (extra: ReadonlyArray<[string, string]>): boolean => extra.some(([k, v]) => (k === 'rrhd' && v === '0') || (k === 'rr' && v === 'legacy'));
/** buscosun Fusion's cube chunk, started once per session with the first render that carries a place. */
let cubeChunkStarted = false;

export default function NowcastRoute() {
  const loc = useLocation();
  const params = useParams<{ ort?: string }>();
  const navigate = useNavigate();
  const nav = useAppNav();
  const parsed = useMemo(() => parseMapSearch(loc.search, 0), [loc.search]);
  const routePlace = useMemo(() => resolveRoutePlace(params.ort, parsed.place), [params.ort, parsed.place]);
  const detail = detailOf(parsed.extra), off = switchedOff(parsed.extra);
  /** no picture from the radar job, or no WebGL2: the detailed view stands in */
  const [dead, setDead] = useState(false);
  const classic = dead || off || detail != null;
  if (!classic) hdEarly();
  // The strip imports the cube chunk only once the deck has rendered and committed (`buildNowcast` in an effect) — start
  // it with this render instead (idempotent: the module loads once; `?pf=live` does not need it).
  if (classic && !cubeChunkStarted && routePlace.place && pfSourceFrom(loc.search) !== 'live') {
    cubeChunkStarted = true;
    void import('../../pointForecast/cubeSource').catch(() => { cubeChunkStarted = false; });
  }
  const st = useRef({ place: routePlace.place, cam: parsed.cam, extra: parsed.extra });
  const initial = useRef({ place: routePlace.place, cam: parsed.cam });
  const [place, setPlace] = useState<Location | null>(routePlace.place);

  const urlOf = useCallback(() => {
    const s = st.current;
    return buildRadarUrl(s.place, s.place ? slugForPlace(s.place) : null, s.cam, s.extra);
  }, []);
  const timer = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const replaceDebounced = useCallback(() => {
    if (unmountedRef.current) return;
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      // Nie auf eine fremde Route schreiben (später Kamera-Callback nach dem Verlassen).
      if (unmountedRef.current || !window.location.pathname.startsWith('/regenradar')) return;
      const url = urlOf();
      if (url !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, '', url + window.location.hash);
    }, CAM_DEBOUNCE_MS);
  }, [urlOf]);
  useEffect(() => {
    unmountedRef.current = false;
    return () => { unmountedRef.current = true; if (timer.current != null) window.clearTimeout(timer.current); };
  }, []);

  // Ungültige Parameter und ein unauflösbarer Ort-Slug werden beim Mount still
  // entfernt — ein kaputter Link landet im DACH-Überblick, nicht in einer 404.
  useEffect(() => {
    if (parsed.invalid.length || routePlace.unresolved) void navigate(urlOf(), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The address changed from outside (browser's back button, a link): take place and view from it.
  const ownUrl = useRef(loc.pathname + loc.search);
  useEffect(() => {
    const url = loc.pathname + loc.search;
    if (url === ownUrl.current) return;
    ownUrl.current = url;
    st.current = { place: routePlace.place, cam: parsed.cam, extra: parsed.extra };
    initial.current = { place: routePlace.place, cam: parsed.cam };
    setPlace(routePlace.place);
  }, [loc, parsed, routePlace]);
  const go = useCallback((replace: boolean) => { const url = urlOf(); ownUrl.current = url; void navigate(url, { replace }); }, [navigate, urlOf]);

  const onLocationChange = useCallback((l: Location | null) => {
    st.current.place = l;
    if (!l) st.current.cam = null;
    setPlace(l);
    go(false);
  }, [go]);
  const onHdPlace = useCallback((l: Location, tapped: boolean) => {
    const had = !!st.current.place;
    st.current.place = l;
    if (!tapped) st.current.cam = null;   // the camera goes to the place; a link shall do the same
    setPlace(l);
    go(tapped && had);
  }, [go]);
  const onViewChange = useCallback((cam: MapCamera) => { st.current.cam = cam; replaceDebounced(); }, [replaceDebounced]);
  /** Between the HD rain radar and the detailed view; an entry of its own in the history, so "back" leads back. */
  const show = useCallback((d: HdClassic | null) => {
    const keep = st.current.extra.filter(([k]) => k !== 'detail');
    st.current.extra = d ? [...keep, ['detail', d]] : keep;
    initial.current = { place: st.current.place, cam: st.current.cam };
    go(false);
  }, [go]);
  const onClassic = useCallback((d: HdClassic | null) => { if (d) show(d); else { initial.current = { place: st.current.place, cam: st.current.cam }; setDead(true); } }, [show]);

  if (!classic) return <HdRadar place={place} cam={initial.current.cam} onPlace={onHdPlace} onCam={onViewChange} onClassic={onClassic} onHome={nav.goHome} onOpenFeature={nav.openFeature} />;
  return (
    <Suspense fallback={<main style={{ position: 'fixed', inset: 0, background: '#EDE6D3' }} aria-busy="true" />}>
      <NowcastPage
        onBack={nav.goHome}
        onOpenFeature={nav.openFeature}
        initialLocation={initial.current.place}
        onLocationChange={onLocationChange}
        initialView={initial.current.cam}
        onViewChange={onViewChange}
        start={detail}
        onSimple={dead || off ? undefined : () => show(null)}
      />
    </Suspense>
  );
}
