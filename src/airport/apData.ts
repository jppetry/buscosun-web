/**
 * Airport weather — loading. Start: runways, station values, flights and the measured values of all airports (four files). An open
 * airport adds the forecast (buscosun Fusion), the height profile, the balloon and the official warnings, each on its own; what cannot be
 * read says so on the page. Everything is read again while the page is seen.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { WarningIn } from '../dashboard/model/types';
import type { HdStack } from '../nowcast/hd/hdStack';
import { DATA_BASE } from '../sources/dataBase';
import { loadObsStore, type ObsStore } from '../sources/obsStore';
import { AIR_DIR, AIR_FLIGHTS, AIR_PLACES, AIR_WEATHER, parseAirFlights, parseAirPlaces, parseAirWeather, type AirFlights, type AirPlace, type AirWeather } from './airportContract';
import { buildAp, type Ap } from './apModel';
import { rainMeta, rainStack } from './apRain';
import { KT } from './apWeather';

const MIN = 60_000, H = 3_600_000, MS_KT = 3.6 / KT;
const read = async <T,>(file: string, parse: (j: unknown) => T | null): Promise<T | null> => {
  try { const r = await fetch(`${DATA_BASE}/${AIR_DIR}/${file}`, { signal: AbortSignal.timeout(15_000) }); return r.ok ? parse(await r.json()) : null; } catch { return null; }
};
/** Runs `job` now and then every `every` ms while the page is seen, and when it is seen again after a break. */
function useEvery(job: (() => void) | null, every: number, key: string): void {
  const run = useRef(job); run.current = job;
  useEffect(() => {
    if (!run.current) return;
    let last = 0;
    const go = () => { if (!document.hidden && Date.now() - last >= every - 1000) { last = Date.now(); run.current?.(); } };
    go(); const t = window.setInterval(go, Math.min(every, MIN)); document.addEventListener('visibilitychange', go);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', go); };
  }, [every, key]);
}

export interface AirData { state: 'loading' | 'ready' | 'failed'; aps: Ap[]; now: number; flightsAt: number | null; flightsOff: boolean; retry: () => void }
export function useAirports(): AirData {
  const [places, setPlaces] = useState<AirPlace[] | null>(null), [wx, setWx] = useState<AirWeather | null>(null), [fl, setFl] = useState<AirFlights | null>(null), [obs, setObs] = useState<ObsStore | null>(null);
  const [now, setNow] = useState(() => Date.now()), [asked, setAsked] = useState(false), [round, setRound] = useState(0);
  useEffect(() => { let on = true; if (!places) void read(AIR_PLACES, parseAirPlaces).then((p) => { if (on) { setPlaces(p); setAsked(true); } }); return () => { on = false; }; }, [places, round]);
  useEvery(() => {
    const keep = <T,>(set: (v: T) => void) => (v: T | null) => { if (v) set(v); };   // a failed reading keeps the former one; its age decides
    void read(AIR_WEATHER, parseAirWeather).then(keep(setWx)); void read(AIR_FLIGHTS, parseAirFlights).then(keep(setFl)); void loadObsStore().then(setObs, () => undefined); setNow(Date.now());
  }, 2 * MIN, String(round));
  useEffect(() => { setNow(Date.now()); }, [wx, fl, obs]);
  const aps = useMemo(() => (places ?? []).map((p) => buildAp(p, wx, fl, obs, now)), [places, wx, fl, obs, now]);
  return { state: places ? (wx || obs ? 'ready' : 'loading') : asked ? 'failed' : 'loading', aps, now, flightsAt: fl?.src ?? null, flightsOff: !!fl && (fl.killed || fl.src == null), retry: () => { setAsked(false); setRound((n) => n + 1); } };
}

/** Radar pictures: none, the newest, or all of them. `null` = loading, `false` = not there. */
export function useRain(want: 'none' | 'now' | 'all'): { stack: HdStack | null | false; full: boolean } {
  const [s, set] = useState<{ stack: HdStack | null | false; full: boolean }>({ stack: null, full: false });
  useEvery(want === 'none' ? null : () => {
    void (async () => {
      const m = await rainMeta(); if (!m) { set((o) => (o.stack && Date.now() - o.stack.now < 45 * MIN ? o : { stack: false, full: false })); return; }
      const first = await rainStack(m, false); if (first) set((o) => (o.full && want === 'all' ? o : { stack: first, full: false }));
      if (want !== 'all') { if (!first) set({ stack: false, full: false }); return; }
      const all = await rainStack(m, true); set(all ? { stack: all, full: true } : { stack: first ?? false, full: false });
    })();
  }, 5 * MIN, want);
  return s;
}

/** One hour of the forecast. Wind in knots. */
export interface FcHour { at: number; t: number | null; sig: number | null; ff: number | null; dd: number | null; g: number | null; rr: number | null; snow: number; p: number | null; lo: number | null; mi: number | null; hi: number | null; n: number | null; sl: number | null }
/** One height: [m above the airport's model ground, °C, dew point °C, wind kt, direction °] */
export type Level = [number, number, number, number, number];
export interface Profile { at: number; /** zero-degree height above ground, `null` = frost from the ground up */ zero: number | null; l: Level[] }
export interface Balloon { name: string; at: number; km: number; l: Array<[number, number]> }
export type Part<T> = T | 'loading' | 'none';
export interface Detail { fc: Part<FcHour[]>; fusion: string | null; prof: Part<Profile[]>; balloon: Part<Balloon>; warn: Part<{ items: WarningIn[] }>; cells: Part<{ state: string; text: string | null }> }
const EMPTY: Detail = { fc: 'loading', fusion: null, prof: 'loading', balloon: 'loading', warn: 'loading', cells: 'loading' };
export const ready = <T,>(p: Part<T>): T | null => (p === 'loading' || p === 'none' ? null : (p as T));

const HEIGHTS = [10, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000];
async function profiles(a: Ap, signal: AbortSignal): Promise<Profile[]> {
  const { fetchAtmoSoundingAtPoint } = await import('../atmosphere/atmoSounding');
  const got = await Promise.all([0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => fetchAtmoSoundingAtPoint(a.la, a.lo, a.p.el, h, signal).catch(() => null)));
  return got.filter((s) => s !== null).map((s) => {
    const L = s.levels.map((l) => [l.heightM - s.surfaceM, l.tempC, l.dewC, l.windU, l.windV]).sort((x, y) => x[0] - y[0]);
    const at = (z: number): number[] | null => { const i = L.findIndex((l) => l[0] >= z); if (i < 0) return null; if (!i) return L[0]; const A = L[i - 1], B = L[i], f = (z - A[0]) / (B[0] - A[0]); return A.map((v, k) => v + (B[k] - v) * f); };
    let zero: number | null = null;
    for (let i = L.length - 1; i > 0; i--) if (L[i][1] <= 0 && L[i - 1][1] > 0) { zero = L[i - 1][0] + ((L[i][0] - L[i - 1][0]) * L[i - 1][1]) / (L[i - 1][1] - L[i][1]); break; }
    return { at: +s.validAt, zero, l: HEIGHTS.flatMap((z): Level[] => { const l = at(z); return l ? [[z, l[1], l[2], Math.hypot(l[3], l[4]) * MS_KT, ((Math.atan2(-l[3], -l[4]) * 180) / Math.PI + 360) % 360]] : []; }) };
  });
}
export function useDetail(a: Ap | null): Detail {
  const [got, set] = useState<{ id: string; d: Detail }>({ id: '', d: EMPTY }), id = a?.id ?? '', stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), [id]);
  useEvery(a ? () => {
    stop.current?.abort(); const ac = stop.current = new AbortController(), { signal } = ac, place = { name: a.city, lat: a.la, lon: a.lo, country: a.p.cc };
    const put = (d: Partial<Detail>) => { if (!signal.aborted) set((o) => ({ id, d: { ...(o.id === id ? o.d : EMPTY), ...d } })); };
    /** A part that was read before stays when reading it again fails. */
    const lost = (k: keyof Detail) => () => { if (!signal.aborted) set((o) => { const d = o.id === id ? o.d : EMPTY; return { id, d: d[k] === 'loading' ? { ...d, [k]: 'none' } : d }; }); };
    void (async () => {
      const [{ getFusionForecast }, { FUSION_NAME }] = await Promise.all([import('../pointForecast/fusionForecast'), import('../pointForecast/fusion/fusionRelease')]);
      type Fc = Awaited<ReturnType<typeof getFusionForecast>>;
      const take = (fc: Fc) => put({ fusion: fc.cube ? FUSION_NAME : 'Punktvorhersage von buscosun', fc: fc.hours.map((h): FcHour => {
        const f = h.fusion, dry = (f?.precipitation?.dist as { pDry?: number } | undefined)?.pDry, sn = f?.pSnow as { value?: number } | number | null | undefined, k = (v: number | null) => (v == null ? null : v * MS_KT);
        return { at: +h.timestamp, t: h.temperature, sig: (f?.temperature?.dist as { sigma?: number } | undefined)?.sigma ?? null, ff: k(h.windSpeed), dd: h.windDirection, g: k(h.gustSpeed), rr: h.precipitation, snow: (typeof sn === 'number' ? sn : sn?.value) ?? 0, p: dry == null ? null : 1 - dry,
          lo: h.cloudCoverLow, mi: h.cloudCoverMid, hi: h.cloudCoverHigh, n: h.cloudCoverTotal, sl: h.snowLineM };
      }) });
      take(await getFusionForecast({ lat: a.la, lng: a.lo, country: a.p.cc, hours: 168, distribution: true, signal, onUpdate: take }, 'section'));
    })().catch(lost('fc'));
    void profiles(a, signal).then((p) => (p.length ? put({ prof: p }) : lost('prof')())).catch(lost('prof'));
    void import('../atmosphere/radiosonde').then((m) => m.fetchMeasuredAtPoint(a.la, a.lo, signal)).then(({ sounding: s }) => (s ? put({ balloon: { name: s.name, at: s.launchMs, km: s.distanceKm, l: s.levels.flatMap((l): Array<[number, number]> => (l.tC == null || l.zM > a.p.el + 5200 ? [] : [[l.zM - a.p.el, l.tC]])).filter((l, i, L) => !i || Math.floor(l[0] / 150) !== Math.floor(L[i - 1][0] / 150)) } }) : lost('balloon')())).catch(lost('balloon'));
    void import('../dashboard/data/extras').then((x) => {
      void x.loadWarnings(place, Date.now(), signal).then((w) => (w.state === 'ok' ? put({ warn: { items: [...w.items].sort((p, q) => q.severityRank - p.severityRank || (p.onsetMs ?? 0) - (q.onsetMs ?? 0)) } }) : lost('warn')())).catch(lost('warn'));
      void x.loadCells(place, signal).then((c) => put({ cells: c })).catch(lost('cells'));
    }, () => { lost('warn')(); lost('cells')(); });
  } : null, 10 * MIN, id);
  return got.id === id ? got.d : EMPTY;
}

/** The last twelve hours of the station, every 30 minutes, newest last. The file is large, so it is read only when the picture comes into view. */
export interface Past { at: number[]; t: Array<number | null> | null; ff: Array<number | null> | null; fx: Array<number | null> | null }
const NET: Record<AirPlace['cc'], string> = { DE: 'dwd10', AT: 'tawes', CH: 'smn' };
const files = new Map<string, { at: number; p: Promise<{ t0: number; stations: Record<string, Record<string, Array<number | null>>> } | null> }>();
export async function loadPast(a: Ap, now: number): Promise<Past | null> {
  const net = NET[a.p.cc]; let f = files.get(net);
  if (!f || now - f.at > 15 * MIN) {
    f = { at: now, p: fetch(`${DATA_BASE}/obs/v1/series/${net}.json`).then(async (r) => { if (!r.ok) return null; const j = await r.json() as { t0?: string; stations?: Record<string, Record<string, Array<number | null>>> }; const t0 = Date.parse(j.t0 ?? ''); return j.stations && Number.isFinite(t0) ? { t0, stations: j.stations } : null; }).catch(() => null) };
    files.set(net, f); void f.p.then((d) => { if (!d) files.delete(net); });
  }
  const d = await f.p; if (!d) return null;
  const at = Array.from({ length: 25 }, (_, i) => now - (24 - i) * 30 * MIN);
  const row = (id: string | null, k: string, mul: number) => {
    const v = id ? d.stations[id]?.[k] : null; if (!v) return null;
    const o = at.map((t) => { const j = Math.round((t - d.t0) / (10 * MIN)), c = v.slice(Math.max(0, j - 1), j + 2).filter((x): x is number => x != null); return c.length && j < v.length + 3 ? c[c.length >> 1] * mul : null; });
    return o.filter((x) => x != null).length > 12 ? o : null;
  };
  const p = { at, t: row(a.series.temp, 't', 1), ff: row(a.series.wind, 'ff', MS_KT), fx: row(a.series.wind, 'fx', MS_KT) };
  return p.t || p.ff ? p : null;
}

/** Days out of the hours: lowest and highest temperature, rain, strongest gust, cloud by day. */
export interface FcDay { at: number; lo: number; hi: number; rr: number; g: number | null; n: number; snow: number }
export function daysOf(h: readonly FcHour[], now: number, key: (ms: number) => string, hour: (ms: number) => number): FcDay[] {
  const G = new Map<string, FcHour[]>(); for (const x of h) { const k = key(x.at); G.set(k, [...(G.get(k) ?? []), x]); }
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0), out: FcDay[] = [];
  for (const [k, g] of G) {
    const t = g.flatMap((x) => (x.t == null ? [] : [x.t])), today = k === key(now);
    if (t.length < (today ? 1 : 18)) continue;
    const day = g.filter((x) => hour(x.at) >= 8 && hour(x.at) <= 17), gu = g.flatMap((x) => (x.g == null ? [] : [x.g]));
    out.push({ at: g[0].at + (today ? 0 : 12 * H), lo: Math.min(...t), hi: Math.max(...t), rr: g.reduce((s, x) => s + (x.rr ?? 0), 0), g: gu.length ? Math.max(...gu) : null, n: mean((day.length ? day : g).map((x) => x.n ?? 0)), snow: mean(g.filter((x) => (x.rr ?? 0) > 0.05).map((x) => x.snow)) });
  }
  return out.slice(0, 7);
}
