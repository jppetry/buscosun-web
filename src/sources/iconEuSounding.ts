/**
 * Form eines Vertikalprofils am Punkt (Emagramm, 3D-Säule) und die Standardatmosphäre dazu. Das Profil selbst liefert
 * `atmosphere/atmoSounding` aus dem Höhen-Cube (ICON-D2); der frühere ICON-EU-Abruf (≈ 40 Dateien je Punkt) ist mit den
 * alten DWD-Verzeichnissen entfallen (404 seit Dezember 2026).
 */

export interface SoundingLevel {
  pressureHpa: number;
  /** Geometrische Höhe (m ü. NN), hypsometrisch ab Terrain-Anker integriert. */
  heightM: number;
  tempC: number;
  dewC: number;
  /** Wind-Komponenten (m/s). */
  windU: number;
  windV: number;
}

export interface SoundingProfile {
  lat: number;
  lon: number;
  runAt: Date;
  validAt: Date;
  /** Terrain-Höhe am Punkt (m ü. NN), Anker der Höhenintegration. */
  surfaceM: number;
  surfacePressureHpa: number;
  /** Niveaus Boden→oben (Druck absteigend). */
  levels: SoundingLevel[];
  /** Herkunft für die Quellzeile (Höhen-Cube), gesetzt von `atmosphere/atmoSounding`. */
  source?: { label: string; detail: string };
}

/** Bodendruck (hPa) aus Höhe (m) — Standardatmosphäre (Fallback). */
export function pressureFromAltitude(altM: number): number {
  return 1013.25 * Math.pow(1 - 2.25577e-5 * altM, 5.25588);
}
