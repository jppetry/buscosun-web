/** Event planner — above the programme: the radar on the day itself, and what is different since the last visit. */
import { useEffect, useState } from 'react';
import { evChanges, evSeen, evSeenDue, type EvCtx, type EvSeen } from './evAdvice';
import { useEvRain } from './evLoad';
import type { EvViewProps } from './EvPage';
import { evPast, type EvPlan } from './evPlan';
import { evHoldOff, evRainText } from './evRadar';
import { evBox, evReadSeen, evWriteSeen } from './evStore';
import { evMs, evSince } from './evTime';

/** `onLater`: only the owner can move the programme. */
export function EvRadar({ plan, nowMs, onLater }: { plan: EvPlan; nowMs: number; onLater?: () => void }) {
  const rain = useEvRain(plan.place, evMs(plan.dateISO, 0) <= nowMs && !evPast(plan, nowMs)), text = evRainText(rain);
  return text && (
    <section className="ev-radar">
      <div role="status"><span>Regenradar</span><h2>{text}</h2></div>
      {onLater && evHoldOff(plan.points, plan.dateISO, rain, nowMs) && <button type="button" className="ev-btn" onClick={onLater}>Alles eine Stunde später</button>}
    </section>
  );
}

const SAME_VISIT_MS = 6 * 3_600_000, SETTLE_MS = 4000;
/** What was there when this visit began; kept while the page is open, so the news stays when the view is changed. */
const visits = new Map<string, { atMs: number; seen: EvSeen | null }>();
function visitOf(id: string): EvSeen | null {
  let v = visits.get(id);
  if (!v || Date.now() - v.atMs > SAME_VISIT_MS) visits.set(id, v = { atMs: Date.now(), seen: evReadSeen(evBox(), id) });
  return v.seen;
}

export function EvNews({ plan, weather, nowMs }: Pick<EvViewProps, 'plan' | 'weather' | 'nowMs'>) {
  const [before] = useState(() => visitOf(plan.id)), ready = weather.state === 'ready', where = plan.place ? `${plan.place.lat},${plan.place.lon}` : '';
  // Kept once the forecast stands still: it comes in parts, and a half one would be no state to compare with.
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => {
      const box = evBox(), now = evSeen(plan.points, { dateISO: plan.dateISO, wx: weather.wx, lim: plan.limits, nowMs: Date.now() }, where);
      if (evSeenDue(evReadSeen(box, plan.id), now)) evWriteSeen(box, plan.id, now);
    }, SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [ready, plan, weather.wx, where]);
  const c: EvCtx = { dateISO: plan.dateISO, wx: weather.wx, lim: plan.limits, nowMs }, news = ready && before ? evChanges(before, plan.points, c, where) : [];
  return before && news.length > 0 && <section className="ev-card ev-news"><h2>Geändert seit {evSince(before.atMs, nowMs)}</h2><ul>{news.map((t) => <li key={t}>{t}</li>)}</ul></section>;
}
