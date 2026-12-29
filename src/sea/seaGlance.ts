/**
 * SN (`audit/seewetter-neu.md`) — the plain words the new Seewetter surfaces share: weather card on the map, dossier
 * „Auf einen Blick“ and the trip page. Pure: no DOM, no data access. Every sentence compares with the user's limits
 * (never "sicher") and a missing value stays "–" or "keine Daten".
 */
import { fmtWind, unitLabel, type SeaClass, type SeaProfileId, type SeaUnit } from './seaProfiles';
import { H, berlinHour, f1 } from './seaView';

/** Fills of the class in the time strip, the dossier and on the route (lighter "außerhalb" than on the spot markers: it covers areas). */
export const GLANCE_FILL: Readonly<Record<SeaClass | 'see', string>> = Object.freeze({ passt: '#2F8060', knapp: '#D99B2B', ausserhalb: '#CDC2A8', keine: '#E9E1CD', see: '#7FB2BA' });
export const PROFILE_FOR: Readonly<Record<SeaProfileId, string>> = Object.freeze({
  kite: 'zum Kiten', wing: 'zum Wingen und Surfen', sup: 'für SUP und Kajak', jolle: 'für die Jolle', yacht: 'für die Yacht', motor: 'fürs Motorboot', angeln: 'zum Angeln',
});
const DIRS = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
export const dirWord = (deg: number | null | undefined): string => (deg == null || !Number.isFinite(deg) ? '–' : DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]);

const TZ = 'Europe/Berlin';
const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
const WEEKDAY = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: TZ });
const WD_SHORT = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', timeZone: TZ });
const dayDiff = (ms: number, nowMs: number) => Math.round((Date.parse(DAY_KEY.format(ms)) - Date.parse(DAY_KEY.format(nowMs))) / 86_400_000);
/** „Heute“, „Morgen“, „Donnerstag“. */
export const dayWord = (ms: number, nowMs: number): string => { const d = dayDiff(ms, nowMs); return d === 0 ? 'Heute' : d === 1 ? 'Morgen' : WEEKDAY.format(ms); };
/** The same for the axis of a strip: „Heute“, „Mi 30.“. */
export const dayTick = (ms: number, nowMs: number): string => (dayDiff(ms, nowMs) === 0 ? 'Heute' : WD_SHORT.format(ms).replace('.,', ''));
export const whenText = (ms: number, nowMs: number): string => `${dayWord(ms, nowMs)}, ${berlinHour(ms)} Uhr`;
/** Inside a sentence: „heute“, „morgen“, „am Donnerstag“. */
export const dayInline = (ms: number, nowMs: number): string => { const w = dayWord(ms, nowMs); return w === 'Heute' || w === 'Morgen' ? w.toLowerCase() : `am ${w}`; };
/** `from` … `to` (end of the last hour): „Morgen von 9 bis 14 Uhr“, „Heute ab 22 Uhr bis morgen 4 Uhr“. */
export function spanText(from: number, to: number, nowMs: number): string {
  const same = dayDiff(from, nowMs) === dayDiff(to - 1, nowMs);
  const word = dayWord(to, nowMs);
  return same ? `${dayWord(from, nowMs)} von ${berlinHour(from)} bis ${berlinHour(to) || 24} Uhr`
    : `${dayWord(from, nowMs)} ab ${berlinHour(from)} Uhr bis ${word === 'Morgen' ? 'morgen' : word} ${berlinHour(to)} Uhr`;
}
export const windTx = (ms: number | null | undefined, unit: SeaUnit): string => (ms == null || !Number.isFinite(ms) ? '–' : `${fmtWind(ms, unit)} ${unitLabel(unit)}`);
export const waveTx = (m: number | null | undefined): string => (m == null || !Number.isFinite(m) ? '–' : m < 0.05 ? 'unter 0,1 m' : `${f1(m)} m`);

export interface GlanceHour { t: number; cls: SeaClass; reason: string; daylight: boolean }
export interface GlanceWindow { a: number; b: number; n: number; fits: number }
const ok = (c: SeaClass) => c === 'passt' || c === 'knapp';
/** The window worth naming: long, more „passt“ than „knapp“, by day, and rather soon. At least two hours in a row. */
export function glanceWindow(hours: readonly GlanceHour[]): GlanceWindow | null {
  let best: (GlanceWindow & { score: number }) | null = null;
  for (let i = 0; i < hours.length; i++) {
    if (!ok(hours[i].cls)) continue;
    let j = i;
    while (j + 1 < hours.length && ok(hours[j + 1].cls)) j++;
    if (j > i) {
      let score = -i / 20, fits = 0;
      for (let q = i; q <= j; q++) { score += (hours[q].cls === 'passt' ? 3 : 1) * (hours[q].daylight ? 1 : 0.15); if (hours[q].cls === 'passt') fits++; }
      if (!best || score > best.score) best = { a: i, b: j, n: j - i + 1, fits, score };
    }
    i = j;
  }
  return best && { a: best.a, b: best.b, n: best.n, fits: best.fits };
}
/** The reasons of `classify` as half sentences, in the order they are looked for. */
const WHY: ReadonlyArray<[RegExp, string]> = [
  [/^Wind unter/, 'der Wind ist zu schwach'], [/^Wind über/, 'der Wind ist zu stark'], [/^Böen über/, 'die Böen sind zu stark'],
  [/^Böenspanne über/, 'der Wind ist zu böig'], [/^(Welle|Windsee) über/, 'die Welle ist zu hoch'], [/^kurze steile See/, 'die Welle ist zu kurz und steil'],
  [/ablandig$/, 'der Wind weht vom Land weg'], [/^Dunkelheit/, 'es ist dunkel'],
];
/** One sentence for the profile: the best window, else the reason that stands against most hours of daylight. */
export function glanceSentence(hours: readonly (GlanceHour & { windMs: number | null })[], profile: SeaProfileId, nowMs: number): string {
  if (!hours.some((h) => h.windMs != null)) return 'Für diesen Ort fehlt die Windvorhersage, deshalb gibt es keine Einstufung.';
  const w = glanceWindow(hours), f = PROFILE_FOR[profile];
  if (w) return `${spanText(hours[w.a].t, hours[w.b].t + H, nowMs)} ${w.fits * 2 >= w.n ? `passt es ${f}.` : `geht es ${f} knapp auf.`}`;
  const count = new Map<string, number>();
  for (const h of hours) if (h.daylight && h.cls === 'ausserhalb') for (const r of h.reason.split(' · ')) { const y = WHY.find(([re]) => re.test(r)); if (y) count.set(y[1], (count.get(y[1]) ?? 0) + 1); }
  const why = [...count].sort((x, y) => y[1] - x[1])[0]?.[0];
  if (!hours.some((h) => h.cls === 'ausserhalb')) return 'Für deine Grenzen fehlen hier Werte, deshalb gibt es keine Einstufung.';
  const last = hours[hours.length - 1].t, day = dayWord(last, nowMs);
  return `Bis ${day === 'Morgen' ? 'morgen' : day === 'Heute' ? 'heute' : day} ${berlinHour(last)} Uhr passt es ${f} nicht${why ? `: ${why}` : ''}.`;
}
/** First sentence at a lake: no class there, so the strongest gusts of the next 24 hours. */
export function lakeSentence(hours: readonly { t: number; gustMs: number | null }[], unit: SeaUnit, nowMs: number): string {
  const top = hours.slice(0, 24).reduce<{ t: number; gustMs: number | null } | null>((m, h) => (h.gustMs != null && (m?.gustMs ?? -1) < h.gustMs ? h : m), null);
  return top ? `In den nächsten 24 Stunden kommen Böen bis ${windTx(top.gustMs, unit)}, am stärksten ${dayInline(top.t, nowMs)} um ${berlinHour(top.t)} Uhr.` : 'Für diesen Ort fehlt die Windvorhersage.';
}
/** First letter up: the reasons of `classify` start small where they begin with an adjective. */
export const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A still aerial picture (Esri export) of `wPx` × `hPx` with the point at the shares `fx`/`fy` of the box. */
export function aerialUrl(lat: number, lon: number, wPx: number, hPx: number, mPerPx: number, fx: number, fy: number, dpr = 1): string {
  const M = 20037508.342789244, k = mPerPx / Math.cos((lat * Math.PI) / 180);
  const x = (lon * M) / 180, y = (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * M) / Math.PI;
  const x0 = x - fx * wPx * k, y1 = y + fy * hPx * k;
  const box = [x0, y1 - hPx * k, x0 + wPx * k, y1].map((v) => v.toFixed(1)).join(',');
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${box}&bboxSR=3857&imageSR=3857&size=${Math.round(wPx * dpr)},${Math.round(hPx * dpr)}&format=jpg&f=image`;
}
