/** Event planner — calendar file (.ics): the event with its times, every open task as an all-day entry, the radar look with a time. */
import type { EvPlan } from './evPlan';
import type { EvTask } from './evTasks';
import { evAddDays, evHm, evMs, evToday } from './evTime';

const SPOT = { out: 'draußen', tent: 'im Zelt', in: 'drinnen' } as const;
const stamp = (ms: number): string => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const day = (iso: string): string => iso.replace(/-/g, '');
const text = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const enc = new TextEncoder();
/** Lines of at most 75 bytes; a continued one starts with a space. */
function fold(line: string): string {
  let out = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 75) { out += '\r\n '; n = 1; } out += ch; n += b; }
  return out;
}

export function evIcs(plan: EvPlan, tasks: readonly EvTask[], nowMs: number): string {
  const entry = (id: string, title: string, note: string, when: { fromMs: number; toMs: number } | { dateISO: string }): string[] => [
    'BEGIN:VEVENT', `UID:${plan.id}-${id}@buscosun.com`, `DTSTAMP:${stamp(nowMs)}`,
    ...('dateISO' in when ? [`DTSTART;VALUE=DATE:${day(when.dateISO)}`, `DTEND;VALUE=DATE:${day(evAddDays(when.dateISO, 1))}`] : [`DTSTART:${stamp(when.fromMs)}`, `DTEND:${stamp(when.toMs)}`]),
    `SUMMARY:${text(title)}`, ...(note ? [`DESCRIPTION:${text(note)}`] : []), ...(id === 'event' && plan.place ? [`LOCATION:${text(plan.place.name)}`] : []), 'END:VEVENT',
  ];
  const P = [...plan.points].sort((a, b) => a.start - b.start);
  const when = P.length ? { fromMs: evMs(plan.dateISO, P[0].start), toMs: evMs(plan.dateISO, Math.max(...P.map((p) => p.start + p.hours))) } : { dateISO: plan.dateISO };
  const note = [...P.map((p) => `${evHm(p.start)} ${p.name} (${SPOT[p.spot]})`), ...(plan.alt ? [`Bei schlechtem Wetter: ${plan.alt}`] : [])].join('\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//buscosun//Eventplaner//DE', ...entry('event', plan.title, note, when),
    ...tasks.filter((t) => !t.done).flatMap((t) => entry(t.id, t.title, `${plan.title}: ${t.note}`, t.atMs === null ? { dateISO: t.dateISO ?? evToday(nowMs) } : { fromMs: t.atMs, toMs: t.atMs + 15 * 60_000 })),
    'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
