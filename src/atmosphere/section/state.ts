/** Vertical section — what the address keeps beyond place, time and line (pure; written only when it differs from the default). */
import type { Layers } from './draw';
import type { View } from './words';

export const LAYERS_DEFAULT: Layers = { arrow: true, zero: false, base: false, jump: false, theta: false, balloon: false, hs: false };
const VIEW_WORD: Record<View, string> = { w: 'wind', g: 'boeen', t: 'temperatur', c: 'wolken' };
const LAYER_WORD: Record<keyof Layers, string> = { arrow: 'pfeile', zero: 'nullgrad', base: 'wolkenbasis', jump: 'scherung', theta: 'schichtung', balloon: 'ballon', hs: 'modellgelaende' };
const KEYS = Object.keys(LAYER_WORD) as (keyof Layers)[];

export const viewToWord = (v: View): string | null => (v === 'w' ? null : VIEW_WORD[v]);
export const viewFromWord = (s: string | null): View | null => (Object.keys(VIEW_WORD) as View[]).find((k) => VIEW_WORD[k] === s) ?? null;
export const layersToWord = (l: Layers): string | null => (KEYS.every((k) => l[k] === LAYERS_DEFAULT[k]) ? null : KEYS.filter((k) => l[k]).map((k) => LAYER_WORD[k]).join(',') || 'keine');
export function layersFromWord(s: string | null): Layers | null {
  if (!s) return null;
  const w = s === 'keine' ? [] : s.split(',');
  return w.every((x) => KEYS.some((k) => LAYER_WORD[k] === x)) ? (Object.fromEntries(KEYS.map((k) => [k, w.includes(LAYER_WORD[k])])) as unknown as Layers) : null;
}
/** Measuring point: share of the line in per mille and height in metres, e.g. `811,2246`. */
export const pointToWord = (p: { x: number; z: number }) => `${Math.round(p.x * 1000)},${Math.round(p.z)}`;
export function pointFromWord(s: string | null): { x: number; z: number } | null {
  const m = /^(\d{1,4}),(-?\d{1,4})$/.exec(s ?? '');
  return m && +m[1] <= 1000 ? { x: +m[1] / 1000, z: +m[2] } : null;
}
