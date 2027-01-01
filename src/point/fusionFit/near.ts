/**
 * near.ts — the `near` section of the learned tables (buscosun Fusion 18, `audit/fusion-winterfit.md`): temperature and dew point for
 * 0–48 h, fitted with winter days on the HEIGHT-CORRECTED value (after PAP 4 and the height rule) instead of the value at the model
 * ground. One β and one σ law per variable for all routes; the columns are those of a station table (`meanDesignK` with μ_c).
 */
import { meanDesignK, varianceDesign } from './design';
import { DEWPOINT_LAPSE_PER_M } from './features';
import { predictSigma, type VarianceEntry } from './fitVariance';
import type { PredictSituation } from './predict';

export interface NearEntry { status: 'written'; beta: number[]; variance: VarianceEntry; lambda: number; rho: number | null; cvRmse: number; n: number; days: number }
export interface NearTables { maxLeadH: number; predictor: 'height'; names: string[]; vars: { t: NearEntry; td: NearEntry }; period: { from: string; to: string }; builtAt: string; base: string }
export interface NearPredicted { t: number; sT: number; td: number | null; sTd: number | null }

/** The last hours before `maxLeadH` hand over to the table behind them without a step. */
export const NEAR_FADE_H = 6;
export const nearShare = (n: Pick<NearTables, 'maxLeadH'>, leadH: number): number => Math.min(1, Math.max(0, (n.maxLeadH + 1 - leadH) / (NEAR_FADE_H + 1)));

/** `tHeight` = temperature after PAP 4 and the height rule. `null` without the climatology μ_c of the temperature. */
export function predictNear(n: NearTables, s: PredictSituation, tHeight: number): NearPredicted | null {
  const one = (v: 't' | 'td', y: number): { mu: number; sigma: number } | null => {
    const e = n.vars[v], c = s.muC?.[v];
    if (c == null || !Number.isFinite(c) || !Number.isFinite(y)) return null;
    const x = meanDesignK(s.z, y, s.dhM, s.dTsfcK, s.srcCount, 'station', c);
    return { mu: e.beta.reduce((a, b, i) => a + b * x[i], 0), sigma: predictSigma(varianceDesign(s.z, s.sigDiv[v] ?? null, s.sigEns[v] ?? null), e.variance) };
  };
  const t = one('t', tHeight);
  if (!t) return null;
  const td = s.k.td == null ? null : one('td', Math.min(s.k.td - DEWPOINT_LAPSE_PER_M * s.dhM, tHeight));
  return { t: t.mu, sT: t.sigma, td: td ? Math.min(td.mu, t.mu) : null, sTd: td?.sigma ?? null };
}

/** Structural check of the section (part of `validateTables`). */
export function nearErrors(n: NearTables, dim: number, vDim: number): string[] {
  const ok = (e: NearEntry | undefined): boolean => e?.status === 'written' && e.beta?.length === dim && e.beta.every(Number.isFinite)
    && e.variance?.status === 'written' && e.variance.c?.length === vDim && e.variance.c.every(Number.isFinite) && e.variance.floor >= 0;
  return n.predictor === 'height' && n.maxLeadH > 0 && n.names?.length === dim && ok(n.vars?.t) && ok(n.vars?.td) ? [] : ['near'];
}
