/**
 * Event planner — visibility. Free of imports: the start page, the shared rail and the route load it. Until Jan switches `EV_LIVE` on,
 * tile, palette entry, rail icon and page exist only with `?ev=1` (remembered in `localStorage.ev`); `?ev=0` hides them again.
 * After switching: `npm run edge:share` (the share bundle carries the value).
 */
export const EV_LIVE = false as boolean;

/** `?ev=0|1` beats `localStorage.ev`, which beats `EV_LIVE`. */
export function evFlagFrom(search: string = typeof location !== 'undefined' ? location.search : '', stored?: string | null, live: boolean = EV_LIVE): boolean {
  const q = new URLSearchParams(search).get('ev');
  if (q === '0' || q === '1') return q === '1';
  let s = stored;
  if (s === undefined) { try { s = localStorage.getItem('ev'); } catch { s = null; } }
  return s === '0' || s === '1' ? s === '1' : live;
}

/** Keeps an explicit `?ev=0|1` for the next pages (the query is gone after the first click). */
export function rememberEvFlag(search: string = typeof location !== 'undefined' ? location.search : ''): void {
  const q = new URLSearchParams(search).get('ev');
  if (q !== '0' && q !== '1') return;
  try { localStorage.setItem('ev', q); } catch { /* blocked store: the query still works per page */ }
}
