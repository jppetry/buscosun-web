/** Weather archive — loads the daily values of a place's station; the years that are in already can be shown while the rest comes. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { makeArchive, type Archive, type YearValue } from './archive';
import { defaultHistorySource, type StationInfo } from './historySource';
import type { DailyRecord } from './historyModel';
import type { HistoryLocation } from './historyState';

export type ArchiveState =
  | { status: 'idle' }
  | { status: 'loading'; done: number; total: number; temp: YearValue[] }
  | { status: 'error' }
  | { status: 'ready'; a: Archive; station: StationInfo | null; missing: number[] };

/** The station file holds forecast days for today and the days after; only finished days belong into an archive. */
const finished = (days: readonly DailyRecord[]) => {
  const t = new Date(), iso = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  return days.filter((d) => d.dateISO < iso);
};

export async function loadArchive(loc: HistoryLocation, stationId: string | null, signal: AbortSignal, onYear?: (done: number, total: number, days: DailyRecord[]) => void) {
  let station: StationInfo | null = null, missing: number[] = [];
  const raw = finished(await defaultHistorySource.fetchDailyRange(loc.lat, loc.lon, defaultHistorySource.minYear, new Date().getFullYear(), signal, {
    stationId, onYear, onStation: (s) => { station = s; }, onMissing: (y) => { missing = y; },
  }));
  if (!raw.some((d) => d.tMaxC != null)) throw new Error('no daily values');
  return { a: makeArchive(raw), station: station as StationInfo | null, missing };
}

export function useArchive(loc: HistoryLocation | null, stationId: string | null): [ArchiveState, () => void] {
  const [st, setSt] = useState<ArchiveState>({ status: loc ? 'loading' : 'idle', done: 0, total: 0, temp: [] } as ArchiveState);
  const [tick, setTick] = useState(0);
  const frame = useRef(0);
  const lat = loc?.lat, lon = loc?.lon;
  useEffect(() => {
    if (lat == null || lon == null) { setSt({ status: 'idle' }); return; }
    const ac = new AbortController(), temp = new Map<number, number>();
    setSt({ status: 'loading', done: 0, total: 0, temp: [] });
    loadArchive({ name: '', lat, lon }, stationId, ac.signal, (done, total, days) => {
      let s = 0, n = 0;
      for (const d of days) { const v = d.tMeanC ?? (d.tMaxC != null && d.tMinC != null ? (d.tMaxC + d.tMinC) / 2 : null); if (v != null) { s += v; n++; } }
      if (n > 346) temp.set(days[0].year, s / n);
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => { if (!ac.signal.aborted) setSt((p) => (p.status === 'loading' ? { status: 'loading', done, total, temp: [...temp].sort((x, y) => x[0] - y[0]).map(([year, value]) => ({ year, value })) } : p)); });
    }).then((r) => { if (!ac.signal.aborted) setSt({ status: 'ready', ...r }); })
      .catch(() => { if (!ac.signal.aborted) setSt({ status: 'error' }); });
    return () => { ac.abort(); cancelAnimationFrame(frame.current); };
  }, [lat, lon, stationId, tick]);
  return [st, useMemo(() => () => setTick((t) => t + 1), [])];
}
