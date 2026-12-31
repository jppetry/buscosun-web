/** Small graphics of the fire cards: strength in the map's colour steps, the time strip, the season's months. */
import { CLUSTER_FRP_STOPS } from '../fireClusters';
import type { FirePass } from '../activity/overpasses';

/** Five steps, the same limits and colours as the map legend; grey when the signal belongs to a plant. */
export function StrengthBar({ mw, grey = false }: { mw: number | null; grey?: boolean }) {
  const step = mw == null ? -1 : CLUSTER_FRP_STOPS.reduce((n, [from], i) => (mw >= from ? i : n), 0);
  return (
    <span className={`ff-str${grey ? ' is-grey' : ''}`} aria-hidden="true">
      {CLUSTER_FRP_STOPS.map(([from, col], i) => <i key={from} style={i <= step ? { background: grey ? undefined : col } : undefined} className={i <= step ? 'is-on' : undefined} />)}
    </span>
  );
}

const DAY = 86_400_000;
const pct = (ms: number, from: number, to: number) => Math.max(0, Math.min(100, ((ms - from) / (to - from)) * 100));

/** When the satellite saw the fire, on the axis of the whole window; month starts as fine marks. */
export function SpanStrip({ firstMs, lastMs, fromMs, toMs, color }: { firstMs: number; lastMs: number; fromMs: number; toMs: number; color: string }) {
  const a = pct(firstMs, fromMs, toMs), b = pct(Math.max(lastMs, firstMs + DAY / 2), fromMs, toMs);
  const marks: number[] = [];
  const d = new Date(fromMs);
  for (let m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); m < toMs; m = Date.UTC(new Date(m).getUTCFullYear(), new Date(m).getUTCMonth() + 1, 1)) marks.push(m);
  return (
    <span className="ff-span" aria-hidden="true">
      {marks.map((m) => <em key={m} style={{ left: `${pct(m, fromMs, toMs)}%` }} />)}
      <i style={{ left: `min(${a}%, calc(100% - 6px))`, width: `max(6px, ${b - a}%)`, background: color }} />
    </span>
  );
}

/** One bar per overpass in the live window: height = radiated power (root scale), dark = night. */
export function PassStrip({ passes, fromMs, toMs, color }: { passes: readonly FirePass[]; fromMs: number; toMs: number; color: string }) {
  const seen = passes.filter((p) => p.atMs >= fromMs && p.atMs <= toMs);
  const top = Math.max(1, ...seen.map((p) => p.sumFrp ?? 0));
  return (
    <span className="ff-passes" aria-hidden="true">
      {seen.map((p) => (
        <i key={p.key} style={{ left: `min(${pct(p.atMs, fromMs, toMs)}%, calc(100% - 4px))`, height: `${Math.max(16, Math.sqrt((p.sumFrp ?? 0) / top) * 100)}%`, background: color }} />
      ))}
    </span>
  );
}

/** Days with a signal per year, for the plants of the archive list. */
export function YearStrip({ years }: { years: Readonly<Record<string, number>> }) {
  const rows = Object.entries(years).sort(([a], [b]) => a.localeCompare(b));
  const top = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <span className="ff-years" aria-hidden="true">
      {rows.map(([y, n]) => <span key={y}><i style={{ height: `${Math.max(6, (n / top) * 100)}%` }} /><em>{`’${y.slice(2)}`}</em></span>)}
    </span>
  );
}

/** Fires per month of the season above the month range; a bar picks its month, a second tap opens the season again. */
export function SeasonBars({ counts, first, lo, hi, names, onPick }: {
  counts: readonly number[]; first: number; lo: number; hi: number; names: readonly string[]; onPick: (month: number | null) => void;
}) {
  const top = Math.max(1, ...counts);
  const peak = counts.indexOf(Math.max(...counts));
  return (
    <div className="ff-months" style={{ ['--n' as string]: counts.length }} role="group" aria-label="Brände je Monat">
      {counts.map((n, i) => {
        const m = first + i;
        const only = lo === m && hi === m;
        return (
          <button
            key={m} type="button" className={m >= lo && m <= hi ? 'is-in' : ''} aria-pressed={only}
            aria-label={`${names[m]}: ${n.toLocaleString('de-DE')} Brände${only ? ', wieder alle Monate zeigen' : ', nur diesen Monat zeigen'}`}
            title={`${names[m]}: ${n.toLocaleString('de-DE')} Brände`}
            onClick={() => onPick(only ? null : m)}
          >
            {(only || (i === peak && lo !== hi)) && <b>{n.toLocaleString('de-DE')}</b>}
            <i style={{ height: `calc((100% - 19px) * ${n > 0 ? Math.max(0.03, n / top).toFixed(3) : 0})` }} />
          </button>
        );
      })}
    </div>
  );
}
