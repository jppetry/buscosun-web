/**
 * Autobahn page — the first tab: Germany on a dark map with its measuring points. One tile at most: it opens below the country when
 * a point (or, in a computed hour, a road) is chosen, takes the place of headline and key, and is only ever exchanged.
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AB_VIEWS, AB_VIEW_KEY, abBase, abZoom, type AbCam, type AbView } from './abBigMap';
import { abHeadline, abLooks, abPicks } from './abLook';
import { abShort, clamp, kmPoint, type AbCorridor, type AbMsg, type AbNow } from './abNet';
import { abHasValue, abNearHit, abScreen, abUnscreen, drawPointMap, type AbMapHit } from './abPointMap';
import { abMsgText, abVal, type AbModel, type AbPoint } from './abRoads';
import { abNum, abTime, type AbKnown } from './abSay';
import { Sources } from './AbDrive';
import { Close, PointSheet, Sheet, abStateText } from './AbSheet';
import { AbOpen, Glyph, Go, Icon, abMissing, type AbGlyph } from './abUi';
import { AB_OLD, AB_SIGNS_URL, abRoadUrl, abStartUrl } from './abUrl';
import { abSightText, abValueOf, type AbOdd } from './abKinds';
import { abWxAt } from './abWeather';
import { abKeep } from './abKeep';

const HR = 3_600_000, HOME: AbCam = { z: 1.07, x: 0, y: 0 };
interface Sel { p: readonly [number, number]; c: AbCorridor; k: number; road: string; st?: string; msg?: AbMsg }
/** Coming back from a point the map shows the same place, view, hour and tile. */
const keep: { cam: AbCam; view: AbView; sel: Sel | null; jam: boolean } = { cam: HOME, view: 'state', sel: null, jam: false };
/** Opens the map at a measuring point (from the list of values). */
export function abShowOnMap(p: AbPoint, road: string, view: AbView): void { abKeep.hour = 0; keep.view = view; keep.sel = { p: [p.lon, p.lat], c: p.c, k: p.k, road, st: p.id }; keep.cam = { z: 6, x: (p.lon - 10.45) * 70, y: -(p.lat - 51.13) * 111.2 }; }

const VIEW: Readonly<Record<AbView, readonly [AbGlyph, string]>> = { state: ['road', 'trocken, nass, Schnee, Glätte möglich'], temp: ['therm', 'Temperatur der Fahrbahn'], sight: ['eye', 'wie weit man sieht'], wind: ['wind', 'stärkste Böen'], sun: ['sun', 'wo tiefe Sonne blendet'] };
/** On a tall phone the width limits the country: the free strip below it is exactly where the tile opens. */
const padOf = (c: HTMLElement): readonly [number, number] => (window.innerWidth < 620 ? [68, clamp(c.clientHeight - 68 - c.clientWidth * 1.33, 200, 230)] : window.innerWidth < 1000 ? [72, 176] : [84, 24]);

export interface AbMapProps {
  M: AbModel; known: AbKnown; size: number; now: AbNow | null; loading: boolean; odd: AbOdd; slot: string | null;
  /** asks for the forecast of a corridor */ need: (corridor: string) => void; ready: (corridor: string) => boolean;
}
export default function AbMap({ M, known, size, now, loading, odd, slot, need, ready }: AbMapProps) {
  const open = useContext(AbOpen), cv = useRef<HTMLCanvasElement>(null), foot = useRef<HTMLDivElement>(null), chips = useRef<HTMLDivElement>(null), hits = useRef<AbMapHit[]>([]), raf = useRef(0);
  const [view, setView] = useState(keep.view), [hour, setHour] = useState(abKeep.hour), [sel, setSel] = useState(keep.sel), [jam, setJam] = useState(keep.jam), [close, setClose] = useState(keep.cam.z > HOME.z), [used, setUsed] = useState(''), [sheet, setSheet] = useState<'layers' | 'point' | null>(null);
  const hours = !!now?.x, h = hours ? hour : 0, looks = useMemo(() => abLooks(M, now, h), [M, now, h]);
  const st = sel?.st ? M.st.get(sel.st) ?? null : null, road = sel ? M.roads.find((r) => r.id === sel.road) ?? null : null, tall = useRef(0);
  const choose = useCallback((s: Sel | null) => { keep.sel = s; setSel(s); }, []);
  const draw = useCallback(() => {
    raf.current = 0;
    const c = cv.current;
    if (!c) return;
    const o = drawPointMap(c, { M, now, cam: keep.cam, view, hour: h, pad: padOf(c), sel: sel ? { p: sel.p, st } : null, jam, odd });
    hits.current = o.hits; setClose(keep.cam.z > HOME.z);
    // The key names only what the whole country shows right now; it does not change while moving around close up.
    if (keep.cam.z <= HOME.z || !tall.current) { tall.current = 1; setUsed([...o.used].sort().join()); }
  }, [M, now, view, h, sel, st, jam, odd]);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const soon = useCallback(() => { if (!raf.current) raf.current = requestAnimationFrame(() => drawRef.current()); }, []);
  useLayoutEffect(draw, [draw, size]);
  useEffect(() => { tall.current = 0; }, [view, h]);
  useEffect(() => { const c = cv.current, o = new ResizeObserver(() => soon()); if (c) o.observe(c); return () => { o.disconnect(); cancelAnimationFrame(raf.current); raf.current = 0; }; }, [soon]);

  const box = () => { const c = cv.current as HTMLCanvasElement, p = padOf(c); return { c, w: c.clientWidth, top: p[0], h: c.clientHeight - p[0] - p[1] }; };
  const zoom = useCallback((f: number, px?: number, py?: number) => {
    if (!cv.current) return;
    const b = box(), n = abZoom(keep.cam, f, px ?? b.w / 2, py == null ? b.h / 2 : py - b.top, b.w, b.h);
    keep.cam = n.z <= HOME.z ? HOME : n; soon();
  }, [soon]);
  // React listens to the wheel passively; the map has to keep the page still.
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = c.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [zoom]);
  const shut = useCallback(() => { choose(null); if (keep.cam.z <= HOME.z) keep.cam = HOME; soon(); }, [choose, soon]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) shut(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [shut]);

  /** Moves the map only when the chosen place would lie under the tile or the bars; not while a finger is still down. */
  const held = useRef(false);
  const lift = useCallback(() => {
    if (!keep.sel || !cv.current || !foot.current || held.current) return;
    const b = box(), s = abBase(b.w, b.h) * keep.cam.z, [x, y] = abScreen(keep.sel.p, keep.cam, b.w, b.h, b.top), t = foot.current.getBoundingClientRect(), m = b.c.getBoundingClientRect(), low = t.top - m.top - 26;
    const dy = y > low && (window.innerWidth < 1000 || x < t.right - m.left + 20) ? y - low : y < 90 ? y - 90 : 0, dx = x < 24 ? x - 24 : x > b.w - 24 ? x - b.w + 24 : 0;
    if (dx || dy) { keep.cam = { ...keep.cam, x: keep.cam.x + dx / s, y: keep.cam.y + dy / s }; soon(); }
  }, [soon]);
  useLayoutEffect(lift, [sel, lift, size]);
  const take = (q: AbMapHit) => {
    if (q.st) { if (keep.sel?.st !== q.st.id) choose({ p: [q.st.lon, q.st.lat], c: q.st.c, k: q.st.k, road: q.road.id, st: q.st.id }); return; }
    const c = q.c ?? q.road.cs[0].c, k = q.k ?? 0, b = box();
    choose({ p: q.msg ? abUnscreen(q.x, q.y, keep.cam, b.w, b.h, b.top) : kmPoint(c, k) as [number, number], c, k, road: q.road.id, msg: q.msg });
  };

  const down = useRef(new Map<number, [number, number]>()), moved = useRef(0), flat = () => keep.cam.z <= HOME.z;
  const at = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as [number, number]; };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = at(e), o = down.current.get(e.pointerId);
    if (!o) { if (e.pointerType !== 'touch') e.currentTarget.style.cursor = abNearHit(hits.current, x, y, 14) ? 'pointer' : flat() ? 'default' : 'grab'; return; }
    down.current.set(e.pointerId, [x, y]);
    if (down.current.size === 2) { const q = [...down.current].find(([i]) => i !== e.pointerId)?.[1] as [number, number]; moved.current = 99; zoom(Math.hypot(x - q[0], y - q[1]) / (Math.hypot(o[0] - q[0], o[1] - q[1]) || 1), (x + q[0]) / 2, (y + q[1]) / 2); return; }
    moved.current += Math.abs(x - o[0]) + Math.abs(y - o[1]);
    if (moved.current <= 6) return;
    // The whole country cannot be moved: there a sliding finger reads one point after the other.
    if (flat()) { held.current = true; const q = abNearHit(hits.current, x, y, 34); if (q && !q.msg) take(q); return; }
    const b = box(), s = abBase(b.w, b.h) * keep.cam.z; keep.cam = { ...keep.cam, x: keep.cam.x - (x - o[0]) / s, y: keep.cam.y - (y - o[1]) / s }; soon();
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const two = down.current.size > 1; down.current.delete(e.pointerId); held.current = false;
    if (two) return;
    if (moved.current > 6) { lift(); return; }
    const q = abNearHit(hits.current, ...at(e), 28);
    if (q) take(q); else shut();
  };

  const pickHour = (n: number, b: HTMLElement) => { abKeep.hour = n; setHour(n); if (sel?.msg) choose(null); const box = chips.current; box?.scrollTo({ left: b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); };
  const time = h ? (Math.round(M.now / HR) + h) * HR : M.now, wantFc = !!sel && !sel.msg && (h > 0 || !st), corridor = sel?.c.id ?? '';
  useEffect(() => { if (wantFc) need(corridor); }, [wantFc, corridor, need]);
  const say = abHeadline(looks), first = abPicks(looks, h)[0], gone = abMissing({ ...known, gap: [] }, '');
  const step = (d: number) => { const a = road?.st.filter(abHasValue) ?? [], i = a.findIndex((p) => p.id === sel?.st), n = a[(i + d + a.length) % a.length]; if (n && road) choose({ p: [n.lon, n.lat], c: n.c, k: n.k, road: road.id, st: n.id }); };

  const head = (title: string, sub: string, arrows = false) => <div className="abt-th">{arrows && <button type="button" aria-label={`Voriger Messpunkt der ${road?.road}`} onClick={() => step(-1)}><Glyph k="back" /></button>}<span><b><i className="abt-sg">{road?.road}</i>{title}</b><small>{sub}</small></span>{arrows && <button type="button" aria-label={`Nächster Messpunkt der ${road?.road}`} onClick={() => step(1)}><Glyph k="go" /></button>}<button type="button" className="is-x" aria-label="Schließen" onClick={shut}><Glyph k="x" /></button></div>;
  const cells = (a: ReadonlyArray<readonly [string, string]>) => a.slice(0, 4).map(([v, n]) => <span key={n}><b className={v.length > 8 ? 'is-long' : undefined}>{v}</b>{n}</span>);
  const tile = () => {
    if (!sel || !road) return null;
    if (sel.msg) return <>{head(abMsgText(sel.msg), sel.msg.n || 'Meldung der Autobahn GmbH')}</>;
    if (h || !st) {
      const place = st?.n ?? (sel.c.j.length ? abShort(sel.c.j.reduce((a, x) => (Math.abs(x[0] - sel.k) < Math.abs(a[0] - sel.k) ? x : a))[1]) : sel.c.from), x = abWxAt(sel.c, M.wx(sel.c.id), sel.k, time, M.now);
      if (!ready(sel.c.id)) return head(place, 'Prognose wird geladen …');
      if (x.t == null && x.rs == null) return head(place, 'Prognose: keine Daten');
      return <>{head(place, h ? `Berechnet für ${abTime(time)} Uhr` : 'Jetzt, berechnet')}<Go to={abRoadUrl(road.id)} className="abt-tv">{cells([[x.rs == null ? '–' : `${abNum(x.rs, 1)}°`, 'Fahrbahn'], [x.rr == null ? '–' : x.rr < 0.05 ? 'kein' : `${abNum(x.rr, 1)} mm`, 'Regen'], [x.fx == null ? '–' : `${x.fx} km/h`, 'Böen'], [x.vs == null ? '–' : x.vs < 0.985 ? `${Math.round(x.vs * 100) * 10} m` : x.vs >= 9.9 ? 'über 10 km' : `${Math.round(x.vs)} km`, 'Sicht']])}<em>Mehr<Glyph k="go" /></em></Go></>;
    }
    const wg = odd.wg.has(st.id) ? null : abValueOf(st, 'wg'), all: Array<[string, string, string] | null> = [
      view === 'wind' ? [wg == null ? '–' : `${wg} km/h`, 'Böen', 'wg'] : null, view === 'sight' ? [st.vis == null ? '–' : abSightText(st.vis), 'Sicht', 'vis'] : null,
      st.rs == null || odd.rs.has(st.id) ? null : [`${abVal(st.rs)}°`, 'Fahrbahn', 'rs'], st.ta == null || odd.ta.has(st.id) ? null : [`${abVal(st.ta)}°`, 'Luft', 'ta'], wg == null ? null : [`${wg} km/h`, 'Böen', 'wg'], st.vis == null ? null : [abSightText(st.vis), 'Sicht', 'vis'],
      st.wf == null ? null : [`${abVal(st.wf)} mm`, 'Wasser', 'wf'], st.pr == null ? null : [st.pr < 0.05 ? 'kein' : `${abVal(st.pr)} mm`, 'Regen', 'pr'], st.rh == null ? null : [`${Math.round(st.rh)} %`, 'Feuchte', 'rh']];
    const seen = new Set<string>(), list = all.flatMap((x) => (x && !seen.has(x[2]) && seen.add(x[2]) ? [[x[0], x[1]] as const] : []));
    return <>{head(st.n, `${abStateText(st)}, gemessen ${abTime(st.t)} Uhr`, true)}<button type="button" className="abt-tv" onClick={() => setSheet('point')}>{cells(list)}<em>Mehr<Glyph k="go" /></em></button></>;
  };
  const key = AB_VIEW_KEY[view].filter(([c]) => used.includes(c)), body = tile();
  return (
    <main className={`abt-map${close ? ' is-close' : ''}`}>
      <h1 className="ab-only">Autobahnwetter auf der Karte</h1>
      <canvas ref={cv} role="img" aria-label="Karte aller Autobahnen in Deutschland mit den Messpunkten. Dieselben Werte stehen unter Messwerte als Liste, die Autobahnen unter Autobahnen."
        onPointerDown={(e) => { down.current.set(e.pointerId, at(e)); moved.current = down.current.size > 1 ? 99 : 0; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { down.current.delete(e.pointerId); held.current = false; }} />
      {hours ? <div className="abt-hours" role="group" aria-label="Zeit" ref={chips}>{[0, 1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" aria-pressed={n === h} onClick={(e) => pickHour(n, e.currentTarget)}>{n ? `+${n} h` : 'Jetzt'}</button>)}</div> : <div className="abt-hours is-name" aria-hidden="true">Autobahnwetter</div>}
      <div className="abt-tools"><button type="button" aria-label="Was die Karte zeigt" onClick={() => setSheet('layers')}><Glyph k="layers" /></button><button type="button" aria-label="Näher" onClick={() => zoom(1.6)}><Glyph k="plus" /></button><button type="button" aria-label="Weiter weg" onClick={() => zoom(0.625)} disabled={!close}><Glyph k="minus" /></button></div>
      <div className="abt-foot" ref={foot}>
        <section className="abt-tile" aria-live="polite" aria-label="Gewählte Stelle" hidden={!body}>{body}</section>
        {!body && <div className="abt-calm">
          {loading ? <p role="status">Wird geladen …</p> : <button type="button" className="abt-lead" onClick={() => { abKeep.pick = first?.id ?? null; open(AB_SIGNS_URL); }}>{first && <Icon k={first.icon} size={26} />}<b>{say.head}</b><Glyph k="go" /></button>}
          {!loading && <p>{h ? `Berechnet für ${abTime(time)} Uhr. Tippe auf eine Straße.` : M.slot == null ? 'Messwerte sind gerade nicht verfügbar.' : `Gemessen um ${abTime(M.slot)} Uhr. Tippe auf einen Punkt.`}</p>}
          <div className="abt-key">{key.map(([c, n]) => <span key={n}><i style={{ background: c }} />{n}</span>)}{used.includes('#4B5468') && <span><i className="is-nd" />keine Daten</span>}</div>
        </div>}
      </div>
      {sheet === 'point' && st && road && <PointSheet point={st} roadId={road.id} slot={slot} odd={odd} size={size} onClose={() => setSheet(null)} />}
      {sheet === 'layers' && <Sheet label="Was soll die Karte zeigen?" onClose={() => setSheet(null)}>
        <div className="abt-sh"><h2>Was soll die Karte zeigen?</h2><Close onClick={() => setSheet(null)} /></div>
        <div className="abt-lay">{AB_VIEWS.map(([v, n]) => <button key={v} type="button" aria-pressed={v === view} onClick={() => { keep.view = v; setView(v); setSheet(null); }}><Glyph k={VIEW[v][0]} /><span>{n}<small>{VIEW[v][1]}</small></span><i /></button>)}
          <button type="button" aria-pressed={jam} disabled={!!gone && !known.live && !known.closed} onClick={() => { keep.jam = !jam; setJam(!jam); if (sel?.msg) choose(null); }}><Glyph k="light" /><span>Stau und Sperrungen<small>{gone || (h ? 'nur für jetzt, nicht für spätere Stunden' : 'zusätzlich einblenden')}</small></span><i /></button>
          <Go to={`${abStartUrl}?${AB_OLD}`}><Glyph k="warn" /><span>Radar, amtliche Warnungen, Gefahren-Tabelle<small>die ausführliche Karte</small></span><Glyph k="go" /></Go></div>
        <div className="abx-foot"><Sources /></div>
      </Sheet>}
    </main>
  );
}
