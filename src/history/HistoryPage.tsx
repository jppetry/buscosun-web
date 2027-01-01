/**
 * Weather archive (audit/wetterarchiv-neu.md): three tabs. "Überblick" says how much warmer the place has become and offers a day to
 * look up, "Nachschlagen" shows one day, month or year, "Veränderung" answers eight questions in words with one picture each.
 * Without a place: a start page with one field. `embed=1` shows the same content without bars, for other websites.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FeatureRail, type RailFeature } from '../nav/featureRail';
import AppLoader from '../router/AppLoader';
import { usePageCover } from '../router/usePageCover';
import ShareButton from '../share/ShareButton';
import Change from './Change';
import { modelFilledSummary, MODEL_FILLED_LABEL } from './historyModel';
import { DEFAULT_SETTINGS, isFavorite, pushRecent, toggleFavorite, type HistoryLocation, type HistoryMode, type HistorySettings } from './historyState';
import Lookup from './Lookup';
import Overview, { Warmth, type Open } from './Overview';
import { Icon, Sheet } from './parts';
import { MiniStripes, Stripes, usualIn } from './pictures';
import { PlaceSheet, StationSheet, keepMini, knownPlaces } from './picker';
import { applyView, settle, type Question } from './questions';
import { TOWNS } from './towns';
import { useArchive, type ArchiveState } from './useArchive';
import { fmt, shortPlace, years } from './words';
import './look.css';

interface Props {
  onBack: () => void;
  onOpenFeature?: (id: RailFeature) => void;
  /** State from path and query when the page opens (the route translates older links). */
  initialUrl?: { place: HistoryLocation | null; settings: HistorySettings } | null;
  /** Place or view changed: the route writes the address, nobody else. */
  onUrlState?: (place: HistoryLocation, settings: HistorySettings) => void;
  onClearPlace?: () => void;
}

const TABS: readonly (readonly [HistoryMode, string])[] = [['start', 'Überblick'], ['explore', 'Nachschlagen'], ['change', 'Veränderung']];
const DARK = 'buscosun.history.dark.v1', WIDE = '(min-width: 1000px)';
const isEmbed = () => typeof window !== 'undefined' && (/(?:^|[#&])embed=1/.test(window.location.hash) || new URLSearchParams(window.location.search).get('embed') === '1');
const useWide = () => { const [w, setW] = useState(() => matchMedia(WIDE).matches); useEffect(() => { const m = matchMedia(WIDE), f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []); return w; };

export default function HistoryPage({ onBack, onOpenFeature, initialUrl, onUrlState, onClearPlace }: Props) {
  const [loc, setLoc] = useState<HistoryLocation | null>(initialUrl?.place ?? null);
  const [s, setS] = useState<HistorySettings>(() => settle(initialUrl?.settings ?? DEFAULT_SETTINGS));
  const [dark, setDark] = useState(() => { try { return localStorage.getItem(DARK) === '1'; } catch { return false; } });
  const [sheet, setSheet] = useState<'place' | 'station' | 'more' | null>(null), [fav, setFav] = useState(false);
  const embed = useMemo(isEmbed, []), wide = useWide(), [st, retry] = useArchive(loc, s.station);
  const cover = usePageCover(null, st.status !== 'loading', false), name = loc ? shortPlace(loc.name) : '';
  const patch = useCallback((p: Partial<HistorySettings>) => setS((v) => ({ ...v, ...p })), []);

  // Each tab keeps its own view while the page is open; the address carries only the one on the screen.
  const kept = useRef<Partial<Record<HistoryMode, HistorySettings>>>({});
  const go = useCallback((mode: HistoryMode, p: Partial<HistorySettings> = {}) => {
    setS((v) => { kept.current[v.mode] = v; return { ...(v.mode === mode ? v : kept.current[mode] ?? { ...DEFAULT_SETTINGS, mode }), station: v.station, normalPeriodId: v.normalPeriodId, ...p }; });
    window.scrollTo(0, 0);
  }, []);
  const open: Open = useCallback((gran, y, m, d) => go('explore', { exploreGran: gran, exploreYear: y, ...(m ? { exploreMonth: m } : {}), ...(d ? { exploreDay: d } : {}) }), [go]);
  const LIST = { ...DEFAULT_SETTINGS, mode: 'change' as const, detail: false };
  const ask = (q: Question | null) => go('change', q ? { ...applyView(q.views[0]), months: [], resolution: 'yearly', focusYear: null, period: 'all' } : { ...LIST, station: s.station, normalPeriodId: s.normalPeriodId });
  const tab = (m: HistoryMode) => { if (m !== s.mode) go(m); else if (m === 'change') ask(null); else window.scrollTo(0, 0); };

  const takePlace = (l: HistoryLocation) => { kept.current = {}; setLoc(l); setS((v) => ({ ...(loc ? v : { ...v, mode: 'start', detail: false }), station: null })); window.scrollTo(0, 0); };
  const home = () => { onClearPlace?.(); onBack(); };
  useEffect(() => { if (loc) { pushRecent(loc); setFav(isFavorite(loc)); } }, [loc]);
  useEffect(() => { if (loc && st.status === 'ready' && !s.station) keepMini(loc, st.a.temp); }, [loc, st, s.station]);
  const write = useRef(onUrlState); write.current = onUrlState;
  useEffect(() => { if (loc && !embed) write.current?.(loc, s); }, [loc, s, embed]);

  const source = st.status === 'ready' && st.station ? `Messwerte der Station ${st.station.name} (${st.station.distanceKm} km entfernt), Deutscher Wetterdienst und Partner, über Meteostat` : 'Messwerte über Meteostat';
  const body = () => {
    if (!loc) return <Intro onPick={takePlace} onSearch={() => setSheet('place')} />;
    if (st.status === 'loading' || st.status === 'idle') return <Loading st={st} name={name} />;
    if (st.status === 'error') return <section className="wa-card wa-fail"><h1>Die Messwerte konnten nicht geladen werden</h1><p>Prüfe die Verbindung und versuch es noch einmal.</p><div className="wa-acts"><button type="button" className="wa-btn" onClick={retry}>Erneut versuchen</button><button type="button" className="wa-btn is-quiet" onClick={() => setSheet('place')}>Anderer Ort</button></div></section>;
    const a = st.a, key = `${loc.lat},${loc.lon},${st.station?.id}`;
    return (
      <>
        {st.missing.length > 0 && !embed && <p className="wa-note" role="status"><span>{st.missing.length === 1 ? `Das Jahr ${st.missing[0]} fehlt` : `${st.missing.length} Jahre fehlen`}, weil die Verbindung abgebrochen ist.</span><button type="button" onClick={retry}>Nachladen</button></p>}
        {s.mode === 'start' ? (embed ? <Warmth key={key} a={a} name={name} open={open} /> : <Overview key={key} a={a} name={name} s={s} patch={patch} open={open} ask={ask} />)
          : s.mode === 'explore' ? <Lookup key={key} a={a} loc={loc} s={s} open={open} />
            : <Change key={key} a={a} loc={loc} s={s} patch={patch} open={open} ask={ask} wide={wide} source={source} embed={embed} />}
        <Source st={st} onStation={embed ? null : () => setSheet('station')} />
      </>
    );
  };

  if (embed) return <div className="wa is-embed"><main>{loc && <p className="wa-embed"><b>{name}</b><a href={typeof window === 'undefined' ? '/' : window.location.href.replace(/([?#&])embed=1&?/, '$1').replace(/[?#&]$/, '')} target="_blank" rel="noopener">Auf buscosun ansehen</a></p>}{body()}</main></div>;
  return (
    <div className={`wa${loc ? '' : ' is-intro'}`} data-theme={dark ? 'dark' : undefined}>
      <AppLoader cover {...cover} />
      <FeatureRail active="history" onOpenFeature={onOpenFeature} onHome={home} navClass="wa-rail" btnClass="wa-rail-btn" activeClass="is-active" spacerClass="wa-rail-spacer" />
      <div className="wa-page">
        <header className="wa-bar">
          <a className="wa-logo" href="/" aria-label="Zur Startseite von buscosun" onClick={(e) => { e.preventDefault(); home(); }}><img src="/buscosun-mark.svg" width={28} height={28} alt="" /><b>Wetterarchiv</b></a>
          {loc && <button type="button" className="wa-place" onClick={() => setSheet('place')} aria-label={`Ort wechseln, jetzt ${name}`}><Icon k="search" size={18} /><b>{name}</b><span>ändern</span></button>}
          {loc && <nav className="wa-tabs" aria-label="Bereiche">{TABS.map(([m, n]) => <button key={m} type="button" aria-current={m === s.mode ? 'page' : undefined} onClick={() => tab(m)}>{n}</button>)}</nav>}
          {loc && <ShareButton className="wa-round" compact />}
          <button type="button" className="wa-round wa-more" aria-label="Mehr" onClick={() => setSheet('more')}><Icon k="more" /></button>
        </header>
        <main>{body()}</main>
      </div>
      {sheet === 'place' && <PlaceSheet loc={loc} station={st.status === 'ready' ? st.station?.id ?? null : null} onPick={takePlace} onStation={(id) => patch({ station: id })} onClose={() => setSheet(null)} />}
      {sheet === 'station' && loc && <StationSheet loc={loc} station={st.status === 'ready' ? st.station?.id ?? null : null} onStation={(id) => patch({ station: id })} onClose={() => setSheet(null)} />}
      {sheet === 'more' && <Sheet title="Mehr" onClose={() => setSheet(null)}><div className="wa-rows">
        {loc && <button type="button" aria-pressed={fav} onClick={() => setFav(toggleFavorite(loc))}><span><b>{fav ? `${name} ist gemerkt` : `${name} merken`}</b><small>{fav ? 'Tippe, um den Ort zu entfernen' : 'Steht dann oben in deinen Orten'}</small></span></button>}
        {loc && <button type="button" onClick={() => setSheet('station')}><span><b>Andere Messstation</b><small>Näher am Ort oder mit längerer Messreihe</small></span></button>}
        <button type="button" aria-pressed={dark} onClick={() => { setDark(!dark); try { localStorage.setItem(DARK, dark ? '0' : '1'); } catch { /* private mode */ } }}><span><b>{dark ? 'Helle Ansicht' : 'Dunkle Ansicht'}</b><small>Gilt nur für das Wetterarchiv</small></span></button>
      </div></Sheet>}
    </div>
  );
}

function Loading({ st, name }: { st: ArchiveState; name: string }) {
  const temp = st.status === 'loading' ? st.temp : [], done = st.status === 'loading' ? st.done : 0, total = st.status === 'loading' ? st.total : 0;
  return (
    <section className="wa-hero is-loading" aria-busy="true">
      <div className="wa-tx"><h1>{name}</h1><p className="wa-lead" role="status">Die Messwerte werden geladen.{total > 0 && ` ${done} von ${total} Jahren sind da.`}</p></div>
      {temp.length > 2 ? <Stripes s={temp} usual={usualIn(temp, { start: 1961, end: 1990, norm: true })} at={temp.length - 1} onAt={() => {}} text={(i) => String(temp[i].year)} /> : <div className="wa-stripes is-blank" />}
    </section>
  );
}

function Source({ st, onStation }: { st: ArchiveState; onStation: (() => void) | null }) {
  const a = st.status === 'ready' ? st.a : null, filled = useMemo(() => (a ? modelFilledSummary(a.days) : null), [a]);
  if (st.status !== 'ready' || !a) return null;
  const x = st.station, ref = a.early, holes = a.temp.length ? a.temp[a.temp.length - 1].year - a.temp[0].year + 1 - a.temp.length : 0;
  return (
    <p className="wa-fine wa-src">
      {x && <>Gemessen an der Station {x.name}, {x.distanceKm < 1 ? 'direkt am Ort' : `${x.distanceKm} km vom Ort`}{x.elevation != null && `, ${fmt(x.elevation, 0)} m hoch`}. </>}
      Tageswerte von {a.y0} bis {a.y1}, Deutscher Wetterdienst und Partner, bezogen über Meteostat.{holes > 0 && ` ${holes === 1 ? 'Ein Jahr fehlt' : `${holes} Jahre fehlen`} in den Jahresbildern, weil zu viele Messtage fehlen.`}
      {filled && ` An ${filled.pct < 0.1 ? 'weniger als 0,1' : fmt(filled.pct, 1)}\u00a0% der Tage ist mindestens ein Wert ein Modellwert, weil die Messung fehlt (${filled.fields.map((f) => MODEL_FILLED_LABEL[f]).join(', ')}).`}
      {a.meanFromEnds && ' Das Tagesmittel ist hier die Mitte zwischen Höchst- und Tiefstwert.'}
      {ref && ` Üblich heißt: Mittel der Jahre ${years(ref)}.`}
      {onStation && <> <button type="button" onClick={onStation}>Andere Station</button></>}
    </p>
  );
}

const temps = (t: string) => t.split(' ').map((v) => Number(v) / 10);
function Intro({ onPick, onSearch }: { onPick: (l: HistoryLocation) => void; onSearch: () => void }) {
  const [known] = useState(knownPlaces), big = temps(TOWNS[2].temp);
  const mine = known.slice(0, 4);
  return (
    <section className="wa-hero is-first">
      <div className="wa-stripes" aria-hidden="true"><MiniStripes values={big} /></div>
      <div className="wa-tx">
        <h1>Wie war das Wetter früher bei dir?</h1>
        <p className="wa-lead">Schlag einen Tag nach oder sieh, wie sich das Wetter seit Jahrzehnten verändert. Grundlage sind Messwerte einer Station in deiner Nähe.</p>
        <button type="button" className="wa-find" onClick={onSearch}><Icon k="search" />Ort oder Postleitzahl</button>
        {mine.length > 0 && <><h2>Deine Orte</h2><div className="wa-towns">{mine.map((p) => <button key={`${p.loc.lat},${p.loc.lon}`} type="button" onClick={() => onPick(p.loc)}>{p.temp && <MiniStripes values={p.temp} />}<b>{shortPlace(p.loc.name)}</b></button>)}</div></>}
        <h2>Oder gleich ansehen</h2>
        <div className="wa-towns">{TOWNS.filter((t) => !mine.some((p) => shortPlace(p.loc.name) === t.name)).map((t) => <button key={t.name} type="button" onClick={() => onPick({ name: t.name, lat: t.lat, lon: t.lon, country: t.country })}><MiniStripes values={temps(t.temp)} /><b>{t.name}</b></button>)}</div>
      </div>
    </section>
  );
}
