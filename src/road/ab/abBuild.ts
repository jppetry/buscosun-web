/**
 * Autobahn page — producer side (`scripts/road/road-traffic.mjs`): builds the net file from the corridors and segments of
 * `road/v1/static/`, and turns the messages of Die Autobahn GmbH (`verkehr.autobahn.de/o/autobahn`) into short entries on that net.
 * Never loaded by the browser. Rules: a message that lies more than 2.5 km off every corridor of its motorway is dropped and
 * counted; the direction comes from the order of its points; times are Berlin times.
 */
import { AB_REPO_DIR, lineKm, type AbCorridor, type AbKind, type AbMsg, type AbNet, type AbService, type LonLat } from './abNet';

export { AB_REPO_DIR };

const KX = 111.32 * Math.cos((51 * Math.PI) / 180), KY = 111.2;
const xy = (p: readonly number[]): [number, number] => [p[0] * KX, p[1] * KY];
const r1 = (x: number) => Math.round(x * 10) / 10;
/** "A 8" / "A8" → "A8". */
const norm = (s: string) => s.replace(/\s/g, '').toUpperCase();

export interface AbCorridorIn { id: string; road: string; from: string | null; to: string | null; lengthKm: number; line: LonLat[]; stations: Array<{ id: string; km: number }>; unbuilt?: Array<[number, number]> }
export interface AbSegmentIn { id: string; corridor: string; from: string; to: string; kmFrom: number; kmTo: number; f: { forest?: number | null; h?: number[] | null } }

type Dense = Array<[number, number, number]>;
/** Points every ≤ 250 m: x, y, km. */
function dense(c: AbCorridor): Dense {
  const P = c.line.map(xy), out: Dense = [];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], n = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
    for (let t = 0; t < n; t++) out.push([a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n, c.km[i - 1] + ((c.km[i] - c.km[i - 1]) * t) / n]);
  }
  out.push([...P[P.length - 1], c.km[c.km.length - 1]]);
  return out;
}

export interface AbIndex { net: AbNet; dense: Dense[]; byRoad: Map<string, number[]> }

export function buildAbNet(corridors: readonly AbCorridorIn[], segments: readonly AbSegmentIn[], made: string): AbIndex {
  // OSM writes two names of one junction as "A;B": the first is enough.
  const name = (n: string) => n.split(';')[0].trim();
  const c: AbCorridor[] = corridors.map((q) => {
    const line = q.line.map((p): LonLat => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]);
    const sg = segments.filter((s) => s.corridor === q.id).sort((a, b) => a.kmFrom - b.kmFrom);
    const j: Array<[number, string]> = [];
    for (const s of sg) for (const [k, n] of [[s.kmFrom, s.from], [s.kmTo, s.to]] as Array<[number, string]>) if (n && (!j.length || Math.abs(j[j.length - 1][0] - k) > 0.3)) j.push([k, name(n)]);
    return {
      id: q.id, road: q.road, len: q.lengthKm, from: name(q.from ?? j[0]?.[1] ?? q.road), to: name(q.to ?? j[j.length - 1]?.[1] ?? q.road),
      line, km: lineKm(line, q.lengthKm), j,
      seg: sg.map((s): AbCorridor['seg'][number] => [s.kmFrom, s.kmTo, Math.round((s.f.forest ?? 0) * 100), Math.round(s.f.h?.[0] ?? 0), s.id]),
      st: q.stations.filter((s) => Number.isFinite(s.km)).map((s): [string, number] => [s.id, s.km]),
      ...(q.unbuilt?.length ? { ub: q.unbuilt } : {}),
    };
  });
  const D = c.map(dense), grid = new Map<string, Array<[number, number, number, number]>>(), cell = (x: number, y: number) => `${Math.floor(x / 3)},${Math.floor(y / 3)}`;
  D.forEach((d, i) => { for (const [x, y, k] of d) { const g = cell(x, y); const a = grid.get(g); if (a) a.push([i, x, y, k]); else grid.set(g, [[i, x, y, k]]); } });
  // Two corridors meet where they come within 600 m, a corridor end reaches 3 km; one link per 8 km of a pair.
  const links = new Map<string, [number, number, number, number, number]>();
  D.forEach((d, i) => d.forEach(([x, y, k], n) => {
    const reach = n === 0 || n === d.length - 1 ? 3 : 0.6;
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) for (const [m, u, v, k2] of grid.get(cell(x + gx * 3, y + gy * 3)) ?? []) {
      if (m === i) continue;
      const e = Math.hypot(u - x, v - y);
      if (e > reach) continue;
      const [a, ka, b, kb] = i < m ? [i, k, m, k2] : [m, k2, i, k], key = `${a},${b},${Math.round(ka / 8)}`, have = links.get(key);
      if (!have || e < have[4]) links.set(key, [a, ka, b, kb, e]);
    }
  }));
  const byRoad = new Map<string, number[]>();
  c.forEach((q, i) => { const r = norm(q.road); byRoad.set(r, [...(byRoad.get(r) ?? []), i]); });
  return { net: { schema: 1, product: 'road-tr-net', made, c, links: [...links.values()].map(([a, ka, b, kb, e]) => [a, r1(ka), b, r1(kb), Math.round(e * 100) / 100]) }, dense: D, byRoad };
}

// --- times ----------------------------------------------------------------------------------------

const BERLIN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Berlin wall time → ms. Two rounds settle the offset, also around the clock change. */
export function berlinMs(y: number, mo: number, d: number, h = 0, mi = 0): number {
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let ms = want;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(BERLIN.formatToParts(ms).map((x) => [x.type, +x.value]));
    ms += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return ms;
}
const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
/** How far ahead times are kept (h): latest departure of the page +12 h, plus the longest drive, plus reserve. */
export const AB_AHEAD_H = 48;

/** The times a message holds. `null` = all the time; `[]` = not within the next two days. */
export function abTimes(lines: readonly string[], nowMs: number): Array<[number, number]> | null {
  const all: Array<[number, number]> = [], end = nowMs + AB_AHEAD_H * 3_600_000;
  let any = false, from: number | null = null, to: number | null = null;
  const D = (m: RegExpExecArray, i: number, h = 0, mi = 0) => berlinMs(2000 + +m[i + 2], +m[i + 1], +m[i], h, mi);
  for (const x of lines) {
    let m = /^Beginn: (\d\d)\.(\d\d)\.(\d\d) um (\d\d):(\d\d)/.exec(x);
    if (m) { from = D(m, 1, +m[4], +m[5]); continue; }
    m = /^Ende: (\d\d)\.(\d\d)\.(\d\d) um (\d\d):(\d\d)/.exec(x);
    if (m) { to = D(m, 1, +m[4], +m[5]); continue; }
    m = /^(\d\d)\.(\d\d)\.(\d\d) von (\d\d):(\d\d) bis (\d\d):(\d\d) Uhr/.exec(x);
    if (m) { any = true; const a = D(m, 1, +m[4], +m[5]); let b = D(m, 1, +m[6], +m[7]); if (b <= a) b += 86_400_000; all.push([a, b]); continue; }
    m = /^(\d\d)\.(\d\d)\.(\d\d) (\d\d):(\d\d) bis zum (\d\d)\.(\d\d)\.(\d\d) (\d\d):(\d\d) Uhr/.exec(x);
    if (m) { any = true; all.push([D(m, 1, +m[4], +m[5]), D(m, 6, +m[9], +m[10])]); continue; }
    m = /^Jeden (.+?) zwischen dem (\d\d)\.(\d\d)\.(\d\d) und dem (\d\d)\.(\d\d)\.(\d\d) von (\d\d):(\d\d) bis (\d\d):(\d\d) Uhr/.exec(x);
    if (m) {
      any = true;
      const every = /\bTag\b/.test(m[1]), last = D(m, 5, 23, 59);
      for (let t = Math.max(D(m, 2), berlinDay(nowMs - 86_400_000)); t <= Math.min(last, end); t = berlinDay(t + 26 * 3_600_000)) {
        const p = Object.fromEntries(BERLIN.formatToParts(t).map((q) => [q.type, +q.value]));
        if (!every && !m[1].includes(DAYS[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()])) continue;
        const a = berlinMs(p.year, p.month, p.day, +m[8], +m[9]); let b = berlinMs(p.year, p.month, p.day, +m[10], +m[11]); if (b <= a) b += 86_400_000;
        all.push([a, b]);
      }
    }
  }
  if (!any) {
    if (from == null && to == null) return null;
    if ((from == null || from <= nowMs) && (to == null || to >= end)) return null;
    all.push([from ?? nowMs, to ?? end]);
  }
  return all.filter(([a, b]) => b > nowMs && a < end && b > a).sort((a, b) => a[0] - b[0]);
}
/** Midnight (Berlin) of the day an instant lies in. */
function berlinDay(ms: number): number {
  const p = Object.fromEntries(BERLIN.formatToParts(ms).map((q) => [q.type, +q.value]));
  return berlinMs(p.year, p.month, p.day);
}

// --- messages -------------------------------------------------------------------------------------

export interface AbRaw {
  identifier: string; display_type: string; title?: string; subtitle?: string; description?: string[];
  geometry?: { type: string; coordinates: unknown }; abnormalTrafficType?: string; delayTimeValue?: string | number; startTimestamp?: string;
}
const LOAD = 'lkw' as const;

function kindOf(s: AbService, w: AbRaw, ev: string[], text: string): AbKind {
  if (s === 'roadworks') return w.display_type === 'ROADWORKS' ? 'bau' : 'tag';
  const ramp = /Auffahrt auf|Abfahrt von/.test(text);
  if (s === 'closure') return w.display_type === 'CLOSURE' ? (ramp ? 'as' : 'zu') : w.display_type === 'CLOSURE_ENTRY_EXIT' ? 'as' : LOAD;
  if (w.abnormalTrafficType === 'QUEUING_TRAFFIC' || w.abnormalTrafficType === 'STATIONARY_TRAFFIC' || Number(w.delayTimeValue) > 0) return 'stau';
  if (w.display_type === 'CLOSURE') return ramp ? 'as' : 'zu';
  return ev.some((e) => /Unfall/.test(e)) ? 'unfall' : 'hin';
}

/** One raw message on the net; a string says why it was left out. */
export function mapAbMessage(ix: AbIndex, road: string, service: AbService, w: AbRaw, nowMs: number): AbMsg | string {
  const lines = (w.description ?? []).map((x) => String(x).trim()), text = lines.join('\n');
  const g = w.geometry, co = (g?.type === 'Point' ? [g.coordinates] : g?.type === 'LineString' ? g.coordinates : g?.type === 'MultiLineString' ? (g.coordinates as unknown[]).flat() : []) as LonLat[];
  if (!co.length || !co.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]))) return 'geometry';
  const all = lines.filter((x) => x.startsWith('- ')).map((x) => x.slice(2).trim()), ev = all.filter((e) => !/Reisezeit/.test(e));
  if (ev.some((e) => /Notruf/.test(e))) return 'emergency-phone';
  const t = abTimes(lines, nowMs);
  if (t && !t.length) return 'later';
  const proj = (p: LonLat, only?: number): [number, number, number] | null => {
    const [x, y] = xy(p); let b: [number, number, number] | null = null;
    for (const i of only == null ? ix.byRoad.get(norm(road)) ?? [] : [only]) for (const [u, v, k] of ix.dense[i]) { const e = Math.hypot(u - x, v - y); if (!b || e < b[0]) b = [e, i, k]; }
    return b;
  };
  const a = proj(co[0]);
  if (!a) return 'road';
  if (a[0] > 2.5) return 'off-net';
  let b = proj(co[co.length - 1], a[1]);
  if (!b || b[0] > 2.5) b = a;
  const title = (w.title ?? '').trim(), n = (title.includes('|') ? title.slice(title.lastIndexOf('|') + 1).trim() : (w.subtitle ?? '').trim() || title).slice(0, 80);
  const kind = kindOf(service, w, ev, text), delay = Math.round(Number(w.delayTimeValue)), endDay = /^Ende: (\d\d)\.(\d\d)\.(\d\d)/m.exec(text), width = /Durchfahrtsbreite: ([\d.]+)/.exec(text), since = Date.parse(w.startTimestamp ?? '');
  return {
    k: kind, c: ix.net.c[a[1]].id, a: r1(Math.min(a[2], b[2])), b: r1(Math.max(a[2], b[2])), d: Math.abs(b[2] - a[2]) < 0.12 ? 0 : b[2] > a[2] ? 1 : -1, n,
    ...(delay > 0 ? { m: delay } : {}), ...(ev.length ? { e: ev.slice(0, 4).map((x) => x.slice(0, 80)) } : {}),
    ...(service === 'warning' && Number.isFinite(since) ? { s: since } : {}),
    ...(endDay ? { u: `${endDay[1]}.${endDay[2]}.20${endDay[3]}` } : {}), ...(width ? { w: +width[1] } : {}), ...(t ? { t } : {}),
  };
}

/** All messages, each identifier once, and why others were left out. */
export function mapAbMessages(ix: AbIndex, raw: Readonly<Record<string, Partial<Record<AbService, AbRaw[]>>>>, nowMs: number): { msg: AbMsg[]; left: Record<string, number> } {
  const seen = new Set<string>(), msg: AbMsg[] = [], left: Record<string, number> = {};
  for (const [road, by] of Object.entries(raw)) for (const s of ['warning', 'closure', 'roadworks'] as const) for (const w of by[s] ?? []) {
    if (!w || seen.has(w.identifier)) continue;
    seen.add(w.identifier);
    const m = mapAbMessage(ix, road, s, w, nowMs);
    if (typeof m === 'string') left[m] = (left[m] ?? 0) + 1; else msg.push(m);
  }
  return { msg, left };
}
