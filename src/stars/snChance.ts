/**
 * Stargazing — the chance of a clear sky (at most 3 of 8 parts covered) from the values of the point cube. Pure; the night file of the map
 * (`scripts/stars/build-night.mjs`) and the place (`snWeather.ts`) use the same function on the same 0.1° cell, so they always agree.
 * Logistic regression, one per night, blended by lead time: `audit/sternennacht-wolken/eichen.py`, 105 archive days from 14.09. to 29.12.2026,
 * 609,267 measured dark hours, almost all in Germany. The stages and how often they held: `audit/sternennacht-wolken.md`.
 */
import { CUBE_DOMAIN } from '../point/cubeFormat';
import { clearShare } from './snClear';

/** Cloud cover and humidity in %, temperatures in °C, wind in m/s. */
export interface SnInput { lo: number | null; mi: number | null; hi: number | null; tot: number | null; t: number | null; td: number | null; wind: number | null; rh850: number | null; rh700: number | null }
/** The planes of the cube behind them (wind from u and v). */
export const SN_PLANES = ['clcl', 'clcm', 'clch', 'clct', 't2m', 'td2m', 'u10', 'v10', 'rh850', 'rh700'] as const;
export function snInput(v: Record<string, number | null | undefined>): SnInput {
  const n = (k: (typeof SN_PLANES)[number]) => { const x = v[k]; return x != null && Number.isFinite(x) ? x : null; };
  const u = n('u10'), w = n('v10');
  return { lo: n('clcl'), mi: n('clcm'), hi: n('clch'), tot: n('clct'), t: n('t2m'), td: n('td2m'), wind: u == null || w == null ? null : Math.hypot(u, w), rh850: n('rh850'), rh700: n('rh700') };
}

/** Mean lead time of the six fits in hours, counted as in the archive: from about 2 h after the start of the newest hourly run. */
const MID = [3.3, 24.0, 46.6, 71.8, 95.8, 118.5];
/** low, middle, high, total cloud; free sky; spread / 10; wind / 10; humidity 850 and 700 hPa; constant */
const W = [
  [-1.901, -1.765, -0.503, -5.444, -1.941, -1.246, -0.201, -0.014, 0.222, 4.629],
  [-1.841, -1.651, -0.689, -4.548, -2.173, -0.35, -0.267, 0.1, 0.293, 3.692],
  [-1.332, -1.185, -0.223, -4.923, -2.081, 0.031, -0.288, -0.006, 0.2, 3.469],
  [-1.236, -1.077, -0.181, -4.985, -2.337, -0.005, -0.55, -0.233, 0.007, 3.816],
  [-1.409, -1.685, -0.019, -4.808, -2.783, 0.053, -0.412, 0.149, 0.304, 3.717],
  [-0.572, -0.393, -0.166, -4.036, -1.148, 0.273, -0.627, 0.394, -0.383, 2.065],
];
/** Measured share of clear hours per stage [overcast, open, good] for the six fits, in %, on days the fit had not seen. */
const HIT = [[7, 48, 81], [8, 47, 76], [9, 47, 75], [10, 46, 76], [11, 46, 69], [13, 44, 61]];
const AFTER_RUN_H = 2, H = 3_600_000;

/** Lead time as the fit counts it, from the start of the newest hourly run (tier 1 of the cube). */
export const snLead = (runMs: number, validMs: number): number => (validMs - runMs) / H - AFTER_RUN_H;

export function snChance(x: SnInput, leadH: number): number | null {
  const free = clearShare(x.lo, x.mi, x.hi);
  if (free == null || x.tot == null || x.t == null || x.td == null || x.wind == null || x.rh850 == null || x.rh700 == null) return null;
  const f = [x.lo! / 100, x.mi! / 100, x.hi! / 100, x.tot / 100, free, Math.min(30, Math.max(0, x.t - x.td)) / 10, x.wind / 10, x.rh850 / 100, x.rh700 / 100, 1];
  const p = (k: number) => 1 / (1 + Math.exp(-W[k].reduce((a, w, i) => a + w * f[i], 0)));
  let k = 0;
  while (k < MID.length - 2 && leadH > MID[k + 1]) k++;
  const t = Math.min(1, Math.max(0, (leadH - MID[k]) / (MID[k + 1] - MID[k]))), out = p(k) * (1 - t) + p(k + 1) * t;
  return Number.isFinite(out) ? out : null;
}

export type SnStage = 'gut' | 'offen' | 'dicht';
export const SN_GOOD = 0.7;
export const SN_OPEN = 0.3;
export const snStage = (p: number | null): SnStage | null => (p == null ? null : p >= SN_GOOD ? 'gut' : p >= SN_OPEN ? 'offen' : 'dicht');
export const SN_STAGE_TEXT: Record<SnStage, string> = { gut: 'Gute Chance', offen: 'Offen', dicht: 'Eher bedeckt' };
/** How many of 100 hours were clear when this stage was forecast at about this lead. */
export const snHit = (leadH: number, stage: SnStage): number => HIT[MID.reduce((a, m, i) => (Math.abs(m - leadH) < Math.abs(MID[a] - leadH) ? i : a), 0)][stage === 'dicht' ? 0 : stage === 'offen' ? 1 : 2];

/** The cell both readers take: nearest node of the 0.1° grid (a node of the hourly and of the three-hourly tier). `null` outside the cube. */
export function snCell(lat: number, lon: number): { lat: number; lon: number } | null {
  const d = CUBE_DOMAIN;
  if (!(lat >= d.latMin && lat <= d.latMax && lon >= d.lonMin && lon <= d.lonMax)) return null;
  const on = (v: number, from: number) => Math.round((from + Math.round((v - from) * 10) / 10) * 10) / 10;
  return { lat: on(lat, d.latMin), lon: on(lon, d.lonMin) };
}
