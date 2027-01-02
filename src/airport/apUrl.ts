/**
 * Airport weather — the address: `/flughafenwetter`, `/flughafenwetter/flughaefen`, `/flughafenwetter/landungen` (`?art=starts`) and
 * `/flughafenwetter/fra` (`?b=radar`). Pure; the first part of a view is never written. `?k=` is what the map shows.
 */
export const AP_PATH = '/flughafenwetter';
export const AP_TABS = [
  { id: 'jetzt', name: 'Jetzt', sub: 'Lage, Warnungen' }, { id: 'bahnen', name: 'Bahnen', sub: 'Wind je Bahn' }, { id: 'radar', name: 'Radar', sub: 'Regen, Schnee' },
  { id: 'himmel', name: 'Himmel', sub: 'Wolken, Höhenwind' }, { id: 'ausblick', name: 'Ausblick', sub: 'Stunden und Tage' }, { id: 'fluege', name: 'Flüge', sub: 'gemessener Wind' },
] as const;
export type ApTab = (typeof AP_TABS)[number]['id'];
export const AP_MODES = [{ id: 'wetter', name: 'Wetter' }, { id: 'radar', name: 'Radar' }, { id: 'wind', name: 'Wind' }, { id: 'wolken', name: 'Wolken' }] as const;
export type ApMode = (typeof AP_MODES)[number]['id'];
export type ApView = { v: 'karte'; mode: ApMode } | { v: 'flughaefen' } | { v: 'landungen'; k: 'L' | 'S' } | { v: 'flughafen'; id: string; tab: ApTab };
/** `null` = no such address. Whether the airport exists is decided by the page (the list of airports is data). */
export function parseApUrl(seg: string | null | undefined, search: string): ApView | null {
  const q = new URLSearchParams(search), s = seg?.toLowerCase() ?? '';
  if (!s) return { v: 'karte', mode: AP_MODES.find((m) => m.id === q.get('k'))?.id ?? 'wetter' };
  if (s === 'flughaefen') return { v: 'flughaefen' };
  if (s === 'landungen') return { v: 'landungen', k: q.get('art') === 'starts' ? 'S' : 'L' };
  return /^[a-z]{3}$/.test(s) ? { v: 'flughafen', id: s, tab: AP_TABS.find((t) => t.id === q.get('b'))?.id ?? 'jetzt' } : null;
}
export function buildApUrl(v: ApView): string {
  if (v.v === 'karte') return v.mode === 'wetter' ? AP_PATH : `${AP_PATH}?k=${v.mode}`;
  if (v.v === 'flughafen') return `${AP_PATH}/${v.id}${v.tab === 'jetzt' ? '' : `?b=${v.tab}`}`;
  return v.v === 'landungen' && v.k === 'S' ? `${AP_PATH}/landungen?art=starts` : `${AP_PATH}/${v.v}`;
}
