/**
 * The three stores of the Canadian fire weather system as water in litter, humus and soil, day by day, and what rain would change.
 * Same published equations as `src/fire/fwi/fwi.ts` (Van Wagner 1987), solved for the water content. Pure apart from `loadSoilDays`.
 */
import { FFMC_COEFFICIENT, FWI_STARTUP, dailyFwi } from '../fwi/fwi';
import { omTimeMs, isoDayUtc } from '../detail/fireWeatherAtPoint';

/** One day at noon: rain of the 24 h before, the three codes, days without notable rain (≥ 3 mm). */
export interface SoilDay { d: string; r: number; f: number; p: number; q: number; dry: number; /** Made from forecast hours. */ fc: boolean }
export interface Water { m: number; h: number; s: number }
export interface SoilHour { ms: number; t: number | null; rh: number | null; r: number | null; w: number | null; fc: boolean }

/** Water in the litter, % of its dry weight. */
export const litter = (f: number): number => (FFMC_COEFFICIENT * (101 - f)) / (59.5 + f);
/** Humus and soil, % full. */
export const humus = (p: number): number => (Math.exp((244.72 - p) / 43.43) / 280) * 100;
export const soil = (q: number): number => Math.exp(-q / 400) * 100;

/** The stores after `r` mm of rain on that day. */
export function afterRain(c: Pick<SoilDay, 'f' | 'p' | 'q'>, r: number): Water {
  let m = litter(c.f), p = c.p, q = c.q;
  if (r > 0.5) { const rf = r - 0.5, a = m; m = Math.min(250, a + 42.5 * rf * Math.exp(-100 / (251 - a)) * (1 - Math.exp(-6.93 / rf)) + (a > 150 ? 0.0015 * (a - 150) ** 2 * Math.sqrt(rf) : 0)); }
  if (r > 1.5) {
    const re = 0.92 * r - 1.27, M = 20 + Math.exp(5.6348 - p / 43.43), b = p <= 33 ? 100 / (0.5 + 0.3 * p) : p <= 65 ? 14 - 1.3 * Math.log(p) : 6.2 * Math.log(p) - 17.2;
    p = Math.max(0, 244.72 - 43.43 * Math.log(M + (1000 * re) / (48.77 + b * re) - 20));
  }
  if (r > 2.8) { const Q = 800 * Math.exp(-q / 400) + 3.937 * (0.83 * r - 1.27); q = Math.max(0, 400 * Math.log(800 / Q)); }
  return { m, h: Math.min(100, humus(p)), s: Math.min(100, soil(q)) };
}
export const HUMUS_DRY = 42, HUMUS_MOIST = 60, LITTER_DRY = 16, LITTER_DAMP = 30;
/** Rain (mm) that would fill the humus to `v` %; `null` above 60 mm. */
export function rainFor(c: Pick<SoilDay, 'f' | 'p' | 'q'>, v: number): number | null { for (let r = 0; r <= 60; r += 0.5) if (afterRain(c, r).h >= v) return r; return null; }

export const SPINUP_DAYS = 115;
/** Hour (UTC) of noon standard time at this longitude. */
export const noonUtc = (lon: number): number => Math.max(0, Math.min(23, Math.floor(12 - lon / 15)));

/** Daily chain from start values; a day with a missing noon or fewer than 24 rain hours ends the chain (nothing is filled in). */
export function soilDays(hours: readonly SoilHour[], lon: number): SoilDay[] {
  const noon = noonUtc(lon), out: SoilDay[] = [];
  let c = { ...FWI_STARTUP }, dry = 0;
  for (let i = 23; i < hours.length; i++) {
    const o = hours[i], at = new Date(o.ms);
    if (at.getUTCHours() !== noon) continue;
    let r = 0;
    for (let k = i - 23; k <= i; k++) r += hours[k].r ?? NaN;
    if (o.t == null || o.rh == null || o.w == null || !Number.isFinite(r) || o.ms - hours[i - 23].ms !== 23 * 3_600_000) { if (out.length) break; continue; }
    const v = dailyFwi(c, { t: o.t, rh: o.rh, w: o.w, r24: r, month: at.getUTCMonth() + 1 });
    if (![v.ffmc, v.dmc, v.dc].every(Number.isFinite)) break;
    c = v; dry = r >= 3 ? 0 : dry + 1;
    out.push({ d: at.toISOString().slice(0, 10), r, f: v.ffmc, p: v.dmc, q: v.dc, dry, fc: o.fc });
  }
  return out;
}

/** Two sentences for a day, with or without the rain tried out. */
export function soilWords(x: SoilDay, r: number, after: boolean): { head: string; text: string } {
  const NB = '\u00a0', n = (v: number, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const v = afterRain(x, r), need = rainFor(x, HUMUS_DRY), lit = v.m < LITTER_DRY ? 0 : v.m < LITTER_DAMP ? 1 : 2, hum = v.h < HUMUS_DRY ? 0 : v.h < HUMUS_MOIST ? 1 : 2;
  const head = [['Streu zündet leicht, Humus kann glimmen', 'Streu zündet leicht, Humus trocknet aus', 'Streu zündet leicht, darunter ist es feucht'], ['Streu zündet zäh, Humus bleibt trocken', 'Streu und Humus trocknen aus', 'Die Streu trocknet ab'], ['Oben nass, der Humus bleibt trocken', 'Oben nass, der Humus erholt sich', 'Der Waldboden ist feucht']][lit][hum];
  const day = dayName(x.d) + (x.fc ? ' (Vorhersage)' : '');
  const text = r ? `${day} mit ${r}${NB}mm Regen: Humus ${n(v.h)}${NB}% gefüllt statt ${n(afterRain(x, 0).h)}${NB}%.`
    : `${day}: ${x.r >= 0.5 ? `${n(x.r, 1)}${NB}mm Regen.` : x.dry > 1 ? `${x.dry} Tage ohne nennenswerten Regen.` : 'Kein Regen.'}${need ? ` Erst etwa ${n(need)}${NB}mm feuchten den Humus spürbar an.` : ''}${hum === 0 && after ? ' Glutnester im Humus sind weiter möglich.' : ''}`;
  return { head, text };
}
const MONTH = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const dayName = (iso: string): string => `${+iso.slice(8, 10)}. ${MONTH[+iso.slice(5, 7) - 1]}`;

interface Om { hourly?: { time?: string[]; temperature_2m?: (number | null)[]; relative_humidity_2m?: (number | null)[]; precipitation?: (number | null)[]; wind_speed_10m?: (number | null)[] } }
const VARS = 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m';
const rows = (j: Om, nowMs: number): SoilHour[] => (j.hourly?.time ?? []).map((t, i) => { const ms = omTimeMs(t), h = j.hourly!; return { ms, t: h.temperature_2m?.[i] ?? null, rh: h.relative_humidity_2m?.[i] ?? null, r: h.precipitation?.[i] ?? null, w: h.wind_speed_10m?.[i] ?? null, fc: ms > nowMs }; });
async function om(host: string, path: string, q: Record<string, string>, nowMs: number): Promise<SoilHour[]> {
  const u = new URL(`https://${host}${path}`);
  for (const [k, v] of Object.entries({ ...q, hourly: VARS, timezone: 'UTC' })) u.searchParams.set(k, v);
  const r = await fetch(u, { signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`soil weather ${r.status}`);
  return rows(await r.json() as Om, nowMs);
}

export const BEFORE_DAYS = 13, AFTER_DAYS = 6, MAX_DAYS = 36;
const memo = new Map<string, Promise<SoilDay[]>>();
/** The days around the fire; recent ones run on into the forecast. Throws when the archive does not answer. */
export function loadSoilDays(lat: number, lon: number, firstMs: number, lastMs: number, nowMs: number): Promise<SoilDay[]> {
  const D = 86_400_000, today = Date.parse(isoDayUtc(nowMs)), first = Date.parse(isoDayUtc(firstMs)), end = Math.min(Date.parse(isoDayUtc(lastMs)) + AFTER_DAYS * D, today + 5 * D), start = Math.max(first - BEFORE_DAYS * D, end - (MAX_DAYS - 1) * D);
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}|${start}|${end}|${isoDayUtc(nowMs)}`, hit = memo.get(key);
  if (hit) return hit;
  const p = (async () => {
    const at = { latitude: lat.toFixed(4), longitude: lon.toFixed(4) }, recent = end > today - 6 * D;
    const [old, now] = await Promise.all([
      om('archive-api.open-meteo.com', '/v1/archive', { ...at, start_date: isoDayUtc(start - SPINUP_DAYS * D), end_date: isoDayUtc(Math.min(end, today - D)) }, nowMs),
      recent ? om('api.open-meteo.com', '/v1/forecast', { ...at, past_days: '7', forecast_days: '6' }, nowMs).catch(() => [] as SoilHour[]) : Promise.resolve([] as SoilHour[]),
    ]);
    const m = new Map<number, SoilHour>();
    for (const h of [...old, ...now]) { const k = m.get(h.ms); if (!k || k.t == null || k.r == null) m.set(h.ms, h); }
    const a = isoDayUtc(start), b = isoDayUtc(end), days = soilDays([...m.values()].sort((x, y) => x.ms - y.ms), lon).filter((x) => x.d >= a && x.d <= b);
    if (!days.length) throw new Error('soil weather: empty');
    return days;
  })();
  p.catch(() => memo.delete(key));
  if (memo.size > 20) memo.delete(memo.keys().next().value as string);
  memo.set(key, p);
  return p;
}
