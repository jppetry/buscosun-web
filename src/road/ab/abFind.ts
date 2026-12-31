/** Autobahn page — searching motorways, towns and measuring points by what people type ("A 8", "8", "ulm", "Bruecke"). Pure, tested by `verify:ab`. */
import { AB_CITIES } from './abCities';
import { abShort, kmApart, type LonLat } from './abNet';
import type { AbMotorway, AbPoint } from './abRoads';

/** One spelling for comparing: small, without accents, "ue" like "ü". */
export const abFold = (s: string): string => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/([aou])e/g, '$1').replace(/\s+/g, ' ');
export interface AbTown { name: string; lat: number; lon: number; pop: number }
/** "A 8", "a8" or, with `bare`, only "8" → "8". */
export const abNumber = (q: string, bare = false): string | null => (bare ? /^a?\s*(\d{1,3})$/i : /^a\s*(\d{1,3})$/i).exec(q.trim())?.[1] ?? null;

/** The town meant: a whole name first, then the largest that begins like it. */
export function abTownOf(q: string, towns: readonly AbTown[]): { p: LonLat; whole: boolean } | null {
  const s = abFold(q);
  if (!s) return null;
  const city = (f: (n: string) => boolean) => AB_CITIES.find((c) => c.p && f(abFold(c.n)))?.p, town = (f: (n: string) => boolean) => { const t = towns.filter((x) => f(abFold(x.name))).sort((a, b) => b.pop - a.pop)[0]; return t ? [t.lon, t.lat] as LonLat : undefined; };
  const same = (n: string) => n === s, starts = (n: string) => s.length > 2 && n.startsWith(s), whole = city(same) ?? town(same), p = whole ?? city(starts) ?? town(starts);
  return p ? { p, whole: !!whole } : null;
}

/** Motorways of a number, or that pass the town or have a junction of that name; `null` = nothing asked. */
export function abFindRoads(roads: readonly AbMotorway[], q: string, towns: readonly AbTown[] = []): AbMotorway[] | null {
  const s = abFold(q), no = abNumber(q, true);
  if (!s || s === 'a') return null;
  if (no) return roads.filter((r) => r.road.slice(2).startsWith(no)).sort((a, b) => a.road.length - b.road.length || Number(a.road.slice(2)) - Number(b.road.slice(2)));
  const t = abTownOf(q, towns);
  // A whole town's name is not the beginning of another one: "Ulm" is not "Ulmen".
  const named = (n: string) => { const k = abFold(n); return t?.whole ? k.split(/[ -]/).includes(s) || k === s : k.startsWith(s) || k.split(/[ -]/).some((w) => w.startsWith(s)); };
  return roads.filter((r) => r.cs.some(({ c }) => c.j.some(([, n]) => named(abShort(n))) || (!!t && c.line.some((p) => kmApart(p, t.p) < 12))));
}

/** Measuring points of a motorway (in its order), of a name, or within 30 km of a town. */
export function abFindPoints(points: readonly AbPoint[], roads: readonly AbMotorway[], q: string, towns: readonly AbTown[] = []): AbPoint[] | null {
  const s = abFold(q), no = abNumber(q);
  if (!s) return null;
  if (no) { const have = new Map(points.map((p) => [p.id, p])); return (roads.find((r) => r.road === `A ${no}`)?.st ?? []).flatMap((x) => have.get(x.id) ?? []); }
  const t = abTownOf(q, towns);
  return points.filter((p) => abFold(p.n).includes(s) || (!!t?.whole && kmApart([p.lon, p.lat], t.p) < 30));
}
