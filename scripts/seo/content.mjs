/**
 * Pure Content-/Meta-/JSON-LD-Builder für die Geo-Seiten + Home (build-only).
 *
 * Erzeugt deterministisch semantisches HTML aus dem Ortsmodell. Keine
 * Live-Wetterzahlen (wären sofort veraltet) — stabile, aus echten Attributen
 * abgeleitete Faktentexte + Verweis auf die Live-App. Ehrlich, GEO-zitierbar.
 */

import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { nearestPlaces, toSlug } from './places.mjs';
import { crumbsFor } from './regions.mjs';
// Phase 3: Orte der zweiten Welle stehen nicht in der Ortstabelle der App (`placeSlugs.json`); ihr Karten-Link trägt den Ort
// in der Query — exakt so, wie ihn `mapPathForPlace` für einen freien Ort schreibt (`verify:routing` prüft die Parität).
import { mapPathForPlaceDefault, buildRadarUrl } from '../../src/router/urlState.ts';
import { DASH_VIEW_KEY, DASH_VIEW_DASHBOARD } from '../../src/dashboard/viewKey.ts';
const TABLE_SLUGS = new Set(JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'router', 'placeSlugs.json'), 'utf8')).map((r) => r[0]));
const freePlace = (p) => ({ name: p.name, lat: p.lat, lon: p.lon, country: p.country });
import { climateSection, sunSection, unknownsSection, climateHighlights, placeDescription, CLIMA_YEARS } from './climate.mjs';
import {
  climateOf, climateSourceLabel, placeLeadV3, placeDescriptionV3, lageSection, climateSectionV3, sunSectionV3, placeFaqsV3,
  unknownsSectionV3, moduleBlocks, neighbourFindings, sourcesLine, geonamesCreditFor, placeJsonLdExtras, seaPlaceLinks,
} from './placeContent.mjs';
import { verificationMetaTags } from './verification.mjs';
// Phase WBS: Ortsseiten verlinken die Waldbrand-Seite ihres Bundeslands/Kantons (nur, wenn es sie gibt).
import { fireRegionLinkForPlace } from './fireRegions.mjs';

const OG_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'og');
/** SEO/GEO 2026 (E4): eigenes OG-Bild nur, wenn die PNG existiert — sonst die Bereichs-Karte (E10 erzeugt die Bilder). */
// SH6: welche App-Karte zu Route/Sub-Route gehoert, sagt EINE Regel — dieselbe,
// die der Renderer, die Edge Function und der Verifier benutzen.
import { ogCardPath } from '../../src/share/ogCard.ts';
import { routeText } from '../../src/seo/routeTexts.ts';
import { ROUTE_BY_ID, metaForPath } from '../../src/router/routes.ts';
import { ROUTE_LEADS } from '../../src/router/routeLeads.ts';
// Phase SA (audit/seo-autobahnwetter.md): Zahlen je Autobahn für die Übersicht der Autobahnwetter-Shell (nur Build, nie Bundle).
import { ROAD_SEO_FACTS, ROAD_SEO_STATE_NAME } from '../../src/road/roadSeoFacts.ts';
// Phase SS (audit/seewetter-seo.md): Steckbriefe der Seewetter-Spots für das Verzeichnis auf /seewetter.
import { SEA_SPOT_FACTS } from '../../src/sea/seaSpotFacts.ts';
import { dwdName } from '../../src/sea/seaSeoText.ts';

export const ogImageOr = (slug, fallback) => (existsSync(join(OG_DIR, `${slug}.png`)) ? `/og/${slug}.png` : fallback);

export const SITE = {
  name: 'buscosun',
  // Kanonische Origin. Entscheidung O-03 (Jan, 2026-08-01): buscosun.com —
  // der Betrieb (Warm-Crons, Edge-Cache, Manifeste, Repo-Variable SITE_URL) und
  // die Kontaktadresse liegen bereits dort. Einzige Quelle für Canonicals,
  // JSON-LD, OG-URLs und Sitemaps; bei Änderung hier UND in robots.txt/llms.txt.
  url: 'https://buscosun.com',
  tagline: 'Wetter für Deutschland, Österreich & die Schweiz',
  description: 'DACH-Wetter aus amtlichen Quellen (DWD · GeoSphere · MeteoSwiss), höhenkorrigiert und ohne Tracker: interaktive Karte, Regenradar, Tourenplanung, 6-Stunden-Nowcast, Atmosphäre, Lawinen-Deeplinks und mehr.',
};

const FLAG = { DE: '🇩🇪', AT: '🇦🇹', CH: '🇨🇭' };
const COUNTRY_NAME = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' };
const LOCALE = { DE: 'de-DE', AT: 'de-AT', CH: 'de-CH' };

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 4 Nachkommastellen ohne Nachlauf-Nullen — identisch zu `fmt(r4(…), 4)` in src/router/urlState.ts. */
const coord4 = (n) => {
  const s = (Math.round(n * 1e4) / 1e4).toFixed(4);
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};

/**
 * Deep link into the app at the place: the weather map with its own start settings (precipitation + wind active,
 * Jan 2026-11-13 — before: temperature only). Built by `mapPathForPlaceDefault` of src/router/urlState.ts itself, so
 * there is no hand-typed second version to drift (lesson V-80). The place is a readable slug in the path (SH1); for
 * the places of the table the slug carries name, point and country, only a country other than DE is written.
 */
export function mapPermalink(place, extra = []) {
  const slug = TABLE_SLUGS.has(place.slug) ? { slug: place.slug, inTable: true } : { slug: toSlug(place.name), inTable: false };
  return mapPathForPlaceDefault(freePlace(place), slug, extra);
}

/** The same place in the dashboard view (`ansicht=dashboard`). */
export function dashboardPermalink(place) {
  return mapPermalink(place, [[DASH_VIEW_KEY, DASH_VIEW_DASHBOARD]]);
}

/** Höhenband (Richtwert) aus der Höhe. */
function elevationBand(ele) {
  if (ele >= 1500) return 'Hochgebirgslage';
  if (ele >= 800) return 'Berglage';
  if (ele >= 400) return 'Hügel-/Mittelgebirgslage';
  return 'Tieflage';
}

const COASTAL_REGIONS = new Set(['Schleswig-Holstein', 'Mecklenburg-Vorpommern', 'Bremen', 'Hamburg']);
function isAlpine(place) {
  return place.ele >= 800 && (place.country !== 'DE' || place.region === 'Bayern');
}

/** Datenquellen je Land (ehrlich, deckungsgleich mit der App). */
function sourcesFor(country) {
  if (country === 'DE') return 'DWD (ICON-D2/MOSMIX, RADOLAN-RV, Satelliten-Blitze, UV, Pollen, amtliche Warnungen)';
  if (country === 'AT') return 'GeoSphere Austria (C-LAEF, INCA, TAWES) + ICON-D2 im Grenzbereich';
  return 'MeteoSwiss (SMN, rzc-Radar) + GeoSphere C-LAEF + ICON-D2 im Grenzbereich';
}

/** Aus echten Attributen abgeleitete Faktensätze (kein Live-Wert). */
export function placeFacts(place) {
  const facts = [];
  facts.push(`${place.name} liegt in ${place.region} (${COUNTRY_NAME[place.country]}) auf rund ${place.ele} m Höhe — eine ${elevationBand(place.ele)}.`);
  facts.push(`Die Wettervorhersage für ${place.name} stützt sich auf ${sourcesFor(place.country)} und wird mit einem digitalen Geländemodell höhenkorrigiert.`);
  if (isAlpine(place)) {
    facts.push(`Aufgrund der Höhenlage sind Schneefallgrenze, Höhenwind und – im Alpenraum – Föhn für ${place.name} relevant; buscosun erkennt Föhnlagen heuristisch.`);
  }
  if (COASTAL_REGIONS.has(place.region)) {
    facts.push(`In der küstennahen Lage von ${place.name} bestimmen Wind, Böen und Seewettereinfluss das Tagesgeschehen.`);
  }
  if (place.country === 'DE') {
    facts.push(`Für ${place.name} stehen UV-Index, Pollenflug und amtliche DWD-Unwetterwarnungen zur Verfügung.`);
  } else {
    facts.push(`UV wird für ${place.name} per Klarhimmel-Modell geschätzt; Pollen sind optional über Open-Meteo/CAMS zuschaltbar (kein amtlicher AT/CH-Feed).`);
  }
  return facts;
}

/** Kurzes Quellen-Label je Land (für den Lead). */
function shortSource(country) {
  if (country === 'DE') return 'DWD (ICON-D2, MOSMIX, RADOLAN)';
  if (country === 'AT') return 'GeoSphere Austria (C-LAEF, INCA) + ICON-D2';
  return 'MeteoSwiss (Radar) + GeoSphere C-LAEF + ICON-D2';
}

/** Extrahierbarer 40–60-Wort-Direktantwort-Lead (GEO). Nur stabile Fakten. */
export function placeLead(place) {
  const base =
    `Das Wetter für ${place.name} (${place.region}, ${COUNTRY_NAME[place.country]}, rund ${place.ele} m — ${elevationBand(place.ele)}) ` +
    `zeigt buscosun höhenkorrigiert aus amtlichen Quellen: ${shortSource(place.country)}. ` +
    `Temperaturen werden über ein digitales Geländemodell auf die tatsächliche Höhe umgerechnet; Karte, Stundenverlauf und 6-Stunden-Nowcast sind kostenlos und ohne Tracker abrufbar.`;
  const alpine = isAlpine(place)
    ? ` Für die Höhenlage von ${place.name} sind zudem Schneefallgrenze, Höhenwind und – im Alpenraum – Föhn relevant.`
    : '';
  return base + alpine;
}

/** Zitierbare FAQ (GEO) — klar beantwortbare Fragen. */
export function placeFaqs(place) {
  const faqs = [];
  faqs.push({
    q: `Woher kommen die Wetterdaten für ${place.name}?`,
    a: `Aus amtlichen Quellen: ${sourcesFor(place.country)}. Die Werte werden für die Höhe von ${place.name} (rund ${place.ele} m) korrigiert.`,
  });
  faqs.push({
    q: `Ist die Vorhersage für ${place.name} höhenkorrigiert?`,
    a: `Ja. buscosun rechnet die Temperatur über ein digitales Geländemodell und eine ortsabhängige Lapse-Rate auf die tatsächliche Höhe von ${place.name} um.`,
  });
  faqs.push({
    q: `Gibt es eine Pollenvorhersage für ${place.name}?`,
    a: place.country === 'DE'
      ? `Ja, für ${place.name} liefert der DWD-Pollenflug-Gefahrenindex Werte für die wichtigsten Arten.`
      : `Für ${place.name} gibt es keinen amtlichen Pollen-Feed; optional lässt sich eine CAMS-Pollenvorhersage (Open-Meteo) zuschalten.`,
  });
  if (isAlpine(place)) {
    faqs.push({
      q: `Zeigt buscosun den Lawinenlagebericht für ${place.name}?`,
      a: `buscosun modelliert keine Lawinengefahr, verlinkt aber für ${place.name} direkt den amtlichen Lawinenlagebericht (${place.country === 'CH' ? 'SLF' : place.country === 'AT' ? 'lawinen.report' : 'Lawinenwarndienst Bayern'}) sowie den europäischen EAWS-Dienst.`,
    });
  }
  faqs.push({
    q: `Kostet buscosun etwas?`,
    a: `Nein. buscosun ist kostenlos nutzbar, setzt keine Tracker ein und funktioniert direkt im Browser.`,
  });
  return faqs;
}

export function metaFor(place) {
  const title = `Wetter ${place.name} — ${place.region} | ${SITE.name}`;
  // SEO/GEO 2026 (E8): eigene Description je Ort. Vorher stand auf allen 138 Seiten derselbe
  // Satz — für Google ein Duplikat-Signal, für einen Menschen ohne Informationswert. Die
  // Klimakennzahlen unterscheiden die Orte inhaltlich, nicht nur durch den Namen.
  const description = placeDescriptionV3(place);
  return { title, description, locale: LOCALE[place.country] };
}

// --- JSON-LD ----------------------------------------------------------------

/** Stabile Entitäts-Kennungen (SEO/GEO 2026, E3): EIN Betreiber, EINE Website — jede Seite
 *  definiert beide Knoten kompakt und referenziert sie per `{ "@id" }` (Google löst @id nur
 *  innerhalb derselben Seite auf). `linkEntities()` ersetzt eingebettete Organization/WebSite-
 *  Objekte automatisch durch Referenzen, `verify-seo` prüft Definition und Auflösung. */
export const ORG_ID = SITE.url + '/#organization';
export const SITE_ID = SITE.url + '/#website';
export const APP_ID = SITE.url + '/#app';

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE_ID,
    name: SITE.name, url: SITE.url + '/', inLanguage: 'de',
    description: SITE.description,
    publisher: { '@id': ORG_ID },
  };
}

/** CollectionPage + Entitäten für Hubs, die ihren Head selbst bauen (/wetter/). */
export function collectionPageScripts(name, path, description, dateModified) {
  return `${jsonLdScript({ '@context': 'https://schema.org', '@type': 'CollectionPage', name, url: SITE.url + path, description, inLanguage: 'de', ...(dateModified ? { dateModified } : {}) })}
    ${entityScripts()}`;
}

/** Beide Entitäts-Knoten als Script-Blöcke (auf jeder Seite genau einmal). */
export function entityScripts() {
  return `${jsonLdScript(organizationJsonLd())}\n    ${jsonLdScript(websiteJsonLd())}`;
}

const PART_TYPES = new Set(['WebPage', 'CollectionPage', 'AboutPage', 'Article', 'TechArticle', 'NewsArticle', 'SoftwareApplication', 'Dataset', 'FAQPage', 'WebApplication', 'CreativeWork', 'DefinedTermSet']);
function linkEntities(obj, top = true) {
  if (Array.isArray(obj)) return obj.map((x) => linkEntities(x, false));
  if (!obj || typeof obj !== 'object') return obj;
  if (!top) {
    if (obj['@type'] === 'Organization' && obj.name === SITE.name) return { '@type': 'Organization', '@id': ORG_ID };
    if (obj['@type'] === 'WebSite' && (obj['@id'] === SITE_ID || obj.url === SITE.url + '/')) return { '@type': 'WebSite', '@id': SITE_ID };
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = linkEntities(v, false);
  if (top && PART_TYPES.has(out['@type']) && !out.isPartOf && out['@id'] !== SITE_ID) out.isPartOf = { '@id': SITE_ID };
  return out;
}

export function webAppJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': APP_ID,
    publisher: { '@id': ORG_ID },
    name: SITE.name,
    url: SITE.url + '/',
    applicationCategory: 'Weather',
    operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    description: SITE.description,
    inLanguage: ['de-DE', 'de-AT', 'de-CH'],
    featureList: ['2D-Wetterkarte', 'Tourenplanung', '6-Stunden-Nowcast', 'Vertikalschnitt der Atmosphäre', 'Wetterhistorie'],
  };
}

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org', '@type': 'Organization', '@id': ORG_ID,
    name: SITE.name, url: SITE.url + '/',
    logo: { '@type': 'ImageObject', url: SITE.url + '/icon-512.png', width: 512, height: 512 },
    description: SITE.description,
    knowsAbout: ['Wettervorhersage', 'Regenradar', 'Höhenkorrektur', 'Föhn', 'Waldbrandgefahr', 'DACH-Wetter'],
    areaServed: ['DE', 'AT', 'CH'],
  };
}

export function placeJsonLd(place) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Place',
    name: place.name,
    address: { '@type': 'PostalAddress', addressRegion: place.region, addressCountry: place.country },
    geo: { '@type': 'GeoCoordinates', latitude: place.lat, longitude: place.lon, elevation: place.ele },
  };
}

/** Dataset-JSON-LD: höhenkorrigierte Vorhersage je Ort, ehrliche Quellen-/
 *  Lizenzangabe (DWD: GeoNutzV — Rechtshinweis-Seite des DWD; AT/CH: CC BY 4.0). Macht die
 *  Datenbasis GEO-/Rich-Result-lesbar. Die frühere DWD-URL antwortete 404 (SEO-AUDIT 2026-09-04). */
export function datasetJsonLd(place) {
  const license = place.country === 'DE'
    ? 'https://www.dwd.de/DE/service/rechtliche_hinweise/rechtliche_hinweise_node.html'
    : 'https://creativecommons.org/licenses/by/4.0/';
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `Höhenkorrigierte Wettervorhersage ${place.name}`,
    description: `Vorhersage- und Standortdaten für ${place.name} (${place.region}, ${COUNTRY_NAME[place.country]}, rund ${place.ele} m), höhenkorrigiert über ein digitales Geländemodell. Quellen: ${sourcesFor(place.country)}; Klima: ${climateSourceLabel(place)}.`,
    url: `${SITE.url}/wetter/${place.slug}/`,
    license,
    isAccessibleForFree: true,
    // E8: Die Seite trägt eine Klimatologie aus Stationsdaten — der Zeitraum gehört ausgewiesen.
    temporalCoverage: climateOf(place).kind === 'raster' ? '1991/2020' : `${CLIMA_YEARS[0]}/${CLIMA_YEARS[1]}`,
    creator: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
    spatialCoverage: {
      '@type': 'Place',
      name: place.name,
      geo: { '@type': 'GeoCoordinates', latitude: place.lat, longitude: place.lon, elevation: place.ele },
    },
    inLanguage: LOCALE[place.country],
  };
}

export function breadcrumbJsonLd(place) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbsFor(place).map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE.url + c.path })),
  };
}

export function faqJsonLd(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

function jsonLdScript(obj) {
  return `<script type="application/ld+json">${JSON.stringify(linkEntities(obj))}</script>`;
}

// --- HTML-Rendering ---------------------------------------------------------

// hreflang bewusst entfernt (SEO/GEO 2026, E1): es gibt je Seite genau EINE URL —
// de-DE/de-AT/de-CH auf dieselbe Adresse waren ein No-op und Rauschen im
// GSC-Bericht „Internationale Ausrichtung". Zurück, sobald es eine echte
// Sprachvariante gibt (O-05). `<html lang="de">` bleibt.

// Default OG/Twitter image when a page type forgets to pass one. MUST be a
// raster (PNG/JPG/WebP) — social + Discover never render SVG, so we fall back to
// the branded home hero, NOT the og.svg placeholder. verify-seo.mjs additionally
// hard-fails on any SVG og:image, so this can never regress silently.
export const DEFAULT_OG_IMAGE = '/og/home.png';

export function headBlock({ title, description, canonicalPath, locale, ogImage, jsonLd, noindex, ogTitle }) {
  const url = SITE.url + canonicalPath;
  const ogt = ogTitle || title;
  return `    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />${noindex ? '\n    <meta name="robots" content="noindex, follow" />' : ''}
    <link rel="canonical" href="${url}" />
    <link rel="icon" type="image/svg+xml" href="/icon.svg" />
    <meta name="theme-color" content="#2C2A26" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE.name}" />
    <meta property="og:title" content="${escapeHtml(ogt)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:locale" content="${(locale || 'de-DE').replace('-', '_')}" />
    <meta property="og:image" content="${SITE.url}${ogImage || DEFAULT_OG_IMAGE}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(ogt)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${SITE.url}${ogImage || DEFAULT_OG_IMAGE}" />
    <!-- E10c: Auto-Discovery des Feeds. Er existierte, aber keine Seite verwies darauf —
         Feed-Reader und Aggregatoren konnten ihn deshalb nicht finden. -->
    <link rel="alternate" type="application/rss+xml" title="buscosun — Wetterwissen &amp; Wetterlagen" href="/feed.xml" />
    ${jsonLd.map(jsonLdScript).join('\n    ')}
    ${entityScripts()}`;
}

export const PAGE_CSS = `:root{--sand:#FAF6EA;--ink:#2C2A26;--stone:#5C5447;--terra:#C97B47;--terra-ink:#96521F;--border:#E0D6BE}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--sand);color:var(--ink);line-height:1.6}
.wrap{max-width:760px;margin:0 auto;padding:2rem 1.25rem 4rem}
a{color:var(--terra-ink)}nav.bc{font-size:.85rem;color:var(--stone);margin-bottom:1.5rem}nav.bc a{color:var(--stone)}
h1{font-size:2rem;margin:.2rem 0 .3rem}.sub{color:var(--stone);margin:0 0 .6rem}
p.lead{font-size:1.05rem;margin:0 0 1.2rem}
.cta{display:inline-block;background:var(--ink);color:#fff;text-decoration:none;font-weight:600;padding:.7rem 1.2rem;border-radius:999px;margin:.5rem 0 1.5rem}
.cta:hover{background:var(--terra)}
.cta-row{display:flex;flex-wrap:wrap;gap:.5rem;margin:.5rem 0 1.5rem}.cta-row .cta{margin:0}
.cta-alt{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 2px var(--ink)}.cta-alt:hover{color:#fff;box-shadow:none}
section{margin:1.8rem 0}h2{font-size:1.2rem;border-bottom:1px solid var(--border);padding-bottom:.3rem}
ul.facts{padding-left:1.1rem}details{border:1px solid var(--border);border-radius:10px;padding:.6rem .9rem;margin:.5rem 0;background:#fff}
summary{font-weight:600;cursor:pointer}.links{display:flex;flex-wrap:wrap;gap:.5rem}
.links a{display:inline-block;background:#fff;border:1px solid var(--border);border-radius:999px;padding:.35rem .8rem;text-decoration:none;color:var(--ink);font-size:.9rem}
footer{margin-top:3rem;font-size:.8rem;color:var(--stone);border-top:1px solid var(--border);padding-top:1rem}
table{border-collapse:collapse;width:100%;font-size:.88rem;margin:.6rem 0;background:#fff}
th,td{text-align:left;padding:.4rem .55rem;border-bottom:1px solid var(--border)}
th{font-weight:600;background:rgba(224,214,190,.35)}
td+td,th+th{text-align:right}
p.note{font-size:.85rem;color:var(--stone)}`;

/**
 * Vollständige statische Geo-Seite (semantisch, crawlbar, GEO-zitierbar).
 *
 * Ortsseiten v3: Jeder Satz ist aus Daten abgeleitet (`placeContent.mjs`); Allgemeines steht zentral unter
 * /methodik/ortsseiten/ und /faq/. Module (Seewetter, Autobahn, Gletscher) erscheinen nur, wenn der Ort passt
 * und die Zielseite live und indexierbar ist.
 */
export function renderPlacePage(place) {
  const meta = metaFor(place);
  const canonicalPath = `/wetter/${place.slug}/`;
  const faqs = placeFaqsV3(place);
  const neighbors = nearestPlaces(place, 6);
  const mods = moduleBlocks(place);
  const findings = neighbourFindings(place);
  const pageUrl = `${SITE.url}${canonicalPath}`;
  const webPage = mods.mentions.length
    ? { '@context': 'https://schema.org', '@type': 'WebPage', name: meta.title, url: pageUrl, about: { '@type': 'Place', name: place.name }, mentions: mods.mentions }
    : null;
  const head = headBlock({
    title: meta.title, description: meta.description, canonicalPath, locale: meta.locale,
    ogImage: '/og/wetter-default.png',
    jsonLd: [
      { ...placeJsonLd(place), containedInPlace: { '@type': 'AdministrativeArea', name: place.region }, ...placeJsonLdExtras(place, mods.blocks) },
      datasetJsonLd(place), breadcrumbJsonLd(place), faqJsonLd(faqs), webPage, webAppJsonLd(),
    ].filter(Boolean),
  });

  const faqItems = faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n      ');
  const neighborLinks = neighbors.map((n) => `<a href="/wetter/${n.slug}/">${escapeHtml(n.name)} <span>(${n.distKm} km)</span></a>`).join('\n        ');
  const compare = findings.length ? `<p>${findings.map(escapeHtml).join(' ')}</p>\n        ` : '';
  // E8: Vorher zeigten alle sechs Knöpfe auf „/" — sechs identische Links ohne Ziel.
  // Jetzt führt jeder in die passende Ansicht, wo möglich mit dem Ort in der Query.
  const placeQuery = new URLSearchParams([
    ['ort', place.name], ['olat', coord4(place.lat)], ['olon', coord4(place.lon)], ['land', String(place.country).toLowerCase()],
  ]).toString();
  const featureLinks = [
    ['Wetterkarte', mapPermalink(place)],
    // SH1: Das Regenradar trägt den Ort wie die Wetterkarte als Pfad-Slug
    // (`/regenradar/muenchen`). Die übrigen Ansichten bekommen ihre Slug-Form in
    // SH3–SH5, wenn ihr Zustand vom Fragment in die Query wandert.
    ['Regenradar', TABLE_SLUGS.has(place.slug) ? `/regenradar/${place.slug}` + (String(place.country).toLowerCase() === 'de' ? '' : `?land=${String(place.country).toLowerCase()}`) : buildRadarUrl(freePlace(place), { slug: toSlug(place.name), inTable: false }, null)],
    ['Wetter entlang einer Tour', '/tourenplanung'],
    ['Atmosphäre & Höhenwind', `/atmosphaere/querschnitt?${placeQuery}`],
    ['Wetterarchiv & Klima', `/wetterarchiv?${placeQuery}`],
    ['Waldbrandgefahr', '/waldbrand'],
    ...(fireRegionLinkForPlace(place) ? [[escapeHtml(fireRegionLinkForPlace(place).label), fireRegionLinkForPlace(place).path]] : []),
  ].map(([label, href]) => `<a href="${href}">${label}</a>`).join(' · ');
  const knowledgeLinks = relevantExplainersFor(place, EXPLAINERS, 3)
    .map((e) => `<a href="/wissen/${e.slug}/">${escapeHtml(e.title)}</a>`).join('\n        ');
  const moduleHtml = mods.blocks.map((b) => `      <section>\n        <h2>${escapeHtml(b.h2)}</h2>\n        ${b.html}\n      </section>\n`).join('\n');

  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
body{background:var(--sand) url(/seo-bg-dach.svg) no-repeat center top/max(100vw,1300px) auto}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen">${crumbsFor(place).map((c, i, a) => (i === a.length - 1 ? escapeHtml(c.name) : `<a href="${c.path}">${escapeHtml(c.name)}</a>`)).join(' › ')}</nav>
      <h1>Wetter ${escapeHtml(place.name)}</h1>
      <p class="sub">${FLAG[place.country]} ${escapeHtml(place.region)} · ${COUNTRY_NAME[place.country]} · rund ${place.ele} m</p>
      <p class="lead">${escapeHtml(placeLeadV3(place))}</p>
      <p class="cta-row"><a class="cta" href="${escapeHtml(dashboardPermalink(place))}">Wetter-Dashboard für ${escapeHtml(place.name)}</a> <a class="cta cta-alt" href="${escapeHtml(mapPermalink(place))}">Interaktive Wetterkarte für ${escapeHtml(place.name)}</a></p>

${lageSection(place)}
${climateSectionV3(place)}${sunSectionV3(place)}${moduleHtml}
      <section>
        <h2>Häufige Fragen zum Wetter in ${escapeHtml(place.name)}</h2>
        ${faqItems}
        <p class="note">Allgemeine Fragen zu Datenquellen, Höhenkorrektur und Kosten beantwortet die <a href="/faq/">zentrale FAQ</a>.</p>
      </section>

${unknownsSectionV3(place)}
      <section>
        <h2>Wetter in der Umgebung</h2>
        ${compare}<div class="links">
        ${neighborLinks}
        </div>
      </section>

      <section>
        <h2>Wetterwissen für ${escapeHtml(place.name)}</h2>
        <div class="links">
        ${knowledgeLinks}
        </div>
      </section>

      <p class="note">Weiter mit ${escapeHtml(place.name)}: ${featureLinks}</p>

      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. Quellen dieser Seite: ${escapeHtml(sourcesLine(place, mods.blocks))}.${geonamesCreditFor(place)} Keine Tracker, keine Werbung.
        Hinweis: Diese Seite nennt stabile Standort-Fakten; aktuelle Messwerte und Vorhersagen liefert die interaktive App. buscosun gibt keine amtlichen Warnungen heraus.
      </footer>
    </main>
  </body>
</html>
`;
}

/** Crawlbarer Inhalts-Block, der in #root der Home-index.html injiziert wird
 *  (React ersetzt ihn beim Mount — inhaltsgleich, kein Cloaking). */
/** Querverweise einer Funktionsseite auf verwandte Ansichten; Ziele hinter `noindex` fallen bis zur Freigabe weg. */
function seeAlsoSection(tool) {
  const open = (tool.seeAlso || []).filter((l) => !metaForPath(l.href.replace(/\/$/, '')).noindex || l.href.startsWith('/wetter/') || l.href.startsWith('/funktionen/') || l.href.startsWith('/fuer/'));
  if (!open.length) return '';
  return `      <section>\n        <h2>Passend dazu</h2>\n        <div class="links">\n        ${open.map((l) => `<a href="${l.href}">${escapeHtml(l.label)}</a>`).join('\n        ')}\n        </div>\n      </section>\n`;
}

/** Die Nischen auf der Startseite: nur Routen, die indexierbar sind; eine gesperrte Seite bewirbt die Startseite nicht. */
function homeNicheLinks() {
  const items = [
    ['waldbrand', 'Waldbrandgefahr und Brandradar', 'Gefahrenindex, Satellitendetektionen, Trockenheit'],
    ['seewetter', 'Seewetter Nord- und Ostsee', 'Wind, Seegang und Wasserstand'],
    ['gletscher', 'Gletscher-Monitor', 'rund 2 100 Gletscher in DE, AT und CH'],
    ['flughafenwetter', 'Flughafenwetter', 'Wind, Sicht und Bahnen an 41 Flughäfen'],
    ['autobahnwetter', 'Autobahnwetter', 'was die Glättemeldeanlagen messen'],
    ['wetterarchiv', 'Wetterarchiv', 'Rückblick und Klima seit 1940 für jeden Ort'],
    ['atmosphaere', 'Vertikalschnitt der Atmosphäre', 'Wind, Temperatur und Wolken vom Tal bis über die Gipfel'],
  ];
  return items.filter(([id]) => !ROUTE_BY_ID[id].meta.noindex)
    .map(([id, label, what]) => `<li><a href="${id === 'atmosphaere' ? '/atmosphaere/querschnitt' : ROUTE_BY_ID[id].path}">${label}</a>: ${what}</li>`).join('\n        ');
}

export function renderHomeRootContent(places) {
  const topByCountry = (c) => places.filter((p) => p.country === c).slice(0, 8)
    .map((p) => `<a href="/wetter/${p.slug}/">${escapeHtml(p.name)}</a>`).join(' · ');
  const lead =
    'buscosun ist eine kostenlose, tracker-freie Wetter-Web-App für Deutschland, Österreich und die Schweiz. ' +
    'Alle Vorhersagen stammen aus amtlichen Quellen (DWD, GeoSphere Austria, MeteoSwiss) und werden über ein ' +
    'digitales Geländemodell höhenkorrigiert. Karte, Tourenplanung, 6-Stunden-Nowcast ' +
    'und 3D-Atmosphäre laufen direkt im Browser, ohne Konto und ohne Werbung.';
  return `<div id="seo-fallback">
      <h1>buscosun — ${escapeHtml(SITE.tagline)}</h1>
      <p>${escapeHtml(lead)}</p>
      <h2>Funktionen</h2>
      <ul>
        <li><a href="/wetterkarte">Interaktive 2D-Wetterkarte</a> (Wind, Niederschlag, Temperatur, Wolken, Satellit, Blitze)</li>
        <li><a href="/regenradar">Regenradar</a> und 6-Stunden-Nowcast aus Radar &amp; ICON-D2</li>
        <li><a href="/tourenplanung">Tourenplanung</a> mit Wetter entlang der Route</li>
      </ul>
      <h2>Spezialthemen</h2>
      <ul>
        ${homeNicheLinks()}
      </ul>
      <h2>Wetter in DACH-Orten</h2>
      <p>${topByCountry('DE')}</p>
      <p>${topByCountry('AT')}</p>
      <p>${topByCountry('CH')}</p>
      <p>Datenquellen: DWD · GeoSphere · MeteoSwiss — höhenkorrigiert, ohne Tracker.</p>
    </div>`;
}

// --- Explainer (/wissen/) ---------------------------------------------------

import { PLACES } from './places.mjs';
import { EXPLAINERS } from './explainers.mjs';

const PLACE_BY_SLUG = Object.fromEntries(PLACES.map((p) => [p.slug, p]));

/** Article-JSON-LD für einen Explainer (mit author, datePublished, dateModified). */
/** OG/Hero-Bild je Explainer (volle = eigenes PNG, Scaffold = Kategorie-Default). */
export function explainerOgImage(ex) {
  return ex.status === 'full' ? ogImageOr(ex.slug, '/og/wissen-default.png') : '/og/wissen-default.png';
}

export function articleJsonLd(ex) {
  const url = `${SITE.url}/wissen/${ex.slug}/`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: ex.h1,
    image: [SITE.url + explainerOgImage(ex)],
    // E9: Die Direktantwort ist der vorlesbare Teil (Assistenten, Voice-Ergebnisse).
    speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '.lead'] },
    description: ex.answer,
    inLanguage: 'de-DE',
    mainEntityOfPage: url,
    url,
    datePublished: ex.datePublished,
    dateModified: ex.dateModified,
    author: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
    publisher: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/', logo: { '@type': 'ImageObject', url: SITE.url + '/icon.svg' } },
    isAccessibleForFree: true,
  };
}

function explainerBreadcrumbJsonLd(ex) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Start', item: SITE.url + '/' },
      { '@type': 'ListItem', position: 2, name: 'Wetterwissen', item: SITE.url + '/wissen/' },
      { '@type': 'ListItem', position: 3, name: ex.title, item: `${SITE.url}/wissen/${ex.slug}/` },
    ],
  };
}

function metaForExplainer(ex) {
  const title = `${ex.title} — einfach erklärt | ${SITE.name}`;
  // Description aus der Direktantwort (auf ~155 Zeichen gekürzt).
  let d = ex.answer.replace(/\s+/g, ' ').trim();
  if (d.length > 155) d = d.slice(0, 152).replace(/\s+\S*$/, '') + '…';
  return { title, description: d };
}

/** Vollständige/Scaffold-Explainer-Seite (semantisch, crawlbar, GEO-zitierbar). */
/**
 * Zielgruppen-Seiten, die auf diese Erklärung verweisen (SEO/GEO 2026, E10).
 * Abgeleitet aus den Links, die in den Seiten selbst stehen — keine zweite, von Hand
 * gepflegte Zuordnung, die auseinanderlaufen kann.
 */
export function audiencesLinkingTo(explainerSlug, audiences) {
  const needle = `/wissen/${explainerSlug}/`;
  return (audiences || []).filter((a) => {
    const hay = [...(a.related || []), ...(a.sections || []).map((x) => x.html), ...(a.faqs || []).map((f) => f.a)].join(' ');
    return hay.includes(needle);
  });
}

export function renderExplainerPage(ex, allBySlug, audiences = []) {
  const meta = metaForExplainer(ex);
  const canonicalPath = `/wissen/${ex.slug}/`;
  const noindex = ex.status !== 'full';
  const head = headBlock({
    title: meta.title, description: meta.description, canonicalPath, locale: 'de-DE', noindex,
    ogImage: explainerOgImage(ex),
    jsonLd: [articleJsonLd(ex), faqJsonLd(ex.faqs || []), explainerBreadcrumbJsonLd(ex)],
  });

  const sections = (ex.sections || [])
    .map((s) => `      <section id="${s.id}">\n        <h2>${escapeHtml(s.h2)}</h2>\n        ${s.html}\n      </section>`)
    .join('\n');
  const faqItems = (ex.faqs || [])
    .map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n      ');
  const relExplainers = (ex.relatedExplainers || [])
    .map((slug) => allBySlug[slug]).filter(Boolean)
    .map((r) => `<a href="/wissen/${r.slug}/">${escapeHtml(r.title)}</a>`).join('\n        ');
  const relPlaces = (ex.relatedPlaces || [])
    .map((slug) => PLACE_BY_SLUG[slug]).filter(Boolean)
    .map((p) => `<a href="/wetter/${p.slug}/">Wetter ${escapeHtml(p.name)}</a>`).join('\n        ');
  const sources = (ex.sources || [])
    .map((s) => `<li><a href="${s.url}" rel="nofollow noopener" target="_blank">${escapeHtml(s.name)}</a></li>`).join('\n        ');
  const relAudiences = audiencesLinkingTo(ex.slug, audiences).slice(0, 4)
    .map((a) => `<a href="/fuer/${a.slug}/">${escapeHtml(a.title)}</a>`).join('\n        ');
  const stubNote = noindex
    ? '<p class="sub">Dieser Beitrag wird laufend ausgebaut. Die Kurzantwort oben fasst das Wichtigste bereits zusammen.</p>'
    : '';

  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.answer{font-size:1.1rem;background:#fff;border:1px solid var(--border);border-left:4px solid var(--terra);border-radius:10px;padding:1rem 1.1rem;margin:0 0 1.5rem}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › <a href="/wissen/">Wetterwissen</a> › ${escapeHtml(ex.title)}</nav>
      <h1>${escapeHtml(ex.h1)}</h1>
      <p class="answer">${escapeHtml(ex.answer)}</p>
      ${stubNote}
${sections}
      <section>
        <h2>Häufige Fragen</h2>
        ${faqItems}
      </section>
${relExplainers ? `      <section>\n        <h2>Verwandte Themen</h2>\n        <div class="links">\n        ${relExplainers}\n        </div>\n      </section>` : ''}
${relAudiences ? `      <section>\n        <h2>Für wen das zählt</h2>\n        <div class="links">\n        ${relAudiences}\n        </div>\n      </section>` : ''}
${relPlaces ? `      <section>\n        <h2>Passende Orte</h2>\n        <div class="links">\n        ${relPlaces}\n        </div>\n      </section>` : ''}
${sources ? `      <section>\n        <h2>Quellen</h2>\n        <ul>\n        ${sources}\n        </ul>\n      </section>` : ''}
      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. Datenbasis: Deutscher Wetterdienst (DWD, GeoNutzV) · GeoSphere Austria · MeteoSwiss.
        buscosun erklärt Wetterphänomene und gibt keine amtlichen Warnungen heraus.
      </footer>
    </main>
  </body>
</html>
`;
}

/** /wissen/-Hub: Index aller Explainer (volle zuerst, Scaffolds dezent). */
export function renderWissenHub(explainers) {
  const card = (e) => `<a href="/wissen/${e.slug}/" class="card${e.status === 'full' ? '' : ' stub'}">
        <strong>${escapeHtml(e.title)}</strong>
        <span>${escapeHtml(metaForExplainer(e).description)}</span>
      </a>`;
  const full = explainers.filter((e) => e.status === 'full').map(card).join('\n      ');
  const stubs = explainers.filter((e) => e.status !== 'full').map(card).join('\n      ');
  const head = headBlock({
    title: `Wetterwissen — Phänomene einfach erklärt | ${SITE.name}`,
    description: 'Föhn, Temperaturinversion, Nebelobergrenze, Thermik, Schneefallgrenze und mehr — meteorologische Phänomene der DACH-Region verständlich und faktenbasiert erklärt.',
    canonicalPath: '/wissen/', locale: 'de-DE', ogImage: '/og/wissen.png',
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'CollectionPage',
      name: 'Wetterwissen', url: SITE.url + '/wissen/',
      description: 'Meteorologie-Explainer der DACH-Region.',
    }],
  });
  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.cards{display:grid;gap:.8rem}@media(min-width:560px){.cards{grid-template-columns:1fr 1fr}}
.card{display:flex;flex-direction:column;gap:.3rem;background:#fff;border:1px solid var(--border);border-radius:10px;padding:.9rem 1rem;text-decoration:none;color:var(--ink)}
.card strong{color:var(--terra)}.card span{font-size:.85rem;color:var(--stone)}.card.stub{opacity:.7}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › Wetterwissen</nav>
      <h1>Wetterwissen</h1>
      <p class="lead">Meteorologische Phänomene der DACH-Region — Föhn, Inversion, Nebelobergrenze, Thermik, Schneefallgrenze und mehr — verständlich, faktenbasiert und mit Quellen erklärt. buscosun erklärt nur und gibt keine amtlichen Warnungen heraus.</p>
      <h2>Ausführliche Beiträge</h2>
      <div class="cards">
      ${full}
      </div>
      <h2>Weitere Themen (im Aufbau)</h2>
      <div class="cards">
      ${stubs}
      </div>
    </main>
  </body>
</html>
`;
}

/** Für Ortsseiten: bis zu n Explainer, die zum Ort passen (alpin → Föhn etc.). */
export function relevantExplainersFor(place, explainers, n = 3) {
  const alpine = place.ele >= 800 && (place.country !== 'DE' || place.region === 'Bayern');
  const order = alpine
    ? ['foehn', 'schneefallgrenze', 'temperaturinversion', 'nebel-hochnebel-nebelobergrenze']
    : ['temperaturinversion', 'nebel-hochnebel-nebelobergrenze', 'modellvergleich-unsicherheit', 'gewitter-unwetter'];
  const bySlug = Object.fromEntries(explainers.map((e) => [e.slug, e]));
  return order.map((s) => bySlug[s]).filter(Boolean).slice(0, n);
}

// --- Tool-Landingpages (/funktionen/) ---------------------------------------

import { EXPLAINERS_BY_SLUG } from './explainers.mjs';

/** OG/Hero-Bild je Tool (volle = eigenes PNG, Scaffold = Kategorie-Default). */
export function toolOgImage(tool) {
  return tool.status === 'full' ? ogImageOr(tool.slug, '/og/funktionen-default.png') : '/og/funktionen-default.png';
}

export function softwareApplicationJsonLd(tool) {
  const url = `${SITE.url}/funktionen/${tool.slug}/`;
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: `${SITE.name} — ${tool.title}`,
    url,
    image: SITE.url + toolOgImage(tool),
    applicationCategory: 'Weather',
    operatingSystem: 'Web',
    inLanguage: ['de-DE', 'de-AT', 'de-CH'],
    description: tool.answer,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    publisher: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
    isAccessibleForFree: true,
  };
}

function toolBreadcrumbJsonLd(tool) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Start', item: SITE.url + '/' },
      { '@type': 'ListItem', position: 2, name: 'Funktionen', item: SITE.url + '/funktionen/' },
      { '@type': 'ListItem', position: 3, name: tool.title, item: `${SITE.url}/funktionen/${tool.slug}/` },
    ],
  };
}

function metaForTool(tool) {
  const title = `${tool.title} — buscosun-Funktion`;
  let d = tool.answer.replace(/\s+/g, ' ').trim();
  if (d.length > 155) d = d.slice(0, 152).replace(/\s+\S*$/, '') + '…';
  return { title, description: d };
}

/** Tool-Landingpage (Wertversprechen + Datenbasis im rohen HTML, Live-Canvas
 *  ist nur Enhancement; CTA öffnet das Tool in der App). */
export function renderToolPage(tool) {
  const meta = metaForTool(tool);
  const canonicalPath = `/funktionen/${tool.slug}/`;
  const noindex = tool.status !== 'full';
  const ogImage = toolOgImage(tool);
  const head = headBlock({
    title: meta.title, description: meta.description, canonicalPath, locale: 'de-DE', noindex,
    ogImage,
    jsonLd: [softwareApplicationJsonLd(tool), faqJsonLd(tool.faqs || []), toolBreadcrumbJsonLd(tool)],
  });
  const bullets = (tool.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('\n        ');
  const sections = (tool.sections || [])
    .map((s) => `      <section id="${s.id}">\n        <h2>${escapeHtml(s.h2)}</h2>\n        ${s.html}\n      </section>`).join('\n');
  const faqItems = (tool.faqs || [])
    .map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n      ');
  const relExplainers = (tool.relatedExplainers || [])
    .map((slug) => EXPLAINERS_BY_SLUG[slug]).filter(Boolean)
    .map((r) => `<a href="/wissen/${r.slug}/">${escapeHtml(r.title)}</a>`).join('\n        ');
  const stubNote = noindex
    ? '<p class="sub">Diese Funktionsseite wird ausgebaut; die Kurzbeschreibung oben fasst das Wichtigste zusammen.</p>' : '';

  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.hero{width:100%;height:auto;border:1px solid var(--border);border-radius:12px;margin:0 0 1.2rem;background:#fff}
.answer{font-size:1.1rem;margin:0 0 1.2rem}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › <a href="/funktionen/">Funktionen</a> › ${escapeHtml(tool.title)}</nav>
      <h1>${escapeHtml(tool.h1)}</h1>
      <img class="hero" src="${ogImage}" width="1200" height="630" alt="${escapeHtml(tool.title)} — buscosun" />
      <p class="answer">${escapeHtml(tool.answer)}</p>
      <a class="cta" href="${tool.deepLink}">${escapeHtml(tool.title)} in buscosun öffnen →</a>
      ${stubNote}
${bullets ? `      <section>\n        <h2>Auf einen Blick</h2>\n        <ul class="facts">\n        ${bullets}\n        </ul>\n      </section>` : ''}
${sections}
      <section>
        <h2>Häufige Fragen</h2>
        ${faqItems}
      </section>
${seeAlsoSection(tool)}${relExplainers ? `      <section>\n        <h2>Passendes Wetterwissen</h2>\n        <div class="links">\n        ${relExplainers}\n        </div>\n      </section>` : ''}
      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. Datenbasis: Deutscher Wetterdienst (DWD, GeoNutzV) · GeoSphere Austria · MeteoSwiss. Kostenlos, ohne Tracker.
      </footer>
    </main>
  </body>
</html>
`;
}

/**
 * Rechtsseiten (/impressum/, /datenschutz/, /kontakt/) — V-103.
 *
 * Bewusst OHNE `noindex`: ein Impressum muss auffindbar sein. Bewusst ohne
 * OG-Bild und ohne CTA — das sind Pflicht- und Informationsseiten, keine
 * Marketingflächen. Seiteninhalte liegen in `legal.mjs`.
 */
export function renderLegalPage(page) {
  const canonicalPath = `/${page.slug}/`;
  const head = headBlock({
    title: `${page.title} | ${SITE.name}`,
    description: page.description,
    canonicalPath,
    locale: 'de-DE',
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Start', item: `${SITE.url}/` },
        { '@type': 'ListItem', position: 2, name: page.title, item: SITE.url + canonicalPath },
      ],
      // V-104: /lizenzen/ ergänzt einen CreativeWork-Block mit sourceOrganization,
      // damit auch KI-Assistenten die Frage „woher hat die App ihre Daten?"
      // strukturiert beantwortet bekommen.
    }, ...(page.extraJsonLd ? [page.extraJsonLd] : [])],
  });
  const sections = page.sections
    .map((s) => `      <section>\n        <h2>${escapeHtml(s.h2)}</h2>\n        ${s.html}\n      </section>`)
    .join('\n');

  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
h3{font-size:1rem;margin:1.1rem 0 .3rem}
address{font-style:normal;line-height:1.7}
code{font-size:.82em;background:#fff;border:1px solid var(--border);border-radius:4px;padding:.05rem .3rem}
section ul{padding-left:1.1rem}
mark.todo{background:#FDECEC;color:#9B2C2C;font-weight:600;padding:.05rem .35rem;border-radius:4px}
table{border-collapse:collapse;width:100%;font-size:.86rem;margin:.4rem 0}
th,td{text-align:left;vertical-align:top;padding:.4rem .55rem;border-bottom:1px solid var(--border)}
th{font-weight:600;white-space:nowrap}
section li{margin-bottom:.5rem}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › ${escapeHtml(page.title)}</nav>
      <h1>${escapeHtml(page.h1)}</h1>
      <p class="lead">${escapeHtml(page.lead)}</p>
${sections}
      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}.
        <a href="/ueber/">Über buscosun</a> · <a href="/methodik/">Methodik</a> · <a href="/ohne-tracker/">Ohne Tracker</a> · <a href="/impressum/">Impressum</a> · <a href="/datenschutz/">Datenschutz</a> · <a href="/lizenzen/">Quellen &amp; Lizenzen</a> · <a href="/kontakt/">Kontakt</a>
      </footer>
    </main>
  </body>
</html>
`;
}

/**
 * Artikelseite für /methodik/<slug>/, /ueber/, /ohne-tracker/ (SEO/GEO 2026, E3):
 * Direktantwort-Lead, Abschnitte, FAQ, verwandte Seiten; TechArticle/AboutPage +
 * FAQPage + BreadcrumbList. `hub` = { path, name } für Brotkrumen (null = Wurzel).
 */
export function renderArticlePage(page, { hub = null, updated, ogImage } = {}) {
  const canonicalPath = hub ? `${hub.path}${page.slug}/` : `/${page.slug}/`;
  const url = SITE.url + canonicalPath;
  const type = page.jsonLdType ?? 'TechArticle';
  const crumbs = [{ '@type': 'ListItem', position: 1, name: 'Start', item: SITE.url + '/' }];
  if (hub) crumbs.push({ '@type': 'ListItem', position: 2, name: hub.name, item: SITE.url + hub.path });
  crumbs.push({ '@type': 'ListItem', position: crumbs.length + 1, name: page.title, item: url });
  const jsonLd = [
    {
      '@context': 'https://schema.org', '@type': type,
      headline: page.h1, name: page.title, description: page.description, url, mainEntityOfPage: url,
      inLanguage: 'de-DE', datePublished: page.datePublished ?? updated, dateModified: page.dateModified ?? updated,
      author: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
      publisher: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
      isAccessibleForFree: true,
      // E9: Direktantwort als vorlesbarer Abschnitt auszeichnen (Assistenten, Voice-Ergebnisse).
      speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '.lead'] },
      image: [SITE.url + (ogImage || DEFAULT_OG_IMAGE)],
    },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs },
    ...(page.faqs?.length ? [faqJsonLd(page.faqs)] : []),
  ];
  const head = headBlock({ title: `${page.title} | ${SITE.name}`, description: page.description, canonicalPath, locale: 'de-DE', ogImage, jsonLd });
  const sections = page.sections.map((sec) => `      <section${sec.id ? ` id="${sec.id}"` : ''}>\n        <h2>${escapeHtml(sec.h2)}</h2>\n        ${sec.html}\n      </section>`).join('\n');
  const faqs = page.faqs?.length ? `      <section>\n        <h2>Häufige Fragen</h2>\n        ${page.faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n        ')}\n      </section>` : '';
  const related = page.related?.length ? `      <section>\n        <h2>Weiterlesen</h2>\n        <div class="links">${page.related.map((r) => `<a href="${r}">${escapeHtml(r.replace(/^\//, '').replace(/\/$/, '').replace(/-/g, ' '))}</a>`).join('')}</div>\n      </section>` : '';
  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
h3{font-size:1rem;margin:1.1rem 0 .3rem}
code{font-size:.82em;background:#fff;border:1px solid var(--border);border-radius:4px;padding:.05rem .3rem}
section ul{padding-left:1.1rem}section li{margin-bottom:.5rem}
table{border-collapse:collapse;width:100%;font-size:.86rem;margin:.4rem 0}
th,td{text-align:left;vertical-align:top;padding:.4rem .55rem;border-bottom:1px solid var(--border)}
th{font-weight:600}
.meta{font-size:.8rem;color:var(--stone)}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a>${hub ? ` › <a href="${hub.path}">${escapeHtml(hub.name)}</a>` : ''} › ${escapeHtml(page.title)}</nav>
      <h1>${escapeHtml(page.h1)}</h1>
      <p class="lead">${escapeHtml(page.answer)}</p>
      <p class="meta">Stand: ${escapeHtml(page.dateModified ?? updated)} · Alle Zahlen stammen aus dem Quellcode von buscosun (Konstanten und Schwellen), nicht aus Marketingtexten.</p>
${sections}
${faqs}
${related}
      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. Datenbasis: Deutscher Wetterdienst (DWD, GeoNutzV) · GeoSphere Austria · MeteoSwiss. Keine Tracker, keine Werbung.
        <a href="/ueber/">Über buscosun</a> · <a href="/methodik/">Methodik</a> · <a href="/lizenzen/">Quellen &amp; Lizenzen</a> · <a href="/impressum/">Impressum</a> · <a href="/datenschutz/">Datenschutz</a>
      </footer>
    </main>
  </body>
</html>
`;
}

/** /methodik/-Hub. */
export function renderMethodikHub(pages, updated) {
  const head = headBlock({
    ogImage: ogImageOr('methodik', DEFAULT_OG_IMAGE),
    title: `Methodik — wie buscosun rechnet | ${SITE.name}`,
    description: 'Höhenkorrektur, Quellenmix, Radar-Nowcast, Tourenplanung, E-Bike-Reichweite, Brandradar, Wettermodelle — die Rechenwege von buscosun mit Konstanten und Grenzen.',
    canonicalPath: '/methodik/', locale: 'de-DE',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Methodik', url: SITE.url + '/methodik/', description: 'Die Rechenwege von buscosun, offengelegt.', dateModified: updated }],
  });
  const cards = pages.map((pg) => `<a href="/methodik/${pg.slug}/" class="card"><strong>${escapeHtml(pg.title)}</strong><span>${escapeHtml(pg.description)}</span></a>`).join('\n      ');
  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.cards{display:grid;gap:.8rem}@media(min-width:560px){.cards{grid-template-columns:1fr 1fr}}
.card{display:flex;flex-direction:column;gap:.3rem;background:#fff;border:1px solid var(--border);border-radius:12px;padding:.9rem 1rem;text-decoration:none;color:var(--ink)}
.card span{font-size:.88rem;color:var(--stone)}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › Methodik</nav>
      <h1>Wie buscosun rechnet</h1>
      <p class="lead">Jede Zahl auf buscosun hat einen Rechenweg — und jeder Rechenweg hat Grenzen. Diese Seiten legen beides offen: Quellen, Formeln, Schwellen und Konstanten, wie sie im Quellcode stehen, sowie das, was das Verfahren nicht kann. Ohne Werbetexte, ohne Scheingenauigkeit.</p>
      <div class="cards">
      ${cards}
      </div>
      <section><h2>Verwandt</h2><div class="links"><a href="/ueber/">Über buscosun</a><a href="/ohne-tracker/">Ohne Tracker</a><a href="/lizenzen/">Quellen &amp; Lizenzen</a><a href="/wissen/">Wetterwissen</a><a href="/validierung">Validierung</a></div></section>
      <footer>${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. <a href="/impressum/">Impressum</a> · <a href="/datenschutz/">Datenschutz</a></footer>
    </main>
  </body>
</html>
`;
}

/** /funktionen/-Hub. */
export function renderFunktionenHub(tools) {
  const card = (t) => `<a href="/funktionen/${t.slug}/" class="card${t.status === 'full' ? '' : ' stub'}">
        <strong>${escapeHtml(t.title)}</strong>
        <span>${escapeHtml(metaForTool(t).description)}</span>
      </a>`;
  const full = tools.filter((t) => t.status === 'full').map(card).join('\n      ');
  const stubs = tools.filter((t) => t.status !== 'full').map(card).join('\n      ');
  const head = headBlock({
    title: `Funktionen — was buscosun kann | ${SITE.name}`,
    description: 'Alle buscosun-Funktionen im Überblick: interaktive Wetterkarte, Vertikalschnitt der Atmosphäre, Tourenplanung, Nowcast, Globus und Historie — kostenlos und ohne Tracker.',
    canonicalPath: '/funktionen/', locale: 'de-DE', ogImage: '/og/funktionen.png',
    jsonLd: [{
      '@context': 'https://schema.org', '@type': 'CollectionPage',
      name: 'buscosun-Funktionen', url: SITE.url + '/funktionen/',
    }],
  });
  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.cards{display:grid;gap:.8rem}@media(min-width:560px){.cards{grid-template-columns:1fr 1fr}}
.card{display:flex;flex-direction:column;gap:.3rem;background:#fff;border:1px solid var(--border);border-radius:10px;padding:.9rem 1rem;text-decoration:none;color:var(--ink)}
.card strong{color:var(--terra)}.card span{font-size:.85rem;color:var(--stone)}.card.stub{opacity:.7}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › Funktionen</nav>
      <h1>buscosun-Funktionen</h1>
      <p class="lead">Alle Werkzeuge von buscosun auf einen Blick — interaktive Wetterkarte, Vertikalschnitt der Atmosphäre, Tourenplanung, Nowcast, Globus und Wetterhistorie. Alles höhenkorrigiert, aus amtlichen Quellen, kostenlos und ohne Tracker.</p>
      <h2>Ausführlich vorgestellt</h2>
      <div class="cards">
      ${full}
      </div>
      <h2>Weitere Funktionen</h2>
      <div class="cards">
      ${stubs}
      </div>
    </main>
  </body>
</html>
`;
}

// --- Event-/Wetterlage-Artikel (/wetterlage/) -------------------------------

/** Deutsches Datum (TT.MM.JJJJ) für sichtbare Zeitstempel. */
function deDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

export function newsArticleJsonLd(ev) {
  const url = `${SITE.url}/wetterlage/${ev.slug}/`;
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: ev.title,
    description: ev.dek,
    image: [SITE.url + ev.hero.url],
    inLanguage: 'de-DE',
    mainEntityOfPage: url,
    url,
    datePublished: ev.datePublished,
    dateModified: ev.dateModified,
    articleSection: ev.section,
    author: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
    publisher: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/', logo: { '@type': 'ImageObject', url: SITE.url + '/icon.svg' } },
    isAccessibleForFree: true,
  };
}

function eventBreadcrumbJsonLd(ev) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Start', item: SITE.url + '/' },
      { '@type': 'ListItem', position: 2, name: 'Wetterlage', item: SITE.url + '/wetterlage/' },
      { '@type': 'ListItem', position: 3, name: ev.title, item: `${SITE.url}/wetterlage/${ev.slug}/` },
    ],
  };
}

function metaForEvent(ev) {
  let d = ev.dek.replace(/\s+/g, ' ').trim();
  if (d.length > 155) d = d.slice(0, 152).replace(/\s+\S*$/, '') + '…';
  return { title: `${ev.title} | ${SITE.name}`, ogTitle: ev.ogTitle || ev.title, description: d };
}

/** Event-/Wetterlage-Artikel (Discover/News-tauglich, Text komplett im rohen HTML). */
export function renderEventPage(ev) {
  const meta = metaForEvent(ev);
  const canonicalPath = `/wetterlage/${ev.slug}/`;
  const noindex = ev.status !== 'full';
  // OG-Titel separat optimiert → headBlock baut OG aus `title`; daher hier
  // headBlock mit ogTitle-überschreibendem Twist: wir nutzen den optimierten
  // OG-Titel als headBlock-title-Quelle für OG, behalten aber den <title>.
  const head = headBlock({
    title: meta.title, description: meta.description, canonicalPath, locale: 'de-DE', noindex,
    ogTitle: meta.ogTitle, ogImage: ev.hero.url,
    jsonLd: [newsArticleJsonLd(ev), eventBreadcrumbJsonLd(ev)],
  });
  const sections = (ev.sections || [])
    .map((s) => `      <section id="${s.id}">\n        <h2>${escapeHtml(s.h2)}</h2>\n        ${s.html}\n      </section>`).join('\n');
  const relPlaces = (ev.relatedPlaces || [])
    .map((slug) => PLACE_BY_SLUG[slug]).filter(Boolean)
    .map((p) => `<a href="/wetter/${p.slug}/">Wetter ${escapeHtml(p.name)}</a>`).join('\n        ');
  const relExplainers = (ev.relatedExplainers || [])
    .map((slug) => EXPLAINERS_BY_SLUG[slug]).filter(Boolean)
    .map((r) => `<a href="/wissen/${r.slug}/">${escapeHtml(r.title)}</a>`).join('\n        ');

  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.hero{width:100%;height:auto;border:1px solid var(--border);border-radius:12px;margin:.4rem 0 1rem;background:#fff}
.byline{font-size:.85rem;color:var(--stone);margin:0 0 1rem}.dek{font-size:1.15rem;margin:0 0 1.2rem}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › <a href="/wetterlage/">Wetterlage</a> › ${escapeHtml(ev.section)}</nav>
      <article>
        <h1>${escapeHtml(ev.h1)}</h1>
        <p class="byline">${escapeHtml(SITE.name)} · Veröffentlicht am <time datetime="${ev.datePublished}">${deDate(ev.datePublished)}</time>${ev.dateModified !== ev.datePublished ? ` · Aktualisiert am <time datetime="${ev.dateModified}">${deDate(ev.dateModified)}</time>` : ''}</p>
        <img class="hero" src="${ev.hero.url}" width="${ev.hero.w}" height="${ev.hero.h}" alt="${escapeHtml(ev.hero.alt)}" />
        <p class="dek">${escapeHtml(ev.dek)}</p>
${sections}
${relPlaces ? `        <section>\n          <h2>Betroffene Orte</h2>\n          <div class="links">\n        ${relPlaces}\n          </div>\n        </section>` : ''}
${relExplainers ? `        <section>\n          <h2>Hintergrund</h2>\n          <div class="links">\n        ${relExplainers}\n          </div>\n        </section>` : ''}
      </article>
      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. Datenbasis: Deutscher Wetterdienst (DWD, GeoNutzV) · GeoSphere Austria · MeteoSwiss.
        Einordnung einer Wetterlage, keine amtliche Warnung. Verbindliche Warnungen geben die staatlichen Wetterdienste heraus.
      </footer>
    </main>
  </body>
</html>
`;
}

/** /wetterlage/-Hub (Liste der Event-Artikel, neueste zuerst). */
export function renderWetterlageHub(events) {
  const sorted = [...events].sort((a, b) => (a.datePublished < b.datePublished ? 1 : -1));
  const items = sorted.map((e) => `<a href="/wetterlage/${e.slug}/" class="card">
        <strong>${escapeHtml(e.title)}</strong>
        <span>${deDate(e.datePublished)} · ${escapeHtml(metaForEvent(e).description)}</span>
      </a>`).join('\n      ');
  const head = headBlock({
    title: `Wetterlagen — aktuelle Einordnungen | ${SITE.name}`,
    description: 'Einordnung markanter Wetterlagen in der DACH-Region: Hintergründe, betroffene Orte und meteorologische Erklärungen — faktenbasiert, ohne amtliche Warnungen zu implizieren.',
    canonicalPath: '/wetterlage/', locale: 'de-DE', ogImage: '/og/wetterlage.png',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Wetterlagen', url: SITE.url + '/wetterlage/' }],
  });
  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <style>${PAGE_CSS}
.cards{display:grid;gap:.8rem}.card{display:flex;flex-direction:column;gap:.3rem;background:#fff;border:1px solid var(--border);border-radius:10px;padding:.9rem 1rem;text-decoration:none;color:var(--ink)}
.card strong{color:var(--terra)}.card span{font-size:.85rem;color:var(--stone)}</style>
  </head>
  <body>
    <main class="wrap">
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › Wetterlage</nav>
      <h1>Wetterlagen</h1>
      <p class="lead">Einordnung markanter Wetterlagen in der DACH-Region — Hintergründe, betroffene Orte und die Meteorologie dahinter. buscosun erklärt die Lage und gibt keine amtlichen Warnungen heraus.</p>
      <div class="cards">
      ${items}
      </div>
    </main>
  </body>
</html>
`;
}

// --- App-Routen-Shells (Phase RT1) -------------------------------------------
//
// Je Pfad-Route (`src/router/routes.ts`) eine flache Datei dist/<route>.html:
// dieselbe Vite-Shell wie index.html, aber mit EIGENEM Title/Description/
// Canonical/OG/JSON-LD und crawlbarem #root-Inhalt (H1 + Lead + Links), weil
// `index.html` den Home-Canonical trägt und für jede App-Route Duplicate
// Content wäre. Die Werte kommen aus derselben Tabelle wie im Client
// (`RouteMeta.tsx`) — Roh-HTML und App sagen dasselbe.

function routeJsonLd(route, url) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: route.meta.title,
    description: route.meta.description,
    url,
    inLanguage: 'de',
    isPartOf: { '@type': 'WebSite', name: SITE.name, url: `${SITE.url}/` },
  };
}

function routeBreadcrumbJsonLd(route, url) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Start', item: `${SITE.url}/` },
      { '@type': 'ListItem', position: 2, name: route.meta.title, item: url },
    ],
  };
}

/** Head-Ergänzungen einer Route-Shell (Canonical = Pfad ohne Query). */
export function routeHeadExtras(route) {
  const url = SITE.url + route.path;
  const feedLink = `<link rel="alternate" type="application/rss+xml" title="buscosun — Wetterwissen &amp; Wetterlagen" href="/feed.xml" />`;
  const title = `${route.meta.title} | ${SITE.name}`;
  const og = ogCardPath(route.id) || DEFAULT_OG_IMAGE;
  return `<link rel="canonical" href="${url}" />${route.meta.noindex ? '\n    <meta name="robots" content="noindex, follow" />' : ''}
    ${feedLink}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE.name}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(route.meta.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:locale" content="de_DE" />
    <meta property="og:image" content="${SITE.url}${og}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(route.meta.description)}" />
    <meta name="twitter:image" content="${SITE.url}${og}" />
    ${jsonLdScript(routeJsonLd(route, url))}
    ${jsonLdScript(routeBreadcrumbJsonLd(route, url))}${faqScript(routeText(route.path)?.faq)}
    ${entityScripts()}`;
}

/**
 * Phase SA: `FAQPage` nur für Fragen, die auch sichtbar auf der Seite stehen (`faqSection`). Google zeigt dafür seit Mai 2026
 * keine Rich Results mehr; das Markup bleibt, weil es nichts kostet und Bing/Copilot die Struktur lesen.
 */
function faqScript(faq) {
  return faq && faq.length ? `
    ${jsonLdScript(faqJsonLd(faq.map((x) => ({ q: x.q, a: x.a }))))}` : '';
}
/** Sichtbare Fragen und Antworten (Phase SA) — dieselben wie im `FAQPage`-JSON-LD. */
function faqSection(faq) {
  if (!faq || !faq.length) return '';
  return `<h2>Häufige Fragen</h2>\n      ${faq.map((x) => `<h3>${escapeHtml(x.q)}</h3>\n      <p>${escapeHtml(x.a)}</p>`).join('\n      ')}`;
}

/** Crawlbarer #root-Inhalt einer Route-Shell (wird von der App beim Mount ersetzt). */
/** Absätze, Fakten, zuständige Stelle und Querverweise einer Route; leer ohne Eintrag in `subRouteTexts.ts`. */
function seoTextBlock(t) {
  if (!t) return '';
  const body = (t.body || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('\n      ');
  const facts = (t.facts || []).map((f) => `<dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.text)}</dd>`).join('\n        ');
  const official = t.official ? `<p>${escapeHtml(t.official.text)} <a href="${t.official.href}" rel="noopener">${escapeHtml(t.official.label)}</a>.</p>` : '';
  const links = (t.links || []).map((l) => `<a href="${l.href}">${escapeHtml(l.label)}</a>`).join(' · ');
  return `${body}
      ${facts ? `<h2>Daten und Grenzen</h2>\n      <dl>\n        ${facts}\n      </dl>` : ''}
      ${official}
      ${links ? `<h2>Passend dazu</h2>\n      <p>${links}</p>` : ''}
      ${faqSection(t.faq)}`;
}

/**
 * Phase SS: Verzeichnis der Seewetter-Spots für die Shell von /seewetter — nach Revier und Küstenabschnitt des DWD
 * gegliedert (Anker je Abschnitt), je Spot ein echter Link mit Seegebiet. Ersetzt dort die flache Liste der Sub-Routen.
 */
const SEA_COAST_ORDER = ['Nordfriesische Kueste', 'Helgoland', 'Elbmuendung', 'Elbe von Hamburg bis Cuxhaven', 'Ostfriesische Kueste',
  'Flensburg bis Fehmarn', 'Oestlich Fehmarn bis Ruegen', 'Boddengewaesser Ost und oestlich Ruegen'];
const anchorOf = (s) => dwdName(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function seaSpotDirectory() {
  const KIND = { strand: 'Badestrand', kite: 'Kite-Spot', hafen: 'Hafen', revier: 'Revier' };
  const out = [];
  for (const [region, label] of [['nordsee', 'Nordsee'], ['ostsee', 'Ostsee']]) {
    // Phase DK: dänische Spots haben keinen Küstenabschnitt des DWD — sie stehen unten in einem eigenen Abschnitt.
    const spots = SEA_SPOT_FACTS.filter((x) => x.region === region && x.country !== 'DK');
    const coasts = [...new Set(spots.map((x) => x.coast ?? ''))].sort((a, b) => SEA_COAST_ORDER.indexOf(a) - SEA_COAST_ORDER.indexOf(b));
    const areas = [...new Set(spots.map((x) => x.seaArea).filter(Boolean))].map(dwdName);
    out.push(`<h3 id="${region}">${label} · Seegebiet${areas.length > 1 ? 'e' : ''} ${escapeHtml(areas.join(', '))}</h3>`);
    for (const c of coasts) {
      // Das Seegebiet je Spot nur, wo ein Revier mehrere hat (Ostsee); in der Nordsee steht es schon in der Überschrift.
      const list = spots.filter((x) => (x.coast ?? '') === c).map((x) => `<li><a href="/seewetter/${x.id}">${escapeHtml(x.name)}</a> — ${escapeHtml(x.kinds.map((k) => KIND[k] ?? k).join(', '))}${areas.length > 1 && x.seaArea ? `, Seegebiet ${escapeHtml(dwdName(x.seaArea))}` : ''}</li>`);
      out.push(`<h4 id="${anchorOf(c || label)}">${escapeHtml(c ? `Küstenabschnitt ${dwdName(c)}` : label)}</h4>\n      <ul>\n        ${list.join('\n        ')}\n      </ul>`);
    }
  }
  const dk = SEA_SPOT_FACTS.filter((x) => x.country === 'DK');
  if (dk.length) {
    const list = dk.map((x) => `<li><a href="/seewetter/${x.id}">${escapeHtml(x.name)}</a> — ${escapeHtml(x.kinds.map((k) => KIND[k] ?? k).join(', '))}, ${x.region === 'nordsee' ? 'Nordsee' : 'Ostsee'}${x.seaArea ? `, Seegebiet ${escapeHtml(dwdName(x.seaArea))} (DWD)` : ''}</li>`);
    out.push(`<h3 id="daenemark">Dänemark · Nordsee und Ostsee</h3>\n      <p>Seegang aus dem Wellenmodell des DWD wie an den deutschen Spots; Messungen und teils Wasserstand und Wind vom dänischen Wetterdienst DMI (CC BY 4.0). Kein Warnstatus für die dänische Küste.</p>\n      <ul>\n        ${list.join('\n        ')}\n      </ul>`);
  }
  // Phase BS: die Binnenseen, je See ein Abschnitt (größter zuerst, wie im Katalog).
  const lakeSpots = SEA_SPOT_FACTS.filter((x) => x.region === 'binnensee' && x.lake);
  if (lakeSpots.length) {
    const lakes = [...new Map(lakeSpots.map((x) => [x.lake.id, x.lake])).values()];
    out.push(`<h3 id="binnenseen">Binnenseen in Deutschland, Österreich und der Schweiz</h3>\n      <p>Wind und Böen aus buscosun Fusion auf Höhe des Seespiegels, dazu eine geschätzte Windwelle aus eigener Rechnung. Ein Wellenmodell und einen Seewetterbericht gibt es für die Seen nicht; amtliche Warnungen des Deutschen Wetterdienstes für Binnenseen stehen im Wortlaut, wo er sie herausgibt.</p>`);
    for (const l of lakes) {
      const list = lakeSpots.filter((x) => x.lake.id === l.id).map((x) => `<li><a href="/seewetter/${x.id}">${escapeHtml(x.name)}</a> — ${escapeHtml(x.kinds.map((k) => KIND[k] ?? k).join(', '))}</li>`);
      out.push(`<h4 id="see-${l.id}">${escapeHtml(l.name)} · ${escapeHtml(l.lands.join(', '))}</h4>\n      <ul>\n        ${list.join('\n        ')}\n      </ul>`);
    }
  }
  return `<h2>Alle ${SEA_SPOT_FACTS.length} Spots nach Revier und Küstenabschnitt</h2>\n      ${out.join('\n      ')}`;
}

/** `extraHtml`: zusätzlicher Abschnitt vor „Mehr auf buscosun“ (Phase GLS: Atlas und Steckbriefe in der Shell von `/gletscher`). */
export function renderRouteRootContent(route, extraHtml = '') {
  const subs = (route.subs || []).filter((s) => !(route.id === 'wetterkarte' && s.slug === 'warnungen'));
  // Phase SA: die Autobahnwetter-Shell listet die 20 Autobahn-Seiten mit ihren Zahlen statt der allgemeinen „Ansichten".
  const subItem = (s) => {
    const f = route.id === 'autobahnwetter' ? ROAD_SEO_FACTS[s.slug] : null;
    if (!f) return `<li><a href="${route.path}/${s.slug}">${escapeHtml(s.title)}</a> — ${escapeHtml(s.description)}</li>`;
    const states = f.byState.map(([st]) => ROAD_SEO_STATE_NAME[st] ?? st).join(', ');
    return `<li><a href="${route.path}/${s.slug}">Autobahnwetter ${escapeHtml(f.road)}</a> — ${f.stations.toLocaleString('de-DE')} Glättemeldeanlagen, rund ${f.km.toLocaleString('de-DE')} km (${escapeHtml(states)})</li>`;
  };
  const subList = route.id === 'seewetter'
    ? seaSpotDirectory()
    : subs.length
      ? `<h2>${route.id === 'autobahnwetter' ? 'Autobahnwetter je Autobahn' : 'Ansichten'}</h2>\n      <ul>\n        ${subs.map(subItem).join('\n        ')}\n      </ul>`
      : '';
  // Phase Ortsseiten (E): die Seewetter-Shell verlinkt die Ortsseiten der Küstenorte (Gegenrichtung zum Seewetter-Abschnitt dort).
  const coast = route.id === 'seewetter' ? seaPlaceLinks(PLACES) : [];
  const coastList = coast.length
    ? `<h2>Orte an der Küste</h2>\n      <p>${coast.map((p) => `<a href="/wetter/${p.slug}/">${escapeHtml(p.name)}</a>`).join(' · ')}</p>`
    : '';
  return `<div id="seo-fallback">
      <nav aria-label="Brotkrumen"><a href="/">Start</a> › ${escapeHtml(route.meta.title)}</nav>
      <h1>${escapeHtml(route.meta.h1)}</h1>
      <p>${escapeHtml(ROUTE_LEADS[route.id])}</p>
      ${seoTextBlock(routeText(route.path))}
      ${subList}
      ${coastList}
      ${extraHtml}
      <h2>Mehr auf buscosun</h2>
      <p><a href="/wetter/">Wetter nach Ort</a> · <a href="/funktionen/">Alle Funktionen</a> · <a href="/wissen/">Wetterwissen</a> · <a href="/wetterkarte">Wetterkarte</a> · <a href="/regenradar">Regenradar</a></p>
      <p>Datenquellen: DWD · GeoSphere · MeteoSwiss — höhenkorrigiert, ohne Tracker.</p>
    </div>`;
}

/** Head-Ergänzungen für die Home (OG/Twitter/canonical/hreflang/JSON-LD). */
/** Sub-Routen-Shell (SEO/GEO 2026, E1): eigener Head je Layer/Linse/Brand-Sicht. */
function subRouteJsonLd(route, sub, url, text) {
  const page = {
    '@context': 'https://schema.org', '@type': 'WebPage',
    name: sub.title, description: sub.description, url, inLanguage: 'de',
    isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.url + '/' },
    // Phase SA: Gegenstand der Seite (die Autobahn, mit Wikipedia-Eintrag) — nur, wo der Text ihn nennt.
    ...(text?.about ? { about: { '@type': text.about.type, name: text.about.name, ...(text.about.sameAs ? { sameAs: text.about.sameAs } : {}) } } : {}),
  };
  // Phase SS: eine Seite über einen Ort (Seewetter-Spot) nennt ihn als `about` — Kontext, kein Rich Result.
  const pl = text?.place;
  if (pl) {
    page.about = {
      '@type': 'Place', name: pl.name,
      geo: { '@type': 'GeoCoordinates', latitude: pl.lat, longitude: pl.lon },
      ...(pl.containedIn ? { containedInPlace: { '@type': 'Place', name: pl.containedIn } } : {}),
    };
    if (sub.updated) page.dateModified = sub.updated;
  }
  return page;
}
function subRouteBreadcrumbJsonLd(route, sub, url) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Start', item: SITE.url + '/' },
      { '@type': 'ListItem', position: 2, name: route.meta.title, item: SITE.url + route.path },
      { '@type': 'ListItem', position: 3, name: sub.title, item: url },
    ],
  };
}
export function subRouteHeadExtras(route, sub, text = null) {
  const url = SITE.url + route.path + '/' + sub.slug;
  const title = `${sub.title} | ${SITE.name}`;
  const og = ogCardPath(route.id, sub.slug) || DEFAULT_OG_IMAGE;
  return `<link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE.name}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(sub.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:locale" content="de_DE" />
    <meta property="og:image" content="${SITE.url}${og}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(sub.description)}" />
    <meta name="twitter:image" content="${SITE.url}${og}" />
    ${jsonLdScript(subRouteJsonLd(route, sub, url, text))}
    ${jsonLdScript(subRouteBreadcrumbJsonLd(route, sub, url))}${faqScript(text?.faq)}
    ${entityScripts()}`;
}
/**
 * Crawlbarer #root-Inhalt der Sub-Routen-Shell: H1, Lead, Absätze, Faktenliste,
 * Geschwister-Ansichten, Explainer (nur wenn `explainerOk(slug)`), Hubs.
 * Derselbe Text speist nach dem App-Mount `RouteSeoBlock` (E2).
 */
export function renderSubRouteRootContent(route, sub, text, siblings, explainerOk = () => false) {
  const path = route.path + '/' + sub.slug;
  const body = (text.body || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('\n      ');
  const facts = (text.facts || []).map((f) => `<dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.text)}</dd>`).join('\n        ');
  // Phase SS: eine eigene Liste (Nachbarspots) ersetzt die Geschwister — 55 gleichförmige Links wären kein Mehrwert.
  const sib = text.related
    ? text.related.items.map((x) => `<li><a href="${x.href}">${escapeHtml(x.label)}</a></li>`).join('\n        ')
    : siblings.filter((x) => x.slug !== sub.slug).map((x) => `<li><a href="${route.path}/${x.slug}">${escapeHtml(x.label ?? x.title)}</a></li>`).join('\n        ');
  const sibHeading = text.related ? text.related.heading : route.id === 'autobahnwetter' ? 'Autobahnwetter für weitere Autobahnen' : 'Weitere Ansichten';
  const official = (text.official ? `<p>${escapeHtml(text.official.text)} <a href="${text.official.href}" rel="noopener">${escapeHtml(text.official.label)}</a>.</p>` : '')
    + ((text.links || []).length ? `<p>Passend dazu: ${text.links.map((l) => `<a href="${l.href}">${escapeHtml(l.label)}</a>`).join(' · ')}</p>` : '');
  const explainer = text.explainer && explainerOk(text.explainer) ? `<p>Hintergrund: <a href="/wissen/${text.explainer}/">Erklärung im Wetterwissen</a>.</p>` : '';
  return `<div id="seo-fallback">
      <nav aria-label="Brotkrumen"><a href="/">Start</a> › <a href="${route.path}">${escapeHtml(route.meta.title)}</a> › ${escapeHtml(sub.title)}</nav>
      <h1>${escapeHtml(text.h1 || sub.title)}</h1>
      <p>${escapeHtml(text.lead || sub.description)}</p>
      ${body}
      <h2>Daten und Grenzen</h2>
      <dl>
        ${facts}
      </dl>
      ${official}
      ${explainer}
      ${faqSection(text.faq)}
      ${sib ? `<h2>${escapeHtml(sibHeading)}</h2>
      <ul>
        ${sib}
      </ul>` : ''}
      <h2>Mehr auf buscosun</h2>
      <p><a href="${route.path}">${escapeHtml(route.meta.title)}</a> · <a href="/wetter/">Wetter nach Ort</a> · <a href="/funktionen/">Alle Funktionen</a> · <a href="/wissen/">Wetterwissen</a> · <a href="/lizenzen/">Quellen &amp; Lizenzen</a></p>
      <p>Diese Ansicht: <a href="${path}">${SITE.url}${path}</a> — amtliche Quellen, höhenkorrigiert, ohne Konto, ohne Tracker.</p>
    </div>`;
}

export function homeHeadExtras() {
  const canonicalPath = '/';
  const url = SITE.url + '/';
  // E10c: Eigentumsnachweis fuer Search Console / Bing (leer, solange kein Token eingetragen ist).
  const extras = [`<link rel="alternate" type="application/rss+xml" title="buscosun — Wetterwissen &amp; Wetterlagen" href="/feed.xml" />`, ...verificationMetaTags()];
  const verify = extras.map((t) => `
    ${t}`).join('');
  return `<link rel="canonical" href="${url}" />${verify}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE.name}" />
    <meta property="og:title" content="buscosun — ${escapeHtml(SITE.tagline)}" />
    <meta property="og:description" content="${escapeHtml(SITE.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:locale" content="de_DE" />
    <meta property="og:image" content="${SITE.url}/og/home.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="buscosun — ${escapeHtml(SITE.tagline)}" />
    <meta name="twitter:description" content="${escapeHtml(SITE.description)}" />
    <meta name="twitter:image" content="${SITE.url}/og/home.png" />
    ${jsonLdScript(webAppJsonLd())}
    ${entityScripts()}`;
}
