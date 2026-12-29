/**
 * Phase GD — the panels of the new dossier: weather by elevation with 14 days to tap, snow depth beside a person and the measured station, the
 * state of the ice in three questions, the change over the years in one chart, and the searchable table of every value.
 * Pure presentation: every number comes ready from the documents or from `glacierDossierView.ts`; each carries its origin (`data-origin` + mark).
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GLACIER_ORIGIN_LABEL, type GlacierCatalogEntry, type GlacierOrigin } from './glacierContract';
import type { GlacierHypsoDoc } from './glacierClient';
import type { GlacierSnowpackRow } from './glacierSnowpackContract';
import { GLACIER_WEATHER_WIND_NOTE, type GlacierWeatherRow } from './glacierWeatherContract';
import { compassOf } from './glacierWeatherView';
import type { StnView } from './glacierStationView';
import { CumulChart, LengthChart, ProjectionChart, SSP_COLOUR } from './GlacierCharts';
import { hugFigure, indexWord, projectionSentence, dateDeLong, type CumPoint, type HugonnetView, type MassRow, type MeltView, type ProjectionView, type SeasonSummary } from './glacierSheetModel';
import { fmt0, fmt1, fmtKm2, fmtSigned } from './glacierView';
import { cmText, LEVEL_NAME, newSnowText, packAtStation, packDepth, SNOW_MEANING, thawBands, thawText, VALUE_TOPICS, type DossierDay, type ValueRow, type ValueTopic } from './glacierDossierView';

/** Origin as a small shape beside the value: filled dot = measured, ring = model, square = satellite, diamond = official. */
export function Mark({ origin }: { origin: GlacierOrigin }) {
  const l = GLACIER_ORIGIN_LABEL[origin];
  return <i className={`gl-nd-o is-${origin}`} role="img" aria-label={l} title={`Herkunft: ${l}`} />;
}
export function MarkKey() {
  return <p className="gl-nd-key">{(['measured', 'model', 'satellite', 'official'] as const).map((o) => <span key={o}><i className={`gl-nd-o is-${o}`} aria-hidden="true" />{GLACIER_ORIGIN_LABEL[o]}</span>)}</p>;
}
export function NoData({ why }: { why: string }) { return <p className="gl-nodata"><strong>Keine Daten.</strong> {why}</p>; }

/** Width of an element, followed while it is on the page (the drawings are laid out in real pixels, so their text keeps its size). */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// --- weather -----------------------------------------------------------------------------------------------------------------------------
/** The glacier as a slope: elevation upwards, the share of the area to the right; without elevation bands a straight line between the three heights. */
function Profile({ g, hyp, row, day, nowT, stations }: {
  g: GlacierCatalogEntry; hyp: GlacierHypsoDoc['glaciers'][string] | null; row: GlacierWeatherRow; day: number; nowT: readonly number[] | null; stations: StnView | null;
}) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const HGT = 330, L = 6, R = Math.max(120, W - 6), top = 34, bottom = 300;
  const z0 = g.z[0], z1 = Math.max(g.z[2], z0 + 50), pad = (z1 - z0) * 0.08;
  const y = (z: number) => bottom - ((z - z0 + pad) * (bottom - top)) / (z1 - z0 + 2 * pad);
  const curve = useMemo(() => {
    const a = hyp?.a ?? [], sum = a.reduce((s, v) => s + v, 0);
    if (!hyp || !(sum > 0)) return [[0, z0], [0.5, g.z[1]], [1, z1]] as [number, number][];
    let q = 0;
    return [[0, z0] as [number, number], ...a.map((v, i) => { q += v; return [q / sum, Math.min(z1, Math.max(z0, hyp.z0 + (i + 1) * 50))] as [number, number]; })];
  }, [hyp, z0, z1, g.z]);
  const x = (s: number) => L + (R - L) * s;
  const shareAt = (z: number) => { const i = curve.findIndex((p) => p[1] >= z); if (i <= 0) return i ? 1 : 0; const a = curve[i - 1], b = curve[i]; return a[0] + ((b[0] - a[0]) * (z - a[1])) / Math.max(1, b[1] - a[1]); };
  const line = curve.map(([s, z], i) => `${i ? 'L' : 'M'}${x(s).toFixed(1)} ${y(z).toFixed(1)}`).join('');
  const bands = thawBands(row.z, row.tx.map((t) => t[day]), z0, z1), thaw = thawText(bands, z0, z1);
  const edges = bands.flat().filter((z) => z > z0 && z < z1), top0 = edges.length ? y(Math.max(...edges)) - 8 : 14;
  // stations with a temperature stand at their elevation on the left, where the slope is low; two at most, never on top of each other
  const pins: { y: number; name: string; text: string }[] = [];
  for (const s of nowT ? stations?.stations ?? [] : []) {
    const t = s.values.find((v) => v.q === 't')?.text;
    if (!t || s.elev < z0 + (z1 - z0) * 0.35 || s.elev > z1 + pad || pins.length > 1 || pins.some((p) => Math.abs(p.y - y(s.elev)) < 44)) continue;
    pins.push({ y: y(s.elev), name: `${s.name}, ${fmt0(s.elev)} m`, text: `${t} gemessen` });
  }
  return (
    <div ref={ref} className="gl-nd-prof">
      {W > 0 && (
        <svg width={W} height={HGT} role="img" aria-label={`Gletscher nach Höhe: ${LEVEL_NAME.map((n, i) => `${n} ${fmt0(row.z[i])} m, ${nowT ? `${fmt1(nowT[i])} °C` : `${fmt0(row.tn[i][day])} bis ${fmt0(row.tx[i][day])} °C`}`).join('; ')}; Tagesmaximum: ${thaw}`}>
          <path d={`${line}L${R} ${HGT - 6}L${L} ${HGT - 6}Z`} fill="#CFE5ED" />
          <path d={line} fill="none" stroke="var(--gl-accent)" strokeWidth="2.5" strokeLinejoin="round" />
          <g className="gl-nd-zf" data-origin="model">
            {edges.map((z) => <line key={z} x1={L} x2={R} y1={y(z)} y2={y(z)} stroke="var(--gl-loss)" strokeWidth="2" strokeDasharray="6 5" />)}
            <text x={edges.length ? R : L} y={top0} textAnchor={edges.length ? 'end' : 'start'}>{`Wärmste Stunde: ${thaw[0].toLowerCase()}${thaw.slice(1)}`}</text>
          </g>
          {pins.map((p) => <g key={p.name}><circle cx={L + 12} cy={p.y} r="6" fill="var(--gl-prov-measured-dot)" /><text x={L + 25} y={p.y - 3}>{p.name}</text><text x={L + 25} y={p.y + 15} className="is-v" data-origin="measured">{p.text}</text></g>)}
          {row.z.map((z, i) => {
            const X = Math.min(R - 4, Math.max(L + 4, x(shareAt(z)))), Y = y(Math.min(z1, Math.max(z0, z)));
            const v = nowT ? `${fmt1(nowT[i])} °C` : `${fmt0(row.tn[i][day])} bis ${fmt0(row.tx[i][day])} °C`;
            const at = i === 2 ? { x: X - 12, y: Y - 26, a: 'end' as const } : i === 1 ? { x: X + 6, y: Y + 24, a: 'start' as const } : { x: X + 14, y: Y + 2, a: 'start' as const };
            return <g key={i}><circle cx={X} cy={Y} r="5.5" fill="#fff" stroke="var(--gl-prov-model-dot)" strokeWidth="2.5" /><text x={at.x} y={at.y} textAnchor={at.a}>{LEVEL_NAME[i]}, {fmt0(z)} m</text><text x={at.x} y={at.y + 18} textAnchor={at.a} className="is-v" data-origin="model">{v}</text></g>;
          })}
        </svg>
      )}
    </div>
  );
}

export function WeatherPanel({ g, hyp, row, pack, melt, days, today, day, onDay, nowT, stations, neighbourName }: {
  g: GlacierCatalogEntry; hyp: GlacierHypsoDoc['glaciers'][string] | null; row: GlacierWeatherRow; pack: GlacierSnowpackRow | null; melt: MeltView | null; days: readonly DossierDay[]; today: number; day: number;
  onDay: (d: number) => void; nowT: readonly number[] | null; stations: StnView | null; neighbourName: string | null;
}) {
  const isNow = day === today, zf = melt?.fresh ? melt.zf[day] ?? null : null;
  const hn = pack?.hnd[1][day] ?? null, hq = pack?.hnq ? [pack.hnq[1][0][day], pack.hnq[1][1][day]] : null;
  const rows: { k: string; v: string; note?: string }[] = [
    { k: 'Temperatur, Mitte', v: `${fmt1(row.tn[1][day])} bis ${fmt1(row.tx[1][day])} °C` },
    ...(hn != null ? [{ k: 'Neuschnee, Mitte', v: newSnowText(hn, hq?.[1] ?? null), note: hq && hq[1] >= 1 ? `Spanne ${fmt0(hq[0])} bis ${fmt0(hq[1])} cm` : undefined }] : []),
    ...(row.w ? [{ k: 'Wind', v: `${fmt0(row.w[day])} km/h${row.wd?.[day] != null ? ` aus ${compassOf(row.wd[day]!)}` : ''}`, note: row.gx ? `Böen bis ${fmt0(row.gx[day])}${row.gq ? `, Spanne ${fmt0(row.gq[day][0])} bis ${fmt0(row.gq[day][1])}` : ''}` : undefined }] : []),
    ...(row.c ? [{ k: 'Wolken', v: `${fmt0(row.c[day])} %` }] : []),
    ...(zf != null ? [{ k: 'Nullgradgrenze', v: `${fmt0(zf)} m`, note: melt?.zs === 'cells' ? 'höchster Stand des Tages' : 'Tageshöchststand, aus der Temperatur am Gletscher geschätzt' }] : []),
  ];
  return (
    <div className="gl-nd-card">
      <div className="gl-nd-wx">
        <Profile g={g} hyp={hyp} row={row} day={day} nowT={isNow ? nowT : null} stations={stations} />
        <div className="gl-nd-read" aria-live="polite">
          <h3>{isNow ? 'Heute' : days[day].long}, {days[day].date}<Mark origin="model" /></h3>
          <dl>{rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd data-origin="model">{r.v}{r.note && <small>{r.note}</small>}</dd></div>)}</dl>
          {!row.w && <p className="gl-nd-fine">Wind, Niederschlag und Wolken fehlen: dieser kleine Gletscher rechnet mit dem Antrieb des Nachbarn{neighbourName ? ` ${neighbourName}` : ''}.</p>}
        </div>
      </div>
      <div className="gl-nd-days" role="group" aria-label="Tag wählen">
        {days.map((d) => {
          const v = pack?.hnd[1][d.i] ?? null;
          return (
            <button key={d.i} type="button" aria-pressed={d.i === day} onClick={() => onDay(d.i)} aria-label={`${d.long}, ${d.date}: ${fmt0(row.tn[1][d.i])} bis ${fmt0(row.tx[1][d.i])} Grad${v != null ? `, Neuschnee ${newSnowText(v, null)}` : ''}`}>
              <b>{d.i === today ? 'Heute' : d.wd}</b><small>{d.date}</small><b className="is-t">{fmt0(row.tx[1][d.i])}°</b><small>{fmt0(row.tn[1][d.i])}°</small>{pack && <em>{v != null && v >= 1 ? `${fmt0(v)} cm` : '–'}</em>}
            </button>
          );
        })}
      </div>
      <p className="gl-nd-fine">Höchster und tiefster Wert in der Mitte des Gletschers{pack ? ', blau der Neuschnee' : ''}. Modell, im Hochgebirge noch nicht nachgemessen.{row.w ? ` Wind: ${GLACIER_WEATHER_WIND_NOTE}.` : ''}</p>
    </div>
  );
}

// --- snow --------------------------------------------------------------------------------------------------------------------------------
const PERSON_CM = 175;
function Depth({ row, day, station }: { row: GlacierSnowpackRow; day: number | null; station: { name: string; elev: number; cm: number } | null }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const HGT = 340, B = 286, T = 26;
  const v = packDepth(row, day), hi = day != null && row.hsq ? row.hsq.map((q) => q[1][day]) : null, lo = day != null && row.hsq ? row.hsq.map((q) => q[0][day]) : null;
  const st = day == null ? station : null;
  const max = Math.max(200, ...row.hs, ...v, ...(hi ?? []), st?.cm ?? 0) * 1.06, k = (B - T) / max;
  const step = max > 900 ? 300 : max > 450 ? 200 : 100, ticks: number[] = [];
  for (let m = step; m < max; m += step) ticks.push(m);
  const n = st ? 5 : 4, axis = W < 460 ? 28 : 0, cw = (W - axis) / n, bw = Math.min(70, cw * 0.6), X = (i: number) => axis + cw * i + (cw - bw) / 2;
  const y = (cm: number) => B - cm * k;
  const px = X(0) + bw / 2, ph = PERSON_CM * k;
  return (
    <div ref={ref}>
      {W > 0 && (
        <svg width={W} height={HGT} role="img" aria-label={`Schneehöhe: ${LEVEL_NAME.map((l, i) => `${l} ${cmText(v[i])}`).join(', ')}${st ? `; gemessen an ${st.name}: ${cmText(st.cm)}` : ''}; zum Vergleich ein Mensch mit 1,75 m`}>
          {ticks.map((m) => <g key={m}><line x1="0" x2={W} y1={y(m)} y2={y(m)} stroke="#E8DFC9" /><text x="0" y={y(m) - 4}>{m / 100} m</text></g>)}
          <g fill="var(--gl-ink)" transform={`translate(${px} ${B}) scale(${ph / 175})`}>
            <circle cx="0" cy="-161" r="13" /><path d="M-22 -140Q0 -151 22 -140L27 -80H17L13 -122L14 0H3L0 -78L-3 0H-14L-13 -122L-17 -80H-27Z" />
          </g>
          <text x={px} y={B + 20} textAnchor="middle">1,75 m</text>
          {v.map((cm, i) => {
            const x = X(i + 1), base = Math.min(cm, row.hs[i]), topCm = Math.max(cm, hi?.[i] ?? 0);
            return (
              <g key={i} data-origin="model">
                <rect x={x} width={bw} y={y(base)} height={base * k} rx="4" fill="#A9D2E1" />
                {day != null && cm > row.hs[i] + 0.5 && <rect x={x} width={bw} y={y(cm)} height={Math.max(1, (cm - row.hs[i]) * k - 2)} rx="4" fill="var(--gl-accent)" />}
                {hi && lo && hi[i] - lo[i] >= 1 && <path d={`M${x + bw / 2} ${y(lo[i])}V${y(hi[i])}M${x + bw / 2 - 6} ${y(hi[i])}h12M${x + bw / 2 - 6} ${y(lo[i])}h12`} stroke="var(--gl-ink)" strokeWidth="1.6" fill="none" />}
                <text x={x + bw / 2} y={y(topCm) - 8} textAnchor="middle" className="is-v">{cmText(cm)}</text>
                <text x={x + bw / 2} y={B + 20} textAnchor="middle">{LEVEL_NAME[i]}</text><text x={x + bw / 2} y={B + 38} textAnchor="middle">{fmt0(row.z[i])} m</text>
              </g>
            );
          })}
          {st && <g data-origin="measured"><rect x={X(4)} width={bw} y={y(st.cm)} height={st.cm * k} rx="4" fill="var(--gl-prov-measured-dot)" /><text x={X(4) + bw / 2} y={y(st.cm) - 8} textAnchor="middle" className="is-v">{cmText(st.cm)}</text><text x={X(4) + bw / 2} y={B + 20} textAnchor="middle" className="is-m">gemessen</text><text x={X(4) + bw / 2} y={B + 38} textAnchor="middle">{fmt0(st.elev)} m</text></g>}
          <line x1="0" x2={W} y1={B} y2={B} stroke="#A89C80" />
        </svg>
      )}
    </div>
  );
}

/** Snow depths the stations measured, as numbers (their text is "76 cm"). */
export const stationSnow = (v: StnView | null): { name: string; elev: number; cm: number; km: number }[] => (v?.stations ?? []).flatMap((s) => {
  const m = /^([\d.]+) cm$/.exec(s.values.find((x) => x.q === 'snow')?.text ?? '');
  return m ? [{ name: s.name, elev: s.elev, cm: Number(m[1].replace(/\./g, '')), km: s.km }] : [];
});

export function SnowPanel({ row, note, days, today, day, onDay, stations }: {
  row: GlacierSnowpackRow; note: string; days: readonly DossierDay[]; today: number; day: number; onDay: (d: number) => void; stations: StnView | null;
}) {
  const [lv, setLv] = useState(1);
  const st = stationSnow(stations)[0] ?? null, at = day === today ? null : day;
  // a station inside the glacier's outline is the one measurement on its ground: big, next to what the model says at exactly its elevation
  const here = st && stations?.from === 'outline' && st.km === 0 ? st : null, model = st ? packAtStation(row, st.elev) : null;
  const vals = row.hnd[lv], hi = row.hnq?.[lv][1] ?? null, lo = row.hnq?.[lv][0] ?? null;
  const max = Math.max(20, ...vals, ...(hi ?? [])), k = 176 / max;
  return (
    <div className="gl-nd-card">
      {here && (
        <div className="gl-nd-here">
          <p data-origin="measured"><b>{cmText(here.cm)}</b><span>gemessen<Mark origin="measured" /></span></p>
          {model != null && <p data-origin="model"><b>{cmText(model)}</b><span>berechnet<Mark origin="model" /></span></p>}
          <p className="is-t">Station {here.name} auf {fmt0(here.elev)} m, innerhalb des Gletscherumrisses. Ob sie auf Eis steht, sagt der Betreiber nicht.</p>
        </div>
      )}
      <div className="gl-nd-snow">
        <div>
          <h3>{at == null ? 'Schneehöhe im Gelände jetzt' : `Schneehöhe im Gelände, Ende ${days[day].long}, ${days[day].date}`}<Mark origin="model" /></h3>
          <Depth row={row} day={at} station={st} />
        </div>
        <div>
          <div className="gl-nd-row"><h3>Neuschnee je Tag<Mark origin="model" /></h3>
            <div className="gl-nd-seg" role="group" aria-label="Höhe">{[2, 1, 0].map((i) => <button key={i} type="button" aria-pressed={lv === i} onClick={() => setLv(i)}>{LEVEL_NAME[i]}</button>)}</div></div>
          <div className="gl-nd-cols" role="group" aria-label="Tag wählen">
            {days.map((d) => {
              const v = vals[d.i], q = hi && lo ? [lo[d.i], hi[d.i]] : null;
              return (
                <button key={d.i} type="button" aria-pressed={d.i === day} onClick={() => onDay(d.i)} data-origin="model" aria-label={`${d.long}, ${d.date}: ${fmt0(v)} cm Neuschnee${q ? `, Spanne ${fmt0(q[0])} bis ${fmt0(q[1])} cm` : ''}`}>
                  <i><u style={{ height: Math.max(2, v * k) }} />{q && q[1] >= 1 && <s style={{ bottom: q[0] * k, height: (q[1] - q[0]) * k }} />}{v >= 1 && <em style={{ bottom: Math.max(v, q?.[1] ?? 0) * k + 2 }}>{fmt0(v)}</em>}</i>
                  <b>{d.wd}</b><small>{d.date}</small>
                </button>
              );
            })}
          </div>
          <p className="gl-nd-fine">Zentimeter in 24 Stunden. {row.hnq ? 'Senkrechter Strich: 8 von 10 Rechnungen liegen darin.' : 'Ohne Spanne: dieser Gletscher rechnet mit dem Antrieb eines Nachbarn.'} Tag antippen, dann wächst die Schneehöhe {row.hsd ? 'mit' : ''}.</p>
        </div>
      </div>
      <p className="gl-nd-note"><strong>Schneehöhe und Neuschnee sind {note}.</strong>{` ${SNOW_MEANING}`}{here ? '' : st ? ` Die nächste Messstation steht neben dem Gletscher: ${st.name}, ${fmt0(st.elev)} m, gemessen ${cmText(st.cm)}${model != null ? `, berechnet auf dieser Höhe ${cmText(model)}` : ''}.` : ' Eine Messstation mit Schneehöhe gibt es in der Nähe nicht.'}</p>
    </div>
  );
}

// --- ice ----------------------------------------------------------------------------------------------------------------------------------
export function IcePanel({ g, melt, meltWhy, season, nowMs, tongueMin }: {
  g: GlacierCatalogEntry; melt: MeltView | null; meltWhy: string | null; season: SeasonSummary | null; nowMs: number; tongueMin: readonly number[] | null;
}) {
  // the tongue's own temperature (weather run) decides; melt documents without `temp` still carry it down from the middle by a fixed lapse and miss cold air in the valley (V-GD-4)
  const frost = tongueMin ? tongueMin.map((t) => t < 0) : null, nFrost = frost?.filter(Boolean).length ?? 0;
  const ok = melt && melt.fresh && melt.todayIdx ? melt : null, t = ok?.todayIdx ?? null;
  const next = ok ? ok.idx.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  const s = season?.last ?? null, age = s ? Math.floor((nowMs - Date.parse(`${s.date}T12:00:00Z`)) / 86_400_000) : null;
  const satWhy = g.country === 'DE' ? 'Für die vier deutschen Gletscher gibt es keine Satellitenzahl.' : g.klass === 'C' ? 'Für Gletscher unter 0,1 km² gibt es keine Satellitenzahl.' : !s ? 'Noch keine klare Satellitenszene.' : null;
  return (
    <div className="gl-nd-ice">
      <div className="gl-nd-card">
        <h3>Schmilzt es?<Mark origin="model" /></h3>
        {t && next ? (
          <>
            <p className="gl-nd-big" data-origin="model" data-melt-index={t[1]}>{({ 'kaum Schmelze': 'Kaum', 'schwache Schmelze': 'Schwach', 'mäßige Schmelze': 'Mäßig', 'starke Schmelze': 'Stark', 'sehr starke Schmelze': 'Sehr stark' } as Record<string, string>)[indexWord(t[1])]}</p>
            <div className="gl-nd-bar" aria-hidden="true"><i style={{ width: `${Math.max(1.5, t[1])}%` }} /></div>
            <div className="gl-nd-ends"><span>{t[1]} von 100</span><span>sehr heißer Sommertag</span></div>
            <p>In den nächsten 14 Tagen höchstens {next[1]}, Spanne bis {Math.max(...ok!.idx.map((q) => q[2]))}. Der Index hat keine Einheit.</p>
          </>
        ) : <NoData why={meltWhy ?? 'Der Schmelzlauf fehlt für diesen Gletscher.'} />}
      </div>
      <div className="gl-nd-card">
        <h3>Liegt Schnee darauf?{ok && <Mark origin="model" />}</h3>
        {ok ? (
          <>
            <p className="gl-nd-big" data-origin="model">{ok.ice <= 5 ? 'Fast überall' : ok.ice <= 40 ? 'Zum größten Teil' : ok.ice <= 75 ? 'Nur zum Teil' : 'Kaum noch'}</p>
            <div className="gl-nd-bar" aria-hidden="true"><i style={{ width: `${100 - ok.ice}%`, background: '#A9D2E1' }} /></div>
            <div className="gl-nd-ends"><span>{100 - ok.ice} % mit Schnee</span><span>{ok.ice} % ohne</span></div>
          </>
        ) : <NoData why={meltWhy ?? 'Der Schmelzlauf fehlt für diesen Gletscher.'} />}
        <p>{s && !satWhy ? <><Mark origin="satellite" /> Zuletzt klar gesehen am {dateDeLong(s.date)}{age != null && age > 20 ? ` (vor ${age} Tagen)` : ''}: {Math.round((1 - s.snow) * 100)} % schneefrei{s.state === 1 && s.sla != null ? `, Schneegrenze ${fmt0(s.sla)} m` : ''}.</> : satWhy}</p>
      </div>
      <div className="gl-nd-card">
        <h3>Friert es an der Zunge?{(frost || ok) && <Mark origin="model" />}</h3>
        {frost ? (
          <>
            <p className="gl-nd-big" data-origin="model">{nFrost === frost.length ? 'Jeden Tag' : nFrost === 0 ? 'Gar nicht' : `An ${nFrost} von ${frost.length} Tagen`}</p>
            <div className="gl-nd-dots" aria-hidden="true">{frost.map((f, i) => <i key={i} className={f ? 'is-on' : ''} />)}</div>
            <p>{nFrost === frost.length ? `Der tiefste Wert liegt in allen ${frost.length} Tagen unter 0 °C.` : nFrost === 0 ? `Der tiefste Wert bleibt in allen ${frost.length} Tagen über 0 °C.` : 'Blau: Tage, an denen die Temperatur unter 0 °C fällt.'}</p>
          </>
        ) : ok ? (
          <>
            <p className="gl-nd-big" data-origin="model">{ok.nf === 0 ? 'Jede Nacht' : ok.nf >= 13 ? 'Keine Nacht' : `In ${13 - ok.nf} von 13 Nächten`}</p>
            <p>{ok.nf === 0 ? 'Alle berechneten Nächte bleiben unter 0 °C.' : `${ok.nf} der berechneten Nächte ${ok.nf === 1 ? 'bleibt' : 'bleiben'} über 0 °C.`}</p>
          </>
        ) : <NoData why={meltWhy ?? 'Der Schmelzlauf fehlt für diesen Gletscher.'} />}
      </div>
    </div>
  );
}

// --- change ---------------------------------------------------------------------------------------------------------------------------------
/** Bars over years; a loss hangs below the zero line in the loss colour. Mouse, finger and arrow keys read a single year. */
function YearBars({ data, unit, zero, label, origin, text }: { data: readonly { year: number; v: number }[]; unit: string; zero: boolean; label: string; origin: GlacierOrigin; text: (d: { year: number; v: number }) => string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const HGT = 262, L = 58, R = Math.max(L + 40, W - 8), T = 12, B = HGT - 28;
  const lo = Math.min(0, ...data.map((d) => d.v)), hi = Math.max(0, ...data.map((d) => d.v));
  const raw = (hi - lo || 1) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * p10).find((s) => s >= raw - 1e-9) ?? raw;
  const y0 = Math.floor(lo / step + 1e-9) * step, y1 = Math.ceil(hi / step - 1e-9) * step, y = (v: number) => T + ((y1 - v) * (B - T)) / (y1 - y0 || 1);
  // half of all glaciers are smaller than 0,1 km²: one decimal would print every tick and every bar as 0,0
  const dec = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9) + (/^2.5/.test(step.toExponential()) ? 1 : 0)), tick = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const ticks: number[] = [];
  for (let v = y0; v <= y1 + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  // few inventories stand side by side, a yearly series on a time axis
  const byYear = zero, first = data[0]?.year ?? 0, last = data[data.length - 1]?.year ?? 1;
  const slot = byYear ? (R - L) / (last - first + 1) : (R - L) / data.length, bw = byYear ? Math.max(2, slot - 2) : Math.min(64, slot * 0.6);
  const x = (d: { year: number }, i: number) => L + slot * ((byYear ? d.year - first : i) + 0.5);
  const every = byYear ? ([5, 10, 20, 50].find((s) => (R - L) / ((last - first) / s || 1) > 48) ?? 50) : 1;
  const pick = (cx: number) => setAt(data.reduce((b, d, i) => (Math.abs(x(d, i) - cx) < Math.abs(x(data[b], b) - cx) ? i : b), 0));
  const cur = at != null ? data[at] : null;
  return (
    <div ref={ref} className="gl-nd-bars">
      {W > 0 && (
        <svg width={W} height={HGT} role="img" aria-label={`${label}: ${data.map((d) => text(d)).join('; ')}`} tabIndex={0} data-origin={origin}
          onPointerMove={(e) => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerDown={(e) => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }}
          onKeyDown={(e) => { const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (s) { e.preventDefault(); setAt((a) => Math.min(data.length - 1, Math.max(0, (a ?? data.length - 1) + s))); } }} onBlur={() => setAt(null)}>
          {ticks.map((v) => <g key={v}><line x1={L} x2={R} y1={y(v)} y2={y(v)} stroke={Math.abs(v) < 1e-9 ? '#A89C80' : '#E8DFC9'} /><text x={L - 8} y={y(v) + 5} textAnchor="end">{tick(v)}</text></g>)}
          {data.map((d, i) => <rect key={d.year} x={x(d, i) - bw / 2} width={bw} y={Math.min(y(0), y(d.v))} height={Math.max(1, Math.abs(y(d.v) - y(0)))} rx={bw > 6 ? 3 : 1} fill={d.v < 0 ? 'var(--gl-loss)' : 'var(--gl-accent)'} opacity={cur && cur !== d ? 0.45 : 1} />)}
          {data.map((d, i) => (byYear ? d.year % every === 0 : true) && <text key={d.year} x={x(d, i)} y={HGT - 6} textAnchor="middle">{d.year}</text>)}
          {!byYear && data.map((d, i) => <text key={`v${d.year}`} x={x(d, i)} y={y(d.v) - 6} textAnchor="middle" className="is-v">{text(d).replace(/^\d+: /, '').replace(' km²', '')}</text>)}
        </svg>
      )}
      <p className="gl-nd-fine" aria-live="polite">{cur ? text(cur) : unit}</p>
    </div>
  );
}

export type TrendKey = 'laenge' | 'flaeche' | 'dicke' | 'bilanz' | 'zukunft';
const TREND_LABEL: Record<TrendKey, string> = { laenge: 'Länge', flaeche: 'Fläche', dicke: 'Dicke', bilanz: 'Jahresbilanz', zukunft: 'Zukunft' };
export function TrendPanel({ length, areas, areaSrc, hug, mass, proj }: {
  length: { points: CumPoint[]; total: number; from: number; to: number; gaps: number } | null; areas: readonly { year: number; v: number }[]; areaSrc: string; hug: HugonnetView | null; mass: readonly MassRow[]; proj: ProjectionView | null;
}) {
  const bal = useMemo(() => mass.flatMap((m) => (m.ba != null ? [{ year: m.year, v: m.ba }] : [])), [mass]);
  const have: Record<TrendKey, boolean> = { laenge: !!length, flaeche: areas.length > 1, dicke: !!hug?.series && !!hug.last, bilanz: bal.length > 1, zukunft: !!proj };
  const keys = (Object.keys(TREND_LABEL) as TrendKey[]).filter((k) => have[k]);
  const [sel, setSel] = useState<TrendKey>('laenge');
  const k = have[sel] ? sel : keys[0];
  const gone = (Object.keys(TREND_LABEL) as TrendKey[]).filter((x) => !have[x]).map((x) => TREND_LABEL[x]);
  if (!k) return <div className="gl-nd-card"><p>Für diesen Gletscher gibt es keine Messreihe und keine Projektion, nur die Fläche aus dem Inventar.</p></div>;
  const last = bal[bal.length - 1], a0 = areas[0], a1 = areas[areas.length - 1];
  const total = hug ? hugFigure(hug.total.q.dhdt) : null;
  const head: { v: string; text: ReactNode; origin: GlacierOrigin } = k === 'laenge' ? { v: `${fmt0(length!.total)} m`, text: `So viel hat sich die Länge der Zunge von ${length!.from} bis ${length!.to} geändert.${length!.gaps ? ` ${length!.gaps} Jahre ohne Messung.` : ''}`, origin: 'measured' }
    : k === 'flaeche' ? { v: `${fmtSigned(((a1.v - a0.v) / a0.v) * 100, 0)} %`, text: `${fmtKm2(a0.v)} im Inventar ${a0.year}, ${fmtKm2(a1.v)} im Inventar ${a1.year}.`, origin: 'official' }
    : k === 'dicke' ? { v: `${fmt1(hug!.last!.v)} m`, text: `So viel ${hug!.last!.v < 0 ? 'tiefer' : 'höher'} lag die Oberfläche zuletzt gegen ${hug!.year0}, im Mittel über den Gletscher.${total ? ` Je Jahr ${total.value} ${total.unit} (${total.note}).` : ''} Die Reihe endet ${hug!.total.to}.`, origin: 'satellite' }
    : k === 'bilanz' ? { v: `${fmtSigned(last.v, 0)} mm`, text: `Wasser je Quadratmeter im Messjahr ${last.year - 1}/${String(last.year).slice(2)}. Minus heißt Verlust.`, origin: 'measured' }
    : { v: 'Bis 2100', text: projectionSentence(proj!), origin: 'model' };
  return (
    <div className="gl-nd-card gl-nd-trend">
      <div className="gl-nd-seg" role="group" aria-label="Blickwinkel">{keys.map((x) => <button key={x} type="button" aria-pressed={x === k} onClick={() => setSel(x)}>{TREND_LABEL[x]}</button>)}</div>
      <div className="gl-nd-trendhead"><b data-origin={head.origin}>{head.v}<Mark origin={head.origin} /></b><span>{head.text}</span></div>
      {k === 'laenge' ? <LengthChart points={length!.points} />
        : k === 'flaeche' ? <YearBars data={areas} unit={`Fläche in km² je Inventar (${areaSrc})`} zero={false} label="Fläche je Inventar" origin="official" text={(d) => `${d.year}: ${fmtKm2(d.v)}`} />
        : k === 'dicke' ? <CumulChart view={hug!} span={null} />
        : k === 'bilanz' ? <YearBars data={bal} unit="Millimeter Wasser je Messjahr; Jahre ohne Balken sind nicht gemessen" zero label="Massenbilanz je Jahr" origin="measured" text={(d) => `${d.year - 1}/${String(d.year).slice(2)}: ${fmtSigned(d.v, 0)} mm`} />
        : <><ProjectionChart view={proj!} /><p className="gl-nd-key gl-nd-scen">{proj!.scenarios.map((s) => <span key={s.key}><i style={{ background: SSP_COLOUR[s.key] ?? '#999' }} />{s.label}</span>)}</p><p className="gl-nd-fine">Anteil des Eises von 2020 je Ausstoß-Szenario: Linie = Median, Fläche = Spanne über 12 Klimamodelle (GloGEM).</p></>}
      {gone.length > 0 && <p className="gl-nd-fine">Für diesen Gletscher gibt es keine Daten zu: {gone.join(', ')}.</p>}
    </div>
  );
}

// --- all values -------------------------------------------------------------------------------------------------------------------------------
export function ValuesPanel({ rows }: { rows: readonly ValueRow[] }) {
  const [q, setQ] = useState(''), [topic, setTopic] = useState<ValueTopic | 'Alle'>('Alle');
  const hits = useMemo(() => { const s = q.trim().toLowerCase().split(/\s+/); return rows.filter((r) => (topic === 'Alle' || r.topic === topic) && s.every((w) => `${r.what} ${r.value} ${r.source} ${GLACIER_ORIGIN_LABEL[r.origin]}`.toLowerCase().includes(w))); }, [rows, q, topic]);
  return (
    <>
      <MarkKey />
      <div className="gl-nd-filt">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Wert suchen, z. B. Böe" aria-label="Wert suchen" />
        <div className="gl-nd-seg" role="group" aria-label="Thema">{(['Alle', ...VALUE_TOPICS] as const).map((t) => <button key={t} type="button" aria-pressed={topic === t} onClick={() => setTopic(t)}>{t}</button>)}</div>
      </div>
      <div className="gl-nd-tw" tabIndex={0} role="region" aria-label="Alle Werte">
        <table>
          <thead><tr><th scope="col">Wert</th><th scope="col">Zahl</th><th scope="col">Stand und Quelle</th></tr></thead>
          <tbody>
            {hits.map((r, i) => <tr key={`${r.what}${i}`}><td>{r.what}</td><td data-origin={r.origin}>{r.value}<Mark origin={r.origin} /></td><td>{r.source}</td></tr>)}
            {!hits.length && <tr><td colSpan={3}>Kein Wert gefunden.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="gl-nd-fine" role="status">{fmt0(hits.length)} von {fmt0(rows.length)} Werten</p>
    </>
  );
}
