# Sternennacht: Stimmt „klar“ in der Nacht?

Stand 02.01.2027. Stufe 1 aus `docs/superpowers/specs/2027-01-02-sternennacht-design.md`. Plan: `docs/superpowers/plans/2027-01-02-sternennacht-1-wolken.md`.

## Ergebnis

**Die Grenze ist nicht eingehalten.** „Klar“ nach der Regel aus dem Entwurf (freier Himmel ab 0,55) stimmt für die nächste Nacht in 60,5 % der Stunden, verlangt sind 80 %. So geht die Seite nicht für alle an. Ab der zweiten Nacht liegt der Wert unter 60 %, diese Nächte dürften nach der Grenze gar nicht gezeigt werden.

Eine an Messungen geeichte **Chance auf klaren Himmel** hält dagegen, was sie sagt, für heute und die nächsten vier Nächte. Ob die Seite darauf umgestellt wird, entscheidet Jan.

## Grundlage

- 105 Archivtage vom 14.09. bis 29.12.2026 (07. und 08.12. fehlen), 219 Stationen mit gemessener Bewölkung, 643.356 Vergleiche in den Nächten 0 bis 6. Nur dunkle Stunden (Sonne tiefer als 12° unter dem Horizont).
- Nacht 0 ist die beim Archivstand (meist gegen 23:15 UTC) laufende Nacht, Nacht 1 die nächste.
- Gemessen klar: höchstens 3 von 8 Achteln. Die Werte 113 und 126 heißen „Himmel nicht erkennbar“ (1.128 von 1.139 zugeordneten Fällen sind im DWD-Stundensatz so gekennzeichnet) und zählen als nicht klar.
- Die Messwerte stimmen mit den amtlichen DWD-Stundendaten überein, ohne Zeitversatz. Der Auszug stimmt an zwei Tagen mit der Archivdatei überein (66.546 Vorhersagewerte, 5.088 Messwerte, 0 Abweichungen).

## Die Regel aus dem Entwurf

| Nacht | „klar“ stimmt | Spanne 90 % | klare Stunden verpasst |
|---|---|---|---|
| 0 | 69,8 % | 65–74 % | 43,1 % |
| 1 | 60,5 % | 56–65 % | 37,0 % |
| 2 | 56,7 % | 52–61 % | 42,6 % |
| 3 | 52,2 % | 47–57 % | 48,8 % |
| 4 | 49,0 % | 44–54 % | 50,8 % |
| 5 | 39,9 % | 33–47 % | 58,3 % |
| 6 | 33,0 % | 26–40 % | 66,0 % |

- War „klar“ angesagt (Nacht 1), war der Himmel in 20,8 % der Stunden ganz zu. Ursache vermutlich Nebel und Hochnebel, nicht einzeln nachgewiesen. Im Dezember stimmt „klar“ nur in 49,9 %.
- Kein Schleierwert (0 bis 1) und keine Schwelle (0,4 bis 0,8) erreicht 80 %, bestenfalls 71,4 %.
- Stationsvorhersage (MOSMIX) mit derselben Regel: 67,1 % statt 60,5 %, verpasst dafür 48,2 % statt 37,0 %. Sagt man gleich oft „klar“, sind beide fast gleich (61,0 gegen 60,5 %).
- Ganze Nacht: Waren für Nacht 1 mindestens 3 klare Stunden angesagt, gab es sie in 72 % der Fälle. In 12 % gab es keine einzige.

**Wie streng ist 80 %?** Misst eine Station klar, misst eine zweite im Abstand von 10 bis 20 km zur selben Stunde nur in 79 % ebenfalls klar (18 Paare, Höhenunterschied bis 150 m). Ein Teil der Fehler steckt also in örtlichen Unterschieden und in der Messung selbst.

## Geeichte Chance

Einfaches statistisches Verfahren (logistische Regression) aus Wolken in drei Höhen, Gesamtbedeckung, Abstand zum Taupunkt, Wind und Feuchte in der Höhe. Geprüft immer an Zehntagesblöcken, die das Verfahren nicht kannte. Nur aus dem Cube, damit Karte und Ort denselben Wert zeigen können.

Tatsächlich klar, wenn die angesagte Chance in der Stufe lag (in Klammern Spanne 90 %):

| Nacht | unter 30 % | 30 bis 70 % | ab 70 % | davon erfasste klare Stunden |
|---|---|---|---|---|
| 0 | 7 % | 48 % | 81 % (77–85) | 42 % |
| 1 | 8 % | 48 % | 76 % (72–80) | 34 % |
| 2 | 9 % | 47 % | 75 % (70–79) | 27 % |
| 3 | 10 % | 45 % | 76 % (71–79) | 17 % |
| 4 | 11 % | 46 % | 69 % (61–75) | 9 % |
| 5 | 13 % | 44 % | 61 % (51–77) | 3 % |

- Mit Stationsdaten wird es etwas besser (Nacht 1: 80 statt 76 %, erfasst 39 statt 34 %). Dann wären Karte und Ort aber nicht mehr gleich.
- Entscheidungsbäume bringen in den Nächten 0 bis 2 kaum mehr und sind ab Nacht 3 schlechter. Sie werden hier nicht gebraucht.
- Ab Nacht 5 trägt die Aussage nicht mehr.
- Im Dezember trifft die oberste Stufe nur in 66 % zu (Nacht 1, 1.752 Stunden).

## Grenzen

- Nur Herbst und Winter. Frühjahr und Sommer sind nicht gemessen.
- Fast nur Deutschland. Österreich hat 7 Stationen (Regel, Nacht 1: 75,6 %), die Schweiz praktisch keine Messwerte (16 Stunden).
- Meist messen Geräte, sie übersehen dünne hohe Wolken. Wo Menschen beobachten, stimmte „klar“ häufiger (67,6 gegen 59,3 %).
- Die Stufen 30 und 70 % wurden nach Sicht auf diese Daten gewählt. Vor dem Freischalten gehören sie an neuen Tagen nachgeprüft.

## Nachrechnen

`scripts/stars/cloud-check.mjs` (`--extract`, `--score`), `scripts/stars/cdc-cloud.py` für die DWD-Stundendaten. Skripte und volle Ausgaben des Verfahrensvergleichs: `audit/sternennacht-wolken/`.
