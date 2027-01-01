/** Event planner — plan B: from which weather on it goes inside, where to, and the message to everyone. */
import { useRef, useState } from 'react';
import { evTip } from './evAdvice';
import { EV_HORIZON } from './EvFar';
import { evJudge } from './evJudge';
import { EV_GUST, EV_RAIN } from './evLink';
import { evIndoors, evInside, evMessage, type EvLimits } from './evPlan';
import type { EvViewProps } from './EvPage';
import { evLead } from './evTime';
import { EvStep, Ico } from './evUi';

const STEP = 5;
export default function EvPlanB({ plan, change, undo, weather, nowMs, say }: EvViewProps) {
  const [open, setOpen] = useState(false), box = useRef<HTMLTextAreaElement>(null), { limits: lim, points } = plan, c = { dateISO: plan.dateISO, wx: weather.wx, lim, nowMs };
  const judged = points.map((p) => ({ p, level: evJudge(p, plan.dateISO, weather.wx, lim, nowMs).level })), bad = judged.filter((x) => x.level === 'heikel').map((x) => x.p);
  const inside = evInside(plan), text = evMessage(plan, [...inside, ...bad.map((p) => p.id)]), far = evLead(plan.dateISO, nowMs) > EV_HORIZON, tent = points.some((p) => p.spot === 'tent');
  const took = points.filter((p) => inside.includes(p.id)).map((p) => p.name).join(', ');
  const set = (patch: Partial<EvLimits>) => change({ ...plan, limits: { ...lim, ...patch } });
  const apply = () => { const ids = bad.map((p) => p.id); change({ ...plan, points: evIndoors(points, ids), inside: [...new Set([...inside, ...ids])] }, true); say('Plan B gilt. Die Uhrzeiten bleiben.'); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); say('Die Nachricht ist kopiert.'); } catch { box.current?.focus(); box.current?.select(); say('Kopieren ging nicht. Der Text ist markiert, du kannst ihn so übernehmen.'); }
  };
  const state = (kind: string, title: string, note: string) => <section className={`ev-card ${kind}`}><h1>{title}</h1><p>{note}</p></section>;
  return (
    <main className="ev-planb">
      <div>
        {bad.length ? <section className="ev-card is-bad"><h1>{bad.length === 1 ? 'Ein Punkt liegt' : `${bad.length} Punkte liegen`} über deiner Grenze</h1>{bad.map((p) => <p key={p.id}><b>{p.name}:</b> {evTip(p, c)}</p>)}<button type="button" className="ev-btn" onClick={apply}>Plan B übernehmen</button></section>
          : far ? state('', 'Grenzen jetzt festlegen', 'Sobald es eine Vorhersage gibt, wird sie daran gemessen.')
            : weather.state === 'loading' ? state('', 'Vorhersage wird geladen …', 'Deine Grenzen kannst du schon festlegen.')
              : weather.state === 'failed' ? <section className="ev-card"><h1>Die Vorhersage lädt gerade nicht</h1><p>Deine Grenzen und die Nachricht kannst du trotzdem ändern.</p><button type="button" className="ev-btn" onClick={weather.reload}>Noch einmal laden</button></section>
                : took ? <section className="ev-card is-good"><h1>Plan B gilt</h1><p>Drinnen statt draußen: {took}.</p>{undo && <button type="button" className="ev-btn is-lite" onClick={undo}><Ico k="undo" size={20} />Rückgängig</button>}</section>
                  : judged.some((x) => x.level === 'offen') ? state('', 'Noch nicht alles bekannt', 'Für einen Teil deiner Zeiten fehlt die Vorhersage.') : state('is-good', 'Plan A hält', points.length ? 'Kein Punkt liegt über deinen Grenzen.' : 'Es steht noch nichts im Programm.')}
        <section className="ev-card">
          <h2>Deine Grenzen</h2>
          <p>Ab Böen von {lim.gustKmh} km/h oder {lim.rainPct} % Regenrisiko geht es nach drinnen.</p>
          {open ? <div className="ev-steps">
            <EvStep label="Böen, draußen und im Zelt" value={`${lim.gustKmh} km/h`} lessText="Grenze für Böen senken" moreText="Grenze für Böen anheben" less={lim.gustKmh > EV_GUST[0] ? () => set({ gustKmh: Math.max(EV_GUST[0], lim.gustKmh - STEP) }) : null} more={lim.gustKmh < EV_GUST[1] ? () => set({ gustKmh: Math.min(EV_GUST[1], lim.gustKmh + STEP) }) : null} />
            <EvStep label="Regenrisiko, nur draußen" value={`${lim.rainPct} %`} lessText="Grenze für Regenrisiko senken" moreText="Grenze für Regenrisiko anheben" less={lim.rainPct > EV_RAIN[0] ? () => set({ rainPct: Math.max(EV_RAIN[0], lim.rainPct - STEP) }) : null} more={lim.rainPct < EV_RAIN[1] ? () => set({ rainPct: Math.min(EV_RAIN[1], lim.rainPct + STEP) }) : null} />
          </div> : <button type="button" className="ev-btn is-lite" onClick={() => setOpen(true)}>Grenzen ändern</button>}
          <p className="ev-note">Das sind Vorgaben, keine amtlichen Sicherheitswerte.{tent ? ' Was dein Zelt aushält, sagt der Verleiher.' : ''}</p>
        </section>
      </div>
      <section className="ev-card">
        <h2>Dann gilt Plan B</h2>
        <label className="ev-field">Wohin ihr ausweicht<input value={plan.alt} maxLength={60} placeholder="z. B. Gasthaus am Hafen" onChange={(e) => change({ ...plan, alt: e.target.value })} /></label>
        <label className="ev-field">Nachricht an alle<textarea ref={box} readOnly rows={4} value={text} /></label>
        <button type="button" className="ev-btn is-lite" onClick={() => void copy()}>Nachricht kopieren</button>
      </section>
    </main>
  );
}
