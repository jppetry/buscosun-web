/**
 * Event planner — the day as a band: the weather in steps of their true width, the daylight, and the programme on top of it. It stands
 * upright on the phone (44 px an hour) and lies flat from 900 px on. A point moves only by its handle, so the page scrolls beside it.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { EV_DAYS, evAnswer, evBestShift, evFar, evGoodStarts, type EvCtx } from './evAdvice';
import { evDrag, evLanes, evLight, evRainColor, evRange, evSpotText, evWxText } from './evBand';
import EvFar from './EvFar';
import { EV_WORD, evJudge, type EvLevel } from './evJudge';
import { MAX_POINTS } from './evLink';
import { useEvWarnings } from './evLoad';
import type { EvViewProps } from './EvPage';
import { evAdd, evEdit, evShift, type EvPoint as Point } from './evPlan';
import EvPoint from './EvPoint';
import { evSun } from './evSun';
import { evHm, evHour, evLead, evMs } from './evTime';
import { EvMark, Ico } from './evUi';

const PX_UP = 44, WIDE = '(min-width: 900px)';

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => { const m = window.matchMedia(WIDE), on = () => setWide(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return wide;
}
const hours = (n: number): string => (n === 1 ? 'eine Stunde' : n === 0.5 ? 'eine halbe Stunde' : `${String(n).replace('.', ',')} Stunden`);

export default function EvProgramme({ readOnly = false, top, children, ...view }: EvViewProps & { readOnly?: boolean; top?: ReactNode; children?: ReactNode }) {
  const { plan, change, undo, weather, nowMs, say } = view, { dateISO, limits: lim } = plan, wide = useWide();
  const [sel, setSel] = useState<string | null>(null), [drag, setDrag] = useState<{ id: string; from: number; at: number; start: number; px: number } | null>(null);
  const band = useRef<HTMLDivElement>(null), moved = useRef(false);
  const points = useMemo(() => (drag ? evEdit(plan.points, drag.id, { start: drag.start }) : plan.points), [plan.points, drag]);
  const c: EvCtx = { dateISO, wx: weather.wx, lim, nowMs }, far = evLead(dateISO, nowMs) > EV_DAYS || (weather.state === 'ready' && evFar(plan.points, c)), sun = useMemo(() => (plan.place ? evSun(dateISO, plan.place.lat, plan.place.lon) : null), [dateISO, plan.place]);
  const [a, b] = evRange(plan.points), span = b - a, at = (h: number): string => `${((h - a) / span) * 100}%`, len = (h: number): string => `${(h / span) * 100}%`;
  // Half an hour is too small to tap: such a point is drawn an hour long, and its neighbour moves beside it.
  const drawn = points.map((p) => ({ ...p, hours: Math.max(1, p.hours) })), lanes = evLanes(drawn), rows = Math.max(1, ...drawn.map((p) => lanes[p.id].of));
  const place = (from: number, long: number, lane = 0, of = 1): CSSProperties => (wide ? { left: at(from), width: len(long), top: `${(lane / of) * 100}%`, height: `${100 / of}%` } : { top: at(from), height: len(long), left: `${(lane / of) * 100}%`, width: `${100 / of}%` });
  const judged = points.map((p) => ({ p, v: evJudge(p, dateISO, weather.wx, lim, nowMs) })), named = (l: EvLevel) => judged.filter((x) => x.v.level === l).map((x) => x.p.name).join(', ');
  const open = points.filter((p) => p.spot !== 'in'), ready = weather.state === 'ready', show = ready && !far;
  const canBest = !readOnly && show && open.length > 0 && !judged.some((x) => x.v.level === 'offen') && points.every((p) => evMs(dateISO, p.start) > nowMs);
  const first = points.length ? Math.min(...points.map((p) => p.start)) : 8, last = points.length ? Math.max(...points.map((p) => p.start + p.hours)) : 24;
  const warnings = useEvWarnings(plan.place, evMs(dateISO, first), evMs(dateISO, last));
  const steps = show ? weather.wx.filter((s) => !s.clima).map((s) => ({ s, from: Math.max(a, evHour(dateISO, s.fromMs)), to: Math.min(b, evHour(dateISO, s.toMs)) })).filter((x) => x.to > x.from) : [];
  const fine = [...new Set(steps.map((x) => x.s.stepH))].sort((x, y) => x - y), now = evHour(dateISO, nowMs), chosen = points.find((p) => p.id === sel);

  const pick = (id: string) => { setSel(sel === id && wide ? null : id); };
  useEffect(() => { if (sel && !wide) band.current?.querySelector(`[data-point="${sel}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [sel, wide]);
  const close = () => { const id = sel; setSel(null); window.requestAnimationFrame(() => band.current?.querySelector<HTMLElement>(`[data-point="${id}"] button`)?.focus({ preventScroll: true })); };
  const move = (id: string, start: number) => { const p = plan.points.find((x) => x.id === id); if (p && start !== p.start) change({ ...plan, points: evEdit(plan.points, id, { start }) }, true); };
  const along = (e: PointerEvent): number => (wide ? e.clientX + (band.current?.parentElement?.scrollLeft ?? 0) : e.clientY + window.scrollY);
  const grip = (p: Point) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      moved.current = false;
      const r = band.current?.getBoundingClientRect();
      setDrag({ id: p.id, from: p.start, at: along(e), start: p.start, px: r ? (wide ? r.width : r.height) / span : PX_UP });
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (!drag || drag.id !== p.id) return;
      if (!wide) { if (e.clientY < 130) window.scrollBy(0, -10); else if (e.clientY > window.innerHeight - 130) window.scrollBy(0, 10); }
      // The band keeps its length while a point moves; beyond its ends the plus and minus keys lead on.
      const start = Math.min(b - p.hours, Math.max(a, evDrag(drag.from, p.hours, along(e) - drag.at, drag.px)));
      if (Math.abs(along(e) - drag.at) > 4) moved.current = true;
      if (start !== drag.start) setDrag({ ...drag, start });
    },
    onPointerUp: () => { if (drag) move(drag.id, drag.start); setDrag(null); },
    onPointerCancel: () => setDrag(null),
    onClick: () => { if (!moved.current) pick(p.id); moved.current = false; },
    onKeyDown: (e: KeyboardEvent) => {
      const by = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -0.5 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 0.5 : 0;
      if (by) { e.preventDefault(); move(p.id, Math.max(0, p.start + by)); }
    },
  });
  const best = () => {
    const by = evBestShift(plan.points, c);
    if (!by) { say('Deine Zeiten sind schon die besten für diesen Tag.'); return; }
    change({ ...plan, points: evShift(plan.points, by) }, true);
    say(`Alles ${hours(Math.abs(by))} ${by < 0 ? 'früher' : 'später'}.`);
  };
  const add = () => { const next = evAdd(plan.points); change({ ...plan, points: next }, true); setSel(next[next.length - 1].id); };
  const headline = !plan.place ? (readOnly ? 'Der Ort steht noch nicht fest' : 'Wo findet es statt?') : weather.state === 'loading' && !far ? 'Vorhersage wird geladen …' : weather.state === 'failed' && !far ? 'Die Vorhersage lädt gerade nicht' : evAnswer(points, c);
  const sub = [show && named('heikel') && `Zu heikel: ${named('heikel')}`, show && named('knapp') && `Knapp: ${named('knapp')}`, sun && `Sonnenuntergang ${evHm(sun.set)}`].filter(Boolean);
  const source = fine.length ? `buscosun Fusion${weather.stampMs ? `, geladen um ${evHm(evHour(dateISO, weather.stampMs) - Math.floor(evHour(dateISO, weather.stampMs) / 24) * 24)} Uhr` : ''}. ${fine.length > 1 ? `Stufen von ${fine.join(' und ')} Stunden` : fine[0] === 1 ? 'Stundenwerte' : `Werte für je ${fine[0]} Stunden`}${fine.includes(6) ? ', noch grob' : ''}. Regenrisiko und Böen gelten für die ganze Stufe.` : '';

  return (
    <main className={`ev-day${chosen ? ' has-sel' : ''}${readOnly ? ' is-read' : ''}`}>
      {top}
      <div className="ev-headline">
        <div aria-live="polite"><h1>{headline}</h1><p>{sub.map((t) => <span key={String(t)}>{t}</span>)}</p></div>
        {(!readOnly || weather.state === 'failed') && <div className="ev-do">
          {canBest && <button type="button" className="ev-btn" onClick={best}>Beste Zeit finden</button>}
          {weather.state === 'failed' && !far && <button type="button" className="ev-btn" onClick={weather.reload}>Noch einmal laden</button>}
          {!readOnly && undo && <button type="button" className="ev-round" aria-label="Rückgängig" title="Rückgängig" onClick={undo}><Ico k="undo" /></button>}
          {!readOnly && plan.points.length < MAX_POINTS && <button type="button" className="ev-btn is-lite ev-add" onClick={add}><Ico k="plus" size={20} />Punkt<span className="ev-vh"> hinzufügen</span></button>}
        </div>}
      </div>
      {warnings.failed && <a className="ev-official is-off" href="/warnungen"><Ico k="warn" /><span><b>Amtliche Warnungen laden gerade nicht</b>Alle Warnungen ansehen</span><Ico k="go" size={20} /></a>}
      {warnings.items.map((w, i) => <a key={`${i}${w.headline}`} className="ev-official" href="/warnungen"><Ico k="warn" /><span><b>{w.headline ?? 'Warnung'}</b>{w.sender ? `Amtliche Warnung: ${w.sender}` : 'Amtliche Warnung'}</span><Ico k="go" size={20} /></a>)}
      {far && <EvFar plan={plan} weather={weather} readOnly={readOnly} />}
      <div className="ev-scroll">
        <div ref={band} className={`ev-band${wide ? ' is-flat' : ''}`} style={wide ? { minWidth: span * 60, '--rows': rows } as CSSProperties : { height: span * PX_UP }}>
          <div className="ev-wx">
            {Array.from({ length: span }, (_, i) => a + i).filter((h) => !steps.some((x) => x.from <= h && x.to > h)).map((h) => <div key={h} style={place(h, 1)}><span>{evHm(h).split(':')[0]} Uhr</span></div>)}
            {steps.map(({ s, from, to }) => (
              <div key={s.fromMs} className={to - from > 1 ? 'is-long' : undefined} style={{ ...place(from, to - from), background: evRainColor(s.rainPct) }}>
                <span>{to - from > 1 ? `${evHm(from).split(':')[0]} bis ${evHm(to).split(':')[0]} Uhr` : `${evHm(from).split(':')[0]} Uhr`}</span>
                <b>{s.tempC === null ? '–' : `${Math.round(s.tempC)}°`}</b>
                <em><span className="ev-vh">{s.snow ? 'Schnee ' : 'Regen '}</span>{s.rainPct === null ? '–' : `${s.rainPct} %`}</em>
                <em><span className="ev-vh">Böen </span>{s.gustKmh === null ? '–' : <>{s.gustKmh}<small> km/h</small></>}</em>
              </div>))}
          </div>
          <div className="ev-light" style={{ background: evLight(sun, a, b, wide) }}>
            {now > a && now < b && <i className="ev-now" style={wide ? { left: at(now) } : { top: at(now) }} />}
            {chosen && show && !readOnly && chosen.spot !== 'in' && evGoodStarts(chosen, c).map(([s, e]) => <i key={s} className="ev-good" style={wide ? { left: at(s), width: len(e - s + 0.5) } : { top: at(s), height: len(e - s + 0.5) }} />)}
            {drawn.map((d) => {
              const { p, v } = judged.find((x) => x.p.id === d.id) as (typeof judged)[number], lane = lanes[p.id], word = far || !ready ? '' : EV_WORD[v.level];
              const inner = <>{word && <EvMark level={v.level} />}<span><b>{p.name}</b><span>{evHm(p.start)}<i>, {evSpotText(p.spot)}</i></span>{word && <em className={`is-${v.level}`}>{word}</em>}</span></>;
              return (
                <div key={p.id} data-point={p.id} className={`ev-block${p.id === sel ? ' is-sel' : ''}${drag?.id === p.id ? ' is-drag' : ''}${d.hours < 1.5 ? ' is-short' : ''}${lane.of > 2 ? ' is-third' : lane.of > 1 ? ' is-half' : ''}`} style={place(Math.min(d.start, b - d.hours), d.hours, lane.lane, wide ? rows : lane.of)}>
                  <div>{readOnly ? <div className="ev-in">{inner}</div> : <>
                    <button type="button" className="ev-in" aria-expanded={p.id === sel} aria-label={`${p.name}, ${evHm(p.start)} bis ${evHm(p.start + p.hours)}, ${evSpotText(p.spot)}${word ? `, ${word}` : ''}`} onClick={() => pick(p.id)}>{inner}</button>
                    <button type="button" className="ev-grip" aria-label={`${p.name} verschieben`} {...grip(p)}><Ico k={wide ? 'gripv' : 'grip'} size={20} /></button></>}
                  </div>
                </div>);
            })}
          </div>
        </div>
      </div>
      {source && <p className="ev-source">{source}</p>}
      <div className="ev-under">
        {children}
        {!readOnly && (chosen ? <EvPoint key={chosen.id} {...view} far={far || !ready} id={chosen.id} onClose={close} /> : wide && points.length > 0 && <p className="ev-card">Klick einen Punkt an, um ihn zu ändern, oder zieh ihn am Griff an eine andere Zeit.</p>)}
        {points.length > 0 && <ol className="ev-list">{[...judged].sort((x, y) => x.p.start - y.p.start).map(({ p, v }) => (
          <li key={p.id}>{show && <EvMark level={v.level} />}<time>{evHm(p.start)} bis {evHm(p.start + p.hours)}</time><span><b>{p.name}, {evSpotText(p.spot)}</b>{show ? [p.spot === 'in' ? '' : EV_WORD[v.level], evWxText(p, v)].filter(Boolean).join(': ') : ''}</span></li>))}</ol>}
      </div>
    </main>
  );
}
