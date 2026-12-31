/** Shared pieces of the tabs "Lage" and "Forst": loading, cards, number tiles and the time band to drag. */
import { useCallback, useEffect, useRef, useState, type DependencyList, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';

export type Load<T> = { kind: 'loading' } | { kind: 'ok'; data: T } | { kind: 'error' };
/** Runs `fn` whenever `deps` change; `null` = nothing to load yet. A failure stays visible and can be tried again. */
export function useLoad<T>(fn: ((signal: AbortSignal) => Promise<T>) | null, deps: DependencyList): [Load<T>, () => void] {
  const [st, set] = useState<Load<T>>({ kind: 'loading' }), [n, again] = useState(0), ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    set({ kind: 'loading' });
    if (!ref.current) return;
    const ac = new AbortController();
    ref.current(ac.signal).then((data) => { if (!ac.signal.aborted) set({ kind: 'ok', data }); }, () => { if (!ac.signal.aborted) set({ kind: 'error' }); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [st, useCallback(() => again((v) => v + 1), [])];
}
export const got = <T,>(l: Load<T>): T | null => (l.kind === 'ok' ? l.data : null);

/** Calls `on(true)` while the element is on the screen: moving pictures rest outside it. */
export function useOnScreen(ref: RefObject<HTMLElement | null>, on: (v: boolean) => void, deps: DependencyList): void {
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => on(es[es.length - 1].isIntersecting));
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function Card({ title, tone, sub, className = '', children }: { title: string; tone?: 'red' | 'terra' | 'steel' | 'sage'; sub?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`br-ds-card lf-card ${className}`} aria-label={title}>
      <h3 className={`br-ds-eyebrow lf-h3${tone ? ` is-${tone}` : ''}`}>{title}</h3>
      {sub != null && <p className="lf-sub">{sub}</p>}
      {children}
    </section>
  );
}
export function Stats({ items }: { items: ReadonlyArray<{ label: string; value: string; note: string }> }) {
  return <div className="lf-stats">{items.map((s) => <div key={s.label}><span>{s.label}</span><b>{s.value}</b><span>{s.note}</span></div>)}</div>;
}
export function Failed({ text, retry }: { text: string; retry: () => void }) {
  return <p className="lf-note">{text} <button type="button" className="lf-link" onClick={retry}>Nochmal laden</button></p>;
}

const FONT = '"League Spartan","Segoe UI",sans-serif';
export interface Pen { g: CanvasRenderingContext2D; w: number; h: number; /** Height of the band above its labels. */ bh: number; text: (t: string, x: number, y: number, colour?: string, bold?: boolean) => void; knob: (x: number) => void; clip: (f: () => void) => void }

/** A band one drags along: `draw` paints it, `at` gets the place as 0…1, `step` the arrow keys. */
export function Band({ draw, deps, at, step, label, value, max, now }: { draw: (p: Pen) => void; deps: DependencyList; at: (f: number) => void; step: (d: number) => void; label: string; value: string; max: number; now: number }) {
  const ref = useRef<HTMLCanvasElement>(null), down = useRef(false), fn = useRef(draw);
  fn.current = draw;
  const paint = useCallback(() => {
    const c = ref.current; if (!c || !c.clientWidth) return;
    const w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d')!, bh = h - 20;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    const round = () => { g.beginPath(); g.roundRect(0, 0, w, bh, 12); };
    g.fillStyle = '#ede6d3'; round(); g.fill(); g.textAlign = 'center';
    fn.current({
      g, w, h, bh, clip: (f) => { g.save(); round(); g.clip(); f(); g.restore(); },
      text: (t, x, y, colour = '#6f5c3b', bold = false) => { g.font = `${bold ? 700 : 500} 14px ${FONT}`; g.fillStyle = colour; const m = g.measureText(t).width / 2 + 3; g.fillText(t, Math.max(m, Math.min(w - m, x)), y); },
      knob: (x0) => { const x = Math.max(8, Math.min(w - 8, x0)); g.lineCap = 'round'; g.strokeStyle = '#faf6ea'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, 25); g.lineTo(x, bh); g.stroke(); g.strokeStyle = '#2c2a26'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#2c2a26'; g.beginPath(); g.arc(x, bh, 7, 0, 7); g.fill(); g.fillStyle = '#faf6ea'; g.beginPath(); g.arc(x, bh, 2.6, 0, 7); g.fill(); },
    });
  }, []);
  useEffect(paint, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const ro = new ResizeObserver(paint); ro.observe(ref.current!); void document.fonts?.ready.then(paint); return () => ro.disconnect(); }, [paint]);
  const go = (e: PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); at(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  const key = (e: KeyboardEvent) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); step(d); } };
  return (
    <canvas
      ref={ref} className="lf-band" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={now} aria-valuetext={value}
      onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={(e) => { if (down.current) go(e); }}
      onPointerUp={() => { down.current = false; }} onPointerCancel={() => { down.current = false; }} onKeyDown={key}
    />
  );
}
