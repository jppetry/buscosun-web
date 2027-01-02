/**
 * Stars, lines and names for the sky of the stargazing page → `public/stars/sky.json`. Source: d3-celestial, Olaf Frohn (BSD-3-Clause),
 * positions of the year 2000 from the Yale and Hipparcos catalogues.
 *   node scripts/stars/build-stars.mjs <folder with stars.6.json, starnames.json, constellations.json, constellations.lines.json>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2], J = (f) => JSON.parse(readFileSync(join(from, f), 'utf8')), r = (x, n = 2) => +x.toFixed(n);
const names = J('starnames.json'), all = J('stars.6.json').features.sort((a, b) => a.properties.mag - b.properties.mag);
// what rises above the horizon in the south of Switzerland
const up = all.filter((f) => f.geometry.coordinates[1] > -45);
const DE = { Vega: 'Wega', Betelgeuse: 'Beteigeuze', Procyon: 'Prokyon', Arcturus: 'Arktur', Polaris: 'Polarstern', Castor: 'Kastor', Spica: 'Spika', Algol: 'Algol' };
const named = up.slice(0, 70).flatMap((f, i) => { const n = names[f.id]?.name; return n && (f.properties.mag < 1.7 || n === 'Polaris') ? [[i, DE[n] ?? n]] : []; });
const out = {
  source: 'd3-celestial, Olaf Frohn (BSD-3-Clause)',
  stars: up.map((f) => [r(f.geometry.coordinates[0]), r(f.geometry.coordinates[1]), r(f.properties.mag, 1), r(+f.properties.bv || 0, 1)]),
  names: named,
  lines: J('constellations.lines.json').features.map((f) => [f.id, f.geometry.coordinates.map((l) => l.map((p) => [r(p[0], 1), r(p[1], 1)]))]).filter((l) => l[1].flat().some((p) => p[1] > -35)),
  figures: J('constellations.json').features.filter((n) => n.geometry.coordinates[1] > -35 && +n.properties.rank < 3).map((n) => [n.id, n.properties.de, r(n.geometry.coordinates[0], 1), r(n.geometry.coordinates[1], 1)]),
};
mkdirSync('public/stars', { recursive: true });
writeFileSync('public/stars/sky.json', JSON.stringify(out));
const cum = [];
for (let m = -1; m <= 6; m += 0.5) cum.push(all.filter((f) => f.properties.mag <= m).length);
console.log(`${out.stars.length} Sterne, ${out.lines.length} Sternbilder, Namen: ${named.map((x) => x[1]).join(', ')}\nbis zur Größe −1 … 6: ${cum.join(', ')}`);
