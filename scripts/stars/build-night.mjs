#!/usr/bin/env node
/**
 * Night files of the stargazing map (`sky/v1/`, contract `src/stars/snMapFile.ts`): the chance of a clear sky for tonight and the next four
 * nights on a 0.1° grid, from the newest runs of the point cube. Same functions and same cells as the place (`src/stars/snCube.ts`).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/stars/build-night.mjs
 *     --out=<tree> [--data=<tree with point/>] [--now=<iso>] [--cache=<dir>] [--always]
 *
 * Without `--data` it reads the public data store. Writes `<out>/sky/v1/<run>/n0..n4.bin` and the pointer, keeps the run before, removes older
 * ones. Exit 0 = written, or nothing new (same cube runs, same nights); 3 = not written, because too much of tonight is missing; 1 = error.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA_BASE } from '../../src/sources/dataBase.ts';
import { chunkOf, chunkPath, decodeCubeChunk, POINT_INDEX_PATH, TIER_BY_ID } from '../../src/point/cubeFormat.ts';
import { planesForChunkHeader } from '../../src/point/client/cubePoint.ts';
import { SN_PLANES } from '../../src/stars/snChance.ts';
import { cubeValues, snAxis, snPercent, tierRunMs } from '../../src/stars/snCube.ts';
import { snDates, snNight } from '../../src/stars/snNight.ts';
import { countryAt } from '../../src/stars/snPlaces.ts';
import { packNight, parseSkyIndex, SKY_DIR, SKY_GRID } from '../../src/stars/snMapFile.ts';

const H = 3_600_000, KEEP = 2, MAX_MISSING = 0.1, AT_ONCE = 4;
// corners of the three countries: the earliest sunset and the latest sunrise of them cover everyone
const CORNERS = [[55, 8.4], [54.7, 14.3], [51.2, 15], [48.1, 17.1], [46.4, 14.6], [45.9, 9], [46.2, 6], [51, 6]];
const flags = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true]; }));
const log = (m) => console.log(`[sky] ${m}`);

/** Cells inside the three countries and two around them, so the map can be drawn smoothly to the border. */
export function skyCells() {
  const { rows, cols, lat0, lon0, deg } = SKY_GRID, inside = new Uint8Array(rows * cols), out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) inside[r * cols + c] = countryAt(lat0 + r * deg, lon0 + c * deg) ? 1 : 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let near = false;
    for (let y = Math.max(0, r - 2); y <= Math.min(rows - 1, r + 2) && !near; y++) for (let x = Math.max(0, c - 2); x <= Math.min(cols - 1, c + 2); x++) if (inside[y * cols + x]) { near = true; break; }
    if (near) out.push({ i: r * cols + c, lat: lat0 + r * deg, lon: lon0 + c * deg, inside: !!inside[r * cols + c] });
  }
  return out;
}

async function bytesOf(path) {
  if (typeof flags.data === 'string') { const f = join(flags.data, path); return existsSync(f) ? new Uint8Array(readFileSync(f)) : null; }
  const keep = typeof flags.cache === 'string' && path !== POINT_INDEX_PATH ? join(flags.cache, path) : null;
  if (keep && existsSync(keep)) return new Uint8Array(readFileSync(keep));
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(`${DATA_BASE}/${path}`, { signal: AbortSignal.timeout(60_000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      const b = new Uint8Array(await r.arrayBuffer());
      if (keep) { mkdirSync(dirname(keep), { recursive: true }); writeFileSync(keep, b); }
      return b;
    } catch (e) { if (n === 4) throw e; await new Promise((ok) => setTimeout(ok, 1000 * 2 ** n)); }
  }
}

async function main() {
  if (typeof flags.out !== 'string') { console.error('--out=<Ordner> fehlt'); process.exit(2); }
  const nowMs = typeof flags.now === 'string' ? Date.parse(flags.now) : Date.now(), dir = join(flags.out, SKY_DIR), pointer = join(dir, 'index.json');
  const index = JSON.parse(new TextDecoder().decode(await bytesOf(POINT_INDEX_PATH))), run1 = tierRunMs(index, 't1');
  if (!Number.isFinite(run1)) { log('kein stündlicher Lauf im Punkt-Cube — nichts geschrieben'); process.exit(3); }
  const dates = snDates(nowMs), inputs = Object.fromEntries(['t1', 't2', 't3'].map((t) => [t, index.latestByTier[t]?.run ?? null]));
  let prev = null;
  try { prev = JSON.parse(readFileSync(pointer, 'utf8')); } catch { /* first run */ }
  if (!parseSkyIndex(prev)) prev = null;
  if (prev && !flags.always && JSON.stringify(prev.runs[0].inputs) === JSON.stringify(inputs) && prev.runs[0].nights[0].date === dates[0]) { log(`nichts Neues: ${JSON.stringify(inputs)}`); return; }

  const cells = skyCells(), n = SKY_GRID.rows * SKY_GRID.cols;
  const nights = dates.map((date, k) => {
    const all = CORNERS.map(([lat, lon]) => snNight(k, date, lat, lon)), from = Math.min(...all.map((x) => x.setMs)), to = Math.max(...all.map((x) => x.riseMs));
    // one step on either side, so the first and the last hour can be read between two values
    const axis = snAxis(index, from - 6 * H, to + 6 * H), a = axis.findLastIndex((s) => s.ms <= from), b = axis.findIndex((s) => s.ms >= to);
    return { date, file: `n${k}.bin`, axis: axis.slice(Math.max(0, a), b < 0 ? undefined : b + 1) };
  });
  const values = nights.map((x) => x.axis.map(() => new Float32Array(n).fill(NaN)));
  const jobs = [];
  for (const tier of ['t1', 't2', 't3']) {
    const wanted = nights.flatMap((x, k) => x.axis.flatMap((s, t) => (s.tier === tier ? [{ s, out: values[k][t] }] : [])));
    if (!wanted.length) continue;
    const T = TIER_BY_ID[tier], chunks = new Map();
    for (const c of cells) {
      const iy = Math.round((c.lat - T.lat0) / T.deg), ix = Math.round((c.lon - T.lon0) / T.deg), ch = chunkOf(iy, ix), key = chunkPath(index.latestByTier[tier].run, T, ch.cy, ch.cx);
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key).push({ i: c.i, iy, ix });
    }
    for (const [path, list] of chunks) jobs.push({ path, list, wanted });
  }
  log(`${jobs.length} Dateien des Punkt-Cubes, ${cells.length} Zellen, Nächte ${dates[0]} bis ${dates[4]}`);
  let lost = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const b = await bytesOf(j.path), planes = b && planesForChunkHeader(b);
      if (!planes) { lost++; continue; }
      const chunk = await decodeCubeChunk(b, { planes, wanted: SN_PLANES });
      for (const c of j.list) for (const { s, out } of j.wanted) { const p = snPercent(cubeValues(chunk, planes, s.it, c.iy, c.ix), run1, s.ms); if (p != null) out[c.i] = p; }
    }
  }));
  const own = cells.filter((c) => c.inside), missing = (k) => values[k].reduce((a, v) => a + own.filter((c) => Number.isNaN(v[c.i])).length, 0) / (own.length * Math.max(1, values[k].length));
  log(`fehlende Werte je Nacht: ${nights.map((_, k) => `${(100 * missing(k)).toFixed(1)} %`).join(', ')}${lost ? `, ${lost} Dateien nicht lesbar` : ''}`);
  if (!values[0].length || missing(0) > MAX_MISSING) { log('Lauf NICHT geschrieben: für heute fehlt zu viel'); process.exit(3); }

  const run = new Date(nowMs).toISOString().replace(/\D/g, '').slice(0, 12), to = join(dir, run), sizes = [];
  mkdirSync(to, { recursive: true });
  for (const [k, x] of nights.entries()) { const b = await packNight(values[k]); writeFileSync(join(to, x.file), b); sizes.push(b.length); }
  const entry = { run, runAt: new Date(run1).toISOString(), inputs, nights: nights.map((x) => { const about = x.axis.findIndex((s) => s.tier !== 't1'); return { date: x.date, file: x.file, steps: x.axis.map((s) => s.ms), about: about < 0 ? x.axis.length : about }; }) };
  const runs = [entry, ...(prev?.runs ?? []).filter((r) => r.run !== run)], doc = { schema: 1, updatedAt: new Date(nowMs).toISOString(), runs: runs.slice(0, KEEP) };
  if (!parseSkyIndex(doc)) throw new Error('eigener Zeiger unlesbar');
  // the pointer comes last, and only then the old runs go
  writeFileSync(`${pointer}.tmp`, `${JSON.stringify(doc)}\n`);
  renameSync(`${pointer}.tmp`, pointer);
  for (const r of runs.slice(KEEP)) rmSync(join(dir, r.run), { recursive: true, force: true });
  log(`geschrieben ${run}: ${sizes.map((b) => `${Math.round(b / 1024)} KB`).join(', ')}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
