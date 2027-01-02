/** Stargazing — clock and dates as people say them, always the clock of Germany, Austria and Switzerland. */
import { evAddDays, evHm, evHour, evToday } from '../event/evTime';

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTH = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const at = (dateISO: string) => new Date(`${dateISO}T00:00:00Z`);

export { evAddDays as snAddDays, evMs as snMs, evToday as snToday } from '../event/evTime';
/** „21:30“ */
export const snHm = (ms: number): string => evHm(evHour(evToday(ms), ms));
/** „21“ on the full hour, else „21:30“ */
export const snHour = (ms: number): string => snHm(ms).replace(/:00$/, '');
/** „4. Januar“ */
export const snDate = (dateISO: string): string => `${at(dateISO).getUTCDate()}. ${MONTH[at(dateISO).getUTCMonth()]}`;
export const snWeekday = (dateISO: string): string => WDL[at(dateISO).getUTCDay()];
export const snMonth = (dateISO: string): string => MONTH[at(dateISO).getUTCMonth()];
/** „Mo auf Di“ for the evening of the date */
export const snPair = (dateISO: string): string => `${WD[at(dateISO).getUTCDay()]} auf ${WD[at(evAddDays(dateISO, 1)).getUTCDay()]}`;
/** „Nacht auf Montag, 4. Januar“ for the evening of 3 January */
export const snNightOn = (dateISO: string): string => { const d = evAddDays(dateISO, 1); return `Nacht auf ${snWeekday(d)}, ${snDate(d)}`; };
