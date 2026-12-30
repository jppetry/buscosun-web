/** What a map says in one sentence — worked out from the values on it, never written ahead. Pure. */
import { GRID, GRID_POINTS, REGION_NAMES, regionAt } from './wkGeo';
import type { Field } from './wkField';
import { WK_MAPS, WK_SCALES, de, type WkId } from './wkMaps';
import { nearestTown, shortName, type WkPlace } from './wkPlaces';
import { exampleWeather } from './wkExample';

export type SayKind = 'gemessen' | 'Vorhersage' | 'amtlich' | 'Beispiel' | '';
export interface Say {
  /** Headline. */ head: string;
  /** Second line. */ more: string;
  /** Short form for the tile. */ short: string;
  /** Nothing going on right now. */ quiet?: boolean;
  kind: SayKind;
  /** Still loading or not available: no statement about the weather. */
  state?: 'lädt' | 'fehlt';
}
export interface SayInput {
  id: WkId;
  minutes: number;
  field: Field | null;
  places: readonly WkPlace[];
  /** Terrain height in m, when loaded. */
  height: ((lon: number, lat: number) => number | null) | null;
  /** hh:mm of the slider end. */
  until: string;
  example: boolean;
  /** Error text of the layer. */
  error?: string | null;
  stations?: readonly { name: string; temperature: number | null }[] | null;
  lightning?: { count: number | null } | null;
  cells?: { count: number; top: { lon: number; lat: number; kmh: number | null } | null } | null;
  hail?: { chMaxCm: number | null; /** Hail probability when the map shows it instead of the size. */ chPercent?: number | null; deCells: number | null; season: boolean } | null;
  warn?: { loaded: boolean; failed: string[]; total: number; top: string | null } | null;
}

const list = (a: string[]) => (a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} und ${a[a.length - 1]}`);
const forecast = 'Vorhersage' as const;

/** Share of each region where the value reaches `min`. */
function shares(f: Field, min: number): number[] {
  const hit = REGION_NAMES.map(() => 0), all = REGION_NAMES.map(() => 0);
  for (const [lon, lat, r] of GRID_POINTS) {
    const v = f(lon, lat, r === 7 ? 'AT' : r === 6 ? 'CH' : 'DE');
    if (v == null) continue;
    all[r]++; if (v >= min) hit[r]++;
  }
  return hit.map((h, i) => (all[i] ? h / all[i] : 0));
}
const regions = (s: number[], min: number): string[] =>
  s.map((x, i) => [REGION_NAMES[i], x] as const).filter((x) => x[1] >= min).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);

interface Peak { v: number; name: string; lon: number; lat: number }
/** Highest and lowest value over the towns. */
function overTowns(f: Field, places: readonly WkPlace[]): { hi: Peak; lo: Peak } | null {
  let hi: Peak | null = null, lo: Peak | null = null;
  for (const p of places) {
    if (p.peak || p.pop < 9000) continue;
    const v = f(p.lon, p.lat, p.cc);
    if (v == null) continue;
    const at = { v, name: shortName(p.name), lon: p.lon, lat: p.lat };
    if (!hi || v > hi.v) hi = at;
    if (!lo || v < lo.v) lo = at;
  }
  return hi && lo && { hi, lo };
}
/** Extreme value over the whole area (also between the towns, in the mountains). */
function overArea(f: Field, places: readonly WkPlace[], lowest = false): Peak | null {
  let best: { v: number; lon: number; lat: number } | null = null;
  const dx = GRID.dLon / 3, dy = GRID.dLat / 2;
  for (let y = 0; y < GRID.h * 2; y++) for (let x = 0; x < GRID.w * 3; x++) {
    const lon = GRID.lon0 + x * dx, lat = GRID.lat0 - y * dy;
    if (regionAt(lon, lat) < 0) continue;
    const v = f(lon, lat);
    if (v != null && (!best || (lowest ? v < best.v : v > best.v))) best = { v, lon, lat };
  }
  const n = best && nearestTown(places, best.lon, best.lat);
  return best && { ...best, name: n ? shortName(n.place.name) : '' };
}

const LOADING: Say = { head: 'Karte wird geladen', more: '', short: '', kind: '', state: 'lädt' };
const missing = (why: string): Say => ({ head: 'Diese Karte fehlt gerade', more: why, short: 'gerade nicht da', kind: '', state: 'fehlt' });

export function say(i: SayInput): Say {
  if (i.example && WK_MAPS[i.id].example) return { ...sayExample(i), kind: 'Beispiel' };
  return sayReal(i);
}

function sayExample(i: SayInput): Say {
  const w = exampleWeather();
  const near = (lon: number, lat: number) => { const n = nearestTown(i.places, lon, lat); return n ? shortName(n.place.name) : 'Stuttgart'; };
  if (i.id === 'light') return { head: `${w.flashes.length} Blitze in der letzten Stunde`, more: `Die meisten bei ${near(w.cells[0].lon, w.cells[0].lat)}`, short: `${w.flashes.length} Blitze`, kind: 'Beispiel' };
  if (i.id === 'cells') return { head: `${w.cells.length} Gewitter ziehen nach Nordost`, more: `Das kräftigste bei ${near(w.cells[0].lon, w.cells[0].lat)} mit ${de(w.cells[0].kmh)} km/h`, short: `${w.cells.length} Gewitter`, kind: 'Beispiel' };
  if (i.id === 'hail') {
    const m = i.field && overArea(i.field, i.places);
    return m ? { head: `Hagel bis ${de(m.v, 1)} cm`, more: `Am größten bei ${m.name}`, short: `bis ${de(m.v, 1)} cm`, kind: 'Beispiel' } : LOADING;
  }
  return sayReal(i);
}

function sayReal(i: SayInput): Say {
  const { id, field: f, places } = i;
  if (i.error && !f && id !== 'warn' && id !== 'hail') return missing(i.error);
  switch (id) {
    case 'sat': return { head: 'Die Wolken von oben', more: 'Letztes Bild, alle drei Stunden neu', short: 'Satellitenbild', kind: 'gemessen' };
    case 'welt': return { head: 'Wolken rund um die Erde', more: 'Je bunter, desto höher und kälter sind die Wolken', short: 'ganze Erde', kind: 'gemessen' };
    case 'stat': {
      const a = (i.stations ?? []).filter((s): s is { name: string; temperature: number } => s.temperature != null).sort((x, y) => x.temperature - y.temperature);
      if (!i.stations) return LOADING;
      if (!a.length) return { head: 'Messstationen', more: 'Tippe eine Station an, dann kommen ihre Werte', short: `${i.stations.length} Stationen`, kind: 'gemessen' };
      const c = a[0], w = a[a.length - 1], t = WK_SCALES.temp.format;
      return { head: `${a.length} Stationen, ${t(c.temperature)} bis ${t(w.temperature)} Grad`, more: `Am wärmsten in ${w.name}, am kältesten in ${c.name}`, short: `${a.length} Stationen`, kind: 'gemessen' };
    }
    case 'light': {
      const n = i.lightning?.count;
      if (n == null) return { head: 'Blitze der letzten Stunde', more: 'Jeder Punkt ist ein gemessener Blitz', short: 'letzte Stunde', kind: 'gemessen' };
      return n === 0 ? { head: 'Gerade blitzt es nirgends', more: 'In der letzten Stunde wurde kein Blitz gemessen', short: 'gerade keine', quiet: true, kind: 'gemessen' }
        : { head: 'Es blitzt', more: 'Jeder Punkt ist ein Blitz der letzten Stunde', short: 'es blitzt', kind: 'gemessen' };
    }
    case 'cells': {
      if (!i.cells) return i.error ? missing(i.error) : LOADING;
      if (!i.cells.count) return { head: 'Gerade zieht kein Gewitter', more: 'Sobald eine Zelle entsteht, siehst du hier ihre Bahn', short: 'gerade keine', quiet: true, kind: 'gemessen' };
      const t = i.cells.top, n = t && nearestTown(places, t.lon, t.lat);
      return { head: i.cells.count === 1 ? 'Ein Gewitter zieht' : `${i.cells.count} Gewitter ziehen`, more: n ? `Das kräftigste bei ${shortName(n.place.name)}${t?.kmh ? ` mit ${de(t.kmh)} km/h` : ''}` : '', short: `${i.cells.count} Gewitter`, kind: 'gemessen' };
    }
    case 'hail': {
      const h = i.hail;
      if (!h || (h.chMaxCm == null && h.deCells == null)) return i.error && h?.season !== false ? missing(i.error) : LOADING;
      const cells = h.deCells ?? 0, cm = h.chMaxCm ?? 0;
      const season = h.season ? 'Hagel lässt sich nicht vorhersagen' : 'Die Korngröße wird von April bis September gemessen';
      if (h.chPercent) return { head: `Hagel möglich in der Schweiz, bis ${h.chPercent} %`, more: cells ? `Dazu ${cells === 1 ? 'eine Hagelzelle' : `${cells} Hagelzellen`} in Deutschland` : season, short: `bis ${h.chPercent} %`, kind: 'gemessen' };
      const half = h.chMaxCm == null ? 'die Schweiz' : h.deCells == null ? 'Deutschland' : null;
      if (!cells && cm <= 0 && half) return { head: `Kein Hagel in ${half === 'Deutschland' ? 'der Schweiz' : 'Deutschland'}`, more: `Für ${half} fehlen gerade die Messungen`, short: 'unvollständig', kind: 'gemessen' };
      if (!cells && cm <= 0) return { head: 'Gerade kein Hagel', more: season, short: h.season ? 'gerade keiner' : 'Winterpause', quiet: true, kind: 'gemessen' };
      return { head: cm > 0 ? `Hagel bis ${de(cm, 1)} cm in der Schweiz` : `${cells === 1 ? 'Eine Hagelzelle' : `${cells} Hagelzellen`} in Deutschland`, more: cm > 0 && cells ? `Dazu ${cells === 1 ? 'eine Hagelzelle' : `${cells} Hagelzellen`} in Deutschland` : season, short: cm > 0 ? `bis ${de(cm, 1)} cm` : `${cells} Zellen`, kind: 'gemessen' };
    }
    case 'warn': {
      const w = i.warn;
      const lost = w?.failed.length ? `Für ${list(w.failed)} sind die Warnungen gerade nicht abrufbar` : '';
      if (w && w.failed.length >= 3) return { head: 'Warnungen gerade nicht abrufbar', more: 'Das heißt nicht, dass keine gelten. Sieh bitte bei DWD, GeoSphere Austria oder MeteoSchweiz nach', short: 'nicht abrufbar', kind: '', state: 'fehlt' };
      if (!w || !w.loaded) return LOADING;
      if (!w.total) return { head: lost ? 'Keine Warnung in den übrigen Ländern' : 'Keine amtlichen Warnungen', more: lost, short: lost ? 'unvollständig' : 'gerade keine', quiet: !lost, kind: 'amtlich' };
      return { head: w.total === 1 ? 'Eine amtliche Warnung' : `${de(w.total)} amtliche Warnungen`, more: lost || (w.top ? `Höchste Stufe: ${w.top}` : ''), short: w.top ?? `${de(w.total)} Warnungen`, kind: 'amtlich' };
    }
    default: break;
  }
  if (!f) return i.error ? missing(i.error) : LOADING;
  if (id === 'rain') {
    const s = shares(f, 0.1), r = regions(s, 0.33), e = overTowns(f, places);
    const kind = i.minutes === 0 ? 'gemessen' as const : forecast;
    if (!e) return i.error ? missing(i.error) : LOADING;
    const more = e.hi.v >= 0.1 ? `Am stärksten bei ${e.hi.name}: ${WK_SCALES.rain.format(e.hi.v)} mm pro Stunde` : '';
    if (!r.length && Math.max(...s) < 0.05) return { head: 'Fast überall trocken', more, short: 'fast überall trocken', quiet: true, kind };
    if (r.length) return { head: `Regen ${list(r)}`, more, short: r[0], kind };
    return { head: `Einzelne Schauer ${list(regions(s, 0.05).slice(0, 2))}`, more, short: 'einzelne Schauer', kind };
  }
  const e = overTowns(f, places);
  if (!e) return i.error ? missing(i.error) : LOADING;
  const fmt = WK_SCALES[WK_MAPS[id].scale!].format;
  switch (id) {
    case 'temp': {
      const top = overArea(f, places, true);
      const cold = top && top.v < e.lo.v - 2 ? `, auf den Bergen bis ${fmt(top.v)} Grad` : '';
      return { head: `${fmt(e.lo.v)} bis ${fmt(e.hi.v)} Grad`, more: `Am wärmsten in ${e.hi.name}${cold}`, short: `${fmt(e.lo.v)}° bis ${fmt(e.hi.v)}°`, kind: forecast };
    }
    case 'gust': case 'w10': case 'w850': case 'w700': case 'w500': {
      const top = overArea(f, places) ?? e.hi, best = top.v >= e.hi.v ? top : e.hi, v = de(Math.round(best.v));
      const low = id === 'gust' || id === 'w10', h = low ? i.height?.(best.lon, best.lat) ?? null : null;
      const level = WK_MAPS[id].name.replace('in ', '').replace(' m', '');
      return {
        head: id === 'gust' ? `Böen bis ${v} km/h` : id === 'w10' ? `Wind bis ${v} km/h` : `In ${level} Metern bis ${v} km/h`,
        more: low && ((h != null && h > 650) || best.v > e.hi.v * 1.25)
          ? `Am stärksten ${h != null && h > 650 ? 'auf den Bergen ' : ''}bei ${best.name}, in den Orten bis ${de(Math.round(e.hi.v))} km/h` : `Am stärksten bei ${best.name}`,
        short: `bis ${v} km/h`, kind: forecast,
      };
    }
    case 'thunder': return e.hi.v < 25
      ? { head: 'Keine Gewitter in Sicht', more: `${i.minutes ? 'Dann' : 'Jetzt'} nirgends mehr als geringe Gefahr`, short: 'gerade ruhig', quiet: true, kind: forecast }
      : { head: `Gewitter möglich bei ${e.hi.name}`, more: `Gefahr bis ${fmt(e.hi.v)} %`, short: `bis ${fmt(e.hi.v)} %`, kind: forecast };
    case 'lpi': return e.hi.v < 2
      ? { head: 'Keine Blitze erwartet', more: 'Das Modell rechnet zu dieser Zeit keine', short: 'keine erwartet', quiet: true, kind: forecast }
      : { head: `Blitze möglich bei ${e.hi.name}`, more: '', short: `bei ${e.hi.name}`, kind: forecast };
    case 'rot': return e.hi.v < 30
      ? { head: 'Keine drehenden Gewitter', more: 'Kein Verdacht zu dieser Zeit', short: 'gerade ruhig', quiet: true, kind: forecast }
      : { head: `Drehendes Gewitter möglich bei ${e.hi.name}`, more: `Verdacht bis ${fmt(e.hi.v)} %`, short: `bei ${e.hi.name}`, kind: forecast };
    case 'snowd': {
      const r = regions(shares(f, 2), 0.18);
      return { head: r.length ? `Schnee liegt ${list(r)}` : 'Kaum Schnee', more: e.hi.v >= 1 ? `Unter den Orten am meisten in ${e.hi.name}: ${fmt(e.hi.v)} cm` : 'In den Orten liegt keiner', short: r[0] ?? 'kaum Schnee', kind: forecast };
    }
    case 'snowf': return e.hi.v < 1
      ? { head: 'Kaum Neuschnee', more: 'In den Orten weniger als 1 cm', short: 'kaum etwas', quiet: true, kind: forecast }
      : { head: `Bis ${fmt(e.hi.v)} cm Neuschnee`, more: `Am meisten bei ${e.hi.name}`, short: `bis ${fmt(e.hi.v)} cm`, kind: forecast };
    default: return LOADING;
  }
}
