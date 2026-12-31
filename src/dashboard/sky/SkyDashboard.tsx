/**
 * The place dashboard since 31.12.2026 (audit/dashboard.md §14, Jan: „Richtig so baue direkt auf Main ein"): the sky over the
 * place, one ribbon of time that moves everything, one sentence per day. It draws `DashboardVM` and adds no source of its own
 * except the height tiles for the skyline. The former page stays reachable as „Ausführliche Ansicht" (`?db=alt`).
 */
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import './sky.css';
import { FeatureRail } from '../../nav/featureRail';
import ShareButton from '../../share/ShareButton';
import type { Location } from '../../types';
import { DashSearch } from '../DashSearch';
import { DayDetail } from '../dayDetail';
import { hhmm, localParts, num } from '../format';
import type { DashboardVM, DayHour, WarningVM } from '../model/types';
import { NowcastDetail } from '../nowcastDetail';
import ViewToggle, { ViewBar, type DashboardView as View } from '../ViewToggle';
import { Days, Lanes, levelStyle, PX, RibbonSvg, ribbonScale, Sheet } from './parts';
import { sunAt, sunDay } from './skyAstro';
import { keptSkyline, loadSkyline, skylineAt, type Skyline } from './skyline';
import { cover, dayLanes, dayLine, deg, H, kmh, midnight, near50, skyDays, skyHours, skyWord, snowShare, sunny, trendFrom, warnHeight, wetWord, windFrom } from './skyModel';
import { SkyScene, type SceneState } from './skyScene';
import { loadTown, type Town } from './skyTown';
import { townHalf } from './skyTownDraw';
import { MoreValues } from './tiles';

const MiniMap = lazy(() => import('../MiniMap'));
const DAYS_FOLDED = 7, WIDE = 700;

interface Props {
  vm: DashboardVM; place: Location | null; mapGo: boolean; radarRef: RefObject<HTMLElement | null>;
  onSelectView: (v: View) => void; onSelectLocation: (l: Location) => void; onBack: () => void; onOpenFeature?: (id: string) => void; onRetry: () => void; onDetailed: () => void;
}

/** Scene values between two hours. */
function sceneAt(hs: DayHour[], pos: number, nowMs: number, lat: number, lon: number, upAz: number): SceneState {
  const i = Math.floor(pos + 1e-6), f = pos - i, a = hs[i], b = hs[Math.min(hs.length - 1, i + 1)], at = (g: (h: DayHour) => number) => g(a) + (g(b) - g(a)) * f;
  const ms = Math.max(nowMs, a.t + f * H), near = f < 0.5 ? a : b;
  let snowline: number | null = null;
  for (let k = 0; k < 14 && snowline == null; k++) snowline = hs[i - k]?.snowline ?? hs[i + k]?.snowline ?? null;
  const fresh = hs.slice(Math.max(0, i - 24), i + 1).reduce((s, h) => s + (h.pr ?? 0) * snowShare(h), 0);
  return {
    ms, noon: midnight(ms) + 12 * H, lat, lon, upAz, snowline, temp: at((h) => h.t50 as number), rain: at((h) => h.pr ?? 0), snow: at(snowShare),
    low: at((h) => cover(h, 'clcl')), mid: at((h) => cover(h, 'clcm')), high: at((h) => cover(h, 'clch')), sunny: at((h) => sunny(h.clct)), wind: at((h) => h.w50 ?? 0), dir: near.dir, white: fresh >= 1 && (near.t50 ?? 9) < 1.5,
  };
}

export default function SkyDashboard({ vm, place, mapGo, radarRef, onSelectView, onSelectLocation, onBack, onOpenFeature, onRetry, onDetailed }: Props) {
  const lat = place?.lat ?? 0, lon = place?.lon ?? 0, elev = vm.terrain.hOrt, nowMs = vm.nowMs, name = vm.top.place.t;
  const hourKey = Math.floor(nowMs / H);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hs = useMemo(() => skyHours(vm.zone.days, nowMs), [vm.zone.days, hourKey]);
  const days = useMemo(() => skyDays(hs, vm.zone.days), [hs, vm.zone.days]);
  const ready = hs.length > 1 && !!place;

  // The skyline: at once when this browser knows the place, otherwise after the page is complete.
  const [skyline, setSkyline] = useState<Skyline | null>(null);
  useEffect(() => { setSkyline(place ? keptSkyline(lat, lon) : null); }, [place, lat, lon]);
  useEffect(() => {
    if (!mapGo || !place || skyline) return;
    const ac = new AbortController();
    loadSkyline(lat, lon, elev, ac.signal).then((s) => { if (s && !ac.signal.aborted) setSkyline(s); }).catch(() => { /* stays flat, said under „Quellen" */ });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapGo, place, lat, lon]);
  const suns = useMemo(() => days.map((d) => sunDay(d.from, d.to, lat, lon, (az) => skylineAt(skyline, az))), [days, lat, lon, skyline]);

  // ---- the chosen moment: the ribbon's scroll position; kept as a time, because the line moves on every hour ----
  const [hour, setHour] = useState(0);
  const h = Math.min(hour, Math.max(0, hs.length - 1));
  const scr = useRef<HTMLDivElement>(null), dot = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), scene = useRef<SkyScene | null>(null), root = useRef<HTMLDivElement>(null);
  const chosen = useRef<number | null>(null), anim = useRef(0);
  const [width, setWidth] = useState(0);
  const scale = useMemo(() => (hs.length ? ribbonScale(hs, width) : null), [hs, width]);
  const paint = useCallback(() => {
    if (!scr.current || !scale || !hs.length) return;
    if (Math.abs((root.current?.clientWidth ?? width) - width) > 1) return; // just resized: the browser may have moved the ribbon, the layout effect puts it back
    const pos = Math.max(0, Math.min(hs.length - 1, scr.current.scrollLeft / PX)), i = Math.floor(pos + 1e-6), day = days.findIndex((d) => i < d.b);
    const s = sceneAt(hs, pos, nowMs, lat, lon, suns[Math.max(0, day)]?.upAz ?? 90);
    scene.current?.set(s);
    if (dot.current) dot.current.style.top = `${scale.y(s.temp) - 8}px`;
    chosen.current = pos < 0.5 ? null : hs[0].t + pos * H;
    setHour(Math.round(pos));
  }, [hs, days, suns, scale, width, nowMs, lat, lon]);
  const paintRef = useRef(paint);
  paintRef.current = paint;

  useEffect(() => {
    if (!canvas.current) return;
    let s: SkyScene;
    try { s = new SkyScene(canvas.current); } catch { return; } // no 2D canvas: the plain sky colour stays
    scene.current = s;
    paintRef.current();
    return () => { s.destroy(); scene.current = null; };
  }, []);
  // The real place: after the page is complete, and never on a data-saving connection (then a drawn village).
  const [town, setTown] = useState<Town | 'village' | null>(null), townWidth = Math.ceil(width / 400) * 400;
  useEffect(() => { setTown(null); }, [place, lat, lon]);
  useEffect(() => {
    if (!mapGo || !place || !townWidth) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) { setTown('village'); return; }
    const ac = new AbortController();
    loadTown(lat, lon, townHalf(townWidth, canvas.current?.clientHeight || 430), ac.signal).then((t) => { if (!ac.signal.aborted) setTown(t); }).catch(() => { if (!ac.signal.aborted) setTown((t) => t ?? 'village'); });
    return () => ac.abort();
  }, [mapGo, place, lat, lon, townWidth]);
  useEffect(() => { scene.current?.setTown(town); }, [town]);
  const real = town && town !== 'village' ? town : null;
  const hadLine = useRef(false);
  useEffect(() => { scene.current?.setSkyline(skyline, hadLine.current || !mapGo); hadLine.current = !!skyline; }, [skyline, mapGo]);
  useEffect(() => {
    if (!root.current) return;
    const ro = new ResizeObserver((e) => setWidth(Math.round(e[0].contentRect.width)));
    ro.observe(root.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { chosen.current = null; if (scr.current) scr.current.scrollLeft = 0; }, [lat, lon]);
  useLayoutEffect(() => {
    if (scr.current && hs.length) scr.current.scrollLeft = chosen.current == null ? 0 : ((chosen.current - hs[0].t) / H) * PX;
    paint();
  }, [paint, hs, width]);

  const go = useCallback((i: number) => {
    cancelAnimationFrame(anim.current);
    const el = scr.current;
    if (!el) return;
    const a = el.scrollLeft, b = i * PX;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.scrollLeft = b; return; }
    let t0 = 0;
    const step = (t: number) => { t0 ||= t; const f = Math.min(1, (t - t0) / 700); el.scrollLeft = a + (b - a) * (1 - (1 - f) ** 3); if (f < 1) anim.current = requestAnimationFrame(step); };
    anim.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const day = days.find((d) => h < d.b) ?? days[0], wide = width >= WIDE, trend = trendFrom(days);
  const onDay = useCallback((i: number) => {
    const d = days[i];
    if (!d) return;
    const noon = hs.findIndex((x) => x.t >= d.from + 12 * H);
    go(i === 0 ? 0 : noon < 0 ? d.a : noon);
    if (!wide) window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [days, hs, go, wide]);

  const [allDays, setAllDays] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  const [detail, setDetail] = useState<number | null>(null);
  const [radar, setRadar] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const remember = () => { opener.current = document.activeElement as HTMLElement | null; };

  const cur = hs[h], label = name ? `${name}${vm.top.elev.t && width >= WIDE ? `, ${vm.top.elev.t}` : ''}` : 'Ort suchen …';
  const line = day && dayLine(hs, day, trend), lanes = useMemo(() => (day && suns[day.i] ? dayLanes(hs, day, suns[day.i]) : []), [hs, day, suns]);
  const dayTitle = day ? day.name : '', hourText = cur ? `${localParts(cur.t).h} Uhr` : '', now = h === 0;
  const word = cur ? skyWord(cur, sunAt(Math.max(cur.t, now ? nowMs : 0), lat, lon).alt < -1) : '';
  const late = Math.min(useDeferredValue(h), Math.max(0, hs.length - 1)), lateDay = days.find((d) => late < d.b) ?? days[0];
  const detailDay = day && cur ? vm.zone.days.findIndex((d) => d.key === localParts(cur.t).dayKey && d.detail) : -1;

  return (
    <div className="dbd-root">
      <div className="dbd-shell">
        <FeatureRail active="map2d" onOpenFeature={(id) => onOpenFeature?.(id)} onHome={onBack} navClass="mdk-rail" btnClass="mdk-rail-btn" activeClass="is-active" homeBtnClass="mdk-rail-btn mdk-rail-bottom" />
        <div className="dbd-shell-main">
          <div className="sky" ref={root}>
            <h1 className="sky-vh">{name ? `Wetter in ${name}` : 'Wetter-Dashboard'}</h1>
            <div className="sky-scene">
              <canvas ref={canvas} role="img" aria-label={`${real ? 'Gezeichneter Blick von Norden über den Ort' : 'Gezeichneter Himmel über dem Ort, Blick'} nach Süden${skyline ? ' mit dem echten Horizont' : ''}`} />
              {cur && (
                <div className="sky-say">
                  <time dateTime={new Date(cur.t).toISOString()}>{now ? 'Jetzt' : `${dayTitle}, ${hourText}`}</time><b>{deg(cur.t50)}</b><strong>{word}</strong>
                </div>
              )}
              {ready && <><span className="sky-az" style={{ left: '25%' }}>Südost</span><span className="sky-az" style={{ left: '50%' }}>Süd</span><span className="sky-az" style={{ left: '75%' }}>Südwest</span></>}
              {real && <a className="sky-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>}
              {ready && !now && <button type="button" className="sky-now" onClick={() => go(0)}>Jetzt</button>}
            </div>
            <header className="sky-top">
              <button type="button" className="sky-home" onClick={onBack} aria-label="Zur Startseite"><img src="/buscosun-mark.svg" width={24} height={24} alt="" /></button>
              <ViewToggle active="dashboard" onSelect={onSelectView} />
              <DashSearch label={label} onSelect={onSelectLocation} />
              <ShareButton className="sky-share" compact />
            </header>

            {vm.status === 'noplace' ? <p className="sky-line">Wähle oben einen Ort. Dann siehst du hier den Himmel und die Vorhersage für genau diesen Punkt.</p>
              : !ready || !cur || !day || !line || !scale ? (
                vm.status === 'loading' ? <p className="sky-line" aria-busy="true">Die Vorhersage wird geladen …</p> : (
                  <div className="sky-line">
                    <p>Die Vorhersage ist gerade nicht erreichbar.</p>
                    <button type="button" className="sky-btn" onClick={onRetry}>Erneut versuchen</button>
                    {vm.error && <small>{vm.error}</small>}
                  </div>
                )
              ) : (
                <>
                  <WarnStrip vm={vm.warning} onOpen={() => setWarnOpen(true)} />
                  <p className="sky-line">{line.text}</p>
                  <div className="sky-rib">
                    <div
                      ref={scr} className="sky-scr" tabIndex={0} role="slider" aria-label="Uhrzeit wählen" aria-valuemin={0} aria-valuemax={hs.length - 1} aria-valuenow={h}
                      aria-valuetext={`${now ? 'Jetzt' : `${dayTitle} ${hourText}`}, ${deg(cur.t50)}, ${word}`}
                      onScroll={paint}
                      onPointerDown={(e) => { cancelAnimationFrame(anim.current); drag.current = e.pointerType === 'mouse' ? { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false } : null; if (drag.current) e.currentTarget.setPointerCapture(e.pointerId); }}
                      onPointerMove={(e) => { const d = drag.current; if (!d || !(e.buttons & 1)) return; if (Math.abs(e.clientX - d.x) > 3) d.moved = true; if (d.moved) e.currentTarget.scrollLeft = d.left - (e.clientX - d.x); }}
                      onClick={(e) => { if (drag.current?.moved) return; const el = e.currentTarget; go(Math.max(0, Math.min(hs.length - 1, Math.round((el.scrollLeft + e.clientX - el.getBoundingClientRect().left - scale.pinX) / PX)))); }}
                      onKeyDown={(e) => {
                        const k = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: 24, PageUp: -24, Home: -hs.length, End: hs.length } as Record<string, number>)[e.key];
                        if (!k) return;
                        e.preventDefault();
                        go(Math.max(0, Math.min(hs.length - 1, h + k)));
                      }}
                    >
                      <RibbonSvg hs={hs} days={days} suns={suns} width={width} scale={scale} />
                    </div>
                    <div className="sky-pin" style={{ left: scale.pinX - 1 }}><i ref={dot} /></div>
                  </div>
                  <dl className="sky-facts">
                    <div><dd>{cur.pr == null ? '–' : cur.pr >= 0.05 ? `${num(cur.pr, 1)} mm` : '0 mm'}</dd><dt>{`${wetWord(cur)}${cur.pWet != null ? `, Chance ${num(cur.pWet * 100)} %` : ' je Stunde'}`}</dt></div>
                    <div><dd>{kmh(cur.w50) ?? '–'} km/h</dd><dt>{cur.dir != null ? `Wind aus ${windFrom(cur.dir)}` : 'Wind, Richtung unklar'}</dt></div>
                    <div><dd>{kmh(cur.gust) ?? '–'} km/h</dd><dt>stärkste Böen</dt></div>
                    {cur.snowline != null ? <div><dd>{near50(cur.snowline)}</dd><dt>Schneegrenze</dt></div> : <div><dd>{num(cur.clct) ?? '–'} %</dd><dt>Wolken</dt></div>}
                  </dl>
                </>
              )}

            <main className="sky-main">
              {ready && cur && day && line && suns[day.i] && (
                <>
                  <section className="sky-a">
                    <h2>{dayTitle} auf einen Blick</h2>
                    <small className="sky-trust">{line.trust}{vm.warning.state === 'none' ? ' Keine amtliche Warnung für diesen Ort.' : ''}</small>
                    <Lanes day={day} sun={suns[day.i]} lanes={lanes} knownFrom={hs[day.a].t} markMs={now ? nowMs : cur.t} />
                    {detailDay >= 0 && <button type="button" className="sky-btn" onClick={() => { remember(); setDetail(detailDay); }}>Stunde für Stunde</button>}
                  </section>
                  <section className="sky-b">
                    <h2>{days.length} Tage</h2>
                    <Days days={days} trend={trend} current={day.i} limit={wide || allDays ? days.length : DAYS_FOLDED} onDay={onDay} />
                    {!wide && days.length > DAYS_FOLDED && <button type="button" className="sky-btn" aria-expanded={allDays} onClick={() => setAllDays((x) => !x)}>{allDays ? 'Nur 7 Tage zeigen' : `Alle ${days.length} Tage zeigen`}</button>}
                  </section>
                </>
              )}
              {vm.status !== 'noplace' && (
                <section className="sky-c" ref={radarRef}>
                  <Radar vm={vm} onDetail={() => { remember(); setRadar(true); }} />
                  {place && (
                    <div className="sky-map dbd-minimap">
                      {mapGo && <Suspense fallback={null}><MiniMap key={`${place.country}:${lat}:${lon}`} place={{ name: place.name, lat, lon, country: place.country }} /></Suspense>}
                      <button type="button" onClick={() => onSelectView('karte')}><span>Karte öffnen</span></button>
                    </div>
                  )}
                </section>
              )}
              {ready && lateDay && suns[lateDay.i] && <MoreValues vm={vm} hs={hs} hour={late} day={lateDay} days={days} suns={suns} skyline={skyline} lat={lat} lon={lon} elev={elev} />}
              <details className="sky-src">
                <summary>Quellen und Rechenweg</summary>
                <p>Vorhersage: buscosun Fusion{vm.top.run.t ? `, Lauf ${vm.top.run.t}` : ''}. {skyline ? 'Horizont: aus Höhendaten berechnet, 40 m über dem Ort, Höhen zur besseren Sichtbarkeit überhöht.' : 'Horizont: flach gezeichnet, solange keine Höhendaten geladen sind.'} {real ? 'Ort: Häuser, Kirchen, Wege, Wald und Gewässer nach OpenStreetMap (Kacheln von OpenFreeMap, © OpenMapTiles), von Norden gesehen auf echtem Gelände, steile Hänge abgeflacht. Farben, Fenster und Bäume sind gezeichnet, fehlende Haushöhen und Kirchtürme angenommen.' : 'Ort: ein gezeichnetes Dorf, solange die Gebäudedaten nicht geladen sind.'} Sonne und Mond: Stand berechnet, zu sehen nur bei genug Lücken in den Wolken. Wolkenformen: gezeichnet; wie viele Wolken in welcher Höhe zu sehen sind, folgt der Vorhersage. Weiß an den Bergen: Höhen über der vorhergesagten Schneefallgrenze, nicht die gemessene Schneedecke.</p>
                <p>{vm.footer}</p>
              </details>
              {vm.status !== 'noplace' && <button type="button" className="sky-btn sky-old" onClick={onDetailed}>Ausführliche Ansicht öffnen</button>}
            </main>
          </div>
        </div>
      </div>
      <ViewBar active="dashboard" onSelect={onSelectView} />
      {warnOpen && <Sheet title="Amtliche Warnungen" onClose={() => setWarnOpen(false)}><WarnList vm={vm.warning} name={name} elev={elev} /></Sheet>}
      {detail != null && vm.zone.days[detail] && <DayDetail days={vm.zone.days} index={detail} onIndex={setDetail} onClose={() => { setDetail(null); opener.current?.focus(); }} />}
      {radar && <NowcastDetail vm={vm.nowcastDetail} onClose={() => { setRadar(false); opener.current?.focus(); }} />}
    </div>
  );
}

function WarnStrip({ vm, onOpen }: { vm: WarningVM; onOpen: () => void }) {
  if (vm.state === 'none') return null;
  if (vm.state !== 'active') return <p className="sky-warn-off">{vm.state === 'loading' ? 'Amtliche Warnungen werden abgefragt …' : vm.state === 'error' ? 'Amtliche Warnungen sind gerade nicht abrufbar.' : `Amtliche Warnungen: ${vm.footer}`}</p>;
  const items = vm.items ?? [], top = items[0], q = warnHeight(top?.description);
  return (
    <button type="button" className="sky-warn" data-level={top?.level ?? 0} onClick={onOpen} aria-haspopup="dialog">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3zM12 10v4M12 17v.1" /></svg>
      <span>{items.length > 1 ? `${items.length} amtliche Warnungen` : 'Amtliche Warnung'}<em>{top?.headline ?? vm.quote}{q != null ? `, gilt oberhalb ${num(q)} m` : ''}</em></span>
      <svg width="10" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m2 2 7 7-7 7" /></svg>
    </button>
  );
}

function WarnList({ vm, name, elev }: { vm: WarningVM; name: string | null; elev: number | null }) {
  return (
    <>
      {(vm.items ?? []).map((w, i) => {
        const q = warnHeight(w.description);
        return (
          <article key={i} style={levelStyle(w.level)}>
            <b>{w.headline ?? 'Ohne Überschrift'}</b>
            {q != null && <mark>gilt oberhalb {num(q)} m{name && elev != null ? `, ${name} liegt auf ${num(elev)} m` : ''}</mark>}
            <p><small>{w.when}</small></p>
            {w.description && <p>{w.description}</p>}
            <p><small>Wortlaut: {w.sender}</small></p>
          </article>
        );
      })}
      {vm.note && <p><small>{vm.note}</small></p>}
    </>
  );
}

function Radar({ vm, onDetail }: { vm: DashboardVM; onDetail: () => void }) {
  const n = vm.nowcast;
  if (n.state !== 'ok' || !n.frames.length) return <div><h2>Radar</h2><p className="sky-mut">{n.state === 'loading' ? 'Das Regenradar wird geladen …' : n.headline.na ?? 'Für diesen Ort gibt es gerade kein Regenradar.'}</p></div>;
  const dry = n.frames.every((f) => f.mmh < 0.05);
  return (
    <div>
      <h2>{n.headline.t ?? 'Radar'}</h2>
      {dry ? <p className="sky-mut">Das Regenradar zeigt bis dahin nichts, was hierher zieht.</p> : <><div className="sky-rad" aria-hidden="true">{n.frames.map((f) => <i key={f.t} style={{ height: `${f.mmh < 0.05 ? 0 : Math.min(100, 18 + Math.sqrt(f.mmh) * 52)}%` }} />)}</div>
      <div className="sky-ends"><span>jetzt</span><span>{hhmm((n.fromMs + n.toMs) / 2)}</span><span>{hhmm(n.toMs)}</span></div></>}
      <button type="button" className="sky-btn" onClick={onDetail}>Radar genauer ansehen</button>
    </div>
  );
}
