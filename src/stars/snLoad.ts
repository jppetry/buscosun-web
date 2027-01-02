/** Stargazing — what the page loads, as hooks: `undefined` = still loading, `null` = not available. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPlaces, type PlaceIndex } from '../fire/footprint/places';
import { loadStars, type SnStars } from './snDrawSky';
import { loadLight, type SnLight } from './snLight';
import { loadSkyIndex, loadSkyNight, nightEntry, skyStale, stepsAt, type SkyIndex, type SkyNight, type SkyNightEntry } from './snMapFile';
import type { SnStep } from './snNight';
import { loadAir, loadChance, type SnAir, type SnChanceLoad } from './snWeather';

export type Load<T> = T | null | undefined;
const about = (key: string) => key.split('|')[0];
/** Reads again when the key changes, and after five minutes when it failed. Behind „|“ stands only the time: with `keep` the old answer stays until
 * the new one is there, but never the answer for something else. */
export function useLoad<T>(key: string | null, read: () => Promise<T>, keep = false): Load<T> {
  const [got, setGot] = useState<{ key: string; v: T | null } | null>(null), fn = useRef(read);
  fn.current = read;
  useEffect(() => {
    if (key == null) return;
    let on = true;
    let again = 0;
    const get = () => { fn.current().then((v) => { if (on) setGot({ key, v }); }, (e) => { console.warn('[sternennacht]', e); if (!on) return; setGot((old) => (keep && old?.v && about(old.key) === about(key) ? { key, v: old.v } : { key, v: null })); again = window.setTimeout(get, 300_000); }); };
    get();
    return () => { on = false; window.clearTimeout(again); };
  }, [key, keep]);
  return key != null && got && (got.key === key || (keep && about(got.key) === about(key))) ? got.v : undefined;
}
/** The time, every half minute. */
export function useNow(): number {
  const [now, set] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => set(Date.now()), 30_000), on = () => { if (!document.hidden) set(Date.now()); }; document.addEventListener('visibilitychange', on); return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', on); }; }, []);
  return now;
}
export const useLight = (): Load<SnLight> => useLoad('light', loadLight);
export const useStars = (): Load<SnStars> => useLoad('stars', loadStars);
export const usePlaces = (): Load<PlaceIndex> => useLoad('places', loadPlaces);

export interface SnNightFile { f: SkyNight; e: SkyNightEntry; /** start of the hourly run the chance counts from */ runMs: number }
/** The night files: the chosen night first, then the others. `null` = no file, or older than twelve hours. */
export function useSky(dates: readonly string[], chosen: string, nowMs: number): (date: string) => Load<SnNightFile> {
  const index: Load<SkyIndex> = useLoad(`index|${Math.floor(nowMs / 600_000)}`, loadSkyIndex, true), [files, setFiles] = useState<ReadonlyMap<string, SkyNight | null>>(new Map());
  const stale = !index || skyStale(index.runs[0], nowMs), run = index && !stale ? index.runs[0] : null, list = dates.join();
  useEffect(() => {
    if (!index || !run) return;
    let on = true;
    const get = async (date: string) => {
      const x = nightEntry(index, date);
      if (!x) return;
      const f = await loadSkyNight(x.run, x.night).catch((e) => { console.warn('[sternennacht]', e); return null; });
      if (on) setFiles((m) => new Map(m).set(`${x.run.run}/${date}`, f));
    };
    void get(chosen).then(() => { if (on) for (const d of list.split(',')) if (d !== chosen) void get(d); });
    return () => { on = false; };
  }, [index, run, list, chosen]);
  return useMemo(() => (date: string) => {
    if (index === undefined) return undefined;
    const x = index && run ? nightEntry(index, date) : null;
    if (!x) return null;
    const f = files.get(`${x.run.run}/${date}`);
    return f ? { f, e: x.night, runMs: Date.parse(x.run.runAt) } : f;
  }, [index, run, files]);
}

export interface SnForecast { steps: SnStep[]; runMs: number }
/** Chance of one place: from the night files, so map and place say the same; without a file straight from the point forecast. */
export function useForecast(lat: number, lon: number, sky: (date: string) => Load<SnNightFile>, date: string, deep: boolean, nowMs: number): { of: (date: string) => Load<SnForecast>; cube: Load<SnChanceLoad> } {
  const cube = useLoad(deep || sky(date) === null ? `${lat},${lon}|${Math.floor(nowMs / 1_800_000)}` : null, () => loadChance(lat, lon), true);
  const of = useMemo(() => (d: string): Load<SnForecast> => {
    const x = sky(d);
    if (x === undefined) return undefined;
    const steps = x && stepsAt(x.f, x.e, lat, lon);
    return x && steps ? { steps, runMs: x.runMs } : cube && { steps: cube.steps, runMs: cube.runMs };
  }, [sky, cube, lat, lon]);
  return { of, cube };
}
export const useAir = (lat: number, lon: number, cc: 'DE' | 'AT' | 'CH', on: boolean): Load<SnAir[]> => useLoad(on ? `${lat},${lon},${cc}` : null, () => loadAir(lat, lon, cc));
