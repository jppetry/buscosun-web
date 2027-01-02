# Sternennacht, Stufe 1: Wolkenprüfung – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Messen, wie oft „klar“ in der Nacht stimmt, bevor eine Oberfläche gebaut wird.

**Architecture:** Die Regel „freier Himmel“ entsteht als reines Modul, das später auch Seite und Nachtdatei benutzen. Ein Skript zieht aus jedem Archivtag nur Wolken und Messwerte der dunklen Stunden heraus (fortsetzbar), ein zweiter Modus zählt aus.

**Tech Stack:** TypeScript, Node `--experimental-strip-types`, vorhandene Leser in `scripts/fusionfit/lib/archiveAdapter.mjs`.

**Spec:** `docs/superpowers/specs/2027-01-02-sternennacht-design.md`, Abschnitt „Erst die Wolken prüfen“. Der Plan für die Seite (Stufe 2) folgt nach dem Ergebnis.

## Global Constraints

- Freier Himmel = (1 − tief) × (1 − mittel) × (1 − 0,55 × hoch); klar ab 0,55; Lücken ab 0,3.
- Dunkel = Sonne tiefer als 12° unter dem Horizont. Gemessen klar = höchstens 3 von 8 Achteln (37,5 %).
- Grenze: „klar“ für die nächste Nacht stimmt in mindestens 8 von 10 Stunden. Nächte unter 6 von 10 werden nicht gezeigt.
- Fehlende Werte zählen nie als klar.
- Archiv nur lesen. Nichts pushen.

## Review Focus

- Vorhersagewert ohne eine der drei Schichten: kein Ergebnis, nicht „klar“.
- Dieselbe Zeit in zwei Stufen: die feinere gilt, nur einmal gezählt.
- Messwert aus dem Archivtag selbst darf nicht vor dem Vorhersagezeitpunkt liegen.
- Einige wenige Stationen mit vielen Stunden dürfen das Ergebnis nicht tragen: auch je Land und je Station auswerten.
- Selbstmessende Stationen übersehen dünne Schleierwolken: getrennt ausweisen, nicht verstecken.

### Task 1: Regel „freier Himmel“

**Files:** Create `src/stars/snClear.ts`, `scripts/verify-stars.ts`; Modify `package.json` (`verify:stars`)

**Interfaces:** Produces `clearShare(low, mid, high, veil = 0.55): number | null` (Eingabe Prozent, Ausgabe 0..1), `skyWord(share): 'klar' | 'lücken' | 'dicht' | null`, `nightAhead(slotMs, validMs, lon): number` (0 = laufende Nacht, 1 = nächste Nacht, Nacht = Mittag bis Mittag Ortszeit).

- [ ] Test: `clearShare(0,0,0) === 1`, `clearShare(0,0,100) ≈ 0.45`, `clearShare(50,50,0) === 0.25`, `clearShare(null,0,0) === null`, `skyWord(0.55) === 'klar'`, `skyWord(0.3) === 'lücken'`, `skyWord(0.29) === 'dicht'`, `skyWord(null) === null`; `nightAhead`: Slot 23:14 UTC, gültig 01:00 UTC → 0, gültig 18:00 UTC am Folgetag → 1.
- [ ] `npm run verify:stars` schlägt fehl (Modul fehlt), umsetzen, läuft durch, Commit.

### Task 2: Auslesen

**Files:** Create `scripts/stars/cloud-check.mjs`

**Interfaces:** Consumes Task 1, `readArchiveSlot`. Produces je Tag `<out>/<tag>.json.gz` mit `{ slotMs, fc: [id, validMs, lo, mi, hi, tot, sLo, sMi, sHi, sTot][], ob: [id, ms, n][], pts }`, nur DE/AT/CH, nur dunkle Stunden.

- [ ] `--extract --out=<dir> [--days=a,b]`, vorhandene Tage überspringen, erst temporär schreiben, dann umbenennen. Zwei Tage laufen lassen und von Hand gegen das Archiv prüfen, dann alle.

### Task 3: Auszählen und Bericht

**Files:** Modify `scripts/stars/cloud-check.mjs`; Create `audit/sternennacht-wolken.md`

- [ ] `--score`: je Nacht 0 bis 6 Trefferquote von „klar“, verpasste klare Stunden, Grundhäufigkeit klarer Stunden, Cube gegen Station, Schleierwert 0 bis 1, Schwelle 0,4 bis 0,8, je Land und Streuung je Station.
- [ ] Bericht schreiben, Entscheidung nach den Grenzen oben, Commit.
