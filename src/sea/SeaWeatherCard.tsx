/**
 * SN (`audit/seewetter-neu.md`) — the weather at a tapped place of the map, or at a picked spot (it takes the place of
 * the former preview card, whose lines are all here): wind, gusts, temperature, chance of rain, cloud, on the water wave
 * and current, the next 48 hours as a small course that can be dragged (it moves only this card), the comparison with
 * the profile and the ways on. Beside the point on the desktop, a sheet at the foot on the phone.
 *
 * Sources stay apart: wind and weather are buscosun Fusion at the place itself (`loadTripWind`; at a spot the wind is
 * the spot's published series, the one the map draws), wave = field of the wave model, current = field of the BSH. A
 * value without data says "keine Daten"; the wave of a lake is the page's own estimate and carries no class.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type maplibregl from 'maplibre-gl';
import { Marker } from 'maplibre-gl';
import { SEA_MODELS, type SeaSpot } from './seaContract';
import type { SeaCurrentDoc } from './seaCurrent';
import { MS_TO_KN, classify, fmtWind, unitLabel, type SeaClass, type SeaLimits, type SeaProfileId, type SeaUnit } from './seaProfiles';
import type { SeaReadoutHour } from './SeaReadout';
import { currentAt, loadTripHour, loadTripWind, waveAt, type TripHourFields, type TripWindLoad } from './seaTripData';
import type { TripCur } from './seaTrip';
import { lakeWaveAt } from './lakeView';
import { openLimits } from './seaTripPlan';
import { mostText } from './windBand';
import { berlinHour, f1 } from './seaView';
import { PROFILE_FOR, dayTick, dirWord, waveTx, whenText } from './seaGlance';
import { WarnSign, WindArrow, useWidth } from './SeaGlanceParts';
import './seaDossier.css';
import './seaWeatherCard.css';

const H = 3_600_000, N = 49;

export interface WeatherSpot {
  spot: SeaSpot; kinds: string; lakeName: string | null;
  hours: readonly SeaReadoutHour[]; verdicts: ReadonlyArray<{ cls: SeaClass; reasons: string[] }>;
  cur: (i: number) => TripCur | null;
  water: { text: string; note: string } | null;
  /** The next window of the profile, in words; `null` = none in the run. */
  next: string | null;
  official: { title: string; text: string } | null;
}
interface Props {
  map: maplibregl.Map | null; phone: boolean;
  lat: number; lon: number;
  /** A picked spot; `null` = a place on the map. */
  at: WeatherSpot | null;
  /** The place lies on this lake; country whose parameters buscosun Fusion is asked with. */
  lake: string | null; country: 'DE' | 'AT' | 'CH';
  near: { id: string; name: string; km: number } | null;
  nowMs: number; nowHour: number; sel: number; unit: SeaUnit;
  profile: SeaProfileId; limits: SeaLimits;
  run: { run: string; runMs: number } | null; curDoc: SeaCurrentDoc | null; curPrev: SeaCurrentDoc | null;
  noData: string | null;
  onSpot: (id: string) => void; onDossier: () => void; onTrip: () => void; onClose: () => void;
}

export default function SeaWeatherCard(p: Props) {
  const { at, lat, lon, nowHour } = p;
  const box = useRef<HTMLElement | null>(null);
  const [h, setH] = useState(() => Math.min(N - 1, p.sel));
  useEffect(() => { setH(Math.min(N - 1, p.sel)); }, [p.sel]);
  // --- buscosun Fusion at the place
  const [wind, setWind] = useState<TripWindLoad | null>(null);
  useEffect(() => {
    let live = true;
    setWind(null);
    void loadTripWind({ lat, lon }, p.country).then((r) => { if (live) setWind(r); });
    return () => { live = false; };
  }, [lat, lon, p.country]);
  // --- wave and current of the shown hour (a place on the map; a spot brings its own series)
  const [fields, setFields] = useState<ReadonlyMap<number, TripHourFields>>(new Map());
  const need = at || p.lake ? null : nowHour + h * H;
  const key = `${p.run?.run ?? ''}|${p.curDoc?.run ?? ''}`;
  useEffect(() => { setFields(new Map()); }, [key]);
  useEffect(() => {
    if (need == null || fields.has(need)) return;
    const ac = new AbortController();
    const id = window.setTimeout(() => {
      void loadTripHour({ run: p.run?.run ?? null, runMs: p.run?.runMs ?? null, curDoc: p.curDoc, curPrev: p.curPrev, hourMs: need, signal: ac.signal }).then((r) => {
        if (!ac.signal.aborted) setFields((m) => new Map([...m].slice(-5)).set(need, r));
      }, () => {});
    }, fields.size ? 140 : 0);
    return () => { window.clearTimeout(id); ac.abort(); };
  }, [need, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const f = need == null ? undefined : fields.get(need);
  const g = SEA_MODELS.cwam.grid, inGrid = lat <= g.lat1 && lat >= g.lat2 && lon >= g.lon1 && lon <= g.lon2;
  const wave = f && inGrid ? waveAt(f.wave, { lat, lon }) : null, cur = f ? currentAt(f.uv, { lat, lon }) : null;
  const isWave = wave != null && wave !== 'land', isCur = cur != null && cur !== 'land';
  // Water or land is a property of the place: once an hour has told, it stays (beyond +48 h the wave field is three-hourly).
  const [wet, setWet] = useState<boolean | null>(null);
  useEffect(() => { setWet(null); }, [lat, lon]);
  useEffect(() => { if (isWave || isCur) setWet(true); else if (wave === 'land') setWet((w) => w ?? false); }, [wave, isWave, isCur]);
  const water = !!at || !!p.lake || wet === true;

  const series = useMemo(() => Array.from({ length: N }, (_, i) => {
    const t = nowHour + i * H, s = at?.hours[i], w = wind?.series?.get(t);
    return at ? { t, w: s?.windMs ?? null, g: s?.gustMs ?? null, d: s?.windDir ?? null } : { t, w: w?.windMs ?? null, g: w?.gustMs ?? null, d: w?.windDir ?? null };
  }), [nowHour, at, wind]);
  const now = series[h], wx = wind?.weather?.get(now.t) ?? null, sh = at?.hours[h] ?? null;
  const lakeWave = at?.spot.lake ? lakeWaveAt(at.spot.lake, now.w, now.d) : null;
  const curNow = at ? at.cur(h) : isCur ? cur : null;
  const lk = at ? !!at.spot.lake : !!p.lake;

  // --- against the profile
  const verdict = useMemo(() => {
    if (p.noData || lk) return null;
    if (at) return at.verdicts[h] ?? null;
    if (wet !== true || now.w == null) return null;
    return classify({ t: now.t, windMs: now.w, gustMs: now.g, windDir: now.d, hs: isWave ? wave.hs : null, ws: null, wsPer: null }, openLimits(p.limits, false), 0, lat, lon);
  }, [p.noData, lk, at, h, wet, now, isWave, wave, p.limits, lat, lon]);

  // --- place on the screen: beside the point; the ring marks it
  useEffect(() => {
    const m = p.map;
    if (!m) return;
    const e = document.createElement('div');
    e.className = 'wc-ring';
    const ring = new Marker({ element: e }).setLngLat([lon, lat]).addTo(m);
    const place = () => {
      const el = box.current;
      if (!el) return;
      if (p.phone) { el.style.left = el.style.top = ''; return; }
      const q = m.project([lon, lat]), c = m.getContainer(), w = el.offsetWidth, hh = el.offsetHeight;
      const x = q.x + 26 + w > c.clientWidth - 12 ? q.x - w - 26 : q.x + 26;
      el.style.left = `${Math.max(12, Math.min(c.clientWidth - w - 12, x))}px`;
      el.style.top = `${Math.max(66, Math.min(c.clientHeight - hh - 46, q.y - hh / 2))}px`;
    };
    place();
    m.on('move', place);
    const ro = new ResizeObserver(place);
    if (box.current) ro.observe(box.current);
    if (p.phone) {
      // The sheet covers the foot of the map: a point behind it moves up into the free part.
      const q = m.project([lon, lat]), room = m.getContainer().clientHeight - (box.current?.offsetHeight ?? 0);
      if (q.y > room - 34 || q.y < 100) m.panBy([0, q.y - Math.max(100, room / 2 + 30)], { duration: 350 });
    }
    return () => { m.off('move', place); ro.disconnect(); ring.remove(); };
  }, [p.map, p.phone, lat, lon]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p.onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  const none = <span className="wc-no">{wind == null ? 'lädt' : 'keine Daten'}</span>;
  // Outside buscosun Fusion one sentence says so; empty numbers and an empty curve would add nothing.
  const bare = !at && !!wind && !wx && series.every((x) => x.w == null);
  const cells: Array<readonly [string, ReactNode, ReactNode?]> = bare ? [] : [
    ['Regenchance', wx?.rainPct == null ? none : `${wx.rainPct} %`], ['Bewölkung', wx?.cloudPct == null ? none : `${wx.cloudPct} %`],
  ];
  if (at?.spot.lake) cells.push(['Geschätzte Windwelle', lakeWave ? `${lakeWave.upper ? 'bis ' : ''}${waveTx(lakeWave.hsM)}` : none, lakeWave && !lakeWave.upper ? `Periode ${f1(lakeWave.periodS)} s` : null]);
  else if (at) cells.push(['Seegang', !sh || p.noData ? none : sh.dry ? 'trocken' : sh.hs == null ? 'keine Daten' : waveTx(sh.hs), sh && !sh.dry && sh.tm != null ? `Periode ${f1(sh.tm)} s` : null]);
  else if (!p.lake && wet) cells.push(['Seegang', !f ? 'lädt' : isWave && wave.hs != null ? waveTx(wave.hs) : <span className="wc-no">keine Daten</span>, isWave && wave.per != null ? `Periode ${f1(wave.per)} s` : null]);
  if (!lk && water) cells.push(['Strömung', !at && !f ? 'lädt' : curNow ? (curNow.kn < 0.1 ? 'kaum' : `${f1(curNow.kn)} kn`) : <span className="wc-no">keine Daten</span>, curNow && curNow.kn >= 0.1 ? `nach ${dirWord(curNow.to)}` : null]);
  if (at?.water) cells.push(['Wasser', at.water.text, at.water.note]);
  const title = at ? at.spot.name : p.lake ?? (wet == null ? 'Wetter hier' : wet ? 'Auf See' : 'An Land');
  const deg = (x: number) => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const why = wind && !wx ? (wind.why === 'outside' ? `${now.w == null ? 'Wind und Wetter' : 'Temperatur, Regen und Bewölkung'} von buscosun Fusion gibt es an dieser Stelle nicht.` : 'Wind und Wetter sind gerade nicht lesbar.') : null;
  const big = (l: string, v: string, u: string, s = '') => <p><small>{l}</small><b>{v}<i>{u}</i></b><small>{s}</small></p>;
  return (
    <section ref={box} className={`wc${p.phone ? ' is-sheet' : ''}`} role="dialog" aria-label={`Wetter: ${title}`}>
      <button type="button" className="wc-x" aria-label="Kachel schließen" onClick={p.onClose}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
      <h2>{title}</h2>
      <p className="wc-sub">{at ? [at.lakeName, at.kinds].filter(Boolean).join(', ') : `${deg(lat)}° N, ${deg(lon)}° O`}</p>
      {at?.official && <p className="wc-warn"><WarnSign /><span><b>{at.official.title}:</b> {at.official.text}</span></p>}
      {!bare && <div className="wc-now">
        <span className="wc-dial">{now.d != null && <WindArrow from={now.d} color="#0A4853" />}</span>
        {big('Wind', fmtWind(now.w, p.unit), unitLabel(p.unit), now.d == null ? '' : `aus ${dirWord(now.d)}`)}
        {big('Böen', fmtWind(now.g, p.unit), unitLabel(p.unit), mostText(sh?.gustQ, p.unit)?.replace(` ${unitLabel(p.unit)}`, '') ?? '')}
        {big('Temperatur', wx?.tC == null ? '–' : String(Math.round(wx.tC)).replace('-', '−'), '°C')}
      </div>}
      {why && <p className="wc-sub">{why}</p>}
      {p.noData && at && <p className="wc-sub">Keine Daten. {p.noData}</p>}
      {cells.length > 0 && <dl>{cells.map(([a, b, c]) => <div key={a}><dt>{a}</dt><dd>{b}</dd>{c && <small>{c}</small>}</div>)}</dl>}
      {!bare && <Course s={series} h={h} onPick={setH} nowMs={p.nowMs} />}
      {verdict && (
        <p className="wc-cmp"><i className={`sd-dot is-${verdict.cls}`} /><span>
          <b>{verdict.cls === 'passt' ? `Passt ${PROFILE_FOR[p.profile]}` : verdict.cls === 'knapp' ? `Knapp ${PROFILE_FOR[p.profile]}` : verdict.cls === 'keine' ? 'Keine Einstufung' : `Passt nicht ${PROFILE_FOR[p.profile]}`}</b>
          {verdict.cls !== 'passt' && <>: {verdict.reasons[0]}</>}
          {at && <><br />{at.next ? `Nächstes Fenster: ${at.next}` : 'Kein Fenster im Lauf'}</>}
        </span></p>
      )}
      {lk && <p className="wc-sub">Für Seen gibt es noch keine Einstufung nach Profil.</p>}
      {!at && p.near && <button type="button" className="sd-link" onClick={() => p.onSpot(p.near!.id)}>{p.near.km < 1.5 ? `Hier liegt ${p.near.name}` : `Nächster Spot: ${p.near.name}, ${Math.round(p.near.km)} km`}</button>}
      {(at || water) && (
        <div className="wc-row">
          {at && <button type="button" className="sd-btn" onClick={p.onDossier}>Dossier öffnen</button>}
          <button type="button" className={`sd-btn${at ? ' is-light' : ''}`} onClick={p.onTrip}>Ausfahrt ab hier</button>
        </div>
      )}
      <p className="wc-fine">Wind und Wetter: buscosun Fusion.{!lk && water ? ' Seegang: DWD-Modell. Strömung: BSH-Modell.' : ''}{at?.spot.lake ? ' Windwelle: eigene Rechnung.' : ''} Vorhersage, keine Messung und keine Navigationsgrundlage. Kein amtliches Warnprodukt.</p>
    </section>
  );
}

/** Wind and gusts of the next 48 hours; dragging picks the hour of the card. */
function Course({ s, h, onPick, nowMs }: { s: ReadonlyArray<{ t: number; w: number | null; g: number | null }>; h: number; onPick: (i: number) => void; nowMs: number }) {
  const ref = useRef<SVGSVGElement | null>(null), W = useWidth(ref, 310);
  const kn = (v: number | null) => (v == null ? null : v * MS_TO_KN), top = Math.max(16, ...s.map((q) => kn(q.g) ?? kn(q.w) ?? 0));
  const x = (i: number) => (i / (s.length - 1)) * W, y = (v: number) => 54 - (v / top) * 46;
  const line = (pick: (q: { w: number | null; g: number | null }) => number | null) => { let d = '', pen = false; s.forEach((q, i) => { const v = kn(pick(q)); if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; }); return d; };
  const has = s.map((q, i) => (q.g == null ? -1 : i)).filter((i) => i >= 0), whole = has.length > 2 && has.length === has[has.length - 1] - has[0] + 1;
  const move = (e: PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(); onPick(Math.max(0, Math.min(s.length - 1, Math.round(((e.clientX - b.left) / b.width) * (s.length - 1))))); };
  return (
    <div className="wc-course">
      <span><b>{whenText(s[h].t, nowMs)}</b><em>Wind und Böen, 48 Stunden</em></span>
      <svg ref={ref} viewBox={`0 0 ${W} 74`} role="slider" tabIndex={0} aria-label="Stunde der Kachel wählen" aria-valuemin={0} aria-valuemax={s.length - 1} aria-valuenow={h} aria-valuetext={whenText(s[h].t, nowMs)}
        onKeyDown={(e) => { const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); onPick(Math.max(0, Math.min(s.length - 1, h + d))); } }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}>
        {s.map((q, i) => i > 0 && berlinHour(q.t) === 0 && <g key={q.t}><path d={`M${x(i)} 4V56`} stroke="#CFC4A8" /><text x={x(i) + 4} y="70">{dayTick(q.t, nowMs)}</text></g>)}
        {whole && <path d={`${line((q) => q.g)}L${x(has[has.length - 1])} 54L${x(has[0])} 54Z`} fill="#0F6A78" opacity="0.16" />}
        <path d={line((q) => q.g)} fill="none" stroke="#0A4853" strokeWidth="1.6" /><path d={line((q) => q.w)} fill="none" stroke="#0F6A78" strokeWidth="2.6" />
        <path d={`M${x(h)} 2V56`} stroke="#23302F" strokeWidth="2" />
        {s[h].w != null && <circle cx={x(h)} cy={y(kn(s[h].w)!)} r="5" fill="#0F6A78" stroke="#fff" strokeWidth="2" />}
      </svg>
    </div>
  );
}
