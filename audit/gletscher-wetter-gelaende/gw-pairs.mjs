#!/usr/bin/env node
/**
 * Phase GW, step 4 — the pairs of the frozen rule (audit/gletscher-wetter-gelaende/gw-regel.md §2): per start the glaciers with own answers whose
 * GM-4a temperature station (mapping `ext.glaciers[id].t`) lies INSIDE the elevation range of the weather row (tongue ≤ station ≤ top), one glacier per
 * station (smallest outline distance, then |dz|, then id), the station's group (held-back / mountain product / obs/v1). Counts only, no forecast.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/gletscher-wetter-gelaende/gw-pairs.mjs --view=<glacier v1 view> --snap=<snap dir> [--out=<json>]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bandsOf } from '../../scripts/glacier/lib/meltcore.mjs';
import { heldBack } from '../../scripts/obs/mountain-obs.mjs';

const MOUNTAIN_NETS = new Set(['imis', 'tirol', 'bz']);
const km = (aLat, aLon, bLat, bLon) => {
  const R = 6371, dLat = ((bLat - aLat) * Math.PI) / 180, dLon = ((bLon - aLon) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
/** The distance rule of the station mapping (`ext.rule.km`, from the outline). */
const MAP_KM = 5;
/** Distance (km) of a point to a GeoJSON (Multi)Polygon: 0 inside, else to the nearest edge — local equirectangular metres. */
export function outlineKm(geom, lat, lon) {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.54;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let inside = false, best = Infinity;
  for (const poly of polys) {
    poly.forEach((ring, ri) => {
      let inRing = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inRing = !inRing;
        const ax = (xj - lon) * kx, ay = (yj - lat) * ky, bx = (xi - lon) * kx, by = (yi - lat) * ky;
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        const t = L > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
      if (ri === 0 && inRing) inside = true; else if (ri > 0 && inRing) inside = false;
    });
  }
  return inside ? 0 : best;
}

/** The glaciers that run on their own answers in melt.mjs (A/B, and C without an A/B neighbour of the region within 60 km). */
export function ownGlaciers(cat) {
  const ab = cat.filter((g) => g.klass !== 'C');
  return cat.filter((g) => g.klass !== 'C' || !ab.some((x) => x.region === g.region && km(g.lat, g.lon, x.lat, x.lon) <= 60));
}

/** The pairs of one start: [{ g, s, net, group, elev, km, dz, z }] — `z` = the three elevations of the weather row. */
export function pairsOfStart({ view, snap }) {
  const ix = J(join(view, 'index.json'));
  const build = ix.static.build;
  const cat = J(join(view, 'static', build, 'catalog.json')).glaciers;
  const hyp = new Map();
  const hypOf = (r) => { if (!hyp.has(r)) hyp.set(r, J(join(view, 'static', build, 'hypso', `${r}.json`)).glaciers); return hyp.get(r); };
  // the mapping the start's index names; a snapshot without index: its newest mapping file (highest number)
  const mapDir = join(snap, 'glacier', 'v1', 'stn', 'map');
  const named = existsSync(join(snap, 'glacier', 'v1', 'index.json')) ? J(join(snap, 'glacier', 'v1', 'index.json')).stations.map : null;
  const mapName = named ?? readdirSync(mapDir).map((f) => f.replace(/\.json$/, '')).sort((a, b) => Number(a.split('.').pop()) - Number(b.split('.').pop())).pop();
  const map = J(join(mapDir, `${mapName}.json`));
  const sIx = { stations: { map: mapName } };
  // held-back mountain stations (never in obs/v1m): catalogue rows of held.json of the start's mountain file
  const heldRows = (() => { try { return J(join(snap, 'obs', 'v1m', 'held.json')).catalog?.stations ?? J(join(snap, 'obs', 'v1m', 'held.json')).stations ?? []; } catch { return []; } })();
  const held = (Array.isArray(heldRows) ? heldRows : Object.values(heldRows)).filter((s) => Number.isFinite(s?.lat) && Number.isFinite(s?.elev) && heldBack(s.id));
  const outlines = new Map();
  const outlineOf = (g) => {
    if (!outlines.has(g.region)) {
      const m = new Map();
      try { for (const f of J(join(view, 'static', build, 'outline', `${g.region}-L1.json`)).features) m.set(f.properties.id, f.geometry); } catch { /* none */ }
      outlines.set(g.region, m);
    }
    return outlines.get(g.region).get(g.id) ?? null;
  };
  const byStation = new Map();
  for (const g of ownGlaciers(cat)) {
    const h = hypOf(g.region)[g.id];
    if (!h?.a?.some((v) => v > 0)) continue;
    const zb = bandsOf(h).zb, z = [zb[0], g.z[1], zb[zb.length - 1]];
    const inside = (e) => e >= z[0] && e <= z[2];
    // rule §2: a held-back mountain station that qualifies (≤ mapping km from the L1 outline, inside tongue … top) first, the nearest; else the GM-4a station
    let pick = null;
    const geom = held.length ? outlineOf(g) : null;
    if (geom) {
      for (const s of held) {
        if (!inside(s.elev) || km(g.lat, g.lon, s.lat, s.lon) > 40) continue;
        const d = outlineKm(geom, s.lat, s.lon);
        if (d <= MAP_KM && (!pick || d < pick.km)) pick = { sid: s.id, km: Math.round(d * 10) / 10, dz: Math.round(s.elev - g.z[1]), elev: s.elev };
      }
    }
    if (!pick) {
      const t = map.ext?.glaciers?.[g.id]?.t;
      const st = t ? map.ext.stations[t[0]] : null;
      if (!st || !inside(st.elev)) continue;
      pick = { sid: t[0], km: t[1], dz: t[2], elev: st.elev };
    }
    const { sid, km: d, dz } = pick;
    const net = sid.split(':')[0];
    const cand = { g: g.id, country: g.country, s: sid, net, group: MOUNTAIN_NETS.has(net) ? (heldBack(sid) ? 'held' : 'product') : 'obs-v1', elev: pick.elev, km: d, dz, z };
    const prev = byStation.get(sid);
    if (!prev || d < prev.km || (d === prev.km && (Math.abs(dz) < Math.abs(prev.dz) || (Math.abs(dz) === Math.abs(prev.dz) && g.id < prev.g)))) byStation.set(sid, cand);
  }
  return { map: sIx.stations.map, build, pairs: [...byStation.values()].sort((a, b) => (a.s < b.s ? -1 : 1)) };
}

if (process.argv[1] && /gw-pairs\.mjs$/.test(process.argv[1])) {
  const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const r = pairsOfStart({ view: arg('view'), snap: arg('snap') });
  const by = (k) => r.pairs.reduce((m, p) => ((m[p[k]] = (m[p[k]] ?? 0) + 1), m), {});
  const out = { map: r.map, build: r.build, stations: r.pairs.length, glaciers: new Set(r.pairs.map((p) => p.g)).size, group: by('group'), country: by('country'), band: r.pairs.reduce((m, p) => { const b = `${Math.floor(p.elev / 500) * 500}`; m[b] = (m[b] ?? 0) + 1; return m; }, {}) };
  console.log(JSON.stringify(out));
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify({ ...out, pairs: r.pairs }));
}
