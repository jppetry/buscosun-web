/**
 * Measures which Meteostat stations of `src/history/meteostatStations.ts` still report and since when without larger gaps, and
 * writes the result into `LIVE_SINCE` of that file. The station list itself only carries inventory years (half of them "ended
 * 2022" although the station is still running, others "began 1861" with decades missing), see audit/wetterarchiv-neu.md.
 *
 *   node scripts/history/probe-stations.mjs            only report
 *   node scripts/history/probe-stations.mjs --write    write LIVE_SINCE
 *   … --write --extend                                 first add stations of Meteostat's own list that report but are missing here
 *
 * About 10,000 small files from data.meteostat.net, roughly 20 s.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const FILE = new URL('../../src/history/meteostatStations.ts', import.meta.url);
const text = readFileSync(FILE, 'utf8').replace(/\r/g, '');
const from = text.indexOf('= [\n') + 2;
const end = text.indexOf('\n];', from) + 2;
const stations = JSON.parse(text.slice(from, end));
const LAST = new Date().getUTCMonth() >= 10 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1; // last (nearly) full year
const YEARS = [...Array.from({ length: 15 }, (_, i) => 1951 + i * 5).filter((y) => y < LAST - 1), LAST - 1, LAST];
const FULL = 340, RUNNING = 250; // the pages count a year from 95 % of its days on (archive.ts)
const full = (id, y) => Math.min(days(id, y).tmax, days(id, y).tmin) >= FULL;

const count = new Map(); let failed = 0;
async function probe(id, year) {
  const out = { tmax: 0, tmin: 0 };
  try {
    const r = await fetch(`https://data.meteostat.net/daily/${year}/${id}.csv.gz`);
    if (r.ok) {
      const lines = gunzipSync(Buffer.from(await r.arrayBuffer())).toString().split('\n');
      const head = lines[0].split(',');
      for (const l of lines.slice(1)) {
        const c = l.split(',');
        for (const k of ['tmax', 'tmin']) { const i = head.indexOf(k); if (i >= 0 && c[i] && !/^(metno_forecast|dwd_mosmix)$/.test(c[i + 1] ?? '')) out[k]++; }
      }
    } else if (r.status !== 404) failed++;
  } catch { failed++; }
  count.set(`${id}:${year}`, out);
}
async function pool(jobs, n = 32) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) await probe(...jobs[i++]); })); }
const days = (id, y) => count.get(`${id}:${y}`) ?? { tmax: 0, tmin: 0 };

// The list was built from stations with a daily inventory; some Swiss and Austrian ones have daily files without one (Vaduz). Most of them
// hold nothing but forecasts before 2026 (Davos, Chur): they come in once three years are measured.
if (process.argv.includes('--extend')) {
  const r = await fetch('https://bulk.meteostat.net/v2/stations/lite.json.gz');
  if (!r.ok) throw new Error(`station list: ${r.status}`);
  const known = new Set(stations.map((s) => s[0]));
  const more = JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString()).filter((s) => ['DE', 'AT', 'CH', 'LI'].includes(s.country) && !known.has(s.id));
  await pool(more.map((s) => [s.id, LAST]));
  const running = more.filter((s) => days(s.id, LAST).tmax >= RUNNING && days(s.id, LAST).tmin >= RUNNING);
  const all = Array.from({ length: LAST - 1931 }, (_, i) => 1931 + i);
  await pool(running.flatMap((s) => all.map((y) => [s.id, y])));
  const first = (s) => all.find((y) => days(s.id, y).tmax >= RUNNING) ?? LAST, added = running.filter((s) => first(s) <= LAST - 2);
  for (const s of added) stations.push([s.id, (s.name.de ?? s.name.en).replace(/\s+/g, ' ').trim(), s.location.latitude, s.location.longitude, s.location.elevation, first(s), LAST]);
  console.log(`${added.length} of ${running.length} missing stations added`);
}

await pool(stations.filter((s) => s[6] >= 2022).map((s) => [s[0], LAST]));
const live = stations.filter((s) => days(s[0], LAST).tmax >= RUNNING && days(s[0], LAST).tmin >= RUNNING);
await pool(live.flatMap((s) => YEARS.filter((y) => y >= s[5] && y !== LAST).map((y) => [s[0], y])));

const since = live.map((s) => {
  for (let i = 0; i < YEARS.length - 1; i++) {
    const rest = YEARS.slice(i, -1);
    if (full(s[0], YEARS[i]) && rest.filter((y) => full(s[0], y)).length / rest.length >= 0.85) return [s[0], i === 0 ? Math.min(s[5], 1951) : Math.max(s[5], YEARS[i])];
  }
  return [s[0], LAST];
});
console.log(`${live.length} of ${stations.length} stations report in ${LAST}; since 1961 or earlier: ${since.filter(([, y]) => y <= 1961).length}; requests failed: ${failed}`);
if (process.argv.includes('--write')) {
  if (failed > 20) throw new Error('too many failed requests, nothing written');
  const block = `\n/** Stations that still report (checked against the files of ${LAST}) and since when without larger gaps: "id:year".\n * Written by scripts/history/probe-stations.mjs. */\nexport const LIVE_UNTIL = ${LAST};\nexport const LIVE_SINCE = '${since.map(([id, y]) => `${id}:${y}`).join(',')}';\n`;
  const body = text.slice(0, from) + `[\n${stations.map((s) => JSON.stringify(s).replace(/,(?=\S)/g, ', ')).join(',\n')}\n]` + text.slice(end);
  const cut = body.indexOf('\n/** Stations that still report');
  writeFileSync(FILE, (cut < 0 ? body.trimEnd() + '\n' : body.slice(0, cut)) + block);
  console.log('LIVE_SINCE written');
}
