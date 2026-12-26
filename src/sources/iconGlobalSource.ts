/**
 * DWD ICON global — nur noch der Nearest-Cell-Index des icosahedralen Gitters (~2,95 M Zellen), den `aiconSource` sich
 * leiht (AICON nutzt dasselbe Gitter und dieselbe Zellordnung, publiziert aber keine eigenen Koordinaten). ICON global
 * selbst steht seit Dezember 2026 nicht mehr in der Modellwahl.
 *
 * Da das Gitter GLOBAL ist, wird der Index über einen **DACH-bbox-Vorfilter** gebaut (nur Zellen nahe DACH statt aller
 * 2,9 M), sonst wäre der Scan unnötig teuer.
 */

import { fetchDecompressedCached } from './iconD2Precip';
import { decodeGrib2, type GribField } from './gribDecode';
import type { ForecastBounds } from './openMeteoForecast';

const EU_BASE = '/_dwd_opendata/weather/nwp/icon/grib';

const EU_BOUNDS: ForecastBounds = { lngMin: 5.5, lngMax: 17.5, latMin: 45.5, latMax: 55.5 };

function pad2(n: number) { return String(n).padStart(2, '0'); }
function pad3(n: number) { return String(n).padStart(3, '0'); }

/** Single-Level-URL (Parameter GROSS im Dateinamen, Verzeichnis klein). */
function singleUrl(run: string, step: number, param: string): string {
  const hh = run.slice(8, 10);
  const name = `icon_global_icosahedral_single-level_${run}_${pad3(step)}_${param}.grib2.bz2`;
  return `${EU_BASE}/${hh}/${param.toLowerCase()}/${name}`;
}
function invariantUrl(run: string, param: 'CLAT' | 'CLON'): string {
  const hh = run.slice(8, 10);
  const name = `icon_global_icosahedral_time-invariant_${run}_${param}.grib2.bz2`;
  return `${EU_BASE}/${hh}/${param.toLowerCase()}/${name}`;
}

const RUN_TTL_MS = 3 * 60 * 1000;
let runCache: { run: string; runAt: Date; at: number } | null = null;

async function headOk(url: string, signal?: AbortSignal): Promise<boolean> {
  try { return (await fetch(url, { method: 'HEAD', signal })).ok; } catch { return false; }
}

/** Jüngsten publizierten Lauf finden (ICON global läuft alle 6 h; HEAD auf T_2M). */
async function resolveRun(signal?: AbortSignal): Promise<{ run: string; runAt: Date }> {
  if (runCache && Date.now() - runCache.at < RUN_TTL_MS) return runCache;
  const now = new Date();
  now.setUTCMinutes(0, 0, 0);
  now.setUTCHours(now.getUTCHours() - (now.getUTCHours() % 6));
  for (let back = 0; back < 6; back++) {
    if (signal?.aborted) throw new Error('aborted');
    const cand = new Date(now.getTime() - back * 6 * 3600_000);
    const run = `${cand.getUTCFullYear()}${pad2(cand.getUTCMonth() + 1)}${pad2(cand.getUTCDate())}${pad2(cand.getUTCHours())}`;
    if (await headOk(singleUrl(run, 0, 'T_2M'), signal)) {
      runCache = { run, runAt: cand, at: Date.now() };
      return runCache;
    }
  }
  throw new Error('ICON global: kein publizierter Lauf gefunden');
}

// --- clat/clon → Nearest-Cell-Index über DACH-bbox-Kandidaten (gecacht) --------

interface CellCoords { lat: Float32Array; lon: Float32Array; n: number; }
let coordsPromise: Promise<CellCoords> | null = null;

function normLon(lon: number): number { return lon > 180 ? lon - 360 : lon; }

async function invariant(run: string, param: 'CLAT' | 'CLON', signal?: AbortSignal): Promise<GribField> {
  const raw = await fetchDecompressedCached(invariantUrl(run, param), signal);
  return decodeGrib2(raw);
}

function getCellCoords(run: string, signal?: AbortSignal): Promise<CellCoords> {
  if (!coordsPromise) {
    coordsPromise = (async () => {
      const [clat, clon] = await Promise.all([invariant(run, 'CLAT', signal), invariant(run, 'CLON', signal)]);
      const lon = new Float32Array(clon.values.length);
      for (let i = 0; i < lon.length; i++) lon[i] = normLon(clon.values[i]);
      return { lat: clat.values, lon, n: clat.ni };
    })().catch((e) => { coordsPromise = null; throw e; });
  }
  return coordsPromise;
}

/**
 * Nearest-Cell-Index je Ausgabepunkt. Da das Gitter global ist, werden zuerst
 * die Zellen im DACH-bbox (+2° Rand) als Kandidaten gesammelt und nur über diese
 * gescannt (statt über alle ~2,9 M Zellen).
 */
function nearestIndex(coords: CellCoords, lats: number[], lngs: number[]): Int32Array {
  const { lat, lon, n } = coords;
  const latLo = EU_BOUNDS.latMin - 2, latHi = EU_BOUNDS.latMax + 2;
  const lonLo = EU_BOUNDS.lngMin - 2, lonHi = EU_BOUNDS.lngMax + 2;
  const cand: number[] = [];
  for (let i = 0; i < n; i++) {
    if (lat[i] >= latLo && lat[i] <= latHi && lon[i] >= lonLo && lon[i] <= lonHi) cand.push(i);
  }
  const out = new Int32Array(lats.length);
  for (let p = 0; p < lats.length; p++) {
    const la = lats[p], lo = lngs[p];
    let best = -1, bestD = Infinity;
    for (const i of cand) {
      const dLa = lat[i] - la, dLo = lon[i] - lo;
      const d = dLa * dLa + dLo * dLo;
      if (d < bestD) { bestD = d; best = i; }
    }
    out[p] = best;
  }
  return out;
}

/**
 * Nearest-Cell-Index über das ICON-global-Gitter (clat/clon) für ein Ausgabe-
 * Gitter. Öffentlich, weil DWD-AICON dasselbe icosahedrale Gitter (2,95 M Zellen,
 * identische Zellordnung) nutzt, aber keine eigenen clat/clon publiziert — der
 * AICON-Adapter leiht sich die Koordinaten hier. Das Gitter ist zeitinvariant,
 * daher genügt der jüngste ICON-global-Lauf.
 */
export async function iconGlobalNearestIndex(lats: number[], lngs: number[], signal?: AbortSignal): Promise<Int32Array> {
  const { run } = await resolveRun(signal);
  const coords = await getCellCoords(run, signal);
  return nearestIndex(coords, lats, lngs);
}
