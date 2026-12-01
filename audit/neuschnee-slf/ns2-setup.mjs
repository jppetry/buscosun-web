#!/usr/bin/env node
/**
 * NS2 step 1 — the second hindcast root for the SLF manual sites WITHOUT a hindcast point within 10 km / ±200 m (audit/neuschnee-slf.md §13).
 * Each such site becomes its own pseudo-point (id `slf-<code>`, the site's coordinates and elevation), so the day-0 series is read at the
 * site's own cube cell. Writes ONLY under C:\dev\buscosun-glacier-cache\slf\hc2\ (never a repository); the original vault
 * C:\dev\buscosun-hindcast is read, never written.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/neuschnee-slf/ns2-setup.mjs
 *
 * After it (all with HINDCAST_ROOT=C:/dev/buscosun-glacier-cache/slf/hc2):
 *   1 cells.mjs --points=<hc2>/points.json --commit=<commit of the original cells>   2 hsurf_cells.py   3 features.mjs --points=…
 *   4 extract_openmeteo.py --route series (t1 models, winter ranges)                  5 build-slots.mjs --tiers=t1 --hours=0 --route=day0
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, HERE, SLF_ATTRIBUTION, loadFreeze } from './ns-lib.mjs';
import { pickCountry } from '../../src/pointForecast/countryOfPoint.ts';

const { hash: freezeHash } = loadFreeze();
const SRC = 'C:/dev/buscosun-hindcast';
const ROOT = join(CACHE, 'hc2');
for (const d of ['cells', 'cache', 'static/hmodel-v1', 'log']) mkdirSync(join(ROOT, d), { recursive: true });

const inv = JSON.parse(readFileSync(join(HERE, 'inventory.json'), 'utf8'));
const WINTERS = ['2023/24', '2024/25', '2025/26'];
const all = inv.sites.filter((s) => WINTERS.some((w) => s.winters[w].hn >= inv.siteWinterMinReadings));
const far = all.filter((s) => !s.map.hindcastNear);
const points = far.map((s) => ({ id: `slf-${s.id}`, slf: s.id, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, country: pickCountry(s.lat, s.lon), profile: 'CH', truth: null }));

writeFileSync(join(ROOT, 'points.json'), `${JSON.stringify({
  schema: 1, kind: 'ns2/points', builtAt: new Date().toISOString(), freeze: freezeHash, attribution: SLF_ATTRIBUTION,
  rule: 'SLF manual sites with HN on >= 90 readings in at least one of the winters 2023/24-2025/26 and NO hindcast point within 10 km / +-200 m (inventory.json map.hindcastNear null); one pseudo-point per site at its own coordinates and elevation',
  counts: { sitesWithHn: all.length, near: all.length - far.length, far: far.length, byCountry: Object.fromEntries([...new Set(points.map((p) => p.country))].map((c) => [c, points.filter((p) => p.country === c).length])) },
  points,
}, null, 1)}\n`);

// static inputs of the original vault the tools read from the root (copied, the original stays untouched)
const summary = JSON.parse(readFileSync(join(SRC, 'cells', 'summary.json'), 'utf8'));
for (const m of ['meteoswiss_icon_ch1', 'meteoswiss_icon_ch2']) { const f = `hsurf-${m}.f32`; if (!existsSync(join(ROOT, 'cells', f))) copyFileSync(join(SRC, 'cells', f), join(ROOT, 'cells', f)); }
for (const m of ['dwd_icon', 'dwd_icon_d2', 'dwd_icon_eu', 'ecmwf_aifs025_single', 'ecmwf_ifs025', 'meteoswiss_icon_ch1', 'meteoswiss_icon_ch2']) { const f = `hsurf_${m}.om`; if (!existsSync(join(ROOT, 'cache', f))) copyFileSync(join(SRC, 'cache', f), join(ROOT, 'cache', f)); }
const pin = join(ROOT, 'static/hmodel-v1', summary.commit);
if (!existsSync(pin)) cpSync(join(SRC, 'static/hmodel-v1', summary.commit), pin, { recursive: true });
console.log(JSON.stringify({ root: ROOT, commit: summary.commit, ...JSON.parse(readFileSync(join(ROOT, 'points.json'), 'utf8')).counts }));
