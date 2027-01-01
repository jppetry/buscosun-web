/**
 * verify:event — the event planner (docs/superpowers/specs/2027-01-01-eventplaner-design.md): local time, programme, weather steps
 * and verdicts, advice, tasks, calendar file, share link, storage, radar on the day.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-event.ts
 */
import { evDayText, evHm, evHour, evLead, evMs, evNextSaturday } from '../src/event/evTime.ts';
import { evEdit, evRemember, evStartPoints, type EvPoint, type EvSpot, type EvUndo } from '../src/event/evPlan.ts';
import { evWxOf, type EvWx } from '../src/event/evWeather.ts';
import { evDayRow, evJudge } from '../src/event/evJudge.ts';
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

// --- summary
console.log(`verify:event ${n - bad}/${n} ok`);
if (bad) process.exit(1);
