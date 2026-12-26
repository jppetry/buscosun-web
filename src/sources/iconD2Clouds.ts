/**
 * DWD ICON-D2 — Bewölkung tief/mittel/hoch (CLCL/CLCM/CLCH, %) für den `CloudLayer`.
 *
 * Gelesen werden die fertigen Bilder der Familie `clouds` aus dem Datenbaum (R2, `scripts/repack-icon-d2.mjs` mit
 * `REPACK_EXTRA=1`): R = tief, G = mittel, B = hoch (0–100 % auf 0–255), A = 0 ohne Wert; 0–12 h. Kein Abruf beim DWD.
 */

import { loadExtraFamily } from './iconD2Repo';
import { loadExtraStep } from './repackSource';
import { stepsForNowWindow } from './frameAtValidTime';
import type { QuadCorners } from '../scalar/RainLayer';

export interface CloudStackFrame {
  validAt: Date;
  stepHours: number;
  /** w·h·4 Bytes, north-up. RGBA: R=tief, G=mittel, B=hoch (0..255), A=0 ohne Wert. */
  values: Uint8Array;
  width: number;
  height: number;
}

export interface IconD2CloudStack {
  runAt: Date;
  frames: CloudStackFrame[];
  corners: QuadCorners;
}

/** Lädt den jüngsten Lauf. Progressiv: `onProgress` feuert pro fertigem Schritt (naher Horizont sofort nutzbar). */
export async function fetchIconD2CloudStack(
  signal?: AbortSignal,
  onProgress?: (partial: IconD2CloudStack) => void,
  /** `nowOnly` (Testmodus „startnow", MapView): lädt statt 0–12 h NUR das Fenster
   *  von „jetzt" bis „jetzt + aheadHours" (`stepsForNowWindow`); 0 = Jetzt-Bracket. */
  opts?: { nowOnly?: boolean; aheadHours?: number },
): Promise<IconD2CloudStack> {
  const frames: CloudStackFrame[] = [];
  const cornersOf = ({ nw, ne, se, sw }: { nw: [number, number]; ne: [number, number]; se: [number, number]; sw: [number, number] }): QuadCorners => [nw, ne, se, sw];
  const entry = await loadExtraFamily('clouds', 'Wolken',
    (steps, runAt) => (opts?.nowOnly ? stepsForNowWindow(steps, runAt, opts.aheadHours ?? 0) : steps),
    async (e, step) => {
      const img = await loadExtraStep(e, step, signal);
      if (!img) return false;
      frames.push({
        validAt: new Date(e.runAt.getTime() + step * 3_600_000), stepHours: step,
        values: new Uint8Array(img.rgba.buffer), width: img.width, height: img.height,
      });
      frames.sort((a, b) => a.stepHours - b.stepHours);
      onProgress?.({ runAt: e.runAt, frames: [...frames], corners: cornersOf(e.grid.corners) });
      return true;
    }, signal);
  return { runAt: entry.runAt, frames, corners: cornersOf(entry.grid.corners) };
}
