/**
 * GeoSphere INCA — der REINE Parser des NetCDF-4/HDF5-Grids (LE2/H3).
 *
 * Herausgelöst aus `geosphereIncaGrid.ts`, damit derselbe Code im Worker
 * (`hdf5Worker.ts`) UND als Hauptthread-Rückfall läuft — Bytes hinein, fertige
 * `Uint8Array`-Frames heraus. DOM-frei (kein `document`/`window`/`fetch`);
 * `precipToU8` stammt aus `RainLayer` wie schon im `radolanWorker`.
 *
 * Format-Eigenheiten (verifiziert 2026-05, Kommentar von dort übernommen):
 *   - NetCDF-4 ⇒ HDF5 ⇒ mit `jsfive` lesbar (kein separater NetCDF-Parser).
 *   - `rr` (12, ny, nx) int16, „precipitation sum" je 15-min-Schritt in
 *     kg m-2 (= mm). jsfive liefert KEINE Variablen-Attribute, daher sind
 *     scale_factor (0.01) und _FillValue (-999) als stabile Produktkonstanten
 *     hartkodiert. mm/h = Rohwert · 0.01 · 4.
 *   - `lat`/`lon` (ny, nx) float32 — Zellkoordinaten (Gitter ist Lambert
 *     EPSG:31287, also nicht achsparallel). Wir entnehmen die 4 Eckzellen und
 *     geben ihre AUSSENKANTEN aus (`cellCentersToEdges`, halbe Zelle) — die
 *     Projektion selbst steht in `geosphereIncaGeo.ts`.
 *   - `leadtime` (12,) in Stunden [0.25 … 3.0].
 *   - Zeile 0 = Süden ⇒ wir flippen für north-up (RainLayer-Konvention).
 */

import { File as H5File } from 'jsfive';
import { precipToU8, type QuadCorners } from '../scalar/RainLayer';
import { cellCentersToEdges } from './geosphereIncaGeo';

export const RR_SCALE = 0.01; // kg m-2 pro int16-Zähler (jsfive liest die Attribute nicht)
export const RR_FILL = -999;
export const PER_STEP_TO_MMH = 4; // 15-min-Summe → mm/h

export interface IncaParsedFrame {
  /** Vorlaufzeit in Stunden (0.25 … 3.0). */
  leadHours: number;
  /** Kompaktes Werte-Grid (1 Byte/Zelle, north-up) für RainLayer.setFrame. */
  values: Uint8Array;
  /** Phase HD-3: zweite Quantisierung derselben Raten (nur mit `secondary`). */
  values2?: Uint8Array;
  width: number;
  height: number;
}

export interface IncaParsed {
  frames: IncaParsedFrame[];
  corners: QuadCorners;
}

/**
 * Parst die NetCDF-Bytes eines INCA-Laufs. Liefert 0 Frames, wenn die API einen
 * leeren Lauf schickt (V-RL-2) — die Entscheidung „Fehler oder Rückfall" trifft
 * der Aufrufer (`geosphereIncaGrid.ts`), nicht der Parser.
 */
/** Phase HD-3: optional second quantisation of the same rates (`values2`) — without it byte-identical. */
export function parseIncaNetcdf(buf: ArrayBuffer, opts: { secondary?: (mmph: number) => number } = {}): IncaParsed {
  const f = new H5File(buf, 'inca.nc');
  const rr = f.get('rr') as { shape: number[]; value: ArrayLike<number> };
  const [nt, ny, nx] = rr.shape;
  const v = rr.value;
  const lead = (f.get('leadtime') as { value: ArrayLike<number> }).value;
  const lat = (f.get('lat') as { value: ArrayLike<number> }).value;
  const lon = (f.get('lon') as { value: ArrayLike<number> }).value;

  const at = (r: number, c: number) => r * nx + c;
  // north-up Ecken [NW, NE, SE, SW]; Datenzeile 0 = Süden ⇒ Nord = Zeile ny-1.
  // `lat`/`lon` sind ZELLMITTELPUNKTE. Ausgegeben werden die AUSSENKANTEN des
  // Gitters (je halbe Zelle nach außen, in Lambert gerechnet) — dieselbe
  // Konvention wie RADOLAN und rzc. Nur so meinen Kartenraster, Komposit und
  // Punktabfrage dieselbe Zelle; vorher wichen sie um eine halbe Zelle ab
  // (RP2, s. `audit/radar-punktverortung.md` §11).
  const centers: QuadCorners = [
    [lon[at(ny - 1, 0)], lat[at(ny - 1, 0)]],
    [lon[at(ny - 1, nx - 1)], lat[at(ny - 1, nx - 1)]],
    [lon[at(0, nx - 1)], lat[at(0, nx - 1)]],
    [lon[at(0, 0)], lat[at(0, 0)]],
  ];
  const corners: QuadCorners = cellCentersToEdges(centers, nx, ny);

  const frames: IncaParsedFrame[] = [];
  for (let t = 0; t < nt; t++) {
    const base = t * ny * nx;
    const values = new Uint8Array(nx * ny);
    const values2 = opts.secondary ? new Uint8Array(nx * ny) : undefined;
    for (let r = 0; r < ny; r++) {
      const dstRow = (ny - 1 - r) * nx; // Süd→Nord flippen
      const srcRow = base + r * nx;
      for (let c = 0; c < nx; c++) {
        const raw = v[srcRow + c];
        const mmph = raw === RR_FILL ? NaN : raw * RR_SCALE * PER_STEP_TO_MMH;
        values[dstRow + c] = precipToU8(mmph);
        if (values2) values2[dstRow + c] = opts.secondary!(mmph);
      }
    }
    frames.push({ leadHours: lead[t], values, width: nx, height: ny, ...(values2 ? { values2 } : {}) });
  }
  return { frames, corners };
}

/**
 * Kind of precipitation of the run (parameter `pt`, HD rain radar): one byte n, n bytes lead time in steps of 15 min, then n pictures,
 * one byte per cell, north-up like the rate frames — 1 rain, 3 freezing rain, 5 snow, 7 rain and snow, 255 none. The server leaves
 * out steps that have passed, hence the lead times. Null when the file does not carry the parameter.
 */
export function incaKindPlane(buf: ArrayBuffer): Uint8Array | null {
  const f = new H5File(buf, 'inca.nc') as unknown as { keys: string[]; get(p: string): { shape: number[]; value: ArrayLike<number> } };
  if (!f.keys.includes('pt')) return null;
  const pt = f.get('pt'), [nt, ny, nx] = pt.shape, v = pt.value, lead = f.get('leadtime').value, out = new Uint8Array(1 + nt + nt * ny * nx);
  out[0] = nt;
  for (let t = 0; t < nt; t++) out[1 + t] = Math.round(lead[t] * 4);
  for (let t = 0; t < nt; t++) for (let r = 0; r < ny; r++) for (let c = 0, a = (t * ny + r) * nx, b = 1 + nt + (t * ny + ny - 1 - r) * nx; c < nx; c++) { const q = v[a + c]; out[b + c] = q > 0 && q < 255 ? q : 255; }
  return out;
}
