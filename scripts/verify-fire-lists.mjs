/**
 * Verifier for the pages "Brände" and "Ebenen" of the Brandradar (audit/brandradar-listen-ebenen.md). No network.
 *
 *   npm run verify:fire-lists
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { radiusOfHa, scaleBar, shapeBox, shapePath, thumbView, zoomFor } from '../src/fire/list/thumbMath.ts';
import { LAYER_TILE, TILE_GROUPS, TILE_NOTE, softLabel } from '../src/fire/layerTiles.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), src = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let bad = 0, n = 0;
const ok = (name, v, detail = '') => { n++; if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v || detail === '' ? '' : `: ${detail}`}`); };
const near = (a, b, e) => Math.abs(a - b) <= e;

// --- the aerial picture on a card
ok('[bild] circle of the same area: 314.16 ha = 1 km radius', near(radiusOfHa(314.159), 1000, 0.5), radiusOfHa(314.159));
const S = 116, inFrame = (ha, lat) => { const z = zoomFor(lat, 2 * radiusOfHa(ha), S, S), v = thumbView(lat, 10, z, S, S, 1); return (2 * radiusOfHa(ha)) / v.mpp; };
ok('[bild] a fire from 20 to 60,000 ha fits and is not tiny', [20, 300, 5000, 60_000].every((ha) => [37, 48, 65].every((lat) => { const px = inFrame(ha, lat); return px <= 0.7 * S + 1e-6 && px >= 0.34 * S; })), [20, 300, 5000, 60_000].map((h) => inFrame(h, 48).toFixed(0)).join(' '));
for (const scale of [1, 2]) {
  const v = thumbView(48.1, 11.5, 12, S, S, scale), cover = (x, y) => v.tiles.some((t) => x >= t.left && x < t.left + t.size && y >= t.top && y < t.top + t.size);
  ok(`[bild] tiles cover the whole frame (scale ${scale})`, [[0, 0], [S - 1, 0], [0, S - 1], [S - 1, S - 1], [S / 2, S / 2]].every(([x, y]) => cover(x, y)) && v.tiles.length <= 9, v.tiles.length);
  const [x, y] = v.project(11.5, 48.1); ok(`[bild] the fire is in the middle (scale ${scale})`, near(x, S / 2, 1e-6) && near(y, S / 2, 1e-6));
}
const v = thumbView(48, 11, 12, S, S, 1), km = 1000 / v.mpp, [ex] = v.project(11 + 1 / (111.32 * Math.cos((48 * Math.PI) / 180)), 48);
ok('[bild] one kilometre is as long in the outline as in the scale bar', near(ex - S / 2, km, km * 0.01), `${ex - S / 2} vs ${km}`);
const bar = scaleBar(v.mpp, 46); ok('[bild] scale bar: round length, fits', bar.px <= 46 && bar.label === '1 km' && near(bar.px, km, 1e-6), JSON.stringify(bar));
const sq = { type: 'Polygon', coordinates: [[[11, 48], [11.1, 48], [11.1, 48.05], [11, 48.05], [11, 48]]] };
ok('[bild] outline: middle, span and path of the real shape', (() => { const b = shapeBox(sq); return near(b.lat, 48.025, 1e-9) && near(b.lon, 11.05, 1e-9) && near(b.spanM, 7446, 15) && /^M.*Z$/.test(shapePath(sq, v.project)); })());
ok('[bild] a point has no outline', shapeBox({ type: 'Point', coordinates: [1, 1] }) === null && shapePath({ type: 'Point', coordinates: [1, 1] }, v.project) === null);

// --- numbers on the page
const page = src('src/fire/FirePage.tsx'), hist = src('src/fire/FireHistoryPanel.tsx');
ok('[zahl] the number in the head counts what the list shows (no plants)', /historyFireCount = useMemo[\s\S]{0,160}anomalyKind === 'site' \? 0 : 1/.test(page) && !page.includes('historyLoad.file.counts.total.toLocaleString') && hist.includes("filter((e) => e.anomalyKind !== 'site')"));
ok('[zahl] month bars and month filter use the same month', /getUTCMonth\(\);\n\s+if \(m < lo \|\| m > hi\)/.test(page) && page.includes('new Date(e.firstMs).getUTCMonth() - SEASON_FIRST_MONTH'));
ok('[text] „Zur Detailansicht“ stays a text button', hist.includes('Zur Detailansicht') && src('src/fire/FireFootprintPanel.tsx').includes('Zur Detailansicht'));

// --- layer tiles
const ids = TILE_GROUPS.flatMap((g) => g.layers);
ok('[ebenen] every layer once, each with picture and question', new Set(ids).size === ids.length && ids.every((id) => LAYER_TILE[id]?.question.endsWith('?')) && Object.keys(LAYER_TILE).every((id) => ids.includes(id)));
ok('[ebenen] pictures exist and stay small', ids.every((id) => { const f = join(ROOT, 'public', LAYER_TILE[id].img); return existsSync(f) && readFileSync(f).length < 60_000; }));
ok('[ebenen] a picture is called an example until the layer is on', page.includes(": 'Beispiel'}") && /Beispiele vom 8\. August 2026, nicht der heutige Stand/.test(TILE_NOTE) && page.split('{TILE_NOTE}').length === 3);
ok('[ebenen] sources of the pictures are named', ['EFFIS', 'ICON-EU', 'ERA5-Land', 'OpenStreetMap'].every((s) => TILE_NOTE.includes(s)));
ok('[ebenen] an outage is an outage, not „none“', page.includes("'keine Daten' : stamp || 'an'") && /das heißt nicht, dass es hier keine Schutzgebiete gibt/.test(page));
ok('[ebenen] long names break at the word joint', softLabel('Bodentrockenheit') === 'Boden\u00ADtrockenheit' && softLabel('Brennmaterial') === 'Brenn\u00ADmaterial' && softLabel('EU-Gefahrenindex') === 'EU-Gefahrenindex');

console.log(`\n${n - bad}/${n} ok`);
process.exit(bad ? 1 : 0);
