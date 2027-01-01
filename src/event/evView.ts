/** Event planner — the address: which plan, which of its four parts (pure). */
export type EvTab = 'tag' | 'ablauf' | 'aufgaben' | 'planb';
export const EV_TABS: readonly (readonly [EvTab, string])[] = [['tag', 'Tag'], ['ablauf', 'Ablauf'], ['aufgaben', 'Aufgaben'], ['planb', 'Plan B']];

export function evUrl(id?: string, tab: EvTab = 'ablauf'): string {
  return id ? `/eventplaner?plan=${encodeURIComponent(id)}${tab === 'ablauf' ? '' : `&bereich=${tab}`}` : '/eventplaner';
}
export function evView(search: string): { id: string | null; tab: EvTab } {
  const q = new URLSearchParams(search), b = q.get('bereich');
  return { id: q.get('plan') || null, tab: EV_TABS.find(([t]) => t === b)?.[0] ?? 'ablauf' };
}
