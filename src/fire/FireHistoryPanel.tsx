/**
 * Reiter-Inhalt „Brände" im Historie-Modus (BH3) — die Ereignisse eines Monats oder einer Saison
 * aus den statischen Artefakten (`public/fire/bh/`, Batch BH1/BH2), kein FIRMS-Call.
 *
 * Dieselben Klassen wie `FireFootprintPanel`/`FireAnomalyPanel` (`.br-firelist`, `.br-fire`,
 * `.br-chip`, `.br-more`) — keine Änderung dort. Deckel wie V-246 (`CLUSTER_PAGE`), ausgesprochen.
 * Jede Liste trägt ihren **Stand** (Auswertezeitpunkt des Batch) und die Grenzen der Datei —
 * ein leerer Monat heißt „keine Ereignisse im Stand vom …", nie „keine Brände".
 */
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CLUSTER_PAGE, clusterColor, STATIC_GREY, mwText } from './fireClusters';
import { groupPasses, sortPasses } from './activity/overpasses';
import { footprintRing, VIIRS_NOMINAL_KM, type FirmsRow } from './sources/firmsHotspots';
import { FirePassChart } from './FirePassChart';
import { outerOutline, type LonLatRect } from './pixelOutline';
import { SatImageryBlock, warmSatImagery } from './FireSatImagery';
import { bboxPolygon, historyAreaBbox } from './FireMiniMap';
import { satEnabled, satLoadEnabled } from './detail/fireSatImagery';
import type { HistoryIndexEntry, HistoryIndexFile, HistoryWindowKind } from './history/historyArtifacts';
import { historyStandLabel, type HistoryLoad } from './history/historyLoad';
import { loadHistoryShard, eventFromShard, fireDayWeather, rainLabel, type ShardLoad, type FireDayWeather } from './history/historyDetail';
import type { HistoryEvent } from './history/historyEvents';
import { featuresSummary, featuresJson } from './activity/features';
import { dynamicsOf } from './activity/dynamics';
import { DriversView } from './FireFootprintPanel';
import { DossierChapterTabs, KeyStats, NoteFold, StatTile, type DossierChapter } from './dossier/DossierPrimitives';
import { AreaScale, areaCompare, confidenceParts, DryDays, Fold, NowTiles, PassDots, StackBar } from './dossier/FireLook';
import { historyTarget } from './lage/target';
import { FireCardBody } from './list/FireCard';
import { FireThumb } from './list/FireThumb';
import { SpanStrip, StrengthBar } from './list/FireCardParts';
import { THUMB_NOTE } from './list/thumbMath';
import { FlameIcon, IndustryIcon } from './fireIcons';
import { FireProfileBlock } from './dossier/FireProfileBlock';
import { fetchFireWeatherArchive, type FireWeatherAtPoint } from './detail/fireWeatherAtPoint';
import { LANDCOVER_LABEL, LANDCOVER_COLOR, LANDCOVER_KEYS, effisPlaceName } from './fireCorroboration';
import { CountryChips, historyCountryLabel } from './FireCountryChips';

const LageForstTabs = lazy(() => import('./lage/LageForstTabs'));

export { historyCountryLabel };

export type HistorySort = 'strength' | 'recency' | 'area';

export interface HistoryPanelProps {
  inSheet: boolean;
  compact?: boolean;
  kind: HistoryWindowKind;
  /** Already filtered by the page (months, minimum area, countries) — the map shows the same entries. */
  load: HistoryLoad;
  /** Area range in ha, both ends inclusive; [0, Infinity] = any — see `historyAreaHa`. */
  areaRange: readonly [number, number];
  onAreaRange: (r: readonly [number, number]) => void;
  /** ISO codes of the chosen countries; empty = all. */
  countries: readonly string[];
  onCountries: (codes: readonly string[]) => void;
  /** [ISO code, events] of every country in the file, most events first. */
  countryOptions: ReadonlyArray<readonly [string, number]>;
  selectedId: string | null;
  onSelect: (entry: HistoryIndexEntry) => void;
  onClearSelect: () => void;
  onClose?: () => void;
  /** Zurück zum Live-Fenster (24 h / 7 d). */
  onLeave: () => void;
  /** Europa-Ansicht: die Historie gibt es nur für DE/AT/CH — der Satz steht über der Liste. */
  regionNote?: string;
}

const de = (n: number, frac = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: frac });
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

function spanLabel(e: HistoryIndexEntry): string {
  const a = fmtDay(e.firstMs); const b = fmtDay(e.lastMs);
  return a === b ? a : `${a} – ${b}`;
}

export function historyEntryName(e: HistoryIndexEntry): string {
  if (e.placeName) return e.placeDistrict && e.placeDistrict !== e.placeName ? `${e.placeName} (${e.placeDistrict})` : e.placeName;
  if (e.placeDistrict) return e.placeDistrict;
  return`${e.lat.toFixed(2)}° N, ${e.lon.toFixed(2)}° O`;
}

/**
 * The area an event is filtered by: the mapped area (EFFIS), else the estimate. An event that only carries the raster upper
 * bound („≤ x ha") has no area in this sense — an upper bound does not show that a fire reached a minimum size.
 */
export function historyAreaHa(e: HistoryIndexEntry): number | null {
  if (e.anomalyKind === 'site') return null;
  if (e.areaHa != null && e.areaKind === 'mapped') return e.areaHa;
  return e.estHa;
}
/** Stops of the area range in ha; the first means „no lower bound", the last „no upper bound". */
const AREA_STEPS: readonly number[] = [0, 5, 10, 20, 50, 100, 200, 500, 1000, Infinity];
const AREA_LAST = AREA_STEPS.length - 1;
const AREA_FILTER_TITLE = 'Kartierte Fläche (EFFIS), sonst die Schätzung. Ereignisse, die nur eine Obergrenze aus dem Raster tragen, zählen bei gesetzter Grenze nicht.';

export function FireHistoryPanel(p: HistoryPanelProps) {
  const [sort, setSort] = useState<HistorySort>('strength');
  const [shown, setShown] = useState(CLUSTER_PAGE);
  const [haLo, haHi] = p.areaRange;
  const filtered = haLo > 0 || haHi < Infinity || p.countries.length > 0;
  const areaLo = Math.max(0, AREA_STEPS.indexOf(haLo));
  const areaHi = AREA_STEPS.indexOf(haHi) < 0 ? AREA_LAST : AREA_STEPS.indexOf(haHi);
  const areaLabel = haLo > 0 && haHi < Infinity ? `${de(haLo)} – ${de(haHi)} ha` : haLo > 0 ? `ab ${de(haLo)} ha` : haHi < Infinity ? `bis ${de(haHi)} ha` : 'Jede Fläche';
  // Two thumbs on one track, at least one stop apart; a thumb that pushes against the other takes it along (like the month range).
  const setArea = (lo: number, hi: number) => { p.onAreaRange([AREA_STEPS[lo] ?? 0, AREA_STEPS[hi] ?? Infinity]); setShown(CLUSTER_PAGE); };
  const setAreaLo = (v: number) => { const lo = Math.min(v, AREA_LAST - 1); setArea(lo, Math.max(areaHi, lo + 1)); };
  const setAreaHi = (v: number) => { const hi = Math.max(v, 1); setArea(Math.min(areaLo, hi - 1), hi); };

  const file: HistoryIndexFile | null = p.load.kind === 'ok' ? p.load.file : null;
  const rows = useMemo(() => {
    if (p.load.kind !== 'ok') return [];
    // Jan 2026-11-13: fires only, no „Zeigen: Brände | Anlagen | Alle“ row — the page already separates fires from thermal anomalies (own tab).
    const list = p.load.entries.filter((e) => e.anomalyKind !== 'site');
    const sorted = [...list];
    if (sort === 'recency') sorted.sort((a, b) => b.lastMs - a.lastMs);
    else if (sort === 'area') sorted.sort((a, b) => (b.areaHa ?? b.estHa ?? 0) - (a.areaHa ?? a.estHa ?? 0));
    // 'strength' = Reihenfolge der Datei (Summe FRP absteigend)
    return sorted;
  }, [p.load, sort]);

  /** Time axis of the cards: the season (1 March – 31 October), or the last 30 days of the file. */
  const axis = useMemo<readonly [number, number]>(() => {
    if (!file) return [0, 1];
    if (p.kind === 'month') return [file.evaluatedAt - 30 * 86_400_000, file.evaluatedAt];
    const year = new Date(rows[0]?.firstMs ?? file.evaluatedAt).getUTCFullYear();
    return [Date.UTC(year, 2, 1), Date.UTC(year, 10, 1)];
  }, [file, p.kind, rows]);

  return (
    <div className={`br-fires br-history${p.inSheet ? ' in-sheet' : ''}${p.compact ? ' is-compact' : ''}`}>
      {/* Folded by default (Jan 2026-11-13): the note stays one tap away instead of standing above the list. */}
      {p.regionNote && <NoteFold label="Hinweis zu den Europa-Daten"><p className="br-note">{p.regionNote}</p></NoteFold>}
      {p.load.kind === 'loading' && <p className="br-empty">Historie wird geladen … (statische Datei, einmal je Sitzung)</p>}
      {p.load.kind === 'error' && (
        <p className="br-empty">Kein Stand verfügbar — die Historie-Datei ist nicht erreichbar ({p.load.message}). Das ist ein Ausfall, kein leerer Monat.
          {' '}<button type="button" className="br-link" onClick={p.onLeave}>Zurück zu 24 h / 7 Tagen</button>
        </p>
      )}
      {file && (
        <>
          {/* Phone: the three controls stand in ONE card (`br-filtercard`, fireDeck.css); elsewhere the wrapper has no box. */}
          <div className="br-filtercard">
          <div className="br-chiprow br-sortseg" role="group" aria-label="Sortierung">
            <span className="br-chiprow-lbl">{p.inSheet ? 'Sortieren' : 'Sortieren:'}</span>
            <span className="br-sortseg-track">
              {([['strength', 'Stärke'], ['recency', 'Zuletzt'], ['area', 'Fläche']] as const).map(([id, l]) => (
                <button key={id} type="button" className={`br-chip is-ink${sort === id ? ' is-active' : ''}`} aria-pressed={sort === id} onClick={() => { setSort(id); setShown(CLUSTER_PAGE); }}>{l}</button>
              ))}
            </span>
          </div>
          {/* Area range as two thumbs over fixed stops (same track and thumbs as the month range above the list). */}
          <div className="br-arange" role="group" aria-label="Fläche von – bis" title={AREA_FILTER_TITLE}>
            <div className="br-arange-head">
              <span className="br-chiprow-lbl">Fläche in ha</span>
              <strong className="br-mrange-val">{areaLabel}</strong>
            </div>
            <div className="br-mrange-track" style={{ ['--lo' as string]: areaLo / AREA_LAST, ['--hi' as string]: areaHi / AREA_LAST }}>
              <input type="range" min={0} max={AREA_LAST} step={1} value={areaLo} aria-label="Kleinste Fläche" aria-valuetext={haLo > 0 ? `ab ${de(haLo)} ha` : 'keine Untergrenze'} onChange={(e) => setAreaLo(Number(e.target.value))} />
              <input type="range" min={0} max={AREA_LAST} step={1} value={areaHi} aria-label="Größte Fläche" aria-valuetext={haHi < Infinity ? `bis ${de(haHi)} ha` : 'keine Obergrenze'} onChange={(e) => setAreaHi(Number(e.target.value))} />
            </div>
            <div className="br-mrange-ticks" aria-hidden="true" style={{ ['--n' as string]: AREA_STEPS.length }}>
              {AREA_STEPS.map((ha, i) => <span key={ha} className={(haLo > 0 || haHi < Infinity) && i >= areaLo && i <= areaHi ? 'is-in' : undefined}>{ha === Infinity ? 'mehr' : de(ha)}</span>)}
            </div>
          </div>
          <CountryChips countries={p.countries} options={p.countryOptions} showLabel={!p.inSheet} onChange={(codes) => { p.onCountries(codes); setShown(CLUSTER_PAGE); }} />
          </div>
          {rows.length === 0 && (filtered
            ? <p className="br-empty">Kein Brand passt zu dieser Auswahl (Fläche, Land) im Stand vom {historyStandLabel(file.evaluatedAt)}.</p>
            : <p className="br-empty">Keine Ereignisse dieser Art im Stand vom {historyStandLabel(file.evaluatedAt)} — kleine Brände fehlen dem Satelliten systematisch.</p>)}
          <ol className="br-firelist">
            {rows.slice(0, shown).map((e) => {
              const color = e.anomalyKind === 'site' ? STATIC_GREY : clusterColor(e.frpSumMw ?? 0);
              const [areaTile, detTile, strengthTile, spanTile] = historyStatTiles(e);
              return (
                <li key={e.id} className={`br-fire${p.selectedId === e.id ? ' is-selected' : ''}${e.anomalyKind === 'site' ? ' is-static' : ''} has-cta ff-card`} style={{ ['--br-row-acc' as string]: color }}>
                  <button type="button" className="br-fire-btn" onClick={() => p.onSelect(e)} aria-pressed={p.selectedId === e.id}>
                    <FireCardBody
                      thumb={(
                        <FireThumb
                          lat={e.lat} lon={e.lon} ha={e.anomalyKind === 'site' ? null : e.areaHa != null && e.areaKind === 'mapped' ? e.areaHa : e.estHa ?? e.areaHa}
                          kind={e.areaHa != null && e.areaKind === 'mapped' ? 'mapped' : 'estimate'} color={color}
                          icon={e.anomalyKind === 'site' ? <IndustryIcon size={18} /> : <FlameIcon size={18} />}
                        />
                      )}
                      name={historyEntryName(e)}
                      place={historyCountryLabel(e.country)}
                      badge={<span className="ff-state">{spanTile.sub}</span>}
                      area={{ val: areaTile.val, sub: areaTile.sub, tone: e.areaHa != null && e.areaKind === 'mapped' ? 'mapped' : undefined }}
                      strength={{
                        mw: e.frpSumMw, val: strengthTile.val, title: 'Summe der Feuerstrahlungsleistung über alle Überflüge – eine Leistung, keine Fläche und keine Energie.',
                        sub: e.frpSumMw != null ? `Summe aller Überflüge, Höchstwert ${mwText(e.frpMaxMw ?? 0, 0)} MW` : strengthTile.sub,
                      }}
                      time={{
                        lbl: 'Zeitraum', val: spanTile.val, strip: <SpanStrip firstMs={e.firstMs} lastMs={e.lastMs} fromMs={axis[0]} toMs={axis[1]} color={color} />,
                        sub: `${detTile.val} ${e.hotspots === 1 ? 'Detektion' : 'Detektionen'} · ${detTile.sub}`,
                      }}
                    />
                    <span className="br-fire-meta">
                      {e.effisId && e.areaKind !== 'mapped' && <span className="br-chip is-ghost is-active">EFFIS</span>}
                      {e.anomalyKind === 'site-deviating' && <span className="br-chip is-ghost is-active">ABWEICHUNG</span>}
                      {e.anomalyKind === 'site' && <span className="br-chip is-ghost">ANLAGE</span>}
                      {e.nrt > 0 && <span className="br-chip is-ghost">vorläufig</span>}
                    </span>
                  </button>
                  {/* Sichtbarer Weg ins Dossier, rechts neben den Chips (die Karte selbst öffnet es auch). */}
                  <button type="button" className="br-fire-cta" onClick={() => p.onSelect(e)}>
                    Zur Detailansicht
                  </button>
                </li>
              );
            })}
          </ol>
          {rows.length > shown && (
            <button type="button" className="br-more" onClick={() => setShown((n) => n + CLUSTER_PAGE)}>
              Weitere {Math.min(CLUSTER_PAGE, rows.length - shown)} zeigen
              <span className="br-more-sub"> · gezeigt {Math.min(shown, rows.length)} von {de(rows.length)}</span>
            </button>
          )}
          {rows.length > 0 && <p className="br-note ff-foot">{THUMB_NOTE}</p>}
          <p className="br-note br-history-foot">
            {file.limits.map((l, i) => <span key={i}>{l} </span>)}
            <button type="button" className="br-link" onClick={p.onLeave}>Zurück zu 24 h / 7 Tagen</button>
            {p.onClose && <> · <button type="button" className="br-link" onClick={p.onClose}>Zu den Ebenen</button></>}
          </p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// BH4 — Detail aus dem Shard: Wetterlage am Brandtag, Landbedeckung, Evidenz
// ---------------------------------------------------------------------------

const fmtClock = (ms: number) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const num = (n: number | null | undefined, unit = '', frac = 0) => (n == null ? '—' : `${n.toLocaleString('de-DE', { maximumFractionDigits: frac })}${unit}`);

/**
 * BD2f — der Detailkörper eines Historie-Ereignisses: Index-Zeilen + Shard-Detail (BH4).
 * EINE Quelle für die Inline-Detailkarte im Readout UND das Dossier in der Mitte —
 * dasselbe Muster wie die BD2-Bausteine der Live-Detailkarte.
 */
// ---------------------------------------------------------------------------
// BD2g — das Ereignis-Dossier der Mitte (Historie-Modus), in der BD2-Kartenform.
// Dieselben Daten wie die Inline-Detailkarte (ein Hook), aber voll ausgespielt:
// Kennzahl-Kacheln, ECHTER FRP-Verlauf je Überflug aus den Shard-Detektionen
// (dieselbe groupPasses-Regel wie live), Wetterlage als Steel-Karte, Einordnung
// & Evidenz, Merkmale als Tabelle. Kein neuer Abruf, keine erfundene Zahl.
// ---------------------------------------------------------------------------

/** Shard + Wetterlage eines Ereignisses — EIN Ladeweg für Inline-Karte und Dossier. */
function useHistoryEventData(entry: HistoryIndexEntry): { shard: ShardLoad; weather: FireDayWeather | 'loading' | null; ev: HistoryEvent | null } {
  const [shard, setShard] = useState<ShardLoad>({ kind: 'loading' });
  const [weather, setWeather] = useState<FireDayWeather | 'loading' | null>('loading');
  useEffect(() => {
    let alive = true;
    setShard({ kind: 'loading' }); setWeather('loading');
    void loadHistoryShard(entry).then((r) => { if (alive) setShard(r); });
    const ac = new AbortController();
    void fireDayWeather(entry.lat, entry.lon, entry.firstMs, ac.signal).then((w) => { if (alive) setWeather(w); }).catch(() => { if (alive) setWeather(null); });
    return () => { alive = false; ac.abort(); };
  }, [entry]);
  const ev: HistoryEvent | null = shard.kind === 'ok' ? eventFromShard(shard.file, entry.id) : null;
  return { shard, weather, ev };
}

/**
 * Shard-Detektionen → FirmsRow-Form für `groupPasses` (die EINE Überflug-Regel des
 * Projekts, 10 min je Satellit). `source` ist nur die Typform — `groupPasses` liest
 * sie nicht, die echte Herkunft (SP/NRT) steht in `provenance` und wird gesagt.
 */
function shardRows(ev: HistoryEvent): FirmsRow[] {
  return ev.detections.map((d) => ({
    lat: d.lat, lon: d.lon, acqMs: d.acqMs, frp: d.frp, confidence: d.confidence,
    brightTi4: null, brightTi5: null, scanKm: d.scanKm, trackKm: d.trackKm,
    satellite: d.satellite, day: d.day, source: 'VIIRS_SNPP_NRT',
  }));
}

/**
 * Die mögliche Fläche laut FIRMS: je Detektion die Pixelgrundfläche (scan × track, ohne Angabe
 * das Nennmaß wie im Satellitenbild) — „Karte · markiert" und das Satellitenbild zeichnen sie.
 */
export interface HistoryPixelArea {
  features: GeoJSON.Feature[];
  bbox: [number, number, number, number];
  /** Mindestens ein Rechteck steht im Nennmaß (VIIRS 375 m) — muss gesagt werden. */
  nominal: boolean;
}

function pixelAreaOf(ev: HistoryEvent, id: string): HistoryPixelArea | null {
  const rects: LonLatRect[] = [];
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  let nominal = false;
  for (const r of shardRows(ev)) {
    const ring = footprintRing(r, VIIRS_NOMINAL_KM);
    if (!ring) continue;
    if (r.scanKm == null || r.trackKm == null) nominal = true;
    const rc = { w: Infinity, s: Infinity, e: -Infinity, n: -Infinity };
    for (const [x, y] of ring) {
      rc.w = Math.min(rc.w, x); rc.e = Math.max(rc.e, x); rc.s = Math.min(rc.s, y); rc.n = Math.max(rc.n, y);
    }
    rects.push(rc);
    w = Math.min(w, rc.w); e = Math.max(e, rc.e); s = Math.min(s, rc.s); n = Math.max(n, rc.n);
  }
  // Only the outer edge of the burnt area: the pixel rectangles overlap and sit next to each
  // other with hairline gaps, so they are merged into one outline without inner lines or holes.
  const features: GeoJSON.Feature[] = outerOutline(rects).map((poly) => (
    { type: 'Feature', properties: { id }, geometry: { type: 'Polygon', coordinates: poly } }
  ));
  return features.length > 0 ? { features, bbox: [w, s, e, n], nominal } : null;
}

/** Die vier Kennzahl-Kacheln des Ereignis-Dossiers — nur Index-Felder, nichts erfunden. */
export function historyStatTiles(e: HistoryIndexEntry): { lbl: string; val: string; sub: string }[] {
  const area = e.areaHa != null && e.areaKind === 'mapped'
    ? { val: `${de(e.areaHa, 1)} ha`, sub: 'EFFIS kartiert' }
    : e.anomalyKind === 'site'
      ? { val: '—', sub: 'Anlagen-Signatur, keine Brandfläche' }
      : e.estHa != null && e.estLowHa != null && e.estHighHa != null
        ? { val: `≈ ${de(e.estHa, 1)} ha`, sub: `geschätzt · ${de(e.estLowHa, 1)}–${de(e.estHighHa, 1)} ha (Modell v1)` }
        : e.areaHa != null
          ? { val: `≤ ${de(e.areaHa, 1)} ha`, sub: 'Obergrenze (Raster), keine Brandfläche' }
          : { val: '—', sub: 'keine Flächenangabe' };
  return [
    { lbl: 'Fläche', ...area },
    { lbl: 'Detektionen', val: de(e.hotspots), sub: `${de(e.overpasses)} ${e.overpasses === 1 ? 'Überflug' : 'Überflüge'} · ${e.distinctDays} ${e.distinctDays === 1 ? 'Tag' : 'Tage'}` },
    { lbl: 'Stärke', val: e.frpSumMw != null ? `${mwText(e.frpSumMw, 0)} MW` : '—', sub: e.frpSumMw != null ? `Summe aller Überflüge (ΣFRP), Höchstwert ${mwText(e.frpMaxMw ?? 0, 0)} MW` : 'keine FRP-Angabe' },
    { lbl: 'Zeitraum', val: spanLabel(e), sub: e.statusKind === 'out' ? 'beendet' : e.statusKind === 'active' ? 'aktiv zum Stand' : 'kein Signal zum Stand' },
  ];
}

/** Area the tile stands for: mapped, else the estimate, else the upper bound; a plant has none. */
const tileHa = (e: HistoryIndexEntry): number | null => (e.areaHa != null && e.areaKind === 'mapped' ? e.areaHa : e.anomalyKind === 'site' ? null : e.estHa ?? e.areaHa ?? null);

/** `historyStatTiles` with a small graphic each, the same form as the live dossier. */
export function HistoryStats({ e, tiles }: { e: HistoryIndexEntry; tiles: ReturnType<typeof historyStatTiles> }) {
  const ha = tileHa(e), grey = e.anomalyKind === 'site', year = new Date(e.firstMs).getUTCFullYear();
  const art: Record<string, ReactNode> = {
    Fläche: ha != null && <><AreaScale ha={ha} />{areaCompare(ha) && <span className="dl-cmpx">{areaCompare(ha)}</span>}</>,
    Detektionen: e.overpasses > 0 && <PassDots n={e.overpasses} />,
    Stärke: e.frpSumMw != null && <StrengthBar mw={e.frpSumMw} grey={grey} />,
    Zeitraum: <SpanStrip firstMs={e.firstMs} lastMs={e.lastMs} fromMs={Date.UTC(year, 0, 1)} toMs={Math.max(e.lastMs, Date.UTC(year + 1, 0, 1))} color="#dd6a2b" />,
  };
  return (
    <KeyStats>
      {tiles.map((t) => <StatTile key={t.lbl} label={t.lbl} value={t.val} caption={t.sub} art={art[t.lbl] || undefined} />)}
    </KeyStats>
  );
}

const statusLine = (ev: HistoryEvent): string => (ev.status.kind === 'out'
  ? `Der Brand gilt als beendet${ev.status.source ? ` (Quelle: ${ev.status.source})` : ''}.`
  : ev.status.kind === 'active' ? 'Zum Stand der Auswertung war der Brand aktiv.'
    : `Kein Signal seit ${ev.status.sinceMs != null ? `dem ${fmtDay(ev.status.sinceMs)}` : 'der letzten Detektion.'} Ein Ende ist nicht bestätigt.`);

/**
 * BDE-D — die **Wetterführung** eines zurückliegenden Brands. Dieselbe Karte wie im
 * Live-Dossier (`DriversView`), nur mit ERA5 statt ICON als Stundenquelle: die
 * Vorhersagemodelle haben kein Archiv. Eigener Abruf, weil die Karte oben Tageswerte
 * einer Station braucht und diese hier eine lückenlose Stundenreihe — zwei Fragen,
 * zwei Reihen; zusammengeführt wird trotzdem in DERSELBEN `parseFireWeather`.
 */
function HistoryDriversCard({ entry, spreadBearingDeg, width }: { entry: HistoryIndexEntry; spreadBearingDeg: number | null; width?: number }) {
  const [wx, setWx] = useState<FireWeatherAtPoint | 'loading' | null>('loading');
  useEffect(() => {
    let alive = true;
    setWx('loading');
    // Kein AbortController: der Abruf liegt im Sitzungs-Cache und wird geteilt (s. dort).
    void fetchFireWeatherArchive(entry.lat, entry.lon, entry.firstMs, entry.lastMs)
      .then((w) => { if (alive) setWx(w); })
      .catch(() => { if (alive) setWx(null); });
    return () => { alive = false; };
  }, [entry]);
  return (
    <section className="br-ds-card br-ds-drv" aria-label="Wetterführung im Brandzeitfenster">
      <div className="br-ds-cardhead">
        <span className="br-ds-eyebrow is-terra">Feuerwetter</span>
        <span className="br-ds-cardsub">Modellwerte am Brandort, keine Messung</span>
      </div>
      {wx === 'loading' && <p className="br-muted br-wx-loading">Stundenreihe des Brandzeitfensters wird aus dem Archiv geholt …</p>}
      {wx === null && <p className="br-note">Archivreihe nicht erreichbar — ohne sie gibt es weder Windrose noch Einstufung. Es wird nichts geschätzt.</p>}
      {wx && wx !== 'loading' && <DriversView w={wx} spreadBearingDeg={spreadBearingDeg} width={width} />}
    </section>
  );
}

/** Ein Ereignis-Dossier-Raster: Verlauf · Wetterlage · Wetterführung · (aside) · Einordnung & Evidenz · Merkmale. */
export function HistoryDossierBody({ entry, aside, head }: {
  entry: HistoryIndexEntry; /** Kopfkarte des Ereignisses (Teil von „Brand“); bekommt die Karte, die unter dem Namen steht. */ head?: (map: ReactNode) => ReactNode; /** Ohne Wirkung seit 2026-10-14: die Diagramme füllen die Karte, die Breite misst nivo. */ chartWidth?: number;
  /** Minikarte — bekommt die FIRMS-Pixelfläche (`null`, solange der Shard lädt oder ohne Detektionen). */
  aside?: ReactNode | ((area: HistoryPixelArea | null) => ReactNode);
}) {
  const { shard, weather, ev } = useHistoryEventData(entry);
  const pixelArea = useMemo(() => (ev ? pixelAreaOf(ev, entry.id) : null), [ev, entry.id]);
  // Rahmen im Satellitenbild = dieselbe Fläche wie „Karte · markiert"; ohne Detektionen der Umgebungskasten wie dort.
  const frameShape = useMemo(
    () => pixelArea?.features ?? [bboxPolygon(historyAreaBbox(entry.lat, entry.lon))],
    [pixelArea, entry.lat, entry.lon],
  );
  const asideNode = typeof aside === 'function' ? aside(pixelArea) : aside;
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [entry]);
  const [chapter, setChapter] = useState<DossierChapter>(1);
  useEffect(() => setChapter(1), [entry.id]);
  // Phase SL (as in the live dossier since 10.11.): the satellite picture starts loading while the chapter "Brand" is open
  // (idle, at the latest after 1.5 s) — once the shard has settled, because its pixel area frames the start view.
  const shardSettled = shard.kind !== 'loading';
  useEffect(() => {
    if (!shardSettled || !satEnabled() || !satLoadEnabled()) return;
    const run = () => warmSatImagery({ lat: entry.lat, lon: entry.lon, bbox: ev?.bbox ?? null, firstMs: entry.firstMs, lastMs: entry.lastMs, shape: frameShape }, Date.now());
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    if (w.requestIdleCallback) { const h = w.requestIdleCallback(run, { timeout: 1500 }); return () => w.cancelIdleCallback?.(h); }
    const h = window.setTimeout(run, 800); return () => window.clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id, shardSettled]);
  const [openedMs] = useState(Date.now);
  const target = useMemo(() => (shardSettled ? historyTarget(entry, ev) : null), [shardSettled, entry, ev]);
  const passes = useMemo(() => (ev ? sortPasses(groupPasses(shardRows(ev))) : []), [ev]);
  const w = weather !== 'loading' ? weather : null;
  const lc = ev?.effis?.landcover ?? null;
  const lcRows = lc ? LANDCOVER_KEYS.map((k) => [LANDCOVER_LABEL[k], lc[k] ?? 0] as const).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]) : [];
  const lcParts = lc ? LANDCOVER_KEYS.map((k) => ({ key: k, label: LANDCOVER_LABEL[k], n: Math.round(lc[k] ?? 0), color: LANDCOVER_COLOR[k] })).filter((p) => p.n > 0).sort((a, b) => b.n - a.n) : [];
  // BDE-D: die Ausbreitungsrichtung kommt aus DERSELBEN `dynamicsOf` wie live — der
  // Index trägt sie nicht, die Überflüge des Shards schon. Ohne Shard bleibt sie `null`,
  // und die Karte sagt „nicht bestimmbar" statt zu raten.
  const spreadBearingDeg = useMemo(() => (passes.length > 0 ? dynamicsOf(passes).spreadBearingDeg : null), [passes]);
  const dayN = passes.filter((p) => p.day === true).length;
  const nightN = passes.filter((p) => p.day === false).length;
  return (
    <>
      <DossierChapterTabs value={chapter} onChange={setChapter} />
      {chapter === 1 && (
        <>
          {head ? head(asideNode) : asideNode}
          <div className="br-ds-grid">

      <section className="br-ds-card br-ds-verlauf" aria-label="Verlauf">
        <div className="br-ds-cardhead">
          <span className="br-ds-eyebrow is-red">Verlauf</span>
          <span className="br-ds-cardsub">Wie stark das Feuer bei jedem Überflug strahlte</span>
        </div>
        {shard.kind === 'loading' && <p className="br-note">Detail wird geladen … (eine Zelle, eine Datei)</p>}
        {shard.kind === 'error' && <p className="br-note">Detail nicht erreichbar ({shard.message}) — die Kennzahlen oben stammen aus dem Index.</p>}
        {passes.length > 0 && <FirePassChart passes={passes} nowMs={entry.lastMs} wide wideWidth={4000} showNow={false} />}
        {passes.length === 1 && <p className="br-note">Ein einziger Überflug — es gibt keinen zeitlichen Verlauf, nur diesen Messpunkt.</p>}
        {/* BD3: übernommen aus der gestrichenen Inline-Karte — die Einzeldetektion ist die schwächste
            Aussage der Historie und muss auch im Dossier stehen. */}
        {entry.hotspots === 1 && <p className="br-note">Einzeldetektion — keine Bestätigung durch einen weiteren Überflug.</p>}
        {shard.kind === 'ok' && ev && passes.length === 0 && <p className="br-note">Keine Detektionen im Shard — dieses Ereignis besteht nur aus der EFFIS-Kartierung.</p>}
        {ev && passes.length > 0 && (
          <p className="dl-status is-foot"><b>{passes.length} {passes.length === 1 ? 'Überflug' : 'Überflüge'}</b>: {dayN} am Tag, {nightN} in der Nacht. Satelliten: {ev.satellites.length ? ev.satellites.join(', ') : 'keine Angabe'}</p>
        )}
      </section>


      <section className="br-ds-card br-ds-einordnung" aria-label="Einordnung und Evidenz">
        <div className="br-ds-cardhead">
          <span className="br-ds-eyebrow">Einordnung &amp; Evidenz</span>
        </div>
        {ev && <p className="dl-status">{statusLine(ev)}</p>}
        {ev?.confidence && <StackBar title="Wie deutlich sind die Signale?" parts={confidenceParts(ev.confidence)} note="Konfidenz laut NASA, je Detektion" />}
        {lcParts.length > 0 && <StackBar title="Was wächst dort?" unit=" %" parts={lcParts} note="Anteile der kartierten Fläche (EFFIS/CORINE)" />}
        <Fold label="Quellen, Sensoren und Status">
        <dl className="fire-fp-dl br-ds-dl">
          <dt>Ort</dt>
          <dd>
            {entry.placeName
              ? `${entry.placeName}${entry.placeDistrict && entry.placeDistrict !== entry.placeName ? ` · ${entry.placeDistrict}` : ''}${entry.placeKm != null ? ` (nächster Ort, ${de(entry.placeKm, 1)} km — GeoNames CC BY 4.0)` : ''}`
              : 'nicht bestimmt'}
            {' '}· {historyCountryLabel(entry.country)}
          </dd>
          <dt>Herkunft</dt>
          <dd>{entry.nrt > 0 ? `${de(entry.nrt)} von ${de(entry.hotspots)} Detektionen vorläufig (NRT) — kann durch die Standard-Verarbeitung noch wandern` : 'Standard-Verarbeitung (SP), abgeschlossen'}</dd>
          {ev && (
            <>
              <dt>Sensoren</dt>
              <dd>{ev.satellites.length ? ev.satellites.join(', ') : '—'} · {ev.provenance.sp} SP / {ev.provenance.nrt} NRT{ev.nasaType2Share != null && ev.nasaType2Share > 0 ? ` · NASA type 2 bei ${num(ev.nasaType2Share * 100, ' %')} der SP-Zeilen` : ''}</dd>
              <dt>Konfidenz</dt>
              <dd>{ev.confidence ? `hoch ${ev.confidence.high} · nominal ${ev.confidence.nominal} · gering ${ev.confidence.low}` : '—'}</dd>
              <dt>Status</dt>
              <dd>{ev.status.kind === 'out' ? 'beendet' : ev.status.kind === 'active' ? 'aktiv zum Stand' : `kein Signal seit ${ev.status.sinceMs != null ? fmtDay(ev.status.sinceMs) : '—'}`}{ev.status.source ? ` (${ev.status.source})` : ''}{ev.status.kind === 'no-signal' && ' — ein Ende bestätigt nur eine EFFIS-Kartierung mit Enddatum'}</dd>
              {ev.previousIds.length > 0 && <><dt>Frühere Kennung</dt><dd>{ev.previousIds.join(', ')} — nach SP-Nachlieferung neu verknüpft</dd></>}
              <dt>Ausgewertet</dt>
              <dd>{new Date(ev.evaluatedAt - 1).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })} · Merkmalsatz v{ev.features?.featureVersion ?? '—'}</dd>
            </>
          )}
          {entry.anomalyKind && (
            <>
              <dt>Einordnung</dt>
              <dd>{entry.anomalyKind === 'site' ? 'Passt zum Muster eines bekannten Anlagenstandorts (Thermalanomalie)' : 'Bekannter Anlagenstandort, aber das Signal weicht ab — als Brand geführt'}</dd>
            </>
          )}
          {ev?.effis && (
            <>
              <dt>Kartierung</dt>
              <dd>EFFIS {num(ev.effis.areaHa, ' ha')}{ev.effis.percNa2k != null ? ` · Natura 2000 ${num(ev.effis.percNa2k, ' %')}` : ''}{(() => { const at = [effisPlaceName(ev.effis.commune), effisPlaceName(ev.effis.province)].filter(Boolean).join(', '); return at ? ` · ${at}` : ''; })()}</dd>
              {lcRows.length > 0 && (
                <>
                  <dt>Landbedeckung</dt>
                  <dd>{lcRows.map(([label, pct]) => `${num(pct, ' %')} ${label}`).join(' · ')} (EFFIS/CORINE)</dd>
                </>
              )}
            </>
          )}
        </dl>
        {ev?.anomaly && (
          <ul className="fire-fp-reasons">
            {ev.anomaly.reasons.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        )}
        </Fold>
        {shard.kind === 'ok' && !ev && <p className="br-note">Ereignis nicht im Shard — Index und Detail stammen aus verschiedenen Ständen.</p>}
      </section>

      <section className="br-ds-card br-ds-merkmale" aria-label="Merkmale">
        <div className="br-ds-cardhead">
          <span className="br-ds-eyebrow">Merkmale</span>
        </div>
        {ev?.features ? (
          <Fold label="Merkmalsatz für Auswertungen">
          <dl className="fire-fp-dl br-ds-dl is-features">
            <dd className="fire-fp-dd-wide">
              <ul className="fire-fp-features" aria-label={`Merkmalsatz v${ev.features.featureVersion}`}>
                {featuresSummary(ev.features).map((row) => <li key={row.key}><span>{row.key}</span><span>{row.value}</span></li>)}
              </ul>
              <div className="fire-fp-features-foot">
                <button
                  type="button" className="br-inline-btn" aria-live="polite"
                  onClick={() => { void navigator.clipboard?.writeText(featuresJson(ev.features!)).then(() => setCopied(true)).catch(() => setCopied(false)); }}
                >
                  {copied ? 'kopiert ✓' : 'JSON kopieren'}
                </button>
                <span className="br-muted">Merkmalsatz v{ev.features.featureVersion} (AF3) aus der Batch-Auswertung — dieselben Prädiktoren wie im Live-Fenster, hier zum Stand der Datei</span>
              </div>
            </dd>
          </dl>
          </Fold>
        ) : (
          <p className="br-note">{shard.kind === 'loading' ? 'Detail wird geladen …' : 'Kein Merkmalsatz im Shard-Detail für dieses Ereignis.'}</p>
        )}
      </section>
          </div>
        </>
      )}
      {chapter === 2 && (
        <div className="br-ds-grid">
      {/* SAT1: dieselbe Satellitenbild-Karte wie im Live-Dossier — EINE Komponente, zwei Aufrufer. */}
      {satEnabled() && (
        <section className="br-ds-card br-ds-satbild" aria-label="Satellitenbild vorher, während und nachher">
          <div className="br-ds-cardhead">
            <span className="br-ds-eyebrow">Satellitenbild</span>
            <span className="br-ds-cardsub">Vorher, während und nachher, wenn die Wolken es zulassen</span>
          </div>
          {/* Rahmen = die Fläche von „Karte · markiert" (FIRMS-Pixel); die Ereignis-BBox bestimmt weiter nur den Bildausschnitt. */}
          <SatImageryBlock t={{ lat: entry.lat, lon: entry.lon, bbox: ev?.bbox ?? null, firstMs: entry.firstMs, lastMs: entry.lastMs, shape: frameShape }} nowMs={Date.now()} />
        </section>
      )}
        </div>
      )}
      {chapter === 3 && (
        <div className="br-ds-grid">
      {/* BDE-D: dieselbe Wetterführung wie im Live-Dossier — EINE Darstellung, zwei Quellen. */}
      <HistoryDriversCard entry={entry} spreadBearingDeg={spreadBearingDeg} />

      <section className="br-ds-card is-steel br-ds-wetter" aria-label="Wetterlage am Brandtag">
        <div className="br-ds-cardhead">
          <span className="br-ds-eyebrow is-steel">Wetterlage am Brandtag</span>
          {w && <span className="br-ds-cardsub">{w.dateISO.split('-').reverse().join('.')}{w.day?.station ? `, Station ${w.day.station.name}` : ''}</span>}
        </div>
        <div className="dl-day">
          {weather === 'loading' && <p className="br-wx-loading br-muted">Tages- und Stundenwerte werden geholt …</p>}
          {w?.day && (
            <NowTiles tiles={[
              { icon: 'thermo', label: 'Höchstwert', value: `${num(w.day.tMaxC, ' °C', 1)}${w.day.modelFilled.includes('tMaxC') ? '*' : ''}` },
              { icon: 'drop', label: 'Feuchte', value: `${num(w.day.humidityPct, ' %')}${w.day.modelFilled.includes('humidityPct') ? '*' : ''}` },
              { icon: 'wind', label: 'Wind höchstens', value: `${num(w.day.windMaxKmh, ' km/h')}${w.day.modelFilled.includes('windMaxKmh') ? '*' : ''}` },
              { icon: 'rain', label: 'Regen', value: `${num(w.day.precipMm, ' mm', 1)}${w.day.modelFilled.includes('precipMm') ? '*' : ''}` },
            ]} />
          )}
          {w?.hour && (
            <p className="dl-hour">Um <b>{fmtClock(w.hour.atMs)} Uhr</b>, beim ersten Signal: {num(w.hour.tempC, ' °C', 1)}, Wind {num(w.hour.windKmh, ' km/h')}, Regen {num(w.hour.precipMm, ' mm', 1)}</p>
          )}
          {w && <DryDays days={w.daysSinceRain} text={rainLabel(w)} />}
          {w && !w.day && <p className="br-note">Tagesreihe fehlt</p>}
          {weather === null && <p className="br-note">Wetterlage nicht verfügbar — Ausfall der Historie-Quellen, kein Wert erfunden.</p>}
          {w?.notes.map((n, i) => <p key={i} className="br-note">{n}</p>)}
          <NoteFold>
          <p className="br-note">
            {w?.day ? <>Tag: {w.day.kind === 'measured' ? 'gemessen' : 'Reanalyse'}{w.day.station ? `, Station ${w.day.station.name} (${w.day.station.distanceKm.toFixed(0)} km)` : ''} · {w.day.source}{w.day.modelFilled.length > 0 ? ' · * vom Anbieter mit Modellwert gefüllt, nicht gemessen' : ''}. </> : null}
            {w?.hour ? <>Stunde: Reanalyse, {w.hour.source}. </> : null}
            Kein ICON-/Fusionswert: die Vorhersagemodelle haben kein Archiv — beide Quellen beschreiben die Umgebung, nicht den Brandort selbst.
          </p>
          </NoteFold>
        </div>
      </section>

      {/* BDE-E: dasselbe Brandprofil wie im Live-Dossier. Der Anker ist hier immer eine
          Detektion — Historie-Ereignisse ohne Detektion tragen den Beginn der Kartierung
          in `firstMs`, also gilt derselbe Zeitpunkt wie in der Liste. */}
      <section className="br-ds-card br-ds-profile" aria-label="Brandprofil im Ortsvergleich">
        <div className="br-ds-cardhead">
          <span className="br-ds-eyebrow is-warn">Brandprofil</span>
          <span className="br-ds-cardsub">War das Wetter ungewöhnlich für diesen Ort? Vergleich mit den 30 Tagen davor</span>
        </div>
        <FireProfileBlock lat={entry.lat} lon={entry.lon} anchorMs={entry.firstMs} />
      </section>
        </div>
      )}
      {(chapter === 4 || chapter === 5) && (
        <Suspense fallback={<p className="br-muted">Wird geladen …</p>}>
          <LageForstTabs chapter={chapter} target={target} nowMs={openedMs} signalsMissing={shardSettled && !ev} />
        </Suspense>
      )}
    </>
  );
}
