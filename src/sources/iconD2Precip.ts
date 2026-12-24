/**
 * DWD ICON-D2 — Niederschlags-Forecast (Hauptlayer ab +2 h).
 *
 * `tot_prec` ist **akkumulierter** Niederschlag seit Laufbeginn in kg/m² (mm); die Stundenrate = Differenz
 * aufeinanderfolgender Schritte. Der Producer (`scripts/repack-icon-d2.mjs`) rechnet sie und legt fertige Bilder in den
 * Datenbaum (R2); dieser Leser holt sie von dort und nur von dort. ICON-D2, 2,2 km (reguläres Gitter 0,02°), alle 3 h,
 * CC BY 4.0.
 */

import { decompress } from './decompress';
import type { QuadCorners } from '../scalar/RainLayer';
import { stepsForNowWindow } from './frameAtValidTime';
import {
  repackUsable, resolveRepackForRun, loadPrecipStep, precipStepsUsable, preconnectDataCdn, resolveRunFromRepackIndex, type RepackFamily,
  // Phase RN-2: the precipitation from the data repo only — the retry, the reason of a failure
  retryRepackNow, repackStatus,
} from './repackSource';
import { pause, IconD2NotInRepo } from './iconD2Repo';
export { IconD2NotInRepo };

export const ICON_D2_ATTRIBUTION =
  'Niederschlag-Forecast: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" ' +
  'target="_blank" rel="noopener">DWD ICON-D2</a> · CC BY 4.0';


export interface IconD2Frame {
  /** Gültigkeitszeit dieser Stundenrate (Ende des Akkumulationsintervalls). */
  validAt: Date;
  /** Vorlaufstunde ab Modelllauf. */
  stepHours: number;
  /** Kompaktes Werte-Grid (1 Byte/Zelle, north-up) für RainLayer.setFrame. */
  values: Uint8Array;
  width: number;
  height: number;
}

export interface IconD2Precip {
  runAt: Date;
  frames: IconD2Frame[];
  corners: QuadCorners;
}

interface RunInfo { runStr: string; runAt: Date; steps: number[]; }

/**
 * Lauf und Schritte einer Familie aus dem Index des Datenbaums (geteiltes 60-s-Promise, also kein eigener Abruf je Layer).
 * Nicht lesbar ⇒ `IconD2NotInRepo`; die alten DWD-Verzeichnisse (Listing, GRIB) gibt es seit Dezember 2026 nicht mehr.
 */
export async function resolveLatestRun(param: string, signal: AbortSignal | undefined, family: RepackFamily): Promise<RunInfo> {
  preconnectDataCdn();
  const run = await resolveRunFromRepackIndex(family, signal);
  if (!run) throw new IconD2NotInRepo(`ICON-D2 ${param}: Lauf nicht aus dem Index des Daten-Repos lesbar`);
  return { runStr: run.runStr, runAt: run.runAt, steps: run.steps };
}

// ---------------------------------------------------------------------------
// Decompressed-GRIB-Cache (Cache API). Der teuerste Schritt ist mit Abstand das
// bz2-Entpacken (pure-JS-Lib, ~7 s/Feld!) — Decode (≈18 ms) und Fetch (≈165 ms)
// sind klein. ICON-D2-Dateien sind pro Lauf unveränderlich (URL enthält den
// Lauf) → wir cachen die ENTPACKTEN Bytes. Treffer überspringt fetch + bz2 und
// dekodiert nur neu. Reloads / Re-Aktivierungen werden dadurch quasi sofort.
// ---------------------------------------------------------------------------
const GRIB_CACHE = 'icon-d2-grib-decompressed-v1';
const GRIB_CACHE_MAX = 140; // ~1 voller Lauf mehrerer Layer; Browser evictet bei Quota ohnehin
let gribCacheP: Promise<Cache | null> | null = null;
function gribCache(): Promise<Cache | null> {
  if (!gribCacheP) {
    gribCacheP = typeof caches !== 'undefined'
      ? caches.open(GRIB_CACHE).catch(() => null)
      : Promise.resolve(null);
  }
  return gribCacheP;
}
async function pruneGribCache(cache: Cache): Promise<void> {
  try {
    const keys = await cache.keys(); // Einfüge-Reihenfolge → FIFO-Eviction
    for (let i = 0; i < keys.length - GRIB_CACHE_MAX; i++) await cache.delete(keys[i]);
  } catch { /* ignore */ }
}

/** Holt + entpackt ein GRIB2-Feld und cacht die ENTPACKTEN Bytes (ohne Decode).
 *  Einziger Nutzer: der Zell-Index für AICON (`iconGlobalSource`). */
export async function fetchDecompressedCached(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const cache = await gribCache();
  if (cache) {
    const hit = await cache.match(url);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`ICON-D2: ${res.status} (${url})`);
  const decompressed = await decompress(await res.arrayBuffer());
  if (cache) {
    // Kopie cachen (put konsumiert den Body); fire-and-forget + FIFO-Prune. Die
    // `.slice()` läuft synchron VOR einem etwaigen Transfer des Originalpuffers.
    cache.put(url, new Response(decompressed.slice().buffer))
      .then(() => pruneGribCache(cache)).catch(() => {});
  }
  return decompressed;
}

/**
 * ICON-D2-Niederschlag: tot_prec (akkumuliert) → Stundenrate mm/h.
 * Auf +27 h gekappt (Spec-Standardhorizont; die seltene +45-h-Reichweite des
 * 03-UTC-Laufs ist bewusst weggelassen, halbiert die Frame-Zahl/Ladezeit).
 */
export async function fetchIconD2Precip(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Precip) => void,
  /** `nowOnly` (Testmodus „startnow", MapView): nur das Fenster „jetzt" … „+ahead". */
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2Precip> {
  return fetchPrecipRepoOnly(signal, onProgress, opts);
}

const PRECIP_MAX_STEP = 27;
const PRECIP_CDN_CONCURRENCY = 3;

// ---------------------------------------------------------------------------
// Phase RN-2 — ICON-D2 precipitation from the data repo only (audit/radar-nur-datenrepo.md §8, E-RN-5, Jan 18.11.2026)
// ---------------------------------------------------------------------------
// Until RN-2 every miss on the repo way ended at the DWD: the run from the directory listing (`/_dwd_opendata`), the
// fields as GRIB (`/_dwd_grib`, 2,0–2,3 MB per step) — and one slow CDN answer was enough (measured 18.11.: jsDelivr 4–24 s
// for the index and a pointer against a 3-s deadline). Now the run comes from the repo's index, the frames are its
// images, and a failure is REPEATED instead of handed to the DWD: every file once more on raw.githubusercontent
// (`repackSource.ts`), and the whole load up to `PRECIP_REPO_TRIES` times with the pauses of `PRECIP_REPO_RETRY_MS`.
// After that a named error (`IconD2NotInRepo`) — the radar still covers „jetzt" … +2 h, the caller may ask again later.
// What it costs, named: the run is the newest REPACKED one — while the producer has not repacked a new DWD run yet
// (measured 18.11.: run 18 UTC in the index at 19:07 UTC), the map stays on the run before.
/** Attempts of one precipitation load on the repo way, and the pauses between them. set. */
export const PRECIP_REPO_TRIES = 3;
export const PRECIP_REPO_RETRY_MS: readonly number[] = [3_000, 8_000];
// `IconD2NotInRepo` (re-exported above): the forecast is not readable from the data repo right now, after all attempts.

async function fetchPrecipRepoOnly(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Precip) => void,
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2Precip> {
  preconnectDataCdn();
  const why: { text?: string } = {};
  for (let i = 0; i < PRECIP_REPO_TRIES; i++) {
    if (i > 0) {
      await pause(PRECIP_REPO_RETRY_MS[Math.min(i - 1, PRECIP_REPO_RETRY_MS.length - 1)], signal);
      retryRepackNow();   // open the latch, forget failed index/pointer answers — this caller has no GRIB way to fall back to
    }
    const got = await fetchPrecipRepack(signal, onProgress, opts, why).catch((e) => { why.text = String((e as Error)?.message ?? e); return null; });
    if (got) return got;
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    if (typeof console !== 'undefined' && i < PRECIP_REPO_TRIES - 1) {
      console.info(`[repack] Niederschlag-Forecast: Versuch ${i + 1}/${PRECIP_REPO_TRIES} ohne Ergebnis (${why.text ?? 'unbekannt'}) → noch einmal aus dem Daten-Repo.`);
    }
  }
  throw new IconD2NotInRepo(`ICON-D2 Niederschlag: nach ${PRECIP_REPO_TRIES} Versuchen nicht aus dem Daten-Repo lesbar (${why.text ?? 'unbekannt'})`);
}

/**
 * Niederschlag aus dem Daten-CDN (BW-6c, `audit/bandbreite.md` §25.4 (3)).
 *
 * Anders als die Ein-Kanal-Layer ist diese Familie SEQUENZIELL: `decodeGridStep`
 * differenziert jeden Schritt gegen den zuvor geladenen, und aus dem ERSTEN
 * Schritt des Fensters entsteht kein Frame (er ist nur Referenz). Ein PNG ist
 * deshalb nur dann derselbe Wert, wenn sein `ref` genau der Schritt ist, den
 * dieser Aufruf als Vorgänger hätte — `precipStepsUsable` prüft das für die
 * ganze Folge. Und gemischt geht es nicht: fiele Schritt k+1 auf GRIB zurück,
 * bräuchte er die ROHEN Werte von Schritt k, die ein PNG nicht hat. Also: jeder
 * Fehlschlag ⇒ `null` ⇒ der ganze Ladevorgang noch einmal.
 */
async function fetchPrecipRepack(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Precip) => void,
  opts?: { nowOnly?: boolean; aheadHours?: number },
  /** `why.text` says what was missing when the answer is `null`. */
  why?: { text?: string },
): Promise<IconD2Precip | null> {
  const no = (text: string): null => { if (why) why.text = text; return null; };
  if (!repackUsable()) return no('Daten-Repo-Weg gesperrt');
  const resolved = await resolveRunFromRepackIndex('precip', signal);
  if (!resolved) return no('Index des Daten-Repos nicht lesbar oder ohne Niederschlags-Lauf');
  const { runStr, runAt } = resolved;
  const capped = resolved.steps.filter((s) => s <= PRECIP_MAX_STEP);
  const steps = opts?.nowOnly ? stepsForNowWindow(capped, runAt, opts.aheadHours ?? 0) : capped;
  const section = await resolveRepackForRun(runStr, 'precip', steps);
  if (!section?.precip) return no(`kein Abschnitt für Lauf ${runStr}`);
  const usable = precipStepsUsable(section, steps);
  if (!usable) return no(`Schrittfolge von Lauf ${runStr} nicht gedeckt`);

  const c = section.precip.grid.corners;
  const corners: QuadCorners = [c.nw, c.ne, c.se, c.sw];
  const frames: IconD2Frame[] = [];
  let failed = false;
  let ptr = 0;
  const workers = Array.from({ length: Math.min(PRECIP_CDN_CONCURRENCY, usable.length) }, async () => {
    while (ptr < usable.length && !failed) {
      const step = usable[ptr++];
      const png = await loadPrecipStep(section, step, signal);
      if (!png) { failed = true; return; }
      frames.push({
        validAt: new Date(runAt.getTime() + step * 3600_000),
        stepHours: step, values: png.values, width: png.width, height: png.height,
      });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      if (onProgress) onProgress({ runAt, frames: [...frames], corners });
    }
  });
  await Promise.all(workers);
  if (failed || signal?.aborted || frames.length === 0) return no(failed ? `Bild von Lauf ${runStr} nicht ladbar (${repackStatus().reason || 'unbekannt'})` : 'keine Frames');
  return { runAt, frames, corners };
}
