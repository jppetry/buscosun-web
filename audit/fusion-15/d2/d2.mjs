// D2 — the valley cold error of buscosun Fusion (measurement only). ONE process, no Prüfstand workers.
//   node --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs [--import <d2>/register.mjs] \
//        <d2>/d2.mjs --mode=selftest|count|groups|probe|run --out=<d2> [--freeze=<sha256 of freeze.json>]
// Engine: the Prüfstand worktree of fusion-12x (= buscosun Fusion 13; for T without measurements, RUC and station product the same
// numbers as 14), its register options and tables (sha256-checked). Chain on the cube alone: no station product, no nowcast, no
// measurements (as track R). Truth: W1 (temperature at the valid stamp). The vault [2024-04-01, 2025-08-31] is never read.
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { freemem } from 'node:os';
import { createHash } from 'node:crypto';

const REPO = 'C:/dev/buscosun-web';
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const OUT = args.out, MODE = args.mode;
const H = 3_600_000, DAY = 86_400_000, GB = 1024 ** 3;
const MIN_FREE = 3 * GB;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const W = (p, v) => writeFileSync(p, JSON.stringify(v));
const log = (m) => console.error(`[d2 ${new Date().toISOString().slice(11, 19)}] ${m}`);
const memOk = () => freemem() >= MIN_FREE;

const imp = (rel) => import(`file:///${REPO}/${rel}`);
const { loadProtocol } = await imp('scripts/pruefstand/lib/protokoll.mjs');
const { loadRegister, withTablePaths, engineRoot } = await imp('scripts/pruefstand/lib/register.mjs');
const RP = await imp('scripts/pruefstand/lib/replay.mjs');
const { archiveIssues } = await imp('scripts/pruefstand/lib/konserven.mjs');
const { openW1, truthValue } = await imp('scripts/pruefstand/lib/wahrheit.mjs');
const A = await imp('scripts/fusionfit/lib/archiveAdapter.mjs');
const { seriesFromSlotTier, inputFromSlot } = await imp('scripts/fusionfit/lib/slotAdapter.mjs');

// ── frozen constants (copied into freeze.json; the run refuses a different file) ──────────────────────────────────────────
export const D2 = Object.freeze({
  version: 'fusion-12x',
  vault: ['2024-04-01', '2025-08-31'],
  seasons: {
    'W23/24': { track: 'hindcast', from: '2023-12-01', to: '2024-02-29', inSample: false },
    'S2023': { track: 'hindcast', from: '2023-06-01', to: '2023-08-31', inSample: false },
    'W25/26': { track: 'hindcast', from: '2025-12-01', to: '2026-02-28', inSample: true },
    'S2026': { track: 'hindcast', from: '2026-06-01', to: '2026-08-31', inSample: true },
    'H2026': { track: 'archive', from: '2026-09-14', to: '2026-10-27', inSample: false },
  },
  runRouteHoursUtc: [0, 12],                 // set: summer 2026 route "run" — two of the eight issues per day (runtime)
  leads: [1, 48],                           // the protocol's hourly range; day-0 issues give 1–2 h only
  valleyBelowM: 200, controlWithinM: 100,
  valleyBins: [[200, 400], [400, 600], [600, Infinity]],
  dhEdges: [-600, -400, -200, -100, 100, 200, 400, 600],
  stab: { stableBelowK: -3, unstableAboveK: 1 },
  limitRows: 1000,
  hourBlockH: 3,
  bootstrap: { resamples: 2000, seed: 20261128, level: 0.9 },
  verdict: { valleyGainK: 0, controlWorseMaxK: 0.02, decidingTrack: 'archive', rules: { a: 'a', b: 'b', ab: 'ab', c: 'std' } },
});
const dhBin = (dh) => { if (dh == null || !Number.isFinite(dh)) return 'unknown'; const e = D2.dhEdges; if (dh < e[0]) return `<${e[0]}`; for (let i = 0; i < e.length - 1; i++) if (dh < e[i + 1] || (i === e.length - 2 && dh <= e[i + 1])) return `${e[i]}..${e[i + 1]}`; return `>${e[e.length - 1]}`; };
const stabOf = (k) => (k == null || !Number.isFinite(k) ? 'unknown' : k < D2.stab.stableBelowK ? 'stable' : k > D2.stab.unstableAboveK ? 'unstable' : 'neutral');
const inVault = (ms) => ms >= Date.parse(`${D2.vault[0]}T00:00:00Z`) && ms < Date.parse(`${D2.vault[1]}T00:00:00Z`) + DAY;

// ── mode count: training rows of the learned table per tier × dh bin × stability (cases v1 = the fit's input) ───────────
if (MODE === 'count') {
  const { readCases } = await imp('scripts/fusionfit/lib/casesio.mjs');
  const { Z850_STD_M } = await imp('src/point/fusionFit/features.ts');
  const root = 'C:/dev/buscosun-hindcast/cases/v1';
  const reg = withTablePaths(loadRegister(D2.version));
  const L = J(reg.tables.learned.path);
  const months = L.inputs?.months ?? readdirSync(root);
  const cnt = {};   // `${tier}|${bin}|${stab}` → { n, sumE, sumAbsE } with E = obs − PAP4 point value (m_t − 6.5 K/km · v_dh)
  let total = 0;
  for (const m of months) for (const tier of ['t1', 't2', 't3']) {
    const f = join(root, m, `${tier}.cas.gz`); if (!existsSync(f)) continue;
    const t0 = Date.now();
    await readCases(f, {
      columns: ['tier', 'obs_t', 'm_t', 'v_dh', 'c_t2m', 'c_t850', 'c_hModEff'], onBatch: (c, n) => {
        for (let r = 0; r < n; r++) {
          const o = c.obs_t[r], mt = c.m_t[r]; if (!(o === o) || !(mt === mt)) continue;
          const dh = c.v_dh[r];
          const k = (c.c_t2m[r] === c.c_t2m[r] && c.c_t850[r] === c.c_t850[r] && c.c_hModEff[r] === c.c_hModEff[r]) ? c.c_t2m[r] - (c.c_t850[r] + 0.0065 * (Z850_STD_M - c.c_hModEff[r])) : null;
          const key = `${tier}|${dhBin(dh === dh ? dh : null)}|${stabOf(k)}`;
          const e = dh === dh ? o - (mt - 0.0065 * dh) : NaN;
          const x = cnt[key] ?? (cnt[key] = { n: 0, nE: 0, sumE: 0, sumAbsE: 0 });
          x.n++; total++;
          if (e === e) { x.nE++; x.sumE += e; x.sumAbsE += Math.abs(e); }
        }
      },
    });
    log(`count ${m}/${tier} ${((Date.now() - t0) / 1000).toFixed(0)} s · total ${total} · free ${(freemem() / GB).toFixed(1)} GB`);
    if (!memOk()) { log('ABBRUCH: unter 3 GB frei'); process.exit(3); }
  }
  W(join(OUT, 'counts.json'), { kind: 'd2/counts', learned: { sha256: reg.tables.learned.sha256, months, rowsInTable: L.inputs?.rows ?? null }, rule: 'rows of cases v1 with finite obs_t and m_t; dh = v_dh (PAP 4); stability = dTsfcProxy of the nearest cell (c_t2m, c_t850, c_hModEff); E = obs_t − (m_t − 0.0065·v_dh)', dhEdges: D2.dhEdges, stab: D2.stab, total, cells: cnt });
  log(`counts.json: ${total} rows`);
  process.exit(0);
}

// ── mode freeze: rule text, inputs, code and constants — before the first scored run ────────────────────────────────
if (MODE === 'freeze') {
  const files = Object.fromEntries(['d2-regel.md', 'counts.json', 'groups.json', 'd2.mjs', 'hooks.mjs', 'register.mjs'].map((f) => [f, sha(readFileSync(join(OUT, f)))]));
  const doc = { kind: 'd2/freeze', frozenAt: new Date().toISOString(), note: 'D2: regel, eingaben, code und konstanten vor dem ersten gewerteten lauf', files, constants: JSON.parse(JSON.stringify(D2, (k, v) => (v === Infinity ? 'Infinity' : v))) };
  writeFileSync(join(OUT, 'freeze.json'), JSON.stringify(doc, null, 1));
  console.log(sha(readFileSync(join(OUT, 'freeze.json'))));
  process.exit(0);
}

// ── engine, tables, protocol, truth ─────────────────────────────────────────────────────────────────────────────────
const proto = loadProtocol();
const reg = withTablePaths(loadRegister(D2.version));
const { root } = engineRoot(reg);
const eng = await RP.loadEngine(root);
const D = await import(`file:///${root.replace(/\\/g, '/')}/src/pointForecast/fusion/dist.ts`);
const tables = RP.loadTables(reg);
const feat = RP.features().byPoint;
const scored = proto.scored;
const sIdxOf = new Map(scored.map((s, i) => [s.id, i]));
const climaOf = (row, heldOut) => (heldOut && reg.climaHeldOut === 'loso') ? A.losoClimaProduct(tables.loso ?? tables.learned, row) : tables.clima;
const opts = { ...reg.options, hourly: true, tail: true };
log(`engine ${root} · ${scored.length} stations · options ${Object.keys(reg.options).length}`);

// issues per season
const IX = J('C:/dev/buscosun-hindcast/index-slots.json');
function issuesOf(name) {
  const s = D2.seasons[name], fromMs = Date.parse(`${s.from}T00:00:00Z`), toMs = Date.parse(`${s.to}T00:00:00Z`) + DAY;
  if (s.track === 'archive') return archiveIssues().filter((x) => x.issueMs >= fromMs && x.issueMs < toMs).map((x) => ({ ...x, season: name, track: 'archive', kind: 'archive' }));
  const out = [];
  for (const [k, v] of Object.entries(IX)) {
    const day = k.slice(0, 10), hh = +k.slice(11, 13), ms = Date.parse(`${day}T${k.slice(11, 13)}:00:00Z`);
    if (ms < fromMs || ms >= toMs) continue;
    const r = v.facts?.t1?.route;
    if (r === 'day0' && hh === 0) out.push({ season: name, track: 'hindcast', kind: 'day0', issueMs: ms, day, path: `C:/dev/buscosun-hindcast/slots/${k}` });
    else if (r === 'run' && D2.runRouteHoursUtc.includes(hh)) out.push({ season: name, track: 'hindcast', kind: 'run', issueMs: ms, day, path: `C:/dev/buscosun-hindcast/slots/${k}` });
  }
  return out.sort((a, b) => a.issueMs - b.issueMs);
}
for (const n of Object.keys(D2.seasons)) for (const i of issuesOf(n)) if (inVault(i.issueMs) || inVault(i.issueMs + 49 * H)) throw new Error(`vault: ${n} ${i.day}`);

/** The calls of one issue for one station: [{ input, keep(leadH, tier) }]. */
function callsOf(issue, slot, st) {
  const row = feat[st.id]; if (!row) return [];
  const t0 = issue.issueMs, clima = eng.clima;
  const extra = { country: row.country ?? null, learned: tables.learned, learnedClima: climaOf(row, st.role === 'B'), ...(tables.stack ? { stack: tables.stack } : {}) };
  if (issue.kind === 'archive') {
    const cube = {}; for (const t of ['t1', 't2', 't3']) { const ser = A.archiveSeries(slot, t, st.id); if (ser) cube[t] = ser; }
    if (!Object.keys(cube).length) return [];
    const input = A.inputFromArchive(slot, row, { cube, station: null, stationReason: 'D2: ohne Stationsprodukt', nowcast: [], covering: [], obs: null, clima, learned: tables.learned, learnedClima: extra.learnedClima, ...(tables.stack ? { stack: tables.stack } : {}), nowMs: slot.slotAtMs, window: { fromMs: t0, toMs: t0 + D2.leads[1] * H, stepH: 1 } });
    return [{ input, keep: () => true }];
  }
  const series = {}; for (const t of ['t1', 't2', 't3']) if (slot.cube[t]) { const ser = seriesFromSlotTier(slot, t, st.id); if (ser) series[t] = ser; }
  if (issue.kind === 'day0') { if (!series.t1) return []; return [{ input: { ...inputFromSlot(slot, row, { t1: series.t1 }, clima, { nowMs: t0, window: { fromMs: t0, toMs: t0 + 2 * H, stepH: 1 } }), ...extra }, keep: (L) => L <= 2 }]; }
  if (!Object.keys(series).length) return [];
  return [{ input: { ...inputFromSlot(slot, row, series, clima, { nowMs: t0, window: { fromMs: t0, toMs: t0 + D2.leads[1] * H, stepH: 1 } }), ...extra }, keep: () => true }];
}
const readSlot = (issue) => (issue.kind === 'archive' ? A.readArchiveSlot(issue.path) : RP.readHindcastSlot(issue.path));
const meanT = (st) => { const d = st?.fused?.temperature?.dist; return d ? D.meanOf(d) : NaN; };

/** One variant: globals set, every call, per native step { lead, tier, out, prep }. */
function runVariant(issue, slot, st, v, skipFn) {
  globalThis.__d2NoVertical = v === 'std' ? true : undefined;
  globalThis.__d2RuleA = v === 'a' || v === 'ab' ? true : undefined;
  globalThis.__d2SkipLearned = v === 'noL' ? () => true : (v === 'b' || v === 'ab') ? skipFn : undefined;
  const steps = new Map();
  for (const c of callsOf(issue, slot, st)) {
    globalThis.__d2Preps = [];
    const res = eng.fuseCubePoint(c.input, opts);
    const preps = new Map(globalThis.__d2Preps.map((p) => [p.ms, p]));
    for (const s of res.steps) {
      const L = (s.validAtMs - issue.issueMs) / H;
      if (!Number.isInteger(L) || L < D2.leads[0] || L > D2.leads[1] || s.interpolated || !s.fused || !c.keep(L)) continue;
      const p = preps.get(s.validAtMs); if (!p) continue;
      steps.set(s.validAtMs, { L, tier: s.tier, out: meanT(s), p });
    }
  }
  globalThis.__d2NoVertical = globalThis.__d2RuleA = globalThis.__d2SkipLearned = globalThis.__d2Preps = undefined;
  return steps;
}

// ── mode selftest: the hooks with no switch set change nothing (compare against a process without the hook) ─────────────
if (MODE === 'selftest') {
  const iss = issuesOf('H2026')[3], slot = readSlot(iss), hooked = !!args.hooked;
  const out = {};
  for (const st of scored.slice(0, 25)) for (const c of callsOf(iss, slot, st)) { const r = eng.fuseCubePoint(c.input, opts); out[st.id] = sha(JSON.stringify(r.steps.map((s) => [s.validAtMs, s.fused?.temperature?.dist ?? null, s.fused?.windSpeed?.dist ?? null, s.fused?.precipitation?.dist ?? null]))); }
  W(join(OUT, `selftest-${hooked ? 'hooked' : 'plain'}.json`), out);
  log(`selftest ${hooked ? 'hooked' : 'plain'}: ${Object.keys(out).length} stations`);
  process.exit(0);
}

// ── mode groups: model elevation of each station's stage-1 cell (raw nearest cell hModEff, median over the steps) ────────
if (MODE === 'groups') {
  const res = {};
  for (const [track, season] of [['hindcast', 'S2026'], ['archive', 'H2026']]) {
    // archive: the first issue with every point (schema 1 before 24.09. carries 243 of 405 points)
    const iss = issuesOf(season).find((i) => (track === 'archive' ? i.day >= '2026-09-24' : i.kind === 'run')), slot = readSlot(iss);
    const g = {};
    for (const st of scored) {
      const steps = [...runVariant(iss, slot, st, 'base', null).values()].filter((x) => x.tier === 't1' && Number.isFinite(x.p.rawH));
      if (!steps.length) continue;
      const hs = steps.map((x) => x.p.rawH).sort((a, b) => a - b), cellH = hs[hs.length >> 1], row = feat[st.id];
      const dh = row.elevM - cellH;
      g[st.id] = { name: st.name, country: row.country, lat: row.lat, lon: row.lon, elevM: row.elevM, cellH, dh, group: dh <= -D2.valleyBelowM ? 'valley' : Math.abs(dh) <= D2.controlWithinM ? 'control' : null };
    }
    res[track] = { issue: iss.path, stations: g };
    log(`groups ${track}: ${Object.values(g).filter((x) => x.group === 'valley').length} valley, ${Object.values(g).filter((x) => x.group === 'control').length} control of ${Object.keys(g).length}`);
  }
  W(join(OUT, 'groups.json'), { kind: 'd2/groups', rule: `dh = station elevation − median hModEff of the nearest stage-1 cell (first issue of the track); valley dh ≤ −${D2.valleyBelowM} m, control |dh| ≤ ${D2.controlWithinM} m`, ...res });
  process.exit(0);
}

// ── shared for probe and run ─────────────────────────────────────────────────────────────────────────────────────────
const groups = J(join(OUT, 'groups.json'));
const counts = J(join(OUT, 'counts.json'));
const skipFn = (ctx) => { const c = counts.cells[`${ctx.tier}|${dhBin(ctx.dhM)}|${stabOf(ctx.dTsfcK)}`]; return !c || c.n < D2.limitRows; };
const VARIANTS = ['base', 'std', 'noL', 'a', 'b', 'ab'];
const binOfStation = (g) => (g.group === 'control' ? 'control' : (() => { const d = -g.dh; for (const [lo, hi] of D2.valleyBins) if (d >= lo && d < hi) return `${lo}-${hi === Infinity ? '' : hi}`; return 'valley?'; })());

if (MODE === 'probe') {
  const iss = issuesOf('S2026').find((i) => i.kind === 'run'), slot = readSlot(iss);
  const sts = scored.filter((s) => groups.hindcast.stations[s.id]?.group);
  const t0 = Date.now(); let calls = 0;
  const differ = Object.fromEntries(VARIANTS.map((v) => [v, 0])); let stepsN = 0, caseC = 0, skipB = 0;
  const pick = [...sts.filter((s) => groups.hindcast.stations[s.id].group === 'valley').slice(0, 10), ...sts.filter((s) => groups.hindcast.stations[s.id].group === 'control').slice(0, 10)];
  for (const st of pick) {
    const R = {};
    for (const v of VARIANTS) { R[v] = runVariant(iss, slot, st, v, skipFn); calls++; }
    for (const [ms, b] of R.base) { stepsN++; if (b.p.vCase === 'C') caseC++; for (const v of VARIANTS) if (R[v].get(ms) && R[v].get(ms).out !== b.out) differ[v]++; }
    for (const [, x] of R.b) if (x.p.skip) skipB++;
  }
  log(`probe Gegenprobe: ${stepsN} steps, case C ${caseC}, steps where the variant differs from base: ${JSON.stringify(differ)}, rule (b) skips ${skipB}, rule (a) hits ${globalThis.__d2RuleAHits ?? 0}`);
  const msPer = (Date.now() - t0) / calls;
  const all = Object.values(D2.seasons).length;
  log(`probe: ${calls} variant runs, ${msPer.toFixed(0)} ms each (run issue, 48 h); stations in groups: hindcast ${sts.length}, archive ${scored.filter((s) => groups.archive.stations[s.id]?.group).length}; seasons ${all}`);
  for (const n of Object.keys(D2.seasons)) log(`  ${n}: ${issuesOf(n).length} issues (${[...new Set(issuesOf(n).map((i) => i.kind))].join(',')})`);
  process.exit(0);
}

// ── mode run: the scored run (only with the frozen rule) ─────────────────────────────────────────────────────────────
if (MODE !== 'run') throw new Error(`unknown mode ${MODE}`);
const freeze = J(join(OUT, 'freeze.json'));
const fSha = sha(readFileSync(join(OUT, 'freeze.json')));
if (args.freeze !== fSha) throw new Error(`freeze.json sha256 ${fSha} ≠ --freeze`);
for (const [f, h] of Object.entries(freeze.files)) { const got = sha(readFileSync(join(OUT, f))); if (got !== h) throw new Error(`frozen file ${f} changed (${got.slice(0, 12)} ≠ ${h.slice(0, 12)})`); }
if (JSON.stringify(freeze.constants) !== JSON.stringify(D2, (k, v) => (v === Infinity ? 'Infinity' : v))) throw new Error('constants differ from freeze.json');
const w1 = openW1(proto);
const STATE = join(OUT, 'state.json');
const state = existsSync(STATE) ? J(STATE) : { done: [], acc: {}, days: {}, caseC: {}, learnedAdd: {}, stations: {}, ruleAHits: 0, skipped: 0 };
const add = (key, e) => { const x = state.acc[key] ?? (state.acc[key] = [0, 0, 0]); x[0]++; x[1] += e; x[2] += Math.abs(e); };
const STAGES = ['mix', 'pap4', 'learned', 'out', 'std', 'noL', 'a', 'b', 'ab'];
const hourBlock = (ms) => { const h = new Date(ms).getUTCHours(); const b = Math.floor(h / D2.hourBlockH) * D2.hourBlockH; return `${String(b).padStart(2, '0')}-${String(b + D2.hourBlockH).padStart(2, '0')}`; };
const leadBlock = (L) => (L <= 2 ? '1-2' : L <= 12 ? '3-12' : L <= 24 ? '13-24' : '25-48');
const allIssues = Object.keys(D2.seasons).flatMap(issuesOf);
log(`run: ${allIssues.length} issues, ${state.done.length} done`);
for (const iss of allIssues) {
  const id = `${iss.season}|${iss.issueMs}`;
  if (state.done.includes(id)) continue;
  if (!memOk()) { log(`ABBRUCH: unter 3 GB frei (${(freemem() / GB).toFixed(2)} GB) — Stand gesichert, erneut starten setzt fort`); W(STATE, state); process.exit(3); }
  const t0 = Date.now();
  const slot = readSlot(iss);
  const G = groups[iss.track].stations;
  for (const st of scored) {
    const g = G[st.id]; if (!g?.group) continue;
    const s = sIdxOf.get(st.id), bin = binOfStation(g), grp = g.group;
    let R;
    try { R = Object.fromEntries(VARIANTS.map((v) => [v, runVariant(iss, slot, st, v, skipFn)])); } catch (e) { state.errors = (state.errors ?? 0) + 1; continue; }
    for (const [ms, b] of R.base) {
      const y = truthValue(w1, s, ms, 't', 1); if (!(y === y)) continue;
      const vals = { mix: b.p.gT != null && b.p.gH != null ? b.p.gT + 0.0065 * (b.p.gH - g.elevM) : NaN, pap4: b.p.vT ?? NaN, learned: b.p.learned ?? NaN, out: b.out };
      for (const v of ['std', 'noL', 'a', 'b', 'ab']) vals[v] = R[v].get(ms)?.out ?? NaN;
      if (!STAGES.every((k) => k === 'learned' || Number.isFinite(vals[k]))) continue;
      const stab = stabOf(b.p.dTsfc), hb = hourBlock(ms), lb = leadBlock(b.L), sea = iss.season;
      for (const k of STAGES) {
        if (!Number.isFinite(vals[k])) continue;
        const e = vals[k] - y;
        for (const dim of [`all`, `hour:${hb}`, `stab:${stab}`, `lead:${lb}`]) { add(`${sea}|${bin}|${dim}|${k}`, e); if (bin !== grp) add(`${sea}|${grp}|${dim}|${k}`, e); }
      }
      // bootstrap material: per track × group × variant × day the paired absolute errors
      const dk = `${iss.track}|${grp}`;
      const dd = (state.days[dk] ??= {}), day = iss.day;
      const row = (dd[day] ??= { n: 0, base: 0, a: 0, b: 0, ab: 0, std: 0 });
      row.n++; row.base += Math.abs(vals.out - y); row.a += Math.abs(vals.a - y); row.b += Math.abs(vals.b - y); row.ab += Math.abs(vals.ab - y); row.std += Math.abs(vals.std - y);
      // point 3: case C at this step (base) — errors with case C against the same hours with case A (rule a), PAP 4 and output
      if (b.p.vCase === 'C') {
        const ck = `${sea}|${grp}|${b.p.vSurf ? 'surface' : 'lifted'}`;
        const c = (state.caseC[ck] ??= { n: 0, pap4: [0, 0], pap4A: [0, 0], out: [0, 0], outA: [0, 0], pool: 0 });
        const pA = R.a.get(ms)?.p?.vT;
        c.n++; c.pap4[0] += b.p.vT - y; c.pap4[1] += Math.abs(b.p.vT - y); c.out[0] += vals.out - y; c.out[1] += Math.abs(vals.out - y); c.outA[0] += vals.a - y; c.outA[1] += Math.abs(vals.a - y); c.pool += b.p.vPool ?? 0;
        if (Number.isFinite(pA)) { c.pap4A[0] += pA - y; c.pap4A[1] += Math.abs(pA - y); }
      }
      const vk = `${sea}|${grp}|all`; const vc = (state.caseC[`${vk}|steps`] ??= { n: 0, C: 0 }); vc.n++; if (b.p.vCase === 'C') vc.C++;
      // point 4: what the learned stage adds against the PAP-4 point value, per dh bin × stability of the step
      if (Number.isFinite(b.p.learned) && Number.isFinite(b.p.vT)) {
        const lk = `${iss.track}|${b.tier}|${dhBin(b.p.vDh)}|${stab}`;
        const l = (state.learnedAdd[lk] ??= [0, 0, 0]); l[0]++; l[1] += b.p.learned - b.p.vT; l[2] += y - b.p.vT;
      }
      if (R.b.get(ms)?.p?.skip) state.skipped++;
      const so = (state.stations[`${iss.track}|${st.id}`] ??= { n: 0, sumOut: 0 }); so.n++; so.sumOut += vals.out - y;
    }
  }
  state.ruleAHits = globalThis.__d2RuleAHits ?? state.ruleAHits;
  state.done.push(id);
  if (state.done.length % 5 === 0 || iss === allIssues.at(-1)) W(STATE, state);
  log(`${iss.season} ${new Date(iss.issueMs).toISOString().slice(0, 13)} ${iss.kind} · ${((Date.now() - t0) / 1000).toFixed(0)} s · ${state.done.length}/${allIssues.length} · free ${(freemem() / GB).toFixed(1)} GB`);
}
W(STATE, state);

// ── verdict (the script's): paired block bootstrap over issue days, per track ──────────────────────────────────────────
function rng(seed) { let x = seed >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
function diffCI(track, grp, v) {
  const days = Object.values(state.days[`${track}|${grp}`] ?? {}); if (!days.length) return null;
  const point = (ds) => { let n = 0, a = 0, b = 0; for (const d of ds) { n += d.n; a += d[v]; b += d.base; } return (a - b) / n; };
  const est = point(days), r = rng(D2.bootstrap.seed), xs = [];
  for (let i = 0; i < D2.bootstrap.resamples; i++) { const ds = []; for (let k = 0; k < days.length; k++) ds.push(days[Math.floor(r() * days.length)]); xs.push(point(ds)); }
  xs.sort((a, b) => a - b); const lo = xs[Math.floor(((1 - D2.bootstrap.level) / 2) * xs.length)], hi = xs[Math.floor((1 - (1 - D2.bootstrap.level) / 2) * xs.length) - 1];
  return { est, lo, hi, days: days.length, n: days.reduce((s, d) => s + d.n, 0) };
}
const verdict = {};
for (const [name, v] of Object.entries(D2.verdict.rules)) {
  const per = {};
  for (const track of ['hindcast', 'archive']) {
    const val = diffCI(track, 'valley', v), con = diffCI(track, 'control', v);
    per[track] = { valley: val, control: con, valleyGain: !!val && val.hi < -D2.verdict.valleyGainK, controlOk: !!con && con.est <= D2.verdict.controlWorseMaxK };
  }
  const d = per[D2.verdict.decidingTrack];
  verdict[name] = { ...per, decidedOn: D2.verdict.decidingTrack, verdict: d.valleyGain && d.controlOk ? 'trägt' : 'trägt nicht' };
}
W(join(OUT, 'result.json'), { kind: 'd2/result', freeze: fSha, script: sha(readFileSync(new URL(import.meta.url))), acc: state.acc, caseC: state.caseC, learnedAdd: state.learnedAdd, stations: state.stations, ruleAHits: state.ruleAHits, skipped: state.skipped, errors: state.errors ?? 0, verdict });
log(`result.json written · verdict ${Object.entries(verdict).map(([k, v]) => `${k}: ${v.verdict}`).join(' · ')}`);
