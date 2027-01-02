/** Stargazing — the map: five nights on top, the clock below, what it shows on the left, sky, places and events on the right. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react';
import type { Location } from '../types';
import { useLocationSuggest } from '../useLocationSuggest';
import { clamp } from './snDraw';
import { chanceGrid, drawMap, mapView, SN_LEGEND, SN_WHOLE, type SnZoom } from './snDrawMap';
import { snEvents } from './snEvents';
import { roundStars, starCount } from './snDark';
import { kmBetween, sbAt } from './snLight';
import { stepsAt } from './snMapFile';
import { nightName, type SnJudge } from './snNight';
import { objectNow, objectsOf, dirName } from './snObjects';
import { eventKey, type SnDock, type SnScene } from './SnPage';
import { countryOf, COUNTRY_NAME, districtsOf, mapLatLon, mapXY, SN_KNOWN, type SnKnown } from './snPlaces';
import { judgeAt, rankDistricts, type SnRankIn } from './snRank';
import { skyAt } from './snSky';
import { snDate, snHm } from './snTime';
import { Clock, Dusk, Ico, NightBar, ObjIcon, Play, Row, Seg, Stars, stageWord } from './snUi';
import { SN_LAYERS } from './snView';

const nf = (x: number) => x.toLocaleString('de-DE');
const cut = (t: string) => { const [a, ...b] = t.split(','); return [a.trim(), b.map((x) => x.trim()).filter((x) => x && x !== a.trim()).slice(0, 2).join(', ')] as const; };
const plain = (t: string) => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** A street has the sky of its town: only shown when somebody types one. */
const STREET = /(stra(ß|ss)e|str\.|weg|gasse|platz|allee|\d)\s*$/i;

/** What the night brings at any point, read from the file of the map; `null` without a file. */
function useRank(s: SnScene): SnRankIn | null {
  const file = s.sky(s.night.dateISO);
  return useMemo(() => (file && s.light ? { light: s.light, date: s.night.dateISO, n: s.n, runMs: file.runMs, nowMs: s.nowMs, stepsAt: (a, b) => stepsAt(file.f, file.e, a, b) } : null), [file, s.light, s.night.dateISO, s.n, s.nowMs]);
}

export function Verdict({ s, go }: { s: SnScene; go: () => void }) {
  const limit = s.limitAt(s.ms), day = skyAt(s.at.lat, s.at.lon, s.ms).sun > -7, p = s.chanceOf(s.n)(s.ms), j = s.judge;
  return <>
    <div className="sn-vh"><div><b>{s.name}</b><div className="sn-sm">{j ? j.sentence : 'Vorhersage wird geladen …'}{j?.stage && s.night.bright && ' Ganz dunkel wird es nicht.'}</div></div>{j?.stage && s.city != null && <Stars n={j.stars} size={20} />}</div>
    <div className="sn-vals"><div className="sn-sm"><b>{p == null ? 'fehlt' : `${Math.round(p * 100)} %`}</b>Chance um {snHm(s.ms)} Uhr</div><div className="sn-sm"><b>{day || s.city == null ? '–' : `rund ${nf(roundStars(starCount(limit)))}`}</b>{day ? 'noch zu hell' : 'Sterne, wenn es klar ist'}</div></div>
    <button type="button" className="sn-go" onClick={go}>Himmel ansehen</button>
  </>;
}

function Search({ s, say }: { s: SnScene; say: (lat: number, lon: number) => SnJudge | null }) {
  const [q, setQ] = useState(''), [web, setWeb] = useState<Location[]>([]), k = plain(q.trim());
  useLocationSuggest(q, setWeb);
  const own = useMemo(() => {
    if (!s.places || k.length < 2) return [];
    const rank = (t: string) => { const m = plain(t); return m === k ? 3 : m.startsWith(k) ? 2 : m.split(/[\s-]/).some((w) => w.startsWith(k)) ? 1 : 0; };
    const towns = s.places.places.map((p) => ({ name: p.name, sub: p.district ?? COUNTRY_NAME[p.country as 'DE'], lat: p.lat, lon: p.lon, r: rank(p.name), size: p.population }));
    const areas = districtsOf(s.places).filter((d) => d.places.length > 1).map((d) => { const big = d.places.reduce((a, b) => (b.population > a.population ? b : a)); return { name: d.name, sub: `Landkreis oder Bezirk, größter Ort ${big.name}`, lat: big.lat, lon: big.lon, r: Math.max(rank(d.name), rank(d.name.replace(/^(Landkreis|Kreis|Bezirk) /, ''))) - 0.5, size: 0 }; });
    return [...towns, ...areas].filter((x) => x.r > 0).sort((a, b) => b.r - a.r || b.size - a.size).slice(0, 5);
  }, [s.places, k]);
  const more = web.map((l) => { const [name, sub] = cut(l.name); return { name, sub, lat: l.lat, lon: l.lon }; }).filter((l, i, all) => (STREET.test(q) || !STREET.test(l.name)) && !own.some((o) => kmBetween(o.lat, o.lon, l.lat, l.lon) < 3 && plain(o.name) === plain(l.name)) && all.findIndex((o) => o.name === l.name && kmBetween(o.lat, o.lon, l.lat, l.lon) < 2) === i);
  const hits = [...own, ...more].slice(0, 9);
  return <>
    <input className="sn-qs" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ort, Dorf oder Landkreis" aria-label="Ort, Dorf oder Landkreis suchen" autoComplete="off" />
    {k.length > 1 && <div className="sn-hits">{hits.map((h) => { const j = say(h.lat, h.lon); return <Row key={`${h.name}${h.lat}`} title={h.name} sub={<>{h.sub}{j && <><br />{j.sentence}</>}</>} right={j?.stage && <Stars n={j.stars} size={16} />} go={() => s.open({ page: 'place', at: { lat: h.lat, lon: h.lon, ...(h.sub.startsWith('Landkreis oder') ? {} : { name: h.name }) } })} />; })}
      {!hits.length && <p className="sn-sm">{s.places === undefined ? 'Wird gesucht …' : 'Nichts gefunden in Deutschland, Österreich und der Schweiz. Tipp die Stelle auf der Karte an.'}</p>}</div>}
  </>;
}

function Sky({ s }: { s: SnScene }) {
  const chance = s.chanceOf(s.n);
  const all = useMemo(() => objectsOf(s.at, s.night, s.limitAt, chance), [s.at, s.night, s.limitAt, chance]);
  return <SkyList s={s} all={all} />;
}
/** What stands in the sky at the chosen hour, then what comes later this night. */
export function SkyList({ s, all }: { s: SnScene; all: ReturnType<typeof objectsOf> }) {
  const limit = s.limitAt(s.ms), p = s.chanceOf(s.n)(s.ms), now = all.map((x) => ({ x, v: objectNow(x, s.at, s.ms, limit, snHm) })), high = (a: number) => (a > 55 ? 'sehr hoch' : a > 28 ? 'halbhoch' : 'tief');
  const seen = now.filter((r) => r.v.ok).sort((a, b) => b.x.o.worth - a.x.o.worth), later = now.filter((r) => !r.v.ok && r.x.windows.some((w) => w.a > s.ms)).sort((a, b) => a.x.windows.find((w) => w.a > s.ms)!.a - b.x.windows.find((w) => w.a > s.ms)!.a);
  return <>
    {p != null && p < 0.7 && seen.length > 0 && <p className="sn-sm">{p < 0.3 ? 'Wahrscheinlich verdecken Wolken fast alles. Das stünde dahinter:' : 'Ob die Wolken Lücken lassen, ist offen. Das stünde am Himmel:'}</p>}
    {!seen.length && <p className="sn-sm">Um diese Uhrzeit ist nichts zu sehen. Schieb die Uhr weiter in die Nacht.</p>}
    <div className="sn-list2">{seen.map(({ x, v }) => <Row key={x.o.id} icon={<ObjIcon o={x.o} />} title={x.o.name} sub={`${high(v.alt)} im ${dirName(v.az)}, ${Math.round(v.alt)}°${x.o.tool === 'Fernglas' ? ', mit Fernglas' : ''}`} go={() => s.open({ page: 'object', id: x.o.id })} />)}</div>
    {later.length > 0 && <><h3 className="sn-h">Später in dieser Nacht</h3><div className="sn-list2">{later.map(({ x, v }) => <Row key={x.o.id} dim icon={<ObjIcon o={x.o} />} title={x.o.name} sub={v.why} go={() => s.open({ page: 'object', id: x.o.id })} />)}</div></>}
  </>;
}

function Places({ s, rank, known }: { s: SnScene; rank: SnRankIn | null; known: readonly { k: SnKnown; j: SnJudge | null }[] }) {
  const [kind, setKind] = useState<'orte' | 'kreise'>('orte');
  const rows = useMemo(() => (kind === 'kreise' && rank && s.places ? rankDistricts(districtsOf(s.places), rank) : []), [kind, rank, s.places]);
  const to = (lat: number, lon: number, name?: string) => s.open({ page: 'place', at: { lat, lon, ...(name ? { name } : {}) } });
  return <>
    <Seg label="Art der Orte" items={[['orte', 'Bekannte Orte'], ['kreise', 'Landkreise']]} on={kind} pick={setKind} />
    <h2 className="sn-h2">{nightName(s.night, s.nowMs)}: am besten hier</h2>
    {!rank && <p className="sn-sm">{s.sky(s.night.dateISO) === undefined || s.light === undefined ? 'Wird geladen …' : 'Die Rangliste fehlt gerade. Einzelne Orte kannst du trotzdem ansehen.'}</p>}
    {kind === 'orte' ? [...known].sort((a, b) => (b.j?.score ?? 0) - (a.j?.score ?? 0)).map(({ k, j }) => <Row key={k.name} title={k.name} sub={j ? j.sentence : k.sub} right={j?.stage && <Stars n={j.stars} size={16} />} on={k.lat === s.at.lat && k.lon === s.at.lon} go={() => to(k.lat, k.lon)} />)
      : rows.map((r) => <Row key={r.key} title={r.name} sub={<>{r.judge.sentence}<br />Am dunkelsten: {r.dark.name}</>} right={<Stars n={r.judge.stars} size={16} />} go={() => to(r.dark.lat, r.dark.lon, r.dark.name)} />)}
    {kind === 'kreise' && rows.length > 0 && <p className="sn-sm">Die 25 besten Landkreise und Bezirke. Das Urteil gilt für einen Ort in der Mitte.</p>}
  </>;
}
function Dates({ s }: { s: SnScene }) {
  const day = Math.floor(s.nowMs / 86_400_000) * 86_400_000, list = useMemo(() => snEvents(Math.max(day, s.nowMs - 3_600_000), s.at.lat, s.at.lon), [day, s.at.lat, s.at.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  return <><h2 className="sn-h2">Die nächsten zwölf Monate</h2>{list.map((e) => <Row key={eventKey(e)} title={e.name} sub={`${snDate(e.dateISO)}${e.dateISO.slice(0, 4) === new Date(s.nowMs).toISOString().slice(0, 4) ? '' : ` ${e.dateISO.slice(0, 4)}`}, ${e.kind}`} go={() => s.open({ page: 'event', id: eventKey(e) })} />)}</>;
}

interface Props { s: SnScene; sheet: '' | 'dock' | 'layers'; setSheet: (x: '' | 'dock' | 'layers') => void; red: ReactNode }
export default function SnMap({ s, sheet, setSheet, red }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), [size, setSize] = useState<[number, number]>([0, 0]), [zoom, setZoom] = useState<SnZoom>(SN_WHOLE), moved = useRef(false), fingers = useRef(new Map<number, [number, number]>());
  const [w, h] = size, narrow = w < 700, file = s.sky(s.night.dateISO), layer = file === null ? 'licht' : s.view.layer, rank = useRank(s);
  const pad = useMemo(() => ({ t: narrow ? 118 : 126, b: narrow ? 276 : 104, x: narrow ? 14 : 40 }), [narrow]), V = useMemo(() => mapView(w, h, pad, zoom), [w, h, pad, zoom]);
  useLayoutEffect(() => {
    const el = box.current!, on = () => setSize([el.clientWidth, el.clientHeight]), o = new ResizeObserver(on);
    on(); o.observe(el);
    return () => o.disconnect();
  }, []);
  const known = useMemo(() => SN_KNOWN.map((k) => ({ k, j: rank && judgeAt(rank, k.lat, k.lon) })), [rank]);
  const good = known.filter((x) => x.j?.stage === 'gut').length;
  const big = useMemo(() => (s.places ? [...s.places.places].sort((a, b) => b.population - a.population) : []), [s.places]);
  const chance = useMemo(() => (file ? chanceGrid(file.f, file.e, s.ms) : null), [file, s.ms]);
  const marks = known.map(({ k, j }) => { const [x, y] = mapXY(k.lat, k.lon); return { k, j, x: V.x + x * V.s, y: V.y + y * V.s }; });
  const draw = useCallback(() => {
    if (canvas.current) drawMap(canvas.current, { view: V, layer, light: s.light ?? null, chance, ms: s.ms, zoom: zoom.z, places: big, keep: marks.map((m) => { const W = m.k.name.length * 8 + 20, r = m.k.label === 'r', l = m.k.label === 'l'; return [l ? m.x - W - 10 : r ? m.x - 10 : m.x - W / 2, m.y - 26, l ? m.x + 10 : r ? m.x + W + 10 : m.x + W / 2, m.y + 28]; }) });
  }, [V, layer, s.light, chance, s.ms, zoom.z, big]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = requestAnimationFrame(draw); return () => cancelAnimationFrame(t); }, [draw, size]);
  useEffect(() => { let on = true; void document.fonts?.ready.then(() => { if (on) draw(); }); return () => { on = false; }; }, [draw]);

  // --- zoom and drag
  const around = useCallback((f: number, px: number, py: number) => setZoom((q) => {
    const z = clamp(q.z * f, 1, 8), a = mapView(w, h, pad, q), mw = 189.8 * a.s, mh = 245 * a.s, u = (px - a.x) / mw, v = (py - a.y) / mh, k = z / q.z;
    if (z === 1) return SN_WHOLE;
    const fw = w - 2 * pad.x, fh = h - pad.t - pad.b;
    return { z, cx: u - (px - pad.x - fw / 2) / (mw * k), cy: v - (py - pad.t - fh / 2) / (mh * k) };
  }), [w, h, pad]);
  const slide = (dx: number, dy: number) => setZoom((q) => (q.z === 1 ? q : { z: q.z, cx: clamp(q.cx - dx / (189.8 * V.s), 0, 1), cy: clamp(q.cy - dy / (245 * V.s), 0, 1) }));
  useEffect(() => {
    // the whole area, so the wheel also works above a mark; not above bars and card
    const el = box.current!, on = (e: WheelEvent) => { if ((e.target as Element).closest('.sn-mt>*,.sn-mb>*')) return; e.preventDefault(); const r = el.getBoundingClientRect(); around(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [around]);
  const down = (e: PE<HTMLCanvasElement>) => { if (!fingers.current.size) moved.current = false; fingers.current.set(e.pointerId, [e.clientX, e.clientY]); e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: PE<HTMLCanvasElement>) => {
    const f = fingers.current, old = f.get(e.pointerId);
    if (!old) return;
    const dx = e.clientX - old[0], dy = e.clientY - old[1];
    if (f.size === 1) { if (!moved.current && Math.hypot(dx, dy) < 6) return; moved.current = true; slide(dx, dy); }
    else if (f.size === 2) { const other = [...f].find(([id]) => id !== e.pointerId)![1], r = e.currentTarget.getBoundingClientRect(), a = Math.hypot(old[0] - other[0], old[1] - other[1]), b = Math.hypot(e.clientX - other[0], e.clientY - other[1]); moved.current = true; if (a > 10) around(b / a, (e.clientX + other[0]) / 2 - r.left, (e.clientY + other[1]) / 2 - r.top); }
    f.set(e.pointerId, [e.clientX, e.clientY]);
  };
  const [note, setNote] = useState('');
  const up = (e: PE<HTMLCanvasElement>) => {
    const had = fingers.current.delete(e.pointerId);
    if (!had || moved.current || e.type === 'pointercancel') return;
    const r = e.currentTarget.getBoundingClientRect(), [lat, lon] = mapLatLon((e.clientX - r.left - V.x) / V.s, (e.clientY - r.top - V.y) / V.s);
    if (!countryOf(s.places ?? null, lat, lon)) { setNote('Die Sternennacht kennt nur Deutschland, Österreich und die Schweiz.'); return; }
    setNote(''); setSheet(''); s.open({ at: { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000 } });
  };
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(''), 4000); return () => window.clearTimeout(t); }, [note]);

  const pickNight = (i: number) => s.open({ date: i ? s.nights[i].dateISO : null });
  // the night with the best sum over the marks, once all files are there
  const best = useMemo(() => {
    const sums = s.nights.map((x, i) => { const f = s.sky(x.dateISO); return f && s.light ? SN_KNOWN.reduce((a, k) => a + (judgeAt({ light: s.light!, date: x.dateISO, n: i, runMs: f.runMs, nowMs: s.nowMs, stepsAt: (p, q) => stepsAt(f.f, f.e, p, q) }, k.lat, k.lon)?.score ?? 0), 0) : null; });
    return sums.every((x) => x != null) ? sums.indexOf(Math.max(...(sums as number[]))) : -1;
  }, [s.nights, s.sky, s.light, s.nowMs]);
  const [px, py] = mapXY(s.at.lat, s.at.lon), marked = SN_KNOWN.some((k) => k.lat === s.at.lat && k.lon === s.at.lon), legend = SN_LEGEND[layer];
  const tone = (j: SnJudge | null, k: SnKnown) => { if (layer === 'licht') { const b = s.light ? sbAt(s.light, k.lat, k.lon) : null; return b == null ? '#7F89A8' : b >= 21 ? '#FFD34D' : b >= 20 ? '#F0D9A4' : '#9AA2BC'; } return j?.stage === 'gut' ? '#FFD34D' : j?.stage === 'offen' ? '#D9C48F' : j?.stage ? '#7F89A8' : '#1B2450'; };
  const place = () => s.open({ page: 'place', at: s.at });
  const tabs: readonly (readonly [SnDock, string])[] = [['himmel', 'Am Himmel'], ['orte', 'Orte'], ['termine', 'Termine']];
  return (
    <main className="sn-main">
      <aside className={`sn-left${sheet === 'layers' ? ' is-open' : ''}`} aria-label="Was die Karte zeigt">
        <div className="sn-ph sn-shh"><b>Was die Karte zeigt</b><button type="button" className="sn-tg" onClick={() => setSheet('')}>Fertig</button></div>
        <h2 className="sn-h sn-dt">Karte zeigt</h2>
        {SN_LAYERS.map(([k, t, u]) => <button key={k} type="button" className="sn-lc" aria-pressed={layer === k} disabled={file === null && k !== 'licht'} onClick={() => s.open({ layer: k })}><b>{t}</b><span className="sn-sm">{u}</span><i style={{ background: SN_LEGEND[k][2] }} /></button>)}
        <h2 className="sn-h">So liest du sie</h2>
        <p className="sn-sm">Wo auf der Karte Sterne leuchten, sind sie auch am Himmel zu erwarten. Je grauer, desto eher liegen Wolken darüber. Orange ist das Licht der Städte.</p>
        <p className="sn-sm">Ein Karo ist ein Sternenpark, ein Kreis eine Stadt. Tipp auch irgendwo dazwischen, es geht an jedem Punkt.</p>
        <div className="sn-ph">{red}</div>
      </aside>
      <div className="sn-mapw" ref={box}>
        <canvas ref={canvas} role="img" aria-label="Karte: Chance auf klaren Himmel, Stadtlicht und sichtbare Sterne" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {w > 0 && marks.map(({ k, j, x, y }) => <button key={k.name} type="button" className={`sn-mk is-${k.label}${k.park ? ' is-park' : ''}${k.lat === s.at.lat && k.lon === s.at.lon ? ' is-on' : ''}`} style={{ left: x, top: y }} aria-label={`${k.name}: ${stageWord(j)}`} onClick={() => { setSheet(''); s.open({ at: { lat: k.lat, lon: k.lon } }); }}><i style={{ background: tone(j, k) }} /><span>{k.name.replace('Sternenpark ', '')}</span></button>)}
        {!marked && <span className={`sn-pt${V.x + px * V.s > w - 150 ? ' is-l' : ''}`} style={{ left: V.x + px * V.s, top: V.y + py * V.s }}><b>{s.name}</b></span>}
        <div className="sn-mt">
          <div className="sn-mr"><a className="sn-ph sn-tile" href="/" onClick={(e) => { e.preventDefault(); s.home(); }} aria-label="Zur Startseite von buscosun"><img src="/buscosun-mark.svg" width={28} height={28} alt="" /></a>
            <div className="sn-grow"><NightBar nights={s.nights} now={s.nowMs} on={s.n} pick={pickNight} /></div>
            <button type="button" className="sn-ph sn-tile" onClick={() => setSheet(sheet === 'layers' ? '' : 'layers')} aria-label="Was die Karte zeigt" aria-expanded={sheet === 'layers'}><Ico k="layers" /></button></div>
          {file === null ? <p className="sn-pill" role="status">Die Vorhersage für die Karte fehlt gerade. Du siehst nur das Stadtlicht, einzelne Orte gehen weiter.</p>
            : file === undefined ? <p className="sn-pill" role="status">Vorhersage wird geladen …</p>
              : layer !== 'licht' && !chance?.some(Number.isFinite) ? <p className="sn-pill" role="status">Für diese Uhrzeit fehlt die Vorhersage.</p>
                : layer !== 'licht' && rank && <p className="sn-pill">{`Gute Chance an ${good} von ${SN_KNOWN.length} Orten`}{best >= 0 && best !== s.n && <button type="button" onClick={() => pickNight(best)}>Beste Nacht: {nightName(s.nights[best], s.nowMs)}</button>}</p>}
          {s.light === null && <p className="sn-pill" role="status">Das Stadtlicht ist gerade nicht ladbar.</p>}
          {note && <p className="sn-pill" role="status">{note}</p>}
        </div>
        <div className="sn-zoom"><button type="button" aria-label="Karte vergrößern" disabled={zoom.z >= 8} onClick={() => around(1.7, V.x + px * V.s, V.y + py * V.s)}><Ico k="plus" size={20} w={2.2} /></button><button type="button" aria-label="Karte verkleinern" disabled={zoom.z <= 1} onClick={() => around(1 / 1.7, w / 2, h / 2)}><Ico k="minus" size={20} w={2.2} /></button></div>
        <div className="sn-mb"><p className="sn-pill sn-leg"><span>{legend[0]}</span><i style={{ background: legend[2] }} /><span>{legend[1]}</span></p>{!sheet && <div className="sn-rd sn-ph"><Verdict s={s} go={place} /></div>}
          <div className="sn-tb"><Play {...s} /><b>{snHm(s.ms)}</b><Clock night={s.night} place={s.at} ms={s.ms} set={s.setMs} playing={s.playing} toggle={s.toggle}><Dusk night={s.night} place={s.at} /></Clock></div></div>
      </div>
      <aside className={`sn-right${sheet === 'dock' ? ' is-open' : ''}`} aria-label="Himmel, Orte und Termine">
        <div className="sn-dt sn-card"><Verdict s={s} go={place} /></div>
        <div className="sn-ph sn-shh"><b>{tabs.find(([k]) => k === s.dock)![1]}</b><button type="button" className="sn-tg" onClick={() => setSheet('')}>Zur Karte</button></div>
        <Search s={s} say={(a, b) => rank && judgeAt(rank, a, b)} />
        <div className="sn-dt"><Seg label="Bereich" items={tabs} on={s.dock} pick={s.showDock} /></div>
        {s.dock === 'himmel' ? <><h2 className="sn-h2">{snHm(s.ms)} Uhr über {s.name}</h2><Sky s={s} /></> : s.dock === 'orte' ? <Places s={s} rank={rank} known={known} /> : <Dates s={s} />}
      </aside>
    </main>
  );
}
