/** Weather archive, tab "Nachschlagen": one day, one month or one year, each with what is usual beside it. */
import { useEffect, useMemo, useState } from 'react';
import { dimOf, type Archive } from './archive';
import { absTempColor, anomalySpan, divergingColor, inkOn } from './historyColors';
import type { DailyRecord } from './historyModel';
import { defaultHistorySource, type HourlyPoint } from './historySource';
import type { HistoryLocation, HistorySettings } from './historyState';
import { DayIcon, Fact, Icon, Seg } from './parts';
import { HoursChart, YearHeat, usualIn } from './pictures';
import { DateSheet } from './picker';
import { SameDate, type Open } from './Overview';
import { MONTHS, dayVerdict, diffWord, fmt, gustWord, longDate, rainWord, weekday } from './words';

const RAIN = '#2f74b0', SUN = '#dfa52f';
const sky = (c: string, c2 = c) => ({ background: `linear-gradient(160deg,${c},${c2})`, color: inkOn(c) });
const Key = ({ rain }: { rain?: boolean }) => <p className="wa-key"><span>kalt</span><i className="is-temp" /><span>heiß</span>{rain && <><u /><span>Regen</span></>}</p>;
const Empty = ({ what, tip }: { what: string; tip: string }) => <section className="wa-card"><h2>Für {what} gibt es keine Messung</h2><p>{tip}</p></section>;

interface Props { a: Archive; loc: HistoryLocation; s: HistorySettings; open: Open }
export default function Lookup({ a, loc, s, open }: Props) {
  const [sheet, setSheet] = useState(false), g = s.exploreGran;
  const y = Math.max(a.y0, Math.min(a.y1, s.exploreYear)), m = s.exploreMonth, d = Math.min(s.exploreDay, dimOf(y, m));
  const to = (k: 1 | -1): [number, number, number] | null => {
    const t = new Date(Date.UTC(g === 'year' ? y + k : y, g === 'month' ? m - 1 + k : m - 1, g === 'day' ? d + k : 1)), n: [number, number, number] = [t.getUTCFullYear(), t.getUTCMonth() + 1, g === 'day' ? t.getUTCDate() : d];
    const end = [a.y1, a.last.month, a.last.day], start = [a.y0, 1, 1], cut = g === 'year' ? 1 : g === 'month' ? 2 : 3, num = (v: number[]) => v.slice(0, cut).reduce((p, q) => p * 100 + q, 0);
    return num(n) < num(start) || num(n) > num(end) ? null : n;
  };
  const prev = to(-1), next = to(1), word = { day: 'Tag', month: 'Monat', year: 'Jahr' }[g];
  return (
    <div className="wa-look">
      <div className="wa-lbar">
        <Seg label="Zeitraum" items={[['day', 'Tag'], ['month', 'Monat'], ['year', 'Jahr']] as const} value={g} onPick={(k) => open(k, y, m, d)} />
        <div className="wa-nav">
          <button type="button" aria-label={`${word} zurück`} disabled={!prev} onClick={() => prev && open(g, ...prev)}><Icon k="left" /></button>
          <button type="button" className="is-date" onClick={() => setSheet(true)}><Icon k="cal" />{g === 'year' ? y : g === 'month' ? `${MONTHS[m - 1]} ${y}` : <><span className="is-long">{longDate(y, m, d)}</span><span className="is-short">{d}. {MONTHS[m - 1].length > 5 ? `${MONTHS[m - 1].slice(0, 3)}.` : MONTHS[m - 1]} {y}</span></>}</button>
          <button type="button" aria-label={`${word} vor`} disabled={!next} onClick={() => next && open(g, ...next)}><Icon k="right" /></button>
        </div>
      </div>
      {g === 'day' ? <Day a={a} loc={loc} y={y} m={m} d={d} open={open} /> : g === 'month' ? <Month a={a} s={s} y={y} m={m} open={open} /> : <Year a={a} s={s} y={y} open={open} />}
      {sheet && <DateSheet a={a} mode={g} start={{ y, m, d }} onPick={(x) => open(g, x.y, x.m, x.d)} onClose={() => setSheet(false)} />}
    </div>
  );
}

function Hours({ loc, rec }: { loc: HistoryLocation; rec: DailyRecord }) {
  const [pts, setPts] = useState<HourlyPoint[] | null>(null), [say, setSay] = useState('Stundenwerte werden geladen …'), [at, setAt] = useState(14), [turn, setTurn] = useState(0);
  const old = rec.year < 1940;
  useEffect(() => {
    setPts(null);
    if (old) { setSay('Stundenwerte gibt es erst ab 1940.'); return; }
    setSay('Stundenwerte werden geladen …');
    const ac = new AbortController();
    // A short wait: whoever steps through days quickly must not ask for every one of them.
    const t = window.setTimeout(() => defaultHistorySource.fetchHourlyDay(loc.lat, loc.lon, rec.dateISO, ac.signal).then((h) => {
      if (ac.signal.aborted) return;
      const ok = h.filter((p) => p.tempC != null);
      if (ok.length < 12) { setSay('Für diesen Tag liegen noch keine Stundenwerte vor. Sie kommen einige Tage später.'); return; }
      setPts(h); setAt(h.reduce((p, q, i) => ((q.tempC ?? -99) > (h[p].tempC ?? -99) ? i : p), 0));
    }).catch(() => { if (!ac.signal.aborted) setSay('fail'); }), 250);
    return () => { window.clearTimeout(t); ac.abort(); };
  }, [loc.lat, loc.lon, rec.dateISO, old, turn]);
  const p = pts?.[at];
  return (
    <section className="wa-card wa-hours"><h2>Stunde für Stunde</h2>
      {pts && p ? <><HoursChart pts={pts} at={at} onAt={setAt} /><p className="wa-say" aria-live="polite"><b>{p.hour} Uhr:</b> {fmt(p.tempC)}°, {p.precipMm == null ? 'Regen: keine Angabe' : p.precipMm > 0 ? `${fmt(p.precipMm)} mm Regen` : 'kein Regen'}{p.windKmh != null && `, Wind ${fmt(p.windKmh, 0)} km/h`}</p><p className="wa-fine">Stundenwerte aus dem Rechenmodell ERA5, nicht gemessen. Sie können etwas von den Messwerten des Tages abweichen.</p></>
        : say === 'fail' ? <><p>Die Stundenwerte sind gerade nicht erreichbar.</p><div className="wa-acts"><button type="button" className="wa-btn is-quiet" onClick={() => setTurn((t) => t + 1)}>Erneut versuchen</button></div></> : <p role="status">{say}</p>}
    </section>
  );
}

const FILLED: Record<string, string> = { tMaxC: 'Höchstwert', tMinC: 'Tiefstwert', precipMm: 'Regen', windMaxKmh: 'Wind', humidityPct: 'Luftfeuchte' };
function Day({ a, loc, y, m, d, open }: { a: Archive; loc: HistoryLocation; y: number; m: number; d: number; open: Open }) {
  const r = a.day(y, m, d), u = useMemo(() => a.usual(m, d), [a, m, d]), same = useMemo(() => a.sameDate(m, d), [a, m, d]);
  if (!r || r.tMaxC == null) return <Empty what="diesen Tag" tip="Die Station hat hier eine Lücke. Geh einen Tag vor oder zurück, oder wähle ein anderes Datum." />;
  const hi = r.tMaxC, lo = Math.min(u.lo, hi), top = Math.max(u.hi, hi), x = (v: number) => ((v - lo) / (top - lo || 1)) * 100;
  const date = `${d}. ${MONTHS[m - 1]}`, rank = same.filter((q) => q.tMaxC! > hi).length + 1, filled = (r.modelFilled ?? []).flatMap((f) => FILLED[f] ?? []);
  const fact = (name: string, v: number | null, unit: string, sub: string, n: number, part: number, color: string) => <Fact name={name} value={v == null ? '–' : `${fmt(v, n)} ${unit}`} sub={v == null ? 'keine Angabe' : sub} part={v == null ? null : part} color={color} />;
  return (
    <div className="wa-l2 is-day">
      <div className="wa-sky" style={sky(absTempColor(hi), absTempColor(hi - 9))}>
        <p>{weekday(y, m, d)}, {longDate(y, m, d)}</p><DayIcon r={r} />
        <p className="wa-bigval">{fmt(hi, 0)}°<small>nachts {fmt(r.tMinC, 0)}°</small></p>
        <h2>{dayVerdict(hi, u, rank, same.length, date, same[0].year)}</h2>
        <div className="wa-scale"><div><span style={{ left: `${x(u.p10)}%`, width: `${x(u.p90) - x(u.p10)}%` }} /><i style={{ left: `${Math.max(4, Math.min(96, x(hi)))}%` }} /></div><p><span>{fmt(lo, 0)}° kältester</span><span>heller Teil: üblich</span><span>wärmster {fmt(top, 0)}°</span></p></div>
      </div>
      <div className="wa-facts">
        {fact('Regen', r.precipMm, 'mm', rainWord(r.precipMm ?? 0), 1, (r.precipMm ?? 0) * 2.5, RAIN)}
        {fact('Sonne', r.sunshineH, 'h', 'Stunden mit Sonne', 1, ((r.sunshineH ?? 0) / 16) * 100, SUN)}
        {fact(a.windIsMean ? 'Mittlerer Wind' : 'Stärkste Böe', r.windMaxKmh, 'km/h', a.windIsMean ? 'im Tagesmittel' : gustWord(r.windMaxKmh ?? 0), 0, (r.windMaxKmh ?? 0) * (a.windIsMean ? 2 : 1), '#6d8a78')}
        {fact('Luftfeuchte', r.humidityPct, '%', 'im Tagesmittel', 0, r.humidityPct ?? 0, '#5b93ab')}
        {filled.length > 0 && <p className="wa-fine">{filled.join(', ')}: Modellwert, weil die Messung fehlt.</p>}
      </div>
      <Hours loc={loc} rec={r} />
      <SameDate a={a} m={m} d={d} focus={y} title={`Immer am ${date}`} onYear={(q) => open('day', q.year, m, d)} />
    </div>
  );
}

const OFF = '#ede6d3';
const isNow = (y: number, m?: number) => { const t = new Date(); return t.getFullYear() === y && (m == null || t.getMonth() + 1 === m); };
function Month({ a, s, y, m, open }: { a: Archive; s: HistorySettings; y: number; m: number; open: Open }) {
  const M = a.monthOf(y, m), ref = a.refOf(s.normalPeriodId), n = a.monthNorm(m, ref), name = MONTHS[m - 1];
  const got = M.days.filter((r): r is DailyRecord => r?.tMaxC != null);
  if (!got.length) return <Empty what="diesen Monat" tip="Wähle einen anderen Monat oder geh vor oder zurück." />;
  const hi = got.reduce((p, r) => (r.tMaxC! > p.tMaxC! ? r : p)), lo = got.filter((r) => r.tMinC != null).reduce<DailyRecord | null>((p, r) => (!p || r.tMinC! < p.tMinC! ? r : p), null);
  const c = absTempColor(M.high ?? hi.tMaxC!), d = M.mean != null && n.mean != null ? M.mean - n.mean : null, runs = isNow(y, m);
  return (
    <div className="wa-l2">
      <div>
        <div className="wa-sky" style={sky(c, absTempColor((M.high ?? hi.tMaxC!) - 9))}><p>{name} {y}</p><p className="wa-bigval">{fmt(M.mean)}°<small>im Mittel</small></p><h2>{d == null ? (runs ? 'Der Monat läuft noch' : 'Zu wenige Messtage für ein Mittel') : Math.abs(d) < 0.5 ? 'Der Monat war etwa wie üblich' : `Der Monat war ${diffWord(d)}`}</h2></div>
        <div className="wa-facts">
          <Fact name="Wärmster Tag" value={`${fmt(hi.tMaxC)}°`} sub={`am ${hi.day}. ${name}`} onClick={() => open('day', y, m, hi.day)} />
          {lo && <Fact name="Kälteste Nacht" value={`${fmt(lo.tMinC)}°`} sub={`am ${lo.day}. ${name}`} onClick={() => open('day', y, m, lo.day)} />}
          <Fact name="Regen" value={M.rain == null ? '–' : `${fmt(M.rain, 0)} mm`} sub={M.rain == null ? 'keine Angabe' : `${n.rain == null ? '' : `üblich ${fmt(n.rain, 0)} mm, `}${M.wet} ${M.wet === 1 ? 'Regentag' : 'Regentage'}`} part={M.rain == null ? null : (M.rain / ((n.rain ?? 60) * 2)) * 100} color={RAIN} />
          <Fact name="Sonne" value={M.sun == null ? '–' : `${fmt(M.sun, 0)} h`} sub={M.sun == null ? 'keine Angabe' : n.sun == null ? 'im ganzen Monat' : `üblich ${fmt(n.sun, 0)} h`} part={M.sun == null ? null : (M.sun / ((n.sun ?? 150) * 2)) * 100} color={SUN} />
        </div>
      </div>
      <section className="wa-card"><h2>Jeder Tag im {name}</h2><p>Die Zahl ist der Höchstwert. Tippe auf einen Tag.</p>
        <div className="wa-cal">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((q) => <em key={q}>{q}</em>)}{Array.from({ length: (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7 }, (_, i) => <span key={i} />)}
          {M.days.map((r, i) => { const v = r?.tMaxC; return v == null ? <span key={`d${i}`} className="is-none">{i + 1}</span> : <button key={`d${i}`} type="button" style={{ background: absTempColor(v), color: inkOn(absTempColor(v)) }} aria-label={`${i + 1}. ${name}, ${fmt(v, 0)} Grad${(r!.precipMm ?? 0) >= 1 ? ', Regen' : ''}`} onClick={() => open('day', y, m, i + 1)}><small>{i + 1}</small><b>{fmt(v, 0)}°</b>{(r!.precipMm ?? 0) >= 1 && <i />}</button>; })}
        </div><Key rain />
      </section>
    </div>
  );
}

function Year({ a, s, y, open }: { a: Archive; s: HistorySettings; y: number; open: Open }) {
  const ref = a.refOf(s.normalPeriodId), usual = usualIn(a.temp, ref), runs = isNow(y), T = a.temp.find((r) => r.year === y)?.value ?? null, d = T == null ? null : T - usual;
  const span = useMemo(() => anomalySpan(a.temp.map((r) => r.value - usual)), [a, usual]);
  const c = d == null ? OFF : divergingColor(d, span), N = a.temp.length, rank = a.temp.filter((r) => T != null && r.value > T).length + 1;
  const months = useMemo(() => MONTHS.map((_, i) => a.monthOf(y, i + 1)), [a, y]);
  if (!months.some((q) => q.days.some((r) => r?.tMaxC != null))) return <Empty what="dieses Jahr" tip="Wähle ein anderes Jahr oder geh vor oder zurück." />;
  const all = months.flatMap((q) => q.days).filter((r): r is DailyRecord => r != null);
  const hot = all.reduce<DailyRecord | null>((p, r) => (r.tMaxC != null && (!p || r.tMaxC > p.tMaxC!) ? r : p), null);
  // The running year has no complete series yet: it is counted so far, without comparison.
  const count = (name: string, k: 'hot' | 'summer' | 'frost' | 'ice' | 'tropicalNight', color: string, full: number) => {
    const ser = a.series({ variable: 'tmax', kenntag: k }), v = ser.find((r) => r.year === y)?.value ?? null;
    const soFar = all.filter((r) => (k === 'hot' ? (r.tMaxC ?? -99) >= 30 : k === 'summer' ? (r.tMaxC ?? -99) >= 25 : k === 'tropicalNight' ? (r.tMinC ?? -99) >= 20 : k === 'frost' ? (r.tMinC ?? 99) < 0 : (r.tMaxC ?? 99) < 0)).length;
    const x = v ?? (runs ? soFar : null);
    return <Fact name={name} value={fmt(x, 0)} sub={v != null ? `üblich ${fmt(usualIn(ser, ref), 0)}` : runs ? 'bis jetzt' : 'zu viele Lücken'} part={x == null ? null : (x / full) * 100} color={color} />;
  };
  const sum = (name: string, v: 'precip' | 'sunshine', unit: string, color: string) => {
    const ser = a.series({ variable: v }), x = ser.find((r) => r.year === y)?.value ?? null, us = ser.length ? usualIn(ser, ref) : 1;
    return <Fact name={name} value={x == null ? '–' : `${fmt(x, 0)} ${unit}`} sub={x == null ? (runs ? 'erst am Jahresende' : 'keine Angabe') : `üblich ${fmt(us, 0)} ${unit}`} part={x == null ? null : (x / us) * 50} color={color} />;
  };
  const verdict = d == null ? (runs ? 'Das Jahr läuft noch' : 'Zu viele Lücken für ein Jahresmittel') : `${diffWord(d).replace(/^e/, 'E')}${N < 20 ? '' : rank <= 10 ? `, Platz ${rank} der wärmsten Jahre` : rank > N - 10 ? `, Platz ${N - rank + 1} der kältesten Jahre` : ''}`;
  return (
    <div className="wa-l2">
      <div>
        <div className="wa-sky" style={{ background: c, color: d == null ? '#2c2a26' : inkOn(c) }}><p>Das Jahr {y}</p><p className="wa-bigval">{fmt(T)}°<small>im Mittel</small></p><h2>{verdict}</h2></div>
        <div className="wa-facts">{count('Tage ab 30°', 'hot', '#9e2b25', 40)}{count('Tage ab 25°', 'summer', '#c97b47', 110)}{count('Frosttage', 'frost', '#3a6fa8', 150)}{count('Tage ganz unter 0°', 'ice', '#1a3a5c', 60)}{count('Nächte ab 20°', 'tropicalNight', '#b5653a', 15)}{hot && <Fact name="Wärmster Tag" value={`${fmt(hot.tMaxC)}°`} sub={`am ${hot.day}. ${MONTHS[hot.month - 1]}`} onClick={() => open('day', y, hot.month, hot.day)} />}{sum('Regen', 'precip', 'mm', RAIN)}{sum('Sonne', 'sunshine', 'h', SUN)}</div>
      </div>
      <div>
        <section className="wa-card"><h2>Monat für Monat</h2><p>Mittel und Regen. Tippe auf einen Monat.</p>
          <div className="wa-months">{months.map((q) => { const k = q.mean == null ? null : absTempColor(q.mean + 3); return <button key={q.month} type="button" className={k ? undefined : 'is-none'} style={k ? { background: k, color: inkOn(k) } : undefined} onClick={() => open('month', y, q.month)}><small>{MONTHS[q.month - 1]}</small><b>{q.mean == null ? '–' : `${fmt(q.mean, 0)}°`}</b><small>{q.rain == null ? '–' : `${fmt(q.rain, 0)} mm`}</small></button>; })}</div>
        </section>
        <section className="wa-card"><h2>Alle Tage auf einen Blick</h2><p>Jede Zeile ein Monat, jedes Feld ein Tag.</p><YearHeat a={a} year={y} onDay={(mm, dd) => { if (a.day(y, mm, dd)) open('day', y, mm, dd); }} /><Key /></section>
      </div>
    </div>
  );
}
