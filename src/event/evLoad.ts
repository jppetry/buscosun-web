/**
 * Event planner — loading. One forecast of 14 days per place from buscosun Fusion, the radar on the day, the weather archive for
 * dates far off and the official warnings; all through the readers the app already has, all loaded on demand.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WarningIn } from '../dashboard/model/types';
import type { RankedStation } from '../history/meteostatSource';
import type { PointForecast } from '../pointForecast/types';
import type { PointForecastV2 } from '../pointForecast/fusion/output';
import type { Location } from '../types';
import { evRain, type EvRain } from './evRadar';
import { evStation, evUsualOf, type EvUsual } from './evUsual';
import { evWxFromHours, evWxOf, type EvWx } from './evWeather';

const H = 3_600_000, HOURS = 336, RADAR_EVERY_MS = 5 * 60_000, STALE_MS = H, WARN_AHEAD_MS = 72 * H, WARN_EVERY_MS = 10 * 60_000, USUAL_YEARS = 30;

type Job<T> = (signal: AbortSignal, emit: (v: T) => void) => Promise<T>;
/** Runs one job at a time: a new one aborts the one before, and whatever that still answers is dropped. Returns its cancel. */
export function evLatest<T>(deliver: (v: T) => void): (job: Job<T>) => () => void {
  let open: AbortController | null = null;
  return (job) => {
    open?.abort();
    const mine = open = new AbortController(), emit = (v: T) => { if (!mine.signal.aborted) deliver(v); };
    job(mine.signal, emit).then(emit, () => { /* aborted, or the job has told its failure itself */ });
    return () => mine.abort();
  };
}
function useLatest<T>(start: T): [T, (job: Job<T>) => () => void] {
  const [value, set] = useState<T>(start), run = useRef<((job: Job<T>) => () => void) | null>(null);
  run.current ??= evLatest<T>(set);
  return [value, run.current];
}
const placeKey = (p: Location | null): string => (p ? `${p.lat},${p.lon}` : '');

export interface EvWeather { state: 'loading' | 'ready' | 'failed'; wx: EvWx[]; heightM: number | null; stampMs: number | null; reload: () => void }
type Loaded = Omit<EvWeather, 'reload'> & { key: string };
const NO_WX: EvWx[] = [];

export function useEvWeather(place: Location | null): EvWeather {
  const key = placeKey(place), [got, run] = useLatest<Loaded>({ key: '', state: 'loading', wx: NO_WX, heightM: null, stampMs: null }), [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!place) return;
    // Values that are there stay until the new ones come, also when reading them again fails.
    const old = got.key === key && got.state === 'ready' ? got : null;
    return run(async (signal, emit) => {
      if (!old) emit({ key, state: 'loading', wx: NO_WX, heightM: null, stampMs: null });
      try {
        const [{ getFusionForecast }, { exceedance }] = await Promise.all([import('../pointForecast/fusionForecast'), import('../pointForecast/fusion/dist')]);
        const read = (fc: PointForecast): Loaded => {
          const v2 = (fc.cube as { v2?: PointForecastV2 } | undefined)?.v2, from = Math.floor(Date.now() / H) * H;
          return { key, state: 'ready', wx: v2 ? evWxOf(v2, from, from + HOURS * H, exceedance) : evWxFromHours(fc.hours), heightM: v2?.point.hTrue ?? (fc.query.elevation || null), stampMs: Date.now() };
        };
        const fc = await getFusionForecast({ lat: place.lat, lng: place.lon, country: place.country, hours: HOURS, signal, onUpdate: (next) => emit(read(next)) }, 'event');
        return read(fc);
      } catch { return old ?? { key, state: 'failed', wx: NO_WX, heightM: null, stampMs: null }; }
    });
  }, [key, round]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back on the page after a longer break: the forecast is read again.
  const stamp = got.stampMs;
  useEffect(() => {
    const back = () => { if (!document.hidden && stamp !== null && Date.now() - stamp > STALE_MS) reload(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [stamp, reload]);
  return got.key === key ? { ...got, reload } : { state: 'loading', wx: NO_WX, heightM: null, stampMs: null, reload };
}

/** Rain at the place now and up to two hours ahead; read every five minutes while the page is seen. */
export function useEvRain(place: Location | null, on: boolean): EvRain {
  const key = on ? placeKey(place) : '', [got, run] = useLatest<{ key: string; rain: EvRain }>({ key: '', rain: { kind: 'none' } });
  useEffect(() => {
    if (!key || !place) return;
    let cancel = () => { /* nothing yet */ };
    const look = () => {
      if (document.hidden) return;
      cancel = run(async (signal) => {
        try {
          const { createRadarNowcastSamplerNc } = await import('../nowcast/radarNowcastNc');
          return { key, rain: evRain(await createRadarNowcastSamplerNc(place.country, signal), place.lat, place.lon, Date.now()) };
        } catch { return { key, rain: { kind: 'none' } }; }
      });
    };
    look();
    const t = window.setInterval(look, RADAR_EVERY_MS);
    document.addEventListener('visibilitychange', look);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', look); cancel(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key && key ? got.rain : { kind: 'none' };
}

export interface EvUsualState { state: 'loading' | 'ready' | 'none' | 'failed'; usual: EvUsual | null; station: RankedStation | null }
/** The last 30 whole years of a station close enough to the place; "none" when there is no such station, "failed" when it could not be read. */
export function useEvUsual(place: Location | null, heightM: number | null, dateISO: string, on: boolean): EvUsualState & { reload: () => void } {
  const key = on && place && heightM !== null ? `${placeKey(place)}|${dateISO.slice(5)}` : '', [got, run] = useLatest<EvUsualState & { key: string }>({ key: '', state: 'loading', usual: null, station: null }), [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!key || !place) return;
    return run(async (signal, emit) => {
      emit({ key, state: 'loading', usual: null, station: null });
      try {
        const [{ MeteostatSource }, { makeArchive }] = await Promise.all([import('../history/meteostatSource'), import('../history/archive')]);
        const src = new MeteostatSource(), last = new Date().getFullYear() - 1, first = last - USUAL_YEARS + 1;
        const station = evStation(await src.stationsNear(place.lat, place.lon, first, last), heightM);
        if (!station) return { key, state: 'none', usual: null, station: null };
        const days = await src.fetchDailyRange(place.lat, place.lon, first, last, signal, { stationId: station.id });
        const usual = days.length ? evUsualOf(makeArchive(days), Number(dateISO.slice(5, 7)), Number(dateISO.slice(8))) : null;
        return { key, state: usual ? 'ready' : 'none', usual, station };
      } catch { return { key, state: 'failed', usual: null, station: null }; }
    });
  }, [key, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key && key ? { ...got, reload } : { state: 'loading', usual: null, station: null, reload };
}

export interface EvWarnings { items: WarningIn[]; failed: boolean }
const NO_WARNINGS: EvWarnings = { items: [], failed: false };
/** Official warnings that hold at the place during the event, word for word; read once it starts within 72 hours, then every ten minutes while the page is seen. */
export function useEvWarnings(place: Location | null, fromMs: number, toMs: number): EvWarnings {
  const now = Date.now(), key = place && fromMs - now < WARN_AHEAD_MS && toMs > now ? placeKey(place) : '', [got, run] = useLatest<EvWarnings & { key: string }>({ key: '', ...NO_WARNINGS });
  const last = useRef(got);
  last.current = got;
  useEffect(() => {
    if (!key || !place) return;
    let cancel = () => { /* nothing yet */ }, readMs = 0;
    const look = () => {
      if (document.hidden || Date.now() - readMs < WARN_EVERY_MS) return;
      readMs = Date.now();
      cancel = run(async (signal) => {
        const { loadWarnings } = await import('../dashboard/data/extras').catch(() => ({ loadWarnings: null })), w = await loadWarnings?.(place, Date.now(), signal).catch(() => null);
        if (w && w.state !== 'error') return { key, items: w.items, failed: false };
        // What was read before still stands; the page says that it could not be renewed.
        readMs = 0;
        return { key, items: last.current.key === key ? last.current.items : [], failed: true };
      });
    };
    look();
    const t = window.setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', look); cancel(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key && key ? { items: got.items.filter((w) => (w.onsetMs ?? 0) < toMs && (w.expiresMs ?? Infinity) > fromMs), failed: got.failed } : NO_WARNINGS;
}

/** The time, read again every minute while the page is seen. */
export function useEvNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNow(Date.now()); }, t = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return now;
}
