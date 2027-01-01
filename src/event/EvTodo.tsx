/** Event planner — what to do and by when. The list follows programme and weather; own notes stand under „Jetzt“. */
import { useMemo, useState } from 'react';
import { evIcs } from './evCal';
import { evId } from './evPlan';
import type { EvViewProps } from './EvPage';
import { evSaveFile } from './evSave';
import { evSun } from './evSun';
import { evTasks, evToggle, type EvTask } from './evTasks';
import { evDayText } from './evTime';
import { Ico } from './evUi';

const MAX_OWN = 30;
export default function EvTodo({ plan, change, weather, nowMs, say }: EvViewProps) {
  const [draft, setDraft] = useState(''), sun = useMemo(() => (plan.place ? evSun(plan.dateISO, plan.place.lat, plan.place.lon) : null), [plan.dateISO, plan.place]);
  const tasks = evTasks(plan, { dateISO: plan.dateISO, wx: weather.wx, lim: plan.limits, nowMs }, sun?.set ?? null), done = tasks.filter((t) => t.done).length;
  const groups = [...new Set(tasks.map((t) => t.dateISO))].map((d) => ({ d, items: tasks.filter((t) => t.dateISO === d) }));
  const own = (t: EvTask) => plan.own.some((o) => o.id === t.id);
  const add = () => { const title = draft.trim().slice(0, 80); if (!title) return; change({ ...plan, own: [...plan.own, { id: evId(), title }] }); setDraft(''); };
  // Ticked or not, a deleted note leaves nothing behind.
  const drop = (t: EvTask) => change({ ...plan, own: plan.own.filter((o) => o.id !== t.id), done: plan.done.filter((d) => d.id !== t.id) });
  return (
    <main className="ev-todo">
      <div className="ev-side">
        <h1>{done} von {tasks.length} erledigt</h1>
        <div className="ev-prog" aria-hidden="true"><i style={{ width: `${tasks.length ? (done / tasks.length) * 100 : 0}%` }} /></div>
      </div>
      <div className="ev-groups">{groups.map(({ d, items }) => <section key={d ?? 'now'}><h2>{d ? evDayText(d) : 'Jetzt'}</h2><ul>{items.map((t) => (
        <li key={t.id} className={t.done ? 'is-done' : undefined}>
          <label><input type="checkbox" checked={t.done} onChange={() => change(evToggle(plan, t))} /><span><b>{t.title}</b>{t.note}</span>{t.deadline && <em>Stichtag</em>}</label>
          {own(t) && <button type="button" className="ev-round" aria-label={`„${t.title}“ löschen`} onClick={() => drop(t)}><Ico k="del" size={20} /></button>}
        </li>))}</ul></section>)}</div>
      <div className="ev-side is-below">
        {plan.own.length < MAX_OWN && <form onSubmit={(e) => { e.preventDefault(); add(); }}><label className="ev-field">Eigene Aufgabe<input value={draft} maxLength={80} placeholder="z. B. Musik bestellen" onChange={(e) => setDraft(e.target.value)} /></label><button type="submit" className="ev-round" aria-label="Aufgabe hinzufügen"><Ico k="plus" /></button></form>}
        <button type="button" className="ev-btn is-lite" onClick={() => { evSaveFile(evIcs(plan, tasks, nowMs), 'text/calendar;charset=utf-8', `buscosun-${plan.dateISO}.ics`); say('Die Kalenderdatei ist gespeichert. Öffne sie, dann stehen Event und offene Aufgaben in deinem Kalender.'); }}><Ico k="tag" size={20} />In meinen Kalender</button>
        <p className="ev-note">buscosun schickt keine Nachrichten. Dein Kalender erinnert dich.</p>
      </div>
    </main>
  );
}
