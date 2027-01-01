/** Event planner — more than 14 days ahead: what is usual here on that calendar day, and when the first forecast comes. No verdict. */
import { useEvUsual } from './evLoad';
import type { EvViewProps } from './EvPage';
import { evAddDays, evDayText } from './evTime';

export const EV_HORIZON = 14;

export default function EvFar({ plan, weather, readOnly }: Pick<EvViewProps, 'plan' | 'weather'> & { readOnly?: boolean }) {
  const { state, usual: u, station } = useEvUsual(plan.place, weather.heightM, plan.dateISO, true), day = evDayText(plan.dateISO).split(', ')[1];
  const wait = state === 'loading' && weather.state !== 'failed', deg = (x: number) => `${Math.round(x)}°`;
  return (
    <section className="ev-card ev-far">
      <h2>So ist es hier meist am {day}</h2>
      {u && station ? <>
        <dl>
          <div><dt>Höchstwert meist</dt><dd>{Math.round(u.p10)} bis {deg(u.p90)}</dd></div>
          <div><dt>Wärmster und kältester Tag</dt><dd>{deg(u.hi)} und {deg(u.lo)}</dd></div>
          <div><dt>Regen an diesem Tag</dt><dd>in {u.wetYears} von {u.years} Jahren</dd></div>
        </dl>
        <p>Gemessen an der Station {station.name}, {Math.round(station.distanceKm)} km entfernt.</p>
      </> : <p role="status">{wait ? 'Wird geladen …' : 'Für diesen Ort gibt es keine passende Messreihe in der Nähe.'}</p>}
      <p><b>Die erste Vorhersage gibt es am {evDayText(evAddDays(plan.dateISO, -EV_HORIZON))}.</b>{readOnly ? '' : ' Plane bis dahin mit einem Ort, an dem ihr auch drinnen sein könnt.'}</p>
    </section>
  );
}
