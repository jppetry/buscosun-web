/**
 * Input of the relief pictures: node … export-points.mjs <dir>   (Node flags as for generate-seo.mjs)
 * Writes points.json (places), regions.json (maps) and notes the place list the pictures belong to in relief-maps.json.
 *
 * New pictures (a place was added or moved):
 *   python scripts/seo/relief/worldcover.py --cache <cache>
 *   python scripts/seo/relief/places.py --points <dir>/points.json --cache <cache> --out <tree>/seo/v1/ort
 *   python scripts/seo/relief/maps.py --regions <dir>/regions.json --cache <cache> --out <tree>/seo/v1/karte
 * then publish the tree with buscosun-pipeline (README „Static files“, product `seo`).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLACES_ALL } from '../places.mjs';
import { REGIONS, COUNTRIES } from '../regions.mjs';
import { placesHash } from '../../citytemp/placesContract.mjs';

const dir = process.argv[2];
const low = (c) => c.toLowerCase();
writeFileSync(join(dir, 'points.json'), JSON.stringify(PLACES_ALL.map(({ slug, lat, lon }) => ({ slug, lat, lon }))));
const maps = [
  { key: 'dach' }, ...Object.keys(COUNTRIES).map((c) => ({ key: low(c), country: c })),
  ...REGIONS.filter((r) => r.hasPage).map((r) => ({ key: `${low(r.country)}-${r.slug}`, country: r.country, slug: r.slug })),
];
writeFileSync(join(dir, 'regions.json'), JSON.stringify(maps));
const f = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'relief-maps.json');
const doc = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { maps: {} };
doc.places = placesHash(PLACES_ALL);
writeFileSync(f, JSON.stringify(doc, null, 1) + '\n');
console.log(`${PLACES_ALL.length} Orte, ${maps.length} Karten`);
