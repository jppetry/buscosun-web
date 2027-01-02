/**
 * Place page /wetter/<slug>/ (audit/seo-redesign.md): relief of the surroundings, temperature now and for 48 hours
 * (script, citytemp line), the climate as pictures with the numbers below, sun, terrain, neighbours, questions.
 * Every sentence comes from data (placeContent.mjs); general limits are explained once in /methodik/ortsseiten/.
 */
import { PLACES_ALL, nearestPlaces } from './places.mjs';
import { COUNTRIES, crumbsFor } from './regions.mjs';
import { SUN_REFERENCE_YEAR, monthlySun } from './climate.mjs';
import {
  AVALANCHE, climateOf, climateSourceLabel, geonamesCreditFor, isAlpine, moduleBlocks, neighbourFindings, placeFaqsV3, placeJsonLdExtras,
  sourcesLine, stationBasisText, terrainOf, terrainSentences,
} from './placeContent.mjs';
import { SITE, breadcrumbJsonLd, dashboardPermalink, datasetJsonLd, faqJsonLd, headBlock, mapPermalink, placeJsonLd, radarPermalink, webAppJsonLd } from './content.mjs';
import { fireRegionLinkForPlace } from './fireRegions.mjs';
import { regionFile, regionKeyOf } from '../citytemp/placesContract.mjs';
import { LIVE_TEMPS, button, cards, crumbs, esc, faqSection, fitting, foldout, n0, n1, page, placeGrammar, placeName, regionOf, seoTitle } from './ui.mjs';
import { dayBars, dayLight, heightBar, heroPicture, monthTable, reliefImage, yearCharts } from './geoUi.mjs';

const LOCALE = { DE: 'de-DE', AT: 'de-AT', CH: 'de-CH' };
const SUM = (a) => a.reduce((s, v) => s + v, 0);

// ---- Title and description ---------------------------------------------------------------------------------------------

const nameCount = new Map();
for (const p of PLACES_ALL) nameCount.set(placeName(p), (nameCount.get(placeName(p)) ?? 0) + 1);

export function placeMeta(place) {
  const N = placeName(place), R = place.region === N ? '' : place.region;
  const twice = nameCount.get(N) > 1;
  const named = twice ? `${N} (${R})` : N;
  const title = seoTitle(fitting([`Wetter ${named}: heute, morgen und Klima`, `Wetter ${named}: 48 Stunden und Klima`, `Wetter ${named}: heute und Klima`, `Wetter ${named}`], 60));
  const c = climateOf(place);
  const start = placeGrammar(`Temperatur jetzt und für 48 Stunden in ${N} (${R ? `${R}, ` : ''}${n0(place.ele)} m).`);
  const facts = c.kind === 'raster'
    ? [`Dazu das Klima: im ${c.warm.month} bis ${n1(c.warm.tmax)} °C, ${n0(c.rrYear)} mm Regen und ${n0(c.sunYear)} Sonnenstunden im Jahr.`, `Klima: ${n0(c.rrYear)} mm Regen und ${n0(c.sunYear)} Sonnenstunden im Jahr.`, `${n0(c.rrYear)} mm Regen im Jahr.`]
    : [`Dazu das Klima: im ${c.warm.month} bis ${n1(c.warm.tmax)} °C, im ${c.cold.month} nachts um ${n1(c.cold.tmin)} °C, Regentage und Sonnenzeiten.`, `Klima: im ${c.warm.month} bis ${n1(c.warm.tmax)} °C, im ${c.cold.month} nachts um ${n1(c.cold.tmin)} °C.`, `Im ${c.warm.month} bis ${n1(c.warm.tmax)} °C.`];
  return { title, description: fitting(facts.map((f) => `${start} ${f}`)), locale: LOCALE[place.country] };
}

// ---- Neighbours --------------------------------------------------------------------------------------------------------

/**
 * Places that hardly any neighbour list names (summits, edges of the map) get a link from the places closest to them:
 * before, 22 place pages had fewer than three links from other place pages.
 */
const MIN_LINKS = 4;
const extraLinks = (() => {
  const incoming = new Map(PLACES_ALL.map((p) => [p.slug, 0])), near = new Map();
  for (const p of PLACES_ALL) { const list = nearestPlaces(p, 12); near.set(p.slug, list); for (const q of list.slice(0, 6)) incoming.set(q.slug, incoming.get(q.slug) + 1); }
  const extra = new Map();
  for (const p of PLACES_ALL) {
    let want = MIN_LINKS - incoming.get(p.slug);
    for (const q of near.get(p.slug)) {
      if (want <= 0) break;
      if (near.get(q.slug).slice(0, 6).some((x) => x.slug === p.slug) || (extra.get(q.slug)?.length ?? 0) >= 4) continue;
      extra.set(q.slug, [...(extra.get(q.slug) ?? []), { ...p, distKm: q.distKm }]); want--;
    }
  }
  return extra;
})();
const neighbours = (place) => [...nearestPlaces(place, 6), ...(extraLinks.get(place.slug) ?? [])];

// ---- Further reading by kind of place ----------------------------------------------------------------------------------

function readingFor(place, sea, t) {
  if (sea) return ['/wissen/seewetterbericht/', '/wissen/seegang-wellenhoehe/', '/wissen/windboeen-sturm/', '/fuer/segler/'];
  if (isAlpine(place) || t?.above >= 900) return ['/wissen/foehn/', '/wissen/schneefallgrenze/', '/wissen/talwind/', '/fuer/bergsport/'];
  if (t?.lage === 'tal' || t?.lage === 'hang') return ['/wissen/temperaturinversion/', '/wissen/nebel-hochnebel-nebelobergrenze/', '/wissen/kenntage-hitzetage-frosttage/', '/fuer/radsport/'];
  return ['/wissen/gewitter-unwetter/', '/wissen/nebel-hochnebel-nebelobergrenze/', '/wissen/kenntage-hitzetage-frosttage/', '/wissen/modellvergleich-unsicherheit/'];
}

// ---- Sections ----------------------------------------------------------------------------------------------------------

const LAGE = { tal: 'in Tallage', hang: 'in Hanglage', hoehe: 'in Höhenlage', eben: 'im flachen Gelände' };
const SEASONS = [['Winter', 'Dezember bis Februar', [11, 0, 1]], ['Frühling', 'März bis Mai', [2, 3, 4]], ['Sommer', 'Juni bis August', [5, 6, 7]], ['Herbst', 'September bis November', [8, 9, 10]]];

function climateSection(place, c, t) {
  const N = placeName(place), raster = c.kind === 'raster';
  const text = raster
    ? `Der ${c.warm.month} ist mit Höchstwerten um ${n1(c.warm.tmax)} °C der wärmste Monat, im ${c.cold.month} sinkt das Thermometer nachts im Mittel auf ${n1(c.cold.tmin)} °C. Am meisten Niederschlag fällt im ${c.wettest.month} (${n0(c.wettest.rr)} mm), am wenigsten im ${c.driest.month} (${n0(c.driest.rr)} mm). Die meiste Sonne bringt der ${c.sunniest.month} mit ${n0(c.sunniest.sun)} Stunden.`
    : `Der ${c.warm.month} ist mit Höchstwerten um ${n1(c.warm.tmax)} °C der wärmste Monat, im ${c.cold.month} sinkt das Thermometer nachts im Mittel auf ${n1(c.cold.tmin)} °C. Am häufigsten regnet es im ${c.wettest.month}, nämlich an etwa ${n0(c.wettest.wet)} % der Tage, am seltensten im ${c.driest.month} (${n0(c.driest.wet)} %).`;
  const sum = [['Jahresmittel', `${n1(c.meanTemp)} °C`, ''],
    ...(raster ? [['Niederschlag', `${n0(c.rrYear)} mm`, c.wetYear != null ? `an ${n0(c.wetYear)} Tagen ab 1 mm` : ''], ['Sonnenschein', `${n0(c.sunYear)} h`, '']] : [['Wärmster Monat', c.warm.month, `bis ${n1(c.warm.tmax)} °C`], ['Kältester Monat', c.cold.month, `nachts ${n1(c.cold.tmin)} °C`]])];
  const seasons = SEASONS.map(([name, span, idx]) => {
    const rs = idx.map((i) => c.rows[i]), avg = (k) => SUM(rs.map((r) => r[k])) / 3;
    const wet = raster ? `${n0(SUM(rs.map((r) => r.rr)))} mm Niederschlag und ${n0(SUM(rs.map((r) => r.sun)))} Sonnenstunden` : `Regen oder Schnee an ${n0(avg('wet'))} % der Tage`;
    return `<li><b>${name}</b>${span}: am Tag im Mittel ${n1(avg('tmax'))} °C, nachts ${n1(avg('tmin'))} °C, ${wet}.</li>`;
  }).join('');
  const basis = raster ? (t ? `Die Werte gelten für eine Fläche von etwa 1 km Breite, deren mittlere Höhe bei ${n0(t.mean1)} m liegt.` : '') : stationBasisText(place, c);
  return `<section class="in" id="klima"><div class="two"><div><h2>Klima in ${esc(N)} im Jahresverlauf</h2><p class="lead">${esc(text)}</p>
        <dl class="sum">${sum.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}${s ? `<small>${s}</small>` : ''}</dd></div>`).join('')}</dl>
        ${raster ? `<h3>So viele Tage im Jahr</h3>${dayBars(c.days)}<p class="note">Die Balken zeigen den Anteil an 365 Tagen.</p>` : ''}</div>
        <div>${yearCharts(c)}${monthTable(c)}</div></div>
        <ul class="seasons">${seasons}</ul>
        <p class="note">Mittel der Jahre ${raster ? '1991 bis 2020' : '1995 bis 2024'}. Quelle: ${esc(climateSourceLabel(place))}. ${basis} <a href="/methodik/ortsseiten/">So entstehen die Werte</a></p></section>`;
}

function sunTable(sun) {
  const cell = (v) => `<td>${v ?? '–'}</td>`;
  return foldout('Sonnenzeiten als Tabelle', `<div class="tw numt"><table><thead><tr>${['Monat (15.)', 'Aufgang', 'Untergang', 'Tageslänge', 'Goldene Stunde abends', 'Blaue Stunde abends'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${sun.map((r) => `<tr><th scope="row">${r.month}</th>${[r.sunrise, r.sunset, r.dayLength, r.goldenEvening, r.blueEvening].map(cell).join('')}</tr>`).join('')}</tbody></table></div>`);
}
function sunAndTerrain(place, t) {
  const N = placeName(place), sun = monthlySun(place), jun = sun[5], dec = sun[11];
  const shade = t && t.above >= 500 ? ` Berge bis ${n0(t.max)} m im Umkreis können die Sonne früher verdecken.` : '';
  const say = terrainSentences(place).map(esc);
  if (isAlpine(place)) { const a = AVALANCHE[place.country]; say.push(`Den amtlichen Lawinenlagebericht für diese Region gibt der <a href="${a.url}" rel="nofollow noopener">${a.name}</a> heraus.`); }
  return `<section class="band" id="sonne"><div class="in two even"><div><h2>Sonnenzeiten in ${esc(N)}</h2>${dayLight(sun)}<p class="note">Mitte Juni geht die Sonne um ${jun.sunrise} Uhr auf und um ${jun.sunset} Uhr unter, Mitte Dezember scheint sie von ${dec.sunrise} bis ${dec.sunset} Uhr. Der Tag ist dann ${jun.dayLength.replace(' h', '')} beziehungsweise ${dec.dayLength.replace(' h', '')} Stunden lang. Berechnet für ${SUN_REFERENCE_YEAR} in Ortszeit mit Sommerzeit.${shade}</p>${sunTable(sun)}</div>
        ${t ? `<div><h2>Lage im Gelände</h2><p class="lead">${say.join(' ')}</p>${heightBar(place, t)}<p class="note">Höhen im Umkreis von 10 km.</p></div>` : ''}</div></section>`;
}

function unknowns(place, c, t) {
  const N = placeName(place), out = [];
  if (c.kind === 'raster') out.push(c.cellKm
    ? `Das Klimaraster hat für die Lage von ${N} selbst keinen Wert, weil dort Wasser überwiegt. Gezeigt wird die nächste Landfläche des Rasters, ${n1(c.cellKm)} km entfernt.`
    : `Die Klimawerte sind Mittel über eine Fläche von etwa 1 km Breite${t ? `. ${N} liegt auf ${n0(place.ele)} m, diese Fläche im Mittel auf ${n0(t.mean1)} m` : ''}. Einzelne Straßenzüge und Hänge können abweichen.`);
  else out.push(`Die nächste Klimastation liegt rund ${n0(c.nearestKm)} km von ${N} entfernt. Die Klimawerte sind deshalb eine Schätzung und keine Messreihe des Ortes.`);
  if (t && (t.above >= 500 || t.lage === 'tal')) out.push('Kaltluft und Nebel, die sich in Tälern und Becken sammeln, sind in den Klimawerten nicht gesondert abgebildet.');
  return `<section class="in quiet" id="grenzen"><h2>Was wir für ${esc(N)} nicht wissen</h2><p>${out.map(esc).join(' ')} Was für alle Orte gilt, etwa bei Radar, Warnungen und Pollen, steht unter <a href="/methodik/ortsseiten/">So entstehen die Ortsseiten</a>.</p></section>`;
}

// ---- Page --------------------------------------------------------------------------------------------------------------

export function renderPlacePage(place) {
  const N = placeName(place), c = climateOf(place), t = terrainOf(place), meta = placeMeta(place), path = `/wetter/${place.slug}/`;
  if (c.rows.some((r) => !Number.isFinite(r.tmax) || !Number.isFinite(r.tmin))) throw new Error(`place page ${place.slug}: climate values are missing`);
  const faqs = placeFaqsV3({ ...place, name: N }), { blocks, mentions } = moduleBlocks(place), reg = regionOf(place), fire = fireRegionLinkForPlace(place);
  const webPage = { '@context': 'https://schema.org', '@type': 'WebPage', name: meta.title, url: SITE.url + path, inLanguage: 'de', about: { '@type': 'Place', name: N }, primaryImageOfPage: reliefImage(place.slug, 'jpg'), ...(mentions.length ? { mentions } : {}) };
  const head = headBlock({
    title: meta.title, description: meta.description, canonicalPath: path, locale: meta.locale, ogImage: reliefImage(place.slug, 'jpg'),
    jsonLd: [{ ...placeJsonLd({ ...place, name: N }), containedInPlace: { '@type': 'AdministrativeArea', name: place.region }, ...placeJsonLdExtras(place, blocks) }, datasetJsonLd(place), breadcrumbJsonLd(place), faqJsonLd(faqs), webPage, webAppJsonLd()],
  });
  const list = neighbours(place).map((q) => `<li><a href="/wetter/${q.slug}/">${esc(placeName(q))}</a><span>${n0(q.distKm)} km, ${n0(q.ele)} m</span><b>${n1(climateOf(q).meanTemp)} °C</b></li>`).join('');
  const findings = neighbourFindings(place);
  const query = new URLSearchParams([['ort', place.name], ['olat', String(place.lat)], ['olon', String(place.lon)], ['land', place.country.toLowerCase()]]).toString();
  const views = [[mapPermalink(place), 'Wetterkarte', `Regen, Wind und Wolken rund um ${N}`], [`/wetterarchiv?${query}`, 'Wetterarchiv', 'Wie das Wetter an einem bestimmten Tag war'],
    [`/atmosphaere/querschnitt?${query}`, 'Vertikalschnitt', 'Wind und Wolken vom Boden bis in die Höhe'], fire ? [fire.path, fire.label, 'Feuerwetter heute und Brände der Saison'] : ['/tourenplanung', 'Tourenplanung', 'Das Wetter entlang deiner Strecke']];
  const norm = c.rows.map((r) => `${r.tmax.toFixed(1)},${r.tmin.toFixed(1)}`).join(';');
  const where = [place.region === N ? COUNTRIES[place.country].name : place.region, `${n0(place.ele)} m`, t ? LAGE[t.lage] : ''].filter(Boolean).join(', ');
  return page({
    head, active: 'orte', attrs: ` data-place="${place.slug}" data-file="${regionFile(regionKeyOf(place)).replace(/^places\//, '')}" data-norm="${norm}"`,
    preload: `\n    <link rel="preconnect" href="https://cdn.buscosun-data.com">\n    <link rel="preload" as="fetch" crossorigin href="${LIVE_TEMPS}${regionFile(regionKeyOf(place)).replace(/^places\//, '')}">`,
    sources: `Quellen dieser Seite: ${esc(sourcesLine(place, blocks))}; Landbedeckung im Bild: ESA WorldCover 2021 (CC BY 4.0).${geonamesCreditFor(place)}`,
    main: `      <section class="hero">${heroPicture(place)}<div class="in">${crumbs(crumbsFor(place).slice(1).map((x, i, a) => (i === a.length - 1 ? { ...x, name: N } : x)))}<h1${N.length > 13 ? ' class="long"' : ''}>Wetter ${esc(N)}</h1><p class="where">${esc(where)}</p>
        <p class="now" aria-live="polite">Die aktuelle Temperatur wird geladen.</p><p class="btns">${button(dashboardPermalink(place), 'Ganze Vorhersage öffnen')}${button(radarPermalink(place), 'Regenradar', true)}</p></div></section>
      <section class="band next" id="temperatur"><div class="in"><h2>Temperatur in ${esc(N)} heute und morgen</h2><div class="curve"><p class="off">Der Verlauf der nächsten 48 Stunden wird geladen.</p></div><p class="note">Stündlich erneuert, aus mehreren Wettermodellen und Messwerten.</p>${foldout('Alle 48 Stunden als Liste', '').replace('<details class="tab"', '<details class="tab" hidden')}<noscript><p>Ohne JavaScript steht die Vorhersage nur in der App.</p></noscript></div></section>
      ${climateSection(place, c, t)}
      ${sunAndTerrain(place, t)}
      ${blocks.length ? `<section class="in" id="umland"><div class="mods">${blocks.map((b) => `<div><h2>${esc(b.h2.replace(place.name, N))}</h2>${b.html}</div>`).join('')}</div></section>` : ''}
      <section class="in" id="umgebung"><h2>Wetter in der Umgebung</h2>${findings.length ? `<p class="lead">${findings.map(esc).join(' ')}</p>` : ''}<ul class="near cols">${list}</ul><p class="note">Rechts das Jahresmittel der Temperatur.${reg ? ` Alle Orte im Vergleich: <a href="${reg.path}">Wetter in ${esc(reg.name)}</a>` : ''}</p></section>
      ${faqSection(`Häufige Fragen zum Wetter in ${N}`, faqs)}
      <section class="band"><div class="in"><h2>Mehr zu ${esc(N)}</h2>${cards(views)}</div></section>
      <section class="in"><h2>Wetterwissen für diese Lage</h2>${cards(readingFor(place, blocks.some((b) => b.id === 'sea'), t))}</section>
      ${unknowns(place, c, t)}`,
  });
}
