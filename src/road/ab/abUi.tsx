/** Autobahn page — small shared pieces: symbol, link, redraw on width or font change, what is not known. */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AB_ICON, abIconInk } from './abDraw';
import type { AbIcon, AbKnown } from './abSay';

export function Icon({ k, size = 40 }: { k: AbIcon; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill={AB_ICON[k][0]} /><path d={AB_ICON[k][1]} fill="none" stroke={abIconInk(k)} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
/** Redraws when the width or the web font changes. */
export function useSize(): number {
  const [n, set] = useState(0);
  useEffect(() => {
    let w = window.innerWidth;
    const f = () => { if (window.innerWidth !== w) { w = window.innerWidth; set((x) => x + 1); } };
    window.addEventListener('resize', f);
    void Promise.all([500, 600, 700].map((x) => document.fonts?.load(`${x} 16px 'League Spartan'`))).then(() => set((x) => x + 1), () => { /* system font stays */ });
    return () => window.removeEventListener('resize', f);
  }, []);
  return n;
}

/** Opens another level or view as a real navigation. */
export const AbOpen = createContext<(url: string) => void>(() => { /* set by the shell */ });
export function Go({ to, children, ...x }: { to: string; children: ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'>) {
  const open = useContext(AbOpen);
  return <a {...x} href={to} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); open(to); }}>{children}</a>;
}

/** What could not be read for a motorway ("A 8"), as a sentence; empty when everything is there. */
export function abMissing(known: AbKnown, road: string): string {
  const gap = known.gap.includes(road.replace(/\s/g, ''));
  return gap || (!known.live && !known.closed) ? 'Stau und Sperrungen: keine Daten.' : !known.live ? 'Stau und Unfälle: keine Daten.' : !known.closed ? 'Sperrungen: keine Daten.' : '';
}
