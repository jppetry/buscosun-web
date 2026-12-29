/**
 * meltlevels.mjs — phase GD: the melt run on the three answers of buscosun Fusion (tongue, median elevation, top) instead of one answer and a lapse.
 * Pure, no I/O. Diagnosis and check against mountain stations: audit/gletscher-schmelzlauf-temperatur.md.
 *
 * `forcing.levels` = `{ z, t, sg, mid }` of the forcing OWNER (`makeLevels`): three elevations in ascending order, the hourly series and sigmas of their
 * answers, and which of the three is the median answer (almost always the middle one). A glacier on a neighbour's
 * forcing reads the neighbour's levels at its own elevations. Between the levels the temperature is linear, outside them the gradient of the nearest two
 * answers is kept between `LINE_LAPSE_LIMITS` (the rule the snowpack already uses, `tempAtElevation` of the weather core; the verifier compares the two).
 * An hour in which one of the three answers has no temperature takes the lapse of before (the caller hands it in as `fallback`).
 */
import { LINE_LAPSE_LIMITS, LINE_LAPSE_STANDARD, LINE_LAPSE_MIN_SPAN_M } from './weathercore.mjs';

/** What the melt document says about its band temperatures (`temp`). */
export const MELT_LEVELS_RULE = Object.freeze({ rule: 'three-answers', between: 'linear', outside: LINE_LAPSE_LIMITS, freezing: 'cells-else-lapse', origin: 'set' });

const fin = Number.isFinite;

/** The levels of a forcing from tongue, median elevation and top. A few glaciers have a catalogue median outside their own bands: the order is by elevation. */
export function makeLevels(z, t, sg = null) {
  const o = [0, 1, 2].sort((a, b) => z[a] - z[b]);
  return { z: o.map((i) => z[i]), t: o.map((i) => t[i]), sg: sg ? o.map((i) => sg[i]) : null, mid: o.indexOf(1) };
}

/** The gradient (K/m, negative = colder above) used below the lowest (`e` = 0) or above the highest (`e` = 2) level. */
function outerGradient(z, T, e) {
  const span = z[1] - z[e];
  return Math.abs(span) < LINE_LAPSE_MIN_SPAN_M ? LINE_LAPSE_STANDARD : Math.min(LINE_LAPSE_LIMITS[1], Math.max(LINE_LAPSE_LIMITS[0], (T[1] - T[e]) / span));
}

/** Temperature at `zq` from the temperatures `T` (3) at the elevations `z` (3) of one hour. */
export function levelTempAt(zq, z, T) {
  if (zq < z[0] || zq > z[2]) { const e = zq < z[0] ? 0 : 2; return T[e] + outerGradient(z, T, e) * (zq - z[e]); }
  const a = zq <= z[1] ? 0 : 1, span = z[a + 1] - z[a], w = span > 0 ? (zq - z[a]) / span : 0;
  return (1 - w) * T[a] + w * T[a + 1];
}

/**
 * The three series of one scenario. `path` is a scenario of the MEDIAN answer (`scenarioPaths`); tongue and top move by the same standard-normal deviation
 * times their own sigma (as the scenarios of the snowpack do). `path` = null: the expected series.
 */
export function levelsOfPath(levels, { t50, sg50, path = null, n }) {
  if (!path) return levels.t;
  return levels.t.map((arr, l) => {
    const out = new Float64Array(n), s = levels.sg?.[l];
    for (let h = 0; h < n; h++) {
      const d = path[h] - t50[h];
      out[h] = l === levels.mid ? path[h] : arr[h] + (s && fin(s[h]) && sg50?.[h] > 0 ? (d / sg50[h]) * s[h] : d);
    }
    return out;
  });
}

/** Temperature per elevation of `zs` for the first `n` hours (one series each); an hour without all three levels takes `fallback(zq)[h]`. */
export function tempsAt(zs, levels, t3, n, fallback) {
  const T = [0, 0, 0];
  return zs.map((zq) => {
    const out = new Float64Array(n);
    let fb = null;
    for (let h = 0; h < n; h++) {
      T[0] = t3[0][h]; T[1] = t3[1][h]; T[2] = t3[2][h];
      out[h] = fin(T[0]) && fin(T[1]) && fin(T[2]) ? levelTempAt(zq, levels.z, T) : (fb ??= fallback(zq))[h];
    }
    return out;
  });
}
