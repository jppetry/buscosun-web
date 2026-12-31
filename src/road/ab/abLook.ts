/**
 * Autobahn page — the weather first: what a motorway is like at an hour (sign, headline, pins) and the five questions of a driver:
 * is it slippery, wet, windy, foggy, does the sun blind me. Levels come from the hazards per segment, states and numbers from the
 * road itself. Traffic never decides a colour here. Pure, tested by `verify:ab`.
 */
import { AB_CELL_KM, clamp, kmPoint, type AbNow } from './abNet';
import { abRow } from './abBigMap';
import { abSegWx, abVal, type AbModel, type AbMotorway, type AbSeg } from './abRoads';
import { AB_PATCH, type AbIcon } from './abSay';
import { sunHeight } from './abScene';
import { AB_HAZARDS, AB_NAMED, type AbHazard, type AbWx } from './abWeather';

const HR = 3_600_000;
/** From this level on a sign turns red; below it is amber. Low sun never does. */
const SEVERE: Readonly<Record<AbHazard, number>> = Object.freeze({ g: 2, s: 2, b: 2, n: 2, h: 2, w: 3, r: 3, l: 9 });
/** One word for the sign, and the start of a headline ("… auf 6 Autobahnen"). */
const SHORT: Readonly<Record<AbHazard, readonly [string, string]>> = Object.freeze({
  g: ['Glätte möglich', 'Glätte möglich'], s: ['Schnee', 'Schnee'], b: ['Gewitter', 'Gewitter'], n: ['Nebel möglich', 'Nebel möglich'], w: ['Seitenwind', 'Starker Seitenwind'],
  r: ['viel Wasser', 'Viel Wasser'], l: ['tiefe Sonne', 'Tiefe Sonne'], h: ['Hitze', 'Hitzeschäden möglich'],
});

export type AbTone = 'zu' | 'warn' | 'none' | '';
export interface AbLookZ { g: AbHazard; v: number; km: number; seg: AbSeg }
export interface AbLook {
  road: AbMotorway; tone: AbTone; word: string;
  /** Named hazards, the worst first; `seg` = where it is worst. */
  z: AbLookZ[];
  /** km of the road surface by state; `known` = were the hazards read at all? */
  wet: number; dry: number; white: number; none: number; known: boolean;
}

/** Hour of the hazard file for `h` hours from now. */
const leadOf = (M: AbModel, h: number): number => (M.hz ? clamp(Math.round((M.now + h * HR - M.hz.slotMs) / HR), 0, 6) : 0);

export function abLook(M: AbModel, now: AbNow | null, road: AbMotorway, h = 0): AbLook {
  const i = leadOf(M, h), by = new Map<AbHazard, AbLookZ>(), km = { wet: 0, dry: 0, white: 0, none: 0 };
  const add = (g: AbHazard, v: number, len: number, seg: AbSeg) => { const o = by.get(g); if (!o) by.set(g, { g, v, km: len, seg }); else { o.km += len; if (v > o.v) { o.v = v; o.seg = seg; } } };
  if (M.hz) for (const s of road.seg) {
    const z = M.hz.of(s.c.id)[s.i];
    if (z) for (const g of AB_HAZARDS) { const v = z[g]?.[i] ?? 0; if (v >= AB_NAMED[g]) add(g, v, s.b - s.a, s); }
  }
  // Ice and snow are asked one by one: a motorway with snow in the file can still have ice on another stretch.
  const told = new Set(by.keys());
  for (const { c } of road.cs) [...abRow(M, now, c, 'state', h)].forEach((l, n) => {
    const len = Math.min(AB_CELL_KM, c.len - n * AB_CELL_KM), g = l === 'i' ? 'g' : l === 's' ? 's' : null;
    km[g ? 'white' : l === 'w' || l === 'h' ? 'wet' : l === 'd' ? 'dry' : 'none'] += Math.max(0, len);
    // A measured surface the hazard file does not know of.
    if (g && !told.has(g)) { const k = n * AB_CELL_KM, seg = road.seg.find((s) => s.c === c && k >= s.a && k < s.b); if (seg) add(g, 1, len, seg); }
  });
  const z = [...by.values()].sort((a, b) => Number(b.v >= SEVERE[b.g]) - Number(a.v >= SEVERE[a.g]) || AB_HAZARDS.indexOf(a.g) - AB_HAZARDS.indexOf(b.g));
  const sum = km.wet + km.dry + km.white, known = !!M.hz;
  return {
    road, z, ...km, known,
    tone: z.length ? (z[0].v >= SEVERE[z[0].g] ? 'zu' : 'warn') : !sum ? 'none' : '',
    word: z.length ? SHORT[z[0].g][0] : !sum ? 'keine Daten' : km.wet > sum * 0.6 ? 'nass' : km.wet > sum * 0.1 ? 'teils nass' : 'trocken',
  };
}
/** The troubled ones first, then by number. */
export const abLooks = (M: AbModel, now: AbNow | null, h: number): AbLook[] => {
  const o = (l: AbLook) => (l.tone === 'zu' ? 0 : l.tone === 'warn' ? 1 : 2), nr = (l: AbLook) => Number(l.road.road.replace(/\D/g, '')) || 999;
  return M.roads.map((r) => abLook(M, now, r, h)).sort((a, b) => o(a) - o(b) || (o(a) < 2 ? AB_HAZARDS.indexOf(a.z[0].g) - AB_HAZARDS.indexOf(b.z[0].g) : 0) || nr(a) - nr(b));
};

/** What the signs can be narrowed down to: hazards that exist, wet roads, and last the traffic. */
export interface AbPick { id: AbHazard | 'wet' | 'jam'; icon: AbIcon; name: string; of: AbLook[] }
const PICK: Readonly<Record<AbHazard, string>> = Object.freeze({ g: 'Glätte', s: 'Schnee', b: 'Gewitter', n: 'Nebel', w: 'Wind', r: 'Viel Wasser', l: 'Tiefe Sonne', h: 'Hitze' });
export function abPicks(looks: readonly AbLook[], h: number): AbPick[] {
  const out: AbPick[] = AB_HAZARDS.map((g) => ({ id: g, icon: AB_PATCH[g][0], name: PICK[g], of: looks.filter((l) => l.z.some((q) => q.g === g)) }));
  out.push({ id: 'wet', icon: 'rain', name: 'Nass', of: looks.filter((l) => l.wet > (l.wet + l.dry + l.white) * 0.1) });
  if (!h) out.push({ id: 'jam', icon: 'stau', name: 'Verkehr', of: looks.filter((l) => l.road.traffic.tone === 'zu' || l.road.traffic.tone === 'warn') });
  return out.filter((p) => p.of.length);
}
const many = (n: number): string => (n === 1 ? 'einer Autobahn' : `${n} Autobahnen`);
/** Headline and second line of the start page. */
export function abHeadline(looks: readonly AbLook[]): { head: string; sub: string } {
  const n = AB_HAZARDS.map((g) => ({ g, of: looks.filter((l) => l.z.some((q) => q.g === g)) })).filter((x) => x.of.length);
  // Something severe anywhere leads, otherwise the usual order.
  const lead = n.find((x) => x.of.some((l) => l.z.some((q) => q.g === x.g && q.v >= SEVERE[x.g]))) ?? n[0], known = looks.some((l) => l.known);
  const sum = looks.reduce((a, l) => ({ wet: a.wet + l.wet, dry: a.dry + l.dry, white: a.white + l.white }), { wet: 0, dry: 0, white: 0 }), all = sum.wet + sum.dry + sum.white;
  const part = ([['trocken', sum.dry], ['nass', sum.wet], ['mit Schnee oder möglicher Glätte', sum.white]] as Array<[string, number]>).filter((x) => x[1] / (all || 1) >= 0.005).map(([w, v]) => `${Math.round((v / all) * 100)}\u00a0% ${w}`).join(', ');
  const road = all ? `Fahrbahnen: ${part}.` : 'Zu den Fahrbahnen liegen gerade keine Daten vor.';
  if (lead) return { head: `${SHORT[lead.g][1]} auf ${many(lead.of.length)}`, sub: road };
  return known ? { head: 'Kein auffälliges Wetter', sub: `${road} Das ist keine Entwarnung.` } : { head: 'Alle Autobahnen', sub: `Gefahren durch Wetter: keine Daten. ${road}` };
}
/** Headline of one motorway and what else there is to say about its weather. */
export function abRoadHead(l: AbLook): { head: string; more: string } {
  const km = (x: number) => `${Math.max(1, Math.round(x))}\u00a0km`, [a, ...rest] = l.z, sum = l.wet + l.dry + l.white;
  const wet = l.wet > l.dry ? `Nasse Fahrbahn auf ${km(l.wet)}` : l.wet >= 4 ? `Die Fahrbahn ist überwiegend trocken, ${km(l.wet)} sind nass` : 'Die Fahrbahn ist trocken';
  const also = rest.length ? `Dazu ${rest.map((q) => `${q.g === 'w' ? 'starker Seitenwind' : SHORT[q.g][0]} auf ${km(q.km)}`).join(', ')}.` : '';
  if (a) return { head: `${SHORT[a.g][1]} auf ${km(a.km)}`, more: [also, sum ? `${l.wet > l.dry ? `${km(l.wet)} sind nass` : wet}.` : ''].filter(Boolean).join(' ') };
  if (!sum) return { head: 'Keine Wetterdaten', more: 'Zur Fahrbahn liegen gerade keine Daten vor.' };
  return { head: l.wet > l.dry ? wet : l.wet >= 4 ? 'Überwiegend trocken' : 'Trockene Fahrbahn', more: [l.wet > l.dry || l.wet < 4 ? '' : `${km(l.wet)} sind nass.`, l.known ? '' : 'Gefahren durch Wetter: keine Daten.'].filter(Boolean).join(' ') };
}

// --- the five questions --------------------------------------------------------------------------

export type AbCheckId = 'ice' | 'wet' | 'wind' | 'sight' | 'sun';
export interface AbCheck { id: AbCheckId; name: string; icon: AbIcon; tone: AbTone; head: string; sub: string; /** level 0–3 now and in the next six hours, `null` = no data */ bars: Array<number | null>; seg: AbSeg | null }
/** A level holds in the driven direction: the sun only blinds one of the two. */
export const abGlare = (w: AbWx, back: boolean): number => (w.ld && w.ld !== (back ? -1 : 1) ? 0 : w.z.l ?? 0);

/** Slippery, wet, windy, foggy, blinding — over the given segments at hour `h`, with the course of the next six hours. */
export function abChecks(M: AbModel, segs: readonly AbSeg[], back: boolean, h = 0): AbCheck[] {
  const all = Array.from({ length: 7 }, (_, n) => segs.map((s) => abSegWx(M, s, n)));
  // Without the hazard file only something found counts: "nothing" would read like an all-clear.
  const found = (v: number): number | null => (M.hz || v ? v : null);
  const lv: Readonly<Record<AbCheckId, (w: AbWx) => number | null>> = {
    ice: (w) => found(Math.max(w.z.g ?? 0, w.z.s ?? 0, w.s === 'ice' || w.s === 'snow' ? 1 : 0)),
    wet: (w) => (w.s === 'none' ? null : (w.z.r ?? 0) >= 2 ? (w.z.r as number) : w.s === 'heavy' ? 2 : w.s === 'dry' ? 0 : 1),
    wind: (w) => found(w.z.w ?? 0), sight: (w) => found(w.z.n ?? 0), sun: (w) => (M.hz?.fc ? abGlare(w, back) : null),
  };
  const bars = (id: AbCheckId) => all.map((ws) => ws.reduce<number | null>((a, w) => { const v = lv[id](w); return v == null ? a : Math.max(a ?? 0, v); }, null));
  const W = all[h];
  /** Largest value of `f` and the segment it belongs to. */
  const top = (f: (w: AbWx) => number | null) => W.reduce<{ v: number; i: number } | null>((b, w, i) => { const v = f(w); return v != null && (!b || v > b.v) ? { v, i } : b; }, null);
  const make = (id: AbCheckId, name: string, icon: AbIcon, warn: number, bad: number, say: (l: number) => [string, string], where: { i: number } | null): AbCheck => {
    const b = bars(id), l = b[h], worst = l ? W.findIndex((w) => lv[id](w) === l) : where?.i ?? -1;
    const [word, sub] = say(l ?? 0), known = l != null, head = known ? word : sub && id !== 'sun' ? 'nicht bewertet' : 'keine Daten';
    return { id, name, icon, head, sub: known || id !== 'sun' ? sub : '', bars: b, tone: l == null ? 'none' : l >= bad ? 'zu' : l >= warn ? 'warn' : '', seg: segs[worst] ?? null };
  };
  const cold = top((w) => (w.rs == null ? null : -w.rs)), rain = top((w) => w.rr), gust = top((w) => w.fx), blur = top((w) => (w.vs == null ? null : -w.vs));
  const pts = h ? [] : segs.flatMap((s, i) => s.st.map((p) => ({ p, i }))), most = (f: (p: AbSeg['st'][number]) => number | null) => pts.reduce<{ v: number; i: number } | null>((b, { p, i }) => { const v = f(p); return v != null && (!b || v > b.v) ? { v, i } : b; }, null);
  // Measured now; the computed gust where nothing measures it, or where the level comes from a stronger one.
  const blown = most((p) => (p.wg == null ? null : p.wg * 3.6)), wind = !blown || (gust && gust.v > blown.v && W.some((w) => (w.z.w ?? 0) > 0)) ? gust : blown, film = most((p) => p.wf);
  const wetKm = segs.reduce((a, s, i) => a + ((lv.wet(W[i]) ?? 0) > 0 ? s.b - s.a : 0), 0), one = segs.length === 1;
  const snow = W.some((w) => w.s === 'snow' || (w.z.s ?? 0) > 0), slip = W.some((w) => w.s === 'ice' || (w.z.g ?? 0) > 0);
  const mid = segs[Math.floor(segs.length / 2)], el = mid ? sunHeight(M.now + h * HR, kmPoint(mid.c, (mid.a + mid.b) / 2)) : 0, sun = bars('sun'), next = sun.findIndex((v, n) => n > h && !!v), clock = (n: number) => HOUR.format((Math.round(M.now / HR) + n) * HR);
  const dist = (km: number) => (km >= 9.9 ? 'über 10 km' : km < 0.985 ? `${Math.round(km * 100) * 10} m` : `${abVal(km)} km`);
  return [
    make('ice', 'Glätte', snow && !slip ? 'snow' : 'ice', 1, 2, (l) => [l ? (slip ? 'möglich' : 'Schnee') : 'keine Anzeichen', cold ? `Fahrbahn${one ? '' : ' ab'} ${abVal(-cold.v)} °C` : ''], cold),
    make('wet', 'Nässe', 'rain', 2, 3, (l) => [l >= 2 ? 'viel Wasser' : l ? (one ? 'nass' : `nass auf ${Math.round(wetKm)} km`) : 'trocken', film && film.v >= 0.1 ? `Wasserfilm${one ? '' : ' bis'} ${abVal(film.v)} mm` : rain && rain.v >= 0.05 ? `Regen${one ? '' : ' bis'} ${abVal(rain.v)} mm/h` : rain ? 'kein Regen' : ''], film ?? rain),
    make('wind', 'Wind', 'wind', 2, 3, (l) => [['ruhig', 'spürbar', 'starker Seitenwind', 'Sturmböen'][l], wind ? `Böen${one ? '' : ' bis'} ${Math.round(wind.v)} km/h` : ''], wind),
    make('sight', 'Sicht', 'fog', 1, 2, (l) => [l ? 'Nebel möglich' : !blur ? 'kein Nebel erkannt' : -blur.v < 1 ? 'schlecht' : -blur.v < 4 ? 'eingeschränkt' : 'gut', blur ? `${one || -blur.v >= 9.9 ? '' : 'ab '}${dist(-blur.v)}` : ''], blur),
    make('sun', 'Sonne', 'sun', 1, 9, (l) => [l ? 'kann blenden' : next > 0 ? `kann ab ${clock(next)} blenden` : 'blendet nicht', l ? (l > 1 ? 'dazu nasse Fahrbahn' : 'steht tief vor dir') : el < 0 ? 'es ist dunkel' : el > 15 ? 'steht hoch' : 'Wolken oder andere Richtung'], null),
  ];
}
const HOUR = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', timeZone: 'Europe/Berlin' });
