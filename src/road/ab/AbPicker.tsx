/** Autobahn page — choosing start or goal: larger cities first, then every town and junction. The own position only on a tap. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadWkPlaces, nearestTown, type WkPlace } from '../../map/wk/wkPlaces';
import { AB_CITIES } from './abCities';
import { abRoad, abShort, type AbNet, type AbPlace } from './abNet';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
interface Row { p: AbPlace; tag: string; key: string; pop: number }

export default function AbPicker({ net, side, onPick, onClose }: { net: AbNet; side: 'A' | 'B'; onPick: (p: AbPlace) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(''), [towns, setTowns] = useState<WkPlace[]>([]), [geo, setGeo] = useState<'' | 'wait' | 'fail'>('');
  useEffect(() => { ref.current?.showModal(); input.current?.focus(); loadWkPlaces().then((t) => setTowns(t.filter((x) => x.cc === 'DE' && !x.peak)), () => { /* cities and junctions remain */ }); }, []);
  const all = useMemo(() => {
    const cities = AB_CITIES.map((p): Row => ({ p, tag: '', key: fold(p.n), pop: 1e9 })), have = new Set(cities.map((c) => c.key));
    const small = towns.filter((t) => !have.has(fold(t.name))).map((t): Row => ({ p: { n: t.name, p: [t.lon, t.lat] }, tag: '', key: fold(t.name), pop: t.pop }));
    const junctions = net.c.flatMap((c) => c.j.map(([k, n]): Row => ({ p: { n: abShort(n), c: c.id, k }, tag: abRoad(c.road), key: fold(abShort(n)), pop: -1 })));
    return { cities, rest: [...cities, ...small, ...junctions] };
  }, [net, towns]);
  const rows = useMemo(() => {
    const s = fold(q.trim());
    if (!s) return all.cities;
    const start = (r: Row) => (r.key.startsWith(s) ? 0 : 1);
    return all.rest.filter((r) => r.key.includes(s)).sort((a, b) => start(a) - start(b) || b.pop - a.pop || a.key.localeCompare(b.key)).slice(0, 50);
  }, [q, all]);
  const locate = () => {
    setGeo('wait');
    navigator.geolocation.getCurrentPosition((g) => {
      const t = nearestTown(towns, g.coords.longitude, g.coords.latitude);
      if (t && t.km < 40) onPick({ n: t.place.name, p: [t.place.lon, t.place.lat] }); else setGeo('fail');
    }, () => setGeo('fail'), { timeout: 10_000, maximumAge: 300_000 });
  };
  return (
    <dialog ref={ref} className="ab-dlg" aria-label={side === 'A' ? 'Start wählen' : 'Ziel wählen'} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); if (rows[0]) onPick(rows[0].p); }}>
        <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={side === 'A' ? 'Start: Ort oder Auffahrt' : 'Ziel: Ort oder Abfahrt'} aria-label={side === 'A' ? 'Start: Ort oder Auffahrt' : 'Ziel: Ort oder Abfahrt'} autoComplete="off" enterKeyHint="done" />
        <button type="button" onClick={() => ref.current?.close()}>Schließen</button>
      </form>
      <div className="ab-res">
        {!q && towns.length > 0 && typeof navigator !== 'undefined' && 'geolocation' in navigator && (
          <button type="button" className="ab-geo" onClick={locate} disabled={geo === 'wait'}>{geo === 'wait' ? 'Standort wird gesucht …' : geo === 'fail' ? 'Standort nicht gefunden, noch einmal versuchen' : 'Ort in meiner Nähe'}</button>
        )}
        {rows.map((r, i) => <button key={`${r.key}-${r.p.c ?? ''}-${r.p.k ?? r.p.p?.join() ?? i}`} type="button" onClick={() => onPick(r.p)}><span>{r.p.n}</span>{r.tag && <span className="ab-sh">{r.tag}</span>}</button>)}
        {!rows.length && <p>Nichts gefunden. Probier die nächste größere Stadt.</p>}
      </div>
    </dialog>
  );
}
