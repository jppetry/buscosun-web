/**
 * `/regenradar` — the HD rain radar (`audit/hd-regenradar.md`): one map of rain, sleet, snow and hail for Germany, Austria and
 * Switzerland, one line of text for the place, a ribbon from −2 h to +2 h that is the time slider, three buttons for the kinds.
 * Everything else the radar page could do (events, minute chart, sums, lightning, cells, height, notices) stays in the detailed
 * view (`NowcastPage`), reached through "Mehr". Without the picture of the radar job the page opens that view by itself.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DashSearch } from '../../dashboard/DashSearch';
import { shortLocationName } from '../../geocode';
import { loadWkPlaces, nearestTown, shortName, type WkPlace } from '../../map/wk/wkPlaces';
import { FeatureRail, type RailFeature } from '../../nav/featureRail';
import ShareButton from '../../share/ShareButton';
import type { Country, Location } from '../../types';
import { HdFeed, type HdFeedState } from './hdFeed';
import HdMore, { type HdClassic } from './HdMore';
import { hdRibbon, hdRibbonT } from './hdRibbon';
import { hdChips, hdClock, hdClockRow, hdNear, hdSay, type HdCountry, type HdKind, type HdPlace } from './hdSay';
import { hdAt, hdEnd, hdSeries } from './hdStack';
import { HdView, hdCells, hdHeight, hdInside, hdLand, type HdCam } from './hdView';
import './hdRadar.css';

export interface HdRadarProps {
  place: Location | null;
  cam: HdCam | null;
  /** `tapped` = picked on the map (no new entry in the browser's history, the view stays) */
  onPlace: (l: Location, tapped: boolean) => void;
  onCam: (c: HdCam) => void;
  /** open the detailed view; `null` = this page cannot be shown (no picture, no WebGL2) */
  onClassic: (v: HdClassic | null) => void;
  onHome: () => void;
  onOpenFeature: (id: RailFeature) => void;
}
const MIN = 60_000, KINDS: readonly (readonly [HdKind, string, string, string])[] = [['rain', 'Regen', 'leicht', 'stark'], ['snow', 'Schnee', 'leicht', 'stark'], ['hail', 'Hagel', 'klein', 'groß']];
const CC: Record<HdCountry, Country | null> = { 0: null, 1: 'DE', 2: 'AT', 3: 'CH' };
const store = { get: (k: string) => { try { return localStorage.getItem(`bs.hdr.${k}`); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(`bs.hdr.${k}`, v); } catch { /* without storage */ } } };
/** a phone on its side: the sheet stands at the right edge (same query as in hdRadar.css) */
const side = () => window.matchMedia('(orientation: landscape) and (max-height: 520px)').matches;
const wide = () => !side() && window.matchMedia('(min-width: 900px)').matches;
const Cross = () => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>;

export default function HdRadar({ place, cam, onPlace, onCam, onClassic, onHome, onOpenFeature }: HdRadarProps) {
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const [feed, setFeed] = useState<HdFeedState | null>(null), [land, setLand] = useState<((x: number, y: number) => HdCountry) | null>(null), [towns, setTowns] = useState<WkPlace[] | null>(null);
  const [kind, setKind] = useState<HdKind | null>(null), [height, setHeight] = useState<number | null>(null), [clock, setClock] = useState(() => Date.now());
  const [legend, setLegend] = useState(wide), [more, setMore] = useState(false), [all, setAll] = useState(!place), [playing, setPlaying] = useState(false);
  const [hd, setHd] = useState(() => store.get('hd') !== '0'), [line, setLine] = useState(() => store.get('line') !== '0');
  const cb = useRef({ onPlace, onCam, onClassic }); cb.current = { onPlace, onCam, onClassic };

  const host = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), sheet = useRef<HTMLElement>(null), rib = useRef<HTMLCanvasElement>(null), clockEl = useRef<HTMLElement>(null), what = useRef<HTMLSpanElement>(null);
  const view = useRef<HdView | null>(null);
  /** time shown (minutes from the newest measurement) and what holds it; outside of React, it changes with every frame */
  const run = useRef({ t: 0, play: false, drag: false, raf: 0, touched: false, intro: false });

  // --- the place ----------------------------------------------------------------------------------------------------------------
  const spot: HdPlace | null = useMemo(() => {
    if (!place) return null;
    const c = hdCells(place.lon, place.lat);
    return { ...c, height, cc: !hdInside(place.lon, place.lat) ? 0 : land ? land(c.x, c.y) : place.country === 'AT' ? 2 : place.country === 'CH' ? 3 : 1 };
  }, [place, height, land]);
  const name = place ? shortLocationName(place.name) : '';
  useEffect(() => {
    setHeight(null); if (!place || !hdInside(place.lon, place.lat)) return;
    let on = true;
    hdHeight(place.lon, place.lat).then((h) => on && setHeight(h)).catch(() => { /* the sentence does without */ });
    return () => { on = false; };
  }, [place]);
  useEffect(() => { hdLand().then((f) => setLand(() => f)).catch(() => { /* the country of the search stays */ }); loadWkPlaces().then(setTowns).catch(() => { /* names of taps are missing then */ }); }, []);

  const stack = feed?.stack ?? null, ready = !!feed?.forecast;
  const series = useMemo(() => (stack && spot && spot.cc ? hdSeries(stack, spot.x, spot.y) : []), [stack, spot]);
  const near = useMemo(() => (stack ? hdNear(stack, spot, land ?? (() => 1)) : null), [stack, spot, land]);
  const text = stack && near ? hdSay({ stack, place: spot, series, near, kind, clock, ready }) : { h: 'Radar wird geladen', sub: 'Einen Moment.' };
  const chips = stack && near ? hdChips(stack, spot, near) : null;
  useEffect(() => { const i = setInterval(() => setClock(Date.now()), 30_000); return () => clearInterval(i); }, []);
  useEffect(() => { setClock(Date.now()); }, [stack]);

  // --- time ---------------------------------------------------------------------------------------------------------------------
  const cur = useRef({ stack, spot, series }); cur.current = { stack, spot, series };
  const paint = useCallback(() => {
    const { stack: s, spot: p, series: q } = cur.current, r = run.current, c = rib.current; if (!s || !c) return;
    const t = Math.round(r.t), row = p ? hdClockRow(hdAt(s, r.t, p.x, p.y), p.cc) : { what: '', how: t > 2 ? 'Vorhersage' : t < -2 ? 'gemessen' : 'zuletzt gemessen' }, at = hdClock(s.now + Math.round(r.t / 5) * 5 * MIN);
    if (clockEl.current) clockEl.current.textContent = at;
    if (what.current) { what.current.children[0].textContent = row.what; what.current.children[1].textContent = row.how; }
    c.setAttribute('aria-valuenow', String(t)); c.setAttribute('aria-valuetext', `${at}, ${[row.what, row.how].filter(Boolean).join(', ')}`);
    hdRibbon(c, q, r.t, s.now, hdEnd(s));
    view.current?.show(r.t, !r.play && !r.drag);
  }, []);
  const setT = useCallback((t: number) => {
    const s = cur.current.stack, r = run.current; if (!s) return;
    r.t = Math.max(-120, Math.min(hdEnd(s), t)); if (!r.play && Math.abs(r.t) < 3) r.t = 0;
    paint();
  }, [paint]);
  const stop = useCallback(() => { const r = run.current; cancelAnimationFrame(r.raf); if (!r.play) return; r.play = false; setPlaying(false); paint(); }, [paint]);
  const play = useCallback((to: number | null, speed: number) => {
    const r = run.current; r.play = true; setPlaying(true); let last = performance.now();
    const step = (n: number) => {
      if (!r.play) return; const s = cur.current.stack, end = to ?? (s ? hdEnd(s) : 0), t = r.t + (Math.min(80, n - last) / 1000) * speed; last = n;
      if (t >= end) { r.play = false; setPlaying(false); setT(end); return; }
      setT(t); r.raf = requestAnimationFrame(step);
    };
    r.raf = requestAnimationFrame(step);
  }, [setT]);
  const toggle = () => { const r = run.current, s = cur.current.stack; r.touched = true; if (r.play) return stop(); if (!s) return; if (r.t > hdEnd(s) - 5) setT(-60); play(null, 22); };
  useEffect(paint, [paint, stack, spot, series]);
  // A new slot moves "now": the time shown stays the same moment unless it is "now" itself.
  const nowRef = useRef(0);
  useEffect(() => { if (!stack) return; const was = nowRef.current; nowRef.current = stack.now; if (was && was !== stack.now && run.current.t !== 0) setT(run.current.t - (stack.now - was) / MIN); }, [stack, setT]);
  // Once, at the start: the last 45 minutes run up to now — unless someone is already using the page.
  useEffect(() => {
    const r = run.current; if (!feed?.hour || r.intro) return; r.intro = true;
    if (calm || r.touched || r.play || r.t !== 0) return;
    setT(-45); play(0, 24);
  }, [feed, calm, play, setT]);

  // --- map ----------------------------------------------------------------------------------------------------------------------
  const start = useRef({ place, cam, calm, hd, line });
  const pad = useCallback(() => { if (side()) return { top: 60, bottom: 10, left: 0, right: sheet.current?.offsetWidth ?? 0 }; const h = sheet.current?.offsetHeight ?? 0, w = wide(); return { top: w ? 76 : 66, bottom: h + (w ? 30 : 6), left: 0, right: 0 }; }, []);
  useEffect(() => {
    if (!host.current) return; const s = start.current; let v: HdView | null = null, f: HdFeed | null = null, over = false;
    const dead = () => { if (!over) { over = true; cb.current.onClassic(null); } };
    try {
      v = new HdView({
        host: host.current, cam: s.cam, pad: pad(), calm: s.calm, onFail: dead, onTouch: () => { run.current.touched = true; }, onCam: (c) => cb.current.onCam(c),
        onTap: (lon, lat) => tap.current(lon, lat),
      });
    } catch (e) { console.warn('[hd-radar]', e); dead(); return; }
    view.current = v; v.setHd(s.hd); v.setLine(s.line);
    if (s.place && !s.cam) { const c = hdCells(s.place.lon, s.place.lat); v.setPlace({ ...c, name: shortLocationName(s.place.name) }); v.home(true); }
    let first = true;
    f = v.feed = new HdFeed((st) => {
      if (over) return; v!.setStack(st.stack); setFeed(st);
      if (first) { first = false; if (s.place && !s.cam && !run.current.touched) v!.home(true); }
    }, dead);
    return () => { over = true; cancelAnimationFrame(run.current.raf); run.current.play = false; f?.close(); v?.destroy(); view.current = null; };
  }, [pad]);
  useEffect(() => { view.current?.setPlace(spot ? { x: spot.x, y: spot.y, name } : null); }, [spot?.x, spot?.y, name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { view.current?.setKind(kind); }, [kind]);
  useEffect(() => { view.current?.setHd(hd); store.set('hd', hd ? '1' : '0'); }, [hd]);
  useEffect(() => { view.current?.setLine(line); store.set('line', line ? '1' : '0'); }, [line]);
  useEffect(() => {
    const el = sheet.current, st = stage.current; if (!el || !st) return;
    let h = 0, w = 0;
    const o = new ResizeObserver(() => {
      if (el.offsetHeight === h && st.clientWidth === w) return; h = el.offsetHeight; w = st.clientWidth;
      st.style.setProperty('--sh', `${h}px`); view.current?.setPad(pad()); paint();
    });
    o.observe(el); o.observe(st); return () => o.disconnect();
  }, [pad, paint]);

  const choose = useCallback((l: Location) => { setAll(false); cb.current.onPlace(l, false); }, []);
  // The camera follows a place from the search (and the browser's back button), not one tapped on the map.
  const tapped = useRef<Location | null>(null), firstPlace = useRef(place);
  useEffect(() => {
    if (place === firstPlace.current) return; firstPlace.current = null;
    if (place && place !== tapped.current) { const c = hdCells(place.lon, place.lat); view.current?.setPlace({ ...c, name: shortLocationName(place.name) }); view.current?.home(); }
    if (!place) { setAll(true); view.current?.overview(); }
  }, [place]);
  const tap = useRef<(lon: number, lat: number) => void>(() => {});
  tap.current = (lon, lat) => {
    run.current.touched = true;
    const t = towns ? nearestTown(towns, lon, lat) : null, c = hdCells(lon, lat), cc = !hdInside(lon, lat) ? 0 : land ? land(c.x, c.y) : 1;
    if (!cc) return;   // the sand around the three countries carries no data
    const n = t ? (t.km < 3 ? shortName(t.place.name) : `Nähe ${shortName(t.place.name)}`) : 'Punkt auf der Karte';
    const l: Location = { name: n, lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, country: CC[cc] ?? 'DE' };
    tapped.current = l; cb.current.onPlace(l, true);
  };
  const flip = () => { run.current.touched = true; if (all && place) { setAll(false); view.current?.home(); } else { setAll(true); view.current?.overview(); } };

  // --- slider -------------------------------------------------------------------------------------------------------------------
  const drag = (e: React.PointerEvent<HTMLCanvasElement>) => { const s = cur.current.stack; if (s) setT(hdRibbonT(e.currentTarget, e.clientX)); };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { stop(); run.current.touched = true; run.current.drag = true; e.currentTarget.setPointerCapture(e.pointerId); drag(e); };
  const up = () => { if (run.current.drag) { run.current.drag = false; paint(); } };
  const keys = (e: React.KeyboardEvent) => {
    const k = ({ ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30 } as Record<string, number>)[e.key]; run.current.touched = true;
    if (k) { stop(); setT(Math.round(run.current.t / 5) * 5 + k); e.preventDefault(); } else if (e.key === 'Home') { stop(); setT(0); e.preventDefault(); }
  };
  const lx = useRef<HTMLButtonElement>(null), lb = useRef<HTMLButtonElement>(null);
  const showLegend = (v: boolean) => { setLegend(v); requestAnimationFrame(() => (v ? lx : lb).current?.focus({ preventScroll: true })); };

  return (
    <div className="hdr">
      <FeatureRail active="nowcast" onOpenFeature={onOpenFeature} onHome={onHome} navClass="hdr-rail" btnClass="hdr-rail-btn" activeClass="is-active" spacerClass="hdr-rail-spacer" />
      <main className="hdr-stage" ref={stage}>
        <div className="hdr-map" ref={host} role="region" aria-label="Radarkarte. Tippen wählt einen Ort." />
        <header className="hdr-top">
          <a className="hdr-tile" href="/" onClick={(e) => { e.preventDefault(); onHome(); }} aria-label="Zur Startseite von buscosun"><img src="/buscosun-mark.svg" width={26} height={26} alt="" /></a>
          <DashSearch label={name || 'Ort suchen'} onSelect={choose} />
          <ShareButton className="hdr-tile hdr-share" compact />
        </header>
        {legend ? (
          <section className="hdr-leg" aria-labelledby="hdr-lt">
            <h2 id="hdr-lt">Legende</h2><button type="button" className="hdr-lx" ref={lx} aria-label="Legende schließen" onClick={() => showLegend(false)}><Cross /></button>
            <h3>Regen <small>mm pro Stunde</small></h3>
            <div className="hdr-bar is-rain" /><p className="hdr-tk">{[['0,1', 0], ['0,5', 26], ['2', 48], ['10', 74], ['50', 100]].map(([n, x]) => <span key={n} style={{ left: `${x}%` }}>{n}</span>)}</p>
            <h3>Schnee <small>etwa cm pro Stunde</small></h3>
            <div className="hdr-bar is-snow" /><p className="hdr-tk">{[['0,1', 0], ['0,5', 41], ['1', 59], ['2', 77], ['5', 100]].map(([n, x]) => <span key={n} style={{ left: `${x}%` }}>{n}</span>)}</p>
            <ul><li><i className="is-mix" />Schneeregen</li><li><i className="is-line" />Anflug</li><li><i className="is-h1" />Hagel</li><li><i className="is-h2" />großer Hagel</li></ul>
          </section>
        ) : <button type="button" className="hdr-pill hdr-lb" ref={lb} onClick={() => showLegend(true)}>Legende</button>}
        <p className={`hdr-osm${legend ? ' is-open' : ''}`}><a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></p>
        {(place || !all) && <button type="button" className="hdr-pill hdr-all" onClick={flip}>{all ? 'Zurück' : 'Übersicht'}</button>}

        <section className="hdr-sheet" ref={sheet} aria-label="Regenradar">
          <div className="hdr-say" aria-live="polite"><h1>{text.h}</h1><p>{text.sub}</p></div>
          <div className="hdr-time">
            <div className="hdr-row">
              <button type="button" className="hdr-play" onClick={toggle} disabled={!ready} aria-label={playing ? 'Anhalten' : 'Abspielen'}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5v14l11-7z'} /></svg></button>
              <p className="hdr-clock"><b ref={clockEl}>–:––</b><span ref={what}><span /><span /></span></p>
              <button type="button" className="hdr-more" aria-haspopup="dialog" onClick={() => setMore(true)}>Mehr</button>
            </div>
            <canvas className="hdr-ribbon" ref={rib} role="slider" tabIndex={0} aria-label="Zeit" aria-valuemin={-120} aria-valuemax={120} aria-valuenow={0} onPointerDown={down} onPointerMove={(e) => { if (run.current.drag) drag(e); }} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} />
          </div>
          <div className="hdr-chips" role="group" aria-label="Niederschlagsart">
            {KINDS.map(([k, n, a, b]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => { run.current.touched = true; setKind(kind === k ? null : k); }}>
                <b>{n}</b><span>{chips ? chips[k] : '…'}</span><i className={`hdr-bar is-${k}`} /><small><em>{a}</em><em>{b}</em></small>
              </button>
            ))}
          </div>
        </section>
        {more && <HdMore hd={hd} line={line} onHd={setHd} onLine={setLine} onClose={() => setMore(false)} onOpen={onClassic} now={stack?.now ?? null} src={stack?.meta.src ?? null} />}
      </main>
    </div>
  );
}
