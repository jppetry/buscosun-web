/**
 * FirePage — Waldbrand DACH, Command-Deck (D-27).
 *
 * Aufbau wie die übrigen Decks: Topbar · Rail · Dock · Center · Readout.
 * Anders als die Orts-Decks (Regenradar, Konfidenz) braucht Waldbrand **keinen
 * Ortsschritt** — die Ansicht ist von Haus aus ein DACH-Flächenblick. Deshalb
 * kein Idle-Kopf mit Suche, sondern direkt die Karte.
 *
 * Seit Phase WBU1 trägt die Ansicht die **Wetterkarten-Optik**
 * (`audit/waldbrand-ui.md`): Layer-Toggles links als Switch-Zeilen mit Icon
 * (Muster `layerRowDeck`), Steckbriefe rechts als Readout-Karten (Muster
 * `LayerInfoPanel`/`mdk-ro-lcard`, als Kopie in `FireLayerCard.tsx`).
 *
 * 2026-09-05 (Jans Auftrag): der Zeit-Regler (Tage/Stunden-Umschalter,
 * Play/Pause, Schieberegler mit Ticks) ist ersatzlos entfernt — der einzige
 * verbliebene Zeit-Zugriff ist das Rückblick-Fenster (24 h / 7 d / Monat /
 * Saison), oben rechts über der Karte. Layer, die zuvor mehrere Tage/Stunden
 * zeigten (Waldbrand-Forecast, Brandflächen-Woche), zeigen seither nur noch
 * den aktuellen Stand — das interne Zeitmodell (WB1–WB5) bleibt unverändert,
 * `pos` steht nur dauerhaft auf 0.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FeatureRail, type RailFeature } from '../nav/featureRail';
import FireMap, { type FireBasemap } from './FireMap';
import AppLoader from '../router/AppLoader';
import { usePageCover } from '../router/usePageCover';
import {
  FIRE_ALWAYS_ON, withFireAlwaysOn,
  FIRE_DECK_GROUPS, FIRE_DEFAULT_LAYERS, FIRE_MVP_LAYERS,
  FIRE_WEATHER_MAP_LAYERS, FIRE_FOOTPRINT_LAYERS, FIRE_ANOMALY_LAYERS,
  type FireLayerId,
} from './fireModel';
import {
  defaultFireTimeState, reconcileFireTime, sharedMaxDay,
  dayLabel, windowChoices, windowLabel, laggingLayers, FIRE_LAYER_TIME, dayToIsoDate,
  // WF3: eine Achse, zwei Einheiten.
  timeUnit, sharedMaxHour, dayOfHour, hourLabel,
  dailyOnlyLayers, type FireTimeState,
} from './fireTime';
import { DEFAULT_BURNT_BUCKETS, DEFAULT_SOIL_MODE } from './fireState';
// SH3: Zustand in der QUERY statt im Fragment (`#wb=`). `fireState.ts` bleibt
// als LESER fuer Alt-Links; den Umzug erledigt `FireRoute` beim Ankommen.
import {
  dayFromValidAt, fireHourFromValidAt, validAtFromDay, validAtFromFireHour,
  type FireUrlState, type ParsedFireQuery,
} from './fireUrl';
// SH2/SH3: Teilen-Knopf (laedt Adapter und Sheet erst beim Klick).
import ShareButton from '../share/ShareButton';
import { fetchHotspots } from './sources/gwisHotspots';
import {
  fetchFirmsHotspots, toRun, detectionKey, FRP_STOPS, ageStroke, type HotspotRun, type FirmsRow,
} from './sources/firmsHotspots';
import { type FireEvent } from './fireEvents';
import { classifyHotspots, computeZonesAndClusters, computeFireClusters } from './fireEventsClient';
import type { FireZone } from './fireZones';
import {
  // BP5: die Stärke-Beschriftungen sind mit der Liste ins Panel gezogen
  // (`FireFootprintPanel`); hier bleibt, was die Seite selbst braucht.
  withCountries, CLUSTER_PAGE, STATIC_GREY, CLUSTER_FRP_STOPS,
  type FireCluster, type CountryRings,
} from './fireClusters';
import { loadCountryRings } from '../countryMask';
import type { Country } from '../types';
import { reconcileZones } from './footprint/reconcile';
import {
  historyIds, filterFeaturesById, latestUpdateMs, historyNote, historyDayLabel, historyWindow,
  HISTORY_DAYS, HISTORY_LATENCY_NOTE,
} from './footprint/history';
import {
  buildFireRegistry, carryIds, sortRecords, filterRecords, footprintsToGeoJSON, countryFromEffis, DEFAULT_FILTER,
  type FireRecord, type RecordFilter,
} from './footprint/fireRegistry';
import { FireFootprintPanel, type EffisScope } from './FireFootprintPanel';
import { ThemeProvider } from '@mui/material/styles';
import { buscosunTheme } from '../theme/buscosunTheme';
import { FireDossier, DossierMapNote } from './FireDossier';
import { FireMiniMap, historyAreaBbox, miniFeatures } from './FireMiniMap';
import { applyFireView, fireViewFromState, type FireRouteView } from './fireRouteView';
import { loadPlacesFor, nearestPlace, type PlaceIndex } from './footprint/places';
import { featuresOf } from './activity/features';
import { areaEstEnabled, estimateArea, loadAreaModel } from './activity/estimate';
import type { AreaEstimate } from './activity/estimate';
import type { AreaModel } from './activity/calibration';
// AF2: Beobachtungsgelegenheit (regionale Aktivität) und Windabgleich — beides aus Daten, die schon da sind.
import { buildObservationIndex, observationFor } from './activity/observation';
import { fetchEmsActivations, type EmsActivation } from './sources/emsActivations';
import { EUROPE_HISTORY_NOTE, EUROPE_LIMIT_NOTE, REGION_LABEL, type FireRegion } from './fireRegion';
import { fetchWarnContextsFor, type AtWarnContext } from './sources/geosphereWarnContext';
import { loadClcMaskFor, landcoverAt, toAssessmentLandcover, type ClcMask } from './clcMask';
// TA3/TA4: statische Standortliste persistenter Wärmequellen + Reiter „Thermalanomalien".
import { loadThermalSitesFor, siteAt, thermalSitesEnabled, SITE_CLASS_LABEL, type ThermalSite, type ThermalSitesIndex } from './anomaly/thermalSites';
import { siteLabel } from './anomaly/classify';
import { FireAnomalyPanel, AnomalySiteCards, siteStatTiles, siteName } from './FireAnomalyPanel';
import { FireHistoryPanel, HistoryDossierBody, historyStatTiles, historyEntryName, historyAreaHa } from './FireHistoryPanel';
import { historyEnabled, loadHistoryIndex, historyToGeoJSON, type HistoryLoad } from './history/historyLoad';
import type { HistoryIndexEntry, HistoryWindowKind } from './history/historyArtifacts';
import { anomaliesToGeoJSON } from './anomaly/anomalyLayer';
import { hiddenSiteCount } from './footprint/fireRegistry';
import { fetchIconEuRelhum, type IconEuRelhum } from '../sources/iconD2Relhum';
import {
  fetchIconD2Smi, SOIL_MODE_LABEL, SOIL_MODE_FULL_LABEL,
  type IconD2Smi, type SoilDrynessMode,
} from '../sources/iconD2Smi';
import {
  fetchBurntAreas, fetchBurntWeek, burntPeriodLabel, burntThresholdNote, fetchBucketOf,
  type BurntBucket, type BurntFetchBucket, type BurntRun,
} from './sources/euContext';
import { DANGER_VIEWS, DANGER_VIEW_ORDER, DEFAULT_DANGER_VIEW, type DangerView } from './dangerViews';
import { countMapped, mappedAreaFor, type BurntPolygon } from './fireCorroboration';
import {
  loadEffisSeasonEurope, fetchEffisOutlines, isOutlineless, seasonFeature, type EuropeSeason,
} from './sources/effisSeasonEurope';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { defaultPlayback, stepPlayback, prefetchTarget, daysPerSecondForTier, hoursPerSecondForTier } from './firePlayback';
import { frameAtValidTime } from '../sources/frameAtValidTime';
import { BottomSheet, type BottomSheetSnap } from '../mobile/BottomSheet';
import { useMediaQuery } from '../mobile/useIsMobile';
import { SeasonBars } from './list/FireCardParts';
import { LAYER_TILE, TILE_GROUPS, TILE_NOTE, softLabel } from './layerTiles';
import './layerTiles.css';
import type { PerfTier } from '../wind/perfGovernor';
import { dataAgeText, type DataRef } from '../dataAge';
import { fireSourceFor, fireIncidentSourcesFor, hasOfficialFireConfirmation } from '../officialSources';
import {
  FireIcon, IcoBarMap, IcoBarLayers, IcoBarFire, IcoBarSettings,
} from './fireIcons';
import {
  FireLayerCard, FIRE_LAYER_INFO, HOTSPOTS_DEGRADED_INFO, dangerInfoFor, soilDrynessInfoFor,
} from './FireLayerCard';
import { BR_LAYER, dangerCardMeta, DANGER_VIEW_CODE, BR_BADGE_LABEL, badgeOf } from './brandradarMeta';
import { recordTitle, recordName, regionLabel, Stat, type PanelSort } from './FireFootprintPanel';
import { FireMapCard, HistoryMapCard } from './FireMapCard';
import MapGestureHint, { type HintSpot } from '../map/MapGestureHint';
import { FireRegionSearch, type RegionHit } from './FireRegionSearch';
import { FireSourcesTile } from './FireSourcesTile';
import { ageText } from '../dataAge';
import { FireLinkNotice, type FireLinkNoticeKind } from './FireLinkNotice';
import { fireLinkSlug, findLiveRecord, findHistoryEntry, type FireLinkTarget } from './fireLink';
import './fireDeck.css';

/** Mobil: die vier Bereiche der Bottom-Bar (Vorlage B4–B6). */
/** Kopie einer Feature-Sammlung ohne die Einträge, auf die `drop` zutrifft (`null` bleibt `null`). */
function withoutFeatures(fc: GeoJSON.FeatureCollection | null, drop: (p: GeoJSON.GeoJsonProperties) => boolean): GeoJSON.FeatureCollection | null {
  return fc ? { ...fc, features: fc.features.filter((f) => !drop(f.properties)) } : null;
}
const NO_ZONES: readonly FireZone[] = [];
const NO_CLUSTERS: readonly FireCluster[] = [];
/** Saison 1.3.–31.10. (siehe `currentSeasonWindow`) als 0-basierte Monatsindizes. */
const SEASON_FIRST_MONTH = 2;
const SEASON_LAST_MONTH = 9;
const MONTH_ABBR = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
type MobileTab ='map' | 'layers' | 'fires' | 'time' | 'settings';

/** Ladezustand je Layer — „Fehler" schaltet den Layer AB und verlinkt die
 *  amtliche Quelle, statt eine leere Fläche zu zeigen (Gate-Punkt WB-T2-6). */
type LoadState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; ref: DataRef | null; note?: string }
  | { kind: 'error'; message: string };


/**
 * Welche Ausbau-Layer sind tatsächlich gebaut?
 *
 * Die zwei EDO-Layer (`fireDrought`, `fireVegetation`) standen hier als
 * „sichtbar und deaktiviert" (ungültiges EDO-CORS, `audit/waldbrand-ausbau.md`
 * §1) und sind am 2026-08-22 auf Jans Auftrag zurückgezogen — seitdem ist die
 * Ausbaustufe 2 vollständig gebaut und diese Menge deckungsgleich mit
 * `FIRE_EXTENDED_LAYERS`.
 */
const BUILT_EXTENDED = new Set<FireLayerId>(['fireFuel', 'fireBurnt', 'fireContext']);

/** Ist der Layer überhaupt schaltbar? MVP und die Wetterkarten-Layer (WW1)
 *  immer, Ausbaustufe 2 nur, wo die Quelle wirklich erreichbar ist. */
const isBuilt = (id: FireLayerId) =>
  FIRE_MVP_LAYERS.includes(id) || FIRE_WEATHER_MAP_LAYERS.includes(id) || FIRE_FOOTPRINT_LAYERS.includes(id)
  || FIRE_ANOMALY_LAYERS.includes(id) || BUILT_EXTENDED.has(id);

interface Props {
  onBack: () => void;
  onOpenFeature?: (id: RailFeature) => void;
  // --- Router: Sub-Route `/waldbrand/<view>` als Preset; der vollständige
  // Zustand steht seit SH3 in der QUERY (`fireUrl.ts`), nicht mehr im Fragment. ---
  initialView?: FireRouteView | null;
  /** Sub-Route von außen (nur Zurück/Vorwärts). */
  routeView?: FireRouteView | null;
  /** Zustand ⇒ passender Pfad (erster Lauf = replace, danach push). */
  onViewChange?: (view: FireRouteView, initial: boolean) => void;
  /**
   * SH3: Anfangszustand aus Pfad + Query. Der Wrapper hat einen Alt-Link `#wb=`
   * bereits umgeschrieben und das Preset der Sub-Route eingerechnet — hier
   * kommt der fertige Zustand an. `null` ⇒ Standard.
   */
  initialUrl?: ParsedFireQuery | null;
  /** SH3: Zustandsänderung ⇒ der Wrapper schreibt Pfad UND Query (einziger Schreiber). */
  onUrlState?: (s: FireUrlState) => void;
  /**
   * Link auf EINEN Brand (`/waldbrand/brand/<kennung>`, `fireLink.ts`): die Seite öffnet das Dossier dieses
   * Brandes — live (7 Tage), sonst in der Saison-Historie — oder sagt, dass er nicht (mehr) in den Daten ist.
   */
  initialFire?: FireLinkTarget | null;
  /** Der Brand-Link war unbrauchbar (kein gültiger Slug): die Übersicht öffnet, ein Hinweis sagt warum. */
  fireLinkInvalid?: boolean;
  /** Der markierte Brand hat sich geändert (`null` = keiner): der Wrapper schreibt den Pfad `/waldbrand/brand/<kennung>`. */
  onFireChange?: (slug: string | null) => void;
}

export default function FirePage({ onBack, onOpenFeature, initialView, routeView, onViewChange, initialUrl, onUrlState, initialFire, fireLinkInvalid, onFireChange }: Props) {
  /**
   * SH3: Der Anfangszustand kommt aus Pfad + Query. `parseFireQuery` im Wrapper
   * hat das Preset der Sub-Route bereits eingerechnet — deshalb gibt es hier
   * kein zweites `routePreset` mehr, das ihm widersprechen könnte.
   */
  const nowRef = useRef(Date.now());
  const initial = initialUrl ?? null;

  const [active, setActive] = useState<Set<FireLayerId>>(
    // Die immer aktiven Layer (FIRE_ALWAYS_ON) kommen bei JEDER Herkunft dazu.
    // Ein leeres Set aus der URL (`l=-`) ist eine ABSICHT und bleibt leer;
    // ganz ohne URL-Zustand gelten die Standard-Layer.
    // Ein Link auf eine EFFIS-Kartierung braucht den Saison-Korb, um sie zu finden: nur dann startet der Layer an.
    () => {
      const start = withFireAlwaysOn(initial ? initial.layers : FIRE_DEFAULT_LAYERS);
      if (initialFire?.kind === 'effis') start.add('fireBurnt');
      return start;
    },
  );
  const [time, setTime] = useState<FireTimeState>(() => {
    const base = defaultFireTimeState();
    // Brand-Link: die 7 Tage, damit ein Brand der letzten Tage im Live-Fenster liegt (sonst fällt er auf die Historie zurück).
    if (!initial) return initialFire ? { ...base, windowH: 168 } : base;
    // WF3: `t` mit Uhrzeit ⇒ Stundenachse (auch bei 0); reines Datum ⇒ Tagesachse.
    return {
      ...base,
      day: dayFromValidAt(initial.validAtMs, nowRef.current),
      windowH: initialFire ? 168 : initial.windowH,
      hour: initial.hourly ? fireHourFromValidAt(initial.validAtMs, nowRef.current) : 0,
      unit: initial.hourly ? 'hours' : 'days',
    };
  });
  const [basemap, setBasemap] = useState<FireBasemap>('satellite');
  /** Gebiet: fest Europa (Jans Auftrag 2026-10-30, kein Umschalter); die DACH-Pfade bleiben im Code. */
  const region: FireRegion = 'europe';
  /** Für welches Gebiet die Standortliste der Thermalanomalien geladen ist. */
  const thermalSitesRegionRef = useRef<FireRegion | null>(null);
  const [openInfo, setOpenInfo] = useState<FireLayerId | null>(null);
  // E3: Sub-Ansicht des EU-Index; E2: eingeblendete Zeitkörbe der Brandflächen.
  const [dangerView, setDangerView] = useState<DangerView>(initial?.dangerView ?? DEFAULT_DANGER_VIEW);
  const [burntBuckets, setBurntBuckets] = useState<Set<BurntBucket>>(
    () => new Set(initial?.burntBuckets ?? DEFAULT_BURNT_BUCKETS),
  );
  /** BF4: Tagesschritt der 7-Tage-Historie. `null` = alle sieben Tage. */
  const [burntDay, setBurntDay] = useState<number | null>(initial?.burntDay ?? null);
  /** WT1: Tiefe der Bodentrockenheit — Muster wie der Modus des Schnee-Layers. */
  const [soilMode, setSoilMode] = useState<SoilDrynessMode>(initial?.soilMode ?? DEFAULT_SOIL_MODE);
  // Hover/Fokus auf einer Dock-Zeile blendet den Steckbrief rechts als
  // „Vorschau"-Karte ein (Wetterkarten-Muster, Phase KD-R) — nur Desktop.

  // --- Daten ---------------------------------------------------------------
  const [hotspots, setHotspots] = useState<GeoJSON.FeatureCollection | null>(null);
  const [hotspotFootprints, setHotspotFootprints] = useState<GeoJSON.FeatureCollection | null>(null);
  const [hotspotProvider, setHotspotProvider] = useState<'firms' | 'gwis'>('firms');
  const [relhum, setRelhum] = useState<IconEuRelhum | null>(null);
  /** WT1 — Bodentrockenheit (ICON-D2 smi) der gewählten Tiefe. */
  const [smi, setSmi] = useState<IconD2Smi | null>(null);
  const [burntSeason, setBurntSeason] = useState<BurntRun | null>(null);
  const [burntArchive, setBurntArchive] = useState<BurntRun | null>(null);
  /** Flächen der letzten 7 Tage — Bestätigung der Detektionen (E1/E2). */
  const [burntWeek, setBurntWeek] = useState<BurntPolygon[]>([]);
  /** Europa: Saisonliste außerhalb DACH (ohne Umrisse) und die nachgeholten Umrisse je `id`. */
  const [europeSeason, setEuropeSeason] = useState<EuropeSeason | null>(null);
  const [europeOutlines, setEuropeOutlines] = useState<ReadonlyMap<string, BurntPolygon>>(() => new Map());
  /** Die Karteninstanz — für das Nachladen der Umrisse am Ausschnitt. */
  const [fireMapInst, setFireMapInst] = useState<MapLibreMap | null>(null);
  /** Die FIRMS-Zeilen des aktuellen Laufs — für die Zählung „in kartierter Fläche". */
  const [hotspotRows, setHotspotRows] = useState<readonly FirmsRow[]>([]);
  /** BA3: das Detektionsraster des angezeigten Fensters (Worker, nach dem Paint). */
  const [fireZones, setFireZones] = useState<readonly FireZone[]>([]);
  /** BC1: die Brand-Cluster desselben Fensters — aus demselben Worker-Aufruf. */
  const [clusters, setClusters] = useState<readonly FireCluster[]>([]);
  /** BC1: Landesumrisse für die Spalte „Land" (lazy, nach dem ersten Paint). */
  const [countryRings, setCountryRings] = useState<CountryRings | null>(null);
  /** BC1: markierter Cluster + der Auslöser, der die Karte hinfahren lässt. */
  const [selectedCluster, setSelectedCluster] = useState<string | null>(null);
  /** Brand-Link: die Cluster des Live-Fensters sind berechnet (auch: leer) — erst dann lässt sich der Brand suchen. */
  const [clustersDone, setClustersDone] = useState(false);
  /** Brand-Link: `live` → `history` → `done`/`gone`. Ohne Link gleich `done`. */
  const [linkStatus, setLinkStatus] = useState<'live' | 'history' | 'done' | 'gone'>(initialFire ? 'live' : 'done');
  const [linkNotice, setLinkNotice] = useState<FireLinkNoticeKind | null>(fireLinkInvalid ? 'invalid' : null);
  const [focusNonce, setFocusNonce] = useState(0);
  /**
   * BC1/BD3: welche Liste das Readout zeigt. Der dritte Wert „Layer" ist mit BD3 entfallen —
   * die Layer-Steckbriefe stehen jetzt im Dock unter ihrer Zeile (Jans Auftrag 2026-09-03).
   */
  const [readoutTab, setReadoutTab] = useState<'fires' | 'anomalies'>(initial?.readoutTab ?? 'fires');
  /**
   * BD2: die Bühne der Mitte — Karte (Standard) oder Dossier des markierten Brands. Permalink `ds`.
   * Ein Klick auf einen Brand (Karte oder Registry) schaltet auf Dossier; zurück über das Segment,
   * die Minikarte oder mobil „← Brände". Die Hauptkarte bleibt dabei montiert (nur außer Bild).
   */
  const [stage, setStage] = useState<'map' | 'dossier'>(initial?.dossier ? 'dossier' : 'map');
  /** Mobil: der Bereich der Bottom-Bar — Karte · Layer · Brände · Zeit. Die Thermalanomalien sind dort ein Segment in „Brände". */
  /**
   * SH3: Mobil öffnet die Seite auf der KARTE, sofern die URL nichts anderes
   * sagt. „Etwas anderes" heißt: eine Sub-Route im Pfad, ein ausdrücklich
   * genannter Reiter (`reiter=`) oder das Dossier. Der alte Hash trug dafür
   * `fp`/`ta`; ohne diese Unterscheidung öffnete jede Seite auf dem Blatt.
   */
  const [mobileTab, setMobileTab] = useState<MobileTab>(
    initialView || initial?.readoutExplicit || initial?.dossier ? 'fires' : 'map',
  );
  /** TA4: markierter Standort (auch ohne Eintrag im Fenster) — die Karte hebt ihn hervor. */
  const [selectedSite, setSelectedSite] = useState<string | null>(null);
  /**
   * BH3 — Historie-Fenster (Monat/Saison) statt des Live-Fensters. `null` = Live (24 h / 7 d,
   * unverändert). Im Historie-Modus bekommt die Karte KEINE Live-Daten (Hotspots, Raster, Hüllen,
   * Flächen, Pfeile — alles leer), sondern die Ereignispunkte der statischen Datei; die
   * Standort-Rauten bleiben, sie sind zeitlos. Kill-Switch `?bh=0` ⇒ die Fenster gibt es nicht.
   */
  // E7: das Preset der Sub-Route `/waldbrand/historie` setzt das Saison-Fenster, sofern die
  // Historie nicht per `?bh=0` abgeschaltet ist; ein Hash im Link gewinnt wie bisher.
  // Standard: Saison (Jan 16.10.). Ein Link mit Reiter Anomalien (Thermalanomalien) bleibt im Live-Fenster.
  // Brand-Link: erst das Live-Fenster; findet es den Brand nicht, wechselt die Auflösung (s. unten) in die Saison-Historie.
  const [history, setHistory] = useState<HistoryWindowKind | null>(() => (initialFire ? null : (historyEnabled() && (initial?.historyWindow ?? (initial?.readoutTab === 'anomalies' ? null : 'season'))) || null));
  const [historyRaw, setHistoryLoad] = useState<HistoryLoad>({ kind: 'idle' });
  /** Mobile Einstellungen: Monatsbereich der Saison (0-basiert, März = 2 … Oktober = 9); voll = unverändert. */
  const [histMonths, setHistMonths] = useState<[number, number]>([SEASON_FIRST_MONTH, SEASON_LAST_MONTH]);
  /** Historie filters of the „Brände" list (Jan 2026-11-13): area range in ha ([0, Infinity] = any) and countries (empty = all). They cut list, map and count alike. */
  const [histArea, setHistArea] = useState<readonly [number, number]>([0, Infinity]);
  const [histCountries, setHistCountries] = useState<readonly string[]>([]);
  const historyLoad = useMemo<HistoryLoad>(() => {
    if (historyRaw.kind !== 'ok') return historyRaw;
    const [lo, hi] = histMonths;
    const byMonth = history === 'season' && !(lo <= SEASON_FIRST_MONTH && hi >= SEASON_LAST_MONTH);
    const [haLo, haHi] = histArea;
    const byArea = haLo > 0 || haHi < Infinity;
    if (!byMonth && !byArea && histCountries.length === 0) return historyRaw;
    const entries = historyRaw.entries.filter((e) => {
      if (byMonth) {
        const m = new Date(e.firstMs).getUTCMonth();
        if (m < lo || m > hi) return false;
      }
      if (byArea) {
        const ha = historyAreaHa(e);
        if (ha == null || ha < haLo || ha > haHi) return false;
      }
      if (histCountries.length > 0 && (e.country == null || !histCountries.includes(e.country))) return false;
      return true;
    });
    return { ...historyRaw, entries, file: { ...historyRaw.file, counts: { ...historyRaw.file.counts, total: entries.length } } };
  }, [history, historyRaw, histMonths, histArea, histCountries]);
  /** Fires under the current filters — plants have their own tab and are not in this list, so they must not be in its number either. */
  const historyFireCount = useMemo(() => (historyLoad.kind === 'ok' ? historyLoad.entries.reduce((n, e) => n + (e.anomalyKind === 'site' ? 0 : 1), 0) : 0), [historyLoad]);
  /** Fires per month under the chosen area and countries — the bars above the month range (the range itself does not cut them). */
  const seasonCounts = useMemo<number[] | null>(() => {
    if (history !== 'season' || historyRaw.kind !== 'ok') return null;
    const n = new Array<number>(SEASON_LAST_MONTH - SEASON_FIRST_MONTH + 1).fill(0);
    const [haLo, haHi] = histArea;
    for (const e of historyRaw.entries) {
      if (e.anomalyKind === 'site') continue;
      if (haLo > 0 || haHi < Infinity) { const ha = historyAreaHa(e); if (ha == null || ha < haLo || ha > haHi) continue; }
      if (histCountries.length > 0 && (e.country == null || !histCountries.includes(e.country))) continue;
      const m = new Date(e.firstMs).getUTCMonth() - SEASON_FIRST_MONTH;
      if (m >= 0 && m < n.length) n[m]++;
    }
    return n;
  }, [history, historyRaw, histArea, histCountries]);
  /** Countries that occur in the loaded file (fires only), most events first — the options of the country filter. */
  const historyCountryOptions = useMemo(() => {
    if (historyRaw.kind !== 'ok') return [];
    const n = new Map<string, number>();
    for (const e of historyRaw.entries) if (e.country != null && e.anomalyKind !== 'site') n.set(e.country, (n.get(e.country) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [historyRaw]);
  const [selectedHistory, setSelectedHistory] = useState<string | null>(null);
  useEffect(() => {
    if (!history) { setHistoryLoad({ kind: 'idle' }); setSelectedHistory(null); return; }
    let alive = true;
    setHistoryLoad({ kind: 'loading' });
    void loadHistoryIndex(history).then((res) => { if (alive) setHistoryLoad(res); });
    return () => { alive = false; };
  }, [history]);
  const historyFc = useMemo(
    () => (history && historyLoad.kind === 'ok' ? historyToGeoJSON(historyLoad.entries) : null),
    [history, historyLoad],
  );
  const historyEntriesById = useMemo(
    () => (historyLoad.kind === 'ok' ? new Map(historyLoad.entries.map((e) => [e.id, e])) : null),
    [historyLoad],
  );
  const selectHistory = useCallback((id: string) => {
    const e = historyEntriesById?.get(id);
    if (!e) return;
    setSelectedHistory(id);
    setSelectedFootprint(null); setSelectedSite(null);
    // Ein Punkt hat keine Fläche — ein kleiner Kasten um ihn, damit der Zoom nicht ins Leere fährt.
    const d = 0.08;
    setFocusBbox([e.lon - d, e.lat - d, e.lon + d, e.lat + d]);
    setFocusNonce((n) => n + 1);
    setReadoutTab('fires'); setMobileTab('fires');
    // BD2f (Jans Rückmeldung 2026-08-31): auch im Historie-Modus (Monat/Saison) öffnet
    // ein Klick auf ein Ereignis — Karte wie Liste — die Detailansicht in der Mitte.
    setStage('dossier');
  }, [historyEntriesById]);
  // --- BP2: das Brandflächen-Panel (Registry) ------------------------------
  /** Panel links offen? (Permalink-Feld `fp`; unabhängig vom Layer-Schalter.) */
  const [fpSort, setFpSort] = useState<PanelSort>('area');
  const [fpFilter, setFpFilter] = useState<RecordFilter>(DEFAULT_FILTER);
  /** Umfang der EFFIS-Einträge: Standard die ganze Saison; ohne geladenen Saison-Korb (Layer aus) zeigt das Panel die 7 Tage. */
  const [fpEffisScope, setFpEffisScope] = useState<EffisScope>('season');
  const [hoverFootprint, setHoverFootprint] = useState<string | null>(null);
  const [selectedFootprint, setSelectedFootprint] = useState<string | null>(null);
  /** Fire whose info card is open on the map (a map click opens the card; the card opens the dossier). */
  const [mapCard, setMapCard] = useState<{ kind: 'fire' | 'history'; id: string } | null>(null);
  /** Registry id of the open fire card — read by the mobile tab effect without re-running it. */
  const mapCardRef = useRef<string | null>(null);
  const openMapCard = useCallback((id: string | null) => { mapCardRef.current = id; setMapCard(id ? { kind: 'fire', id } : null); }, []);
  /** History click on the MAP: mark the event and open its card; zoom and dossier follow from the card (`selectHistory`). */
  const selectHistoryFromMap = useCallback((id: string) => {
    if (!historyEntriesById?.get(id)) return;
    setSelectedHistory(id);
    setSelectedFootprint(null); setSelectedSite(null);
    setReadoutTab('fires');
    mapCardRef.current = null;
    setMapCard({ kind: 'history', id });
  }, [historyEntriesById]);
  /** Ziel des nächsten Fokus-Zooms — die Registry gibt ihre Bbox mit (eine Kamera-Logik in FireMap). */
  const [focusBbox, setFocusBbox] = useState<[number, number, number, number] | null>(null);
  const [shownFootprints, setShownFootprints] = useState(CLUSTER_PAGE);
  /** BP3: das statische Ortsverzeichnis — einmal, lazy, sobald das Panel sichtbar ist. */
  const [places, setPlaces] = useState<PlaceIndex | null>(null);
  // AF4: Kalibriermodell (statisch, per Commit-back) — nur wenn nicht abgeschaltet (`?afEst=0`).
  const [areaModel, setAreaModel] = useState<AreaModel | null>(null);
  /**
   * BC1: wie viele Zeilen im DOM stehen.
   *
   * Am Prod-Build gemessen: 1 111 Zeilen (7-Tage-Fenster) kosten vom Klick bis
   * zur Zeile im DOM **253 ms** — über der 200-ms-Grenze, und das auf dem
   * Desktop. Die Kosten stecken im Erzeugen von ~9 000 Knoten, nicht im
   * Zeichnen: `content-visibility: auto` machte es mit 303–366 ms sogar
   * schlechter. Deshalb ein **ausgesprochener** Deckel statt einer stillen
   * Kürzung: die Kopfzeile nennt die volle Zahl, die Liste sagt, wie viele davon
   * sie zeigt, und ein Knopf holt die nächsten.
   */
  /** GWBA1: Ereignisse des Laufs (A4-Bewertung im Steckbrief), EMS-Aktivierungen
   *  (A2, still geladen, nie blockierend) und GeoSphere-Kontext je AT-Ereignis (A3). */
  const [fireEvents, setFireEvents] = useState<readonly FireEvent[]>([]);
  const [emsActs, setEmsActs] = useState<readonly EmsActivation[]>([]);
  const [atContexts, setAtContexts] = useState<ReadonlyMap<string, AtWarnContext>>(new Map());
  /** A4: statische CORINE-Maske (25 KB PNG, einmal lazy im Leerlauf) — Plausibilität, nie Ausschluss. */
  const [clcMask, setClcMask] = useState<ClcMask | null>(null);
  /** TA3: die Standortliste persistenter Wärmequellen (≈ 40 KB gzip, einmal lazy im Leerlauf). */
  const [thermalSites, setThermalSites] = useState<ThermalSitesIndex | null>(null);
  const [load, setLoad] = useState<Partial<Record<FireLayerId, LoadState>>>({});
  const setLayerLoad = useCallback((id: FireLayerId, s: LoadState) => {
    setLoad((prev) => ({ ...prev, [id]: s }));
  }, []);

  // Start cover: see `usePageCover` (same rule on every feature page).
  // Only layers that are switched on can hold the cover; a layer that never reports (off, or no data) must not.
  // No layer has reported yet ⇒ still busy, but only for a short grace period (nothing may report at all).
  const [loadGrace, setLoadGrace] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setLoadGrace(false), 3000);
    return () => window.clearTimeout(t);
  }, []);
  const layersBusy = (loadGrace && Object.keys(load).length === 0) || Object.entries(load).some(([id, s]) => s?.kind === 'loading' && active.has(id as FireLayerId));
  const pageCover = usePageCover(fireMapInst, !layersBusy);
  /**
   * The raster layers (fuel map, protected areas) come straight from foreign map services and had no load state: an outage
   * looked like an empty map, i.e. like „nothing here“. A failed tile sets the error, a tile that arrives clears it.
   */
  useEffect(() => {
    const m = fireMapInst;
    if (!m) return;
    const layerOf = (src: unknown): FireLayerId | null => (src === 'fire-context' ? 'fireContext' : src === 'fire-fuel' ? 'fireFuel' : null);
    const onError = (e: unknown) => { const id = layerOf((e as { sourceId?: string }).sourceId); if (id) setLayerLoad(id, { kind: 'error', message: 'Kartendienst antwortet nicht' }); };
    const onData = (e: unknown) => {
      const ev = e as { sourceId?: string; tile?: { state?: string } };
      const id = layerOf(ev.sourceId);
      if (id && ev.tile?.state === 'loaded') setLoad((prev) => (prev[id]?.kind === 'error' ? { ...prev, [id]: { kind: 'idle' } } : prev));
    };
    m.on('error', onError); m.on('sourcedata', onData);
    return () => { m.off('error', onError); m.off('sourcedata', onData); };
  }, [fireMapInst, setLayerLoad]);
  const pageShown = pageCover.done;

  const activeList = useMemo(() => [...active], [active]);
  /** BR2: der Zähler im Dock-Kopf nennt die SCHALTBAREN Layer — die immer aktiven
   *  stehen in jedem Zustand und haben keine Zeile mehr, die man mitzählen könnte. */
  const switchableCount = activeList.filter((id) => !FIRE_ALWAYS_ON.includes(id)).length;
  const maxDay = sharedMaxDay(activeList);
  /**
   * WF3 — EINE Achse, zwei Einheiten: erzwungen (Stundenlayer) > gewählt > Tage.
   * `pos`/`sliderMax` sind der Reglerstand und -horizont in der geltenden Einheit;
   * `dayForLayers` ist der Tagesschritt, den die Tages-Layer (EU-Index, Boden)
   * zeigen — auf der Stundenachse der Kalendertag von „jetzt + h". Die amtliche
   * Stufe gehört seit 2026-08-19 NICHT mehr dazu: sie ist `instant` und zeigt
   * immer heute.
   */
  const unit = timeUnit(time, activeList);
  const hourly = unit === 'hours';
  const maxHour = sharedMaxHour(activeList);
  const sliderMax = hourly ? maxHour : maxDay;
  const pos = hourly ? time.hour : time.day;
  const windows = windowChoices(activeList);
  const lagging = laggingLayers(activeList, pos, unit);
  const dailyOnly = hourly ? dailyOnlyLayers(activeList, time.hour) : [];
  const nowMs = Date.now();
  const dayForLayers = hourly ? dayOfHour(time.hour, nowMs) : time.day;

  // Der Zustand wird nach JEDER Layer-Änderung nachgezogen — sonst steht der
  // Regler auf einem Tag, den ein neu zugeschalteter Layer nicht liefert.
  useEffect(() => {
    setTime((t) => reconcileFireTime(t, activeList));
  }, [activeList]);

  // --- Laden: strikt LAZY, erst beim Aktivieren des jeweiligen Layers -------
  // Das ist keine Optimierung, sondern eine Auflage: `geo.admin.ch` verlangt
  // Fair Use (ein Abruf je Sitzung).
  //
  // 2026-08-19: Der Ladeweg der amtlichen Stufe (BAFU-Gefahrenstufen + die 484
  // DWD-Stationsdateien) ist mit dem Layer entfallen, und mit dem Rückzug der
  // Feuerverbote (gleicher Tag) auch der BAFU-Abruf der Präventionsmassnahmen.
  // Die Quellmodule `sources/dwdFireIndex.ts` und `sources/bafuFire.ts` bleiben
  // im Repo — sie sind verifiziert und wiederverwendbar —, werden aber von der
  // App nicht mehr aufgerufen und landen damit auch nicht mehr im Bundle.

  /**
   * Hotspots: **NASA FIRMS zuerst, GWIS als Rückfallebene** (Phase F1).
   *
   * FIRMS führt den vollen Attributsatz (`frp`, `confidence`, `scan`/`track`,
   * `daynight`, Satellit) und ist damit die einzige der beiden Quellen, aus der
   * sich Intensität und Verlässlichkeit einer Detektion darstellen lassen. Der
   * Zugriff läuft über die Edge Function `/_firms/*`, die den MAP_KEY
   * serverseitig einsetzt (`docs/DATA_SOURCES.md` §W.2.1).
   *
   * Fällt dieser Pfad aus — Proxy nicht konfiguriert (503), Transaktionslimit,
   * NASA nicht erreichbar —, wird auf den keylosen GWIS-Fensterlayer
   * zurückgefallen. Das ist **exakt das bisherige Verhalten**: Punkte ohne
   * Intensität. Der Layer sagt das dann auch (`degradedReason`), statt eine
   * ärmere Anzeige wie die volle aussehen zu lassen.
   */
  useEffect(() => {
    // BP2: die Registry braucht dieselben Detektionen — der Abruf läuft, sobald
    // EINER der beiden Layer an ist; der Ladezustand steht an beiden Zeilen.
    if (!active.has('fireHotspots') && !active.has('fireFootprints')) return;
    const ac = new AbortController();
    const setDetLoad = (st: LoadState) => { setLayerLoad('fireHotspots', st); setLayerLoad('fireFootprints', st); };
    setDetLoad({ kind: 'loading' });
    void (async () => {
      let run: HotspotRun;
      // E1/E2 — die Bestätigung durch die EFFIS-Kartierung: die Brandflächen der
      // letzten sieben Tage (~100 KB in DACH), parallel zu FIRMS. Das ist der
      // EINE zusätzliche Abruf dieser Phase (V-225). Er ist Beiwerk: Scheitert
      // er, fehlen nur Bestätigungszeile und Gegenprobe — der Layer selbst
      // meldet keinen Fehler, denn seine Daten sind vollständig.
      const weekP: Promise<BurntPolygon[]> = fetchBurntWeek(ac.signal, region)
        .then((polys) => { if (!ac.signal.aborted) setBurntWeek(polys); return polys; })
        .catch(() => { if (!ac.signal.aborted) setBurntWeek([]); return []; });
      // A2 (GWBA1): Copernicus-EMS-Aktivierungen als Abzeichen — interne API,
      // liefert bei jedem Fehler `[]`, blockiert nichts, zeigt keinen Ladezustand.
      void fetchEmsActivations(ac.signal, region).then((acts) => { if (!ac.signal.aborted) setEmsActs(acts); });
      let builtEvents: FireEvent[] = [];
      let at = Date.now();
      try {
        // V-222 (Jan, 2026-08-15): ERST laden und rendern — ohne Einordnung.
        // Bis die Klassifikation vorliegt, behauptet kein Punkt etwas (kein
        // Grau). Die Einordnung folgt danach im Worker (s. u.).
        at = Date.now();
        run = await fetchFirmsHotspots(time.windowH, ac.signal, at, undefined, region);
      } catch (primary) {
        if (ac.signal.aborted) return;
        try {
          const g = await fetchHotspots(time.windowH, ac.signal, region);
          run = {
            points: g.features,
            footprints: { type: 'FeatureCollection', features: [] },
            count: g.count,
            latestAcqMs: g.latestAcqMs,
            oldestAcqMs: g.oldestAcqMs,
            windowH: g.windowH,
            truncated: g.truncated,
            skipped: 0,
            provider: 'gwis',
            degradedReason: (primary as Error).message,
            // GWIS liefert keine Zeilen im FIRMS-Format — ohne sie keine
            // Ereignisbildung. Das ist ehrlich: im Notbetrieb gibt es die
            // Einordnung nicht, und der Steckbrief behauptet sie auch nicht.
            rows: [],
            staticCount: 0,
            // Im Notbetrieb gibt es keine FIRMS-Einzelabrufe mehr, über die man
            // etwas aussagen könnte — der Grund steht in `degradedReason`.
            failedFetches: 0,
            plannedFetches: 0,
          };
        } catch (fallback) {
          if (ac.signal.aborted) return;
          setHotspots(null);
          setHotspotFootprints(null);
          setDetLoad({ kind: 'error', message: (fallback as Error).message });
          return;
        }
      }
      if (ac.signal.aborted) return;
      setHotspots(run.points);
      setHotspotFootprints(run.footprints);
      setHotspotProvider(run.provider);
      setHotspotRows(run.rows);
      setFireEvents(builtEvents);
      // BA3: das Detektionsraster gehört zum ANGEZEIGTEN Fenster, nicht zu den
      // 7 Tagen der Einordnung — sonst zeigte die 24-h-Ansicht die Fläche einer
      // Woche. Geleert wird beim FENSTERWECHSEL (eigener Effekt weiter unten),
      // nicht hier: dieser Effekt läuft auch, wenn ein ganz anderer Layer
      // geschaltet wird, und das Raster soll dabei nicht flackern.
      // Der GWIS-Notbetrieb liefert keine `rows` und damit kein Raster — GWIS
      // führt weder `scan` noch `track` (V-199).
      // BC1: die Brand-Cluster hängen an derselben Eingabe und teilen deshalb
      // Aufruf und Lebenszyklus mit dem Raster (eine Worker-Nachricht, nicht zwei).
      if (run.rows.length === 0) { setFireZones([]); setClusters([]); setClustersDone(true); }
      if (run.rows.length > 0) {
        const zoneRows = run.rows;
        const idleZones = (cb: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb) : setTimeout(cb, 200));
        idleZones(() => {
          void computeZonesAndClusters(zoneRows, undefined, ac.signal)
            .then((r) => {
              if (ac.signal.aborted) return;
              setFireZones(r.zones);
              setClusters(r.clusters);
              setClustersDone(true);
            })
            .catch(() => { if (!ac.signal.aborted) setClustersDone(true); /* Beiwerk: ohne Raster bleiben Punkte und Footprints */ });
        });
      }
      // V-222: Klassifikation NACH dem ersten Paint, im Leerlauf, im Worker.
      // Im 24-h-Fenster werden dafür die 7 Tage nachgeladen — ausschließlich
      // zur Einordnung (≥ 5 verschiedene Tage), nie zur Anzeige. 42 Transaktionen
      // je Cachefenster hinter dem Edge-Cache, geteilt, nutzerzahl-unabhängig.
      if (run.provider === 'firms' && run.rows.length > 0) {
        const displayed = run;
        const idle = (cb: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb) : setTimeout(cb, 250));
        idle(() => {
          void (async () => {
            try {
              const classRows = time.windowH >= 168
                ? displayed.rows
                : (await fetchFirmsHotspots(168, ac.signal, at, undefined, region)).rows;
              if (ac.signal.aborted) return;
              const cls = await classifyHotspots(classRows, at, ac.signal);
              if (ac.signal.aborted) return;
              const keys = new Set(cls.staticKeys);
              // E2: Die EFFIS-Kartierung schlägt die Ortsfest-Vermutung (Varallo):
              // sie hebt das Grau auf, macht aber NIE etwas grau.
              if (keys.size > 0) {
                const polys = await weekP;
                if (polys.length > 0) {
                  for (const r of classRows) {
                    const k = detectionKey(r);
                    if (keys.has(k) && mappedAreaFor(r, polys)) keys.delete(k);
                  }
                }
              }
              if (ac.signal.aborted) return;
              // Anwenden auf die ANGEZEIGTEN Zeilen (24 h oder 7 d) — jetzt erst grau.
              const refined = toRun(displayed.rows, displayed.windowH, at, displayed.skipped, keys,
                displayed.failedFetches, displayed.plannedFetches);
              setHotspots(refined.points);
              setHotspotFootprints(refined.footprints);
              setFireEvents(cls.events);
              // BC1: dieselbe Schlüsselmenge, die die Punkte grau macht, macht
              // die Zeile grau. Ein zweiter Cluster-Lauf ist nötig, weil erst
              // hier feststeht, was ortsfest ist — vorher behauptet die Liste
              // nichts (V-222). Beiwerk: scheitert er, bleibt die Liste ohne
              // Vorbehalt stehen, statt zu verschwinden.
              void computeFireClusters(displayed.rows, keys, undefined, ac.signal)
                .then((cl) => { if (!ac.signal.aborted) setClusters(cl); })
                .catch(() => { /* die Liste ohne Vorbehalt ist besser als keine */ });
              // A3: GeoSphere-Kontext für AT-Ereignisse — gedeckelt, still, nie Bestätigung.
              void fetchWarnContextsFor(cls.events, ac.signal)
                .then((m) => { if (!ac.signal.aborted) setAtContexts(m); })
                .catch(() => { /* still */ });
              const counted = `${displayed.count} Detektionen${displayed.truncated ? ' (Anzeige begrenzt)' : ''}`
                + (refined.staticCount > 0 ? `, davon ${refined.staticCount} ortsfest (grau)` : '')
                + (time.windowH < 168 ? ' · Einordnung aus 7 Tagen Vorgeschichte' : '')
                + (cls.where === 'main' ? ' · Einordnung im Hauptthread (kein Worker)' : '')
                // Der Teilausfall-Hinweis muss auch NACH der Einordnung stehen:
                // diese Zeile ersetzt die erste, und ohne ihn verschwände die
                // Lücke wieder aus der Anzeige (im Smoke genau so passiert).
                + (displayed.failedFetches > 0
                  ? ` · ${displayed.failedFetches} von ${displayed.plannedFetches} Abrufen ohne Antwort — die Anzeige kann Lücken haben`
                  : '');
              setDetLoad({
                kind: 'ok',
                ref: displayed.latestAcqMs != null ? { atMs: displayed.latestAcqMs, kind: 'measured' } : null,
                note: counted,
              });
            } catch {
              // Klassifikation ist Beiwerk: scheitert sie, bleibt der neutrale
              // Zustand — kein Punkt behauptet etwas, der Layer meldet keinen Fehler.
              if (!ac.signal.aborted) {
                setDetLoad((() => ({
                  kind: 'ok' as const,
                  ref: displayed.latestAcqMs != null ? { atMs: displayed.latestAcqMs, kind: 'measured' as const } : null,
                  note: `${displayed.count} Detektionen · Einordnung nicht verfügbar`,
                }))());
              }
            }
          })();
        });
      }
      // A4: die Landbedeckungsmaske nach dem ersten Paint im Leerlauf laden —
      // eine statische Datei, danach null Requests je Nachschlagen.
      // Europa: dieselbe Maske plus die dünne Europa-Ergänzung (außerhalb DACH).
      if (!clcMask || (region === 'europe' && !clcMask.europe)) {
        const idle = (cb: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb) : setTimeout(cb, 300));
        idle(() => { void loadClcMaskFor(region).then((m) => { if (m && !ac.signal.aborted) setClcMask(m); }); });
      }
      // TA3: die Standortliste persistenter Wärmequellen — ebenso statisch, ebenso im
      // Leerlauf; ohne sie (Fehler, `?ta=0`) bleibt `anomaly` überall null.
      // Europa: die Europa-Datei (Standorte außerhalb der DACH-Box) kommt dazu.
      if (!thermalSites || thermalSitesRegionRef.current !== region) {
        const idle = (cb: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb) : setTimeout(cb, 350));
        idle(() => {
          void loadThermalSitesFor(region).then((s) => {
            if (s && !ac.signal.aborted) { thermalSitesRegionRef.current = region; setThermalSites(s); }
          });
        });
      }
      // BC1: die drei Landesumrisse für die Spalte „Land" der Cluster-Liste.
      // Ebenfalls im Leerlauf, und die Karte hat sie für ihre DACH-Maske
      // ohnehin schon geholt — der Cache in `countryMask.ts` teilt den Abruf.
      // Ohne sie behauptet die Liste kein Land (sie zeigt „—"), statt zu raten.
      if (!countryRings) {
        const idle = (cb: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb) : setTimeout(cb, 400));
        idle(() => {
          void Promise.all((['DE', 'AT', 'CH'] as Country[]).map(
            async (c) => [c, await loadCountryRings(c)] as const,
          ))
            .then((pairs) => { if (!ac.signal.aborted) setCountryRings(new Map(pairs)); })
            .catch(() => { /* ohne Umrisse bleibt die Spalte „—" — kein Fehlerfall */ });
        });
      }
      setAtContexts(new Map());
      const counted = run.count === 0
        ? 'keine Detektion im Fenster'
        : `${run.count} Detektionen${run.truncated ? ' (Anzeige begrenzt)' : ''}`
          + (run.provider === 'firms' ? ' · Einordnung läuft …' : '');
      // Ein Teilausfall wird GESAGT: die Anzeige stimmt für die Abrufe, die
      // geantwortet haben, und kann dort Lücken haben, wo einer fehlt. Ohne
      // diesen Satz sähe eine unvollständige Liste wie eine vollständige aus.
      const partial = run.failedFetches > 0
        ? ` · ${run.failedFetches} von ${run.plannedFetches} Abrufen ohne Antwort — die Anzeige kann Lücken haben`
        : '';
      setDetLoad({
        kind: 'ok',
        ref: run.latestAcqMs != null ? { atMs: run.latestAcqMs, kind: 'measured' } : null,
        note: run.provider === 'gwis'
          ? `${counted} · Notbetrieb: NASA FIRMS nicht erreichbar, Anzeige ohne Intensität`
          : counted + partial,
      });
    })();
    return () => ac.abort();
  }, [active, time.windowH, setLayerLoad, region]);

  /**
   * BA3 — beim Wechsel des Rückblickfensters wird das Raster geleert, BEVOR das
   * neue gerechnet ist. Sonst zeigte die 24-h-Ansicht für einen Moment die
   * Fläche einer ganzen Woche und behauptete damit etwas Falsches. Das Leeren
   * hängt bewusst NUR am Fenster: ein Layer-Umschalter irgendwo sonst darf das
   * Raster nicht flackern lassen.
   */
  // BC1: dieselbe Regel für die Cluster-Liste — sie gilt für das ANGEZEIGTE
  // Fenster. Eine Liste aus sieben Tagen über einer 24-h-Karte wäre genau die
  // stille Falschaussage, gegen die das Leeren hier steht. Die Markierung fällt
  // mit weg: ihre Kennung gehört zum alten Fenster.
  useEffect(() => { setFireZones([]); setClusters([]); setClustersDone(false); setSelectedCluster(null); }, [time.windowH]);

  /**
   * BC1 — die Liste, wie sie angezeigt wird: Cluster plus Landeszuordnung.
   * Ohne geladene Umrisse bleibt `country` `null` und die Zeile zeigt „—";
   * geraten wird nichts (die Detektionen reichen über DACH hinaus, V-221).
   */
  const clusterList = useMemo(
    () => withCountries(clusters, countryRings),
    [clusters, countryRings],
  );

  /**
   * BP5: Refs auf die Liste, weil der Karten-Rückruf weiter oben registriert
   * wird als die Registry gebaut ist. Derselbe Grund wie bei `stateRef` in
   * `FireMap` — der Handler soll nicht auf dem ersten Bestand einfrieren.
   */
  const recordsRef = useRef<readonly FireRecord[]>([]);
  const panelRecordsRef = useRef<readonly FireRecord[]>([]);

  /**
   * Auswahl von der KARTE: nur markieren. Die Karte bewegt sich nicht — man hat
   * gerade auf das geklickt, was man sieht. Damit die Markierung sichtbar wird,
   * schaltet das Readout auf die Liste; sonst wäre der Klick folgenlos.
   */
  const selectFromMap = useCallback((id: string | null): boolean => {
    setSelectedCluster(id);
    if (!id) { openMapCard(null); return false; }
    setReadoutTab('fires');
    // BP5: die Hülle gehört zu einer Detektionsgruppe, die Liste führt Brände.
    // Der Klick markiert deshalb den Brand, der diese Gruppe enthält — sonst
    // wäre er seit der Verschmelzung folgenlos. Frühere Kennungen zählen mit
    // (Verschmelzung mehrerer Gruppen zu einem Brand, `previousIds`).
    const rec = recordsRef.current.find(
      (r) => r.sources.cluster?.id === id || r.previousIds.includes(`fire:${id.split('@')[0]}`),
    );
    if (!rec) return false;
    openMapCard(rec.id);
    setSelectedFootprint(rec.id);
    // TA4: ein Eintrag mit Anlagenmuster gehört zum Reiter „Thermalanomalien";
    // BD2b (Jans Auftrag 2026-08-31): auch er öffnet sein Dossier — seit der Info-Kachel
    // über deren Knopf; der Reiter (und damit die Registry links) bleibt „Thermalanomalien".
    if (rec.anomaly?.kind === 'site') { setSelectedSite(rec.anomaly.siteId); setReadoutTab('anomalies'); return true; }
    const rank = panelRecordsRef.current.findIndex((r) => r.id === rec.id);
    if (rank >= 0) setShownFootprints((n) => Math.max(n, Math.ceil((rank + 1) / CLUSTER_PAGE) * CLUSTER_PAGE));
    // BD2a (Jans Auftrag 2026-08-31): ein Brand-Klick auf der Karte führt ins
    // Dossier — auch ohne Brandflächen-Layer; seit 22.10. über die Info-Kachel.
    return true;
  }, [openMapCard]);

  /** Wie viele Detektionen liegen in einer kartierten Fläche der letzten Woche? */
  const mappedCount = useMemo(
    () => (hotspotRows.length && burntWeek.length ? countMapped(hotspotRows, burntWeek) : 0),
    [hotspotRows, burntWeek],
  );

  // Feuerwetter-Treiber (ICON-EU relhum_2m, DACH und Europa). Lazy und progressiv:
  // `onProgress` liefert jeden fertigen Schritt, damit der nahe Horizont sofort
  // steht statt erst nach dem letzten Frame.
  useEffect(() => {
    if (!active.has('fireWeather')) return;
    const ac = new AbortController();
    setLayerLoad('fireWeather', { kind: 'loading' });
    void fetchIconEuRelhum(ac.signal, (partial) => {
      if (!ac.signal.aborted) setRelhum(partial);
    })
      .then((r) => {
        if (ac.signal.aborted) return;
        setRelhum(r);
        setLayerLoad('fireWeather', {
          kind: 'ok',
          ref: { atMs: r.runAt.getTime(), kind: 'run' },
          note: `${r.frames.length} Stundenschritte`,
        });
      })
      .catch((e) => {
        if (ac.signal.aborted) return;
        setRelhum(null);
        setLayerLoad('fireWeather', { kind: 'error', message: (e as Error).message });
      });
    return () => ac.abort();
  }, [active, setLayerLoad]);

  /**
   * WT1 — Bodentrockenheit (ICON-D2 `smi`). Lazy wie alle Layer hier, und
   * zusätzlich **modus-lazy**: ein Tiefenwechsel lädt neu, weil jede Ebene eine
   * eigene Datei ist (Muster Schnee-Layer, `MapView.tsx` installSnow).
   */
  useEffect(() => {
    if (!active.has('fireSoilDryness')) return;
    const ac = new AbortController();
    setLayerLoad('fireSoilDryness', { kind: 'loading' });
    // Beim Tiefenwechsel den alten Stand SOFORT verwerfen: sonst zeigte die
    // Karte weiter den Oberboden, während die Zeile schon „Wurzelzone" sagt.
    setSmi((cur) => (cur && cur.mode !== soilMode ? null : cur));
    void fetchIconD2Smi(soilMode, ac.signal, (partial) => {
      if (!ac.signal.aborted) setSmi(partial);
    })
      .then((s) => {
        if (ac.signal.aborted) return;
        setSmi(s);
        // Der Anteil unter dem Welkepunkt ist die ehrliche Kurzfassung der Lage:
        // eine Zahl aus DIESEM Lauf, nicht aus einer Klimatologie.
        const pct = Math.round(s.shareBelowWilting * 100);
        setLayerLoad('fireSoilDryness', {
          kind: 'ok',
          ref: { atMs: s.runAt.getTime(), kind: 'run' },
          note: `${s.frames.length} Stundenschritte · ${SOIL_MODE_LABEL[s.mode]} `
            + `· ${pct} % der Bodenfläche am oder unter dem Welkepunkt`,
        });
      })
      .catch((e) => {
        if (ac.signal.aborted) return;
        setSmi(null);
        setLayerLoad('fireSoilDryness', { kind: 'error', message: (e as Error).message });
      });
    return () => ac.abort();
  }, [active, soilMode, setLayerLoad]);

  /**
   * Zielzeit der Modell-Frames (RH-Treiber, Boden) — EINE Regel für beide:
   * auf der Stundenachse „jetzt + h"; auf der Tagesachse der **Mittag (12 UTC)**
   * des gewählten Tages — 12 UTC ist die Bezugszeit der FWI-Familie, also
   * fachlich der richtige Anker und nicht bloß eine bequeme Mitte. „Jetzt" wird
   * im Memo gelesen und nur bei Regler- oder Einheitenwechsel neu bestimmt —
   * wie vor WF3, als die Mittagsrechnung im Memo stand.
   */
  const frameTargetMs = useMemo(() => (hourly
    ? Date.now() + time.hour * 3_600_000
    : Date.UTC(
      new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 12,
    ) + time.day * 86_400_000), [hourly, time.hour, time.day]);

  /**
   * Der Bodenfeuchte-Frame zur Zielzeit (nächster `validAt`, `frameAtValidTime`).
   * Zeigt der geladene Stand eine andere Tiefe als die gewählte, wird NICHTS
   * gezeigt: lieber eine leere Fläche als eine, die die falsche Tiefe behauptet.
   */
  const soil = useMemo(() => {
    if (!smi?.frames.length || smi.mode !== soilMode) return null;
    const best = frameAtValidTime(smi.frames, frameTargetMs);
    return { image: best.image, width: best.width, height: best.height, uvBounds: smi.uvBounds };
  }, [smi, soilMode, frameTargetMs]);

  /**
   * Der RH-Frame zur Zielzeit. Der Treiber läuft in **Stunden**schritten
   * (0…+24 h ab Lauf): auf der Tagesachse sieht man davon den Mittagsschritt,
   * auf der Stundenachse (WF3) jeden einzelnen.
   */
  const weather = useMemo(() => {
    if (!relhum?.frames.length) return null;
    const best = frameAtValidTime(relhum.frames, frameTargetMs);
    return {
      image: best.image, width: best.width, height: best.height, uvBounds: relhum.uvBounds,
    };
  }, [relhum, frameTargetMs]);


  /**
   * E2 — kartierte Brandflächen in zwei Zeitkörben. Jeder eingeblendete Korb
   * wird eigenständig geladen (Saison ~1,4 MB, Archiv ~4,8 MB — nur auf Wunsch).
   * Zeitspanne, Stand und Kartierschwelle kommen AUS DEN DATEN (die Lehre aus
   * V-198 — und aus V-224, wo unser eigener Deckel „2016–2018" vortäuschte).
   */
  useEffect(() => {
    if (!active.has('fireBurnt')) return;
    const ac = new AbortController();
    const wanted = [...burntBuckets];
    if (wanted.length === 0) {
      setLayerLoad('fireBurnt', { kind: 'ok', ref: null, note: 'kein Zeitkorb eingeblendet' });
      return;
    }
    // BF4: `week` ist ein FILTER auf den Saison-Korb, kein eigener Abruf —
    // `week ⊂ season` ist am Bestand belegt (audit/brandflaechen-echtzeit.md §6).
    // Deshalb wird hier über die Abruf-Körbe iteriert, nicht über die Anzeige-Körbe.
    // Europa (2026-10-31, Jan): der DACH-Saisonkorb wird NICHT mehr live geholt — die statische
    // Europa-Liste trägt jede Fläche der Saison, auch in DE/AT/CH (Umrisse ab Zoom 9 und im
    // Dossier); der langsame EFFIS-Abruf stand vor dem ersten Bild. Nur das Archiv bleibt live.
    const toFetch = [...new Set(wanted.map(fetchBucketOf))].filter((b) => !(region === 'europe' && b === 'season'));
    if (toFetch.length === 0) return;
    setLayerLoad('fireBurnt', { kind: 'loading' });
    void (async () => {
      const runs: Partial<Record<BurntFetchBucket, BurntRun>> = {};
      const errors: string[] = [];
      await Promise.all(toFetch.map(async (b) => {
        try {
          runs[b] = await fetchBurntAreas(b, ac.signal);
        } catch (e) {
          errors.push((e as Error).message);
        }
      }));
      if (ac.signal.aborted) return;
      if (runs.season) setBurntSeason(runs.season);
      if (runs.archive) setBurntArchive(runs.archive);
      const loaded = toFetch.filter((b) => runs[b]);
      if (loaded.length === 0) {
        setLayerLoad('fireBurnt', { kind: 'error', message: errors[0] ?? 'unbekannter Fehler' });
        return;
      }
      const now = Date.now();
      const parts = loaded.map((b) => {
        const r = runs[b]!;
        return `${r.count} Flächen · ${burntPeriodLabel(r, now)}${r.truncated ? ' · Anzeige begrenzt, die JÜNGSTEN fehlen' : ''}`;
      });
      const thresholds = loaded.map((b) => burntThresholdNote(runs[b]!));
      const failed = toFetch.filter((b) => !runs[b]).map((b) => (b === 'season' ? 'Saison' : 'Archiv'));
      setLayerLoad('fireBurnt', {
        kind: 'ok',
        // Der Stand ist die jüngste Bearbeitung durch EFFIS — im Saison-Korb eine
        // echte Referenzzeit. Das Archiv allein hat keinen „Stand", nur eine Spanne.
        ref: runs.season?.lastUpdateMs != null ? { atMs: runs.season.lastUpdateMs, kind: 'measured' } : null,
        note: `${parts.join(' · ')} · ${thresholds[0]}`
          + (failed.length ? ` · ⚠ ${failed.join('/')} nicht geladen` : ''),
      });
    })();
    return () => ac.abort();
  }, [active, burntBuckets, setLayerLoad, region]);

  // Europa: die Saisonliste — statisch, einmal je Sitzung, sofort (sie IST der Saison-Korb, s. o.).
  useEffect(() => {
    if (region !== 'europe' || !active.has('fireBurnt') || europeSeason) return;
    let alive = true;
    void loadEffisSeasonEurope().then((list) => { if (alive && list) setEuropeSeason(list); });
    return () => { alive = false; };
  }, [region, active, europeSeason]);

  /** Umrisse nachholen (WFS `featureid`) und in den Bestand legen — nur, wenn wirklich neue da sind. */
  const addOutlines = useCallback((ids: readonly string[]) => {
    if (ids.length === 0) return;
    void fetchEffisOutlines(ids).then((polys) => {
      if (polys.length === 0) return;
      setEuropeOutlines((prev) => {
        if (polys.every((x) => prev.get(x.id) === x)) return prev;
        const next = new Map(prev);
        for (const x of polys) next.set(x.id, x);
        return next;
      });
    });
  }, []);

  /**
   * Der Saison-Korb, wie ihn die Seite benutzt. In DACH (und solange die Europa-Liste fehlt)
   * exakt `burntSeason`. In Europa ergänzt um jede Fläche der Saisonliste außerhalb des
   * DACH-Abrufs — je Fläche der beste vorhandene Stand: nachgeholter Umriss, sonst Umriss aus
   * dem Wochenkorb (live), sonst der Listeneintrag ohne Umriss (Karte: Punkt). Flächen des
   * Wochenkorbs, die jünger als die Liste sind, kommen dazu.
   */
  const seasonAll = useMemo<BurntRun | null>(() => {
    if (region !== 'europe' || !europeSeason) return burntSeason;
    const polygons: BurntPolygon[] = burntSeason ? [...burntSeason.polygons] : [];
    const features: GeoJSON.Feature[] = burntSeason ? [...burntSeason.features.features] : [];
    const have = new Set(polygons.map((x) => x.id));
    const week = new Map(burntWeek.map((x) => [x.id, x]));
    const add = (x: BurntPolygon) => { have.add(x.id); polygons.push(x); features.push(seasonFeature(x)); };
    for (const listed of europeSeason.polygons) {
      if (!have.has(listed.id)) add(europeOutlines.get(listed.id) ?? week.get(listed.id) ?? listed);
    }
    const yearStart = Date.UTC(new Date().getUTCFullYear(), 0, 1);
    for (const x of burntWeek) if (!have.has(x.id) && x.firedateMs != null && x.firedateMs >= yearStart) add(x);
    let from: number | null = null, to: number | null = null, upd: number | null = null;
    let minHa: number | null = null, maxHa: number | null = null;
    for (const x of polygons) {
      if (x.firedateMs != null) { if (from == null || x.firedateMs < from) from = x.firedateMs; if (to == null || x.firedateMs > to) to = x.firedateMs; }
      if (x.lastUpdateMs != null && (upd == null || x.lastUpdateMs > upd)) upd = x.lastUpdateMs;
      if (x.areaHa != null) { if (minHa == null || x.areaHa < minHa) minHa = x.areaHa; if (maxHa == null || x.areaHa > maxHa) maxHa = x.areaHa; }
    }
    const day = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString().slice(0, 10));
    return {
      bucket: 'season', features: { type: 'FeatureCollection', features }, polygons, count: polygons.length,
      from: day(from), to: day(to), lastUpdateMs: upd, minAreaHa: minHa, maxAreaHa: maxHa,
      truncated: burntSeason?.truncated ?? false,
    };
  }, [region, europeSeason, burntSeason, burntWeek, europeOutlines]);
  /** Saison-Korb für Liste und Brandflächen je Brand: ist der Layer aus, zeichnet die Registry keine früheren Flächen (nur die 7 Tage). */
  const registrySeason = active.has('fireBurnt') ? seasonAll : null;

  // Europa: Ladezustand des Saison-Korbs aus der Liste (kein Live-Abruf mehr); das Archiv setzt seinen eigenen.
  useEffect(() => {
    if (region !== 'europe' || !active.has('fireBurnt') || !(burntBuckets.has('season') || burntBuckets.has('week')) || burntBuckets.has('archive')) return;
    if (!europeSeason || !seasonAll) { setLayerLoad('fireBurnt', { kind: 'loading' }); return; }
    setLayerLoad('fireBurnt', {
      kind: 'ok',
      ref: seasonAll.lastUpdateMs != null ? { atMs: seasonAll.lastUpdateMs, kind: 'measured' } : null,
      note: `${seasonAll.count} Flächen · ${burntPeriodLabel(seasonAll, Date.now())} · ${burntThresholdNote(seasonAll)}`,
    });
  }, [region, active, burntBuckets, europeSeason, seasonAll, setLayerLoad]);

  /**
   * Umrisse am Ausschnitt: ab Zoom 9 holt die Seite die Umrisse der Saisonflächen im Bild nach
   * (höchstens 250 je Ausschnitt — sonst erst näher heran). Weiter draußen bleiben es Punkte;
   * ein Umriss wäre dort ohnehin kaum ein Pixel groß.
   */
  const outlinelessRef = useRef<readonly BurntPolygon[]>([]);
  outlinelessRef.current = useMemo(
    () => (region === 'europe' && registrySeason ? registrySeason.polygons.filter(isOutlineless) : []),
    [region, registrySeason],
  );
  useEffect(() => {
    const m = fireMapInst;
    if (!m || region !== 'europe') return;
    const onMove = () => {
      if (m.getZoom() < 9) return;
      const b = m.getBounds();
      const w = b.getWest(), so = b.getSouth(), e = b.getEast(), n = b.getNorth();
      const ids: string[] = [];
      for (const x of outlinelessRef.current) {
        const [pw, ps, pe, pn] = x.bbox;
        if (pe < w || pw > e || pn < so || ps > n) continue;
        ids.push(x.id);
        if (ids.length > 250) return;
      }
      addOutlines(ids);
    };
    m.on('moveend', onMove);
    onMove();
    return () => { m.off('moveend', onMove); };
  }, [fireMapInst, region, europeSeason, addOutlines]);

  /**
   * BF4 — die Aufteilung des Saison-Korbs in „letzte 7 Tage" und „ältere".
   *
   * Die beiden Körbe **teilen** die Saison, sie überlappen sich nicht: ist
   * `week` eingeblendet, verschwinden die frischen Flächen aus dem Saison-Korb.
   * Sonst läge jede frische Fläche zweimal übereinander — derselbe Fehler, den
   * BF3 eine Ebene höher beseitigt.
   *
   * Der Tagesschritt filtert **nur** den Wochenkorb; der Saison-Rest bleibt das
   * Komplement des GANZEN Fensters, sonst tauchten die übrigen sechs Tage dort
   * wieder auf.
   */
  const burntSplit = useMemo(() => {
    const fc = seasonAll?.features ?? null;
    if (!seasonAll || !burntBuckets.has('week')) {
      return { weekFc: null, seasonFc: fc, weekCount: 0, weekUpdate: null as number | null };
    }
    const now = Date.now();
    const windowIds = historyIds(seasonAll.polygons, now, null);
    const shownIds = burntDay == null ? windowIds : historyIds(seasonAll.polygons, now, burntDay);
    return {
      weekFc: filterFeaturesById(fc, shownIds, true),
      seasonFc: filterFeaturesById(fc, windowIds, false),
      weekCount: shownIds.size,
      weekUpdate: latestUpdateMs(seasonAll.polygons, shownIds),
    };
  }, [seasonAll, burntBuckets, burntDay]);

  /** Polygon-Modell beider Körbe, per `id` — fürs Flächen-Popup der Karte. */
  const burntLookup = useMemo(() => {
    const m = new Map<string, BurntPolygon>();
    for (const r of [burntArchive, seasonAll]) if (r) for (const p of r.polygons) m.set(p.id, p);
    return m;
  }, [seasonAll, burntArchive]);

  /**
   * BF3 — **Ersetzung statt Addition.** Wo eine kartierte Fläche denselben Brand
   * zeigt, verschwindet das Detektionsraster; zwei Umrisse liest man als zwei
   * Feuer.
   *
   * Übergeben werden nur die Flächen, die **wirklich gezeichnet werden** — ist
   * der Brandflächen-Layer aus oder sein Korb abgewählt, ersetzt nichts etwas,
   * und das Raster bleibt die einzige Form. Nichts verschwindet ohne Ersatz.
   *
   * Der Filter wirkt an EINER Stelle und deckt damit alles ab: Karte, Klick auf
   * die Fläche und die Rasterzeile im Detektions-Steckbrief lesen alle aus
   * derselben Liste.
   */
  const drawnBurntPolys = useMemo<BurntPolygon[]>(() => {
    if (!active.has('fireBurnt')) return [];
    const out: BurntPolygon[] = [];
    if (seasonAll && (burntBuckets.has('season') || burntBuckets.has('week'))) out.push(...seasonAll.polygons);
    if (burntArchive && burntBuckets.has('archive')) out.push(...burntArchive.polygons);
    return out;
  }, [active, burntBuckets, seasonAll, burntArchive]);

  const reconciled = useMemo(
    () => reconcileZones(fireZones, drawnBurntPolys),
    [fireZones, drawnBurntPolys],
  );

  // --- BP2: die Brand-Registry -----------------------------------------------
  /**
   * Kartierte Flächen, gegen die die Registry abgleicht: die Wochenflächen der
   * Bestätigung (immer da, sobald Detektionen laufen, V-225) plus der
   * Saison-Korb, falls geladen — UNABHÄNGIG davon, ob der Kartierungs-Layer
   * gerade an ist. Das Panel soll „kartiert" sagen können, auch wenn die
   * Landbedeckungsflächen ausgeblendet sind.
   */
  const registryPolys = useMemo<BurntPolygon[]>(() => {
    const m = new Map<string, BurntPolygon>();
    for (const p of burntWeek) m.set(p.id, p);
    if (registrySeason) for (const p of registrySeason.polygons) m.set(p.id, p);
    return [...m.values()];
  }, [burntWeek, registrySeason]);
  const registryReconciled = useMemo(
    () => reconcileZones(fireZones, registryPolys),
    [fireZones, registryPolys],
  );
  // BP3: Ortsverzeichnis laden, sobald die Liste irgendwo sichtbar wird (Overlay
  // oder Sheet-Segment). Fehlschlag ⇒ Orte bleiben „—" mit Grund; kein Fehlerlayer.
  const wantPlaces = readoutTab === 'fires' || mobileTab === 'fires';
  // Europa: das Verzeichnis wird um die übrigen Länder der Europa-Box ergänzt.
  const placesRegionRef = useRef<FireRegion | null>(null);
  useEffect(() => {
    if (!wantPlaces || (places && placesRegionRef.current === region)) return;
    const ac = new AbortController();
    void loadPlacesFor(region).then((idx) => {
      if (ac.signal.aborted) return;
      placesRegionRef.current = region;
      setPlaces(idx);
    }).catch(() => { /* still: „—" */ });
    return () => ac.abort();
  }, [wantPlaces, places, region]);
  /**
   * Das Kalibriermodell (2,5 KB) hing bis VB3 allein am Panel-Reiter. Seit der
   * Karten-Steckbrief dieselbe Schätzung trägt, muss es auch dann geladen sein,
   * wenn nur die Karte offen ist — sonst zeigte ein Klick ins Raster weniger als
   * die Liste daneben. Das Ortsverzeichnis (324 KB) bleibt bewusst am Reiter.
   */
  const wantAreaModel = wantPlaces || active.has('fireHotspots');
  useEffect(() => {
    if (!wantAreaModel || areaModel || !areaEstEnabled()) return;
    let alive = true;
    void loadAreaModel().then((m) => { if (alive && m) setAreaModel(m); });
    return () => { alive = false; };
  }, [wantAreaModel, areaModel]);
  const prevRecordsRef = useRef<FireRecord[]>([]);
  // AF2: Index über die angezeigten Zeilen — einmal je Zeilensatz, für „kein Signal"-Einträge.
  const observationIndex = useMemo(() => (hotspotRows.length > 0 ? buildObservationIndex(hotspotRows) : null), [hotspotRows]);
  const records = useMemo<FireRecord[]>(() => {
    const now = Date.now();
    const win = fpEffisScope === 'season' && registrySeason
      ? { fromMs: 0, toMs: now + 86_400_000 }
      : historyWindow(now);
    const built = buildFireRegistry({
      clusters: clusterList, zones: fireZones, reconciled: registryReconciled, polys: registryPolys,
      effisWindow: win, emsActs, nowMs: now,
      landcoverAt: clcMask ? (lat, lon) => toAssessmentLandcover(landcoverAt(clcMask, lat, lon)) : undefined,
      // TA3: Standort-Einordnung — nur mit geladener Liste (Kill-Switch `?ta=0`).
      siteAt: thermalSites ? (lat, lon) => siteAt(thermalSites, lat, lon) : undefined,
      placeAt: places ? (lat, lon) => {
        const h = nearestPlace(places, lat, lon);
        return h ? { name: h.name, district: h.district, distanceKm: h.distanceKm, country: h.country } : null;
      } : undefined,
      observationAt: observationIndex ? (lat, lon, lastMs) => observationFor(observationIndex, lat, lon, lastMs) : undefined,
      // AF4: Flächenschätzung aus Merkmalsatz + Modell — nur mit geladenem Modell (Kill-Switch `?afEst=0`).
      estimateFor: areaModel ? (rec) => estimateArea(featuresOf(rec, now), areaModel) : undefined,
    });
    // Kennungen über den vorigen Lauf weiterreichen (Anker-Wanderung, Merge, Split).
    const carried = carryIds(built, prevRecordsRef.current);
    prevRecordsRef.current = carried;
    return carried;
  }, [clusterList, fireZones, registryReconciled, registryPolys, emsActs, fpEffisScope, registrySeason, clcMask, thermalSites, places, observationIndex, areaModel]);
  const recordsById = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  /** TA4: Einträge des Fensters auf einem bekannten Standort — Zähler des Reiters. */
  const liveSiteCount = useMemo(() => records.filter((r) => r.anomaly).length, [records]);
  /** TA5: die Rauten — nur gebaut, wenn der Layer an ist (sonst `null`, die Quelle bleibt leer). */
  const anomalyFc = useMemo(
    () => (active.has('fireAnomalies') ? anomaliesToGeoJSON(thermalSites, records) : null),
    [active, thermalSites, records],
  );

  /**
   * VB3: Schätzung je Zone (`zone.id` → Schätzung) für den Karten-Steckbrief.
   * Ein Eintrag kann mehrere Zonen tragen — alle erben seine Schätzung. Einträge
   * MIT Kartierung bleiben außen vor: dort misst EFFIS, und der Steckbrief zeigt
   * die Kartierung (`audit/brandflaeche-vorlaeufig.md` §5).
   */
  const zoneEstimates = useMemo(() => {
    const m = new Map<string, AreaEstimate>();
    for (const r of records) {
      const e = r.activity?.areaEst;
      if (!e || r.sources.effis) continue;
      for (const z of r.sources.zones) m.set(z.id, e);
    }
    return m;
  }, [records]);
  /** The live filter with the country choice of the page: ONE choice (`histCountries`) for 24 h, 7 d, month and season. */
  const liveFilter = useMemo<RecordFilter>(
    () => ({ ...fpFilter, countries: histCountries.length > 0 ? new Set(histCountries) : null }),
    [fpFilter, histCountries],
  );
  const panelRecords = useMemo(() => {
    const filtered = filterRecords(records, liveFilter);
    // „Detektionen" (Vorlage) sortiert lokal nach der Zahl im Fenster — Einträge
    // ohne Detektion hinten; die Registry-Sorten bleiben unverändert.
    if (fpSort === 'hotspots') {
      return [...filtered].sort((a, b) => (b.hotspots ?? -1) - (a.hotspots ?? -1) || a.id.localeCompare(b.id));
    }
    return sortRecords(filtered, fpSort);
  }, [records, liveFilter, fpSort]);
  /**
   * Country filter of the live list (24 h / 7 d) on the map — it cut the list only, the map kept drawing every country.
   * Same rule as `filterRecords`: a fire without a country stays. Hulls, zones and areas go by the id of the fire;
   * a single detection carries no fire id, so it goes when it lies in the box of a hidden fire and in no box of a shown one.
   */
  // The map draws the live fires in every window (in month/season on top of the history points), so the one country
  // choice cuts them everywhere — otherwise „Deutschland“ still showed the 24-h fires of every country.
  const countryWant = useMemo<ReadonlySet<string> | null>(
    () => (histCountries.length > 0 ? new Set(histCountries) : null),
    [histCountries],
  );
  /** The layer „Frühere Brandflächen“ (EFFIS season, week, archive) under the same country filter; an area without a country stays. */
  const burntCut = useMemo(() => {
    if (!countryWant) return null;
    const hidden = new Set<string>();
    for (const p of burntLookup.values()) {
      const c = countryFromEffis(p.country);
      if (c != null && !countryWant.has(c)) hidden.add(p.id);
    }
    if (hidden.size === 0) return null;
    return {
      season: filterFeaturesById(burntSplit.seasonFc, hidden, false),
      week: filterFeaturesById(burntSplit.weekFc, hidden, false),
      archive: filterFeaturesById(burntArchive?.features ?? null, hidden, false),
    };
  }, [countryWant, burntLookup, burntSplit, burntArchive]);
  const countryCut = useMemo(() => {
    const want = countryWant;
    if (!want) return null;
    const CELL = 0.25;
    const PAD = 0.003;
    const ids = new Set<string>();
    const clusterIds = new Set<string>();
    const zoneIds = new Set<string>();
    const hidden = new Map<string, FireRecord[]>();
    const shown = new Map<string, FireRecord[]>();
    const put = (m: Map<string, FireRecord[]>, r: FireRecord) => {
      for (let x = Math.floor((r.bbox[0] - PAD) / CELL); x <= Math.floor((r.bbox[2] + PAD) / CELL); x++) {
        for (let y = Math.floor((r.bbox[1] - PAD) / CELL); y <= Math.floor((r.bbox[3] + PAD) / CELL); y++) {
          const k = `${x},${y}`;
          const l = m.get(k);
          if (l) l.push(r); else m.set(k, [r]);
        }
      }
    };
    for (const r of records) {
      const hide = r.country != null && !want.has(r.country);
      if (hide) {
        ids.add(r.id);
        if (r.sources.cluster) clusterIds.add(r.sources.cluster.id);
        for (const z of r.sources.zones) zoneIds.add(z.id);
      }
      if (r.sources.cluster) put(hide ? hidden : shown, r);
    }
    if (ids.size === 0) return null;
    const inAny = (m: Map<string, FireRecord[]>, lat: number, lon: number) =>
      m.get(`${Math.floor(lon / CELL)},${Math.floor(lat / CELL)}`)?.some((r) => lon >= r.bbox[0] - PAD && lon <= r.bbox[2] + PAD && lat >= r.bbox[1] - PAD && lat <= r.bbox[3] + PAD) ?? false;
    return { ids, clusterIds, zoneIds, hides: (lat: number, lon: number) => inAny(hidden, lat, lon) && !inAny(shown, lat, lon) };
  }, [records, countryWant]);
  recordsRef.current = records;
  panelRecordsRef.current = panelRecords;
  // Nur im DEV-Build: Registry für die Verifikation über den Automations-Browser
  // (Muster window.__fireMap in FireMap.tsx).
  if (import.meta.env.DEV) (window as unknown as { __fireRecords?: readonly FireRecord[] }).__fireRecords = records;
  useEffect(() => { setShownFootprints(CLUSTER_PAGE); }, [records]);
  // Fällt die Auswahl aus dem Bestand (Fensterwechsel), fällt sie ganz — kein Geist.
  useEffect(() => {
    if (selectedFootprint && !recordsById.has(selectedFootprint)) { setSelectedFootprint(null); setFocusBbox(null); }
  }, [recordsById, selectedFootprint]);
  /**
   * Die Flächen für die Karte — EINE Form je Brand. `dup` markiert, was ein
   * anderer aktiver Layer bereits zeichnet (dann nur Statuskontur):
   * EFFIS-Flächen je Kennung aus `drawnBurntPolys`, Raster/Hüllen bei aktivem
   * Hotspot-Layer. Memoisiert (V-220).
   */
  const drawnEffisIds = useMemo(() => new Set(drawnBurntPolys.map((p) => p.id)), [drawnBurntPolys]);
  const footprintFc = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!active.has('fireFootprints') || records.length === 0) return null;
    return footprintsToGeoJSON(records, {
      effis: drawnEffisIds, raster: active.has('fireHotspots'), hull: active.has('fireHotspots'),
    });
  }, [active, records, drawnEffisIds]);
  /**
   * Vertretung statt Dopplung: Zonen, die die Registry mit einer EFFIS-Fläche
   * vertritt, verschwinden aus dem Raster der Karte, sobald der Brandflächen-
   * Layer an ist — sonst lägen Raster (Hotspot-Layer, Abgleich nur gegen die
   * GEZEICHNETEN Flächen) und Registry-Fläche (Abgleich gegen alle geladenen)
   * für denselben Brand übereinander. Ist der Registry-Layer aus, bleibt alles
   * wie bisher.
   */
  const mapZones = useMemo<readonly FireZone[]>(() => {
    if (!active.has('fireFootprints')) return reconciled.estimated;
    const represented = new Set<string>();
    for (const r of records) if (r.geometry.kind === 'effis') for (const z of r.sources.zones) represented.add(z.id);
    if (represented.size === 0) return reconciled.estimated;
    return reconciled.estimated.filter((z) => !represented.has(z.id));
  }, [active, reconciled, records]);

  /**
   * Live-Fenster: alles, was an einem bekannten Standort liegt, wird als „vermutlich Anlage, ortsfest"
   * grau gezeichnet — Punkt, Pixelrechteck, Raster und Hülle. Ausnahme: Weicht ein Eintrag vom
   * Anlagenmuster ab (`site-deviating`: wachsend, kartiert, zu stark), bleibt der Standort farbig.
   */
  const deviatingSiteKey = useMemo(
    () => [...new Set(records.flatMap((r) => (r.anomaly?.kind === 'site-deviating' ? [r.anomaly.siteId] : [])))].sort().join('|'),
    [records],
  );
  const greySiteAt = useMemo(() => {
    const deviating = new Set(deviatingSiteKey.split('|'));
    return (lat: number, lon: number): ThermalSite | null => {
      const site = siteAt(thermalSites, lat, lon);
      return site && !deviating.has(site.id) ? site : null;
    };
  }, [thermalSites, deviatingSiteKey]);
  const mapHotspots = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!hotspots || !thermalSites) return hotspots;
    return {
      ...hotspots,
      features: hotspots.features.map((f) => {
        if (f.geometry.type !== 'Point') return f;
        const site = greySiteAt(f.geometry.coordinates[1], f.geometry.coordinates[0]);
        return site ? { ...f, properties: { ...f.properties, stat: 1, anlage: siteLabel(site) } } : f;
      }),
    };
  }, [hotspots, thermalSites, greySiteAt]);
  const mapHotspotFootprints = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!hotspotFootprints || !thermalSites) return hotspotFootprints;
    return {
      ...hotspotFootprints,
      features: hotspotFootprints.features.map((f) => {
        if (f.geometry.type !== 'Polygon') return f;
        const [[w, s], , [e, n]] = f.geometry.coordinates[0];
        return greySiteAt((s + n) / 2, (w + e) / 2) ? { ...f, properties: { ...f.properties, stat: 1 } } : f;
      }),
    };
  }, [hotspotFootprints, thermalSites, greySiteAt]);
  const mapZonesShown = useMemo<readonly FireZone[]>(
    () => (thermalSites ? mapZones.map((z) => (greySiteAt(z.lat, z.lon) ? { ...z, anlage: true } : z)) : mapZones),
    [mapZones, thermalSites, greySiteAt],
  );
  const mapClusters = useMemo<readonly FireCluster[]>(
    () => (thermalSites ? clusterList.map((c) => (!c.mostlyStatic && greySiteAt(c.lat, c.lon) ? { ...c, mostlyStatic: true } : c)) : clusterList),
    [clusterList, thermalSites, greySiteAt],
  );
  // The same four inputs with the country filter of the live list applied (`countryCut`); without a filter the same objects.
  const cutHotspots = useMemo<GeoJSON.FeatureCollection | null>(
    () => (countryCut && mapHotspots
      ? { ...mapHotspots, features: mapHotspots.features.filter((f) => f.geometry.type !== 'Point' || !countryCut.hides(f.geometry.coordinates[1], f.geometry.coordinates[0])) }
      : mapHotspots),
    [mapHotspots, countryCut],
  );
  const cutHotspotFootprints = useMemo<GeoJSON.FeatureCollection | null>(
    () => (countryCut && mapHotspotFootprints
      ? {
        ...mapHotspotFootprints,
        features: mapHotspotFootprints.features.filter((f) => {
          if (f.geometry.type !== 'Polygon') return true;
          const [[w, s], , [e, n]] = f.geometry.coordinates[0];
          return !countryCut.hides((s + n) / 2, (w + e) / 2);
        }),
      }
      : mapHotspotFootprints),
    [mapHotspotFootprints, countryCut],
  );
  const cutZones = useMemo<readonly FireZone[]>(
    () => (countryCut ? mapZonesShown.filter((z) => !countryCut.zoneIds.has(z.id)) : mapZonesShown),
    [mapZonesShown, countryCut],
  );
  const cutClusters = useMemo<readonly FireCluster[]>(
    () => (countryCut ? mapClusters.filter((c) => !countryCut.clusterIds.has(c.id)) : mapClusters),
    [mapClusters, countryCut],
  );

  /** Auswahl aus der Panel-Liste: markieren, Cluster-Auswahl nullen, hinfahren. */
  const focusFootprint = useCallback((id: string) => {
    const r = recordsById.get(id);
    setSelectedFootprint(id);
    // BP5: seit die Listen EINE sind, markiert eine Brand-Auswahl auch die Hülle
    // seiner Detektionsgruppe — die Hervorhebung der früheren Cluster-Liste
    // bleibt damit erhalten, statt mit ihr zu verschwinden. Ohne Cluster (reine
    // Kartierung) wird ausdrücklich nichts markiert.
    setSelectedCluster(r?.sources.cluster?.id ?? null);
    setFocusBbox(r ? r.bbox : null);
    setFocusNonce((n) => n + 1);
  }, [recordsById]);
  /**
   * Auswahl von der KARTE: markieren, Dossier öffnen — Karte bewegt sich nicht.
   * Gibt zurück, ob der Klick das Dossier geöffnet hat (BD2a): dann unterdrückt
   * `FireMap` das Popup dieses Klicks, das sonst auf der versteckten Karte stünde.
   */
  const selectFootprintFromMap = useCallback((id: string | null): boolean => {
    setSelectedFootprint(id);
    openMapCard(id);
    if (!id) { setSelectedSite(null); return false; }
    const rec = recordsById.get(id);
    setSelectedCluster(rec?.sources.cluster?.id ?? null);
    // TA4: ein Eintrag, der zum Anlagenmuster passt, steht im Reiter „Thermalanomalien" —
    // der Klick führt dorthin; Abweichungen bleiben Brände. BD2b: das Dossier öffnet die Info-Kachel.
    if (rec?.anomaly?.kind === 'site') { setSelectedSite(rec.anomaly.siteId); setReadoutTab('anomalies'); return true; }
    setSelectedSite(null);
    setReadoutTab('fires');
    // BD2: ein Brand von der Karte öffnet seine Info-Kachel, die Kachel das Dossier.
    const rank = panelRecords.findIndex((r) => r.id === id);
    if (rank >= 0) setShownFootprints((n) => Math.max(n, Math.ceil((rank + 1) / CLUSTER_PAGE) * CLUSTER_PAGE));
    return true;
  }, [panelRecords, recordsById, openMapCard]);
  // Europa: das Dossier einer Saisonfläche ohne Umriss holt ihn nach (Minikarte, Satellitenbild).
  useEffect(() => {
    if (region !== 'europe' || !selectedFootprint) return;
    const eff = recordsById.get(selectedFootprint)?.sources.effis;
    if (eff && isOutlineless(eff)) addOutlines([eff.id]);
  }, [region, selectedFootprint, recordsById, addOutlines]);
  const clearFootprint = useCallback(() => { setSelectedFootprint(null); setSelectedSite(null); setFocusBbox(null); }, []);
  /** Regionssuche der Topbar: nur die Kamera — dieselbe Fokus-Logik wie die Listen (`focusBbox` + `focusNonce`), keine Auswahl. */
  const focusRegion = useCallback((hit: RegionHit) => { setFocusBbox(hit.bbox); setFocusNonce((n) => n + 1); }, []);
  /**
   * BD2b: Klick auf eine EFFIS-Fläche — gehört sie einem Brand der Registry
   * (Kartierung oder Geometrie-Referenz), öffnet sein Dossier; historische
   * Flächen ohne Eintrag behalten ihren Steckbrief (Popup).
   */
  const openDossierForEffis = useCallback((effisId: string): boolean => {
    const rec = recordsRef.current.find(
      (r) => String(r.sources.effis?.id ?? '') === effisId || (r.geometry.kind === 'effis' && r.geometry.ref === effisId),
    );
    return rec ? selectFootprintFromMap(rec.id) : false;
  }, [selectFootprintFromMap]);
  /**
   * BD2c: Klick auf einen DETEKTIONSPUNKT — der Fall, den Nutzer wirklich treffen:
   * die Hüllen sind am Übersichts-Zoom oft nur wenige Pixel groß, der sichtbare
   * Kreis ist der Punkt. Aufgelöst wird über die Bbox der Registry-Einträge
   * (kleinste zuerst — die spezifischere Aussage), dann öffnet das Dossier.
   */
  const openDossierForDetection = useCallback((lon: number, lat: number): boolean => {
    const pad = 0.02; // ≈ 2 km — der Punkt ist die Pixelmitte, die Bbox das Raster.
    const hits = recordsRef.current.filter((r) =>
      lon >= r.bbox[0] - pad && lon <= r.bbox[2] + pad && lat >= r.bbox[1] - pad && lat <= r.bbox[3] + pad);
    if (hits.length === 0) return false;
    const area = (r: FireRecord) => (r.bbox[2] - r.bbox[0]) * (r.bbox[3] - r.bbox[1]);
    const rec = hits.reduce((a, b) => (area(b) < area(a) ? b : a));
    return selectFootprintFromMap(rec.id);
  }, [selectFootprintFromMap]);
  /** BD2b: Klick in ein Detektionsraster — dieselbe Regel über die Zonen des Brands. */
  const openDossierForZone = useCallback((zoneId: string): boolean => {
    const rec = recordsRef.current.find((r) => r.sources.zones.some((z) => z.id === zoneId));
    return rec ? selectFootprintFromMap(rec.id) : false;
  }, [selectFootprintFromMap]);
  /** BD2: Auswahl aus der Registry — markieren, hinfahren (unsichtbar) UND das Dossier öffnen. */
  const openDossier = useCallback((id: string) => { focusFootprint(id); setReadoutTab('fires'); setStage('dossier'); }, [focusFootprint]);
  /** TA5: Klick auf eine Standort-Raute — Reiter öffnen, Karte bleibt stehen. */
  const selectSiteFromMap = useCallback((siteId: string, recordId: string | null) => {
    setSelectedSite(siteId);
    if (recordId) { selectFootprintFromMap(recordId); setReadoutTab('anomalies'); return; }
    setSelectedFootprint(null); setSelectedCluster(null);
    setReadoutTab('anomalies');
    setStage('dossier');   // BD3: ohne Eintrag im Fenster ist das Standort-Dossier der einzige Detailort
  }, [selectFootprintFromMap]);
  /** TA4: Auswahl aus der Standortliste — mit Eintrag im Fenster wie ein Brand, sonst nur der Standort. */
  const focusSite = useCallback((siteId: string, recordId: string | null) => {
    setSelectedSite(siteId);
    if (recordId) { focusFootprint(recordId); return; }
    setSelectedFootprint(null); setSelectedCluster(null);
    setStage('dossier');   // BD3: dito aus der Standortliste
    const s = thermalSites?.sites.find((x) => x.id === siteId);
    if (s) { setFocusBbox(s.bbox); setFocusNonce((n) => n + 1); }
  }, [focusFootprint, thermalSites]);

  // --- Brand-Link: den Brand finden, markieren, Dossier öffnen --------------------
  // Reihenfolge und Regeln stehen in `fireLink.ts`: erst das Live-Fenster (7 Tage), dann die Saison-Historie,
  // sonst „nicht mehr in den Daten". Es wird nie ein Nachbar geraten.
  const isMobileLink = useMediaQuery('(max-width: 767px), (max-width: 1439px) and (pointer: coarse)');
  const giveUpOnLink = useCallback((target: FireLinkTarget) => {
    setLinkStatus('gone');
    setLinkNotice(target.kind === 'effis' ? 'gone-effis' : 'gone');
    setSelectedFootprint(null); setSelectedHistory(null);
    if (target.kind === 'detection') {
      // Die Karte fährt an die Stelle der ersten Detektion — echte Koordinaten aus dem Link, kein Ersatzbrand.
      const d = 0.15;
      setFocusBbox([target.lon - d, target.lat - d, target.lon + d, target.lat + d]);
      setFocusNonce((n) => n + 1);
    }
  }, []);
  // Seit dem Warten auf die Saison-Kartierung (nur EFFIS-Ziele) darf es nicht ewig dauern.
  const [effisWaited, setEffisWaited] = useState(false);
  useEffect(() => {
    if (initialFire?.kind !== 'effis' || linkStatus !== 'live') return;
    const t = window.setTimeout(() => setEffisWaited(true), 8000);
    return () => window.clearTimeout(t);
  }, [initialFire, linkStatus]);
  // Phase 1: Live. Gewartet wird, bis die Cluster des Fensters berechnet sind; bei EFFIS-Kartierungen zusätzlich auf den Saison-Korb.
  const liveSettled = clustersDone && (initialFire?.kind !== 'effis' || seasonAll != null || burntSeason != null || effisWaited);
  useEffect(() => {
    if (!initialFire || linkStatus !== 'live') return;
    if (load.fireHotspots?.kind === 'error') { setLinkStatus('history'); setHistory(historyEnabled() ? 'season' : null); return; }
    if (!liveSettled) return;
    const rec = findLiveRecord(records, initialFire);
    if (rec) {
      setLinkStatus('done');
      openDossier(rec.id);
      if (isMobileLink) setMobileTab('fires');
      return;
    }
    if (!historyEnabled()) { giveUpOnLink(initialFire); return; }
    setLinkStatus('history');
    setHistory('season');
  }, [initialFire, linkStatus, load.fireHotspots?.kind, liveSettled, records, openDossier, isMobileLink, giveUpOnLink]);
  // Phase 2: Saison-Historie (ein Ereignis des Archivs, auch wenn der Anker des Live-Fensters inzwischen gewandert ist).
  useEffect(() => {
    if (!initialFire || linkStatus !== 'history' || history !== 'season') return;
    if (historyLoad.kind === 'error') { giveUpOnLink(initialFire); return; }
    if (historyLoad.kind !== 'ok') return;
    const id = findHistoryEntry(historyLoad.entries, initialFire);
    if (id) {
      setLinkStatus('done');
      selectHistory(id);
      if (isMobileLink) setMobileTab('fires');
    } else giveUpOnLink(initialFire);
  }, [initialFire, linkStatus, history, historyLoad, selectHistory, isMobileLink, giveUpOnLink]);
  // Der Wrapper schreibt `/waldbrand/brand/<kennung>`, solange ein Brand markiert ist — die Adresszeile IST der Teilen-Link.
  const markedFireSlug = useMemo(() => {
    if (history && selectedHistory) return fireLinkSlug(selectedHistory);
    if (selectedFootprint) {
      const rec = recordsById.get(selectedFootprint);
      // Dauerquellen (Industrie o. ä.) sind keine Brände und bekommen keinen Brand-Link.
      if (rec?.anomaly?.kind === 'site') return null;
      return fireLinkSlug(selectedFootprint);
    }
    return null;
  }, [history, selectedHistory, selectedFootprint, recordsById]);
  /** Zuletzt gemeldete Kennung — der Link selbst zählt als gemeldet, ohne Brand-Link ist es `null`. */
  const lastFireSlugRef = useRef<string | null>(initialFire?.slug ?? null);
  const onFireChangeRef = useRef(onFireChange);
  onFireChangeRef.current = onFireChange;
  useEffect(() => {
    // Während der Auflösung bleibt die URL des Links unangetastet.
    if (linkStatus === 'live' || linkStatus === 'history') return;
    if (linkStatus === 'gone') {
      if (!markedFireSlug) return;       // der verschwundene Brand behält seine Adresse, bis etwas anderes markiert wird
      setLinkStatus('done');
      return;
    }
    if (markedFireSlug === lastFireSlugRef.current) return;
    lastFireSlugRef.current = markedFireSlug;
    onFireChangeRef.current?.(markedFireSlug);
  }, [markedFireSlug, linkStatus]);


  // Breakpoint 767 px — die Projekt-Konvention, kein Ad-hoc-Wert (CLAUDE.md).
  const isMobile = useMediaQuery('(max-width: 767px), (max-width: 1439px) and (pointer: coarse)');
  /**
   * Die Karte zeigt nur, wofür der Schalter Brände | Thermalanomalien steht (mobil das Segment, auf
   * Desktop und Tablet der Reiter rechts; Jans Auftrag 2026-10-23): bei „Brände" ohne die Anlagen-Rauten,
   * bei „Thermalanomalien" ohne Detektionen, Brandflächen, Hüllen und Historie-Punkte.
   */
  const onlyKind: 'fires' | 'anomalies' = readoutTab;
  const mapActive = useMemo(() => {
    if (!onlyKind) return active;
    const hide: readonly FireLayerId[] = onlyKind === 'fires' ? FIRE_ANOMALY_LAYERS : ['fireHotspots', 'fireFootprints', 'fireBurnt'];
    const next = new Set(active);
    for (const l of hide) next.delete(l);
    return next;
  }, [active, onlyKind]);
  /** Bei „Brände" ohne Anlagen-Ereignisse: Historie-Punkte (Saison/Monat) und Flächen der Standort-Einträge. */
  const mapHistoryFc = useMemo(
    () => (onlyKind === 'fires' ? withoutFeatures(historyFc, (p) => p?.site === 1) : onlyKind === 'anomalies' ? null : historyFc),
    [historyFc, onlyKind],
  );
  const mapFootprintFc = useMemo(() => {
    const fc = onlyKind === 'fires' ? withoutFeatures(footprintFc, (p) => p?.anomaly === 'site') : onlyKind === 'anomalies' ? null : footprintFc;
    return countryCut ? withoutFeatures(fc, (p) => countryCut.ids.has(String(p?.id))) : fc;
  }, [footprintFc, onlyKind, countryCut]);
  // Startwert `half` (Vorlage B4): Karte oben, Zeit-Deck und Legende im Sheet sichtbar.
  const [sheetSnap, setSheetSnap] = useState<BottomSheetSnap>('half');
  // Eine Kartenauswahl macht die Brandliste sichtbar — sonst wäre der Klick
  // folgenlos: Desktop der Reiter „Brände", mobil der gleichnamige Bereich.
  useEffect(() => {
    if (!selectedFootprint) return;
    // TA4: Einträge mit Anlagenmuster gehören zum Reiter „Thermalanomalien".
    setReadoutTab(recordsRef.current.find((r) => r.id === selectedFootprint)?.anomaly?.kind === 'site' ? 'anomalies' : 'fires');
    // A map click shows the info card on the map; the list opens with the dossier.
    if (isMobile && mapCardRef.current !== selectedFootprint) setMobileTab('fires');
  }, [selectedFootprint, isMobile]);

  // --- Playback (WB3) --------------------------------------------------------
  // rAF wie `NowcastRadarMap.tsx:269-279`, aber mit ganzzahliger Tagesausgabe:
  // ein Tageswechsel kostet ~20 Kacheln beim Fremdserver, Zwischentage gibt es
  // beim EU-Index gar nicht (`firePlayback.ts`, dort headless verifiziert).
  const [tier, setTier] = useState<PerfTier>('high');
  const [play, setPlay] = useState(() => defaultPlayback());
  const posRef = useRef(pos);
  // WF3: in der geltenden Einheit abspielen — Tage/s oder Stunden/s (Frames im Speicher).
  const unitsPerSecond = hourly ? hoursPerSecondForTier(tier) : play.daysPerSecond;
  const setPos = useCallback((v: number) => {
    setTime((cur) => {
      if (hourly) return cur.hour === v ? cur : { ...cur, hour: v };
      return cur.day === v ? cur : { ...cur, day: v };
    });
  }, [hourly]);

  // Geräteklasse steuert die Geschwindigkeit — dieselbe Klassifikation wie beim
  // FrameGovernor der Windpartikel, nur an einem anderen Stellrad (D-09).
  useEffect(() => {
    setPlay((p) => ({ ...p, daysPerSecond: daysPerSecondForTier(tier) }));
  }, [tier]);

  useEffect(() => {
    if (!play.playing || sliderMax <= 0) return;
    let raf = 0;
    let prev = performance.now();
    posRef.current = pos;
    const tick = (t: number) => {
      const dt = (t - prev) / 1000; prev = t;
      const r = stepPlayback(posRef.current, dt, unitsPerSecond, sliderMax);
      posRef.current = r.pos;
      setPos(r.day);
      if (r.ended) { setPlay((p) => ({ ...p, playing: false })); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `pos` bewusst NICHT in den Abhängigkeiten: sonst startet die Schleife
    // bei jedem Schrittwechsel neu, den sie selbst ausgelöst hat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play.playing, unitsPerSecond, sliderMax, setPos]);

  // Am Horizont oder ohne Regler kann nicht abgespielt werden.
  useEffect(() => {
    if (sliderMax <= 0 && play.playing) setPlay((p) => ({ ...p, playing: false }));
  }, [sliderMax, play.playing]);

  /**
   * Entprellter Tag für die WMS-Quelle.
   *
   * Beschriftung und Stationsfarben folgen dem Regler **sofort** (kostet nichts),
   * die Kachel-Quelle erst nach ~140 ms Ruhe. Ohne das wären sieben
   * Quellenwechsel — also ~140 Requests — beim Ziehen über eine Woche.
   * Während des Abspielens greift die Entprellung nicht: dort ist jeder Tag ein
   * gewollter Halt, kein Zwischenstand.
   */
  const [committedDay, setCommittedDay] = useState(dayForLayers);
  useEffect(() => {
    if (play.playing) { setCommittedDay(dayForLayers); return; }
    const id = window.setTimeout(() => setCommittedDay(dayForLayers), 140);
    return () => window.clearTimeout(id);
  }, [dayForLayers, play.playing]);

  const committedIso = useMemo(() => dayToIsoDate(committedDay, Date.now()), [committedDay]);
  const prefetchIso = useMemo(() => {
    const next = prefetchTarget(committedDay, maxDay);
    return next == null ? null : dayToIsoDate(next, Date.now());
  }, [committedDay, maxDay]);

  // Mobil scrollt die Rail waagerecht; Waldbrand ist der vorletzte Eintrag und
  // läge sonst außerhalb des sichtbaren Bereichs — der Nutzer sähe nicht, wo er
  // steht. Nur hier gelöst, nicht in `FeatureRail`: die Rail rendern sechs
  // weitere Decks, und deren Verhalten wird von dieser Phase nicht angefasst.
  useEffect(() => {
    const btn = document.querySelector<HTMLElement>('.br-rail .is-active');
    btn?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, []);

  /**
   * BC1 — die markierte Zeile in den sichtbaren Bereich holen.
   *
   * Ohne das wäre ein Klick auf eine Hülle weit unten in der Liste folgenlos
   * sichtbar: das Readout scrollt nicht von selbst, und der Nutzer sähe eine
   * unveränderte Liste. `block: 'nearest'` scrollt nur, wenn es nötig ist —
   * eine bereits sichtbare Zeile springt nicht.
   */
  useEffect(() => {
    if (!selectedFootprint || readoutTab !== 'fires') return;
    const el = document.querySelector<HTMLElement>(`.fire-fprow[data-fire="${CSS.escape(selectedFootprint)}"]`);
    el?.scrollIntoView({ block: 'nearest' });
    // BD2: auch die Registry links im Dossier (sie montiert mit dem Bühnenwechsel).
  }, [selectedFootprint, readoutTab, stage]);

  /**
   * SH3: Zustand ⇒ Wrapper (der schreibt Pfad UND Query). Kein zweiter Schreiber
   * und kein Fragment mehr — das war die Voraussetzung dafür, dass ein geteilter
   * Waldbrand-Link überhaupt ein Vorschaubild bekommen kann.
   */
  const onUrlStateRef = useRef(onUrlState);
  onUrlStateRef.current = onUrlState;
  useEffect(() => {
    onUrlStateRef.current?.({
      layers: activeList,
      // Die Zeit steht ABSOLUT in der URL: auf der Tagesachse als Datum, auf der
      // Stundenachse mit Uhrzeit. Relativ („+2 Tage") zeigte dem Empfänger einen
      // anderen Tag als dem Absender.
      validAtMs: hourly ? validAtFromFireHour(time.hour, nowRef.current) : validAtFromDay(time.day, nowRef.current),
      hourly,
      windowH: time.windowH,
      dangerView, burntBuckets: [...burntBuckets], burntDay, soilMode,
      readoutTab,
      historyWindow: history,
      dossier: stage === 'dossier',
    });
  }, [activeList, time.day, time.windowH, dangerView, burntBuckets, soilMode, burntDay, readoutTab, hourly, time.hour, history, stage]);

  // Router (RT1): Zustand ⇒ Sub-Route (läuft NACH dem Hash-Schreiber, damit der
  // Wrapper den frischen Hash mitnimmt). Erster Lauf = replace (URL nachziehen).
  const viewReportedRef = useRef(false);
  const onViewChangeRef = useRef(onViewChange);
  onViewChangeRef.current = onViewChange;
  useEffect(() => {
    onViewChangeRef.current?.(fireViewFromState(active, readoutTab, history), !viewReportedRef.current);
    viewReportedRef.current = true;
  }, [active, readoutTab, history]);
  // Zurück/Vorwärts: Preset der Sub-Route aus der URL übernehmen.
  useEffect(() => {
    if (!routeView) return;
    const r = applyFireView(routeView, active);
    setActive(withFireAlwaysOn(r.layers));
    setReadoutTab(r.readoutTab);
    setHistory(historyEnabled() ? r.history : null);
    if (r.readoutTab === 'fires' || r.readoutTab === 'anomalies') setMobileTab('fires');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeView]);

  const toggle = useCallback((id: FireLayerId) => {
    // Immer aktive Layer haben keinen Schalter — ein Aufruf hier wäre ein Fehler
    // im Aufrufer, kein Zustandswechsel.
    if (FIRE_ALWAYS_ON.includes(id)) return;
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  // ---- Deck-Bausteine (Brandradar Command-Deck, Vorlage references/brandradar.dc.html) ----
  //
  // Drei Viewports, EIN Bau: Desktop ≥ 1440 (B1/B2), Tablet 768–1439 (B3) und
  // Mobil < 768 (B4–B6). Die Datenpfade oben kennen die Größe nicht; hier wird
  // nur angeordnet. `isTablet` steuert die wenigen Textvarianten der Vorlage
  // (kürzere Labels, „Std." statt „Stunden"), alles Übrige ist CSS.
  const isTablet = useMediaQuery('(max-width: 1439px)');
  // Desktop mit Maus: der Steckbrief erscheint beim Überfahren der Layer-Zeile (statt über den „i"-Knopf).
  // `any-hover`: Hybridgeräte (Touch-Laptop) melden für den Primärzeiger oft `hover: none`, haben aber eine Maus.
  const hoverInfo = useMediaQuery('(min-width: 768px) and (any-hover: hover) and (pointer: fine), (min-width: 768px) and (any-hover: hover) and (pointer: none), (min-width: 1440px) and (any-hover: hover)');
  const [hoverCard, setHoverCard] = useState<{ id: FireLayerId; top: number; left: number; maxH: number } | null>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const showHoverCard = (id: FireLayerId, el: HTMLElement) => {
    window.clearTimeout(hoverTimer.current);
    const r = el.getBoundingClientRect();
    const dock = el.closest('.br-dock')?.getBoundingClientRect();
    const top = Math.max(12, Math.min(r.top, window.innerHeight - 260));
    setHoverCard((cur) => (cur && cur.id === id ? cur : { id, top, left: (dock?.right ?? r.right) + 8, maxH: window.innerHeight - top - 12 }));
  };
  const hideHoverCard = () => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHoverCard(null), 220);
  };

  /**
   * Kurz-Stempel für die Sub-Zeile einer Dock-Zeile: „lädt…" / „⚠ Fehler" /
   * Datenalter. Der AUSFÜHRLICHE Fehlertext mit amtlichem Link bleibt zusätzlich
   * unter der Zeile stehen (D-04/WB-T2-6 — der Stempel ersetzt ihn nicht).
   */
  const rowStamp = (id: FireLayerId): string => {
    const st = load[id];
    if (!active.has(id) || !st || st.kind === 'idle') return '';
    if (st.kind === 'loading') return 'lädt…';
    if (st.kind === 'error') return '⚠ Fehler';
    return dataAgeText(st.ref, nowMs, nowMs);
  };

  /** Der Steckbrief eines Layers — im Notbetrieb der Hotspots die degradierte Fassung. */
  const infoFor = (id: FireLayerId) =>
    (id === 'fireHotspots' && hotspotProvider === 'gwis' ? HOTSPOTS_DEGRADED_INFO
      : id === 'fireDanger' ? dangerInfoFor(dangerView)
      : id === 'fireSoilDryness' ? soilDrynessInfoFor(soilMode)
      : FIRE_LAYER_INFO[id]);
  /** Die Vorlagen-Felder des Steckbriefs (EINHEIT/BEZUG/GRENZE/RÜCKFALL) je Layer. */
  const metaFor = (id: FireLayerId) => (id === 'fireDanger' ? dangerCardMeta(dangerView) : BR_LAYER[id]);
  /** STAND: Datenalter aus dem Ladezustand — der EU-Index nennt seinen Tag und Bezug. */
  const standFor = (id: FireLayerId): string | undefined => {
    if (id === 'fireDanger') return `Tageswert · ${dayLabel(dayForLayers, nowMs)} · Bezug 12 UTC`;
    const st = load[id];
    if (!st || st.kind === 'idle') return undefined;
    if (st.kind === 'loading') return 'lädt …';
    if (st.kind === 'error') return 'Ausfall — keine Daten';
    return dataAgeText(st.ref, nowMs, nowMs);
  };

  /** Topbar: der FIRMS-Status — live, lädt, Notbetrieb oder Ausfall. Nie „live" ohne Daten. */
  const detSt = load.fireHotspots;
  const detOn = active.has('fireHotspots') || active.has('fireFootprints');
  const firms = !detOn ? { label: 'FIRMS · aus', tone: 'off' }
    : detSt?.kind === 'loading' ? { label: 'FIRMS · lädt', tone: 'off' }
    : detSt?.kind === 'error' ? { label: 'FIRMS · Ausfall', tone: 'err' }
    : hotspotProvider === 'gwis' ? { label: 'GWIS · Notbetrieb', tone: 'warn' }
    : detSt?.kind === 'ok' ? { label: 'FIRMS LIVE', tone: 'live' }
    : { label: 'FIRMS', tone: 'off' };

  /** Kennzahlen der Detektionen: im Fenster, ortsfest (grau), in kartierter Fläche. */
  const detCount = hotspots?.features.length ?? 0;
  const staticCount = useMemo(
    () => (mapHotspots ? mapHotspots.features.filter((f) => f.properties?.stat === 1).length : 0),
    [mapHotspots],
  );
  const latestAge = detSt?.kind === 'ok' && detSt.ref ? ageText(Math.max(0, nowMs - detSt.ref.atMs)) : null;

  // --- Dock ------------------------------------------------------------------

  // WT1: die zwei Tiefen der Bodentrockenheit — EIN Umschalter (genau eine Tiefe).
  const soilSeg = (
    <div className="br-seg" role="group" aria-label="Tiefe der Bodentrockenheit">
      {(['topsoil', 'rootzone'] as SoilDrynessMode[]).map((m) => (
        <button
          key={m} type="button"
          className={soilMode === m ? 'is-active' : ''}
          aria-pressed={soilMode === m}
          title={SOIL_MODE_FULL_LABEL[m]}
          onClick={() => setSoilMode(m)}
        >
          {SOIL_MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );

  // E2/BF4: die drei Zeitkörbe der Brandflächen — je für sich schaltbar. Sie
  // ÜBERLAPPEN SICH NICHT: „7 Tage" nimmt der Saison ihre frischen Flächen ab.
  const BURNT_SEG: readonly { id: BurntBucket; label: string; title: string }[] = [
    { id: 'week', label: '7 Tage', title: 'Die frischesten Kartierungen — gefiltert aus der Saison, kein zusätzlicher Abruf' },
    { id: 'season', label: 'Saison', title: 'Laufende Saison, live' },
    { id: 'archive', label: 'Archiv', title: 'Frühere Saisons — rund 5 MB, nur auf Wunsch' },
  ];
  const burntSeg = (
    <>
      <div className="br-seg" role="group" aria-label="Zeitkörbe der Brandflächen">
        {BURNT_SEG.map((b) => (
          <button
            key={b.id} type="button"
            className={burntBuckets.has(b.id) ? 'is-active' : ''}
            aria-pressed={burntBuckets.has(b.id)}
            title={b.title}
            onClick={() => setBurntBuckets((prev) => {
              const next = new Set(prev);
              if (next.has(b.id)) next.delete(b.id); else next.add(b.id);
              return next;
            })}
          >
            {b.label}
          </button>
        ))}
      </div>
      {/* BF4: die eigene Zeitachse der Historie — über das BRANDDATUM. */}
      {burntBuckets.has('week') && (
        <div className="br-burnt-history">
          <label className="br-burnt-history-row">
            <span className="br-burnt-history-label">{historyDayLabel(Date.now(), burntDay)}</span>
            <input
              type="range" min={-HISTORY_DAYS} max={0} step={1}
              value={burntDay ?? -HISTORY_DAYS}
              aria-label="Branddatum innerhalb der letzten sieben Tage"
              onChange={(e) => {
                const v = Number(e.target.value);
                setBurntDay(v <= -HISTORY_DAYS ? null : v);
              }}
            />
          </label>
          <p className="br-layer-note">{historyNote(burntSplit.weekCount, Date.now(), burntDay, burntSplit.weekUpdate)}</p>
          <p className="br-layer-note is-muted">{HISTORY_LATENCY_NOTE}</p>
        </div>
      )}
    </>
  );

  /** Eine Dock-Zeile der Vorlage: Icon · Label/Sub · Switch; blockiert = Schloss, gestrichelt. */
  const layerRow = (id: FireLayerId, inSheet: boolean) => {
    const meta = BR_LAYER[id];
    const info = infoFor(id);
    const gebaut = isBuilt(id);
    const on = active.has(id);
    const stamp = rowStamp(id);
    const st = load[id];
    const stands = on && FIRE_LAYER_TIME[id] ? lagging.includes(id) : false;
    const label = !inSheet && isTablet && meta.shortLabel ? meta.shortLabel : meta.label;
    const sub = [meta.sub, stamp].filter(Boolean).join(' · ');
    // Tablet (B3): Zeilen ohne Sub-Zeile — nur blockierte nennen ihren Grund.
    // Quellen-/Auflösungszeilen („GWIS · ~8 km") stehen nicht mehr unter dem Label —
    // nur blockierte Layer nennen weiter ihren Grund.
    const showSub = !!sub && !gebaut;
    // BD3: der EU-Index bringt seine Ansicht-Chips mit ins Dock (vorher über der Karte).
    const tile = LAYER_TILE[id];
    const hasSeg = (id === 'fireSoilDryness' || id === 'fireBurnt' || id === 'fireDanger') && on;
    return (
      <div
        key={id} className={`lt${on ? ' is-on' : ''}${hasSeg ? ' is-open' : ''}`} data-br={meta.color}
        onMouseEnter={hoverInfo && !inSheet ? (e) => showHoverCard(id, e.currentTarget) : undefined}
        onMouseLeave={hoverInfo && !inSheet ? hideHoverCard : undefined}
      >
        <button
          type="button"
          className={`lt-btn${gebaut ? '' : ' is-blocked'}`}
          role="switch"
          aria-checked={on}
          aria-disabled={!gebaut}
          title={gebaut ? info.label : 'Quelle derzeit nicht abrufbar'}
          onClick={() => gebaut && toggle(id)}
        >
          <span className="lt-pic">
            {tile && <img src={tile.img} alt="" loading="lazy" decoding="async" />}
            <span className="lt-ic"><FireIcon layer={id} size={18} /></span>
            {/* The picture is an example; once the layer is on, its own state takes the place of the word. */}
            <span className={`lt-tag${st?.kind === 'error' && on ? ' is-error' : ''}`}>{on ? (st?.kind === 'error' ? 'keine Daten' : stamp || 'an') : 'Beispiel'}</span>
            {gebaut && <span className="lt-switch" aria-hidden="true"><i /></span>}
          </span>
          <span className="lt-tx">
            <span className="lt-label">{softLabel(label)}</span>
            <span className="lt-sub">{showSub ? sub : tile?.question}</span>
          </span>
        </button>
        {/* BD3 (Jans Auftrag 2026-09-03): der Steckbrief steht auf JEDER Breite unter seiner
            Layer-Zeile — im Dock wie im mobilen Sheet, aufgeklappt über den „i"-Knopf. Vorher
            lag er rechts im Readout-Reiter „Layer"; der ist entfallen. Immer nur einer offen. */}
        {!(hoverInfo && !inSheet) && (
          <button
            type="button" className="lt-info"
            aria-label={`Steckbrief ${meta.label}`}
            aria-expanded={openInfo === id}
            onClick={() => setOpenInfo((cur) => (cur === id ? null : id))}
          >
            i
          </button>
        )}
        {hoverInfo && !inSheet && hoverCard?.id === id && (
          <div
            className="br-hovercard" role="tooltip"
            style={{ top: hoverCard.top, left: hoverCard.left, maxHeight: hoverCard.maxH }}
          >
            <FireLayerCard
              layer={id} info={{ ...info, legend: undefined }} meta={metaFor(id)} stand={standFor(id)}
              preview={!on}
              tiles={id === 'fireHotspots' ? detTiles(false) : undefined}
              lead={id === 'fireHotspots' ? detLead : undefined}
            />
          </div>
        )}
        {openInfo === id && !(hoverInfo && !inSheet) && (
          <FireLayerCard
            layer={id} info={info} meta={metaFor(id)} stand={standFor(id)} compact
            preview={!on}
            tiles={id === 'fireHotspots' ? detTiles(false) : undefined}
            lead={id === 'fireHotspots' ? detLead : undefined}
          />
        )}
        {id === 'fireSoilDryness' && on && soilSeg}
        {id === 'fireBurnt' && on && burntSeg}
        {id === 'fireDanger' && on && viewChips}
        {/* Legende des aktiven Layers direkt unter seiner Zeile; ist der Steckbrief offen, trägt er sie selbst. */}
        {on && gebaut && info.legend && openInfo !== id && (
          <div className="br-layer-legend" role="group" aria-label={`Legende ${meta.label}`}>
            <span className="br-layer-legend-head">Legende</span>
            <div className="fire-info-legend">{info.legend}</div>
          </div>
        )}
        {/* BD3: die Ehrlichkeits-Notiz des Treibers steht bei ihrem Layer, nicht mehr über der Karte. */}
        {id === 'fireWeather' && on && mapNotes}
        {on && stands && (
          <p className="br-layer-lag">
            {hourly ? 'gilt für jetzt — folgt dem Stundenregler nicht' : 'gilt für heute — folgt dem Tagesregler nicht'}
          </p>
        )}
        {/* WF3: Tages-Layer auf der Stundenachse — ein Tageswert für den Kalendertag von jetzt + h. */}
        {on && hourly && time.hour > 0 && dailyOnly.includes(id) && (
          <p className="br-layer-lag">
            Tageswert · gilt für {dayLabel(dayForLayers, nowMs)} — keine Stundenauflösung
          </p>
        )}
        {on && st?.kind === 'ok' && st.note && <p className="br-layer-note">{st.note}</p>}
        {on && region === 'europe' && EUROPE_LIMIT_NOTE[id] && <p className="br-layer-note is-limit">{EUROPE_LIMIT_NOTE[id]}</p>}
        {/* E1/E2: die Bestätigung durch die EFFIS-Kartierung — nur, wenn es sie gibt. */}
        {on && id === 'fireHotspots' && st?.kind === 'ok' && mappedCount > 0 && (
          <p className="br-layer-note is-mapped">
            {mappedCount === 1 ? 'Eine Detektion liegt' : `${mappedCount} Detektionen liegen`} in einer von
            EFFIS kartierten Brandfläche der letzten 7 Tage (bestätigt) — Details im Klick-Steckbrief.
          </p>
        )}
        {/* GWBA1 A3: Ereignisbestätigung je Land — Deep-Links, kein Scraping. */}
        {on && id === 'fireHotspots' && st?.kind === 'ok' && (
          <p className="br-layer-note is-links">
            Einsatz-/Ereignisbestätigung selbst nachsehen:{' '}
            {(['DE', 'AT', 'CH'] as const).map((c, i) => (
              <span key={c}>
                {i > 0 ? ' · ' : ''}<b>{c}</b>{' '}
                {fireIncidentSourcesFor(c).map((src, j) => (
                  <span key={src.url}>
                    {j > 0 ? ' / ' : ''}
                    <a href={src.url} target="_blank" rel="noopener" title={src.caveat ?? src.operator}>{src.name}</a>
                  </span>
                ))}
                {c === 'AT' && ' (keine landesweite amtliche Quelle)'}
                {c === 'DE' && !hasOfficialFireConfirmation('DE') && ' (Auswertung folgt nach Freigabe)'}
              </span>
            ))}
          </p>
        )}
        {on && st?.kind === 'error' && <LayerStatus id={id} state={st} nowMs={nowMs} />}
      </div>
    );
  };

  /**
   * Die Layer-Gruppen — Dock (Desktop/Tablet) und Layer-Tab (mobil) teilen den Bau.
   *
   * BR2 (Jans Auftrag 2026-09-05): die immer aktiven Layer (`FIRE_ALWAYS_ON`) haben
   * hier keine Zeile mehr — ohne Schalter blieb nur Text übrig, und der bringt
   * nichts. Eine Gruppe, die dadurch leer wird, entfällt ganz, statt als leere
   * Überschrift stehen zu bleiben.
   */
  const switchableLayers = FIRE_DECK_GROUPS.flatMap((g) => g.layers.map((l) => l.id)).filter((id) => !FIRE_ALWAYS_ON.includes(id));
  const dockGroups = (inSheet: boolean) => TILE_GROUPS.map((g, gi) => {
    // A layer without a place in the tile groups still gets its tile — in the last group.
    const rows = switchableLayers.filter((id) => g.layers.includes(id) || (gi === TILE_GROUPS.length - 1 && !TILE_GROUPS.some((x) => x.layers.includes(id))))
      .sort((a, b) => g.layers.indexOf(a) - g.layers.indexOf(b));
    if (!rows.length) return null;
    return (
      <section key={g.title} className="lt-group" aria-label={g.title}>
        <h2 className="lt-group-head">{g.title}</h2>
        <div className="lt-grid">{rows.map((id) => layerRow(id, inSheet))}</div>
      </section>
    );
  });
  const layersOff = () => setActive((prev) => withFireAlwaysOn([...prev].filter((id) => FIRE_ALWAYS_ON.includes(id))));

  // --- Karte: Overlays -----------------------------------------------------------

  /** Welcher Layer die Quellen-Pille trägt: der Index zuerst, sonst die oberste Fläche. */
  const primary: FireLayerId | null = active.has('fireDanger') ? 'fireDanger'
    // Immer aktive Layer (Brandflächen je Brand, Detektionen, …) tragen keine Pille mehr
    // (Jans Auftrag 2026-10-14) — nur ein bewusst geschalteter Layer nennt hier seine Quelle.
    : (['fireWeather', 'fireSoilDryness', 'fireFuel', 'fireContext'] as FireLayerId[])
      .find((l) => active.has(l)) ?? null;
  const pillTitle = primary === 'fireDanger'
    ? (isTablet && !isMobile ? `${DANGER_VIEW_CODE[dangerView]} · GWIS ~8 km` : DANGER_VIEWS[dangerView].title)
    : primary ? BR_LAYER[primary].title : '';
  const pillSrc = primary === 'fireDanger' ? 'Copernicus EMS · GWIS (ECMWF) · ~8 km · Bezug 12 UTC'
    : primary ? BR_LAYER[primary].reference : '';
  const sourcePill = primary && (
    <div className="br-pill" data-br={BR_LAYER[primary].color} role="status">
      <span className="br-dot" aria-hidden="true" />
      <span className="br-pill-title">{pillTitle}</span>
      {isMobile
        ? <span className="br-pill-src">{primary === 'fireDanger' ? '~8 km' : ''}</span>
        : (!isTablet && <span className="br-pill-src">{pillSrc}</span>)}
    </div>
  );

  // E3: die fünf Sub-Ansichten des EU-Index — Chips auf der Karte (Vorlage).
  const viewChips = active.has('fireDanger') && (
    <div className="br-views br-chips" role="group" aria-label="Ansicht des EU-Index">
      {DANGER_VIEW_ORDER.map((v) => (
        <button
          key={v} type="button"
          className={dangerView === v ? 'is-active' : ''}
          aria-pressed={dangerView === v}
          title={DANGER_VIEWS[v].title}
          onClick={() => setDangerView(v)}
        >
          {(isTablet || isMobile) && v === 'ffmc' ? 'Zündung' : DANGER_VIEWS[v].label}
        </button>
      ))}
    </div>
  );

  /** Ehrlichkeits-Notizen der Treiber/Ausbreitung — Glass-Kästen unter den Chips. */
  const mapNotes = (
    <>
      {active.has('fireWeather') && weather && (
        <div className="br-mapnote" role="status">
          Feuerwetter-Treiber: eingefärbt ist die <strong>Trockenheit der Luft</strong>
          {' '}(je dunkler, desto trockener). Ein Treiber, kein Index — die kumulativen
          FWI-Codes sind nicht enthalten.
        </div>
      )}
    </>
  );

  /**
   * Kleine Kartenlegende (Desktop/Tablet, unten links): erklärt, was die Brandflächen bzw. die
   * Rauten der Thermalanomalien auf der Karte bedeuten. Farben und Formen stehen in `FireMap`
   * (`STATUS_COLOR`, `footprints-line`) und `anomalyLayer.ts`; die Wörter der Klassen kommen
   * aus `SITE_CLASS_LABEL`. Die Legende steht nur, solange der jeweilige Layer sichtbar ist.
   */
  // Jan 2026-11-07: the Brandflächen legend is gone; only the Thermalanomalien legend remains.
  const legendAnomalies = onlyKind === 'anomalies' && mapActive.has('fireAnomalies') && thermalSitesEnabled();
  const mapLegend = legendAnomalies ? (
    <div className="br-maplegend" role="group" aria-label="Legende Thermalanomalien">
      <span className="br-eyebrow">Legende · Thermalanomalien</span>
      <span className="br-ml-row"><i className="br-ml-dia is-a" />{SITE_CLASS_LABEL.A}</span>
      <span className="br-ml-row"><i className="br-ml-dia is-b" />{SITE_CLASS_LABEL.B}</span>
      <span className="br-ml-row"><i className="br-ml-dia is-c" />{SITE_CLASS_LABEL.C}</span>
      <span className="br-ml-row"><i className="br-ml-dia is-dev" />weicht vom Anlagenmuster ab</span>
      <span className="br-ml-note">Eigene Ableitung — kein Nachweis</span>
    </div>
  ) : null;

  /**
   * Brand-Legende der PUNKTE (Desktop: unten am Kartenrand rechts, mobil: über der Bottom-Bar).
   * Live: Farbe = Feuerstrahlungsleistung der Detektion, Größe wächst mit ihr, Rand = Alter, blass = geringe
   * Konfidenz, grau = ortsfest — Stufen aus `FRP_STOPS`/`ageStroke` (dieselben wie die Karte, `FireMap`).
   * Historie: Punkte = Ereignisse, Farbe/Größe nach ΣFRP (`CLUSTER_FRP_STOPS`, wie `historyToGeoJSON`).
   */
  const mwRange = (stops: readonly (readonly [number, string])[], i: number) =>
    i === stops.length - 1 ? `ab ${stops[i][0]}` : i === 0 ? `< ${stops[1][0]}` : `${stops[i][0]}–${stops[i + 1][0]}`;
  const legendPointsLive = onlyKind === 'fires' && !history && mapActive.has('fireHotspots');
  const legendPointsHistory = onlyKind === 'fires' && !!history;
  const pointLegend = (legendPointsLive || legendPointsHistory) ? (
    <div className="br-pointlegend" role="group" aria-label={legendPointsLive ? 'Legende Brandpunkte' : 'Legende Ereignispunkte'}>
      <div className="br-pl-head">
        <span className="br-pl-title">{legendPointsLive ? 'Brandpunkte' : 'Ereignisse'}</span>
        <span className="br-pl-sub">{legendPointsLive ? 'Satelliten-Detektion — kein bestätigter Brand' : 'Historie — keine amtliche Meldung'}</span>
      </div>
      <div className="br-pl-grid">
        <div className="br-pl-grp is-ramp">
          <span className="br-pl-lbl">{legendPointsLive ? 'Leistung · MW' : 'Σ Leistung · MW'}</span>
          <div className="br-pl-ramp">
            {(legendPointsLive ? FRP_STOPS : CLUSTER_FRP_STOPS).map(([mw, col], i, a) => (
              <span key={mw} className="br-pl-seg" style={{ ['--c' as string]: col }}><em>{mwRange(a, i)}</em></span>
            ))}
          </div>
        </div>
        <div className="br-pl-grp">
          <span className="br-pl-lbl">Größe</span>
          <span className="br-pl-sizes">
            <i className="br-pl-dot is-s" /><i className="br-pl-dot is-m" /><i className="br-pl-dot is-l" />
            <em>stärker</em>
          </span>
        </div>
        {legendPointsLive && (
          <div className="br-pl-grp">
            <span className="br-pl-lbl">Rand · Alter</span>
            <span className="br-pl-ages">
              {([[1, '≤ 3 h'], [12, '≤ 24 h'], [48, '≤ 72 h'], [100, 'älter']] as const).map(([h, t]) => (
                <span key={t} className="br-pl-age"><i className="br-pl-dot is-ring" style={{ borderColor: ageStroke(h) }} /><em>{t}</em></span>
              ))}
            </span>
          </div>
        )}
        <div className="br-pl-grp">
          <span className="br-pl-lbl">Hinweise</span>
          <span className="br-pl-chips">
            <span className="br-pl-chip"><i className="br-pl-dot" style={{ background: STATIC_GREY }} />ortsfest (vermutlich Anlage)</span>
            {legendPointsLive && <span className="br-pl-chip"><i className="br-pl-dot is-faint" />blass = geringe Konfidenz</span>}
          </span>
        </div>
      </div>
    </div>
  ) : null;

  const basemapSeg = (
    <div className="br-basemap" role="group" aria-label="Basiskarte">
      {(['streets', 'satellite'] as FireBasemap[]).map((b) => (
        <button
          key={b} type="button"
          className={basemap === b ? 'is-active' : ''}
          aria-pressed={basemap === b}
          onClick={() => setBasemap(b)}
        >
          {b === 'streets' ? 'Straßen' : b === 'terrain' ? 'Gelände' : 'Satellit'}
        </button>
      ))}
    </div>
  );
  const basemapLabel = basemap === 'streets' ? 'Straßen' : basemap === 'terrain' ? 'Gelände' : 'Satellit';
  /**
   * WF4 — die Punktkurve (Vorlage: Kästchen rechts auf der Karte): Koordinate,
   * Linie mit Stützpunkten, Stundenachse, der Pflichtsatz „Punkt (Fusion) ≠
   * Fläche (ICON-D2)". Leerzustände nennen IMMER ihren Grund.
   */

  // --- Rückblick-Fenster: einziger verbliebener Zeit-Zugriff der Karte -----------
  // 2026-09-05 (Jans Auftrag): der Zeit-Regler (Tage/Stunden-Umschalter, Play/Pause,
  // Schieberegler mit Ticks) ist ersatzlos entfernt. Layer, die zuvor mehrere Tage
  // oder Stunden zeigten (Waldbrand-Forecast-Stundenregler, Brandflächen-Woche
  // Tag für Tag), zeigen seither nur noch den aktuellen Stand — `pos` bleibt fest
  // bei 0. Einziger verbliebener Zeit-Zugriff ist dieses Rückblick-Fenster,
  // seitdem oben rechts über der Karte statt im Glass-Zeit-Deck.

  // Rückblick-Fenster (24 h / 7 d) der Detektionen.
  // BH3: dazu die Historie-Fenster Monat | Saison (statische Artefakte) — nur mit Kill-Switch an.
  const windowSeg = windows.length > 0 ? (
    <div className={`br-seg is-red br-td-window${history ? ' is-history' : ''}`} role="group" aria-label="Rückblick-Fenster">
      {windows.map((h) => (
        <button
          key={h} type="button"
          className={!history && time.windowH === h ? 'is-active' : ''}
          aria-pressed={!history && time.windowH === h}
          onClick={() => { setHistory(null); setTime((t) => ({ ...t, windowH: h })); }}
        >
          {windowLabel(h).replace('Stunden', 'h').replace('Tage', 'd')}
        </button>
      ))}
      {historyEnabled() && ([['month', 'Monat'], ['season', 'Saison']] as const).map(([k, l]) => (
        <button
          key={k} type="button"
          className={`is-history${history === k ? ' is-active' : ''}`}
          aria-pressed={history === k}
          title={k === 'month' ? 'Laufender Kalendermonat aus dem Archiv (Stand in der Liste)' : 'Laufende Saison 1.3.–31.10. aus dem Archiv (Stand in der Liste)'}
          onClick={() => { setHistory(k); setReadoutTab('fires'); }}
        >
          {l}
        </button>
      ))}
    </div>
  ) : null;

  /** Uhrzeit zu „jetzt + h" — lokal, damit sie zur Uhr des Nutzers passt. */
  const hourClock = (h: number) => new Date(nowMs + h * 3_600_000)
    .toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const standText = hourly ? `${hourLabel(time.hour)} · ${hourClock(time.hour)}` : dayLabel(time.day, nowMs);

  const firesMode = !isMobile;
  /**
   * Rückblick-Fenster der Karte (24 h / 7 d / Monat / Saison) — seit 2026-09-05 (Jans
   * Auftrag) der einzige Zeit-Zugriff der Karte. Desktop/Tablet: oben rechts über der
   * Karte (`.br-map-tr`) bzw. im Fuß des Brand-Dossiers; Mobil: im Sheet-Bereich „Zeit".
   */
  const windowBar = windowSeg ?? <span className="br-td-window-text">Rückblick {windowLabel(time.windowH)}</span>;

  /** Mobil (B4): Rückblick-Auswahl als Karte im Sheet, darunter Stand/„lädt …". */
  const timeCardMobile = (
    <div className="br-mcard br-mtime">
      <div className="br-mtime-foot">
        <span className="br-eyebrow">Rückblick</span>
        {windowSeg ?? <span className="br-muted">Detektionen aus — kein Rückblickfenster</span>}
        {(hourly || committedDay !== dayForLayers) && (
          <span className="br-legend-stand">
            {standText}
            {committedDay !== dayForLayers && <span className="br-td-pending"> · lädt …</span>}
          </span>
        )}
      </div>
    </div>
  );

  // --- Readout ----------------------------------------------------------------

  /** Kennzahl-Kacheln der Detektionen (Steckbrief + Mobile-Sheet). */
  const detTiles = (withFires: boolean) => (
    <div className="br-tiles">
      <div className="br-tile"><span className="br-tile-lbl">{withFires ? 'Detektionen' : 'Im Fenster'}</span><span className="br-tile-val">{detOn ? detCount : '—'}</span></div>
      <div className="br-tile"><span className="br-tile-lbl">Ortsfest</span><span className="br-tile-val is-grey">{detOn ? staticCount : '—'}</span></div>
      {withFires
        ? <div className="br-tile"><span className="br-tile-lbl">Brände</span><span className="br-tile-val is-red">{detOn ? records.length : '—'}</span></div>
        : <div className="br-tile"><span className="br-tile-lbl">Kartiert</span><span className="br-tile-val is-sage">{detOn ? mappedCount : '—'}</span></div>}
    </div>
  );
  const detLead = (
    <p className="br-card-lead">
      NASA FIRMS · VIIRS{time.windowH < 168 ? ' · Einordnung aus 7 Tagen Vorgeschichte' : ''}
      {latestAge ? ` · jüngste Aufnahme ${latestAge}` : ''}. Ortsfeste Quellen (Industrie, Fackeln)
      sind grau — die EFFIS-Kartierung hebt das Grau auf.
      {detSt?.kind === 'ok' && detSt.note ? ` ${detSt.note}.` : ''}
    </p>
  );


  /** GeoSphere-Kontext je Brand: das nächste AT-Ereignis (≤ 10 km) — Kontext, nie Bestätigung. */
  const atContextFor = useCallback((r: FireRecord): AtWarnContext | null => {
    if (atContexts.size === 0) return null;
    let best: { d: number; ctx: AtWarnContext } | null = null;
    for (const ev of fireEvents) {
      const ctx = atContexts.get(ev.id);
      if (!ctx) continue;
      const d = Math.hypot((ev.lat - r.lat) * 111, (ev.lon - r.lon) * 111 * Math.cos((r.lat * Math.PI) / 180));
      if (d <= 10 && (!best || d < best.d)) best = { d, ctx };
    }
    return best?.ctx ?? null;
  }, [atContexts, fireEvents]);

  /** TA4: der Reiter „Thermalanomalien" — dieselbe Registry, verbunden über `anomaly.siteId`. */
  const anomalyPanel = (inSheet: boolean) => (
    <FireAnomalyPanel
      inSheet={inSheet}
      compact={isTablet}
      sites={thermalSites}
      records={records}
      nowMs={nowMs}
      windowH={time.windowH}
      selectedSiteId={selectedSite}
      onSelectSite={focusSite}
      onClearSelect={clearFootprint}
      onHover={setHoverFootprint}
      hiddenFromFires={hiddenSiteCount(records, { ...fpFilter, sites: 'hide' })}
      sitesShownInFires={fpFilter.sites === 'show'}
      onToggleSitesInFires={() => setFpFilter((f) => ({ ...f, sites: f.sites === 'hide' ? 'show' : 'hide' }))}
      disabled={!thermalSitesEnabled()}
    />
  );
  /** BH3: der Brände-Reiter im Historie-Modus — Liste aus der statischen Datei, mit Stand. */
  const historyPanel = (inSheet: boolean) => (
    <FireHistoryPanel
      inSheet={inSheet}
      compact={isTablet}
      kind={history ?? 'month'}
      load={historyLoad}
      areaRange={histArea}
      onAreaRange={setHistArea}
      countries={histCountries}
      onCountries={setHistCountries}
      countryOptions={historyCountryOptions}
      selectedId={selectedHistory}
      onSelect={(e: HistoryIndexEntry) => selectHistory(e.id)}
      onClearSelect={() => { setSelectedHistory(null); setFocusBbox(null); }}
      onLeave={() => setHistory(null)}
      regionNote={region === 'europe' ? EUROPE_HISTORY_NOTE : undefined}
    />
  );
  /** TA4 (mobil): Segment Brände | Thermalanomalien in der Seite „Brände". */
  const firesSeg = (
    <div className="br-seg is-ink br-fires-seg" role="group" aria-label="Brände oder Thermalanomalien">
      {([['fires', history ? (historyLoad.kind === 'ok' ? `Brände · ${historyFireCount.toLocaleString('de-DE')}` : 'Brände') : panelRecords.length > 0 ? `Brände · ${panelRecords.length}` : 'Brände'], ['anomalies', liveSiteCount > 0 ? `Thermalanomalien · ${liveSiteCount}` : 'Thermalanomalien']] as const).map(([id, label]) => (
        <button key={id} type="button" className={readoutTab === id ? 'is-active' : ''} aria-pressed={readoutTab === id} onClick={() => setReadoutTab(id)}>{label}</button>
      ))}
    </div>
  );

  /** [Land, Einträge] der Live-Einträge, häufigste zuerst — die Filter-Chips des Panels; DE/AT/CH stehen immer zur Wahl. */
  const countryOptions = useMemo(() => {
    const n = new Map<string, number>([['DE', 0], ['AT', 0], ['CH', 0]]);
    for (const r of records) if (r.country) n.set(r.country, (n.get(r.country) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [records]);
  /** Europa: woher die Saison außerhalb DE/AT/CH kommt — und ob die Liste eine Lücke lässt. */
  const europeSeasonNote = useMemo<string | null>(() => {
    if (region !== 'europe') return null;
    if (!europeSeason) return 'Saison außerhalb DE/AT/CH: die EFFIS-Liste wird geladen …';
    const day = (ms: number | null) => (ms == null ? '—' : new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }));
    const weekFrom = Date.now() - 7 * 86_400_000;
    const gap = europeSeason.builtMs != null && europeSeason.builtMs < weekFrom
      ? ` Flächen, die EFFIS zwischen ${day(europeSeason.builtMs)} und ${day(weekFrom)} kartiert hat, fehlen außerhalb DE/AT/CH — die Liste ist älter als der 7-Tage-Korb.`
      : '';
    return `Saison außerhalb DE/AT/CH: EFFIS-Liste (Stand ${day(europeSeason.lastUpdateMs)}), jüngere Flächen live aus dem 7-Tage-Korb. `
      + `Umrisse lädt die Karte ab Zoom 9 und das Dossier nach; bis dahin steht ein Punkt an der Stelle.${gap}`;
  }, [region, europeSeason]);

  const shapeById = useMemo(() => new Map((footprintFc?.features ?? []).map((x) => [String(x.properties?.id), x.geometry] as const)), [footprintFc]);
  const shapeOf = useCallback((id: string) => shapeById.get(id) ?? null, [shapeById]);
  const footprintPanel = (inSheet: boolean) => (
    <FireFootprintPanel
      inSheet={inSheet}
      compact={isTablet}
      records={panelRecords}
      total={records.length}
      nowMs={nowMs}
      windowH={time.windowH}
      sort={fpSort} onSort={setFpSort}
      filter={liveFilter} onFilter={(f) => { setHistCountries(f.countries ? [...f.countries] : []); setFpFilter({ ...f, countries: null }); }}
      effisScope={registrySeason ? fpEffisScope : 'week'} onEffisScope={setFpEffisScope}
      countryOptions={countryOptions}
      scopeNote={europeSeasonNote}
      shown={shownFootprints} onShowMore={() => setShownFootprints((n) => n + CLUSTER_PAGE)}
      hoverId={hoverFootprint} onHover={setHoverFootprint}
      selectedId={selectedFootprint} onSelect={openDossier} onClearSelect={clearFootprint}
      onEnableLayer={() => setActive((prev) => withFireAlwaysOn(prev))}

      placesLoaded={!!places}
      atContextFor={atContextFor}
      shapeOf={shapeOf}
      state={{
        footprintsOn: active.has('fireFootprints'),
        hotspotsOn: active.has('fireHotspots'),
        load: load.fireHotspots?.kind ?? 'idle',
        loadMessage: load.fireHotspots?.kind === 'error' ? load.fireHotspots.message : undefined,
        provider: hotspotProvider,
        detections: hotspotRows.length,
        clustersReady: hotspotRows.length === 0 || clusters.length > 0,
        detectionAgeMs: load.fireHotspots?.kind === 'ok' && load.fireHotspots.ref ? nowMs - load.fireHotspots.ref.atMs : null,
        effisUpdateMs: seasonAll?.lastUpdateMs ?? latestUpdateMs(burntWeek),
        seasonLoaded: !!registrySeason,
        effisFailed: load.fireBurnt?.kind === 'error',
      }}
    />
  );

  const readoutTabs = (
    <div className="br-tabs" role="group" aria-label="Inhalt des Readouts">
      {([
        // BH3: im Historie-Modus zählt der Reiter die Ereignisse der Datei, nicht die Live-Registry.
        ['fires', history ? (historyLoad.kind === 'ok' ? `Brände · ${historyFireCount.toLocaleString('de-DE')}` : 'Brände') : panelRecords.length > 0 ? `Brände · ${panelRecords.length}` : 'Brände'],
        // TA4: Zähler = Einträge des Fensters auf bekannten Standorten (nicht die 200+ Standorte der Liste).
        ['anomalies', liveSiteCount > 0 ? `Thermalanomalien · ${liveSiteCount}` : 'Thermalanomalien'],
      ] as const).map(([id, label]) => (
        <button
          key={id} type="button"
          className={readoutTab === id ? 'is-active' : ''}
          aria-pressed={readoutTab === id}
          onClick={() => setReadoutTab(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  /**
   * BD3: was vom Reiter „Layer" bleibt, steht jetzt am FUSS DES DOCKS: der Hinweis auf Layer,
   * die dem Regler nicht folgen, die nationalen Skalen, die Basiskarte und die Quellenzeile.
   * Es ist derselbe Baustein wie vorher — nur an einem anderen Ort (Funktionserhalt).
   */
  // Jans Auftrag 2026-10-14: Legende · Detektion, „Nationale Skalen" und die Quellenzeile
  // stehen nicht mehr im Dock-Fuß (die Skalen bleiben im Dossier / mobilen Sheet).
  const dockFoot = () => (
    <>
      {lagging.length > 0 && (
        <p className="br-box is-lag">
          {lagging.length === 1 ? 'Eine Ebene folgt' : `${lagging.length} Ebenen folgen`} dem
          Regler nicht und {lagging.length === 1 ? 'zeigt' : 'zeigen'} weiter den {hourly ? 'jetzigen' : 'heutigen'} Stand.
        </p>
      )}
    </>
  );

  // --- BD2: Bühne Karte | Dossier --------------------------------------------------
  const dossierRecord = selectedFootprint ? recordsById.get(selectedFootprint) ?? null : null;
  const inDossier = stage === 'dossier';
  // Gesten-Bühne: Leuchtpunkt-Kandidaten = die Brände der Liste in ihrer Reihenfolge (Anlagenmuster nie).
  const hintSpots = useCallback((): HintSpot[] => records
    .filter((r) => r.anomaly?.kind !== 'site')
    .slice(0, 40)
    .map((r) => ({
      lng: r.lon, lat: r.lat, name: recordTitle(r),
      onPick: () => { selectFootprintFromMap(r.id); },
    })), [records, selectFootprintFromMap]);
  /** Info card of the fire picked on the map — only while it is still the selected one and the map is the stage. */
  const mapCardRecord = mapCard?.kind === 'fire' && mapCard.id === selectedFootprint && !inDossier ? recordsById.get(mapCard.id) ?? null : null;
  const mapCardHistory = mapCard?.kind === 'history' && mapCard.id === selectedHistory && !inDossier ? historyEntriesById?.get(mapCard.id) ?? null : null;
  const mapCardEl = mapCardRecord ? (
    <FireMapCard
      r={mapCardRecord} nowMs={nowMs}
      onOpenDossier={() => { openMapCard(null); setStage('dossier'); if (isMobile) setMobileTab('fires'); }}
      onClose={() => openMapCard(null)}
    />
  ) : mapCardHistory ? (
    <HistoryMapCard
      e={mapCardHistory}
      onOpenDossier={() => { openMapCard(null); selectHistory(mapCardHistory.id); }}
      onClose={() => openMapCard(null)}
    />
  ) : null;
  /** Mobil: buscosun-Logo oben links in den Seitenköpfen Brände/Layer/Einstellungen, führt zur Startseite. */
  const mobileBrand = (
    <button type="button" className="br-m-brand" aria-label="Zur Startseite" onClick={onBack}>
      <img src="/buscosun-mark.svg" width={22} height={22} alt="" />
    </button>
  );
  const mobileShare = <ShareButton className="br-m-share" compact />;
  /**
   * Mobil, Dossier-Kopf (Jan 2026-11-16): der Zurück-Knopf mittig zwischen Logo und Teilen, der Name des Brands zentriert
   * darunter; `tail` (Land/Region bzw. Standortklasse) steht in derselben Zeile hinter dem Namen — der Kopf bleibt niedrig.
   */
  const dsHeadRow = (backLabel: string, name: string, tail?: string | null) => (
    <>
      <div className="br-m-dshead-row">
        {mobileBrand}
        <button type="button" className="br-m-dsback" onClick={() => setStage('map')}>{backLabel}</button>
        {mobileShare}
      </div>
      <h1 className="br-m-title">{name}{tail ? <span className="br-m-dstail"> · {tail}</span> : null}</h1>
    </>
  );
  /** Topbar-/Kopf-Segment „Karte | Dossier" (Desktop, Tablet, Mobil). */
  const stageSeg = (big: boolean) => (
    <div className={`br-seg br-stage-seg${big ? ' is-big' : ''}`} role="group" aria-label="Bühne der Mitte">
      <button type="button" className={!inDossier ? 'is-active' : ''} aria-pressed={!inDossier} onClick={() => { setStage('map'); if (isMobile) openTab('map'); }}>Karte</button>
      <button type="button" className={inDossier ? 'is-active' : ''} aria-pressed={inDossier} onClick={() => { setStage('dossier'); if (isMobile) setMobileTab('fires'); }}>Dossier</button>
    </div>
  );
  const miniFrom = dossierRecord ? miniFeatures(dossierRecord, history ? null : footprintFc).fromRegistry : false;
  /** Dieselbe Fläche wie die Minikarte für den Rahmen im Satellitenbild — ohne Registry-Fläche zeichnet es die BBox. */
  const dossierShape = dossierRecord && !history && miniFrom
    ? miniFeatures(dossierRecord, footprintFc).fc.features.filter((f) => f.geometry.type !== 'Point')
    : null;
  const miniMap = (height: number) => dossierRecord && (
    <FireMiniMap
      record={dossierRecord} footprintFc={history ? null : footprintFc} basemap={basemap} height={height}
      ariaLabel={`Karte: ${recordTitle(dossierRecord)}`}
      onClick={() => {
        setStage('map');
        if (isMobile) openTab('map');
      }}
    />
  );
  /** Rechte Spalte des Dossiers (Desktop 300 px, Tablet 250 px in der zweiten Rasterspalte). */
  const dossierSide = (mapHeight: number) => (
    <>
      <div className="br-ds-card br-ds-mapcard">
        <div className="br-ds-cardhead">
          <span className="br-ds-eyebrow is-stone">Karte · markiert</span>
          <button type="button" className="br-link br-ds-back" onClick={() => setStage('map')}>↗ Bühne zurück</button>
        </div>
        {dossierRecord
          ? <>{miniMap(mapHeight)}<DossierMapNote r={dossierRecord} fromRegistry={miniFrom} /></>
          : <p className="br-ds-mapnote">Kein Brand markiert — die Karte zeigt den DACH-Überblick.</p>}
      </div>
    </>
  );

  /** BD2f: das markierte Historie-Ereignis (Monat/Saison) — für das Dossier der Mitte. */
  const historyEntry = history && selectedHistory ? historyEntriesById?.get(selectedHistory) ?? null : null;
  const historyDossier = (
    <section className={`br-ds${isTablet ? ' is-compact' : ''}`} aria-label="Ereignis-Dossier">
      {historyEntry ? (
        <>
          <HistoryDossierBody
            head={(
          <header className="br-ds-card br-ds-head">
            <div className="br-ds-headrow">
              <div className="br-ds-headtx">
                <h2 className="br-ds-title">{historyEntryName(historyEntry)}</h2>
                <p className="br-ds-sub">
                  {historyEntry.country} · {historyEntry.lat.toFixed(3)}° N, {historyEntry.lon.toFixed(3)}° E · <code>{historyEntry.id}</code>
                  {' '}· Historie ({history === 'month' ? 'Monat' : 'Saison'}), kein Live-Eintrag
                </p>
              </div>
              <div className="br-ds-chips">
                {historyEntry.effisId && <span className="fire-fp-src is-effis-rda">EFFIS kartiert</span>}
                {historyEntry.anomalyKind === 'site' && <span className="br-badge is-site">Anlage</span>}
                {historyEntry.anomalyKind === 'site-deviating' && <span className="br-badge is-site-deviating">Abweichung</span>}
                {historyEntry.nrt > 0 && <span className="fire-fp-src">vorläufig (NRT)</span>}
              </div>
            </div>
            {/* BD2g: die vier Kennzahl-Kacheln — dieselbe Form wie das Live-Dossier, nur Index-Felder. */}
            <span className="br-fire-stats is-wide">
              {historyStatTiles(historyEntry).map((t) => <Stat key={t.lbl} lbl={t.lbl} val={t.val} sub={t.sub} />)}
            </span>
            {/* Brand-Links landen auch hier direkt — die Abgrenzung steht auf JEDER Brandseite (wie im Live-Dossier). */}
            <p className="br-ds-disclaimer" style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--stone-600, #5C5447)' }}>
              Datenansicht aus Satellitendetektionen und Kartierungen — <strong>keine amtliche Warnung</strong> und keine Einsatzmeldung.
            </p>
          </header>
            )}
            entry={historyEntry} chartWidth={isTablet ? 420 : 360}
            aside={(area) => (
              <div className="br-ds-aside">
                <div className="br-ds-card br-ds-mapcard">
                  <div className="br-ds-cardhead">
                    <span className="br-ds-eyebrow is-stone">Karte · markiert</span>
                    <button type="button" className="br-link br-ds-back" onClick={() => setStage('map')}>↗ Bühne zurück</button>
                  </div>
                  {/* Mit Shard: die FIRMS-Pixelgrundflächen der Detektionen; ohne (lädt, nur kartiert): der Umgebungskasten. */}
                  <FireMiniMap
                    record={{ id: historyEntry.id, lat: historyEntry.lat, lon: historyEntry.lon, bbox: area ? area.bbox : historyAreaBbox(historyEntry.lat, historyEntry.lon) }}
                    footprintFc={area ? { type: 'FeatureCollection', features: area.features } : null} basemap={basemap} height={250}
                    ariaLabel={`Karte: ${historyEntryName(historyEntry)}`}
                    onClick={() => setStage('map')}
                  />
                  <p className="br-ds-mapnote">
                    {area
                      ? `Die Fläche ist die Pixelgrundfläche der FIRMS-Detektionen (scan × track${area.nominal ? ', ohne Angabe im Nennmaß 375 m' : ''}) — das Feuer liegt irgendwo darin; keine kartierte Brandfläche.`
                      : 'Ein Historie-Ereignis ist ein Punkt aus der statischen Auswertung — der Kasten zeigt die Umgebung, keine Brandfläche.'}
                  </p>
                </div>
              </div>
            )}
          />
        </>
      ) : (
        <div className="br-ds-card br-ds-emptycard">
          <span className="br-ds-eyebrow is-red">Dossier</span>
          <p className="br-ds-emptytext">
            <strong>Kein Ereignis markiert.</strong> Ein Klick auf ein Ereignis in der Liste rechts oder auf der Karte
            öffnet hier sein Dossier — Kennzahlen, Verlauf je Überflug, Wetterlage am Brandtag, Einordnung und Merkmale.
          </p>
        </div>
      )}
    </section>
  );

  /**
   * BD3 (2026-09-03): das STANDORT-Dossier der Thermalanomalien. Die Standort-Angaben standen
   * bis BD3 nur als Inline-Karte im Readout; mit deren Streichung brauchen sie einen Ort in der
   * Mitte. Zwei Fälle, ein Baustein (`AnomalySiteCards`): ohne Eintrag im Fenster steht der
   * Standort für sich, mit Eintrag hängen dieselben Karten als `extra` im Brand-Dossier.
   */
  const dossierSite = selectedSite ? thermalSites?.sites.find((x) => x.id === selectedSite) ?? null : null;
  const siteCards = dossierSite ? <AnomalySiteCards site={dossierSite} rec={dossierRecord} /> : null;
  const siteDossier = (mobile: boolean, aside?: ReactNode) => (
    <section className={`br-ds${isTablet && !mobile ? ' is-compact' : ''}${mobile ? ' is-mobile' : ''}`} aria-label="Standort-Dossier">
      {dossierSite && (
        <>
          <header className="br-ds-card br-ds-head">
            <div className="br-ds-headrow">
              <div className="br-ds-headtx">
                <h2 className="br-ds-title">{siteName(dossierSite)}</h2>
                <p className="br-ds-sub">
                  Persistente Wärmequelle aus dem FIRMS-Archiv · <code>{dossierSite.id}</code>
                  {dossierSite.place ? ` · ${dossierSite.place}` : ''} — eigene Ableitung, kein Nachweis
                </p>
              </div>
              <div className="br-ds-chips">
                <span className="br-badge is-site">{SITE_CLASS_LABEL[dossierSite.cls]}</span>
              </div>
            </div>
            <span className="br-fire-stats is-wide">
              {siteStatTiles(dossierSite, dossierRecord).map((t) => <Stat key={t.lbl} lbl={t.lbl} val={t.val} sub={t.sub} />)}
            </span>
          </header>
          <div className="br-ds-grid">
            {siteCards}
            {aside}
          </div>
        </>
      )}
    </section>
  );

    // --- Mobil: Bottom-Bar + Seiten --------------------------------------------------
  const openTab = (t: MobileTab) => {
    setMobileTab(t);
    // TA4: mobil ist „Thermalanomalien" ein Segment der Seite „Brände" — ein offenes Segment bleibt.
    if (t === 'fires' && readoutTab !== 'anomalies') setReadoutTab('fires');
    if (t === 'time' || t === 'map') setSheetSnap('half');
    // Die Karte zeigt die Vorschaukachel nur auf der Kartenbühne — der Wechsel über die Bottom-Bar muss sie zurückholen.
    if (t === 'map' || t === 'time') setStage('map');
    // Aus dem Dossier zur Karte: Kamera auf den Brand (bzw. Standort), Sheet eingeklappt, damit er nicht dahinter liegt.
    if (t === 'map' && inDossier) {
      const bb = dossierRecord?.bbox ?? dossierSite?.bbox ?? null;
      if (bb) {
        setSheetSnap('collapsed');
        setFocusBbox(bb);
        setFocusNonce((n) => n + 1);
      }
    }
  };
  const bottomBar = (
    <nav className="br-bar safe-pad-bottom" aria-label="Brandradar-Bereiche">
      {([
        ['map', 'Karte', <IcoBarMap key="i" />],
        ['fires', 'Brände', <IcoBarFire key="i" />],
        ['layers', 'Ebenen', <IcoBarLayers key="i" />],
        ['settings', 'Einstellungen', <IcoBarSettings key="i" />],
      ] as const).map(([id, label, icon]) => (
        <button
          key={id} type="button"
          className={`br-bar-btn${mobileTab === id ? ' is-active' : ''}`}
          aria-current={mobileTab === id ? 'page' : undefined}
          onClick={() => openTab(id)}
        >
          {icon}<span>{label}</span>
        </button>
      ))}
    </nav>
  );

  /** Monatsbereich der Saison: zwei Griffe auf einer Spur; schiebt der eine am anderen, nimmt er ihn mit. */
  const [monthLo, monthHi] = histMonths;
  const setMonthLo = (v: number) => setHistMonths(([, hi]) => [v, Math.max(hi, v)]);
  const setMonthHi = (v: number) => setHistMonths(([lo]) => [Math.min(lo, v), v]);
  const monthSpan = SEASON_LAST_MONTH - SEASON_FIRST_MONTH;
  const monthCard = (
    <div className="br-set-card br-mrange">
      <div className="br-set-head">
        <span className="br-eyebrow">Monate der Saison</span>
        {history === 'season' && (
          <strong className="br-mrange-val">
            {monthLo === monthHi ? MONTH_ABBR[monthLo] : `${MONTH_ABBR[monthLo]} – ${MONTH_ABBR[monthHi]}`}
          </strong>
        )}
      </div>
      {history === 'season' ? (
        <>
          {seasonCounts && (
            <SeasonBars
              counts={seasonCounts} first={SEASON_FIRST_MONTH} lo={monthLo} hi={monthHi} names={MONTH_ABBR}
              onPick={(m) => setHistMonths(m == null ? [SEASON_FIRST_MONTH, SEASON_LAST_MONTH] : [m, m])}
            />
          )}
          <div
            className="br-mrange-track"
            style={{ ['--lo' as string]: (monthLo - SEASON_FIRST_MONTH) / monthSpan, ['--hi' as string]: (monthHi - SEASON_FIRST_MONTH) / monthSpan }}
          >
            <input type="range" min={SEASON_FIRST_MONTH} max={SEASON_LAST_MONTH} step={1} value={monthLo} aria-label="Erster Monat" onChange={(e) => setMonthLo(Number(e.target.value))} />
            <input type="range" min={SEASON_FIRST_MONTH} max={SEASON_LAST_MONTH} step={1} value={monthHi} aria-label="Letzter Monat" onChange={(e) => setMonthHi(Number(e.target.value))} />
          </div>
          <div className="br-mrange-ticks" aria-hidden="true">
            {MONTH_ABBR.slice(SEASON_FIRST_MONTH, SEASON_LAST_MONTH + 1).map((m) => <span key={m}>{m}</span>)}
          </div>
          <p className="br-note">
            {historyLoad.kind === 'ok' ? `${historyFireCount.toLocaleString('de-DE')} Brände` : 'lädt …'} nach Monat des ersten Satellitenüberflugs (Saison 1.3.–31.10.).
          </p>
        </>
      ) : (
        <p className="br-note">Der Monatsbereich wirkt auf das Rückblick-Fenster „Saison". Wähle es oben über der Karte, um einzelne Monate einzugrenzen.</p>
      )}
    </div>
  );
  const settingsCards = (
    <>
      <div className="br-set-card">
        <div className="br-set-head"><span className="br-eyebrow">Basiskarte</span></div>
        {basemapSeg}
      </div>
      <div className="br-set-card">
        <div className="br-set-head"><span className="br-eyebrow">Anzeige in der Liste</span></div>
        {firesSeg}
      </div>
      {monthCard}
    </>
  );

  const sheetContent = (
    <>
      {timeCardMobile}
      {lagging.length > 0 && (
        <p className="br-box is-lag">
          {lagging.length === 1 ? 'Eine Ebene folgt' : `${lagging.length} Ebenen folgen`} dem Regler nicht.
        </p>
      )}
      {dailyOnly.length > 0 && hourly && time.hour > 0 && (
        <p className="br-note">Tages-Ebenen zeigen auf der Stundenachse den Tageswert für {dayLabel(dayForLayers, nowMs)}.</p>
      )}
    </>
  );

  /*
   * Das MUI-Theme umschliesst die GANZE Brandradar-Seite, nicht nur das Dossier: die
   * geteilten Bausteine (`DriversView`, `FirePassChart`) rendert auch die Historie, und
   * ohne Provider faellt MUI dort auf sein Standard-Blau zurueck. Der Import haengt an
   * dieser Datei und damit am Lazy-Chunk — nicht an `App.tsx` (Eager-Budget).
   */
  return (
    <ThemeProvider theme={buscosunTheme}>
    <div className={`fire-root${isMobile ? ' is-mobile' : ''}${firesMode ? ' is-fires' : ''}`} data-tab={mobileTab}>
      <AppLoader cover {...pageCover} />
      {linkNotice && (
        <FireLinkNotice kind={linkNotice} target={initialFire ?? null} onClose={() => setLinkNotice(null)} />
      )}
      {!isMobile && (
        <FeatureRail
          active={'fire' as RailFeature}
          onOpenFeature={onOpenFeature}
          onHome={onBack}
          navClass="br-rail"
          btnClass="br-rail-btn"
          activeClass="is-active"
          spacerClass="br-rail-spacer"
        />
      )}

      <div className="fire-deck">
        {!isMobile && (
          <header className="br-topbar">
            <a className="br-brand" href="#" onClick={(e) => { e.preventDefault(); onBack(); }} aria-label="Zur Startseite">
              <img src="/buscosun-mark.svg" width={isTablet ? 24 : 26} height={isTablet ? 24 : 26} alt="" />
              <span className="br-brand-name">buscosun</span>
            </a>
            {!isTablet && <span className="br-topdiv" aria-hidden="true" />}
            {!isTablet && <span className="br-topbar-sub">Brandradar · {inDossier ? (readoutTab === 'anomalies' ? 'Thermalanomalien' : 'Brände') : `${REGION_LABEL[region]}-Flächenblick`}</span>}
            {inDossier && dossierRecord && <span className="br-topbar-sub br-topbar-name">{recordName(dossierRecord)}</span>}
            {stageSeg(false)}
            {!inDossier && <FireRegionSearch compact={isTablet} onPick={focusRegion} />}
            <div className="br-topbar-right">
              {!isTablet && <span className="br-topbar-map">Karte: <strong>{basemapLabel}</strong></span>}
              <span className={`br-live is-${firms.tone}`} role="status">
                <span className="br-live-dot" aria-hidden="true"><span /><span /></span>
                {firms.label}
              </span>
              <ShareButton className="br-share" />
            </div>
          </header>
        )}

        <div className="fire-body">
          {/* 2026-08-25 (Jans Auftrag): das Dock bleibt auch im Brände-/Anomalien-Modus stehen —
              vorher verschwand es mit dem Reiterwechsel (B2-Vorlage), jetzt bleibt der
              Layer-Zugriff immer erreichbar. Die übrigen B2-Kompaktierungen bleiben. */}
          {/* BD2d (Jans Auftrag 2026-08-31): die Sidebars bleiben in JEDER Bühne —
              das Dossier ersetzt nur die Karte in der Mitte. */}
          {!isMobile && (
            <aside className="br-dock" aria-label="Ebenen">
              <div className="br-dock-head">
                <span className="br-eyebrow">Ebenen</span>
                {!isTablet && <span className="br-count">{switchableCount} aktiv</span>}
              </div>
              {dockGroups(false)}
              <div className="br-dockfoot">{dockFoot()}<p className="lt-note">{TILE_NOTE}</p></div>
            </aside>
          )}

          <main className={`fire-center${inDossier && !isMobile ? ' is-offstage' : ''}`} aria-hidden={inDossier && !isMobile ? true : undefined}>
            <FireMap
              active={mapActive} basemap={basemap} day={committedDay} isoDate={committedIso}
              hotspots={onlyKind === 'anomalies' ? null : cutHotspots}
              hotspotFootprints={onlyKind === 'anomalies' ? null : cutHotspotFootprints} hotspotProvider={hotspotProvider}
              fireZones={onlyKind === 'anomalies' ? NO_ZONES : cutZones} zoneEstimates={zoneEstimates}
              clusters={onlyKind === 'anomalies' ? NO_CLUSTERS : cutClusters} selectedClusterId={selectedCluster}
              focusNonce={focusNonce} onSelectCluster={selectFromMap}
              footprintFc={mapFootprintFc} hoverFootprintId={hoverFootprint} selectedFootprintId={selectedFootprint}
              anomalyFc={onlyKind === 'fires' ? null : anomalyFc} selectedSiteId={selectedSite} onSelectSite={selectSiteFromMap}
              historyFc={mapHistoryFc} selectedHistoryId={selectedHistory} onSelectHistory={selectHistoryFromMap}
              focusBbox={focusBbox} onSelectFootprint={selectFootprintFromMap}
              onSelectBurnt={openDossierForEffis} onSelectZone={openDossierForZone}
              onSelectDetection={openDossierForDetection}
              dangerView={dangerView}
              burntSeason={burntCut ? burntCut.season : burntSplit.seasonFc} burntArchive={burntCut ? burntCut.archive : burntArchive?.features ?? null}
              burntWeekFc={burntCut ? burntCut.week : burntSplit.weekFc}
              burntBuckets={burntBuckets} burntLookup={burntLookup} burntWeek={burntWeek}
              fireEvents={fireEvents} emsActs={emsActs} atContexts={atContexts} clcMask={clcMask} region={region} onMapRef={setFireMapInst}
              weather={weather} soil={soil}

              prefetchIsoDate={prefetchIso} onTier={setTier}
            />
            <FireSourcesTile basemap={basemap} active={mapActive} provider={hotspotProvider} ready={pageShown} />
            <MapGestureHint
              map={fireMapInst} feature="brandradar" accent="#B5651D" pickSpots={hintSpots} always
              enabled={!inDossier && (!isMobile || mobileTab === 'map')}
            />

            {/* Oben links: Quellen-Pille, Sub-Ansichten, Ehrlichkeits-Notizen. Im
                Brände-Modus (B2) stattdessen die Markierung. */}
            <div className="br-map-tl">
              {isMobile && (
                <div className="br-m-maprow">
                  <button type="button" className="br-m-brand" aria-label="Zur Startseite" onClick={onBack}>
                    <img src="/buscosun-mark.svg" width={22} height={22} alt="" />
                  </button>
                  {/* Jan 2026-11-13: the look-back window sits between brand mark and share button; Straßen | Satellit moved to the settings page. */}
                  <div className="br-m-basemaprow br-m-windowrow">{windowBar}</div>
                  <ShareButton className="br-m-share" compact />
                </div>
              )}
              {isMobile && sourcePill}
              {/* BD3: beides statt „entweder/oder je Reiter" — die Quellen-Pille bleibt, die
                  Markierung kommt darüber dazu, sobald ein Brand gewählt ist. */}
              {!isMobile && selectedFootprint && recordsById.get(selectedFootprint) && (
                <div className="br-pill is-mark" role="status">
                  <span className="br-dot" aria-hidden="true" />
                  <span className="br-pill-title">Markiert: {recordTitle(recordsById.get(selectedFootprint)!)}</span>
                </div>
              )}
              {!isMobile && sourcePill}
              {/* Straßen | Satellit: Desktop/Tablet oben links (Jans Auftrag 2026-10-23), mobil oben mittig. */}
              {!isMobile && basemapSeg}
              {/* Mobil bleiben die Chips über der Karte: dort gibt es kein Dock, das sie tragen
                  könnte (auf dem Desktop stehen sie unter ihrer Layer-Zeile). Die Treiber-Notiz
                  steht mobil nur noch unter ihrer Layer-Zeile im Sheet, nicht in der Karte. */}
              {isMobile && viewChips}
              {isMobile && mapCardEl}
            </div>

            {!isMobile && mapCardEl && <div className="br-map-card">{mapCardEl}</div>}
            {!mapCardEl && !inDossier && (!isMobile || mobileTab === 'map') && mapLegend}
            {!mapCardEl && !inDossier && (!isMobile || mobileTab === 'map') && pointLegend}

            {/* Oben rechts: Rückblick-Fenster (24 h / 7 d / Monat / Saison) — der Zeit-Regler
                ist entfallen (Jans Auftrag 2026-09-05), das hier ist der einzige verbliebene
                Zeit-Zugriff der Karte. Der Zoom von MapLibre sitzt per CSS darunter. */}
            {!isMobile && !inDossier && (
              <div className="br-map-tr">{windowBar}</div>
            )}
          </main>

          {/* BD2d: das Dossier ersetzt NUR die Karte — Minikarte, Legende und Skalen
              stehen in seiner zweiten Rasterspalte, das Rückblick-Fenster als Leiste darunter. */}
          {!isMobile && inDossier && (
            <main className="br-ds-main" aria-label="Brand-Dossier">
              <div className="br-ds-scroll">
                {/* BD2f: im Historie-Modus (Monat/Saison) zeigt die Mitte das Ereignis-Dossier —
                    derselbe Detailkörper wie die Inline-Karte im Readout (HistoryDetailBody). */}
                {history ? historyDossier : (readoutTab === 'anomalies' && dossierSite && !dossierRecord) ? siteDossier(false, <div className="br-ds-aside">{dossierSide(250)}</div>) : (
                  <FireDossier
                    r={dossierRecord} nowMs={nowMs} atContext={dossierRecord ? atContextFor(dossierRecord) : null}
                    breakpoint={isTablet ? 'tablet' : 'desktop'} aside={dossierSide(250)}
                    extra={readoutTab === 'anomalies' ? siteCards : null}
                    detections={hotspotRows} shape={dossierShape}
                  />
                )}
              </div>
            </main>
          )}

          {!isMobile && (
            <aside className="br-readout" aria-label="Steckbriefe und Brände">
              {readoutTabs}
              {history === 'season' && readoutTab === 'fires' && monthCard}
              {readoutTab === 'anomalies' ? anomalyPanel(false) : history ? historyPanel(false) : footprintPanel(false)}
            </aside>
          )}

          {isMobile && (
            <>
              {mobileTab === 'layers' && (
                <section className="br-m-page" aria-label="Ebenen">
                  <header className="br-m-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {mobileBrand}
                      <div>
                        <div className="br-eyebrow">Brandradar · Ebenen</div>
                        <h1 className="br-m-title">Ebenen</h1>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="br-count is-bordered">{switchableCount} aktiv</span>
                      {mobileShare}
                    </div>
                  </header>
                  <div className="br-m-scroll">
                    {dockGroups(true)}
                    <p className="lt-note">{TILE_NOTE}</p>
                  </div>
                  {switchableCount > 0 && (
                    <div className="lt-go">
                      <button type="button" className="lt-off" onClick={layersOff}>Alle aus</button>
                      <button type="button" className="lt-map" onClick={() => openTab('map')}>{switchableCount === 1 ? 'Ebene auf der Karte ansehen' : `${switchableCount} Ebenen auf der Karte ansehen`}</button>
                    </div>
                  )}
                </section>
              )}
              {mobileTab === 'settings' && (
                <section className="br-m-page" aria-label="Einstellungen">
                  <header className="br-m-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {mobileBrand}
                      <div>
                        <div className="br-eyebrow">Brandradar · Anzeige</div>
                        <h1 className="br-m-title">Einstellungen</h1>
                      </div>
                    </div>
                    {mobileShare}
                  </header>
                  <div className="br-m-scroll">{settingsCards}</div>
                </section>
              )}
              {/* BD2 (mobil): das Dossier als eigene Seite des Bereichs „Brände" — Kartenstreifen oben, Segment, Bottom-Bar bleibt. */}
              {/* BD3: Standort ohne Eintrag im Fenster — eigene Dossier-Seite, sonst wäre der Klick folgenlos. */}
              {mobileTab === 'fires' && inDossier && !dossierRecord && readoutTab === 'anomalies' && dossierSite && (
                <section className="br-m-page br-m-dossier" aria-label={`Standort ${siteName(dossierSite)}`}>
                  <header className="br-m-head br-m-dshead">
                    {dsHeadRow('← Thermalanomalien', siteName(dossierSite), SITE_CLASS_LABEL[dossierSite.cls])}
                  </header>
                  <div className="br-m-scroll">{siteDossier(true)}</div>
                </section>
              )}
              {mobileTab === 'fires' && inDossier && dossierRecord && (
                <section className="br-m-page br-m-dossier" aria-label={`Dossier ${recordTitle(dossierRecord)}`}>
                  <header className="br-m-head br-m-dshead">
                    {dsHeadRow('← Brände', recordName(dossierRecord), regionLabel(dossierRecord))}
                    <div className="br-m-dsmeta">
                      <span className="br-m-dsbadge">{BR_BADGE_LABEL[badgeOf(dossierRecord.status.kind, dossierRecord.suspectedStatic, dossierRecord.anomaly?.kind ?? null)]}</span>
                      <span className={`br-live is-${firms.tone}`} role="status">
                        <span className="br-live-dot" aria-hidden="true"><span /><span /></span>
                        {firms.label}
                      </span>
                    </div>
                  </header>
                  <div className="br-m-scroll">
                    <FireDossier
                      r={dossierRecord} nowMs={nowMs} atContext={atContextFor(dossierRecord)} breakpoint="mobile"
                      lead={(
                        <div className="br-ds-mapstrip">
                          {miniMap(150)}
                          <span className="br-ds-mapstrip-lbl">Kartenstreifen · tippen für die Karte</span>
                        </div>
                      )}
                      aside={<DossierMapNote r={dossierRecord} fromRegistry={miniFrom} />}
                      extra={readoutTab === 'anomalies' ? siteCards : null}
                      detections={hotspotRows} shape={dossierShape}
                    />
                  </div>
                </section>
              )}
              {/* BD2f (mobil): auch ein Historie-Ereignis (Monat/Saison) öffnet seine Dossier-Seite statt folgenlos in der Liste zu bleiben. */}
              {mobileTab === 'fires' && inDossier && history && historyEntry && (
                <section className="br-m-page br-m-dossier" aria-label={`Dossier ${historyEntryName(historyEntry)}`}>
                  <header className="br-m-head br-m-dshead">
                    {dsHeadRow('← Brände', historyEntryName(historyEntry), historyEntry.country)}
                  </header>
                  <div className="br-m-scroll">{historyDossier}</div>
                </section>
              )}
              {mobileTab === 'fires' && !(inDossier && (dossierRecord || (history && historyEntry) || (readoutTab === 'anomalies' && dossierSite))) && (
                <section className="br-m-page" aria-label="Brände">
                  <header className="br-m-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {mobileBrand}
                      <div>
                      <div className="br-eyebrow">{readoutTab === 'anomalies' ? 'Archiv 2020–2026 · ' : history ? 'Historie · ' : 'Registry · '}{history ? (history === 'month' ? 'Monat' : 'Saison') : `${time.windowH >= 168 ? '7-Tage' : '24-h'}-Fenster`}</div>
                      <h1 className="br-m-title">{readoutTab === 'anomalies' ? `Thermalanomalien${liveSiteCount > 0 ? ` · ${liveSiteCount}` : ''}` : history ? `Brände${historyLoad.kind === 'ok' ? ` · ${historyFireCount.toLocaleString('de-DE')}` : ''}` : `Brände${panelRecords.length > 0 ? ` · ${panelRecords.length}` : ''}`}</h1>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {readoutTab !== 'anomalies' && !history && <span className="br-muted">{Math.min(shownFootprints, panelRecords.length)} gezeigt</span>}
                      {mobileShare}
                    </div>
                  </header>
                  <div className="br-m-scroll">
                    {firesSeg}
                    {history === 'season' && readoutTab === 'fires' && monthCard}
                    {readoutTab === 'anomalies' ? anomalyPanel(true) : history ? historyPanel(true) : footprintPanel(true)}
                  </div>
                </section>
              )}
              {/* Im Reiter „Karte" ohne Sheet über der Bottom-Bar (Jan, 2026-10-23); der Reiter „Zeit" behält es für den Rückblick. */}
              {mobileTab === 'time' && (
                <BottomSheet
                  snap={sheetSnap}
                  onSnapChange={setSheetSnap}
                >
                  <div className="br-sheet">{sheetContent}</div>
                </BottomSheet>
              )}
              {bottomBar}
            </>
          )}
        </div>
      </div>
    </div>
    </ThemeProvider>
  );
}

/**
 * Ausführlicher Fehlerfall je Layer (WB2/WB-T2-6) — bleibt als eigener Block
 * unter der Dock-Zeile stehen; der Kurz-Stempel „⚠ Fehler" in der Zeile
 * ersetzt ihn nicht. Der Verweis muss zum LAYER passen, nicht pauschal zum
 * DWD: Die erste Fassung schickte bei ausgefallenen Satelliten-Hotspots zum
 * Waldbrandgefahrenindex — eine ganz andere Aussage, und damit ein
 * Fehlverweis in dem Moment, in dem der Nutzer ihn am ehesten befolgt.
 */
function LayerStatus(
  { id, state, nowMs }: { id: FireLayerId; state: LoadState | undefined; nowMs: number },
) {
  if (!state || state.kind === 'idle') return null;
  if (state.kind === 'loading') return <p className="fire-layer-status">lädt …</p>;

  if (state.kind === 'error') {
    const src = id === 'fireWeather' ? fireSourceFor('DE') : null;

    return (
      <p className="fire-layer-status is-error">
        Keine Daten — die Ebene zeigt nichts an (nicht: keine Gefahr).{' '}
        {src
          ? <>
              <a href={src.url} target="_blank" rel="noopener">{src.name}</a> beim {src.operator}.
            </>
          : id === 'fireHotspots'
            ? <>
                Für aktive Brände gibt es in DE, AT und CH <strong>keine offene behördliche
                Echtzeitquelle</strong> — nur die Satellitendetektion, die hier gerade ausfällt.
              </>
            : id === 'fireSoilDryness'
              ? <>Die Bodenfeuchte des DWD (ICON-D2) ist gerade nicht verfügbar.</>
            : id === 'fireContext'
              ? <>Der Kartendienst der Europäischen Umweltagentur (EEA) antwortet gerade nicht – das heißt nicht, dass es hier keine Schutzgebiete gibt.</>
            : <>Die europäische Quelle (Copernicus {id === 'fireBurnt' ? 'EFFIS' : 'GWIS'}) antwortet gerade nicht.</>}
      </p>
    );
  }
  return (
    <p className="fire-layer-status">
      {dataAgeText(state.ref, nowMs, nowMs)}
      {state.note ? ` · ${state.note}` : ''}
    </p>
  );
}

