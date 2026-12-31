// fire-osm — hydrants, fire ponds, suction points, rescue points and fire stations for the fire dossier (tab "Lage").
//
//   node … scripts/fire/osm/fire-osm.mjs --in=<points.geojsonseq> --out=<tree> --osm-at=<ISO time of the OSM data>
//
// Input: the GeoJSON sequence that `osmium export` writes from a tag-filtered Geofabrik extract (workflow fire-osm.yml in
// buscosun-pipeline). Output: `<tree>/fire/osm/v1/<row>_<col>.json` and `index.json`, format in `src/fire/lage/osmFormat.ts`.
// The tree may hold the files of the last run: a run that lost a third of the hydrants or more stops with an error and
// leaves the old files in place (a cut-off download must not empty the map).
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { encodeCells, kindOf, OSM_CELL_DEG, OSM_PREFIX } from '../../../src/fire/lage/osmFormat.ts';

const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const input = arg('in'), out = arg('out'), osmAt = arg('osm-at'), minHydrants = Number(arg('min-hydrants', '100000'));
if (!input || !out || !osmAt || Number.isNaN(Date.parse(osmAt))) { console.error('usage: fire-osm --in=<geojsonseq> --out=<tree> --osm-at=<ISO>'); process.exit(2); }

/** Centre of the outer line of any geometry — a pond or a station is one point here. */
function centre(g) {
  if (g.type === 'Point') return g.coordinates;
  const c = g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'LineString' ? g.coordinates : null;
  if (!c?.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of c) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [(w + e) / 2, (s + n) / 2];
}
const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
/** No longer there, or closed to everybody. */
const gone = (t) => t.disused === 'yes' || t.abandoned === 'yes' || t['disused:emergency'] || t.operational_status === 'broken' || t.operational_status === 'closed';

const points = [], seen = new Set();
for await (const raw of createInterface({ input: createReadStream(input), crlfDelay: Infinity })) {
  const line = raw.replace(/^\u001e/, '').trim();
  if (!line) continue;
  const f = JSON.parse(line), t = f.properties ?? {}, kind = kindOf(t);
  if (!kind || gone(t)) continue;
  const c = centre(f.geometry);
  if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
  const name = kind === 'rescue' ? text(t.ref ?? t.name) : kind === 'station' ? text(t.name) : '';
  // A closed way comes twice from the export (line and area); two nodes on one spot are one hydrant.
  const id = `${kind}|${c[0].toFixed(5)}|${c[1].toFixed(5)}`;
  if (seen.has(id)) continue;
  seen.add(id);
  points.push({ kind, lat: c[1], lon: c[0], name });
}

const n = (...k) => points.filter((p) => k.includes(p.kind)).length;
const counts = { hydrants: n('hydrant'), water: n('pond', 'tank', 'suction'), rescue: n('rescue'), stations: n('station') };
const dir = join(out, OSM_PREFIX), idx = join(dir, 'index.json');
const before = existsSync(idx) ? JSON.parse(readFileSync(idx, 'utf8')).counts : null;
if (counts.hydrants < minHydrants) throw new Error(`only ${counts.hydrants} hydrants (at least ${minHydrants})`);
for (const k of Object.keys(counts)) if (before && counts[k] < before[k] * 0.67) throw new Error(`${k}: ${counts[k]} instead of ${before[k]} last time`);

const cells = encodeCells(points);
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (/^-?\d+_-?\d+\.json$/.test(f) && !cells.has(f.slice(0, -5))) rmSync(join(dir, f));
let bytes = 0, biggest = 0;
for (const [k, f] of cells) { const s = JSON.stringify(f); bytes += s.length; biggest = Math.max(biggest, s.length); writeFileSync(join(dir, `${k}.json`), s); }
writeFileSync(idx, JSON.stringify({ v: 1, osmAt: new Date(osmAt).toISOString(), builtAt: new Date().toISOString(), cellDeg: OSM_CELL_DEG, counts, cells: [...cells.keys()].sort() }));
console.log(JSON.stringify({ counts, cells: cells.size, kb: Math.round(bytes / 1024), biggestKb: Math.round(biggest / 1024) }));
