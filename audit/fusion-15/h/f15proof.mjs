// Fusion 15 switch-on proof (task H, step 5), read-only. Browser chain (obs/v1 hook, obs/v1m, stage fs, nowcast) on the E2 inputs
// (data-repo checkout of 26.11. 22:11, obs/v1m copy of 26.11. 20:45, now 26.11. 21:10 UTC), per point:
//   P1  candidate with ?valley=0&mtn=0 (io valleyCaseA:false, obsMountain:false)  ==  base (origin/main = Fusion 14), byte for byte
//   P2  candidate without switches  ==  candidate with E2 "both" (obsMountain:true, valleyCaseA:true)  and  == stored E2 rows "both"
//   P3  obs/v1m missing (404) / older than 75 min  ==  candidate with obsMountain:false (Fusion 14 + valley rule), no throw, note says why
// node --experimental-strip-types --disable-warning=ExperimentalWarning --import <cand>/scripts/lib/register-ts.mjs f15proof.mjs --cand= --base= --data= --v1m= --e2= --now=
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a, true]; }));
const CAND = args.cand, BASE = args.base, DATA = args.data, V1M = args.v1m, E2 = args.e2, NOW = Date.parse(args.now);
const H = 3_600_000;
const LEADS = [0, 6, 12, 24, 48];

let v1mMode = 'ok';
const realFetch = globalThis.fetch;
const counts = { v1: 0, v1m: 0, other: 0 };
globalThis.fetch = async (url, init) => {
  const u = String(url?.url ?? url);
  const m = /buscosun-data(?:@main|\/main)\/(obs\/v1m?)\/([a-z]+\.json)$/.exec(u);
  if (m) {
    const isM = m[1] === 'obs/v1m';
    counts[isM ? 'v1m' : 'v1']++;
    if (isM && v1mMode === 'missing') return new Response('nf', { status: 404 });
    const f = join(isM ? V1M : join(DATA, 'obs', 'v1'), m[2]);
    if (!existsSync(f)) return new Response('nf', { status: 404 });
    let body = readFileSync(f, 'utf8');
    if (isM && v1mMode === 'stale' && m[2] === 'latest.json') { const j = JSON.parse(body); j.builtAt = new Date(NOW - 76 * 60_000).toISOString(); body = JSON.stringify(j); }
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  }
  counts.other++;
  return realFetch(url, init);
};

async function engine(root) {
  const imp = (rel) => import(pathToFileURL(join(root, rel)).href);
  const R = await imp('scripts/road/road-forecast.mjs');
  const C = await imp('scripts/citytemp/city-temps.mjs');
  const S = await imp('src/pointForecast/cubeSource.ts');
  const O = await imp('src/sources/obsStore.ts');
  const F = await imp('src/pointForecast/fusion/fusionRelease.ts');
  return { R, C, S, O, F };
}
const { installNodeShims } = await import(pathToFileURL(join(CAND, 'scripts/punktarchiv/lib/nodeShims.mjs')).href);
installNodeShims();
const { pickCountry } = await import(pathToFileURL(join(CAND, 'src/pointForecast/countryOfPoint.ts')).href);
const { loadTerrainAtPoint } = await import(pathToFileURL(join(CAND, 'src/point/client/terrain.ts')).href);
const { buildGeo } = await import(pathToFileURL(join(CAND, 'scripts/road/build-fc-points.mjs')).href);
const B = await engine(BASE), K = await engine(CAND);
console.log(`base ${B.F.FUSION_NAME} · candidate ${K.F.FUSION_NAME} · candidate stage io: ${JSON.stringify(Object.fromEntries(Object.entries(K.F.fusionStageIo()).filter(([k]) => !/Source|stage/.test(k))))}`);

const held = JSON.parse(readFileSync(join(V1M, 'held.json'), 'utf8'));
const e2 = JSON.parse(readFileSync(join(E2, 'd0four-rows.json'), 'utf8')).rows;
const e2By = new Map(e2.map((r) => [r.s.id, r]));
const pick = (t) => ({ elevationM: t.elevationM, tpi500M: t.tpi500M, tpi2000M: t.tpi2000M, svf: t.svf, slopeDeg: t.slopeDeg, aspectDeg: t.aspectDeg, horizonDeg: t.horizonDeg, scales: t.scales, sinkDepthM: t.sinkDepthM });
// points: the 106 held-back mountain stations (as E2, station height as h_true) + lowland and valley places (DEM height)
const STN = held.stations.map((s) => { const c = pickCountry(s.lat, s.lon); return { id: s.id, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, country: ['DE', 'AT', 'CH', 'LI'].includes(c) ? c : 'AT', held: true }; });
const PLACES = [
  { id: 'Sölden', lat: 46.9655, lon: 11.0076 }, { id: 'Innsbruck', lat: 47.2692, lon: 11.4041 }, { id: 'Garmisch', lat: 47.4917, lon: 11.0955 },
  { id: 'Davos', lat: 46.8027, lon: 9.836 }, { id: 'Berlin', lat: 52.52, lon: 13.405 }, { id: 'Hamburg', lat: 53.5511, lon: 9.9937 },
  { id: 'Köln', lat: 50.9375, lon: 6.9603 }, { id: 'Wien', lat: 48.2082, lon: 16.3738 }, { id: 'Zürich', lat: 47.3769, lon: 8.5417 }, { id: 'München', lat: 48.1351, lon: 11.582 },
].map((p) => ({ ...p, name: p.id, country: pickCountry(p.lat, p.lon), held: false }));
const geoFile = join(E2, 'geo-held.json');
const geoHeld = JSON.parse(readFileSync(geoFile, 'utf8'));
const geoPlaces = await buildGeo(PLACES.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon })), { concurrency: 4 });
const geoDoc = { ...geoHeld, entries: [...(geoHeld.entries ?? []), ...(geoPlaces.entries ?? [])] };
const geoB = B.R.geoBackend(geoDoc), geoK = K.R.geoBackend(geoDoc);

// compared: the whole v2 block except notes and the wall-clock fields (timing.*, provenance.fetched.ms); fc.hours separately, whole
const strip = (v2) => { if (!v2) return 'null'; const c = structuredClone(v2); delete c.notes; delete c.timing; if (c.provenance?.fetched) delete c.provenance.fetched.ms; if (c.provenance) delete c.provenance.notes; return JSON.stringify(c); };
const notesOf = (fc) => JSON.stringify(fc.cube?.v2?.provenance?.notes ?? []);
function diffPaths(a, b, path = '', out = []) {
  if (out.length >= 12) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') { if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${path}: ${JSON.stringify(a)?.slice(0, 90)} | ${JSON.stringify(b)?.slice(0, 90)}`); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffPaths(a[k], b[k], `${path}.${k}`, out);
  return out;
}
const LIMIT = Number(args.limit ?? Infinity);
let shown = 0;
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
async function run(E, geo, p, ov, sw, mode = 'ok') {
  v1mMode = mode;
  E.S.clearCubeForecastCache(); E.O.resetObsMemo?.();
  const hook = E.C.obsHookOf(DATA, NOW);
  const io = { ...E.R.makeIo({ store: E.R.dirStore(DATA), cache: geo, nowMs: NOW }), obs: hook.obs, ...(ov ? { terrainOverride: ov } : {}), ...sw };
  let fc, err = null;
  try { fc = await E.S.getPointForecastFromCube({ lat: p.lat, lng: p.lon, country: p.country, hours: 49, pointSource: 'cube', includeRadarNowcast: true }, io); } catch (e) { err = String(e?.message ?? e); }
  v1mMode = 'ok';
  if (err) return { err };
  const v2 = fc.cube?.v2 ?? null;
  const steps = v2?.axis?.steps ?? [];
  const t0 = Math.floor(NOW / H) * H;
  const notes = fc.cube?.notes ?? [];
  return { raw: fc, s: strip(v2), hours: JSON.stringify(fc.hours), t: LEADS.map((h) => steps.find((x) => x.validAtMs === t0 + h * H)?.vars?.t2m?.mean ?? null),
    stage: notes.find((n) => n.startsWith('stage:fs — neueste Stufe')) ?? '', mtn: notes.find((n) => n.startsWith('obsMountain:')) ?? null, vca: notes.some((n) => n.startsWith('valleyCaseA:')) };
}

const tally = { P1n: [0, 0], P3n: [0, 0], P1: [0, 0], P2a: [0, 0], P2b: [0, 0], P3m: [0, 0], P3s: [0, 0], err: 0 };
const fails = [];
const stageSeen = new Set(), mtnNotes = { missing: new Set(), stale: new Set() };
let acted = { mtn: 0, valley: 0 };
for (const p of [...STN, ...PLACES].slice(0, LIMIT)) {
  const tr = await loadTerrainAtPoint(p.lat, p.lon, { decodeRgba: K.R.makeIo({ store: null, cache: geoK, nowMs: NOW }).terrain.decodeRgba, cache: geoK });
  const ov = p.held ? (tr && tr.elevationM != null ? { ...pick(tr), elevationM: p.elev } : null) : null;
  const base = await run(B, geoB, p, ov, {});
  const off = await run(K, geoK, p, ov, { valleyCaseA: false, obsMountain: false });
  const def = await run(K, geoK, p, ov, {});
  const both = await run(K, geoK, p, ov, { obsMountain: true, valleyCaseA: true });
  const f14v = await run(K, geoK, p, ov, { obsMountain: false });
  const miss = await run(K, geoK, p, ov, {}, 'missing');
  const stale = await run(K, geoK, p, ov, {}, 'stale');
  for (const r of [base, off, def, both, f14v, miss, stale]) if (r.err) { tally.err++; fails.push(`${p.id}: ERROR ${r.err}`); }
  if (base.err || off.err || def.err || both.err || f14v.err || miss.err || stale.err) continue;
  stageSeen.add(`base: ${base.stage.slice(0, 60)}`); stageSeen.add(`off: ${off.stage.slice(0, 80)}`); stageSeen.add(`def: ${def.stage.slice(0, 60)}`);
  const chk = (k, ok, why) => { tally[k][ok ? 0 : 1]++; if (!ok) fails.push(`${p.id} ${k}: ${why}`); };
  if (shown < 2 && (off.s !== base.s || miss.s !== f14v.s)) { shown++; console.log(`DIFF off/base ${p.id}:`); for (const l of diffPaths(JSON.parse(off.s), JSON.parse(base.s))) console.log(`  ${l}`); console.log(`DIFF miss/f14v ${p.id}:`); for (const l of diffPaths(JSON.parse(miss.s), JSON.parse(f14v.s))) console.log(`  ${l}`); }
  if (shown < 2 && def.s !== both.s) { shown++; console.log(`DIFF def/both ${p.id}:`); for (const l of diffPaths(JSON.parse(def.s), JSON.parse(both.s))) console.log(`  ${l}`); console.log(`DIFF off/base ${p.id}:`); for (const l of diffPaths(JSON.parse(off.s), JSON.parse(base.s))) console.log(`  ${l}`); console.log(`DIFF hours off/base: ${off.hours === base.hours}`); }
  chk('P1', off.s === base.s && off.hours === base.hours, `v2 ${sha(off.s)} vs ${sha(base.s)}`);
  chk('P1n', notesOf(off.raw).replace(' (Talregel per Schalter aus)', '') === notesOf(base.raw), 'notes differ beyond the stage label');
  { const drop = (fc) => JSON.stringify(JSON.parse(notesOf(fc)).filter((n) => !n.startsWith('obsMountain:'))); chk('P3n', drop(miss.raw) === drop(f14v.raw) && drop(stale.raw) === drop(f14v.raw) && JSON.parse(notesOf(f14v.raw)).every((n) => !n.startsWith('obsMountain:')), 'notes differ beyond the obsMountain line'); }
  chk('P2a', def.s === both.s && def.hours === both.hours, `v2 ${sha(def.s)} vs ${sha(both.s)}`);
  if (p.held) { const r = e2By.get(p.id); chk('P2b', !!r && JSON.stringify(r.both.t) === JSON.stringify(def.t), `t ${JSON.stringify(def.t)} vs E2 ${JSON.stringify(r?.both.t)}`); }
  chk('P3m', miss.s === f14v.s && miss.hours === f14v.hours, `v2 ${sha(miss.s)} vs ${sha(f14v.s)} note ${miss.mtn}`);
  chk('P3s', stale.s === f14v.s && stale.hours === f14v.hours, `v2 ${sha(stale.s)} vs ${sha(f14v.s)} note ${stale.mtn}`);
  if (shown <= 2 && p.held) console.log(`notes ${p.id}: miss=${miss.mtn} | stale=${stale.mtn} | def=${def.mtn?.slice(0, 120)}`);
  if (miss.mtn) mtnNotes.missing.add(miss.mtn.replace(/\d+ min/g, 'N min'));
  if (stale.mtn) mtnNotes.stale.add(stale.mtn.replace(/\d+ min/g, 'N min'));
  if (def.s !== f14v.s) acted.mtn++;
  if (f14v.s !== base.s) acted.valley++;
}
console.log(`points: ${STN.length} held mountain stations + ${PLACES.length} places (${PLACES.map((p) => p.id).join(', ')})`);
for (const [k, v] of Object.entries(tally)) if (k !== 'err') { const [ok, bad] = v; console.log(`${k}: ${ok} equal, ${bad} different`); }
console.log(`errors (throws): ${tally.err}`);
console.log(`points where the mountain part changes the forecast: ${acted.mtn}; where the valley rule changes it vs Fusion 14: ${acted.valley}`);
console.log('stage labels seen:'); for (const s of stageSeen) console.log(`  ${s}`);
console.log('obsMountain note, v1m missing:'); for (const s of mtnNotes.missing) console.log(`  ${s}`);
console.log('obsMountain note, v1m stale:'); for (const s of mtnNotes.stale) console.log(`  ${s}`);
console.log(`requests v1 ${counts.v1} v1m ${counts.v1m} other ${counts.other}`);
if (fails.length) { console.log('FAILS:'); for (const f of fails.slice(0, 30)) console.log(`  ${f}`); process.exit(1); }
