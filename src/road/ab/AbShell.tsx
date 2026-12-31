/**
 * Autobahn page (audit/autobahn-neu.md): four tabs, the weather in front. Map of all measuring points (`AbMap`), motorways as signs
 * (`AbSigns`), "Meine Strecke" (`AbWay`, through the windscreen `AbDrive`), all measured values (`AbValues`); below them one motorway,
 * a segment and a measuring point (`AbLevels`). Every view carries the same row on top: mark (home), where you are or the way back,
 * share. Jams, accidents, closures and roadworks come from Die Autobahn GmbH through our own data line (`road/tr/v1/`), road and
 * weather from the measured slot, the hazards and buscosun Fusion. The measuring view of before (`RoadPage`) stays under `?aw=alt`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FeatureRail, type RailFeature } from '../../nav/featureRail';
import { useAppNav } from '../../router/useAppNav';
import ShareButton from '../../share/ShareButton';
import AbDrive, { Sources } from './AbDrive';
import { AbPointPage, AbRoadPage, AbSegPage } from './AbLevels';
import AbMap from './AbMap';
import AbSigns from './AbSigns';
import AbValues from './AbValues';
import AbWay from './AbWay';
import { useAbData, useAbRings } from './abData';
import { abSaved } from './abKeep';
import { abLook } from './abLook';
import { AB_NOW_DEAD_MS, abServiceOk, type AbMsg } from './abNet';
import { abMotorwayOf, abMotorways, abPoints, abSegName, type AbModel } from './abRoads';
import { abTime, type AbKnown } from './abSay';
import { AbOpen, Glyph, Go, useSize, type AbGlyph } from './abUi';
import { AB_OLD, AB_SIGNS_URL, AB_TRIP_URL, abLevelOf, abPointUrl, abRoadUrl, abSegUrl, abStartUrl, abValuesUrl, buildAbUrl } from './abUrl';
import './ab.css';
import './abTabs.css';

const LIVE = ['stau', 'unfall', 'hin'];
const NONE: AbMsg[] = [];
const NO_IDS: string[] = [];
type Tab = 'map' | 'signs' | 'way' | 'values';
const TABS: ReadonlyArray<readonly [Tab, AbGlyph, string]> = [['map', 'map', 'Karte'], ['signs', 'road', 'Autobahnen'], ['way', 'way', 'Strecke'], ['values', 'dots', 'Messwerte']];

export interface AbShellProps { road: string | null; seg: string | null; search: string; /** changes with every navigation */ visit: string; onUrl: (url: string) => void; onOpen: (url: string, replace?: boolean) => void }
export default function AbShell({ road: roadSlug, seg: segSlug, search, visit, onUrl, onOpen }: AbShellProps) {
  const nav = useAppNav(), size = useSize();
  const place = useMemo(() => abLevelOf(roadSlug, segSlug, search), [roadSlug, segSlug, search]);
  const [ids, setIds] = useState<string[]>(NO_IDS), [back, setBack] = useState(false), turn = useCallback(() => setBack((b) => !b), []);
  const data = useAbData(ids, place.level === 'start' || place.level === 'signs' || place.level === 'road'), { net, now, tr, obs } = data;
  const known: AbKnown = useMemo(() => ({ live: abServiceOk(tr ?? null, 'warning', now), closed: abServiceOk(tr ?? null, 'closure', now), works: abServiceOk(tr ?? null, 'roadworks', now), gap: tr?.gap ?? [] }), [tr, now]);
  const msg = useMemo(() => (tr && !tr.killed ? tr.msg.filter((m) => (LIVE.includes(m.k) ? known.live : m.k === 'bau' || m.k === 'tag' ? known.works : known.closed)) : NONE), [tr, known]);

  // --- the motorways ---------------------------------------------------------------------------------
  const st = useMemo(() => (net ? abPoints(net, obs?.points ?? []) : new Map()), [net, obs]);
  const roads = useMemo(() => (net ? abMotorways(net, msg, known, st, now) : []), [net, msg, known, st, now]);
  const M: AbModel | null = useMemo(() => (net ? { net, now, slot: obs?.slotMs ?? null, msg, roads, st, wx: data.wx, fcOf: data.fcOf, hz: data.hz } : null), [net, now, obs, msg, roads, st, data.wx, data.fcOf, data.hz]);
  const onPoint = place.level === 'point' ? place.point : null, asked = 'road' in place ? place.road : null;
  const road = useMemo(() => {
    const named = abMotorwayOf(roads, asked);
    return onPoint && !named?.st.some((p) => p.id === onPoint) ? roads.find((r) => r.st.some((p) => p.id === onPoint)) ?? named : named;
  }, [roads, asked, onPoint]);
  const segment = place.level === 'segment' ? road?.seg.find((s) => s.id === place.seg) ?? null : null;
  const point = onPoint ? road?.st.find((p) => p.id === onPoint) ?? null : null;
  const roadIds = road?.cs.map((x) => x.c.id).join(',') ?? '';
  useEffect(() => { if (roadIds) setIds(roadIds.split(',')); }, [roadIds]);
  const rings = useAbRings(segment ? segment.st : point ? [point] : [], obs?.slot ?? null);
  const fresh = data.overview && now - data.overview.slotMs <= AB_NOW_DEAD_MS ? data.overview : null, tone = useMemo(() => (M && road ? abLook(M, fresh, road).tone : ''), [M, road, fresh]);
  const loading = !data.ready || roadIds !== ids.join(',');
  // A segment that is not on this net (a short carriageway beside the line, a federal road) still has its page in the measuring view.
  const lost = place.level === 'segment' && !!net && !segment ? `${abSegUrl(place.seg)}?${AB_OLD}` : null;
  useEffect(() => { if (lost) onOpen(lost, true); }, [lost, onOpen]);

  // --- the row on top and the tabs ------------------------------------------------------------------
  const [last, setLast] = useState(''), report = useCallback((url: string) => { setLast(url); onUrl(url); }, [onUrl]);
  const mine = useMemo(() => abSaved(), [visit]); // eslint-disable-line react-hooks/exhaustive-deps
  const onWay = place.level === 'trip' || place.level === 'drive', deep = 'road' in place, tab: Tab = place.level === 'start' ? 'map' : onWay ? 'way' : place.level === 'values' ? 'values' : 'signs';
  const tripUrl = onWay && last ? last.replace('&fahrt=1', '') : mine ? buildAbUrl(mine) : AB_TRIP_URL, url: Record<Tab, string> = { map: abStartUrl, signs: AB_SIGNS_URL, way: tripUrl, values: abValuesUrl() };
  const here = segment ?? (point ? road?.seg.find((s) => s.st.some((p) => p.id === point.id)) ?? null : null);
  const up: readonly [string, string] | null = place.level === 'drive' ? [tripUrl, 'Meine Strecke'] : !deep ? null : road && place.level !== 'road' ? [abRoadUrl(road.id), road.road] : [AB_SIGNS_URL, 'Alle Autobahnen'];
  const measured = obs ? `Fahrbahn ${abTime(obs.slotMs)} Uhr` : obs === undefined ? '' : 'Keine Messung', stand = tr && known.live ? `Verkehr ${abTime(tr.src.warning as number)} Uhr` : tr === undefined ? '' : 'Verkehr: keine Daten';
  const wait = <main className="abx-wait"><p role="status">Wird geladen …</p></main>, failed = data.netFailed && !net, isMap = place.level === 'start' && !failed;
  const nothing = (text: string) => <main className="abx-wait"><h1>{text}</h1><p>Wähle eine Autobahn über ihr Schild oder auf der Karte.</p><Go to={AB_SIGNS_URL} className="ab-btn">Alle Autobahnen</Go></main>;
  const need = useCallback((c: string) => { if (c) setIds((v) => (v.length === 1 && v[0] === c ? v : [c])); }, []), ready = useCallback((c: string) => data.wx(c) !== undefined, [data.wx]);

  const view = () => {
    if (failed) return <main className="ab-fail"><h1>Die Strecken sind nicht ladbar</h1><p>Prüfe die Verbindung und versuch es noch einmal.</p><button type="button" className="ab-btn" onClick={data.retryNet}>Noch einmal laden</button></main>;
    const way = { data, known, msg, size, search, ids, setIds, onUrl: report };
    if (place.level === 'trip') return <AbWay key={visit} {...way} />;
    if (place.level === 'drive') return <AbDrive key={visit} {...way} />;
    const some = tr === undefined || obs === undefined;
    if (place.level === 'start') return M ? <AbMap M={M} known={known} size={size} now={fresh} loading={some || data.overview === undefined} odd={data.odd} slot={obs?.slot ?? null} need={need} ready={ready} /> : <main className="abt-map"><p className="abt-wait" role="status">Karte wird geladen …</p></main>;
    if (!M) return wait;
    if (place.level === 'signs') return <AbSigns M={M} known={known} now={fresh} loading={some || data.overview === undefined} trip={{ url: tripUrl, text: mine ? `${mine.from.n} nach ${mine.to.n}` : 'Start und Ziel wählen' }} />;
    if (place.level === 'values') return <AbValues key={visit} M={M} size={size} odd={data.odd} slot={obs?.slot ?? null} loading={obs === undefined} search={search} onUrl={report} />;
    if (tr === undefined || lost) return wait;
    if (!road) return nothing('Diese Autobahn gibt es hier nicht');
    const on = { M, known, size, road, back, loading };
    if (place.level === 'point') return point ? <AbPointPage key={point.id} {...on} point={point} rings={rings} /> : obs === undefined ? wait : nothing(obs ? 'Diesen Messpunkt gibt es hier nicht' : 'Messwerte sind gerade nicht verfügbar');
    return segment ? <AbSegPage key={segment.id} {...on} onTurn={turn} seg={segment} rings={rings} /> : <AbRoadPage key={road.id} {...on} onTurn={turn} overview={data.overview} />;
  };
  return (
    <AbOpen.Provider value={onOpen}>
      <div className={`ab${isMap ? ' is-map' : ''}`}>
        <FeatureRail active={'road' as RailFeature} onOpenFeature={(id) => nav.openFeature(id)} onHome={nav.goHome} navClass="ab-rail" btnClass="ab-rail-btn" activeClass="is-active" spacerClass="ab-rail-spacer" />
        <div className="ab-page">
          <header className="ab-head">
            <a className="ab-tile" href="/" onClick={(e) => { e.preventDefault(); nav.goHome(); }} aria-label="Zur Startseite von buscosun"><img src="/buscosun-mark.svg" width={24} height={24} alt="" /></a>
            {up && <Go to={up[0]} className="ab-up" aria-label={`Zurück zu ${up[1]}`}><Glyph k="back" /><span>{up[1]}</span></Go>}
            <b className={`ab-title${up ? ' is-wide' : ''}`}><span>Autobahn</span><span>{tab === 'way' ? 'Meine Strecke' : TABS.find((t) => t[0] === tab)?.[2]}</span></b>
            <nav className="ab-tabs" aria-label="Bereiche">{TABS.map(([t, , n]) => <Go key={t} to={url[t]} aria-current={t === tab ? (up ? 'true' : 'page') : undefined}>{n}</Go>)}</nav>
            {!up && <span className={`ab-stand${tab === 'way' ? ' is-wide' : ''}`}>{measured}{stand && <i>, {stand}</i>}</span>}
            <ShareButton className="ab-share" compact />
          </header>
          {(deep && road) || place.level === 'drive' ? <nav className="abx-path" aria-label="Wo du bist">
            {road ? <><Go to={AB_SIGNS_URL}>Alle Autobahnen</Go><i />
              <Go to={abRoadUrl(road.id)} className={`is-sign ${tone ? `is-${tone}` : ''}`} aria-current={place.level === 'road' ? 'page' : undefined}>{road.road}</Go>
              {here && <><i /><Go to={abSegUrl(here.id)} aria-current={segment ? 'page' : undefined}>{abSegName(here, back)}</Go></>}
              {point && <><i /><Go to={abPointUrl(road.id, point.id)} aria-current="page">{point.n}</Go></>}</>
              : <><Go to={tripUrl}>Meine Strecke</Go><i /><span aria-current="page">Durch die Windschutzscheibe</span></>}
          </nav> : null}
          {view()}
          {!failed && net && place.level !== 'start' && place.level !== 'drive' && <footer className="abx-foot"><Sources /></footer>}
          <nav className="ab-bar" aria-label="Bereiche">{TABS.map(([t, g, n]) => <Go key={t} to={url[t]} aria-current={t === tab ? (up ? 'true' : 'page') : undefined}><Glyph k={g} />{n}</Go>)}</nav>
        </div>
      </div>
    </AbOpen.Provider>
  );
}
