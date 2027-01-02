/** Stargazing — the small parts every view uses: icons, rating, rows, tiles, the bar of nights and the clock of the night. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { clamp, mix, rgb } from './snDraw';
import type { SnJudge, SnNight } from './snNight';
import { nightName } from './snNight';
import type { SnObject } from './snObjects';
import { skyAt, type SnPlace } from './snSky';
import { snHm, snHour } from './snTime';
import { SN_STAGE_TEXT } from './snChance';

const STAR = 'M12 2.6l2.7 6 6.5.7-4.9 4.4 1.4 6.4L12 16.8l-5.7 3.3 1.4-6.4L2.8 9.3l6.5-.7z';
const PATH = {
  star: STAR, map: 'M9 4 3.5 6.5v13L9 17l6 2.5 5.5-2.5V4L15 6.5zM9 4v13M15 6.5v13', pin: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z', date: 'M4 6.5h16V20H4zM4 10.5h16M8.5 4v4M15.5 4v4',
  layers: 'M12 3 21 8l-9 5-9-5zM3 13l9 5 9-5', go: 'm9 5 7 7-7 7', back: 'm15 5-7 7 7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6 6 18', red: 'M12 3v2.5M12 18.5V21M4.5 7.5l2 1.3M17.5 15.2l2 1.3M4.5 16.5l2-1.3M17.5 8.8l2-1.3M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
} as const;
export type SnIcon = keyof typeof PATH;
export const Ico = ({ k, size = 24, w = 1.7 }: { k: SnIcon; size?: number; w?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATH[k]} /></svg>;

/** Rating of a night, 0 to 3. The words always stand beside it. */
export const Stars = ({ n, size = 17 }: { n: number; size?: number }) => <span className="sn-stars" role="img" aria-label={`${n} von 3 Sternen`}>{[1, 2, 3].map((i) => <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} fill={i <= n ? '#E2A21C' : 'none'} stroke={i <= n ? '#A87408' : '#9A8F78'} strokeWidth="1.4" strokeLinejoin="round" /></svg>)}</span>;

export const Seg = <T extends string | number>({ label, items, on, pick }: { label: string; items: readonly (readonly [T, string])[]; on: T | null; pick: (t: T) => void }) => (
  <div className="sn-seg" role="group" aria-label={label}>{items.map(([k, t]) => <button key={k} type="button" aria-pressed={k === on} onClick={() => pick(k)}>{t}</button>)}</div>
);
export const Row = ({ title, sub, right, icon, on, dim, go }: { title: string; sub?: ReactNode; right?: ReactNode; icon?: ReactNode; on?: boolean; dim?: boolean; go: () => void }) => (
  <button type="button" className={`sn-row${on ? ' is-on' : ''}${dim ? ' is-dim' : ''}`} onClick={go}>{icon}<span className="sn-tx"><b>{title}</b>{sub && <span className="sn-sm">{sub}</span>}</span>{right}<Ico k="go" size={18} w={2} /></button>
);
export const ObjIcon = ({ o }: { o: SnObject }) => <span className="sn-ob" aria-hidden="true">{o.planet || o.id === 'mond' ? <i style={{ background: o.color }} /> : <svg width="22" height="22" viewBox="0 0 24 24" fill={o.color}><path d={STAR} /></svg>}</span>;
export const Fact = ({ t, v, u }: { t: string; v: ReactNode; u: ReactNode }) => <div className="sn-fact"><span>{t}</span><b>{v}</b><span>{u}</span></div>;

export const stageWord = (j: SnJudge | null | undefined): string => (j?.stage ? SN_STAGE_TEXT[j.stage] : j?.gone === 'vorbei' ? 'Schon vorbei' : 'Keine Vorhersage');
/** The five nights as large buttons; `text` replaces rating and word. */
export function Nights({ nights, now, judges, on, pick, text }: { nights: readonly SnNight[]; now: number; judges: readonly (SnJudge | undefined)[]; on: number; pick: (n: number) => void; text?: (n: number) => string }) {
  return <div className="sn-wks">{nights.map((x, i) => { const j = judges[i], t = text?.(i); return <button key={x.dateISO} type="button" aria-pressed={i === on} onClick={() => pick(i)}><b>{nightName(x, now)}</b>{t == null && j?.stage && <Stars n={j.stars} size={16} />}<span className="sn-sm">{t != null ? t : j ? stageWord(j) : 'Wird geladen …'}</span></button>; })}</div>;
}
export function NightBar({ nights, now, on, pick }: { now: number; nights: readonly { n: number; dateISO: string }[]; on: number; pick: (n: number) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  // on a phone the bar is longer than the screen: the chosen night stays in its middle
  useLayoutEffect(() => { const el = bar.current, b = el?.children[on] as HTMLElement | undefined; if (el && b) el.scrollLeft = b.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft - (el.clientWidth - b.offsetWidth) / 2; }, [on]);
  return <div ref={bar} className="sn-nts" role="group" aria-label="Nacht wählen">{nights.map((x, i) => <button key={x.dateISO} type="button" aria-pressed={i === on} onClick={() => pick(i)}>{nightName(x, now)}</button>)}</div>;
}

const Q = 900_000, H = 3_600_000;
export const nightFrom = (n: SnNight) => Math.ceil(n.setMs / Q) * Q, nightTo = (n: SnNight) => Math.floor(n.riseMs / Q) * Q;
export interface ClockProps { night: SnNight; place: SnPlace; ms: number; set: (ms: number) => void; playing: boolean; toggle: () => void }
export const Play = ({ playing, toggle }: Pick<ClockProps, 'playing' | 'toggle'>) => <button type="button" className="sn-play" onClick={toggle} aria-label={playing ? 'Anhalten' : 'Nacht abspielen'}><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playing ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5l11 7-11 7z'} /></svg></button>;
/** Hours under the band and the slider over it; the picture between comes from outside. */
export function Clock({ night, ms, set, children }: ClockProps & { children: ReactNode }) {
  const a = nightFrom(night), b = nightTo(night), pos = (t: number) => `${clamp((t - a) / (b - a), 0, 1) * 100}%`, hours: number[] = [], step = b - a > 11 * H ? 2 : 1;
  for (let t = Math.ceil(a / H) * H; t <= b; t += H) if (Number(snHour(t)) % step === 0) hours.push(t);
  return (
    <div className="sn-band">
      <div className="sn-rel">{children}<input type="range" min={a} max={b} step={Q} value={clamp(ms, a, b)} onChange={(e) => set(Number(e.target.value))} aria-label="Uhrzeit in der Nacht" aria-valuetext={`${snHm(ms)} Uhr`} /><span className="sn-cur" style={{ left: pos(ms) }} /></div>
      <div className="sn-tk" aria-hidden="true">{hours.map((t) => <span key={t} style={{ left: pos(t) }}>{snHour(t)}</span>)}</div>
    </div>
  );
}
const SLOTS = 40;
/** Colour of the sky through the night, the good hours marked above it and, if wanted, rows of cloud inside; hatched = no value. */
export function Dusk({ night, place, good, rows, height }: { night: SnNight; place: SnPlace; good?: readonly { a: number; b: number }[]; rows?: readonly ((ms: number) => number | null)[]; height?: number }) {
  const a = nightFrom(night), w = (nightTo(night) - a) / SLOTS, at = Array.from({ length: SLOTS }, (_, i) => Math.round((a + (i + 0.5) * w) / 300_000) * 300_000);
  const sky = (t: number) => { const d = clamp((skyAt(place.lat, place.lon, t).sun + 17) / 17, 0, 1); return rgb(d < 0.5 ? mix([18, 25, 64], [88, 84, 140], d * 2) : mix([88, 84, 140], [240, 182, 124], (d - 0.5) * 2)); };
  return <>
    {good && <div className="sn-sl sn-good">{at.map((t) => <i key={t} style={{ background: good.some((g) => t >= g.a && t <= g.b) ? '#F2B62F' : 'transparent' }} />)}</div>}
    <div className="sn-bd"><div className={`sn-sl${rows ? ' is-back' : ''}`} style={rows ? undefined : { height: height ?? 26 }}>{at.map((t) => <i key={t} style={{ background: sky(t) }} />)}</div>
      {rows && <div className="sn-rows">{rows.map((r, k) => <div key={k} className="sn-sl">{at.map((t) => { const v = r(t); return <i key={t} className={v == null ? 'is-none' : undefined} style={v == null ? undefined : { background: '#DCE2F2', opacity: v }} />; })}</div>)}</div>}</div>
  </>;
}
