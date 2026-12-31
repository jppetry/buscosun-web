/**
 * Autobahn page — "Meine Strecke": start and goal, the weather on the way when you get there, up to two ways side by side, and when
 * it is calmest to leave. From here the same trip opens through the windscreen (`AbDrive.tsx`).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import AbPicker from './AbPicker';
import type { AbData } from './abData';
import { drawBand, fit } from './abDraw';
import { abAddRecent, abExample, abSave, abSaved, abVisit, type AbEnds } from './abKeep';
import { abRoad, type AbMsg, type AbPlace } from './abNet';
import { drawWays, type AbWay as Way } from './abPointMap';
import { abAnswer, abBest, abFull, abItems, abNum, abTime, type AbKnown } from './abSay';
import { AB_SPEED, abCost, abDay, abEvents, abNameAt, abRoadOn, abRoadsOf, abWays, type AbTrip } from './abTrip';
import { Glyph, Go, Icon } from './abUi';
import { AB_DEPARTURES, AB_TRIP_URL, buildAbUrl, parseAbUrl } from './abUrl';

const HR = 3_600_000;
const city = (p: AbPlace): string => p.n.replace(' am Main', '');
/** Weather costs that differ by less than this read as "the same". */
const SAME = 0.12;

export default function AbWay({ data, known, msg, size, search, ids, setIds, onUrl }: { data: AbData; known: AbKnown; msg: readonly AbMsg[]; size: number; search: string; ids: readonly string[]; setIds: (ids: string[]) => void; onUrl: (url: string) => void }) {
  const { net, now, wx } = data, first = useRef(parseAbUrl(search)).current, start = useRef(first.from && first.to ? { from: first.from, to: first.to } : abSaved()).current;
  const [ends, setEnds] = useState<AbEnds>(start ?? abExample()), [sample, setSample] = useState(!start), [dep, setDep] = useState(first.dep), [way, setWay] = useState<0 | 1>(first.way), [side, setSide] = useState<'A' | 'B' | null>(null);
  const trips = useMemo(() => (net ? abWays(net, ends.from, ends.to) : []), [net, ends]), sel: 0 | 1 = trips[way] ? way : 0, trip = trips[sel] as AbTrip | undefined;
  useEffect(() => { if (trips.length) setIds([...new Set(trips.flatMap((t) => t.legs.map((l) => t.net.c[l.c].id)))]); }, [trips, setIds]);
  const loading = !data.ready || data.tr === undefined || trips.some((t) => t.legs.some((l) => !ids.includes(t.net.c[l.c].id)));
  const ways = useMemo(() => trips.map((t): Way => ({ trip: t, day: abDay(t, abEvents(t, msg), wx, dep, now) })), [trips, msg, wx, dep, now]);
  const rows = useMemo(() => (trip ? AB_DEPARTURES.map((o) => abRoadOn(trip, wx, (r) => now + o * HR + (r / AB_SPEED) * HR, now)) : []), [trip, wx, now]);
  const cur = ways[sel] as Way | undefined, items = useMemo(() => (cur ? abItems(cur.trip, cur.day).main : []), [cur]);

  // Before the net is there nobody knows whether a second way exists: the address keeps what it asked for.
  const asked: 0 | 1 = net ? sel : way;
  useEffect(() => { onUrl(sample && !dep && !asked ? AB_TRIP_URL : buildAbUrl({ ...ends, dep, way: asked })); }, [ends, dep, asked, sample, onUrl]);
  useEffect(() => { if (!sample) abVisit(ends); }, [ends, sample]);
  const choose = (e: AbEnds) => { setEnds(e); setSample(false); setDep(0); setWay(0); abSave(e); };
  const swap = () => { const e = { from: ends.to, to: ends.from }; if (sample) { setEnds(e); setDep(0); setWay(0); } else choose(e); };

  const map = useRef<HTMLCanvasElement>(null), hit = useRef<Array<[number, number, number]>>([]), box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (map.current && net) hit.current = drawWays(map.current, net, ways, sel, items); }, [net, ways, sel, items, size]);
  useLayoutEffect(() => {
    box.current?.querySelectorAll<HTMLCanvasElement>('canvas[data-dep]').forEach((c, i) => { const f = fit(c); if (f && rows[i] && trip) drawBand(f[0], 0, 0, f[1], f[2], rows[i], trip.len); });
    box.current?.querySelectorAll<HTMLCanvasElement>('canvas[data-way]').forEach((c, i) => { const f = fit(c); if (f && ways[i]) drawBand(f[0], 0, 0, f[1], f[2], ways[i].day.w, ways[i].trip.len); });
  }, [rows, ways, trip, size, loading]);

  // Full hours in the words: the forecast has no finer ones.
  const clock = (o: number) => `${parseInt(abTime(Math.round(now / HR + o) * HR), 10)} Uhr`, none = !!cur && cur.day.w.every((w) => w.s === 'none'), best = abBest(rows), cost = ways.map((w) => abCost(w.day.w));
  const W = cur?.day.w ?? [], low = W.filter((x) => x.rs != null).sort((a, b) => (a.rs as number) - (b.rs as number))[0], gust = W.filter((x) => x.fx != null).sort((a, b) => (b.fx as number) - (a.fx as number))[0], rain = W.filter((x) => x.rr != null).sort((a, b) => (b.rr as number) - (a.rr as number))[0];
  const cell = (v: string, n: string, x?: { r: number }) => <div><b>{v}</b>{n}{x && trip && <><br />{abNameAt(trip, x.r)}</>}</div>;
  const answer = cur ? abAnswer(cur.trip, cur.day, known) : null;
  const other = (i: number) => {
    if (ways.length < 2 || loading || !ways.every((w) => abFull(w.day.w))) return null;
    const d = Math.round(ways[i].trip.len - ways[1 - i].trip.len), gain = cost[1 - i] - cost[i];
    if (gain > SAME) return <p><b>Ruhigeres Wetter</b>{d > 0 ? `, dafür ${d} km länger` : ''}</p>;
    return i ? <p>{d > 0 ? `${d} km länger` : 'Etwa gleich lang'}, {Math.abs(gain) <= SAME ? 'das Wetter ist ähnlich' : 'das Wetter ist unruhiger'}</p> : null;
  };
  return (
    <main className="abt-way" ref={box}>
      <h1 className="ab-only">Wetter auf meiner Strecke</h1>
      <div className="abt-plan">
        <div className="abt-ends"><button type="button" disabled={!net} onClick={() => setSide('A')}><small>Von</small><span>{city(ends.from)}</span></button><button type="button" disabled={!net} onClick={() => setSide('B')}><small>Nach</small><span>{city(ends.to)}</span></button><button type="button" className="is-swap" aria-label="Richtung tauschen" onClick={swap}><Glyph k="swap" /></button></div>
        {trip && <div className="abt-deps"><h2>Wann fährst du los?</h2><p>{loading ? 'Die Prognose wird geladen …' : best == null ? 'Für einen Vergleich fehlt gerade die Prognose.' : best ? `Am ruhigsten wird es ab etwa ${clock(AB_DEPARTURES[best])}.` : 'Später wird das Wetter nicht besser.'}</p>
          <div role="group" aria-label="Abfahrt">{AB_DEPARTURES.map((o) => <button key={o} type="button" aria-pressed={o === dep} onClick={() => setDep(o)}>{o ? clock(o) : 'Jetzt'}<canvas data-dep="" aria-hidden="true" /></button>)}</div></div>}
        <div className="abt-ways" role="group" aria-label="Wege">
          {!net ? <p className="abt-note" role="status">Wird geladen …</p> : !trip ? <p className="abt-note">Zwischen diesen Orten führt keine durchgehende Autobahn. Wähle einen anderen Start oder ein anderes Ziel.</p>
            : ways.map((w, i) => { const a = abAnswer(w.trip, w.day, known); return (
              <button key={i} type="button" aria-pressed={i === sel} onClick={() => setWay(i as 0 | 1)}><Icon k={loading ? 'none' : a.icon} size={40} /><span><b>{loading ? 'Wird geprüft …' : a.head}</b><small>{a.sum}</small></span><canvas data-way="" aria-hidden="true" /><span className="is-all"><i>{abRoadsOf(w.trip).slice(0, 9).map((r, n) => <em key={n} className="abt-sg">{abRoad(r)}</em>)}</i>{other(i)}</span></button>); })}
          {sample && <p className="abt-note">Eine Beispielstrecke. Tippe auf „Von“ oder „Nach“ und wähle deine.</p>}
        </div>
      </div>
      <section className="abt-rmap"><canvas ref={map} role="img" aria-label="Karte mit dem Weg, eingefärbt nach der Fahrbahn bei deiner Ankunft" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), b = hit.current.map((q) => [Math.hypot(q[0] - (e.clientX - r.left), q[1] - (e.clientY - r.top)), q[2]]).sort((x, y) => x[0] - y[0])[0]; if (b && b[0] < 26) setWay(b[1] as 0 | 1); }} /></section>
      {cur && trip && !loading && <section className="abt-exp">
        <h2>Was dich erwartet</h2>
        <div className="abt-tri">{low ? cell(`${abNum(low.rs as number, 1)} °C`, 'kälteste Fahrbahn', low) : cell('–', 'Fahrbahn: keine Daten')}{gust ? cell(`${Math.round(gust.fx as number)} km/h`, 'stärkste Böen', gust) : cell('–', 'Böen: keine Daten')}{!rain ? cell('–', 'Regen: keine Daten') : (rain.rr as number) < 0.05 ? cell('kein', 'Regen unterwegs') : cell(`${abNum(rain.rr as number, 1)} mm/h`, 'stärkster Regen', rain)}</div>
        <ol className="abt-tl"><li><time>{abTime(cur.day.at(0))}</time><i /><span><b>{city(trip.A)}</b></span></li>{items.slice(0, 8).map((x, i) => <li key={i}><time>{abTime(cur.day.at(x.r))}</time><Icon k={x.icon} size={32} /><span><b>{x.head}</b>{x.sub}</span></li>)}
          {!items.length && !none && <li><time /><i /><span><b>Nichts Auffälliges gemeldet oder berechnet</b>Das ist keine Entwarnung.</span></li>}<li><time>{abTime(cur.day.at(trip.len))}</time><i /><span><b>{city(trip.B)}</b></span></li></ol>
        {answer && <p className="abt-note">Verkehr: {answer.traffic.icon === 'ok' ? '' : `${answer.traffic.head}. `}{answer.traffic.why}</p>}
        <Go to={buildAbUrl({ ...ends, dep, way: sel, drive: true })} className="abt-btn">Durch die Windschutzscheibe abfahren</Go>
      </section>}
      {side && net && <AbPicker net={net} side={side} onClose={() => setSide(null)} onPick={(p) => { setSide(null); abAddRecent(p); choose(side === 'A' ? { from: p, to: ends.to } : { from: ends.from, to: p }); }} />}
    </main>
  );
}
