/** Stargazing — the drawn sky in a dossier: turn it with finger, mouse, arrow keys or the four buttons, tap a thing to choose it. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react';
import { mod } from './snAstro';
import { clamp } from './snDraw';
import { drawSky, type SnHit, type SnSkyDraw } from './snDrawSky';
import { cityOf } from './snLight';
import type { SnScene } from './SnPage';
import { dirName } from './snObjects';
import { between } from './snWeather';

const TURN: readonly (readonly [string, number])[] = [['Norden', 0], ['Osten', 90], ['Süden', 180], ['Westen', 270]];
/** Cloud of the three heights at a moment, 0..1 each, or null. */
export function cloudsAt(s: SnScene, ms: number): { lo: number; mi: number; hi: number } | null {
  const l = s.cube?.layers, v = l && [between(l, ms, (x) => x.lo), between(l, ms, (x) => x.mi), between(l, ms, (x) => x.hi)];
  return v && v.every((x) => x != null) ? { lo: v[0]! / 100, mi: v[1]! / 100, hi: v[2]! / 100 } : null;
}
interface Props { s: SnScene; ms: number; aim: { az: number; alt: number } | null; /** changes when the view should go back to `aim` */ aimKey: string; zoom?: number; focus: string | null; radiant?: [number, number]; lines?: boolean; pick: (id: string | null) => void; title: ReactNode; over?: ReactNode }
export default function SnSky({ s, ms, aim, aimKey, zoom = 1, focus, radiant, lines: always = false, pick, title, over }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), hits = useRef<SnHit[]>([]), [w, setW] = useState(0), [h, setH] = useState(0), [lines, setLines] = useState(true), [cloudy, setCloudy] = useState(true);
  const wide = w > 700, fov = (w && w < 600 ? 72 : 108) * zoom, [look, setLook] = useState({ az: 180, pit: 24 }), turned = useRef('');
  useLayoutEffect(() => {
    const el = canvas.current!, on = () => { setW(el.clientWidth); setH(el.clientHeight); }, o = new ResizeObserver(on);
    on(); o.observe(el);
    return () => o.disconnect();
  }, []);
  useLayoutEffect(() => {
    const k = `${aimKey}${wide}`;
    if (!w || turned.current === k) return;
    turned.current = k;
    setLook({ az: aim?.az ?? 180, pit: clamp((aim?.alt ?? 0) - 4, wide ? 19 : 26, 62) });
  }, [aim, aimKey, w, wide]);
  const clouds = useMemo(() => cloudsAt(s, ms), [s.cube, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  const args: SnSkyDraw | null = s.stars ? { ...look, fov, stars: s.stars, place: s.at, ms, city: s.city ?? cityOf(20.5), lines: lines || always, clouds: cloudy ? clouds : null, focus, radiant, title: wide ? [600, 165] : null } : null;
  const now = useRef(args);
  now.current = args;
  useEffect(() => { const t = requestAnimationFrame(() => { if (canvas.current && now.current) hits.current = drawSky(canvas.current, now.current); }); return () => cancelAnimationFrame(t); }, [look, fov, s.stars, s.at, ms, s.city, lines, always, cloudy, clouds, focus, radiant, w, h]);
  useEffect(() => { let on = true; void document.fonts?.ready.then(() => { if (on && canvas.current && now.current) hits.current = drawSky(canvas.current, now.current); }); return () => { on = false; }; }, []);

  const grab = useRef<{ x: number; y: number; az: number; pit: number; moved: boolean } | null>(null);
  const down = (e: PE) => { grab.current = { x: e.clientX, y: e.clientY, ...look, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: PE) => {
    const g = grab.current;
    if (!g || (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6)) return;
    g.moved = true;
    // a finger scrolls the page up and down, so it only turns
    setLook({ az: mod(g.az - (e.clientX - g.x) / w * fov, 360), pit: e.pointerType === 'touch' ? g.pit : clamp(g.pit + (e.clientY - g.y) / w * fov, 12, 72) });
  };
  const up = (e: PE) => {
    const g = grab.current;
    grab.current = null;
    if (!g || g.moved || e.type === 'pointercancel') return;
    const r = canvas.current!.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top;
    let best: SnHit | null = null, d = 44;
    for (const t of hits.current) { const q = Math.hypot(t.x - X, t.y - Y); if (q < d) { d = q; best = t; } }
    pick(best?.o.id ?? null);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (!step) return;
    e.preventDefault();
    setLook((l) => ({ az: mod(l.az + step[0], 360), pit: clamp(l.pit + step[1], 12, 72) }));
  };
  return <>
    <section className="sn-sky">
      <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Gezeichneter Himmel über ${s.name}, Blick nach ${dirName(look.az)}. Mit den Pfeiltasten drehen.`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} />
      {!s.stars && <p className="sn-pill sn-skyload" role="status">{s.stars === null ? 'Die Sternkarte ist gerade nicht ladbar.' : 'Sternkarte wird geladen …'}</p>}
      {s.stars && !clouds && <p className="sn-pill sn-skyload" role="status">{s.cube === undefined ? 'Wolken werden geladen …' : 'Ohne Wolken gezeichnet, diese Daten fehlen gerade.'}</p>}
      <div className="sn-shade" /><div className="sn-ttl">{title}</div>{over}
    </section>
    <div className="sn-skt">{TURN.map(([t, az]) => <button key={t} type="button" className="sn-tg" aria-pressed={Math.abs(mod(look.az - az + 180, 360) - 180) < 22.5} onClick={() => setLook((l) => ({ ...l, az }))}>{t}</button>)}<span className="sn-sp" />
      {clouds && <button type="button" className="sn-tg is-first" aria-pressed={cloudy} onClick={() => setCloudy(!cloudy)}>Wolken</button>}{!always && <button type="button" className="sn-tg is-first" aria-pressed={lines} onClick={() => setLines(!lines)}>Linien und Namen</button>}</div>
  </>;
}
