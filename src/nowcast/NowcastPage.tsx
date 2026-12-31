/**
 * Feature „Regen für die nächsten 6 Stunden" (Nowcast) — Seite.
 *
 * Ohne Standort: gecraftetes Idle-Intro („Regnet es bald?") als Startbild.
 * Sobald ein Ort gewählt ist, übernimmt das „Command-Deck" (NowcastDeck) —
 * die vollflächige App-Shell im Stil der Wetterkarte (Sand/Ink, dunkles
 * Radarfeld, Steel-Akzent) mit dem realen 6-h-Nowcast aus Radar (0–2 h) +
 * buscosun Fusion (2–6 h, Punkt-Cube; seit Phase RR). Blaue Nowcast-Designsprache (#3A6FA8), abgesetzt von der
 * terracotta-getönten Event-Planung.
 */

import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Location } from '../types';
import { buildNowcast } from './nowcastEngine';
import type { Nowcast } from './nowcastView';
import NowcastLocationField from './NowcastLocationField';
import NowcastDeck from './NowcastDeck';
// Idle-/Intro-Kopf in der Designsprache des „Entdecke buscosun"-Intros.
import '../intro/intro.css';
import '../route/tourTheme.css';
import './nowcast.css';
import './nowcastMobile.css';

/** DACH-Karte wie auf der Startseite hinter der Ortswahl (läuft mit dem Inhalt, im Dunkelmodus aus; wie Historie). */
const DachMapBackground = lazy(() => import('../DachMapBackground'));
const mapBg = <Suspense fallback={null}><DachMapBackground /></Suspense>;

/** Möglichkeiten-Liste des Idle-Kopfs — gespiegelt aus dem Intro-Radar-Schritt. */
const NC_INTRO_CAPS = [
  '„Regen in X Minuten" für deinen Standort',
  'Messung und Modell-Vorhersage klar getrennt',
  'Sturmzellen-Zugbahn, Blitze und Schneefallgrenze',
  'Datenquelle und Aktualität transparent ausgewiesen',
];

/* Kleine Line-Icons (currentColor) für die Möglichkeiten-Liste + „So geht's" —
   identisch zum Intro-Overlay, dort lokal/nicht exportiert. */
function IconCheck() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3,8.5 6.5,12 13,4" />
    </svg>
  );
}
function IconHowTo() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" /><polyline points="6.6,5.4 10,8 6.6,10.6" />
    </svg>
  );
}

import { FeatureRail, type RailFeature } from '../nav/featureRail';
import type { HdClassic } from './hd/HdMore';

interface Props {
  onBack: () => void;
  onOpenFeature?: (id: RailFeature) => void;
  // --- Router (RT1), additiv: Ort + Kamera aus der Query `/regenradar?ort=…&lat=…` ---
  initialLocation?: Location | null;
  onLocationChange?: (l: Location | null) => void;
  initialView?: { lat: number; lon: number; zoom: number } | null;
  onViewChange?: (v: { lat: number; lon: number; zoom: number }) => void;
  /** Opened from the HD rain radar: the part to show first and the way back (missing when that page cannot be shown). */
  start?: HdClassic | null;
  onSimple?: () => void;
}

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; nowcast: Nowcast }
  | { kind: 'error'; message: string };

export default function NowcastPage({ onBack, onOpenFeature, initialLocation, onLocationChange, initialView, onViewChange, start, onSimple }: Props) {
  const [location, setLocation] = useState<Location | null>(initialLocation ?? null);
  // Router (RT1): Ortswechsel nach außen melden (nicht beim Mount).
  const prevLocRef = useRef(location);
  useEffect(() => {
    if (prevLocRef.current === location) return;
    prevLocRef.current = location;
    onLocationChange?.(location);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const acRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!location) { setState({ kind: 'idle' }); return; }
    acRef.current?.abort();
    const ac = new AbortController();
    acRef.current = ac;
    setState((prev) => (prev.kind === 'ready' ? prev : { kind: 'loading' }));
    (async () => {
      try {
        // Phase RR: die Nachlieferung von buscosun Fusion (Messungs-Anker) ersetzt die erste Antwort, wie im Punkt-Panel.
        const nowcast = await buildNowcast({
          lat: location.lat, lon: location.lon, country: location.country, signal: ac.signal,
          onUpdate: (nc) => { if (!ac.signal.aborted) setState({ kind: 'ready', nowcast: nc }); },
        });
        if (ac.signal.aborted) return;
        setState({ kind: 'ready', nowcast });
      } catch (err) {
        if (ac.signal.aborted) return;
        setState({ kind: 'error', message: err instanceof Error ? err.message : 'Nowcast-Daten nicht erreichbar' });
      }
    })();
    return () => ac.abort();
  }, [location, reloadNonce]);

  // Command-Deck: sobald ein Ort gewählt ist, übernimmt die vollflächige Shell.
  if (location) {
    const deckState =
      state.kind === 'ready' ? { kind: 'ready' as const, nowcast: state.nowcast }
      : state.kind === 'error' ? { kind: 'error' as const, message: state.message }
      : { kind: 'loading' as const };
    return (
      <NowcastDeck
        location={location}
        state={deckState}
        onChangeLocation={setLocation}
        reloadNonce={reloadNonce}
        onReload={() => setReloadNonce((n) => n + 1)}
        onBack={onBack}
        onOpenFeature={onOpenFeature}
        initialView={initialView}
        onViewChange={onViewChange}
        start={start}
        onSimple={onSimple}
      />
    );
  }

  // Idle-Startbild: gecraftete Intro-Komposition (Line-Art + Möglichkeiten +
  // „So geht's" + Suche) in der „Entdecke buscosun"-Designsprache. Die
  // Werkzeug-Rail steht wie im Deck links, damit man auch ohne Ort springen kann.
  return (
    <div className="nc-idle-shell">
      <FeatureRail
        active="nowcast"
        onOpenFeature={onOpenFeature}
        onHome={onBack}
        navClass="nc-idle-rail"
        btnClass="nc-idle-rail-btn"
        activeClass="is-active"
        spacerClass="nc-idle-rail-spacer"
      />
    <div className="rt-page nc-page nc-page--map">
      {mapBg}
      <div className="rt-grain" />
      <nav className="rt-nav">
        <a className="rt-nav-logo" href="#" onClick={(e) => { e.preventDefault(); onBack(); }}>
          <span className="rt-nav-logo-mark" /><span className="rt-nav-logo-name">buscosun</span>
        </a>
        <div className="rt-nav-right">
          {onSimple && <button type="button" className="rr-simple" onClick={onSimple}>HD-Regenradar</button>}
          <span className="rt-nav-live nc-live"><span className="live-dot nc-dot" /> Radar live</span>
        </div>
      </nav>

      <main className="rt-container">
        <section className="rt-section nc-intro" style={{ ['--intro-accent']: 'var(--nc-blue)' } as CSSProperties}>
          <div className="nc-intro-copy">
            <span className="intro-eyebrow">Regenradar</span>
            <h1 className="nc-intro-title">Regnet es bald?</h1>
            <ul className="intro-caps">
              {NC_INTRO_CAPS.map((c) => (
                <li key={c}><span className="intro-caps-mark" aria-hidden="true"><IconCheck /></span>{c}</li>
              ))}
            </ul>
            <div className="nc-intro-search">
              <span className="rt-eyebrow nc-eyebrow">Standort</span>
              <NowcastLocationField value={location} onChange={setLocation} />
            </div>
            <p className="intro-howto">
              <span className="intro-howto-ic" aria-hidden="true"><IconHowTo /></span>
              <span><strong>So geht’s:</strong> Ort eingeben — der Punkt-Streifen zeigt dir, wann der Regen kommt.</span>
            </p>
          </div>
        </section>

      </main>
    </div>
    </div>
  );
}
