/**
 * DWD ICON-D2 — 2-m-Temperatur (`t_2m`) als natives 2,2-km-Gitter für den
 * Temperatur-Heatmap-Layer der Kartenansicht.
 *
 * Ersetzt die bisherige Fusion-Temperatur (Open-Meteo/IDW) durch das native
 * DWD-ICON-D2-Gitter (reguläres lat-lon 0,02°, DE + Umfeld) direkt aus den
 * GRIB2-Rohdaten — dieselbe Pipeline wie Wind/Wolken/Niederschlag.
 *
 * Höhenkorrektur (wie der Fusion-Layer): der `ScalarLayer` macht ein per-Pixel-
 * Lapse-Refinement. Dazu trägt der GRÜN-Kanal des Werte-Bilds die Referenzhöhe
 * (ICONs Modell-Orographie `hsurf`, normiert auf DEM_MAX) und ein hochaufgelöstes
 * DEM-Bild (Terrarium, über DENSELBEN Bounds) liefert die echte Terrainhöhe pro
 * Pixel. t_2m gilt physikalisch auf `hsurf` → der Shader rechnet von dort mit
 * dem Lapse-Rate auf das tatsächliche Terrain (Täler wärmer, Gipfel kälter).
 * CC BY 4.0, kein API-Key.
 */

import { loadElevationTiles } from '../fusion/elevation';
import { DEM_IMAGE_KEY, DEM_ROWS, DEM_ZOOM, demBoundsKey, loadDemImage } from './demImage';
import { buildDemRgba } from './demGrid';
import { stepsForNowWindow } from './frameAtValidTime';
import { TEMP_DEM_MAX, TEMP_VMIN, TEMP_VMAX } from './tempFrameBuild';
import { loadHsurfGrey, loadTempStep, uvBoundsOf, REPACK_CONCURRENCY } from './repackSource';
import type { ForecastBounds } from './openMeteoForecast';
import { resolveRepoRun, pumpSteps, pause, IconD2NotInRepo, D2_REPO_TRIES, D2_REPO_RETRY_MS } from './iconD2Repo';
import { retryRepackNow } from './repackSource';

// Die Normierung lebt in `tempFrameBuild.ts` (DOM-frei, von Client UND
// Repack-Producer importiert). Hier nur weitergereicht, damit die bisherigen
// Importeure (`scalar/confidenceImage.ts`) unverändert bleiben.
export { TEMP_VMIN, TEMP_VMAX } from './tempFrameBuild';

export const ICON_D2_TEMP_ATTRIBUTION =
  'Temperatur: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" ' +
  'target="_blank" rel="noopener">DWD ICON-D2</a> · CC BY 4.0';

/** Horizont-Cap (h) — deckt den Slider ab. */
const MAX_STEP = 24;
/** Max-Höhe (m), die als 1.0 in Grün-Kanal & DEM kodiert wird (= ScalarLayer demMax).
 *  EINE Quelle mit dem Werte-Bild — das DEM und der Grün-Kanal müssen dieselbe
 *  Skala benutzen, sonst rechnet der Shader die Höhendifferenz falsch. */
const DEM_MAX = TEMP_DEM_MAX;
/** Terrarium-Zoom der DEM-Quelle (QA-Knopf D2). z7 ≈ 1,2 km — gute Balance
 *  (~50 Tiles über die ICON-Domäne, einmalig pro Bounds gecacht). z8 (~0,6 km)
 *  löst scharfe 3000er (Sonnblick/Zugspitze) besser auf, kostet aber ~4× Tiles/
 *  Bandbreite beim Erststart → bewusst nicht Default. */
// `DEM_ZOOM` and `DEM_ROWS` (rows of the height picture over the whole ICON-D2 domain, columns follow the aspect ratio) live in
// `demImage.ts`: the finished picture ships as one file built with exactly these.

/**
 * The part of the full height picture (DEM_ROWS rows over `bounds`) that covers `box`, cut on the SAME cells: edges on
 * cell boundaries, so every cell centre — and with it the height the labels read — is the one of the full picture. At
 * least 64 cells each way (the builder's floor for columns). A map tile that shows a small section needs ≤ 4 Terrarium
 * tiles this way instead of the 90 of the domain (dashboard `MiniMap`).
 */
function demSubGrid(bounds: ForecastBounds, box: ForecastBounds): { bounds: ForecastBounds; rows: number } {
  const lonSpan = bounds.lngMax - bounds.lngMin;
  const latSpan = Math.max(0.01, bounds.latMax - bounds.latMin);
  const cols = Math.max(64, Math.round(DEM_ROWS * (lonSpan / latSpan)));
  const dLat = latSpan / DEM_ROWS, dLng = lonSpan / cols;
  const span = (lo: number, hi: number, n: number): [number, number] => {
    let a = Math.max(0, Math.min(n, Math.floor(lo))), b = Math.max(0, Math.min(n, Math.ceil(hi)));
    while (b - a < 64 && (a > 0 || b < n)) { if (a > 0) a--; if (b - a < 64 && b < n) b++; }
    return [a, b];
  };
  const [i0, i1] = span((box.lngMin - bounds.lngMin) / dLng, (box.lngMax - bounds.lngMin) / dLng, cols);
  const [j0, j1] = span((box.latMin - bounds.latMin) / dLat, (box.latMax - bounds.latMin) / dLat, DEM_ROWS);
  return {
    bounds: { lngMin: bounds.lngMin + i0 * dLng, lngMax: bounds.lngMin + i1 * dLng, latMin: bounds.latMin + j0 * dLat, latMax: bounds.latMin + j1 * dLat },
    rows: j1 - j0,
  };
}

export interface IconD2TempFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA-Canvas: R = norm. Temp, G = norm. hsurf-Referenzhöhe, A = Maske. */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconD2Temp {
  runAt: Date;
  frames: IconD2TempFrame[];
  /** Equirect-UV-Bounds (x0,y0,x1,y1) der Gitterregion im globalen [0,1]². */
  uvBounds: [number, number, number, number];
  vMin: number;
  vMax: number;
  /** Hochaufgelöstes DEM-Bild (R = Höhe/DEM_MAX) über DENSELBEN uvBounds. */
  demImage: HTMLCanvasElement;
  /** Only with `opts.demBox`: the height picture covers this part of the domain, not `uvBounds`. */
  demUvBounds?: [number, number, number, number];
}

function lngToEquiX(lng: number): number { return (lng + 180) / 360; }
function latToEquiY(lat: number): number { return (90 - lat) / 180; }

/** Modul-Cache: DEM (Terrain) ist statisch → pro Bounds nur einmal bauen. */
const demCache = new Map<string, HTMLCanvasElement>();

/**
 * Baut ein hochaufgelöstes DEM-Bild (Terrarium) über die ICON-Bounds, north-up,
 * R = Höhe/DEM_MAX. Sampling-Raster proportional zum Bounds-Seitenverhältnis.
 */
async function buildDemImage(bounds: ForecastBounds, signal?: AbortSignal, rows = DEM_ROWS): Promise<HTMLCanvasElement> {
  const key = `${demBoundsKey(bounds)}${rows === DEM_ROWS ? '' : `,${rows}`}`;
  const cached = demCache.get(key);
  if (cached) return cached;

  // QA-Fix D2/D3: Bei z5 (~5 km) + Bilinear wurden Extremgipfel (Zugspitze,
  // Monte Rosa) stark geglättet → DEM-Höhe zu niedrig → Lapse-Korrektur zu
  // schwach → Gipfel zu warm bzw. Schneegrenze verfehlt. Feinere Quelle (z7
  // ≈ 1,2 km) + peak-erhaltende MAX-Aggregation über ein 3×3-Subraster je Zelle
  // (±0,3 Zellbreite, QA-Fix D3-Refinement) heben die Gipfelhöhe an. Zellmitten,
  // NICHT Randpunkte (KL6, audit/karten-layer-verortung.md B6). DEM ist statisch +
  // pro Bounds gecacht → Einmalkosten.
  // RK-1 (audit/karte-ruckler.md): dieselbe Rechnung in `demGrid.ts`, byte-gleich, aber ohne
  // den 2-s-Block — vorher stand die Karte auf jeder Ansicht kurz nach dem Laden still.
  // The picture for the ICON-D2 grid ships finished (`demImage.ts`, same bytes); 90 foreign tiles took ≈ 5 s on a first visit.
  const baked = key === DEM_IMAGE_KEY ? await loadDemImage() : null;
  const { width, height, rgba } = baked ?? await buildDemRgba(await loadElevationTiles(bounds, DEM_ZOOM, signal), bounds, rows, DEM_MAX, { signal });

  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(rgba, width, height), 0, 0);
  demCache.set(key, canvas);
  return canvas;
}

/** RGBA-Bytes → Canvas (das Bild kommt fertig aus dem Datenbaum). */
function rgbaToCanvas(rgba: Uint8ClampedArray, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(rgba, width, height), 0, 0);
  return canvas;
}

/**
 * Lädt das native ICON-D2-2-m-Temperaturgitter (+ hsurf + DEM) des jüngsten Laufs.
 * Progressiv: `onProgress` feuert pro fertigem Frame (naher Horizont sofort nutzbar).
 */
export async function fetchIconD2Temp(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Temp) => void,
  /** `nowOnly` (Testmodus „startnow", MapView): lädt NUR das Fenster von „jetzt"
   *  bis „jetzt + aheadHours" (`stepsForNowWindow`); 0 = Jetzt-Bracket. DEM/hsurf
   *  (invariant, fürs Rendering nötig) laden unverändert. */
  /** `demBox`: the height picture only over this section (cut on the cells of the full picture, `demSubGrid`) — for a
   *  caller that samples a small fixed section (dashboard map tile). The result then carries `demUvBounds`. */
  opts?: { nowOnly?: boolean; aheadHours?: number; demBox?: ForecastBounds },
): Promise<IconD2Temp> {
  // Run, section and every image come from the data tree only (audit/radar-nur-datenrepo.md §9); without them: `IconD2NotInRepo`.
  const pick = (steps: number[], runAt: Date): number[] => {
    const capped = steps.filter((s) => s <= MAX_STEP);
    return opts?.nowOnly ? stepsForNowWindow(capped, runAt, opts.aheadHours ?? 0) : capped;
  };
  if (!opts?.demBox) void loadDemImage();   // beside the index, not after it
  const { runAt, wanted, section } = await resolveRepoRun('temp', 'Temperatur', pick, signal);
  let hsurfGrey = await loadHsurfGrey(section, signal);
  // The picture of the orography is asked again; without it there is no temperature layer (25 steps without height
  // correction would be wrong, not just coarse). A section WITHOUT an orography entry stays as before.
  for (let i = 1; !hsurfGrey && section.temp?.hsurf && i < D2_REPO_TRIES && !signal?.aborted; i++) {
    await pause(D2_REPO_RETRY_MS[Math.min(i - 1, D2_REPO_RETRY_MS.length - 1)], signal);
    retryRepackNow();
    hsurfGrey = await loadHsurfGrey(section, signal);
  }
  if (!hsurfGrey && section.temp?.hsurf) throw new IconD2NotInRepo('ICON-D2 Temperatur: Orographie nicht aus dem Daten-Repo lesbar');

  const uvBounds = uvBoundsOf(section);
  const g = section.grid.corners;
  const bounds: ForecastBounds = { lngMin: g.nw[0], lngMax: g.ne[0], latMin: g.se[1], latMax: g.nw[1] };
  const sub = opts?.demBox ? demSubGrid(bounds, opts.demBox) : null;
  const demImage = sub ? await buildDemImage(sub.bounds, signal, sub.rows) : await buildDemImage(bounds, signal);
  const demPart: { demUvBounds?: [number, number, number, number] } = sub
    ? { demUvBounds: [lngToEquiX(sub.bounds.lngMin), latToEquiY(sub.bounds.latMax), lngToEquiX(sub.bounds.lngMax), latToEquiY(sub.bounds.latMin)] }
    : {};

  const frames: IconD2TempFrame[] = [];

  const loadStep = async (step: number): Promise<boolean> => {
    try {
      const png = await loadTempStep(section, step, hsurfGrey, signal);
      if (!png) return false;   // `pumpSteps` asks again
      const built = { image: rgbaToCanvas(png.rgba, png.width, png.height), width: png.width, height: png.height };
      frames.push({ validAt: new Date(runAt.getTime() + step * 3_600_000), stepHours: step, ...built });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      if (onProgress) onProgress({ runAt, frames: [...frames], uvBounds, vMin: TEMP_VMIN, vMax: TEMP_VMAX, demImage, ...demPart });
      return true;
    } catch {
      // Einzelner Schritt fehlt → überspringen.
      return false;
    }
  };

  // Bounded-Concurrency-Pump über die Schritte.
  await pumpSteps(wanted, loadStep, REPACK_CONCURRENCY, signal, 'Temperatur');

  if (frames.length === 0) throw new IconD2NotInRepo('ICON-D2 Temperatur: kein Bild aus dem Daten-Repo lesbar');
  return { runAt, frames, uvBounds, vMin: TEMP_VMIN, vMax: TEMP_VMAX, demImage, ...demPart };
}

// Hinweis: Frame-Wahl nach Vorlauf-Schritt (`tempFrameAtHour`) wurde entfernt.
// Frames werden jetzt zentral nach Gültigkeitszeit gewählt — siehe
// `frameAtValidTime` (sources/frameAtValidTime.ts), now-indexiert (QA-Fix D1).
