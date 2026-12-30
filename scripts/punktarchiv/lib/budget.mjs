/**
 * budget.mjs — time budgets of the archive collector (30.12.2026, audit/punktarchiv-robust.md).
 *
 * The 29.12. slot was lost although everything had been fetched: the live path took 47 instead of 5–14 minutes (GeoSphere
 * answered the forecast requests slowly), the job hit its limit before the slot was written, and the measurements were asked
 * for after midnight UTC, when the SMN day file already held the next day. So: no phase may take the slot down with it, and
 * the measurements are fetched before midnight even while the live path is still running.
 * Pure functions with an injectable clock — `verify-punktarchiv.mjs` (10) runs them.
 */
const MIN = 60_000, DAY = 86_400_000;

/** Longest time the live path may take (regular: 5–14 min). */
export const LIVE_BUDGET_MS = 30 * MIN;
/** Budget of all truth requests together (POI + TAWES + SMN; regular < 1 min). */
export const TRUTH_BUDGET_MS = 15 * MIN;
/** Budget of the INCA analysis batches (regular < 1 min; up to 90 s per batch when the API hangs). */
export const INCA_BUDGET_MS = 8 * MIN;
/** The 23:00 values of TAWES/SMN appear up to 25 min after the hour (measured, PA3): not before slot + 20 min … */
export const TRUTH_AFTER_SLOT_MS = 20 * MIN;
/** … but at the latest this long before midnight UTC, when the SMN day file starts over. */
export const TRUTH_BEFORE_MIDNIGHT_MS = 12 * MIN;

/** When the measurements have to be fetched at the latest, whether or not the live path has finished. */
export function truthDueMs(slotAtMs) {
  const midnight = (Math.floor(slotAtMs / DAY) + 1) * DAY;
  return Math.max(slotAtMs, Math.min(slotAtMs + TRUTH_AFTER_SLOT_MS, midnight - TRUTH_BEFORE_MIDNIGHT_MS));
}

/**
 * Start of the UTC day the SMN day file holds: the day of the FETCH, not of the slot. A slot of 23:20 whose measurements are
 * read at 00:05 (or a slot rebuilt the next day with `--now`) finds the next day in that file.
 */
export function smnDayStart(slotAtMs, fetchAtMs) {
  return Math.floor(Math.max(slotAtMs, fetchAtMs) / DAY) * DAY;
}

/**
 * `fn(item, signal)` over all items with `limit` workers, but never past `deadlineMs`: what is running then is aborted AND
 * abandoned (a source that ignores the signal cannot hold the slot), what has not started is not started.
 * Returns the items without a result, in list order.
 */
export async function mapUntil(items, limit, deadlineMs, fn, now = Date.now) {
  const done = new Array(items.length).fill(false);
  const ac = new AbortController();
  let expired = false, timer = null, next = 0;
  const deadline = new Promise((resolve) => { timer = setTimeout(resolve, Math.max(0, deadlineMs - now())); })
    .then(() => { expired = true; ac.abort(new Error('Zeitbudget')); });
  const worker = async () => {
    while (!expired && next < items.length) { const i = next++; await fn(items[i], ac.signal, () => expired); if (!expired) done[i] = true; }
  };
  await Promise.race([Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker)), deadline]);
  clearTimeout(timer);
  return items.filter((_, i) => !done[i]);
}

/** `read()` up to `waits.length + 1` times, pausing in between, never starting an attempt after `deadlineMs`. */
export async function withRetry(read, { waits = [5_000, 20_000], deadlineMs = Infinity, now = Date.now } = {}) {
  for (let k = 0; ; k++) {
    if (now() >= deadlineMs) throw new Error('Zeitbudget der Messwerte erschöpft');
    try { return await read(); } catch (e) {
      if (k >= waits.length || now() + waits[k] >= deadlineMs) throw e;
      await new Promise((r) => setTimeout(r, waits[k]));
    }
  }
}
