/** Building blocks of the sky dashboard (audit/dashboard.md §14): ribbon, day lanes, 14 days, small charts, sheet. */
import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { localParts, num } from '../format';
import { DRY_MMH } from '../model/rules';
import type { DayHour, IconVM } from '../model/types';
import type { SunDay } from './skyAstro';
import { deg, H, snowShare, type Lane, type SkyDay } from './skyModel';

const C = { ink: '#2c2a26', mut: '#75613f', rain: '#3f7dbf', snow: '#7d6cc4', sun: '#e6a23c', temp: '#d9902f', frost: '#6f93b8', gust: '#8d7a5c', cloud: '#7f9db9', mark: '#b4532a', empty: '#e1d8c1' };
export { C as SKY_COLORS };
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------
// Ribbon
// ---------------------------------------------------------------------------

export const PX = 15;
const HT = 136;
export interface RibbonScale { y: (t: number) => number; pinX: number }
export function ribbonScale(hs: readonly DayHour[], width: number): RibbonScale {
  const t = hs.map((h) => h.t50 as number), lo = Math.min(...t) - 0.5, hi = Math.max(...t) + 0.5;
  return { y: (v) => clamp(86 - ((v - lo) / (hi - lo)) * 42, 46, 96), pinX: Math.round(Math.min(width * 0.26, 300)) };
}

export const RibbonSvg = memo(function RibbonSvg({ hs, days, suns, width, scale }: { hs: DayHour[]; days: SkyDay[]; suns: SunDay[]; width: number; scale: RibbonScale }) {
  const { y, pinX } = scale, n = hs.length, X = (i: number) => pinX + i * PX, x = (ms: number) => clamp(X((ms - hs[0].t) / H), 0, X(n));
  const line = (f: (h: DayHour) => number | null) => hs.map((h, i) => `${X(i)},${y(f(h) ?? (h.t50 as number)).toFixed(1)}`);
  return (
    <svg width={pinX + n * PX + (width - pinX)} height={HT} aria-hidden="true">
      {days.map((d, i) => {
        const s = suns[i], a = X(d.a), b = X(d.b), up = s.up == null ? b : Math.max(a, x(s.up)), dn = s.down == null ? b : Math.max(a, x(s.down));
        return (
          <g key={d.from}>
            <rect x={a} width={Math.max(0, up - a)} height={HT} fill={C.ink} opacity=".07" />
            <rect x={dn} width={Math.max(0, b - dn)} height={HT} fill={C.ink} opacity=".07" />
            <line x1={a} x2={a} y2={HT} stroke="#cbbf9f" />
            {(d.b - d.a) * PX > 60 && <text x={a + 8} y="18" fontWeight="600" fontSize="16">{d.name}</text>}
          </g>
        );
      })}
      <polygon points={`${line((h) => h.t90).join(' ')} ${line((h) => h.t10).reverse().join(' ')}`} fill={C.temp} opacity=".17" />
      <polyline points={line((h) => h.t50).join(' ')} fill="none" stroke={C.ink} strokeWidth="2.6" strokeLinejoin="round" />
      {hs.map((h, i) => {
        const r = h.pr ?? 0, hour = localParts(h.t).h, hh = Math.min(30, 4 + Math.sqrt(r) * 15);
        return (
          <g key={h.t}>
            {r >= 0.05 && <rect x={X(i) + 1} y={118 - hh} width={PX - 3} height={hh} rx="2" fill={snowShare(h) > 0.5 ? C.snow : C.rain} opacity={r < DRY_MMH ? 0.4 : 0.9} />}
            {hour % 3 === 0 && <text x={X(i)} y="131" textAnchor="middle" fontSize="13" fill={C.mut}>{hour}</text>}
            {hour % 6 === 3 && <text x={X(i)} y={y(h.t50 as number) - 12} textAnchor="middle" fontSize="15" fontWeight="600">{deg(h.t50)}</text>}
          </g>
        );
      })}
    </svg>
  );
});

// ---------------------------------------------------------------------------
// The day in four lanes
// ---------------------------------------------------------------------------

export const Lanes = memo(function Lanes({ day, sun, lanes, knownFrom, markMs }: { day: SkyDay; sun: SunDay; lanes: Lane[]; /** Hours before it are over: hatched, nothing is claimed about them. */ knownFrom: number; markMs: number }) {
  const len = day.to - day.from, pc = (ms: number) => clamp(((ms - day.from) / len) * 100, 0, 100);
  const said = (l: Lane) => (l.bars.length ? l.bars.map((b) => `${localParts(b.from).h} bis ${b.to >= day.to ? 24 : localParts(b.to).h} Uhr`).join(', ') : l.none);
  return (
    <div className="sky-lanes">
      {lanes.map((l) => (
        <div className="sky-lane" key={l.id}>
          <span>{l.name}</span>
          <div role="img" aria-label={`${l.name}: ${said(l)}`}>
            <u style={{ left: 0, width: `${sun.up == null ? 100 : pc(sun.up)}%` }} />
            {sun.down != null && <u style={{ left: `${pc(sun.down)}%`, right: 0 }} />}
            {knownFrom > day.from && <u className="is-past" style={{ left: 0, width: `${pc(knownFrom)}%` }} />}
            {l.bars.map((b) => <i key={b.from} className={`is-${b.snow ? 'snow' : l.id}`} style={{ left: `${pc(b.from)}%`, width: `${pc(b.to) - pc(b.from)}%` }} />)}
            {!l.bars.length && <em style={pc(knownFrom) < 60 ? { left: `calc(${pc(knownFrom)}% + 9px)` } : undefined}>{l.none}</em>}
            <s style={{ left: `${pc(markMs)}%` }} />
          </div>
        </div>
      ))}
      <div className="sky-hours" aria-hidden="true"><span /><div><span>0</span><span>6</span><span>12</span><span>18</span><span>24 Uhr</span></div></div>
    </div>
  );
});

// ---------------------------------------------------------------------------
// 14 days
// ---------------------------------------------------------------------------

const CLOUD = 'M6 24Q6 14 16 14Q22 7 30 14Q38 14 38 22Q38 26 32 26L10 26Q6 26 6 24Z';
export function SkyIcon({ icon }: { icon: SkyDay['icon'] }) {
  const k = icon?.kind as IconVM['kind'] | 'snow' | undefined, wet = k === 'rain' || k === 'snow';
  return (
    <svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true">
      {k === 'sun' && <><circle cx="20" cy="20" r="9" fill={C.sun} /><path d="M20 4v5M20 31v5M4 20h5M31 20h5" stroke={C.temp} strokeWidth="2.6" strokeLinecap="round" /></>}
      {(k === 'sunCloud' || k === 'moonCloud') && <><circle cx="14" cy="15" r="8" fill={k === 'sunCloud' ? C.sun : '#b5a6e0'} /><path d="M8 28Q8 19 17 19Q22 12 29 19Q37 19 37 26Q37 30 31 30L12 30Q8 30 8 28Z" fill="#b7c0c9" /></>}
      {k === 'moon' && <path d="M24 8A12 12 0 1 0 32 26A9 9 0 0 1 24 8Z" fill="#b5a6e0" />}
      {wet && <><path d={CLOUD} transform="translate(0 -2)" fill="#86a6c4" /><path d="M15 29l-2 5M23 29l-2 5M31 29l-2 5" stroke={k === 'snow' ? C.snow : C.rain} strokeWidth="2.8" strokeLinecap="round" /></>}
      {k === 'cloud' && <path d={CLOUD} transform="translate(0 2)" fill="#9ab8cf" />}
    </svg>
  );
}

export const Days = memo(function Days({ days, trend, current, limit, onDay }: { days: SkyDay[]; trend: number; current: number; limit: number; onDay: (i: number) => void }) {
  const shown = days.slice(0, limit), lo = Math.min(...shown.map((d) => d.min)) - 2, hi = Math.max(...shown.map((d) => d.max)) + 2;
  const x = (v: number) => clamp((v - lo) / (hi - lo)) * 100;
  return (
    <div className="sky-days">
      {shown.map((d) => (
        <div key={d.from}>
          {d.i === trend && <p className="sky-trend">Ab hier ist es nur noch ein Trend: je breiter der helle Balken, desto weniger verlässlich.</p>}
          <button type="button" aria-pressed={d.i === current} onClick={() => onDay(d.i)}
            aria-label={`${d.name}, ${d.date} ${deg(d.min)} bis ${deg(d.max)}, ${d.mm >= 0.3 ? `${num(d.mm, d.mm < 10 ? 1 : 0)} Millimeter Niederschlag` : 'trocken'}`}>
            <span className="sky-d">{d.name}<small>{d.date}</small></span>
            <SkyIcon icon={d.icon} />
            <span className="sky-mm">{d.mm >= 0.3 ? `${num(d.mm, d.mm < 10 ? 1 : 0)} mm` : ''}</span>
            <span className="sky-rng">
              <span>{deg(d.min)}</span>
              <span className="sky-bar"><u style={{ left: `${x(d.lo)}%`, width: `${x(d.hi) - x(d.lo)}%` }} /><i style={{ left: `${x(d.min)}%`, width: `${Math.max(4, x(d.max) - x(d.min))}%` }} /></span>
              <span>{deg(d.max)}</span>
            </span>
          </button>
        </div>
      ))}
    </div>
  );
});

// ---------------------------------------------------------------------------
// Small charts and the sheet
// ---------------------------------------------------------------------------

/** One quantity over the hours of a day; `mark` = the chosen hour (index into `v`). */
export function Spark({ v, color, lo, hi, mark, bars }: { v: Array<number | null>; color: string; lo: number; hi: number; mark: number | null; bars?: boolean }) {
  const n = v.length, x = (k: number) => (k / Math.max(1, n - 1)) * 100, y = (q: number) => 54 - clamp((q - lo) / (hi - lo || 1)) * 46;
  const runs: string[][] = [[]];
  v.forEach((q, k) => { if (q == null) runs.push([]); else runs[runs.length - 1].push(`${x(k)},${y(q)}`); });
  return (
    <svg viewBox="0 0 100 58" preserveAspectRatio="none" aria-hidden="true">
      {bars ? v.map((q, k) => (q == null ? null : <rect key={k} x={(k / n) * 100} width={88 / n} y={y(q)} height={54 - y(q)} fill={color} />))
        : runs.map((r, k) => (r.length > 1 ? <polyline key={k} points={r.join(' ')} fill="none" stroke={color} strokeWidth="2.4" vectorEffect="non-scaling-stroke" /> : null))}
      {mark != null && <line x1={bars ? ((mark + 0.45) / n) * 100 : x(mark)} x2={bars ? ((mark + 0.45) / n) * 100 : x(mark)} y1="2" y2="56" stroke={C.mark} strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current, prev = document.body.style.overflow;
    if (d && !d.open) d.showModal();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <dialog ref={ref} className="sky-sheet" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}>
      <div>
        <header>
          <h2>{title}</h2>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Schließen"><svg width="18" height="18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M3 3l12 12M15 3 3 15" /></svg></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export const LEVEL_COLOR = ['#9a917c', '#f3d84e', '#f3ab42', '#c8322a', '#7d3a99'];
export const levelStyle = (level: number): CSSProperties => ({ ['--c' as string]: LEVEL_COLOR[level] ?? LEVEL_COLOR[0] });

