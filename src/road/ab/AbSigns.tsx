/** Autobahn page — the second tab: all motorways as signs in the colour of their weather, found by number or town. */
import { useContext, useMemo, useState } from 'react';
import { abFindRoads, abNumber } from './abFind';
import { abKeep } from './abKeep';
import { abLooks, abPicks, type AbPick } from './abLook';
import type { AbNow } from './abNet';
import type { AbModel } from './abRoads';
import { abTime, type AbKnown } from './abSay';
import { AbOpen, Glyph, Go, Icon, abMissing, useTowns } from './abUi';
import { abRoadUrl } from './abUrl';

const HR = 3_600_000;
export default function AbSigns({ M, known, now, loading, trip }: { M: AbModel; known: AbKnown; now: AbNow | null; loading: boolean; trip: { url: string; text: string } }) {
  const open = useContext(AbOpen), [q, setQ] = useState(''), [want, setWant] = useState(abKeep.pick), towns = useTowns(q !== '');
  const h = now?.x ? abKeep.hour : 0, looks = useMemo(() => abLooks(M, now, h), [M, now, h]), picks = useMemo(() => abPicks(looks, h), [looks, h]);
  const found = useMemo(() => abFindRoads(M.roads, q, towns), [M.roads, q, towns]), chosen = found ? null : picks.find((p) => p.id === want) ?? null;
  const list = found ? found.flatMap((r) => looks.find((l) => l.road === r) ?? []) : chosen?.of ?? looks, gone = abMissing({ ...known, gap: [] }, '');
  const choose = (id: AbPick['id'] | null) => { abKeep.pick = id; setWant(id); };
  return (
    <main className="abt-signs">
      <h1 className="ab-only">Alle Autobahnen</h1>
      <form className="abt-find" role="search" onSubmit={(e) => { e.preventDefault(); if (found?.length) open(abRoadUrl(found[0].id)); }}>
        <label><Glyph k="find" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="A 8 oder ein Ort wie Ulm" aria-label="Autobahn oder Ort suchen" autoComplete="off" enterKeyHint="go" /></label></form>
      {found ? <p className="abt-note" aria-live="polite">{found.length ? `${found.length === 1 ? 'Eine Autobahn' : `${found.length} Autobahnen`} ${abNumber(q, true) ? 'mit dieser Nummer' : `bei „${q.trim()}“`}` : 'Keine Autobahn gefunden. Such nach einer Nummer wie A 8 oder nach einem Ort.'}</p> : <>
        {!loading && picks.length > 0 && <div className="abt-pick" role="group" aria-label="Schilder eingrenzen"><button type="button" aria-pressed={!chosen} onClick={() => choose(null)}>Alle</button>
          {picks.map((p) => <button key={p.id} type="button" aria-pressed={p === chosen} onClick={() => choose(p === chosen ? null : p.id)}><Icon k={p.icon} size={22} />{p.name} <b>{p.of.length}</b></button>)}</div>}
        <Go to={trip.url} className="abt-mine"><Glyph k="way" /><span><b>Wetter auf meiner Strecke</b>{trip.text}</span></Go></>}
      {!loading && (h > 0 || gone) && <p className="abt-note">{h ? `Berechnet für ${abTime((Math.round(M.now / HR) + h) * HR)} Uhr, wie auf der Karte gewählt.` : gone}</p>}
      {loading ? <p className="abt-note" role="status">Wird geladen …</p> : <div className="ab-shields">{list.map(({ road: r, tone, word }) => {
        const jam = !h && (r.traffic.tone === 'zu' || r.traffic.tone === 'warn') ? r.traffic : null;
        return <Go key={r.id} to={abRoadUrl(r.id)} className={tone ? `is-${tone}` : ''} title={jam ? `Verkehr: ${jam.word}` : undefined}>{r.road}<small>{chosen?.id === 'jam' && jam ? jam.word : word}</small>{jam && <><i className="abx-jam"><Icon k={jam.word === 'Teil gesperrt' ? 'zu' : jam.tone === 'zu' ? 'stau' : 'hin'} size={20} /></i><span className="ab-only">, Verkehr: {jam.word}</span></>}</Go>;
      })}</div>}
    </main>
  );
}
