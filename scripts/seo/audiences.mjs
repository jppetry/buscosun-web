/**
 * Zielgruppen-Landingpages /fuer/<slug>/ (SEO/GEO 2026, E6) — build-only.
 *
 * Eine Seite je Anwendergruppe: was buscosun für diese Gruppe konkret tut,
 * wie man es benutzt (Deep-Links in die App), was es ausdrücklich NICHT kann
 * (Grenzen aus docs/zielgruppen-dach.md Teil C, FEATURE-INVENTAR.md §0.5 und
 * dem Code) und welche DE/AT/CH-Asymmetrien die Gruppe betreffen.
 *
 * Regeln (bindend): keine Live-Werte, keine amtliche Warnsprache (Warnungen
 * nur als wörtliches Zitat), „bestätigt" nur mit Quelle im selben Satz,
 * keine Gesundheitsaussagen, jede Zahl aus einer Code-Konstante — Belegstelle
 * im Kommentar der jeweiligen Seite. Seitenform identisch zu METHODIK_PAGES,
 * damit renderArticlePage aus content.mjs unverändert wiederverwendet wird.
 */
import {
  SITE, headBlock, PAGE_CSS, escapeHtml, DEFAULT_OG_IMAGE, renderArticlePage, ogImageOr } from './content.mjs';

export const AUDIENCES_UPDATED = '2026-09-05';

const p = (s) => `<p>${s}</p>`;
const ul = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const ol = (items) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;
const a = (href, text) => `<a href="${href}">${text}</a>`;

/** Gemeinsamer Grenzen-Hinweis (identisch zur Methodik). */
const NO_WARNING = 'buscosun gibt keine amtlichen Warnungen heraus; amtliche Warntexte erscheinen nur als wörtliches Zitat. Maßgeblich bleiben DWD, GeoSphere Austria und MeteoSchweiz.';
/** Kein Backend — gilt für jede Gruppe, die „warne mich" erwartet. */
const NO_PUSH = 'Es gibt keine Push-Benachrichtigung: buscosun hat keinen Server, Hinweise erscheinen nur bei geöffneter App. Wer einen Alarm braucht, braucht eine andere Quelle.';

export const AUDIENCES = [
  // ---------------------------------------------------------------------------
  // Belege: src/atmosphere/section/{field,load,words}.ts (36 Säulen mit eigener Bodenvorhersage, Übergang 300 m, Scherung
  // 25 km/h je 300 m, Böen nur am Boden, Wolken aus der Feuchte), atmoContract.ts (0,1°-Säulen), radiosonde.ts (40 km,
  // 30 h), wind/iconD2PressureWind.ts (850/700/500 hPa). Föhn-, Thermik- und Go/No-Go-Ansicht: zurückgezogen 01.11.2026.
  // ---------------------------------------------------------------------------
  {
    slug: 'gleitschirmflieger',
    title: 'Für Gleitschirmflieger',
    updated: '2027-01-01',
    h1: 'buscosun für Gleitschirm- und Drachenflieger: Höhenwind, Böen und Wolken im Vertikalschnitt',
    description: 'Höhenwind, Temperatur und Wolken im Vertikalschnitt, Böen am Boden, Windkarte in 850, 700 und 500 hPa — keine Thermik-Prognose, kein Flugwetter-Briefing.',
    answer: 'buscosun zeigt Gleitschirm- und Drachenfliegern den Wind über dem Gelände: Der Vertikalschnitt zeigt für einen Ort den Wind vom Tal bis über die Gipfel, dazu Böen am Boden, Temperatur, Wolken und auf Wunsch Windscherung und Nullgradgrenze, auf der Windkarte stehen die Druckflächen 850, 700 und 500 hPa. Eine Karte der Thermik, einen Steigwert, ein Flugurteil oder einen Föhn-Index gibt es nicht, und ein amtliches Flugwetter-Briefing ersetzt buscosun nicht.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Im <strong>Vertikalschnitt</strong> wählst du einen Ort oder Berg, und buscosun legt die Linie über Berg und Tal. Du kannst sie auch selbst auf die Karte legen, etwa vom Startplatz zum Landeplatz. Über dem Geländeprofil steht der mittlere Wind je Höhe in sieben Farben von schwach bis Orkan, mit Pfeilen für die Richtung. Weitere Ansichten zeigen Böen, Temperatur und Wolken; zuschaltbar sind Nullgradgrenze, Wolkenuntergrenze, Zonen starker Windscherung (ab 25 km/h je 300 m) und die Luftschichtung. Der Punkt im Bild nennt Höhe, Wind, Richtung und Temperatur an dieser Stelle, die Uhrzeit läuft rund 36 Stunden voraus. Böen gibt es nur am Boden: In der Höhe zeigt der Schnitt den mittleren Wind.') +
        p('Die Werte je Höhe kommen aus den Modellflächen von ICON-D2 (DWD), gespeichert in Säulen alle 7 bis 11 km und dazwischen gemittelt. Am Boden rechnet buscosun Fusion für jeden genannten Ort und 36 Stellen der Linie, in den untersten 300 m geht das eine ins andere über. Fehlen die Modelldaten, schätzt der Schnitt den Wind in der Höhe aus dem Bodenwind und schreibt das dazu. Liegt ein Radiosondenaufstieg höchstens 40 km neben der Linie und ist er höchstens 30 Stunden alt, lässt sich sein gemessener Wind als eigene, beschriftete Säule einblenden.') +
        p('Auf der Wetterkarte schaltet der Windlayer vom 10-m-Wind (ICON-D2, 2,2 km) auf die Druckflächen 850, 700 und 500 hPa desselben Modells um; die Böenkarte reicht 24 Stunden voraus. Das Regenradar zeigt, ob Schauer am Standort ankommen, und die Wissensseiten erklären Thermik, Talwind und Inversion als Phänomene, ohne dass buscosun sie für deinen Startplatz vorhersagt.') },
      { h2: 'So nutzt du buscosun als Gleitschirmflieger', html: ol([
        `Öffne den ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} und wähle deinen Ort oder Berg; die Linie über Berg und Tal legt buscosun selbst. Über „Linie selbst legen“ setzt du sie vom Startplatz zum Landeplatz. Die Farben zeigen, wo es kräftig wird.`,
        `Wechsle zwischen Wind, Böen, Temperatur und Wolken, bewege die Uhrzeit und ziehe den Punkt im Bild, um Wind und Temperatur an einer Stelle abzulesen.`,
        `Prüfe den Höhenwind auf der ${a('/wetterkarte/wind', 'Windkarte')}: im Wind-Panel von 10 m auf 850, 700 oder 500 hPa umschalten, um die großräumige Strömung zu sehen.`,
        `Prüfe die Spitzen auf der ${a('/wetterkarte/boeen', 'Böenkarte')} bis +24 h und vor dem Start das ${a('/regenradar', 'Regenradar')}.`,
        `Lies nach, was dahintersteckt: ${a('/wissen/thermik/', 'Thermik')}, ${a('/wissen/talwind/', 'Talwind')}, ${a('/wissen/temperaturinversion/', 'Inversion')} und ${a('/wissen/foehn/', 'Föhn')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        `Kein Flugwetter-Briefing und kein Ersatz für DHV-Wetter, ${a('https://www.dwd.de/DE/fachnutzer/luftfahrt/luftfahrt_node.html', 'das Flugwetter des DWD')} oder METAR/TAF. buscosun ist nicht für sicherheitskritische Entscheidungen gebaut.`,
        'Keine Karte der Thermik, kein Steigwert, keine Grenzschichttiefe und kein Flugurteil: buscosun rechnet Thermik nicht aus.',
        'Kein Föhn-Index und kein Talwind-Tagesgang. Föhnverdacht kennzeichnet nur die Tourenplanung entlang einer Strecke, als Heuristik aus Wind und Feuchte.',
        'Kein Skew-T. Ob es oben wärmer ist als im Tal, zeigt die Ansicht Temperatur; eine eigene Warnung vor Inversionen gibt es nicht.',
        'Der Schnitt glättet: Zwischen den Modellsäulen liegen 7 bis 11 km, einzelne Grate, Leewirbel und Talwinde in engen Tälern fehlen in der Höhe. Die Wolken sind aus Feuchte und Temperatur berechnet, und Böen gibt es nur am Boden.',
        'Keine Startplatz-Datenbank, keine Fluggebiets-Regeln, keine Luftraumdaten. ' + NO_WARNING,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Der Höhenwind im Schnitt kommt für Deutschland, Österreich und die Schweiz gleichermaßen aus ICON-D2 (DWD, CC BY 4.0), ebenso die Druckflächen der Windkarte. Damit gibt es hier keine Länderlücke im Profil selbst. Unterschiede entstehen erst bei den Zusatzinformationen: Amtliche Warnungen erscheinen als Flächen für Deutschland (DWD), Österreich (GeoSphere Austria) und die Schweiz (MeteoSchweiz über MeteoAlarm). Die Blitzkarte stammt vom Wettersatelliten MTG (EUMETSAT, über den DWD) und deckt alle drei Länder ab. Live-Stationen decken DE (DWD), AT (TAWES) und CH (SMN) ab.') },
    ],
    faqs: [
      { q: 'Zeigt buscosun die Thermik-Stärke in m/s?', a: 'Nein. Es gibt keine Thermik-Prognose und keinen Steigwert. Der Vertikalschnitt zeigt Höhenwind, Temperatur, Wolken und Windscherung sowie Böen am Boden; die Einschätzung der Thermik bleibt bei dir und bei Flugwetter-Diensten.' },
      { q: 'Woher kommt der Höhenwind?', a: 'Im Vertikalschnitt aus den Modellflächen von ICON-D2 (DWD), gespeichert in Säulen alle 7 bis 11 km, am Boden aus buscosun Fusion. Auf der Windkarte aus den ICON-D2-Druckflächen 850, 700 und 500 hPa.' },
      { q: 'Gibt es einen Föhn-Index?', a: 'Nein. Den Wind über dem Kamm zeigt der Vertikalschnitt, wenn die Linie quer über den Kamm läuft. Föhnverdacht kennzeichnet nur die Tourenplanung, als Heuristik und ohne amtlichen Charakter.' },
      { q: 'Ersetzt buscosun das DHV-Wetter?', a: 'Nein. buscosun ist ein Modell-Kontext ohne Briefing-Charakter. Für die Flugentscheidung gelten amtliche Quellen, Fluggebietsregeln und die eigene Einschätzung am Startplatz.' },
    ],
    related: ['/atmosphaere/querschnitt', '/wetterkarte/wind', '/wissen/thermik/', '/wissen/foehn/', '/funktionen/atmosphaere/', '/fuer/drohnenpiloten/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: scripts/seo/methodik.mjs (DIN 33466/SAC 350/500 Hm/h, T3 300/400,
  // Cluster 6/10/14 km + 300-m-Bänder, 240-h-Horizont, Grenzwerte Böen 10–120
  // Start 40, Wind 10–100, Regen 0,5–20, gefühlt −25…20, Warnstufe nur DE, keine
  // Sichtweite), src/route/route3d/gonogo.ts (vier Zustände, keine Sichtweite),
  // src/avalanche.ts (≥ 1 000 m, SLF / lawinen.report / LWD Bayern + EAWS),
  // src/scalar/snowLine.ts (T50 ≈ +1 °C), FEATURE-INVENTAR A8/A9/A15/A18/B5.
  // ---------------------------------------------------------------------------
  {
    slug: 'bergsport',
    title: 'Für Bergsport',
    h1: 'buscosun für Wanderer, Hochtourengeher und Klettersteig-Geher: Wetter zur Ankunftszeit am Grat',
    description: 'Wetter je Kilometer zur Ankunftszeit nach DIN 33466, Grat statt Tal dank Höhenkorrektur, Gewitterpotenzial und Zellbahnen — ohne eigenen Lawinenbericht.',
    answer: 'buscosun rechnet für Bergtouren aus einer GPX-Datei die Ankunftszeit je Trackpunkt nach DIN 33466/SAC und holt für jeden Abschnitt das Wetter zu genau dieser Zeit — höhenkorrigiert über ein 30-m-Geländemodell, mit Wind, Regen, gefühlter Temperatur und Schneefallgrenze. Gewitterpotenzial, Blitzprognose und amtliche Zellbahnen ergänzen das Bild. Für die Lawinenlage verlinkt buscosun den amtlichen Lagebericht, statt einen eigenen zu erfinden.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Die <strong>Tourenplanung</strong> liest GPX, TCX, FIT, KML oder KMZ (bis 25 MB, 100 000 Punkte), prüft mitgelieferte Höhen gegen das Terrarium-Geländemodell und rechnet mit der Bewegungsart Wandern (350 Hm/h auf, 500 ab; größere Teilzeit voll, kleinere halb) oder Bergwandern T3 (300/400 Hm/h, Steilstufen-Aufschlag über 25 %) die Ankunftszeit je Punkt. Die Trackpunkte werden räumlich (6, 10 oder 14 km je Gelände) und in Höhenbändern von 300 m gebündelt — ohne diese Bänderung lagen Talwerte im Test bis zu 4 °C zu kalt. Je Bündel läuft dieselbe Punktvorhersage wie auf der Karte; im Radarhorizont überschreibt das gemessene Radar den Modellregen.') +
        p('Die <strong>3D-Bühne</strong> zeigt die Wetterwand 300 m über Grund entlang der Strecke: Windbänder, Regen, Wolkenbasis als LCL-Näherung, Schneefallgrenze und Warnzone. Grenzwerte für Böen (10–120 km/h, Start 40), Wind (10–100), Regen (0,5–20 mm/h), gefühlte Temperatur (−25 bis 20 °C) und Warnstufe (nur DE) ergeben je Streckenpunkt einen von vier Zuständen — go, knapp, unklar, no-go —, und der Zeitkorridor rechnet eine Startempfehlung im 15-Minuten-Raster ±2 h. Eine Sichtweite gibt es bewusst nicht: Aus Bewölkung geschätzt wäre sie eine erfundene Zahl an der Stelle, an der du entscheidest.') +
        p('Auf der Wetterkarte ist die <strong>Temperatur je Bildpunkt höhenkorrigiert</strong> (Lapse-Rate 6,5 K/km gegen das Geländemodell), die <strong>Schneefallgrenze</strong> erscheint als Linie im Gelände (Null-Linie von T_korr − T50, T50 ≈ +1 °C plus gelernter Ortskorrektur), und für die Gewitterfrage am Klettersteig stehen Gewitterpotenzial (CAPE × CIN × LPI, 0–12 h), Blitzprognose und für Deutschland die amtlichen KONRAD3D-Zellbahnen mit Unsicherheitstrichter bereit. Ab 1 000 m Ortshöhe zeigt der Punktforecast den Link zum amtlichen Lawinenlagebericht (SLF, lawinen.report, Lawinenwarndienst Bayern, dazu EAWS).') },
      { h2: 'So nutzt du buscosun im Bergsport', html: ol([
        `Lade deine Tour in der ${a('/tourenplanung', 'Tourenplanung')} hoch, wähle Wandern oder Bergwandern (T3) und die Startzeit — das Wetter je Kilometer gilt zur Ankunftszeit.`,
        `Wechsle ins Gelände (3D-Ansicht) und setze deine Grenzwerte; der Zeitkorridor nennt die beste Startzeit ±2 h.`,
        `Prüfe die Lage am Grat auf der ${a('/wetterkarte/temperatur', 'Temperaturkarte')} und der ${a('/wetterkarte/schneegrenze', 'Schneefallgrenze')}, im Sommer das ${a('/wetterkarte/gewitter', 'Gewitterpotenzial')} und die ${a('/wetterkarte/zellbahnen', 'Zellbahnen')}.`,
        `Für den Wind am Grat: ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} mit einer Linie quer über den Kamm. Eine Nebelobergrenze nennt buscosun nicht; ${a('/wissen/nebel-hochnebel-nebelobergrenze/', 'was sie bedeutet')}.`,
        `Im Winter: Lawinen-Link im Punktforecast der Karte (ab 1 000 m) und die ${a('/wetterkarte/schnee', 'Schneekarte')}; Rechenweg in ${a('/methodik/tourenplanung-zeitmodell/', 'Tourenplanung: Zeitmodell')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Kein Lawinenlagebericht: buscosun modelliert keine Lawinengefahr, sondern verlinkt ab 1 000 m die amtliche Quelle. Die Bulletins sind saisonal; im Sommer gibt es keines.',
        'Keine Sichtweite, keine Hütten-, Lift- oder Wegzustandsdaten, kein Wegtyp-Faktor (der OSM-Faktor ist vorbereitet, aber 1,0).',
        'Die Wetterpunkte liegen 6 bis 14 km auseinander, nicht 2 km; die App nennt den echten Radius. Zwischen den Punkten wird interpoliert.',
        'Die Zellbahnen sind Deutschland-fokussiert (KONRAD3D), die Blitzkarte zeigt nur die letzten rund fünf Minuten (Satellit); amtliche Warnungen erscheinen im Ergebnis nur für Deutschland, die Schneefallgrenze nur für AT und CH.',
        'Kein Bergführer-Briefing, keine Bergrettungs-Funktion. ' + NO_WARNING,
        NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Die Temperaturkarte und die Schneefallgrenze rechnen für DE, AT und CH auf ICON-D2 (DWD, 2,2 km) mit dem Terrarium-Geländemodell (rund 30 m). Der Punktforecast mischt je Land die nächsten Messstationen (DWD, TAWES, SMN), MOSMIX und für AT/CH das GeoSphere-Modell C-LAEF; das Radar überschreibt den Modellregen im Radarhorizont — DE bis 2 h (RADOLAN-RV), AT bis 3 h (INCA), CH nur die Analyse. Für Rasterkarten reicht der Horizont in AT und CH etwa 1–2 Tage, darüber hinaus nur der Punkt-Mix. Lawinen: SLF für die Schweiz, lawinen.report für Österreich, Lawinenwarndienst Bayern für die deutschen Alpen.') },
    ],
    faqs: [
      { q: 'Wie berechnet buscosun die Gehzeit?', a: 'Nach DIN 33466/SAC: horizontale und vertikale Teilzeit, die größere voll, die kleinere halb. Wandern rechnet 350 Hm/h auf und 500 ab, Bergwandern T3 300/400 mit Steilstufen-Aufschlag über 25 %.' },
      { q: 'Zeigt buscosun die Lawinengefahr?', a: 'Nein. Ab 1 000 m Ortshöhe verlinkt der Punktforecast den amtlichen Lagebericht (SLF, lawinen.report, Lawinenwarndienst Bayern, EAWS). Eine eigene Lawinenstufe gibt es bewusst nicht.' },
      { q: 'Warum gibt es keine Sichtweite in der 3D-Ansicht?', a: 'Weil keine Quelle der Punkt-Kette eine Sichtweite führt. Aus Bewölkung geschätzt wäre sie eine erfundene Zahl; die Ansicht sagt, warum der Grenzwert fehlt.' },
      { q: 'Gilt die Gewitterwarnung auch in Österreich und der Schweiz?', a: 'Das Gewitterpotenzial (ICON-D2) deckt DACH ab. Die Blitzkarte (Satellit) und die amtlichen Warnflächen gibt es für DE, AT und CH; die KONRAD-Zellbahnen sind Deutschland-fokussiert.' },
    ],
    related: ['/tourenplanung', '/methodik/tourenplanung-zeitmodell/', '/methodik/hoehenkorrektur/', '/wissen/schneefallgrenze/', '/wissen/gewitter-unwetter/', '/fuer/wintersport/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: scripts/seo/methodik.mjs (Rennrad 26 km/h Regler 18–40, Gravel 20,
  // MTB 15, v = v_flach/(1+Steigung·k), Abfahrt 60/50/45, Windfaktor
  // 1+0,04·Komponente begrenzt 0,5–1,4, Pausen Rennrad 50 km/10 min, Horizont
  // 240 h, Cluster 6/10/14 km, Radtour-Profil 12–24 °C Wind 0,7),
  // src/route/weatherAggregate.ts (Föhn entlang der Tour), FEATURE-INVENTAR D1–D10.
  // ---------------------------------------------------------------------------
  {
    slug: 'radsport',
    title: 'Für Radsport',
    h1: 'buscosun für Rennrad, Gravel und Mountainbike: Gegenwind, Regen und Passwetter zur Ankunftszeit',
    description: 'GPX hochladen: Wind wird zum Tempo, Tempo zur Ankunftszeit, Ankunftszeit zum Wetter je Kilometer — für Rennrad, Gravel und MTB im DACH-Raum.',
    answer: 'buscosun übersetzt eine Rad-Route in Ankunftszeiten je Kilometer — mit Steigungsmodell für Rennrad, Gravel und MTB und einem Windeffekt, der Gegen- und Rückenwind aufs Tempo umrechnet — und holt für jeden Abschnitt das Wetter zu genau dieser Zeit, höhenkorrigiert über die Pässe. Dazu die Windkarte, die Böenkarte und das Regenradar mit Ankunftszeit des Regens am Standort.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Die <strong>Tourenplanung</strong> kennt drei Rad-Bewegungsarten mit eigenem Steigungsmodell <code>v = v_flach / (1 + Steigung · k)</code>: Rennrad mit 26 km/h in der Ebene (Regler 18–40, Abfahrt bis 60 km/h), Gravel mit 20 km/h (14–32, Abfahrt bis 50) und MTB mit 15 km/h (9–26, Abfahrt bis 45). Der <strong>Wind entlang der Fahrtrichtung</strong> verändert das Tempo mit dem Faktor 1 + 0,04 · Windkomponente, begrenzt auf 0,5 bis 1,4 — und weil der Wind zur Ankunftszeit gilt, die Ankunftszeit aber vom Wind abhängt, rechnet buscosun Zeitplan → Wind → Zeitplan iterativ. Pausen kommen aus Vorgaben je Art (Rennrad alle 50 km 10 Minuten) oder als eigene Pausen an Streckenpunkten; der Horizont beträgt 240 Stunden.') +
        p('Für jeden Streckenabschnitt läuft dieselbe Punktvorhersage wie auf der Karte — Temperatur, Wind, Böen, Regen, gefühlte Temperatur, UV —, an den Pässen über die Höhenkorrektur auf die echte Geländehöhe gerechnet. Im Radarhorizont überschreibt das gemessene Radar den Modellregen. Das Ergebnis zeigt einen Wetter-Strip mit Verlässlichkeits-Ring je Abschnitt, Scrubber, Sparklines und PNG-Export; ein Föhn-Banner erscheint, wenn Streckenabschnitte Föhn-Indikatoren zeigen (heuristisch, mit km-Spanne). Die 3D-Bühne rechnet den Zeitkorridor mit Regenfenstern und einer Startempfehlung im 15-Minuten-Raster ±2 h.') +
        p('Ohne Datei helfen die <strong>Windkarte</strong> (ICON-D2, 10 m, 0–12 h, Partikel exakt aus dem Modellfeld), die <strong>Böenkarte</strong> bis +24 h und das <strong>Regenradar</strong> mit Zellverfolgung und Ankunftszeit in Minuten. Für Motorrad- oder Cabrio-Ausfahrten über Alpenpässe gibt es keine eigene Bewegungsart — die höhenkorrigierte Temperaturkarte und der Punktforecast am Pass tragen aber genauso.') },
      { h2: 'So nutzt du buscosun im Radsport', html: ol([
        `Lade die Route in der ${a('/tourenplanung', 'Tourenplanung')} hoch (GPX, TCX, FIT, KML, KMZ), wähle Rennrad, Gravel oder MTB und stelle dein Flachtempo ein.`,
        `Setze Startzeit und Pausen; das Ergebnis zeigt Wind zur Fahrtrichtung, Regen und Temperatur je Kilometer zur Ankunftszeit — Details im ${a('/methodik/tourenplanung-zeitmodell/', 'Zeitmodell')}.`,
        `Für die Trainingsrunde ohne Datei: ${a('/wetterkarte/wind', 'Windkarte')} und ${a('/wetterkarte/boeen', 'Böenkarte')} — Richtung und Spitzen bis morgen.`,
        `Kurz vor dem Losfahren das ${a('/regenradar', 'Regenradar')}: Ankunftszeit des Regens am Standort in Minuten.`,
        `Mehrtagesfenster fürs Bikepacking: ${a('/wetterkarte', 'Wetterkarte')} mit Zeit-Schieber — und warum ${a('/wissen/modellvergleich-unsicherheit/', 'stabil nicht automatisch richtig heißt')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Kein Routing: buscosun berechnet keine Strecke, sondern liest deine Datei. Kein Strava- oder Komoot-Import, kein Live-Tracking.',
        'Kein Belag- oder Wegtyp-Faktor — Schotter und Asphalt zählen gleich (der OSM-Faktor ist vorbereitet, aber 1,0). Keine Ampeln, kein Verkehr.',
        'Die Wetterpunkte liegen 6 bis 14 km auseinander; die App nennt den echten Radius. Wind unter 2 km Gitterweite (Düsen, Kuppen) bleibt geglättet.',
        'Amtliche Warnungen erscheinen im Tourenergebnis nur für Deutschland; die Schneefallgrenze nur für Österreich und die Schweiz.',
        'Die zuletzt geplante Tour bleibt sieben Tage im Gerät (IndexedDB), das Wetter wird nie gespeichert. Kein Konto, keine Synchronisation. ' + NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Wind und Böen auf der Karte kommen für DE, AT und CH aus ICON-D2 (DWD, 2,2 km). Der Punktforecast entlang der Route mischt je Land Stationen (DWD via BrightSky, TAWES, SMN), MOSMIX und für AT/CH C-LAEF (GeoSphere). Das Radar-Override nutzt RADOLAN-RV in Deutschland (bis 2 h), INCA in Österreich (bis 3 h) und das MeteoSchweiz-Radar als Analyse. UV ist in Deutschland ein amtlicher DWD-Tagespeak, in AT und CH eine Klarhimmel-Schätzung — das Ergebnis sagt das. Jenseits von 240 Stunden warnt die App vor reduzierter Konfidenz.') },
    ],
    faqs: [
      { q: 'Berücksichtigt buscosun den Gegenwind?', a: 'Ja. Die Windkomponente entlang der Fahrtrichtung skaliert das Tempo mit 1 + 0,04 · Komponente (begrenzt 0,5–1,4), iterativ mit dem Wetter zur Ankunftszeit.' },
      { q: 'Welche Dateiformate gehen?', a: 'GPX, TCX, FIT, KML und KMZ — erkannt an den Bytes, nicht an der Endung; bis 25 MB und 100 000 Trackpunkte, Gebiet DACH plus etwa 50 km.' },
      { q: 'Kann buscosun eine Route planen?', a: 'Nein. Es liest eine vorhandene Datei und rechnet Zeitplan und Wetter dazu. Routing, Import aus Strava oder Komoot und Live-Tracking gibt es nicht.' },
      { q: 'Gibt es eine Bewegungsart für Motorrad?', a: 'Nein, die acht Bewegungsarten reichen von Wandern bis E-Bike. Für Passfahrten helfen die höhenkorrigierte Temperaturkarte und der Punktforecast am Pass.' },
    ],
    related: ['/tourenplanung', '/methodik/tourenplanung-zeitmodell/', '/funktionen/tourenplanung/', '/wetterkarte/wind', '/wissen/windboeen-sturm/', '/fuer/e-bike/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: scripts/seo/methodik.mjs (E-Bike-Reichweite: P_grav+P_roll+P_aero,
  // Eco 200 / Tour 350 / Sport 500 / Turbo 750 W, 25 km/h, η 0,85, 500 Wh,
  // 95 kg, 100 W, Crr 0,006, CdA 0,55; E-Bike Trekking 23 km/h Regler 15–25),
  // src/route/ebikeBattery.ts, EbikeBatteryPanel.tsx, FEATURE-INVENTAR D5.
  // ---------------------------------------------------------------------------
  {
    slug: 'e-bike',
    title: 'Für E-Bike',
    h1: 'buscosun für E-Bike-Touren: Reicht der Akku bei dieser Steigung und diesem Wind?',
    description: 'Akku-Reichweite aus Steigung, Roll- und Luftwiderstand und Unterstützungsstufe entlang der Route, mit dem Wind zur Ankunftszeit — samt Grenzen des Modells.',
    answer: 'buscosun schätzt für E-Bike-Touren den Akkuverbrauch je Kilometer aus einer Leistungsbilanz — Steigung, Rollwiderstand, Luftwiderstand mit dem Wind zur Ankunftszeit —, deckelt den Motor nach Unterstützungsstufe (Eco 200 W bis Turbo 750 W, nichts mehr über 25 km/h) und zeigt den Ladezustand über dem Höhenprofil. Reicht es nicht, nennt es die Stufe, ab der es reicht. Kein Wetterdienst und keine Rad-App verbindet Wetter und Akku so.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Wählst du in der Tourenplanung die Bewegungsart <strong>E-Bike Trekking</strong> (23 km/h in der Ebene, Regler 15–25, der Motor halbiert den Steigungsverlust), erscheint das Akku-Panel. Für jeden Streckenabschnitt rechnet buscosun stationär <code>P_grav = m · g · v · sin(Steigung)</code>, <code>P_roll = m · g · v · Crr</code> und <code>P_aero = ½ · ρ · CdA · v_rel³</code>, wobei die relative Anströmung aus Fahrt- und Windgeschwindigkeit entsteht. Der Fahrer liefert seinen Anteil (Standard 100 W), der Motor den Rest bis zum Deckel seiner Stufe: Eco 200 W, Tour 350 W, Sport 500 W, Turbo 750 W; über 25 km/h nichts mehr. Der Batteriestrom ist Motorleistung durch Wirkungsgrad 0,85. Bergab ist die Bilanz negativ, dann fließt kein Batteriestrom.') +
        p('Standardwerte, alle einstellbar: 500 Wh Akku bei 100 % Ladung, Stufe Tour, 95 kg Gesamtmasse (Rad, Fahrer, Gepäck), Rollwiderstand Crr 0,006, Luftwiderstandsfläche CdA 0,55 m². Das Panel zeigt, ob der Akku reicht, zeichnet den Ladezustand je Kilometer als Kurve über dem Höhenprofil und nennt, wenn es knapp wird, ab welcher Stufe es reicht. Weil der Wind aus derselben Vorhersage wie das Tourenwetter kommt, ist der Gegenwind auf dem Rückweg im Verbrauch drin — wer eine Rundtour plant, sieht, ob der Akku am steilsten Anstieg oder erst auf dem windigen Rückweg knapp wird.') +
        p('Alles andere aus der Tourenplanung gilt mit: Höhen gegen das Geländemodell geprüft, Wetter je Kilometer zur Ankunftszeit, Radar-Override im Nowcast-Horizont, Pausenplanung, 3D-Bühne mit Startempfehlung.') },
      { h2: 'So nutzt du buscosun mit dem E-Bike', html: ol([
        `Lade deine Route in der ${a('/tourenplanung', 'Tourenplanung')} hoch und wähle die Bewegungsart E-Bike Trekking.`,
        `Trage im Akku-Panel deine Werte ein: Kapazität in Wh, Ladestand, Stufe, Gesamtmasse, eigene Tretleistung.`,
        `Lies den Ladezustand über dem Höhenprofil — die Kurve zeigt, wo der Verbrauch springt, und die Empfehlung nennt notfalls die sparsamere Stufe.`,
        `Vergleiche Startzeiten: Der Wind zur Ankunftszeit ändert Tempo und Verbrauch; die 3D-Ansicht nennt Regenfenster und Startempfehlung.`,
        `Der komplette Rechenweg mit allen Konstanten steht in ${a('/methodik/e-bike-reichweite/', 'Methodik: E-Bike-Reichweite')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Keine Herstellerangabe: Das Modell ist stationär, ohne Temperaturabhängigkeit des Akkus, ohne Alterung, ohne Rekuperation. Es zeigt Größenordnung und den Effekt von Steigung und Wind.',
        'Die Unterstützungsstufe begrenzt nur die Motorleistung; das Tempo bleibt das des Bewegungsmodells. Echte Räder fahren mit Turbo schneller — eine bewusste Vereinfachung.',
        'Crr und CdA sind Richtwerte für Trekking-Räder; MTB-Reifen, Aufrechtsitz oder Anhänger ändern sie deutlich und müssen von Hand gesetzt werden.',
        'Kein Belagfaktor (Schotter = Asphalt), kein Routing, keine Ladestationen-Suche, keine Verbindung zum Rad-Display.',
        'Es gibt nur eine E-Bike-Bewegungsart (Trekking); S-Pedelecs über 25 km/h und E-MTB-Trails sind nicht gesondert modelliert.',
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Wind und Wetter entlang der Route kommen aus demselben Punktforecast wie bei jeder Tour: für Deutschland Stationen (DWD) und MOSMIX, für Österreich und die Schweiz zusätzlich C-LAEF (GeoSphere), Radar-Override mit RADOLAN-RV (DE, bis 2 h), INCA (AT, bis 3 h) und dem MeteoSchweiz-Radar (Analyse). Die Höhen je Segment stammen aus dem Terrarium-Geländemodell (rund 30 m, DACH plus etwa 50 km Puffer). Die Abregelung bei 25 km/h ist die gesetzliche Grenze für Pedelecs in allen drei Ländern und im Modell fest.') },
    ],
    faqs: [
      { q: 'Wie viel Watt hat die Tour-Stufe im Modell?', a: '350 W Motor-Deckel; Eco 200, Sport 500, Turbo 750 W — an gängigen Mittelmotoren orientiert und einstellbar.' },
      { q: 'Rechnet buscosun mit Gegenwind?', a: 'Ja, der Luftwiderstand nutzt die relative Anströmung aus Fahrt- und Windgeschwindigkeit der Vorhersage zur Ankunftszeit — auch auf dem Rückweg.' },
      { q: 'Warum weicht die Reichweite von der Anzeige am Rad ab?', a: 'Das Modell ist stationär, ohne Temperatur, Alterung und Rekuperation, mit Richtwerten für Roll- und Luftwiderstand. Es ist eine Planungshilfe, keine Herstellerangabe.' },
      { q: 'Kann ich mehrere Akkus oder einen Range Extender eintragen?', a: 'Nur als Gesamtkapazität in Wh. Ein zweiter Akku wird einfach zur Kapazität addiert; Wechselzeitpunkte kennt das Modell nicht.' },
    ],
    related: ['/tourenplanung', '/methodik/e-bike-reichweite/', '/methodik/tourenplanung-zeitmodell/', '/funktionen/tourenplanung/', '/fuer/radsport/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: FEATURE-INVENTAR A1 (Wind 10 m 0–12 h), src/sources/iconD2GustSource.ts
  // (MAX_STEP 24), src/sources/dwdLightning.ts (Satellit MTG, letzte ~5 min,
  // DE/AT/CH), radar/konrad3d.ts + cellLayers (KONRAD3D DE, 5 min), foehn.ts,
  // capAlerts.ts (DE DWD, CH MeteoAlarm), grep „Seegang/Welle" in src: kein
  // Treffer — kein Wellenmodell, keine Sturmwarnleuchten.
  // ---------------------------------------------------------------------------
  {
    slug: 'segler',
    title: 'Für Segler',
    h1: 'buscosun für Segler, Surfer und Kiter auf Bodensee, Alpenseen und Küste: Wind, Böen, Zellen, Blitze',
    description: 'Windkarte aus ICON-D2, Böen bis +24 h, KONRAD-Zellbahnen mit Ankunftszeit und Blitzkarte für Bodensee, Alpenseen und Küste — ohne Sturmwarnleuchten.',
    answer: 'buscosun zeigt Seglern, Surfern und Kitern den Wind als Partikelfeld aus ICON-D2 mit Richtung und Stärke, die Böenspitzen bis 24 Stunden voraus, für Deutschland die amtlichen KONRAD3D-Gewitterzellen mit Zugbahn, Unsicherheitstrichter und Ankunftszeit sowie die Blitze der letzten Minuten. An der deutschen Nord- und Ostseeküste kommen Seegang und Wasserstand über das Seewetter dazu; für Binnenseen gibt es weder Wellenhöhe noch die Sturmwarnleuchten.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Die <strong>Windkarte</strong> zeichnet den 10-m-Wind aus ICON-D2 (DWD, 2,2 km Gitter) als Partikel und Heatmap — die Partikelgeschwindigkeit ist exakt aus dem Modellfeld gerechnet, nicht dekorativ —, 0 bis 12 Stunden voraus, mit Dichte-Regler. Die <strong>Böenkarte</strong> (Feld vmax_10m) reicht 24 Stunden und ist für die Ausfahrt oft die wichtigere Zahl. Der Zeit-Schieber läuft in Zehntelstunden; der Datenstand steht als „Stand · HH:MM" daneben, nicht als „jetzt".') +
        p('Für Gewitterlagen liefert Deutschland das amtliche Objektprodukt <strong>KONRAD3D</strong> des DWD: Zellen im 5-Minuten-Takt mit Zugbahn, Unsicherheitstrichter und einem Satz zur Ankunftszeit am gewählten Punkt. Die <strong>Blitzkarte</strong> zeigt die Blitze der letzten rund fünf Minuten, gesehen vom Wettersatelliten MTG; das <strong>Gewitterpotenzial</strong> (CAPE × CIN × LPI aus ICON-D2) und die Blitzprognose reichen 12 Stunden voraus. Live-Stationen (DWD, TAWES, SMN) zeigen den gemessenen Wind am Ufer daneben.') +
        p('Für Bodensee, Walensee, Urnersee oder Attersee zählt der Föhn. Einen eigenen Föhn-Index hat buscosun nicht; wie stark der Wind über dem Kamm weht, zeigt der <strong>Vertikalschnitt</strong> der Atmosphäre-Ansicht, wenn die Linie quer über den Kamm läuft. Amtliche Warnungen erscheinen für Deutschland, Österreich und die Schweiz als Flächen, der Text im Popup wörtlich zitiert.') },
      { h2: 'So nutzt du buscosun als Segler', html: ol([
        `Öffne die ${a('/wetterkarte/wind', 'Windkarte')} auf deinem Revier — etwa ${a('/wetter/konstanz/', 'Konstanz')}, ${a('/wetter/bregenz/', 'Bregenz')} oder ${a('/wetter/kiel/', 'Kiel')} — und fahre den Zeit-Schieber durch die nächsten 12 Stunden.`,
        `Wechsle auf die ${a('/wetterkarte/boeen', 'Böenkarte')} für die Spitzen bis morgen; die Stationen (${a('/wetterkarte/stationen', 'Wetterstationen')}) zeigen den gemessenen Wind am Ufer.`,
        `Bei Gewitterlage: ${a('/wetterkarte/zellbahnen', 'Zellbahnen')} (DE) mit Ankunftszeit, ${a('/wetterkarte/blitze', 'Blitzkarte')} und ${a('/wetterkarte/gewitter', 'Gewitterpotenzial')}.`,
        `Auf Alpenseen: ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} über den Kamm und der Explainer ${a('/wissen/foehn/', 'Föhn')}.`,
        `An Nord- und Ostsee: ${a('/seewetter', 'Seewetter')} mit Seegang, Wind am Spot, BSH-Wasserstand und Seewetterbericht im Wortlaut — jeder Spot mit eigener Seite, etwa ${a('/seewetter/kiel-schilksee', 'Kiel-Schilksee')}, ${a('/seewetter/fehmarn-wulfen', 'Fehmarn Wulfener Hals')} oder ${a('/seewetter/warnemuende', 'Warnemünde')}. Wie der Bericht zu lesen ist, erklärt ${a('/wissen/seewetterbericht/', 'Seewetterbericht lesen')}.`,
        `Amtliche Warnlage wörtlich: ${a('/warnungen', 'Warnungen')} — und ${a('/wissen/windboeen-sturm/', 'was Böen von Mittelwind unterscheidet')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Keine Strömung und außerhalb der deutschen Küste kein Seegang; Binnenseen wie der Bodensee haben kein Wellenmodell.',
        'Keine Sturmwarnleuchten und keine eigene Starkwind- oder Sturmwarnung. Die Warnsysteme der Seen (Bodensee, Schweizer Seen) sind eigene amtliche Dienste, die buscosun nicht abbildet; für die deutsche Küste steht der Warnstatus des Seewetterdienstes Hamburg im Wortlaut auf der Seewetter-Seite.',
        'Das 2,2-km-Gitter glättet Land-Wasser-Übergänge, Düsen zwischen Ufern und Thermikwinde am See; der Modellwind über dem Wasser ist eine Fläche, keine Messung.',
        'Die KONRAD-Zellbahnen sind Deutschland-fokussiert; für Österreich und die Schweiz bleiben Blitzkarte (Satellit) und Gewitterpotenzial aus ICON-D2.',
        'Kein Tidenkalender und keine Hafeninformationen; Wasserstände nur an den BSH-Pegeln der Küste. ' + NO_WARNING,
        NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Wind und Böen kommen für DE, AT und CH aus ICON-D2 (DWD). Die KONRAD3D-Zellbahnen sind ein DWD-Produkt mit Deutschland-Fokus; am Bodensee decken sie das deutsche Ufer und den Verbundbereich ab, am Attersee oder Zürichsee nicht. Die Blitzkarte kommt vom Satelliten und gilt an allen Seen. Amtliche Warnungen erscheinen als Flächen für Deutschland (DWD), Österreich (GeoSphere Austria) und die Schweiz (MeteoSchweiz über MeteoAlarm). Live-Stationen: DWD (via BrightSky), TAWES, SMN.') },
    ],
    faqs: [
      { q: 'Zeigt buscosun die Wellenhöhe auf dem Bodensee?', a: 'Nein. Das Seegangsmodell deckt nur die deutsche Nord- und Ostseeküste ab; auf dem Bodensee zeigt buscosun Wind, Böen, Gewitterzellen und Blitze.' },
      { q: 'Ersetzt buscosun die Sturmwarnleuchten?', a: 'Nein. Die Sturmwarnung der Seen ist ein eigener amtlicher Dienst. buscosun zitiert amtliche Wetterwarnungen für DE, AT und CH wörtlich, gibt aber keine eigenen heraus.' },
      { q: 'Wie weit voraus reicht die Böenkarte?', a: '24 Stunden ab Modelllauf (ICON-D2 vmax_10m); die Windkarte reicht 12 Stunden.' },
      { q: 'Gibt es die Zellbahnen auch in Österreich und der Schweiz?', a: 'Nein. KONRAD3D ist ein DWD-Produkt für Deutschland. Für AT und CH bleiben Gewitterpotenzial und Blitzprognose aus ICON-D2.' },
    ],
    related: ['/seewetter', '/wissen/seegang-wellenhoehe/', '/wetterkarte/wind', '/wetterkarte/boeen', '/wetterkarte/zellbahnen', '/wissen/foehn/', '/wissen/gewitterzellen-konrad/', '/warnungen'],
    updated: '2026-11-02',
  },
  // ---------------------------------------------------------------------------
  // Belege: iconD2GustSource.ts (24 h), eventModel.ts und methodik.mjs (Anlass Drohne: 2–30 °C, Wind 1,0, Regen 0,9,
  // Wolken 0,4), src/atmosphere/section/field.ts (Übergang 300 m, Böen nur am Boden).
  // Die Go/No-Go-Ansicht ist zurückgezogen (01.11.2026); die Zeitbahn der Tourenplanung kennt keine Flughöhe.
  // ---------------------------------------------------------------------------
  {
    slug: 'drohnenpiloten',
    title: 'Für Drohnenpiloten',
    updated: '2027-01-01',
    h1: 'buscosun für Drohnenpiloten: Böen bis morgen, Wind in der Höhe, bester Flugtag',
    description: 'Böenkarte bis +24 h, Wind je Höhe im Vertikalschnitt, Event-Anlass Drohne — keine Prüfung deines Grenzwerts; die Herstellerangabe bleibt maßgeblich.',
    answer: 'buscosun zeigt Drohnenpiloten die Böenspitzen in 10 m Höhe bis 24 Stunden voraus, den Wind über dem Gelände im Vertikalschnitt und den besten Flugtag der Woche in der Event-Planung. Eine Zeitleiste gegen deinen Grenzwert auf Flughöhe rechnet buscosun nicht: Ob der Wind für dein Gerät reicht, entscheidest du mit der Betriebsanleitung.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Auf der Wetterkarte liefert die <strong>Böenkarte</strong> (ICON-D2 vmax_10m, 2,2 km) die Spitzen in 10 m Höhe als Fläche bis 24 Stunden voraus, die Windkarte die Richtung; im Wind-Panel lässt sich auf die Druckflächen 850, 700 und 500 hPa umschalten. Das Regenradar sagt, ob und wann Regen am Standort ankommt.') +
        p('Für die Höhe gibt es den <strong>Vertikalschnitt</strong>: Du wählst deinen Ort oder legst selbst eine Linie über dein Einsatzgebiet und siehst darüber den mittleren Wind und auf Wunsch Zonen starker Windscherung. Der Punkt im Bild nennt Höhe, Abstand über Grund, Wind, Richtung und Temperatur. Der Wind in den untersten 300 m ist ein Übergang zwischen der Vorhersage am Boden und dem Modellwind darüber; für eine Flughöhe bis 120 m ist das eine grobe Orientierung, keine Rechnung für dein Gerät. Böen zeigt der Schnitt nur am Boden.') },
      { h2: 'So nutzt du buscosun als Drohnenpilot', html: ol([
        `Prüfe am Flugtag die ${a('/wetterkarte/boeen', 'Böenkarte')} für die Fläche um den Standort und die ${a('/wetterkarte/wind', 'Windkarte')} für die Richtung.`,
        `Wähle im ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} deinen Ort und ziehe den Punkt auf die Höhe, die dich interessiert; die Ansicht Böen zeigt die Spitzen am Boden.`,
        `Vergleiche den Wert selbst mit dem Grenzwert aus deiner Betriebsanleitung; ${a('/wissen/windgrenzwerte-arbeit-drohne/', 'Windgrenzwerte für Arbeit und Drohne')} erklärt den Hintergrund.`,
        `Vor dem Start das ${a('/regenradar', 'Regenradar')} und die ${a('/warnungen', 'amtlichen Warnungen')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Keine Go/No-Go-Zeitleiste und keine Prüfung gegen einen Grenzwert auf Flughöhe. buscosun liefert Modellwerte; die Entscheidung bleibt beim Fernpiloten.',
        'Keine Rechtsauskunft: Welche Windgrenze, Flughöhe oder Sichtbedingung für dein Gerät und deine Kategorie gilt, sagen Herstellerangabe, Betriebsanleitung und die Luftfahrtregeln.',
        'Keine Luftraum- oder Geo-Zonen-Daten, keine Flugverbotszonen, kein Kontakt zu Flugsicherung oder Behörden.',
        'Keine Sichtweite: Keine Quelle der Punkt-Kette führt sie, und aus Bewölkung geschätzt wäre sie eine erfundene Zahl.',
        'Der Schnitt kennt keine Gebäude, Bäume oder Turbulenz im Lee; die Modellsäulen stehen 7 bis 11 km auseinander und glätten lokale Düsen, und die bodennahe Schicht ist nur grob aufgelöst.',
        'Kein Konto, kein Export als Flugbuch, keine API. ' + NO_WARNING,
        NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Böen und Wind kommen für Deutschland, Österreich und die Schweiz aus ICON-D2 (DWD, CC BY 4.0), die Werte je Höhe im Vertikalschnitt aus dem Höhen-Cube mit den ICON-D2-Modellflächen. Der Höhenwind der Druckflächen auf der Windkarte stammt ebenfalls aus ICON-D2. Amtliche Warnungen erscheinen als Flächen für Deutschland (DWD), Österreich (GeoSphere Austria) und die Schweiz (MeteoSchweiz über MeteoAlarm). Das Regenradar reicht in Deutschland 2 Stunden (RADOLAN-RV), in Österreich 3 Stunden (INCA), in der Schweiz nur bis jetzt.') },
    ],
    faqs: [
      { q: 'Welchen Windgrenzwert soll ich ansetzen?', a: 'Den aus der Betriebsanleitung deines Geräts. buscosun kennt dein Modell nicht und prüft keinen Grenzwert; du vergleichst den Modellwert selbst.' },
      { q: 'Wie finde ich den Wind auf Flughöhe?', a: 'Im Vertikalschnitt: Ort wählen und den Punkt auf die Höhe ziehen. Der Wert ist ein mittlerer Wind aus dem Modell, für eine bestimmte Flughöhe also eine grobe Orientierung und keine Messung. Böen in der Höhe gibt es nicht.' },
      { q: 'Zeigt buscosun Flugverbotszonen?', a: 'Nein. Luftraum- und Geo-Zonen-Daten gibt es nicht; dafür sind die Luftfahrtbehörden und deren Karten zuständig.' },
      { q: 'Kann buscosun mich warnen, wenn der Wind auffrischt?', a: 'Nein. Es prüft keinen Grenzwert, und ohne Server gibt es keine Push-Benachrichtigung.' },
    ],
    related: ['/atmosphaere/querschnitt', '/wetterkarte/boeen', '/wissen/windgrenzwerte-arbeit-drohne/', '/wetterkarte/wind', '/fuer/bau-und-kran/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: wie Drohne (crossSection.ts, iconD2GustSource.ts), capAlerts.ts /
  // warnField.ts (Zitatregel), historyIndices.ts (frostfreie Periode, HDD-Basis
  // 15 °C), methodik.mjs (Radar-Horizonte, Lapse 6,5 K/km), docs/zielgruppen-
  // dach.md Teil C (kein B2B: Konto/Export/API/SLA).
  // ---------------------------------------------------------------------------
  {
    slug: 'bau-und-kran',
    title: 'Für Bau und Kran',
    updated: '2027-01-01',
    h1: 'buscosun für Kranführer, Gerüstbau, Dachdecker und Höhenarbeit: Böen, Regenfenster und Frost am Standort',
    description: 'Böenkarte bis +24 h, Wind je Höhe im Vertikalschnitt, Regen mit Ankunftszeit, Warnungen wörtlich — keine Prüfung deines Grenzwerts, kein Windmesssystem.',
    answer: 'buscosun zeigt für Baustellen die Böenspitzen in 10 m Höhe bis 24 Stunden voraus, den Wind je Höhe im Vertikalschnitt, das Regenradar mit Ankunftszeit, höhenkorrigierte Temperatur für Frostfragen und amtliche Warnungen als wörtliches Zitat. Eine Prüfung deines Grenzwerts auf Arbeitshöhe rechnet es nicht, und ein zertifiziertes Windmesssystem am Kran ersetzt es nicht.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Für den Wind in der Höhe gibt es den <strong>Vertikalschnitt</strong>: Du wählst den Ort der Baustelle oder legst selbst eine Linie darüber und siehst den mittleren Wind über dem Geländeprofil, auf Wunsch mit Zonen starker Windscherung. Der Punkt im Bild nennt Höhe, Abstand über Grund, Wind, Richtung und Temperatur. Der Wind in den untersten 300 m ist ein Übergang zwischen der Vorhersage am Boden und dem Modellwind darüber; für eine Kranspitze oder Gerüstlage ist das eine grobe Orientierung und keine Rechnung für deine Arbeitshöhe. Böen zeigt der Schnitt nur am Boden. Den Vergleich mit dem Grenzwert aus der Betriebsanleitung machst du selbst.') +
        p('Für die Tagesplanung zeigt die <strong>Böenkarte</strong> (ICON-D2 vmax_10m, 2,2 km) die Spitzen bis 24 Stunden voraus, der Zeit-Schieber läuft in Zehntelstunden und der Datenstand steht als Uhrzeit daneben. Das <strong>Regenradar</strong> nennt für Dachdecker und Maler die Ankunftszeit des Regens am Standort in Minuten und die Regenfenster der nächsten Stunden; die <strong>Temperaturkarte</strong> ist je Bildpunkt auf die Geländehöhe korrigiert (6,5 K/km), der Punktforecast zeigt Tmin für die Frostfrage beim Betonieren. Das Wetterarchiv liefert für Standorte die frostfreie Periode und Heizgradtage (Basis 15 °C) aus Stationsdaten.') +
        p('<strong>Amtliche Warnungen</strong> erscheinen als Flächen mit dem Warntext wörtlich im Popup — Überschrift, Beschreibung und Verhaltenshinweis unverändert, nie zusammengefasst. Das ist die Regel des Moduls: zitieren, nicht umformulieren.') },
      { h2: 'So nutzt du buscosun auf der Baustelle', html: ol([
        `Prüfe die ${a('/wetterkarte/boeen', 'Böenkarte')} für morgen und die ${a('/wetterkarte/temperatur', 'Temperaturkarte')} für Frost am Standort.`,
        `Wähle im ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} den Ort der Baustelle und ziehe den Punkt auf die Höhe, um den mittleren Wind dort abzulesen.`,
        `Vergleiche den Wert selbst mit dem Grenzwert aus der Betriebsanleitung des Krans oder der Gerüstfreigabe.`,
        `Vor Dach- und Fassadenarbeiten das ${a('/regenradar', 'Regenradar')} mit Ankunftszeit; die ${a('/warnungen', 'amtlichen Warnungen')} wörtlich.`,
        `Hintergrund: ${a('/wissen/windgrenzwerte-arbeit-drohne/', 'Windgrenzwerte bei der Arbeit')} und ${a('/wissen/windboeen-sturm/', 'Böen und Sturm')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Keine Go/No-Go-Zeitleiste und keine Böe für eine gewählte Arbeitshöhe. Die Böenkarte und die Böen im Vertikalschnitt gelten für 10 m über Grund; in der Höhe zeigt der Schnitt nur den mittleren Wind.',
        'Kein zertifiziertes Windmesssystem und keine Rechtsgrundlage: Der Grenzwert für Kran, Gerüst oder Hubarbeitsbühne kommt aus Herstellerangabe, Betriebsanleitung und Unfallverhütungsvorschrift. buscosun liefert nur eine Modellprognose.',
        'Kein B2B-Produkt: kein Konto, keine API, kein Dokumentations-Export, keine Verfügbarkeitszusage (SLA).',
        'Die Modellwerte kennen keine Gebäude, Baugruben oder Nachbargerüste; lokale Düsen und Turbulenz im Lee fehlen, das 2,2-km-Gitter glättet die Stadt.',
        'Kein Glätte- oder Streumodell, keine Betonier-Empfehlung — nur Temperatur, Tmin und Niederschlagsart.',
        'Amtliche Warnungen in Österreich gelten nur für den Dauersiedlungsraum, nicht für hochalpine Lagen. ' + NO_WARNING,
        NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Böen und Temperatur kommen für DE, AT und CH aus ICON-D2 (DWD, CC BY 4.0), die Werte je Höhe im Vertikalschnitt aus dem Höhen-Cube mit den ICON-D2-Modellflächen; der Punktforecast aus Stationen (DWD, TAWES, SMN), MOSMIX und C-LAEF (AT/CH). Das Regenradar reicht in Deutschland 2 Stunden (RADOLAN-RV), in Österreich 3 Stunden (INCA), in der Schweiz nur bis jetzt. Amtliche Warnungen: DWD (CAP) für Deutschland, MeteoSchweiz über MeteoAlarm für die Schweiz, mit getrennten Stufenskalen; für Österreich keine Fläche. Das Wetterarchiv nutzt Meteostat-Stationsdaten (DWD-Tageswerte als Standard) und ERA5 für modellgefüllte Anteile, die ausgewiesen werden.') },
    ],
    faqs: [
      { q: 'Ab welcher Windstärke muss der Kran stoppen?', a: 'Das sagt die Betriebsanleitung des Krans und die zuständige Vorschrift, nicht buscosun. Einen Grenzwert prüft buscosun nicht; du vergleichst den Modellwert selbst.' },
      { q: 'Zeigt buscosun die Böe auf 50 m Höhe?', a: 'Nein. Die Böenkarte gilt für 10 m über Grund, und der Vertikalschnitt zeigt in der Höhe nur den mittleren Wind. Als Faustformel für offenes Gelände dient ein Potenzprofil: Bei 20 km/h am Boden sind das auf 50 m rechnerisch etwa 28 km/h.' },
      { q: 'Kann ich die Prognose dokumentieren?', a: 'Nicht als Export. Du kannst den Link zur Ansicht teilen. Es gibt kein Konto und keine API.' },
      { q: 'Warnt buscosun vor Sturm?', a: 'Nein. Es zeigt die amtlichen Warnungen von DWD und MeteoSchweiz wörtlich und die eigenen Böenprognosen; eine eigene Warnung gibt es nicht.' },
    ],
    related: ['/atmosphaere/querschnitt', '/wetterkarte/boeen', '/wissen/windgrenzwerte-arbeit-drohne/', '/warnungen', '/regenradar', '/fuer/drohnenpiloten/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: src/sources/meteoSwissHail.ts (POH 0…1, MESHS mm, 1. April – 30.
  // September, 5 min), radar/hailField.ts (Stufen 2/3/4/≥5 cm, DE KONRAD3D
  // hail_flag, AT-Lücke), fire/brandradarMeta.ts (SMI 0 = Welkepunkt, 1 =
  // Feldkapazität, 0–9 cm / 0–81 cm, +24 h; relhum), history/historyIndices.ts
  // (GDD-Basis 10 °C, HDD 15 °C, Hitzewelle Tmax ≥ 28 °C ≥ 3 Tage, Trockenperiode
  // < 1 mm ≥ 10 Tage, frostfreie Periode), dwdLightning.ts, capAlerts.ts.
  // ---------------------------------------------------------------------------
  {
    slug: 'landwirtschaft',
    title: 'Für Landwirtschaft',
    h1: 'buscosun für Landwirte, Winzer und Obstbau: Hagel, Bodentrockenheit, Wachstumsgradtage und Frost',
    description: 'Hagelradar für CH und DE, Bodenfeuchte aus ICON-D2 in zwei Tiefen, Wachstumsgradtage, Trockenperioden und letzter Frost aus dem Archiv — kein Agrar-Modul.',
    answer: 'buscosun zeigt Landwirten, Winzern und Obstbauern die Hagelprodukte von MeteoSchweiz (Korngröße MESHS, Wahrscheinlichkeit POH) und die Hagelzellen des DWD, die Bodentrockenheit aus ICON-D2 als Index in Oberboden und Wurzelzone, das Regenradar mit Ankunftszeit und aus dem Wetterarchiv Wachstumsgradtage, Hitzewellen, Trockenperioden und die frostfreie Periode je Jahr. Ein Agrar-Modul mit Spritzfenstern oder Ertragsmodellen gibt es nicht.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Der <strong>Hagel-Layer</strong> hält zwei Quellen bewusst getrennt: Für die Schweiz die Radarprodukte von MeteoSchweiz — MESHS als maximal erwartete Korngröße in Millimetern (Stufen ab 2 cm Blüten und Lack, 3 cm Karosserie, 4 cm Dach, ab 5 cm Großhagel) und POH als Hagelwahrscheinlichkeit von 0 bis 1 — im 5-Minuten-Takt, 1 km Gitter, in der Saison vom 1. April bis 30. September. Außerhalb sagt die Karte „außerhalb der Hagelsaison", nie „kein Hagel". Für Deutschland zeichnet der Layer die Zellen des DWD-Produkts KONRAD3D mit Hagelkennung, Hagelfläche, Großhagelfläche und Hagel-Echotop. Österreich hat kein offenes Hagelprodukt; die Lücke steht auf der Karte.') +
        p('Die <strong>Bodentrockenheit</strong> im Brandradar zeigt den Bodenfeuchte-Index SMI aus ICON-D2 (0 = Welkepunkt, 1 = Feldkapazität) für den Oberboden bis 9 cm und die Wurzelzone bis 81 cm, 2,2 km Gitter, stündlich bis 24 Stunden voraus, dazu den Anteil der Fläche am Welkepunkt. Daneben der Feuerwetter-Treiber „relative Feuchte in 2 m" — ein Treiber, kein Index. Beides sind Modellwerte: Es gibt kein flächendeckendes Bodenfeuchte-Messnetz.') +
        p('Das <strong>Wetterarchiv</strong> rechnet aus Stationstageswerten Wachstumsgradtage (Basis 10 °C, kumuliert je Jahr), Heizgradtage (Basis 15 °C), Hitzewellen (mindestens drei Tage mit Tmax ≥ 28 °C), Trockenperioden (mindestens zehn Tage unter 1 mm) und die frostfreie Periode vom letzten Frühjahrs- bis zum ersten Herbstfrost — mit mittlerem Datum und Schwankung des letzten Frosts über die Jahre. Alles steht unter „Für Garten, Heizung und Feld", dazu CSV- und PNG-Export und der Vergleich zweier Orte. Regenradar, Blitzkarte, Böen und die wörtlich zitierten amtlichen Warnungen ergänzen den Alltag.') },
      { h2: 'So nutzt du buscosun in der Landwirtschaft', html: ol([
        `Bei Gewitterlage die ${a('/wetterkarte/hagel', 'Hagelkarte')} (CH: MESHS/POH, DE: KONRAD-Zellen) mit den ${a('/wetterkarte/zellbahnen', 'Zellbahnen')} und der ${a('/wetterkarte/blitze', 'Blitzkarte')}; Hintergrund ${a('/wissen/hagel-meshs-poh/', 'MESHS und POH')}.`,
        `Für Dürre und Beregnung die ${a('/waldbrand/trockenheit', 'Bodentrockenheit')} in Oberboden und Wurzelzone, dazu ${a('/wissen/trockenperioden/', 'Trockenperioden')} im Archiv.`,
        `Im ${a('/wetterarchiv', 'Wetterarchiv')} den Standort wählen: Wachstumsgradtage, frostfreie Periode und mittleres Datum des letzten Frosts — ${a('/wissen/wachstumsgradtage-heizgradtage/', 'so werden sie gerechnet')}.`,
        `Für Heu und Ernte das ${a('/regenradar', 'Regenradar')} (Ankunftszeit in Minuten).`,
        `Für Wind bei Ausbringung die ${a('/wetterkarte/wind', 'Windkarte')} und ${a('/wetterkarte/boeen', 'Böenkarte')}; amtliche Lage wörtlich unter ${a('/warnungen', 'Warnungen')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Kein Agrar-Modul: keine Spritzfenster-Empfehlung, keine Abdrift-Berechnung, keine Ertrags-, Reife- oder Bewässerungsmodelle, keine Schaderreger-Prognose. Windkarte und Böen sind Wetter, keine Anwendungsfreigabe.',
        'Keine Hagel-Vorhersage: MESHS, POH und KONRAD sind Radar-Nowcasts der laufenden Lage, keine Tage voraus. Das Gewitterpotenzial (ICON-D2) reicht 12 Stunden, sagt aber nichts über Hagel.',
        'Keine Frostwarnung als Alarm: Der Punktforecast zeigt Tmin, das Archiv die Statistik — ' + NO_PUSH,
        'Bodenfeuchte ist ein Modellindex aus ICON-D2, keine Messung; Wasser, Fels und Eis bleiben leer. Ein Feld unter Folie oder mit Beregnung weicht ab.',
        'Für Österreich gibt es weder ein offenes Hagelprodukt noch amtliche Warnflächen im Layer. ' + NO_WARNING,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Hagel: MeteoSchweiz (CC BY 4.0) für die Schweiz, DWD KONRAD3D für Deutschland, für Österreich keine Quelle. Bodentrockenheit und relative Feuchte: ICON-D2 des DWD für DE, AT und CH. Archiv-Indizes: Meteostat-Stationstageswerte (DWD-Tageswerte als Standardquelle) und ERA5 (Open-Meteo Archive, bis 1940) für Lücken, modellgefüllte Anteile ausgewiesen. Regenradar: RADOLAN-RV (DE, 2 h), INCA (AT, 3 h), MeteoSchweiz-Radar (CH, Analyse). Blitze: Wettersatellit MTG (EUMETSAT, über den DWD). Amtliche Warnungen als Flächen für DE, AT und CH.') },
    ],
    faqs: [
      { q: 'Zeigt buscosun Hagel für Österreich?', a: 'Nein. Es gibt kein offenes Hagelprodukt von GeoSphere; die Karte weist die Lücke aus, statt Nachbarwerte zu übertragen.' },
      { q: 'Wie werden Wachstumsgradtage berechnet?', a: 'Als Summe von max(0, Tagesmittel − 10 °C) über das Jahr aus Stationstageswerten; Heizgradtage analog mit Basis 15 °C.' },
      { q: 'Gibt es ein Spritzfenster?', a: 'Nein. buscosun zeigt Wind, Böen, Regen und Feuchte, gibt aber keine Anwendungsempfehlung. Die Freigabe bleibt bei Fachberatung und Vorschrift.' },
      { q: 'Ist die Bodenfeuchte gemessen?', a: 'Nein, sie ist der Modellindex SMI aus ICON-D2 (0 Welkepunkt, 1 Feldkapazität) für 0–9 cm und 0–81 cm. Ein Messnetz gibt es nicht.' },
    ],
    related: ['/wetterkarte/hagel', '/waldbrand/trockenheit', '/wetterarchiv', '/wissen/wachstumsgradtage-heizgradtage/', '/wissen/trockenperioden/', '/wissen/kenntage-hitzetage-frosttage/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: methodik.mjs Brandradar (FIRMS VIIRS 375 m, GWIS-Notbetrieb, 39 %
  // Dauerquellen, 462 Standorte, Bestätigung nur mit EFFIS/EMS/amtlicher Warnung,
  // MoWaS/NINA/Alertswiss nur verlinkt, 618 Paare, dNBR), src/fire/FireLayerCard.tsx
  // („keine Einsatzmeldung", 2,2 ha je deutschem Waldbrand), brandradarMeta.ts
  // (SMI, relhum), routes.ts (GWIS/ECMWF 8 km, +9 Tage, DWD/BAFU, AT ohne Stufe),
  // radar/konrad3d.ts, capAlerts.ts / warnField.ts (Zitatregel), NULL_BACKEND.
  // ---------------------------------------------------------------------------
  {
    slug: 'feuerwehr-katastrophenschutz',
    title: 'Für Feuerwehr und Katastrophenschutz',
    h1: 'buscosun für Feuerwehr, THW und Katastrophenschutz: Lagebild, kein Einsatzsystem',
    description: 'Waldbrandgefahr als EU-Index, Satelliten-Hotspots (unbestätigt ist der Normalfall), Trockenheit, Zellbahnen und Warnungen wörtlich — kein Einsatzsystem.',
    answer: 'buscosun liefert ehrenamtlichen und hauptamtlichen Einsatzkräften ein Wetter- und Brandlagebild: den europäischen Fire Weather Index als Fläche über DACH, Satellitendetektionen von NASA FIRMS mit Ortsfest-Filter, Bodentrockenheit und Luftfeuchte aus ICON-D2, für Deutschland die amtlichen KONRAD3D-Gewitterzellen sowie Böen und die amtlichen Warnungen im Wortlaut. Es ist kein Einsatzsystem: keine Alarmierung, keine Einsatzmeldungen, MoWaS nur verlinkt, Hotspots unbestätigt.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Das <strong>Brandradar</strong> zeigt den Fire Weather Index des Copernicus-Dienstes GWIS (ECMWF, 8 km) als durchgehende Fläche über Deutschland, Österreich und die Schweiz bis neun Tage voraus, mit Sub-Ansichten FWI, Perzentil-Einordnung („wie außergewöhnlich ist heute hier"), DC, ISI und FFMC. Zur Einordnung stehen die nationalen Skalen von DWD (fünf Stufen) und BAFU nebeneinander, nie umgerechnet; Österreich hat keine offene amtliche Stufe, und die Karte sagt das. Bodentrockenheit (SMI in 0–9 cm und 0–81 cm) und relative Feuchte in 2 m aus ICON-D2 sind Treiber, keine Indizes.') +
        p('<strong>Aktive Brände</strong> kommen aus den Wärmedetektionen von NASA FIRMS (VIIRS, 375 m) über 24 Stunden oder 7 Tage; fällt FIRMS aus, springt GWIS ohne Strahlungsleistung ein und die Karte zeigt „Notbetrieb". Ein Klassifikator markiert ortsfeste Dauerquellen grau — rund 39 Prozent aller DACH-Detektionen liegen auf Stahlwerken, Raffinerien und Fackeln; 462 solcher Standorte sind bekannt. Ein Brand heißt <strong>bestätigt</strong> nur mit EFFIS-Kartierung, Copernicus-EMS-Aktivierung oder amtlicher Warnung im selben Satz; „plausibel" bei mehreren Überflügen, sonst „unbestätigt" — der Normalfall, kein Versagen. Flächen tragen ihre Art (kartiert, „bis N ha" aus dem Raster, geschätzt mit Intervall), Tendenz und Verschiebung kommen aus dem FRP-Verlauf zwischen Überflügen; Sentinel-2-Bilder vorher/nachher und dNBR-Brandnarben mit 10 m ergänzen das Dossier.') +
        p('Für Unwetterlagen: die amtlichen <strong>KONRAD3D-Zellbahnen</strong> des DWD mit Zugbahn, Unsicherheitstrichter und Ankunftszeit (DE, 5 Minuten), Gewitterpotenzial und Blitzprognose (ICON-D2, 12 h), die Böenkarte bis +24 h, das Regenradar mit Zellverfolgung und die <strong>amtlichen Warnungen</strong> als Flächen, deren Text im Popup wörtlich steht — Überschrift, Beschreibung, Verhaltenshinweis unverändert, nie zusammengefasst oder verschärft.') },
      { h2: 'So nutzt du buscosun im Katastrophenschutz', html: ol([
        `Lagebild Waldbrand: ${a('/waldbrand/gefahrenindex', 'Gefahrenindex')} mit Perzentil-Einordnung, ${a('/waldbrand/trockenheit', 'Bodentrockenheit')}, ${a('/wissen/fire-weather-index/', 'FWI erklärt')} und ${a('/wissen/waldbrandwarnstufen-de-at-ch/', 'die Warnstufen in DE, AT und CH')}.`,
        `Detektionen prüfen: ${a('/waldbrand/aktive-braende', 'Aktive Brände')} — Punkt ist die Pixelmitte, grau ist ortsfest, ${a('/wissen/thermalanomalien-firms/', 'so entstehen Fehlalarme aus Industrie')}; Bestätigung nur mit Quelle.`,
        `Unwetterlage: ${a('/wetterkarte/zellbahnen', 'Zellbahnen')} mit Ankunftszeit, ${a('/wetterkarte/boeen', 'Böenkarte')}, ${a('/regenradar', 'Regenradar')}.`,
        `Amtliche Lage im Wortlaut: ${a('/warnungen', 'Warnungen')}; die amtlichen Meldewege (NINA/MoWaS, Alertswiss, Landes-Einsatzübersichten) sind im Brandradar verlinkt.`,
        `Rechenregeln: ${a('/methodik/brandradar-detektion-und-brandnarben/', 'Brandradar: Detektion, Bestätigung und Brandnarben')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        '<strong>Kein Einsatzsystem und keine Alarmierung.</strong> buscosun ersetzt weder Leitstelle noch Funk noch Einsatzleitsoftware und ist rechtlich nicht für behördliche oder sicherheitskritische Entscheidungen gebaut.',
        '<strong>MoWaS/NINA werden nur verlinkt, nicht ausgewertet</strong> (Lizenz). Auch Alertswiss und die Landes-Einsatzübersichten sind reine Links.',
        '<strong>Hotspots sind unbestätigt</strong>, bis EFFIS, Copernicus EMS oder eine amtliche Warnung im selben Satz stehen. Ein Punkt ist eine Satellitenmessung, keine Einsatzmeldung; kleine Bodenfeuer unter der Pixelgröße bleiben unsichtbar — „keine Hotspots" heißt nicht „keine Brände".',
        'Keine Brandursache (keine Quelle liefert sie), kein Frontverlauf, keine Ausbreitungsprognose; die Verschiebung ist nur die Wanderung des Strahlungsschwerpunkts zwischen Überflügen.',
        'Zellbahnen Deutschland-fokussiert; Blitzkarte nur für die letzten rund fünf Minuten; Österreich ohne offene Waldbrandstufe. ' + NO_WARNING,
        NO_PUSH + ' Kein Konto, keine API, keine Verfügbarkeitszusage.',
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Gefahrenindex: Copernicus GWIS/ECMWF (8 km) für DE, AT, CH. Nationale Skalen: DWD (Deutschland) und BAFU (Schweiz); für Österreich keine offene amtliche Stufe. Detektionen: NASA FIRMS (VIIRS 375 m) mit GWIS-Notbetrieb; Kartierung Copernicus EFFIS; Aktivierungen Copernicus EMS; Satellitenbilder Sentinel-2 und Landsat. Bodentrockenheit und Feuchte: ICON-D2 (DWD). Amtliche Warnungen: DWD (CAP) für Deutschland, MeteoSchweiz über MeteoAlarm für die Schweiz; für Österreich nennt das Panel GeoSphere Austria, und GeoSphere-Warntexte im Brandradar sind Kontext, nie Brandbestätigung. Behördenlinks: NINA/MoWaS (DE), Einsatzübersichten Oberösterreich und Burgenland (AT), Alertswiss (CH).') },
    ],
    faqs: [
      { q: 'Kann buscosun mich alarmieren?', a: 'Nein. Es gibt keinen Server, keine Push-Nachricht und keine Anbindung an Leitstellen oder MoWaS. buscosun ist ein Lagebild bei geöffneter App.' },
      { q: 'Ist ein Hotspot ein bestätigter Brand?', a: 'Nein. Ein Hotspot ist eine Satellitendetektion. Bestätigt heißt ein Brand nur mit EFFIS-Kartierung, Copernicus-EMS-Aktivierung oder amtlicher Warnung im selben Satz; unbestätigt ist der Normalfall.' },
      { q: 'Wertet buscosun MoWaS-Warnungen aus?', a: 'Nein, sie werden aus Lizenzgründen nur verlinkt. Wetterwarnungen des DWD und von MeteoSchweiz erscheinen als Flächen mit wörtlichem Text.' },
      { q: 'Warum fehlt für Österreich eine Waldbrandstufe?', a: 'Weil es keine offene amtliche Landesstufe gibt. buscosun zeigt den EU-Index auch über Österreich, überträgt aber keine deutsche oder Schweizer Skala.' },
    ],
    related: ['/waldbrand/gefahrenindex', '/waldbrand/aktive-braende', '/methodik/brandradar-detektion-und-brandnarben/', '/wetterkarte/zellbahnen', '/warnungen', '/funktionen/waldbrandgefahr/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: src/pointForecast/foehnDetector.ts (Südsektor 135–225°, ≳ 5 m/s, Böigkeit, trockene Luft; nur Alpenraum, nördlich
  // von 49,2° N Score 0), src/route/weatherAggregate.ts + WeatherSummary.tsx (Föhn entlang der Tour),
  // AtmosphereDeck.tsx. Föhn-Ansicht mit Index und Isentropen: zurückgezogen 01.11.2026. Keine Gesundheitsaussagen (Regel).
  // ---------------------------------------------------------------------------
  {
    slug: 'wetterfuehlige',
    title: 'Für Wetterfühlige',
    updated: '2027-01-01',
    h1: 'buscosun für Wetterfühlige und Föhn-Geplagte: Wind, Temperatur und Föhn erklärt, ohne Gesundheitsaussagen',
    description: 'Wind in der Höhe, Böen, Temperatur und Feuchte je Stunde, dazu Föhn verständlich erklärt — kein Föhn-Index, kein Biowetter, keine Gesundheitsaussagen.',
    answer: 'buscosun zeigt Wetterfühligen die Größen, an denen sich eine Föhnlage ablesen lässt: Wind in der Höhe auf der Windkarte und im Vertikalschnitt, Böen im Tal, Temperatur und Feuchte je Stunde. Einen Föhn-Index oder eine Aussage „heute Föhn" für deinen Ort gibt es nicht; nur die Tourenplanung kennzeichnet Föhnverdacht entlang einer Strecke. Was das Wetter mit dem Körper macht, sagt buscosun nicht: Es gibt kein Biowetter und keine Gesundheitsaussage.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Die <strong>Windkarte</strong> mit Umschaltung auf 850 und 700 hPa zeigt großräumig, ob Südwind gegen die Alpen weht, die <strong>Böenkarte</strong> bis +24 h die Böen im Tal, und der Punktforecast nennt Temperatur, Feuchte und Wind stündlich. Steigt die Temperatur bei fallender Feuchte und auffrischendem Südwind, passt das zum typischen Bild einer Föhnlage. Diese Einschätzung triffst du selbst; buscosun gibt für einen Ort kein Urteil dazu aus.') +
        p('Der <strong>Vertikalschnitt</strong> der Atmosphäre-Ansicht zeigt den Wind über dem Gelände entlang einer Linie, die buscosun für deinen Ort legt oder die du selbst auf die Karte setzt. Läuft sie quer über den Alpenkamm, siehst du, wie stark es in der Höhe weht und wie der Wind sich mit der Zeit ändert. Das Absinken der Luft im Lee zeigt er nicht, und eine Föhnstärke rechnet er nicht aus.') +
        p('In der <strong>Tourenplanung</strong> erscheint ein Föhn-Hinweis mit Kilometerspanne, wenn Streckenabschnitte Föhnverdacht melden. Das ist eine transparente Heuristik aus Windrichtung (Südsektor), Windstärke, Böigkeit und trockener Luft, nur für den Alpenraum, und keine amtliche Aussage. Die Wissensseiten erklären <a href="/wissen/foehn/">Föhn</a> und <a href="/wissen/temperaturinversion/">Inversion</a> allgemeinverständlich.') },
      { h2: 'So nutzt du buscosun bei Wetterfühligkeit', html: ol([
        `Prüfe auf der ${a('/wetterkarte/wind', 'Windkarte')} in 850 hPa den Südwind über den Alpen und auf der ${a('/wetterkarte/boeen', 'Böenkarte')} die Böen im Tal.`,
        `Lies für deinen Ort — etwa ${a('/wetter/innsbruck/', 'Innsbruck')}, ${a('/wetter/chur/', 'Chur')}, ${a('/wetter/garmisch-partenkirchen/', 'Garmisch')} oder ${a('/wetter/muenchen/', 'München')} — Temperatur, Feuchte und Wind je Stunde.`,
        `Öffne im ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} deinen Ort oder einen der beliebten Schnitte, etwa Innsbruck, um den Wind über dem Kamm zu sehen.`,
        `Fahre im Zeit-Schieber voraus, um zu sehen, wann der Höhenwind dreht.`,
        `Hintergrund: ${a('/wissen/foehn/', 'Föhn')}, ${a('/wissen/temperaturinversion/', 'Temperaturinversion')} und ${a('/wissen/biowetter/', 'warum buscosun kein Biowetter zeigt')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Kein Biowetter, kein Gesundheitsindex, keine Aussage über Kopfschmerz, Kreislauf oder Schlaf. buscosun zeigt die Wetterlage; wie sie sich auf dich auswirkt, weißt du selbst — oder fragst medizinischen Rat.',
        'Kein Föhn-Index und keine Aussage „heute Föhn" für einen Ort und keine Dauerprognose der Föhnlage. Der Föhnverdacht der Tourenplanung gilt nur entlang einer hochgeladenen Strecke.',
        'Keine Luv-Lee-Druckdifferenz als Anzeige. Nordföhn und Föhn außerhalb der Alpen sind nicht abgebildet.',
        'Die Modelle glätten Föhntäler wie das Wipptal oder das Rheintal; der Beginn des Durchbruchs im Tal kann Stunden abweichen.',
        'Keine amtliche Föhn-Warnung und keine Föhn-Statistik („wie oft im Jahr"); das Archiv kennt Wind, aber keinen Föhn-Marker.',
        NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Wind und Böen kommen für Deutschland, Österreich und die Schweiz aus ICON-D2 (DWD, 2,2 km), ebenso die Druckflächen der Windkarte, die Werte je Höhe im Vertikalschnitt aus dem Höhen-Cube mit den ICON-D2-Modellflächen. Der Punktforecast nutzt die nächsten Messstationen (DWD, TAWES, SMN). Der Föhnverdacht der Tourenplanung ist auf Alpen-Südföhn ausgelegt, also Nordtirol, Vorarlberg, Ostschweiz und das Bayerische Oberland. Amtliche Warnungen, etwa Sturmwarnungen bei Föhnsturm, erscheinen als Flächen für Deutschland, Österreich und die Schweiz.') },
    ],
    faqs: [
      { q: 'Sagt buscosun, ob ich heute Föhn-Kopfschmerzen bekomme?', a: 'Nein. buscosun macht keine Gesundheitsaussagen und hat kein Biowetter.' },
      { q: 'Zeigt buscosun, ob heute Föhn ist?', a: 'Nicht als Urteil für einen Ort. Du siehst Wind in der Höhe, Böen, Temperatur und Feuchte und kannst daraus selbst schließen. Nur die Tourenplanung kennzeichnet Föhnverdacht, und zwar entlang einer hochgeladenen Strecke.' },
      { q: 'Woran erkennt die Tourenplanung Föhnverdacht?', a: 'An einer Heuristik aus Wind aus dem Südsektor, kräftigem und böigem Wind und trockener Luft, nur im Alpenraum. Sie ist ein Hinweis, keine amtliche Aussage.' },
      { q: 'Gilt das auch für Nordföhn im Tessin?', a: 'Nein. Die Heuristik ist auf Alpen-Südföhn ausgelegt; Nordföhn auf der Alpensüdseite bildet sie nicht ab.' },
    ],
    related: ['/wissen/foehn/', '/wissen/temperaturinversion/', '/wissen/biowetter/', '/atmosphaere/querschnitt', '/wetterkarte/wind', '/wetter/innsbruck/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: src/sources/dwdPollen.ts (8 Arten Hasel, Erle, Esche, Birke, Gräser,
  // Roggen, Beifuß, Ambrosia; Skala 0–6 mit Halbstufen; heute/morgen/übermorgen;
  // ~11 Regionen; Veröffentlichung ~11 Uhr; DE only), src/sources/openMeteoPollen.ts
  // (CAMS via Open-Meteo, Erle, Birke, Gräser, Beifuß, Ambrosia, Olive; Körner/m³
  // auf 0–6 gemappt, „gängige Richtwerte, keine medizinische Aussage", NUR Opt-in),
  // PointForecastPanel.tsx (DE-only, Opt-in-Schalter). Keine Gesundheitsaussagen.
  // ---------------------------------------------------------------------------
  {
    slug: 'allergiker',
    title: 'Für Allergiker',
    h1: 'buscosun für Pollenallergiker: DWD-Pollenflug für Deutschland, ehrliche Lücke für Österreich und die Schweiz',
    description: 'Pollenflug-Index des DWD für Deutschland; für Österreich und die Schweiz nur eine ausdrücklich zugeschaltete CAMS-Schätzung — dazu Wind und Regen als Kontext.',
    answer: 'buscosun zeigt Pollenallergikern in Deutschland den amtlichen Pollenflug-Gefahrenindex des DWD für acht Arten — Hasel, Erle, Esche, Birke, Gräser, Roggen, Beifuß, Ambrosia — auf der Skala 0 bis 6 für heute, morgen und übermorgen. Für Österreich und die Schweiz gibt es keinen offenen amtlichen Feed; dort bietet buscosun nur auf ausdrücklichen Wunsch eine Schätzung aus dem Copernicus-Dienst CAMS und sagt das im Panel. Gesundheitsratschläge gibt es keine.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Im <strong>Punktforecast-Panel</strong> der Wetterkarte erscheint für deutsche Orte der <strong>Pollenflug-Gefahrenindex des DWD</strong>: täglich gegen 11 Uhr veröffentlicht, für rund elf Vorhersageregionen und acht Arten — Hasel, Erle, Esche, Birke, Gräser, Roggen, Beifuß und Ambrosia — mit je einem Wert für heute, morgen und übermorgen auf der Skala 0 bis 6, inklusive Halbstufen wie „1–2" für Grenztage. Die Farben und Bezeichnungen sind die des DWD; buscosun rechnet nichts um und fügt nichts hinzu. Die Daten sind frei (CC BY 4.0) und gelten je Region, nicht je Straße.') +
        p('Für <strong>Österreich und die Schweiz</strong> gibt es keinen vergleichbaren offenen Datensatz: GeoSphere führt Pollen intern, MeteoSchweiz nur im Abonnement. Statt deutsche Werte über die Grenze zu übertragen, zeigt buscosun die Lücke — und bietet als ausdrücklich zuzuschaltende Option Konzentrationen aus dem Copernicus-Dienst CAMS über Open-Meteo (Erle, Birke, Gräser, Beifuß, Ambrosia, Olive in Körnern je Kubikmeter), die auf dieselbe 0-bis-6-Anzeige abgebildet werden. Die Schwellen dafür sind gängige Richtwerte, keine medizinische Aussage, und der Schalter ist nie voreingestellt: Erst dein Opt-in löst den Abruf aus.') +
        p('Als Kontext zeigt die Wetterkarte, was den Pollenflug am Tag steuert: die <strong>Windkarte</strong> mit Richtung und Stärke, das <strong>Regenradar</strong> mit der Ankunftszeit des nächsten Schauers am Standort und der Punktforecast mit Feuchte und Temperatur stündlich. Der UV-Tagespeak des DWD ergänzt das Panel — ebenfalls nur für Deutschland, für AT und CH als Klarhimmel-Schätzung gekennzeichnet.') },
      { h2: 'So nutzt du buscosun als Allergiker', html: ol([
        `Öffne die ${a('/wetterkarte', 'Wetterkarte')}, suche deinen Ort — etwa ${a('/wetter/berlin/', 'Berlin')}, ${a('/wetter/koeln/', 'Köln')} oder ${a('/wetter/stuttgart/', 'Stuttgart')} — und öffne das Punktforecast-Panel; der DWD-Pollenflug steht in der Übersicht.`,
        `Lies die acht Arten für heute, morgen und übermorgen; die Skala ist die des DWD (0 keine Belastung bis 6).`,
        `In Österreich oder der Schweiz — etwa ${a('/wetter/wien/', 'Wien')} oder ${a('/wetter/zuerich/', 'Zürich')} — zeigt das Panel die Lücke; die CAMS-Schätzung erscheint nur, wenn du sie ausdrücklich einschaltest.`,
        `Prüfe die ${a('/wetterkarte/wind', 'Windkarte')} und das ${a('/regenradar', 'Regenradar')}: Regen wäscht aus, trockener Wind trägt weit.`,
        `Warum buscosun kein Biowetter zeigt: ${a('/wissen/biowetter/', 'Biowetter')}; wie der Punktforecast entsteht: ${a('/methodik/punktvorhersage-quellenmix/', 'Quellenmix')}.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Keine Gesundheitsaussagen: keine Symptomprognose, keine Medikamenten- oder Verhaltensempfehlung, kein Biowetter. Der Index ist der des DWD; was er für dich bedeutet, klärst du mit ärztlichem Rat.',
        'Kein amtlicher Pollenflug für Österreich und die Schweiz — nur die CAMS-Schätzung per Opt-in, deren Schwellen Richtwerte sind. Die Anzeige sagt das.',
        'Der DWD-Index gilt je Vorhersageregion (rund elf in Deutschland), nicht je Ort; buscosun ordnet deinen Ort der Region zu.',
        'Kein Pollen-Tagebuch, keine persönliche Belastungskurve, keine Standort-Messung (kein Pollenfallen-Netz in der App).',
        'Der Opt-in für AT/CH sendet eine Anfrage an Open-Meteo — das ist der einzige Fall, in dem Pollen-Daten von einem nicht-amtlichen Dienst kommen, und er ist nie voreingestellt. ' + NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Deutschland: DWD-Pollenflug-Gefahrenindex (opendata.dwd.de, CC BY 4.0, täglich gegen 11 Uhr, acht Arten, drei Tage, rund elf Regionen) und DWD-UV-Tagespeak. Österreich und Schweiz: kein offener amtlicher Feed; auf Wunsch Copernicus CAMS über Open-Meteo (sechs Arten als Konzentration, Opt-in, nie Standard), UV als Klarhimmel-Schätzung. Wind, Regen und Feuchte kommen für alle drei Länder aus ICON-D2, den Landesradaren (RADOLAN-RV, INCA, MeteoSchweiz) und den Messstationen (DWD, TAWES, SMN). buscosun sagt die Asymmetrie im Panel, statt sie zu kaschieren.') },
    ],
    faqs: [
      { q: 'Welche Pollenarten zeigt buscosun?', a: 'In Deutschland die acht Arten des DWD-Index: Hasel, Erle, Esche, Birke, Gräser, Roggen, Beifuß, Ambrosia — für heute, morgen und übermorgen auf der Skala 0 bis 6.' },
      { q: 'Gibt es Pollenflug für Österreich und die Schweiz?', a: 'Keinen amtlichen. Auf ausdrücklichen Wunsch zeigt buscosun eine CAMS-Schätzung (Erle, Birke, Gräser, Beifuß, Ambrosia, Olive) mit Richtwert-Schwellen — nie voreingestellt.' },
      { q: 'Gibt buscosun Tipps gegen Heuschnupfen?', a: 'Nein. buscosun macht keine Gesundheitsaussagen und kein Biowetter; es zeigt den amtlichen Index und das Wetter, das ihn steuert.' },
      { q: 'Wie aktuell ist der DWD-Pollenflug?', a: 'Der DWD veröffentlicht ihn täglich gegen 11 Uhr für den Tag, den Folgetag und den übernächsten Tag; buscosun holt die Datei beim Öffnen des Panels.' },
    ],
    related: ['/wetterkarte', '/wissen/biowetter/', '/methodik/punktvorhersage-quellenmix/', '/wetterkarte/wind', '/regenradar', '/fuer/wetterfuehlige/'],
  },
  // ---------------------------------------------------------------------------
  // Belege: src/sources/iconD2Snow.ts (Schneedecke h_snow, Neuschnee snow_gsp +
  // snow_con via SWE→cm, Step 0 = 0), src/scalar/snowLine.ts (T50 ≈ +1 °C +
  // Ortskorrektur, Lapse 0,0065), methodik.mjs (Niederschlagsart aus DEM +
  // Schneefallgrenze mit Übergangsband, Tal/Grat-Nowcast, Bewegungsarten ohne
  // Skitour), src/avalanche.ts (≥ 1 000 m), radar/radarModel (B1 Phasen als
  // Heuristik), history Kenntage (Frost/Eis).
  // ---------------------------------------------------------------------------
  {
    slug: 'wintersport',
    title: 'Für Wintersport',
    h1: 'buscosun für Skitour, Piste, Langlauf und Winterdienst: Neuschnee, Schneefallgrenze, Tal und Grat',
    description: 'Schneedecke und Neuschnee aus ICON-D2, Schneefallgrenze als Linie im Gelände, Regen oder Schnee im Radar — kein Lawinenlagebericht, keine Pistendaten.',
    answer: 'buscosun zeigt Wintersportlern die Schneedecke und den Neuschnee aus ICON-D2 als Fläche, die Schneefallgrenze als Linie im Gelände, im Regenradar die Niederschlagsart aus Geländehöhe und Schneefallgrenze mit getrenntem Tal- und Gratwert und die höhenkorrigierte Temperatur je Bildpunkt. Für die Lawinenlage verlinkt es ab 1 000 m den amtlichen Lagebericht. Pistenstatus, Liftbetrieb und gemessene Schneehöhen der Skigebiete gibt es nicht.',
    jsonLdType: 'WebPage',
    sections: [
      { h2: 'Was du hier bekommst', html:
        p('Die <strong>Schneekarte</strong> zeigt die Schneemenge aus ICON-D2 (DWD, 2,2 km) in zwei Modi: „Schneedecke" ist die aktuelle Schneehöhe des Modells (Feld h_snow, in cm), „Neuschnee" die seit Laufbeginn akkumulierte Schneefallsumme (snow_gsp plus snow_con), aus dem Wasseräquivalent mit der Modell-Schneedichte in Zentimeter umgerechnet — die Summe wächst mit dem Horizont, Stunde 0 ist strukturell null. Beides sind Modellwerte, keine Messung an einer Station.') +
        p('Die <strong>Schneefallgrenze</strong> ist eine Linie im Gelände: Aus dem je Bildpunkt höhenkorrigierten Temperaturfeld (Lapse-Rate 6,5 K/km gegen das 30-m-Geländemodell) wird die Null-Linie von T_korr − T50 gezogen, wobei T50 ein physikalischer Anker um +1 °C plus eine gelernte Ortskorrektur ist. Im <strong>Regenradar</strong> leitet buscosun die Niederschlagsart (Regen, Schnee, Graupel, Hagel) aus Geländehöhe gegen die regionale Schneefallgrenze mit weichem Übergangsband ab — ausdrücklich eine Heuristik, denn Radar misst Reflektivität, keine Phase — und trennt im Alpenraum Tal und Grat: Der Gratwert ist eine Hochrechnung über die Lapse-Rate und so gekennzeichnet. Der Layer „Radarsicht" zeigt, wo Gebirge das Radar abschattet.') +
        p('Die <strong>Temperaturkarte</strong> zeigt die Kälte am Grat statt der Modellglättung, die Böenkarte die Verfrachtung bis +24 h, der Vertikalschnitt den Wind über dem Grat. Ab 1 000 m Ortshöhe verlinkt der Punktforecast den amtlichen <strong>Lawinenlagebericht</strong> (SLF, lawinen.report, Lawinenwarndienst Bayern, EAWS). Das Wetterarchiv nennt Frost- und Eistage je Jahr.') },
      { h2: 'So nutzt du buscosun im Wintersport', html: ol([
        `Öffne die ${a('/wetterkarte/schnee', 'Schneekarte')}, wähle Schneedecke oder Neuschnee und fahre den Zeit-Schieber durch die nächsten Stunden.`,
        `Lege die ${a('/wetterkarte/schneegrenze', 'Schneefallgrenze')} darüber und prüfe die ${a('/wetterkarte/temperatur', 'Temperaturkarte')} am Grat — ${a('/wissen/schneefallgrenze/', 'so entsteht die Linie')}.`,
        `Vor der Abfahrt ins Tal das ${a('/regenradar', 'Regenradar')}: Regen oder Schnee, Tal und Grat getrennt, plus ${a('/wissen/regenradar-radolan-inca-rzc/', 'was die drei Landesradare unterscheiden')}.`,
        `Für Skitouren im Punktforecast der Karte den Lawinen-Link (ab 1 000 m) öffnen und die ${a('/wetterkarte/boeen', 'Böenkarte')} für Verfrachtung prüfen; Tourdatei in die ${a('/tourenplanung', 'Tourenplanung')} laden (Bewegungsart Bergwandern).`,
        `Wind am Grat? ${a('/atmosphaere/querschnitt', 'Vertikalschnitt')} mit einer Linie quer über den Kamm. Zum Nebelmeer: ${a('/wissen/temperaturinversion/', 'Temperaturinversion')}, eine eigene Anzeige dafür gibt es nicht.`,
      ]) },
      { h2: 'Was buscosun hier nicht kann', html: ul([
        'Kein Lawinenlagebericht: buscosun modelliert keine Lawinengefahr und verlinkt ab 1 000 m die amtliche Quelle; die Bulletins sind saisonal.',
        'Keine Pisten-, Lift- oder Loipendaten, keine gemessenen Schneehöhen der Skigebiete, keine Schneequalität — Schneedecke und Neuschnee sind ICON-D2-Modellwerte.',
        'Keine eigene Bewegungsart für Skitour oder Langlauf in der Tourenplanung (die acht Arten reichen von Wandern bis E-Bike); Bergwandern ist die nächstliegende Näherung, ohne Aufstiegs-Fell-Faktor.',
        'Die Niederschlagsart im Radar ist eine Ableitung aus Höhe und Schneefallgrenze, keine Messung der Phase; Graupel und Hagel sind Heuristiken.',
        'Kein Glätte- oder Streumodell für den Winterdienst; Schneefallgrenze im Tourenergebnis nur für AT und CH, amtliche Warnungen nur für DE. ' + NO_WARNING,
        NO_PUSH,
      ]) },
      { h2: 'Datenquellen und Länder', html:
        p('Schneekarte, Schneefallgrenze und Temperatur rechnen für DE, AT und CH auf ICON-D2 (DWD, 2,2 km) mit dem Terrarium-Geländemodell (rund 30 m). Das Regenradar nutzt RADOLAN-RV in Deutschland (25 Frames im 5-Minuten-Takt bis 2 h), INCA in Österreich (12 Frames im 15-Minuten-Takt bis 3 h) und das MeteoSchweiz-Radar als Analyse; die Schweiz liefert keine Nowcast-Frames. Lawinen: SLF (CH), lawinen.report (AT), Lawinenwarndienst Bayern (DE), dazu EAWS. Der Punktforecast nutzt für AT/CH zusätzlich C-LAEF für die Schneefallgrenze. Amtliche Warnflächen gibt es für DE und CH.') },
    ],
    faqs: [
      { q: 'Ist die Schneehöhe gemessen?', a: 'Nein. Die Schneekarte zeigt Modellwerte aus ICON-D2 (Schneedecke h_snow, Neuschnee aus snow_gsp und snow_con). Stationsmessungen der Skigebiete gibt es nicht.' },
      { q: 'Zeigt buscosun die Lawinenwarnstufe?', a: 'Nein, sie wird nicht modelliert. Ab 1 000 m Ortshöhe verlinkt der Punktforecast SLF, lawinen.report oder den Lawinenwarndienst Bayern sowie EAWS.' },
      { q: 'Woher weiß das Regenradar, ob Schnee fällt?', a: 'Aus der Geländehöhe gegen eine regionale Schneefallgrenze mit Übergangsband — eine Ableitung, keine Radarmessung der Phase. Tal und Grat werden getrennt ausgewiesen.' },
      { q: 'Gibt es eine Bewegungsart Skitour?', a: 'Nein. Die Tourenplanung kennt acht Arten von Wandern bis E-Bike; für Skitouren ist Bergwandern die Näherung, ohne eigenen Aufstiegsfaktor.' },
    ],
    related: ['/wetterkarte/schnee', '/wetterkarte/schneegrenze', '/wissen/schneefallgrenze/', '/regenradar', '/methodik/hoehenkorrektur/', '/fuer/bergsport/'],
  },
];

/** /fuer/<slug>/ — nutzt den Artikel-Renderer der Methodik unverändert (gleiche Seitenform). */
export function renderAudiencePage(page, updated) {
  // E10: eigene OG-Karte je Zielgruppe, solange sie existiert (sonst die Bereichs-Karte).
  return renderArticlePage(page, { hub: { path: '/fuer/', name: 'Für wen' }, updated, ogImage: ogImageOr(`fuer-${page.slug}`, undefined) });
}

/** /fuer/-Hub: CollectionPage + BreadcrumbList, Karten je Zielgruppe — nach dem Muster von renderMethodikHub. */
export function renderAudienceHub(pages, updated) {
  const canonicalPath = '/fuer/';
  const description = 'Gleitschirm, Bergsport, Rad und E-Bike, Segeln, Drohne, Bau und Kran, Landwirtschaft, Events und Hochzeit, Foto und Astronomie, Feuerwehr, Wetterfühlige, Allergiker, Wintersport — was buscosun je Anwendung kann und was nicht.';
  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Für wen', url: SITE.url + canonicalPath, description, inLanguage: 'de-DE', ...(updated ? { dateModified: updated } : {}) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Start', item: SITE.url + '/' },
      { '@type': 'ListItem', position: 2, name: 'Für wen', item: SITE.url + canonicalPath },
    ] },
  ];
  const head = headBlock({
    title: `buscosun für …: Wetter nach Anwendung | ${SITE.name}`,
    description, canonicalPath, locale: 'de-DE', ogImage: ogImageOr('fuer', DEFAULT_OG_IMAGE), jsonLd,
  });
  const cards = pages.map((pg) => `<a href="/fuer/${pg.slug}/" class="card"><strong>${escapeHtml(pg.title)}</strong><span>${escapeHtml(pg.description)}</span></a>`).join('\n      ');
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
      <nav class="bc" aria-label="Brotkrumen"><a href="/">Start</a> › Für wen</nav>
      <h1>buscosun für …: Wetter nach Anwendung</h1>
      <p class="lead">Dieselben Daten, aber nicht dieselbe Frage: Ein Gleitschirmflieger braucht den Höhenwind, ein Kranführer die Böe auf Arbeitshöhe, ein Winzer den Hagel und die Bodenfeuchte, ein Hochzeitspaar den Plan B. Diese Seiten sagen je Anwendung, was buscosun konkret tut, wie man es nutzt — und was es ausdrücklich nicht kann: kein Briefing, keine Alarmierung, keine amtliche Warnung, keine Gesundheitsaussage. Die Länderunterschiede zwischen Deutschland, Österreich und der Schweiz stehen dabei, statt kaschiert zu werden.</p>
      <div class="cards">
      ${cards}
      </div>
      <section><h2>Verwandt</h2><div class="links"><a href="/funktionen/">Funktionen</a><a href="/methodik/">Methodik</a><a href="/wissen/">Wetterwissen</a><a href="/glossar/">Glossar</a><a href="/ueber/">Über buscosun</a><a href="/ohne-tracker/">Ohne Tracker</a></div></section>
      <footer>
        ${escapeHtml(SITE.name)} — ${escapeHtml(SITE.tagline)}. Datenbasis: Deutscher Wetterdienst (DWD, GeoNutzV) · GeoSphere Austria · MeteoSwiss. Keine Tracker, keine Werbung.
        <a href="/ueber/">Über buscosun</a> · <a href="/methodik/">Methodik</a> · <a href="/lizenzen/">Quellen &amp; Lizenzen</a> · <a href="/impressum/">Impressum</a> · <a href="/datenschutz/">Datenschutz</a>
      </footer>
    </main>
  </body>
</html>
`;
}
