/**
 * Do map and place say the same? Reads the night files of a run (`--tree`) and, for random points in the three countries, the point cube the
 * way the page does (`src/stars/snWeather.ts`).
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/stars/compare-map-place.mjs --tree=<dir> [--n=60]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { countryAt } from '../../src/stars/snPlaces.ts';
import { readNight, SKY_DIR, stepsAt } from '../../src/stars/snMapFile.ts';
import { loadChance } from '../../src/stars/snWeather.ts';

const flags = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const dir = join(flags.tree, SKY_DIR), run = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).runs[0];
const files = await Promise.all(run.nights.map((n) => readNight(new Uint8Array(readFileSync(join(dir, run.run, n.file))))));
let seed = 4; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pts = [];
while (pts.length < Number(flags.n ?? 60)) { const lat = 45.8 + rnd() * 9.3, lon = 5.9 + rnd() * 11.2; if (countryAt(lat, lon)) pts.push([lat, lon]); }
let n = 0, worst = 0, gaps = 0;
const todo = [...pts];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let p = todo.pop(); p; p = todo.pop()) {
    const c = await loadChance(p[0], p[1]);
    if (c.runs.t1 !== run.inputs.t1 || c.runs.t2 !== run.inputs.t2) throw new Error('der Punkt-Cube hat inzwischen einen neuen Lauf — Nachtdatei neu bauen');
    const at = new Map(c.steps.map((s) => [s.ms, s]));
    run.nights.forEach((e, k) => stepsAt(files[k], e, ...p).forEach((s) => { const q = at.get(s.ms); n++; if (!q || (q.p == null) !== (s.p == null)) gaps++; else if (q.p != null) worst = Math.max(worst, Math.abs(q.p - s.p), q.about === s.about ? 0 : 1); }));
  }
}));
console.log(`${pts.length} Orte, ${n} Werte: größter Unterschied ${(worst * 100).toFixed(1)} Prozentpunkte, ${gaps} Lücken nur auf einer Seite`);
if (worst > 0.05 || gaps) process.exit(1);
