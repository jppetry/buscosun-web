/** Weather archive, tab "Veränderung": a question, its answer in words, one picture; everything else waits in folds below. */
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { trendOf, type Archive, type YearValue } from './archive';
import { anomalySpan, divergingColor } from './historyColors';
import { downloadBlob, embedSnippet, rowsToCSV, svgToPng } from './historyExport';
import { drySpells, frostFreeByYear, frostSummary, gddCumulative, growingDegreeDaysByYear, heatWaves, heatingDegreeDaysByYear, type FrostFreeYear } from './historyIndices';
import { aggregate, kenntagDef, percentile, variableMeta, NORMAL_PERIODS, type Resolution } from './historyModel';
import { resolveYearRange, type HistoryLocation, type HistorySettings } from './historyState';
import { Chips, Fact, Fold, Icon, Seg } from './parts';
import { BANDS, GrowthChart, MonthsChart, OneYearChart, SeriesChart, TwoLines, usualIn, weeksOf, type Point, type YearKind } from './pictures';
import { DateSheet, PlaceSearch } from './picker';
import { Questions, type Open } from './Overview';
import { SEASONS, answer, applyView, digitsOf, question, questionOf, specOf, unitOf, viewOf, type Question } from './questions';
import { loadArchive } from './useArchive';
import { MONTHS, fmt, longDate, shortPlace, years } from './words';

const mean = (v: readonly number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);
const deg = (u: string) => (u === '°C' ? '°' : ` ${u}`);

interface Props { a: Archive; loc: HistoryLocation; s: HistorySettings; patch: (p: Partial<HistorySettings>) => void; open: Open; ask: (q: Question | null) => void; wide: boolean; source: string; embed?: boolean }
export default function Change(p: Props) {
  const { a, s, ask, wide, embed } = p, shown = wide || s.detail || embed;
  if (embed) return <Detail {...p} />;
  return (
    <div className={`wa-chg${shown ? ' is-open' : ''}`}>
      {(wide || !s.detail) && <div><div className="wa-top"><h1>Was willst du wissen?</h1><p className="wa-lead">Jede Frage öffnet eine Antwort mit Bild.</p></div><Questions a={a} current={shown ? questionOf(s) : null} onPick={ask} /></div>}
      {shown && <Detail {...p} />}
    </div>
  );
}

const HOW: Record<string, string> = {
  stripes: 'Jeder Streifen ist ein Jahr. Blau war kühler als üblich, Rot wärmer. Fahr mit dem Finger oder der Maus darüber, dann siehst du Jahr und Wert.',
  anomaly: 'Balken nach oben: mehr als üblich. Balken nach unten: weniger. Die gestrichelte Linie zeigt die langfristige Richtung, sie ist keine Vorhersage.',
  line: 'Die Linie zeigt den Mittelwert jedes Jahres. Die gestrichelte Linie zeigt die langfristige Richtung, sie ist keine Vorhersage.',
  bars: 'Jeder Balken ist ein Jahr. Je höher, desto mehr. Die gestrichelte Linie zeigt die langfristige Richtung, sie ist keine Vorhersage.',
  dayband: 'Die dunkle Linie ist das gewählte Jahr, Woche für Woche. Das helle Band zeigt, wo die Woche in 8 von 10 Jahren liegt.',
  overlay: 'Jede dünne Linie ist ein Jahr. Rötliche Linien waren warme Jahre, bläuliche kühle. Das gewählte Jahr ist dunkel hervorgehoben.',
  bands: 'Jede Säule ist ein Monat. Die Farben zeigen, wie viele Tage eiskalt, kühl, mild, warm oder heiß waren. Gezählt ist der Höchstwert.',
  box: 'Der dicke Teil zeigt, wo die Werte an 8 von 10 Tagen liegen. Die dünne Linie reicht vom kleinsten bis zum größten Wert, der Punkt ist die Mitte.',
};
const RES: [Resolution, string][] = [['yearly', 'Jahr'], ['seasonal', 'Jahreszeit'], ['monthly', 'Monat'], ['daily', 'Tag']];
const MAX_POINTS = 1500, MAX_ROWS = 400;

function Detail({ a, loc, s, patch, open, ask, wide, source, embed }: Props) {
  const q = question(questionOf(s)), view = viewOf(s), isYear = q.id === 'jahr', isType = q.id === 'typ', isSeries = !isYear && !isType;
  const unit = unitOf(s), digits = digitsOf(s), meta = variableMeta(s.variable), def = s.chart === 'kenntage' ? kenntagDef(s.kenntag) : null;
  const full = useMemo(() => a.series(specOf(s)), [a, s]);
  const lo = isSeries ? full[0]?.year ?? a.y0 : a.y0, hi = isSeries ? full[full.length - 1]?.year ?? a.y1 : a.y1;
  const asked = resolveYearRange(s, { min: lo, max: hi }), range = asked.start <= asked.end ? asked : { start: lo, end: hi };
  const ref = a.refOf(s.normalPeriodId), usual = full.length ? usualIn(full, ref) : 0, span = useMemo(() => anomalySpan(full.map((r) => r.value - usual)), [full, usual]);
  const fine = s.chart === 'line' && s.resolution !== 'yearly', kind: YearKind = s.chart === 'stripes' ? 'stripes' : s.chart === 'anomaly' ? 'anomaly' : s.chart === 'kenntage' || meta.agg === 'sum' ? 'bars' : 'line';
  const rows: (Point & { day?: string })[] = useMemo(() => {
    if (!fine) return full.filter((r) => r.year >= range.start && r.year <= range.end).map((r) => ({ x: r.year, label: String(r.year), year: r.year, value: r.value }));
    const days = a.days.filter((d) => d.year >= range.start && d.year <= range.end && (!s.months.length || s.months.includes(d.month)));
    return aggregate(days, s.variable, s.resolution).flatMap((b) => (b.value == null ? [] : [{ x: b.t, label: s.resolution === 'daily' ? longDate(...(b.key.split('-').map(Number) as [number, number, number])) : b.label, year: b.year, value: b.value }]));
  }, [fine, full, a, range.start, range.end, s.months, s.variable, s.resolution]);
  const thin = Math.ceil(rows.length / MAX_POINTS), pts = useMemo(() => (thin > 1 ? rows.filter((_, i) => i % thin === 0) : rows), [rows, thin]);
  const fineMean = useMemo(() => mean(rows.map((r) => r.value)) ?? 0, [rows]), fineSpan = useMemo(() => anomalySpan(rows.map((r) => r.value - fineMean)), [rows, fineMean]);
  const ans = answer(a, s), box = useRef<HTMLDivElement>(null), h = embed ? 260 : wide ? 380 : 300;

  // The reading position belongs to one picture: another view, place or range starts at its newest year.
  const key = [q.id, s.chart, s.variable, s.kenntag, s.resolution, s.months.join(), a.y0, loc.lat].join('|'), [pick, setPick] = useState<{ key: string; i: number } | null>(null);
  const rest = isYear ? 25 : isType ? 6 : pts.length - 1, at = Math.max(0, Math.min(isYear ? 51 : isType ? 11 : pts.length - 1, pick?.key === key ? pick.i : rest)), onAt = (i: number) => setPick({ key, i });
  const frame = { h, at, onAt, label: q.title };

  const lastFull = a.temp[a.temp.length - 1]?.year ?? a.y1, year = Math.max(a.y0, Math.min(a.y1, s.focusYear ?? lastFull)), [sheet, setSheet] = useState(false);
  const weeks = useMemo(() => (isYear ? Array.from({ length: a.y1 - a.y0 + 1 }, (_, i) => ({ year: a.y0 + i, w: weeksOf(a, a.y0 + i, (r) => a.read(r, s.variable)) })) : []), [isYear, a, s.variable]);
  const band = useMemo(() => Array.from({ length: 52 }, (_, i) => { const v = weeks.map((w) => w.w[i]).filter((x): x is number => x != null); return v.length < 5 ? null : { lo: percentile(v, 0.1)!, mid: percentile(v, 0.5)!, hi: percentile(v, 0.9)! }; }), [weeks]);
  const typeVar = s.chart === 'bands' ? 'tmax' as const : s.variable, typeUnit = variableMeta(typeVar).unit;
  const cols = useMemo(() => (isType ? MONTHS.map((_, m) => a.days.filter((d) => d.month === m + 1 && d.year >= range.start && d.year <= range.end).map((d) => a.read(d, typeVar)).filter((x): x is number => x != null).sort((x, y) => x - y)) : []), [isType, a, typeVar, range.start, range.end]);

  const noData = isSeries && !rows.length, refText = `${ref.norm ? 'dem Mittel' : 'dem Mittel der Jahre'} ${years(ref)}`;
  const pill = (): [ReactNode, string, (() => void) | null, string] => {
    if (isYear) {
      const v = weeks.find((w) => w.year === year)?.w[at], b = band[at], e = new Date(Date.UTC(year, 0, 1 + at * 7)), diff = v != null && b ? v - b.mid : null;
      return [<><b>{v == null ? '–' : `${fmt(v)}${deg(meta.unit)}`}</b> Woche ab {e.getUTCDate()}. {MONTHS[e.getUTCMonth()]}</>, diff == null ? 'keine Messung' : Math.abs(diff) < 0.5 ? 'etwa wie üblich' : `${fmt(Math.abs(diff))} ${meta.unit} ${diff > 0 ? 'über' : 'unter'} dem Üblichen`, () => open('year', year), 'Jahr öffnen'];
    }
    if (isType) {
      const v = cols[at] ?? [], u = typeUnit;
      if (!v.length) return [<b>{MONTHS[at]}</b>, 'keine Messung', null, ''];
      if (s.chart === 'box') return [<><b>{MONTHS[at]}</b> meist {fmt(percentile(v, 0.1), 0)} bis {fmt(percentile(v, 0.9), 0)}{deg(u)}</>, `Kleinster Wert ${fmt(v[0])}${deg(u)}, größter ${fmt(v[v.length - 1])}${deg(u)}`, null, ''];
      const sh = BANDS.map((b) => ({ n: b.label, p: v.filter((x) => x >= b.from && x < b.to).length / v.length })).sort((x, y) => y.p - x.p);
      return [<><b>{MONTHS[at]}</b> {Math.round(sh[0].p * 100)} % der Tage {sh[0].n}</>, sh.slice(1).filter((x) => x.p >= 0.005).map((x) => `${Math.round(x.p * 100)} % ${x.n.split(',')[0]}`).join(', '), null, ''];
    }
    const r = pts[at], d = r.value - usual;
    return [<><b>{r.label}</b> {fmt(r.value, digits)} {unit}</>, fine ? '' : `${fmt(Math.abs(d), digits)} ${unit} ${d >= 0 ? 'über' : 'unter'} ${refText}`, () => open('year', r.year), 'Jahr öffnen'];
  };
  const [line, sub, act, actName] = noData ? [null, '', null, ''] : pill();
  const range0 = range.start === range.end ? String(range.start) : years(range);
  const limit = s.kenntagThreshold ?? def?.threshold ?? 0, name = def ? `${def.basis === 'tMinC' ? 'Nächte' : 'Tage'} ${def.cmp === 'lt' ? 'unter' : 'ab'} ${fmt(limit, limit % 1 ? 1 : 0)}°` : meta.label;

  return (
    <div className="wa-det">
      {!wide && !embed && <button type="button" className="wa-back" onClick={() => ask(null)}><Icon k="left" size={18} />Alle Fragen</button>}
      <div className="wa-ans">{embed ? <h1>{ans.head}</h1> : wide ? <h2>{ans.head}</h2> : <h1>{ans.head}</h1>}<p>{ans.text}</p></div>
      {!embed && <Seg label="Darstellung" two={q.views.length > 3} items={q.views.map((v, i) => [i, v.label === 'Wind' ? (a.windIsMean ? 'Mittlerer Wind' : 'Stärkste Böe am Tag') : v.label] as const)} value={view} onPick={(i) => patch(applyView(q.views[i]))} />}
      <div className="wa-chart" ref={box}>
        {noData ? <p className="wa-none">Dafür gibt es an dieser Station keine Messreihe. Über „Andere Station“ am Seitenende kannst du eine andere wählen.</p> : <>
          <div className="wa-pill" aria-live="polite"><p>{line}{sub && <small>{sub}</small>}</p>{act && !embed && <button type="button" onClick={act}>{actName}</button>}</div>
          {isYear ? <OneYearChart {...frame} all={weeks} year={year} band={band} over={s.chart === 'overlay'} unit={meta.unit} colorOf={(y) => { const t = a.temp.find((r) => r.year === y); return t ? divergingColor(t.value - usualIn(a.temp, ref), 2.5) : '#b79c69'; }} />
            : isType ? <MonthsChart {...frame} cols={cols} spread={s.chart === 'box'} unit={typeUnit} temperature={variableMeta(typeVar).diverging} color={q.color} />
              : <SeriesChart {...frame} pts={pts} kind={kind} usual={fine ? fineMean : usual} span={fine ? fineSpan : span} color={q.color} temperature={!def && meta.diverging} digits={digits} trend={s.showTrend} />}
          {thin > 1 && <p className="wa-fine">Im Bild ist jeder {thin}. Tag gezeichnet. In der CSV-Datei stehen alle.</p>}
        </>}
        {embed ? null : isYear ? <div className="wa-nav is-in"><button type="button" aria-label="Jahr zurück" disabled={year <= a.y0} onClick={() => patch({ focusYear: year - 1 })}><Icon k="left" /></button><button type="button" onClick={() => setSheet(true)}><Icon k="cal" />{year}</button><button type="button" aria-label="Jahr vor" disabled={year >= a.y1} onClick={() => patch({ focusYear: year + 1 })}><Icon k="right" /></button></div>
          : hi - lo > 10 && <Range lo={lo} hi={hi} start={range.start} end={range.end} onSet={(f, t) => patch(f === lo && t === hi ? { period: 'all' } : { period: 'custom', customStart: f, customEnd: t })} />}
      </div>
      {!embed && <>
        <Fold title="So liest du das Bild"><p>{HOW[kind === 'bars' && !isYear && !isType ? 'bars' : s.chart] ?? HOW.line}</p>{s.chart === 'stripes' && <p className="wa-key"><span>−{fmt(span)}°</span><i className="is-div" /><span>+{fmt(span)}°</span></p>}</Fold>
        {def && <Fold title="Die fünf Jahre mit den meisten Tagen"><Top s={full} open={open} color={q.color} /></Fold>}
        {isSeries && <Fold title="Mit einem anderen Ort vergleichen" sub="Beide Orte im selben Bild"><Compare key={`${loc.lat},${loc.lon}`} a={a} loc={loc} s={s} range={range} unit={unit} digits={digits} /></Fold>}
        <Fold title="Für Garten, Heizung und Feld" sub="Letzter Frost, Heizbedarf, Trockenheit"><Garden a={a} year={Math.min(s.focusYear ?? lastFull, lastFull)} /></Fold>
        <Fold title="Mehr Einstellungen" sub={isSeries ? 'Jahreszeit, Vergleichszeitraum, Tabelle' : 'Messgröße, Vergleichszeitraum'}>
          {!isSeries && s.chart !== 'bands' && <Chips label="Messgröße" items={[['tmean', 'Temperatur'], ['tmax', 'Höchstwert'], ['tmin', 'Tiefstwert'], ['precip', 'Regen'], ['sunshine', 'Sonne'], ['wind', 'Wind'], ['humidity', 'Luftfeuchte']] as const} on={(v) => v === s.variable} onPick={(v) => patch({ variable: v })} />}
          {isSeries && <><Chips label="Jahreszeit" items={SEASONS.map((x, i) => [i, x.label] as const)} on={(i) => SEASONS[i].months.join() === s.months.join()} onPick={(i) => patch({ months: SEASONS[i].months })} />
            <Chips label="Einzelne Monate" items={MONTHS.map((m, i) => [i + 1, m.slice(0, 3)] as const)} on={(m) => s.months.includes(m)} onPick={(m) => { const n = s.months.includes(m) ? s.months.filter((x) => x !== m) : [...s.months, m].sort((x, y) => x - y); patch({ months: n.length === 12 ? [] : n }); }} /></>}
          {!isType && <Chips label="Vergleichen mit dem Mittel" items={NORMAL_PERIODS.map((n) => [n.id, years(n), !a.covered(n)] as const)} on={(id) => id === s.normalPeriodId && ref.norm} onPick={(id) => patch({ normalPeriodId: id })} />}
          {s.chart === 'line' && <Chips label="Ein Punkt steht für" items={RES} on={(r) => r === s.resolution} onPick={(r) => patch({ resolution: r })} />}
          {isSeries && s.chart !== 'stripes' && <Chips label="Langfristige Richtung" items={[['on', 'Zeigen'], ['off', 'Ausblenden']] as const} on={(v) => (v === 'on') === s.showTrend} onPick={(v) => patch({ showTrend: v === 'on' })} />}
          {def && <div className="wa-opt"><p>Grenze in Grad</p><Steps value={s.kenntagThreshold ?? def.threshold} set={(v) => patch({ kenntagThreshold: v === def.threshold ? null : v })} /></div>}
          {isSeries && !noData && <div className="wa-opt"><p>Alle Werte</p><div className="wa-tab" tabIndex={0} role="region" aria-label="Alle Werte"><table><tbody>{[...rows].reverse().slice(0, MAX_ROWS).map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{fmt(r.value, digits)} {unit}</td></tr>)}</tbody></table></div>{rows.length > MAX_ROWS && <p className="wa-fine">Hier stehen die neuesten {MAX_ROWS} Werte, in der CSV-Datei alle {fmt(rows.length, 0)}.</p>}</div>}
        </Fold>
        <Fold title="Speichern und teilen" sub="Bild, Tabelle, Link, Einbetten, Drucken"><Save svg={() => box.current?.querySelector<SVGSVGElement>('svg.wa-big') ?? null} place={shortPlace(loc.name)} title={isYear || isType ? ans.head : `${q.title} ${ans.head}`} sub={`${shortPlace(loc.name)}, ${name}, ${isYear ? year : range0}`} source={source}
          table={isSeries && rows.length ? () => rowsToCSV(rows, { label: name, unit }, shortPlace(loc.name), source) : isYear ? () => rowsToCSV((weeks.find((w) => w.year === year)?.w ?? []).flatMap((v, i) => { const e = new Date(Date.UTC(year, 0, 1 + i * 7)); return v == null ? [] : [{ label: `Woche ab ${longDate(year, e.getUTCMonth() + 1, e.getUTCDate())}`, value: v }]; }), meta, shortPlace(loc.name), source)
            : isType ? () => rowsToCSV(cols.flatMap((c, m) => (c.length ? [{ label: `${MONTHS[m]} (Mitte)`, value: percentile(c, 0.5)! }] : [])), variableMeta(typeVar), shortPlace(loc.name), source) : null} /></Fold>
      </>}
      {sheet && <DateSheet a={a} mode="year" start={{ y: year, m: 1, d: 1 }} onPick={(d) => patch({ focusYear: d.y })} onClose={() => setSheet(false)} />}
    </div>
  );
}

const MIN_SPAN = 9;
function Range({ lo, hi, start, end, onSet }: { lo: number; hi: number; start: number; end: number; onSet: (from: number, to: number) => void }) {
  const tr = useRef<HTMLDivElement>(null), n = hi - lo, held = useRef(false), pct = (y: number) => ((y - lo) / n) * 100;
  const put = (from: boolean, y: number) => (from ? onSet(Math.max(lo, Math.min(end - MIN_SPAN, y)), end) : onSet(start, Math.min(hi, Math.max(start + MIN_SPAN, y))));
  const knob = (from: boolean) => (
    <button type="button" role="slider" aria-label={from ? 'Von Jahr' : 'Bis Jahr'} aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={from ? start : end} style={{ left: `${pct(from ? start : end)}%` }}
      onPointerDown={(e: PointerEvent<HTMLButtonElement>) => { held.current = true; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}
      onPointerMove={(e) => { if (!held.current || !tr.current) return; const r = tr.current.getBoundingClientRect(); put(from, Math.round(lo + ((e.clientX - r.left) / r.width) * n)); }}
      onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[e.key]; if (d) { e.preventDefault(); put(from, (from ? start : end) + d); } }} />
  );
  return <div className="wa-range"><p><b>{start === end ? start : `${start} bis ${end}`}</b><span>Zeitraum ziehen</span></p><div ref={tr}><i style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }} />{knob(true)}{knob(false)}</div></div>;
}

const Steps = ({ value, set }: { value: number; set: (v: number) => void }) => <div className="wa-steps"><button type="button" aria-label="Ein Grad weniger" onClick={() => set(value - 1)}>−</button><output>{fmt(value, value % 1 ? 1 : 0)} °C</output><button type="button" aria-label="Ein Grad mehr" onClick={() => set(value + 1)}>+</button></div>;

function Top({ s, open, color }: { s: readonly YearValue[]; open: Open; color: string }) {
  const top = [...s].sort((p, q) => q.value - p.value || q.year - p.year).slice(0, 5);
  if (!top.length || top[0].value === 0) return <p>Solche Tage gab es hier noch nicht.</p>;
  return <ol className="wa-topl">{top.map((r) => <li key={r.year}><button type="button" onClick={() => open('year', r.year)}><b>{r.year}</b><i><u style={{ width: `${(r.value / top[0].value) * 100}%`, background: color }} /></i><span>{fmt(r.value, 0)} Tage</span></button></li>)}</ol>;
}

function Compare({ a, loc, s, range, unit, digits }: { a: Archive; loc: HistoryLocation; s: HistorySettings; range: { start: number; end: number }; unit: string; digits: number }) {
  const [other, setOther] = useState<HistoryLocation | null>(null), [b, setB] = useState<Archive | null>(null), [say, setSay] = useState('');
  useEffect(() => {
    if (!other) return;
    const ac = new AbortController(); setB(null); setSay(`Messwerte für ${shortPlace(other.name)} werden geladen …`);
    loadArchive(other, null, ac.signal).then((r) => { if (!ac.signal.aborted) { setB(r.a); setSay(''); } }).catch(() => { if (!ac.signal.aborted) setSay('Die Messwerte für diesen Ort konnten nicht geladen werden. Versuch es noch einmal oder nimm einen anderen Ort.'); });
    return () => ac.abort();
  }, [other]);
  const cut = (x: Archive) => x.series(specOf(s)).filter((r) => r.year >= range.start && r.year <= range.end);
  const view = () => {
    if (!b || !other) return null;
    const A = cut(a), B = cut(b), n1 = shortPlace(loc.name), n2 = shortPlace(other.name);
    if (A.length < 2 || B.length < 2) return <p className="wa-say">Für {B.length < 2 ? n2 : n1} gibt es in diesem Zeitraum keine Messreihe.</p>;
    // The same years for both, or a longer series would be compared with other decades; that goes for the trend as well.
    const both = A.filter((r) => B.some((x) => x.year === r.year)).map((r) => r.year), common = both.slice(-10), m = (x: YearValue[]) => mean(x.filter((r) => common.includes(r.year)).map((r) => r.value)), dec = (x: YearValue[]) => { const t = both.length < 25 ? null : trendOf(x.filter((r) => both.includes(r.year))); return t ? (t(2010) - t(2000)) : null; };
    const d1 = dec(A), d2 = dec(B), sg = (v: number) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v), digits ? 2 : 1)}`;
    return <><p className="wa-say">{common.length > 0 && <><b>{n1} {fmt(m(A), digits)} {unit}, {n2} {fmt(m(B), digits)} {unit}</b><br />Mittel {common.length === 1 ? `des Jahres ${common[0]}` : `der Jahre ${common[0]} bis ${common[common.length - 1]}`}. </>}{d1 != null && d2 != null && `Seit ${both[0]} je Jahrzehnt: ${n1} ${sg(d1)}, ${n2} ${sg(d2)} ${unit}.`}</p>
      <TwoLines a={A} b={B} digits={digits} /><p className="wa-key"><u className="is-a" /><span>{n1}</span><u className="is-b" /><span>{n2}</span></p></>;
  };
  return <><PlaceSearch key={other ? `${other.lat},${other.lon}` : ''} label={other ? 'Anderen Ort suchen' : 'Zweiten Ort suchen'} onPick={setOther} />{say && <p className="wa-fine" role="status">{say}</p>}{view()}</>;
}

function Garden({ a, year }: { a: Archive; year: number }) {
  const g = useMemo(() => {
    const full = new Set(a.temp.map((r) => r.year)), days = a.days.filter((d) => full.has(d.year)), early = a.early, now = a.temp.slice(-20).map((r) => r.year);
    const yr = (rows: { year: number; value: number }[], from: (y: number) => boolean) => mean(rows.filter((r) => from(r.year)).map((r) => r.value));
    const was = (y: number) => !!early && y >= early.start && y <= early.end, is = (y: number) => now.includes(y);
    const ff = frostFreeByYear(days), fr = (f: (y: number) => boolean) => frostSummary(ff.filter((r: FrostFreeYear) => f(r.year))), hdd = heatingDegreeDaysByYear(days), gdd = growingDegreeDaysByYear(days);
    const dries = drySpells([...a.days], 1, 10), dry = [...dries].sort((p, q) => q.length - p.length)[0] ?? null;
    const ref = a.refOf(''), base: number[] = []; let n = 0;
    for (let y = ref.start; y <= ref.end; y++) { const c = gddCumulative(days, y); if (c.length < 340) continue; n++; let last = 0; const by = new Map(c.map((p) => [p.doy, p.cum])); for (let d = 1; d <= 365; d++) { last = by.get(d) ?? last; base[d] = (base[d] ?? 0) + last; } }
    return { early, now, frost: [fr(was), fr(is)], hdd: [yr(hdd, was), yr(hdd, is)], gdd: [yr(gdd, was), yr(gdd, is)], dry, dries: dries.length, usual: base.flatMap((v, d) => (d % 5 === 1 || d === 365 ? [{ doy: d, cum: v / n }] : [])) };
  }, [a]);
  const Y = useMemo(() => { const days = a.days.filter((d) => d.year === year), doy = (iso: string) => days.find((d) => d.dateISO === iso)!.doy; return { cum: gddCumulative(days, year), waves: heatWaves(days, 28, 3).map((w) => ({ ...w, from: doy(w.startISO), to: doy(w.endISO) })) }; }, [a, year]);
  const pair = (v: (number | null)[], name: string) => { const [p, q] = v; if (q == null) return null; return p ? <Fact name={name} value={`${q < p ? '−' : '+'}${fmt(Math.abs(q / p - 1) * 100, 0)} %`} sub={`${fmt(q, 0)} statt ${fmt(p, 0)} Gradtage`} /> : <Fact name={name} value={fmt(q, 0)} sub="Gradtage im Jahr" />; };
  const [f0, f1] = g.frost, lf = f1.meanLastFrost, lf0 = f0.meanLastFrost, iso = (x: string) => longDate(...(x.split('-').map(Number) as [number, number, number]));
  return (
    <>
      <div className="wa-facts">
        {lf && <Fact name="Letzter Frost im Frühjahr" value={`${lf.day}. ${MONTHS[lf.month - 1]}`} sub={`${lf0 ? `früher ${lf0.day}. ${MONTHS[lf0.month - 1]}, ` : ''}schwankt um ${lf.spreadDays} Tage`} />}
        {f1.meanLengthDays != null && <Fact name="Frostfreie Zeit" value={`${f1.meanLengthDays} Tage`} sub={f0.meanLengthDays != null ? `früher ${f0.meanLengthDays}` : 'im Mittel'} />}
        {pair(g.hdd, 'Heizbedarf')}{pair(g.gdd, 'Wärme fürs Wachstum')}
      </div>
      <h3>Wärme fürs Wachstum {year}</h3>
      <GrowthChart cum={Y.cum} usual={g.usual} waves={Y.waves} />
      <p className="wa-key"><u className="is-a" /><span>{year}</span><u className="is-mid" /><span>üblich</span>{Y.waves.length > 0 && <><u className="is-wave" /><span>{Y.waves.length === 1 ? 'Hitzewelle' : `${Y.waves.length} Hitzewellen`}</span></>}</p>
      {Y.waves.length > 0 && <p className="wa-fine">{Y.waves.map((w) => `${iso(w.startISO).replace(/ \d+$/, '')} bis ${iso(w.endISO).replace(/ \d+$/, '')}, bis ${fmt(w.peak)}°`).join('; ')}.</p>}
      <p className="wa-fine">{g.early && g.now.length > 0 && `Früher: ${years(g.early)}. Heute: ${g.now[0]} bis ${g.now[g.now.length - 1]}. `}Wachstum: Summe der Grade über 10 °C im Tagesmittel. Heizbedarf: Summe der Grade unter 15 °C. Hitzewelle: mindestens drei Tage ab 28 °C.{g.dry && ` Zehn Tage oder länger trocken war es seit ${a.y0} ${fmt(g.dries, 0)}-mal, am längsten ${g.dry.length} Tage vom ${iso(g.dry.startISO)} bis ${iso(g.dry.endISO)}.`}</p>
    </>
  );
}

function Save({ svg, place, title, sub, source, table }: { svg: () => SVGSVGElement | null; place: string; title: string; sub: string; source: string; table: (() => string) | null }) {
  const [said, setSaid] = useState(''), file = `wetterarchiv-${place.toLowerCase().replace(/[^a-zäöüß0-9]+/g, '-')}`;
  const copy = (t: string, ok: string) => { navigator.clipboard.writeText(t).then(() => setSaid(ok), () => setSaid('Kopieren geht in diesem Browser nicht. Nimm den Link aus der Adresszeile.')); };
  const B = ({ n, d, go }: { n: string; d: string; go: () => void }) => <button type="button" onClick={go}><b>{n}</b><span>{d}</span></button>;
  return (
    <>
      <div className="wa-save">
        <B n="Bild speichern" d="PNG mit Ort und Quelle" go={() => { const el = svg(); if (!el) { setSaid('Hier gibt es kein Bild zum Speichern.'); return; } svgToPng(el, { title, subtitle: sub, source, filename: `${file}.png` }).then(() => setSaid('Das Bild ist gespeichert.'), () => setSaid('Das Bild konnte nicht erstellt werden.')); }} />
        {table && <B n="Tabelle speichern" d="CSV für Excel" go={() => { downloadBlob(new Blob(['\ufeff', table()], { type: 'text/csv;charset=utf-8' }), `${file}.csv`); setSaid('Die Tabelle ist gespeichert.'); }} />}
        <B n="Link kopieren" d="Öffnet genau diese Ansicht" go={() => copy(location.href, 'Der Link ist kopiert.')} />
        <B n="Code zum Einbetten" d="Für die eigene Webseite" go={() => copy(embedSnippet(location.href), 'Der Code ist kopiert.')} />
        <B n="Drucken" d="Oder als PDF speichern" go={() => window.print()} />
        <B n="Text zum Teilen" d="Antwort und Link" go={() => copy(`${place}: ${title} ${location.href}`, 'Der Text ist kopiert.')} />
      </div>
      <p className="wa-fine" role="status">{said}</p>
    </>
  );
}
