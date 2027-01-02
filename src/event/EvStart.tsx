/** Event planner — start: one sentence with three words to tap, and the plans kept in this browser. */
import { useEffect, useRef, useState } from 'react';
import { geocodeDACH, reverseGeocode } from '../geocode';
import { getFavorites } from '../favorites';
import type { Location } from '../types';
import { useLocationSuggest } from '../useLocationSuggest';
import { EV_KITS, evNewPlan, evPlaceName, type EvKind, type EvKit, type EvPlan } from './evPlan';
import { evAddDays, evDayText, evNextSaturday, evToday } from './evTime';
import { EvSheet, Ico } from './evUi';

const KINDS: readonly (readonly [EvKind, string])[] = [['hochzeit', 'Hochzeit'], ['grillen', 'Grillabend'], ['eigen', 'Etwas anderes']];
const LAST_DAY = 548;
const same = (a: Location | null, b: Location): boolean => !!a && a.lat === b.lat && a.lon === b.lon;

export function EvPlacePick({ place, known, onPick }: { place: Location | null; known: readonly Location[]; onPick: (p: Location) => void }) {
  const [query, setQuery] = useState(''), [found, setFound] = useState<Location[]>([]), [note, setNote] = useState(''), run = useRef(0);
  useLocationSuggest(query, setFound);
  useEffect(() => () => { run.current++; }, []);
  const take = (p: Location) => { run.current++; setQuery(''); setFound([]); setNote(''); onPick(p); };
  const ask = async (job: () => Promise<Location | null>, none: string, failed: string) => {
    const me = ++run.current;
    setNote('Wird gesucht …');
    let p: Location | null = null, text = none;
    try { p = await job(); } catch { text = failed; }
    if (me !== run.current) return;
    if (p) take(p); else setNote(text);
  };
  const DACH = 'Der Eventplaner kennt nur Orte in Deutschland, Österreich und der Schweiz.', NO_FIX = 'Dein Standort ist nicht freigegeben. Such den Ort über seinen Namen.', FAILED = 'Die Ortssuche antwortet gerade nicht. Versuch es gleich noch einmal.';
  const here = () => {
    if (!navigator.geolocation) { setNote(NO_FIX); return; }
    const me = ++run.current;
    setNote('Dein Standort wird gesucht …');
    navigator.geolocation.getCurrentPosition(
      (g) => { if (me === run.current) void ask(() => reverseGeocode(g.coords.latitude, g.coords.longitude), DACH, FAILED); },
      () => { if (me === run.current) setNote(NO_FIX); }, { timeout: 12_000, maximumAge: 300_000 });
  };
  const list = known.filter((p, i) => known.findIndex((q) => same(q, p)) === i).slice(0, 6);
  return (
    <div className="ev-place">
      <form role="search" onSubmit={(e) => { e.preventDefault(); if (query.trim()) void ask(async () => (await geocodeDACH(query))[0] ?? null, `Dazu gibt es keinen Ort. ${DACH}`, FAILED); }}>
        <input type="search" aria-label="Ort oder Adresse" placeholder="Ort oder Adresse suchen" autoComplete="off" enterKeyHint="search" value={query} onChange={(e) => { run.current++; setNote(''); setQuery(e.target.value); }} />
      </form>
      {found.length > 0 && <ul>{found.slice(0, 6).map((p) => <li key={`${p.lat},${p.lon}`}><button type="button" onClick={() => take(p)}><b>{evPlaceName(p)}</b><span>{p.name.split(',').slice(1, 4).join(',').trim()}</span></button></li>)}</ul>}
      <p role="status">{note}</p>
      <div className="ev-chips">
        {list.map((p) => <button key={`${p.lat},${p.lon}`} type="button" aria-pressed={same(place, p)} onClick={() => take(p)}>{evPlaceName(p)}</button>)}
        <button type="button" onClick={here}><Ico k="here" size={18} />Mein Standort</button>
      </div>
    </div>
  );
}

const TYPING_MS = 900;
/** The next 14 days to tap, later ones by calendar (up to 18 months). A typed date passes through other dates, so it counts once the typing rests. */
export function EvDayPick({ dateISO, today, onPick }: { dateISO: string; today: string; onPick: (iso: string) => void }) {
  const days = Array.from({ length: 14 }, (_, i) => evAddDays(today, i)), far = !days.includes(dateISO), row = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(dateISO), [miss, setMiss] = useState(false), timer = useRef(0), last = evAddDays(today, LAST_DAY);
  useEffect(() => { setText(dateISO); setMiss(false); }, [dateISO]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const take = (v: string) => { window.clearTimeout(timer.current); if (v === dateISO) { setMiss(false); return; } if (v >= today && v <= last) onPick(v); else setMiss(true); };
  const keep = useRef(take);
  keep.current = take;
  const type = (v: string) => { setText(v); setMiss(false); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => keep.current(v), TYPING_MS); };
  useEffect(() => { const r = row.current, on = r?.querySelector<HTMLElement>('[aria-pressed=true]'); if (r && on) r.scrollLeft = on.offsetLeft - r.offsetLeft - 60; }, []);
  return (
    <div className="ev-dates">
      <div className="ev-days" ref={row}>{days.map((d) => { const [wd, rest] = evDayText(d).split(', '); return <button key={d} type="button" aria-pressed={d === dateISO} aria-label={evDayText(d)} onClick={() => onPick(d)}><span>{wd}</span>{rest.split(' ')[0]}</button>; })}</div>
      <label className={far ? 'is-on' : undefined}>Anderer Tag<input type="date" min={today} max={last} value={text} onChange={(e) => type(e.target.value)} onBlur={() => take(text)} onKeyDown={(e) => { if (e.key === 'Enter') take(text); }} /></label>
      {miss && <p role="alert">Wähl einen Tag von heute bis {evDayText(last)} {last.slice(0, 4)}.</p>}
    </div>
  );
}

export function EvStart({ plans, nowMs, kept, onMake, onOpen }: { plans: readonly EvPlan[]; nowMs: number; kept: boolean; onMake: (p: EvPlan) => void; onOpen: (id: string) => void }) {
  const today = evToday(nowMs), favourites = getFavorites();
  const [kind, setKind] = useState<EvKind>('grillen'), [name, setName] = useState(''), [kit, setKit] = useState<EvKit[]>(['Essen']);
  const [place, setPlace] = useState<Location | null>(() => plans[0]?.place ?? favourites[0] ?? null), [picked, setPicked] = useState(() => evNextSaturday(today));
  const [open, setOpen] = useState<'what' | 'where' | 'when'>('what'), [miss, setMiss] = useState(false);
  const dateISO = picked < today ? today : picked;
  const word = kind === 'hochzeit' ? 'Hochzeit' : kind === 'grillen' ? 'Grillabend' : name.trim() || 'etwas anderes', article = kind === 'hochzeit' ? ' eine' : kind === 'grillen' ? ' einen' : '';
  const W = ({ k, text }: { k: typeof open; text: string }) => <button type="button" aria-expanded={open === k} onClick={() => setOpen(k)}>{text}</button>;
  const make = () => {
    if (!place) { setOpen('where'); setMiss(true); return; }
    onMake(evNewPlan({ kind, kit, name, place, dateISO, nowMs: Date.now() }));
  };
  return (
    <main className="ev-start">
      <h1>Ich plane{article} {W({ k: 'what', text: word })} in {W({ k: 'where', text: evPlaceName(place) || 'Ort wählen' })} am {W({ k: 'when', text: evDayText(dateISO) })}</h1>
      {open === 'what' && <section><h2>Was?</h2>
        <div className="ev-chips">{KINDS.map(([k, n]) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{n}</button>)}</div>
        {kind === 'eigen' && <><label className="ev-field">Wie heißt es?<input value={name} maxLength={60} placeholder="z. B. Omas Geburtstag" onChange={(e) => setName(e.target.value)} /></label>
          <h2>Was gehört dazu?</h2><div className="ev-chips">{EV_KITS.map((k) => <button key={k} type="button" aria-pressed={kit.includes(k)} onClick={() => setKit((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))}>{k}</button>)}</div></>}
      </section>}
      {open === 'where' && <section><h2>Wo?</h2>{miss && !place && <p role="alert">Sag noch, wo es stattfindet.</p>}
        <EvPlacePick place={place} known={[...(place ? [place] : []), ...favourites]} onPick={(p) => { setPlace(p); setMiss(false); }} /></section>}
      {open === 'when' && <section><h2>Wann?</h2><EvDayPick dateISO={dateISO} today={today} onPick={setPicked} /></section>}
      {plans.length > 0 && <section className="ev-plans"><h2>Deine Pläne</h2>{plans.map((p) => (
        <button key={p.id} type="button" onClick={() => onOpen(p.id)}><span><b>{p.title}</b>{[evPlaceName(p.place), evDayText(p.dateISO)].filter(Boolean).join(' · ')}{p.dateISO < today ? ', vorbei' : ''}</span><Ico k="go" size={20} /></button>))}</section>}
      {!kept && <p className="ev-note">Dein Browser speichert hier nichts. Ein Plan gilt nur, solange die Seite offen ist.</p>}
      <div className="ev-make"><button type="button" className="ev-btn" onClick={make}>Plan zeigen</button></div>
    </main>
  );
}

/** Name, place and day of a plan, and the way to delete it. */
export function EvDetails({ plan, nowMs, onChange, onDelete, onClose }: { plan: EvPlan; nowMs: number; onChange: (p: EvPlan) => void; onDelete: () => void; onClose: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <EvSheet title="Event ändern" onClose={onClose}>
      <label className="ev-field">Name<input value={plan.title} maxLength={60} onChange={(e) => onChange({ ...plan, title: e.target.value })} /></label>
      <h3>Ort: {evPlaceName(plan.place) || 'noch keiner'}</h3><EvPlacePick place={plan.place} known={getFavorites()} onPick={(place) => onChange({ ...plan, place })} />
      <h3>{evDayText(plan.dateISO)}</h3><EvDayPick dateISO={plan.dateISO} today={evToday(nowMs)} onPick={(dateISO) => onChange({ ...plan, dateISO })} />
      {sure ? <div className="ev-sure"><p>Plan „{plan.title}“ wirklich löschen?</p><button type="button" className="ev-btn is-lite" onClick={() => setSure(false)}>Behalten</button><button type="button" className="ev-btn" onClick={onDelete}>Löschen</button></div>
        : <button type="button" className="ev-link" onClick={() => setSure(true)}>Plan löschen</button>}
    </EvSheet>
  );
}
