/**
 * Airport weather — the rules behind the page, pure and free of imports from the DOM (`verify:airport` runs them in Node): wind against
 * the runways, the three levels, what is worth saying, sun, names. Wind in knots inside, km/h on the page; heights above the airport in metres.
 * The levels (0 calm, 1 noticeable, 2 rough) are our own steps for interested people, no operational limits.
 */
import { AIR_WW, type AirFlight, type AirPlace } from './airportContract';
import { AP_NAMES } from './apNames';

export const RAD = Math.PI / 180, KT = 1.852, FT = 0.3048;
const H = 3_600_000;
export type Lv = 0 | 1 | 2;
export const LV_COLOR = ['#3F82C8', '#EBA21C', '#D8452F'] as const;
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const lv = (x: number, a: number, b: number): Lv => (x >= b ? 2 : x >= a ? 1 : 0);

// --- words and numbers -------------------------------------------------------------------------------------------------------
export const nf = (x: number, d = 0): string => x.toLocaleString('de-DE', { maximumFractionDigits: d }).replace(/^-(?=0(,0*)?$)/, '').replace('-', '−');
export const kmh = (kt: number): number => Math.round(kt * KT);
export const r10 = (x: number): string => nf(Math.round(x / 10) * 10);
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...o });
const F_CLOCK = fmt({ hour: '2-digit', minute: '2-digit' }), F_HOUR = fmt({ hour: 'numeric', hourCycle: 'h23' }), F_DAY = fmt({ weekday: 'short' }), F_DATE = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
export const clock = (ms: number): string => F_CLOCK.format(ms);
export const hourOf = (ms: number): number => parseInt(F_HOUR.format(ms), 10) % 24;
export const dateKey = (ms: number): string => F_DATE.format(ms);
export const weekday = (ms: number): string => F_DAY.format(ms).replace('.', '');
export const dayWord = (ms: number, now: number): string => (dateKey(ms) === dateKey(now) ? 'heute' : dateKey(ms) === dateKey(now + 24 * H) ? 'morgen' : dateKey(ms) === dateKey(now - 24 * H) ? 'gestern' : weekday(ms));
const DIRS = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
export const fromDir = (d: number): string => DIRS[Math.round(d / 45) % 8];
export const cityOf = (p: Pick<AirPlace, 'iata' | 'name'>): string => AP_NAMES[p.iata] ?? p.name.replace(/ (International )?Airport.*/, '');

// --- wind and runways --------------------------------------------------------------------------------------------------------
/** Where the air goes (east, north) for a direction the wind comes from. */
export const uv = (dd: number | null, ff: number): [number, number] => (dd == null ? [0, 0] : [-ff * Math.sin(dd * RAD), -ff * Math.cos(dd * RAD)]);
/** `h` headwind (+ from ahead), `x` crosswind (+ from the right) for the flight direction `hd`. */
export const split = (w: readonly [number, number], hd: number): { h: number; x: number } => { const s = Math.sin(hd * RAD), c = Math.cos(hd * RAD); return { h: -(w[0] * s + w[1] * c), x: -(w[0] * c - w[1] * s) }; };

/** One direction of a runway in metres around the middle of the airport's runways. */
export interface End { i: number; n: string; x: number; y: number; ux: number; uy: number; hd: number; len: number }
export const centreOf = (p: AirPlace): [number, number] => { const n = p.rw.length * 2; return [p.rw.reduce((s, r) => s + r.p[0] + r.p[2], 0) / n, p.rw.reduce((s, r) => s + r.p[1] + r.p[3], 0) / n]; };
export function endsOf(p: AirPlace): End[] {
  const [lo, la] = centreOf(p), k = 111_320 * Math.cos(la * RAD);
  return p.rw.flatMap((r, i) => {
    const x0 = (r.p[0] - lo) * k, y0 = (r.p[1] - la) * 111_320, x1 = (r.p[2] - lo) * k, y1 = (r.p[3] - la) * 111_320, len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / len, uy = (y1 - y0) / len, hd = (Math.atan2(ux, uy) / RAD + 360) % 360;
    return [{ i, n: r.a, x: x0, y: y0, ux, uy, hd, len }, { i, n: r.b, x: x1, y: y1, ux: -ux, uy: -uy, hd: (hd + 180) % 360, len }];
  });
}

/** What holds at the airport now, put together in `apModel.ts`; `null` = nothing reported. */
export interface Now {
  at: number; t: number | null; td: number | null; rh: number | null;
  ff: number | null; dd: number | null; /** gust, only when clearly above the wind */ g: number | null;
  /** metres; `visMore` = at least this much */ vis: number | null; visMore: boolean;
  /** cloud layers [METAR cover, base m] */ cl: Array<[string, number]>;
  /** lowest layer that covers more than half the sky */ base: number | null;
  /** the sky was reported, so `base: null` means "none" */ sky: boolean;
  /** sky hidden by fog */ blind: boolean;
  wx: string[]; rvr: Array<[string, number]>; q: number | null; night: boolean;
}
const has = (m: Pick<Now, 'wx'>, r: RegExp): boolean => m.wx.some((w) => r.test(w));
export const snowNow = (m: Pick<Now, 'wx'>): boolean => has(m, /SN|SG|PL|GS/);
export const rainNow = (m: Pick<Now, 'wx'>): boolean => has(m, /RA|DZ/);

export type Sky = 'ts' | 'sn' | 'ra' | 'dz' | 'fg' | 'cl' | 'pc' | 'ok';
export function skyOf(m: Pick<Now, 'wx' | 'cl' | 'blind' | 'vis'>): Sky {
  if (has(m, /TS/)) return 'ts';
  if (snowNow(m)) return 'sn';
  if (has(m, /RA/)) return 'ra';
  if (has(m, /DZ/)) return 'dz';
  if (has(m, /FG/) || m.blind || (m.vis != null && m.vis < 1500)) return 'fg';
  return m.cl.some((c) => /BKN|OVC|VV/.test(c[0])) ? 'cl' : m.cl.some((c) => /FEW|SCT/.test(c[0])) ? 'pc' : 'ok';
}

/** DWD weather code → the letters of an airport report, so that both sources read the same. */
const WW = ['', '', '', '', '', 'FG', 'FZFG', '-RA', 'RA', '+RA', 'FZRA', '+FZRA', 'RASN', '+RASN', '-SN', 'SN', '+SN', 'PL', 'SHRA', '+SHRA', 'SHRASN', '+SHRASN', 'SHSN', '+SHSN', 'GS', '+GS', 'TS', 'TSRA', '+TSRA', 'TSGR', '+TSGR', ''];
export const wxOfCode = (ww: number | null): string[] => (ww != null && ww < AIR_WW.length && WW[ww] ? [WW[ww]] : []);

/** One runway as the page shows it: the direction in use (from the recorded flights), else the one against the wind. */
export interface Rwy extends End { o: string; m: number; land: number; start: number; head: number; cross: number; /** crosswind with gusts, kt */ qx: number; lv: Lv; rvr: number | null }
export type Use = Record<string, number>;
export const useOf = (fl: readonly AirFlight[], sinceMs: number): Use => { const u: Use = {}; for (const f of fl) if (f.at >= sinceMs) u[f.k + f.r] = (u[f.k + f.r] ?? 0) + 1; return u; };
export function runways(p: AirPlace, m: Pick<Now, 'dd' | 'ff' | 'g' | 'rvr'>, use: Use): Rwy[] {
  const E = endsOf(p), w = uv(m.dd, m.ff ?? 0), s = m.g ?? m.ff ?? 0, n = (e: End) => (use[`L${e.n}`] ?? 0) + (use[`S${e.n}`] ?? 0);
  return p.rw.map((r, i) => {
    const two = E.filter((e) => e.i === i), e = n(two[0]) + n(two[1]) ? two[n(two[0]) >= n(two[1]) ? 0 : 1] : two[split(w, two[0].hd).h >= split(w, two[1].hd).h ? 0 : 1], o = two.find((q) => q !== e)!;
    const c = split(w, e.hd), qx = m.dd == null ? s : Math.abs(split(uv(m.dd, s), e.hd).x), rv = m.rvr.find((q) => q[0] === e.n) ?? m.rvr.find((q) => q[0] === o.n);
    return { ...e, o: o.n, m: r.l, land: use[`L${e.n}`] ?? 0, start: use[`S${e.n}`] ?? 0, head: c.h, cross: c.x, qx, lv: lv(qx, 15, 25), rvr: rv ? rv[1] : null };
  }).sort((a, b) => b.land + b.start - a.land - a.start || b.m - a.m);
}

// --- levels ------------------------------------------------------------------------------------------------------------------
export const iceOf = (m: Now): Lv | null => (m.t == null ? null : snowNow(m) || has(m, /FZ/) ? 2 : m.t <= 3 && (m.wx.length > 0 || (m.td != null && m.t - m.td <= 1) || (m.vis != null && m.vis < 1500)) ? 1 : 0);
/** What lies on the runway, worked out from the weather. */
export const surfaceOf = (m: Now): { t: string; lv: Lv } => (m.t != null && m.t <= 0 && (rainNow(m) || snowNow(m)) ? { t: 'Glätte möglich', lv: 2 } : snowNow(m) ? { t: 'Schneematsch möglich', lv: 2 } : rainNow(m) ? { t: 'wohl nass', lv: 1 } : { t: 'kein Niederschlag', lv: 0 });
export const visText = (m: Pick<Now, 'vis' | 'visMore'>): string => (m.vis == null ? 'keine Daten' : m.vis >= 10_000 ? (m.visMore ? 'über 10 km' : `${nf(Math.round(m.vis / 1000))} km`) : m.vis >= 5000 ? `${nf(Math.round(m.vis / 1000))} km` : m.vis >= 1500 ? `${nf(m.vis / 1000, 1)} km` : `${nf(m.vis)} m`);

export interface Verdict { runways: Rwy[]; main: Rwy; /** strongest wind, kt */ s: number; r: { cross: Lv; gust: Lv; vis: Lv; cloud: Lv; ice: Lv }; l: Lv; text: string }
export function judge(p: AirPlace, m: Now, use: Use): Verdict {
  const B = runways(p, m, use), main = B.find((b) => b.land) ?? B[0], s = m.g ?? m.ff ?? 0;
  const r = {
    cross: main.lv, gust: lv(s, 20, 35), vis: (m.vis == null ? 0 : m.vis < 1500 ? 2 : m.vis < 5000 ? 1 : 0) as Lv,
    cloud: (m.blind ? 2 : m.base == null ? 0 : m.base < 90 ? 2 : m.base < 300 ? 1 : 0) as Lv, ice: iceOf(m) ?? 0,
  };
  const say: Array<[number, string]> = [], add = (w: number, t: string) => say.push([w, t]);
  if (has(m, /TS/)) add(3, 'Gewitter');
  if (has(m, /FZ(RA|DZ)/)) add(3, 'gefrierender Regen');
  if (snowNow(m)) add(2.5, 'Schnee');
  if (r.vis) add(r.vis + 0.4, `nur ${visText(m)} Sicht`);
  if (r.cross) add(r.cross + 0.3, r.cross > 1 ? 'starker Seitenwind' : 'Seitenwind'); else if (r.gust) add(r.gust + 0.2, r.gust > 1 ? 'stürmischer Wind' : 'kräftiger Wind');
  if (r.cloud === 1) add(1.1, 'tiefe Wolken');
  if (r.cloud === 2 && !m.blind) add(2.2, 'sehr tiefe Wolken');
  if (rainNow(m) && !has(m, /FZ|TS|SN/)) add(0.9, 'Regen');
  const t = say.sort((a, b) => b[0] - a[0]).slice(0, 2).map((q) => q[1]).join(' und ') || (m.ff == null && m.vis == null ? 'keine Wetterwerte' : 'ruhiges Flugwetter');
  const l = Math.max(r.cross, r.gust, r.vis, r.cloud, r.ice > 1 || has(m, /TS|FZ(RA|DZ)/) ? 2 : 0) as Lv;
  return { runways: B, main, s, r, l, text: t[0].toUpperCase() + t.slice(1) };
}

// --- sun ---------------------------------------------------------------------------------------------------------------------
/** Height of the sun in degrees. */
export function sunHeight(la: number, lo: number, ms: number): number {
  const d = new Date(ms), n = (ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5, g = (2 * Math.PI * (n - 1)) / 365;
  const dc = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g), eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const ha = ((d.getUTCHours() * 60 + d.getUTCMinutes() + eq + 4 * lo) / 4 - 180) * RAD, a = la * RAD;
  return Math.asin(Math.sin(a) * Math.sin(dc) + Math.cos(a) * Math.cos(dc) * Math.cos(ha)) / RAD;
}
/** Sunrise and sunset of the day (ms). */
export function sunTimes(la: number, lo: number, ms: number): [number, number] {
  const d = new Date(ms), t0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), up = (m: number) => sunHeight(la, lo, t0 + m * 60_000) > -0.83;
  let a = t0, b = t0;
  for (let i = 0; i < 1440; i += 2) { const p = up(i), q = up(i + 2); if (!p && q) a = t0 + (i + 1) * 60_000; if (p && !q) b = t0 + (i + 1) * 60_000; }
  return [a, b];
}

// --- flights -----------------------------------------------------------------------------------------------------------------
/** Wind a flight sent, from high to low: [crosswind-free speed kt, crosswind kt, height m]. */
export interface FlightWind { bars: Array<{ ff: number; x: number; h: number }>; top: { ff: number; h: number } | null }
export function flightWind(f: AirFlight, ends: readonly End[], m: Pick<Now, 'ff' | 'dd' | 'g'>): FlightWind {
  const e = ends.find((x) => x.n === f.r) ?? ends[0], P = f.p.filter((p) => p[3] > 40 && p[4] != null && p[5] != null).sort((a, b) => b[3] - a[3]), n = Math.min(7, P.length);
  const bars = Array.from({ length: n }, (_, i) => P[n < 2 ? 0 : Math.round((i * (P.length - 1)) / (n - 1))]).map((p) => ({ ff: p[5]!, x: Math.abs(split(uv(p[4], p[5]!), e.hd).x), h: p[3] }));
  if (bars.length && m.ff != null) bars.push({ ff: m.ff, x: m.dd == null ? 0 : Math.abs(split(uv(m.dd, m.ff), e.hd).x), h: 0 });
  const t = P.length ? P.reduce((a, b) => (b[5]! > a[5]! ? b : a)) : null;
  return { bars, top: t ? { ff: t[5]!, h: t[3] } : null };
}
const AIRLINES: Record<string, string> = {
  DLH: 'Lufthansa', DLA: 'Lufthansa City', CLH: 'Lufthansa CityLine', LHX: 'Lufthansa City Airlines', GEC: 'Lufthansa Cargo', EWG: 'Eurowings', EWE: 'Eurowings Europe', OCN: 'Discover Airlines', AUA: 'Austrian', SWR: 'Swiss', EDW: 'Edelweiss',
  OAW: 'Helvetic', RYR: 'Ryanair', RUK: 'Ryanair UK', MAY: 'Malta Air', LDA: 'Lauda Europe', WZZ: 'Wizz Air', WMT: 'Wizz Air Malta', EZY: 'easyJet', EZS: 'easyJet Schweiz', EJU: 'easyJet Europe', KLM: 'KLM', AFR: 'Air France', BAW: 'British Airways',
  THY: 'Turkish Airlines', PGT: 'Pegasus', SXS: 'SunExpress', SXD: 'SunExpress', CFG: 'Condor', TUI: 'TUIfly', UAE: 'Emirates', QTR: 'Qatar Airways', ETD: 'Etihad', SAS: 'SAS', FIN: 'Finnair', LOT: 'LOT', IBE: 'Iberia', VLG: 'Vueling', TAP: 'TAP', AEE: 'Aegean',
  CTN: 'Croatia Airlines', JAL: 'Japan Airlines', ANA: 'ANA', CCA: 'Air China', UAL: 'United', DAL: 'Delta', AAL: 'American', ACA: 'Air Canada', SIA: 'Singapore Airlines', THA: 'Thai Airways', BCS: 'DHL', BOX: 'AeroLogic', UPS: 'UPS', FDX: 'FedEx',
  TAY: 'ASL Airlines', BTI: 'Air Baltic', ITY: 'ITA Airways', LGL: 'Luxair', BEL: 'Brussels Airlines', EIN: 'Aer Lingus', ICE: 'Icelandair', NSZ: 'Norwegian', NOZ: 'Norwegian', ROT: 'TAROM', LZB: 'Bulgaria Air', ASL: 'Air Serbia', MSR: 'EgyptAir',
  ELY: 'El Al', SVA: 'Saudia', KAL: 'Korean Air', CPA: 'Cathay Pacific', AIC: 'Air India', ETH: 'Ethiopian', TRA: 'Transavia', VOE: 'Volotea', CAI: 'Corendon', FHY: 'Freebird', XRO: 'Corendon Europe', RJA: 'Royal Jordanian', MNB: 'MNG', QFA: 'Qantas',
  CES: 'China Eastern', CSN: 'China Southern', EVA: 'EVA Air', HVN: 'Vietnam Airlines', CKS: 'Kalitta Air', GTI: 'Atlas Air',
};
const TYPES: Record<string, string> = {
  A19N: 'Airbus A319neo', A20N: 'Airbus A320neo', A21N: 'Airbus A321neo', A319: 'Airbus A319', A320: 'Airbus A320', A321: 'Airbus A321', A306: 'Airbus A300', A332: 'Airbus A330', A333: 'Airbus A330', A339: 'Airbus A330neo', A343: 'Airbus A340',
  A346: 'Airbus A340', A359: 'Airbus A350', A35K: 'Airbus A350', A388: 'Airbus A380', B38M: 'Boeing 737 MAX', B39M: 'Boeing 737 MAX', B3XM: 'Boeing 737 MAX', B734: 'Boeing 737', B737: 'Boeing 737', B738: 'Boeing 737', B739: 'Boeing 737',
  B744: 'Boeing 747', B748: 'Boeing 747', B752: 'Boeing 757', B763: 'Boeing 767', B764: 'Boeing 767', B772: 'Boeing 777', B77L: 'Boeing 777', B77W: 'Boeing 777', B788: 'Boeing 787', B789: 'Boeing 787', B78X: 'Boeing 787', E170: 'Embraer 170',
  E75L: 'Embraer 175', E190: 'Embraer 190', E195: 'Embraer 195', E290: 'Embraer E2', E295: 'Embraer E2', BCS1: 'Airbus A220', BCS3: 'Airbus A220', CRJ9: 'Bombardier CRJ', CRJX: 'Bombardier CRJ', DH8D: 'Dash 8', AT75: 'ATR 72', AT76: 'ATR 72',
};
export const airlineOf = (f: string): string | null => AIRLINES[f.slice(0, 3)] ?? null;
export const typeOf = (t: string): string => TYPES[t] ?? t;
