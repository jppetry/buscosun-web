/**
 * Tool-/Funktions-Landingpages (build-only, reines Node-ESM).
 *
 * Indexierbare Seiten unter /funktionen/<slug>/ je echtem buscosun-Tool. Ziel:
 * teilbare, screenshot-fähige Einstiegsseiten (Community-Seeding, Digital PR) +
 * klassisches SEO. Wertversprechen + Datenbasis im rohen HTML; Live-Canvas ist
 * nur Enhancement. Deep-Link öffnet das Tool in der App.
 *
 * status: 'full' = indexierter Pilot. 'stub' = Scaffold (noindex).
 * deepLink: Pfad-Route in die SPA (Phase RT1, `src/router/routes.ts`) — kein
 *           Hash mehr; `scripts/verify-routing.mjs` prüft jeden Link gegen die Tabelle.
 */

import { SEA_TOOL, GLACIER_TOOL, ROAD_TOOL } from './nicheTools.mjs';
import { ROAD_INDEXABLE } from '../../src/router/routes.ts';

const PUBLISHED = '2026-06-26';
const MODIFIED = '2026-06-26';
/** Etappe E4 (SEO-PLAN.md): Scaffolds zu vollen Seiten ausgebaut. */
const MODIFIED_E4 = '2026-09-05';

export const TOOLS = [
  // ---------------------------------------------------------------- PILOT 1
  {
    slug: 'wetterkarte',
    title: 'Interaktive Wetterkarte',
    h1: 'Interaktive Wetterkarte für DACH',
    status: 'full',
    deepLink: '/wetterkarte',
    answer:
      'Die interaktive Wetterkarte von buscosun zeigt Wind, Niederschlag, Temperatur, Wolken, Satellit, ' +
      'Blitze und Messstationen für Deutschland, Österreich und die Schweiz auf einer flüssigen Vektorkarte. ' +
      'Alle Layer stammen aus amtlichen Quellen, sind höhenkorrigiert und ohne Tracker direkt im Browser nutzbar.',
    bullets: [
      'Layer: Wind (ICON-D2), Niederschlagsradar (RADOLAN-RV/INCA/MeteoSwiss), Temperatur (höhenkorrigiert), Wolken, Satellit, Blitze, Stationen',
      'Flüssige MapLibre-Vektorkarte mit Zeit-Schieber',
      'Amtliche Quellen: DWD · GeoSphere Austria · MeteoSwiss',
      'Keine Tracker, kein Konto, läuft komplett im Browser',
    ],
    sections: [
      {
        id: 'layer',
        h2: 'Welche Wetter-Layer die Karte zeigt',
        html:
          '<p>Die Karte kombiniert mehrere amtliche Datenquellen zu frei kombinierbaren Layern: das ' +
          '<strong>Windfeld</strong> aus ICON-D2, das <strong>Niederschlagsradar</strong> (in Deutschland ' +
          'RADOLAN-RV, in Österreich INCA, in der Schweiz das MeteoSwiss-Radar), die <strong>höhenkorrigierte ' +
          'Temperatur</strong>, Bewölkung, Satellitenbild, Blitze und Messstationen. So entsteht ein ' +
          'einheitliches DACH-Bild über alle Landesgrenzen hinweg.</p>',
      },
      {
        id: 'hoehenkorrektur',
        h2: 'Warum die Temperatur höhenkorrigiert ist',
        html:
          '<p>Wettermodelle nutzen ein grobes Geländeraster. buscosun rechnet die Temperatur über ein ' +
          'digitales Geländemodell und eine ortsabhängige Lapse-Rate auf die tatsächliche Höhe um — ein ' +
          'Unterschied von mehreren Grad in Bergregionen. Mehr dazu im Beitrag ' +
          '<a href="/wissen/hoehenkorrektur-lapse-rate/">Höhenkorrektur &amp; Lapse-Rate</a>.</p>',
      },
    ],
    faqs: [
      { q: 'Welche Daten zeigt die Wetterkarte?', a: 'Wind, Niederschlagsradar, höhenkorrigierte Temperatur, Wolken, Satellit, Blitze und Messstationen aus amtlichen Quellen (DWD, GeoSphere Austria, MeteoSwiss).' },
      { q: 'Kostet die Wetterkarte etwas?', a: 'Nein. Die Karte ist kostenlos, benötigt kein Konto, setzt keine Tracker ein und läuft vollständig im Browser.' },
    ],
    relatedExplainers: ['hoehenkorrektur-lapse-rate', 'windboeen-sturm'],
    datePublished: PUBLISHED, dateModified: MODIFIED,
  },

  // ---------------------------------------------------------------- PILOT 3
  // Waldbrand DACH (Phase WB, 2026-08-14). Bewusst `full`: Die Ansicht ist die
  // einzige im deutschsprachigen Raum, die den EU-Index und die amtlichen
  // Landesstufen NEBENEINANDER zeigt, ohne sie ineinander umzurechnen — und
  // die Österreich-Lücke ausspricht, statt sie zu überdecken. Genau das ist
  // der Grund, warum sich die Seite zu verlinken lohnt.
  {
    slug: 'waldbrandgefahr',
    title: 'Brandradar: so liest du die Waldbrandgefahr',
    h1: 'So liest du das Brandradar: Index, Stufen und Satellitendaten',
    status: 'full',
    deepLink: '/waldbrand',
    // Phase WBS (audit/seo-waldbrand.md): Text auf den Stand nach dem Rückzug des Layers „Amtliche Stufe" (19.08.) gebracht —
    // die Seite behauptete noch, die Karte zeige DWD- und BAFU-Stufen.
    answer:
      'Das Brandradar von buscosun zeigt den europäischen Feuerwetterindex als durchgehende Fläche über '
      + 'Deutschland, Österreich und die Schweiz, aktive Brände aus Satellitendaten, Bodentrockenheit und Feuerwetter '
      + 'als Treiber sowie die Brände jeder Saison seit 2020. Amtliche Waldbrandstufen zeigt die Karte bewusst nicht: '
      + 'Sie verweist auf die zuständigen Stellen — DWD und Länder in Deutschland, die Kantone in der Schweiz; '
      + 'Österreich hat keine offene landesweite Stufe.',
    bullets: [
      'EU-Feuerwetterindex (Copernicus GWIS, ECMWF-FWI) bis 9 Tage voraus, durchgehend über alle drei Länder, mit Einordnung als Perzentil',
      'Aktive Brände aus VIIRS-Satellitendaten, 24 Stunden oder 7 Tage, mit Brand-Dossier je Brand',
      'Industrieanlagen als eigene Klasse (Thermalanomalien), damit ein Werk nicht als Brand zählt',
      'Bodentrockenheit und Luftfeuchte aus ICON-D2 als Feuerwetter-Treiber',
      'Saisonbilanz und zuständige Stellen je Bundesland und Kanton unter /waldbrandgefahr/',
    ],
    sections: [
      {
        id: 'skalen',
        h2: 'Warum die Karte keine amtliche Stufe zeigt',
        html:
          '<p>„Geringe Gefahr" bedeutet in Deutschland <strong>Stufe 2</strong> und in der Schweiz '
          + '<strong>Stufe 1</strong>. Die nationalen Skalen stammen aus verschiedenen Verfahren und lassen sich '
          + 'nicht nach ihrer Beschriftung ineinander umrechnen; die Schweizer Kantone passen ihre Stufe zudem '
          + 'selbst an.</p>'
          + '<p>Ein früherer Layer „Amtliche Stufe" mit dem DWD-Index und den BAFU-Warnregionen wurde 2026 bewusst '
          + 'zurückgezogen, damit auf der Karte kein amtliches Produkt neben einem Modellwert steht, das anders '
          + 'gelesen werden könnte. Die Karte zeigt deshalb den EU-Index, der an keiner Grenze endet; jeder '
          + 'Brand-Steckbrief führt einen Link „Amtliche Warn-/Einsatzlage nachsehen" für sein Land.</p>',
      },
      {
        id: 'oesterreich',
        h2: 'Warum Österreich anders behandelt wird',
        html:
          '<p>Für Österreich gibt es <strong>keinen offenen amtlichen Waldbrandindex</strong>. GeoSphere '
          + 'Austria führt weder einen entsprechenden Datensatz noch einen Waldbrand-Warntyp; die '
          + 'Risikokarte des Ministeriums und die Waldbrand-Datenbank der BOKU stehen ohne Lizenz und ohne '
          + 'Download bereit. Der EU-Modellwert ist auch dort ausdrücklich <em>keine</em> amtliche Stufe. '
          + 'Verbindlich sind die Waldbrandverordnungen der Bezirkshauptmannschaften.</p>',
      },
      {
        id: 'regionen',
        h2: 'Waldbrandgefahr je Bundesland und Kanton',
        html:
          '<p>Für jedes Bundesland und jeden Kanton mit Bränden in der Saison gibt es eine eigene Seite: wer dort '
          + 'die amtliche Stufe festlegt, das Bild des EU-Feuerwetterindex für heute und die kommenden Tage und die '
          + 'Saisonbilanz aus Satellitendaten mit den von EFFIS kartierten Brandflächen. Einstieg: '
          + '<a href="/waldbrandgefahr/">Waldbrandgefahr nach Bundesland und Kanton</a>, '
          + '<a href="/waldbrandgefahr/deutschland/">Deutschland</a>, <a href="/waldbrandgefahr/oesterreich/">Österreich</a>, '
          + '<a href="/waldbrandgefahr/schweiz/">Schweiz</a>.</p>',
      },
      {
        id: 'grenzen',
        h2: 'Was diese Ansicht ausdrücklich nicht ist',
        html:
          '<p>Sie ist <strong>kein amtliches Warnprodukt</strong>. Maßgeblich bleiben der DWD, die '
          + 'Landesforstverwaltungen, die Bezirkshauptmannschaften und die Kantone; jeder Layer sagt das in '
          + 'seinem Steckbrief.</p>'
          + '<p>Die Satelliten-Hotspots sind <strong>Thermalanomalien, keine Einsatzmeldungen</strong>: '
          + 'Kleine Bodenfeuer unterhalb der Pixelgröße bleiben unsichtbar, Überflüge sind lückenhaft, und '
          + 'Erntefeuer erscheinen wie Waldbrände. Der Feuerwetter-Treiber ist ein <strong>Treiber, kein '
          + 'Index</strong> — die kumulativen Codes des Fire Weather Index brauchen Wochen an Vorgeschichte '
          + 'und lassen sich in einer reinen Browser-Anwendung nicht berechnen; sie kommen fertig aus dem '
          + 'europäischen Modell.</p>',
      },
    ],
    faqs: [
      {
        q: 'Ist die Waldbrandgefahr auf buscosun eine amtliche Warnung?',
        a: 'Nein. Die Ansicht zeigt Modell- und Satellitendaten und verweist auf die amtlichen Stellen, ist '
          + 'selbst aber kein Warnprodukt. Verbindlich sind DWD, Landesforstverwaltungen, '
          + 'Bezirkshauptmannschaften und Kantone.',
      },
      {
        q: 'Warum sehe ich auf der Karte keine amtliche Stufe?',
        a: 'Weil die Karte bewusst nur den grenzüberschreitenden EU-Modellwert zeigt; der frühere Layer mit den '
          + 'Stufen von DWD und BAFU wurde 2026 zurückgezogen. Für Österreich gibt es zudem keine offene '
          + 'landesweite Stufe. Wer zuständig ist, steht je Bundesland und Kanton unter /waldbrandgefahr/.',
      },
      {
        q: 'Lassen sich die deutsche und die Schweizer Stufe vergleichen?',
        a: 'Nicht direkt. „Geringe Gefahr" ist in Deutschland Stufe 2 und in der Schweiz Stufe 1, und die '
          + 'Verfahren dahinter sind verschieden. buscosun rechnet die Skalen nicht ineinander um.',
      },
      {
        q: 'Woher kommen die Daten?',
        a: 'Der EU-Index vom Copernicus Global Wildfire Information System (ECMWF-FWI), die Brandpunkte aus '
          + 'VIIRS-Satellitendaten des NASA-Systems FIRMS, die Brandflächen von EFFIS und Boden- und Luftfeuchte '
          + 'aus dem DWD-Modell ICON-D2.',
      },
    ],
    seeAlso: [
      { label: 'Bodentrockenheit und Feuerwetter', href: '/waldbrand/trockenheit' },
      { label: 'Waldbrand-Historie seit 2020', href: '/waldbrand/historie' },
      { label: 'Wetterarchiv: Trockenheit am Ort im Rückblick', href: '/wetterarchiv' },
    ],
    relatedExplainers: ['gewitter-unwetter', 'thermik'],
    datePublished: '2026-08-14', dateModified: '2026-11-02',
  },

  // ---------------------------------------------------------------- PILOT 2
  {
    slug: 'atmosphaere',
    title: 'Vertikalschnitt der Atmosphäre',
    h1: 'Vertikalschnitt: das Wetter vom Tal bis über die Gipfel',
    status: 'full',
    deepLink: '/atmosphaere/querschnitt',
    answer:
      'Der Vertikalschnitt von buscosun zeigt das Wetter von der Seite: unten das Gelände, darüber die Luft mit Wind, ' +
      'Temperatur und Wolken, dazu die Böen am Boden. Du wählst nur einen Ort, die Linie über Berg und Tal legt buscosun ' +
      'für dich. Grundlage sind die Modellflächen von ICON-D2 in der Höhe und buscosun Fusion am Boden. Es ist ' +
      'kein amtliches Produkt und kein amtliches Flugwetter.',
    bullets: [
      'Ort oder Berg wählen, die Linie über Berg und Tal entsteht von selbst; auf Wunsch selbst legen oder aus GPX, TCX, FIT, KML und KMZ laden',
      'Vier Ansichten: Wind, Böen am Boden, Temperatur mit Nullgradgrenze, Wolken',
      'Ein Satz sagt, worauf es ankommt, etwa wie viel stärker es oben weht als im Tal',
      'Punkt im Bild ziehen: Höhe, Abstand über Grund, Wind, Richtung und Temperatur an dieser Stelle',
      'Rund 36 Stunden voraus, Stunde für Stunde, auch zum Abspielen',
      'Zuschaltbar: Windscherung, Luftschichtung, Wolkenuntergrenze, Gelände im Modell und die Messung eines nahen Wetterballons',
    ],
    sections: [
      {
        id: 'so-gehts',
        h2: "So geht's",
        html:
          '<ol>' +
          '<li><strong>Ort wählen.</strong> Ort, Berg oder Postleitzahl in Deutschland, Österreich oder der Schweiz, oder ' +
          'einer der beliebten Schnitte. Der Schnitt öffnet sich sofort.</li>' +
          '<li><strong>Bild lesen.</strong> Der Satz darüber nennt das Wichtigste. Zwischen Wind, Böen, Temperatur und ' +
          'Wolken wechseln und die Uhrzeit verschieben.</li>' +
          '<li><strong>Genauer hinsehen.</strong> Den Punkt im Bild ziehen oder einen Namen antippen. Die Richtung des ' +
          'Schnitts lässt sich umschalten, und mit „Linie selbst legen“ setzt du eigene Punkte auf die Karte.</li>' +
          '</ol>',
      },
      {
        id: 'daten',
        h2: 'Datenbasis und Aktualisierung',
        html:
          '<p>Wind, Temperatur, Feuchte und Luftdruck in der Höhe stammen aus den <strong>Modellflächen von ICON-D2</strong> ' +
          '(DWD, CC BY 4.0), neu berechnet für die Läufe 00, 06, 12 und 18 UTC und über Deutschland, Österreich und die ' +
          'Schweiz gleich verfügbar. Gespeichert sind sie in Säulen alle 7 bis 11 Kilometer, dazwischen wird gemittelt. Am ' +
          'Boden rechnet buscosun Fusion für jeden genannten Ort und für 36 Stellen der Linie; in den untersten 300 Metern ' +
          'geht das eine in das andere über. Die Wolken sind aus Feuchte und Temperatur berechnet, die Wolkenuntergrenze gibt ' +
          'das Modell selbst aus. Ein Wetterballon in der Nähe erscheint nur als eigene, beschriftete Säule und wird nie mit ' +
          'dem Modell verrechnet. Fehlen die Modelldaten, schätzt der Schnitt den Wind in der Höhe aus dem Bodenwind und ' +
          'schreibt das über das Bild.</p>',
      },
      {
        id: 'grenzen',
        h2: 'Was die Ansicht nicht kann',
        html:
          '<ul>' +
          '<li><strong>Kein amtliches Produkt und kein amtliches Flugwetter.</strong> Für Flugentscheidungen gelten die ' +
          '<a href="https://www.dwd.de/DE/fachnutzer/luftfahrt/luftfahrt_node.html" rel="noopener">Flugwetterberatung des DWD</a>, die Dienste in Österreich und der ' +
          'Schweiz und die eigene Beobachtung. Amtliche Warnungen stehen im Wortlaut unter ' +
          '<a href="/warnungen">Warnungen</a>.</li>' +
          '<li><strong>Keine Messung.</strong> Alle Werte außer dem Wetterballon sind Vorhersagen.</li>' +
          '<li><strong>Keine Böen in der Höhe.</strong> Böen gibt es nur am Boden; darüber steht der mittlere Wind.</li>' +
          '<li><strong>Begrenzte Auflösung.</strong> Einzelne Grate, Leewirbel und Talwinde in engen Tälern fehlen in der ' +
          'Höhe, weil das Modell das Gelände glättet.</li>' +
          '<li><strong>Keine Auswertung.</strong> Keine Thermik-Prognose, kein Föhn-Index, kein Skew-T und keine Prüfung ' +
          'gegen Grenzwerte für Drohne oder Kran.</li>' +
          '</ul>',
      },
    ],
    faqs: [
      { q: 'Was zeigt der Vertikalschnitt?', a: 'Das Wetter entlang einer Linie von der Seite gesehen: unten das Gelände, darüber Wind, Temperatur oder Wolken je Höhe, dazu die Böen am Boden. Zuschaltbar sind Nullgradgrenze, Windscherung, Luftschichtung und Wolkenuntergrenze.' },
      { q: 'Muss ich selbst eine Linie ziehen?', a: 'Nein. Du wählst einen Ort, buscosun legt die Linie über Berg und Tal. Wer möchte, setzt eigene Punkte auf die Karte oder lädt eine Tourdatei.' },
      { q: 'Woher kommen die Höhendaten?', a: 'Aus den Modellflächen von ICON-D2 (DWD), am Boden aus buscosun Fusion. Die Höhendaten folgen den Läufen 00, 06, 12 und 18 UTC.' },
      { q: 'Ist das Flugwetter?', a: 'Nein. Der Vertikalschnitt ist kein amtliches Produkt und ersetzt kein Flugwetter-Briefing. Zuständig sind die Wetterdienste, in Deutschland der DWD mit seiner Flugwetterberatung.' },
    ],
    relatedExplainers: ['windboeen-sturm', 'talwind', 'temperaturinversion'],
    datePublished: PUBLISHED, dateModified: '2027-01-01',
  },

  // ------------------------------------------------------------- SCAFFOLDS
  {
    slug: 'tourenplanung', title: 'Tourenplanung', h1: 'Tourenplanung mit Wetter entlang der Route',
    status: 'full', deepLink: '/tourenplanung',
    answer:
      'Die Tourenplanung zeigt das Wetter entlang einer hochgeladenen Route (GPX, TCX, FIT, KML/KMZ) zur ' +
      'voraussichtlichen Ankunftszeit an jedem Streckenabschnitt. So lässt sich erkennen, wo unterwegs Regen, Wind ' +
      'oder Kälte drohen — inklusive E-Bike-Akku-Abschätzung. Alle Werte sind höhenkorrigiert und stammen aus ' +
      'amtlichen Quellen.',
    bullets: [
      'Upload von GPX, TCX, FIT, KML und KMZ — am Dateiinhalt erkannt, nicht an der Endung (bis 25 MB, 100.000 Trackpunkte)',
      'Acht Bewegungsarten mit eigenem Zeitmodell: Gehzeit nach DIN 33466/SAC, Rad-Steigungsmodell, Lauf-Pace',
      'Ankunftszeit je Abschnitt inklusive Gegen- und Rückenwind — iterativ mit dem Wetter gerechnet',
      'Höhenkorrigierte Temperatur, Regen aus Radar und Modell, amtliche Warnungen (DE) und Schneefallgrenze (AT/CH)',
      'E-Bike-Akku über eine Leistungsbilanz aus Steigung, Rollwiderstand, Luftwiderstand und Unterstützungsstufe',
      '3D-Bühne: Geländekarte und Schnitt mit der Wetterwand 300 m über Grund',
    ],
    sections: [
      {
        id: 'so-gehts',
        h2: "So geht's",
        html:
          '<ol>' +
          '<li><strong>Route hochladen.</strong> GPX, TCX, FIT, KML oder KMZ — das Format wird an den ersten Bytes ' +
          'erkannt, nicht an der Endung. Grenzen: 25 MB, 100.000 Trackpunkte, mindestens 100 m Länge, höchstens 5 km ' +
          'Lücke zwischen zwei Punkten, Gebiet DACH mit Puffer.</li>' +
          '<li><strong>Höhen prüfen lassen.</strong> Mitgelieferte Höhen werden gegen ein digitales Geländemodell ' +
          '(rund 30 m) geprüft und ersetzt, wenn sie das Gelände nicht beschreiben — falsche Höhen würden sonst über ' +
          'die <a href="/wissen/hoehenkorrektur-lapse-rate/">Höhenkorrektur</a> in Temperatur und Wind ' +
          'weiterwandern.</li>' +
          '<li><strong>Bewegungsart und Startzeit wählen.</strong> Wandern (4,5 km/h flach, 350 Hm/h aufwärts, 500 ' +
          'abwärts), Bergwandern, Jogging, Trail-Running, Rennrad, Gravel, MTB oder E-Bike Trekking — jeweils mit ' +
          'verstellbarem Tempo-Regler. Die Gehzeit folgt DIN 33466/SAC: Die größere von Horizontal- und Vertikalzeit ' +
          'zählt voll, die kleinere halb.</li>' +
          '<li><strong>Pausen ergänzen.</strong> Automatisch je Bewegungsart (Wandern etwa alle 120 Minuten 15 ' +
          'Minuten plus Mahlzeit, Rennrad alle 50 km 10 Minuten) oder als eigene Pause an einem Streckenpunkt; ' +
          'Wegpunktnamen wie „Hütte" oder „Mittag" werden erkannt.</li>' +
          '<li><strong>Ergebnis lesen.</strong> Die Ansicht öffnet mit dem Gelände: Die Strecke färbt sich nach ' +
          'Temperatur, Pfeile zeigen den Wind zur Fahrtrichtung, Blau steht für Regen, Rot für eine amtliche Warnung. ' +
          'Der Zeitplan nennt Änderungen statt Zustände — wann Regen einsetzt, wann das Windband wechselt, wann der ' +
          'Weg über die Schneefallgrenze steigt.</li>' +
          '</ol>',
      },
      {
        id: 'daten',
        h2: 'Woher die Werte kommen',
        html:
          '<p>Für das Wetter läuft dieselbe Punktvorhersage wie auf der Karte: amtliche Messstationen als Anker, ' +
          'MOSMIX, für AT und CH zusätzlich AROME, dazu das Landesradar im Radarhorizont. Abgefragt wird nicht jeder ' +
          'Meter, sondern <strong>Bündel</strong> — räumlich 6, 10 oder 14 km je nach Gelände und zusätzlich in ' +
          'Höhenbändern von 300 Metern. Ohne diese Bänderung lagen Talwerte im Test bis zu 4 °C zu kalt. Die App ' +
          'nennt den tatsächlichen Radius, statt eine Ortsauflösung vorzugeben, die sie nicht hat.</p>' +
          '<p>Der Wind wirkt auf das Tempo zurück: Auf dem Rad mit dem Faktor 1 + 0,04 · Windkomponente (begrenzt auf ' +
          '0,5 bis 1,4), zu Fuß mit 1 + 0,012 · Komponente (0,7 bis 1,2). Weil der Wind zur Ankunftszeit gilt, die ' +
          'Ankunftszeit aber vom Wind abhängt, rechnet buscosun Zeitplan → Wind → Zeitplan iterativ. Für E-Bikes ' +
          'kommt eine Leistungsbilanz dazu: Steigungs-, Roll- und Luftwiderstandsleistung, davon übernimmt der Motor ' +
          'bis zum Deckel seiner Stufe (Eco 200, Tour 350, Sport 500, Turbo 750 W) und oberhalb von 25 km/h nichts ' +
          'mehr; Standardwerte sind 500 Wh Akku, 95 kg Gesamtmasse, 100 W Fahrerleistung und ein Wirkungsgrad von ' +
          '0,85. Mehr dazu in der Methodik zum ' +
          '<a href="/methodik/tourenplanung-zeitmodell/">Zeitmodell</a> und zur ' +
          '<a href="/methodik/e-bike-reichweite/">E-Bike-Reichweite</a>.</p>',
      },
      {
        id: 'grenzen',
        h2: 'Was das Werkzeug nicht kann',
        html:
          '<p>Es ist <strong>keine Navigation und kein Sicherheitsnachweis</strong>. Die Wetterpunkte gelten für ein ' +
          'Bündel von 6 bis 14 Kilometern, nicht für den Meter — für eine einzelne Rinne oder einen Waldweg ist das ' +
          'zu grob. Ein Wegtyp-Faktor ist vorbereitet, aber wirkungslos: Schotter und Asphalt zählen im Zeitmodell ' +
          'gleich. Amtliche Warnungen erscheinen nur für Deutschland, die Schneefallgrenze nur für Österreich und die ' +
          'Schweiz; beides steht so im Ergebnis, statt Lücken zu kaschieren.</p>' +
          '<p>Bewusst nicht enthalten sind eine Sichtweite (aus Bewölkung geschätzt wäre sie eine erfundene Zahl), ' +
          'Zellgeschwindigkeiten und Treffer-Wahrscheinlichkeiten für Gewitter. Die E-Bike-Rechnung ist stationär — ' +
          'ohne Akku-Temperatur, Alterung und Rekuperation — und damit eine Planungshilfe, keine Herstellerangabe. ' +
          'Und je weiter die Startzeit in der Zukunft liegt, desto unsicherer wird alles: Der Horizont beträgt 240 ' +
          'Stunden, jenseits davon warnt die App vor reduzierter Verlässlichkeit. buscosun gibt keine amtlichen ' +
          'Warnungen heraus; maßgeblich bleiben DWD, GeoSphere Austria und MeteoSchweiz.</p>',
      },
    ],
    faqs: [
      { q: 'Welche Dateiformate unterstützt die Tourenplanung?', a: 'GPX, TCX, FIT sowie KML und KMZ — erkannt am Dateiinhalt, nicht an der Endung. Die Grenzen liegen bei 25 MB und 100.000 Trackpunkten; die Strecke muss mindestens 100 Meter lang sein und im DACH-Raum liegen.' },
      { q: 'Wie berechnet buscosun die Gehzeit?', a: 'Nach DIN 33466/SAC: Aus horizontaler Strecke und Höhenmetern entstehen zwei Teilzeiten, die größere zählt voll, die kleinere zur Hälfte. Beim Bergwandern kommt ein Aufschlag für Steilstufen dazu, beim Radfahren ein Steigungsmodell.' },
      { q: 'Berücksichtigt die Ankunftszeit den Wind?', a: 'Ja, und zwar iterativ: Der Wind zur voraussichtlichen Ankunftszeit verändert das Tempo, das wiederum die Ankunftszeit verschiebt. Auf dem Rad wirkt er deutlich stärker als zu Fuß, und beim E-Bike geht Gegenwind zusätzlich in den Akkuverbrauch ein.' },
    ],
    relatedExplainers: ['windboeen-sturm', 'gewitter-unwetter', 'hoehenkorrektur-lapse-rate', 'schneefallgrenze'],
    datePublished: PUBLISHED, dateModified: MODIFIED_E4,
  },
  {
    slug: 'nowcast', title: '6-Stunden-Nowcast', h1: 'Nowcast: Regenvorhersage für die nächsten 6 Stunden',
    status: 'full', deepLink: '/regenradar',
    answer:
      'Der Nowcast liefert eine Niederschlagsvorhersage für die nächsten sechs Stunden im 15-Minuten-Raster: ' +
      'Radar-Extrapolation für die ersten rund zwei Stunden, danach ein gleitender, gekennzeichneter Übergang zum ' +
      'Modell. Bis zum Skill-Horizont nennt er minutengenaue Start- und Stoppzeiten von Schauern, ergänzt um ' +
      'Sturmzellen-Zugbahn und Blitze.',
    bullets: [
      'Sechs Stunden im 15-Minuten-Raster: Radar 0–2 h, danach gleitender Übergang zum ICON-D2-Punktforecast',
      'Minutengenaue Start- und Stoppzeiten bis zum Skill-Horizont von zwei Stunden — danach ausdrücklich nicht mehr',
      'Landesradare als ein Komposit: DWD RADOLAN-RV (5-Minuten-Takt), GeoSphere INCA (15 Minuten), MeteoSchweiz rzc',
      'Intensitätsbänder von leicht bis sehr stark, dazu Niederschlagsart und Tal/Grat-Trennung im Alpenraum',
      'Zellverfolgung mit Zugrichtung, Tempo und Ankunftszeit; für Deutschland die amtliche KONRAD3D-Spur',
      'Aktualisierung alle 15 Minuten, mit sichtbarem Datenalter statt stillem „jetzt"',
    ],
    sections: [
      {
        id: 'so-gehts',
        h2: "So geht's",
        html:
          '<ol>' +
          '<li><strong>Ort wählen.</strong> Der Nowcast rechnet für einen Punkt und nimmt dafür das Radarprodukt des ' +
          'Landes, in dem der Punkt liegt.</li>' +
          '<li><strong>Die Kernaussage lesen.</strong> Oben steht, ob es gerade regnet, wann der nächste Schauer ' +
          'einsetzt und wie lange das nächste trockene Fenster dauert — mit Intensitätsband und Charakter des ' +
          'Niederschlags.</li>' +
          '<li><strong>Den Zeitstrahl schieben.</strong> Sechs Stunden im Viertelstundentakt, jede Stufe mit Quelle ' +
          'und Konfidenz. Eine Marke zeigt den <strong>Skill-Horizont bei zwei Stunden</strong>: davor gemessenes und ' +
          'extrapoliertes Radar, dahinter gleitend das Modell.</li>' +
          '<li><strong>Zellen verfolgen.</strong> Aus dem gegröberten Radarbild werden zusammenhängende Zellen ' +
          'gebildet, per Block-Matching zwischen zwei Frames verschoben und daraus Tempo, Zugrichtung und Trend ' +
          'bestimmt — daraus wird die Ankunftszeit am eigenen Standort.</li>' +
          '<li><strong>Auf die Fläche wechseln.</strong> Die <a href="/wetterkarte/niederschlag">Niederschlagskarte</a> ' +
          'zeigt dieselbe Messung als Fläche, <a href="/wetterkarte/zellbahnen">Zellbahnen</a> die amtliche Zugbahn ' +
          'mit Unsicherheitstrichter und <a href="/wetterkarte/blitze">Blitze</a> die Blitze der letzten ' +
          'Minuten.</li>' +
          '</ol>',
      },
      {
        id: 'quellen',
        h2: 'Drei Landesradare, ein Bild',
        html:
          '<p>Deutschland liefert mit <strong>RADOLAN-RV</strong> Analyse und amtliches Nowcast im 5-Minuten-Takt bis ' +
          '+120 Minuten. Österreich liefert mit <strong>INCA</strong> Viertelstundenschritte bis +180 Minuten, aber ' +
          'keine Analyse. Die Schweiz liefert mit dem <strong>rzc</strong>-Produkt nur den aktuellen Stand. Jede ' +
          'Kartenzelle nimmt die Quelle ihres Landes — die Zeitachse endet deshalb je nach Land unterschiedlich, und ' +
          'genau das steht auch dort.</p>' +
          '<p>Radar misst Reflektivität, nicht die Phase. Ob Regen, Schneeregen, Schnee oder gefrierender Regen ' +
          'fällt, leitet buscosun aus der Geländehöhe gegen eine regionale ' +
          '<a href="/wissen/schneefallgrenze/">Schneefallgrenze</a> mit weichem Übergangsband ab. Im Alpenraum trennt ' +
          'der Nowcast ab 700 Metern Ortshöhe zusätzlich Tal und Grat und kennzeichnet den Gratwert als physikalische ' +
          'Hochrechnung. Auf der Wetterkarte selbst zeigt die Niederschlagsfläche bewusst <strong>nur die gemessene ' +
          'Radarhälfte</strong> bis zum jeweiligen Landeshorizont — die Modellhälfte wurde entfernt, weil sie die ' +
          'Verlässlichkeit der Messung verwässerte. Die Details stehen unter ' +
          '<a href="/methodik/regenradar-nowcast/">Methodik: Regenradar &amp; Nowcast</a>.</p>',
      },
      {
        id: 'grenzen',
        h2: 'Was das Werkzeug nicht kann',
        html:
          '<p>Verschieben kann kein <strong>Entstehen und kein Zerfallen</strong>: Eine Extrapolation bewegt das ' +
          'vorhandene Bild weiter, sie erfindet keine neue Zelle. Genau deshalb endet die minutengenaue Aussage am ' +
          'Skill-Horizont — jenseits von rund zwei Stunden nennt buscosun keine Start- und Stoppzeiten mehr, und eine ' +
          'kurze Regenphase markiert nicht den ganzen Zeitraum als „Regen".</p>' +
          '<p>Radar sieht den Niederschlag zudem in der Höhe: Verdunstung auf dem Weg nach unten und Radarschatten ' +
          'hinter Bergrücken verfälschen das Bodenbild. Für die Schweiz gibt es keine Nowcast-Frames, dort endet die ' +
          'Zeitachse nach einer halben Stunde. Vergangene Frames entstehen ohne Archiv-Schnittstelle aus einem ' +
          'Sitzungs-Cache — wer die App gerade erst öffnet, sieht deshalb noch keine lange Vorgeschichte. Alarme ' +
          'funktionieren nur bei geöffneter App, weil buscosun keinen Server betreibt. Und es bleibt dabei: buscosun ' +
          'gibt keine amtlichen Warnungen heraus.</p>',
      },
    ],
    faqs: [
      { q: 'Wie weit reicht der Nowcast?', a: 'Sechs Stunden im 15-Minuten-Raster. Die ersten rund zwei Stunden stammen aus Radar-Extrapolation mit minutengenauen Start- und Stoppzeiten; danach übernimmt gleitend der ICON-D2-Punktforecast. Sturmzellen-Zugbahn und Blitze werden mitgeführt.' },
      { q: 'Warum endet das Regenradar in der Fläche nach zwei Stunden?', a: 'Weil dort das gemessene amtliche Radar-Nowcast endet. In Österreich reicht INCA bis drei Stunden, in der Schweiz gibt es nur den aktuellen Stand. buscosun verlängert die Fläche bewusst nicht mit Modellregen, damit Messung und Modell unterscheidbar bleiben.' },
      { q: 'Woher weiß buscosun, ob es Schnee oder Regen ist?', a: 'Aus der Geländehöhe gegen eine regionale Schneefallgrenze mit weichem Übergangsband — eine Ableitung, keine Radarmessung. Radar misst nur Reflektivität und kennt die Niederschlagsphase nicht; Graupel und Hagel sind ausdrücklich Heuristiken.' },
    ],
    relatedExplainers: ['gewitter-unwetter', 'schneefallgrenze', 'thermik', 'modellvergleich-unsicherheit'],
    datePublished: PUBLISHED, dateModified: MODIFIED_E4,
  },
  {
    slug: 'globus', title: '3D-Wetterglobus', h1: '3D-Wetterglobus: das Wetter der ganzen Erde',
    status: 'full', deepLink: '/globus',
    answer:
      'Der 3D-Wetterglobus visualisiert globale Wetterfelder — Wind, Temperatur, Feuchte und Luftdruck — auf ' +
      'einer drehbaren Kugel mit animierten Wind-Partikeln. Datenbasis ist der jeweils neueste, live geladene ' +
      'NOAA-GFS-Lauf im 1°-Gitter (Public Domain); vier Höhenstufen (Boden bis 250 hPa) und ein Vorlauf bis ' +
      '+120 Stunden lassen sich durchscrubben.',
    bullets: [
      'Drehbarer 3D-Globus mit animierten Wind-Partikeln, umschaltbar auf eine flache Projektion',
      'Vier Felder: Wind, Temperatur, relative Feuchte und Luftdruck auf Meereshöhe',
      'Vier Höhenstufen: bodennah (10 m Wind, 2 m Temperatur), 850, 500 und 250 hPa',
      'Vorlauf bis +120 Stunden in Drei-Stunden-Schritten, als Animation abspielbar',
      'Datenbasis: der jeweils neueste NOAA-GFS-Lauf, 1°-Gitter, Public Domain, direkt im Browser dekodiert',
      'Klick auf die Kugel setzt einen Punkt und liest Wind, Temperatur und Feuchte dort ab',
    ],
    sections: [
      {
        id: 'so-gehts',
        h2: "So geht's",
        html:
          '<ol>' +
          '<li><strong>Drehen und zoomen.</strong> Der Globus lässt sich frei bewegen; als Umriss dient eine ' +
          'Küstenlinie aus Natural Earth. Wer lieber eine Weltkarte sieht, schaltet auf die flache Projektion um.</li>' +
          '<li><strong>Feld wählen.</strong> Temperatur, Wind, Feuchte oder Druck — jeweils mit eigener Legende und ' +
          'Einheit. „Keins" blendet das Overlay aus und lässt nur die Partikel stehen.</li>' +
          '<li><strong>Höhe wählen.</strong> Bodennah zeigt den 10-Meter-Wind und die 2-Meter-Temperatur; 850 hPa ' +
          'liegen rund 1,5 km hoch, 500 hPa rund 5,5 km, 250 hPa im Bereich des Jetstreams.</li>' +
          '<li><strong>Zeit scrubben.</strong> Der Vorlauf reicht in Drei-Stunden-Schritten bis +120 Stunden und ' +
          'läuft auf Knopfdruck als Schleife durch — so werden Zugbahnen von Tiefdruckgebieten und das Mäandern des ' +
          'Jetstreams sichtbar.</li>' +
          '<li><strong>Punkt setzen.</strong> Ein Klick auf die Kugel pinnt einen Ort und zeigt Windgeschwindigkeit ' +
          'in km/h und m/s samt Richtung sowie die Werte des gewählten Feldes.</li>' +
          '</ol>',
      },
      {
        id: 'daten',
        h2: 'Datenbasis und Technik',
        html:
          '<p>Der Globus lädt den jeweils neuesten verfügbaren Lauf des <strong>Global Forecast System</strong> der ' +
          'NOAA direkt aus dem offenen AWS-Bucket — ohne Zwischenserver, ohne Schlüssel. Aus den mehreren hundert ' +
          'Megabyte großen GRIB2-Dateien holt buscosun per HTTP-Range nur die benötigten Felder, in der ' +
          'Größenordnung von rund 75 KB je Feld, und dekodiert sie mit dem eigenen GRIB2-Decoder in einem ' +
          'Worker-Thread. GFS rechnet viermal täglich; welcher Lauf gerade aktuell ist, ermittelt die App selbst und ' +
          'merkt sich das Ergebnis für zehn Minuten.</p>' +
          '<p>Die Wind-Partikel sind derselbe WebGL-Layer wie auf der Wetterkarte, nur mit anderer Parametrierung: ' +
          'rund 18.000 Partikel als Grundwert, in der HD-Stufe gut das Doppelte. Ihre Geschwindigkeit ist strikt ' +
          'linear an den Modellwert gekoppelt, damit die Optik nicht mehr behauptet, als die Daten hergeben. GFS ist ' +
          'Public Domain und damit frei nutzbar; die Küstenlinie stammt von Natural Earth.</p>',
      },
      {
        id: 'grenzen',
        h2: 'Was das Werkzeug nicht kann',
        html:
          '<p>Ein <strong>1°-Gitter ist grob</strong> — rund 111 Kilometer am Äquator. Der Globus zeigt die große ' +
          'Zirkulation: Tiefdruckgebiete, Fronten, den Jetstream, Passate, tropische Wirbelstürme in ihrer Zugbahn. ' +
          'Er zeigt <em>nicht</em> das Wetter über einem Tal, einer Stadt oder einem Gipfel. Für DACH ist die ' +
          '<a href="/wetterkarte">Wetterkarte</a> mit 2,2 Kilometern Gitterweite und Höhenkorrektur die richtige ' +
          'Ansicht.</p>' +
          '<p>Es gibt hier bewusst weder Radar noch Niederschlagsflächen, keine Warnungen und keine Stationswerte. ' +
          'Beim Hochsampeln des groben Gitters können an Rändern Kachelstrukturen sichtbar werden. Der Globus ' +
          'braucht WebGL; ohne Grafikbeschleunigung erscheint ein ehrlicher Hinweis statt einer leeren Kugel. Und ' +
          'auch hier gilt: buscosun gibt keine amtlichen Warnungen heraus.</p>',
      },
    ],
    faqs: [
      { q: 'Welche Daten zeigt der Globus?', a: 'Den jeweils neuesten global verfügbaren NOAA-GFS-Lauf im 1°-Gitter (Public Domain), live geladen und im Browser dekodiert — Wind, Temperatur, relative Feuchte und Luftdruck auf vier Höhenstufen mit Vorlauf bis +120 Stunden.' },
      { q: 'Wie genau ist der Wetterglobus?', a: 'Er löst rund einen Breitengrad auf, also etwa 111 Kilometer am Äquator. Das reicht für die große Zirkulation — Tiefdruckgebiete, Fronten, Jetstream —, aber nicht für lokales Wetter. Dafür gibt es die Wetterkarte mit 2,2 Kilometern Gitterweite.' },
      { q: 'Was bedeuten die Höhenstufen 850, 500 und 250 hPa?', a: 'Es sind Druckflächen statt fester Höhen: 850 hPa liegen grob 1,5 Kilometer hoch, 500 hPa etwa 5,5 Kilometer und 250 hPa im Bereich des Jetstreams. Bodennah zeigt der Globus den 10-Meter-Wind und die 2-Meter-Temperatur.' },
    ],
    relatedExplainers: ['windboeen-sturm', 'modellvergleich-unsicherheit', 'gewitter-unwetter'],
    datePublished: PUBLISHED, dateModified: MODIFIED_E4,
  },
  {
    slug: 'historie', title: 'Wetterhistorie', h1: 'Wetterhistorie: wie sich das Wetter verändert hat',
    status: 'full', deepLink: '/wetterarchiv',
    answer:
      'Die Wetterhistorie zeigt, wie sich Temperatur, Niederschlag, Wind und weitere Größen an einem Ort über ' +
      'die Jahre verändert haben. Sie ordnet einen Tag gegen Normal und Rekord ein und macht Trends und Kenntage ' +
      'sichtbar — mit Klimastreifen, Rekorden und acht Fragen, die in einem Satz und einem Bild beantwortet werden, aus ' +
      'Stationsmessungen der nächstgelegenen Station.',
    bullets: [
      'Drei Seiten: „Überblick" mit Klimastreifen und Rekorden, „Nachschlagen" für Tag, Monat und Jahr, „Veränderung" für die Jahrzehnte',
      'Acht Fragen — zum Beispiel: Wird es wärmer? Gibt es mehr heiße Tage? Gibt es weniger Frost? Regnet es mehr oder weniger?',
      'Sieben Größen: Mittel-, Höchst- und Tiefsttemperatur, Niederschlag, Sonnenstunden, Wind und Luftfeuchte',
      'Kenntage mit klaren Schwellen: Hitzetage ab 30 °C, Sommertage ab 25 °C, Tropennächte ab 20 °C, Frost- und Eistage unter 0 °C',
      'Normalperiode wählbar: 1961–1990, 1971–2000 oder 1991–2020, dazu ein linearer Trend je Jahrzehnt',
      'Export als Bild, CSV, Ansichts-Link, iframe-Einbettung oder Druckbericht — Ort, Zeitraum und Quelle inklusive',
    ],
    sections: [
      {
        id: 'so-gehts',
        h2: "So geht's",
        html:
          '<ol>' +
          '<li><strong>Ort wählen.</strong> Der Überblick zeigt, um wie viel es dort wärmer geworden ist, die ' +
          'Klimastreifen und die Rekorde der Station.</li>' +
          '<li><strong>Tag, Monat oder Jahr nachschlagen.</strong> Ein Tag zeigt Höchst- und Tiefstwert, Regen, Sonne, ' +
          'Wind und den Stundenverlauf und sagt, ob das üblich war. Ein Jahr erscheint als Kalender mit allen Tagen.</li>' +
          '<li><strong>Eine Frage öffnen.</strong> „Veränderung" beantwortet acht Fragen mit einem Satz und einem Bild. ' +
          'Unter dem Bild lässt sich der Zeitraum ziehen; Jahreszeiten, einzelne Monate und eigene Schwellen stehen unter ' +
          '„Mehr Einstellungen".</li>' +
          '<li><strong>Normalperiode festlegen.</strong> Die Abweichung wird gegen 1961–1990, 1971–2000 oder ' +
          '1991–2020 gerechnet. Das ist keine Nebensache: Gegen die jüngste Periode fällt jede Erwärmung kleiner ' +
          'aus, weil die Referenz selbst schon wärmer ist.</li>' +
          '<li><strong>Kenntage und Indizes ansehen.</strong> Neben den fünf Kenntagen berechnet die App Heiz- und ' +
          'Wachstumsgradtage (Basis 15 beziehungsweise 10 °C), Hitzewellen als mindestens drei Tage in Folge ab ' +
          '28 °C und Trockenperioden als mindestens zehn Tage unter einem Millimeter.</li>' +
          '<li><strong>Teilen oder exportieren.</strong> PNG mit Titel und Quelle, CSV mit Semikolon und deutschem ' +
          'Dezimalkomma, ein Link, der genau diese Ansicht wiederherstellt, ein iframe-Schnipsel oder ein ' +
          'Druckbericht.</li>' +
          '</ol>',
      },
      {
        id: 'daten',
        h2: 'Woher die Daten kommen',
        html:
          '<p>Standardquelle sind <strong>Stationsmessungen</strong> der nächstgelegenen Station über Meteostat — für ' +
          'Deutschland überwiegend DWD-Stationen, mit Tageswerten zurück bis 1931. Die App nennt Name, Entfernung und ' +
          'Höhe der Station, damit klar ist, worauf sich die Reihe bezieht, und kennzeichnet die Quelle als ' +
          '<em>Messung</em>. Lücken werden nicht stillschweigend interpoliert; wo der Anbieter Tage mit Modellwerten ' +
          'gefüllt hat, wird deren Anteil ausgewiesen statt als Messung mitgezählt.</p>' +
          '<p>Den Stundenverlauf eines Tages liefert die <strong>ERA5-Reanalyse</strong> über das ' +
          'Open-Meteo-Archiv, zurück bis 1940. Sie ist ausdrücklich als <em>Reanalyse</em> gekennzeichnet: ' +
          'modellierte Daten, die mit Beobachtungen assimiliert wurden — flächendeckend, aber in Berglagen mit ' +
          'lokalen Abweichungen. Der Trend entsteht aus einer linearen Regression über die Jahres-Aggregate und wird ' +
          'je Jahrzehnt angegeben; Rekorde beziehen sich auf den geladenen Zeitraum, nicht auf eine amtliche ' +
          'Klimareihe.</p>',
      },
      {
        id: 'grenzen',
        h2: 'Was das Werkzeug nicht kann',
        html:
          '<p>Es ist <strong>kein Klimagutachten und keine Vorhersage</strong>. Eine Station ist ein Punkt: Liegt sie ' +
          '20 Kilometer entfernt oder 400 Meter tiefer, beschreibt sie das eigene Tal nur bedingt — die Entfernung ' +
          'steht deshalb dabei, und eine andere Station lässt sich wählen. Die Klimastreifen färben gegen das Mittel ' +
          '1961–1990, sofern die Station diese Jahre abdeckt; wer eine andere Periode wählt, ändert auch die Farben.</p>' +
          '<p>Einzelne Jahre sind Wetter, kein Klima — ein warmer Sommer belegt nichts, ein Trend über Jahrzehnte ' +
          'schon eher. Windrichtungen fehlen in den Tageswerten der Stationen. Und aus ' +
          'einer Zeitreihe lässt sich keine Zukunft ablesen: Für die kommenden Tage und die Einordnung eines laufenden ' +
          'Tages ist die <a href="/wetterkarte">Wetterkarte</a> zuständig.</p>',
      },
    ],
    faqs: [
      { q: 'Worauf basiert die Wetterhistorie?', a: 'Standardmäßig auf Tages-Stationsmessungen der nächstgelegenen Station (für Deutschland überwiegend DWD), zurück bis 1931. Die Stundenwerte eines Tages kommen aus der ERA5-Reanalyse über das Open-Meteo-Archiv; sie ist in der App ausdrücklich als Reanalyse gekennzeichnet.' },
      { q: 'Welche Kenntage rechnet buscosun?', a: 'Fünf: Hitzetage mit Höchsttemperatur ab 30 °C, Sommertage ab 25 °C, Tropennächte mit Tiefsttemperatur ab 20 °C, Frosttage unter 0 °C Tiefstwert und Eistage unter 0 °C Höchstwert. Die Schwelle lässt sich für eigene Fragestellungen verändern.' },
      { q: 'Womit vergleichen die Klimastreifen?', a: 'Mit dem Mittel der Jahre 1961 bis 1990, sofern die Station sie abdeckt; sonst mit frühen Jahren ihrer eigenen Reihe, und das steht dann dabei. Unter „Mehr Einstellungen" lassen sich auch 1971–2000 und 1991–2020 wählen.' },
    ],
    seeAlso: [
      { label: 'Trockenheit aktuell: Boden und Feuerwetter', href: '/waldbrand/trockenheit' },
      { label: 'Waldbrand-Historie seit 2020', href: '/waldbrand/historie' },
    ],
    relatedExplainers: ['hoehenkorrektur-lapse-rate', 'modellvergleich-unsicherheit', 'schneefallgrenze'],
    datePublished: PUBLISHED, dateModified: MODIFIED_E4,
  },
  SEA_TOOL,
  GLACIER_TOOL,
  ...(ROAD_INDEXABLE ? [ROAD_TOOL] : []),
];

export const TOOLS_BY_SLUG = Object.fromEntries(TOOLS.map((t) => [t.slug, t]));
