#!/usr/bin/env node
/**
 * PG-1 step 2 — fit and score of the hindcast line by the frozen rule (freeze.json; the hash is checked first).
 * Reads the station-days of pg-extract.mjs, the station list of the hindcast and the glacier catalogue; writes report.json and report.md.
 * Verdicts are computed here, by the rule, not by the author.
 *
 *   node audit/niederschlag-hoehe/pg-score.mjs [--cache=C:/dev/buscosun-glacier-cache/pg] [--root=C:/dev/buscosun-hindcast]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), '1']; }));
const CACHE = args.cache ?? 'C:/dev/buscosun-glacier-cache/pg';
const ROOT = args.root ?? 'C:/dev/buscosun-hindcast';
const sha = (b) => createHash('sha256').update(b).digest('hex');

// --- frozen rule ---
const freezeText = readFileSync(join(here, 'freeze.json'), 'utf8').replace(/\r\n/g, '\n');
const freezeHash = sha(Buffer.from(freezeText, 'utf8'));
const wantHash = readFileSync(join(here, 'freeze.sha256'), 'utf8').trim().split(/\s+/)[0];
if (freezeHash !== wantHash) { console.error(`freeze.json hash ${freezeHash} != ${wantHash}`); process.exit(2); }
const FZ = JSON.parse(freezeText);
const MIN_ST_EV = FZ.statistic.stationMinEvents, THIN = FZ.thin;
const WINTER = new Set(FZ.lineH.seasons.winter);

// --- helpers ---
function fnv1a32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const q = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const r4 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000);
const R = 6371.0088, rad = Math.PI / 180;
const distKm = (a1, o1, a2, o2) => { const x = Math.sin(((a2 - a1) * rad) / 2) ** 2 + Math.cos(a1 * rad) * Math.cos(a2 * rad) * Math.sin(((o2 - o1) * rad) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const lineLat = (line, lon) => { if (lon <= line[0][0]) return line[0][1]; for (let i = 1; i < line.length; i++) if (lon <= line[i][0]) { const [x0, y0] = line[i - 1], [x1, y1] = line[i]; return y0 + ((y1 - y0) * (lon - x0)) / (x1 - x0); } return line[line.length - 1][1]; };

// --- stations ---
const stDoc = JSON.parse(readFileSync(join(ROOT, 'truth', 'stations.json'), 'utf8'));
const catBuf = readFileSync(join(CACHE, 'catalog-20261120-1.json'));
if (!FZ.regions.glacier.catalogue.includes(sha(catBuf))) { console.error('catalogue hash differs from the frozen one'); process.exit(2); }
const glaciers = JSON.parse(catBuf.toString('utf8')).glaciers;
const AL = FZ.regions.alpine;
const stations = new Map();
for (const [id, p] of Object.entries(stDoc.points)) {
  const net = ['cdc', 'tawes', 'smn'].find((n) => p[n]);
  if (!net) continue;
  const h = Number.isFinite(p[net].h) ? p[net].h : p.elev;
  const nLat = lineLat(AL.lineNorth, p.lon), sLat = lineLat(AL.lineSouth, p.lon);
  let alpine;
  if (p.lon < 6.8 || p.lon > 16.3 || p.lat > nLat + 0.5) alpine = 'foreland';
  else if (p.lat > nLat) alpine = 'north-alpine';
  else if (p.lat >= sLat) alpine = 'inner-alpine';
  else alpine = 'south-alpine';
  let best = null;
  if (p.lat < 48.2 && p.lon > 5.5 && p.lon < 15) for (const g of glaciers) { const d = distKm(p.lat, p.lon, g.lat, g.lon); if (!best || d < best.d) best = { d, region: g.region }; }
  const glacier = best && best.d <= 25 ? best.region : null;
  stations.set(id, { id, name: p.name, country: p.country, net, lat: p.lat, lon: p.lon, h, alpine, glacier, glacierKm: best ? Math.round(best.d * 10) / 10 : null, test: false });
}
// held-back fifth: per alpine class, ordered by sha256('PG1:' + id), positions i % 5 == 2
for (const cls of ['foreland', 'north-alpine', 'inner-alpine', 'south-alpine']) {
  const ord = [...stations.values()].filter((s) => s.alpine === cls).map((s) => [sha(Buffer.from(`PG1:${s.id}`)), s]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  ord.forEach(([, s], i) => { s.test = i % 5 === 2; });
}

// --- events ---
const sdBuf = readFileSync(join(CACHE, 'station-days.json.gz'));
const sd = JSON.parse(gunzipSync(sdBuf).toString('utf8'));
const events = [];   // { s, M, F, hMod, winter, route }
for (const d of sd.days) {
  const month = Number(d.day.slice(5, 7));
  for (const [id, , M, F, hMod] of d.rows) { const s = stations.get(id); if (s) events.push({ s, M, F, hMod, dz: s.h - hMod, winter: WINTER.has(month), route: d.route }); }
}
const VARIANTS = { P: (e) => e.M >= 5, S: (e) => Math.max(e.M, e.F) >= 5 };
const CLASSES = { all: () => true, winter: (e) => e.winter, summer: (e) => !e.winter };

// --- groups ---
const groups = [];
const add = (key, kind, pred) => groups.push({ key, kind, pred });
for (const cls of ['foreland', 'north-alpine', 'inner-alpine', 'south-alpine']) add(cls, 'alpine', (s) => s.alpine === cls);
add('alps (pooled)', 'pooled', (s) => s.alpine !== 'foreland');
const gRegions = [...new Set(glaciers.map((g) => g.region))].sort();
for (const r of gRegions) add(r, 'glacier', (s) => s.glacier === r);
add('AT glacier regions pooled', 'glacier-pooled', (s) => s.glacier?.startsWith('at-'));
add('CH glacier regions pooled', 'glacier-pooled', (s) => s.glacier?.startsWith('ch-'));

// --- fit ---
function wls(pts) {   // pts: [{x, y, w}]
  let sw = 0, sx = 0, sy = 0; for (const p of pts) { sw += p.w; sx += p.w * p.x; sy += p.w * p.y; }
  if (!(sw > 0)) return null;
  const mx = sx / sw, my = sy / sw; let sxx = 0, sxy = 0; for (const p of pts) { sxx += p.w * (p.x - mx) ** 2; sxy += p.w * (p.x - mx) * (p.y - my); }
  if (!(sxx > 1e-9)) return null;
  const b = sxy / sxx; return { a: my - b * mx, b };
}
function stationStats(evs, minEv) {
  const by = new Map(); for (const e of evs) { let t = by.get(e.s.id); if (!t) by.set(e.s.id, (t = { s: e.s, n: 0, M: 0, F: 0, hm: 0, ev: [] })); t.n++; t.M += e.M; t.F += e.F; t.hm += e.hMod; t.ev.push(e); }
  const out = [], dropped = { few: 0, noModel: 0 };
  for (const t of by.values()) {
    if (t.n < minEv) { dropped.few++; continue; }
    if (!(t.F > 0) || !(t.M > 0)) { dropped.noModel++; continue; }
    out.push({ s: t.s, n: t.n, lnR: Math.log(t.M / t.F), dz: t.s.h - t.hm / t.n, z: t.s.h, ev: t.ev });
  }
  return { rows: out, dropped, stations: by.size };
}
function fitForms(rows, xOf = { dz: (r) => r.dz / 100, z: (r) => r.z / 100 }) {
  const sw = rows.reduce((s, r) => s + r.n, 0);
  const a0 = sw > 0 ? rows.reduce((s, r) => s + r.n * r.lnR, 0) / sw : null;
  const f = { const: a0 == null ? null : { a0 } };
  for (const form of ['dz', 'z']) {
    const xs = rows.map((r) => xOf[form](r) * 100), spread = rows.length ? q(xs, 0.9) - q(xs, 0.1) : 0;
    f[form] = rows.length >= THIN.minTrainStations && spread >= 200 ? wls(rows.map((r) => ({ x: xOf[form](r), y: r.lnR, w: r.n }))) : null;
    if (f[form]) f[form].spreadM = Math.round(spread);
    else f[`${form}Why`] = rows.length < THIN.minTrainStations ? `only ${rows.length} training stations with a ratio` : `predictor spread ${Math.round(spread)} m < 200 m`;
  }
  return f;
}
function bootSlope(rows, form, tag, B = 2000) {
  const rnd = mulberry32(fnv1a32(tag)); const bs = [];
  const x = form === 'dz' ? (r) => r.dz / 100 : (r) => r.z / 100;
  for (let k = 0; k < B; k++) { const pts = []; for (let i = 0; i < rows.length; i++) { const r = rows[(rnd() * rows.length) | 0]; pts.push({ x: x(r), y: r.lnR, w: r.n }); } const f = wls(pts); if (f) bs.push(f.b); }
  return bs.length >= B * 0.9 ? [q(bs, 0.05), q(bs, 0.95)] : null;
}
function maeOf(evs, fits) {
  const s = { raw: 0, const: 0, dz: 0, z: 0 }; let n = 0;
  for (const e of evs) {
    n++;
    s.raw += Math.abs(e.M - e.F);
    if (fits.const) s.const += Math.abs(e.M - e.F * Math.exp(fits.const.a0));
    if (fits.dz) s.dz += Math.abs(e.M - e.F * Math.exp(fits.dz.a + (fits.dz.b * e.dz) / 100));
    if (fits.z) s.z += Math.abs(e.M - e.F * Math.exp(fits.z.a + (fits.z.b * e.s.h) / 100));
  }
  return { n, raw: n ? s.raw / n : null, const: n && fits.const ? s.const / n : null, dz: n && fits.dz ? s.dz / n : null, z: n && fits.z ? s.z / n : null };
}
const gains = (m) => ({ gainRaw: m.dz != null && m.raw > 0 ? 1 - m.dz / m.raw : null, gainHeight: m.dz != null && m.const > 0 ? 1 - m.dz / m.const : null, gainZ: m.z != null && m.const > 0 ? 1 - m.z / m.const : null, gainConst: m.const != null && m.raw > 0 ? 1 - m.const / m.raw : null });

function analyse(variant, group, cls) {
  const tagBase = `${variant}|${group.key}|${cls}`;
  const evs = events.filter((e) => VARIANTS[variant](e) && CLASSES[cls](e) && group.pred(e.s));
  const train = evs.filter((e) => !e.s.test), test = evs.filter((e) => e.s.test);
  const st = stationStats(train, MIN_ST_EV);
  const fits = fitForms(st.rows);
  const testStations = [...new Set(test.map((e) => e.s.id))];
  const out = {
    variant, group: group.key, kind: group.kind, class: cls,
    n: { trainEvents: train.length, testEvents: test.length, trainStations: st.stations, trainStationsWithRatio: st.rows.length, testStations: testStations.length, droppedFew: st.dropped.few },
    dzRangeM: st.rows.length ? [Math.round(q(st.rows.map((r) => r.dz), 0.1)), Math.round(q(st.rows.map((r) => r.dz), 0.9))] : null,
    zRangeM: st.rows.length ? [Math.round(q(st.rows.map((r) => r.z), 0.1)), Math.round(q(st.rows.map((r) => r.z), 0.9))] : null,
    levelConst: fits.const ? r3(Math.exp(fits.const.a0)) : null,
  };
  const thinWhy = [];
  if (train.length < THIN.minEvents) thinWhy.push(`training events ${train.length} < ${THIN.minEvents}`);
  if (test.length < THIN.minEvents) thinWhy.push(`held-back events ${test.length} < ${THIN.minEvents}`);
  if (st.rows.length < THIN.minTrainStations) thinWhy.push(`training stations with a ratio ${st.rows.length} < ${THIN.minTrainStations}`);
  if (testStations.length < THIN.minTestStations) thinWhy.push(`held-back stations ${testStations.length} < ${THIN.minTestStations}`);
  if (!fits.dz && !thinWhy.length) thinWhy.push(`no fit: ${fits.dzWhy}`);
  out.thin = thinWhy.length ? thinWhy : null;
  for (const form of ['dz', 'z']) {
    if (!fits[form]) { out[form] = null; continue; }
    const ci = bootSlope(st.rows, form, `${tagBase}|${form}`);
    out[form] = { a: r4(fits[form].a), b: r4(fits[form].b), per100: r4(Math.exp(fits[form].b)), per100Range: ci ? [r4(Math.exp(ci[0])), r4(Math.exp(ci[1]))] : null, bRange: ci ? ci.map(r4) : null, levelAt0: r3(Math.exp(fits[form].a)), spreadM: fits[form].spreadM };
  }
  const m = maeOf(test, fits);
  out.mae = { n: m.n, raw: r3(m.raw), const: r3(m.const), dz: r3(m.dz), z: r3(m.z) };
  out.gain = Object.fromEntries(Object.entries(gains(m)).map(([k, v]) => [k, r4(v)]));
  if (fits.dz && testStations.length >= 2) {
    const rnd = mulberry32(fnv1a32(`${tagBase}|test`)); const byS = testStations.map((id) => test.filter((e) => e.s.id === id)); const gs = [];
    for (let k = 0; k < 1000; k++) { const pick = []; for (let i = 0; i < byS.length; i++) pick.push(...byS[(rnd() * byS.length) | 0]); const g = gains(maeOf(pick, fits)).gainHeight; if (g != null) gs.push(g); }
    out.gain.gainHeightRange = [r4(q(gs, 0.05)), r4(q(gs, 0.95))];
  }
  // controls (training stations only for the fit, the held-back fifth unchanged)
  if (fits.dz) {
    const rnd = mulberry32(fnv1a32(`${tagBase}|perm`));
    const perm = (seedRnd) => { const idx = st.rows.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = (seedRnd() * (i + 1)) | 0; [idx[i], idx[j]] = [idx[j], idx[i]]; } return st.rows.map((r, i) => ({ ...r, dz: st.rows[idx[i]].dz, z: st.rows[idx[i]].z })); };
    const p1 = perm(rnd), f1 = fitForms(p1);
    const one = f1.dz ? { b: r4(f1.dz.b), gainHeight: r4(gains(maeOf(test, f1)).gainHeight) } : null;
    let ge = 0, nP = 0; const absB = [];
    for (let k = 0; k < 200; k++) { const fk = fitForms(perm(rnd)); if (!fk.dz) continue; nP++; absB.push(Math.abs(fk.dz.b)); if (Math.abs(fk.dz.b) >= Math.abs(fits.dz.b)) ge++; }
    const inj = stationStats(train.map((e) => ({ ...e, M: e.M * Math.exp((0.05 * e.dz) / 100) })), MIN_ST_EV), fi = fitForms(inj.rows);
    out.controls = {
      permutation: one ? { ...one, pass: Math.abs(one.b) <= Math.max(Math.abs(out.dz.bRange?.[0] ?? 0), Math.abs(out.dz.bRange?.[1] ?? 0)) && (one.gainHeight ?? 0) <= 0.005 } : null,
      permutation200: nP ? { pAbsB: r4((ge + 1) / (nP + 1)), medianAbsB: r4(q(absB, 0.5)) } : null,
      injection: fi.dz ? { bShift: r4(fi.dz.b - fits.dz.b), pass: Math.abs(fi.dz.b - fits.dz.b - 0.05) <= 0.01 } : null,
    };
  }
  out._fits = fits; out._test = test;
  return out;
}

// --- run ---
const res = {};
for (const v of Object.keys(VARIANTS)) for (const g of groups) for (const c of Object.keys(CLASSES)) res[`${v}|${g.key}|${c}`] = analyse(v, g, c);
const get = (v, g, c) => res[`${v}|${g}|${c}`];

// verdicts (class all)
const verdicts = [];
for (const g of groups) {
  const P = get('P', g.key, 'all'), S = get('S', g.key, 'all'), W = get('P', g.key, 'winter'), U = get('P', g.key, 'summer');
  let verdict, why = [];
  if (P.thin) { verdict = 'too thin'; why = P.thin; } else {
    const ciOk = P.dz?.bRange && (P.dz.bRange[0] > 0 || P.dz.bRange[1] < 0);
    const gP = (P.gain.gainHeight ?? -1) > 0, gS = !S.thin && (S.gain.gainHeight ?? -1) > 0;
    const seasonOk = W.thin || U.thin || !W.dz || !U.dz ? true : Math.sign(W.dz.b) === Math.sign(U.dz.b);
    if (!ciOk) why.push('bootstrap range of the slope includes 0');
    if (!gP) why.push(`no gain of the height term on the held-back fifth (${P.gain.gainHeight})`);
    if (!gS) why.push(`no gain in variant S (${S.thin ? 'thin' : S.gain.gainHeight})`);
    if (!seasonOk) why.push(`sign of the slope differs: winter ${W.dz.b}, summer ${U.dz.b}`);
    verdict = ciOk && gP && gS && seasonOk ? 'usable as a rule' : 'too uncertain';
  }
  // the frozen control: a permutation that 'finds' a slope marks the method as not trustworthy for the group (freeze.json controls.permutation)
  const control = P.controls?.permutation ? P.controls.permutation.pass : null;
  verdicts.push({ group: g.key, kind: g.kind, verdict, why, control, trusted: verdict === 'usable as a rule' ? control === true : null });
}
// Alps-wide single value
const alps = {};
{
  const pooledP = get('P', 'alps (pooled)', 'all'), pooledS = get('S', 'alps (pooled)', 'all');
  const perClass = [];
  for (const cls of ['north-alpine', 'inner-alpine', 'south-alpine']) {
    const own = get('P', cls, 'all');
    const mPooled = maeOf(own._test, pooledP._fits).dz, ref = own.mae.dz ?? own.mae.const;
    perClass.push({ class: cls, thin: !!own.thin, maePooled: r3(mPooled), maeOwn: own.mae.dz, maeConst: own.mae.const, ok: own.thin ? null : mPooled != null && ref != null && mPooled <= 1.01 * ref });
  }
  const gainOk = (pooledP.gain.gainHeight ?? -1) > 0 && (pooledS.gain.gainHeight ?? -1) > 0;
  alps.pooled = { per100: pooledP.dz?.per100, per100Range: pooledP.dz?.per100Range, gainHeightP: pooledP.gain.gainHeight, gainHeightS: pooledS.gain.gainHeight };
  alps.perClass = perClass;
  alps.wouldDo = gainOk && perClass.every((c) => c.ok !== false);
  alps.why = [gainOk ? null : 'pooled rule has no gain on the pooled held-back fifth in P and S', ...perClass.filter((c) => c.ok === false).map((c) => `${c.class}: pooled MAE ${c.maePooled} > 1.01 x own ${c.maeOwn ?? c.maeConst}`)].filter(Boolean);
}
// descriptive: station ratios by dz bin (training stations of the Alps, primary variant)
const bins = [];
{
  const st = stationStats(events.filter((e) => VARIANTS.P(e) && e.s.alpine !== 'foreland' && !e.s.test), MIN_ST_EV).rows;
  for (const [lo, hi] of [[-1500, -600], [-600, -300], [-300, -100], [-100, 100], [100, 300], [300, 600], [600, 1500]]) {
    const r = st.filter((x) => x.dz >= lo && x.dz < hi);
    bins.push({ dz: [lo, hi], stations: r.length, events: r.reduce((s, x) => s + x.n, 0), medianRatio: r.length ? r3(Math.exp(q(r.map((x) => x.lnR), 0.5))) : null, p10: r.length ? r3(Math.exp(q(r.map((x) => x.lnR), 0.1))) : null, p90: r.length ? r3(Math.exp(q(r.map((x) => x.lnR), 0.9))) : null, medianZ: r.length ? Math.round(q(r.map((x) => x.z), 0.5)) : null });
  }
}
const counts = { stations: stations.size, byAlpine: {}, byGlacier: {}, test: [...stations.values()].filter((s) => s.test).length, events: { P: events.filter(VARIANTS.P).length, S: events.filter(VARIANTS.S).length } };
for (const s of stations.values()) { counts.byAlpine[s.alpine] = (counts.byAlpine[s.alpine] ?? 0) + 1; if (s.glacier) counts.byGlacier[s.glacier] = (counts.byGlacier[s.glacier] ?? 0) + 1; }
const strip = (o) => { const { _fits, _test, ...rest } = o; return rest; };
const report = {
  kind: 'pg/report', builtAt: new Date().toISOString(), freeze: { id: FZ.id, sha256: freezeHash }, inputs: { stationDays: sha(sdBuf), stationsCreatedAt: stDoc.createdAt, catalogue: sha(catBuf) },
  counts, verdicts, alpsWide: alps, dzBinsAlpsTrain: bins,
  stations: [...stations.values()].map((s) => ({ id: s.id, name: s.name, country: s.country, h: s.h, alpine: s.alpine, glacier: s.glacier, glacierKm: s.glacier ? s.glacierKm : null, test: s.test })),
  results: Object.values(res).map(strip),
};
writeFileSync(join(here, 'report.json'), `${JSON.stringify(report, null, 1)}\n`);

// --- markdown ---
const pct = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1).replace('.', ',')} %`);
const fac = (x) => (x == null ? '–' : pct(x - 1));
const lines = [];
lines.push('| Gruppe | Verhältnis je 100 m über der Modellfläche (5–95 %) | je 100 m Stationshöhe | Stationen Fit / zurückgehalten | Ereignisse Fit / zurückgehalten | Niveau (konstant) | Gewinn Höhenterm (5–95 %) | Gewinn gegen roh | Variante S: je 100 m · Gewinn | Winter · Sommer je 100 m | Urteil |');
lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const g of groups) {
  const P = get('P', g.key, 'all'), S = get('S', g.key, 'all'), W = get('P', g.key, 'winter'), U = get('P', g.key, 'summer'), v = verdicts.find((x) => x.group === g.key);
  lines.push(`| ${g.key} | ${P.dz ? `${fac(P.dz.per100)} (${P.dz.per100Range ? `${fac(P.dz.per100Range[0])} … ${fac(P.dz.per100Range[1])}` : '–'})` : '–'} | ${P.z ? fac(P.z.per100) : '–'} | ${P.n.trainStationsWithRatio} / ${P.n.testStations} | ${P.n.trainEvents} / ${P.n.testEvents} | ${P.levelConst ?? '–'} | ${P.dz ? `${pct(P.gain.gainHeight)}${P.gain.gainHeightRange ? ` (${pct(P.gain.gainHeightRange[0])} … ${pct(P.gain.gainHeightRange[1])})` : ''}` : '–'} | ${pct(P.gain.gainRaw)} | ${S.dz ? `${fac(S.dz.per100)} · ${pct(S.gain.gainHeight)}` : '–'} | ${W.dz ? fac(W.dz.per100) : '–'} · ${U.dz ? fac(U.dz.per100) : '–'} | ${v.verdict}${v.verdict === 'too thin' ? ` (${v.why[0]})` : ''}${v.verdict === 'usable as a rule' && v.control === false ? ' — control failed (permuted heights give the same gain): not trusted' : ''} |`);
}
writeFileSync(join(here, 'report.md'), `${lines.join('\n')}\n`);
console.log(JSON.stringify({ freeze: freezeHash.slice(0, 12), counts, alpsWide: alps }, null, 1));
for (const v of verdicts) { const P = get('P', v.group, 'all'); console.log(`${v.group.padEnd(34)} ${String(P.dz ? fac(P.dz.per100) : '–').padEnd(9)} st ${P.n.trainStationsWithRatio}/${P.n.testStations} ev ${P.n.trainEvents}/${P.n.testEvents} gainH ${pct(P.gain.gainHeight)} → ${v.verdict}${v.control === false ? ' (control FAILED)' : ''}${v.why.length ? ` [${v.why.join('; ')}]` : ''}`); }
