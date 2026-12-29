/**
 * SN (`audit/seewetter-neu.md`) — the trip page: every departure of a route, or every start at one place, worked out at
 * once and held against the user's limits. Pure: no DOM, no loading; whatever is not loaded (yet) is "keine Daten".
 *
 * Built on the leg of phase AM (`seaTrip.ts`: route, positions, courses) with the same rules: the line is no course, the
 * current never enters the time of arrival, wind and current are never added to a drift. On the open sea the hourly
 * field carries the total wave only, so wind sea and steepness are not held against the limits (`openLimits`); at a
 * catalogue spot the spot's published series and the full profile speak. A lake has no class.
 */
import type { SeaReadoutHour } from './SeaReadout';
import { planDistKm, relativeWind, REL_LABEL, sunAround, type PlanPos, type RelWind } from './seaPlanner';
import { MS_TO_KN, SHORE_LABEL, classify, type SeaClass, type SeaLimits, type SeaProfileId, type SeaUnit, type ShoreAngle } from './seaProfiles';
import { KM_PER_NM, routePosAt, routeSlice, type TripCur, type TripRoute, type TripWave, type TripWind } from './seaTrip';
import type { WlForecast } from './waterLevel';
import { H, berlinHour, f1, hm } from './seaView';
import { dirWord, waveTx, windTx } from './seaGlance';

/** What somebody is out with: the profiles, and fishing from the shore (the limits of „Angeln“ without the wave). */
export type Craft = SeaProfileId | 'ufer';
export const craftProfile = (c: Craft): SeaProfileId => (c === 'ufer' ? 'angeln' : c);
export const hasRoute = (c: Craft): boolean => c !== 'kite' && c !== 'wing' && c !== 'ufer';
export type CraftKind = 'segel' | 'motor' | 'angel' | 'brett';
export const CRAFT_KIND: Readonly<Record<Craft, CraftKind>> = Object.freeze({ jolle: 'segel', yacht: 'segel', motor: 'motor', angeln: 'angel', ufer: 'angel', kite: 'brett', wing: 'brett', sup: 'brett' });
/** `set`: speed the page starts with (kn) and how far a suggested destination may lie (km). */
export const CRAFT_SPEED: Readonly<Partial<Record<Craft, number>>> = Object.freeze({ jolle: 4, yacht: 5, motor: 12, angeln: 8, sup: 2.5 });
export const CRAFT_REACH: Readonly<Partial<Record<Craft, number>>> = Object.freeze({ jolle: 22, yacht: 62, motor: 75, angeln: 30, sup: 10 });
/** `set`: how far a place may lie that is suggested instead of the chosen one. */
export const PLACE_REACH_KM = 60;

/** The limits a place on the open sea can be held against: total wave only, no shore, and no lower wind limit on a route (the engine helps). */
export const openLimits = (l: SeaLimits, route: boolean): SeaLimits => ({ ...l, wsMax: null, steepMinPerS: null, steepHsM: null, noOffshore: false, ...(route ? { windMin: null } : {}) });
export const craftLimits = (c: Craft, l: SeaLimits): SeaLimits => (c === 'ufer' ? { ...l, hsMax: null, wsMax: null } : l);

// --- The plan: how long, and where at which hour ---------------------------------------------------------------------

/** `ret` = hours at the destination before the way back; −1 = one way. A place has only its duration. */
export interface TripPlan { route: TripRoute | null; pin: PlanPos | null; kmh: number; ret: number; oneWayH: number; totalH: number }
export function planOf(x: { route: TripRoute | null; pin: PlanPos | null; speedKn: number; ret: number; durH: number }): TripPlan | null {
  if (x.route) {
    if (!x.route.legs.length || !(x.speedKn > 0)) return null;
    const kmh = x.speedKn * KM_PER_NM, oneWayH = x.route.km / kmh;
    return { route: x.route, pin: null, kmh, ret: x.ret, oneWayH, totalH: x.ret < 0 ? oneWayH : oneWayH * 2 + x.ret };
  }
  return x.pin ? { route: null, pin: x.pin, kmh: 0, ret: -1, oneWayH: x.durH, totalH: x.durH } : null;
}
export interface PlanAt { pos: PlanPos; km: number; course: number | null; stop: boolean; back: boolean }
/** Where the boat is `h` hours after the departure; the way back is the same line the other way round. */
export function planAt(p: TripPlan, h: number): PlanAt {
  if (!p.route) return { pos: p.pin!, km: 0, course: null, stop: false, back: false };
  const at = (km: number, back: boolean, stop = false): PlanAt => {
    const q = routePosAt(p.route!, km)!;
    return { pos: { lat: q.lat, lon: q.lon }, km: q.km, course: stop ? null : back ? (q.course + 180) % 360 : q.course, stop, back };
  };
  if (h <= p.oneWayH || p.ret < 0) return at(h * p.kmh, false);
  const b = h - p.oneWayH - p.ret;
  return b < 0 ? at(p.route.km, false, true) : at(Math.max(0, p.route.km - b * p.kmh), true);
}

// --- One departure ---------------------------------------------------------------------------------------------------

/** Values of a full hour at a distance along the route (0 at a place). `null` = no data, `'land'` = no water in the model there. */
export interface PlanData {
  wind: (km: number, t: number) => TripWind | null;
  wave: (km: number, t: number) => TripWave | 'land' | null;
  cur: (km: number, t: number) => TripCur | 'land' | null;
  /** The place is a catalogue spot: its published hours and its shore. */
  spot?: { hourAt: (t: number) => SeaReadoutHour | null; normal: number } | null;
  /** On an inland lake: no wave, no current, no class. */
  lake: boolean;
}
export type TripCls = SeaClass | 'see';
export interface PlanRow {
  t: number; at: PlanAt;
  wind: TripWind | null; wave: TripWave | null; cur: TripCur | null;
  rel: RelWind | null; waveRel: RelWind | null; shore: ShoreAngle | null;
  daylight: boolean; cls: TripCls; reasons: string[];
}
export interface TripRun { i: number; t0: number; cls: TripCls; rows: PlanRow[]; gustMs: number | null; score: number }

const ORDER: readonly TripCls[] = ['passt', 'knapp', 'see', 'keine', 'ausserhalb'];
export const worseCls = (a: TripCls, b: TripCls): TripCls => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a);
export const fits = (c: TripCls): boolean => c === 'passt' || c === 'knapp';
const max = (a: number | null, b: number | null): number | null => (a == null ? b : b == null ? a : Math.max(a, b));

function rowAt(p: TripPlan, h: number, t: number, d: PlanData, open: SeaLimits, full: SeaLimits): PlanRow {
  const at = planAt(p, h), sh = d.spot?.hourAt(t) ?? null;
  const wind = d.spot ? (sh ? { windMs: sh.windMs, gustMs: sh.gustMs, windDir: sh.windDir } : null) : d.wind(at.km, t);
  const w0 = d.lake ? null : d.spot ? (sh && !sh.dry ? { hs: sh.hs, dir: sh.dir, per: sh.tm } : null) : d.wave(at.km, t), c0 = d.lake ? null : d.cur(at.km, t);
  const wave = w0 === 'land' ? null : w0, cur = c0 === 'land' ? null : c0;
  const base = { t, at, wind, wave, cur, rel: relativeWind(wind?.windDir, at.course), waveRel: wave?.hs ? relativeWind(wave.dir, at.course) : null };
  // Where the wave model has no water (harbour, shallows) there is no height to hold against a limit; the page marks that stretch.
  const lim = d.spot ? full : w0 === 'land' ? { ...open, hsMax: null } : open;
  const v = classify({ t, windMs: wind?.windMs ?? null, gustMs: wind?.gustMs ?? null, windDir: wind?.windDir ?? null, hs: wave?.hs ?? null, ws: d.spot ? sh?.ws ?? null : null, wsPer: d.spot ? sh?.wsPer ?? null : null, dry: d.spot ? sh?.dry : false }, lim, d.spot?.normal ?? 0, at.pos.lat, at.pos.lon);
  return { ...base, shore: d.spot ? v.shore : null, daylight: v.daylight, cls: d.lake ? (wind?.windMs == null ? 'keine' : 'see') : v.cls, reasons: v.reasons };
}
/** The departure `i` hours after `nowHour`: one row per hour under way; on a route the worst quarter of the hour speaks for it. */
export function runTrip(i: number, nowHour: number, p: TripPlan, d: PlanData, limits: SeaLimits): TripRun {
  const open = openLimits(limits, !!p.route), rows: PlanRow[] = [], t0 = nowHour + i * H;
  for (let k = 0; k < Math.max(1, Math.ceil(p.totalH - 0.02)); k++) {
    let row: PlanRow | null = null;
    for (const f of p.route ? [0, 0.25, 0.5, 0.75] : [0]) {
      if (f && k + f > p.totalH) break;
      const q = rowAt(p, k + f, t0 + k * H, d, open, limits);
      if (q.at.stop) { q.cls = d.lake ? 'see' : 'passt'; q.reasons = []; }
      if (!row) { row = q; continue; }
      if (worseCls(row.cls, q.cls) !== row.cls) { row.cls = q.cls; row.reasons = q.reasons; }
      row.wind = row.wind && { ...row.wind, gustMs: max(row.wind.gustMs, q.wind?.gustMs ?? null) };
      if (q.wave?.hs != null && (row.wave?.hs ?? -1) < q.wave.hs) { row.wave = q.wave; row.waveRel = q.waveRel; }
    }
    rows.push(row!);
  }
  const cls = rows.reduce<TripCls>((a, r) => worseCls(a, r.cls), 'passt'), moving = rows.filter((r) => !r.at.stop);
  const gustMs = rows.reduce<number | null>((a, r) => max(a, r.wind?.gustMs ?? null), null);
  return { i, t0, cls, rows, gustMs, score: (cls === 'passt' ? 100 : cls === 'knapp' ? 60 : 0) - (gustMs ?? 0) * MS_TO_KN * 0.8 - i * 0.15 - (moving.filter((r) => !r.daylight).length / Math.max(1, moving.length)) * 70 };
}
/** The departure worth naming: within the limits, by day, little gust, soon. −1 = none lies within the limits. */
export const bestRun = (runs: readonly TripRun[]): number => runs.reduce((b, r, i) => (fits(r.cls) && (b < 0 || r.score > runs[b].score) ? i : b), -1);
/** First and last departure of the unbroken stretch around `i` that lies within the limits. */
export function runWindow(runs: readonly TripRun[], i: number): [number, number] {
  let a = i, b = i;
  while (a > 0 && fits(runs[a - 1].cls)) a--;
  while (b + 1 < runs.length && fits(runs[b + 1].cls)) b++;
  return [a, b];
}

// --- Drawing on the map ------------------------------------------------------------------------------------------------

export interface PlanPoint { x: number; y: number }
/** Douglas-Peucker in screen pixels: a drawn line becomes a few points. */
export function simplify(p: readonly PlanPoint[], tol: number): PlanPoint[] {
  if (p.length < 3) return [...p];
  const a = p[0], b = p[p.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
  let far = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const q = p[i], d = len < 2 ? Math.hypot(q.x - a.x, q.y - a.y) : Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / len;
    if (d > far) { far = d; k = i; }
  }
  return far > tol ? [...simplify(p.slice(0, k + 1), tol).slice(0, -1), ...simplify(p.slice(k), tol)] : [a, b];
}
/** The drawn line with at most `n` points. */
export function simplifyTo(p: readonly PlanPoint[], n: number, tol = 6): PlanPoint[] {
  let q = simplify(p, tol);
  while (q.length > n) q = simplify(p, tol *= 1.4);
  return q;
}
/** Stretches of the route without water below them, as [from, to] in km. The ends stay out: a harbour is no water cell of the model. */
export function dryStretches(route: TripRoute, wet: (p: PlanPos) => boolean | null, marginKm: number): [number, number][] {
  const out: [number, number][] = [], step = Math.max(0.35, route.km / 160);
  for (let km = marginKm; km <= route.km - marginKm; km += step) {
    const q = routePosAt(route, km);
    if (!q || wet(q) !== false) continue;
    const last = out[out.length - 1];
    if (last && km - last[1] < step * 1.5) last[1] = km + step / 2; else out.push([Math.max(0, km - step / 2), km + step / 2]);
  }
  return out;
}
export interface PlanPiece { coords: [number, number][]; cls: TripCls; side: number }
/** The route in the colour of each hour; with a way back both ways lie side by side. */
export function planPieces(p: TripPlan, run: TripRun): PlanPiece[] {
  if (!p.route) return [];
  const out: PlanPiece[] = [], two = p.ret >= 0, km = p.route.km;
  run.rows.forEach((r, k) => {
    const a = Math.min(km, k * p.kmh), b = Math.min(km, (k + 1) * p.kmh);
    if (b > a) out.push({ coords: routeSlice(p.route!, a, b), cls: r.cls, side: two ? 5 : 0 });
    if (!two) return;
    const s = k - p.oneWayH - p.ret, from = Math.max(0, s) * p.kmh, to = Math.max(0, s + 1) * p.kmh, hi = Math.max(0, km - from), lo = Math.max(0, km - to);
    if (s + 1 > 0 && hi > lo) out.push({ coords: routeSlice(p.route!, lo, hi).reverse(), cls: r.cls, side: 5 });
  });
  return out;
}

// --- Words ---------------------------------------------------------------------------------------------------------------

export const hourTx = (t: number): string => `${berlinHour(t)} Uhr`;
export function longDur(h: number): string {
  const m = Math.max(5, Math.round(h * 12) * 5);
  return m < 60 ? `${m} Minuten` : m === 60 ? '1 Stunde' : m % 60 ? `${Math.floor(m / 60)} Std. ${m % 60} Min.` : `${m / 60} Stunden`;
}
/** Which way the water level goes around `t` at the gauge: from its curve, one hour before to one hour after. */
export function levelTrend(d: Pick<WlForecast, 'curve'> | null, t: number): 'steigt' | 'fällt' | 'steht fast' | null {
  const at = (x: number) => { const q = d?.curve.reduce<{ t: number; cm: number | null } | null>((m, c) => (Math.abs(c.t - x) <= 15 * 60_000 && (!m || Math.abs(c.t - x) < Math.abs(m.t - x)) ? { t: c.t, cm: c.forecast ?? c.measured ?? c.tide ?? null } : m), null); return q?.cm ?? null; };
  const a = at(t - H), b = at(t + H);
  return a == null || b == null ? null : b - a > 5 ? 'steigt' : a - b > 5 ? 'fällt' : 'steht fast';
}
const curTx = (c: TripCur | null, dir: boolean): string | null => (!c ? null : c.kn < 0.05 ? 'kaum Strömung' : `Strömung ${f1(c.kn)} kn${dir && c.kn >= 0.1 ? ` nach ${dirWord(c.to)}` : ''}`);
const join = (a: ReadonlyArray<string | null | false | undefined>) => a.filter(Boolean).join(', ');
/** First what counts for the craft, then the rest of the hour. */
export function rowText(r: PlanRow, kind: CraftKind, unit: SeaUnit, lake: boolean, trend: string | null): [string, string] {
  const gust = `Böen ${windTx(r.wind?.gustMs, unit)}`, wind = `Wind ${windTx(r.wind?.windMs, unit)}`, wave = lake ? null : r.wave?.hs == null ? 'Seegang: keine Daten' : `Seegang ${waveTx(r.wave.hs)}`;
  if (!r.wind) return ['Wind: keine Daten', join([wave, curTx(r.cur, false)])];
  if (r.at.stop) return ['Aufenthalt am Ziel', join([gust, wave])];
  if (kind === 'motor') return [wave ? `${wave}${r.waveRel ? `, ${REL_LABEL[r.waveRel]}` : ''}` : wind, join([gust, curTx(r.cur, false)])];
  if (kind === 'angel') { const c = curTx(r.cur, true); return [(c ?? wave ?? wind).replace(/^k/, 'K'), join([c && wave, trend && `Wasser ${trend}`, gust])]; }
  if (kind === 'brett') return [`${wind}, ${gust}`, join([r.shore && `Wind ${SHORE_LABEL[r.shore]}`, wave])];
  return [`${gust}${r.rel ? `, ${REL_LABEL[r.rel]}` : ''}`, join([wind, wave, curTx(r.cur, false)])];
}

export type FindIcon = 'wind' | 'wave' | 'sail' | 'back' | 'tide' | 'sun' | 'shore' | 'temp';
export interface FindIn { kind: CraftKind; limits: SeaLimits; unit: SeaUnit; lake: boolean; gauge: Pick<WlForecast, 'name' | 'curve' | 'events'> | null; /** Water temperature with its origin. */ water: string | null }
/** What matters first differs: under sail the wind on the course, with an engine the wave, for anglers water and light, on a board the shore. */
export function planFindings(run: TripRun, p: TripPlan, x: FindIn): Array<readonly [FindIcon, string]> {
  const R = run.rows.filter((r) => !r.at.stop && r.wind), out: Array<readonly [FindIcon, string]> = [];
  if (!R.length) return out;
  const top = (f: (r: PlanRow) => number | null | undefined) => R.reduce((a, r) => ((f(r) ?? -1) > (f(a) ?? -1) ? r : a));
  const most = <T extends string>(f: (r: PlanRow) => T | null) => { const m = new Map<T, number>(); for (const r of R) { const k = f(r); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
  const g = top((r) => r.wind!.gustMs), w = top((r) => r.wave?.hs), { kind, unit, limits: l } = x;
  const gust = ['wind', g.wind!.gustMs == null ? 'Für die Böen gibt es hier keine Vorhersage.' : `Stärkste Böen um ${hourTx(g.t)}: ${windTx(g.wind!.gustMs, unit)}.${l.gustMax != null && !x.lake ? ` Deine Grenze ist ${windTx(l.gustMax / MS_TO_KN, unit)}.` : ''}`] as const;
  const wave = ['wave', x.lake ? 'Für Seen gibt es kein Wellenmodell und kein Strömungsmodell.' : w.wave?.hs == null ? 'Für den Seegang gibt es hier keine Vorhersage.' : `Der Seegang ist um ${hourTx(w.t)} am höchsten: ${waveTx(w.wave.hs)}${w.waveRel ? `, er kommt ${REL_LABEL[w.waveRel]}` : ''}.`] as const;
  const end = run.t0 + p.totalH * H, here = R[0].at.pos, dark = R.filter((r) => !r.daylight).length, set = sunAround(run.t0, here.lat, here.lon).sunset;
  const sun = ['sun', dark === R.length ? 'Du bist die ganze Zeit im Dunkeln unterwegs.' : !R[0].daylight ? 'Du startest im Dunkeln.' : !set ? 'Es bleibt die ganze Zeit hell.' : dark ? `Ab Sonnenuntergang um ${hm(set)} Uhr ist es dunkel, du bist bis ${hm(end)} Uhr draußen.` : `Es bleibt die ganze Zeit hell, die Sonne geht um ${hm(set)} Uhr unter.`] as const;
  if (kind === 'segel') {
    const v = most((r) => r.rel), up = R.filter((r) => r.rel === 'vorn').length, low = x.lake || l.windMin == null ? [] : R.filter((r) => r.wind!.windMs != null && r.wind!.windMs * MS_TO_KN < l.windMin!);
    out.push(gust);
    if (v) out.push(['sail', up * 2 >= R.length ? 'Der Wind kommt meist von vorn. Du musst kreuzen, das dauert länger als hier gerechnet.' : `Der Wind kommt meist ${REL_LABEL[v]}.${up ? ` ${up === 1 ? 'Eine Stunde' : `${up} Stunden`} lang kommt er von vorn.` : ''}`]);
    if (p.route && low.length) out.push(['wind', `${low.length === 1 ? `Um ${hourTx(low[0].t)}` : `In ${low.length} Stunden`} ist weniger Wind, als du möchtest. Da brauchst du wohl den Motor.`]);
    out.push(wave, sun);
  } else if (kind === 'motor') {
    out.push(wave);
    if (p.ret >= 0 && !x.lake) {
      const m = (b: boolean) => R.filter((r) => r.at.back === b).reduce<number | null>((a, r) => max(a, r.wave?.hs ?? null), null), a = m(false), b = m(true);
      if (a != null && b != null) out.push(['back', Math.abs(a - b) < 0.1 ? `Hin und zurück ist der Seegang etwa gleich, bis ${f1(Math.max(a, b, 0.1))} m.` : `Der Rückweg wird ${b > a ? 'unruhiger' : 'ruhiger'}: bis ${waveTx(b).replace('unter ', '')} statt ${waveTx(a).replace('unter ', '')}.`]);
    }
    out.push(gust, sun);
  } else if (kind === 'angel') {
    const ev = x.gauge?.events.find((e) => e.t > run.t0 - H / 2 && e.t < end + 6 * H), tr = levelTrend(x.gauge, run.t0), c = top((r) => r.cur?.kn), q = R.reduce((a, r) => ((r.cur?.kn ?? 99) < (a.cur?.kn ?? 99) ? r : a));
    if (ev) out.push(['tide', `${ev.kind === 'HW' ? 'Hochwasser' : 'Niedrigwasser'} ist um ${hm(ev.t)} Uhr am Pegel ${x.gauge!.name}.${tr ? ` Zum Start ${tr} das Wasser.` : ''}`]);
    else if (tr) out.push(['tide', `Zum Start ${tr} das Wasser am Pegel ${x.gauge!.name}.`]);
    if (c.cur) out.push(['wave', c.cur.kn < 0.05 ? 'Es gibt kaum Strömung.' : `Die Strömung ist um ${hourTx(c.t)} am stärksten (${f1(c.cur.kn)} kn)${q.cur && c.cur.kn - q.cur.kn > 0.1 ? ` und um ${hourTx(q.t)} am schwächsten (${f1(q.cur.kn)} kn)` : ''}.`]);
    out.push(wave, gust, sun);
  } else {
    const v = most((r) => r.shore), sp = top((r) => (r.wind!.gustMs == null || r.wind!.windMs == null ? null : r.wind!.gustMs - r.wind!.windMs)).wind!;
    out.push(['shore', v ? `Der Wind weht meist ${SHORE_LABEL[v]}.${v === 'ablandig' || v === 'schraeg-ablandig' ? ' Er drückt dich vom Ufer weg.' : ''}` : 'Hier draußen gibt es keine Angabe, wie der Wind zum Ufer steht.'], gust);
    if (l.spreadMax != null && sp.gustMs != null && sp.windMs != null) out.push(['wind', `Die Böen liegen bis zu ${windTx(sp.gustMs - sp.windMs, unit)} über dem Wind.`]);
    if (p.route) out.push(wave);
    out.push(sun);
  }
  if (x.water && (kind === 'angel' || kind === 'brett')) out.push(['temp', x.water]);
  return out;
}

// --- Suggestions ------------------------------------------------------------------------------------------------------------

export interface IdeaSpot { id: string; name: string; at: PlanPos; hours: ReadonlyArray<{ cls: SeaClass; gustMs: number | null; daylight: boolean }> }
export interface TripIdea { id: string; name: string; km: number; hours: number; /** Best start, hours from now; −1 at a lake (no class there). */ best: number; cls: TripCls }
/**
 * Destinations (route) or places within reach, best first. Worked out from the published hours of the spots at both ends —
 * the map then shows the hours along the whole way. `clear` = the straight line runs over water.
 */
export function tripIdeas(x: { from: IdeaSpot; spots: readonly IdeaSpot[]; route: boolean; reachKm: number; speedKn: number; ret: number; durH: number; lake: boolean; clear: (a: PlanPos, b: PlanPos) => boolean; n?: number }): TripIdea[] {
  const out: Array<TripIdea & { score: number }> = [];
  for (const s of x.spots) {
    const km = planDistKm(x.from.at, s.at), way = km / (x.speedKn * KM_PER_NM), H1 = x.route ? (x.ret < 0 ? way : 2 * way + x.ret) : x.durH;
    if (km > x.reachKm || (x.route && (km < (x.lake ? 2 : 4) || !x.clear(x.from.at, s.at)))) continue;
    if (x.lake) { out.push({ id: s.id, name: s.name, km, hours: way, best: -1, cls: 'see', score: -km }); continue; }
    let best = -1, bs = -1e9, cls: TripCls = 'keine';
    const n = Math.min(x.from.hours.length, s.hours.length), len = Math.max(1, Math.ceil(H1 - 0.02));
    for (let i = 0; i + len <= n; i++) {
      let c: TripCls = 'passt', gust = 0, dark = 0;
      for (let k = 0; k < len && c !== 'ausserhalb'; k++) {
        const there = !x.route || (k > way / 2 && (x.ret < 0 || k < H1 - way / 2)), q = (there ? s : x.from).hours[i + k];
        c = worseCls(c, q.cls); gust = Math.max(gust, q.gustMs ?? 0); dark += q.daylight ? 0 : 1;
      }
      const sc = (c === 'passt' ? 100 : 60) - gust * MS_TO_KN * 0.8 - i * 0.15 - (dark / len) * 70;
      if (fits(c) && sc > bs) { best = i; bs = sc; cls = c; }
    }
    if (best >= 0) out.push({ id: s.id, name: s.name, km, hours: way, best, cls, score: bs + km * (x.route ? 0.25 : -0.35) });
  }
  out.sort((a, b) => (!x.route && a.id === x.from.id ? -1 : !x.route && b.id === x.from.id ? 1 : b.score - a.score));
  return out.slice(0, x.n ?? 3).map(({ score: _s, ...i }) => i);
}
