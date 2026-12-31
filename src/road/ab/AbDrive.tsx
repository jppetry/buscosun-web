/**
 * Autobahn page — the chosen way through the windscreen (`&fahrt=1`): one word as the answer, the drive with its strip, what lies on
 * the way, all departures and all measuring stations. Opened from "Meine Strecke" (`AbWay.tsx`).
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { roadSegPath } from '../roadLink';
import { FUSION_NAME } from '../../pointForecast/fusion/fusionRelease';
import AbPicker from './AbPicker';
import type { AbData } from './abData';
import { AB_COLOR, drawBand, drawStrip, fit } from './abDraw';
import { abAddRecent, abExample, abSave, abSaved, abVisit, type AbEnds } from './abKeep';
import { abRoad, clamp, type AbMsg } from './abNet';
import { AB_WORD, abAhead, abAnswer, abBest, abDur, abItems, abNum, abShares, abTime, type AbItem, type AbKnown } from './abSay';
import { abHere, abSigns, drawScene } from './abScene';
import { AB_SPEED, abDay, abEvents, abNameAt, abRoadOn, abRoadsOf, abSpot, abWays, type AbDay, type AbTrip } from './abTrip';
import { Glyph, Go, Icon } from './abUi';
import { AB_DEPARTURES, AB_DRIVE_URL, AB_OLD, abRoadUrl, buildAbUrl, parseAbUrl } from './abUrl';
import { abWxAt } from './abWeather';

const HR = 3_600_000;

export const Sources = () => (
  <details><summary>Woher die Angaben kommen</summary>
    <p>Fahrbahn und Luft: Glättemeldeanlagen, Deutscher Wetterdienst, alle 15 Minuten. Prognose: {FUSION_NAME}, alle 5 km, stündlich. Glätte, Nebel, Seitenwind und die anderen Gefahren rechnet buscosun daraus nach festen Schwellen, tiefe Sonne aus Sonnenstand, Fahrtrichtung und Bewölkung.</p>
    <p>Stau, Unfall, Sperrung, Baustelle: Die Autobahn GmbH des Bundes (Autobahn App), alle 3 bis 60 Minuten neu gelesen und auf die Strecken gelegt. Sie meldet nicht jeden Stau. Strecken: © OpenStreetMap-Mitwirkende (ODbL) und © GeoBasis-DE / BKG (dl-de/by-2.0). Fahrzeit gerechnet mit Tempo {AB_SPEED} plus gemeldetem Zeitverlust.</p>
    <p>Die Bilder sind aus diesen Daten gezeichnet, es sind keine Kameras. Kein amtliches Warnprodukt. Messungen gelten für ihre Stelle, dazwischen kann es anders sein. Fahr so, wie du es vor dir siehst.</p></details>
);

export default function AbDrive({ data, known, msg, size, search, ids, setIds, onUrl }: { data: AbData; known: AbKnown; msg: readonly AbMsg[]; size: number; search: string; ids: readonly string[]; setIds: (ids: string[]) => void; onUrl: (url: string) => void }) {
  const { net, now } = data, first = useRef(parseAbUrl(search)).current;
  const start = useRef(first.from && first.to ? { from: first.from, to: first.to } : abSaved()).current;
  const [ends, setEnds] = useState<AbEnds>(start ?? abExample()), [sample, setSample] = useState(!start), [dep, setDep] = useState(first.dep), [way, setWay] = useState<0 | 1>(first.way), [side, setSide] = useState<'A' | 'B' | null>(null);
  const trips = useMemo(() => (net ? abWays(net, ends.from, ends.to) : []), [net, ends]), sel: 0 | 1 = trips[way] ? way : 0, trip = (trips[sel] as AbTrip | undefined) ?? null;
  useEffect(() => { if (trip) setIds([...new Set(trip.legs.map((l) => trip.net.c[l.c].id))]); }, [trip, setIds]);
  const events = useMemo(() => (trip ? abEvents(trip, msg) : []), [trip, msg]);
  const day = useMemo(() => (trip ? abDay(trip, events, data.wx, dep, now) : null), [trip, events, data.wx, dep, now]);
  const loading = !trip || !data.ready || data.tr === undefined || trip.legs.some((l) => !ids.includes(trip.net.c[l.c].id));

  // Before the net is there nobody knows whether a second way exists: the address keeps what it asked for.
  const asked = net ? sel : way;
  useEffect(() => { onUrl(sample && !dep && !asked ? AB_DRIVE_URL : buildAbUrl({ ...ends, dep, way: asked, drive: true })); }, [ends, dep, asked, sample, onUrl]);
  useEffect(() => { if (!sample) abVisit(ends); }, [ends, sample]);
  const choose = (e: AbEnds) => { setEnds(e); setSample(false); setDep(0); setWay(0); abSave(e); };
  const swap = () => { const e = { from: ends.to, to: ends.from }; if (sample) { setEnds(e); setDep(0); setWay(0); } else choose(e); };
  const via = trip ? abRoadsOf(trip) : [];
  return (
    <main className="ab-trip">
      <section className="ab-ask" aria-label="Strecke">
        <div className="abt-ends"><button type="button" disabled={!net} onClick={() => setSide('A')}><small>Von</small><span>{ends.from.n}</span></button><button type="button" disabled={!net} onClick={() => setSide('B')}><small>Nach</small><span>{ends.to.n}</span></button><button type="button" className="is-swap" aria-label="Richtung tauschen" onClick={swap}><Glyph k="swap" /></button></div>
        {via.length > 0 && <p className="ab-via">über {via.slice(0, 7).map((r, i) => <Go key={i} to={abRoadUrl(r.toLowerCase())} className="abt-sg">{abRoad(r)}</Go>)}{via.length > 7 && ' …'}</p>}
        {sample && <p className="ab-hint">Eine Beispielstrecke. Tippe auf „Von“ oder „Nach“ und wähle deine.</p>}
        <div className="ab-ans" aria-live="polite">
          {net && !trip ? <><h1><Icon k="none" size={42} />Kein Weg</h1><p>Zwischen diesen Orten führt keine durchgehende Autobahn. Wähle einen anderen Start oder ein anderes Ziel.</p></>
            : loading || !day || !trip ? <p className="ab-load" role="status">Strecke wird geprüft …</p> : <Answer trip={trip} day={day} known={known} />}
        </div>
      </section>
      {trip && day && <Drive key={`${trip.A.n}|${trip.B.n}|${trip.len}`} trip={trip} day={day} wx={data.wx} now={now} loading={loading} size={size} known={known} dep={dep} setDep={setDep} />}
      {side && net && <AbPicker net={net} side={side} onClose={() => setSide(null)} onPick={(p) => { setSide(null); abAddRecent(p); choose(side === 'A' ? { from: p, to: ends.to } : { from: ends.from, to: p }); }} />}
    </main>
  );
}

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
  return (
    <>
      <p>{loading ? 'Die Prognose wird geladen …' : best == null ? 'Für einen Vergleich fehlt gerade die Prognose. Jede Zeile zeigt, was bekannt ist.' : best ? `Am ruhigsten ab ${abTime(now + AB_DEPARTURES[best] * HR)} Uhr. Jede Zeile zeigt die Fahrbahn, wenn du dort ankommst.` : 'Später wird es nicht besser. Jede Zeile zeigt die Fahrbahn, wenn du dort ankommst.'}</p>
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
