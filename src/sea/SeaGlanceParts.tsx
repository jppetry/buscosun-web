/**
 * SN (`audit/seewetter-neu.md`) — the drawing parts the dossier „Auf einen Blick“, the weather card and the trip page
 * share: the time strip (one control for the hour), a line chart whose cursor is the page's hour, sparklines, the wind
 * streaks over the aerial picture and the sketch of the wind at the shore. Plain SVG and 2D canvas, no WebGL.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { SeaClass } from './seaProfiles';
import { berlinHour } from './seaView';
import { GLANCE_FILL, dayTick } from './seaGlance';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Inner width of an element, kept up to date. */
export function useWidth<T extends Element>(ref: RefObject<T | null>, first = 0): number {
  const [w, setW] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const read = () => setW(Math.round(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export interface StripHour { t: number; h: number; cls: SeaClass | 'see'; night: boolean }
/** The one time control: a column per hour, night shaded, a handle that can span several hours. Drag, tap or arrow keys. */
export function TimeStrip({ hours, sel, span = 1, nowMs, onPick, label, valueText }: {
  hours: readonly StripHour[]; sel: number; span?: number; nowMs: number; onPick: (i: number) => void; label: string; valueText: string;
}) {
  const box = useRef<HTMLDivElement | null>(null), off = useRef(0);
  const w = useWidth(box, 600), n = hours.length, hatch = `sd-h${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (!n) return null;
  const at = (x: number) => { const b = box.current!.getBoundingClientRect(); return ((x - b.left) / b.width) * n; };
  const go = (i: number) => { const j = Math.max(0, Math.min(n - 1, i)); if (j !== sel) onPick(j); };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const x = at(e.clientX);
    off.current = x >= sel - 1 && x <= sel + span + 1 ? x - sel : span / 2;
    e.currentTarget.setPointerCapture(e.pointerId);
    go(Math.round(x - off.current));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) go(Math.round(at(e.clientX) - off.current)); };
  const key = (e: KeyboardEvent) => {
    const k = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: 6, PageUp: -6 } as Record<string, number>)[e.key];
    if (!k && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    go(k ? sel + k : e.key === 'Home' ? 0 : n - 1);
  };
  const ticks = hours.flatMap((h, i) => {
    const hr = berlinHour(h.t);
    if (i === 0 || hr === 0) return n - i > 6 && (i || (24 - hr) / n * w > 62) ? [{ i, tx: dayTick(h.t, nowMs) }] : [];
    return hr === 12 && w / n * 12 > 62 ? [{ i, tx: '12 Uhr' }] : [];
  });
  const wide = Math.max(1, Math.min(span, n - sel));
  return (
    <div className="sd-strip" ref={box} role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={sel} aria-valuetext={valueText}
      onPointerDown={down} onPointerMove={move} onKeyDown={key}>
      <svg viewBox={`0 0 ${n * 10} 100`} preserveAspectRatio="none" aria-hidden="true">
        <defs><pattern id={hatch} width="4" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#FFFDF8" /><rect width="1.6" height="8" fill="#B9AE94" /></pattern></defs>
        {hours.map((h, i) => h.night && <rect key={h.t} x={i * 10} width="10.3" height="100" fill="#E7DEC8" />)}
        {hours.map((h, i) => { const hh = Math.max(0, h.h) * 94; return <rect key={h.t} x={i * 10 + 1.2} y={100 - hh} width="7.6" height={hh} fill={h.cls === 'keine' ? `url(#${hatch})` : GLANCE_FILL[h.cls]} />; })}
      </svg>
      {ticks.map((x) => <span key={x.i} className="sd-strip-d" style={{ left: `${(x.i / n) * 100}%` }}>{x.tx}</span>)}
      <div className="sd-strip-hd" style={{ left: `calc(${(sel / n) * 100}% - 3px)`, width: `calc(${(wide / n) * 100}% + 6px)` }}><i /></div>
    </div>
  );
}

export interface ChartSeries { v: readonly (number | null)[]; c: string; name: string; dash?: boolean }
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
/** Line chart at its own width; the cursor is the chosen hour and can be dragged. */
export function GlanceChart({ series, times, sel, nowMs, onPick, height = 190, min, limit, fmt, label, area = false }: {
  series: readonly ChartSeries[]; times: readonly number[]; sel: number; nowMs: number; onPick: (i: number) => void; height?: number; min?: number;
  limit?: { label: string; value: number } | null; fmt: (v: number) => string; label: string;
  /** Shade between the first two series (wind and gusts). */
  area?: boolean;
}) {
  const ref = useRef<SVGSVGElement | null>(null), W = useWidth(ref, 520), n = times.length;
  const all = series.flatMap((s) => s.v).filter((v): v is number => v != null && Number.isFinite(v));
  if (!all.length || n < 2) return null;
  if (limit) all.push(limit.value);
  let lo = min ?? Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.1 || 1;
  hi += pad; if (min == null) lo -= pad;
  const x = (i: number) => 38 + (i / (n - 1)) * (W - 46), y = (v: number) => height - 24 - ((v - lo) / (hi - lo)) * (height - 38);
  const line = (v: readonly (number | null)[]) => { let d = '', pen = false; v.forEach((q, i) => { if (q == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`; pen = true; }); return d; };
  const step = STEPS.find((s) => (hi - lo) / s <= 4.5) ?? 1000, grid: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v < hi; v += step) grid.push(v);
  const both = area && series.length > 1 ? times.map((_, i) => i).filter((i) => series[0].v[i] != null && series[1].v[i] != null) : [];
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), k = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left - 38) / (W - 46)) * (n - 1))));
    if (k !== sel) onPick(k);
  };
  return (
    <svg ref={ref} className="sd-chart" viewBox={`0 0 ${W} ${height}`} style={{ height }} role="img" aria-label={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}>
      {grid.map((v) => <g key={v}><path d={`M38 ${y(v)}H${W}`} stroke="#E0D6BE" /><text x="32" y={y(v) + 5} textAnchor="end">{fmt(v)}</text></g>)}
      {times.map((t, i) => i > 0 && i < n - 5 && berlinHour(t) === 0 && <g key={t}><path d={`M${x(i)} 8V${height - 24}`} stroke="#CFC4A8" /><text x={x(i) + 5} y={height - 5}>{dayTick(t, nowMs)}</text></g>)}
      {both.length > 1 && <path d={`M${both.map((i) => `${x(i)} ${y(series[0].v[i]!)}`).join('L')}L${[...both].reverse().map((i) => `${x(i)} ${y(series[1].v[i]!)}`).join('L')}Z`} fill="#0F6A78" opacity="0.13" />}
      {limit && <><path d={`M38 ${y(limit.value)}H${W}`} stroke="#A63A17" strokeWidth="1.5" strokeDasharray="5 5" /><text x={W - 2} y={y(limit.value) - 6} textAnchor="end" className="is-limit">{limit.label}</text></>}
      {series.map((s) => <path key={s.name} d={line(s.v)} fill="none" stroke={s.c} strokeWidth="2.5" strokeLinejoin="round" strokeDasharray={s.dash ? '6 4' : undefined} />)}
      <path d={`M${x(sel)} 8V${height - 24}`} stroke="#23302F" strokeWidth="2" />
      {series.map((s) => s.v[sel] != null && <circle key={s.name} cx={x(sel)} cy={y(s.v[sel]!)} r="5.5" fill={s.c} stroke="#FFFDF8" strokeWidth="2" />)}
    </svg>
  );
}
/** Names of the lines under a chart with more than one of them. */
export const ChartKey = ({ series }: { series: readonly ChartSeries[] }) => <p className="sd-key">{series.map((s) => <span key={s.name}><i style={{ background: s.c }} />{s.name}</span>)}</p>;

/** The course of a tile: no axis, the chosen hour as a line. */
export function Spark({ v, sel, color = '#0F6A78' }: { v: readonly (number | null)[] | null | undefined; sel: number; color?: string }) {
  const a = (v ?? []).filter((x): x is number => x != null && Number.isFinite(x));
  if (!v || a.length < 2) return <span className="sd-spark" aria-hidden="true" />;
  const lo = Math.min(...a), hi = Math.max(...a), y = (q: number) => 26 - (hi - lo < 0.02 ? 0.5 : (q - lo) / (hi - lo)) * 22;
  let d = '', pen = false;
  v.forEach((q, i) => { if (q == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${i} ${y(q).toFixed(1)}`; pen = true; });
  return (
    <svg className="sd-spark" viewBox={`0 0 ${v.length - 1} 30`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {v[sel] != null && <path d={`M${sel} 0V30`} stroke="#23302F" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
/** The course of a hint with classes (sight, showers): one cell per hour, no statement = page colour. */
export function SparkCells({ v, sel, colors }: { v: readonly (number | null | undefined)[]; sel: number; colors: readonly string[] }) {
  return (
    <svg className="sd-spark" viewBox={`0 0 ${v.length} 30`} preserveAspectRatio="none" aria-hidden="true">
      {v.map((q, i) => <rect key={i} x={i} y="9" width="1.05" height="12" fill={q == null ? '#F1EAD8' : colors[q] ?? '#F1EAD8'} />)}
      <path d={`M${sel + 0.5} 0V30`} stroke="#23302F" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Arrow that points where the wind runs to (given where it comes from). */
export const WindArrow = ({ from, color = 'currentColor', size = 32 }: { from: number; color?: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path transform={`rotate(${from + 180} 12 12)`} d="M12 2l6.5 18L12 16l-6.5 4z" fill={color} /></svg>
);
/** Wind (solid) and waves (dashed) against the shore of the spot: water above the shore line, land below, north up. */
export function ShoreSketch({ normal, windFrom, waveFrom, text, label }: { normal: number; windFrom: number | null; waveFrom?: number | null; text: string; label: string }) {
  return (
    <figure className="sd-shore">
      <svg viewBox="0 0 200 200" role="img" aria-label={label}>
        <g transform={`rotate(${normal} 100 100)`}><path d="M10 100a90 90 0 0 1 180 0z" fill="#BFDDE1" /><path d="M10 100a90 90 0 0 0 180 0z" fill="#E2D4B0" /></g>
        {waveFrom != null && <g transform={`rotate(${waveFrom + 180} 100 100)`}><path d="M100 176V26M82 48l18-22 18 22" fill="none" stroke="#0F6A78" strokeWidth="5" strokeDasharray="11 8" strokeLinejoin="round" /></g>}
        {windFrom != null && <g transform={`rotate(${windFrom + 180} 100 100)`}><path d="M100 28l26 44h-15v98H89V72H74z" fill="#0A4853" stroke="#FFFDF8" strokeWidth="3" /></g>}
      </svg>
      <figcaption><strong>{text}</strong>Sand ist Land, Blau ist Wasser, Norden oben.{waveFrom != null ? ' Gestrichelt: Laufrichtung der Wellen.' : ''}</figcaption>
    </figure>
  );
}

/** Wind streaks over the aerial picture: direction and pace of the chosen hour. Rests off screen and under „reduzierte Bewegung“. */
export function WindStreaks({ windKn, from }: { windKn: number | null; from: number | null }) {
  const ref = useRef<HTMLCanvasElement | null>(null), now = useRef({ w: windKn, d: from }), redraw = useRef<() => void>(() => {});
  now.current = { w: windKn, d: from };
  useEffect(() => { redraw.current(); }, [windKn, from]);
  useEffect(() => {
    const cv = ref.current, x = cv?.getContext('2d');
    if (!cv || !x) return;
    const still = reduced(), ps = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), a: Math.random() }));
    let W = 0, HH = 0, id = 0, vis = true, last = 0;
    const size = () => { const r = Math.min(devicePixelRatio || 1, 1.5); W = cv.clientWidth; HH = cv.clientHeight; cv.width = W * r; cv.height = HH * r; x.setTransform(r, 0, 0, r, 0, 0); };
    const draw = (dt: number) => {
      const { w, d } = now.current;
      x.clearRect(0, 0, W, HH);
      if (w == null || d == null || !W) return;
      const v = 26 + w * 9, a = ((d + 180) * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), len = 12 + w * 1.7;
      x.lineCap = 'round'; x.lineWidth = 1.7;
      for (const p of ps) {
        p.x += (dx * v * dt) / W; p.y += (dy * v * dt) / HH; p.a += dt * 0.45;
        if (p.a > 1 || p.x < -0.1 || p.x > 1.1 || p.y < -0.1 || p.y > 1.1) { p.x = Math.random(); p.y = Math.random(); p.a = 0; }
        x.strokeStyle = `rgba(255,255,255,${(Math.sin(p.a * Math.PI) * 0.62).toFixed(3)})`;
        x.beginPath(); x.moveTo(p.x * W, p.y * HH); x.lineTo(p.x * W - dx * len, p.y * HH - dy * len); x.stroke();
      }
    };
    const loop = (t: number) => { id = requestAnimationFrame(loop); if (!vis || document.hidden || t - last < 30) return; draw(Math.min(0.06, (t - last) / 1000)); last = t; };
    const io = new IntersectionObserver((e) => { vis = e[0].isIntersecting; }), ro = new ResizeObserver(() => { size(); draw(0); });
    io.observe(cv); ro.observe(cv); size();
    redraw.current = () => { if (still) draw(0); };
    if (still) draw(0); else id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); io.disconnect(); ro.disconnect(); redraw.current = () => {}; };
  }, []);
  return <canvas ref={ref} className="sd-streaks" aria-hidden="true" />;
}

/** A native select in the look of the page. */
export function PickBox({ label, value, onChange, options, groups, className = '' }: {
  label: string; value: string; onChange: (v: string) => void; options?: ReadonlyArray<readonly [string, string]>; groups?: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]>; className?: string;
}) {
  const opt = ([v, t]: readonly [string, string]) => <option key={v} value={v}>{t}</option>;
  return (
    <span className={`sd-pick ${className}`}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options?.map(opt)}
        {groups?.map(([g, o]) => <optgroup key={g} label={g}>{o.map(opt)}</optgroup>)}
      </select>
    </span>
  );
}
export const WarnSign = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 23 21.5H1z" fill="#A63A17" /><path d="M12 9v6M12 17.4v1.8" stroke="#fff" strokeWidth="2.2" /></svg>;
