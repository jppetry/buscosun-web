/**
 * Airport weather — one airport put together from the published files: our own `airport/v1` (visibility, cloud, pressure, reports, flights)
 * and the measured values every other page uses (`obs/v1`). Pure. Each value keeps where and when it was measured; nothing is filled in.
 */
import { AIR_FLIGHTS_DEAD_MS, AIR_METAR_DEAD_MS, airNow, type AirFlight, type AirFlights, type AirPlace, type AirWeather, type AirWind } from './airportContract';
import { metarExtra } from './apReport';
import { centreOf, cityOf, endsOf, judge, sunHeight, useOf, wxOfCode, type End, type Now, type Use, type Verdict } from './apWeather';
import type { ObsLatestEntry, ObsStation, ObsStore } from '../sources/obsStore';

const MIN = 60_000, H = 3_600_000, MS_KT = 1.943844;
/** A station this close, and not much higher or lower, stands for the airport. */
const NEAR_KM = 8, NEAR_M = 150, RAIN_KM = 15, OBS_MAX_MS = 90 * MIN;
/** Flights of this span say which runways are in use. */
export const USE_MS = 90 * MIN;

/** Where a value comes from: name of the station, distance, time; `km: 0` = the airport itself. */
export interface From { name: string; km: number; at: number }
export type FromKey = 'wind' | 'temp' | 'vis' | 'cloud' | 'press' | 'wx' | 'rain' | 'snow';
export interface Ap {
  p: AirPlace; id: string; city: string; lo: number; la: number; ends: End[];
  now: Now; from: Partial<Record<FromKey, From>>; /** cloud base is the lowest cloud of a sensor, not a closed layer */ lowest: boolean;
  raw: string | null; taf: string | null;
  /** measured rain: last hour and last 24 hours, mm */ rain: { h1: number | null; h24: number | null } | null; snowCm: number | null;
  use: Use; flights: AirFlight[]; /** `null` = no flight data */ wind: AirWind[] | null; wide: boolean;
  /** station with a measured series of wind and temperature */ series: { wind: string | null; temp: string | null };
  v: Verdict;
}

const ts = (s: string | undefined): number => (s ? Date.parse(s) : NaN);
const km = (la: number, lo: number, s: ObsStation): number => Math.hypot((s.lon - lo) * 111.32 * Math.cos((la * Math.PI) / 180), (s.lat - la) * 110.57);
/** Values of a station with their own times, not older than 90 minutes. */
function valuesOf(e: ObsLatestEntry | undefined, now: number): Record<string, [number, number]> {
  const o: Record<string, [number, number]> = {};
  if (!e) return o;
  for (const [k, v] of Object.entries(e.v ?? {})) o[k] = [v, ts(e.t)];
  for (const [k, z] of Object.entries(e.older ?? {})) o[k] ??= [z.v, ts(z.t)];
  for (const k of Object.keys(o)) if (!(now - o[k][1] < OBS_MAX_MS)) delete o[k];
  return o;
}
const dewOf = (t: number, rh: number): number => { const g = Math.log(Math.max(1, rh) / 100) + (17.62 * t) / (243.12 + t); return (243.12 * g) / (17.62 - g); };
const rhOf = (t: number, td: number): number => 100 * Math.exp((17.62 * td) / (243.12 + td) - (17.62 * t) / (243.12 + t));

export function buildAp(p: AirPlace, wx: AirWeather | null, fl: AirFlights | null, obs: ObsStore | null, now: number): Ap {
  const [lo, la] = centreOf(p), from: Ap['from'] = {}, rec = wx?.a[p.iata];
  const near = obs ? obs.catalog.stations.filter((s) => Math.abs(s.lat - la) < 0.2 && Math.abs(s.lon - lo) < 0.3).map((s) => ({ s, d: km(la, lo, s) })).filter((x) => x.d < RAIN_KM).sort((a, b) => a.d - b.d) : [];
  const vals = new Map(near.map((x) => [x.s.id, valuesOf(obs!.latest.stations[x.s.id], now)]));
  const find = (keys: string[], max = NEAR_KM) => { for (const x of near) { const v = vals.get(x.s.id)!; if (x.d <= max && Math.abs(x.s.elev - p.el) <= NEAR_M && keys.every((k) => v[k])) return { ...x, v }; } return null; };
  const src = (x: { s: ObsStation; d: number }, at: number): From => ({ name: x.s.name, km: x.d, at });

  const m = rec?.m && now - rec.m.at <= AIR_METAR_DEAD_MS ? rec.m : null, ex = m ? metarExtra(m.raw) : null, own = (at: number): From => ({ name: p.icao, km: 0, at });
  const N: Now = { at: now, t: null, td: null, rh: null, ff: null, dd: null, g: null, vis: null, visMore: false, cl: [], base: null, sky: false, blind: false, wx: [], rvr: ex?.rvr ?? [], q: null, night: sunHeight(la, lo, now) < -1 };

  const w = find(['ff', 'dd']), t = find(['t']);
  if (w) {
    const ff = w.v.ff[0], fx = w.v.fx?.[0]; N.ff = ff * MS_KT; N.dd = ff > 0.3 ? w.v.dd[0] : null; N.g = fx != null && (fx - ff) * MS_KT >= 8 ? fx * MS_KT : null; from.wind = src(w, w.v.ff[1]);
  } else if (m && ex?.wind) { N.ff = ex.wind.ff; N.dd = ex.wind.dd; N.g = ex.wind.g; from.wind = own(m.at); }
  if (t) { N.t = t.v.t[0]; N.rh = t.v.rh?.[0] ?? null; N.td = t.v.td?.[0] ?? (N.rh != null ? dewOf(N.t, N.rh) : null); from.temp = src(t, t.v.t[1]); }
  else if (m && ex?.t != null) { N.t = ex.t; N.td = ex.td; from.temp = own(m.at); }
  if (N.rh == null && N.t != null && N.td != null) N.rh = Math.min(100, rhOf(N.t, N.td));

  const get = (k: 'vis' | 'cb' | 'n' | 'p' | 'ww') => (wx ? airNow(wx, p, k, now) : null), dwd = (x: NonNullable<ReturnType<typeof get>>): From => ({ name: x.station, km: x.km, at: x.at });
  const dv = get('vis');
  if (m?.vis != null) {
    N.vis = m.vis * 1000; N.visMore = m.vis >= 10; from.vis = own(m.at);
    // A report ends at 10 km; the sensor beside the airport sees further.
    if (N.visMore && dv && dv.km <= 10 && dv.v > 10) { N.vis = dv.v * 1000; N.visMore = false; from.vis = dwd(dv); }
  } else if (dv) { N.vis = dv.v * 1000; from.vis = dwd(dv); }
  let lowest = false;
  if (m) { N.cl = m.cl.filter((c) => c[0] !== 'VV'); N.blind = ex!.blind; N.sky = !/\/{6}/.test(m.raw) || m.cl.length > 0; from.cloud = own(m.at); } else {
    const n = get('n'), cb = get('cb');
    if (n) {
      N.sky = true; from.cloud = dwd(n);
      if (cb && n.v > 5) { N.cl = [[n.v >= 95 ? 'OVC' : n.v >= 60 ? 'BKN' : n.v >= 35 ? 'SCT' : 'FEW', cb.v]]; lowest = true; from.cloud = dwd(cb); } else if (n.v > 5) N.sky = false;
    }
  }
  const ceil = N.cl.filter((c) => /BKN|OVC/.test(c[0])).map((c) => c[1]); N.base = ceil.length ? Math.min(...ceil) : null;
  const ww = get('ww');
  if (m) { N.wx = m.wx.filter((x) => !x.startsWith('VC') && !/^(BR|HZ|FU)$/.test(x)); from.wx = own(m.at); } else if (ww) { N.wx = wxOfCode(ww.v); from.wx = dwd(ww); }
  const pr = get('p');
  if (m?.q) { N.q = m.q; from.press = own(m.at); } else if (pr) { N.q = pr.v; from.press = dwd(pr); }

  let rain: Ap['rain'] = null, snowCm: number | null = null;
  for (const x of near) { const e = obs!.latest.stations[x.s.id]; if (e?.rr24h?.complete && now - ts(e.t) < 2 * H) { rain = { h1: e.rr1h?.complete ? e.rr1h.mm : null, h24: e.rr24h.mm }; from.rain = src(x, ts(e.t)); break; } }
  for (const x of near) { const s = vals.get(x.s.id)!.snow; if (s && s[0] >= 0 && Math.abs(x.s.elev - p.el) < NEAR_M) { snowCm = s[0]; from.snow = src(x, s[1]); break; } }

  const live = fl && !fl.killed && fl.src != null && now - fl.src <= AIR_FLIGHTS_DEAD_MS ? fl.a[p.iata] : null, flights = [...(live?.fl ?? [])].sort((a, b) => b.at - a.at), use = useOf(flights, now - USE_MS);
  return {
    p, id: p.iata.toLowerCase(), city: cityOf(p), lo, la, ends: endsOf(p), now: N, from, lowest, raw: m?.raw ?? null, taf: m?.taf ?? null, rain, snowCm, use, flights, wind: live ? live.w : null, wide: !!live?.wide,
    series: { wind: w?.s.id ?? null, temp: t?.s.id ?? null }, v: judge(p, N, use),
  };
}
/** Rough first, then by wind. */
export const rankAps = (A: readonly Ap[]): Ap[] => [...A].sort((a, b) => b.v.l - a.v.l || b.v.s - a.v.s);
