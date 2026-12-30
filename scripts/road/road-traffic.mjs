#!/usr/bin/env node
/**
 * Messages of Die Autobahn GmbH des Bundes for the Autobahn page (audit/autobahn-neu.md): reads `verkehr.autobahn.de/o/autobahn`
 * for all visitors at once, puts every message on our motorway net and writes three small files under `<root>/road/tr/v1/`:
 *   latest.json  messages (jams, accidents, closures, roadworks) — every few minutes
 *   net.json     motorways, junctions, segments, crossings — once per run, only replaced when it changed
 *   now.json     road state of the whole net for the overview map — per measured slot (15 min)
 * One long run (pattern of radar-mirror.mjs): `RUN_MINUTES`, publishing through `R2_PUBLISH_CMD <root> road-traffic`, the
 * successor is dispatched at the end. A failed road keeps its last good messages until they are too old, then it is named in
 * `gap`; a service that cannot be read never empties the file.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/road/road-traffic.mjs <root> [--once]
 */
import { mkdirSync, writeFileSync, renameSync, readFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_BASE } from '../../src/sources/dataBase.ts';
import { loadRoadCorridors, loadRoadFc, loadRoadFcIndex, loadRoadSlot } from '../../src/road/roadClient.ts';
import { loadRoadHz, loadRoadSegments } from '../../src/road/roadHzClient.ts';
import { AB_DEAD_MS, AB_LATEST_PATH, AB_NET_PATH, AB_NOW_PATH, AB_REPO_DIR, AB_SERVICES, parseAbLatest, parseAbNet, parseAbNow } from '../../src/road/ab/abNet.ts';
import { abFcOf, abHazardsOf, abNowMore, abNowRow, abStationsOf } from '../../src/road/ab/abWeather.ts';
import { buildAbNet, mapAbMessages } from '../../src/road/ab/abBuild.ts';

const API = 'https://verkehr.autobahn.de/o/autobahn/';
const MIN = 60_000;
/** Reading cadence: warnings change by the minute, roadworks by the day. */
export const EVERY_MS = Object.freeze({ warning: 3 * MIN, closure: 15 * MIN, roadworks: 60 * MIN });
const PARALLEL = 6;
const SOURCE = 'Die Autobahn GmbH des Bundes (Autobahn App, verkehr.autobahn.de), auf das Autobahnnetz von buscosun gelegt; Netz © OpenStreetMap-Mitwirkende (ODbL), © GeoBasis-DE / BKG (dl-de/by-2.0)';

const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pool(items, n, f) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await f(items[i++]); })); }

/** Reader with a memory of ETags: an unchanged road costs no body. */
export function makeReader(fetchFn = fetch) {
  const tags = new Map();
  return async (path) => {
    let last;
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(700 * i);
      try {
        const have = tags.get(path);
        const r = await fetchFn(API + path, { headers: { accept: 'application/json', 'user-agent': 'road-messages/1.0', ...(have ? { 'if-none-match': have.tag } : {}) }, signal: AbortSignal.timeout(20_000) });
        if (r.status === 304 && have) return have.body;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const body = await r.json(), tag = r.headers.get('etag');
        if (tag) tags.set(path, { tag, body });
        return body;
      } catch (e) { last = e; }
    }
    throw last;
  };
}

/** What was read, per road and service, with the time of the last good reading. */
export class Messages {
  constructor(read) { this.read = read; this.roads = []; this.got = {}; this.src = { warning: null, closure: null, roadworks: null }; }
  async readRoads() {
    const j = await this.read('');
    const roads = [...new Set((j.roads ?? []).map((r) => String(r).trim()).filter((r) => /^A\d+[A-Z]?$/i.test(r)))];
    if (roads.length < 50) throw new Error(`only ${roads.length} roads`);
    this.roads = roads;
  }
  async readService(s, nowMs) {
    const fresh = {};
    let bad = 0, n = 0;
    await pool(this.roads, PARALLEL, async (r) => {
      try {
        const list = (await this.read(`${encodeURIComponent(r)}/services/${s}`))[s];
        // An answer without the list is no "nothing reported".
        if (!Array.isArray(list)) throw new Error(`${r} ${s}: no list`);
        fresh[r] = { at: nowMs, list }; n += list.length;
      } catch { bad++; }
    });
    // Not one message on all motorways of Germany: the service is broken, not the roads free.
    if (!n) return this.roads.length;
    for (const [r, v] of Object.entries(fresh)) (this.got[r] ??= {})[s] = v;
    // A handful of failed roads is named in `gap` later; with more the whole reading does not count as new.
    if (bad <= this.roads.length * 0.05) this.src[s] = nowMs;
    return bad;
  }
  file(ix, nowMs, killed) {
    const raw = {}, gap = new Set();
    for (const r of this.roads) for (const s of AB_SERVICES) {
      const g = this.got[r]?.[s];
      if (g && nowMs - g.at <= AB_DEAD_MS[s]) (raw[r] ??= {})[s] = g.list; else if (s !== 'roadworks') gap.add(r);
    }
    // A motorway of our net the operator does not list has no messages either way.
    const listed = new Set(this.roads.map((r) => r.toUpperCase()));
    if (listed.size) for (const c of ix.net.c) if (!listed.has(c.road.replace(/\s/g, '').toUpperCase())) gap.add(c.road);
    const { msg, left } = killed ? { msg: [], left: {} } : mapAbMessages(ix, raw, nowMs);
    return { doc: { schema: 1, product: 'road-tr', at: nowMs, src: { ...this.src }, killed, source: SOURCE, ...(gap.size ? { gap: [...gap].sort() } : {}), msg }, left };
  }
}

function write(root, name, doc) {
  const p = join(root, AB_REPO_DIR, name);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(`${p}.part`, JSON.stringify(doc));
  renameSync(`${p}.part`, p);
}
const readLocal = (root, name) => { try { return JSON.parse(readFileSync(join(root, AB_REPO_DIR, name), 'utf8')); } catch { return null; } };

function publish(root, what) {
  const cmd = process.env.R2_PUBLISH_CMD;
  if (process.env.PUBLISH_TARGET !== 'r2' || !cmd) return Promise.resolve(true);
  return new Promise((resolve) => execFile(process.execPath, [cmd, root, 'road-traffic'], { env: { ...process.env, R2_PUBLISH_MESSAGE: what }, timeout: 4 * MIN }, (e, out, err) => {
    if (e) log(`publish failed: ${String(err || e.message).trim().split('\n').pop()}`);
    resolve(!e);
  }));
}

/** Outline of Germany for the overview map, thinned to about 3 km. */
function outline() {
  const g = JSON.parse(readFileSync(new URL('./de-outline.geojson', import.meta.url), 'utf8')), geo = g.features?.[0]?.geometry ?? g.geometry ?? g;
  const rings = (geo.type === 'MultiPolygon' ? geo.coordinates.map((p) => p[0]) : [geo.coordinates[0]]).filter((r) => r.length > 12);
  return rings.map((r) => r.reduce((o, [x, y]) => { const l = o[o.length - 1]; if (!l || Math.abs(x - l[0]) + Math.abs(y - l[1]) >= 0.03) o.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]); return o; }, []));
}

async function successor() {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, WORKFLOW_FILE: wf } = process.env;
  if (!token || !repo || !wf) return;
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${wf}/dispatches`, { method: 'POST', headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' }, body: JSON.stringify({ ref: process.env.BRANCH || 'main' }) });
  log(`successor: HTTP ${r.status}`);
}

async function main() {
  const root = process.argv[2], once = process.argv.includes('--once');
  if (!root) { console.error('usage: road-traffic.mjs <root> [--once]'); process.exit(2); }
  const until = Date.now() + Number(process.env.RUN_MINUTES || 345) * MIN, killed = process.env.ROAD_TRAFFIC_KILL === '1';

  const [corr, seg] = await Promise.all([loadRoadCorridors(), loadRoadSegments()]);
  if (!corr?.corridors.length || !seg?.segments.length) throw new Error('corridors or segments not readable');
  const ix = buildAbNet(corr.corridors, seg.segments, new Date().toISOString());
  ix.net.de = outline();
  if (!parseAbNet(ix.net)) throw new Error('net does not pass the client check');
  // The build time alone is no change (the page would load the same net again).
  const base = `${DATA_BASE}/${AB_REPO_DIR}/`;
  const live = async (name, parse) => { try { const r = await fetch(base + name, { cache: 'no-cache' }); return r.ok ? parse(await r.json()) : null; } catch { return null; } };
  const old = await live(AB_NET_PATH, parseAbNet);
  if (old && JSON.stringify({ ...old, made: '' }) === JSON.stringify({ ...ix.net, made: '' })) ix.net.made = old.made;
  write(root, AB_NET_PATH, { ...ix.net, c: ix.net.c.map(({ km, ...c }) => c) });
  log(`net: ${ix.net.c.length} corridors, ${ix.net.links.length} crossings`);
  // The publisher deletes what is missing in the tree: start from the published files.
  for (const [n, p] of [[AB_LATEST_PATH, parseAbLatest], [AB_NOW_PATH, parseAbNow]]) if (!existsSync(join(root, AB_REPO_DIR, n))) { const j = await live(n, p); if (j) write(root, n, j); }

  const M = new Messages(makeReader()), next = { warning: 0, closure: 0, roadworks: 0, roads: 0, now: 0, killed: 0 };
  const fc = { run: null, byId: new Map() };
  let slot = readLocal(root, AB_NOW_PATH)?.slotMs ?? 0, first = true, fails = 0;

  async function roadStates(nowMs) {
    const o = await loadRoadSlot(nowMs);
    if (!o.obs || o.obs.slotMs <= slot) return false;
    const hz = await loadRoadHz(o.obs.slot);
    // The hazards of a slot are published moments after its measurements: wait for them one round.
    if (hz.file && hz.file.slotMs < o.obs.slotMs && nowMs - o.obs.slotMs < 40 * MIN) return false;
    const index = await loadRoadFcIndex(), top = index?.runs?.[0]?.run ?? null;
    if (top && top !== fc.run) {
      let bad = 0;
      await pool(ix.net.c, 12, async (c) => { const l = await loadRoadFc('corridor', c.id, nowMs, undefined, index).catch(() => null); if (l?.file) fc.byId.set(c.id, abFcOf(l.file)); else bad++; });
      if (!bad) fc.run = top;
      log(`forecast ${top}: ${ix.net.c.length - bad} of ${ix.net.c.length}`);
    }
    const byId = new Map(o.obs.points.map((p) => [p.id, p])), c = {}, x = {};
    for (const q of ix.net.c) {
      const d = { fc: fc.byId.get(q.id) ?? null, st: abStationsOf(q, byId), z: abHazardsOf(q, hz.file?.seg ?? null), slotMs: hz.file?.slotMs ?? o.obs.slotMs };
      c[q.id] = abNowRow(q, d, nowMs); x[q.id] = abNowMore(q, d, nowMs);
    }
    const doc = { schema: 1, product: 'road-tr-now', slotMs: o.obs.slotMs, at: nowMs, c, x };
    if (!parseAbNow(doc)?.x) throw new Error('road states do not pass the client check');
    write(root, AB_NOW_PATH, doc);
    slot = o.obs.slotMs;
    return true;
  }

  for (;;) {
    const now = Date.now(), did = [];
    try {
      if (now >= next.roads) { await M.readRoads(); next.roads = now + 6 * 60 * MIN; }
      for (const s of AB_SERVICES) if (!killed && now >= next[s]) {
        const bad = await M.readService(s, now);
        next[s] = now + (bad > M.roads.length * 0.05 ? Math.min(EVERY_MS[s], 5 * MIN) : EVERY_MS[s]) - 5_000;
        did.push(bad ? `${s} (${bad} roads failed)` : s);
      }
    } catch (e) { log(`messages: ${e.message}`); }
    if (killed || (did.length && AB_SERVICES.some((s) => M.src[s] != null))) {
      const { doc, left } = M.file(ix, Date.now(), killed);
      if (!parseAbLatest(doc) || parseAbLatest(doc).msg.length !== doc.msg.length) throw new Error('messages do not pass the client check');
      // Switched off: the file only shows once an hour that the job is alive.
      if (!killed || now >= next.killed) {
        next.killed = now + 60 * MIN;
        write(root, AB_LATEST_PATH, doc);
        const n = {}; for (const m of doc.msg) n[m.k] = (n[m.k] ?? 0) + 1;
        did.push(`${doc.msg.length} messages ${JSON.stringify(n)}, left out ${JSON.stringify(left)}`);
      }
    }
    if (now >= next.now) { next.now = now + MIN; try { if (await roadStates(now)) did.push('road states'); } catch (e) { log(`road states: ${e.message}`); } }
    if (did.length) log(did.join(' · '));
    const whole = [AB_NET_PATH, AB_LATEST_PATH, AB_NOW_PATH].every((n) => existsSync(join(root, AB_REPO_DIR, n)));
    if (whole && (did.length || first)) { const ok = await publish(root, did.join(' ')); fails = ok ? 0 : fails + 1; if (ok) first = false; }
    if (fails >= 20) throw new Error('20 failed publishes in a row');
    if (once) { if (fails) throw new Error('not published'); if (!whole) throw new Error('not all three files could be written'); return; }
    if (Date.now() >= until) break;
    await sleep(Math.max(1_000, 30_000 - (Date.now() - now)));
  }
  await successor();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
