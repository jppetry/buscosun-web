/**
 * Repack-Quelle (Phase BW-3, `audit/bandbreite.md` §22) — die EINE Stelle, an der
 * der Client die vorprozessierten ICON-D2-Bilder aus dem Daten-CDN liest.
 *
 * Warum es sie gibt: eine Kaltsitzung der Wetterkarte lud gemessen **6,73 MiB**
 * GRIB über Netlify, obwohl die App daraus sofort ein 608×373-Bild mit 8 bit
 * rechnet. Der Repack macht diesen Schritt einmal zentral (BW-1) und legt das
 * Ergebnis unveränderlich ab (BW-2). Hier wird es abgeholt.
 *
 * ── Was dieses Modul NICHT tut ─────────────────────────────────────────────
 * Es rechnet nichts. Die Zahlen im Bild sind das Ergebnis von `buildWindRgba` /
 * `buildTempRgba` — denselben Modulen, die der Client sonst selbst aufruft.
 * Deshalb gibt es hier keine zweite Mathematik, die driften könnte; `verify:repack`
 * prüft je Lauf, dass beide Wege byte-gleich enden.
 *
 * ── Die Familien sind nicht symmetrisch ────────────────────────────────────
 *   wind-NNN.png      Farbtyp 2 (RGB)          → R = u, G = v, B = 0, A = 255
 *   temp-NNN.png      Farbtyp 4 (Grau + Alpha) → R = G = B = °C, A = Maske
 *   hsurf-v1.png      Farbtyp 0 (Grau)         → R = G = B = Orographie
 *   gust/thunder/rotation/lpi/snowdepth/snowfresh-NNN.png (BW-6, §25)
 *                     Farbtyp 4 (Grau + Alpha) → R = G = B = Wert, A = Maske
 *   precip-NNN.png    Farbtyp 0 (Grau), VOLLE Auflösung → R = G = B = mm/h ÷ 20
 *
 * Wind ist damit fertig, sobald das Bild dekodiert ist. Temperatur NICHT: der
 * Browser expandiert Grau auf alle drei Farbkanäle, also stünde die Temperatur
 * auch im Grünkanal — genau dort, wo der `ScalarLayer` die Bezugshöhe liest
 * (`raw.g * u_dem_max`). Ungefiltert durchgereicht ergäbe das eine Karte, die
 * aussieht wie immer und deren Höhenkorrektur 20 °C als 2 400 m Bezugshöhe
 * rechnet. `composeTempRgba()` setzt die zwei Dateien deshalb zusammen — nach
 * derselben Regel wie der Producer (`scripts/repack-icon-d2.mjs`).
 *
 * Die Ein-Kanal-Familien lesen nur R und A (kein `demRefine`, §25.4 (1)); der
 * expandierte Grünkanal wird trotzdem genullt (`composeScalarRgba`), damit das
 * Bild BYTE-gleich zu `scalarFrameBuild.ts` ist — nicht nur „gleich genug".
 * Niederschlag ist kein Canvas, sondern das `Uint8Array`, das der Kompositor
 * liest; und er ist SEQUENZIELL: jedes Bild nennt den Schritt, gegen den es
 * deakkumuliert wurde (`ref`). Der Client nimmt den Weg nur, wenn das genau die
 * Referenz ist, die sein GRIB-Pfad wählen würde (§25.4 (3)).
 *
 * ── Fallback ist der Normalfall, nicht der Störfall ────────────────────────
 * Zwischen DWD-Veröffentlichung und Producer-Lauf nennt das Manifest einen Lauf,
 * den das Daten-Repo noch nicht führt. Dann fehlt der Abschnitt und der Aufrufer
 * lädt GRIB — mehrmals täglich der erwartete Zustand. Kein Fehler, keine Meldung.
 */

import { GRIB_MANIFEST_URL, readManifestRepack } from './gribManifest';
import { DATA_CDN_BASE, DATA_INDEX_CDN_URL, repackRunEnabled, takeWarmRepackIndex } from './liveManifest';
import { lzEnabled } from './loadTuning';
import { reportManifest, stateFromUpdatedAt } from './manifestHealth';
import {
  GUST_VMIN, GUST_VMAX, LPI_VMIN, LPI_VMAX, SNOW_DEPTH_VMAX_CM, SNOW_FRESH_VMAX_CM,
  THUNDER_VMIN, THUNDER_VMAX, ROTATION_VMIN, ROTATION_VMAX,
} from './scalarFrameBuild';
import { PRECIP_VMAX, CAPE_MAX } from '../scalar/RainLayer';

/** Schema-Version des Manifest-Abschnitts. Muss zu `scripts/lib/repackManifest.mjs` passen. */
export const REPACK_SCHEMA = 1;

/**
 * Die Familien, die dieser Client kennt — SPIEGEL von `FAMILIES` in
 * `scripts/lib/repackManifest.mjs` (`verify:repack` prüft die Gleichheit der
 * Schlüssel und Kanäle). Hier steht nur, was der Leser braucht: Kanalzahl,
 * ob das Bild in voller Auflösung liegt, ob es sequenziell ist — und die
 * Skala, gegen die der Abschnitt geprüft wird. Sie ist KEIN Zubehör: nennt
 * das Manifest eine andere Skala als der Code hier, sind Producer und Client
 * auseinandergelaufen, und der Abschnitt wird abgelehnt statt falsch gelesen.
 */
export const REPACK_FAMILIES = {
  wind:        { channels: 3 },
  // Phase WH (audit/wind-2km.md): the same wind at every model cell (1215×746) — its own grid in the entry.
  windHd:      { channels: 3, hd: true },
  temp:        { channels: 2 },
  gust:        { channels: 2, vMin: GUST_VMIN,     vMax: GUST_VMAX },
  thunder:     { channels: 2, vMin: THUNDER_VMIN,  vMax: THUNDER_VMAX },
  rotation:    { channels: 2, vMin: ROTATION_VMIN, vMax: ROTATION_VMAX },
  lightningfc: { channels: 2, vMin: LPI_VMIN,      vMax: LPI_VMAX },
  snowDepth:   { channels: 2, vMin: 0,             vMax: SNOW_DEPTH_VMAX_CM },
  snowFresh:   { channels: 2, vMin: 0,             vMax: SNOW_FRESH_VMAX_CM },
  precip:      { channels: 1, vMin: 0,             vMax: PRECIP_VMAX, fullRes: true, sequential: true },
  cape:        { channels: 1, vMin: 0,             vMax: CAPE_MAX,    fullRes: true },
} as const;
export type RepackFamily = keyof typeof REPACK_FAMILIES;
/**
 * The families of the second producer pass — mirror of `EXTRA_FAMILIES` in `scripts/lib/repackManifest.mjs`. Every picture
 * has an alpha channel (0 = no value). They exist in `index.json` only (no GRIB way behind them). `vMin`/`vMax` as above:
 * another scale in the index means producer and client drifted apart, and the entry is refused.
 */
export const REPACK_EXTRA_FAMILIES = {
  clouds:  { channels: 4, vMin: 0,  vMax: 100 },
  wind850: { channels: 4 },
  wind700: { channels: 4 },
  wind500: { channels: 4 },
  smi9:    { channels: 2, vMin: -1, vMax: 1.55 },
  smi81:   { channels: 2, vMin: -1, vMax: 1.55 },
  /** ICON-EU (Europe): the entry names its own run. */
  relhum:  { channels: 2, vMin: 0,  vMax: 100 },
} as const;
export type RepackExtraFamily = keyof typeof REPACK_EXTRA_FAMILIES;
/** Die Ein-Kanal-Familien auf dem Anzeigeraster (Grau+Alpha, `ScalarLayer`). */
export type RepackScalarFamily = 'gust' | 'thunder' | 'rotation' | 'lightningfc' | 'snowDepth' | 'snowFresh';

/**
 * Frist des ERSTEN Abrufs einer Sitzung (ms). Er beantwortet nur eine Frage —
 * trägt der Weg überhaupt? Ein totes CDN kostet damit 3 s statt 6.
 */
export const FIRST_TIMEOUT_MS = 3_000;
/**
 * Frist jedes weiteren Abrufs (ms). Rund das Dreifache des schlechtesten
 * gemessenen p90 (§22.3) und in der Größenordnung des GRIB-Pfads, den er
 * ersetzt (1,0 MB in 1,7–2,9 s). Ohne Frist stünde die Karte bis zum
 * TCP-Timeout: ein weggedrückter Commit antwortete gemessen erst nach 19,9 s.
 */
export const STEP_TIMEOUT_MS = 6_000;
/**
 * Frist für den KÖRPER einer Datei, nachdem die Kopfzeilen da sind (BW-10, §29.2).
 * Die beiden Fristen oben messen „antwortet das CDN?" — die Zeit bis zu den
 * Kopfzeilen, unabhängig von Bandbreite und Parallelität. Der Körper hängt an
 * beidem: 12 parallele Abrufe à 247 KB sind 3 MB in der Luft, und 30 s dafür
 * sind 0,8 Mbit/s — darunter hilft auch der GRIB-Weg (8× die Bytes) nicht mehr.
 * Mit EINER 6-s-Frist über beides galt der Weg schon auf 3G (≈ 2 Mbit/s) als
 * kaputt, und die Sitzung fiel ausgerechnet dort auf GRIB.
 */
export const BODY_TIMEOUT_MS = 30_000;
/**
 * Parallele Bildabrufe je Familie auf dem CDN-Weg (BW-10, §29.2): 13 Dateien
 * kalt in 1,0 s statt 4,2 s bei 6. Der GRIB-Weg behält seine 6 — dort hält der
 * bz2-Worker-Pool die Kette, nicht das Netz. Im Nur-Jetzt-Modus (2 Dateien)
 * ist die Zahl ohne Wirkung; sie zählt für Slider-Fenster, volle Listen und das
 * Nachfüllen des fernen Horizonts.
 */
export const REPACK_CONCURRENCY = 12;

export interface RepackGrid {
  ni: number; nj: number; ss: number;
  width: number; height: number;
  corners: {
    nw: [number, number]; ne: [number, number];
    se: [number, number]; sw: [number, number];
  };
}

export interface RepackWindStep {
  step: number; file: string; bytes: number;
  uMin: number; uMax: number; vMin: number; vMax: number;
}
export interface RepackTempStep { step: number; file: string; bytes: number }
export interface RepackHsurf { url: string; scope: string; channels: number; bytes: number }
export interface RepackScalarStep { step: number; file: string; bytes: number }
/** `ref` = der Schritt, gegen den deakkumuliert wurde; `null` = gegen 0 (erster Schritt). */
export interface RepackPrecipStep { step: number; file: string; bytes: number; ref: number | null }
export interface RepackScalarFamilySection { channels: number; vMin: number; vMax: number; steps: RepackScalarStep[] }

export interface RepackSection {
  schema: number;
  base: string;
  commit: string;
  run: string;
  runAt: string;
  path: string;
  targetWidth: number;
  grid: RepackGrid;
  wind?: { channels: number; steps: RepackWindStep[] };
  /** Phase WH: full resolution — its own grid (ss = 1), not the section's. */
  windHd?: { channels: number; grid: RepackGrid; steps: RepackWindStep[] };
  temp?: {
    channels: number; vMin: number; vMax: number; demMax: number;
    hsurf: RepackHsurf | null;
    steps: RepackTempStep[];
  };
  gust?: RepackScalarFamilySection;
  thunder?: RepackScalarFamilySection;
  rotation?: RepackScalarFamilySection;
  lightningfc?: RepackScalarFamilySection;
  snowDepth?: RepackScalarFamilySection;
  snowFresh?: RepackScalarFamilySection;
  /** Volle Auflösung — eigenes Gitter (ss = 1), nicht das des Abschnitts. */
  precip?: { channels: number; vMin: number; vMax: number; grid: RepackGrid; steps: RepackPrecipStep[] };
  /** BW-7a: CAPE am Punkt, volle Auflösung, instantan (kein `ref`). */
  cape?: { channels: number; vMin: number; vMax: number; grid: RepackGrid; steps: RepackScalarStep[] };
}

// ---------------------------------------------------------------------------
// Prüfen — rein, DOM-frei, vom Verifier importiert
// ---------------------------------------------------------------------------

const COMMIT_RE = /^[0-9a-f]{40}$/;
/** Dateinamen kommen aus dem Manifest und gehen in eine URL. Bewusst eng: ein
 *  `../` darin würde den Abruf aus dem Lauf-Verzeichnis heraustragen. */
const FILE_RE = /^[a-z0-9][a-z0-9._-]*\.png$/;
const PATH_RE = /^[a-z0-9][a-z0-9/._-]*$/;

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
function pair(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const a = num(v[0]), b = num(v[1]);
  return a === null || b === null ? null : [a, b];
}

function parseGrid(raw: unknown): RepackGrid | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  const width = num(g.width), height = num(g.height), ss = num(g.ss);
  const ni = num(g.ni), nj = num(g.nj);
  if (width === null || height === null || ss === null || ni === null || nj === null) return null;
  if (width <= 0 || height <= 0 || ss < 1) return null;
  const c = g.corners as Record<string, unknown> | undefined;
  if (!c || typeof c !== 'object') return null;
  const nw = pair(c.nw), ne = pair(c.ne), se = pair(c.se), sw = pair(c.sw);
  if (!nw || !ne || !se || !sw) return null;
  return { ni, nj, ss, width, height, corners: { nw, ne, se, sw } };
}

/**
 * Prüft einen rohen Manifest-Abschnitt und gibt ihn nur zurück, wenn er für
 * DIESEN Lauf und DIESE Familie vollständig brauchbar ist.
 *
 * Der Lauf-Vergleich ist die Anti-Drift-Regel aus §21 — auf der Client-Seite
 * ein zweites Mal, aus einem anderen Grund: der Warm-Cron vergleicht gegen den
 * Lauf, den er selbst ins Manifest schreibt; beide Loader können aber am
 * Manifest VORBEI auflösen (Directory-Scan bei fehlendem, zu altem oder den
 * Horizont nicht mehr deckendem Manifest). Dann gehört der Abschnitt zu einem
 * anderen Lauf als die Frames — richtige Werte zur falschen Zeit, und nichts
 * an der Karte würde es zeigen.
 */
export function parseRepackSection(
  raw: unknown,
  family: RepackFamily,
  run: string,
): RepackSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (s.schema !== REPACK_SCHEMA) return null;
  if (typeof s.base !== 'string' || !s.base.startsWith('https://')) return null;
  if (typeof s.commit !== 'string' || !COMMIT_RE.test(s.commit)) return null;
  if (typeof s.run !== 'string' || s.run !== run) return null;
  if (typeof s.path !== 'string' || !PATH_RE.test(s.path)) return null;
  const targetWidth = num(s.targetWidth);
  if (targetWidth === null || targetWidth <= 0) return null;
  const grid = parseGrid(s.grid);
  if (!grid) return null;

  const fam = s[family] as Record<string, unknown> | undefined;
  if (!fam || typeof fam !== 'object' || !Array.isArray(fam.steps) || fam.steps.length === 0) return null;

  const out: RepackSection = {
    schema: REPACK_SCHEMA,
    // Phase R2: die Basis ist immer die eine Datenbasis (`dataBase.ts`) — ein `base` im Dokument (jsDelivr der alten Linie)
    // wird nicht gelesen.
    base: REPACK_CDN_BASE,
    commit: s.commit,
    run,
    runAt: typeof s.runAt === 'string' ? s.runAt : '',
    path: s.path,
    targetWidth,
    grid,
  };

  if (family === 'wind' || family === 'windHd') {
    const steps: RepackWindStep[] = [];
    for (const e of fam.steps as unknown[]) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Record<string, unknown>;
      const step = num(x.step);
      const uMin = num(x.uMin), uMax = num(x.uMax), vMin = num(x.vMin), vMax = num(x.vMax);
      if (step === null || !Number.isInteger(step) || step < 0) continue;
      if (typeof x.file !== 'string' || !FILE_RE.test(x.file)) continue;
      // Ohne Normierung ist das Bild bedeutungslos — ein Frame ohne sie wäre
      // Windstille überall statt „Schritt fehlt".
      if (uMin === null || uMax === null || vMin === null || vMax === null) continue;
      if (!(uMax > uMin) || !(vMax > vMin)) continue;
      steps.push({ step, file: x.file, bytes: num(x.bytes) ?? 0, uMin, uMax, vMin, vMax });
    }
    if (steps.length === 0) return null;
    const channels = num((fam as Record<string, unknown>).channels) ?? 3;
    if (family === 'wind') out.wind = { channels, steps };
    else {
      // WH: its own grid at every cell — without it (or with a sampled one) the picture cannot be placed.
      const hdGrid = parseGrid((fam as Record<string, unknown>).grid);
      if (!hdGrid || hdGrid.ss !== 1 || channels !== REPACK_FAMILIES.windHd.channels) return null;
      out.windHd = { channels, grid: hdGrid, steps };
    }
  } else if (family === 'temp') {
    const vMin = num(fam.vMin), vMax = num(fam.vMax), demMax = num(fam.demMax);
    if (vMin === null || vMax === null || demMax === null || !(vMax > vMin) || demMax <= 0) return null;
    const steps: RepackTempStep[] = [];
    for (const e of fam.steps as unknown[]) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Record<string, unknown>;
      const step = num(x.step);
      if (step === null || !Number.isInteger(step) || step < 0) continue;
      if (typeof x.file !== 'string' || !FILE_RE.test(x.file)) continue;
      steps.push({ step, file: x.file, bytes: num(x.bytes) ?? 0 });
    }
    if (steps.length === 0) return null;
    let hsurf: RepackHsurf | null = null;
    const h = fam.hsurf as Record<string, unknown> | null | undefined;
    if (h && typeof h === 'object' && typeof h.url === 'string' && FILE_RE.test(h.url)) {
      hsurf = { url: h.url, scope: String(h.scope ?? 'repo'), channels: num(h.channels) ?? 1, bytes: num(h.bytes) ?? 0 };
    }
    out.temp = { channels: num(fam.channels) ?? 2, vMin, vMax, demMax, hsurf, steps };
  } else if (family === 'precip') {
    // Eigenes Gitter (volle Auflösung) — das Abschnitts-Gitter ist das abgetastete.
    const grid = parseGrid(fam.grid);
    if (!grid || grid.ss !== 1) return null;
    const vMin = num(fam.vMin), vMax = num(fam.vMax);
    const want = REPACK_FAMILIES.precip;
    if (vMin !== want.vMin || vMax !== want.vMax) return null;   // Skalen-Drift → ablehnen
    const steps: RepackPrecipStep[] = [];
    for (const e of fam.steps as unknown[]) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Record<string, unknown>;
      const step = num(x.step);
      if (step === null || !Number.isInteger(step) || step < 0) continue;
      if (typeof x.file !== 'string' || !FILE_RE.test(x.file)) continue;
      // `ref` MUSS genannt sein (auch als null) — ein Schritt ohne Referenz-Angabe
      // wäre eine Rate gegen einen unbekannten Vorschritt.
      if (!('ref' in x)) continue;
      const ref = x.ref === null ? null : num(x.ref);
      if (ref !== null && (!Number.isInteger(ref) || ref < 0 || ref >= step)) continue;
      steps.push({ step, file: x.file, bytes: num(x.bytes) ?? 0, ref });
    }
    if (steps.length === 0) return null;
    out.precip = { channels: num(fam.channels) ?? 1, vMin, vMax, grid, steps };
  } else if (family === 'cape') {
    const grid = parseGrid(fam.grid);
    if (!grid || grid.ss !== 1) return null;
    const vMin = num(fam.vMin), vMax = num(fam.vMax);
    const want = REPACK_FAMILIES.cape;
    if (vMin !== want.vMin || vMax !== want.vMax) return null;   // Skalen-Drift → ablehnen
    if ((num(fam.channels) ?? 1) !== 1) return null;
    const steps: RepackScalarStep[] = [];
    for (const e of fam.steps as unknown[]) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Record<string, unknown>;
      const step = num(x.step);
      if (step === null || !Number.isInteger(step) || step < 0) continue;
      if (typeof x.file !== 'string' || !FILE_RE.test(x.file)) continue;
      steps.push({ step, file: x.file, bytes: num(x.bytes) ?? 0 });
    }
    if (steps.length === 0) return null;
    out.cape = { channels: 1, vMin, vMax, grid, steps };
  } else {
    const want = REPACK_FAMILIES[family] as { channels: number; vMin: number; vMax: number };
    const vMin = num(fam.vMin), vMax = num(fam.vMax);
    if (vMin !== want.vMin || vMax !== want.vMax) return null;   // Skalen-Drift → ablehnen
    const channels = num(fam.channels) ?? 2;
    if (channels !== want.channels) return null;
    const steps: RepackScalarStep[] = [];
    for (const e of fam.steps as unknown[]) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Record<string, unknown>;
      const step = num(x.step);
      if (step === null || !Number.isInteger(step) || step < 0) continue;
      if (typeof x.file !== 'string' || !FILE_RE.test(x.file)) continue;
      steps.push({ step, file: x.file, bytes: num(x.bytes) ?? 0 });
    }
    if (steps.length === 0) return null;
    out[family] = { channels, vMin, vMax, steps };
  }
  return out;
}

/**
 * Ein Ein-Kanal-Bild aus dem Browser (Grau expandiert auf R = G = B, A = Maske)
 * → exakt das RGBA aus `scalarFrameBuild.ts`: R = Wert, G = B = 0, A = Maske;
 * wo die Maske 0 ist, ist der ganze Pixel 0. In place, keine Kopie.
 */
export function composeScalarRgba(rgba: Uint8ClampedArray): Uint8ClampedArray {
  for (let i = 0, n = rgba.length; i < n; i += 4) {
    if (!rgba[i + 3]) { rgba[i] = 0; rgba[i + 1] = 0; rgba[i + 2] = 0; continue; }
    rgba[i + 1] = 0; rgba[i + 2] = 0;
  }
  return rgba;
}

/**
 * Darf der Niederschlag-Weg für GENAU diese Schrittfolge genommen werden?
 *
 * Der GRIB-Pfad (`iconD2Precip.ts`) baut aus dem ERSTEN Schritt seines Fensters
 * kein Frame (er ist nur Referenz) und differenziert jeden weiteren gegen den
 * zuvor geladenen. Ein PNG ist nur dann derselbe Wert, wenn sein `ref` genau
 * dieser Vorgänger ist. Sonst — Lücke in der Ablage, anderes Fenster — geht die
 * GANZE Familie über GRIB: gemischt ginge es nicht, weil der GRIB-Pfad für den
 * nächsten Schritt die Rohwerte des vorigen braucht, die ein PNG nicht hat.
 * Rückgabe: die Schritte, für die ein Frame entsteht (alle außer dem ersten).
 */
export function precipStepsUsable(section: RepackSection, wanted: number[]): number[] | null {
  const fam = section.precip;
  if (!fam || wanted.length < 2) return null;
  const byStep = new Map(fam.steps.map((s) => [s.step, s]));
  const out: number[] = [];
  for (let i = 1; i < wanted.length; i++) {
    const e = byStep.get(wanted[i]);
    if (!e || e.ref !== wanted[i - 1]) return null;
    out.push(wanted[i]);
  }
  return out;
}

/**
 * Trägt der Abschnitt JEDEN gewünschten Schritt? Reine Mengenfrage — die
 * `ref`-Kette des Niederschlags prüft `precipStepsUsable` danach wie bisher.
 * BW-10 (§29.3 Hebel 1): ein Abschnitt, der alle gewünschten Schritte deckt,
 * kann von keiner weiteren Quelle verbessert werden — dann kostet der CDN-Index
 * nur Zeit auf dem kritischen Pfad.
 */
export function sectionCovers(section: RepackSection | null, family: RepackFamily, wanted: readonly number[]): boolean {
  if (!section) return false;
  const steps = (section[family] as { steps?: { step: number }[] } | undefined)?.steps;
  if (!steps) return false;
  const have = new Set(steps.map((s) => s.step));
  return wanted.every((s) => have.has(s));
}

/**
 * Die Ref in der Bild-URL — Phase R2 (`audit/data-r2.md`): R2 kennt keine Refs und keine Commits. Die Bild-URL ist der
 * schlichte Pfad unter `section.base` (= `DATA_BASE`). Konsistent, weil der Index (fester Pfad, `max-age=30`) nur Läufe
 * nennt, deren Dateien unter `runs/<lauf>/` schon liegen (die Pipeline lädt Daten vor dem Zeiger hoch), und diese Dateien
 * pfad-eindeutig und `immutable` sind; `hsurf-v1.png` ändert sich nie. `commit` im Index nennt auf R2 einen Commit des
 * Wegwerf-Remotes der Pipeline (deviations.md) und wird nicht gelesen. Bleibt als Funktion für Verifier.
 */
export function urlRef(_section: RepackSection): string {
  return '';
}
/** URL einer Schritt-Datei. DIE Regel: `<base>/<path>/<file>`. */
export function stepUrl(section: RepackSection, file: string): string {
  return `${section.base}/${section.path}/${file}`;
}
/** URL einer lauf-unabhängigen Datei (`hsurf`): ohne Lauf-Pfad. */
export function repoUrl(section: RepackSection, file: string): string {
  return `${section.base}/${file}`;
}
/** Früher die auf den Commit gepinnte URL; auf R2 gibt es keinen Commit ⇒ derselbe Pfad wie `stepUrl` (kein zweiter Abruf). */
export function stepUrlPinned(section: RepackSection, file: string): string {
  return stepUrl(section, file);
}
export function repoUrlPinned(section: RepackSection, file: string): string {
  return repoUrl(section, file);
}

function lngToEquiX(lng: number): number { return (lng + 180) / 360; }
function latToEquiY(lat: number): number { return (90 - lat) / 180; }

/**
 * Equirect-UV-Bounds aus den Ecken des Abschnitts — dieselbe Rechnung, die
 * beide Loader sonst auf `subsampledCorners()` des dekodierten Feldes machen.
 * Der Producer hat die Ecken mit genau dieser Funktion gefüllt (BW-1), also
 * braucht der Repack-Pfad kein GRIB mehr, nur um zu wissen, wo das Bild liegt.
 */
export function uvBoundsOf(section: RepackSection): [number, number, number, number] {
  return uvBoundsOfGrid(section.grid);
}
/** The same for a family's own grid (WH: `windHd`). */
export function uvBoundsOfGrid(grid: RepackGrid): [number, number, number, number] {
  const c = grid.corners;
  return [lngToEquiX(c.nw[0]), latToEquiY(c.nw[1]), lngToEquiX(c.ne[0]), latToEquiY(c.se[1])];
}

/**
 * Setzt Zeitschritt-Bild und Orographie zum Client-Bild zusammen.
 *
 * Eingang ist, was der Browser aus `temp-NNN.png` liefert: Grau auf R=G=B
 * expandiert, Alpha = Maske. Ausgang ist exakt `buildTempRgba`:
 *   R = norm. °C · G = norm. hsurf · B = 0 · A = Maske
 * Die Maske gewinnt — wo Alpha 0 ist, ist der ganze Pixel 0. Das entspricht
 * `composeTempRgba` im Producer (dort mit Kanalabstand 2 statt 4) und wird von
 * `verify:repack` gegen beide geprüft.
 */
export function composeTempRgba(
  tempRgba: Uint8ClampedArray,
  hsurfGrey: Uint8Array | null,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, n = width * height; i < n; i++) {
    const a = tempRgba[i * 4 + 3];
    if (!a) continue;
    out[i * 4] = tempRgba[i * 4];
    out[i * 4 + 1] = hsurfGrey ? hsurfGrey[i] : 0;
    out[i * 4 + 3] = a;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Schalter
// ---------------------------------------------------------------------------

/**
 * Die Schalterregel, rein — damit der Verifier sie prüfen kann, statt sie aus
 * dem Quelltext zu lesen.
 *
 * **BW-4 (2026-08-24): default-ON.** Gedreht wurde genau die letzte Zeile, und
 * zwar nach der Messung, nicht davor („Rule 2": ein neuer Rechenpfad kommt
 * default-off und wird erst scharf, wenn er belegt ist — Gate GBW3).
 *
 * Der Ladeweg selbst ist unverändert der aus BW-3, samt Fristen und benanntem
 * Fallback auf GRIB. Die Umkehr ist die EINZIGE Verhaltensänderung der Phase.
 *
 * Damit wird der Kill-Switch zur eigentlichen Zusage:
 *   `?repack=0`                  schaltet für diesen Aufruf ab,
 *   `localStorage.repack = '0'`  dauerhaft für dieses Gerät,
 *   `?repack=1` bzw. `'1'`       der Weg zurück.
 * Die Query schlägt den Speicher in BEIDE Richtungen — sonst käme ein einmal
 * abgeschaltetes Gerät nicht ohne Umweg über die Konsole wieder zurück.
 *
 * Auf der Wetterkarte überlebt `?repack=0` das Umschreiben der URL: `repack`
 * ist kein bekannter Key, landet deshalb in `parseMapSearch(…).extra` und wird
 * von `WetterkarteRoute.tsx:105` unverändert wieder angehängt.
 */
export function repackFlagFrom(search: string, stored: string | null): boolean {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('repack');
  if (q === '1') return true;
  if (q === '0') return false;
  return stored !== '0';
}

/**
 * Der Schalter im Browser. Ohne `window` (Node, Verifier) immer aus.
 *
 * Der Speicherzugriff hat seinen EIGENEN Fang: `localStorage` wirft in manchen
 * Datenschutz-Einstellungen schon beim Lesen. Läge er im selben `try` wie der
 * Rest, wären genau diese Besucher seit BW-4 still vom neuen Weg ausgenommen —
 * nicht kaputt, aber ohne die Ersparnis, und niemand sähe es. Ein unlesbarer
 * Speicher heißt hier „kein gespeicherter Wunsch", also gilt die Vorgabe.
 */
export function repackEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  let stored: string | null = null;
  try { stored = window.localStorage?.getItem('repack') ?? null; } catch { /* siehe oben */ }
  try {
    return repackFlagFrom(window.location.search, stored);
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// Laden
// ---------------------------------------------------------------------------

interface RepackState { broken: boolean; reason: string; firstDone: boolean; loaded: number; brokenAt: number; rawRescues: number }
const state: RepackState = { broken: false, reason: '', firstDone: false, loaded: 0, brokenAt: 0, rawRescues: 0 };

/** Zustand für Verifier/Diagnose. Nie für Steuerung von außen gedacht. */
export function repackStatus(): Readonly<RepackState> { return { ...state, broken: brokenNow() }; }
/** Nur für Tests/Verifier: Sitzungsgedächtnis zurücksetzen. */
export function resetRepackState(): void {
  state.broken = false; state.reason = ''; state.firstDone = false; state.loaded = 0; state.brokenAt = 0; state.rawRescues = 0;
}

// ---------------------------------------------------------------------------
// Phase RN-2 (audit/radar-nur-datenrepo.md §8, Jan 18.11.2026): the data repo has TWO hosts, and a failure is not final
//
// Measured 18.11. 19:38 UTC: jsDelivr answered `index.json` after 7,4 s and 4,2 s and a run pointer after 24,0 s (otherwise
// 0,1–0,5 s; raw.githubusercontent 0,3 s for the same files). The first deadline is 3 s, there was no second attempt and no
// second host — so ONE slow answer sent the whole session to GRIB (`/_dwd_grib`), for every layer, until the page was
// reloaded. Now:
//   · a file that fails on jsDelivr (deadline, network, 403/5xx; an image also on 404) is asked ONCE more on
//     raw.githubusercontent — same repo, same ref, same path (`repackRawUrl`); switch `?repackraw=0|1` / `localStorage.repackraw`;
//   · „broken" is what both hosts say, and it expires after `REPACK_BROKEN_MS` — the next load tries the repo again instead of
//     staying on GRIB for hours (the pattern of the radar latch since ND-5).
// ---------------------------------------------------------------------------
// Phase R2 (`audit/data-r2.md`): the data lives on R2 — ONE host, plain paths. The second host (raw.githubusercontent) and its
// switch `?repackraw` are gone; a failed file is asked once more on the SAME URL after `REPACK_RETRY_MS` (a retry against R2
// itself), and only then the way counts as broken. There is no fallback to the old repo.
/** How long a failed repo way stays closed before it is tried again. set (as `RADAR_CDN_LATCH_MS`). */
export const REPACK_BROKEN_MS = 5 * 60_000;
/** Pause before the one retry of a failed file on the same R2 path. set. */
export const REPACK_RETRY_MS = 400;

/** Kept for callers and verifiers of the old line: there is no second host any more ⇒ always `false`. */
export function repackRawFlagFrom(_search: string, _stored: string | null): boolean {
  return false;
}
/** No second host on R2 ⇒ always `null` (the old line mapped `@<ref>` URLs to raw.githubusercontent here). */
export function repackRawUrl(_url: string | undefined): string | null {
  return null;
}
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (signal?.aborted) { resolve(); return; }
  const t = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  const stop = () => { clearTimeout(t); resolve(); };
  signal?.addEventListener('abort', stop, { once: true });
});

/** Is the repo way closed right now? Reopens after `REPACK_BROKEN_MS` (the first request then runs under the short deadline again). */
function brokenNow(nowMs: number = Date.now()): boolean {
  if (state.broken && nowMs - state.brokenAt >= REPACK_BROKEN_MS) { state.broken = false; state.firstDone = false; }
  return state.broken;
}
/**
 * RN-2: a caller without a GRIB way behind it (precipitation, `iconD2Precip.ts`) asks again — the latch is opened and JSON
 * answers that failed are forgotten (the index keeps a failed fetch for its 60-s TTL otherwise).
 */
export function retryRepackNow(): void {
  state.broken = false; state.firstDone = false;
  if (indexCache?.settled && !indexCache.ok) { indexCache = null; indexRefresh = null; }
  if (pointerCache?.failed) pointerCache = null;
}

/**
 * Ein Fehlschlag schließt den Weg für ALLE Familien — das folgt aus der Ablage: alle Dateien hängen an EINEM Commit. Ist
 * der weg (force-gepusht, Repo umbenannt, beide Hosts aus), sind sie alle weg — jeder weitere Schritt würde die Frist nur
 * erneut bezahlen. Seit RN-2 gilt das für `REPACK_BROKEN_MS`, nicht mehr bis zum Neuladen.
 */
function markBroken(reason: string): void {
  if (brokenNow()) return;
  state.broken = true;
  state.brokenAt = Date.now();
  state.reason = reason;
  if (typeof console !== 'undefined') {
    // EINE Zeile je Vorfall, und nur bei echter Verschlechterung: der Abschnitt war da, die Bilder nicht — auf beiden
    // Hosts. Ein FEHLENDER Abschnitt ist der Normalfall (§22.4) und sagt hier nichts.
    console.info(`[repack] Daten-Repo nicht nutzbar (${reason}) → GRIB für ${Math.round(REPACK_BROKEN_MS / 60_000)} min, dann ein neuer Versuch.`);
  }
}

/** Frist + Abbruch des Aufrufers zu EINEM Signal verbinden (ohne `AbortSignal.any`).
 *  `rearm(ms)` setzt eine NEUE Frist ab jetzt — für den Körper, sobald die
 *  Kopfzeilen da sind (BW-10, §29.2); das Signal bleibt dasselbe, der Abbruch
 *  des Aufrufers wird weiter durchgereicht. */
function withDeadline(ms: number, signal?: AbortSignal): { signal: AbortSignal; rearm: (ms: number) => void; done: () => void } {
  const ac = new AbortController();
  const expire = () => ac.abort(new DOMException('Frist abgelaufen', 'TimeoutError'));
  let timer = setTimeout(expire, ms);
  const onAbort = () => ac.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) ac.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ac.signal,
    rearm: (next: number) => { clearTimeout(timer); timer = setTimeout(expire, next); },
    done: () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); },
  };
}

interface DecodedImage { data: Uint8ClampedArray; width: number; height: number }

/**
 * PNG → RGBA, genau wie BW-P es gemessen hat: `colorSpaceConversion: 'none'`
 * (kein Farbprofil hineinrechnen) und `premultiplyAlpha: 'none'` (das Temp-Bild
 * hat A = 0 außerhalb der Domäne — ohne die Option würden dort R/G genullt).
 * Chrome war auch ohne die Optionen exakt; sie stehen als Absicherung.
 */
/**
 * ONE attempt for an image on one host: headers under `ms`, then the body under its own deadline. `fail` names the reason
 * (never thrown), so the caller can decide about a second host before the way counts as broken.
 */
async function fetchImageBlob(
  url: string, signal: AbortSignal | undefined, ms: number, priority: RequestPriority, fallbackUrl?: string | null,
): Promise<{ blob: Blob } | { fail: string }> {
  const { signal: sig, rearm, done } = withDeadline(ms, signal);
  let blob: Blob;
  try {
    // LE2/H7: die Repack-Bilder SIND das Erstbild der Wetterkarte ⇒ `'high'`;
    // wer nur eine Zahl daraus liest (`cape` am Regenradar) reicht `'low'` durch.
    let res = await fetch(url, { signal: sig, cache: 'default', priority });
    // LZ1/M2: kennt die Branch-Ref den Pfad (noch) nicht — jsDelivr löst `@main`
    // am Origin auf, und direkt nach einem Push kann das für Sekunden hinken —,
    // ist die auf den Commit gepinnte URL derselbe Inhalt. EIN Versuch, dann
    // gilt der Befund wie bisher.
    if (res.status === 404 && fallbackUrl && fallbackUrl !== url) {
      res = await fetch(fallbackUrl, { signal: sig, cache: 'default', priority });
    }
    if (!res.ok) return { fail: `HTTP ${res.status}` };
    // BW-10: die Kopfzeilen sind da — die Frist hat ihre Frage beantwortet
    // („antwortet das CDN?"). Der Körper bekommt seine eigene, bandbreiten-
    // tolerante Frist: bei 12 parallelen Abrufen teilen sich 3 MB die Leitung,
    // und eine 6-s-Frist darauf hieße auf 3G „CDN kaputt" (§29.2).
    rearm(BODY_TIMEOUT_MS);
    blob = await res.blob();
    return { blob };
  } catch (e) {
    return { fail: (e as Error)?.name === 'TimeoutError' ? 'Frist abgelaufen' : String((e as Error)?.name || e) };
  } finally {
    done();
  }
}

async function loadRgba(url: string, signal: AbortSignal | undefined, expect: RepackGrid, priority: RequestPriority = 'high', fallbackUrl?: string): Promise<DecodedImage | null> {
  const first = !state.firstDone;
  let got = await fetchImageBlob(url, signal, first ? FIRST_TIMEOUT_MS : STEP_TIMEOUT_MS, priority, fallbackUrl);
  state.firstDone = true;
  // Phase R2: R2 did not deliver (deadline, network, status) ⇒ the same file ONCE more on the same path after a short pause.
  // Only when that fails too is the way broken. Abbruch DURCH DEN AUFRUFER (Layer abgewählt, Seite verlassen) ist kein Defekt
  // des Wegs — sonst würde ein Layer-Wechsel die anderen Layer auf GRIB zwingen.
  if ('fail' in got && !signal?.aborted) {
    await sleep(REPACK_RETRY_MS, signal);
    if (!signal?.aborted) {
      const again = await fetchImageBlob(url, signal, STEP_TIMEOUT_MS, priority, fallbackUrl);
      if ('blob' in again) { got = again; state.rawRescues++; }
      else got = { fail: `${got.fail}; erneut: ${again.fail}` };
    }
  }
  if ('fail' in got) {
    if (!signal?.aborted) markBroken(got.fail);
    return null;
  }
  const blob = got.blob;

  try {
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    // Maße gegen das Manifest prüfen: ein Bild anderer Größe wäre ein stiller
    // Geometriefehler — jeder Wert läge dann woanders, als die Ecken sagen.
    if (bmp.width !== expect.width || bmp.height !== expect.height) {
      bmp.close();
      markBroken(`Maße ${bmp.width}×${bmp.height} statt ${expect.width}×${expect.height}`);
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width; canvas.height = bmp.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) { bmp.close(); markBroken('kein 2D-Kontext'); return null; }
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    state.loaded++;
    return { data: img.data, width: canvas.width, height: canvas.height };
  } catch (e) {
    markBroken(`Bild nicht dekodierbar (${(e as Error)?.name || e})`);
    return null;
  }
}

/** True, solange der Weg in dieser Sitzung nutzbar ist. */
export function repackUsable(): boolean { return repackEnabled() && !brokenNow(); }

/**
 * BW-10 (§29.3 Hebel 2): die Verbindung zum Daten-CDN aufbauen, WÄHREND das
 * Manifest noch unterwegs ist (0,55 s) — DNS + TCP + TLS fallen dann nicht mehr
 * vor das erste Bild. Einmal je Dokument, nur wenn der Weg an ist; ohne DOM
 * (Node, Verifier) ein No-op. Bewusst nicht in `index.html`: die Startseite
 * bräuchte die Verbindung nie. `crossorigin` = anonym, wie `fetch()` sie nutzt.
 */
let preconnected = false;
export function preconnectDataCdn(): void {
  if (preconnected || typeof document === 'undefined' || !repackEnabled()) return;
  preconnected = true;
  try {
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = new URL(REPACK_CDN_BASE).origin;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  } catch { /* nur ein Hinweis an den Browser — ohne ihn ist nichts kaputt */ }
}

/**
 * Windbild eines Schritts. Rückgabe ist bereits das, was `buildWindRgba`
 * liefern würde (R = u, G = v, B = 0, A = 255) — der Aufrufer legt es nur noch
 * per `putImageData` ins Canvas. `null` = dieser Schritt geht über GRIB.
 */
export async function loadWindStep(
  section: RepackSection,
  step: number,
  signal?: AbortSignal,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; uMin: number; uMax: number; vMin: number; vMax: number } | null> {
  if (brokenNow() ||!section.wind) return null;
  const entry = section.wind.steps.find((s) => s.step === step);
  if (!entry) return null;
  const img = await loadRgba(stepUrl(section, entry.file), signal, section.grid, 'high', stepUrlPinned(section, entry.file));
  if (!img) return null;
  return {
    rgba: img.data, width: img.width, height: img.height,
    uMin: entry.uMin, uMax: entry.uMax, vMin: entry.vMin, vMax: entry.vMax,
  };
}

/**
 * Phase WH (audit/wind-2km.md): the wind picture of a step at FULL resolution — the same bytes `buildWindRgba` gives
 * without sampling, checked against the family's own grid. `null` = this step is not there in full resolution.
 */
export async function loadWindHdStep(
  section: RepackSection,
  step: number,
  signal?: AbortSignal,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; uMin: number; uMax: number; vMin: number; vMax: number } | null> {
  if (brokenNow() || !section.windHd) return null;
  const entry = section.windHd.steps.find((s) => s.step === step);
  if (!entry) return null;
  const img = await loadRgba(stepUrl(section, entry.file), signal, section.windHd.grid, 'high', stepUrlPinned(section, entry.file));
  if (!img) return null;
  return {
    rgba: img.data, width: img.width, height: img.height,
    uMin: entry.uMin, uMax: entry.uMax, vMin: entry.vMin, vMax: entry.vMax,
  };
}

/** Orographie — einmal je Commit, nicht je Schritt (lauf-invariant, BW-1 §20.2). */
const hsurfCache = new Map<string, Promise<Uint8Array | null>>();
/** Nur für Tests/Verifier: das Orographie-Bild vergessen (es bleibt sonst je Adresse für die ganze Sitzung). */
export function resetRepackHsurfCache(): void { hsurfCache.clear(); }

export async function loadHsurfGrey(section: RepackSection, signal?: AbortSignal): Promise<Uint8Array | null> {
  if (brokenNow() ||!section.temp?.hsurf) return null;
  const url = repoUrl(section, section.temp.hsurf.url);
  let p = hsurfCache.get(url);
  if (!p) {
    // Bewusst OHNE das Abbruch-Signal des ersten Aufrufers: der Eintrag ist
    // geteilt, und Reacts doppelte Dev-Effekte bräche sonst der zweite Aufrufer
    // mit dem Abort des ersten ab (Lehre GBP1 (3), audit/brandflaechen-panel.md).
    p = loadRgba(url, undefined, section.grid, 'high', repoUrlPinned(section, section.temp.hsurf.url)).then((img) => {
      if (!img) return null;
      const n = img.width * img.height;
      const grey = new Uint8Array(n);
      for (let i = 0; i < n; i++) grey[i] = img.data[i * 4];   // Grau steht in R
      return grey;
    }).catch(() => null);
    hsurfCache.set(url, p);
  }
  const grey = await p;
  // Ein Fehlschlag darf nicht dauerhaft festgeschrieben werden — beim nächsten
  // Versuch (neuer Commit oder neue Sitzung) soll es wieder gehen dürfen.
  if (!grey) hsurfCache.delete(url);
  return signal?.aborted ? null : grey;
}

/**
 * Temperaturbild eines Schritts, bereits zusammengesetzt (R = °C, G = hsurf,
 * B = 0, A = Maske). `null` = dieser Schritt geht über GRIB.
 */
export async function loadTempStep(
  section: RepackSection,
  step: number,
  hsurfGrey: Uint8Array | null,
  signal?: AbortSignal,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number } | null> {
  if (brokenNow() ||!section.temp) return null;
  const entry = section.temp.steps.find((s) => s.step === step);
  if (!entry) return null;
  const img = await loadRgba(stepUrl(section, entry.file), signal, section.grid, 'high', stepUrlPinned(section, entry.file));
  if (!img) return null;
  return { rgba: composeTempRgba(img.data, hsurfGrey, img.width, img.height), width: img.width, height: img.height };
}

/**
 * Ein-Kanal-Bild eines Schritts (Böen, Gewitter, Rotation, Blitzprognose,
 * Schnee). Rückgabe ist bereits das RGBA aus `scalarFrameBuild.ts`. `null` =
 * dieser Schritt geht über GRIB.
 */
export async function loadScalarStep(
  section: RepackSection,
  family: RepackScalarFamily,
  step: number,
  signal?: AbortSignal,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number } | null> {
  const fam = section[family];
  if (brokenNow() ||!fam) return null;
  const entry = fam.steps.find((s) => s.step === step);
  if (!entry) return null;
  const img = await loadRgba(stepUrl(section, entry.file), signal, section.grid, 'high', stepUrlPinned(section, entry.file));
  if (!img) return null;
  return { rgba: composeScalarRgba(img.data), width: img.width, height: img.height };
}

/**
 * Niederschlag eines Schritts — das `Uint8Array`, das `decodeGridStep` liefert
 * (1 Byte je Zelle, north-up, volle Auflösung). Maße gegen das EIGENE Gitter
 * der Familie. `null` = die Familie geht über GRIB.
 */
export async function loadPrecipStep(
  section: RepackSection,
  step: number,
  signal?: AbortSignal,
): Promise<{ values: Uint8Array; width: number; height: number } | null> {
  return loadGridStep(section, 'precip', step, signal);
}

/** Voll aufgelöste Familie (`precip`, `cape`) → das `Uint8Array` von `decodeGridStep`. */
export async function loadGridStep(
  section: RepackSection,
  family: 'precip' | 'cape',
  step: number,
  signal?: AbortSignal,
  priority?: RequestPriority,
): Promise<{ values: Uint8Array; width: number; height: number } | null> {
  const fam = section[family];
  if (brokenNow() ||!fam) return null;
  const entry = fam.steps.find((s) => s.step === step);
  if (!entry) return null;
  const img = await loadRgba(stepUrl(section, entry.file), signal, fam.grid, priority, stepUrlPinned(section, entry.file));
  if (!img) return null;
  const n = img.width * img.height;
  const values = new Uint8Array(n);
  for (let i = 0; i < n; i++) values[i] = img.data[i * 4];   // Grau steht in R
  return { values, width: img.width, height: img.height };
}

// ---------------------------------------------------------------------------
// Abschnitt aus dem GRIB-Manifest (alle Familien außer Wind)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// BW-9 (§28.4/§28.5 S1): der Index des Daten-Repos, direkt vom CDN
//
// Bis BW-8 erfuhr der Browser einen neuen Repack-Lauf nur über den Abschnitt
// in `/latest-grib.json` — den ein Warm-Cron (15-min-Slot + Jitter) committet
// und Netlify baut: gemessen 5–21 min nach dem Publish, bei Lauf + 105…135 min
// insgesamt. jsDelivr löst `@main` bei einem Cache-MISS frisch auf, und der
// Publisher purgt `index.json` nach jedem Push (und prüft es nach). Der Client
// liest den Index deshalb selbst: gemessen ≈ 1 min nach dem Push.
//
// Der Manifest-Abschnitt bleibt der benannte Fallback (Rule 2): Index nicht
// lesbar, Lauf nicht drin, Schalter aus — dann gilt, was bisher galt. Und die
// Anti-Drift-Regel gilt per Konstruktion: gebaut wird nur der Eintrag für den
// Lauf, den der Aufrufer TATSÄCHLICH auflösen konnte.
//
// BW-10 (§29.3): der Index steht nicht mehr auf dem kritischen Pfad — er wird
// nur befragt, wenn Manifest-Abschnitt und Zeiger die gewünschten Schritte
// nicht decken; im Normalfall (vollständiger Abschnitt) 0 CDN-Abrufe.
// ---------------------------------------------------------------------------

/** Die Basis der Repack-Dateien (Phase R2: `DATA_BASE`, R2). Die Konstante wohnt in `liveManifest.ts` (Frühstart des Index im Router-Chunk). */
export const REPACK_CDN_BASE = DATA_CDN_BASE;
/** Spiegel von `INDEX_CDN_URL` dort. Branch-Ref, vom Publisher nach jedem Push gepurgt. */
export const REPACK_INDEX_CDN_URL = DATA_INDEX_CDN_URL;
/** Sitzungs-Cache des Index: EIN geteiltes Promise je TTL-Fenster — zehn Quellen
 *  fragen denselben Lauf, nicht zehn Abrufe (dasselbe Muster wie `gribManifest.ts`). */
export const INDEX_TTL_MS = 60_000;

/**
 * Schalter NUR für den Index-Weg (`?repackidx=0` bzw. `localStorage.repackidx = '0'`),
 * dieselbe Semantik wie `repackFlagFrom`: die Query schlägt den Speicher in beide
 * Richtungen. `?repack=0` schaltet weiterhin den ganzen Repack ab.
 */
export function repackIndexFlagFrom(search: string, stored: string | null): boolean {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('repackidx');
  if (q === '1') return true;
  if (q === '0') return false;
  return stored !== '0';
}
export function repackIndexEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  let stored: string | null = null;
  try { stored = window.localStorage?.getItem('repackidx') ?? null; } catch { /* wie repackEnabled */ }
  try { return repackIndexFlagFrom(window.location.search, stored); } catch { return false; }
}

/**
 * Der Abschnitt für GENAU diesen Lauf aus dem Index — DIESELBE Regel wie
 * `sectionFor`/`pickForRun` im Cron (`repackManifest.mjs`), für EINE Familie.
 * `verify:repack` prüft beide gegeneinander am Publisher-Baum. Rein, DOM-frei;
 * die Prüfung des Ergebnisses übernimmt `parseRepackSection` — es gibt keine
 * zweite Validierung.
 */
export function sectionFromIndex(index: unknown, run: string, family: RepackFamily, base: string = REPACK_CDN_BASE): unknown {
  if (!index || typeof index !== 'object') return null;
  const ix = index as { commit?: unknown; runs?: unknown };
  if (typeof ix.commit !== 'string' || !Array.isArray(ix.runs)) return null;
  const entry = (ix.runs as unknown[]).find((r) => !!r && typeof r === 'object' && (r as { run?: unknown }).run === run) as
    Record<string, unknown> | undefined;
  if (!entry) return null;
  const fam = entry[family] as { steps?: unknown } | undefined;
  if (!fam || typeof fam !== 'object' || !Array.isArray(fam.steps) || fam.steps.length === 0) return null;
  return {
    schema: REPACK_SCHEMA,
    base,
    commit: ix.commit,
    run: entry.run,
    runAt: entry.runAt,
    path: entry.path,
    targetWidth: entry.targetWidth,
    grid: entry.grid,
    [family]: fam,
  };
}

/**
 * Zwei geprüfte Abschnitte desselben Laufs — welcher gilt? Der mit MEHR
 * Schritten der Familie (ein Re-Publish ergänzt Schritte, nimmt keine weg);
 * bei Gleichstand der Index, weil er der frischere Weg ist. Fehlt einer, der andere.
 */
export function chooseSection(
  fromIndex: RepackSection | null,
  fromManifest: RepackSection | null,
  family: RepackFamily,
): RepackSection | null {
  if (!fromIndex) return fromManifest;
  if (!fromManifest) return fromIndex;
  const n = (s: RepackSection) => (s[family] as { steps?: unknown[] } | undefined)?.steps?.length ?? 0;
  return n(fromManifest) > n(fromIndex) ? fromManifest : fromIndex;
}

/**
 * Zeiger je Lauf (`runs/<lauf>/index.json`, fester Pfad). Auf jsDelivr war er der Weg an einem hinkenden `@main/index.json`
 * vorbei (§28.9); auf R2 (Phase R2) bleibt er der zweite Leser desselben Laufs. Er hat dieselbe Form wie der Index
 * (`commit` + `runs: [entry]`), also derselbe Leser.
 */
export function repackRunPointerUrl(run: string): string {
  return `${REPACK_CDN_BASE}/runs/${run}/index.json`;
}

let pointerCache: { at: number; run: string; p: Promise<unknown>; failed?: boolean } | null = null;
let indexCache: { at: number; p: Promise<unknown>; ok: boolean; settled?: boolean } | null = null;
let indexRefresh: Promise<unknown> | null = null;
/** Nur für Tests/Verifier. */
export function resetRepackIndexCache(): void { pointerCache = null; indexCache = null; indexRefresh = null; }

/**
 * LZ1/M2 (audit/layer-ladezeit.md §5.1, V-LZ-2): so alt darf der Index im
 * Speicher sein, um einen Klick SOFORT zu bedienen, während er im Hintergrund
 * erneuert wird. Der Publish-Takt ist 3 h; in 15 min ändert sich der Lauf in
 * < 10 % der Fälle — und wenn doch, zeigt die Karte den vorherigen Lauf (wie
 * bis zur nächsten Minute ohnehin), dessen Bilder unter `@main` weiter liegen.
 * Gemessen: der Index vor dem ersten Bild kostet +93 ms warm, +1,36 s nach
 * dem Purge — bei jedem Klick, der > 60 s nach dem letzten Abruf kommt.
 */
export const INDEX_STALE_MAX_MS = 15 * 60_000;

function startIndexFetch(at: number): { at: number; p: Promise<unknown>; ok: boolean; settled?: boolean } {
  const entry: { at: number; p: Promise<unknown>; ok: boolean; settled?: boolean } = { at, p: fetchCdnJson(REPACK_INDEX_CDN_URL), ok: false };
  entry.p.then((v) => { entry.ok = v != null; entry.settled = true; }, () => { entry.ok = false; entry.settled = true; });
  return entry;
}

/** What one JSON attempt says: the document, „not there" (404 — a real answer, no second host), or a failure. */
type JsonTry = { doc: unknown } | 'absent' | 'failed';
async function fetchJsonOnce(url: string, ms: number): Promise<JsonTry> {
  const { signal, done } = withDeadline(ms);
  try {
    const res = await fetch(url, { signal, cache: 'no-store' });
    if (res.status === 404) return 'absent';
    if (!res.ok) return 'failed';
    return { doc: await res.json() as unknown };
  } catch {
    return 'failed';
  } finally {
    done();
  }
}

/**
 * Ein JSON des Daten-Repos, `null` bei JEDEM Problem — und das ist kein Defekt des
 * Repack-Wegs (`markBroken` bleibt unberührt): die Bilder können trotzdem
 * liegen, der Manifest-Abschnitt sagt dann, wo. Frist wie der erste Bildabruf.
 * Phase R2: scheitert R2 (Frist, Netz, 403/5xx — nicht 404), EIN zweiter Versuch auf demselben Pfad nach kurzer Pause.
 */
async function fetchCdnJson(url: string): Promise<unknown> {
  let first: JsonTry | null = null;
  // Frühstart (`liveManifest.ts`): der Index läuft womöglich schon, seit die Route feststand. Dieselbe Frist wie der eigene
  // Abruf; eine hängende Antwort gilt wie dort als gescheitert, eine gescheiterte (Netz, Status, JSON) fällt auf den eigenen Abruf.
  const warm = takeWarmRepackIndex(url);
  if (warm) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const res = await Promise.race([warm, new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), FIRST_TIMEOUT_MS); })]);
      if (res === null) first = 'failed';
      else if (res.ok) first = { doc: await res.json() as unknown };
    } catch { /* eigener Abruf unten */ } finally { clearTimeout(timer); }
  }
  if (!first) first = await fetchJsonOnce(url, FIRST_TIMEOUT_MS);
  if (typeof first === 'object') return first.doc;
  if (first === 'absent') return null;
  await sleep(REPACK_RETRY_MS);
  const second = await fetchJsonOnce(url, STEP_TIMEOUT_MS);
  if (typeof second !== 'object') return null;
  state.rawRescues++;
  return second.doc;
}
/** Zeiger des Laufs — EIN geteiltes Promise je Lauf und TTL-Fenster. */
function cdnPointer(run: string): Promise<unknown> {
  const now = Date.now();
  if (!pointerCache || pointerCache.run !== run || now - pointerCache.at >= INDEX_TTL_MS) {
    const entry: NonNullable<typeof pointerCache> = { at: now, run, p: fetchCdnJson(repackRunPointerUrl(run)) };
    entry.p.then((v) => { entry.failed = v == null; }, () => { entry.failed = true; });
    pointerCache = entry;
  }
  return pointerCache.p;
}
/**
 * Der Index — EIN geteiltes Promise je TTL-Fenster (lauf-unabhängig).
 *
 * LZ1/M2: nach dem TTL wird der alte Index NICHT verworfen, solange er jünger
 * als `INDEX_STALE_MAX_MS` ist und wirklich ein Dokument geliefert hat: der
 * Aufrufer bekommt ihn sofort, die Erneuerung läuft daneben (stale-while-
 * revalidate im Speicher) und ersetzt ihn, sobald sie ein Dokument hat. Ein
 * gescheiterter alter Abruf (`ok === false`) wird nie weitergereicht — dann
 * gilt der TTL-Weg wie bisher. `?lz=0` stellt den alten Takt wieder her.
 */
function cdnIndex(): Promise<unknown> {
  const now = Date.now();
  if (!indexCache) { indexCache = startIndexFetch(now); return indexCache.p; }
  const age = now - indexCache.at;
  if (age < INDEX_TTL_MS) return indexCache.p;
  if (!lzEnabled() || !indexCache.ok || age >= INDEX_STALE_MAX_MS) {
    indexCache = startIndexFetch(now);
    indexRefresh = null;
    return indexCache.p;
  }
  if (!indexRefresh) {
    const fresh = startIndexFetch(now);
    indexRefresh = fresh.p.then((v) => {
      if (v != null) indexCache = fresh;
      indexRefresh = null;
      return v;
    }, () => { indexRefresh = null; return null; });
  }
  return indexCache.p;
}
/** Alter des Index im Speicher in ms (Verifier/Diagnose), `null` ohne Index. */
export function repackIndexAgeMs(nowMs: number = Date.now()): number | null {
  return indexCache ? nowMs - indexCache.at : null;
}
/**
 * Der Index NUR, wenn er in diesem TTL-Fenster ohnehin schon geholt wurde —
 * sonst `null`. Löst KEINEN Abruf aus (V-BW-52, `audit/bandbreite.md` §31.15).
 *
 * Der Fall, für den es das gibt: seit BW-12 kann der LAUF aus dem Index kommen
 * (`resolveRunFromRepackIndex`). Dann ist per Konstruktion belegt, dass genau
 * dieses Dokument den Lauf führt — der Abschnitt steht also schon im Speicher,
 * und den Zeiger `runs/<run>/index.json` (29 KB + ein RTT vor dem ersten Bild)
 * zusätzlich zu holen wäre reine Verschwendung. Gemessen am 2026-09-04:
 * 2 CDN-JSON-Abrufe je Kaltstart, von denen einer entfällt.
 */
function warmCdnIndex(): Promise<unknown> | null {
  if (!indexCache) return null;
  const age = Date.now() - indexCache.at;
  // LZ1/M2: dasselbe Dokument, das `cdnIndex()` dem Aufrufer eben für den Lauf
  // gegeben hat — auch wenn es älter als das TTL ist. Lauf und Abschnitt kommen
  // so IMMER aus derselben Datei (§32.2), nie aus zwei verschiedenen Ständen.
  if (age >= INDEX_TTL_MS && !(lzEnabled() && indexCache.ok && age < INDEX_STALE_MAX_MS)) return null;
  return indexCache.p;
}

/**
 * Der geprüfte Abschnitt für `run` und `family` aus drei Quellen — roher
 * `repack`-Abschnitt des Manifests (`manifestRaw`, den der Aufrufer schon in
 * der Hand hat — kein zweiter Manifest-Abruf), Zeiger des Laufs, CDN-Index.
 * Alle drei gehen durch DIESELBE Prüfung.
 *
 * BW-10 (§29.3 Hebel 1): die Quellen werden in Kostenreihenfolge befragt —
 * Manifest (0 Abrufe) → Zeiger (29 KB) → Index (116 KB) —, und sobald eine
 * jeden GEWÜNSCHTEN Schritt trägt, ist Schluss: mehr kann keine Quelle bieten,
 * die weiteren Abrufe stünden nur vor dem ersten Bild (gemessen 0,94 s). Ohne
 * `wanted` (Verifier, kein Aufrufer im Repo) gilt die BW-9-Regel unverändert:
 * beide CDN-Quellen parallel, es gilt der mit den meisten Schritten, bei
 * Gleichstand die frischere Quelle (Zeiger vor Index vor Manifest).
 */
export async function resolveRepackSection(
  run: string,
  family: RepackFamily,
  manifestRaw: unknown,
  wanted?: readonly number[],
): Promise<RepackSection | null> {
  if (!repackUsable()) return null;
  const fromManifest = manifestRaw ? parseRepackSection(manifestRaw, family, run) : null;
  if (!repackIndexEnabled()) return fromManifest;
  const parse = (raw: unknown): RepackSection | null =>
    (raw ? parseRepackSection(sectionFromIndex(raw, run, family), family, run) : null);
  if (!wanted) {
    const [pointer, index] = await Promise.all([cdnPointer(run), cdnIndex()]);
    return chooseSection(parse(pointer), chooseSection(parse(index), fromManifest, family), family);
  }
  if (sectionCovers(fromManifest, family, wanted)) return fromManifest;
  // V-BW-52 (§31.15): ist der Index in diesem TTL-Fenster schon geholt — was
  // seit BW-12 der Normalfall ist, weil der LAUF aus ihm stammt —, dann zuerst
  // ihn fragen. Er kostet nichts mehr, und er trägt den Lauf per Konstruktion.
  // Deckt er die Wunschliste, entfällt der Zeiger-Abruf ersatzlos. Deckt er sie
  // nicht, läuft die BW-9-Kette darunter unverändert weiter — diese Naht kann
  // also nur sparen, nie verschlechtern.
  const warm = warmCdnIndex();
  if (warm) {
    const best = chooseSection(parse(await warm), fromManifest, family);
    if (sectionCovers(best, family, wanted)) return best;
  }
  const fromPointer = parse(await cdnPointer(run));
  const best = chooseSection(fromPointer, fromManifest, family);
  if (sectionCovers(best, family, wanted)) return best;
  const fromIndex = parse(await cdnIndex());
  return chooseSection(fromPointer, chooseSection(fromIndex, fromManifest, family), family);
}

/**
 * Liest den `repack`-Abschnitt aus `/latest-grib.json` — über DENSELBEN
 * 60-s-Cache, den `resolveRunFromManifest` benutzt, also ohne zweiten Abruf —
 * und zieht bei Bedarf Zeiger und Index des CDN heran (`resolveRepackSection`).
 * `run` ist der Lauf, den der Aufrufer TATSÄCHLICH auflösen konnte (nicht der
 * des Manifests): passt er nicht, gibt es keinen Abschnitt. `wanted` sind die
 * Schritte, die der Aufrufer gleich laden will (BW-10).
 */
export async function resolveRepackForRun(
  run: string,
  family: RepackFamily,
  wanted?: readonly number[],
  url: string = GRIB_MANIFEST_URL,
): Promise<RepackSection | null> {
  if (!repackUsable()) return null;
  // BW-12 (§31.17): trägt der schon geholte Index alle gewünschten Schritte,
  // ist das Manifest überflüssig — und seit dem Gate GBW12 ist es eine
  // EINGEFRORENE Datei (die Warm-Crons sind still). Ohne diese Abkürzung holte
  // jeder Kaltstart sie weiter ab, ~30 KB same-origin für eine Auskunft, die
  // schon im Speicher liegt. Am Dev-Server aufgefallen: nach V-BW-52/53 blieb
  // genau dieser eine Abruf übrig.
  //
  // Deckt der warme Index die Wunschliste NICHT, passiert unten alles wie
  // bisher — inklusive Manifest-Abruf. Der Rückfallweg ist damit unberührt.
  if (wanted && repackIndexEnabled() && repackRunEnabled()) {
    const warm = warmCdnIndex();
    if (warm) {
      const fromWarm = parseRepackSection(sectionFromIndex(await warm, run, family), family, run);
      if (sectionCovers(fromWarm, family, wanted)) return fromWarm;
    }
  }
  const raw = await readManifestRepack(url);
  return resolveRepackSection(run, family, raw, wanted);
}

// ---------------------------------------------------------------------------
// BW-12 (§31.6): der LAUF aus dem Daten-Index — der Weg, der die Warm-Crons
// überflüssig macht
//
// Bis hierher erfuhr der Client den ICON-D2-Lauf aus `/latest-{grib,wind}.json`,
// das ein Warm-Cron ins Site-Repo committet — und jeder dieser Commits ist ein
// voller Netlify-Produktionsbuild (gemessen ~31/Tag, `audit/bandbreite.md` §31.1).
// Der Index des Daten-Repos, den dieses Modul für den Repack-Abschnitt ohnehin
// liest, trägt dieselbe Auskunft: `run`, `runAt` und je Familie die Schritte —
// und die Producer-Caps sind mit den Client-Caps identisch (`verify:repack`
// prüft das je Familie), der Horizont ist also derselbe.
//
// Was sich dadurch ändert, ehrlich benannt: der Lauf ist der neueste
// REPACKTE, nicht der neueste beim DWD publizierte. Hinkt der Producer, bleibt
// die Karte auf dem vorherigen Lauf, statt auf frisches GRIB umzuschwenken —
// ältere Daten, dafür kein GRIB-Egress. Der Lauf steht in der UI, wird also
// nicht verschwiegen.
//
// Rule 2: default-OFF. `?repackrun=1` (bzw. `localStorage.repackrun = '1'`)
// schaltet den Weg ein; ohne Flag verhält sich der Client byte-identisch wie
// vorher. Benannter Rückfallweg in jedem Fehlerfall: Manifest, dann
// Directory-Scan — dieselbe Kette wie bisher, nur eine Stufe davor.
// ---------------------------------------------------------------------------

/** Rückgabeform — deckungsgleich mit `RunInfo`/`ManifestRun` der Aufrufer. */
export interface RepackIndexRun { runStr: string; runAt: Date; steps: number[] }

/** Max. Alter des Laufs, identisch zum Manifest-Staleness-Guard begründet:
 *  jenseits von 24 h ist ein Lauf keine Aussage über das Wetter mehr. */
export const MAX_INDEX_RUN_AGE_H = 24;

/** `YYYYMMDDHH` → UTC-Date (lokal, damit dieses Modul unabhängig bleibt). */
function runStrToDate(run: string): Date {
  return new Date(Date.UTC(
    +run.slice(0, 4), +run.slice(4, 6) - 1, +run.slice(6, 8), +run.slice(8, 10), 0, 0, 0,
  ));
}

/**
 * Schalter des Lauf-Wegs (`repackrun`), getrennt vom Abschnitt-Weg (`repackidx`)
 * und vom Repack insgesamt (`repack`). **Default AN seit dem Gate GBW12.**
 *
 * Die Fassung wohnt in `liveManifest.ts` — abhängigkeitsfrei, weil auch der
 * Router-Chunk sie braucht (der Manifest-Frühstart entfällt, wenn dieser Weg
 * läuft; V-BW-53). Hier nur die Weiterleitung, damit bestehende Importeure und
 * `verify:repack` unverändert bleiben.
 */
export { repackRunFlagFrom, repackRunEnabled } from './liveManifest';

/**
 * Der jüngste Lauf des Index, der DIESE Familie führt — rein, DOM-frei, ohne
 * Netz, damit `verify:repack` ihn durchspielen kann.
 *
 * Drei Regeln, und die dritte ist die, die man leicht vergisst:
 *   1. nur Einträge mit nicht-leerer Schrittliste DIESER Familie zählen — ein
 *      Lauf, dessen Bilder noch fehlen, ist für den Aufrufer kein Lauf;
 *   2. der jüngste gewinnt, verglichen über die Lauf-Kennung (`YYYYMMDDHH`
 *      sortiert lexikografisch wie chronologisch), nicht über die Reihenfolge
 *      im Index;
 *   3. Staleness-Guard wie beim Manifest — ein zu alter (> 24 h) oder
 *      unplausibel zukünftiger (> 2 h voraus) Lauf wird verworfen, damit ein
 *      stehengebliebenes Daten-Repo den Client nicht auf Altdaten festnagelt.
 */
export function newestRunFromIndex(
  index: unknown,
  family: RepackFamily | RepackExtraFamily,
  nowMs: number = Date.now(),
): RepackIndexRun | null {
  if (!index || typeof index !== 'object') return null;
  const runs = (index as { runs?: unknown }).runs;
  if (!Array.isArray(runs)) return null;
  let best: RepackIndexRun | null = null;
  for (const raw of runs as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const run = entry.run;
    if (typeof run !== 'string' || !/^\d{10}$/.test(run)) continue;
    const fam = entry[family] as { steps?: unknown } | undefined;
    if (!fam || typeof fam !== 'object' || !Array.isArray(fam.steps)) continue;
    // ⚠️ Die Schrittliste des Index enthält OBJEKTE, keine Zahlen:
    // `{ step, file, bytes, … }` (so liest sie auch `parseRepackSection`). Eine
    // erste Fassung filterte hier auf `Number.isInteger` — sie lieferte gegen
    // den echten Index für JEDE Familie `null`, während synthetische Fixtures
    // mit Zahlen bestanden. Deshalb prüft `verify:repack` seither gegen die
    // echte Form (V-BW-51).
    const steps = (fam.steps as unknown[])
      .map((s) => (s && typeof s === 'object' ? (s as { step?: unknown }).step : s))
      .filter((s): s is number => Number.isInteger(s) && (s as number) >= 0)
      .sort((a, b) => a - b);
    if (steps.length === 0) continue;
    const runAt = typeof entry.runAt === 'string' ? new Date(entry.runAt) : runStrToDate(run);
    if (Number.isNaN(runAt.getTime())) continue;
    const ageH = (nowMs - runAt.getTime()) / 3_600_000;
    if (ageH > MAX_INDEX_RUN_AGE_H || ageH < -2) continue;
    if (!best || run > best.runStr) best = { runStr: run, runAt, steps };
  }
  return best;
}

/**
 * Der Lauf für diese Familie aus dem CDN-Index — über DENSELBEN 60-s-Cache,
 * den `resolveRepackSection` benutzt: der Abschnitt, der gleich danach gebraucht
 * wird, kostet deshalb keinen ZWEITEN Index-Abruf.
 *
 * ⚠️ Das heißt NICHT „kostenlos": deckt der Manifest-Abschnitt heute alles ab,
 * wird der Index gar nicht geholt (BW-10 §29.3). Am Dev-Server gemessen
 * (2026-09-04, Wetterkarte kalt): ohne Flag 0 CDN-JSON-Abrufe, mit Flag 2
 * (Index + Zeiger). Solange die Manifeste noch liegen, ist der Index-Weg also
 * ein Zukauf; erst ohne sie ist er die einzige Quelle. Siehe V-BW-52 für den
 * Hebel, den Zeiger einzusparen.
 *
 * `null` heißt „nimm den bisherigen Weg" — Schalter aus, Repack aus, Index
 * unlesbar, Familie nicht im Index, Lauf zu alt. Der Aufrufer fällt dann auf
 * Manifest bzw. Directory-Scan zurück, exakt wie vor dieser Phase.
 */
export async function resolveRunFromRepackIndex(
  family: RepackFamily,
  signal?: AbortSignal,
): Promise<RepackIndexRun | null> {
  if (!repackUsable() || !repackIndexEnabled() || !repackRunEnabled()) return null;
  if (signal?.aborted) return null;
  const raw = await cdnIndex();
  if (signal?.aborted) return null;
  const run = newestRunFromIndex(raw, family);
  // V-20 bleibt gültig, zeigt aber ab jetzt auf den Index (BW-12, §31.16):
  // „Schnellzugriff" ist seit dem Gate GBW12 nicht mehr das Warm-Manifest,
  // sondern dieses Dokument. Gemeldet wird NUR der Erfolgsfall — schlägt der
  // Index fehl, übernimmt der Manifest-Resolver und meldet SEINEN Befund;
  // beides zu melden hieße, bei funktionierendem Rückfallweg Alarm zu schlagen
  // (`getManifestHealth` nimmt den schlechtesten Zustand).
  //
  // Frischemaß ist die Referenzzeit des jüngsten repackten Laufs: sie pendelt
  // im Normalbetrieb zwischen ~1,5 h (frisch gerechnet) und ~4,5 h (kurz vor
  // dem nächsten Lauf). `MANIFEST_STALE_H` = 6 h schlägt damit genau dann an,
  // wenn ein ganzer 3-h-Zyklus ausgefallen ist — und dann zeigt die Karte
  // tatsächlich einen alten Lauf.
  if (run) {
    const atMs = run.runAt.getTime();
    reportManifest(REPACK_INDEX_CDN_URL, stateFromUpdatedAt(atMs, Date.now()), atMs, true);
  }
  return run;
}

// ---------------------------------------------------------------------------
// Extra families (`REPACK_EXTRA_FAMILIES`): run, grid and steps from `index.json`
// ---------------------------------------------------------------------------

export interface RepackExtraStep { step: number; file: string; uMin?: number; uMax?: number; vMin?: number; vMax?: number }
export interface RepackExtraEntry {
  /** The model run of the FIELD (for `relhum` the ICON-EU run, not the run of the folder). */
  runAt: Date;
  path: string;
  grid: RepackGrid;
  steps: RepackExtraStep[];
}

/** The newest entry of an extra family in the index, checked; `null` = not in the index (or not readable for this code). Pure. */
export function extraEntryFromIndex(index: unknown, family: RepackExtraFamily, nowMs: number = Date.now()): RepackExtraEntry | null {
  const run = newestRunFromIndex(index, family, nowMs);
  if (!run) return null;
  const entry = (index as { runs: Record<string, unknown>[] }).runs.find((r) => r?.run === run.runStr);
  const fam = entry?.[family] as Record<string, unknown> | undefined;
  const want = REPACK_EXTRA_FAMILIES[family] as { channels: number; vMin?: number; vMax?: number };
  const grid = parseGrid(fam?.grid);
  if (!entry || !fam || !grid || typeof entry.path !== 'string' || !PATH_RE.test(entry.path) || fam.channels !== want.channels) return null;
  if (want.vMin !== undefined && (fam.vMin !== want.vMin || fam.vMax !== want.vMax)) return null;
  const runAt = typeof fam.runAt === 'string' ? new Date(fam.runAt) : run.runAt;
  if (Number.isNaN(runAt.getTime())) return null;
  const steps = (fam.steps as RepackExtraStep[])
    .filter((s) => Number.isInteger(s?.step) && typeof s.file === 'string' && FILE_RE.test(s.file))
    .sort((a, b) => a.step - b.step);
  return steps.length ? { runAt, path: entry.path, grid, steps } : null;
}

/** The entry from the shared index: `null` = the index was read and does not carry the field, `undefined` = no index (ask again). */
export async function readExtraEntry(family: RepackExtraFamily): Promise<RepackExtraEntry | null | undefined> {
  if (!repackUsable()) return undefined;
  const index = await cdnIndex();
  return index == null ? undefined : extraEntryFromIndex(index, family);
}

/** Picture of one step as RGBA (where alpha is 0 the whole pixel is 0). `null` = not loadable. */
export async function loadExtraStep(entry: RepackExtraEntry, step: number, signal?: AbortSignal): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; info: RepackExtraStep } | null> {
  const info = entry.steps.find((s) => s.step === step);
  if (brokenNow() || !info) return null;
  const img = await loadRgba(`${REPACK_CDN_BASE}/${entry.path}/${info.file}`, signal, entry.grid);
  return img && { rgba: img.data, width: img.width, height: img.height, info };
}

/** Grey picture → canvas for the `ScalarLayer`: R = `lut[grey]`, A = mask. */
export function greyToCanvas(img: { rgba: Uint8ClampedArray; width: number; height: number }, lut: (grey: number) => number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.width; canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  const out = ctx.createImageData(img.width, img.height);
  const table = Uint8Array.from({ length: 256 }, (_, i) => lut(i));
  for (let i = 0; i < img.rgba.length; i += 4) {
    if (!img.rgba[i + 3]) continue;
    out.data[i] = table[img.rgba[i]];
    out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}
