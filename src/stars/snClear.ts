/**
 * Stargazing — how much of the sky is free of cloud. Pure; page, night file and the check against measurements
 * (`scripts/stars/cloud-check.mjs`) use the same rule. A missing layer gives no answer, never "clear".
 */
/** What a closed veil of high cloud takes away. */
export const SN_VEIL = 0.55;
export const SN_CLEAR = 0.55;
export const SN_GAPS = 0.3;

const part = (pct: number) => Math.min(1, Math.max(0, pct / 100));

/** Cloud cover of the three heights in % → free sky 0..1. */
export function clearShare(low: number | null | undefined, mid: number | null | undefined, high: number | null | undefined, veil = SN_VEIL): number | null {
  if (low == null || mid == null || high == null || !Number.isFinite(low + mid + high)) return null;
  return (1 - part(low)) * (1 - part(mid)) * (1 - veil * part(high));
}

export type SnSky = 'klar' | 'lücken' | 'dicht';
export const skyWord = (share: number | null): SnSky | null => (share == null ? null : share >= SN_CLEAR ? 'klar' : share >= SN_GAPS ? 'lücken' : 'dicht');

const H = 3_600_000;
/** Nights run from noon to noon of the sun's own time at the place. */
const nightNo = (ms: number, lon: number) => Math.floor((ms / H + lon / 15 - 12) / 24);
/** 0 = the night that runs or comes next at `fromMs`, 1 = the one after. */
export const nightAhead = (fromMs: number, validMs: number, lon: number): number => nightNo(validMs, lon) - nightNo(fromMs, lon);
