/**
 * Pictures instead of rows for the dossier tabs "Brand", "Satellit" and "Wetter" (audit/brand-dossier-ansicht.md): icons of the tabs,
 * the size scale, stacked bars, the rating dial with its contributions, dry days, and the weather hour by hour on a band to drag.
 * Only presentation: every value comes from the same modules as before.
 */
import { useMemo, useState, type ReactNode } from 'react';
import './dossierLook.css';
import { Band } from '../lage/parts';
import { fullHours, wxAt, HOUR } from '../lage/lageWeather';
import type { FireWeatherAtPoint } from '../detail/fireWeatherAtPoint';
import { DRIVER_LABEL, DRIVER_RULES, type DriverLevel, type DriverRating } from '../detail/fireDrivers';
import { compassLabel } from '../activity/dynamics';
import { InfoTileIcon, iconForReason, type InfoIcon } from './InfoTiles';

const NB = '\u00a0';
const nf = (n: number, frac = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: frac });

export function ChapterIcon({ id }: { id: number }) {
  const p = { width: 21, height: 21, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
  switch (id) {
    case 1: return <svg {...p}><path d="M12 3c1 4 6 5.500 6 11a6 6 0 0 1-12 0c0-2.500 1.300-4 2.500-5 .5 1.800 1.500 2.500 2.500 2.500C11.500 8.500 10.500 6 12 3Z" /></svg>;
    case 2: return <svg {...p}><path d="m9.500 9.500 5 5M7 12l5-5 5 5-5 5ZM4 9l5-5M15 20l5-5M4 16a4 4 0 0 0 4 4" /></svg>;
    case 3: return <svg {...p}><path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7" /></svg>;
    case 4: return <svg {...p}><path d="M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21Z" /><circle cx="12" cy="9.500" r="2.500" /></svg>;
    default: return <svg {...p}><path d="M12 3 6.500 11H9l-4 6h14l-4-6h2.500ZM12 17v4" /></svg>;
  }
}

/** Collapsed part of a card: nothing is dropped, it opens on a tap. */
export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return <details className="dl-fold"><summary>{label}</summary><div>{children}</div></details>;
}

// --- Brand -------------------------------------------------------------------------------------

const FIELD_HA = 0.714; // 105 m × 68 m
/** An area one can picture: football fields, from 20 km² on square kilometres. */
export function areaCompare(ha: number | null): string | null {
  if (ha == null || ha < FIELD_HA) return null;
  if (ha >= 2000) return `rund ${nf(ha / 100, ha < 10_000 ? 1 : 0)}${NB}km²`;
  const n = ha / FIELD_HA, r = n < 20 ? Math.round(n) : n < 200 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
  return r <= 1 ? 'rund ein Fußballfeld' : `rund ${nf(r)} Fußballfelder`;
}

/** Where the fire stands between 1 ha and 10,000 ha (each step ten times the size). */
export function AreaScale({ ha }: { ha: number | null }) {
  const at = ha == null ? null : Math.max(0, Math.min(100, (Math.log10(Math.max(1, ha)) / 4) * 100));
  return (
    <span className="dl-scale" aria-hidden="true">
      <span className="dl-scale-bar">{at != null && <><i style={{ width: `${at}%` }} /><b style={{ left: `${at}%` }} /></>}</span>
      <span className="dl-scale-t"><em>1</em><em>10</em><em>100</em><em>1.000</em><em>10.000</em></span>
    </span>
  );
}

/** One dot per overpass that saw the fire. */
export function PassDots({ n }: { n: number }) {
  const shown = Math.min(n, 40);
  return <span className="dl-dots" aria-hidden="true">{Array.from({ length: shown }, (_, i) => <i key={i} />)}{n > shown && <em>+{nf(n - shown)}</em>}</span>;
}

export interface Part { key: string; label: string; n: number; color: string }
/** Shares of a whole as one bar; the legend carries the names and numbers. */
export function StackBar({ title, parts, unit = '', note }: { title: string; parts: readonly Part[]; unit?: string; note?: ReactNode }) {
  const on = parts.filter((p) => p.n > 0), sum = on.reduce((a, p) => a + p.n, 0);
  if (!sum) return null;
  return (
    <div className="dl-stack">
      <h4>{title}</h4>
      <div className="dl-stack-bar" aria-hidden="true">{on.map((p) => <i key={p.key} style={{ flexGrow: p.n, background: p.color }} />)}</div>
      <ul>{on.map((p) => <li key={p.key}><i style={{ background: p.color }} aria-hidden="true" /><b>{nf(p.n)}{unit}</b> {p.label}</li>)}</ul>
      {note && <p>{note}</p>}
    </div>
  );
}
export const confidenceParts = (c: { high: number; nominal: number; low: number; unknown?: number }): Part[] => [
  { key: 'h', label: 'hoch', n: c.high, color: '#a3271f' }, { key: 'n', label: 'normal', n: c.nominal, color: '#dd8a4c' },
  { key: 'l', label: 'gering', n: c.low, color: '#e6cfa0' }, { key: 'u', label: 'ohne Angabe', n: c.unknown ?? 0, color: '#b9ae97' },
];

// --- Wetter ------------------------------------------------------------------------------------

const VERDICT: Record<DriverLevel, string> = { driving: 'Das Wetter begünstigt das Feuer', neutral: 'Das Wetter wirkt weder klar dafür noch dagegen', damping: 'Das Wetter bremst das Feuer eher' };
export const verdictText = (l: DriverLevel): string => VERDICT[l];

const METER_MIN = -6, METER_MAX = 8;
/** The points of the rating on a dial; the limits are those of the rule (`DRIVER_RULES`). */
export function ScoreDial({ score, level }: { score: number; level: DriverLevel }) {
  const f = (v: number) => (Math.min(METER_MAX, Math.max(METER_MIN, v)) - METER_MIN) / (METER_MAX - METER_MIN);
  const at = (q: number, r: number) => { const a = Math.PI * (1 - q); return `${(100 + r * Math.cos(a)).toFixed(1)} ${(100 - r * Math.sin(a)).toFixed(1)}`; };
  const arc = (a: number, b: number) => `M${at(a, 82)}A82 82 0 0 1 ${at(b, 82)}`;
  const lo = f(DRIVER_RULES.dampingFrom + 0.5), hi = f(DRIVER_RULES.drivingFrom - 0.5), q = f(score), sign = score > 0 ? '+' : '';
  return (
    <svg className="dl-dial" viewBox="0 0 200 124" role="img" aria-label={`Punktsumme ${sign}${score}: ${DRIVER_LABEL[level]} (dämpfend ab ${DRIVER_RULES.dampingFrom}, brandtreibend ab +${DRIVER_RULES.drivingFrom})`}>
      <path d={arc(0, lo - 0.01)} className="is-damping" /><path d={arc(lo + 0.01, hi - 0.01)} className="is-neutral" /><path d={arc(hi + 0.01, 1)} className="is-driving" />
      <path d={`M${at(q, 58)}L${at(q, 95)}`} className="dl-dial-edge" /><path d={`M${at(q, 58)}L${at(q, 95)}`} className="dl-dial-mark" />
      <text x="100" y="92" className="dl-dial-n">{sign}{score}</text><text x="100" y="110" className="dl-dial-t">{Math.abs(score) === 1 ? 'Punkt' : 'Punkte'}</text>
    </svg>
  );
}

/** "Luft sehr trocken: 27 % im Mittel (≤ 30 %)" → headline and the line below it. */
function split(text: string): [string, string] {
  const m = /^(.*?)(?:: | — )(.*)$/.exec(text) ?? /^(.*?) \((.*)\)$/.exec(text);
  const head = m ? m[1] : text;
  return [head[0].toUpperCase() + head.slice(1), m ? (/^[≤≥]/.test(m[2]) ? `Schwelle ${m[2]}` : m[2][0].toUpperCase() + m[2].slice(1)) : ''];
}
/** What pushed the rating up (red, to the right) or down (blue, to the left). */
export function Contributions({ reasons }: { reasons: DriverRating['reasons'] }) {
  const rows = [...reasons].sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return (
    <ul className="br-drv-reasons dl-why">
      {rows.map((r) => {
        const [head, sub] = split(r.text);
        return (
          <li key={r.text} data-sign={r.points > 0 ? 'up' : r.points < 0 ? 'down' : undefined}>
            <span className="dl-ic"><InfoTileIcon k={iconForReason(r.text)} size={20} /></span>
            <span className="dl-why-t"><b>{head}</b>{sub && <small>{sub}</small>}</span>
            <span className="dl-pips" aria-hidden="true">{[-2, -1, 1, 2].map((k) => <i key={k} className={k < 0 ? (r.points <= k ? 'is-down' : '') : r.points >= k ? 'is-up' : ''} />)}</span>
            <span className="br-drv-pt">{r.points > 0 ? `+${r.points}` : r.points === 0 ? '±0' : r.points}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Days without rain as a row of dots, one per day up to 30. */
export function DryDays({ days, text }: { days: number | null; text: string }) {
  return (
    <div className="dl-dry">
      <span className="dl-ic"><InfoTileIcon k="rain" size={20} /></span>
      <span className="dl-why-t"><b>{text[0].toUpperCase() + text.slice(1)}</b></span>
      {days != null && days > 0 && <span className="dl-dry-days" aria-hidden="true">{Array.from({ length: Math.min(30, days) }, (_, i) => <i key={i} />)}</span>}
    </div>
  );
}

export interface NowTile { icon: InfoIcon; label: string; value: string; sub?: string; turn?: number }
export function NowTiles({ tiles }: { tiles: readonly NowTile[] }) {
  return (
    <div className="dl-now">
      {tiles.map((t) => (
        <div key={t.label}>
          <span>{t.turn != null
            ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${t.turn}deg)` }} aria-hidden="true"><path d="M12 21V4M6 10l6-6 6 6" /></svg>
            : <InfoTileIcon k={t.icon} size={18} />}{t.label}</span>
          <b>{t.value}</b>
          {t.sub && <small>{t.sub}</small>}
        </div>
      ))}
    </div>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const day = (ms: number) => new Date(ms).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });

/** The weather at the fire hour by hour: drag the band, the tiles follow. Same hours as the charts below. */
export function FireHours({ w }: { w: FireWeatherAtPoint }) {
  const hours = useMemo(() => fullHours(w.windowHours), [w]);
  const rain = useMemo(() => new Map(w.windowHours.map((h) => [h.atMs, h.precipMm])), [w]);
  const det = w.detectionRange, first = hours[0]?.ms ?? 0, last = hours[hours.length - 1]?.ms ?? 0;
  const [picked, setPicked] = useState<{ w: FireWeatherAtPoint; ms: number } | null>(null);
  if (hours.length < 3) return null;
  const snap = (ms: number) => Math.max(first, Math.min(last, first + Math.round((ms - first) / HOUR) * HOUR));
  const t = snap(picked?.w === w ? picked.ms : det ? det[0] : first), at = wxAt(hours, t), mm = rain.get(t) ?? null;
  const phase = !det ? null : t < det[0] - HOUR / 2 ? 'vor dem ersten Signal' : t > det[1] + HOUR / 2 ? 'nach dem letzten Signal' : 'Feuer im Satellitenbild';
  const go = (ms: number) => setPicked({ w, ms: snap(ms) });
  return (
    <div className="dl-hours">
      <p className="dl-clock"><b>{day(t)}, {clock(t)} Uhr</b>{phase && <span className={phase.startsWith('Feuer') ? 'is-fire' : undefined}>{phase}</span>}</p>
      <NowTiles tiles={[
        { icon: 'thermo', label: 'Temperatur', value: at ? `${nf(at.t)}${NB}°C` : '—' },
        { icon: 'drop', label: 'Feuchte', value: at ? `${nf(at.rh)}${NB}%` : '—' },
        { icon: 'wind', label: 'Wind', value: at ? `${nf(at.w)}${NB}km/h` : '—', sub: at ? `aus ${compassLabel(at.d)}${at.g != null ? `, Böen ${nf(at.g)}` : ''}` : 'keine Angabe', turn: at ? at.d + 180 : undefined },
        { icon: 'rain', label: 'Regen', value: mm != null ? `${nf(mm, 1)}${NB}mm` : '—', sub: mm == null ? 'keine Angabe' : undefined },
      ]} />
      <Band
        label="Stunde im Brandzeitfenster" value={`${day(t)}, ${clock(t)} Uhr`} max={Math.round((last - first) / HOUR)} now={Math.round((t - first) / HOUR)} deps={[t, hours, w]}
        at={(f) => go(first + f * (last - first))} step={(d) => go(t + d * HOUR)}
        draw={({ g, w: W, h, bh, text, knob, clip }) => {
          const span = last - first, x = (ms: number) => ((ms - first) / span) * W, X = x(t), ts = hours.map((q) => q.t), lo = Math.min(...ts), hi = Math.max(...ts, lo + 6), y = (v: number) => bh - 12 - ((v - lo) / (hi - lo)) * (bh - 50);
          const nights: number[] = [];
          for (const d = new Date(first); ;) { d.setHours(24, 0, 0, 0); if (d.getTime() >= last) break; nights.push(d.getTime()); }
          clip(() => {
            const area = g.createLinearGradient(0, 28, 0, bh); area.addColorStop(0, '#d9773f'); area.addColorStop(1, '#ecc79c');
            g.fillStyle = area;
            let on = false, lx = 0;
            g.beginPath();
            hours.forEach((q, i) => { if (on && q.ms - hours[i - 1].ms > 3 * HOUR) { g.lineTo(lx, bh); on = false; } if (!on) { g.moveTo(x(q.ms), bh); on = true; } lx = x(q.ms); g.lineTo(lx, y(q.t)); });
            g.lineTo(lx, bh); g.fill();
            g.fillStyle = 'rgba(250,246,234,.75)'; for (const n of nights) g.fillRect(x(n) - 0.75, 0, 1.5, bh);
            const bw = Math.max(2, W / (span / HOUR) - 1), top = Math.max(4, ...w.windowHours.map((q) => q.precipMm ?? 0));
            g.fillStyle = '#2f6ea3'; for (const q of w.windowHours) if (q.precipMm) { const b = Math.max(3, (q.precipMm / top) * (bh - 40)); g.fillRect(x(q.atMs) - bw / 2, bh - b, bw, b); }
            if (det) { g.fillStyle = '#a3271f'; g.fillRect(x(det[0]) - 2, bh - 5, Math.max(6, x(det[1]) - x(det[0]) + 4), 5); }
            g.strokeStyle = '#2c2a26'; g.lineWidth = 2; g.lineCap = 'round';
            const step = Math.max(1, Math.ceil(27 / (W / (span / HOUR)))) * HOUR;
            for (let m = first + step / 2; m < last; m += step) {
              const q = wxAt(hours, m); if (!q) continue;
              const cx = x(m), r = 4 + Math.min(6, q.w * 0.32), a = ((q.d + 180) * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), u = Math.atan2(dy, dx);
              g.beginPath(); if (q.w < 2) { g.arc(cx, 16, 2, 0, 7); g.stroke(); continue; }
              g.moveTo(cx - dx * r, 16 - dy * r); g.lineTo(cx + dx * r, 16 + dy * r);
              for (const s of [-0.7, 0.7]) { g.moveTo(cx + dx * r, 16 + dy * r); g.lineTo(cx + dx * r - 5 * Math.cos(u + s), 16 + dy * r - 5 * Math.sin(u + s)); }
              g.stroke();
            }
          });
          const label = clock(t), edges = [first, ...nights, last]; let end = -1e9;
          for (let i = 0; i + 1 < edges.length; i++) { const m = x((edges[i] + edges[i + 1]) / 2), wide = x(edges[i + 1]) - x(edges[i]); if (wide < 26 || m - end < 62 || Math.abs(m - Math.max(24, Math.min(W - 24, X))) < 58) continue; text(day(edges[i]), m, h - 3); end = m; }
          text(label, X, h - 3, '#2c2a26', true); knob(X);
        }}
      />
      <p className="dl-key"><span><i style={{ background: '#d9773f' }} />Temperatur</span><span><i style={{ background: '#2f6ea3' }} />Regen</span><span><i style={{ background: '#a3271f' }} />Feuer gesehen</span><span><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21V4M6 10l6-6 6 6" /></svg>Wind weht dorthin</span></p>
    </div>
  );
}
