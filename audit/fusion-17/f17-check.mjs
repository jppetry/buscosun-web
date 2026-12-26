#!/usr/bin/env node
/**
 * F17 step 2 — check of the replay against the NS replays (freeze-f17 `data.check`): the snow water SW of the 24 hour records (temperature
 * rule) must equal the NS value f15d0.swT within 0.01 mm at every site-day both carry; precipitation P against f15d0.p likewise. Also counts
 * members per site-day. No measurement is read.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/fusion-17/f17-check.mjs [--cache=<dir>]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { args } from '../neuschnee-slf/ns-lib.mjs';
import { F17_CACHE } from './f17-lib.mjs';
import { solidShareOf } from '../../src/pointForecast/fusion/alpineSnow.ts';

const CACHE = args.cache ?? F17_CACHE;
const NS = { near: 'C:/dev/buscosun-glacier-cache/slf/replay', far: 'C:/dev/buscosun-glacier-cache/slf/replay2' };
const out = { pairs: 0, maxDsw: 0, maxDp: 0, over: 0, onlyF17: 0, members: {}, siteDays: 0, sites: new Set() };
for (const set of ['near', 'far']) {
  const dir = join(CACHE, `replay-${set}`); if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((x) => /^\d{4}-\d{2}\.json$/.test(x))) {
    const a = JSON.parse(readFileSync(join(dir, f), 'utf8')), nsP = join(NS[set], f);
    const b = existsSync(nsP) ? JSON.parse(readFileSync(nsP, 'utf8')).rows : {};
    for (const [id, days] of Object.entries(a.rows)) for (const [day, row] of Object.entries(days)) {
      if (!row.h) continue;
      out.siteDays++; out.sites.add(id);
      for (const k of ['d2', 'ch1', 'eu', 'ifs', 'aifs']) if (row[k]) out.members[k] = (out.members[k] ?? 0) + 1;
      let P = 0, SW = 0; for (const r of row.h) { P += r[0]; SW += r[0] * solidShareOf(r[3]); }
      const ns = b[id]?.[day]?.f15d0; if (!ns) { out.onlyF17++; continue; }
      const dsw = Math.abs(Math.round(SW * 100) / 100 - ns.swT), dp = Math.abs(Math.round(P * 100) / 100 - ns.p);
      out.pairs++; out.maxDsw = Math.max(out.maxDsw, dsw); out.maxDp = Math.max(out.maxDp, dp);
      if (dsw > 0.0100001 || dp > 0.0100001) out.over++;
    }
  }
}
out.sites = out.sites.size;
console.log(JSON.stringify(out));
if (out.over) process.exitCode = 1;
