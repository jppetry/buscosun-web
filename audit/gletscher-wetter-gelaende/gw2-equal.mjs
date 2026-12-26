#!/usr/bin/env node
/**
 * Phase GW2, step 3 — the PUBLISHED run with `--member-elev=check --obs=on` against the column „Messungen" of GW at the same starts:
 *  (a) per glacier the hourly temperatures (3 × 48) and the three elevations of the published chunk against the GW variant file `var-*` of the run
 *      `run-<start>-obs` (flat terrain through the reader, measurements on);
 *  (b) the decisive rows of `result.json` (same pairs, truth, leads) recomputed from the published chunk: every error equal to `err.obs`, MAE/bias per lead.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-wetter-gelaende/gw2-equal.mjs --gw=<GW score dir> --new=<dir with run-<start>/>
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atElevation } from '../../scripts/glacier/lib/snowpackcore.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const HERE = dirname(fileURLToPath(import.meta.url));
const FREEZE = J(join(HERE, 'freeze.json'));
const res = J(join(HERE, 'result.json'));
const rowsOf = (dir, pick) => {
  const wx = join(dir, 'out', 'melt', 'wx'), run = readdirSync(wx).find((f) => /^\d{10}$/.test(f));
  const m = new Map();
  for (const f of readdirSync(join(wx, run)).filter(pick)) for (const [id, r] of Object.entries(J(join(wx, run, f)).glaciers)) m.set(id, r);
  return { m, z: new Map(J(join(wx, `${run}.json`)).glaciers.map((r) => [r.id, r.z])) };
};
const out = { glaciers: {}, rows: {} };
const pub = {};
for (const s of FREEZE.starts) {
  const n = rowsOf(join(arg('new'), `run-${s.id}`), (f) => !f.startsWith('var-') && !f.startsWith('col-'));
  const v = rowsOf(join(arg('gw'), `run-${s.id}-obs`), (f) => f.startsWith('var-')).m;
  pub[s.id] = n;
  let same = 0, diff = 0, maxD = 0, zDiff = 0;
  for (const [id, r] of v) {
    const p = n.m.get(id), zp = n.z.get(id);
    if (!p) { diff++; continue; }
    let d = 0; for (let l = 0; l < 3; l++) for (let h = 0; h < 48; h++) d = Math.max(d, Math.abs(p.t[l][h] - r.t[l][h]));
    if (JSON.stringify(zp) !== JSON.stringify(r.z)) zDiff++;
    if (d === 0) same++; else diff++;
    maxD = Math.max(maxD, d);
  }
  out.glaciers[s.id] = { same, diff, maxAbsK: maxD, elevationsDiffer: zDiff };
}
const elevOf = new Map();
for (const s of FREEZE.starts) for (const p of J(join(HERE, `pairs-${s.id}.json`)).pairs) elevOf.set(`${s.id}|${p.s}`, p.elev);
let eq = 0, ne = 0;
const per = {};
for (const r of res.pairs.filter((x) => x.decisive)) {
  const n = pub[r.start], t = n.m.get(r.g)?.t, z = n.z.get(r.g);
  const e = atElevation(z, t.map((a) => a[r.lead]), elevOf.get(`${r.start}|${r.s}`)).v - r.obs;
  if (Math.abs(e - r.err.obs) < 1e-9) eq++; else ne++;
  (per[r.lead] ??= []).push([e, r.err.obs]);
}
const st = (a, k) => { const m = a.reduce((s, x) => s + Math.abs(x[k]), 0) / a.length, b = a.reduce((s, x) => s + x[k], 0) / a.length; return `${m.toFixed(2)}/${b >= 0 ? '+' : ''}${b.toFixed(2)}`; };
out.rows = { decisive: eq + ne, equal: eq, differ: ne, byLead: Object.fromEntries(Object.entries(per).map(([l, a]) => [l, { n: a.length, published: st(a, 0), gwMeasurements: st(a, 1) }])) };
console.log(JSON.stringify(out, null, 1));
process.exit(ne ? 1 : 0);
