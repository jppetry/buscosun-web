/** Event planner — the small parts every view uses: icons, sheet, plus and minus, verdict mark. */
import { useEffect, useRef, type ReactNode } from 'react';
import type { EvLevel } from './evJudge';

const PATH = {
  tag: 'M5 6.5h14v13H5zM5 10.5h14M9 4v4M15 4v4', ablauf: 'M5 4v16M9 6h10v4H9zM9 14h6v4H9z', aufgaben: 'M4 7l1.8 1.8L9 5.5M4 15.5l1.8 1.8L9 14M12.5 7.5H20M12.5 16H20', planb: 'M12 20v-7M12 13 5.5 6.5M12 13l6.5-6.5M5.5 11V6.5H10M14 6.5h4.5V11',
  x: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', grip: 'M8 9h8M8 15h8', gripv: 'M9 8v8M15 8v8', share: 'M12 15V4M8 7.5 12 3.5l4 4M6 12v7.5h12V12', ok: 'M5 12.5l4.5 4.5L19 7.5',
  del: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7', go: 'm9.5 5 7 7-7 7', back: 'm14.5 5-7 7 7 7', here: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  undo: 'M9 7h6a5 5 0 0 1 0 10H8M12 3.5 8.5 7l3.5 3.5', warn: 'M12 6v7.5M12 17.6v.2', stop: 'M7 7l10 10M17 7 7 17', open: 'M9.2 9.4a2.9 2.9 0 1 1 4 2.7c-.8.4-1.2.9-1.2 1.9M12 17.6v.2',
} as const;
export type EvIcon = keyof typeof PATH;
export const Ico = ({ k, size = 22, w = 1.9 }: { k: EvIcon; size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATH[k]} /></svg>
);

const MARK: Record<EvLevel, EvIcon> = { passt: 'ok', knapp: 'warn', heikel: 'stop', offen: 'open', vorbei: 'minus' };
/** The verdict as a mark; its word always stands beside it or in the label. */
export const EvMark = ({ level }: { level: EvLevel }) => <i className={`ev-mark is-${level}`}><Ico k={MARK[level]} size={16} w={2.6} /></i>;

/** Value between minus and plus. `null` as handler = the end is reached. */
export function EvStep({ label, value, less, more, lessText, moreText }: { label: string; value: string; less: (() => void) | null; more: (() => void) | null; lessText: string; moreText: string }) {
  return (
    <div className="ev-step" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="ev-round" aria-label={lessText} disabled={!less} onClick={() => less?.()}><Ico k="minus" size={20} /></button>
      <b aria-live="polite">{value}</b>
      <button type="button" className="ev-round" aria-label={moreText} disabled={!more} onClick={() => more?.()}><Ico k="plus" size={20} /></button>
    </div>
  );
}

/** A sheet from below on the phone, a window on wide screens. Escape and a tap beside it close it; the focus goes back by itself. */
export function EvSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={box} className="ev-sheet" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div>
        <header><h2>{title}</h2><button type="button" className="ev-round" aria-label="Schließen" onClick={() => box.current?.close()}><Ico k="x" size={20} /></button></header>
        {children}
      </div>
    </dialog>
  );
}
