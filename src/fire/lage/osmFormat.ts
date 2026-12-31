/**
 * File format of the weekly OpenStreetMap extract for the fire dossier, tab "Lage" (`audit/brand-dossier-lage-forst.md`):
 * hydrants, fire ponds, water tanks, suction points, rescue points and fire stations of Germany, Austria and Switzerland.
 * Shared by the producer (`scripts/fire/osm/fire-osm.mjs`) and the reader (`osmPoints.ts`). Pure.
 *
 * `fire/osm/v1/index.json` names the cells; `fire/osm/v1/<row>_<col>.json` holds one cell of 0.25° × 0.25°.
 * Coordinates are whole numbers of 0.00001° (about 1 m) from the south-west corner of the cell.
 */
export const OSM_PREFIX = 'fire/osm/v1';
export const OSM_CELL_DEG = 0.25;
export const OSM_UNIT = 1e5;

export type WaterKind = 0 | 1 | 2;
/** 0 pond for the fire brigade, 1 water tank, 2 suction point. */
export const WATER_KIND_LABEL: Record<WaterKind, string> = { 0: 'Löschteich', 1: 'Löschwasserbehälter', 2: 'Saugstelle' };

export interface OsmCellFile {
  v: 1;
  /** Hydrants: x, y, x, y … */
  h: number[];
  /** Water for the fire brigade: x, y, kind. */
  w: Array<[number, number, WaterKind]>;
  /** Rescue points: x, y, number on the sign (may be empty). */
  r: Array<[number, number, string]>;
  /** Fire stations: x, y, name (may be empty). */
  s: Array<[number, number, string]>;
}
export interface OsmIndexFile {
  v: 1;
  /** Time of the OpenStreetMap data and of the build, ISO. */
  osmAt: string; builtAt: string;
  cellDeg: number;
  counts: { hydrants: number; water: number; rescue: number; stations: number };
  cells: string[];
}

export type OsmKind = 'hydrant' | 'pond' | 'tank' | 'suction' | 'rescue' | 'station';
export interface OsmPoint { kind: OsmKind; lat: number; lon: number; name: string }

const WATER: Record<WaterKind, OsmKind> = { 0: 'pond', 1: 'tank', 2: 'suction' };

export function cellOf(lat: number, lon: number): { key: string; row: number; col: number; x: number; y: number } {
  // Work in whole units: 50.75 / 0.25 must not land in the cell below because of the binary fraction.
  const la = Math.round(lat * OSM_UNIT), lo = Math.round(lon * OSM_UNIT), n = OSM_CELL_DEG * OSM_UNIT;
  const row = Math.floor(la / n), col = Math.floor(lo / n);
  return { key: `${row}_${col}`, row, col, x: lo - col * n, y: la - row * n };
}

/** Every cell that touches the box. */
export function cellsIn(latMin: number, lonMin: number, latMax: number, lonMax: number): string[] {
  const a = cellOf(latMin, lonMin), b = cellOf(latMax, lonMax), out: string[] = [];
  for (let r = a.row; r <= b.row; r++) for (let c = a.col; c <= b.col; c++) out.push(`${r}_${c}`);
  return out;
}

export function encodeCells(points: readonly OsmPoint[]): Map<string, OsmCellFile> {
  const out = new Map<string, OsmCellFile>();
  const h = new Map<string, Array<[number, number]>>();
  for (const p of points) {
    const c = cellOf(p.lat, p.lon);
    let f = out.get(c.key);
    if (!f) { f = { v: 1, h: [], w: [], r: [], s: [] }; out.set(c.key, f); h.set(c.key, []); }
    if (p.kind === 'hydrant') h.get(c.key)!.push([c.x, c.y]);
    else if (p.kind === 'rescue') f.r.push([c.x, c.y, p.name]);
    else if (p.kind === 'station') f.s.push([c.x, c.y, p.name]);
    else f.w.push([c.x, c.y, p.kind === 'pond' ? 0 : p.kind === 'tank' ? 1 : 2]);
  }
  // Fixed order: the same data gives the same bytes, and the publisher then leaves the file alone.
  const by = (a: readonly [number, number, ...unknown[]], b: readonly [number, number, ...unknown[]]) => a[1] - b[1] || a[0] - b[0] || String(a[2] ?? '').localeCompare(String(b[2] ?? ''), 'de');
  for (const [k, f] of out) { f.h = h.get(k)!.sort(by).flat(); f.w.sort(by); f.r.sort(by); f.s.sort(by); }
  return out;
}

export function decodeCell(key: string, f: OsmCellFile): OsmPoint[] {
  if (f?.v !== 1) throw new Error('fire/osm: unknown version');
  const [row, col] = key.split('_').map(Number), n = OSM_CELL_DEG * OSM_UNIT;
  const at = (x: number, y: number) => ({ lat: (row * n + y) / OSM_UNIT, lon: (col * n + x) / OSM_UNIT });
  const out: OsmPoint[] = [];
  for (let i = 0; i + 1 < f.h.length; i += 2) out.push({ kind: 'hydrant', ...at(f.h[i], f.h[i + 1]), name: '' });
  for (const [x, y, k] of f.w) out.push({ kind: WATER[k], ...at(x, y), name: '' });
  for (const [x, y, t] of f.r) out.push({ kind: 'rescue', ...at(x, y), name: t });
  for (const [x, y, t] of f.s) out.push({ kind: 'station', ...at(x, y), name: t });
  return out;
}

/** Tags of an OpenStreetMap object → what it is for the dossier, or `null`. */
export function kindOf(t: Record<string, unknown>): OsmKind | null {
  const e = t.emergency;
  if (e === 'fire_hydrant') return t['fire_hydrant:type'] === 'pond' ? 'pond' : 'hydrant';
  if (e === 'fire_water_pond') return 'pond';
  if (e === 'water_tank') return 'tank';
  if (e === 'suction_point') return 'suction';
  if (t.highway === 'emergency_access_point') return 'rescue';
  if (t.amenity === 'fire_station') return 'station';
  return null;
}
