/**
 * GL-1 — Data client of the glacier page: `index.json` raw-first (fresh pointer), every immutable static file CDN-first with
 * `raw.githubusercontent.com` as the hedge (pattern `fetchSea`, V-FI-5 / NL-2), every document through the contract's rules
 * before it reaches the page, results memoised per build for the session.
 *
 * Verification against the local data repo: `?glbase=http://127.0.0.1:<port>/glacier/v1` replaces every base — loopback hosts only, so a
 * link can never make the page read "official" numbers from somewhere else. The static builds come from the branch `glacier` of the data
 * repo, everything else from `main` (contract header): `GlacierBases.staticCdn/staticRaw`.
 */
import {
  GLACIER_CDN_BASE, GLACIER_RAW_BASE, GLACIER_STATIC_CDN_BASE, GLACIER_STATIC_RAW_BASE, GLACIER_INDEX_PATH, GLACIER_STATUS_PATH, GLACIER_BUILD_RE, GLACIER_CATALOG_FILE, GLACIER_POINTS_FILE,
  GLACIER_OFFICIAL_FILE, GLACIER_SOURCES_FILE, glacierStaticPath, glacierOutlineFile, glacierEpochFile, glacierHypsoFile, glacierSeriesFile,
  glacierProjFile, catalogProblems, officialProblems,
  type GlacierCatalog, type GlacierCatalogEntry, type GlacierOfficialItem, type GlacierSeries,
} from './glacierContract';
import { glacierSeasonPath, seasonProblems, climaProblems, type GlacierSeasonDoc, type GlacierSeasonRow, type GlacierSatCatalogRow } from './glacierSatContract';
import { glacierMeltRunPath, meltProblems, type GlacierMeltDoc } from './glacierMeltContract';
import {
  glacierWeatherRunPath, glacierWeatherHourlyPath, weatherProblems, weatherHourlyProblems,
  type GlacierWeatherDoc, type GlacierWeatherHourlyDoc, type GlacierWeatherPointer,
} from './glacierWeatherContract';
import type { GlacierDemGrid } from './glacierSatContract';
import { feedProblems, glacierFeedPath, previousWeekKey, type GlacierFeedDoc, type GlacierFeedEvent } from './glacierFeedContract';
import { elevProblems, glacierElevFile, type GlacierElevDoc } from './glacierElevContract';
import { hugonnetProblems, glacierHugonnetFile, type GlacierHugonnetDoc } from './glacierHugonnetContract';
import {
  GLACIER_STN_SLOT_RE, GLACIER_STN_MAP_RE, glacierStnHourPath, glacierStnMapPath, stnHourProblems, stnMapProblems,
  type GlacierStnPointer, type StnHourDoc, type StnMapDoc,
} from './glacierStationContract';
import {
  GLACIER_SNOW_DAY_RE, GLACIER_SNOW_STATIC_RE, glacierSnowDayPath, glacierSnowCellsPath, snowDayProblems, snowCellsProblems,
  type GlacierSnowPointer, type SnowDayDoc, type SnowCellsDoc,
} from './glacierSnowContract';
import { GLACIER_SNOWPACK_RUN_RE, glacierSnowpackOpenRunPath, snowpackProblems, type GlacierSnowpackDoc } from './glacierSnowpackContract';

export interface GlacierBases {
  cdn: string; raw: string;
  /** Where `static/<build>/…` lives (branch `glacier`); absent ⇒ the same as `cdn`/`raw` (loopback override, tests). */
  staticCdn?: string; staticRaw?: string;
}

/** Loopback-only override of the data base (`?glbase=`). */
export function glacierBasesFrom(search: string = typeof location !== 'undefined' ? location.search : ''): GlacierBases {
  try {
    const v = new URLSearchParams(search).get('glbase');
    if (v) {
      const u = new URL(v);
      if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && (u.protocol === 'http:' || u.protocol === 'https:')) {
        const base = v.replace(/\/+$/, '');
        return { cdn: base, raw: base, staticCdn: base, staticRaw: base };
      }
    }
  } catch { /* broken query = default */ }
  return { cdn: GLACIER_CDN_BASE, raw: GLACIER_RAW_BASE, staticCdn: GLACIER_STATIC_CDN_BASE, staticRaw: GLACIER_STATIC_RAW_BASE };
}

/** "Does not exist" (404, or 403 on both ways) — distinct from a hard failure. */
export class GlacierNotThere extends Error {}
/** set (Jan 22.11.2026): 1 s instead of 2,5 s, as `RADAR_RAW_HEDGE_MS`. */
export const GLACIER_RAW_HEDGE_MS = 1_000;
/** No response headers on either way after this long ⇒ the read fails (and is retried) instead of hanging on a stalled connection (`set`). */
export const GLACIER_STALL_MS = 20_000;
/** Waits before the 2nd and 3rd attempt of a failed read (`set`; weak connections). */
export const GLACIER_RETRY_MS: readonly number[] = [1_500, 4_000];
const abortError = (signal: AbortSignal): unknown => signal.reason ?? new DOMException('Aborted', 'AbortError');

/** Repeats a failed read (network, 5xx, stall) after `GLACIER_RETRY_MS`; "not there" and an abort are answers, not failures. */
async function retrying<T>(read: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await read(); } catch (e) {
      if ((e as Error)?.name === 'AbortError' || e instanceof GlacierNotThere || i >= GLACIER_RETRY_MS.length) throw e;
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, GLACIER_RETRY_MS[i]);
        const stop = () => { clearTimeout(t); reject(abortError(signal!)); };
        if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
      });
    }
  }
}

/**
 * One file of `v1/`: the first source, after 2.5 s (or on 403/404/5xx/network) the second; a 404 on the first is checked once on
 * the second. `first = 'raw'` for the pointer (`index.json`, `status.json`: never a 12-hour-old CDN node), `'cdn'` for the rest.
 */
export function fetchGlacier(path: string, kind: 'json' | 'bytes', signal?: AbortSignal, bases: GlacierBases = glacierBasesFrom(), first: 'cdn' | 'raw' = 'cdn'): Promise<unknown> {
  const a = `${first === 'cdn' ? bases.cdn : bases.raw}/${path}`, b = `${first === 'cdn' ? bases.raw : bases.cdn}/${path}`;
  const same = a === b;
  const acA = new AbortController(), acB = new AbortController();
  return new Promise((resolve, reject) => {
    let settled = false, bStarted = false;
    let errA: unknown = null, errB: unknown = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let headers = false;
    const stall = setTimeout(() => {
      if (headers) return;
      finish(() => reject(new Error(`timeout ${a}`)));
      acA.abort(); acB.abort();
    }, GLACIER_STALL_MS);
    const onAbort = () => { acA.abort(); acB.abort(); finish(() => reject(abortError(signal!))); };
    function finish(fn: () => void) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      clearTimeout(stall);
      signal?.removeEventListener('abort', onAbort);
      fn();
    }
    const nt = (e: unknown) => e instanceof GlacierNotThere;
    const failed = () => {
      if (!errA || (bStarted && !errB)) return;
      if (!bStarted) { finish(() => reject(errA)); return; }
      finish(() => reject(nt(errA) && nt(errB) ? errA : nt(errA) ? errB : errA));
    };
    const take = (res: Response, loser: AbortController) => {
      headers = true;
      loser.abort();
      (kind === 'json' ? res.json() : res.arrayBuffer().then((x) => new Uint8Array(x))).then((j) => finish(() => resolve(j)), (e) => finish(() => reject(e)));
    };
    const startB = () => {
      if (bStarted || settled || same) return;
      bStarted = true;
      fetch(b, { signal: acB.signal }).then(
        (res) => { if (settled) return; if (res.ok) { take(res, acA); return; } errB = res.status === 404 || res.status === 403 ? new GlacierNotThere(`${res.status} ${b}`) : new Error(`${res.status} ${b}`); failed(); },
        (e) => { if (!settled) { errB = e; failed(); } },
      );
    };
    if (signal) { if (signal.aborted) { onAbort(); return; } signal.addEventListener('abort', onAbort, { once: true }); }
    timer = same ? null : setTimeout(() => { timer = null; startB(); }, GLACIER_RAW_HEDGE_MS);
    fetch(a, { signal: acA.signal, ...(first === 'raw' ? { cache: 'no-store' as const } : {}) }).then(
      (res) => {
        if (settled) return;
        if (timer) { clearTimeout(timer); timer = null; }
        if (res.ok) { take(res, acB); return; }
        errA = res.status === 403 || res.status === 404 ? new GlacierNotThere(`${res.status} ${a}`) : new Error(`${res.status} ${a}`);
        startB(); failed();
      },
      (e) => { if (settled) return; if (timer) { clearTimeout(timer); timer = null; } errA = e; startB(); failed(); },
    );
  });
}
const isAbort = (e: unknown) => (e as Error)?.name === 'AbortError';

// --- Documents ----------------------------------------------------------------------------------------------

export interface GlacierIndex {
  schema: 1;
  kind: 'glacier/index';
  builtAt: string;
  /** `dhdt` (phase GH) names the build that carries the elevation-change files `dhdt/<region>.json`; they are read only when it is this `build`. */
  static: {
    build: string; dhdt?: string;
    /** Phase GH, second product: the build that carries `hugonnet/<region>.json` (mass balance, volume, mass, yearly series); read only when it is this `build`. */
    hugonnet?: string;
  };
  /** Satellite line (GL-2): newest scene per tile and, per year and region, the stand of the season document. */
  sat?: GlacierSatIndex;
  /** Melt line (GL-3): pointer to the newest run. */
  melt?: GlacierMeltPointer;
  /** Phase GW: pointer to the newest run with "Wetter am Gletscher" (written by the melt run). */
  weather?: GlacierWeatherPointer;
  /** Feed line (GL-5): pointer to the newest week document. */
  feed?: GlacierFeedPointer;
  /** Phase GO: pointer to the newest slot of the station measurements and to the mapping glacier → stations. */
  stations?: GlacierStnPointer;
  /** Phase GN: pointer to the newest day of the snow analysis (SNOWGRID, Austria only); shown by phase GV. */
  snow?: GlacierSnowPointer;
}
export interface GlacierMeltPointer { run: string; runAt: string; engine: { name: string; version: number | null }; cube: Record<string, string | null>; unit: boolean; build: string }
export interface GlacierFeedPointer { week: string; builtAt: string; n: number; /** Week key of the newest weekly card (`card/<week>.png`), `null` = none yet. */ card?: string | null; /** Weeks that have a feed document, newest first. */ weeks?: string[] }
export interface GlacierSatIndex { updatedAt: string; newest: Record<string, string>; seasons: Record<string, Record<string, string>> }
export interface GlacierStatus { schema: 1; kind: 'glacier/status'; killed?: boolean; killReason?: string; lines?: Record<string, unknown>; checkedAt?: string }
export type GlacierPointRow = [id: string, lat: number, lon: number, klass: 'A' | 'B' | 'C', km2: number];
export interface GlacierPointsDoc { schema: 1; kind: 'glacier/points'; build: string; cols: string[]; rows: GlacierPointRow[] }
/** Newest values per glacier: length `[yearEnd, dL m, yearStart]`, balance `[yearEnd, Ba, Bs, Bw]` (mm w.e.), area `[fromYear, toYear, change %]`. */
export interface GlacierLatest { len?: [number, number, number]; ba?: [number, number, number | null, number | null]; da?: [number, number, number] }
export type GlacierCountryYearly = Array<[year: number, mean: number, n: number]>;
export interface GlacierSummary {
  schema: 1; kind: 'glacier/summary'; build: string;
  latest: Record<string, GlacierLatest>;
  countries: Record<'CH' | 'AT' | 'DE', { ba: GlacierCountryYearly; len: GlacierCountryYearly }>;
}
export interface GlacierSourceRow {
  id: string; label: string; licence: string; attribution: string; url: string; refYear: string; used: string;
  /** Link to the licence text and what buscosun changed — CC BY asks for both next to the credit. Written by builds after 20261120-1. */
  licenceUrl?: string; changes?: string;
}
/** The same two fields for a source whose published build does not carry them yet (a build that does wins). */
export const GLACIER_SOURCE_TERMS: Readonly<Record<string, { licenceUrl: string; changes: string }>> = Object.freeze({
  sgi2023: {
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/deed.de',
    changes: 'Von buscosun bearbeitet: Umrisse für die Karte vereinfacht und nach WGS84 umgerechnet, Schuttbedeckung als Anteil der Gletscherfläche in vier Klassen, Höhenbänder mit dem Copernicus DEM berechnet. Flächen, Höhen, Exposition und Aufnahmejahre sind unverändert.',
  },
});
export const glacierSourceTerms = (s: Pick<GlacierSourceRow, 'id' | 'licenceUrl' | 'changes'>): { licenceUrl?: string; changes?: string } =>
  ({ licenceUrl: s.licenceUrl ?? GLACIER_SOURCE_TERMS[s.id]?.licenceUrl, changes: s.changes ?? GLACIER_SOURCE_TERMS[s.id]?.changes });
export interface GlacierOutlineFC {
  type: 'FeatureCollection'; kind: string; region: string; level?: number; year?: number; source?: string;
  features: Array<{ type: 'Feature'; properties: { id?: string; ids?: string[]; e?: number; n?: string }; geometry: GeoJSON.Geometry }>;
}
export interface GlacierHypsoDoc { region: string; bandM: number; demRef: string; glaciers: Record<string, { z0: number; a: number[]; zr: [number, number]; cov: number }> }
export interface GlacierSeriesDoc { region: string; glaciers: Record<string, Omit<GlacierSeries, 'id'>[]> }
export interface GlacierProjEntry { rgi: string[]; v2020km3: number | null; f: Record<string, number[][]>; u10: Record<string, Array<number | null>>; a2100: Record<string, number[]> }
export interface GlacierProjDoc { region: string; years: number[]; ssp: Record<string, string>; base: string; model: string; glaciers: Record<string, GlacierProjEntry> }

/** The newest satellite row of a glacier with its date (from the season documents of the newest two years). */
export interface GlacierSatLatest { date: string; row: GlacierSeasonRow; year: number }

const memo = new Map<string, Promise<unknown>>();
const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) { p = make(); memo.set(key, p); p.catch(() => memo.delete(key)); }
  return p;
};
export const resetGlacierClient = () => memo.clear();

export async function loadIndex(signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierIndex | null> {
  try {
    const j = await retrying(() => fetchGlacier(GLACIER_INDEX_PATH, 'json', signal, bases, 'raw'), signal) as GlacierIndex;
    return j?.kind === 'glacier/index' && GLACIER_BUILD_RE.test(j.static?.build ?? '') ? j : null;
  } catch (e) { if (isAbort(e)) throw e; return null; }
}

/**
 * Early start of the page's first reads: pointer and kill switch at once, and — as soon as the pointer names the build — the four
 * documents the map needs (catalogue, points, summary, official items; memoised, so the page's own calls find them running). The route
 * wrapper calls this while the page chunk and MapLibre still download; the page takes pointer and switch once (`takeGlacierStart`).
 */
const START_TTL_MS = 60_000;
let startWarm: { at: number; cdn: string; status: Promise<GlacierStatus | null>; index: Promise<GlacierIndex | null> } | null = null;
export function warmGlacierStart(bases: GlacierBases = glacierBasesFrom()): void {
  if (startWarm && startWarm.cdn === bases.cdn && Date.now() - startWarm.at < START_TTL_MS) return;
  const status = loadStatus(undefined, bases).catch(() => null);
  const index = loadIndex(undefined, bases).catch(() => null);
  startWarm = { at: Date.now(), cdn: bases.cdn, status, index };
  void index.then((ix) => {
    if (!ix) return;
    const b = ix.static.build;
    void loadCatalog(b, undefined, bases); void loadPoints(b, undefined, bases); void loadSummary(b, undefined, bases); void loadOfficial(b, undefined, bases);
  });
}
/** The early start's pointer and kill switch, once and only while fresh — else `null` (the page reads them itself). */
export function takeGlacierStart(bases: GlacierBases = glacierBasesFrom()): { status: Promise<GlacierStatus | null>; index: Promise<GlacierIndex | null> } | null {
  const w = startWarm;
  startWarm = null;
  return w && w.cdn === bases.cdn && Date.now() - w.at < START_TTL_MS ? { status: w.status, index: w.index } : null;
}
/** Kill switch: anything but an explicit `killed: true` counts as not killed (an unreachable file never hides the page). */
export async function loadStatus(signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierStatus | null> {
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 4_000);
    signal?.addEventListener('abort', () => ac.abort(), { once: true });
    try {
      const r = await fetch(`${bases.raw}/${GLACIER_STATUS_PATH}`, { signal: ac.signal, cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json() as GlacierStatus;
      return j?.kind === 'glacier/status' ? j : null;
    } finally { clearTimeout(t); }
  } catch (e) { if (isAbort(e) && signal?.aborted) throw e; return null; }
}

/**
 * Memoised documents are shared by every caller, so the fetch is NOT tied to one caller's `signal` (a caller that unmounts must not reject the promise the next
 * caller — a remount, a second effect run — is already waiting on); callers check their own `signal.aborted` after the await.
 */
function staticDoc<T>(build: string, file: string, _signal: AbortSignal | undefined, bases: GlacierBases): Promise<T | null> {
  const sb: GlacierBases = { cdn: bases.staticCdn ?? bases.cdn, raw: bases.staticRaw ?? bases.raw };
  const key = `${sb.cdn}|${build}|${file}`;
  return once(key, async () => {
    try { return await retrying(() => fetchGlacier(glacierStaticPath(build, file), 'json', undefined, sb)) as T; }
    catch (e) {
      if (isAbort(e)) throw e;
      // A read that FAILED (network, stall) is not kept for the session: the next caller (the 30-min refresh, a reopened sheet) tries
      // again. A file that is not there stays remembered — asking again would only repeat the 404.
      if (!(e instanceof GlacierNotThere)) queueMicrotask(() => memo.delete(key));
      return null as T | null;
    }
  }) as Promise<T | null>;
}

export interface LoadedCatalog { catalog: GlacierCatalog; byId: Map<string, GlacierCatalogEntry>; problems: string[] }
export async function loadCatalog(build: string, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<LoadedCatalog | null> {
  const c = await staticDoc<GlacierCatalog>(build, GLACIER_CATALOG_FILE, signal, bases);
  if (!c || c.kind !== 'glacier/catalog' || !Array.isArray(c.glaciers)) return null;
  const problems = catalogProblems(c);
  const bad = new Set(problems.map((p) => p.split(':')[0]));
  const glaciers = bad.size ? c.glaciers.filter((g) => !bad.has(g.id)) : c.glaciers;
  return { catalog: { ...c, glaciers }, byId: new Map(glaciers.map((g) => [g.id, g])), problems };
}
export const loadPoints = (build: string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierPointsDoc>(build, GLACIER_POINTS_FILE, signal, bases);
export const loadSummary = (build: string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierSummary>(build, 'summary.json', signal, bases);
export async function loadOfficial(build: string, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierOfficialItem[] | null> {
  const d = await staticDoc<{ items: GlacierOfficialItem[] }>(build, GLACIER_OFFICIAL_FILE, signal, bases);
  if (!d || !Array.isArray(d.items)) return null;
  const problems = officialProblems(d.items);
  const bad = new Set(problems.map((p) => p.split(':')[0]));
  return d.items.filter((i) => !bad.has(i.id));
}
export async function loadSources(build: string, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierSourceRow[] | null> {
  const d = await staticDoc<{ sources: GlacierSourceRow[] }>(build, GLACIER_SOURCES_FILE, signal, bases);
  return d && Array.isArray(d.sources) ? d.sources : null;
}
export const loadOutline = (build: string, region: string, level: 1 | 2 | 3, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierOutlineFC>(build, glacierOutlineFile(region, level), signal, bases);
export const loadEpoch = (build: string, region: string, year: number | string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierOutlineFC>(build, glacierEpochFile(region, year), signal, bases);
export const loadHypso = (build: string, region: string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierHypsoDoc>(build, glacierHypsoFile(region), signal, bases);
export const loadSeries = (build: string, region: string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierSeriesDoc>(build, glacierSeriesFile(region), signal, bases);
export const loadProj = (build: string, region: string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierProjDoc>(build, glacierProjFile(region), signal, bases);

/**
 * Phase GH — elevation change per glacier (Hugonnet et al. 2021) of one region, through the contract rules; a violating document is dropped
 * whole. Callers ask only when the pointer says the build carries the files (`index.static.dhdt === build`).
 */
export async function loadElev(build: string, region: string, byId: ReadonlyMap<string, GlacierCatalogEntry>, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierElevDoc | null> {
  const d = await staticDoc<GlacierElevDoc>(build, glacierElevFile(region), signal, bases);
  return d && d.build === build && elevProblems(d, region, byId).length === 0 ? d : null;
}
/**
 * Phase GH, second product — mass balance, volume and mass change per period and the yearly cumulative elevation change of one region,
 * through the contract rules; a violating document is dropped whole. Callers ask only when the pointer names this build
 * (`index.static.hugonnet === build`).
 */
export async function loadHugonnet(build: string, region: string, byId: ReadonlyMap<string, GlacierCatalogEntry>, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierHugonnetDoc | null> {
  const d = await staticDoc<GlacierHugonnetDoc>(build, glacierHugonnetFile(region), signal, bases);
  return d && d.build === build && hugonnetProblems(d, region, byId).length === 0 ? d : null;
}

/** One season document (immutable name = stand), through the contract rules before it reaches the page. */
export function loadSeasonDoc(year: number | string, region: string, stand: string, byId: ReadonlyMap<string, GlacierCatalogEntry>, _signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierSeasonDoc | null> {
  return once(`${bases.cdn}|season|${year}|${region}|${stand}`, async () => {
    try {
      const d = await fetchGlacier(glacierSeasonPath(year, region, stand), 'json', undefined, bases) as GlacierSeasonDoc;
      return seasonProblems(d, region, byId as ReadonlyMap<string, GlacierSatCatalogRow>).length === 0 ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}
/** Newest satellite row per glacier: the season documents of the two newest years named by `index.sat`, all regions in parallel. */
export async function loadSatLatest(sat: GlacierSatIndex, byId: ReadonlyMap<string, GlacierCatalogEntry>, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<Map<string, GlacierSatLatest>> {
  const out = new Map<string, GlacierSatLatest>();
  const years = Object.keys(sat.seasons ?? {}).filter((y) => /^\d{4}$/.test(y)).sort().slice(-2);
  const jobs: Array<Promise<GlacierSeasonDoc | null>> = [];
  for (const y of years) for (const [region, stand] of Object.entries(sat.seasons[y])) jobs.push(loadSeasonDoc(y, region, stand, byId, signal, bases));
  for (const doc of await Promise.all(jobs)) {
    if (!doc) continue;
    for (const [id, rows] of Object.entries(doc.glaciers)) {
      const last = rows[rows.length - 1];
      if (!last) continue;
      const cur = out.get(id);
      if (!cur || last[0] > cur.date) out.set(id, { date: last[0], row: last, year: doc.year });
    }
  }
  return out;
}

/** TSLA snow-line climatology per class-A glacier (weekly p10/p50/p90 from day of year `doy0`), `clima/<region>.json` of the static build. */
export interface GlacierClimaDoc { schema: 1; kind: 'glacier/clima'; build: string; region: string; doy0: number; bin: number; cols: string[]; source: string; glaciers: Record<string, { rgi7: string; n: number; weeks: Array<[number, number, number, number] | null> }> }
export async function loadClima(build: string, region: string, byId: ReadonlyMap<string, GlacierCatalogEntry>, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierClimaDoc | null> {
  const d = await staticDoc<GlacierClimaDoc>(build, `clima/${region}.json`, signal, bases);
  return d && climaProblems(d, region, byId as ReadonlyMap<string, GlacierSatCatalogRow>).length === 0 ? d : null;
}

/** One melt run (immutable name = run hour), through the contract rules; an unreadable or violating document is `null` ("Keine Daten", never a number). */
export function loadMelt(run: string, catalogIds: ReadonlySet<string> | undefined, _signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierMeltDoc | null> {
  return once(`${bases.cdn}|melt|${run}`, async () => {
    try {
      const d = await fetchGlacier(glacierMeltRunPath(run), 'json', undefined, bases) as GlacierMeltDoc;
      return meltProblems(d, catalogIds).length === 0 ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}

/** All season rows of ONE glacier, per year, from the season documents the index names (every year, its region only). */
/** Phase GW — the daily weather document of one run, through the contract rules; unreadable or violating ⇒ `null` ("Keine Daten"). */
export function loadWeather(run: string, catalogIds: ReadonlySet<string> | undefined, bases = glacierBasesFrom()): Promise<GlacierWeatherDoc | null> {
  return once(`${bases.cdn}|wx|${run}`, async () => {
    try {
      const d = await fetchGlacier(glacierWeatherRunPath(run), 'json', undefined, bases) as GlacierWeatherDoc;
      return weatherProblems(d, catalogIds).length === 0 ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}
/** Phase GO — the mapping glacier → nearest station per quantity (immutable name); unreadable or violating ⇒ `null` (the brief shows nothing). */
export function loadStationMap(file: string, catalogIds: ReadonlySet<string> | undefined, bases = glacierBasesFrom()): Promise<StnMapDoc | null> {
  return once(`${bases.cdn}|stnmap|${file}`, async () => {
    if (!GLACIER_STN_MAP_RE.test(file)) return null;
    try {
      const d = await fetchGlacier(glacierStnMapPath(file), 'json', undefined, bases) as StnMapDoc;
      // ids of an older catalogue are not a violation: the brief only ever looks up the glacier it shows
      return stnMapProblems(d).length === 0 && d.file === file && (!catalogIds || Object.keys(d.glaciers).some((id) => catalogIds.has(id))) ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}
/** Phase GO — the station values of one slot (`hour` = slot key, full or half hour), through the contract rules; unreadable or violating ⇒ `null` ("Keine Daten", never a number). */
export function loadStationHour(hour: string, bases = glacierBasesFrom()): Promise<StnHourDoc | null> {
  return once(`${bases.cdn}|stnh|${hour}`, async () => {
    if (!GLACIER_STN_SLOT_RE.test(hour)) return null;
    try {
      const d = await fetchGlacier(glacierStnHourPath(hour), 'json', undefined, bases) as StnHourDoc;
      return stnHourProblems(d).length === 0 && d.hour === hour ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}
/**
 * Phase GV — one day of the snow analysis (`snow/<yyyymmdd>.json`, never rewritten once published ⇒ CDN first), through the contract
 * rules; "not there" ⇒ `'absent'`, unreadable or violating ⇒ `null` — both are "Keine Daten" with their own reason, never a number.
 */
export function loadSnowDay(day: string, bases = glacierBasesFrom()): Promise<SnowDayDoc | 'absent' | null> {
  return once(`${bases.cdn}|snowd|${day}`, async () => {
    if (!GLACIER_SNOW_DAY_RE.test(day)) return null;
    try {
      const d = await fetchGlacier(glacierSnowDayPath(day), 'json', undefined, bases) as SnowDayDoc;
      return snowDayProblems(d).length === 0 && d.day === day ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return e instanceof GlacierNotThere ? 'absent' as const : null; }
  });
}
/** Phase GV — the cells per glacier the analysis is averaged over (immutable name per catalogue build), through the contract rules. */
export function loadSnowCells(file: string, bases = glacierBasesFrom()): Promise<SnowCellsDoc | null> {
  return once(`${bases.cdn}|snowc|${file}`, async () => {
    if (!GLACIER_SNOW_STATIC_RE.test(file)) return null;
    try {
      const d = await fetchGlacier(glacierSnowCellsPath(file), 'json', undefined, bases) as SnowCellsDoc;
      return snowCellsProblems(d).length === 0 && d.file === file ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}

/**
 * Phase GD — the snowpack of one run WITHOUT the precipitation factor (`snowpack/open/<run>.json`: open terrain at the glacier's elevations, what a station
 * measures; computed), through the contract rules; missing, unreadable or violating ⇒ `null`. The chain with the factor is never shown in its place.
 */
export function loadSnowpack(run: string, catalogIds: ReadonlySet<string> | undefined, bases = glacierBasesFrom()): Promise<GlacierSnowpackDoc | null> {
  return once(`${bases.cdn}|pack|${run}`, async () => {
    if (!GLACIER_SNOWPACK_RUN_RE.test(run)) return null;
    try {
      const d = await fetchGlacier(glacierSnowpackOpenRunPath(run), 'json', undefined, bases) as GlacierSnowpackDoc;
      return snowpackProblems(d, catalogIds).length === 0 && d.run === run && d.rules.precip.rule === 'open' ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}

/** Phase GW — the hourly chunk of one region (48 h); it must belong to `daily` (same run, same stand of buscosun Fusion). */
export function loadWeatherHourly(daily: GlacierWeatherDoc, region: string, bases = glacierBasesFrom()): Promise<GlacierWeatherHourlyDoc | null> {
  return once(`${bases.cdn}|wxh|${daily.run}|${region}`, async () => {
    if (!daily.regions.includes(region)) return null;
    try {
      const d = await fetchGlacier(glacierWeatherHourlyPath(daily.run, region), 'json', undefined, bases) as GlacierWeatherHourlyDoc;
      return weatherHourlyProblems(d, daily).length === 0 ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  });
}

export async function loadSeasonRowsOf(g: GlacierCatalogEntry, sat: GlacierSatIndex, byId: ReadonlyMap<string, GlacierCatalogEntry>, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<Map<number, GlacierSeasonRow[]>> {
  const out = new Map<number, GlacierSeasonRow[]>();
  const years = Object.keys(sat.seasons ?? {}).filter((y) => /^\d{4}$/.test(y)).sort();
  const docs = await Promise.all(years.map((y) => (sat.seasons[y]?.[g.region] ? loadSeasonDoc(y, g.region, sat.seasons[y][g.region], byId, signal, bases) : Promise.resolve(null))));
  docs.forEach((d, i) => { const rows = d?.glaciers[g.id]; if (rows?.length) out.set(Number(years[i]), rows); });
  return out;
}

/** Build report (file list): which earlier outlines a region has — the sheet asks for exactly those. */
export interface GlacierReportDoc { build: string; files: Record<string, unknown> }
export const loadReport = (build: string, signal?: AbortSignal, bases = glacierBasesFrom()) => staticDoc<GlacierReportDoc>(build, 'report.json', signal, bases);
/** Years of the earlier outlines of a region (`outline/<region>-e<year>.json`), newest first. */
export const epochYearsOf = (report: GlacierReportDoc | null, region: string): number[] => {
  if (!report?.files) return [];
  const re = new RegExp(`^outline/${region}-e(\\d{4})\\.json$`);
  return Object.keys(report.files).map((f) => re.exec(f)?.[1]).filter((y): y is string => !!y).map(Number).sort((a, b) => b - a);
};
/** DEM grids of the static tree: `dem/<region>.json` (class A/B outside Germany; 0.3–6 MB per region, loaded only for the sheet's snow zone). */
export async function loadDemGrid(build: string, region: string, id: string, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierDemGrid | null> {
  const d = await staticDoc<{ glaciers: Record<string, GlacierDemGrid> }>(build, `dem/${region}.json`, signal, bases);
  return d?.glaciers?.[id] ?? null;
}

/**
 * The change feed: the document of the pointer's week and of the week before, through the contract rules (a violating document is dropped whole — never
 * half a feed), merged newest first. The week document is rewritten under the same path every day, so it is read RAW-first like the pointer (the CDN
 * node can be 12 hours old). `official` = the curated items the verbatim rule is checked against.
 */
export async function loadFeed(pointer: GlacierFeedPointer | undefined, official: readonly import('./glacierContract').GlacierOfficialItem[], glacierIds: ReadonlySet<string>, signal?: AbortSignal, bases = glacierBasesFrom()): Promise<GlacierFeedEvent[] | null> {
  if (!pointer?.week) return null;
  // the pointer's week and the one before it — but only a week the pointer lists (a request for a missing file is a red line in every visitor's console)
  const prev = previousWeekKey(Date.parse(`${pointer.week.slice(0, 4)}-01-04T12:00:00Z`) + (Number(pointer.week.slice(6)) - 1) * 7 * 86_400_000);
  const weeks = pointer.weeks ? [pointer.week, ...(pointer.weeks.includes(prev) ? [prev] : [])] : [pointer.week];
  const docs = await Promise.all(weeks.map(async (w) => {
    try {
      const d = await fetchGlacier(glacierFeedPath(w), 'json', signal, bases, 'raw') as GlacierFeedDoc;
      return feedProblems(d, official, glacierIds).length === 0 ? d : null;
    } catch (e) { if (isAbort(e)) throw e; return null; }
  }));
  if (!docs[0]) return null;
  const seen = new Set<string>();
  const events = docs.flatMap((d) => d?.events ?? []).filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.w - a.w || (a.id < b.id ? -1 : 1)));
  return events;
}

