import { readdirSync, existsSync, writeFileSync, renameSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { readArchiveSlot, ARCHIVE_SENTINEL } from 'file:///C:/dev/buscosun-web/scripts/fusionfit/lib/archiveAdapter.mjs';
import { sunAltitudeDeg } from 'file:///C:/dev/buscosun-web/src/photo/sun.ts';
import { nightAhead } from 'file:///C:/dev/buscosun-web/src/stars/snClear.ts';
import { readFileSync } from 'node:fs';
const [OUT, LIST, K, N] = process.argv.slice(2), A = 'C:/dev/buscosun-archiv', ids = new Set(JSON.parse(readFileSync(LIST, 'utf8')));
const CUBE = ['clcl','clcm','clch','clct','clct_sd','t2m','td2m','u10','v10','rh925','rh850','rh700','t925','t850','zInv','dTInv','zBase'], OWN = ['clcl','clcm','clch','clct','t2m','td2m','vis'];
const q = (v, s) => (v == null || v === ARCHIVE_SENTINEL || !s ? null : +(v * s.scale + s.offset).toPrecision(5));
const files = readdirSync(A).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().flatMap((d) => readdirSync(`${A}/${d}`).filter((f) => /^\d{4}\.json\.gz$/.test(f)).map((f) => [d, f])).filter((_, i) => i % +N === +K);
for (const [d, f] of files) {
  const out = `${OUT}/${d}-${f}`; if (existsSync(out)) continue;
  const s = readArchiveSlot(`${A}/${d}/${f}`), rows = [];
  for (const p of s.points) { if (!ids.has(p.id)) continue;
    const at = new Map(), own = new Map(), r = s.stations?.byPoint?.[p.id];
    for (const [ti, t] of [[3,'t3'],[2,'t2'],[1,'t1']]) { const c = s.cube?.[t], b = c?.byPoint?.[p.id]; if (!b) continue; const run = Date.parse(c.runAt); c.leadHours.forEach((L, i) => { const ms = run + L * 36e5; if (ms > s.slotAtMs) at.set(ms, [ti, ...CUBE.map((k) => q(b.planes[k]?.[i], s.scales.cube[t][k]))]); }); }
    if (r?.planes) s.stations.leadHours.forEach((L, i) => own.set(Date.parse(s.stations.runAt) + L * 36e5, OWN.map((k) => q(r.planes[k]?.[i], s.stations.scales[k]))));
    for (const [ms, v] of at) { if (sunAltitudeDeg(new Date(ms), p.lat, p.lon) >= -12) continue; const k = nightAhead(s.slotAtMs, ms, p.lon); if (k > 6) continue; rows.push([p.id, ms, k, ...v, ...(own.get(ms) ?? OWN.map(() => null))]); } }
  writeFileSync(out + '.tmp', gzipSync(JSON.stringify(rows))); renameSync(out + '.tmp', out); console.log(d, f, rows.length);
}
