/**
 * verify:event — the event planner (docs/superpowers/specs/2027-01-01-eventplaner-design.md): local time, programme, weather steps
 * and verdicts, advice, tasks, calendar file, share link, storage, radar on the day.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-event.ts
 */
import { evDayText, evHm, evHour, evLead, evMs, evNextSaturday } from '../src/event/evTime.ts';
import { evEdit, evRemember, evStartPoints, type EvPoint, type EvUndo } from '../src/event/evPlan.ts';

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

// --- summary
console.log(`verify:event ${n - bad}/${n} ok`);
if (bad) process.exit(1);
