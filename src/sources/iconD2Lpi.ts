/**
 * DWD ICON-D2 — Blitz-Vorhersage (Feature F2) als natives 2,2-km-Gitter für den
 * Karten-Layer „Blitzprognose". Rendert den **Lightning Potential Index**
 * (`lpi_max`, J/kg) flächig als Blitz-RISIKO über DACH und läuft über den
 * Zeit-Slider 0–12 h in die ZUKUNFT.
 *
 * ABGRENZUNG (Verwechslungsgefahr, Spec §0): Dies ist eine **Prognose**, NICHT
 * der bestehende „Blitze"-Layer (`src/sources/dwdLightning.ts`,
 * `Accumulated_Flash_Area`), der GEMESSENE Einschläge der letzten 60 Min zeigt.
 * Beide koexistieren, optisch getrennt. `dwdLightning.ts` wird NICHT angefasst.
 *
 * Gleiche GRIB2-Pipeline wie Temp/Böen (`resolveLatestRun` + `fetchStepField`
 * über den durable-gecachten `/_dwd_grib`-Edge-Pfad, reguläres lat-lon-Gitter
 * GDT 0, DE + Umfeld) — ein EIN-Feld-Layer, exakt das Böen-Muster (`vmax_10m` →
 * ein `ScalarLayer` mit eigener Rampe). Bewusst NICHT `fetchIconD2Grid`
 * (Uint8-quantisiert, kein `'max'`-Kind, `'cape'`-Quantisierung zerquetscht
 * LPIs feinen 0..~30-J/kg-Bereich — Diagnose §8.4). KEINE DEM-Höhenkorrektur,
 * KEIN EPS-/icosahedraler Pfad, KEIN Decode-Eingriff.
 *
 * `lpi_max` ist das Maximum des LPI über das Ausgabeintervall → am Analyse-
 * Schritt t+0 strukturell 0 (wie `vmax_10m`). Der Loader lädt daher erst ab
 * Schritt 1; die Frame-Wahl im MapView nutzt zusätzlich `minStepHours = 1`
 * (`frameAtValidTime.ts` QA-Befund D4), sonst wäre der Layer bei „jetzt" leer.
 * Fallback bei lückenhaftem `lpi_max`: das instantane `lpi` (kein t+0-Sonderfall,
 * verpasst aber kurze Peaks) — hier dokumentiert, nicht automatisch geschaltet.
 *
 * LAZY: der Aufrufer (MapView) startet den Loader erst beim Aktivieren des
 * Layers — Kaltstart der Karte bleibt unberührt. CC BY 4.0, kein API-Key.
 */

import { LPI_VMIN, LPI_VMAX } from './scalarFrameBuild';
export { LPI_VMIN, LPI_VMAX } from './scalarFrameBuild';
import { loadScalarStep, uvBoundsOf, REPACK_CONCURRENCY } from './repackSource';
import { resolveRepoRun, pumpSteps, IconD2NotInRepo } from './iconD2Repo';
import { stepsForNowWindow } from './frameAtValidTime';

export const ICON_D2_LPI_ATTRIBUTION =
  'Blitz-Vorhersage: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html" ' +
  'target="_blank" rel="noopener">DWD ICON-D2</a> (lpi_max) · CC BY 4.0';

/** Horizont-Cap (h) — ehrlicher NWP-Blitzhorizont (~0–12 h, §2.4). Über den
 *  Slider hinaus zeigt `bracketAtValidTime` den nächstliegenden Frame. */
const MAX_STEP = 12;
/** Der Loader lässt t+0 weg: `lpi_max` ist als Intervall-Maximum dort strukturell
 *  0 (Diagnose §8.2). Der Render-Effekt filtert es zusätzlich via minStepHours=1. */
const MIN_STEP = 1;
/** Physikalischer Wertebereich der Normierung (J/kg). LPI liegt typ. 0..~30+;
 *  30 als Deckel („extrem") kalibriert die Rampe (§3), höhere Werte klemmen. */
// LPI_VMIN/LPI_VMAX leben seit BW-6a in `scalarFrameBuild.ts` (geteilt mit dem Producer).

export interface IconD2LpiFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA-Canvas: R = lpi/LPI_VMAX (0..1, geklemmt), A = Maske (0 außerhalb Domäne). */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconD2Lpi {
  runAt: Date;
  frames: IconD2LpiFrame[];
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
 * Lädt das native ICON-D2-`lpi_max`-Gitter des jüngsten Laufs (1–12 h).
 * Progressiv: `onProgress` feuert pro fertigem Frame (naher Horizont sofort nutzbar).
 */
export async function fetchIconD2Lpi(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Lpi) => void,
  /** H13 (BW-8): im Nur-Jetzt-Modus der Karte (`START_NOW_ONLY`) NUR das Fenster
   *  „jetzt" … „jetzt + aheadHours" laden (`stepsForNowWindow`), wie Wind/Temp/Böen —
   *  ohne die Option alle Schritte, wie bisher. */
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2Lpi> {
  // Run, section and every image come from the data tree only (audit/radar-nur-datenrepo.md §9); without them: `IconD2NotInRepo`.
  const pick = (steps: number[], runAt: Date): number[] => {
    // t+0 auslassen: `lpi_max` ist dort als Intervall-Maximum strukturell 0.
    const capped = steps.filter((s) => s >= MIN_STEP && s <= MAX_STEP);
    return opts?.nowOnly ? stepsForNowWindow(capped, runAt, opts.aheadHours ?? 0) : capped;
  };
  const { runAt, wanted, section } = await resolveRepoRun('lightningfc', 'Blitz-Vorhersage', pick, signal);
  const uvBounds = uvBoundsOf(section);

  const frames: IconD2LpiFrame[] = [];

  const loadStep = async (step: number): Promise<boolean> => {
    try {
      // BW-6c: fertiges Bild aus dem Daten-CDN, sonst GRIB (s. Böen).
      const png = await loadScalarStep(section, 'lightningfc', step, signal);
      if (!png) return false;   // `pumpSteps` asks again
      const built = { image: rgbaToCanvas(png.rgba, png.width, png.height), width: png.width, height: png.height };
      frames.push({ validAt: new Date(runAt.getTime() + step * 3_600_000), stepHours: step, ...built });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      if (onProgress) onProgress({ runAt, frames: [...frames], uvBounds, vMin: LPI_VMIN, vMax: LPI_VMAX });
      return true;
    } catch {
      // `lpi_max` des Schritts fehlt → Schritt überspringen (Muster Böen/Temp).
      return false;
    }
  };

  await pumpSteps(wanted, loadStep, REPACK_CONCURRENCY, signal, 'Blitz-Vorhersage');

  if (frames.length === 0) throw new IconD2NotInRepo('ICON-D2 Blitz-Vorhersage: kein Bild aus dem Daten-Repo lesbar');
  return { runAt, frames, uvBounds, vMin: LPI_VMIN, vMax: LPI_VMAX };
}
