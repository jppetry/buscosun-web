/**
 * Autobahn page (audit/autobahn-neu.md). First the overview: all motorways on a dark map and as signs, from there in levels to one
 * motorway, a segment and a measuring point (`AbLevels.tsx`). Beside it "Meine Strecke": choose a way, read one word, drive it
 * through the windscreen, compare departures. Jams, accidents, closures and roadworks come from Die Autobahn GmbH through our own
 * data line (`road/tr/v1/`), road and weather from the measured slot, the hazards and buscosun Fusion.
 * The measuring view of before (`RoadPage`, 48-hour courses, hazard table, radar, official warnings) is the third tab.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FeatureRail, type RailFeature } from '../../nav/featureRail';
import { useAppNav } from '../../router/useAppNav';
import ShareButton from '../../share/ShareButton';
import { roadSegPath } from '../roadLink';
import { FUSION_NAME } from '../../pointForecast/fusion/fusionRelease';
import { AbPointPage, AbRoadPage, AbSegPage, AbStart } from './AbLevels';
import AbPicker from './AbPicker';
import { abCity } from './abCities';
import { useAbData, useAbRings, type AbData } from './abData';
import { AB_COLOR, drawBand, drawStrip, fit } from './abDraw';
import { abLook } from './abLook';
import { AB_NOW_DEAD_MS, abRoad, abServiceOk, clamp, type AbMsg, type AbPlace } from './abNet';
import { abMotorwayOf, abMotorways, abPoints, abSegName, type AbModel } from './abRoads';
import { AB_WORD, abAhead, abAnswer, abBest, abDur, abItems, abNum, abShares, abTime, type AbItem, type AbKnown } from './abSay';
import { abHere, abSigns, drawScene } from './abScene';
import { AB_SPEED, abDay, abEvents, abNameAt, abRoadOn, abSpot, abTrip, type AbDay, type AbTrip } from './abTrip';
import { AbOpen, Go, Icon, useSize } from './abUi';
import { AB_DEPARTURES, AB_OLD, AB_TRIP_URL, abLevelOf, abPointUrl, abRoadUrl, abSegUrl, abStartUrl, buildAbUrl, parseAbUrl } from './abUrl';
import { abWxAt } from './abWeather';
import './ab.css';

const HR = 3_600_000;
const KEEP = 'ab.trip';
const LIVE = ['stau', 'unfall', 'hin'];
const NONE: AbMsg[] = [];
const NO_IDS: string[] = [];

interface Ends { from: AbPlace; to: AbPlace }
const saved = (): Ends | null => {
  // This visit's trip first (also one from a shared link), then the last chosen one.
  try { const u = parseAbUrl(sessionStorage.getItem(KEEP) ?? localStorage.getItem(KEEP) ?? ''); return u.from && u.to ? { from: u.from, to: u.to } : null; } catch { return null; }
};
const example = (): Ends => ({ from: abCity('München') as AbPlace, to: abCity('Nürnberg') as AbPlace });

export interface AbShellProps { road: string | null; seg: string | null; search: string; /** changes with every navigation */ visit: string; onUrl: (url: string) => void; onOpen: (url: string, replace?: boolean) => void }
export default function AbShell({ road: roadSlug, seg: segSlug, search, visit, onUrl, onOpen }: AbShellProps) {
  const nav = useAppNav(), size = useSize();
  const place = useMemo(() => abLevelOf(roadSlug, segSlug, search), [roadSlug, segSlug, search]);
  const [ids, setIds] = useState<string[]>(NO_IDS), [back, setBack] = useState(false), turn = useCallback(() => setBack((b) => !b), []);
  const data = useAbData(ids, place.level === 'start' || place.level === 'road'), { net, now, tr, obs } = data;
  const known: AbKnown = useMemo(() => ({ live: abServiceOk(tr ?? null, 'warning', now), closed: abServiceOk(tr ?? null, 'closure', now), works: abServiceOk(tr ?? null, 'roadworks', now), gap: tr?.gap ?? [] }), [tr, now]);
  const msg = useMemo(() => (tr && !tr.killed ? tr.msg.filter((m) => (LIVE.includes(m.k) ? known.live : m.k === 'bau' || m.k === 'tag' ? known.works : known.closed)) : NONE), [tr, known]);

  // --- the motorways ---------------------------------------------------------------------------------
  const st = useMemo(() => (net ? abPoints(net, obs?.points ?? []) : new Map()), [net, obs]);
  const roads = useMemo(() => (net ? abMotorways(net, msg, known, st, now) : []), [net, msg, known, st, now]);
  const M: AbModel | null = useMemo(() => (net ? { net, now, slot: obs?.slotMs ?? null, msg, roads, st, wx: data.wx, fcOf: data.fcOf, hz: data.hz } : null), [net, now, obs, msg, roads, st, data.wx, data.fcOf, data.hz]);
  const onPoint = place.level === 'point' ? place.point : null, asked = place.level === 'start' || place.level === 'trip' ? null : place.road;
  const road = useMemo(() => {
    const named = abMotorwayOf(roads, asked);
    return onPoint && !named?.st.some((p) => p.id === onPoint) ? roads.find((r) => r.st.some((p) => p.id === onPoint)) ?? named : named;
  }, [roads, asked, onPoint]);
  const segment = place.level === 'segment' ? road?.seg.find((s) => s.id === place.seg) ?? null : null;
  const point = onPoint ? road?.st.find((p) => p.id === onPoint) ?? null : null;
  const roadIds = road?.cs.map((x) => x.c.id).join(',') ?? '';
  useEffect(() => { if (roadIds) setIds(roadIds.split(',')); }, [roadIds]);
  const rings = useAbRings(segment ? segment.st : point ? [point] : [], obs?.slot ?? null);
  const tone = useMemo(() => (M && road ? abLook(M, data.overview && now - data.overview.slotMs <= AB_NOW_DEAD_MS ? data.overview : null, road).tone : ''), [M, road, data.overview, now]);
  const loading = !data.ready || roadIds !== ids.join(',');
  // A segment that is not on this net (a short carriageway beside the line, a federal road) still has its page in the measuring view.
  const lost = place.level === 'segment' && !!net && !segment ? `${abSegUrl(place.seg)}?${AB_OLD}` : null;
  useEffect(() => { if (lost) onOpen(lost, true); }, [lost, onOpen]);

  const mine = useMemo(() => saved(), [visit]); // eslint-disable-line react-hooks/exhaustive-deps
  const tripUrl = mine ? buildAbUrl(mine) : AB_TRIP_URL, oldUrl = `${abStartUrl}${road ? `/${road.cs[0].c.id}` : ''}?${AB_OLD}`;
  const stand = tr && known.live ? `Verkehr ${abTime(tr.src.warning as number)} Uhr` : tr === undefined ? '' : 'Verkehr: keine Daten';
  const measured = obs ? `Fahrbahn ${abTime(obs.slotMs)} Uhr` : obs === undefined ? '' : 'Fahrbahn: keine Messung';
  const deep = place.level !== 'start' && place.level !== 'trip', here = segment ?? (point ? road?.seg.find((s) => s.st.some((p) => p.id === point.id)) ?? null : null);
  const wait = <main className="abx-wait"><p role="status">Wird geladen …</p></main>;
  const nothing = (text: string) => <main className="abx-wait"><h1>{text}</h1><p>Wähle eine Autobahn auf der Karte oder über ihr Schild.</p><Go to={abStartUrl} className="ab-btn">Alle Autobahnen</Go></main>;

  return (
    <AbOpen.Provider value={onOpen}>
      <div className="ab">
        <FeatureRail active={'road' as RailFeature} onOpenFeature={(id) => nav.openFeature(id)} onHome={nav.goHome} navClass="ab-rail" btnClass="ab-rail-btn" activeClass="is-active" spacerClass="ab-rail-spacer" />
        <div className="ab-page">
          <header className={`ab-head${deep ? ' is-deep' : ''}`}>
            <a className="ab-brand" href="/" onClick={(e) => { e.preventDefault(); nav.goHome(); }} aria-label="Zur Startseite"><img src="/buscosun-mark.svg" width={26} height={26} alt="" /><span>Autobahn</span></a>
            <nav aria-label="Ansichten">
              <Go to={abStartUrl} aria-current={place.level === 'trip' ? undefined : 'true'}>Alle Autobahnen</Go>
              <Go to={tripUrl} aria-current={place.level === 'trip' ? 'true' : undefined}>Meine Strecke</Go>
              <Go to={oldUrl}>Messwerte</Go>
            </nav>
            <span className="ab-stand">{[measured, stand].filter(Boolean).join(', ')}</span>
            <ShareButton className="ab-share" compact />
          </header>
          {deep && road && <nav className="abx-path" aria-label="Wo du bist">
            <Go to={abStartUrl}>Alle Autobahnen</Go><i />
            <Go to={abRoadUrl(road.id)} className={`is-sign ${tone ? `is-${tone}` : ''}`} aria-current={place.level === 'road' ? 'page' : undefined}>{road.road}</Go>
            {here && <><i /><Go to={abSegUrl(here.id)} aria-current={segment ? 'page' : undefined}>{abSegName(here, back)}</Go></>}
            {point && <><i /><Go to={abPointUrl(road.id, point.id)} aria-current="page">{point.n}</Go></>}
          </nav>}
          {data.netFailed && !net ? (
            <main className="ab-fail"><h1>Die Strecken sind nicht ladbar</h1><p>Prüfe die Verbindung und versuch es noch einmal.</p><button type="button" className="ab-btn" onClick={data.retryNet}>Noch einmal laden</button></main>
          ) : place.level === 'trip' ? (
            <Trip key={visit} data={data} known={known} msg={msg} size={size} search={search} ids={ids} setIds={setIds} onUrl={onUrl} />
          ) : place.level === 'start' ? (
            M ? <AbStart M={M} known={known} size={size} overview={data.overview} loading={tr === undefined || obs === undefined} trip={{ url: tripUrl, text: mine ? `${mine.from.n} nach ${mine.to.n}` : 'Start und Ziel wählen' }} /> : <AbStartWait />
          ) : !M || tr === undefined || lost ? wait
            : !road ? nothing('Diese Autobahn gibt es hier nicht')
              : place.level === 'point' ? (point ? <AbPointPage key={point.id} M={M} known={known} size={size} road={road} back={back} loading={loading} point={point} rings={rings} /> : obs === undefined ? wait : nothing(obs ? 'Diesen Messpunkt gibt es hier nicht' : 'Messwerte sind gerade nicht verfügbar'))
                : segment ? <AbSegPage key={segment.id} M={M} known={known} size={size} road={road} back={back} onTurn={turn} loading={loading} seg={segment} rings={rings} />
                  : <AbRoadPage key={road.id} M={M} known={known} size={size} road={road} back={back} onTurn={turn} loading={loading} overview={data.overview} />}
          {deep && road && <footer className="abx-foot"><Sources /></footer>}
        </div>
      </div>
    </AbOpen.Provider>
  );
}
const AbStartWait = () => <main className="abx-start"><section className="abx-map"><canvas aria-hidden="true" /></section><section className="abx-roads"><h1 role="status">Autobahnen werden geladen …</h1></section></main>;

const Sources = () => (
  <details><summary>Woher die Angaben kommen</summary>
    <p>Fahrbahn und Luft: Glättemeldeanlagen, Deutscher Wetterdienst, alle 15 Minuten. Prognose: {FUSION_NAME}, alle 5 km, stündlich. Glätte, Nebel, Seitenwind und die anderen Gefahren rechnet buscosun daraus nach festen Schwellen, tiefe Sonne aus Sonnenstand, Fahrtrichtung und Bewölkung.</p>
    <p>Stau, Unfall, Sperrung, Baustelle: Die Autobahn GmbH des Bundes (Autobahn App), alle 3 bis 60 Minuten neu gelesen und auf die Strecken gelegt. Sie meldet nicht jeden Stau. Strecken: © OpenStreetMap-Mitwirkende (ODbL) und © GeoBasis-DE / BKG (dl-de/by-2.0). Fahrzeit gerechnet mit Tempo {AB_SPEED} plus gemeldetem Zeitverlust.</p>
    <p>Die Bilder sind aus diesen Daten gezeichnet, es sind keine Kameras. Kein amtliches Warnprodukt. Messungen gelten für ihre Stelle, dazwischen kann es anders sein. Fahr so, wie du es vor dir siehst.</p></details>
);

/** "Meine Strecke": the way from A to B. */
function Trip({ data, known, msg, size, search, ids, setIds, onUrl }: { data: AbData; known: AbKnown; msg: readonly AbMsg[]; size: number; search: string; ids: readonly string[]; setIds: (ids: string[]) => void; onUrl: (url: string) => void }) {
  const { net, now } = data, first = useRef(parseAbUrl(search)).current;
  const start = useRef(first.from && first.to ? { from: first.from, to: first.to } : saved()).current;
  const [ends, setEnds] = useState<Ends>(start ?? example()), [sample, setSample] = useState(!start), [dep, setDep] = useState(first.dep), [side, setSide] = useState<'A' | 'B' | null>(null);
  const trip = useMemo(() => (net ? abTrip(net, ends.from, ends.to) : null), [net, ends]);
  useEffect(() => { if (trip) setIds([...new Set(trip.legs.map((l) => trip.net.c[l.c].id))]); }, [trip, setIds]);
  const events = useMemo(() => (trip ? abEvents(trip, msg) : []), [trip, msg]);
  const day = useMemo(() => (trip ? abDay(trip, events, data.wx, dep, now) : null), [trip, events, data.wx, dep, now]);
  const loading = !trip || !data.ready || data.tr === undefined || trip.legs.some((l) => !ids.includes(trip.net.c[l.c].id));

  useEffect(() => { onUrl(sample && !dep ? AB_TRIP_URL : buildAbUrl({ ...ends, dep })); }, [ends, dep, sample, onUrl]);
  useEffect(() => { if (!sample) try { sessionStorage.setItem(KEEP, buildAbUrl(ends).split('?')[1]); } catch { /* private mode */ } }, [ends, sample]);
  const choose = (e: Ends) => { setEnds(e); setSample(false); setDep(0); try { localStorage.setItem(KEEP, buildAbUrl(e).split('?')[1]); } catch { /* private mode */ } };
  const swap = () => { const e = { from: ends.to, to: ends.from }; if (sample) { setEnds(e); setDep(0); } else choose(e); };
  return (
    <main className="ab-trip">
      <section className="ab-ask" aria-label="Strecke">
        <div className="ab-sign">
          <button type="button" onClick={() => setSide('A')} disabled={!net}><small>Von</small><span>{ends.from.n}</span></button>
          <button type="button" className="ab-swap" aria-label="Richtung tauschen" onClick={swap}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 4v15m0 0-4-4m4 4 4-4M16 20V5m0 0-4 4m4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
          <button type="button" onClick={() => setSide('B')} disabled={!net}><small>Nach</small><span>{ends.to.n}</span></button>
          {trip && <div className="ab-via">über {roadsOf(trip).slice(0, 7).map((r, i) => <Go key={i} to={abRoadUrl(r.toLowerCase())} className="ab-sh">{abRoad(r)}</Go>)}{roadsOf(trip).length > 7 && ' …'}</div>}
        </div>
        {sample && <p className="ab-hint">Eine Beispielstrecke. Tippe auf „Von“ oder „Nach“ und wähle deine.</p>}
        <div className="ab-ans" aria-live="polite">
          {net && !trip ? <><h1><Icon k="none" size={42} />Kein Weg</h1><p>Zwischen diesen Orten führt keine durchgehende Autobahn. Wähle einen anderen Start oder ein anderes Ziel.</p></>
            : loading || !day || !trip ? <p className="ab-load" role="status">Strecke wird geprüft …</p> : <Answer trip={trip} day={day} known={known} />}
        </div>
      </section>
      {trip && day && <Drive key={`${trip.A.n}|${trip.B.n}|${trip.len}`} trip={trip} day={day} wx={data.wx} now={now} loading={loading} size={size} known={known} dep={dep} setDep={setDep} />}
      {side && net && <AbPicker net={net} side={side} onClose={() => setSide(null)} onPick={(p) => { setSide(null); choose(side === 'A' ? { from: p, to: ends.to } : { from: ends.from, to: p }); }} />}
    </main>
  );
}

const roadsOf = (t: AbTrip): string[] => t.legs.map((l) => t.net.c[l.c].road).filter((r, i, a) => r !== a[i - 1]);

function Answer({ trip, day, known }: { trip: AbTrip; day: AbDay; known: AbKnown }) {
  const a = abAnswer(trip, day, known);
  return <><h1><Icon k={a.icon} size={42} />{a.head}</h1><p>{a.why}</p><p className="abx-tr">{a.traffic.icon !== 'ok' && <Icon k={a.traffic.icon} size={24} />}<span>{a.traffic.icon !== 'ok' && <b>{a.traffic.head}. </b>}{a.traffic.why}</span></p><p className="ab-sum">{a.sum}</p></>;
}

const KEY: ReadonlyArray<readonly [string, string]> = [[AB_COLOR.dry as string, 'trocken'], [AB_COLOR.wet as string, 'nass'], [AB_COLOR.heavy as string, 'starker Regen'], [AB_COLOR.snow as string, 'Schnee'], [AB_COLOR.ice as string, 'Glätte möglich'], ['#C8261C', 'Stau, gesperrt'], ['#EDA21B', 'Baustelle']];
const Legend = () => <div className="ab-key">{KEY.map(([c, t]) => <span key={t}><i style={{ background: c, outline: t === 'Schnee' ? '1px solid #9FB3C4' : undefined }} />{t}</span>)}<span><i className="ab-nd" />keine Daten</span></div>;

interface DriveProps { trip: AbTrip; day: AbDay; wx: Parameters<typeof abRoadOn>[1]; now: number; loading: boolean; size: number; known: AbKnown; dep: number; setDep: (d: number) => void }
function Drive({ trip, day, wx, now, loading, size, known, dep, setDep }: DriveProps) {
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
        {detail && <Go to={detail} className="ab-link">Diesen Abschnitt genauer ansehen</Go>}{detail && <Go to={`${detail}?${AB_OLD}`} className="ab-link">Gefahren, 48 Stunden, amtliche Warnungen</Go>}
      </section>
      <section className="ab-stops"><h2>Auf deiner Strecke</h2>{loading ? <p>Wird geladen …</p> : <Stops items={items} known={known} dep={dep} time={day.at} onJump={jump} />}</section>
      <section className="ab-when"><h2>Wann losfahren?</h2><Departures trip={trip} wx={wx} now={now} dep={dep} setDep={setDep} size={size} loading={loading} /></section>
      <section className="ab-more">
        <details><summary>Alle Messstellen auf der Strecke</summary><Stations trip={trip} wx={wx} /></details>
        <Sources />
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
