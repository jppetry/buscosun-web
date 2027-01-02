/**
 * Airport weather — the page: a map with all airports of Germany, Austria and Switzerland, a list, the latest landings, and one airport
 * in six parts. Built like the other maps: logo on the left back to the start page, sharing on the right, the views at the foot.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FeatureRail } from '../nav/featureRail';
import { useAppNav } from '../router/useAppNav';
import ShareButton from '../share/ShareButton';
import { ApDossier } from './ApDossier';
import { Arrow, Plane, Plate, Wx } from './apDraw';
import { ApFeed, ApList } from './ApLists';
import { ApMap, type MapView } from './apMap';
import { useAirports, useRain } from './apData';
import { rankAps, type Ap } from './apModel';
import { rainAt, rainPicture } from './apRain';
import { AP_MODES, buildApUrl, type ApMode, type ApView } from './apUrl';
import { clock, kmh, nf, r10, type Lv } from './apWeather';
import type { HdStack } from '../nowcast/hd/hdStack';
import './ap.css';

const useWide = (q: string): boolean => { const [on, set] = useState(() => window.matchMedia(q).matches); useEffect(() => { const m = window.matchMedia(q), f = () => set(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]); return on; };
const VIEWS = [
  { v: { v: 'karte', mode: 'wetter' } as ApView, name: 'Karte', d: 'M4 9l8-4 8 4 8-4v18l-8 4-8-4-8 4zM12 5v18M20 9v18' },
  { v: { v: 'flughaefen' } as ApView, name: 'Flughäfen', d: 'M6 28h20M9 28V12h14v16M6 12h20M11 12l2-7h6l2 7M14 28v-6h4v6' },
  { v: { v: 'landungen', k: 'L' } as ApView, name: 'Landungen', d: 'M5 27h22M4.5 9l4 1.2 2.2 3.6 5 1.4L14 5l3.5 1 6 10.5 3 .9c1.8.6 2.2 3.6-1 2.8L8 15.5z' },
];
/** What a button on the map shows in each mode: level, drawing, text. */
function face(a: Ap, mode: ApMode, rain: HdStack | null): { l: Lv; i: React.ReactNode; t: string } {
  const m = a.now;
  if (mode === 'radar') { const r = rain ? rainAt(rain, a.lo, a.la) : null, wet = !!r && r.mm >= 0.1; return { l: wet ? (r.mm >= 4 ? 2 : r.mm >= 1 ? 1 : 0) : 0, i: null, t: wet ? nf(r.mm, 1) : '' }; }
  if (mode === 'wind') return m.ff == null ? { l: 0, i: null, t: '' } : { l: Math.max(a.v.r.cross, a.v.r.gust) as Lv, i: <Arrow dd={m.dd} c="#2C2A26" />, t: String(kmh(a.v.s)) };
  if (mode === 'wolken') return { l: a.v.r.cloud, i: null, t: m.blind ? 'Nebel' : m.base != null ? `${r10(m.base)} m` : m.sky ? (a.lowest && m.cl[0] ? `${r10(m.cl[0][1])} m` : 'frei') : '' };
  return { l: a.v.l, i: <Wx m={m} />, t: m.t == null ? '' : `${nf(Math.round(m.t))}°` };
}

let lastView: MapView | null = null;   // the map comes back as it was left
function MapPart({ aps, mode, open, at }: { aps: Ap[]; mode: ApMode; open: (id: string) => void; at: number | null }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), map = useRef<ApMap | null>(null), btn = useRef(new Map<string, HTMLButtonElement>()), { stack } = useRain(mode === 'radar' ? 'now' : 'none'), rain = mode === 'radar' && stack ? stack : null, pic = useMemo(() => (rain ? rainPicture(rain) : null), [rain]);
  useEffect(() => { const m = map.current = new ApMap(box.current!, cv.current!, lastView); return () => { lastView = m.view() ?? lastView; m.close(); map.current = null; }; }, []);
  useEffect(() => { map.current?.set(aps.flatMap((a) => { const b = btn.current.get(a.id); return b ? [{ a, b }] : []; }), pic); }, [aps, mode, pic]);
  useEffect(() => { let on = true; void document.fonts?.ready.then(() => { if (on) map.current?.set(aps.flatMap((a) => { const b = btn.current.get(a.id); return b ? [{ a, b }] : []; }), pic); }); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rough = useMemo(() => rankAps(aps).filter((a) => a.v.l > 0).slice(0, 5), [aps]), unit = { radar: 'mm/h', wind: 'km/h', wetter: '', wolken: 'Untergrenze' }[mode];
  return <div className="ap-map" ref={box}><canvas ref={cv} aria-hidden="true" /><h1 className="ap-vh" tabIndex={-1}>Flughafenwetter</h1>
    <div className="ap-mks">{aps.map((a) => { const f = face(a, mode, rain); return <button key={a.id} type="button" className="ap-mk" data-l={f.l} title={`${a.city}: ${a.v.text}`} aria-label={`${a.city}: ${a.v.text}${f.t ? `, ${f.t}${mode === 'wind' ? ' km/h' : ''}` : ''}`} ref={(b) => { if (b) btn.current.set(a.id, b); else btn.current.delete(a.id); }} onClick={() => { if (!map.current?.moved) open(a.id); }}><em><Plane /></em>{f.t && <span>{f.i}<i>{f.t}</i></span>}<b>{a.p.iata}</b></button>; })}</div>
    <div className="ap-leg"><span data-l="0"><i />ruhig</span><span data-l="1"><i />spürbar</span><span data-l="2"><i />rau</span>{unit && <span className="un">{unit}</span>}{mode === 'radar' && !rain ? <span>{stack === false ? 'kein Radarbild' : 'lädt …'}</span> : at ? <span className="st">{clock(mode === 'radar' && rain ? rain.now : at)}</span> : null}</div>
    <div className="ap-zoom"><button type="button" aria-label="Näher" onClick={() => map.current?.glide(1.8)}>+</button><button type="button" aria-label="Weiter weg" onClick={() => map.current?.glide(1 / 1.8)}>−</button></div>
    <aside className="ap-auf"><h2>Gerade auffällig</h2><div>{rough.map((a) => <button key={a.id} type="button" className="ap-au" onClick={() => open(a.id)}><Plate a={a} /><span><b>{a.city}</b><small>{a.v.text}</small></span></button>)}{!rough.length && <p>Überall ruhiges Flugwetter.</p>}</div></aside>
    <small className="ap-credit">Sentinel-2 cloudless, EOX</small></div>;
}

export interface ApPageProps { view: ApView; go: (url: string, replace?: boolean) => void; lost: React.ReactNode }
export default function ApPage({ view, go, lost }: ApPageProps) {
  const nav = useAppNav(), D = useAirports(), wide = useWide('(min-width: 761px)'), rail = useWide('(min-width: 1100px)'), a = view.v === 'flughafen' ? D.aps.find((x) => x.id === view.id) : undefined, root = useRef<HTMLDivElement>(null), from = useRef<ApView>(VIEWS[0].v);
  if (view.v !== 'flughafen') from.current = view;
  const key = view.v === 'flughafen' ? view.id : view.v, first = useRef(true);
  const open = useCallback((id: string) => go(buildApUrl({ v: 'flughafen', id, tab: 'jetzt' })), [go]);
  // A new view tells its name to screen readers; the first one is announced by the browser itself. The router keeps the scroll position.
  useEffect(() => { if (first.current) { first.current = false; return; } root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }); }, [key]);
  const at = useMemo(() => { const t = D.aps.flatMap((x) => [x.from.wind?.at ?? 0, x.from.vis?.at ?? 0]).filter(Boolean); return t.length ? Math.max(...t) : null; }, [D.aps]);
  const title = a ? `Flughafenwetter ${a.city} (${a.p.iata}) | buscosun` : view.v === 'flughaefen' ? 'Alle Flughäfen: Wetter jetzt | buscosun' : view.v === 'landungen' ? 'Landungen und gemessener Wind | buscosun' : null;
  useEffect(() => { if (title) document.title = title; }, [title]);
  if (view.v === 'flughafen' && D.state === 'ready' && !a) return <>{lost}</>;
  const back = { karte: 'Zur Karte', flughaefen: 'Zu den Flughäfen', landungen: 'Zu den Landungen', flughafen: '' }[from.current.v], cur = view.v === 'flughafen' ? from.current.v : view.v;
  return <div className="ap" data-v={view.v} ref={root}>
    {rail && <FeatureRail active="airport" onOpenFeature={(f) => nav.openFeature(f)} onHome={nav.goHome} navClass="ap-rail" btnClass="ap-rail-btn" activeClass="is-active" spacerClass="ap-rail-spacer" />}
    <div className="ap-page">
      <header className="ap-head"><a className="ap-logo" href="/" aria-label="Zur Startseite" onClick={(e) => { e.preventDefault(); nav.goHome(); }}><img src="/buscosun-mark.svg" width="24" height="24" alt="" /><b>buscosun</b></a><span className="ap-title">Flughafenwetter</span>
        <div className="ap-mid">{view.v === 'karte' ? <div className="ap-seg" role="group" aria-label="Was die Karte zeigt">{AP_MODES.map((m) => <button key={m.id} type="button" aria-pressed={m.id === view.mode} onClick={() => go(buildApUrl({ v: 'karte', mode: m.id }), true)}>{m.name}</button>)}</div> : view.v === 'flughafen' ? <button type="button" className="ap-back" onClick={() => go(buildApUrl(from.current))}>{back}</button> : <b>Flughafenwetter</b>}</div>
        {at && <span className="ap-stand">Stand {clock(at)} Uhr</span>}<ShareButton className="ap-share" compact /></header>
      <main className="ap-main">{D.state === 'failed' ? <div className="ap-wrap"><h1>Flughafenwetter</h1><p className="ap-lead">Die Daten der Flughäfen sind gerade nicht abrufbar.</p><button type="button" className="ap-ghost" onClick={D.retry}>Noch einmal versuchen</button></div>
        : view.v === 'karte' ? <MapPart aps={D.aps} mode={view.mode} open={open} at={at} />
          : D.state === 'loading' ? <div className="ap-wrap"><p className="ap-lead" role="status">Das Wetter der Flughäfen wird geladen …</p></div>
            : view.v === 'flughaefen' ? <ApList aps={D.aps} open={open} /> : view.v === 'landungen' ? <ApFeed aps={D.aps} k={view.k} now={D.now} off={D.flightsOff} onKind={(k) => go(buildApUrl({ v: 'landungen', k }), true)} open={open} />
              : a ? <ApDossier a={a} now={D.now} tab={view.tab} onTab={(tab) => go(buildApUrl({ v: 'flughafen', id: a.id, tab }), true)} wide={wide} /> : null}</main>
      <nav className="ap-bar" aria-label="Ansicht">{VIEWS.map((x) => <button key={x.name} type="button" aria-current={x.v.v === cur ? 'page' : undefined} onClick={() => go(buildApUrl(x.v))}><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={x.d} /></svg>{x.name}</button>)}</nav>
    </div></div>;
}
