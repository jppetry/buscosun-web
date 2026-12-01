#!/usr/bin/env node
/**
 * F17 step 7 — identity proof of the candidate fusion-17k (freeze-f17.json `engine.identity`): the engine BEFORE the change (git worktree
 * of commit 43821732) against the changed engine with the option OFF, byte for byte on the full answers (JSON without `timing`) of every
 * station of protocol P1 on archive days, and on the Prüfstand blocks of hindcast slots. Negative control: the option ON (form B) must
 * change answers inside the Alpine mask and none outside. Consistency (step 8a in the engine): on every complete window of an answer
 * inside the mask, the ON answer's precipitation distributions = scalePrecipDist(OFF distribution, k) with k = snowFactorOf(snowStageDay(
 * records of the OFF answer)) — exactly.
 *
 *   node --max-old-space-size=3000 --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/fusion-17/f17-identity.mjs --part=archive --days=2026-10-01,… | --part=hindcast --n=10 | --part=summary
 * Results per day in C:/dev/buscosun-glacier-cache/slf/f17/identity/ (resumable); the summary into audit/fusion-17/identity.json.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { args } from '../neuschnee-slf/ns-lib.mjs';
import { F17, F17_CACHE, loadF17Freeze, markStep } from './f17-lib.mjs';
import { PS_ROOT } from '../../scripts/pruefstand/lib/common.mjs';
import { loadProtocol } from '../../scripts/pruefstand/lib/protokoll.mjs';
import { loadRegister, withTablePaths } from '../../scripts/pruefstand/lib/register.mjs';
import { loadEngine, loadTables, predictArchive, predictHindcast, readHindcastSlot, features } from '../../scripts/pruefstand/lib/replay.mjs';
import { archiveIssues, hindcastIssues, leadsOfIssue } from '../../scripts/pruefstand/lib/konserven.mjs';
import { readArchiveSlot } from '../../scripts/fusionfit/lib/archiveAdapter.mjs';
import { fusionStage } from '../../src/pointForecast/fusion/fusionRelease.ts';
import { completeWindowsOf, insideAlpineSnowMask, scalePrecipDist, snowFactorOf, snowStageDay, snowStageHour } from '../../src/pointForecast/fusion/alpineSnow.ts';
import { ALPINE_SNOW_COEFS, ALPINE_SNOW_GRAD20 } from '../../src/pointForecast/fusion/alpineSnowTable.ts';

const { hash } = loadF17Freeze();
const REPO = join(F17, '..', '..');
const BASE_COMMIT = '43821732';
const WT = join(PS_ROOT, 'worktrees', `f17-base-${BASE_COMMIT}`).replace(/\\/g, '/');
const OUT = join(F17_CACHE, 'identity'); mkdirSync(OUT, { recursive: true });
const sha = (s) => createHash('sha256').update(s).digest('hex');
const jsonOf = (res) => JSON.stringify(res, (k, v) => (k === 'timing' ? undefined : v));

if (args.part === 'summary') {
  const files = readdirSync(OUT).filter((f) => f.endsWith('.json')).sort();
  const sum = { archiveDays: 0, stations: 0, baseEqOff: 0, baseNeOff: 0, onNeOff: { inside: 0, outside: 0 }, onEqOff: { inside: 0, outside: 0 }, windows: 0, snowWindows: 0, corrected: 0, dropped: 0, mismatch: 0, hindcast: null, days: [] };
  for (const f of files) {
    const d = JSON.parse(readFileSync(join(OUT, f), 'utf8'));
    if (d.part === 'hindcast') { sum.hindcast = d; continue; }
    sum.archiveDays++; sum.days.push(d.day);
    for (const k of ['stations', 'baseEqOff', 'baseNeOff', 'windows', 'snowWindows', 'corrected', 'dropped', 'mismatch']) sum[k] += d[k];
    for (const s of ['inside', 'outside']) { sum.onNeOff[s] += d.onNeOff[s]; sum.onEqOff[s] += d.onEqOff[s]; }
  }
  sum.verdict = sum.baseNeOff === 0 && sum.onNeOff.outside === 0 && sum.mismatch === 0 && sum.onNeOff.inside > 0 && (!sum.hindcast || sum.hindcast.baseNeOff === 0) ? 'identity shown (option off = Fusion 15 byte for byte; negative control acts inside the mask only)' : 'NOT shown';
  writeFileSync(join(F17, 'identity.json'), `${JSON.stringify({ kind: 'f17/identity', builtAt: new Date().toISOString(), freeze: hash, baseCommit: BASE_COMMIT, ...sum }, null, 1)}\n`);
  console.log(JSON.stringify(sum, null, 1));
  if (sum.verdict.startsWith('identity')) markStep('7', { identity: 'audit/fusion-17/identity.json', commit: 'b2139eb6' });
  process.exit(sum.verdict.startsWith('identity') ? 0 : 1);
}

// --- worktree of the base engine (before the wiring) ---
if (!existsSync(join(WT, 'src'))) {
  execFileSync('git', ['-C', REPO, 'worktree', 'add', '--detach', WT, BASE_COMMIT], { stdio: 'inherit' });
  if (!existsSync(join(WT, 'node_modules'))) execFileSync('cmd', ['/c', 'mklink', '/J', join(WT, 'node_modules').replace(/\//g, '\\'), join(REPO, 'node_modules')], { stdio: 'inherit' });
}
const base = await loadEngine(WT), cur = await loadEngine(REPO);
const proto = loadProtocol();
const reg0 = withTablePaths(loadRegister('fusion-12x'));
const tables = loadTables(reg0);
const OPTS15 = { learned: true, stationValue: true, anomalyInterp: true, ...fusionStage().options };
const reg = { ...reg0, options: OPTS15 }, regOn = { ...reg0, options: { ...OPTS15, alpineSnow: 2 } };
const feat = features().byPoint;

if (args.part === 'archive') {
  const want = new Set(String(args.days ?? '').split(',').filter(Boolean));
  for (const issue of archiveIssues().filter((i) => want.has(i.day))) {
    const outP = join(OUT, `archiv-${issue.day}.json`);
    if (existsSync(outP)) { console.log(`${issue.day}: exists`); continue; }
    const t0 = Date.now(), slot = readArchiveSlot(issue.path), leads = leadsOfIssue(proto, issue).all;
    const hb = new Map(), ho = new Map(), resOff = new Map();
    predictArchive(base, tables, reg, proto, slot, leads, { onStep: (st, r) => hb.set(st.id, sha(jsonOf(r))) });
    predictArchive(cur, tables, reg, proto, slot, leads, { onStep: (st, r) => { ho.set(st.id, sha(jsonOf(r))); resOff.set(st.id, r); } });
    const d = { part: 'archive', day: issue.day, stations: hb.size, baseEqOff: 0, baseNeOff: 0, onNeOff: { inside: 0, outside: 0 }, onEqOff: { inside: 0, outside: 0 }, windows: 0, snowWindows: 0, corrected: 0, dropped: 0, mismatch: 0, changedStations: [] };
    for (const [id, h] of hb) { if (ho.get(id) === h) d.baseEqOff++; else d.baseNeOff++; }
    predictArchive(cur, tables, regOn, proto, slot, leads, { onStep: (st, rOn) => {
      const rOff = resOff.get(st.id); if (!rOff) return;
      const inside = insideAlpineSnowMask(rOn.point.lat, rOn.point.lon, rOn.point.hTrue);
      const same = sha(jsonOf(rOn).replace(/"alpineSnow[^"]*"[,]?/g, '')) === sha(jsonOf(rOff).replace(/"alpineSnow[^"]*"[,]?/g, ''));
      // the note list of the ON answer carries one more line; compare the steps (the forecast) for the byte test of the control
      const stepsSame = JSON.stringify(rOn.steps) === JSON.stringify(rOff.steps);
      (stepsSame ? d.onEqOff : d.onNeOff)[inside ? 'inside' : 'outside']++;
      if (!stepsSame) d.changedStations.push(st.id);
      if (!inside) return;
      for (const w of completeWindowsOf(rOff.steps, snowStageHour)) {
        d.windows++;
        const day = snowStageDay(w.hours, { lat: rOff.point.lat, lon: rOff.point.lon, hTrueM: rOff.point.hTrue, endMs: w.endMs }, ALPINE_SNOW_GRAD20);
        const k = snowFactorOf(day, 2, ALPINE_SNOW_COEFS);
        if (k !== 1) { d.snowWindows++; if (k === 0) d.dropped++; else d.corrected++; }
        for (const i of w.idx) {
          const exp = k === 1 ? rOff.steps[i].fused.precipitation.dist : scalePrecipDist(rOff.steps[i].fused.precipitation.dist, k);
          const got = rOn.steps.find((s) => s.validAtMs === rOff.steps[i].validAtMs)?.fused?.precipitation?.dist;
          if (JSON.stringify(exp) !== JSON.stringify(got)) d.mismatch++;
        }
      }
      void same;
    } });
    d.seconds = Math.round((Date.now() - t0) / 1000);
    writeFileSync(outP, JSON.stringify(d));
    console.log(`${issue.day}: ${d.stations} stations, base=off ${d.baseEqOff}/${d.stations}, on≠off inside ${d.onNeOff.inside} outside ${d.onNeOff.outside}, windows ${d.windows}, snow ${d.snowWindows} (dropped ${d.dropped}, scaled ${d.corrected}), mismatch ${d.mismatch}, ${d.seconds} s`);
  }
}

if (args.part === 'hindcast') {
  const n = Number(args.n ?? 10), all = hindcastIssues(proto).filter((i) => { const m = +i.day.slice(5, 7); return m >= 11 || m <= 4; });
  const pick = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / n)) === 0).slice(0, n);
  const d = { part: 'hindcast', issues: [], baseEqOff: 0, baseNeOff: 0, onEqOff: 0, onNeOff: 0 };
  for (const issue of pick) {
    const slot = readHindcastSlot(issue.path), leads = leadsOfIssue(proto, issue).all;
    const b = sha(Buffer.from(predictHindcast(base, tables, reg, proto, slot, leads).data.buffer));
    const o = sha(Buffer.from(predictHindcast(cur, tables, reg, proto, slot, leads).data.buffer));
    const on = sha(Buffer.from(predictHindcast(cur, tables, regOn, proto, slot, leads).data.buffer));
    if (b === o) d.baseEqOff++; else d.baseNeOff++;
    if (on === o) d.onEqOff++; else d.onNeOff++;
    d.issues.push(issue.day);
    console.log(`${issue.day}: base=off ${b === o}, on=off ${on === o}`);
  }
  d.note = 'the hindcast calls of P1 give the stage no complete hourly window (day-0 t1 calls of 2 h, t2/t3 3-hourly), so ON = OFF is expected there too';
  writeFileSync(join(OUT, 'hindcast.json'), JSON.stringify(d));
}
void feat;
