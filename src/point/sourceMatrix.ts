/**
 * sourceMatrix.ts — `QUELLENMATRIX.md` maschinenlesbar (Phase PD-A,
 * `audit/punktdaten-versorgung.md` §14).
 *
 * ── Warum das eine Datei ist und keine Prosa ────────────────────────────────
 * Die Quellenmatrix beantwortet für JEDEN Punkt und JEDE Vorhersagestunde die Frage,
 * welche Quelle trägt. Sie sagt selbst, warum das nicht am Land hängen darf:
 *
 *   „Zwei Punkte in Österreich brauchen unterschiedliche Quellen. Bregenz bekommt RV,
 *    CombiPrecip und ICON-CH1; Wien bekommt keines davon […]. Die Quellenauswahl muss
 *    also **geometrisch** über die Domain entschieden werden, nicht über das Land."
 *
 * Eine Prosa-Tabelle kann das nicht leisten — der Ingest muss es rechnen, und das
 * Produkt muss es ausweisen (Ehrlichkeit ist Produktprinzip). Deshalb steht die Matrix
 * hier als Daten, und `buildSourcesJson()` schreibt sie unverändert nach
 * `point/sources.json` ins Daten-Repo, wo Client und Edge sie lesen können.
 *
 * ── Was hier NICHT steht ────────────────────────────────────────────────────
 * Die nativen Schrittlisten. `QUELLENMATRIX.md` nennt Vorhersage*längen*, nicht
 * Schritt*folgen* (§21 (7)). Ob ICON-EU zwischen 78 und 120 h stündlich oder
 * dreistündlich liefert, steht dort nicht — und eine geratene Liste wäre genau der
 * Fehler aus SH3/V-BW-51: ein Verifier gegen selbst erfundene Werte ist grün und
 * trotzdem falsch. `steps` ist deshalb `null`, bis der Ingest es am Verzeichnis
 * gemessen hat; `stepsMeasured` sagt, ob das schon geschehen ist.
 */

/** Rechteckige Domäne in Grad. `null` = global. */
export interface SourceDomain {
  readonly latMin: number;
  readonly latMax: number;
  readonly lonMin: number;
  readonly lonMax: number;
}

export type SourceKind =
  /** Reguläres oder ikosaedrisches Modellgitter. */
  | 'grid'
  /** Ensemble mit Einzelmembern. */
  | 'ensemble'
  /** Ensemble, das NUR Perzentile veröffentlicht (C-LAEF ⚠³). */
  | 'percentiles'
  /** Punktquelle an festen Stationen (MOSMIX, E4). */
  | 'points'
  /** Radar-/Nowcast-Komposit. */
  | 'nowcast'
  /**
   * ANALYSE, keine Vorhersage — Datenassimilation für die Stunde 0 (KENDA-CH1,
   * INCA-Analyse). Gehört in dieselbe Klasse wie das Radar: Anker für den Anfang,
   * nicht Träger eines Vorhersagebands. Der Selbsttest prüft, dass eine Quelle mit
   * Horizont 0 auch so deklariert ist — sonst sähe sie aus wie ein Modell, das nichts
   * liefert, statt wie eine Analyse, die etwas anderes liefert.
   */
  | 'analysis';

export interface Source {
  readonly id: string;
  readonly name: string;
  readonly provider: 'DWD' | 'GeoSphere' | 'MeteoSchweiz' | 'ECMWF' | 'NOAA';
  readonly kind: SourceKind;
  /** `null` = global (deckt DACH ohne Einschränkung). */
  readonly domain: SourceDomain | null;
  /**
   * Sicherheitsabstand zum Domänenrand in km. ICON-CH ⚠²: „Empfehlung: Domain um
   * mindestens 20 km einschneiden, wie Open-Meteo es tut." Ein Wert am Rand des
   * lateralen Relaxationsbereichs ist laut MeteoSchweiz zufällig — er darf nicht
   * aussehen wie eine Vorhersage.
   */
  readonly edgeMarginKm: number;
  /** Zusätzliche geometrische Einschränkung aus einer Fußnote (⚠¹, ⚠⁴). */
  readonly clip: SourceDomain | null;
  /**
   * Reichweite um feste Standorte (Radarkomposite, ⚠¹): der Punkt gilt nur als gedeckt,
   * wenn er innerhalb `rangeKm` um EINEN der Standorte liegt — zusätzlich zu `domain` und
   * `clip`. Ein Komposit ist kein Kasten, sondern die Vereinigung von Kreisen.
   */
  readonly sites?: { readonly rangeKm: number; readonly points: ReadonlyArray<readonly [number, number]> } | null;
  /** Vorhersagelänge in Stunden je Laufstunde UTC. `default` gilt für alle übrigen. */
  readonly horizonH: { readonly default: number; readonly byRunHour?: Readonly<Partial<Record<number, number>>> };
  /** Laufstunden UTC, zu denen die Quelle überhaupt läuft. */
  readonly runHours: readonly number[];
  /** Ensemble-Member; 0 = deterministisch. */
  readonly members: number;
  /** Cube-Größen, die die Quelle nachweislich führt (`CUBE_VARS`-IDs). Leer = noch nicht ermittelt. */
  readonly vars: readonly string[];
  /** Native Schrittfolge in Stunden — `null`, solange ungemessen. */
  readonly steps: readonly number[] | null;
  readonly stepsMeasured: boolean;
  /** Vorhalt beim Anbieter in Stunden; `null` = anbieterabhängig/unbekannt. */
  readonly retentionH: number | null;
  /** Freies Archiv vorhanden? Wenn nicht, ist jeder Tag ohne eigenen Sammler verloren (§4). */
  readonly freeArchive: string | null;
  readonly licence: string;
  readonly attribution: string;
  /** Zugriffsweg — der Ingest liest ihn, das Audit auch. */
  readonly access: string;
  /** Adaptermodul im Repo, das die Quelle bereits liest. `null` = fehlt noch. */
  readonly adapter: string | null;
  readonly note?: string;
}

const G = (latMin: number, latMax: number, lonMin: number, lonMax: number): SourceDomain =>
  Object.freeze({ latMin, latMax, lonMin, lonMax });

const CC_BY_4 = 'CC BY 4.0';

/**
 * Die 17 Standorte des DWD-Radarverbunds (WGS84 lat, lon), Reichweite des Komposits 150 km.
 *
 * ⚠¹ Bis 2026-09-17 stand für RV ein `clip` bis 14,1 °E über die GANZE Breite: für
 * Ostösterreich richtig, für Ostsachsen/Brandenburg (Cottbus, Görlitz, Lindenberg, Manschnow,
 * Hoyerswerda, Lichtenhain) und Prag/Liberec falsch — und im Süden (Kärnten, Osttirol, Engadin,
 * Tessin, Genfersee) fehlte der Schnitt ganz. **Gemessen am rohen Komposit** (`radar/rv/
 * DE1200_RV2609171520.tar.bz2`, Lead 0, NaN = kein Radar, `audit/fusion-implementierung.md`
 * §9.12): die Standortregel trifft **99,53 % von 12 844 Rasterpunkten** (0,1°-Raster über der
 * Domäne), alle Abweichungen liegen bei 150 ± 2 km; um jeden einzeln prüfbaren Standort ist
 * das Komposit bei 140 km in jeder Richtung belegt und bei 160 km leer. Der alte Kasten lag an
 * 36 der 410 Archivpunkte falsch, die Standortregel an 2 (Randfälle 145/151 km).
 */
export const DWD_RADAR_SITES: ReadonlyArray<readonly [number, number]> = Object.freeze([
  [53.5644, 6.7484],   // Borkum
  [54.0044, 10.0468],  // Boostedt
  [51.1246, 13.7686],  // Dresden
  [49.5407, 12.4028],  // Eisberg
  [51.4055, 6.9671],   // Essen
  [47.8736, 8.0037],   // Feldberg
  [51.3112, 8.8020],   // Flechtdorf
  [52.4601, 9.6945],   // Hannover
  [48.1747, 12.1018],  // Isen
  [48.0421, 10.2192],  // Memmingen
  [50.5001, 11.1350],  // Neuhaus
  [50.1097, 6.5483],   // Neuheilenbach
  [49.9847, 8.7128],   // Offenthal
  [52.6486, 13.8581],  // Prötzel
  [54.1757, 12.0580],  // Rostock
  [48.5853, 9.7828],   // Türkheim
  [52.1601, 11.1761],  // Ummendorf
]);
export const DWD_RADAR_RANGE_KM = 150;

/**
 * DIE Quellenliste. Reihenfolge: Kurzfrist → Langfrist, wie in `QUELLENMATRIX.md` §1.
 * Domänen aus §2, Vorhaltezeiten aus §4, Lizenzen aus §5 — jeweils wörtlich übernommen.
 */
export const SOURCES: readonly Source[] = Object.freeze([
  // ── 0–3 h: Nowcast ───────────────────────────────────────────────────────
  {
    id: 'radvor_rv', name: 'RADVOR RV (+ RADOLAN RY/HG)', provider: 'DWD', kind: 'nowcast',
    domain: G(46.5, 55.9, 3.5, 15.7), edgeMarginKm: 0,
    // ⚠¹: Das DWD-Komposit reicht 150 km um die Radarstandorte — in Österreich nur bis
    // ca. 14,0–14,3 °E (Wien, Graz, Linz, Klagenfurt, Villach fallen heraus), in Sachsen und
    // Brandenburg aber bis zur polnischen Grenze und über Prag. Ein Kasten kann das nicht
    // sagen; die Standortregel (`sites`, gemessen s. DWD_RADAR_SITES) kann es.
    clip: null,
    sites: { rangeKm: DWD_RADAR_RANGE_KM, points: DWD_RADAR_SITES },
    horizonH: { default: 2 }, runHours: [], members: 0,
    vars: ['precip'], steps: null, stepsMeasured: false,
    retentionH: 48, freeArchive: null,
    licence: CC_BY_4, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de → Spiegel radar/rv/ im Daten-Repo', adapter: 'src/sources/dwdRadar.ts',
    note: '⚠¹ In Österreich nur im Westen (Bregenz, Kufstein, Salzburg, Innsbruck, Zell am See); für Ostösterreich trägt allein INCA. Vorhersagelänge vermutlich +120 min in 5-min-Schritten — Quellenmatrix §7 nennt sie ausdrücklich als ungeklärt.',
  },
  {
    id: 'inca', name: 'INCA Analyse / Nowcast', provider: 'GeoSphere', kind: 'nowcast',
    domain: G(45.5, 49.5, 8.10, 17.74), edgeMarginKm: 0, clip: null,
    horizonH: { default: 3 }, runHours: [], members: 0,
    // 2026-09-14 (AP5): `t2m` gestrichen — der Spiegel `radar/img/v1/inca` trägt NUR den
    // Niederschlag (RR als u8-PNG). Die INCA-Temperaturanalyse liest der Live-Anker der App
    // direkt (`src/pointForecast/sampleSources.ts`, `fetchIncaPoint`); im Daten-Repo liegt sie
    // nicht. Ein zweites PNG (T2m) wäre eine Erweiterung des Spiegels = Radar-Linie = STOPP & FRAGEN.
    vars: ['precip'], steps: null, stepsMeasured: false,
    retentionH: null, freeArchive: 'INCA-Analyse ab 2011',
    licence: CC_BY_4, attribution: 'Quelle: GeoSphere Austria',
    access: 'dataset.api.hub.geosphere.at (Rate-Limit 240/h, 5/s)', adapter: 'src/sources/geosphereInca.ts',
    note: 'Im Spiegel nur RR (Nowcast). Die INCA-Temperaturanalyse (t2m) wird NICHT gespiegelt; der Live-Pfad der App holt sie direkt.',
  },
  {
    id: 'combiprecip', name: 'CombiPrecip (+ PRECIP RZC)', provider: 'MeteoSchweiz', kind: 'nowcast',
    domain: G(43.6, 49.5, 2.7, 12.5), edgeMarginKm: 0, clip: null,
    horizonH: { default: 0 }, runHours: [], members: 0,
    vars: ['precip'], steps: null, stepsMeasured: false,
    retentionH: 14 * 24, freeArchive: null,
    licence: CC_BY_4, attribution: 'Quelle: MeteoSchweiz',
    access: 'data.geo.admin.ch / STAC', adapter: 'src/sources/meteoSwissRadar.ts',
  },

  // ── 0–48 h: Konvektionsauflösend ─────────────────────────────────────────
  {
    id: 'icon_d2', name: 'ICON-D2', provider: 'DWD', kind: 'grid',
    domain: G(43.2, 58.1, -3.9, 20.3), edgeMarginKm: 0, clip: null,
    horizonH: { default: 48 }, runHours: [0, 3, 6, 9, 12, 15, 18, 21], members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'clcl', 'clcm', 'clch', 'ps', 'snowlmt'],
    steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de/weather/nwp/v1/m/icon-d2/p/<PARAM>/r/<RUN>/s/… — rohes GRIB2, icosahedral, single- und model-level',
    adapter: 'src/sources/iconD2TempSource.ts u. a.',
    note: 'Trägt als einzige Quelle die Modelllevel-Temperatur regulär interpoliert (65 Level × 49 Schritte) — die Grundlage der Profilfelder (PAP 2).',
  },
  {
    id: 'icon_d2_eps', name: 'ICON-D2-EPS', provider: 'DWD', kind: 'ensemble',
    domain: G(43.2, 58.1, -3.9, 20.3), edgeMarginKm: 0, clip: null,
    horizonH: { default: 48 }, runHours: [0, 3, 6, 9, 12, 15, 18, 21], members: 20,
    // vars am VERZEICHNIS gemessen (2026-09-09, opendata.dwd.de/weather/nwp/icon-d2-eps/grib/00/):
    // t_2m td_2m u_10m v_10m vmax_10m tot_prec clct clcl clcm clch ps — die Registry nannte
    // vorher nur vier davon, und damit haetten td2m/gust/ps nie ein sigma_ens bekommen.
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'clcl', 'clcm', 'clch', 'ps'], steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de — nur icosahedral, ALLE Member in EINER Datei je (Größe, Schritt)',
    adapter: 'scripts/point/adapters/dwdEps.mjs',
    note: '⚠ Gemessen (2026-09-11, PD-B8): 13,4 MiB je (Größe, Schritt), 20 Nachrichten à 542 040 Zellen. '
      + 'Weil die Datei gebündelt UND bz2-gepackt ist, lässt sich KEINE Teilmenge der Member holen — '
      + 'stündlich wäre Stufe 1 allein über 5 GiB je Lauf, deshalb sechsstündlich und fünf Größen. '
      + '⚠ `tot_prec` kommt in VIERTELSTUNDEN: die Datei zum Schritt 006 trägt 80 Nachrichten = 20 Member × '
      + 'vier Akkumulationen, die um +6:00, +6:15, +6:30 und +6:45 enden. Gefiltert wird auf das Intervall-ENDE, '
      + 'nicht auf die Länge (`vmax_10m` ist das Maximum der Vorstunde, Spanne immer 60 min). '
      + '⚠ Trägt NICHTS zum Mittel bei: das Ensemble-Mittel ist derselbe Modelllauf wie ICON-D2 (V-PD-9). '
      + 'Führt KEIN snowlmt — dessen σ_ens-Ebene gibt es allein wegen ICON-CH (§41.5).',
  },
  {
    id: 'icon_ch1_eps', name: 'ICON-CH1-EPS', provider: 'MeteoSchweiz', kind: 'ensemble',
    // Am Konstanten-Asset gemessen (2026-09-10): 1 147 980 Zellen,
    // -0,817…50,501 — die Registry-Hülle stimmt hier, anders als bei C-LAEF.
    domain: G(42.028, 50.501, -0.817, 17.711), edgeMarginKm: 20, clip: null,
    // ⚠ Laufabhängig wie ICON-EU (⚠⁵), am Katalog gemessen (2026-09-10):
    // 00/06/09/12/18/21z tragen 33 h, **03z trägt 45 h**. Für 15z war zur Messzeit
    // noch nichts publiziert (Lauf 2 h alt), der Wert ist dort ungemessen.
    horizonH: { default: 33, byRunHour: { 3: 45 } }, runHours: [0, 3, 6, 9, 12, 15, 18, 21], members: 11,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'clcl', 'clcm', 'clch', 'ps', 'snowlmt'],
    steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: CC_BY_4, attribution: 'Quelle: MeteoSchweiz',
    access: 'STAC data.geo.admin.ch → vorsignierte S3-Hrefs auf rgw.cscs.ch. Im Browser CORS-blockiert (→ /_cscs), in Node direkt. HEAD antwortet 403, nur GET/Range-GET sind signiert.',
    adapter: 'scripts/point/adapters/meteoswiss.mjs',
    note: '⚠ ALLES HIER IST AM OBJEKT GEMESSEN (2026-09-10, PD-B6); die vorige Fassung lag zweifach daneben. (1) vars führte nur fünf Größen — sie stammten aus WANTED_STAC des Kartenclients, also aus einem VERBRAUCHER, nicht aus dem Katalog. Das Collection-Asset params_icon-ch1-eps.csv führt alle zwölf Ziel-Größen, ctrl liefert sie auch alle. (2) horizonH war als EINE Zahl geführt; gemessen ist der Horizont laufabhängig — 33 h, außer 03z mit 45 h. ⚠ TOT_PREC ist laufakkumuliert in mm (0…155 gemessen) — die CSV-Spalte „Standard Unit“ sagt kg m-2 s-1 und ist falsch. ⚠ SNOWLMT ist bitmap-maskiert (270 559 von 283 876 Zellen bei CH2): wo kein Niederschlag fällt, gibt es keine Schneefallgrenze — MISSING, nicht 0. ⚠ Kosten gemessen: 26,4 MiB je Schritt (12 Größen à 2,24 MiB) — stündlich wären das 1,21 GiB je Lauf, deshalb dreistündlich in Stufe 1. ⚠² Laut Quellenmatrix in Ostösterreich nicht nutzbar. Die Begründung lässt sich aus der Bounding-Box NICHT nachrechnen — s. CH_EDGE_DISCREPANCY. ⚠ KORRIGIERT in PD-B6: die vorige Notiz sagte „die Zuordnung entscheidet, nicht die Hülle“ — das widerspricht §2 der Matrix, die ICON-CHs Abdeckung von DE und AT ausdrücklich tabelliert und wörtlich verlangt: „Die Quellenauswahl muss also geometrisch über die Domain entschieden werden, nicht über das Land.“ Der Cube folgt §2, wie bei jeder anderen Quelle. Folge: München und Wien bekommen ICON-CH1 mit — für Wien sind das 99 km bis zur Hülle, also nicht die Randlage aus ⚠². Der echte Wächter gegen die zu großzügige Rechteck-Hülle ist ohnehin die Entfernungsgrenze des Nachbarindex (PD-B4b): gemessen bleiben 63 von 23 203 erlaubten Zellen (0,3 %) leer, statt einen Randwert zu erben.',
  },
  {
    id: 'claef', name: 'C-LAEF AlpeAdria (1 km)', provider: 'GeoSphere', kind: 'grid',
    domain: G(43.002, 51.498, 5.0317, 22.568), edgeMarginKm: 0, clip: null,
    horizonH: { default: 60 }, runHours: [0, 3, 6, 9, 12, 15, 18, 21], members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'snowlmt'],
    steps: Array.from({ length: 61 }, (_, i) => i), stepsMeasured: true,
    retentionH: 18, freeArchive: null,
    licence: CC_BY_4, attribution: 'Quelle: GeoSphere Austria',
    access: 'dataset.api.hub.geosphere.at → /grid/forecast/nwp-v2-1h-1km. HDF5 (netcdf-Ausgabe), reguläres lat/lon-Gitter 0,009° × 0,0135°, max. 10 Mio Datenpunkte je Anfrage',
    adapter: 'scripts/point/adapters/geosphere.mjs',
    note: 'Deterministischer Lauf; die Perzentil-Variante ist ein EIGENER Datensatz (claef_eps). ⚠ ALLES HIER IST AM OBJEKT GEMESSEN (2026-09-09), die vorige Fassung lag mehrfach daneben: Läufe sind DREIstündlich (nicht [0,6,12,18]), `forecast_length: 61` ⇒ Stunden 0…60, Vorhalt 6 Reftimes ≈ 18 h, und der Parametersatz führt td2m/gust/snowlmt sehr wohl. ⚠ KEIN `ps` — die Quelle hat nur `msl` (auf Meeresniveau reduziert); in die ps-Ebene geschrieben stünden auf der Zugspitze 1013 statt 700 hPa. ⚠ Kein clcl/clcm/clch, nur tcc. ⚠ `td2m` ist ABGELEITET (Magnus aus 2t + 2r), nicht gelesen. ⚠ `tp` ist die STUNDENSUMME („in the last forecast interval"), nicht laufakkumuliert wie bei ICON/ECMWF. ⚠ Drei verschiedene int16-Skalen in derselben Datei (2t 0,1 · 2r/tcc/msl 0,01 · tp 0,001), und jsfive liest die Attribute nicht — die Skalen sind gegen die geojson-Ausgabe derselben Zelle gemessen. Latenz gemessen: um 19:55 UTC war der neueste Lauf 15:00, also ≈ 4,9 h.',
  },
  {
    id: 'claef_eps', name: 'C-LAEF-EPS', provider: 'GeoSphere', kind: 'percentiles',
    domain: G(43.002, 51.498, 5.0317, 22.568), edgeMarginKm: 0, clip: null,
    horizonH: { default: 60 }, runHours: [0, 3, 6, 9, 12, 15, 18, 21], members: 0,
    // ⚠ `vars` sind hier die Größen, für die die Quelle QUANTILE liefert — sie
    // trägt bewusst NICHTS zum Mittel bei (s. note). Gemessen am Katalog, nicht
    // übernommen: der Datensatz führt 14 Parameter, davon passen sieben auf
    // Cube-Größen.
    vars: ['t2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'snowlmt'],
    steps: Array.from({ length: 61 }, (_, i) => i), stepsMeasured: true,
    retentionH: 12, freeArchive: null,
    licence: CC_BY_4, attribution: 'Quelle: GeoSphere Austria',
    access: 'dataset.api.hub.geosphere.at → /grid/forecast/ensemble-v2-1h-1km (netcdf, gleiches Gitter wie der deterministische Lauf)',
    adapter: 'scripts/point/adapters/geosphere.mjs',
    note: '⚠ AM OBJEKT GEMESSEN (2026-09-10, PD-B7); die vorige Fassung lag dreifach daneben: Läufe sind DREIstündlich (nicht [0,6,12,18]), der Vorhalt sind 4 Reftimes ≈ 12 h (stand auf null), und vars führte vier statt sieben Größen. ⚠ Diese Quelle geht NICHT ins Mittel: ihr p50 ist derselbe Modelllauf wie `claef`, den der Cube schon ingestiert — als zweiter „unabhängiger“ Wert ließe sie σ_div schrumpfen (derselbe Grund wie V-PD-9 bei den ECMWF-Kontrollläufen). Sie schreibt ausschließlich die Ebenen `<var>_q10`/`_q90`. ⚠ KEIN td2m: für den Median lässt sich der Taupunkt aus 2t und 2r ableiten, für ein QUANTIL nicht — das q10 des Taupunkts ist nicht Magnus(q10 der Temperatur, q10 der Feuchte). ⚠ KEIN ps (nur msl), kein clcl/clcm/clch (führt der Datensatz nicht). ⚠ Skalen einzeln gemessen: 2t/10u/10v/10fg/snowlmt 0,1 · tcc 0,01 · tp 0,001 — tp an einer NASSEN Zelle, weil beide Quantile im Trockenen 0 sind. ⚠³ Liefert KEINE Einzelmember, nur P10/P50/P90 je Parameter. Für kalibrierte Bänder reicht das, für member-basiertes Post-Processing (EMOS/BMA) nicht — und für σ_ens auch nicht, weil eine Spannweite kein Spread ist.',
  },

  // ── 48–120 h: Mittelfrist ────────────────────────────────────────────────
  {
    id: 'icon_eu', name: 'ICON-EU', provider: 'DWD', kind: 'grid',
    domain: G(29.5, 70.5, -23.5, 62.5), edgeMarginKm: 0, clip: null,
    // ⚠⁵: 00/06/12/18 UTC → 120 h; 03/09/15/21 UTC → nur 48 h.
    horizonH: { default: 120, byRunHour: { 3: 48, 9: 48, 15: 48, 21: 48 } },
    runHours: [0, 3, 6, 9, 12, 15, 18, 21], members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'clcl', 'clcm', 'clch', 'ps', 'snowlmt'],
    steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: 'nur ab 2026-02 (~7 Monate)',
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de/weather/nwp/v1/m/icon-eu/p/<PARAM>/r/<RUN>/s/… — rohes GRIB2, icosahedral',
    adapter: 'scripts/point/adapters/',
    note: '⚠⁵ Für die Hälfte aller Läufe klafft zwischen 48 h und 120 h eine Lücke, die aus ICON global oder IFS gefüllt werden muss.',
  },
  {
    id: 'icon_eu_eps', name: 'ICON-EU-EPS', provider: 'DWD', kind: 'ensemble',
    domain: G(29.5, 70.5, -23.5, 62.5), edgeMarginKm: 0, clip: null,
    horizonH: { default: 120, byRunHour: { 3: 48, 9: 48, 15: 48, 21: 48 } },
    runHours: [0, 6, 12, 18], members: 40,
    // gemessen: t_2m u_10m v_10m vmax_10m tot_prec clct ps — KEIN td_2m, keine Schichtwolken.
    vars: ['t2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'ps'], steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de — gebündelt, 40 Member je Datei',
    adapter: 'scripts/point/adapters/dwdEps.mjs',
    note: '⚠ Gemessen (2026-09-11, PD-B8): 9,1 MiB je (Größe, Schritt) ⇒ zwölfstündlich in Stufe 2. '
      + 'Führt als einziges der drei KEINEN Taupunkt (am Verzeichnis ausgezählt) und kein snowlmt. '
      + 'Trägt NICHTS zum Mittel bei (V-PD-9).',
  },
  {
    id: 'icon_ch2_eps', name: 'ICON-CH2-EPS', provider: 'MeteoSchweiz', kind: 'ensemble',
    // Am Konstanten-Asset gemessen (2026-09-10): 283 876 Zellen,
    // -0,769…17,678 °E / 42,079…50,479 °N.
    domain: G(42.079, 50.479, -0.769, 17.678), edgeMarginKm: 20, clip: null,
    horizonH: { default: 120 }, runHours: [0, 6, 12, 18], members: 21,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'clcl', 'clcm', 'clch', 'ps', 'snowlmt'],
    steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: CC_BY_4, attribution: 'Quelle: MeteoSchweiz',
    access: 'STAC data.geo.admin.ch → vorsignierte S3-Hrefs auf rgw.cscs.ch (in Node direkt, im Browser über /_cscs)',
    adapter: 'scripts/point/adapters/meteoswiss.mjs',
    note: '⚠ Am Objekt gemessen (2026-09-10, PD-B6) wie ICON-CH1 — alle zwölf Größen, nicht fünf. '
      + 'Deutlich billiger als CH1: 6,5 MiB je Schritt gegen 26,4, deshalb in Stufe 2 ohne Vergröberung (die Stufe ist ohnehin dreistündlich). '
      + 'Vorhalt gemessen: 4 Läufe, also 6-stündlich über 24 h. Der ctrl-Member geht ins Mittel — er dupliziert KEINE andere ingestierte Quelle, '
      + 'anders als der IFS-ENS-Kontrolllauf, der IFS HRES ist (V-PD-9). Die perturbed-Member sind PD-B8.',
  },
  {
    id: 'mosmix_s', name: 'MOSMIX-S', provider: 'DWD', kind: 'points',
    domain: null, edgeMarginKm: 0, clip: null,
    horizonH: { default: 240 }, runHours: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'ps'],
    steps: null, stepsMeasured: false,
    retentionH: 48, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de/weather/local_forecasts/mos/MOSMIX_S/all_stations/kml/MOSMIX_S_LATEST_240.kmz — ALLE Stationen in EINER Datei, stündlich (am Verzeichnis geprüft 2026-09-09)',
    adapter: null,
    note: 'Stündlich statt viermal täglich, dafür weniger Parameter als MOSMIX-L. Eine Datei für alle Stationen: gut für einen Sammler, schlecht für eine Einzelabfrage.',
  },
  {
    id: 'mosmix_l', name: 'MOSMIX-L', provider: 'DWD', kind: 'points',
    domain: null, edgeMarginKm: 0, clip: null,
    // Alle vier Angaben am echten Verzeichnis gemessen (PD-B9, 2026-09-11) — die
    // Registry lag an jeder daneben. Läufe: NUR 03/09/15/21 UTC (acht standen hier,
    // vier sind es). Horizont: die Achse trägt 247 Schritte bis +247 h, stündlich
    // durchgehend. `ps` NICHT: MOSMIX führt `PPPP`, und das ist auf Meeresniveau
    // reduziert (München 515 m 1019,3 hPa gegen Schleswig 47 m 1017,5; Zugspitze gar
    // kein Wert) — derselbe Fall wie C-LAEF.
    horizonH: { default: 247 }, runHours: [3, 9, 15, 21], members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'clcl', 'clcm', 'clch'],
    // Die native Schrittfolge, am echten Lauf ausgezaehlt: 1…247 h, durchgehend
    // stuendlich (Histogramm der Differenzen: 246 x 1 h, sonst nichts).
    steps: Array.from({ length: 247 }, (_, i) => i + 1), stepsMeasured: true,
    retentionH: 48, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de/weather/local_forecasts/mos/MOSMIX_L/all_stations/kml/MOSMIX_L_LATEST.kmz — ALLE Stationen in EINER KMZ (76 MiB gepackt, 1750 MiB entpackt, am 2026-09-11 gemessen). Die frühere Angabe „KMZ je Station“ war nicht falsch, aber unvollständig: single_stations/ gibt es auch, wäre für 3071 Stationen aber 3071 Abrufe.',
    adapter: 'scripts/point/mosmix.mjs + scripts/point/build-stations.mjs (Produkt point/stations/)',
    note: 'Stationsnetz weltweit; im Cube-Ausschnitt **3071** Stationen, davon 281 im WMO-Block 10 (DE), 120 im Block 11 (AT), 122 im Block 06 (CH) — am echten Lauf gezählt, nicht aus §7 der Quellenmatrix übernommen. ⚠ Veröffentlicht bei Lauf + 72…79 min (2026-09-14 gemessen: 73…76 min). Der Punkt-Cron lief bis 2026-09-14 bei Lauf + 50 min — der gleichzeitige Lauf war NIE erreichbar (V-PD-28, ageH 7,06); die Vorlage liegt seither bei Lauf + 90 min (`30 4,10,16,22`, Rand 14–17 min), die Kopie ins Daten-Repo ist Jans Gate. PAMORE schließt MOSMIX aus, es gibt also KEIN freies Archiv.',
  },

  // ── 120–336 h: Langfrist ─────────────────────────────────────────────────
  {
    id: 'icon_global', name: 'ICON global', provider: 'DWD', kind: 'grid',
    domain: null, edgeMarginKm: 0, clip: null,
    // ⚠⁶: 00/12 UTC → 180 h; 06/18 UTC → 120 h.
    horizonH: { default: 180, byRunHour: { 6: 120, 18: 120 } },
    runHours: [0, 6, 12, 18], members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'precip', 'clct', 'ps'], steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de/weather/nwp/v1/m/icon/p/<PARAM>/r/<RUN>/s/… — rohes GRIB2, icosahedral (GDT 101, ~2,95 M Zellen)',
    adapter: 'scripts/point/adapters/',
  },
  {
    id: 'icon_eps_global', name: 'ICON-EPS global', provider: 'DWD', kind: 'ensemble',
    domain: null, edgeMarginKm: 0, clip: null,
    horizonH: { default: 180, byRunHour: { 6: 120, 18: 120 } },
    runHours: [0, 6, 12, 18], members: 40,
    // gemessen: t_2m td_2m u_10m v_10m vmax_10m tot_prec clct ps relhum_2m.
    vars: ['t2m', 'td2m', 'u10', 'v10', 'gust', 'precip', 'clct', 'ps'], steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de — gebündelt, 40 Member je Datei',
    adapter: 'scripts/point/adapters/dwdEps.mjs',
    note: '⚠ Gemessen (2026-09-11, PD-B8): **34,8 MiB** je (Größe, Schritt) — die teuerste der drei '
      + 'DWD-Ensembles. Deshalb 24-stündlich und nur t2m + precip. Trotzdem die wichtigste: jenseits 180 h '
      + 'gibt es heute sonst GAR KEINE Unsicherheitsinformation (§33.4). Billiger als die ECMWF-Ensembles '
      + 'für dieselbe Aussage (IFS-ENS 55,8 MiB, AIFS-ENS 65,1 MiB je Größe und Schritt, als 50 getrennte '
      + 'Byte-Bereiche). Trägt NICHTS zum Mittel bei (V-PD-9).',
  },
  {
    id: 'aicon', name: 'AICON (KI, 13 km)', provider: 'DWD', kind: 'grid',
    domain: null, edgeMarginKm: 0, clip: null,
    horizonH: { default: 180 }, runHours: [0, 6, 12, 18], members: 0,
    vars: ['t2m', 'u10', 'v10', 'precip'], steps: null, stepsMeasured: false,
    retentionH: 24, freeArchive: null,
    licence: `${CC_BY_4} / GeoNutzV`, attribution: 'Datenbasis: Deutscher Wetterdienst',
    access: 'opendata.dwd.de/weather/nwp/v1/m/aicon/p/<PARAM>/r/<RUN>/s/… — rohes GRIB2, icosahedral wie ICON global',
    adapter: 'src/sources/aiconSource.ts',
    note: 'Vorhalt nur der laufende Tag, kein freies Archiv — für die Verifikation ab Tag 1 selbst zu sammeln (§4). Kein CLCT.',
  },
  {
    id: 'ifs_hres', name: 'IFS HRES', provider: 'ECMWF', kind: 'grid',
    domain: null, edgeMarginKm: 0, clip: null,
    // ⚠⁷: 00/12 UTC (`oper`) → 360 h; 06/18 UTC (`scda`) → 144 h.
    horizonH: { default: 360, byRunHour: { 6: 144, 18: 144 } },
    runHours: [0, 6, 12, 18], members: 0,
    vars: ['t2m', 'td2m', 'u10', 'v10', 'precip', 'clct', 'ps'], steps: null, stepsMeasured: false,
    retentionH: 3 * 24, freeArchive: 's3://ecmwf-forecasts ab 2023-01-18',
    licence: CC_BY_4, attribution: 'ECMWF Open Data (ECMWF Terms of Use)',
    access: 'data.ecmwf.int/forecasts — GRIB2 + .index-Sidecar (JSON-Lines mit _offset/_length) ⇒ HTTP-Range je Parameter',
    adapter: 'src/sources/ecmwfIfsSource.ts',
    note: '⚠⁷ Für 240–336 h stehen nur die beiden Hauptläufe zur Verfügung.',
  },
  {
    id: 'ifs_ens', name: 'IFS ENS', provider: 'ECMWF', kind: 'ensemble',
    domain: null, edgeMarginKm: 0, clip: null,
    // Am Katalog gemessen (PD-B10, 2026-09-11): nur 00z/12z reichen bis 360 h,
    // 06z/18z enden bei 144 h (180 h: 404) — dieselbe Aufteilung wie IFS HRES.
    horizonH: { default: 360, byRunHour: { 6: 144, 18: 144 } }, runHours: [0, 6, 12, 18], members: 51,
    // Am `.index` gemessen (…-144h-enfo-ef.index): 2t 2d 10u 10v tp tcc sp liegen vor.
    // Boe NUR als `10fg3` (3-stuendlich), nicht als `10fg` wie im deterministischen Lauf —
    // die Parametertabelle in ecmwf.mjs findet sie deshalb heute nicht (PD-B8).
    vars: ['t2m', 'td2m', 'u10', 'v10', 'precip', 'clct', 'ps'], steps: null, stepsMeasured: false,
    retentionH: 3 * 24, freeArchive: 's3://ecmwf-forecasts ab 2023-01-18',
    licence: CC_BY_4, attribution: 'ECMWF Open Data (ECMWF Terms of Use)',
    access: 'data.ecmwf.int/forecasts — 50 gestörte Member (pf 1…50) als getrennte Byte-Bereiche, KEIN Kontrolllauf in enfo-ef; mehrere Bereiche in EINER Anfrage (HTTP 206 multipart/byteranges, gemessen 50 Bereiche / 31,55 MiB / 3,6 s). Je Member 2t 0,63 MiB, tp 1,05 MiB.',
    adapter: 'scripts/point/adapters/ecmwfEns.mjs (σ_ens: t2m + precip, 48-h-Raster); Kartenlinie: src/sources/ecmwfIfsSource.ts',
    note: 'Die tragende Quelle für 240–336 h und die einzige mit 51 Membern ⇒ σ_ens im Langfristbereich. Seit PD-B10 (§45) liefert sie σ_ens für t2m und Niederschlag jenseits 180 h. 51 im System, 50 lesbar: der Kontrolllauf liegt nicht in enfo-ef.',
  },
  {
    id: 'aifs_single', name: 'AIFS Single', provider: 'ECMWF', kind: 'grid',
    domain: null, edgeMarginKm: 0, clip: null,
    horizonH: { default: 360 }, runHours: [0, 6, 12, 18], members: 0,
    vars: ['t2m', 'u10', 'v10', 'precip'], steps: null, stepsMeasured: false,
    retentionH: 3 * 24, freeArchive: 's3://ecmwf-forecasts ab 2023-01-18',
    licence: CC_BY_4, attribution: 'ECMWF Open Data (ECMWF Terms of Use)',
    access: 'data.ecmwf.int/forecasts (Modellpfad aifs-single)', adapter: 'src/sources/ecmwfIfsSource.ts',
  },
  {
    id: 'aifs_ens', name: 'AIFS ENS', provider: 'ECMWF', kind: 'ensemble',
    domain: null, edgeMarginKm: 0, clip: null,
    horizonH: { default: 360 }, runHours: [0, 6, 12, 18], members: 51,
    vars: ['t2m', 'u10', 'v10', 'precip'], steps: null, stepsMeasured: false,
    retentionH: 3 * 24, freeArchive: 's3://ecmwf-forecasts ab 2023-01-18',
    licence: CC_BY_4, attribution: 'ECMWF Open Data (ECMWF Terms of Use)',
    access: 'data.ecmwf.int/forecasts (Modellpfad aifs-ens)', adapter: 'src/sources/ecmwfIfsSource.ts',
  },
  {
    id: 'kenda_ch1', name: 'KENDA-CH1', provider: 'MeteoSchweiz', kind: 'analysis',
    domain: G(42.0, 50.5, -0.8, 17.7), edgeMarginKm: 20, clip: null,
    horizonH: { default: 0 }, runHours: [], members: 0,
    vars: ['t2m', 'u10', 'v10', 'precip'], steps: null, stepsMeasured: false,
    retentionH: null, freeArchive: null,
    licence: CC_BY_4, attribution: 'Quelle: MeteoSchweiz',
    access: 'STAC ch.meteoschweiz.ogd-analysis-kenda-ch1 (am Katalog geprüft 2026-09-09)',
    adapter: null,
    note: 'Eine ANALYSE, keine Vorhersage — die Collection heißt selbst `ogd-analysis`. Sie gehört damit in dieselbe Klasse wie INCA-Analyse und Radar: Anker für die Stunde 0, nicht Träger eines Vorhersagebands. Horizont deshalb 0.',
  },
  {
    id: 'gfs', name: 'NOAA GFS / GEFS', provider: 'NOAA', kind: 'grid',
    domain: null, edgeMarginKm: 0, clip: null,
    horizonH: { default: 384 }, runHours: [0, 6, 12, 18], members: 0,
    vars: ['t2m', 'u10', 'v10', 'precip', 'clct'], steps: null, stepsMeasured: false,
    retentionH: null, freeArchive: 'ab 2021 (GFS) bzw. 2017 (GEFS)',
    licence: 'Public Domain', attribution: 'NOAA (Attribution erbeten)',
    access: 'NOAA-S3 mit .idx-Byte-Bereichen', adapter: 'src/sources/gfs2dSource.ts',
    note: 'In der Quellenmatrix §1 nicht als tragende Quelle geführt — hier als benannter Rückfall, weil das Repo den Adapter bereits hat und GFS als einzige Langfristquelle ein tiefes freies Archiv besitzt.',
  },
]);

export const SOURCE_BY_ID: Readonly<Record<string, Source>> = Object.freeze(
  Object.fromEntries(SOURCES.map((s) => [s.id, s])),
);

/**
 * Ein gemessener Widerspruch in `QUELLENMATRIX.md` ⚠², festgehalten statt geglättet.
 *
 * Die Fußnote begründet die Unbrauchbarkeit von ICON-CH1 in Ostösterreich damit, dass
 * „die Ostspitze Österreichs […] nur ~15–20 km vom Rand entfernt" liege. Nachgerechnet
 * an der in §2 angegebenen Domäne (Ostrand 17,7 °E) und der Ostspitze Österreichs
 * (Deutsch Jahrndorf, 17,16 °E / 48,0 °N, 1° Länge = 74,49 km): **40,2 km**, nicht 15–20.
 *
 * Die wahrscheinliche Ursache: ICON-CH läuft auf einem **rotierten Pol**; „42,0–50,5 °N /
 * 0,8 °W–17,7 °E" ist die HÜLLE dieses Gitters, nicht sein Rand bei 48 °N. Der echte Rand
 * verläuft dort weiter westlich. Damit ist die Fußnote plausibel und die Bounding-Box
 * trotzdem das falsche Werkzeug: eine Hülle überschätzt die Abdeckung in den Ecken.
 *
 * Konsequenz für den Code: die Abdeckung von ICON-CH wird **nicht** aus der Hülle
 * entschieden, sondern aus der Länderzuordnung in §1 — dort steht ICON-CH nur in der
 * CH-Spalte. `MATRIX_BANDS` ist deshalb kein Zierrat, sondern der Ersatz für eine
 * Geometrie, die die Quellenmatrix nicht hergibt. Quellenmatrix §7 nennt genau das als
 * offenen Punkt: „Praktisch nutzbarer Rand der ICON-CH-Domain in Ostösterreich: 20 km
 * Einschnitt ist eine Annahme nach Open-Meteo-Vorbild, keine Messung." → V-PD-5
 */
export const CH_EDGE_DISCREPANCY = Object.freeze({
  claimedKm: [15, 20] as const,
  measuredKm: 40.2,
  atLat: 48.0,
  atLon: 17.16,
  domainEastLon: 17.7,
  reason: 'rotierter Pol: 17,7 °E ist die Hülle des Gitters, nicht der Rand bei 48 °N',
  improvement: 'V-PD-5',
});

/**
 * Namen, die `QUELLENMATRIX.md` §1 eigenständig nennt, die hier aber bewusst zu einer
 * Quelle zusammengefasst sind — mit dem Grund, nicht nur der Zuordnung.
 *
 * Ohne diese Tabelle wäre die Zusammenfassung unsichtbar: `RADOLAN RY, HG` stünde in
 * der Matrix und in keiner Registry, und niemand könnte sagen, ob das Absicht ist oder
 * ein Loch. `verify:point-data` liest die Matrix und löst JEDEN dort genannten Namen
 * über diese Tabelle auf — ein neuer Name im Dokument macht den Verifier rot.
 */
export const MATRIX_ALIASES: Readonly<Record<string, { id: string; why: string }>> = Object.freeze({
  'RADOLAN RY': { id: 'radvor_rv', why: 'Dieselbe DE1200-Kachelung und derselbe Spiegel wie RV; RY ist die Analyse, RV die Extrapolation.' },
  'RADOLAN HG': { id: 'radvor_rv', why: 'wie RY — Niederschlagsart statt Rate, gleicher Transportweg.' },
  RADOLAN: { id: 'radvor_rv', why: 'Sammelname für RY/HG, s. o.' },
  HG: { id: 'radvor_rv', why: 'In der Matrix als „RADOLAN RY, HG" geschrieben — nach dem Komma bleibt der nackte Produktname stehen.' },
  'INCA Nowcast': { id: 'inca', why: 'Die Registry führt Analyse und Nowcast als eine Quelle („INCA Analyse / Nowcast"), weil beide über denselben GeoSphere-Endpunkt und denselben Spiegel kommen.' },
  RV: { id: 'radvor_rv', why: 'Kurzform von RADVOR RV in der AT-Spalte (⚠¹).' },
  'PRECIP RZC': { id: 'combiprecip', why: 'RZC ist das Radar-Produkt, CombiPrecip die eichkorrigierte Kombination; im Repo liegen beide unter radar/img/v1/rzc.' },
  IFS: { id: 'ifs_hres', why: 'In der 120–180-h-Zeile ohne Zusatz genannt; gemeint ist der deterministische Lauf.' },
  'ICON-D2-RUC': { id: 'icon_d2', why: 'Stündlicher Rapid Update Cycle desselben ICON-D2 (⚠⁸); kein Cube-Eingang, sondern eigenes Produkt ruc/v1, das nur die 5-min-Form in der Stunde von buscosun Fusion liefert.' },
});

// ---------------------------------------------------------------------------
// §1 der Quellenmatrix, wörtlich transkribiert
// ---------------------------------------------------------------------------

export type Country = 'DE' | 'AT' | 'CH';

export interface MatrixBand {
  readonly fromH: number;
  readonly toH: number;
  readonly byCountry: Readonly<Record<Country, {
    readonly primary: readonly string[];
    readonly secondary: readonly string[];
  }>>;
}

/**
 * Die Tabelle aus `QUELLENMATRIX.md` §1 — Zeile für Zeile, **fett** = `primary`.
 *
 * Warum sie neben `SOURCES` steht: die Matrix trifft zwei verschiedene Aussagen.
 * `SOURCES.domain` sagt, wo eine Quelle physisch Werte hat; diese Tabelle sagt, wo sie
 * **eingesetzt werden soll**. Die beiden fallen auseinander, wo eine Domänenhülle mehr
 * verspricht als das Gitter hält (s. `CH_EDGE_DISCREPANCY`). Der Ingest schneidet beides:
 * zugeordnet UND geometrisch gedeckt UND innerhalb des Horizonts.
 */
export const MATRIX_BANDS: readonly MatrixBand[] = Object.freeze([
  { fromH: 0, toH: 3, byCountry: {
    DE: { primary: ['radvor_rv', 'icon_d2'], secondary: [] },
    AT: { primary: ['inca', 'icon_d2'], secondary: ['radvor_rv'] },
    CH: { primary: ['combiprecip', 'icon_ch1_eps'], secondary: [] },
  } },
  { fromH: 3, toH: 33, byCountry: {
    DE: { primary: ['icon_d2'], secondary: ['icon_d2_eps', 'mosmix_l'] },
    AT: { primary: ['claef'], secondary: ['icon_d2', 'mosmix_l'] },
    CH: { primary: ['icon_ch1_eps'], secondary: ['icon_d2'] },
  } },
  { fromH: 33, toH: 48, byCountry: {
    DE: { primary: ['icon_d2'], secondary: ['icon_d2_eps', 'mosmix_l'] },
    AT: { primary: ['claef'], secondary: ['icon_d2', 'mosmix_l'] },
    CH: { primary: ['icon_ch2_eps'], secondary: ['icon_d2'] },
  } },
  { fromH: 48, toH: 60, byCountry: {
    DE: { primary: ['icon_eu'], secondary: ['icon_eu_eps', 'mosmix_l'] },
    AT: { primary: ['claef'], secondary: ['icon_eu', 'mosmix_l'] },
    CH: { primary: ['icon_ch2_eps'], secondary: ['icon_eu'] },
  } },
  { fromH: 60, toH: 120, byCountry: {
    DE: { primary: ['icon_eu'], secondary: ['icon_eu_eps', 'mosmix_l'] },
    AT: { primary: ['icon_eu'], secondary: ['icon_eu_eps', 'mosmix_l'] },
    CH: { primary: ['icon_ch2_eps'], secondary: ['icon_eu'] },
  } },
  { fromH: 120, toH: 180, byCountry: {
    DE: { primary: ['icon_global', 'aicon'], secondary: ['icon_eps_global', 'mosmix_l', 'ifs_hres'] },
    AT: { primary: ['icon_global', 'aicon'], secondary: ['icon_eps_global', 'mosmix_l', 'ifs_hres'] },
    CH: { primary: ['icon_global', 'aicon'], secondary: ['icon_eps_global', 'ifs_hres'] },
  } },
  { fromH: 180, toH: 240, byCountry: {
    DE: { primary: ['ifs_hres', 'ifs_ens', 'aifs_single', 'aifs_ens'], secondary: ['mosmix_l'] },
    AT: { primary: ['ifs_hres', 'ifs_ens', 'aifs_single', 'aifs_ens'], secondary: ['mosmix_l'] },
    CH: { primary: ['ifs_hres', 'ifs_ens', 'aifs_single', 'aifs_ens'], secondary: ['mosmix_l'] },
  } },
  { fromH: 240, toH: 336, byCountry: {
    DE: { primary: ['ifs_ens', 'aifs_ens'], secondary: ['ifs_hres'] },
    AT: { primary: ['ifs_ens', 'aifs_ens'], secondary: ['ifs_hres'] },
    CH: { primary: ['ifs_ens', 'aifs_ens'], secondary: ['ifs_hres'] },
  } },
]);

/** Quellen, die §1 diesem Land und dieser Vorhersagestunde zuordnet. */
export function assignedSources(country: Country, leadH: number): {
  primary: readonly string[]; secondary: readonly string[];
} {
  // `>` an der Untergrenze, `<=` an der Obergrenze: die Bänder der Matrix stoßen
  // aneinander (…–33 h / 33–48 h), 33 h gehört zum ersten. Bei 0 h greift das erste Band.
  const band = MATRIX_BANDS.find((b) => (leadH > b.fromH || b.fromH === 0) && leadH <= b.toH);
  return band ? band.byCountry[country] : { primary: [], secondary: [] };
}

/**
 * Reine Punktquelle in der Schweiz — in der Matrix als **Benchmark** benannt, nicht als
 * Fusionsquelle: „gleichzeitig der Benchmark, den der Algorithmus in der Schweiz schlagen
 * muss" (⚠⁴). Deshalb steht E4 nicht in `SOURCES`: es würde sonst in die Fusion geraten
 * und den Maßstab mitverschieben, an dem gemessen wird. §21 (8) hält offen, ob es
 * abgerufen werden muss.
 */
export const BENCHMARKS = Object.freeze([
  Object.freeze({
    id: 'e4_local', name: 'E4 Local Forecast', provider: 'MeteoSchweiz' as const,
    domain: G(45.82, 47.81, 5.96, 10.49),
    horizonH: 216, points: 6000,
    note: '~6 000 feste Punkte (PLZ, SwissMetNet-Stationen, Berg-POIs), ausschließlich in der Schweiz, keine grenzüberschreitenden Punkte. Kandidat im STAC: `ch.meteoschweiz.ogd-local-forecasting` — am Katalog GESEHEN, aber NICHT geprüft, ob es dasselbe Produkt ist.',
  }),
]);

/**
 * Ausdrücklich blockiert (`QUELLENMATRIX.md` §5). Steht hier, damit niemand sie
 * versehentlich einbaut — und damit ein Verifier es prüfen kann.
 */
export const BLOCKED = Object.freeze([
  Object.freeze({ id: 'ch_nowcast_e1', reason: 'nur auf Anfrage' }),
  Object.freeze({ id: 'dwd_pamore', reason: 'Forschung/Lehre, entgeltpflichtig' }),
  Object.freeze({ id: 'open_meteo_free', reason: 'nicht-kommerziell (D-18)' }),
  Object.freeze({ id: 'corine_direct', reason: 'Registrierung nötig' }),
  Object.freeze({ id: 'netatmo', reason: 'OAuth-Key, Lizenz ungeklärt' }),
  Object.freeze({ id: 'lightning_commercial', reason: 'kostenpflichtig oder nicht-kommerziell' }),
]);

/**
 * Terminierte Änderungen (`QUELLENMATRIX.md` §6). Ein Datum in einer Prosa-Tabelle
 * wird übersehen; hier kann der Verifier davor warnen (V-PD-2 ist genau dieser Fall:
 * `nwp-v1-1h-2500m` fiele sonst still aus, wie der RADOLAN-Frühstart bei V-LE-12).
 *
 * `resolved` (V-EX-1, 2026-09-29): ein Termin ist erledigt, wenn an der Quelle GEMESSEN ist, dass
 * der eigene Leser ihn übersteht — mit Datum und Beleg. Ohne das Feld hielt der verstrichene
 * Termin „data.dynamical.org" das Gate des Punkt-Crons an (vier Läufe am 29.09. ab 13:49 UTC),
 * obwohl kein Leser den abgeschalteten Weg benutzt. Ein Termin ohne `resolved` bleibt, was er war:
 * ab dem Stichtag ein Fehlschlag.
 */
export interface ScheduledChange {
  readonly on: string | null;
  readonly what: string;
  readonly action: string;
  readonly affects: readonly string[];
  readonly improvement: string | null;
  readonly resolved?: { readonly on: string; readonly evidence: string };
  /** Ankündigung ohne Wegfall — wird genannt, hält aber kein Gate an. */
  readonly informational?: boolean;
  /** E-EX-5: Altverzeichnisse (relativ zu opendata.dwd.de/weather/nwp) mit Dateinamen-Präfix; liefern alle noch, warnt der Termin nur. */
  readonly liveProbe?: readonly { readonly dir: string; readonly name: string }[];
}

export const SCHEDULED_CHANGES: readonly ScheduledChange[] = Object.freeze([
  Object.freeze({
    on: '2026-11-04', what: 'GeoSphere nwp-v1-1h-2500m (AROME 2,5 km) wird abgeschaltet',
    action: 'auf nwp-v2-1h-1km (C-LAEF AlpeAdria) migrieren; nicht neu darauf bauen',
    affects: ['claef'], improvement: 'V-PD-2',
    resolved: Object.freeze({
      on: '2026-09-30',
      evidence: 'Producer seit PD-B7 auf v2 (adapters/geosphere.mjs); Phase GS: Live-Rückfallpfad (sampleSources.ts) und Kartenquelle (geosphereArome.ts) lesen nwp-v2-1h-1km über sources/geosphereNwp.ts, v1 nur noch mit ?nwp=v1; verify:geosphere-nwp gegen beide Datensätze',
    }),
  }),
  Object.freeze({
    on: '2026-09-30', what: 'data.dynamical.org wird abgeschaltet',
    action: 'Icechunk-Stores direkt aus den AWS-Buckets lesen (s3://dynamical-…, us-west-2, anonym)',
    affects: ['ifs_ens', 'aifs_single', 'icon_eu'], improvement: 'V-EX-1',
    resolved: Object.freeze({
      on: '2026-09-29',
      evidence: 'scripts/hindcast/extract_dynamical.py liest seit AP10a icechunk.s3_storage(bucket=dynamical-…); am 29.09. alle drei Stores geöffnet (ifs-ens, aifs, icon-eu), jüngster Lauf 2026-09-29, keine virtuellen Chunk-Container; weder Producer noch Client lesen dynamical',
    }),
  }),
  Object.freeze({
    on: '2026-10-06', what: 'DWD: ICON-EPS 26 → 20 km (Gitter #39), ICON-EU-EPS 13 → 10 km (Gitter #63, größeres Gebiet)',
    action: 'Nachbarindex je Lauf aus clat/clon (dwdEps.mjs tut das); Kosten je Datei verdoppeln sich — Job-Dauer t2/t3 nach dem ersten Lauf ansehen',
    affects: ['icon_eu_eps', 'icon_eps_global'], improvement: 'V-EX-2',
    resolved: Object.freeze({
      on: '2026-09-29',
      evidence: 'scripts/point/probe-eps-grid.mjs gegen den DWD-Testlauf 2026071500 (opendata.dwd.de/test/): unveränderter Adapter liest 342 428 bzw. 1 310 720 Zellen, 40 Member, 0 Zellen ohne Nachbar, Abstand p90 6,5 / 12,9 km; Datei 19,5 statt 9,5 MB bzw. 62,7 statt 37,2 MB',
    }),
  }),
  Object.freeze({
    on: '2026-10-20', what: 'DWD schaltet die Altformate der Radarprodukte ab (RADOLAN-Binär; HDF5 bleibt), 08 UTC',
    action: 'RV aus composite_rv_<JJJJMMTT>_<HHMM>.tar (ODIM-HDF5) lesen: Spiegel, Ableitung, Client-Rohweg, Nowcast-Leser',
    affects: ['dwd_rv'], improvement: 'V-EX-3',
    resolved: Object.freeze({
      on: '2026-10-23',
      evidence: 'gemessen 23.10. ≈ 06:30 UTC: opendata.dwd.de/weather/radar/radolan/rv/ antwortet 404, …/composite/rv/ liefert composite_rv_<JJJJMMTT>_<HHMM>.tar (ODIM-HDF5) im 5-min-Takt; der Spiegel liest HDF5 seit EX-3 (30.09.) und schreibt frische RV-Slots (road/v1 hz.inputs.rv 2610230620); der Client versucht HDF5 zuerst (radolanDecode.ts). Ohne diesen Eintrag stand der Punkt-Cron ab 19.10. 13:02 UTC (audit/autobahnwetter.md §19.12)',
    }),
  }),
  Object.freeze({
    on: '2026-11-30', what: 'DWD: altes URL-Schema für ICON(-EPS), ICON-EU(-EPS), ICON-D2(-EPS) endet; danach nur noch Dreiecksgitter unter /weather/nwp/v1/m/, Member als Einzeldateien, CCSDS statt bz2',
    action: 'Producer-Adapter dwdRegular/dwdIcosahedral/dwdEps und die Kartenlinie (Repack, Client-Leser) auf /v1/m/ und das Dreiecksgitter umstellen; ICON-D2 und ICON-EU verlieren das reguläre Gitter',
    affects: ['icon_d2', 'icon_eu', 'icon_global', 'icon_d2_eps', 'icon_eu_eps', 'icon_eps_global'], improvement: 'V-EX-4',
    // E-EX-5: ab dem Stichtag entscheidet eine Laufzeitprobe statt des Datums. Solange JEDES dieser Altverzeichnisse
    // (00-UTC-Lauf, t_2m) Dateien von heute oder gestern im alten Namensschema listet, ist der Termin eine Warnung;
    // antwortet eines mit 404 oder listet keine aktuelle Datei mehr, ist er wieder ein Fehlschlag.
    liveProbe: Object.freeze([
      Object.freeze({ dir: 'icon-d2/grib/00/t_2m/', name: 'icon-d2_germany_regular-lat-lon_single-level_' }),
      Object.freeze({ dir: 'icon-eu/grib/00/t_2m/', name: 'icon-eu_europe_regular-lat-lon_single-level_' }),
      Object.freeze({ dir: 'icon/grib/00/t_2m/', name: 'icon_global_icosahedral_single-level_' }),
      Object.freeze({ dir: 'icon-d2-eps/grib/00/t_2m/', name: 'icon-d2-eps_germany_icosahedral_single-level_' }),
      Object.freeze({ dir: 'icon-eu-eps/grib/00/t_2m/', name: 'icon-eu-eps_europe_icosahedral_single-level_' }),
      Object.freeze({ dir: 'icon-eps/grib/00/t_2m/', name: 'icon-eps_global_icosahedral_single-level_' }),
    ]),
    resolved: Object.freeze({
      on: '2026-12-04',
      evidence: 'gemessen 04.12. ≈ 08:15 UTC: opendata.dwd.de/weather/nwp/icon-d2/grib/00/, icon-eu/grib/00/, icon/grib/00/ und die drei EPS-Verzeichnisse antworten 404, …/weather/nwp/v1/m/ liefert (icon, icon-d2, icon-eu und die EPS-Familien); Producer (Punktwürfel und Kartenlinie) liest /v1/m/ seit 3d473fc (29.11.), Altpfad nur noch Rückfall. Ohne diesen Eintrag stand der Punkt-Cron ab 04.12. ≈ 01 UTC',
    }),
  }),
  Object.freeze({
    on: '2026-12-31', what: 'MeteoSchweiz kündigt eine Einzelabfrage-API an',
    action: 'Chance: der CH-Nowcast könnte damit öffnen', affects: ['combiprecip'], improvement: null,
    // Eine Ankündigung, kein Wegfall: nichts, was wir lesen, endet an diesem Tag (V-EX-5).
    informational: true,
  }),
  Object.freeze({
    on: null, what: 'Copernicus DEM: CDSE hat den View-Service eingeschränkt (25.08.2026)',
    action: 'AWS-Bucket nutzen, Derivate selbst spiegeln', affects: [], improvement: null,
  }),
]);

// ---------------------------------------------------------------------------
// Geometrische Auswahl
// ---------------------------------------------------------------------------

const KM_PER_DEG_LAT = 111.32;

/** Großkreisabstand in km (Haversine, R = 6 371 km) — pur, damit die Registry ohne Import bleibt. */
export function greatCircleKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * Liegt der Punkt in der Domäne — mit dem geforderten Sicherheitsabstand zum Rand — und,
 * wo die Quelle Standorte nennt (`sites`), in Reichweite eines Standorts?
 */
export function coversPoint(src: Source, lat: number, lon: number): boolean {
  for (const box of [src.domain, src.clip]) {
    if (!box) continue;
    const margin = box === src.domain ? src.edgeMarginKm : 0;
    const dLat = margin / KM_PER_DEG_LAT;
    // Der Längengrad schrumpft mit dem Kosinus der Breite — bei 47 °N ist ein Grad
    // 76 km statt 111. Ein fester Grad-Abstand wäre am Alpenrand zu knapp.
    const dLon = margin / (KM_PER_DEG_LAT * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
    if (lat < box.latMin + dLat || lat > box.latMax - dLat) return false;
    if (lon < box.lonMin + dLon || lon > box.lonMax - dLon) return false;
  }
  if (src.sites) {
    const { rangeKm, points } = src.sites;
    let near = false;
    for (const [sLat, sLon] of points) {
      if (greatCircleKm(lat, lon, sLat, sLon) <= rangeKm) { near = true; break; }
    }
    if (!near) return false;
  }
  return true;
}

/** Vorhersagelänge dieses Laufs (⚠⁵/⚠⁶/⚠⁷ sind hier eingebaut). */
export function horizonFor(src: Source, runHourUtc: number): number {
  return src.horizonH.byRunHour?.[runHourUtc] ?? src.horizonH.default;
}

/**
 * Welche Quellen tragen diesen Punkt zu dieser Vorhersagestunde? Geometrisch entschieden,
 * nicht über das Land — das ist die zentrale Forderung der Quellenmatrix §2.
 */
export function sourcesForPoint(
  lat: number, lon: number, leadH: number, runHourUtc: number,
): readonly Source[] {
  return SOURCES.filter((s) => coversPoint(s, lat, lon) && leadH <= horizonFor(s, runHourUtc));
}

/** Wie viele Tage bis zu einer terminierten Änderung? `null`, wenn kein Datum feststeht. */
export function daysUntil(change: { on: string | null }, nowMs = Date.now()): number | null {
  if (!change.on) return null;
  return Math.round((Date.parse(`${change.on}T00:00:00Z`) - nowMs) / 86_400_000);
}

/**
 * Quellen ohne freies Archiv — „Alles außer den ECMWF- und NOAA-Quellen muss ab Tag 1
 * selbst archiviert werden […]. Jeder Tag ohne diesen Job ist für die Verifikation
 * dauerhaft verloren." (§4). Diese Liste ist die Schnittstelle zu `buscosun-archiv` (PA).
 */
export function mustSelfArchive(): readonly Source[] {
  return SOURCES.filter((s) => s.freeArchive == null);
}

/** Attributionszeilen aller Quellen, die tatsächlich in einen Lauf eingegangen sind. */
export function attributionFor(sourceIds: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  for (const id of sourceIds) {
    const s = SOURCE_BY_ID[id];
    if (s) seen.add(s.attribution);
  }
  return [...seen].sort();
}

/** Der Inhalt von `point/sources.json` — genau diese Datei, kein zweites Format. */
export function buildSourcesJson(): unknown {
  return {
    schema: 1,
    from: 'QUELLENMATRIX.md (Stand 2026-09-09)',
    note: 'Maschinenlesbare Fassung. Schrittlisten sind null, solange sie nicht am Verzeichnis gemessen wurden (stepsMeasured).',
    sources: SOURCES,
    benchmarks: BENCHMARKS,
    blocked: BLOCKED,
    scheduledChanges: SCHEDULED_CHANGES,
  };
}

// ---------------------------------------------------------------------------
// Selbsttest
// ---------------------------------------------------------------------------

export interface MatrixCheck { name: string; ok: boolean; detail?: string }

/**
 * `stillLive`: `improvement`-Kennungen terminierter Änderungen, deren Altpfade eine Laufzeitprobe (`liveProbe`, im Gate
 * `scripts/verify-point-data.mjs`) heute noch liefern sah — ein verstrichener Termin ist dann eine Warnung, kein Fehlschlag.
 * `changes`: nur für Gegenproben des Gates — eine andere Terminliste statt `SCHEDULED_CHANGES` (z. B. ein erledigter
 * Termin ohne `resolved`, damit die Regel weiter an ihm geprüft werden kann).
 */
export function sourceMatrixSelfTest(nowMs = Date.now(), opts: { stillLive?: ReadonlySet<string>; changes?: readonly ScheduledChange[] } = {}): {
  checks: MatrixCheck[]; passed: number; total: number;
} {
  const checks: MatrixCheck[] = [];
  const add = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail });

  add('Quellen-IDs eindeutig', new Set(SOURCES.map((s) => s.id)).size === SOURCES.length);
  add('jede Quelle nennt Lizenz und Attribution',
    SOURCES.every((s) => s.licence.length > 0 && s.attribution.length > 0));
  add('jede Quelle nennt einen Zugriffsweg', SOURCES.every((s) => s.access.length > 0));
  add('Domänen sind wohlgeformt',
    SOURCES.every((s) => !s.domain || (s.domain.latMin < s.domain.latMax && s.domain.lonMin < s.domain.lonMax)));
  add('keine blockierte Quelle steht in SOURCES',
    !SOURCES.some((s) => BLOCKED.some((b) => b.id === s.id)));

  // Die Fußnoten — jede einzeln geprüft, weil jede eine eigene stille Falle ist.
  const wien = { lat: 48.21, lon: 16.37 };
  const bregenz = { lat: 47.50, lon: 9.75 };
  add('⚠¹ RV deckt Bregenz, nicht Wien',
    coversPoint(SOURCE_BY_ID.radvor_rv, bregenz.lat, bregenz.lon)
    && !coversPoint(SOURCE_BY_ID.radvor_rv, wien.lat, wien.lon));
  // ⚠¹ als Standortregel, an der rohen NaN-Maske gemessen (2026-09-17, §9.12): Ostsachsen,
  // Brandenburg und Prag liegen im Komposit (Dresden/Prötzel), Linz/Graz/Klagenfurt nicht;
  // im Süden endet es vor Lienz (Osttirol) und Samedan (Engadin), im Norden vor Odense.
  const rv = SOURCE_BY_ID.radvor_rv;
  // Kremsmünster (48,05/14,13) ist gemessen gedeckt, liegt aber 151 km von Isen — der eine
  // Randfall der Regel an den Archivpunkten; er steht hier NICHT als Behauptung.
  add('⚠¹ RV deckt Cottbus, Görlitz, Lindenberg, Manschnow und Prag (150 km um Dresden/Prötzel)',
    coversPoint(rv, 51.78, 14.32) && coversPoint(rv, 51.17, 14.95) && coversPoint(rv, 52.22, 14.12)
    && coversPoint(rv, 52.55, 14.55) && coversPoint(rv, 50.10, 14.25));
  add('⚠¹ RV deckt NICHT Linz, Graz, Klagenfurt, Lienz, Samedan, Bozen, Odense',
    !coversPoint(rv, 48.306, 14.286) && !coversPoint(rv, 47.07, 15.44) && !coversPoint(rv, 46.62, 14.31)
    && !coversPoint(rv, 46.83, 12.81) && !coversPoint(rv, 46.53, 9.88) && !coversPoint(rv, 46.5, 11.35) && !coversPoint(rv, 55.47, 10.33));
  add('⚠¹ Standortregel: 17 Standorte, 150 km; Haversine Dresden→Prag 118 km, Isen→Linz 163 km',
    DWD_RADAR_SITES.length === 17 && rv.sites?.rangeKm === 150
    && Math.abs(greatCircleKm(51.1246, 13.7686, 50.10, 14.25) - 118) < 3
    && Math.abs(greatCircleKm(48.1747, 12.1018, 48.306, 14.286) - 163) < 3);
  add('⚠¹ Negativkontrolle: ohne Standortregel läge Linz in der RV-Domäne (die Hülle allein reicht nicht)',
    coversPoint({ ...rv, sites: null }, 48.306, 14.286));
  add('⚠¹ INCA deckt Wien',
    coversPoint(SOURCE_BY_ID.inca, wien.lat, wien.lon));
  add('⚠² ICON-CH1 deckt Bern', coversPoint(SOURCE_BY_ID.icon_ch1_eps, 46.95, 7.45));
  add('⚠² ICON-CH1 endet vor 18 °E', !coversPoint(SOURCE_BY_ID.icon_ch1_eps, 48.0, 18.0));
  // Der gemessene Widerspruch, festgehalten als Prüfung: die Hülle würde Ostösterreich
  // decken, die Zuordnung in §1 tut es nicht. Wer eines Tages `clip` setzt, muss hier vorbei.
  {
    const kmPerDegLon = KM_PER_DEG_LAT * Math.cos((CH_EDGE_DISCREPANCY.atLat * Math.PI) / 180);
    const measured = (CH_EDGE_DISCREPANCY.domainEastLon - CH_EDGE_DISCREPANCY.atLon) * kmPerDegLon;
    add('⚠² gemessener Randabstand der AT-Ostspitze',
      Math.abs(measured - CH_EDGE_DISCREPANCY.measuredKm) < 0.5,
      `${measured.toFixed(1)} km — die Fußnote nennt ${CH_EDGE_DISCREPANCY.claimedKm.join('–')} km`);
    add('⚠² Hülle deckt Ostösterreich, die Länderzuordnung nicht',
      coversPoint(SOURCE_BY_ID.icon_ch1_eps, wien.lat, wien.lon)
      && !assignedSources('AT', 12).primary.includes('icon_ch1_eps')
      && !assignedSources('AT', 12).secondary.includes('icon_ch1_eps'),
      'deshalb entscheidet MATRIX_BANDS, nicht die Bounding-Box');
  }
  // ⚠³ betrifft C-LAEF-**EPS**: „liefert keine Einzelmember, nur P10/P50/P90". Die Prüfung
  // stand bis 2026-09-09 auf `claef` — dem DETERMINISTISCHEN Datensatz, der gar keine
  // Perzentile liefert. Am Objekt gemessen (`/grid/forecast/nwp-v2-1h-1km`, geojson):
  // einzelne Werte mit Einheit, kein `_p10`/`_p50`/`_p90`. Die Perzentile stehen in
  // `/grid/forecast/ensemble-v2-1h-1km` = `claef_eps`. Die Fußnote galt also immer der
  // anderen Quelle; die Prüfung prüfte die falsche.
  add('⚠³ C-LAEF-EPS liefert Perzentile, keine Member',
    SOURCE_BY_ID.claef_eps.kind === 'percentiles' && SOURCE_BY_ID.claef_eps.members === 0);
  add('C-LAEF (deterministisch) ist ein gewöhnliches Gitter',
    SOURCE_BY_ID.claef.kind === 'grid' && SOURCE_BY_ID.claef.members === 0);
  add('⚠⁴ E4 steht NICHT in SOURCES', !SOURCES.some((s) => s.id === 'e4_local'));
  add('⚠⁵ ICON-EU 03/09/15/21 UTC nur 48 h',
    [3, 9, 15, 21].every((h) => horizonFor(SOURCE_BY_ID.icon_eu, h) === 48)
    && [0, 6, 12, 18].every((h) => horizonFor(SOURCE_BY_ID.icon_eu, h) === 120));
  add('⚠⁶ ICON global 06/18 UTC nur 120 h',
    horizonFor(SOURCE_BY_ID.icon_global, 6) === 120 && horizonFor(SOURCE_BY_ID.icon_global, 0) === 180);
  add('⚠⁷ IFS HRES 06/18 UTC nur 144 h',
    horizonFor(SOURCE_BY_ID.ifs_hres, 6) === 144 && horizonFor(SOURCE_BY_ID.ifs_hres, 0) === 360);

  // Die Lücke, die die Matrix selbst benennt: bei 03/09/15/21 UTC endet ICON-EU bei
  // 48 h, ICON global läuft dann gar nicht — nur IFS reicht über die Lücke.
  {
    const at90 = sourcesForPoint(50.1, 8.7, 90, 9).map((s) => s.id);
    add('⚠⁵ Lücke 48–120 h bei 09 UTC wird von IFS gefüllt',
      !at90.includes('icon_eu') && at90.includes('ifs_hres'), at90.join(','));
  }

  // 336 h ist nur mit den beiden Hauptläufen erreichbar.
  {
    const at336run0 = sourcesForPoint(48.2, 16.4, 336, 0).map((s) => s.id);
    const at336run6 = sourcesForPoint(48.2, 16.4, 336, 6).map((s) => s.id);
    // ⚠ Korrigiert in PD-B10 (§45), am Katalog gemessen (Läufe 2026091006 und
    // 2026091018): um 06/18 UTC enden IFS HRES UND IFS-ENS bei 144 h — bis 336 h
    // reichen dann nur die AIFS-Läufe (Single und ENS). Die vorige Fassung verlangte
    // `at336run6.includes('ifs_ens')` und war nur grün, weil die Registry für IFS-ENS
    // keinen laufabhängigen Horizont kannte. Eine Prüfung, die an einer Lücke der
    // Registry hängt, bestaetigt die Lücke.
    add('336 h: 00 UTC trägt IFS und AIFS, 06 UTC nur noch AIFS (Single + ENS)',
      at336run0.includes('ifs_hres') && at336run0.includes('ifs_ens')
      && !at336run6.includes('ifs_hres') && !at336run6.includes('ifs_ens')
      && at336run6.includes('aifs_single') && at336run6.includes('aifs_ens'),
      `00z ${at336run0.join(',')} · 06z ${at336run6.join(',')}`);
  }

  // Jede Cube-Stufe muss von mindestens einer Quelle getragen werden, die es gibt.
  add('alle in Stufen genannten Quellen existieren',
    ['icon_d2', 'icon_eu', 'ifs_ens'].every((id) => SOURCE_BY_ID[id] != null));

  // Selbstarchivierung: der Satz aus §4 als Prüfung.
  {
    const self = mustSelfArchive().map((s) => s.id);
    add('Selbstarchivierung: alles außer ECMWF/NOAA',
      self.includes('icon_d2') && self.includes('aicon') && self.includes('mosmix_l')
      && !self.includes('ifs_ens') && !self.includes('gfs'),
      `${self.length} Quellen ohne freies Archiv`);
  }

  // Terminierte Änderungen: eine überfällige Migration muss auffallen.
  for (const c of opts.changes ?? SCHEDULED_CHANGES) {
    const d = daysUntil(c, nowMs);
    if (d == null) continue;
    const live = d <= 0 && !c.resolved && !!c.improvement && !!opts.stillLive?.has(c.improvement);
    add(`Termin nicht überfällig: ${c.what.slice(0, 42)}…`, d > 0 || !!c.resolved || c.informational === true || live,
      c.resolved ? `erledigt ${c.resolved.on}` : c.informational ? `${d} Tage (Ankündigung)` : live ? `⚠ ${d} Tage — Altpfade liefern noch (Laufzeitprobe), Warnung` : `${d} Tage`);
  }

  // §1 als Tabelle: jede genannte Quelle muss existieren, und jedes Band muss
  // für jedes Land eine Primärquelle haben — eine leere Zelle wäre eine Lücke im Produkt.
  {
    const ids = new Set<string>();
    for (const b of MATRIX_BANDS) for (const c of ['DE', 'AT', 'CH'] as const) {
      for (const id of [...b.byCountry[c].primary, ...b.byCountry[c].secondary]) ids.add(id);
    }
    add('§1: jede genannte Quelle existiert',
      [...ids].every((id) => SOURCE_BY_ID[id] != null),
      [...ids].filter((id) => !SOURCE_BY_ID[id]).join(',') || `${ids.size} Quellen`);
    add('§1: jedes Band hat je Land eine Primärquelle',
      MATRIX_BANDS.every((b) => (['DE', 'AT', 'CH'] as const).every((c) => b.byCountry[c].primary.length > 0)));
    add('§1: Bänder decken 0…336 h lückenlos',
      MATRIX_BANDS[0].fromH === 0 && MATRIX_BANDS[MATRIX_BANDS.length - 1].toH === 336
      && MATRIX_BANDS.every((b, i) => i === 0 || b.fromH === MATRIX_BANDS[i - 1].toH));
    // Nicht JEDE Primärquelle muss das ganze Band tragen — MINDESTENS EINE muss es.
    // Das ist keine Weichspülung, sondern die Aussage der Matrix: im 0–3-h-Band reicht
    // RADVOR RV nur „≈ +2 h" und CombiPrecip ist eine Analyse ohne Vorhersagelänge;
    // die Stunde 3 trägt dort ICON-D2 bzw. ICON-CH1. Eine Prüfung „jede Quelle bis toH"
    // wäre gegen die Wirklichkeit rot und würde zum Abschalten verleiten.
    const bandReach = (b: MatrixBand, c: Country) => Math.max(0, ...b.byCountry[c].primary.map((id) => {
      const s = SOURCE_BY_ID[id];
      // Der günstigste Lauf zählt — ⚠⁵/⚠⁶/⚠⁷ nehmen manchen Läufen die Reichweite.
      return s == null ? 0 : Math.max(...s.runHours.map((h) => horizonFor(s, h)), s.horizonH.default);
    }));
    add('§1: jedes Band wird von mindestens einer Primärquelle voll getragen',
      MATRIX_BANDS.every((b) => (['DE', 'AT', 'CH'] as const).every((c) => bandReach(b, c) >= b.toH)),
      MATRIX_BANDS.flatMap((b) => (['DE', 'AT', 'CH'] as const)
        .filter((c) => bandReach(b, c) < b.toH).map((c) => `${b.fromH}–${b.toH} ${c}`)).join(' ') || 'alle');
    add('§1: Quellen ohne Vorhersagelänge sind als Nowcast oder Analyse deklariert',
      SOURCES.filter((s) => s.horizonH.default <= 3).every((s) => s.kind === 'nowcast' || s.kind === 'analysis'),
      SOURCES.filter((s) => s.horizonH.default <= 3).map((s) => `${s.id}:${s.kind}`).join(' '));
    add('AT bekommt ICON-CH in keinem Band',
      MATRIX_BANDS.every((b) => ![...b.byCountry.AT.primary, ...b.byCountry.AT.secondary]
        .some((id) => id.startsWith('icon_ch'))));
    add('CH bekommt in 0–48 h eine CH-Quelle',
      MATRIX_BANDS.filter((b) => b.toH <= 48)
        .every((b) => b.byCountry.CH.primary.some((id) => id.startsWith('icon_ch') || id === 'combiprecip')));
  }

  add('Attribution wird ohne Dubletten gebaut',
    attributionFor(['icon_d2', 'icon_eu', 'mosmix_l']).length === 1,
    attributionFor(['icon_d2', 'icon_eu', 'mosmix_l']).join(' | '));

  const passed = checks.filter((c) => c.ok).length;
  return { checks, passed, total: checks.length };
}
