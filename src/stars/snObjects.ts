/**
 * Stargazing — what there is to see. The list never changes, `objectNight` says when and where; hints therefore never name a season or a
 * side ("the lower tip of the W", not "the right one"). Positions of stars: year 2000, `mag` = how faint a sky still shows the thing.
 */
import { altAz, moonAt, planetAt, precess, sunAt, mod, type SnPlanet } from './snAstro';
import { chanceAt, snNight, type SnNight, type SnStep } from './snNight';
import { skyAt, type SnPlace } from './snSky';
import { snAddDays, snDate, snMonth, snMs, snToday } from './snTime';

export type SnTool = 'Auge' | 'Fernglas';
/** `con` = its lines in the star file, `spots` = several pieces of one thing, `see` = by eye, binoculars, telescope, `worth` = order of the list */
export interface SnObject { id: string; name: string; kind: string; planet?: SnPlanet; con?: string[]; spots?: [number, number][]; mag: number; tool: SnTool; color: string; worth: number; find: string; see?: [string, string, string] }

const STAR = '#CFE0FF';
const con = (id: string, name: string, c: string[], ra: number, dec: number, mag: number, worth: number, find: string): SnObject => ({ id, name, kind: c.length > 1 ? 'Sternbilder' : 'Sternbild', con: c, spots: [[ra, dec]], mag, tool: 'Auge', color: STAR, worth, find });
export const SN_OBJECTS: SnObject[] = [
  { id: 'mond', name: 'Mond', kind: 'Mond', mag: -9, tool: 'Auge', color: '#F4F0E2', worth: 0.7, find: 'Sein Licht überstrahlt schwache Sterne. Am dunkelsten ist es um Neumond.', see: ['Die helle Seite, bei schmaler Sichel schwach auch der dunkle Rest.', 'Krater an der Grenze zwischen hell und dunkel.', 'Berge mit langen Schatten.'] },
  { id: 'merkur', name: 'Merkur', kind: 'Planet', planet: 'merkur', mag: 0, tool: 'Auge', color: '#F0E2CC', worth: 0.85, find: 'Er bleibt immer nahe bei der Sonne und zeigt sich nur kurz in der Dämmerung, tief über dem Horizont. Du brauchst freie Sicht. Nie mit dem Fernglas suchen, solange die Sonne am Himmel steht.', see: ['Ein kleiner Punkt in der Dämmerung.', 'Leichter zu finden, aber immer noch ein Punkt.', 'Eine winzige Sichel oder ein halbes Scheibchen.'] },
  { id: 'venus', name: 'Venus', kind: 'Planet', planet: 'venus', mag: -4, tool: 'Auge', color: '#FFF6DC', worth: 0.95, find: 'Heller als alles außer Sonne und Mond. Sie steht nach Sonnenuntergang oder vor Sonnenaufgang in der Richtung, in der die Sonne verschwunden ist oder aufgehen wird.', see: ['Ein strahlend weißer Punkt.', 'So hell, dass sie blendet.', 'Sie hat Phasen wie der Mond, von der Sichel bis fast voll.'] },
  { id: 'mars', name: 'Mars', kind: 'Planet', planet: 'mars', mag: 0, tool: 'Auge', color: '#EE9A6B', worth: 0.9, find: 'Ein rötlicher Punkt, der ruhiger leuchtet als die Sterne um ihn herum.', see: ['Ein rötlicher Punkt.', 'Immer noch ein Punkt, aber kräftiger orange.', 'Eine kleine orange Scheibe, mit Glück ein heller Pol.'] },
  { id: 'jupiter', name: 'Jupiter', kind: 'Planet', planet: 'jupiter', mag: -2, tool: 'Auge', color: '#F3DFB5', worth: 1, find: 'Ein sehr heller, ruhiger Punkt, heller als jeder Stern. Nur Mond und Venus übertreffen ihn sicher.', see: ['Ein ruhiger, sehr heller Punkt.', 'Bis zu vier kleine Punkte daneben: seine großen Monde.', 'Eine Scheibe mit zwei dunklen Streifen.'] },
  { id: 'saturn', name: 'Saturn', kind: 'Planet', planet: 'saturn', mag: 1, tool: 'Auge', color: '#E9D39A', worth: 0.95, find: 'Ein ruhiger, gelblicher Punkt, so hell wie die hellen Sterne. Er flimmert kaum.', see: ['Ein gelblicher Punkt.', 'Leicht länglich, den Ring ahnt man nur.', 'Der Ring ist zu sehen, mal breit, mal schmal.'] },
  con('wagen', 'Großer Wagen', ['UMa'], 182, 55, 2.4, 0.7, 'Vier Sterne bilden den Kasten, drei die Deichsel. Verlängere die hintere Kante des Kastens fünfmal, dort steht der Polarstern.'),
  con('kassiopeia', 'Kassiopeia', ['Cas'], 15, 60, 2.6, 0.65, 'Fünf Sterne bilden ein W oder ein M. Es steht dem Großen Wagen gegenüber, der Polarstern liegt dazwischen.'),
  con('orion', 'Orion', ['Ori'], 83.8, 0, 2.1, 1, 'Such drei Sterne in einer geraden Reihe, das ist der Gürtel. Auf der einen Seite leuchtet Beteigeuze rötlich, auf der anderen Rigel bläulich.'),
  con('zwillinge', 'Zwillinge', ['Gem'], 107, 25, 2, 0.6, 'Zwei helle Sterne dicht nebeneinander, Kastor und Pollux, sind die Köpfe. Von Rigel über Beteigeuze im Orion kommst du zu ihnen.'),
  con('loewe', 'Löwe', ['Leo'], 162, 17, 2.3, 0.6, 'Ein Bogen wie ein gespiegeltes Fragezeichen ist die Mähne, der helle Stern an ihrem Ende heißt Regulus. Verlängere die hintere Kante des Großen Wagens vom Polarstern weg, dann kommst du zu ihm.'),
  con('bootes', 'Bootes', ['Boo'], 218, 30, 2.7, 0.5, 'Er sieht aus wie ein großer Drachen zum Steigenlassen. An der Spitze leuchtet der orange Arktur.'),
  con('schwan', 'Schwan', ['Cyg'], 306, 41, 2.6, 0.75, 'Ein großes Kreuz. Der hellste Stern, Deneb, ist der Schwanz, der lange Hals zeigt entlang der Milchstraße.'),
  con('leier', 'Leier', ['Lyr'], 283.5, 36.5, 3.3, 0.5, 'Neben der hellen Wega stehen vier schwächere Sterne in einem kleinen, schiefen Viereck.'),
  con('adler', 'Adler', ['Aql'], 297, 5, 2.8, 0.5, 'Der helle Altair hat auf beiden Seiten einen schwächeren Begleiter, alle drei stehen in einer Reihe.'),
  con('skorpion', 'Skorpion', ['Sco'], 244, -23, 2.4, 0.7, 'Er steht bei uns nur tief am südlichen Horizont. Sein Herz ist der rötliche Antares. Du brauchst freie Sicht nach Süden.'),
  con('pegasus', 'Pegasus', ['Peg'], 354.7, 21.7, 2.7, 0.55, 'Vier fast gleich helle Sterne bilden ein großes Quadrat. Innen ist es auffallend leer.'),
  con('sommerdreieck', 'Sommerdreieck', ['Cyg', 'Lyr', 'Aql'], 296, 32, 1.3, 0.85, 'Drei helle Sterne bilden ein sehr großes Dreieck: Wega, der hellste, dazu Deneb und Altair.'),
  { id: 'sirius', name: 'Sirius', kind: 'Stern', spots: [[101.29, -16.72]], mag: -1.4, tool: 'Auge', color: '#DCE8FF', worth: 0.75, find: 'Der hellste Stern am Himmel. Verlängere den Gürtel des Orion in die Richtung, die von den Plejaden wegführt, dann triffst du ihn. Tief über dem Horizont funkelt er bunt.' },
  { id: 'arktur', name: 'Arktur', kind: 'Stern', spots: [[213.92, 19.18]], mag: 0, tool: 'Auge', color: '#FFD9A8', worth: 0.55, find: 'Folge dem Bogen der Deichsel des Großen Wagens über ihr Ende hinaus. Der erste helle, orange Stern ist Arktur.' },
  { id: 'wega', name: 'Wega', kind: 'Stern', spots: [[279.23, 38.78]], mag: 0, tool: 'Auge', color: '#DCE8FF', worth: 0.55, find: 'Der hellste Stern im Sommerdreieck, weiß mit einem Hauch Blau.' },
  { id: 'plejaden', name: 'Plejaden', kind: 'Sternhaufen', spots: [[56.75, 24.1]], mag: 3.2, tool: 'Auge', color: STAR, worth: 0.9, find: 'Ein winziges Wölkchen aus Sternen im Stier. Verlängere den Gürtel des Orion in die Richtung, die von Sirius wegführt, am rötlichen Aldebaran vorbei.', see: ['Sechs bis sieben Sterne, eng beieinander.', 'Dutzende blaue Sterne. So am schönsten.', 'Nur noch ein Teil passt ins Bild.'] },
  { id: 'praesepe', name: 'Praesepe', kind: 'Sternhaufen', spots: [[130.1, 19.67]], mag: 4.4, tool: 'Fernglas', color: STAR, worth: 0.6, find: 'Etwa auf halbem Weg zwischen Pollux in den Zwillingen und Regulus im Löwen. Das Sternbild Krebs drumherum ist sehr schwach.', see: ['Ein matter Fleck, nur an dunklen Orten.', 'Dutzende Sterne, wie ein Bienenschwarm.', 'Zu groß für das Bild, nur ein Teil ist zu sehen.'] },
  { id: 'nebel', name: 'Orionnebel', kind: 'Nebel', spots: [[83.82, -5.39]], mag: 4.4, tool: 'Fernglas', color: '#E6C8DA', worth: 0.85, find: 'Unter dem Gürtel des Orion hängt das Schwert. Der mittlere Punkt darin ist kein Stern, sondern eine Wolke aus Gas.', see: ['Ein leicht verwaschener Punkt.', 'Ein kleiner, grauer Fleck mit Sternen darin.', 'Zwei helle Flügel um vier eng stehende Sterne.'] },
  { id: 'andromeda', name: 'Andromedagalaxie', kind: 'Galaxie', spots: [[10.68, 41.27]], mag: 5, tool: 'Fernglas', color: '#D9D4F0', worth: 0.8, find: 'Die spitzere der beiden Zacken im W der Kassiopeia zeigt auf sie. Ihr Licht war 2,5 Millionen Jahre unterwegs.', see: ['Ein schwacher Hauch, nur an dunklen Orten.', 'Ein länglicher, heller Nebel.', 'Der helle Kern. Die Farben aus Fotos sieht das Auge nicht.'] },
  { id: 'doppelhaufen', name: 'Doppelsternhaufen', kind: 'Sternhaufen', spots: [[34.75, 57.14]], mag: 4.8, tool: 'Fernglas', color: STAR, worth: 0.7, find: 'Zwischen der Kassiopeia und dem hellsten Stern im Perseus, etwas näher an der Kassiopeia.', see: ['Ein kleiner, matter Fleck in der Milchstraße.', 'Zwei Sternhaufen dicht nebeneinander.', 'Hunderte Sterne, am besten bei kleiner Vergrößerung.'] },
  { id: 'm13', name: 'Kugelsternhaufen M13', kind: 'Sternhaufen', spots: [[250.42, 36.46]], mag: 5.9, tool: 'Fernglas', color: '#F0E4CC', worth: 0.6, find: 'Im Herkules, auf der Linie von Wega zu Arktur, nach gut einem Drittel. Vier Sterne bilden dort ein Trapez, der Haufen liegt auf der Seite, die zu Arktur zeigt.', see: ['Nur an sehr dunklen Orten ein schwacher Punkt.', 'Ein runder, verwaschener Stern.', 'Ein Ball aus vielen tausend Sternen, am Rand einzeln zu sehen.'] },
  { id: 'milchstrasse', name: 'Milchstraße', kind: 'Galaxie', spots: [[291, 12], [305, 40], [350, 60], [45, 58], [85, 30], [103, 0]], mag: 5.7, tool: 'Auge', color: '#C9CFEA', worth: 1, find: 'Ein blasses Band quer über den Himmel, durch Schwan und Kassiopeia. Gib deinen Augen 20 Minuten im Dunkeln.' },
];
export const snObject = (id: string): SnObject | undefined => SN_OBJECTS.find((o) => o.id === id);

const DIR = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
export const dirName = (az: number): string => DIR[Math.round(mod(az, 360) / 45) % 8];

/** Where it is at a moment: height, direction, brightness. */
export function whereIs(o: SnObject, p: SnPlace, ms: number): { alt: number; az: number; mag: number } {
  const s = skyAt(p.lat, p.lon, ms);
  if (o.id === 'mond') return { alt: s.moon, az: s.moonAz, mag: o.mag };
  if (o.planet) { const q = planetAt(o.planet, ms), [alt, az] = altAz(q.ra, q.dec, s.lst, p.lat); return { alt, az, mag: q.mag }; }
  let best = { alt: -99, az: 0, mag: o.mag };
  for (const [ra, dec] of o.spots!) { const q = precess(ra, dec, ms), [alt, az] = altAz(q.ra, q.dec, s.lst, p.lat); if (alt > best.alt) best = { alt, az, mag: o.mag }; }
  return best;
}
/** How far the sun must be down for it. */
const sunFor = (o: SnObject, mag: number) => (o.id === 'merkur' ? -7 : mag < -2 ? -4 : mag < 1.5 ? -8 : mag < 4 ? -11 : -15);
const lowest = (o: SnObject) => (o.id === 'merkur' ? 3 : 6);
const reach = (o: SnObject, limit: number) => limit + (o.tool === 'Fernglas' ? 2.5 : 0);

/** Where it stands and whether it can be seen there under a clear sky. */
export function seenAt(o: SnObject, p: SnPlace, ms: number, limit: number): { alt: number; az: number; mag: number; ok: boolean } {
  const w = whereIs(o, p, ms);
  return { ...w, ok: skyAt(p.lat, p.lon, ms).sun < sunFor(o, w.mag) && w.alt > lowest(o) && w.mag < reach(o, limit) };
}

export interface SnSample { ms: number; alt: number; az: number; sun: number; limit: number; p: number | null; dark: boolean; ok: boolean }
/** `windows` = when it can be seen if the sky is clear, `best` = high up and with the best chance, `top` = highest point of the night, `past` = it was there, but not any more. */
export interface SnSeen { o: SnObject; samples: SnSample[]; windows: { a: number; b: number }[]; best: SnSample | null; past: boolean; top: SnSample; worth: number }
export function objectNight(o: SnObject, p: SnPlace, night: SnNight, limitAt: (ms: number) => number, chance: (ms: number) => number | null, stepMin = 15, since = 0): SnSeen {
  const samples: SnSample[] = [], windows: { a: number; b: number }[] = [], step = stepMin * 60_000;
  let run: { a: number; b: number } | null = null, best: SnSample | null = null, value = -1;
  for (let ms = Math.ceil(night.setMs / step) * step; ms <= night.riseMs; ms += step) {
    const w = whereIs(o, p, ms), sun = skyAt(p.lat, p.lon, ms).sun, limit = limitAt(ms), dark = sun < sunFor(o, w.mag), ok = dark && w.alt > lowest(o) && w.mag < reach(o, limit), s = { ms, alt: w.alt, az: w.az, sun, limit, p: chance(ms), dark, ok };
    samples.push(s);
    if (!ok) { run = null; continue; }
    if (!run) windows.push((run = { a: ms, b: ms }));
    run.b = ms;
    if (ms < since) continue;
    const v = Math.min(w.alt, 45) / 45 * (0.15 + (s.p ?? 0));
    if (v > value) { value = v; best = s; }
  }
  return { o, samples, windows: o.id === 'merkur' ? windows : windows.filter((w) => w.b > w.a), best, past: !best && windows.length > 0, top: samples.reduce((a, b) => (b.alt > a.alt ? b : a)), worth: best ? o.worth * (0.4 + 0.6 * Math.min(best.alt, 45) / 45) : 0 };
}
/** The next twelve months: can it be seen well for half an hour before or after midnight? Not for the moon and Mercury, they change within days. */
export function monthsOf(o: SnObject, p: SnPlace, nowMs: number): { name: string; eve: boolean; morn: boolean }[] {
  if (o.id === 'mond' || o.id === 'merkur') return [];
  const from = snToday(nowMs), y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7)) - 1, least = o.id === 'milchstrasse' ? 30 : o.id === 'skorpion' ? 8 : 14;
  return Array.from({ length: 12 }, (_, i) => {
    const day = `${y + Math.floor((m + i) / 12)}-${String((m + i) % 12 + 1).padStart(2, '0')}-15`, mid = snMs(snAddDays(day, 1), 0);
    const good = objectNight(o, p, snNight(0, day, p.lat, p.lon), () => 6.3, () => null).samples.filter((s) => s.ok && s.alt > least);
    return { name: snMonth(day), eve: good.filter((s) => s.ms <= mid).length > 2, morn: good.filter((s) => s.ms >= mid).length > 2 };
  });
}
/** What this night shows for at least an hour (Mercury never does), the best first. */
export const objectsOf = (p: SnPlace, night: SnNight, limitAt: (ms: number) => number, chance: (ms: number) => number | null): SnSeen[] =>
  SN_OBJECTS.map((o) => objectNight(o, p, night, limitAt, chance, 30)).filter((x) => x.best && (x.o.id === 'merkur' || x.windows.reduce((a, w) => a + w.b - w.a, 0) >= 3_600_000)).sort((a, b) => b.worth - a.worth);
export const chanceOf = (steps: SnStep[]) => (ms: number): number | null => chanceAt(steps, ms)?.p ?? null;

/** Can it be seen right now, and if not, why not. */
export function objectNow(x: SnSeen, p: SnPlace, ms: number, limit: number, hm: (ms: number) => string): { alt: number; az: number; ok: boolean; why: string } {
  const w = whereIs(x.o, p, ms), s = skyAt(p.lat, p.lon, ms), next = x.windows.find((v) => v.a > ms), from = next ? `ab ${hm(next.a)}` : '';
  const why = s.sun >= sunFor(x.o, w.mag) ? (next ? `noch zu hell, ${from}` : 'zu hell') : w.alt <= lowest(x.o) ? (next ? `${w.alt > 0 ? 'noch sehr tief' : 'noch nicht aufgegangen'}, ${from}` : w.alt > 0 ? 'zu tief am Horizont' : 'unter dem Horizont') : w.mag >= reach(x.o, limit) ? (s.moon > 0 && s.m.ill > 0.3 ? 'das Mondlicht ist zu hell' : 'zu schwach für diesen Ort') : '';
  return { alt: w.alt, az: w.az, ok: !why, why };
}

// borders of the constellations along the path of the sun, in degrees of the year 2000
const ZODIAC: [number, string][] = [[29.1, 'in den Fischen'], [53.5, 'im Widder'], [90.4, 'im Stier'], [118.3, 'in den Zwillingen'], [138.2, 'im Krebs'], [174.2, 'im Löwen'], [217.8, 'in der Jungfrau'], [241.1, 'in der Waage'], [248, 'im Skorpion'], [266.6, 'im Schlangenträger'], [299.7, 'im Schützen'], [327.9, 'im Steinbock'], [351.6, 'im Wassermann'], [360, 'in den Fischen']];
const BRIGHT: [string, number, number][] = [['Hamal', 31.79, 23.46], ['Aldebaran', 68.98, 16.51], ['Pollux', 116.33, 28.03], ['Regulus', 152.09, 11.97], ['Spika', 201.3, -11.16], ['Antares', 247.35, -26.43], ['Fomalhaut', 344.41, -29.62]];
/** The part of the hint that changes: where among the stars a planet stands, when the next new moon is. */
export function findNow(o: SnObject, ms: number): string {
  if (o.id === 'mond') return `Der nächste Neumond ist am ${snDate(snToday(nextPhase(ms, 0)))}.`;
  if (!o.planet) return '';
  const q = planetAt(o.planet, ms), l = mod(q.l - 1.397 * (ms - Date.UTC(2000, 0, 1, 12)) / 3.15576e12, 360), sign = ZODIAC.find(([end]) => l < end)![1];
  const away = ([, ra, dec]: [string, number, number]) => { const r = Math.PI / 180, x = precess(ra, dec, ms); return Math.acos(Math.min(1, Math.sin(x.dec * r) * Math.sin(q.dec * r) + Math.cos(x.dec * r) * Math.cos(q.dec * r) * Math.cos((x.ra - q.ra) * r))) / r; };
  const star = BRIGHT.find((b) => away(b) < 10);
  return `${o.planet === 'venus' ? 'Sie' : 'Er'} steht in diesen Tagen ${sign}${star ? `, nahe beim Stern ${star[0]}` : ''}.`;
}
/** Next time the moon stands `deg` ahead of the sun (0 new, 180 full). */
export function nextPhase(ms: number, deg: number): number {
  const off = (t: number) => mod(moonAt(t).l - sunAt(t).l - deg + 180, 360) - 180;
  let a = ms;
  while (!(off(a) < 0 && off(a + 21_600_000) >= 0)) a += 21_600_000;
  let b = a + 21_600_000;
  while (b - a > 30_000) { const c = (a + b) / 2; if (off(c) < 0) a = c; else b = c; }
  return b;
}
