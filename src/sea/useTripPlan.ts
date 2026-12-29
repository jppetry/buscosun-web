/**
 * SN (`audit/seewetter-neu.md`) — loads what the trip page works with: buscosun Fusion at points along the route, and
 * the wave and current field of every forecast hour, of which only the values along the route are kept. The hours of the
 * chosen departure come first, three at a time; a value that is not there stays "keine Daten".
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { SEA_MODELS } from './seaContract';
import type { SeaCurrentDoc } from './seaCurrent';
import type { SeaReadoutHour } from './SeaReadout';
import type { PlanPos } from './seaPlanner';
import { nearestSample, tripSamples, type TripCur, type TripRoute, type TripSample, type TripWave } from './seaTrip';
import { currentAt, loadTripHour, loadTripWind, sampleKey, tripFieldStep, waveAt, type TripHourFields, type TripWindLoad } from './seaTripData';
import type { PlanData } from './seaTripPlan';

const H = 3_600_000, LANES = 3;
/** `set`: spacing and number of the points buscosun Fusion is asked at; points the hourly fields are read at. */
const WIND_KM = 6, WIND_MAX = 14, FIELD_MAX = 64;

export interface TripPlanIn {
  route: TripRoute | null; pin: PlanPos | null; lake: boolean; country: 'DE' | 'AT' | 'CH';
  /** The place is a catalogue spot: wind and wave are its published series. */
  spot: { hours: readonly SeaReadoutHour[]; normal: number } | null;
  run: { run: string; runMs: number } | null; curDoc: SeaCurrentDoc | null; curPrev: SeaCurrentDoc | null;
  nowHour: number; nHours: number;
  /** Hours that are read first. */
  firstMs: number; firstN: number;
}
export interface TripPlanLoad { data: PlanData; loading: boolean; wind: { done: number; of: number; none: number }; sea: { done: number; of: number } }
interface HourVals { wave: (TripWave | 'land' | null)[]; cur: (TripCur | 'land' | null)[] }

/** Is the position inside the area of the wave model? Outside it nothing is said about land or water. */
export function inWaveGrid(p: PlanPos): boolean {
  const g = SEA_MODELS.cwam.grid;
  return p.lat <= g.lat1 && p.lat >= g.lat2 && p.lon >= g.lon1 && p.lon <= g.lon2;
}
/** Water at a position by the fields of one hour: `null` = not known (nothing loaded, or outside the wave model). */
export function wetAt(f: TripHourFields | null, p: PlanPos): boolean | null {
  if (!f) return null;
  const c = currentAt(f.uv, p);
  if (c && c !== 'land') return true;
  if (!f.wave || !inWaveGrid(p)) return null;
  return waveAt(f.wave, p) !== 'land';
}

export function useTripPlan(x: TripPlanIn): TripPlanLoad {
  const pinKey = x.pin ? sampleKey(x.pin) : '';
  const dense = useMemo<TripSample[]>(() => (x.route ? tripSamples(x.route, Math.max(1, x.route.km / (FIELD_MAX - 1)), FIELD_MAX).samples : x.pin ? [{ ...x.pin, km: 0 }] : []), [x.route, pinKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const points = useMemo<TripSample[]>(() => (x.route ? tripSamples(x.route, WIND_KM, WIND_MAX).samples : x.pin && !x.spot ? [{ ...x.pin, km: 0 }] : []), [x.route, pinKey, !x.spot]); // eslint-disable-line react-hooks/exhaustive-deps

  const [wind, setWind] = useState<ReadonlyMap<string, TripWindLoad>>(new Map());
  const pointsKey = `${x.country}|${points.map(sampleKey).join('|')}`;
  useEffect(() => {
    let live = true;
    setWind((m) => new Map(points.map(sampleKey).flatMap((k) => (m.has(k) ? [[k, m.get(k)!] as const] : []))));
    for (const s of points) void loadTripWind(s, x.country).then((r) => { if (live) setWind((m) => new Map(m).set(sampleKey(s), r)); });
    return () => { live = false; };
  }, [pointsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const [sea, setSea] = useState<{ key: string; hours: ReadonlyMap<number, HourVals> }>({ key: '', hours: new Map() });
  const seaKey = x.lake || !dense.length ? '' : `${x.run?.run ?? ''}|${x.curDoc?.run ?? ''}|${x.nowHour}|${!!x.spot}|${dense.map(sampleKey).join('|')}`;
  const first = useRef({ ms: 0, n: 0 });
  first.current = { ms: x.firstMs, n: x.firstN };
  // The wave field is hourly up to 48 hours after the run, then every third hour (`tripFieldStep`); the current is hourly.
  const hours = useMemo(() => Array.from({ length: x.nHours }, (_, i) => x.nowHour + i * H), [x.nHours, x.nowHour]);
  useEffect(() => {
    if (!seaKey) return;
    const ac = new AbortController(), got = new Map<number, HourVals>();
    let timer = 0;
    const flush = () => { timer = 0; if (!ac.signal.aborted) setSea({ key: seaKey, hours: new Map(got) }); };
    const todo = new Set(hours);
    const next = (): number | undefined => {
      const { ms, n } = first.current;
      for (let k = 0; k <= n; k++) if (todo.has(ms + k * H)) return ms + k * H;
      return todo.values().next().value;
    };
    const lane = async () => {
      for (let t = next(); t != null && !ac.signal.aborted; t = next()) {
        todo.delete(t);
        // At a catalogue spot the wave is the published series: only the current is read.
        const due = !x.spot && !!x.run && tripFieldStep(x.run.runMs, t) != null;
        let f: TripHourFields | null = null;
        // A read that failed on the way (the files are shared with the map) is asked for again before the hour counts as "keine Daten".
        for (let go = 0; go < 3 && !ac.signal.aborted && (!f || (due && !f.wave)); go++) {
          if (go) await new Promise((r) => window.setTimeout(r, 400 * go));
          f = await loadTripHour({ run: x.spot ? null : x.run?.run ?? null, runMs: x.run?.runMs ?? null, curDoc: x.curDoc, curPrev: x.curPrev, hourMs: t, signal: ac.signal }).catch(() => null);
        }
        if (ac.signal.aborted) return;
        got.set(t, { wave: dense.map((s) => (inWaveGrid(s) ? waveAt(f?.wave, s) : null)), cur: dense.map((s) => currentAt(f?.uv, s)) });
        if (!timer) timer = window.setTimeout(flush, 220);
      }
    };
    void Promise.all(Array.from({ length: LANES }, lane)).then(() => { window.clearTimeout(timer); flush(); });
    return () => { ac.abort(); window.clearTimeout(timer); };
  }, [seaKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const vals = sea.key === seaKey ? sea.hours : null;
  const data = useMemo<PlanData>(() => {
    const at = <T,>(list: readonly TripSample[], km: number, get: (i: number) => T | null): T | null => { const i = nearestSample(list, km); return i < 0 ? null : get(i); };
    return {
      wind: (km, t) => at(points, km, (i) => wind.get(sampleKey(points[i]))?.series?.get(t) ?? null),
      wave: (km, t) => at(dense, km, (i) => vals?.get(t)?.wave[i] ?? null),
      cur: (km, t) => at(dense, km, (i) => vals?.get(t)?.cur[i] ?? null),
      spot: x.spot ? { normal: x.spot.normal, hourAt: (t) => x.spot!.hours[Math.round((t - x.nowHour) / H)] ?? null } : null,
      lake: x.lake,
    };
  }, [points, dense, wind, vals, x.spot, x.nowHour, x.lake]);
  const loads = points.map((s) => wind.get(sampleKey(s))), done = loads.filter(Boolean).length, seaDone = vals?.size ?? 0, seaOf = seaKey ? hours.length : 0;
  return { data, loading: done < points.length || seaDone < seaOf, wind: { done, of: points.length, none: loads.filter((l) => l && !l.series).length }, sea: { done: seaDone, of: seaOf } };
}

/** The last hour with an hourly wave field — behind it a departure on the open sea has gaps. */
export function lastHourlyWave(run: { run: string; runMs: number } | null, nowHour: number, nHours: number): number {
  let last = -1;
  for (let i = 0; run && i < nHours && tripFieldStep(run.runMs, nowHour + i * H) != null; i++) last = i;
  return last;
}
