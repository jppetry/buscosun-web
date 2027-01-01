/**
 * buscosun Fusion 16 — the height rule (phase GM-T6/GM-T7 of the glacier snow model, `audit/gletscher-schneemodell.md` §3s.5–§3s.6,
 * V-GM-199/202/204). Pure functions, no state.
 *
 * Without an inversion profile (always in t2/t3, in t1 where ICON-D2 has none) PAP 4 lapses the cube temperature with 6,5 K/km from
 * the model ground to the point. High above a coarse model ground (summits, glaciers: 500–950 m) that is 2–4 K too cold in autumn.
 * The rule mixes in the temperature of the free atmosphere from the cube's own pressure levels (925/850/700 hPa) where the point lies
 * well ABOVE the model ground: weight 0 up to `d0M`, linear to 1 at `d1M` (capped per tier); on or below the model ground (valleys,
 * basins with cold air the levels cannot see) nothing changes.
 *
 * Measured before the code (frozen rules, read-only, point archive): GM-T6 (sha256 a4e68f6b…, 01.11.–04.12.) found the cause, GM-T7
 * (sha256 b8139eda…) judged the rule on the UNSEEN days 14.09.–31.10.: better in t1, t2 and t3, at night, in DE/AT/CH and on hills
 * below 1 500 m (t2 at ≥ 2 000 m MAE 2,12 → 1,25 K). The t3 cap 0,7 (V-GM-204: +0,9 K overshoot at dh > 600 m) is SET, not measured.
 * Not measured: summer (the hindcast has no 700 hPa, V-GM-203).
 */

/** The constants of the rule (set from GM-T7: ramp 100 → 500 m; t3 cap from V-GM-204, set). */
export const HEIGHT_RULE_SET = Object.freeze({
  d0M: 100,
  d1M: 500,
  maxWeight: Object.freeze({ t1: 1, t2: 1, t3: 0.7 } as const),
});

const G = 9.80665, R_DRY = 287.05, STD_LAPSE = 0.0065;

export interface PressureLevels { t925: number | null; t850: number | null; t700: number | null }

/**
 * Temperature of the free atmosphere at `hTrue` (°C): the station pressure from `ps` (hPa at the model ground `hModEff`) carried
 * hydrostatically, then T linear in ln p between the available levels; above 700 hPa from t700 with 6,5 K/km. `null` when the point
 * lies below the lowest available level or a level it needs is missing — the caller keeps PAP 4 then.
 * Identical to variant C of the frozen measurements GM-T6/GM-T7.
 */
export function freeAtmosphereT(t2m: number, hModEff: number, hTrue: number, ps: number | null | undefined, lv: PressureLevels): number | null {
  if (ps == null || !Number.isFinite(ps) || !Number.isFinite(t2m)) return null;
  const dh = hTrue - hModEff, tBar = t2m + 273.15 - (STD_LAPSE / 2) * dh;
  const p = ps * Math.exp((-G * dh) / (R_DRY * tBar));
  const levels: Array<[number, number]> = [];
  for (const [pl, t] of [[925, lv.t925], [850, lv.t850], [700, lv.t700]] as Array<[number, number | null]>) if (t != null && Number.isFinite(t)) levels.push([pl, t]);
  if (!levels.length || p > levels[0][0]) return null;
  if (p < 700) {
    if (lv.t700 == null || !Number.isFinite(lv.t700)) return null;
    return lv.t700 - STD_LAPSE * ((R_DRY * (lv.t700 + 273.15)) / G) * Math.log(700 / p);
  }
  for (let i = 0; i + 1 < levels.length; i++) {
    const [p1, t1] = levels[i], [p2, t2] = levels[i + 1];
    if (p <= p1 && p >= p2) return t1 + ((t2 - t1) * Math.log(p / p1)) / Math.log(p2 / p1);
  }
  return null;
}

/** The weight of the free atmosphere for a point `dhM` above the model ground in `tier`. */
export function heightRuleWeight(dhM: number, tier: 't1' | 't2' | 't3'): number {
  const { d0M, d1M, maxWeight } = HEIGHT_RULE_SET;
  const w = Math.min(1, Math.max(0, (dhM - d0M) / (d1M - d0M)));
  return Math.min(w, maxWeight[tier]);
}

/**
 * buscosun Fusion 17 — how much the learned temperature gives way to the height rule for a point `dhM` above the model ground: the ramp of the
 * height rule WITHOUT the t3 cap (0 up to `d0M`, 1 from `d1M`). The learned stage (form K) takes the temperature at the MODEL GROUND and has to
 * learn the decrease up to the point itself; its run route saw 97 summer days and mostly valley stations, so in winter only ≈ 2 K per
 * 1 000 m were left and summits came out 4–6 K too warm. Measured (`audit/fusion-hoehe.md`, frozen rule 6fdd1ae1…, unseen days 05.–29.12.2026,
 * T at dh > 300 m): t1 −2,0 K, t2 −3,6 K, t3 −1,1 K mean absolute error.
 */
export function learnedHeightShare(dhM: number): number {
  const { d0M, d1M } = HEIGHT_RULE_SET;
  return Number.isFinite(dhM) ? Math.min(1, Math.max(0, (dhM - d0M) / (d1M - d0M))) : 0;
}

export interface HeightRuleResult { t: number; weight: number; free: number | null }

/**
 * The rule on one cube member: `tPap4` = the temperature at `hTrue` after PAP 4, `t2m`/`ps` the cube values at the model ground.
 * Returns `tPap4` unchanged (weight 0) below the ramp or without a free-atmosphere value.
 */
export function heightRuleT(tPap4: number, t2m: number, hModEff: number, hTrue: number, ps: number | null | undefined, lv: PressureLevels, tier: 't1' | 't2' | 't3'): HeightRuleResult {
  const w = heightRuleWeight(hTrue - hModEff, tier);
  if (!(w > 0)) return { t: tPap4, weight: 0, free: null };
  const free = freeAtmosphereT(t2m, hModEff, hTrue, ps, lv);
  if (free == null) return { t: tPap4, weight: 0, free: null };
  return { t: tPap4 + w * (free - tPap4), weight: w, free };
}

/** Self test (pure, no I/O): the anchors of the rule. */
export function heightRuleSelfTest(): { ok: boolean; checks: Array<{ what: string; ok: boolean; got: unknown }> } {
  const checks: Array<{ what: string; ok: boolean; got: unknown }> = [];
  const lv = { t925: 2, t850: 0, t700: -6 };
  // below the ramp: unchanged
  const below = heightRuleT(-5, 3, 1500, 1590, 850, lv, 't2');
  checks.push({ what: 'dh 90 m ⇒ unchanged', ok: below.t === -5 && below.weight === 0, got: below });
  // valley (point below the model ground): unchanged
  const valley = heightRuleT(4, 3, 1500, 900, 850, lv, 't2');
  checks.push({ what: 'point below the model ground ⇒ unchanged', ok: valley.t === 4 && valley.weight === 0, got: valley });
  // full weight in t2, capped in t3
  const w2 = heightRuleWeight(800, 't2'), w3 = heightRuleWeight(800, 't3'), w1 = heightRuleWeight(300, 't1');
  checks.push({ what: 'weights 800 m t2 = 1, t3 = 0,7; 300 m t1 = 0,5', ok: w2 === 1 && w3 === 0.7 && Math.abs(w1 - 0.5) < 1e-12, got: [w2, w3, w1] });
  // free atmosphere between 850 and 700 hPa lies between t850 and t700
  const f = freeAtmosphereT(5, 1000, 2500, 900, lv);
  checks.push({ what: 'free atmosphere at 2 500 m between t850 and t700', ok: f != null && f < 0 && f > -6, got: f });
  // without ps or below the lowest level: null ⇒ PAP 4 stays
  checks.push({ what: 'no ps ⇒ null', ok: freeAtmosphereT(5, 1000, 2500, null, lv) === null, got: null });
  const deep = freeAtmosphereT(10, 200, 400, 1020, { t925: 8, t850: 5, t700: -2 });
  checks.push({ what: 'point below 925 hPa ⇒ null', ok: deep === null, got: deep });
  // above 700 hPa: from t700 with the standard lapse
  const high = freeAtmosphereT(-2, 1500, 3800, 840, lv);
  checks.push({ what: 'above 700 hPa colder than t700', ok: high != null && high < -6, got: high });
  // Fusion 17: the share of the height rule against the learned stage — same ramp, no tier cap, 0 in the valley
  const sh = [-400, 100, 300, 500, 1200].map(learnedHeightShare);
  checks.push({ what: 'learned share −400/100/300/500/1 200 m = 0/0/0,5/1/1', ok: JSON.stringify(sh) === '[0,0,0.5,1,1]', got: sh });
  return { ok: checks.every((c) => c.ok), checks };
}
