/**
 * Overview pages of the places (audit/seo-redesign.md): /wetter/, /wetter/<land>/ and /wetter/<land>/<region>/.
 * All numbers come from the place data (`regions.mjs` → `placeContent.mjs`); each page has its relief map and the
 * comparison of its places, none is a mere list of links.
 */
import { headBlock, SITE, faqJsonLd } from './content.mjs';
import { COUNTRIES, REGIONS, regionsOf, countryPath, statsOf } from './regions.mjs';
import { climateSourceLabel, GEONAMES_CREDIT_HTML } from './placeContent.mjs';
import { fireRegionLinkFor, fireCountryLink } from './fireRegions.mjs';
import { PLACES_ALL } from './places.mjs';
import { CDN, button, cards, crumbs, esc, faqSection, fitting, n0, n1, page, placeName, searchForm, seoTitle } from './ui.mjs';
import { meanTint, placeMap } from './geoUi.mjs';

const link = (p) => `<a href="/wetter/${p.slug}/">${esc(placeName(p))}</a>`;
const PRECONNECT = `\n    <link rel="preconnect" href="${CDN}">`;
const inRegion = (r) => (r.country === 'CH' ? `im Kanton ${r.name}` : r.name === 'Saarland' ? 'im Saarland' : r.name === 'Burgenland' ? 'im Burgenland' : `in ${r.name}`);
const inCountry = (code) => (code === 'CH' ? 'in der Schweiz' : `in ${COUNTRIES[code].name}`);

function sources(places, lakes) {
  const s = [...new Set(places.map(climateSourceLabel)), 'Gelände: Mapzen und AWS Terrain Tiles', 'Landbedeckung: ESA WorldCover 2021 (CC BY 4.0)', lakes ? 'Grenzen und Seen: Natural Earth' : 'Grenzen: Natural Earth'];
  return `Quellen dieser Seite: ${esc(s.join('; '))}; ${GEONAMES_CREDIT_HTML}.`;
}
const crumbJson = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE.url + c.path })) });
const trail = (code, region) => [{ name: 'Start', path: '/' }, { name: 'Wetter', path: '/wetter/' }, ...(code ? [{ name: COUNTRIES[code].name, path: countryPath(code) }] : []), ...(region ? [{ name: region.name, path: region.path }] : [])];

/** The opposites of a region or country: warmest, coldest, wettest, driest, sunniest. */
function opposites(st) {
  const rows = [['Am wärmsten', st.warmest, (r) => `${n1(r.mean)} °C`], ['Am kältesten', st.coldest, (r) => `${n1(r.mean)} °C`]];
  if (st.wettest && st.wettest.p !== st.driest.p) rows.push(['Am nassesten', st.wettest, (r) => `${n0(r.rr)} mm`], ['Am trockensten', st.driest, (r) => `${n0(r.rr)} mm`], ['Am sonnigsten', st.sunniest, (r) => `${n0(r.sun)} h`]);
  else rows.push(['Am höchsten', st.highest, (r) => `${n0(r.ele)} m`], ['Am tiefsten', st.lowest, (r) => `${n0(r.ele)} m`]);
  return `<dl class="ext">${rows.map(([k, r, f]) => `<div><dt>${k}</dt><dd>${f(r)}</dd><dd>${link(r.p)}</dd></div>`).join('')}</dl><p class="note">Mittel der Jahre 1991 bis 2020: Temperatur im Jahresmittel, Niederschlag und Sonnenstunden im ganzen Jahr.</p>`;
}

/** Comparison of all places; the script sorts it and adds the temperature of this hour. */
function comparison(st) {
  const raster = st.rasterN > 0, rows = [...st.rows].sort((a, b) => b.mean - a.mean);
  const head = ['Ort', 'Höhe', 'Jahresmittel', 'Juli am Tag', 'Januar nachts', ...(raster ? ['Niederschlag', 'Sonne', 'Frosttage'] : [])];
  const means = rows.map((r) => r.mean), lo = means[Math.round((means.length - 1) * 0.94)], hi = Math.max(means[Math.round((means.length - 1) * 0.03)], lo + 1);
  const colour = (t) => meanTint(1 + Math.max(0, Math.min(1, (t - lo) / (hi - lo))) * 11.5);
  const body = rows.map((r) => `<tr data-s="${r.p.slug}" data-mean="${r.mean.toFixed(2)}" data-ele="${r.ele}"${r.rr != null ? ` data-rr="${r.rr.toFixed(0)}" data-sun="${r.sun.toFixed(0)}"` : ''}><th scope="row">${link(r.p)}</th><td>${n0(r.ele)} m</td><td><i style="background:${colour(r.mean)}"></i>${n1(r.mean)} °C</td><td>${n1(r.tmaxJul)} °C</td><td>${n1(r.tminJan)} °C</td>${raster ? (r.rr != null ? `<td>${n0(r.rr)} mm</td><td>${n0(r.sun)} h</td><td>${n0(r.frost)}</td>` : '<td>–</td><td>–</td><td>–</td>') : ''}</tr>`).join('\n          ');
  const sorts = [['mean', 'Wärme'], ['ele', 'Höhe'], ...(raster ? [['rr', 'Regen'], ['sun', 'Sonne']] : []), ['name', 'Name']];
  return `<div class="pick sort" role="group" aria-label="Tabelle sortieren" hidden><span>Sortieren nach</span>${sorts.map(([k, l], i) => `<button type="button" value="${k}" aria-pressed="${!i}">${l}</button>`).join('')}</div>
        <div class="tw numt"><table class="cmp"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>
          ${body}
        </tbody></table></div>`;
}

function collection({ name, path, description, about, items }) {
  return { '@context': 'https://schema.org', '@type': 'CollectionPage', name, url: SITE.url + path, description, inLanguage: 'de', ...(about ? { about } : {}),
    mainEntity: { '@type': 'ItemList', numberOfItems: items.length, itemListElement: items.map(([path2, n], i) => ({ '@type': 'ListItem', position: i + 1, url: SITE.url + path2, name: n })) } };
}

/** Page of a federal state or canton. */
export function renderRegionPage(region) {
  const st = statsOf(region.places), c = COUNTRIES[region.country], R = region.name, at = inRegion(region), wet = st.wettest && st.wettest.p !== st.driest.p;
  const W = placeName(st.warmest.p), K = placeName(st.coldest.p), H = placeName(st.highest.p), L = placeName(st.lowest.p);
  const lead = `Wie warm ist es gerade ${at}, und wo ist es sonst am wärmsten, nassesten und sonnigsten? Die Karte zeigt ${st.n} Orte zwischen ${n0(st.lowest.ele)} m (${L}) und ${n0(st.highest.ele)} m (${H}). Im Jahresmittel liegen ${n1(st.warmest.mean - st.coldest.mean)} Grad zwischen ${W} und ${K}.`;
  const lage = [['tal', 'in Tal- oder Beckenlage'], ['hang', 'in Hanglage'], ['hoehe', 'auf Höhen und Kuppen'], ['eben', 'im flachen Gelände']].filter(([k]) => st.lage[k]).map(([k, t]) => `${n0(st.lage[k])} ${t}`);
  const facts = [`Von den ${st.n} Orten ${at} liegen ${lage.length > 1 ? `${lage.slice(0, -1).join(', ')} und ${lage.at(-1)}` : lage[0]}.`];
  if (wet) facts.push(`In ${placeName(st.wettest.p)} fallen im Jahr ${n0(st.wettest.rr)} mm Niederschlag, in ${placeName(st.driest.p)} nur ${n0(st.driest.rr)} mm. Frost gibt es in ${placeName(st.mostFrost.p)} an ${n0(st.mostFrost.frost)} Tagen im Jahr, in ${placeName(st.leastFrost.p)} an ${n0(st.leastFrost.frost)}.`);
  const lakes = st.lakes.length ? ` An einem großen See liegen ${st.lakes.map((r) => `${link(r.p)} (${esc(r.lake.name)})`).join(', ')}.` : '';
  const faqs = [
    { q: `Welcher Ort ${at} ist am wärmsten?`, a: `Unter den ${st.n} Orten dieser Seite ${W}: Das Jahresmittel liegt bei ${n1(st.warmest.mean)} °C (1991 bis 2020). Am kältesten ist es in ${K} mit ${n1(st.coldest.mean)} °C.` },
    ...(wet ? [{ q: `Wo regnet es ${at} am meisten?`, a: `In ${placeName(st.wettest.p)}: Dort fallen ${n0(st.wettest.rr)} mm Niederschlag im Jahr (1991 bis 2020). Am trockensten ist ${placeName(st.driest.p)} mit ${n0(st.driest.rr)} mm.` },
      { q: `Wo scheint ${at} am häufigsten die Sonne?`, a: `In ${placeName(st.sunniest.p)} mit ${n0(st.sunniest.sun)} Sonnenstunden im Jahr. Am wenigsten sind es in ${placeName(st.dullest.p)} mit ${n0(st.dullest.sun)} Stunden.` }] : []),
    { q: `Welcher Ort ${at} liegt am höchsten?`, a: `${H} mit ${n0(st.highest.ele)} m. Am tiefsten liegt ${L} mit ${n0(st.lowest.ele)} m.` },
  ];
  const description = fitting([
    `Temperatur jetzt an ${st.n} Orten ${at}, dazu der Vergleich: wo es am wärmsten ist, wo am meisten Regen fällt und wo die Sonne am längsten scheint.`,
    `Temperatur jetzt an ${st.n} Orten ${at} und der Vergleich nach Wärme, Regen, Sonne und Höhe.`]);
  const title = seoTitle(fitting([`Wetter ${R}: ${st.n} Orte auf der Karte im Vergleich`, `Wetter ${R}: ${st.n} Orte im Vergleich`, `Wetter ${R}: ${st.n} Orte`], 60));
  const fire = fireRegionLinkFor(region.country, R), path = region.path, tr = trail(region.country, region);
  const others = regionsOf(region.country).filter((r) => r !== region && r.hasPage);
  const head = headBlock({ title, description, canonicalPath: path, locale: 'de-DE', ogImage: '/og/wetter-default.png', jsonLd: [
    collection({ name: `Wetter ${at}`, path, description, about: { '@type': 'AdministrativeArea', name: R, containedInPlace: { '@type': 'Country', name: c.name } }, items: st.rows.map((r) => [`/wetter/${r.p.slug}/`, placeName(r.p)]) }),
    crumbJson(tr), faqJsonLd(faqs)] });
  return page({
    head, active: 'orte', preload: PRECONNECT, sources: sources(region.places, !!lakes),
    main: `      <section class="in maphero"><div>${crumbs(tr.slice(1))}<h1>Wetter ${esc(at)}</h1><p class="lead">${esc(lead)}</p><p class="btns">${button('/wetterkarte', 'Wetterkarte öffnen')}${fire ? button(fire.path, fire.label, true) : ''}</p></div>
        ${placeMap(`${region.country.toLowerCase()}-${region.slug}`, st.rows, { alt: `Geländekarte ${R} mit ${st.n} Orten, eingefärbt nach der mittleren Jahrestemperatur`, labels: 9 })}</section>
      <section class="band"><div class="in"><h2>Die Gegensätze</h2>${opposites(st)}</div></section>
      <section class="in"><h2>Alle ${st.n} Orte im Vergleich</h2>${comparison(st)}<p class="note">${facts.map(esc).join(' ')}${lakes} Klimawerte 1991 bis 2020, <a href="/methodik/ortsseiten/">so entstehen sie</a>.</p></section>
      ${faqSection(`Häufige Fragen zum Wetter ${at}`, faqs)}
      <section class="in"><h2>Weitere ${c.regions} ${inCountry(region.country)}</h2><ul class="regs">${others.map((r) => `<li><a href="${r.path}">${esc(r.name)}</a> <span>${r.places.length} Orte</span></li>`).join('')}</ul><p class="note"><a href="${countryPath(region.country)}">Alle Orte ${inCountry(region.country)}</a></p></section>`,
  });
}

const regionList = (regs) => `<ul class="regs">${regs.map((r) => { const s = statsOf(r.places); return `<li><a href="${r.path}">${esc(r.name)}</a> <span>${s.n} Orte</span><small>${n0(s.lowest.ele)} bis ${n0(s.highest.ele)} m, im Jahresmittel ${n1(s.coldest.mean)} bis ${n1(s.warmest.mean)} °C</small></li>`; }).join('')}</ul>`;

/** Page of a country: map, regions with numbers, small regions with their places. */
export function renderCountryPage(code) {
  const c = COUNTRIES[code], regs = regionsOf(code), all = regs.flatMap((r) => r.places), st = statsOf(all), at = inCountry(code), path = countryPath(code), tr = trail(code);
  const big = regs.filter((r) => r.hasPage), small = regs.filter((r) => !r.hasPage), fire = fireCountryLink(code);
  const W = placeName(st.warmest.p), K = placeName(st.coldest.p);
  const lead = `Die Temperatur jetzt an ${st.n} Orten ${at}, von ${placeName(st.lowest.p)} (${n0(st.lowest.ele)} m) bis ${placeName(st.highest.p)} (${n0(st.highest.ele)} m). Zu jedem Ort gibt es die nächsten 48 Stunden und das Klima im Jahresverlauf: Im Jahresmittel reicht die Spanne von ${n1(st.coldest.mean)} °C in ${K} bis ${n1(st.warmest.mean)} °C in ${W}.`;
  const faqs = [
    { q: `Welcher Ort ${at} ist am wärmsten?`, a: `Unter den ${st.n} Orten dieser Seite ${W} mit ${n1(st.warmest.mean)} °C im Jahresmittel (1991 bis 2020). Am kältesten ist ${K} mit ${n1(st.coldest.mean)} °C.` },
    ...(st.rasterN ? [{ q: `Wo regnet es ${at} am meisten?`, a: `Unter diesen Orten in ${placeName(st.wettest.p)} mit ${n0(st.wettest.rr)} mm Niederschlag im Jahr. Am wenigsten fällt in ${placeName(st.driest.p)} mit ${n0(st.driest.rr)} mm.` },
      { q: `Wo scheint ${at} am häufigsten die Sonne?`, a: `In ${placeName(st.sunniest.p)} mit ${n0(st.sunniest.sun)} Sonnenstunden im Jahr, gemittelt über 1991 bis 2020.` }] : []),
    { q: `Wie viele Orte zeigt buscosun ${at}?`, a: `${st.n} Orte in ${regs.length} ${code === 'CH' ? 'Kantonen' : 'Bundesländern'}, jeweils mit der Temperatur für 48 Stunden, dem Klima im Jahresverlauf, Sonnenzeiten und der Lage im Gelände. Für jeden anderen Ort öffnet die Suche der Wetterkarte die Vorhersage.` },
  ];
  const title = seoTitle(`Wetter ${c.name}: ${st.n} Orte nach ${c.region}`);
  const description = `Temperatur jetzt an ${st.n} Orten ${at}, sortiert nach ${code === 'CH' ? 'Kantonen' : 'Bundesländern'}. Mit Karte, den nächsten 48 Stunden und dem Klima im Jahresverlauf.`;
  const head = headBlock({ title, description, canonicalPath: path, locale: 'de-DE', ogImage: '/og/wetter-default.png', jsonLd: [
    collection({ name: `Wetter ${at}`, path, description, about: { '@type': 'Country', name: c.name }, items: big.map((r) => [r.path, r.name]) }), crumbJson(tr), faqJsonLd(faqs)] });
  return page({
    head, active: 'orte', preload: PRECONNECT, sources: sources(all, false),
    main: `      <section class="in maphero${code === 'DE' ? ' tall' : ''}"><div>${crumbs(tr.slice(1))}<h1>Wetter ${at}</h1><p class="lead">${esc(lead)}</p>${searchForm('q')}${fire ? `<p class="often"><a href="${fire.path}">${esc(fire.label)}</a><a href="/wetterkarte">Wetterkarte</a><a href="/regenradar">Regenradar</a></p>` : ''}</div>
        ${placeMap(code.toLowerCase(), st.rows, { alt: `Geländekarte ${c.name} mit ${st.n} Orten, eingefärbt nach der mittleren Jahrestemperatur`, labels: code === 'DE' ? 14 : 9, small: true })}</section>
      <section class="band"><div class="in"><h2>${c.regions} ${at}</h2>${regionList(big)}${small.length ? `<h3>Weitere Orte</h3><p>${small.map((r) => `${esc(r.name)}: ${r.places.map(link).join(', ')}`).join('. ')}.</p>` : ''}</div></section>
      <section class="in"><h2>Die Gegensätze</h2>${opposites(st)}</section>
      ${faqSection(`Häufige Fragen zum Wetter ${at}`, faqs)}
      <section class="in"><h2>Weitere Länder</h2>${cards([...Object.keys(COUNTRIES).filter((k) => k !== code).map((k) => [countryPath(k), COUNTRIES[k].name, `${PLACES_ALL.filter((p) => p.country === k).length} Orte mit Karte und Vergleich`]), ['/wetter/', 'Alle Orte', 'Suche und Karte für alle drei Länder'], ['/gletscher-atlas/', 'Gletscher-Atlas', 'Fläche, Länge und Massenbilanz in den Alpen']])}</section>`,
  });
}

/** /wetter/: search, map of all places, regions, complete list. */
export function renderPlacesHub(updated) {
  const st = statsOf(PLACES_ALL), path = '/wetter/', tr = trail();
  const title = 'Wetter nach Ort: Deutschland, Österreich und Schweiz';
  const description = `Temperatur jetzt an ${st.n} Orten, die nächsten 48 Stunden und das Klima im Jahresverlauf. Direkt suchen oder über Bundesland und Kanton auf der Karte finden.`;
  const big = ['berlin', 'hamburg', 'muenchen', 'koeln', 'frankfurt-am-main', 'stuttgart', 'leipzig', 'wien', 'innsbruck', 'graz', 'zuerich', 'bern'].map((s) => PLACES_ALL.find((p) => p.slug === s)).filter(Boolean);
  const head = headBlock({ title, description, canonicalPath: path, locale: 'de-DE', ogImage: '/og/wetter.png', jsonLd: [
    { ...collection({ name: 'Wetter nach Ort', path, description, items: Object.keys(COUNTRIES).map((c) => [countryPath(c), COUNTRIES[c].name]) }), ...(updated ? { dateModified: updated } : {}) }, crumbJson(tr)] });
  const lead = `Das Wetter an ${st.n} Orten in Deutschland, Österreich und der Schweiz: die Temperatur jetzt, die nächsten 48 Stunden und das Klima im Jahresverlauf, vom Strand bis auf die Zugspitze.`;
  return page({
    head, active: 'orte', preload: PRECONNECT, sources: sources(PLACES_ALL, false),
    main: `      <section class="in maphero tall"><div>${crumbs(tr)}<h1>Wetter nach Ort</h1><p class="lead">${esc(lead)}</p>${searchForm('q')}<p class="often">${big.map(link).join('')}</p></div>
        ${placeMap('dach', st.rows, { alt: `Geländekarte von Deutschland, Österreich und der Schweiz mit ${st.n} Orten, eingefärbt nach der mittleren Jahrestemperatur`, labels: 15, small: true })}</section>
${Object.keys(COUNTRIES).map((code, i) => { const c = COUNTRIES[code], regs = regionsOf(code), all = regs.flatMap((r) => r.places).sort((a, b) => placeName(a).localeCompare(placeName(b), 'de')); return `      <section${i % 2 ? '' : ' class="band"'}><div class="in"><h2><a href="${countryPath(code)}">${c.name}</a></h2>${regionList(regs.filter((r) => r.hasPage))}<h3>Alle ${all.length} Orte von A bis Z</h3><ul class="all">${all.map((p) => `<li>${link(p)}</li>`).join('')}</ul></div></section>`; }).join('\n')}`,
  });
}
export { REGIONS };
