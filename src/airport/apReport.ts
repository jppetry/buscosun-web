/**
 * Airport weather — what the contract does not keep from an airport report: wind, temperature and runway visual range out of the raw
 * METAR, and the airport's own forecast (TAF) hour by hour. Pure; a group that is not understood is skipped, never guessed.
 */
import { FT, KT } from './apWeather';

const MIN = 60_000, H = 3_600_000;
const WIND = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/, CLOUD = /^(FEW|SCT|BKN|OVC|VV)(\d{3})/, WX = /^(?:[-+]|VC)?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|SQ|FC|TS){0,3}$/;
interface Wind { dd: number | null; ff: number; g: number | null }
function windOf(s: string): Wind | null {
  const m = WIND.exec(s); if (!m) return null;
  const k = m[4] === 'MPS' ? 3.6 / KT : 1, ff = Number(m[2]) * k;
  return { dd: m[1] === 'VRB' || ff === 0 ? null : Number(m[1]) % 360, ff, g: m[3] ? Number(m[3]) * k : null };
}
const temp = (s: string): number => Number(s.replace('M', '-'));

export interface ReportExtra { wind: Wind | null; t: number | null; td: number | null; rvr: Array<[string, number]>; /** sky hidden */ blind: boolean }
export function metarExtra(raw: string): ReportExtra {
  const out: ReportExtra = { wind: null, t: null, td: null, rvr: [], blind: /\sVV(\/\/\/|\d{3})/.test(raw) };
  for (const s of raw.split(/\s+/)) {
    if (/^(BECMG|TEMPO|NOSIG|RMK)$/.test(s)) break;
    out.wind ??= windOf(s);
    const t = /^(M?\d\d)\/(M?\d\d)$/.exec(s), r = /^R(\d\d[LCR]?)\/([PM]?)(\d{4})/.exec(s);
    if (t) { out.t = temp(t[1]); out.td = temp(t[2]); }
    if (r && r[2] !== 'P') out.rvr.push([r[1], Number(r[3])]);
  }
  return out;
}

interface Part { from: number; to: number; /** a passing spell beside the basic weather */ spell: boolean; becomes: number | null; wind: Wind | null; vis: number | null; cl: Array<[string, number]> | null; wx: string[] | null }
/** Day and hour of a report → ms; the day nearest to `now`. */
function at(now: number, day: number, hour: number, min = 0): number {
  const d = new Date(now); let best = NaN;
  for (const o of [-1, 0, 1]) { const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + o, day, hour, min); if (new Date(t - hour * H - min * MIN).getUTCDate() === day && !(Math.abs(t - now) >= Math.abs(best - now))) best = t; }
  return best;
}
export function parseTaf(raw: string, now: number): Part[] | null {
  const T = raw.replace(/=.*$/s, '').split(/\s+/), i0 = T.findIndex((s) => /^\d{4}\/\d{4}$/.test(s));
  if (i0 < 0) return null;
  const span = (s: string): [number, number] => [at(now, +s.slice(0, 2), +s.slice(2, 4)), at(now, +s.slice(5, 7), +s.slice(7, 9))];
  const [from, to] = span(T[i0]), part = (a: number, b: number, spell = false, becomes: number | null = null): Part => ({ from: a, to: b, spell, becomes, wind: null, vis: null, cl: null, wx: null });
  const out = [part(from, to)];
  for (let i = i0 + 1; i < T.length; i++) {
    const s = T[i], cur = out[out.length - 1], fm = /^FM(\d\d)(\d\d)(\d\d)$/.exec(s);
    if (fm) { out.push({ ...part(at(now, +fm[1], +fm[2], +fm[3]), to), becomes: at(now, +fm[1], +fm[2], +fm[3]), cl: [], wx: [] }); continue; }
    if (/^(BECMG|TEMPO|PROB\d\d)$/.test(s)) {
      let j = i; while (/^(BECMG|TEMPO|PROB\d\d)$/.test(T[j] ?? '')) j++;
      if (!/^\d{4}\/\d{4}$/.test(T[j] ?? '')) return null;
      const [a, b] = span(T[j]); out.push(s === 'BECMG' ? part(a, to, false, b) : part(a, b, true)); i = j; continue;
    }
    const w = windOf(s), c = CLOUD.exec(s);
    if (w) cur.wind = w;
    else if (s === 'CAVOK') { cur.vis = 10_000; cur.cl = []; cur.wx = []; }
    else if (/^\d{4}$/.test(s)) cur.vis = s === '9999' ? 10_000 : Number(s);
    else if (c) (cur.cl ??= []).push([c[1], Math.round(Number(c[2]) * 100 * FT)]);
    else if (/^(NSC|SKC|NCD|CLR)$/.test(s)) cur.cl = [];
    else if (s === 'NSW') cur.wx = [];
    else if (s.length >= 2 && WX.test(s)) (cur.wx ??= []).push(s);
  }
  return out;
}
/** The worst the airport expects in one hour: lowest visibility and cloud, strongest wind. */
export interface TafHour { t: number; s: number; vis: number | null; base: number | null; wx: string[] }
export function tafHours(raw: string, now: number, hours: number): TafHour[] {
  const P = parseTaf(raw, now), out: TafHour[] = [];
  if (!P) return out;
  for (let i = 0, t = Math.ceil(now / H) * H; i < hours; i++, t += H) {
    if (t < P[0].from || t >= P[0].to) continue;
    let b = { wind: P[0].wind, vis: P[0].vis, cl: P[0].cl ?? [], wx: P[0].wx ?? [] };
    const merge = (p: Part) => ({ wind: p.wind ?? b.wind, vis: p.vis ?? b.vis, cl: p.cl ?? b.cl, wx: p.wx ?? b.wx });
    for (const p of P.slice(1)) if (!p.spell && p.becomes != null && t >= p.becomes) b = merge(p);
    const all = [b, ...P.filter((p) => p.spell && t >= p.from && t < p.to).map(merge)], V = all.map((w) => w.vis).filter((v): v is number => v != null);
    const C = all.flatMap((w) => w.cl.filter((c) => /BKN|OVC|VV/.test(c[0])).map((c) => c[1]));
    out.push({ t, s: Math.max(0, ...all.map((w) => w.wind?.g ?? w.wind?.ff ?? 0)), vis: V.length ? Math.min(...V) : null, base: C.length ? Math.min(...C) : null, wx: all.flatMap((w) => w.wx) });
  }
  return out;
}
