/**
 * Early start of the globe's data (goal 26.12.2026): the worker looks up the run and loads the first field of the DEFAULT
 * view while the page chunk still downloads. `GlobeMap` takes the running answer (`takeGlobeStart`); for any other view, or
 * without an early start, it loads as before. Only the default view: a link with a query picks its own field, height or time.
 */
import { loadGlobe, resolveRun } from './gfsClient';
import type { GfsRun, GlobeRaw, GlobeSel } from './gfs';

export interface GlobeStart { run: Promise<GfsRun>; raw: Promise<GlobeRaw> }
const WARM_TTL_MS = 60_000;
let warm: { key: string; at: number; start: GlobeStart } | null = null;
const keyOf = (fhour: number, sel: GlobeSel) => `${fhour}|${sel.height}|${sel.overlay}`;

function begin(fhour: number, sel: GlobeSel): GlobeStart {
  const run = resolveRun();
  const raw = run.then((r) => loadGlobe(r, fhour, sel));
  raw.catch(() => { /* reported by the page */ });
  return { run, raw };
}

export function warmGlobe(): void {
  const sel: GlobeSel = { height: 'sfc', overlay: 'wind' };
  if (!warm || Date.now() - warm.at > WARM_TTL_MS) warm = { key: keyOf(0, sel), at: Date.now(), start: begin(0, sel) };
}

/** The running start for this view, once — or a new one. */
export function takeGlobeStart(fhour: number, sel: GlobeSel): GlobeStart {
  const hit = warm;
  warm = null;
  return hit && hit.key === keyOf(fhour, sel) && Date.now() - hit.at <= WARM_TTL_MS ? hit.start : begin(fhour, sel);
}
