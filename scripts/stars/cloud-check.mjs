#!/usr/bin/env node
/**
 * cloud-check.mjs — does "clear" mean clear at night? The forecast of the point archive (`buscosun-archiv`, read only) against the
 * measured cloud cover (docs/superpowers/plans/2027-01-02-sternennacht-1-wolken.md, report `audit/sternennacht-wolken.md`).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/stars/cloud-check.mjs \
 *        --extract --out=<dir> [--archive=C:/dev/buscosun-archiv] [--days=2026-11-10,…]    one small file per day, resumable
 *        --score --out=<dir>                                                                prints the tables
 *
 * Only dark hours (sun lower than 12° below the horizon) at points in DE, AT and CH. Forecast = the cube layers at their native valid
 * times, nothing interpolated; where two tiers carry the same time the finer one counts. Measured = total cloud cover `n` of the DWD's
 * POI files, for every country that has it.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { readArchiveSlot, ARCHIVE_SENTINEL } from '../fusionfit/lib/archiveAdapter.mjs';
import { sunAltitudeDeg } from '../../src/photo/sun.ts';
import { clearShare, nightAhead, SN_CLEAR, SN_VEIL } from '../../src/stars/snClear.ts';

const H = 3_600_000;
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (k) => process.argv.includes(`--${k}`);
const OUT = arg('out'), ARCH = arg('archive', 'C:/dev/buscosun-archiv');
if (!OUT) throw new Error('--out ist Pflicht');
mkdirSync(OUT, { recursive: true });
const deq = (q, sc) => (q == null || q === ARCHIVE_SENTINEL || !sc ? null : Math.round((q * sc.scale + sc.offset) * 10) / 10);
const LAYERS = ['clcl', 'clcm', 'clch', 'clct'];
const dark = (ms, p) => sunAltitudeDeg(new Date(ms), p.lat, p.lon) < -12;

function extractDay(path) {
  const s = readArchiveSlot(path), pts = s.points.filter((p) => ['DE', 'AT', 'CH'].includes(p.country)), fc = [], ob = [];
  for (const p of pts) {
    const at = new Map();
    for (const tier of ['t3', 't2', 't1']) {
      const c = s.cube?.[tier], b = c?.byPoint?.[p.id];
      if (!b) continue;
      const run = Date.parse(c.runAt), sc = s.scales.cube[tier];
      c.leadHours.forEach((L, i) => { const ms = run + L * H; if (ms > s.slotAtMs) at.set(ms, LAYERS.map((k) => deq(b.planes[k]?.[i], sc[k]))); });
    }
    const st = s.stations, r = st?.byPoint?.[p.id], own = new Map();
    if (r?.planes) st.leadHours.forEach((L, i) => own.set(Date.parse(st.runAt) + L * H, LAYERS.map((k) => deq(r.planes[k]?.[i], st.scales[k]))));
    for (const [ms, v] of [...at].sort((a, b) => a[0] - b[0])) if (dark(ms, p)) fc.push([p.id, ms, ...v, ...(own.get(ms) ?? [null, null, null, null])]);
    const o = s.truth?.byPoint?.[p.id]?.poi;
    o?.obsAtMs?.forEach((ms, i) => { const n = deq(o.n?.[i], s.scales.truth.n); if (n != null && dark(ms, p)) ob.push([p.id, ms, n]); });
  }
  return { slotMs: s.slotAtMs, pts: pts.map((p) => [p.id, p.country, p.lat, p.lon, p.elev, p.name]), fc, ob };
}

if (has('extract')) {
  const want = arg('days')?.split(',');
  for (const day of readdirSync(ARCH).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && (!want || want.includes(d))).sort()) {
    for (const f of readdirSync(join(ARCH, day)).filter((x) => /^\d{4}\.json\.gz$/.test(x))) {
      const out = join(OUT, `${day}-${f}`);
      if (existsSync(out)) continue;
      const t = Date.now(), d = extractDay(join(ARCH, day, f));
      writeFileSync(`${out}.tmp`, gzipSync(JSON.stringify(d))); renameSync(`${out}.tmp`, out);
      console.log(`${day}/${f}: ${d.pts.length} Punkte, ${d.fc.length} Vorhersagen, ${d.ob.length} Messwerte, ${((Date.now() - t) / 1000).toFixed(0)} s`);
    }
  }
}

/** Measured clear: at most 3 of 8 (37.5 %, written as 37 or 38). Above 100 the observer could not see the sky (113, 126) — not clear. */
const MEASURED_CLEAR = 38;
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1).replace('.', ',')} %` : '–');

/** One row per forecast hour that was measured: { day, night, id, lead (h), cube [lo,mi,hi,tot], own [lo,mi,hi,tot] or null, clear, n, by } */
function pairs() {
  const files = readdirSync(OUT).filter((f) => /^\d{4}-\d{2}-\d{2}-\d{4}\.json\.gz$/.test(f)).sort();
  const days = files.map((f) => ({ day: f.slice(0, 10), ...JSON.parse(gunzipSync(readFileSync(join(OUT, f)))) }));
  const seen = new Map(), at = new Map();
  for (const d of days) { for (const [id, ms, n] of d.ob) seen.set(`${id}|${ms}`, n); for (const p of d.pts) at.set(p[0], { country: p[1], lat: p[2], lon: p[3], elev: p[4] }); }
  const cdc = arg('cdc') ? JSON.parse(readFileSync(arg('cdc'), 'utf8')) : {}, rows = [];
  for (const d of days) for (const [id, ms, lo, mi, hi, tot, a, b, c, t] of d.fc) {
    const n = seen.get(`${id}|${ms}`);
    if (n == null || ms <= d.slotMs) continue;
    const p = at.get(id);
    rows.push({ day: d.day, night: nightAhead(d.slotMs, ms, p.lon), id, country: p.country, ms, lead: (ms - d.slotMs) / H, cube: [lo, mi, hi, tot], own: a == null || b == null || c == null ? null : [a, b, c, t], clear: n <= MEASURED_CLEAR, n, by: cdc[id]?.[ms / H]?.[1] ?? '?' });
  }
  return { rows, days: days.length };
}

/** hit = said clear and was clear, said = said clear, was = was clear, n = all */
const count = (rows, share, thr = SN_CLEAR) => { let hit = 0, said = 0, was = 0, n = 0; for (const r of rows) { const s = share(r); if (s == null) continue; n++; const c = s >= thr; if (c) said++; if (r.clear) was++; if (c && r.clear) hit++; } return { hit, said, was, n }; };
/** 90 % range of the hit rate when whole archive days are drawn again: hours of one night are not independent. */
function spread(rows, share, thr = SN_CLEAR, turns = 400) {
  const by = new Map();
  for (const r of rows) { const s = share(r); if (s == null || s < thr) continue; const e = by.get(r.day) ?? by.set(r.day, [0, 0]).get(r.day); e[1]++; if (r.clear) e[0]++; }
  const v = [...by.values()], out = []; let x = 7;
  const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647);
  for (let t = 0; t < turns && v.length; t++) { let a = 0, b = 0; for (let i = 0; i < v.length; i++) { const e = v[Math.floor(rnd() * v.length)]; a += e[0]; b += e[1]; } out.push(a / b); }
  out.sort((a, b) => a - b);
  return out.length ? `${Math.round(out[Math.floor(turns * 0.05)] * 100)}–${Math.round(out[Math.floor(turns * 0.95)] * 100)} %` : '–';
}
const line = (name, c, extra = '') => console.log(`| ${name} | ${c.n} | ${pct(c.was, c.n)} | ${pct(c.said, c.n)} | ${pct(c.hit, c.said)} | ${pct(c.was - c.hit, c.was)} |${extra}`);
const head = (first, extra = '') => console.log(`\n| ${first} | Stunden | gemessen klar | „klar“ gesagt | „klar“ stimmt | klare verpasst |${extra}\n|---|---|---|---|---|---|${extra ? '---|' : ''}`);

if (has('score')) {
  const { rows, days } = pairs(), cube = (r) => clearShare(r.cube[0], r.cube[1], r.cube[2]), own = (r) => (r.own ? clearShare(r.own[0], r.own[1], r.own[2]) : null);
  const nights = [0, 1, 2, 3, 4, 5, 6].map((k) => rows.filter((r) => r.night === k));
  console.log(`${days} Archivtage, ${rows.length} Paare, ${new Set(rows.map((r) => r.id)).size} Stationen`);
  head('Nacht', ' Spanne 90 % |');
  nights.forEach((r, k) => line(k, count(r, cube), ` ${spread(r, cube)} |`));
  console.log('\nCube gegen Station (MOSMIX), nur gemeinsame Stunden');
  head('Nacht');
  nights.forEach((r, k) => { const both = r.filter((x) => own(x) != null && cube(x) != null); line(`${k} Cube`, count(both, cube)); line(`${k} Station`, count(both, own)); });
  const next = nights[1];
  console.log('\nSchleierwert und Schwelle, Nacht 1: „klar“ stimmt / klare verpasst');
  console.log(`| Schleier | ${[0.4, 0.5, 0.55, 0.6, 0.7, 0.8].join(' | ')} |\n|---|---|---|---|---|---|---|`);
  for (const veil of [0, 0.25, 0.4, SN_VEIL, 0.75, 1]) console.log(`| ${veil} | ${[0.4, 0.5, 0.55, 0.6, 0.7, 0.8].map((t) => { const c = count(next, (r) => clearShare(r.cube[0], r.cube[1], r.cube[2], veil), t); return `${pct(c.hit, c.said)} / ${pct(c.was - c.hit, c.was)}`; }).join(' | ')} |`);
  console.log('\nNacht 1 aufgeteilt');
  head('Teil');
  for (const c of ['DE', 'AT', 'CH']) line(c, count(next.filter((r) => r.country === c), cube));
  for (const [k, t] of [['P', 'Mensch beobachtet'], ['I', 'Gerät gemessen'], ['?', 'unbekannt']]) line(t, count(next.filter((r) => r.by === k), cube));
  for (const m of [...new Set(next.map((r) => r.day.slice(0, 7)))]) line(m, count(next.filter((r) => r.day.startsWith(m)), cube));
  const st = [...new Set(next.map((r) => r.id))].map((id) => count(next.filter((r) => r.id === id), cube)).filter((c) => c.said >= 30).map((c) => c.hit / c.said).sort((a, b) => a - b);
  console.log(`\nJe Station (ab 30 „klar“-Stunden, ${st.length}): schwächstes Zehntel ${pct(st[Math.floor(st.length * 0.1)], 1)}, Mitte ${pct(st[Math.floor(st.length / 2)], 1)}, bestes Zehntel ${pct(st[Math.floor(st.length * 0.9)], 1)}`);
  console.log('\nWenn „klar“ gesagt war (Nacht 1), gemessen in Achteln:');
  const o = Array(10).fill(0); for (const r of next) if ((cube(r) ?? 0) >= SN_CLEAR) o[r.n > 100 ? 9 : Math.round(r.n / 12.5)]++;
  console.log(o.map((v, i) => `${i === 9 ? 'nicht erkennbar' : `${i}/8`}: ${pct(v, o.reduce((a, b) => a + b))}`).join(' · '));
}
