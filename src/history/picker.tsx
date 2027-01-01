/** Weather archive — the sheets: date, place, measuring station, more. */
import { useEffect, useRef, useState } from 'react';
import { geocodeDACH } from '../geocode';
import type { Location } from '../types';
import { useLocationSuggest } from '../useLocationSuggest';
import { dimOf, type Archive } from './archive';
import { defaultHistorySource, type StationInfo } from './historySource';
import { getFavorites, getRecents, type HistoryLocation } from './historyState';
import { Icon, Sheet } from './parts';
import { MiniStripes } from './pictures';
import { MONTHS, fmt, longDate, shortPlace } from './words';

export type DateMode = 'day' | 'month' | 'year' | 'md';
export interface YMD { y: number; m: number; d: number }
const ASK: Record<DateMode, string> = { day: 'Welcher Tag?', month: 'Welcher Monat?', year: 'Welches Jahr?', md: 'Welches Datum?' };

/** Decade, year, month, day as buttons: a birthday in 1972 is four taps away, not fifty years of scrolling. */
export function DateSheet({ a, mode, start, onPick, onClose }: { a: Archive; mode: DateMode; start: YMD; onPick: (d: YMD) => void; onClose: () => void }) {
  const [c, setC] = useState(start), [dec, setDec] = useState(Math.floor(start.y / 10) * 10);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, []);
  const md = mode === 'md', n = md ? dimOf(2024, c.m) : dimOf(c.y, c.m), d = Math.min(c.d, n);
  const late = (y: number, m: number, day: number) => !md && (y > a.y1 || (y === a.y1 && (m > a.last.month || (m === a.last.month && day > a.last.day))));
  const decades: number[] = [];
  for (let y = Math.floor(a.y0 / 10) * 10; y <= a.y1; y += 10) decades.push(y);
  const text = mode === 'year' ? String(c.y) : mode === 'month' ? `${MONTHS[c.m - 1]} ${c.y}` : md ? `${d}. ${MONTHS[c.m - 1]}` : longDate(c.y, c.m, d);
  const off = mode === 'day' ? late(c.y, c.m, d) : mode === 'month' && late(c.y, c.m, 1);
  return (
    <Sheet title={ASK[mode]} onClose={onClose}>
      {!md && <>
        <div className="wa-decades" ref={row}>{decades.map((y) => <button key={y} type="button" aria-pressed={y === dec} onClick={() => setDec(y)}>{y}er</button>)}</div>
        <div className="wa-grid is-y">{Array.from({ length: 10 }, (_, i) => dec + i).map((y) => <button key={y} type="button" aria-pressed={y === c.y} disabled={y < a.y0 || y > a.y1} onClick={() => setC({ ...c, y })}>{y}</button>)}</div>
      </>}
      {mode !== 'year' && <div className="wa-grid is-m">{MONTHS.map((m, i) => <button key={m} type="button" aria-label={m} aria-pressed={i + 1 === c.m} disabled={late(c.y, i + 1, 1)} onClick={() => setC({ ...c, m: i + 1 })}>{m.slice(0, 3)}</button>)}</div>}
      {(mode === 'day' || md) && <div className="wa-grid is-d">{Array.from({ length: n }, (_, i) => <button key={i} type="button" aria-pressed={i + 1 === d} disabled={late(c.y, c.m, i + 1)} onClick={() => setC({ ...c, d: i + 1 })}>{i + 1}</button>)}</div>}
      <button type="button" className="wa-btn is-wide" disabled={off} onClick={() => { onClose(); onPick({ ...c, d }); }}>{text} ansehen</button>
    </Sheet>
  );
}

// ---------- small stripes of places seen before (a picture only, so a few numbers in the browser are enough)
const MINI_KEY = 'buscosun.history.minis.v1';
const miniId = (l: { lat: number; lon: number }) => `${l.lat.toFixed(2)},${l.lon.toFixed(2)}`;
const minis = (): Record<string, number[]> => { try { return JSON.parse(localStorage.getItem(MINI_KEY) ?? '{}') ?? {}; } catch { return {}; } };
export function keepMini(l: HistoryLocation, temp: readonly { value: number }[]) {
  if (temp.length < 10) return;
  const { [miniId(l)]: _old, ...rest } = minis();
  void _old;
  try { localStorage.setItem(MINI_KEY, JSON.stringify(Object.fromEntries([[miniId(l), temp.map((t) => Math.round(t.value * 10) / 10)], ...Object.entries(rest)].slice(0, 16)))); } catch { /* private mode */ }
}

/** Places seen before and saved ones, each once. */
export function knownPlaces(): { loc: HistoryLocation; fav: boolean; temp: number[] | null }[] {
  const fav = getFavorites(), m = minis(), seen = new Set<string>();
  return [...fav.map((loc) => ({ loc, fav: true })), ...getRecents().map((loc) => ({ loc, fav: false }))]
    .filter(({ loc }) => { const k = miniId(loc); if (seen.has(k)) return false; seen.add(k); return true; }).map((p) => ({ ...p, temp: m[miniId(p.loc)] ?? null }));
}

export function PlaceSearch({ onPick, label = 'Ort oder Postleitzahl', focus }: { onPick: (l: HistoryLocation) => void; label?: string; focus?: boolean }) {
  const [q, setQ] = useState(''), [hits, setHits] = useState<Location[]>([]), [say, setSay] = useState('');
  useLocationSuggest(q, setHits);
  const pick = (l: Location) => onPick({ name: l.name, lat: l.lat, lon: l.lon, country: l.country });
  const go = async () => {
    if (q.trim().length < 2) return;
    setSay('Wird gesucht …');
    try { const r = await geocodeDACH(q.trim()); if (r.length === 1) pick(r[0]); else { setHits(r); setSay(r.length ? '' : 'Dazu gibt es keinen Ort. Prüfe die Schreibweise.'); } }
    catch { setSay('Die Suche ist gerade nicht erreichbar. Versuch es gleich noch einmal.'); }
  };
  return (
    <div className="wa-search">
      <form onSubmit={(e) => { e.preventDefault(); void go(); }}><Icon k="search" /><input type="search" value={q} aria-label={label} placeholder={label} autoComplete="off" enterKeyHint="search" autoFocus={focus} onChange={(e) => { setQ(e.target.value); setSay(''); }} /></form>
      {say && <p className="wa-fine" role="status">{say}</p>}
      {hits.length > 0 && <div className="wa-rows">{hits.map((l) => { const [head, ...rest] = l.name.split(','); return <button key={`${l.lat},${l.lon}`} type="button" onClick={() => pick(l)}><span><b>{head}</b>{rest.length > 0 && <small>{rest.slice(0, 3).join(',').trim()}</small>}</span></button>; })}</div>}
    </div>
  );
}

const kmText = (s: StationInfo) => (s.distanceKm < 1 ? 'direkt am Ort' : `${s.distanceKm} km entfernt`);
/** The best stations around a place. The page picks the first; who wants a nearer one with a shorter series can take it. */
export function StationList({ loc, current, onPick }: { loc: HistoryLocation; current: string | null; onPick: (id: string | null) => void }) {
  const [list, setList] = useState<StationInfo[] | null>(null);
  useEffect(() => {
    let on = true;
    void defaultHistorySource.stationsNear?.(loc.lat, loc.lon).then((l) => {
      if (!on) return;
      const top = l.slice(0, 4), cur = l.find((s) => s.id === current);
      setList(cur && !top.includes(cur) ? [...top, cur] : top);
    });
    return () => { on = false; };
  }, [loc, current]);
  if (!list) return <p className="wa-fine">Stationen werden gesucht …</p>;
  return (
    <div className="wa-rows" role="group" aria-label="Messstation">{list.map((s, i) => (
      <button key={s.id} type="button" aria-pressed={s.id === current} onClick={() => onPick(i === 0 ? null : s.id)}>
        <span><b>{s.name}</b><small>{kmText(s)}{s.elevation != null && `, ${fmt(s.elevation, 0)} m hoch`}, misst seit {s.since}</small></span>{i === 0 && <em>empfohlen</em>}
      </button>))}
    </div>
  );
}

export function PlaceSheet({ loc, station, onPick, onStation, onClose }: { loc: HistoryLocation | null; station: string | null; onPick: (l: HistoryLocation) => void; onStation: (id: string | null) => void; onClose: () => void }) {
  const [known] = useState(knownPlaces);
  const pick = (l: HistoryLocation) => { onClose(); onPick(l); };
  return (
    <Sheet title="Welcher Ort?" onClose={onClose}>
      <PlaceSearch onPick={pick} focus />
      {known.length > 0 && <><h3>Deine Orte</h3><div className="wa-rows">{known.slice(0, 6).map((p) => <button key={miniId(p.loc)} type="button" onClick={() => pick(p.loc)}><span><b>{shortPlace(p.loc.name)}</b><small>{p.fav ? 'Gemerkt' : 'Zuletzt angesehen'}</small></span>{p.temp && <MiniStripes values={p.temp} />}</button>)}</div></>}
      {loc && <><h3>Messstation für {shortPlace(loc.name)}</h3><StationList loc={loc} current={station} onPick={(id) => { onClose(); onStation(id); }} /></>}
    </Sheet>
  );
}

export function StationSheet({ loc, station, onStation, onClose }: { loc: HistoryLocation; station: string | null; onStation: (id: string | null) => void; onClose: () => void }) {
  return (
    <Sheet title="Welche Messstation?" onClose={onClose}>
      <p className="wa-fine">Empfohlen ist die Station, die nah am Ort liegt und lange genug misst, um früher und heute zu vergleichen.</p>
      <StationList loc={loc} current={station} onPick={(id) => { onClose(); onStation(id); }} />
    </Sheet>
  );
}
