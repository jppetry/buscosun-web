/**
 * Local tool (GM-11, station terrain): the column side of every station that gets a temperature pair, as input for
 * `py/terrain_params.py --stations`. Nothing on the runner, the melt run is not touched.
 *
 *   node scripts/glacier/station-columns.mjs --out <json> [--run <YYYYMMDDHH of the pairs document>]
 *
 * Reads over raw.githubusercontent (origin/main of buscosun-data, as lib/column.mjs does): the newest pairs document
 * `glacier/v1/snowpack/pairs/<run>.json` (or `--run`), `glacier/v1/stn/stations.json` (both sections) plus `obs/v1/stations.json` for the at:/ch:/de: stations, the catalogue
 * of the current build and the atmosphere cube. A station "gets a temperature pair" when a pair of that document
 * carries `ta`. Per station the pair with the smallest |station - glacier median| (`dz`) is taken — as the early look;
 * the column is the one of that glacier (catalogue point), the same the pairs use.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ATMO_RAW_BASE, httpAtmo, openAtmo, refLevel } from './lib/column.mjs';

const UA = 'buscosun-glacier-tools';
const G = `${ATMO_RAW_BASE}/glacier/v1`;
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => a.startsWith('--') ? [a.slice(2), all[i + 1]] : null).filter(Boolean));
if (!args.out) { console.error('--out <json> fehlt'); process.exit(2); }
const get = async (u) => { const r = await fetch(u, { headers: { 'user-agent': UA } }); if (!r.ok) throw new Error(`${u} HTTP ${r.status}`); return r.json(); };
const distKm = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(a)); };

let run = args.run;
if (!run) {
  const ls = await get('https://api.github.com/repos/jppetry/buscosun-data/contents/glacier/v1/snowpack/pairs?ref=main');
  run = ls.map((x) => x.name.replace('.json', '')).filter((n) => /^\d{10}$/.test(n)).sort().at(-1);
}
const doc = await get(`${G}/snowpack/pairs/${run}.json`);
const stDoc = await get(`${G}/stn/stations.json`);
// the at:/ch:/de: stations of the pairs come from obs/v1 (as scripts/glacier/stations.mjs builds the map); the glacier catalogue wins on a shared id
const obsSt = (await get(`${ATMO_RAW_BASE}/obs/v1/stations.json`)).stations;
const stations = new Map([...obsSt, ...stDoc.stations, ...(stDoc.ext?.stations ?? [])].map((s) => [s.id, s]));
const build = (await get(`${G}/index.json`)).static.build;
const cat = new Map((await get(`https://raw.githubusercontent.com/jppetry/buscosun-data/glacier/glacier/v1/static/${build}/catalog.json`)).glaciers.map((g) => [g.id, g]));

const best = new Map();
for (const p of doc.pairs) { if (!p.ta) continue; const o = best.get(p.s); if (!o || Math.abs(p.dz) < Math.abs(o.dz)) best.set(p.s, p); }

const atmo = await openAtmo(httpAtmo());
if (atmo.why) throw new Error(atmo.why);
await atmo.preload([...best.values()].map((p) => cat.get(p.g)).filter(Boolean));
const out = {};
for (const [sid, p] of best) {
  const s = stations.get(sid), g = cat.get(p.g);
  const e = { net: p.net, glacier: p.g, pairZ: p.z, dzMedian: p.dz, pairKm: p.km };
  if (!s) { out[sid] = { ...e, why: 'not in stations.json' }; continue; }
  Object.assign(e, { name: s.name, lat: s.lat, lon: s.lon, elev: s.elev });
  if (!g) { out[sid] = { ...e, why: 'glacier not in catalogue' }; continue; }
  e.glacierZ = g.z;
  const r = await atmo.column(g.lat, g.lon);
  if (r.why) { out[sid] = { ...e, why: 'no column: ' + r.why }; continue; }
  const c = r.col, fr = refLevel(c, 'free');
  Object.assign(e, { colLat: c.cellLat, colLon: c.cellLon, colLowestM: Math.round(c.z[0]), colFreeM: fr ? Math.round(fr.zM) : null,
    aboveLowestM: Math.round(p.z - c.z[0]), aboveFreeM: fr ? Math.round(p.z - fr.zM) : null, stationColKm: +distKm(s.lat, s.lon, c.cellLat, c.cellLon).toFixed(2) });
  out[sid] = e;
}
writeFileSync(resolve(args.out), JSON.stringify({ kind: 'glacier/station-columns', pairsRun: run, cubeRun: atmo.run, build, stationsBuiltAt: stDoc.builtAt, source: 'raw.githubusercontent buscosun-data@main', stations: out }));
console.log(`${Object.keys(out).length} Stationen (Paare ${run}, Würfel ${atmo.run}) -> ${args.out}`);
