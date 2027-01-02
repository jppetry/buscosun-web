/** Event planner — the same programme on each of the next 14 days, and the day that suits it best. */
import { useState, type CSSProperties } from 'react';
import { EV_DAYS, evAnswer, evBestDay, evFar } from './evAdvice';
import { evRainColor } from './evBand';
import EvFar from './EvFar';
import { EV_WORD, evDayRow } from './evJudge';
import type { EvViewProps } from './EvPage';
import { evAddDays, evDayText, evLead, evToday } from './evTime';
import { EvMark, Ico } from './evUi';

export default function EvDay({ plan, change, undo, weather, nowMs, say }: EvViewProps) {
  const [weekend, setWeekend] = useState(true), lead = evLead(plan.dateISO, nowMs), today = evToday(nowMs), ctx = { wx: weather.wx, lim: plan.limits, nowMs };
  if (lead > EV_DAYS || (weather.state === 'ready' && evFar(plan.points, { ...ctx, dateISO: plan.dateISO }))) return <main className="ev-days-page"><div className="ev-headline"><h1>Dafür ist es noch zu früh</h1></div><EvFar plan={plan} weather={weather} /></main>;
  const days = Array.from({ length: Math.max(EV_DAYS, lead + 1) }, (_, i) => evAddDays(today, i)), ready = weather.state === 'ready';
  const rows = days.map((d) => evDayRow(plan.points, d, weather.wx, plan.limits, nowMs)), best = ready ? evBestDay(plan.points, days, ctx, weekend) : null;
  const take = (dateISO: string) => { if (dateISO === plan.dateISO) return; change({ ...plan, dateISO }, true); say(`Dein Event ist jetzt am ${evDayText(dateISO)}.`); };
  return (
    <main className="ev-days-page">
      <div className="ev-headline">
        <div><h1>{weather.state === 'failed' ? 'Die Vorhersage lädt gerade nicht' : !ready ? 'Vorhersage wird geladen …' : !plan.points.length ? 'Noch kein Programm' : best ? `Am besten passt ${evDayText(best)}` : 'Welcher Tag passt?'}</h1>
          {best && <p>{evAnswer(plan.points, { ...ctx, dateISO: best })}.{best === plan.dateISO ? ' Das ist schon dein Tag.' : ''}</p>}</div>
        <div className="ev-do">
          {weather.state === 'failed' && <button type="button" className="ev-btn" onClick={weather.reload}>Noch einmal laden</button>}
          {best && best !== plan.dateISO && <button type="button" className="ev-btn" onClick={() => take(best)}>Diesen Tag nehmen</button>}
          {undo && <button type="button" className="ev-round" aria-label="Rückgängig" title="Rückgängig" onClick={undo}><Ico k="undo" /></button>}
        </div>
      </div>
      <label className="ev-check"><input type="checkbox" role="switch" checked={weekend} onChange={(e) => setWeekend(e.target.checked)} />Nur Samstag und Sonntag vorschlagen</label>
      {ready && plan.points.length > 0 && <div className="ev-table">
        <div className="ev-th" aria-hidden="true"><span>Tag</span><span>höchstens</span><span>Regenrisiko</span><span>Urteil</span></div>
        {rows.map((r) => {
          const mine = r.dateISO === plan.dateISO, [wd, rest] = evDayText(r.dateISO).split(', ');
          return (
            <button key={r.dateISO} type="button" className={r.dateISO === best ? 'is-best' : undefined} aria-pressed={mine} onClick={() => take(r.dateISO)}
              aria-label={`${evDayText(r.dateISO)}${mine ? ', dein Tag' : ''}: ${EV_WORD[r.level]}${r.tMaxC === null ? '' : `, höchstens ${Math.round(r.tMaxC)}°`}${r.rainPct === null ? '' : `, Regenrisiko ${r.rainPct} %`}${r.coarse ? ', noch grob' : ''}`}>
              <span className="ev-d"><b>{wd}, {rest.split(' ')[0]}</b><small>{mine ? 'dein Tag' : r.coarse ? 'grob' : ''}</small></span>
              <b className="ev-t">{r.tMaxC === null ? '–' : `${Math.round(r.tMaxC)}°`}</b>
              <span className="ev-r"><i style={{ '--p': `${r.rainPct ?? 0}%`, background: evRainColor(Math.min(100, (r.rainPct ?? 0) + 35)) } as CSSProperties} /></span>
              <span className="ev-pct">{r.rainPct === null ? '–' : `${r.rainPct} %`}</span>
              <span className={`ev-l is-${r.level}`}><EvMark level={r.level} /><em className={`is-${r.level}`}>{EV_WORD[r.level]}</em></span>
            </button>);
        })}
      </div>}
      {ready && <p className="ev-source">Alle Werte gelten für die Stunden, in denen ihr draußen oder im Zelt seid. Ab dem sechsten Tag ist die Vorhersage noch grob.</p>}
    </main>
  );
}
