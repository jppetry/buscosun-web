/**
 * Load times of the map in ONE console line per map call — "[buscosun] Ladezeit: Karte x,x s · Wind x,x s · Radar DE x,x s · … · Radar fein x,x s".
 * Each part is the time until its picture is drawn for the first time, counted from the opening of the page (first view) or
 * from the start of the route change (later views, `noteNavigation` from the router). Reads clocks only, changes nothing.
 */
export type LoadPart = 'map' | 'wind' | 'DE' | 'AT' | 'CH' | 'fine';

const LABEL: ReadonlyArray<readonly [LoadPart, string]> = [['map', 'Karte'], ['wind', 'Wind'], ['DE', 'Radar DE'], ['AT', 'AT'], ['CH', 'CH'], ['fine', 'Radar fein']];
export const LOAD_TIMES_MAX_MS = 30_000;

interface NavState { initialized: boolean; historyAction: string; location: { pathname: string; search: string }; navigation: { state: string } }
const viewKey = (l: { pathname: string; search: string }) => `${l.pathname}|${new URLSearchParams(l.search).get('ansicht') ?? ''}`;

/** `performance.now()` at the start of the current view; 0 = the page itself was opened with it. */
let viewStart = 0;
let before: number | null = null;   // start of the view a running navigation leaves
let lastKey: string | null = null;

/** Every router state (main.tsx). A `replace` (canonical path, camera in the query) is no new view. */
export function noteNavigation(s: NavState): void {
  if (!s.initialized) return;
  const key = viewKey(s.location);
  if (lastKey === null) lastKey = key;
  if (s.navigation.state !== 'idle') {
    if (before === null) { before = viewStart; viewStart = performance.now(); }
    return;
  }
  if (key === lastKey || s.historyAction === 'REPLACE') { if (before !== null) viewStart = before; }
  else if (before === null) viewStart = performance.now();
  before = null;
  lastKey = key;
}

/** Time since the current view was opened (ms) — the clock of the start cover (`router/usePageCover.ts`). */
export const sinceViewStart = (): number => performance.now() - viewStart;

export class LoadTimes {
  /** A map created long after its view began (behind another view) counts from its own start. */
  private readonly start = performance.now() - viewStart > LOAD_TIMES_MAX_MS ? performance.now() : viewStart;
  private readonly at: Partial<Record<LoadPart, number>> = {};
  private readonly wanted: () => readonly LoadPart[];
  private readonly onDone?: () => void;
  private readonly timer: number;
  private over = false;

  /** `wanted` = the parts of the active layers; the line comes when all of them are drawn, at the latest after 30 s. */
  constructor(wanted: () => readonly LoadPart[], onDone?: () => void) {
    this.wanted = wanted;
    this.onDone = onDone;
    this.timer = window.setTimeout(() => this.print(), Math.max(0, LOAD_TIMES_MAX_MS - (performance.now() - this.start)));
  }

  get done(): boolean { return this.over; }

  drawn(part: LoadPart): void {
    if (this.over || this.at[part] !== undefined) return;
    this.at[part] = performance.now() - this.start;
    this.check();
  }

  /** Again when a wanted part dropped out (no fine radar picture for this view). */
  check(): void {
    if (!this.over && this.wanted().every((p) => this.at[p] !== undefined)) this.print();
  }

  dispose(): void { this.over = true; window.clearTimeout(this.timer); }

  private print(): void {
    if (this.over) return;
    this.dispose();
    const s = (ms: number | undefined) => (ms === undefined ? '–' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
    console.info(`[buscosun] Ladezeit: ${LABEL.map(([p, l]) => `${l} ${s(this.at[p])}`).join(' · ')}`);
    this.onDone?.();
  }
}
