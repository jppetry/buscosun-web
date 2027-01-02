/**
 * Stargazing — the night files of the map (`sky/v1/`), written by `scripts/stars/build-night.mjs`. One file per night: the chance in full
 * percent, one byte per 0.1° cell and time step, 255 = no value. `index.json` names the runs, newest first.
 */
import { DATA_BASE } from '../sources/dataBase';
import { packBytes, readBytes } from './snGrid';
import { snCell } from './snChance';
import type { SnStep } from './snNight';

export const SKY_DIR = 'sky/v1';
/** Nodes of the 0.1° grid, from the south-west. */
export const SKY_GRID = { lat0: 45.5, lon0: 5.5, deg: 0.1, rows: 101, cols: 121 } as const;
export const SKY_MISSING = 255;
/** Older than this the map shows town light only. */
export const SKY_MAX_AGE_H = 12;

/** `about` = number of the first step from the three-hourly part */
export interface SkyNightEntry { date: string; file: string; steps: number[]; about: number }
export interface SkyRun { run: string; runAt: string; nights: SkyNightEntry[] }
export interface SkyIndex { schema: 1; updatedAt: string; runs: SkyRun[] }
export interface SkyNight { steps: number; p: Uint8Array }

export async function packNight(chance: Float32Array[]): Promise<Uint8Array> {
  const n = SKY_GRID.rows * SKY_GRID.cols, all = new Uint8Array(chance.length * n);
  chance.forEach((c, t) => {
    if (c.length !== n) throw new Error(`Nachtdatei: ${c.length} Zellen statt ${n}`);
    c.forEach((v, i) => { all[t * n + i] = Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 100) : SKY_MISSING; });
  });
  return packBytes('SKYN', chance.length, SKY_GRID.rows, SKY_GRID.cols, all);
}
export async function readNight(file: Uint8Array): Promise<SkyNight> {
  const { steps, data } = await readBytes('SKYN', SKY_GRID.rows, SKY_GRID.cols, file);
  return { steps, p: data };
}

export function parseSkyIndex(x: unknown): SkyIndex | null {
  const j = x as SkyIndex | null;
  const fine = (r: SkyRun) => /^\d{12}$/.test(r?.run) && Number.isFinite(Date.parse(r.runAt)) && Array.isArray(r.nights) && r.nights.every((n) => /^\d{4}-\d\d-\d\d$/.test(n?.date) && /^n\d\.bin$/.test(n.file) && Number.isInteger(n.about) && Array.isArray(n.steps) && n.steps.every((t, i) => Number.isFinite(t) && (!i || t > n.steps[i - 1])));
  return j?.schema === 1 && Array.isArray(j.runs) && j.runs.length > 0 && j.runs.every(fine) ? j : null;
}
export const skyStale = (r: Pick<SkyRun, 'runAt'>, nowMs: number): boolean => nowMs - Date.parse(r.runAt) > SKY_MAX_AGE_H * 3_600_000;
export function nightEntry(x: SkyIndex, date: string): { run: SkyRun; night: SkyNightEntry } | null {
  const run = x.runs[0], night = run.nights.find((n) => n.date === date);
  return night ? { run, night } : null;
}
/** The steps of the cell the cube is read at (`snCell`), so both always agree; `null` outside the grid. */
export function stepsAt(f: SkyNight, e: SkyNightEntry, lat: number, lon: number): SnStep[] | null {
  const at = snCell(lat, lon);
  if (!at) return null;
  const r = Math.round((at.lat - SKY_GRID.lat0) / SKY_GRID.deg), c = Math.round((at.lon - SKY_GRID.lon0) / SKY_GRID.deg);
  if (!(r >= 0 && c >= 0 && r < SKY_GRID.rows && c < SKY_GRID.cols)) return null;
  return e.steps.slice(0, f.steps).map((ms, t) => { const v = f.p[(t * SKY_GRID.rows + r) * SKY_GRID.cols + c]; return { ms, p: v === SKY_MISSING ? null : v / 100, about: t >= e.about }; });
}

const get = async (path: string) => { const r = await fetch(`${DATA_BASE}/${SKY_DIR}/${path}`, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r; };
export async function loadSkyIndex(): Promise<SkyIndex> {
  const x = parseSkyIndex(await (await get('index.json')).json());
  if (!x) throw new Error('sky/v1/index.json: unlesbar');
  return x;
}
const nights = new Map<string, Promise<SkyNight>>();
/** One file per night, kept; a failure is not remembered. */
export function loadSkyNight(run: SkyRun, e: SkyNightEntry): Promise<SkyNight> {
  const key = `${run.run}/${e.file}`, old = nights.get(key);
  if (old) return old;
  const p = get(key).then(async (r) => {
    const f = await readNight(new Uint8Array(await r.arrayBuffer()));
    if (f.steps !== e.steps.length) throw new Error(`${key}: ${f.steps} statt ${e.steps.length} Stufen`);
    return f;
  });
  nights.set(key, p);
  p.catch(() => nights.delete(key));
  return p;
}
