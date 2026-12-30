/**
 * Autobahn page (audit/autobahn-neu.md) — the motorway net and the messages of Die Autobahn GmbH as the browser reads them from
 * `road/tr/v1/` (built by `scripts/road/road-traffic.mjs`): file shapes, client checks, and the way from A to B along the
 * motorways. Dependency-free; the producer shares the types and `kmPoint`.
 */

export const AB_VERSION = 'v1';
export const AB_REPO_DIR = `road/tr/${AB_VERSION}`;
export const AB_NET_PATH = 'net.json';
export const AB_LATEST_PATH = 'latest.json';
export const AB_NOW_PATH = 'now.json';

export type LonLat = [number, number];

/** One corridor of the net. `line`/`km` run in corridor direction (even numbers west → east, odd ones north → south). */
export interface AbCorridor {
  id: string;
  road: string;
  len: number;
  from: string;
  to: string;
  line: LonLat[];
  /** Kilometre of every line point — not in the file, computed on reading (`lineKm`). */
  km: number[];
  /** Junctions: [km, name]. */
  j: Array<[number, string]>;
  /** Segments: [km from, km to, forest %, height m, segment id]. */
  seg: Array<[number, number, number, number, string]>;
  /** Road-weather stations: [id, km]. */
  st: Array<[string, number]>;
  /** Kilometre ranges without a carriageway (not built): no way leads over them. */
  ub?: Array<[number, number]>;
}
export interface AbNet {
  schema: 1;
  product: 'road-tr-net';
  made: string;
  c: AbCorridor[];
  /** Where two corridors meet: [index, km, index, km, distance km]. */
  links: Array<[number, number, number, number, number]>;
  /** Outline of Germany for the overview map. */
  de?: LonLat[][];
}

/** zu closed · as ramp closed · lkw load limit · bau long roadworks · tag day roadworks · stau jam · unfall accident · hin obstruction */
export type AbKind = 'zu' | 'as' | 'lkw' | 'bau' | 'tag' | 'stau' | 'unfall' | 'hin';
export const AB_KINDS: readonly AbKind[] = ['zu', 'as', 'lkw', 'bau', 'tag', 'stau', 'unfall', 'hin'];

export interface AbMsg {
  k: AbKind;
  /** Corridor id, km from/to (from ≤ to), direction (1 with the corridor, −1 against it, 0 unknown or both). */
  c: string;
  a: number;
  b: number;
  d: -1 | 0 | 1;
  /** Name of the stretch as the operator writes it. */
  n: string;
  /** Delay in minutes. */
  m?: number;
  /** Event lines ("Unfall", "liegengebliebener Lkw"). */
  e?: string[];
  /** Reported since (ms), jams and obstructions only. */
  s?: number;
  /** Planned end, "30.06.2027". */
  u?: string;
  /** Remaining width in metres. */
  w?: number;
  /** Times it holds, [from, to] in ms, within the next two days; absent = all the time. */
  t?: Array<[number, number]>;
}

/** The three services of the operator and how old each may get before the page says "keine Daten" (ms). */
export const AB_SERVICES = ['warning', 'closure', 'roadworks'] as const;
export type AbService = (typeof AB_SERVICES)[number];
export const AB_DEAD_MS: Readonly<Record<AbService, number>> = Object.freeze({ warning: 30 * 60_000, closure: 6 * 3_600_000, roadworks: 24 * 3_600_000 });

export interface AbLatest {
  schema: 1;
  product: 'road-tr';
  /** Written at (ms). */
  at: number;
  /** Last complete reading of each service (ms), `null` = never complete. */
  src: Record<AbService, number | null>;
  /** Kill switch of the producer: no messages, the page says "keine Daten". */
  killed: boolean;
  source: string;
  /** Motorways whose messages could not be read ("A8"). */
  gap?: string[];
  msg: AbMsg[];
}

/** Road state of the whole net for the overview map: one letter per 4-km cell. */
export interface AbNow {
  schema: 1;
  product: 'road-tr-now';
  /** Measured slot the letters belong to (ms). */
  slotMs: number;
  c: Record<string, string>;
  /** The next hours and the other views, since 30.12.2026: written at `at` (ms); per corridor four rows (road, temperature, sight,
   *  gusts), each with the cells of hour 0, then of hour 1 … up to +6 (`AB_MORE_H`). Absent in older files. */
  at?: number;
  x?: Record<string, [string, string, string, string]>;
}
/** Last forecast hour of the overview map. */
export const AB_MORE_H = 6;
export const AB_CELL_KM = 4;
/** Older than this ⇒ the overview shows no road states. */
export const AB_NOW_DEAD_MS = 3 * 3_600_000;

const obj = (j: unknown): Record<string, unknown> | null => (j && typeof j === 'object' ? (j as Record<string, unknown>) : null);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Kilometre of every line point, scaled to the corridor's length. */
export function lineKm(line: readonly LonLat[], len: number): number[] {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + kmApart(line[i - 1], line[i]));
  const f = len / (cum[cum.length - 1] || 1);
  return cum.map((x) => Math.round(x * f * 100) / 100);
}

export function parseAbNet(j: unknown): AbNet | null {
  const o = obj(j);
  if (!o || o.schema !== 1 || o.product !== 'road-tr-net' || !Array.isArray(o.c) || !Array.isArray(o.links)) return null;
  const ok = (o.c as AbCorridor[]).every((c) => typeof c?.id === 'string' && typeof c.road === 'string' && num(c.len) && Array.isArray(c.line) && c.line.length > 1
    && Array.isArray(c.j) && Array.isArray(c.seg) && Array.isArray(c.st));
  const n = (o.c as unknown[]).length;
  if (!ok || !(o.links as number[][]).every((l) => l.length === 5 && l.every(num) && l[0] < n && l[2] < n)) return null;
  const net = o as unknown as AbNet;
  return { ...net, c: net.c.map((c) => ({ ...c, km: lineKm(c.line, c.len) })) };
}

export function abMsgOk(m: unknown): m is AbMsg {
  const o = obj(m);
  return !!o && AB_KINDS.includes(o.k as AbKind) && typeof o.c === 'string' && num(o.a) && num(o.b) && o.a <= o.b && (o.d === 0 || o.d === 1 || o.d === -1) && typeof o.n === 'string'
    && (o.t === undefined || (Array.isArray(o.t) && o.t.every((w) => Array.isArray(w) && num(w[0]) && num(w[1]))));
}
/** Broken single messages are dropped, a broken file is refused. */
export function parseAbLatest(j: unknown): AbLatest | null {
  const o = obj(j);
  const src = obj(o?.src);
  if (!o || o.schema !== 1 || o.product !== 'road-tr' || !num(o.at) || !src || !Array.isArray(o.msg)) return null;
  return { ...(o as unknown as AbLatest), killed: o.killed === true, msg: (o.msg as unknown[]).filter(abMsgOk) };
}
export function parseAbNow(j: unknown): AbNow | null {
  const o = obj(j);
  const c = obj(o?.c);
  return o && o.schema === 1 && o.product === 'road-tr-now' && num(o.slotMs) && c && Object.values(c).every((s) => typeof s === 'string') ? nowMore(o as unknown as AbNow) : null;
}
/** Rows that do not fit their corridor are left out as a whole: the map then shows the present state only. */
function nowMore(o: AbNow): AbNow {
  const { at, x, ...base } = o;
  const ok = num(at) && obj(x) && Object.entries(x as object).every(([id, r]) => Array.isArray(r) && r.length === 4 && r.every((s) => typeof s === 'string' && s.length === (o.c[id]?.length ?? -1) * (AB_MORE_H + 1)));
  return ok ? o : base;
}

/** The operator reports a queue once as a whole and once more in parts: a part inside a longer one does not count twice. */
export function abOnce(msg: readonly AbMsg[]): AbMsg[] {
  const jams = msg.filter((m) => m.k === 'stau');
  return msg.filter((m) => m.k !== 'stau' || !jams.some((o) => o !== m && o.c === m.c && o.d === m.d && o.a <= m.a && o.b >= m.b && (o.m ?? 0) >= (m.m ?? 0) && (o.a < m.a || o.b > m.b)));
}

/** Can the messages of a service be shown? Too old, never read or switched off = "keine Daten", never "frei". */
export function abServiceOk(f: AbLatest | null, s: AbService, nowMs: number): boolean {
  const t = f && !f.killed ? f.src[s] : null;
  return t != null && nowMs - t <= AB_DEAD_MS[s];
}
export const AB_SERVICE_OF: Readonly<Record<AbKind, AbService>> = Object.freeze({ zu: 'closure', as: 'closure', lkw: 'closure', bau: 'roadworks', tag: 'roadworks', stau: 'warning', unfall: 'warning', hin: 'warning' });

// --- geometry ------------------------------------------------------------------------------------

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
/** Fast distance in km, good enough within Germany. */
export const kmApart = (a: LonLat, b: LonLat): number => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos(((a[1] + b[1]) * Math.PI) / 360), (a[1] - b[1]) * 111.2);

/** The place at a kilometre of the corridor. */
export function kmPoint(c: Pick<AbCorridor, 'line' | 'km'>, k: number): LonLat {
  const K = c.km;
  let lo = 1, hi = K.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (K[m] < k) lo = m + 1; else hi = m; }
  const a = c.line[lo - 1], b = c.line[lo], f = clamp((k - K[lo - 1]) / (K[lo] - K[lo - 1] || 1), 0, 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

// --- the way from A to B -------------------------------------------------------------------------

/** Start or goal: a town (`p`) or a junction (`c` + `k`). */
export interface AbPlace { n: string; p?: LonLat; c?: string; k?: number }
/** One stretch of the way: corridor index, direction, km from/to, and where it starts on the way (`r`). */
export interface AbLeg { c: number; dir: 1 | -1; a: number; b: number; r: number }

interface Graph { nodes: Array<{ c: number; k: number; p: LonLat }>; idx: number[][]; edges: Array<Array<[number, number]>>; byId: Map<string, number> }
const graphs = new WeakMap<AbNet, Graph>();

function graphOf(net: AbNet): Graph {
  const have = graphs.get(net);
  if (have) return have;
  const g: Graph = { nodes: [], idx: net.c.map(() => []), edges: [], byId: new Map(net.c.map((c, i) => [c.id, i])) };
  net.c.forEach((c, ci) => {
    const at = new Set<number>([0, c.len, ...c.j.map((j) => j[0]), ...(c.ub ?? []).flat()]);
    for (const l of net.links) { if (l[0] === ci) at.add(l[1]); if (l[2] === ci) at.add(l[3]); }
    for (const k of [...at].sort((a, b) => a - b)) { g.idx[ci].push(g.nodes.length); g.nodes.push({ c: ci, k, p: kmPoint(c, k) }); g.edges.push([]); }
    for (let i = 1; i < g.idx[ci].length; i++) {
      const a = g.idx[ci][i - 1], b = g.idx[ci][i], w = g.nodes[b].k - g.nodes[a].k, mid = (g.nodes[b].k + g.nodes[a].k) / 2;
      if ((c.ub ?? []).some(([x, y]) => mid > x && mid < y)) continue;
      g.edges[a].push([b, w]); g.edges[b].push([a, w]);
    }
  });
  for (const l of net.links) {
    // Changing the motorway costs a little more than its metres, so a way does not hop between parallel roads.
    const a = nodeAt(g, l[0], l[1]), b = nodeAt(g, l[2], l[3]), w = 3 + l[4] * 2;
    g.edges[a].push([b, w]); g.edges[b].push([a, w]);
  }
  graphs.set(net, g);
  return g;
}
const nodeAt = (g: Graph, c: number, k: number): number => g.idx[c].reduce((m, i) => (Math.abs(g.nodes[i].k - k) < Math.abs(g.nodes[m].k - k) ? i : m), g.idx[c][0]);
/** A town may be reached from any motorway within this distance (km). */
const REACH_KM = 22;
function endsOf(g: Graph, p: AbPlace): Array<[number, number]> {
  if (p.c != null) { const c = g.byId.get(p.c); return c == null ? [] : [[nodeAt(g, c, p.k ?? 0), 0]]; }
  if (!p.p) return [];
  const at = p.p;
  return g.nodes.map((n, i): [number, number] => [i, kmApart(n.p, at) * 2]).filter((x) => x[1] < REACH_KM * 2).sort((a, b) => a[1] - b[1]).slice(0, 40);
}

/** Shortest way along the motorways; `null` when there is none. */
export function abRoute(net: AbNet, A: AbPlace, B: AbPlace): AbLeg[] | null {
  const g = graphOf(net), n = g.nodes.length;
  const dist = new Float64Array(n).fill(1e9), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const goal = new Map(endsOf(g, B)), open: number[] = [];
  for (const [i, w] of endsOf(g, A)) { dist[i] = w; open.push(i); }
  let best = 1e9, end = -1;
  while (open.length) {
    let m = 0;
    for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[m]]) m = i;
    const u = open.splice(m, 1)[0];
    if (done[u]) continue;
    done[u] = 1;
    if (dist[u] >= best) break;
    const add = goal.get(u);
    if (add != null && dist[u] + add < best) { best = dist[u] + add; end = u; }
    for (const [v, w] of g.edges[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; open.push(v); }
  }
  if (end < 0) return null;
  const path: number[] = [];
  for (let u = end; u >= 0; u = prev[u]) path.unshift(u);
  const legs: AbLeg[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = g.nodes[path[i - 1]], b = g.nodes[path[i]];
    if (a.c !== b.c || a.k === b.k) continue;
    const dir = b.k > a.k ? 1 : -1, l = legs[legs.length - 1];
    if (l && l.c === a.c && l.dir === dir && l.b === a.k) l.b = b.k; else legs.push({ c: a.c, dir, a: a.k, b: b.k, r: 0 });
  }
  const out = legs.filter((l) => Math.abs(l.b - l.a) > 0.4);
  let r = 0;
  for (const l of out) { l.r = r; r += Math.abs(l.b - l.a); }
  return out.length ? out : null;
}
export const abRouteKm = (legs: readonly AbLeg[]): number => legs.reduce((s, l) => s + Math.abs(l.b - l.a), 0);

/** "Autobahnkreuz München-Ost" → "München-Ost". */
export const abShort = (n: string): string => n.replace(/^(Autobahn)?(kreuz|dreieck) /i, '').replace(/ Autobahn$/, '');
/** "A8" → "A 8". */
export const abRoad = (r: string): string => r.replace(/^([AB])/, '$1 ');
