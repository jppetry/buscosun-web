// D1 part 2: the temperature chain of buscosun Fusion 14 at one lead for a few points (needs --import tap-register.mjs).
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a, true]; }));
const CAND = args.cand, DATA = args.data, NOW = Date.parse(args.now), H = 3_600_000, OUT = args.out;
const LEAD = +(args.lead ?? 24);
const imp = (rel) => import(pathToFileURL(join(CAND, rel)).href);
const { installNodeShims } = await imp('scripts/punktarchiv/lib/nodeShims.mjs'); installNodeShims();
const R = await imp('scripts/road/road-forecast.mjs');
const C = await imp('scripts/citytemp/city-temps.mjs');
const S = await imp('src/pointForecast/cubeSource.ts');
const { buildGeo } = await imp('scripts/road/build-fc-points.mjs');
const { loadTerrainAtPoint } = await imp('src/point/client/terrain.ts');

const POINTS = [
  { id: 'Sölden (20-point setup)', lat: 46.966, lon: 11.007, country: 'AT', hStation: null, obs: -9.5, obsFrom: 'tirol:80b5d623 Sölden 1382 m, 0.7 km' },
  { id: 'See im Paznaun', lat: null, lon: null, country: 'AT', sid: 'tirol:03c7082d-58b8-235e-8824-771427b02cc5', obs: -4.4 },
  { id: 'Ginzling', lat: null, lon: null, country: 'AT', sid: 'tirol:524d0fb1-f539-5684-9c91-a00aeaf2baba', obs: -3.2 },
];
const cat = JSON.parse(readFileSync(join(DATA, 'glacier', 'v1', 'stn', 'stations.json'), 'utf8'));
const all = [...cat.stations, ...(cat.ext?.stations ?? [])];
for (const p of POINTS) if (p.sid) { const s = all.find((x) => x.id === p.sid); Object.assign(p, { lat: s.lat, lon: s.lon, hStation: s.elev }); }
const geoFile = join(args.geo, 'geo-decomp.json');
const geoDoc = existsSync(geoFile) ? JSON.parse(readFileSync(geoFile, 'utf8')) : await buildGeo(POINTS.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon })), { concurrency: 3 });
writeFileSync(geoFile, JSON.stringify(geoDoc));
const geo = R.geoBackend(geoDoc);
const io0 = { ...R.makeIo({ store: R.dirStore(DATA), cache: geo, nowMs: NOW }), obs: C.obsHookOf(DATA, NOW).obs, ...(args.valley === '1' ? { valleyCaseA: true } : {}) };
console.log(`valleyCaseA: ${io0.valleyCaseA === true ? 'on (CubeIo.valleyCaseA: true)' : 'off'}`);
const t0 = Math.floor(NOW / H) * H, vMs = t0 + LEAD * H;
const r2 = (x) => (x == null || !Number.isFinite(x) ? '—' : (Math.round(x * 100) / 100).toFixed(2));
for (const p of POINTS) {
  let io = io0;
  if (p.hStation != null) {
    const tr = await loadTerrainAtPoint(p.lat, p.lon, { decodeRgba: io0.terrain.decodeRgba, cache: geo });
    io = { ...io0, terrainOverride: { elevationM: p.hStation, tpi500M: tr.tpi500M, tpi2000M: tr.tpi2000M, svf: tr.svf, slopeDeg: tr.slopeDeg, aspectDeg: tr.aspectDeg, horizonDeg: tr.horizonDeg, scales: tr.scales, sinkDepthM: tr.sinkDepthM } };
  }
  S.clearCubeForecastCache();
  globalThis.__tapPreps = []; globalThis.__tapResult = null;
  const fc = await S.getPointForecastFromCube({ lat: p.lat, lng: p.lon, country: p.country, hours: 49, pointSource: 'cube', includeRadarNowcast: true }, io);
  const pr = globalThis.__tapPreps.filter((x) => x.ms === vMs).at(-1);
  const res = globalThis.__tapResult;
  const st = res.steps.find((s) => s.validAtMs === vMs);
  const v2s = fc.cube.v2.axis.steps.find((s) => s.validAtMs === vMs);
  const anc = st.members.find((m) => m.anchor)?.anchor ?? null;
  const w = st.weights?.temperature ?? null;
  const smp = (st.samples ?? []).map((s) => ({ src: s.source, t: s.temperature, elev: s.sourceElevation ?? null }));
  console.log(`\n### ${p.id}  lat ${p.lat} lon ${p.lon}  hTrue ${r2(res.point.hTrue)} m  valid ${new Date(vMs).toISOString()} (lead ${LEAD} h, tier ${st.tier})  measured ${p.obs} °C${p.obsFrom ? ` (${p.obsFrom})` : ''}`);
  console.log(`  terrain: tpi500 ${r2(res.point.terrain?.tpi500M)} tpi2000 ${r2(res.point.terrain?.tpi2000M)} svf ${r2(res.point.terrain?.svf)} sinkDepth ${r2(res.point.terrain?.sinkDepthM)}`);
  console.log(`  models in the cell: ${(pr.sources ?? []).join(', ')}`);
  console.log(`  1 raw cell T̄ (cube, blend of the models at the cell's model height): ${r2(pr.rawT)} °C at hModEff ${r2(pr.rawH)} m · t850 ${r2(pr.rawT850)}`);
  if (pr.grid) console.log(`  2 PAP 3 grid (2×2, weights by distance/height): T ${r2(pr.grid.t)} °C at hModEff ${r2(pr.grid.h)} m · cells ${JSON.stringify((pr.grid.w ?? []).map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v]))))}`);
  console.log(`     member T after the grid: ${r2(pr.tGrid)} °C`);
  const v = pr.vertical;
  console.log(`  3 PAP 4 vertical: case ${v?.case} · dh ${r2(v?.dhM)} m · ΔT ${r2(v?.deltaK)} K · γ ${r2(v?.gammaPerM * 1000)} K/km · surfaceBased ${v?.surfaceBased} · poolDepth ${r2(v?.poolDepthM)} m · flags ${v?.flags?.join(',') || '—'} · profile ${JSON.stringify(pr.prof)} → ${r2(pr.tVert)} °C`);
  console.log(`  4 PAP 5 terrain terms: dTcap ${r2(pr.terr?.dTcapK)} K · dTuhi ${r2(pr.terr?.dTuhiK)} K → ${r2(pr.tTerr)} °C`);
  console.log(`  5 learned stage (Form K, replaces the member mean): input k.t ${r2(pr.sit?.kT)} · dh ${r2(pr.sit?.dhM)} · dTsfc ${r2(pr.sit?.dTsfcK)} · μ_c ${r2(pr.sit?.muC)} · route ${pr.sit?.route} → ${r2(pr.learned)} °C (σ ${r2(pr.learnedSigmaT)})`);
  console.log(`  6 anchor: ${anc ? `${anc.pairs} pairs (${anc.sources.join(',')}), offset T (obs − model, at obs time) ${r2(anc.offsetK)} K, representativity ${r2(anc.fraction)}, term at this lead ${r2(anc.termK)} K` : 'none'}`);
  console.log(`     samples into the combination: ${JSON.stringify(smp.map((s) => ({ ...s, t: s.t != null ? +s.t.toFixed(2) : null })))}`);
  console.log(`  7 combination weights T: ${w ? `${JSON.stringify(w.members.map((m) => ({ tag: m.tag, w: +m.w.toFixed(3) })))} · prior share 1−β ${r2(1 - w.beta)}` : '—'} · rawMu ${r2(st.fused?.temperature?.rawMu)} · dist μ ${r2(st.fused?.temperature?.dist?.mu)}`);
  console.log(`  8 station value: ${st.post?.stationValue?.t ? JSON.stringify(st.post.stationValue.t) : 'none'} · stationReason: ${res.provenance?.stationReason ?? fc.cube.v2.provenance.stationReason ?? '—'}`);
  console.log(`  ⇒ output t2m mean ${r2(v2s.vars.t2m.mean)} °C · error ${r2(v2s.vars.t2m.mean - p.obs)} K · v2 members ${JSON.stringify(v2s.vars.t2m.members)}`);
  // the chain over the whole run: same steps at lead 0, 6, 12, 18, 24 for context
  const row = (L) => { const q = globalThis.__tapPreps.filter((x) => x.ms === t0 + L * H).at(-1); const s2 = fc.cube.v2.axis.steps.find((s) => s.validAtMs === t0 + L * H); return q ? `+${L}: raw ${r2(q.rawT)}@${Math.round(q.rawH)} grid ${r2(q.tGrid)} vert ${r2(q.tVert)} (${q.vertical?.case} ${r2(q.vertical?.deltaK)}) terr ${r2(q.tTerr)} learned ${r2(q.learned)} out ${r2(s2?.vars?.t2m?.mean)}` : `+${L}: (interpolated step)`; };
  console.log(`  run: ${[0, 3, 6, 9, 12, 15, 18, 21, 24, 27].map(row).join(' | ')}`);
}
