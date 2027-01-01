/**
 * `/atmosphaere/:lens?/:ort?` — einzige Linse im Pfad ist `querschnitt`, der Ort
 * das lesbare letzte Segment, der übrige Zustand steht in der Query
 * (`t`, `bild`, `linie`, `punkt`, `ebenen`, `schnitt` — `src/atmosphere/atmosphereUrl.ts`).
 * Die alten Ansichten (`fliegen`, `berg-und-weg`, `arbeitsfenster`, `?ansicht=gonogo`)
 * führen auf den Querschnitt: 301 in `netlify.toml`, hier `<Navigate replace>`, Query und Ort bleiben.
 *
 * ── SH3: der Zustand ist aus dem Fragment gewandert ──────────────────────────
 * Bis 2026-09-08 lag er als prozentkodiertes JSON in `#atm=` (und davor `#3d=`).
 * Ein Fragment erreicht den Server nie — damit war für diese Seite kein
 * Vorschaubild und kein zustandsbezogener `og:title` möglich
 * (`audit/teilen-share.md` §1.2). Jetzt steht alles in Pfad + Query, und
 * **dieser Wrapper ist der einzige Schreiber** (Muster `WetterkarteRoute`, RT1):
 * der Store meldet seinen Zustand per `onUrlState`, hier entsteht daraus die URL.
 *
 * Alt-Links laufen weiter: beim Ankommen wird `#atm=`/`#3d=` einmal gelesen, in
 * Pfad + Query übersetzt und per `replace` ersetzt. Die Codecs bleiben Leser.
 *
 * Pfad und Query werden an EINER Stelle gerechnet (`urlFor`) und pro Tick einmal
 * geschrieben, damit Linsen- und Unterlinsen-Wechsel im selben Commit nicht zwei
 * Einträge erzeugen.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import SectionPage from '../../atmosphere/section/SectionPage';
import { HOURS } from '../../atmosphere/section/field';
import type { Lens } from '../../atmosphere/atmosphereState';
import AtmosphereLinkNotice, { type AtmosphereLinkProblem } from '../../atmosphere/AtmosphereLinkNotice';
import { decodeState as decodeAtmHash } from '../../atmosphere/atmosphereState';
import { decodeState as decodeThreeD, hasThreeDHash } from '../../threed/threedState';
import {
  buildAtmosphereSearch, parseAtmosphereQuery, validAtFromHour, type AtmosphereUrlState,
} from '../../atmosphere/atmosphereUrl';
import { resolveRoutePlace, slugForPlace } from '../../share/placeTable';
import { ATMOSPHERE_LENS_SLUGS, ATMOSPHERE_RETIRED_SLUGS, normalizePath } from '../routes';
import { useAppNav } from '../useAppNav';
import StaleLinkNotice from '../../share/StaleLinkNotice';
import NotFoundRoute from './NotFoundRoute';

const SLUG_TO_LENS: Record<string, Lens> = {
  [ATMOSPHERE_LENS_SLUGS.section]: 'section',
};

const STATE_DEBOUNCE_MS = 300;

/** Kanonische URL aus Ort und Zustand. Die EINE Stelle. */
function urlFor(_lens: Lens, st: AtmosphereUrlState | null, extra: ReadonlyArray<[string, string]>): string {
  // Der Pfad kennt nur noch den Querschnitt; eine alte Linse aus Link oder Speicher setzt das Deck selbst darauf.
  const base = `/atmosphaere/${ATMOSPHERE_LENS_SLUGS.section}`;
  const slug = st?.place ? slugForPlace(st.place) : null;
  const path = slug ? `${base}/${slug.slug}` : base;
  // `ansicht` (alte Ansichten) fällt weg.
  const rest = extra.filter(([k]) => k !== 'ansicht');
  return path + buildAtmosphereSearch(st ?? { place: null, validAtMs: null, nerd: false, marker: null, cut: [] }, slug, rest);
}

export default function AtmosphereRoute() {
  const { lens: slug } = useParams<{ lens?: string }>();
  const { pathname, search, hash } = useLocation();
  // Alte Ansicht: sofort auf den Querschnitt, damit nie die 404 aufblitzt (`App.tsx` normalisiert erst nach dem Commit).
  if (slug && (ATMOSPHERE_RETIRED_SLUGS as readonly string[]).includes(slug)) {
    return <Navigate to={{ pathname: normalizePath(pathname) ?? `/atmosphaere/${ATMOSPHERE_LENS_SLUGS.section}`, search, hash }} replace />;
  }
  return <AtmosphereRouteView />;
}

function AtmosphereRouteView() {
  const { lens: slug, ort } = useParams<{ lens?: string; ort?: string }>();
  const loc = useLocation();
  const navigate = useNavigate();
  const nav = useAppNav();

  const lens = slug ? SLUG_TO_LENS[slug] ?? null : null;
  const parsed = useMemo(() => parseAtmosphereQuery(loc.search, Date.now()), [loc.search]);

  /**
   * Alt-Link (`#atm=` / `#3d=`) → Pfad + Query, EINMAL beim Ankommen.
   * Wird vor dem ersten Render gerechnet, damit die Seite gar nicht erst mit
   * dem alten Zustand mountet.
   */
  const legacy = useMemo(() => {
    if (typeof window === 'undefined' || !loc.hash) return null;
    const atm = decodeAtmHash(loc.hash);
    if (atm) {
      const place = atm.loc ? { name: atm.loc.name, lat: atm.loc.lat, lon: atm.loc.lon, country: atm.loc.country } : null;
      return {
        lens: atm.lens,
        state: {
          place,
          validAtMs: validAtFromHour(atm.hour, Date.now()),
          nerd: atm.nerd,
          marker: atm.marker,
          cut: atm.cut,
        } satisfies AtmosphereUrlState,
      };
    }
    const td = hasThreeDHash(loc.hash) ? decodeThreeD(loc.hash) : null;
    if (td) {
      const place = td.loc ? { name: td.loc.name, lat: td.loc.lat, lon: td.loc.lon, country: td.loc.country } : null;
      return { lens: 'section' as Lens, state: { place, validAtMs: null, nerd: false, marker: null, cut: td.points } satisfies AtmosphereUrlState };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ort: Pfadsegment (Tabellenort) und/oder ort/olat/olon (freier Ort).
  const routePlace = useMemo(() => resolveRoutePlace(ort, parsed.place), [ort, parsed.place]);
  // Link parts that could not be read — decided once on arrival (the tidy-up below rewrites the URL right after).
  const problems = useRef<AtmosphereLinkProblem[]>(((): AtmosphereLinkProblem[] => {
    const out: AtmosphereLinkProblem[] = [];
    if (routePlace.unresolved || parsed.invalid.some((k) => k === 'ort' || k === 'olat' || k === 'olon' || k === 'land')) out.push('ort');
    if (parsed.invalid.includes('schnitt')) out.push('schnitt');
    if (parsed.invalid.includes('marker')) out.push('marker');
    if (parsed.invalid.some((k) => !['ort', 'olat', 'olon', 'land', 'schnitt', 'marker'].includes(k))) out.push('sonst');
    return out;
  })()).current;
  // A shared time beyond the hours of the section: the slider stops at the last one, the notice says so.
  const beyondAt = parsed.validAtMs != null && parsed.validAtMs > Date.now() + HOURS * 3_600_000 ? parsed.validAtMs : null;

  const initialUrl = useMemo<AtmosphereUrlState>(() => legacy?.state ?? ({
    place: routePlace.place,
    validAtMs: parsed.validAtMs,
    nerd: parsed.nerd,
    marker: parsed.marker,
    cut: parsed.cut,
    view: parsed.view,
    along: parsed.along,
    point: parsed.point,
    layers: parsed.layers ?? undefined,
  }), [legacy, routePlace.place, parsed]);

  const lensRef = useRef<Lens>('section');
  const stateRef = useRef<AtmosphereUrlState | null>(initialUrl);
  const extraRef = useRef<Array<[string, string]>>(parsed.extra);
  const pendingRef = useRef(false);
  const replaceRef = useRef(false);

  /** Ein Schreibvorgang je Tick — Linse und Unterlinse melden im selben Commit. */
  const syncUrl = useCallback((replace: boolean) => {
    if (replace) replaceRef.current = true;
    if (pendingRef.current) return;
    pendingRef.current = true;
    queueMicrotask(() => {
      pendingRef.current = false;
      const asReplace = replaceRef.current;
      replaceRef.current = false;
      const l = lensRef.current;
      const here = window.location.pathname + window.location.search + window.location.hash;
      const target = urlFor(l, stateRef.current, extraRef.current);
      if (target === here) return;
      void navigate(target, { replace: asReplace });
    });
  }, [navigate]);

  // Zustandsänderungen sind kein Seitenwechsel: replaceState am Router vorbei,
  // gebündelt (der Zeit-Scrubber feuert sonst je Pixel einen History-Eintrag).
  const timer = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const onUrlState = useCallback((st: AtmosphereUrlState) => {
    stateRef.current = st;
    if (unmountedRef.current) return;
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (unmountedRef.current || !window.location.pathname.startsWith('/atmosphaere')) return;
      const l = lensRef.current;
      const url = urlFor(l, stateRef.current, extraRef.current);
      if (url !== window.location.pathname + window.location.search) {
        window.history.replaceState(window.history.state, '', url);
      }
    }, STATE_DEBOUNCE_MS);
  }, []);
  useEffect(() => {
    unmountedRef.current = false;
    return () => { unmountedRef.current = true; if (timer.current != null) window.clearTimeout(timer.current); };
  }, []);

  // Alt-Link oder unbrauchbare Werte: einmal kanonisch nachziehen (und das
  // Fragment loswerden — es ist der Grund, warum es diese Etappe gibt).
  useEffect(() => {
    if (slug && !lens && !legacy) return;
    if (legacy || parsed.invalid.length || routePlace.unresolved || (parsed.place && !ort)) {
      const l = lensRef.current;
      void navigate(urlFor(l, stateRef.current, extraRef.current), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `/atmosphaere` ohne Ansicht zeigt den Schnitt — die Adresse sagt das auch.
  useEffect(() => {
    if (!slug) syncUrl(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (slug && !lens) return <NotFoundRoute />;

  return (
    <>
      <StaleLinkNotice at={parsed.timePast ? parsed.wantedAtMs : null} shows="die Lage für jetzt" />
      <StaleLinkNotice reason="horizon" at={beyondAt} />
      <AtmosphereLinkNotice problems={problems} />
      <SectionPage onBack={nav.goHome} onOpenFeature={nav.openFeature} initialUrl={initialUrl} onUrlState={onUrlState} />
    </>
  );
}
