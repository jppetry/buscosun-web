/**
 * Airport weather — small drawings: weather icons, wind arrow, compass, runway with wind, tiles, and the two charts (values over time,
 * values over height). Everything is drawn from values that are there; a missing value is said in words by the tile.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PLANE } from './apMap';
import type { Ap } from './apModel';
import type { FcHour } from './apData';
import { clamp, clock, dayWord, hourOf, kmh, LV_COLOR, lv, nf, r10, RAD, skyOf, split, sunHeight, uv, type Lv, type Now, type Rwy } from './apWeather';

const BLUE = '#3F82C8', INK = '#2C2A26', SOFT = '#5C5447', MOON = '#6C7FA8', SUN = '#EBA21C';
export const RAIN = '#3F82C8', SNOW = '#9673D7';
const S = ({ d, c, w = 2.3 }: { d: string; c: string; w?: number }) => <path d={d} stroke={c} strokeWidth={w} strokeLinecap="round" fill="none" />;
export const Cloud = ({ c }: { c: string }) => <path d="M9.5 21.5h14a5 5 0 0 0 .6-9.96A7.2 7.2 0 0 0 10.3 10.2 5.7 5.7 0 0 0 9.5 21.5z" fill={c} />;
export const SunMoon = ({ night, c = MOON }: { night: boolean; c?: string }) => (night ? <path d="M21.5 20.5A10 10 0 0 1 12.5 6.2 10.5 10.5 0 1 0 25.8 19.3a10 10 0 0 1-4.3 1.2z" fill={c} />
  : <><circle cx="16" cy="16" r="6.5" fill={SUN} /><S c={SUN} d="M16 3.5v3M16 25.5v3M3.5 16h3M25.5 16h3M7.2 7.2l2.1 2.1M22.7 22.7l2.1 2.1M24.8 7.2l-2.1 2.1M9.3 22.7l-2.1 2.1" /></>);
const WORD = { ts: 'Gewitter', sn: 'Schnee', ra: 'Regen', dz: 'Nieselregen', fg: 'Nebel', cl: 'bewölkt', pc: 'wolkig', ok: 'klar' } as const;
export type WxIn = Pick<Now, 'wx' | 'cl' | 'blind' | 'vis' | 'night'>;
export function Wx({ m }: { m: WxIn }) {
  const k = skyOf(m), G = '#8494A6', s = <SunMoon night={m.night} />;
  return <svg viewBox="0 0 32 32" role="img" aria-label={WORD[k]}>{k === 'ok' ? s : k === 'pc' ? <><g transform="translate(8 -1) scale(.72)">{s}</g><g transform="translate(-2 6) scale(.95)"><Cloud c={G} /></g></> : k === 'cl' ? <g transform="translate(-.5 1)"><Cloud c={G} /></g> : k === 'fg' ? <S c={G} w={2.8} d="M5 10h17M9 15.5h18M5 21h16M12 26h14" />
    : <><g transform="translate(0 -4)"><Cloud c="#6F8093" /></g>{k === 'ts' ? <path d="M17 17.5l-5 7h4l-1.5 5.5 6-8h-4l2-4.5z" fill={SUN} /> : k === 'sn' ? [[10, 23], [16.5, 27], [23, 23]].map(([x, y]) => <S key={x} c={BLUE} w={1.5} d={`M${x} ${y - 2.5}v5M${x - 2.2} ${y - 1.2}l4.4 2.4M${x + 2.2} ${y - 1.2}l-4.4 2.4`} />) : <S c="#2F6FB5" d={k === 'dz' ? 'M11 21.5l-.7 2M17 24l-.7 2M23 21.5l-.7 2' : 'M11.5 21l-2 5.5M17.500 21l-2 5.5M23.5 21l-2 5.5'} />}</>}</svg>;
}
/** Weather icon of a forecast hour or day. */
export const fcWx = (rr: number | null, snow: number, n: number | null, night: boolean): WxIn => ({ wx: (rr ?? 0) >= 0.15 ? [snow > 0.5 ? 'SN' : 'RA'] : [], cl: (n ?? 0) > 70 ? [['OVC', 3000]] : (n ?? 0) > 25 ? [['SCT', 3000]] : [], blind: false, vis: null, night });
export const HourWx = ({ h, a }: { h: FcHour; a: Ap }) => <Wx m={fcWx(h.rr, h.snow, h.n, sunHeight(a.la, a.lo, h.at) < -1)} />;
const arrowPath = 'M12 2.5l6.5 8h-4.2v11h-4.6v-11H5.5z';
/** Points to where the wind blows, north up. */
const ArrowIn = ({ dd, c }: { dd: number | null; c: string }) => (dd == null ? <path d="M4 9h11a3 3 0 1 0-3-3M4 14h14a3 3 0 1 1-3 3" stroke={c} strokeWidth="2.2" fill="none" strokeLinecap="round" /> : <path transform={`rotate(${dd + 180} 12 12)`} d={arrowPath} fill={c} />);
export const Arrow = ({ dd, c = 'currentColor' }: { dd: number | null; c?: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><ArrowIn dd={dd} c={c} /></svg>;
export const Plane = () => <svg viewBox="-12 -12 24 24" aria-hidden="true"><path transform="rotate(45)" d={PLANE} fill="currentColor" /></svg>;
export const Plate = ({ a }: { a: Ap }) => <span className="ap-pl" data-l={a.v.l}>{a.p.iata}</span>;
export const FlightIcon = ({ k }: { k: 'L' | 'S' }) => <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill={k === 'L' ? '#3A3833' : '#2F6FB5'} /><path fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d={k === 'L' ? 'M8 11l15 6M18.5 18.5l5-1.3-2.8-4.2M9 22.5h14' : 'M8 18l15-7M17.5 9.5l5.5 1.3-2.2 4.7M9 22.5h14'} /></svg>;
const Dial = ({ dd }: { dd: number | null }) => <><circle cx="31" cy="31" r="28" fill="#fff" stroke="#D9CEB0" strokeWidth="2" /><g fontSize="11" fontWeight="700" fill="#7A6340" textAnchor="middle"><text x="31" y="14">N</text><text x="31" y="56">S</text><text x="53" y="35">O</text><text x="9" y="35">W</text></g>{dd == null ? <circle cx="31" cy="31" r="6" fill="#2F6FB5" /> : <path transform={`rotate(${dd + 180} 31 31)`} d="M31 12l8 11h-5v23h-6V23h-5z" fill="#2F6FB5" />}</>;
export const Compass = ({ dd }: { dd: number | null }) => <svg viewBox="0 0 62 62" aria-hidden="true"><Dial dd={dd} /></svg>;
/** The runways of an airport as lines above its small aerial picture (north up, same middle and width as the picture). */
export function MiniRunways({ a }: { a: Ap }) {
  const xs = a.ends.map((e) => e.x), ys = a.ends.map((e) => e.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, t = (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2) * 1.16 + 120;
  return <svg viewBox={`${cx - t} ${-cy - t} ${2 * t} ${2 * t}`} aria-hidden="true">{a.v.runways.map((b) => { const p = { x1: b.x, y1: -b.y, x2: b.x + b.ux * b.len, y2: -(b.y + b.uy * b.len) }; return <g key={b.i}><line {...p} stroke="#fff" strokeWidth={t * 0.13} /><line {...p} stroke={LV_COLOR[b.lv]} strokeWidth={t * 0.08} /></g>; })}</svg>;
}
/** One runway lying flat, flight direction to the right, with the wind hitting it. */
export function RunwayArt({ b, m }: { b: Rwy; m: Now }) {
  const g = m.g ?? m.ff ?? 0, w = split(uv(m.dd, g), b.hd), s = Math.hypot(w.h, w.x), c = LV_COLOR[b.lv]; let p: ReactNode = null;
  if (s >= 1) {
    const ux = -w.h / s, uy = -w.x / s, l = clamp(14 + g * 0.7, 16, Math.abs(uy) > 0.45 ? 31 / Math.abs(uy) : 64), X = 150 - ux * 3, Y = 29 - uy * 3, d = `M${X - ux * l} ${Y - uy * l}L${X - ux * 9} ${Y - uy * 9}`, h = { d: 'M0 0L-13 -7.5V7.5z', transform: `translate(${X} ${Y}) rotate(${Math.atan2(uy, ux) / RAD})` };
    p = <><path d={d} stroke="#fff" strokeWidth="9.5" /><path {...h} fill="#fff" stroke="#fff" strokeWidth="4" /><path d={d} stroke={c} strokeWidth="5.5" /><path {...h} fill={c} /></>;
  }
  return <svg viewBox="0 -4 300 66" aria-hidden="true"><rect x="4" y="17" width="292" height="24" rx="2" fill="#6B6963" /><path d="M66 29H236" stroke="#fff" strokeWidth="2" strokeDasharray="13 10" /><path d="M10 20.5h10M10 24.9h10M10 29.3h10M10 33.7h10M10 37.5h10M280 20.5h10M280 24.9h10M280 29.3h10M280 33.7h10M280 37.5h10" stroke="#fff" strokeWidth="2" /><g fill="#fff" fontWeight="700" fontSize="15"><text x="26" y="35">{b.n}</text><text x="274" y="35" textAnchor="end">{b.o}</text></g>{p}</svg>;
}

// --- tiles -------------------------------------------------------------------------------------------------------------------
export const G = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 150 62" preserveAspectRatio="xMinYMid meet" aria-hidden="true">{children}</svg>;
export const Bar = ({ f, c, children }: { f: number; c: string; children?: ReactNode }) => <G><rect y="27" width="150" height="11" rx="5.5" fill="#E0D6BE" /><rect y="27" width={clamp(f, 0.04, 1) * 150} height="11" rx="5.5" fill={c} />{children}</G>;
export function Gauge({ f }: { f: number }) { const w = clamp(f, 0, 1) * Math.PI; return <G><path d="M12 54A50 50 0 0 1 112 54" fill="none" stroke="#E0D6BE" strokeWidth="10" strokeLinecap="round" /><path d={`M62 54L${62 - Math.cos(w) * 38} ${54 - Math.sin(w) * 38}`} stroke={INK} strokeWidth="4" strokeLinecap="round" /><circle cx="62" cy="54" r="6" fill={INK} /></G>; }
/** A tile with one value: `l` level colours the dot before the word. */
export function Tile({ s = 's3', n, v, l, w, x, g }: { s?: string; n: string; v: ReactNode; l?: Lv | null; w?: ReactNode; x?: ReactNode; g?: ReactNode }) {
  return <section className={`ap-t ${s}`} data-l={l ?? undefined}><h3>{n}</h3>{g}<strong>{v}</strong>{w ? <u className={l == null ? 'is-plain' : undefined}>{w}</u> : null}{x ? <small>{x}</small> : null}</section>;
}
export const Box = ({ s, n, p, children }: { s: string; n: string; p?: ReactNode; children: ReactNode }) => <section className={`ap-t ${s}`}><h3>{n}</h3>{p ? <p>{p}</p> : null}{children}</section>;

/** Width of an element, 0 before it is laid out. */
export function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null), [w, set] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const o = new ResizeObserver(() => set(Math.floor(el.clientWidth))); o.observe(el); return () => o.disconnect(); }, []);
  return [ref, w];
}
export interface Panel { n: string; v: Array<number | null>; lo?: Array<number | null>; hi?: Array<number | null>; v2?: Array<number | null>; c?: string; bars?: boolean; f?: (v: number, i: number) => string; min?: number; max?: number; st?: number; h?: number; t: (i: number) => string }
/** Values over time, one field above the other, with one pointer that reads them all. Nights are shaded. */
export function TimeChart({ a, T, P, every, now }: { a: Ap; T: number[]; P: Panel[]; every: number; now: number }) {
  const [ref, W] = useWidth(), [i, pick] = useState<number | null>(null), L = 42, R = 8, n = T.length, cw = (W - L - R) / n, x = (k: number) => L + (k + 0.5) * cw, step = W < 560 ? every * 2 : every; let y = 6;
  const body = W < 50 ? [] : P.map((p) => {
    const h = p.h ?? 104, V = [...p.v, ...(p.v2 ?? []), ...(p.lo ?? []), ...(p.hi ?? [])].filter((v): v is number => v != null), st = p.st ?? 5; if (!V.length) return null;
    const lo = p.min ?? Math.floor(Math.min(...V) / 5) * 5; let hi = Math.max(p.max ?? -1e9, Math.ceil((Math.max(...V) - 0.01) / st) * st); if (hi <= lo) hi = lo + 5; if (st >= 5 && (hi - lo) % 2) hi += st;
    const y0 = y + 26, Y = (v: number) => y0 + h - ((v - lo) / (hi - lo)) * h, top = y; y = y0 + h + 12;
    const way = (v: Array<number | null>) => { let d = '', on = false; v.forEach((q, k) => { if (q == null) { on = false; return; } d += `${on ? 'L' : 'M'}${x(k).toFixed(1)} ${Y(q).toFixed(1)}`; on = true; }); return d; }, K = p.lo && p.hi ? p.lo.flatMap((v, k) => (v == null || p.hi![k] == null ? [] : [k])) : [], bw = Math.max(2, cw - 2);
    return <g key={p.n}><text x="0" y={top + 15} fontSize="16" fontWeight="600" fill={INK}>{p.n}</text>{[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><path d={`M${L} ${Y(v)}H${W - R}`} stroke="#DDD2B8" /><text x={L - 7} y={Y(v) + 5} textAnchor="end" fontSize="14" fill={SOFT}>{nf(v, hi - lo < 3 ? 1 : 0)}</text></g>)}
      {p.bars ? p.v.map((v, k) => { if (v == null || v <= lo) return null; const hh = Math.max(1.5, ((Math.min(v, hi) - lo) / (hi - lo)) * h); return <rect key={k} x={x(k) - bw / 2} y={y0 + h - hh} width={bw} height={hh} rx={Math.min(3, bw / 3)} fill={p.f ? p.f(v, k) : p.c} />; }) : <>{K.length > 1 && <path d={`M${K.map((k) => `${x(k)} ${Y(p.hi![k]!)}`).join('L')}L${[...K].reverse().map((k) => `${x(k)} ${Y(p.lo![k]!)}`).join('L')}Z`} fill={p.c} opacity=".18" />}<path d={way(p.v)} fill="none" stroke={p.c} strokeWidth="2.5" strokeLinejoin="round" /></>}
      {p.v2 && <path d={way(p.v2)} fill="none" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />}</g>;
  });
  const end = y - 6, tip = i != null && i < n ? i : null, right = tip != null && x(tip) > W / 2;
  return <div className="ap-chart" ref={ref}>{W >= 50 && <svg width={W} height={y + 18} role="img" aria-label={`${P.map((p) => p.n).join(', ')} im Zeitverlauf`} onPointerMove={(e) => pick(clamp(Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - L) / cw), 0, n - 1))} onPointerDown={(e) => pick(clamp(Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - L) / cw), 0, n - 1))} onPointerLeave={() => pick(null)}>
    {T.map((t, k) => (sunHeight(a.la, a.lo, t) < -0.8 ? <rect key={t} x={L + k * cw} y="6" width={cw + 0.5} height={Math.max(0, end - 6)} fill="#3A4B69" opacity=".07" /> : null))}{body}
    {T.map((t, k) => { const s = hourOf(t); return s % step === 0 && new Date(t).getUTCMinutes() < 30 && (k === 0 || hourOf(T[k - 1]) !== s) ? <text key={t} x={clamp(x(k), L + 12, W - 22)} y={y + 12} textAnchor="middle" fontSize="14" fill={SOFT}>{s === 0 ? dayWord(t, now) : s}</text> : null; })}
    {tip != null && <path d={`M${x(tip)} 6V${end}`} stroke={INK} strokeWidth="1.5" />}</svg>}
    {tip != null && <div className="ap-tip" style={right ? { right: W - x(tip) + 12 } : { left: x(tip) + 12 }}><b>{dayWord(T[tip], now)}, {clock(T[tip])}</b>{P.map((p) => p.t(tip)).filter(Boolean).map((t) => <span key={t}>{t}</span>)}</div>}</div>;
}
export interface Line { n: string; c: string; p: Array<[number, number]>; dots?: boolean; w?: number }
/** Values over height above the airport. */
export function HeightChart({ R, a, b, vs, hm, hs, u, H = 400, label }: { R: Line[]; a: number; b: number; vs: number; hm: number; hs: number; u: string; H?: number; label: string }) {
  const [ref, W] = useWidth(), x0 = 56, x1 = W - 14, y0 = 12, y1 = H - 34, X = (v: number) => x0 + ((v - a) / (b - a)) * (x1 - x0), Y = (h: number) => y1 - (h / hm) * (y1 - y0), hh: number[] = [], vv: number[] = [];
  for (let h = 0; h <= hm; h += hs) hh.push(h); for (let v = a; v <= b; v += vs) vv.push(v);
  return <div className="ap-chart" ref={ref}>{W > 80 && <svg width={W} height={H} role="img" aria-label={label}>{hh.map((h) => <g key={h}><path d={`M${x0} ${Y(h)}H${x1}`} stroke="#DDD2B8" /><text x={x0 - 8} y={Y(h) + 5} textAnchor="end" fontSize="14" fill={SOFT}>{h ? nf(h) : 'Boden'}</text></g>)}
    {vv.map((v) => { const zero = v === 0 && a < 0; return <g key={v}><path d={`M${X(v)} ${y0}V${y1}`} stroke={zero ? BLUE : '#E6DDC7'} strokeWidth={zero ? 2 : 1} strokeDasharray={zero ? '6 5' : undefined} /><text x={X(v)} y={H - 12} textAnchor="middle" fontSize="14" fill={SOFT}>{nf(v)}{u === '°' ? u : ''}</text></g>; })}
    {R.map((r) => { const P = r.p.filter((q) => q[1] >= 0 && q[1] <= hm && q[0] >= a); return P.length ? <g key={r.n}><path d={`M${P.map((q) => `${X(clamp(q[0], a, b)).toFixed(1)} ${Y(q[1]).toFixed(1)}`).join('L')}`} fill="none" stroke={r.c} strokeWidth={r.w ?? 2.5} strokeLinejoin="round" />{r.dots && P.map((q) => <circle key={q[1]} cx={X(clamp(q[0], a, b))} cy={Y(q[1])} r="5.5" fill={r.c} stroke="#FAF6EA" strokeWidth="2"><title>{`${nf(q[1])} m: ${nf(q[0])}${u}`}</title></circle>)}</g> : null; })}</svg>}
    <div className="ap-key">{R.filter((r) => r.p.length).map((r) => <span key={r.n}><i style={{ background: r.c, height: 4, verticalAlign: 4 }} />{r.n}</span>)}<span>Höhe in m</span></div></div>;
}

const COVER: Record<string, string> = { FEW: 'einzelne Wolken', SCT: 'aufgelockert', BKN: 'fast geschlossen', OVC: 'geschlossen', VV: 'Nebel' };
/** The sky above the airport: cloud layers and wind by height up to 3 km. */
export function SkyArt({ a }: { a: Ap }) {
  const [ref, W] = useWidth(), m = a.now, H = 440, GR = 398, y = (h: number) => GR - Math.pow(clamp(h, 0, 3200) / 3200, 0.56) * (GR - 18), n = m.night, dull = m.base != null || m.blind, x0 = 54, xw = W < 480 ? W - 142 : W - 186, x1 = xw - 10, ink = n ? '#fff' : INK, [c0, c1] = n ? ['#16233C', '#3A4B69'] : dull ? ['#8FA3B4', '#D5DCDD'] : ['#4F93C9', '#DCE9EC'];
  const C = m.cl.filter((c) => c[1] < 3200), wet = m.wx.some((w) => /RA|DZ|SN|SG/.test(w)), sn = m.wx.some((w) => /SN|SG/.test(w)), from = y(m.base ?? C[0]?.[1] ?? 1500), stack: Array<[number, number | null, number]> = []; let last = 1e9;
  for (const w of [[0, m.dd, m.ff], ...(a.wind ?? []).filter((q) => q[0] > 60 && q[0] < 3100).map((q) => [q[0], q[1], q[2]])] as Array<[number, number | null, number | null]>) { const Y = w[0] ? y(w[0]) : GR + 4; if (w[2] == null || last - Y < 32) continue; last = Y; stack.push([Y, w[1], w[2]]); }
  return <div className="ap-chart" ref={ref}>{W > 200 && <svg width={W} height={H} role="img" aria-label="Wolken und Wind nach Höhe"><defs><linearGradient id="ap-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c0} /><stop offset="1" stopColor={c1} /></linearGradient></defs><rect width={W} height={H} rx="14" fill="url(#ap-sky)" />
    {[250, 500, 1000, 2000, 3000].map((h) => <g key={h} fill={ink}><path d={`M${x0} ${y(h)}H${W}`} stroke={ink} opacity=".16" /><text x={x0 - 7} y={y(h) + 5} textAnchor="end" fontSize="15">{nf(h)}</text></g>)}
    {wet && Array.from({ length: 46 }, (_, i) => { const X = x0 + 8 + (((i * 61.8) % 100) / 100) * (x1 - x0 - 10), Y = from + 6 + (((i * 37.3) % 100) / 100) * (GR - from - 22); return sn ? <circle key={i} cx={X} cy={Y} r="2.3" fill="#fff" /> : <path key={i} d={`M${X} ${Y}l-3 11`} stroke={n ? '#A9C4E6' : '#3A6FA8'} strokeWidth="1.7" strokeLinecap="round" opacity=".75" />; })}
    {m.blind && <><rect x="0" y={y(700)} width={W} height={GR - y(700)} fill="#fff" opacity=".55" /><text x={x0 + 12} y={y(350)} fontSize="17" fontWeight="600" fill={INK}>Himmel nicht erkennbar</text></>}
    {C.map(([k, h], i) => {
      const Y = y(h), st = 46 * ({ FEW: 3, SCT: 2, BKN: 1.15, OVC: 0.8 }[k] ?? 2), puffs: number[] = []; for (let j = 0; j < Math.ceil((x1 - x0) / st); j++) { const X = x0 + 24 + j * st + ((i * 31) % Math.max(1, st * 0.4)); if (X > x1 - 18) break; puffs.push(X); }
      const A = n ? '#8C9BB2' : '#F4F6F6', B = n ? '#71819B' : '#C3CDD3', text = W < 480 ? `ab ${r10(h)} m` : `ab ${r10(h)} m, ${COVER[k] ?? ''}`, ly = Y + (i && Math.abs(Y - y(C[i - 1][1])) < 44 ? -46 : 2);
      return <g key={`${k}${h}`}>{puffs.map((X) => <g key={X} transform={`translate(${X} ${Y})`}><ellipse cy="-7" rx="25" ry="8" fill={B} /><ellipse cx="-7" cy="-13" rx="14" ry="10" fill={A} /><ellipse cx="9" cy="-15" rx="12" ry="9" fill={A} /><ellipse cy="-9" rx="23" ry="5.5" fill={A} /></g>)}<rect x={x0 + 6} y={ly} width={Math.min(text.length * 7.7 + 18, x1 - x0)} height="25" rx="8" fill={INK} /><text x={x0 + 15} y={ly + 18} fontSize="15.5" fontWeight="600" fill="#fff">{text}</text></g>;
    })}
    {!C.length && !m.blind && <>{m.sky && <g transform={`translate(${x0 + (x1 - x0) * 0.42} 58) scale(2)`}><SunMoon night={n} c="#E6ECF7" /></g>}<text x={x0 + 12} y={y(900)} fontSize="17" fontWeight="600" fill={ink}>{!m.sky ? 'Keine Wolkenmessung' : W < 480 ? 'Keine Wolken gemeldet' : 'Bis 3.000 m keine Wolken gemeldet'}</text></>}
    <rect y={GR} width={W} height={H - GR} fill="#8E9468" /><path d={`M${x0} ${GR + 17}H${x1}`} stroke="#55534E" strokeWidth="13" /><path d={`M${x0 + 12} ${GR + 17}H${x1 - 8}`} stroke="#fff" strokeWidth="2" strokeDasharray="14 11" />
    {stack.map(([Y, dd, ff]) => <g key={Y} transform={`translate(${xw} ${Y - 15})`}><rect width={W - xw - 10} height="29" rx="14.5" fill="#fff" /><svg x="5" y="2.5" width="24" height="24" viewBox="0 0 24 24"><ArrowIn dd={dd} c={LV_COLOR[lv(ff, 20, 35)]} /></svg><text x="34" y="20.5" fontSize="17" fontWeight="700" fill={INK}>{kmh(ff)} km/h</text></g>)}</svg>}</div>;
}
/** Blue by wind speed for the height table. */
export function shade(v: number, max: number): CSSProperties { const t = Math.pow(clamp(v / max, 0, 1), 0.8), c = [[238, 24], [241, 72], [240, 132]].map(([a, b]) => Math.round(a + (b - a) * t)); return { background: `rgb(${c})`, color: v / max > 0.42 ? '#fff' : INK }; }
