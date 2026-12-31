/**
 * RD3 — Vertrag des Bild-Spiegels: Radar als fertig aufbereitete Dateien im Daten-Repo
 * (`audit/radar-datenrepo.md` §14). EINE Datei für Client, Producer (`scripts/radar-mirror/
 * radar-derive.mjs`) und Verifier (`verify:radar-repack`): Pfade, Meta-Schema samt Bauern
 * und Prüfern, Zeit-Gates, Kill-Switch.
 *
 * Ablage (versionierter Pfad — eine Format-Änderung bumpt `v1` → `v2`, alte Clients sehen
 * saubere 404 und fallen auf den Rohweg zurück):
 *   radar/img/v1/rv/<YYMMDDHHMM>/f000.png … f120.png + meta.json   (25 Graustufen-PNG 1100×1200)
 *                                 + m<lead>.png je volle Stunde nach dem Slot (E-AX-16, seit 02.10.2026: RGB-Summenbild der
 *                                   Frames in (t − 60 min, t], `meta.hourMeans`; Vertrag `RvImgHourMean`, Producer-Seite
 *                                   `radarImgHourMean.ts`, Umkehrung `point/nowcastFormat.ts`)
 *   radar/img/v1/inca/<YYYYMMDDTHHMM>/f015.png … f180.png + meta.json (12 PNG 701×431)
 *   radar/img/v1/rzc/<YYYYMMDDTHHMM>/frame.png + meta.json            (1 PNG 710×640)
 *   radar/img/v1/konrad3d/<YYYYMMDDTHHMM00>/cells.json                (Konrad3dRun, schema-versioniert)
 *   radar/img/v1/rv-past/<YYMMDDHHMM>/f000.png                        (NP-0a: Analyse 2 h, Kopie der f000 des RV-Slots)
 *   radar/img/v1/lightning-de|lightning-mtg/<YYYYMMDDTHHMM>/frame.png + meta.json  (NP-0a: Blitze, Vertrag lightningImg.ts)
 *
 * Die PNGs tragen exakt die `precipToU8`-Bytes des jeweiligen Decoders (byte-verlustfrei für
 * alle Verbraucher, §14: die App hält Niederschlag nirgends feiner als u8/vMax 20). Meta trägt
 * `vMax` als Drift-Wächter: weicht es von `PRECIP_VMAX` ab, lehnt der Client den Slot ab.
 *
 * Gates (Sticky-404-Regel wie RD2): die abgeleiteten Dateien erscheinen NACH dem Rohspiegel
 * (Derive ≈ 2 s, gemessen §14.1) — das RV-Bild-Gate liegt deshalb über dem Tar-Gate.
 */

import { PRECIP_VMAX, PRECIP_LOG_MIN, PRECIP_LOG_MAX, PRECIP_LOG_STEPS, type QuadCorners } from '../scalar/RainLayer';
import { decodeGrayPng, decodeGrayAlphaPng, GrayPngUnsupported } from './grayPng';
import {
  RADAR_IMG_BASE, RADAR_IMG_VERSION, RV_IMG_GATE_MS,
  radarImgFrameFile, radarImgDualFile, radarImgFlagFrom, radarImgEnabled, rvImgDir, rvImgEligible,
  RV_PAST_KEEP, RADAR_PAST_WINDOW_MS, rvPastDir, rvPastEligible,
  radarRawFlagFrom, radarRawUrl, radarFreshUrl,
} from './radolanRuns';

// Die RV-/Schalter-/Gate-Primitiven leben in `radolanRuns.ts` (abhängigkeitsfrei,
// Router-Frühstart) — hier nur re-exportiert, damit Producer und Verifier EINE
// Vertragsadresse haben.
export {
  RADAR_IMG_BASE, RADAR_IMG_VERSION, RV_IMG_GATE_MS,
  radarImgFrameFile, radarImgDualFile, radarImgFlagFrom, radarImgEnabled, rvImgDir, rvImgEligible,
  RV_PAST_KEEP, RADAR_PAST_WINDOW_MS, rvPastDir, rvPastEligible,
};

// --- Aufbewahrung je Quelle (NP-0a, audit/np0-datenprodukte.md §8, E-NP0-1/-2) -------------------
/**
 * Slots je Bild-Quelle im Spiegel. `rv`/`inca` = `KEEP` (Zählregel wie seit RD3, byte-gleich); die gemessenen
 * Analysen und Zellen (`rv-past`, `rzc`, `konrad3d`) und die Blitze (`lightningImg.ts`) halten 2 h über eine
 * **Altersregel**: ein Slot bleibt, solange er höchstens `(keep − 1) · 5 min` älter ist als der jüngste Slot derselben
 * Quelle (mindestens 2 Slots). Der Spiegel (`scripts/radar-mirror/radar-mirror.mjs`, ohne TS-Lader) führt dieselbe
 * Tabelle als Literal — `verify:np0-radar` vergleicht beide.
 */
export const RADAR_IMG_KEEP: Readonly<Record<string, number>> = Object.freeze({
  rv: 12, inca: 12, 'rv-past': RV_PAST_KEEP, rzc: 24, konrad3d: 24, 'lightning-de': 24, 'lightning-mtg': 24,
  // Phase NC (`radarNowcastImg.ts`): the derived nowcast products, count rule like `rv`/`inca` (the client reads the newest).
  'rzc-nc': 12, 'inca-5m': 12,
  // HD rain radar (`radarDach.ts`): 2 h of the combined DACH picture.
  dach: 25,
});
/** Quellen mit Altersregel (alle anderen: Zählregel). */
export const RADAR_IMG_AGE_RULE: readonly string[] = Object.freeze(['rv-past', 'rzc', 'konrad3d', 'lightning-de', 'lightning-mtg', 'dach']);
/** Untergrenze der Altersregel: nach einem Ausfall bleiben mindestens so viele Slots stehen. */
export const RADAR_IMG_MIN_KEEP = 2;

export const RV_IMG_WIDTH = 1100;
export const RV_IMG_HEIGHT = 1200;
/** RV-Leads in Minuten: 0…120 je 5 (25 Frames — der +2-h-Horizont bleibt). */
export const RV_IMG_LEADS: readonly number[] = Object.freeze(Array.from({ length: 25 }, (_, i) => i * 5));

export const INCA_IMG_WIDTH = 701;
export const INCA_IMG_HEIGHT = 431;
/**
 * INCA-Leads in Minuten: 15…180 je 15 — NOMINELL 12 Frames, aber die API liefert je nach
 * Lauf-Alter auch weniger (11 gemessen, 0 ist der V-RL-2-Ausfall). Das Meta trägt deshalb
 * die TATSÄCHLICHEN Leads; der Prüfer verlangt nur das 15-min-Raster, aufsteigend, ≥ 1.
 */
export const INCA_IMG_LEADS: readonly number[] = Object.freeze(Array.from({ length: 12 }, (_, i) => (i + 1) * 15));

export const RZC_IMG_WIDTH = 710;
export const RZC_IMG_HEIGHT = 640;

// --- Zeit-Gates (Client) -----------------------------------------------------------------------
/** KONRAD-JSON liegt im selben Push wie das XML (Derive < 10 ms) — dasselbe Gate wie RD2. */
export const KONRAD_IMG_GATE_MS = 330_000;

// --- Stempel -----------------------------------------------------------------------------------

const two = (n: number) => String(n).padStart(2, '0');

/** INCA/rzc-Slot-Stempel `YYYYMMDDTHHMM` (UTC). */
export function radarImgStamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}`;
}

/** Umkehrung von `radarImgStamp`; NaN bei fremdem Format. */
export function radarImgStampToMs(s: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})$/.exec(s);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

// --- Pfade -------------------------------------------------------------------------------------

export function incaImgDir(stamp: string): string {
  return `${RADAR_IMG_BASE}/inca/${stamp}`;
}

export function rzcImgDir(stamp: string): string {
  return `${RADAR_IMG_BASE}/rzc/${stamp}`;
}

/** KONRAD-JSON; `stamp` ist der XML-Stempel `YYYYMMDDTHHMM00`. */
export function konradImgUrl(stamp: string): string {
  return `${RADAR_IMG_BASE}/konrad3d/${stamp}/cells.json`;
}

// --- Phase HD-3: Dual-Frames (audit/radar-hochaufloesung.md §5, E-HD-3) ----------------------------------------
/**
 * Je Frame ein zweites PNG `g<lead>.png` im SELBEN Slot-Verzeichnis (Farbtyp 4 = Grau + Alpha, 2 Byte je Pixel):
 * Kanal 1 = der `precipToU8`-Byte des `f<lead>.png` (byte-gleich), Kanal 2 = logarithmisch 0,06 … 200 mm/h
 * (`precipToU8Log`, 254 Stufen, 3,2 % je Stufe). Die `f`-Dateien bleiben; alte Clients ignorieren `meta.dual`
 * (dieselbe Regel wie `hourMeans`). Der Producer schreibt sie nur mit `RADAR_IMG_DUAL=1` (Jans Gate), der Client
 * liest sie nur mit `?hdv2=1` (`radarDualFlagFrom`) und fällt je Frame auf `f` zurück, wenn das `g` fehlt.
 */
export const RADAR_IMG_DUAL_LOG = Object.freeze({ min: PRECIP_LOG_MIN, max: PRECIP_LOG_MAX, steps: PRECIP_LOG_STEPS });
export interface RadarImgDualFrame { lead: number; file: string; bytes: number }
export interface RadarImgDual {
  log: { min: number; max: number; steps: number }; frames: RadarImgDualFrame[];
  /** Phase RG (`audit/radar-regenschwelle.md` §6): Kanal 2 aus den NATIVEN RV-Werten (nur mit `RADAR_LOG_NATIVE=1`) — die
   *  Untergrenze `log.min` ist dann die Darstellungsschwelle; `displayMin` nennt sie (mm/h). Fehlt das Feld, ist die Ebene
   *  aus den RADOLAN-Einheiten gebaut (jedes Echo ≥ 0,12 mm/h) — Slots vor RG; alte Clients ignorieren beides. */
  native?: true; displayMin?: number;
  /** Phase SE (`audit/radar-stoerecho.md` §6): echoes without precipitation were taken out of Kanal 2 of ALL frames
   *  (only with `RADAR_CLUTTER=1`, RV only). Absent = the plane carries every echo of the DWD composite. */
  clutter?: RadarImgClutter;
}
/**
 * Phase SE: what the producer's echo filter did to the slot. `cells` = 1-km cells of the analysis taken out of the log
 * plane (0 = nothing found; then there is no mask file), `wet` = cells the plane would have drawn, `sites` = radar sites
 * with a readable ρHV sweep of the slot, `missing` = sites without (their echoes count as precipitation), `rule` = the
 * parameters. `file` = the mask of the ANALYSIS (`clutter.png`, 1 channel, 255 = taken out) — the 250-m step reads it.
 */
export const RADAR_IMG_CLUTTER_FILE = 'clutter.png';
export interface RadarImgClutter {
  cells: number; wet: number; sites: number; missing: string[];
  rule: { rhoMax: number; zCapDbz: number; kernel: number; fill: boolean; rhoMaxRich?: number };
  file?: string; bytes?: number;
}
function clutterOk(v: unknown): v is RadarImgClutter {
  const c = v as RadarImgClutter | null;
  if (!c || typeof c !== 'object' || !Number.isInteger(c.cells) || c.cells < 0 || !Number.isInteger(c.wet) || c.wet < c.cells) return false;
  if (!Number.isInteger(c.sites) || c.sites < 0 || !Array.isArray(c.missing) || !c.missing.every((m) => typeof m === 'string')) return false;
  const r = c.rule;
  if (!r || !(r.rhoMax > 0 && r.rhoMax <= 1) || !Number.isFinite(r.zCapDbz) || (r.kernel !== 1 && r.kernel !== 3) || typeof r.fill !== 'boolean') return false;
  if (r.rhoMaxRich !== undefined && !(r.rhoMaxRich >= r.rhoMax && r.rhoMaxRich <= 1)) return false;
  // the mask file exists exactly when something was taken out
  if (c.cells > 0) return c.file === RADAR_IMG_CLUTTER_FILE && Number.isFinite(c.bytes) && (c.bytes as number) > 0;
  return c.file === undefined && c.bytes === undefined;
}
export function makeRadarImgDual(frames: RadarImgDualFrame[], extra?: { native: true; displayMin: number; clutter?: RadarImgClutter }): RadarImgDual {
  return { log: { ...RADAR_IMG_DUAL_LOG }, frames, ...(extra ? { native: true, displayMin: extra.displayMin } : {}), ...(extra?.clutter ? { clutter: extra.clutter } : {}) };
}
/** Form des Zusatzfelds: Log-Konstanten = die des Clients, genau ein `g`-Frame je `f`-Frame, gleiche Leads. */
function dualOk(v: unknown, leads: readonly number[]): v is RadarImgDual {
  const d = v as RadarImgDual | null;
  if (!d || typeof d !== 'object' || !d.log || !Array.isArray(d.frames)) return false;
  if (d.log.min !== RADAR_IMG_DUAL_LOG.min || d.log.max !== RADAR_IMG_DUAL_LOG.max || d.log.steps !== RADAR_IMG_DUAL_LOG.steps) return false;
  if (d.frames.length !== leads.length) return false;
  // Phase RG: optionales Paar; ist es da, muss es stimmig sein (native nur als `true`, displayMin eine endliche Rate ≥ log.min).
  if (d.native !== undefined && d.native !== true) return false;
  if (d.displayMin !== undefined && !(Number.isFinite(d.displayMin) && d.displayMin >= d.log.min)) return false;
  if ((d.native === undefined) !== (d.displayMin === undefined)) return false;
  // Phase SE: optional; present only on a native plane, and then well-formed.
  if (d.clutter !== undefined && (d.native !== true || !clutterOk(d.clutter))) return false;
  return d.frames.every((f, i) => f && typeof f === 'object' && f.lead === leads[i] && f.file === radarImgDualFile(f.lead)
    && Number.isFinite(f.bytes) && f.bytes > 0);
}

// --- Meta-Schema (schema 1) --------------------------------------------------------------------

export interface RadarImgFrame {
  lead: number; file: string; bytes: number;
  /** RV: Gültigkeitszeit des Frames aus dem Tar (die Verbraucher rechnen ohnehin runAt + lead). */
  validAtMs?: number;
}

/**
 * E-AX-16 (`audit/fusion-ausbau.md` §6m): das Stundenmittel als eigene Datei je voller Stunde t nach dem Slot.
 * `lead` = Minuten Slot → t, `leadFrom…leadTo` = die gemittelten Frame-Leads (Fenster (lead − 60, lead] ∩ Slot),
 * `frames` = ihre Zahl (≥ 6, sonst gibt es die Datei nicht). RGB-PNG: R·256 + G = Summe der Rohbytes, B = Zahl der
 * gesättigten Frames — exakt, keine zweite Quantisierung (Umkehrung `nowcastHourMeanFromSum`, `point/nowcastFormat.ts`).
 */
export interface RvImgHourMean {
  lead: number; file: string; bytes: number; frames: number; leadFrom: number; leadTo: number;
}

export interface RvImgMeta {
  schema: 1; source: 'rv'; stamp: string; runAtMs: number;
  width: number; height: number; vMax: number;
  frames: RadarImgFrame[];
  /** E-AX-16: Zusatzfeld seit 02.10.2026 — Slots davor haben es nicht; alte Clients ignorieren es. */
  hourMeans?: RvImgHourMean[];
  /** Phase HD-3: Zusatzfeld, nur mit `RADAR_IMG_DUAL=1` geschrieben; alte Clients ignorieren es. */
  dual?: RadarImgDual;
}

export interface IncaImgMeta {
  schema: 1; source: 'inca'; stamp: string; fetchedAtMs: number;
  width: number; height: number; vMax: number;
  corners: QuadCorners;
  frames: RadarImgFrame[]; // lead in Minuten (15…180)
  dual?: RadarImgDual;
}

export interface RzcImgMeta {
  schema: 1; source: 'rzc'; stamp: string; validAtMs: number | null;
  width: number; height: number; vMax: number;
  corners: QuadCorners;
  frames: RadarImgFrame[]; // genau eines, lead 0, file 'frame.png'
  dual?: RadarImgDual;
}

export function makeRvImgMeta(stamp: string, runAtMs: number, frames: RadarImgFrame[], hourMeans?: RvImgHourMean[], dual?: RadarImgDual): RvImgMeta {
  return {
    schema: 1, source: 'rv', stamp, runAtMs, width: RV_IMG_WIDTH, height: RV_IMG_HEIGHT, vMax: PRECIP_VMAX, frames,
    ...(hourMeans ? { hourMeans } : {}),
    ...(dual ? { dual } : {}),
  };
}

/** E-AX-16: Form der Stundenmittel-Einträge — Datei = `m<lead>.png`, Fenster und Zahl stimmig, Leads im Slot (0…180). */
function hourMeansOk(v: unknown): v is RvImgHourMean[] {
  if (!Array.isArray(v)) return false;
  let prev = -1;
  return v.every((x) => {
    const h = x as RvImgHourMean;
    const ok = h && typeof h === 'object'
      && Number.isInteger(h.lead) && h.lead > prev && h.lead > 0 && h.lead <= 180
      && h.file === `m${String(h.lead).padStart(3, '0')}.png`
      && Number.isFinite(h.bytes) && h.bytes > 0
      && Number.isInteger(h.frames) && h.frames >= 1 && h.frames <= 25
      && Number.isInteger(h.leadFrom) && Number.isInteger(h.leadTo) && h.leadFrom >= 0 && h.leadTo <= 120
      && h.leadFrom <= h.leadTo && h.leadTo <= h.lead && h.leadFrom > h.lead - 60
      && (h.leadTo - h.leadFrom) / 5 + 1 === h.frames;
    prev = h?.lead ?? prev;
    return ok;
  });
}

export function makeIncaImgMeta(stamp: string, fetchedAtMs: number, corners: QuadCorners, frames: RadarImgFrame[], dual?: RadarImgDual): IncaImgMeta {
  return { schema: 1, source: 'inca', stamp, fetchedAtMs, width: INCA_IMG_WIDTH, height: INCA_IMG_HEIGHT, vMax: PRECIP_VMAX, corners, frames, ...(dual ? { dual } : {}) };
}

export function makeRzcImgMeta(stamp: string, validAtMs: number | null, corners: QuadCorners, bytes: number, dual?: RadarImgDual): RzcImgMeta {
  return {
    schema: 1, source: 'rzc', stamp, validAtMs, width: RZC_IMG_WIDTH, height: RZC_IMG_HEIGHT, vMax: PRECIP_VMAX,
    corners, frames: [{ lead: 0, file: 'frame.png', bytes }], ...(dual ? { dual } : {}),
  };
}

function framesOk(v: unknown, leads: readonly number[]): v is RadarImgFrame[] {
  if (!Array.isArray(v) || v.length !== leads.length) return false;
  return v.every((f, i) => f && typeof f === 'object'
    && (f as RadarImgFrame).lead === leads[i]
    && typeof (f as RadarImgFrame).file === 'string' && /^[a-z0-9_.-]+\.png$/.test((f as RadarImgFrame).file)
    && Number.isFinite((f as RadarImgFrame).bytes) && (f as RadarImgFrame).bytes > 0);
}

/** INCA: 1…12 Frames auf dem 15-min-Raster, streng aufsteigend, Datei = Lead. */
function incaFramesOk(v: unknown): v is RadarImgFrame[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > INCA_IMG_LEADS.length) return false;
  let prev = 0;
  return v.every((f) => {
    const x = f as RadarImgFrame;
    const ok = x && typeof x === 'object'
      && Number.isFinite(x.lead) && x.lead > prev && x.lead % 15 === 0 && x.lead <= 180
      && x.file === `f${String(x.lead).padStart(3, '0')}.png`
      && Number.isFinite(x.bytes) && x.bytes > 0;
    prev = (x as RadarImgFrame)?.lead ?? prev;
    return ok;
  });
}

function cornersOk(v: unknown): v is QuadCorners {
  return Array.isArray(v) && v.length === 4
    && v.every((c) => Array.isArray(c) && c.length === 2 && c.every((x) => Number.isFinite(x)));
}

/**
 * Strenger Prüfer je Quelle — die EINE Ablehnungsstelle des Clients (Drift-Wächter:
 * `vMax`/Maße müssen den Client-Konstanten entsprechen, sonst gilt der Slot als unlesbar
 * und der benannte Rohweg übernimmt).
 */
export function parseRvImgMeta(j: unknown): RvImgMeta | null {
  const m = j as RvImgMeta | null;
  if (!m || m.schema !== 1 || m.source !== 'rv') return null;
  if (m.width !== RV_IMG_WIDTH || m.height !== RV_IMG_HEIGHT || m.vMax !== PRECIP_VMAX) return null;
  if (typeof m.stamp !== 'string' || !Number.isFinite(m.runAtMs)) return null;
  if (!framesOk(m.frames, RV_IMG_LEADS)) return null;
  // E-AX-16: das Zusatzfeld ist optional (Slots vor dem 02.10.2026 haben es nicht) — ist es da, muss es stimmen.
  if (m.hourMeans !== undefined && !hourMeansOk(m.hourMeans)) return null;
  // HD-3: dasselbe für die Dual-Frames.
  if (m.dual !== undefined && !dualOk(m.dual, m.frames.map((f) => f.lead))) return null;
  return m;
}

export function parseIncaImgMeta(j: unknown): IncaImgMeta | null {
  const m = j as IncaImgMeta | null;
  if (!m || m.schema !== 1 || m.source !== 'inca') return null;
  if (m.width !== INCA_IMG_WIDTH || m.height !== INCA_IMG_HEIGHT || m.vMax !== PRECIP_VMAX) return null;
  if (typeof m.stamp !== 'string' || !Number.isFinite(m.fetchedAtMs) || !cornersOk(m.corners)) return null;
  if (!incaFramesOk(m.frames)) return null;
  if (m.dual !== undefined && !dualOk(m.dual, m.frames.map((f) => f.lead))) return null;
  return m;
}

export function parseRzcImgMeta(j: unknown): RzcImgMeta | null {
  const m = j as RzcImgMeta | null;
  if (!m || m.schema !== 1 || m.source !== 'rzc') return null;
  if (m.width !== RZC_IMG_WIDTH || m.height !== RZC_IMG_HEIGHT || m.vMax !== PRECIP_VMAX) return null;
  if (typeof m.stamp !== 'string' || !cornersOk(m.corners)) return null;
  if (m.validAtMs !== null && !Number.isFinite(m.validAtMs)) return null;
  if (!framesOk(m.frames, [0]) || m.frames[0].file !== 'frame.png') return null;
  if (m.dual !== undefined && !dualOk(m.dual, [0])) return null;
  return m;
}

/** KONRAD-Umschlag: `{ schema: 1, run: Konrad3dRun }` — jede Parser-Ausgabe-Änderung bumpt schema. */
export function parseKonradImgJson(j: unknown): { refMs: number; file: string; cells: unknown[] } | null {
  const env = j as { schema?: unknown; run?: { refMs?: unknown; file?: unknown; cells?: unknown } } | null;
  if (!env || env.schema !== 1 || !env.run) return null;
  const run = env.run;
  if (!Number.isFinite(run.refMs) || typeof run.file !== 'string' || !Array.isArray(run.cells)) return null;
  return run as { refMs: number; file: string; cells: unknown[] };
}

// --- Geteilte Browser-Helfer (Client-Leseweg) --------------------------------------------------

/** Markierter 404/403 — „noch nicht gespiegelt/schon gepruned" ist eine Antwort, kein harter Fehler. */
export class RadarImg404 extends Error {}

// --- NL-2: Ausweichweg raw.githubusercontent (audit/niederschlag-ladezeit.md) ------------------
// jsDelivr liefert frische Radar-Dateien kalt manchmal gar nicht: Abrufe hängen > 8 s oder kommen
// als 403 (am 01.10. gemessen, festgehalten am Edge). Weil der Bild-Weg alle 26 Dateien eines
// Slots braucht, verwarf EINE solche Datei den Slot, und der rohe Tar (seit HDF5 9,6 MB) kam.
// Dasselbe Muster wie der Punkt-Leser seit V-FI-5 (`fallbackStore`, point/client/store.ts):
// dieselbe Datei von raw.githubusercontent.com (CORS *, gemessen 0,27–0,35 s TTFB) — als Hedge,
// wenn das CDN nach 2,5 s keine Kopfzeilen geschickt hat, sofort bei 403/5xx/Netzfehler.
// Seit V-AW-25 auch nach einem 404 am CDN EINMAL raw (jsDelivr hält einen zu früh erfragten 404 am Edge
// fest); „gibt es nicht" ist ein 404 erst auf beiden Wegen. Schalter `?radarraw=0|1` / `localStorage.radarraw`.
// Basis, Schalter und URL-Abbildung leben seit ND-7 in `radolanRuns.ts` (Start-Chunk, der Frühstart braucht sie) — hier re-exportiert.
export { radarRawFlagFrom, radarRawUrl, radarFreshUrl };
/**
 * Wartezeit ohne Kopfzeilen, bevor der zweite Weg dazukommt. set (Jan 22.11.2026): 1 s statt 2,5 s (das war das p95 der
 * gemessenen MISS-TTFB, AP0/AP1). Stichprobe 22.11. 14:35 UTC: jsDelivr gesund 0,12–0,63 s, 6 von 16 Abrufen über 2,5 s oder
 * 403; raw 0,18–0,41 s. Preis: Doppelabrufe, wenn das CDN nur langsam ist. Gleich: `RAW_FALLBACK_HEDGE_MS` (Punkt-Leser).
 */
export const RADAR_RAW_HEDGE_MS = 1_000;
/**
 * Phase PF (M8): how often the raw way was started in this session (hedge after `RADAR_RAW_HEDGE_MS`, or at once after a CDN
 * error). A slot reader compares the counter before and during its pooled frame fetches: a CDN that hangs or refuses makes every
 * request wait for the hedge, and a pool of six would then multiply that wait (measured in `verify:radar-fallback` B1: 18 s instead
 * of < 8 s) — so the reader lifts the pool as soon as one hedge fired (the raw origin is a different server anyway).
 */
let _rawHedges = 0;
export function radarRawHedgeCount(): number { return _rawHedges; }

// --- Phase ND (`audit/niederschlag-laden-dach.md` ND-2): raw first for a slot the CDN has already failed on -----------------
// Measured 03.11. (production, desktop): jsDelivr answered single frames of a FRESH slot with 403 (1,4–1,7 s each, then held at the
// edge) or without headers for 2,5–7 s, and every file learned that for itself — 26–72 files of one slot, one after the other
// within the pool. Now the slot DIRECTORY remembers: once raw.githubusercontent delivered a file the CDN hung on or refused, the
// remaining files of that directory go to raw first and the CDN becomes their hedge (same timer, mirrored). The mark expires
// after `RADAR_RAW_FIRST_TTL_MS` (a slot's lifetime of interest) and never spreads to another slot — the next slot starts at
// the CDN again. A 404 on both ways stays "not there". Off with the raw switch (`?radarraw=0`), like the hedge itself.
export const RADAR_RAW_FIRST_TTL_MS = 10 * 60_000;
const RAW_FIRST_MAX_DIRS = 64;
const _rawFirst = new Map<string, number>();   // slot directory → marked at (ms)
const dirOf = (url: string) => url.slice(0, url.lastIndexOf('/'));
/** Does this URL's slot directory read raw first right now? */
export function radarRawFirst(url: string, nowMs: number = Date.now()): boolean {
  const d = dirOf(url);
  const at = _rawFirst.get(d);
  if (at === undefined) return false;
  if (nowMs - at >= RADAR_RAW_FIRST_TTL_MS) { _rawFirst.delete(d); return false; }
  return true;
}
/** Marks a slot directory (or any URL under it) raw-first — the RV reader does it for a slot the CDN cannot have yet (ND-7). */
export function radarMarkRawFirst(urlOrDir: string, nowMs: number = Date.now()): void { markRawFirst(`${urlOrDir}/x`, nowMs); }
function markRawFirst(url: string, nowMs: number = Date.now()): void {
  const d = dirOf(url);
  _rawFirst.delete(d);
  _rawFirst.set(d, nowMs);
  while (_rawFirst.size > RAW_FIRST_MAX_DIRS) { const k = _rawFirst.keys().next().value; if (k === undefined) break; _rawFirst.delete(k); }
}
/** Nur für Verifier/Tests. */
export function _resetRadarRaw(): void { _rawFirst.clear(); _rawHedges = 0; }

/**
 * Phase PF (M8, D-PF-14): at most this many frame files of one slot on the wire at once. 25 parallel streams on a throttled
 * link share the bandwidth so that the first of them completes almost as late as the last (the analysis frame included), the
 * response headers come late and `fetchImgRes` starts its raw hedge for every file (doubling the requests). With a pool the
 * files complete one after the other (progress for the deadline, headers early, no false hedge); on a fast link six streams
 * saturate the connection. set — measured only on the lab profiles (desktop unthrottled, mobile 4G). Lives here (lazy) and not in
 * `radolanRuns.ts` (eager, router warm-up) — the eager chunk carries only what the warm-up needs.
 */
export const RADAR_IMG_CONCURRENCY = 6;
/**
 * Phase ND (`audit/niederschlag-laden-dach.md` ND-3, V-PF-5): the pool on a broadband line. Measured 03.11. (desktop,
 * production): a slot is 26–72 files of 1–30 KB and the CDN answers in 0,3–0,7 s each, so with six on the wire a neighbour
 * radar costs 3–5 s of pure latency (INCA 35 files: 4,7 s after RV in run #3). Six stays for a narrow viewport (≤ 767 px), for
 * `saveData`, and for a connection the browser does not call `4g` — there the pool guards against the false hedge of D-PF-14.
 * set — lab numbers only (desktop unthrottled, mobile 4G).
 */
export const RADAR_IMG_CONCURRENCY_WIDE = 12;
/** Diagnose-Schalter `?radarpool=N` / `localStorage.radarpool` (1…25, D-31: Query schlägt Speicher) — für Lab-Messungen der Pool-Größe. */
export function radarPoolOverrideFrom(
  search: string = typeof location !== 'undefined' ? location.search : '',
  stored?: string | null,
): number | null {
  let q: string | null = null;
  try { q = new URLSearchParams(search).get('radarpool'); } catch { /* kaputte Query = kein Votum */ }
  let s = stored;
  if (q == null && s === undefined) {
    try { s = typeof localStorage !== 'undefined' ? localStorage.getItem('radarpool') : null; } catch { s = null; }
  }
  const n = Number(q ?? s);
  return Number.isInteger(n) && n >= 1 && n <= 25 ? n : null;
}
export function radarImgPoolSize(): number {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return RADAR_IMG_CONCURRENCY;
  const o = radarPoolOverrideFrom();
  if (o != null) return o;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (c?.saveData || (typeof c?.effectiveType === 'string' && c.effectiveType !== '4g')) return RADAR_IMG_CONCURRENCY;
  try { if (window.matchMedia('(max-width: 767px)').matches) return RADAR_IMG_CONCURRENCY; } catch { /* no matchMedia: broad */ }
  return RADAR_IMG_CONCURRENCY_WIDE;
}
/**
 * Runs `fn` over `items` with at most `limit()` in flight (re-read after every completion — a reader may lift the limit when it
 * sees the CDN hedging), keeps the order of `items`, calls `onEach` after every completion. Rejects with the first error.
 */
export function pooledAll<T, R>(items: readonly T[], limit: number | (() => number), fn: (x: T) => Promise<R>, onEach?: () => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  const max = typeof limit === 'function' ? limit : () => limit;
  return new Promise<R[]>((resolve, reject) => {
    if (!items.length) { resolve(out); return; }
    let i = 0, inFlight = 0, failed = false;
    const pump = (): void => {
      while (!failed && i < items.length && inFlight < Math.max(1, max())) {
        const k = i++;
        inFlight++;
        fn(items[k]).then((r) => {
          out[k] = r; inFlight--;
          onEach?.();
          if (i >= items.length && inFlight === 0) resolve(out); else pump();
        }, (e) => { if (!failed) { failed = true; reject(e); } });
      }
    };
    pump();
  });
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Aborted', 'AbortError');
}

/**
 * CDN-Abruf mit 404-Markierung und Ausweichweg (NL-2); harte Fehler auf BEIDEN Wegen werfen normal
 * (⇒ Sitzungs-Latch beim Aufrufer), „nicht da" (404/403 überall) wirft `RadarImg404`.
 * `started` = eine schon laufende Antwort desselben URL (Router-Frühstart, `takeWarmRvTar`) — sie
 * steht unter derselben Frist (`signal`) und demselben Hedge wie ein eigener Abruf (NL-1); `startedAt` (ND-1) = wann sie
 * gestartet wurde — der Hedge rechnet ab dort, eine Antwort, die beim Lesen schon ≥ 2,5 s alt ist, bekommt den Ausweichweg sofort.
 * ND-2: liest das Slot-Verzeichnis gerade raw zuerst (`radarRawFirst`), tauschen die Wege die Rollen — raw ist der erste Weg,
 * das CDN der Hedge; die Regeln (404 beidseitig = nicht da, harter Fehler zählt) bleiben dieselben.
 * Die Antwort ist gepuffert: auch ihr Körper ist innerhalb der Frist gelesen.
 */
export function fetchImgRes(
  url: string, signal?: AbortSignal, priority?: RequestPriority, started?: Promise<Response>, startedAt?: number, startedVia: 'cdn' | 'raw' = 'cdn',
): Promise<Response> {
  const raw = radarRawUrl(url);
  // a warm answer decides the first way itself (ND-7: the warm-up reads a young slot on raw); without one, the slot directory does
  const rawFirst = !!raw && (started ? startedVia === 'raw' : radarRawFirst(url));
  const pUrl = rawFirst ? raw! : url;          // der erste Weg
  const sUrl = rawFirst ? url : raw;           // der Ausweichweg (null ohne raw)
  const init = (s: AbortSignal): RequestInit => ({ signal: s, ...(priority ? { priority } : {}) } as RequestInit);
  const acP = new AbortController();
  const acF = new AbortController();
  const hedgeMs = Math.max(0, RADAR_RAW_HEDGE_MS - (started && startedAt != null ? Math.max(0, Date.now() - startedAt) : 0));
  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    let won = false;          // ein Weg hat geantwortet; sein Körper wird gerade gelesen
    let fbStarted = false;
    let pErr: unknown = null;
    let fErr: unknown = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onAbort = () => {
      acP.abort(signal?.reason); acF.abort(signal?.reason);
      finish(() => reject(abortReason(signal!)));
    };
    function finish(fn: () => void): void {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn();
    }
    const notThere = (e: unknown) => e instanceof RadarImg404;
    // Beide Wege gescheitert (oder der Ausweichweg gar nicht möglich) ⇒ entscheiden, was gemeldet wird.
    const settleFailure = () => {
      if (!pErr || (fbStarted && !fErr)) return;
      if (!fbStarted || (notThere(pErr) && notThere(fErr))) { finish(() => reject(pErr)); return; }
      // Ein Weg „nicht da", der andere hart gescheitert ⇒ der harte Fehler zählt (Latch wie bisher).
      finish(() => reject(notThere(pErr) ? fErr : pErr));
    };
    // Gewinner puffern (der Körper liegt dann innerhalb der Frist), Verlierer abbrechen.
    const win = (res: Response, loser: AbortController, viaRaw: boolean) => {
      if (settled || won) return;
      won = true;
      loser.abort(new Error(`hedge: anderer Weg war schneller: ${url}`));
      // ND-2: raw hatte, was das CDN nicht lieferte ⇒ die übrigen Dateien dieses Slot-Verzeichnisses lesen raw zuerst.
      if (viaRaw && !rawFirst) markRawFirst(url);
      res.arrayBuffer().then(
        (buf) => finish(() => resolve(new Response(buf, { status: res.status, statusText: res.statusText, headers: res.headers }))),
        (e) => finish(() => reject(e)),
      );
    };
    const statusErr = (res: Response, u: string) => (res.status === 404 || res.status === 403 ? new RadarImg404(`${res.status} ${u}`) : new Error(`${res.status} ${u}`));
    const startFallback = (): boolean => {
      if (!sUrl || fbStarted || settled) return false;
      fbStarted = true;
      if (!rawFirst) _rawHedges++;   // der Pool-Zähler meint den Weg zu raw (M8); das CDN als Hedge zählt nicht
      fetch(sUrl, init(acF.signal)).then(
        (res) => {
          if (settled || won) return;
          if (res.ok) { win(res, acP, !rawFirst); return; }
          fErr = statusErr(res, sUrl);
          settleFailure();
        },
        (e) => { if (settled || won) return; fErr = e; settleFailure(); },
      );
      return true;
    };

    if (signal) {
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    if (sUrl) timer = setTimeout(() => { timer = null; startFallback(); }, hedgeMs);
    (started ?? fetch(pUrl, init(acP.signal))).then(
      (res) => {
        if (settled || won) return;
        if (timer) { clearTimeout(timer); timer = null; }   // Kopfzeilen da: kein Hedge mehr
        if (res.ok) { win(res, acF, rawFirst); return; }
        // V-AW-25 (audit/autobahnwetter.md §18): ein 404 am CDN kann ein am Edge festgehaltener 404 sein (eine
        // Anfrage vor dem Push) — dann einmal raw.githubusercontent; sagt auch raw 404, bleibt es „nicht da".
        // Ohne Ausweichweg (Schalter `radarraw=0`, fremde Basis) wie bisher sofort RadarImg404.
        pErr = statusErr(res, pUrl);
        startFallback();   // ohne Ausweichweg (Schalter/fremde Basis) entscheidet settleFailure sofort
        settleFailure();
      },
      (e) => {
        if (settled || won) return;
        if (timer) { clearTimeout(timer); timer = null; }
        pErr = e;
        startFallback();   // ohne Ausweichweg (Schalter/fremde Basis) entscheidet settleFailure sofort
        settleFailure();
      },
    );
  });
}

/**
 * Graustufen-PNG des Spiegels → exakt die `precipToU8`-Bytes des jeweiligen Decoders
 * (byte-verlustfrei, `verify:radar-repack` B).
 *
 * Zuerst der DIREKTE Dekoder (`grayPng.ts`): er liefert 1 Byte je Pixel, ohne den
 * RGBA-Umweg des Canvas — am echten 1100×1200-Frame gemessen **206 ms statt 627 ms**
 * (Faktor 3; über 25 Frames 1,8 s statt 5,4 s Hauptthread). Kann er die Datei nicht
 * (fremde Bauart), übernimmt der Canvas-Weg als benannter Rückfall — dieselbe
 * `colorSpaceConversion/premultiplyAlpha: 'none'`-Regel wie im Repack-Leser, weil
 * eine Farbraum-Konversion still Werte verschöbe.
 */
export async function loadRadarGrayPng(res: Response, width: number, height: number): Promise<Uint8Array> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  try {
    const g = await decodeGrayPng(bytes);
    if (g.width !== width || g.height !== height) throw new Error(`PNG-Maße ${g.width}×${g.height} statt ${width}×${height}`);
    return g.values;
  } catch (err) {
    if (!(err instanceof GrayPngUnsupported)) throw err;   // Maß-/Datenfehler bleiben Fehler
  }
  return loadRadarGrayPngViaCanvas(bytes, width, height);
}

/**
 * HD-3: Dual-PNG des Spiegels → beide Ebenen (Kanal 1 = v1-Byte, byte-gleich zum `f`-Bild; Kanal 2 = Log-Ebene).
 * Kein Canvas-Rückfall (er würde den zweiten Kanal als Alpha vormultiplizieren) — ein unlesbares Bild ist ein
 * harter Fehler, der Aufrufer nimmt dann das `f`-Bild.
 */
export async function loadRadarGrayAlphaPng(res: Response, width: number, height: number): Promise<{ values: Uint8Array; values2: Uint8Array }> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  const g = await decodeGrayAlphaPng(bytes);
  if (g.width !== width || g.height !== height) throw new Error(`PNG-Maße ${g.width}×${g.height} statt ${width}×${height}`);
  return { values: g.values, values2: g.values2 };
}

/** Benannter Rückfall (Rule 2): der Canvas-Weg des ICON-Repacks. */
async function loadRadarGrayPngViaCanvas(bytes: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  try {
    if (bmp.width !== width || bmp.height !== height) throw new Error(`PNG-Maße ${bmp.width}×${bmp.height} statt ${width}×${height}`);
    const canvas = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    if (!ctx) throw new Error('kein 2d-Kontext');
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, width, height);
    const out = new Uint8Array(width * height);
    for (let i = 0; i < out.length; i++) out[i] = img.data[i * 4];
    return out;
  } finally { bmp.close(); }
}
