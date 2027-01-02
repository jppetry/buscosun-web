/** Stargazing — the sky over one place: the picture, the verdict, the clock with the clouds, figures, five nights, what to see, darker places. */
import { useMemo, useState } from 'react';
import { mod } from './snAstro';
import { roundStars, starCount } from './snDark';
import { clamp } from './snDraw';
import { snHit, snLead, SN_STAGE_TEXT, snStage } from './snChance';
import { darkerNear, darkWord, sbAt, starsAt } from './snLight';
import { useAir } from './snLoad';
import { nightName } from './snNight';
import { dirName, objectNow, objectsOf, snObject, whereIs } from './snObjects';
import SnDossier from './SnDossier';
import { SkyList } from './SnMap';
import type { SnScene } from './SnPage';
import { bearing, countryAt, pointName } from './snPlaces';
import { skyAt } from './snSky';
import SnSky, { cloudsAt } from './SnSkyView';
import { snHm, snNightOn } from './snTime';
import { Clock, Dusk, Fact, Nights, nightFrom, nightTo, Play, Row, Stars } from './snUi';
import { between } from './snWeather';

const nf = (x: number, d = 0) => x.toLocaleString('de-DE', { maximumFractionDigits: d }).replace('-', '−');
const pc = (x: number) => `${Math.round(x * 100)}`;

/** When the moon comes up or goes down after the moment, this night. */
export function moonText(s: Pick<SnScene, 'at' | 'night'>, ms: number): string {
  const up = (t: number) => skyAt(s.at.lat, s.at.lon, t).moon > 0, now = up(ms), to = nightTo(s.night);
  let t = ms;
  while (t <= to && up(t) === now) t += 300_000;
  const when = t <= to ? snHm(t) : '';
  const ill = skyAt(s.at.lat, s.at.lon, ms).m.ill;
  return now ? `${ill < 0.15 ? 'steht am Himmel, stört kaum' : ill < 0.4 ? 'steht am Himmel und stört etwas' : 'steht am Himmel und stört'}${when ? `, geht um ${when} Uhr unter` : ''}` : when ? `geht um ${when} Uhr auf` : 'bleibt bis zum Morgen unter dem Horizont';
}

export default function SnPlace({ s }: { s: SnScene }) {
  const [pick, setPick] = useState<string | null>(null), { lat, lon } = s.at, chance = s.chanceOf(s.n), p = chance(s.ms), stage = snStage(p), j = s.judge, sky = skyAt(lat, lon, s.ms), limit = s.limitAt(s.ms);
  const all = useMemo(() => objectsOf(s.at, s.night, s.limitAt, chance), [s.at, s.night, s.limitAt, chance]);
  // look at the best thing of the hour, a little beside it so the name has room
  const aim = useMemo(() => { const b = all.filter((x) => x.o.id !== 'mond' && x.o.id !== 'milchstrasse').map((x) => ({ x, v: objectNow(x, s.at, s.ms, limit, snHm) })).filter((r) => r.v.ok).sort((a, c) => c.x.o.worth * Math.min(c.v.alt, 45) - a.x.o.worth * Math.min(a.v.alt, 45))[0]; return b ? { az: mod(b.v.az + 20, 360), alt: b.v.alt } : { az: 180, alt: 30 }; }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const clouds = cloudsAt(s, s.ms), layers = s.cube?.layers, air = useAir(lat, lon, s.cc, true), t = air && between(air, s.ms, (x) => x.t), td = air && between(air, s.ms, (x) => x.td), wind = air && between(air, s.ms, (x) => x.wind), dew = t != null && td != null ? t - td : null;
  const sb = s.light ? sbAt(s.light, lat, lon) : null, darker = useMemo(() => (s.light ? darkerNear(s.light, lat, lon, (a, b) => countryAt(a, b) != null) : []), [s.light, lat, lon]);
  const o = pick ? snObject(pick) : undefined, w = o && whereIs(o, s.at, s.ms), missing = (x: unknown) => (x === undefined ? 'lädt …' : 'fehlt');
  const runMs = s.sky(s.night.dateISO)?.runMs ?? s.cube?.runMs, hit = stage && runMs ? snHit(snLead(runMs, s.ms), stage) : null;
  return (
    <SnDossier s={s}>
      <SnSky s={s} ms={s.ms} aim={aim} aimKey={s.night.dateISO + (all.length ? 1 : 0)} focus={pick} pick={setPick}
        title={<><h1>{s.name}</h1><p className="sn-s">{s.sub}</p><p className="sn-lead">{s.n > 1 ? snNightOn(s.night.dateISO) : nightName(s.night, s.nowMs).replace('Morgen', 'Morgen Nacht')}: {j ? j.sentence.charAt(0).toLowerCase() + j.sentence.slice(1) : 'Vorhersage wird geladen …'}</p></>}
        over={o && w && <div className="sn-pk"><div><b>{o.name}</b><div className="sn-sm">{o.kind}, im {dirName(w.az)}, {Math.round(w.alt)}° hoch</div></div><button type="button" className="sn-go" onClick={() => s.open({ page: 'object', id: o.id })}>Mehr</button></div>} />

      <section className="sn-sec sn-say">
        {j && <><div className="sn-sh2"><h2 className="sn-h2">{j.sentence}</h2>{j.stage && s.city != null && <Stars n={j.stars} size={22} />}</div>
          {j.hit != null && <p>So weit voraus war es bei dieser Einschätzung dann in etwa {j.hit} von 100 Stunden klar.</p>}</>}
        {s.night.bright && <p>In dieser Nacht wird es nicht ganz dunkel. Die Angaben gelten für die zwei dunkelsten Stunden.</p>}
      </section>
      <section className="sn-sec">
        <div className="sn-sh2 is-clock"><Play {...s} /><div><h2 className="sn-h2">{snHm(s.ms)} Uhr{stage ? `: ${SN_STAGE_TEXT[stage].charAt(0).toLowerCase()}${SN_STAGE_TEXT[stage].slice(1)}` : ''}</h2><div className="sn-sm">{layers ? 'Zieh durch die Nacht. Weiß sind die Wolken, der gelbe Strich zeigt die Zeit mit guter Chance.' : 'Zieh durch die Nacht. Der gelbe Strich zeigt die Zeit mit guter Chance.'}</div></div></div>
        <div className="sn-full">{layers && <div className="sn-rowt" aria-hidden="true"><span>hoch</span><span>mittel</span><span>tief</span></div>}
          <Clock night={s.night} place={s.at} ms={s.ms} set={s.setMs} playing={s.playing} toggle={s.toggle}><Dusk night={s.night} place={s.at} good={j?.windows ?? []} height={44} rows={layers ? (['hi', 'mi', 'lo'] as const).map((k) => (x: number) => { const v = between(layers, clamp(x, nightFrom(s.night), nightTo(s.night)), (l) => l[k]); return v == null ? null : v / 100; }) : undefined} /></Clock></div>
      </section>
      <section className="sn-sec"><div className="sn-grid">
        <Fact t="Chance auf klaren Himmel" v={p == null ? missing(s.judge) : `${pc(p)} %`} u={hit != null ? `dann klar in etwa ${hit} von 100 Stunden` : 'für diese Uhrzeit keine Vorhersage'} />
        <Fact t="Sterne, wenn es klar ist" v={s.city == null ? missing(s.light) : sky.sun > -7 ? '–' : `rund ${nf(roundStars(starCount(limit)))}`} u={sky.sun > -7 ? 'noch zu hell' : 'mit bloßem Auge, mit Mond und Dämmerung gerechnet'} />
        <Fact t="Wolken" v={clouds ? `${pc(clouds.lo)} / ${pc(clouds.mi)} / ${pc(clouds.hi)} %` : missing(s.cube)} u="tief, mittel und hoch" />
        <Fact t="Mond" v={`${pc(sky.m.ill)} % hell`} u={moonText(s, s.ms)} />
        <Fact t="Stadtlicht" v={sb == null ? missing(s.light) : darkWord(sb)} u={sb == null ? '' : sb >= 21 ? 'in klaren Nächten ist die Milchstraße zu sehen' : sb >= 20 ? 'schwache Sterne gehen unter' : sb >= 19 ? 'die helleren Sterne bleiben' : 'nur die hellsten Sterne kommen durch'} />
        <Fact t="Kälte" v={t == null ? missing(air) : `${nf(t)} °C`} u={wind == null ? '' : `Wind ${nf(wind * 3.6)} km/h`} />
        <Fact t="Tau auf der Linse" v={dew == null ? missing(air) : dew < 1.2 ? 'wahrscheinlich' : dew < 2.5 ? 'möglich' : 'eher nicht'} u={dew == null ? '' : dew < 2.5 ? 'Brille und Fernglas können beschlagen' : 'die Luft ist trocken genug'} />
        <Fact t={s.night.bright ? 'Dunkelste Zeit' : 'Dunkel'} v={`${snHm(s.night.darkFrom)} bis ${snHm(s.night.darkTo)}`} u={`Sonne unter ${snHm(s.night.setMs)}, auf ${snHm(s.night.riseMs)}`} />
      </div></section>
      <section className="sn-sec"><h2 className="sn-h2">Die nächsten fünf Nächte</h2><Nights nights={s.nights} now={s.nowMs} judges={s.judges} on={s.n} pick={(i) => s.open({ date: i ? s.nights[i].dateISO : null })} /></section>
      <section className="sn-sec"><h2 className="sn-h2">{nightName(s.night, s.nowMs)} um {snHm(s.ms)} Uhr am Himmel</h2><SkyList s={s} all={all} /></section>
      <section className="sn-sec"><h2 className="sn-h2">Dunkler in deiner Nähe</h2>
        {sb == null ? <p className="sn-sm">{s.light === null ? 'Das Stadtlicht ist gerade nicht ladbar.' : 'Wird geladen …'}</p> : <>
          <p className="sn-sm">In einer klaren Nacht ohne Mond siehst du hier rund {nf(roundStars(starsAt(sb)))} Sterne.</p>
          {darker.length ? <div className="sn-list3">{darker.map((d) => { const n = pointName(s.places ?? null, d.lat, d.lon), a = { lat: Math.round(d.lat * 1000) / 1000, lon: Math.round(d.lon * 1000) / 1000 }; return <Row key={d.radius} title={n.name} sub={`${nf(d.km)} km nach ${dirName(bearing(lat, lon, d.lat, d.lon))}`} right={<span className="sn-num"><b>rund {nf(roundStars(d.stars))}</b><span className="sn-sm">Sterne</span></span>} go={() => s.open({ page: 'place', at: a })} />; })}</div>
            : <p><b>Du bist schon richtig.</b> Im Umkreis von 50 km wird es kaum dunkler.</p>}
          {darker.length > 0 && <p className="sn-sm">Gerechnet aus dem Licht der Umgebung, Luftlinie. Ob man dort hinkommt oder parken darf, weiß buscosun nicht.</p>}</>}
      </section>
    </SnDossier>
  );
}
