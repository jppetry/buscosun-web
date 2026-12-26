/**
 * Live-Manifeste der Warm-Crons (`/latest-{grib,wind}.json`) — Abruf-URL und
 * Frühstart. Bewusst OHNE Abhängigkeiten: der Router (index-Chunk) stößt den
 * Abruf an, sobald die Route feststeht, also parallel zum Download des
 * Seiten-Chunks — und nicht erst 2,4 s später, wenn die Karte gemountet ist
 * (LE1/H2, `audit/layer-erstbild.md` §2.1: Manifest heute bei 2 433 ms, TTFB
 * 0,4–0,75 s, jedes Layerbild wartet dahinter).
 *
 * BW-11 (2026-08-26): der Abruf-URL bekommt einen Minuten-Stempel — derselbe
 * Takt wie `MANIFEST_TTL_MS`, also höchstens ein zusätzlicher Eintrag je Minute
 * und Datei. `cache: 'no-store'` wirkt erst im HTTP-Layer, ein Service Worker
 * greift DAVOR; der Stempel ändert den Cache-Schlüssel, nicht den Pfad — der
 * alte Worker findet nichts und geht ans Netz, der neue (`LIVE_RE` prüft
 * `pathname`) bleibt network-first. Identitätsschlüssel bleibt der Pfad.
 */
import { DATA_BASE } from './dataBase.ts';

/** Kurzer In-Memory-Takt der Manifeste (Sitzungs-Cache in `gribManifest`,
 *  Stempel hier, Frühstart-Frist unten): EINE Zahl für alle drei. */
export const MANIFEST_TTL_MS = 60 * 1000;

export function liveManifestUrl(url: string, nowMs: number = Date.now()): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}t=${Math.floor(nowMs / MANIFEST_TTL_MS)}`;
}

// ---------------------------------------------------------------------------
// BW-12 (§31.16): der Schalter des Index-Wegs — hier, nicht in `repackSource`
//
// Er wird an ZWEI weit auseinanderliegenden Stellen gebraucht: vom Resolver
// (`resolveRunFromRepackIndex`, der den Lauf aus dem Daten-Index liest) und vom
// Frühstart weiter unten, der die Manifeste vorlädt. Dieses Modul ist bewusst
// abhängigkeitsfrei und wird vom Router-Chunk importiert — deshalb wohnt die
// EINE Fassung hier, und `repackSource` reicht sie nur durch. Zwei Kopien
// derselben Flag-Logik wären genau die Drift, die man später sucht.
//
// **Default AN seit dem Gate GBW12** (`audit/bandbreite.md` §31.16): der Lauf
// kommt aus dem Index des Daten-Repos, die beiden Warm-Crons sind abgeschaltet.
// `?repackrun=0` (bzw. `localStorage.repackrun = '0'`) ist der benannte
// Rückfallweg (Rule 2) und stellt die alte Kette wieder her: Manifest zuerst,
// dann Directory-Scan. Die Query schlägt den Speicher in beide Richtungen.
// ---------------------------------------------------------------------------

export function repackRunFlagFrom(search: string, stored: string | null): boolean {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('repackrun');
  if (q === '1') return true;
  if (q === '0') return false;
  return stored !== '0';
}

export function repackRunEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  let stored: string | null = null;
  try { stored = window.localStorage?.getItem('repackrun') ?? null; } catch { /* Safari-Privatmodus wirft */ }
  try { return repackRunFlagFrom(window.location.search, stored); } catch { return false; }
}

interface Warm { at: number; p: Promise<Response> }
const warm = new Map<string, Warm>();

/**
 * Startet den Abruf eines Live-Manifests vor, ohne auf ihn zu warten. Ein
 * zweiter Aufruf innerhalb des TTL ist ein No-op. Fehler meldet nicht der
 * Frühstart, sondern der Verbraucher (`takeWarmManifest` liefert das Promise
 * samt Ablehnung — dort gilt wie bisher „Manifest unbrauchbar → Scan").
 */
export function warmLiveManifest(path: string, nowMs: number = Date.now()): boolean {
  if (typeof fetch !== 'function') return false;
  // V-BW-53 (§31.16): läuft der Index-Weg, wird kein Manifest mehr gelesen —
  // der Frühstart wären zwei Abrufe für nichts. Er bleibt für den Rückfallweg
  // (`?repackrun=0`) und für Node/Verifier (dort ist `repackRunEnabled()`
  // mangels `window` immer false) unverändert erhalten. Preis, ehrlich benannt:
  // fällt der Index zur Laufzeit aus, holt der Verbraucher das Manifest selbst
  // — ohne den ~1,5-s-Vorsprung aus LE1/H2.
  if (repackRunEnabled()) return false;
  const cur = warm.get(path);
  if (cur && nowMs - cur.at < MANIFEST_TTL_MS) return false;
  const p = fetch(liveManifestUrl(path, nowMs), { cache: 'no-store' });
  p.catch(() => { /* der Verbraucher sieht die Ablehnung, nicht der Frühstart */ });
  warm.set(path, { at: nowMs, p });
  return true;
}

/**
 * Nimmt einen vorgestarteten Abruf EINMAL entgegen (der Antwortkörper ist nur
 * einmal lesbar). `null`, wenn keiner läuft oder er älter als das TTL ist —
 * dann holt der Verbraucher selbst, genau wie ohne Frühstart.
 */
export function takeWarmManifest(path: string, nowMs: number = Date.now()): Promise<Response> | null {
  const cur = warm.get(path);
  if (!cur) return null;
  warm.delete(path);
  return nowMs - cur.at < MANIFEST_TTL_MS ? cur.p : null;
}

// ---------------------------------------------------------------------------
// Frühstart des Daten-Index (Jan 06.11.2026)
//
// Seit BW-12 kommt der Lauf jedes Layers aus dem Index des Daten-Repos, nicht
// mehr aus dem Manifest — der Manifest-Frühstart oben ist auf dem Index-Weg
// deshalb ein No-op (V-BW-53), und der Index selbst ging erst nach dem Mount
// der Karte raus (116 KB, +93 ms warm, +1,36 s nach einem Purge, jedes
// Layerbild wartet dahinter). Hier startet er, sobald die Route feststeht —
// parallel zum Download von MapView und MapLibre. `repackSource` nimmt die
// laufende Antwort EINMAL entgegen (`takeWarmRepackIndex`); ohne sie holt es
// wie bisher selbst. Die beiden Konstanten wohnen hier (abhängigkeitsfrei,
// Router-Chunk), `repackSource` reicht sie nur durch — wie den Schalter oben.
// ---------------------------------------------------------------------------

/**
 * Basis der Repack-Dateien. Phase R2 (`audit/data-r2.md`): R2 unter festem Pfad, aus `dataBase.ts` — kein `@main`, kein
 * Commit. Der Producer-Spiegel `CDN_BASE` in `scripts/lib/repackManifest.mjs` beschreibt weiter den Publisher der alten Linie.
 */
export const DATA_CDN_BASE = DATA_BASE;
/** Der Repack-Index unter festem Pfad (`max-age=30`). */
export const DATA_INDEX_CDN_URL = `${DATA_CDN_BASE}/index.json`;

let warmIndex: Warm | null = null;
let indexCopy: Promise<unknown> | null = null;
/** The page shell of a map starts this request before any script has loaded (`scripts/generate-seo.mjs`). */
type EarlyIndex = { __bsIndex?: Warm };

/** Startet den Abruf des Daten-Index vor. No-op ohne Index-Weg (`?repackrun=0`: dort greift der Manifest-Frühstart) und im TTL. */
export function warmRepackIndex(nowMs: number = Date.now()): boolean {
  if (typeof fetch !== 'function' || !repackRunEnabled()) return false;
  if (warmIndex && nowMs - warmIndex.at < MANIFEST_TTL_MS) return false;
  const w = window as unknown as EarlyIndex;
  const early = w.__bsIndex;
  delete w.__bsIndex;
  const p = early && nowMs - early.at < MANIFEST_TTL_MS ? early.p.catch(() => fetch(DATA_INDEX_CDN_URL, { cache: 'no-store' })) : fetch(DATA_INDEX_CDN_URL, { cache: 'no-store' });
  // Copied before the reader takes the answer: a body can be read only once.
  indexCopy = p.then((r) => (r.ok ? r.clone().json() as Promise<unknown> : null)).catch(() => null);
  p.catch(() => { /* der Verbraucher sieht die Ablehnung, nicht der Frühstart */ });
  warmIndex = { at: nowMs, p };
  return true;
}

/** The document of the early index request for a second reader (`warmField.ts`); null without an early start. */
export function warmIndexCopy(): Promise<unknown> | null { return indexCopy; }

/** Nimmt den vorgestarteten Index-Abruf EINMAL entgegen; `null` für jede andere URL, ohne Frühstart oder nach dem TTL. */
export function takeWarmRepackIndex(url: string, nowMs: number = Date.now()): Promise<Response> | null {
  if (url !== DATA_INDEX_CDN_URL || !warmIndex) return null;
  const cur = warmIndex;
  warmIndex = null;
  return nowMs - cur.at < MANIFEST_TTL_MS ? cur.p : null;
}

/** Nur für Verifier/Tests. */
export function _warmManifestCount(): number { return warm.size; }
export function _resetWarmManifests(): void { warm.clear(); }
