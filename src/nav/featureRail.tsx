/**
 * Gemeinsame Werkzeug-Rail aller Command-Decks.
 *
 * Eine einzige Quelle für Reihenfolge, Beschriftung und Icons der buscosun-
 * Werkzeuge — die Decks (Route, Event, Regenradar, Konfidenz) bringen nur ihre
 * eigenen CSS-Klassen mit, damit ihr jeweiliges Design unangetastet bleibt.
 */

import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';
import { pathForFeature } from '../router/routes';
import { roadFlagFrom } from '../road/roadFlag';
import { seaFlagFrom } from '../sea/seaFlag';
import { glacierFlagFrom } from '../glacier/glacierFlag';
import { evFlagFrom } from '../event/evFlag';
import { snFlagFrom } from '../stars/snFlag';

export type RailFeature =
  | 'map2d' | 'nowcast' | 'route' | 'history' | 'atmosphere' | 'globe'
  | 'fire' | 'road' | 'sea' | 'glacier' | 'airport' | 'event' | 'stars' | 'feedback';

export function IconRailMap({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3 L21 8 L12 13 L3 8 Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M3 13 L12 18 L21 13" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
export function IconRailRadar({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 3 A9 9 0 0 1 21 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}
export function IconRailTour({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 20 C6 20 5 13.5 9 11.5 C13 9.5 12 6.5 16 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="20" r="1.8" fill="currentColor" />
      <path d="M16 2.5 C14 2.5 12.4 4.1 12.4 6.1 C12.4 8.8 16 11.5 16 11.5 C16 11.5 19.6 8.8 19.6 6.1 C19.6 4.1 18 2.5 16 2.5 Z" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="16" cy="6.1" r="1.3" fill="currentColor" />
    </svg>
  );
}
export function IconRailHistory({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 19 V9 M9 19 V5 M14 19 V12 M19 19 V7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
export function IconRailSection({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 18 L9 11 L13 14.5 L21 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 21 H21" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
export function IconRailGlobe({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.5" />
      <ellipse cx="12" cy="12" rx="3.6" ry="8.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.5 12 H20.5" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
export function IconRailFeedback({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 5.5 H20 A1.5 1.5 0 0 1 21.5 7 V16 A1.5 1.5 0 0 1 20 17.5 H13 L8.5 21 V17.5 H4 A1.5 1.5 0 0 1 2.5 16 V7 A1.5 1.5 0 0 1 4 5.5 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
/** Waldbrand: Flamme über Nadelbaum — im Strichduktus der übrigen neun Icons. */
export function IconRailFire({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5 C12 5.6 9.2 6.3 9.2 9.1 C9.2 10.7 10.5 12 12 12 C13.5 12 14.8 10.7 14.8 9.1 C14.8 7.9 14.1 7.2 13.6 6.4"
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
      />
      <path d="M12 14.2 L8.4 19 H15.6 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 19 V21.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
export function IconRailRoad({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8.5 3 L4 21 M15.5 3 L20 21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 4 V7 M12 10.5 V13.5 M12 17 V21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
/** Phase SW: three waves (design `reference/seewetter-desktop.dc.html`). */
export function IconRailSea({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2.5 9c2 0 2-1.6 4-1.6S8.5 9 10.5 9s2-1.6 4-1.6S16.5 9 18.5 9s2-1.6 3-1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.5 14c2 0 2-1.6 4-1.6s2 1.6 4 1.6 2-1.6 4-1.6 2 1.6 4 1.6 2-1.6 3-1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.5 19c2 0 2-1.6 4-1.6s2 1.6 4 1.6 2-1.6 4-1.6 2 1.6 4 1.6 2-1.6 3-1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
/** Phase GL: mountain with a glacier tongue (design `reference/gletscher-desktop-lage.dc.html`). */
export function IconRailGlacier({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2.5 19.5L9.2 8.6l3.1 4.6 2.9-4 6.3 10.3z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.6 13.6l1.9 1.2 1.6-1.4 1.8 1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
/** Airport weather: a plane. */
export function IconRailAirport({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2.5c-.9 0-1.5 1.2-1.5 2.700v3.600L3 13.600v2l7.500-2.300v4.400L8 19.500v1.700l4-1.100 4 1.100v-1.700l-2.500-1.800v-4.400l7.500 2.300v-2l-7.500-4.800V5.200c0-1.500-.6-2.700-1.500-2.700z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
/** Stargazing: a large and a small star. */
export function IconRailStars({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 5 L12 10.5 L17.5 12.5 L12 14.5 L10 20 L8 14.5 L2.5 12.5 L8 10.5 Z" /><path d="M18.5 3.5 V7.5 M16.5 5.5 H20.5" />
    </svg>
  );
}
/** Event planner: calendar sheet with a sun. */
export function IconRailEvent({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6.5 H20 V20 H4 Z M4 10 H20 M8.5 4 V8 M15.5 4 V8" />
      <circle cx="12" cy="15" r="1.9" /><path d="M12 11.7 V11.9 M12 18.1 V18.3 M8.7 15 H8.9 M15.1 15 H15.3" />
    </svg>
  );
}
export function IconRailHome({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 10.5 L12 4 L20 10.5 V19 A1 1 0 0 1 19 20 H5 A1 1 0 0 1 4 19 Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9.5 20 V14 H14.5 V20" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export const FEATURE_RAIL_ITEMS: Array<{ id: RailFeature; label: string; icon: ReactNode }> = [
  { id: 'map2d', label: 'Wetterkarte', icon: <IconRailMap /> },
  { id: 'nowcast', label: 'Regenradar', icon: <IconRailRadar /> },
  { id: 'route', label: 'Tourenplanung', icon: <IconRailTour /> },
  { id: 'history', label: 'Historie · Klima seit 1940', icon: <IconRailHistory /> },
  { id: 'feedback', label: 'Ideen & Vorschläge', icon: <IconRailFeedback /> },
  { id: 'globe', label: '3D-Globus', icon: <IconRailGlobe /> },
  { id: 'fire', label: 'Waldbrand DACH', icon: <IconRailFire /> },
  // Phase AW: sichtbar nach `ROAD_LIVE` (seit 03.10. an), `?road=0` blendet aus (`src/road/roadFlag.ts`); auf der eigenen Seite immer.
  { id: 'road', label: 'Autobahnwetter', icon: <IconRailRoad /> },
  // Phase SW: sichtbar nach `SEA_LIVE` (seit 10.10. an), `?sea=0` blendet aus (`src/sea/seaFlag.ts`); auf der eigenen Seite immer.
  { id: 'sea', label: 'Seewetter', icon: <IconRailSea /> },
  // Phase GL: nur mit `?gl=1` bis Gate D (`GLACIER_LIVE`, `src/glacier/glacierFlag.ts`); auf der eigenen Seite immer.
  { id: 'glacier', label: 'Gletscher', icon: <IconRailGlacier /> },
  { id: 'airport', label: 'Flughafenwetter', icon: <IconRailAirport /> },
  // Event planner: only with `?ev=1` until Jan switches `EV_LIVE` on (`src/event/evFlag.ts`); always on its own page.
  { id: 'event', label: 'Eventplaner', icon: <IconRailEvent /> },
  // Stargazing: only with `?sn=1` until Jan switches `SN_LIVE` on (`src/stars/snFlag.ts`).
  { id: 'stars', label: 'Sternennacht', icon: <IconRailStars /> },
  { id: 'atmosphere', label: 'Vertikalschnitt · 3D-Wetter', icon: <IconRailSection /> },
];

/** Anker statt Button: die Deck-Klassen setzen Farbe/Layout, aber nicht die Link-Unterstreichung —
 *  gemessen am Deploy-Preview (`text-decoration: underline` auf dem Icon-Link, unsichtbar ohne Text,
 *  aber ein Unterschied zum Button). Inline, damit kein Deck-CSS angefasst werden muss. */
const RAIL_LINK_STYLE = { textDecoration: 'none' } as const;

interface FeatureRailProps {
  /** Werkzeug, auf dem man gerade steht — wird als aktiv markiert, kein Klick. */
  active: RailFeature;
  /** Direkt in ein anderes Werkzeug springen. Fehlt der Handler, greift onHome. */
  onOpenFeature?: (id: RailFeature) => void;
  /** Zurück zur Startseite (auch Fallback für die Werkzeug-Knöpfe). */
  onHome: () => void;
  /** Deck-eigene Klassen, damit jedes Deck sein Design behält. */
  navClass: string;
  btnClass: string;
  activeClass: string;
  spacerClass?: string;
  /** Manche Decks hängen die Klasse für den Fuß-Knopf an den Button statt an ein <span>. */
  homeBtnClass?: string;
  ariaLabel?: string;
  /** Deck-eigene Zusatzknöpfe (z. B. „Modellseite" der Wetterkarte), die nach
   *  den Werkzeugen und vor dem Fuß-Knopf in derselben Rail stehen. */
  extra?: ReactNode;
}

export function FeatureRail({
  active, onOpenFeature, onHome, navClass, btnClass, activeClass, spacerClass, homeBtnClass, ariaLabel = 'Werkzeuge', extra,
}: FeatureRailProps) {
  return (
    <nav className={navClass} aria-label={ariaLabel}>
      {/* SEO/GEO 2026 (E2): echte Links statt Buttons — der gerenderte DOM hatte
          0 <a href> (SEO-AUDIT.md §4). Das Klick-Verhalten bleibt exakt: der
          Deck-Handler übernimmt (preventDefault), nur ohne Handler navigiert der
          Link selbst. Optik über dieselben Klassen; die Decks setzen display/
          color/border auf der Klasse, nicht auf dem Tag. */}
      {FEATURE_RAIL_ITEMS.filter((it) => (it.id !== 'road' || active === 'road' || roadFlagFrom()) && (it.id !== 'sea' || active === 'sea' || seaFlagFrom()) && (it.id !== 'glacier' || active === 'glacier' || glacierFlagFrom()) && (it.id !== 'event' || active === 'event' || evFlagFrom()) && (it.id !== 'stars' || active === 'stars' || snFlagFrom())).map((it) => {
        const isActive = it.id === active;
        const to = pathForFeature(it.id);
        const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
          if (isActive) { e.preventDefault(); return; }
          if (onOpenFeature) { e.preventDefault(); onOpenFeature(it.id); }
        };
        return (
          <Link
            key={it.id}
            to={to}
            className={`${btnClass}${isActive ? ` ${activeClass}` : ''}`}
            title={it.label}
            aria-label={it.label}
            aria-current={isActive ? 'page' : undefined}
            onClick={onClick}
            style={RAIL_LINK_STYLE}
          >
            {it.icon}
          </Link>
        );
      })}
      {extra}
      {spacerClass && <span className={spacerClass} />}
      <Link
        to="/"
        className={homeBtnClass ?? btnClass}
        title="Startseite"
        aria-label="Startseite"
        onClick={(e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); onHome(); }}
        style={RAIL_LINK_STYLE}
      >
        <IconRailHome />
      </Link>
    </nav>
  );
}
