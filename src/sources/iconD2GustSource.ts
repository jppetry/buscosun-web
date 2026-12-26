/**
 * DWD ICON-D2 — Windböen (`vmax_10m`) als natives 2,2-km-Gitter für den
 * Böen-Raster-Layer der Kartenansicht (Windy-artig).
 *
 * `vmax_10m` ist die maximale 10-m-Windböe je Ausgabeintervall (m/s) — der
 * sicherheitsrelevante Spitzenwert, nicht das Stundenmittel. Eigene Schicht,
 * weil Böen (Drohne/Kran/Höhenarbeit, vgl. Go/No-Go) deutlich über dem Mittel
 * liegen und eine eigene Risiko-Aussage sind.
 *
 * Gleiche GRIB2-Pipeline wie Temp/Wind/Wolken (regular lat-lon, DE + Umfeld);
 * KEINE DEM-Höhenkorrektur (Böen sind ein 10-m-Diagnostik-Feld, das die
 * Orografie bereits enthält). CC BY 4.0, kein API-Key.
 */

import { stepsForNowWindow } from './frameAtValidTime';
import { GUST_VMIN, GUST_VMAX } from './scalarFrameBuild';
export { GUST_VMIN, GUST_VMAX } from './scalarFrameBuild';
import { loadScalarStep, uvBoundsOf, REPACK_CONCURRENCY } from './repackSource';
import { resolveRepoRun, pumpSteps, IconD2NotInRepo } from './iconD2Repo';

export const ICON_D2_GUST_ATTRIBUTION =
  'Windböen: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" ' +
  'target="_blank" rel="noopener">DWD ICON-D2</a> (vmax_10m) · CC BY 4.0';

/** Horizont-Cap (h) — deckt den Slider ab. */
const MAX_STEP = 24;
// GUST_VMIN/GUST_VMAX leben seit BW-6a in `scalarFrameBuild.ts` (geteilt mit dem Producer).

export interface IconD2GustFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA-Canvas: R = norm. Böe (m/s), A = Maske. */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconD2Gust {
  runAt: Date;
  frames: IconD2GustFrame[];
  /** Equirect-UV-Bounds (x0,y0,x1,y1) der Gitterregion im globalen [0,1]². */
  uvBounds: [number, number, number, number];
  vMin: number;
  vMax: number;
}

/** RGBA-Bytes → Canvas (billiges `putImageData`; die Mathematik lebt in `scalarFrameBuild.ts`). */
function rgbaToCanvas(rgba: Uint8ClampedArray, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
  return canvas;
}

/**
 * Lädt das native ICON-D2-Windböen-Gitter des jüngsten Laufs (0–24 h).
 * Progressiv: `onProgress` feuert pro fertigem Frame (naher Horizont sofort nutzbar).
 */
export async function fetchIconD2Gust(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Gust) => void,
  /** `nowOnly` (Testmodus „startnow", MapView): lädt statt 0–24 h NUR das Fenster
   *  von „jetzt" bis „jetzt + aheadHours" (`stepsForNowWindow`); 0 = Jetzt-Bracket. */
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2Gust> {
  // Run, section and every image come from the data tree only (audit/radar-nur-datenrepo.md §9); without them: `IconD2NotInRepo`.
  const pick = (steps: number[], runAt: Date): number[] => {
    const capped = steps.filter((s) => s <= MAX_STEP);
    return opts?.nowOnly ? stepsForNowWindow(capped, runAt, opts.aheadHours ?? 0) : capped;
  };
  const { runAt, wanted, section } = await resolveRepoRun('gust', 'Böen', pick, signal);
  const uvBounds = uvBoundsOf(section);

  const frames: IconD2GustFrame[] = [];

  const loadStep = async (step: number): Promise<boolean> => {
    try {
      // BW-6c: 120 KB fertiges Bild statt 1 100 KB GRIB + Decode. `null` heißt
      // „nimm GRIB“ — Schritt nicht abgelegt, Frist abgelaufen, Weg aus. RN-3: ohne DWD-Weg heißt es „noch einmal“.
      const png = await loadScalarStep(section, 'gust', step, signal);
      if (!png) return false;   // `pumpSteps` asks again
      const built = { image: rgbaToCanvas(png.rgba, png.width, png.height), width: png.width, height: png.height };
      frames.push({ validAt: new Date(runAt.getTime() + step * 3_600_000), stepHours: step, ...built });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      if (onProgress) onProgress({ runAt, frames: [...frames], uvBounds, vMin: GUST_VMIN, vMax: GUST_VMAX });
      return true;
    } catch {
      // Einzelner Schritt fehlt → überspringen.
      return false;
    }
  };

  await pumpSteps(wanted, loadStep, REPACK_CONCURRENCY, signal, 'Böen');

  if (frames.length === 0) throw new IconD2NotInRepo('ICON-D2 Böen: kein Bild aus dem Daten-Repo lesbar');
  return { runAt, frames, uvBounds, vMin: GUST_VMIN, vMax: GUST_VMAX };
}

// Hinweis: `gustFrameAtHour` entfernt — Frames werden zentral nach
// Gültigkeitszeit via `frameAtValidTime` gewählt (now-indexiert, QA-Fix D1);
// Böen zusätzlich mit minStepHours=1 (vmax_10m@t0=0, QA-Fix D4).
