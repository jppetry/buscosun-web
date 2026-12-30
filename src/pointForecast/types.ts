/**
 * Point-forecast — exact-location forecast for a single (lat, lng) query.
 *
 * Built on top of the existing data adapters but bypasses the IDW grid: each
 * source is sampled directly at the query point (model grids: native nearest
 * cell; station obs: distance + elevation weighted blend of the nearest
 * sensors). Lead-time-dependent source weights then blend the per-hour
 * samples into one time series, with the live stations dominating at h=0
 * and the high-res NWP taking over from h~2.
 */

export type SourceFamily =
  | 'obs'           // live station observations (DWD_OBS, TAWES, SMN)
  | 'nowcast'       // very-short range analysis/nowcast (INCA, RADOLAN)
  | 'highres'       // 1-3 km NWP (ICON-D2, ICON-CH1, AROME)
  | 'ruc'           // ICON-D2-RUC: hourly rapid-update ICON-D2, 5-min precipitation to +27 h (buscosun Fusion 14, precipitation only)
  | 'mosmix'        // DWD MOSMIX station forecast (~30 km)
  | 'global';       // ECMWF IFS / Open-Meteo best_match catch-all

export interface PointSourceSample {
  /** Source model tag (e.g. 'dwd_obs', 'inca', 'icon_d2', 'mosmix'). */
  source: string;
  family: SourceFamily;
  /** Variables at this hour — null = source doesn't carry the variable. */
  temperature: number | null;       // °C at *source* elevation (before lapse correction)
  /** Source elevation if known (station height, model topography m). */
  sourceElevation: number | null;
  u: number | null;                  // m/s east-component @10m
  v: number | null;                  // m/s north-component @10m
  /** Max wind gust during the hour, m/s. Optional — many sources don't carry it. */
  gust: number | null;
  /** Relative humidity at 2 m, %. Optional — not every source provides it. */
  relativeHumidity: number | null;
  /**
   * Taupunkt bei 2 m (°C). Optional und additiv.
   *
   * buscosun Fusion rechnet mit dem TAUPUNKT statt mit der relativen Feuchte:
   * er ist unbeschränkt, additiv und höhenkorrigierbar — eine relative Feuchte
   * ist keins davon, und eine Normalverteilung darauf erzeugt Quantile über
   * 100 %. Quellen, die nur RH liefern, werden in der Fusion aus T und RH
   * umgerechnet (Magnus); der Altpfad liest dieses Feld nicht.
   */
  dewPoint?: number | null;
  /** Schneefallgrenze in m ü. M. (AROME snowlmt). Null wenn Quelle das nicht liefert. */
  snowLine: number | null;
  cloudLow: number | null;           // %
  cloudMid: number | null;           // %
  cloudHigh: number | null;          // %
  precipitation: number | null;      // mm/h
  /** UV-Index (0..11+). Aktuell nur die dwd_uv-Quelle (DE) trägt das. */
  uvIndex: number | null;
  /** Distance from query point in metres (0 for native grid samples). */
  distanceMeters?: number;
  /**
   * Gültigkeitszeit des Werts (UTC ms), wenn sie von der Stunde abweicht, an
   * die der Sample gehängt ist — Stationsmessungen werden an h = 0…5 wieder-
   * verwendet. buscosun Fusion bildet die Anomalie dann gegen die Klimatologie
   * DIESER Zeit (Anomaliepersistenz) und nicht gegen die der Zielstunde: sonst
   * wandert der Tagesgang der Klimatologie in die „Anomalie", und die Station
   * zieht den Morgenanstieg um bis zu 1,4 K nach unten (Audit K-1, 2026-09-07).
   * Fehlt das Feld, gilt der Wert für die Zielstunde. Der Altpfad liest es nicht.
   */
  validAtMs?: number;

  // ── Phase FI, AP2 (Cube-Pfad) — ADDITIV. Kein bestehender Adapter schreibt diese
  //    Felder, der Live-Pfad liest sie nicht; fehlen sie, rechnet buscosun Fusion wie
  //    zuvor (byte-gleich, `verify:pv-fusion`). Sie tragen, was der Punkt-Cube je Zelle
  //    und Stunde mehr weiß als eine Einzelquelle (`src/point/cubeFormat.ts`).
  /**
   * Gesamtbedeckung in %, wenn die Quelle sie direkt führt (`clct`). Der Motor bildet
   * die Bewölkung sonst als Summe der drei Schichten — für den Cube ist `clct` das
   * gemittelte Feld selbst, die Schichten sind nur Kontext (PAP 6: `clct := max(...)`).
   */
  cloudTotal?: number | null;
  /** Bodendruck in hPa (Ebene `ps`), an der Bezugshöhe `sourceElevation`. */
  pressure?: number | null;
  /** σ_div je Cube-Größe (Streuung ZWISCHEN den Quellen), Schlüssel = Ebenen-ID (`t2m`, `u10`, …). */
  sigmaDiv?: Readonly<Record<string, number | null>>;
  /** σ_ens je Cube-Größe (Streuung zwischen den Membern EINER Quelle). Nicht mit σ_div addieren. */
  sigmaEns?: Readonly<Record<string, number | null>>;
  /** Gemessene Quantile EINER Quelle je Cube-Größe — nicht mit σ verrechenbar (PD-B7). */
  q10?: Readonly<Record<string, number | null>>;
  q90?: Readonly<Record<string, number | null>>;
  /** Wie viele Quellen die Zelle und Stunde getragen haben (σ_div braucht ≥ 2). */
  srcCount?: number | null;
  /** Wie viele Member in σ_ens eingegangen sind; `null` = kein Ensemble an dieser Stunde. */
  ensCount?: number | null;
  /** AX-7 (Schema 6): das Mittel der Ensemble-Member je Größe (`<id>_ens`, IFS-ENS in t3) — ein Wert, kein σ. */
  ensMean?: Partial<Record<'t2m' | 'u10' | 'v10' | 'precip', number | null>>;
  /** Effektive Modellorographie der Zelle in m ü. NN (Ebene `hModEff`). */
  hModEff?: number | null;
  /**
   * Profilfelder aus PAP 2 (nur Stufe t1): `gammaEff` in K/km mit Γ = −∂T/∂z, `zBase`/`zInv`
   * absolut in m ü. NN (`zInv === zBase` heißt: keine Inversion), `dTInv` in K, positiv.
   * `null` je Feld = MISSING; das ganze Objekt `null` = die Stufe führt kein Profil (t2/t3).
   */
  profile?: { gammaEff: number | null; zBase: number | null; zInv: number | null; dTInv: number | null } | null;
  /**
   * Phase FI, AP6 (additiv): eine EXPLIZITE Fehlerstreuung je Fusionsgröße in der Einheit
   * der Größe (K, m/s je Komponente, %). Ist sie gesetzt, geht das Sample als unverzerrte
   * Schätzung mit genau dieser σ in die Kombination — statt über ρ(τ), Amplitude und
   * Repräsentativität des Motors (PAP 6: σ = c·σ_ens bzw. σ_div² + σ_sys²). Fehlt sie,
   * rechnet der Motor wie bisher (byte-gleich). Niederschlag hat sie nie (K-2).
   */
  errorSigma?: Readonly<Partial<Record<'temperature' | 'dewpoint' | 'humidity' | 'clouds' | 'precipitation' | 'precipOcc' | 'wind' | 'gust', number>>>;
}

export interface PointHourSamples {
  /** Forecast validity time. */
  timestamp: Date;
  samples: PointSourceSample[];
}

export interface PointForecastHour {
  timestamp: Date;
  /** Temperature (°C) at the query-point elevation. */
  temperature: number | null;
  /** Wind speed (m/s) at 10 m. */
  windSpeed: number | null;
  /** Wind direction in meteorological degrees (where wind comes FROM). */
  windDirection: number | null;
  /** Max wind gust (m/s) during the hour — always ≥ windSpeed when both present. */
  gustSpeed: number | null;
  /** Relative humidity at 2 m, %. */
  relativeHumidity: number | null;
  /** Apparent ("felt") temperature in °C — Wind-Chill (cold) / Heat-Index (hot)
   *  derived from temperature + windSpeed + relativeHumidity. */
  apparentTemperature: number | null;
  /** Schneefallgrenze in m ü. M. — aktuell nur AROME (AT/CH). */
  snowLineM: number | null;
  /** Total cloud cover 0..100 (synthetic combination of low/mid/high). */
  cloudCoverTotal: number | null;
  cloudCoverLow: number | null;
  cloudCoverMid: number | null;
  cloudCoverHigh: number | null;
  /** Precipitation in mm/h. */
  precipitation: number | null;
  /** UV-Index (0..11+) — DWD-Tagespeak, per Sonnenstand auf die Stunde verteilt. */
  uvIndex: number | null;
  /** Per-variable confidence 0..1 — higher = sources agree + close stations. */
  confidence: {
    temperature: number;
    wind: number;
    gust: number;
    humidity: number;
    precipitation: number;
    clouds: number;
    snowLine: number;
    uvIndex: number;
  };
  /** Source tags that contributed > 5 % weight to this hour's blend. */
  contributingSources: string[];
  /**
   * Kalibrierte Verteilungen aus buscosun Fusion (`fusion/fuse.ts`).
   *
   * Nur gesetzt, wenn der Aufrufer `distribution: true` anfordert — ADDITIV:
   * alle bestehenden Felder bleiben unverändert, und ohne das Flag ist das
   * Ergebnis Feld für Feld identisch zum bisherigen Verhalten (D-11).
   * `null` heißt „konnte nicht gerechnet werden" (kein DEM), nicht „0".
   */
  fusion?: import('./fusion/fuse').FusedPoint | null;
}

/**
 * Wetter eines einzelnen Wetter-Samples — Ergebnis der Anreicherungs-
 * Pipeline (siehe weatherEnrichment.ts). Skalare sind auf die Sample-ETA
 * zeitlich interpoliert; Niederschlag stammt entweder aus dem NWP oder —
 * im Nowcast-Horizont — aus dem Radar (precipitationSource zeigt's an).
 */
export interface SampleWeather {
  temperatureC: number | null;
  apparentTempC: number | null;
  windSpeedMps: number | null;
  /** Meteorologische Richtung (Grad), aus der der Wind weht. */
  windDirectionDeg: number | null;
  gustMps: number | null;
  relativeHumidityPct: number | null;
  cloudCoverPct: number | null;
  /** UV-Index (0..11+) am Sample. Null außerhalb DE/DWD-Horizont. */
  uvIndex: number | null;
  precipitationMmH: number | null;
  precipitationSource: 'radar' | 'nwp' | null;
  /** Aus T+Precip heuristisch klassifiziert; ICON-D2/AROME-Upgrade in B2-Pro. */
  precipitationType: 'none' | 'rain' | 'sleet' | 'snow';
  /** Schneefallgrenze in m ü. M. (AROME snowlmt, AT/CH). Null wenn unbekannt. */
  snowLineM: number | null;
  /** Föhn-Einschätzung (heuristisch, Tier-C) — siehe foehnDetector.ts. Null bei zu wenig Daten. */
  foehn: FoehnAssessment | null;
  warnings: TourWarning[];
  confidence: {
    temperature: number;
    wind: number;
    gust: number;
    humidity: number;
    precipitation: number;
    clouds: number;
    snowLine: number;
    uvIndex: number;
  };
  /** ID des räumlichen Clusters, dessen pointForecast diesen Sample speist. */
  cellId: number;
  /** Quellen-Tags, die zu den Werten beigetragen haben. */
  sourcesUsed: string[];
  /** ETA fällt zwischen zwei Stundenwerten (statt exakt auf einer Stunde). */
  isInterpolated: boolean;
  /** Status-Flags: 'ok' | 'beyond_horizon' | 'fusion_failed' | 'radar_override' | … */
  validityFlags: string[];
  /**
   * Phase TN: the further quantities of buscosun Fusion at this sample (`sampleFusion.ts`, pass-through). `null` = the
   * forecast came over the live path, which has none of them.
   */
  fusion?: SampleFusion | null;
}

/** Phase TN (`audit/tourenplaner-neu.md`): see `sampleFusion.ts` for the height each value holds for. */
export interface SampleFusion {
  dewPointC: number | null;
  cloudLowPct: number | null;
  cloudMidPct: number | null;
  cloudHighPct: number | null;
  /** Air pressure at the height of the sample. */
  pressureHpa: number | null;
  /** Probability of any precipitation in the hour (0..1), `exceedance(dist, 0)`. */
  precipChance: number | null;
  /** Probability that precipitation falls as snow (0..1). */
  snowChance: number | null;
  /** 10 % and 90 % quantile per quantity. */
  range: {
    temperatureC: [number, number] | null;
    dewPointC: [number, number] | null;
    relativeHumidityPct: [number, number] | null;
    windSpeedMps: [number, number] | null;
    gustMps: [number, number] | null;
    precipitationMmH: [number, number] | null;
    cloudCoverPct: [number, number] | null;
  };
  snowLineM: number | null;
  /** A layer that gets warmer with height (m a.s.l.); `null` with `hasProfile` = no inversion. */
  inversion: { baseM: number; topM: number; deltaK: number } | null;
  hasProfile: boolean;
  upper: { t925C: number | null; t850C: number | null; t700C: number | null; rh925Pct: number | null; rh850Pct: number | null; rh700Pct: number | null };
}

/**
 * Eine zur Route + Zeit aktive Wetterwarnung. Aktuell von BrightSky/DWD
 * (DE-only) gespeist — AT/CH benötigen eigene Adapter (GeoSphere /
 * MeteoSwiss CAP).
 */
export interface TourWarning {
  source: 'dwd_cap';
  alertId: string;
  event: string;                       // z. B. "Sturmböen"
  severity: 'Minor' | 'Moderate' | 'Severe' | 'Extreme';
  /** DWD-Skalen-Level 1..5. Höher = gefährlicher. */
  level: number;
  headline: string;
  description?: string;
  onsetMs: number;
  expiresMs: number;
}

/**
 * Föhn-Einschätzung für einen Sample (heuristisch, Tier-C). Aggregiert mehrere
 * schwache Indikatoren (Windrichtung aus dem Leesektor, Windstärke, niedrige
 * Luftfeuchte, Böigkeit, Wärme) zu einem Score 0..1.
 */
export interface FoehnAssessment {
  /** Score ≥ Schwellwert ⇒ als Föhn markiert. */
  isFoehn: boolean;
  /** 0..1 — Summe der gewichteten Indikatoren, normiert. */
  score: number;
  /** Kurztexte der erfüllten Indikatoren (für UI-Tooltip). */
  reasons: string[];
}

export interface PointForecast {
  query: {
    lat: number;
    lng: number;
    /** DEM elevation in metres at the query point (0 if DEM unavailable). */
    elevation: number;
    country: 'DE' | 'AT' | 'CH';
  };
  hours: PointForecastHour[];
  /** Wall-clock fetch time. */
  fetchedAt: number;
  /** Estimated lapse rate (°C/m) used for temperature elevation correction. */
  lapseRatePerM: number;
  /** Nearest live stations actually used in the blend (sorted by distance). */
  nearestStations: Array<{
    name?: string;
    source: string;
    distanceMeters: number;
    elevation: number | null;
  }>;
  /** Sources that responded successfully (regardless of weight). */
  sourcesAvailable: string[];
  /**
   * Phase FI (AP2): nur gesetzt, wenn die Vorhersage über den Cube-Pfad
   * (`pointSource: 'cube'`) gerechnet wurde — Achse, Provenienz, Flags und Zeiten des
   * Bündels. ADDITIV: der Live-Pfad schreibt das Feld nie. Die Form ist die von
   * `CubePathSummary` in `cubeSource.ts`; hier nur als offener Datensatz deklariert,
   * damit `types.ts` das Modul des Cube-Pfads nicht importiert (es hinge sonst an
   * jedem Verbraucher dieses Typs — und damit am Start-Chunk).
   */
  cube?: Record<string, unknown>;
}
