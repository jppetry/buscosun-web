#!/usr/bin/env node
/**
 * road-obs.mjs — Fusion 15, task G: the air temperature of the road weather stations (SWIS, `road/v1`) as a measurement product in the
 * contract of `obs/v1` (`OBS_SCHEMA`, kind `obs/latest`, field names of `src/sources/obsStore.ts`) — the third part of the Fusion 15
 * candidate (`CubeIo.obsRoad`, off by default). Every value passes the frozen check chain of `roadObsQc.mjs`
 * (`audit/fusion-15/g/g-regel.md`); `t` is offset-corrected per 3-h window (`audit/fusion-15/g/offsets.json`), `td` is not.
 *
 *   <out>/obs/v1r/latest.json   kind obs/latest — per station `t` (UTC stamp of the reading), `v = { t, td? }` and, unlike obs/v1, the
 *                               station itself: `lat`, `lon`, `elev` (catalogue height) — no separate catalogue file
 *   <out>/obs/v1r/status.json   kind obs/status — slot, counts kept / held / dropped per rule, the offsets and their freeze
 *   <out>/obs/v1r/held.json     kind obs/held — the held-back fifth (`roadHeldBack`) in the same entry shape; no reader loads it
 *
 * Inputs from a road/v1 store (the mirror's store or `road/v1` of a buscosun-data checkout): `obs/<YYMMDDHHMM>.json` (the slot),
 * `h24/<group>/<newest ≤ slot>.json` (history for Q3/Q4), `static/stations.json` (height for Q1 and `elev`).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/obs/road-obs.mjs \
 *        --store=<road/v1 dir> [--slot=<YYMMDDHHMM>] [--offsets=audit/fusion-15/g/offsets.json] --out=<dir>
 *
 * Prints one JSON line (slot, counts, bytes raw/gz). Writes nothing outside `<out>/obs/v1r/`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { OBS_SCHEMA } from '../../src/sources/obsStore.ts';
import { roadAirFits, roadCorrected, roadDewOf, roadHeldBack, roadSeriesMask } from './roadObsQc.mjs';

export const V1R_DIR = 'obs/v1r';
export const V1R_FILES = Object.freeze(['latest.json', 'status.json', 'held.json']);
export const V1R_ID_PREFIX = 'swis:';
const SELF = fileURLToPath(import.meta.url);
const DEFAULT_OFFSETS = resolve(SELF, '../../../audit/fusion-15/g/offsets.json');
const slotMsOf = (s) => Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10));
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * Pure: one slot of `road/v1/obs` → the three documents. `h24` = Map group → h24 document (newest ≤ slot), `catalog` = stations.json,
 * `offsets` = offsets.json (`offsetK`, `vfb6`, `freeze`).
 */
export function buildRoadObs({ obsDoc, h24, catalog, offsets, builtAt }) {
  const cat = catalog.stations ?? {};
  const slotMs = obsDoc.slotMs ?? slotMsOf(obsDoc.slot);
  const vfb6 = new Set(offsets.vfb6 ?? []);
  const pts = Object.values(obsDoc.points ?? {});
  const cands = pts.filter((p) => typeof p.ta === 'number').map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, h: Number.isFinite(cat[p.id]?.h) ? cat[p.id].h : null, rs: typeof p.rs === 'number' ? p.rs : null, ta: p.ta }));
  const counts = { points: pts.length, withTa: cands.length, kept: 0, held: 0, dropped: { vfb6: 0, noHeight: 0, constOrJump: 0, neighbourBand: 0 }, tdDropped: 0 };
  const latest = {}, held = {};
  for (const c of cands) {
    const p = obsDoc.points[c.id] ?? pts.find((x) => x.id === c.id);
    if (vfb6.has(c.id)) { counts.dropped.vfb6++; continue; }
    if (c.h == null) { counts.dropped.noHeight++; continue; }
    // Q3/Q4 on the group's 24 h plus this slot
    const g = h24.get(p.g), s = g?.stations?.[c.id];
    const ms = [], ta = [];
    if (s && Array.isArray(g.slots)) g.slots.forEach((st, k) => { const m = slotMsOf(st); if (m < slotMs) { ms.push(m); ta.push(typeof s.ta?.[k] === 'number' ? s.ta[k] : null); } });
    ms.push(slotMs); ta.push(c.ta);
    if (!roadSeriesMask(ms, ta).at(-1)) { counts.dropped.constOrJump++; continue; }
    if (!roadAirFits(c, cands)) { counts.dropped.neighbourBand++; continue; }
    const readMs = Number.isFinite(p.t) ? p.t : slotMs;
    const td = roadDewOf(c.ta, typeof p.td === 'number' ? p.td : null);
    if (typeof p.td === 'number' && td == null) counts.tdDropped++;
    const e = { t: new Date(readMs).toISOString(), v: { t: roadCorrected(c.ta, readMs, offsets.offsetK), ...(td != null ? { td } : {}) }, lat: r4(c.lat), lon: r4(c.lon), elev: Math.round(c.h) };
    if (roadHeldBack(c.id)) { held[V1R_ID_PREFIX + c.id] = e; counts.held++; } else { latest[V1R_ID_PREFIX + c.id] = e; counts.kept++; }
  }
  const head = (kind, stations) => ({ schema: OBS_SCHEMA, kind, builtAt, count: Object.keys(stations).length, stations });
  const newest = Math.max(...Object.values(latest).map((e) => Date.parse(e.t)), -Infinity);
  const status = {
    schema: OBS_SCHEMA, kind: 'obs/status', builtAt, product: V1R_DIR, slot: obsDoc.slot, source: obsDoc.source ?? null,
    rule: 'buscosun-web audit/fusion-15/g/g-regel.md', freeze: offsets.freeze ?? null, offsetK: offsets.offsetK, binH: offsets.binH ?? 3,
    counts, newestAgeMin: Number.isFinite(newest) ? Math.round((Date.parse(builtAt) - newest) / 60000) : null,
  };
  return { latest: head('obs/latest', latest), held: { ...head('obs/held', held), note: 'held-back fifth (sha256(g-swis:id) mod 5 == 0) — for tests only, no reader loads it' }, status };
}

function newestStamp(dir, maxStamp) {
  if (!existsSync(dir)) return null;
  const s = readdirSync(dir).map((f) => /^(\d{10})\.json$/.exec(f)?.[1]).filter((x) => x && (!maxStamp || x <= maxStamp)).sort();
  return s.at(-1) ?? null;
}

function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
  if (!args.store || !args.out) throw new Error('usage: road-obs.mjs --store=<road/v1> [--slot=YYMMDDHHMM] [--offsets=…] --out=<dir>');
  const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
  const slot = args.slot ?? newestStamp(join(args.store, 'obs'));
  if (!slot) throw new Error(`no slot in ${join(args.store, 'obs')}`);
  const obsDoc = J(join(args.store, 'obs', `${slot}.json`));
  const h24 = new Map();
  const h24Dir = join(args.store, 'h24');
  if (existsSync(h24Dir)) for (const g of readdirSync(h24Dir)) { const s = newestStamp(join(h24Dir, g), slot); if (s) h24.set(g, J(join(h24Dir, g, `${s}.json`))); }
  const catalog = J(join(args.store, 'static', 'stations.json'));
  const offsets = J(args.offsets ?? DEFAULT_OFFSETS);
  const builtAt = args.now ?? new Date().toISOString();
  const docs = buildRoadObs({ obsDoc, h24, catalog, offsets, builtAt });
  const dir = join(args.out, V1R_DIR);
  mkdirSync(dir, { recursive: true });
  const bytes = {};
  for (const [f, d] of [['latest.json', docs.latest], ['status.json', docs.status], ['held.json', docs.held]]) {
    const b = Buffer.from(JSON.stringify(d));
    writeFileSync(join(dir, f), b);
    bytes[f] = { raw: b.length, gz: gzipSync(b, { level: 9 }).length };
  }
  console.log(JSON.stringify({ slot, h24Groups: h24.size, ...docs.status.counts, bytes }));
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) main();
