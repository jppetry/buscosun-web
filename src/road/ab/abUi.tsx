/** Autobahn page — small shared pieces: symbol, link, redraw on width or font change, what is not known. */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AB_ICON, abIconInk } from './abDraw';
import type { AbIcon, AbKnown } from './abSay';
import type { AbTown } from './abFind';
import { loadWkPlaces } from '../../map/wk/wkPlaces';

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

/** Line symbols of the bars and lists. */
const GLYPH = {
  map: 'm9 4-6 2.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4zM9 4v13.5M15 6.5V20', road: 'M8 3 4.5 21M16 3l3.5 18M12 4v3M12 10.5v3M12 17v3', way: 'M6 17c0-6 12-4 12-10M6 21.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM18 6.9a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z', dots: 'M4 20h.01M9 20h.01M9 15h.01M14 20h.01M14 15h.01M14 10h.01M14 5h.01M19 20h.01M19 15h.01',
  therm: 'M14 14.2V5a2.5 2.5 0 0 0-5 0v9.2a4.5 4.5 0 1 0 5 0zM11.5 9v8', drop: 'M12 3.5S5.5 10.4 5.5 14.7a6.5 6.5 0 0 0 13 0C18.5 10.4 12 3.5 12 3.5z', wind: 'M3 9h11a2.8 2.8 0 1 0-2.8-2.8M3 13h15.5a2.8 2.8 0 1 1-2.8 2.8M3 17h7.5a2.2 2.2 0 1 1-2.2 2.2', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19',
  go: 'm9.5 5 7 7-7 7', back: 'm14.5 5-7 7 7 7', x: 'M6 6l12 12M18 6 6 18', pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z', find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21', swap: 'M8 4v15m0 0-4-4m4 4 4-4M16 20V5m0 0-4 4m4-4 4 4',
  layers: 'm12 3 9 4.5-9 4.5-9-4.5L12 3zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', light: 'M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7.5h.01M12 12h.01M12 16.5h.01', warn: 'M12 3.5 2.8 19.5h18.4L12 3.5zM12 10v4.5M12 17.2v.1',
} as const;
export type AbGlyph = keyof typeof GLYPH;
export const Glyph = ({ k }: { k: AbGlyph }) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" className="abt-gl"><path d={GLYPH[k]} /></svg>;

/** All towns of the country for the searches, read once somebody searches. */
export function useTowns(on: boolean): AbTown[] {
  const [t, set] = useState<AbTown[]>([]);
  useEffect(() => { if (!on) return; let live = true; loadWkPlaces().then((a) => { if (live) set(a.filter((x) => x.cc === 'DE' && !x.peak)); }, () => { /* cities and junctions remain */ }); return () => { live = false; }; }, [on]);
  return t;
}
