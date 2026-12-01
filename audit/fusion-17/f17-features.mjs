#!/usr/bin/env node
/**
 * F17 step 2 — feature table per site and reading day (freeze-f17.json `features`), from the replay hour records through the engine's own
 * `snowStageDay` (src/pointForecast/fusion/alpineSnow.ts with the generated 20-km table) plus U5 (5-km field, script only) and the raw
 * members. Joins the SLF readings by the NS validity rule (reading D with HN, and HN on D-1). Writes
 * C:/dev/buscosun-glacier-cache/slf/f17/features.json — every row, train and test alike; the split is a column and is applied by the fit
 * (train only) and by the judge. No forecast is compared with a measurement here.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/fusion-17/f17-features.mjs
 * Source of the measurements: WSL-Institut für Schnee- und Lawinenforschung SLF, https://www.slf.ch (CC BY 4.0).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE as NS_CACHE, DAY, SLF_ATTRIBUTION, readStudyPlots, winterOf } from '../neuschnee-slf/ns-lib.mjs';
import { F17, F17_CACHE, heldBack, loadF17Freeze, markStep } from './f17-lib.mjs';
import { snowStageDay, gradAt, insideAlpineSnowMask, alpineClassOf } from '../../src/pointForecast/fusion/alpineSnow.ts';
import { ALPINE_SNOW_GRAD20 } from '../../src/pointForecast/fusion/alpineSnowTable.ts';

const { FZ, hash } = loadF17Freeze();
const REC = ['p', 'p10', 'p90', 't', 'td', 'ws', 'wd', 'rh850', 'rh2', 'hMod'];
const g5 = JSON.parse(readFileSync(join(F17_CACHE, 'grad.json'), 'utf8')).g5;
const GRAD5 = { lon0: 5.9, lat0: 45.6, step: g5.step, nLon: g5.nLon, nLat: g5.nLat, at: (i, j) => { const k = j * g5.nLon + i; return [g5.gx[k], g5.gy[k]]; } };

const sp = readStudyPlots(join(NS_CACHE, 'raw', 'study-plot-all-stations.csv'), '2023-10-25');
const prevDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
const rows = [], siteInfo = new Map(), cov = { hours: 0, rh850: 0, rh2only: 0, hMod: 0, wind: 0 };
for (const set of ['near', 'far']) {
  const dir = join(F17_CACHE, `replay-${set}`);
  for (const f of readdirSync(dir).filter((x) => /^\d{4}-\d{2}\.json$/.test(x)).sort()) {
    const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    if (d.freeze !== hash) throw new Error(`${set}/${f}: replay of another freeze`);
    const meta = new Map(d.sites.map((s) => [s.id, s]));
    for (const [id, days] of Object.entries(d.rows)) {
      const s = meta.get(id);
      if (!siteInfo.has(id)) siteInfo.set(id, { id, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, set, held: heldBack(id), alpine: alpineClassOf(s.lat, s.lon), inMask: insideAlpineSnowMask(s.lat, s.lon, s.elev) });
      const by = new Map((sp.get(id) ?? []).map((r) => [r.day, r]));
      for (const [day, row] of Object.entries(days)) {
        if (!row.h) continue;
        const r = by.get(day), p = by.get(prevDay(day));
        const w = winterOf(day);
        if (!r || r.HN == null || !p || p.HN == null || !FZ.winters.all.includes(w)) continue;
        const hours = row.h.map((a) => Object.fromEntries(REC.map((k, i) => [k, a[i]])));
        for (const h of hours) { cov.hours++; if (h.rh850 != null) cov.rh850++; else if (h.rh2 != null) cov.rh2only++; if (h.hMod != null) cov.hMod++; if (h.ws != null && h.wd != null) cov.wind++; }
        const endMs = Date.parse(`${day}T06:00:00Z`);
        const x = snowStageDay(hours, { lat: s.lat, lon: s.lon, hTrueM: s.elev, endMs }, ALPINE_SNOW_GRAD20);
        const [gx5, gy5] = gradAt(GRAD5, s.lat, s.lon);
        const U5 = ((x.u * gx5 + x.v * gy5) / 1000) * x.m;
        const mem = {}; for (const k of ['d2', 'ch1', 'eu', 'ifs', 'aifs']) if (row[k]) mem[k] = { p: row[k].p, sw: row[k].sw };
        rows.push({ id, day, winter: w, hn: r.HN, hnw: r.HNW, x: { ...x, U5 }, mem });
      }
    }
  }
}
const sites = [...siteInfo.values()];
const usable = new Set(rows.map((o) => o.id)).size;
const doc = {
  kind: 'f17/features', builtAt: new Date().toISOString(), freeze: hash, attribution: SLF_ATTRIBUTION,
  coverage: { ...cov, shareRh850: cov.rh850 / cov.hours, shareRh2Only: cov.rh2only / cov.hours, shareHMod: cov.hMod / cov.hours, shareWind: cov.wind / cov.hours },
  sites, rows,
};
writeFileSync(join(F17_CACHE, 'features.json'), JSON.stringify(doc));
const inMaskSites = sites.filter((s) => s.inMask).length;
const summary = { rows: rows.length, usableSites: usable, inMaskSites, outside: sites.filter((s) => !s.inMask).map((s) => `${s.id} ${s.name} ${s.elev} m ${s.alpine}`), coverage: doc.coverage, U20: { min: Math.min(...rows.map((o) => o.x.U20)), max: Math.max(...rows.map((o) => o.x.U20)) } };
console.log(JSON.stringify(summary, null, 1));
if (usable < FZ.data.minSites) { console.error(`STOP: ${usable} usable sites < ${FZ.data.minSites}`); process.exit(4); }
markStep('2', { replay: 'replay-near/ replay-far/ 18 months each, 0 errors; f17-check: 55488 site-days = NS replay (max diff 0.00 mm)', features: 'slf/f17/features.json', rows: rows.length, usableSites: usable, inMaskSites });
