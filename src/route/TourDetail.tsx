/**
 * Phase TD (`audit/tour-detail-3d.md`) — „Die Tour im Detail“: one picture of the tour above a shared time axis, the run of the
 * day, the own limits, the wind, the start against rain and daylight, all quantities, and everything to take along.
 *
 * Own chunk, rendered by `TourLive.tsx`, which keeps the clock (`pos`), the warnings and the veil while values are on their way.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { EnrichmentMeta } from '../pointForecast/weatherEnrichment';
import { exportSvgAsPng } from '../imageExport';
import { batterySocAtDist, type EbikeResult } from './ebikeBattery';
import type { TourTiming } from './tourTiming';
import type { TourTrack } from './tourTrack';
import type { TourMode } from './tourMode';
import type { DaylightCheck } from './daylight';
import { SUN_HORIZON_DEG, sunriseNear, sunsetNear } from './daylight';
import { sunAltitudeDeg } from '../photo/sun';
import { COLOR, rgb } from './tourSim';
import { confidenceWord, flagNotes, TOUR_WET_MMH, tourStand } from './tourResultModel';
import { entryPasses, goStartSearch, LIMITS, loadLimits, saveLimits, type LimitId, type LimitSet } from './route3d/gonogo';
import {
  bandText, dayName, de, durText, fromWord, height, hm, nb, PARAMS,
  type Facts, type LiveStep, type ParamGroup, type StartRating,
} from './tourLiveModel';
import {
  checkLimit, darkText, fileName, gpxOf, hourTicks, icsOf, momentsOf, roseOf, startOptions, startSay, timeMap, tourText, wetText,
  type LimitCheck, type Moment, type TimeMap,
} from './tourDetailModel';
import { ICON, PAUSE_PATH, PlayIcon, Source, Spark, mePath } from './tourLiveParts';
import './tourDetail.css';

export interface TourDetailProps {
  steps: LiveStep[]; facts: Facts; light: DaylightCheck; meta: EnrichmentMeta; track: TourTrack; timing: TourTiming; mode: TourMode;
  ratings: StartRating[]; best: StartRating | null; sentence: string; ebike: EbikeResult | null;
  tourName: string; startMs: number; idx: number; playing: boolean; ended: boolean; busy: boolean;
  pos: { current: number }; bind: { current: ((f: number) => void) | null };
  onGo: (f: number) => void; onPlay: () => void; onStart: (ms: number) => void; onShare: () => void; shareDone: boolean; savedMs: number | null;
}

export default function TourDetail(p: TourDetailProps) {
  const { steps, idx, track, timing, mode, meta } = p;
  const s = steps[Math.min(idx, steps.length - 1)];
  const map = useMemo(() => timeMap(track, timing), [track, timing]);
  const batteryEmptyM = p.ebike && !p.ebike.reachesEnd ? p.ebike.emptyAtDist ?? null : null;
  const moments = useMemo(() => momentsOf({ steps, facts: p.facts, mode, map, milestones: timing.milestones, batteryEmptyM }), [steps, p.facts, mode, map, timing, batteryEmptyM]);
  const [limits, setLimits] = useState<LimitSet>(() => loadLimits().limits);
  const patch = useCallback((id: LimitId, v: number | null) => setLimits((o) => {
    const n = { ...o };
    if (v == null) delete n[id]; else n[id] = v;
    saveLimits(n);
    return n;
  }), []);
  const warnKnown = meta.countries.length > 0 && meta.countries.every((c) => c === 'DE');
  const checks = useMemo(() => LIMITS.filter((d) => limits[d.id] != null).map((d) => ({ d, v: limits[d.id]!, c: checkLimit(steps, d.id, limits[d.id]!, d.dir, warnKnown) })), [limits, steps, warnKnown]);
  const chart = useRef<HTMLDivElement | null>(null);
  const up = track.meta.elevationAvailable ? track.meta.ascentM : null;
  const place = s.i === 0 ? 'Start' : s.i === steps.length - 1 ? 'Am Ziel' : `Kilometer ${de(s.dist / 1000, 1)}`;

  return (
    <div className="td">
      <p className="td-facts">
        <span><b>{nb(`${de(track.meta.totalDistanceM / 1000, 1)} km`)}</b>{up != null && <> und <b>{nb(`${de(up)} m`)}</b> hinauf</>}</span>
        <span><b>{nb(durText(timing.movingSec))}</b> {mode === 'fuss' ? 'Gehen' : mode === 'lauf' ? 'Laufen' : 'Fahren'}{timing.breakSec > 0 && <>, <b>{nb(durText(timing.breakSec))}</b> Pausen</>}</span>
        <span>Ankunft <b>{hm(timing.arrivalMs)}</b>{p.light.sunsetMs != null && <>, Sonnenuntergang <b>{hm(p.light.sunsetMs)}</b></>}</span>
      </p>
      <div className="td-bar"><div>
        <button type="button" className="tl-play" onClick={p.onPlay} aria-label={p.playing ? 'Anhalten' : p.ended ? 'Noch einmal abspielen' : 'Tour abspielen'}><PlayIcon playing={p.playing} ended={p.ended} /></button>
        <strong>{hm(s.at)}</strong><span>{nb(Number.isFinite(s.ele) ? `${place}, ${height(s.ele)}` : place)}</span>
      </div></div>

      <Chart {...p} map={map} s={s} gustLimit={limits.gust ?? null} boxRef={chart} />

      <div className="td-two">
        <Run moments={moments} at={s.at} onGo={p.onGo} />
        <div>
          <Limits limits={limits} checks={checks} patch={patch} warnKnown={warnKnown} meta={meta} startMs={p.startMs} onStart={p.onStart} />
          <Wind steps={steps} s={s} />
        </div>
      </div>

      <Start steps={steps} map={map} meta={meta} ratings={p.ratings} best={p.best} startMs={p.startMs} onStart={p.onStart} mode={mode} />
      <Every steps={steps} s={s} />
      <Take {...p} map={map} moments={moments} checks={checks} chart={chart} />
    </div>
  );
}

/* ============================ the picture above the time axis ============================ */

const LANE = { t: 108, g: 140, r: 70, c: 76, a: 70, x: 30 };
type Fn = (s: LiveStep) => number | null;
/** Steady pseudo-random numbers: the drawing looks the same every time. */
const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

interface ChartProps extends TourDetailProps { map: TimeMap; s: LiveStep; gustLimit: number | null; boxRef: { current: HTMLDivElement | null } }

function Chart(p: ChartProps) {
  const { map, bind, pos, onGo, steps, s, boxRef } = p;
  const [w, setW] = useState(0);
  const cur = useRef<HTMLElement | null>(null), walker = useRef<SVGGElement | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [boxRef]);
  const phone = w < 720, LW = phone ? 0 : 176, CW = Math.max(1, w - LW), SH = phone ? 250 : 330;
  const ele = useMemo(() => {
    const all = p.track.points, len = all[all.length - 1]?.dist || 1, n = 400, z: number[] = [];
    let j = 0;
    for (let i = 0; i <= n; i++) { const d = (len * i) / n; while (j < all.length - 1 && all[j].dist < d) j++; z.push(all[j].ele); }
    const known = z.filter(Number.isFinite), lo = known.length ? Math.min(...known) : 0, hi = Math.max(lo + 220, ...known);
    return { known: known.length > 0, lo, hi, top: Math.max(lo, ...known), at: (f: number) => { const v = z[Math.round(Math.max(0, Math.min(1, f)) * n)]; return Number.isFinite(v) ? v : lo; } };
  }, [p.track]);
  const X = useCallback((t: number) => ((t - map.t0) / Math.max(1, map.t1 - map.t0)) * CW, [map, CW]);
  const zy = useCallback((z: number) => SH - 30 - ((z - ele.lo) / (ele.hi - ele.lo)) * SH * 0.5, [ele, SH]);
  const place = (f: number) => {
    const x = X(map.timeAt(f));
    if (cur.current) cur.current.style.left = `${LW + x}px`;
    walker.current?.setAttribute('transform', `translate(${Math.max(22, Math.min(CW - 22, x)).toFixed(1)} ${(zy(ele.at(f)) - 25).toFixed(1)})`);
  };
  bind.current = place;
  useEffect(() => { if (w) place(pos.current); });

  const at = (e: PointerEvent<HTMLElement>) => { const r = boxRef.current!.getBoundingClientRect(); onGo(map.at(map.t0 + ((e.clientX - r.left - LW) / CW) * (map.t1 - map.t0))); };
  const wind = s.gust ?? s.wind, wet = s.rain != null && s.rain >= TOUR_WET_MMH;
  const none = 'keine Daten';
  const lab = (title: string, value: string | null, sub: string) => <div className="td-lab"><h3>{title}</h3><b className={value == null ? 'is-none' : undefined}>{nb(value ?? none)}</b><span>{value == null ? '' : nb(sub)}</span></div>;
  const soc = p.ebike ? batterySocAtDist(p.ebike, s.dist) : null;
  return (
    <>
    <section className="td-chart" ref={boxRef as never} aria-label="Die Tour über der Uhrzeit"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); }}>
      {w > 0 && <>
        <div className="td-lane is-scene">{lab('Dein Weg', ele.known ? height(s.ele) : `${de(s.dist / 1000, 1)} km`, ele.known ? `Kilometer ${de(s.dist / 1000, 1)}` : 'von der Strecke')}
          <Scene steps={steps} map={map} timing={p.timing} CW={CW} SH={SH} X={X} zy={zy} ele={ele} walker={walker} bike={p.mode === 'rad' || p.mode === 'ebike'} />
        </div>
        <div className="td-lane">{lab('Temperatur', s.temp == null ? null : `${de(s.temp, 1)} °C`, s.feel == null ? '' : `gefühlt ${de(s.feel)} °C`)}<TempLane steps={steps} map={map} CW={CW} X={X} /></div>
        <div className="td-lane">{lab('Wind', wind == null ? null : `${de(wind)} km/h`, [s.gust != null ? 'Böen' : 'Mittel', s.rel == null ? null : ` von ${fromWord(s.rel)}`, s.gust != null && s.wind != null ? `, im Mittel ${de(s.wind)}` : null].filter(Boolean).join(''))}<WindLane steps={steps} map={map} CW={CW} X={X} limit={p.gustLimit} /></div>
        <div className="td-lane">{lab('Regen und Schnee', s.rain == null ? null : wet ? `${de(s.rain, 1)} mm/h` : 'trocken', [s.snow ? 'Schnee' : wet ? 'Regen' : null, s.w?.fusion?.precipChance != null ? `Chance ${de(s.w.fusion.precipChance * 100)} %` : null].filter(Boolean).join(', '))}<RainLane steps={steps} map={map} CW={CW} X={X} /></div>
        <div className="td-lane">{lab('Wolken', s.cloud == null ? null : `${de(s.cloud)} %`, 'des Himmels')}<CloudLane steps={steps} map={map} CW={CW} X={X} /></div>
        {p.ebike && soc != null && <div className="td-lane">{lab('Akku', `${de(soc * 100)} %`, 'geschätzt')}<BatteryLane steps={steps} ebike={p.ebike} map={map} CW={CW} X={X} /></div>}
        <div className="td-lane is-axis"><i /><Axis map={map} CW={CW} X={X} phone={phone} /></div>
        <i className="td-cur" ref={cur} />
        <input className="td-sr" type="range" min={0} max={steps.length - 1} value={Math.min(idxOf(steps, s), steps.length - 1)} aria-label="Stelle auf der Tour" aria-valuetext={`${hm(s.at)} Uhr, Kilometer ${de(s.dist / 1000, 1)}`} onChange={(e) => onGo(steps[Number(e.target.value)].f)} onPointerDown={(e) => e.stopPropagation()} />
      </>}
    </section>
      <p className="tl-tip">Zieh über das Bild, um eine andere Uhrzeit zu sehen. Die Pfeile zeigen, wohin der Wind bläst, wenn du nach rechts gehst. Ein Pfeil nach links ist Gegenwind.</p>
    </>
  );
}
const idxOf = (steps: LiveStep[], s: LiveStep) => Math.max(0, steps.indexOf(s));

interface LaneProps { steps: LiveStep[]; map: TimeMap; CW: number; X: (t: number) => number }
/** Line through the known values; a gap stays a gap. */
const lineOf = (steps: LiveStep[], get: Fn, X: (t: number) => number, y: (v: number) => number) => {
  let d = '', on = false;
  for (const s of steps) { const v = get(s); if (v == null) { on = false; continue; } d += `${on ? 'L' : 'M'}${X(s.at).toFixed(1)} ${y(v).toFixed(1)}`; on = true; }
  return d;
};
const fillOf = (steps: LiveStep[], hi: Fn, lo: Fn, X: (t: number) => number, y: (v: number) => number) => {
  let d = '';
  for (let i = 0; i < steps.length;) {
    if (hi(steps[i]) == null || lo(steps[i]) == null) { i++; continue; }
    let j = i;
    while (j < steps.length && hi(steps[j]) != null && lo(steps[j]) != null) j++;
    const run = steps.slice(i, j);
    d += `M${run.map((s) => `${X(s.at).toFixed(1)} ${y(hi(s)!).toFixed(1)}`).join('L')}L${run.reverse().map((s) => `${X(s.at).toFixed(1)} ${y(lo(s)!).toFixed(1)}`).join('L')}Z`;
    i = j;
  }
  return d;
};
/** The step nearest in time. */
const stepNear = (steps: LiveStep[]) => (t: number) => { let lo = 0, hi = steps.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (steps[m].at <= t) lo = m; else hi = m; } return t - steps[lo].at <= steps[hi].at - t ? steps[lo] : steps[hi]; };
const Grid = ({ map, CW, X, h }: { map: TimeMap; CW: number; X: (t: number) => number; h: number }) => <path d={hourTicks(map.t0, map.t1, CW, 56).map((t) => `M${X(t).toFixed(1)} 0V${h}`).join('')} stroke="#E0D6BE" />;
/** Words on a curve keep a rim in the colour of the page. */
const Tag = ({ x, y, end, color, children }: { x: number; y: number; end?: boolean; color: string; children: ReactNode }) => <text x={x} y={y} textAnchor={end ? 'end' : 'start'} style={{ fill: color, fontWeight: 600, paintOrder: 'stroke', stroke: '#F7F2E6', strokeWidth: 4 }}>{children}</text>;

const Scene = memo(function Scene({ steps, map, timing, CW, SH, X, zy, ele, walker, bike }: LaneProps & {
  bike: boolean;
  timing: TourTiming; SH: number; zy: (z: number) => number; walker: { current: SVGGElement | null };
  ele: { known: boolean; lo: number; hi: number; top: number; at: (f: number) => number };
}) {
  const g = useMemo(() => {
    const rnd = seeded(7), near = stepNear(steps), small = CW < 600, n = Math.min(240, Math.max(60, Math.round(CW / 5)));
    const T = (x: number) => map.t0 + (Math.max(0, Math.min(CW, x)) / CW) * (map.t1 - map.t0);
    const cols = Array.from({ length: n + 1 }, (_, i) => { const x = (i / n) * CW, t = T(x), s = near(t); return { x, y: zy(ele.at(map.at(t))), s, wet: s.rain != null && s.rain >= TOUR_WET_MMH, sl: s.w?.snowLineM ?? s.w?.fusion?.snowLineM ?? null }; });
    const top = cols.map((c, i) => `${i ? 'L' : 'M'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join('');
    // where snow falls, the mountain is white above the snow line; without a line the kind at the place decides
    // it thins out to both sides of a snowfall, so the white has no straight edge
    const cover = (drop: number) => {
      const y = cols.map((c) => (!c.wet ? -40 : c.sl != null ? zy(c.sl - drop) : c.s.snow ? SH : -40)), fall = (CW / n) * 1.6;
      for (let i = 1; i <= n; i++) if (!cols[i].wet) y[i] = Math.max(y[i], y[i - 1] - fall);
      for (let i = n - 1; i >= 0; i--) if (!cols[i].wet) y[i] = Math.max(y[i], y[i + 1] - fall);
      return `M0 -40${cols.map((c, i) => `L${c.x.toFixed(1)} ${y[i].toFixed(1)}`).join('')}L${CW} -40Z`;
    };
    let line = '', label: { x: number; y: number; m: number } | null = null, on = false;
    for (const c of cols) {
      const y = c.sl == null || !c.wet ? -1 : zy(c.sl);
      if (y < 26 || y > SH - 12) { on = false; continue; }
      line += `${on ? 'L' : 'M'}${c.x.toFixed(1)} ${y.toFixed(1)}`; on = true;
      label ??= { x: Math.min(c.x, CW - 190), y, m: c.sl! };
    }
    let rain = '', snow = '';
    for (let x = 2; x < CW; x += small ? 7 : 9) {
      const c = cols[Math.round((x / CW) * n)];
      if (!c.wet) continue;
      for (let k = 0; k < 5; k++) {
        const y = SH * 0.2 + rnd() * (c.y - SH * 0.2), px = x + rnd() * 9, z = ele.lo + ((SH - 30 - y) / (SH * 0.5)) * (ele.hi - ele.lo);
        if (rnd() > 0.4 + Math.min(0.6, c.s.rain!)) continue;
        if (c.sl != null ? z > c.sl - 150 + rnd() * 150 : c.s.snow) snow += `M${px.toFixed(1)} ${y.toFixed(1)}h.01`;
        else rain += `M${px.toFixed(1)} ${y.toFixed(1)}l${(-((c.s.gust ?? 0) / 87) * 7).toFixed(1)}-11`;
      }
    }
    const nc = small ? 16 : 26;
    const clouds = Array.from({ length: nc }, (_, i) => { const x = ((i + rnd() * 0.7) * CW) / (nc - 1), r = (small ? 24 : 34) + rnd() * 26, s = near(T(x)); return { x, y: 6 + rnd() * SH * 0.1, r, o: ((s.cloud ?? 0) / 100) * 0.82, dark: rnd() > 0.5 }; });
    const trees: Array<{ x: number; y: number; k: number; snow: boolean }> = [];
    if (ele.known) for (let x = 6; x < CW; x += (small ? 17 : 24) * (0.6 + rnd() * 0.8)) {
      const c = cols[Math.round((x / CW) * n)], d = rnd(), z = ele.at(map.at(T(x)));
      if (rnd() < 0.18 || z > 1950) continue; // above the tree line nothing grows
      trees.push({ x, y: c.y + 4 + d * 18, k: 0.6 + d * 0.42, snow: c.s.snow });
    }
    const night = Array.from({ length: 33 }, (_, i) => { const t = map.t0 + ((map.t1 - map.t0) * i) / 32, s = near(t); return Math.max(0, Math.min(1, -(sunAltitudeDeg(new Date(t), s.lat, s.lon) - SUN_HORIZON_DEG) / 6)) * 0.74; });
    const grey = steps.reduce((a, s) => a + (s.cloud ?? 50), 0) / steps.length / 100;
    return { top, full: `${top}L${CW} ${SH}H0Z`, half: cover(150), snowy: cover(0), line, label, rain, snow, clouds, trees, night, grey, last: cols[n] };
  }, [steps, map, CW, SH, zy, ele]);
  const breaks = timing.milestones.filter((m) => m.departureMs != null).map((m) => ({ x: X((m.arrivalMs + m.departureMs!) / 2), y: zy(ele.at(m.dist / map.len)) - 40 }))
    .filter((b, i, a) => i === 0 || b.x - a[i - 1].x > 34);
  // the words at the snow line move above the break signs they would run into
  const lx = g.label ? Math.max(8, g.label.x + 6) : 0;
  const ly = g.label ? breaks.reduce((y, b) => (b.x > lx - 20 && b.x < lx + 195 && b.y - 20 < y + 4 && b.y + 20 > y - 16 ? b.y - 25 : y), g.label.y - 9) : 0;
  const mixSky = (a: number[], b: number[]) => rgb([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * g.grey) as [number, number, number]);
  return (
    <svg height={SH} viewBox={`0 0 ${CW} ${SH}`} role="img" aria-label={`Schnitt durch die Tour${ele.known ? `, von ${height(ele.lo)} bis ${height(ele.top)}` : ''}`}>
      <defs>
        <linearGradient id="td-sky" x2="0" y2="1"><stop stopColor={mixSky([112, 168, 206], [129, 151, 164])} /><stop offset=".75" stopColor={mixSky([214, 230, 232], [195, 207, 208])} /></linearGradient>
        <linearGradient id="td-gnd" x2="0" y2="1"><stop stopColor="#6E9F5B" /><stop offset="1" stopColor="#2E6A4A" /></linearGradient>
        <linearGradient id="td-snow" x2="0" y2="1"><stop stopColor="#F6FAFC" /><stop offset="1" stopColor="#BFD0DC" /></linearGradient>
        <linearGradient id="td-night">{g.night.map((o, i) => <stop key={i} offset={i / 32} stopColor="#1C2C4E" stopOpacity={o.toFixed(2)} />)}</linearGradient>
        <clipPath id="td-half"><path d={g.half} /></clipPath><clipPath id="td-full"><path d={g.snowy} /></clipPath>
        <g id="td-tree"><path d="M-1.5 0h3v-5h-3Z" fill="#6B4A32" /><path d="M0-34 9-18H-9ZM0-25 11-11H-11ZM0-16 13-3H-13Z" fill="#2F6B4F" /><path d="M0-34 9-18H0ZM0-25 11-11H0ZM0-16 13-3H0Z" fill="#255A42" /></g>
        <g id="td-treew"><path d="M-1.5 0h3v-5h-3Z" fill="#6B4A32" /><path d="M0-34 9-18H-9ZM0-25 11-11H-11ZM0-16 13-3H-13Z" fill="#5E8377" /><path d="M0-34 5-25 2-26 0-23-2-26-5-25ZM0-22 7-15 3-16 0-13-3-16-7-15ZM0-12 8-6 3-7 0-4-3-7-8-6Z" fill="#F4F8FA" /></g>
      </defs>
      <rect width={CW} height={SH} fill="url(#td-sky)" />
      <path d={`M0 ${SH * 0.62}Q${CW * 0.2} ${SH * 0.5} ${CW * 0.4} ${SH * 0.56}T${CW * 0.75} ${SH * 0.4}T${CW} ${SH * 0.36}V${SH}H0Z`} fill="#8FA5AC" opacity=".5" />
      {g.clouds.map((c, i) => c.o > 0.04 && <ellipse key={i} cx={c.x.toFixed(0)} cy={c.y.toFixed(0)} rx={(c.r * 1.35).toFixed(0)} ry={(c.r * 0.72).toFixed(0)} fill={c.dark ? '#76848C' : '#87959C'} opacity={c.o.toFixed(2)} />)}
      <path d={g.full} fill="url(#td-gnd)" />
      <path d={g.full} fill="url(#td-snow)" clipPath="url(#td-half)" opacity=".5" /><path d={g.full} fill="url(#td-snow)" clipPath="url(#td-full)" />
      <path d={g.top} fill="none" stroke="#C9AE7C" strokeWidth="7" strokeLinejoin="round" />
      {g.trees.map((t) => <use key={t.x} href={t.snow ? '#td-treew' : '#td-tree'} transform={`translate(${t.x.toFixed(1)} ${t.y.toFixed(1)}) scale(${t.k.toFixed(2)})`} />)}
      {g.rain && <path d={g.rain} stroke="#fff" strokeWidth="1.5" opacity=".65" fill="none" />}
      {g.snow && <path d={g.snow} stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity=".9" fill="none" />}
      {g.line && <path d={g.line} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="2 7" strokeLinecap="round" />}
      <rect width={CW} height={SH} fill="url(#td-night)" />
      {g.label && <text x={lx} y={Math.max(20, ly)} className="td-on">Schneefallgrenze {height(g.label.m)}</text>}
      {breaks.map((b) => <g key={b.x} transform={`translate(${Math.max(20, Math.min(CW - 20, b.x)).toFixed(1)} ${b.y.toFixed(1)})`}><path d="M0 16V34" stroke="#fff" strokeWidth="2.5" /><circle r="16" fill="#143C2E" stroke="#fff" strokeWidth="2.5" /><path d={PAUSE_PATH} transform="scale(.8) translate(-12 -11)" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></g>)}
      {ele.known && <><text x="10" y={SH - 10} className="td-on">{height(ele.at(0))}</text><text x={CW - 10} y={SH - 10} textAnchor="end" className="td-on">{height(ele.at(1))}</text></>}
      <g ref={walker} className="td-walker"><circle r="19" fill="#F2C21B" stroke="#fff" strokeWidth="3.5" /><path d={mePath(bike)} transform="scale(1.08) translate(-12.5 -12.5)" fill="none" stroke="#1d2a28" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></g>
    </svg>
  );
});

const TempLane = memo(function TempLane({ steps, map, CW, X }: LaneProps) {
  const h = LANE.t, v = steps.flatMap((s) => [s.temp, s.feel]).filter((x): x is number => x != null);
  if (!v.length) return <Empty CW={CW} h={h} />;
  const lo = Math.min(...v) - 1, hi = Math.max(lo + 8, ...v.map((x) => x + 1)), y = (x: number) => h - 12 - ((x - lo) / (hi - lo)) * (h - 28);
  const air = steps.find((s) => s.f > 0.1 && s.temp != null) ?? steps[0], felt = steps.find((s) => s.f > 0.4 && s.feel != null);
  const above = air.feel == null || air.temp == null || air.temp >= air.feel;
  return (
    <svg height={h} viewBox={`0 0 ${CW} ${h}`} aria-hidden="true">
      <Grid map={map} CW={CW} X={X} h={h} />
      {lo < 0 && hi > 0 && <><path d={`M0 ${y(0)}H${CW}`} stroke="#5A5A4E" strokeDasharray="3 5" /><Tag x={CW} y={y(0) - 5} end color="#5A5A4E">0 °C</Tag></>}
      <path d={fillOf(steps, (s) => s.temp, (s) => s.feel, X, y)} fill="#7FB4DF" opacity=".3" />
      <path d={lineOf(steps, (s) => s.temp, X, y)} fill="none" stroke="#B4541F" strokeWidth="3" strokeLinejoin="round" />
      <path d={lineOf(steps, (s) => s.feel, X, y)} fill="none" stroke="#3E73C4" strokeWidth="3" strokeLinejoin="round" />
      {air.temp != null && <Tag x={X(air.at)} y={y(air.temp) + (above ? -9 : 19)} color="#8E3F14">Luft</Tag>}
      {felt && <Tag x={X(felt.at)} y={y(felt.feel!) + (above ? 20 : -9)} color="#2C5AA3">gefühlt</Tag>}
    </svg>
  );
});

const WindLane = memo(function WindLane({ steps, map, CW, X, limit }: LaneProps & { limit: number | null }) {
  const h = LANE.g, base = 104, top: Fn = (s) => s.gust ?? s.wind, v = steps.map(top).filter((x): x is number => x != null);
  if (!v.length) return <Empty CW={CW} h={h} />;
  const max = Math.max(50, Math.max(...v) * 1.12, (limit ?? 0) * 1.12), y = (x: number) => base - (x / max) * (base - 6);
  const near = stepNear(steps), n = CW < 600 ? 13 : 22, dt = map.t1 - map.t0;
  const peak = steps.reduce((a, s) => ((top(s) ?? -1) > (top(a) ?? -1) ? s : a)), mean = steps.find((s) => s.f > 0.55 && s.wind != null && s.gust != null);
  const px = X(peak.at), py = y(top(peak)!) - 5;
  return (
    <svg height={h} viewBox={`0 0 ${CW} ${h}`} aria-hidden="true">
      <defs><linearGradient id="td-gust" gradientUnits="userSpaceOnUse" x1="0" x2={CW} y1="0" y2="0">{Array.from({ length: 41 }, (_, i) => <stop key={i} offset={i / 40} stopColor={rgb(COLOR.wind(top(near(map.t0 + (dt * i) / 40)) ?? 0))} />)}</linearGradient></defs>
      <Grid map={map} CW={CW} X={X} h={h} />
      <path d={fillOf(steps, top, (s) => (top(s) == null ? null : 0), X, y)} fill="url(#td-gust)" />
      <path d={lineOf(steps, (s) => s.wind, X, y)} fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d={`M0 ${base}H${CW}`} stroke="#CFC4A6" />
      {mean && y(mean.wind!) < base - 24 && <text x={Math.min(X(mean.at), CW - 120)} y={y(mean.wind!) + 19} className="td-on is-plain">Wind im Mittel</text>}
      <Tag x={Math.max(4, Math.min(CW - 4, px))} y={Math.max(14, py)} end={px > CW - 90} color="#7A2A17">Böen</Tag>
      {limit != null && <><path d={`M0 ${y(limit)}H${CW}`} stroke="#7A2A17" strokeWidth="2" strokeDasharray="7 5" /><Tag x={4} y={y(limit) < 20 ? y(limit) + 17 : y(limit) - 6} color="#7A2A17">deine Grenze {de(limit)}</Tag></>}
      {Array.from({ length: n }, (_, i) => { const t = map.t0 + ((i + 0.5) / n) * dt, s = near(t), g = top(s); return s.rel == null || g == null ? null : <path key={i} transform={`translate(${X(t).toFixed(1)} 126) rotate(${(270 + s.rel).toFixed(0)})`} d="M0 9V-8M-5.5-2.5 0-8.5 5.5-2.5" fill="none" stroke={rgb(COLOR.wind(g))} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />; })}
    </svg>
  );
});

const RainLane = memo(function RainLane({ steps, map, CW, X }: LaneProps) {
  const h = LANE.r, v = steps.map((s) => s.rain).filter((x): x is number => x != null), wet = steps.some((s) => (s.rain ?? 0) >= TOUR_WET_MMH);
  if (!v.length) return <Empty CW={CW} h={h} />;
  const near = stepNear(steps), n = Math.max(20, Math.min(60, Math.round(CW / 13))), max = Math.max(0.6, Math.max(...v) * 1.1), bw = CW / n, dt = map.t1 - map.t0;
  const chance = Math.max(0, ...steps.map((s) => s.w?.fusion?.precipChance ?? 0));
  const tag = (snow: boolean) => steps.find((s) => (s.rain ?? 0) >= TOUR_WET_MMH && s.snow === snow);
  const r = tag(false), sn = tag(true), sx = sn ? X(sn.at) : 0, rx = r ? X(r.at) : 0;
  return (
    <svg height={h} viewBox={`0 0 ${CW} ${h}`} aria-hidden="true">
      <Grid map={map} CW={CW} X={X} h={h} />
      {Array.from({ length: n }, (_, i) => {
        const s = near(map.t0 + ((i + 0.5) / n) * dt);
        if (s.rain == null || s.rain < TOUR_WET_MMH) return null;
        const bh = Math.max(4, (s.rain / max) * 50), x = i * bw + 1, b = bw - 2;
        return <path key={i} d={`M${x.toFixed(1)} 66V${(69 - bh).toFixed(1)}q0-3 3-3h${(b - 6).toFixed(1)}q3 0 3 3V66Z`} fill={s.snow ? '#8B9BD0' : '#2F7FC1'} />;
      })}
      <path d={`M0 66H${CW}`} stroke="#CFC4A6" />
      {!wet && <Tag x={8} y={44} color="#5A5A4E">{v.length === steps.length ? (chance >= 0.3 ? `Trocken vorhergesagt, Chance auf Regen bis ${de(chance * 100)} %` : 'Es bleibt trocken') : 'Trocken, wo es eine Vorhersage gibt'}</Tag>}
      {r && (!sn || Math.abs(rx - sx) > 64) && <Tag x={Math.min(rx + 4, CW - 54)} y={12} color="#1F5F97">Regen</Tag>}
      {sn && <Tag x={Math.min(sx + 4, CW - 62)} y={12} color="#4D5EA0">Schnee</Tag>}
    </svg>
  );
});

const CloudLane = memo(function CloudLane({ steps, map, CW, X }: LaneProps) {
  const near = stepNear(steps), n = 60, dt = map.t1 - map.t0;
  const levels: Array<[string, Fn]> = [['hoch', (s) => s.w?.fusion?.cloudHighPct ?? null], ['mittel', (s) => s.w?.fusion?.cloudMidPct ?? null], ['tief', (s) => s.w?.fusion?.cloudLowPct ?? null]];
  const rows = steps.some((s) => levels.some(([, f]) => f(s) != null)) ? levels : steps.some((s) => s.cloud != null) ? [['alle zusammen', (s: LiveStep) => s.cloud] as [string, Fn]] : [];
  const h = rows.length === 1 ? 34 : LANE.c;
  if (!rows.length) return <Empty CW={CW} h={h} />;
  return (
    <svg height={h} viewBox={`0 0 ${CW} ${h}`} aria-hidden="true">
      {rows.map(([name, f], k) => (
        <g key={name} transform={`translate(0 ${6 + k * 22})`}>
          <rect width={CW} height="19" fill="#E9EDEA" />
          {Array.from({ length: n }, (_, i) => { const v = f(near(map.t0 + ((i + 0.5) / n) * dt)); return v == null || v < 2 ? null : <rect key={i} x={X(map.t0 + (dt * i) / n).toFixed(1)} width={(CW / n + 0.6).toFixed(1)} height="19" fill="#6F8089" opacity={(v / 100).toFixed(2)} />; })}
          <text x="7" y="15" style={{ fontSize: 14.5, fontWeight: 600, fill: '#23302F', paintOrder: 'stroke', stroke: '#ffffffb0', strokeWidth: 3 }}>{name}</text>
        </g>
      ))}
    </svg>
  );
});

const BatteryLane = memo(function BatteryLane({ steps, ebike, map, CW, X }: LaneProps & { ebike: EbikeResult }) {
  const h = LANE.a, y = (v: number) => h - 6 - v * (h - 16), soc: Fn = (s) => Math.max(0, batterySocAtDist(ebike, s.dist));
  return (
    <svg height={h} viewBox={`0 0 ${CW} ${h}`} aria-hidden="true">
      <Grid map={map} CW={CW} X={X} h={h} />
      <path d={fillOf(steps, soc, () => 0, X, y)} fill="#CFE0D0" /><path d={lineOf(steps, soc, X, y)} fill="none" stroke="#1F5A45" strokeWidth="3" />
      <path d={`M0 ${y(0)}H${CW}`} stroke="#CFC4A6" />
    </svg>
  );
});

const Axis = ({ map, CW, X, phone }: Omit<LaneProps, 'steps'> & { phone: boolean }) => (
  <svg height={LANE.x} viewBox={`0 0 ${CW} ${LANE.x}`} aria-hidden="true">
    {hourTicks(map.t0, map.t1, CW, phone ? 58 : 66).map((t) => { const x = X(t); return <text key={t} x={x} y="21" textAnchor={x < 24 ? 'start' : x > CW - 24 ? 'end' : 'middle'}>{hm(t)}</text>; })}
  </svg>
);
const Empty = ({ CW, h }: { CW: number; h: number }) => <svg height={h} viewBox={`0 0 ${CW} ${h}`} aria-hidden="true"><Tag x={8} y={h / 2 + 5} color="#5A5A4E">keine Daten</Tag></svg>;

/* ============================ the run of the day ============================ */

const Run = memo(function Run({ moments, at, onGo }: { moments: Moment[]; at: number; onGo: (f: number) => void }) {
  let on = 0;
  moments.forEach((m, i) => { if (m.at <= at + 30_000) on = i; });
  return (
    <section>
      <h2>Ablauf</h2>
      <ol className="td-run">
        {moments.map((m, i) => (
          <li key={`${m.at}${m.title}`}><button type="button" className={i === on ? 'is-on' : undefined} aria-current={i === on ? 'step' : undefined} onClick={() => onGo(m.f)}>
            <time>{hm(m.at)}</time><i className={`tl-hz${m.level == null ? '' : m.level === 0 ? ' ok' : ` l${m.level}`}`}>{ICON[m.icon]}</i><span>{nb(m.title)}<small>{nb(m.text)}</small></span>
          </button></li>
        ))}
      </ol>
    </section>
  );
});

/* ============================ own limits ============================ */

const LIMIT_NAME: Record<LimitId, string> = { gust: 'Böen bis', wind: 'Wind im Mittel bis', rain: 'Regen und Schnee bis', apparent: 'Gefühlt nicht unter', warn: 'Amtliche Warnung bis' };
const limitText = (id: LimitId, v: number) => (id === 'warn' ? (v === 0 ? 'keine' : `Stufe ${v}`) : id === 'rain' ? `${de(v, 1)} mm/h` : id === 'apparent' ? `${de(v)} °C` : `${de(v)} km/h`);
function limitSay(id: LimitId, c: LimitCheck): string {
  const miss = c.missingMin >= 5 ? `Für ${durText(c.missingMin * 60)} fehlen Daten.` : '';
  if (!c.first) return c.spans.every((x) => x.state === 'none') ? 'keine Daten' : miss ? `Sonst bleibt es in deiner Grenze. ${miss}` : 'Bleibt auf der ganzen Tour in deiner Grenze';
  const word = id === 'apparent' ? 'kälter' : 'darüber', t = c.overMin < 5 ? 'Weniger als 5 min' : durText(c.overMin * 60);
  return `${t} ${word}, zuerst um ${hm(c.first.at)} Uhr bei Kilometer ${de(c.first.dist / 1000, 1)}.${miss ? ` ${miss}` : ''}`;
}

const Limits = memo(function Limits({ limits, checks, patch, warnKnown, meta, startMs, onStart }: {
  limits: LimitSet; checks: Array<{ d: (typeof LIMITS)[number]; v: number; c: LimitCheck }>; patch: (id: LimitId, v: number | null) => void;
  warnKnown: boolean; meta: EnrichmentMeta; startMs: number; onStart: (ms: number) => void;
}) {
  const off = LIMITS.filter((d) => limits[d.id] == null && (d.id !== 'warn' || warnKnown));
  const search = useMemo(() => {
    const now = Date.now(), e = meta.startWindow.filter((x) => x.complete && (x.offsetMin === 0 || startMs + x.offsetMin * 60_000 >= now)), own = e.find((x) => x.offsetMin === 0);
    if (!e.length || !Object.keys(limits).length) return null;
    if (own && entryPasses(own, limits)) return { text: 'Mit deinem Start bleibt die Tour in deinen Grenzen.', hit: null };
    const hit = goStartSearch(e, limits, startMs);
    return hit ? { text: `Mit Start um ${hm(hit.startMs)} Uhr bleibt die Tour in deinen Grenzen.`, hit } : { text: 'Bis zwei Stunden früher oder später gibt es keinen Start, bei dem die Tour in deinen Grenzen bleibt.', hit: null };
  }, [limits, meta, startMs]);
  return (
    <section className="td-lims">
      <h2>Deine Grenzen</h2>
      <p className="tl-tip">Stell ein, was für dich noch geht. Rot zeigt, wo die Vorhersage darüber hinausgeht.</p>
      {checks.map(({ d, v, c }) => (
        <div key={d.id} className="td-lim">
          <label htmlFor={`td-l-${d.id}`}><span>{LIMIT_NAME[d.id]}</span><b>{nb(limitText(d.id, v))}</b></label>
          <div><input id={`td-l-${d.id}`} type="range" min={d.min} max={d.max} step={d.step} value={v} aria-valuetext={limitText(d.id, v)} onChange={(e) => patch(d.id, Number(e.target.value))} />
            <button type="button" aria-label={`${LIMIT_NAME[d.id]}: Grenze entfernen`} onClick={() => patch(d.id, null)}>×</button></div>
          <svg viewBox="0 0 1000 16" preserveAspectRatio="none" aria-hidden="true">{c.spans.map((x) => x.state !== 'in' && <rect key={x.from} x={x.from * 1000} width={Math.max(3, (x.to - x.from) * 1000)} height="16" fill={x.state === 'over' ? '#C24A26' : '#B9B7AE'} />)}</svg>
          <p>{nb(limitSay(d.id, c))}</p>
        </div>
      ))}
      {off.length > 0 && <div className="td-add">{off.map((d) => <button key={d.id} type="button" onClick={() => patch(d.id, d.id === 'gust' ? 40 : d.id === 'wind' ? 30 : d.id === 'rain' ? 2 : 0)}>{LIMIT_NAME[d.id].replace(/ (bis|nicht unter)$/, '')} dazunehmen</button>)}</div>}
      {search && <p className="td-found" role="status">{nb(search.text)}{limits.warn != null ? ' Warnungen sind bei anderen Startzeiten nicht geprüft.' : ''}{search.hit && <button type="button" className="tl-b is-light" onClick={() => onStart(search.hit!.startMs)}>Um {hm(search.hit.startMs)} Uhr starten</button>}</p>}
    </section>
  );
});

/* ============================ wind ============================ */

const Wind = memo(function Wind({ steps, s }: { steps: LiveStep[]; s: LiveStep }) {
  const r = useMemo(() => roseOf(steps), [steps]);
  const max = Math.max(...r.sectors.map((x) => x.share)) || 1, on = s.rel == null ? -1 : Math.round((((s.rel % 360) + 360) % 360) / 45) % 8, g = s.gust ?? s.wind;
  return (
    <section className="td-sec">
      <h2>Woher der Wind kommt</h2>
      {r.none === 100 ? <p className="tl-tip">Für diese Tour gibt es keine Windrichtung.</p> : (
        <div className="td-rose">
          <svg viewBox="-122 -126 244 252" role="img" aria-label={`Wind von vorn ${r.front} Prozent, von der Seite ${r.side} Prozent, von hinten ${r.back} Prozent des Weges`}>
            <circle r="98" fill="#EFE8D4" />
            {r.sectors.map((x, i) => {
              if (x.share < 0.001) return null;
              const a = ((x.rel - 90) * Math.PI) / 180, R = 34 + Math.sqrt(x.share / max) * 62, p = (q: number, t: number) => `${(Math.cos(a + t) * q).toFixed(1)} ${(Math.sin(a + t) * q).toFixed(1)}`;
              return <path key={x.word} d={`M${p(30, -0.34)}L${p(R, -0.34)}A${R.toFixed(1)} ${R.toFixed(1)} 0 0 1 ${p(R, 0.34)}L${p(30, 0.34)}A30 30 0 0 0 ${p(30, -0.34)}Z`} fill={rgb(COLOR.wind(x.gust ?? 0))} stroke={i === on ? '#143C2E' : 'none'} strokeWidth="4" opacity={i === on ? 1 : 0.72} />;
            })}
            <circle r="25" fill="#fffdf8" /><path d="M0-15 10 12 0 6-10 12Z" fill="#143C2E" />
            <text y="-104" textAnchor="middle">vorn</text><text y="119" textAnchor="middle">hinten</text>
          </svg>
          <div>
            <ul><li><b>{r.front} %</b>von vorn</li><li><b>{r.side} %</b>von der Seite</li><li><b>{r.back} %</b>von hinten</li>{r.none > 0 && <li><b>{r.none} %</b>ohne feste Richtung</li>}</ul>
            <p className="tl-tip">{g == null ? `Um ${hm(s.at)} Uhr keine Daten` : nb(`Um ${hm(s.at)} Uhr ${s.rel == null ? 'ohne feste Richtung' : `von ${fromWord(s.rel)}`}, ${s.gust != null ? 'Böen' : 'Wind'} ${de(g)} km/h`)}</p>
          </div>
        </div>
      )}
    </section>
  );
});

/* ============================ start ============================ */

const Start = memo(function Start({ steps, map, meta, ratings, best, startMs, onStart, mode }: { steps: LiveStep[]; map: TimeMap; meta: EnrichmentMeta; ratings: StartRating[]; best: StartRating | null; startMs: number; onStart: (ms: number) => void; mode: TourMode }) {
  const list = useMemo(() => startOptions({ steps, map, startMs, nowMs: Date.now(), window: meta.startWindow, ratings, best }), [steps, map, startMs, meta, ratings, best]);
  const [pick, setPick] = useState<number | null>(null);
  const own = list.find((o) => o.current)!, sel = list.find((o) => o.startMs === pick) ?? own;
  const sky = useMemo(() => {
    const a = list[0].startMs - 1_800_000, b = list[list.length - 1].endMs + 1_800_000, s = steps[0], last = steps[steps.length - 1], n = 48;
    const stops = Array.from({ length: n + 1 }, (_, i) => { const k = Math.max(0, Math.min(1, (sunAltitudeDeg(new Date(a + ((b - a) * i) / n), s.lat, s.lon) + 4) / 5)); return `${rgb([140 + 106 * k, 155 + 76 * k, 184 - 4 * k])} ${((i / n) * 100).toFixed(1)}%`; });
    const marks: Array<{ t: number; word: string }> = [];
    for (let d = a; d <= b + 86_400_000; d += 86_400_000) for (const [f, word, q] of [[sunriseNear, 'hell', s], [sunsetNear, 'dunkel', last]] as const) { const t = f(d, q.lat, q.lon); if (t != null && t > a && t < b && !marks.some((m) => Math.abs(m.t - t) < 3_600_000)) marks.push({ t, word }); }
    return { a, b, bg: `linear-gradient(90deg,${stops.join(',')})`, marks };
  }, [list, steps]);
  const pc = (t: number) => ((t - sky.a) / (sky.b - sky.a)) * 100;
  const go = mode === 'rad' || mode === 'ebike' ? 'losfahren' : mode === 'lauf' ? 'loslaufen' : 'losgehen';
  return (
    <section className="td-sec">
      <h2>Wann {go}?</h2>
      <div className="td-day">
        <div className="td-sky" style={{ background: sky.bg }} />
        {list.map((o) => (
          <button key={o.startMs} type="button" aria-pressed={o === sel} onClick={() => setPick(o.startMs)}>
            <span><b>{hm(o.startMs)} Uhr</b>{o.current ? ' dein Start ' : best?.startMs === o.startMs ? ' beste Zeit an diesem Tag ' : ''}<small>{nb(wetText(o))}</small><small>{nb(darkText(o))}</small></span>
            <span className="td-trk"><i style={{ left: `${pc(o.startMs)}%`, width: `${pc(o.endMs) - pc(o.startMs)}%` }}>{o.dark.map(([x, y]) => <i key={x} style={{ left: `${x * 100}%`, width: `${(y - x) * 100}%` }} />)}</i></span>
          </button>
        ))}
        <div className="td-hrs">{sky.marks.map((m) => <span key={m.t} style={{ left: `${Math.max(9, Math.min(91, pc(m.t)))}%` }}>{m.word} {hm(m.t)}</span>)}</div>
      </div>
      <div className="td-say" role="status"><p>{nb(startSay(sel, own))}</p>{!sel.current && <button type="button" className="tl-b" onClick={() => onStart(sel.startMs)}>Um {hm(sel.startMs)} Uhr starten</button>}</div>
    </section>
  );
});

/* ============================ every quantity ============================ */

const COLS: ParamGroup[][] = [['Temperatur', 'Wind', 'Regen und Schnee'], ['Himmel', 'Luft und Höhe']];
function Every({ steps, s }: { steps: LiveStep[]; s: LiveStep }) {
  const notes = flagNotes(s.w?.validityFlags ?? []).filter((n) => !/^(Temperatur und Wind|UV-Index)/.test(n)).map((n) => (n.startsWith('Niederschlag aus dem Radar') ? 'Der Regen kommt gerade aus dem Radar.' : n));
  return (
    <section className="td-sec">
      <h2>{nb(`Alle Werte um ${hm(s.at)} Uhr${Number.isFinite(s.ele) ? ` auf ${height(s.ele)}` : ''}`)}</h2>
      <p className="tl-tip">Die kleine Kurve zeigt den Verlauf über die ganze Tour. Hell hinterlegt ist der Bereich, in dem der Wert in 8 von 10 Fällen liegt.</p>
      {notes.map((n) => <p key={n} className="tl-tip">{n}</p>)}
      <div className="td-all">
        {COLS.map((c) => <div key={c[0]}>{c.map((g) => (
          <div key={g}><h3>{g}</h3><ul>
            {PARAMS.filter((q) => q.group === g).map((q) => {
              const t = q.text(s), conf = q.conf && t != null ? confidenceWord(s.w?.confidence[q.conf]) : null;
              return (
                <li key={q.id} className={q.num ? undefined : 'is-text'}>
                  <span>{q.label}<small>{nb([bandText(q, s), t == null ? null : q.sub?.(s), conf ? `Verlässlichkeit ${conf}` : null].filter(Boolean).join(', '))}</small></span>
                  {q.num && <Spark q={q} steps={steps} at={s.f} />}
                  <b className={t == null ? 'is-none' : undefined}>{nb(t ?? 'keine Daten')}</b>
                </li>
              );
            })}
          </ul></div>
        ))}</div>)}
      </div>
    </section>
  );
}

/* ============================ take along ============================ */

function saveFile(data: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const NS = 'http://www.w3.org/2000/svg';
/** All lanes below each other in one drawing, for the picture to save. */
function wholeChart(box: HTMLElement): SVGSVGElement {
  const out = document.createElementNS(NS, 'svg'), w = 1000, gap = 34;
  let y = 0;
  for (const lane of box.querySelectorAll('.td-lane')) {
    const svg = lane.querySelector('svg'), title = lane.querySelector('h3')?.textContent;
    if (!svg) continue;
    if (title) { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', '0'); t.setAttribute('y', String(y + 23)); t.setAttribute('style', 'font-size:18px;font-weight:600;fill:#23302F'); t.textContent = title; out.append(t); y += gap; }
    const c = svg.cloneNode(true) as SVGSVGElement, vb = svg.viewBox.baseVal, h = (vb.height * w) / vb.width;
    c.querySelector('.td-walker')?.remove();
    c.setAttribute('x', '0'); c.setAttribute('y', String(y)); c.setAttribute('width', String(w)); c.setAttribute('height', String(h));
    out.append(c); y += h + 6;
  }
  out.setAttribute('viewBox', `0 0 ${w} ${Math.ceil(y)}`);
  out.setAttribute('class', 'td-export');
  box.append(out);
  return out;
}

function Take(p: TourDetailProps & { map: TimeMap; moments: Moment[]; checks: Array<{ d: (typeof LIMITS)[number]; v: number; c: LimitCheck }>; chart: { current: HTMLDivElement | null } }) {
  const [note, setNote] = useState('');
  const say = (t: string) => { setNote(t); window.setTimeout(() => setNote((v) => (v === t ? '' : v)), 4000); };
  const { map, track, timing } = p, stand = `Vorhersage von ${tourStand(p.meta).text.startsWith('buscosun') ? tourStand(p.meta).text : 'buscosun'}`, first = track.points[0], file = fileName(p.tourName);
  const day = `${dayName(p.startMs, Date.now())}, ${new Date(p.startMs).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const text = () => tourText({
    name: p.tourName, day, map, km: track.meta.totalDistanceM / 1000, upM: track.meta.elevationAvailable ? track.meta.ascentM : null, sentence: p.sentence, moments: p.moments, stand,
    limits: p.checks.map(({ d, v, c }) => `${LIMIT_NAME[d.id]} ${limitText(d.id, v)}: ${limitSay(d.id, c)}`),
  });
  const picture = async () => {
    if (!p.chart.current) return;
    const svg = wholeChart(p.chart.current);
    try {
      await exportSvgAsPng(svg, { filename: `${file}.png`, background: '#F7F2E6', title: p.tourName, subtitle: `${day}, ${hm(map.t0)} bis ${hm(map.t1)} Uhr`, source: stand });
      say('Bild gespeichert');
    } catch { say('Das Bild konnte nicht erstellt werden'); } finally { svg.remove(); }
  };
  return (
    <section className="td-sec td-take">
      <h2>Mitnehmen und teilen</h2>
      <div className="td-act">
        <button type="button" className="tl-b" onClick={() => { saveFile(icsOf({ title: p.tourName, startMs: p.startMs, endMs: timing.arrivalMs, text: text(), lat: first.lat, lon: first.lon, stampMs: Date.now() }), 'text/calendar;charset=utf-8', `${file}.ics`); say('Termin gespeichert. Öffne die Datei, um ihn in deinen Kalender zu übernehmen.'); }}>In den Kalender</button>
        <button type="button" className="tl-b is-light" onClick={() => { saveFile(gpxOf(p.tourName, track.points), 'application/gpx+xml', `${file}.gpx`); say('Strecke gespeichert'); }}>Strecke als GPX</button>
        <button type="button" className="tl-b is-light" onClick={p.onShare}>{p.shareDone ? 'In die Zwischenablage kopiert' : 'Teilen'}</button>
        <button type="button" className="tl-b is-light" onClick={() => { void picture(); }}>Als Bild</button>
        <button type="button" className="tl-b is-light" onClick={() => { navigator.clipboard.writeText(text()).then(() => say('Text kopiert'), () => say('Der Text konnte nicht kopiert werden')); }}>Als Text kopieren</button>
        <button type="button" className="tl-b is-light" onClick={() => window.print()}>Drucken</button>
      </div>
      <p className="td-note" role="status">{note}</p>
      <Source meta={p.meta} savedMs={p.savedMs} drawn="im Bild" />
    </section>
  );
}
