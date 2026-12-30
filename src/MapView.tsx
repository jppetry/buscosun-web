import { useLocationSuggest } from './useLocationSuggest';
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LayerKey } from './map/layerTypes';
import { LAYER_CATALOG, LAYER_OPTION_ORDER } from './map/layerCatalog';
// V-19/V-20: Datenalter statt Abrufzeit + Sichtbarkeit des Warm-Manifests.
import { dataAgeText, isStale, oldestRef, ageText, type DataRef } from './dataAge';
import { getManifestHealth, subscribeManifestHealth, type ManifestHealth } from './sources/manifestHealth';
import maplibregl, { Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { ExpressionSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Location, Country } from './types';
import { WindLayer } from './wind/WindLayer';
import { weatherWindOptions, WEATHER_WIND_DENSITY, WEATHER_WIND_POINT_SIZE, WEATHER_WIND_FADE } from './wind/weatherWindPreset';
import type { DwdForecastResult } from './wind/brightSkySource';
import type { ScalarGridResult } from './wind/openMeteoSource';
import { ScalarLayer, temperatureRamp } from './scalar/ScalarLayer';
import { RainLayer, precipRainRamp, precipRainRampLog, precipRainRampMch, precipRainRampMchLog, PRECIP_LOG_MIN, PRECIP_VMAX, precipFromU8Log } from './scalar/RainLayer';
import { CloudLayer } from './scalar/CloudLayer';
import { uvBoundsToCorners } from './scalar/quadWarpMesh';
import { loadFusedForecast, type ModelChoice } from './fusion/loadFusedForecast';
import {
  initialModelSourceState, isFusionCapable, resolveModel, activeModelId,
  setGlobalSource, setLayerOverride, clearLayerOverride,
  setActiveCountry, setCountryModel, clearCountryModel, toggleRadar, setRadar,
  resolvePointSource, setPointSource,
  type ModelSource, type ModelSourceState,
} from './fusion/modelSource';
import { modelEntry, isWhitelisted, MODEL_CATALOG, RADAR_SOURCE, type ModelId } from './fusion/modelCatalog';
import MapGestureHint from './map/MapGestureHint';
import { WK_ADDS, WK_BOX, WK_MAPS, calmName, gridRamp, mainLayer, rainRampLinear, rainRampLog, windRamp, wkEnabledFrom, wkIdOf, wkInsets, type WkAdd, type WkId } from './map/wk/wkMaps';
import type { FieldSources, GridProduct } from './map/wk/wkField';
import type { WkLegend, WkPlaceRef, WkStation } from './map/wk/WkShell';
import { BASEMAP_SOURCE, CC_BY_URL, MAP_SOURCES_LINK, MapSourcesTile, type MapSourceGroup } from './map/MapSourcesTile';
import { lerpFrameImage } from './fusion/frameInterp';
import { COUNTRY_PROFILES, DACH_VIEW } from './countryProfiles';
import { loadDachMask } from './countryMask';
import { WEATHER_BASEMAP_STYLE, firstBoundaryLayerId, germanBasemapLabels, orientationEnabledFrom, weatherLabelContrast, addOrientationLayers } from './map/weatherBasemap';
import { PointForecastPanel, type PointForecastView } from './pointForecast/PointForecastPanel';
import { DACH_CITIES, PLACE_LABEL_MIN_ZOOM, TemperatureSampler, minZoomForRank, saveTempLabelCache, loadTempLabelCache, tempLabelColor, visiblePlaceLabels, type TemperatureSamplerOptions, type City } from './temperatureLabels';
import { LayerIcon } from './components/LayerIcon';
import { LayerInfoPanel } from './components/LayerInfoPanel';
import { useMediaQuery } from './mobile/useIsMobile';
import AppLoader from './router/AppLoader';
import { usePageCover } from './router/usePageCover';
import { afterFirstTiles } from './map/afterFirstTiles';
import {
  SATELLITE_PRODUCTS,
  satelliteSourceMeta,
  type SatelliteProduct,
} from './sources/dwdSatellite';
import { lightningTileTemplate, LIGHTNING_ATTRIBUTION, LIGHTNING_MODEL, LIGHTNING_LAYER_LOCAL } from './sources/dwdLightning';
import { fetchWmsLatestTime } from './sources/wmsTime';
// RADOLAN-RV 0–2 h Niederschlags-Nowcast (DWD OpenData, binär dekodiert zu
// mm/h) — speist den dedizierten "Nowcast"-Button über den Forecast-Slider.
import { fetchRvNowcast, onRvAnalysisEarly, rvFollowUpInMs, de1200WarpMesh, DE1200_WARP_N, type RvNowcast, type RvAnalysisEarly } from './sources/radolan';
// ICON-D2 2,2-km-Niederschlags-Forecast (GRIB2 → mm/h) — Hauptlayer ab +2 h,
// hinter dem RADOLAN-RV-Nowcast, beide unter dem "Niederschlag"-Button.
import { fetchIconD2Precip, resolveLatestRun, IconD2NotInRepo, type IconD2Precip } from './sources/iconD2Precip';
// Wolken: DWD ICON-D2 Bewölkungsgrad (CLCT) als Gitter, 0–27 h, gleiche
// GRIB2-Pipeline wie der Niederschlag.
import { fetchIconD2CloudStack, type IconD2CloudStack } from './sources/iconD2Clouds';
import { fetchIconD2Wind, windFrameAtValidTimeAsync, loadWindNowCache, saveWindNowCache, windUpsampleOf, windModelLabel, type IconD2Wind } from './wind/iconD2WindSource';
import { frameAtValidTime, bracketAtValidTime } from './sources/frameAtValidTime';
import { sampleTempAt, sampleGustAt, sampleWindAt, sampleCloudsAt, sampleDemAt } from './qa/layerSampler';
import { runLayerQA, runSnowlineQA, type SampleApi } from './qa/layerQA';
import { fetchIconD2PressureWind, WIND_PRESSURE_ALT, WIND_PRESSURE_LEVELS, type WindPressureLevel } from './wind/iconD2PressureWind';
import { fetchIconD2Temp, type IconD2Temp } from './sources/iconD2TempSource';
import { CITY_TEMPS_ON, CITY_TEMPS_REFRESH_MS, cityTempAt, cityTempsFresh, loadCityTemps, type CityTemps } from './sources/cityTemps';
import { fetchIconD2Gust, type IconD2Gust } from './sources/iconD2GustSource';
// Gewitterpotenzial (Feature F1): fusioniert cape_ml×cin_ml×lpi zu einem 0–100-
// Index — flächige Vorwarnung 0–12 h vor dem ersten Radarecho. Lazy beim Aktivieren.
import { fetchIconD2Thunder, type IconD2Thunder } from './sources/iconD2Thunder';
// Blitz-Vorhersage (Feature F2): ICON-D2 lpi_max als flächiges Blitz-RISIKO
// (Prognose 0–12 h) — NICHT die gemessenen Blitze (Satellit, letzte ~5 min). Lazy.
import { fetchIconD2Lpi, type IconD2Lpi } from './sources/iconD2Lpi';
import { fetchIconD2Snow, type IconD2Snow, type SnowMode } from './sources/iconD2Snow';
import { snowRamp } from './radar/precipPhase';
// Rotationspotenzial (Feature F5, Experten-Layer): fusioniert uh_max×uh_max_low×sdi_2
// zu einem geglätteten 0–100-VERDACHTS-Score für rotierende Aufwinde/Superzellen
// (0–12 h). Modell-Verdacht, kein Warnprodukt (§0). Lazy beim Aktivieren.
import { fetchIconD2Rotation, type IconD2Rotation } from './sources/iconD2Rotation';
// Zellbahnen (Phase Z1, E3): DWD KONRAD3D — amtlich erkannte Konvektionszellen
// mit amtlicher Zugspur und amtlicher Unsicherheitsellipse. Lazy beim Aktivieren,
// Polling nur bei aktivem Layer UND sichtbarem Tab (~0,6 MB je 5 min).
import { fetchKonrad3d, konradFollowUpInMs, KONRAD3D_HAIL_ATTRIBUTION } from './sources/dwdKonrad3d';
import {
  buildCellFeatures, cellFeatureCounts, cellLocationRelevance, cellRelevanceText,
  type CellFeatureProperties,
} from './radar/cellPolygons';
import type { Konrad3dRun } from './radar/konrad3d';
import {
  installCellLayers, renderCellPopup,
  CELLS_SOURCE_ID, CELLS_LAYER_IDS, CELLS_DOT_LAYER_ID,
  CELLS_CONE_STEP_MINZOOM, CELLS_MARK_MINZOOM, CELLS_ARROW_MINZOOM, CELLS_CONE_STEP_MIN_SEV,
  CELLS_HORIZON_MIN, CELLS_POLL_MS,
} from './radar/cellLayers';
// Hagel (Phase HA1): CH = MeteoSchweiz MESHS/POH (amtliche Korngröße bzw.
// Wahrscheinlichkeit), DE = KONRAD3D-Zellen mit Hagelsignal. AT hat keine offene
// Quelle — das sagt der Layer ausdrücklich (audit/hagel.md §7).
import {
  fetchSwissHail, isSwissHailSeason, METEOSWISS_HAIL_ATTRIBUTION, type HailProduct,
} from './sources/meteoSwissHail';
import {
  buildHailCellFeatures, hailRasterToRGBA, hailLegendEnds, stopsFor, meshsLabel, pohLabel,
  type HailCellProperties,
} from './radar/hailField';
// Amtliche Wetterwarnungen (Phase W1): DWD CAP 1.2, Landkreis-Vollstand. Der
// EINZIGE Layer, der ein amtliches Warnprodukt IST — alle anderen verweisen
// darauf. Texte werden zitiert, nie umformuliert (audit/wetterwarnungen.md §0).
import { fetchDwdWarnings, DWD_WARNINGS_ATTRIBUTION, type WarnRun } from './sources/dwdCapAlerts';
// Schweizer Hälfte desselben Layers (Phase W2): MeteoSchweiz über MeteoAlarm.
// Eigene Quelle, eigener Ausfall, eigene Farbherkunft — bewusst NICHT mit dem
// DWD-Pfad verschmolzen (audit/warnungen-at-ch.md §8).
import { fetchChWarnings, CH_WARNINGS_ATTRIBUTION, type ChWarnRun } from './sources/meteoAlarmCh';
// Österreichische Hälfte (Phase W3): GeoSphere Austria. Wieder eigene Quelle,
// eigener Ausfall — Flächen aus getWarnstatus, Wortlaut aus getWarningsForCoords.
import { fetchAtWarnings, AT_WARNINGS_ATTRIBUTION, type AtWarnRun } from './sources/geosphereWarnings';
import {
  buildWarnFeaturesMulti, warnSummaryMulti, WARN_SOURCE_DE, WARN_SOURCE_CH, WARN_SOURCE_AT,
  type WarnFeatureProperties, type WarnSummaryTier, type WarnSourceMeta,
} from './warnings/warnField';
import { warningsSourceFor } from './officialSources';
// Vertrauens-Schleier (ML #1 Klima-MOS): Kreuzschraffur, deren Dichte mit der
// Vorhersage-Unsicherheit wächst (leadWeight × klimatologische Plausibilität).
import { ConfidenceLayer } from './scalar/ConfidenceLayer';
import { buildConfidenceImage, buildPrecipConfidenceImage, buildEnsembleConfidenceImage } from './scalar/confidenceImage';
import { ClimaField } from './ml/climaField';
// Schneefallgrenze (ML #2): Iso-Kontur der Regen/Schnee-Grenze als GeoJSON-Linie.
import { buildSnowField, snowLineOf, type SnowField } from './scalar/snowLine';
import type { ChanceHour } from './precipChance/chanceMapEngine';
// Flow-Nowcast („Weg A"): trainingsfreie Lagrange-Extrapolation — Horn-Schunck-
// Bewegungsfeld aus zwei RADOLAN-Frames, dann den jüngsten Frame advehieren.
// (Intensitätserhaltend; ersetzt den ungeeigneten Demo-CNN-Karten-Layer.)
import { coarsenFrameU8 } from './ml/nowcasterInference';
import { estimateFlowHS, advect, type Flow } from './ml/opticalFlowNowcast';
// Echter Ensemble-Spread für den Vertrauens-Schleier (PoP-Modus): stochastischer
// Lagrange-Nowcast → Member-Übereinstimmung = ehrliche Unsicherheit.
import { advectEnsembleProb } from './ml/flowEnsemble';
import type { QuadCorners } from './scalar/RainLayer';
// MeteoSwiss-Radar rzc (RR) — CH-„jetzt"-Frame; die 0–6h-Vorhersage über CH
// kommt aus ICON-D2 (INCA-Forecast ist nicht offen verfügbar, ICON-CH1 liegt
// auf einem unstrukturierten Gitter — beides nicht raster-nutzbar).
import { fetchRzcLatest, type RadarFrame } from './sources/meteoSwissRadar';
// GeoSphere INCA-Nowcast als Grid — AT-„jetzt..+3h"; danach ICON-D2.
import { fetchIncaGrid, warmIncaMeta, type IncaGrid } from './sources/geosphereIncaGrid';
import { PrecipCompositor, pickCompositeFrames, countryMaskOffMain, zoneMaskOffMain, flowCached, flowOffMain, type CompositeFrame, type CompositePick, type RvPastFrame } from './scalar/precipComposite';
// Phase HD (`audit/radar-hochaufloesung.md`): each country radar on its own 1-km grid behind `?hd=…`; off = byte-identical.
import { radarHdFlagFrom, radarMorphFlagFrom, radarEdgeFlagFrom, radarDisplayMinFrom, applyDisplayMin, radarChStyleFrom, MCH_DISPLAY_MIN_MMH, RADAR_HD_LAYER_IDS, RADAR_MORPH_FACTOR, RADAR_HD_CH_UNKNOWN_LAYER_ID, RADAR_HD_UNKNOWN_RAMP } from './scalar/radarHd';
// Phase NC (`audit/radar-nowcast-dach.md`): CH extrapolation + INCA refined to 5 min, zone masks with a transition band; on by default (E-NC-6), `?nc=0` = before.
import { fetchRzcNowcast, fetchInca5m, type RzcNowcast, type Inca5mGrid } from './sources/radarNowcast';
import { radarNcFlagFrom, RZC_NC_LABEL, INCA_5M_LABEL, RZC_NC_UNKNOWN_WORD } from './sources/radarNowcastImg';
import { radarImgStamp as ncRadarImgStamp } from './sources/radarImg';
// Phase R250 (`audit/radar-250m.md`): the RV analyses on 250-m tiles (DWD HX) or their 500-m overview above the DE 1-km layer, `?hd250=0` = off.
import { RADAR_HD250_OFFERED, radarHd250FlagFrom, HD500_TILE_LIST, hd250TileMesh, hd250TileCorners, hd250TileMask, radarTileWarpN, radarFineView, onRadarHd250Pref, publishRadarHd250Note, radarHd250NoteText, type RadarFineLevel, type RadarHd250Note, type RadarTile } from './scalar/radarHd250';
import { hd250Store, type Hd250TileState } from './scalar/radarHd250Store';
import { HD250_TILE_W, HD250_TILE_H } from './sources/radarHd250';
/** The fine radar tiles come after this long on one measurement; level changes fade this long. set. */
const FINE_SETTLE_MS = 300;
const FINE_FADE_MS = 200;
/** This long after a new RV slot, a change to its time counts as the slot change, not as a move of the time. set. */
const FINE_SLOT_SWAP_MS = 20_000;
const RADAR_OPACITY = 0.85;
const prefersReducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** State of the fine radar picture (500 / 250 m) of one map. */
const freshFine = () => ({
  /** the DE 1-km picture has been drawn — no fine tile is asked for before that */
  drawn: false,
  /** the 1-km layer has a frame */
  km: false,
  /** level by the screen (hysteresis) and what is on screen: level, slot, view */
  level: null as RadarFineLevel | null,
  shown: { level: 1000 as RadarFineLevel, stamp: null as string | null, key: '' },
  /** running cross-fade: from this level, 0 … 1 */
  from: 1000 as RadarFineLevel, fade: 1, raf: 0,
  /** shown time, slot of the last measurement, whether the time stands */
  timeKey: null as string | null, stamp: null as string | null, settled: true, timer: 0,
  /** newest RV slot, the one before, when it changed */
  latest: null as string | null, prevLatest: null as string | null, latestAt: 0,
  /** a fine picture is on its way (load-time line) */
  expect: true, loadTimes: null as LoadTimes | null,
});
import { rvStamp } from './sources/radolanRuns';
import type { RainFrameData, RainMorph } from './scalar/RainLayer';
import { incaWarpMesh, INCA_WARP_N } from './sources/geosphereIncaGeo';
import { rzcWarpMesh, RZC_WARP_N } from './sources/meteoSwissGeo';
// Phase RR: Niederschlags-Profil des Regenradars (reine Tabelle + Zeit-/Komposit-Regeln, headless geprüft).
import { LoadTimes, type LoadPart } from './map/loadTimes';
import { RADAR_PROFILE, radarProfileComposite, profileHourOf, morphStep, lerpValues, lerpValuesWet, type MapProfile } from './map/mapProfile';
import { precipCompositeReady, precipRadarHorizonHours, type PrecipAvailability } from './nowcast/precipSource';
import {
  fetchDachStations,
  fetchDwdStationLive,
  type StationFeatureProps as StationFeatureProperties,
  type StationsFeatureCollection,
} from './sources/dachStations';
import { FeatureRail, type RailFeature } from './nav/featureRail';
// SH2: Teilen-Knopf. Winzig und ohne schwere Importe — Adapter, Ortstabelle und
// Sheet kommen erst beim ersten Klick (dynamischer Import in ShareButton).
import ShareButton from './share/ShareButton';
// Phase DB: Umschalter Dashboard|Karte (klein; das Dashboard selbst ist ein eigener Lazy-Chunk).
import ViewToggle from './dashboard/ViewToggle';
import './MapView.css';
// Command-Deck der Kartenseite (references/*-karte.png): Topbar · Ink-Rail ·
// Layer-Dock · dunkle Bühne · rechtes Panel · Modellseite · Mobile-Bottom-Bar.
// Modellseite + alle Einstiege ausgeblendet (Jan 13.10.: "nicht benötigt, nicht
// laden") — MODEL_SWITCHER_VISIBLE unten. Lazy-Chunk bleibt erreichbar, lädt
// aber nie, solange der Schalter aus ist (kein Eintrittspunkt rendert ihn).
const ModelLibraryOverlay = lazy(() => import('./map/ModelLibraryOverlay'));
import SevenDayForecast from './map/SevenDayForecast';
import { nativeComposition } from './map/ModelSwitcher';
import {
  IcoLayers, IcoGlobe, IcoTrend, IcoSearch, IcoGauge,
  IcoRows, IcoArrowRight, IcoPlay, IcoPause, IcoPlus, IcoMinus,
} from './map/deckIcons';
import { geocodeDACH } from './geocode';
import { LocationSearchSheet, useSearchSheet } from './components/LocationSearchSheet';
import { lzEnabled } from './sources/loadTuning';
import { prefetchNowLayers } from './sources/layerPrefetch';
import type { RepackFamily } from './sources/repackSource';
import './map/mapDeck.css';

function renderStationPopup(p: StationFeatureProperties, loading = false, errorMsg?: string): string {
  const srcLabel =
    p.source === 'dwd_obs' ? 'DWD' :
    p.source === 'tawes'   ? 'GeoSphere TAWES' :
    p.source === 'smn'     ? 'MeteoSwiss SMN' : p.source;
  const stationId = p.dwdStationId ?? p.sourceId ?? '';
  const stationIdPart = stationId ? ` · Station ${stationId}` : '';
  const dirArrow = (d: number) => `<span style="display:inline-block;transform:rotate(${d + 180}deg);">▲</span>`;
  const row = (label: string, value: string | null | undefined) =>
    value == null ? '' : `<div class="sp-row"><span class="sp-l">${label}</span><span class="sp-v">${value}</span></div>`;
  // V-AF-9: a value from obs/v1 that was measured before the station's newest stamp says its own time (no silent mixing).
  const clock = (iso: string | undefined | null): string | null => {
    const ms = iso ? Date.parse(String(iso)) : NaN;
    return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : null;
  };
  const own = (iso: string | undefined | null): string => { const c = clock(iso); return c ? ` <span class="sp-at">· ${c} Uhr</span>` : ''; };
  const t = p.temperature != null ? `${Number(p.temperature).toFixed(1)} °C${own(p.temperatureAt)}` : null;
  const wind = p.windSpeed != null
    ? `${Number(p.windSpeed).toFixed(1)} m/s ${p.windDirection != null ? dirArrow(Number(p.windDirection)) : ''}${own(p.windAt)}`
    : null;
  const precip = p.precipitation != null ? `${Number(p.precipitation).toFixed(2)} mm/h${own(p.precipitationAt)}` : null;
  const cloud = p.cloudCover != null ? `${Math.round(Number(p.cloudCover))} %` : null;
  const body = loading
    ? `<div class="sp-loading">lade Live-Werte…</div>`
    : errorMsg
      ? `<div class="sp-err">⚠ ${escapeHtml(errorMsg)}</div>`
      : (t || wind || precip || cloud
          ? `${row('Temperatur', t)}${row('Wind', wind)}${row('Niederschlag', precip)}${row('Bewölkung', cloud)}`
          : `<div class="sp-loading">keine aktuellen Werte verfügbar</div>`);
  const measuredAt = clock(p.obsAt ?? null);
  const stamp = loading || errorMsg ? '' : `<div class="sp-stamp">${measuredAt ? `Messung ${measuredAt} Uhr · ` : ''}Aktualisiert · live abgerufen</div>`;
  return `
    <div class="sp">
      <div class="sp-name">${escapeHtml(p.name || srcLabel)}</div>
      <div class="sp-meta">${escapeHtml(srcLabel)}${stationIdPart} · ${p.elevation} m ü. NN</div>
      ${body}
      ${stamp}
    </div>`;
}
// Zellen-Steckbrief + Z2-Sprites: seit RL1 in `src/radar/cellLayers.ts` (geteilt mit dem Regenradar).

/**
 * Steckbrief einer Hagelzelle (DE, KONRAD3D). Wortwahl nach D-19: „Radar erkennt
 * Hagel", „Hinweis auf Großhagel" — nie „es hagelt", nie Warnsprache.
 */
function renderHailPopup(p: HailCellProperties): string {
  const row = (label: string, value: string | null) =>
    value == null ? '' : `<div class="sp-row"><span class="sp-l">${label}</span><span class="sp-v">${value}</span></div>`;
  const km2 = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) && v > 0 ? `${Math.round(v)} km²` : null;
  const top = p.echoTopHail != null && Number.isFinite(p.echoTopHail)
    ? `${(Math.round(p.echoTopHail / 100) / 10).toFixed(1).replace('.', ',')} km` : null;
  const dbz = p.dbzMax != null && Number.isFinite(p.dbzMax) ? `${Math.round(p.dbzMax)} dBZ` : null;
  const stamp = p.refMs != null && Number.isFinite(p.refMs)
    ? `Messzeit ${new Date(p.refMs).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr` : '';
  return `
    <div class="sp">
      <div class="sp-name">${escapeHtml(p.headline ?? `Zelle ${p.id}`)}</div>
      <div class="sp-meta">DWD KONRAD3D · Radarerkennung, keine Bodenmeldung</div>
      ${row('Hagelfläche', km2(p.areaHail))}
      ${row('davon Großhagel', km2(p.areaLargeHail))}
      ${row('Hagel-Obergrenze', top)}
      ${row('Radarintensität', dbz)}
      <div class="sp-stamp">${stamp}${stamp ? ' · ' : ''}kein amtliches Warnprodukt — maßgeblich sind die DWD-Warnungen</div>
    </div>`;
}
/**
 * Steckbrief der amtlichen Warnungen an einem Kartenpunkt (Phase W1).
 *
 * Anders als alle übrigen Popups formuliert dieser **nichts** selbst: Überschrift,
 * Beschreibung und Handlungshinweis stehen wortwörtlich so da, wie der DWD sie
 * ausgegeben hat (`audit/wetterwarnungen.md` §0/§7.1). Ergänzt werden nur
 * Metadaten, die die Meldung selbst mitbringt — Gültigkeit, Höhenband, Gebiet,
 * ausgebende Stelle, Lizenz.
 *
 * `props` enthält ALLE Warnungen am Klickpunkt (höchste Stufe zuerst); eine
 * verdeckte Warnung wäre ein Ehrlichkeitsdefekt (§5.5).
 */
function renderWarnPopup(props: WarnFeatureProperties[]): string {
  const block = (p: WarnFeatureProperties) => {
    const row = (label: string, value: string) =>
      !value ? '' : `<div class="sp-row"><span class="sp-l">${label}</span><span class="sp-v">${escapeHtml(value)}</span></div>`;
    const para = (text: string) =>
      !text ? '' : `<div class="sp-row" style="display:block;line-height:1.4;">${escapeHtml(text).replace(/\n+/g, '<br>')}</div>`;
    return `
      <div class="sp-warn-item">
        <div class="sp-name" style="display:flex;align-items:center;gap:6px;">
          <i style="flex:0 0 auto;width:10px;height:10px;border-radius:2px;background:${escapeHtml(p.color)};border:1px solid rgba(0,0,0,.35);"></i>
          ${escapeHtml(p.headline)}
        </div>
        <div class="sp-meta">${escapeHtml(p.areaDesc)} · ${escapeHtml(p.severityLabel)} · ${escapeHtml(p.senderName)}</div>
        ${row('Gültig', p.validity)}
        ${p.heightNote ? row('Höhe', p.heightNote) : ''}
        ${row('Details', p.details)}
        ${para(p.description)}
        ${para(p.instruction)}
        ${p.languageNote ? `<div class="sp-row" style="display:block;opacity:.8;">${escapeHtml(p.languageNote)}</div>` : ''}
      </div>`;
  };
  const stand = props[0]?.sentMs != null
    ? `Ausgegeben ${new Date(props[0].sentMs as number).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr · `
    : '';
  const license = props.find((p) => p.license)?.license ?? '';
  // Wer gewarnt hat, steht an der Meldung — nicht als feste Zeile. Am selben
  // Klickpunkt können (an der Grenze) Meldungen zweier Dienste liegen.
  const issuers = [...new Set(props.map((p) => p.issuer))];
  const who = issuers.length === 1
    ? `amtliche Warnung — ${escapeHtml(issuers[0])}, Text unverändert übernommen`
    : `amtliche Warnungen — ${escapeHtml(issuers.join(' und '))}, Texte unverändert übernommen`;
  // Die Schweizer Flächenfarbe ist aus der amtlichen Stufe ABGELEITET (der Feed
  // führt kein AREA_COLOR). Das gehört an die Fläche, nicht in eine Fußnote.
  const derived = props.some((p) => p.colorOrigin === 'derived')
    ? ' · Farbe aus der amtlichen Gefahrenstufe abgeleitet'
    : '';
  return `
    <div class="sp sp-warn">
      ${props.map(block).join('<div class="sp-warn-sep"></div>')}
      <div class="sp-stamp">${stand}${who}${derived}${
        license ? ` · ${escapeHtml(license)}` : ''}</div>
    </div>`;
}
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;');
}

const FORECAST_REFRESH_MS = 60 * 60 * 1000; // refresh forecast hourly
const FORECAST_HOURS = 24;

/**
 * TESTMODUS „Nur-Jetzt-Start" (Jans Vorgabe, 2026-07-23): Beim Start der
 * Kartenseite laden AUSSCHLIESSLICH die Jetzt-Frames von Wind + Temperatur —
 * kein Fusion-/MOSMIX-Forecast, keine Zukunftsstunden (→ kein Zeit-Deck),
 * kein Punktforecast-/7-Tage-Abruf. Layer, die der Nutzer danach aktiviert,
 * laden weiterhin normal. Eingebetteter Modus (Event-Tagesablauf) ist
 * ausgenommen. Abschaltbar per `?startnow=0` (Flag-Konvention wie `fusion2d`).
 *
 * Vorhersagefenster (2026-07-23, Jans Folge-Vorgabe): Der Slider ist wieder
 * eingeblendet und deckt „jetzt" … `NOWONLY_AHEAD_H` Stunden ab. Die
 * Forecast-Frames werden NICHT eager geladen, sondern erst wenn der Nutzer den
 * Slider bewegt — und dann nur für die aktuell aktiven Grid-Layer.
 */
const NOWONLY_AHEAD_H = 2;
/** Obergrenze des Zeit-Sliders der Wetterkarte in Stunden ab jetzt. */
/** The surface of the weather map (`audit/wetterkarte-neu.md`); its own chunk, the map underneath is this component. */
const WkShell = lazy(() => import('./map/wk/WkShell'));
/** A wanted product that does not reach the end of the slider is asked for again, but not more often than this. */
const WK_RETRY_MS = 5 * 60_000;
const MAP_SLIDER_MAX_H = 2;

const START_NOW_ONLY = (() => {
  try {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('startnow');
      if (q === '0' || q === 'off') return false;
    }
  } catch { /* SSR → Default */ }
  return true;
})();
// Modell-Switcher (Phase 3, docs/model-switcher-gate0.md): auf Jans Wort
// (13.10.) in allen Ansichten unsichtbar — Rail-Button, Quellen-Pille, Land-
// Tabs/Menü, Mobile-Modellpille, "Modelle"-Link/Chip/Tab bleiben im Code
// (Funktionserhalt), rendern aber nicht mehr. Der Overlay-Chunk lädt dadurch
// beim Start nie mit (ModelLibraryOverlay oben ist ein Lazy-Import).
const MODEL_SWITCHER_VISIBLE = false;
// Same dark OpenFreeMap basemap as Autobahnwetter (`RoadMap.tsx`) — overview/forecast map AND the radar
// profile (Regenradar) now share it (Jans Auftrag 12./13.10.); since Phase BK also the Brandkarte (`map/weatherBasemap.ts`).
const BASEMAP_STYLE = WEATHER_BASEMAP_STYLE;
const COUNTRY_MASK_SOURCE_ID = 'country-mask';
const COUNTRY_MASK_LAYER_ID = 'country-mask-fill';
const SAT_SOURCE_ID = 'satellite';
const SAT_LAYER_ID = 'satellite-layer';
const LIGHTNING_SOURCE_ID = 'lightning';
const LIGHTNING_LAYER_ID = 'lightning-layer';
const STATIONS_SOURCE_ID = 'dach-stations';
const STATIONS_LAYER_ID = 'dach-stations-layer';
/** Empty layer that keeps a weather layer's place in the stack until the layer is needed (`ensureLazyLayers`). */
const lazySlotId = (layerId: string) => `${layerId}:slot`;
/** Layers that fill the map, in the order the start cover asks for them (`coverDataReady`): the first one that is on. */
const COVER_FIELD_LAYERS: readonly LayerKey[] = ['nowcast', 'temp', 'wind', 'gust', 'clouds', 'thunder', 'lightningfc', 'snow', 'rotation', 'flownowcast', 'poprob', 'warnings'];
// Durchgehender Niederschlags-Layer (WebGL RainLayer): 0–2 h RADOLAN-RV,
// ab +2 h ICON-D2. Frame-Wechsel per Textur-Tausch (kein PNG).
const NOWCAST_LAYER_ID = 'precip-rain-layer';
// Vertrauens-Schleier-Layer (ML #1) — liegt über den Datenschichten, unter den
// Beschriftungen; Schraffurdichte ∝ Vorhersage-Unsicherheit.
const CONFIDENCE_LAYER_ID = 'confidence-hatch';
// Schneefallgrenze (ML #2) — native GeoJSON-Linie (Casing + Hauptlinie).
const SNOWLINE_SOURCE_ID = 'snowline';
const SNOWLINE_CASING_ID = 'snowline-casing';
const SNOWLINE_LAYER_ID = 'snowline-line';
// Zellbahnen (Phase Z1/Z2, E3) — Layer-IDs, Schwellen, Farbe und Sprites liegen seit RL1
// in `src/radar/cellLayers.ts` (EINE Definition für Wetterkarte und Regenradar).
// Hagel (Phase HA1, `audit/hagel.md`) — zwei belegte Quellen, bewusst getrennt
// gehalten und nie ineinander interpoliert (D-04):
//   CH: MeteoSchweiz MESHS (mm) / POH (0…1) als MapLibre-`image`-Source. Die
//       Source nimmt vier Eckkoordinaten und warpt selbst — das `somerc`-Gitter
//       ist ein Trapez in lon/lat, eine achsparallele Box läge zweistellige km
//       daneben. Zugleich bleibt so die Shader-/WebGL-STOPP-Zone unberührt.
//   DE: KONRAD3D-Zellen mit `hail_flag > 0` als GeoJSON-Fläche.
const HAIL_CH_SOURCE_ID = 'hail-ch';
const HAIL_CH_LAYER_ID = 'hail-ch-raster';
const HAIL_DE_SOURCE_ID = 'hail-de-cells';
const HAIL_DE_FILL_ID = 'hail-de-fill';
const HAIL_DE_LINE_ID = 'hail-de-line';
const HAIL_DE_DOT_ID = 'hail-de-dot';
/** Alle Hagel-Layer in Zeichenreihenfolge (unten → oben). */
const HAIL_LAYER_IDS = [HAIL_CH_LAYER_ID, HAIL_DE_FILL_ID, HAIL_DE_LINE_ID, HAIL_DE_DOT_ID] as const;
/** Abrufabstand (ms) — beide Quellen publizieren im 5-Minuten-Takt. */
const HAIL_POLL_MS = 5 * 60_000;
/** Umschalter der CH-Produkte (analog SAT_PRODUCT / SNOW_MODES). */
const HAIL_PRODUCTS: HailProduct[] = ['meshs', 'poh'];
const HAIL_PRODUCT_LABELS: Record<HailProduct, string> = {
  meshs: 'Korngröße',
  poh: 'Chance',
};
const HAIL_PRODUCT_FULL_LABELS: Record<HailProduct, string> = {
  meshs: 'MESHS — maximal erwartete Hagelkorngröße (cm), MeteoSchweiz, nur CH',
  poh: 'POH — Hagelwahrscheinlichkeit (%), MeteoSchweiz, nur CH',
};
/** DE-Zellfarbe: Stufe 1 = Hagel (Eisblau), Stufe 2 / Großhagel = Violett. */
const HAIL_CELL_COLOR: ExpressionSpecification = [
  'case', ['>=', ['coalesce', ['get', 'flag'], 1], 2], '#8c2d78', '#3f8fb5',
];
// Amtliche Wetterwarnungen (Phase W1, `audit/wetterwarnungen.md`) — DWD CAP 1.2,
// Landkreis-Vollstand. Zwei native GeoJSON-Layer: Fläche + Umriss. Die Farbe
// kommt AUS DER MELDUNG (`AREA_COLOR`), nicht aus einer eigenen Palette; deshalb
// steht hier keine Farbrampe, sondern nur `['get','color']`.
const WARN_SOURCE_ID = 'dwd-warnings';
const WARN_FILL_ID = 'dwd-warnings-fill';
const WARN_LINE_ID = 'dwd-warnings-line';
/** Zeichenreihenfolge (unten → oben). */
const WARN_LAYER_IDS = [WARN_FILL_ID, WARN_LINE_ID] as const;
/** Abrufabstand (ms). Der Vollstand wird alle ~5 min neu geschrieben; ~110 KB. */
const WARN_POLL_MS = 5 * 60_000;
// Flow-Nowcast — eigener RainLayer für die advehierten Radar-Frames.
const FLOW_NOWCAST_LAYER_ID = 'flow-nowcast-layer';
/** RADOLAN ~1100×1200 → ~140×150 für Flussschätzung + Advektion. */
const FLOW_FACTOR = 8;
/** Zeitabstand der beiden Eingabe-Frames (RADOLAN-RV-Schritt), Minuten. */
const FLOW_INTERVAL_MIN = 5;
// Regenwahrscheinlichkeit (PoP) — kalibriertes Ensemble-Produkt als ScalarLayer.
const POP_LAYER_ID = 'pop-layer';
// Gewitterpotenzial (Feature F1) — fusionierter CAPE×CIN×LPI-Index als ScalarLayer.
const THUNDER_LAYER_ID = 'thunder-potential';
/** Wahrscheinlichkeits-Farbrampe (t = PoP 0..1): hellblau → blau → violett.
 *  Alpha im Verlauf eingebacken (RainLayer hat kein visRange): < ~4 % transparent,
 *  Einblendung bis ~25 %, darüber voll (× layer-opacity). Ersetzt die frühere
 *  ScalarLayer-visRange {0.05, 0.25}. */
const popRamp: Record<number, string> = {
  0.0:  'rgba(190,214,255,0)',
  0.04: 'rgba(185,210,255,0)',
  0.12: 'rgba(150,190,252,0.55)',
  0.25: 'rgba(122,170,250,1)',
  0.5:  'rgba(74,120,228,1)',
  0.75: 'rgba(112,70,198,1)',
  1.0:  'rgba(86,28,138,1)',
};
/** Windböen-Farbrampe (0..1 ≙ 0..40 m/s): ruhig grünlich → Amber → Terrakotta →
 *  Magenta/Violett für Sturm/Orkan. Schwellen grob an Beaufort orientiert
 *  (~17 m/s Sturmböe Bft 8, ~25 m/s Bft 10, ~33 m/s Bft 12). */
const gustRamp: Record<number, string> = {
  0.0:    'rgb(214,226,224)', // 0 m/s, ruhig
  0.125:  'rgb(150,200,162)', // 5 m/s
  0.25:   'rgb(120,190,120)', // 10 m/s
  0.35:   'rgb(214,204,120)', // 14 m/s
  0.425:  'rgb(224,168,92)',  // 17 m/s — Sturmböe (Bft 8)
  0.525:  'rgb(214,110,70)',  // 21 m/s — Bft 9
  0.625:  'rgb(190,58,58)',   // 25 m/s — schwere Sturmböe (Bft 10)
  0.75:   'rgb(150,50,110)',  // 30 m/s — Bft 11
  0.875:  'rgb(110,50,130)',  // 35 m/s — orkanartig
  1.0:    'rgb(70,40,110)',   // 40 m/s — Orkan (Bft 12)
};
/** Gewitterpotenzial-Farbrampe (Feature F1; t = Score/100 = 0..100). Fünfstufig
 *  nach `thunderLevelOf`: unterhalb ~Score 8 transparent (keine Lage nicht
 *  einfärben — via `visRange`), dann Gelb (gering) → Amber (erhöht) → Orange
 *  (deutlich) → Rot (hoch) → Magenta (extrem). Stützpunkte = Stufenschwellen
 *  8/30/55/78/100 auf der 0..1-Achse. */
const thunderRamp: Record<number, string> = {
  0.0:  'rgb(247,236,140)', // Score 0 — (durch visRange ausgeblendet)
  0.08: 'rgb(247,224,88)',  // Score 8  — gering (Gelb)
  0.30: 'rgb(245,182,66)',  // Score 30 — erhöht (Amber)
  0.55: 'rgb(238,124,44)',  // Score 55 — deutlich (Orange)
  0.78: 'rgb(206,52,52)',   // Score 78 — hoch (Rot)
  1.0:  'rgb(150,30,110)',  // Score 100 — extrem (Magenta)
};
// Blitz-Vorhersage (Feature F2) — ICON-D2 lpi_max als Blitz-RISIKO-Raster (0–12 h).
const LIGHTNINGFC_LAYER_ID = 'lightning-forecast';
/** Blitz-Vorhersage-Farbrampe (Feature F2; t = lpi/LPI_VMAX = 0..30 J/kg).
 *  Fünfstufig nach `lpiLevelOf`: transparent unter ~1 J/kg (ruhige Zellen nicht
 *  einfärben — via `visRange`), dann Gelb (gering) → Amber (erhöht) → Rot-Orange
 *  (hoch) → Magenta (sehr hoch) → Elektrik-Violett (extrem). BEWUSST violett-
 *  forciert und damit klar getrennt (a) vom gemessenen „Blitze"-Layer (Satellit,
 *  amber) und (b) — bei Überlappung — von der Gewitter-Rampe (endet
 *  magenta 150,30,110), damit Beobachtung vs. Prognose vs. Fusion optisch
 *  unterscheidbar bleiben. Stützpunkte = J/kg-Bänder 1/3/8/15/30 auf der
 *  0..1-Achse (÷30). */
const lpiRamp: Record<number, string> = {
  0.0:   'rgba(255,238,120,0)', // 0 J/kg — (durch visRange ausgeblendet)
  0.033: 'rgb(255,238,120)',    // 1 J/kg  — gering (Gelb)
  0.10:  'rgb(255,176,48)',     // 3 J/kg  — erhöht (Amber)
  0.267: 'rgb(240,86,60)',      // 8 J/kg  — hoch (Rot-Orange)
  0.5:   'rgb(214,40,120)',     // 15 J/kg — sehr hoch (Magenta)
  1.0:   'rgb(150,40,200)',     // 30 J/kg — extrem (Elektrik-Violett)
};
// Schnee (Feature F4) — ICON-D2 Schneemenge als Fläche (cm) in zwei Modi:
// „Schneedecke" (h_snow, instantan, t+0) und „Neuschnee" (snow_gsp+snow_con →
// SWE→cm, akkumuliert, minStepHours=1). Schnee-Palette (snowRamp), klar von der
// Regen-Palette getrennt. NICHT die Schneegrenzen-Linie (das ist `snowline`).
// Standardmäßig inaktiv, lazy geladen; Modus-Wechsel lädt das andere Feld lazy nach.
const SNOW_LAYER_ID = 'snow-amount';
/** Sichtbarkeits-Fade (t = cm/VMAX) je Modus: < ~1 cm transparent, „kein Schnee"
 *  nicht einfärben. Schneedecke VMAX 150 cm → 1 cm ≈ t 0,007; Neuschnee VMAX 50 cm
 *  → 1 cm = t 0,02. Wird beim Daten-Setzen modusabhängig gesetzt. */
const SNOW_VIS_RANGE: Record<SnowMode, { start: number; end: number }> = {
  depth: { start: 0.007, end: 0.02 },
  fresh: { start: 0.02, end: 0.05 },
};
// Rotationspotenzial (Feature F5) — ICON-D2 uh_max×uh_max_low×sdi_2, geglättet zu
// einem 0–100-VERDACHTS-Score für rotierende Aufwinde/Superzellen. EXPERTEN-Layer,
// Modell-Verdacht (kein Warnprodukt, §0). Eigene, NÜCHTERNE Violett/Indigo-Palette,
// bewusst DESATURIERT — klar getrennt von Regen/Radar, von der Gewitter-Rampe
// (endet Magenta 150,30,110) und der neonhaften Blitzprognose-Rampe (Elektrik-
// Violett 150,40,200). Standardmäßig inaktiv, lazy geladen.
const ROTATION_LAYER_ID = 'rotation-potential';
/** Rotationspotenzial-Farbrampe (Feature F5; t = Score/100 = 0..100). Stufen nach
 *  `levelOf`: unter ~Score 20 transparent (großzügige Aktivierungsschwelle, §0.4 —
 *  lieber Under- als Over-Paint), dann gedämpftes Lavendel (gering) → staubiges
 *  Violett (erhöht) → Pflaume (deutlich) → tiefes Indigo (hoch) → fast-schwarzes
 *  Purpur (extrem). Sober, nicht reißerisch. Stützpunkte = Stufenschwellen
 *  20/40/60/80/100 auf der 0..1-Achse. */
const rotationRamp: Record<number, string> = {
  0.0:  'rgba(150,140,175,0)', // Score 0 — (durch visRange ausgeblendet)
  0.20: 'rgba(158,148,180,0.55)', // Score 20 — gering (gedämpftes Lavendel)
  0.40: 'rgb(130,112,168)',   // Score 40 — erhöht (staubiges Violett)
  0.60: 'rgb(104,80,148)',    // Score 60 — deutlich (Pflaume)
  0.80: 'rgb(78,52,116)',     // Score 80 — hoch (tiefes Indigo)
  1.0:  'rgb(52,32,80)',      // Score 100 — extrem (fast-schwarzes Purpur)
};
// Radar-/Nowcast-Horizonte je Land (DE 2 h · AT 3 h · CH 0,5 h) leben jetzt zentral
// in src/nowcast/precipSource.ts (RADAR_HORIZON_H) und src/scalar/precipComposite.ts.

// `LayerKey` wohnt seit Phase WB1 in `src/map/layerTypes.ts` (reine Verschiebung,
// Werte und Reihenfolge unverändert). Der Re-Export hält alle bestehenden
// Importpfade gültig — `App.tsx`, `mapState.ts`, `event/EventResult.tsx`,
// `components/LayerIcon.tsx`, `components/LayerInfoPanel.tsx` importieren
// weiterhin aus `MapView`. Begründung: `audit/waldbrand-geruest.md` §2.
// Der Import daneben ist nötig, weil ein reiner `export … from` den Namen NICHT
// in den lokalen Scope holt — und diese Datei benutzt `LayerKey` selbst.
export type { LayerKey };

/** Features, zu denen die Deck-Rail/Bottom-Bar navigiert (App.tsx → onOpenFeature). */
// Seit die Kartenseite die gemeinsame FeatureRail nutzt, kann sie zu ALLEN
// Werkzeugen navigieren — nicht mehr nur zu Nowcast/Forecast/Event.
export type MapDeckFeature = RailFeature;

/** Router (RT1): Kamera der Karte — Mitte + Zoom (Query `lat`/`lon`/`z`). */
export interface MapCameraView { lat: number; lon: number; zoom: number }
/** Router (RT1): Startwerte des Modell-Switchers aus der Query (`land`, `modell`, `mode`, `radar`). */
export interface MapModelInit { country?: Country | null; model?: string | null; point?: ModelSource; radar?: boolean }

/** Query-Werte über die BESTEHENDEN Reducer anwenden (Whitelist-gated, ungültige Werte verfallen still). */
function applyModelSourceInit(s: ModelSourceState, init?: MapModelInit | null): ModelSourceState {
  if (!init) return s;
  let n = s;
  if (init.country) n = setActiveCountry(n, init.country);
  if (init.model && isWhitelisted(init.model)) n = setCountryModel(n, n.country, init.model);
  else if (init.model === null) n = clearCountryModel(n, n.country);
  if (init.point) n = setPointSource(n, init.point);
  if (typeof init.radar === 'boolean') n = setRadar(n, init.radar);
  return n;
}

interface Props {
  location: Location;
  onBack?: () => void;
  /** Rail-/Bottom-Bar-Navigation zu anderen Werkzeugen (App.tsx-View-Routing). */
  onOpenFeature?: (id: MapDeckFeature) => void;
  /** Ortssuche im Deck-Kopf: gewählten Ort als neue Karten-Location setzen. */
  onSelectLocation?: (l: Location) => void;
  /** Eingebetteter Modus (z. B. in der Event-Ergebnisseite): füllt den
   *  Container statt Vollbild, blendet die Vollbild-Chrome (Zurück, Modell-Rail,
   *  Punktforecast-Panel, Wind-/Sat-Schalter) aus, zentriert auf den Ort. */
  embedded?: boolean;
  /** Initial aktive Layer (Default: nur Wind). */
  initialActive?: LayerKey[];
  /** Initiale Slider-Stunde ab jetzt (Default 0 = jetzt). */
  initialHour?: number;
  /** Eingebettet: Slider auf das Eventfenster eines Tages begrenzen
   *  ([Start-, End-Offset in Stunden ab jetzt]) + Play-Button für den Tagesablauf. */
  embedHourRange?: [number, number];
  /** Eingebettet: aktiver Layer wird von außen gesteuert (Tab-Umschalter statt
   *  interner Icon-Sidebar). */
  embeddedLayer?: LayerKey;
  /** Übersichts-Modus (Kachel „2D-Karte" ohne gewählten Ort): kein Orts-Marker,
   *  kein Punktforecast-Panel — nur die DACH-Karte mit den Wetter-Layern. */
  overview?: boolean;
  // --- Router (Phase RT1) — alle additiv, MapView bleibt router-agnostisch ---------
  /** Extern gesteuertes Layer-Set (URL). Wird nur gespiegelt, wenn es sich vom
   *  internen Set unterscheidet (Muster `embeddedLayer`) — schleifenfrei. */
  routeLayers?: readonly LayerKey[];
  /** Nutzer hat Layer umgeschaltet: neues Set + der eingeschaltete Layer (null = ausgeschaltet). */
  onLayersChange?: (layers: LayerKey[], added: LayerKey | null) => void;
  /** Slider-Stunde von außen (nur Zurück/Vorwärts); undefined = nicht steuern. */
  routeHour?: number;
  /**
   * Gemeldete Slider-Stunde. `reason: 'clamped'` heißt: die Karte konnte die
   * verlangte Stunde nicht halten (der Horizont trägt sie nicht) und hat auf
   * das Ende gekürzt — der Aufrufer kann das dem Empfänger sagen (V-SH-13).
   */
  onHourChange?: (hour: number, reason?: 'clamped') => void;
  /** Startkamera (überstimmt DACH-Fit/Default); danach führt die Karte. */
  initialView?: MapCameraView | null;
  onViewChange?: (view: MapCameraView) => void;
  initialModelSource?: MapModelInit | null;
  /** Modellquelle von außen (nur Zurück/Vorwärts). */
  routeModelSource?: MapModelInit;
  onModelSourceChange?: (state: ModelSourceState) => void;
  // --- Phase DB (audit/dashboard.md) — additiv; ohne beide Props exakt wie vorher ----------
  /** Die Karte liegt hinter dem Dashboard: unsichtbar und inert (Größe bleibt, kein Resize), Wind-Loop angehalten,
   *  Wiedergabe gestoppt. Die Instanz bleibt stehen (E-DB-5). */
  suspended?: boolean;
  /** Umschalter Dashboard|Karte in Topbar bzw. mobiler Schwebeleiste zeigen (E-DB-2); Klick auf „Dashboard". */
  onOpenDashboard?: () => void;
  // --- Phase RR (audit/regenradar-datenangleich.md §4) — additiv; ohne `profile` exakt wie vorher ------------------
  /** Niederschlags-Profil des Regenradars (`src/map/mapProfile.ts`): nur die Karte, keine Chrome; Layer über
   *  `routeLayers`/`initialActive`, Zeit über `timeMs`. */
  profile?: MapProfile;
  /** Profil: absolute Gültigkeitszeit (ms) — führt statt des Sliders (Schnee, Schneefallgrenze, Zellen-Horizont). */
  timeMs?: number;
  /** Profil: Frame-Morph des Niederschlags — die zwei benachbarten Radarzeiten und der Anteil dazwischen (RR-c). */
  timeBracket?: { aMs: number; bMs: number; frac: number } | null;
  /** Profil: gemessene Analysen des Rückblicks aus dem Radar-Stack des Decks (RV: DE1200, rzc: Sitzungs-Cache). */
  radarPast?: { rv?: ReadonlyArray<RvPastFrame> | null; rzc?: ReadonlyArray<RadarFrame> | null } | null;
  /** Profil: Schnee-Modus von außen (Deck-Umschalter Decke | Neuschnee). */
  profileSnowMode?: SnowMode;
  /** Profil: Klick oder Marker-Zug → Punkt des Punkt-Streifens. */
  onPointPick?: (lat: number, lon: number) => void;
  /** Profil: Zeiger über der Karte; `null` = verlassen. */
  onPointHover?: (pos: { lat: number; lon: number } | null) => void;
  /** Profil: MapLibre-Instanz nach außen (Zoom-Knöpfe des Decks); `null` beim Abbau. */
  onMapReady?: (map: MapLibreMap | null) => void;
  /** Profil: `true`, sobald jeder eingeschaltete Layer einmal gemeldet hat (Daten oder Fehler; spätestens nach 8 s) — der Startlader der Seite wartet darauf. */
  onDataReady?: (ready: boolean) => void;
  /** Phase RB (`audit/regenbeginn-spanne.md`, an, `?rb=0` aus): kleines Label am Ortsmarker („Regen 14:05–14:20"). Nur im
   *  Profil; ohne Prop (oder `null`) kein Element — der Marker exakt wie vorher. */
  profileMarkerLabel?: string | null;
  /** Phase ZO (V-ZO-4, `audit/zell-orte.md`): die Zelle, die der Satz zum Ort nennt (Regel E-ZO-1), wird auf der Karte
   *  hervorgehoben — `null` = keine. Nur im Profil; ohne Prop (`undefined`) rechnet die Karte wie vorher mit S-Z2-3a. */
  profileAffectsCellId?: number | null;
  /** Phase ZT (`audit/zelltuerme-3d.md`, on; `?z3d=0` off): the HD frames (native grid per country) of the shown time, for the
   *  radar picture on the relief of the 3D stage. Only in the profile with HD on; without the prop nothing is reported. */
  onProfileRadarPick?: (pick: ProfileRadarPick) => void;
}

/** Phase ZT: HD frames of one validity time, per country on its native grid (null = no frame of that country). */
export interface ProfileRadarPick {
  timeMs: number;
  DE: { values: Uint8Array; values2?: Uint8Array; width: number; height: number; corners: QuadCorners } | null;
  AT: { values: Uint8Array; values2?: Uint8Array; width: number; height: number; corners: QuadCorners } | null;
  CH: { values: Uint8Array; values2?: Uint8Array; width: number; height: number; corners: QuadCorners } | null;
}

// Layer-Katalog (SEO/GEO 2026, E1): Label + Tooltip je Layer stehen seit E1 in
// `src/map/layerCatalog.ts` — EINE Quelle für Dock, Sub-Routen-Shells und den
// gerenderten Seiteninhalt. Reihenfolge = `LAYER_OPTION_ORDER` (Bestand).
const LAYER_OPTIONS: { key: LayerKey; label: string; title: string }[] = LAYER_OPTION_ORDER.map((key) => ({
  key, label: LAYER_CATALOG[key].label, title: LAYER_CATALOG[key].title,
}));

// Aktives Per-Land-Modell (ModelId) → Grid-Isolation (ModelChoice) für loadFusedForecast.
// Nur engine-gerasterte Modelle; alles andere fällt auf 'fusion' (nur Temp-Fallback,
// nicht gerendert solange fusionFor=false) bzw. den nativen Pfad zurück.
const MODEL_ID_TO_CHOICE: Partial<Record<ModelId, ModelChoice>> = {
  'arome-at': 'arome', inca: 'inca',
  'icon-ch1-eps': 'icon-ch1-eps', 'icon-ch2-eps': 'icon-ch2-eps', 'arome-fr': 'arome-fr',
  gfs: 'gfs', ifs: 'ifs', aifs: 'aifs', 'aifs-ens': 'aifs-ens',
  aicon: 'aicon', arpege: 'arpege',
};

/** JS-Pendant zur Mobile-Media-Query in MapView.css — MUSS deckungsgleich
 *  bleiben, sonst weichen Render-Ort (JSX) und Darstellung (CSS) voneinander
 *  ab (z. B. Landscape 844×390). Steuert nur den Render-Ort des Punkt-
 *  Forecasts (Desktop-Panel vs. „Vorhersage"-Segment im Sheet). */
const MOBILE_MAP_MEDIA_QUERY = '(max-width: 767px), (max-width: 1439px) and (pointer: coarse), (max-height: 430px) and (orientation: landscape)';

const SAT_PRODUCT_LABELS: Record<SatelliteProduct, string> = {
  eu_rgb: 'EU',
  world_ir: 'Welt',
};
const SAT_PRODUCT_FULL_LABELS: Record<SatelliteProduct, string> = {
  eu_rgb: 'Europa RGB / IR',
  world_ir: 'Welt IR',
};

// Schnee-Modus-Umschalter (Feature F4) — analog SAT_PRODUCT: kurzer Chip-Text +
// voller Titel. „Schneedecke" = aktuelle Höhe (h_snow, t+0), „Neuschnee" = Zuwachs
// (snow_gsp akkumuliert, minStepHours=1).
const SNOW_MODES: SnowMode[] = ['depth', 'fresh'];
/** HD-4: two consecutive radar frames of one country whose motion field the morph needs. */
interface FlowPair { a: Uint8Array; b: Uint8Array; w: number; h: number; c: 'DE' | 'AT' | 'CH'; aMs: number; bMs: number }
/** Motion fields computed ahead while the time stands still. set. */
const FLOW_IDLE_PAIRS = 6;
/** The time counts as moving (playing, dragging) this long after its last change. set. */
const FLOW_MOVING_MS = 1500;
const SNOW_MODE_LABELS: Record<SnowMode, string> = {
  depth: 'Decke',
  fresh: 'Neuschnee',
};
const SNOW_MODE_FULL_LABELS: Record<SnowMode, string> = {
  depth: 'Schneedecke — aktuelle Schneehöhe (h_snow)',
  fresh: 'Neuschnee — Zuwachs über das Vorhersagefenster (snow_gsp)',
};

// Temperature spans -20°C..+40°C in the color ramp
const TEMP_RANGE = { min: -20, max: 40 };

// Precipitation ramp — color values keyed on normalised intensity (0..1
// against precipitationRange.max = 10 mm/h). Empirically most ICON-EU /
// MOSMIX forecasts deliver 0-2 mm/h in DACH (anything > 5 mm/h is a real
// downpour), so we COMPRESS the colorful part of the ramp into 0..0.3
// normalised (= 0..3 mm/h). Heavier rain past 3 mm/h still escalates but
// the most "real-world" precip already shows up in green / yellow rather
// than getting stuck in pale blue.
const precipRamp: Record<number, string> = {
  0.0:   'rgba(180, 220, 250, 0.0)',  // 0 mm/h — transparent
  0.01:  'rgb(180, 220, 250)',        // 0.1 mm/h drizzle — pale blue
  0.05:  'rgb(95, 175, 235)',         // 0.5 mm/h light rain — medium blue
  0.1:   'rgb(45, 130, 215)',         // 1 mm/h moderate rain — deep blue
  0.2:   'rgb(60, 195, 130)',         // 2 mm/h — green
  0.3:   'rgb(245, 200, 50)',         // 3 mm/h — amber
  0.5:   'rgb(235, 110, 55)',         // 5 mm/h heavy — orange
  0.75:  'rgb(200, 50, 50)',          // 7.5 mm/h very heavy — red
  1.0:   'rgb(170, 50, 130)',         // 10 mm/h extreme — purple
};

export default function MapView({
  location, onBack, onOpenFeature, onSelectLocation, embedded = false, initialActive, initialHour, embedHourRange, embeddedLayer, overview = false,
  routeLayers, onLayersChange, routeHour, onHourChange, initialView, onViewChange, initialModelSource, routeModelSource, onModelSourceChange,
  suspended = false, onOpenDashboard,
  profile, timeMs, timeBracket, radarPast, profileSnowMode, onPointPick, onPointHover, onMapReady, onDataReady, profileMarkerLabel, profileAffectsCellId,
  onProfileRadarPick,
}: Props) {
  // Phase ZT: last reported HD pick (re-sent when a listener appears later, e.g. the 3D stage opens after the slider moved).
  const radarPickCbRef = useRef(onProfileRadarPick);
  radarPickCbRef.current = onProfileRadarPick;
  const lastRadarPickRef = useRef<ProfileRadarPick | null>(null);
  const lastRadarPickSrcRef = useRef<object | null>(null);
  const hasRadarPickCb = !!onProfileRadarPick;
  useEffect(() => { if (hasRadarPickCb && lastRadarPickRef.current) radarPickCbRef.current?.(lastRadarPickRef.current); }, [hasRadarPickCb]);
  // Phase RR: Rückkanäle des Profils als Ref (der Mount-Effekt mit [] liest sie ohne Stale-Closure).
  const profileCbRef = useRef({ onPointPick, onPointHover, onMapReady });
  profileCbRef.current = { onPointPick, onPointHover, onMapReady };
  // Phase DB: für die Stelle, an der der WindLayer entsteht (Mount-Effekt, liest ohne Stale-Closure).
  const precipActiveRef = useRef(false);
  const suspendedRef = useRef(suspended);
  suspendedRef.current = suspended;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  /** Instance for the intro hint of the Wetterkarte (state, so the hint mounts once the map exists). */
  const [hintMap, setHintMap] = useState<MapLibreMap | null>(null);
  // Start cover (buscosun mark + ring) until the map has its first complete frame; only on the full Wetterkarte page.
  const [coverMap, setCoverMap] = useState<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);

  // Start-Layer: im Nur-Jetzt-Testmodus AUSSCHLIESSLICH Wind (Jans Vorgabe:
  // beim Start nur der DWD-Windlayer fürs Jetzt, sonst keine Daten). Sonst
  // ebenfalls Wind. Permalinks bleiben unangetastet (initialActive aus der URL).
  const [active, setActive] = useState<Set<LayerKey>>(() =>
    new Set<LayerKey>(initialActive ?? ['wind']));
  // Router (RT1): Rückkanäle als Ref (die []-Effekte lesen sie ohne Stale-Closure),
  // der zuletzt EINgeschaltete Layer (= Hauptlayer im Pfad) und das Spiegel-Flag,
  // das einen von außen (URL/Zurück) gesetzten Layerwechsel nicht wieder nach
  // außen meldet — sonst entstünde auf „Zurück" ein neuer History-Eintrag.
  const routeCbRef = useRef({ onLayersChange, onHourChange, onViewChange, onModelSourceChange });
  routeCbRef.current = { onLayersChange, onHourChange, onViewChange, onModelSourceChange };
  const activeNowRef = useRef(active);
  activeNowRef.current = active;
  const lastAddedRef = useRef<LayerKey | null>(null);
  const mirrorRef = useRef(false);
  // Hover/Fokus auf einer Dock-Zeile. Seit Phase KD-R (audit/karten-readout.md)
  // öffnet das kein Overlay mehr über der Karte: Ist der Layer inaktiv, blendet
  // die Readout-Spalte seine Beschreibung an ihrer Ordnungsposition als Vorschau
  // ein; ist er aktiv, wird die bereits stehende Karte hervorgehoben.
  const [layerHover, setLayerHover] = useState<LayerKey | null>(null);
  // Short layer description as a hover card next to the dock row, shown after a short dwell (Jan 04.11.).
  const [layerTip, setLayerTip] = useState<{ key: LayerKey; top?: number; bottom?: number; left: number } | null>(null);
  const layerTipTimer = useRef<number | undefined>(undefined);
  const startLayerTip = (key: LayerKey, el: HTMLElement) => {
    window.clearTimeout(layerTipTimer.current);
    layerTipTimer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect();
      // Lower half of the window: the card grows upward from the row's bottom edge, otherwise downward from its top edge.
      setLayerTip(r.top > window.innerHeight / 2
        ? { key, bottom: window.innerHeight - r.bottom, left: r.right + 10 }
        : { key, top: r.top, left: r.right + 10 });
    }, 450);
  };
  const stopLayerTip = () => {
    window.clearTimeout(layerTipTimer.current);
    setLayerTip(null);
  };
  // Phase LB-1 (13.10.): „Im Detail"-Ehrlichkeitstext je Layer-Karte in der
  // Readout-Spalte „Aktive Layer" ist standardmäßig zugeklappt (Platz sparen),
  // per Klick aufklappbar. Reine UI-Ansicht, kein Permalink-Zustand.
  const [expandedLayerExt, setExpandedLayerExt] = useState<Set<LayerKey>>(new Set());
  // Status je Layer. `fetchedAt` = Abrufzeitpunkt (Fallback), `ref` = ECHTE
  // Referenzzeit der Daten (Modelllauf bzw. Messzeit, V-19). Fehlt `ref`, weist
  // die Quelle keine aus → die Anzeige beschriftet die Abrufzeit als solche,
  // statt sie als Datenstand auszugeben (D-04).
  const [statuses, setStatuses] = useState<Record<LayerKey, { ok?: { model: string; fetchedAt: number; ref?: DataRef }; err?: string }>>({
    wind: {}, gust: {}, nowcast: {}, temp: {}, clouds: {}, sat: {}, lightning: {}, lightningfc: {}, stations: {}, confidence: {}, snowline: {}, flownowcast: {}, poprob: {}, thunder: {}, snow: {}, rotation: {}, cells: {}, hail: {}, warnings: {},
  });
  // Start cover: only the layer the view was opened for holds the page — the first field layer that is on (radar, temperature,
  // wind …), or, without one, every layer that is on. Lightning, cells, satellite and the like come from slower foreign services and
  // fill in on the open page (each shows its own state in the layer list). At most 8 s for the callers that wait on `onDataReady`.
  const [coverDataGrace, setCoverDataGrace] = useState(true);
  useEffect(() => { const t = window.setTimeout(() => setCoverDataGrace(false), 8000); return () => window.clearTimeout(t); }, []);
  const coverField = COVER_FIELD_LAYERS.find((k) => active.has(k));
  const coverDataReady = !coverDataGrace || (coverField ? [coverField] : [...active]).every((k) => !(k in statuses) || statuses[k].ok != null || statuses[k].err != null);
  const pageCover = usePageCover(coverMap, coverDataReady);
  const pageShown = pageCover.done;
  const onDataReadyRef = useRef(onDataReady);
  onDataReadyRef.current = onDataReady;
  useEffect(() => { onDataReadyRef.current?.(coverDataReady); }, [coverDataReady]);
  const [satProduct, setSatProduct] = useState<SatelliteProduct>('eu_rgb');
  // New surface of the weather map (`?wk=alt` = the page before). Fixed per mount; profile and embedded view never use it.
  const [wk] = useState(() => !profile && !embedded && START_NOW_ONLY && wkEnabledFrom());
  const [wkCut, setWkCut] = useState<number | null>(null);
  const [wkExample, setWkExample] = useState(false);
  const [wkAdds, setWkAdds] = useState<ReadonlySet<WkAdd>>(() => new Set());
  /** Feeds a small picture asked for although their map is not on. */
  const [wkWant, setWkWant] = useState<ReadonlySet<LayerKey>>(() => new Set());
  const [wkStations, setWkStations] = useState<StationsFeatureCollection | null>(null);
  const [wkHailDots, setWkHailDots] = useState<{ lon: number; lat: number; color: string }[]>([]);
  const wkSnowRef = useRef<Partial<Record<SnowMode, IconD2Snow>>>({});
  const wkRainRampRef = useRef<{ linear: Record<number, string>; log: Record<number, string> } | null>(wk ? { linear: rainRampLinear(null), log: rainRampLog(null) } : null);
  // Schnee-Modus (Feature F4): 'depth' = Schneedecke (h_snow), 'fresh' = Neuschnee (snow_gsp).
  const [snowMode, setSnowMode] = useState<SnowMode>(profileSnowMode ?? 'depth');
  // Zellbahnen (Phase Z1): Zahl der erkannten Zellen + Messzeit des Laufs, für
  // Legende und Leerzustand. `null` = noch nichts geladen; `count === 0` ist ein
  // GÜLTIGES Ergebnis (konvektionsfreier Tag), kein Fehler.
  const [cellsInfo, setCellsInfo] = useState<{ count: number; refMs: number } | null>(null);
  // Zellbahnen (Phase Z2): der geladene Lauf liegt im State, gezeichnet wird in
  // einem eigenen Effekt. So kostet ein Ortswechsel keinen Neuabruf der
  // 0,6-MB-Datei — die Phase bleibt bei null zusätzlichen Bytes.
  const [cellsRun, setCellsRun] = useState<Konrad3dRun | null>(null);
  /** Standortbezug (Z2-4): Satz + betroffene Zelle. `null` = die Karte sagt dazu
   *  nichts — im Übersichts-Modus ersatzlos, sonst weil keine Zelle relevant ist. */
  const [cellsRelevance, setCellsRelevance] = useState<{ cellId: number; text: string } | null>(null);
  // Hagel (Phase HA1): CH-Produktwahl + Zustand beider Quellen für Legende und
  // Leerzustand. `chMax === 0` bzw. `deCells === 0` sind GÜLTIGE Ergebnisse
  // („aktuell kein Hagel erkannt"), kein Fehler.
  const [hailProduct, setHailProduct] = useState<HailProduct>('meshs');
  const [hailInfo, setHailInfo] = useState<{
    chMax: number | null; chValidMs: number | null; deCells: number | null; deRefMs: number | null;
  }>({ chMax: null, chValidMs: null, deCells: null, deRefMs: null });
  // Amtliche Warnungen (Phase W1): der GESAMTE Warnstand liegt im State, gefiltert
  // wird erst beim Zeichnen — so kostet ein Slider-Zug keinen Neuabruf. `alerts:
  // []` ist ein GÜLTIGES Ergebnis („keine amtlichen Warnungen"), kein Fehler.
  const [warnRun, setWarnRun] = useState<WarnRun | null>(null);
  /** Was gerade GEZEICHNET ist (zur eingestellten Slider-Stunde) — Quelle für
   *  Legende und Statuszeile. Wird im Zeichen-Effekt gesetzt, damit Legende und
   *  Karte nie auseinanderlaufen können. */
  const [warnInfo, setWarnInfo] = useState<
    {
      total: number;
      /** Je Quelle eine eigene Skala — die Stufennummern sind nicht vergleichbar. */
      perSource: Array<{ source: WarnSourceMeta; total: number; tiers: WarnSummaryTier[] }>;
      publishedMs: number | null;
      dropped: number;
    } | null
  >(null);
  /** Abruf fehlgeschlagen. Muss von „lädt noch" UNTERSCHEIDBAR sein: ein Ausfall,
   *  der wie Laden aussieht, ist bei Warnungen der gefährlichste Zustand
   *  (`docs/API.md` §7.3 — bei Fehler abschalten und auf die amtliche Quelle
   *  verweisen; veraltete oder scheinbar leere Warnlagen sind schlimmer als keine). */
  const [warnFailed, setWarnFailed] = useState(false);
  // Schweizer Hälfte (Phase W2) — bewusst EIGENER Zustand und EIGENES
  // Fehlerflag. Ein halber Ausfall, der wie ein ganzer Erfolg aussieht, ist
  // genau der §7.3-Defekt, den W1 für DE schon einmal beheben musste: fällt CH
  // aus und DE nicht, muss die Karte sagen, WELCHE Hälfte fehlt.
  const [chWarnRun, setChWarnRun] = useState<ChWarnRun | null>(null);
  const [chWarnFailed, setChWarnFailed] = useState(false);
  // Österreichische Hälfte (Phase W3) — dritter eigener Zustand, eigenes Fehlerflag.
  const [atWarnRun, setAtWarnRun] = useState<AtWarnRun | null>(null);
  const [atWarnFailed, setAtWarnFailed] = useState(false);
  // Wind-Partikel-Steuerung (UI „Aus / Normal / Intensiv" + Dichte-Regler).
  // `on`=Animation an (Heatmap bleibt auch bei „Aus"), `intensive` verbreitert
  // Partikel + verlängert Schweif, `density` skaliert die viewport-Partikelzahl.
  // Default density: `WEATHER_WIND_DENSITY` (wind/weatherWindPreset.ts); the slider runs from 0,3 to 2,5.
  // The Dichte controls were removed from the layer deck (Jan 04.11.); the defaults stay fixed.
  const [windCfg] = useState<{ on: boolean; intensive: boolean; density: number }>(
    { on: true, intensive: false, density: WEATHER_WIND_DENSITY },
  );
  // Wind-Höhe: 'surface' = natives ICON-D2 10-m-Gitter (2,2 km), sonst ICON-D2-
  // Druckfläche (850/700/500 hPa). windLevelRef spiegelt den State für
  // die (ref-getriebenen) Slider-/Refresh-Effekte ohne Stale-Closure.
  const [windLevel, setWindLevel] = useState<'surface' | WindPressureLevel>('surface');
  const windLevelRef = useRef<'surface' | WindPressureLevel>('surface');
  // Geladene Höhenwinde, je Druckfläche gecacht (Frames + uvBounds).
  const levelWindRef = useRef<Record<number, IconD2Wind>>({});
  // Höhe, deren Bild im Wind-Layer liegt. Weicht sie von der gewählten ab (Feld fehlt oder lädt), ist der Layer
  // unsichtbar — nie das Bild einer anderen Höhe unter dem Namen der gewählten.
  const windDrawnRef = useRef<'surface' | WindPressureLevel | null>(null);
  const windShows = () => windDrawnRef.current === null || windDrawnRef.current === windLevelRef.current;
  /** Sichtbarkeit des Wind-Layers nach `windShows` (die Schalterlogik der übrigen Layer bleibt, wo sie ist). */
  /** Puts the held-back layers of the switched-on keys on the map (`ensureLazyLayers` in the map effect). */
  const ensureLazyLayersRef = useRef<((on: ReadonlySet<LayerKey>) => void) | null>(null);
  const showWindLayer = () => {
    const map = mapRef.current;
    ensureLazyLayersRef.current?.(active);
    if (map?.getLayer('wind')) map.setLayoutProperty('wind', 'visibility', active.has('wind') && windShows() ? 'visible' : 'none');
  };
  // forecast cache + currently displayed hour (0 = "now", positive = hours into the future)
  const [forecast, setForecast] = useState<DwdForecastResult | null>(null);
  const [forecastHour, setForecastHour] = useState(() => (profile && timeMs != null ? profileHourOf(timeMs, Date.now()) : (initialHour ?? 0)));
  // Spiegel für Effekte, die die Slider-Stunde LESEN müssen, ohne bei jeder
  // Sliderbewegung neu zu laufen (Hagel-Layer: Sichtbarkeit beim Anlegen der
  // erst zur Laufzeit entstehenden CH-Rasterquelle).
  const forecastHourRef = useRef(forecastHour);
  forecastHourRef.current = forecastHour;
  // Slider-Drag rAF-koaleszieren: ein natives <input type=range> feuert
  // `input` potenziell schneller als ein Repaint (schnelle Maus/Trackpad-
  // Wischgeste) — jedes Event löst sonst sofort die volle Wind/Niederschlag/
  // Wolken-Kette aus. Höchstens 1 State-Update pro Animationsframe.
  const pendingForecastHourRef = useRef<number | null>(null);
  const forecastHourRafRef = useRef<number | null>(null);
  const scheduleForecastHour = useCallback((h: number) => {
    pendingForecastHourRef.current = h;
    if (forecastHourRafRef.current != null) return;
    forecastHourRafRef.current = requestAnimationFrame(() => {
      forecastHourRafRef.current = null;
      if (pendingForecastHourRef.current != null) {
        setForecastHour(pendingForecastHourRef.current);
        pendingForecastHourRef.current = null;
      }
    });
  }, []);
  useEffect(() => () => {
    if (forecastHourRafRef.current != null) cancelAnimationFrame(forecastHourRafRef.current);
  }, []);
  // Gültigkeitszeit des aktuell angezeigten nativen Frames (Temp/Wind/Böen/Wolken)
  // → speist das Uhr-Label (Single Source of Truth, P0-3). null = kein
  // zeitvariabler Nativ-Layer aktiv → Label fällt auf die Fusions-Logik zurück.
  const [dataValidAtMs, setDataValidAtMs] = useState<number | null>(null);
  const reportValidAt = useCallback((ms: number) => {
    setDataValidAtMs((prev) => (prev === ms ? prev : ms));
  }, []);
  // Kein zeitvariabler Nativ-Layer aktiv → Label-Quelle leeren (Fallback auf Fusion).
  useEffect(() => {
    if (!(active.has('temp') || active.has('gust') || active.has('wind') || active.has('clouds'))) {
      setDataValidAtMs(null);
    }
  }, [active]);
  // Eingebettet: Play/Pause für den Tagesablauf (animiert den Slider über das Fenster).
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  // Fusion⇄Native/Per-Land-Modellquelle je Kartenlayer (docs/model-switcher-gate0.md).
  // Globaler Default (Start `native`), Per-Land-Wahl (`perCountry`) + Per-Layer-Override.
  const [modelSource, setModelSource] = useState<ModelSourceState>(() => applyModelSourceInit(initialModelSourceState(), initialModelSource));
  const modelSourceRef = useRef(modelSource);
  modelSourceRef.current = modelSource;
  // „Engine-Raster aktiv für Layer X?" = das resolvte Modell ist engine-gerastert
  // (Fusion/AROME/INCA) → das Grid speist den Layer statt des nativen Pfads. ICON-D2/
  // Native/Punktquellen → false (nativer ICON-D2-Pfad rendert). Frisch aus der Ref
  // (für []-dep-Effekt-Closures). Die Wahl ist explizit (Switcher) + mit Qualitäts-Badge.
  const fusionFor = (layer: string) => {
    const id = resolveModel(layer, modelSourceRef.current);
    return id !== 'native' && modelEntry(id)?.engineGridded === true;
  };
  // Aktives Per-Land-Modell → ModelChoice fürs Grid-Loading. Ändert sich die Wahl,
  // reagieren die bestehenden [modelChoice]-Effects (Ref-Update + Grid-Reload).
  // null = die gewählte Quelle rendert NATIV (native/icon-d2) und braucht den
  // IDW-Rasterer nicht. Seit dem Rückbau der Raster-Fusion gibt es keinen
  // Blend-Default mehr, auf den man sonst zurückfiele.
  const modelChoice: ModelChoice | null = MODEL_ID_TO_CHOICE[activeModelId(modelSource)] ?? null;
  // Per-Land-Modell-Switcher (Phase 3): Land-Wahl · Modellwahl je Land · Radar-Toggle.
  // Die Modellwahl koppelt Raster + Punkt über den Resolver (resolvePointSource).
  const onSelectCountry = (c: Country) => setModelSource((s) => setActiveCountry(s, c));
  const onSelectModel = (c: Country, id: ModelId) => setModelSource((s) => setCountryModel(s, c, id));
  const onClearCountryModel = (c: Country) => setModelSource((s) => clearCountryModel(s, c));
  const onToggleRadar = () => setModelSource((s) => toggleRadar(s));

  // ---- Command-Deck-Zustand (Kartenseiten-Redesign) ------------------------
  // Modellseite (Vollflächen-Overlay auf Desktop/Tablet; auf Mobile eigener Tab).
  const [modelsOpen, setModelsOpen] = useState(false);
  // Mobile-Bottom-Bar-Tab (Karte · Layer · Forecast · Modelle; Nowcast navigiert).
  const [mobileTab, setMobileTab] = useState<'karte' | 'layer' | 'forecast' | 'modelle'>('karte');
  // Mobiler Layer-Screen: Beschreibungskarte je Layer. Standard: offen, solange der Layer aktiv ist, sonst zu; der Pfeil in der Zeile
  // setzt das Gegenteil (`lcardOverride`), auch bei inaktiven Layern (Vorschau).
  const [lcardOverride, setLcardOverride] = useState<ReadonlyMap<LayerKey, boolean>>(() => new Map());
  // Mobiler Layer-Screen: immer die Detail-Ansicht (Sublabels + Wind-/Satellit-Feinsteuerung + Lade-Stand je Layer);
  // der frühere Schalter Standard ⇄ Detail ist entfernt (Jan 03.11.2026).
  // Ansicht Karte⇄Diagramm (mobil): steuert den Punktforecast-Tab von außen —
  // „Diagramm" öffnet das Sheet voll mit der Diagramme-Ansicht.
  const [pfcView, setPfcView] = useState<PointForecastView>('overview');
  // Mobiles Land-Menü (DE/AT/CH-Chip neben der Suche).
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  // Topbar-Uhr (Vorlage: 19:03 · MI · 21 MAI) — minütlich aktualisiert.
  const [clockMs, setClockMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setClockMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  // Dev-Verifikations-Hook (Repo-Konvention wie __fusionV2 / __bsQA): Switch aus der
  // Konsole flippen (ergänzt die UI). Nur im Dev-Build.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    // layer==='point' steuert die zweite Engine (Punkt-Panel); sonst Raster-Layer
    // bzw. (ohne layer) der globale Raster-Default.
    // Punkt-Domäne nimmt 'fusion'|'native' (der Blend lebt nur dort), die
    // Raster-Achse nimmt Katalog-IDs.
    w.__setFusion2d = (src: ModelSource | ModelId, layer?: string) =>
      setModelSource((s) =>
        layer === 'point' ? setPointSource(s, src as ModelSource)
        : layer ? setLayerOverride(s, layer, src as ModelId)
        : setGlobalSource(s, src as ModelId));
    w.__clearFusion2d = (layer: string) => setModelSource((s) => clearLayerOverride(s, layer));
    w.__getFusion2d = () => modelSourceRef.current;
    // Fallback-Indikator simulieren (Phase-5-Verifikation): Fusion-Ladefehler an/aus.
    w.__setFusion2dError = (on: boolean) => setFusionError(!!on);
  }, []);
  // Aktives Land des Switchers folgt der gesuchten Location (Reset bei neuer Suche;
  // manuelle Tab-Wahl im Switcher hält bis zur nächsten Suche).
  useEffect(() => { setModelSource((s) => setActiveCountry(s, location.country)); }, [location.country]);
  const forecastRef = useRef<DwdForecastResult | null>(null);
  // Auto-Fallback (Phase 5): Fusion nur rendern, wenn die gridded-Fusion-Daten für
  // DIESEN Layer tatsächlich vorliegen; sonst rendert weiter der native Pfad
  // (garantierter Fallback, nie leer). Liest aus der Ref → kein stale Closure.
  const fusionReadyFor = (layer: string): boolean => {
    const l0 = forecastRef.current?.hours[0]?.layers as
      (Record<string, unknown> & { precipitation?: unknown }) | undefined;
    if (!l0) return false;
    if (layer === 'wind') return !!l0.wind;
    if (layer === 'temp') return !!l0.temperature;
    if (layer === 'clouds') return !!l0.clouds;
    if (layer === 'nowcast') return !!l0.precipitation;
    return false;
  };
  // „Fusion aktiv fürs Rendern" = vom Nutzer gewählt UND Daten bereit. Nur DANN
  // treten die nativen Effekte zurück — fehlt/scheitert die Fusion, bleibt nativ.
  const fusionActiveFor = (layer: string) => fusionFor(layer) && fusionReadyFor(layer);
  // Fusion-Ladefehler (Phase A) → nicht-blockierender Indikator am Switch. Während
  // des normalen Ladens (noch kein Fehler, noch keine Daten) rendert still nativ.
  const [fusionError, setFusionError] = useState(false);
  const layerRefs = useRef<{ wind?: WindLayer; temp?: ScalarLayer; gust?: ScalarLayer; clouds?: CloudLayer; precip?: ScalarLayer; rain?: RainLayer; confidence?: ConfidenceLayer; ki?: RainLayer; pop?: RainLayer; thunder?: ScalarLayer; lightningfc?: ScalarLayer; snow?: ScalarLayer; rotation?: ScalarLayer; hdDe?: RainLayer; hdAt?: RainLayer; hdCh?: RainLayer; hdChUnknown?: RainLayer }>({});
  // Phase HD-1: switch read once per mount (URL/localStorage), ownership masks per native grid (worker), frame cache of the
  // profile per validity time and the morph buffers — all unused with the switch off.
  const hdRef = useRef(radarHdFlagFrom());
  /** HD-4: in-between pictures along the motion field (profile morph) — only with HD on. */
  const hdMorphRef = useRef(radarMorphFlagFrom());
  /** Phase RS (`audit/radar-randsaum.md`): edge rule of the HD layers and the 250-m tiles — `off` = the picture before RS. */
  const hdEdgeRef = useRef(radarEdgeFlagFrom());
  // Phase RG (`audit/radar-regenschwelle.md` §6): client pre-pass on the LOG plane for a display threshold ABOVE the codec floor
  // (`?rmin=`); at the default 0,06 = `PRECIP_LOG_MIN` it does nothing (same array back) — the threshold is realised by the
  // mirror, which encodes the plane from the native values. Memoised per plane object.
  const rminRef = useRef(radarDisplayMinFrom());
  /** Orientation under the weather layers (label contrast + thin vector layers of the basemap); `?orient=0` = the picture before. */
  const orientRef = useRef(orientationEnabledFrom());
  const rminCacheRef = useRef(new WeakMap<Uint8Array, Uint8Array>());
  const withDisplayMin = (v: Uint8Array): Uint8Array => {
    if (!(rminRef.current > PRECIP_LOG_MIN)) return v;
    let o = rminCacheRef.current.get(v);
    if (!o) { o = applyDisplayMin(v, rminRef.current, PRECIP_LOG_MIN, precipFromU8Log); rminCacheRef.current.set(v, o); }
    return o;
  };
  // CH-Stil (`?chstyle=mch`, `radarHd.ts`): the CH layer like the MeteoSchweiz page — 0,2-mm/h cut on whichever plane is
  // drawn (log or v1 byte) and the hard class ramp; `dwd` (default) leaves every byte and ramp as before. Memoised per plane.
  const chStyleRef = useRef(radarChStyleFrom());
  const chMinCacheRef = useRef(new WeakMap<Uint8Array, Uint8Array>());
  const withChStyleMin = (v: Uint8Array, log: boolean): Uint8Array => {
    if (chStyleRef.current !== 'mch') return v;
    let o = chMinCacheRef.current.get(v);
    if (!o) {
      o = log ? applyDisplayMin(v, MCH_DISPLAY_MIN_MMH, PRECIP_LOG_MIN, precipFromU8Log)
        : applyDisplayMin(v, MCH_DISPLAY_MIN_MMH, PRECIP_LOG_MIN, (u) => (u / 255) * PRECIP_VMAX);
      chMinCacheRef.current.set(v, o);
    }
    return o;
  };
  const [hdFlowTick, setHdFlowTick] = useState(0);
  // HD-4 motion fields: which country radars are through (loaded or failed), the pairs in time order, what the last draw
  // missed, the shown time with its direction of travel, one field at a time (`flowPumpRef`).
  const radarSettledRef = useRef(new Set<'DE' | 'AT' | 'CH'>());
  const flowPairsRef = useRef<FlowPair[]>([]);
  const flowWantedRef = useRef<FlowPair[]>([]);
  const flowMoveRef = useRef<{ atMs: number | null; dir: 1 | -1; movedAt: number }>({ atMs: null, dir: 1, movedAt: -Infinity });
  const flowPumpRef = useRef<() => void>(() => {});
  const hdMaskRef = useRef<{ DE?: Uint8Array; AT?: Uint8Array; CH?: Uint8Array }>({});
  const hdFramesRef = useRef<Map<number, CompositePick>>(new Map());
  const hdMorphBufRef = useRef<{ DE?: Uint8Array; AT?: Uint8Array; CH?: Uint8Array }>({});
  const hdMorphBuf2Ref = useRef<{ DE?: Uint8Array; AT?: Uint8Array; CH?: Uint8Array }>({});
  /** HD-3: which ramp each HD layer currently carries (`linear` = `precipRainRamp`, `log` = `precipRainRampLog`). */
  const hdEncodingRef = useRef<Record<string, 'linear' | 'log' | 'linear-mch' | 'log-mch'>>({});
  // Phase R250: 250-m and 500-m tiles of the RV analyses (DE) — switch, the tile layers on the map, tile masks derived from the
  // DE 1-km mask, state of the fine picture (all unused with the switch off). `hd250Note` = the level on screen (status line);
  // `rvClutterCells` (Phase SE, E-SE-3) = cells the mirror's echo filter took out of the shown RV slot.
  const [hd250On, setHd250On] = useState(() => hdRef.current.on && RADAR_HD250_OFFERED && radarHd250FlagFrom());
  const hd250Ref = useRef(hd250On);
  hd250Ref.current = hd250On;
  useEffect(() => onRadarHd250Pref((on) => setHd250On(hdRef.current.on && RADAR_HD250_OFFERED && on)), []);
  const hd250NoteRef = useRef<RadarHd250Note>(null);
  const [hd250Note, setHd250Note] = useState<RadarHd250Note>(null);
  const [rvClutterCells, setRvClutterCells] = useState(0);
  const compositeStatusRef = useRef<(() => void) | null>(null);
  useEffect(() => { compositeStatusRef.current?.(); }, [hd250On, hd250Note]);
  /** The tile layers that are on the map now — made when a tile is shown, removed (with their textures) when it is not. */
  const hd250LayersRef = useRef<Map<string, { tile: RadarTile; layer: RainLayer }>>(new Map());
  const hd250MaskRef = useRef<{ src: Uint8Array | null; tiles: Map<string, Uint8Array> }>({ src: null, tiles: new Map() });
  const fineRef = useRef(freshFine());
  /** R250: the tile sync of the last draw run and its arguments — a tile arrival or a map move re-runs ONLY it (not the
   *  whole draw effect with its texture uploads). */
  const hd250SyncRef = useRef<{ run: (p: CompositePick['rv'], timeKey: string) => void; args: [CompositePick['rv'], string] } | null>(null);
  const runFine = useCallback(() => {
    const s = hd250SyncRef.current;
    if (s && mapRef.current && activeNowRef.current.has('nowcast')) s.run(...s.args);
  }, []);
  /** Opacities of the 1-km layer and the tile layers; in a cross-fade the two levels together stay as opaque as one. */
  const paintFine = useCallback(() => {
    const f = fineRef.current, up = RADAR_OPACITY * f.fade, down = (RADAR_OPACITY - up) / (1 - up);
    const of = (level: RadarFineLevel) => (level === f.shown.level ? up : f.fade < 1 && level === f.from ? down : 0);
    let changed = false;
    const set = (l: RainLayer | undefined, o: number) => { if (l && l.opacity !== o) { l.opacity = o; changed = true; } };
    set(layerRefs.current.hdDe, f.km ? of(1000) : 0);
    for (const { tile, layer } of hd250LayersRef.current.values()) set(layer, of(tile.level));
    if (changed) mapRef.current?.triggerRepaint();
  }, []);
  /** Takes tile layers off the map; `onRemove` frees their textures. */
  const dropFine = useCallback((which: (t: RadarTile) => boolean) => {
    for (const [id, { tile }] of [...hd250LayersRef.current]) {
      if (!which(tile)) continue;
      hd250LayersRef.current.delete(id);
      hd250MaskRef.current.tiles.delete(id);
      if (mapRef.current?.getLayer(id)) mapRef.current.removeLayer(id);
    }
  }, []);
  const fineViewOf = useCallback((map: maplibregl.Map) => {
    const b = map.getBounds();
    return radarFineView([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], map.getCenter().lat, map.getZoom(), map.getPixelRatio(), fineRef.current.level);
  }, []);
  // Flow-Nowcast: geschätztes Bewegungsfeld + Basis-Frame (gröber) je RADOLAN-Lauf.
  const flowRef = useRef<{ key: string; base: Float32Array; flow: Flow; corners: QuadCorners; intervalMin: number } | null>(null);
  const popReadyRef = useRef(false);
  // Geteilter LRU-Cache der Ensemble-PoP: confidence-PoP UND poprob (und gleiche
  // Slider-Stunde über Re-Renders) teilen sich dieselbe Berechnung (15 Advektionen
  // je Lauf×Lead statt pro Effekt/Tick neu). Key = Fluss-Lauf | Lead.
  const ensembleCacheRef = useRef<Map<string, Float32Array>>(new Map());
  // Gebündelte DACH-Stationsklimatologie (ML #1) für den Vertrauens-Schleier —
  // lazy beim ersten Aktivieren geladen.
  const climaFieldRef = useRef<ClimaField | null>(null);
  const climaFieldLoadingRef = useRef(false);
  const snowlineReadyRef = useRef(false);
  // RADOLAN-RV Nowcast: vorgerenderte 0..120-min-Frames. `nowcastTick` triggert
  // den Slider-Render-Effekt neu, sobald ein frischer Lauf geladen ist.
  const nowcastRef = useRef<RvNowcast | null>(null);
  // Phase PF (M1, audit/performance-2026-10-10.md): the analysis frame of the RV slot being loaded, drawn at its own time until
  // the full 25-frame stack is there (`nowcastRef`); never used for any other time. Cleared when the stack arrives.
  const earlyRvRef = useRef<RvNowcast | null>(null);
  // ICON-D2-Stundenraten (Forecast). Geteilt von DE/AT (>2h) und CH (>0h).
  const iconD2Ref = useRef<IconD2Precip | null>(null);
  // CH-„jetzt": MeteoSwiss-Radar rzc (ein Frame).
  const meteoRadarRef = useRef<RadarFrame | null>(null);
  // AT 0–3h: GeoSphere INCA-Nowcast-Grid (12 Frames, 15-min).
  const incaGridRef = useRef<IncaGrid | null>(null);
  // Phase NC: the derived products — CH extrapolation of the analysis (24 × 5 min) and the INCA run refined to 5 min.
  const rzcNcRef = useRef<RzcNowcast | null>(null);
  const inca5Ref = useRef<Inca5mGrid | null>(null);
  // Phase ND (ND-6): the last error per country radar — the composite status NAMES a radar that is missing while the
  // others draw (before: silent, the error text only when no source at all was there). Cleared by the next good load.
  const radarFailRef = useRef<Partial<Record<'DE' | 'AT' | 'CH', string>>>({});
  const ncRef = useRef(radarNcFlagFrom());
  // DACH-Komposit: mischt pro Karten-Zelle das richtige Landesradar (DE RADOLAN /
  // AT INCA / CH rzc) bzw. ICON-D2 — unabhängig vom gesuchten Ort.
  const compositorRef = useRef<PrecipCompositor | null>(null);
  // Wolken: ICON-D2 CLCT-Frames (0–48 h, stündlich).
  const iconD2CloudsRef = useRef<IconD2CloudStack | null>(null);
  // Wind: natives ICON-D2 u/v-10m-Gitter (0–12 h) statt Open-Meteo-Punktgrid.
  const iconD2WindRef = useRef<IconD2Wind | null>(null);
  const installWindRef = useRef<(() => Promise<void>) | null>(null);
  // Guard gegen einen DOPPELTEN nebenläufigen Wind-Load am Kaltstart: mehrere
  // Effects können installWind feuern, bevor iconD2WindRef gesetzt ist (die Ref
  // wird erst nach dem ersten Frame gesetzt) → sonst wird jedes GRIB-Feld 2× geholt.
  const windLoadingRef = useRef(false);
  // Generation-Zähler für den asynchronen (Worker-Offload) Wind-Effekt: schützt
  // davor, dass ein verspätet zurückkommendes Blend-Ergebnis einen inzwischen
  // weitergezogenen Slider kurz auf eine alte Position zurückspringen lässt.
  const windReqGenRef = useRef(0);
  // Temperatur: natives ICON-D2 t_2m-Gitter (0–24 h) + hsurf-DEM-Korrektur,
  // statt der Fusion (Open-Meteo/IDW).
  const iconD2TempRef = useRef<IconD2Temp | null>(null);
  // Guard gegen einen DOPPELTEN nebenläufigen Temp-Load (spiegelt windLoadingRef):
  // Aktivierungs-Effekt und der eager `requestIdleCallback`-Pfad (Stadt-Labels)
  // können installTemp im selben Tick feuern, bevor iconD2TempRef gesetzt ist →
  // sonst wird jedes t_2m-Feld (+ hsurf) 2× geholt.
  const tempLoadingRef = useRef(false);
  // Windböen: natives ICON-D2 vmax_10m-Gitter (0–24 h), lazy beim Aktivieren.
  const iconD2GustRef = useRef<IconD2Gust | null>(null);
  const installGustRef = useRef<(() => Promise<void>) | null>(null);
  // Gewitterpotenzial (Feature F1): fusioniertes cape_ml×cin_ml×lpi-Gitter (0–12 h),
  // lazy beim Aktivieren — nicht im initialActive-Default, kein Eager-Fetch am Start.
  const iconD2ThunderRef = useRef<IconD2Thunder | null>(null);
  const installThunderRef = useRef<(() => Promise<void>) | null>(null);
  // Blitz-Vorhersage (Feature F2): natives ICON-D2 lpi_max-Gitter (0–12 h),
  // lazy beim Aktivieren — nicht im initialActive-Default, kein Eager-Fetch am Start.
  const iconD2LightningFcRef = useRef<IconD2Lpi | null>(null);
  const installLightningFcRef = useRef<(() => Promise<void>) | null>(null);
  // Schnee (Feature F4): natives ICON-D2 h_snow/snow_gsp-Gitter (0–24 h), lazy beim
  // Aktivieren + bei Modus-Wechsel — nicht im initialActive-Default, kein Eager-Fetch.
  const iconD2SnowRef = useRef<IconD2Snow | null>(null);
  const installSnowRef = useRef<(() => Promise<void>) | null>(null);
  // Rotationspotenzial (Feature F5, Experten): fusioniertes+geglättetes ICON-D2
  // uh_max×uh_max_low×sdi_2-Gitter (1–12 h), lazy beim Aktivieren — nicht im
  // initialActive-Default, kein Eager-Fetch am Kartenstart.
  const iconD2RotationRef = useRef<IconD2Rotation | null>(null);
  const installRotationRef = useRef<(() => Promise<void>) | null>(null);
  // Modus als Ref, damit die install-Closure den aktuellen Modus liest; Seq-Guard
  // gegen Stale-Callbacks bei schnellem Modus-Wechsel (depth↔fresh).
  const snowModeRef = useRef(snowMode);
  snowModeRef.current = snowMode;
  const snowSeqRef = useRef(0);
  const installTempRef = useRef<(() => Promise<void>) | null>(null);
  // Die gridded Fusion (~1700 brightsky-Requests!) lädt NICHT mehr eager am Mount,
  // sondern nur lazy, wenn der Temperatur-Layer aktiviert wird (sie speist heute
  // nur noch dessen Fallback + die Stadt-Temp-Labels — alle Karten-Layer sind nativ).
  const fusionRequestedRef = useRef(false);
  // Stationen-Layer lazy: zieht ~150 Schweizer SMN-CSVs + AT-TAWES — erst bei
  // Aktivierung laden statt eager am Mount (Stationen ist kein Default-Layer).
  const installStationsRef = useRef<(() => void | Promise<void>) | null>(null);
  const stationsLoadedRef = useRef(false);
  const [nowcastTick, setNowcastTickNow] = useState(0);
  // Arrivals of the radar sources come in bursts: everything due within one frame is ONE render (tick and status line
  // together). The timer runs beside the frame request — a hidden tab gets no frames.
  const nowcastDueRef = useRef<{ tick: boolean; status: (() => void) | null; raf: number; timer: number }>({ tick: false, status: null, raf: 0, timer: 0 });
  const scheduleNowcast = useCallback((tick: boolean, status: (() => void) | null) => {
    const d = nowcastDueRef.current;
    d.tick ||= tick;
    d.status = status ?? d.status;
    if (d.timer) return;
    const run = () => {
      cancelAnimationFrame(d.raf); window.clearTimeout(d.timer);
      const { tick: t, status: s } = d;
      d.tick = false; d.status = null; d.raf = 0; d.timer = 0;
      if (t) setNowcastTickNow((n) => n + 1);
      s?.();
    };
    d.timer = window.setTimeout(run, document.hidden ? 50 : 250);
    d.raf = document.hidden ? 0 : requestAnimationFrame(run);
  }, []);
  useEffect(() => () => {
    const d = nowcastDueRef.current;
    cancelAnimationFrame(d.raf); window.clearTimeout(d.timer);
    nowcastDueRef.current = { tick: false, status: null, raf: 0, timer: 0 };
  }, []);
  /** Every caller adds 1 — arrivals within one frame add 1 together. */
  const setNowcastTick = useCallback((_plusOne: (t: number) => number) => scheduleNowcast(true, null), [scheduleNowcast]);
  // City temperatures from buscosun Fusion (`sources/cityTemps.ts`): one small file instead of the t_2m grid with its 90
  // height tiles. 'pending' until the file answered; null = not there, stale or `?ct=0` ⇒ the labels sample the grid as before.
  const cityTempsWanted = CITY_TEMPS_ON && (!profile || RADAR_PROFILE.tempLabels);
  const [cityTemps, setCityTemps] = useState<CityTemps | null | 'pending'>(cityTempsWanted ? 'pending' : null);
  useEffect(() => {
    if (!cityTempsWanted) return;
    let dead = false;
    const pull = () => {
      void loadCityTemps().then((ct) => {
        // a refresh that fails keeps the run on screen while it is still fresh
        if (!dead) setCityTemps((prev) => ct ?? (prev && prev !== 'pending' && cityTempsFresh(prev, Date.now()) ? prev : null));
      });
    };
    pull();
    const id = window.setInterval(pull, CITY_TEMPS_REFRESH_MS);
    return () => { dead = true; window.clearInterval(id); };
  }, [cityTempsWanted]);
  // Aktuelles Land frisch für Mount-Effekt-Closures (deren deps sind []).
  const countryRef = useRef(location.country);
  countryRef.current = location.country;
  // Lazy-Loader: RV-Tar + ICON-D2-GRIB2 werden erst beim ersten Aktivieren des
  // Niederschlag-Buttons gezogen, nicht schon beim Mount.
  const installNowcastRef = useRef<(() => Promise<void>) | null>(null);
  // Lazy-Loader für den Wolken-Layer (ICON-D2 CLCT).
  const installCloudsRef = useRef<(() => Promise<void>) | null>(null);
  // Testmodus „Nur-Jetzt": nur der ICON-D2-Niederschlag-Forecast (nicht die
  // Radar-„jetzt"-Quelle) — separat, damit der Slider-Move ihn mit erweitertem
  // Fenster neu laden kann.
  const installIconD2Ref = useRef<(() => Promise<void>) | null>(null);
  // Testmodus „Nur-Jetzt": aktuelles Vorhersagefenster (h), das die Grid-Layer
  // laden. 0 = nur der Jetzt-Bracket; wird beim ERSTEN Slider-Move auf
  // NOWONLY_AHEAD_H gesetzt (Forecast lädt nach Bedarf, nur für aktive Layer).
  /**
   * Wie weit die Grid-Layer im Testmodus „Nur-Jetzt" nach vorn laden (Stunden).
   *
   * V-SH-13 (2026-09-09): **ein Link, der ausdrücklich eine Stunde nennt, ist
   * kein Erstbild.** Vorher stand hier fest `0`, das Fenster wuchs erst beim
   * ersten Slider-Zug auf `NOWONLY_AHEAD_H` (2 h) — und die Zeitbasis war
   * ebenfalls 3 Stunden lang. Gemessen am 2026-09-09: `?t=+8h` landete still
   * bei **+2 h**, `?t=+3h` ebenso, und der Slider blieb dort. Mit
   * `?startnow=0` (also ohne den Erstbild-Modus) kam derselbe Link korrekt bei
   * 21:00 UTC an — die Daten waren da, nur das Fenster war zu kurz.
   *
   * Deshalb startet der Ref jetzt auf der aus der URL verlangten Stunde. Das
   * lädt NICHT mehr als nötig (`stepsForNowWindow` schneidet bei jetzt+ahead
   * ab, nicht bei 24 h) und lässt das Erstbild ohne `t=` unberührt: dort ist
   * `initialHour` 0, und alles bleibt wie in LZ1 gemessen.
   */
  const forecastAheadHRef = useRef(Math.max(0, Math.ceil(initialHour ?? 0)));
  // Wiederverwendeter Ausgabepuffer für die Sub-Stunden-Interpolation des
  // Wolken-Frames (RGBA-Bytes). CloudLayer.setFrame lädt synchron per texImage2D
  // hoch → der Puffer kann pro Slider-Tick überschrieben werden (keine Allokation).
  const cloudLerpBufRef = useRef<Uint8Array | null>(null);
  // Satellit + Blitze lazy: sind keine Default-Layer, wurden aber bisher eager am
  // Mount installiert (2× fetchWmsLatestTime + Raster-Source-Add konkurrieren mit
  // dem Wind-Hero-Layer um den Kaltstart). Erst bei Aktivierung laden.
  const installSatelliteRef = useRef<(() => void) | null>(null);
  const satLoadedRef = useRef(false);
  const installLightningRef = useRef<(() => void) | null>(null);
  const lightningLoadedRef = useRef(false);
  // Aktuelles Satelliten-Produkt frisch für Mount-Closures (deps []).
  /** True once this map fired `load`. `isStyleLoaded()` turns false again whenever tiles are on their way, and `load` never comes twice. */
  const mapLoadedRef = useRef(false);
  const satProductRef = useRef(satProduct);
  satProductRef.current = satProduct;
  const tempLabelMarkersRef = useRef<Map<string, Marker>>(new Map());
  // Ref-backed loader so we can fire a fresh forecast from anywhere (e.g.
  // when the model-choice selector changes) without re-mounting the map.
  const reloadForecastRef = useRef<(() => Promise<void>) | null>(null);
  // Latest model choice picked up by `loadOpenMeteo` — keeps the closure
  // current without a re-mount when the selector changes.
  const modelChoiceRef = useRef<ModelChoice | null>(null);
  useEffect(() => { modelChoiceRef.current = modelChoice; }, [modelChoice]);

  function updateStatus(key: LayerKey, patch: { ok?: { model: string; fetchedAt: number; ref?: DataRef }; err?: string }) {
    setStatuses(prev => ({ ...prev, [key]: patch }));
  }

  /** Referenzzeit eines Modelllaufs (ICON-D2) für `updateStatus`. */
  const runRef = (runAt: Date | undefined | null): DataRef | undefined =>
    runAt ? { atMs: runAt.getTime(), kind: 'run' } : undefined;
  /** Referenzzeit einer Messung (Radar, Satellit, Blitze). */
  const measuredRef = (atMs: number | undefined | null): DataRef | undefined =>
    atMs != null && Number.isFinite(atMs) ? { atMs, kind: 'measured' } : undefined;

  /**
   * LZ1/M4 (audit/layer-ladezeit.md §7, V-LZ-4): den Installer eines lazy
   * geladenen Layers GENAU EINMAL starten — aus dem Klick (vor dem React-
   * Commit) UND aus dem Aktivierungs-Effekt (Permalink, `l=`-Query, Remount).
   * Gemessen lagen zwischen Klick und Fetch-Start 80–145 ms Desktop und bis zu
   * 530 ms auf dem Handy (Long Task des Re-Renders VOR dem Effekt). Der Guard
   * ist nötig, weil die Daten-Ref erst am Ende des Installers gesetzt wird —
   * ohne ihn liefe der Effekt denselben Abruf ein zweites Mal an. Wind und
   * Temperatur tragen eigene Guards (`windLoadingRef`/`tempLoadingRef`).
   */
  const lazyInFlightRef = useRef<Set<LayerKey>>(new Set());
  function startLazyInstall(key: LayerKey): void {
    const slot: Record<string, [{ current: unknown }, { current: (() => Promise<void>) | null }] | undefined> = {
      gust: [iconD2GustRef, installGustRef],
      thunder: [iconD2ThunderRef, installThunderRef],
      lightningfc: [iconD2LightningFcRef, installLightningFcRef],
      snow: [iconD2SnowRef, installSnowRef],
      rotation: [iconD2RotationRef, installRotationRef],
    };
    const pair = slot[key];
    if (!pair) return;
    const [dataRef, installRef] = pair;
    if (dataRef.current || lazyInFlightRef.current.has(key)) return;
    const fn = installRef.current;
    if (!fn) return;                               // vor dem Mount: der Effekt holt es nach
    lazyInFlightRef.current.add(key);
    void fn().finally(() => { lazyInFlightRef.current.delete(key); });
  }

  function toggle(key: LayerKey) {
    lastAddedRef.current = active.has(key) ? null : key;
    if (!active.has(key) && lzEnabled()) {
      // LZ1/M4: der Abruf startet JETZT, nicht erst im Effekt nach dem Commit.
      if (key === 'wind') void installWindRef.current?.();
      else if (key === 'temp') void installTempRef.current?.();
      else startLazyInstall(key);
    }
    setActive(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Momentane Niederschlags-Verfügbarkeit aus den geladenen Refs (DACH-Komposit):
  // welche Landesradare sind da? Speist die EINE Quellen-Entscheidung
  // `resolvePrecipSource`/`precipCompositeReady` (src/nowcast/precipSource.ts).
  // Die Ansicht ist rein gemessenes Radar/Nowcast — KEIN Modellhorizont mehr
  // (Jan 2026-07-24: „Niederschlag · jetzt–2 h", Modellhälfte draußen).
  function precipAvailability(): PrecipAvailability {
    return {
      radarDE: !!nowcastRef.current, // DE RADOLAN-RV
      radarAT: !!incaGridRef.current, // AT GeoSphere INCA
      radarCH: !!meteoRadarRef.current, // CH MeteoSchweiz rzc
      radarCHNc: !!rzcNcRef.current,    // Phase NC: CH extrapolation (+2 h)
    };
  }

  // Ist für die aktuelle Slider-Stunde ein Radar-/Nowcast-Frame verfügbar?
  // Dünner Wrapper um `resolvePrecipSource` (per-Land) → DACH-OR: sichtbar, sobald
  // ein Landesradar die Stunde in seinem Horizont führt (DE 2 / AT 3 / CH 0,5 h).
  // Jenseits davon aus (keine Modellverlängerung). Zentralisiert in precipSource.ts.
  // (Liest Refs zur Render-Zeit; der Visibility-Effekt hängt an `nowcastTick`,
  // läuft also neu, sobald Frames eintreffen.)
  function precipFrameReady(hour: number): boolean {
    return precipCompositeReady(hour, precipAvailability());
  }

  /** Slider-Obergrenze für WOLKEN: ICON-D2-CLCT-Horizont (0–12 h) in Stunden ab
   *  jetzt. Niederschlag trägt separat nur seinen Radar-Horizont bei
   *  (`precipRadarHorizonHours`, ≤3 h) — die Modellverlängerung ist draußen. */
  function cloudsHorizonHours(): number {
    const ref = iconD2CloudsRef.current;
    if (!ref || !ref.frames.length) return 0;
    const last = ref.frames[ref.frames.length - 1].validAt.getTime();
    return Math.floor((last - Date.now()) / 3600_000);
  }

  useEffect(() => {
    if (!containerRef.current) return;

    // Open at the DACH overview so DE/AT/CH are all visible regardless of
    // which country was searched in. The marker still pins the searched
    // location so the user can see it in context; they can drag/zoom in
    // manually. (The country profile still drives the *point forecast*
    // source mix — only the camera + mask use DACH_VIEW.)
    // Geräte-Pixelratio auf Touch-Geräten (Handy/Tablet) cappen: ohne Cap rendert
    // MapLibre bei DPR 3 das ~9-fache an Fragmenten — Basemap-Vektorkacheln UND
    // alle WebGL-Wetterlayer (Heatmap, Maske, Dim, Skalar, Wind-Partikel) laufen
    // pro Geräte-Pixel. Auf Mobile dominiert das die Ladezeit/Ruckler. Cap 1.5 ≈
    // viertelt die GPU-Fragmentlast bei kaum sichtbarem Schärfeverlust. Desktop
    // (Maus/feiner Zeiger) behält die volle native Auflösung.
    const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const dpr = window.devicePixelRatio || 1;
    const map = new maplibregl.Map({
      container: containerRef.current,
      // Dunkler OpenFreeMap-Stil wie bei Autobahnwetter (`RoadMap.tsx`) — Jans Auftrag 12./13.10., für
      // Wetterkarte UND Regenradar-Profil gleichermaßen. DACH/LI-Zuschnitt bleibt unverändert.
      style: BASEMAP_STYLE,
      // Router (RT1): eine Kamera aus der URL (`lat`/`lon`/`z`) gewinnt gegen Default und DACH-Fit.
      // Phase RR: das Niederschlags-Profil startet wie die alte Radarkarte am Ort (Zoom 8), sofern die URL keine Kamera trägt.
      center: initialView ? [initialView.lon, initialView.lat] : (embedded || profile) ? [location.lon, location.lat] : DACH_VIEW.defaultCenter,
      zoom: initialView ? initialView.zoom : profile ? RADAR_PROFILE.camera.zoom : embedded ? 7.4 : DACH_VIEW.defaultZoom,
      pixelRatio: coarsePointer ? Math.min(dpr, 1.5) : dpr,
      // Load tuning. The OpenFreeMap basemap is effectively static, so don't
      // spend requests re-fetching expired tiles in the background. fadeDuration
      // 0 makes basemap tiles/labels paint immediately instead of cross-fading
      // over 300 ms — faster first viewport fill and fewer compositor repaints
      // during the load burst (the weather custom layers carry the visual
      // interest, not a basemap label fade).
      refreshExpiredTiles: false,
      fadeDuration: 0,
      // Phase RR: im Profil keine Attribution (ⓘ-Kachel, Jan 28.10.2026) — die Legende des Decks liegt unten.
      ...(profile && !RADAR_PROFILE.controls.attribution ? { attributionControl: false } : {}),
      // Full map: source line over the whole width like the Brandradar (Jan 07.11., `map/MapSourcesTile.tsx`).
      ...(!profile && !embedded ? { attributionControl: { compact: false, customAttribution: `${MAP_SOURCES_LINK} · Wetterdaten: DWD, GeoSphere Austria, MeteoSchweiz u. a. · bearbeitet` } } : {}),
    });

    if (!profile || RADAR_PROFILE.controls.scale) map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    // Dark style: country/place labels default to the English name — force German/local (`germanLabels` in
    // `RoadMap.tsx`).
    map.on('style.load', () => {
      germanBasemapLabels(map);
      // Cream labels on an ink halo — the style's grey ones vanish over a saturated heatmap (`weatherBasemap.ts`).
      if (orientRef.current) weatherLabelContrast(map);
    });

    // Router (RT1): Kamera nach jeder Bewegung melden — der Wrapper schreibt sie
    // debounced (≥ 300 ms) per replaceState in die Query, nie als History-Eintrag.
    // `map.remove()` im Cleanup löst den Listener mit auf.
    map.on('moveend', () => {
      const c = map.getCenter();
      routeCbRef.current.onViewChange?.({ lat: c.lat, lon: c.lng, zoom: map.getZoom() });
      runFine();   // Phase R250: level and visible tiles depend on the view
    });
    // While the map moves, what is loaded already follows the view (no request before the move ends).
    map.on('move', () => {
      const f = fineRef.current;
      if (f.shown.level !== 1000 && fineViewOf(map).key !== f.shown.key) runFine();
    });

    // Startansicht: DACH exakt einpassen statt fester Zoomstufe (Jans Auftrag
    // 2026-08-09). Ein fester Zoom passt nur zu EINEM Seitenverhältnis — auf
    // schmalen/hohen Handy-Feldern schnitt er DE/AT/CH an, auf breiten Desktops
    // blieb viel Rand. fitBounds rechnet Zoom + Center aus der tatsächlichen
    // Feldgröße; das Padding hält die Ränder frei von Deck-Chrome (Dock/Sheet).
    // Der Permalink-/Standort-Fall (embedded, initialHour, gewählter Ort) bleibt
    // unberührt — hier greift nur der Übersichts-Start.
    if (!embedded && (overview || wk) && !initialView) {
      const fitDach = () => {
        const c = map.getContainer();
        const narrowField = c.clientWidth < 768;
        map.fitBounds(
          wk ? WK_BOX : [[DACH_VIEW.bounds.lngMin, DACH_VIEW.bounds.latMin], [DACH_VIEW.bounds.lngMax, DACH_VIEW.bounds.latMax]],
          {
            // Handy: unten liegt das Bottom-Sheet, oben die Suchleiste.
            // Unten liegt das Zeit-Deck (Desktop ~110 px) bzw. das Bottom-Sheet
            // (Handy), oben die Modell-/Statuskarte — beides überdeckt sonst die
            // Alpen bzw. Norddeutschland.
            padding: wk ? wkInsets(c.clientWidth, c.clientHeight, window.matchMedia(MOBILE_MAP_MEDIA_QUERY).matches) : narrowField
              ? { top: 70, bottom: 190, left: 14, right: 14 }
              : { top: 58, bottom: 130, left: 34, right: 34 },
            animate: false,
          },
        );
      };
      fitDach();
      // Nach dem ersten Layout (Deck-Chrome, Sheet-Snap, Safe-Area) kann sich das
      // Feld noch einmal ändern — dann neu einpassen, aber nur solange der Nutzer
      // die Karte nicht selbst bewegt hat.
      let userMoved = false;
      const markMoved = () => { userMoved = true; };
      map.once('dragstart', markMoved);
      map.once('zoomstart', markMoved);
      map.once('boxzoomstart', markMoved);
      const ro = typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => { if (!userMoved) fitDach(); })
        : null;
      ro?.observe(map.getContainer());
      window.setTimeout(() => { ro?.disconnect(); }, 4000);
    }

    // Country mask: an inverted polygon (world − country) cuts the active
    // country out of a 100%-opaque dark fill that sits ABOVE every OSM
    // layer. Weather custom layers added later float on top of the mask, so
    // their rectangular textures still show across the whole bbox — only
    // the country interior reveals the underlying basemap.
    const addCountryMask = (data: GeoJSON.Feature | GeoJSON.FeatureCollection) => {
      if (!map.getSource(COUNTRY_MASK_SOURCE_ID)) {
        map.addSource(COUNTRY_MASK_SOURCE_ID, { type: 'geojson', data });
      } else {
        (map.getSource(COUNTRY_MASK_SOURCE_ID) as unknown as { setData: (d: GeoJSON.Feature | GeoJSON.FeatureCollection) => void }).setData(data);
      }
      if (!map.getLayer(COUNTRY_MASK_LAYER_ID)) {
        map.addLayer({
          id: COUNTRY_MASK_LAYER_ID,
          type: 'fill',
          source: COUNTRY_MASK_SOURCE_ID,
          // sand-200 (#E0D6BE) — same warm sand tone as the homepage hero
          // background gradient. The map composition now flows visually
          // from the Startseite into the Kartenansicht. City labels are
          // dark pills with white text, which sit MORE readable on this
          // light sand than on the previous dark masks.
          paint: { 'fill-color': '#E0D6BE', 'fill-opacity': 1.0 },
          layout: { visibility: 'visible' },
        });
      }
    };
    const initOverlays = async () => {
      // DACH mask: DE + AT + CH cut out of a world-sized polygon so the
      // mask covers everything OUTSIDE the three countries. Country
      // mask is no longer per-search-country — see DACH_VIEW notes.
      const mask = await loadDachMask().catch(() => null);
      const data: GeoJSON.Feature | GeoJSON.FeatureCollection = mask ?? { type: 'FeatureCollection', features: [] };
      addCountryMask(data);
      // Country mask just landed at the top of the style stack — re-hoist
      // the layers that must stay visible outside DACH above it (Stationen:
      // Klickbarkeit). precip-forecast bleibt bewusst UNTEN (s. addLayers) —
      // sonst hebt genau dieser Aufruf den Niederschlag beim allerersten
      // Paint dauerhaft über die Maske (User-Report: Regen über Belgien/
      // Slowenien auch nach dem applyVisibility-Fix noch sichtbar).
      if (map.getLayer(STATIONS_LAYER_ID)) map.moveLayer(STATIONS_LAYER_ID);
    };
    // Phase PF (M9): called right behind `addLayers` (below), so the mask lands on top of the weather layers and the radar
    // never shows outside DACH before it. The outline itself is asked for right away.
    void loadDachMask().catch(() => null);

    if (!overview && !wk) {
      markerRef.current = new maplibregl.Marker({ color: '#4a7dff', ...(profile ? { draggable: RADAR_PROFILE.marker.draggable } : {}) })
        .setLngLat([location.lon, location.lat])
        .addTo(map);
    }
    // Phase RR (Profil): Punktwahl per Klick oder Marker-Zug, Zeiger-Position für den mm/h-Readout des Decks,
    // Zoom- und Standort-Knopf wie die alte Radarkarte, Instanz nach außen. Ohne Profil kein Handler, kein Control.
    if (profile) {
      const marker = markerRef.current;
      marker?.on('dragend', () => { const ll = marker.getLngLat(); profileCbRef.current.onPointPick?.(ll.lat, ll.lng); });
      map.on('click', (e) => profileCbRef.current.onPointPick?.(e.lngLat.lat, e.lngLat.lng));
      map.on('mousemove', (e) => profileCbRef.current.onPointHover?.({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
      map.on('mouseout', () => profileCbRef.current.onPointHover?.(null));
      if (RADAR_PROFILE.controls.navigation) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      if (RADAR_PROFILE.controls.geolocate) map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'bottom-right');
      profileCbRef.current.onMapReady?.(map);
    }

    // Layer instances. Order in the style stack (top → bottom):
    //   wind (particles)  →  clouds  →  precip (forecast)  →  temp  →  rain-raster  →  basemap
    // WIND-PARTIKEL-TEMPO — ein einziger Regler, strikt linear zum GRIB-Wert.
    //
    //   px/s = speedPxPerMs · |V|        |V| = Windgeschwindigkeit in m/s
    //
    // Es gibt bewusst KEINEN zweiten Faktor mehr: keine γ-Kennlinie, kein
    // Mindesttempo, keine Gerätedämpfung. Doppelter Wind = doppelt so schnelle
    // Partikel, und die Richtung ist die echte (Herleitung + die früheren
    // Verzerrungen: `audit/wind-partikel-grib-treue.md`, Mathematik in
    // `src/wind/advection.ts`).
    //
    // 6 px/s je m/s trifft die Referenzoptik aus
    // `audit/windkarte-vorbild-wetteronline.md`: der typische DACH-Wind (5–6 m/s)
    // gleitet mit ~30–36 px/s und zieht bei fadeOpacity 0.972 einen ~25 px langen
    // Schweif. Sturm sieht jetzt auch nach Sturm aus (20 m/s ⇒ 120 px/s) — das ist
    // die gewollte Folge der Proportionalität.
    //
    // screenTempoZoomExp 0 = Bildschirmtempo über ALLE Zoomstufen konstant. Der
    // Zeitraffer sinkt dafür beim Reinzoomen; die Bahn bleibt die echte. (Das
    // frühere `speedZoomDamping: 0.25` entspräche exp 0.75.)
    const wind = new WindLayer({
      // Look, tempo, zoom-in thinning, fade-out and device tuning: `wind/weatherWindPreset.ts` (shared with the
      // Dashboard's map tile). The history of each value (WG-1, HZ1, Jans wishes of 09.08./10.10./25.10.) is there.
      ...weatherWindOptions(coarsePointer),
      // Area clamps of the full-size map (EINE Dichte fuer alle Geraete, Jans Entscheid 2026-08-22; wo sie nicht
      // traegt, regelt der FrameGovernor).
      minParticles: 2500, maxParticles: 48000,
      // Touch/coarse-pointer (mobile/tablet): skip the particle passes during active pan/zoom so the basemap +
      // heatmap stay smooth; particles resume on moveend. Desktop (fine pointer) keeps full fidelity.
      reduceMotionOnMove: coarsePointer,
    });
    const tempLayer = new ScalarLayer({
      id: 'temperature',
      colorRamp: temperatureRamp,
      visRange: { start: 0, end: 0 },
      // fully opaque heatmap with country borders + labels rendered on top
      opacity: 0.95,
      zoomAttenuation: { from: 11, perStep: 0.08, floor: 0.7 },
      // Per-pixel DEM lapse refinement — the value PNG's green channel
      // carries the IDW cell's mean elevation, and the DEM image (passed
      // via setDem after the forecast loads) provides the per-pixel terrain.
      // Result: a single 6-km cell containing both a 500-m valley and a
      // 2500-m peak renders the valley markedly warmer than the peak.
      demRefine: { lapseRatePerM: 0.0065, demMax: 4500 },
    });
    // Böen-Layer (DWD ICON-D2 vmax_10m) — Raster wie Temperatur, eigene Palette.
    // Keine DEM-Höhenkorrektur (10-m-Diagnostik). visRange blendet windstille
    // Flächen aus, sonst Windy-artige Vollflächen-Darstellung über den Slider.
    const gustLayer = new ScalarLayer({
      id: 'gust',
      colorRamp: gustRamp,
      visRange: { start: 0.02, end: 0.09 },
      opacity: 0.82,
      zoomAttenuation: { from: 11, perStep: 0.08, floor: 0.7 },
    });
    // Gewitterpotenzial-Layer (Feature F1, DWD ICON-D2 cape_ml×cin_ml×lpi) —
    // eigenständiger ScalarLayer über nativem 2,2-km-Regulärgitter, eigene
    // Palette. Keine DEM-Korrektur. visRange blendet Zellen unter ~Score 8
    // (t=0.08) transparent aus ("keine Gewitterlage nicht einfärben", §3), damit
    // nur echte Konvektionsfelder erscheinen statt Vollflächen. Standardmäßig
    // inaktiv; Daten laden lazy (installThunder) erst beim Aktivieren.
    const thunderLayer = new ScalarLayer({
      id: THUNDER_LAYER_ID,
      colorRamp: thunderRamp,
      // visRange = Sichtbarkeits-Fade auf t=Score/100. Kalibriert so, dass das
      // „gering"-Band (Score ≥ 8, `thunderLevelOf`) tatsächlich sichtbar wird:
      // fade 5→9 (Score 8 ≈ 84 % deckend), Score < 5 („keine") transparent.
      // Vorher {0.08,0.14} verschluckte 8–14 komplett → an schwachen Tagen wirkte
      // der Layer „aus" (Score-8-Zelle = 0 % deckend). Spec §3: „transparent
      // unterhalb ~Score 8, dann Gelb (gering)".
      visRange: { start: 0.05, end: 0.09 },
      opacity: 0.85,
      zoomAttenuation: { from: 11, perStep: 0.08, floor: 0.7 },
    });
    // Blitz-Vorhersage-Layer (Feature F2, DWD ICON-D2 lpi_max) — eigenständiger
    // ScalarLayer über nativem 2,2-km-Regulärgitter, eigene (violett-forcierte)
    // Palette. Keine DEM-Korrektur. visRange blendet Zellen unter ~1 J/kg
    // (t≈0.033) transparent aus ("ruhige Zellen nicht einfärben", §3), damit nur
    // echte Blitzrisiko-Felder erscheinen. Standardmäßig inaktiv; Daten laden
    // lazy (installLightningFc) erst beim Aktivieren.
    const lightningFcLayer = new ScalarLayer({
      id: LIGHTNINGFC_LAYER_ID,
      colorRamp: lpiRamp,
      // Fade knapp unter dem 1-J/kg-Band (0.6→1.2 J/kg auf der ÷30-Achse), sodass
      // das „gering"-Signal (≥ 1 J/kg) sichtbar wird, aber die 0-J/kg-Ruhefläche
      // transparent bleibt.
      visRange: { start: 0.02, end: 0.045 },
      opacity: 0.85,
      zoomAttenuation: { from: 11, perStep: 0.08, floor: 0.7 },
    });
    // Schnee-Layer (Feature F4, DWD ICON-D2 h_snow / snow_gsp) — eigenständiger
    // ScalarLayer über nativem 2,2-km-Regulärgitter mit der Schnee-Palette
    // (`snowRamp`, Weiß→Blau — klar von der Regen-Palette getrennt). Keine DEM-
    // Korrektur. Der R-Kanal trägt bereits t = cm/VMAX (modusabhängig normiert im
    // Loader); `visRange` (< ~1 cm transparent) wird beim Daten-Setzen je Modus
    // gesetzt. Standardmäßig inaktiv; Daten laden lazy (installSnow) erst beim
    // Aktivieren bzw. Modus-Wechsel.
    const snowLayer = new ScalarLayer({
      id: SNOW_LAYER_ID,
      colorRamp: snowRamp,
      visRange: SNOW_VIS_RANGE.depth,
      opacity: 0.9,
      zoomAttenuation: { from: 10, perStep: 0.08, floor: 0.6 },
    });
    // Rotationspotenzial-Layer (Feature F5, DWD ICON-D2 uh_max×uh_max_low×sdi_2) —
    // eigenständiger ScalarLayer über nativem 2,2-km-Regulärgitter, eigene NÜCHTERNE
    // Violett/Indigo-Palette. Keine DEM-Korrektur. Der R-Kanal trägt bereits den
    // GEGLÄTTETEN Score/100 (Fusion + Nachbarschafts-Glättung im Loader, §0.3).
    // visRange blendet Zellen unter ~Score 20 (t=0.20) transparent aus (großzügige
    // Aktivierungsschwelle, §0.4 — lieber Under- als Over-Paint), damit nur echte
    // Rotations-Verdachtsflächen erscheinen. Standardmäßig inaktiv; Daten laden lazy
    // (installRotation) erst beim Aktivieren.
    const rotationLayer = new ScalarLayer({
      id: ROTATION_LAYER_ID,
      colorRamp: rotationRamp,
      visRange: { start: 0.18, end: 0.24 },
      opacity: 0.8,
      zoomAttenuation: { from: 11, perStep: 0.08, floor: 0.7 },
    });
    // Wolken-Layer (DWD ICON-D2 Multi-Layer tief/mittel/hoch, 0–12 h) — WebGL-
    // Quad-Layer mit höhen-bewusstem Composite-Shader, gespeist über den Slider
    // (Frame-Wechsel = Textur-Upload). Liegt unter Beschriftungen/Maske.
    const cloudLayer = new CloudLayer({ id: 'clouds', opacity: 0.95 });
    // Precipitation forecast layer — only visible when the slider is in the future
    // (RainViewer's live radar already covers hour 0 with better resolution).
    const precipLayer = new ScalarLayer({
      id: 'precip-forecast',
      colorRamp: precipRamp,
      // visRange filters normalized values (0..1; 1 ≙ vMax=10 mm/h). Cells
      // below `start` are fully transparent, above `end` fully opaque,
      // in-between fade via smoothstep. ICON-EU/MOSMIX precipitation is
      // typically very modest (drizzle ~ 0.05-0.3 mm/h, light rain
      // ~ 0.3-1.0 mm/h, only heavy bands push past 1-2 mm/h) so a tight
      // range close to zero is needed to make ANY of it visible — earlier
      // {0.02..0.2} (= 0.2 mm/h..2 mm/h) hid almost everything the model
      // actually forecasts. New range fades in light drizzle at 0.05 mm/h
      // and reaches full saturation at 0.5 mm/h.
      visRange: { start: 0.005, end: 0.05 },
      opacity: 0.85,
      zoomAttenuation: { from: 10, perStep: 0.08, floor: 0.5 },
    });
    // Durchgehender Niederschlags-Layer (RADOLAN-RV + ICON-D2). WebGL-Quad-
    // Layer: Frame-Wechsel = Textur-Upload (kein PNG-Decode) → flüssiger Slider.
    const rainLayer = new RainLayer({ id: NOWCAST_LAYER_ID, colorRamp: precipRainRamp, opacity: 0.85 });
    // Flow-Nowcast: eigener RainLayer für die advehierten Radar-Frames.
    const kiLayer = new RainLayer({ id: FLOW_NOWCAST_LAYER_ID, colorRamp: precipRainRamp, opacity: 0.85 });
    // Regenwahrscheinlichkeit (Ensemble-PoP): RainLayer wie der Niederschlag —
    // projektionskorrektes Warp-Mesh (DE1200, polar-stereografisch). Früher ein
    // ScalarLayer mit äquirektangulärem 2-Eck-Rechteck → bis ~160 km Versatz.
    const popLayer = new RainLayer({ id: POP_LAYER_ID, colorRamp: popRamp, opacity: 0.78 });
    // Vertrauens-Schleier (Kreuzschraffur) — über den Datenschichten.
    const confidenceLayer = new ConfidenceLayer({ id: CONFIDENCE_LAYER_ID, opacity: 0.8 });
    // Phase HD-1: three RainLayers on the native 1-km grids (DE1200 / INCA / rzc), only with the switch — without it the
    // layer list is the one before HD.
    const hd = hdRef.current;
    const hdLayers = hd.on ? [
      new RainLayer({ id: RADAR_HD_LAYER_IDS.DE, colorRamp: precipRainRamp, opacity: 0.85, filter: hd.filter, edge: hdEdgeRef.current }),
      new RainLayer({ id: RADAR_HD_LAYER_IDS.AT, colorRamp: precipRainRamp, opacity: 0.85, filter: hd.filter, edge: hdEdgeRef.current }),
      new RainLayer({ id: RADAR_HD_LAYER_IDS.CH, colorRamp: precipRainRamp, opacity: 0.85, filter: hd.filter, edge: hdEdgeRef.current }),
      // Phase NC: the grey veil over the unknown areas of the CH extrapolation (nearest texel, no edge rule, same zone mask).
      new RainLayer({ id: RADAR_HD_CH_UNKNOWN_LAYER_ID, colorRamp: RADAR_HD_UNKNOWN_RAMP as Record<number, string>, opacity: 0, filter: 'nearest' }),
    ] : [];
    layerRefs.current = { wind, temp: tempLayer, gust: gustLayer, clouds: cloudLayer, precip: precipLayer, rain: rainLayer, confidence: confidenceLayer, ki: kiLayer, pop: popLayer, thunder: thunderLayer, lightningfc: lightningFcLayer, snow: snowLayer, rotation: rotationLayer,
      ...(hd.on ? { hdDe: hdLayers[0], hdAt: hdLayers[1], hdCh: hdLayers[2], hdChUnknown: hdLayers[3] } : {}) };
    // Phase R250: the tile layers are made when a tile is shown (`showFine`) — a new map starts without any.
    hd250LayersRef.current = new Map();
    fineRef.current = freshFine();
    // One console line with the load times of this map call (`map/loadTimes.ts`).
    const loadTimes = new LoadTimes(() => {
      const on = activeNowRef.current;
      const parts: LoadPart[] = ['map'];
      if (on.has('wind')) parts.push('wind');
      if (on.has('nowcast')) parts.push('DE', 'AT', 'CH');
      if (on.has('nowcast') && hd250Ref.current && fineRef.current.expect) parts.push('fine');
      return parts;
    }, () => wind.watchFrameRate());
    fineRef.current.loadTimes = loadTimes;
    // The particles start behind the first weather picture (wind colours or a country radar), 3 s at the latest.
    wind.holdParticles(3000);
    map.once('load', () => loadTimes.drawn('map'));
    let onRadarDrawn: ((c: 'DE' | 'AT' | 'CH') => void) | null = null;   // `loadNowSource` waits for the own country's first picture
    const radarDrawn = (c: 'DE' | 'AT' | 'CH') => { loadTimes.drawn(c); onRadarDrawn?.(c); wind.releaseParticles(); };
    wind.onDraw = () => { loadTimes.drawn('wind'); wind.onDraw = null; wind.releaseParticles(); };
    if (hd.on) {
      (['DE', 'AT', 'CH'] as const).forEach((c, i) => {
        const l = hdLayers[i];
        l.onDraw = () => {
          radarDrawn(c); l.onDraw = null;
          if (c === 'DE') { fineRef.current.drawn = true; window.setTimeout(runFine, 0); }   // not inside the draw call
        };
      });
    } else {
      // The composite carries all three radars in one picture: a country counts once its source is there.
      rainLayer.onDraw = () => {
        if (nowcastRef.current || earlyRvRef.current) radarDrawn('DE');
        if (incaGridRef.current) radarDrawn('AT');
        if (meteoRadarRef.current) radarDrawn('CH');
        if (loadTimes.done) rainLayer.onDraw = null;
      };
    }
    // Phase DB: entsteht die Karte, während das Dashboard schon wieder vorn liegt, startet der Wind-Loop angehalten.
    if (suspendedRef.current) wind.setSuspended(true);
    // Niederschlag schon aktiv (z. B. per Teilen-Link): keine Wind-Einfärbung von Anfang an.
    if (precipActiveRef.current) wind.setShowHeatmap(false);
    if (wk) for (const l of [tempLayer, gustLayer, thunderLayer, lightningFcLayer, snowLayer, rotationLayer]) { l.visRange = { start: 0, end: 0 }; l.opacity = 0.93; }

    // Insert temp + clouds *under* the boundary/label layers of the OSM basemap so
    // country outlines, state borders and city labels stay readable on top of the
    // saturated heatmap (Windy-style). The lowest boundary layer differs per style
    // ('boundary_3' in positron, 'boundary_state' in dark) — `firstBoundaryLayerId` finds it either way.
    // These four compile their programs when they are added (temperature: as soon as its data is there, which the city values need
    // anyway) — on a phone up to a second in which the base map cannot draw. A view that does not show them gets an empty slot in
    // their place; the layer itself follows when it is switched on, or one by one once the map is quiet. Same place in the stack.
    const lazyLayers = new Map<string, { key: LayerKey; layer: maplibregl.CustomLayerInterface }>();
    const addOrHold = (key: LayerKey, layer: maplibregl.CustomLayerInterface, beforeId?: string) => {
      if (map.getLayer(layer.id) || map.getLayer(lazySlotId(layer.id))) return;
      if (activeNowRef.current.has(key)) { map.addLayer(layer, beforeId); return; }
      map.addLayer({ id: lazySlotId(layer.id), type: 'background', layout: { visibility: 'none' } }, beforeId);
      lazyLayers.set(layer.id, { key, layer });
    };
    const placeLazyLayer = (id: string) => {
      const held = lazyLayers.get(id), slot = lazySlotId(id);
      if (!held || !map.getLayer(slot)) return;
      map.addLayer(held.layer, slot);
      map.removeLayer(slot);
      map.setLayoutProperty(id, 'visibility', 'none');   // the visibility effect decides (it runs right after `ensureLazyLayers`)
      lazyLayers.delete(id);
    };
    /** Id to insert below the temperature layer, whether it is there or still held back. */
    const tempPlaceId = () => [tempLayer.id, lazySlotId(tempLayer.id)].find((id) => map.getLayer(id));
    const addLayers = () => {
      const beforeId = firstBoundaryLayerId(map);
      addOrHold('temp', tempLayer, beforeId);
      if (!map.getLayer(gustLayer.id)) map.addLayer(gustLayer, beforeId);
      // Gewitterpotenzial UNTER der Länder-Maske (wie temp/gust/precip) — der
      // Index soll auf DACH begrenzt bleiben, nicht kontinental durchscheinen.
      if (!map.getLayer(thunderLayer.id)) map.addLayer(thunderLayer, beforeId);
      // Blitz-Vorhersage UNTER der Länder-Maske (wie temp/gust/thunder) — das
      // Risiko soll auf DACH begrenzt bleiben, nicht kontinental durchscheinen.
      if (!map.getLayer(lightningFcLayer.id)) map.addLayer(lightningFcLayer, beforeId);
      // Schnee-Menge UNTER der Länder-Maske (wie temp/gust/precip) — auf DACH begrenzt.
      if (!map.getLayer(snowLayer.id)) map.addLayer(snowLayer, beforeId);
      // Rotationspotenzial UNTER der Länder-Maske (wie temp/gust/thunder) — die
      // Verdachtsflächen sollen auf DACH begrenzt bleiben, nicht kontinental durchscheinen.
      if (!map.getLayer(rotationLayer.id)) map.addLayer(rotationLayer, beforeId);
      if (!map.getLayer(precipLayer.id)) map.addLayer(precipLayer, beforeId);
      if (!map.getLayer(rainLayer.id)) map.addLayer(rainLayer, beforeId);
      // Phase HD-1: directly above the composite, under the Länder-Maske like it.
      for (const l of hdLayers) if (!map.getLayer(l.id)) map.addLayer(l, beforeId);
      if (!map.getLayer(kiLayer.id)) map.addLayer(kiLayer, beforeId);
      if (!map.getLayer(popLayer.id)) map.addLayer(popLayer, beforeId);
      addOrHold('clouds', cloudLayer, beforeId);
      addOrHold('wind', wind);
      // Schleier ZULETZT mit beforeId → liegt über den Datenschichten, aber unter
      // Grenzen/Beschriftungen (die lesbar bleiben sollen).
      addOrHold('confidence', confidenceLayer, beforeId);
      // Orientation layers (built-up veil, water outlines, rivers, motorways, city dots) ABOVE the weather layers
      // and the veil, still below boundaries, labels and the DACH mask — the same `beforeId`, inserted last.
      if (orientRef.current) addOrientationLayers(map, beforeId);
      // Schneefallgrenze (ML #2) — native GeoJSON-Linie: weißes Casing + blaue
      // Hauptlinie für Lesbarkeit über jedem Untergrund. Daten kommen aus dem
      // Build-Effekt; initial leer/unsichtbar.
      if (!map.getSource(SNOWLINE_SOURCE_ID)) {
        map.addSource(SNOWLINE_SOURCE_ID, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      }
      if (!map.getLayer(SNOWLINE_CASING_ID)) {
        map.addLayer({
          id: SNOWLINE_CASING_ID, type: 'line', source: SNOWLINE_SOURCE_ID,
          layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#ffffff', 'line-width': 4.5, 'line-opacity': 0.85 },
        });
      }
      if (!map.getLayer(SNOWLINE_LAYER_ID)) {
        map.addLayer({
          id: SNOWLINE_LAYER_ID, type: 'line', source: SNOWLINE_SOURCE_ID,
          layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
          paint: wk ? { 'line-color': '#ffffff', 'line-width': 1.2, 'line-opacity': 0.9 } : { 'line-color': '#1f4fd0', 'line-width': 2 },
        });
      }
      // Zellbahnen (Phase Z1/Z2) — Quelle, Sprites und acht Layer aus dem geteilten
      // Modul (RL1). Daten kommen aus dem Poll-Effekt; initial leer/unsichtbar.
      installCellLayers(map);
      // Hagel DE (Phase HA1) — Zellen mit Hagelsignal aus KONRAD3D. Bewusst OHNE
      // Zugspur/Trichter: das ist der Zellbahnen-Layer. Die CH-Rasterquelle
      // entsteht erst mit dem ersten Frame (sie braucht Ecken + Bild).
      if (!map.getSource(HAIL_DE_SOURCE_ID)) {
        map.addSource(HAIL_DE_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          // Trägt die Pflichtangaben BEIDER Hagelquellen, weil `image`-Sources
          // im Stilschema kein `attribution` kennen (s. CH-Effekt).
          attribution: `${KONRAD3D_HAIL_ATTRIBUTION} · ${METEOSWISS_HAIL_ATTRIBUTION}`,
        });
      }
      if (!map.getLayer(HAIL_DE_FILL_ID)) {
        map.addLayer({
          id: HAIL_DE_FILL_ID, type: 'fill', source: HAIL_DE_SOURCE_ID,
          filter: ['==', ['get', 'kind'], 'area'],
          layout: { visibility: 'none' },
          paint: { 'fill-color': HAIL_CELL_COLOR, 'fill-opacity': 0.3 },
        });
      }
      if (!map.getLayer(HAIL_DE_LINE_ID)) {
        map.addLayer({
          id: HAIL_DE_LINE_ID, type: 'line', source: HAIL_DE_SOURCE_ID,
          filter: ['==', ['get', 'kind'], 'area'],
          layout: { visibility: 'none', 'line-join': 'round' },
          paint: { 'line-color': HAIL_CELL_COLOR, 'line-width': 1.8 },
        });
      }
      if (!map.getLayer(HAIL_DE_DOT_ID)) {
        map.addLayer({
          id: HAIL_DE_DOT_ID, type: 'circle', source: HAIL_DE_SOURCE_ID,
          filter: ['==', ['get', 'kind'], 'dot'],
          layout: { visibility: 'none' },
          paint: {
            'circle-color': HAIL_CELL_COLOR,
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 3.5, 8, 5.5, 11, 7.5],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.4,
          },
        });
      }
      // Amtliche Warnungen (Phase W1 + W2) — Fläche + Umriss. Die Farbe steht
      // am Feature, deshalb `['get','color']` statt einer Rampe: für DE ist es
      // die amtliche `AREA_COLOR` aus der Meldung, für CH die aus der amtlichen
      // Gefahrenstufe abgeleitete Farbe (der Schweizer Feed führt kein
      // `AREA_COLOR`). `fill-sort-key` hebt die höhere Warnstufe nach oben,
      // damit eine Unwetterwarnung nie unter einer gelben Warnung verschwindet.
      if (!map.getSource(WARN_SOURCE_ID)) {
        map.addSource(WARN_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          // Beide Urheber, jeder in seiner eigenen Form. Der Schweizer Feed
          // führt KEINEN `LICENSE`-eventCode — die Attribution darf deshalb
          // nicht an einem leeren Lizenzfeld hängen, sondern steht fest.
          attribution: `${DWD_WARNINGS_ATTRIBUTION} · ${CH_WARNINGS_ATTRIBUTION} · ${AT_WARNINGS_ATTRIBUTION}`,
        });
      }
      if (!map.getLayer(WARN_FILL_ID)) {
        map.addLayer({
          id: WARN_FILL_ID, type: 'fill', source: WARN_SOURCE_ID,
          layout: { visibility: 'none', 'fill-sort-key': ['coalesce', ['get', 'sev'], 0] },
          // Bewusst durchscheinend: die Warnfläche ist großflächig (Landkreis)
          // und darf Radar/Temperatur darunter nicht unlesbar machen.
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.28 },
        });
      }
      if (!map.getLayer(WARN_LINE_ID)) {
        map.addLayer({
          id: WARN_LINE_ID, type: 'line', source: WARN_SOURCE_ID,
          layout: { visibility: 'none', 'line-join': 'round', 'line-sort-key': ['coalesce', ['get', 'sev'], 0] },
          paint: { 'line-color': ['get', 'color'], 'line-width': 1.6, 'line-opacity': 0.95 },
        });
      }
      // precipLayer bleibt UNTER der Länder-Maske (wie temp/wind/clouds) — die
      // Niederschlagsdaten sollen auf DACH begrenzt bleiben, nicht kontinental
      // durchscheinen (User-Report: Regen sichtbar über Slowenien/Belgien).
      applyVisibility();
      // Phase PF (M1): a radar source that arrived before the style was loaded (the early analysis frame) is drawn now —
      // the draw effect runs on the tick, the layers exist from here on.
      if (nowcastRef.current || earlyRvRef.current || incaGridRef.current || meteoRadarRef.current) setNowcastTick((t) => t + 1);
    };
    const applyVisibility = () => {
      const set: Record<string, boolean> = {
        wind: active.has('wind') && windShows(),
        clouds: active.has('clouds'),
        temperature: active.has('temp'),
        gust: active.has('gust'),
        [THUNDER_LAYER_ID]: active.has('thunder'),
        [LIGHTNINGFC_LAYER_ID]: active.has('lightningfc'),
        [SNOW_LAYER_ID]: active.has('snow'),
        [ROTATION_LAYER_ID]: active.has('rotation'),
        // „Niederschlag · jetzt–2 h": rein gemessenes Radar/Nowcast (Jan 2026-07-24).
        // Die Frame-Verfügbarkeit entscheidet zentral `precipCompositeReady`
        // (precipSource.ts, DACH-OR über die DE/AT/CH-Radarhorizonte) — jenseits des
        // Horizonts aus (keine Modellverlängerung). Der RainLayer ist die EINZIGE
        // Precip-Quelle (auch im Fusion-Modus); die Fusion-Modellhälfte ist raus.
        [NOWCAST_LAYER_ID]: active.has('nowcast') && precipFrameReady(forecastHour) && modelSourceRef.current.radar && !hdRef.current.on,
        // Phase HD-1: the native layers take the composite's place (same readiness rule); they only exist with the switch.
        // Phase NC: the unknown veil of the CH extrapolation follows the same rule (opacity does the rest).
        ...Object.fromEntries([...Object.values(RADAR_HD_LAYER_IDS), RADAR_HD_CH_UNKNOWN_LAYER_ID].map((id) => [
          id, hdRef.current.on && active.has('nowcast') && precipFrameReady(forecastHour) && modelSourceRef.current.radar,
        ])),
        // Phase R250: the 250-m tiles follow the DE 1-km layer's rule (they exist only with the switch; opacity does the rest).
        ...Object.fromEntries([...hd250LayersRef.current.keys()].map((id) => [
          id, active.has('nowcast') && precipFrameReady(forecastHour) && modelSourceRef.current.radar,
        ])),
        // Fusion-/Modell-Niederschlag (`precip-forecast`) stillgelegt → nie sichtbar.
        'precip-forecast': false,
        [SAT_LAYER_ID]: active.has('sat'),
        [LIGHTNING_LAYER_ID]: active.has('lightning'),
        [STATIONS_LAYER_ID]: active.has('stations') && !wk,   // the new surface writes the values themselves
        [CONFIDENCE_LAYER_ID]: active.has('confidence'),
        [SNOWLINE_CASING_ID]: active.has('snowline') && !wk,
        [SNOWLINE_LAYER_ID]: active.has('snowline'),
        // Zellbahnen: nur im belegten Fenster jetzt … +60 min. Steht der Slider
        // weiter vorn, ist der Layer AUS statt eine Aussage vorzutäuschen, für
        // die es keine Prognosespur gibt (D-04, Muster wie `nowcast` jenseits
        // des Radarhorizonts). Die Legende benennt genau das.
        ...Object.fromEntries(CELLS_LAYER_IDS.map((id) => [
          id, active.has('cells') && forecastHour * 60 <= CELLS_HORIZON_MIN,
        ])),
        // Hagel: beide Quellen sind reine ANALYSEN („jetzt"). Ab der ersten
        // Vorhersagestunde ist der Layer aus, statt einen alten Stand als
        // Aussage über die eingestellte Stunde auszugeben (D-04).
        ...Object.fromEntries(HAIL_LAYER_IDS.map((id) => [id, active.has('hail') && forecastHour === 0])),
        // Warnungen: KEINE Stundenschranke — anders als Radar-Analysen tragen
        // amtliche Warnungen ihre eigene Gültigkeit (`onset`/`expires`) und
        // reichen oft über den Slider hinaus. Gefiltert wird über die Daten
        // (`buildWarnFeatures` zur eingestellten Zeit), nicht über die
        // Sichtbarkeit: gilt zur gewählten Stunde nichts, ist die Quelle leer —
        // und die Legende sagt genau das.
        ...Object.fromEntries(WARN_LAYER_IDS.map((id) => [id, active.has('warnings')])),
        [FLOW_NOWCAST_LAYER_ID]: active.has('flownowcast') && modelSourceRef.current.radar,
        [POP_LAYER_ID]: active.has('poprob') && !wk && modelSourceRef.current.radar,
      };
      for (const id of Object.keys(set)) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', set[id] ? 'visible' : 'none');
        }
      }
      // precip-forecast/NOWCAST/FLOW_NOWCAST/POP bleiben UNTER der Länder-Maske
      // (wie temp/wind/clouds, s. addLayers) — Niederschlag soll auf DACH
      // begrenzt bleiben statt kontinental durchzuscheinen (User-Report).
      // Vertrauens-Schleier ÜBER den Datenschichten — sonst verdeckt das Radar
      // die Schraffur. Die Stationen bleiben darüber (nächster moveLayer).
      if (map.getLayer(CONFIDENCE_LAYER_ID)) map.moveLayer(CONFIDENCE_LAYER_ID);
      // Schneefallgrenze als Linie ganz oben (dünn → verdeckt nichts), über den
      // Rastern und dem Schleier.
      if (map.getLayer(SNOWLINE_CASING_ID)) map.moveLayer(SNOWLINE_CASING_ID);
      if (map.getLayer(SNOWLINE_LAYER_ID)) map.moveLayer(SNOWLINE_LAYER_ID, wk && map.getLayer(COUNTRY_MASK_LAYER_ID) ? COUNTRY_MASK_LAYER_ID : undefined);
      // Amtliche Warnungen über die Raster, aber UNTER Zellbahnen/Hagel: die
      // Warnfläche ist großflächig und würde die kleinen Objekte sonst
      // überdecken. Kein Rangurteil — nur Lesbarkeit.
      for (const id of WARN_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
      // Zellbahnen über die Raster heben (sonst verdeckt das Radar den Trichter),
      // in Zeichenreihenfolge — die Stationen bleiben darüber (nächster moveLayer).
      for (const id of CELLS_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
      // Hagel darüber: ein Hagelsignal darf von keiner Datenschicht verdeckt
      // werden. Reihenfolge CH-Raster → DE-Fläche → Umriss → Punkt.
      for (const id of HAIL_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
      // Stations live ON TOP of everything (including the country mask and
      // any precipitation overlay). Re-hoisting last keeps the markers
      // reachable regardless of init order.
      if (map.getLayer(STATIONS_LAYER_ID)) map.moveLayer(STATIONS_LAYER_ID);
    };
    if (map.isStyleLoaded()) { addLayers(); void initOverlays(); }
    // Phase PF (M9, audit/performance-2026-10-10.md §6): the layers go in at `style.load`, not `load` — `load` also waits for the
    // basemap tiles, sprite and glyphs, and the early radar frame waited with it. The 10.10. attempt was taken back because
    // the dim overlay still came at `load` and covered the radar; that overlay is gone, and `initOverlays` (DACH mask only)
    // moved to `style.load` too, so the stack order is the one from before.
    // Behind the first tile requests of the base map, which adding the layers (up to 0.9 s) would otherwise hold back.
    else afterFirstTiles(map, () => { if (abort.signal.aborted) return; addLayers(); void initOverlays(); });
    ensureLazyLayersRef.current = (on) => {
      if (abort.signal.aborted) return;
      for (const [id, { key }] of [...lazyLayers]) if (on.has(key)) placeLazyLayer(id);
    };
    const whenIdle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
    const placeNext = () => {
      const id = abort.signal.aborted ? undefined : lazyLayers.keys().next().value;
      if (id === undefined) return;
      placeLazyLayer(id);
      if (lazyLayers.has(id)) return;   // its slot is gone (style changed): leave it to the switch
      whenIdle(placeNext);
    };
    map.once('idle', () => { whenIdle(placeNext); });

    mapRef.current = map;
    mapLoadedRef.current = false;
    map.once('load', () => { mapLoadedRef.current = true; });
    if (!profile && !embedded) setHintMap(map);
    setCoverMap(map);
    if (import.meta.env.DEV) {
      (window as unknown as { __map: MapLibreMap }).__map = map;
      // Phase HD gate G2 (`scripts/radar-hd-pixelcheck.mjs`): the radar frames the map draws right now, so the oracle
      // renders the same bytes. DEV only, read-only.
      (window as unknown as { __precipSources: () => unknown }).__precipSources = () => ({
        rv: nowcastRef.current, inca: incaGridRef.current, rzc: meteoRadarRef.current, hd: hdRef.current, masks: hdMaskRef.current,
        early: earlyRvRef.current,   // Phase PF (M1): the early analysis frame while the stack is loading (DEV, read-only)
      });
    }

    const abort = new AbortController();

    // Zweistufiges Laden des IDW-Rasterers (Phase A grob/schnell, Phase B voll).
    // Läuft NUR für Modelle ohne nativen GRIB2-Pfad (`MODEL_ID_TO_CHOICE`);
    // native/ICON-D2 rendern direkt und brauchen ihn nicht — dann ist
    // `modelChoiceRef.current` null und die Funktion kehrt sofort zurück.
    const loadOpenMeteo = async () => {
      const choice = modelChoiceRef.current;
      if (!choice) return;
      const applyForecast = (r: DwdForecastResult, tempLayerRef: ScalarLayer) => {
        forecastRef.current = r;
        setFusionError(false);          // Raster da → etwaigen Fallback-Indikator löschen
        setForecast(r);
        const h0 = r.hours[0]?.layers;
        // Wind kommt ausschließlich nativ aus ICON-D2 (installWind) — der
        // Rasterer speist den Wind-Layer nicht, daher hier kein Wind-Status.
        // Temp-Status + DEM nur, solange das native ICON-D2-Temp noch nicht
        // geladen ist (sonst überschriebe das DACH-DEM das ICON-Bounds-DEM →
        // uv-Versatz im Lapse-Shader).
        // keine Referenzzeit: der IDW-Rasterer reicht den Lauf der Quelle nicht
        // durch (die Adapter kennen ihn, `FusedForecast` trägt ihn nicht) → die
        // Anzeige beschriftet die Abrufzeit (V-19); ein `runAt` gehört in `ref:`.
        if (h0?.temperature && !iconD2TempRef.current) updateStatus('temp', { ok: { model: r.model, fetchedAt: r.fetchedAt } });
        if (r.demImage && !iconD2TempRef.current) tempLayerRef.setDem(r.demImage);
      };

      try {
        // Phase A — schnelle Vorschau: kleineres Gitter, weniger Stunden und
        // ohne Gauß-Glättung der Nicht-Temp-Variablen. Phase B legt danach die
        // volle Auflösung nach.
        const fast = await loadFusedForecast({
          signal: abort.signal,
          temperatureRange: TEMP_RANGE,
          hours: 6,
          denseCols: 80,
          denseRows: 64,
          quickMode: true,
          country: location.country,
          modelChoice: choice,
        });
        if (abort.signal.aborted) return;
        applyForecast(fast, tempLayer);

        // Phase B — full quality (background, scheduled after first paint)
        // We use queueMicrotask + a small timeout so React has a chance
        // to commit the Phase-A state before we monopolise the main
        // thread with the heavier compute.
        setTimeout(() => {
          if (abort.signal.aborted) return;
          loadFusedForecast({
            signal: abort.signal,
            temperatureRange: TEMP_RANGE,
            hours: FORECAST_HOURS,
            // Auflösung reduziert (war Default 160×128) UND quickMode an: das
            // gridded Fusion-Feld wird NICHT mehr gerendert (Layer-Raster nativ
            // aus ICON-D2, Stadt-Labels aus dem nativen Temp-Gitter, der
            // Fusion-Niederschlag-Layer ist dauerhaft unsichtbar). Es bleibt nur
            // ein seltener Temp-Fallback + die Slider-Stunden. quickMode spart das
            // Nicht-Temp-Gaussian-Smoothing + die temporale Median-Phase, die
            // kleinere Auflösung den Spatial-Kernel — zusammen ~⅓ der bisherigen
            // 12,7 s Phase-B-Main-Thread-Last (= weniger Jank beim Layer-Laden).
            denseCols: 100,
            denseRows: 80,
            quickMode: true,
            country: location.country,
            modelChoice: choice,
          }).then((full) => {
            if (abort.signal.aborted) return;
            applyForecast(full, tempLayer);
          }).catch((err) => {
            if ((err as { name?: string })?.name === 'AbortError') return;
            // Phase A already painted; full-quality failure is silent.
          });
        }, 80);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : String(err);
        // Fusion-Load gescheitert → nicht-blockierender Fallback-Indikator; die
        // fusion-gewählten Layer rendern via fusionActiveFor weiter nativ (nicht leer).
        setFusionError(true);
        // Wind hängt nicht mehr an der Fusion → nur Temp (Fusion-Fallback) melden.
        updateStatus('temp', { err: msg });
      }
    };

    // Satellite raster layer — sits BELOW everything else (right above the
    // dim overlay) so heatmaps and wind particles render on top.
    const installSatelliteLayer = (product: SatelliteProduct) => {
      const meta = satelliteSourceMeta(product);
      const apply = () => {
        if (map.getLayer(SAT_LAYER_ID)) map.removeLayer(SAT_LAYER_ID);
        if (map.getSource(SAT_SOURCE_ID)) map.removeSource(SAT_SOURCE_ID);
        map.addSource(SAT_SOURCE_ID, {
          type: 'raster',
          tiles: [meta.template],
          tileSize: 512,
          minzoom: 0,
          maxzoom: 8,
          attribution: meta.attribution,
        });
        // Order: just above the country mask, below the radar / heatmaps /
        // wind layers so the satellite image acts as a "backdrop" the
        // weather data renders on top of.
        const beforeId = tempPlaceId();
        map.addLayer(
          {
            id: SAT_LAYER_ID,
            type: 'raster',
            source: SAT_SOURCE_ID,
            paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 },
            layout: { visibility: active.has('sat') ? 'visible' : 'none' },
          },
          beforeId,
        );
        // keine Referenzzeit: das Capture-Datum kommt erst mit dem WMS-TIME-Fetch
        // eine Zeile weiter unten. Bis dahin nennt die Anzeige ausdrücklich die
        // Abrufzeit (V-19), statt einen Datenstand zu behaupten.
        updateStatus('sat', { ok: { model: meta.title, fetchedAt: Date.now() } });
        // P2-2: echtes Capture-Datum aus WMS-TIME nachladen → „Stand HH:MM".
        void fetchWmsLatestTime(meta.layerLocalName).then((t) => {
          if (t) updateStatus('sat', { ok: { model: meta.title, fetchedAt: Date.now(), ref: measuredRef(t.getTime()) } });
        });
      };
      if (mapLoadedRef.current || map.isStyleLoaded()) apply();
      else map.once('load', apply);
    };

    // DACH weather-station network — circle markers with click-popup. Sits
    // on top of every raster/heatmap layer so the user can always reach them.
    const installStationsLayer = async () => {
      const apply = async () => {
        if (map.getLayer(STATIONS_LAYER_ID)) map.removeLayer(STATIONS_LAYER_ID);
        if (map.getSource(STATIONS_SOURCE_ID)) map.removeSource(STATIONS_SOURCE_ID);
        map.addSource(STATIONS_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          attribution:
            'Stationen: DWD · GeoSphere Austria · MeteoSwiss',
        });
        map.addLayer({
          id: STATIONS_LAYER_ID,
          type: 'circle',
          source: STATIONS_SOURCE_ID,
          paint: {
            // Coloured by source: DWD blue, TAWES red-orange, SMN green
            'circle-color': [
              'match', ['get', 'source'],
              'dwd_obs', '#1f6fd8',
              'tawes',   '#e94e1b',
              'smn',     '#2e9c4d',
              '#888',
            ],
            // Bigger, more visible markers so they pop out of the dimmed
            // background. White outline gives a 'pin'-feel against any
            // heatmap underneath.
            'circle-radius': [
              'interpolate', ['linear'], ['zoom'],
              4, 3.5,
              6, 5.0,
              8, 7.0,
              11, 9.0,
            ],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.6,
            'circle-opacity': 1.0,
          },
          layout: { visibility: active.has('stations') ? 'visible' : 'none' },
        });
        // Stations must render on top of the country-mask polygon (which
        // sits last in the style stack and would otherwise hide them) —
        // moveLayer with no beforeId lifts the circle layer to the very top.
        map.moveLayer(STATIONS_LAYER_ID);

        // Fetch data and push into the source.
        try {
          const data = await fetchDachStations(abort.signal);
          const src = map.getSource(STATIONS_SOURCE_ID);
          if (src) (src as unknown as { setData: (d: StationsFeatureCollection) => void }).setData(data);
          if (wk) setWkStations(data);
          // keine Referenzzeit: jede Station meldet zu ihrer eigenen Zeit; eine
          // gemeinsame Messzeit gibt es nicht (`dachStations.ts` führt keine mit).
          updateStatus('stations', {
            ok: { model: `${data.features.length} Stationen · DWD + TAWES + SMN`, fetchedAt: data.fetchedAt },
          });
        } catch {
          updateStatus('stations', { err: 'Stationen konnten nicht geladen werden' });
        }
      };
      if (mapLoadedRef.current || map.isStyleLoaded()) { await apply(); }
      else map.once('load', () => { void apply(); });
    };

    // Click handler — opens a small popup with the clicked station's live
    // readings. For DWD stations the metadata is already in the feature, but
    // the actual values are NOT — those get lazy-fetched here via
    // /current_weather?source_id=X (one quick request per click).
    let stationPopup: maplibregl.Popup | null = null;
    const stationClickHandler = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const f = e.features?.[0];
      if (!f || wk) return;   // the new surface shows stations and warnings in its place card
      const p = f.properties as StationFeatureProperties;
      if (stationPopup) stationPopup.remove();
      stationPopup = new maplibregl.Popup({ offset: 10, closeButton: true, maxWidth: '260px' })
        .setLngLat(e.lngLat)
        .setHTML(renderStationPopup(p, p.temperature == null && p.source === 'dwd_obs'))
        .addTo(map);
      // For DWD stations: fetch the live observation in the background and
      // re-render the popup body when it lands. /current_weather is keyed
      // by the DWD-internal station id (not the BrightSky source id, which
      // only resolves the synop variant of a station).
      if (p.source === 'dwd_obs' && p.dwdStationId) {
        void fetchDwdStationLive(String(p.dwdStationId)).then((live) => {
          if (!stationPopup) return;
          stationPopup.setHTML(renderStationPopup({ ...p, ...live }, false));
        }).catch(() => {
          if (!stationPopup) return;
          stationPopup.setHTML(renderStationPopup(p, false, 'Live-Werte konnten nicht geladen werden'));
        });
      }
    };
    map.on('click', STATIONS_LAYER_ID, stationClickHandler);
    map.on('mouseenter', STATIONS_LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', STATIONS_LAYER_ID, () => { map.getCanvas().style.cursor = ''; });

    // Zellbahnen — Klick auf den Zell-Schwerpunkt öffnet den Steckbrief.
    // Eigener Popup-Slot, damit Stationen und Zellen gleichzeitig nutzbar
    // bleiben (Funktionserhalt: der Stations-Popup wird nicht verdrängt).
    let cellPopup: maplibregl.Popup | null = null;
    const cellClickHandler = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const f = e.features?.[0];
      if (!f) return;
      if (cellPopup) cellPopup.remove();
      cellPopup = new maplibregl.Popup({ offset: 10, closeButton: true, maxWidth: '280px' })
        .setLngLat(e.lngLat)
        .setHTML(renderCellPopup(f.properties as unknown as CellFeatureProperties))
        .addTo(map);
    };
    map.on('click', CELLS_DOT_LAYER_ID, cellClickHandler);
    map.on('mouseenter', CELLS_DOT_LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', CELLS_DOT_LAYER_ID, () => { map.getCanvas().style.cursor = ''; });

    // Hagel DE — Klick auf Zellfläche oder Punkt öffnet den Hagel-Steckbrief.
    let hailPopup: maplibregl.Popup | null = null;
    const hailClickHandler = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const f = e.features?.[0];
      if (!f) return;
      if (hailPopup) hailPopup.remove();
      hailPopup = new maplibregl.Popup({ offset: 10, closeButton: true, maxWidth: '280px' })
        .setLngLat(e.lngLat)
        .setHTML(renderHailPopup(f.properties as unknown as HailCellProperties))
        .addTo(map);
    };
    for (const id of [HAIL_DE_DOT_ID, HAIL_DE_FILL_ID]) {
      map.on('click', id, hailClickHandler);
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
    }

    // Amtliche Warnungen — Klick auf die Fläche öffnet ALLE Warnungen dieses
    // Punktes. `e.features` liefert bereits sämtliche Treffer des Layers unter
    // dem Cursor; sie werden nach Warnstufe absteigend sortiert und vollständig
    // gezeigt. Nur die oberste zu nehmen würde eine gültige amtliche Warnung
    // verschweigen (audit/wetterwarnungen.md §5.5/§7.3).
    let warnPopup: maplibregl.Popup | null = null;
    const warnClickHandler = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const feats = e.features ?? [];
      if (!feats.length || wk) return;
      const seen = new Set<string>();
      const props: WarnFeatureProperties[] = [];
      for (const f of feats) {
        const p = f.properties as unknown as WarnFeatureProperties;
        // Ein Gebiet kann als MultiPolygon mehrere Treffer liefern — dieselbe
        // Meldung darf im Steckbrief nur einmal stehen.
        const key = `${p.id}|${p.areaDesc}`;
        if (seen.has(key)) continue;
        seen.add(key);
        props.push(p);
      }
      props.sort((a, b) => (b.sev ?? 0) - (a.sev ?? 0));
      if (warnPopup) warnPopup.remove();
      warnPopup = new maplibregl.Popup({ offset: 10, closeButton: true, maxWidth: '320px' })
        .setLngLat(e.lngLat)
        .setHTML(renderWarnPopup(props))
        .addTo(map);
    };
    map.on('click', WARN_FILL_ID, warnClickHandler);
    map.on('mouseenter', WARN_FILL_ID, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', WARN_FILL_ID, () => { map.getCanvas().style.cursor = ''; });

    // ------------------------------------------------------------------
    // Niederschlag-Button → durchgehender Forecast über den WebGL-RainLayer.
    //
    //   DE/AT: 0–2 h RADOLAN-RV (DWD, tar.bz2) → ab +2 h ICON-D2.
    //   CH:    „jetzt" MeteoSwiss-Radar rzc (RR) → ab >0 h ICON-D2 (INCA-
    //          Forecast ist nicht offen verfügbar, ICON-CH1 unstrukturiert).
    //   Decode → kompakte Uint8-Werte-Grids; der Slider-Effekt tauscht den
    //   Frame per Textur-Upload (kein PNG). RainLayer liegt schon im Stack;
    //   hier nur Daten laden + über die Maske heben.
    // ------------------------------------------------------------------
    const hoistRain = () => {
      // NOWCAST/FLOW_NOWCAST/POP bleiben UNTER der Länder-Maske (s. addLayers) —
      // nur die Stationen werden weiterhin über alles gehoben (Klickbarkeit).
      if (map.getLayer(STATIONS_LAYER_ID)) map.moveLayer(STATIONS_LAYER_ID);
    };
    // CH-„jetzt": MeteoSwiss-Radar rzc.
    // LE2/H7: das Landesradar des gesuchten Orts lädt mit Standardpriorität,
    // die beiden Nachbarn mit `'low'` — das Komposit bleibt vollständig, nur
    // der Wettlauf um die Leitung im Startfenster entfällt (LE0 §3 D).
    const prioFor = (country: 'DE' | 'AT' | 'CH') =>
      (countryRef.current === country ? undefined : { priority: 'low' as const });
    // Phase HD-1: ownership mask of the loaded grid (worker, memoised per grid); a tick redraws once it is there. Off = nothing.
    const hdMask = (c: 'DE' | 'AT' | 'CH', kind: 'radolan' | 'inca' | 'rzc', corners: QuadCorners, w: number, h: number) => {
      if (!hdRef.current.on) return;
      // Phase NC: the zone mask (product split with a transition band) instead of the ownership mask by country.
      void (ncRef.current ? zoneMaskOffMain : countryMaskOffMain)(kind, corners, w, h).then((m) => {
        if (abort.signal.aborted) return;
        hdMaskRef.current[c] = m;
        setNowcastTick((t) => t + 1);
      }).catch(() => { /* without a mask the layer draws the whole grid — the composite stays the named fallback */ });
    };
    // ND-6: a failed country radar is named in the composite status (and stays named until its next good load); the plain
    // error status remains for the case that NO source is there.
    const noteRadarFail = (c: 'DE' | 'AT' | 'CH', msg: string) => {
      radarFailRef.current[c] = msg;
      if (!nowcastRef.current && !earlyRvRef.current && !incaGridRef.current && !meteoRadarRef.current) updateStatus('nowcast', { err: msg });
      else setCompositeStatus();
    };
    // Loaded (with its derived product) or failed: the motion fields start once all three are through.
    const radarSettled = (c: 'DE' | 'AT' | 'CH') => {
      if (abort.signal.aborted) return;
      radarSettledRef.current.add(c);
      flowPumpRef.current();
    };
    const loadRzc = async () => {
      try {
        meteoRadarRef.current = await fetchRzcLatest(abort.signal, prioFor('CH'));
        delete radarFailRef.current.CH;
        // Faster full load (31.10.): the extrapolation's bytes start now, next to the off-main prime below — before, they
        // waited for it (behind the worker queue of the other radars). Set and ticked exactly where it was.
        const ncP = ncRef.current ? fetchRzcNowcast(ncRadarImgStamp(meteoRadarRef.current.validAt.getTime()), abort.signal, prioFor('CH')).catch(() => null) : null;
        // Index-Map off-main vorwärmen (s. PrecipCompositor.primeCh) — VOR dem
        // Tick, damit build() im Render-Pfad gleich den warmen Cache trifft statt
        // den Newton-Solver synchron nachzuholen.
        if (compositorRef.current) await compositorRef.current.primeCh(meteoRadarRef.current);
        hdMask('CH', 'rzc', meteoRadarRef.current.corners, meteoRadarRef.current.width, meteoRadarRef.current.height);
        hoistRain();
        setNowcastTick((t) => t + 1);
        setCompositeStatus();
        // Phase NC: the extrapolation behind the analysis (24 × 5 min) — after the analysis is on the map; null = as before.
        if (ncP) {
          const nc = await ncP;
          if (abort.signal.aborted) return;
          rzcNcRef.current = nc;
          setNowcastTick((t) => t + 1);
          setCompositeStatus();
        }
      } catch {
        if (!abort.signal.aborted) noteRadarFail('CH', 'MeteoSchweiz-Radar nicht erreichbar');
      } finally { radarSettled('CH'); }
    };
    // DE-Nowcast: DWD RADOLAN-RV (0–2 h).
    // Phase PF (M1): the analysis frame arrives and is decoded before the 24 forecast frames (`fetchRvFromImg`); the map
    // draws it right away (composite at „jetzt" and the HD-DE layer), everything else waits for the full stack as before.
    const onEarlyRv = async (a: RvAnalysisEarly) => {
      if (abort.signal.aborted || nowcastRef.current) return;
      const rv: RvNowcast = { runAt: a.runAt, frames: [a.frame], corners: a.corners };
      earlyRvRef.current = rv;
      if (compositorRef.current) await compositorRef.current.primeDe(rv);
      if (abort.signal.aborted || nowcastRef.current || earlyRvRef.current !== rv) return;
      hdMask('DE', 'radolan', rv.corners, a.frame.width, a.frame.height);
      // the frame can be here before the style is loaded (`moveLayer` throws then) — the tick must not depend on it
      try { hoistRain(); } catch { /* style not loaded yet: `addLayers` hoists and ticks when it runs */ }
      setNowcastTick((t) => t + 1);
      setCompositeStatus();
    };
    // Phase RN (audit/radar-nur-datenrepo.md): the composite comes from the data repo only, so the newest slot is not there
    // before its gate — the reader says when to ask again (`rvFollowUpInMs`), ahead of the 5-min tick below (which is
    // phase-locked to the mount and would otherwise stay one slot behind for the whole session).
    let rvFollowTimer = 0;
    const loadRv = async () => {
      const offEarly = onRvAnalysisEarly((a) => { void onEarlyRv(a); });
      try {
        nowcastRef.current = await fetchRvNowcast(abort.signal, prioFor('DE'));
        earlyRvRef.current = null;
        delete radarFailRef.current.DE;
        window.clearTimeout(rvFollowTimer);
        const followIn = rvFollowUpInMs(nowcastRef.current.runAt.getTime());
        if (followIn != null) rvFollowTimer = window.setTimeout(() => { if (!abort.signal.aborted && document.visibilityState === 'visible') void loadRv(); }, followIn);
        if (compositorRef.current) await compositorRef.current.primeDe(nowcastRef.current);
        if (nowcastRef.current.frames[0]) hdMask('DE', 'radolan', nowcastRef.current.corners, nowcastRef.current.frames[0].width, nowcastRef.current.frames[0].height);
        hoistRain();
        setNowcastTick((t) => t + 1);
        setCompositeStatus();
      } catch {
        if (!abort.signal.aborted) noteRadarFail('DE', 'RADOLAN-RV nicht erreichbar');
      } finally { offEarly(); radarSettled('DE'); }
    };
    // AT-Nowcast: GeoSphere INCA-Grid (0–3 h, 15-min, 1 km).
    const loadInca = async () => {
      try {
        incaGridRef.current = await fetchIncaGrid(abort.signal, prioFor('AT'));
        delete radarFailRef.current.AT;
        // Faster full load (31.10.): the 5-min refinement's bytes start now, next to the off-main prime (see `loadRzc`).
        const g5P = ncRef.current ? fetchInca5m(incaGridRef.current.stamp ?? null, abort.signal, prioFor('AT')).catch(() => null) : null;
        if (compositorRef.current) await compositorRef.current.primeAt(incaGridRef.current);
        if (incaGridRef.current.frames[0]) hdMask('AT', 'inca', incaGridRef.current.corners, incaGridRef.current.frames[0].width, incaGridRef.current.frames[0].height);
        hoistRain();
        setNowcastTick((t) => t + 1);
        setCompositeStatus();
        // Phase NC: the run refined to 5 min (picked by validity time) — after the run is on the map; null = INCA by lead as before.
        if (g5P) {
          const g5 = await g5P;
          if (abort.signal.aborted) return;
          inca5Ref.current = g5;
          setNowcastTick((t) => t + 1);
          setCompositeStatus();
        }
      } catch {
        if (!abort.signal.aborted) noteRadarFail('AT', 'GeoSphere INCA nicht erreichbar');
      } finally { radarSettled('AT'); }
    };
    // ALLE drei Landesradare laden (nicht nur das des gesuchten Orts) — das
    // DACH-Komposit zeigt jedes über seinem Land, egal wo der Ort liegt.
    const loadNowSource = async () => {
      // With HD the composite is invisible: no compositor ⇒ no `prime…` below, the radar picture is drawn at once.
      if (!hdRef.current.on && !compositorRef.current) compositorRef.current = new PrecipCompositor();
      // Phase PF (M10): the radar of the place FIRST, the two neighbours after it — on mobile 4G the three slots (RV 5,4 MB,
      // INCA 1,5 MB, rzc) shared one line and the own radar came last; `prioFor` alone (fetch priority) did not order the bytes.
      // The composite still shows every radar over its country, only the order of arrival changes.
      const jobs = {
        DE: () => (nowcastRef.current ? null : loadRv()),
        AT: () => (incaGridRef.current ? null : loadInca()),
        CH: () => (meteoRadarRef.current ? null : loadRzc()),
      } as const;
      const own: keyof typeof jobs = countryRef.current in jobs ? (countryRef.current as keyof typeof jobs) : 'DE';
      // ND-4: the small GeoSphere `/metadata` call (1,4 s TTFB measured) starts now, next to the own radar, instead of
      // serially after it — another host, no bytes on the CDN line; the AT reader consumes the running answer.
      if (own !== 'AT' && !incaGridRef.current) warmIncaMeta('low');
      // The neighbours start with the first own picture on the map (not after the whole own forecast); without one — the own
      // radar failed, the layer is hidden, the tab is in the background — when the own load is through.
      const drawn = new Promise<void>((resolve) => { onRadarDrawn = (c) => { if (c === own) resolve(); }; });
      const ownJob = jobs[own]();
      await Promise.race([Promise.resolve(ownJob), drawn]);
      onRadarDrawn = null;
      await Promise.allSettled((Object.keys(jobs) as Array<keyof typeof jobs>).filter((c) => c !== own).map((c) => jobs[c]()).concat(ownJob).filter(Boolean) as Promise<void>[]);
      setCompositeStatus();
    };
    // Refresh-Intervall: alle bereits geladenen Quellen erneuern.
    const refreshNowSource = () => {
      if (nowcastRef.current) void loadRv();
      if (incaGridRef.current) void loadInca();
      if (meteoRadarRef.current) void loadRzc();
    };
    // Gemeinsamer Status: welche Landesradare aktuell beitragen. Rein gemessenes
    // Radar/Nowcast (Jan 2026-07-24) — KEINE ICON-D2-Modellverlängerung mehr.
    const setCompositeStatus = () => scheduleNowcast(false, writeCompositeStatus);
    const writeCompositeStatus = () => {
      if (abort.signal.aborted) return;
      const parts: string[] = [];
      if (nowcastRef.current ?? earlyRvRef.current) parts.push('DE RADOLAN');
      // Phase RA (`audit/radar-aufloesung.md` §2): what each radar can do on the time axis — INCA starts at +15 min and has
      // no analysis (so no look-back), rzc is a measurement without a nowcast (nothing beyond „jetzt").
      // Phase NC: the derived products say what they are — INCA refined to 5 min ("now" = the frame nearest to now, with the
      // run's age), buscosun's extrapolation of the rzc analysis (+2 h, unknown areas grey); without them the words before.
      if (inca5Ref.current) {
        const ageMin = Math.max(0, Math.round((Date.now() - inca5Ref.current.refAt.getTime()) / 60_000));
        parts.push(`AT ${INCA_5M_LABEL} (Lauf ${inca5Ref.current.refAt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}, vor ${ageMin} min; kein Rückblick)`);
      } else if (incaGridRef.current) parts.push('AT INCA (ab +15 min, kein Rückblick)');
      if (rzcNcRef.current) parts.push(`CH ${rzcNcRef.current.label || RZC_NC_LABEL} (bis +2 h, ${RZC_NC_UNKNOWN_WORD})`);
      else if (meteoRadarRef.current) parts.push('CH rzc (nur Messung)');
      // Phase R250: the DE analyses come on fine tiles (250 m / 500 m by what the screen shows, `radarFineLevel`).
      // Phase RG: the status names the display threshold (measured, `RADAR_DISPLAY_MIN_MMH`); `?rmin=` shows the compared value.
      const rminText = hdRef.current.on ? ` · ab ${rminRef.current.toFixed(2).replace('.', ',')} mm/h` : '';
      // Phase SE (E-SE-3): the slot says whether the mirror's echo filter took echoes without precipitation out of the drawn plane
      // (channel 2 of the dual frames = what the HD layers draw; the composite `?hd=0` and `?hdv2=0` show every echo).
      const clutterCells = hdRef.current.on ? (nowcastRef.current?.clutter?.cells ?? 0) : 0;
      const clutterText = clutterCells > 0 ? ' · Echos ohne Niederschlag ausgeblendet' : '';
      // Phase RA-250 (`audit/radar-aufloesung.md`): the level on screen is named (250 m / 500 m / 1 km) — `?hd=0` is the lat/lon
      // composite (600 × 512, 2,2 × 1,3–1,5 km), not a 1-km grid.
      const noteWords = radarHd250NoteText(hd250NoteRef.current);
      const gridText = !hdRef.current.on ? ' · Komposit 600 × 512 (≈ 2 km, kein 1-km-Gitter)' : ` · ${noteWords || '1-km-Gitter (HD)'}`;
      // ND-6: a country radar that failed is named — the empty area is „nicht erreichbar", not „trocken".
      const failText = (['DE', 'AT', 'CH'] as const).filter((c) => radarFailRef.current[c]).map((c) => `${c}: ${radarFailRef.current[c]}`).join(' · ');
      const model = parts.length ? `DACH-Komposit · ${parts.join(' · ')}${gridText}${rminText}${clutterText}${failText ? ` · ${failText}` : ''}` : '';
      setRvClutterCells(clutterCells);
      // V-19: Das Komposit ist so alt wie sein ÄLTESTER Teil (konservativ). DE
      // (RADOLAN-RV) und CH (rzc, ODIM-/what) weisen eine Messzeit aus; das
      // AT-INCA-Grid tut es nicht (`geosphereIncaGrid.ts` parst nur `leadtime`)
      // → es geht bewusst NICHT in die Referenz ein, statt sie zu erfinden.
      // Liefert keine Quelle eine Messzeit, bleibt `ref` leer und die Anzeige
      // beschriftet die Abrufzeit als Abrufzeit.
      const ref = oldestRef([
        measuredRef((nowcastRef.current ?? earlyRvRef.current)?.runAt.getTime()),
        measuredRef(meteoRadarRef.current?.validAt.getTime()),
      ]);
      if (model) updateStatus('nowcast', { ok: { model, fetchedAt: Date.now(), ref: ref ?? undefined } });
    };
    compositeStatusRef.current = setCompositeStatus;   // RA-250 / SE: re-worded when the switch or the tile note changes
    // ICON-D2 (Forecast) im Hintergrund nachladen — GRIB2 dekodieren ist
    // langsamer (~mehrere Sekunden), läuft progressiv. Re-Render-Coalescing
    // (wie installWind/installClouds): jeder Progress-Frame würde sonst
    // MapView + PrecipCompositor.build() (DACH-weites 600×512-Komposit) neu
    // rendern lassen — bei ~27 Schritten ein Re-Render-Sturm (gemessen als
    // Haupttreiber der verbliebenen Blockade NACH dem GRIB-Worker-Offload,
    // nicht der Decode selbst). Nur der ERSTE Frame tickt (sofort sichtbar);
    // der finale Tick nach dem `await` liefert ohnehin den vollständigen Stand.
    // Phase RN-2/RN-3 (audit/radar-nur-datenrepo.md §8, §9): the ICON-D2 layers with images in the data repo come from there
    // only. When one was not readable after the reader's own attempts (`IconD2NotInRepo`), the map asks again a minute later —
    // three times at most per layer and mount (before, GRIB from the DWD stepped in; the 30-min refresh below only renews a
    // layer that is already there).
    const d2Retry = new Map<string, { left: number; timer: number }>();
    const retryNotInRepo = (key: string, err: unknown, again: () => void): void => {
      if (!(err instanceof IconD2NotInRepo) || abort.signal.aborted) return;
      const r = d2Retry.get(key) ?? { left: 3, timer: 0 };
      d2Retry.set(key, r);
      if (r.left-- <= 0) return;
      window.clearTimeout(r.timer);
      r.timer = window.setTimeout(() => { if (!abort.signal.aborted) again(); }, 60_000);
    };
    const installIconD2 = async () => {
      try {
        let firstD2 = true;
        const d2 = await fetchIconD2Precip(abort.signal, (partial) => {
          iconD2Ref.current = partial;
          if (firstD2) {
            firstD2 = false;
            // Index-Map off-main vorwärmen (s. PrecipCompositor.primeD2), dann
            // erst ticken — sonst holt build() den Newton-Solver synchron nach.
            void (async () => {
              if (!hdRef.current.on) {
                if (!compositorRef.current) compositorRef.current = new PrecipCompositor();
                await compositorRef.current.primeD2(partial);
              }
              setNowcastTick((t) => t + 1);
            })();
          }
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // Testmodus: Jetzt-Fenster (0…+2h nach Slider-Move)
        iconD2Ref.current = d2;
        if (compositorRef.current) await compositorRef.current.primeD2(d2);
        setNowcastTick((t) => t + 1);
        setCompositeStatus();
      } catch (err) {
        // nicht fatal — die „jetzt"-Quelle deckt 0 h weiter ab.
        retryNotInRepo('precip', err, () => { void installIconD2(); });
      }
    };

    // Wolken-Layer: ICON-D2 Multi-Layer (tief/mittel/hoch) progressiv laden. Deckt
    // DE/AT/CH geografisch ab → kein Länderbranch nötig. Frames in eigenen Ref.
    const installClouds = async () => {
      // Status schon beim ersten Frame (aktuelle Lage sichtbar) auf „ok" setzen,
      // statt bis zum vollständigen Stack-Load „wird geladen…" zu zeigen.
      let statusShown = false;
      const markReady = (runAt: Date) => {
        if (statusShown) return;
        statusShown = true;
        updateStatus('clouds', { ok: { model: 'DWD ICON-D2 Wolken tief/mittel/hoch · 2,2 km', fetchedAt: Date.now(), ref: runRef(runAt) } });
      };
      try {
        let firstCloud = true;
        const c = await fetchIconD2CloudStack(abort.signal, (partial) => {
          iconD2CloudsRef.current = partial;
          if (firstCloud) { firstCloud = false; setNowcastTick((t) => t + 1); } // Tick-Coalescing (s. Wind)
          if (partial.frames.length > 0) markReady(partial.runAt);
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // Testmodus: Jetzt-Fenster (0…+2h nach Slider-Move)
        iconD2CloudsRef.current = c;
        setNowcastTick((t) => t + 1);
        markReady(c.runAt);
      } catch {
        if (!statusShown) updateStatus('clouds', { err: 'ICON-D2 Wolken nicht erreichbar' });
      }
    };

    // Wind-Layer: natives ICON-D2 u/v-10m-Gitter (2,2 km) progressiv laden und
    // den Layer damit füttern (ersetzt das coarse Open-Meteo-Punktgrid der
    // Fusion). Deckt DE/AT/CH geografisch ab → kein Länderbranch nötig.
    const installWind = async () => {
      // Nebenläufigen Doppel-Load verhindern (s. windLoadingRef). Refresh (30 min)
      // läuft weiter, weil dann nicht „loading". Synchron VOR jedem await gesetzt →
      // greift auch, wenn zwei Effects im selben Tick feuern.
      if (windLoadingRef.current) return;
      windLoadingRef.current = true;
      try {
      // Sofort-Erstpaint aus dem localStorage-Cache (letzter „jetzt"-Frame, ggf.
      // paar h alt) — die Partikel erscheinen so unmittelbar beim Seitenaufruf,
      // statt ~2 s auf den Netz-Fetch zu warten. Wird vom frischen Gitter ersetzt.
      if (!iconD2WindRef.current) {
        const cached = await loadWindNowCache();
        const windL = layerRefs.current.wind;
        // Nur malen, wenn Surface auch wirklich die aktive Höhe ist — sonst würde
        // der verzögerte Sofort-Paint eine Druckflächen-Ansicht übermalen.
        if (cached && windL && !iconD2WindRef.current && !abort.signal.aborted && windLevelRef.current === 'surface') {
          windL.setWindData(cached.image, {
            width: cached.width, height: cached.height,
            uMin: cached.uMin, uMax: cached.uMax, vMin: cached.vMin, vMax: cached.vMax,
            uvBounds: cached.uvBounds, upsample: windUpsampleOf(cached),
          });
          windDrawnRef.current = 'surface';
        }
      }
      try {
        // Re-Render-Coalescing (Map-TBT): onProgress feuert pro Frame (~13×).
        // Jeder setNowcastTick rendert die große MapView + ~5 nowcastTick-Effekte
        // neu → bei 13–24 Frames pro Quelle ein Re-Render-Sturm (DER Haupttreiber
        // der Mount-Blockade, NICHT der Decode — gemessen ~20 ms/Feld). Wir ticken
        // nur beim ERSTEN Frame (sofort sichtbar) und am ENDE (alle Frames für den
        // Slider da); Zwischen-Frames aktualisieren still nur die Ref.
        let firstWind = true;
        const wd = await fetchIconD2Wind(
          abort.signal,
          (partial) => {
            iconD2WindRef.current = partial;
            if (firstWind) { firstWind = false; setNowcastTick((t) => t + 1); }
          },
          // Ein einzelner Tick, wenn der ferne Horizont im Hintergrund fertig ist —
          // sonst bliebe eine Slider-Parkposition jenseits des nahen Horizonts auf
          // dem geclampten Frame stehen, bis der Nutzer erneut interagiert.
          () => { if (!abort.signal.aborted) setNowcastTick((t) => t + 1); },
          // Testmodus: nur das Jetzt-Fenster (0 h beim Start; nach dem ersten
          // Slider-Move bis +NOWONLY_AHEAD_H). Eingebettet ausgenommen.
          { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current },
        );
        iconD2WindRef.current = wd;
        setNowcastTick((t) => t + 1);
        if (wd.frames[0]) saveWindNowCache(wd.frames[0], wd.uvBounds, wd.hd === true); // für den nächsten Sofort-Start
        if (windLevelRef.current === 'surface') updateStatus('wind', { ok: { model: windModelLabel(wd), fetchedAt: Date.now(), ref: runRef(wd.runAt) } });
      } catch (err) {
        // nicht fatal — beim nächsten Aufruf greift der Cache erneut. Ladezeit (10.11.): kein stiller Fehler mehr — der
        // Layer-Status sagt es (der Sofort-Platzhalter aus dem Cache bleibt sonst unkommentiert als „aktuell" stehen).
        if (!abort.signal.aborted && !iconD2WindRef.current && windLevelRef.current === 'surface') updateStatus('wind', { err: 'ICON-D2 Wind nicht erreichbar' });
        retryNotInRepo('wind', err, () => { void installWindRef.current?.(); });
      }
      } finally {
        // Nach dem NAHEN Horizont zurücksetzen (der ferne lädt im Hintergrund
        // weiter); ein späterer Refresh/Reaktivieren darf dann neu laden.
        windLoadingRef.current = false;
        // StrictMode-/Abort-Race (wie installTemp): abgebrochener Lauf holt den
        // frischen Installer nach, statt den Layer hängen zu lassen.
        if (abort.signal.aborted && !iconD2WindRef.current) {
          setTimeout(() => { void installWindRef.current?.(); }, 0);
        }
      }
    };
    installWindRef.current = installWind;

    // Temperatur-Layer: natives ICON-D2 t_2m-Gitter (2,2 km) + hsurf-DEM-Korrektur
    // progressiv laden (ersetzt die Fusion-Temperatur). Das DEM-Bild gilt für die
    // ICON-Bounds → einmalig per setDem aktivieren; danach speist der Slider-Effekt
    // die stündlichen Frames. Deckt DE/AT/CH geografisch ab → kein Länderbranch.
    const installTemp = async () => {
      // Nebenläufigen Doppel-Load verhindern (s. tempLoadingRef). Synchron VOR jedem
      // await gesetzt → greift auch, wenn Aktivierungs-Effekt + requestIdleCallback im
      // selben Tick feuern. Der 30-min-Refresh läuft weiter, weil dann nicht „loading".
      if (tempLoadingRef.current) return;
      tempLoadingRef.current = true;
      try {
        // Tick-Coalescing wie bei Wind (Re-Render-Sturm vermeiden). Temp lädt am
        // Mount IMMER (Stadt-Labels), also auch auf der Default-Karte relevant.
        let firstTemp = true;
        const td = await fetchIconD2Temp(abort.signal, (partial) => {
          iconD2TempRef.current = partial;
          if (firstTemp) { firstTemp = false; layerRefs.current.temp?.setDem(partial.demImage); setNowcastTick((t) => t + 1); }
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // Testmodus: Jetzt-Fenster (0…+2h nach Slider-Move)
        iconD2TempRef.current = td;
        layerRefs.current.temp?.setDem(td.demImage);
        setNowcastTick((t) => t + 1);
        updateStatus('temp', { ok: { model: 'DWD ICON-D2 t_2m · 2,2 km', fetchedAt: Date.now(), ref: runRef(td.runAt) } });
      } catch (err) {
        // nicht fatal — die Fusion-Temperatur deckt weiter ab. Ladezeit (10.11.): im Layer-Status benannt statt verschluckt.
        if (!abort.signal.aborted && !iconD2TempRef.current) updateStatus('temp', { err: 'ICON-D2 Temperatur nicht erreichbar' });
        retryNotInRepo('temp', err, () => { void installTempRef.current?.(); });
      } finally {
        tempLoadingRef.current = false;
        // StrictMode-/Abort-Race: Läuft DIESER (abgebrochene) Installer aus,
        // nachdem sein Guard den parallelen Neustart des Remounts verschluckt
        // hat, den frischen Installer nachholen. `installTempRef` zeigt dann auf
        // den neuen Mount; nach echtem Unmount ist sie genullt (Cleanup) → no-op.
        if (abort.signal.aborted && !iconD2TempRef.current) {
          setTimeout(() => { void installTempRef.current?.(); }, 0);
        }
      }
    };
    installTempRef.current = installTemp;

    // Windböen-Layer: natives ICON-D2 vmax_10m-Gitter (0–24 h) progressiv laden.
    // Eigene Schicht, kein DEM-Refinement; speist sich über den Slider-Effekt.
    const installGust = async () => {
      try {
        let firstGust = true;
        const gd = await fetchIconD2Gust(abort.signal, (partial) => {
          iconD2GustRef.current = partial;
          if (firstGust) { firstGust = false; setNowcastTick((t) => t + 1); } // Tick-Coalescing (s. Wind)
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // Testmodus: Jetzt-Fenster (0…+2h nach Slider-Move)
        iconD2GustRef.current = gd;
        setNowcastTick((t) => t + 1);
        updateStatus('gust', { ok: { model: 'DWD ICON-D2 vmax_10m · 2,2 km', fetchedAt: Date.now(), ref: runRef(gd.runAt) } });
      } catch (err) {
        updateStatus('gust', { err: 'ICON-D2 Böen nicht erreichbar' });
        retryNotInRepo('gust', err, () => { void installGust(); });
      }
    };
    installGustRef.current = installGust;

    // Gewitterpotenzial-Layer (Feature F1): fusioniertes ICON-D2-cape_ml×cin_ml×lpi-
    // Gitter (0–12 h) progressiv laden. Eigenständiger ScalarLayer; speist sich
    // über den Slider-Effekt. Wird NUR hier (lazy) geladen — beim ersten Aktivieren.
    const installThunder = async () => {
      try {
        let firstThunder = true;
        const td = await fetchIconD2Thunder(abort.signal, (partial) => {
          iconD2ThunderRef.current = partial;
          if (firstThunder) { firstThunder = false; setNowcastTick((t) => t + 1); } // Tick-Coalescing (s. Wind/Böen)
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // H13: Jetzt-Fenster wie Wind/Temp/Böen
        iconD2ThunderRef.current = td;
        setNowcastTick((t) => t + 1);
        updateStatus('thunder', { ok: { model: 'DWD ICON-D2 cape_ml·cin_ml·lpi · 2,2 km', fetchedAt: Date.now(), ref: runRef(td.runAt) } });
      } catch (err) {
        updateStatus('thunder', { err: 'ICON-D2 Gewitterpotenzial nicht erreichbar' });
        retryNotInRepo('thunder', err, () => { void installThunder(); });
      }
    };
    installThunderRef.current = installThunder;

    // Blitz-Vorhersage-Layer (Feature F2): natives ICON-D2 lpi_max-Gitter (0–12 h)
    // progressiv laden. Eigenständiger ScalarLayer; speist sich über den Slider-
    // Effekt. Wird NUR hier (lazy) geladen — beim ersten Aktivieren, nie eager.
    const installLightningFc = async () => {
      try {
        let firstLpi = true;
        const ld = await fetchIconD2Lpi(abort.signal, (partial) => {
          iconD2LightningFcRef.current = partial;
          if (firstLpi) { firstLpi = false; setNowcastTick((t) => t + 1); } // Tick-Coalescing (s. Wind/Böen)
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // H13: Jetzt-Fenster wie Wind/Temp/Böen
        iconD2LightningFcRef.current = ld;
        setNowcastTick((t) => t + 1);
        updateStatus('lightningfc', { ok: { model: 'DWD ICON-D2 lpi_max · 2,2 km', fetchedAt: Date.now(), ref: runRef(ld.runAt) } });
      } catch (err) {
        updateStatus('lightningfc', { err: 'ICON-D2 Blitz-Vorhersage nicht erreichbar' });
        retryNotInRepo('lightningfc', err, () => { void installLightningFc(); });
      }
    };
    installLightningFcRef.current = installLightningFc;

    // Schnee-Layer (Feature F4): natives ICON-D2 h_snow (Schneedecke) bzw.
    // snow_gsp+snow_con (Neuschnee) progressiv laden — modusabhängig (snowModeRef).
    // Eigenständiger ScalarLayer; speist sich über den Slider-Effekt. Wird NUR hier
    // (lazy) geladen — beim ersten Aktivieren + bei Modus-Wechsel, nie eager. Ein
    // Seq-Guard verwirft Stale-Callbacks eines abgelösten Modus-Laufs.
    const installSnow = async () => {
      const mode = snowModeRef.current;
      const seq = ++snowSeqRef.current;
      try {
        let firstSnow = true;
        const sd = await fetchIconD2Snow(mode, abort.signal, (partial) => {
          if (seq !== snowSeqRef.current) return; // abgelöst (Modus gewechselt)
          iconD2SnowRef.current = partial;
          if (firstSnow) { firstSnow = false; setNowcastTick((t) => t + 1); } // Tick-Coalescing
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // H13: Jetzt-Fenster wie Wind/Temp/Böen
        if (seq !== snowSeqRef.current) return;
        iconD2SnowRef.current = sd;
        setNowcastTick((t) => t + 1);
        updateStatus('snow', { ok: { model: mode === 'depth' ? 'DWD ICON-D2 h_snow · 2,2 km' : 'DWD ICON-D2 snow_gsp · 2,2 km', fetchedAt: Date.now(), ref: runRef(sd.runAt) } });
      } catch (err) {
        if (seq === snowSeqRef.current) {
          updateStatus('snow', { err: 'ICON-D2 Schnee nicht erreichbar' });
          retryNotInRepo('snow', err, () => { void installSnow(); });
        }
      }
    };
    installSnowRef.current = installSnow;

    // Rotationspotenzial-Layer (Feature F5): fusioniertes+geglättetes ICON-D2
    // uh_max×uh_max_low×sdi_2-Gitter (1–12 h) progressiv laden. Eigenständiger
    // ScalarLayer (nüchterne Violett-Palette); speist sich über den Slider-Effekt.
    // Wird NUR hier (lazy) geladen — beim ersten Aktivieren, nie eager.
    const installRotation = async () => {
      try {
        let firstRot = true;
        const rd = await fetchIconD2Rotation(abort.signal, (partial) => {
          iconD2RotationRef.current = partial;
          if (firstRot) { firstRot = false; setNowcastTick((t) => t + 1); } // Tick-Coalescing (s. Wind/Böen)
        }, { nowOnly: START_NOW_ONLY && !embedded, aheadHours: forecastAheadHRef.current }); // H13: Jetzt-Fenster wie Wind/Temp/Böen
        iconD2RotationRef.current = rd;
        setNowcastTick((t) => t + 1);
        updateStatus('rotation', { ok: { model: 'DWD ICON-D2 uh_max·uh_max_low·sdi_2 · 2,2 km', fetchedAt: Date.now(), ref: runRef(rd.runAt) } });
      } catch (err) {
        updateStatus('rotation', { err: 'ICON-D2 Rotationspotenzial nicht erreichbar' });
        retryNotInRepo('rotation', err, () => { void installRotation(); });
      }
    };
    installRotationRef.current = installRotation;

    // Lightning seen by the MTG satellite (EUMETSAT, served by DWD) — about the last five minutes.
    const installLightningLayer = () => {
      const apply = () => {
        if (map.getLayer(LIGHTNING_LAYER_ID)) map.removeLayer(LIGHTNING_LAYER_ID);
        if (map.getSource(LIGHTNING_SOURCE_ID)) map.removeSource(LIGHTNING_SOURCE_ID);
        map.addSource(LIGHTNING_SOURCE_ID, {
          type: 'raster',
          tiles: [lightningTileTemplate()],
          tileSize: 512,
          minzoom: 0,
          maxzoom: 10,
          attribution: LIGHTNING_ATTRIBUTION,
        });
        // Lightning sits above the satellite backdrop and the radar, but
        // below the heatmaps + wind particles. The flashes are sparse so
        // the underlying weather products stay readable.
        const beforeId =
          tempPlaceId() ??
          (map.getLayer(cloudLayer.id) ? cloudLayer.id : undefined);
        map.addLayer(
          {
            id: LIGHTNING_LAYER_ID,
            type: 'raster',
            source: LIGHTNING_SOURCE_ID,
            paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 0 },
            layout: { visibility: active.has('lightning') ? 'visible' : 'none' },
          },
          beforeId,
        );
        // keine Referenzzeit: wie beim Satelliten kommt sie erst mit WMS-TIME (s. u.).
        updateStatus('lightning', { ok: { model: LIGHTNING_MODEL, fetchedAt: Date.now() } });
        // P2-2: echtes Capture-Datum aus WMS-TIME nachladen → „Stand HH:MM".
        void fetchWmsLatestTime(LIGHTNING_LAYER_LOCAL).then((t) => {
          if (t) updateStatus('lightning', { ok: { model: LIGHTNING_MODEL, fetchedAt: Date.now(), ref: measuredRef(t.getTime()) } });
        });
      };
      if (mapLoadedRef.current || map.isStyleLoaded()) apply();
      else map.once('load', apply);
    };

    reloadForecastRef.current = loadOpenMeteo;
    // Leichtgewichtige Slider-Zeitbasis SOFORT (nur Zeitstempel, keine Quellen) —
    // statt die teure gridded Fusion eager zu laden. Die echte Fusion lädt lazy
    // erst bei Temp-Aktivierung (siehe Temp-Effect). Native Layer (Wind/Wolken/
    // Niederschlag/Temp) speisen sich ohnehin selbst.
    // Testmodus „Nur-Jetzt": Zeitbasis wieder da, aber auf +NOWONLY_AHEAD_H
    // gekappt (Slider „jetzt … +2 h"). Die Frames dieses Fensters laden NICHT
    // hier, sondern erst beim ersten Slider-Move (siehe forecastAheadHRef-Effekt) —
    // und dann nur für aktive Grid-Layer. Beim Start (Slider=0) genügt der
    // Jetzt-Bracket, den die Layer ohnehin laden.
    // V-SH-13: Verlangt die URL eine Stunde jenseits des Jetzt-Fensters, taugt
    // die 3-Stunden-Basis nicht — sie würde die Stunde gleich wieder klemmen
    // (s. Kommentar an `forecastAheadHRef`). Dann die volle Basis; ohne `t=`
    // bleibt es beim kurzen Erstbild.
    const sharedAhead = Math.max(0, initialHour ?? 0) > NOWONLY_AHEAD_H;
    const sliderHours = (START_NOW_ONLY && !embedded && !sharedAhead) ? NOWONLY_AHEAD_H + 1 : FORECAST_HOURS;
    setForecast({
      hours: Array.from({ length: sliderHours }, (_, h) => ({
        timestamp: new Date(Date.now() + h * 3_600_000),
        layers: {} as DwdForecastResult['hours'][number]['layers'],
      })),
      fetchedAt: Date.now(),
      uvBounds: [0, 0, 1, 1],
      model: '',
    });
    // Satellit + Blitze lazy (eigene Effects) statt eager — nimmt 2× WMS-TIME-
    // Fetch + 2 Raster-Sources aus dem Mount-Burst, der sonst mit dem Wind-Hero
    // um Main-Thread + die 6-pro-Host-Verbindungen konkurriert.
    installSatelliteRef.current = () => installSatelliteLayer(satProductRef.current);
    installLightningRef.current = installLightningLayer;
    // Stationen lazy (eigener Effect) statt eager — spart ~150 SMN/TAWES-Requests.
    installStationsRef.current = installStationsLayer;
    // Niederschlag lazy: erst beim Aktivieren laden. Land-passende „jetzt"-
    // Quelle zuerst (schnell), ICON-D2-Forecast danach im Hintergrund.
    // With HD the veil „Sicherheit" is the only reader of the ICON-D2 precipitation; switching it on runs this installer again.
    const wantIconD2 = () => !hdRef.current.on || activeNowRef.current.has('confidence');
    installNowcastRef.current = async () => {
      await loadNowSource();
      if (!iconD2Ref.current && wantIconD2()) void installIconD2();
    };
    installCloudsRef.current = installClouds;
    // Testmodus: der ICON-D2-Niederschlag-Forecast allein (ohne Radar-Reload) —
    // vom Slider-Move genutzt, um das Fenster mit +2h neu zu laden.
    installIconD2Ref.current = installIconD2;
    // Fusion nur auffrischen, wenn sie überhaupt (lazy) angefordert wurde.
    const t1 = window.setInterval(() => {
      if (fusionRequestedRef.current) void loadOpenMeteo();
    }, FORECAST_REFRESH_MS);
    // RV/rzc publizieren alle 5 min — die land-passende „jetzt"-Quelle frisch
    // nachladen (nur falls bereits aktiviert/geladen).
    const t9 = window.setInterval(refreshNowSource, 5 * 60 * 1000);
    // ICON-D2 läuft alle 3 h — alle 30 min auf einen neueren Lauf prüfen.
    // Refresh-KOORDINATOR (vorher: fünf separate Intervalle t10–t14, die je nebenläufig
    // installXxx() → resolveLatestRun() feuerten). Am 30-min-Tick sind sharedRun/runCache
    // (3-min-TTL) abgelaufen → ohne Koordination starten alle geladenen Layer gleichzeitig
    // ihre eigene 6er-Rückwärtssuche (sharedRun ist beim Start aller noch null). Hier wird
    // der jüngste Lauf EINMAL aufgelöst (sharedRun/runCache warm), dann fächern nur die
    // Per-Param-Fetches der tatsächlich geladenen Layer auf (Ref-Präsenz = „geladen").
    // Die alten active.has(...)-Guards lasen `active` aus der Mount-Closure (deps []) =
    // stale → Temp/Böen wurden faktisch nie per Interval aufgefrischt; die Ref-Gates
    // beheben das und sind konsistent mit t10/t11 (die schon nur auf die Ref gaten).
    const refreshIconD2Layers = async () => {
      const jobs: Array<() => Promise<void>> = [];
      if (iconD2Ref.current) {
        if (wantIconD2()) jobs.push(installIconD2);
        else iconD2Ref.current = null;   // not refreshed while unread ⇒ loaded afresh when the veil comes back
      }
      if (iconD2CloudsRef.current) jobs.push(installClouds);
      if (iconD2WindRef.current) jobs.push(installWind);
      if (iconD2TempRef.current) jobs.push(installTemp);
      if (iconD2GustRef.current) jobs.push(installGust);
      if (iconD2ThunderRef.current) jobs.push(installThunder);
      if (iconD2LightningFcRef.current) jobs.push(installLightningFc);
      if (iconD2SnowRef.current) jobs.push(installSnow);
      if (iconD2RotationRef.current) jobs.push(installRotation);
      if (jobs.length === 0) return;
      // Lauf einmal vorab auflösen → sharedRun/runCache sind warm, wenn die Installer
      // starten (jeder trifft dann seinen Param mit einer Directory-Probe statt einer
      // nebenläufigen Rückwärtssuche). t_2m ist immer ein gültiger Param.
      try { await resolveLatestRun('t_2m', abort.signal, 'temp'); } catch { /* Installer lösen selbst auf */ }
      for (const job of jobs) void job();
    };
    const tD2 = window.setInterval(() => { void refreshIconD2Layers(); }, 30 * 60 * 1000);
    // Satellite refresh every 30 min — the data only updates every 3 h but
    // the WMS endpoint reissues the freshest tile each time, so a refresh
    // covers the case where the user keeps the tab open across a 3 h slot.
    const t3 = window.setInterval(() => {
      if (satLoadedRef.current) installSatelliteLayer(satProductRef.current);
    }, 30 * 60 * 1000);
    // One picture covers about five minutes: asked for as often, otherwise flashes in between would never show.
    const t4 = window.setInterval(() => {
      if (lightningLoadedRef.current) installLightningLayer();
    }, 5 * 60 * 1000);
    // Stations refresh every 10 min (DWD obs cadence is 10 min; TAWES same).
    const t7 = window.setInterval(() => {
      if (stationsLoadedRef.current) void installStationsLayer();
    }, 10 * 60 * 1000);

    return () => {
      abort.abort();
      loadTimes.dispose();
      window.clearTimeout(fineRef.current.timer);
      window.cancelAnimationFrame(fineRef.current.raf);
      // Installer-Refs nullen: die Abort-Nachhol-Retries (installTemp/-Wind,
      // StrictMode-Race) dürfen nach echtem Unmount nichts mehr anstoßen. Beim
      // StrictMode-Remount weist der neue Effekt-Lauf sie sofort wieder zu.
      installTempRef.current = null;
      installWindRef.current = null;
      window.clearInterval(t1);
      window.clearInterval(t3);
      window.clearInterval(t4);
      window.clearInterval(t9);
      window.clearTimeout(rvFollowTimer);
      for (const r of d2Retry.values()) window.clearTimeout(r.timer);
      window.clearInterval(tD2);
      window.clearInterval(t7);
      markerRef.current?.remove();
      if (profile) profileCbRef.current.onMapReady?.(null);
      map.remove();
      mapRef.current = null;
      setHintMap(null);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Only move the marker; leave the camera where the user has it. The
    // country-default overview already framed the area on first load, and
    // when the user navigates from one location to another we don't want
    // their zoom level reset on every search.
    // (Jan 2026-11-13: the deck search moves the camera itself, `onDeckSearchSelect`; a location that arrives over the
    // route — link, back button — still leaves the camera alone.)
    if (wk) return;   // its pin is drawn with the names
    if (overview) { if (!profile) { markerRef.current?.remove(); markerRef.current = null; } return; }
    if (markerRef.current) markerRef.current.setLngLat([location.lon, location.lat]);
    else if (!profile) markerRef.current = new maplibregl.Marker({ color: '#4a7dff' }).setLngLat([location.lon, location.lat]).addTo(map);
  }, [location.lat, location.lon, overview, profile, wk]);

  // Jan 2026-11-13: a hit of the deck search frames the map on it — a region on its extent, a place on a town-level zoom.
  const onDeckSearchSelect = useCallback((l: Location) => {
    const map = mapRef.current;
    if (map) {
      const narrow = map.getContainer().clientWidth < 768;
      // Same free edges as the DACH overview: time deck / bottom sheet below, search bar above.
      const padding = wk ? wkInsets(map.getContainer().clientWidth, map.getContainer().clientHeight, window.matchMedia(MOBILE_MAP_MEDIA_QUERY).matches) : narrow ? { top: 70, bottom: 190, left: 14, right: 14 } : { top: 58, bottom: 130, left: 34, right: 34 };
      if (l.bbox) map.fitBounds([[l.bbox[0], l.bbox[1]], [l.bbox[2], l.bbox[3]]], { padding, maxZoom: SEARCH_PLACE_ZOOM, duration: 900 });
      else map.flyTo({ center: [l.lon, l.lat], zoom: SEARCH_PLACE_ZOOM, duration: 900, ...(wk ? { offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2] as [number, number] } : {}) });
    }
    onSelectLocation?.(l);
  }, [onSelectLocation, wk]);

  // Re-fetch the forecast whenever the user picks a different model in the
  // selector — the load function is held in a ref so the heavy map-setup
  // useEffect (with empty deps) doesn't remount.
  useEffect(() => {
    // Fusion nur neu laden, wenn sie überhaupt (lazy) angefordert wurde — sonst
    // löste dieser Effect sie schon am Mount (Initial-modelChoice) eager aus.
    if (!fusionRequestedRef.current) return;
    void reloadForecastRef.current?.();
  }, [modelChoice]);

  // Niederschlag lazy laden: beim Aktivieren (und bei Länderwechsel) die land-
  // passende Quelle ziehen. loadNowSource/installIconD2 laden nur, was fehlt.
  useEffect(() => {
    // Flow-Nowcast (DE) braucht die RADOLAN-RV-Frames als Eingabe → bei aktivem
    // Layer ebenfalls die land-passende Nowcast-Quelle ziehen.
    if (active.has('nowcast') || active.has('flownowcast') || (active.has('poprob') && !wk)) void installNowcastRef.current?.();
  }, [active, location.country]);

  // Wolken lazy laden: beim ersten Aktivieren die ICON-D2-CLCT-Frames ziehen.
  useEffect(() => {
    if (active.has('clouds') && !iconD2CloudsRef.current) void installCloudsRef.current?.();
  }, [active]);

  // Wind lazy nachladen: falls beim (Re-)Aktivieren noch kein natives Gitter da ist.
  useEffect(() => {
    if (active.has('wind') && !iconD2WindRef.current) void installWindRef.current?.();
  }, [active]);

  // Böen lazy laden: beim ersten Aktivieren das native ICON-D2-vmax_10m-Gitter ziehen.
  useEffect(() => {
    if (active.has('gust')) startLazyInstall('gust');
  }, [active]);

  // Gewitterpotenzial lazy laden (Feature F1, Jans Vorgabe): erst beim ersten
  // Aktivieren die drei ICON-D2-Felder ziehen — nie eager am Kartenstart.
  useEffect(() => {
    if (active.has('thunder')) startLazyInstall('thunder');
  }, [active]);

  // Blitz-Vorhersage lazy laden (Feature F2, Jans HARTE Vorgabe): erst beim ersten
  // Aktivieren das ICON-D2-lpi_max-Gitter ziehen — nie eager am Kartenstart.
  useEffect(() => {
    if (active.has('lightningfc')) startLazyInstall('lightningfc');
  }, [active]);

  // Schnee lazy laden (Feature F4, Jans HARTE Vorgabe): erst beim ersten Aktivieren
  // das ICON-D2-Schnee-Gitter ziehen — nie eager am Kartenstart.
  useEffect(() => {
    if (active.has('snow')) startLazyInstall('snow');
  }, [active]);

  // LZ1/M3 (audit/layer-ladezeit.md §7): sobald der Hero-Layer sein erstes Bild
  // hat (Wind oder Temperatur in der Ref), im Leerlauf die Jetzt-Schritte der
  // wahrscheinlich nächsten Layer in den HTTP-Cache holen — einmal je Mount,
  // nie eingebettet, nie vor dem ersten Bild (LE2: Priorität verteilt keine
  // Bandbreite, nur die Reihenfolge schützt den Hero-Layer).
  const prefetchDoneRef = useRef(false);
  // Abbruch NUR beim Unmount — nicht bei jedem Tick: der Effekt unten hängt an
  // `nowcastTick`, und ein Cleanup je Tick bräche den laufenden Prefetch nach
  // der ersten Datei ab (so gemessen im ersten A/B-Lauf: nur `gust-003` lag im
  // Cache, `gust-004` nicht).
  const prefetchAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => { prefetchAbortRef.current?.abort(); }, []);
  useEffect(() => {
    // Phase RR: das Niederschlags-Profil zeigt diese Layer nie — kein Vorab-Abruf (RADAR_PROFILE.prefetch).
    if (prefetchDoneRef.current || embedded || (profile && !RADAR_PROFILE.prefetch) || !lzEnabled()) return;
    // With the city temperatures from the file the t_2m grid no longer loads at the start — the file stands in as "first picture there".
    if (!iconD2WindRef.current && !iconD2TempRef.current && !(cityTemps && cityTemps !== 'pending')) return;
    prefetchDoneRef.current = true;
    const abort = new AbortController();
    prefetchAbortRef.current = abort;
    const run = () => {
      if (abort.signal.aborted) return;
      const skip = new Set<RepackFamily>();
      if (iconD2GustRef.current) skip.add('gust');
      if (iconD2ThunderRef.current) skip.add('thunder');
      if (iconD2RotationRef.current) skip.add('rotation');
      if (iconD2SnowRef.current) skip.add('snowDepth');
      if (iconD2LightningFcRef.current) skip.add('lightningfc');
      void prefetchNowLayers(skip, abort.signal);
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 4000 });
    else window.setTimeout(run, 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowcastTick, cityTemps]);

  // Rotationspotenzial lazy laden (Feature F5, Jans HARTE Vorgabe): erst beim ersten
  // Aktivieren die ICON-D2-uh_max/uh_max_low/sdi_2-Felder ziehen — nie eager am Start.
  useEffect(() => {
    if (active.has('rotation')) startLazyInstall('rotation');
  }, [active]);

  // Schnee-Modus-Wechsel (Feature F4): das jeweils ANDERE Feld LAZY nachladen —
  // nur wenn der Layer aktiv ist. Alten Frame-Stand verwerfen (Seq-Guard in
  // installSnow verhindert Stale-Overwrites) und die modusabhängige visRange am
  // Layer setzen. Feuert nicht am Mount (Layer initial inaktiv).
  useEffect(() => {
    if (!active.has('snow')) return;
    const snow = layerRefs.current.snow;
    if (snow && !wk) snow.visRange = SNOW_VIS_RANGE[snowMode];
    iconD2SnowRef.current = wk ? wkSnowRef.current[snowMode] ?? null : null;
    void installSnowRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snowMode]);

  // Stationen lazy laden: erst beim Aktivieren die DACH-Stationen (DWD/TAWES/SMN)
  // ziehen — vorher nicht (kein Default-Layer, ~150 SMN-CSVs).
  useEffect(() => {
    if (active.has('stations')) {
      stationsLoadedRef.current = true;
      void installStationsRef.current?.();
    }
  }, [active]);

  // Satellit lazy laden: erst beim Aktivieren die WMS-Raster-Source + das echte
  // Capture-Datum ziehen — nicht mehr eager am Mount (Kaltstart-Entlastung).
  useEffect(() => {
    if (active.has('sat')) {
      satLoadedRef.current = true;
      installSatelliteRef.current?.();
    }
  }, [active]);

  // Blitze lazy laden: erst beim Aktivieren.
  useEffect(() => {
    if (active.has('lightning')) {
      lightningLoadedRef.current = true;
      installLightningRef.current?.();
    }
  }, [active]);

  // Temperatur lazy laden: beim ersten Aktivieren das native ICON-D2-t_2m-Gitter
  // (+ hsurf-DEM) ziehen. Hier wird auch die gridded Fusion einmalig nachgeladen
  // (Temp-Fallback + Stadt-Temp-Labels) — sie läuft nicht mehr eager am Mount.
  useEffect(() => {
    // Stadt-Temperatur-Labels sind dauerhaft sichtbar (windy-Stil) → das native
    // ICON-D2-t_2m-Gitter (Werte + hsurf-Höhe) IMMER laden. Es ist aber SEKUNDÄR
    // ggü. dem sichtbaren Wetterlayer: am Mount konkurriert es sonst mit dem
    // Default-Layer (Wind) um den 4-Worker-bz2-Pool + Main-Thread und verzögert
    // dessen ersten Frame (gemessen: Temp-Fetches starten vor Wind). Daher das
    // Gitter — wenn Temp NICHT der aktive Layer ist — erst im Leerlauf nach dem
    // Hero-Layer laden (Labels ~1 s später, Hero dafür spürbar schneller).
    if (!iconD2TempRef.current) {
      if (active.has('temp')) {
        void installTempRef.current?.();
      } else if (!profile || RADAR_PROFILE.tempLabels || active.has('snowline')) {
        // City temperatures from the file (`cityTemps`): the grid and its 90 height tiles no longer load at the start.
        // The snow line still needs the grid at once; otherwise it loads only for the basemap's own places, which get a
        // temperature from zoom `PLACE_LABEL_MIN_ZOOM` and stand in no list. No file (null) ⇒ exactly as before, below.
        if (!active.has('snowline') && cityTemps !== null) {
          if (cityTemps === 'pending') return;
          const map = mapRef.current;
          if (!map) return;
          const check = () => { if (!iconD2TempRef.current && map.getZoom() >= PLACE_LABEL_MIN_ZOOM) void installTempRef.current?.(); };
          check();
          map.on('moveend', check);
          return () => { map.off('moveend', check); };
        }
        // Phase RR: im Niederschlags-Profil gibt es keine Stadt-Temperaturen — das t_2m-Gitter lädt dort nur, solange die
        // Schneefallgrenze es braucht (sie rechnet auf genau diesem Feld). Ohne Profil unverändert.
        // Stadt-Temperatur-Labels sind dauerhaft sichtbar (windy-Stil) → das
        // t_2m-Gitter (im Testmodus nur der Jetzt-Bracket) im Leerlauf NACH dem
        // Hero-Layer laden, damit die Labels echte aktuelle Werte zeigen. Jans
        // Vorgabe: Städte-Temperaturen beim Start anzeigen und dauerhaft halten
        // (auch im Testmodus „Nur-Jetzt" — Wind bleibt trotzdem der erste Frame).
        const ric: (cb: () => void) => void =
          typeof window.requestIdleCallback === 'function'
            ? (cb) => { window.requestIdleCallback(cb, { timeout: 2500 }); }
            : (cb) => { window.setTimeout(cb, 900); };
        ric(() => { if (!iconD2TempRef.current) void installTempRef.current?.(); });
      }
    }
  }, [active, cityTemps]);

  // Rasterer laden, sobald ein aktiver Layer auf ein Modell OHNE nativen
  // GRIB2-Pfad auflöst. Der Temperatur-Layer allein fordert ihn NICHT mehr an —
  // er rendert nativ (der frühere Fusions-Erstpaint-Fallback ist mit dem
  // Blend entfallen, Jans Entscheidung 2026-08-22).
  // Idempotent via fusionRequestedRef (der 10-min-Refresh übernimmt danach).
  useEffect(() => {
    if (fusionRequestedRef.current) return;
    const anyFusion = [...active].some((l) => isFusionCapable(l) && fusionFor(l));
    if (anyFusion) {
      fusionRequestedRef.current = true;
      void reloadForecastRef.current?.();
    }
  }, [active, modelSource]);

  // Shown, or asked for by the overview of the weather map.
  const snowlineOn = active.has('snowline') || wkWant.has('snowline'), popOn = active.has('poprob') && !wk;   // the new weather map takes the chance from buscosun Fusion
  // Vertrauens-Schleier (ML #1): gebündelte DACH-Stationsklimatologie lazy laden,
  // sobald „Sicherheit" zum ersten Mal aktiv ist. setNowcastTick stößt danach den
  // Build-Effekt an.
  useEffect(() => {
    if ((!active.has('confidence') && !snowlineOn) || climaFieldRef.current || climaFieldLoadingRef.current) return;
    // KEIN cancelled-Guard auf dem Erfolgspfad: unter React-StrictMode läuft der
    // Effekt doppelt mit Cleanup dazwischen — würde das Cleanup das Anwenden des
    // Resultats abbrechen, bliebe climaFieldRef null und der Schleier „lädt ewig".
    // Ref/Status nach (Re-)Mount zu setzen ist idempotent/harmlos.
    climaFieldLoadingRef.current = true;
    ClimaField.load()
      .then((cf) => {
        climaFieldRef.current = cf;
        // keine Referenzzeit: die Stationsklimatologie ist ein statisches
        // Bundle-Asset (30-Jahres-Normalen) — ein „Datenalter" wäre erfunden.
        updateStatus('confidence', { ok: { model: `KI · Klima-MOS · ${cf.size} DWD-Stationen`, fetchedAt: Date.now() } });
        setNowcastTick((t) => t + 1);
      })
      .catch(() => { climaFieldLoadingRef.current = false; updateStatus('confidence', { err: 'Klimatologie nicht ladbar' }); });
  }, [active, snowlineOn]);

  // Geteilte, gecachte Ensemble-PoP (siehe ensembleCacheRef). Liefert für (Fluss-
  // Lauf, Lead k) dasselbe prob-Feld an confidence-PoP UND poprob — eine Berechnung
  // statt zwei, und Re-Renders mit gleichem Lead treffen den Cache (LRU, 6 Einträge).
  const ensembleProbFor = useCallback((fl: { key: string; base: Float32Array; flow: Flow; intervalMin: number }, k: number): Float32Array => {
    const cache = ensembleCacheRef.current;
    const ckey = `${fl.key}|${k.toFixed(3)}`;
    const hit = cache.get(ckey);
    if (hit) { cache.delete(ckey); cache.set(ckey, hit); return hit; } // LRU-Touch
    const { prob } = advectEnsembleProb(fl.base, fl.flow, k);
    cache.set(ckey, prob);
    while (cache.size > 6) { const oldest = cache.keys().next().value; if (oldest === undefined) break; cache.delete(oldest); }
    return prob;
  }, []);

  // Vertrauens-Schleier neu rechnen, wenn sich Slider-Stunde, Daten oder der
  // aktive Layer ändern. Signalquelle hängt vom aktiven Layer ab:
  //  • „Niederschlag" aktiv → Regenwahrscheinlichkeit:
  //      1. Wahl: ECHTER Flow-Ensemble-Spread (Member-Übereinstimmung, DE)
  //      Fallback: ICON-D2-PoP-Entropie-Heuristik
  //  • sonst → Temperatur-Plausibilität gegen die Orts-Klimatologie
  useEffect(() => {
    const layer = layerRefs.current.confidence;
    if (!layer || !active.has('confidence')) return;
    const cf = climaFieldRef.current;
    if (!cf) return;
    const leadDays = forecastHour / 24;

    if (active.has('nowcast')) {
      // 1. Wahl: echter Verlagerungs-Ensemble-Spread aus dem Flussfeld (RADOLAN, DE).
      const fl = flowRef.current;
      if (fl) {
        const k = (forecastHour * 60) / fl.intervalMin;
        const prob = ensembleProbFor(fl, k);
        const res = buildEnsembleConfidenceImage(prob, fl.flow.w, fl.flow.h, fl.corners, leadDays);
        if (res) { layer.setData(res.image, res.meta); return; }
      }
      // Fallback (z. B. AT/CH oder Fluss noch nicht da): ICON-D2-PoP-Heuristik.
      const d2 = iconD2Ref.current;
      if (d2 && d2.frames.length > 0) {
        const target = Date.now() + forecastHour * 3600_000;
        let best = d2.frames[0];
        for (const f of d2.frames) {
          if (Math.abs(f.validAt.getTime() - target) < Math.abs(best.validAt.getTime() - target)) best = f;
        }
        const res = buildPrecipConfidenceImage(best, d2.corners, leadDays, cf);
        if (res) { layer.setData(res.image, res.meta); return; }
      }
    }

    // Temperatur-Schleier (Default): Klima-Anomalie.
    const td = iconD2TempRef.current;
    if (!td || td.frames.length === 0) return;
    const targetMs = Date.now() + forecastHour * 3600_000;
    const frame = frameAtValidTime(td.frames, targetMs);
    const res = buildConfidenceImage(frame, td.uvBounds, leadDays, cf);
    if (res) layer.setData(res.image, res.meta);
  }, [forecastHour, nowcastTick, active]);

  // Schneefallgrenze (ML #2): Iso-Kontur neu rechnen, wenn sich Slider-Stunde,
  // Temp-Daten oder der aktive Layer ändern. terrainTemp(Frame) − T50 → GeoJSON.
  // Phase RR: im Profil schreitet die Zeit beim Abspielen 2,5-mal je Sekunde — die Iso-Kontur (ML #2, gemessen ≈ 4,8 s
  // Hauptthread je Rechnung headless) nur neu rechnen, wenn sich das stündliche Temperaturfeld wirklich ändert.
  const snowFieldRef = useRef<SnowField | null>(null);
  const profileSnowlineKeyRef = useRef<{ frame: unknown; dem: unknown; cf: unknown } | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !snowlineOn) return;
    const td = iconD2TempRef.current;
    const cf = climaFieldRef.current;
    if (!td || td.frames.length === 0 || !cf) return;
    const frame = frameAtValidTime(td.frames, Date.now() + forecastHour * 3600_000);
    if (profile || wk) {   // the new weather map steps in 5 minutes, the field changes by the hour
      const k = profileSnowlineKeyRef.current;
      if (k && k.frame === frame && k.dem === td.demImage && k.cf === cf) return;
      profileSnowlineKeyRef.current = { frame, dem: td.demImage, cf };
    }
    const sf = buildSnowField(frame, td.demImage, td.uvBounds, cf);
    snowFieldRef.current = sf;
    (map.getSource(SNOWLINE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData(snowLineOf(sf));
    if (wk) setNowcastTick((t) => t + 1);   // the shell shades the snow side from this field; the key above ends the round
    if (!snowlineReadyRef.current) {
      snowlineReadyRef.current = true;
      // Referenzzeit = der ICON-D2-Temperaturlauf, aus dem die Iso-Kontur gerechnet
      // wird (die Stationsklimatologie ist ein statisches Bundle-Asset ohne Lauf).
      updateStatus('snowline', { ok: { model: 'KI · ML #2 · 156 DWD-Stationen + Physik-Anker', fetchedAt: Date.now(), ref: runRef(td.runAt) } });
    }
  }, [forecastHour, nowcastTick, active, snowlineOn]);

  // Zellbahnen (Phase Z1, E3): KONRAD3D holen — NUR solange der Layer aktiv und
  // der Tab sichtbar ist. Aufrufregel aus `audit/zellbahnen.md` §3: eine Datei
  // ist ~0,6 MB, Dauer-Polling wären ~7,6 MB/h. Inaktiver Layer = null Byte.
  // Abhängigkeit ist bewusst NUR `cellsOn` (nicht `active`), sonst würde jeder
  // fremde Layer-Toggle einen 0,6-MB-Neuabruf auslösen.
  const cellsOn = active.has('cells') || wkWant.has('cells');
  useEffect(() => {
    if (!cellsOn) return;
    const map = mapRef.current;
    if (!map) return;
    const abort = new AbortController();
    let stopped = false;
    // Phase RN-4 (audit/radar-nur-datenrepo.md §10): the cells come from the data repo only; the slot the DWD already has
    // is read when it passes its gate — the reader says when (`konradFollowUpInMs`), ahead of the 5-min poll.
    let followTimer = 0;

    const load = async () => {
      // Hintergrund-Tab: nicht abrufen (rAF/Netz sparen) — der
      // visibilitychange-Hörer holt es nach, sobald die Karte wieder vorn ist.
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const run = await fetchKonrad3d(abort.signal);
        window.clearTimeout(followTimer);
        const followIn = konradFollowUpInMs(run);
        if (followIn != null && !stopped) followTimer = window.setTimeout(() => { void load(); }, followIn);
        // Welche KONRAD3D-Datei liegt gerade auf der Karte? (Muster radolan.ts:297)
        console.log(
          `[buscosun] Zellbahnen-Layer → KONRAD3D-Datei: ${run.file}` +
          ` · Messzeit ${new Date(run.refMs).toLocaleString('de-DE')} · ${run.cells.length} Zellen`,
        );
        if (stopped) return;
        // Z2: der Abruf setzt nur noch den Lauf; gezeichnet wird im Effekt
        // darunter. Sonst müsste ein Ortswechsel die 0,6-MB-Datei neu holen,
        // nur damit sich der Standortbezug ändert.
        setCellsRun(run);
        setCellsInfo({ count: run.cells.length, refMs: run.refMs });
        // Referenzzeit = Messzeit des Laufs (V-19), NICHT die Abrufzeit.
        updateStatus('cells', {
          ok: {
            model: run.cells.length > 0
              ? `DWD KONRAD3D · ${run.cells.length} Zelle${run.cells.length === 1 ? '' : 'n'}`
              : 'DWD KONRAD3D · aktuell keine konvektiven Zellen erkannt',
            fetchedAt: Date.now(),
            ref: measuredRef(run.refMs),
          },
        });
      } catch {
        if (stopped || abort.signal.aborted) return;
        updateStatus('cells', { err: 'Zellbahnen (DWD KONRAD3D) konnten nicht geladen werden' });
      }
    };

    void load();
    const timer = window.setInterval(() => { void load(); }, CELLS_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      abort.abort();
      window.clearInterval(timer);
      window.clearTimeout(followTimer);
      document.removeEventListener('visibilitychange', onVisible);
      // Layer aus ⇒ Quelle leeren: beim nächsten Einschalten darf kein alter
      // Stand aufblitzen, bevor der frische Lauf da ist (D-04).
      // V-RR-9: beim Abbau der Komponente hat der Mount-Effekt die Karte schon entfernt (`map.remove()`,
      // `mapRef.current = null`) — `getSource` auf entfernter Karte wirft. Nur leeren, solange die Karte lebt.
      if (mapRef.current === map) {
        (map.getSource(CELLS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)
          ?.setData({ type: 'FeatureCollection', features: [] });
      }
      setCellsInfo(null);
      setCellsRun(null);
    };
  }, [cellsOn]);

  // Zellbahnen zeichnen + Standortbezug (Phase Z2). Getrennt vom Abruf, damit ein
  // Ortswechsel KEINEN Neuabruf auslöst — die Phase kostet null zusätzliche Bytes.
  //
  // Übersichts-Modus (`overview`): kein gewählter Ort ⇒ kein Standortbezug,
  // ersatzlos und ohne Platzhalter (`audit/zellbahnen-karte.md` §4).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (cellsRun == null) { setCellsRelevance(null); return; }

    const draw = (): boolean => {
      const src = map.getSource(CELLS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      if (!src) return false;
      const target: [number, number] | null = overview ? null : [location.lon, location.lat];
      const rel = target ? cellLocationRelevance(cellsRun, target) : null;
      // V-ZO-4: im Profil mit Vorgabe hebt die Karte die Zelle hervor, die der Satz zum Ort nennt (Regel E-ZO-1).
      const affectsCellId = profile && profileAffectsCellId !== undefined ? profileAffectsCellId : (rel?.cellId ?? null);
      const fc = buildCellFeatures(cellsRun, { affectsCellId });
      src.setData(fc);
      setCellsRelevance(rel ? { cellId: rel.cellId, text: cellRelevanceText(rel) } : null);
      // „no silent caps": was die Ausdünnung wegnimmt, wird benannt statt
      // verschwiegen. Die Zahlen sind gezählt, nicht geschätzt.
      const counts = cellFeatureCounts(fc);
      const thinned = cellsRun.cells.filter(
        (c) => (c.severityDecimal ?? c.severity ?? 0) < CELLS_CONE_STEP_MIN_SEV,
      ).length;
      console.log(
        `[buscosun] Zellbahnen gezeichnet → ${cellsRun.cells.length} Zellen, ${fc.features.length} Features `
        + `(${JSON.stringify(counts)}) · Ausdünnung: Trichterstufen erst ab z${CELLS_CONE_STEP_MINZOOM} `
        + `und ab sev ${CELLS_CONE_STEP_MIN_SEV} (${thinned} Zelle(n) darunter — deren Umriss, Spur und `
        + `Trichterhülle bleiben), Zeitmarken ab z${CELLS_MARK_MINZOOM}, Pfeile ab z${CELLS_ARROW_MINZOOM}`
        + `${rel ? ` · Standortbezug: Zelle ${rel.cellId}` : ' · kein Standortbezug'}`
        + `${affectsCellId !== (rel?.cellId ?? null) ? ` · hervorgehoben nach ZO: ${affectsCellId ?? 'keine'}` : ''}`,
      );
      return true;
    };

    if (draw()) return;
    // Die Quelle steht noch nicht (der Stil lädt gerade). Einmal aufgeben und nie
    // wieder hinsehen wäre eine still leere Karte — deshalb über `styledata`
    // nachziehen, bis die Quelle da ist. Muster wie `safeApply` weiter unten.
    let done = false;
    const retry = () => {
      if (done) return;
      if (draw()) { done = true; map.off('styledata', retry); }
    };
    map.on('styledata', retry);
    return () => { done = true; map.off('styledata', retry); };
  }, [cellsRun, location.lon, location.lat, overview, profile, profileAffectsCellId]);

  // ---- Hagel (Phase HA1) -----------------------------------------------------
  // Zwei Quellen, zwei Effekte: der DE-Teil hängt nur am Layer-Zustand, der
  // CH-Teil zusätzlich am Produkt (MESHS/POH). Getrennt, damit ein Produktwechsel
  // nicht die 0,6-MB-KONRAD3D-Datei erneut zieht.
  const hailOn = active.has('hail') || wkWant.has('hail');

  // DE — KONRAD3D-Zellen mit Hagelsignal. Teilt sich den Lauf-Cache mit den
  // Zellbahnen (`dwdKonrad3d.ts`), lädt also nicht doppelt, wenn beide aktiv sind.
  useEffect(() => {
    if (!hailOn) return;
    const map = mapRef.current;
    if (!map) return;
    const abort = new AbortController();
    let stopped = false;
    let followTimer = 0;   // RN-4: as for the cell tracks above

    const load = async () => {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const run = await fetchKonrad3d(abort.signal);
        if (stopped) return;
        window.clearTimeout(followTimer);
        const followIn = konradFollowUpInMs(run);
        if (followIn != null) followTimer = window.setTimeout(() => { void load(); }, followIn);
        const fc = buildHailCellFeatures(run);
        (map.getSource(HAIL_DE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)?.setData(fc);
        const count = fc.features.filter((f) => f.properties?.kind === 'dot').length;
        if (wk) setWkHailDots(fc.features.flatMap((f) => (f.geometry.type === 'Point' ? [{ lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], color: Number(f.properties?.flag ?? 1) >= 2 ? '#8c2d78' : '#3f8fb5' }] : [])));
        setHailInfo((s) => ({ ...s, deCells: count, deRefMs: run.refMs }));
      } catch {
        if (stopped || abort.signal.aborted) return;
        setHailInfo((s) => ({ ...s, deCells: null, deRefMs: null }));
      }
    };

    void load();
    const timer = window.setInterval(() => { void load(); }, HAIL_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      abort.abort();
      window.clearInterval(timer);
      window.clearTimeout(followTimer);
      document.removeEventListener('visibilitychange', onVisible);
      // V-RR-9: Karte beim Abbau der Komponente schon entfernt ⇒ nicht mehr anfassen.
      if (mapRef.current === map) {
        (map.getSource(HAIL_DE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)
          ?.setData({ type: 'FeatureCollection', features: [] });
      }
      setHailInfo((s) => ({ ...s, deCells: null, deRefMs: null }));
    };
  }, [hailOn]);

  // CH — MeteoSchweiz MESHS/POH als `image`-Source. Die Quelle entsteht erst mit
  // dem ersten Frame, weil sie Bild UND Ecken braucht; danach wird sie über
  // `updateImage` fortgeschrieben.
  useEffect(() => {
    if (!hailOn) return;
    const map = mapRef.current;
    if (!map) return;
    const abort = new AbortController();
    let stopped = false;

    const load = async () => {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const r = await fetchSwissHail(hailProduct, abort.signal);
        if (stopped) return;
        const cv = document.createElement('canvas');
        cv.width = r.width;
        cv.height = r.height;
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        const img = ctx.createImageData(r.width, r.height);
        img.data.set(hailRasterToRGBA(r.values, r.width, r.height, hailProduct));
        ctx.putImageData(img, 0, 0);
        const url = cv.toDataURL('image/png');
        const coordinates = r.corners.map((c) => [c[0], c[1]]) as [
          [number, number], [number, number], [number, number], [number, number],
        ];

        const existing = map.getSource(HAIL_CH_SOURCE_ID) as maplibregl.ImageSource | undefined;
        if (existing) {
          existing.updateImage({ url, coordinates });
        } else {
          // `image`-Sources tragen im MapLibre-Stilschema kein `attribution`-Feld
          // (anders als `geojson`/`raster`) — die Pflichtangabe hängt daher an der
          // DE-Zellquelle des Layers, s. unten.
          map.addSource(HAIL_CH_SOURCE_ID, { type: 'image', url, coordinates });
          map.addLayer({
            id: HAIL_CH_LAYER_ID, type: 'raster', source: HAIL_CH_SOURCE_ID,
            layout: { visibility: 'none' },
            // `nearest`: die Produkte sind klassifiziert (MESHS in Stufen) —
            // Interpolation würde Zwischenwerte erfinden, die es nicht gibt.
            paint: { 'raster-opacity': 0.9, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
          });
          // unter die DE-Zellflächen, aber über die übrigen Datenschichten
          if (map.getLayer(HAIL_DE_FILL_ID)) map.moveLayer(HAIL_CH_LAYER_ID, HAIL_DE_FILL_ID);
        }
        map.setLayoutProperty(
          HAIL_CH_LAYER_ID, 'visibility',
          forecastHourRef.current === 0 ? 'visible' : 'none',
        );

        setHailInfo((s) => ({ ...s, chMax: r.max, chValidMs: r.validAt.getTime() }));
      } catch {
        if (stopped || abort.signal.aborted) return;
        setHailInfo((s) => ({ ...s, chMax: null, chValidMs: null }));
        updateStatus('hail', {
          err: isSwissHailSeason(new Date())
            ? 'Hagelprodukte (MeteoSchweiz) nicht erreichbar'
            : 'außerhalb der Hagelsaison (1. April – 30. September)',
        });
      }
    };

    void load();
    const timer = window.setInterval(() => { void load(); }, HAIL_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      abort.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      // V-RR-9: Karte beim Abbau der Komponente schon entfernt ⇒ nicht mehr anfassen.
      if (mapRef.current === map && map.getLayer(HAIL_CH_LAYER_ID)) {
        map.setLayoutProperty(HAIL_CH_LAYER_ID, 'visibility', 'none');
      }
      setHailInfo((s) => ({ ...s, chMax: null, chValidMs: null }));
    };
  }, [hailOn, hailProduct]);

  // Statuszeile des Hagel-Layers: ZWEI Quellen in einer Zeile, jede mit ihrem
  // eigenen Ergebnis — auf Desktop ist das die einzige Stelle, an der „aktuell
  // kein Hagel erkannt" steht (die Legendenkarte ist mobil, s. `legendsBlock`).
  // Referenzzeit = die ÄLTERE der beiden Messzeiten (`oldestRef`, V-19).
  useEffect(() => {
    if (!hailOn) return;
    const { chMax, chValidMs, deCells, deRefMs } = hailInfo;
    if (chMax == null && deCells == null) return; // noch nichts geladen
    const product = hailProduct === 'meshs' ? 'MESHS' : 'POH';
    const ch = chMax == null
      ? `MeteoSchweiz ${product} (CH) nicht erreichbar`
      : chMax <= 0
        ? `MeteoSchweiz ${product} (CH) · kein Hagel erkannt`
        : `MeteoSchweiz ${product} (CH) · max ${hailProduct === 'meshs' ? meshsLabel(chMax) : pohLabel(chMax)}`;
    const de = deCells == null
      ? 'DWD KONRAD3D (DE) nicht erreichbar'
      : deCells === 0
        ? 'DWD KONRAD3D (DE) · keine Hagelzelle'
        : `DWD KONRAD3D (DE) · ${deCells} Hagelzelle${deCells === 1 ? '' : 'n'}`;
    updateStatus('hail', {
      ok: {
        model: `${ch} · ${de}`,
        fetchedAt: Date.now(),
        ref: oldestRef([
          chValidMs != null ? measuredRef(chValidMs) : null,
          deRefMs != null ? measuredRef(deRefMs) : null,
        ]) ?? undefined,
      },
    });
  }, [hailOn, hailProduct, hailInfo]);

  // ---- Amtliche Wetterwarnungen (Phase W1) -----------------------------------
  // Bewusst ZWEI Effekte:
  //   (1) Abruf — hängt nur am Layer-Zustand. Der Vollstand (~110 KB) wird alle
  //       5 min geholt, aber nur bei aktivem Layer UND sichtbarem Tab.
  //   (2) Zeichnen — hängt zusätzlich an der Slider-Stunde. Ein Slider-Zug
  //       filtert also nur neu, er löst KEINEN Neuabruf aus.
  const warnsOn = active.has('warnings') || wkWant.has('warnings');
  useEffect(() => {
    if (!warnsOn) return;
    const map = mapRef.current;
    if (!map) return;
    const abort = new AbortController();
    let stopped = false;

    // Die beiden Quellen werden UNABHÄNGIG geholt und scheitern unabhängig.
    // `Promise.allSettled` statt `all`: ein Ausfall in der Schweiz darf die
    // deutsche Warnlage nicht vom Schirm nehmen — und umgekehrt.
    const load = async () => {
      if (stopped || document.visibilityState !== 'visible') return;
      const [de, ch, at] = await Promise.allSettled([
        fetchDwdWarnings(abort.signal),
        fetchChWarnings(abort.signal),
        fetchAtWarnings(abort.signal),
      ]);
      if (stopped || abort.signal.aborted) return;

      if (de.status === 'fulfilled') {
        setWarnRun(de.value);
        setWarnFailed(false);
      } else {
        // Fehler ⇒ diese Hälfte leeren UND als Fehler kennzeichnen. Eine leere
        // Karte ohne Hinweis läse sich als „keine Warnungen" (docs/API.md §7.3).
        setWarnRun(null);
        setWarnFailed(true);
      }

      if (ch.status === 'fulfilled') {
        setChWarnRun(ch.value);
        setChWarnFailed(false);
      } else {
        setChWarnRun(null);
        setChWarnFailed(true);
      }

      if (at.status === 'fulfilled') {
        setAtWarnRun(at.value);
        setAtWarnFailed(false);
      } else {
        setAtWarnRun(null);
        setAtWarnFailed(true);
      }

      if (de.status === 'rejected' && ch.status === 'rejected' && at.status === 'rejected') {
        setWarnInfo(null);
        updateStatus('warnings', { err: 'Amtliche Warnungen konnten nicht geladen werden (DWD, MeteoSchweiz und GeoSphere Austria)' });
      }
      // Beim halben Ausfall schreibt der Zeichen-Effekt den Status — er kennt
      // die gezeichnete Lage und kann benennen, welches Land fehlt.
    };

    void load();
    const timer = window.setInterval(() => { void load(); }, WARN_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      abort.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      // Layer aus ⇒ Quelle leeren: beim nächsten Einschalten darf keine alte
      // Warnlage aufblitzen, bevor der frische Stand da ist (D-04). V-RR-9: beim Abbau der
      // Komponente ist die Karte schon entfernt ⇒ nicht mehr anfassen.
      if (mapRef.current === map) {
        (map.getSource(WARN_SOURCE_ID) as maplibregl.GeoJSONSource | undefined)
          ?.setData({ type: 'FeatureCollection', features: [] });
      }
      setWarnRun(null);
      setWarnInfo(null);
      setWarnFailed(false);
      setChWarnRun(null);
      setChWarnFailed(false);
      setAtWarnRun(null);
      setAtWarnFailed(false);
    };
  }, [warnsOn]);

  // (2) Zeichnen zur eingestellten Zeit. `nowcastTick` hält die Auswahl auch
  // ohne Slider-Bewegung aktuell — eine Warnung, die abläuft, verschwindet dann
  // von selbst, statt bis zum nächsten Abruf stehen zu bleiben.
  useEffect(() => {
    if (!warnsOn) return;
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource(WARN_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    // Nur wenn BEIDE Quellen fehlen, ist die Karte leer. Sonst wird die
    // erreichbare Hälfte gezeichnet und die fehlende benannt.
    if (!warnRun && !chWarnRun && !atWarnRun) { src.setData({ type: 'FeatureCollection', features: [] }); return; }

    const targetMs = Date.now() + forecastHour * 3600_000;
    const inputs = [
      ...(warnRun ? [{ alerts: warnRun.alerts, source: WARN_SOURCE_DE }] : []),
      ...(chWarnRun ? [{ alerts: chWarnRun.alerts, source: WARN_SOURCE_CH }] : []),
      ...(atWarnRun ? [{ alerts: atWarnRun.alerts, source: WARN_SOURCE_AT }] : []),
    ];
    src.setData(buildWarnFeaturesMulti(inputs, targetMs));
    const s = warnSummaryMulti(inputs, targetMs);
    setWarnInfo({
      total: s.total,
      perSource: s.perSource,
      // Datenalter = die ÄLTESTE der beteiligten Referenzzeiten. Ein
      // zusammengesetztes Produkt darf nicht mit der frischeren Hälfte werben
      // (V-19, Muster DACH-Komposit).
      publishedMs: [warnRun?.publishedMs, chWarnRun?.publishedMs, atWarnRun?.publishedMs]
        .filter((v): v is number => v != null)
        .reduce<number | null>((acc, v) => (acc == null || v < acc ? v : acc), null),
      dropped: (warnRun?.dropped ?? 0) + (chWarnRun?.dropped ?? 0) + (atWarnRun?.dropped ?? 0),
    });

    // Statuszeile: der Leerfall ist eine AUSSAGE, kein Fehlen (§7.7). Wann er
    // gilt, steht dabei — „keine Warnungen" ohne Zeitbezug ist wertlos.
    const when = forecastHour === 0 ? 'jetzt' : `in ${forecastHour} h`;
    // Welche Länder gerade fehlen. Ein halber Ausfall darf NIE wie eine
    // vollständige Entwarnung aussehen.
    const missing = [
      ...(warnFailed ? ['Deutschland'] : []),
      ...(chWarnFailed ? ['die Schweiz'] : []),
      ...(atWarnFailed ? ['Österreich'] : []),
    ];
    const scope = inputs.map((i) => i.source.country).join(' + ');
    const head = s.total === 0
      ? `Amtliche Warnungen · ${when} keine für ${scope}`
      : `Amtliche Warnungen · ${s.total} für ${when} · ${
        s.perSource.filter((p) => p.total > 0)
          .map((p) => `${p.source.country}: ${p.total} (${p.tiers[0].label})`).join(' · ')}`;
    const model = missing.length
      ? `${head} — ⚠ ${missing.join(' und ')} konnte nicht geladen werden, hier fehlen Warnungen`
      : head;
    updateStatus('warnings', {
      ok: {
        model,
        fetchedAt: Date.now(),
        // Referenzzeit = Ausgabezeit der jüngsten Meldung; im Leerfall die
        // Publikationszeit der Datei (V-19), nie die Abrufzeit.
        ref: measuredRef(
          [warnRun?.latestSentMs ?? warnRun?.publishedMs, chWarnRun?.latestSentMs ?? chWarnRun?.publishedMs, atWarnRun?.latestSentMs ?? atWarnRun?.publishedMs]
            .filter((v): v is number => v != null)
            .reduce<number | null>((acc, v) => (acc == null || v < acc ? v : acc), null),
        ),
      },
    });
  }, [warnsOn, warnRun, chWarnRun, atWarnRun, warnFailed, chWarnFailed, atWarnFailed, forecastHour, nowcastTick]);

  // Flow-Nowcast / Ensemble-Schleier: Bewegungsfeld EINMAL je RADOLAN-Lauf schätzen
  // (Horn-Schunck auf den gröberen Frames 0 & 5; synchron, daher nach UI-Yield).
  // Nur DE (RADOLAN-RV). Auch der Vertrauens-Schleier im PoP-Modus braucht den Fluss.
  useEffect(() => {
    if (!active.has('flownowcast') && !popOn && !(active.has('confidence') && active.has('nowcast'))) return;
    const nc = nowcastRef.current;
    if (!nc || nc.frames.length === 0) return;
    const f0 = nc.frames.find((f) => f.leadMinutes === 0);
    const f5 = nc.frames.find((f) => f.leadMinutes === 5);
    if (!f0 || !f5) { updateStatus('flownowcast', { err: 'zu wenige RADOLAN-Frames (nur DE)' }); return; }
    const key = `${nc.runAt.getTime()}`;
    if (flowRef.current?.key === key) return; // schon geschätzt
    let cancelled = false;
    void (async () => {
      await new Promise<void>((r) => setTimeout(r)); // UI atmen lassen
      if (cancelled || (!active.has('flownowcast') && !popOn && !(active.has('confidence') && active.has('nowcast')))) return;
      const a = coarsenFrameU8(f0.values, f0.width, f0.height, FLOW_FACTOR);
      const b = coarsenFrameU8(f5.values, f5.width, f5.height, FLOW_FACTOR);
      const flow = estimateFlowHS(a.data, b.data, a.W, a.H, { alpha: 0.5, iters: 100 });
      flowRef.current = { key, base: a.data, flow, corners: nc.corners, intervalMin: FLOW_INTERVAL_MIN };
      // Referenzzeit = der RADOLAN-Lauf, aus dem das Bewegungsfeld geschätzt wurde.
      updateStatus('flownowcast', { ok: { model: 'Optical-Flow · Lagrange-Extrapolation (RADOLAN-RV)', fetchedAt: Date.now(), ref: measuredRef(nc.runAt.getTime()) } });
      setNowcastTick((t) => t + 1);
    })();
    return () => { cancelled = true; };
  }, [active, popOn, nowcastTick, location.country]);

  // Flow-Nowcast: bei jeder Slider-Bewegung den jüngsten Frame um leadMin advehieren
  // (intensitätserhaltend, stufenlos). leadMin=0 → Basis = aktuelles Radar.
  useEffect(() => {
    const ki = layerRefs.current.ki;
    const fl = flowRef.current;
    if (!ki || !active.has('flownowcast') || !fl) return;
    const k = (forecastHour * 60) / fl.intervalMin;
    const adv = advect(fl.base, fl.flow, k);
    const u8 = new Uint8Array(adv.length);
    for (let i = 0; i < adv.length; i++) { const vv = adv[i]; u8[i] = vv <= 0 ? 0 : vv >= 1 ? 255 : Math.round(vv * 255); }
    ki.setFrame({ values: u8, width: fl.flow.w, height: fl.flow.h, corners: fl.corners, warpLnglat: de1200WarpMesh(), warpN: DE1200_WARP_N });
  }, [forecastHour, nowcastTick, active]);

  // Regenwahrscheinlichkeit (Ensemble-PoP): bei jeder Slider-Bewegung das Flow-
  // Ensemble bei leadMin auswerten → kalibrierte Wahrscheinlichkeit als Raster.
  useEffect(() => {
    const pop = layerRefs.current.pop;
    const fl = flowRef.current;
    if (!pop || !popOn || !fl) return;
    const k = (forecastHour * 60) / fl.intervalMin;
    const prob = ensembleProbFor(fl, k);
    // PoP (0..1) → Uint8 → RainLayer wie der Niederschlag (projektionskorrekt verortet).
    const u8 = new Uint8Array(prob.length);
    for (let i = 0; i < prob.length; i++) { const p = prob[i]; u8[i] = p <= 0 ? 0 : p >= 1 ? 255 : Math.round(p * 255); }
    pop.setFrame({ values: u8, width: fl.flow.w, height: fl.flow.h, corners: fl.corners, warpLnglat: de1200WarpMesh(), warpN: DE1200_WARP_N });
    if (!popReadyRef.current) {
      popReadyRef.current = true;
      // Wie flownowcast: das Ensemble sitzt auf demselben RADOLAN-Lauf.
      updateStatus('poprob', { ok: { model: 'Flow-Ensemble · 15 Member (RADOLAN-RV)', fetchedAt: Date.now(), ref: measuredRef(nowcastRef.current?.runAt.getTime()) } });
    }
  }, [forecastHour, nowcastTick, active]);

  // DACH mask is country-agnostic — it stays the same across searches, so no
  // per-location refresh is needed. (Previously a country switch redrew the
  // mask; with DACH_VIEW that's a no-op.)

  // Push the layer data for the currently selected forecast hour into the
  // custom layers whenever the forecast cache or the slider position changes.
  //
  // Sub-hour positions (slider step = 0.1) are produced by pixel-wise
  // interpolation between the two adjacent hour-frames. Wind interpolates too,
  // but in VELOCITY space (its u/v normalisation differs per frame) — see
  // windFrameInterpolated in the dedicated wind effect.
  useEffect(() => {
    if (!forecast) return;
    const maxIdx = forecast.hours.length - 1;
    const clamped = Math.max(0, Math.min(maxIdx, forecastHour));
    const hLow = Math.floor(clamped);
    const hHigh = Math.min(maxIdx, hLow + 1);
    const frac = clamped - hLow;
    const A = forecast.hours[hLow];
    const B = forecast.hours[hHigh];
    if (!A) return;

    const lA = A.layers as typeof A.layers & { precipitation?: ScalarGridResult };
    const lB = (B?.layers ?? A.layers) as typeof A.layers & { precipitation?: ScalarGridResult };
    const { wind, temp, precip } = layerRefs.current;

    // WIND (Fusion-Quelle): nur wenn der Resolver Fusion wählt UND Surface aktiv ist
    // (die Fusion hat keine Druckflächen — dort speist weiter nativ ICON-D2). Wind
    // wird NICHT gelerpt (uMin/uMax variieren je Stunde) → nächstliegende Stunde.
    // Der native Wind-Slider-Effekt macht bei Fusion+Surface einen Early-Return.
    const lWind = (frac > 0.5 && lB.wind) ? lB.wind : lA.wind;
    if (wind && lWind && fusionFor('wind') && windLevelRef.current === 'surface') {
      wind.setWindData(lWind.image, {
        width: lWind.width, height: lWind.height,
        uMin: lWind.uMin, uMax: lWind.uMax, vMin: lWind.vMin, vMax: lWind.vMax,
        uvBounds: lWind.uvBounds,
      });
      windDrawnRef.current = 'surface';
      showWindLayer();
      reportValidAt(A.timestamp.getTime());
    }

    // TEMPERATUR: aus der Fusion, wenn der Resolver sie wählt ODER als Fast-First-
    // Paint, solange das native ICON-D2-t_2m-Gitter noch nicht geladen ist (danach
    // übernimmt der native Temp-Effekt — der bei fusionFor('temp') zurücktritt).
    if (temp && lA.temperature && (fusionFor('temp') || !iconD2TempRef.current)) {
      const image = frac > 0.001 && lB.temperature
        ? lerpFrameImage(lA.temperature.image, lB.temperature.image, frac, 'temp')
        : lA.temperature.image;
      temp.setData(image, {
        width: lA.temperature.width, height: lA.temperature.height,
        vMin: lA.temperature.vMin, vMax: lA.temperature.vMax,
        uvBounds: lA.temperature.uvBounds,
      });
    }
    // WOLKEN (Fusion-Quelle): der CloudLayer erwartet rohe RGBA-Bytes + 4 Geo-Ecken,
    // die Fusion liefert Canvas + uvBounds → Transport-Adapter (getImageData +
    // uvBounds→QuadCorners; Kanal-Encoding R/G/B=low/mid/high ist byte-identisch).
    // Wolken werden nicht sub-Stunden-gelerpt → nächstliegende Stunde.
    const clouds = layerRefs.current.clouds;
    const lCloud = (frac > 0.5 && lB.clouds) ? lB.clouds : lA.clouds;
    if (clouds && lCloud && fusionFor('clouds')) {
      const cv = document.createElement('canvas');
      cv.width = lCloud.width; cv.height = lCloud.height;
      const ctx = cv.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(lCloud.image, 0, 0);
      const px = ctx.getImageData(0, 0, lCloud.width, lCloud.height).data;
      const values = new Uint8Array(px.buffer, px.byteOffset, px.byteLength);
      clouds.setFrame({ values, width: lCloud.width, height: lCloud.height, corners: uvBoundsToCorners(lCloud.uvBounds) });
    }

    // NIEDERSCHLAG (Fusion-Forecast): speist den `precip-forecast`-ScalarLayer
    // (byte-identischer Sink, spec §9); Sichtbarkeit (precip-forecast↔rain) regelt
    // applyVisibility. Nur füttern, wenn der Resolver Fusion für 'nowcast' wählt.
    if (precip && lA.precipitation && fusionFor('nowcast')) {
      const image = frac > 0.001 && lB.precipitation
        ? lerpFrameImage(lA.precipitation.image, lB.precipitation.image, frac, 'precip')
        : lA.precipitation.image;
      precip.setData(image, {
        width: lA.precipitation.width, height: lA.precipitation.height,
        vMin: lA.precipitation.vMin, vMax: lA.precipitation.vMax,
        uvBounds: lA.precipitation.uvBounds,
      });
    }
  }, [forecast, forecastHour, modelSource, windLevel]);

  // Durchgehender Niederschlags-Layer: bei jeder Slider-Bewegung den passenden
  // Frame in den RainLayer schieben. Land-passende „jetzt"-Quelle, dann ICON-D2.
  //   DE: 0–2 h RADOLAN-RV       → ab +2 h ICON-D2.
  //   AT: 0–3 h GeoSphere INCA   → ab +3 h ICON-D2 (INCA gilt auch in Stunde 2–3).
  //   CH: „jetzt" rzc-Radar      → ab ~+0,5 h ICON-D2.
  // Frame-Wechsel = Textur-Upload (kein PNG) → flüssiges Scrubbing; je Quelle
  // eigene Geo-Ecken (verschiedene Gitter).
  // Phase RR (Profil): Komposit-Frames je Gültigkeitszeit zwischenspeichern — im Abspielen mischt der Morph nur zwei
  // fertige Frames (RR-c). Neue Quelldaten (`nowcastTick`) oder ein neuer Rückblick verwerfen den Speicher; dieser
  // Effekt steht VOR dem Zeichen-Effekt, damit beide im selben Commit in dieser Reihenfolge laufen.
  const profileFramesRef = useRef<Map<number, CompositeFrame>>(new Map());
  const profileMorphBufRef = useRef<Uint8Array | null>(null);
  const profileMeshRef = useRef<Float32Array | null>(null);
  useEffect(() => { profileFramesRef.current.clear(); hdFramesRef.current.clear(); }, [nowcastTick, radarPast]);
  // Phase HD-4: with the morph switch, the motion fields of the consecutive frame pairs are computed AHEAD of the
  // playback, one at a time in their own worker — at 2,5 frames/s a field requested only when its pair is shown would
  // always arrive too late. Not before all three radars are through. At rest only the next `FLOW_IDLE_PAIRS` pairs from the
  // shown time; the others while the time moves (playing, dragging), the next pair in the direction of travel first.
  // Each pair is memoised (`flowOffMain`); a missing field = the linear mix.
  useEffect(() => {
    if (!hdRef.current.on || !hdMorphRef.current || !profile) return;
    let alive = true, busy = false;
    const pairs: FlowPair[] = [];
    const chain = (c: FlowPair['c'], fr: { values: Uint8Array; width: number; height: number; ms: number }[]) => {
      fr.sort((x, y) => x.ms - y.ms);
      for (let i = 0; i + 1 < fr.length; i++) {
        const x = fr[i], y = fr[i + 1];
        if (x.values !== y.values && x.width === y.width && x.height === y.height) pairs.push({ a: x.values, b: y.values, w: x.width, h: x.height, c, aMs: x.ms, bMs: y.ms });
      }
    };
    const timed = <T extends { values: Uint8Array; width: number; height: number; validAt: Date }>(x: T) => ({ values: x.values, width: x.width, height: x.height, ms: x.validAt.getTime() });
    // measured frames before the first one of the current picture, on the same grid
    const before = (past: readonly { values: Uint8Array; width: number; height: number; validAt: Date }[] | null | undefined, first: { width: number; height: number; validAt: Date } | undefined) =>
      (past ?? []).filter((p) => first && p.width === first.width && p.height === first.height && p.validAt.getTime() < first.validAt.getTime()).map(timed);
    const rv = nowcastRef.current;
    if (rv) chain('DE', [...before(radarPast?.rv, rv.frames[0]), ...rv.frames.map(timed)]);
    // Phase NC: the pairs of the derived products (5-min frames) where they are there, the run/analysis pairs otherwise.
    const inca5 = inca5Ref.current, inca = incaGridRef.current;
    if (inca5) chain('AT', inca5.frames.map(timed));
    else if (inca) { const now = Date.now(); chain('AT', inca.frames.map((x) => ({ values: x.values, width: x.width, height: x.height, ms: now + x.leadHours * 3600_000 }))); }
    const rzc = meteoRadarRef.current;
    if (rzc) chain('CH', [...before(radarPast?.rzc, rzc), timed(rzc), ...(rzcNcRef.current?.frames ?? []).map(timed)]);
    flowPairsRef.current = pairs;

    const next = (): FlowPair | null => {
      const m = flowMoveRef.current, at = m.atMs ?? Date.now();
      const moving = performance.now() - m.movedAt < FLOW_MOVING_MS, dir = moving ? m.dir : 1;
      // distance in the direction of travel; the pair being shown is 0 (at speed only in its first half, later it comes too
      // late); what lies behind comes last, from the far end (the playback starts over there)
      const BEHIND = 1e10;
      const rank = (p: FlowPair) => {
        const ahead = dir > 0 ? p.aMs - at : at - p.bMs;
        return ahead >= 0 ? ahead : -ahead < (p.bMs - p.aMs) * (moving ? 0.5 : 1) ? 0 : BEHIND + ahead;
      };
      const order = flowPairsRef.current.map((p) => ({ p, r: rank(p) })).sort((x, y) => x.r - y.r);
      const todo = moving ? [...order.map((o) => o.p), ...flowWantedRef.current]
        : [...flowWantedRef.current, ...order.filter((o) => o.r < BEHIND).slice(0, FLOW_IDLE_PAIRS).map((o) => o.p)];
      return todo.find((p) => !flowCached(p.a, p.b)) ?? null;
    };
    const pump = async () => {
      if (busy || radarSettledRef.current.size < 3) return;
      busy = true;
      try {
        for (let p = next(); alive && p; p = next()) {
          const { a, b } = p;
          await flowOffMain(a, b, p.w, p.h, RADAR_MORPH_FACTOR[p.c]);
          if (alive && flowWantedRef.current.some((x) => x.a === a && x.b === b)) setHdFlowTick((t) => t + 1);   // the picture shown waits for it
        }
      } catch { /* the pair keeps the linear mix; the next call tries again */ } finally { busy = false; }
    };
    flowPumpRef.current = () => { void pump(); };
    flowPumpRef.current();
    return () => { alive = false; flowPumpRef.current = () => {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowcastTick, radarPast, profile]);
  const flowAtMs = !profile ? null : timeBracket ? timeBracket.aMs + (timeBracket.bMs - timeBracket.aMs) * timeBracket.frac : timeMs ?? null;
  useEffect(() => {
    const m = flowMoveRef.current;
    if (flowAtMs == null || flowAtMs === m.atMs) return;
    if (m.atMs != null) {
      const d = flowAtMs - m.atMs;
      if (Math.abs(d) <= 30 * 60_000) m.dir = d > 0 ? 1 : -1;   // a bigger step is the start over at the end of the strip
      m.movedAt = performance.now();
    }
    m.atMs = flowAtMs;
    flowPumpRef.current();
  }, [flowAtMs]);
  const profileMorphKey = profile && timeBracket
    ? `${timeBracket.aMs}|${timeBracket.bMs}|${morphStep(timeBracket.frac)}`
    : '';

  useEffect(() => {
    const rain = layerRefs.current.rain;
    if (!active.has('nowcast')) {
      const f = fineRef.current;
      window.cancelAnimationFrame(f.raf);
      dropFine(() => true);
      f.shown = { level: 1000, stamp: null, key: '' };
      f.fade = 1;
    }
    if (!rain || !active.has('nowcast')) return;
    // „Niederschlag · jetzt–2 h" = rein gemessenes Radar/Nowcast (Jan 2026-07-24):
    // der RainLayer ist IMMER die Quelle (auch im Fusion-Modus) — die Modell-/
    // Fusionshälfte ist draußen, also KEIN Zurücktreten vor `precip-forecast` mehr.
    // Phase HD-1 (`audit/radar-hochaufloesung.md` §5): with the switch, the three native layers get the SAME frames the
    // composite picks (`pickCompositeFrames`), each on its own grid with its ownership mask; a missing source hides its
    // layer. The composite is built only without HD (`?hd=0`) — with HD its layer is invisible and nothing else reads it.
    const hd = hdRef.current;
    // Phase RS: with the edge rule, rain on one side only is not faded in through small bytes (= light-rain classes on the log plane).
    const mixHd = hdEdgeRef.current === 'off' ? lerpValues : lerpValuesWet;
    type HdMorphs ={ DE?: RainMorph | null; AT?: RainMorph | null; CH?: RainMorph | null };
    // Phase PF (M1): the RV source for a composite/HD pick — the full stack, or (only where the time is the analysis time)
    // the early analysis frame while the stack is still loading.
    const rvFor = (allowEarly: boolean): RvNowcast | null => nowcastRef.current ?? (allowEarly ? earlyRvRef.current : null);
    const syncHd = (pick: CompositePick | null, morphs: HdMorphs = {}) => {
      if (!hd.on) return;
      const L = layerRefs.current;
      const masks = hdMaskRef.current;
      // HD-3: a frame with a log plane (`values2`, dual PNG of the mirror) is drawn from that plane with the log ramp;
      // the ramp is swapped only when the encoding of the layer's frame changes (16 × 16 upload).
      // HD-4: `morph` = frame B + flow + fraction for the in-between picture; null switches the morph off.
      const mixBufs = new Set<Uint8Array | undefined>([...Object.values(hdMorphBufRef.current), ...Object.values(hdMorphBuf2Ref.current)]);
      const decoded = (f: { values: Uint8Array; values2?: Uint8Array }) => !mixBufs.has(f.values2 ?? f.values);   // not a mix buffer (rewritten in place)
      const show = (layer: RainLayer | undefined, frame: RainFrameData | null, log: boolean, morph: RainMorph | null | undefined, mch = false) => {
        if (!layer) return;
        if (!frame) { if (layer.opacity !== 0) { layer.opacity = 0; mapRef.current?.triggerRepaint(); } return; }
        if (frame.mask && frame.mask.length !== frame.width * frame.height) frame.mask = null;
        const enc = mch ? (log ? 'log-mch' : 'linear-mch') : (log ? 'log' : 'linear');
        if (hdEncodingRef.current[layer.id] !== enc) {
          hdEncodingRef.current[layer.id] = enc;
          layer.setColorRamp(mch ? (log ? precipRainRampMchLog : precipRainRampMch) : wkRainRampRef.current ? wkRainRampRef.current[log ? 'log' : 'linear'] : (log ? precipRainRampLog : precipRainRamp));
        }
        layer.opacity = 0.85;
        layer.setFrame(frame);
        layer.setMorph(morph ?? null);
      };
      const plane = (f: { values: Uint8Array; values2?: Uint8Array } | null | undefined) => (f?.values2 ? withDisplayMin(f.values2) : f?.values ?? null);
      const rvSrc = nowcastRef.current ?? earlyRvRef.current, incaSrc = incaGridRef.current;
      const f0 = rvSrc?.frames[0];
      show(L.hdDe, pick?.rv && rvSrc && f0
        ? { values: plane(pick.rv)!, width: f0.width, height: f0.height, corners: rvSrc.corners, warpLnglat: de1200WarpMesh(), warpN: DE1200_WARP_N, mask: masks.DE ?? null, stable: decoded(pick.rv) }
        : null, !!pick?.rv?.values2, morphs.DE);
      fineRef.current.km = (L.hdDe?.opacity ?? 0) > 0;
      show(L.hdAt, pick?.inca && incaSrc
        ? { values: plane(pick.inca)!, width: pick.inca.width, height: pick.inca.height, corners: incaSrc.corners, warpLnglat: incaWarpMesh(incaSrc.corners), warpN: INCA_WARP_N, mask: masks.AT ?? null, stable: decoded(pick.inca) }
        : null, !!pick?.inca?.values2, morphs.AT);
      const chLog = !!pick?.rzc?.values2;
      show(L.hdCh, pick?.rzc
        ? { values: withChStyleMin(plane(pick.rzc)!, chLog), width: pick.rzc.width, height: pick.rzc.height, corners: pick.rzc.corners, warpLnglat: rzcWarpMesh(pick.rzc.corners), warpN: RZC_WARP_N, mask: masks.CH ?? null, stable: decoded(pick.rzc) }
        : null, chLog, morphs.CH, chStyleRef.current === 'mch');
      // Phase NC: the unknown areas of the CH extrapolation frame as a grey veil (same grid, same zone mask); an analysis has none.
      const unk = L.hdChUnknown;
      if (unk) {
        const u = pick?.rzc?.unknown;
        if (u && pick?.rzc) {
          unk.setFrame({ values: u, width: pick.rzc.width, height: pick.rzc.height, corners: pick.rzc.corners, warpLnglat: rzcWarpMesh(pick.rzc.corners), warpN: RZC_WARP_N, mask: masks.CH ?? null, stable: true });
          unk.setMorph(null);
          if (unk.opacity !== 1) { unk.opacity = 1; mapRef.current?.triggerRepaint(); }
        } else if (unk.opacity !== 0) { unk.opacity = 0; mapRef.current?.triggerRepaint(); }
      }
    };
    // Phase R250 (`audit/radar-250m.md` §6): the fine tiles of the RV ANALYSES above the DE 1-km layer. The 1-km picture always
    // comes first; the finest level whose tiles in view are all there (or dry) replaces it, 250 m → 500 m → 1 km. Only while
    // the time stands on a measurement — while it moves, and for the extrapolation, the 1-km layer carries the picture and
    // no tile is asked for. `p` = the picked RV frame, `timeKey` = the shown time ('between' = between two frames).
    type RvPick = CompositePick['rv'];
    const analysisStampOf = (p: RvPick): string | null => {
      const src = rvFor(true);
      if (!p || !src) return null;
      const f0 = src.frames.find((f) => f.leadMinutes === 0);
      if (f0 && (p === f0 || p.values === f0.values)) return rvStamp(src.runAt);
      const past = radarPast?.rv?.find((x) => x === p || x.values === p.values);
      return past ? rvStamp(past.validAt) : null;
    };
    const syncHd250 = (p: RvPick, timeKey: string) => {
      hd250SyncRef.current = { run: syncHd250, args: [p, timeKey] };
      const map = mapRef.current, f = fineRef.current;
      if (!map || !hd.on || !map.getLayer(RADAR_HD_LAYER_IDS.DE)) return;
      const note = (n: RadarHd250Note) => { if (hd250NoteRef.current !== n) { hd250NoteRef.current = n; setHd250Note(n); publishRadarHd250Note(n); } };
      const stamp = analysisStampOf(p), sa = timeKey === 'between' ? null : stamp;
      const coarse = () => {
        showFine(null, 1000, [], '', true);
        note(!p ? null : stamp ? 1000 : 'forecast');
        f.expect = hd250Ref.current && !f.drawn;
        f.loadTimes?.check();
      };
      if (!hd250Ref.current) { coarse(); return; }
      // Has the time moved? A new slot that takes the place of the last one is no move: its old fine picture stays meanwhile.
      const run = rvFor(true), latest = run ? rvStamp(run.runAt) : null, now = performance.now();
      if (latest !== f.latest) { f.prevLatest = f.latest; f.latest = latest; f.latestAt = now; }
      if (timeKey !== f.timeKey) {
        const newSlot = f.settled && sa !== null && sa === latest && f.stamp !== null && f.stamp === f.prevLatest && now - f.latestAt < FINE_SLOT_SWAP_MS;
        if (f.timeKey !== null && !newSlot) {
          f.settled = false;
          hd250Store.dropQueued();
          window.clearTimeout(f.timer);
          if (timeKey !== 'between') f.timer = window.setTimeout(() => { f.settled = true; runFine(); }, FINE_SETTLE_MS);
        }
        f.timeKey = timeKey;
      }
      if (sa) f.stamp = sa;
      if (!f.drawn || !f.settled || playingRef.current) { coarse(); return; }
      if (!sa) {
        // same time, but its frame is just being swapped (new slot, look-back not there yet): what is on screen still holds
        if (p && f.shown.level !== 1000 && latest !== null && now - f.latestAt < FINE_SLOT_SWAP_MS) paintFine();
        else coarse();
        return;
      }
      const v = fineViewOf(map);
      f.level = v.level;
      if (v.level === 1000 || !v.overview.length) { showFine(sa, 1000, [], v.key, false); note(1000); f.expect = false; f.loadTimes?.check(); return; }
      const fetchNow = !map.isMoving() && !suspendedRef.current;
      const statesOf = (s: string, tiles: readonly RadarTile[], fetch: boolean) => tiles.map((t) => ({ t, s: hd250Store.get(s, t.tx, t.ty, runFine, t.level, fetch) }));
      const best = (s: string, fetch: boolean) => {
        // the whole overview first (panning then never falls back to 1 km), the 250-m tiles in view behind it
        const all = statesOf(s, HD500_TILE_LIST, fetch), overview = all.filter((x) => v.overview.includes(x.t)), tiles = statesOf(s, v.tiles, fetch);
        const there = (l: typeof all) => l.every((x) => x.s.kind === 'ready' || x.s.kind === 'dry');
        const level: RadarFineLevel = v.level === 250 && there(tiles) ? 250 : there(overview) ? 500 : 1000;
        return { level, use: level === 250 ? tiles : level === 500 ? overview : [], pending: [...overview, ...tiles].some((x) => x.s.kind === 'loading') };
      };
      const b = best(sa, fetchNow), open = b.level !== v.level && b.pending;
      f.expect = b.pending || b.level !== 1000;
      if (open && f.shown.level !== 1000 && f.shown.stamp && f.shown.stamp !== sa) {   // a new slot on its way: the old fine picture stays
        if (f.shown.key === v.key) { paintFine(); return; }
        const old = best(f.shown.stamp, false);
        if (old.level !== 1000) { showFine(f.shown.stamp, old.level, old.use, v.key, false); note(old.level); return; }
      }
      showFine(sa, b.level, b.use, v.key, false);
      note(b.level);
      f.loadTimes?.check();
    };
    /** Puts a level on screen: its tile layers (made when needed), the level change as a cross-fade (`hard` = at once). */
    const showFine = (stamp: string | null, level: RadarFineLevel, tiles: { t: RadarTile; s: Hd250TileState }[], key: string, hard: boolean) => {
      const map = mapRef.current, f = fineRef.current, layers = hd250LayersRef.current;
      if (!map) return;
      const mask1km = hdMaskRef.current.DE ?? null, mk = hd250MaskRef.current;
      if (mk.src !== mask1km) { mk.src = mask1km; mk.tiles.clear(); }
      const above = layerRefs.current.ki?.id, wet = new Set<string>();
      for (const { t, s } of tiles) {
        if (s.kind !== 'ready') continue;   // dry: nothing to draw (RV is dry there too)
        let e = layers.get(t.id);
        if (!e) {
          const layer = new RainLayer({ id: t.id, colorRamp: wkRainRampRef.current?.log ?? precipRainRampLog, opacity: 0, filter: hd.filter, edge: hdEdgeRef.current });
          layer.onDraw = () => { layer.onDraw = null; f.loadTimes?.drawn('fine'); };
          e = { tile: t, layer };
          layers.set(t.id, e);
          // directly above the national radars, visible as the DE layer is
          map.addLayer(layer, above && map.getLayer(above) ? above : undefined);
          map.setLayoutProperty(t.id, 'visibility', map.getLayoutProperty(RADAR_HD_LAYER_IDS.DE, 'visibility') ?? 'visible');
        }
        let mask = mask1km ? mk.tiles.get(t.id) ?? null : null;
        if (mask1km && !mask) { mask = hd250TileMask(mask1km, t.tx, t.ty, t.level); mk.tiles.set(t.id, mask); }
        e.layer.setFrame({
          values: withDisplayMin(s.values), width: HD250_TILE_W, height: HD250_TILE_H, corners: hd250TileCorners(t.tx, t.ty, t.level),
          warpLnglat: hd250TileMesh(t.tx, t.ty, t.level), warpN: radarTileWarpN(t.level), mask, stable: true,
        });
        wet.add(t.id);
      }
      if (level !== 1000 && !wet.size) f.loadTimes?.drawn('fine');   // no rain in view: nothing to wait for
      const prev = f.shown.level;
      f.shown = { level, stamp, key };
      if (level !== prev || hard) {
        window.cancelAnimationFrame(f.raf);
        f.from = prev;
        f.fade = hard || level === prev || prefersReducedMotion() ? 1 : 0;
        if (f.fade < 1) {
          const t0 = performance.now();
          const step = () => {
            if (mapRef.current !== map) return;
            f.fade = Math.min(1, (performance.now() - t0) / FINE_FADE_MS);
            if (f.fade < 1) f.raf = window.requestAnimationFrame(step);
            else dropFine((t) => t.level !== f.shown.level);
            paintFine();
          };
          f.raf = window.requestAnimationFrame(step);
        }
      }
      dropFine((t) => (t.level === level ? !wet.has(t.id) : f.fade === 1 || t.level !== f.from));
      paintFine();
    };
    // Phase RR (Profil): Komposit zur ABSOLUTEN Gültigkeitszeit — RV nach Gültigkeitszeit inkl. Rückblick (`rvPast`),
    // INCA nach Vorlauf wie oben, im Rückblick nur Messungen (`radarProfileComposite`). Zwischen zwei Radarzeiten
    // mischt der Morph die beiden Frames in 5-%-Schritten. Ohne Profil läuft der Bestand darunter unverändert.
    // Phase PF (M1): before the stack (and its time axis) is there, the profile draws the early analysis frame at its own time.
    const tMs = timeMs ?? (profile && !nowcastRef.current && earlyRvRef.current ? earlyRvRef.current.runAt.getTime() : null);
    if (import.meta.env.DEV) {
      const w = window as unknown as { __pfDraw?: Array<Record<string, unknown>> };
      (w.__pfDraw ??= []).push({ t: Math.round(performance.now()), profile: !!profile, timeMs: timeMs ?? null, tMs, rv: !!nowcastRef.current, early: !!earlyRvRef.current, tick: nowcastTick, active: [...active].join(',') });
    }
    if (profile && tMs != null) {
      const tb = timeBracket;
      const q = tb ? morphStep(tb.frac) : 0;
      if (!hd.on) {
        const compositor = (compositorRef.current ??= new PrecipCompositor());
        const cache = profileFramesRef.current;
        const frameAt = (ms: number): CompositeFrame => {
          const hit = cache.get(ms);
          if (hit) return hit;
          const now = Date.now();
          const input = radarProfileComposite(ms, now, {
            rv: rvFor(true), inca: incaGridRef.current, rzc: meteoRadarRef.current,
            rvPast: radarPast?.rv ?? null, rzcPast: radarPast?.rzc ?? null,
            rzcNc: rzcNcRef.current, inca5: inca5Ref.current,
          });
          const f = compositor.build(input.h, input.sources, now);
          cache.set(ms, f);
          while (cache.size > 6) { const oldest = cache.keys().next().value; if (oldest === undefined) break; cache.delete(oldest); }
          return f;
        };
        let shown: CompositeFrame;
        if (tb && tb.bMs !== tb.aMs && q > 0 && q < 1) {
          const a = frameAt(tb.aMs), b = frameAt(tb.bMs);
          let buf = profileMorphBufRef.current;
          if (!buf || buf.length !== a.values.length) { buf = new Uint8Array(a.values.length); profileMorphBufRef.current = buf; }
          shown = { ...a, values: lerpValues(a.values, b.values, q, buf) };
        } else {
          shown = frameAt(tb ? (q >= 1 ? tb.bMs : tb.aMs) : tMs);
        }
        // Ein Mesh für alle Profil-Frames: der RainLayer baut die Geometrie nur bei neuer Mesh-Referenz neu.
        const mesh = (profileMeshRef.current ??= shown.warpLnglat);
        rain.setFrame({
          values: shown.values, width: shown.width, height: shown.height, corners: shown.corners,
          warpLnglat: mesh, warpN: shown.warpN, warpRows: shown.warpRows,
        });
      }
      // Phase HD-1: the same validity times on the native grids; the morph mixes per source (both frames present),
      // a source present on one side only is shown as it is (no fade against nothing).
      if (hd.on) {
        const hdCache = hdFramesRef.current;
        const pickAt = (ms: number): CompositePick => {
          const hit = hdCache.get(ms);
          if (hit) return hit;
          const now = Date.now();
          const input = radarProfileComposite(ms, now, {
            rv: rvFor(true), inca: incaGridRef.current, rzc: meteoRadarRef.current,
            rvPast: radarPast?.rv ?? null, rzcPast: radarPast?.rzc ?? null,
            rzcNc: rzcNcRef.current, inca5: inca5Ref.current,
          });
          const p = pickCompositeFrames(input.h, input.sources, now);
          hdCache.set(ms, p);
          while (hdCache.size > 6) { const oldest = hdCache.keys().next().value; if (oldest === undefined) break; hdCache.delete(oldest); }
          return p;
        };
        // Phase ZT: report the frames of the nearer radar time (no morph — the relief picture shows measured/nowcast frames).
        if (radarPickCbRef.current) {
          const nearMs = tb ? (q >= 0.5 ? tb.bMs : tb.aMs) : tMs;
          const p = pickAt(nearMs);   // cached per time; a new object after a new nowcast (cache cleared) ⇒ report again
          if (lastRadarPickSrcRef.current !== p) {
            lastRadarPickSrcRef.current = p;
            const log = (f: object) => (f as { values2?: Uint8Array }).values2;
            const rvSrc = nowcastRef.current ?? earlyRvRef.current, incaSrc = incaGridRef.current, rf0 = rvSrc?.frames[0];
            const pick: ProfileRadarPick = {
              timeMs: nearMs,
              DE: p.rv && rvSrc && rf0 ? { values: p.rv.values, values2: log(p.rv), width: rf0.width, height: rf0.height, corners: rvSrc.corners } : null,
              AT: p.inca && incaSrc ? { values: p.inca.values, values2: log(p.inca), width: p.inca.width, height: p.inca.height, corners: incaSrc.corners } : null,
              CH: p.rzc ? { values: p.rzc.values, values2: log(p.rzc), width: p.rzc.width, height: p.rzc.height, corners: p.rzc.corners } : null,
            };
            lastRadarPickRef.current = pick;
            radarPickCbRef.current(pick);
          }
        }
        if (tb && tb.bMs !== tb.aMs && q > 0 && q < 1) {
          const a = pickAt(tb.aMs), b = pickAt(tb.bMs);
          const bufs = hdMorphBufRef.current, bufs2 = hdMorphBuf2Ref.current;
          // HD-4: with the morph switch, a source whose flow A → B is ready is drawn as frame A + morph (GPU); a flow not
          // yet there is asked for (`flowPumpRef`, a tick redraws on arrival), the source meanwhile mixes linearly as before.
          if (hdMorphRef.current) {
            const missing: FlowPair[] = [];
            const morphOf = (x: { values: Uint8Array; values2?: Uint8Array; width?: number; height?: number } | null, y: typeof x, key: 'DE' | 'AT' | 'CH', w: number, h: number): RainMorph | null => {
              if (!x || !y || x === y || x.values.length !== y.values.length || x.values.length !== w * h) return null;
              if (!!x.values2 !== !!y.values2) return null;   // one side with a log plane only ⇒ linear mix (planes must match)
              const flow = flowCached(x.values, y.values);
              if (!flow) { missing.push({ a: x.values, b: y.values, w, h, c: key, aMs: tb.aMs, bMs: tb.bMs }); return null; }
              const pb = y.values2 && x.values2 ? y.values2 : y.values;
              return { b: pb, flow, frac: q };
            };
            const rvEff = nowcastRef.current ?? earlyRvRef.current;
            const rvW = rvEff?.frames[0]?.width ?? 0, rvH = rvEff?.frames[0]?.height ?? 0;
            const morphs: HdMorphs = {
              DE: morphOf(a.rv, b.rv, 'DE', rvW, rvH),
              AT: morphOf(a.inca, b.inca, 'AT', a.inca?.width ?? 0, a.inca?.height ?? 0),
              CH: morphOf(a.rzc, b.rzc, 'CH', a.rzc?.width ?? 0, a.rzc?.height ?? 0),
            };
            flowWantedRef.current = missing;
            if (missing.length) flowPumpRef.current();
            // frame A for the morphing sources, the linear mix for the others (mixedLinear below)
            const mixedOrA = <T extends { values: Uint8Array; values2?: Uint8Array }>(x: T | null, y: T | null, key: 'DE' | 'AT' | 'CH'): T | null => (morphs[key] ? x : mixed(x, y, key));
            const mixed = <T extends { values: Uint8Array; values2?: Uint8Array }>(x: T | null, y: T | null, key: 'DE' | 'AT' | 'CH'): T | null => {
              if (!x || !y || x === y || x.values.length !== y.values.length) return q >= 0.5 ? (y ?? x) : (x ?? y);
              let buf = bufs[key];
              if (!buf || buf.length !== x.values.length) { buf = new Uint8Array(x.values.length); bufs[key] = buf; }
              if (x.values2 && y.values2 && x.values2.length === y.values2.length) {
                let buf2 = bufs2[key];
                if (!buf2 || buf2.length !== x.values2.length) { buf2 = new Uint8Array(x.values2.length); bufs2[key] = buf2; }
                return { ...x, values: mixHd(x.values, y.values, q, buf), values2: mixHd(x.values2, y.values2, q, buf2) };
              }
              const { values2: _drop, ...rest } = x as T & { values2?: Uint8Array };
              void _drop;
              return { ...(rest as T), values: mixHd(x.values, y.values, q, buf) };
            };
            syncHd({ rv: mixedOrA(a.rv, b.rv, 'DE'), inca: mixedOrA(a.inca, b.inca, 'AT'), rzc: mixedOrA(a.rzc, b.rzc, 'CH'), d2: null }, morphs);
            syncHd250(b.rv, 'between');
            return;
          }
          const mixed = <T extends { values: Uint8Array; values2?: Uint8Array }>(x: T | null, y: T | null, key: 'DE' | 'AT' | 'CH'): T | null => {
            if (!x || !y || x === y || x.values.length !== y.values.length) return q >= 0.5 ? (y ?? x) : (x ?? y);
            let buf = bufs[key];
            if (!buf || buf.length !== x.values.length) { buf = new Uint8Array(x.values.length); bufs[key] = buf; }
            // HD-3: both sides with a log plane ⇒ mix that plane (geometric in mm/h); otherwise the linear plane only.
            if (x.values2 && y.values2 && x.values2.length === y.values2.length) {
              let buf2 = bufs2[key];
              if (!buf2 || buf2.length !== x.values2.length) { buf2 = new Uint8Array(x.values2.length); bufs2[key] = buf2; }
              return { ...x, values: mixHd(x.values, y.values, q, buf), values2: mixHd(x.values2, y.values2, q, buf2) };
            }
            const { values2: _drop, ...rest } = x as T & { values2?: Uint8Array };
            void _drop;
            return { ...(rest as T), values: mixHd(x.values, y.values, q, buf) };
          };
          syncHd({ rv: mixed(a.rv, b.rv, 'DE'), inca: mixed(a.inca, b.inca, 'AT'), rzc: mixed(a.rzc, b.rzc, 'CH'), d2: null });
          syncHd250(b.rv, 'between');
        } else {
          const atMs = tb ? (q >= 1 ? tb.bMs : tb.aMs) : tMs, pe = pickAt(atMs);
          syncHd(pe);
          syncHd250(pe.rv, String(atMs));
        }
      }
      return;
    }
    // DACH-Komposit: pro Zelle das richtige Landesradar (DE RADOLAN / AT INCA /
    // CH rzc) im jeweiligen Nowcast-Horizont. Bewusst OHNE `d2` → jenseits des
    // Land-Horizonts bleiben Zellen leer (keine ICON-D2-Verlängerung).
    // Das Warp-Mesh ist auch für dieses reguläre lat/lon-Gitter PFLICHT: ohne
    // es interpoliert der RainLayer das Quad linear in Mercator und der Regen
    // lag bis 30 km zu weit nördlich (§14 `audit/karten-layer-verortung.md`).
    // Phase NC: AT/CH by validity time (now + h) from the derived products when they are there.
    const mapSources = { rv: rvFor(forecastHour === 0), inca: incaGridRef.current, rzc: meteoRadarRef.current, rzcNc: rzcNcRef.current, inca5: inca5Ref.current };
    if (hd.on) {
      const pw = pickCompositeFrames(forecastHour, mapSources, Date.now());
      syncHd(pw);
      // Phase R250: only the analysis (slider at „jetzt") is an RV analysis ⇒ tiles; every other hour stays 1 km.
      syncHd250(pw.rv, `h${forecastHour}`);
    } else {
      const frame = (compositorRef.current ??= new PrecipCompositor()).build(forecastHour, mapSources, Date.now());
      rain.setFrame({
        values: frame.values, width: frame.width, height: frame.height, corners: frame.corners,
        warpLnglat: frame.warpLnglat, warpN: frame.warpN, warpRows: frame.warpRows,
      });
    }
    // Phase RR: `timeMs`/`profileMorphKey`/`radarPast` ändern sich nur im Profil — ohne Profil keine zusätzlichen Läufe.
    // Phase HD-4: `hdFlowTick` tickt nur, wenn ein Bewegungsfeld fertig ist (nur mit `?hdmorph=1`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forecastHour, nowcastTick, active, modelSource, forecast, timeMs, profileMorphKey, radarPast, hdFlowTick, hd250On]);

  // Playback stopped, or the map is back in front: the fine tiles may be asked for again (`runFine` = only the tile sync of
  // the last draw run, the 1-km frames are untouched).
  useEffect(() => { runFine(); }, [playing, suspended, runFine]);

  // Wolken-Layer (ICON-D2 CLCT): bei jeder Slider-Bewegung den Frame mit der
  // nächstgelegenen Gültigkeitszeit setzen. Deckt den ganzen ICON-D2-Horizont ab.
  useEffect(() => {
    const cloudL = layerRefs.current.clouds;
    if (!cloudL || !active.has('clouds')) return;
    // Bei aktiver Fusion-Wolken (gewählt UND Daten bereit) speist der zentrale
    // Fusion-Effekt (Adapter); hier zurücktreten. Fehlt/scheitert die Fusion → nativ.
    if (fusionActiveFor('clouds')) return;
    const cl = iconD2CloudsRef.current;
    if (!cl || cl.frames.length === 0) return;
    const target = Date.now() + forecastHour * 3600_000;
    // Sub-Stunden-Positionen zwischen den beiden Frames interpolieren: die RGBA-
    // Bytes (R/G/B = tief/mittel/hoch, 0..255, lineare %-Kodierung) linear mischen
    // → flüssiges Scrubbing statt harter Stundensprünge. Puffer wiederverwendet.
    const { a, b, frac } = bracketAtValidTime(cl.frames, target);
    let values = a.values;
    if (frac > 0.001 && a !== b && a.values.length === b.values.length) {
      let out = cloudLerpBufRef.current;
      if (!out || out.length !== a.values.length) { out = new Uint8Array(a.values.length); cloudLerpBufRef.current = out; }
      const pa = a.values, pb = b.values, g = 1 - frac;
      for (let i = 0; i < out.length; i++) out[i] = pa[i] * g + pb[i] * frac;
      values = out;
    }
    cloudL.setFrame({ values, width: a.width, height: a.height, corners: cl.corners });
    reportValidAt(target);
  }, [forecastHour, nowcastTick, active, modelSource, forecast, reportValidAt]);

  // Wind-Layer (natives ICON-D2 u/v-10m): bei jeder Slider-Bewegung den Frame
  // setzen — bei Sub-Stunden-Positionen im GESCHWINDIGKEITSRAUM zwischen den
  // beiden Stunden-Frames interpoliert (smooth Scrubbing wie Windy, konsistent
  // mit Niederschlag/Temperatur). Sobald geladen, ersetzt das die Fusion-Quelle.
  useEffect(() => {
    const wind = layerRefs.current.wind;
    const myGen = ++windReqGenRef.current;   // zuerst: ein spätes Bild (vorige Höhe, Layer inzwischen aus) verfällt immer
    if (!wind || !active.has('wind')) return;
    // Aktive Quelle je nach Höhe: Surface = 10 m, sonst Druckfläche.
    const lvl = windLevel;
    windLevelRef.current = lvl;
    showWindLayer();
    // Bei aktiver Fusion-Wind + Surface (gewählt UND Daten bereit) speist die gridded
    // Fusion (zentraler Fusion-Effekt); hier nativ zurücktreten. Fehlt/scheitert die
    // Fusion → nativ (ICON-D2) rendert weiter.
    if (lvl === 'surface' && fusionActiveFor('wind')) return;
    const wd = lvl === 'surface' ? iconD2WindRef.current : levelWindRef.current[lvl];
    if (!wd || wd.frames.length === 0) return;
    const targetMs = Date.now() + forecastHour * 3600_000;
    // Blend+Upsample+Pack laufen off-main (Worker, s. windFrameAtValidTimeAsync);
    // ein rascher weiterer Slider-Tick kann diese Anfrage überholen, bevor sie
    // zurück ist — Generation-Guard verhindert, dass ein verspätetes Ergebnis
    // den Wind kurz auf eine alte Slider-Position zurückspringen lässt.
    windFrameAtValidTimeAsync(wd, targetMs, windUpsampleOf(wd) ?? wind.upsampleFactor, wind.windTextureKind)
      .then((res) => {
        if (windReqGenRef.current !== myGen) return;
        windDrawnRef.current = lvl;
        if (res.kind === 'image') {
          wind.setWindData(res.frame.image, {
            width: res.frame.width, height: res.frame.height,
            uMin: res.frame.uMin, uMax: res.frame.uMax, vMin: res.frame.vMin, vMax: res.frame.vMax,
            uvBounds: wd.uvBounds, upsample: windUpsampleOf(wd),
          });
          reportValidAt(res.frame.validAt.getTime());
        } else {
          wind.setWindDataPacked(
            res.packed, res.width, res.height,
            { width: res.width, height: res.height, uMin: res.uMin, uMax: res.uMax, vMin: res.vMin, vMax: res.vMax, uvBounds: wd.uvBounds },
            res.key,
          );
          reportValidAt(targetMs);
        }
        showWindLayer();
      })
      .catch(() => {
        // Worker-Fehler o. Ä. (selten, s. windFrameAtValidTimeAsync) — dieser
        // eine Tick bleibt aus, der vorige Frame bleibt sichtbar.
      });
  }, [forecastHour, nowcastTick, active, windLevel, modelSource, forecast, reportValidAt]);

  // Wind-Höhe (Druckfläche) laden + anwenden. Surface kommt aus installWind
  // (ICON-D2); Druckflächen ebenso aus ICON-D2, je Level gecacht. Frame-Setzen läuft
  // über den Slider-Effekt oben (nowcastTick triggert ihn neu).
  useEffect(() => {
    windLevelRef.current = windLevel;
    const wind = layerRefs.current.wind;
    if (!wind || !active.has('wind')) return;
    let cancelled = false;
    void (async () => {
      if (windLevel === 'surface') {
        if (!iconD2WindRef.current) { updateStatus('wind', {}); await installWindRef.current?.(); }
        if (!cancelled && iconD2WindRef.current) {
          updateStatus('wind', { ok: { model: windModelLabel(iconD2WindRef.current), fetchedAt: Date.now(), ref: runRef(iconD2WindRef.current?.runAt) } });
          setNowcastTick((t) => t + 1);
        }
        return;
      }
      // Druckfläche (gecacht je Level).
      if (!levelWindRef.current[windLevel]) {
        updateStatus('wind', {});
        try {
          const wd = await fetchIconD2PressureWind(windLevel, undefined, (partial) => {
            if (cancelled || windLevelRef.current !== windLevel) return;
            levelWindRef.current[windLevel] = partial;
            setNowcastTick((t) => t + 1);
          });
          levelWindRef.current[windLevel] = wd;
          if (cancelled) { if (windLevelRef.current === windLevel) setNowcastTick((t) => t + 1); return; }
        } catch {
          if (!cancelled) updateStatus('wind', { err: `Höhenwind ${windLevel} hPa (DWD ICON-D2) nicht verfügbar` });
          return;
        }
      }
      if (cancelled || windLevelRef.current !== windLevel) return;
      updateStatus('wind', { ok: { model: `DWD ICON-D2 ${windLevel} hPa · 2,2 km`, fetchedAt: Date.now(), ref: runRef(levelWindRef.current[windLevel]?.runAt) } });
      setNowcastTick((t) => t + 1);
    })();
    return () => { cancelled = true; };
  }, [windLevel, active]);

  // Wind-Partikel-Steuerung → Layer. `density` skaliert die (viewport-basierte)
  // Partikelzahl; „Intensiv" verbreitert die Punkte und verlängert den Schweif
  // (fadeOpacity) für den volleren windy-„intensive"-Look. Greift auf der einen
  // dauerhaften WindLayer-Instanz (Toggle ändert nur Sichtbarkeit, re-creïert nicht).
  useEffect(() => {
    const wind = layerRefs.current.wind;
    if (!wind) return;
    wind.setShowParticles(windCfg.on);
    wind.setDensityMultiplier(windCfg.density * (windCfg.intensive ? 2.1 : 1));
    // WG-1: feine Filamente statt fetter Punkte — die hohe Dichte und die kleine
    // Punktgroesse sind EIN Paar, einzeln kippt die Optik (Globus: 1,7).
    wind.setPointSize(windCfg.intensive ? 2.0 : WEATHER_WIND_POINT_SIZE);
    // Schweiflänge = Tempo × Lebensdauer der Spur. 0,972 ⇒ ~36 Frames ⇒ bei den
    // ~0,6 px/Frame der Übersicht ein ~22-px-Strich mit weichem Auslauf — die
    // Kometenform der Vorlage (WetterOnline: ~25 px). Vorher 0,955 ⇒ 22 Frames
    // ⇒ 4 px, also ein Punkt. „Intensiv" hängt einen längeren Schweif an.
    // ACHTUNG, historisch: diese Rechnung stimmte bis 2026-08-08 NICHT — das
    // Trail-Komposit blendete Farbe UND Alpha ab und multiplizierte beim
    // Zusammensetzen ein zweites Mal mit dem Alpha, wodurch die Spur mit
    // fadeOpacity² zerfiel (0,972 wirkte wie 0,9448, also ~10 statt ~19 px).
    // Behoben in shaders.ts/screenFrag; Messung: audit/windpartikel-schweif.md.
    // Die Zahlen hier sind seither unverändert und beschreiben wieder die Realität.
    wind.setFadeOpacity(windCfg.intensive ? 0.982 : WEATHER_WIND_FADE);
  }, [windCfg, active]);

  // Niederschlag aktiv: keine Wind-Einfärbung (Heatmap) darunter — die Partikel bleiben. Sonst überlagern sich zwei Farbskalen.
  const precipActive = active.has('nowcast');
  precipActiveRef.current = precipActive;
  useEffect(() => {
    layerRefs.current.wind?.setShowHeatmap(wk ? mainLayer([...active]) === 'wind' : !precipActive);
  }, [precipActive, active, wk]);

  // Temperatur-Layer (natives ICON-D2 t_2m): bei jeder Slider-Bewegung den Frame
  // mit der nächstgelegenen Vorlaufstunde setzen. Das DEM-Bild (hsurf-Refinement)
  // ist über setDem bereits aktiv. Sobald geladen, ersetzt das die Fusion-Temp.
  useEffect(() => {
    const temp = layerRefs.current.temp;
    if (!temp || !active.has('temp')) return;
    // Bei aktiver Fusion-Temp (gewählt UND Daten bereit) speist die gridded Fusion
    // (zentraler Fusion-Effekt); nativ zurücktreten. Fehlt/scheitert die Fusion → nativ.
    if (fusionActiveFor('temp')) return;
    const td = iconD2TempRef.current;
    if (!td || td.frames.length === 0) return;
    const targetMs = Date.now() + forecastHour * 3600_000;
    // Sub-Stunden-Positionen im Werteraum zwischen den beiden Stunden-Frames
    // interpolieren (t_2m ist gegen feste vMin/vMax normiert → Pixel-Lerp korrekt),
    // damit der Slider flüssig scrubbt statt zwischen Stunden zu springen.
    const { a, b, frac } = bracketAtValidTime(td.frames, targetMs);
    const image = frac > 0.001 && a !== b ? lerpFrameImage(a.image, b.image, frac, 'temp-native') : a.image;
    temp.setData(image, {
      width: a.width, height: a.height,
      vMin: td.vMin, vMax: td.vMax, uvBounds: td.uvBounds,
    });
    reportValidAt(targetMs);
  }, [forecastHour, nowcastTick, active, modelSource, forecast, reportValidAt]);

  // Böen-Layer (natives ICON-D2 vmax_10m): bei jeder Slider-Bewegung den Frame
  // mit der nächstgelegenen Vorlaufstunde setzen.
  useEffect(() => {
    const gust = layerRefs.current.gust;
    if (!gust || !active.has('gust')) return;
    const gd = iconD2GustRef.current;
    if (!gd || gd.frames.length === 0) return;
    // P0-2: vmax_10m ist ein Perioden-Maximum → am Analyse-Schritt t+0 strukturell
    // 0. minStepHours=1 überspringt diesen Null-Schritt, damit „jetzt" ein echtes
    // Böen-Intervall zeigt statt flächiger Windstille.
    // Sub-Stunden-Positionen zwischen den beiden Frames interpolieren (feste
    // vMin/vMax → Pixel-Lerp korrekt) → flüssiges Scrubbing statt Stundensprüngen.
    const targetMs = Date.now() + forecastHour * 3600_000;
    const { a, b, frac } = bracketAtValidTime(gd.frames, targetMs, 1);
    const image = frac > 0.001 && a !== b ? lerpFrameImage(a.image, b.image, frac, 'gust-native') : a.image;
    gust.setData(image, {
      width: a.width, height: a.height,
      vMin: gd.vMin, vMax: gd.vMax, uvBounds: gd.uvBounds,
    });
    reportValidAt(targetMs);
  }, [forecastHour, nowcastTick, active, reportValidAt]);

  // Gewitterpotenzial-Layer (Feature F1, fusioniertes ICON-D2 cape×cin×lpi): bei
  // jeder Slider-Bewegung den Frame der nächstgelegenen Gültigkeitszeit setzen.
  useEffect(() => {
    const thunder = layerRefs.current.thunder;
    if (!thunder || !active.has('thunder')) return;
    const td = iconD2ThunderRef.current;
    if (!td || td.frames.length === 0) return;
    // Sub-Stunden-Positionen zwischen den beiden Frames interpolieren (fester
    // Wertebereich 0..100 → Pixel-Lerp korrekt) → flüssiges Scrubbing. Über den
    // 0–12-h-Horizont hinaus liefert bracketAtValidTime den nächstliegenden Frame.
    const targetMs = Date.now() + forecastHour * 3600_000;
    const { a, b, frac } = bracketAtValidTime(td.frames, targetMs);
    const image = frac > 0.001 && a !== b ? lerpFrameImage(a.image, b.image, frac, 'thunder-native') : a.image;
    thunder.setData(image, {
      width: a.width, height: a.height,
      vMin: td.vMin, vMax: td.vMax, uvBounds: td.uvBounds,
    });
    reportValidAt(targetMs);
  }, [forecastHour, nowcastTick, active, reportValidAt]);

  // Blitz-Vorhersage-Layer (Feature F2, ICON-D2 lpi_max): bei jeder Slider-
  // Bewegung den Frame der nächstgelegenen Gültigkeitszeit setzen.
  useEffect(() => {
    const lightningFc = layerRefs.current.lightningfc;
    if (!lightningFc || !active.has('lightningfc')) return;
    const ld = iconD2LightningFcRef.current;
    if (!ld || ld.frames.length === 0) return;
    // minStepHours = 1: `lpi_max` ist als Intervall-Maximum am Analyse-Schritt
    // t+0 strukturell 0 → bei „jetzt" sonst flächig leer (QA-Befund D4, wie Böen).
    // Sub-Stunden-Positionen zwischen den beiden Frames interpolieren (fester
    // Wertebereich 0..30 J/kg → Pixel-Lerp korrekt) → flüssiges Scrubbing.
    const targetMs = Date.now() + forecastHour * 3600_000;
    const { a, b, frac } = bracketAtValidTime(ld.frames, targetMs, 1);
    const image = frac > 0.001 && a !== b ? lerpFrameImage(a.image, b.image, frac, 'lightningfc-native') : a.image;
    lightningFc.setData(image, {
      width: a.width, height: a.height,
      vMin: ld.vMin, vMax: ld.vMax, uvBounds: ld.uvBounds,
    });
    reportValidAt(targetMs);
  }, [forecastHour, nowcastTick, active, reportValidAt]);

  // Rotationspotenzial-Layer (Feature F5, fusioniertes+geglättetes ICON-D2
  // uh_max×uh_max_low×sdi_2): bei jeder Slider-Bewegung den Frame der nächst-
  // gelegenen Gültigkeitszeit setzen. minStepHours=1: uh_max/uh_max_low sind
  // Intervall-Maxima → am Analyse-Schritt degeneriert (audit §8.1), sonst bei
  // „jetzt" ohne Stütze. R = geglätteter Score/100 (fester 0..1-Bereich → Pixel-
  // Lerp korrekt) → flüssiges Scrubbing. Über 0–12 h hinaus nächstliegender Frame.
  useEffect(() => {
    const rotation = layerRefs.current.rotation;
    if (!rotation || !active.has('rotation')) return;
    const rd = iconD2RotationRef.current;
    if (!rd || rd.frames.length === 0) return;
    const targetMs = Date.now() + forecastHour * 3600_000;
    const { a, b, frac } = bracketAtValidTime(rd.frames, targetMs, 1);
    const image = frac > 0.001 && a !== b ? lerpFrameImage(a.image, b.image, frac, 'rotation-native') : a.image;
    rotation.setData(image, {
      width: a.width, height: a.height,
      vMin: rd.vMin, vMax: rd.vMax, uvBounds: rd.uvBounds,
    });
    reportValidAt(targetMs);
  }, [forecastHour, nowcastTick, active, reportValidAt]);

  // Schnee-Layer (Feature F4, ICON-D2 h_snow / snow_gsp): bei jeder Slider-
  // Bewegung den Frame der nächstgelegenen Gültigkeitszeit setzen.
  useEffect(() => {
    const snow = layerRefs.current.snow;
    if (!snow || !active.has('snow')) return;
    const sd = iconD2SnowRef.current;
    if (!sd || sd.frames.length === 0) return;
    // Modusabhängige visRange (< ~1 cm transparent) + minStepHours: Schneedecke
    // (h_snow) ist instantan → t+0 gültig (kein minStepHours); Neuschnee (snow_gsp)
    // ist akkumuliert → am Analyse-Schritt strukturell 0 → minStepHours=1 (wie
    // tot_prec/Böen), sonst bei „jetzt" flächig leer. R = cm/VMAX (fester Bereich)
    // → Pixel-Lerp korrekt → flüssiges Scrubbing. Über den Horizont hinaus der
    // nächstliegende Frame.
    if (!wk) snow.visRange = SNOW_VIS_RANGE[sd.mode];
    const minStep = sd.mode === 'fresh' ? 1 : 0;
    const targetMs = Date.now() + forecastHour * 3600_000;
    const { a, b, frac } = bracketAtValidTime(sd.frames, targetMs, minStep);
    const image = frac > 0.001 && a !== b ? lerpFrameImage(a.image, b.image, frac, 'snow-native') : a.image;
    snow.setData(image, {
      width: a.width, height: a.height,
      vMin: sd.vMin, vMax: sd.vMax, uvBounds: sd.uvBounds,
    });
    reportValidAt(targetMs);
  }, [forecastHour, nowcastTick, active, reportValidAt]);

  // DEV-Hooks (QA P1-1/P1-3): numerischer Punkt-Sampler je Layer +
  // automatisierter QA-Check gegen Open-Meteo. Nur im Dev-Build. Hängt an
  // forecastHour, damit die Closure die aktuell angezeigte Stunde nutzt.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const targetMs = () => Date.now() + forecastHour * 3600_000;
    const api: SampleApi = {
      hour: () => forecastHour,
      temp: (lon, lat) => sampleTempAt(iconD2TempRef.current, targetMs(), lon, lat),
      gust: (lon, lat) => sampleGustAt(iconD2GustRef.current, targetMs(), lon, lat),
      wind: (lon, lat) => sampleWindAt(iconD2WindRef.current, targetMs(), lon, lat),
      clouds: (lon, lat) => sampleCloudsAt(iconD2CloudsRef.current, targetMs(), lon, lat),
    };
    const w = window as unknown as Record<string, unknown>;
    w.__bsSample = api;
    w.__bsQA = () => runLayerQA(api);
    // P2-3: Schneegrenzen-Geometrie vs. OM-Frostgrenze (greift bei winterlicher Lage).
    w.__bsSnowlineQA = () => {
      const src = mapRef.current?.getSource(SNOWLINE_SOURCE_ID) as { _data?: GeoJSON.FeatureCollection } | undefined;
      const data = (src?._data as GeoJSON.FeatureCollection | undefined) ?? null;
      return runSnowlineQA(data, (lon, lat) => sampleDemAt(iconD2TempRef.current, lon, lat));
    };
    // On-device wind motion probe (dev-only ergonomic handle for phone remote
    // console): `await __windDiag()` reports measured direction sign + CSS px/s
    // straight from the GPU ping-pong so desktop↔mobile is compared as hard
    // numbers. Resolves the live layer so timing (created in addLayers) is moot.
    w.__windDiag = (o?: { count?: number; ms?: number }) =>
      layerRefs.current.wind?.windMotionDiag(o) ?? Promise.resolve({ error: 'wind layer not active — enable the Wind layer first' });
    return () => { delete w.__bsSample; delete w.__bsQA; delete w.__bsSnowlineQA; delete w.__windDiag; };
  }, [forecastHour]);

  // City temperature labels — windy-style: a small location dot + the bare,
  // temperature-coloured value (no city name, no pill). PERMANENTLY visible
  // (independent of the temperature layer toggle), updates with the forecast
  // slider, and uses the SAME DEM-aware lapse math as the heatmap shader so
  // the value matches the underlying pixel. ALWAYS tied to a real town/city
  // from the curated `DACH_CITIES` list (no free-floating grid numbers).
  // Density scales gently with zoom via `minZoomForRank`: rank 1 (top metros +
  // iconic peaks) always shown, rank 2-3 added at intermediate zooms, rank 4
  // (small towns + alpine villages) only at city-view zoom — so zooming in
  // reveals smaller places gradually, and each new label fades in (CSS).
  useEffect(() => {
    const map = mapRef.current;
    const markers = tempLabelMarkersRef.current;
    const removeAll = () => {
      markers.forEach((m) => m.remove());
      markers.clear();
    };
    // Phase RR: keine Stadt-Temperaturen im Niederschlags-Profil (RADAR_PROFILE.tempLabels).
    if (!map || wk || (profile && !RADAR_PROFILE.tempLabels)) {
      removeAll();
      return;
    }

    // Sampler-Quelle: BEVORZUGT das native ICON-D2-t_2m-Gitter (scharf, DEM-
    // korrigiert, pixelidentisch zum Raster) — dieselben Lapse-/demMax-Werte wie
    // der Temp-Shader (0,0065 · 4500). So brauchen die Labels die teure gridded
    // Fusion NICHT; die Fusion bleibt nur Fallback, bis das native Gitter da ist.
    let samplerOpts: TemperatureSamplerOptions | null = null;
    const td = iconD2TempRef.current;
    if (td && td.frames.length > 0) {
      const f = frameAtValidTime(td.frames, Date.now() + forecastHour * 3600_000);
      samplerOpts = {
        tempImage: f.image, tempUvBounds: td.uvBounds, vMin: td.vMin, vMax: td.vMax,
        demImage: td.demImage, demUvBounds: td.uvBounds, demMax: 4500, lapseRatePerM: 0.0065,
      };
    } else if (forecast) {
      const maxIdx = forecast.hours.length - 1;
      const lA = forecast.hours[Math.max(0, Math.min(maxIdx, forecastHour)) | 0]?.layers;
      if (lA?.temperature) samplerOpts = {
        tempImage: lA.temperature.image, tempUvBounds: lA.temperature.uvBounds,
        vMin: lA.temperature.vMin, vMax: lA.temperature.vMax,
        demImage: forecast.demImage ?? null, demUvBounds: lA.temperature.uvBounds,
        demMax: forecast.demMax ?? 4500, lapseRatePerM: forecast.lapseRatePerM ?? 0.0065,
      };
    }
    // Marker anlegen/wiederverwenden (Schlüssel = Stadtname). Neue Marker starten
    // unsichtbar (opacity 0) und blenden per CSS-Transition sanft ein, statt beim
    // Zoom abrupt aufzuploppen.
    const ensureMarker = (key: string, lng: number, lat: number): Marker => {
      let m = markers.get(key);
      // Verwaiste Marker (Element nicht mehr im DOM — z. B. nach Karten-Neuaufbau
      // unter StrictMode) verwerfen und neu anlegen, sonst blieben sie unsichtbar.
      if (m && !m.getElement().isConnected) { m.remove(); markers.delete(key); m = undefined; }
      if (!m) {
        const el = document.createElement('div');
        el.className = 'temp-label';
        el.style.opacity = '0';
        // Windy-Stil: kleiner Standort-Punkt + reine, eingefärbte Zahl. Die Zahl steht LINKS vom Punkt (Jan,
        // 2026-10-23): rechts davon steht der Ortsname der Basiskarte (`weatherLabelContrast`), beide decken sich nie.
        // Anker rechts + 2 px Versatz = der 4-px-Punkt liegt mittig auf dem Ort.
        el.innerHTML = `<span class="temp-label-val"></span><span class="temp-label-dot"></span>`;
        m = new maplibregl.Marker({ element: el, anchor: 'right', offset: [2, 0] })
          .setLngLat([lng, lat])
          .addTo(map);
        // Auf den nächsten Frame warten, dann opacity freigeben → Transition greift.
        requestAnimationFrame(() => { el.style.opacity = ''; });
        markers.set(key, m);
      }
      return m;
    };
    const writeMarker = (m: Marker, t: number, rankClass: string) => {
      const root = m.getElement();
      const cls = `temp-label ${rankClass}`;
      if (root.className !== cls) root.className = cls;
      const val = root.querySelector('.temp-label-val') as HTMLElement | null;
      // Nur schreiben/umfärben, wenn sich der Wert wirklich ändert — spart beim
      // Scrubben Layout/Paint, wenn Nachbarstunden denselben gerundeten Wert geben.
      const display = `${Math.round(t)}°`;
      if (val && val.textContent !== display) val.textContent = display;
      // Farbe auf der Wurzel → Punkt (currentColor) und Zahl erben sie.
      const col = tempLabelColor(t);
      if (root.dataset.col !== col) { root.style.color = col; root.dataset.col = col; }
    };

    // Painter: `getTemp(city)` → °C für jede sichtbare Stadt/Dorf. Quelle ist der
    // Live-Sampler (frisches Gitter) oder der Sofort-Cache (Kaltstart). Es werden
    // AUSSCHLIESSLICH Orte aus `DACH_CITIES` beschriftet — keine frei im Gitter
    // platzierten Zahlen, jede Temperatur klebt an einem echten Ort.
    // `getPlaceTemp`: the basemap's own places (zoom ≥ 8.2) — they stand in no list, so their value never comes from the
    // city file (a village may share a city's name); default = the same getter as the cities.
    const paint = (getTemp: (c: City) => number | null, getPlaceTemp: (c: City) => number | null = getTemp) => {
      const zoom = map.getZoom();
      const keep = new Set<string>();

      for (const city of DACH_CITIES) {
        if (zoom < minZoomForRank(city.rank)) continue;
        const t = getTemp(city);
        if (t == null || !Number.isFinite(t)) continue;
        writeMarker(ensureMarker(city.name, city.lng, city.lat), t, `temp-label-rank-${city.rank}`);
        keep.add(city.name);
      }

      // Ab Stadtansicht zusätzlich die Orte, die die BASISKARTE gerade selbst
      // beschriftet (Kleinstädte, Gemeinden, Dörfer). Jans Auftrag 2026-08-09:
      // beim Reinzoomen sollen auch Donauwörth, Neuburg & Co. ihre Temperatur
      // zeigen, nicht nur die kuratierte DACH_CITIES-Liste. Quelle sind die
      // ohnehin gerenderten `place`-Label-Features des Basemap-Stils — keine
      // neue Datenquelle, kein zusätzliches Byte, und die Zoomstaffel des Stils
      // sorgt automatisch dafür, dass nie mehr Orte auftauchen als beschriftet
      // sind. Der Wert kommt aus demselben DEM-korrigierten Sampler.
      if (zoom >= PLACE_LABEL_MIN_ZOOM) {
        for (const place of visiblePlaceLabels(map, keep)) {
          const t = getPlaceTemp({ name: place.name, lat: place.lat, lng: place.lng, rank: 4 });
          if (t == null || !Number.isFinite(t)) continue;
          writeMarker(ensureMarker(place.key, place.lng, place.lat), t, 'temp-label-rank-4');
          keep.add(place.key);
        }
      }

      // Nicht mehr benötigte Marker entfernen (außerhalb des Ausschnitts oder
      // durch Zoom verschwundene Ränge).
      for (const [key, m] of markers) {
        if (!keep.has(key)) { m.remove(); markers.delete(key); }
      }
    };

    // Render erst, wenn die Karte ihre Transform hat (sonst liefert getZoom()
    // NaN → nichts „sichtbar"). Sofort versuchen UND auf 'load' wiederholen, plus
    // bei jedem Zoom neu. Genau dieses 'load'-Gate macht den Cache-Sofortstart
    // wirksam: die Labels stehen, sobald der Basemap-Style da ist (~1 s) — lange
    // vor dem GRIB-Temperaturgitter.
    const renderWhenReady = (render: () => void): (() => void) => {
      render();
      if (!map.isStyleLoaded()) map.once('load', render);
      // 'moveend' deckt Zoom UND Pan ab — beim Reinzoomen tauchen rangniedrigere
      // Orte auf, beim Pannen folgt die Auswahl dem sichtbaren Ausschnitt.
      map.on('moveend', render);
      return () => { map.off('load', render); map.off('moveend', render); };
    };

    const atHour0 = Math.round(forecastHour) === 0;

    // City temperatures from buscosun Fusion (`sources/cityTemps.ts`) — on every layer, also under the temperature layer
    // (Jan 17.11.: a place shows the same number everywhere). The grid sampler stays for the basemap's own places and for a
    // city the file does not carry. Same guard as below: a degraded file neither paints nor replaces the cache.
    if (cityTemps && cityTemps !== 'pending') {
      const ct = cityTemps;
      const targetMs = Date.now() + forecastHour * 3600_000;
      const full: Record<string, number> = {};
      for (const c of DACH_CITIES) { const t = cityTempAt(ct, c.name, targetMs); if (t != null) full[c.name] = t; }
      if (Object.keys(full).length >= 8) {
        if (atHour0) saveTempLabelCache(full);
        const sampler = samplerOpts ? new TemperatureSampler(samplerOpts) : null;
        const fromGrid = (c: City) => (sampler ? sampler.sample(c.lng, c.lat) : null);
        return renderWhenReady(() => paint((c) => full[c.name] ?? fromGrid(c), fromGrid));
      }
    }

    if (samplerOpts) {
      // Frische Daten da → einmal alle Städte sampeln. Nur wenn das Gitter
      // tatsächlich Abdeckung liefert (genug endliche Werte), live rendern und —
      // beim „jetzt"-Frame — den Sofort-Cache aktualisieren. Bei degradierten/
      // leeren Daten (z. B. Lauf abgelaufen) NICHT speichern (Cache nicht
      // überschreiben) und stattdessen unten auf den Cache zurückfallen.
      const sampler = new TemperatureSampler(samplerOpts);
      const full: Record<string, number> = {};
      for (const c of DACH_CITIES) { const t = sampler.sample(c.lng, c.lat); if (t != null && Number.isFinite(t)) full[c.name] = t; }
      if (Object.keys(full).length >= 8) {
        if (atHour0) saveTempLabelCache(full);
        return renderWhenReady(() => paint((c) => sampler.sample(c.lng, c.lat)));
      }
      // sonst: durchfallen auf den Cache-Sofort-Render
    }

    // Kaltstart ODER degradierte Live-Daten: Labels SOFORT aus dem Cache der
    // letzten Sitzung zeigen (≤ 6 h alt). Sobald das frische Gitter geladen ist,
    // bumpt nowcastTick und dieser Effekt rendert mit den echten Werten neu.
    const cached = atHour0 ? loadTempLabelCache() : null;
    if (cached) {
      // Kaltstart: benannte Städte aus dem Cache. Sobald das frische Gitter lädt,
      // bumpt nowcastTick und der Effekt rendert mit den echten Werten neu.
      return renderWhenReady(() => paint((c) => cached[c.name] ?? null));
    }
    removeAll();
  }, [forecast, forecastHour, active, nowcastTick, cityTemps]);

  // Switch satellite tile template whenever the user picks a different
  // product. `setTiles` is the cheap path that keeps the existing source +
  // layer in place and just re-requests the new WMS URL.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const src = map.getSource(SAT_SOURCE_ID);
      if (!src || (src as { type: string }).type !== 'raster') return;
      const meta = satelliteSourceMeta(satProduct);
      (src as unknown as { setTiles: (urls: string[]) => void }).setTiles([meta.template]);
      // keine Referenzzeit: das gewechselte Produkt hat ein eigenes Capture-Datum,
      // das direkt darunter nachgeladen wird.
      updateStatus('sat', { ok: { model: meta.title, fetchedAt: Date.now() } });
      // Das neue Produkt hat ein eigenes Capture-Datum — nachladen wie beim
      // Erst-Einbau (V-19: sonst bliebe der Status dauerhaft ohne Referenzzeit).
      void fetchWmsLatestTime(meta.layerLocalName).then((t) => {
        if (t) updateStatus('sat', { ok: { model: meta.title, fetchedAt: Date.now(), ref: measuredRef(t.getTime()) } });
      });
    };
    if (mapLoadedRef.current || map.isStyleLoaded()) apply();
    else map.once('load', apply);
  }, [satProduct]);

  // apply visibility whenever the active set changes.
  // Re-apply layer visibility on every active-set or slider change. The
  // precipitation layer is now a single FusionEngine scalar — no per-hour
  // WMS swap, no Pan-EU vs DWD-RV layering, just one consistent grid.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const switched = active;
    const apply = () => {
      ensureLazyLayersRef.current?.(switched);
      // Example weather replaces the picture of the open map (the surface draws it); everything else stays on.
      const main = wk && wkExample ? mainLayer([...switched]) : null;
      const active = main ? new Set([...switched].filter((k) => k !== main)) : switched;
      const set: Record<string, boolean> = {
        wind: active.has('wind') && windShows(),
        clouds: active.has('clouds'),
        temperature: active.has('temp'),
        gust: active.has('gust'),
        [THUNDER_LAYER_ID]: active.has('thunder'),
        [LIGHTNINGFC_LAYER_ID]: active.has('lightningfc'),
        [SNOW_LAYER_ID]: active.has('snow'),
        [ROTATION_LAYER_ID]: active.has('rotation'),
        // „Niederschlag · jetzt–2 h": rein gemessenes Radar/Nowcast (Jan 2026-07-24).
        // Die Frame-Verfügbarkeit entscheidet zentral `precipCompositeReady`
        // (precipSource.ts, DACH-OR über die DE/AT/CH-Radarhorizonte) — jenseits des
        // Horizonts aus (keine Modellverlängerung). Der RainLayer ist die EINZIGE
        // Precip-Quelle (auch im Fusion-Modus); die Fusion-Modellhälfte ist raus.
        [NOWCAST_LAYER_ID]: active.has('nowcast') && precipFrameReady(forecastHour) && modelSourceRef.current.radar && !hdRef.current.on,
        // Phase HD-1: the native layers take the composite's place (same readiness rule); they only exist with the switch.
        // Phase NC: the unknown veil of the CH extrapolation follows the same rule (opacity does the rest).
        ...Object.fromEntries([...Object.values(RADAR_HD_LAYER_IDS), RADAR_HD_CH_UNKNOWN_LAYER_ID].map((id) => [
          id, hdRef.current.on && active.has('nowcast') && precipFrameReady(forecastHour) && modelSourceRef.current.radar,
        ])),
        // Phase R250: the 250-m tiles follow the DE 1-km layer's rule (they exist only with the switch; opacity does the rest).
        ...Object.fromEntries([...hd250LayersRef.current.keys()].map((id) => [
          id, active.has('nowcast') && precipFrameReady(forecastHour) && modelSourceRef.current.radar,
        ])),
        // Fusion-/Modell-Niederschlag (`precip-forecast`) stillgelegt → nie sichtbar.
        'precip-forecast': false,
        [SAT_LAYER_ID]: active.has('sat'),
        [LIGHTNING_LAYER_ID]: active.has('lightning'),
        [STATIONS_LAYER_ID]: active.has('stations') && !wk,   // the new surface writes the values themselves
        [CONFIDENCE_LAYER_ID]: active.has('confidence'),
        [SNOWLINE_CASING_ID]: active.has('snowline') && !wk,
        [SNOWLINE_LAYER_ID]: active.has('snowline'),
        // Zellbahnen: nur im belegten Fenster jetzt … +60 min. Steht der Slider
        // weiter vorn, ist der Layer AUS statt eine Aussage vorzutäuschen, für
        // die es keine Prognosespur gibt (D-04, Muster wie `nowcast` jenseits
        // des Radarhorizonts). Die Legende benennt genau das.
        ...Object.fromEntries(CELLS_LAYER_IDS.map((id) => [
          id, active.has('cells') && forecastHour * 60 <= CELLS_HORIZON_MIN,
        ])),
        // Hagel: beide Quellen sind reine ANALYSEN („jetzt"). Ab der ersten
        // Vorhersagestunde ist der Layer aus, statt einen alten Stand als
        // Aussage über die eingestellte Stunde auszugeben (D-04).
        ...Object.fromEntries(HAIL_LAYER_IDS.map((id) => [id, active.has('hail') && forecastHour === 0])),
        // Warnungen: KEINE Stundenschranke — anders als Radar-Analysen tragen
        // amtliche Warnungen ihre eigene Gültigkeit (`onset`/`expires`) und
        // reichen oft über den Slider hinaus. Gefiltert wird über die Daten
        // (`buildWarnFeatures` zur eingestellten Zeit), nicht über die
        // Sichtbarkeit: gilt zur gewählten Stunde nichts, ist die Quelle leer —
        // und die Legende sagt genau das.
        ...Object.fromEntries(WARN_LAYER_IDS.map((id) => [id, active.has('warnings')])),
        [FLOW_NOWCAST_LAYER_ID]: active.has('flownowcast') && modelSourceRef.current.radar,
        [POP_LAYER_ID]: active.has('poprob') && !wk && modelSourceRef.current.radar,
      };
      for (const id of Object.keys(set)) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', set[id] ? 'visible' : 'none');
        }
      }
      // precip-forecast/NOWCAST/FLOW_NOWCAST/POP bleiben UNTER der Länder-Maske
      // (wie temp/wind/clouds, s. addLayers) — Niederschlag soll auf DACH
      // begrenzt bleiben statt kontinental durchzuscheinen (User-Report).
      // Vertrauens-Schleier ÜBER den Datenschichten — sonst verdeckt das Radar
      // die Schraffur. Die Stationen bleiben darüber (nächster moveLayer).
      if (map.getLayer(CONFIDENCE_LAYER_ID)) map.moveLayer(CONFIDENCE_LAYER_ID);
      // Schneefallgrenze als Linie ganz oben (dünn → verdeckt nichts), über den
      // Rastern und dem Schleier.
      if (map.getLayer(SNOWLINE_CASING_ID)) map.moveLayer(SNOWLINE_CASING_ID);
      if (map.getLayer(SNOWLINE_LAYER_ID)) map.moveLayer(SNOWLINE_LAYER_ID, wk && map.getLayer(COUNTRY_MASK_LAYER_ID) ? COUNTRY_MASK_LAYER_ID : undefined);
      // Amtliche Warnungen über die Raster, aber UNTER Zellbahnen/Hagel: die
      // Warnfläche ist großflächig und würde die kleinen Objekte sonst
      // überdecken. Kein Rangurteil — nur Lesbarkeit.
      for (const id of WARN_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
      // Zellbahnen über die Raster heben (sonst verdeckt das Radar den Trichter),
      // in Zeichenreihenfolge — die Stationen bleiben darüber (nächster moveLayer).
      for (const id of CELLS_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
      // Hagel darüber: ein Hagelsignal darf von keiner Datenschicht verdeckt
      // werden. Reihenfolge CH-Raster → DE-Fläche → Umriss → Punkt.
      for (const id of HAIL_LAYER_IDS) if (map.getLayer(id)) map.moveLayer(id);
      // Stations live ON TOP of everything (including the country mask and
      // any precipitation overlay). Re-hoisting last keeps the markers
      // reachable regardless of init order.
      if (map.getLayer(STATIONS_LAYER_ID)) map.moveLayer(STATIONS_LAYER_ID);
    };
    // Use styledata retry rather than `map.once('load')` — the load event
    // can fail to fire when too many sibling fetches saturate the browser's
    // request queue, leaving layer visibility frozen.
    const safeApply = () => { try { apply(); } catch { map.once('styledata', safeApply); } };
    safeApply();
  }, [active, forecastHour, nowcastTick, location.country, modelSource, forecast, wk, wkExample]);

  // (Der frühere lokale `fmtTime` ist entfallen: seine drei Aufrufer sind auf
  //  `statusStamp`/`dataAgeText` umgestellt, das die Uhrzeit selbst formatiert.)

  // V-20: Zustand des Schnellzugriffs (Index des Daten-Repos, ersatzweise
  // `latest-grib.json`; das Wind-Manifest ist seit BW-13 entfallen).
  // Die Loader melden ihn beim Auflösen; hier wird er nur gelesen. Fällt der
  // Index aus, haben die ICON-D2-Layer keine Daten — das soll man sehen.
  const [manifestHealth, setManifestHealth] = useState<ManifestHealth>(() => getManifestHealth());
  useEffect(() => subscribeManifestHealth(setManifestHealth), []);
  const manifestNote = useMemo(() => {
    if (manifestHealth.state === 'absent') {
      return {
        text: 'Verzeichnis der Kartendaten nicht lesbar — betroffene Layer sind gerade nicht verfügbar.',
        title: `Kein nutzbarer Schnellzugriff (${manifestHealth.sources.join(', ') || '—'}). Die Karte fragt von selbst noch einmal.`,
      };
    }
    if (manifestHealth.state === 'stale') {
      const age = manifestHealth.updatedAtMs != null ? ageText(clockMs - manifestHealth.updatedAtMs) : 'seit unbekannter Zeit';
      return {
        text: `Schnellzugriff zuletzt ${age} aufgefrischt.`,
        // BW-12 (§31.16): „Schnellzugriff" ist seit dem Gate GBW12 der Index des
        // Daten-Repos; der Rückfallweg `?repackrun=0` nennt hier weiter ein
        // Warm-Manifest. `sources` sagt in beiden Fällen, welches Dokument es ist.
        title: `Der Schnellzugriff (${manifestHealth.sources.join(', ') || '—'}) wird nicht mehr regelmäßig aufgefrischt. Die Karte zeigt den zuletzt verfügbaren Lauf.`,
      };
    }
    return null;   // 'fresh' und 'unknown' erzeugen bewusst keine Zeile
  }, [manifestHealth, clockMs]);

  // V-19: EINE Beschriftung des Datenalters für alle drei Statusflächen
  // (.data-badge, Layer-Zeile im Dock, Statuspille) — damit sie nicht wieder
  // auseinanderlaufen. `clockMs` tickt ohnehin minütlich (s. Uhr im Deck), das
  // Alter aktualisiert sich also von selbst.
  const statusStamp = (ok: { fetchedAt: number; ref?: DataRef }) => ({
    text: dataAgeText(ok.ref, ok.fetchedAt, clockMs),
    stale: isStale(ok.ref, clockMs),
  });

  // label for the slider's current forecast hour (supports sub-hour positions)
  const forecastLabel = useMemo(() => {
    const fmt = (d: Date) =>
      d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', weekday: 'short' });
    // P0-3: Uhr-Label = Gültigkeitszeit des angezeigten nativen Frames (Single
    // Source of Truth). Verspäteter Lauf → „Stand HH:MM" statt irreführendem „jetzt".
    if (dataValidAtMs != null) {
      const d = new Date(dataValidAtMs);
      const lagH = (Date.now() - dataValidAtMs) / 3600_000; // >0 = Daten in der Vergangenheit
      if (forecastHour === 0) return lagH > 0.75 ? `Stand · ${fmt(d)}` : `jetzt · ${fmt(d)}`;
      const hh = forecastHour % 1 === 0 ? `${forecastHour}` : forecastHour.toFixed(1);
      return `+${hh} h · ${fmt(d)}`;
    }
    if (!forecast) return null;
    const maxIdx = forecast.hours.length - 1;
    if (forecastHour <= maxIdx) {
      const clamped = Math.max(0, forecastHour);
      const hLow = Math.floor(clamped);
      const hHigh = Math.min(maxIdx, hLow + 1);
      const frac = clamped - hLow;
      const tsLow = forecast.hours[hLow]?.timestamp;
      const tsHigh = forecast.hours[hHigh]?.timestamp;
      if (!tsLow) return null;
      const interpolated = tsHigh && frac > 0
        ? new Date(tsLow.getTime() * (1 - frac) + tsHigh.getTime() * frac)
        : tsLow;
      if (clamped === 0) return `jetzt · ${fmt(interpolated)}`;
      const hh = clamped % 1 === 0 ? `${clamped}` : clamped.toFixed(1);
      return `+${hh} h · ${fmt(interpolated)}`;
    }
    // Jenseits des 24-h-Fusionshorizonts (nur ICON-D2-Niederschlag): Zeit aus
    // "jetzt + Stunde" ableiten, da keine Fusions-Frames mehr vorliegen.
    const t = new Date(Date.now() + forecastHour * 3600_000);
    const hh = forecastHour % 1 === 0 ? `${forecastHour}` : forecastHour.toFixed(1);
    return `+${hh} h · ${fmt(t)}`;
  }, [forecast, forecastHour, dataValidAtMs]);

  // Slider-Obergrenze: standardmäßig der 24-h-Fusionshorizont; bei aktivem
  // Niederschlag-Layer bis zum ICON-D2-Horizont (+45/48 h), sobald geladen.
  const sliderMax = useMemo(() => {
    let horizon = forecast ? Math.max(0, forecast.hours.length - 1) : 0;
    // Wolken spannen den vollen ICON-D2-CLCT-Horizont (0–12 h). Niederschlag trägt
    // NUR seinen Radar-/Nowcast-Horizont bei (DE 2 / AT 3 / CH 0,5 h) — die Modell-
    // hälfte ist draußen (Jan 2026-07-24), also verlängert Niederschlag den Slider
    // höchstens bis ~3 h (INCA). Im Testmodus „Nur-Jetzt" bleibt der Slider damit
    // bei aktivem Niederschlag kurz (jetzt–2/3 h) statt bis 12/24 h.
    if (active.has('clouds')) horizon = Math.max(horizon, cloudsHorizonHours());
    if (active.has('nowcast')) horizon = Math.max(horizon, precipRadarHorizonHours(precipAvailability()));
    // Jan 06.11.: der Slider der Wetterkarte geht in allen Ansichten nur bis +2 h (Profil und Einbettung unberührt).
    return profile || embedded ? horizon : Math.min(horizon, MAP_SLIDER_MAX_H);
    // liest die Refs → nowcastTick triggert Neuberechnung.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forecast, active, nowcastTick]);

  // Wenn der Horizont schrumpft (Niederschlag deaktiviert), Slider zurückholen.
  // Erst wenn der Forecast da ist: vorher ist `sliderMax` 0 und würde eine aus
  // der URL (`t`) wiederhergestellte Stunde noch vor dem ersten Frame auf 0 klemmen (V-R-07).
  // V-SH-13: Bleibt nach dem Fenster-Fix eine echte Kürzung (der geteilte
  // Zeitpunkt liegt jenseits dessen, was die Daten hier tragen), dann wird sie
  // GEMELDET statt still vollzogen — `onHourChange` bekommt `'clamped'`.
  const clampedRef = useRef(false);
  useEffect(() => {
    // Phase RR: im Profil führt das Deck die Zeit (`timeMs`) — kein Klemmen auf den eigenen Slider-Horizont.
    if (profile) return;
    if (forecast && forecastHour > sliderMax) { clampedRef.current = true; setForecastHour(sliderMax); }
  }, [forecast, sliderMax, forecastHour]);

  // Phase RR: die Zeit des Profils kommt von außen — absolute Gültigkeitszeit → Stunden ab jetzt für die Layer-Effekte.
  useEffect(() => {
    if (!profile || timeMs == null) return;
    const h = profileHourOf(timeMs, Date.now());
    setForecastHour((prev) => (Math.abs(prev - h) < 1e-9 ? prev : h));
  }, [profile, timeMs]);
  // Phase RR: Schnee-Modus des Decks übernehmen (der Modus-Effekt lädt das andere Feld nach).
  useEffect(() => {
    if (profile && profileSnowMode) setSnowMode(profileSnowMode);
  }, [profile, profileSnowMode]);
  // Phase RB: Label am Ortsmarker (nur Profil). Ein Kind-Element des Marker-Elements — es wandert mit dem Marker,
  // auch beim Ziehen; ohne Label wird es entfernt.
  useEffect(() => {
    if (!profile) return;
    const el = markerRef.current?.getElement();
    if (!el) return;
    let lab = el.querySelector<HTMLSpanElement>(':scope > .rb-marker-label');
    if (!profileMarkerLabel) { lab?.remove(); return; }
    if (!lab) { lab = document.createElement('span'); lab.className = 'rb-marker-label'; el.appendChild(lab); }
    lab.textContent = profileMarkerLabel;
  }, [profile, profileMarkerLabel]);

  // Testmodus „Nur-Jetzt": Forecast-Frames (bis +NOWONLY_AHEAD_H) NACH BEDARF —
  // erst wenn der Nutzer den Slider das erste Mal von „jetzt" wegbewegt, das
  // Fenster der AKTUELL AKTIVEN Grid-Layer erweitern und neu laden. Die
  // Jetzt-Bracket-Schritte kommen dabei aus dem Decompress-Cache (kein Netz),
  // nur die +1/+2 h-Schritte sind wirklich neue Fetches. Einmalig (Guard):
  // danach aktivierte Layer lesen forecastAheadHRef in ihrem eigenen
  // Aktivierungs-Effekt und laden das Fenster von sich aus.
  useEffect(() => {
    if (!(START_NOW_ONLY && !embedded)) return;
    if (forecastHour <= 0 || forecastAheadHRef.current >= NOWONLY_AHEAD_H) return;
    forecastAheadHRef.current = NOWONLY_AHEAD_H;
    if (active.has('wind')) void installWindRef.current?.();
    if (active.has('temp')) void installTempRef.current?.();
    if (active.has('gust')) void installGustRef.current?.();
    // H13 (BW-8): die vier Score-/Schnee-Layer erweitern ihr Fenster genauso.
    if (active.has('thunder')) void installThunderRef.current?.();
    if (active.has('lightningfc')) void installLightningFcRef.current?.();
    if (active.has('snow')) void installSnowRef.current?.();
    if (active.has('rotation')) void installRotationRef.current?.();
    if (active.has('clouds')) void installCloudsRef.current?.();
    if (active.has('nowcast') && (!hdRef.current.on || active.has('confidence'))) void installIconD2Ref.current?.();
  }, [forecastHour, active]);

  // Slider-Grenzen: eingebettet auf das Eventfenster des gewählten Tages begrenzt
  // (Tagesablauf), sonst 0 … Horizont. Auf den verfügbaren Horizont geklemmt.
  const dayLo = embedded && embedHourRange ? Math.max(0, Math.min(sliderMax, embedHourRange[0])) : 0;
  const dayHi = embedded && embedHourRange ? Math.max(dayLo + 0.2, Math.min(sliderMax, embedHourRange[1])) : sliderMax;

  // Phase DB (E-DB-2): mobil steht „Dashboard" als Eintrag in der unteren Leiste (`.mdk-bar`), nicht mehr oben.
  // Jan 27.10.: ohne gewählten Ort (`overview`) zeigt die mobile Karte den Eintrag nicht.
  const mobileViewToggle = !!onOpenDashboard && !overview;
  useEffect(() => {
    if (!overview || embedded) return;
    document.body.classList.add('mdk-noplace');
    return () => document.body.classList.remove('mdk-noplace');
  }, [overview, embedded]);

  // Phase DB (E-DB-5): hinter dem Dashboard kein GPU-Dauerloop — Wind-Repaint anhalten, Wiedergabe stoppen.
  // MapLibre selbst rendert nur auf Anstoß; Datenabrufe laufen weiter, damit die Karte beim Zurückwechseln aktuell ist.
  useEffect(() => {
    layerRefs.current.wind?.setSuspended(suspended);
    if (suspended) setPlaying(false);
  }, [suspended]);

  // Play: Slider Schritt für Schritt durchs Fenster animieren, am Ende zurück an
  // den Anfang. Eingebettet = Eventfenster; Vollansicht = 0…Horizont (Zeit-Deck ▶).
  useEffect(() => {
    if (!playing || wk) return;   // the new surface runs its own 5-minute steps
    const id = window.setInterval(() => {
      setForecastHour(h => {
        const next = Math.round((h + 1) * 10) / 10;
        return next > dayHi ? dayLo : next;
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [playing, dayLo, dayHi, wk]);

  // Eingebettet: aktiver Layer kommt von außen (Tab-Umschalter in der
  // Ergebnisseite) → internen active-State darauf spiegeln.
  useEffect(() => {
    if (!embedded || !embeddedLayer) return;
    setActive(new Set<LayerKey>([embeddedLayer]));
  }, [embedded, embeddedLayer]);

  // Eingebettet: die Container-Größe steht beim Lazy-Mount evtl. noch nicht / ändert
  // sich durch das Karten-Layout → MapLibre zuverlässig nachmessen lassen, sonst
  // bleibt die Karte leer oder falsch dimensioniert.
  useEffect(() => {
    // Phase RR: das Profil sitzt ebenfalls in einem fremden Rahmen (Regenradar-Bühne) — gleich nachmessen.
    if (!embedded && !profile) return;
    const el = containerRef.current;
    if (!el) return;
    const doResize = () => mapRef.current?.resize();
    const raf = requestAnimationFrame(doResize);
    const t = setTimeout(doResize, 300);
    const ro = new ResizeObserver(doResize);
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); ro.disconnect(); };
  }, [embedded, profile]);

  // Router (RT1): Permalink ist jetzt Pfad + Query (`src/router/urlState.ts`) und
  // wird vom Route-Wrapper geschrieben — MapView MELDET nur. Der frühere
  // `#m=`-Schreiber ist damit ersetzt; `decodeMapState` bleibt für Alt-Links.
  //
  // (1) Layer-Set von außen spiegeln (URL / Zurück), nur bei echter Differenz.
  const routeLayersKey = routeLayers ? [...routeLayers].sort().join(',') : null;
  useEffect(() => {
    if (routeLayersKey == null || !routeLayers) return;
    if ([...active].sort().join(',') === routeLayersKey && (!wk || mainLayer(routeLayers) === mainLayer([...active]))) return;
    mirrorRef.current = true;
    setActive(new Set<LayerKey>(routeLayers));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeLayersKey, wk && routeLayers ? mainLayer(routeLayers) : null]);
  // (2) Nutzer-Layerwechsel melden (nicht beim Mount, nicht nach einem Spiegel-Lauf).
  const prevActiveRef = useRef(active);
  useEffect(() => {
    if (prevActiveRef.current === active) return;
    prevActiveRef.current = active;
    if (mirrorRef.current) { mirrorRef.current = false; return; }
    if (embedded) return;
    routeCbRef.current.onLayersChange?.([...active], lastAddedRef.current);
  }, [active, embedded]);
  // (3) Stunde: melden + von außen (Zurück) übernehmen.
  const prevHourRef = useRef(forecastHour);
  useEffect(() => {
    if (prevHourRef.current === forecastHour) return;
    prevHourRef.current = forecastHour;
    const clamped = clampedRef.current;
    clampedRef.current = false;
    if (!embedded) routeCbRef.current.onHourChange?.(forecastHour, clamped ? 'clamped' : undefined);
  }, [forecastHour, embedded]);
  useEffect(() => {
    if (routeHour == null) return;
    if (Math.abs(routeHour - forecastHourRef.current) > 0.05) setForecastHour(routeHour);
  }, [routeHour]);
  // (4) Modellquelle: melden + von außen (Zurück) übernehmen.
  const prevModelRef = useRef(modelSource);
  useEffect(() => {
    if (prevModelRef.current === modelSource) return;
    prevModelRef.current = modelSource;
    if (!embedded) routeCbRef.current.onModelSourceChange?.(modelSource);
  }, [modelSource, embedded]);
  const routeModelKey = routeModelSource ? JSON.stringify(routeModelSource) : null;
  useEffect(() => {
    if (!routeModelSource) return;
    setModelSource((s) => applyModelSourceInit(s, routeModelSource));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeModelKey]);


  // Mobile (<768px / kurzes Landscape): EIN persistentes Bottom-Sheet mit
  // Segment-Umschalter „Layer · Modell · Vorhersage" und drei Snap-Zuständen
  // collapsed/half/full (Variante C, audit/mockups/wetterkarte-c-spec.md).
  // Führt die zwei getrennten FABs des §8-Follow-ups bewusst wieder zusammen —
  // von Jan freigegeben (plan.md Phase 1-C). Desktop/Tablet bleiben unberührt
  // (Sheet dort per CSS ausgeblendet).
  type SheetSnap = 'collapsed' | 'half' | 'full';
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('half');
  // Render-Ort des Punkt-Forecasts: Desktop-Panel (rechtes Deck-Panel) vs.
  // mobiles Bottom-Sheet. Per JS-Media-Query entschieden, weil die Komponente
  // beim Mount fetcht (Punktforecast + Alerts + Pollen) und deshalb nie doppelt
  // existieren darf.
  const isMobileMap = useMediaQuery(MOBILE_MAP_MEDIA_QUERY);

  // Bühnen-Geometrie ändert sich mit Breakpoint/Tab/Overlay — MapLibre nachmessen,
  // sonst rendert die Karte auf veralteter Containergröße.
  useEffect(() => {
    const raf = requestAnimationFrame(() => mapRef.current?.resize());
    return () => cancelAnimationFrame(raf);
  }, [isMobileMap, mobileTab, modelsOpen]);

  const sheetDragRef = useRef<{ startY: number; startSnap: SheetSnap; moved: boolean } | null>(null);

  const onSheetGrabPointerDown = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const startSnap = sheetSnap;
    sheetDragRef.current = { startY, startSnap, moved: false };
    const snapUp: Record<SheetSnap, SheetSnap> = { collapsed: 'half', half: 'full', full: 'full' };
    const snapDown: Record<SheetSnap, SheetSnap> = { full: 'half', half: 'collapsed', collapsed: 'collapsed' };
    const onMove = (ev: PointerEvent) => {
      const drag = sheetDragRef.current;
      if (!drag) return;
      const delta = drag.startY - ev.clientY;                    // hoch = positiv
      if (Math.abs(delta) > 8) drag.moved = true;
      if (delta > 220) setSheetSnap('full');                     // langer Zug: zwei Stufen
      else if (delta > 40) setSheetSnap(snapUp[drag.startSnap]);
      else if (delta < -220) setSheetSnap('collapsed');
      else if (delta < -40) setSheetSnap(snapDown[drag.startSnap]);
      else setSheetSnap(drag.startSnap);
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      const drag = sheetDragRef.current;
      sheetDragRef.current = null;
      // Tap (kein Zug) auf den Kopfbereich öffnet aus collapsed nach half.
      if (drag && !drag.moved && drag.startSnap === 'collapsed') setSheetSnap('half');
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  };

  // ---- New surface of the weather map (`map/wk/WkShell.tsx`, audit/wetterkarte-neu.md) ----------------------------
  const wkMain = wk ? mainLayer([...active]) : null;
  const wkId = wkMain ? wkIdOf(wkMain, { windLevel, sat: satProduct, snow: snowMode, hail: hailProduct }) : null;
  /** What the shell draws from: the pictures of the map, read at call time. */
  const wkPopRef = useRef<ChanceHour[] | null>(null);
  const wkSources = useCallback((): FieldSources => {
    const snow = (mode: SnowMode) => ((iconD2SnowRef.current?.mode === mode ? iconD2SnowRef.current : wkSnowRef.current[mode]) ?? null) as unknown as GridProduct | null;
    return {
      temp: iconD2TempRef.current, gust: iconD2GustRef.current as unknown as GridProduct | null, thunder: iconD2ThunderRef.current as unknown as GridProduct | null,
      lpi: iconD2LightningFcRef.current as unknown as GridProduct | null, rot: iconD2RotationRef.current as unknown as GridProduct | null,
      snowd: snow('depth'), snowf: snow('fresh'), wind: iconD2WindRef.current,
      w850: levelWindRef.current[850] ?? null, w700: levelWindRef.current[700] ?? null, w500: levelWindRef.current[500] ?? null, clouds: iconD2CloudsRef.current,
      radar: { rv: nowcastRef.current ?? earlyRvRef.current, inca: incaGridRef.current, rzc: meteoRadarRef.current, rzcNc: rzcNcRef.current, inca5: inca5Ref.current },
      pop: wkPopRef.current, snowline: snowFieldRef.current,
    };
  }, []);
  const wkAskedRef = useRef(new Map<string, number>());
  const wkWantedRef = useRef(new Set<WkId>());
  const wkAbortRef = useRef<AbortController | null>(null);
  const wkTimersRef = useRef(new Set<number>());
  /** Fetches the products of the named maps that are missing or end before the slider does (now … +2 h). */
  const wkLoad = useCallback((ids: readonly WkId[], force = false) => {
    forecastAheadHRef.current = Math.max(forecastAheadHRef.current, NOWONLY_AHEAD_H);
    const signal = (wkAbortRef.current ??= new AbortController()).signal;
    const reaches = (d: { frames: { validAt: Date }[] } | null | undefined) => !!d?.frames.length && d.frames[d.frames.length - 1].validAt.getTime() > Date.now() + (NOWONLY_AHEAD_H - 0.2) * 3600_000;
    const ensure = (key: string, data: { frames: { validAt: Date }[] } | null | undefined, start: () => unknown, busy = false) => {
      if (!force && reaches(data)) return;
      if (busy) {   // the start picture is still on its way with a shorter window: ask again when it is there
        const t = window.setTimeout(() => { wkTimersRef.current.delete(t); wkLoad(ids); }, 1500);
        wkTimersRef.current.add(t);
        return;
      }
      const now = Date.now();
      if (!force && now - (wkAskedRef.current.get(key) ?? 0) < WK_RETRY_MS) return;
      wkAskedRef.current.set(key, now);
      void start();
    };
    const live: LayerKey[] = [];
    const s = wkSources();
    for (const id of ids) {
      wkWantedRef.current.add(id);
      switch (id) {
        case 'rain': if (!nowcastRef.current) ensure(id, null, () => installNowcastRef.current?.()); break;
        case 'temp': ensure(id, s.temp, () => installTempRef.current?.(), tempLoadingRef.current); break;
        case 'w10': ensure(id, s.wind, () => installWindRef.current?.(), windLoadingRef.current); break;
        case 'gust': ensure(id, iconD2GustRef.current, () => installGustRef.current?.()); break;
        case 'thunder': ensure(id, iconD2ThunderRef.current, () => installThunderRef.current?.()); break;
        case 'lpi': ensure(id, iconD2LightningFcRef.current, () => installLightningFcRef.current?.()); break;
        case 'rot': ensure(id, iconD2RotationRef.current, () => installRotationRef.current?.()); break;
        case 'wolk': ensure('clouds', s.clouds, () => installCloudsRef.current?.()); break;
        case 'pop': ensure(id, wkPopRef.current && { frames: wkPopRef.current }, async () => {
          try {
            const { loadChanceHours } = await import('./precipChance/chanceMapEngine');
            const c = await loadChanceHours(Date.now(), NOWONLY_AHEAD_H + 2);
            wkPopRef.current = c.hours;
            updateStatus('poprob', { ok: { model: c.name ?? 'buscosun Fusion', fetchedAt: Date.now(), ref: runRef(new Date(c.runAtMs)) } });
            setNowcastTick((t) => t + 1);
          } catch { if (!wkPopRef.current) updateStatus('poprob', { err: 'Die Karte ist gerade nicht abrufbar' }); }
        }); break;
        case 'grenze': ensure('temp', s.temp, () => installTempRef.current?.(), tempLoadingRef.current); live.push('snowline'); break;
        case 'w850': case 'w700': case 'w500': {
          const lvl = Number(id.slice(1)) as WindPressureLevel;
          ensure(id, levelWindRef.current[lvl], async () => {
            try {
              levelWindRef.current[lvl] = await fetchIconD2PressureWind(lvl, signal);
              setNowcastTick((t) => t + 1);
            } catch { /* the map itself says so when it is opened */ }
          });
          break;
        }
        case 'snowd': case 'snowf': {
          const mode: SnowMode = id === 'snowd' ? 'depth' : 'fresh';
          ensure(id, wkSnowRef.current[mode], async () => {
            try {
              const sd = await fetchIconD2Snow(mode, signal, undefined, { nowOnly: true, aheadHours: NOWONLY_AHEAD_H });
              wkSnowRef.current[mode] = sd;
              if (snowModeRef.current === mode) iconD2SnowRef.current = sd;
              setNowcastTick((t) => t + 1);
            } catch { /* the map itself says so when it is opened */ }
          });
          break;
        }
        case 'stat': if (!stationsLoadedRef.current) { stationsLoadedRef.current = true; void installStationsRef.current?.(); } break;
        case 'warn': live.push('warnings'); break;
        case 'cells': live.push('cells'); break;
        case 'hail': case 'poh': live.push('hail'); break;
        default: break;
      }
    }
    if (live.length) setWkWant((o) => (live.every((k) => o.has(k)) ? o : new Set([...o, ...live])));
    if (live.includes('cells')) {   // 0,6 MB per slot: the overview needs one, not a poll every five minutes
      const t = window.setTimeout(() => { wkTimersRef.current.delete(t); setWkWant((o) => new Set([...o].filter((k) => k !== 'cells' && k !== 'hail'))); }, 4 * 60_000);
      wkTimersRef.current.add(t);
    }
  }, [wkSources, setNowcastTick]);
  useEffect(() => {
    if (!wk) return;
    const timers = wkTimersRef.current;
    // `refreshIconD2Layers` renews the map's own products; these kinds only the shell holds
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') wkLoad([...wkWantedRef.current].filter((id) => ['w850', 'w700', 'w500', 'snowd', 'snowf', 'pop'].includes(id)), true);
    }, 30 * 60_000);
    return () => { window.clearInterval(t); timers.forEach((x) => window.clearTimeout(x)); timers.clear(); wkAbortRef.current?.abort(); wkAbortRef.current = null; };
  }, [wk, wkLoad]);

  // Colours: the ramps of the new scales on every layer, the threshold ("nur starke Werte") on the open map only.
  useEffect(() => {
    if (!wk) return;
    const L = layerRefs.current, cut = (id: WkId) => (wkId === id ? wkCut : null);
    const paint = (l: ScalarLayer | undefined, id: WkId) => { const r = gridRamp(id, cut(id)); if (l && r) l.setColorRamp(r); };
    paint(L.temp, 'temp'); paint(L.gust, 'gust'); paint(L.thunder, 'thunder'); paint(L.lightningfc, 'lpi'); paint(L.rotation, 'rot');
    const snow = snowMode === 'depth' ? 'snowd' : 'snowf'; paint(L.snow, snow);
    L.wind?.setSpeedRamp(windRamp(wkMain === 'wind' && wkId ? wkId : 'w10', wkMain === 'wind' ? wkCut : null));
  }, [wk, wkId, wkMain, wkCut, snowMode]);
  useEffect(() => {
    if (!wk) return;
    const c = wkId === 'rain' ? wkCut : null, r = { linear: rainRampLinear(c), log: rainRampLog(c) }, L = layerRefs.current;
    wkRainRampRef.current = r;
    L.rain?.setColorRamp(r.linear);
    for (const l of [L.hdDe, L.hdAt, L.hdCh]) {
      const enc = l ? hdEncodingRef.current[l.id] ?? 'linear' : '';
      if (l && !enc.endsWith('-mch')) l.setColorRamp(enc === 'log' ? r.log : r.linear);
    }
    for (const { layer } of hd250LayersRef.current.values()) layer.setColorRamp(r.log);
  }, [wk, wkId === 'rain' ? wkCut : null]);   // eslint-disable-line react-hooks/exhaustive-deps

  // The additions survive a change of the map; a link or "Zurück" sets them.
  useEffect(() => {
    if (!wk || !wkMain) return;
    setWkAdds((o) => {
      const n = new Set(o);
      for (const k of WK_ADDS) if (k !== wkMain) { if (active.has(k)) n.add(k); else if (wkAddFits(k, wkId)) n.delete(k); }
      return n.size === o.size && [...n].every((k) => o.has(k)) ? o : n;
    });
  }, [wk, active, wkMain, wkId]);
  const wkSet = (main: LayerKey, id: WkId, adds: ReadonlySet<WkAdd>) => {
    const next = [main, ...WK_ADDS.filter((k) => k !== main && adds.has(k) && wkAddFits(k, id))];
    lastAddedRef.current = main;
    if (next.length === active.size && next.every((k) => active.has(k)) && main === wkMain) return;
    setActive(new Set<LayerKey>(next));
  };
  const wkSelect = (id: WkId) => {
    const m = WK_MAPS[id];
    if (m.layer === 'wind') setWindLevel((m.windLevel ?? 'surface') as 'surface' | WindPressureLevel); else if (windLevel !== 'surface') setWindLevel('surface');
    if (m.sat) setSatProduct(m.sat);
    if (m.snow) setSnowMode(m.snow);
    if (m.hail) setHailProduct(m.hail);
    if (m.nowOnly) setForecastHour(0);
    wkSet(m.layer, id, wkAdds);
  };
  const wkToggle = (key: WkAdd, on: boolean) => {
    if (!wkMain || !wkId) return;
    const n = new Set(wkAdds);
    if (on) n.add(key); else n.delete(key);
    setWkAdds(n);
    wkSet(wkMain, wkId, n);
  };
  const wkMinutes = useCallback((m: number) => scheduleForecastHour(m / 60), [scheduleForecastHour]);
  const wkRev = useMemo(() => ({}), [statuses, nowcastTick, wkStations]);   // eslint-disable-line react-hooks/exhaustive-deps
  const wkStationList = useMemo((): WkStation[] | null => wkStations && wkStations.features.map((f) => {
    const q = f.properties;
    return {
      name: calmName(q.name), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], temperature: q.temperature, windKmh: q.windSpeed == null ? null : q.windSpeed * 3.6,
      rain: q.precipitation, atMs: q.obsAt ? Date.parse(q.temperatureAt ?? q.obsAt) : null, source: q.source === 'dwd_obs' ? 'DWD' : q.source === 'tawes' ? 'GeoSphere Austria' : 'MeteoSchweiz',
    };
  }), [wkStations]);
  const wkWarnInputs = useMemo(() => [
    ...(warnRun ? [{ alerts: warnRun.alerts, source: WARN_SOURCE_DE }] : []), ...(chWarnRun ? [{ alerts: chWarnRun.alerts, source: WARN_SOURCE_CH }] : []),
    ...(atWarnRun ? [{ alerts: atWarnRun.alerts, source: WARN_SOURCE_AT }] : []),
  ], [warnRun, chWarnRun, atWarnRun]);
  const wkWarn = useMemo(() => {
    const parts = [['DE', 'Deutschland', warnRun, warnFailed], ['AT', 'Österreich', atWarnRun, atWarnFailed], ['CH', 'die Schweiz', chWarnRun, chWarnFailed]] as const;
    const best = warnInfo?.perSource.filter((x) => x.tiers.length).sort((a, b) => WK_SEVERITY.indexOf(a.tiers[0].severity) - WK_SEVERITY.indexOf(b.tiers[0].severity))[0];
    return {
      lost: parts.filter((x) => x[3]).map((x) => x[0] as string), pending: parts.filter((x) => !x[2] && !x[3]).map((x) => x[0] as string),
      say: { loaded: parts.every((x) => x[2] || x[3]) && (!!warnInfo || parts.every((x) => x[3])), failed: parts.filter((x) => x[3]).map((x) => x[1] as string), total: warnInfo?.total ?? 0, top: best ? `${best.tiers[0].label} (${best.source.country})` : null },
      tiers: (warnInfo?.perSource ?? []).filter((x) => x.tiers.length).map((x) => ({ country: x.source.country, tiers: x.tiers })),
    };
  }, [warnRun, chWarnRun, atWarnRun, warnFailed, chWarnFailed, atWarnFailed, warnInfo]);
  const wkCells = useMemo(() => {
    const c = cellsRun?.cells[0];
    return cellsRun ? { count: cellsRun.cells.length, top: c ? { lon: c.lon, lat: c.lat, kmh: c.speedKmh == null ? null : Math.round(c.speedKmh) } : null } : null;
  }, [cellsRun]);
  const wkHail = useMemo(() => {
    const month = new Date().getMonth() + 1, meshs = hailProduct === 'meshs';
    return { product: hailProduct, chMaxCm: hailInfo.chMax == null ? null : meshs ? hailInfo.chMax / 10 : 0, chPercent: !meshs && hailInfo.chMax != null ? Math.round(hailInfo.chMax * 100) : null, deCells: hailInfo.deCells, season: month >= 4 && month <= 9 };
  }, [hailInfo, hailProduct]);
  const wkDots = useMemo(() => ({
    cells: cellsRun?.cells.map((c) => ({ lon: c.lon, lat: c.lat, color: WK_CELL_COLORS[Math.min(3, Math.round(c.severityDecimal ?? c.severity ?? 0))][0] })) ?? [],
    hail: hailInfo.deCells == null ? undefined : wkHailDots, poh: hailInfo.deCells == null ? undefined : wkHailDots,
  }), [cellsRun, wkHailDots, hailInfo.deCells]);
  const wkHailLegend = useMemo((): WkLegend[] => [
    { title: hailProduct === 'meshs' ? 'Korngröße Schweiz' : 'Hagel Schweiz', items: stopsFor(hailProduct).map((x) => ({ color: `rgb(${x.rgba[0]},${x.rgba[1]},${x.rgba[2]})`, label: hailProduct === 'meshs' ? `ab ${x.v / 10} cm` : `ab ${Math.round(x.v * 100)} %` })).reverse() },
    { title: 'Deutschland', items: [{ color: '#8c2d78', label: 'großer Hagel' }, { color: '#3f8fb5', label: 'Hagelzelle' }] },
  ], [hailProduct]);
  const wkPictures = useMemo(() => {
    const url = (template: string, [x0, y0, x1, y1]: readonly number[]) => {
      const m = (v: number) => Math.round(v * 40_075_016.68);
      return template.replace('{bbox-epsg-3857}', [m(x0 - 0.5), m(0.5 - y1), m(x1 - 0.5), m(0.5 - y0)].join(','));
    };
    // Mercator 0…1 of the small pictures (`wkDraw.ts` PICTURE_BOX, WORLD_BOX)
    const X = (lon: number) => (lon + 180) / 360, Y = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
    const dach = [X(5.7), Y(55.15), X(17.3), Y(45.7)], world = [X(-60), Y(68), X(75), Y(-20)];
    return { sat: url(satelliteSourceMeta('eu_rgb').template, dach), welt: url(satelliteSourceMeta('world_ir').template, world), light: url(lightningTileTemplate(), dach) };
  }, []);
  const wkCityTemp = useCallback((name: string, ms: number) => (cityTemps && cityTemps !== 'pending' ? cityTempAt(cityTemps, name, ms) : null), [cityTemps]);
  const wkPlace = useMemo((): WkPlaceRef | null => (overview ? null : { name: location.name, lat: location.lat, lon: location.lon, country: location.country }), [overview, location.name, location.lat, location.lon, location.country]);
  const wkPlaying = useCallback((on: boolean) => setPlaying(on), []);
  // ==========================================================================
  // Render. Eingebetteter Modus (Event-Ergebnisseite u. ä.) behält die schlanke
  // Alt-Chrome aus MapView.css (Karte + Tagesablauf-Slider + Quellen-Badge);
  // die Vollansicht rendert das Command-Deck (references/*-karte.png).
  // ==========================================================================

  // Phase RR: Niederschlags-Profil — nur die Karte; Rail, Dock, Zeitachse und Readout bringt das Regenradar-Deck mit
  // (RADAR_PROFILE.chrome). `map-view-embedded` füllt den Rahmen statt Vollbild.
  if (profile) {
    return (
      <div className="map-view map-view-embedded map-view-profile" data-map-profile={profile}>
        <div ref={containerRef} className="map-container" />
      </div>
    );
  }

  if (embedded) {
    return (
      <div className="map-view map-view-embedded">
        <div className="map-topbar">
          <div className="location-label" title={location.name}>
            <svg width="14" height="16" viewBox="0 0 14 16" fill="none" aria-hidden="true">
              <path
                d="M 7 1.5 C 4 1.5, 2 3.5, 2 6 C 2 9.5, 7 14.5, 7 14.5 C 7 14.5, 12 9.5, 12 6 C 12 3.5, 10 1.5, 7 1.5 Z"
                stroke="var(--terracotta-500)" strokeWidth="1.4" strokeLinejoin="round"
              />
              <circle cx="7" cy="6" r="1.7" fill="var(--terracotta-500)" />
            </svg>
            <span className="location-label-text">{location.name}</span>
          </div>
        </div>

        <div className="data-badge">
          <span title={COUNTRY_PROFILES[location.country].stackLabel}>
            {({ DE: '🇩🇪', AT: '🇦🇹', CH: '🇨🇭' } as const)[location.country]}{' '}
            {COUNTRY_PROFILES[location.country].name} · {COUNTRY_PROFILES[location.country].stackLabel}
          </span>
          {LAYER_OPTIONS.filter(o => active.has(o.key)).map(o => {
            const s = statuses[o.key];
            const st = s.ok ? statusStamp(s.ok) : null;
            return (
              <span
                key={o.key}
                className={s.err ? 'err' : st?.stale ? 'stale' : ''}
                title={s.err ?? (st?.stale ? `Dieser Datensatz ist ungewöhnlich alt (${ageText(clockMs - (s.ok!.ref?.atMs ?? clockMs))}).` : undefined)}
              >
                {s.err
                  ? `${o.label}: ${s.err}`
                  : s.ok && st
                    ? `${st.stale ? '⚠ ' : ''}${o.label} · ${s.ok.model.toUpperCase()} · ${st.text}`
                    : `${o.label} wird geladen…`}
              </span>
            );
          })}
          {manifestNote && <span className="mdk-manifest-note" title={manifestNote.title}>{manifestNote.text}</span>}
        </div>

        {forecast && (
          <div className="forecast-slider">
            <div className="forecast-slider-row">
              <button
                type="button"
                className="forecast-now"
                onClick={() => setPlaying(p => !p)}
                title={playing ? 'Tagesablauf pausieren' : 'Tagesablauf abspielen'}
                aria-pressed={playing}
              >
                {playing ? '⏸' : '▶'}
              </button>
              <div className="forecast-track">
                <input
                  type="range"
                  min={dayLo}
                  max={dayHi}
                  step={0.1}
                  value={Math.max(dayLo, Math.min(dayHi, forecastHour))}
                  onChange={e => { setPlaying(false); scheduleForecastHour(Number(e.target.value)); }}
                  aria-label="Uhrzeit am Tag"
                />
              </div>
              <span className="forecast-label">{forecastLabel}</span>
            </div>
          </div>
        )}

        <div ref={containerRef} className="map-container" />
      </div>
    );
  }

  // ---- Deck-Bausteine ------------------------------------------------------
  const activeEntry = modelEntry(activeModelId(modelSource));
  const activeModelName = activeEntry?.name ?? 'Native';
  const isNativeActive = activeEntry?.special === 'native';
  // „Quellen" on the map (shared source line of the map pages, Brandradar concept, Jan 07.11.).
  const plain = (html: string) => html.replace(/<[^>]+>/g, '');
  const sourceGroups: MapSourceGroup[] = [
    { title: 'Basiskarte', items: [BASEMAP_SOURCE] },
    {
      title: 'Wettermodelle',
      note: 'Auswahl über „Modell“',
      items: MODEL_CATALOG.filter((m) => m.ingested).map((m) => ({ name: m.name, what: m.operator, licence: m.attribution.replace(/^Daten:\s*/, ''), on: m.id === activeEntry?.id })),
    },
    {
      title: 'Messungen, Radar, Satellit, Warnungen',
      items: [
        { name: 'Deutscher Wetterdienst · Open Data', url: 'https://opendata.dwd.de/', what: 'Radar (RADOLAN-RV), Stationen, ICON-Modelle', licence: 'GeoNutzV / CC BY 4.0', licenceUrl: CC_BY_URL, changed: 'Höhenkorrektur, Fusion, Nowcast, eigene Farbskalen', on: active.has('nowcast') || active.has('stations') },
        { name: 'GeoSphere Austria Data Hub', url: 'https://data.hub.geosphere.at', what: 'INCA, TAWES-Stationen', credit: 'Datenquelle: GeoSphere Austria - https://data.hub.geosphere.at', licence: 'CC BY 4.0', licenceUrl: CC_BY_URL },
        { name: 'MeteoSchweiz Open Data', url: 'https://www.meteoschweiz.admin.ch/', what: 'Radar (RZC), SMN-Stationen, ICON-CH', licence: 'CC BY 4.0', licenceUrl: CC_BY_URL },
        { name: plain(LIGHTNING_ATTRIBUTION), url: 'https://opendata.dwd.de/', what: 'Ebene Blitze', on: active.has('lightning') },
        { name: 'Satellit: DWD OpenData (EUMETSAT Meteosat) · CC BY 4.0', url: 'https://opendata.dwd.de/', what: 'Ebene Satellit', on: active.has('sat') },
        { name: plain(DWD_WARNINGS_ATTRIBUTION), url: 'https://www.dwd.de/DE/wetter/warnungen/warnWetter_node.html', what: 'Amtliche Warnungen Deutschland · wörtlich zitiert', on: active.has('warnings') },
        { name: plain(AT_WARNINGS_ATTRIBUTION), url: 'https://www.geosphere.at/', what: 'Amtliche Warnungen Österreich · wörtlich zitiert', on: active.has('warnings') },
        { name: plain(CH_WARNINGS_ATTRIBUTION), url: 'https://www.meteoswiss.admin.ch/', what: 'Amtliche Warnungen Schweiz · wörtlich zitiert', on: active.has('warnings') },
      ],
    },
  ];
  // Quellen-Pille/Modell-Karte: Native zeigt die Komposit-Zusammensetzung
  // (Vorlage: „ICON-D2 · MOSMIX · RADOLAN-RV · 2,2 km"), konkrete Modelle
  // Betreiber · Auflösung · Horizont.
  const modelMetaLine = isNativeActive
    ? `ICON-D2 · MOSMIX · ${RADAR_SOURCE[modelSource.country].name} · 2,2 km`
    : [
        activeEntry?.operator,
        activeEntry?.resolutionKm != null ? `${String(activeEntry.resolutionKm).replace('.', ',')} km` : null,
        activeEntry && activeEntry.horizonH > 0 ? `+${activeEntry.horizonH} h` : null,
      ].filter(Boolean).join(' · ');
  const openModels = () => { if (isMobileMap) setMobileTab('modelle'); else setModelsOpen(true); };
  const clock = new Date(clockMs);
  const clockTime = clock.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const clockDate = `${clock.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')} · ${clock.getDate()} ${clock.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}`.toUpperCase();
  const hourClamped = Math.max(dayLo, Math.min(dayHi, forecastHour));

  /** Layer-Zeile — Dock (klein) und mobiler Layer-Screen (groß, mit Sublabels
   *  im Detail-Modus). Gleiche Toggles, gleiche `toggle()`-Logik wie bisher. */
  const layerRowDeck = (key: LayerKey, accent: string, sub?: string, big = false) => {
    const opt = LAYER_BY_KEY.get(key)!;
    const on = active.has(key);
    const st = statuses[key];
    const stampInfo = st?.ok ? statusStamp(st.ok) : null;
    const stamp = st?.err
      ? '⚠ Fehler'
      : stampInfo ? `${stampInfo.stale ? '⚠ ' : ''}${stampInfo.text}` : on ? 'lädt…' : '';
    const showSub = big;
    const row = (
      <button
        key={key}
        type="button"
        className={`${big ? 'mdk-m-layer' : 'mdk-layer'}${on ? ' is-on' : ' is-off'}`}
        data-accent={accent}
        role="switch"
        aria-checked={on}
        onClick={() => { if (!big) stopLayerTip(); toggle(key); }}
        onMouseEnter={big ? undefined : e => { setLayerHover(key); startLayerTip(key, e.currentTarget); }}
        onMouseLeave={big ? undefined : () => { setLayerHover(null); stopLayerTip(); }}
        onFocus={big ? undefined : () => setLayerHover(key)}
        onBlur={big ? undefined : () => { setLayerHover(null); stopLayerTip(); }}
        title={big ? opt.title : undefined}
      >
        <span className="mdk-layer-ic"><LayerIcon layer={key} size={big ? 16 : 14} /></span>
        <span className="mdk-layer-tx">
          <span className="mdk-layer-label">{opt.label}</span>
          {showSub && (sub || (on && stamp)) && (
            <span className="mdk-layer-sub">{[sub, on ? stamp : null].filter(Boolean).join(' · ')}</span>
          )}
        </span>
        <span className="mdk-switch" aria-hidden="true"><span className="mdk-switch-knob" /></span>
      </button>
    );
    if (!big) return row;
    // Mobil: Pfeil links neben dem Schalter klappt die Beschreibungskarte darunter ein/aus, bei aktiven wie bei inaktiven Layern (ein
    // eigener Knopf neben der Zeile — ein Button im Switch-Button wäre ungültig).
    const open = lcardOverride.get(key) ?? on;
    return (
      <div key={key} className="mdk-m-lrow" data-accent={accent}>
        {row}
        <button
          type="button" className="mdk-m-lcard-toggle" aria-expanded={open}
          aria-label={`${open ? 'Beschreibung einklappen' : 'Beschreibung ausklappen'}: ${opt.label}`}
          onClick={() => setLcardOverride(prev => new Map(prev).set(key, !open))}
        >
          <svg className={`mdk-ro-lchevron${open ? ' is-open' : ''}`} viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    );
  };

  const satSeg = (
    <div className="mdk-subseg" data-accent="slate" role="group" aria-label="Satellitenprodukt">
      {SATELLITE_PRODUCTS.map(p => (
        <button
          key={p}
          type="button"
          className={satProduct === p ? 'is-active' : ''}
          onClick={() => setSatProduct(p)}
          title={SAT_PRODUCT_FULL_LABELS[p]}
        >
          {SAT_PRODUCT_LABELS[p]}
        </button>
      ))}
    </div>
  );

  // Schnee-Modus-Umschalter (Feature F4) — analog satSeg: Schneedecke ↔ Neuschnee.
  const snowSeg = (
    <div className="mdk-subseg" data-accent="steel" role="group" aria-label="Schnee-Modus">
      {SNOW_MODES.map(m => (
        <button
          key={m}
          type="button"
          className={snowMode === m ? 'is-active' : ''}
          onClick={() => setSnowMode(m)}
          title={SNOW_MODE_FULL_LABELS[m]}
        >
          {SNOW_MODE_LABELS[m]}
        </button>
      ))}
    </div>
  );

  // The "1 km | 250 m" switch under the nowcast row was removed from the Wetterkarte layer dock (Jan 04.11.);
  // `components/Hd250Switch` stays for other surfaces.

  // Hagel-Produktumschalter (Phase HA1) — betrifft NUR die Schweiz; der
  // DE-Anteil (KONRAD3D-Zellen) bleibt in beiden Stellungen sichtbar.
  const hailSeg = (
    <div className="mdk-subseg" data-accent="violet" role="group" aria-label="Hagel-Produkt (Schweiz)">
      {HAIL_PRODUCTS.map(p => (
        <button
          key={p}
          type="button"
          className={hailProduct === p ? 'is-active' : ''}
          onClick={() => setHailProduct(p)}
          title={HAIL_PRODUCT_FULL_LABELS[p]}
        >
          {HAIL_PRODUCT_LABELS[p]}
        </button>
      ))}
    </div>
  );

  // Wind height (10 m / 850 / 700 / 500 hPa) — shown right under the "Wind" layer row (Jan 04.11.).
  const windSeg = (
    <div className="mdk-subseg" data-accent="sage" role="group" aria-label="Wind-Höhe">
      <button
        type="button"
        className={windLevel === 'surface' ? 'is-active' : ''}
        onClick={() => setWindLevel('surface')}
        title="Bodennah · 10 m (ICON-D2, 2,2 km)"
      >
        10&nbsp;m
      </button>
      {WIND_PRESSURE_LEVELS.map(lvl => (
        <button
          key={lvl}
          type="button"
          className={windLevel === lvl ? 'is-active' : ''}
          onClick={() => setWindLevel(lvl)}
          title={`Höhenwind ${lvl} hPa · ${WIND_PRESSURE_ALT[lvl]} (ICON-D2, 2,2 km)`}
        >
          {lvl}
        </button>
      ))}
    </div>
  );

  const wkInfo = () => (
    <>
      {wkMain ? layerCardBody(wkMain, !!wkId) : <p>Wähle links eine Karte, dann steht hier, was sie zeigt und woher die Daten kommen.</p>}
      {wkMain && statuses[wkMain]?.ok && <p className="wk-info-st">{statuses[wkMain].ok!.model}, {statusStamp(statuses[wkMain].ok!).text}</p>}
      {manifestNote && <p className="wk-info-st" title={manifestNote.title}>{manifestNote.text}</p>}
    </>
  );
  const wkShell = wk && hintMap && (
    <Suspense fallback={null}>
      <WkShell
        map={hintMap} floatHead={isMobileMap} ready={pageShown && !suspended} id={wkId}
        other={wkMain && !wkId ? { name: LAYER_BY_KEY.get(wkMain)?.label ?? wkMain, text: 'Diese Karte stammt aus einem älteren Link' } : null}
        adds={wkAdds} onSelect={wkSelect} onAdd={wkToggle} minutes={Math.round(forecastHour * 60)} onMinutes={wkMinutes} playing={playing} onPlaying={wkPlaying}
        nowMs={clockMs} rev={wkRev} sources={wkSources} want={wkLoad} errorOf={(k) => statuses[k]?.err ?? (k === 'snowline' ? statuses.temp?.err ?? statuses.confidence?.err : null) ?? null}
        measuredAt={(k) => { const r = statuses[k]?.ok?.ref; return r?.kind === 'measured' ? r.atMs : null; }}
        stations={wkStationList} lightningCount={null} cells={wkCells} hail={wkHail} dots={wkDots} hailLegend={wkHailLegend} cellLegend={WK_CELL_LEGEND}
        warn={wkWarn.say} warnInputs={wkWarnInputs} warnTiers={wkWarn.tiers} warnLost={wkWarn.lost} warnPending={wkWarn.pending} pictures={wkPictures} cityTemp={wkCityTemp}
        place={wkPlace} onPlace={(l) => onSelectLocation?.(l)} onForecast={onOpenDashboard}
        blocked={(e) => {
          const ids = [CELLS_DOT_LAYER_ID, HAIL_DE_DOT_ID, HAIL_DE_FILL_ID].filter((l) => hintMap.getLayer(l) && hintMap.getLayoutProperty(l, 'visibility') !== 'none');
          return ids.length > 0 && hintMap.queryRenderedFeatures(e.point, { layers: ids }).length > 0;
        }}
        cut={wkCut} onCut={setWkCut} example={wkExample} onExample={setWkExample} info={wkInfo}
      />
    </Suspense>
  );

  const timeDeck = forecast ? (
    <div className="mdk-timedeck mdk-glass">
      <div className="mdk-td-row">
        <button
          type="button"
          className="mdk-td-play"
          onClick={() => setPlaying(p => !p)}
          aria-pressed={playing}
          title={playing ? 'Zeitraffer pausieren' : 'Zeitraffer abspielen'}
        >
          {playing ? <IcoPause /> : <IcoPlay />}
        </button>
        <div className="mdk-td-track">
          <div className="mdk-td-ticks">
            <button
              type="button"
              className="mdk-td-now"
              disabled={forecastHour === 0}
              onClick={() => { setPlaying(false); setForecastHour(0); }}
              title="Auf jetzt zurücksetzen"
            >
              {(forecastLabel ?? 'jetzt').replace('.,', '')}
            </button>
            {sliderMax >= 4 && (
              <>
                <span>+{Math.round(sliderMax / 4)} h</span>
                <span>+{Math.round(sliderMax / 2)} h</span>
                <span>+{Math.round((sliderMax * 3) / 4)} h</span>
                <span>+{Math.round(sliderMax)} h</span>
              </>
            )}
          </div>
          <input
            type="range"
            min={dayLo}
            max={dayHi}
            step={0.1}
            value={hourClamped}
            onChange={e => { setPlaying(false); scheduleForecastHour(Number(e.target.value)); }}
            aria-label="Forecast-Stunde"
            style={{ '--tl-fill': `${((hourClamped - dayLo) / Math.max(dayHi - dayLo, 1e-6)) * 100}%` } as React.CSSProperties}
          />
        </div>
        {dataValidAtMs != null && (
          <span className="mdk-td-stand">
            Stand · {new Date(dataValidAtMs).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', weekday: 'short' }).replace('.,', '')}
          </span>
        )}
      </div>
    </div>
  ) : null;

  /** Dynamischer Titel-Zusatz je Layer (Schnee-Modus, Sicherheits-Bezug,
   *  Experten-Hinweis) für die Readout-Karte. Die mobile Stage-Legende trägt
   *  ihre Zusätze weiterhin im eigenen Markup — dort bleibt alles unverändert. */
  // Phase SE (E-SE-3): the nowcast card names the mirror's echo filter when the shown RV slot was filtered — and says what it
  // does NOT touch (V-SE-2: the computing paths read the official composite unchanged).
  const layerNote = (key: LayerKey): React.ReactNode => (active.has(key) && statuses[key]?.err
    ? `Keine aktuellen Daten: ${statuses[key].err}.`
    : key === 'nowcast' && active.has(key)
    ? [hd250Note && `Gezeigte Auflösung: ${radarHd250NoteText(hd250Note)}.`, rvClutterCells > 0 && 'Echos ohne Niederschlag ausgeblendet: der Radar-Spiegel nimmt Echos, deren ρHV in den DWD-Polarscans keinen Niederschlag zeigt (Vogelzug, Insekten), aus der Anzeige — Regenbeginn und buscosun Fusion rechnen weiter mit dem amtlichen Komposit.'].filter(Boolean).join(' ') || null
    : null);
  /** Beschreibung der Infokarte, wenn der Wind auf einer Druckfläche steht (sonst gilt der feste Text „10 m"). */
  const layerDesc = (key: LayerKey): string | undefined => (key === 'wind' && windLevel !== 'surface'
    ? `Windrichtung und -geschwindigkeit auf der Druckfläche ${windLevel} hPa (${WIND_PRESSURE_ALT[windLevel]}) als animierte Partikel über einer Geschwindigkeits-Heatmap.`
    : key === 'poprob' && !wk ? 'Regenwahrscheinlichkeit aus einem 15-Member-Flow-Ensemble (nur DE, 0–60 min).' : undefined);
  const layerTitleSuffix = (key: LayerKey): React.ReactNode => {
    if (key === 'wind') return `· ${windLevel === 'surface' ? '10 m' : `${windLevel} hPa`}`;
    if (key === 'snow') return `· ${snowMode === 'depth' ? 'Schneedecke' : 'Neuschnee'}`;
    if (key === 'confidence') return `· ${active.has('nowcast') ? 'Regen' : 'Temperatur'}`;
    if (key === 'rotation') return '· Experten-Layer';
    return null;
  };

  /** Ausführlicher Erklär-/Ehrlichkeitstext je Layer — die EINE Quelle für die
   *  mobile Stage-Legende (`legendsBlock`) und die Readout-Karte auf Desktop
   *  (Phase KD-R). Nur diese acht Layer haben einen; die übrigen tragen die
   *  Beschreibung aus `LAYER_INFO` (LayerInfoPanel). */
  const layerExtNote = (key: LayerKey): React.ReactNode => {
    switch (key) {
      case 'warnings':
        return (
          <>
            Die <b>amtlichen Wetterwarnungen</b> von <b>DWD</b> (Deutschland, CAP, landkreisgenau),
            <b> GeoSphere Austria</b> (Österreich, Gemeinden) und <b>MeteoSchweiz</b> (Schweiz,
            Warnregionen, über MeteoAlarm), 5-Minuten-Takt —
            das <b>amtliche Warnprodukt</b>, auf das alle anderen Layer dieser Karte verweisen.
            Überschrift, Beschreibung und Handlungshinweis werden <b>wortwörtlich übernommen</b>.
            Die Farbe ist in Deutschland die <b>amtliche Warnfarbe</b> aus der Meldung; der
            österreichische und der Schweizer Dienst führen keine mit — dort ist sie aus der{' '}
            <b>amtlichen Warnstufe abgeleitet</b> und in der Legende als solche gekennzeichnet.
            Die Stufenskalen bleiben <b>getrennt</b>: DWD-Stufe 1 ist gelb, die Schweizer Stufe 1 grün. Der Zeitregler
            wählt aus, was zur eingestellten Stunde gilt; Warnungen ohne festes Ende sind als solche
            gekennzeichnet. Höhenbeschränkungen stehen bei deutschen Warnungen im Steckbrief
            („gilt nur unterhalb 600 m"); bei Schweizer Warnungen steht die Höhe <b>im amtlichen
            Text selbst</b> — das dortige Datenfeld widerspricht ihm teils und wird deshalb nicht
            ausgewertet. Ehrliche Grenzen: die österreichischen Warnungen gelten für den{' '}
            <b>Dauersiedlungsraum</b>, hochalpine Lagen sind ausgenommen — eine warnfreie
            Alpenfläche heißt <b>nicht</b> „keine Gefahr". <b>Kein Ersatz für die amtliche Bekanntmachung</b> —
            maßgeblich bleiben dwd.de/warnungen, geosphere.at und meteoschweiz.admin.ch.
          </>
        );
      case 'snow':
        return (
          <>
            {snowMode === 'depth'
              ? <>Aktuelle <b>Schneehöhe</b> (ICON-D2 <b>h_snow</b>, 2,2 km) als Fläche in cm — Modell-Schneedecke, keine Messung.</>
              : <><b>Neuschnee</b>-Zuwachs (ICON-D2 <b>snow_gsp+snow_con</b> → cm) seit dem Start des Modelllaufs bis zur gewählten Uhrzeit.</>}
            {' '}Die <b>Menge</b> als Fläche — NICHT die Schneegrenzen-Linie („Schneegrenze"). Ehrliche Grenzen:
            am Modellrand ohne Wert (transparent); Schnee-Wasser-Verhältnis ist eine <b>Näherung</b>
            (rho_snow bevorzugt); nur naher NWP-Horizont.
          </>
        );
      case 'lightningfc':
        return (
          <>
            Prognostiziertes Blitzrisiko aus dem ICON-D2 <b>Lightning Potential Index</b> (lpi_max,
            2,2 km), über den Slider 0–12 h in die <b>Zukunft</b>. Ehrliche Grenzen: nur naher
            NWP-Horizont (~0–12 h), am Modellrand ohne Wert (transparent), und <b>Prognose ≠ Messung</b> —
            die gemessenen Blitze zeigt der Layer „Blitze".
          </>
        );
      case 'thunder':
        return (
          <>
            Fusion aus CAPE (Energie) × CIN (Deckel) × LPI (Blitzbereitschaft), ICON-D2 2,2 km.
            Flächige Vorwarnung <b>vor</b> dem ersten Radarecho. Ehrliche Grenzen: nur naher
            NWP-Horizont (~0–12 h), am Modellrand ohne Wert (transparent), und <b>Potenzial ≠ Auslösung</b> —
            hohes CAPE allein ist noch kein Gewitter (deshalb die CIN-Dämpfung + LPI-Realisierung).
          </>
        );
      case 'rotation':
        return (
          <>
            Geglättete Modell-<b>VERDACHTS</b>flächen für rotierende Aufwinde/Superzellen aus
            ICON-D2 <b>uh_max</b> + <b>uh_max_low</b> (Updraft-Helicity) und <b>sdi_2</b> (Supercell-Index),
            0–12 h. <b>Kein amtliches Warnprodukt, kein Warnersatz</b> — maßgeblich sind die
            <b> DWD-Warnungen</b> (Layer „Warnungen"). <b>Verdacht ≠ Ereignis</b>,
            <b> hohe Fehlalarmrate</b>; die Felder sind rauschig und werden bewusst geglättet. Nur naher
            NWP-Horizont, am Modellrand ohne Wert (transparent). Nischensignal für Storm-Enthusiasten.
          </>
        );
      case 'hail':
        return (
          <>
            Zwei amtliche Radarprodukte, bewusst <b>nicht vermischt</b>.
            <b> Fläche:</b> MeteoSchweiz <b>MESHS</b> (maximal erwartete Korngröße) bzw. <b>POH</b>
            {' '}(Hagelwahrscheinlichkeit), 1 km / 5 Min, <b>nur 1. April–30. September</b> — aus dem
            {' '}<b>Schweizer</b> Radarverbund, dessen Reichweite über die Grenze nach Süddeutschland
            und Vorarlberg geht und dort ausdünnt.
            <b> Zellen:</b> DWD <b>KONRAD3D</b> — Zellen, in denen das Radar Hagel erkennt, mit
            Hagelfläche und Hinweis auf Großhagel, aus dem <b>deutschen</b> Radarverbund
            (ebenfalls grenzüberschreitend). <b>Österreich hat keine eigene offene Hagelquelle</b>
            {' '}(weder GeoSphere noch ALDIS) — im <b>Osten</b> Österreichs gibt es daher keine
            Abdeckung; das heißt <b>nicht</b>, dass es dort nicht hagelt.
            Ehrliche Grenzen: <b>Radarerkennung, keine Bodenmeldung</b>; gilt für <b>jetzt</b>
            {' '}(ab der ersten Vorhersagestunde ist der Layer aus); <b>kein amtliches Warnprodukt,
            kein Warnersatz</b> — maßgeblich sind die Warnungen von DWD und MeteoSchweiz.
            Kein Hagel erkannt = an den allermeisten Tagen der Normalfall.
          </>
        );
      case 'cells':
        return (
          <>
            {/* Z2-4: der Standortbezug steht ZUERST — er ist die Antwort, alles
                darunter ist Erklärung. Im Übersichts-Modus fehlt er ersatzlos. */}
            {cellsRelevance != null && <><b>{cellsRelevance.text}</b>{' '}</>}
            Erkannte konvektive Zellen aus <b>DWD KONRAD3D</b> (5-Minuten-Takt). Der Umriss ist
            <b> gemessen</b>; Spur, <b>Pfeil</b> (Zugrichtung über die volle Stunde),{' '}
            <b>Zeitmarken</b> (+15/+30/+60 Min) und Trichter sind <b>prognostiziert</b> (bis
            +60 Min) — alles stammt <b>vom DWD</b>, der Trichter ist die <b>amtliche</b>{' '}
            Unsicherheitsellipse je Stützstelle, keine eigene Schätzung; nach hinten wird er
            durchsichtiger, weil er dort unsicherer ist. Die angezeigte Zuggeschwindigkeit stammt
            aus <b>derselben Geometrie wie die gezeichnete Spur</b> und ist auf 5 km/h gerundet.
            Ehrliche Grenzen: <b>kein amtliches Warnprodukt, kein Warnersatz</b> — maßgeblich sind
            die DWD-Warnungen; eine <b>Ankunftszeit gibt es nur als Spanne</b> und nur mit
            amtlicher Ellipse, sonst gar keine; beim Herauszoomen entfallen zuerst die Zeitmarken,
            dann der Trichter-Verlauf, <b>Umriss und Spur bleiben immer</b>; die Abdeckung ist die
            Reichweite des <b>deutschen</b> Radarverbunds (reicht über die Grenze und dünnt dort
            aus, für AT/CH gibt es kein gleichwertiges Objektprodukt); jenseits +1 h ist der Layer
            aus, weil die Spur dort endet. Keine Zellen = an ruhigen Tagen der Normalfall.
          </>
        );
      case 'confidence':
        return active.has('nowcast')
          ? 'Dichtere Schraffur = unsicherere Regenvorhersage. Echter Ensemble-Spread (DE): 15 Member advehieren das Radar mit gestörten Bewegungsfeldern — wo sie uneins sind (Niederschlagskanten, ferne Lead-Zeiten), ist es unsicher.'
          : 'Dichtere Schraffur = unsicherere Vorhersage. Abweichung von der DWD-Stationsklimatologie (30 J.), mit der Vorhersagezeit zunehmend.';
      case 'snowline':
        return 'Linie = Übergang Regen↔Schnee; oberhalb fällt Niederschlag als Schnee. KI · ML #2: Physik-Anker + gelernte Orts-Korrektur (DWD-Stationen), dem Gelände folgend. Bei milder Luft existiert keine Linie (alles Regen).';
      case 'flownowcast':
        return 'Optical-Flow-Extrapolation: aus zwei RADOLAN-Frames wird das Bewegungsfeld geschätzt (Horn-Schunck) und das aktuelle Radar damit vorwärts advehiert. Regen wandert intensitätserhaltend (~0–60 min). Nur DE, trainingsfrei.';
      case 'poprob':
        if (wk) return 'Die Zahl gilt für die ganze Stunde, in der der Regler steht, und für jede messbare Menge ab 0,1 mm. Sie kommt aus dem stündlichen Feld von buscosun Fusion (5 km), ohne das laufende Radar. Im Mittel liegt sie etwas zu hoch. Wo es gerade regnet, zeigt die Karte „Regen“.';
        return 'Kalibrierte Regenwahrscheinlichkeit aus dem Flow-Ensemble (15 Member, gestörte Bewegungsfelder). „Wie wahrscheinlich" statt „wie viel". Nur DE, ~0–60 min.';
      default:
        return null;
    }
  };

  // Layer-Legenden (Sicherheit · Schneegrenze · Flow-Nowcast · Regen-Chance) —
  // Inhalte unverändert, im Deck als Glas-Karten rechts gestapelt.
  // Seit Phase KD-R nur noch der MOBILE Pfad (Desktop: Readout-Spalte, s. u.).
  const legendsBlock = (active.has('confidence') || active.has('snowline') || active.has('flownowcast') || active.has('poprob') || active.has('thunder') || active.has('lightningfc') || active.has('snow') || active.has('rotation') || active.has('cells') || active.has('hail') || active.has('warnings')) ? (
    <div className="mdk-legends">
      {active.has('warnings') && (
        <div className="confidence-legend" role="note" aria-label="Amtliche Wetterwarnungen">
          <div className="cl-title">
            Amtliche Warnungen
            <span style={{ opacity: 0.7, fontWeight: 400 }}>
              {' '}· {warnFailed
                ? 'nicht erreichbar'
                : warnInfo == null
                  ? 'lade …'
                  : warnInfo.total === 0
                    ? 'keine'
                    : `${warnInfo.total} ${warnInfo.total === 1 ? 'Warnung' : 'Warnungen'}`}
              {!warnFailed && forecastHour > 0 && <> · in {forecastHour} h</>}
            </span>
          </div>
          {/* Die Skala zeigt AUSSCHLIESSLICH die Stufen, die gerade auf der Karte
              liegen. Sie ist JE LAND getrennt: DWD-Stufe 1 ist gelb, die
              Schweizer Stufe 1 grün — eine gemeinsame Skala würde zwei
              unvereinbare Systeme zu einem verschmelzen (audit/warnungen-at-ch.md §4.4). */}
          {warnInfo?.perSource.filter(p => p.tiers.length > 0).map(p => (
            <Fragment key={p.source.key}>
              <div className="cl-ends" style={{ marginTop: 4 }}>
                <span><b>{p.source.country}</b></span>
                <span style={{ opacity: 0.75 }}>
                  {p.source.colorOrigin === 'derived' ? 'Farbe abgeleitet' : 'amtliche Farbe'}
                </span>
              </div>
              {/* `tiers` ist absteigend sortiert (höchste Stufe zuerst, so wird
                  gezeichnet). Die Skala läuft aber wie jede andere Legende der
                  App von schwach nach stark — deshalb hier umgedreht, sonst
                  stünde die kräftigste Farbe über der schwächsten Beschriftung. */}
              <div className="cl-scale" aria-hidden="true">
                {[...p.tiers].reverse().map(t => (
                  <span key={t.label} className="cl-swatch" style={{ background: t.color }} />
                ))}
              </div>
              <div className="cl-ends">
                <span>{p.tiers[p.tiers.length - 1].label}</span>
                <span>{p.tiers[0].label}</span>
              </div>
            </Fragment>
          ))}
          <div className="cl-note">
            {/* Ausfall NIE als Leerstand darstellen (docs/API.md §7.3): eine leere
                Karte ohne diesen Satz läse sich als „keine Warnungen". Seit W2
                gilt das AUCH für den halben Ausfall — eine fehlende Schweiz darf
                nicht wie eine warnfreie Schweiz aussehen. */}
            {warnFailed && chWarnFailed && atWarnFailed && (
              <><b>Die amtlichen Warnungen sind gerade nicht abrufbar</b> — diese Karte zeigt
              deshalb keine. Das heißt <b>nicht</b>, dass keine gelten: bitte direkt bei{' '}
              <a href={warningsSourceFor('DE').url} target="_blank" rel="noopener">dwd.de</a>,{' '}
              <a href={warningsSourceFor('AT').url} target="_blank" rel="noopener">GeoSphere Austria</a>{' '}
              bzw. <a href={warningsSourceFor('CH').url} target="_blank" rel="noopener">naturgefahren.ch</a>{' '}
              nachsehen.{' '}</>
            )}
            {!(warnFailed && chWarnFailed && atWarnFailed) && (warnFailed || chWarnFailed || atWarnFailed) && (
              <><b>Für {[
                ...(warnFailed ? ['Deutschland'] : []),
                ...(atWarnFailed ? ['Österreich'] : []),
                ...(chWarnFailed ? ['die Schweiz'] : []),
              ].join(' und ')} sind die amtlichen Warnungen gerade nicht abrufbar</b> — diese
              Fläche ist deshalb leer, <b>nicht</b> warnfrei. Bitte direkt bei{' '}
              {[
                ...(warnFailed ? [<a key="de" href={warningsSourceFor('DE').url} target="_blank" rel="noopener">dwd.de</a>] : []),
                ...(atWarnFailed ? [<a key="at" href={warningsSourceFor('AT').url} target="_blank" rel="noopener">GeoSphere Austria</a>] : []),
                ...(chWarnFailed ? [<a key="ch" href={warningsSourceFor('CH').url} target="_blank" rel="noopener">naturgefahren.ch</a>] : []),
              ].flatMap((el, i) => (i === 0 ? [el] : [' bzw. ', el]))}{' '}
              nachsehen. Die übrigen Länder sind aktuell.{' '}</>
            )}
            {!warnFailed && !chWarnFailed && !atWarnFailed && warnInfo != null && warnInfo.total === 0 && (
              <><b>Für {forecastHour === 0 ? 'jetzt' : `in ${forecastHour} h`} liegen keine amtlichen
              Warnungen für Deutschland, Österreich und die Schweiz vor.</b>{' '}</>
            )}
            <span className="cl-warn-static">
            Amtliche Warnungen des <b>Deutschen Wetterdienstes</b> (landkreisgenau), von{' '}
            <b>GeoSphere Austria</b> (Gemeinden) und von <b>MeteoSchweiz</b> (Warnregionen, über
            MeteoAlarm). Die <b>Texte</b> stammen unverändert aus der amtlichen Meldung. Die{' '}
            <b>Farbe</b> ist für Deutschland die amtliche Warnfarbe aus der Meldung; für Österreich
            und die Schweiz führt die Quelle keine Farbe mit — sie ist dort aus der{' '}
            <b>amtlichen Warnstufe abgeleitet</b>. Fläche antippen zeigt <b>alle</b> Warnungen dieses
            Ortes. Der Zeitregler wählt aus, was <b>zu dieser Stunde gilt</b>.
            {' '}<b>Österreich:</b> die Warnungen gelten für den <b>Dauersiedlungsraum</b>,
            hochalpine Lagen sind ausgenommen — eine warnfreie Alpenfläche heißt <b>nicht</b>
            „keine Gefahr" (<a href={warningsSourceFor('AT').url} target="_blank" rel="noopener">Warnübersicht</a>).
            </span>
            {warnInfo != null && warnInfo.dropped > 0 && (
              <> {warnInfo.dropped} Meldung(en) ohne darstellbare Fläche sind hier nicht abgebildet.</>
            )}
            {atWarnRun != null && atWarnRun.textUnavailable > 0 && (
              <> Bei {atWarnRun.textUnavailable} österreichischen Meldung(en) ließ sich der amtliche
              Wortlaut nicht eindeutig zuordnen — gezeigt werden nur Typ und Stufe, <b>kein</b> Text.</>
            )}
            {chWarnRun != null && chWarnRun.textUnavailable > 0 && (
              <> {chWarnRun.textUnavailable} Schweizer Meldung(en) konnten im Wortlaut nicht geladen
              werden und werden deshalb <b>nicht</b> gezeigt.</>
            )}
            <span className="cl-warn-static">
            {' '}Maßgeblich ist die amtliche Bekanntmachung auf{' '}
            <a href={warningsSourceFor('DE').url} target="_blank" rel="noopener">dwd.de</a>,{' '}
            bei <a href={warningsSourceFor('AT').url} target="_blank" rel="noopener">GeoSphere Austria</a>{' '}
            bzw. bei <a href={warningsSourceFor('CH').url} target="_blank" rel="noopener">MeteoSchweiz</a>.
            </span>
          </div>
        </div>
      )}
      {active.has('hail') && (
        <div className="confidence-legend" role="note" aria-label="Hagel">
          <div className="cl-title">
            Hagel
            <span style={{ opacity: 0.7, fontWeight: 400 }}>
              {' '}· CH {hailProduct === 'meshs' ? 'Korngröße' : 'Wahrscheinlichkeit'}
            </span>
          </div>
          <div className="cl-scale" aria-hidden="true">
            {stopsFor(hailProduct).map(s => (
              <span
                key={s.v}
                className="cl-swatch"
                style={{ background: `rgba(${s.rgba[0]},${s.rgba[1]},${s.rgba[2]},${(s.rgba[3] / 255).toFixed(2)})` }}
              />
            ))}
          </div>
          <div className="cl-ends">
            <span>{hailLegendEnds(hailProduct)[0]}</span><span>{hailLegendEnds(hailProduct)[1]}</span>
          </div>
          <div className="cl-note">
            <b>Fläche</b> (Schweizer Radarverbund, reicht über die Grenze): MeteoSchweiz{' '}
            {hailProduct === 'meshs' ? 'MESHS' : 'POH'} —{' '}
            {hailInfo.chMax == null
              ? 'lade …'
              : hailInfo.chMax <= 0
                ? 'aktuell kein Hagel erkannt'
                : `Maximum ${hailProduct === 'meshs' ? meshsLabel(hailInfo.chMax) : pohLabel(hailInfo.chMax)}`}
            {!isSwissHailSeason(new Date()) && <> · <b>außerhalb der Hagelsaison</b> (1. April–30. September)</>}.
            {' '}<b>Zellen</b> (deutscher Radarverbund): DWD KONRAD3D —{' '}
            {hailInfo.deCells == null
              ? 'lade …'
              : hailInfo.deCells === 0
                ? 'aktuell keine Hagelzelle erkannt'
                : `${hailInfo.deCells} Zelle${hailInfo.deCells === 1 ? '' : 'n'} mit Hagelsignal`}.
            {' '}<b>Österreich hat keine eigene Quelle</b> — im Osten daher keine Abdeckung; das
            heißt nicht, dass es dort nicht hagelt. Radarerkennung, keine Bodenmeldung.
            Gilt für <b>jetzt</b>; <b>kein Warnprodukt</b>.
          </div>
        </div>
      )}
      {active.has('cells') && (
        <div className="confidence-legend" role="note" aria-label="Zellbahnen">
          <div className="cl-title">
            Zellbahnen
            <span style={{ opacity: 0.7, fontWeight: 400 }}>
              {' '}· {cellsInfo == null
                ? 'lade …'
                : cellsInfo.count === 0
                  ? 'keine Zellen erkannt'
                  : `${cellsInfo.count} Zelle${cellsInfo.count === 1 ? '' : 'n'}`}
            </span>
          </div>
          <div className="cl-scale" aria-hidden="true">
            <span className="cl-swatch" style={{ background: 'rgb(201,162,39)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(224,138,46)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(201,82,46)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(143,33,64)' }} />
          </div>
          <div className="cl-ends"><span>schwach</span><span>kräftig</span></div>
          {/* Z2-4: der Standortbezug. Im Übersichts-Modus gibt es ihn ersatzlos
              nicht — kein Platzhalter, keine leere Zeile. */}
          {cellsRelevance != null && (
            <div className="cl-note" style={{ fontWeight: 600 }}>{cellsRelevance.text}</div>
          )}
          {/* Bewusst KURZ gehalten: auf 390×844 gemessen wächst die Karte sonst auf
              359 px und schiebt ausgerechnet den Warnhinweis unter die Scrollkante.
              Die ausführliche Fassung steht in der Readout-Spalte (Desktop). */}
          <div className="cl-note">
            Umriss durchgezogen = <b>gemessen</b>; Spur, Pfeil, Zeitmarken (+15/+30/+60) und
            Trichter = <b>prognostiziert</b>, alles amtlich vom DWD (Trichter = amtliche
            Unsicherheitsellipse, nach hinten durchsichtiger = unsicherer). Gilt <b>jetzt bis
            +60 Min</b>. Ankunftszeit <b>nur als Spanne</b>. Beim Herauszoomen entfallen Zeitmarken
            und Trichter-Verlauf, <b>Umriss und Spur bleiben</b>. Zelle antippen für Details.
            {' '}<b>Kein Warnprodukt</b>, maßgeblich sind die DWD-Warnungen.
          </div>
        </div>
      )}
      {active.has('snow') && (
        <div className="confidence-legend" role="note" aria-label="Schnee">
          <div className="cl-title">Schnee <span style={{ opacity: 0.7, fontWeight: 400 }}>· {snowMode === 'depth' ? 'Schneedecke' : 'Neuschnee'}</span></div>
          <div className="cl-scale" aria-hidden="true">
            <span className="cl-swatch" style={{ background: 'rgb(224,238,253)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(172,207,244)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(120,166,230)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(92,120,210)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(70,96,190)' }} />
          </div>
          <div className="cl-ends"><span>~1 cm</span><span>{snowMode === 'depth' ? '≥150 cm' : '≥50 cm'}</span></div>
          <div className="cl-note">{layerExtNote('snow')}</div>
        </div>
      )}
      {active.has('lightningfc') && (
        <div className="confidence-legend" role="note" aria-label="Blitz-Vorhersage">
          <div className="cl-title">Blitzprognose</div>
          <div className="cl-scale" aria-hidden="true">
            <span className="cl-swatch" style={{ background: 'rgb(255,238,120)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(255,176,48)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(240,86,60)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(214,40,120)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(150,40,200)' }} />
          </div>
          <div className="cl-ends"><span>gering</span><span>extrem</span></div>
          <div className="cl-note">{layerExtNote('lightningfc')}</div>
        </div>
      )}
      {active.has('thunder') && (
        <div className="confidence-legend" role="note" aria-label="Gewitterpotenzial">
          <div className="cl-title">Gewitterpotenzial</div>
          <div className="cl-scale" aria-hidden="true">
            <span className="cl-swatch" style={{ background: 'rgb(247,224,88)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(245,182,66)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(238,124,44)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(206,52,52)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(150,30,110)' }} />
          </div>
          <div className="cl-ends"><span>gering</span><span>extrem</span></div>
          <div className="cl-note">{layerExtNote('thunder')}</div>
        </div>
      )}
      {active.has('rotation') && (
        <div className="confidence-legend" role="note" aria-label="Rotationspotenzial">
          <div className="cl-title">Rotationspotenzial <span style={{ opacity: 0.7, fontWeight: 400 }}>· Experten-Layer</span></div>
          <div className="cl-scale" aria-hidden="true">
            <span className="cl-swatch" style={{ background: 'rgb(158,148,180)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(130,112,168)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(104,80,148)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(78,52,116)' }} />
            <span className="cl-swatch" style={{ background: 'rgb(52,32,80)' }} />
          </div>
          <div className="cl-ends"><span>gering</span><span>hoch</span></div>
          <div className="cl-note">{layerExtNote('rotation')}</div>
        </div>
      )}
      {active.has('confidence') && (
        <div className="confidence-legend" role="note" aria-label="Vertrauens-Schleier">
          <div className="cl-title">{active.has('nowcast') ? 'Sicherheit · Regen' : 'Sicherheit · Temperatur'}</div>
          <div className="cl-scale" aria-hidden="true">
            <span className="cl-swatch cl-sure" />
            <span className="cl-swatch cl-mid" />
            <span className="cl-swatch cl-unsure" />
          </div>
          <div className="cl-ends"><span>sicher</span><span>unsicher</span></div>
          <div className="cl-note">{layerExtNote('confidence')}</div>
        </div>
      )}
      {active.has('snowline') && (
        <div className="confidence-legend" role="note" aria-label="Schneefallgrenze">
          <div className="cl-title">Schneefallgrenze</div>
          <div className="sl-swatch" aria-hidden="true" />
          <div className="cl-note">{layerExtNote('snowline')}</div>
        </div>
      )}
      {active.has('flownowcast') && (
        <div className="confidence-legend" role="note" aria-label="Flow-Nowcast">
          <div className="cl-title">Flow-Nowcast</div>
          <div className="cl-note">{layerExtNote('flownowcast')}</div>
        </div>
      )}
      {active.has('poprob') && (
        <div className="confidence-legend" role="note" aria-label="Regenwahrscheinlichkeit">
          <div className="cl-title">Regen-Chance (%)</div>
          <div className="pop-scale" aria-hidden="true" />
          <div className="cl-ends"><span>unwahrsch.</span><span>sicher</span></div>
          <div className="cl-note">{layerExtNote('poprob')}</div>
        </div>
      )}
    </div>
  ) : null;

  // ---- Readout-Spalte: Layer-Beschreibungen (Phase KD-R) --------------------
  // Desktop/Tablet: die Erklärung eines Layers steht rechts AUSSERHALB der Karte,
  // solange der Layer aktiv ist — Reihenfolge = Dock-Reihenfolge, nicht gedockte
  // Layer (nur per #m=-Permalink aktivierbar) hängen sich hinten an. Ein per
  // Hover/Fokus angesteuerter INAKTIVER Layer erscheint zusätzlich als Vorschau
  // an seiner Ordnungsposition (ersetzt das frühere Overlay über der Karte).
  // Hover no longer adds a preview card here (Jan 04.11.): the hover card next to the dock row shows it instead.
  const readoutLayers = READOUT_ORDER.filter(k => active.has(k));
  const toggleLayerExt = (k: LayerKey) => setExpandedLayerExt(prev => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });
  /** Karteninhalt eines Layers (Legende + Beschreibung + „Im Detail"): Readout-Spalte auf Desktop, mobil unter der Layer-Zeile. */
  const layerCardBody = (k: LayerKey, own = false) => {   // `own`: the weather map brings title, meaning and source itself (`wkMaps.ts`)
    const ext = layerExtNote(k);
    const extOpen = expandedLayerExt.has(k);
    return (
      <>
        {own ? layerNote(k) && <p>{layerNote(k)}</p> : <LayerInfoPanel layer={k} suffix={layerTitleSuffix(k)} note={layerNote(k)} desc={layerDesc(k)} />}
        {ext && (
          <div className="mdk-ro-lext">
            <button
              type="button" className="mdk-ro-lext-toggle" aria-expanded={extOpen}
              onClick={() => toggleLayerExt(k)}
            >
              <span className="mdk-ro-lext-head">Im Detail</span>
              <svg className={`mdk-ro-lchevron${extOpen ? ' is-open' : ''}`} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {extOpen && <div className="mdk-ro-lext-body">{ext}</div>}
          </div>
        )}
      </>
    );
  };
  const layerReadout = readoutLayers.length > 0 ? (
    <section
      className={`mdk-ro-layerinfo${overview || START_NOW_ONLY ? ' is-solo' : ''}`}
      aria-label="Beschreibung der aktiven Wetterlayer"
    >
      <div className="mdk-ro-section-head">
        <span className="mdk-eyebrow">Aktive Layer</span>
        <span className="mdk-dock-count">{active.size} aktiv</span>
      </div>
      <div className="mdk-ro-lstack">
        {readoutLayers.map(k => {
          const on = active.has(k);
          return (
            <article
              key={k}
              className={`mdk-ro-lcard${on ? (layerHover === k ? ' is-hot' : '') : ' is-preview'}`}
              data-accent={LAYER_ACCENT.get(k) ?? 'steel'}
            >
              {!on && <span className="mdk-ro-lchip">Vorschau</span>}
              {layerCardBody(k)}
            </article>
          );
        })}
      </div>
    </section>
  ) : null;

  const statusChip = (
    <div className="mdk-status-chip mdk-glass" role="status" aria-label="Datenlage">
      <span title={COUNTRY_PROFILES[location.country].stackLabel}>
        {COUNTRY_PROFILES[location.country].name} · {COUNTRY_PROFILES[location.country].stackLabel}
      </span>
      {LAYER_OPTIONS.filter(o => active.has(o.key)).map(o => {
        const s = statuses[o.key];
        const st = s.ok ? statusStamp(s.ok) : null;
        return (
          <span
            key={o.key}
            className={s.err ? 'err' : st?.stale ? 'stale' : ''}
            title={s.err ?? (st?.stale ? `Dieser Datensatz ist ungewöhnlich alt (${ageText(clockMs - (s.ok!.ref?.atMs ?? clockMs))}).` : undefined)}
          >
            {s.err
              ? `${o.label}: ${s.err}`
              : s.ok && st
                ? `${st.stale ? '⚠ ' : ''}${o.label} · ${s.ok.model.toUpperCase()} · ${st.text}`
                : `${o.label} wird geladen…`}
          </span>
        );
      })}
      {/* V-20: Zustand des Warm-Manifests — sichtbar, wenn der Schnellzugriff nicht greift. */}
      {manifestNote && <span className="mdk-manifest-note" title={manifestNote.title}>{manifestNote.text}</span>}
    </div>
  );

  const modelLibrary = (
    <Suspense fallback={null}>
      <ModelLibraryOverlay
        state={modelSource}
        onClose={() => { setModelsOpen(false); if (isMobileMap) setMobileTab('karte'); }}
        onSelectModel={onSelectModel}
        onClearCountryModel={onClearCountryModel}
        onToggleRadar={onToggleRadar}
      />
    </Suspense>
  );

  return (
    <div
      className={`mdk-root${suspended ? ' mdk-suspended' : ''}${wk ? ' wk-on' : ''}`}
      style={{ '--mdk-bar-h': '64px' } as React.CSSProperties}
      inert={suspended || undefined}
      aria-hidden={suspended || undefined}
    >
      {!suspended && !embedded && !profile && <AppLoader cover {...pageCover} />}
      {/* ---- Topbar (Desktop/Tablet) ---------------------------------------- */}
      {!isMobileMap && (
        <header className="mdk-topbar">
          <button type="button" className="mdk-brand" onClick={onBack} aria-label="Zur Startseite">
            <img className="mdk-brand-mark" src="/buscosun-mark.svg" width={26} height={26} alt="" />
            <span className="mdk-brand-name">buscosun</span>
          </button>
          {onOpenDashboard && <ViewToggle active="karte" onSelect={(v) => { if (v === 'dashboard') onOpenDashboard(); }} />}
          <span className="mdk-topdiv" aria-hidden="true" />
          <DeckSearch placeholder={overview ? 'Deutschland · Österreich · Schweiz' : location.name} onSelect={onDeckSearchSelect} />
          {MODEL_SWITCHER_VISIBLE && (
            <div className="mdk-countries" role="tablist" aria-label="Land (Modellwahl)">
              {(['DE', 'AT', 'CH'] as Country[]).map(c => (
                <button
                  key={c}
                  type="button"
                  role="tab"
                  aria-selected={modelSource.country === c}
                  className={modelSource.country === c ? 'is-active' : ''}
                  onClick={() => onSelectCountry(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          <div className="mdk-topright">
            <span className="mdk-live">
              <span className="mdk-live-dot" aria-hidden="true"><span /><span /></span>
              <span className="mdk-live-text">LIVE</span>
            </span>
            <div className="mdk-clock" aria-hidden="true">
              <div className="mdk-clock-time">{clockTime}</div>
              <div className="mdk-clock-date">{clockDate}</div>
            </div>
            <ShareButton className="mdk-share" />
          </div>
        </header>
      )}

      <div className="mdk-body">
        {/* ---- Ink-Icon-Rail ------------------------------------------------ */}
        {!isMobileMap && (
          /* Vollständige Werkzeug-Rail wie in allen anderen Decks (eine Quelle:
             nav/featureRail). Die Kartenseite hatte bisher nur 4 der 9
             Werkzeuge; der kartenspezifische Modellseiten-Knopf bleibt als
             `extra` erhalten. */
          <FeatureRail
            active="map2d"
            onOpenFeature={(id) => onOpenFeature?.(id)}
            onHome={() => onBack?.()}
            navClass="mdk-rail"
            btnClass="mdk-rail-btn"
            activeClass="is-active"
            homeBtnClass="mdk-rail-btn mdk-rail-bottom"
            extra={MODEL_SWITCHER_VISIBLE ? (
              <button type="button" className="mdk-rail-btn" onClick={openModels} title="Modellseite — Wettermodelle & Wirkungsbereiche" aria-label="Modellseite — Wettermodelle & Wirkungsbereiche">
                <IcoGlobe />
              </button>
            ) : undefined}
          />
        )}

        {/* ---- Layer-Dock --------------------------------------------------- */}
        {!isMobileMap && !wk && (
          <aside className="mdk-dock" aria-label="Wetterlayer">
            <div className="mdk-dock-head">
              <span className="mdk-eyebrow">Wetterlayer</span>
              <span className="mdk-dock-count">{active.size} aktiv</span>
            </div>
            {DECK_GROUPS.map(g => (
              <div key={g.title} className="mdk-group" data-accent={g.accent}>
                <div className="mdk-group-head">{g.title}</div>
                <div className="mdk-layers">
                  {g.layers.map(l => (l.key === 'wind' && active.has('wind')
                    ? <Fragment key={l.key}>{layerRowDeck(l.key, l.accent ?? g.accent, l.sub, false)}{windSeg}</Fragment>
                    : layerRowDeck(l.key, l.accent ?? g.accent, l.sub, false)))}
                  {g.layers.some(l => l.key === 'sat') && active.has('sat') && satSeg}
                  {g.layers.some(l => l.key === 'snow') && active.has('snow') && snowSeg}
                  {g.layers.some(l => l.key === 'hail') && active.has('hail') && hailSeg}
                </div>
              </div>
            ))}
            {layerTip && (
              <div
                className="mdk-layer-tip"
                role="tooltip"
                style={{ top: layerTip.top, bottom: layerTip.bottom, left: layerTip.left }}
              >
                <article className="mdk-ro-lcard" data-accent={LAYER_ACCENT.get(layerTip.key) ?? 'steel'}>
                  {layerCardBody(layerTip.key)}
                </article>
              </div>
            )}
          </aside>
        )}

        {/* ---- Karten-Bühne (dunkles Feld) ---------------------------------- */}
        <main className="mdk-stage msl-host">
          <div ref={containerRef} className="map-container" />
          <MapSourcesTile title="Quellen der Wetterkarte" groups={sourceGroups} ready={pageShown} />
          {!profile && !embedded && !suspended && (
            <MapGestureHint map={hintMap} feature="wetterkarte" subject="weather" accent="#3A6FA8" always enabled={!wk && (!isMobileMap || mobileTab === 'karte')} mobileLayout={isMobileMap} />
          )}

          {!isMobileMap && !wk && (
            <>
              {MODEL_SWITCHER_VISIBLE && (
                <button type="button" className="mdk-source-pill mdk-glass" onClick={openModels} title={isNativeActive ? nativeComposition(modelSource.country) : `${activeModelName} — Modellseite öffnen`}>
                  <span className="mdk-src-dot" aria-hidden="true" />
                  <span className="mdk-src-label">Modell · {activeModelName}</span>
                  <span className="mdk-src-meta">{modelMetaLine}</span>
                  {fusionError && activeEntry?.engineGridded && (
                    <span className="mdk-src-warn">⚠ Quelle offline — rendert nativ</span>
                  )}
                  <span className="mdk-src-cta">wählen →</span>
                </button>
              )}
              <div className="mdk-zoom mdk-glass">
                <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Hineinzoomen"><IcoPlus /></button>
                <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Herauszoomen"><IcoMinus /></button>
              </div>
              {/* Datenlage-Chip stört, sobald ein Layer läuft (Jan 13.10.) — bleibt im Code, rendert nur ohne aktiven Layer. */}
              {active.size === 0 && statusChip}
              {timeDeck}
            </>
          )}

          {/* Erklärkarten liegen nur noch MOBIL über der Karte — auf Desktop/Tablet
              stehen sie in der Readout-Spalte (Phase KD-R). */}
          {isMobileMap && !wk && mobileTab === 'karte' && legendsBlock}
          {wkShell}

          {/* Mobile: schwebender Kopf (Suche + Land) + Modell-Pille */}
          {isMobileMap && (
            <>
              <div className="mdk-m-topfloat">
                <button type="button" className="mdk-m-brand" aria-label="Zur Startseite" onClick={onBack}>
                  <img src="/buscosun-mark.svg" width={22} height={22} alt="" />
                </button>
                <DeckSearch placeholder={overview ? 'Ort suchen …' : location.name} onSelect={onDeckSearchSelect} compact />
                {MODEL_SWITCHER_VISIBLE && (
                  <div style={{ position: 'relative', flex: '0 0 auto' }}>
                    <button
                      type="button"
                      className="mdk-m-country"
                      aria-haspopup="menu"
                      aria-expanded={countryMenuOpen}
                      aria-label="Land für die Modellwahl"
                      onClick={() => setCountryMenuOpen(o => !o)}
                    >
                      {modelSource.country}
                    </button>
                    {countryMenuOpen && (
                      <div className="mdk-m-country-menu" role="menu">
                        {(['DE', 'AT', 'CH'] as Country[]).map(c => (
                          <button
                            key={c}
                            type="button"
                            role="menuitemradio"
                            aria-checked={modelSource.country === c}
                            className={modelSource.country === c ? 'is-active' : ''}
                            onClick={() => { onSelectCountry(c); setCountryMenuOpen(false); }}
                          >
                            {COUNTRY_PROFILES[c].name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {wk && mobileViewToggle && (
                  <button type="button" className="mdk-m-dash" aria-label="Dashboard" title="Dashboard" onClick={() => onOpenDashboard?.()}>
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" /></svg>
                  </button>
                )}
                <ShareButton className="mdk-m-share" compact />
              </div>
              {MODEL_SWITCHER_VISIBLE && mobileTab === 'karte' && (
                <button type="button" className="mdk-m-modelpill mdk-glass" onClick={() => setMobileTab('modelle')}>
                  <span className="mdk-src-dot" aria-hidden="true" />
                  <span className="mdk-src-label">Modell · {activeModelName}</span>
                  <span className="mdk-src-cta">wählen →</span>
                </button>
              )}
            </>
          )}
        </main>

        {/* ---- Rechtes Panel (Desktop/Tablet): Punktforecast + 7 Tage
             (Modellkarte, Testmodus- und Übersichts-Hinweis auf Jans Wunsch entfernt,
             2026-07-29 — die Modellwahl bleibt über die Quellen-Pille bzw. den
             „Modelle"-Link erreichbar). Die Spalte selbst bleibt immer stehen —
             ohne gewählten Ort bzw. im Testmodus „Nur-Jetzt" nur ohne Inhalt. */}
        {!isMobileMap && !wk && (
          <aside className="mdk-readout">
            {/* Layer-Beschreibungen zuerst: sie reagieren unmittelbar auf das
                Schalten im Dock. Der Punktforecast darunter bleibt unverändert
                an seinem Platz (Phase KD-R, audit/karten-readout.md). */}
            {layerReadout}
            {!overview && !START_NOW_ONLY && (
              <>
                <div className="mdk-ro-section-head">
                  <span className="mdk-eyebrow">Punktforecast</span>
                  <span className="mdk-ro-live"><i aria-hidden="true" />LIVE</span>
                </div>
                <PointForecastPanel
                  lat={location.lat}
                  lng={location.lon}
                  country={location.country}
                  locationLabel={location.name}
                  sourceMode={resolvePointSource(modelSource)}
                />

                <div className="mdk-ro-section-head">
                  <span className="mdk-eyebrow">7-Tage-Forecast</span>
                  {MODEL_SWITCHER_VISIBLE && (
                    <button type="button" className="mdk-ro-modelle-link" onClick={openModels}>
                      Modelle <IcoArrowRight size={12} />
                    </button>
                  )}
                </div>
                <SevenDayForecast lat={location.lat} lon={location.lon} variant="panel" />
                <div className="sdf-legend mdk-ro-sdf-legend">
                  <span className="sdf-legend-label">Legende</span>
                  <span className="sdf-legend-item">kühl <span className="sdf-legend-ramp" aria-hidden="true" /> warm</span>
                  <span className="sdf-legend-item"><b className="sdf-legend-pct">%</b> Regenrisiko</span>
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {/* ---- Mobile: Bottom-Sheet · Screens · Sticky-Bottom-Bar -------------- */}
      {isMobileMap && !wk && (
        <>
          {mobileTab === 'karte' && !overview && !START_NOW_ONLY && (
            <>
              <div
                className={`mdk-sheet-scrim${sheetSnap === 'full' ? ' is-full' : ''}`}
                onClick={sheetSnap === 'full' ? () => setSheetSnap('half') : undefined}
              />
              <aside
                className={`mdk-sheet is-${sheetSnap}`}
                role="dialog"
                aria-modal={sheetSnap === 'full'}
                aria-label="Punktforecast"
              >
                <div className="mdk-sheet-grabzone" onPointerDown={onSheetGrabPointerDown}>
                  <div className="mdk-sheet-grab" aria-hidden="true" />
                  <div className="mdk-sheet-head">
                    <span className="mdk-sheet-title">{location.name}</span>
                    <span className="mdk-ro-live"><i aria-hidden="true" />LIVE</span>
                  </div>
                  <div className="mdk-sheet-sub">Punktforecast</div>
                </div>
                <div className="mdk-sheet-body">
                  <PointForecastPanel
                    lat={location.lat}
                    lng={location.lon}
                    country={location.country}
                    locationLabel={location.name}
                    sourceMode={resolvePointSource(modelSource)}
                    view={pfcView}
                    onViewChange={setPfcView}
                  />
                </div>
                {timeDeck}
              </aside>
            </>
          )}
          {mobileTab === 'karte' && (overview || START_NOW_ONLY) && timeDeck && (
            <div className="mdk-m-timesolo">{timeDeck}</div>
          )}

          {mobileTab === 'layer' && (
            <div className="mdk-screen" aria-label="Wetterlayer">
              <div className="mdk-screen-head mdk-screen-head-layer">
                <button type="button" className="mdk-m-brand" aria-label="Zur Startseite" onClick={onBack}>
                  <img src="/buscosun-mark.svg" width={22} height={22} alt="" />
                </button>
                <div className="mdk-screen-head-title">
                  <span className="mdk-eyebrow">Karte · Layer</span>
                  <h1>Wetterlayer</h1>
                </div>
                <span className="mdk-screen-chip">{active.size} aktiv</span>
                <ShareButton className="mdk-m-share" compact />
              </div>
              <div className="mdk-screen-body">
                {DECK_GROUPS.map(g => (
                  <div key={g.title} data-accent={g.accent}>
                    <div className="mdk-m-group-head">{g.title}</div>
                    <div className="mdk-m-layers">
                      {g.layers.map(l => (
                        <Fragment key={l.key}>
                          {layerRowDeck(l.key, l.accent ?? g.accent, l.sub, true)}                          {l.key === 'wind' && active.has('wind') && <div className="mdk-m-sub" data-accent="sage">{windSeg}</div>}
                          {(lcardOverride.get(l.key) ?? active.has(l.key)) && (
                            <article className={`mdk-ro-lcard mdk-m-lcard${active.has(l.key) ? '' : ' is-preview'}`} data-accent={LAYER_ACCENT.get(l.key) ?? 'steel'}>{layerCardBody(l.key)}</article>
                          )}
                        </Fragment>
                      ))}
                      {g.layers.some(l => l.key === 'sat') && active.has('sat') && (
                        <div className="mdk-m-sub" data-accent="slate">{satSeg}</div>
                      )}
                      {g.layers.some(l => l.key === 'snow') && active.has('snow') && (
                        <div className="mdk-m-sub" data-accent="steel">{snowSeg}</div>
                      )}
                      {g.layers.some(l => l.key === 'hail') && active.has('hail') && (
                        <div className="mdk-m-sub" data-accent="violet">{hailSeg}</div>
                      )}
                    </div>
                  </div>
                ))}
                {/* V-20: auf Mobil ist die Statuspille ausgeblendet (mapDeck.css) —
                    der Manifest-Hinweis gehört trotzdem sichtbar. */}
                {manifestNote && (
                  <p className="mdk-manifest-note mdk-manifest-note-m" title={manifestNote.title}>{manifestNote.text}</p>
                )}
              </div>
            </div>
          )}

          {mobileTab === 'forecast' && (
            <div className="mdk-screen" aria-label="7-Tage-Forecast">
              <div className="mdk-screen-head">
                <div>
                  <span className="mdk-eyebrow">{overview ? '7 Tage · DACH' : location.name}</span>
                  <h1>7-Tage-Forecast</h1>
                </div>
                {MODEL_SWITCHER_VISIBLE && (
                  <button type="button" className="mdk-screen-chip mdk-screen-chip-btn" onClick={() => setMobileTab('modelle')}>
                    Modelle →
                  </button>
                )}
              </div>
              <div className="mdk-screen-body">
                {overview || START_NOW_ONLY ? (
                  <div className="mdk-ro-note">
                    {START_NOW_ONLY
                      ? 'Testmodus „Nur-Jetzt" (?startnow=0 zum Abschalten): Slider jetzt … +2 h, Forecast lädt nach Bedarf (nur aktive Layer) — kein 7-Tage-Forecast.'
                      : 'Kein Ort gewählt. Über die Suche auf der Karte einen Ort wählen — dann erscheint hier der 7-Tage-Forecast.'}
                  </div>
                ) : (
                  <SevenDayForecast lat={location.lat} lon={location.lon} variant="screen" />
                )}
              </div>
            </div>
          )}

          {MODEL_SWITCHER_VISIBLE && mobileTab === 'modelle' && modelLibrary}

          <nav className="mdk-bar" aria-label="Kartenseite">
            {mobileViewToggle && (
              <button type="button" className="mdk-bar-btn" onClick={() => onOpenDashboard?.()}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3.5" y="3.5" width="7" height="9" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
                  <rect x="13.5" y="3.5" width="7" height="5" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
                  <rect x="13.5" y="11.5" width="7" height="9" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
                  <rect x="3.5" y="15.5" width="7" height="5" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
                </svg>
                <span>Dashboard</span>
              </button>
            )}
            {([
              { key: 'karte', label: 'Karte', ico: <IcoLayers size={22} /> },
              { key: 'nowcast', label: 'Nowcast', ico: <IcoGauge /> },
              { key: 'layer', label: 'Layer', ico: <IcoRows /> },
              { key: 'forecast', label: 'Forecast', ico: <IcoTrend size={22} /> },
              { key: 'modelle', label: 'Modelle', ico: <IcoGlobe size={22} /> },
            ] as const).filter(t => (MODEL_SWITCHER_VISIBLE || t.key !== 'modelle') && t.key !== 'nowcast' && t.key !== 'forecast' /* Jan 27.10.: Nowcast + Forecast aus der Leiste (Radar: Layer „Niederschlag", Regenradar-Seite) */).map(t => (
              <button
                key={t.key}
                type="button"
                className={`mdk-bar-btn${t.key !== 'nowcast' && mobileTab === t.key ? ' is-active' : ''}`}
                aria-current={t.key !== 'nowcast' && mobileTab === t.key ? 'page' : undefined}
                onClick={() => { if (t.key === 'nowcast') onOpenFeature?.('nowcast'); else setMobileTab(t.key); }}
              >
                {t.ico}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>
        </>
      )}

      {/* Modellseite als Desktop-/Tablet-Overlay */}
      {MODEL_SWITCHER_VISIBLE && modelsOpen && !isMobileMap && modelLibrary}

    </div>
  );
}

/** Which additions a map of the new surface can carry (the stations measure only what these three show). */
const wkAddFits = (k: WkAdd, id: WkId | null): boolean => (id === 'welt' ? false : k === 'stations' ? id === 'temp' || id === 'rain' || id === 'w10' : true);
/** Strongest first (CAP order), for "Höchste Stufe". */
const WK_SEVERITY: readonly string[] = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'];
/** `CELLS_SEVERITY_COLOR` in words. */
const WK_CELL_COLORS: readonly (readonly [color: string, label: string])[] = [['#c9a227', 'schwach'], ['#e08a2e', 'mäßig'], ['#c9522e', 'kräftig'], ['#8f2140', 'sehr kräftig']];
const WK_CELL_LEGEND: WkLegend = { title: 'Gewitter', items: [...WK_CELL_COLORS].reverse().map(([color, label]) => ({ color, label })) };

/** Schnellzugriff Label/Title je LayerKey (Dock + mobiler Layer-Screen). */
const LAYER_BY_KEY = new Map(LAYER_OPTIONS.map(o => [o.key, o]));

/** Gruppierung + Akzentfarben des Layer-Docks (Vorlage references/*-karte.png).
 *  Deckt ALLE zwölf LayerKeys ab — Funktionserhalt vor Vorlagen-Auslassung. */
const DECK_GROUPS: {
  title: string;
  accent: 'steel' | 'sage' | 'terracotta' | 'violet';
  layers: { key: LayerKey; sub?: string; accent?: 'steel' | 'sage' | 'terracotta' | 'violet' | 'amber' | 'slate' }[];
}[] = [
  // Amtliche Warnungen stehen bewusst GANZ OBEN und allein: Es ist der einzige
  // Layer, der ein amtliches Warnprodukt IST — alle übrigen (Gewitter, Hagel,
  // Rotation, Zellbahnen) verweisen in ihren Texten darauf. Die Trennung
  // verhindert, dass er wie ein weiteres Modellprodukt gelesen wird.
  {
    title: 'Amtliche Warnungen', accent: 'terracotta',
    layers: [
      { key: 'warnings', sub: 'DWD · landkreisgenau', accent: 'terracotta' },
    ],
  },
  {
    title: 'Niederschlag', accent: 'steel',
    layers: [
      { key: 'nowcast', sub: 'jetzt–2 h · Radar/Nowcast' },
      // Gewitterpotenzial (Feature F1): fusionierter CAPE×CIN×LPI-Index, flächige
      // Vorwarnung 0–12 h VOR dem ersten Radarecho — thematisch Konvektion.
      { key: 'thunder', sub: 'Potenzial · 0–12 h', accent: 'amber' },
      // Zellbahnen (Phase Z1, E3): amtliche KONRAD3D-Objekte — erkannte Zelle,
      // amtliche Zugspur, amtlicher Unsicherheits-Trichter. Steht bewusst neben
      // „Gewitter" (Modell-Potenzial) — hier ist es gemessen + amtlich verfolgt.
      { key: 'cells', sub: 'DWD-Zugspur · +60 min', accent: 'terracotta' },
      // Hagel (Phase HA1): amtliche Radarprodukte, je Land verschieden —
      // CH MESHS/POH (Korngröße/Wahrscheinlichkeit), DE KONRAD3D-Hagelzellen,
      // AT ohne offene Quelle. Steht neben Gewitter/Zellbahnen (Konvektion).
      { key: 'hail', sub: 'Korngröße · Hagelzellen', accent: 'violet' },
      // Rotationspotenzial (Feature F5, Experten): geglättete Modell-VERDACHTSflächen
      // für rotierende Aufwinde/Superzellen (uh_max×sdi_2) — Nischensignal, kein
      // Warnersatz (§0). Thematisch Konvektion, direkt neben „Gewitter".
      { key: 'rotation', sub: 'Experten · Verdacht', accent: 'violet' },
      // Schnee (Feature F4): Schneemenge als Fläche (Decke h_snow / Neuschnee snow_gsp),
      // Modus im Layer umschaltbar — NICHT die Schneegrenzen-Linie („Schneegrenze").
      { key: 'snow', sub: 'Menge · cm', accent: 'steel' },
      // Jans Vorgabe (2026-07-23): erstmal aus dem Panel ausgeblendet — Funktion/
      // Effekte bleiben erhalten, nur die Toggles sind ausgeblendet. Zum Wieder-
      // Einblenden diese Zeilen einkommentieren.
      // { key: 'flownowcast', sub: 'Optical Flow · 0–60 min' },
      // { key: 'poprob', sub: 'Flow-Ensemble · %' },
      // { key: 'snowline', sub: 'Regen ↔ Schnee' },
    ],
  },
  {
    title: 'Wind & Böen', accent: 'sage',
    layers: [
      { key: 'wind', sub: 'Pfeile · Partikel' },
      { key: 'gust', sub: 'Spitzenböen 24 h' },
    ],
  },
  {
    title: 'Temperatur & Himmel', accent: 'terracotta',
    layers: [
      { key: 'temp', sub: 'höhenkorrigiert' },
      // Jans Vorgabe (2026-07-23): erstmal ausgeblendet (Funktion bleibt).
      // { key: 'clouds', sub: 'tief · mittel · hoch', accent: 'slate' },
      { key: 'sat', sub: 'Meteosat', accent: 'slate' },
    ],
  },
  {
    title: 'Punkte & Vertrauen', accent: 'violet',
    layers: [
      { key: 'lightning', sub: 'letzte 5 min', accent: 'amber' },
      // Blitz-Vorhersage (Feature F2): ICON-D2 lpi_max, Blitz-RISIKO 0–12 h in die
      // Zukunft — direkt neben „Blitze" (Messung), bewusst getrennt beschriftet.
      { key: 'lightningfc', sub: 'Prognose · 0–12 h', accent: 'violet' },
      { key: 'stations', sub: 'Live-Messwerte' },
      // Jans Vorgabe (2026-07-23): erstmal ausgeblendet (Funktion bleibt).
      // { key: 'confidence', sub: 'Vertrauens-Schleier', accent: 'slate' },
    ],
  },
];

/** Akzentfarbe je Layer, wie im Dock — die Readout-Karte erbt sie über
 *  `data-accent`, damit Dock-Zeile und Beschreibung farblich zusammengehören. */
const LAYER_ACCENT = new Map<LayerKey, string>(
  DECK_GROUPS.flatMap(g => g.layers.map(l => [l.key, l.accent ?? g.accent] as [LayerKey, string])),
);

/** Reihenfolge der Beschreibungs-Karten in der Readout-Spalte: erst exakt die
 *  Dock-Reihenfolge, danach die nicht gedockten Layer (nur per `#m=`-Permalink
 *  aktivierbar) in `LAYER_OPTIONS`-Reihenfolge — so bleiben auch sie erklärt. */
const READOUT_ORDER: LayerKey[] = (() => {
  const docked = DECK_GROUPS.flatMap(g => g.layers.map(l => l.key));
  return [...docked, ...LAYER_OPTIONS.map(o => o.key).filter(k => !docked.includes(k))];
})();

/** Zoom of a search hit without an extent, and the closest zoom for one with an extent (town level). */
const SEARCH_PLACE_ZOOM = 10;

/** Ortssuche im Deck-Kopf (Desktop-Topbar + mobiler Float) — geocodeDACH,
 *  Enter sucht, Auswahl setzt die Karten-Location (App.tsx). ⌘K fokussiert. */
function DeckSearch({ placeholder, onSelect, compact = false }: {
  placeholder: string;
  onSelect?: (l: Location) => void;
  compact?: boolean;
}) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Location[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const acRef = useRef<AbortController | null>(null);
  useLocationSuggest(q, setHits);
  const sheet = useSearchSheet();   // phone / tablet: full-screen search page instead of the inline dropdown

  useEffect(() => {
    if (compact) return;
    const kd = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', kd);
    return () => document.removeEventListener('keydown', kd);
  }, [compact]);

  const reset = () => { setHits([]); setErr(null); };

  async function run() {
    const query = q.trim();
    if (!query) return;
    acRef.current?.abort();
    const ac = new AbortController();
    acRef.current = ac;
    setBusy(true);
    reset();
    try {
      const found = await geocodeDACH(query, ac.signal);
      if (ac.signal.aborted) return;
      if (found.length === 0) setErr('Keine Ergebnisse in DE · AT · CH.');
      else if (found.length === 1 && onSelect) { onSelect(found[0]); setQ(''); }
      else setHits(found);
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return;
      setErr(e instanceof Error ? e.message : 'Suche fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mdk-search">
      <div className="mdk-search-box">
        <IcoSearch />
        <input
          ref={inputRef}
          className="mdk-search-input"
          type="text"
          value={q}
          placeholder={placeholder}
          aria-label="Ort suchen"
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); void run(); }
            if (e.key === 'Escape') { setQ(''); reset(); }
          }}
          onFocus={sheet.openSheet}
          disabled={busy}
        />
        {compact
          ? <span className="mdk-m-live-dot" aria-hidden="true" />
          : <span className="mdk-kbd" aria-hidden="true">⌘K</span>}
      </div>
      {sheet.open && (
        <LocationSearchSheet
          inputRef={sheet.inputRef} onClose={sheet.close} placeholder="Stadt, Adresse oder PLZ …"
          accent="var(--mdk-accent, #3A6FA8)"
          onPick={(l) => { sheet.close(); setQ(''); reset(); onSelect?.(l); }}
        />
      )}
      {(hits.length > 0 || err) && (
        <div className="mdk-search-drop" role="listbox" aria-label="Suchergebnisse">
          {err && <div className="mdk-search-err">⚠ {err}</div>}
          {hits.map(h => (
            <button
              key={`${h.lat},${h.lon}`}
              type="button"
              className="mdk-search-hit"
              role="option"
              aria-selected="false"
              onClick={() => { onSelect?.(h); setQ(''); reset(); }}
            >
              <span className="mdk-search-hit-cc">{h.country}</span>
              {h.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
