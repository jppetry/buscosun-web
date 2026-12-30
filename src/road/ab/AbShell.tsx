/**
 * Autobahn page (audit/autobahn-neu.md) — "Ist meine Strecke frei?": choose a way, read one word, drive it through the windscreen,
 * compare departures; second tab: all motorways of Germany. Jams, accidents, closures and roadworks come from Die Autobahn GmbH
 * through our own data line (`road/tr/v1/`), road and weather from the measured slot, the hazards and buscosun Fusion.
 * The measuring view of before (`RoadPage`, 48-hour courses, hazard table, radar, official warnings) is the third tab.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FeatureRail, type RailFeature } from '../../nav/featureRail';
import { useAppNav } from '../../router/useAppNav';
import ShareButton from '../../share/ShareButton';
import { roadSegPath } from '../roadLink';
import { FUSION_NAME } from '../../pointForecast/fusion/fusionRelease';
import AbPicker from './AbPicker';
import { abCity } from './abCities';
import { useAbData } from './abData';
import { AB_COLOR, AB_ICON, abIconInk, abShields, drawBand, drawMap, drawStrip, fit, type AbHit } from './abDraw';
import { AB_NOW_DEAD_MS, abRoad, abServiceOk, abShort, clamp, type AbMsg, type AbNet, type AbPlace } from './abNet';
import { AB_WORD, abAhead, abAnswer, abBest, abDur, abItems, abNum, abShares, abTime, type AbIcon, type AbItem, type AbKnown } from './abSay';
import { abHere, abSigns, drawScene } from './abScene';
import { AB_SPEED, abAcute, abDay, abEvents, abNameAt, abRoadOn, abSpot, abTrip, type AbDay, type AbTrip } from './abTrip';
import { AB_DEPARTURES, AB_OLD, buildAbUrl, parseAbUrl } from './abUrl';
import { abWxAt } from './abWeather';
import './ab.css';

const HR = 3_600_000;
const KEEP = 'ab.trip';
const LIVE = ['stau', 'zu', 'unfall', 'hin'];
const NONE: AbMsg[] = [];

function Icon({ k, size = 40 }: { k: AbIcon; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill={AB_ICON[k][0]} /><path d={AB_ICON[k][1]} fill="none" stroke={abIconInk(k)} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
const saved = (): { from: AbPlace; to: AbPlace } | null => {
  // This visit's trip first (also one from a shared link), then the last chosen one.
  try { const u = parseAbUrl(sessionStorage.getItem(KEEP) ?? localStorage.getItem(KEEP) ?? ''); return u.from && u.to ? { from: u.from, to: u.to } : null; } catch { return null; }
};
/** Redraws when the width or the web font changes. */
function useSize(): number {
  const [n, set] = useState(0);
  useEffect(() => {
    let w = window.innerWidth;
    const f = () => { if (window.innerWidth !== w) { w = window.innerWidth; set((x) => x + 1); } };
    window.addEventListener('resize', f);
    void document.fonts?.load("600 16px 'League Spartan'").then(() => set((x) => x + 1), () => { /* system font stays */ });
    return () => window.removeEventListener('resize', f);
  }, []);
  return n;
}

export interface AbShellProps { corridor: string | null; search: string; onUrl: (url: string) => void; onOpen: (url: string) => void }
export default function AbShell({ corridor, search, onUrl, onOpen }: AbShellProps) {
  const nav = useAppNav(), size = useSize();
  const first = useRef(parseAbUrl(search)).current;
  const start = useRef(first.from && first.to ? { from: first.from, to: first.to } : corridor ? null : saved()).current;
  /** `null` = the trip follows from the corridor in the address, once the net is there. */
  const [ends, setEnds] = useState<{ from: AbPlace; to: AbPlace } | null>(start ?? (corridor ? null : { from: abCity('München') as AbPlace, to: abCity('Nürnberg') as AbPlace }));
  const [example, setExample] = useState(!start && !corridor);
  const [viaPath, setViaPath] = useState<string | null>(start ? null : corridor);
  const [all, setAll] = useState(first.all), [dep, setDep] = useState(first.dep), [side, setSide] = useState<'A' | 'B' | null>(null);

  // --- the way -----------------------------------------------------------------------------------
  const [ids, setIds] = useState<string[]>([]);
  const data = useAbData(ids, all), { net, now } = data;
  const known: AbKnown = useMemo(() => ({ live: abServiceOk(data.tr ?? null, 'warning', now), closed: abServiceOk(data.tr ?? null, 'closure', now), works: abServiceOk(data.tr ?? null, 'roadworks', now), gap: data.tr?.gap ?? [] }), [data.tr, now]);
  const msg = useMemo(() => (data.tr && !data.tr.killed ? data.tr.msg.filter((m) => (LIVE.includes(m.k) && m.k !== 'zu' ? known.live : m.k === 'bau' || m.k === 'tag' ? known.works : known.closed)) : NONE), [data.tr, known]);
  const msgRef = useRef(msg);
  msgRef.current = msg;
  /** A whole motorway: driven the way that has the trouble, else in the direction of the corridor. */
  const along = useCallback((n: AbNet, id: string) => {
    const c = n.c.find((q) => q.id === id);
    if (!c) return null;
    const back = msgRef.current.find((m) => m.c === id && LIVE.includes(m.k) && m.d)?.d === -1;
    const x: AbPlace = { n: abShort(c.from), c: c.id, k: 0 }, y: AbPlace = { n: abShort(c.to), c: c.id, k: c.len };
    return back ? { from: y, to: x } : { from: x, to: y };
  }, []);
  useEffect(() => {
    if (ends || !net || !viaPath || data.tr === undefined) return;
    const e = along(net, viaPath);
    if (e) setEnds(e); else { setViaPath(null); setExample(true); setEnds({ from: abCity('München') as AbPlace, to: abCity('Nürnberg') as AbPlace }); }
  }, [ends, net, viaPath, along, data.tr]);

  const trip = useMemo(() => (net && ends ? abTrip(net, ends.from, ends.to) : null), [net, ends]);
  useEffect(() => { if (trip) setIds([...new Set(trip.legs.map((l) => trip.net.c[l.c].id))]); }, [trip]);
  const events = useMemo(() => (trip ? abEvents(trip, msg) : []), [trip, msg]);
  const day = useMemo(() => (trip ? abDay(trip, events, data.wx, dep, now) : null), [trip, events, data.wx, dep, now]);
  const loading = !trip || !data.ready || data.tr === undefined || ids.some((i) => !trip.legs.some((l) => trip.net.c[l.c].id === i));

  // --- address -------------------------------------------------------------------------------------
  useEffect(() => { if (ends) onUrl(example && !dep && !all ? '/autobahnwetter' : buildAbUrl({ ...ends, dep, all }, viaPath)); }, [ends, dep, all, viaPath, example, onUrl]);
  useEffect(() => { if (ends && !example && !viaPath) try { sessionStorage.setItem(KEEP, buildAbUrl({ ...ends, dep: 0, all: false }, null).split('?')[1] ?? ''); } catch { /* private mode */ } }, [ends, example, viaPath]);
  const choose = useCallback((e: { from: AbPlace; to: AbPlace }, path: string | null = null) => {
    setEnds(e); setViaPath(path); setExample(false); setDep(0);
    if (!path) try { localStorage.setItem(KEEP, buildAbUrl({ ...e, dep: 0, all: false }, null).split('?')[1] ?? ''); } catch { /* private mode */ }
  }, []);
  const swap = () => { if (ends) { const e = { from: ends.to, to: ends.from }; if (viaPath) choose(e); else { setEnds(e); setDep(0); if (!example) choose(e); } } };
  const openRoad = useCallback((ci: number) => { if (!net) return; const e = along(net, net.c[ci].id); if (e) { choose(e, net.c[ci].id); setAll(false); window.scrollTo(0, 0); } }, [net, along, choose]);

  const old = (id: string | null) => `/autobahnwetter${id ? `/${id}` : ''}?${AB_OLD}`;
  const go = (url: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onOpen(url); };
  const stand = data.tr && known.live ? `Verkehr ${abTime(data.tr.src.warning as number)} Uhr` : data.tr === undefined ? '' : 'Verkehr: keine Daten';
  const measured = data.obs ? `Fahrbahn ${abTime(data.obs.slotMs)} Uhr` : data.obs === undefined ? '' : 'Fahrbahn: keine Messung';

  return (
    <div className="ab">
      <FeatureRail active={'road' as RailFeature} onOpenFeature={(id) => nav.openFeature(id)} onHome={nav.goHome} navClass="ab-rail" btnClass="ab-rail-btn" activeClass="is-active" spacerClass="ab-rail-spacer" />
      <div className="ab-page">
        <header className="ab-head">
          <a className="ab-brand" href="/" onClick={(e) => { e.preventDefault(); nav.goHome(); }} aria-label="Zur Startseite"><img src="/buscosun-mark.svg" width={26} height={26} alt="" /><span>Autobahn</span></a>
          <nav aria-label="Ansichten">
            <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>Meine Strecke</button>
            <button type="button" aria-pressed={all} onClick={() => setAll(true)}>Alle Autobahnen</button>
            <a href={old(viaPath)} onClick={go(old(viaPath))}>Messwerte</a>
          </nav>
          <span className="ab-stand">{[stand, measured].filter(Boolean).join(', ')}</span>
          <ShareButton className="ab-share" compact />
        </header>
        {data.netFailed && !net ? (
          <main className="ab-fail"><h1>Die Strecken sind nicht ladbar</h1><p>Prüfe die Verbindung und versuch es noch einmal.</p><button type="button" className="ab-btn" onClick={data.retryNet}>Noch einmal laden</button></main>
        ) : all ? (
          <AllRoads net={net} msg={msg} known={known} overview={data.overview} now={now} size={size} onOpen={openRoad} />
        ) : (
          <main className="ab-trip">
            <section className="ab-ask" aria-label="Strecke">
              <div className="ab-sign">
                <button type="button" onClick={() => setSide('A')} disabled={!net}><small>Von</small><span>{ends?.from.n ?? '…'}</span></button>
                <button type="button" className="ab-swap" aria-label="Richtung tauschen" onClick={swap} disabled={!ends}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 4v15m0 0-4-4m4 4 4-4M16 20V5m0 0-4 4m4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
                <button type="button" onClick={() => setSide('B')} disabled={!net}><small>Nach</small><span>{ends?.to.n ?? '…'}</span></button>
                {trip && <div className="ab-via">über {roadsOf(trip).slice(0, 7).map((r, i) => <span key={i} className="ab-sh">{abRoad(r)}</span>)}{roadsOf(trip).length > 7 && ' …'}</div>}
              </div>
              {example && <p className="ab-hint">Eine Beispielstrecke. Tippe auf „Von“ oder „Nach“ und wähle deine.</p>}
              <div className="ab-ans" aria-live="polite">
                {net && ends && !trip ? <><h1><Icon k="none" size={42} />Kein Weg</h1><p>Zwischen diesen Orten führt keine durchgehende Autobahn. Wähle einen anderen Start oder ein anderes Ziel.</p></>
                  : loading || !day || !trip ? <p className="ab-load" role="status">Strecke wird geprüft …</p> : <Answer trip={trip} day={day} known={known} />}
              </div>
            </section>
            {trip && day && <Drive key={`${trip.A.n}|${trip.B.n}|${trip.len}`} trip={trip} day={day} wx={data.wx} now={now} loading={loading} size={size} known={known} dep={dep} setDep={setDep} go={go} />}
          </main>
        )}
      </div>
      {side && net && <AbPicker net={net} side={side} onClose={() => setSide(null)} onPick={(p) => { setSide(null); if (ends) choose(side === 'A' ? { from: p, to: ends.to } : { from: ends.from, to: p }); }} />}
    </div>
  );
}

const roadsOf = (t: AbTrip): string[] => t.legs.map((l) => t.net.c[l.c].road).filter((r, i, a) => r !== a[i - 1]);

function Answer({ trip, day, known }: { trip: AbTrip; day: AbDay; known: AbKnown }) {
  const a = abAnswer(trip, day, known);
  return <><h1><Icon k={a.icon} size={42} />{a.head}</h1><p>{a.why}</p><p>{a.road}</p><p className="ab-sum">{a.sum}</p></>;
}

const KEY: ReadonlyArray<readonly [string, string]> = [[AB_COLOR.dry as string, 'trocken'], [AB_COLOR.wet as string, 'nass'], [AB_COLOR.heavy as string, 'starker Regen'], [AB_COLOR.snow as string, 'Schnee'], [AB_COLOR.ice as string, 'Glätte möglich'], ['#C8261C', 'Stau, gesperrt'], ['#EDA21B', 'Baustelle']];
const Legend = () => <div className="ab-key">{KEY.map(([c, t]) => <span key={t}><i style={{ background: c, outline: t === 'Schnee' ? '1px solid #9FB3C4' : undefined }} />{t}</span>)}<span><i className="ab-nd" />keine Daten</span></div>;

interface DriveProps { trip: AbTrip; day: AbDay; wx: Parameters<typeof abRoadOn>[1]; now: number; loading: boolean; size: number; known: AbKnown; dep: number; setDep: (d: number) => void; go: (url: string) => (e: React.MouseEvent) => void }
function Drive({ trip, day, wx, now, loading, size, known, dep, setDep, go }: DriveProps) {
  const cv = useRef<HTMLCanvasElement>(null), strip = useRef<HTMLCanvasElement>(null), scene = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false);
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion:reduce)').matches, []);
  const signs = useMemo(() => abSigns(trip, day), [trip, day]);
  const items = useMemo(() => abItems(trip, day), [trip, day]);
  const spot = abSpot(trip, at), t = day.at(at), cur = abWxAt(trip.net.c[spot.c], wx(trip.net.c[spot.c].id), spot.k, t, now), ahead = loading ? null : abAhead(day, at), here = abHere(trip, at);
  // The picture runs on its own clock; React only follows every 160 ms.
  const live = useRef({ trip, day, signs, cur, at, playing });
  Object.assign(live.current, { trip, day, signs, cur });
  if (!playing) live.current.at = at;
  live.current.playing = playing;
  const raf = useRef(0), seen = useRef(true);
  const kick = useCallback(() => {
    if (raf.current) return;
    let last = 0, told = 0;
    const tick = (tm: number) => {
      raf.current = 0;
      const L = live.current, dt = last ? Math.min(80, tm - last) : 0;
      last = tm;
      if (L.playing) {
        L.at = Math.min(L.trip.len, L.at + (dt / 1000) * clamp(L.trip.len / 70, 1.6, 6));
        if (L.at >= L.trip.len) { L.playing = false; setPlaying(false); setAt(L.at); } else if (tm - told > 160) { told = tm; setAt(L.at); }
      }
      if (cv.current) drawScene(cv.current, { trip: L.trip, day: L.day, signs: L.signs, at: L.at, cur: L.cur, tm, still });
      const moving = L.playing || (!still && ((L.cur.rr ?? 0) >= 0.1 || L.day.ev.some((e) => (e.k === 'hin' || e.k === 'unfall') && Math.abs(e.r0 - L.at) < 8)));
      if (seen.current && moving && document.visibilityState === 'visible') raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [still]);
  useEffect(() => { kick(); });
  useEffect(() => {
    const o = new IntersectionObserver((e) => { seen.current = e[0].isIntersecting; if (seen.current) kick(); });
    if (cv.current) o.observe(cv.current);
    document.addEventListener('visibilitychange', kick);
    return () => { o.disconnect(); document.removeEventListener('visibilitychange', kick); cancelAnimationFrame(raf.current); raf.current = 0; };
  }, [kick]);
  useLayoutEffect(() => { if (strip.current) drawStrip(strip.current, trip, day, at); }, [trip, day, at, size]);

  const move = (r: number) => { setPlaying(false); live.current.playing = false; setAt(clamp(r, 0, trip.len)); };
  const jump = (r: number) => { move(Math.max(0, r - 1.5)); scene.current?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); };
  const drag = useRef<[number, number] | null>(null);
  const play = () => { if (!playing && at >= trip.len - 1) { setAt(0); live.current.at = 0; } setPlaying((p) => !p); };
  const next = trip.towns.find((x) => x[0] > at + 4)?.[1] ?? trip.B.n;
  const detail = here.seg ? roadSegPath(here.seg) : null;
  return (
    <>
      <section className="ab-drive" aria-label="Blick auf die Strecke">
        <div className="ab-scene" ref={scene}>
          <canvas ref={cv} role="img" aria-label={`Blick durch die Windschutzscheibe bei ${abNameAt(trip, at)}: ${AB_WORD[cur.s]}`}
            onPointerDown={(e) => { drag.current = [e.clientX, at]; }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
            onPointerMove={(e) => { if (drag.current && e.buttons) move(drag.current[1] + ((drag.current[0] - e.clientX) / e.currentTarget.clientWidth) * 40); }} />
          <div className="ab-here"><span className="ab-sh">{abRoad(here.road)}</span> <b>{abNameAt(trip, at)}</b><small>{abTime(t)} Uhr<span>, Richtung {next}</span></small></div>
          {ahead && <div className="ab-ahead">{ahead.head}<br />{ahead.far}</div>}
          <button type="button" className="ab-play" onClick={play}>{playing ? 'Anhalten' : at >= trip.len - 1 ? 'Noch einmal abfahren' : at > 1 ? 'Weiterfahren' : 'Strecke abfahren'}</button>
        </div>
        <div className="ab-strip"><canvas ref={strip} aria-hidden="true" /><input type="range" min={0} max={1000} value={Math.round((at / trip.len) * 1000)} aria-label="Stelle auf der Strecke" aria-valuetext={`Kilometer ${Math.round(at)}, ${abNameAt(trip, at)}`} onChange={(e) => move((Number(e.target.value) / 1000) * trip.len)} /></div>
        <Legend />
        <div className="ab-hud">
          <Cell name="Fahrbahn" value={AB_WORD[cur.s]} note={cur.rs == null ? 'Temperatur: keine Daten' : `${abNum(cur.rs, 1)} °C ${cur.measured ? 'gemessen' : 'berechnet'}`} />
          <Cell name="Luft" value={cur.t == null ? '–' : `${abNum(cur.t, 1)} °C`} />
          <Cell name={(cur.sn ?? 0) >= 50 && (cur.rr ?? 0) >= 0.05 ? 'Schneefall' : 'Regen'} value={cur.rr == null ? '–' : cur.rr < 0.05 ? 'keiner' : `${abNum(cur.rr, 1)} mm/h`} note={cur.pp == null ? '' : `${cur.pp} % Risiko`} />
          <Cell name="Böen" value={cur.fx == null ? '–' : `${cur.fx} km/h`} />
          <Cell name="Sicht" value={cur.vs == null ? '–' : cur.vs >= 9.9 ? 'über 10 km' : cur.vs < 1 ? `${Math.round(cur.vs * 1000)} m` : `${abNum(cur.vs, cur.vs < 3 ? 1 : 0)} km`} />
        </div>
        {detail && <a className="ab-link" href={detail} onClick={go(detail)}>Alles zu dieser Stelle: Gefahren, 48 Stunden, amtliche Warnungen</a>}
      </section>
      <section className="ab-stops"><h2>Auf deiner Strecke</h2>{loading ? <p>Wird geladen …</p> : <Stops items={items} known={known} dep={dep} time={day.at} onJump={jump} />}</section>
      <section className="ab-when"><h2>Wann losfahren?</h2><Departures trip={trip} wx={wx} now={now} dep={dep} setDep={setDep} size={size} loading={loading} /></section>
      <section className="ab-more">
        <details><summary>Alle Messstellen auf der Strecke</summary><Stations trip={trip} wx={wx} /></details>
        <details><summary>Woher die Angaben kommen</summary>
          <p>Stau, Unfall, Sperrung, Baustelle: Die Autobahn GmbH des Bundes (Autobahn App), alle 3 bis 60 Minuten neu gelesen und auf die Strecken gelegt. Sie meldet nicht jeden Stau.</p>
          <p>Fahrbahn und Luft: Glättemeldeanlagen, Deutscher Wetterdienst, alle 15 Minuten. Prognose: {FUSION_NAME}, alle 5 km, stündlich. Strecken: © OpenStreetMap-Mitwirkende (ODbL) und © GeoBasis-DE / BKG (dl-de/by-2.0). Fahrzeit gerechnet mit Tempo {AB_SPEED} plus gemeldetem Zeitverlust.</p>
          <p>Das Bild ist aus diesen Daten gezeichnet, es ist keine Kamera. Kein amtliches Warnprodukt. Messungen gelten für ihre Stelle, dazwischen kann es anders sein. Fahr so, wie du es vor dir siehst.</p></details>
      </section>
    </>
  );
}
const Cell = ({ name, value, note = '' }: { name: string; value: string; note?: string }) => <div><small>{name}</small><b>{value}</b><em>{note}</em></div>;

function Stops({ items, known, dep, time, onJump }: { items: ReturnType<typeof abItems>; known: AbKnown; dep: number; time: (r: number) => number; onJump: (r: number) => void }) {
  const [open, setOpen] = useState<'works' | 'ramps' | null>(null);
  const row = (x: AbItem, i: number) => <button key={`${x.r}-${i}`} type="button" className="ab-it" onClick={() => onJump(x.r)}><Icon k={x.icon} /><b>{x.head}</b><time>{abTime(time(x.r))}</time><span>{x.sub}</span></button>;
  const group = (id: 'works' | 'ramps', list: AbItem[], head: string, sub: string) => list.length > 0 && (
    <>
      <button type="button" className="ab-it" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}><Icon k={list[0].icon} /><b>{head}</b><time /><span>{sub}{open === id ? 'zuklappen' : 'antippen zum Ansehen'}</span></button>
      {open === id && <div className="ab-sub">{list.map(row)}</div>}
    </>
  );
  const missing = [...(known.live || dep ? [] : ['Stau und Unfälle']), ...(known.closed ? [] : ['Sperrungen']), ...(known.works ? [] : ['Baustellen'])];
  const nothing = !items.main.length && !items.works.length && !items.ramps.length;
  return (
    <>
      {items.main.map(row)}
      {group('works', items.works, `${items.works.length} ${items.works.length === 1 ? 'Baustelle' : 'Baustellen'}`, `zusammen ${items.worksKm} km, `)}
      {group('ramps', items.ramps, `${items.ramps.length} ${items.ramps.length === 1 ? 'Auf- oder Abfahrt zu' : 'Auf- und Abfahrten zu'}`, '')}
      {nothing && !missing.length && <p>Nichts, was dich aufhält.</p>}
      {missing.length > 0 && <p>{missing.join(', ')}: keine Daten.</p>}
    </>
  );
}

const Departures = memo(function Departures({ trip, wx, now, dep, setDep, size, loading }: { trip: AbTrip; wx: Parameters<typeof abRoadOn>[1]; now: number; dep: number; setDep: (d: number) => void; size: number; loading: boolean }) {
  const rows = useMemo(() => AB_DEPARTURES.map((o) => abRoadOn(trip, wx, (r) => now + o * HR + (r / AB_SPEED) * HR, now)), [trip, wx, now]);
  const box = useRef<HTMLDivElement>(null), best = abBest(rows);
  useLayoutEffect(() => { box.current?.querySelectorAll('canvas').forEach((c, i) => { const f = fit(c); if (f && rows[i]) drawBand(f[0], 0, 0, f[1], f[2], rows[i], trip.len); }); }, [rows, size, trip]);
  const none = rows.every((r) => r.every((w) => w.s === 'none'));
  return (
    <>
      <p>{loading ? 'Die Prognose wird geladen …' : none ? 'Für diese Strecke gibt es gerade keine Prognose.' : best ? `Am ruhigsten ab ${abTime(now + AB_DEPARTURES[best] * HR)} Uhr. Jede Zeile zeigt die Fahrbahn, wenn du dort ankommst.` : 'Später wird es nicht besser. Jede Zeile zeigt die Fahrbahn, wenn du dort ankommst.'}</p>
      <div ref={box}>
        {AB_DEPARTURES.map((o, i) => (
          <button key={o} type="button" className="ab-dep" aria-pressed={o === dep} onClick={() => setDep(o)}>
            <span><b>{o ? abTime(now + o * HR) : 'Jetzt'}</b><small>{o ? `in ${abDur(o)}` : abTime(now)}</small></span><canvas /><span className={best && i === best ? 'is-best' : ''}>{loading ? '' : abShares(rows[i])}</span>
          </button>
        ))}
      </div>
    </>
  );
});

const CLS: Readonly<Record<string, string>> = { dry: 'trocken', wet: 'nass', ice: 'Glätte gemessen', frost: 'Frostgefahr', unknown: 'nicht gemessen' };
function Stations({ trip, wx }: { trip: AbTrip; wx: Parameters<typeof abRoadOn>[1] }) {
  const rows = trip.legs.flatMap((l) => {
    const lo = Math.min(l.a, l.b), hi = Math.max(l.a, l.b), c = trip.net.c[l.c];
    return (wx(c.id)?.st ?? []).filter((s) => s.k >= lo && s.k <= hi).map((s) => ({ r: l.r + Math.abs(s.k - l.a), road: c.road, s }));
  }).sort((a, b) => a.r - b.r);
  if (!rows.length) return <p>Auf dieser Strecke liegt gerade keine Messung vor.</p>;
  return (
    <div className="ab-scroll"><table><thead><tr><th>Stelle</th><th>Fahrbahn</th><th>Belag</th><th>Luft</th><th>Böe</th></tr></thead><tbody>
      {rows.map(({ r, road, s }) => <tr key={`${s.id}-${r}`}><td>{abRoad(road)} {s.n}</td><td>{CLS[s.cls] ?? 'keine Daten'}</td><td>{s.rs == null ? '–' : `${abNum(s.rs, 1)} °C`}</td><td>{s.ta == null ? '–' : `${abNum(s.ta, 1)} °C`}</td><td>{s.wg == null ? '–' : `${s.wg} km/h`}</td></tr>)}
    </tbody></table></div>
  );
}

function AllRoads({ net, msg, known, overview, now, size, onOpen }: { net: AbNet | null; msg: readonly AbMsg[]; known: AbKnown; overview: ReturnType<typeof useAbData>['overview']; now: number; size: number; onOpen: (ci: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), hits = useRef<AbHit[]>([]), [tip, setTip] = useState('');
  const states = overview && now - overview.slotMs <= AB_NOW_DEAD_MS ? overview : null;
  const alive = useMemo(() => msg.filter((m) => !m.t || m.t.some(([a, b]) => now >= a && now < b)), [msg, now]);
  useLayoutEffect(() => { if (cv.current && net) hits.current = drawMap(cv.current, net, states, alive, net.de ?? [], now); }, [net, states, alive, now, size]);
  const shields = useMemo(() => (net ? abShields(net, msg, known, now) : []), [net, msg, known, now]);
  const find = (e: React.MouseEvent, max: number): number => {
    const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    let best = max, ci = -1;
    for (const [u, v, c] of hits.current) { const d = Math.hypot(u - x, v - y); if (d < best) { best = d; ci = c; } }
    return ci;
  };
  const openNumber = (road: string) => {
    if (!net) return;
    const own = net.c.map((c, i) => ({ c, i })).filter((x) => abRoad(x.c.road) === road);
    const hot = LIVE.map((k) => alive.find((m) => m.k === k && abAcute(m, now) && own.some((x) => x.c.id === m.c))).find(Boolean);
    onOpen(hot ? net.c.findIndex((c) => c.id === hot.c) : own.reduce((a, x) => (x.c.len > a.c.len ? x : a)).i);
  };
  const busy = shields.filter((s) => s.tone === 'zu' || s.tone === 'warn').length, ok = known.live && known.closed;
  return (
    <main className="ab-all">
      <section className="ab-mapbox">
        <canvas ref={cv} role="img" aria-label="Karte aller Autobahnen in Deutschland" onClick={(e) => { const i = find(e, 26); if (i >= 0) onOpen(i); }} onMouseMove={(e) => { const i = find(e, 20); setTip(i < 0 || !net ? '' : `${abRoad(net.c[i].road)} ${net.c[i].from} bis ${net.c[i].to}`); }} onMouseLeave={() => setTip('')} />
        {tip && <div className="ab-tip">{tip}</div>}
      </section>
      <section className="ab-roads">
        <h1>{!net ? 'Autobahnen werden geladen …' : ok ? (busy ? `Auf ${busy} von ${shields.length} Autobahnen hakt es` : 'Auf keiner Autobahn hakt es') : 'Fahrbahn auf allen Autobahnen'}</h1>
        <p>{ok ? 'Frei heißt: kein Stau, kein Unfall, keine Sperrung gemeldet. ' : known.live ? 'Sperrungen: keine Daten. ' : known.closed ? 'Stau und Unfälle: keine Daten. ' : 'Stau und Sperrungen: keine Daten. '}Tippe eine Autobahn an, hier oder auf der Karte.</p>
        <Legend />
        {overview !== undefined && !states && <p>Der Zustand der Fahrbahnen ist gerade nicht verfügbar.</p>}
        <div className="ab-shields">{shields.map((s) => <button key={s.road} type="button" className={s.tone ? `is-${s.tone}` : ''} onClick={() => openNumber(s.road)}>{s.road}<small>{s.word}</small></button>)}</div>
      </section>
    </main>
  );
}
