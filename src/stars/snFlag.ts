/**
 * Stargazing — visibility. Free of imports: the start page, the shared rail and the route load it. Until Jan switches `SN_LIVE` on,
 * tile, palette entry, rail icon and page exist only with `?sn=1` (remembered in `localStorage.sn`); `?sn=0` hides them again.
 * After switching: `npm run edge:share` (the share bundle carries the value).
 */
export const SN_LIVE = false as boolean;

/** `?sn=0|1` beats `localStorage.sn`, which beats `SN_LIVE`. */
export function snFlagFrom(search: string = typeof location !== 'undefined' ? location.search : '', stored?: string | null, live: boolean = SN_LIVE): boolean {
  const q = new URLSearchParams(search).get('sn');
  if (q === '0' || q === '1') return q === '1';
  let s = stored;
  if (s === undefined) { try { s = localStorage.getItem('sn'); } catch { s = null; } }
  return s === '0' || s === '1' ? s === '1' : live;
}

/** Keeps an explicit `?sn=0|1` for the next pages (the query is gone after the first click). */
export function rememberSnFlag(search: string = typeof location !== 'undefined' ? location.search : ''): void {
  const q = new URLSearchParams(search).get('sn');
  if (q !== '0' && q !== '1') return;
  try { localStorage.setItem('sn', q); } catch { /* blocked store: the query still works per page */ }
}
