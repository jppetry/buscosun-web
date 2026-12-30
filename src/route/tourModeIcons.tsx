/** The four activity icons of the simple route view (phase TN) — shared by the start page and the result. */
import type { TourMode } from './tourMode';

const BIKE = <><circle cx="7.5" cy="19.5" r="5" /><circle cx="24.5" cy="19.5" r="5" /><path d="M7.5 19.5 12 9h7l5.5 10.5M11 12.5h9.5l-5 7h-8M19 9V6.5h3M10 7.5h4" /></>;
const SHAPE = {
  fuss: <><circle cx="17" cy="4.2" r="2.3" /><path d="m16.5 9-3 6.5 4.5 4 1 6M13.5 15.5 12 20l-3.5 5.5M16.5 9l-4.500 3-1 3.500M17 10.500l2.500 3 3.500.500M24.500 11v14.500" /></>,
  lauf: <><circle cx="19.5" cy="4.2" r="2.3" /><path d="m18 9-4.500 6 5 3.500-1.500 7M13.500 15.500l-2 4H6M18 9l-5.500-.500-3 3.500M18.500 10l2.500 3.500h4" /></>,
  rad: BIKE,
  ebike: <>{BIKE}<path d="m17 .8-2.500 3.700h3.400L15.700 8" strokeWidth="1.8" /></>,
};

export function ModeIcon({ id }: { id: TourMode }) {
  return <svg viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SHAPE[id]}</svg>;
}
