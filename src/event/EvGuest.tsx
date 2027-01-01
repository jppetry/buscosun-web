/** Event planner — a shared plan as its guests see it: read only, with today's weather. Nothing of it is kept in this browser. */
import { useMemo } from 'react';
import { evIcs } from './evCal';
import { evDecode } from './evLink';
import { useEvNow, useEvWeather } from './evLoad';
import { evPast } from './evPlan';
import EvProgramme from './EvProgramme';
import { evSaveFile } from './evSave';
import { evPlaceName } from './EvStart';
import { evDayText } from './evTime';
import { EvRadar } from './EvToday';
import { evUrl } from './evView';

const nothing = () => { /* a guest changes nothing */ };

export default function EvGuest({ hash, go, onHome }: { hash: string; go: (url: string) => void; onHome: () => void }) {
  const plan = useMemo(() => evDecode(hash), [hash]), nowMs = useEvNow(), past = !!plan && evPast(plan, nowMs), weather = useEvWeather(past ? null : plan?.place ?? null);
  const where = plan ? [evPlaceName(plan.place), evDayText(plan.dateISO)].filter(Boolean).join(' · ') : '', own = <button type="button" className="ev-btn is-lite" onClick={() => go(evUrl())}>Eigenen Plan machen</button>;
  return (
    <div className="ev-page">
      <header className="ev-head">
        <a className="ev-tile" href="/" onClick={(e) => { e.preventDefault(); onHome(); }} aria-label="Zur Startseite von buscosun"><img src="/buscosun-mark.svg" width={24} height={24} alt="" /></a>
        {plan ? <p className="ev-title"><b>{plan.title}</b><span>{where}</span></p> : <b className="ev-name">Eventplaner</b>}
      </header>
      {!plan ? <main className="ev-lost"><h1>Dieser Link ist unvollständig</h1><p>Beim Verschicken ist wohl ein Teil verloren gegangen. Lass ihn dir noch einmal schicken.</p>{own}</main>
        : past ? <main className="ev-lost"><h1>Dieses Event ist vorbei</h1><p>{plan.title}, {evDayText(plan.dateISO)}</p>{own}</main>
          : (
            <EvProgramme plan={plan} change={nothing} undo={null} weather={weather} nowMs={nowMs} say={nothing} readOnly top={<EvRadar plan={plan} nowMs={nowMs} />}>
              <section className="ev-card ev-guest">
                {plan.alt.trim() && <><h2>Falls das Wetter kippt</h2><p>Ab Böen von {plan.limits.gustKmh} km/h oder {plan.limits.rainPct} % Regenrisiko geht es drinnen weiter: {plan.alt.trim()}.</p></>}
                <button type="button" className="ev-btn" onClick={() => evSaveFile(evIcs(plan, [], Date.now()), 'text/calendar;charset=utf-8', `buscosun-${plan.dateISO}.ics`)}>In meinen Kalender</button>
                {own}
              </section>
            </EvProgramme>)}
    </div>
  );
}
