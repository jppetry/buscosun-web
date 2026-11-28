#!/usr/bin/env node
/**
 * mountain-obs.mjs — Fusion 15, task B4: the temperature of the mountain networks `imis`, `tirol`, `bz` (glacier line, `glacier/v1/stn`)
 * as a second measurement product in exactly the contract of `obs/v1` (`OBS_SCHEMA`, kinds `obs/stations` / `obs/latest`, the field
 * names of `src/sources/obsStore.ts`). Every value passes the rules of `mountainQc.mjs`; nothing here is read by buscosun Fusion yet.
 *
 *   <out>/obs/v1m/stations.json   kind obs/stations — id, name, lat, lon, elev, country (CH/AT/IT), region, networks, vars = ['t'], seen
 *   <out>/obs/v1m/latest.json     kind obs/latest — per station `t` (UTC stamp of the reading; a reading marked stampUnreliable gets the
 *                                 time the age rule counts from) and `v = { t }`. Temperature only: this file anchors nothing else.
 *   <out>/obs/v1m/status.json     kind obs/status — slot, counts kept/flagged/dropped per network and per rule, age of the newest reading
 *   <out>/obs/v1m/held.json       kind obs/held — the held-back fifth (`heldBack`), catalogue rows and latest entries in the same shapes;
 *                                 no reader of the product loads it
 *
 * Dropped values are left out, flagged ones are written (a flag has no consequence) and counted; stations of `MQC_EXCLUDED` are never
 * written and never serve as neighbours; held-back stations are judged like the others but are not neighbours of anyone (no leak of the
 * held-back values into the product).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/obs/mountain-obs.mjs \
 *        --store=<glacier/v1 of a buscosun-data checkout> [--fresh=<out dir of stations.mjs, same layout>] [--slot=<yyyymmddhh[30]>] \
 *        [--terrain=<mountain-terrain.json>] --out=<dir> [--table] [--repo=<buscosun-data clone> --push]
 *
 * `--fresh` is read before `--store` (the slot the station run just wrote); without `--slot` the newest slot of both is judged.
 * `--push` publishes `obs/v1m/` only (fresh base each attempt, never --force) and purges the four files at jsDelivr like obs/v1.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { GLACIER_STN_CATALOG_PATH, GLACIER_STN_SLOT_RE, stnHistoryOf } from '../../src/glacier/glacierStationContract.ts';
import { OBS_SCHEMA, parseObsCatalog, parseObsLatest } from '../../src/sources/obsStore.ts';
import { STN_HISTORY_HOURS } from '../glacier/stations.mjs';
import { MQC_CONSTANTS, MQC_EXCLUDED, MQC_RULES, freshnessOf, qcOwn, withNeighbours } from './mountainQc.mjs';

const SELF = fileURLToPath(import.meta.url);
const HOUR = 3_600_000, MIN = 60_000;
export const V1M_DIR = 'obs/v1m';
export const V1M_FILES = Object.freeze(['stations.json', 'latest.json', 'status.json', 'held.json']);
export const MOUNTAIN_NETS = Object.freeze(['imis', 'tirol', 'bz']);
/** Slots read before the judged one: the buried rule's 24 h plus two hours of the freshness chain. set. */
export const V1M_WINDOW_H = 26;
export const V1M_TERRAIN_PATH = join(dirname(SELF), 'mountain-terrain.json');
/**
 * Held-back fifth: the first four bytes of sha256(`b4-10:<id>`) as an unsigned integer, modulo 5; remainder 0 is held back. set (B4).
 * The salt is fixed: the first of `b4-0` … that kept every network and every 500-m step with ≥ 20 stations within 20 ± 4 % and all
 * within 20 ± 1,5 % on the catalogue of 26.11.2026 (without salt the step 3000–3500 m held 3 of 37). Never change it: a new salt is a new set.
 */
export const V1M_HELD_MOD = 5;
export const V1M_HELD_SALT = 'b4-10';
export const V1M_HELD_RULE = `sha256('${V1M_HELD_SALT}:' + id)[0..4] as uint32 big-endian % ${V1M_HELD_MOD} === 0`;
export const heldBack = (id) => createHash('sha256').update(`${V1M_HELD_SALT}:${id}`).digest().readUInt32BE(0) % V1M_HELD_MOD === 0;

const netOf = (id) => id.split(':')[0];
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const iso = (ms) => new Date(ms).toISOString();
const slotOfName = (f) => f.replace(/\.json$/, '');
const tOf = (e) => (typeof e?.v?.t === 'number' ? { t: e.v.t, ms: Date.parse(e.t) } : typeof e?.older?.t?.v === 'number' ? { t: e.older.t.v, ms: Date.parse(e.older.t.t) } : null);
const stepOf = (elev) => Math.floor(elev / 500) * 500;

/** The mountain stations of a glacier catalogue that measure temperature (both sections). */
export function mountainStationsOf(cat) {
  return [...(cat?.stations ?? []), ...(cat?.ext?.stations ?? [])].filter((s) => MOUNTAIN_NETS.includes(netOf(s.id)) && Array.isArray(s.vars) && s.vars.includes('t'));
}

/**
 * Pure: `docs` = slot documents ascending (the last one is judged), `cat` = the glacier catalogue, `terrain` = rows by id, `nowMs` = build
 * time. Returns the four documents plus the per-slot details for reports.
 */
export function buildMountainObs({ docs, cat, terrain = {}, nowMs = Date.now() }) {
  if (!docs.length) throw new Error('keine Slot-Dokumente');
  const all = mountainStationsOf(cat);
  const byId = new Map(all.filter((s) => !MQC_EXCLUDED[s.id]).map((s) => [s.id, { ...s, net: netOf(s.id) }]));
  const cur = docs.at(-1), curMs = Date.parse(cur.builtAt);
  const entriesOf = (d) => ({ ...(d.stations ?? {}), ...(d.ext?.stations ?? {}) });
  // freshness chain and the 24-h series over the window (in slot order); the history of the contract check from the docs before the judged one
  const lastFresh = new Map(), series = new Map(), seenMs = new Map();
  let fresh = new Map();
  for (const d of docs) {
    const wMs = Date.parse(d.builtAt);
    const isCur = d === cur;
    for (const [id, e] of Object.entries(entriesOf(d))) {
      if (!byId.has(id)) continue;
      const x = tOf(e); if (!x) continue;
      const ser = series.get(id) ?? []; if (!ser.some((p) => p.ms === x.ms)) ser.push({ ms: x.ms, t: x.t }); series.set(id, ser);
      const f = freshnessOf({ stampMs: x.ms, t: x.t, writtenMs: wMs }, lastFresh.get(id) ?? null);
      lastFresh.set(id, f);
      seenMs.set(id, wMs);
      if (isCur) fresh.set(id, f);
    }
  }
  const sinceMs = curMs - STN_HISTORY_HOURS * HOUR;
  const earlier = docs.slice(0, -1).filter((d) => Date.parse(d.builtAt) >= sinceMs).reverse();
  const judged = [];
  for (const [id, e] of Object.entries(entriesOf(cur))) {
    const s = byId.get(id); if (!s) continue;
    const x = tOf(e); if (!x) continue;
    const reading = { id, ms: Date.parse(e.t), v: e.v ?? {}, ...(e.older ? { older: Object.fromEntries(Object.entries(e.older).map(([k, o]) => [k, { v: o.v, ms: Date.parse(o.t) }])) } : {}) };
    const ff = s.vars.includes('ff') && typeof e.v?.ff === 'number' && Date.parse(e.t) === x.ms ? e.v.ff : null;
    const f = fresh.get(id);
    const own = qcOwn({ reading, src: e.src ?? s.net, writtenMs: curMs, history: stnHistoryOf(id, earlier), valueMs: x.ms, fresh: f, terrain: terrain[id], series: series.get(id), snowCm: e.v?.snow ?? null, sensorHeightCm: null, st: { lat: s.lat, lon: s.lon, net: s.net }, ff });
    judged.push({ id, s, t: x.t, ms: x.ms, f, own, held: heldBack(id) });
  }
  // neighbours: values of the slot whose own verdict is not drop, never a held-back station
  const others = judged.filter((x) => x.own.verdict !== 'drop' && !x.held).map((x) => ({ id: x.id, lat: x.s.lat, lon: x.s.lon, elev: x.s.elev, t: x.t }));
  for (const x of judged) x.final = withNeighbours(x.own, { id: x.id, lat: x.s.lat, lon: x.s.lon, elev: x.s.elev }, x.t, others);

  const dayOf = (ms) => iso(ms).slice(0, 10);
  const row = (s) => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, elev: s.elev, country: s.country, ...(s.region ? { region: s.region } : {}), networks: [s.net], vars: ['t'], seen: dayOf(seenMs.get(s.id)) });
  const entry = (x) => ({ t: iso(x.f?.stampUnreliable ? x.f.effMs : x.ms), v: { t: x.t } });
  const builtAt = iso(nowMs);
  // catalogue = every station of the window that delivered a temperature (product or held part), whatever today's verdict
  const inWindow = [...byId.values()].filter((s) => seenMs.has(s.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const prodRows = inWindow.filter((s) => !heldBack(s.id)).map(row), heldRows = inWindow.filter((s) => heldBack(s.id)).map(row);
  const written = judged.filter((x) => x.final.verdict !== 'drop').sort((a, b) => (a.id < b.id ? -1 : 1));
  const latestOf = (xs) => Object.fromEntries(xs.map((x) => [x.id, entry(x)]));
  const prodLatest = latestOf(written.filter((x) => !x.held)), heldLatest = latestOf(written.filter((x) => x.held));

  const idRule = 'imis:<SLF-Kürzel> · tirol:<Land-Tirol-UUID> · bz:<Provinz-Bozen-Code> (glacier/v1/stn)';
  const stations = { schema: OBS_SCHEMA, kind: 'obs/stations', builtAt, count: prodRows.length, idRule, stations: prodRows };
  const latest = { schema: OBS_SCHEMA, kind: 'obs/latest', builtAt, count: Object.keys(prodLatest).length, stations: prodLatest };
  const held = { schema: OBS_SCHEMA, kind: 'obs/held', builtAt, slot: cur.hour, rule: V1M_HELD_RULE, note: 'held back for validation; no reader of obs/v1m loads this file', count: Object.keys(heldLatest).length, stations: heldRows, latest: heldLatest };

  // counts: per network the final verdict of every judged value (product + held), per rule the values the rule flags / drops / cannot judge
  const byNetwork = {}, byRule = {};
  for (const n of MOUNTAIN_NETS) byNetwork[n] = { catalogue: all.filter((s) => netOf(s.id) === n).length, excluded: all.filter((s) => netOf(s.id) === n && MQC_EXCLUDED[s.id]).length, judged: 0, kept: 0, flagged: 0, dropped: 0, written: 0, heldWritten: 0, droppedBy: {}, flaggedBy: {} };
  for (const r of MQC_RULES) byRule[r] = Object.fromEntries(MOUNTAIN_NETS.map((n) => [n, { flagged: 0, dropped: 0, noVerdict: 0 }]));
  for (const x of judged) {
    const b = byNetwork[x.s.net]; b.judged++;
    if (x.final.verdict === 'keep') b.kept++;
    else if (x.final.verdict === 'flag') { b.flagged++; b.flaggedBy[x.final.by] = (b.flaggedBy[x.final.by] ?? 0) + 1; }
    else { b.dropped++; b.droppedBy[x.final.by] = (b.droppedBy[x.final.by] ?? 0) + 1; }
    if (x.final.verdict !== 'drop') { if (x.held) b.heldWritten++; else b.written++; }
    for (const r of x.final.results) { const c = byRule[r.rule][x.s.net]; if (r.verdict === 'drop') c.dropped++; else if (r.verdict === 'flag') c.flagged++; else if (r.noVerdict) c.noVerdict++; }
  }
  const ages = written.map((x) => (curMs - (x.f?.stampUnreliable ? x.f.effMs : x.ms)) / MIN);
  const status = {
    schema: OBS_SCHEMA, kind: 'obs/status', builtAt, slot: cur.hour, slotWrittenAt: cur.builtAt, slots: docs.length,
    stations: prodRows.length, readings: Object.keys(prodLatest).length, held: { stations: heldRows.length, readings: Object.keys(heldLatest).length, rule: V1M_HELD_RULE },
    newestAgeMin: ages.length ? Math.round(Math.min(...ages)) : null, oldestAgeMin: ages.length ? Math.round(Math.max(...ages)) : null,
    stampUnreliable: written.filter((x) => x.f?.stampUnreliable).length,
    byNetwork, byRule, excluded: MQC_EXCLUDED, rules: MQC_CONSTANTS,
  };
  return { stations, latest, status, held, judged };
}

/** The held-back fifth per network and per 500-m step over the catalogue (excluded stations left out). */
export function heldTable(cat) {
  const st = mountainStationsOf(cat).filter((s) => !MQC_EXCLUDED[s.id]);
  const cell = (xs) => ({ n: xs.length, held: xs.filter((s) => heldBack(s.id)).length });
  const net = Object.fromEntries(MOUNTAIN_NETS.map((n) => [n, cell(st.filter((s) => netOf(s.id) === n))]));
  const steps = [...new Set(st.map((s) => stepOf(s.elev)))].sort((a, b) => a - b);
  const step = Object.fromEntries(steps.map((k) => [k, cell(st.filter((s) => stepOf(s.elev) === k))]));
  return { all: cell(st), net, step };
}

function printHeldTable(t) {
  const line = (name, c) => `${name.padEnd(13)} ${String(c.n).padStart(5)} ${String(c.held).padStart(5)} ${(c.n ? (100 * c.held) / c.n : 0).toFixed(1).padStart(6)} %`;
  console.log(`${'cell'.padEnd(13)} ${'n'.padStart(5)} ${'held'.padStart(5)} ${'share'.padStart(8)}`);
  for (const [n, c] of Object.entries(t.net)) console.log(line(n, c));
  for (const [k, c] of Object.entries(t.step)) console.log(line(`${k}–${+k + 500} m`, c));
  console.log(line('all', t.all));
}

/** Slot documents of `dirs` (first dir wins on equal names), the judged slot and the window before it. */
export function loadDocs(dirs, slot = null) {
  const files = new Map();
  for (const d of dirs) {
    const h = join(d, 'stn', 'h');
    if (!existsSync(h)) continue;
    for (const f of readdirSync(h)) { const k = slotOfName(f); if (GLACIER_STN_SLOT_RE.test(k) && !files.has(k)) files.set(k, join(h, f)); }
  }
  const keys = [...files.keys()].sort();
  const target = slot ?? keys.at(-1);
  if (!target || !files.has(target)) throw new Error(`Slot ${target ?? '?'} nicht gefunden`);
  const cur = readJson(files.get(target));
  const fromMs = Date.parse(cur.builtAt) - V1M_WINDOW_H * HOUR;
  const docs = keys.filter((k) => k < target).map((k) => { try { return readJson(files.get(k)); } catch { return null; } }).filter((d) => d && Date.parse(d.builtAt) >= fromMs);
  return [...docs.sort((a, b) => Date.parse(a.builtAt) - Date.parse(b.builtAt)), cur];
}

/** The reader's contract check on the two product files: both parse, nothing is filtered away. Throws with the reason. */
export function checkAgainstReader(stations, latest) {
  const c = parseObsCatalog(JSON.parse(JSON.stringify(stations))), l = parseObsLatest(JSON.parse(JSON.stringify(latest)));
  if (!c) throw new Error('stations.json: parseObsCatalog lehnt ab');
  if (!l) throw new Error('latest.json: parseObsLatest lehnt ab');
  if (c.count !== stations.stations.length) throw new Error(`stations.json: parseObsCatalog behält ${c.count} von ${stations.stations.length}`);
  if (l.count !== Object.keys(latest.stations).length) throw new Error('latest.json: Anzahl weicht ab');
  const ids = new Set(c.stations.map((s) => s.id));
  const orphan = Object.keys(l.stations).filter((id) => !ids.has(id));
  if (orphan.length) throw new Error(`latest.json: ${orphan.length} Stationen ohne Katalogzeile (${orphan[0]})`);
  return { catalog: c.count, latest: l.count };
}

const UA = 'buscosun-obs-mountain (+https://buscosun.com)';
/** Publish `obs/v1m/` only: fresh base each attempt, no --force; in a sparse clone the path is added to the patterns first. */
export function publishV1m({ repoDir, srcDir, message, retries = 6, log = () => {} }) {
  const git = (...a) => execFileSync('git', ['-C', repoDir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  let sparse = false; try { sparse = git('config', '--get', 'core.sparseCheckout') === 'true'; } catch { /* not set */ }
  if (sparse) git('sparse-checkout', 'add', V1M_DIR);
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      git('fetch', '--quiet', '--depth=1', 'origin', 'main');
      git('checkout', '--quiet', '-B', 'main', 'FETCH_HEAD');
      git('reset', '--quiet', '--hard', 'FETCH_HEAD');
      const dst = join(repoDir, V1M_DIR);
      rmSync(dst, { recursive: true, force: true });
      mkdirSync(dst, { recursive: true });
      cpSync(srcDir, dst, { recursive: true });
      git('add', '-A', '--', V1M_DIR);
      // `git add` in a sparse clone drops paths outside the patterns with exit 0 — prove every file is in the index
      const inIndex = git('ls-files', '--', V1M_DIR).split('\n').filter(Boolean);
      const missing = V1M_FILES.filter((f) => !inIndex.includes(`${V1M_DIR}/${f}`));
      if (missing.length) throw Object.assign(new Error(`nicht im Index: ${missing.join(', ')}`), { fatal: true });
      const staged = git('diff', '--cached', '--name-only');
      if (!staged) return { pushed: false, unchanged: true };
      const outside = staged.split('\n').filter((p) => p && !p.startsWith(`${V1M_DIR}/`));
      if (outside.length) throw Object.assign(new Error(`außerhalb ${V1M_DIR}/: ${outside[0]}`), { fatal: true });
      git('commit', '--quiet', '-m', message);
      git('push', '--quiet', 'origin', 'HEAD:main');
      return { pushed: true, sha: git('rev-parse', 'HEAD'), attempts: attempt, files: staged.split('\n').length };
    } catch (e) {
      if (e.fatal) throw e;
      log(`Publish Versuch ${attempt}: ${String(e.stderr ?? e.message).split('\n').find((l) => l.trim()) ?? '?'}`);
      execFileSync(process.execPath, ['-e', `setTimeout(()=>{}, ${4000 * attempt})`]);
    }
  }
  return { pushed: false, failed: true };
}

async function purge(log) {
  for (const f of V1M_FILES) {
    try { await fetch(`https://purge.jsdelivr.net/gh/jppetry/buscosun-data@main/${V1M_DIR}/${f}`, { headers: { 'user-agent': UA } }); } catch (e) { log(`purge ${f}: ${e.message}`); }
  }
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
  const log = (m) => console.error(`[mountain-obs] ${m}`);
  if (!args.store || args.store === true) { console.error('--store=<glacier/v1> fehlt'); process.exit(2); }
  const dirs = [args.fresh, args.store].filter((d) => typeof d === 'string').map((d) => resolve(d));
  const catFile = dirs.map((d) => join(d, GLACIER_STN_CATALOG_PATH)).find((p) => existsSync(p));
  if (!catFile) { console.error('kein stn/stations.json unter --fresh/--store'); process.exit(1); }
  const cat = readJson(catFile);
  if (args.table) { printHeldTable(heldTable(cat)); if (!args.out) return; }
  if (!args.out || args.out === true) { console.error('--out=<Pfad> fehlt'); process.exit(2); }
  const terrainFile = typeof args.terrain === 'string' ? resolve(args.terrain) : V1M_TERRAIN_PATH;
  const terrain = existsSync(terrainFile) ? readJson(terrainFile).stations : (log(`keine Geländetabelle ${terrainFile} — Positionsregel ohne Urteil`), {});
  const docs = loadDocs(dirs, typeof args.slot === 'string' ? args.slot : null);
  const nowMs = typeof args.now === 'string' ? Date.parse(args.now) : Date.now();
  const res = buildMountainObs({ docs, cat, terrain, nowMs });
  const checked = checkAgainstReader(res.stations, res.latest);
  const outDir = join(resolve(String(args.out)), V1M_DIR);
  mkdirSync(outDir, { recursive: true });
  const sizes = {};
  for (const [f, doc] of [['stations.json', res.stations], ['latest.json', res.latest], ['status.json', res.status], ['held.json', res.held]]) {
    const body = JSON.stringify(doc);
    writeFileSync(join(outDir, f), body);
    sizes[f] = { raw: Buffer.byteLength(body), gz: gzipSync(body).length };
  }
  let pub = null;
  if (args.push && typeof args.repo === 'string') {
    pub = publishV1m({ repoDir: resolve(args.repo), srcDir: outDir, message: `obs(v1m): ${res.status.slot} ${iso(nowMs).slice(0, 16)}Z`, log });
    if (pub.pushed) await purge(log);
  }
  const s = res.status;
  console.log(JSON.stringify({ slot: s.slot, slots: s.slots, stations: s.stations, readings: s.readings, held: s.held, newestAgeMin: s.newestAgeMin, checked, sizes, byNetwork: Object.fromEntries(Object.entries(s.byNetwork).map(([n, b]) => [n, { judged: b.judged, kept: b.kept, flagged: b.flagged, dropped: b.dropped, written: b.written, heldWritten: b.heldWritten, droppedBy: b.droppedBy }])), ...(pub ? { publish: pub } : {}) }));
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) main().catch((e) => { console.error(`[mountain-obs] Abbruch: ${e.message ?? e}`); process.exit(1); });
