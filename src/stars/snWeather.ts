/**
 * Stargazing — the weather of one place. Two readers: the chance of a clear sky and the cloud of three heights straight from the point cube
 * (same cell and functions as the map, `snCube.ts`), and temperature, dew point and wind from buscosun Fusion. Neither has a substitute: what
 * cannot be read is missing.
 */
import { decodeCubeChunk, type CubeChunk, type TierId } from '../point/cubeFormat';
import { cubeAddress, loadPointIndex, planesForChunkHeader } from '../point/client/cubePoint';
import { httpStore, type PointStore } from '../point/client/store';
import { SN_PLANES, snCell } from './snChance';
import { cubeValues, snAxis, snStepOf, tierRunMs } from './snCube';
import type { SnStep } from './snNight';

const H = 3_600_000, KEEP_MS = 10 * 60_000;
/** Cloud cover of the three heights in % */
export interface SnLayers { ms: number; lo: number | null; mi: number | null; hi: number | null }
export interface SnChanceLoad { steps: SnStep[]; layers: SnLayers[]; runMs: number; runs: Partial<Record<TierId, string>> }

/** In the browser the store of the point forecast, so nothing is loaded twice. */
const store = async (): Promise<PointStore> => (typeof window === 'undefined' ? httpStore({ timeoutMs: 20_000 }) : (await import('../pointForecast/cubeSource')).defaultCubeIo().store);

async function readChance(lat: number, lon: number): Promise<SnChanceLoad> {
  const at = snCell(lat, lon);
  if (!at) throw new Error('Punkt außerhalb der Vorhersage');
  const s = await store(), index = await loadPointIndex(s);
  if (!index) throw new Error('Punkt-Cube nicht lesbar');
  const runMs = tierRunMs(index, 't1');
  if (!Number.isFinite(runMs)) throw new Error('kein stündlicher Lauf');
  // six days cover five nights from any hour of the day
  const axis = snAxis(index, runMs, runMs + 6 * 24 * H), parts = new Map<TierId, { chunk: CubeChunk; planes: NonNullable<ReturnType<typeof planesForChunkHeader>>; iy: number; ix: number }>();
  await Promise.all([...new Set(axis.map((a) => a.tier))].map(async (tier) => {
    const a = cubeAddress(index, tier, at.lat, at.lon);
    if (!a.ok) return;
    const bytes = await s.bytes(a.addr.path), planes = bytes && planesForChunkHeader(bytes);
    if (bytes && planes) parts.set(tier, { chunk: await decodeCubeChunk(bytes, { planes, wanted: SN_PLANES }), planes, ...a.addr.cell });
  }));
  if (!parts.size) throw new Error('Vorhersage nicht lesbar');
  const steps: SnStep[] = [], layers: SnLayers[] = [];
  for (const a of axis) {
    const p = parts.get(a.tier), v = p ? cubeValues(p.chunk, p.planes, a.it, p.iy, p.ix) : {};
    steps.push(snStepOf(v, runMs, a));
    layers.push({ ms: a.ms, lo: v.clcl ?? null, mi: v.clcm ?? null, hi: v.clch ?? null });
  }
  return { steps, layers, runMs, runs: Object.fromEntries((['t1', 't2', 't3'] as const).map((t) => [t, index.latestByTier[t]?.run])) };
}

export interface SnAir { ms: number; t: number | null; td: number | null; wind: number | null; gust: number | null }
type FusionStep = { validAtMs: number; vars?: Record<string, { mean?: number | null } | undefined> };
/** °C and m/s of the steps of buscosun Fusion. */
export function airOfSteps(steps: readonly FusionStep[] | null | undefined): SnAir[] {
  const n = (x: number | null | undefined) => (x != null && Number.isFinite(x) ? x : null);
  return (steps ?? []).filter((s) => Number.isFinite(s?.validAtMs)).map((s) => ({ ms: s.validAtMs, t: n(s.vars?.t2m?.mean), td: n(s.vars?.td2m?.mean), wind: n(s.vars?.wind?.mean), gust: n(s.vars?.gust?.mean) }));
}
async function readAir(lat: number, lon: number, country: 'DE' | 'AT' | 'CH'): Promise<SnAir[]> {
  const [{ getPointForecast }, { fusionPathFor }] = await Promise.all([import('../pointForecast/pointForecast'), import('../pointForecast/fusionForecast'), import('../pointForecast/cubeSource')]);
  if (fusionPathFor('stars', window.location?.search ?? '') !== 'cube') throw new Error('buscosun Fusion ausgeschaltet');
  const fc = await getPointForecast({ lat, lng: lon, country, hours: 138, pointSource: 'cube', includeRadarNowcast: false });
  const air = airOfSteps((fc.cube as { v2?: { axis?: { steps?: FusionStep[] } } } | undefined)?.v2?.axis?.steps);
  if (!air.length) throw new Error('keine Werte von buscosun Fusion');
  return air;
}

/** Answers are kept for ten minutes, failures are not. */
function kept<T>(read: (...a: [number, number, 'DE' | 'AT' | 'CH']) => Promise<T>) {
  const m = new Map<string, { at: number; p: Promise<T> }>();
  return (lat: number, lon: number, cc: 'DE' | 'AT' | 'CH' = 'DE'): Promise<T> => {
    const key = `${lat.toFixed(3)},${lon.toFixed(3)},${cc}`, old = m.get(key);
    if (old && Date.now() - old.at < KEEP_MS) return old.p;
    const p = read(lat, lon, cc);
    m.set(key, { at: Date.now(), p });
    p.catch(() => m.delete(key));
    if (m.size > 60) m.delete(m.keys().next().value as string);
    return p;
  };
}
export const loadChance = kept(readChance);
export const loadAir = kept(readAir);

/** Value of a series at a moment, between its steps; `null` where a neighbour is missing or more than six hours away. */
export function between<T extends { ms: number }>(list: readonly T[], ms: number, pick: (x: T) => number | null): number | null {
  const i = list.findIndex((x) => x.ms >= ms);
  if (i < 0) return null;
  const b = list[i], a = b.ms === ms ? b : list[i - 1];
  if (!a || b.ms - a.ms > 6 * H) return null;
  const x = pick(a), y = pick(b);
  return x == null || y == null ? null : a === b ? y : x + (y - x) * (ms - a.ms) / (b.ms - a.ms);
}
