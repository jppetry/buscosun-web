/**
 * Stargazing — events of the next twelve months at a place. Oppositions, eclipses and the height of the meteor showers are computed; where on
 * its way the earth meets a shower comes from the calendar of the International Meteor Organization (2027 edition, longitudes of the year 2000).
 */
import { altAz, moonAt, moonShadow, mod, planetAt, precess, solarEclipse, solarLongitude, sunAt, type SnPlanet } from './snAstro';
import { moonGlow } from './snDark';
import { snNight, type SnNight } from './snNight';
import { nextPhase } from './snObjects';
import { skyAt } from './snSky';
import { snAddDays, snDate, snHm, snHour, snNightOn, snToday, snWeekday } from './snTime';

const H = 3_600_000, DAY = 24 * H;
export type SnEventKind = 'Sternschnuppen' | 'Planet' | 'Sonne' | 'Mond';
/** `dateISO` = evening of the night (the day for an eclipse of the sun), `ms` = best moment, `moon` = does the moon spoil it, `covered` = share of the sun or of the moon's width, `radiant` = where the meteors seem to come from */
export interface SnEvent { id: string; name: string; kind: SnEventKind; dateISO: string; ms: number; when: string; tool: string; text: string; object?: string; moon?: string; radiant?: [number, number]; rate?: number; fromMs?: number; toMs?: number; covered?: number }

/** longitude of the sun at the height, meteors per hour under a perfect sky, radiant, how long it stays strong (h) */
const SHOWERS: { id: string; name: string; sun: number; rate: number; radiant: [number, number]; width: number; text: string }[] = [
  { id: 'quadrantiden', name: 'Quadrantiden', sun: 283.15, rate: 80, radiant: [230, 49], width: 5, text: 'Ein kurzer, kräftiger Schauer. Er dauert nur wenige Stunden, am besten sind die Stunden vor Sonnenaufgang.' },
  { id: 'lyriden', name: 'Lyriden', sun: 32.32, rate: 18, radiant: [271, 34], width: 15, text: 'Ein kleiner Schauer mit einzelnen sehr hellen Sternschnuppen.' },
  { id: 'perseiden', name: 'Perseiden', sun: 140.05, rate: 110, radiant: [48, 58], width: 24, text: 'Die bekanntesten Sternschnuppen des Jahres, und es ist warm. Leg dich hin und schau nach oben.' },
  { id: 'geminiden', name: 'Geminiden', sun: 262.2, rate: 150, radiant: [112, 33], width: 24, text: 'Die meisten Sternschnuppen des Jahres, langsam und hell. Anders als bei den Perseiden geht es schon am Abend los.' },
];
const moonText = (alt: number, ill: number) => { const g = moonGlow(alt, ill); return g < 0.5 ? 'Der Mond stört nicht.' : g < 4 ? 'Der Mond stört etwas.' : 'Der Mond stört stark. Nur die hellen Sternschnuppen bleiben übrig.'; };

/** First time in the span at which `f` goes from below to above zero. */
function rise(f: (ms: number) => number, from: number, to: number, step: number): number | null {
  for (let a = from; a < to; a += step) {
    if (!(f(a) < 0 && f(a + step) >= 0 && f(a + step) - f(a) < 90)) continue;
    let lo = a, hi = a + step;
    while (hi - lo > 30_000) { const c = (lo + hi) / 2; if (f(c) < 0) lo = c; else hi = c; }
    return hi;
  }
  return null;
}
const signed = (x: number) => mod(x + 180, 360) - 180;

function shower(s: (typeof SHOWERS)[number], peak: number, lat: number, lon: number): SnEvent {
  let best = { v: -1, ms: peak, night: null as SnNight | null };
  for (let d = -2; d <= 1; d++) {
    const night = snNight(0, snAddDays(snToday(peak), d), lat, lon);
    for (let t = Math.ceil(night.darkFrom / (H / 2)) * (H / 2); t <= night.darkTo; t += H / 2) {
      const q = precess(...s.radiant, t), [alt] = altAz(q.ra, q.dec, skyAt(lat, lon, t).lst, lat), v = Math.max(0, Math.sin(alt * Math.PI / 180)) * Math.exp(-Math.abs(t - peak) / H / s.width);
      if (v > best.v) best = { v, ms: t, night };
    }
  }
  const night = best.night!, sky = skyAt(lat, lon, best.ms), a = Math.max(night.darkFrom, best.ms - 1.5 * H), b = Math.min(night.darkTo, best.ms + 1.5 * H), full = (ms: number) => snHour(Math.round(ms / H) * H);
  return { id: s.id, name: s.name, kind: 'Sternschnuppen', dateISO: night.dateISO, ms: best.ms, when: `${snNightOn(night.dateISO)}, am besten von ${full(a)} bis ${full(b)} Uhr`, tool: 'Nur die Augen', text: `${s.text} Schau nicht auf einen Punkt, sondern auf ein großes, dunkles Stück Himmel, und gib deinen Augen 20 Minuten.`, moon: moonText(sky.moon, sky.m.ill), radiant: s.radiant, rate: s.rate };
}

const PLANETS: [SnPlanet, string, string, string][] = [
  ['mars', 'Mars', 'Auge', 'Mars steht der Sonne gegenüber und ist uns besonders nah. Das passiert nur etwa alle 26 Monate. Er leuchtet rötlich.'],
  ['jupiter', 'Jupiter', 'Auge, Fernglas für die Monde', 'Jupiter steht der Sonne gegenüber. Er geht am Abend auf und erst am Morgen unter.'],
  ['saturn', 'Saturn', 'Auge, Teleskop für den Ring', 'Saturn steht der Sonne gegenüber und ist die ganze Nacht zu sehen.'],
];

function sunEclipse(newMoon: number, lat: number, lon: number): SnEvent | null {
  let from = 0, to = 0, top = { ms: 0, c: 0 };
  for (let t = Math.floor(newMoon / 60_000) * 60_000 - 4 * H; t <= newMoon + 4 * H; t += 60_000) {
    const e = solarEclipse(t, lat, lon);
    if (e.covered <= 0 || e.alt < 0) continue;
    from ||= t; to = t;
    if (e.covered > top.c) top = { ms: t, c: e.covered };
  }
  if (!top.c) return null;
  const day = snToday(top.ms);
  return { id: 'sonnenfinsternis', name: 'Sonnenfinsternis', kind: 'Sonne', dateISO: day, ms: top.ms, when: `${snWeekday(day)}, ${snDate(day)}, ${snHm(from)} bis ${snHm(to)} Uhr`, tool: 'Finsternisbrille, auch bei kleiner Bedeckung', text: `Nie ohne Schutzbrille in die Sonne schauen. Der Mond schiebt sich vor die Sonne, an diesem Ort verdeckt er um ${snHm(top.ms)} Uhr bis zu ${Math.round(top.c * 100)} % von ihr.`, fromMs: from, toMs: to, covered: top.c };
}
function moonEclipse(fullMoon: number, lat: number, lon: number): SnEvent | null {
  let from = 0, to = 0, top = { ms: 0, m: 0 }, seen = false;
  for (let t = Math.floor(fullMoon / 60_000) * 60_000 - 3 * H; t <= fullMoon + 3 * H; t += 60_000) {
    const m = moonShadow(t);
    if (m <= 0) continue;
    from ||= t; to = t;
    if (skyAt(lat, lon, t).moon < 0) continue;
    seen = true;
    if (m > top.m) top = { ms: t, m };
  }
  if (!seen) return null;
  const hour = Number(snHm(top.ms).split(':')[0]), day = snToday(top.ms), eve = hour < 12 ? snAddDays(day, -1) : day;
  const total = moonShadow(fullMoon) >= 1;
  return { id: 'mondfinsternis', name: 'Mondfinsternis', kind: 'Mond', dateISO: eve, ms: top.ms, when: `${snWeekday(day)}, ${snDate(day)}, ${snHm(from)} bis ${snHm(to)} Uhr`, tool: 'Auge', text: total ? 'Der Vollmond wandert ganz durch den Schatten der Erde und wird dunkelrot. Gefahrlos mit bloßem Auge zu sehen.' : `Der Vollmond streift den Schatten der Erde, bis zu ${Math.round(top.m * 100)} % seiner Breite werden dunkel. Gefahrlos mit bloßem Auge zu sehen.`, object: 'mond', fromMs: from, toMs: to, covered: top.m };
}

export function snEvents(nowMs: number, lat: number, lon: number): SnEvent[] {
  const end = nowMs + 366 * DAY, out: SnEvent[] = [];
  for (const s of SHOWERS) { const peak = rise((t) => signed(solarLongitude(t) - s.sun), nowMs - DAY, end, DAY); if (peak != null) out.push(shower(s, peak, lat, lon)); }
  for (const [p, name, tool, text] of PLANETS) {
    // the earth overtakes the planet: its lead over the point opposite the sun shrinks through zero
    const t = rise((x) => signed(sunAt(x).l + 180 - planetAt(p, x).l), nowMs - DAY, end, DAY);
    if (t == null) continue;
    const day = snToday(t), night = snNight(0, day, lat, lon), mid = (night.setMs + night.riseMs) / 2;
    out.push({ id: p, name: `${name} am hellsten`, kind: 'Planet', dateISO: day, ms: mid, when: `Um den ${snDate(day)}, die ganze Nacht, am höchsten gegen ${snHour(Math.round(mid / H) * H).replace(/^0$/, 'Mitternacht').replace(/^(\d+)$/, '$1 Uhr')}`, tool, text: `${text} Auch die Wochen davor und danach lohnen sich.`, object: p });
  }
  for (let t = nowMs - DAY; t < end;) { const n = nextPhase(t, 0); if (n < end) { const e = sunEclipse(n, lat, lon); if (e) out.push(e); } t = n + 20 * DAY; }
  for (let t = nowMs - DAY; t < end;) { const n = nextPhase(t, 180); if (n < end) { const e = moonEclipse(n, lat, lon); if (e) out.push(e); } t = n + 20 * DAY; }
  return out.filter((e) => (e.toMs ?? snNight(0, e.dateISO, lat, lon).riseMs) > nowMs).sort((a, b) => a.ms - b.ms);
}
/** Is the moon up and bright at the moment? Used for the meteors of a chosen night. */
export const moonAtEvent = (ms: number, lat: number, lon: number): string => moonText(skyAt(lat, lon, ms).moon, moonAt(ms).ill);
