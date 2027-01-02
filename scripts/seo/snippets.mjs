/**
 * Search result texts of the explainer and tool pages, written by hand: the title names what people search for, the
 * description says what the page answers. Before, the title was "<word> — einfach erklärt" and the description the first
 * 152 characters of the answer, cut off with "…" on 37 pages. `kurz` is the line under a card link.
 * Limits (checked by verify-seo): title ≤ 60, description 80–158 characters. Every statement is covered by the page.
 */
export const EXPLAINER_SNIPPETS = {
  foehn: {
    title: 'Föhn in den Alpen: Entstehung, Anzeichen, typische Täler',
    description: 'Warum wird es bei Föhn so warm? Mit Rechenbeispiel, Schaubild, den typischen Anzeichen und den Tälern, in denen Föhn besonders oft weht.',
    kurz: 'Warum es am Alpenrand plötzlich mild und klar wird',
  },
  temperaturinversion: {
    title: 'Temperaturinversion: Warum es oben wärmer ist als unten',
    description: 'Unten grau und kalt, oben Sonne: wie eine Inversion entsteht, welche Arten es gibt und was sie mit Hochnebel, Smog und Kaltluftseen zu tun hat.',
    kurz: 'Wenn es auf dem Berg wärmer ist als im Tal',
  },
  'nebel-hochnebel-nebelobergrenze': {
    title: 'Nebelobergrenze: Ab welcher Höhe scheint die Sonne?',
    description: 'Der Unterschied zwischen Nebel und Hochnebel, wie beides entsteht und wie du mit der Nebelobergrenze den Weg in die Sonne findest.',
    kurz: 'Ab welcher Höhe man aus dem Grau herauskommt',
  },
  thermik: {
    title: 'Thermik einfach erklärt: So entstehen Aufwinde',
    description: 'Wie die Sonne warme Luft aufsteigen lässt, wovon die Stärke der Thermik abhängt und was Segelflug und Gleitschirm darüber wissen sollten.',
    kurz: 'Warum warme Luft aufsteigt und Flieger trägt',
  },
  schneefallgrenze: {
    title: 'Schneefallgrenze: Ab welcher Höhe schneit es?',
    description: 'Warum die Schneefallgrenze unter der Nullgradgrenze liegt, was sie verschiebt und weshalb es in engen Tälern oft tiefer schneit als daneben.',
    kurz: 'Ab welcher Höhe aus Regen Schnee wird',
  },
  'gewitter-unwetter': {
    title: 'Wie entsteht ein Gewitter? Zutaten und Gefahren',
    description: 'Feuchte, Hebung und labile Luft: was ein Gewitter braucht, woraus Blitz, Hagel, Starkregen und Sturmböen entstehen und wer amtlich warnt.',
    kurz: 'Was ein Gewitter braucht und was es gefährlich macht',
  },
  biowetter: {
    title: 'Biowetter: Wie das Wetter den Körper beeinflusst',
    description: 'Kopfschmerz bei Wetterwechsel, Kreislauf bei Schwüle: welche Wetterreize genannt werden, was davon belegt ist und was offen bleibt.',
    kurz: 'Was Wetterwechsel mit dem Befinden zu tun haben',
  },
  'hoehenkorrektur-lapse-rate': {
    title: 'Temperatur und Höhe: Wie viel Grad pro 100 Meter?',
    description: 'Im Mittel wird es je 100 Meter um etwa 0,65 °C kälter. Warum das so ist, wann es nicht stimmt und wie eine Vorhersage damit umgeht.',
    kurz: 'Wie viel kälter es je 100 Meter wird',
  },
  'modellvergleich-unsicherheit': {
    title: 'Wettermodelle im Vergleich: Welcher Vorhersage trauen?',
    description: 'Warum ICON-D2, MOSMIX und ICON-EU verschiedene Werte liefern und was ihre Streuung über die Sicherheit einer Vorhersage verrät.',
    kurz: 'Warum Vorhersagen voneinander abweichen',
  },
  'windboeen-sturm': {
    title: 'Ab wann ist es Sturm? Böen und Beaufort-Skala erklärt',
    description: 'Sturm beginnt bei Windstärke 8, rund 62 km/h. Die Beaufort-Skala als Einordnung und warum Böen mehr zählen als der mittlere Wind.',
    kurz: 'Ab welcher Windstärke es Sturm heißt',
  },
  'fire-weather-index': {
    title: 'Fire Weather Index (FWI): Bedeutung und sechs Klassen',
    description: 'Was der Feuerwetterindex aus Temperatur, Feuchte, Wind und Regen berechnet und was die sechs Klassen von gering bis extrem bedeuten.',
    kurz: 'Wie aus Wetterwerten ein Feuerindex wird',
  },
  'waldbrandwarnstufen-de-at-ch': {
    title: 'Waldbrandstufen 1 bis 5: Bedeutung in DE, AT und CH',
    description: 'Was die Waldbrandgefahrenstufen bedeuten und wer sie festlegt: DWD und Länder in Deutschland, Bund und Kantone in der Schweiz, Bezirke in Österreich.',
    kurz: 'Was die Stufen bedeuten und wer sie festlegt',
  },
  'thermalanomalien-firms': {
    title: 'NASA FIRMS: Was ein Hotspot auf der Feuerkarte bedeutet',
    description: 'Ein Hotspot ist noch kein Brand: wie Satelliten Hitze erkennen, warum Stahlwerke und Raffinerien mit auf der Karte stehen und wie man beides trennt.',
    kurz: 'Warum ein Satelliten-Hotspot noch kein Brand ist',
  },
  'goldene-blaue-stunde': {
    title: 'Goldene Stunde und blaue Stunde: Wann und wie lange?',
    description: 'Bei welchem Sonnenstand das Licht golden oder tiefblau wird, wie lange beides dauert und was Wolken und Dunst daraus machen.',
    kurz: 'Wann das Licht am schönsten ist',
  },
  'lichtverschmutzung-bortle': {
    title: 'Bortle-Skala: Wie dunkel ist der Himmel bei dir?',
    description: 'Die neun Bortle-Klassen von der Milchstraße mit Schattenwurf bis zum Stadthimmel und wo es in Deutschland, Österreich und der Schweiz noch dunkel ist.',
    kurz: 'Neun Klassen vom Stadthimmel bis zur Milchstraße',
  },
  klimastreifen: {
    title: 'Klimastreifen: Was die Warming Stripes zeigen',
    description: 'Ein Farbstreifen pro Jahr, blau für kälter, rot für wärmer: wie die Klimastreifen entstehen, was man abliest und was sie nicht zeigen.',
    kurz: 'Ein Farbstreifen für jedes Jahr',
  },
  'kenntage-hitzetage-frosttage': {
    title: 'Hitzetag, Sommertag, Tropennacht, Frosttag: Definition',
    description: 'Ab 25 °C Sommertag, ab 30 °C Hitzetag, nachts nicht unter 20 °C Tropennacht: alle fünf Kenntage mit Schwellen und ihrer Bedeutung fürs Klima.',
    kurz: 'Ab wann ein Tag als Hitze- oder Frosttag zählt',
  },
  'wachstumsgradtage-heizgradtage': {
    title: 'Wachstumsgradtage und Heizgradtage einfach berechnet',
    description: 'Wie Wärmesummen funktionieren: Wachstumsgradtage für Pflanzen, Heizgradtage für den Heizbedarf, jeweils mit Basistemperatur und Rechenweg.',
    kurz: 'Wärmesummen für Garten und Heizung',
  },
  trockenperioden: {
    title: 'Ab wann ist es eine Dürre? Trockenheit erklärt',
    description: 'Zehn Tage ohne Regen sind noch keine Dürre. Der Unterschied zwischen trockenem Wetter, trockenem Boden und niedrigen Flüssen.',
    kurz: 'Wann aus trockenen Tagen eine Dürre wird',
  },
  talwind: {
    title: 'Talwind und Bergwind: Warum der Wind im Gebirge dreht',
    description: 'Tagsüber weht es das Tal hinauf, nachts hinunter: wie der tägliche Windwechsel entsteht und was er für Bergsport und Gleitschirm bedeutet.',
    kurz: 'Der tägliche Windwechsel im Gebirge',
  },
  'skew-t': {
    title: 'Skew-T-Diagramm lesen: LCL, CAPE und CIN erklärt',
    description: 'So liest du das Vertikalprofil der Atmosphäre: Aufbau des Diagramms, Wolkenbasis, Gewitterenergie und die übrigen Kennwerte Schritt für Schritt.',
    kurz: 'Das Höhenprofil der Luft Schritt für Schritt lesen',
  },
  'gewitterzellen-konrad': {
    title: 'KONRAD3D: Wie der DWD Gewitterzellen verfolgt',
    description: 'Alle fünf Minuten erkennt KONRAD3D Gewitterzellen im Radar: was Umriss, Zugbahn und Trichter bedeuten und wie unsicher die Ankunftszeit ist.',
    kurz: 'Wie der DWD die Zugbahn von Gewittern berechnet',
  },
  'hagel-meshs-poh': {
    title: 'Hagel im Radar: Was MESHS und POH bedeuten',
    description: 'Wie das Radar Hagel erkennt, was Korngröße (MESHS) und Hagelwahrscheinlichkeit (POH) aussagen und ab welcher Größe welche Schäden typisch sind.',
    kurz: 'Wie das Radar Hagel und Korngröße schätzt',
  },
  'regenradar-radolan-inca-rzc': {
    title: 'Wie genau ist das Regenradar? RADOLAN, INCA und rzc',
    description: 'Deutschland, Österreich und die Schweiz messen Regen mit eigenen Radarprodukten: Takt, Reichweite und warum die Vorhersage nach zwei Stunden endet.',
    kurz: 'Woher das Radarbild kommt und wie weit es trägt',
  },
  'windgrenzwerte-arbeit-drohne': {
    title: 'Ab welchem Wind darf Drohne oder Kran nicht mehr?',
    description: 'Warum die Böe in Arbeitshöhe zählt und nicht der Wind am Boden, was die EU-Regeln sagen und wo der verbindliche Grenzwert wirklich steht.',
    kurz: 'Wo der verbindliche Windgrenzwert steht',
  },
  'seegang-wellenhoehe': {
    title: 'Wellenhöhe und Seegang: Was 2 Meter Welle bedeutet',
    description: 'Signifikante Wellenhöhe, Windsee, Dünung und Periode verständlich erklärt: warum einzelne Wellen fast doppelt so hoch werden wie angesagt.',
    kurz: 'Was die angesagte Wellenhöhe wirklich bedeutet',
  },
  seewetterbericht: {
    title: 'Seewetterbericht lesen: Seegebiete, Begriffe, Warnungen',
    description: 'Wie der Seewetterbericht des DWD aufgebaut ist, wo Deutsche Bucht und Westliche Ostsee liegen und was strichweise, zeitweise und drehend heißt.',
    kurz: 'Seegebiete und Begriffe des amtlichen Berichts',
  },
};

export const TOOL_SNIPPETS = {
  wetterkarte: {
    title: 'Interaktive Wetterkarte: Wind, Regen, Temperatur, Wolken',
    description: 'Was die Wetterkarte für Deutschland, Österreich und die Schweiz zeigt: Ebenen, Quellen und Bedienung. Kostenlos, ohne Konto, ohne Tracker.',
    kurz: 'Wind, Regen, Temperatur, Wolken und Blitze auf einer Karte',
  },
  waldbrandgefahr: {
    title: 'Brandradar: Waldbrandgefahr und Satellitendaten lesen',
    description: 'Feuerwetterindex, aktive Brände aus Satellitendaten und Trockenheit: was das Brandradar zeigt, was die Stufen heißen und wo seine Grenzen liegen.',
    kurz: 'Feuerwetterindex, Satellitendetektionen und Trockenheit',
  },
  atmosphaere: {
    title: 'Vertikalschnitt: Wind und Wolken vom Tal bis zum Gipfel',
    description: 'Das Wetter von der Seite: Wind, Temperatur und Wolken über dem Gelände, Böen am Boden. So liest du den Vertikalschnitt, kein amtliches Flugwetter.',
    kurz: 'Das Wetter von der Seite, vom Tal bis über die Gipfel',
  },
  tourenplanung: {
    title: 'Tourenplanung mit Wetter: GPX hochladen, Regen sehen',
    description: 'Route als GPX, TCX, FIT oder KML hochladen und sehen, wo unterwegs Regen, Wind oder Kälte warten. Mit Ankunftszeiten und Akku-Schätzung fürs E-Bike.',
    kurz: 'Wetter zur Ankunftszeit an jedem Abschnitt der Route',
  },
  nowcast: {
    title: 'Wann regnet es? Regenvorhersage für 6 Stunden',
    description: 'Radar für die ersten zwei Stunden, danach das Modell: wie der Nowcast Beginn und Ende von Schauern berechnet und wie weit man ihm trauen kann.',
    kurz: 'Beginn und Ende von Schauern aus Radar und Modell',
  },
  globus: {
    title: '3D-Wetterglobus: Wind und Temperatur der ganzen Erde',
    description: 'Ein drehbarer Globus mit Wind, Temperatur, Feuchte und Luftdruck in vier Höhen, aus dem jeweils neuesten Lauf des Weltmodells GFS.',
    kurz: 'Wind und Temperatur der ganzen Erde zum Drehen',
  },
  historie: {
    title: 'Wetter früher: Rekorde, Trends und Klimastreifen je Ort',
    description: 'Wie warm war es früher? Die Wetterhistorie ordnet einen Tag gegen Normal und Rekord ein und zeigt Trends, Kenntage und Klimastreifen für deinen Ort.',
    kurz: 'Rekorde, Trends und Klimastreifen für deinen Ort',
  },
  seewetter: {
    title: 'Seewetter für Nord- und Ostsee: Anleitung und Quellen',
    description: 'Seegang mit Windsee und Dünung, Wind und Böen an den Spots und der Wasserstand an den Pegeln: was das Seewetter zeigt und woher die Werte kommen.',
    kurz: 'Seegang, Wind und Wasserstand an der Küste',
  },
  gletscher: {
    title: 'Gletscher-Monitor: So liest du Fläche, Länge und Schmelze',
    description: 'Inventarflächen, Messreihen, Satellitenszenen und Schmelzindex für rund 2 100 Gletscher: was jede Zahl bedeutet und woher sie stammt.',
    kurz: 'Zahlen und Satellitenbilder zu rund 2 100 Gletschern',
  },
  autobahnwetter: {
    title: 'Autobahnwetter: Fahrbahntemperatur und Glätte ablesen',
    description: 'Was die Glättemeldeanlagen an deutschen Autobahnen messen: Fahrbahntemperatur, Zustand und Wasserfilm alle 15 Minuten, mit Grenzen der Messung.',
    kurz: 'Was die Messstellen an der Autobahn melden',
  },
};

/** Uses, methodology, about pages and weather events by path: `h1` replaces the long heading of the article. */
export const ARTICLE_SNIPPETS = {
  '/fuer/gleitschirmflieger/': { title: 'Gleitschirm-Wetter: Höhenwind, Böen und Wolken', h1: 'Wetter für Gleitschirm und Drachen', kurz: 'Höhenwind, Böen und Wolken vor dem Start', description: 'Wie stark weht es in der Höhe, wie böig am Boden? Höhenwind, Böen und Wolken fürs Gleitschirmfliegen, mit Anleitung und Grenzen. Kein Flugwetter-Briefing.' },
  '/fuer/bergsport/': { title: 'Bergwetter für Wanderung, Hochtour, Klettersteig', h1: 'Bergwetter zur Ankunftszeit am Grat', kurz: 'Das Wetter dann, wenn du oben bist', description: 'Wie ist das Wetter, wenn du am Gipfel ankommst? Wetter je Kilometer deiner Tour, Temperatur am Grat und Gewitterneigung. Ohne eigenen Lawinenbericht.' },
  '/fuer/radsport/': { title: 'Radwetter: Gegenwind und Regen auf deiner Strecke', h1: 'Radwetter: Gegenwind, Regen und Pässe', kurz: 'Gegenwind und Regen auf deiner Strecke', description: 'GPX hochladen und sehen, wo Gegenwind, Regen oder Kälte am Pass warten. Wetter je Kilometer zur Ankunftszeit, für Rennrad, Gravel und Mountainbike.' },
  '/fuer/e-bike/': { title: 'E-Bike-Reichweite: Reicht der Akku für die Tour?', h1: 'E-Bike: Reicht der Akku für deine Tour?', kurz: 'Akku, Steigung und Wind zusammen gerechnet', description: 'Reicht der Akku bei dieser Steigung und diesem Wind? Die Tourenplanung schätzt den Ladestand entlang deiner Route. So geht es, und das sind die Grenzen.' },
  '/fuer/segler/': { title: 'Segelwetter: Wind und Böen für See und Küste', h1: 'Wind und Wetter für Segeln, Surfen und Kiten', kurz: 'Wind, Böen und Gewitter auf See und Meer', description: 'Wind, Böen und heranziehende Gewitter für Bodensee, Alpenseen und Küste: welche Ansicht hilft und was fehlt. Ersetzt keine Sturmwarnleuchten.' },
  '/fuer/drohnenpiloten/': { title: 'Drohnenwetter: Böen und Wind in der Höhe', h1: 'Drohnenwetter: Böen und Wind in der Höhe', kurz: 'Böen heute, Wind je Höhe, bester Flugtag', description: 'Wie windig ist es am Boden und in 100 m Höhe? Böen bis morgen, Wind je Höhe und der beste Tag zum Fliegen. Maßgeblich bleibt der Grenzwert des Herstellers.' },
  '/fuer/bau-und-kran/': { title: 'Wetter für Baustelle und Kran: Böen, Regen, Frost', h1: 'Wetter für Baustelle, Kran und Dach', kurz: 'Böen, Regenfenster und Frost am Standort', description: 'Böen bis morgen, Wind je Höhe, trockene Stunden und Frost für Kran, Gerüst und Dach. Ersetzt weder das Windmessgerät noch die Prüfung deines Grenzwerts.' },
  '/fuer/landwirtschaft/': { title: 'Agrarwetter: Hagel, Bodenfeuchte und Frost', h1: 'Wetter für Acker, Weinberg und Obstbau', kurz: 'Hagel, Bodenfeuchte, Wärmesummen und Frost', description: 'Hagel im Radar, Bodenfeuchte in zwei Tiefen, Wachstumsgradtage und der letzte Frost: was Landwirte, Winzer und Obstbauern auf buscosun finden und was nicht.' },
  '/fuer/feuerwehr-katastrophenschutz/': { title: 'Wetterlage für Feuerwehr und Katastrophenschutz', h1: 'Wetterlage für Feuerwehr und Katastrophenschutz', kurz: 'Lagebild aus Satellit, Radar und Warnungen', description: 'Feuerwetter, Wärmepunkte vom Satelliten, Trockenheit, Gewitterzellen und amtliche Warnungen im Wortlaut. Ein Lagebild zur Ergänzung, kein Einsatzsystem.' },
  '/fuer/wetterfuehlige/': { title: 'Wetterfühlig: Föhn, Wind und Temperatursprünge', h1: 'Föhn, Wind und Temperatursprünge für Wetterfühlige', kurz: 'Föhn, Wind und Temperatursprünge erkennen', description: 'Kommt ein Wetterwechsel? Wind, Temperatur und Feuchte je Stunde und Föhn verständlich erklärt. Ohne Föhn-Index, Biowetter oder Aussagen zur Gesundheit.' },
  '/fuer/allergiker/': { title: 'Pollenflug heute: Was buscosun Allergikern zeigt', h1: 'Pollenflug in Deutschland, Österreich, Schweiz', kurz: 'Pollenflug, Wind und Regen', description: 'Pollenflug des Deutschen Wetterdienstes für Deutschland, eine Schätzung für Österreich und die Schweiz, dazu Wind und Regen. So liest du die Angaben.' },
  '/fuer/wintersport/': { title: 'Wintersport-Wetter: Neuschnee und Schneegrenze', h1: 'Wintersport-Wetter: Neuschnee und Schneegrenze', kurz: 'Neuschnee, Schneegrenze, Tal und Grat', description: 'Wie viel Neuschnee kommt, und wo wird er zu Regen? Schneedecke, Schneefallgrenze und Wetter am Grat. Ohne Pistendaten und ohne eigenen Lawinenbericht.' },

  '/methodik/seewetter-quellen/': { title: 'Seewetter: Quellen und Rechenweg', h1: 'Woher die Seewetter-Werte kommen', kurz: 'Seegang, Wind, Wasserstand und Bericht', description: 'Seegang aus dem DWD-Küstenmodell, Wind aus buscosun Fusion, Wasserstand vom BSH, Bericht im Wortlaut: Quellen, Takt, Abdeckung und Grenzen des Seewetters.' },
  '/methodik/gletscher-daten/': { title: 'Gletscher-Monitor: Daten und Grenzen', h1: 'Woher die Gletscherzahlen kommen', kurz: 'Inventare, Messreihen und Satellitenbilder', description: 'Inventare, Messreihen, Sentinel-2 und Schmelzindex: Herkunft jeder Zahl im Gletscher-Monitor, die vorab festgelegten Abnahmen und ihre Ergebnisse.' },
  '/methodik/autobahnwetter-pruefregeln/': { title: 'Autobahnwetter: Prüfregeln und Grenzen', h1: 'Wie buscosun Glättemeldeanlagen prüft', kurz: 'Wann ein Messwert verworfen wird', description: 'Nach welchen Regeln das Autobahnwetter Messwerte von Glättemeldeanlagen verwirft, woher die Daten kommen und wo die Grenzen liegen.' },
  '/methodik/hoehenkorrektur/': { title: 'Höhenkorrektur: Temperatur auf echtes Gelände', h1: 'Wie die Temperatur aufs echte Gelände kommt', kurz: 'Warum es am Gipfel kälter ist als im Modell', description: 'Warum buscosun in den Alpen andere Temperaturen zeigt als das Wettermodell: 6,5 Grad je Kilometer, ein feines Geländemodell und die Grenzen der Korrektur.' },
  '/methodik/punktvorhersage-quellenmix/': { title: 'Punktvorhersage: So entsteht die Vorhersage', h1: 'So entsteht die Vorhersage für einen Ort', kurz: 'Stationen, Modelle und Radar gewichtet', description: 'Welche Stationen, Wettermodelle und Radare in die Vorhersage für einen Ort einfließen, wie sie gewichtet werden und wie die Unsicherheit entsteht.' },
  '/methodik/regenradar-nowcast/': { title: 'Regenradar: So entsteht der Blick nach vorn', h1: 'Wie das Regenradar die nächsten Stunden schätzt', kurz: 'Drei Landesradare, ein Bild', description: 'Radar aus Deutschland, Österreich und der Schweiz in einem Bild, Zellen mit Ankunftszeit, Regenwahrscheinlichkeit aus 15 Varianten und die Grenzen.' },
  '/methodik/tourenplanung-zeitmodell/': { title: 'Tourenplanung: Gehzeit und Wetter zur Ankunft', h1: 'Wie aus einer Route Ankunftszeiten werden', kurz: 'Gehzeit, Steigung, Wind und Pausen', description: 'Gehzeit nach DIN 33466, Steigung und Wind auf dem Rad, Pausen und Wetter je Abschnitt: das Rechenmodell der Tourenplanung und seine Grenzwerte.' },
  '/methodik/e-bike-reichweite/': { title: 'E-Bike-Reichweite: So rechnet das Akku-Modell', h1: 'So rechnet das Akku-Modell für E-Bikes', kurz: 'Steigung, Luftwiderstand, Unterstützung', description: 'Steigung, Roll- und Luftwiderstand, Unterstützungsstufe und Wirkungsgrad: wie die Tourenplanung den Ladestand entlang der Strecke schätzt und was fehlt.' },
  '/methodik/brandradar-detektion-und-brandnarben/': { title: 'Brandradar: Vom Satellitensignal zum Brand', h1: 'Wie aus Satellitensignalen Brände werden', kurz: 'Wärmepunkte, Bestätigung und Brandnarben', description: 'Wie das Brandradar Wärmepunkte bündelt, Anlagen aussortiert, Flächen schätzt und wann ein Brand mit EFFIS-Kartierung als bestätigt gilt.' },
  '/methodik/wettermodelle/': { title: 'Wettermodelle im Vergleich: ICON, IFS, GFS, INCA', h1: 'Welche Wettermodelle buscosun nutzt', kurz: 'Auflösung, Reichweite und Abdeckung', description: 'ICON-D2, AICON, C-LAEF, INCA, ICON-CH, IFS, GFS und MOSMIX: Auflösung, Reichweite, Abdeckung und Lizenz der Modelle, direkt aus dem Katalog der App.' },
  '/methodik/ortsseiten/': { title: 'Ortsseiten: Datenbasis und Grenzen', h1: 'Wie die Ortsseiten entstehen', kurz: 'Klimawerte, Gelände und Sonnenzeiten', description: 'Woher Klimawerte, Geländelage und Sonnenzeiten der Ortsseiten stammen, wie aus 1-km-Rastern Werte für einen Ort werden und was sie nicht sagen.' },

  '/ueber/': { title: 'Über buscosun: Wetter ohne Werbung und Tracker', h1: 'Was buscosun ist und was nicht', kurz: 'Was buscosun ist und was nicht', description: 'buscosun ist eine kostenlose Wetter-App für Deutschland, Österreich und die Schweiz: amtliche Quellen, ohne Konto, Werbung und Tracker, mit offenen Grenzen.' },
  '/ohne-tracker/': { title: 'Wetter-App ohne Tracker: So prüfst du es selbst', h1: 'Ohne Tracker, und wie Sie das nachprüfen', kurz: 'Keine Cookies, keine Analyse, nachprüfbar', description: 'Keine Cookies, keine Analyse, keine Werbung, eigene Schriften. Welche Server der Browser trotzdem kontaktiert und wie Sie das in zwei Minuten nachprüfen.' },
  '/faq/': { title: 'Häufige Fragen zu buscosun', h1: 'Häufige Fragen zu buscosun', kurz: 'Kurze Antworten zu Daten, Radar und Kosten', description: 'Woher kommen die Daten, was leisten Radar, Pollen, UV und Warnungen je Land, und was kostet buscosun? Kurze Antworten mit Verweis auf die Methodik.' },

  '/wetterlage/omega-lage-mitteleuropa/': { title: 'Omega-Lage: Warum das Wetter tagelang gleich bleibt', kurz: 'Ein Hoch blockiert die Strömung über Mitteleuropa.', description: 'Was eine Omega-Lage ist, warum sie in Mitteleuropa tagelang sonniges Wetter bringt und weshalb es an ihren Flanken immer wieder regnet.' },
  '/wetterlage/waldbrandsaison-2026-dach-zwischenbilanz/': { title: 'Waldbrandsaison 2026: Zwischenbilanz für DACH', h1: 'Waldbrandsaison 2026: die Zwischenbilanz', kurz: 'Fast doppelt so viele Ereignisse wie im Mittel der Vorjahre.', description: 'Bis 22. August 2026 zählt das Brandarchiv 4.686 Ereignisse in Deutschland, Österreich und der Schweiz. Was Satelliten zeigen und was die Zahlen nicht sagen.' },
};
