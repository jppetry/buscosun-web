/**
 * DWD ICON-EU — **relative Feuchte 2 m** (`relhum_2m`, ≈ 7 km, Europa).
 * Datenbasis des Waldbrand-Layers `fireWeather` („Feuerwetter-Treiber").
 *
 * Gelesen werden die fertigen Bilder der Familie `relhum` aus dem Datenbaum (R2,
 * `scripts/repack-icon-d2.mjs` mit `REPACK_EXTRA=1`), kein Abruf beim DWD. Der
 * Eintrag nennt seinen eigenen ICON-EU-Lauf und sein eigenes Gitter; DACH- und
 * Europa-Ansicht zeichnen dasselbe Feld.
 *
 * ── Warum „Trockenheit" statt „Feuchte" gerendert wird ───────────────────────
 * Fachlich interessiert die **niedrige** Feuchte: je trockener die Luft, desto
 * schneller trocknet Streu ab und desto leichter entzündet sie sich. Eine Rampe
 * über die rohe Feuchte hätte ihr Alarmende bei 100 % — also genau dort, wo
 * nichts brennt. Der Kanal trägt deshalb `dryness = (100 − rh) / 100`. Das ist
 * eine Achsenumkehr, keine Modellrechnung: der physikalische Wert bleibt
 * unverändert, und `RELHUM_*`-Konstanten machen die Umkehr nachvollziehbar.
 *
 * ── Was dieser Layer NICHT ist ───────────────────────────────────────────────
 * Ein **Treiber**, kein Index und kein Warnprodukt. Die kumulativen FWI-Codes
 * (FFMC, DMC, DC) tragen Wochen an Vorgeschichte und sind client-seitig nicht
 * rechenbar (D-01, `docs/DATA_SOURCES.md` §W.5) — sie kommen fertig von GWIS.
 * Ein zusammengesetzter „Treiber-Score" aus Feuchte, Temperatur, Wind und
 * Niederschlag mit **eigenen** Gewichten ist bewusst **nicht** gebaut: dessen
 * Gewichte wären frei gewählt und damit eine Modellaussage, die niemand
 * kalibriert hat (die Lehre aus dem Rotations-Layer F5). **Entschieden 2026-08-19
 * (Jan, `audit/waldbrand-forecast.md` §13 (a)):** publizierte Gleichungssysteme
 * sind zugelassen — der stündliche FWI nach Van Wagner wurde als eigener Layer
 * gebaut (WF1/WF2) und am 2026-08-23 samt Rechenkern zurückgezogen
 * (`audit/bandbreite.md` §18). Dieser Treiber-Layer war davon nie abhängig und
 * bleibt unverändert. Eigene Gewichte bleiben tabu.
 */

import { loadExtraFamily } from './iconD2Repo';
import { greyToCanvas, loadExtraStep, uvBoundsOfGrid } from './repackSource';

export const ICON_EU_RELHUM_ATTRIBUTION =
  'Datenbasis: <a href="https://www.dwd.de/DE/leistungen/opendata/opendata.html" '
  + 'target="_blank" rel="noopener">Deutscher Wetterdienst</a>, ICON-EU (relhum_2m), '
  + 'Rasterdaten bildlich wiedergegeben · CC BY 4.0';

/** Horizont in Stunden. Der Waldbrand-Regler geht in Tagesschritten bis +1
 *  (Mittagsanker) oder — WF3 — in Stundenschritten bis +12 h ab jetzt; beides
 *  liegt aus jedem Lauf innerhalb von +24 h. */
const MAX_STEP = 24;

/** Physikalischer Bereich der relativen Feuchte in Prozent. */
export const RELHUM_MIN = 0;
export const RELHUM_MAX = 100;
/**
 * Ab dieser Feuchte gilt die Luft als „nicht mehr trocken" — darunter beginnt
 * die Rampe. 60 % ist der Punkt, ab dem die Streuauflage in der Praxis kaum
 * noch weiter abtrocknet; er kalibriert nur die **Sichtbarkeit**, nicht den Wert.
 */
export const RELHUM_DRY_FROM = 60;

/**
 * Farbrampe des Treiber-Layers, indiziert über `dryness` (0 = feucht, 1 = knochentrocken).
 *
 * Bewusst **anders** als die Gefahrenstufen-Paletten: Der Treiber ist kein Index
 * und darf nicht wie eine amtliche Stufe aussehen. Deshalb ein durchgehender
 * Sand-nach-Ocker-Verlauf statt der Grün-Gelb-Rot-Ampel — er zeigt eine
 * Tendenz, keine Klassen.
 *
 * Der Verlauf beginnt erst bei `dryness` 0,4 (= 60 % Feuchte, `RELHUM_DRY_FROM`)
 * sichtbar zu werden; darunter blendet die `visRange` des `ScalarLayer` aus.
 */
export const drynessRamp: Record<number, string> = {
  0.0: 'rgba(240,236,220,0)',   // feucht — unsichtbar
  0.4: 'rgba(233,214,168,0.35)',
  0.55: 'rgb(226,190,124)',
  0.7: 'rgb(214,150,86)',
  0.85: 'rgb(186,104,60)',
  1.0: 'rgb(140,62,42)',        // extrem trocken
};

export interface IconEuRelhumFrame {
  validAt: Date;
  stepHours: number;
  /** RGBA: R = dryness (0..1), A = Maske (0 ohne Wert). */
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface IconEuRelhum {
  runAt: Date;
  frames: IconEuRelhumFrame[];
  uvBounds: [number, number, number, number];
  /** Werte-Enden des KANALS (dryness), nicht der Feuchte — s. Kopfkommentar. */
  vMin: number;
  vMax: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Feuchte in Prozent → Trockenheit 0..1. Reine Achsenumkehr, exportiert,
 *  damit der Selbsttest sie prüfen kann statt sie nachzubauen. */
export function drynessFromRh(rhPercent: number): number {
  return clamp01((RELHUM_MAX - rhPercent) / (RELHUM_MAX - RELHUM_MIN));
}

/** Lädt `relhum_2m` des Eintrags (0…+24 h stündlich). Progressiv: `onProgress` feuert je fertigem Frame. */
export async function fetchIconEuRelhum(
  signal?: AbortSignal,
  onProgress?: (partial: IconEuRelhum) => void,
): Promise<IconEuRelhum> {
  const frames: IconEuRelhumFrame[] = [];
  const entry = await loadExtraFamily('relhum', 'Luftfeuchte (DWD ICON-EU)', (steps) => steps.filter((s) => s <= MAX_STEP), async (e, step) => {
    const img = await loadExtraStep(e, step, signal);
    if (!img) return false;
    frames.push({
      validAt: new Date(e.runAt.getTime() + step * 3_600_000), stepHours: step,
      image: greyToCanvas(img, (g) => Math.round(drynessFromRh((g / 255) * RELHUM_MAX) * 255)), width: img.width, height: img.height,
    });
    frames.sort((a, b) => a.stepHours - b.stepHours);
    onProgress?.({ runAt: e.runAt, frames: [...frames], uvBounds: uvBoundsOfGrid(e.grid), vMin: 0, vMax: 1 });
    return true;
  }, signal);
  return { runAt: entry.runAt, frames, uvBounds: uvBoundsOfGrid(entry.grid), vMin: 0, vMax: 1 };
}

// ---------------------------------------------------------------------------
// Selbst-Verifikation (D-12; netzfrei, DOM-frei)
// ---------------------------------------------------------------------------

export interface RelhumCheck { name: string; ok: boolean; detail?: string }

export function verifyIconD2Relhum(): { checks: RelhumCheck[]; passed: number; total: number } {
  const checks: RelhumCheck[] = [];
  const add = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail });

  // Die Achsenumkehr ist die einzige Rechnung dieses Moduls — und die, die man
  // am leichtesten falsch herum einbaut.
  add('100 % Feuchte ⇒ Trockenheit 0 (kein Alarm)', drynessFromRh(100) === 0);
  add('0 % Feuchte ⇒ Trockenheit 1 (Maximum)', drynessFromRh(0) === 1);
  add('50 % Feuchte ⇒ 0,5', Math.abs(drynessFromRh(50) - 0.5) < 1e-9);
  add('trockener heißt HÖHER — nicht niedriger',
    drynessFromRh(20) > drynessFromRh(80), `${drynessFromRh(20)} > ${drynessFromRh(80)}`);
  add('Werte über 100 % (Übersättigung im Modell) klemmen bei 0', drynessFromRh(105) === 0);
  add('negative Werte klemmen bei 1', drynessFromRh(-5) === 1);

  add('Bereichskonstanten sind 0..100 %', RELHUM_MIN === 0 && RELHUM_MAX === 100);
  add('Sichtbarkeitsschwelle liegt im plausiblen Bereich',
    RELHUM_DRY_FROM > 30 && RELHUM_DRY_FROM < 90, String(RELHUM_DRY_FROM));

  add('Attribution nutzt die DWD-Formel für ABGELEITETE Daten',
    /Datenbasis:/.test(ICON_EU_RELHUM_ATTRIBUTION)
      && /bildlich wiedergegeben/.test(ICON_EU_RELHUM_ATTRIBUTION));

  const passed = checks.filter((c) => c.ok).length;
  return { checks, passed, total: checks.length };
}
