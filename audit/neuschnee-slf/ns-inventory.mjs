#!/usr/bin/env node
/**
 * NS step 0 — inventory of the SLF manual measurement sites and of IMIS snow depth, mapped to our world. No score, no forecast is read.
 *
 *   node audit/neuschnee-slf/ns-inventory.mjs
 * Reads C:\dev\buscosun-glacier-cache\slf\raw\ (downloads of the SLF data service), the glacier catalogue (cache of phase PG), the point
 * archive list and the hindcast features. Writes audit/neuschnee-slf/inventory.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, HERE, HINDCAST_ROOT, SLF_ATTRIBUTION, alpineOf, bandOf, distKm, q, readCsv, readStudyPlots, sha256, winterOf } from './ns-lib.mjs';

const RAW = join(CACHE, 'raw');
const WINTERS = ['2023/24', '2024/25', '2025/26', '2026/27'];
const catBuf = readFileSync('C:/dev/buscosun-glacier-cache/pg/catalog-20261120-1.json');
const glaciers = JSON.parse(catBuf.toString('utf8')).glaciers;
const archive = JSON.parse(readFileSync('scripts/punktarchiv/points.json', 'utf8')).points;
let extra = [];
try { const e = JSON.parse(readFileSync('scripts/punktarchiv/points-extra.json', 'utf8')); extra = e.points ?? []; } catch { extra = []; }
const hind = Object.entries(JSON.parse(readFileSync(join(HINDCAST_ROOT, 'features', 'points.v1.json'), 'utf8')).byPoint).map(([id, v]) => ({ id, lat: v.lat, lon: v.lon, elev: v.elevM, country: v.country }));
const nearest = (lat, lon, list, elevOf) => { let b = null; for (const p of list) { const d = distKm(lat, lon, p.lat, p.lon); if (!b || d < b.km) b = { id: p.id, km: d, elev: elevOf(p), region: p.region }; } return b && { ...b, km: Math.round(b.km * 10) / 10 }; };

function mapSite(s) {
  const g = nearest(s.lat, s.lon, glaciers, (p) => p.z?.[1] ?? null);
  const a = nearest(s.lat, s.lon, archive, (p) => p.elev), x = extra.length ? nearest(s.lat, s.lon, extra, (p) => p.elev ?? p.elevM ?? null) : null;
  const h = nearest(s.lat, s.lon, hind, (p) => p.elev);
  // option (a) of the task: the best hindcast point within 10 km and ±200 m (nearest in distance among those)
  let near = null;
  for (const p of hind) { const d = distKm(s.lat, s.lon, p.lat, p.lon); if (d <= 10 && Math.abs(p.elev - s.elev) <= 200 && (!near || d < near.km)) near = { id: p.id, km: d, dz: s.elev - p.elev }; }
  return {
    band: bandOf(s.elev), alpine: alpineOf(s.lat, s.lon),
    glacier: { nearest: g.id, km: g.km, region: g.km <= 25 ? g.region : null, regionOfNearest: g.region },
    archive: { id: a.id, km: a.km, dz: a.elev == null ? null : Math.round(s.elev - a.elev) }, archiveExtra: x && { id: x.id, km: x.km },
    hindcast: { id: h.id, km: h.km, dz: Math.round(s.elev - h.elev) },
    hindcastNear: near && { id: near.id, km: Math.round(near.km * 10) / 10, dz: Math.round(near.dz), colocated: near.km <= 2 && Math.abs(near.dz) <= 100 },
  };
}

// --- manual measurement sites ---
const spMeta = readCsv(join(RAW, 'study-plot-stations.csv'));
const sp = readStudyPlots(join(RAW, 'study-plot-all-stations.csv'), '1900-01-01');
const sites = [];
for (const m of spMeta) {
  const rows = sp.get(m.station_code) ?? [];
  const s = { id: m.station_code, name: m.label, active: m.active === 'True', lat: +m.lat, lon: +m.lon, elev: +m.elevation };
  const cnt = (f) => rows.reduce((n, r) => n + (f(r) ? 1 : 0), 0);
  const hours = {}; for (const r of rows.slice(-2000)) hours[r.hourUtc] = (hours[r.hourUtc] ?? 0) + 1;
  const recent = rows.filter((r) => r.day >= '2023-11-01');
  const gaps = []; for (let i = 1; i < recent.length; i++) if (winterOf(recent[i].day) && winterOf(recent[i].day) === winterOf(recent[i - 1].day)) gaps.push((recent[i].ms - recent[i - 1].ms) / 86_400_000);
  const winters = {};
  for (const w of WINTERS) {
    const r = rows.filter((x) => winterOf(x.day) === w);
    winters[w] = {
      readings: r.length, hn: r.filter((x) => x.HN != null).length, hnw: r.filter((x) => x.HNW != null).length, hnwPositive: r.filter((x) => x.HNW > 0).length,
      hn5: r.filter((x) => x.HN >= 5).length, hnw5: r.filter((x) => x.HNW >= 5).length, events: r.filter((x) => x.HN >= 5 || x.HNW >= 5).length, eventsWithHnw: r.filter((x) => (x.HN >= 5 || x.HNW >= 5) && x.HNW != null).length,
      snowDays: r.filter((x) => x.HN >= 1).length, hn0: r.filter((x) => x.HN === 0).length, hn0hnw0: r.filter((x) => x.HN === 0 && x.HNW === 0).length, hn0hnwNull: r.filter((x) => x.HN === 0 && x.HNW == null).length,
      traces: r.filter((x) => x.HN > 0 && x.HN < 1).length,
    };
  }
  sites.push({
    ...s, first: rows[0]?.day ?? null, last: rows.at(-1)?.day ?? null, readings: rows.length,
    measures: { HS: cnt((r) => r.HS != null), HN: cnt((r) => r.HN != null), HNW: cnt((r) => r.HNW != null) },
    readingHourUtc: hours, cadenceDays: gaps.length ? { median: q(gaps, 0.5), p90: q(gaps, 0.9) } : null, winters, map: mapSite(s),
  });
}

// --- IMIS daily snow (HS median of 24 h at 06 UTC; HN_1D there is a SNOWPACK value, not a measurement) ---
const imMeta = readCsv(join(RAW, 'imis-stations.csv'));
const imRows = new Map();
{
  const text = readFileSync(join(RAW, 'imis-daily_snow.csv'), 'utf8');
  let i = text.indexOf('\n') + 1;
  while (i < text.length) {
    let j = text.indexOf('\n', i); if (j < 0) j = text.length;
    const f = text.slice(i, j).replace('\r', '').split(','); i = j + 1;
    if (f.length < 4) continue;
    let t = imRows.get(f[0]); if (!t) imRows.set(f[0], (t = { first: f[1].slice(0, 10), last: null, n: 0, hs: 0, hn: 0, hours: {}, winters: Object.fromEntries(WINTERS.map((w) => [w, { hs: 0, hnModel: 0 }])) }));
    t.last = f[1].slice(0, 10); t.n++; if (f[3] !== '') t.hs++; if (f[4] !== '' && f[4] != null) t.hn++;
    const hh = f[1].slice(11, 13); t.hours[hh] = (t.hours[hh] ?? 0) + 1;
    const w = winterOf(f[1].slice(0, 10)); if (w && t.winters[w]) { if (f[3] !== '') t.winters[w].hs++; if (f[4] !== '' && f[4] != null) t.winters[w].hnModel++; }
  }
}
const imis = imMeta.map((m) => {
  const s = { id: m.station_code, name: m.label, active: m.active === 'True', lat: +m.lat, lon: +m.lon, elev: +m.elevation, type: m.station_type || null };
  const d = imRows.get(m.station_code) ?? null;
  return { ...s, daily: d && { first: d.first, last: d.last, days: d.n, hs: d.hs, hnModel: d.hn, stampHourUtc: d.hours, winters: d.winters }, map: mapSite(s) };
});

// --- summary ---
const count = (list, key) => { const o = {}; for (const s of list) { const k = key(s) ?? 'none'; o[k] = (o[k] ?? 0) + 1; } return Object.fromEntries(Object.entries(o).sort()); };
const MIN = 90;   // a site-winter counts with at least 90 readings of the quantity in Nov–Apr (181 days)
const winterSum = {};
for (const w of WINTERS) {
  const a = sites.map((s) => s.winters[w]);
  winterSum[w] = {
    sitesWithHn: a.filter((x) => x.hn >= MIN).length, sitesWithAnyHn: a.filter((x) => x.hn > 0).length,
    sitesWithHnw: a.filter((x) => x.hnwPositive >= 5).length, sitesWithHnwFull: a.filter((x) => x.hnw >= MIN).length,
    hnReadings: a.reduce((n, x) => n + x.hn, 0), hnwReadings: a.reduce((n, x) => n + x.hnw, 0), hnwPositive: a.reduce((n, x) => n + x.hnwPositive, 0),
    hn5: a.reduce((n, x) => n + x.hn5, 0), hnw5: a.reduce((n, x) => n + x.hnw5, 0), events: a.reduce((n, x) => n + x.events, 0), eventsWithHnw: a.reduce((n, x) => n + x.eventsWithHnw, 0),
    snowDays: a.reduce((n, x) => n + x.snowDays, 0), hn0: a.reduce((n, x) => n + x.hn0, 0), hn0hnw0: a.reduce((n, x) => n + x.hn0hnw0, 0), hn0hnwNull: a.reduce((n, x) => n + x.hn0hnwNull, 0), traces: a.reduce((n, x) => n + x.traces, 0),
    imisWithHs: imis.filter((s) => (s.daily?.winters[w]?.hs ?? 0) >= MIN).length,
  };
}
const inWin = sites.filter((s) => WINTERS.slice(0, 3).some((w) => s.winters[w].hn >= MIN));
const optA = inWin.filter((s) => s.map.hindcastNear), colo = optA.filter((s) => s.map.hindcastNear.colocated);
const evOf = (list) => Object.fromEntries(WINTERS.slice(0, 3).map((w) => [w, { sites: list.filter((s) => s.winters[w].hn >= MIN).length, hn5: list.reduce((n, s) => n + s.winters[w].hn5, 0), events: list.reduce((n, s) => n + s.winters[w].events, 0), eventsWithHnw: list.reduce((n, s) => n + s.winters[w].eventsWithHnw, 0) }]));
const summary = {
  manual: {
    sites: sites.length, active: sites.filter((s) => s.active).length, withHnInThreeWinters: inWin.length,
    elevation: { min: Math.min(...inWin.map((s) => s.elev)), median: q(inWin.map((s) => s.elev), 0.5), max: Math.max(...inWin.map((s) => s.elev)) },
    byBand: count(inWin, (s) => s.map.band), byAlpine: count(inWin, (s) => s.map.alpine), byGlacierRegion: count(inWin, (s) => s.map.glacier.region),
    ge2000within15km: inWin.filter((s) => s.elev >= 2000 && s.map.glacier.km <= 15).map((s) => `${s.id} ${s.name} ${s.elev} m, ${s.map.glacier.km} km`),
    readingHourUtc: count(sites.flatMap((s) => Object.entries(s.readingHourUtc).flatMap(([h, n]) => new Array(Math.min(n, 50)).fill(h))), (h) => h),
    winters: winterSum,
    optionA: { rule: 'a hindcast point within 10 km and ±200 m', sites: optA.length, colocated2km100m: colo.length, byBand: count(optA, (s) => s.map.band), byAlpine: count(optA, (s) => s.map.alpine), ge2000: optA.filter((s) => s.elev >= 2000).length, events: evOf(optA), eventsColocated: evOf(colo), list: optA.map((s) => `${s.id} ${s.name} ${s.elev} m → ${s.map.hindcastNear.id} ${s.map.hindcastNear.km} km ${s.map.hindcastNear.dz >= 0 ? '+' : ''}${s.map.hindcastNear.dz} m`) },
    notOptionA: { sites: inWin.length - optA.length, ge2000: inWin.filter((s) => !s.map.hindcastNear && s.elev >= 2000).length, events: evOf(inWin.filter((s) => !s.map.hindcastNear)) },
  },
  imis: {
    stations: imis.length, byType: count(imis, (s) => s.type), withDaily: imis.filter((s) => s.daily).length, stampHourUtc: count(imis.filter((s) => s.daily).flatMap((s) => Object.keys(s.daily.stampHourUtc)), (h) => h),
    snowFlatWithHs2025: imis.filter((s) => s.type === 'SNOW_FLAT' && (s.daily?.winters['2025/26']?.hs ?? 0) >= MIN).length,
    byBand: count(imis.filter((s) => s.daily), (s) => s.map.band), ge2000within15km: imis.filter((s) => s.daily && s.elev >= 2000 && s.map.glacier.km <= 15).length,
    optionA: imis.filter((s) => s.daily && s.map.hindcastNear).length,
  },
};
const files = Object.fromEntries(['study-plot-stations.csv', 'study-plot-all-stations.csv', 'imis-stations.csv', 'imis-daily_snow.csv'].map((f) => [f, sha256(readFileSync(join(RAW, f)))]));
const doc = { kind: 'ns/inventory', builtAt: new Date().toISOString(), attribution: SLF_ATTRIBUTION, files, fetchedAt: readFileSync(join(RAW, 'fetched-at.txt'), 'utf8').trim(), catalogue: sha256(catBuf), siteWinterMinReadings: MIN, summary, sites, imis };
writeFileSync(join(HERE, 'inventory.json'), `${JSON.stringify(doc)}\n`);
console.log(JSON.stringify(summary, null, 1));
