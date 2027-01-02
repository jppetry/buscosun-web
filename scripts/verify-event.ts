/**
 * verify:event — the event planner (docs/superpowers/specs/2027-01-01-eventplaner-design.md): local time, programme, weather steps
 * and verdicts, advice, tasks, calendar file, share link, storage, radar on the day.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-event.ts
 */
import { evDayText, evHm, evHour, evLead, evMs, evNextSaturday, evSince } from '../src/event/evTime.ts';
import { evEdit, evIndoors, evInside, evLater, evMessage, evNewPlan, evPast, evPlaceName, evRemember, evStartPoints, type EvPlan, type EvPoint, type EvSpot, type EvUndo } from '../src/event/evPlan.ts';
import { evWxOf, type EvWx } from '../src/event/evWeather.ts';
import { evDayRow, evJudge } from '../src/event/evJudge.ts';
import { evAnswer, evBestDay, evBestShift, evChanges, evFar, evFix, evGoodStarts, evSeen, evSeenDue, evTip, type EvCtx } from '../src/event/evAdvice.ts';
import { evTasks, evToggle } from '../src/event/evTasks.ts';
import { evIcs } from '../src/event/evCal.ts';
import { evClean, evDecode, evEncode, evShareUrl } from '../src/event/evLink.ts';
import { evDelete, evPlans, evReadSeen, evSave, evWriteSeen, type EvBox } from '../src/event/evStore.ts';
import { evSun } from '../src/event/evSun.ts';
import { evHoldOff, evRain, evRainText, type EvRain } from '../src/event/evRadar.ts';
import { evStation, evUsualOf } from '../src/event/evUsual.ts';
import { evLatest } from '../src/event/evLoad.ts';
import type { RadarNowcastSampler } from '../src/pointForecast/radarNowcast.ts';
import type { RankedStation } from '../src/history/meteostatSource.ts';
import { makeArchive } from '../src/history/archive.ts';
import type { DailyRecord } from '../src/history/historyModel.ts';
import { EV_LIVE, evFlagFrom } from '../src/event/evFlag.ts';
import { evUrl, evView } from '../src/event/evView.ts';
import { evDrag, evLanes, evLight, evRainColor, evRange, evWxText } from '../src/event/evBand.ts';
import type { PointForecastV2 } from '../src/pointForecast/fusion/output.ts';

let bad = 0, n = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { n++; if (!cond) { bad++; console.log(`FAIL ${name}${got === undefined ? '' : ` — ${JSON.stringify(got)}`}`); } };

// --- task 1
const U = Date.UTC;
ok('time: summer', evMs('2027-06-12', 14) === U(2027, 5, 12, 12));
ok('time: winter', evMs('2027-01-09', 14) === U(2027, 0, 9, 13));
ok('time: clocks go forward that day', evMs('2027-03-28', 12) === U(2027, 2, 28, 10));
ok('time: clocks go back that day', evMs('2027-10-31', 12) === U(2027, 9, 31, 11));
ok('time: after midnight into the change', evMs('2027-10-30', 27) === U(2027, 9, 31, 2));
ok('time: there and back', evHour('2027-10-31', U(2027, 9, 31, 11)) === 12 && evHour('2027-06-12', evMs('2027-06-12', 25.5)) === 25.5);
ok('time: words', evDayText('2027-06-12') === 'Sa, 12. Juni' && evHm(18.5) === '18:30' && evHm(24) === '24:00' && evHm(25.5) === '1:30');
ok('time: next Saturday', evNextSaturday('2027-01-01') === '2027-01-02' && evNextSaturday('2027-01-02') === '2027-01-09');
ok('time: lead counts local days', evLead('2027-01-02', U(2027, 0, 1, 22, 30)) === 1 && evLead('2027-01-02', U(2027, 0, 1, 23, 30)) === 0);

const short = (p: readonly EvPoint[]) => p.map((x) => `${x.name} ${x.start} ${x.hours} ${x.spot}`).join(' | ');
ok('plan: wedding', short(evStartPoints('hochzeit', [], '')) === 'Trauung 14 1 out | Empfang 15 2 out | Essen 18 2.5 tent | Tanz 21 3 in');
ok('plan: barbecue', short(evStartPoints('grillen', [], '')) === 'Aufbauen 16 1 out | Grillen 18 2 out | Zusammensitzen 20 3 out');
ok('plan: own, all parts end by 24', short(evStartPoints('eigen', ['Abend', 'Feuer', 'Zelt', 'Musik', 'Essen', 'Kinder', 'Aufbau'], 'X'))
  === 'Aufbau 15.5 1 out | Spiele 16.5 1.5 out | Essen 18 2 tent | Musik 20 2 tent | Lagerfeuer 22 2 out');
ok('plan: own, nothing chosen', short(evStartPoints('eigen', [], 'Omas Geburtstag')) === 'Omas Geburtstag 13 2 out');
const one = [{ id: 'a', name: 'A', start: 18, hours: 2, spot: 'out' as const }];
ok('plan: half hours, never outside 0 to 30', evEdit(one, 'a', { start: 14.2 })[0].start === 14 && evEdit(one, 'a', { start: 31 })[0].start === 28 && evEdit(one, 'a', { start: -2 })[0].start === 0);
ok('plan: at least half an hour', evEdit(one, 'a', { hours: 0 })[0].hours === 0.5);
ok('plan: undo keeps 20', Array.from({ length: 25 }).reduce<EvUndo[]>((s, _, i) => evRemember(s, { points: one, dateISO: String(i) }), []).map((x) => x.dateISO).join() === Array.from({ length: 20 }, (_, i) => i + 5).join());

// --- task 2
const D = '2027-01-09', NOW = evMs('2027-01-02', 9), LIM = { gustKmh: 50, rainPct: 40 };
const Pt = (start: number, hours: number, spot: EvSpot = 'out', id = 'a'): EvPoint => ({ id, name: id, start, hours, spot });
const W = (a: number, b: number, rainPct: number | null, gustKmh: number | null = 10, tempC: number | null = 15, date = D): EvWx =>
  ({ fromMs: evMs(date, a), toMs: evMs(date, b), stepH: b - a, tempC, rainPct, gustKmh, snow: false, clima: false });
const lv = (p: EvPoint, wx: EvWx[], now = NOW) => evJudge(p, D, wx, LIM, now).level;

const H = 3_600_000, v = (p50: number | null, p90 = p50) => ({ p50, p90, calib: [], members: [] });
const st = (toH: number, tier: string, rain: number | null, gust: number) => ({ validAtMs: NOW + toH * H, tier, interpolated: false, members: [],
  vars: { t2m: v(4.4), gust: v(gust - 3, gust), pSnow: v(0.7), precip: { ...v(0), dist: rain } } });
const v2 = { axis: { steps: [st(1, 't1', 0.424, 13.9), st(2, 't1', null, 13.9), st(5, 't2', 0.1, 5), st(11, 't3', 0.2, 5), st(12, 'clima', 0.5, 5)] } } as unknown as PointForecastV2;
const got = evWxOf(v2, NOW, NOW + 12 * H, (d) => d as unknown as number);
ok('wx: steps keep their true width', got.map((x) => x.stepH).join() === '1,1,3,6,1', got);
ok('wx: chance per step, gust p90 in km/h, snow', got[0].rainPct === 42 && got[0].gustKmh === 50 && got[0].tempC === 4.4 && got[0].snow);
ok('wx: no rain distribution leaves the other values', got[1].rainPct === null && got[1].gustKmh === 50);
ok('wx: climatology is marked', got[4].clima && !got[3].clima);

ok('judge: rain limits', [29, 30, 39, 40].map((r) => lv(Pt(18, 2), [W(18, 20, r)])).join() === 'passt,knapp,knapp,heikel');
ok('judge: gust limits', [42, 43, 49, 50].map((g) => lv(Pt(18, 2), [W(18, 20, 0, g)])).join() === 'passt,knapp,knapp,heikel');
ok('judge: a tent keeps rain off, not gusts', lv(Pt(18, 2, 'tent'), [W(18, 20, 90)]) === 'passt' && lv(Pt(18, 2, 'tent'), [W(18, 20, null)]) === 'passt' && lv(Pt(18, 2, 'tent'), [W(18, 20, 0, 50)]) === 'heikel');
ok('judge: indoors always fits', lv(Pt(18, 2, 'in'), []) === 'passt');
ok('judge: missing is never "passt"', lv(Pt(18, 2), [W(18, 20, null)]) === 'offen' && lv(Pt(18, 2), [W(18, 20, null, 55)]) === 'heikel' && lv(Pt(18, 2), [W(18, 19, 0)]) === 'offen' && lv(Pt(18, 2), []) === 'offen');
ok('judge: climatology is no forecast', lv(Pt(18, 2), [{ ...W(18, 20, 0), clima: true }]) === 'offen');
ok('judge: worst of the touched steps only', lv(Pt(18, 2), [W(13, 19, 60), W(19, 20, 0)]) === 'heikel' && lv(Pt(18, 2), [W(18, 20, 0), W(20, 24, 90)]) === 'passt');
ok('judge: during the event', lv(Pt(18, 2), [W(19, 20, 5)], evMs(D, 19)) === 'passt' && lv(Pt(16, 2), [], evMs(D, 19)) === 'vorbei');
ok('judge: after midnight uses the next day', lv(Pt(23, 3), [W(23, 24, 0), W(0, 2, 70, 10, 5, '2027-01-10')]) === 'heikel');
const row = evDayRow([Pt(18, 2), Pt(20, 2, 'in', 'b')], D, [W(18, 20, 35, 20, 7.6), W(20, 22, 90, 80, 3)], LIM, NOW);
ok('day: points indoors do not count', row.rainPct === 35 && row.gustKmh === 20 && row.tMaxC === 7.6 && row.level === 'knapp' && row.sum === 1 && row.coarse, row);

// --- task 3
const C = (wx: EvWx[], nowMs = NOW): EvCtx => ({ dateISO: D, wx, lim: LIM, nowMs });
const rainy = (a: number, b: number, g = 10) => [W(8, a, 0, g), W(a, b, 60, g), W(b, 24, 0, g)];
ok('fix: nearest time that fits', JSON.stringify(evFix([Pt(18, 2)], 'a', C(rainy(18, 20)))) === '{"kind":"time","start":16}');
ok('fix: never over a neighbour, then the tent', JSON.stringify(evFix([Pt(18, 2), Pt(20, 3, 'out', 'b')], 'a', C(rainy(13, 20)))) === '{"kind":"spot","spot":"tent"}');
ok('fix: gusts leave only indoors', JSON.stringify(evFix([Pt(18, 2)], 'a', C([W(8, 24, 60, 60)]))) === '{"kind":"spot","spot":"in"}');
ok('fix: nothing to do', evFix([Pt(18, 2)], 'a', C([W(8, 24, 0)])) === null && evFix([Pt(18, 2)], 'a', C([])) === null);
ok('fix: not into the past', JSON.stringify(evFix([Pt(18, 2)], 'a', C(rainy(18, 20), evMs(D, 17)))) === '{"kind":"time","start":20}');
ok('good starts', JSON.stringify(evGoodStarts(Pt(18, 2), C(rainy(14, 20)))) === '[[8,12],[20,22]]');

ok('best time: out of the rain', evBestShift([Pt(18, 2), Pt(20, 1, 'out', 'b')], C(rainy(18, 19))) === 1);
ok('best time: nothing to gain', evBestShift([Pt(18, 2)], C([W(8, 24, 0)])) === 0 && evBestShift([], C([])) === 0);
ok('best time: works past midnight', evBestShift([Pt(18, 2), Pt(23, 3, 'in', 'b')], C(rainy(18, 20))) === -2);
ok('best time: not once it has begun', evBestShift([Pt(18, 2), Pt(20, 2, 'out', 'b')], C(rainy(20, 22), evMs(D, 19))) === 0);

const days = ['2027-01-05', '2027-01-09', '2027-01-10', '2027-01-16'];
const dwx = [W(8, 24, 0, 10, 10, days[0]), W(8, 24, 35, 10, 10, days[1]), W(8, 24, 32, 10, 10, days[2])];
const best = (we: boolean) => evBestDay([Pt(18, 2)], days, { wx: dwx, lim: LIM, nowMs: NOW }, we);
ok('best day: weekend only, less rain wins the tie, open days never', best(true) === '2027-01-10' && best(false) === '2027-01-05');
ok('best day: none', evBestDay([Pt(18, 2)], ['2027-01-16'], { wx: [], lim: LIM, nowMs: NOW }, false) === null);

const say = (p: EvPoint[], wx: EvWx[]) => evAnswer(p, C(wx)), T = [Pt(14, 6)];
ok('answer: dry', say(T, [W(8, 24, 5)]) === 'Es bleibt trocken');
ok('answer: dry but cold', say(T, [W(8, 24, 5, 10, 3)]) === 'Es bleibt trocken, aber kalt');
ok('answer: later rain', say(T, [W(8, 16, 0), W(16, 24, 60)]) === 'Bis 16 Uhr gut, danach Regen möglich');
ok('answer: first rain', say(T, [W(8, 16, 60), W(16, 24, 0)]) === 'Erst Regen möglich, ab 16 Uhr besser');
ok('answer: wind', say(T, [W(8, 24, 0, 60)]) === 'Durchgehend windig, Böen bis 60 km/h');
ok('answer: indoors, empty, gap', say([Pt(14, 2, 'in')], []) === 'Alles drinnen, das Wetter stört nicht' && say([], []) === 'Noch kein Programm' && say(T, [W(8, 16, 0)]) === 'Für einen Teil der Zeit fehlt die Vorhersage');
ok('answer: too early', evAnswer(T, { ...C([]), dateISO: '2027-06-12' }) === 'Dafür ist es noch zu früh');

const hrs = (a: number, b: number, rainPct: number) => Array.from({ length: b - a }, (_, i) => W(a + i, a + i + 1, rainPct));
const before = evSeen(T, C([...hrs(8, 18, 0), ...hrs(18, 24, 60)]));
ok('changes: verdict and rain by two hours', evChanges(before, T, C([W(8, 24, 0)])).join() === 'a: jetzt passt, vorher zu heikel'
  && evChanges(before, T, C([...hrs(8, 15, 0), ...hrs(15, 24, 60)])).join() === 'Regen kommt 3 Stunden früher' && evChanges(before, T, C([...hrs(8, 17, 0), ...hrs(17, 24, 60)])).length === 0);
ok('changes: a point moved by hand is no news', evChanges(before, evEdit(T, 'a', { start: 10 }), C([W(8, 24, 0)])).length === 0);

const dry = C([W(8, 24, 0)]);
ok('changes: own new limits, another day or place are no news', evChanges(before, T, { ...dry, lim: { gustKmh: 50, rainPct: 70 } }).length === 0
  && evChanges({ ...before, dateISO: '2027-01-10' }, T, dry).length === 0 && evChanges(before, T, dry, 'Bern').length === 0);

// --- task 4
const plan = (points: EvPoint[], dateISO = D): EvPlan => ({ ...evNewPlan({ kind: 'grillen', kit: [], name: '', place: { name: 'Konstanz', lat: 47.66, lon: 9.175, country: 'DE' }, dateISO, nowMs: NOW }), points });
const ids = (p: EvPlan, wx: EvWx[] = [], sun: number | null = 16.7, now = NOW) => evTasks(p, { dateISO: p.dateISO, wx, lim: LIM, nowMs: now }, sun).map((t) => `${t.id}:${t.dateISO ?? 'jetzt'}`).join(' ');
ok('tasks: tent, evening', ids(plan([Pt(18, 2, 'tent')])) === 'zelt:jetzt raum:jetzt entscheiden:2027-01-07 licht:2027-01-08 bescheid:2027-01-08 radar:2027-01-09', ids(plan([Pt(18, 2, 'tent')])));
ok('tasks: outside past 21', ids(plan([Pt(20, 2)])).includes('decken:2027-01-08') && !ids(plan([Pt(20, 2)])).includes('zelt'));
ok('tasks: hot afternoon', ids(plan([Pt(14, 2)]), [W(14, 16, 0, 10, 25)], 21).includes('schatten:2027-01-08') && !ids(plan([Pt(14, 2)]), [W(14, 16, 0, 10, 24)], 21).includes('schatten'));
ok('tasks: first forecast 12 days before, when the values surely reach the evening', ids(plan([Pt(14, 2)], '2027-06-12'), [], 21).includes('vorhersage:2027-05-31') && !ids(plan([Pt(14, 2)])).includes('vorhersage'));
ok('tasks: a date gone by moves to now', ids(plan([Pt(14, 2)]), [], 21, evMs(D, 9)) === 'raum:jetzt entscheiden:jetzt bescheid:jetzt radar:2027-01-09');
ok('tasks: no programme', ids(plan([])) === 'bescheid:2027-01-08');
const t0 = evTasks(plan([Pt(18, 2, 'tent')]), C([]), null), ticked = evToggle(plan([Pt(18, 2, 'tent')]), t0[0]);
ok('tasks: a ticked one stays without its condition', evTasks({ ...ticked, points: [Pt(18, 2, 'in')] }, C([]), null).some((t) => t.id === 'zelt' && t.done));
const own = { ...plan([Pt(18, 2)]), own: [{ id: 'o1', title: 'Kuchen; Kerzen, Gäste' }] };
const ics = evIcs(own, evTasks(own, C([]), null), NOW);
ok('ics: event in UTC, tasks all day, text escaped', ics.includes('DTSTART:20270109T170000Z') && ics.includes('DTEND:20270109T190000Z') && ics.includes('DTSTART;VALUE=DATE:20270107') && ics.includes('SUMMARY:Kuchen\\; Kerzen\\, Gäste'));
ok('ics: CRLF, lines up to 75 bytes, ids unique', ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75) && new Set(ics.match(/UID:.*/g)).size === ics.match(/BEGIN:VEVENT/g)?.length);
ok('ics: no programme is an all-day event', evIcs(plan([]), [], NOW).includes('DTSTART;VALUE=DATE:20270109') && !/Infinity|NaN/.test(evIcs(plan([]), [], NOW)));

// --- task 5
const full = { ...own, title: 'Fest für Jörg & Zoë', alt: 'Gasthaus „Hafen“', limits: { gustKmh: 45, rainPct: 30 }, done: [{ id: 'raum', title: 'x' }] };
const back = evDecode(evEncode(full));
ok('link: there and back', !!back && back.title === full.title && back.alt === full.alt && back.dateISO === D && back.place?.name === 'Konstanz' && back.limits.gustKmh === 45 && short(back.points) === short(full.points), back);
ok('link: tasks stay at home', back?.own.length === 0 && back.done.length === 0);
ok('link: broken ones are refused', ['', '#p=', '#p=abc', evEncode(full).slice(0, -9), '#x=1'].every((h) => evDecode(h) === null));
const forged = (x: object) => evDecode(evEncode({ ...full, ...x } as EvPlan));
ok('link: foreign country and impossible date refused', forged({ place: { name: 'Paris', lat: 48.85, lon: 2.35, country: 'FR' } }) === null && forged({ dateISO: '2027-02-31' }) === null);
ok('link: values are bounded', forged({ limits: { gustKmh: 999, rainPct: -5 } })?.limits.gustKmh === 90 && (forged({ title: 'x'.repeat(500) })?.title.length ?? 999) <= 60 && (forged({ points: Array.from({ length: 99 }, (_, i) => Pt(8, 1, 'out', `p${i}`)) })?.points.length ?? 99) <= 24);
ok('link: before release it carries the switch', evShareUrl(full, 'https://x.de', false).startsWith('https://x.de/eventplaner?ev=1#p=') && evShareUrl(full, 'https://x.de', true).startsWith('https://x.de/eventplaner#p='));

const box = (): EvBox & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, s) => { m.set(k, s); } }; };
const b1 = box(), mk = (id: string, updatedMs: number, dateISO = D) => ({ ...full, id, updatedMs, dateISO }), today = '2027-01-02';
const b2 = box(); evSave(b1, mk('a', 1), today); evPlans(b1, today); evSave(b2, mk('a', 1), today); evSave(b2, mk('b', 2), today);
for (const [k, s] of b2.m) b1.m.set(k, s); // the other window wrote in between
evSave(b1, mk('a', 3), today);
ok('store: two windows keep both plans', evPlans(b1, today).map((p) => p.id).join() === 'a,b');
for (let i = 0; i < 25; i++) evSave(b1, mk(`n${i}`, 10 + i), today);
ok('store: 20 at most, the oldest goes', evPlans(b1, today).length === 20 && evPlans(b1, today)[0].id === 'n24');
ok('store: past plans stay 30 days', evPlans(b1, '2027-02-08').length === 20 && evPlans(b1, '2027-02-09').length === 0);
ok('store: full or broken', evSave({ getItem: () => null, setItem: () => { throw new Error('full'); } }, mk('a', 1), today) === false && evPlans({ getItem: () => '{kaputt', setItem: () => {} }, today).length === 0);

const gone = box(); evSave(gone, mk('a', 1), today); evSave(gone, mk('b', 2), today);
ok('store: delete one', evDelete(gone, 'a', today) && evPlans(gone, today).map((p) => p.id).join() === 'b');
evWriteSeen(gone, 'b', before);
ok('store: last visit, and only for plans that exist', evReadSeen(gone, 'b')?.rainAtMs === before.rainAtMs && evReadSeen(gone, 'a') === null && evDelete(gone, 'b', today) && evReadSeen(gone, 'b') === null);

// --- task 6
const near = (x: number | undefined, a: number, b: number) => x !== undefined && x > a && x < b;
ok('sun: Konstanz in June and January', near(evSun('2027-06-12', 47.66, 9.175)?.set, 21.2, 21.5) && near(evSun('2027-01-01', 47.66, 9.175)?.set, 16.5, 16.8));
const radar = (f: (min: number) => number | null, frames = 25, last = 120) => ({ sample: (_a: number, _b: number, ms: number) => f((ms - NOW) / 60_000), meta: { source: 'radolan_rv', country: 'DE', frameCount: frames, validFromMs: NOW, validUntilMs: NOW + last * 60_000 } }) as RadarNowcastSampler;
ok('radar: rain ahead', evRainText(evRain(radar((m) => (m >= 50 ? 1 : 0)), 47, 9, NOW)) === 'Regen in etwa 50 Minuten');
ok('radar: rain ends', evRainText(evRain(radar((m) => (m < 30 ? 1 : 0)), 47, 9, NOW)) === 'Der Regen hört in etwa 30 Minuten auf');
ok('radar: one picture only', evRainText(evRain(radar((m) => (m < 5 ? 1 : null), 1, 0), 47, 9, NOW)) === 'Es regnet gerade' && evRainText(evRain(null, 47, 9, NOW)) === null);
ok('radar: dry for two hours', evRainText(evRain(radar(() => 0), 47, 9, NOW)) === 'Die nächsten 2 Stunden trocken');
const rs = (id: string, distanceKm: number, elevation: number | null) => ({ id, distanceKm, elevation }) as RankedStation;
ok('usual: station within 40 km and 300 m', evStation([rs('a', 41, 400), rs('b', 10, 701), rs('c', 40, 700)], 400)?.id === 'c' && evStation([rs('a', 10, null)], 400) === null && evStation([], 400) === null);
const seen: string[] = [], run = evLatest<string>((v) => { seen.push(v); }), wait = (ms: number, v: string) => () => new Promise<string>((r) => { setTimeout(() => r(v), ms); });
run(wait(40, 'Köln')); run(wait(5, 'Bern')); await new Promise((r) => { setTimeout(r, 80); });
ok('load: the slower first place never shows', seen.join() === 'Bern', seen);

const hist = (from: number, to: number) => makeArchive(Array.from({ length: (Date.UTC(to + 1, 0, 1) - Date.UTC(from, 0, 1)) / 86_400_000 }, (_, i) => {
  const d = new Date(Date.UTC(from, 0, 1 + i)), year = d.getUTCFullYear();
  return { dateISO: d.toISOString().slice(0, 10), year, month: d.getUTCMonth() + 1, day: d.getUTCDate(), doy: 1, tMaxC: 20 + (year % 10), tMinC: 10, tMeanC: 15, precipMm: year % 3 ? 0 : 1, sunshineH: 5, windMaxKmh: 20 } as DailyRecord;
}));
const u30 = evUsualOf(hist(1997, 2026), 6, 12);
ok('usual: span and years with rain', u30?.lo === 20 && u30.hi === 29 && u30.years === 30 && u30.wetYears === 10, u30);
ok('usual: too few years say nothing', evUsualOf(hist(2015, 2026), 6, 12) === null);
ok('radar: a short look ahead says how far', evRainText(evRain(radar(() => 0, 13, 60), 47, 9, NOW)) === 'Die nächsten 60 Minuten trocken');

// --- task 7
ok('flag: off until Jan says so, query beats storage', EV_LIVE === false && !evFlagFrom('', null) && evFlagFrom('?ev=1', '0') && !evFlagFrom('?ev=0', '1') && evFlagFrom('', '1') && evFlagFrom('', null, true));
ok('address: views', evUrl() === '/eventplaner' && evUrl('k1') === '/eventplaner?plan=k1' && evUrl('k1', 'tag') === '/eventplaner?plan=k1&bereich=tag' && evView('?plan=k1&bereich=quatsch').tab === 'ablauf' && evView('').id === null);

// --- task 8
ok('band: 8 to 24, grows to 0 and 30', evRange([Pt(18, 2)]).join() === '8,24' && evRange([Pt(6.5, 1), Pt(23, 3.5)]).join() === '6,27' && evRange([]).join() === '8,24');
ok('band: drag snaps to half hours and stays inside', evDrag(18, 2, 30, 44) === 18.5 && evDrag(18, 2, 9, 44) === 18 && evDrag(18, 2, 9999, 44) === 28 && evDrag(18, 2, -9999, 44) === 0);
const L = evLanes([Pt(14, 2, 'out', 'a'), Pt(15, 2, 'out', 'b'), Pt(18, 1, 'out', 'c')]);
ok('band: overlapping side by side', L.a.of === 2 && L.b.of === 2 && L.a.lane !== L.b.lane && L.c.of === 1, L);

ok('band: weather in words', evWxText(Pt(18, 2), { level: 'passt', tempC: 4.4, rainPct: 30, gustKmh: 35, snow: false, stepH: 1, missing: [] }) === '4° · Regen 30 % · Böen 35 km/h'
  && evWxText(Pt(18, 2, 'in'), { level: 'passt', tempC: 3, rainPct: 30, gustKmh: 35, snow: false, stepH: 1, missing: [] }) === 'Draußen 3°'
  && evWxText(Pt(18, 2), { level: 'offen', tempC: null, rainPct: null, gustKmh: null, snow: false, stepH: null, missing: ['all'] }) === '');
ok('band: more rain is darker blue, no value is no colour', evRainColor(null) !== evRainColor(0) && evRainColor(0) !== evRainColor(40) && evRainColor(40) !== evRainColor(90));
const LG = evLight({ dawn: 7, rise: 8, set: 16, dusk: 17 }, 8, 24, false);
ok('band: light runs with the band', LG.startsWith('linear-gradient(to bottom') && evLight({ dawn: 7, rise: 8, set: 16, dusk: 17 }, 8, 24, true).startsWith('linear-gradient(to right') && LG.includes('50.00%') && !evLight(null, 8, 24, true).includes('gradient'), LG);

// --- task 9
const two = [Pt(18, 2, 'out', 'a'), Pt(20, 2, 'tent', 'b')];
ok('plan B: only the named points go inside', evIndoors(two, ['a']).map((p) => p.spot).join() === 'in,tent');
ok('plan B: message', evMessage({ ...plan(two), alt: 'Gasthaus am Hafen' }, ['a', 'b']) === 'Grillabend am Sa, 9. Januar: Wegen des Wetters sind wir bei a und b drinnen, Gasthaus am Hafen. Die Uhrzeiten bleiben.'
  && evMessage(plan(two), ['a']) === 'Grillabend am Sa, 9. Januar: Wegen des Wetters sind wir bei a drinnen. Die Uhrzeiten bleiben.'
  && evMessage(plan(two), []) === 'Grillabend am Sa, 9. Januar: Es bleibt alles wie geplant.');

ok('plan B: three names read well', evMessage(plan([Pt(14, 1, 'out', 'a'), Pt(15, 1, 'out', 'b'), Pt(16, 1, 'out', 'c')]), ['a', 'b', 'c']).includes('bei a, b und c drinnen'));
const took: EvPlan = { ...plan([Pt(18, 2, 'in', 'a'), Pt(20, 2, 'out', 'b')]), inside: ['a', 'b', 'x'] };
ok('plan B: what was taken inside stays known, unless it is outside again', evInside(took).join() === 'a' && evClean(JSON.parse(JSON.stringify(took)))?.inside.join() === 'a,b' && evClean({ ...took, inside: undefined })?.inside.length === 0, evClean(took)?.inside);

// --- task 10
ok('today: only what has not begun moves', evLater([Pt(16, 2, 'out', 'a'), Pt(18, 2, 'out', 'b'), Pt(28, 2, 'in', 'c')], D, evMs(D, 17)).map((p) => p.start).join() === '16,19,28');

const dayOf = (points: EvPoint[]) => plan(points), at = (h: number) => evMs(D, h);
ok('today: over after the last point, without points after midnight', !evPast(dayOf([Pt(18, 2)]), at(19.9)) && evPast(dayOf([Pt(18, 2)]), at(20)) && !evPast(dayOf([]), at(23)) && evPast(dayOf([]), at(24)) && !evPast(dayOf([Pt(23, 3)]), at(25)));
const soon: EvRain = { kind: 'ahead', wet: false, changeMin: 50, horizonMin: 120 }, stops: EvRain = { kind: 'ahead', wet: true, changeMin: 30, horizonMin: 120 };
ok('today: an hour later only helps what begins outside in this rain', evHoldOff([Pt(18, 2)], D, soon, at(17)) && evHoldOff([Pt(18, 2)], D, stops, at(17.75))
  && !evHoldOff([Pt(18, 2)], D, stops, at(17)) && !evHoldOff([Pt(18, 2)], D, soon, at(12)) && !evHoldOff([Pt(18, 2, 'in')], D, soon, at(17)) && !evHoldOff([Pt(18, 2)], D, soon, at(18.5)));
ok('today: no button without a look ahead or without rain', !evHoldOff([Pt(18, 2)], D, { kind: 'now', wet: true }, at(17.9)) && !evHoldOff([Pt(18, 2)], D, { kind: 'none' }, at(17.9)) && !evHoldOff([Pt(18, 2)], D, { ...soon, changeMin: null }, at(17.9))
  && evHoldOff([Pt(18, 2)], D, { ...stops, changeMin: null }, at(17)));
const was = evSeen(T, { ...dry, nowMs: NOW }, 'x'), later = (h: number, p = T) => evSeen(p, { ...dry, nowMs: NOW + h * 3_600_000 }, 'x');
ok('last visit: kept anew after six hours or after an own change', evSeenDue(null, was) && !evSeenDue(was, later(5.9)) && evSeenDue(was, later(6)) && evSeenDue(was, later(1, evEdit(T, 'a', { start: 10 }))) && evSeenDue(was, { ...later(1), where: 'y' }));
ok('last visit: day and time in words', evSince(evMs(D, 9.25), evMs(D, 20)) === 'heute, 9:15 Uhr' && evSince(evMs(D, -4), evMs(D, 8)) === 'gestern, 20:00 Uhr' && evSince(evMs(D, -40), evMs(D, 8)) === 'Do, 7. Januar, 8:00 Uhr', [evSince(evMs(D, 9.25), evMs(D, 20)), evSince(evMs(D, -40), evMs(D, 8))]);

// --- final review
const on = (h: number, wx: EvWx[]) => C(wx, evMs(D, h));
ok('best time: never into the past', evBestShift([Pt(18, 2)], on(15, [W(8, 16, 0), W(16, 24, 60)])) === 0 && evBestShift([Pt(18, 2), Pt(14, 1, 'in', 'b')], on(13.5, [W(8, 16, 0), W(16, 24, 60)])) === 0
  && evBestShift([Pt(18, 2)], on(13, [W(8, 16, 0), W(16, 24, 60)])) === -4);
ok('best day: a day on which something has begun is no proposal', evBestDay([Pt(16, 1), Pt(20, 2, 'out', 'b')], [D, '2027-01-10'], { wx: [W(8, 24, 0), W(8, 24, 20, 10, 10, '2027-01-10')], lim: LIM, nowMs: evMs(D, 18) }, false) === '2027-01-10');
const P18 = [Pt(18, 2)], seenWide = evSeen(P18, C([W(13, 19, 60), W(19, 24, 60)]));
ok('changes: finer steps with the same rain are no news', evChanges(seenWide, P18, C([...hrs(13, 17, 0), ...hrs(17, 24, 60)])).length === 0 && evChanges(seenWide, P18, C([W(16, 19, 60), W(19, 22, 60)])).length === 0
  && evChanges(evSeen(T, C([W(13, 19, 60), W(19, 24, 60)])), T, C([...hrs(13, 17, 0), ...hrs(17, 24, 60)])).length === 0);
ok('changes: rain that is there already does not come later', evChanges(evSeen(T, on(9, [...hrs(8, 14, 0), ...hrs(14, 24, 60)])), T, on(16.1, hrs(16, 24, 60))).length === 0);
ok('changes: no verdict news about a point that has begun', evChanges(evSeen(P18, on(9, [...hrs(8, 19, 60), ...hrs(19, 24, 0)])), P18, on(19, hrs(19, 24, 0))).length === 0);
const tip = (p: EvPoint, wx: EvWx[], lim = LIM) => evTip(p, { ...C(wx), lim });
ok('tip: rain on the tent is said', tip(Pt(18, 2, 'tent'), [W(18, 20, 90, 10, 26)]) === 'Regen zu 90 %. Im Zelt bleibt ihr trocken.' && tip(Pt(19, 2, 'tent'), [W(19, 21, 90, 10, 14)]) === 'Regen zu 90 %. Im Zelt bleibt ihr trocken.');
ok('tip: "trocken" only when it is', tip(Pt(14, 2), [W(14, 16, 5, 10, 26)]) === 'Warm und meist trocken. Denk an Schatten und Wasser.' && tip(Pt(14, 2), [W(14, 16, 70, 10, 26)], { gustKmh: 50, rainPct: 90 }) === 'Regen zu 70 %, unter deiner Grenze von 90 %.'
  && tip(Pt(14, 2, 'tent'), [W(14, 16, null, 10, 26)]) === 'Warm. Denk an Schatten und Wasser.' && tip(Pt(14, 2, 'tent'), [W(14, 16, null)]) === 'Das Regenrisiko fehlt gerade.' && tip(Pt(14, 2), [W(14, 16, 5)]) === 'Ruhiges Wetter, nichts zu tun.');
ok('answer: strong wind is never hidden behind rain', say(T, [W(8, 24, 35, 90)]) === 'Durchgehend unsicher, Regen und Böen bis 90 km/h möglich' && say(T, [W(8, 24, 60)]) === 'Durchgehend unsicher, Regen möglich');
ok('answer: dry only with a value', say([Pt(14, 6, 'tent')], [W(8, 24, null)]) === 'Der Wind passt, das Regenrisiko fehlt gerade' && say([Pt(14, 6, 'tent')], [W(8, 24, 90)]) === 'Im Zelt bleibt ihr trocken'
  && evAnswer(T, { ...C([W(8, 24, 75)]), lim: { gustKmh: 50, rainPct: 90 } }) === 'Regen möglich, aber unter deiner Grenze');
ok('limits: with 10 % a dry day still fits', evJudge(Pt(18, 2), D, [W(18, 20, 0)], { gustKmh: 50, rainPct: 10 }, NOW).level === 'passt' && evJudge(Pt(18, 2), D, [W(18, 20, 5)], { gustKmh: 50, rainPct: 10 }, NOW).level === 'knapp'
  && evAnswer(T, { ...C([W(8, 24, 0)]), lim: { gustKmh: 50, rainPct: 10 } }) === 'Es bleibt trocken');
ok('answer: hours before midnight read as hours', say([Pt(0.5, 5)], [W(-4, -1, 0), W(-1, 2, 60), W(2, 6, 0)]) === 'Erst Regen möglich, ab 2 Uhr besser' && say([Pt(0, 9)], [W(-3, 0, 0), W(0, 3, 0), W(3, 6, 60), W(6, 9, 0)]).endsWith('vor allem 3 bis 6 Uhr')
  && !say([Pt(0.5, 8)], [W(-1, 2, 60), W(2, 5, 0), W(5, 9, 50)]).includes('-'), say([Pt(0.5, 8)], [W(-1, 2, 60), W(2, 5, 0), W(5, 9, 50)]));
const at14 = { ...C([]), dateISO: '2027-01-16' };
ok('far: 14 days before without values it is still too early', evFar(P18, at14) && evAnswer(P18, at14) === 'Dafür ist es noch zu früh' && !evFar(P18, { ...at14, wx: [W(13, 19, 0, 10, 10, '2027-01-16')] }) && !evFar(P18, C([])) && evFar([], { ...at14, dateISO: '2027-06-12' }));
ok('place: a house number is no name', evPlaceName({ name: '1, Bahnhofstraße, Köln, Deutschland', lat: 50, lon: 7, country: 'DE' }) === 'Bahnhofstraße 1' && evPlaceName({ name: '12a, Markt, Bonn', lat: 50, lon: 7, country: 'DE' }) === 'Markt 12a' && evPlaceName({ name: 'Köln, NRW', lat: 50, lon: 7, country: 'DE' }) === 'Köln' && evPlaceName(null) === '');
ok('calendar: a forged line break stays text', !/\r(?!\n)/.test(evIcs({ ...plan(P18), title: 'Fest\rATTACH:x' }, [], NOW)));
ok('usual: 29 February counts the 28th', evUsualOf(hist(1997, 2026), 2, 29)?.years === 30);

// --- summary
console.log(`verify:event ${n - bad}/${n} ok`);
if (bad) process.exit(1);
