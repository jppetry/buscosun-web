/** Weather archive — small building blocks: icons, width, reading with finger / mouse / keys, sheet, fold, fact tile. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DailyRecord } from './historyModel';

const P: Record<string, string> = {
  cal: 'M4 8.500a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM4 10.500h16M8.500 3v4M15.500 3v4',
  left: 'm14.500 5-7 7 7 7', right: 'm9.500 5 7 7-7 7', close: 'm6 6 12 12M18 6 6 18', both: 'm8 7-5 5 5 5M16 7l5 5-5 5',
  search: 'M17.500 11a6.500 6.500 0 1 1-13 0 6.500 6.500 0 0 1 13 0M16 16l5 5', more: 'M5 12h.01M12 12h.01M19 12h.01',
};
export const Icon = ({ k, size = 20 }: { k: keyof typeof P; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className="wa-ic" strokeWidth={k === 'more' ? 3 : undefined} aria-hidden="true"><path d={P[k]} /></svg>
);

/** Sun, cloud, rain or snow of a day, from sunshine, rain and temperature. */
export function DayIcon({ r }: { r: DailyRecord }) {
  const wet = (r.precipMm ?? 0) >= 1, snow = wet && (r.tMaxC ?? 9) <= 1, sun = r.sunshineH;
  const k = snow ? 's' : wet ? 'r' : sun != null && sun >= 6 ? 'o' : sun != null && sun < 1.5 ? 'w' : 'h';
  const Sun = ({ x, y, q }: { x: number; y: number; q: number }) => (
    <g stroke="#ffd574" strokeWidth="4"><circle cx={x} cy={y} r={q} fill="#ffd574" stroke="none" />
      {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return <path key={i} d={`M${x + c * (q + 6)} ${y + s * (q + 6)}L${x + c * (q + 12)} ${y + s * (q + 12)}`} />; })}</g>
  );
  return (
    <svg className="wa-dayic" viewBox="0 0 96 96" aria-hidden="true">
      {k === 'o' ? <Sun x={50} y={46} q={19} /> : (k === 'h' || (k === 'r' && (sun ?? 0) >= 5)) && <Sun x={63} y={31} q={13} />}
      {k !== 'o' && <path d="M24 66a15 15 0 0 1 2-30 20 20 0 0 1 38-3 16 16 0 0 1 9 33z" fill="#fffdf6" stroke="none" />}
      {k === 'r' && <path d="M34 75l-4 11M50 75l-4 11M66 75l-4 11" stroke="#bfe0ff" strokeWidth="5" />}
      {k === 's' && <g fill="#fffdf6" stroke="none"><circle cx="32" cy="80" r="4" /><circle cx="49" cy="85" r="4" /><circle cx="66" cy="80" r="4" /></g>}
    </svg>
  );
}

/** Width of an element in px; the pictures are drawn 1:1 so their text keeps its size. */
export function useWidth<T extends Element>(): [(el: T | null) => void, number] {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect(); ro.current = null;
    if (!el) return;
    const read = () => setW(Math.round(el.getBoundingClientRect().width));
    read(); ro.current = new ResizeObserver(read); ro.current.observe(el);
  }, []);
  return [ref, w];
}

/**
 * Reading a picture of `n` columns: a finger drags, a click sets, arrow keys step; the mouse only looks (`hover`) so that the chosen
 * year is still there when it moves on to the button below.
 */
export function useReader(n: number, set: (i: number) => void, label: string, text: (i: number) => string, chosen: number, left = 0) {
  const [hover, setHover] = useState<number | null>(null);
  const down = useRef(false);
  const at = Math.max(0, Math.min(n - 1, hover ?? chosen));
  const pick = (e: PointerEvent<Element>) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left - left) / (r.width - left)) * n))); };
  const props = {
    tabIndex: 0, role: 'slider', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': n - 1, 'aria-valuenow': at, 'aria-valuetext': n ? text(at) : undefined,
    onPointerDown: (e: PointerEvent<Element>) => { down.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); setHover(null); set(pick(e)); },
    onPointerMove: (e: PointerEvent<Element>) => { if (down.current) set(pick(e)); else if (e.pointerType === 'mouse') setHover(pick(e)); },
    onPointerUp: () => { down.current = false; }, onPointerCancel: () => { down.current = false; }, onPointerLeave: () => setHover(null),
    onKeyDown: (e: KeyboardEvent<Element>) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[e.key]; if (d) { e.preventDefault(); setHover(null); set(Math.max(0, Math.min(n - 1, at + d))); } },
  } as const;
  return { at, props };
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useLayoutEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  useEffect(() => { const p = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = p; }; }, []);
  // Into the page root, not <body>: the colours (light / dark) hang on it.
  return createPortal(
    <dialog ref={ref} className="wa-dialog" aria-label={title} onCancel={(e) => { e.preventDefault(); close.current(); }} onClick={(e) => { if (e.target === e.currentTarget) close.current(); }}>
      <div className="wa-sheet"><div className="wa-sheet-hd"><h2>{title}</h2><button type="button" className="wa-x" aria-label="Schließen" onClick={() => close.current()}><Icon k="close" /></button></div>{children}</div>
    </dialog>, document.querySelector('.wa') ?? document.body);
}

export function Fold({ title, sub, children, open, onOpen }: { title: string; sub?: string; children: ReactNode; open?: boolean; onOpen?: (o: boolean) => void }) {
  const [seen, setSeen] = useState(!!open);
  return (
    <details className="wa-fold" open={open} onToggle={(e) => { const o = e.currentTarget.open; if (o) setSeen(true); onOpen?.(o); }}>
      <summary><span>{title}{sub && <small>{sub}</small>}</span></summary><div>{seen && children}</div>
    </details>
  );
}

export function Seg<T extends string | number>({ label, items, value, onPick, two }: { label: string; items: readonly (readonly [T, string])[]; value: T | null; onPick: (v: T) => void; two?: boolean }) {
  return <div className={`wa-seg${two ? ' is-two' : ''}`} role="group" aria-label={label}>{items.map(([k, n]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onPick(k)}>{n}</button>)}</div>;
}
export function Chips<T extends string | number>({ label, items, on, onPick }: { label: string; items: readonly (readonly [T, string, boolean?])[]; on: (v: T) => boolean; onPick: (v: T) => void }) {
  return <div className="wa-opt"><p>{label}</p><div className="wa-chips">{items.map(([k, n, off]) => <button key={k} type="button" aria-pressed={on(k)} disabled={off} onClick={() => onPick(k)}>{n}</button>)}</div></div>;
}

export function Fact({ name, value, sub, part, color, onClick }: { name: string; value: string; sub: string; part?: number | null; color?: string; onClick?: () => void }) {
  const inner = <><span>{name}</span><b>{value}</b><span>{sub}</span>{part != null && <i><u style={{ width: `${Math.max(2, Math.min(100, part))}%`, background: color } as CSSProperties} /></i>}</>;
  return onClick ? <button type="button" onClick={onClick}>{inner}</button> : <div>{inner}</div>;
}
