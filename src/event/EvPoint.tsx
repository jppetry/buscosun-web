/** Event planner — one programme point: its weather, what to do about it, and every change without dragging. */
import { useEffect, useRef, useState } from 'react';
import { evFix, evGoodStarts, evTip, type EvCtx } from './evAdvice';
import { evSpotText, evWxText } from './evBand';
import { EV_WORD, evJudge } from './evJudge';
import { EV_LAST_HOUR, evEdit, evRemove, type EvPoint as Point, type EvSpot } from './evPlan';
import { evHm } from './evTime';
import type { EvViewProps } from './EvPage';
import { EvMark, EvStep, Ico } from './evUi';

const SPOTS: readonly (readonly [EvSpot, string])[] = [['out', 'Draußen'], ['tent', 'Im Zelt'], ['in', 'Drinnen']];

export default function EvPoint({ plan, change, undo, weather, nowMs, say, far, id, onClose }: EvViewProps & { far: boolean; id: string; onClose: () => void }) {
  const p = plan.points.find((x) => x.id === id), [typed, setTyped] = useState<string | null>(null), box = useRef<HTMLElement>(null);
  // Only what was typed since is kept; otherwise the field follows the plan, also after „Rückgängig“.
  const keepName = () => { const n = typed?.trim(); setTyped(null); if (p && n && n !== p.name) change({ ...plan, points: evEdit(plan.points, id, { name: n }) }, true); };
  const close = useRef(onClose);
  close.current = () => { keepName(); onClose(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close.current(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!p) return null;
  const c: EvCtx = { dateISO: plan.dateISO, wx: weather.wx, lim: plan.limits, nowMs }, v = evJudge(p, plan.dateISO, weather.wx, plan.limits, nowMs);
  const set = (patch: Partial<Omit<Point, 'id'>>) => change({ ...plan, points: evEdit(plan.points, id, patch) }, true);
  const fix = far ? null : evFix(plan.points, id, c), good = !far && p.spot !== 'in' && evGoodStarts(p, c).length > 0;
  return (
    <section ref={box} className="ev-card ev-point" aria-label={`${p.name} ändern`}>
      <div className="ev-prow">
        <input aria-label="Name des Punktes" value={typed ?? p.name} maxLength={60} onChange={(e) => setTyped(e.target.value)} onBlur={keepName} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        {undo && <button type="button" className="ev-round ev-only-phone" aria-label="Rückgängig" onClick={undo}><Ico k="undo" /></button>}
        <button type="button" className="ev-round" aria-label={`${p.name} entfernen`} onClick={() => { change({ ...plan, points: evRemove(plan.points, id) }, true); say(`„${p.name}“ ist entfernt.`); onClose(); }}><Ico k="del" size={20} /></button>
        <button type="button" className="ev-round" aria-label="Schließen" onClick={() => close.current()}><Ico k="x" size={20} /></button>
      </div>
      <div className="ev-verdict" aria-live="polite">
        {!far && <EvMark level={v.level} />}
        <p>{!far && <b>{[p.spot === 'in' ? '' : EV_WORD[v.level], evWxText(p, v)].filter(Boolean).join(': ') || evSpotText(p.spot)}</b>}{evTip(p, c)}</p>
      </div>
      {good && <p className="ev-goodkey"><i />Gute Zeiten für den Beginn</p>}
      {fix && <button type="button" className="ev-btn" onClick={() => set(fix.kind === 'time' ? { start: fix.start } : { spot: fix.spot })}>{fix.kind === 'time' ? `Auf ${evHm(fix.start)} Uhr verlegen` : fix.spot === 'tent' ? 'Ins Zelt verlegen' : 'Nach drinnen verlegen'}</button>}
      <div className="ev-steps">
        <EvStep label="Beginn" value={evHm(p.start)} lessText="30 Minuten früher" moreText="30 Minuten später" less={p.start > 0 ? () => set({ start: p.start - 0.5 }) : null} more={p.start + p.hours < EV_LAST_HOUR ? () => set({ start: p.start + 0.5 }) : null} />
        <EvStep label="Dauer" value={`${String(p.hours).replace('.', ',')} h`} lessText="30 Minuten kürzer" moreText="30 Minuten länger" less={p.hours > 0.5 ? () => set({ hours: p.hours - 0.5 }) : null} more={p.start + p.hours < EV_LAST_HOUR ? () => set({ hours: p.hours + 0.5 }) : null} />
      </div>
      <div className="ev-seg" role="group" aria-label="Wo">{SPOTS.map(([s, n]) => <button key={s} type="button" aria-pressed={p.spot === s} onClick={() => { if (p.spot !== s) set({ spot: s }); }}>{n}</button>)}</div>
    </section>
  );
}
