/**
 * Weather archive — "Was willst du wissen?": eight questions in plain words in front of the chart types (pure).
 *
 * The state stays what it was (`variable` + `chart` + `kenntag`, `historyState.ts`); a question is only read from it. So every link
 * shared before still opens the same values: `questionOf` names the question, `viewOf` the button that is pressed (-1 = an older
 * combination without a button of its own, it is drawn all the same).
 */
import { fmt, glue, years } from './words';
import type { Archive, SeriesSpec } from './archive';
import type { KenntagKey, VariableKey } from './historyModel';
import { kenntagDef, variableMeta } from './historyModel';
import type { ChartType, HistorySettings } from './historyState';

export type QuestionId = 'warm' | 'heiss' | 'frost' | 'regen' | 'sonne' | 'jahr' | 'typ' | 'wind';
export interface View { label: string; chart: ChartType; variable: VariableKey; kenntag?: KenntagKey }
export interface Question { id: QuestionId; title: string; color: string; views: View[] }

export const QUESTIONS: Question[] = [
  { id: 'warm', title: 'Wird es wärmer?', color: '#9e2b25', views: [
    { label: 'Streifen', chart: 'stripes', variable: 'tmean' }, { label: 'Abweichung', chart: 'anomaly', variable: 'tmean' },
    { label: 'Höchstwerte', chart: 'line', variable: 'tmax' }, { label: 'Nachtwerte', chart: 'line', variable: 'tmin' }] },
  { id: 'heiss', title: 'Gibt es mehr heiße Tage?', color: '#c97b47', views: [
    { label: 'Ab 30°', chart: 'kenntage', variable: 'tmax', kenntag: 'hot' }, { label: 'Ab 25°', chart: 'kenntage', variable: 'tmax', kenntag: 'summer' },
    { label: 'Nächte ab 20°', chart: 'kenntage', variable: 'tmin', kenntag: 'tropicalNight' }] },
  { id: 'frost', title: 'Gibt es weniger Frost?', color: '#3a6fa8', views: [
    { label: 'Frost in der Nacht', chart: 'kenntage', variable: 'tmin', kenntag: 'frost' }, { label: 'Ganz unter 0°', chart: 'kenntage', variable: 'tmax', kenntag: 'ice' }] },
  { id: 'regen', title: 'Regnet es mehr oder weniger?', color: '#2f74b0', views: [
    { label: 'Regen im Jahr', chart: 'line', variable: 'precip' }, { label: 'Abweichung', chart: 'anomaly', variable: 'precip' }] },
  { id: 'sonne', title: 'Scheint die Sonne öfter?', color: '#dfa52f', views: [
    { label: 'Sonne im Jahr', chart: 'line', variable: 'sunshine' }, { label: 'Abweichung', chart: 'anomaly', variable: 'sunshine' }] },
  { id: 'jahr', title: 'Wie lief ein einzelnes Jahr?', color: '#54683c', views: [
    { label: 'Im üblichen Bereich', chart: 'dayband', variable: 'tmean' }, { label: 'Alle Jahre übereinander', chart: 'overlay', variable: 'tmean' }] },
  { id: 'typ', title: 'Was ist hier normal?', color: '#8a6a3a', views: [
    { label: 'Tage je Temperatur', chart: 'bands', variable: 'tmax' }, { label: 'Spanne je Monat', chart: 'box', variable: 'tmax' }] },
  { id: 'wind', title: 'Wie windig und feucht ist es?', color: '#6d8a78', views: [
    { label: 'Wind', chart: 'line', variable: 'wind' }, { label: 'Luftfeuchte', chart: 'line', variable: 'humidity' }] },
];
export const question = (id: QuestionId) => QUESTIONS.find((q) => q.id === id)!;

type Pick3 = Pick<HistorySettings, 'chart' | 'variable' | 'kenntag'>;
export function questionOf(s: Pick3): QuestionId {
  if (s.chart === 'kenntage') return s.kenntag === 'frost' || s.kenntag === 'ice' ? 'frost' : 'heiss';
  if (s.chart === 'dayband' || s.chart === 'overlay') return 'jahr';
  if (s.chart === 'bands' || s.chart === 'box') return 'typ';
  return s.variable === 'precip' ? 'regen' : s.variable === 'sunshine' ? 'sonne' : s.variable === 'wind' || s.variable === 'humidity' ? 'wind' : 'warm';
}
/** `bands` counts days by their high, whatever variable an older link carries. */
export const viewOf = (s: Pick3): number => question(questionOf(s)).views
  .findIndex((v) => v.chart === s.chart && (v.kenntag ? v.kenntag === s.kenntag : v.chart === 'bands' || v.variable === s.variable));

/** Settings of a view; season, years and comparison stay, a changed threshold belongs to its own count of days. */
export const applyView = (v: View): Partial<HistorySettings> =>
  ({ mode: 'change', detail: true, chart: v.chart, variable: v.variable, kenntagThreshold: null, ...(v.kenntag ? { kenntag: v.kenntag } : {}) });

/** Charts that have their own place now: the wind rose never had data (stations report no direction), the calendar is the page of a year. */
export function settle(s: HistorySettings): HistorySettings {
  if (s.mode !== 'change') return s;
  if (s.chart === 'windrose') return { ...s, chart: 'line', variable: 'wind' };
  if (s.chart === 'calendar') return { ...s, mode: 'explore', exploreGran: 'year', exploreYear: s.focusYear ?? s.exploreYear, chart: 'stripes' };
  if (s.chart === 'records' || s.chart === 'dateLookup') return { ...s, mode: 'start' };
  return s;
}

export const specOf = (s: Pick<HistorySettings, 'chart' | 'variable' | 'kenntag' | 'kenntagThreshold' | 'months'>): SeriesSpec =>
  ({ variable: s.variable, kenntag: s.chart === 'kenntage' ? s.kenntag : null, threshold: s.kenntagThreshold, months: s.months });
export const unitOf = (x: { chart: ChartType; variable: VariableKey }) => (x.chart === 'kenntage' ? 'Tage' : variableMeta(x.variable).unit);
/** Decimals: temperatures one, everything else whole numbers. */
export const digitsOf = (x: { chart: ChartType; variable: VariableKey }) => (x.chart !== 'kenntage' && variableMeta(x.variable).diverging ? 1 : 0);

export const SEASONS: { label: string; months: number[] }[] = [
  { label: 'Ganzes Jahr', months: [] }, { label: 'Winter', months: [1, 2, 12] }, { label: 'Frühling', months: [3, 4, 5] },
  { label: 'Sommer', months: [6, 7, 8] }, { label: 'Herbst', months: [9, 10, 11] },
];

export interface Answer { head: string; text: string; short: string }
const SHORT_SERIES: Omit<Answer, 'text'> = { head: 'Dafür ist die Messreihe zu kurz', short: 'Messreihe noch zu kurz' };

/** The answer in words: last ten years against earlier (`Archive.early`). */
export function answer(a: Archive, s: Parameters<typeof words>[1]): Answer { const r = words(a, s); return { head: glue(r.head), text: glue(r.text), short: glue(r.short) }; }
function words(a: Archive, s: Pick3 & Pick<HistorySettings, 'kenntagThreshold' | 'months' | 'focusYear'>): Answer {
  const id = questionOf(s), early = a.early, year = s.focusYear ?? a.y1;
  if (id === 'jahr') return { head: `${year} Woche für Woche`, text: s.chart === 'overlay' ? 'Jede dünne Linie ist ein Jahr, das gewählte ist hervorgehoben.' : 'Das helle Band zeigt den üblichen Bereich. Liegt die Linie darüber, war es wärmer, darunter kühler.', short: 'Ein Jahr neben dem üblichen Verlauf' };
  if (id === 'typ') {
    const r = early ?? a.refOf('');
    const jul = a.monthNorm(7, r).mean, jan = a.monthNorm(1, r).mean;
    return { head: jul != null && jan != null ? `Im Juli ${fmt(jul, 0)} °C, im Januar ${fmt(jan, 0)} °C` : 'So verteilt sich das Wetter übers Jahr', text: `Das sind Mittelwerte der Jahre ${years(r)}. Das Bild zeigt alle Tage im gewählten Zeitraum, Monat für Monat.`, short: 'So verteilt sich die Temperatur übers Jahr' };
  }
  const spec = specOf(s), ser = a.series(spec), now = a.recentOf(ser), then = early ? a.avgOf(ser, early) : null;
  const n = digitsOf(s), u = unitOf(s), season = SEASONS.find((x) => x.months.length && x.months.join() === s.months.join())?.label ?? null;
  const t0 = early ? years(early) : '';
  if (now == null) return { head: 'Dazu gibt es hier keine Messreihe', text: 'Die Station misst diesen Wert nicht oder mit zu vielen Lücken.', short: 'Hier keine Messreihe' };
  if (id === 'wind') {
    const hum = s.variable === 'humidity';
    return { head: hum ? `Im Mittel ${fmt(now, 0)} % Luftfeuchte` : `Im Mittel ${fmt(now, 0)} km/h am Tag`, short: 'Jahreswerte der Station',
      text: hum ? 'Mittel der letzten zehn Jahre.' : a.windIsMean ? 'Mittlerer Wind in den letzten zehn Jahren. Böen meldet diese Station nicht.' : 'Mittel der stärksten Böe jedes Tages in den letzten zehn Jahren. Ältere Werte sind nur bedingt vergleichbar, weil sich die Messtechnik geändert hat.' };
  }
  if (then == null || ser.length < 15) return { ...SHORT_SERIES, text: `Die Station misst diesen Wert seit ${ser[0]?.year ?? a.y0}. Für einen Vergleich mit früher braucht es mindestens 25 Jahre. Im Mittel der letzten zehn Jahre: ${fmt(now, n)} ${u}.` };
  const d = now - then, pct = then ? (now / then - 1) * 100 : 0;
  if (s.months.length) return {
    head: `${season ?? 'Gewählte Monate'}: ${fmt(now, n)} statt ${fmt(then, n)}\u00a0${u}`, short: '',
    text: `Erste Zahl: Mittel der letzten zehn Jahre. Zweite Zahl: ${t0}.${season === 'Winter' ? ' Gezählt sind Januar, Februar und Dezember eines Jahres.' : ''}`,
  };
  if (s.chart === 'kenntage') {
    const def = kenntagDef(s.kenntag), lim = s.kenntagThreshold ?? def.threshold, cold = def.cmp === 'lt';
    const what = `${def.basis === 'tMinC' ? 'Nächte' : 'Tage'} ${cold ? 'unter' : 'ab'} ${fmt(lim, lim % 1 ? 1 : 0)}°`;
    const more = d > 1, less = d < -1, top = ser.reduce((p, q) => (q.value > p.value ? q : p));
    return {
      head: cold ? (less ? `Ja, ${fmt(-d, 0)} im Jahr weniger` : more ? `Nein, ${fmt(d, 0)} im Jahr mehr` : 'Kaum verändert')
        : more ? `Ja, ${fmt(now, 0)} statt ${fmt(then, 0)} im Jahr` : less ? `Nein, ${fmt(now, 0)} statt ${fmt(then, 0)} im Jahr` : 'Kaum verändert',
      text: `Gezählt sind ${what}. Früher (${t0}) waren es im Mittel ${fmt(then, 0)}, in den letzten zehn Jahren ${fmt(now, 0)}. Die meisten gab es ${top.year}, nämlich ${fmt(top.value, 0)}.`,
      short: `${fmt(now, 0)} statt früher ${fmt(then, 0)} ${what}`,
    };
  }
  const where = s.variable === 'precip' || s.variable === 'sunshine';
  if (where) {
    const rain = s.variable === 'precip';
    return {
      head: Math.abs(pct) < 5 ? (rain ? 'Fast gleich viel wie früher' : 'Etwa gleich oft wie früher') : `${fmt(Math.abs(pct), 0)} % ${pct > 0 ? 'mehr' : 'weniger'}${rain ? '' : ' Sonne'} als früher`,
      text: rain ? `Früher fielen ${fmt(then, 0)} mm im Jahr (${t0}), in den letzten zehn Jahren ${fmt(now, 0)} mm. Von Jahr zu Jahr schwankt das stark.` : `Früher schien sie ${fmt(then, 0)} Stunden im Jahr (${t0}), in den letzten zehn Jahren ${fmt(now, 0)}.`,
      short: `${fmt(now, 0)} statt früher ${fmt(then, 0)} ${rain ? 'mm' : 'Stunden'} im Jahr`,
    };
  }
  const name = s.variable === 'tmax' ? 'Der Höchstwert am Tag' : s.variable === 'tmin' ? 'Der Tiefstwert in der Nacht' : 'Das Jahresmittel';
  return {
    head: d >= 0.3 ? `Ja, um ${fmt(d)} °C` : d <= -0.3 ? `Nein, ${fmt(-d)} °C kühler` : 'Kaum verändert',
    text: `${name} lag früher bei ${fmt(then)} °C (${t0}) und in den letzten zehn Jahren bei ${fmt(now)} °C.`,
    short: `${fmt(Math.abs(d))} °C ${d >= 0 ? 'mehr' : 'weniger'} als früher`,
  };
}
