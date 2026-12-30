/**
 * Per-Sample-Wetter-Anreicherung — der Integrations-Schritt, der Tier-A
 * (Punkt-Forecast + Radar-Nowcast + Warnungen) zu einem einzigen Aufruf
 * verheiratet.
 *
 * Pipeline:
 *   1. **Cluster**: Samples gruppieren — räumlich (greedy bucketing, ~10 km
 *      Radius) UND nach Höhenband (~300 m). Ein pointForecast-Call pro Cluster.
 *      Die Höhen-Bänderung ist entscheidend in alpinem Gelände: ein einzelner
 *      Cluster, der 1000 m Höhe überspannt, würde sonst an EINER Höhe abgefragt
 *      und der Rest linear re-lapst — was den echten, höhenaufgelösten Quellen-
 *      Blend von getPointForecast nicht reproduziert (Talwerte liefen so bis zu
 *      4 °C zu kalt). Mit Bändern bleibt die Abfragehöhe nah an den Samples.
 *   2. **Land** pro Cluster bestimmen (Repräsentanten-Punkt → pickCountry).
 *   3. **Vorab-Loader** pro eindeutigem Land:
 *        – `createRadarNowcastSampler(country)`
 *        – `createWarningChecker(country)`
 *   4. **Parallele pointForecast-Calls** mit Semaphore (max 4) pro Cluster.
 *      Pro Cluster: hours so dimensioniert, dass die größte Sample-ETA noch
 *      passt; Horizont-Überschreitung wird per Flag markiert, nicht silently
 *      Null gesetzt.
 *   5. **Per Sample**: Stunden-Bracket im Cluster-Forecast finden + linear
 *      interpolieren (Wind-Dir auf kürzestem Bogen, Precip "hour-bin"-aligned
 *      ohne Lerp). Radar überschreibt precip im Nowcast-Horizont. Warnungen
 *      per check(lat, lon, eta).
 *   6. **Failure-Isolation**: Cluster-Fehler markiert die zugehörigen Samples
 *      mit `validityFlag='fusion_failed'`, die Tour läuft weiter.
 *
 * Output: Samples mit befülltem `weather` plus eine Meta-Statistik der Calls.
 */

import { getFusionForecast } from './fusionForecast';
import { fusionSourceOf, fusionVersionOfNotes, type FusionSource } from './fusion/fusionRelease';
import { createRadarNowcastSampler, type RadarNowcastSampler } from './radarNowcast';
import { createWarningChecker, type WarningChecker } from './warningsCrossCheck';
import { classifyPrecipitation, type PrecipitationType } from './precipType';
import { apparentTemperatureC } from './apparentTemperature';
import { uvClearSky } from './uvClearSky';
import { detectFoehn } from './foehnDetector';
import { sampleFusionAt } from './sampleFusion';
import {
  pickCountry, radiusForTerrain, clusterSamples, clusterRepIndex, windElevationFactor,
  DEFAULT_ELEV_BAND_M,
} from './clustering';
import type { Country } from '../types';
import type { Terrain } from '../route/tourTrack';
import type { PointForecast, PointForecastHour, SampleWeather } from './types';
import type { SampleETA } from '../route/tourTiming';

const DEFAULT_CONCURRENCY = 4;
const HOUR_MS = 3_600_000;
/** Standard-Lapse-Rate (°C/m) als Fallback, wenn der Forecast keine liefert. */
const STD_LAPSE_PER_M = 0.0065;

/**
 * Radar-Vorlauf, wie er fuer dieses Land tatsaechlich geladen wurde. Traegt den
 * Satz "Radar-Nowcast bis HH:MM, danach Modell" (audit/route-3d.md B9) — die
 * drei Laender haben verschiedene Horizonte, CH hat gar keinen (ein Snapshot).
 */
export interface RadarHorizon {
  country: Country;
  source: 'radolan_rv' | 'inca_grid' | 'meteoswiss_rzc';
  frameCount: number;
  validFromMs: number;
  validUntilMs: number;
}

/**
 * Bewertung EINER alternativen Startzeit. Entsteht nur, wenn `startOffsetsMin`
 * gesetzt ist, und ausschliesslich HIER — denn nur waehrend der Anreicherung
 * sind die Cluster-Forecasts und der Radar-Sampler am Leben (B11). Ausserhalb
 * kostete dieselbe Frage einen kompletten zweiten Satz Punktabfragen.
 *
 * Die Fahrzeiten bleiben dabei fest: alle ETAs wandern um denselben Betrag
 * (B12). Das ist eine Naeherung, weil der Wind das Tempo beeinflusst — sie
 * traegt eine Empfehlung, keine Zusage, und "Startzeit uebernehmen" rechnet
 * anschliessend echt neu.
 */
export interface StartWindowEntry {
  /** Verschiebung gegenueber der aktuellen Startzeit (min, negativ = frueher). */
  offsetMin: number;
  /** Minuten der Tour mit Niederschlag ueber der Nass-Schwelle. */
  wetMin: number;
  /** Hoechste Rate entlang der Tour (mm/h). */
  peakMmH: number;
  /** Summe ueber die Tour (mm). */
  totalMm: number;
  /**
   * Hoechste Boee entlang der Tour (m/s), **hoehenkorrigiert wie der
   * Hauptweg** (`correctForElevation`) — damit vergleichbar UND als absolute
   * Zahl belastbar. Vor 1c stand hier der unkorrigierte Ankerwert; ein
   * Grenzwert-Vergleich haette dann eine andere Zahl benutzt als die
   * Abschnittsliste fuer denselben Ort (audit/route-3d.md §17.3 C4).
   */
  peakGustMps: number;
  /** Hoechster Mittelwind entlang der Tour (m/s), ebenso hoehenkorrigiert. */
  peakWindMps: number;
  /**
   * Tiefste gefuehlte Temperatur entlang der Tour (Grad C) — null, wenn sie
   * an keinem Sample bestimmbar war.
   */
  minApparentC: number | null;
  /** Anteil der Werte, die aus dem Radar kamen (0..1). */
  radarShare: number;
  /**
   * Anteil der Samples, fuer die ueberhaupt ein Wert vorlag (0..1). Am Ende
   * langer Touren reicht der Forecast-Horizont nicht immer bis zur
   * verschobenen ETA — dann fehlt der Wert, statt 0 zu sein.
   */
  coverage: number;
  /** Genug Abdeckung, um mit anderen Startzeiten verglichen zu werden. */
  complete: boolean;
}

/**
 * Ab dieser Abdeckung ist ein Eintrag vergleichbar. Ein einzelnes fehlendes
 * Sample am Tourende darf die Frage „waere spaeter besser?" nicht kippen —
 * im Browser gesehen: eine 9-h-Tour lieferte gar keine Empfehlung mehr, weil
 * der letzte Punkt aus dem Horizont fiel.
 */
export const START_COVERAGE_MIN = 0.9;

export interface EnrichmentMeta {
  clusterCount: number;
  pointForecastCalls: number;
  pointForecastFailed: number;
  radarOverrides: number;
  warningHits: number;
  beyondHorizonCount: number;
  /** Anzahl Samples, deren Temperatur per Lapse-Rate auf die Sample-Höhe korrigiert wurde. */
  elevationCorrected: number;
  /** Anzahl Samples mit per Klarhimmel-Modell geschätztem UV-Index (AT/CH, DE-Lücken). */
  uvEstimated: number;
  /** Länder, die entlang der Route abgefragt wurden (für Abdeckungs-Hinweise). */
  countries: Country[];
  /** Welcher Weg die Punktvorhersagen geliefert hat (buscosun Fusion / Live-Rückfall) — für die Quellenzeile (V-FR-10). */
  pointSource: FusionSource | null;
  /**
   * Phase TE (E-TE-3): Stand von buscosun Fusion je Cluster (Index = `SampleWeather.cellId`), gelesen aus der
   * Stufen-Notiz der Vorhersage; `null` = Live-Rückfall oder keine Vorhersage. Nur Durchreichung.
   */
  clusterFusion: Array<number | null>;
  /**
   * Strukturelle Variablen-Abdeckung — unabhängig vom Fetch-Erfolg. Trennt
   * „Datenlücke" (Quelle ausgefallen) von „im Land gar nicht verfügbar":
   *   – snowLine: nur AROME (AT/CH) liefert eine Schneefallgrenze.
   *   – uvIndex:  nur die DWD-UV-Quelle (DE) liefert einen UV-Index.
   */
  coverage: { snowLine: boolean; uvIndex: boolean };
  /** Radar-Vorlauf je abgefragtem Land — leer, wenn keiner geladen werden konnte. */
  radar: RadarHorizon[];
  /** Alternative Startzeiten — leer, wenn `startOffsetsMin` nicht gesetzt war. */
  startWindow: StartWindowEntry[];
  /** Phase TN: the tour at other absolute start times — empty unless `startTimesMs` was set. */
  startSeries: StartSeries[];
  elapsedMs: number;
}

/**
 * Phase TN: one sample of the tour at another start time. Same way as the main values (radar before model, height-corrected);
 * travel times stay fixed (B12), "take this start" computes them again.
 */
export interface StartSeriesPoint {
  temperatureC: number | null;
  apparentTempC: number | null;
  windSpeedMps: number | null;
  gustMps: number | null;
  precipitationMmH: number | null;
  precipitationType: PrecipitationType;
  cloudCoverPct: number | null;
  /** An official warning is in force at this place and time. */
  warned: boolean;
}
export interface StartSeries { startMs: number; points: StartSeriesPoint[] }

export interface EnrichmentOptions {
  signal?: AbortSignal;
  concurrency?: number;
  /** Expliziter Cluster-Radius (m). Hat Vorrang vor `terrain`. */
  clusterRadiusM?: number;
  /** Gelände der Tour — bestimmt den Cluster-Radius, wenn `clusterRadiusM` fehlt. */
  terrain?: Terrain;
  /**
   * Alternative Startzeiten (Minuten relativ zur aktuellen), die mitbewertet
   * werden sollen. Kostet **keinen zusaetzlichen Abruf**: der Horizont traegt
   * schon zwei Stunden Reserve (`neededHours` unten), und die Bewertung ist
   * reine Rechnung auf bereits geladenen Daten (audit/route-3d.md B11).
   */
  startOffsetsMin?: number[];
  /**
   * Phase TN: absolute start times to read the whole tour at (day tiles of the new view). Unlike `startOffsetsMin` this widens
   * the horizon of the point forecasts to the last of them.
   */
  startTimesMs?: number[];
  /** Phase TN: smallest horizon to ask for (h) — the wind sampler's, so both share one forecast per cluster. */
  minHours?: number;
}

/** Hauptzugang: nimmt Samples (mit ETA) entgegen, liefert sie mit weather angereichert. */
export async function enrichSampleWeather(
  samples: SampleETA[],
  opts: EnrichmentOptions = {},
): Promise<{ samples: SampleETA[]; meta: EnrichmentMeta }> {
  const t0 = performance.now();
  const concurrency = opts.concurrency ?? DEFAULT_CONCURRENCY;
  const radius = opts.clusterRadiusM ?? radiusForTerrain(opts.terrain);

  if (samples.length === 0) {
    return { samples, meta: emptyMeta(0) };
  }

  // 1) Clustern — räumlich UND nach Höhenband.
  const clusters = clusterSamples(samples, radius, DEFAULT_ELEV_BAND_M);

  // 2) Repräsentanten-Punkt + Land + ETA-Range pro Cluster.
  // Wir fragen NICHT am geometrischen Centroid ab (der auf steilem Gelände
  // abseits der Route eine fremde DEM-Höhe bekäme), sondern am REALEN Sample,
  // dessen Höhe der Cluster-Mittelhöhe am nächsten liegt — ein echter Routen-
  // punkt mit passender Höhe. So ist die von getPointForecast intern aus dem
  // DEM bestimmte Abfragehöhe nah an allen Cluster-Samples.
  const clusterMeta = clusters.map((c, idx) => {
    const repIdx = clusterRepIndex(c.sampleIndices, samples);
    const queryLat = samples[repIdx].lat;
    const queryLon = samples[repIdx].lon;
    const country = pickCountry(queryLat, queryLon);
    const maxEta = Math.max(...c.sampleIndices.map((i) => samples[i].etaMs));
    return { id: idx, country, maxEta, queryLat, queryLon, sampleIndices: c.sampleIndices };
  });

  // 3) Sampler/Checker pro Land vorab (parallel).
  const countries = Array.from(new Set(clusterMeta.map((c) => c.country)));
  const radarByCountry = new Map<Country, RadarNowcastSampler | null>();
  const warnByCountry = new Map<Country, WarningChecker>();
  await Promise.all(countries.map(async (c) => {
    const [radar] = await Promise.all([
      createRadarNowcastSampler(c, opts.signal).catch(() => null),
    ]);
    radarByCountry.set(c, radar);
    warnByCountry.set(c, createWarningChecker(c, opts.signal));
  }));

  // 4) pointForecast pro Cluster mit Bounded Concurrency.
  let pfCalls = 0;
  let pfFailed = 0;
  let beyondHorizon = 0;
  const forecasts = new Array<PointForecast | null>(clusterMeta.length);
  const horizonHrs = new Array<number>(clusterMeta.length);

  await runBounded(concurrency, clusterMeta, async (c, i) => {
    const now = Date.now();
    const lastEta = Math.max(c.maxEta, ...(opts.startTimesMs ?? []).map((t) => t + c.maxEta - samples[0].etaMs));
    const neededHours = Math.max(1, opts.minHours ?? 1, Math.ceil((lastEta - now) / HOUR_MS) + 2);
    horizonHrs[i] = neededHours;
    pfCalls++;
    try {
      forecasts[i] = await getFusionForecast({
        lat: c.queryLat, lng: c.queryLon, country: c.country,
        hours: neededHours, signal: opts.signal,
      }, 'route');
    } catch {
      pfFailed++;
      forecasts[i] = null;
    }
  });

  // The distribution arithmetic lives in the cube chunk, which these forecasts have already loaded.
  const exceed = forecasts.some((f) => f?.cube) ? (await import('./cubeSource')).exceedance : null;

  // 5) Pro Sample: Interpolation + Höhenkorrektur + Radar-Override + Warnungen.
  let radarOverrides = 0;
  let warningHits = 0;
  let elevationCorrected = 0;
  let uvEstimated = 0;
  const out: SampleETA[] = samples.map((s) => ({ ...s }));

  await Promise.all(clusterMeta.map(async (c, cIdx) => {
    const pf = forecasts[cIdx];
    const radar = radarByCountry.get(c.country) ?? null;
    const warner = warnByCountry.get(c.country)!;

    for (const sIdx of c.sampleIndices) {
      const s = out[sIdx];
      const flags: string[] = [];

      // Zeit-Interpolation aus dem pointForecast.
      let interp = pf ? interpolateForecastAt(pf, s.etaMs) : null;
      if (!pf) flags.push('fusion_failed');
      if (pf && !interp) { flags.push('beyond_horizon'); beyondHorizon++; }

      // Radar-Override.
      let precipSource: 'radar' | 'nwp' | null = interp?.precipitationMmH != null ? 'nwp' : null;
      let precipMmH = interp?.precipitationMmH ?? null;
      const radarMmH = radar?.sample(s.lat, s.lon, s.etaMs) ?? null;
      if (radarMmH != null) {
        precipMmH = radarMmH;
        precipSource = 'radar';
        radarOverrides++;
        flags.push('radar_override');
      }

      // Warnungen (Cell-Dedup-Cache macht das hier billig).
      const warnings = await warner.check(s.lat, s.lon, s.etaMs);
      if (warnings.length > 0) warningHits++;

      // Höhenkorrektur: der Cluster-Forecast gilt für die DEM-Höhe des Centroids
      // (pf.query.elevation). Temperatur, gefühlte Temperatur und Niederschlags-
      // art bringen wir auf die echte Sample-Höhe (s.ele) — entscheidend bei
      // Touren, die innerhalb eines 10-km-Clusters vom Tal auf den Grat steigen.
      const corr = correctForElevation(
        interp?.windSpeedMps ?? null,
        interp?.gustMps ?? null,
        interp?.relativeHumidityPct ?? null,
        interp?.temperatureC ?? null,
        precipMmH,
        pf?.query.elevation ?? null,
        s.ele,
        pf?.lapseRatePerM ?? STD_LAPSE_PER_M,
      );
      if (corr.corrected) { elevationCorrected++; flags.push('elevation_corrected'); }

      // UV-Fallback: liegt ein Forecast vor, aber keine gemessene UV-Quelle
      // (AT/CH bzw. DE-Lücken), schätzen wir den UV-Index per Klarhimmel-Modell
      // (Sonnenstand + Höhe + Bewölkungsdämpfung).
      const uvIndex = interp
        ? (interp.uvIndex ?? uvClearSky(s.lat, s.lon, s.etaMs, s.ele, interp.cloudCoverPct ?? null))
        : null;
      if (interp && interp.uvIndex == null && uvIndex != null && uvIndex > 0) {
        uvEstimated++;
        flags.push('uv_estimated');
      }

      if (flags.length === 0) flags.push('ok');

      const baseConf = interp?.confidence ?? {
        temperature: 0, wind: 0, gust: 0, humidity: 0, precipitation: 0, clouds: 0, snowLine: 0, uvIndex: 0,
      };

      const weather: SampleWeather = {
        temperatureC: corr.temperatureC,
        apparentTempC: corr.apparentTempC,
        windSpeedMps: corr.windSpeedMps,
        windDirectionDeg: interp?.windDirectionDeg ?? null,
        gustMps: corr.gustMps,
        relativeHumidityPct: interp?.relativeHumidityPct ?? null,
        cloudCoverPct: interp?.cloudCoverPct ?? null,
        uvIndex,
        precipitationMmH: precipMmH,
        precipitationSource: precipSource,
        // Phase schneefallgrenzen-bewusst (konsistent mit snowLineM): liegt eine
        // Schneefallgrenze vor, entscheidet die Sample-Höhe relativ zu ihr; sonst
        // greift die T-Heuristik (auf der höhenkorrigierten Temperatur).
        precipitationType: classifyPrecipitation(corr.temperatureC, precipMmH, {
          sampleElevM: s.ele,
          snowLineM: interp?.snowLineM ?? null,
        }),
        // Schneefallgrenze ist eine absolute Höhe (m ü. M.) und gilt clusterweit —
        // sie wird NICHT pro Sample höhenkorrigiert; die Sample-Höhe vergleicht
        // die UI direkt mit diesem Wert.
        snowLineM: interp?.snowLineM ?? null,
        foehn: detectFoehn({
          temperatureC: corr.temperatureC,
          windSpeedMps: corr.windSpeedMps,
          windDirectionDeg: interp?.windDirectionDeg ?? null,
          gustMps: corr.gustMps,
          relativeHumidityPct: interp?.relativeHumidityPct ?? null,
          lat: s.lat,
        }),
        warnings,
        // Lapse-Extrapolation erhöht die T-Unsicherheit: Konfidenz mit dem
        // Höhen-Abstand abschlagen (Boden 0,5), übrige Variablen unverändert.
        confidence: {
          ...baseConf,
          temperature: elevationTempConfidence(baseConf.temperature, corr.dhM),
        },
        cellId: cIdx,
        sourcesUsed: pf?.sourcesAvailable ?? [],
        isInterpolated: interp?.isInterpolated ?? false,
        validityFlags: flags,
        fusion: sampleFusionAt(pf, s.etaMs, {
          dT: corr.temperatureC != null && interp?.temperatureC != null ? corr.temperatureC - interp.temperatureC : 0,
          windFactor: corr.windFactor, dhM: corr.dhM, temperatureC: corr.temperatureC,
        }, exceed),
      };
      s.weather = weather;
    }
  }));

  // Radar-Vorlauf durchreichen: der Sampler ist gleich weg, seine Aussage nicht.
  const radarHorizons: RadarHorizon[] = [];
  for (const s of radarByCountry.values()) {
    if (s && s.meta.frameCount > 0) radarHorizons.push({ ...s.meta });
  }

  // Alternative Startzeiten — nur hier moeglich (B11).
  const startWindow = opts.startOffsetsMin?.length
    ? evaluateStartOffsets(opts.startOffsetsMin, out, clusterMeta, forecasts, radarByCountry)
    : [];
  const startSeries = opts.startTimesMs?.length
    ? await readStartSeries(opts.startTimesMs, out, clusterMeta, forecasts, radarByCountry, warnByCountry)
    : [];

  return {
    samples: out,
    meta: {
      clusterCount: clusters.length,
      pointForecastCalls: pfCalls,
      pointForecastFailed: pfFailed,
      radarOverrides,
      warningHits,
      beyondHorizonCount: beyondHorizon,
      elevationCorrected,
      uvEstimated,
      countries,
      pointSource: fusionSourceOf(forecasts),
      clusterFusion: Array.from(forecasts, (f) => fusionVersionOfForecast(f)),
      coverage: {
        snowLine: countries.some((c) => c === 'AT' || c === 'CH'),
        uvIndex: countries.includes('DE'),
      },
      radar: radarHorizons,
      startWindow,
      startSeries,
      elapsedMs: Math.round(performance.now() - t0),
    },
  };
}

/** Schwelle, ab der ein Sample als "nass" zaehlt (mm/h) — dieselbe wie in der Szene. */
const WET_MIN_MMH = 0.1;

/**
 * Standard-Kandidatenfenster fuer alternative Startzeiten: +-2 h im
 * 15-Minuten-Raster. Die Obergrenze ist kein Geschmack, sondern die Reserve,
 * die `neededHours` ohnehin holt (+2 h) — so kostet das Fenster keinen
 * zusaetzlichen Abruf (audit/route-3d.md B11).
 */
export const START_OFFSETS_MIN: number[] = (() => {
  const out: number[] = [];
  for (let m = -120; m <= 120; m += 15) out.push(m);
  return out;
})();

/**
 * Bewertet die uebergebenen Verschiebungen auf den bereits geladenen Daten.
 *
 * Zwei Klemmungen, beide fachlich:
 *   – ein Start in der Vergangenheit wird verworfen;
 *   – Samples, fuer die weder Radar noch Forecast einen Wert haben, machen den
 *     Eintrag `complete: false` — er wird dann nicht empfohlen, statt so zu tun,
 *     als waere er trocken.
 */
function evaluateStartOffsets(
  offsetsMin: number[],
  samples: SampleETA[],
  clusterMeta: Array<{ country: Country; sampleIndices: number[] }>,
  forecasts: Array<PointForecast | null>,
  radarByCountry: Map<Country, RadarNowcastSampler | null>,
): StartWindowEntry[] {
  if (samples.length === 0) return [];
  const durMin = sampleDurationsMin(samples);
  const now = Date.now();
  const startEta = samples[0].etaMs;
  const out: StartWindowEntry[] = [];

  for (const offMin of offsetsMin) {
    const shift = offMin * 60_000;
    if (startEta + shift < now - 60_000) continue;
    let wet = 0, peak = 0, total = 0, gust = 0, wind = 0, radarHits = 0, evaluated = 0, missing = 0;
    let apparent: number | null = null;

    for (let ci = 0; ci < clusterMeta.length; ci++) {
      const pf = forecasts[ci];
      const radar = radarByCountry.get(clusterMeta[ci].country) ?? null;
      for (const sIdx of clusterMeta[ci].sampleIndices) {
        const s = samples[sIdx];
        const t = s.etaMs + shift;
        const interp = pf ? interpolateForecastAt(pf, t) : null;
        const radarMmH = radar?.sample(s.lat, s.lon, t) ?? null;
        const mmH = radarMmH ?? interp?.precipitationMmH ?? null;
        if (mmH == null) { missing++; continue; }
        evaluated++;
        if (radarMmH != null) radarHits++;
        if (mmH >= WET_MIN_MMH) wet += durMin[sIdx];
        if (mmH > peak) peak = mmH;
        total += mmH * (durMin[sIdx] / 60);

        // Denselben Weg gehen wie der Hauptweg oben: der Cluster-Forecast gilt
        // fuer die Ankerhoehe, der Grenzwert des Nutzers fuer die Hoehe, auf
        // der er steht. Ohne die Korrektur truege die Startsuche fuer denselben
        // Ort eine andere Zahl als die Abschnittsliste (§17.3 C4).
        const corr = correctForElevation(
          interp?.windSpeedMps ?? null,
          interp?.gustMps ?? null,
          interp?.relativeHumidityPct ?? null,
          interp?.temperatureC ?? null,
          mmH,
          pf?.query.elevation ?? null,
          s.ele,
          pf?.lapseRatePerM ?? STD_LAPSE_PER_M,
        );
        if (corr.gustMps != null && corr.gustMps > gust) gust = corr.gustMps;
        if (corr.windSpeedMps != null && corr.windSpeedMps > wind) wind = corr.windSpeedMps;
        if (corr.apparentTempC != null && (apparent == null || corr.apparentTempC < apparent)) {
          apparent = corr.apparentTempC;
        }
      }
    }

    const coverage = evaluated + missing > 0 ? evaluated / (evaluated + missing) : 0;
    out.push({
      offsetMin: offMin,
      wetMin: Math.round(wet),
      peakMmH: round1(peak),
      totalMm: round1(total),
      peakGustMps: round1(gust),
      peakWindMps: round1(wind),
      minApparentC: apparent == null ? null : round1(apparent),
      radarShare: evaluated > 0 ? radarHits / evaluated : 0,
      coverage,
      complete: evaluated > 0 && coverage >= START_COVERAGE_MIN,
    });
  }
  return out.sort((a, b) => a.offsetMin - b.offsetMin);
}

/** Phase TN: the tour at each of `startsMs`, from the forecasts at hand. Values that are missing stay `null`. */
async function readStartSeries(
  startsMs: number[],
  samples: SampleETA[],
  clusterMeta: Array<{ country: Country; sampleIndices: number[] }>,
  forecasts: Array<PointForecast | null>,
  radarByCountry: Map<Country, RadarNowcastSampler | null>,
  warnByCountry: Map<Country, WarningChecker>,
): Promise<StartSeries[]> {
  if (!samples.length) return [];
  const t0 = samples[0].etaMs;
  return Promise.all(startsMs.map(async (startMs) => {
    const points = new Array<StartSeriesPoint>(samples.length);
    await Promise.all(clusterMeta.map(async (c, ci) => {
      const pf = forecasts[ci];
      const radar = radarByCountry.get(c.country) ?? null;
      const warner = warnByCountry.get(c.country);
      for (const sIdx of c.sampleIndices) {
        const s = samples[sIdx];
        const t = startMs + s.etaMs - t0;
        const h = pf ? interpolateForecastAt(pf, t) : null;
        const mmH = radar?.sample(s.lat, s.lon, t) ?? h?.precipitationMmH ?? null;
        const corr = correctForElevation(
          h?.windSpeedMps ?? null, h?.gustMps ?? null, h?.relativeHumidityPct ?? null, h?.temperatureC ?? null, mmH,
          pf?.query.elevation ?? null, s.ele, pf?.lapseRatePerM ?? STD_LAPSE_PER_M,
        );
        points[sIdx] = {
          temperatureC: corr.temperatureC, apparentTempC: corr.apparentTempC, windSpeedMps: corr.windSpeedMps, gustMps: corr.gustMps,
          precipitationMmH: mmH,
          precipitationType: classifyPrecipitation(corr.temperatureC, mmH, { sampleElevM: s.ele, snowLineM: h?.snowLineM ?? null }),
          cloudCoverPct: h?.cloudCoverPct ?? null,
          warned: warner ? (await warner.check(s.lat, s.lon, t)).length > 0 : false,
        };
      }
    }));
    return { startMs, points };
  }));
}

/**
 * Zeitanteil je Sample (min) — die halbe Spanne zu den Nachbarn. Er haengt
 * NICHT von der Verschiebung ab, weil alle ETAs um denselben Betrag wandern.
 */
export function sampleDurationsMin(samples: Array<{ etaMs: number }>): number[] {
  const n = samples.length;
  if (n === 0) return [];
  if (n === 1) return [0];
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const prev = samples[Math.max(0, i - 1)].etaMs;
    const next = samples[Math.min(n - 1, i + 1)].etaMs;
    out[i] = Math.max(0, (next - prev) / 2 / 60_000);
  }
  return out;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

// ---------------------------------------------------------------------------
// Zeit-Interpolation
// ---------------------------------------------------------------------------

interface InterpolatedHour {
  temperatureC: number | null;
  apparentTempC: number | null;
  windSpeedMps: number | null;
  windDirectionDeg: number | null;
  gustMps: number | null;
  relativeHumidityPct: number | null;
  cloudCoverPct: number | null;
  uvIndex: number | null;
  precipitationMmH: number | null;
  snowLineM: number | null;
  confidence: PointForecastHour['confidence'];
  isInterpolated: boolean;
}

/**
 * Linear-interpoliert die skalare Wetter-Stundenreihe auf einen Sample-ETA-
 * Zeitpunkt. Wind-Richtung läuft auf dem kürzeren Bogen, Niederschlag wird
 * als „in der Stunde des etaMs gültige Rate" übernommen (kein Lerp, weil
 * Stunden-mm/h bereits ein Mittel über die Stunde ist).
 * Liefert null wenn etaMs außerhalb des Forecast-Horizonts.
 */
export function interpolateForecastAt(pf: PointForecast, etaMs: number): InterpolatedHour | null {
  const hrs = pf.hours;
  if (hrs.length === 0) return null;
  const t0 = hrs[0].timestamp.getTime();
  const tN = hrs[hrs.length - 1].timestamp.getTime();
  // 30 min Toleranz an den Rändern.
  if (etaMs < t0 - 30 * 60_000 || etaMs > tN + 30 * 60_000) return null;

  // Bracket suchen.
  let i = 0;
  while (i < hrs.length - 1 && hrs[i + 1].timestamp.getTime() <= etaMs) i++;
  const lo = hrs[i];
  const hi = hrs[Math.min(i + 1, hrs.length - 1)] ?? lo;
  const tLo = lo.timestamp.getTime();
  const tHi = hi.timestamp.getTime();
  const f = tHi > tLo ? (etaMs - tLo) / (tHi - tLo) : 0;
  const clampedF = Math.max(0, Math.min(1, f));
  const isInterp = clampedF > 0.01 && clampedF < 0.99 && hi !== lo;

  return {
    temperatureC: lerp(lo.temperature, hi.temperature, clampedF),
    apparentTempC: lerp(lo.apparentTemperature, hi.apparentTemperature, clampedF),
    windSpeedMps: lerp(lo.windSpeed, hi.windSpeed, clampedF),
    windDirectionDeg: lerpAngle(lo.windDirection, hi.windDirection, clampedF),
    gustMps: lerp(lo.gustSpeed, hi.gustSpeed, clampedF),
    relativeHumidityPct: lerp(lo.relativeHumidity, hi.relativeHumidity, clampedF),
    cloudCoverPct: lerp(lo.cloudCoverTotal, hi.cloudCoverTotal, clampedF),
    // UV ist über den Tag glatt → lineare Interpolation ist sinnvoll.
    uvIndex: lerp(lo.uvIndex, hi.uvIndex, clampedF),
    // Precip: keine Interpolation. Niederschlag ist previous-hour-Akkumulation
    // (AROME rr_acc-Differenz, MOSMIX „letzte 60 min") — der Wert mit Stempel T
    // deckt das Intervall (T−1h, T] ab. Die Stunde, die die ETA enthält, endet
    // daher an der nächsten Stunde ≥ ETA = `hi`. Nur wenn die ETA exakt auf bzw.
    // (in der Randtoleranz) vor `lo` liegt, ist `lo` die enthaltende Stunde.
    precipitationMmH: (etaMs <= tLo ? lo : hi).precipitation ?? null,
    snowLineM: lerp(lo.snowLineM, hi.snowLineM, clampedF),
    confidence: lo.confidence,
    isInterpolated: isInterp,
  };
}

function lerp(a: number | null, b: number | null, f: number): number | null {
  if (a == null) return b ?? null;
  if (b == null) return a;
  return a + (b - a) * f;
}
function lerpAngle(a: number | null, b: number | null, f: number): number | null {
  // Fehlt die Richtung an einem Ende: die der näheren Stunde, sonst keine — nie eine geborgte (E-FR-5).
  if (a == null || b == null) return f < 0.5 ? a : b;
  let diff = b - a;
  if (diff > 180) diff -= 360;
  else if (diff < -180) diff += 360;
  return ((a + diff * f) % 360 + 360) % 360;
}

// ---------------------------------------------------------------------------
// Höhenkorrektur (per-Sample)
// ---------------------------------------------------------------------------

export interface ElevationCorrected {
  temperatureC: number | null;
  apparentTempC: number | null;
  precipitationType: PrecipitationType;
  /** Wind auf die Sample-Höhe expositions-korrigiert (m/s). */
  windSpeedMps: number | null;
  /** Böen mit demselben Faktor skaliert (m/s). */
  gustMps: number | null;
  /** Angewandter Wind-Speed-up-Faktor (1 = unverändert, >1 = höher/exponierter). */
  windFactor: number;
  /** Angewandter Höhen-Abstand Anchor → Sample (m); 0, wenn nicht korrigiert. */
  dhM: number;
  /** Wurde tatsächlich korrigiert? */
  corrected: boolean;
}

/**
 * Bringt die am Cluster-Repräsentanten berechneten Werte auf die Sample-Höhe.
 *
 * Der Forecast gilt für `anchorElevM` (DEM-Höhe des Abfragepunkts). Korrigiert
 * werden:
 *   • Temperatur — folgt der Lapse-Rate auf `sampleElevM` (Konvention wie im
 *     Blend: T(ziel) = T(quelle) + (elev_quelle − elev_ziel) · lapse).
 *   • Wind + Böen — Expositions-Speed-up: höher gelegene/exponiertere Samples
 *     bekommen mehr Wind. Spiegelt den Stations-Speed-up im Blend (0,15 %/m,
 *     gekappt auf [0,7; 1,8]). Mit der Höhen-Bänderung der Cluster bleibt der
 *     Faktor klein (≤ ~±45 % je Band) — ein Konsistenz-Feinschliff, kein Sprung.
 *   • Gefühlte Temperatur + Niederschlagsart — aus den korrigierten Werten neu
 *     abgeleitet (gefühlte Temp nutzt den korrigierten Wind; Phasen-Wechsel
 *     Regen↔Schnee folgt der korrigierten Temperatur).
 *
 * Korrigiert wird nur bei belastbaren Höhen (anchor > 0, sample endlich,
 * Abstand > 1 m); andernfalls bleiben die Werte unverändert. Ein anchorElev von
 * 0 signalisiert einen DEM-Ausfall und wird übersprungen.
 */
export function correctForElevation(
  windSpeedMps: number | null,
  gustMps: number | null,
  relHumidityPct: number | null,
  baseTempC: number | null,
  precipMmH: number | null,
  anchorElevM: number | null,
  sampleElevM: number,
  lapseRatePerM: number,
): ElevationCorrected {
  // Höhen-Daten brauchbar? (unabhängig davon, ob ein Temperaturwert vorliegt).
  const elevOk =
    Number.isFinite(sampleElevM) &&
    anchorElevM != null && Number.isFinite(anchorElevM) && anchorElevM > 0 &&
    Math.abs(anchorElevM - sampleElevM) > 1;

  const dh = elevOk ? (anchorElevM as number) - sampleElevM : 0;   // anchor − sample
  const tempC = (elevOk && baseTempC != null && Number.isFinite(baseTempC))
    ? baseTempC + dh * lapseRatePerM
    : (baseTempC ?? null);

  // Wind-Speed-up (geteilt mit dem Timing-Wind-Sampler → identische Werte).
  const windFactor = windElevationFactor(anchorElevM, sampleElevM);
  const windOut = windSpeedMps != null ? windSpeedMps * windFactor : null;
  const gustOut = gustMps != null ? gustMps * windFactor : null;

  return {
    temperatureC: tempC,
    apparentTempC: apparentTemperatureC(tempC, windOut, relHumidityPct),
    precipitationType: classifyPrecipitation(tempC, precipMmH),
    windSpeedMps: windOut,
    gustMps: gustOut,
    windFactor,
    dhM: dh,
    corrected: elevOk,
  };
}

/** Temp-Konfidenz mit dem Höhen-Abstand abschlagen: lineare Abnahme bis Boden 0,5
 *  bei 1500 m Extrapolation (jenseits davon konstant). */
export function elevationTempConfidence(base: number, dhM: number): number {
  const factor = Math.max(0.5, 1 - Math.abs(dhM) / 3000);
  return base * factor;
}

// ---------------------------------------------------------------------------
// Bounded Concurrency
// ---------------------------------------------------------------------------

async function runBounded<T>(
  limit: number, items: T[],
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

function emptyMeta(elapsedMs: number): EnrichmentMeta {
  return {
    clusterCount: 0, pointForecastCalls: 0, pointForecastFailed: 0,
    radarOverrides: 0, warningHits: 0, beyondHorizonCount: 0,
    elevationCorrected: 0, uvEstimated: 0, countries: [], pointSource: null, coverage: { snowLine: false, uvIndex: false },
    radar: [], startWindow: [], startSeries: [], clusterFusion: [],
    elapsedMs,
  };
}

/**
 * Phase TE (`audit/tour-ergebnis.md` E-TE-3): the stand of buscosun Fusion a forecast was computed with, read from the stage
 * note of the cube path (`cube.notes` / `cube.v2.provenance.notes`). `null` = live path, no stage, or no forecast.
 * Pass-through only — no value of the forecast is touched.
 */
export function fusionVersionOfForecast(fc: Pick<PointForecast, 'cube'> | null | undefined): number | null {
  const cube = fc?.cube;
  if (!cube) return null;
  const notes: string[] = [];
  const n1 = cube.notes;
  if (Array.isArray(n1)) for (const x of n1) if (typeof x === 'string') notes.push(x);
  const n2 = (cube.v2 as { provenance?: { notes?: unknown } } | undefined)?.provenance?.notes;
  if (Array.isArray(n2)) for (const x of n2) if (typeof x === 'string') notes.push(x);
  return fusionVersionOfNotes(notes);
}

// ---------------------------------------------------------------------------
// Verifikation der Höhenkorrektur — exakte, kalkulierbare Erwartungswerte.
// ---------------------------------------------------------------------------
export interface ElevCheck { name: string; expected: unknown; got: unknown; ok: boolean }
export interface ElevVerifyResult { checks: ElevCheck[]; passed: number; failed: number }

export function verifyElevationCorrection(): ElevVerifyResult {
  const checks: ElevCheck[] = [];
  const approx = (a: number | null, b: number) => a != null && Math.abs(a - b) < 1e-6;
  const push = (name: string, expected: unknown, got: unknown, ok: boolean) =>
    checks.push({ name, expected, got, ok });

  // Signatur: (wind, gust, relHum, baseTemp, precip, anchorElev, sampleElev, lapse).
  // Sample 1000 m HÖHER als Anchor (500 → 1500 m), 10 °C, Lapse 0,0065.
  // dh = 500 − 1500 = −1000 → T = 10 + (−1000)·0,0065 = 3,5 °C.
  let c = correctForElevation(2, 4, 60, 10, 0, 500, 1500, 0.0065);
  push('Aufstieg 1000 m: 10 °C → 3,5 °C', 3.5, c.temperatureC, approx(c.temperatureC, 3.5));
  push('Aufstieg: corrected=true', true, c.corrected, c.corrected === true);
  push('Aufstieg: dhM = −1000', -1000, c.dhM, c.dhM === -1000);

  // Phasen-Flip: Anchor 500 m, 4 °C (Regen) → Sample 1500 m, T = −2,5 °C → Schnee.
  c = correctForElevation(2, 4, 80, 4, 1.0, 500, 1500, 0.0065);
  push('Phasen-Flip Regen→Schnee', 'snow', c.precipitationType, c.precipitationType === 'snow');

  // Sample TIEFER als Anchor (1500 → 500 m), −2 °C → T = 4,5 °C → Regen.
  c = correctForElevation(2, 4, 80, -2, 1.0, 1500, 500, 0.0065);
  push('Abstieg 1000 m: −2 °C → 4,5 °C', 4.5, c.temperatureC, approx(c.temperatureC, 4.5));
  push('Abstieg: Schnee→Regen', 'rain', c.precipitationType, c.precipitationType === 'rain');

  // --- Wind-/Böen-Expositions-Speed-up ---
  // Sample +300 m (anchor 500 → 800): Faktor 1 − 0,0015·(−300) = 1,45.
  c = correctForElevation(2, 4, 60, 10, 0, 500, 800, 0.0065);
  push('windFactor +300 m = 1,45', 1.45, c.windFactor, approx(c.windFactor, 1.45));
  push('Wind +300 m: 2 → 2,9 m/s', 2.9, c.windSpeedMps, approx(c.windSpeedMps, 2.9));
  push('Böen mit gleichem Faktor: 4 → 5,8 m/s', 5.8, c.gustMps, approx(c.gustMps, 5.8));
  // Sample −1000 m: Faktor 1 − 1,5 = −0,5 → unten auf 0,7 gekappt.
  c = correctForElevation(3, 6, 60, 10, 0, 1500, 500, 0.0065);
  push('windFactor unten auf 0,7 gekappt', 0.7, c.windFactor, approx(c.windFactor, 0.7));
  push('Wind 3 → 2,1 m/s (gekappt)', 2.1, c.windSpeedMps, approx(c.windSpeedMps, 2.1));
  // Kein Windwert → null (kein Speed-up auf null).
  c = correctForElevation(null, null, 60, 10, 0, 500, 800, 0.0065);
  push('Wind null → null', null, c.windSpeedMps, c.windSpeedMps === null);

  // Keine Sample-Höhe (NaN) → unverändert, nicht korrigiert.
  c = correctForElevation(2, 4, 60, 10, 0, 500, NaN, 0.0065);
  push('NaN-Höhe → unverändert', 10, c.temperatureC, c.temperatureC === 10);
  push('NaN-Höhe → corrected=false', false, c.corrected, c.corrected === false);
  push('NaN-Höhe → windFactor = 1', 1, c.windFactor, c.windFactor === 1);

  // DEM-Ausfall (anchorElev = 0) → keine Korrektur gegen Schein-Höhe.
  c = correctForElevation(2, 4, 60, 10, 0, 0, 1500, 0.0065);
  push('Anchor 0 m (DEM-Ausfall) → unverändert', 10, c.temperatureC, c.temperatureC === 10);

  // Konfidenz-Abschlag: 1000 m → Faktor 1 − 1000/3000 = 0,6667.
  const conf = elevationTempConfidence(0.9, -1000);
  push('Konfidenz-Abschlag 1000 m', 0.6, conf, Math.abs(conf - 0.9 * (1 - 1000 / 3000)) < 1e-9);
  // Boden 0,5 bei großer Extrapolation (2000 m).
  push('Konfidenz-Boden 0,5', 0.5, elevationTempConfidence(1, -2000), Math.abs(elevationTempConfidence(1, -2000) - 0.5) < 1e-9);

  return {
    checks,
    passed: checks.filter((c) => c.ok).length,
    failed: checks.filter((c) => !c.ok).length,
  };
}

/** Deterministische Checks für das räumlich+höhen-gebänderte Clustering. */
export function verifyClustering(): ElevVerifyResult {
  const checks: ElevCheck[] = [];
  const push = (name: string, expected: unknown, got: unknown, ok: boolean) =>
    checks.push({ name, expected, got, ok });
  const S = (lat: number, lon: number, ele: number): SampleETA =>
    ({ index: 0, dist: 0, lat, lon, ele, etaMs: 0, arrivalOffsetMin: 0, segmentSpeedKmh: 0 });

  // Gleicher Ort, Höhen 0 / 350 / 700 m.
  const spot = [S(47, 11, 0), S(47, 11, 350), S(47, 11, 700)];
  let n = clusterSamples(spot, 10_000, 300).length;
  push('Band 300 m, gleicher Ort → 3 Cluster', 3, n, n === 3);
  n = clusterSamples(spot, 10_000, Infinity).length;
  push('Band ∞ → 1 Cluster (rein räumlich, Alt-Verhalten)', 1, n, n === 1);

  // Innerhalb eines Bands (0 / 250 m bei Band 300) → 1 Cluster.
  n = clusterSamples([S(47, 11, 0), S(47, 11, 250)], 10_000, 300).length;
  push('Höhen innerhalb des Bands → 1 Cluster', 1, n, n === 1);

  // Ohne Höhe (NaN) → Bänderung inaktiv → 1 Cluster.
  n = clusterSamples([S(47, 11, NaN), S(47, 11, NaN)], 10_000, 300).length;
  push('NaN-Höhe → Bänderung inaktiv → 1 Cluster', 1, n, n === 1);

  // Räumlich >Radius getrennt (0,3° Länge ≈ 22 km bei 47°N) → 2 Cluster trotz gleicher Höhe.
  n = clusterSamples([S(47, 11, 500), S(47, 11.3, 500)], 10_000, 300).length;
  push('>Radius entfernt → 2 Cluster', 2, n, n === 2);

  // Terrain-abhängiger Radius: alpin enger, flach weiter.
  push('Radius alpin = 6 km', 6_000, radiusForTerrain('alpin'), radiusForTerrain('alpin') === 6_000);
  push('Radius hügelig = 10 km', 10_000, radiusForTerrain('hügelig'), radiusForTerrain('hügelig') === 10_000);
  push('Radius flach = 14 km', 14_000, radiusForTerrain('flach'), radiusForTerrain('flach') === 14_000);
  push('Radius ohne Terrain = 10 km (Default)', 10_000, radiusForTerrain(undefined), radiusForTerrain(undefined) === 10_000);
  // alpin < flach (engere Cluster im Gebirge).
  push('alpin < flach', true, radiusForTerrain('alpin') < radiusForTerrain('flach'), radiusForTerrain('alpin') < radiusForTerrain('flach'));

  return { checks, passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length };
}

/** Deterministische Checks der Precip-Stundenwahl (previous-hour-Akkumulation). */
export function verifyPrecipHourSelection(): ElevVerifyResult {
  const checks: ElevCheck[] = [];
  const push = (name: string, expected: unknown, got: unknown, ok: boolean) =>
    checks.push({ name, expected, got, ok });
  const zeroConf = { temperature: 0, wind: 0, gust: 0, humidity: 0, precipitation: 0, clouds: 0, snowLine: 0, uvIndex: 0 };
  const H = (tsMs: number, precip: number): PointForecastHour => ({
    timestamp: new Date(tsMs), temperature: null, windSpeed: null, windDirection: null,
    gustSpeed: null, relativeHumidity: null, apparentTemperature: null, snowLineM: null,
    cloudCoverTotal: null, cloudCoverLow: null, cloudCoverMid: null, cloudCoverHigh: null,
    precipitation: precip, uvIndex: null, confidence: zeroConf, contributingSources: [],
  });
  const base = 1_700_000_000_000;          // fester Anker (kein Date.now nötig)
  const HOUR = 3_600_000;
  const t14 = base, t15 = base + HOUR, t16 = base + 2 * HOUR;
  // Stempel 14:00/15:00/16:00 mit precip 1/2/3; Stempel T deckt (T−1h, T].
  const pf: PointForecast = {
    query: { lat: 47, lng: 11, elevation: 1000, country: 'AT' },
    hours: [H(t14, 1), H(t15, 2), H(t16, 3)],
    fetchedAt: 0, lapseRatePerM: 0.0065, nearestStations: [], sourcesAvailable: [],
  };
  const p = (etaMs: number) => interpolateForecastAt(pf, etaMs)?.precipitationMmH ?? null;
  push('ETA 14:30 → enthaltende Stunde (14,15] = 2', 2, p(t14 + HOUR / 2), p(t14 + HOUR / 2) === 2);
  push('ETA 14:05 → (14,15] = 2 (nicht Vorstunde 1)', 2, p(t14 + 5 * 60_000), p(t14 + 5 * 60_000) === 2);
  push('ETA 15:30 → (15,16] = 3', 3, p(t15 + HOUR / 2), p(t15 + HOUR / 2) === 3);
  push('ETA exakt 15:00 → abgeschlossene Stunde (14,15] = 2', 2, p(t15), p(t15) === 2);
  return { checks, passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length };
}

if (typeof window !== 'undefined' && import.meta.env.DEV) {
  (window as unknown as { __enrichSampleWeather: typeof enrichSampleWeather })
    .__enrichSampleWeather = enrichSampleWeather;
  (window as unknown as { __verifyPrecipHourSelection: typeof verifyPrecipHourSelection })
    .__verifyPrecipHourSelection = verifyPrecipHourSelection;
  (window as unknown as { __verifyClustering: typeof verifyClustering })
    .__verifyClustering = verifyClustering;
  (window as unknown as { __clusterSamples: typeof clusterSamples })
    .__clusterSamples = clusterSamples;
  (window as unknown as { __interpolateForecastAt: typeof interpolateForecastAt })
    .__interpolateForecastAt = interpolateForecastAt;
  (window as unknown as { __verifyElevationCorrection: typeof verifyElevationCorrection })
    .__verifyElevationCorrection = verifyElevationCorrection;
}
