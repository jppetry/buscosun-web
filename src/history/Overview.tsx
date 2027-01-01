/** Weather archive, tab "Überblick": how much warmer the place has become, a look at one day, today's date in all years, four questions. */
import { useMemo, useState } from 'react';
import { dimOf, type Archive } from './archive';
import { absTempColor, anomalySpan, divergingColor, inkOn } from './historyColors';
import type { DailyRecord } from './historyModel';
import { DEFAULT_SETTINGS, type HistorySettings } from './historyState';
import { Icon } from './parts';
import { DateColumns, MiniBars, MiniStripes, MiniYear, Stripes, usualIn } from './pictures';
import { DateSheet, type DateMode, type YMD } from './picker';
import { QUESTIONS, answer, applyView, specOf, type Question } from './questions';
import { MONTHS, dateOf, fmt, years } from './words';

export type Open = (gran: 'day' | 'month' | 'year', y: number, m?: number, d?: number) => void;

export function SameDate({ a, m, d, focus, title, onYear, again }: { a: Archive; m: number; d: number; focus?: number; title: string; onYear: (r: DailyRecord) => void; again?: () => void }) {
  const rows = useMemo(() => a.sameDate(m, d), [a, m, d]);
  const key = `${m}-${d}-${focus ?? ''}`, [pick, setPick] = useState<{ key: string; i: number } | null>(null);
  if (!rows.length) return null;
  const at = pick?.key === key ? pick.i : Math.max(0, focus ? rows.findIndex((r) => r.year === focus) : rows.length - 1), r = rows[Math.min(at, rows.length - 1)];
  const hi = rows.reduce((p, q) => (q.tMaxC! > p.tMaxC! ? q : p)), lo = rows.reduce((p, q) => (q.tMaxC! < p.tMaxC! ? q : p)), rain = rows.filter((q) => q.precipMm != null);
  return (
    <section className="wa-card wa-same">
      <h2>{title}</h2>
      <p>Wärmster: {hi.year} mit {fmt(hi.tMaxC)}°. Kältester: {lo.year} mit {fmt(lo.tMaxC)}°.{rain.length > 9 && ` In ${Math.round((rain.filter((q) => q.precipMm! < 1).length / rain.length) * 100)} % der Jahre blieb es trocken.`}</p>
      <DateColumns rows={rows} at={at} onAt={(i) => setPick({ key, i })} label={`Der ${d}. ${MONTHS[m - 1]} in allen Jahren`} />
      <p className="wa-say" aria-live="polite"><b>{r.year}:</b> bis {fmt(r.tMaxC)}°, nachts {fmt(r.tMinC)}°{r.precipMm != null && `, ${r.precipMm >= 1 ? `${fmt(r.precipMm)} mm Regen oder Schnee` : 'trocken'}`}</p>
      <div className="wa-acts">{r.year !== focus && <button type="button" className="wa-btn is-quiet" onClick={() => onYear(r)}>{r.year} ansehen</button>}{again && <button type="button" className="wa-btn is-quiet" onClick={again}>Anderes Datum</button>}</div>
    </section>
  );
}

export function Questions({ a, n = QUESTIONS.length, current, onPick }: { a: Archive; n?: number; current?: string | null; onPick: (q: Question) => void }) {
  const list = useMemo(() => QUESTIONS.map((q) => {
    const s = { ...DEFAULT_SETTINGS, ...applyView(q.views[0]) }, ser = a.series(specOf(s));
    const usable = q.views.some((v) => a.series(specOf({ ...DEFAULT_SETTINGS, ...applyView(v) })).length >= 5);
    const ref = a.refOf(''), y = a.temp[a.temp.length - 1]?.year ?? a.y1;
    return { q, usable, short: answer(a, s).short, pic: q.id === 'warm' ? <MiniStripes values={ser.map((r) => r.value)} />
      : q.id === 'typ' ? <MiniYear means={MONTHS.map((_, i) => a.monthNorm(i + 1, ref).mean)} /> : q.id === 'jahr' ? <MiniYear dots means={MONTHS.map((_, i) => a.monthOf(y, i + 1).mean)} />
        : ser.length ? <MiniBars s={ser} color={q.color} zero={q.id === 'heiss' || q.id === 'frost'} /> : null };
  }).filter((x) => x.usable), [a]);
  return <div className="wa-qs">{list.slice(0, n).map(({ q, short, pic }) => <button key={q.id} type="button" aria-current={current === q.id ? 'true' : undefined} onClick={() => onPick(q)}><span><b>{q.title}</b><small>{short}</small></span>{pic}</button>)}</div>;
}

export function Warmth({ a, name, open }: { a: Archive; name: string; open: Open }) {
  const s = a.temp, ref = a.early ?? a.refOf(''), usual = usualIn(s, ref), [at, setAt] = useState(s.length - 1);
  const span = useMemo(() => anomalySpan(s.map((r) => r.value - usual)), [s, usual]);
  if (s.length < 5) return <section className="wa-hero"><div className="wa-tx"><h1>Das Wetter in {name}</h1><p className="wa-lead">Die Station misst erst seit {a.y0}. Für einen Vergleich über Jahrzehnte reicht das noch nicht, einzelne Tage kannst du trotzdem nachschlagen.</p></div></section>;
  const d = a.recentOf(s)! - usual, r = s[Math.min(at, s.length - 1)], dy = r.value - usual;
  const say = (i: number) => `${s[i].year}: ${fmt(s[i].value)} Grad im Mittel`;
  return (
    <section className="wa-hero">
      <div className="wa-tx">
        <h1>{!a.early ? `So warm waren die Jahre in ${name}` : d >= 0.3 ? `${name} ist ${fmt(d)}\u00a0°C wärmer geworden` : d <= -0.3 ? `${name} ist ${fmt(-d)}\u00a0°C kühler geworden` : `In ${name} ist es fast so warm wie früher`}</h1>
        <p className="wa-lead">{a.early ? `So viel ${d < 0 ? 'liegen die letzten zehn Jahre unter' : 'liegen die letzten zehn Jahre über'} dem Mittel von ${years(ref)}. ` : `Die Station misst seit ${s[0].year}. `}Jeder Streifen ist ein Jahr: Blau war kühler, Rot war wärmer.</p>
      </div>
      <Stripes s={s} usual={usual} at={at} onAt={setAt} text={say} />
      <div className="wa-read" aria-live="polite"><i style={{ background: divergingColor(dy, span) }} /><p><b>{r.year}</b><span>{fmt(r.value)}{'\u00a0'}°C im Mittel, {Math.abs(dy) < 0.05 ? 'genau wie üblich' : `${fmt(Math.abs(dy))}\u00a0°C ${dy > 0 ? 'wärmer' : 'kühler'} als üblich`}</span></p><button type="button" className="wa-btn" onClick={() => open('year', r.year)}>Ansehen</button></div>
    </section>
  );
}

export default function Overview({ a, name, s, patch, open, ask }: { a: Archive; name: string; s: HistorySettings; patch: (p: Partial<HistorySettings>) => void; open: Open; ask: (q: Question | null) => void }) {
  const [sheet, setSheet] = useState<DateMode | null>(null);
  const now = new Date(), chosen = s.chart === 'dateLookup', m = chosen ? s.lookupMonth : now.getMonth() + 1, d = Math.min(chosen ? s.lookupDay : now.getDate(), dimOf(2024, m));
  const today = m === now.getMonth() + 1 && d === now.getDate();
  const R = a.records, yearAgo = a.day(now.getFullYear() - 1, now.getMonth() + 1, now.getDate()), eve = a.day(2010, 12, 24);
  const tile = (name: string, r: DailyRecord | null | undefined, v: number | null | undefined, unit = '°', color = v == null ? '' : absTempColor(v)) => (r && v != null ? [{ name, value: `${fmt(v, unit === '°' ? 1 : 0)}${unit}`, sub: dateOf(r), color, go: () => open('day', r.year, r.month, r.day) }] : []);
  const picks = [
    ...tile('Heute vor einem Jahr', yearAgo, yearAgo?.tMaxC), ...tile('Heiligabend 2010', eve, eve?.tMaxC), ...tile('Heißester Tag', R.hot?.rec, R.hot?.value), ...tile('Kältester Tag', R.cold?.rec, R.cold?.value),
    ...tile('Nassester Tag', R.wet?.rec, R.wet?.value, ' mm', '#2f74b0'),
    ...(R.sunniest ? [{ name: 'Sonnigster Monat', value: `${fmt(R.sunniest.sun, 0)} h`, sub: `${MONTHS[R.sunniest.month - 1]} ${R.sunniest.year}`, color: '#f0c45c', go: () => open('month', R.sunniest!.year, R.sunniest!.month) }] : []),
  ];
  const done = (x: YMD) => (sheet === 'md' ? patch({ chart: 'dateLookup', lookupMonth: x.m, lookupDay: x.d }) : open('day', x.y, x.m, x.d));
  return (
    <>
      <Warmth a={a} name={name} open={open} />
      <div className="wa-two">
        <section className="wa-card"><h2>Wie war das Wetter am …?</h2><p>Jeder Tag seit {a.y0} lässt sich nachschlagen.</p>
          <button type="button" className="wa-date" onClick={() => setSheet('day')}><Icon k="cal" />Datum wählen</button>
          <div className="wa-picks">{picks.map((p) => <button key={p.name} type="button" style={{ background: p.color, color: inkOn(p.color.startsWith('#') ? `rgb(${[1, 3, 5].map((i) => parseInt(p.color.slice(i, i + 2), 16)).join()})` : p.color) }} onClick={p.go}><span>{p.name}</span><b>{p.value}</b><small>{p.sub}</small></button>)}</div>
        </section>
        <SameDate a={a} m={m} d={d} title={`${today ? 'Heute, immer' : 'Immer'} am ${d}. ${MONTHS[m - 1]}`} onYear={(r) => open('day', r.year, r.month, r.day)} again={() => setSheet('md')} />
      </div>
      <section className="wa-card"><h2>Was sich verändert hat</h2><Questions a={a} n={4} onPick={ask} /><div className="wa-acts"><button type="button" className="wa-btn is-quiet" onClick={() => ask(null)}>Alle Fragen</button></div></section>
      {sheet && <DateSheet a={a} mode={sheet} start={sheet === 'md' ? { y: 2024, m, d } : { y: s.exploreYear, m: s.exploreMonth, d: s.exploreDay }} onPick={done} onClose={() => setSheet(null)} />}
    </>
  );
}
