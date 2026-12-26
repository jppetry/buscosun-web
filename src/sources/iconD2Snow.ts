/**
 * DWD ICON-D2 — Schnee (Feature F4) als natives 2,2-km-Gitter für den Karten-
 * Layer „Schnee". Zeigt die **Schneemenge als Fläche** (cm) in zwei Modi:
 *
 *   • „Schneedecke" — aktuelle Schneehöhe `h_snow` (m → cm), INSTANTAN → t+0 gültig.
 *   • „Neuschnee"    — akkumulierter Schneefall `snow_gsp` (+ `snow_con`), kg/m²
 *                      = mm SWE → cm via `freshSnowCmFromSwe` (alpineSplit-Reuse,
 *                      `rho_snow` bevorzugt). AKKUMULIERT seit Laufbeginn → Summe
 *                      wächst mit dem Horizont; Step 0 strukturell 0 → `minStepHours=1`.
 *
 * ABGRENZUNG (Verwechslungsgefahr, Spec §0): Dies ist die Schnee-**Menge** als
 * Raster — NICHT die Schneegrenzen-**Linie** (das ist der bestehende ML-Layer
 * `snowline`, `climaField`). Beide koexistieren, klar getrennt. `snowline`/
 * `climaField` werden NICHT angefasst.
 *
 * ⚠️ `freshsnw` (ICON Frische-/Albedo-Faktor 0..1) ist NICHT die Neuschneemenge
 * (Diagnose §8.2, am Feld belegt). Neuschnee kommt aus `snow_gsp`(+`snow_con`).
 *
 * Gleiche GRIB2-Pipeline wie Temp/Böen (`resolveLatestRun` + `fetchStepField`
 * über den durable-gecachten `/_dwd_grib`-Edge-Pfad, reguläres lat-lon-Gitter
 * GDT 0, DE + Umfeld). Bewusst NICHT `fetchIconD2Grid` (Uint8-quantisiert, kein
 * Schnee-Kind in `GridToU8Kind`; der Neuschnee-Modus fusioniert zudem mehrere
 * Roh-Felder je Zelle — Muster Gewitter/thunder). KEINE DEM-Höhenkorrektur,
 * KEIN EPS-/icosahedraler Pfad, KEIN Decode-Eingriff.
 *
 * LAZY: der Aufrufer (MapView) startet den Loader erst beim Aktivieren des
 * Layers (und bei Modus-Wechsel) — Kaltstart der Karte bleibt unberührt.
 * CC BY 4.0, kein API-Key.
 */

import { SNOW_DEPTH_VMAX_CM, SNOW_FRESH_VMAX_CM } from './scalarFrameBuild';
export { SNOW_DEPTH_VMAX_CM, SNOW_FRESH_VMAX_CM } from './scalarFrameBuild';
import { loadScalarStep, uvBoundsOf, REPACK_CONCURRENCY } from './repackSource';
import { resolveRepoRun, pumpSteps, IconD2NotInRepo } from './iconD2Repo';
import { stepsForNowWindow } from './frameAtValidTime';

export type SnowMode = 'depth' | 'fresh';

export const ICON_D2_SNOW_ATTRIBUTION =
  'Schnee: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" ' +
  'target="_blank" rel="noopener">DWD ICON-D2</a> (h_snow · snow_gsp) · CC BY 4.0';

/** Horizont-Cap (h) — deckt den Karten-Slider (0–24 h) ab; darüber nächstliegender Frame. */
const MAX_STEP = 24;

/** Normierung (cm) je Modus — R-Kanal = clamp01(cm / VMAX). Schneedecke bis 150 cm
 *  (Gletscher sättigen), Neuschnee bis 50 cm (Stufen 1/5/10/25/50). vMin/vMax im
 *  Frame sind rein informativ (der Shader nutzt sie nur bei DEM-Refine = AUS). */
// SNOW_*_VMAX_CM leben seit BW-6a in `scalarFrameBuild.ts` (geteilt mit dem Producer).

export interface IconD2SnowFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA-Canvas: R = clamp01(cm / VMAX), A = Maske (0 außerhalb Domäne). */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconD2Snow {
  runAt: Date;
  mode: SnowMode;
  frames: IconD2SnowFrame[];
  /** Equirect-UV-Bounds (x0,y0,x1,y1) der Gitterregion im globalen [0,1]². */
  uvBounds: [number, number, number, number];
  vMin: number;
  /** Physikalischer Deckel der Normierung (cm) — modusabhängig. */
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
 * Lädt das native ICON-D2-Schnee-Gitter des jüngsten Laufs im gewählten Modus.
 * Progressiv: `onProgress` feuert pro fertigem Frame (naher Horizont sofort nutzbar).
 */
export async function fetchIconD2Snow(
  mode: SnowMode,
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Snow) => void,
  /** H13 (BW-8): im Nur-Jetzt-Modus der Karte (`START_NOW_ONLY`) NUR das Fenster
   *  „jetzt" … „jetzt + aheadHours" laden (`stepsForNowWindow`), wie Wind/Temp/Böen —
   *  ohne die Option alle Schritte, wie bisher. */
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2Snow> {
  const vMax = mode === 'depth' ? SNOW_DEPTH_VMAX_CM : SNOW_FRESH_VMAX_CM;
  // Run, section and every image come from the data tree only (audit/radar-nur-datenrepo.md §9); without them: `IconD2NotInRepo`.
  const family = mode === 'depth' ? 'snowDepth' : 'snowFresh';
  const pick = (steps: number[], runAt: Date): number[] => {
    // Neuschnee: Step 0 ist als Akkumulation strukturell 0 → auslassen (minStepHours=1).
    const capped = steps.filter((s) => s <= MAX_STEP && (mode === 'depth' || s >= 1));
    return opts?.nowOnly ? stepsForNowWindow(capped, runAt, opts.aheadHours ?? 0) : capped;
  };
  const { runAt, wanted, section } = await resolveRepoRun(family, 'Schnee', pick, signal);
  const uvBounds = uvBoundsOf(section);

  const frames: IconD2SnowFrame[] = [];

  const loadStep = async (step: number): Promise<boolean> => {
    try {
      const png = await loadScalarStep(section, family, step, signal);
      if (!png) return false;   // `pumpSteps` asks again
      const built = { image: rgbaToCanvas(png.rgba, png.width, png.height), width: png.width, height: png.height };
      frames.push({ validAt: new Date(runAt.getTime() + step * 3_600_000), stepHours: step, ...built });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      if (onProgress) onProgress({ runAt, mode, frames: [...frames], uvBounds, vMin: 0, vMax });
      return true;
    } catch {
      // Anker-Feld des Schritts fehlt → Schritt überspringen (Muster Böen/Temp).
      return false;
    }
  };

  await pumpSteps(wanted, loadStep, REPACK_CONCURRENCY, signal, 'Schnee');

  if (frames.length === 0) throw new IconD2NotInRepo('ICON-D2 Schnee: kein Bild aus dem Daten-Repo lesbar');
  return { runAt, mode, frames, uvBounds, vMin: 0, vMax };
}
