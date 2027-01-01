/**
 * Weather archive — the pictures. All SVG (the PNG export needs it), drawn 1:1 in px; colours of lines and text come from the style
 * sheet (`wa-l-*`, light and dark), the colour of a value from `historyColors.ts`.
 */
import { memo, useMemo, type ReactNode, type Ref } from 'react';
import { dimOf, trendOf, type Archive, type RefYears, type YearValue } from './archive';
import { percentile, type DailyRecord } from './historyModel';
import type { HourlyPoint } from './historySource';
import { absTempColor, anomalySpan, divergingColor } from './historyColors';
import { useReader, useWidth } from './parts';
import { MONTHS, fmt } from './words';

const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const nn = (x: number | null | undefined): x is number => x != null;

export function niceTicks(lo: number, hi: number, n = 4): number[] {
  if (!(hi > lo)) return [lo];
  const s = 10 ** Math.floor(Math.log10((hi - lo) / n)), k = [1, 2, 5, 10, 20].find((q) => (hi - lo) / (q * s) <= n)! * s, out: number[] = [];
  for (let v = Math.ceil(lo / k) * k; v <= hi + 1e-9; v += k) out.push(+v.toFixed(6));
  return out;
}
/** Years to write under `n` columns: round ones, not more than fit. */
function yearTicks(ys: number[], w: number): [number, number][] {
  const step = [1, 2, 5, 10, 20, 50].find((k) => ((ys[ys.length - 1] - ys[0]) / k) * 52 <= w) ?? 50;
  return ys.map((y, i) => [y, i] as [number, number]).filter(([y], i) => y % step === 0 && ys[i - 1] !== y)
    // Years without enough days are left out of a series, so two round years can end up side by side.
    .reduce<[number, number][]>((o, t) => { const p = o[o.length - 1]; if (!p || ((t[1] - p[1]) / ys.length) * w >= 42) o.push(t); return o; }, []);
}
const YearAxis = ({ ys, w, h, x, x0 = 0 }: { ys: number[]; w: number; h: number; x: (i: number) => number; x0?: number }) =>
  <>{yearTicks(ys, w - x0).map(([y, i]) => <text key={y} x={Math.max(x0 + 17, Math.min(w - 17, x(i)))} y={h - 4} textAnchor="middle">{y}</text>)}</>;
const Grid = ({ ticks, y, x0, w, f }: { ticks: number[]; y: (v: number) => number; x0: number; w: number; f: (v: number) => string }) =>
  <>{ticks.map((t) => <g key={t}><path d={`M${x0} ${y(t)}H${w}`} className={t === 0 ? 'wa-l-zero' : 'wa-l-grid'} /><text x={x0 - 7} y={y(t) + 4} textAnchor="end">{f(t)}</text></g>)}</>;
const lineOf = (pts: ([number, number] | null)[]) => { let o = '', on = false; for (const p of pts) { if (!p) on = false; else { o += `${on ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; on = true; } } return o; };

/** Small stripes of a place, for lists and buttons. */
export const MiniStripes = memo(function MiniStripes({ values }: { values: readonly number[] }) {
  const m = avg(values.slice(0, Math.max(10, values.length >> 1))), q = anomalySpan(values.map((v) => v - m));
  return <svg className="wa-mini" viewBox={`0 0 ${values.length || 1} 1`} preserveAspectRatio="none" aria-hidden="true">{values.map((v, i) => <rect key={i} x={i} width="1.06" height="1" fill={divergingColor(v - m, q)} />)}</svg>;
});
export const MiniBars = memo(function MiniBars({ s, color, zero }: { s: readonly YearValue[]; color: string; zero: boolean }) {
  const hi = Math.max(...s.map((r) => r.value)), lo = zero ? 0 : Math.min(...s.map((r) => r.value)) * 0.9;
  return <svg className="wa-mini" viewBox={`0 0 ${s.length || 1} 52`} preserveAspectRatio="none" aria-hidden="true">{s.map((r, i) => { const k = ((r.value - lo) / (hi - lo || 1)) * 46 + 3; return <rect key={r.year} x={i} y={52 - k} width=".86" height={k} fill={color} />; })}</svg>;
});
/** The course of a year in twelve columns, or as dots for a single year. */
export const MiniYear = memo(function MiniYear({ means, dots }: { means: (number | null)[]; dots?: boolean }) {
  return <svg className="wa-mini" viewBox="0 0 120 52" preserveAspectRatio="none" aria-hidden="true">{means.map((v, m) => { if (v == null) return null; const k = Math.max(4, Math.min(48, ((v + 8) / 32) * 44 + 4)), c = absTempColor(v + 3); return dots ? <circle key={m} cx={m * 10 + 5} cy={54 - k} r="3.8" fill={c} /> : <rect key={m} x={m * 10 + 1} y={52 - k} width="8" height={k} fill={c} />; })}</svg>;
});

/** The big stripes: one per year, with a handle on the chosen one. */
export function Stripes({ s, usual, at, onAt, text }: { s: readonly YearValue[]; usual: number; at: number; onAt: (i: number) => void; text: (i: number) => string }) {
  const span = anomalySpan(s.map((r) => r.value - usual));
  const { at: i, props } = useReader(s.length, onAt, 'Jahr wählen', text, at);
  const [ref, w] = useWidth<HTMLDivElement>();
  const x = ((i + 0.5) / s.length) * 100;
  const ys = s.map((r) => r.year);
  const rects = useMemo(() => s.map((r, k) => <rect key={r.year} x={k} width="1.04" height="1" fill={divergingColor(r.value - usual, span)} />), [s, usual, span]);
  return (
    <>
      <div className="wa-stripes" ref={ref} {...props}>
        <svg viewBox={`0 0 ${s.length} 1`} preserveAspectRatio="none" aria-hidden="true">{rects}</svg>
        <span className="wa-mark" style={{ left: `${x}%` }}><i style={{ transform: `translateX(${w ? Math.max(24 - (x / 100) * w, 0) - Math.max(24 - (1 - x / 100) * w, 0) : 0}px)` }}><svg viewBox="0 0 24 24" width="22" height="22" className="wa-ic"><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg></i></span>
      </div>
      <svg className="wa-axis" width="100%" height="24" aria-hidden="true">{w > 0 && <YearAxis ys={ys} w={w} h={22} x={(k) => ((k + 0.5) / s.length) * w} />}</svg>
    </>
  );
}

/** One date in all years: the high of each year as a column. */
export function DateColumns({ rows, at, onAt, label }: { rows: readonly DailyRecord[]; at: number; onAt: (i: number) => void; label: string }) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const h = 170, hi = rows.map((r) => r.tMaxC as number), mn = Math.min(0, ...hi), mx = Math.max(1, ...hi);
  const y = (v: number) => 8 + (h - 34) * (1 - (v - mn) / (mx - mn)), bw = w / rows.length;
  const { at: i, props } = useReader(rows.length, onAt, label, (k) => `${rows[k].year}: ${fmt(rows[k].tMaxC)} Grad`, at);
  return (
    <svg ref={ref} className="wa-cols" viewBox={`0 0 ${w || 1} ${h}`} {...props}>
      {w > 0 && rows.map((r, k) => { const v = r.tMaxC as number; return <rect key={r.year} x={k * bw} y={Math.min(y(0), y(v))} width={Math.max(1, bw - 1)} height={Math.max(2, Math.abs(y(v) - y(0)))} rx="1" className={k === i ? 'wa-l-on' : undefined} fill={absTempColor(v + 2)} />; })}
      <path d={`M0 ${y(0)}H${w}`} className="wa-l-zero" />
      {w > 0 && <YearAxis ys={rows.map((r) => r.year)} w={w} h={h} x={(k) => (k + 0.5) * bw} />}
    </svg>
  );
}

/** Temperature line over rain columns of one day; returns the reading line too. */
export function HoursChart({ pts, at, onAt }: { pts: readonly HourlyPoint[]; at: number; onAt: (i: number) => void }) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const h = 210, t = pts.map((p) => p.tempC), ok = t.filter(nn), lo = Math.min(...ok), hi = Math.max(...ok), pm = Math.max(2, ...pts.map((p) => p.precipMm ?? 0)), n = pts.length;
  const x = (i: number) => 8 + ((w - 16) * i) / (n - 1), y = (v: number) => 30 + (h - 110) * (1 - (v - lo) / (hi - lo || 1)), bw = Math.max(2, w / n - 3);
  const ln = lineOf(t.map((v, i) => (v == null ? null : [x(i), y(v)])));
  const { at: i, props } = useReader(n, onAt, 'Stunde wählen', (k) => `${pts[k].hour} Uhr: ${fmt(t[k])} Grad`, at);
  return (
    <svg ref={ref} className="wa-cols" style={{ height: h }} viewBox={`0 0 ${w || 1} ${h}`} {...props}>
      {w > 0 && <>
        <defs><linearGradient id="waHg" x1="0" y1={y(hi)} x2="0" y2={y(lo) + 0.1} gradientUnits="userSpaceOnUse"><stop stopColor={absTempColor(hi)} /><stop offset="1" stopColor={absTempColor(lo)} /></linearGradient></defs>
        {pts.map((p, k) => (p.precipMm ?? 0) > 0 && <rect key={k} x={x(k) - bw / 2} y={h - 24 - (42 * p.precipMm!) / pm} width={bw} height={(42 * p.precipMm!) / pm} rx="2" className="wa-l-rain" />)}
        <path d={`${ln}L${x(n - 1)} ${h - 66}L${x(0)} ${h - 66}Z`} fill="url(#waHg)" opacity=".28" /><path d={ln} stroke="url(#waHg)" strokeWidth="4" fill="none" strokeLinejoin="round" />
        <path d={`M${x(i)} 22V${h - 24}`} className="wa-l-read" />{t[i] != null && <circle cx={x(i)} cy={y(t[i]!)} r="7" className="wa-l-dot" />}
        {[0, 6, 12, 18, 23].filter((k) => k < n).map((k) => <text key={k} x={Math.max(20, Math.min(w - 24, x(k)))} y={h - 4} textAnchor="middle">{k} Uhr</text>)}
      </>}
    </svg>
  );
}

/** All days of a year: one row per month, one field per day. */
export function YearHeat({ a, year, onDay }: { a: Archive; year: number; onDay: (m: number, d: number) => void }) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const h = 330, x0 = 36, cw = (w - x0) / 31, ch = h / 12;
  return (
    <svg ref={ref} className="wa-heat" viewBox={`0 0 ${w || 1} ${h}`} role="img" aria-label={`Höchstwerte aller Tage ${year}`}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), m = Math.floor((e.clientY - r.top) / ch) + 1, d = Math.floor((e.clientX - r.left - x0) / cw) + 1; if (m >= 1 && m <= 12 && d >= 1 && d <= dimOf(year, m)) onDay(m, d); }}>
      {w > 0 && MONTHS.map((name, i) => <g key={name}><text x="0" y={(i + 0.5) * ch + 5}>{name.slice(0, 3)}</text>{Array.from({ length: dimOf(year, i + 1) }, (_, k) => { const v = a.day(year, i + 1, k + 1)?.tMaxC; return <rect key={k} x={x0 + k * cw} y={i * ch + 1} width={cw - 1} height={ch - 2} {...(v == null ? { className: 'wa-l-none' } : { fill: absTempColor(v) })} />; })}</g>)}
    </svg>
  );
}

// ---------- Veränderung: the big picture of a question

interface Frame { svgRef?: Ref<SVGSVGElement>; h: number; at: number; onAt: (i: number) => void; label: string }
const Big = ({ refs, w, h, props, children }: { refs: (el: SVGSVGElement | null) => void; w: number; h: number; props: object; children: ReactNode }) =>
  <svg ref={refs} className="wa-big" style={{ height: h }} viewBox={`0 0 ${w || 1} ${h}`} {...props}>{w > 0 && children}</svg>;

export type YearKind = 'stripes' | 'anomaly' | 'line' | 'bars';
export interface Point { x: number; label: string; year: number; value: number }
/** Yearly values (or finer steps) as stripes, deviation, line or columns. */
export function SeriesChart({ pts, kind, usual, span, color, temperature, digits, trend, sunk, h, at, onAt, label }: Frame & {
  pts: readonly Point[]; kind: YearKind; usual: number; span: number; color: string; temperature: boolean; digits: number; trend: boolean; sunk?: boolean;
}) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const x0 = kind === 'stripes' ? 0 : 42, B = h - 24, n = pts.length, bw = (w - x0) / n, x = (i: number) => x0 + (i + 0.5) * bw;
  const val = (p: Point) => (kind === 'anomaly' ? p.value - usual : p.value);
  const { at: i, props } = useReader(n, onAt, label, (k) => `${pts[k].label}: ${fmt(pts[k].value, digits)}`, at, x0);
  const base = useMemo(() => {
    if (!w || !n) return null;
    const vs = pts.map(val); let lo = Math.min(...vs), hi = Math.max(...vs);
    if (kind === 'bars') lo = Math.min(0, lo);
    if (kind === 'anomaly') { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (kind === 'line') { const p = (hi - lo) * 0.12 || 1; lo -= p; hi += p; }
    const y = (v: number) => 10 + (B - 14) * (1 - (v - lo) / (hi - lo || 1));
    const col = (p: Point) => (temperature || kind === 'stripes' ? divergingColor((p.value - usual) * (sunk ? -1 : 1), span) : kind === 'anomaly' && p.value < usual ? '#b79c69' : color);
    const tr = trend && kind !== 'stripes' ? trendOf(pts.map((p) => ({ year: p.x, value: val(p) }))) : null;
    return (
      <>
        {kind !== 'stripes' && <Grid ticks={niceTicks(lo, hi)} y={y} x0={x0} w={w} f={(t) => `${t > 0 && kind === 'anomaly' ? '+' : ''}${fmt(t, Math.abs(t % 1) > 0.01 ? 1 : 0)}`} />}
        {kind === 'stripes' ? pts.map((p, k) => <rect key={k} x={k * bw} y="0" width={bw + 0.6} height={B - 4} fill={col(p)} />)
          : kind === 'line' ? <><path d={lineOf(pts.map((p, k) => [x(k), y(p.value)]))} className="wa-l-line" />{n <= 140 && pts.map((p, k) => <circle key={k} cx={x(k)} cy={y(p.value)} r={Math.min(5, Math.max(2.5, bw / 2.4))} fill={col(p)} />)}</>
            : pts.map((p, k) => { const a = y(val(p)), z = y(0); return <rect key={k} x={x0 + k * bw + 0.5} y={Math.min(a, z)} width={Math.max(1, bw - 1.2)} height={Math.max(1, Math.abs(a - z))} rx={Math.min(3, bw / 4)} fill={col(p)} />; })}
        {tr && <path d={`M${x(0)} ${y(tr(pts[0].x))}L${x(n - 1)} ${y(tr(pts[n - 1].x))}`} className="wa-l-trend" />}
        <YearAxis ys={pts.map((p) => p.year)} w={w} h={h} x={x} x0={x0} />
      </>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts, kind, usual, span, color, temperature, trend, w, h]);
  return <Big refs={ref} w={w} h={h} props={props}>{base}{n > 0 && <rect x={x(i) - Math.max(2, bw / 2)} y="0" width={Math.max(4, bw)} height={B - 4} rx="2" className="wa-l-frame" />}</Big>;
}

/** Weekly means of a value, 52 per year; null where a week has fewer than four days. */
export const weeksOf = (a: Archive, year: number, read: (r: DailyRecord | null) => number | null): (number | null)[] => Array.from({ length: 52 }, (_, i) => {
  const v: number[] = [];
  for (let k = 0; k < 7; k++) { const e = new Date(Date.UTC(year, 0, 1 + i * 7 + k)), x = read(a.day(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate())); if (x != null) v.push(x); }
  return v.length > 3 ? avg(v) : null;
});
export interface Weeks { year: number; w: (number | null)[] }
/** One year beside the usual band, or on top of all other years. */
export function OneYearChart({ all, year, band, over, unit, colorOf, h, at, onAt, label }: Frame & {
  all: readonly Weeks[]; year: number; band: readonly ({ lo: number; mid: number; hi: number } | null)[]; over: boolean; unit: string; colorOf: (year: number) => string;
}) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const me = all.find((a) => a.year === year)?.w ?? [], x0 = 42, B = h - 24;
  const { at: i, props } = useReader(52, onAt, label, (k) => (me[k] == null ? 'keine Messung' : `Woche ${k + 1}: ${fmt(me[k])} ${unit}`), at, x0);
  const vs = (over ? all.flatMap((a) => a.w) : [...me, ...band.flatMap((b) => (b ? [b.lo, b.hi] : []))]).filter(nn);
  const lo = Math.min(...vs) - 1, hi = Math.max(...vs) + 1, x = (k: number) => x0 + ((w - x0) * (k + 0.5)) / 52, y = (v: number) => 8 + (B - 12) * (1 - (v - lo) / (hi - lo));
  const ln = (a: readonly (number | null)[]) => lineOf(a.map((v, k) => (v == null ? null : [x(k), y(v)])));
  const full = band.flatMap((b, k) => (b ? [[k, b] as const] : []));
  return (
    <Big refs={ref} w={w} h={h} props={props}>
      {vs.length > 0 && <Grid ticks={niceTicks(lo, hi)} y={y} x0={x0} w={w} f={(t) => `${fmt(t, 0)}${unit === '°C' ? '°' : ''}`} />}
      {over ? all.map((a) => a.year !== year && <path key={a.year} d={ln(a.w)} fill="none" stroke={colorOf(a.year)} strokeWidth="1.3" opacity=".55" />)
        : full.length > 1 && <><path d={`M${full.map(([k, b]) => `${x(k).toFixed(1)} ${y(b.hi).toFixed(1)}`).join('L')}L${[...full].reverse().map(([k, b]) => `${x(k).toFixed(1)} ${y(b.lo).toFixed(1)}`).join('L')}Z`} className="wa-l-band" /><path d={ln(band.map((b) => b?.mid ?? null))} className="wa-l-mid" /></>}
      <path d={ln(me)} className="wa-l-me" />
      {[0, 3, 6, 9].map((m) => <text key={m} x={x(m * 4.35)} y={h - 4}>{MONTHS[m]}</text>)}
      {me[i] != null && <><path d={`M${x(i)} 6V${B - 4}`} className="wa-l-read" /><circle cx={x(i)} cy={y(me[i]!)} r="6.5" className="wa-l-dot" /></>}
    </Big>
  );
}

export const BANDS: { label: string; from: number; to: number; color: number }[] = [
  { label: 'eiskalt, unter 0°', from: -99, to: 0, color: -6 }, { label: 'kühl, 0 bis 10°', from: 0, to: 10, color: 5 }, { label: 'mild, 10 bis 20°', from: 10, to: 20, color: 13 },
  { label: 'warm, 20 bis 30°', from: 20, to: 30, color: 23 }, { label: 'heiß, ab 30°', from: 30, to: 99, color: 34 },
];
/** Month by month: share of days per temperature step, or the spread of the values. `cols[m]` sorted. */
export function MonthsChart({ cols, spread, unit, temperature, color, h, at, onAt, label }: Frame & { cols: readonly number[][]; spread: boolean; unit: string; temperature: boolean; color: string }) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const x0 = spread ? 42 : 0, B = h - 24, cw = (w - x0) / 12;
  const { at: i, props } = useReader(12, onAt, label, (k) => MONTHS[k], at, x0);
  const q = (a: number[], p: number) => percentile(a, p) ?? 0;
  // Without the rarest 2 % at the top: one cloudburst would flatten all other months (rain, wind).
  const lo = Math.min(0, ...cols.map((c) => (c.length ? c[0] : 0))), hi = Math.max(1, ...cols.map((c) => (temperature ? c[c.length - 1] ?? 1 : q(c, 0.98))));
  const y = (v: number) => 8 + (B - 12) * (1 - (Math.min(v, hi) - lo) / (hi - lo));
  return (
    <Big refs={ref} w={w} h={h} props={props}>
      {spread && <Grid ticks={niceTicks(lo, hi)} y={y} x0={x0} w={w} f={(t) => `${fmt(t, 0)}${unit === '°C' ? '°' : ''}`} />}
      {cols.map((c, m) => {
        const x = x0 + m * cw;
        if (!c.length) return null;
        if (spread) return <g key={m}><path d={`M${x + cw / 2} ${y(c[c.length - 1])}V${y(c[0])}`} className="wa-l-line" /><rect x={x + cw * 0.2} y={y(q(c, 0.9))} width={cw * 0.6} height={Math.max(2, y(q(c, 0.1)) - y(q(c, 0.9)))} rx="5" fill={temperature ? absTempColor(q(c, 0.5)) : color} /><circle cx={x + cw / 2} cy={y(q(c, 0.5))} r="3.5" fill="#fff" stroke="#2c2a26" strokeWidth="1.9" /></g>;
        let yy = B - 2;
        return <g key={m}>{BANDS.map((b) => { const f = (c.filter((v) => v >= b.from && v < b.to).length / c.length) * (B - 6); if (f <= 0) return null; yy -= f; return <rect key={b.from} x={x + 2} y={yy} width={cw - 4} height={Math.max(0.5, f - 1)} rx="2" fill={absTempColor(b.color)} />; })}</g>;
      })}
      <rect x={x0 + i * cw} y="1" width={cw} height={B} rx="5" className="wa-l-frame" />
      {MONTHS.map((m, k) => <text key={m} x={x0 + (k + 0.5) * cw} y={h - 4} textAnchor="middle">{w < 560 ? m[0] : m.slice(0, 3)}</text>)}
    </Big>
  );
}

/** Two places on one scale. */
export function TwoLines({ a, b, digits }: { a: readonly YearValue[]; b: readonly YearValue[]; digits: number }) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const h = 210, all = [...a, ...b], lo = Math.min(...all.map((r) => r.value)), hi = Math.max(...all.map((r) => r.value)), t0 = Math.min(...all.map((r) => r.year)), t1 = Math.max(...all.map((r) => r.year));
  const x = (yr: number) => 42 + ((w - 50) * (yr - t0)) / (t1 - t0 || 1), y = (v: number) => 8 + (h - 36) * (1 - (v - lo) / (hi - lo || 1));
  // A gap in a series stays a gap in its line.
  const ln = (s: readonly YearValue[]) => lineOf(s.flatMap((r, i) => [...(i && r.year - s[i - 1].year > 1 ? [null] : []), [x(r.year), y(r.value)] as [number, number]]));
  return (
    <svg ref={ref} className="wa-cols" style={{ height: h }} viewBox={`0 0 ${w || 1} ${h}`} role="img" aria-label="Beide Orte im Vergleich">
      {w > 0 && <><Grid ticks={niceTicks(lo, hi, 3)} y={y} x0={42} w={w} f={(t) => fmt(t, digits && Math.abs(t % 1) > 0.01 ? 1 : 0)} />
        <path d={ln(b)} className="wa-l-b" /><path d={ln(a)} className="wa-l-a" />
        {yearTicks(Array.from({ length: t1 - t0 + 1 }, (_, i) => t0 + i), w - 42).map(([yr]) => <text key={yr} x={Math.max(58, Math.min(w - 17, x(yr)))} y={h - 4} textAnchor="middle">{yr}</text>)}</>}
    </svg>
  );
}

/** Warmth for growing, summed up over a year, with the heat waves marked. */
export function GrowthChart({ cum, usual, waves }: { cum: { doy: number; cum: number }[]; usual: { doy: number; cum: number }[]; waves: { from: number; to: number }[] }) {
  const [ref, w] = useWidth<SVGSVGElement>();
  const h = 190, hi = Math.max(1, ...cum.map((p) => p.cum), ...usual.map((p) => p.cum)), x = (d: number) => 48 + ((w - 54) * (d - 1)) / 365, y = (v: number) => 8 + (h - 34) * (1 - v / hi);
  const ln = (s: { doy: number; cum: number }[]) => lineOf(s.map((p) => [x(p.doy), y(p.cum)]));
  return (
    <svg ref={ref} className="wa-cols" style={{ height: h }} viewBox={`0 0 ${w || 1} ${h}`} role="img" aria-label="Wärme fürs Wachstum im Lauf des Jahres">
      {w > 0 && <><Grid ticks={niceTicks(0, hi, 3)} y={y} x0={48} w={w} f={(t) => fmt(t, 0)} />
        {waves.map((v) => <rect key={v.from} x={x(v.from)} y="8" width={Math.max(3, x(v.to + 1) - x(v.from))} height={h - 34} fill="#c97b47" opacity=".3" />)}
        <path d={ln(usual)} className="wa-l-mid" /><path d={ln(cum)} className="wa-l-me" />
        {[0, 3, 6, 9].map((m) => <text key={m} x={x(m * 30.4 + 1)} y={h - 4}>{MONTHS[m]}</text>)}</>}
    </svg>
  );
}

export const usualIn = (s: readonly YearValue[], r: RefYears) => { const v = s.filter((x) => x.year >= r.start && x.year <= r.end).map((x) => x.value); return v.length ? avg(v) : avg(s.map((x) => x.value)); };
