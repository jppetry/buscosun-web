/**
 * npm run verify:history — pure logic of the weather archive (src/history/historyVerify.ts).
 * With `--live "Name:lat,lon"` (repeatable) it loads the real station data and prints what the pages would say.
 */
import { runAll } from '../src/history/historyVerify.ts';
import { MeteostatSource } from '../src/history/meteostatSource.ts';
import { makeArchive } from '../src/history/archive.ts';
import { QUESTIONS, answer, applyView } from '../src/history/questions.ts';
import { DEFAULT_SETTINGS } from '../src/history/historyState.ts';
import { dateOf, fmt, years } from '../src/history/words.ts';

const fail = runAll();
const src = new MeteostatSource();
for (const arg of process.argv.slice(2).filter((a) => a !== '--live')) {
  const [name, ll] = arg.split(':'); const [lat, lon] = ll.split(',').map(Number);
  let st, gaps = []; const t = performance.now();
  const days = await src.fetchDailyRange(lat, lon, 1931, new Date().getFullYear(), undefined, { onStation: (s) => { st = s; }, onMissing: (y) => { gaps = y; } });
  const t1 = performance.now(), a = makeArchive(days), t2 = performance.now();
  console.log(`\n== ${name}: ${st.name} ${st.distanceKm} km, ${st.elevation} m, since ${st.since}; ${a.y0}-${a.y1}, last ${a.last.dateISO}, ${days.length} days, load ${Math.round(t1 - t)} ms, index ${Math.round(t2 - t1)} ms, missing ${gaps.length}`);
  console.log(`   full years ${a.temp.length}, early ${a.early ? years(a.early) : '-'}, hot ${fmt(a.records.hot?.value)} ${a.records.hot && dateOf(a.records.hot.rec)}, cold ${fmt(a.records.cold?.value)} ${a.records.cold && dateOf(a.records.cold.rec)}, wet ${fmt(a.records.wet?.value)}, sunny ${fmt(a.records.sunniest?.sun, 0)} h ${a.records.sunniest?.month}/${a.records.sunniest?.year}`);
  for (const q of QUESTIONS) { const s = { ...DEFAULT_SETTINGS, ...applyView(q.views[0]) }, r = answer(a, s); console.log(`   ${q.title} -> ${r.head} | ${r.short} | n=${a.series({ variable: s.variable, kenntag: s.chart === 'kenntage' ? s.kenntag : null }).length}`); }
}
process.exit(fail ? 1 : 0);
