/**
 * Phase GW (audit/gletscher-wetter-gelaende.md) — the weather at the glacier on REAL terrain and WITH measurements, as a shadow next to the published run.
 *
 * Two PRODUCER SWITCHES of `melt.mjs`, both off by default; with both off nothing of this file is read and every published file is byte for byte what
 * it was. The published run never reads the variant: its answers, rows and files stay those of flat terrain without measurements.
 *  - `--terrain=flat|shadow` (`GLACIER_TERRAIN`): `shadow` = each of the three answers of a glacier (tongue, median, top) at the location of its level
 *    with the terrain the browser hands buscosun Fusion for a point (`CubeTerrain`), from the point file of `terrain_params.py --points-out`
 *    (`--terrain-points=<json>` / `GLACIER_TERRAIN_POINTS`; default `static/<build>/terrain-points.json` of the glacier data). A missing or unreadable
 *    file, one of another catalogue build, or a level whose elevation is not the one of the weather row: that part is computed flat, and the status
 *    line says why — never an error of the run.
 *  - `--obs=off|shadow` (`GLACIER_OBS`): `shadow` = the answers get the measurements the way the browser gets them: `obs/v1` of the data checkout
 *    through the engine's measurement hook (the hook of `citytemp/city-temps.mjs`, the same call as `fetchCubeObs`, product branch) and `obs/v1m`
 *    through the reader of buscosun Fusion 15 (`obsMountain` of the stage), with the browser's age limits. The reader asks the network; inside the run
 *    `checkoutFetch` answers the URLs of the two products from the checkout (a missing file = 404), every other URL goes on unchanged. A missing or too
 *    old file: computed without it, the notes and the status line say so.
 * The variant of a glacier is written to `melt/wx/<run>/var-<region>.json` (no page reads it): t per level and hour (48 h), tn/tx per level and day
 * (14 d), new snow per level and day, the elevations the answers are for, and per level whether the answer carried an anchor or mountain
 * measurements. Only glaciers on their own answers; a neighbour's forcing has no variant.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { obsHookOf } from '../../citytemp/city-temps.mjs';
import { OBS_CDN_BASE, OBS_RAW_BASE, OBS_MTN_BASE, OBS_MTN_DIR, OBS_DIR, OBS_LATEST_PATH, OBS_MTN_PRODUCT_MAX_AGE_MS, loadObsMountain } from '../../../src/sources/obsStore.ts';

export const GW_TERRAIN_MODES = Object.freeze(['flat', 'shadow']);
export const GW_TERRAIN_DEFAULT = 'flat';
/** `on` (GW2) = the measurements also go into the PUBLISHED answers (and into a variant, when the terrain shadow is on). */
export const GW_OBS_MODES = Object.freeze(['off', 'shadow', 'on']);
export const GW_OBS_DEFAULT = 'off';
/**
 * GW2 (V-GW-2) — how the published answers hand their flat terrain to buscosun Fusion. `legacy` (default until Jan flips it) = `terrainOverride`,
 * as before: the override lands in `forecastFromBundle`, AFTER the bundle reader picked the MOSMIX station member, so `judgeStation` saw no
 * elevation and took the member unchecked. `check` = the same flat terrain through the terrain reader of the bundle (`terrainReaderOf`), so the
 * member is judged with the elevation like in the browser (±`SELECTION.stationMaxDElevM`).
 */
export const GW_MEMBER_MODES = Object.freeze(['legacy', 'check']);
export const GW_MEMBER_DEFAULT = 'legacy';
export const GW_POINTS_KIND = 'glacier/terrain-points';
export const GW_POINTS_FILE = 'terrain-points.json';
/** A level of the point file belongs to the weather row only when its elevation is the row's (both are band centres or the catalogue median). set. */
export const GW_LEVEL_TOL_M = 1;
export const GW_VARIANT_KIND = 'glacier/weather-variant';
/** Shadow file of one region next to the hourly chunk (region names never start with `var-`). */
export const glacierWeatherVariantPath = (run, region) => `melt/wx/${run}/var-${region}.json`;

const wordOf = (value, modes, def, what) => {
  const v = value == null || value === '' ? def : String(value).trim();
  if (!modes.includes(v)) throw new Error(`${what}: unbekanntes Wort „${v}" (erlaubt: ${modes.join(', ')})`);
  return v;
};
export const gwTerrainModeOf = (v) => wordOf(v, GW_TERRAIN_MODES, GW_TERRAIN_DEFAULT, 'GLACIER_TERRAIN');
export const gwObsModeOf = (v) => wordOf(v, GW_OBS_MODES, GW_OBS_DEFAULT, 'GLACIER_OBS');
export const gwMemberModeOf = (v) => wordOf(v, GW_MEMBER_MODES, GW_MEMBER_DEFAULT, 'GLACIER_MEMBER_ELEV');

/** The point file: `{ doc, sha, file }` or `{ why }`; never throws. */
export function loadTerrainPoints(file, build) {
  if (!file || !existsSync(file)) return { why: `Punktdatei fehlt (${file ?? '—'})` };
  let raw, doc;
  try { raw = readFileSync(file); doc = JSON.parse(raw.toString('utf8')); } catch (e) { return { why: `Punktdatei nicht lesbar: ${String(e?.message ?? e).split('\n')[0]}` }; }
  if (doc?.kind !== GW_POINTS_KIND || doc.schema !== 1 || !doc.glaciers) return { why: 'Punktdatei hat nicht die Form glacier/terrain-points Schema 1' };
  if (build && doc.build !== build) return { why: `Punktdatei für den Katalog ${doc.build}, der Lauf rechnet ${build}` };
  return { doc, file, sha: createHash('sha256').update(raw).digest('hex'), bytes: raw.length };
}

const CUBE_TERRAIN_KEYS = ['elevationM', 'tpi500M', 'tpi2000M', 'svf', 'slopeDeg', 'aspectDeg', 'horizonDeg', 'scales', 'sinkDepthM'];
/** The point of level `i` of a glacier at elevation `zz`: `{ lat, lon, terrain }` (terrain = exactly the `CubeTerrain` fields) or `{ why }`. */
export function terrainPointOf(doc, id, i, zz) {
  const e = doc.glaciers[id];
  if (!e) return { why: 'no-entry' };
  if (e.why) return { why: 'entry-without-terrain' };
  const lv = e.levels?.[i];
  if (!lv || lv.why || lv.terrain?.elevationM == null || !lv.terrain.scales) return { why: 'level-without-terrain' };
  if (!(Math.abs(lv.z - zz) <= GW_LEVEL_TOL_M)) return { why: 'z-mismatch' };
  const terrain = {};
  for (const k of CUBE_TERRAIN_KEYS) terrain[k] = lv.terrain[k] ?? null;
  return { lat: lv.lat, lon: lv.lon, terrain };
}

/**
 * `fetch` that answers the two measurement products from the checkout `dataDir` (`obs/v1`, `obs/v1m`; jsDelivr and raw alike) and hands every
 * other request to `base`. A missing file is a 404 like on the CDN. `install()` puts it in place of the global, `restore()` takes it back.
 */
export function checkoutFetch(dataDir, base = globalThis.fetch) {
  const prefixes = [
    [OBS_MTN_BASE.raw, OBS_MTN_DIR], [OBS_MTN_BASE.cdn, OBS_MTN_DIR], [OBS_RAW_BASE, OBS_DIR], [OBS_CDN_BASE, OBS_DIR],
  ];
  const counts = { served: 0, missing: 0 };
  const f = async (url, init) => {
    const u = typeof url === 'string' ? url : url?.url ?? String(url);
    for (const [p, dir] of prefixes) {
      if (u.startsWith(`${p}/`)) {
        const file = join(dataDir, dir, u.slice(p.length + 1).split('?')[0]);
        if (!existsSync(file)) { counts.missing++; return new Response('not in checkout', { status: 404 }); }
        counts.served++;
        return new Response(readFileSync(file), { status: 200, headers: { 'content-type': 'application/json' } });
      }
    }
    return base(url, init);
  };
  let prev = null;
  return { fetch: f, counts, install() { prev = globalThis.fetch; globalThis.fetch = f; }, restore() { if (prev) globalThis.fetch = prev; prev = null; } };
}

/**
 * The measurement part of a run: the hook on `obs/v1` of the checkout and the state of `obs/v1m` (read once through the same reader as the engine,
 * so the status line can name it). Never throws.
 */
export async function gwObsOf(dataDir, nowMs) {
  const hook = obsHookOf(dataDir, nowMs);
  const shim = checkoutFetch(dataDir);
  shim.install();
  let mtn;
  try { const m = await loadObsMountain({ nowMs }); mtn = m.ok ? `${OBS_MTN_DIR}/${OBS_LATEST_PATH} ${m.ageMin} min alt` : m.why; } catch (e) { mtn = `${OBS_MTN_DIR}: ${String(e?.message ?? e)}`; }
  return { hook: hook.obs, v1: hook.note, v1m: mtn, mtnLimitMin: OBS_MTN_PRODUCT_MAX_AGE_MS / 60_000, shim };
}

/** What the notes of an answer say about the measurements: anchored (pairs > 0) and how many mountain measurements joined. */
export function obsOfNotes(notes) {
  const anchored = (notes ?? []).some((n) => /^anchor: \d+ Paar/.test(n));
  const m = (notes ?? []).map((n) => /^obsMountain: .*dazu (\d+) Messung/.exec(n)).find(Boolean);
  return { anchored, mountain: m ? Number(m[1]) : 0 };
}

/** The row of one glacier in the variant file, from the weather row of the variant answers (`weatherOfGlacier`) and its hourly part. */
export function variantRowOf({ z, w, obs }) {
  return { z: z.map((v) => Math.round(v)), t: w.hourly.t, tn: w.row.tn, tx: w.row.tx, ...(w.row.sn ? { sn: w.row.sn } : {}), a: obs.map((o) => (o.anchored ? 1 : 0)), m: obs.map((o) => o.mountain) };
}

/** The variant document of one region. */
export function variantDocOf({ head, region, hours, days, switches, applied, points, obs, glaciers }) {
  return {
    ...head, kind: GW_VARIANT_KIND, shadow: true, region, hours, days, switches, applied,
    note: 'Schatten: Wetter am Gletscher mit echtem Gelände und/oder Messungen (Phase GW); keine Seite liest diese Datei',
    ...(points ? { points } : {}), ...(obs ? { obs } : {}),
    fields: { z: 'elevations the three answers are for (tongue, median, top; m)', t: 'temperature per level and hour from the run hour (°C)', tn: 'daily minimum per level', tx: 'daily maximum per level', sn: 'new snow per level and day (mm w.e.)', a: 'answer anchored on measurements per level (1/0)', m: 'mountain measurements (obs/v1m) that joined, per level' },
    glaciers,
  };
}
