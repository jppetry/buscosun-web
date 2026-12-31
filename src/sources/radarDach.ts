/**
 * HD rain radar (`audit/hd-regenradar.md`) — contract of the ONE radar picture for Germany, Austria and Switzerland with the kind
 * of precipitation, written by the radar mirror every 5 minutes (`scripts/radar-mirror/radar-dach.mjs`) and read by the page
 * `/regenradar` (`src/nowcast/hd/`). One file for producer, client and `verify:hd-radar`. DOM-free, no imports.
 *
 *   radar/img/v1/dach/latest/meta.json       pointer: newest slot, frames, movement, snow line, hail, sources (below)
 *   radar/img/v1/dach/<YYYYMMDDTHHMM>/a.png  the slot itself, measured (Austria: INCA)
 *   radar/img/v1/dach/<YYYYMMDDTHHMM>/f<min>.png   forecast +10 … +120 min (only kept for the two newest slots)
 *
 * Every picture is grey + alpha, 8 bit: channel 1 = rate on the log scale of the radar (`precipToU8Log`, 0 = dry), channel 2 =
 * share of snow x 255 in steps of 17 (0 rain … 255 snow; only set near precipitation).
 * Grid: Mercator, row 0 = north, one cell ≈ 850 m. World coordinates of the page are cells of this grid.
 */

/** Log scale of the radar pictures — the numbers of `scalar/RainLayer.ts` (`verify:hd-radar` compares them), repeated here so that
 *  the page does not load the rain layer of the big map. */
export const PRECIP_LOG_MIN = 0.06, PRECIP_LOG_MAX = 200, PRECIP_LOG_STEPS = 254;

export const DACH_LON0 = 5.6, DACH_LON1 = 17.4, DACH_LAT0 = 45.6, DACH_LAT1 = 55.2;
export const DACH_W = 900, DACH_H = 1154;
const D = Math.PI / 180;
export const mercY = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (lat * D) / 2));
export const DACH_MT = mercY(DACH_LAT1), DACH_MB = mercY(DACH_LAT0);

/** lon/lat → position in cells (0 = outer edge, cell centres at n + 0,5). */
export const dachX = (lon: number): number => ((lon - DACH_LON0) / (DACH_LON1 - DACH_LON0)) * DACH_W;
export const dachY = (lat: number): number => ((DACH_MT - mercY(lat)) / (DACH_MT - DACH_MB)) * DACH_H;
export const dachLon = (x: number): number => DACH_LON0 + (x / DACH_W) * (DACH_LON1 - DACH_LON0);
export const dachLat = (y: number): number => (2 * Math.atan(Math.exp(DACH_MT - (y / DACH_H) * (DACH_MT - DACH_MB))) - Math.PI / 2) / D;
/** Kilometres per cell at row y. */
export const dachKm = (y: number): number => ((DACH_LON1 - DACH_LON0) / DACH_W) * 111.32 * Math.cos(dachLat(y) * D);

export const DACH_LOG_SPAN = Math.log(PRECIP_LOG_MAX / PRECIP_LOG_MIN);
/** Byte of the rate channel → mm/h, also between two steps (interpolated bytes). */
export const dachMm = (b: number): number => (b < 0.5 ? 0 : PRECIP_LOG_MIN * Math.exp((DACH_LOG_SPAN * (Math.min(255, b) - 1)) / PRECIP_LOG_STEPS));

/** Forecast pictures and spacing of the measured ones, minutes. */
export const DACH_LEADS: readonly number[] = Object.freeze(Array.from({ length: 12 }, (_, i) => (i + 1) * 10));
export const DACH_PAST_MIN = 120, DACH_STEP_MIN = 10;
/** Measured slots kept (every 5 min, 2 h and the slot itself). */
export const DACH_KEEP = 25;
/** Slots whose forecast is kept: a page that read the pointer just before the new one still finds its pictures. */
export const DACH_KEEP_FORECAST = 2;
export const DACH_DIR = 'radar/img/v1/dach';
export const DACH_META = `${DACH_DIR}/latest/meta.json`;
export const DACH_ANALYSIS = 'a.png';
export const dachForecastFile = (lead: number): string => `f${String(lead).padStart(3, '0')}.png`;
export const dachPath = (stamp: string, file: string): string => `${DACH_DIR}/${stamp}/${file}`;

export const dachStampMs = (s: string): number => {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)$/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
};
export const dachStamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 13);
/** Stamp of the German 250-m tiles for a time (`radar/img/v1/rv-past/<YYMMDDHHMM>/`). */
export const dachRvStamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(2, 12);

/** Where the kind of precipitation came from: measured by the radars, given by INCA, or worked out from height and snow line. */
export type DachKind = 'measured' | 'inca' | 'height';
/** One hail cell: column, row, 1 = hail / 2 = large hail. */
export type DachHail = readonly [number, number, 1 | 2];
export interface DachFlow { x0: number; y0: number; step: number; nx: number; ny: number; /** cells per 10 min */ vx: number[]; vy: number[] }
export interface DachSnowLine { nx: number; ny: number; /** metres, nodes spread over the whole grid */ v: number[]; measured: number }
export interface DachMeta {
  schema: 1;
  stamp: string;
  validAtMs: number;
  madeAtMs: number;
  /** measured slots there are, ascending, the newest = `stamp` */
  past: string[];
  /** forecast minutes of `stamp` */
  leads: number[];
  flow: DachFlow;
  snowLine: DachSnowLine | null;
  /** hail cells by slot (slots without hail are missing) */
  hail: Record<string, DachHail[]>;
  src: {
    /** `classAt`: slot of the DWD's class picture used for the kind, null = worked out from the height */
    de: { kind: DachKind; classAt: string | null };
    at: { kind: DachKind; run: string | null };
    ch: { kind: DachKind; slot: string | null };
  };
}

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const nums = (x: unknown, n: number): x is number[] => Array.isArray(x) && x.length === n && x.every(num);
const KINDS: readonly unknown[] = ['measured', 'inca', 'height'];

/** Checks the pointer; null = unreadable (the page then keeps the former view). */
export function parseDachMeta(j: unknown): DachMeta | null {
  const m = j as DachMeta | null;
  if (!m || m.schema !== 1 || typeof m.stamp !== 'string' || !(dachStampMs(m.stamp) === m.validAtMs) || !num(m.madeAtMs)) return null;
  if (!Array.isArray(m.past) || !m.past.length || m.past[m.past.length - 1] !== m.stamp) return null;
  if (!m.past.every((s, i) => Number.isFinite(dachStampMs(s)) && (!i || dachStampMs(s) > dachStampMs(m.past[i - 1])))) return null;
  if (!Array.isArray(m.leads) || !m.leads.every((l, i) => num(l) && l > 0 && (!i || l > m.leads[i - 1]))) return null;
  const f = m.flow;
  if (!f || ![f.x0, f.y0, f.step, f.nx, f.ny].every(num) || f.nx < 2 || f.ny < 2 || f.step <= 0 || !nums(f.vx, f.nx * f.ny) || !nums(f.vy, f.nx * f.ny)) return null;
  const s = m.snowLine;
  if (s !== null && (!s || s.nx < 2 || s.ny < 2 || !nums(s.v, s.nx * s.ny))) return null;
  if (!m.hail || typeof m.hail !== 'object' || !Object.values(m.hail).every((a) => Array.isArray(a) && a.every((c) => nums(c, 3)))) return null;
  if (!m.src || ![m.src.de, m.src.at, m.src.ch].every((q) => q && KINDS.includes(q.kind))) return null;
  return m;
}

/** Bilinear value of a node grid spread over the whole picture (snow line). */
export function dachNode(g: { nx: number; ny: number; v: readonly number[] }, x: number, y: number): number {
  const u = Math.max(0, Math.min(g.nx - 1.001, (x / DACH_W) * (g.nx - 1))), v = Math.max(0, Math.min(g.ny - 1.001, (y / DACH_H) * (g.ny - 1)));
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.nx + i;
  return (g.v[k] * (1 - a) + g.v[k + 1] * a) * (1 - b) + (g.v[k + g.nx] * (1 - a) + g.v[k + g.nx + 1] * a) * b;
}
/** Movement at a point, cells per 10 min. */
export function dachFlowAt(f: DachFlow, x: number, y: number): [number, number] {
  const u = Math.max(0, Math.min(f.nx - 1.001, (x - f.x0) / f.step)), v = Math.max(0, Math.min(f.ny - 1.001, (y - f.y0) / f.step));
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * f.nx + i;
  const g = (q: readonly number[]) => (q[k] * (1 - a) + q[k + 1] * a) * (1 - b) + (q[k + f.nx] * (1 - a) + q[k + f.nx + 1] * a) * b;
  return [g(f.vx), g(f.vy)];
}
