// E1 — re-score of the point-archive part of D2 with the REAL engine of this checkout (option `valleyCaseA`), same frozen rule.
//   node --max-old-space-size=4096 --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs \
//        --import file:///<e1>/register.mjs <e1>/rescore.mjs --d2=<d2 dir with state.json> --out=<e1> --freeze=<sha256 of d2/freeze.json>
//   node audit/fusion-15/e1/rescore.mjs --check --freeze=<sha256>      only the hash checks of the frozen D2 files (default --d2 = ../d2)
// Variants per station and issue: base (option off), opt (FuseCubeOptions.valleyCaseA: true), hook (the D2 hook of rule (a), option off).
// The tap only records the prep values the D2 row filter needs (mix, PAP 4); it changes no value.
// E2: every hash is taken over the text with CRLF normalised to LF (as the frozen rules of the glacier snow model), so a checkout
// with autocrlf passes; the hashes in freeze.json were taken over the LF files and stay valid. The run of rescore.json used the
// version before E2 (its `script` hash); E2 changed only the hashing and this --check mode.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freemem } from 'node:os';
import { createHash } from 'node:crypto';

const REPO = 'C:/dev/buscosun-web';
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const D2DIR = args.d2 ?? fileURLToPath(new URL('../d2/', import.meta.url)), OUT = args.out;
const H = 3_600_000, DAY = 86_400_000, GB = 1024 ** 3;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const shaText = (p) => sha(readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const log = (m) => console.error(`[e1 ${new Date().toISOString().slice(11, 19)}] ${m}`);

// ── the frozen rule of D2: freeze.json by hash, every file it names by hash, constants from it ───────────────────────────
const fSha = shaText(join(D2DIR, 'freeze.json'));
if (args.freeze !== fSha) throw new Error(`freeze.json sha256 ${fSha} ≠ --freeze`);
const freeze = J(join(D2DIR, 'freeze.json'));
for (const [f, h] of Object.entries(freeze.files)) { const got = shaText(join(D2DIR, f)); if (got !== h) throw new Error(`frozen file ${f} changed (${got.slice(0, 12)} ≠ ${h.slice(0, 12)})`); }
const D2 = freeze.constants;
const result = J(join(D2DIR, 'result.json'));
if (result.freeze !== fSha) throw new Error('result.json belongs to another freeze');
if (args.check) { log(`check: freeze.json ${fSha.slice(0, 12)} and ${Object.keys(freeze.files).length} frozen files match (CRLF → LF), result.json belongs to this freeze`); process.exit(0); }
const d2state = J(join(D2DIR, 'state.json'));

const imp = (rel) => import(`file:///${REPO}/${rel}`);
const { loadProtocol } = await imp('scripts/pruefstand/lib/protokoll.mjs');
const { loadRegister, withTablePaths } = await imp('scripts/pruefstand/lib/register.mjs');
const RP = await imp('scripts/pruefstand/lib/replay.mjs');
const { archiveIssues } = await imp('scripts/pruefstand/lib/konserven.mjs');
const { openW1, truthValue } = await imp('scripts/pruefstand/lib/wahrheit.mjs');
const A = await imp('scripts/fusionfit/lib/archiveAdapter.mjs');

const proto = loadProtocol();
const reg = withTablePaths(loadRegister(D2.version));          // the options and tables of D2 (fusion-12x), engine = THIS checkout
const eng = await RP.loadEngine(REPO);
const Dist = await imp('src/pointForecast/fusion/dist.ts');
const tables = RP.loadTables(reg);
const feat = RP.features().byPoint;
const scored = proto.scored;
const sIdxOf = new Map(scored.map((s, i) => [s.id, i]));
const climaOf = (row, heldOut) => (heldOut && reg.climaHeldOut === 'loso') ? A.losoClimaProduct(tables.loso ?? tables.learned, row) : tables.clima;
const optsOff = { ...reg.options, hourly: true, tail: true };
const optsOn = { ...optsOff, valleyCaseA: true };
const groups = J(join(D2DIR, 'groups.json'));
const w1 = openW1(proto);
log(`engine ${REPO} (candidate) · options of ${D2.version} (${Object.keys(reg.options).length})`);

const s = D2.seasons.H2026, fromMs = Date.parse(`${s.from}T00:00:00Z`), toMs = Date.parse(`${s.to}T00:00:00Z`) + DAY;
const issues = archiveIssues().filter((x) => x.issueMs >= fromMs && x.issueMs < toMs).map((x) => ({ ...x, track: 'archive' }));
const vault = (ms) => ms >= Date.parse(`${D2.vault[0]}T00:00:00Z`) && ms < Date.parse(`${D2.vault[1]}T00:00:00Z`) + DAY;
for (const i of issues) if (vault(i.issueMs) || vault(i.issueMs + 49 * H)) throw new Error('vault');

const meanT = (st) => { const d = st?.fused?.temperature?.dist; return d ? Dist.meanOf(d) : NaN; };
function inputOf(issue, slot, st) {
  const row = feat[st.id]; if (!row) return null;
  const cube = {}; for (const t of ['t1', 't2', 't3']) { const ser = A.archiveSeries(slot, t, st.id); if (ser) cube[t] = ser; }
  if (!Object.keys(cube).length) return null;
  return A.inputFromArchive(slot, row, { cube, station: null, stationReason: 'D2: ohne Stationsprodukt', nowcast: [], covering: [], obs: null, clima: eng.clima, learned: tables.learned, learnedClima: climaOf(row, st.role === 'B'), ...(tables.stack ? { stack: tables.stack } : {}), nowMs: slot.slotAtMs, window: { fromMs: issue.issueMs, toMs: issue.issueMs + D2.leads[1] * H, stepH: 1 } });
}
function run(issue, slot, st, v) {
  const input = inputOf(issue, slot, st); if (!input) return new Map();
  globalThis.__e1HookA = v === 'hook' ? true : undefined;
  globalThis.__e1Preps = [];
  const res = eng.fuseCubePoint(input, v === 'opt' ? optsOn : optsOff);
  const preps = new Map(globalThis.__e1Preps.map((p) => [p.ms, p]));
  globalThis.__e1HookA = globalThis.__e1Preps = undefined;
  const steps = new Map();
  for (const x of res.steps) {
    const L = (x.validAtMs - issue.issueMs) / H;
    if (!Number.isInteger(L) || L < D2.leads[0] || L > D2.leads[1] || x.interpolated || !x.fused) continue;
    const p = preps.get(x.validAtMs); if (!p) continue;
    steps.set(x.validAtMs, { L, out: meanT(x), p, bytes: JSON.stringify(x.fused) });
  }
  return steps;
}

const days = {};          // `${grp}` → day → { n, base, a }
const acc = {};           // `${bin}|${stage}` → [n, sumE, sumAbsE]
const add = (k, e) => { const x = acc[k] ?? (acc[k] = [0, 0, 0]); x[0]++; x[1] += e; x[2] += Math.abs(e); };
const binOf = (g) => (g.group === 'control' ? 'control' : (() => { const d = -g.dh; for (const [lo, hi] of D2.valleyBins) { const h = hi === 'Infinity' ? Infinity : hi; if (d >= lo && d < h) return `${lo}-${h === Infinity ? '' : h}`; } return 'valley?'; })());
let optVsHookDiff = 0, optVsHookSteps = 0, optVsBaseDiff = 0, caseCsurf = 0;
const G = groups.archive.stations;
for (const [k, iss] of issues.entries()) {
  if (freemem() < 3 * GB) { log(`ABBRUCH: unter 3 GB frei (${(freemem() / GB).toFixed(2)} GB)`); process.exit(3); }
  const t0 = Date.now(), slot = A.readArchiveSlot(iss.path);
  for (const st of scored) {
    const g = G[st.id]; if (!g?.group) continue;
    const sIdx = sIdxOf.get(st.id), bin = binOf(g), grp = g.group;
    const base = run(iss, slot, st, 'base'), opt = run(iss, slot, st, 'opt'), hook = run(iss, slot, st, 'hook');
    for (const [ms, b] of base) {
      const o = opt.get(ms), h = hook.get(ms);
      if (o && h) { optVsHookSteps++; if (o.bytes !== h.bytes) optVsHookDiff++; }
      if (o && o.bytes !== b.bytes) optVsBaseDiff++;
      if (b.p.vCase === 'C' && b.p.vSurf) caseCsurf++;
      const y = truthValue(w1, sIdx, ms, 't', 1); if (!(y === y)) continue;
      const mix = b.p.gT != null && b.p.gH != null ? b.p.gT + 0.0065 * (b.p.gH - g.elevM) : NaN;
      const vals = { mix, pap4: b.p.vT ?? NaN, out: b.out, a: o?.out ?? NaN };
      if (!Object.values(vals).every(Number.isFinite)) continue;
      for (const st2 of ['out', 'a']) { add(`${bin}|${st2}`, vals[st2] - y); if (bin !== grp) add(`${grp}|${st2}`, vals[st2] - y); }
      const dd = (days[grp] ??= {}), row = (dd[iss.day] ??= { n: 0, base: 0, a: 0 });
      row.n++; row.base += Math.abs(vals.out - y); row.a += Math.abs(vals.a - y);
    }
  }
  log(`${iss.day} · ${((Date.now() - t0) / 1000).toFixed(0)} s · ${k + 1}/${issues.length} · opt≠hook ${optVsHookDiff}/${optVsHookSteps} · free ${(freemem() / GB).toFixed(1)} GB`);
}

// ── the bootstrap of D2, word for word ───────────────────────────────────────────────────────────────────────────────
function rng(seed) { let x = seed >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
function diffCI(dayMap, v) {
  const ds0 = Object.values(dayMap ?? {}); if (!ds0.length) return null;
  const point = (ds) => { let n = 0, a = 0, b = 0; for (const d of ds) { n += d.n; a += d[v]; b += d.base; } return (a - b) / n; };
  const est = point(ds0), r = rng(D2.bootstrap.seed), xs = [];
  for (let i = 0; i < D2.bootstrap.resamples; i++) { const ds = []; for (let k = 0; k < ds0.length; k++) ds.push(ds0[Math.floor(r() * ds0.length)]); xs.push(point(ds)); }
  xs.sort((a, b) => a - b);
  return { est, lo: xs[Math.floor(((1 - D2.bootstrap.level) / 2) * xs.length)], hi: xs[Math.floor((1 - (1 - D2.bootstrap.level) / 2) * xs.length) - 1], days: ds0.length, n: ds0.reduce((q, d) => q + d.n, 0) };
}
const cmp = {};
for (const grp of ['valley', 'control']) {
  const e1 = diffCI(days[grp], 'a'), d2 = result.verdict.a.archive[grp];
  // the per-day sums of D2 against this run (the D2 day objects carry base and a)
  const d2days = d2state.days[`archive|${grp}`] ?? {};
  let dayN = 0, dayBase = 0, dayA = 0;
  for (const [day, r] of Object.entries(days[grp] ?? {})) { const q = d2days[day]; if (!q) continue; if (q.n === r.n) dayN++; dayBase = Math.max(dayBase, Math.abs(q.base - r.base)); dayA = Math.max(dayA, Math.abs(q.a - r.a)); }
  cmp[grp] = { e1, d2, estDiff: e1.est - d2.est, match3: e1.est.toFixed(3) === d2.est.toFixed(3) && e1.n === d2.n && e1.days === d2.days, sameDayN: `${dayN}/${Object.keys(days[grp] ?? {}).length}`, maxDayAbsDiff: { base: dayBase, a: dayA } };
}
const mae = Object.fromEntries(Object.entries(acc).map(([k, x]) => [k, { n: x[0], bias: x[1] / x[0], mae: x[2] / x[0] }]));
const out = { kind: 'e1/rescore', d2freeze: fSha, script: shaText(fileURLToPath(import.meta.url)), engine: REPO, options: D2.version, issues: issues.length, optVsHook: { steps: optVsHookSteps, differ: optVsHookDiff, hookHits: globalThis.__e1HookHits ?? 0 }, optVsBaseSteps: optVsBaseDiff, caseCsurfSteps: caseCsurf, compare: cmp, mae, verdict: Object.values(cmp).every((c) => c.match3) ? 'reproduces' : 'DIFFERS' };
writeFileSync(join(OUT, 'rescore.json'), JSON.stringify(out, null, 1));
log(`rescore.json · ${out.verdict} · valley ${cmp.valley.e1.est.toFixed(4)} vs ${cmp.valley.d2.est.toFixed(4)} · control ${cmp.control.e1.est.toFixed(4)} vs ${cmp.control.d2.est.toFixed(4)} · opt≠hook ${optVsHookDiff}/${optVsHookSteps}`);
