/**
 * DWD ICON-D2 — Höhenwind (u/v) auf Druckflächen (850/700/500 hPa) für den Wind-Partikel-Layer, 0–12 h.
 *
 * Gelesen werden die fertigen Bilder der Familien `wind850`/`wind700`/`wind500` aus dem Datenbaum (R2,
 * `scripts/repack-icon-d2.mjs` mit `REPACK_EXTRA=1`): R = u, G = v, Normierung je Schritt, A = 0 ohne Wert. Kein Abruf
 * beim DWD. Das Ergebnis hat die Form der 10-m-Quelle (`IconD2Wind`), Slider und WindLayer brauchen keine Sonderbehandlung.
 */

import { loadExtraFamily } from '../sources/iconD2Repo';
import { loadExtraStep, uvBoundsOfGrid } from '../sources/repackSource';
import { rgbaToCanvas, type IconD2Wind, type IconD2WindFrame } from './iconD2WindSource';

/** Im UI angebotene Druckflächen (≈ Standard-Niveaus). */
export type WindPressureLevel = 850 | 700 | 500;
export const WIND_PRESSURE_LEVELS: readonly WindPressureLevel[] = [850, 700, 500] as const;
/** Ungefähre Höhe der Druckfläche (Standardatmosphäre) für Knöpfe und Infokarte. */
export const WIND_PRESSURE_ALT: Record<WindPressureLevel, string> = { 850: '≈ 1 500 m', 700: '≈ 3 000 m', 500: '≈ 5 500 m' };

/** Lädt eine Druckfläche des jüngsten Laufs. Progressiv: `onProgress` feuert pro fertigem Frame. */
export async function fetchIconD2PressureWind(
  level: WindPressureLevel,
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Wind) => void,
): Promise<IconD2Wind> {
  const frames: IconD2WindFrame[] = [];
  const entry = await loadExtraFamily(`wind${level}`, `Höhenwind ${level} hPa`, (steps) => steps, async (e, step) => {
    const img = await loadExtraStep(e, step, signal);
    const { uMin, uMax, vMin, vMax } = img?.info ?? {};
    // Ohne Normierung ist das Bild bedeutungslos ⇒ der Schritt fehlt.
    if (!img || uMin === undefined || uMax === undefined || vMin === undefined || vMax === undefined) return false;
    // Zellen ohne Wert liegen außerhalb des Modellgebiets: die Partikel stehen dort still, wie beim 10-m-Wind. Das Byte 0
    // hieße `uMin`/`vMin`, also Sturm.
    const u0 = Math.round((-uMin / (uMax - uMin)) * 255), v0 = Math.round((-vMin / (vMax - vMin)) * 255);
    for (let i = 0; i < img.rgba.length; i += 4) {
      if (!img.rgba[i + 3]) { img.rgba[i] = u0; img.rgba[i + 1] = v0; img.rgba[i + 3] = 255; }
    }
    frames.push({
      validAt: new Date(e.runAt.getTime() + step * 3_600_000), stepHours: step,
      image: rgbaToCanvas(img.rgba, img.width, img.height), width: img.width, height: img.height, uMin, uMax, vMin, vMax,
    });
    frames.sort((a, b) => a.stepHours - b.stepHours);
    onProgress?.({ runAt: e.runAt, frames: [...frames], uvBounds: uvBoundsOfGrid(e.grid) });
    return true;
  }, signal);
  return { runAt: entry.runAt, frames, uvBounds: uvBoundsOfGrid(entry.grid) };
}
