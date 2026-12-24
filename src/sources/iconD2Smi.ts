/**
 * DWD ICON-D2 — **Bodenfeuchte-Index `smi`** als natives 2,2-km-Gitter.
 * Datenbasis des Waldbrand-Layers `fireSoilDryness` („Bodentrockenheit").
 *
 * Schwesterloader zu `iconD2Relhum.ts` (Luft-Trockenheit): fertige Bilder der
 * Familien `smi9`/`smi81` aus dem Datenbaum (R2, `scripts/repack-icon-d2.mjs` mit
 * `REPACK_EXTRA=1`), kein Abruf beim DWD. Grauwert → smi nach `REPACK_EXTRA_FAMILIES`.
 *
 * ── Was `smi` ist ───────────────────────────────────────────────────────────
 * Der Soil Moisture Index ist bereits normiert:
 *
 *     smi = 0  ⇒ Welkepunkt      (die Pflanze bekommt kein Wasser mehr)
 *     smi = 1  ⇒ Feldkapazität   (der Boden hält so viel, wie er halten kann)
 *
 * Er ist damit über Bodenarten hinweg vergleichbar — anders als `w_so`
 * (Wassergehalt in kg/m²), das ohne Bodenart-Nachschlag nichts aussagt. Genau
 * deshalb fiel die Wahl auf `smi`.
 *
 * ── Drei Dinge, die erst die Messung ergeben hat (audit/waldbrand-boden.md) ──
 *
 * 1. **`smi` verlässt den Bereich 0..1 in BEIDE Richtungen.** Gemessen am Lauf
 *    2026081515: −0,93 … +2,15. Werte unter 0 sind kein Fehler, sondern der
 *    fachlich interessante Fall — Boden UNTER dem Welkepunkt. Werte über 1
 *    heißen „über Feldkapazität", also nass. Ein `clamp01` auf dem Rohwert wäre
 *    also kein Aufräumen, sondern das Abschneiden genau der Aussage, für die
 *    dieser Layer da ist. Geklemmt wird deshalb erst die **Anzeigeachse**.
 *
 * 2. **Wasserzellen tragen Werte.** Die NaN-Maske der Datei deckt nur das
 *    Modellrandgebiet (151 528 Zellen, davon 0 über Land). Zusätzlich liegen
 *    **212 735** Zellen mit gültigem `smi` auf `soiltyp = 9` (Wasser) — ohne
 *    eigene Maske bekämen Nord- und Ostsee und jeder größere See eine
 *    Trockenheitsfarbe. Deshalb liest der Producer `soiltyp` mit
 *    (`isWaterHoldingSoil`) und schreibt alles außerhalb der wasserführenden Böden (3…8)
 *    transparent. Eis (170 Zellen) und Fels (70) fallen mit heraus —
 *    dort ist SMI schlicht nicht definiert.
 *
 * 3. **Die tiefen Ebenen sind nicht unabhängig.** Ebene 243 und 729 liefern
 *    **wertgleiche** Felder (identischer Werte-Hash bei verschiedenen Dateien).
 *    Sie als getrennte Auswahl anzubieten wäre eine Unterscheidung, die es in
 *    den Daten nicht gibt — der Wurzelzonen-Modus nimmt deshalb Ebene 81.
 */

import { loadExtraFamily } from './iconD2Repo';
import { greyToCanvas, loadExtraStep, uvBoundsOfGrid, REPACK_EXTRA_FAMILIES } from './repackSource';

export const ICON_D2_SMI_ATTRIBUTION =
  'Datenbasis: <a href="https://www.dwd.de/DE/leistungen/opendata/opendata.html" '
  + 'target="_blank" rel="noopener">Deutscher Wetterdienst</a>, ICON-D2 (smi), '
  + 'Rasterdaten bildlich wiedergegeben · CC BY 4.0';

/**
 * Die zwei angebotenen Tiefen.
 *
 * `topsoil` (9 cm) trägt die Streu- und Grasnarbenzone: sie trocknet in Tagen ab
 * und entscheidet über die Entzündbarkeit. `rootzone` (81 cm) ist der Vorrat,
 * aus dem Bäume zehren — er reagiert in Wochen und zeigt Dürre, nicht Zündrisiko.
 * Am Messtag lagen die Mediane bei 0,13 (9 cm) und 0,85 (81 cm): oben nahe am
 * Welkepunkt, unten feucht. Genau dieser Unterschied ist die Aussage des Layers.
 */
export type SoilDrynessMode = 'topsoil' | 'rootzone';

export const SOIL_LEVEL: Record<SoilDrynessMode, number> = {
  topsoil: 9,
  rootzone: 81,
};

export const SOIL_MODE_LABEL: Record<SoilDrynessMode, string> = {
  topsoil: 'Oberboden',
  rootzone: 'Wurzelzone',
};

export const SOIL_MODE_FULL_LABEL: Record<SoilDrynessMode, string> = {
  topsoil: 'Oberboden bis 9 cm — Streu und Grasnarbe, reagiert in Tagen',
  rootzone: 'Wurzelzone bis 81 cm — Vorrat der Bäume, reagiert in Wochen',
};

/** Horizont in Stunden. Der Regler geht in Tagesschritten (Mittagsanker) oder
 *  — WF3 — in Stundenschritten bis +12 h ab jetzt; +24 h ist der Schritt, der
 *  aus JEDEM Lauf erreichbar ist (`smi` liegt bis +48 h vor, aber ein 00z-Lauf
 *  erreicht den Mittag von Tag 2 nicht mehr). */
const MAX_STEP = 24;

/** Wasserführende ICON-Bodenarten. 1 = Eis, 2 = Fels, 9 = Wasser sind draußen. */
const SOIL_MIN = 3;
const SOIL_MAX = 8;

/**
 * Die Anzeigeachse: `smi` → Trockenheit 0..1.
 *
 *     smi ≥ 1   ⇒ 0    (Feldkapazität und darüber — nass)
 *     smi = 0   ⇒ 1    (Welkepunkt)
 *     smi < 0   ⇒ 1    (unter dem Welkepunkt — bleibt auf dem Maximum)
 *
 * Die Klemmung sitzt bewusst HIER und nicht am Rohwert (s. Kopfkommentar §1):
 * der physikalische Wert bleibt unangetastet, nur die Farbachse endet.
 *
 * Bewusst KEINE Kalibrierung an der gemessenen Tagesverteilung: die Enden 0 und
 * 1 sind physikalisch definierte Punkte (Welkepunkt, Feldkapazität) und gelten
 * im Februar wie im August. Eine an einem Augusttag ausgerichtete Skala sähe
 * kontrastreicher aus und wäre im Winter eine Lüge.
 */
export function drynessFromSmi(smi: number): number {
  if (!Number.isFinite(smi)) return 0;
  if (smi <= 0) return 1;
  if (smi >= 1) return 0;
  return 1 - smi;
}

/**
 * Farbrampe, indiziert über `dryness`.
 *
 * Dieselbe Sand-nach-Ocker-Familie wie der Luft-Treiber (`drynessRamp`), damit
 * beide als „Treiber" lesbar bleiben und nicht wie eine amtliche Ampel — aber
 * merklich kühler/brauner angelegt, sonst wären die zwei Layer übereinander
 * nicht auseinanderzuhalten. Erdtöne statt Sandtöne: es geht um Boden.
 *
 * Die Stützstellen sitzen auf den **benannten Klassen** der Legende, nicht auf
 * runden Zehnteln — was die Farbe zeigt, ist damit dasselbe, was der Text sagt.
 */
export const soilDrynessRamp: Record<number, string> = {
  0.0: 'rgba(226,232,224,0)',    // smi ≥ 1 — gesättigt, unsichtbar
  0.3: 'rgba(214,206,176,0.30)', // smi 0,7 — feucht
  0.6: 'rgb(198,168,112)',       // smi 0,4 — mittel
  0.8: 'rgb(166,118,66)',        // smi 0,2 — trocken
  1.0: 'rgb(104,58,34)',         // smi ≤ 0 — am/unter dem Welkepunkt
};

/** Die Klassen der Legende — EINE Quelle für Farbe, Grenze und Wortlaut. */
export const SOIL_DRYNESS_CLASSES: readonly { smiFrom: number; label: string; color: string }[] = [
  { smiFrom: 1.0, label: 'gesättigt (über Feldkapazität)', color: 'rgb(226,232,224)' },
  { smiFrom: 0.7, label: 'feucht', color: 'rgb(214,206,176)' },
  { smiFrom: 0.4, label: 'mittel', color: 'rgb(198,168,112)' },
  { smiFrom: 0.2, label: 'trocken', color: 'rgb(166,118,66)' },
  { smiFrom: 0.0, label: 'sehr trocken — am Welkepunkt', color: 'rgb(104,58,34)' },
];

export interface IconD2SmiFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA: R = dryness (0..1), A = Maske (0 außerhalb wasserführender Böden). */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconD2Smi {
  runAt: Date;
  mode: SoilDrynessMode;
  level: number;
  frames: IconD2SmiFrame[];
  uvBounds: [number, number, number, number];
  /** Anteil der Landzellen unter dem Welkepunkt — für die ehrliche Statuszeile. */
  shareBelowWilting: number;
}

/** Ist dieser Bodentyp wasserführend? Fels/Eis/Wasser sind es nicht. */
export function isWaterHoldingSoil(soiltyp: number): boolean {
  if (!Number.isFinite(soiltyp)) return false;
  const t = Math.round(soiltyp);
  return t >= SOIL_MIN && t <= SOIL_MAX;
}

/**
 * Lädt `smi` der gewählten Tiefe aus dem jüngsten Lauf (0…+24 h).
 * Progressiv: `onProgress` feuert je fertigem Frame.
 */
export async function fetchIconD2Smi(
  mode: SoilDrynessMode,
  signal?: AbortSignal,
  onProgress?: (partial: IconD2Smi) => void,
): Promise<IconD2Smi> {
  const level = SOIL_LEVEL[mode];
  const family = mode === 'topsoil' ? 'smi9' : 'smi81';
  const { vMin, vMax } = REPACK_EXTRA_FAMILIES[family];
  const smiOf = (grey: number) => Math.round((vMin + (grey / 255) * (vMax - vMin)) * 100) / 100;
  const frames: IconD2SmiFrame[] = [];
  const share = new Map<number, number>();
  const shareNow = () => share.get(frames[0]?.stepHours) ?? 0;

  const entry = await loadExtraFamily(family, 'Bodentrockenheit (DWD ICON-D2)', (steps) => steps.filter((s) => s <= MAX_STEP), async (e, step) => {
    const img = await loadExtraStep(e, step, signal);
    if (!img) return false;
    let land = 0, below = 0;
    for (let i = 0; i < img.rgba.length; i += 4) {
      if (!img.rgba[i + 3]) continue;
      land++;
      if (smiOf(img.rgba[i]) <= 0) below++;
    }
    share.set(step, land ? below / land : 0);
    frames.push({
      validAt: new Date(e.runAt.getTime() + step * 3_600_000), stepHours: step,
      image: greyToCanvas(img, (g) => Math.round(drynessFromSmi(smiOf(g)) * 255)), width: img.width, height: img.height,
    });
    frames.sort((a, b) => a.stepHours - b.stepHours);
    onProgress?.({ runAt: e.runAt, mode, level, frames: [...frames], uvBounds: uvBoundsOfGrid(e.grid), shareBelowWilting: shareNow() });
    return true;
  }, signal);
  return { runAt: entry.runAt, mode, level, frames, uvBounds: uvBoundsOfGrid(entry.grid), shareBelowWilting: shareNow() };
}

// ---------------------------------------------------------------------------
// Selbst-Verifikation (D-12; netzfrei, DOM-frei)
// ---------------------------------------------------------------------------

export interface SmiCheck { name: string; ok: boolean; detail?: string }

export function verifyIconD2Smi(): { checks: SmiCheck[]; passed: number; total: number } {
  const checks: SmiCheck[] = [];
  const add = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail });

  // --- Die Anzeigeachse. Die Richtung ist das, was man am leichtesten dreht.
  add('Feldkapazität (smi = 1) ⇒ Trockenheit 0', drynessFromSmi(1) === 0);
  add('Welkepunkt (smi = 0) ⇒ Trockenheit 1', drynessFromSmi(0) === 1);
  add('halbe Sättigung ⇒ 0,5', Math.abs(drynessFromSmi(0.5) - 0.5) < 1e-9);
  add('trockener heißt HÖHER — nicht niedriger',
    drynessFromSmi(0.1) > drynessFromSmi(0.9), `${drynessFromSmi(0.1)} > ${drynessFromSmi(0.9)}`);

  // --- Der gemessene Befund: smi verlässt 0..1 in BEIDE Richtungen. Beide Enden
  //     müssen klemmen, ohne dass die Rechnung kippt (audit §1).
  add('unter dem Welkepunkt (smi < 0) bleibt auf dem Maximum, kippt nicht',
    drynessFromSmi(-0.93) === 1, String(drynessFromSmi(-0.93)));
  add('über Feldkapazität (smi > 1) bleibt bei 0, wird nicht negativ',
    drynessFromSmi(2.15) === 0, String(drynessFromSmi(2.15)));
  add('die gemessenen Extremwerte des Laufs liegen beide im gültigen Ausgang',
    drynessFromSmi(-0.9289) >= 0 && drynessFromSmi(-0.9289) <= 1
      && drynessFromSmi(2.1523) >= 0 && drynessFromSmi(2.1523) <= 1);
  add('NaN ergibt 0 statt NaN (die Maske blendet die Zelle ohnehin aus)',
    drynessFromSmi(Number.NaN) === 0);

  // --- Die Bodenmaske. Ohne sie bekäme die Nordsee eine Trockenheitsfarbe.
  add('Wasser (soiltyp 9) ist KEIN wasserführender Boden', !isWaterHoldingSoil(9));
  add('Eis (1) und Fels (2) sind ausgeschlossen',
    !isWaterHoldingSoil(1) && !isWaterHoldingSoil(2));
  add('Sand (3) bis Torf (8) sind eingeschlossen',
    [3, 4, 5, 6, 7, 8].every(isWaterHoldingSoil));
  add('unbekannte/fehlende Bodenart ⇒ ausgeschlossen (lieber nichts als falsch)',
    !isWaterHoldingSoil(Number.NaN) && !isWaterHoldingSoil(0) && !isWaterHoldingSoil(10));

  // --- Die zwei Tiefen. 243/729 sind wertgleich (gemessen) und deshalb NICHT
  //     als eigene Auswahl angeboten — s. audit §3.
  add('die zwei Modi zeigen VERSCHIEDENE Tiefen',
    SOIL_LEVEL.topsoil !== SOIL_LEVEL.rootzone,
    `${SOIL_LEVEL.topsoil} / ${SOIL_LEVEL.rootzone}`);
  add('Oberboden ist flacher als die Wurzelzone',
    SOIL_LEVEL.topsoil < SOIL_LEVEL.rootzone);
  add('keine der beiden Tiefen ist eine der wertgleichen Ebenen 243/729',
    ![243, 729].includes(SOIL_LEVEL.topsoil) && ![243, 729].includes(SOIL_LEVEL.rootzone));
  add('jeder Modus hat ein kurzes UND ein erklärendes Label',
    (['topsoil', 'rootzone'] as SoilDrynessMode[]).every(
      (m) => !!SOIL_MODE_LABEL[m] && SOIL_MODE_FULL_LABEL[m].length > SOIL_MODE_LABEL[m].length));

  // --- Legende: die Klassen müssen absteigend und lückenlos sein, sonst
  //     behauptet die Legende Grenzen, die die Farbe nicht hat.
  add('Legendenklassen sind absteigend nach smi sortiert',
    SOIL_DRYNESS_CLASSES.every((c, i) => i === 0 || SOIL_DRYNESS_CLASSES[i - 1].smiFrom > c.smiFrom));
  add('die unterste Klasse beginnt am Welkepunkt',
    SOIL_DRYNESS_CLASSES.at(-1)?.smiFrom === 0);
  add('jede Klasse trägt Wortlaut und Farbe',
    SOIL_DRYNESS_CLASSES.every((c) => !!c.label && /^rgb/.test(c.color)));

  add('Attribution nutzt die DWD-Formel für ABGELEITETE Daten',
    /Datenbasis:/.test(ICON_D2_SMI_ATTRIBUTION)
      && /bildlich wiedergegeben/.test(ICON_D2_SMI_ATTRIBUTION));

  const passed = checks.filter((c) => c.ok).length;
  return { checks, passed, total: checks.length };
}
