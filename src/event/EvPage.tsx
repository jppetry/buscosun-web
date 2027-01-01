/**
 * Event planner (docs/superpowers/specs/2027-01-01-eventplaner-design.md): one plan with four parts, the day comparison, the programme on
 * the band, the tasks and plan B. All of it is kept in this browser only; the weather is buscosun Fusion for the place of the event.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FeatureRail } from '../nav/featureRail';
import { useAppNav } from '../router/useAppNav';
import EvDay from './EvDay';
import EvGuest from './EvGuest';
import EvPlanB from './EvPlanB';
import { EvShare } from './EvShare';
import { EvDetails, EvStart, evPlaceName } from './EvStart';
import { useEvNow, useEvWeather } from './evLoad';
import EvProgramme from './EvProgramme';
import { evLater, evRemember, type EvPlan, type EvUndo } from './evPlan';
import { evBox, evDelete, evPlans, evSave } from './evStore';
import { evDayText, evToday } from './evTime';
import { EvNews, EvRadar } from './EvToday';
import EvTodo from './EvTodo';
import { Ico } from './evUi';
import { EV_TABS, evUrl, evView } from './evView';
import './ev.css';


export interface EvViewProps {
  plan: EvPlan;
  /** Keeps the new plan at once; `undoable` = a change of programme or day that „Rückgängig“ takes back. */
  change: (next: EvPlan, undoable?: boolean) => void;
  undo: (() => void) | null;
  weather: ReturnType<typeof useEvWeather>; nowMs: number;
  say: (text: string) => void;
}

/** The owner's programme: radar and news above it, and the one way out when rain is coming. */
function Ablauf(v: EvViewProps) {
  const later = () => { v.change({ ...v.plan, points: evLater(v.plan.points, v.plan.dateISO, Date.now()) }, true); v.say('Alles, was noch nicht begonnen hat, ist eine Stunde später.'); };
  return <EvProgramme {...v} top={<><EvRadar plan={v.plan} nowMs={v.nowMs} onLater={later} /><EvNews plan={v.plan} weather={v.weather} nowMs={v.nowMs} /></>} />;
}
const VIEWS = { tag: EvDay, ablauf: Ablauf, aufgaben: EvTodo, planb: EvPlanB };

interface EvPageProps { search: string; hash: string; go: (url: string, replace?: boolean) => void }
export default function EvPage(p: EvPageProps) {
  const nav = useAppNav();
  return p.hash.startsWith('#p=') ? <div className="ev"><FeatureRail active="event" onOpenFeature={(f) => nav.openFeature(f)} onHome={nav.goHome} navClass="ev-rail" btnClass="ev-rail-btn" activeClass="is-active" spacerClass="ev-rail-spacer" /><EvGuest hash={p.hash} go={p.go} onHome={nav.goHome} /></div> : <EvOwner {...p} />;
}

function EvOwner({ search, go }: EvPageProps) {
  const nav = useAppNav(), box = useMemo(evBox, []), nowMs = useEvNow(), today = evToday(nowMs), { id, tab } = useMemo(() => evView(search), [search]);
  const [plans, setPlans] = useState<EvPlan[]>(() => evPlans(box, evToday(Date.now()))), [kept, setKept] = useState(true), [editing, setEditing] = useState(false), [sharing, setSharing] = useState(false);
  const [steps, setSteps] = useState<{ id: string; list: EvUndo[] }>({ id: '', list: [] });
  const [note, setNote] = useState(''), timer = useRef(0);
  const say = useCallback((text: string) => { window.clearTimeout(timer.current); setNote(text); timer.current = window.setTimeout(() => setNote(''), 5000); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Another window of this page kept something: take it over, unless this browser keeps nothing at all.
  useEffect(() => {
    const on = (e: StorageEvent) => { if (kept && (e.key === 'ev.plans' || e.key === null)) setPlans(evPlans(box, evToday(Date.now()))); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, [box, kept]);
  useEffect(() => { window.scrollTo(0, 0); setEditing(false); setSharing(false); }, [id, tab]);

  const plan = plans.find((p) => p.id === id) ?? null, weather = useEvWeather(plan?.place ?? null);
  const keep = (next: EvPlan) => {
    const p = { ...next, updatedMs: Date.now() };
    setKept(evSave(box, p, today));
    setPlans((all) => [p, ...all.filter((x) => x.id !== p.id)]);
  };
  const change = (next: EvPlan, undoable = false) => {
    if (plan && undoable) setSteps((s) => ({ id: plan.id, list: evRemember(s.id === plan.id ? s.list : [], { points: plan.points, dateISO: plan.dateISO }) }));
    keep(next);
  };
  const last = steps.id === plan?.id ? steps.list.at(-1) : undefined;
  const undo = plan && last ? () => { setSteps((s) => ({ ...s, list: s.list.slice(0, -1) })); keep({ ...plan, ...last }); } : null;
  const view: EvViewProps | null = plan && { plan, change, undo, weather, nowMs, say };
  const title = plan?.title.trim() || 'Event', where = plan ? [evPlaceName(plan.place), evDayText(plan.dateISO)].filter(Boolean).join(' · ') : '';
  const link = (url: string) => ({ href: url, onClick: (e: React.MouseEvent) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); go(url); } });

  const View = VIEWS[tab];

  return (
    <div className={`ev${plan ? ' has-plan' : ''}`}>
      <FeatureRail active="event" onOpenFeature={(f) => nav.openFeature(f)} onHome={nav.goHome} navClass="ev-rail" btnClass="ev-rail-btn" activeClass="is-active" spacerClass="ev-rail-spacer" />
      <div className="ev-page">
        <header className="ev-head">
          <a className="ev-tile is-home" href="/" onClick={(e) => { e.preventDefault(); nav.goHome(); }} aria-label="Zur Startseite von buscosun"><img src="/buscosun-mark.svg" width={24} height={24} alt="" /></a>
          {plan ? <>
            <a className="ev-tile" {...link(evUrl())} aria-label="Zurück zu deinen Plänen"><Ico k="back" size={24} /></a>
            <button type="button" className="ev-title" aria-label={`${title}, ${where}. Event ändern`} onClick={() => setEditing(true)}><b>{title}</b><span>{where}</span></button>
            <nav className="ev-tabs" aria-label="Bereiche">{EV_TABS.map(([t, n]) => <a key={t} {...link(evUrl(plan.id, t))} aria-current={t === tab ? 'page' : undefined}>{n}</a>)}</nav>
            <button type="button" className="ev-btn is-lite ev-edit" onClick={() => setEditing(true)}>Event ändern</button>
            <button type="button" className="ev-tile" aria-label="Plan teilen" title="Plan teilen" onClick={() => setSharing(true)}><Ico k="share" size={24} /></button>
          </> : <b className="ev-name">Eventplaner</b>}
        </header>
        {plan && !kept && <p className="ev-warn" role="status">Dieser Plan wird nicht gespeichert. Er gilt nur, solange die Seite offen ist.</p>}
        {view ? <View key={`${view.plan.id}${tab}`} {...view} />
          : id ? <main className="ev-lost"><h1>Diesen Plan gibt es in diesem Browser nicht</h1><p>Pläne bleiben dort, wo du sie angelegt hast, und 30 Tage nach dem Event verschwinden sie.</p><button type="button" className="ev-btn" onClick={() => go(evUrl())}>Zum Start</button></main>
            : <EvStart plans={plans} nowMs={nowMs} kept={kept} onMake={(p) => { keep(p); go(evUrl(p.id)); }} onOpen={(x) => go(evUrl(x))} />}
        {plan && <nav className="ev-bar" aria-label="Bereiche">{EV_TABS.map(([t, n]) => <a key={t} {...link(evUrl(plan.id, t))} aria-current={t === tab ? 'page' : undefined}><Ico k={t} size={27} />{n}</a>)}</nav>}
      </div>
      {plan && editing && <EvDetails plan={plan} nowMs={nowMs} onChange={(p) => change(p, p.dateISO !== plan.dateISO)} onClose={() => setEditing(false)}
        onDelete={() => { evDelete(box, plan.id, today); setPlans((all) => all.filter((x) => x.id !== plan.id)); setEditing(false); go(evUrl(), true); say(`„${title}“ ist gelöscht.`); }} />}
      {plan && sharing && <EvShare plan={plan} onClose={() => setSharing(false)} />}
      <div className="ev-say" role="status">{note && <p>{note}</p>}</div>
    </div>
  );
}
