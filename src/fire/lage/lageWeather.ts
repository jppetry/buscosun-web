/**
 * Hourly wind, temperature and humidity at the fire for the tab "Lage". Recent fires: the running DWD ICON forecast (Open-Meteo, 7 days
 * back, 2 ahead). Older ones: the archived ICON runs; where those fail, the ERA5 reanalysis. The page always names which one it shows.
 */
import { FIRE_WEATHER_ARCHIVE_LABEL, FIRE_WEATHER_SOURCE_LABEL, HOURLY_PAST_DAYS, archiveHourlyUrl, hoursOf, hourlyUrl, isoDayUtc, type FireWeatherHour } from '../detail/fireWeatherAtPoint';
import { oct, turnOf } from './lageGeo';

export const HOUR = 3_600_000, DAY = 86_400_000;
export type HourSource = 'icon' | 'era5';
/** Complete hours only: a time without wind has no arrow. */
export interface LageHour { ms: number; t: number; rh: number; w: number; d: number; g: number | null }
export interface LageHours { hours: LageHour[]; source: HourSource }
export const HOURS_LABEL: Record<HourSource, string> = { icon: FIRE_WEATHER_SOURCE_LABEL, era5: FIRE_WEATHER_ARCHIVE_LABEL };

export const fullHours = (h: readonly FireWeatherHour[]): LageHour[] => h.flatMap((x) => (x.tempC == null || x.rhPct == null || x.windKmh == null || x.windFromDeg == null ? [] : [{ ms: x.atMs, t: x.tempC, rh: x.rhPct, w: x.windKmh, d: x.windFromDeg, g: x.gustKmh }]));

export interface Wx { t: number; rh: number; w: number; d: number; g: number | null }
/** Value at any time; `null` outside the series or across a gap of more than 3 h. */
export function wxAt(a: readonly LageHour[], ms: number): Wx | null {
  if (!a.length || ms < a[0].ms || ms > a[a.length - 1].ms) return null;
  let i = Math.min(a.length - 1, Math.floor((ms - a[0].ms) / HOUR));
  while (i > 0 && a[i].ms > ms) i--;
  const p = a[i], q = a[Math.min(a.length - 1, i + 1)];
  if (q.ms - p.ms > 3 * HOUR) return null;
  const f = q === p ? 0 : (ms - p.ms) / (q.ms - p.ms), l = (x: number, y: number) => x + (y - x) * f, rad = Math.PI / 180;
  const x = l(p.w * Math.sin(p.d * rad), q.w * Math.sin(q.d * rad)), y = l(p.w * Math.cos(p.d * rad), q.w * Math.cos(q.d * rad));
  return { t: l(p.t, q.t), rh: l(p.rh, q.rh), w: Math.hypot(x, y), d: (Math.atan2(x, y) / rad + 360) % 360, g: p.g == null || q.g == null ? null : l(p.g, q.g) };
}

export const SHIFT_DEG = 60, SHIFT_H = 8, SHIFT_WIND = 7, SHIFT_FROM = 4;
/** The next clear change of the wind: 60° or more within 8 hours, with at least 7 km/h afterwards. */
export function windShift(a: readonly LageHour[], ms: number, until: number): { at: number; d: number; w: number } | null {
  const now = wxAt(a, ms);
  if (!now || now.w < SHIFT_FROM) return null;
  for (let k = 1; k <= SHIFT_H; k++) {
    if (ms + k * HOUR > until) return null;
    const b = wxAt(a, ms + k * HOUR);
    if (!b || b.w < SHIFT_WIND || Math.abs(turnOf(now.d, b.d)) < SHIFT_DEG) continue;
    const at = Math.ceil((ms + k * HOUR) / HOUR) * HOUR, c = wxAt(a, at) ?? b;
    return oct(c.d) === oct(now.d) ? null : { at, d: c.d, w: c.w };
  }
  return null;
}

export const localMidnight = (ms: number): number => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export const addDays = (ms: number, n: number): number => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };
/** Signals within the last 48 h: the fire counts as running, the band then goes on into the forecast. */
export const isLive = (lastMs: number | null, nowMs: number): boolean => lastMs != null && nowMs - lastMs < 48 * HOUR;

/** Local days (midnight) the reader can step through: from the first to the last signal, for a running fire up to today. */
export function fireDays(firstMs: number, lastMs: number | null, nowMs: number): number[] {
  const end = localMidnight(isLive(lastMs, nowMs) ? nowMs : Math.min(nowMs, lastMs ?? firstMs)), out: number[] = [];
  for (let d = localMidnight(firstMs); d <= end && out.length < 60; d = addDays(d, 1)) out.push(d);
  return out;
}

const iconArchiveUrl = (lat: number, lon: number, from: string, to: string): string => {
  const u = new URL(archiveHourlyUrl(lat, lon, from, to));
  u.hostname = 'historical-forecast-api.open-meteo.com'; u.pathname = '/v1/forecast'; u.searchParams.set('models', 'icon_seamless');
  return u.toString();
};
async function get(url: string): Promise<LageHour[]> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`weather ${r.status}`);
  return fullHours(hoursOf(await r.json()));
}

const memo = new Map<string, { at: number; p: Promise<LageHours> }>();
/** Hours of one local day and the night after it. Throws when no source answers. */
export function loadLageHours(lat: number, lon: number, dayMs: number, nowMs: number): Promise<LageHours> {
  const from = dayMs - HOUR, to = dayMs + 31 * HOUR, recent = from > nowMs - (HOURLY_PAST_DAYS - 1) * DAY;
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}|${recent ? 'now' : dayMs}`, hit = memo.get(key);
  const cut = (h: LageHours): LageHours => ({ ...h, hours: h.hours.filter((x) => x.ms >= from && x.ms <= to) });
  if (hit && nowMs - hit.at < 30 * 60_000) return hit.p.then(cut);
  const p = (async (): Promise<LageHours> => {
    const some = async (url: string, source: HourSource): Promise<LageHours> => { const hours = await get(url); if (!hours.length) throw new Error('weather: empty'); return { hours, source }; };
    if (recent) { const u = new URL(hourlyUrl(lat, lon)); u.searchParams.set('forecast_days', '3'); return some(u.toString(), 'icon'); }
    const a = isoDayUtc(from), b = isoDayUtc(Math.min(to, nowMs));
    return some(iconArchiveUrl(lat, lon, a, b), 'icon').catch(() => some(archiveHourlyUrl(lat, lon, a, b), 'era5'));
  })();
  p.catch(() => memo.delete(key));
  if (memo.size > 40) memo.delete(memo.keys().next().value as string);
  memo.set(key, { at: nowMs, p });
  return p.then(cut);
}
