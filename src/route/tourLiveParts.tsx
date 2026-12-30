/** Small shared pieces of the route view (phase TN): line icons, level colours, the source line. */
import { memo, useMemo, type ReactNode } from 'react';
import type { EnrichmentMeta } from '../pointForecast/weatherEnrichment';
import type { LiveStep, ParamDef, PointKind } from './tourLiveModel';
import { tourStand } from './tourResultModel';

export const Ic = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export type IconKind = PointKind | 'warnung' | 'wolke' | 'los' | 'ziel' | 'pause' | 'gipfel';
/** Path data, so that a drawing (`<svg>`) can use the same sign as a button. */
/** A cyclist for every tour by bike, a walker for all others. */
export const mePath = (bike: boolean) => (bike ? BIKE_PATH : WALK_PATH);
const BIKE_PATH = 'M22 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M9 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M16 5a1 1 0 1 1-2 0 1 1 0 0 1 2 0M12 17.5V14l-3-3 4-3 2 3h2';
const WALK_PATH = 'M13 5.2v.1M12.5 9l-2 5.5 3.2 2.5.8 4.5M10.5 14.5 9.5 18 7 21M12.5 9 9 11l-.7 2.7M12.7 10l2 2.2 2.6.4M18 11v10';
export const PAUSE_PATH = 'M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4ZM16 10h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3';
const SUN = <Ic><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></Ic>;
export const ICON: Record<IconKind, ReactNode> = {
  wind: <Ic><path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7" /></Ic>,
  regen: <Ic><path d="M12 3.5c3.5 4.5 5.5 7.3 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.9 2-5.7 5.5-10.2Z" /></Ic>,
  schnee: <Ic><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5" /></Ic>,
  kalt: <Ic><path d="M10 14.5V5.5a2.5 2.5 0 0 1 5 0v9a4.3 4.3 0 1 1-5 0ZM12.5 11v6" /></Ic>,
  heiss: <Ic><path d="M10 14.5V5.5a2.5 2.5 0 0 1 5 0v9a4.3 4.3 0 1 1-5 0ZM12.5 7v10" /></Ic>,
  nacht: <Ic><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" /></Ic>,
  akku: <Ic><path d="M3 8h15v8H3zM21 11v2M6.5 11v2" /></Ic>,
  sonne: SUN,
  licht: SUN,
  wolke: <Ic><path d="M7 18.5a4 4 0 0 1 .3-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17.5 18.5Z" /></Ic>,
  foehn: <Ic><path d="M3 19 9.5 8l4 6.5L16 10l5 9ZM14 4h6M17 7h4" /></Ic>,
  gut: <Ic><path d="M5 12.5l4.5 4.5L19 7.5" /></Ic>,
  warnung: <Ic><path d="M12 4 2.5 20h19ZM12 10v4.5M12 17.3v.2" /></Ic>,
  los: <Ic><path d="M8 5l11 7-11 7Z" /></Ic>,
  ziel: <Ic><path d="M6 21V4h12l-3 4 3 4H6" /></Ic>,
  pause: <Ic><path d={PAUSE_PATH} /></Ic>,
  gipfel: <Ic><path d="M3 19 10 7l4 7 2-3 5 8ZM10 7V3h4" /></Ic>,
};

export const LEVEL_COLOR = ['#6DAE82', '#EDB548', '#CF5733'] as const;
export const NO_DATA = '#B9B7AE';
export const SNOW_COLOR = '#8C80C8';
export const levelColor = (l: LiveStep['level']) => (l == null ? NO_DATA : LEVEL_COLOR[l]);

export const calmMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function PlayIcon({ playing, ended }: { playing: boolean; ended: boolean }) {
  return playing ? <Ic><path d="M8 5v14M16 5v14" strokeWidth="3.5" /></Ic> : ended ? <Ic><path d="M5 12a7 7 0 1 0 2.5-5.3M7 3v4.2h4.2" /></Ic> : <Ic><path d="M8 5l11 7-11 7Z" fill="currentColor" /></Ic>;
}

export function Source({ meta, savedMs, drawn = 'in der Simulation' }: { meta: EnrichmentMeta; savedMs: number | null; drawn?: string }) {
  const stand = tourStand(meta), abroad = meta.countries.some((c) => c !== 'DE');
  return (
    <p className="tl-tip tl-src">
      Vorhersage: {stand.text}. {stand.fallback ? `${stand.fallback}. ` : ''}Jeder Ort zu der Uhrzeit, zu der du dort bist. Bäume und Hügel {drawn} sind gezeichnet, das Wetter ist die Vorhersage.
      {abroad ? ' Amtliche Warnungen zeigen wir hier nur für Deutschland. Sieh für Österreich und die Schweiz bei GeoSphere Austria und MeteoSchweiz nach.' : ''}
      {savedMs != null ? ' Diese Tour war noch auf deinem Gerät gespeichert.' : ''}
    </p>
  );
}

const SP_W = 200, SP_H = 40;
/** One quantity along the way with its 10–90 % range. */
export const Spark = memo(function Spark({ q, steps, at }: { q: ParamDef; steps: LiveStep[]; at: number }) {
  const g = useMemo(() => {
    const v = steps.map((s) => q.num!(s)), b = steps.map((s) => q.band?.(s) ?? null);
    const known = [...v, ...b.flatMap((x) => x ?? [])].filter((x): x is number => x != null);
    if (!known.length) return null;
    let lo = Math.min(...known), hi = Math.max(...known);
    if (q.zero) lo = Math.min(0, lo);
    if (hi - lo < 1e-6) hi = lo + 1;
    const X = (i: number) => (steps[i].f * SP_W).toFixed(1), Y = (x: number) => (SP_H - 4 - ((x - lo) / (hi - lo)) * (SP_H - 8)).toFixed(1);
    let line = '', band = '';
    for (let i = 0, on = false; i < v.length; i++) { if (v[i] == null) { on = false; continue; } line += `${on ? 'L' : 'M'}${X(i)} ${Y(v[i]!)}`; on = true; }
    for (let i = 0; i < b.length;) {
      if (!b[i]) { i++; continue; }
      let j = i;
      while (j < b.length && b[j]) j++;
      const up: string[] = [], dn: string[] = [];
      for (let k = i; k < j; k++) { up.push(`${X(k)} ${Y(b[k]![1])}`); dn.unshift(`${X(k)} ${Y(b[k]![0])}`); }
      band += `M${up.join('L')}L${dn.join('L')}Z`;
      i = j;
    }
    return { line, band };
  }, [q, steps]);
  if (!g) return null;
  return (
    <svg viewBox={`0 0 ${SP_W} ${SP_H}`} preserveAspectRatio="none" aria-hidden="true">
      {g.band && <path d={g.band} className="tl-sp-b" />}
      <path d={g.line} className="tl-sp-l" />
      <path d={`M${(at * SP_W).toFixed(1)} 0V${SP_H}`} className="tl-sp-x" />
    </svg>
  );
});
