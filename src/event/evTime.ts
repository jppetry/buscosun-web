/**
 * Event planner — time. Everything runs on the wall clock of the event: a date plus hours from 0:00 (up to 30 = 6 o'clock next
 * day). Germany, Austria and Switzerland share one clock, so one zone is enough; the browser's own zone never matters.
 */
const H = 3_600_000, DAY = 24 * H;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTH = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const wall = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' });
const known = new Map<number, number>();
/** What the local clock is ahead of UTC, in ms (looked up once per hour of time). */
function ahead(ms: number): number {
  const h = Math.floor(ms / H);
  let off = known.get(h);
  if (off === undefined) {
    const p: Record<string, number> = {};
    for (const x of wall.formatToParts(h * H)) p[x.type] = Number(x.value);
    off = Date.UTC(p.year, p.month - 1, p.day, p.hour) - h * H;
    known.set(h, off);
  }
  return off;
}
const dayStart = (dateISO: string): number => Date.parse(`${dateISO}T00:00:00Z`);
const isoOf = (utcMs: number): string => new Date(utcMs).toISOString().slice(0, 10);

export function evMs(dateISO: string, hour: number): number {
  const local = dayStart(dateISO) + hour * H;
  return local - ahead(local - ahead(local));
}
export const evHour = (dateISO: string, ms: number): number => (ms + ahead(ms) - dayStart(dateISO)) / H;
export const evToday = (nowMs: number): string => isoOf(nowMs + ahead(nowMs));
export const evAddDays = (dateISO: string, n: number): string => isoOf(dayStart(dateISO) + n * DAY);
/** Days from today to the date, by the calendar. */
export const evLead = (dateISO: string, nowMs: number): number => Math.round((dayStart(dateISO) - dayStart(evToday(nowMs))) / DAY);

const weekday = (dateISO: string): number => new Date(dayStart(dateISO)).getUTCDay();
export const evIsWeekend = (dateISO: string): boolean => weekday(dateISO) % 6 === 0;
/** The Saturday after today; on a Saturday the one a week later. */
export const evNextSaturday = (todayISO: string): string => evAddDays(todayISO, 6 - weekday(todayISO) || 7);

export function evDayText(dateISO: string): string {
  const d = new Date(dayStart(dateISO));
  return `${WD[d.getUTCDay()]}, ${d.getUTCDate()}. ${MONTH[d.getUTCMonth()]}`;
}
/** A past moment as it is said today: „heute, 9:15 Uhr“. */
export function evSince(ms: number, nowMs: number): string {
  const day = evToday(ms), ago = evLead(evToday(nowMs), ms);
  return `${ago === 0 ? 'heute' : ago === 1 ? 'gestern' : evDayText(day)}, ${evHm(evHour(day, ms))} Uhr`;
}
export function evHm(hour: number): string {
  const min = Math.round(hour * 60), h = Math.floor(min / 60);
  return `${min > 24 * 60 ? h - 24 : h}:${String(min % 60).padStart(2, '0')}`;
}
