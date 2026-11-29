#!/usr/bin/env node
/**
 * Phase GW — check of the measurement setup (not part of the frozen verdict): the variant path WITHOUT terrain and WITHOUT measurements (flat terrain
 * handed to the engine through the terrain reader of the bundle) must give the published temperatures exactly (the published answers hand the same
 * flat terrain as `terrainOverride`). Otherwise a part of the gain of the measurement variant would come from the path, not from the measurements.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-wetter-gelaende/gw-path-check.mjs \
 *        --view=<glacier v1 view> --snap=<snap dir> --now=<iso> --pairs=<pairs json> --published=<run dir of melt.mjs>
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { installNodeShims } from '../../scripts/punktarchiv/lib/nodeShims.mjs';
import { makeIo, dirStore, geoBackend } from '../../scripts/road/road-forecast.mjs';
import { variantOfGlacier } from '../../scripts/glacier/melt.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
installNodeShims();
const view = arg('view'), nowMs = Date.parse(arg('now')), t0Ms = Math.floor(nowMs / 3_600_000) * 3_600_000;
const build = J(join(view, 'index.json')).static.build;
const cat = new Map(J(join(view, 'static', build, 'catalog.json')).glaciers.map((g) => [g.id, g]));
const wx = join(arg('published'), 'out', 'melt', 'wx');
const run = readdirSync(wx).find((f) => /^\d{10}$/.test(f));
const pub = new Map();
for (const f of readdirSync(join(wx, run)).filter((x) => !x.startsWith('var-') && !x.startsWith('col-'))) for (const [id, r] of Object.entries(J(join(wx, run, f)).glaciers)) pub.set(id, r);
const zOf = new Map(J(join(wx, `${run}.json`)).glaciers.map((r) => [r.id, r.z]));
const io0 = makeIo({ store: dirStore(arg('snap')), cache: geoBackend(null), nowMs });
const ids = [...new Set(J(arg('pairs')).pairs.map((p) => p.g))];
let same = 0, diff = 0, maxD = 0;
for (const id of ids) {
  const g = cat.get(id), p = pub.get(id);
  const h = J(join(view, 'static', build, 'hypso', `${g.region}.json`)).glaciers[id];
  const zb = h.a.map((v, i) => (v > 0 ? h.z0 + 50 * (i + 0.5) : null)).filter((v) => v != null);
  const v = await variantOfGlacier({ g, z: [zb[0], g.z[1], zb[zb.length - 1]], io0, points: null, obsHook: null, t0Ms, run, phase: 'temperature' });
  let d = 0;
  for (let l = 0; l < 3; l++) for (let k = 0; k < 48; k++) d = Math.max(d, Math.abs(v.row.t[l][k] - p.t[l][k]));
  if (d === 0 && JSON.stringify(v.row.z) === JSON.stringify(zOf.get(id))) same++; else diff++;
  maxD = Math.max(maxD, d);
}
console.log(JSON.stringify({ glaciers: ids.length, same, diff, maxAbsK: maxD }));
process.exit(diff ? 1 : 0);
