/**
 * Autobahn page — the weather of the road in four levels, traffic as a side note: all motorways (dark map and signs) → one motorway
 * (height profile, segments) → a segment (view through the windscreen, next hours, plan from above) → a measuring point (cut
 * through mast and road, distance to freezing, 24 h measured and 48 h computed). Every level is an address of its own.
 */
import { Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AB_NOW_DEAD_MS, abShort, clamp, type AbNow, type AbPlace } from './abNet';
import { AB_VIEWS, AB_VIEW_KEY, abBase, abCamOf, abHitAt, abZoom, drawBigMap, type AbBigHit, type AbCam, type AbView } from './abBigMap';
import { abCourse, abPaper, abScale, abSensor, abSpark, drawPlan, drawProfile, type AbFlag, type AbRing } from './abPics';
import { abChecks, abLook, abLooks, abHeadline, abPicks, abRoadHead, type AbCheck, type AbLook, type AbPick } from './abLook';
import { AB_LOUD, abApart, abCelsius, abClsState, abClsWord, abDeg, abFcAt, abMsgText, abNamed, abSegMsg, abSegName, abSegWx, abTempColor, abVal, type AbModel, type AbMotorway, type AbPoint, type AbSeg } from './abRoads';
import { AB_PATCH, AB_WORD, abTime, type AbIcon, type AbKnown } from './abSay';
import { drawScene } from './abScene';
import { AB_ICON } from './abDraw';
import { abDay, abEvents, abTrip } from './abTrip';
import { AB_OLD, abPointUrl, abRoadUrl, abSegUrl, buildAbUrl } from './abUrl';
import { AbOpen, Go, Icon, abMissing } from './abUi';
import { abWxAt, type AbHazard, type AbWx } from './abWeather';
import './abLevels.css';

const HR = 3_600_000;
const vars = (o: Record<`--${string}`, string | number>): React.CSSProperties => o as React.CSSProperties;
const html = (s: string) => ({ dangerouslySetInnerHTML: { __html: s } });
const calm = () => window.matchMedia('(prefers-reduced-motion:reduce)').matches;
const HM = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
/** A hazard as the one large word of a segment. */
const WORD: Readonly<Record<AbHazard, string>> = Object.freeze({ g: 'Glätte möglich', s: 'Schnee', b: 'Gewitter', n: 'Nebel möglich', w: 'Seitenwind', r: 'Viel Wasser', l: 'Tiefe Sonne', h: 'Hitze' });
const list = (a: string[]): string => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a[a.length - 1]}`);

interface Base { M: AbModel; known: AbKnown; size: number }

// ---------- 1 all motorways ----------------------------------------------------------------------

/** Where the map was left: coming back from a motorway it shows the same place, view and hour. */
/** Kept free above and below the country: the hours, the key and the views lie there. */
const PAD = (): readonly [number, number] => (window.innerWidth < 1001 ? [34, 112] : [30, 100]);
const keep: { cam: AbCam; view: AbView; hour: number; pick: AbPick['id'] | null } = { cam: { z: 1, x: 0, y: 0 }, view: 'state', hour: 0, pick: null };

export function AbStart({ M, known, size, overview, loading, trip }: Base & { overview: AbNow | null | undefined; loading: boolean; trip: { url: string; text: string } }) {
  const open = useContext(AbOpen), cv = useRef<HTMLCanvasElement>(null), hits = useRef<AbBigHit[]>([]), raf = useRef(0);
  const [view, setView] = useState(keep.view), [hour, setHour] = useState(keep.hour), [near, setNear] = useState(keep.cam.z > 1), [tip, setTip] = useState<{ x: number; y: number; hit: AbBigHit } | null>(null), [want, setWant] = useState(keep.pick);
  const now = overview && M.now - overview.slotMs <= AB_NOW_DEAD_MS ? overview : null, hours = !!now?.x, h = hours ? hour : 0;
  const looks = useMemo(() => abLooks(M, now, h), [M, now, h]), picks = useMemo(() => abPicks(looks, h), [looks, h]), chosen = picks.find((p) => p.id === want) ?? null, only = useMemo(() => (chosen ? new Set(chosen.of.map((l) => l.road)) : null), [chosen]);
  const focus = useRef<AbMotorway | null>(null);
  const room = (c: HTMLCanvasElement) => c.clientHeight - PAD()[0] - PAD()[1];
  const draw = useCallback(() => {
    raf.current = 0;
    if (cv.current) hits.current = drawBigMap(cv.current, { M, now, cam: keep.cam, view, hour: h, focus: focus.current, looks, only, pad: PAD() });
  }, [M, now, view, h, looks, only]);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const soon = useCallback(() => { if (!raf.current) raf.current = requestAnimationFrame(() => drawRef.current()); }, []);
  useLayoutEffect(draw, [draw, size]);
  useEffect(() => () => { cancelAnimationFrame(raf.current); raf.current = 0; }, []);
  const pick = (r: AbMotorway | null) => { if (focus.current !== r) { focus.current = r; soon(); } };
  const zoom = useCallback((f: number, px?: number, py?: number) => {
    const c = cv.current;
    if (!c) return;
    const w = c.clientWidth, H = room(c);
    keep.cam = abZoom(keep.cam, f, px ?? w / 2, py == null ? H / 2 : py - PAD()[0], w, H); setNear(keep.cam.z > 1); setTip(null); soon();
  }, [soon]);
  // React listens to the wheel passively; the map needs to keep the page still while it zooms, and lets it scroll when it cannot zoom out further.
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const wheel = (e: WheelEvent) => { if (e.deltaY > 0 && keep.cam.z <= 1) return; e.preventDefault(); const r = c.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [zoom]);
  const down = useRef(new Map<number, [number, number]>()), moved = useRef(0);
  const at = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = at(e), o = down.current.get(e.pointerId), c = e.currentTarget;
    if (!o) {
      if (e.pointerType === 'touch') return;
      const q = abHitAt(hits.current, x, y);
      c.style.cursor = q ? 'pointer' : near ? 'grab' : ''; setTip(q ? { x, y, hit: q } : null); pick(q?.road ?? null);
      return;
    }
    down.current.set(e.pointerId, [x, y]);
    if (down.current.size === 2) {
      const q = [...down.current].find(([i]) => i !== e.pointerId)?.[1] as [number, number];
      moved.current = 99; zoom(Math.hypot(x - q[0], y - q[1]) / (Math.hypot(o[0] - q[0], o[1] - q[1]) || 1), (x + q[0]) / 2, (y + q[1]) / 2);
      return;
    }
    moved.current += Math.abs(x - o[0]) + Math.abs(y - o[1]);
    if (moved.current > 6 && keep.cam.z > 1) { const s = abBase(c.clientWidth, room(c)) * keep.cam.z; keep.cam = { ...keep.cam, x: keep.cam.x - (x - o[0]) / s, y: keep.cam.y - (y - o[1]) / s }; setTip(null); soon(); }
  };
  const say = abHeadline(looks), gone = abMissing({ ...known, gap: [] }, ''), choose = (id: AbPick['id'] | null) => { keep.pick = id; setWant(id); }, tipLook = tip && !tip.hit.st ? looks.find((l) => l.road.id === tip.hit.road.id) : null;
  return (
    <main className="abx-start">
      <section className="abx-map">
        <canvas ref={cv} role="img" aria-label="Karte aller Autobahnen in Deutschland mit den Messpunkten. Die Schilder daneben führen zu denselben Seiten." style={{ touchAction: near ? 'none' : 'pan-y' }}
          onPointerDown={(e) => { down.current.set(e.pointerId, [...at(e)]); moved.current = down.current.size > 1 ? 99 : 0; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={move}
          onPointerUp={(e) => { down.current.delete(e.pointerId); if (moved.current < 7) { const q = abHitAt(hits.current, ...at(e)); if (q) open(q.st ? abPointUrl(q.road.id, q.st.id) : abRoadUrl(q.road.id)); } }}
          onPointerCancel={(e) => { down.current.delete(e.pointerId); }}
          onPointerLeave={() => { setTip(null); pick(null); }} />
        {hours && <div className="abx-chips" role="group" aria-label="Zeit">{[0, 1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" aria-pressed={n === h} onClick={() => { keep.hour = n; setHour(n); }}>{n ? `+${n} h` : 'Jetzt'}</button>)}</div>}
        <div className="abx-zoom"><button type="button" aria-label="Näher" onClick={() => zoom(1.6)}>+</button><button type="button" aria-label="Weiter weg" onClick={() => zoom(0.625)} disabled={!near}>−</button></div>
        <div className="abx-key">{AB_VIEW_KEY[view].map(([c, n]) => <span key={n}><i style={vars({ '--c': c })} />{n}</span>)}<span><i className="is-nd" />keine Daten</span>{view === 'state' && !h && <span><i className="is-dot" />Stau, gesperrt</span>}</div>
        <div className="abx-chips is-view" role="group" aria-label="Was die Karte zeigt">{AB_VIEWS.map(([v, n]) => <button key={v} type="button" aria-pressed={v === view} onClick={() => { keep.view = v; setView(v); }}>{n}</button>)}</div>
        {tip && <div className="abx-tip" style={{ left: Math.min(tip.x + 14, (cv.current?.clientWidth ?? 400) - 200), top: tip.y + 14 }}>{tip.hit.st ? <><b>{tip.hit.st.n}</b>{tip.hit.road.road}, Fahrbahn {abCelsius(tip.hit.st.rs)}</> : <><b>{tip.hit.road.road}</b>{tipLook?.word}</>}</div>}
      </section>
      <section className="abx-roads">
        <h1>{loading ? 'Autobahnen werden geladen …' : say.head}</h1>
        {!loading && <p>{h ? `Berechnet für ${HM.format((Math.round(M.now / HR) + h) * HR)} Uhr. ` : ''}{say.sub}{!h && gone ? ` ${gone}` : ''}</p>}
        {!loading && picks.length > 0 && <div className="abx-pick" role="group" aria-label="Schilder eingrenzen">
          <button type="button" aria-pressed={!chosen} onClick={() => choose(null)}>Alle</button>
          {picks.map((p) => <button key={p.id} type="button" aria-pressed={p === chosen} onClick={() => choose(p === chosen ? null : p.id)}><Icon k={p.icon} size={22} />{p.name} <b>{p.of.length}</b></button>)}</div>}
        <Go to={trip.url} className="abx-mine"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M6 19c0-7 12-6 12-13M6 19a2 2 0 1 0 0 .1M18 4a2 2 0 1 0 0 .1" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg><span><b>Wetter auf meiner Strecke</b>{trip.text}</span></Go>
        <div className="ab-shields">{!loading && (chosen?.of ?? looks).map(({ road: r, tone, word }) => { const jam = !h && (r.traffic.tone === 'zu' || r.traffic.tone === 'warn') ? r.traffic : null; return (
          <Go key={r.id} to={abRoadUrl(r.id)} className={tone ? `is-${tone}` : ''} title={jam ? `Verkehr: ${jam.word}` : undefined} onMouseEnter={() => pick(r)} onMouseLeave={() => pick(null)}>{r.road}<small>{chosen?.id === 'jam' && jam ? jam.word : word}</small>{jam && <i className="abx-jam"><Icon k={jam.word === 'Teil gesperrt' ? 'zu' : jam.tone === 'zu' ? 'stau' : 'hin'} size={20} /></i>}{jam && <span className="ab-only">, Verkehr: {jam.word}</span>}</Go>
        ); })}</div>
      </section>
    </main>
  );
}

// ---------- shared by the levels below -----------------------------------------------------------

const Sign = ({ look: l, small = false }: { look: AbLook; small?: boolean }) => <div className={`abx-sign ${small ? 'is-small' : ''} ${l.tone ? `is-${l.tone}` : ''}`}>{l.road.road}</div>;
/** The five questions: symbol, word, number, and seven bars from now to +6 h. */
const Checks = ({ of, h = 0, link = false }: { of: AbCheck[]; h?: number; link?: boolean }) => (
  <div className={`abx-chk${link ? ' is-row' : ''}`}>{of.map((c) => {
    const body = <><Icon k={c.icon} size={34} /><span><small>{c.name}</small><b>{c.head}</b>{c.sub && <em>{c.sub}</em>}</span>
      <svg viewBox="0 0 76 30" width="76" height="30" role="img" aria-label={`Stufe jetzt bis in 6 Stunden: ${c.bars.map((v) => v ?? 'keine Daten').join(', ')}`}>{c.bars.map((v, n) => <rect key={n} x={n * 11} y={v == null ? 26 : 26 - v * 8} width="8" height={v == null ? 2 : 4 + v * 8} rx="2" fill={v ? AB_ICON[c.icon][0] : '#CFC7B2'} opacity={n === h ? 1 : v == null ? 0.35 : 0.5} />)}</svg></>;
    return link && c.seg ? <Go key={c.id} to={abSegUrl(c.seg.id)} className={c.tone ? `is-${c.tone}` : ''} title={`Am stärksten: ${abSegName(c.seg)}`}>{body}</Go> : <div key={c.id} className={c.tone ? `is-${c.tone}` : ''}>{body}</div>;
  })}</div>
);
const Turn = ({ to, onTurn }: { to: string; onTurn: () => void }) => (
  <button type="button" className="abx-dir" onClick={onTurn}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 8h15m0 0-4-4m4 4-4 4M20 16H5m0 0 4-4m-4 4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg><span><small>Richtung</small>{abShort(to)}</span></button>
);
const Key = ({ of, children }: { of: ReadonlyArray<readonly [string, string]>; children?: ReactNode }) => <div className="abx-key">{of.map(([k, n]) => <span key={n}><i style={{ ...vars({ '--c': k.startsWith('#') ? k : abPaper(k) }), outline: k === 'snow' ? '1px solid #9FB3C4' : undefined }} />{n}</span>)}{children}</div>;
const STATES = [['dry', 'trocken'], ['wet', 'nass'], ['heavy', 'starker Regen'], ['snow', 'Schnee'], ['ice', 'Glätte möglich']] as const;
const old = (path: string) => `${path}${path.includes('?') ? '&' : '?'}${AB_OLD}`;
interface OnRoad extends Base { road: AbMotorway; back: boolean; onTurn: () => void; /** forecast of the motorway still loading */ loading: boolean }

// ---------- 2 one motorway -----------------------------------------------------------------------

export function AbRoadPage({ M, known, size, road: r, back, onTurn, loading, overview }: OnRoad & { overview: AbNow | null | undefined }) {
  const open = useContext(AbOpen), cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), mini = useRef<HTMLCanvasElement>(null);
  const find = useRef<ReturnType<typeof drawProfile>>(() => ({})), [hot, setHot] = useState<string | null>(null), [only, setOnly] = useState(false);
  const wx = useMemo(() => new Map(r.seg.map((s) => [s.id, abSegWx(M, s)])), [M, r]);
  const of = (s: AbSeg) => wx.get(s.id) as AbWx, fresh = overview && M.now - overview.slotMs <= AB_NOW_DEAD_MS ? overview : null;
  const look = useMemo(() => abLook(M, fresh, r), [M, fresh, r]), checks = useMemo(() => abChecks(M, r.seg, back), [M, r, back]), say = abRoadHead(look);
  useLayoutEffect(() => { if (cv.current && box.current) find.current = drawProfile(cv.current, box.current, M, r, back, r.seg.find((s) => s.id === hot) ?? null); }, [M, r, back, hot, size]);
  useLayoutEffect(() => {
    const c = mini.current;
    if (c) drawBigMap(c, { M, now: fresh, cam: abCamOf(r, c.clientWidth, c.clientHeight), view: 'state', hour: 0, focus: r, looks: [look] });
  }, [M, r, fresh, look, size]);

  const count = (k: string[], one: string, many: string) => { const n = r.msg.filter((m) => k.includes(m.k)).length; return n ? (n === 1 ? one : `${n} ${many}`) : ''; };
  const trouble = list([count(['stau'], 'ein Stau', 'Staus'), count(['zu'], 'eine Sperrung', 'Sperrungen'), count(['unfall'], 'ein Unfall', 'Unfälle'), count(['hin'], 'eine Störung', 'Störungen')].filter(Boolean));
  const gone = abMissing(known, r.road), loud = r.msg.find((m) => AB_LOUD.includes(m.k));
  const first = r.cs[0].c, final = r.cs[r.cs.length - 1].c, live = r.st.filter((s) => s.cls !== 'nodata').length;
  // The whole motorway as a trip: along the longest piece that is one road.
  const main = r.cs.reduce((a, x) => (x.c.len > a.c.len ? x : a)).c, ends: [AbPlace, AbPlace] = [{ n: abShort(main.from), c: main.id, k: 0 }, { n: abShort(main.to), c: main.id, k: main.len }];
  const ride = buildAbUrl(back ? { from: ends[1], to: ends[0] } : { from: ends[0], to: ends[1] });
  const at = (e: React.MouseEvent) => { const q = e.currentTarget.getBoundingClientRect(); return find.current(e.clientX - q.left, e.clientY - q.top); };

  const segs = back ? [...r.seg].reverse() : r.seg, rows: Array<{ s: AbSeg; msg: AbMotorway['msg']; gap: boolean; z: ReturnType<typeof abNamed> }> = [];
  for (const s of segs) {
    const msg = abSegMsg(r, s, back).filter((m) => AB_LOUD.includes(m.k)), z = abNamed(of(s), back);
    if (only && !msg.length && !z.length) continue;
    rows.push({ s, msg, z, gap: !only && rows.length > 0 && rows[rows.length - 1].s.c !== s.c });
  }
  return (
    <main className="abx-road">
      <section className="abx-head"><Sign look={look} />
        <div><h1>{say.head}</h1>
          <p>{say.more} {r.st.length ? `${live} von ${r.st.length} Messpunkten melden Werte.` : M.slot == null ? 'Messwerte sind gerade nicht verfügbar.' : 'Hier steht kein Messpunkt.'}</p></div>
        <Turn to={back ? first.from : final.to} onTurn={onTurn} /></section>
      <section aria-label="Wetter-Check">{loading ? <p>Die Vorhersage wird geladen …</p> : <Checks of={checks} link />}
        <p className="abx-tr">{loud && <Icon k={loud.k as AbIcon} size={22} />}<span>Verkehr: {[trouble || (gone ? '' : 'nichts gemeldet'), gone && (trouble ? gone : 'keine Daten zu Stau und Sperrungen')].filter(Boolean).join('. ').replace(/\.$/, '')}.</span></p></section>
      <section>
        <div className="abx-prof" ref={box} tabIndex={0} role="group" aria-label={`Höhenprofil der ${r.road} mit Fahrbahn und Messpunkten; dieselben Abschnitte stehen darunter als Liste`}>
          <canvas ref={cv} onClick={(e) => { const q = at(e); if (q.st) open(abPointUrl(r.id, q.st.id)); else if (q.seg) open(abSegUrl(q.seg.id)); }}
            onMouseMove={(e) => { const q = at(e); e.currentTarget.title = q.st ? `${q.st.n}: Fahrbahn ${abCelsius(q.st.rs)}` : q.seg ? abSegName(q.seg, back) : ''; setHot(q.seg?.id ?? null); }} onMouseLeave={() => setHot(null)} />
        </div>
        <Key of={STATES}><span><i className="is-nd" />keine Daten</span><span><i className="is-line" />Stau, gesperrt</span><span>Schildchen: gemessene Temperatur der Fahrbahn</span></Key>
      </section>
      <section className="abx-two">
        <div>
          <div className="abx-bar"><h2>Abschnitt für Abschnitt</h2><div className="abx-chips"><button type="button" aria-pressed={!only} onClick={() => setOnly(false)}>Alle {r.seg.length}</button><button type="button" aria-pressed={only} onClick={() => setOnly(true)}>Nur Auffälliges</button></div></div>
          <div className="abx-way">
            {rows.map(({ s, msg, z, gap }, i) => {
              const w = of(s), prev = rows[i - 1]?.s, next = rows[i + 1]?.s, pts = back ? [...s.st].sort((a, b) => b.k - a.k) : [...s.st].sort((a, b) => a.k - b.k), touch = (q?: AbSeg) => !!q && q.c === s.c && Math.abs(q.i - s.i) === 1;
              return (
                <Fragment key={s.id}>
                  {gap && <p className="abx-gap">{abApart(r, prev, s) ? 'Hier laufen die beiden Fahrbahnen getrennt.' : `Hier ist die ${r.road} unterbrochen.`}</p>}
                  <div className="abx-seg">
                    <div className={`abx-lane${w.s === 'none' ? ' is-nd' : ''}${touch(prev) ? '' : ' is-first'}${touch(next) ? '' : ' is-last'}`} style={vars({ '--c': abPaper(w.s) })}>
                      {pts.map((p) => <u key={p.id} style={{ top: `${clamp(((back ? s.b - p.k : p.k - s.a) / (s.b - s.a)) * 100, 6, 94)}%`, ...vars({ '--p': abTempColor(p.rs) }) }} />)}
                    </div>
                    <div>
                      <Go to={abSegUrl(s.id)} className="abx-go"><b>{abSegName(s, back)}<em>{w.rs != null ? abDeg(w.rs) : ''}</em></b>
                        <span>{z.length > 0 && <i className="abx-zi">{z.map((q) => <Icon key={q} k={AB_PATCH[q][0]} size={20} />)}</i>}{[loading ? 'Wird geladen' : AB_WORD[w.s], ...z.filter((q) => q !== 'g' && q !== 's').map((q) => AB_PATCH[q][1])].join(', ')}, {Math.round(s.b - s.a)} km</span>
                        {msg.length > 0 && <small>Verkehr: {msg.map(abMsgText).join(', ')}</small>}</Go>
                      {pts.length > 0 && <div className="abx-pts">{pts.map((p) => <Go key={p.id} to={abPointUrl(r.id, p.id)} className="abx-pt"><i style={vars({ '--p': abTempColor(p.rs) })} />{p.n} <b>{abDeg(p.rs)}</b></Go>)}</div>}
                    </div>
                  </div>
                </Fragment>
              );
            })}
            {!rows.length && <p>{loading ? 'Wird geladen …' : `Auf keinem Abschnitt ist gerade etwas Auffälliges gemeldet oder gemessen.${gone ? ` ${gone}` : ''}`}</p>}
          </div>
        </div>
        <div className="abx-side">
          <canvas ref={mini} role="img" aria-label={`Lage der ${r.road} in Deutschland`} />
          <div className="abx-links"><Go to={ride}>{r.road} abfahren und Abfahrtszeiten vergleichen</Go><Go to={old(abRoadUrl(main.id))}>Gefahren, 48 Stunden, Radar und amtliche Warnungen</Go></div>
        </div>
      </section>
    </main>
  );
}

// ---------- 3 a segment --------------------------------------------------------------------------

export function AbSegPage({ M, known, size, road: r, back, onTurn, loading, seg: s, rings }: OnRoad & { seg: AbSeg; rings: ReadonlyMap<string, AbRing> | undefined }) {
  const cv = useRef<HTMLCanvasElement>(null), map = useRef<HTMLCanvasElement>(null), [h, setH] = useState(0), [driving, setDriving] = useState(false), [flags, setFlags] = useState<AbFlag[]>([]);
  const c = s.c, i = r.seg.indexOf(s), before = r.seg[i + (back ? 1 : -1)], after = r.seg[i + (back ? -1 : 1)];
  const W = useMemo(() => [0, 1, 2, 3, 4, 5, 6].map((q) => abSegWx(M, s, q)), [M, s]);
  const msg = abSegMsg(r, s, back), loud = msg.filter((m) => AB_LOUD.includes(m.k)), works = msg.filter((m) => m.k === 'bau');
  const trip = useMemo(() => { const a: AbPlace = { n: c.from, c: c.id, k: 0 }, b: AbPlace = { n: c.to, c: c.id, k: c.len }; return back ? abTrip(M.net, b, a) : abTrip(M.net, a, b); }, [M.net, c, back]);
  // An unbuilt stretch in between leaves no way along the whole corridor: then there is no picture.
  const whole = trip && Math.abs(trip.len - c.len) < 1 ? trip : null;
  const day = useMemo(() => (whole ? abDay(whole, abEvents(whole, M.msg), M.wx, 0, M.now) : null), [whole, M]);
  const scene = useCallback((pos: number, tm: number): AbWx | null => {
    if (!whole || !day || !cv.current) return null;
    const k = back ? s.b - (s.b - s.a) * pos : s.a + (s.b - s.a) * pos, t = M.now + h * HR, cur = abWxAt(c, M.wx(c.id), k, t, M.now);
    drawScene(cv.current, { trip: whole, day: { ...day, at: () => t, ev: h ? day.ev.filter((e) => e.k === 'zu' || e.k === 'bau') : day.ev }, signs: [], at: clamp(back ? c.len - k : k, 0.1, whole.len - 0.1), cur, tm, still: !tm });
    return cur;
  }, [whole, day, M, s, c, back, h]);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  useLayoutEffect(() => { if (!driving) scene(0.5, 0); }, [scene, driving, size]);
  useEffect(() => {
    if (!driving) return;
    const t0 = performance.now(), len = clamp((s.b - s.a) * 900, 6000, 14000);
    let raf = 0;
    const f = (t: number) => { const pos = Math.max(0, t - t0) / len; if (pos >= 1) { setDriving(false); return; } sceneRef.current(pos, t); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [driving, s]);
  useLayoutEffect(() => { if (map.current) setFlags(drawPlan(map.current, M, r, s, back)); }, [M, r, s, back, size]);

  // The forecast has full hours: the clock names the one that is shown.
  const clock = (n: number) => abTime((Math.round(M.now / HR) + n) * HR);
  const checks = useMemo(() => abChecks(M, [s], back, h), [M, s, back, h]), look = useMemo(() => abLook(M, null, r), [M, r]);
  const w = W[h], z = abNamed(w, back), mid = abWxAt(c, M.wx(c.id), (s.a + s.b) / 2, M.now + h * HR, M.now), gone = abMissing(known, r.road);
  const icon: AbIcon = z.length ? AB_PATCH[z[0]][0] : w.s === 'none' ? 'none' : w.s === 'wet' || w.s === 'heavy' ? 'rain' : w.s === 'snow' ? 'snow' : 'ok';
  const cold = s.st.filter((p) => p.rs != null).sort((a, b) => (a.rs as number) - (b.rs as number))[0], later = W.findIndex((q, n) => n > h && abNamed(q, back).some((x) => !z.includes(x)));
  const words = loading ? 'Die Vorhersage für diesen Abschnitt wird geladen …'
    : h ? `Berechnet für ${clock(h)} Uhr: ${w.rs != null ? `Fahrbahn ${abCelsius(w.rs)}, ` : ''}`
      : cold ? `Die Fahrbahn hat ${abCelsius(cold.rs)}, gemessen in ${cold.n}.` : w.rs != null && w.measured ? `Der nächste Messpunkt meldet ${abCelsius(w.rs)} auf der Fahrbahn.` : 'In der Nähe wird die Fahrbahn gerade nicht gemessen.';
  const pts = back ? [...s.st].sort((a, b) => b.k - a.k) : [...s.st].sort((a, b) => a.k - b.k), word = mid.s === 'none' ? (loading ? 'Wird geladen …' : 'Keine Daten') : AB_WORD[mid.s];
  return (
    <main className="abx-segv">
      <section className="abx-head is-wide"><Sign look={look} small /><div><h1>{abSegName(s, back)}</h1></div><Turn to={back ? s.from : s.to} onTurn={onTurn} /></section>
      <section>
        {whole && <div className="abx-scene"><canvas ref={cv} role="img" aria-label={`Blick auf die Strecke, gezeichnet aus den Daten: ${AB_WORD[mid.s]}`} />
          <div className="abx-cap"><b>{word}</b>{mid.s !== 'none' && (!h && mid.measured ? 'Gemessen. ' : 'Berechnet. ')}Zeichnung, kein Kamerabild.</div>
          {!calm() && <button type="button" className="abx-drive" onClick={() => setDriving(!driving)}>{driving ? 'Anhalten' : 'Abschnitt abfahren'}</button>}</div>}
        <div className="abx-hrs" role="group" aria-label="Zeit">{W.map((q, n) => { const g = abNamed(q, back); return (
          <button key={n} type="button" aria-pressed={n === h} aria-label={`${n ? `${clock(n)} Uhr` : 'Jetzt'}: ${AB_WORD[q.s]}${q.rs != null ? `, Fahrbahn ${abCelsius(q.rs)}` : ''}`} onClick={() => setH(n)}><small>{n ? `${parseInt(clock(n), 10)} Uhr` : 'Jetzt'}</small><i className={q.s === 'none' ? 'is-nd' : ''} style={vars({ '--c': abPaper(q.s) })} /><b>{abDeg(q.rs ?? q.t)}</b>{g.length ? <Icon k={AB_PATCH[g[0]][0]} size={22} /> : <svg width="1" height="22" aria-hidden="true" />}</button>
        ); })}</div>
      </section>
      <section className="abx-say" aria-live="polite">
        <h2 className="abx-word"><Icon k={loading ? 'none' : icon} size={40} />{loading ? 'Wird geladen' : z.length ? WORD[z[0]] : w.s === 'wet' && mid.s === 'dry' ? 'Teils nass' : AB_WORD[w.s]}</h2>
        <p>{words}{!loading && ` Luft ${abCelsius(w.t)}, ${Math.round(w.h)} m hoch.`}</p>
        {!loading && <Checks of={checks} h={h} />}
        <p className="is-soft">{later > 0 ? `Ab ${clock(later)} Uhr: ${abNamed(W[later], back).map((q) => AB_PATCH[q][1]).join(', ')}.` : W.some((q) => q.t == null) ? '' : z.length ? 'Bis +6 Stunden kommt nichts Neues dazu.' : 'Bis +6 Stunden ist nichts Auffälliges berechnet. Das ist keine Entwarnung.'}</p>
        {!h && <div className="abx-road-msg"><h3>Verkehr</h3>
          {loud.map((m, n) => <p key={n}><Icon k={m.k as AbIcon} size={22} /><span><b>{abMsgText(m)}</b> {m.n}</span></p>)}
          {works.length > 0 && <p><Icon k="bau" size={22} /><span>{works.slice(0, 3).map(abMsgText).join('. ')}.</span></p>}
          {gone ? <p>{gone}</p> : !loud.length && <p>{works.length ? 'Kein Stau und keine Sperrung gemeldet.' : 'Nichts gemeldet.'}</p>}</div>}
      </section>
      <section className="is-wide">
        <div className="abx-bar"><h2>{s.st.length ? `${s.st.length === 1 ? 'Ein Messpunkt' : `${s.st.length} Messpunkte`} auf ${abVal(s.b - s.a)} km` : M.slot == null ? 'Messwerte sind gerade nicht verfügbar' : 'Hier steht kein Messpunkt'}</h2></div>
        <div className="abx-plan"><canvas ref={map} role="img" aria-label="Der Abschnitt von oben mit beiden Fahrbahnen" />
          {flags.map((q) => <Go key={q.st.id} to={abPointUrl(r.id, q.st.id)} style={{ left: q.x, top: q.y - q.h, ...vars({ '--h': `${q.h}px`, '--o': `${q.o}px` }) }}><b>{abDeg(q.st.rs)}</b>{q.st.n.length > 13 ? `${q.st.n.slice(0, 12)}…` : q.st.n}</Go>)}</div>
      </section>
      {pts.length > 0 && <section className="is-wide abx-cards">{pts.map((p) => <Go key={p.id} to={abPointUrl(r.id, p.id)} className="abx-card"><b>{p.n}</b><span>{abClsWord(p)}{p.wf ? `, Film ${abVal(p.wf)} mm` : ''}</span><strong>{abDeg(p.rs)}</strong><div {...html(abSpark(rings?.get(p.id)))} /></Go>)}</section>}
      <section className="is-wide abx-trav">{before ? <Go to={abSegUrl(before.id)}><small>Davor</small><b>{abSegName(before, back)}</b></Go> : <span />}{after ? <Go to={abSegUrl(after.id)}><small>Weiter</small><b>{abSegName(after, back)}</b></Go> : <span />}</section>
      <section className="is-wide abx-links"><Go to={old(abSegUrl(s.id))}>Alles zu diesem Abschnitt: Gefahren, 48 Stunden, Radar, amtliche Warnungen</Go></section>
    </main>
  );
}

// ---------- 4 a measuring point ------------------------------------------------------------------

const DAY = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'Europe/Berlin' });
const TOWARDS: Readonly<Record<string, string>> = { N: 'Norden', S: 'Süden', O: 'Osten', E: 'Osten', W: 'Westen' };
const READ = 'Zeige oder tippe auf einen Zeitpunkt, um die Werte zu lesen.';

export function AbPointPage({ M, size, road: r, back, loading, point: s, rings }: Omit<OnRoad, 'onTurn'> & { point: AbPoint; rings: ReadonlyMap<string, AbRing> | undefined }) {
  const mast = useRef<HTMLDivElement>(null), line = useRef<HTMLDivElement>(null), course = useRef<HTMLDivElement>(null), [w, setW] = useState<[number, number, number]>([0, 0, 0]), [read, setRead] = useState(READ);
  useLayoutEffect(() => { setW([mast.current?.clientWidth ?? 0, line.current?.clientWidth ?? 0, course.current?.clientWidth ?? 0]); }, [size]);
  const ring = rings?.get(s.id) ?? null, own = M.fcOf(s.id);
  const chart = useMemo(() => (w[2] > 100 ? abCourse(M, s, ring, w[2]) : null), [M, s, ring, w]);
  const when = (ms: number) => `${DAY.format(ms)} ${abTime(ms)}`;
  const facts: Array<[string, string]> = [];
  if (ring) { let lo = -1; ring.rs.forEach((v, i) => { if (v != null && (lo < 0 || v < (ring.rs[lo] as number))) lo = i; }); if (lo >= 0) facts.push([`Kälteste Fahrbahn in 24 Stunden, ${when(ring.end - (ring.rs.length - 1 - lo) * 0.5 * HR)}`, abDeg(ring.rs[lo])]); }
  if (own) {
    let first: number | null = null, any = false;
    for (let ms = own.t0; ms < own.t0 + 49 * HR; ms += HR) { const t = abFcAt(own, 't', ms); if (t == null || ms <= M.now) continue; any = true; if (t < 0) { first = ms; break; } }
    if (any) facts.push(first ? ['Luft unter null, berechnet ab', when(first)] : ['Luft unter null in 48 Stunden, berechnet', 'nein']);
  }
  const row = back ? [...r.st].reverse() : r.st, i = row.findIndex((q) => q.id === s.id), side = window.innerWidth < 621 ? 1 : 2, nb = row.slice(Math.max(0, i - side), i + side + 1);
  const dew = s.rs != null && s.td != null ? s.rs - s.td : null;
  const cut = useMemo(() => (w[0] > 100 ? abSensor(s, w[0]) : ''), [s, w]), freeze = useMemo(() => (w[1] > 60 ? abScale(s, w[1]) : ''), [s, w]);
  const show = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!chart) return;
    const q = chart.read(e.clientX - e.currentTarget.getBoundingClientRect().left), u = e.currentTarget.querySelector('.abx-cur');
    setRead(q.text); u?.setAttribute('visibility', 'visible'); u?.setAttribute('transform', `translate(${q.x} 0)`);
  };
  const svg = useMemo(() => html(chart?.svg ?? ''), [chart]);
  return (
    <main className="abx-point">
      <section className="abx-head is-wide"><Sign look={abLook(M, null, r)} small /><div><h1>{s.n}</h1>
        <p>{abClsWord(s)}. {[s.h != null ? `${Math.round(s.h)} m hoch` : '', s.dir ? `Fahrbahn Richtung ${TOWARDS[s.dir] ?? s.dir}` : ''].filter(Boolean).map((x) => `${x}. `).join('')}{s.cls === 'nodata' ? 'Gerade kommt kein gültiger Wert.' : `Gemessen um ${abTime(s.t)} Uhr.`}</p></div></section>
      <section className="abx-mast" ref={mast} {...html(cut)} />
      <section className="abx-box">
        <h2>{abClsState(s.cls) === 'ice' ? 'Es kann glatt sein' : s.rs != null && s.rs < 0 ? 'Fahrbahn unter null' : s.rs != null && s.rs < 2 ? 'Nah am Gefrierpunkt' : 'Abstand zum Gefrieren'}</h2>
        <p>{s.rs == null ? 'Ohne Fahrbahntemperatur lässt sich der Abstand zum Gefrieren nicht angeben.' : `Die Fahrbahn liegt ${abVal(Math.abs(s.rs))} Grad ${s.rs >= 0 ? 'über' : 'unter'} dem Gefrierpunkt${dew != null ? ` und ${abVal(Math.abs(dew))} Grad ${dew >= 0 ? 'über' : 'unter'} dem Taupunkt` : ''}.`}</p>
        <div ref={line} {...html(freeze)} />
        <p>Reif entsteht, wenn die Fahrbahn unter 0 °C und unter dem Taupunkt liegt. Nässe gefriert ab 0 °C.</p>
        <dl className="abx-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </section>
      <section className="abx-box is-wide">
        <div className="abx-bar"><h2>24 Stunden zurück, 48 voraus</h2><div className="abx-leg">{[['#B0561F', 'Fahrbahn'], ['#2F74B5', 'Luft'], ['#6E8F1E', 'Taupunkt']].map(([c, n]) => <span key={n}><i style={vars({ '--c': c })} />{n}</span>)}<span><i className="is-dash" style={vars({ '--c': '#5C5447' })} />berechnet</span></div></div>
        <div className="abx-read" aria-live="polite">{rings === undefined ? 'Der Verlauf wird geladen …' : loading && !own ? 'Die Vorhersage wird geladen …' : read}</div>
        <div ref={course} className="abx-course" onPointerMove={show} onPointerDown={show} {...svg} />
        <Key of={[['dry', 'trocken'], ['wet', 'nass'], ['ice', 'Glätte möglich']]}><span><i className="is-nd" />Zustand nicht bekannt</span></Key>
      </section>
      <section className="abx-box is-wide"><h2>Messpunkte davor und danach</h2>
        <div className="abx-nb" style={vars({ '--n': nb.length, '--g': `linear-gradient(90deg,${nb.map((q, j) => `${abPaper(abClsState(q.cls))} ${(j / nb.length) * 100}% ${((j + 1) / nb.length) * 100}%`).join(',')})` })}>
          {nb.map((q) => <Go key={q.id} to={abPointUrl(r.id, q.id)} aria-current={q.id === s.id ? 'true' : undefined}><b>{abDeg(q.rs)}</b><i style={vars({ '--p': abTempColor(q.rs) })} /><span>{q.n}</span><small>{q.id === s.id ? 'hier' : q.c === s.c ? `${Math.round(Math.abs(q.k - s.k))} km ${row.indexOf(q) < i ? 'davor' : 'weiter'}` : 'anderes Teilstück'}</small></Go>)}</div>
      </section>
      <section className="is-wide abx-links"><Go to={`${abRoadUrl(s.c.id)}?st=${encodeURIComponent(s.id)}`}>Alle Angaben dieser Anlage: jeder Sensor, Prüfung, Vorhersage</Go></section>
    </main>
  );
}
