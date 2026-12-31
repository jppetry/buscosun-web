/** Hydrants, fire ponds, rescue points and fire stations around a fire, from the weekly extract (`osmFormat.ts`). */
import { dataUrl } from '../../sources/dataBase';
import { OSM_PREFIX, cellsIn, decodeCell, type OsmCellFile, type OsmIndexFile, type OsmPoint } from './osmFormat';

/** `covered: false` = the extract does not reach this country; that is not the same as "nothing there". */
export interface OsmAround { covered: boolean; osmAt: string | null; points: OsmPoint[] }

const COUNTRIES = new Set(['DE', 'AT', 'CH', 'LI']);
async function json<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`fire/osm ${r.status}`);
  return r.json() as Promise<T>;
}
let index: Promise<OsmIndexFile> | null = null;
const loadIndex = () => (index ??= json<OsmIndexFile>(dataUrl(`${OSM_PREFIX}/index.json`)).catch((e) => { index = null; throw e; }));
const cells = new Map<string, Promise<OsmPoint[]>>();
function loadCell(key: string, stamp: string): Promise<OsmPoint[]> {
  let p = cells.get(key);
  if (!p) {
    p = json<OsmCellFile>(`${dataUrl(`${OSM_PREFIX}/${key}.json`)}?v=${encodeURIComponent(stamp)}`).then((f) => decodeCell(key, f));
    p.catch(() => cells.delete(key));
    cells.set(key, p);
  }
  return p;
}

/** Everything in the box [west, south, east, north]. Throws when the files cannot be read. */
export async function osmAround(box: readonly [number, number, number, number], country: string | null): Promise<OsmAround> {
  const ix = await loadIndex(), have = new Set(ix.cells), want = cellsIn(box[1], box[0], box[3], box[2]).filter((k) => have.has(k));
  if (country ? !COUNTRIES.has(country) : !want.length) return { covered: false, osmAt: ix.osmAt, points: [] };
  const all = (await Promise.all(want.map((k) => loadCell(k, ix.builtAt)))).flat();
  return { covered: true, osmAt: ix.osmAt, points: all.filter((p) => p.lon >= box[0] && p.lon <= box[2] && p.lat >= box[1] && p.lat <= box[3]) };
}
