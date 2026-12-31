/**
 * Autobahn page — "Messwerte": every measuring point is a dot in a pile on the scale of the chosen quantity. Sliding over the scale
 * picks a range and filters the list below; the list is searched by town, station or motorway.
 */
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AB_FONT, fit } from './abDraw';
import { abFindPoints, abNumber } from './abFind';
import { abShowOnMap } from './AbMap';
import { abRoad, clamp, kmApart } from './abNet';
import { useAbRings } from './abData';
import { abSpark } from './abPics';
import { abVal, abWindFrom, type AbModel, type AbPoint } from './abRoads';
import { abTime } from './abSay';
import { PointSheet, abStateText } from './AbSheet';
import { AbOpen, Glyph, useTowns, type AbGlyph } from './abUi';
import { abStartUrl, abValuesUrl } from './abUrl';
import { AB_KINDS, abBinOf, abKind, abValueOf, type AbKindId, type AbOdd } from './abKinds';

const GL: Readonly<Record<AbKindId, AbGlyph>> = { rs: 'road', ta: 'therm', wf: 'drop', wg: 'wind', vis: 'eye' };
const ROWS = 12;
const inkOn = (c: string): string => { const v = parseInt(c.slice(1), 16); return ((v >> 16) * 299 + ((v >> 8) & 255) * 587 + (v & 255) * 114) / 1000 > 135 ? '#2C2A26' : '#fff'; };

export default function AbValues({ M, size, odd, slot, loading, search, onUrl }: { M: AbModel; size: number; odd: AbOdd; slot: string | null; loading: boolean; search: string; onUrl: (url: string) => void }) {
  const open = useContext(AbOpen), cv = useRef<HTMLCanvasElement>(null);
  const [id, setId] = useState<AbKindId>(() => { const w = new URLSearchParams(search).get('wert'); return AB_KINDS.find(([k]) => k === w)?.[0] ?? 'rs'; });
  const [q, setQ] = useState(''), [bin, setBin] = useState<number | null>(null), [rev, setRev] = useState(false), [show, setShow] = useState(ROWS), [here, setHere] = useState<[number, number] | null>(null), [geo, setGeo] = useState<'' | 'wait' | 'fail'>(''), [sheet, setSheet] = useState<string | null>(null), towns = useTowns(q !== '');
  useEffect(() => { onUrl(abValuesUrl(id === 'rs' ? undefined : id)); }, [id, onUrl]);
  const bad = useMemo(() => (id === 'wf' || id === 'vis' ? new Set<string>() : odd[id]), [id, odd]);
  const all = useMemo(() => [...M.st.values()].filter((p) => abValueOf(p, id) != null && !bad.has(p.id)), [M.st, id, bad]);
  const k = useMemo(() => abKind(id, all.map((p) => abValueOf(p, id) as number)), [all, id]), val = (p: AbPoint) => abValueOf(p, id) as number;
  const ps = useMemo(() => [...all].sort((a, b) => ((abValueOf(a, id) as number) - (abValueOf(b, id) as number)) * (k.lead === 'low' ? 1 : -1)), [all, id, k]);
  const far = (p: AbPoint) => (here ? kmApart([p.lon, p.lat], here) : 0);
  const found = useMemo(() => (here ? [...ps].sort((a, b) => kmApart([a.lon, a.lat], here) - kmApart([b.lon, b.lat], here)).slice(0, ROWS) : abFindPoints(ps, M.roads, q, towns)), [here, ps, M.roads, q, towns]);
  const piles = useMemo(() => { const by: AbPoint[][] = k.bins.map(() => []); for (const p of [...ps].reverse()) by[abBinOf(k, abValueOf(p, id) as number)].push(p); return by; }, [k, ps, id]);

  useLayoutEffect(() => {
    const f = cv.current && fit(cv.current);
    if (!f) return;
    const [g, W, H] = f, set = found && new Set(found), n = k.bins.length, base = H - 30, top = 44, cw = W / n;
    let c = Math.min(15, cw);
    while (c > 2.2 && piles.some((b) => Math.ceil(b.length / Math.max(1, Math.floor((cw - 1) / c))) * c > base - top)) c -= 0.1;
    const per = Math.max(1, Math.floor((cw - 1) / c));
    g.clearRect(0, 0, W, H); g.fillStyle = '#2A3447'; g.fillRect(0, base, W, 1.5); g.textAlign = 'center';
    let first: [number, number] | null = null;
    piles.forEach((b, i) => {
      const x0 = i * cw + (cw - per * c) / 2, row = set ? [...b].sort((a, d) => Number(set.has(d)) - Number(set.has(a))) : b;
      if (bin === i) { g.fillStyle = '#223049'; g.beginPath(); g.roundRect(i * cw - 1, 24, cw + 2, base - 24, 6); g.fill(); }
      row.forEach((p, j) => { const x = x0 + ((j % per) + 0.5) * c, y = base - 2 - (Math.floor(j / per) + 0.5) * c; g.globalAlpha = (bin != null && bin !== i) || (set && !set.has(p)) ? 0.2 : 1; g.fillStyle = k.color(abValueOf(p, id) as number); g.beginPath(); g.arc(x, y, Math.max(1.1, c / 2 - 0.45), 0, 7); g.fill(); if (p === ps[0]) first = [x, base - 2 - Math.ceil(b.length / per) * c]; });
      g.globalAlpha = 1;
      const t = k.bins[i][2];
      if (t) { g.font = `500 ${k.mid && W < 500 ? 13 : 14}px ${AB_FONT}`; g.fillStyle = '#C4CCDA'; const m = g.measureText(t).width / 2 + 1; g.fillText(t, clamp(k.mid ? (i + 0.5) * cw : i * cw, m, W - m), base + 19); }
    });
    if (k.mark && bin == null) {
      const x = ((k.mark[0] - k.bins[0][0]) / (k.bins[0][1] - k.bins[0][0])) * cw;
      if (x < W - 4) { g.strokeStyle = '#E8EDF6'; g.lineWidth = 1.2; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(x, 26); g.lineTo(x, base); g.stroke(); g.setLineDash([]); g.font = `500 14px ${AB_FONT}`; g.fillStyle = '#E8EDF6'; const m = g.measureText(k.mark[1]).width / 2; g.fillText(k.mark[1], clamp(x, m + 2, W - m - 2), 18); }
    }
    if (bin != null) { const t = `${k.range(bin)}: ${piles[bin].length}`; g.font = `700 16px ${AB_FONT}`; const m = g.measureText(t).width / 2 + 11, x = clamp((bin + 0.5) * cw, m, W - m); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - m, 0, 2 * m, 28, 9); g.fill(); g.fillStyle = '#2C2A26'; g.fillText(t, x, 20); }
    else if (first && !set) {
      const [x, y] = first as [number, number], t = ps[0].n, right = x > W / 2, y2 = Math.min(y - 14, base - 62);
      g.font = `600 15px ${AB_FONT}`; g.strokeStyle = '#fff'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x, y2); g.stroke();
      const m = g.measureText(t).width, tx = right ? Math.max(x + 5, m + 2) : clamp(x - 5, 1, Math.max(1, W - m - 2)); g.textAlign = right ? 'right' : 'left';
      g.lineWidth = 5; g.strokeStyle = '#131A26'; g.strokeText(t, tx, y2 - 6); g.fillStyle = '#fff'; g.fillText(t, tx, y2 - 6);
    }
  }, [k, piles, ps, found, bin, id, size]);

  const hold = useRef(false);
  const binAt = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(), i = clamp(Math.floor(((e.clientX - r.left) / r.width) * k.bins.length), 0, k.bins.length - 1); return piles.map((b, n) => [b.length, n]).filter(([n]) => n).sort((a, b) => Math.abs(a[1] - i) - Math.abs(b[1] - i))[0]?.[1] ?? i; };
  const pickBin = (i: number | null) => { setBin(i); setShow(ROWS); };
  const reset = () => { setQ(''); setHere(null); setGeo(''); pickBin(null); };
  const locate = () => {
    if (here) { reset(); return; }
    setGeo('wait');
    navigator.geolocation.getCurrentPosition((p) => { setQ(''); pickBin(null); setGeo(''); setHere([p.coords.longitude, p.coords.latitude]); }, () => setGeo('fail'), { timeout: 10_000, maximumAge: 300_000 });
  };
  const base = found ?? ps, cut = bin == null ? base : base.filter((p) => abBinOf(k, val(p)) === bin), rows = !found && bin == null && rev ? [...cut].reverse() : cut, some = rows.slice(0, show), no = abNumber(q);
  const title = bin != null ? k.range(bin) : here ? 'In deiner Nähe' : found ? (no ? `A ${no}, der Strecke nach` : `„${q.trim()}“`) : '';
  // The little curves: series once read stay, so scrolling on does not blank the rows above.
  const series = useRef(new Map<string, AbPoint>()), temp = id === 'rs' || id === 'ta';
  if (temp) for (const p of some) if (!series.current.has(p.g)) series.current.set(p.g, p);
  const rings = useAbRings(temp ? [...series.current.values()] : [], slot), lost = [...bad].flatMap((x) => M.st.get(x) ?? []), at = sheet ? M.st.get(sheet) : null, roadOf = (p: AbPoint) => M.roads.find((r) => r.st.some((x) => x.id === p.id))?.id ?? p.c.id;
  const side = (p: AbPoint) => (id === 'wg' ? <>{p.ws == null ? '' : `Mittel ${Math.round(p.ws * 3.6)}`}<br />{p.wd == null ? '' : `aus ${abWindFrom(p.wd)}`}</> : id === 'wf' ? (p.rs == null ? '' : <>Fahrbahn<br />{abVal(p.rs)}°</>) : p.rh == null ? '' : <>Feuchte<br />{Math.round(p.rh)} %</>);
  if (!all.length) return <main className="abt-values"><section className="abt-night"><Kinds id={id} onPick={(x) => { setId(x); reset(); }} /><h1 role="status">{loading ? 'Messwerte werden geladen …' : 'Messwerte sind gerade nicht verfügbar'}</h1>{!loading && <p>Die Anlagen melden alle 15 Minuten. Versuch es gleich noch einmal.</p>}</section></main>;
  return (
    <main className="abt-values">
      <section className="abt-night">
        <Kinds id={id} onPick={(x) => { setId(x); setRev(false); pickBin(null); }} />
        <h1>{k.head(val(ps[0]))}</h1><p>{k.sub(ps.map(val))}</p>
        <canvas ref={cv} tabIndex={0} role="slider" aria-label="Alle Messpunkte nach ihrem Wert" aria-valuemin={0} aria-valuemax={k.bins.length - 1} aria-valuenow={bin ?? 0} aria-valuetext={bin == null ? 'alle Werte' : `${k.range(bin)}, ${piles[bin].length} Messpunkte`}
          onPointerDown={(e) => { const i = binAt(e); if (i === bin) { pickBin(null); return; } hold.current = true; e.currentTarget.setPointerCapture(e.pointerId); pickBin(i); }}
          onPointerMove={(e) => { if (hold.current) { const i = binAt(e); if (i !== bin) pickBin(i); } }} onPointerUp={() => { hold.current = false; }} onPointerCancel={() => { hold.current = false; }}
          onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); pickBin(clamp((bin ?? (d > 0 ? -1 : k.bins.length)) + d, 0, k.bins.length - 1)); } else if (e.key === 'Escape') pickBin(null); }} />
      </section>
      <section className="abt-list">
        <div className="abt-find"><label><Glyph k="find" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setHere(null); pickBin(null); }} placeholder="Ort oder Autobahn" aria-label="Ort, Messpunkt oder Autobahn suchen" autoComplete="off" /></label>
          {typeof navigator !== 'undefined' && 'geolocation' in navigator && <button type="button" className="abt-near" aria-pressed={!!here} disabled={geo === 'wait'} onClick={locate}><Glyph k="pin" />{geo === 'wait' ? 'Suche …' : 'Nähe'}</button>}</div>
        {geo === 'fail' && <p className="abt-note" role="status">Dein Standort wurde nicht gefunden. Such nach einem Ort.</p>}
        <div className="abt-lh">{title ? <><h2>{title}</h2><button type="button" className="is-all" onClick={reset}>Alle zeigen</button></> : <><h2>Alle Messpunkte</h2><div role="group" aria-label="Reihenfolge">{[false, true].map((r) => <button key={String(r)} type="button" aria-pressed={rev === r} onClick={() => { setRev(r); setShow(ROWS); }}>{(k.lead === 'low') !== r ? k.low : k.high}</button>)}</div></>}</div>
        {rows.length ? <div className="abt-rows">{some.map((p) => { const v = val(p), c = k.color(v), ring = rings?.get(p.id); return (
          <button key={p.id} type="button" className="abt-row" onClick={() => setSheet(p.id)}><span className={`abt-plate${id === 'vis' ? ' is-small' : ''}`} style={{ background: c, color: inkOn(c) }}>{k.txt(v)}{k.unit && <small>{k.unit}</small>}</span>
            <span><b>{p.n}</b><span><i className="abt-sg">{abRoad(p.c.road)}</i>{here ? `${Math.round(far(p))} km entfernt` : abStateText(p)}</span></span>
            {temp ? <i className="abt-spark" dangerouslySetInnerHTML={{ __html: abSpark(ring && id === 'ta' ? { ...ring, rs: ring.ta } : ring) }} /> : <em>{side(p)}</em>}</button>); })}</div>
          : <p className="abt-note">Dazu gibt es gerade keinen Messwert. {q && 'Probier einen anderen Ort oder eine Autobahn wie A 8.'}</p>}
        {rows.length > show && <button type="button" className="abt-more" onClick={() => setShow(show + 24)}>Weitere {Math.min(24, rows.length - show)} zeigen ({rows.length - show} übrig)</button>}
        <p className="abt-note">{k.note && `${k.note} `}{lost.length > 0 && `${lost.map((p) => `${p.n} (${k.txt(val(p))}${id === 'wg' ? ' km/h' : ''})`).join(', ')} ${lost.length > 1 ? 'passen' : 'passt'} nicht zur Umgebung und ${lost.length > 1 ? 'zählen' : 'zählt'} deshalb nicht mit. `}{M.slot != null && `Gemessen um ${abTime(M.slot)} Uhr von den Glättemeldeanlagen, Deutscher Wetterdienst.`}{temp && ' Kleine Kurve: die letzten 24 Stunden.'}</p>
      </section>
      {at && <PointSheet point={at} roadId={roadOf(at)} slot={slot} odd={odd} size={size} onClose={() => setSheet(null)} onMap={() => { abShowOnMap(at, roadOf(at), k.view); open(abStartUrl); }} />}
    </main>
  );
}
const Kinds = ({ id, onPick }: { id: AbKindId; onPick: (id: AbKindId) => void }) => <div className="abt-kinds" role="group" aria-label="Messwert">{AB_KINDS.map(([x, n]) => <button key={x} type="button" aria-pressed={x === id} onClick={() => onPick(x)}><Glyph k={GL[x]} />{n}</button>)}</div>;
