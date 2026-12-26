/**
 * DWD ICON-D2 — Rotationspotenzial (Feature F5) als natives 2,2-km-Gitter für den
 * Experten-Karten-Layer „Rotation". Fusioniert DREI ICON-D2-Konvektionsfelder je
 * Zelle zu EINEM 0–100-Verdachts-Score (siehe `src/radar/rotationPotential.ts`)
 * und **glättet** ihn über die Nachbarschaft:
 *
 *   uh_max (2–5 km) ⊕ uh_max_low (0–3 km)  → |UH|-Stärke rotierender Aufwinde
 *   sdi_2 (Supercell Detection Index)        → Superzellen-Signatur (Korroboration)
 *
 * ⚠️ EHRLICHKEIT (audit/rotationspotenzial.md §0): **Modell-VERDACHT**, kein
 * amtliches Warnprodukt, kein Ereignis. Das Score-Grid wird geglättet (§0.3),
 * damit kein Einzelpixel Präzision vortäuscht. Kalibrierung an der gemessenen
 * ICON-D2-Skala (§8.4), großzügige Aktivierungsschwelle (Under-Paint).
 *
 * Gleiche GRIB2-Pipeline wie Temp/Böen (`resolveLatestRun` + `fetchStepField`
 * über den durable-gecachten `/_dwd_grib`-Edge-Pfad, reguläres lat-lon-Gitter
 * GDT 0, DACH — audit §8.1 belegt). Bewusst NICHT `fetchIconD2Grid` (Uint8-
 * quantisiert, einkanalig — untauglich für die 3-Feld-Rohfusion; würde
 * `gribGridDecode.ts` anfassen). KEINE DEM-Höhenkorrektur, KEIN EPS-/
 * icosahedraler Pfad, KEIN Decode-Eingriff.
 *
 * `uh_max`/`uh_max_low` sind **Intervall-Maxima** → am Analyse-Schritt degeneriert;
 * geladen werden Schritte **1..12** (`minStepHours=1`, Muster lpi_max/Böen), die
 * Slider-Zeitwahl macht die MapView per `bracketAtValidTime(…, 1)`. Die drei Felder
 * stammen aus DEMSELBEN Lauf/Step → gemeinsame Gültigkeitszeit strukturell garantiert;
 * `uh_max` ist Pflicht-Domänenanker, `uh_max_low`/`sdi_2` dürfen fehlen (→ 0).
 *
 * LAZY: der Aufrufer (MapView) startet den Loader erst beim Aktivieren des Layers —
 * Kaltstart der Karte bleibt unberührt. CC BY 4.0, kein API-Key.
 */

import { ROTATION_VMIN, ROTATION_VMAX } from './scalarFrameBuild';
export { ROTATION_VMIN, ROTATION_VMAX } from './scalarFrameBuild';
import { loadScalarStep, uvBoundsOf, REPACK_CONCURRENCY } from './repackSource';
import { resolveRepoRun, pumpSteps, IconD2NotInRepo } from './iconD2Repo';
import { stepsForNowWindow } from './frameAtValidTime';

export const ICON_D2_ROTATION_ATTRIBUTION =
  'Rotationspotenzial: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" ' +
  'target="_blank" rel="noopener">DWD ICON-D2</a> (uh_max · uh_max_low · sdi_2) · CC BY 4.0 · Modell-Verdacht, kein Warnprodukt';

/** Horizont-Cap (h) — ehrlicher Konvektions-Horizont (~0–12 h). Über den Slider
 *  hinaus zeigt `bracketAtValidTime` den nächstliegenden Frame. */
const MAX_STEP = 12;
/** Physikalischer Wertebereich des Index (0..100) — Normierung des Werte-Canvas. */
// ROTATION_VMIN/ROTATION_VMAX leben seit BW-6a in `scalarFrameBuild.ts` (geteilt mit dem Producer).

export interface IconD2RotationFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA-Canvas: R = geglätteter Score/100 (0..1), A = Maske (0 außerhalb Domäne). */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconD2Rotation {
  runAt: Date;
  frames: IconD2RotationFrame[];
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
 * Lädt das native ICON-D2-Rotationspotenzial-Gitter des jüngsten Laufs (1–12 h).
 * Progressiv: `onProgress` feuert pro fertigem Frame (naher Horizont sofort nutzbar).
 */
export async function fetchIconD2Rotation(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Rotation) => void,
  /** H13 (BW-8): im Nur-Jetzt-Modus der Karte (`START_NOW_ONLY`) NUR das Fenster
   *  „jetzt" … „jetzt + aheadHours" laden (`stepsForNowWindow`), wie Wind/Temp/Böen —
   *  ohne die Option alle Schritte, wie bisher. */
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2Rotation> {
  // Run, section and every image come from the data tree only (audit/radar-nur-datenrepo.md §9); without them: `IconD2NotInRepo`.
  const pick = (steps: number[], runAt: Date): number[] => {
    // Intervall-Maximum → Analyse-Schritt 0 degeneriert überspringen (minStepHours=1).
    const capped = steps.filter((s) => s >= 1 && s <= MAX_STEP);
    return opts?.nowOnly ? stepsForNowWindow(capped, runAt, opts.aheadHours ?? 0) : capped;
  };
  const { runAt, wanted, section } = await resolveRepoRun('rotation', 'Rotationspotenzial', pick, signal);
  const uvBounds = uvBoundsOf(section);

  const frames: IconD2RotationFrame[] = [];

  const loadStep = async (step: number): Promise<boolean> => {
    try {
      // Die drei Felder desselben Laufs/Schritts parallel. uh_max_low/sdi_2 dürfen
      // fehlen (→ als 0 behandelt); uh_max ist Pflicht (Rotations-/Domänenanker).
      // BW-6c: EIN fertiges, geglättetes Score-Bild statt DREI GRIBs (s. Gewitter).
      const png = await loadScalarStep(section, 'rotation', step, signal);
      if (!png) return false;   // `pumpSteps` asks again
      const built = { image: rgbaToCanvas(png.rgba, png.width, png.height), width: png.width, height: png.height };
      frames.push({ validAt: new Date(runAt.getTime() + step * 3_600_000), stepHours: step, ...built });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      if (onProgress) onProgress({ runAt, frames: [...frames], uvBounds, vMin: ROTATION_VMIN, vMax: ROTATION_VMAX });
      return true;
    } catch {
      // uh_max des Schritts fehlt → Schritt überspringen (Muster Böen/Temp).
      return false;
    }
  };

  await pumpSteps(wanted, loadStep, REPACK_CONCURRENCY, signal, 'Rotationspotenzial');

  if (frames.length === 0) throw new IconD2NotInRepo('ICON-D2 Rotationspotenzial: kein Bild aus dem Daten-Repo lesbar');
  return { runAt, frames, uvBounds, vMin: ROTATION_VMIN, vMax: ROTATION_VMAX };
}
