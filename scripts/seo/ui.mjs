/**
 * Shared look of all static pages (audit/seo-redesign.md): page shell with header, search and footer, and the building
 * blocks (breadcrumb, FAQ, link cards, reading layout). Styles and script: scripts/seo/assets/, written once per build.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTE_BY_ID } from '../../src/router/routes.ts';
import { LAYER_SLUGS, LAYER_SLUG_TITLE } from '../../src/router/urlState.ts';
import { SEA_SPOT_FACTS } from '../../src/sea/seaSpotFacts.ts';
import { PLACES_ALL } from './places.mjs';
import { COUNTRIES, REGIONS, countryPath, regionOfPlace } from './regions.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const minus = (s) => s.replace('-', '−');
export const n0 = (v) => minus(nf0.format(Math.round(v) || 0));
export const n1 = (v) => minus(nf1.format(Math.abs(v) < 0.05 ? 0 : v));

/** Host of the relief pictures and of the temperature files (R2). */
export const CDN = 'https://cdn.buscosun-data.com';
export const PICTURES = `${CDN}/seo/v1`;
export const LIVE_TEMPS = `${CDN}/citytemp/v1/places/`;

/** Name shown on the page; "Garmisch/Zugspitze" is the summit, the town has its own page. */
export const placeName = (p) => (p.slug === 'garmisch-zugspitze' ? 'Zugspitze' : p.name);

const ISLANDS = 'Borkum|Helgoland|Juist|Langeoog|Norderney|Spiekeroog|Wangerooge|Sylt';
const SUMMITS = [
  // name in the text, nominative/accusative/dative article, "zu" form
  { re: '(?:Garmisch )?Zugspitze', name: 'Zugspitze', nom: 'die', acc: 'die', dat: 'der', zu: 'zur' },
  { re: 'Brocken', name: 'Brocken', nom: 'der', acc: 'den', dat: 'dem', zu: 'zum' },
];
/**
 * German grammar for islands and summits: "auf Juist", "auf der Zugspitze". The sentences of the place, region and
 * country pages are written for towns ("in …"); this runs once over the finished page. Headings, titles and addresses
 * that only carry the bare name ("Wetter Brocken") stay as they are.
 */
export function placeGrammar(html) {
  let out = html.replace(new RegExp(`\\b([Ii])n (${ISLANDS})(?![\\wäöüß-])`, 'g'), (_, i, n) => `${i === 'I' ? 'Auf' : 'auf'} ${n}`);
  for (const s of SUMMITS) {
    const end = '(?![\\wäöüß-])';
    out = out
      .replace(new RegExp(`\\b([Ii])n ${s.re}${end}`, 'g'), (_, i) => `${i === 'I' ? 'Auf' : 'auf'} ${s.dat} ${s.name}`)
      .replace(new RegExp(`\\b(für|um) ${s.re}${end}`, 'g'), `$1 ${s.acc} ${s.name}`)
      .replace(new RegExp(`\\b(bis|Mehr) (?:zu )?${s.re}${end}`, 'g'), `$1 ${s.zu} ${s.name}`)
      .replace(new RegExp(`\\b(zwischen [^<>."]{2,40} und) ${s.re}${end}`, 'g'), `$1 ${s.dat} ${s.name}`)
      .replace(new RegExp(`\\b(ist|hat|liegt|als) ${s.re}${end}`, 'g'), `$1 ${s.nom} ${s.name}`)
      .replace(new RegExp(`([.>"] ?)${s.re} (liegt|hat|ist) `, 'g'), `$1${s.nom[0].toUpperCase()}${s.nom.slice(1)} ${s.name} $2 `);
  }
  return out;
}

// ---- Styles, script, search list ---------------------------------------------------------------------------------------

const ASSET_DIR = 'seo-assets';
const hashed = (name, ext, text) => ({ file: `${name}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}.${ext}`, text });
const searchList = [
  ...PLACES_ALL.map((p) => [placeName(p), `/wetter/${p.slug}/`, p.region === p.name ? COUNTRIES[p.country].name : p.region]),
  ...REGIONS.filter((r) => r.hasPage).map((r) => [r.name, r.path, `${COUNTRIES[r.country].region}, ${r.places.length} Orte`]),
  ...Object.keys(COUNTRIES).map((c) => [COUNTRIES[c].name, countryPath(c), 'Land']),
];
const ASSETS = {
  css: hashed('seo', 'css', readFileSync(join(HERE, 'assets', 'seo.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n+/g, '\n').trim()),
  js: hashed('seo', 'js', readFileSync(join(HERE, 'assets', 'seo.js'), 'utf8')),
  index: hashed('orte', 'json', JSON.stringify(searchList)),
};
const href = (k) => `/${ASSET_DIR}/${ASSETS[k].file}`;
export function writeSeoAssets(dist) {
  mkdirSync(join(dist, ASSET_DIR), { recursive: true });
  for (const a of Object.values(ASSETS)) writeFileSync(join(dist, ASSET_DIR, a.file), a.text, 'utf8');
}

// ---- Names of internal pages -------------------------------------------------------------------------------------------

const ROUTE_LABEL = {
  '/': 'Startseite', '/wetter/': 'Wetter nach Ort', '/wissen/': 'Wetterwissen', '/funktionen/': 'Alle Werkzeuge', '/methodik/': 'Methodik', '/fuer/': 'Wetter nach Anwendung',
  '/glossar/': 'Glossar', '/faq/': 'Häufige Fragen', '/ueber/': 'Über buscosun', '/ohne-tracker/': 'Ohne Tracker', '/lizenzen/': 'Quellen und Lizenzen', '/wetterlage/': 'Wetterlagen',
  '/waldbrandgefahr/': 'Waldbrandgefahr nach Region', '/gletscher-atlas/': 'Gletscher-Atlas', '/impressum/': 'Impressum', '/datenschutz/': 'Datenschutz', '/kontakt/': 'Kontakt',
  '/wetterkarte': 'Wetterkarte', '/warnungen': 'Amtliche Warnungen', '/regenradar': 'Regenradar', '/tourenplanung': 'Tourenplanung', '/wetterarchiv': 'Wetterarchiv',
  '/atmosphaere': 'Vertikalschnitt', '/atmosphaere/querschnitt': 'Vertikalschnitt', '/globus': 'Globus', '/waldbrand': 'Brandradar', '/waldbrand/gefahrenindex': 'Gefahrenindex als Karte',
  '/waldbrand/aktive-braende': 'Aktive Brände', '/waldbrand/historie': 'Waldbrand-Historie', '/waldbrand/trockenheit': 'Trockenheit', '/waldbrand/thermalanomalien': 'Thermalanomalien', '/autobahnwetter': 'Autobahnwetter',
  '/seewetter': 'Seewetter', '/gletscher': 'Gletscher-Karte', '/flughafenwetter': 'Flughafenwetter', '/validierung': 'Validierung', '/feedback': 'Ideen und Vorschläge', '/buscosun-fusion': 'So entsteht die Vorhersage',
};
const ROUTE_LINE = {
  '/wetter/': 'Temperatur, 48 Stunden und Klima für 698 Orte', '/wissen/': 'Föhn, Nebel, Gewitter und mehr erklärt', '/funktionen/': 'Was jede Ansicht zeigt', '/methodik/': 'Wie die Zahlen entstehen', '/fuer/': 'Bergtour, Drohne, Baustelle, Hochzeit',
  '/glossar/': 'Fachbegriffe in einem Satz', '/faq/': 'Kurze Antworten zu Daten und Kosten', '/ueber/': 'Was buscosun ist und was nicht', '/ohne-tracker/': 'Und wie du es nachprüfst', '/lizenzen/': 'Woher alle Daten kommen', '/wetterlage/': 'Besondere Wetterlagen im Rückblick',
  '/waldbrandgefahr/': 'Karte und Zuständigkeit je Region', '/gletscher-atlas/': 'Alle Gletscher mit Fläche und Messreihe', '/wetterkarte': 'Wind, Regen, Temperatur und Wolken', '/warnungen': 'Im Wortlaut der Wetterdienste', '/regenradar': 'Wo es regnet und wohin es zieht',
  '/tourenplanung': 'Das Wetter zur Ankunftszeit', '/wetterarchiv': 'Jeder Tag seit 1940', '/atmosphaere/querschnitt': 'Wind und Wolken vom Boden bis in die Höhe', '/globus': 'Strömungen rund um die Erde', '/waldbrand': 'Wärmepunkte, Gefahr und Brandflächen',
  '/waldbrand/gefahrenindex': 'Der europäische Feuerwetterindex', '/waldbrand/aktive-braende': 'Wärmepunkte der letzten 24 Stunden', '/waldbrand/historie': 'Brandsaisons im Vergleich', '/autobahnwetter': 'Glätte und Regen auf der Strecke', '/seewetter': 'Wind, Wellen und Wasserstand',
  '/gletscher': 'Jeder Gletscher mit Steckbrief', '/flughafenwetter': 'Sicht, Wind und Wolken an 41 Flughäfen', '/validierung': 'Wie oft die Vorhersage stimmt',
};
const LABELS = new Map([
  ...Object.entries(ROUTE_LABEL).map(([k, label]) => [k, { label, kurz: ROUTE_LINE[k] }]),
  ...Object.entries(LAYER_SLUGS).map(([k, slug]) => [`/wetterkarte/${slug}`, { label: `Karte: ${LAYER_SLUG_TITLE[k]}` }]),
  ...PLACES_ALL.map((p) => [`/wetter/${p.slug}/`, { label: `Wetter ${placeName(p)}` }]),
  ...SEA_SPOT_FACTS.map((s) => [`/seewetter/${s.id}`, { label: `Seewetter ${s.name}` }]),
]);
const unknown = new Set();
/** generate-seo.mjs registers the names of all articles before the first page is rendered. */
export const registerLabels = (entries) => { for (const [path, v] of entries) LABELS.set(path, v); };
export const unknownLabels = () => [...unknown];
export function labelOf(path) {
  const clean = path.replace(/[?#].*$/, '');
  const hit = LABELS.get(path) ?? LABELS.get(clean);
  if (hit) return hit;
  unknown.add(path);
  const s = clean.split('/').filter(Boolean).pop()?.replace(/-/g, ' ') ?? path;
  return { label: s.charAt(0).toUpperCase() + s.slice(1) };
}

// ---- Shell -------------------------------------------------------------------------------------------------------------

const CHEV = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>';
const LENS = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8" cy="8" r="5.2"/><path d="M12 12l4 4"/></svg>';
const NAV = [['karte', '/wetterkarte', 'Wetterkarte'], ['radar', '/regenradar', 'Regenradar'], ['orte', '/wetter/', 'Orte'], ['wissen', '/wissen/', 'Wetterwissen'], ['tools', '/funktionen/', 'Werkzeuge']];
const navLinks = (active) => NAV.map(([id, path, label]) => `<a href="${path}"${id === active ? ' aria-current="page"' : ''}>${label}</a>`).join('');
const header = (active) => `<a class="skip" href="#inhalt">Zum Inhalt</a>
    <header class="top"><a class="logo" href="/"><img src="/icon.svg" alt="" width="28" height="28">buscosun</a><nav aria-label="Hauptmenü">${navLinks(active)}</nav><a class="find" href="/wetter/#suche" aria-label="Ort suchen">${LENS}<span>Ort suchen</span></a><details class="menu"><summary>Menü</summary><div>${navLinks(active)}</div></details></header>`;

const openRoute = (id) => !ROUTE_BY_ID[id].meta.noindex;
const FOOT = [
  ['Wetter nach Ort', [...Object.keys(COUNTRIES).map((c) => [countryPath(c), COUNTRIES[c].name]), ['/wetter/', 'Alle Orte'], ['/waldbrandgefahr/', 'Waldbrandgefahr nach Region'], ['/gletscher-atlas/', 'Gletscher-Atlas']]],
  ['Jetzt nachsehen', [['/wetterkarte', 'Wetterkarte'], ['/regenradar', 'Regenradar'], ['/warnungen', 'Amtliche Warnungen'], ['/tourenplanung', 'Tourenplanung'], ['/wetterarchiv', 'Wetterarchiv'],
    ...[['seewetter', 'Seewetter'], ['autobahnwetter', 'Autobahnwetter'], ['flughafenwetter', 'Flughafenwetter']].filter(([id]) => openRoute(id)).map(([id, l]) => [ROUTE_BY_ID[id].path, l])]],
  ['Verstehen', [['/wissen/', 'Wetterwissen'], ['/glossar/', 'Glossar'], ['/wetterlage/', 'Wetterlagen'], ['/fuer/', 'Wetter nach Anwendung'], ['/methodik/', 'Methodik'], ['/faq/', 'Häufige Fragen']]],
  ['buscosun', [['/ueber/', 'Über buscosun'], ['/ohne-tracker/', 'Ohne Tracker'], ['/lizenzen/', 'Quellen und Lizenzen'], ['/kontakt/', 'Kontakt'], ['/impressum/', 'Impressum'], ['/datenschutz/', 'Datenschutz']]],
];
const DEFAULT_SOURCES = 'Datenbasis: Deutscher Wetterdienst (GeoNutzV), GeoSphere Austria, MeteoSchweiz.';
const footer = (sources, note) => `<footer class="foot"><div class="in"><div class="fcols">${FOOT.map(([t, links]) => `<div><b>${t}</b>${links.map(([p, l]) => `<a href="${p}">${l}</a>`).join('')}</div>`).join('')}</div>
      <p>${sources || DEFAULT_SOURCES}</p>
      <p>${note ? `${note} ` : ''}buscosun ist kostenlos, ohne Werbung und ohne Tracker und gibt keine amtlichen Warnungen heraus.</p></div></footer>`;

/** Number and unit stay on one line. */
const keepUnits = (html) => html.replace(/(\d) (°C|%|mm|cm|km²|km\/h|km|m|h|ha|hPa|K)(?=[\s.,;:)<]|$)/g, '$1\u00a0$2');

/** Whole document. `main` = the sections inside <main>; `tail` = markup after the footer (inline script of the fire pages). */
export function page({ head, active = '', main, sources = '', note = '', tail = '', attrs = '', preload = '' }) {
  return `<!doctype html>
<html lang="de">
  <head>
${head}
    <link rel="preload" as="font" type="font/woff2" href="/fonts/league-spartan-400-latin.woff2" crossorigin>
    <link rel="preload" as="font" type="font/woff2" href="/fonts/league-spartan-700-latin.woff2" crossorigin>${preload}
    <link rel="stylesheet" href="${href('css')}">
    <script src="${href('js')}" data-index="${href('index')}" data-live="${LIVE_TEMPS}" defer></script>
  </head>
  <body>
    ${header(active)}
    <main id="inhalt"${attrs}>
${keepUnits(main)}
    </main>
    ${footer(sources, note)}${tail ? `\n    ${tail}` : ''}
  </body>
</html>
`;
}

// ---- Building blocks ---------------------------------------------------------------------------------------------------

/** `text | buscosun`, the name only where the whole title stays within what a result shows (60 characters). */
export const seoTitle = (t) => (t.length <= 49 ? `${t} | buscosun` : t);
/** First of the variants that fits into a search result; the last one is the fallback. */
export const fitting = (variants, max = 158) => variants.find((v) => v.length <= max) ?? variants[variants.length - 1];

export const crumbs = (items) => `<nav class="bc" aria-label="Brotkrumen">${items.map((c, i) => (i < items.length - 1 ? `<a href="${c.path}">${esc(c.name)}</a><span aria-hidden="true">/</span>` : `<span aria-current="page">${esc(c.name)}</span>`)).join('')}</nav>`;
export const foldout = (summary, html, cls = 'tab', open = false) => `<details class="${cls}"${open ? ' open' : ''}><summary>${summary}${CHEV}</summary>${html}</details>`;
export const faqList = (faqs) => `<div class="faq">${faqs.map((f, i) => foldout(esc(f.q), `<p>${esc(f.a)}</p>`, '', i === 0).replace(' class=""', '')).join('\n        ')}</div>`;
export const faqSection = (title, faqs, after = '') => (faqs?.length ? `<section class="in" id="fragen"><h2>${esc(title)}</h2>
        ${faqList(faqs)}${after}</section>` : '');
/** Link cards; an item is a path (name and line from the registry) or [path, label, line]. */
export function cards(items, cls = '') {
  return `<div class="go${cls ? ` ${cls}` : ''}">${items.map((it) => {
    const [path, label, line] = Array.isArray(it) ? it : [it, labelOf(it).label, labelOf(it).kurz];
    return `<a href="${esc(path)}"><b>${esc(label)}</b>${line ? `<span>${esc(line)}</span>` : ''}</a>`;
  }).join('')}</div>`;
}
export const pathLinks = (paths) => `<div class="links">${paths.map((p) => `<a href="${esc(p)}">${esc(labelOf(p).label)}</a>`).join('')}</div>`;
export const regionOf = (p) => { const r = regionOfPlace(p); return r?.hasPage ? r : null; };
export const button = (path, label, line = false) => `<a class="btn${line ? ' line' : ''}" href="${esc(path)}">${esc(label)}</a>`;
export const ctaBox = (title, text, path, label) => `<div class="cta"><div><b>${esc(title)}</b><p>${esc(text)}</p></div><a class="btn" href="${esc(path)}">${esc(label)}</a></div>`;
export const searchForm = (id) => `<form class="search" id="suche" role="search"><label for="${id}">Ort oder Region</label><div class="row"><input id="${id}" type="search" placeholder="Zum Beispiel Freiburg"><button class="btn">Suchen</button></div></form>`;
/** Wide tables scroll inside their own box instead of pushing the page sideways. */
export const scrollTables = (html) => html.replace(/<table/g, '<div class="tw"><table').replace(/<\/table>/g, '</table></div>');
const anchor = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/**
 * Reading page: tinted head with title and answer, table of contents, text, questions, further reading.
 * `sections` = [{ h2, html, id? }]; `side` = picture next to the title; `scene` = drawing below it.
 */
export function readingPage({ head, active, crumb, h1, lead, meta = '', side = '', scene = '', sections, cta = '', faqs = [], faqTitle = 'Häufige Fragen', after = '', sources, note, wide = false, toc = true, top = '', tail = '' }) {
  const list = sections.map((s) => ({ ...s, id: s.id || anchor(s.h2) }));
  const nav = toc && list.length > 1 ? `<aside><nav aria-label="Inhalt"><b>Auf dieser Seite</b>${list.map((s) => `<a href="#${s.id}">${esc(s.h2)}</a>`).join('')}${faqs.length ? '<a href="#fragen">Häufige Fragen</a>' : ''}</nav></aside>` : '<aside></aside>';
  const title = `${crumbs(crumb)}<h1>${esc(h1)}</h1>
        <p class="lead">${esc(lead)}</p>${meta}${top}`;
  return page({
    head, active, sources, note, tail,
    main: `      <section class="art ${scene ? 'scene' : 'tint'}"><div class="in${side ? ' side' : ''}">${side ? `<div>${title}</div>${side}` : title}</div>${scene}</section>
      <div class="in read">${nav}<article class="prose${wide ? ' wide' : ''}">
${list.map((s) => `<section id="${s.id}"><h2>${esc(s.h2)}</h2>
${scrollTables(s.html)}</section>`).join('\n')}
${cta}</article></div>
      ${faqSection(faqTitle, faqs)}
      ${after}`,
  });
}
export const moreSection = (title, items, cls = '') => (items.length ? `<section class="in"><h2>${esc(title)}</h2>${cards(items, cls)}</section>` : '');
/** Overview page: title, answer, cards, further links. */
export function hubPage({ head, active, crumb, h1, lead, top = '', main, sources, note }) {
  return page({ head, active, sources, note, main: `      <section class="art tint"><div class="in">${crumbs(crumb)}<h1>${esc(h1)}</h1>
        <p class="lead">${esc(lead)}</p>${top}</div></section>
      ${main}` });
}
