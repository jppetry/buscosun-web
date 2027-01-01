/**
 * Airport weather (audit/flughafen-daten.md) — the files under `airport/v1/` as the browser reads them (built by
 * `scripts/airport/airport-mirror.mjs`) and the pure rules behind them. Dependency-free; the producer shares everything here.
 *
 * Only what the data tree did not have yet: visibility, cloud base, cloud cover, weather code and sea-level pressure near the
 * airport (DWD), wind measured by aircraft, landings and take-offs (adsb.lol), runways (OurAirports). Wind, temperature, rain,
 * forecast, radar, warnings come from the existing products.
 */

export const AIR_DIR = 'airport/v1';
export const AIR_PLACES = 'places.json';
export const AIR_WEATHER = 'weather.json';
export const AIR_FLIGHTS = 'flights.json';
/** Carried over from one long run to the next, not for the page. */
export const AIR_STATE = 'state.json';

const MIN = 60_000, HOUR = 3_600_000;

/** One runway: names of both ends, [lon, lat, lon, lat], true heading of end `a`, length and width in metres. */
export interface AirRunway { a: string; b: string; p: [number, number, number, number]; h: number; l: number; w: number }
/** Observation station near an airport: [id, name, distance km, height m]. */
export type AirStation = [string, string, number, number];
export interface AirPlace { iata: string; icao: string; name: string; cc: 'DE' | 'AT' | 'CH'; big: boolean; la: number; lo: number; el: number; rw: AirRunway[]; st: AirStation[] }

/** vis visibility km · cb cloud base above the AIRPORT m · n cloud cover % · p sea-level pressure hPa · ww weather code of the DWD */
export const AIR_VARS = ['vis', 'cb', 'n', 'p', 'ww'] as const;
export type AirVar = (typeof AIR_VARS)[number];
export const AIR_HOURS = 25;
/** Hourly reports appear about 40 min after the hour: older than this ⇒ "keine Daten". */
export const AIR_OBS_DEAD_MS = 2.75 * HOUR;
export const AIR_METAR_DEAD_MS = 2 * HOUR;
export const AIR_FLIGHTS_DEAD_MS = 45 * MIN;

/** `s` index into the airport's `st`, `h` newest hour (`t0`) first, one value per hour, `null` = not measured. */
export interface AirSeries { s: number; h: Array<number | null> }
export interface AirMetar { at: number; raw: string; vis: number | null; cl: Array<[string, number]>; wx: string[]; q: number | null; taf?: string }
export interface AirWeather {
  schema: 1; product: 'airport-weather'; at: number; t0: number;
  /** Last good reading per source (ms); `null` = never, `metar: null` also when it is switched off. */
  src: { dwd: number | null; metar: number | null };
  source: string;
  a: Record<string, Partial<Record<AirVar, AirSeries>> & { m?: AirMetar }>;
}

/** Wind by aircraft: [height above the airport m, direction °, knots, readings, aircraft]. */
export type AirWind = [number, number, number, number, number];
/** [time ms, lon, lat, height m, wind direction °, wind kt] */
export type AirPoint = [number, number, number, number, number | null, number | null];
/** A landing (L) or take-off (S). `f`/`t` callsign and type only for airliners, otherwise empty. */
export interface AirFlight { f: string; t: string; k: 'L' | 'S'; r: string; at: number; p: AirPoint[] }
export interface AirFlights {
  schema: 1; product: 'airport-flights'; at: number;
  /** Last good reading (ms) and time between two readings (min): the page must not call the list complete. */
  src: number | null; every: number; killed: boolean; source: string;
  a: Record<string, { w: AirWind[]; /** wind from up to 60 km around, too few aircraft at the airport itself */ wide?: 1; fl: AirFlight[] }>;
}

const obj = (j: unknown): Record<string, unknown> | null => (j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function parseAirPlaces(j: unknown): AirPlace[] | null {
  const o = obj(j), l = o?.places;
  if (o?.schema !== 1 || o.product !== 'airport-places' || !Array.isArray(l) || !l.length) return null;
  const ok = (l as AirPlace[]).every((p) => p && /^[A-Z]{3}$/.test(p.iata) && /^[A-Z]{4}$/.test(p.icao) && num(p.la) && num(p.lo) && num(p.el) && Array.isArray(p.rw) && p.rw.length > 0
    && p.rw.every((r) => r.p?.length === 4 && r.p.every(num) && num(r.h) && num(r.l)) && Array.isArray(p.st));
  return ok ? (l as AirPlace[]) : null;
}
export function parseAirWeather(j: unknown): AirWeather | null {
  const o = obj(j), a = obj(o?.a);
  if (o?.schema !== 1 || o.product !== 'airport-weather' || !num(o.at) || !num(o.t0) || !obj(o.src) || !a) return null;
  const ok = Object.values(a).every((x) => obj(x) && AIR_VARS.every((k) => { const s = (x as Record<string, AirSeries>)[k]; return s === undefined || (num(s.s) && Array.isArray(s.h) && s.h.every((v) => v === null || num(v))); }));
  return ok ? (o as unknown as AirWeather) : null;
}
export function parseAirFlights(j: unknown): AirFlights | null {
  const o = obj(j), a = obj(o?.a);
  if (o?.schema !== 1 || o.product !== 'airport-flights' || !num(o.at) || !a) return null;
  return Object.values(a).every((x) => Array.isArray(obj(x)?.w) && Array.isArray(obj(x)?.fl)) ? (o as unknown as AirFlights) : null;
}

/** The value that counts now: newest hour not older than `AIR_OBS_DEAD_MS`, with its station. */
export function airNow(w: AirWeather, place: AirPlace, k: AirVar, nowMs: number): { v: number; at: number; station: string; km: number } | null {
  const s = w.a[place.iata]?.[k], cover = w.a[place.iata]?.n;
  if (!s) return null;
  for (let i = 0; i < s.h.length; i++) {
    const at = w.t0 - i * HOUR, v = s.h[i];
    if (nowMs - at > AIR_OBS_DEAD_MS) return null;
    // A cloudless hour has no base: never show the base of an earlier hour instead.
    if (k === 'cb' && v === null && cover && cover.s === s.s && cover.h[i] != null) return null;
    if (v !== null) { const st = place.st[s.s]; return st ? { v, at, station: st[1], km: st[2] } : null; }
  }
  return null;
}

/** DWD "Zuordnung Code present_weather" of `weather_reports/poi`. */
export const AIR_WW: readonly string[] = ['', 'wolkenlos', 'heiter', 'bewölkt', 'bedeckt', 'Nebel', 'gefrierender Nebel', 'leichter Regen', 'Regen', 'kräftiger Regen', 'gefrierender Regen',
  'kräftiger gefrierender Regen', 'Schneeregen', 'kräftiger Schneeregen', 'leichter Schneefall', 'Schneefall', 'kräftiger Schneefall', 'Eiskörner', 'Regenschauer', 'kräftiger Regenschauer',
  'Schneeregenschauer', 'kräftiger Schneeregenschauer', 'Schneeschauer', 'kräftiger Schneeschauer', 'Graupelschauer', 'kräftiger Graupelschauer', 'Gewitter ohne Niederschlag', 'Gewitter',
  'kräftiges Gewitter', 'Gewitter mit Hagel', 'kräftiges Gewitter mit Hagel', 'Böen'];

// --- DWD station file --------------------------------------------------------------------------------------------------------

const POI: Record<AirVar, [string, number, number]> = {
  vis: ['horizontal_visibility', 0, 200], cb: ['height_of_base_of_lowest_cloud_above_station', 0, 20_000], n: ['cloud_cover_total', 0, 100],
  p: ['pressure_reduced_to_mean_sea_level', 870, 1085], ww: ['present_weather', 1, 31],
};
/** `<id>-BEOB.csv` → hour (ms) → values. A value outside its range is not a value. */
export function parsePoi(text: string): Map<number, Partial<Record<AirVar, number>>> {
  const L = text.split(/\r?\n/).filter(Boolean).map((l) => l.split(';')), out = new Map<number, Partial<Record<AirVar, number>>>();
  const col = Object.fromEntries(AIR_VARS.map((k) => [k, (L[0] ?? []).indexOf(POI[k][0])])) as Record<AirVar, number>;
  if (L[0]?.[0] !== 'surface observations' || AIR_VARS.some((k) => col[k] < 0)) throw new Error('not a DWD station file');
  // Visibility comes in km, everything else as it is used here: a changed unit must not pass.
  const unit = L.find((r) => r[1] === 'Unit');
  if (unit?.[col.vis] !== 'km' || unit[col.cb] !== 'm' || unit[col.p] !== 'hPa') throw new Error('units changed');
  for (const r of L) {
    const d = /^(\d\d)\.(\d\d)\.(\d\d)$/.exec(r[0]), t = /^(\d\d):(\d\d)$/.exec(r[1] ?? '');
    if (!d || !t) continue;
    const v: Partial<Record<AirVar, number>> = {};
    for (const k of AIR_VARS) {
      const s = (r[col[k]] ?? '').trim();
      if (!/^-?\d+(,\d+)?$/.test(s)) continue;
      const x = Number(s.replace(',', '.'));
      if (x >= POI[k][1] && x <= POI[k][2]) v[k] = x;
    }
    // Rain or snow out of a cloudless sky: the cloud sensor is wrong, not the sky clear.
    if (v.n === 0 && v.ww !== undefined && v.ww >= 7 && v.ww <= 30) delete v.n;
    out.set(Date.UTC(2000 + +d[3], +d[2] - 1, +d[1], +t[1], +t[2]), v);
  }
  return out;
}

/** Nearest station per value that has one now; the whole series comes from that one station. */
export function weatherOf(place: AirPlace, byStation: Map<string, Map<number, Partial<Record<AirVar, number>>>>, t0: number, nowMs: number): Partial<Record<AirVar, AirSeries>> {
  const out: Partial<Record<AirVar, AirSeries>> = {};
  for (const k of AIR_VARS) for (let s = 0; s < place.st.length; s++) {
    const m = byStation.get(place.st[s][0]);
    if (!m) continue;
    const up = k === 'cb' ? place.st[s][3] - place.el : 0;
    const h = Array.from({ length: AIR_HOURS }, (_, i) => { const v = m.get(t0 - i * HOUR)?.[k]; return v === undefined ? null : Math.max(0, Math.round((v + up) * 10) / 10); });
    // No cloud has no base: the cover of the same station decides whether the station reports clouds at all.
    const reports = (i: number): boolean => h[i] !== null || (k === 'cb' && m.get(t0 - i * HOUR)?.n === 0);
    if (h.some((_, i) => nowMs - (t0 - i * HOUR) <= AIR_OBS_DEAD_MS && reports(i))) { out[k] = { s, h }; break; }
  }
  return out;
}

// --- METAR (only when switched on) ---------------------------------------------------------------------------------------------

/** One METAR as plain text → the few values the page shows. Trend and remarks are cut off first. */
export function parseMetar(raw: string, nowMs: number): AirMetar | null {
  const head = /^(?:METAR |SPECI )?(?:COR )?([A-Z]{4}) (\d\d)(\d\d)(\d\d)Z /.exec(raw);
  if (!head || / NIL\b/.test(raw)) return null;
  const n = new Date(nowMs), of = (back: number): number => Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - back, +head[2], +head[3], +head[4]);
  const at = [0, 1].map(of).find((t) => t <= nowMs + 30 * MIN && new Date(t).getUTCDate() === +head[2]);
  if (at === undefined) return null;
  const body = raw.slice(head[0].length).split(/ (?:TEMPO|BECMG|NOSIG|RMK)\b/)[0].split(/\s+/);
  const cavok = body.includes('CAVOK'), v = body.find((w) => /^\d{4}(NDV)?$/.test(w)), q = body.map((w) => /^Q(\d{4})$/.exec(w)?.[1]).find(Boolean);
  const cl = body.map((w) => /^(FEW|SCT|BKN|OVC|VV)(\d{3})/.exec(w)).filter((m) => m !== null).map((m): [string, number] => [m[1], Math.round(+m[2] * 30.48)]);
  const wx = body.filter((w) => /^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*$/.test(w) && w.length > 1);
  return { at, raw, vis: cavok || v?.startsWith('9999') ? 10 : v ? +v.slice(0, 4) / 1000 : null, cl, wx, q: q ? +q : null };
}

// --- aircraft -----------------------------------------------------------------------------------------------------------------

/** One aircraft of an adsb.lol answer, as far as it is used. */
export interface AcIn { hex?: string; flight?: string; t?: string; alt_baro?: number | 'ground'; track?: number; baro_rate?: number; roll?: number; wd?: number; ws?: number; lat?: number; lon?: number; seen_pos?: number }
/** A wind reading: [time, height, direction, knots, aircraft number, 1 = within 28 km]. Kept for an hour. */
export type AirSample = [number, number, number, number, number, 0 | 1];

const AIRLINER = /^(A2[01]N|A3\d\d|A3\dK|A35K|A19N|A18N|BCS\d|B7\w\w|B3\w\w|E1[79]\w|E2[79]\w|E75\w|CRJ\w|AT[47]\w|DH8\w|MD\d\w|SB20|F100|RJ\w+)$/;
/** Callsign and type only of scheduled and cargo airliners: a private aircraft is a person's movement. */
export function publicFlight(a: AcIn): { f: string; t: string } {
  const f = (a.flight ?? '').trim(), t = a.t ?? '';
  return AIRLINER.test(t) && /^[A-Z]{3}\d[A-Z0-9]*$/.test(f) ? { f, t } : { f: '', t: '' };
}

const RAD = Math.PI / 180;
export interface AirFrame { place: AirPlace; kx: number; ends: Array<{ n: string; x: number; y: number; ux: number; uy: number; len: number }> }
export function frameOf(place: AirPlace): AirFrame {
  const kx = 111_320 * Math.cos(place.la * RAD), ends: AirFrame['ends'] = [];
  for (const r of place.rw) {
    const x0 = (r.p[0] - place.lo) * kx, y0 = (r.p[1] - place.la) * 111_320, x1 = (r.p[2] - place.lo) * kx, y1 = (r.p[3] - place.la) * 111_320, len = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    ends.push({ n: r.a, x: x0, y: y0, ux, uy, len }, { n: r.b, x: x1, y: y1, ux: -ux, uy: -uy, len });
  }
  return { place, kx, ends };
}
/** Pressure altitude (ft, 1013.25) → metres above the airport with the sea-level pressure there. */
export const heightAbove = (altFt: number, qnh: number, el: number): number => (altFt + (qnh - 1013.25) * 27.3) * 0.3048 - el;

/** Is this aircraft landing or taking off here? Smallest distance from the runway's axis wins; `null` = passing by. */
export function runwayUse(f: AirFrame, a: AcIn, h: number): { k: 'L' | 'S'; r: string; c: number } | null {
  if (!num(a.lat) || !num(a.lon) || !num(a.track)) return null;
  const X = (a.lon - f.place.lo) * f.kx, Y = (a.lat - f.place.la) * 111_320, vr = a.baro_rate ?? 0;
  let best: { k: 'L' | 'S'; r: string; c: number } | null = null;
  for (const e of f.ends) {
    const al = (X - e.x) * e.ux + (Y - e.y) * e.uy, xt = Math.abs((X - e.x) * e.uy - (Y - e.y) * e.ux);
    const hd = Math.atan2(e.ux, e.uy) / RAD, dt = Math.abs(((a.track - hd + 540) % 360 + 360) % 360 - 180);
    if (dt >= 14) continue;
    let c: number, k: 'L' | 'S';
    if (al < 600 && al > -24_000 && xt < 250 + 0.035 * Math.max(0, -al) && vr < 250 && h < Math.max(0, -al) * 0.0875 + 320) { k = 'L'; c = xt / (1 + Math.max(0, -al) / 4000); }
    else if (al > 500 && al < e.len + 12_000 && xt < 150 + 0.06 * Math.max(0, al - e.len * 0.5) && vr > 400 && h < al * 0.22 + 150) { k = 'S'; c = xt / (1 + al / 4000); }
    else continue;
    if (!best || c < best.c) best = { k, r: e.n, c };
  }
  return best;
}

const median = (l: number[]): number => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const WIDE_FROM = 1050;
const LAYERS: Array<[number, number]> = [[60, 225], [225, 375], [375, 525], [525, 700], [700, 1050], [1050, 1500], [1500, 2100], [2100, 3000]];
/** Median wind per height layer (as a vector). One aircraft alone is a reading, not a layer: at least two, near the ground one. */
export function windLayers(samples: readonly AirSample[]): { w: AirWind[]; wide: boolean } {
  const near = samples.filter((s) => s[5] === 1), few = new Set(near.filter((s) => s[1] < 1500).map((s) => s[4])).size < 3;
  // Wind from up to 60 km around only from 1050 m up: lower down it belongs to another valley.
  const use = few ? samples.filter((s) => s[5] === 1 || s[1] >= WIDE_FROM) : near, w: AirWind[] = [];
  for (const [lo, hi] of LAYERS) {
    const g = use.filter((s) => s[1] >= lo && s[1] < hi), ac = new Set(g.map((s) => s[4])).size;
    if (!g.length || (ac < 2 && lo >= 375)) continue;
    const u = median(g.map((s) => -s[3] * Math.sin(s[2] * RAD))), v = median(g.map((s) => -s[3] * Math.cos(s[2] * RAD)));
    w.push([Math.round(median(g.map((s) => s[1]))), (Math.round(Math.atan2(-u, -v) / RAD) + 360) % 360, Math.round(Math.hypot(u, v) * 10) / 10, g.length, ac]);
  }
  return { w, wide: few && w.some((l) => l[0] >= WIDE_FROM) && use.length > near.length };
}

/**
 * Minutes between two readings so that a day stays below the quota: one reading asks `calls` times, at night (23–05 h, hardly any
 * flights) it is done three times as rarely. Never under a minute.
 */
export function adsbEvery(quotaPerDay: number, calls: number): { day: number; night: number } {
  const rounds = (quotaPerDay * 0.96) / calls, day = Math.max(1, (18 * 60 + (6 * 60) / 3) / rounds);
  return { day, night: day * 3 };
}
