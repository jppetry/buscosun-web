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
import { toSlug } from './places.mjs';
import { crumbsFor } from './regions.mjs';
// Phase 3: Orte der zweiten Welle stehen nicht in der Ortstabelle der App (`placeSlugs.json`); ihr Karten-Link trägt den Ort
// in der Query — exakt so, wie ihn `mapPathForPlace` für einen freien Ort schreibt (`verify:routing` prüft die Parität).
import { mapPathForPlaceDefault, buildRadarUrl } from '../../src/router/urlState.ts';
import { DASH_VIEW_KEY, DASH_VIEW_DASHBOARD } from '../../src/dashboard/viewKey.ts';
const TABLE_SLUGS = new Set(JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'router', 'placeSlugs.json'), 'utf8')).map((r) => r[0]));
const freePlace = (p) => ({ name: p.name, lat: p.lat, lon: p.lon, country: p.country });
import { CLIMA_YEARS } from './climate.mjs';
import { climateOf, climateSourceLabel, seaPlaceLinks } from './placeContent.mjs';
import { verificationMetaTags } from './verification.mjs';
import { ARTICLE_SNIPPETS, EXPLAINER_SNIPPETS, TOOL_SNIPPETS } from './snippets.mjs';
import { sceneOf } from './scenes.mjs';
import { PICTURES, cards, ctaBox, hubPage, labelOf, moreSection, n0, n1, placeName, readingPage, seoTitle } from './ui.mjs';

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

const COUNTRY_NAME = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' };
const LOCALE = { DE: 'de-DE', AT: 'de-AT', CH: 'de-CH' };

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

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

/** The rain radar at the place (SH1: readable slug like the weather map). */
export function radarPermalink(place) {
  const land = String(place.country).toLowerCase();
  return TABLE_SLUGS.has(place.slug) ? `/regenradar/${place.slug}${land === 'de' ? '' : `?land=${land}`}` : buildRadarUrl(freePlace(place), { slug: toSlug(place.name), inTable: false }, null);
}

/** The same place in the dashboard view (`ansicht=dashboard`). */
export function dashboardPermalink(place) {
  return mapPermalink(place, [[DASH_VIEW_KEY, DASH_VIEW_DASHBOARD]]);
}

/** Datenquellen je Land (ehrlich, deckungsgleich mit der App). */
function sourcesFor(country) {
  if (country === 'DE') return 'DWD (ICON-D2/MOSMIX, RADOLAN-RV, Satelliten-Blitze, UV, Pollen, amtliche Warnungen)';
  if (country === 'AT') return 'GeoSphere Austria (C-LAEF, INCA, TAWES) + ICON-D2 im Grenzbereich';
  return 'MeteoSwiss (SMN, rzc-Radar) + GeoSphere C-LAEF + ICON-D2 im Grenzbereich';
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
  const picture = /^https:/.test(ogImage || '') ? ogImage : SITE.url + (ogImage || DEFAULT_OG_IMAGE);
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
    <meta property="og:image" content="${picture}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(ogt)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${picture}" />
    <!-- E10c: Auto-Discovery des Feeds. Er existierte, aber keine Seite verwies darauf —
         Feed-Reader und Aggregatoren konnten ihn deshalb nicht finden. -->
    <link rel="alternate" type="application/rss+xml" title="buscosun — Wetterwissen &amp; Wetterlagen" href="/feed.xml" />
    ${jsonLd.map(jsonLdScript).join('\n    ')}
    ${entityScripts()}`;
}

/** Further reading of a tool page; targets behind `noindex` are left out until they are released. */
const seeAlso = (tool) => (tool.seeAlso || []).filter((l) => /^\/(wetter|funktionen|fuer)\//.test(l.href) || !metaForPath(l.href.replace(/\/$/, '')).noindex).map((l) => [l.href, l.label, labelOf(l.href).kurz]);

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

const MONTH = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
/** 2026-11-01 → 1. November 2026 */
export const longDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d}. ${MONTH[m - 1]} ${y}`; };
const snippet = (table, slug) => { const s = table[slug]; if (!s) throw new Error(`no search text for "${slug}" in scripts/seo/snippets.mjs`); return s; };
const sourceList = (list) => (list || []).map((s) => `<a href="${s.url}" rel="nofollow noopener" target="_blank">${escapeHtml(s.name)}</a>`).join(', ');
/** Places as a comparison list (name, region, height, yearly mean). */
function placeList(slugs, title) {
  const list = (slugs || []).map((slug) => PLACE_BY_SLUG[slug]).filter(Boolean);
  return list.length ? `<section class="band"><div class="in"><h2>${escapeHtml(title)}</h2><ul class="near cols">${list.map((p) => `<li><a href="/wetter/${p.slug}/">${escapeHtml(placeName(p))}</a><span>${escapeHtml(p.region)}, ${n0(p.ele)} m</span><b>${n1(climateOf(p).meanTemp)} °C</b></li>`).join('')}</ul><p class="note">Rechts das Jahresmittel der Temperatur. Auf jeder Ortsseite stehen die Temperatur jetzt und der Verlauf für 48 Stunden.</p></div></section>` : '';
}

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

/** The app view that shows the phenomenon right now: the button in the middle of an explainer. */
const EXPLAINER_VIEW = {
  foehn: ['Weht gerade Föhn?', 'Der Vertikalschnitt zeigt den Wind vom Tal bis über den Kamm.', '/atmosphaere/querschnitt'],
  temperaturinversion: ['Ist es oben gerade wärmer?', 'Der Vertikalschnitt zeigt die Temperatur vom Boden bis in die Höhe.', '/atmosphaere/querschnitt'],
  'nebel-hochnebel-nebelobergrenze': ['Wo liegen heute die Wolken?', 'Der Vertikalschnitt zeigt die Bewölkung über dem Gelände.', '/atmosphaere/querschnitt'],
  thermik: ['Wie ist die Luft geschichtet?', 'Der Vertikalschnitt zeigt Temperatur, Wind und Wolken über dem Gelände.', '/atmosphaere/querschnitt'],
  talwind: ['Wie weht der Wind gerade?', 'Der Vertikalschnitt zeigt den Wind über dem Tal.', '/atmosphaere/querschnitt'],
  'skew-t': ['Die Atmosphäre als Bild', 'Der Vertikalschnitt zeigt Wind, Temperatur und Wolken über dem Gelände.', '/atmosphaere/querschnitt'],
  schneefallgrenze: ['Wo schneit es gerade?', 'Die Wetterkarte zeigt Regen, Schnee und Temperatur.', '/wetterkarte'],
  'gewitter-unwetter': ['Ist ein Gewitter in der Nähe?', 'Das Regenradar zeigt, wohin die Niederschläge ziehen.', '/regenradar'],
  'gewitterzellen-konrad': ['Ziehen gerade Gewitter durch?', 'Das Regenradar zeigt die aktuellen Niederschläge.', '/regenradar'],
  'hagel-meshs-poh': ['Ziehen gerade Gewitter durch?', 'Das Regenradar zeigt die aktuellen Niederschläge.', '/regenradar'],
  'regenradar-radolan-inca-rzc': ['Kommt Regen?', 'Das Regenradar zeigt die Messung und die nächsten Stunden.', '/regenradar'],
  'windboeen-sturm': ['Wie stark weht es?', 'Die Wetterkarte zeigt Wind und Böen für die nächsten Tage.', '/wetterkarte/wind'],
  'windgrenzwerte-arbeit-drohne': ['Wie stark weht es?', 'Die Wetterkarte zeigt Wind und Böen für die nächsten Tage.', '/wetterkarte/wind'],
  'fire-weather-index': ['Wie hoch ist der Index heute?', 'Das Brandradar zeigt den europäischen Feuerwetterindex als Karte.', '/waldbrand/gefahrenindex'],
  'waldbrandwarnstufen-de-at-ch': ['Wie ist die Lage in deiner Region?', 'Feuerwetter heute und die zuständige Stelle je Bundesland und Kanton.', '/waldbrandgefahr/'],
  'thermalanomalien-firms': ['Was sieht der Satellit gerade?', 'Das Brandradar zeigt die Wärmepunkte der letzten 24 Stunden.', '/waldbrand/aktive-braende'],
  klimastreifen: ['Die Streifen für deinen Ort', 'Das Wetterarchiv zeigt jeden Ort seit 1940.', '/wetterarchiv'],
  'kenntage-hitzetage-frosttage': ['Wie viele Hitzetage hatte dein Ort?', 'Das Wetterarchiv zeigt jeden Ort seit 1940.', '/wetterarchiv'],
  trockenperioden: ['Wie trocken war es bei dir?', 'Das Wetterarchiv zeigt jeden Ort seit 1940.', '/wetterarchiv'],
  'wachstumsgradtage-heizgradtage': ['Wie warm war das Jahr bei dir?', 'Das Wetterarchiv zeigt jeden Ort seit 1940.', '/wetterarchiv'],
  'seegang-wellenhoehe': ['Wie hoch sind die Wellen?', 'Seewetter zeigt Seegang und Wind für Nord- und Ostsee.', '/seewetter'],
  seewetterbericht: ['Was sagt der Seewetterbericht heute?', 'Seewetter zeigt ihn im Wortlaut, dazu Wind und Seegang.', '/seewetter'],
};
const DEFAULT_VIEW = ['Und das Wetter bei dir?', 'Karte, Regen und Vorhersage für jeden Ort.', '/wetterkarte'];
const viewBox = (slug) => { const [t, text, path] = EXPLAINER_VIEW[slug] ?? DEFAULT_VIEW; return ctaBox(t, text, path, `${labelOf(path).label} öffnen`); };

export function renderExplainerPage(ex, allBySlug, audiences = []) {
  const meta = snippet(EXPLAINER_SNIPPETS, ex.slug);
  const head = headBlock({
    title: seoTitle(meta.title), description: meta.description, canonicalPath: `/wissen/${ex.slug}/`, locale: 'de-DE', noindex: ex.status !== 'full', ogImage: explainerOgImage(ex),
    jsonLd: [articleJsonLd(ex), faqJsonLd(ex.faqs || []), explainerBreadcrumbJsonLd(ex)],
  });
  const related = [...(ex.relatedExplainers || []).filter((s) => allBySlug[s]).map((s) => `/wissen/${s}/`), ...audiencesLinkingTo(ex.slug, audiences).map((a) => `/fuer/${a.slug}/`)].slice(0, 8);
  return readingPage({
    head, active: 'wissen', crumb: [{ name: 'Start', path: '/' }, { name: 'Wetterwissen', path: '/wissen/' }, { name: ex.title }], h1: ex.h1, lead: ex.answer, scene: sceneOf(ex.slug),
    sections: ex.sections || [], cta: viewBox(ex.slug), faqs: ex.faqs, faqTitle: `Häufige Fragen zu ${ex.title}`,
    after: `${placeList(ex.relatedPlaces, 'Passende Orte')}${moreSection('Weiterlesen', related)}`,
    sources: `${ex.sources?.length ? `Quellen: ${sourceList(ex.sources)}. ` : ''}Zuletzt inhaltlich geändert am ${longDate(ex.dateModified)}.`,
  });
}

const WISSEN_GROUPS = [
  ['Berge und Täler', ['foehn', 'temperaturinversion', 'nebel-hochnebel-nebelobergrenze', 'schneefallgrenze', 'talwind', 'thermik', 'hoehenkorrektur-lapse-rate']],
  ['Gewitter, Wind und Regen', ['gewitter-unwetter', 'gewitterzellen-konrad', 'hagel-meshs-poh', 'windboeen-sturm', 'windgrenzwerte-arbeit-drohne', 'regenradar-radolan-inca-rzc']],
  ['Vorhersage verstehen', ['modellvergleich-unsicherheit', 'skew-t']],
  ['Meer und Küste', ['seewetterbericht', 'seegang-wellenhoehe']],
  ['Feuer und Trockenheit', ['waldbrandwarnstufen-de-at-ch', 'fire-weather-index', 'thermalanomalien-firms', 'trockenperioden']],
  ['Klima in Zahlen', ['klimastreifen', 'kenntage-hitzetage-frosttage', 'wachstumsgradtage-heizgradtage']],
  ['Licht und Körper', ['goldene-blaue-stunde', 'lichtverschmutzung-bortle', 'biowetter']],
];
const breadcrumb = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ name: 'Start', path: '/' }, ...items].map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE.url + c.path })) });
const itemList = (paths) => ({ '@type': 'ItemList', numberOfItems: paths.length, itemListElement: paths.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE.url + p, name: labelOf(p).label })) });

/** /wissen/: all explainers by subject. */
export function renderWissenHub(explainers) {
  const paths = explainers.map((e) => `/wissen/${e.slug}/`), grouped = new Set(WISSEN_GROUPS.flatMap(([, s]) => s));
  const rest = explainers.map((e) => e.slug).filter((s) => !grouped.has(s));
  const description = `${explainers.length} Wetterthemen verständlich erklärt: Föhn, Inversion, Nebelobergrenze, Schneefallgrenze, Gewitter, Wind und mehr. Mit Zahlen, Schaubildern und Quellen.`;
  const head = headBlock({
    title: seoTitle('Wetterwissen: Föhn, Nebel, Gewitter und mehr erklärt'), description, canonicalPath: '/wissen/', locale: 'de-DE', ogImage: '/og/wissen.png',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Wetterwissen', url: SITE.url + '/wissen/', description, mainEntity: itemList(paths) }, breadcrumb([{ name: 'Wetterwissen', path: '/wissen/' }])],
  });
  return hubPage({
    head, active: 'wissen', crumb: [{ name: 'Start', path: '/' }, { name: 'Wetterwissen' }], h1: 'Wetterwissen',
    lead: 'Warum wird es bei Föhn so warm, ab welcher Höhe scheint über dem Nebel die Sonne, und was braucht ein Gewitter? Hier stehen die Antworten, mit Zahlen, Schaubildern und Quellen. Jede Seite beginnt mit der kurzen Antwort und geht danach ins Detail.',
    main: [...WISSEN_GROUPS, ...(rest.length ? [['Weitere Themen', rest]] : [])].map(([t, slugs], i) => `<section${i % 2 ? ' class="band"' : ''}><div class="in"><h2>${t}</h2>${cards(slugs.filter((s) => paths.includes(`/wissen/${s}/`)).map((s) => `/wissen/${s}/`))}</div></section>`).join('\n      ')
      + `\n      ${moreSection('Nachschlagen', ['/glossar/', '/methodik/', '/fuer/', '/faq/'])}`,
  });
}

// --- Tool-Landingpages (/funktionen/) ---------------------------------------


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

/** Day of the screenshots; part of the file name because R2 serves them as immutable. */
const SHOT_DATE = '2027-01-02';
/** Screenshot of the view, 1280 × 800, on R2 under seo/v1/app/ (audit/seo-redesign.md says how to retake it); the og picture is only a text card. */
const toolPicture = (tool) => `<figure class="shot"><img src="${PICTURES}/app/${tool.slug}-${SHOT_DATE}.webp" alt="Bildschirmfoto: ${escapeHtml(tool.title)} auf buscosun" width="1280" height="800" fetchpriority="high"><figcaption>Bildschirmfoto vom ${longDate(SHOT_DATE)}</figcaption></figure>`;

/** Tool page: what the view shows, how to use it, what it cannot do. */
export function renderToolPage(tool) {
  const meta = snippet(TOOL_SNIPPETS, tool.slug);
  const head = headBlock({
    title: seoTitle(meta.title), description: meta.description, canonicalPath: `/funktionen/${tool.slug}/`, locale: 'de-DE', noindex: tool.status !== 'full', ogImage: toolOgImage(tool),
    jsonLd: [softwareApplicationJsonLd(tool), faqJsonLd(tool.faqs || []), toolBreadcrumbJsonLd(tool)],
  });
  const open = `<p class="btns"><a class="btn" href="${tool.deepLink}">${escapeHtml(tool.title)} öffnen</a></p>`;
  const sections = [...(tool.bullets?.length ? [{ h2: 'Auf einen Blick', html: `<ul class="facts">${tool.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` }] : []), ...(tool.sections || [])];
  return readingPage({
    head, active: 'tools', crumb: [{ name: 'Start', path: '/' }, { name: 'Werkzeuge', path: '/funktionen/' }, { name: tool.title }], h1: tool.h1, lead: tool.answer, top: open, side: toolPicture(tool),
    sections, faqs: tool.faqs, faqTitle: `Häufige Fragen: ${tool.title}`,
    after: `${moreSection('Passend dazu', seeAlso(tool))}${moreSection('Wetterwissen dazu', (tool.relatedExplainers || []).map((s) => `/wissen/${s}/`))}`,
  });
}

/**
 * Rechtsseiten (/impressum/, /datenschutz/, /kontakt/) — V-103.
 *
 * Bewusst OHNE `noindex`: ein Impressum muss auffindbar sein. Bewusst ohne
 * OG-Bild und ohne CTA — das sind Pflicht- und Informationsseiten, keine
 * Marketingflächen. Seiteninhalte liegen in `legal.mjs`.
 */
export function renderLegalPage(pg) {
  const canonicalPath = `/${pg.slug}/`;
  const head = headBlock({ title: seoTitle(pg.title), description: pg.description, canonicalPath, locale: 'de-DE', jsonLd: [breadcrumb([{ name: pg.title, path: canonicalPath }]), ...(pg.extraJsonLd ? [pg.extraJsonLd] : [])] });
  return readingPage({ head, crumb: [{ name: 'Start', path: '/' }, { name: pg.title }], h1: pg.h1, lead: pg.lead, sections: pg.sections, wide: true });
}

/**
 * Artikelseite für /methodik/<slug>/, /ueber/, /ohne-tracker/ (SEO/GEO 2026, E3):
 * Direktantwort-Lead, Abschnitte, FAQ, verwandte Seiten; TechArticle/AboutPage +
 * FAQPage + BreadcrumbList. `hub` = { path, name } für Brotkrumen (null = Wurzel).
 */
export function renderArticlePage(article, { hub = null, updated, ogImage, active = 'wissen' } = {}) {
  const canonicalPath = hub ? `${hub.path}${article.slug}/` : `/${article.slug}/`;
  const meta = snippet(ARTICLE_SNIPPETS, canonicalPath);
  const pg = { ...article, h1: meta.h1 ?? article.h1, description: meta.description };
  const url = SITE.url + canonicalPath;
  const changed = pg.dateModified ?? updated;
  const jsonLd = [
    {
      '@context': 'https://schema.org', '@type': pg.jsonLdType ?? 'TechArticle',
      headline: pg.h1, name: pg.title, description: pg.description, url, mainEntityOfPage: url,
      inLanguage: 'de-DE', datePublished: pg.datePublished ?? updated, dateModified: changed,
      author: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
      publisher: { '@type': 'Organization', name: SITE.name, url: SITE.url + '/' },
      isAccessibleForFree: true,
      // E9: Direktantwort als vorlesbarer Abschnitt auszeichnen (Assistenten, Voice-Ergebnisse).
      speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '.lead'] },
      image: [SITE.url + (ogImage || DEFAULT_OG_IMAGE)],
    },
    breadcrumb([...(hub ? [hub] : []), { name: pg.title, path: canonicalPath }]),
    ...(pg.faqs?.length ? [faqJsonLd(pg.faqs)] : []),
  ];
  const head = headBlock({ title: seoTitle(meta.title), description: pg.description, canonicalPath, locale: 'de-DE', ogImage, jsonLd });
  return readingPage({
    head, active, crumb: [{ name: 'Start', path: '/' }, ...(hub ? [hub] : []), { name: pg.title }], h1: pg.h1, lead: pg.answer,
    meta: `<p class="note">Stand ${longDate(changed)}. Die Zahlen zu buscosun stammen direkt aus dem Programmcode.</p>`,
    sections: pg.sections, faqs: pg.faqs, after: moreSection('Weiterlesen', pg.related || []),
  });
}

/** /methodik/: how the numbers are made. */
export function renderMethodikHub(pages, updated) {
  const description = `Höhenkorrektur, Quellenmix, Regenradar, Tourenplanung, Brandradar und Wettermodelle: ${pages.length} Seiten über die Rechenwege von buscosun, mit allen Grenzen.`;
  const paths = pages.map((pg) => `/methodik/${pg.slug}/`);
  const head = headBlock({
    ogImage: ogImageOr('methodik', DEFAULT_OG_IMAGE), title: seoTitle('Methodik: So rechnet buscosun das Wetter'), description, canonicalPath: '/methodik/', locale: 'de-DE',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Methodik', url: SITE.url + '/methodik/', description, dateModified: updated, mainEntity: itemList(paths) }, breadcrumb([{ name: 'Methodik', path: '/methodik/' }])],
  });
  return hubPage({
    head, active: 'wissen', crumb: [{ name: 'Start', path: '/' }, { name: 'Methodik' }], h1: 'So rechnet buscosun',
    lead: 'Jede Zahl auf buscosun hat einen Rechenweg, und jeder Rechenweg hat Grenzen. Diese Seiten legen beides offen: welche Quellen einfließen, welche Formeln und Schwellen gelten und was das Verfahren nicht kann.',
    main: `<section><div class="in">${cards(paths, 'three')}</div></section>
      ${moreSection('Mehr über buscosun', ['/ueber/', '/ohne-tracker/', '/lizenzen/', '/validierung'])}`,
  });
}

/** /funktionen/: all tools. */
export function renderFunktionenHub(tools) {
  const description = `${tools.length} Wetterwerkzeuge in einer App: Wetterkarte, Regenradar, Tourenplanung, Wetterarchiv, Seewetter, Brandradar und mehr. Kostenlos und ohne Tracker.`;
  const paths = tools.map((t) => `/funktionen/${t.slug}/`);
  const head = headBlock({
    title: seoTitle('Wetterkarte, Regenradar und mehr: alle Werkzeuge'), description, canonicalPath: '/funktionen/', locale: 'de-DE', ogImage: '/og/funktionen.png',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'buscosun-Funktionen', url: SITE.url + '/funktionen/', description, mainEntity: itemList(paths) }, breadcrumb([{ name: 'Werkzeuge', path: '/funktionen/' }])],
  });
  return hubPage({
    head, active: 'tools', crumb: [{ name: 'Start', path: '/' }, { name: 'Werkzeuge' }], h1: 'Alle Werkzeuge',
    lead: 'Wetterkarte, Regenradar, Tourenplanung und mehr: Hier steht zu jedem Werkzeug, was es zeigt, woher die Daten kommen und wo seine Grenzen liegen. Alles läuft im Browser, kostenlos und ohne Anmeldung.',
    main: `<section><div class="in">${cards(paths, 'three')}</div></section>
      ${moreSection('Passend dazu', ['/fuer/', '/wetter/', '/wissen/', '/methodik/'])}`,
  });
}

// --- Event-/Wetterlage-Artikel (/wetterlage/) -------------------------------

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

/** Wetterlage article: the whole text in the raw HTML. */
export function renderEventPage(ev) {
  const text = snippet(ARTICLE_SNIPPETS, `/wetterlage/${ev.slug}/`);
  const head = headBlock({
    title: seoTitle(text.title), description: text.description, canonicalPath: `/wetterlage/${ev.slug}/`, locale: 'de-DE', noindex: ev.status !== 'full',
    ogTitle: ev.ogTitle || ev.title, ogImage: ev.hero.url, jsonLd: [newsArticleJsonLd(ev), eventBreadcrumbJsonLd(ev)],
  });
  const changed = ev.dateModified !== ev.datePublished ? `, aktualisiert am <time datetime="${ev.dateModified}">${longDate(ev.dateModified)}</time>` : '';
  return readingPage({
    head, active: 'wissen', crumb: [{ name: 'Start', path: '/' }, { name: 'Wetterlagen', path: '/wetterlage/' }, { name: ev.section }], h1: text.h1 ?? ev.h1, lead: ev.dek,
    meta: `<p class="byline">Vom <time datetime="${ev.datePublished}">${longDate(ev.datePublished)}</time>${changed}</p>`,
    sections: ev.sections || [], after: `${placeList(ev.relatedPlaces, 'Betroffene Orte')}${moreSection('Hintergrund', (ev.relatedExplainers || []).map((s) => `/wissen/${s}/`))}`,
    note: 'Der Beitrag ordnet eine Wetterlage ein und ist keine amtliche Warnung. Verbindliche Warnungen geben die staatlichen Wetterdienste heraus.',
  });
}

/** /wetterlage/: articles, newest first. */
export function renderWetterlageHub(events) {
  const sorted = [...events].sort((a, b) => (a.datePublished < b.datePublished ? 1 : -1));
  const description = 'Besondere Wetterlagen in Deutschland, Österreich und der Schweiz eingeordnet: was passiert ist, welche Orte betroffen waren und wie es dazu kam.';
  const head = headBlock({
    title: seoTitle('Wetterlagen: Was war da los am Himmel?'), description, canonicalPath: '/wetterlage/', locale: 'de-DE', ogImage: '/og/wetterlage.png',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Wetterlagen', url: SITE.url + '/wetterlage/', description }, breadcrumb([{ name: 'Wetterlagen', path: '/wetterlage/' }])],
  });
  return hubPage({
    head, active: 'wissen', crumb: [{ name: 'Start', path: '/' }, { name: 'Wetterlagen' }], h1: 'Wetterlagen',
    lead: 'Besondere Wetterlagen in Deutschland, Österreich und der Schweiz, im Rückblick eingeordnet: was passiert ist, welche Orte betroffen waren und wie es meteorologisch dazu kam. Amtliche Warnungen stehen in der Warnkarte.',
    main: `<section><div class="in">${cards(sorted.map((e) => [`/wetterlage/${e.slug}/`, e.title, `${longDate(e.datePublished)}. ${labelOf(`/wetterlage/${e.slug}/`).kurz}`]), 'three')}</div></section>
      ${moreSection('Zum Weiterlesen', ['/warnungen', '/wissen/', '/wetterarchiv', '/glossar/'])}`,
  });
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
