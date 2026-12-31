/**
 * Tab "Lage" of the fire dossier (audit/brand-dossier-lage-forst.md): the fire on its ground with wind, water and ways, for people who
 * work there. It shows directions and distances, never a forecast of the spread and never an official message.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { cachedOutline, fetchEffisOutlines } from '../sources/effisSeasonEurope';
import { fetchS2CogRef, fetchSatImagery } from '../detail/fireSatImagery';
import { pixelOf } from '../detail/sentinelGeo';
import { readRgb, whiteShare, type UtmGrid } from '../detail/cogWindow';
import { NB, R8, K8, frameBox, frameFor, kmText, nf, oct, rasterRings, ringOutline, signalBox, signalOutline, toKm, type DossierTarget, type Frame, type Km } from './lageGeo';
import { HOUR, HOURS_LABEL, fireDays, isLive, loadLageHours, localMidnight, windShift, wxAt, type LageHour } from './lageWeather';
import { loadGround, loadHeights, slopeStats } from './ground';
import { osmAround } from './osmPoints';
import { createScene, reliefPicture, type Focus, type Scene } from './scene';
import { REACH_KM, SECTOR_DEG, around, clock, dayStats, dayText, inWind, placesNear, sentence, uhr, type Near, type PlaceNear } from './lageView';
import { Band, Card, Failed, Stats, got, useLoad, useOnScreen } from './parts';

const BLUE = '#3f9fdc', GREEN = '#3f9a5a', RED = '#c8472b', SPAN = 30 * HOUR;
const COLOUR: Record<Near['kind'], string> = { wasser: BLUE, wege: GREEN, wache: RED };

/** Rings of the mapped burnt area in km of the frame; fetched when only its key is known. */
export async function mappedRings(t: DossierTarget, f: Frame): Promise<Km[][]> {
  if (!t.mapped) return [];
  let polys = t.mapped.polys.length ? t.mapped.polys : cachedOutline(t.mapped.id)?.polys ?? [];
  // The fetcher keeps failures to itself and shares running requests, so no signal is passed and "nothing came" counts as a failure.
  if (!polys.length) polys = (await fetchEffisOutlines([t.mapped.id]))[0]?.polys ?? [];
  if (!polys.length) throw new Error('effis outline');
  return polys.flatMap((p) => p.map((r) => r.flatMap(([lon, lat]): Km[] => { const k = toKm(f, lat, lon); return k ? [k] : []; }))).filter((r) => r.length > 3);
}
/** Box of what the block shows; a lone point gets some land around it. */
export function targetBox(t: DossierTarget): [number, number, number, number] {
  const b = signalBox(t.signals) ?? t.bbox ?? [t.lon, t.lat, t.lon, t.lat];
  return [Math.min(b[0], t.lon), Math.min(b[1], t.lat), Math.max(b[2], t.lon), Math.max(b[3], t.lat)];
}
/** Middle points of a net inside the rings, at most about 2 500. */
export function pointsIn(rings: readonly (readonly Km[])[]): Km[] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rings) for (const [x, y] of r) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
  if (!Number.isFinite(a)) return [];
  const st = Math.max(0.03, Math.sqrt(((c - a) * (d - b)) / 2500)), w = Math.ceil((c - a) / st), h = Math.ceil((d - b) / st), m = rasterRings(rings, a, d, st, w, h), out: Km[] = [];
  for (let k = 0; k < m.length; k++) if (m[k]) out.push([a + ((k % w) + 0.5) * st, d - (Math.floor(k / w) + 0.5) * st]);
  return out;
}

export function LageTab({ target: tg, nowMs }: { target: DossierTarget; nowMs: number }) {
  const first = tg.firstMs ?? nowMs, live = isLive(tg.lastMs, nowMs), key = `${tg.id}|${tg.signals.length}`;
  const frame = useMemo(() => frameFor(targetBox(tg)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = useMemo(() => fireDays(first, tg.lastMs, nowMs), [first, tg.lastMs, localMidnight(nowMs)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [di, setDi] = useState(live ? days.length - 1 : 0), day = days[Math.min(di, days.length - 1)], A0 = day, A1 = day + SPAN;
  const start = (d: number) => (live && nowMs >= d && nowMs <= d + SPAN ? nowMs : Math.max(d, Math.min(d + SPAN, (tg.signals.find((s) => s.acqMs >= d)?.acqMs ?? d + 9 * HOUR) + 3 * HOUR)));
  const [t, setT] = useState(() => start(day)), [focus, setFocus] = useState<Focus>('wind'), [play, setPlay] = useState(false), [flat, setFlat] = useState(false), [noGl, setNoGl] = useState(false);
  const stage = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);

  const [hoursL, hoursAgain] = useLoad(() => loadLageHours(tg.lat, tg.lon, day, nowMs), [tg.id, day]);
  const [heightsL] = useLoad(frame && ((s) => loadHeights(frame, s)), [frame]);
  const [groundL, groundAgain] = useLoad(frame && ((s) => loadGround(frame, frame.w < 7 ? 3.6 : 2.5, s)), [frame]);
  const [osmL, osmAgain] = useLoad(frame && (() => osmAround(frameBox(frame, 6.5), tg.country)), [frame, tg.country]);
  const [ringsL] = useLoad(frame && (() => mappedRings(tg, frame)), [frame, tg.mapped?.id]);
  const [satL] = useLoad(() => fetchSatImagery(tg.lat, tg.lon, tg.bbox, tg.firstMs, tg.lastMs, nowMs), [tg.id]);

  const hours: readonly LageHour[] = got(hoursL)?.hours ?? [], heights = got(heightsL), ground = got(groundL), osm = got(osmL), rings = got(ringsL);
  const sig = useMemo(() => (frame ? tg.signals.flatMap((s) => { const k = toKm(frame, s.lat, s.lon); return k ? [{ x: k[0], y: k[1], ms: s.acqMs, frp: s.frp }] : []; }).sort((a, b) => a.ms - b.ms) : []), [frame]); // eslint-disable-line react-hooks/exhaustive-deps
  const passes = useMemo(() => [...new Set(sig.map((s) => s.ms))], [sig]);
  const nSeen = sig.reduce((n, s) => (s.ms <= t ? n + 1 : n), 0), scale = frame ? frame.w / 8.56 : 1;
  const fire = useMemo(() => {
    if (!frame) return null;
    if (sig.length) return signalOutline(sig.slice(0, nSeen).map((s): Km => [s.x, s.y]), scale);
    return (rings?.length ? ringOutline(rings, scale) : null) ?? signalOutline([toKm(frame, tg.lat, tg.lon) ?? [0, 0]], scale);
  }, [frame, sig, nSeen, rings]); // eslint-disable-line react-hooks/exhaustive-deps
  const osmKm = useMemo(() => (frame && osm ? osm.points.flatMap((p) => { const k = toKm(frame, p.lat, p.lon); return k ? [{ kind: p.kind, x: k[0], y: k[1], name: p.name }] : []; }) : []), [frame, osm]);
  const near = useMemo(() => (fire ? around(fire, osmKm, ground?.waters ?? []) : []), [fire, osmKm, ground]);
  const places = useMemo(() => (fire && ground ? placesNear(fire, ground.places) : []), [fire, ground]);

  const wx = wxAt(hours, t), next = fire ? windShift(hours, t, A1) : null, lee = fire && wx && wx.w >= 3 ? places.find((p) => inWind(p, next ? next.d : wx.d)) ?? null : null;
  const seen = nSeen ? sig[nSeen - 1].ms : null;
  const during = useMemo(() => got(satL)?.scenes.filter((s) => s.phase === 'during' && s.sat === 's2' && s.ms >= A0 && s.ms <= A1 && (s.cloudPct ?? 0) < 70).sort((a, b) => (a.cloudPct ?? 50) - (b.cloudPct ?? 50))[0] ?? null, [satL, A0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [duringOn, setDuringOn] = useState<number | null>(null), [pic, setPic] = useState<{ ms: number } | 'relief' | null>(null);

  // The block itself. Its canvases are made here: a WebGL context that was given back cannot be used again.
  useEffect(() => {
    const el = stage.current;
    if (!el || !frame || !heights) return;
    const a = document.createElement('canvas'), b = document.createElement('canvas');
    a.setAttribute('aria-hidden', 'true'); b.tabIndex = 0; b.className = 'lf-ov'; b.setAttribute('role', 'application'); b.setAttribute('aria-label', 'Gelände mit Feuer. Ziehen dreht das Bild, Pfeiltasten drehen, Plus und Minus zoomen.');
    el.prepend(a, b);
    const c = signalOutline(sig.map((s): Km => [s.x, s.y]), scale)?.c ?? [0, 0], sc = createScene(a, b, { frame, heights, signals: sig, middle: c }, () => setNoGl(true));
    if (!sc) { setNoGl(true); a.remove(); b.remove(); return; }
    scene.current = sc; setFlat(false); setPic(null); setDuringOn(null);
    sc.picture(0, reliefPicture(heights));
    const ro = new ResizeObserver(() => sc.size()); ro.observe(el);
    void document.fonts?.ready.then(() => sc.kick());
    return () => { ro.disconnect(); sc.destroy(); scene.current = null; a.remove(); b.remove(); };
  }, [frame, heights, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  useOnScreen(stage, (v) => scene.current?.show(v), [frame, heights, sig]);
  useEffect(() => { if (ground) scene.current?.ground(ground); }, [ground, heights, sig]);
  useEffect(() => { const of = (k: string) => osmKm.filter((p) => p.kind === k).map((p): Km => [p.x, p.y]); scene.current?.dots(of('hydrant'), of('rescue')); }, [osmKm, heights, sig]);
  const grid = useMemo((): UtmGrid | null => { if (!frame) return null; const stepM = Math.max(10, (frame.w * 1000) / 1600); return { epsg: frame.epsg, e0: frame.e0 - frame.w * 500, n0: frame.n0 + frame.h * 500, w: Math.round((frame.w * 1000) / stepM), h: Math.round((frame.h * 1000) / stepM), stepM }; }, [frame]);
  const read = async (s: { dayIso: string }): Promise<{ c: HTMLCanvasElement; white: number } | null> => {
    const ref = grid && await fetchS2CogRef(tg.lat, tg.lon, s.dayIso, pixelOf);
    if (!ref) return null;
    const im = await readRgb(ref, grid), c = document.createElement('canvas'), top = document.createElement('canvas'); c.width = top.width = im.width; c.height = top.height = im.height;
    // Beyond the edge of the scene there is no picture: the plain relief shows there instead of black.
    for (let i = 0; i < im.data.length; i += 4) if (!im.data[i] && !im.data[i + 1] && !im.data[i + 2]) im.data[i + 3] = 0;
    top.getContext('2d')!.putImageData(im, 0, 0);
    const g = c.getContext('2d')!; if (heights) g.drawImage(reliefPicture(heights), 0, 0, c.width, c.height); g.drawImage(top, 0, 0);
    return { c, white: whiteShare(im) };
  };
  // Picture on the ground: the closest clear one before the fire, else after it. Whether clouds lie over THIS place shows only in the picture itself.
  useEffect(() => {
    if (satL.kind === 'loading' || !heights) return;
    const all = got(satL)?.scenes ?? [], best = (phase: string, from: number) => all.filter((s) => s.phase === phase && s.sat === 's2' && (s.cloudPct ?? 50) < 80).sort((a, b) => (a.cloudPct ?? 50) + Math.abs(a.ms - from) / 86_400_000 - (b.cloudPct ?? 50) - Math.abs(b.ms - from) / 86_400_000);
    let alive = true;
    void (async () => {
      for (const s of [...best('before', first).slice(0, 3), ...best('after', tg.lastMs ?? first).slice(0, 2)]) {
        const p = await read(s).catch(() => null);
        if (!alive) return;
        if (p && p.white < 0.2) { scene.current?.picture(0, p.c); setPic({ ms: s.ms }); return; }
      }
      if (alive) setPic('relief');
    })();
    return () => { alive = false; };
  }, [satL, heights, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setDuringOn(null);
    if (!during || !heights) return;
    let alive = true;
    read(during).then((p) => { if (alive && p && p.white < 0.4) { scene.current?.picture(1, p.c); setDuringOn(during.ms); } }, () => undefined);
    return () => { alive = false; };
  }, [during?.ms, heights, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const showDuring = duringOn != null && Math.abs(t - duringOn) < 1.3 * HOUR;
  const pins = focus === 'wasser' ? near.filter((n) => n.kind === 'wasser') : focus === 'wege' ? near.filter((n) => n.kind !== 'wasser') : [];
  useEffect(() => {
    scene.current?.set({
      ms: t, fire, wind: wx, next: next && { d: next.d, text: `ab ${uhr(next.at)}` }, focus, during: showDuring,
      lee: focus === 'wind' && lee ? { x: lee.x, y: lee.y, name: lee.name, text: `${lee.name}, ${kmText(lee.km)}` } : null,
      pins: pins.map((p) => ({ x: p.x, y: p.y, colour: COLOUR[p.kind], text: `${p.name && p.kind === 'wege' ? p.name : p.title}, ${kmText(p.km)}` })),
    });
  });

  useEffect(() => {
    if (!play) return;
    let raf = 0, l = performance.now();
    const f = (n: number) => { const d = Math.min(80, n - l); l = n; setT((v) => Math.min(A1, v + (d / 1000) * 1.7 * HOUR)); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [play, A1]);
  useEffect(() => { if (play && t >= A1) setPlay(false); }, [play, t, A1]);
  const toggle = () => { if (!play && t >= A1 - HOUR) setT(A0); setPlay(!play); };
  const goDay = (i: number) => { setPlay(false); setDi(i); setT(start(days[i])); };
  const move = (ms: number) => { setPlay(false); setT(Math.max(A0, Math.min(A1, ms))); };

  const slope = useMemo(() => { if (!frame || !heights) return null; const o = signalOutline(sig.map((s): Km => [s.x, s.y]), scale), r = rings?.length ? rings : o ? [o.e.map((p): Km => [p.x, p.y])] : []; return slopeStats(heights, frame, pointsIn(r)); }, [frame, heights, rings, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const stats = useMemo(() => [...dayStats(hours, day), ...(slope ? [{ label: 'Hang im Brandgebiet', value: `${nf(slope.mean)}${NB}%`, note: `im Mittel, höchstens ${nf(slope.max)}${NB}%${slope.falls == null ? '' : `, fällt nach ${R8[oct(slope.falls)]}`}` }] : [])], [hours, day, slope]);
  const say = hoursL.kind === 'ok' ? sentence({ ms: t, wx, fire, next, lee, firstSignalMs: sig[0]?.ms ?? null, dayMs: day }) : { head: hoursL.kind === 'loading' ? 'Wind wird geladen …' : 'Winddaten nicht erreichbar', text: hoursL.kind === 'loading' ? '' : 'Ohne Wind lässt sich keine Front zeigen.' };

  if (!frame) return <Card title="Lage im Gelände" tone="red"><p className="lf-note">Für diesen Ort lässt sich kein Gelände zeigen.</p></Card>;
  const water = near.filter((n) => n.kind === 'wasser'), short = [...new Set(water.map((n) => (n.title === 'Löschteich' ? 'Teich' : n.title === 'Löschwasserbehälter' ? 'Behälter' : /^(Hydrant|Saugstelle|Meer|Fluss)$/.test(n.title) ? n.title : 'See')))];
  const chips: Array<[Focus, string, string]> = [
    ['wind', 'Wind', wx ? `${K8[oct(wx.d)]}, ${wx.g == null ? nf(wx.w) : `Böen${NB}${nf(wx.g)}`}` : 'keine Daten'],
    ['wasser', 'Wasser', short.slice(0, 3).join(', ') || (groundL.kind === 'loading' || osmL.kind === 'loading' ? 'lädt …' : groundL.kind === 'error' || osmL.kind === 'error' ? 'nicht erreichbar' : !fire ? 'noch kein Feuer' : `keins bis ${REACH_KM}${NB}km`)],
    ['wege', 'Wege', osm?.covered ? 'Rettungs\u00adpunkte, Forst\u00adwege' : 'Forst\u00adwege, Straßen'],
  ];
  const caption = noGl || heightsL.kind === 'error' ? '' : showDuring ? `Satellitenbild während des Brandes, ${dayText(duringOn!)}, ${clock(duringOn!)}${NB}Uhr.` : pic === 'relief' ? 'Kein klares Satellitenbild vorhanden, gezeigt ist nur das Gelände.' : pic ? `Satellitenbild vom ${dayText(pic.ms)}${tg.lastMs != null && pic.ms > tg.lastMs ? ', nach dem Brand' : ''}. Ziehen dreht das Bild.` : 'Satellitenbild wird geladen …';
  return (
    <>
      <Card title="Lage im Gelände" tone="red" className="lf-lage">
        <div className="lf-stage" ref={stage}>
          {!noGl && heights && <button type="button" className="lf-pill" onClick={() => setFlat(scene.current?.turn() ?? false)}>{flat ? 'Schräg' : 'Von oben'}</button>}
          {(noGl || !heights) && <p className="lf-wait">{noGl ? 'Dein Browser zeigt das Gelände hier nicht. Wind, Orte und Wasser stehen darunter.' : heightsL.kind === 'error' ? 'Das Gelände ist gerade nicht erreichbar. Wind, Orte und Wasser stehen darunter.' : 'Gelände wird geladen …'}</p>}
        </div>
        <div className="lf-chips" role="group" aria-label="Im Gelände zeigen">{chips.map(([k, n, v]) => <button type="button" key={k} aria-pressed={focus === k} onClick={() => setFocus(k)}><b>{n}</b><span>{v}</span></button>)}</div>
        <div className="lf-say" aria-live={play ? 'off' : 'polite'}><h2>{say.head}</h2><p>{say.text}{hoursL.kind === 'error' && <> <button type="button" className="lf-link" onClick={hoursAgain}>Nochmal laden</button></>}</p></div>
        {days.length > 1 && (
          <div className="lf-days">
            <button type="button" aria-label="Tag davor" disabled={di <= 0} onClick={() => goDay(di - 1)}>‹</button>
            <b>{dayText(day)}<small>Tag {di + 1} von {days.length}</small></b>
            <button type="button" aria-label="Tag danach" disabled={di >= days.length - 1} onClick={() => goDay(di + 1)}>›</button>
          </div>
        )}
        <div className="lf-row">
          <button type="button" className="lf-play" aria-label={play ? 'Anhalten' : 'Abspielen'} onClick={toggle} disabled={!hours.length}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={play ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5v14l11-7z'} /></svg></button>
          <p className="lf-clock"><b>{clock(t)}</b><span><span>{wx ? `${nf(wx.t)}${NB}°C, Feuchte ${nf(wx.rh)}${NB}%` : 'keine Wetterdaten'}{t > nowMs ? ' (Vorhersage)' : ''}</span><span>{!sig.length ? 'nur kartiert, kein Wärmesignal' : seen == null ? 'noch kein Signal' : `Feuer gesehen ${localMidnight(seen) === localMidnight(t) ? '' : `${dayText(seen)}, `}${clock(seen)}`}</span></span></p>
        </div>
        <WindBand a0={A0} a1={A1} t={t} hours={hours} next={fire && next ? next.at : null} passes={passes} nowMs={live ? nowMs : null} onMove={move} />
        <p className="lf-fine">{caption}{sig.length > 0 && passes.some((p) => p >= A0 && p <= A1) ? ' Orange Punkte im Band: Überflüge mit Feuer.' : ''}</p>
      </Card>

      {(stats.length > 0 || hoursL.kind === 'loading') && <Card title="Der Tag in Zahlen">{stats.length ? <Stats items={stats} /> : <p className="lf-note">Wird geladen …</p>}</Card>}

      <div className="lf-two">
        <Card title="Orte im Wind" tone="terra">
          {groundL.kind === 'error' ? <Failed text="Die Orte sind gerade nicht erreichbar." retry={groundAgain} /> : <Rose places={places} fire={!!fire} from={wx && wx.w >= 3 ? wx.d : null} next={next} t={t} loading={groundL.kind === 'loading'} coarse={!!ground?.coarse} />}
        </Card>
        <Card title="Wasser und Zugang" tone="steel" sub={fire ? `Entfernung vom Rand ${sig.length ? 'der Wärmesignale' : 'der Fläche'}, Luftlinie` : 'Noch kein Feuer gesehen'}>
          {near.length > 0 && (
            <ul className="lf-list">{near.map((n) => (
              <li key={n.title + n.name}><button type="button" onClick={() => { setFocus(n.kind === 'wasser' ? 'wasser' : 'wege'); stage.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}>
                <i style={{ background: COLOUR[n.kind] }} /><span><b>{n.title}</b>{n.name && <small>{n.name}</small>}</span><em>{kmText(n.km)}<small>{R8[n.dir]}</small></em>
              </button></li>
            ))}</ul>
          )}
          {osmL.kind === 'loading' && <p className="lf-note">Hydranten und Rettungspunkte werden geladen …</p>}
          {osmL.kind === 'error' && <Failed text="Hydranten, Löschteiche und Rettungspunkte sind gerade nicht erreichbar." retry={osmAgain} />}
          {groundL.kind === 'error' && <Failed text="Seen, Flüsse und Meer sind gerade nicht erreichbar." retry={groundAgain} />}
          {osm && !osm.covered && <p className="lf-note">Hydranten, Löschteiche, Rettungspunkte und Feuerwachen gibt es hier bisher nur für Deutschland, Österreich, Liechtenstein und die Schweiz.{water.length ? ' Gezeigt ist das nächste größere Gewässer.' : ''}</p>}
          {osm?.covered && fire && !near.length && groundL.kind === 'ok' && <p className="lf-note">In OpenStreetMap ist bis {REACH_KM} km nichts eingetragen. Das heißt nicht, dass dort nichts ist.</p>}
        </Card>
      </div>
      <p className="lf-fine lf-end">Front heißt: Auf diesen Teil des Randes drückt der Wind laut Wettermodell. Das ist eine Richtung, keine Vorhersage der Ausbreitung und keine Einsatzmeldung.{sig.length ? ' Der Rand umfasst alle Wärmesignale und ist größer als die verbrannte Fläche.' : ' Der Rand ist die kartierte Fläche von EFFIS.'} Wasser, Wege, Orte und Rettungspunkte: © OpenStreetMap-Mitwirkende, nicht vollständig{osm?.covered && osm.osmAt ? `, Stand ${dayText(Date.parse(osm.osmAt))}` : ''}. Satellitenbild: Copernicus Sentinel-2.{got(hoursL) ? ` Wind: ${HOURS_LABEL[got(hoursL)!.source]}.` : ''}</p>
    </>
  );
}

function WindBand({ a0, a1, t, hours, next, passes, nowMs, onMove }: { a0: number; a1: number; t: number; hours: readonly LageHour[]; next: number | null; passes: readonly number[]; nowMs: number | null; onMove: (ms: number) => void }) {
  return (
    <Band
      label={`Uhrzeit am ${dayText(a0)}`} value={`${clock(t)} Uhr`} max={Math.round((a1 - a0) / HOUR)} now={Math.round((t - a0) / HOUR)} deps={[a0, t, hours, next, passes, nowMs]}
      at={(f) => onMove(a0 + Math.round((f * (a1 - a0)) / (HOUR / 6)) * (HOUR / 6))} step={(d) => onMove(t + (d * HOUR) / 2)}
      draw={({ g, w, h, bh, text, knob, clip }) => {
        const top = Math.max(42, ...hours.map((x) => x.g ?? x.w)), x = (ms: number) => ((ms - a0) / (a1 - a0)) * w, y = (v: number) => bh - Math.min(1, v / top) * (bh - 32), X = x(t), rad = Math.PI / 180;
        clip(() => {
          if (next) { g.fillStyle = '#f6cfa8'; g.fillRect(X, 0, x(next) - X, bh); }
          const area = (k: 'g' | 'w', c: string) => { g.fillStyle = c; g.beginPath(); let on = false, lx = 0; const end = () => { if (on) g.lineTo(lx, bh); on = false; }; for (let m = a0; m <= a1; m += HOUR / 2) { const q = wxAt(hours, m), v = q ? (q[k] ?? null) : null; if (v == null) { end(); continue; } if (!on) { g.moveTo(x(m), bh); on = true; } lx = x(m); g.lineTo(lx, y(v)); } end(); g.fill(); };
          area('g', '#d9a46f'); area('w', '#a8623a');
          g.strokeStyle = '#2c2a26'; g.lineWidth = 2; g.lineCap = 'round';
          for (let m = a0 + HOUR; m < a1; m += (w < 420 ? 3 : 2) * HOUR) {
            const q = wxAt(hours, m); if (!q) continue;
            const cx = x(m), cy = 16, r = 4 + Math.min(6, q.w * 0.32), an = (q.d + 180) * rad, dx = Math.sin(an), dy = -Math.cos(an), u = Math.atan2(dy, dx);
            g.beginPath(); if (q.w < 2) { g.arc(cx, cy, 2, 0, 7); g.stroke(); continue; }
            g.moveTo(cx - dx * r, cy - dy * r); g.lineTo(cx + dx * r, cy + dy * r); for (const s of [-0.7, 0.7]) { g.moveTo(cx + dx * r, cy + dy * r); g.lineTo(cx + dx * r - 5 * Math.cos(u + s), cy + dy * r - 5 * Math.sin(u + s)); } g.stroke();
          }
          if (nowMs != null && nowMs > a0 && nowMs < a1) { g.fillStyle = 'rgba(250,246,234,.45)'; g.fillRect(x(nowMs), 0, w, bh); }
        });
        for (const m of passes) if (m >= a0 && m <= a1) { g.fillStyle = '#ff5a1f'; g.strokeStyle = '#faf6ea'; g.lineWidth = 1.5; g.beginPath(); g.arc(x(m), bh - 6, 4, 0, 7); g.fill(); g.stroke(); }
        for (let m = a0; m <= a1; m += (w < 290 ? 12 : 6) * HOUR) if (Math.abs(x(m) - X) > 48) text(`${new Date(m).getHours()} Uhr`, x(m), h - 3);
        text(clock(t), X, h - 3, '#2c2a26', true); knob(X);
      }}
    />
  );
}

/** Places around the fire in their direction and distance, with the sector the wind blows into. */
function Rose({ places, fire, from, next, t, loading, coarse }: { places: readonly PlaceNear[]; fire: boolean; from: number | null; next: { at: number; d: number } | null; t: number; loading: boolean; coarse: boolean }) {
  const C = 165, R = 142, rad = Math.PI / 180, r = (km: number) => 34 + Math.sqrt(Math.min(1, km / 5)) * (R - 34), xy = (b: number, q: number): Km => [C + q * Math.sin(b * rad), C - q * Math.cos(b * rad)];
  const sector = (d: number) => { const a = xy(d + 180 - SECTOR_DEG, R), b = xy(d + 180 + SECTOR_DEG, R); return `M${C} ${C}L${a.map((v) => v.toFixed(1)).join(' ')}A${R} ${R} 0 0 1 ${b.map((v) => v.toFixed(1)).join(' ')}Z`; };
  const box: number[][] = [[C - 22, C - 22, 44, 44], [C - 10, 2, 20, 18]], hits = (b: number[]) => box.some((u) => b[0] < u[0] + u[2] && b[0] + b[2] > u[0] && b[1] < u[1] + u[3] && b[1] + b[3] > u[1]);
  for (const k of [1, 3]) { const q = xy(262, r(k)); box.push([q[0] - 4, q[1] - 11, 36, 15]); }
  const now: string[] = [], later: string[] = [], marks: Array<{ p: Km; l: Km; name: string; hot: boolean }> = [];
  if (fire) for (const v of places) {
    const on = from != null && inWind(v, from), af = next != null && inWind(v, next.d);
    if (on) now.push(v.name); else if (af) later.push(v.name);
    const p = xy(v.bearing, r(v.km)), w = v.name.length * 7.2, d = [p[0] - 6, p[1] - 6, 12, 12];
    if (hits(d)) continue;
    const l = ([[p[0] + 9, p[1] + 5], [p[0] - 9 - w, p[1] + 5], [p[0] - w / 2, p[1] + 19], [p[0] - w / 2, p[1] - 9]] as Km[]).find(([x, y]) => x > 2 && x + w < 328 && y < 326 && !hits([x, y - 12, w, 15]));
    if (!l) continue;
    box.push(d, [l[0], l[1] - 12, w, 15]); marks.push({ p, l, name: v.name, hot: on || af });
  }
  const names = (l: string[]) => l.slice(0, 3).join(', ');
  const text = !fire ? 'Noch kein Feuer gesehen' : loading ? 'Orte werden geladen …' : from == null && !next ? `${clock(t)} Uhr: kaum Wind.` : `${clock(t)} Uhr: ${now.length ? names(now) : `kein ${coarse ? 'größerer ' : ''}Ort bis 5 km im Wind`}.${next && later.length ? ` Ab ${uhr(next.at)}: ${names(later)}.` : ''}`;
  return (
    <>
      <p className="lf-sub">{text}</p>
      <svg className="lf-rose" viewBox="0 0 330 330" role="img" aria-label={`Orte rund um den Brand und die Windrichtung. ${text}`}>
        <circle cx={C} cy={C} r={R} fill="#fdfbf4" stroke="#d8cdb3" strokeWidth="1.2" />
        {fire && from != null && <path d={sector(from)} fill="#f3b287" />}
        {fire && next && <path d={sector(next.d)} fill="rgba(163,39,31,.08)" stroke="#a3271f" strokeWidth="2" strokeDasharray="3 6" />}
        {[1, 3].map((k) => <g key={k}><circle cx={C} cy={C} r={r(k)} fill="none" stroke="#d8cdb3" strokeWidth="1.2" /><text x={xy(262, r(k))[0] - 2} y={xy(262, r(k))[1]} className="is-mut">{k} km</text></g>)}
        <text x={C} y="16" textAnchor="middle" className="is-mut">N</text>
        {marks.map((m) => <g key={m.name}><circle cx={m.p[0]} cy={m.p[1]} r="5" fill={m.hot ? '#a3271f' : '#8d7c5a'} stroke="#fdfbf4" strokeWidth="1.5" /><text x={m.l[0]} y={m.l[1]} className={m.hot ? 'is-hot' : ''}>{m.name}</text></g>)}
        <circle cx={C} cy={C} r="17" fill="#e2551f" stroke="#fdfbf4" strokeWidth="3" /><path d={`M${C} ${C - 9}c1 4 6 5 6 10a6 6 0 0 1-12 0c0-2 1-3 2-4 1 2 2 2 2 2 0-3 0-5 2-8z`} fill="#fff" />
      </svg>
    </>
  );
}
