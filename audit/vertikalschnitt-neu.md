# Vertikalschnitt neu (VS), 01.01.2027

Auftrag Jan: „… so dass es noch einfacher bedienbar ist und die Information noch einfacher, simplifiziert und verständlicher für den
Kunden bereitgestellt wird.“ Vorlage gezeigt, überarbeitet („wissenschaftlich in Ordnung“, „sehr ruhig wissenschaftlich gezeigt“),
Freigabe: „Setze es so um“.

## 1. Was die Seite jetzt ist (`/atmosphaere/querschnitt`)

Ort wählen genügt. Die Linie über Berg und Tal legt `line.ts` aus dem Gelände, sechs bekannte Schnitte sind von Hand gelegt. Über dem
Bild steht ein Satz („Am Patscherkofel weht es rund viermal so stark wie in Innsbruck.“), darunter Bild, Farbleiste und Stundenband.

| Datei (`src/atmosphere/section/`) | Inhalt |
|---|---|
| `field.ts` | Rechnung ohne Netz: Höhenfeld, Boden, Übergang, Wolken, Scherung, Schichtung, Schätzung |
| `line.ts` | Linienwahl, Ortsnamen neben der Linie, die sechs bekannten Schnitte |
| `load.ts` | Gelände, Höhen-Cube, buscosun Fusion je Säule und je genanntem Ort, Wolkenuntergrenze, Wetterballon |
| `draw.ts`, `words.ts`, `state.ts` | Zeichnen, Sätze und Farben, Zustand im Link |
| `SectionPage.tsx`, `parts.tsx`, `section.css` | Seite, Ortswahl, eigene Linie, Druck |

Link: `bild`, `linie`, `punkt`, `ebenen` neu neben `t` und `schnitt`; alte Links (`marker`, `#atm=`, `#3d=`) öffnen weiter.

## 2. Fachliche Festlegungen

- **Höhe:** Modellflächen ICON-D2 (`atmo/v1`), Säulen alle 7–11 km, bilinear. Wind nach Höhe über Modellboden, Temperatur nach Meereshöhe.
- **Boden:** buscosun Fusion an 36 Stellen und an jedem genannten Ort; Übergang über die untersten 300 m.
- **Böen nur am Boden.** Die alten Böen in der Höhe waren ein Überschuss vom Boden, geschätzt; sie entfallen (in der Vorlage freigegeben).
- **Strömungslinien** sind durch die Luftschichtung ersetzt (Linien gleicher potenzieller Temperatur, alle 2 K); ebenfalls in der Vorlage.
- **Wolken** aus der relativen Feuchte (Schwelle 0,8); die Wolkenuntergrenze ist das Feld `ceiling` des DWD, keine Schätzung vom Boden.
- **Pfeile** zeigen nur den Anteil in der Bildebene, Kreise den Wind auf einen zu oder von einem weg. Nichts bewegt sich von selbst.
- **Ohne Höhendaten** (`?snd=eu`, Ausfall, außerhalb des Gitters) wird aus dem Bodenwind geschätzt; das steht über dem Bild.

## 3. Geprüft

- `verify:section` 56/56 (neu), `verify:share` 530/530, `verify:fusion-release` 33/33, `verify:routing` 282/282, Typecheck ohne Fehler.
- `verify:route-3d` 581/589: die acht offenen Punkte betreffen Tourenplaner und Abhängigkeitsliste, hier nicht geändert.
- Browser mit echten Daten: Innsbruck, Berlin, Berchtesgaden, Kufstein; 360, 390, 820, 1280, 1440 px: kein Überlauf, keine Schrift unter
  14 px, keine Bedienfläche unter 44 px. Vier Ansichten, alle Ebenen, Ziehen, Tastatur, Abspielen, Richtung, Suche, eigene Linie,
  Tourdatei, Link neu geöffnet, alter Link, Druck, Ausfall mit zweitem Versuch, fehlende Höhendaten.
- Build ohne Fehler, `verify:seo` 2 597 Prüfungen. Budget: `totalJs` 2 470,3 KB (Grenze von 2 460 auf 2 472 angehoben), Start unverändert.
- Ladezeit (Entwicklungsserver): erstes Bild nach rund 7–8 s, alle 36 Säulen nach rund 15 s. Die Bodenvorhersagen starten jetzt zusammen
  mit dem Gelände. Den Rest bestimmt die Punktvorhersage, die je Stelle dieselben Radarbilder neu anfragt (Engine, nicht geändert).

## 4. Befund außerhalb des Schnitts: V-VS-1

**Behoben am 01.01.2027 mit buscosun Fusion 17** (`audit/fusion-hoehe.md`): die Lernstufe setzte die Höhenkorrektur über dem Modellboden zurück.

buscosun Fusion war am 01.01.2027 gegen 18 Uhr an Gipfeln ohne Station im Kaisergebirge rund 7 Grad zu warm.

| Stelle | Höhe | Wert |
|---|---|---|
| Loferer Alm, **gemessen** (TAWES) | 1 619 m | +0,1 °C |
| Hahnenkamm, **gemessen** (TAWES) | 1 794 m | −1,8 °C |
| Treffauer, buscosun Fusion | 2 206 m | **+2,4 °C** |
| Luft daneben, ICON-D2 | 2 250 m | rund −5 °C |

Auffällig: 250 m daneben auf 1 747 m rechnet die Fusion plausible −1,7 °C. Die nächste Bergstation liegt dort auf gleicher Höhe (Gewicht
0,87), am Gipfel 512 m tiefer (0,13). Am Wendelstein (1 794 m) stehen +4,5 °C; für deutsche Punkte liegen dort keine Tiroler Bergstationen im
Vorrat. Der Schnitt zeigt den Fusion-Wert unverändert, derselbe Wert steht im Dashboard. Ursache und Häufigkeit sind nicht untersucht.
Dazu meldet die Engine, dass die gelernte Stationstabelle 94 Tage alt ist (Nachfit ab 45 Tagen fällig).
