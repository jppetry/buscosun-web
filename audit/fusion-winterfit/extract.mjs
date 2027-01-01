// fusion-winterfit: rows for the refit, taken from the engine itself (the exact input of the learned stage). Read-only on archive and hindcast.
//   node --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs --import ./audit/fusion-winterfit/tap-register.mjs \
//     audit/fusion-winterfit/extract.mjs truth|archive|hindcast <part> <parts> <outDir> [limit]
// One Float32 row per point and native step: COLS below. No station product, no measurement, no nowcast goes in.
import { readFileSync, writeFileSync, appendFileSync, readdirSync, existsSync } from 'node:fs'; import { join } from 'node:path';
const [mode, part, parts, out, limit] = process.argv.slice(2), P = +part, N = +parts, H = 3_600_000;
const ARCH = ['C:/dev/buscosun-archiv', join(out, 'archiv-neu')], HC = 'C:/dev/buscosun-hindcast';
const A = await import('../../scripts/fusionfit/lib/archiveAdapter.mjs'), RP = await import('../../scripts/pruefstand/lib/replay.mjs');
const feat = RP.features().byPoint, ids = Object.keys(feat).filter((id) => ['DE', 'AT', 'CH', 'LI'].includes(feat[id].country) && !feat[id].flags.includes('noTerrain')).sort();
const V = ['t', 'td', 'u', 'v', 'gust', 'clct'], V3 = ['t', 'td', 'gust', 'clct'];
export const COLS = ['src', 'pt', 'issueH', 'validH', 'tier', 'route', 'lead', 'dh', 'dTsfc', 'srcCount', 'rule', ...V.map((v) => `k_${v}`), ...V.map((v) => `sd_${v}`), ...['t', 'u', 'v'].map((v) => `se_${v}`), ...V.map((v) => `c_${v}`), ...V.map((v) => `m_${v}`), ...V.map((v) => `s_${v}`), ...V.map((v) => `y_${v}`), 'y_ff', ...Array.from({ length: 33 }, (_, i) => `z${i}`)];
const day = /^\d{4}-\d\d-\d\d$/;
const all = ARCH.filter(existsSync).flatMap((r) => readdirSync(r).filter((d) => day.test(d)).map((d) => ({ r, d }))).sort((a, b) => (a.d < b.d ? -1 : 1)).flatMap(({ r, d }) => { const f = readdirSync(join(r, d)).filter((x) => /^\d{4}\.json\.gz$/.test(x)).sort(); return f.length ? [{ day: d, path: join(r, d, f.at(-1)) }] : []; });
if (mode === 'truth') {
  const t = {};
  for (const [i, s] of all.entries()) if (i % N === P) for (const [id, r] of A.archiveTruth(A.readArchiveSlot(s.path), (x) => feat[x]?.country ?? null)) for (const q of r.rows) (t[id] ??= {})[q.ms] = [q.t, q.td, q.u, q.v, q.fxh, q.n, q.ff];
  writeFileSync(join(out, `truth-${P}.json`), JSON.stringify(t)); process.exit(0);
}
const { loadRegister, withTablePaths } = await import('../../scripts/pruefstand/lib/register.mjs');
const reg = withTablePaths(loadRegister('fusion-16')), tables = RP.loadTables(reg), eng = await RP.loadEngine('C:/dev/buscosun-web');
let buf = [], nRow = 0; const W = COLS.length, bin = join(out, `rows-${mode}-${P}.f32`);
if (mode !== 'truth') writeFileSync(bin, '');
const flush = () => { const flat = new Float32Array(buf.length * W); buf.forEach((r, i) => flat.set(r, i * W)); appendFileSync(bin, Buffer.from(flat.buffer)); buf = []; };
const fin = (x) => (x == null || !Number.isFinite(x) ? NaN : x);
const take = (src, pi, issueMs, yOf) => {
  for (const x of globalThis.__wTap) {
    if (x.leadH <= 0) continue; const y = yOf(x.ms); if (!y) continue; const s = x.sit, se = s.sigEns, c = s.muC ?? {};
    buf.push(Float32Array.from([src, pi, Math.round(issueMs / H), Math.round(x.ms / H), +x.tier[1], x.route, x.leadH, s.dhM, fin(s.dTsfcK), fin(s.srcCount), fin(x.rule), ...V.map((v) => fin(s.k[v])), ...V.map((v) => fin(s.sigDiv[v])), fin(se.t), fin(se.u), fin(se.v), ...V.map((v) => fin(c[v])), ...V.map((v) => fin(x.mu[v])), ...V.map((v) => fin(x.sig[v])), ...y.map(fin), ...s.z])); nRow++;
  }
};
const extra = (row) => ({ learned: tables.learned, learnedClima: A.losoClimaProduct(tables.loso ?? tables.learned, row) });
const opts = { ...reg.options, hourly: false, tail: false };
if (mode === 'archive') {
  const truth = {}; for (const f of readdirSync(out).filter((f) => /^truth-\d+\.json$/.test(f))) for (const [id, m] of Object.entries(JSON.parse(readFileSync(join(out, f))))) Object.assign(truth[id] ??= {}, m);
  for (const s of all.filter((_, i) => i % N === P).slice(0, limit ? +limit : undefined)) {
    const slot = A.readArchiveSlot(s.path), fl = Math.floor(slot.slotAtMs / H) * H;
    ids.forEach((id, pi) => {
      if (!truth[id]) return; const row = { ...feat[id], id }, cube = {};
      for (const t of ['t1', 't2', 't3']) { const ser = A.archiveSeries(slot, t, id); if (ser) cube[t] = ser; } if (!Object.keys(cube).length) return;
      globalThis.__wTap = [];
      eng.fuseCubePoint(A.inputFromArchive(slot, row, { cube, clima: eng.clima, ...extra(row), nowMs: slot.slotAtMs, window: { fromMs: fl, toMs: fl + 336 * H, stepH: 1 } }), opts);
      take(1, pi, slot.slotAtMs, (ms) => truth[id][ms]);
    });
    flush(); process.stderr.write(`${s.day}:${nRow} `);
  }
} else {
  // src 2 = whole runs (17.06.–13.09.2026), 3 = day 0 / dyn proxies for January–June 2026 (never before 2025-09-01: the vault of the bench)
  const { seriesFromSlotTier, inputFromSlot } = await import('../../scripts/fusionfit/lib/slotAdapter.mjs'), { truthReader } = await import('../../scripts/fusionfit/lib/truthJoin.mjs'), { windComponents } = await import('../../src/point/fusionFit/features.ts');
  const truth = truthReader(HC), days = readdirSync(join(HC, 'slots')).filter((d) => d >= '2026-01-01' && d <= '2026-09-13').sort(), jobs = [];
  days.forEach((d, i) => { if (d >= '2026-06-17') jobs.push([d, ['0000', '0600', '1200', '1800'][i % 4], 2]); else if (i % 2 === 0) jobs.push([d, '0000', 3]); });
  for (const [d, h, src] of jobs.filter((_, i) => i % N === P).slice(0, limit ? +limit : undefined)) {
    const path = join(HC, 'slots', d, `${h}.json.gz`); if (!existsSync(path)) { process.stderr.write(`fehlt ${d}/${h} `); continue; }
    const slot = RP.readHindcastSlot(path), t0 = slot.slotAtMs, day0 = slot.cube.t1?.route === 'day0';
    ids.forEach((id, pi) => {
      const row = { ...feat[id], id }, cube = {}; for (const t of ['t1', 't2', 't3']) if (slot.cube[t]) { const ser = seriesFromSlotTier(slot, t, id); if (ser) cube[t] = ser; } if (!Object.keys(cube).length) return;
      const calls = []; if (day0 && cube.t1) { for (let b = 0; b < 8; b += 2) calls.push([t0 + b * 3 * H, { t1: cube.t1 }, 2]); const { t1, ...rest } = cube; if (Object.keys(rest).length) calls.push([t0, rest, 336]); } else calls.push([t0, cube, 336]);
      for (const [now, c, span] of calls) {
        globalThis.__wTap = [];
        eng.fuseCubePoint({ ...inputFromSlot(slot, row, c, eng.clima, { nowMs: now, window: { fromMs: now, toMs: now + span * H, stepH: 1 } }), country: row.country, ...extra(row) }, opts);
        take(src, pi, now, (ms) => { const o = truth.at(id, ms); if (!o) return null; const w = Number.isFinite(o.ff) && Number.isFinite(o.dd) ? windComponents(o.ff, o.dd) : null; return [o.t, o.td, w?.u, w?.v, o.fx, o.n, o.ff]; });
      }
    });
    flush(); process.stderr.write(`${d}/${h}:${nRow} `);
  }
}
writeFileSync(join(out, `rows-${mode}-${P}.json`), JSON.stringify({ cols: COLS, rows: nRow, ids }));
console.log(`\n${mode} ${P}/${N}: ${nRow} Zeilen × ${W}`);
