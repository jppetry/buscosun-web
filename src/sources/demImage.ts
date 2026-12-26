/**
 * The finished height picture of the temperature layer (`public/dem/`, baked by `scripts/build-dem-image.mjs`).
 *
 * `buildDemImage` (iconD2TempSource.ts) needs 90 Terrarium tiles from s3.amazonaws.com for it, ≈ 5 s on a first visit, and the
 * temperature waited for them. The picture depends on the terrain and the ICON-D2 grid only, so it ships as one file with the
 * same bytes. Any other grid, a missing or unreadable file ⇒ `null`, and the caller builds it from the tiles as before.
 */
import type { ForecastBounds } from './openMeteoForecast';
import { decodeGrayPng } from './grayPng';

/** Terrarium zoom and rows the picture is built with (see `iconD2TempSource.ts`). */
export const DEM_ZOOM = 7;
export const DEM_ROWS = 700;
export const DEM_IMAGE_FILE = '/dem/icon-d2-z7-700.png';
export const demBoundsKey = (b: ForecastBounds): string => `${b.lngMin.toFixed(2)},${b.latMin.toFixed(2)},${b.lngMax.toFixed(2)},${b.latMax.toFixed(2)}`;
/** The ICON-D2 repack grid the file covers. */
export const DEM_IMAGE_KEY = '-3.96,43.16,20.36,58.08';

let running: Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> | null = null;

/** The baked picture as RGBA (R = height, A = 255 — the form `buildDemRgba` returns), started once per page. */
export function loadDemImage(): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> {
  running ??= (async () => {
    const res = await fetch(DEM_IMAGE_FILE);
    if (!res.ok) return null;
    const { width, height, values } = await decodeGrayPng(new Uint8Array(await res.arrayBuffer()));
    if (height !== DEM_ROWS) return null;
    const rgba = new Uint8ClampedArray(values.length * 4);
    for (let i = 0; i < values.length; i++) { rgba[i * 4] = values[i]; rgba[i * 4 + 3] = 255; }
    return { width, height, rgba };
  })().catch(() => null).then((r) => { if (!r) running = null; return r; });
  return running;
}
