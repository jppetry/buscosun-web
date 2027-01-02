/** Stargazing — one event: the sky (or the sun) at its best moment, where to look, whether the moon spoils it, and the weather once it is near. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { altAz, precess, solarEclipse } from './snAstro';
import { SN_STAGE_TEXT, snStage } from './snChance';
import { drawSun } from './snDrawEye';
import SnDossier from './SnDossier';
import { snEvents, type SnEvent as Event } from './snEvents';
import { dirName, snObject, whereIs } from './snObjects';
import { eventKey, type SnScene } from './SnPage';
import { skyAt } from './snSky';
import SnSky, { cloudsAt } from './SnSkyView';
import { snAddDays, snDate, snHm } from './snTime';
import { Fact, Row } from './snUi';

function Sun({ s, e, children }: { s: SnScene; e: Event; children: React.ReactNode }) {
  const [ms, setMs] = useState(e.ms), canvas = useRef<HTMLCanvasElement>(null), c = solarEclipse(ms, s.at.lat, s.at.lon);
  useEffect(() => { const el = canvas.current!, draw = () => drawSun(el, s.at, ms), r = new ResizeObserver(draw); draw(); r.observe(el); return () => r.disconnect(); }, [s.at, ms]);
  return <>
    <section className="sn-sky is-sun"><canvas ref={canvas} role="img" aria-label={`Die Sonne um ${snHm(ms)} Uhr, ${Math.round(c.covered * 100)} % bedeckt`} /><div className="sn-shade" /><div className="sn-ttl">{children}</div></section>
    <section className="sn-sec"><p className="sn-danger"><b>Nie ohne Schutzbrille in die Sonne schauen.</b> Eine Sonnenbrille reicht nicht. Fernglas und Teleskop nur mit einem Sonnenfilter vor der Öffnung.</p>
      <h2 className="sn-h2">{snHm(ms)} Uhr: {Math.round(c.covered * 100)} % der Sonne bedeckt</h2>
      <input className="sn-range" type="range" min={e.fromMs} max={e.toMs} step={60_000} value={ms} onChange={(x) => setMs(Number(x.target.value))} aria-label="Uhrzeit der Finsternis" aria-valuetext={`${snHm(ms)} Uhr, ${Math.round(c.covered * 100)} % bedeckt`} /></section>
  </>;
}

export default function SnEvent({ s }: { s: SnScene }) {
  const day = Math.floor(s.nowMs / 86_400_000) * 86_400_000, list = useMemo(() => snEvents(Math.max(day, s.nowMs - 3_600_000), s.at.lat, s.at.lon), [day, s.at.lat, s.at.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  // the evening of an event can differ by a day between two places
  const e = list.find((x) => eventKey(x) === s.view.id) ?? list.find((x) => x.id === s.view.id.replace(/-\d{4}-\d\d-\d\d$/, '')), { lat, lon } = s.at;
  if (!e) return <SnDossier s={s} nights={false}><section className="sn-sec"><h1 className="sn-h2">Diesen Termin gibt es hier nicht mehr</h1><p>Er ist vorbei oder an diesem Ort nicht zu sehen.</p><button type="button" className="sn-go" onClick={() => { s.showDock('termine'); s.open({ page: 'map' }); }}>Alle Termine</button></section></SnDossier>;
  const o = e.object ? snObject(e.object) : undefined, sky = skyAt(lat, lon, e.ms), n = s.nights.findIndex((x) => x.dateISO === e.dateISO), sun = e.kind === 'Sonne', p = n >= 0 && !sun ? s.chanceOf(n)(e.ms) : null, stage = snStage(p), clouds = cloudsAt(s, e.ms);
  const spot = o ? whereIs(o, s.at, e.ms) : e.radiant ? (() => { const q = precess(...e.radiant!, e.ms), [alt, az] = altAz(q.ra, q.dec, sky.lst, lat); return { alt, az }; })() : { alt: 30, az: 180 };
  const title = <><h1>{e.name}</h1><p className="sn-s">{e.kind} über {s.name}</p><p className="sn-lead">{e.when}.</p></>, soon = snAddDays(e.dateISO, -4);
  return (
    <SnDossier s={s} nights={false}>
      {sun ? <Sun s={s} e={e}>{title}</Sun> : <SnSky s={s} ms={e.ms} aim={spot} aimKey={eventKey(e)} focus={o?.id ?? null} radiant={e.radiant} pick={(id) => { if (id && n >= 0) s.open({ page: 'object', id, date: n ? e.dateISO : null }); }} title={title} />}
      <section className="sn-sec"><div className="sn-grid">
        {sun ? <Fact t="Bedeckung" v={`bis ${Math.round((e.covered ?? 0) * 100)} %`} u={`um ${snHm(e.ms)} Uhr an diesem Ort`} /> : <Fact t="Wohin schauen" v={e.radiant ? 'Ganzer Himmel' : dirName(spot.az)} u={e.radiant ? `sie scheinen aus ${spot.alt > 62 ? 'fast senkrecht oben' : `Richtung ${dirName(spot.az)}`} zu kommen` : `${Math.round(spot.alt)}° hoch um ${snHm(e.ms)} Uhr`} />}
        {e.kind !== 'Mond' && !sun && <Fact t="Mond" v={`${Math.round(sky.m.ill * 100)} % hell`} u={e.moon ?? (sky.moon > 0 ? 'steht am Himmel' : 'unter dem Horizont')} />}
        <Fact t="Womit" v={e.tool.split(',')[0]} u={e.tool.split(',').slice(1).join(',').trim() || 'mehr brauchst du nicht'} />
        <Fact t={`Wetter über ${s.name}`} v={p != null ? `${Math.round(p * 100)} % Chance` : clouds ? `${[clouds.lo, clouds.mi, clouds.hi].map((c) => Math.round(c * 100)).join(' / ')} %` : 'noch offen'} u={stage ? `auf klaren Himmel um ${snHm(e.ms)} Uhr, ${SN_STAGE_TEXT[stage].charAt(0).toLowerCase()}${SN_STAGE_TEXT[stage].slice(1)}` : clouds ? 'Wolken tief, mittel und hoch' : n >= 0 ? 'Die Vorhersage fehlt gerade' : `Vorhersage ab ${snDate(soon)}`} />
      </div></section>
      <section className="sn-sec"><p className="sn-big">{e.text}</p>{e.moon && <p className="sn-big">{e.moon}</p>}{o && <button type="button" className="sn-go" onClick={() => s.open({ page: 'object', id: o.id, date: null })}>{o.name} heute Nacht ansehen</button>}</section>
      <section className="sn-sec"><h2 className="sn-h2">Weitere Termine</h2><div className="sn-list2">{list.filter((x) => x !== e).map((x) => <Row key={eventKey(x)} title={x.name} sub={`${snDate(x.dateISO)} ${x.dateISO.slice(0, 4)}, ${x.kind}`} go={() => s.open({ page: 'event', id: eventKey(x) })} />)}</div></section>
    </SnDossier>
  );
}
