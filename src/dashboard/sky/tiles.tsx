/** The eight tiles „Weitere Werte" of the sky dashboard and what opens behind each (audit/dashboard.md §14). */
import { memo, useState, type ReactNode } from 'react';
import { hhmm, localParts, num } from '../format';
import type { DashboardVM, DayHour } from '../model/types';
import { sunAt, type SunDay } from './skyAstro';
import { FLAT_DEG, skylineAt, skylineTop, type Skyline } from './skyline';
import { cover, deg, kmh, near50, pollenWord, windFrom, type SkyDay } from './skyModel';
import { SKY_COLORS as C, Sheet, Spark } from './parts';

export interface TileCtx {
  vm: DashboardVM; hs: DayHour[]; hour: number; day: SkyDay; days: SkyDay[]; suns: SunDay[]; skyline: Skyline | null; lat: number; lon: number; elev: number | null;
}
export interface Tile { id: string; name: string; value: string; sub: string; art: ReactNode; sheet: ReactNode }

const DAY3 = ['heute', 'morgen', 'übermorgen'];
const UV = ['#7a9466', '#7a9466', '#e0b13c', '#e0b13c', '#e0b13c', '#d97a2c', '#d97a2c', '#c2452e', '#c2452e', '#c2452e', '#7d4aa8'];

function SunArc({ c }: { c: TileCtx }) {
  const Y = (a: number) => 54 - Math.max(-4, a) * 0.8, ridge: string[] = [], path: string[] = [];
  for (let i = 0; i <= 60; i++) ridge.push(`${i / 0.6},${Y(skylineAt(c.skyline, 60 + i * 4)).toFixed(1)}`);
  for (let t = c.day.from; t < c.day.to; t += 900_000) { const s = sunAt(t, c.lat, c.lon); if (s.alt > -2) path.push(`${((s.az - 60) / 2.4).toFixed(1)},${Y(s.alt).toFixed(1)}`); }
  return (
    <svg viewBox="0 0 100 58" preserveAspectRatio="none" aria-hidden="true" style={{ overflow: 'hidden' }}>
      <polyline points={path.join(' ')} fill="none" stroke={C.sun} strokeWidth="3" vectorEffect="non-scaling-stroke" />
      <polygon points={`0,58 ${ridge.join(' ')} 100,58`} fill="#6d7f86" />
    </svg>
  );
}

export function skyTiles(c: TileCtx): Tile[] {
  const { vm, hs, day, days, suns } = c, h = hs[c.hour], mark = c.hour - day.a, slice = hs.slice(day.a, day.b), k = day.i;
  const of = (f: (x: DayHour) => number | null) => slice.map(f), some = (v: Array<number | null>) => v.filter((x): x is number => x != null);
  const big = (v: Array<number | null>, color: string, unit: string, lo: number, hi: number, value: string, sub: string, bars = false, note = ''): ReactNode => {
    const r = some(v);
    if (r.length < 2) return <p>Für diesen Tag gibt es hier keine Werte.</p>;
    return (
      <>
        <div className="sky-big">{value}</div><p>{sub}</p>
        <div className="sky-chart"><Spark v={v} color={color} lo={lo} hi={hi} mark={mark} bars={bars} /></div>
        <div className="sky-ends"><span>{hhmm(slice[0].t)}</span><span>{day.name}</span><span>24 Uhr</span></div>
        <p>Von {num(Math.min(...r))} bis {num(Math.max(...r))} {unit} an diesem Tag{note}.</p>
      </>
    );
  };
  const sun = suns[k], best = sun.seen.reduce<[number, number] | null>((m, q) => (!m || q[1] - q[0] > m[1] - m[0] ? q : m), null), hills = skylineTop(c.skyline) >= FLAT_DEG;
  const gust = of((x) => kmh(x.gust)), dir = h.dir == null ? 'Richtung unklar' : `aus ${windFrom(h.dir)}`, windSub = h.gust == null ? dir : `${dir}, Böen bis ${kmh(h.gust)} km/h`;
  const layers = h.clcl != null && h.clcm != null && h.clch != null, cloud = of((x) => x.clct), sl = of((x) => x.snowline), slMax = Math.max(1000, c.elev ?? 0, ...some(sl)) * 1.1;
  const ps = of((x) => x.ps), pr = some(ps), later = hs[c.hour + 3]?.ps, dp = h.ps != null && later != null ? later - h.ps : null;
  const uv = vm.uv.days[k]?.value ?? null, pollen = vm.pollen.species.filter((s) => (s.levels[k] ?? 0) > 0), hasPollen = vm.pollen.state === 'ok' && vm.pollen.species.length > 0;
  const wait = (s: string) => (s === 'loading' ? 'wird geladen' : 'keine Angabe');
  const val = (v: number | null | undefined, unit: string) => (v == null ? 'keine Angabe' : `${num(v)} ${unit}`);
  const slSub = h.snowline == null ? 'für diese Stunde nicht berechnet' : c.elev == null ? '' : h.snowline <= c.elev ? 'Schnee bis zum Ort' : `${near50(h.snowline - c.elev)} über dem Ort`;
  const windV = val(kmh(h.w50), 'km/h'), cloudV = val(h.clct, '%'), slV = h.snowline == null ? 'keine Angabe' : near50(h.snowline), rhV = val(h.rh, '%'), psV = val(h.ps, 'hPa');
  const rhSub = h.td == null ? '' : `Taupunkt ${deg(h.td)}`, psSub = dp == null ? 'in Ortshöhe' : Math.abs(dp) < 1 ? 'bleibt etwa gleich' : dp < 0 ? 'fällt' : 'steigt';
  const bar = (y: number, v: number) => <><rect x="0" y={y} width="100" height="13" rx="4" fill={C.empty} /><rect x="0" y={y} width={v} height="13" rx="4" fill={C.cloud} /></>;
  const psLo = pr.length ? Math.min(...pr) - 2 : 0, psHi = pr.length ? Math.max(...pr) + 2 : 1, gustHi = Math.max(40, ...some(gust));

  return [
    { id: 'sun', name: 'Sonne', value: best ? `${hhmm(best[0])} bis ${hhmm(best[1])}` : 'nicht zu sehen', sub: hills ? 'steht sie über den Bergen' : 'steht sie über dem Horizont', art: <SunArc c={c} />,
      sheet: (
        <>
          <p>Aufgang und Untergang gelten für freie Sicht. Die letzte Spalte rechnet {c.skyline ? 'die Berge rundum ein' : 'ohne Berge, weil keine Höhendaten geladen sind'}. Wolken sind nicht berücksichtigt.</p>
          <table><tbody>
            <tr><th>Tag</th><th>Aufgang</th><th>Untergang</th><th>zu sehen</th></tr>
            {days.slice(0, 7).map((d) => { const s = suns[d.i]; return <tr key={d.from}><td>{d.name}</td><td>{s.up == null ? '–' : hhmm(s.up)}</td><td>{s.down == null ? '–' : hhmm(s.down)}</td><td>{s.seen.length ? s.seen.map((q) => <div key={q[0]}>{hhmm(q[0])} bis {hhmm(q[1])}</div>) : 'nie'}</td></tr>; })}
          </tbody></table>
        </>
      ) },
    { id: 'wind', name: 'Wind', value: windV, sub: windSub, art: <Spark v={gust} color={C.gust} lo={0} hi={gustHi} mark={mark} bars />, sheet: big(gust, C.gust, 'km/h', 0, gustHi, windV, windSub, true, ' (Böen)') },
    { id: 'cloud', name: 'Wolken', value: cloudV, sub: layers ? 'hoch, mittel, tief' : 'Himmel bedeckt',
      art: layers ? <svg viewBox="0 0 100 58" preserveAspectRatio="none" aria-hidden="true">{bar(5, cover(h, 'clch'))}{bar(23, cover(h, 'clcm'))}{bar(41, cover(h, 'clcl'))}</svg> : <Spark v={cloud} color={C.cloud} lo={0} hi={100} mark={mark} bars />,
      sheet: <>{big(cloud, C.cloud, '%', 0, 100, cloudV, 'des Himmels bedeckt', true)}{layers && <p>Hohe Wolken {num(h.clch)} %, mittelhohe {num(h.clcm)} %, tiefe {num(h.clcl)} %.</p>}</> },
    { id: 'snow', name: 'Schneefallgrenze', value: slV, sub: slSub, art: some(sl).length > 2 ? <Spark v={sl} color={C.snow} lo={0} hi={slMax} mark={mark} /> : null, sheet: big(sl, C.snow, 'm', 0, slMax, slV, slSub) },
    { id: 'rh', name: 'Luftfeuchte', value: rhV, sub: rhSub, art: <Spark v={of((x) => x.rh)} color="#2f649e" lo={0} hi={100} mark={mark} />, sheet: big(of((x) => x.rh), '#2f649e', '%', 0, 100, rhV, rhSub) },
    { id: 'ps', name: 'Luftdruck', value: psV, sub: psSub, art: pr.length > 2 ? <Spark v={ps} color={C.ink} lo={psLo} hi={psHi} mark={mark} /> : null, sheet: big(ps, C.ink, 'hPa', psLo, psHi, psV, `${psSub}${dp == null ? '' : ' in den nächsten 3 Stunden'}`) },
    { id: 'uv', name: 'UV-Index', value: uv == null ? wait(vm.uv.state) : num(uv) ?? '', sub: uv == null ? (vm.uv.state === 'ok' ? 'gibt es für 3 Tage' : vm.uv.na ? 'hier nicht verfügbar' : '') : uv < 3 ? 'schwach, kein Schutz nötig' : uv < 6 ? 'mittel, Schutz sinnvoll' : uv < 8 ? 'hoch, Schutz nötig' : 'sehr hoch, Schatten suchen',
      art: uv == null ? null : <svg viewBox="0 0 100 58" preserveAspectRatio="none" aria-hidden="true">{UV.map((f, q) => <rect key={q} x={q * 9.2} y="38" width="7.4" height="14" rx="1.5" fill={q < uv ? f : C.empty} />)}</svg>,
      sheet: vm.uv.state === 'ok' ? <><table><tbody>{DAY3.map((d, i) => <tr key={d}><td>{d}</td><td>{num(vm.uv.days[i]?.value) ?? '–'}</td></tr>)}</tbody></table><p>{vm.uv.caption.t}</p></> : <p>{vm.uv.na ?? 'Der UV-Index wird noch geladen.'}</p> },
    { id: 'pollen', name: 'Pollen', value: !hasPollen ? wait(vm.pollen.state) : k > 2 ? 'keine Angabe' : pollen.length ? pollen.map((s) => s.name).join(', ') : 'keine', sub: hasPollen ? (k > 2 ? 'gibt es für 3 Tage' : `${vm.pollen.species.length} Arten geprüft`) : vm.pollen.na ? 'hier nicht verfügbar' : '',
      art: hasPollen && k < 3 ? <svg viewBox="0 0 100 58" preserveAspectRatio="none" aria-hidden="true">{vm.pollen.species.map((s, q) => { const l = Math.max(0, s.levels[k] ?? 0), w = 100 / vm.pollen.species.length; return <rect key={s.name} x={q * w} y={50 - l * 14} width={w * 0.78} height={4 + l * 14} rx="1.5" fill={l > 0 ? '#c79a2b' : '#d5cab0'} />; })}</svg> : null,
      sheet: hasPollen ? <><table><tbody><tr><th>Art</th>{DAY3.map((d) => <th key={d}>{d}</th>)}</tr>{vm.pollen.species.map((s) => <tr key={s.name}><td>{s.name}</td>{DAY3.map((d, i) => <td key={d}>{pollenWord(s.levels[i] ?? null)}</td>)}</tr>)}</tbody></table><p>{vm.pollen.caption.t}</p></> : <p>{vm.pollen.na ?? 'Der Pollenflug wird noch geladen.'}</p> },
  ];
}

/** Memoised and fed with a deferred hour: while the ribbon moves, the sky and the big number go first. */
export const MoreValues = memo(function MoreValues(c: TileCtx) {
  const [open, setOpen] = useState<string | null>(null);
  const tiles = skyTiles(c), sheet = tiles.find((t) => t.id === open), day = c.day.name.replace('Heute', 'heute').replace('Morgen', 'morgen');
  return (
    <section className="sky-d4">
      <h2>Weitere Werte, {c.hour === 0 ? 'jetzt' : `${day} ${localParts(c.hs[c.hour].t).h} Uhr`}</h2>
      <div className="sky-tiles">
        {tiles.map((t) => <button type="button" key={t.id} aria-haspopup="dialog" onClick={() => setOpen(t.id)}><span>{t.name}</span><b>{t.value}</b><small>{t.sub}</small>{t.art}</button>)}
      </div>
      {sheet && <Sheet title={sheet.name} onClose={() => setOpen(null)}>{sheet.sheet}</Sheet>}
    </section>
  );
});
