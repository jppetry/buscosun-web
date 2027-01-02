/**
 * Temperatures of the place pages (`/wetter/<slug>/`) — contract between the producer (`city-temps.mjs`) and the static
 * pages (`scripts/seo/ui.mjs`, `public/seo/seo.js`). Pure: no network, no DOM.
 *
 *   citytemp/v1/places/<region key>.json   every place of one region, hourly +0 … +48 h in 0.1 °C
 *   citytemp/v1/places/now.json            every place, only the first hours (region maps, country pages, hub)
 *   citytemp/v1/static/geo-places.json     terrain/roughness cache entries of the places, producer only
 *
 * One file per region keeps a page view small (a few KB) without writing one object per place twice an hour.
 */
import { createHash } from 'node:crypto';

export const PLACES_DIR = 'places';
export const PLACES_NOW_FILE = `${PLACES_DIR}/now.json`;
export const PLACES_GEO_PATH = 'static/geo-places.json';
/** Hours in `now.json`: the age limit of the pages (3 h) plus slack for the interpolation. */
export const PLACES_NOW_STEPS = 6;

const fold = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** File key of a place's region, e.g. `de-bayern`. */
export const regionKeyOf = (p) => `${p.country.toLowerCase()}-${fold(p.region)}`;
export const regionFile = (key) => `${PLACES_DIR}/${key}.json`;

/** Changes whenever a place is added, moved or renamed: the geo cache is then rebuilt. */
export const placesHash = (places) => createHash('sha1').update(places.map((p) => `${p.slug}:${p.lat}:${p.lon}`).sort().join('|')).digest('hex').slice(0, 12);

/** The files of one run: `[{ rel, text }]` (relative to `citytemp/v1/`). */
export function placeFiles({ places, series, issuedAtMs, t0Ms, steps, engine }) {
  const head = { schema: 1, product: 'citytemp-places', issuedAt: new Date(issuedAtMs).toISOString(), t0Ms, engine: { name: engine.name, version: engine.version } };
  const byRegion = new Map();
  const now = {};
  for (const p of places) {
    const s = series[p.slug];
    if (!s) continue;
    const key = regionKeyOf(p);
    if (!byRegion.has(key)) byRegion.set(key, {});
    byRegion.get(key)[p.slug] = s;
    now[p.slug] = s.slice(0, PLACES_NOW_STEPS);
  }
  const out = [...byRegion].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, m]) => ({ rel: regionFile(key), text: JSON.stringify({ ...head, steps, places: m }) + '\n' }));
  out.push({ rel: PLACES_NOW_FILE, text: JSON.stringify({ ...head, steps: PLACES_NOW_STEPS, places: now }) + '\n' });
  return out;
}
