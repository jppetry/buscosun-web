/**
 * Vertical section (audit/vertikalschnitt-neu.md): one picture of mountain and valley from the side with the air above, one sentence
 * that says what it shows, one point to read, one slider for the hour. The line is laid for you; who wants draws an own one.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { FeatureRail, type RailFeature } from '../../nav/featureRail';
import { fusionSourceText } from '../../pointForecast/fusion/fusionRelease';
import AppLoader from '../../router/AppLoader';
import { usePageCover } from '../../router/usePageCover';
import ShareButton from '../../share/ShareButton';
import type { GeoPoint } from '../../threed/sectionGeometry';
import type { Location } from '../../types';
import type { AtmosphereUrlState } from '../atmosphereUrl';
import { draw, yOf, zOf, type Layers } from './draw';
import { air, atSpot, clamp, cover, ground, mix, point, theta, type Section, type Spot } from './field';
import { KNOWN, onLine } from './line';
import { linesFor, loadSection, shareOnLine, type Lines, type Step } from './load';
import { Icon, LineSheet, PlaceSheet, Play, Tiles } from './parts';
import { LAYERS_DEFAULT } from './state';
import { BLANK, GB, GC, GN, GW, TB, TC, VIEWS, WB, WC, WN, at, beaufort, cap, classOf, cloudWord, compassWord, deg, frost, gustSpot, isDark, nearName, num, rose, said, sentence, show, snap, stamp, stepOf, timeOf, tone, type View } from './words';
import './section.css';

interface Props {
  onBack: () => void;
  onOpenFeature?: (id: RailFeature) => void;
  initialUrl: AtmosphereUrlState;
  /** Place, time, line or view changed: the route writes the address, nobody else. */
  onUrlState: (s: AtmosphereUrlState) => void;
}
type Sel = { spot: Spot | null; x: number; z: number };
const HOUR = 3_600_000;
const STEP: Record<Step, string> = { gelaende: 'Das Gelände wird geladen.', wind: 'Der Wind in der Höhe wird geladen.', boden: 'Die Vorhersage am Boden wird geladen.' };
const shortName = (l: Location | null) => l?.name.split(',')[0].trim() ?? '';
const spotSel = (s: Spot): Sel => ({ spot: s, x: s.x, z: s.t === 't' ? s.z : s.e });

const keyOf = (place: Location | null, along: boolean, cut: GeoPoint[]) => { const l = place ?? KNOWN[0].loc; return `${l.lat},${l.lon},${along},${cut.map((p) => `${p.lat},${p.lon}`).join(';')}`; };
/** Loads line and section for place, direction or own line; keeps the old picture until the new one is there. */
function useSection(place: Location | null, along: boolean, cut: GeoPoint[]) {
  const [st, set] = useState<{ d: Section | null; lines: Lines | null; pts: GeoPoint[]; step: Step | null; fail: boolean; key: string }>({ d: null, lines: null, pts: [], step: 'gelaende', fail: false, key: '' });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const c = new AbortController(), loc = place ?? KNOWN[0].loc, key = keyOf(place, along, cut);
    set((v) => ({ ...v, step: 'gelaende', fail: false }));
    (async () => {
      const own = cut.length >= 2, near = own && (!place || onLine(place, cut).off > 1);
      const lines = own && near ? null : await linesFor(loc, c.signal).catch((e: unknown) => { if (own) return null; throw e; });
      c.signal.throwIfAborted();
      const dir = along ? 'laengs' : 'quer', pts = own ? cut : lines![dir].pts;
      set((v) => ({ ...v, lines }));
      const put = (d: Section) => { if (!c.signal.aborted) set((v) => ({ ...v, d, pts, key, lines })); };
      await loadSection({ pts, place: near ? null : loc, known: !own && lines?.known ? { p: lines.known, dir } : null, summit: !!lines?.summit }, c.signal, put, (step) => { if (!c.signal.aborted) set((v) => ({ ...v, step })); });
      if (!c.signal.aborted) set((v) => ({ ...v, step: null }));
    })().catch((e: unknown) => { if (c.signal.aborted) return; console.warn('[Vertikalschnitt]', e); set((v) => ({ ...v, step: null, fail: true })); });
    return () => c.abort();
  }, [place, along, cut, again]);
  return [st, useCallback(() => setAgain((n) => n + 1), [])] as const;
}

export default function SectionPage({ onBack, onOpenFeature, initialUrl, onUrlState }: Props) {
  const [place, setPlace] = useState(initialUrl.place), [along, setAlong] = useState(!!initialUrl.along), [cut, setCut] = useState<GeoPoint[]>(initialUrl.cut), [cutName, setCutName] = useState<string | null>(null);
  const [view, setView] = useState<View>(initialUrl.view ?? 'w'), [on, setOn] = useState<Layers>(initialUrl.layers ?? LAYERS_DEFAULT);
  const [h, setH] = useState(0), [sel, setSel] = useState<Sel | null>(null), [sheet, setSheet] = useState<'place' | 'line' | null>(null), [playing, setPlaying] = useState(false);
  const [st, retry] = useSection(place, along, cut), { d } = st, cover0 = usePageCover(null, !!d || st.fail, false);
  const wanted = useRef(initialUrl.validAtMs), first = useRef<{ point: { x: number; z: number } | null; marker: GeoPoint | null }>({ point: initialUrl.point ?? null, marker: initialUrl.marker });
  const fresh = useRef(''), fine = useRef(0), stage = useRef<HTMLElement>(null), loc = place ?? KNOWN[0].loc, name = cutName ?? (shortName(loc) || 'Gewählter Ort');

  // A new line: keep the hour that was asked for, start at the height the sentence speaks of (or at the point of the link).
  useLayoutEffect(() => {
    if (!d || fresh.current === st.key) return;
    fresh.current = st.key;
    const hour = wanted.current == null ? 0 : clamp(Math.round((wanted.current - d.t0) / HOUR), 0, d.H - 1), { point: p, marker: m } = first.current, x = m ? shareOnLine(m, d.line) : null;
    first.current = { point: null, marker: null };
    fine.current = hour; setH(hour);
    setSel(p ? free(d, view, p.x, p.z, 0, 0) : x != null ? free(d, view, x, ground(d, x), 0, 0) : spotSel(view === 'g' ? gustSpot(d) : d.main));
  }, [d, st.key, view]);

  const cur = sel && d ? sel : null;
  const goto = useCallback((v: number) => { if (!d) return; const n = clamp(Math.round(v), 0, d.H - 1); fine.current = n; wanted.current = n === 0 ? null : d.t0 + n * HOUR; setPlaying(false); setH(n); }, [d]);
  const write = useRef(onUrlState); write.current = onUrlState;
  useEffect(() => {
    if (!d || !cur || playing || fresh.current !== st.key || st.key !== keyOf(place, along, cut)) return;
    const start = cur.spot === (view === 'g' ? gustSpot(d) : d.main);
    write.current({ place, validAtMs: h === 0 ? null : d.t0 + h * HOUR, nerd: false, marker: null, cut, view, along, point: start ? null : { x: cur.x, z: cur.z }, layers: on });
  }, [d, cur, h, view, along, on, place, cut, playing, st.key]);

  const top = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const takePlace = (l: Location) => { setCut([]); setCutName(null); setAlong(false); setPlace(l); top(); };
  const takeLine = (p: GeoPoint[], n: string | null) => { setCut(p); setCutName(n); top(); };
  const look = (v: View) => { setView(v); if (d && v === 'g' && !cur?.spot?.v) setSel(spotSel(gustSpot(d))); };
  const pick = (s: Spot) => setSel(spotSel(s));
  const flip = (k: keyof Layers) => { const n = !on[k]; setOn({ ...on, [k]: n }); if (n && (k === 'arrow' || k === 'balloon') && (view === 'c' || view === 'g')) setView('w'); };

    const busy = st.step != null, ready = d && cur, stale = !!d && !st.fail && st.key !== keyOf(place, along, cut);
  const [say, sub] = stale ? [`${name} wird geladen.`, 'Bis dahin siehst du noch den vorigen Schnitt.'] : d ? sentence(d, h, view) : ['', ''];
  return (
    <div className={stale ? 'vs is-stale' : 'vs'}>
      <AppLoader cover {...cover0} />
      <FeatureRail active="atmosphere" onOpenFeature={onOpenFeature} onHome={onBack} navClass="vs-rail" btnClass="vs-rail-btn" activeClass="is-active" spacerClass="vs-rail-gap" />
      <header className="vs-bar">
        <a className="vs-logo" href="/" aria-label="Zur Startseite von buscosun" onClick={(e) => { e.preventDefault(); onBack(); }}><img src="/buscosun-mark.svg" alt="" width={28} height={28} /><b>Vertikalschnitt</b></a>
        <button type="button" className="vs-place" aria-haspopup="dialog" aria-label={`Ort wechseln, jetzt ${name}`} onClick={() => setSheet('place')}><Icon k="search" size={18} /><b>{name}</b><span>ändern</span></button>
        <ShareButton className="vs-share" compact />
      </header>
      <main>
        <section className="vs-head" aria-live={playing ? 'off' : 'polite'}>
          <h1>{d ? say : st.fail ? 'Der Schnitt konnte nicht geladen werden.' : 'Der Schnitt wird geladen.'}</h1>
          <p className="vs-lead">{d ? sub : st.fail ? 'Prüfe die Verbindung und versuch es noch einmal.' : st.step ? STEP[st.step] : ''}</p>
        </section>
        <div className="vs-views" role="group" aria-label="Was das Bild zeigt">{VIEWS.map(([k, n]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => look(k)}>{n}</button>)}</div>
        <div className="vs-lcol">
          {d && st.fail && <p className="vs-note" role="status">Der neue Schnitt konnte nicht geladen werden. Du siehst noch den vorigen. <button type="button" onClick={retry}>Erneut versuchen</button></p>}
          {d?.est && <p className="vs-note" role="status">Für die Höhe fehlen gerade Modelldaten ({d.why}). Der Wind in der Höhe ist deshalb aus dem Bodenwind geschätzt. Wolken und Schichtung fehlen.</p>}
          <section className={`vs-pic${stale ? ' is-busy' : ''}`} ref={stage} aria-label="Schnitt durch Berg und Tal">
            {ready ? <Stage d={d} h={h} fine={fine} view={view} on={on} sel={cur} setSel={setSel} playing={playing} setH={setH} stop={() => { setPlaying(false); wanted.current = d.t0 + Math.round(fine.current) * HOUR; }} /> : <div className="vs-wait">{st.fail ? <><p>Keine Daten</p><button type="button" className="vs-btn" onClick={retry}>Erneut versuchen</button></> : <p>{st.step ? STEP[st.step] : ''}</p>}</div>}
            {d && busy && <p className="vs-wait is-thin" role="status">{stale ? 'lädt' : 'wird verfeinert'}</p>}
          </section>
          {ready && <>
            <Ruler d={d} stage={stage} view={view} on={on}><Scale view={view} d={d} /></Ruler>
            <section className="vs-time" aria-label="Uhrzeit wählen">
              <button type="button" className="vs-play" aria-label={playing ? 'Anhalten' : 'Abspielen'} onClick={() => { if (playing) goto(fine.current); else { if (fine.current >= d.H - 1.01) { fine.current = 0; setH(0); } setPlaying(true); } }}>{playing ? <Icon k="pause" size={22} /> : <Play />}</button>
              <Band d={d} h={h} view={view} sel={cur} onHour={goto} />
            </section>
            <p className="vs-fine vs-ex"><Legend d={d} view={view} on={on} stage={stage} /></p>
          </>}
          <section className="vs-famous"><h2>Beliebte Schnitte</h2><Tiles on={cut.length ? null : st.lines?.known?.id ?? null} onPick={takePlace} /></section>
          <Folds d={d} />
        </div>
        <div className="vs-side">
          {ready && <>
            <Read d={d} h={h} view={view} sel={cur} live={!playing} />
            <Ladder d={d} h={h} view={view} sel={cur} onPick={(s) => { pick(s); if (window.innerWidth < 1000) stage.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }} />
            <section className="vs-mapc vs-card"><h2>Hier schneiden wir</h2><LineOnMap d={d} x={cur.x} />
              {st.lines && <div className="vs-seg" role="group" aria-label="Richtung des Schnitts">{([['quer', false], ['laengs', true]] as const).map(([k, v]) => <button key={k} type="button" aria-pressed={!cut.length && along === v} onClick={() => { setCut([]); setCutName(null); setAlong(v); }}>{st.lines![k].label}</button>)}</div>}
              <button type="button" className="vs-btn vs-q" onClick={() => setSheet('line')}>Linie selbst legen</button>
              {cut.length > 0 && <button type="button" className="vs-btn vs-q" onClick={() => { setCut([]); setCutName(null); }}>Eigene Linie löschen</button>}
            </section>
            <More d={d} on={on} flip={flip} />
          </>}
        </div>
        <p className="vs-fine">Keine amtliche Warnung und keine Freigabe für Flug oder Bergtour. Wetter: Deutscher Wetterdienst (ICON-D2) und {d ? fusionSourceText(d.source) : 'buscosun Fusion'}. Gelände: Mapzen Terrain Tiles. Namen: OpenStreetMap-Mitwirkende, OpenFreeMap.</p>
      </main>
      {sheet === 'place' && <PlaceSheet on={st.lines?.known?.id ?? null} onPick={takePlace} onLine={takeLine} onClose={() => setSheet(null)} />}
      {sheet === 'line' && <LineSheet start={st.pts} center={st.pts[Math.floor(st.pts.length / 2)] ?? loc} onLine={takeLine} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** A point anywhere in the picture; within 13 px of a named height or place it takes that one. */
function free(d: Section, view: View, x0: number, z0: number, W: number, H: number): Sel {
  const x = clamp(x0, 0, 1), g = ground(d, x), z = view === 'g' ? g : clamp(z0, g, d.top - 20);
  const s = W > 0 ? d.spots.find((q) => q.t !== 'h' && Math.hypot((q.x - x) * W, view === 'g' ? 0 : yOf(d, H, q.z) - yOf(d, H, z0)) < 13) : undefined;
  return s ? spotSel(s) : { spot: null, x, z };
}
const readAt = (d: Section, h: number, s: Sel) => (s.spot ? atSpot(d, h, s.spot) : point(d, h, s.x, s.z));
function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { W: number; H: number }] {
  const ref = useRef<T>(null), [s, set] = useState({ W: 0, H: 0 });
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const read = () => set((v) => (v.W === el.clientWidth && v.H === el.clientHeight ? v : { W: el.clientWidth, H: el.clientHeight })), ro = new ResizeObserver(read); read(); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, s];
}

interface StageProps { d: Section; h: number; fine: React.RefObject<number>; view: View; on: Layers; sel: Sel; setSel: (s: Sel) => void; playing: boolean; setH: (h: number) => void; stop: () => void }
function Stage({ d, h, fine, view, on, sel, setSel, playing, setH, stop }: StageProps) {
  const [box, { W, H }] = useSize<HTMLDivElement>(), cv = useRef<HTMLCanvasElement>(null), grab = useRef(false), [drag, setDrag] = useState(false), end = useRef(stop);
  end.current = stop;
  useEffect(() => { if (playing || !cv.current) return; const id = requestAnimationFrame(() => cv.current && draw(cv.current, d, h, view, on)); return () => cancelAnimationFrame(id); }, [d, h, view, on, W, H, playing]);
  // Playing: the picture glides between the hours, the words change with every full hour.
  useEffect(() => {
    if (!playing) return;
    let id = 0, last = performance.now();
    const go = (n: number) => {
      const dt = n - last;
      if (dt > 45) { last = n; const was = Math.round(fine.current), v = Math.min(d.H - 1, fine.current + Math.min(dt, 200) / 420); fine.current = v; if (cv.current) draw(cv.current, d, v, view, on); if (Math.round(v) !== was) setH(Math.round(v)); if (v >= d.H - 1) { end.current(); return; } }
      id = requestAnimationFrame(go);
    };
    id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, [playing, d, view, on, fine, setH]);

  const p = readAt(d, h, sel), take = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); setSel(free(d, view, (e.clientX - r.left) / r.width, zOf(d, r.height, e.clientY - r.top), r.width, r.height)); };
  const down = (e: PointerEvent<HTMLDivElement>) => { const t = e.target as Element; if (t.closest('.vs-nm')) return; const pin = t.closest('.vs-pin'); if (pin || e.pointerType === 'mouse') { grab.current = true; setDrag(true); e.currentTarget.setPointerCapture(e.pointerId); if (!pin) take(e); } };
  const up = () => { grab.current = false; setDrag(false); };
  const key = (e: KeyboardEvent) => { const m = { ArrowUp: [0, 50], ArrowDown: [0, -50], ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0] }[e.key]; if (!m) return; e.preventDefault(); setSel(free(d, view, sel.x + m[0], sel.z + m[1], 0, 0)); };
  const x = sel.x * W, y = yOf(d, H, sel.z), label = view === 'c' ? `${num(sel.z)} m` : show(view, p);
  return (
    <div className="vs-stage" ref={box} onPointerDown={down} onPointerMove={(e) => { if (grab.current) take(e); }} onPointerUp={up} onPointerCancel={up}
      onClick={(e) => { if (!(e.target as Element).closest('.vs-nm,.vs-pin') && (e.nativeEvent as globalThis.PointerEvent).pointerType !== 'mouse') take(e); }}>
      <canvas ref={cv} aria-hidden="true" />
      {W > 0 && <Marks d={d} h={h} view={view} on={on} W={W} H={H} sel={sel} onPick={(s) => setSel(spotSel(s))} />}
      <div className={`vs-pin${drag ? ' is-drag' : ''}${x > W - 118 ? ' is-left' : ''}`} style={{ transform: `translate(${x}px,${y}px)`, ['--c' as string]: view === 'c' ? '#fdfbf4' : tone(view, p) }} role="slider" tabIndex={0} aria-orientation="vertical" aria-label="Messpunkt, mit den Pfeiltasten verschieben" aria-valuemin={Math.round(ground(d, sel.x))} aria-valuemax={Math.round(d.top)} aria-valuenow={Math.round(sel.z)} aria-valuetext={`${num(sel.z)} Meter, Wind ${num(p.w)} km/h, ${deg(p.t)}`} onKeyDown={key}><i /><b>{label}</b></div>
    </div>
  );
}

/** Names, heights and the words on the areas. */
function Marks({ d, h, view, on, W, H, sel, onPick }: { d: Section; h: number; view: View; on: Layers; W: number; H: number; sel: Sel; onPick: (s: Spot) => void }) {
  const Y = (z: number) => yOf(d, H, z), out: ReactNode[] = [], used: [number, number, number][] = [], step = stepOf(d);
  for (let z = Math.ceil(d.bot / step) * step; z < d.top; z += step) if (z > 0 && Y(z) > 22) out.push(<span key={`h${z}`} className="vs-hl" style={{ top: Y(z) }}>{num(z)} m</span>);
  for (const s of d.spots.filter((q) => q.t !== 'h').sort((a, b) => Number(b === d.low) - Number(a === d.low) || b.e - a.e)) {
    const len = s.n.length * 7.6 + 20, x = clamp(s.x * W, len / 2 + 5, Math.max(len / 2 + 5, W - len / 2 - 5)), y = Y(s.z), town = s.t === 't' || s.n.startsWith('Tief');
    let ty = town ? Math.min(H - 17, y + 27) : Math.max(17, y - 37);
    while (used.some((u) => Math.abs(u[0] - x) < (u[2] + len) / 2 + 4 && Math.abs(u[1] - ty) < 28)) ty += town ? 29 : -29;
    if (ty > H - 12 || ty < 12) continue;
    used.push([x, ty, len]);
    out.push(<i key={`s${s.n}`} className="vs-stem" style={{ left: s.x * W, top: Math.min(y, ty), height: Math.abs(ty - y) }} />, <button key={`n${s.n}`} type="button" className={`vs-nm${town ? ' is-town' : ''}${sel.spot === s ? ' is-sel' : ''}`} style={{ left: x, top: ty }} onClick={() => onPick(s)}>{s.n}</button>);
  }
  if (view === 't') { const x = 0.985; let t1 = air(d, h, x, d.top - 60).t; for (let z = d.top - 80; z > ground(d, x) + 70; z -= 20) { const t2 = air(d, h, x, z).t; for (let i = 1; i < TB.length; i++) if (t1 < TB[i] && t2 >= TB[i] && Y(z) > 24) out.push(<span key={`t${i}-${z}`} className={`vs-iso${isDark(TC[i - 1]) ? ' is-lt' : ''}`} style={{ top: Y(z) - 9 }}>{deg(TB[i])}</span>); t1 = t2; } }
  if (view === 'w') {
    const x = 0.97, g0 = ground(d, x);
    let z0 = d.top, c = classOf(WB, air(d, h, x, d.top).w);
    for (let z = d.top; ; z -= 20) { const q = z <= g0 ? -1 : classOf(WB, air(d, h, x, z).w); if (q !== c) { const a = Y(z0), b = Y(z), y = (a + b) / 2; if (b - a > 40 && !used.some((u) => u[0] + u[2] / 2 > W - 110 && Math.abs(u[1] - y) < 26)) out.push(<span key={`w${z}`} className="vs-iso is-wd" style={{ top: y }}>{WN[c]}</span>); c = q; z0 = z; } if (q < 0) break; }
  }
  if (on.theta && d.Q) { let last = -99; for (let z = d.top - 80; z > ground(d, 0.5) + 60; z -= 10) { const a = theta(d, h, 0.5, z), b = theta(d, h, 0.5, z - 10), v = Math.floor(a / 2) * 2, y = Y(z); if (b < v && a >= v && v % 4 === 0 && y - last > 30) { out.push(<span key={`q${v}`} className="vs-iso is-th" style={{ top: y, left: W / 2, right: 'auto' }}>{v} K</span>); last = y; } } }
  if (on.balloon && d.balloon && (view === 'w' || view === 't')) out.push(<span key="b" className="vs-iso is-bl" style={{ top: 16, left: clamp(d.balloon.x * W + 16, 30, Math.max(30, W - 215)), right: 'auto' }}>Ballon, gemessen {stamp(d.balloon.at).split(' um ')[1] ?? ''}</span>);
  return <div className="vs-marks">{out}</div>;
}

const useWidthOf = (ref: React.RefObject<HTMLElement | null>) => { const [s, set] = useState({ W: 0, H: 1 }); useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => set({ W: el.clientWidth, H: el.clientHeight || 1 })); ro.observe(el); return () => ro.disconnect(); }, [ref]); return s; };
function Ruler({ d, stage, children }: { d: Section; stage: React.RefObject<HTMLElement | null>; view: View; on: Layers; children: ReactNode }) {
  const { W } = useWidthOf(stage), step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => (s / d.km) * W >= 62) ?? 200, ks: number[] = [];
  for (let k = step; k < d.km; k += step) if ((k / d.km) * W > 104 && (1 - k / d.km) * W > 96) ks.push(k);
  return <><div className="vs-km" aria-hidden="true"><b>A {compassWord(d.be + 180)}</b>{ks.map((k, i) => <i key={k} style={{ left: `${(k / d.km) * 100}%` }}>{k}{i ? '' : ' km'}</i>)}<b>{compassWord(d.be)} B</b></div>{children}</>;
}
const Sym = ({ away }: { away: boolean }) => <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" className="vs-sym"><circle cx="8" cy="8" r="6.3" strokeWidth="1.4" />{away ? <path d="m5 5 6 6M11 5l-6 6" strokeWidth="1.4" /> : <circle cx="8" cy="8" r="1.4" fill="currentColor" />}</svg>;
function Legend({ d, view, on, stage }: { d: Section; view: View; on: Layers; stage: React.RefObject<HTMLElement | null> }) {
  const { W, H } = useWidthOf(stage), f = W ? H / (d.top - d.bot) / (W / (d.km * 1000)) : 1;
  return <>Höhen {f.toLocaleString('de-DE', { maximumFractionDigits: f < 10 ? 1 : 0 })}-fach überhöht gezeichnet.
    {view === 'w' && on.arrow && <> Pfeile: Wind in der Bildebene. <Sym away={false} /> auf dich zu, <Sym away /> von dir weg.</>}
    {view === 'g' && ' Das Band zeigt die stärksten Böen am Boden.'}{view === 'c' && !d.est && ' Blau gepunktet: Wolkenuntergrenze des Modells.'}{view === 't' && ' Dicke Linie: Nullgradgrenze.'}</>;
}
function Scale({ view, d }: { view: View; d: Section }) {
  if (view === 'c' && d.est) return <div className="vs-scale"><p>Für diese Linie gibt es kein Wolkenbild.</p></div>;
  const upTo = (b: readonly number[], i: number) => (i === 0 ? `bis ${b[1] - 1}` : i === b.length - 1 ? `ab ${b[i]}` : `${b[i]}–${b[i + 1] - 1}`);
  const cells: [string, string, string?][] = view === 'c' ? [['#86abc4', 'wolkenfrei', '0 %'], ['#b3cad5', 'locker', '25 %'], ['#d5dfe2', 'wolkig', '50 %'], ['#faf9f5', 'dicht', '100 %']]
    : view === 't' ? TC.map((c, i) => [c, i === 0 ? 'kälter' : i === 8 ? 'wärmer' : deg(TB[i])]) : view === 'g' ? GC.map((c, i) => [c, GN[i], upTo(GB, i)]) : WC.map((c, i) => [c, WN[i], upTo(WB, i)]);
  return <div className={`vs-scale vs-${view}`}>{cells.map(([c, n, r]) => <span key={n + c} className={isDark(c) ? 'is-lt' : undefined} style={{ background: c }}><b>{n}</b>{r && <small>{r}</small>}</span>)}</div>;
}

function Band({ d, h, view, sel, onHour }: { d: Section; h: number; view: View; sel: Sel; onHour: (h: number) => void }) {
  const a = useMemo(() => Array.from({ length: d.H }, (_, i) => { if (view === 'c') return cover(d, i, sel.x)[0]; const p = readAt(d, i, sel); return view === 't' ? p.t : view === 'g' ? p.g : p.w; }), [d, view, sel]);
  const v = a.filter((x): x is number => x != null), lo = view === 't' ? Math.min(...v) - 3 : 0, hi = Math.max(view === 't' ? lo + 8 : view === 'c' ? 100 : 45, ...v), t = timeOf(d, h), s = sel.spot;
  const color = (x: number) => (view === 'c' ? '#8fa9b5' : view === 't' ? TC[classOf(TB, x)] : view === 'g' ? GC[classOf(GB, x)] : WC[classOf(WB, x)]);
  return (
    <div className="vs-band">
      <p className="vs-when"><b>{cap(t.word)}, {t.hr} Uhr</b><span>{view === 'c' ? 'Tiefe Wolken' : VIEWS.find((q) => q[0] === view)![1]} {s ? at(s) : `in ${num(snap(sel.z, 10))} m`}</span></p>
      <div className="vs-bars">{a.map((x, i) => <i key={i} className={i === h ? 'is-on' : undefined} style={{ height: `${x == null ? 7 : Math.max(7, ((x - lo) / (hi - lo)) * 100)}%`, background: x == null ? BLANK : color(x) }} />)}</div>
      <input className="vs-hour" type="range" min={0} max={d.H - 1} step={1} value={h} aria-label="Uhrzeit" aria-valuetext={said(d, h)} onChange={(e) => onHour(+e.target.value)} />
      <div className="vs-ax">{a.map((_, i) => { const q = timeOf(d, i); return q.hr % 6 === 0 && <span key={i} className={q.hr === 0 ? 'vs-dy' : undefined} style={{ left: `${((i + 0.5) / d.H) * 100}%` }}>{q.hr === 0 ? q.short : q.hr}</span>; })}</div>
    </div>
  );
}

function Read({ d, h, view, sel, live }: { d: Section; h: number; view: View; sel: Sel; live: boolean }) {
  const p = readAt(d, h, sel), s = sel.spot, b = beaufort(p.w), low = (s && s.t !== 'h') || p.agl < 25;
  const where = s?.t === 'p' ? 'am Gipfel' : s?.t === 's' ? 'am Pass' : low ? 'am Boden' : `${num(snap(p.agl, 10))} m`, title = s ? (s.t === 'h' ? s.n : `${s.n}, ${num(s.e)} m`) : `${num(snap(sel.z, 10))} m, ${low ? nearName(d, sel.x).replace(/^über /, 'bei ') : nearName(d, sel.x)}`;
  const [big, small] = view === 't' ? [deg(p.t), frost(p.t)] : view === 'c' ? [cloudWord(d, h, sel.x, s ? s.e : sel.z), d.R ? 'aus Feuchte und Temperatur berechnet' : 'ohne Modelldaten'] : view === 'g' ? [show('g', p), p.g == null ? 'Böen gibt es nur für den Boden' : GW[classOf(GB, p.g)]] : [show('w', p), low ? `${b.name}, Windstärke ${b.n}` : `so stark wie Windstärke ${b.n} am Boden`];
  const row = (k: string, v: string) => <div><dt>{k}</dt><dd>{v}</dd></div>;
  return (
    <section className="vs-read vs-card" aria-live={live ? 'polite' : 'off'}>
      <h2>{title}</h2>
      <div className={`vs-big${view === 'c' ? ' vs-txt' : ''}`}><i style={{ background: view === 'c' ? '#b9cfd8' : tone(view, p) }} /><p><b>{big}</b><span>{small}</span></p>
        {p.dir != null && (view === 'w' || view === 'g') && <em title={`Wind aus ${rose(p.dir)}`}><svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true"><circle cx="24" cy="24" r="21" /><g transform={`rotate(${p.dir + 180} 24 24)`}><path className="vs-ar" d="M24 8 33 36 24 30 15 36Z" /></g></svg></em>}</div>
      {view === 'w' && low && <p className="vs-feel">{b.feel}</p>}
      <dl>{view !== 'w' && row('Wind', show('w', p))}{view !== 'g' && row('Böen', p.g == null ? (low ? 'keine Angabe' : 'nur am Boden') : `${num(p.g)} km/h`)}{row('Richtung', p.dir == null ? (p.w < 3 ? 'wechselnd' : 'keine Angabe') : `aus ${rose(p.dir)}`)}{view !== 't' && row('Temperatur', deg(p.t))}{row('Über Grund', where)}</dl>
    </section>
  );
}

function Ladder({ d, h, view, sel, onPick }: { d: Section; h: number; view: View; sel: Sel; onPick: (s: Spot) => void }) {
  const all = d.spots.filter((s) => view !== 'g' || s.v).map((s) => ({ s, p: atSpot(d, h, s) })).sort((a, b) => b.s.e - a.s.e), val = (p: { w: number; g: number | null }) => (view === 'g' ? p.g ?? 0 : p.w), max = Math.max(60, ...all.map(({ p }) => val(p)));
  return (
    <section className="vs-ladder vs-card"><h2>Von oben nach unten</h2><div className="vs-list">{all.map(({ s, p }) => (
      <button key={s.n} type="button" className={`vs-row${sel.spot === s ? ' is-sel' : ''}`} onClick={() => onPick(s)}><span><b>{s.n}</b><small>{s.t === 'h' ? 'freie Luft' : `${num(s.e)} m`}</small></span>
        {view === 'c' ? <em className="vs-w">{cloudWord(d, h, s.x, s.e)}</em> : <><i><u style={{ width: `${view === 't' ? 100 : Math.max(4, (val(p) / max) * 100)}%`, background: tone(view, p) }} /></i><em>{show(view, p)}</em></>}</button>))}</div></section>
  );
}

/** Names beside the line: each takes the first free place right, left, below or above its point; one that finds none stays out (it is in the list). */
function mapNames(spots: { n: string; x: number; y: number }[], line: number[][]) {
  const taken: number[][] = [line[0], line[line.length - 1]].map(([x, y]) => [x - 5, y - 5, x + 5, y + 5]), out: { n: string; left: number; top: number }[] = [];
  for (const s of spots) {
    const w = s.n.length * 2.75 + 5, h = 8, mid = clamp(s.x - w / 2, 1, 99 - w);
    for (const [l, t] of [[s.x + 4.5, s.y - h / 2], [s.x - 4.5 - w, s.y - h / 2], [mid, s.y + 5], [mid, s.y - 5 - h], [mid, s.y + 14], [mid, s.y - 14 - h]]) {
      if (l < 0.5 || l + w > 99.5 || t < 1 || t + h > 99) continue;
      if (taken.some((q) => l < q[2] && l + w > q[0] && t < q[3] && t + h > q[1]) || line.some(([x, y]) => x > l && x < l + w && y > t && y < t + h)) continue;
      taken.push([l, t, l + w, t + h]); out.push({ n: s.n, left: l, top: t }); break;
    }
  }
  return out;
}
function LineOnMap({ d, x }: { d: Section; x: number }) {
  const m = d.map, c = Math.cos((m.la * Math.PI) / 180), L = d.line.map(([la, lo]) => [50 + (((lo - m.lo) * c * 111.32) / m.km) * 100, 50 - (((la - m.la) * 111.32) / m.km) * 100]), i = clamp(x, 0, 1) * (L.length - 1), a = L[Math.floor(i)], b = L[Math.ceil(i)], f = i % 1, path = `M${L.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}`;
  return (
    <div className="vs-map">{m.img && <img src={m.img} alt="Karte mit der Schnittlinie" />}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="vs-u" d={path} /><path className="vs-l" d={path} /></svg>
      {[L[0], L[L.length - 1]].map((p, j) => <i key={j} className="vs-end" style={{ left: `${p[0]}%`, top: `${p[1]}%` }}>{j ? 'B' : 'A'}</i>)}
      {mapNames(d.spots.filter((s) => s.t !== 'h' && s.t !== 'x').map((s) => { const p = L[Math.round(s.x * (L.length - 1))]; return { n: s.n, x: p[0], y: p[1] }; }), L).map((s) => <span key={s.n} style={{ left: `${s.left}%`, top: `${s.top}%` }}>{s.n}</span>)}
      <i className="vs-dot" style={{ left: `${mix(a[0], b[0], f)}%`, top: `${mix(a[1], b[1], f)}%` }} />
    </div>
  );
}

const MORE: [keyof Layers, string, string][] = [
  ['arrow', 'Windpfeile', 'Je länger, desto stärker weht es entlang der Linie.'], ['zero', 'Nullgradgrenze', 'Darüber herrscht Frost.'], ['base', 'Wolkenuntergrenze', 'Ab hier ist mehr als der halbe Himmel bedeckt.'],
  ['jump', 'Windscherung', 'Der Wind ändert sich auf 300 m Höhe um 25 km/h oder mehr.'], ['theta', 'Luftschichtung', 'Linien gleicher potenzieller Temperatur. Liegen sie dicht, ist die Luft stabil geschichtet.'],
  ['balloon', 'Messung des Wetterballons', 'Gemessene Werte neben der Linie, zum Vergleich.'], ['hs', 'Gelände im Modell', 'So glatt sieht das Wettermodell die Berge.'],
];
function More({ d, on, flip }: { d: Section; on: Layers; flip: (k: keyof Layers) => void }) {
  const why = (k: keyof Layers) => (k === 'balloon' ? (d.balloon ? null : 'Hier gibt es keinen Ballon in der Nähe.') : k === 'base' ? (d.ceil ? null : d.ceil === undefined ? 'Wird noch geladen.' : 'Dafür fehlen gerade Modelldaten.') : d.est && (k === 'jump' || k === 'theta' || k === 'hs') ? 'Dafür fehlen gerade Modelldaten.' : null);
  return <section className="vs-also vs-card"><h2>Mehr im Bild</h2><div className="vs-tog">{MORE.map(([k, n, t]) => { const no = why(k); return <button key={k} type="button" className="vs-sw" role="switch" aria-checked={on[k] && !no} disabled={!!no} onClick={() => flip(k)}><span><b>{n}</b><small>{no ?? t}</small></span><i /></button>; })}</div></section>;
}

function Folds({ d }: { d: Section | null }) {
  return (
    <section className="vs-folds">
      <details><summary>So liest du das Bild</summary><div>
        <p>Stell dir vor, jemand schneidet die Landschaft entlang der Linie auf und du schaust von der Seite darauf. Unten dunkel liegt das Gelände, darüber die Luft.</p>
        <p>Je dunkler die Farbe, desto stärker der Wind. Die Farbe zeigt die volle Windstärke, egal aus welcher Richtung. Die Stufen folgen der Beaufort-Skala. Die Pfeile zeigen nur den Anteil, der in der Bildebene weht.</p>
        <p>Die Berge sind überhöht gezeichnet, damit man sie gut erkennt. Die blassen Umrisse sind echte Berge hinter der Linie. Auf- und Abwinde enthält die Vorhersage nicht, deshalb liegen die Pfeile waagerecht.</p></div></details>
      <details><summary>Woher die Werte kommen</summary><div>
        {d && <p>{d.est ? 'In der Höhe: aus dem Bodenwind geschätzt, weil gerade keine Modelldaten da sind. Der Wind nimmt dabei bis 600 m über Grund nach einem Potenzgesetz zu, die Temperatur um 6,5 Grad je 1.000 m ab.' : `In der Höhe: Wind, Temperatur, Feuchte und Luftdruck aus dem Modell ICON-D2 des Deutschen Wetterdienstes, Lauf vom ${stamp(d.run!)}. Für diese Linie liegen ${d.cols} Modellsäulen in der Nähe, im Abstand von 7 bis 11 km. Dazwischen ist gleichmäßig gemittelt.`} Am Boden: {fusionSourceText(d.source)}, mit eigener Vorhersage für jeden genannten Ort. {!d.est && 'In den untersten 300 m geht der Bodenwert in das Modell über.'}{d.balloon && ` Der Wetterballon ist in ${d.balloon.name} gestartet, am ${stamp(d.balloon.at, true)} Uhr, ${num(d.balloon.km)} km neben der Linie. Er zeigt also eine frühere Lage.`}</p>}
        <p>Das Bild zeigt die große Linie. Düsen zwischen zwei Gipfeln, Wellen und Wirbel hinter einem Grat sind kleiner und fehlen. In engen Tälern liegt das Gelände im Modell höher als in Wirklichkeit. Dort ist zwischen Boden und Modell überbrückt.</p>
        <p>Die Wolken sind aus Feuchte und Temperatur des Modells berechnet. Die gepunktete Linie ist die Wolkenuntergrenze, die das DWD-Modell selbst ausgibt. Böen sagt die Vorhersage nur für den Boden voraus, deshalb zeigen wir sie nur dort.</p></div></details>
    </section>
  );
}
