/**
 * Ortsseiten v3 — jeder Satz aus Daten (SEO/GEO 2026, Phase "Ortsseiten individuell").
 *
 * Quellen der Zahlen (alle einmalig geholt, der Build bleibt netzfrei):
 *   data/place-climate.json  Klimanormale 1991–2020 aus 1-km-Rastern (DE: DWD, AT: GeoSphere SPARTACUS);
 *                            CH ohne Eintrag ⇒ Stationsdaten aus `climate.mjs` (siehe fetch-place-climate.mjs)
 *   data/place-terrain.json  Höhenverteilung im 10-km-Umkreis, Rang des Ortes darin, Seenähe
 *   data/place-modules.json  Beziehung zu Seewetter, Pegel, Autobahn, Gletscher (Relevanzregeln im Skript)
 *
 * Regeln:
 *  - Ein Modul-Block erscheint nur, wenn der Ort fachlich passt UND die Zielseite live und indexierbar ist
 *    (`moduleOpen`): Seewetter ja; Autobahnwetter und Gletscher sind vorbereitet, bleiben aber aus, solange
 *    ihre Routen `noindex` sind (Gate C bzw. D in `src/router/routes.ts`).
 *  - Vergleiche zu Nachbarorten nur über der Schwelle und nur, wenn die Höhe sie erklärt (`neighbourFindings`).
 *  - Allgemeine Methodik und Grenzen stehen zentral unter /methodik/ortsseiten/ und /faq/, nicht je Ort.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nearestPlaces, PLACES_NEW, GEONAMES_BASE_SLUGS } from './places.mjs';
import { COMPARE, TERRAIN } from './placeRules.mjs';
import {
  monthlyClimate as stationClimate, MONTHS, CLIMA_YEARS, CLIMA_STATION_COUNT, SUN_REFERENCE_YEAR, sunDay,
} from './climate.mjs';
import { ROUTE_BY_ID } from '../../src/router/routes.ts';
import { SEA_LIVE } from '../../src/sea/seaFlag.ts';
import { ROAD_LIVE } from '../../src/road/roadFlag.ts';
import { ROAD_SEO_MOTORWAYS, roadSeoQuery } from '../../src/road/roadSeo.ts';
import { ROAD_INDEXABLE } from '../../src/router/routes.ts';
import { GLACIER_LIVE } from '../../src/glacier/glacierFlag.ts';

const DATA = join(dirname(fileURLToPath(import.meta.url)), 'data');
const load = (f) => (existsSync(join(DATA, f)) ? JSON.parse(readFileSync(join(DATA, f), 'utf8')) : { places: {}, sources: {} });
const CLIM_FILE = load('place-climate.json');
const TERR_FILE = load('place-terrain.json');
const MODS_FILE = load('place-modules.json');
const CLIM = CLIM_FILE.places, TERR = TERR_FILE.places, MODS = MODS_FILE.places;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n0 = (v) => nf0.format(v);
const n1 = (v) => nf1.format(v);
const COUNTRY_NAME = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' };
const SUM = (a) => a.reduce((s, v) => s + v, 0);

/**
 * Klimaquelle: 1-km-Raster 1991–2020 (DE, AT) statt Stationsmittel. `SEO_RASTER=0` schaltet auf die alten Stationswerte zurück
 * (Rückfall nach Rule 2); die Umstellung ist EIN Schalter, die Rasterdaten bleiben unberührt.
 */
export const RASTER_CLIMATE = process.env.SEO_RASTER !== '0';

// ------------------------------------------------------------------ Modul-Gates

/** Ein Block darf nur verlinken, wenn die Zielseite live UND indexierbar ist. Für Tests erzwingbar: SEO_FORCE_MODULES=road,glacier. */
const FORCED = new Set((process.env.SEO_FORCE_MODULES || '').split(',').filter(Boolean));
const moduleOpen = (id, routeId, live) => FORCED.has(id) || (live && !ROUTE_BY_ID[routeId]?.meta?.noindex);
export const MODULE_OPEN = {
  sea: moduleOpen('sea', 'seewetter', SEA_LIVE),
  road: moduleOpen('road', 'autobahnwetter', ROAD_LIVE),
  glacier: moduleOpen('glacier', 'gletscher', GLACIER_LIVE),
};

// ------------------------------------------------------------------ Klima

/** Einheitliche Klimasicht je Ort: Raster (DE, AT) oder Stationsschätzung (CH). */
export function climateOf(place) {
  const r = RASTER_CLIMATE ? CLIM[place.slug] : undefined;
  let c;
  if (r) {
    const rows = MONTHS.map((month, i) => ({ month, tmax: r.tmax[i], tmin: r.tmin[i], rr: r.rr[i], sun: r.sun[i], wet: r.wet ? r.wet[i] : null }));
    c = { kind: 'raster', src: r.src, rows, days: r.days, cellKm: r.cellKm, rrYear: SUM(r.rr), sunYear: SUM(r.sun), wetYear: r.wet ? SUM(r.wet) : null };
  } else {
    const { rows, nearestKm } = stationClimate(place);
    c = { kind: 'station', src: 'stations', rows: rows.map((x) => ({ month: x.month, tmax: x.tmax, tmin: x.tmin, rr: null, sun: null, wet: x.wetPct })), nearestKm };
  }
  c.warm = c.rows.reduce((a, b) => (b.tmax > a.tmax ? b : a));
  c.cold = c.rows.reduce((a, b) => (b.tmin < a.tmin ? b : a));
  const rainKey = c.kind === 'raster' ? 'rr' : 'wet';
  c.wettest = c.rows.reduce((a, b) => (b[rainKey] > a[rainKey] ? b : a));
  c.driest = c.rows.reduce((a, b) => (b[rainKey] < a[rainKey] ? b : a));
  if (c.kind === 'raster') {
    c.sunniest = c.rows.reduce((a, b) => (b.sun > a.sun ? b : a));
    c.dullest = c.rows.reduce((a, b) => (b.sun < a.sun ? b : a));
  }
  c.meanTemp = SUM(c.rows.map((x) => (x.tmax + x.tmin) / 2)) / 12;
  return c;
}

const NEW_SLUGS = new Set(PLACES_NEW.map((p) => p.slug));
const GEONAMES_SLUGS = new Set([...NEW_SLUGS, ...GEONAMES_BASE_SLUGS]);

/** Grundlage der Stationsschätzung (Schweiz): die drei nächsten Stationen mit Abstand und Höhe und die Höhenkorrektur gegenüber ihrem Mittel. */
const STATIONS = (() => {
  try { return JSON.parse(readFileSync(join(DATA, '..', '..', '..', 'public', 'climaGrid.json'), 'utf8')).stations; } catch { return []; }
})();
const hav = (la1, lo1, la2, lo2) => { const R = Math.PI / 180, h = Math.sin((la2 - la1) * R / 2) ** 2 + Math.cos(la1 * R) * Math.cos(la2 * R) * Math.sin((lo2 - lo1) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
export function stationBasisText(place, c) {
  const near = STATIONS.map((st) => ({ st, km: hav(place.lat, place.lon, st.lat, st.lon) })).sort((a, b) => a.km - b.km).slice(0, 3);
  const nm = (x) => x.st.name.split(' / ')[0].trim();
  const list = near.map((x) => `${nm(x)} (${n0(Math.max(1, Math.round(x.km)))} km${x.st.elev != null ? `, ${n0(x.st.elev)} m` : ''})`).join(', ');
  const first = near[0];
  let corr = '';
  if (first.st.elev != null) {
    const dh = place.ele - first.st.elev;
    const k = -dh * 0.0065;
    corr = Math.abs(dh) < 30
      ? ` ${esc(place.name)} liegt praktisch auf der Höhe der nächsten Station ${esc(nm(first))}.`
      : ` Gegenüber der nächsten Station ${esc(nm(first))} liegt ${esc(place.name)} ${n0(Math.abs(Math.round(dh)))} m ${dh >= 0 ? 'höher' : 'tiefer'}; bei 6,5 K je Kilometer sind das ${k >= 0 ? '+' : '−'}${n1(Math.abs(k))} K.`;
  }
  return `Die Werte sind eine nach Entfernung gewichtete Schätzung aus den drei nächsten von ${CLIMA_STATION_COUNT} Stationen: ${esc(list)}.${corr}`;
}

export const climateSourceLabel = (place) => {
  const r = RASTER_CLIMATE ? CLIM[place.slug] : undefined;
  if (r?.src === 'dwd') return 'Deutscher Wetterdienst (DWD), Klimaraster 1991–2020, 1 km (GeoNutzV)';
  if (r?.src === 'geosphere') return 'GeoSphere Austria, SPARTACUS-Tagesraster 1 km, Normalperiode 1991–2020 (CC BY 4.0)';
  return `DWD-Stationsmessungen via Meteostat, ${CLIMA_YEARS[0]}–${CLIMA_YEARS[1]}`;
};

// ------------------------------------------------------------------ Gelände

/** Lage im Gelände aus der Höhenverteilung im 10-km-Umkreis. */
export function terrainOf(place) {
  const t = TERR[place.slug];
  if (!t) return null;
  const relief = t.p90 - t.p10;
  const lage = relief < TERRAIN.flatReliefM ? 'eben' : t.rank <= TERRAIN.valleyRank ? 'tal' : t.rank >= TERRAIN.crestRank ? 'hoehe' : 'hang';
  return { ...t, relief, lage, above: Math.max(0, t.max - place.ele) };
}

export function terrainSentences(place) {
  const t = terrainOf(place);
  if (!t) return [];
  const lower = Math.round(t.rank * 100), higher = 100 - lower;
  const out = [];
  if (t.lage === 'eben') {
    out.push(`${place.name} liegt im flachen Gelände: Im Umkreis von 10 km liegen 80 % der Fläche zwischen ${n0(t.p10)} und ${n0(t.p90)} m, der Höhenunterschied beträgt nur etwa ${n0(t.relief)} m.`);
  } else {
    const word = { tal: 'eine Tal- oder Beckenlage', hang: 'eine Hanglage', hoehe: 'eine Höhen- oder Kuppenlage' }[t.lage];
    out.push(`Mit ${n0(place.ele)} m liegt ${place.name} höher als ${lower} % und tiefer als ${higher} % des Geländes im 10-km-Umkreis (${n0(t.min)} bis ${n0(t.max)} m, Mittel ${n0(t.mean)} m): ${word}.`);
    if (t.above >= 300) out.push(`Die höchsten Punkte der Umgebung überragen den Ort um ${n0(t.above)} m.`);
  }
  if (t.lake) out.push(t.lake.km <= 1.5 ? `${place.name} liegt am ${t.lake.name}.` : `Das Ufer des ${t.lake.name} liegt rund ${n0(Math.max(1, Math.round(t.lake.km)))} km entfernt.`);
  return out;
}

export const AVALANCHE = {
  DE: { name: 'Lawinenwarndienst Bayern', url: 'https://www.lawinenwarndienst-bayern.de/' },
  AT: { name: 'lawinen.report', url: 'https://www.lawinen.report/' },
  CH: { name: 'SLF', url: 'https://www.slf.ch/' },
};
export const isAlpine = (p) => p.ele >= 800 && (p.country !== 'DE' || p.region === 'Bayern');

// ------------------------------------------------------------------ Module

/** Küste/Seewetter, Autobahn, Gletscher — je nur, wenn passend UND Zielseite offen. */
export function moduleBlocks(place) {
  const m = MODS[place.slug] || {};
  const blocks = [];
  const mentions = [];
  if (m.sea && MODULE_OPEN.sea) {
    const s = m.sea.spot, g = m.sea.gauge;
    const sea = s.region === 'ostsee' ? 'Ostsee' : 'Nordsee';
    const dwdName = (x) => String(x).replace(/Kueste/g, 'Küste').replace(/muendung/g, 'mündung').replace(/Muendung/g, 'Mündung');
    let h = `<p>Der nächste Seewetter-Spot von buscosun an der ${sea} ist <a href="/seewetter/${esc(s.id)}">${esc(s.name)}</a> (${n1(s.km)} km von ${esc(place.name)})` +
      `${s.seaArea ? `, im Seegebiet „${esc(dwdName(s.seaArea))}“` : ''}${s.coast ? ` am Küstenabschnitt „${esc(dwdName(s.coast))}“` : ''} (Gebiete des Deutschen Wetterdienstes).</p>`;
    if (g) h += `<p>Der nächste Pegel des Bundesamts für Seeschifffahrt und Hydrographie (BSH) ist <strong>${esc(g.name)}</strong> (${n1(g.km)} km); sein Wasserstandsverlauf steht auf der <a href="/seewetter/${esc(s.id)}">Seewetter-Seite</a>.</p>`;
    blocks.push({ id: 'sea', h2: `Küste und Seewetter bei ${place.name}`, html: h, sources: g ? ['DWD (Seegebiete, © GeoBasis-DE / BKG)', 'BSH (Pegeldaten, CC BY 4.0)'] : ['DWD (Seegebiete, © GeoBasis-DE / BKG)'] });
    mentions.push({ '@type': 'Place', name: s.name, geo: { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lon }, description: `Seewetter-Spot, ${n1(s.km)} km von ${place.name}` });
    if (g) mentions.push({ '@type': 'Place', name: g.name, geo: { '@type': 'GeoCoordinates', latitude: g.lat, longitude: g.lon }, description: `BSH-Pegel, ${n1(g.km)} km von ${place.name}` });
  }
  if (m.road && MODULE_OPEN.road) {
    const { corridor: c, station: st } = m.road;
    // Phase SA: liegt der Ort an einer Teilstrecke einer der 20 Autobahnen mit eigener Seite (`/autobahnwetter/a8-2`
    // ist keine eigene Seite, `/autobahnwetter/a8` schon), verlinkt der Block zusätzlich die Autobahn-Seite.
    const roadSlug = String(c.road).replace(/\s+/g, '').toLowerCase();
    const ownPage = ROAD_INDEXABLE && ROAD_SEO_MOTORWAYS.some(([s]) => s === roadSlug);
    const roadPage = ownPage && c.id !== roadSlug
      ? ` Alles zur ${esc(c.road)} mit allen Teilstrecken und Messstellen steht auf <a href="/autobahnwetter/${esc(roadSlug)}">Autobahnwetter ${esc(roadSeoQuery(roadSlug))}</a>.`
      : '';
    mentions.push({ '@type': 'Place', name: `Glättemeldeanlage ${st.name}`, geo: { '@type': 'GeoCoordinates', latitude: st.lat, longitude: st.lon } });
    blocks.push({
      id: 'road', h2: `Autobahn bei ${place.name}`,
      html: `<p>Die Autobahn ${esc(c.road)} liegt etwa ${n0(Math.max(1, Math.round(c.km)))} km von ${esc(place.name)} entfernt. Die nächste Glättemeldeanlage des Deutschen Wetterdienstes steht bei „${esc(st.name)}“ an der ${esc(st.road)}${st.roadKm != null ? ` (km ${n1(st.roadKm)})` : ''}, ${n1(st.km)} km entfernt. Fahrbahntemperatur und -zustand zeigt <a href="/autobahnwetter/${esc(c.id)}">Autobahnwetter für die ${esc(c.road)}</a>.${roadPage}</p>`,
      sources: ['DWD (Glättemeldeanlagen, GeoNutzV)', 'BKG DLM250 (Autobahnachsen, dl-de/by-2.0)'],
    });
  }
  if (m.glaciers && MODULE_OPEN.glacier) {
    const list = m.glaciers.slice(0, 3);
    if (list.length) {
      const items = list.map((g) => `<li><a href="/gletscher/${esc(String(g.id).slice(3).replace('_', '-'))}">${esc(g.name)}</a>, ${n0(Math.round(g.km))} km entfernt, ${n1(g.areaKm2)} km² (Bezugsjahr ${esc(g.areaYear)}, ${esc(g.areaSource)})</li>`).join('');
      for (const g of list) mentions.push({ '@type': 'Place', name: g.name, geo: { '@type': 'GeoCoordinates', latitude: g.lat, longitude: g.lon } });
      blocks.push({
        id: 'glacier', h2: `Gletscher in der Nähe von ${place.name}`,
        html: `<p>Im Umkreis von 30 km um ${esc(place.name)} liegen Gletscher ab 0,5 km² Fläche. Die nächsten:</p><ul class="facts">${items}</ul>`,
        sources: list.some((g) => g.country === 'CH') ? ['Gletscherinventare AGI 5 / GI4 / RGI (CC BY)', 'Swiss Glacier Inventory 2023, GLAMOS (doi:10.18750/inventory.sgi2023.r2026, CC BY 4.0)'] : ['Gletscherinventare AGI 5 / GI4 / RGI (CC BY)'],
      });
    }
  }
  return { blocks, mentions };
}

// ------------------------------------------------------------------ Vergleiche (Schwelle: 1 K / 10 % / 15 Tage UND Höhe erklärt es)

const MIN_DH = COMPARE.minHeightDiffM, MIN_DT = COMPARE.minTempDiffK, MIN_DRR = COMPARE.minPrecipRel, MIN_DFROST = COMPARE.minFrostDays, MAX_KM = COMPARE.maxKm;

export function neighbourFindings(place, max = 2) {
  const a = climateOf(place);
  const out = [];
  const used = new Set();
  for (const nb of nearestPlaces(place, 6)) {
    if (out.length >= max) break;
    if (nb.distKm > MAX_KM) continue;
    const b = climateOf(nb);
    if (a.kind !== b.kind) continue;
    const dh = place.ele - nb.ele;
    if (Math.abs(dh) < MIN_DH) continue;
    const higher = dh > 0;
    const hTxt = `${n0(Math.abs(dh))} m ${higher ? 'tiefer' : 'höher'}`;
    const ref = `${nb.name} (${nb.distKm} km entfernt, ${hTxt})`;
    const dT = a.meanTemp - b.meanTemp;
    if (!used.has('t') && Math.abs(dT) >= MIN_DT && (higher ? dT < 0 : dT > 0)) {
      out.push(`Im Jahresmittel ist es in ${place.name} um ${n1(Math.abs(dT))} K ${dT < 0 ? 'kälter' : 'wärmer'} als in ${ref}.`);
      used.add('t');
    }
    if (out.length < max && a.kind === 'raster' && !used.has('rr')) {
      const rel = (a.rrYear - b.rrYear) / b.rrYear;
      if (Math.abs(rel) >= MIN_DRR && (higher ? rel > 0 : rel < 0)) {
        out.push(`Mit rund ${n0(a.rrYear)} mm im Jahr fällt in ${place.name} etwa ${n0(Math.round(Math.abs(rel) * 100))} % ${rel > 0 ? 'mehr' : 'weniger'} Niederschlag als in ${ref}; dort sind es ${n0(b.rrYear)} mm.`);
        used.add('rr');
      }
    }
    if (out.length < max && a.kind === 'raster' && !used.has('f')) {
      const df = a.days.frost - b.days.frost;
      if (Math.abs(df) >= MIN_DFROST && (higher ? df > 0 : df < 0)) {
        out.push(`${place.name} hat im Mittel ${n0(Math.round(Math.abs(df)))} Frosttage ${df > 0 ? 'mehr' : 'weniger'} als ${ref}.`);
        used.add('f');
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ Texte

/** Datenbasierte Fragen — die allgemeinen stehen zentral unter /faq/. */
export function placeFaqsV3(place) {
  const c = climateOf(place);
  const t = terrainOf(place);
  const mods = moduleBlocks(place);
  const f = [];
  if (c.kind === 'raster') {
    f.push({ q: `Wie viel Niederschlag fällt in ${place.name} im Jahr?`, a: `Im Mittel der Jahre 1991 bis 2020 rund ${n0(c.rrYear)} mm. Am meisten fällt im ${c.wettest.month} (${n0(c.wettest.rr)} mm), am wenigsten im ${c.driest.month} (${n0(c.driest.rr)} mm).` });
    f.push({ q: `Wie viele Frost- und Sommertage hat ${place.name}?`, a: `Im Jahresmittel ${n0(Math.round(c.days.frost))} Frosttage (Tiefstwert unter 0 °C), ${n0(Math.round(c.days.ice))} Eistage (Höchstwert unter 0 °C), ${n0(Math.round(c.days.summer))} Sommertage (Höchstwert ab 25 °C) und ${n0(Math.round(c.days.hot))} heiße Tage (ab 30 °C).` });
    f.push({ q: `Wie sonnig ist ${place.name}?`, a: `Rund ${n0(c.sunYear)} Sonnenstunden im Jahr. Am sonnigsten ist der ${c.sunniest.month} mit ${n0(c.sunniest.sun)} Stunden, am trübsten der ${c.dullest.month} mit ${n0(c.dullest.sun)} Stunden.` });
  } else {
    f.push({ q: `In welchem Monat regnet es in ${place.name} am häufigsten?`, a: `Im ${c.wettest.month}: Dort fällt an etwa ${n0(c.wettest.wet)} % der Tage messbarer Niederschlag, im ${c.driest.month} nur an etwa ${n0(c.driest.wet)} %.` });
  }
  f.push({ q: `Wann ist es in ${place.name} am wärmsten und am kältesten?`, a: `Im ${c.warm.month} mit Tagesmaxima um ${n1(c.warm.tmax)} °C, im ${c.cold.month} mit Tiefstwerten um ${n1(c.cold.tmin)} °C. Das Jahresmittel liegt bei etwa ${n1(c.meanTemp)} °C.` });
  const sum = sunDay(place, 5, 21), win = sunDay(place, 11, 21);
  f.push({ q: `Wie lang ist der Tag in ${place.name} im Sommer und im Winter?`, a: `Um den 21. Juni ${sum.dayLength} (Sonnenaufgang ${sum.sunrise}, Sonnenuntergang ${sum.sunset}), um den 21. Dezember ${win.dayLength} (${win.sunrise} bis ${win.sunset} Uhr). Die Mittagssonne steht dann ${n1(sum.noonAltitude)}° bzw. ${n1(win.noonAltitude)}° hoch.` });
  if (t) f.push({ q: `Wie liegt ${place.name} im Gelände?`, a: terrainSentences(place).join(' ') });
  for (const b of mods.blocks) {
    const plain = b.html.replace(/<li>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
    if (b.id === 'sea') f.push({ q: `Wo ist der nächste Seewetter-Spot und Pegel von ${place.name}?`, a: plain });
    if (b.id === 'road') f.push({ q: `Welche Autobahn und Glättemeldeanlage liegt bei ${place.name}?`, a: plain });
    if (b.id === 'glacier') f.push({ q: `Welche Gletscher liegen in der Nähe von ${place.name}?`, a: plain });
  }
  return f;
}

/** Gegenrichtung (E): Orte, deren Seite einen Seewetter-Abschnitt trägt — für die Shell von /seewetter. Leer, solange der Block aus ist. */
export function seaPlaceLinks(places) {
  if (!MODULE_OPEN.sea) return [];
  return places.filter((p) => MODS[p.slug]?.sea).map((p) => ({ slug: p.slug, name: p.name }));
}

/** CC-BY-Vermerk für die Ortsliste (GeoNames); Orte der zweiten Welle, die 60 Orte der Stufe 2 und alle Sammelseiten. */
export const GEONAMES_CREDIT_HTML = 'Ortsliste: <a href="https://www.geonames.org/" rel="noopener">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>, ausgewählt und ergänzt von buscosun, siehe <a href="/methodik/ortsseiten/#ortsliste">Methodik</a>)';
export const geonamesCreditFor = (place) => (GEONAMES_SLUGS.has(place.slug) ? ` ${GEONAMES_CREDIT_HTML}.` : '');

/** Quellen nur für das, was die Seite zeigt. */
export function sourcesLine(place, blocks) {
  const s = [];
  s.push(climateSourceLabel(place));
  s.push('Sonnenzeiten: eigene astronomische Berechnung');
  if (TERR[place.slug]) s.push('Gelände: Mapzen und AWS Terrain Tiles');
  if (TERR[place.slug]?.lake) s.push('Seen: Natural Earth (gemeinfrei)');
  for (const b of blocks) for (const x of b.sources || []) s.push(x);
  return [...new Set(s)].join('; ');
}

export function placeJsonLdExtras(place, blocks) {
  const c = climateOf(place);
  const props = [
    { '@type': 'PropertyValue', name: 'Höhe', value: place.ele, unitCode: 'MTR' },
    { '@type': 'PropertyValue', name: 'Mittlere Jahrestemperatur 1991–2020 (aus Monatsmaxima und -minima)', value: Math.round(c.meanTemp * 10) / 10, unitCode: 'CEL' },
  ];
  if (c.kind === 'raster') {
    props.push({ '@type': 'PropertyValue', name: 'Niederschlag im Jahr (Mittel 1991–2020)', value: Math.round(c.rrYear), unitCode: 'MMT' });
    props.push({ '@type': 'PropertyValue', name: 'Sonnenscheindauer im Jahr (Mittel 1991–2020)', value: Math.round(c.sunYear), unitCode: 'HUR' });
    props.push({ '@type': 'PropertyValue', name: 'Frosttage im Jahr (Mittel 1991–2020)', value: Math.round(c.days.frost) });
  }
  return { additionalProperty: props };
}

export { esc as _esc };
