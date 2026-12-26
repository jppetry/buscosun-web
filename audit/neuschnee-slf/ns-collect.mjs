#!/usr/bin/env node
/**
 * NS step 3 — the daily collector: buscosun Fusion as it runs (live cube over the CDN through the reader of the client, stage of the register,
 * measurement anchors on) at every active SLF manual site and every IMIS SNOW_FLAT station, for the reading windows of the next three days.
 * Writes ONLY to C:\dev\buscosun-glacier-cache\slf\fc\<date>.json — never to a repository. Read-only GETs on the data CDN and the SLF service.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/neuschnee-slf/ns-collect.mjs [--limit=5] [--force] [--out=<dir>]
 *
 * Day 1 = W(today+1) = 06 UTC today … 06 UTC tomorrow, day 2 and day 3 the windows after it (freeze.json `live`). A run between 03:00 and 06:00 UTC
 * counts for day 1; outside that span the file is written with `late: true`. The first file of a day is kept (`--force` overwrites).
 * Forecast quantity exactly as the glacier ladder computes a level: one answer at the site's coordinates and elevation, flat terrain at that
 * elevation through the terrain reader, `forcingFromForecast` + `weatherSeriesOf`, share = `solidFraction` (live rule) and pSnow next to it,
 * p10/p90 of the day sums from the scenarios of `sumSpreads`. The radar nowcast is off, as in the ladder.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, HERE, H, DAY, SLF_ATTRIBUTION, args, loadFreeze, sha256 } from './ns-lib.mjs';
import { installNodeShims } from '../../scripts/punktarchiv/lib/nodeShims.mjs';
import { makeIo, geoBackend } from '../../scripts/road/road-forecast.mjs';
import { getPointForecastFromCube, clearCubeForecastCache, fetchCubeObs } from '../../src/pointForecast/cubeSource.ts';
import { httpStore, memoStore } from '../../src/point/client/store.ts';
import { fusionName, fusionVersionOfNotes, FUSION_CURRENT } from '../../src/pointForecast/fusion/fusionRelease.ts';
import { forcingFromForecast, flatTerrain, terrainReaderOf } from '../../scripts/glacier/melt.mjs';
import { weatherSeriesOf, solidFraction, fillPhase, sumSpreads, WEATHER_PHASE_DEFAULT } from '../../scripts/glacier/lib/weathercore.mjs';
import { obsOfNotes } from '../../scripts/glacier/lib/gwvariant.mjs';

const { hash: freezeHash } = loadFreeze();
installNodeShims();
const nowMs = Date.now(), now = new Date(nowMs);
const today = now.toISOString().slice(0, 10), t00 = Date.parse(`${today}T00:00:00Z`);
const outDir = args.out ?? join(CACHE, 'fc'); mkdirSync(outDir, { recursive: true });
const outP = join(outDir, `${today}.json`);
if (existsSync(outP) && !args.force) { console.log(`${outP} exists — kept (use --force to overwrite)`); process.exit(0); }
const utcH = now.getUTCHours() + now.getUTCMinutes() / 60, late = !(utcH >= 3 && utcH < 6);
const HOURS = 72, t0Ms = t00 + 7 * H;   // index 0 = the stamp 07:00 UTC of today = first hour of W(today+1)
const fin = Number.isFinite, r2 = (x) => (fin(x) ? Math.round(x * 100) / 100 : null);
const seedOf = (s) => parseInt(sha256(Buffer.from(`${today}|${s}`)).slice(0, 8), 16);

// sites: active manual sites + IMIS SNOW_FLAT with a daily value in the last 30 days of the inventory download
const inv = JSON.parse(readFileSync(join(HERE, 'inventory.json'), 'utf8'));
const recent = new Date(Date.parse(inv.fetchedAt) - 30 * DAY).toISOString().slice(0, 10);
let sites = [
  ...inv.sites.filter((s) => s.active && (s.last ?? '') >= recent).map((s) => ({ id: s.id, net: 'manual', name: s.name, lat: s.lat, lon: s.lon, elev: s.elev })),
  ...inv.imis.filter((s) => s.active && s.type === 'SNOW_FLAT' && (s.daily?.last ?? '') >= recent).map((s) => ({ id: s.id, net: 'imis', name: s.name, lat: s.lat, lon: s.lon, elev: s.elev })),
];
if (args.limit) sites = sites.slice(0, Number(args.limit));

const store = memoStore(httpStore({}));
const io0 = { ...makeIo({ store, cache: geoBackend({ entries: [] }), nowMs }), obs: fetchCubeObs };
if (!(await io0.clima())) { console.error('climatology of buscosun Fusion is missing (public/climaGrid.json) — no collection'); process.exit(1); }

const T0 = Date.now(), rows = {}, failed = [];
let runs = null, version = null, anchored = 0, mountain = 0;
for (const s of sites) {
  try {
    const io = { ...io0, terrain: terrainReaderOf(s.lat, s.lon, flatTerrain(s.elev, s.lat, s.lon), io0.terrain?.decodeRgba) };
    clearCubeForecastCache();
    const fc = await getPointForecastFromCube({ lat: s.lat, lng: s.lon, country: 'CH', hours: 96, pointSource: 'cube', includeRadarNowcast: false }, io);
    if (!fc.cube?.v2?.axis?.steps?.length) throw new Error('no cube answer');
    const zA = fc.cube.v2.point?.hTrue;
    // the answer names the elevation it was computed for; a difference of more than 50 m is not the site (set), a smaller one is stored as `zAnswer`
    if (zA == null || Math.abs(zA - s.elev) > 50) throw new Error(`elevation of the answer ${zA} is not the site's ${s.elev}`);
    const f = forcingFromForecast(fc, { lat: s.lat, lon: s.lon, zRef: zA, t0Ms, hours: HOURS }), wx = weatherSeriesOf(fc, { t0Ms, hours: HOURS });
    const psf = fillPhase(wx.ps);
    const o = obsOfNotes(fc.cube.notes); if (o.anchored) anchored++; if (o.mountain) mountain++;
    version ??= fusionVersionOfNotes(fc.cube.notes ?? []); runs ??= fc.cube.v2.provenance?.runs ?? null;
    let spread = null;
    try { spread = sumSpreads({ p: f.p, pDist: wx.pDist, tz: [f.t, f.t, f.t], sg: f.sg, rh: wx.rh, rule: 'temperature', c: null, seed: seedOf(s.id), days: 3 }); } catch { spread = null; }
    const days = [];
    for (let d = 0; d < 3; d++) {
      let p = 0, sw = 0, swP = 0, tSum = 0, n = 0, fb = 0;
      for (let h = 24 * d; h < 24 * d + 24; h++) {
        if (!fin(f.p[h]) || !fin(f.t[h])) continue;
        const sT = solidFraction(f.t[h]);
        p += f.p[h]; sw += f.p[h] * sT; tSum += f.t[h]; n++;
        if (fin(psf[h])) swP += f.p[h] * Math.min(1, Math.max(0, psf[h])); else { swP += f.p[h] * sT; fb++; }
      }
      days.push({ window: new Date(t00 + (d + 1) * DAY + 6 * H).toISOString(), hours: n, p: r2(p), sw: r2(sw), swPsnow: r2(swP), share: p > 0 ? r2(sw / p) : null, t: n ? r2(tSum / n) : null, fb, swQ: spread ? spread.snq[0][d] : null, pQ: spread ? spread.pq[d] : null });
    }
    rows[s.id] = { net: s.net, elev: s.elev, ...(Math.abs(zA - s.elev) > 1 ? { zAnswer: Math.round(zA) } : {}), anchored: o.anchored, mountain: o.mountain, days };
  } catch (e) { failed.push({ id: s.id, error: String(e?.message ?? e).slice(0, 200) }); }
}

// the SLF readings the service holds at this moment (the morning reading of today arrives later; the score reads the history files)
const slf = {};
for (const [k, url] of [['studyPlot', 'https://measurement-api.slf.ch/public/api/study-plot/measurements'], ['imisDailySnow', 'https://measurement-api.slf.ch/public/api/imis/daily-snow?period_in_days=3']]) {
  try { const r = await fetch(url, { headers: { 'User-Agent': 'curl/8' } }); slf[k] = r.ok ? await r.json() : { error: r.status }; } catch (e) { slf[k] = { error: String(e?.message ?? e).slice(0, 120) }; }
}
const doc = {
  kind: 'ns/live-forecast', date: today, collectedAt: now.toISOString(), late, freeze: freezeHash, attribution: SLF_ATTRIBUTION,
  engine: { name: version == null ? null : fusionName(version), version, current: FUSION_CURRENT, runs, phaseRule: WEATHER_PHASE_DEFAULT, anchors: 'on (fetchCubeObs: obs/v1, with the mountain measurements of the stage)', radarNowcast: false, terrain: 'flat at the site elevation (terrain reader)' },
  fields: { days: 'day 1..3 = W(date+1..3), 24 h up to 06 UTC of `window`', p: 'precipitation mm', sw: 'new snow water equivalent mm, temperature rule (live)', swPsnow: 'the same with pSnow', share: 'sw / p', t: 'mean temperature degC', fb: 'hours without pSnow', swQ: 'p10, p90 of sw (100 scenarios)', pQ: 'p10, p90 of p', hours: 'hours of the window with a value' },
  counts: { sites: sites.length, ok: Object.keys(rows).length, failed: failed.length, anchored, mountain }, failed, seconds: Math.round((Date.now() - T0) / 1000), store: store.stats ?? null,
  sites: rows, slf,
};
writeFileSync(outP, JSON.stringify(doc));
console.log(JSON.stringify({ file: outP, late, engine: doc.engine.name, counts: doc.counts, seconds: doc.seconds, firstFailed: failed.slice(0, 3) }));
