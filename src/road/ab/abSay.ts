/**
 * Autobahn page — everything it says in words. The weather of the road leads, the traffic follows. Rules: "Frei" only when jams AND closures were read; a service without data is
 * named, never taken for "nothing there"; "möglich" for every hazard that is computed. Tested by `verify:ab`.
 */
import { abRoad, abShort } from './abNet';
import { AB_SPEED, abAcute, abBetween, abCost, abIsLive, type AbDay, type AbEvent, type AbTrip } from './abTrip';
import type { AbHazard, AbRoadState } from './abWeather';

export type AbIcon = 'zu' | 'stau' | 'unfall' | 'hin' | 'bau' | 'as' | 'rain' | 'snow' | 'ice' | 'fog' | 'wind' | 'storm' | 'sun' | 'heat' | 'ok' | 'none';

const HM = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
export const abTime = (ms: number): string => HM.format(ms);
export const abNum = (x: number, d = 0): string => x.toFixed(d).replace('.', ',').replace('-', '−');
export function abDur(h: number): string {
  const m = Math.round(h * 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
const up = (x: string): string => x[0].toUpperCase() + x.slice(1);
/** Numbers keep their unit, "A 8" stays in one piece. */
const tight = (x: string): string => x.replace(/(\d|\bA) (?=km|min|h\b|Uhr|%|\d)/g, '$1\u00a0');

/** What was read: jams and accidents, closures, roadworks; roads whose messages are missing. */
export interface AbKnown { live: boolean; closed: boolean; works: boolean; gap: string[] }

export const AB_PATCH: Readonly<Record<AbHazard, readonly [AbIcon, string]>> = Object.freeze({
  g: ['ice', 'Glätte möglich'], s: ['snow', 'Schnee auf der Fahrbahn'], r: ['rain', 'Viel Wasser, Gischt'], n: ['fog', 'Nebel möglich'], w: ['wind', 'Starker Seitenwind'], b: ['storm', 'Gewitter'],
  l: ['sun', 'Tiefe Sonne kann blenden'], h: ['heat', 'Hitzeschäden möglich'],
});
export const AB_WORD: Readonly<Record<AbRoadState, string>> = Object.freeze({ none: 'Keine Daten', dry: 'Trocken', wet: 'Nass', heavy: 'Sehr nass', snow: 'Schnee', ice: 'Glätte möglich' });

const list = (e: AbEvent): string[] => (e.e?.length ? [...e.e].reverse() : ['Behinderung gemeldet']);

export interface AbTraffic { icon: AbIcon; head: string; why: string }
/** `head`/`why` = the weather on the way in one word and one sentence, then the traffic. */
export interface AbAnswer extends AbTraffic { traffic: AbTraffic; sum: string }

export function abTraffic(t: AbTrip, d: AbDay, known: AbKnown): AbTraffic {
  const on = (e: AbEvent) => `${abRoad(t.net.c[e.ci].road)} ${abBetween(t, e.r0, e.r1)}`;
  const shut = d.ev.filter((e) => e.k === 'zu'), jam = d.ev.filter((e) => e.k === 'stau'), other = d.ev.filter((e) => (e.k === 'unfall' || e.k === 'hin') && abAcute(e, d.now)), min = jam.reduce((s, e) => s + (e.m ?? 0), 0);
  const gapKm = new Map<string, number>();
  for (const l of t.legs) { const r = t.net.c[l.c].road; if (known.gap.includes(r)) gapKm.set(r, (gapKm.get(r) ?? 0) + Math.abs(l.b - l.a)); }
  // A short piece without messages is named beside the answer, a long one is the answer.
  const gap = [...gapKm.keys()], long = [...gapKm.values()].reduce((s, x) => s + x, 0) > t.len * 0.1, aside = gap.length && !long ? ` Für die ${gap.map(abRoad).join(', ')} gibt es keine Meldungen.` : '';
  let icon: AbIcon, head: string, why: string;
  if (shut.length) { icon = 'zu'; head = 'Gesperrt'; why = `${on(shut[0])}${shut[0].u ? `, bis ${shut[0].u}` : ''}.`; }
  else if (jam.length) { icon = 'stau'; head = min ? `+${min} min Stau` : 'Stau'; why = `${on(jam[0])}.`; }
  else if (other.length) { icon = other[0].k as AbIcon; head = 'Es hakt'; why = `${list(other[0]).join(', ')}. ${on(other[0])}.`; }
  else if (!known.live && !known.closed) { icon = 'none'; head = 'Keine Daten'; why = 'Stau und Sperrungen: keine Daten.'; }
  else if (gap.length && long) { icon = 'none'; head = 'Lückenhaft'; why = `Für die ${gap.map(abRoad).join(', ')} fehlen die Meldungen. Sonst ist nichts gemeldet.`; }
  else if (d.dep) { icon = known.closed ? 'ok' : 'none'; head = known.closed ? 'Keine Sperrung' : 'Keine Daten'; why = known.closed ? 'Staus sind nur für jetzt bekannt.' : 'Sperrungen sind gerade nicht bekannt.'; }
  else if (!known.live) { icon = 'ok'; head = 'Keine Sperrung'; why = 'Stau und Unfälle: keine Daten.'; }
  else if (!known.closed) { icon = 'ok'; head = 'Kein Stau'; why = 'Sperrungen: keine Daten.'; }
  else { icon = 'ok'; head = 'Frei'; why = 'Kein Stau und keine Sperrung gemeldet.'; }

  if (icon === 'ok' && (known.live || known.closed)) why += aside;
  return { icon, head: tight(head), why: tight(up(why)) };
}

/** Which hazard of the way gives the headline. */
const LEAD: readonly AbHazard[] = ['g', 's', 'b', 'n', 'w', 'r', 'l', 'h'];
export function abAnswer(t: AbTrip, d: AbDay, known: AbKnown): AbAnswer {
  const n: Partial<Record<AbRoadState, number>> = {};
  for (const w of d.w) n[w.s] = (n[w.s] ?? 0) + 2;
  const wet = (n.wet ?? 0) + (n.heavy ?? 0), q: string[] = [];
  if (n.ice) q.push(`Glätte möglich auf ${n.ice} km`);
  if (n.snow) q.push(`Schnee auf ${n.snow} km`);
  if (wet > t.len * 0.8) q.push('Fahrbahn fast überall nass'); else if (wet >= 4) q.push(`nasse Fahrbahn auf ${Math.round(wet)} km`);
  else if (!q.length) q.push((n.none ?? 0) > t.len * 0.6 ? 'Fahrbahn: keine Daten' : (n.none ?? 0) > t.len * 0.15 ? `Fahrbahn trocken, auf ${n.none} km keine Daten` : 'Fahrbahn trocken');
  for (const [g, word] of [['n', 'Nebel möglich'], ['w', 'Seitenwind'], ['b', 'Gewitter'], ['r', 'viel Wasser'], ['l', 'tiefe Sonne'], ['h', 'Hitze']] as const) { const p = d.patches.find((x) => x.g === g); if (p) q.push(`${word} ${abBetween(t, p.r0, p.r1)}`); }
  const g = LEAD.find((x) => d.patches.some((p) => p.g === x)), none = (n.none ?? 0) > t.len * 0.6;
  const icon: AbIcon = g ? AB_PATCH[g][0] : n.ice ? 'ice' : n.snow ? 'snow' : none ? 'none' : wet > t.len * 0.3 ? 'rain' : 'ok';
  const head = g ? { g: 'Glätte möglich', s: 'Schnee', b: 'Gewitter', n: 'Nebel möglich', w: 'Seitenwind', r: 'Viel Wasser', l: 'Tiefe Sonne', h: 'Hitze' }[g] : n.ice ? 'Glätte möglich' : n.snow ? 'Schnee' : none ? 'Keine Daten' : wet > t.len * 0.8 ? 'Nass' : wet > t.len * 0.3 ? 'Teils nass' : wet >= 4 ? 'Meist trocken' : 'Trocken';
  return { icon, head, why: tight(`${up(q.join(', '))}.`), traffic: abTraffic(t, d, known), sum: tight(`${Math.round(t.len)} km, ${abDur(t.len / AB_SPEED + d.delayH)}, an um ${abTime(d.at(t.len))} Uhr`) };
}

export interface AbItem { r: number; icon: AbIcon; head: string; sub: string }
/** What waits on the way, in driving order; roadworks and closed ramps as groups of their own. */
export function abItems(t: AbTrip, d: AbDay): { main: AbItem[]; works: AbItem[]; worksKm: number; ramps: AbItem[] } {
  const where = (e: AbEvent) => `${abRoad(t.net.c[e.ci].road)}, ${abBetween(t, e.r0, e.r1)}`;
  const main: AbItem[] = [];
  for (const e of d.ev) {
    if (e.k === 'zu') main.push({ r: e.r0, icon: 'zu', head: 'Gesperrt', sub: where(e) + (e.u ? `, bis ${e.u}` : '') });
    else if (e.k === 'stau') main.push({ r: e.r0, icon: 'stau', head: e.m ? `Stau, ${e.m} min länger` : 'Stau', sub: where(e) });
    else if (abIsLive(e.k)) { const [a, ...b] = list(e); main.push({ r: e.r0, icon: e.k as AbIcon, head: up(a), sub: `${b.length ? `${b.join(', ')}. ` : ''}${where(e)}` }); }
  }
  for (const p of d.patches) main.push({ r: p.r0, icon: AB_PATCH[p.g][0], head: AB_PATCH[p.g][1], sub: `${Math.round(p.r1 - p.r0)} km, ${abBetween(t, p.r0, p.r1)}` });
  main.sort((a, b) => a.r - b.r);
  const one = (e: AbEvent, icon: AbIcon): AbItem => {
    const [x, y] = e.n.split(' - '), km = e.b - e.a;
    return { r: e.r0, icon, head: `${abShort(x)}${y && y !== x ? ` bis ${abShort(y)}` : ''}`, sub: [abRoad(t.net.c[e.ci].road), ...(km >= 0.1 ? [`${abNum(km, 1)} km`] : []), ...(e.w ? [`${abNum(e.w, 2).replace(/,?0+$/, '')} m breit`] : []), ...(e.u ? [`bis ${e.u}`] : [])].join(', ') };
  };
  const works = d.ev.filter((e) => e.k === 'bau' || e.k === 'tag');
  // Two sites on the same stretch count once.
  let worksKm = 0, end = 0;
  for (const e of works) { worksKm += Math.max(0, e.r1 - Math.max(e.r0, end)); end = Math.max(end, e.r1); }
  return { main, works: works.map((e) => one(e, 'bau')), worksKm: Math.round(worksKm), ramps: d.ev.filter((e) => e.k === 'as').map((e) => one(e, 'as')) };
}

/** The next thing ahead for the board in the picture. */
export function abAhead(d: AbDay, r: number): { head: string; far: string } | null {
  const all = [
    ...d.ev.filter((e) => e.k === 'zu' || (abIsLive(e.k) && abAcute(e, d.now))).map((e) => ({ r0: e.r0, r1: e.r1, head: e.k === 'stau' ? `Stau${e.m ? ` +${e.m} min` : ''}` : e.k === 'zu' ? 'Gesperrt' : up(e.e?.[e.e.length - 1] ?? 'Behinderung') })),
    ...d.patches.map((p) => ({ r0: p.r0, r1: p.r1, head: AB_PATCH[p.g][1] })),
  ].filter((x) => x.r1 > r && x.r0 - r < 60).sort((a, b) => a.r0 - b.r0);
  return all.length ? { head: all[0].head, far: all[0].r0 <= r + 0.5 ? 'jetzt' : `in ${Math.round(all[0].r0 - r)} km` } : null;
}

const SHARE: ReadonlyArray<readonly [AbRoadState, string]> = [['ice', 'Glätte möglich'], ['snow', 'Schnee'], ['heavy', 'starker Regen'], ['wet', 'nass'], ['dry', 'trocken'], ['none', 'keine Daten']];
/** "60 % nass, 40 % trocken" */
export function abShares(w: AbDay['w']): string {
  return SHARE.map(([s, word]): [number, string] => [w.filter((x) => x.s === s).length / (w.length || 1), word]).filter((x) => x[0] >= 0.04).slice(0, 2).map(([p, word]) => `${Math.round(p * 100)}\u00a0% ${word}`).join(', ');
}
/** Enough of the way has a state to compare it with another hour or way: missing data must never look calmer. */
export const abFull = (w: AbDay['w']): boolean => w.length > 0 && w.filter((x) => x.s !== 'none').length / w.length >= 0.8;
/** Index of the clearly calmest departure, 0 when waiting gains nothing, `null` when the forecast does not allow an answer. */
export function abBest(rows: ReadonlyArray<AbDay['w']>): number | null {
  if (!rows.length || !abFull(rows[0]) || !rows.slice(1).some(abFull)) return null;
  const c = rows.map((w) => (abFull(w) ? abCost(w) : Infinity));
  let b = 0;
  c.forEach((x, i) => { if (x < c[b] - 0.12) b = i; });
  return b;
}
