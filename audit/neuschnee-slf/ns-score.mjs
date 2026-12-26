#!/usr/bin/env node
/**
 * NS step 2/4/5 — scores of the hindcast replay against the SLF readings, by the frozen rule (freeze.json; the hash is checked first).
 * Reads the replay files of ns-replay.mjs, the SLF downloads and the inventory; writes report.json and tables.md. Numbers only, no tuning.
 *
 *   node audit/neuschnee-slf/ns-score.mjs                  hindcast replay → report.json, tables.md
 *   node audit/neuschnee-slf/ns-score.mjs --source=live    the collected live forecasts (ns-collect.mjs) → report-live.json, tables-live.md;
 *                                                          refuses below 14 collected days inside the span (freeze.json `live`)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, HERE, DAY, SLF_ATTRIBUTION, args, loadFreeze, q, r1, r2, r3, readStudyPlots, sha256, winterOf } from './ns-lib.mjs';

const { FZ, hash: freezeHash } = loadFreeze();
const LIVE = args.source === 'live';
const RHO = 96, WINTERS = LIVE ? ['2026/27'] : FZ.hindcast.winters;
const inv = JSON.parse(readFileSync(join(HERE, 'inventory.json'), 'utf8'));
const meta = new Map([...inv.sites.map((s) => [s.id, { ...s, net: 'manual' }]), ...inv.imis.map((s) => [s.id, { ...s, net: 'imis' }])]);
const heldBack = (id) => BigInt(`0x${sha256(Buffer.from(`ns-slf:${id}`))}`) % 5n === 0n;
function fnv1a32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// --- forecasts ---
const dir = join(CACHE, LIVE ? 'fc' : 'replay');
const fc = new Map();   // site → day → row
let replaySites = [], replayHash = [], engineInfo = null;
const liveDays = { files: 0, inSpan: 0, late: [] };
if (LIVE) for (const f of (existsSync(dir) ? readdirSync(dir) : []).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
  const buf = readFileSync(join(dir, f)), d = JSON.parse(buf.toString('utf8'));
  if (d.freeze !== freezeHash) throw new Error(`${f}: collected with another freeze`);
  liveDays.files++; replayHash.push([f, sha256(buf).slice(0, 16)]); engineInfo = d.engine;
  if (d.late) { liveDays.late.push(d.date); continue; }   // a collection outside 03..06 UTC is stored but not scored
  liveDays.inSpan++;
  for (const [id, r] of Object.entries(d.sites)) {
    if (!fc.has(id)) fc.set(id, new Map());
    r.days.forEach((x, k) => { if (x.hours !== 24) return; const day = x.window.slice(0, 10); const row = fc.get(id).get(day) ?? {}; row[`live${k + 1}`] = { swT: x.sw, swP: x.swPsnow, p: x.p, t: x.t, fb: x.fb }; fc.get(id).set(day, row); });
    if (!replaySites.find((z) => z.id === id)) replaySites.push({ id, net: r.net, elev: r.elev, name: meta.get(id)?.name ?? id, point: null, km: null, dz: null });
  }
}
if (LIVE && liveDays.inSpan < 14) { console.log(JSON.stringify({ live: liveDays, verdict: 'fewer than 14 collected days inside the span — no score yet (freeze.json live.score)' })); process.exit(0); }
// NS2: `--with=far` adds the replay of the 83 far sites (replay2, second root, ns-replay.mjs --set=far) — same rule, written to report2.json / tables2.md
const ALL = !LIVE && args.with === 'far';
if (!LIVE) for (const [k, rd] of [['near', dir], ...(ALL ? [['far', join(CACHE, 'replay2')]] : [])]) {
  let setSites = [];
  for (const f of readdirSync(rd).filter((x) => /^\d{4}-\d{2}\.json$/.test(x)).sort()) {
    const buf = readFileSync(join(rd, f)), d = JSON.parse(buf.toString('utf8'));
    if (d.freeze !== freezeHash) throw new Error(`${f}: replay was built with another freeze`);
    replayHash.push([`${k}/${f}`, sha256(buf).slice(0, 16)]); setSites = d.sites.map((s) => ({ ...s, set: k })); engineInfo = d.engine;
    for (const [id, days] of Object.entries(d.rows)) { if (!fc.has(id)) fc.set(id, new Map()); for (const [day, row] of Object.entries(days)) fc.get(id).set(day, row); }
  }
  replaySites = [...replaySites, ...setSites];
}
const sites = replaySites.map((s) => { const m = meta.get(s.id); return { ...s, band: m.map.band, alpine: m.map.alpine, region: m.map.glacier.region, glacierKm: m.map.glacier.km, colocated: m.map.hindcastNear?.colocated ?? false, held: heldBack(s.id), glacierSubset: s.elev >= 2000 && m.map.glacier.km <= 15 }; });

// --- truth ---
const sp = readStudyPlots(join(CACHE, 'raw', 'study-plot-all-stations.csv'), '2023-10-25');
const imisHs = new Map();
{
  const want = new Set(sites.filter((s) => s.net === 'imis').map((s) => s.id));
  const text = readFileSync(join(CACHE, 'raw', 'imis-daily_snow.csv'), 'utf8');
  let i = text.indexOf('\n') + 1;
  while (i < text.length) { let j = text.indexOf('\n', i); if (j < 0) j = text.length; const l = text.slice(i, j); i = j + 1; const c = l.indexOf(','); const id = l.slice(0, c); if (!want.has(id)) continue; const f = l.replace('\r', '').split(','); if (f[1] < '2023-10-25' || f[3] === '') continue; if (!imisHs.has(id)) imisHs.set(id, new Map()); imisHs.get(id).set(f[1].slice(0, 10), Number(f[3])); }
}
const prevDay = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
const obs = [];   // one row per valid reading
for (const s of sites) {
  if (s.net === 'manual') {
    const rows = sp.get(s.id) ?? [], by = new Map(rows.map((r) => [r.day, r]));
    for (const r of rows) {
      const w = winterOf(r.day); if (!w || !WINTERS.includes(w) || r.HN == null) continue;
      const p = by.get(prevDay(r.day)); if (!p || p.HN == null) continue;
      obs.push({ s, day: r.day, winter: w, hn: r.HN, hnw: r.HNW, event: r.HN >= 5 || r.HNW >= 5, snow: r.HN >= 1, dry: r.HN === 0 && !(r.HNW > 0), dryStrict: r.HN === 0 && r.HNW === 0, f: fc.get(s.id)?.get(r.day) ?? null });
    }
  } else {
    const by = imisHs.get(s.id) ?? new Map();
    for (const [day, hs] of by) { const w = winterOf(day); if (!w || !WINTERS.includes(w)) continue; const p = by.get(prevDay(day)); if (p == null) continue; const rise = hs - p; obs.push({ s, day, winter: w, rise, event: rise >= 5, f: fc.get(s.id)?.get(day) ?? null }); }
  }
}
const manual = obs.filter((o) => o.s.net === 'manual'), imis = obs.filter((o) => o.s.net === 'imis');

// --- models: [key in the replay row, field of the snow water, label] ---
const MODELS = LIVE ? {
  live1: { row: 'live1', sw: 'swT', label: 'Fusion live · Tag 1' }, live1p: { row: 'live1', sw: 'swP', label: 'Fusion live · Tag 1 · pSnow' }, live2: { row: 'live2', sw: 'swT', label: 'Fusion live · Tag 2' }, live3: { row: 'live3', sw: 'swT', label: 'Fusion live · Tag 3' }, live3p: { row: 'live3', sw: 'swP', label: 'Fusion live · Tag 3 · pSnow' },
} : {
  f15: { row: 'f15d0', sw: 'swT', label: 'Fusion 15 · Tag 0' }, f15p: { row: 'f15d0', sw: 'swP', label: 'Fusion 15 · Tag 0 · pSnow' },
  f14: { row: 'f14d0', sw: 'swT', label: 'Fusion 14 · Tag 0' },
  d2: { row: 'd2', sw: 'sw', label: 'ICON-D2 · Tag 0' }, ch1: { row: 'ch1', sw: 'sw', label: 'ICON-CH1 · Tag 0' }, eu: { row: 'eu', sw: 'sw', label: 'ICON-EU · Tag 0' }, ifs: { row: 'ifs', sw: 'sw', label: 'IFS · Tag 0' },
  f15d3: { row: 'f15d3', sw: 'swT', label: 'Fusion 15 · Tag 3' }, f15d3p: { row: 'f15d3', sw: 'swP', label: 'Fusion 15 · Tag 3 · pSnow' }, f14d3: { row: 'f14d3', sw: 'swT', label: 'Fusion 14 · Tag 3' },
};
const swOf = (o, m) => { const x = o.f?.[MODELS[m].row]; return x ? x[MODELS[m].sw] : null; };
const hasAll = (o, ms) => ms.every((m) => swOf(o, m) != null);
const P1 = LIVE ? 'live1' : 'f15', P1P = LIVE ? 'live1p' : 'f15p', P3 = LIVE ? 'live3' : 'f15d3', P3P = LIVE ? 'live3p' : 'f15d3p';
const tOf = (o) => o.f?.[MODELS[P1].row]?.t ?? null;
const regimeOf = (o) => { const t = tOf(o); return t == null ? null : t < -2 ? 'cold' : t <= 1 ? 'middle' : 'warm'; };

/** The marks of one model on a set of valid readings (manual sites). */
function marks(rows, m, { boot = null } = {}) {
  const have = rows.filter((o) => swOf(o, m) != null);
  const set = (truthOf, fcOf, only = () => true) => {
    const ev = have.filter((o) => o.event && truthOf(o) > 0 && only(o));
    if (!ev.length) return { n: 0 };
    const ratios = ev.map((o) => fcOf(o) / truthOf(o)), sf = ev.reduce((a, o) => a + fcOf(o), 0), so = ev.reduce((a, o) => a + truthOf(o), 0);
    const out = { n: ev.length, sites: new Set(ev.map((o) => o.s.id)).size, within: r3(ratios.filter((x) => x >= 1 / 1.5 && x <= 1.5).length / ev.length), medianRatio: r3(q(ratios, 0.5)), bias: r3(sf / so - 1), mae: r2(ev.reduce((a, o) => a + Math.abs(fcOf(o) - truthOf(o)), 0) / ev.length), meanObs: r2(so / ev.length), thin: ev.length < 30 };
    if (boot) {   // 5..95 % of the bias over resampled sites
      const bySite = new Map(); for (const o of ev) { if (!bySite.has(o.s.id)) bySite.set(o.s.id, [0, 0]); const t = bySite.get(o.s.id); t[0] += fcOf(o); t[1] += truthOf(o); }
      const list = [...bySite.values()], rnd = mulberry32(fnv1a32(boot)), bs = [];
      for (let k = 0; k < 2000; k++) { let a = 0, b = 0; for (let i = 0; i < list.length; i++) { const t = list[(rnd() * list.length) | 0]; a += t[0]; b += t[1]; } if (b > 0) bs.push(a / b - 1); }
      out.biasRange = [r3(q(bs, 0.05)), r3(q(bs, 0.95))];
    }
    return out;
  };
  const depth = (o) => (swOf(o, m) * 100) / RHO;
  const snowObs = have.filter((o) => o.snow), snowFc = have.filter((o) => depth(o) >= 1), hits = snowObs.filter((o) => depth(o) >= 1).length;
  const dry = have.filter((o) => o.dry), dryS = have.filter((o) => o.dryStrict);
  return {
    readings: have.length,
    hnw: set((o) => o.hnw, (o) => swOf(o, m)), hn: set((o) => o.hn, depth),
    // added after the freeze, descriptive only (they change no mark): the depth on the very events that carry HNW; the sum over ALL readings
    // (no selection on the measurement); the events selected by the FORECAST (>= 5 cm) — together they show how much of a bias is selection
    describe: (() => {
      const hnAll = have.filter((o) => o.hn != null), so = hnAll.reduce((a, o) => a + o.hn, 0), sf = hnAll.reduce((a, o) => a + depth(o), 0);
      const fe = have.filter((o) => depth(o) >= 5 && o.hn != null), fo = fe.reduce((a, o) => a + o.hn, 0), ff = fe.reduce((a, o) => a + depth(o), 0);
      const both = have.filter((o) => o.event && o.hnw > 0 && o.hn > 0), dens = both.length ? (100 * both.reduce((a, o) => a + o.hnw, 0)) / both.reduce((a, o) => a + o.hn, 0) : null;
      return { hnOnHnwSet: set((o) => o.hn, depth, (o) => o.hnw > 0), seasonDepthBias: so > 0 ? r3(sf / so - 1) : null, seasonReadings: hnAll.length, forecastSelected: { n: fe.length, bias: fo > 0 ? r3(ff / fo - 1) : null }, measuredDensity: r1(dens) };
    })(),
    pod: snowObs.length ? r3(hits / snowObs.length) : null, far: snowFc.length ? r3((snowFc.length - hits) / snowFc.length) : null, snowDays: snowObs.length, snowDaysForecast: snowFc.length,
    dryAlarm: dry.length ? r3(dry.filter((o) => swOf(o, m) >= 1).length / dry.length) : null, dryDays: dry.length,
    dryAlarmStrict: dryS.length ? r3(dryS.filter((o) => swOf(o, m) >= 1).length / dryS.length) : null, dryDaysStrict: dryS.length,
  };
}
const SUB = {
  all: () => true, heldBack: (o) => o.s.held, colocated: (o) => o.s.colocated, chGlacierRegions: (o) => o.s.region?.startsWith('ch-') ?? false, glacierSubset: (o) => o.s.glacierSubset,
  // NS2 (descriptive subsets of the same rule): sites at or above 2000 m, the south-alpine sites, and the two site sets apart
  ...(ALL ? { ge2000: (o) => o.s.elev >= 2000, southAlpine: (o) => o.s.alpine === 'south-alpine', near19: (o) => o.s.set === 'near', far83: (o) => o.s.set === 'far' } : {}),
};
const SUBS_MD = ['all', 'chGlacierRegions', 'heldBack', 'colocated', 'glacierSubset', ...(ALL ? ['ge2000', 'southAlpine', 'near19', 'far83'] : [])];
const report = { kind: 'ns/report', builtAt: new Date().toISOString(), freeze: freezeHash, attribution: SLF_ATTRIBUTION, engine: engineInfo, replay: replayHash, track: LIVE ? 'live: buscosun Fusion as it runs, collected daily (ns-collect.mjs)' : 'hindcast (track R): no station product, no nowcast, no measurements', ...(LIVE ? { liveDays } : {}) };
report.sites = sites.map(({ id, net, name, elev, point, km, dz, band, alpine, region, glacierKm, colocated, held, glacierSubset }) => ({ id, net, name, elev, point, km, dz, band, alpine, region, glacierKm, colocated, held, glacierSubset }));
report.counts = {
  manualSites: sites.filter((s) => s.net === 'manual').length, imisSites: sites.filter((s) => s.net === 'imis').length, heldBackManual: sites.filter((s) => s.net === 'manual' && s.held).map((s) => s.id),
  readings: manual.length, withForecastDay0: manual.filter((o) => swOf(o, P1) != null).length, withForecastDay3: manual.filter((o) => swOf(o, P3) != null).length,
  events: manual.filter((o) => o.event).length, eventsHnw: manual.filter((o) => o.event && o.hnw > 0).length, snowDays: manual.filter((o) => o.snow).length, dryDays: manual.filter((o) => o.dry).length, dryDaysStrict: manual.filter((o) => o.dryStrict).length,
  byWinter: Object.fromEntries(WINTERS.map((w) => [w, { readings: manual.filter((o) => o.winter === w).length, events: manual.filter((o) => o.winter === w && o.event).length, eventsHnw: manual.filter((o) => o.winter === w && o.event && o.hnw > 0).length }])),
};

// --- Table A: Fusion 15 vs 14 vs members, on common sets ---
const tableA = {};
const SETS = LIVE ? {
  'live · day 1, 2 and 3 on common readings': { models: ['live1', 'live1p', 'live2', 'live3'], need: ['live1', 'live2', 'live3'], filter: () => true },
} : {
  'three winters · common set F15, F14, ICON-D2, ICON-EU': { models: ['f15', 'f15p', 'f14', 'd2', 'eu'], need: ['f15', 'f14', 'd2', 'eu'], filter: () => true },
  'from 2024-01-25 · common set with IFS': { models: ['f15', 'f14', 'd2', 'eu', 'ifs'], need: ['f15', 'f14', 'd2', 'eu', 'ifs'], filter: () => true },
  'winter 2025/26 · common set of all six': { models: ['f15', 'f15p', 'f14', 'd2', 'ch1', 'eu', 'ifs'], need: ['f15', 'f14', 'd2', 'ch1', 'eu', 'ifs'], filter: (o) => o.winter === '2025/26' },
  'winters 2024/25 + 2025/26 · day 3 against day 0': { models: ['f15', 'f14', 'f15d3', 'f15d3p', 'f14d3'], need: ['f15', 'f14', 'f15d3', 'f14d3'], filter: () => true },
};
for (const [name, def] of Object.entries(SETS)) {
  const base = manual.filter((o) => def.filter(o) && hasAll(o, def.need));
  tableA[name] = {};
  for (const [sub, pred] of Object.entries(SUB)) { const rows = base.filter(pred); tableA[name][sub] = Object.fromEntries(def.models.map((m) => [m, marks(rows, m, { boot: `${name}|${sub}|${m}` })])); }
}
report.tableA = tableA;
report.f15equalsF14 = LIVE ? null : { day0: manual.filter((o) => hasAll(o, ['f15', 'f14'])).reduce((a, o) => { a.n++; if (swOf(o, 'f15') !== swOf(o, 'f14') || o.f.f15d0.t !== o.f.f14d0.t) a.different++; return a; }, { n: 0, different: 0 }), day3: manual.filter((o) => hasAll(o, ['f15d3', 'f14d3'])).reduce((a, o) => { a.n++; if (swOf(o, 'f15d3') !== swOf(o, 'f14d3') || o.f.f15d3.t !== o.f.f14d3.t) a.different++; return a; }, { n: 0, different: 0 }) };

// --- by winter, region, band, lead, regime (Fusion 15) ---
const group = (rows, keyOf, m) => { const g = {}; for (const o of rows) { const k = keyOf(o); if (k == null) continue; (g[k] ??= []).push(o); } return Object.fromEntries(Object.entries(g).sort().map(([k, v]) => [k, marks(v, m)])); };
const d0 = manual.filter((o) => swOf(o, P1) != null), d3 = manual.filter((o) => swOf(o, P3) != null);
report.fusion15 = {
  day0: { all: marks(d0, P1, { boot: 'f15|all' }), byWinter: group(d0, (o) => o.winter, P1), byAlpine: group(d0, (o) => o.s.alpine, P1), byGlacierRegion: group(d0, (o) => o.s.region ?? 'none', P1), byBand: group(d0, (o) => o.s.band, P1), bySite: group(d0, (o) => `${o.s.id} ${o.s.name} ${o.s.elev} m`, P1), glacierSubset: marks(d0.filter((o) => o.s.glacierSubset), P1, { boot: 'f15|glacier' }) },
  day3: { all: marks(d3, P3, { boot: 'f15d3|all' }), byWinter: group(d3, (o) => o.winter, P3), byAlpine: group(d3, (o) => o.s.alpine, P3), byBand: group(d3, (o) => o.s.band, P3) },
};
// Table B: alpine class x band
report.tableB = {}; for (const lead of [P1, P3]) report.tableB[lead] = group(lead === P1 ? d0 : d3, (o) => `${o.s.alpine} | ${o.s.band}`, lead);
// Table C: phase regimes, temperature vs pSnow
report.tableC = {}; for (const reg of ['cold', 'middle', 'warm']) { const rows = d0.filter((o) => regimeOf(o) === reg); report.tableC[reg] = { temperature: marks(rows, P1), psnow: marks(rows, P1P), fallbackHours: rows.reduce((a, o) => a + (o.f[MODELS[P1].row].fb ?? 0), 0), precipOnEvents: r2(rows.filter((o) => o.event).reduce((a, o) => a + o.f[MODELS[P1].row].p, 0)) }; }
report.tableCByLead3 = {}; for (const reg of ['cold', 'middle', 'warm']) { const rows = d3.filter((o) => regimeOf(o) === reg); report.tableCByLead3[reg] = { temperature: marks(rows, P3), psnow: marks(rows, P3P) }; }

// --- does the bias grow with elevation? (descriptive: slope of ln(sum forecast / sum measured) per site over elevation, sites resampled) ---
function elevationTrend(rows, m, truthOf, fcOf, tag) {
  const by = new Map(); for (const o of rows) { if (!o.event || !(truthOf(o) > 0) || swOf(o, m) == null) continue; if (!by.has(o.s.id)) by.set(o.s.id, { z: o.s.elev, f: 0, t: 0, n: 0 }); const x = by.get(o.s.id); x.f += fcOf(o); x.t += truthOf(o); x.n++; }
  const pts = [...by.values()].filter((x) => x.n >= 10 && x.f > 0).map((x) => ({ x: x.z / 100, y: Math.log(x.f / x.t), w: x.n }));
  const fit = (p) => { let sw = 0, sx = 0, sy = 0; for (const a of p) { sw += a.w; sx += a.w * a.x; sy += a.w * a.y; } const mx = sx / sw, my = sy / sw; let sxx = 0, sxy = 0; for (const a of p) { sxx += a.w * (a.x - mx) ** 2; sxy += a.w * (a.x - mx) * (a.y - my); } return sxx > 1e-9 ? sxy / sxx : null; };
  if (pts.length < 5) return { sites: pts.length, per100m: null };
  const b = fit(pts), rnd = mulberry32(fnv1a32(tag)), bs = [];
  for (let k = 0; k < 2000; k++) { const p = []; for (let i = 0; i < pts.length; i++) p.push(pts[(rnd() * pts.length) | 0]); const x = fit(p); if (x != null) bs.push(x); }
  return { sites: pts.length, per100m: r3(Math.exp(b) - 1), range: [r3(Math.exp(q(bs, 0.05)) - 1), r3(Math.exp(q(bs, 0.95)) - 1)], zRange: [Math.min(...pts.map((p) => p.x * 100)), Math.max(...pts.map((p) => p.x * 100))] };
}
report.elevationTrend = { hnw: elevationTrend(d0, P1, (o) => o.hnw, (o) => swOf(o, P1), 'trend|hnw'), hn: elevationTrend(d0, P1, (o) => o.hn, (o) => (swOf(o, P1) * 100) / RHO, 'trend|hn') };

// --- correction form (not built): factor per alpine class x band on the sites that are not held back, gain on the held-back fifth ---
function correction(truthOf, fcOf) {
  const ev = d0.filter((o) => o.event && truthOf(o) > 0), train = ev.filter((o) => !o.s.held), test = ev.filter((o) => o.s.held);
  const fac = (rows) => { const f = rows.reduce((a, o) => a + fcOf(o), 0), t = rows.reduce((a, o) => a + truthOf(o), 0); return f > 0 ? t / f : null; };
  const all = fac(train), byClass = {}, byCell = {};
  for (const c of new Set(train.map((o) => o.s.alpine))) { const r = train.filter((o) => o.s.alpine === c); byClass[c] = r.length >= 30 ? fac(r) : all; }
  for (const k of new Set(train.map((o) => `${o.s.alpine} | ${o.s.band}`))) { const r = train.filter((o) => `${o.s.alpine} | ${o.s.band}` === k); byCell[k] = { n: r.length, factor: r.length >= 30 ? fac(r) : (byClass[k.split(' | ')[0]] ?? all), own: r.length >= 30 }; }
  const fOf = (o) => byCell[`${o.s.alpine} | ${o.s.band}`]?.factor ?? byClass[o.s.alpine] ?? all;
  const score = (g) => ({ mae: r2(test.reduce((a, o) => a + Math.abs(g(o) - truthOf(o)), 0) / Math.max(1, test.length)), within: r3(test.filter((o) => { const x = g(o) / truthOf(o); return x >= 1 / 1.5 && x <= 1.5; }).length / Math.max(1, test.length)), bias: r3(test.reduce((a, o) => a + g(o), 0) / Math.max(1e-9, test.reduce((a, o) => a + truthOf(o), 0)) - 1) });
  return { trainEvents: train.length, trainSites: new Set(train.map((o) => o.s.id)).size, testEvents: test.length, testSites: new Set(test.map((o) => o.s.id)).size, thin: test.length < 30, oneFactor: r3(all), cells: Object.fromEntries(Object.entries(byCell).sort().map(([k, v]) => [k, { n: v.n, factor: r3(v.factor), own: v.own }])), heldBack: { raw: score(fcOf), oneFactor: score((o) => fcOf(o) * all), cellFactor: score((o) => fcOf(o) * fOf(o)) } };
}
report.correction = { hnw: correction((o) => o.hnw, (o) => swOf(o, P1)), hn: correction((o) => o.hn, (o) => (swOf(o, P1) * 100) / RHO) };

// --- IMIS (secondary): rise of the snow depth against the forecast depth ---
function imisMarks(rows, m) {
  const ev = rows.filter((o) => o.event && swOf(o, m) != null); if (!ev.length) return { n: 0 };
  const d = (o) => (swOf(o, m) * 100) / RHO, ratios = ev.map((o) => d(o) / o.rise);
  return { n: ev.length, sites: new Set(ev.map((o) => o.s.id)).size, within: r3(ratios.filter((x) => x >= 1 / 1.5 && x <= 1.5).length / ev.length), medianRatio: r3(q(ratios, 0.5)), bias: r3(ev.reduce((a, o) => a + d(o), 0) / ev.reduce((a, o) => a + o.rise, 0) - 1), thin: ev.length < 30 };
}
const gI = (rows, keyOf, m) => { const g = {}; for (const o of rows) (g[keyOf(o)] ??= []).push(o); return Object.fromEntries(Object.entries(g).sort().map(([k, v]) => [k, imisMarks(v, m)])); };
report.imis = { note: 'secondary: the daily value is the median of 24 h, so the rise lags the window by about half a day and settling makes it smaller than the new snow; never mixed with the manual sites', readings: imis.length, events: imis.filter((o) => o.event).length, day0: { all: imisMarks(imis, P1), byBand: gI(imis, (o) => o.s.band, P1), byAlpine: gI(imis, (o) => o.s.alpine, P1), bySite: gI(imis, (o) => `${o.s.id} ${o.s.name} ${o.s.elev} m`, P1), glacierSubset: imisMarks(imis.filter((o) => o.s.glacierSubset), P1) }, day3: { all: imisMarks(imis, P3) }, members: LIVE ? null : Object.fromEntries(['d2', 'ch1', 'eu', 'ifs'].map((m) => [m, imisMarks(imis, m)])) };

if (ALL) report.fusion15.day0.ns2 = { ge2000: marks(d0.filter(SUB.ge2000), P1, { boot: 'f15|ge2000' }), southAlpine: marks(d0.filter(SUB.southAlpine), P1, { boot: 'f15|south' }), near19: marks(d0.filter(SUB.near19), P1, { boot: 'f15|near19' }), far83: marks(d0.filter(SUB.far83), P1, { boot: 'f15|far83' }), southBySite: group(d0.filter(SUB.southAlpine), (o) => `${o.s.id} ${o.s.name} ${o.s.elev} m`, P1), ge2000BySite: group(d0.filter(SUB.ge2000), (o) => `${o.s.id} ${o.s.name} ${o.s.elev} m`, P1) };
const OUTN = LIVE ? ['report-live.json', 'tables-live.md'] : ALL ? ['report2.json', 'tables2.md'] : ['report.json', 'tables.md'];
writeFileSync(join(HERE, OUTN[0]), `${JSON.stringify(report, null, 1)}\n`);

// --- tables.md ---
const pc = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))} %`), sh = (x) => (x == null ? '–' : `${Math.round(x * 100)} %`), num = (x) => (x == null ? '–' : String(x).replace('.', ','));
const cell = (m, k) => (m[k].n ? `${sh(m[k].within)} · ${num(m[k].medianRatio)} · ${pc(m[k].bias)}${m[k].biasRange ? ` (${pc(m[k].biasRange[0])} … ${pc(m[k].biasRange[1])})` : ''} · n ${m[k].n}${m[k].thin ? ' ⚠' : ''}` : '–');
const L = [];
L.push('## Table A — within ×1.5 · median ratio · bias of event sums (5–95 % over sites) · n; POD / FAR of snow days; dry days with ≥ 1 mm\n');
for (const [name, subs] of Object.entries(tableA)) for (const sub of SUBS_MD) {
  L.push(`### ${name} — ${sub}\n`, '| Model | water equivalent (HNW) | depth (HN) | POD | FAR | dry days ≥ 1 mm (strict) | readings |', '|---|---|---|---|---|---|---|');
  for (const [m, x] of Object.entries(subs[sub])) L.push(`| ${MODELS[m].label} | ${cell(x, 'hnw')} | ${cell(x, 'hn')} | ${sh(x.pod)} | ${sh(x.far)} | ${sh(x.dryAlarm)} (${sh(x.dryAlarmStrict)}) | ${x.readings} |`);
  L.push('');
}
L.push('## Table B — Fusion 15: bias by alpine class × 500 m band (⚠ = fewer than 30 events)\n');
for (const lead of [P1, P3]) { L.push(`### ${MODELS[lead].label}\n`, '| class · band | water equivalent (HNW) | depth (HN) | POD | FAR |', '|---|---|---|---|---|'); for (const [k, x] of Object.entries(report.tableB[lead])) L.push(`| ${k} | ${cell(x, 'hnw')} | ${cell(x, 'hn')} | ${sh(x.pod)} | ${sh(x.far)} |`); L.push(''); }
L.push('## Table C — phase regimes (mean temperature of the window at the site, Fusion 15 day 0): temperature rule against pSnow\n', '| regime | rule | water equivalent (HNW) | depth (HN) | POD | FAR | dry days ≥ 1 mm |', '|---|---|---|---|---|---|---|');
for (const [reg, x] of Object.entries(report.tableC)) for (const rule of ['temperature', 'psnow']) L.push(`| ${reg} | ${rule} | ${cell(x[rule], 'hnw')} | ${cell(x[rule], 'hn')} | ${sh(x[rule].pod)} | ${sh(x[rule].far)} | ${sh(x[rule].dryAlarm)} |`);
L.push('', '## By winter, glacier region and site (Fusion 15, day 0)\n', '| group | water equivalent (HNW) | depth (HN) | POD | FAR |', '|---|---|---|---|---|');
for (const part of ['byWinter', 'byGlacierRegion', 'byBand', 'bySite']) for (const [k, x] of Object.entries(report.fusion15.day0[part])) L.push(`| ${k} | ${cell(x, 'hnw')} | ${cell(x, 'hn')} | ${sh(x.pod)} | ${sh(x.far)} |`);
L.push('', `Source of the measurements: ${SLF_ATTRIBUTION.source}, ${SLF_ATTRIBUTION.link} (${SLF_ATTRIBUTION.licence}).`, '');
writeFileSync(join(HERE, OUTN[1]), L.join('\n'));
console.log(JSON.stringify({ track: report.track, counts: report.counts, f15equalsF14: report.f15equalsF14, day0: report.fusion15.day0.all, day3: report.fusion15.day3.all, trend: report.elevationTrend, describe0: report.fusion15.day0.all.describe, describe3: report.fusion15.day3.all.describe, correction: { hnw: report.correction.hnw, hn: report.correction.hn }, imis: report.imis.day0 }, null, 1));
