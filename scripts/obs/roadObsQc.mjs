/**
 * roadObsQc.mjs — Fusion 15, task G: the frozen check chain and offset rule for the air temperature of the road weather stations
 * (SWIS, `road/v1`) as a measurement product for buscosun Fusion (`audit/fusion-15/g/g-regel.md`). Pure; used by the offset fit
 * (`audit/fusion-15/g/g1.mjs`) and by the producer (`road-obs.mjs`), so both judge every value the same way. Frozen with its hash in
 * `audit/fusion-15/g/freeze.json` — a change here is a new rule.
 *
 *   Q0  hard rules incl. the neighbour band V-AW-62: as published (`validateRoadSlot` in the derive).
 *   Q1  the air against its own neighbour band (`roadNeighbourStat(…, 'ta')`): |ta − med| > thr ⇒ dropped; < 3 neighbours ⇒ kept.
 *   Q2  V-FB-6: a station whose mean |rs − ta| over the window exceeds 6 K (≥ 48 slots with both) is left out entirely.
 *   Q3  constant: ta unchanged (|Δ| ≤ 0.011 K) over ≥ 4 h, gaps ≤ 1 h ⇒ every value of the run dropped.
 *   Q4  jump: |ta − last valid value| > 8 K per 15 min (≤ 4 slots back) ⇒ dropped.
 *   Q5  td > ta + 0.5 K ⇒ td dropped. A dropped ta drops its td.
 * Held back: sha256('g-swis:' + id) uint32 big-endian mod 5 == 0. Offset per 3-h window of the UTC hour of the stamp.
 */
import { createHash } from 'node:crypto';
import { ROAD_DEW_ABOVE_AIR_K, ROAD_JUMP_K, ROAD_SLOT_MS, roadNeighbourStat } from '../../src/road/roadContract.ts';

export const ROBS = Object.freeze({
  heldSalt: 'g-swis', heldMod: 5,
  constH: 4, equalK: 0.011, gapMs: 3_600_000,
  jumpK: ROAD_JUMP_K, jumpBackSlots: 4,
  vfb6K: 6, vfb6MinSlots: 48,
  dewK: ROAD_DEW_ABOVE_AIR_K,
  binH: 3, offMinN: 200,
});

/** The held-back fifth of the SWIS stations (never fitted, never in `obs/v1r/latest.json`). */
export const roadHeldBack = (id) => createHash('sha256').update(`${ROBS.heldSalt}:${id}`).digest().readUInt32BE(0) % ROBS.heldMod === 0;

/** 3-h window of a stamp (UTC hour div 3), 0…7. */
export const roadOffsetBin = (ms) => Math.floor(new Date(ms).getUTCHours() / ROBS.binH);

/** Corrected temperature: ta − off_b. `off` = array of 8 offsets (K). */
export const roadCorrected = (ta, ms, off) => Math.round((ta - (off[roadOffsetBin(ms)] ?? 0)) * 100) / 100;

/**
 * Q3 + Q4 on one station's 15-min series (`ms` ascending, `ta` with null for missing): the keep mask. A value is kept unless it lies
 * in a run unchanged over ≥ 4 h or jumps more than 8 K per slot against the last valid value of the 4 slots before it.
 */
export function roadSeriesMask(ms, ta) {
  const n = ms.length, keep = new Array(n).fill(true);
  // Q3: runs of equal values, gaps ≤ 1 h between two present values
  let i = 0;
  while (i < n) {
    if (ta[i] == null) { i++; continue; }
    let j = i, last = i;
    for (let k = i + 1; k < n; k++) {
      if (ta[k] == null) { if (ms[k] - ms[last] > ROBS.gapMs) break; continue; }
      if (ms[k] - ms[last] > ROBS.gapMs || Math.abs(ta[k] - ta[i]) > ROBS.equalK) break;
      j = k; last = k;
    }
    if (ms[j] - ms[i] >= ROBS.constH * 3_600_000) for (let k = i; k <= j; k++) if (ta[k] != null) keep[k] = false;
    i = j + 1;
  }
  // Q4: jump against the last valid value (valid = present and not dropped by Q3/Q4) within 4 slots
  let prev = -1;
  for (let k = 0; k < n; k++) {
    if (ta[k] == null || !keep[k]) continue;
    if (prev >= 0 && ms[k] - ms[prev] <= ROBS.jumpBackSlots * ROAD_SLOT_MS) {
      const slots = Math.max(1, Math.round((ms[k] - ms[prev]) / ROAD_SLOT_MS));
      if (Math.abs(ta[k] - ta[prev]) > ROBS.jumpK * slots) { keep[k] = false; continue; }
    }
    prev = k;
  }
  return keep;
}

/** Q1: does `me.ta` fit its neighbours (all candidates of the same slot, `{ id, lat, lon, h, rs, ta }`)? */
export function roadAirFits(me, all) {
  const nb = roadNeighbourStat(me, all, 'ta');
  return nb == null || Math.abs(me.ta - nb.med) <= nb.thr;
}

/** Q2: the V-FB-6 stations of a window — `pairs` = Map id → [sum |rs − ta|, n]. */
export function roadVfb6Of(pairs) {
  const out = [];
  for (const [id, [s, n]] of pairs) if (n >= ROBS.vfb6MinSlots && s / n > ROBS.vfb6K) out.push(id);
  return out.sort();
}

/** Q5: the dew point of a kept air value, or null. */
export const roadDewOf = (ta, td) => (td == null || ta == null || td > ta + ROBS.dewK ? null : td);
