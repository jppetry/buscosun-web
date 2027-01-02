/**
 * Stargazing (docs/superpowers/specs/2027-01-02-sternennacht-design.md): a map of five nights and, behind it, the sky over one place, one
 * thing in the sky and one event. The address carries place, night and view (`snView.ts`); the clock of the night lives here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlaceIndex } from '../fire/footprint/places';
import { getFavorites } from '../favorites';
import { FeatureRail } from '../nav/featureRail';
import { useAppNav } from '../router/useAppNav';
import ShareButton from '../share/ShareButton';
import { clamp } from './snDraw';
import type { SnStars } from './snDrawSky';
import SnEvent from './SnEvent';
import type { SnEvent as Event } from './snEvents';
import { cityOf, sbAt, type SnLight } from './snLight';
import { useForecast, useLight, useNow, usePlaces, useSky, useStars, type Load, type SnNightFile } from './snLoad';
import SnMap from './SnMap';
import { chanceAt, judgeNight, snDates, snNight, type SnJudge, type SnNight } from './snNight';
import SnObject from './SnObject';
import SnPlace from './SnPlace';
import { countryAt, countryOf, pointName, SN_KNOWN, type SnCountry } from './snPlaces';
import { startMs } from './snRank';
import { limitOf } from './snSky';
import { Ico, nightFrom, nightTo, Seg, type SnIcon } from './snUi';
import { snParse, snUrl, type SnAt, type SnView } from './snView';
import type { SnChanceLoad } from './snWeather';
import './sn.css';

export type SnDock = 'himmel' | 'orte' | 'termine';
/** Everything the views share about place, night and hour. */
export interface SnScene {
  view: SnView; open: (patch: Partial<SnView>) => void; home: () => void;
  at: SnAt; name: string; sub: string; cc: SnCountry; /** town light as in `snDark.ts`; `null` = not available */ city: number | null; limitAt: (ms: number) => number;
  nowMs: number; nights: SnNight[]; n: number; night: SnNight; ms: number; setMs: (ms: number) => void; playing: boolean; toggle: () => void;
  judges: (SnJudge | undefined)[]; judge: SnJudge | undefined; chanceOf: (n: number) => (ms: number) => number | null;
  light: Load<SnLight>; places: Load<PlaceIndex>; stars: Load<SnStars>; sky: (date: string) => Load<SnNightFile>; cube: Load<SnChanceLoad>;
  dock: SnDock; showDock: (d: SnDock) => void; /** the map with this list open */ toDock: (d: SnDock) => void; red: boolean; setRed: (on: boolean) => void; back: () => void; backText: string;
}

const RHOEN = SN_KNOWN[8], KEEP = 'sn.place';
function lastPlace(): SnAt {
  try { const p = snParse(`?${localStorage.getItem(KEEP) ?? ''}`).at; if (p) return p; } catch { /* blocked store */ }
  const f = getFavorites().find((p) => countryAt(p.lat, p.lon));
  return f ? snParse(`?ort=${f.lat.toFixed(3)},${f.lon.toFixed(3)}&name=${encodeURIComponent(f.name.split(',')[0])}`).at! : { lat: RHOEN.lat, lon: RHOEN.lon };
}
const readRed = () => { try { return localStorage.getItem('sn.red') === '1'; } catch { return false; } };

export default function SnPage({ search, go, from, back: goBack }: { search: string; go: (url: string, replace?: boolean, from?: string | null) => void; from: string | null; back: () => void }) {
  const nav = useAppNav(), nowMs = useNow(), view = useMemo(() => snParse(search), [search]);
  const [last, setLast] = useState(lastPlace), [red, setRed] = useState(readRed), [dock, setDock] = useState<SnDock>('himmel'), [sheet, setSheet] = useState<'' | 'dock' | 'layers'>('');
  const light = useLight(), places = usePlaces(), stars = useStars();
  // while the list of places is loading, a point beside the outline is not judged yet
  const land = useMemo(() => view.at && countryOf(places ?? null, view.at.lat, view.at.lon), [view.at, places]), outside = !!view.at && !land && places !== undefined, at = view.at && !outside ? view.at : last, key = `${at.lat},${at.lon}`;
  useEffect(() => {
    if (!view.at || !land) return;
    setLast(view.at);
    try { localStorage.setItem(KEEP, snUrl({ page: 'map', id: '', at: view.at, date: null, layer: 'sterne' }).split('?')[1]); } catch { /* blocked store: only for this visit */ }
  }, [view.at, land]);
  useEffect(() => { try { localStorage.setItem('sn.red', red ? '1' : '0'); } catch { /* blocked store */ } }, [red]);

  // --- place and nights
  const dates = useMemo(() => snDates(nowMs), [nowMs]), list = dates.join(), n = Math.max(0, dates.indexOf(view.date ?? '')), date = dates[n];
  const nights = useMemo(() => list.split(',').map((d, i) => snNight(i, d, at.lat, at.lon)), [list, at.lat, at.lon]), night = nights[n];
  const sky = useSky(useMemo(() => list.split(','), [list]), date, nowMs), { of, cube } = useForecast(at.lat, at.lon, sky, date, view.page !== 'map', nowMs);
  const sb = light ? sbAt(light, at.lat, at.lon) : null, city = sb == null ? null : cityOf(sb);
  // without the file of the town light the lists count with a small town; numbers of stars are then not shown
  const limitAt = useMemo(() => limitOf(city ?? cityOf(20.5), at.lat, at.lon), [city, at.lat, at.lon]);
  const minute = Math.floor(nowMs / 300_000) * 300_000;
  const judges = useMemo(() => nights.map((x) => { const f = of(x.dateISO); return f === undefined ? undefined : judgeNight(x, f?.steps ?? [], limitAt, f?.runMs ?? 0, minute); }), [nights, of, limitAt, minute]), judge = judges[n];
  const chanceOf = useCallback((i: number) => { const f = of(dates[i]); return (ms: number) => (f ? chanceAt(f.steps, ms)?.p ?? null : null); }, [of, list]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- the clock: starts by itself at a good hour, keeps what the hand has set for this night
  const [hand, setHand] = useState<{ date: string; ms: number } | null>(null), [playing, setPlaying] = useState(false);
  const ms = clamp(hand?.date === date ? hand.ms : startMs(night, judge ?? null, nowMs), nightFrom(night), nightTo(night));
  const setMs = useCallback((t: number) => { setPlaying(false); setHand({ date, ms: t }); }, [date]);
  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => setHand({ date, ms: ms + 900_000 > nightTo(night) ? nightFrom(night) : ms + 900_000 }), 170);
    return () => window.clearTimeout(t);
  }, [playing, ms, date, night]);
  // what the next view is to open with: a sheet of the map, the night chosen before going back
  const then = useRef<{ sheet?: 'dock'; date?: string | null }>({});
  useEffect(() => {
    const want = then.current;
    then.current = {};
    setPlaying(false); setSheet(want.sheet ?? '');
    if (want.date !== undefined && want.date !== view.date) go(snUrl({ ...view, date: want.date }), true, from);
  }, [view.page, view.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- ways
  const open = useCallback((patch: Partial<SnView>) => {
    const next = { ...view, ...(patch.page ? { id: '' } : {}), ...patch };
    if (next.page !== 'map') next.at ??= at;
    const same = next.page === view.page && next.id === view.id;
    go(snUrl(next), same, next.page === 'map' ? null : same ? from : snUrl(view));
  }, [view, at, go, from]);
  const prev = useMemo(() => (from ? snParse(from.split('?')[1] ?? '') : null), [from]);
  const back = () => { if (!prev) { open({ page: 'map' }); return; } then.current = { date: view.date }; goBack(); };
  const toDock = (d: SnDock) => { setDock(d); if (view.page === 'map') setSheet('dock'); else { then.current = { sheet: 'dock' }; open({ page: 'map' }); } };
  const called = useMemo(() => pointName(places ?? null, at.lat, at.lon), [places, at.lat, at.lon]), name = at.name ?? called.name;
  const scene: SnScene = {
    view, open, home: nav.goHome, at, name, sub: called.sub, cc: countryOf(places ?? null, at.lat, at.lon) ?? 'DE', city, limitAt,
    nowMs: minute, nights, n, night, ms, setMs, playing, toggle: () => { if (!playing) setHand({ date, ms }); setPlaying((p) => !p); }, judges, judge, chanceOf,
    light, places, stars, sky, cube, dock, showDock: setDock, toDock, red, setRed, back, backText: prev?.page === 'place' ? prev.at?.name ?? (prev.at ? pointName(places ?? null, prev.at.lat, prev.at.lon).name : 'Himmel am Ort') : prev?.page === 'event' ? 'Termin' : prev?.page === 'object' ? 'Zurück' : 'Karte',
  };
  const isMap = view.page === 'map';
  const bar: [string, SnIcon, string, boolean, () => void][] = [
    ['karte', 'map', 'Karte', isMap && sheet !== 'dock', () => { setSheet(''); if (!isMap) open({ page: 'map' }); }],
    ...([['himmel', 'star', 'Am Himmel', 'object'], ['orte', 'pin', 'Orte', 'place'], ['termine', 'date', 'Termine', 'event']] as const).map(([d, k, t, page]): [string, SnIcon, string, boolean, () => void] => [d, k, t, isMap ? sheet === 'dock' && dock === d : view.page === page, () => toDock(d)]),
  ];
  const redButton = <button type="button" className="sn-tg" aria-pressed={red} onClick={() => setRed(!red)}>Rotlicht für draußen</button>;
  return (
    <div className="sn" onKeyDown={(e) => { if (e.key === 'Escape' && sheet) setSheet(''); }}>
      <div className={`sn-sh${red ? ' is-red' : ''}`}>
        <FeatureRail active="stars" onOpenFeature={(f) => nav.openFeature(f)} onHome={nav.goHome} navClass="sn-rail" btnClass="sn-rail-btn" activeClass="is-active" spacerClass="sn-rail-spacer" />
        <div className="sn-col">
          <header className="sn-top">
            <a className="sn-home" href="/" onClick={(e) => { e.preventDefault(); nav.goHome(); }} aria-label="Zur Startseite von buscosun"><img src="/buscosun-mark.svg" width={24} height={24} alt="" /></a>
            <b>Sternennacht</b>
            <Seg label="Ansicht" items={[['map', 'Karte'], ['place', 'Himmel am Ort']]} on={isMap ? 'map' : 'place'} pick={(p) => { if (p !== view.page) open({ page: p as 'map' | 'place' }); }} />
            <span className="sn-sp" />{redButton}<ShareButton className="sn-share" compact />
          </header>
          {outside && <p className="sn-warn" role="status">Dieser Punkt liegt außerhalb von Deutschland, Österreich und der Schweiz. Du siehst {name}.</p>}
          {isMap ? <SnMap s={scene} sheet={sheet} setSheet={setSheet} red={redButton} /> : view.page === 'place' ? <SnPlace key={key} s={scene} /> : view.page === 'object' ? <SnObject key={view.id} s={scene} /> : <SnEvent key={view.id} s={scene} />}
          <nav className="sn-dock" aria-label="Bereiche">{bar.map(([k, i, t, on, f]) => <button key={k} type="button" aria-current={on ? 'page' : undefined} onClick={f}><Ico k={i} size={23} />{t}</button>)}</nav>
        </div>
      </div>
      {red && <div className="sn-redlight" aria-hidden="true" />}
    </div>
  );
}
/** One event has one address: its name and the evening it starts. */
export const eventKey = (e: Event): string => `${e.id}-${e.dateISO}`;
