/** Autobahn page — reading the data: net, messages, measured slot, hazards, forecast of the trip's corridors, overview states. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DATA_BASE } from '../../sources/dataBase';
import { loadRoadFc, loadRoadFcIndex, loadRoadH24, loadRoadSlot, roadRetry } from '../roadClient';
import { loadRoadHz } from '../roadHzClient';
import { ROAD_FC_DEAD_MS, type RoadFcIndex } from '../roadFc';
import type { RoadHzFile } from '../roadHazards';
import { roadStampToMs, type RoadObsFile, type RoadPoint } from '../roadContract';
import { abClean, abOdd, type AbOdd } from './abKinds';
import { AB_LATEST_PATH, AB_NET_PATH, AB_NOW_PATH, AB_REPO_DIR, parseAbLatest, parseAbNet, parseAbNow, type AbLatest, type AbNet, type AbNow } from './abNet';
import type { AbRing } from './abPics';
import type { AbHz } from './abRoads';
import { abFcOf, abHazardsOf, abStationFcOf, abStationsOf, type AbCorrWx, type AbFc, type AbStationFc } from './abWeather';

const MIN = 60_000;
/** Measured slot or hazards older than this say nothing about the road any more (`roadContract.ts`: > 3 h dead). */
const OBS_DEAD_MS = 180 * MIN;

async function once<T>(name: string, parse: (j: unknown) => T | null): Promise<T> {
  const r = await fetch(`${DATA_BASE}/${AB_REPO_DIR}/${name}`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${r.status} ${name}`);
  const v = parse(await r.json());
  if (!v) throw new Error(`${name}: unreadable`);
  return v;
}
const read = <T>(name: string, parse: (j: unknown) => T | null): Promise<T> => roadRetry(() => once(name, parse));
/** The answer does not wait for retries: after the first failure the page says "keine Daten" and corrects itself when one succeeds. */
const readSoon = <T>(name: string, parse: (j: unknown) => T | null, put: (f: (v: T | null | undefined) => T | null) => void): void => {
  once(name, parse).then((v) => put(() => v), () => { put((v) => v ?? null); read(name, parse).then((v) => put(() => v), () => { /* the next round tries again */ }); });
};

/** Runs `job` now and every `ms`, only while the page is in view; coming back it runs at once when it is due. */
function useEvery(job: () => void, ms: number, on = true): void {
  const ref = useRef(job);
  ref.current = job;
  useEffect(() => {
    if (!on) return;
    let last = 0;
    const go = () => { if (document.visibilityState === 'visible' && Date.now() - last >= ms - 500) { last = Date.now(); ref.current(); } };
    go();
    const id = window.setInterval(go, Math.min(ms, MIN));
    document.addEventListener('visibilitychange', go);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', go); };
  }, [ms, on]);
}

export interface AbData {
  now: number;
  net: AbNet | null;
  netFailed: boolean;
  retryNet: () => void;
  /** `undefined` = still loading, `null` = not readable. */
  tr: AbLatest | null | undefined;
  overview: AbNow | null | undefined;
  obs: RoadObsFile | null | undefined;
  /** Values of sensors that are plainly broken; the forecast mix never sees them. */
  odd: AbOdd;
  /** Weather of a corridor; `undefined` while its forecast is loading. */
  wx: (id: string) => AbCorrWx | undefined;
  /** Own forecast of a measuring point, once its corridor is loaded. */
  fcOf: (id: string) => AbStationFc | undefined;
  /** Hazards of the whole net, without any forecast file. */
  hz: AbHz | null;
  /** All forecasts of the asked corridors have answered. */
  ready: boolean;
}

export function useAbData(corridors: readonly string[], overviewOn: boolean): AbData {
  const [now, setNow] = useState(() => Date.now());
  const [net, setNet] = useState<AbNet | null>(null), [netFailed, setNetFailed] = useState(false);
  const [tr, setTr] = useState<AbLatest | null | undefined>(undefined), [overview, setOverview] = useState<AbNow | null | undefined>(undefined);
  const [obs, setObs] = useState<RoadObsFile | null | undefined>(undefined), [hz, setHz] = useState<RoadHzFile | null | undefined>(undefined);
  const [index, setIndex] = useState<RoadFcIndex | null | undefined>(undefined);
  const [fc, setFc] = useState<ReadonlyMap<string, { run: string | null; fc: AbFc | null; st?: ReadonlyMap<string, AbStationFc> }>>(new Map());

  useEvery(() => setNow(Date.now()), MIN);
  const loadNet = useCallback(() => { setNetFailed(false); read(AB_NET_PATH, parseAbNet).then(setNet, () => setNetFailed(true)); }, []);
  useEffect(loadNet, [loadNet]);
  // A failed reading keeps the messages there are; their own time stamps say when they are too old.
  useEvery(() => { readSoon(AB_LATEST_PATH, parseAbLatest, setTr); }, 2 * MIN);
  useEvery(() => { readSoon(AB_NOW_PATH, parseAbNow, setOverview); }, 5 * MIN, overviewOn);
  useEvery(() => {
    void loadRoadSlot(Date.now()).then(async (o) => {
      setObs((v) => o.obs ?? v ?? null);
      const h = o.obs ? await loadRoadHz(o.obs.slot) : null;
      setHz((v) => h?.file ?? v ?? null);
    }).catch(() => { setObs((v) => v ?? null); setHz((v) => v ?? null); });
  }, 5 * MIN);
  useEvery(() => { loadRoadFcIndex().then((i) => setIndex((v) => i ?? v ?? null), () => setIndex((v) => v ?? null)); }, 20 * MIN);

  const want = corridors.join(',');
  useEffect(() => {
    if (index === undefined || !want) return;
    const ac = new AbortController(), run = index?.runs?.[0]?.run ?? null;
    for (const id of want.split(',')) {
      if (fc.get(id)?.run === run && fc.get(id)?.fc) continue;
      const put = (f: AbFc | null, st?: ReadonlyMap<string, AbStationFc>) => { if (!ac.signal.aborted) setFc((m) => new Map(m).set(id, { run, fc: f ?? m.get(id)?.fc ?? null, st: st ?? m.get(id)?.st })); };
      if (!index) { put(null); continue; }
      loadRoadFc('corridor', id, Date.now(), ac.signal, index).then((l) => put(abFcOf(l.file), new Map(abStationFcOf(l.file))), () => put(null));
    }
    return () => ac.abort();
    // `fc` is only looked at to skip what is there.
  }, [want, index]); // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = (t: number | undefined) => t != null && now - t <= OBS_DEAD_MS;
  const o = obs && !obs.killed && fresh(obs.slotMs) ? obs : null, z = hz && !hz.killed && fresh(hz.slotMs) ? hz : null;
  const odd = useMemo(() => abOdd(o?.points ?? []), [o]);
  // One stable reader per state of the data: the trip is only computed again when something arrived.
  const wx = useMemo(() => {
    const points = o ? new Map<string, RoadPoint>(abClean(o.points, odd).map((p) => [p.id, p])) : null, store = new Map<string, AbCorrWx>();
    return (id: string): AbCorrWx | undefined => {
      const have = store.get(id), c = net?.c.find((q) => q.id === id), f = fc.get(id);
      if (have || !c || !f) return have;
      const v: AbCorrWx = { fc: f.fc && Date.now() - f.fc.t0 <= ROAD_FC_DEAD_MS ? f.fc : null, st: abStationsOf(c, points), z: abHazardsOf(c, z?.seg ?? null), slotMs: z?.slotMs ?? null };
      store.set(id, v);
      return v;
    };
  }, [net, o, odd, z, fc]);
  const fcOf = useMemo(() => { const m = new Map<string, AbStationFc>(); for (const f of fc.values()) for (const [id, v] of f.st ?? []) if (Date.now() - v.t0 <= ROAD_FC_DEAD_MS) m.set(id, v); return (id: string) => m.get(id); }, [fc]);
  const hazards = useMemo((): AbHz | null => {
    if (!z || !net) return null;
    const store = new Map<string, AbCorrWx['z']>(), by = new Map(net.c.map((c) => [c.id, c]));
    return { slotMs: z.slotMs, fc: !z.missing.includes('fc'), of: (id) => { let v = store.get(id); if (!v) { const c = by.get(id); store.set(id, (v = c ? abHazardsOf(c, z.seg) : [])); } return v; } };
  }, [net, z]);
  return { odd, hz: hazards, now, net, netFailed, retryNet: loadNet, tr, overview, obs: obs === undefined ? undefined : o, wx, fcOf, ready: !!want && hz !== undefined && obs !== undefined && want.split(',').every((id) => fc.has(id)) };
}

const EMPTY: ReadonlyMap<string, AbRing> = new Map();
/** The last 24 hours of the given points, one file per DWD series; `undefined` while loading. */
export function useAbRings(points: ReadonlyArray<Pick<RoadPoint, 'id' | 'g'>>, slot: string | null): ReadonlyMap<string, AbRing> | undefined {
  const [ring, setRing] = useState<{ key: string; m: ReadonlyMap<string, AbRing> } | null>(null);
  const groups = [...new Set(points.map((p) => p.g))].sort().join(','), key = `${groups}@${slot ?? ''}`;
  useEffect(() => {
    if (!groups || !slot) return;
    const ac = new AbortController();
    void Promise.all(groups.split(',').map((g) => loadRoadH24(g, slot, ac.signal).catch(() => null))).then((files) => {
      if (ac.signal.aborted) return;
      const m = new Map<string, AbRing>();
      for (const f of files) if (f) {
        // Quarter hours in the file; every second one, counted from the newest, is enough for the pictures.
        const n = f.slots.length, end = roadStampToMs(f.slots[n - 1] ?? f.slot), half = <T,>(a: ReadonlyArray<T>) => a.filter((_, i) => (n - 1 - i) % 2 === 0);
        for (const [id, v] of Object.entries(f.stations)) m.set(id, { end, rs: half(v.rs), ta: half(v.ta), td: half(v.td), k: half([...(v.k ?? '')]).join('') });
      }
      setRing({ key, m });
    });
    return () => ac.abort();
  }, [groups, slot, key]);
  if (!groups || !slot) return EMPTY;
  // A new slot keeps the old course on screen until its own has arrived.
  return ring?.key === key ? ring.m : ring?.key.split('@')[0] === groups ? ring.m : undefined;
}
