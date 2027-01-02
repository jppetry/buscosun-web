/** Stargazing — one thing in the sky: where it stands tonight, its way through the night, how to find it and what it looks like. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { SN_STAGE_TEXT, snStage } from './snChance';
import { clamp } from './snDraw';
import { drawEye, SN_GLASS, type SnGlass } from './snDrawEye';
import SnDossier from './SnDossier';
import { dirName, findNow, objectNight, objectNow, seenAt, snObject, type SnSeen } from './snObjects';
import type { SnScene } from './SnPage';
import SnSky from './SnSkyView';
import { snHm, snHour, snMonth, snMs, snToday } from './snTime';
import { Clock, Fact, Nights, nightFrom, nightTo, Play, Seg } from './snUi';

/** „sehr hoch im Süden“ */
const where = (alt: number, az: number) => `${alt > 55 ? 'sehr hoch' : alt > 28 ? 'halbhoch' : 'tief'} im ${dirName(az)}`;
export function seenText(x: SnSeen): string {
  if (!x.best) return 'In dieser Nacht hier nicht zu sehen.';
  const w = x.windows.find((v) => x.best!.ms >= v.a && x.best!.ms <= v.b) ?? { a: x.best.ms, b: x.best.ms };
  const span = w.b - w.a < 900_000 ? `Nur kurz gegen ${snHour(w.a)} Uhr zu sehen` : `Von ${snHour(w.a)} bis ${snHour(w.b)} Uhr am Himmel, am besten um ${snHour(x.best.ms)} Uhr`;
  return `${span}, ${where(x.best.alt, x.best.az)}${x.best.p != null && x.best.p < 0.3 ? '. Wahrscheinlich sind Wolken davor.' : '.'}`;
}
/** Months from now on in which it stands well in the evening or in the morning. */
function year(x: SnSeen['o'], s: SnScene) {
  const from = snToday(s.nowMs), y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => {
    const day = `${y + Math.floor((m + i) / 12)}-${String((m + i) % 12 + 1).padStart(2, '0')}-15`, good = (h: number) => { const w = seenAt(x, s.at, snMs(day, h), 6.3); return w.ok && w.alt > (x.id === 'milchstrasse' ? 30 : x.id === 'skorpion' || x.id === 'merkur' ? 8 : 14); };
    return { name: snMonth(day), eve: good(21) || good(22.5), morn: good(5) };
  });
}

export default function SnObject({ s }: { s: SnScene }) {
  const o = snObject(s.view.id)!, chance = s.chanceOf(s.n), [glass, setGlass] = useState<SnGlass>(1), eye = useRef<HTMLCanvasElement>(null);
  const all = useMemo(() => s.nights.map((x, i) => objectNight(o, s.at, x, s.limitAt, s.chanceOf(i))), [o, s.at, s.nights, s.limitAt, s.chanceOf]), x = all[s.n];
  const v = objectNow(x, s.at, s.ms, s.limitAt(s.ms), snHm), p = chance(s.ms), stage = snStage(p), a = nightFrom(s.night), b = nightTo(s.night);
  // come in at an hour at which it can be seen
  const key = s.night.dateISO, came = useRef('');
  useEffect(() => { if (came.current === key) return; came.current = key; if (!v.ok && x.best) s.setMs(x.best.ms); }, [key, v.ok, x.best, s]);
  useEffect(() => {
    if (!o.see || !eye.current) return;
    const el = eye.current, draw = () => drawEye(el, o, glass, s.ms), r = new ResizeObserver(draw);
    draw(); r.observe(el);
    return () => r.disconnect();
  }, [o, glass, s.ms]);
  const X = (ms: number) => ((ms - a) / (b - a) * 1000).toFixed(1), Y = (alt: number) => (190 - clamp(alt, -12, 80) * 2.15).toFixed(1), line = (l: SnSeen['samples']) => `M${l.map((q) => `${X(q.ms)} ${Y(q.alt)}`).join('L')}`;
  const months = useMemo(() => (o.id === 'mond' ? [] : year(o, s)), [o, s.at, s.nowMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = findNow(o, s.ms), rises = x.top;
  return (
    <SnDossier s={s}>
      <SnSky s={s} ms={s.ms} aim={{ az: v.az, alt: v.alt }} aimKey={`${o.id}${s.ms}`} zoom={0.72} focus={o.id} pick={(id) => { if (id && id !== o.id) s.open({ page: 'object', id }); }}
        title={<><h1>{o.name}</h1><p className="sn-s">{o.kind} über {s.name}</p><p className="sn-lead">{seenText(x)}</p></>} />
      <section className="sn-sec"><div className="sn-grid">
        <Fact t={`Um ${snHm(s.ms)} Uhr`} v={v.ok ? 'am Himmel' : 'nicht zu sehen'} u={!v.ok ? v.why : stage == null ? 'keine Vorhersage der Wolken' : stage === 'gut' ? 'gute Chance auf freie Sicht' : stage === 'offen' ? 'ob Wolken davor sind, ist offen' : 'wahrscheinlich sind Wolken davor'} />
        <Fact t="Richtung" v={v.alt > 0 ? dirName(v.az) : '–'} u={v.alt > 0 ? `${Math.round(v.alt)}° hoch, rund ${Math.max(1, Math.round(v.alt / 10))} ${Math.round(v.alt / 10) <= 1 ? 'Faust' : 'Fäuste'} am gestreckten Arm über dem Horizont` : 'unter dem Horizont'} />
        <Fact t="Höchster Stand" v={rises.alt > 0 ? `${snHm(rises.ms)} Uhr` : '–'} u={rises.alt > 0 ? `${Math.round(rises.alt)}° hoch im ${dirName(rises.az)}` : 'bleibt die ganze Nacht unter dem Horizont'} />
        <Fact t="Womit" v={o.tool === 'Auge' ? 'Bloßes Auge' : 'Fernglas'} u={o.id === 'milchstrasse' ? 'nur an dunklen Orten ohne Mond' : o.tool === 'Fernglas' ? 'an dunklen Orten ahnst du es auch ohne' : o.mag < 1 ? 'auch in der Stadt' : 'am Stadtrand und auf dem Land'} />
      </div></section>
      <section className="sn-sec">
        <div className="sn-sh2 is-clock"><Play {...s} /><div><h2 className="sn-h2">So zieht es durch die Nacht</h2><div className="sn-sm">Gelb: am Himmel zu sehen. Je weißer der Hintergrund, desto eher sind Wolken davor.</div></div></div>
        <Clock night={s.night} place={s.at} ms={s.ms} set={s.setMs} playing={s.playing} toggle={s.toggle}>
          <svg className="sn-curve" viewBox="0 0 1000 220" preserveAspectRatio="none" role="img" aria-label={`Höhe über dem Horizont im Lauf der Nacht. ${seenText(x)}`}>
            <defs><linearGradient id="sn-veil" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="0">{x.samples.map((q) => <stop key={q.ms} offset={Number(X(q.ms)) / 1000} stopColor="#fff" stopOpacity={q.p == null ? 0 : (1 - q.p) * 0.42} />)}</linearGradient></defs>
            <rect width="1000" height="220" fill="url(#sn-veil)" />
            <rect x="0" y="190" width="1000" height="30" fill="#05070F" />
            <path d={line(x.samples)} fill="none" stroke="#8E9BD8" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeDasharray="3 6" />
            {x.windows.map((w) => <path key={w.a} d={line(x.samples.filter((q) => q.ms >= w.a && q.ms <= w.b))} fill="none" stroke="#FFC83D" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
          </svg>
        </Clock>
      </section>
      <section className={`sn-sec${o.see ? ' sn-two' : ''}`}>
        <div><h2 className="sn-h2">So findest du hin</h2><p className="sn-big">{o.find}{now && ` ${now}`}</p>
          {months.length > 0 && <><h2 className="sn-h2 is-next">Die nächsten zwölf Monate</h2>
            <div className="sn-mo" role="img" aria-label={months.map((m) => `${m.name}: ${m.eve && m.morn ? 'abends und morgens gut' : m.eve ? 'abends gut' : m.morn ? 'morgens gut' : 'nicht günstig'}`).join(', ')}>{months.map((m, i) => <span key={i}><i className={m.eve ? 'is-eve' : ''} /><i className={m.morn ? 'is-morn' : ''} />{m.name[0]}</span>)}</div>
            <p className="sn-sm sn-key"><span><i className="is-eve" />abends gut</span><span><i className="is-morn" />morgens gut</span></p></>}</div>
        {o.see && <div className="sn-eye"><h2 className="sn-h2">So sieht es aus</h2><canvas ref={eye} role="img" aria-label={o.see[glass]} /><Seg label="Womit du schaust" items={SN_GLASS.map((t, i) => [i as SnGlass, t] as const)} on={glass} pick={setGlass} /><p>{o.see[glass]} <span className="sn-sm">Gezeichnet, kein Foto.</span></p></div>}
      </section>
      <section className="sn-sec"><h2 className="sn-h2">In welcher Nacht klappt es?</h2>
        <Nights nights={s.nights} judges={s.judges} on={s.n} pick={(i) => s.open({ date: i ? s.nights[i].dateISO : null })} text={(i) => { const q = all[i].best, g = q && snStage(q.p); return !q ? 'nicht zu sehen' : g ? `${g === 'gut' && s.judges[i]?.stage !== 'gut' ? 'Kurz gute Chance' : SN_STAGE_TEXT[g]}, um ${snHour(q.ms)} Uhr` : `um ${snHour(q.ms)} Uhr, Wolken unbekannt`; }} />
      </section>
    </SnDossier>
  );
}
