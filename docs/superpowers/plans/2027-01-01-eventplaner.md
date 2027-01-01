# Eventplaner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Eventplaner unter `/eventplaner` mit eigener Kachel auf der Startseite: drei Angaben genügen, dann stehen Ablauf, Wetter, Aufgaben und Plan B.

**Architecture:** Neuer Ordner `src/event/`. Die Logik (Zeit, Programm, Wetterstufen, Urteile, Aufgaben, Link, Speicher) sind reine Module ohne Browser und werden von `scripts/verify-event.ts` geprüft. Darüber liegt ein nachgeladener Seitenteil `EvPage` mit Rahmen nach `src/road/ab/AbShell.tsx`. Daten kommen nur über vorhandene Wege: buscosun Fusion, Radar, Wetterarchiv, amtliche Warnungen.

**Tech Stack:** React 19, react-router 7.18, TypeScript 5.7, Vite 6, vorhandene Module. Keine neue Abhängigkeit.

**Spec:** `docs/superpowers/specs/2027-01-01-eventplaner-design.md`. Klickbarer Entwurf als Vorlage für Aussehen und Texte: https://claude.ai/artifact/QRDj2A5kbCiyirAKxZ3fdx (privat). Bei Widersprüchen gilt die Spec.

## Global Constraints

- Oberfläche deutsch, per Du, ruhig, keine Emojis. Kommentare und Commits englisch wie in `src/road/ab/`.
- Farben: Papier `#F5F1E8`, Karte `#FAF6EA`, Tinte `#2C2A26`, weich `#5C5447`, Linie `#E0D6BE`, Terrakotta `#A85E2E`. Schrift League Spartan. Leiste 62 px, Kopf 68 px, Umbrüche 1100/900/599 px.
- Tippflächen mindestens 44 px. Alles geht auch ohne Ziehen. Urteile immer mit Zeichen und Wort, nie nur Farbe.
- Grenzen: Böen Start 50 km/h (20 bis 90, Schritt 5), Regenrisiko Start 40 % (10 bis 90, Schritt 10).
- Regenrisiko gilt für die ganze Stufe (Schwelle `any`), nie auf Stunden umrechnen. Böen sind p90 aus `v2`. Ein fehlender Wert ergibt nie „passt“.
- Nur DE, AT, CH. Alle Zeiten in Ortszeit des Events (`Europe/Berlin`, gilt für alle drei Länder).
- Höchstens 20 Pläne, vergangene bleiben 30 Tage, Rückgängig bis 20 Schritte.
- Schalter `?ev=1` / `localStorage.ev`, `EV_LIVE = false`. Umlegen entscheidet nur Jan.
- Die alten Adressen (`/eventplanung`, `/events`, `/event` …) bleiben unbelegt; die Prüfung in `src/router/routes.ts` dazu bleibt unverändert.
- Budget: nie `--update`. `totalJs` darf mit Notiz steigen, `eagerJs` bleibt bei 118.
- Nur lokale Commits auf `main`, nur eigene Dateien per Pfad, mit der Zeile `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. **Kein Push und kein Deploy ohne Jans Ja.**
- Die Daten-Adresse erlaubt im Browser nur `localhost:5173` und die echte Seite. Angesehen wird dort, kein zweiter Server auf anderem Port.

## Review Focus

Fünf Lagen, die die Spec nicht ausspricht und die Nutzer am ehesten treffen. Jede hat einen Test in der genannten Aufgabe.

1. **Plan wird während des Events geöffnet.** Vergangene Stunden haben keine Vorhersage. Erwartet: beendete Punkte stehen auf „vorbei“, laufende werden nur für den Rest beurteilt (Aufgabe 2).
2. **Ort schnell gewechselt.** Die langsamere Antwort des ersten Ortes darf nie unter dem zweiten erscheinen (Aufgabe 6).
3. **Fest geht über Mitternacht.** Punkte bis 2 Uhr bekommen das Wetter des Folgetags, und „Beste Zeit finden“ bleibt benutzbar (Aufgaben 2 und 3).
4. **Zwei offene Fenster.** Speichern im einen darf einen neuen Plan aus dem anderen nicht löschen (Aufgabe 5).
5. **Alle Programmpunkte entfernt.** Antwort, Aufgaben und Kalender bleiben heil, statt „Infinity“ oder leerer Seite (Aufgaben 3 und 4).

## Dateien

| Datei in `src/event/` | Zuständig für |
|---|---|
| `evFlag.ts` | Schalter, ohne Abhängigkeiten |
| `evTime.ts` | Ortszeit, Datum, Texte für Tag und Uhrzeit |
| `evPlan.ts` | Typen, Anlässe, Startprogramme, Änderungen am Programm, Rückgängig |
| `evWeather.ts` | `v2`-Ausgabe zu Wetterstufen |
| `evJudge.ts` | Urteil je Punkt und je Tag |
| `evAdvice.ts` | Vorschlag, gute Zeiten, beste Zeit, bester Tag, Antwortsatz, Änderungen seit dem letzten Besuch |
| `evTasks.ts`, `evCal.ts` | Aufgaben; Kalenderdatei |
| `evLink.ts`, `evStore.ts` | Link zum Teilen; Speicher im Browser |
| `evSun.ts`, `evRadar.ts`, `evUsual.ts` | Sonnenstand; Regen am Tag selbst; was üblich ist |
| `evLoad.ts` | Abfragen und React-Hooks dazu |
| `evBand.ts` | Maße des Bandes, Einrasten, nebeneinander liegende Punkte |
| `EvPage.tsx`, `evUi.tsx`, `ev.css` | Rahmen, kleine gemeinsame Teile, Aussehen |
| `EvStart.tsx`, `EvBand.tsx`, `EvPoint.tsx`, `EvDay.tsx`, `EvTasks.tsx`, `EvPlanB.tsx`, `EvShare.tsx` | je ein Bereich |

Dazu `src/router/pages/EventRoute.tsx` und `scripts/verify-event.ts`. Geändert werden `src/App.tsx`, `src/SearchPage.tsx`, `src/SearchPage.css`, `src/nav/featureRail.tsx`, `src/router/router.tsx`, `src/router/routes.ts`, `scripts/generate-seo.mjs`, `netlify.toml`, `package.json`, `budget.json`.

---

### Task 1: Zeit und Programm

**Files:**
- Create: `src/event/evTime.ts`, `src/event/evPlan.ts`, `scripts/verify-event.ts`
- Modify: `package.json` (neben `verify:ab`)

**Interfaces:**
- Produces `evTime.ts`: `evMs(dateISO: string, hour: number): number` · `evHour(dateISO: string, ms: number): number` · `evToday(nowMs: number): string` · `evAddDays(dateISO: string, n: number): string` · `evLead(dateISO: string, nowMs: number): number` (Tage) · `evNextSaturday(todayISO: string): string` · `evIsWeekend(dateISO: string): boolean` · `evDayText(dateISO: string): string` · `evHm(hour: number): string`
- Produces `evPlan.ts`:

```ts
export type EvKind = 'hochzeit' | 'grillen' | 'eigen';
export type EvSpot = 'out' | 'tent' | 'in';
export type EvKit = 'Essen' | 'Musik' | 'Kinder' | 'Zelt' | 'Aufbau' | 'Feuer' | 'Abend';
/** `start`: wall-clock hours from 0:00 of the event day, up to 30 (6 o'clock next day). */
export interface EvPoint { id: string; name: string; start: number; hours: number; spot: EvSpot }
export interface EvLimits { gustKmh: number; rainPct: number }
export interface EvPlan {
  id: string; kind: EvKind; title: string; place: Location | null; dateISO: string;
  points: EvPoint[]; limits: EvLimits; alt: string;
  done: { id: string; title: string }[]; own: { id: string; title: string }[]; updatedMs: number;
}
export interface EvUndo { points: EvPoint[]; dateISO: string }
```

`EV_LIMITS: EvLimits` · `evStartPoints(kind: EvKind, kit: readonly EvKit[], name: string): EvPoint[]` · `evNewPlan(o: { kind: EvKind; kit: readonly EvKit[]; name: string; place: Location | null; dateISO: string; nowMs: number }): EvPlan` · `evEdit(points: readonly EvPoint[], id: string, patch: Partial<Omit<EvPoint, 'id'>>): EvPoint[]` · `evAdd(points: readonly EvPoint[]): EvPoint[]` · `evRemove(points, id): EvPoint[]` · `evShift(points, hours: number): EvPoint[]` · `evRemember(stack: readonly EvUndo[], now: EvUndo): EvUndo[]`

- [ ] **Step 1: Failing test.** `scripts/verify-event.ts` mit dem Zähler `ok(name, cond, got?)` aus `scripts/verify-ab.ts` (am Ende Anzahl ausgeben, bei Fehlern Exit 1), dann:

```ts
const U = Date.UTC;
ok('time: summer', evMs('2027-06-12', 14) === U(2027, 5, 12, 12));
ok('time: winter', evMs('2027-01-09', 14) === U(2027, 0, 9, 13));
ok('time: clocks go forward that day', evMs('2027-03-28', 12) === U(2027, 2, 28, 10));
ok('time: clocks go back that day', evMs('2027-10-31', 12) === U(2027, 9, 31, 11));
ok('time: after midnight into the change', evMs('2027-10-30', 27) === U(2027, 9, 31, 2));
ok('time: there and back', evHour('2027-10-31', U(2027, 9, 31, 11)) === 12 && evHour('2027-06-12', evMs('2027-06-12', 25.5)) === 25.5);
ok('time: words', evDayText('2027-06-12') === 'Sa, 12. Juni' && evHm(18.5) === '18:30' && evHm(24) === '24:00' && evHm(25.5) === '1:30');
ok('time: next Saturday', evNextSaturday('2027-01-01') === '2027-01-02' && evNextSaturday('2027-01-02') === '2027-01-09');
ok('time: lead counts local days', evLead('2027-01-02', U(2027, 0, 1, 22, 30)) === 1 && evLead('2027-01-02', U(2027, 0, 1, 23, 30)) === 0);

const short = (p: readonly EvPoint[]) => p.map((x) => `${x.name} ${x.start} ${x.hours} ${x.spot}`).join(' | ');
ok('plan: wedding', short(evStartPoints('hochzeit', [], '')) === 'Trauung 14 1 out | Empfang 15 2 out | Essen 18 2.5 tent | Tanz 21 3 in');
ok('plan: barbecue', short(evStartPoints('grillen', [], '')) === 'Aufbauen 16 1 out | Grillen 18 2 out | Zusammensitzen 20 3 out');
ok('plan: own, all parts end by 24', short(evStartPoints('eigen', ['Abend', 'Feuer', 'Zelt', 'Musik', 'Essen', 'Kinder', 'Aufbau'], 'X'))
  === 'Aufbau 15.5 1 out | Spiele 16.5 1.5 out | Essen 18 2 tent | Musik 20 2 tent | Lagerfeuer 22 2 out');
ok('plan: own, nothing chosen', short(evStartPoints('eigen', [], 'Omas Geburtstag')) === 'Omas Geburtstag 13 2 out');
const one = [{ id: 'a', name: 'A', start: 18, hours: 2, spot: 'out' as const }];
ok('plan: half hours, never outside 0 to 30', evEdit(one, 'a', { start: 14.2 })[0].start === 14 && evEdit(one, 'a', { start: 31 })[0].start === 28 && evEdit(one, 'a', { start: -2 })[0].start === 0);
ok('plan: at least half an hour', evEdit(one, 'a', { hours: 0 })[0].hours === 0.5);
ok('plan: undo keeps 20', Array.from({ length: 25 }).reduce<EvUndo[]>((s, _, i) => evRemember(s, { points: one, dateISO: String(i) }), []).map((x) => x.dateISO).join() === Array.from({ length: 20 }, (_, i) => i + 5).join());
```

- [ ] **Step 2: Script eintragen und scheitern sehen.** `"verify:event": "node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-event.ts"`. Run: `npm run verify:event`. Expected: FAIL, Modul `evTime` nicht gefunden.
- [ ] **Step 3: `evTime.ts` umsetzen.** Zeitzonenversatz über `Intl.DateTimeFormat` mit `Europe/Berlin`; Mitternacht plus Stunden als Wanduhrzeit rechnen, dann Versatz abziehen (nicht Millisekunden ab Mitternacht zählen).
- [ ] **Step 4: `evPlan.ts` umsetzen.** `id` der Punkte aus Zähler plus Zufallsteil. `evAdd` legt „Neuer Punkt“, 1 Stunde, draußen, in die erste freie Stunde ab 8 Uhr, sonst 23 Uhr. Titel: Hochzeit, Grillabend oder der eingegebene Name, leer „Mein Event“.
- [ ] **Step 5: Bestehen sehen.** Run: `npm run verify:event`. Expected: alle Prüfungen ok, Exit 0.
- [ ] **Step 6: Commit** `feat(event): local time and programme of the event planner`, zusammen mit Spec und diesem Plan.

---

### Task 2: Wetterstufen und Urteil

**Files:**
- Create: `src/event/evWeather.ts`, `src/event/evJudge.ts`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: Task 1; `chanceBars`, `chanceStepsFromV2`, `CHANCE_TIER_STEP_H` (`src/precipChance/chanceSeries.ts`); `PointForecastV2` (`src/pointForecast/fusion/output.ts`); `PointForecastHour` (`src/pointForecast/types.ts`).
- Produces `evWeather.ts`:

```ts
export interface EvWx { fromMs: number; toMs: number; stepH: number; tempC: number | null; rainPct: number | null; gustKmh: number | null; snow: boolean; clima: boolean }
export function evWxOf(v2: PointForecastV2, fromMs: number, toMs: number, exceed: (d: Dist, x: number) => number): EvWx[];
/** Fallback without `v2`: temperature only. */
export function evWxFromHours(hours: readonly PointForecastHour[]): EvWx[];
```

- Produces `evJudge.ts`:

```ts
export type EvLevel = 'passt' | 'knapp' | 'heikel' | 'offen' | 'vorbei';
export interface EvVerdict { level: EvLevel; tempC: number | null; rainPct: number | null; gustKmh: number | null; snow: boolean; stepH: number | null; missing: ('rain' | 'gust' | 'all')[] }
export const EV_WORD: Record<EvLevel, string>; // passt, knapp, zu heikel, noch offen, vorbei
export function evJudge(p: EvPoint, dateISO: string, wx: readonly EvWx[], lim: EvLimits, nowMs: number): EvVerdict;
export interface EvDayRow { dateISO: string; level: EvLevel; sum: number; tMaxC: number | null; rainPct: number | null; gustKmh: number | null; open: boolean; coarse: boolean }
export function evDayRow(points: readonly EvPoint[], dateISO: string, wx: readonly EvWx[], lim: EvLimits, nowMs: number): EvDayRow;
```

- [ ] **Step 1: Failing test.** Die Hilfen `W`, `Pt`, `LIM`, `NOW`, `D` nutzen auch die Aufgaben 3 und 4.

```ts
const D = '2027-01-09', NOW = evMs('2027-01-02', 9), LIM = { gustKmh: 50, rainPct: 40 };
const Pt = (start: number, hours: number, spot: EvSpot = 'out', id = 'a'): EvPoint => ({ id, name: id, start, hours, spot });
const W = (a: number, b: number, rainPct: number | null, gustKmh: number | null = 10, tempC: number | null = 15, date = D): EvWx =>
  ({ fromMs: evMs(date, a), toMs: evMs(date, b), stepH: b - a, tempC, rainPct, gustKmh, snow: false, clima: false });
const lv = (p: EvPoint, wx: EvWx[], now = NOW) => evJudge(p, D, wx, LIM, now).level;

const H = 3_600_000, v = (p50: number | null, p90 = p50) => ({ p50, p90, calib: [], members: [] });
const st = (toH: number, tier: string, rain: number | null, gust: number) => ({ validAtMs: NOW + toH * H, tier, interpolated: false, members: [],
  vars: { t2m: v(4.4), gust: v(gust - 3, gust), pSnow: v(0.7), precip: { ...v(0), dist: rain } } });
const v2 = { axis: { steps: [st(1, 't1', 0.424, 13.9), st(2, 't1', null, 13.9), st(5, 't2', 0.1, 5), st(11, 't3', 0.2, 5), st(12, 'clima', 0.5, 5)] } } as unknown as PointForecastV2;
const got = evWxOf(v2, NOW, NOW + 12 * H, (d) => d as unknown as number);
ok('wx: steps keep their true width', got.map((x) => x.stepH).join() === '1,1,3,6,1', got);
ok('wx: chance per step, gust p90 in km/h, snow', got[0].rainPct === 42 && got[0].gustKmh === 50 && got[0].tempC === 4.4 && got[0].snow);
ok('wx: no rain distribution leaves the other values', got[1].rainPct === null && got[1].gustKmh === 50);
ok('wx: climatology is marked', got[4].clima && !got[3].clima);

ok('judge: rain limits', [29, 30, 39, 40].map((r) => lv(Pt(18, 2), [W(18, 20, r)])).join() === 'passt,knapp,knapp,heikel');
ok('judge: gust limits', [42, 43, 49, 50].map((g) => lv(Pt(18, 2), [W(18, 20, 0, g)])).join() === 'passt,knapp,knapp,heikel');
ok('judge: a tent keeps rain off, not gusts', lv(Pt(18, 2, 'tent'), [W(18, 20, 90)]) === 'passt' && lv(Pt(18, 2, 'tent'), [W(18, 20, null)]) === 'passt' && lv(Pt(18, 2, 'tent'), [W(18, 20, 0, 50)]) === 'heikel');
ok('judge: indoors always fits', lv(Pt(18, 2, 'in'), []) === 'passt');
ok('judge: missing is never "passt"', lv(Pt(18, 2), [W(18, 20, null)]) === 'offen' && lv(Pt(18, 2), [W(18, 20, null, 55)]) === 'heikel' && lv(Pt(18, 2), [W(18, 19, 0)]) === 'offen' && lv(Pt(18, 2), []) === 'offen');
ok('judge: climatology is no forecast', lv(Pt(18, 2), [{ ...W(18, 20, 0), clima: true }]) === 'offen');
ok('judge: worst of the touched steps only', lv(Pt(18, 2), [W(13, 19, 60), W(19, 20, 0)]) === 'heikel' && lv(Pt(18, 2), [W(18, 20, 0), W(20, 24, 90)]) === 'passt');
ok('judge: during the event', lv(Pt(18, 2), [W(19, 20, 5)], evMs(D, 19)) === 'passt' && lv(Pt(16, 2), [], evMs(D, 19)) === 'vorbei');
ok('judge: after midnight uses the next day', lv(Pt(23, 3), [W(23, 24, 0), W(0, 2, 70, 10, 5, '2027-01-10')]) === 'heikel');
const row = evDayRow([Pt(18, 2), Pt(20, 2, 'in', 'b')], D, [W(18, 20, 35, 20, 7.6), W(20, 22, 90, 80, 3)], LIM, NOW);
ok('day: points indoors do not count', row.rainPct === 35 && row.gustKmh === 20 && row.tMaxC === 7.6 && row.level === 'knapp' && row.sum === 1 && row.coarse, row);
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, Modul `evWeather` nicht gefunden.
- [ ] **Step 3: `evWeather.ts` umsetzen.** Regen über `chanceBars`, Balken desselben Schritts zusammenfassen. In Lücken ohne Verteilung den nativen Schritt mit `rainPct: null` einsetzen. Übrige Größen vom Schritt mit `validAtMs === toMs`. Böen ×3,6, gerundet; geurteilt wird mit der angezeigten Zahl. `snow`: `pSnow.p50 ≥ 0.5`.
- [ ] **Step 4: `evJudge.ts` umsetzen.** Beurteilt wird ab `max(Beginn, nowMs)`. Ungedeckte Zeit gilt als fehlender Wert. `coarse` ab 5 Tagen Abstand. Tagesurteil: heikel vor offen vor knapp vor passt.
- [ ] **Step 5: Bestehen sehen.** Run: `npm run verify:event`. Expected: alle ok.
- [ ] **Step 6: Commit** `feat(event): weather steps and verdict per programme point`

---

### Task 3: Rat, beste Zeit, bester Tag, Antwort

**Files:**
- Create: `src/event/evAdvice.ts`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: Tasks 1 und 2.
- Produces (`C` = `{ dateISO: string; wx: readonly EvWx[]; lim: EvLimits; nowMs: number }`, exportiert als `EvCtx`):
  - `evFix(points: readonly EvPoint[], id: string, c: EvCtx): { kind: 'time'; start: number } | { kind: 'spot'; spot: EvSpot } | null`
  - `evGoodStarts(p: EvPoint, c: EvCtx): [number, number][]` (erste und letzte passende Anfangszeit je Streifen)
  - `evBestShift(points: readonly EvPoint[], c: EvCtx): number` (Stunden, 0 = nichts zu gewinnen)
  - `evBestDay(points: readonly EvPoint[], days: readonly string[], c: Omit<EvCtx, 'dateISO'>, weekendOnly: boolean): string | null`
  - `evAnswer(points: readonly EvPoint[], c: EvCtx): string` · `evTip(p: EvPoint, c: EvCtx): string`
  - `interface EvSeen { atMs: number; points: { id: string; start: number; hours: number; spot: EvSpot; level: EvLevel }[]; rainAtMs: number | null; windAtMs: number | null }` · `evSeen(points, c): EvSeen` · `evChanges(before: EvSeen, points: readonly EvPoint[], c: EvCtx): string[]`

- [ ] **Step 1: Failing test**

```ts
const C = (wx: EvWx[], nowMs = NOW): EvCtx => ({ dateISO: D, wx, lim: LIM, nowMs });
const rainy = (a: number, b: number, g = 10) => [W(8, a, 0, g), W(a, b, 60, g), W(b, 24, 0, g)];
ok('fix: nearest time that fits', JSON.stringify(evFix([Pt(18, 2)], 'a', C(rainy(18, 20)))) === '{"kind":"time","start":16}');
ok('fix: never over a neighbour, then the tent', JSON.stringify(evFix([Pt(18, 2), Pt(20, 3, 'out', 'b')], 'a', C(rainy(13, 20)))) === '{"kind":"spot","spot":"tent"}');
ok('fix: gusts leave only indoors', JSON.stringify(evFix([Pt(18, 2)], 'a', C([W(8, 24, 60, 60)]))) === '{"kind":"spot","spot":"in"}');
ok('fix: nothing to do', evFix([Pt(18, 2)], 'a', C([W(8, 24, 0)])) === null && evFix([Pt(18, 2)], 'a', C([])) === null);
ok('fix: not into the past', JSON.stringify(evFix([Pt(18, 2)], 'a', C(rainy(18, 20), evMs(D, 17)))) === '{"kind":"time","start":20}');
ok('good starts', JSON.stringify(evGoodStarts(Pt(18, 2), C(rainy(14, 20)))) === '[[8,12],[20,22]]');

ok('best time: out of the rain', evBestShift([Pt(18, 2), Pt(20, 1, 'out', 'b')], C(rainy(18, 19))) === 1);
ok('best time: nothing to gain', evBestShift([Pt(18, 2)], C([W(8, 24, 0)])) === 0 && evBestShift([], C([])) === 0);
ok('best time: works past midnight', evBestShift([Pt(18, 2), Pt(23, 3, 'in', 'b')], C(rainy(18, 20))) === -2);
ok('best time: not once it has begun', evBestShift([Pt(18, 2), Pt(20, 2, 'out', 'b')], C(rainy(20, 22), evMs(D, 19))) === 0);

const days = ['2027-01-05', '2027-01-09', '2027-01-10', '2027-01-16'];
const dwx = [W(8, 24, 0, 10, 10, days[0]), W(8, 24, 35, 10, 10, days[1]), W(8, 24, 32, 10, 10, days[2])];
const best = (we: boolean) => evBestDay([Pt(18, 2)], days, { wx: dwx, lim: LIM, nowMs: NOW }, we);
ok('best day: weekend only, less rain wins the tie, open days never', best(true) === '2027-01-10' && best(false) === '2027-01-05');
ok('best day: none', evBestDay([Pt(18, 2)], ['2027-01-16'], { wx: [], lim: LIM, nowMs: NOW }, false) === null);

const say = (p: EvPoint[], wx: EvWx[]) => evAnswer(p, C(wx)), T = [Pt(14, 6)];
ok('answer: dry', say(T, [W(8, 24, 5)]) === 'Es bleibt trocken');
ok('answer: dry but cold', say(T, [W(8, 24, 5, 10, 3)]) === 'Es bleibt trocken, aber kalt');
ok('answer: later rain', say(T, [W(8, 16, 0), W(16, 24, 60)]) === 'Bis 16 Uhr gut, danach Regen möglich');
ok('answer: first rain', say(T, [W(8, 16, 60), W(16, 24, 0)]) === 'Erst Regen möglich, ab 16 Uhr besser');
ok('answer: wind', say(T, [W(8, 24, 0, 60)]) === 'Durchgehend windig, Böen bis 60 km/h');
ok('answer: indoors, empty, gap', say([Pt(14, 2, 'in')], []) === 'Alles drinnen, das Wetter stört nicht' && say([], []) === 'Noch kein Programm' && say(T, [W(8, 16, 0)]) === 'Für einen Teil der Zeit fehlt die Vorhersage');
ok('answer: too early', evAnswer(T, { ...C([]), dateISO: '2027-06-12' }) === 'Dafür ist es noch zu früh');

const before = evSeen(T, C([W(8, 18, 0), W(18, 24, 60)]));
ok('changes: verdict and rain by two hours', evChanges(before, T, C([W(8, 24, 0)])).join() === 'a: jetzt passt, vorher zu heikel'
  && evChanges(before, T, C([W(8, 15, 0), W(15, 24, 60)])).join() === 'Regen kommt 3 Stunden früher' && evChanges(before, T, C([W(8, 17, 0), W(17, 24, 60)])).length === 0);
ok('changes: a point moved by hand is no news', evChanges(before, evEdit(T, 'a', { start: 10 }), C([W(8, 24, 0)])).length === 0);
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, Modul `evAdvice` nicht gefunden.
- [ ] **Step 3: `evAdvice.ts` umsetzen.** Regeln dort, wo die Tests eine Wahl lassen:
  - `evFix`: Zeiten ±3 h in halben Stunden zwischen Nachbarn, 8 bis 24 Uhr und nicht vor `nowMs`; bei gleichem Abstand die frühere.
  - `evBestShift`: −4 bis +4 h in halben Stunden. Grenzen sind `min(8, erster Beginn)` und `max(24, letztes Ende)`. Kosten je Punkt draußen oder im Zelt: Urteil 0/1/2 mal 1000 + Regen (nur draußen) + Böen über 25 + doppelte Grade unter 8; dazu 3 je Stunde Verschiebung. Gewinn unter 5 zählt nicht. Sobald ein Punkt begonnen hat: 0.
  - `evAnswer` bewertet nur Stufen, die ein Punkt draußen oder im Zelt berührt; auffällig ab „knapp“. Bei Schnee „Schnee oder Regen möglich“. Übrige Fälle: „Es bleibt meist trocken“ ab 11 %, „Im Zelt bleibt ihr trocken“, „Zwischendurch Regen möglich, vor allem 16 bis 18 Uhr“, „Durchgehend unsicher, Regen möglich“.
  - `evTip`-Sätze in dieser Reihenfolge, der erste zutreffende gilt: „Drinnen spielt das Wetter keine Rolle.“ · „Eine Vorhersage gibt es ab 14 Tage vorher.“ · „Böen bis {g} km/h. Deine Grenze liegt bei {G}.“ · „Regen zu {r} %. Deine Grenze liegt bei {R} %.“ · „Böen fehlen.“ / „Regenrisiko fehlt.“ · „… knapp unter deiner Grenze.“ · „Warm und meist trocken. Denk an Schatten und Wasser.“ (ab 25°, Beginn vor 18) · „Kalt. Feuerschale, Decken und warme Getränke helfen.“ (unter 8°) · „Trocken, aber kühl. Decken oder Jacken bereitlegen.“ (unter 18°, Beginn ab 19) · „Ruhiges Wetter, nichts zu tun.“ Bei Stufen ab 3 Stunden draußen und im Zelt folgt „Böen dazwischen können stärker sein.“
  - `evChanges`: Urteile nur für unveränderte Punkte. Die Zeile zu Regen oder Wind (erste Stufe ab der Grenze in der Zeit des Programms) gibt es nur, wenn das Programm gleich blieb, beide Stände einen Zeitpunkt haben und sich kein Urteil geändert hat.
- [ ] **Step 4: Bestehen sehen.** Run: `npm run verify:event`. Expected: alle ok.
- [ ] **Step 5: Commit** `feat(event): advice, best time, best day and the answer in one sentence`

---

### Task 4: Aufgaben und Kalender

**Files:**
- Create: `src/event/evTasks.ts`, `src/event/evCal.ts`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: Tasks 1 bis 3.
- Produces: `interface EvTask { id: string; title: string; note: string; dateISO: string | null; atMs: number | null; deadline: boolean; done: boolean }` (`dateISO: null` = „Jetzt“, `atMs` nur beim Radarblick) · `evTasks(plan: EvPlan, c: EvCtx, sunset: number | null): EvTask[]` (`sunset` in Stunden) · `evToggle(plan: EvPlan, t: EvTask): EvPlan` · `evIcs(plan: EvPlan, tasks: readonly EvTask[], nowMs: number): string`

- [ ] **Step 1: Failing test**

```ts
const plan = (points: EvPoint[], dateISO = D): EvPlan => ({ ...evNewPlan({ kind: 'grillen', kit: [], name: '', place: { name: 'Konstanz', lat: 47.66, lon: 9.175, country: 'DE' }, dateISO, nowMs: NOW }), points });
const ids = (p: EvPlan, wx: EvWx[] = [], sun: number | null = 16.7, now = NOW) => evTasks(p, { dateISO: p.dateISO, wx, lim: LIM, nowMs: now }, sun).map((t) => `${t.id}:${t.dateISO ?? 'jetzt'}`).join(' ');
ok('tasks: tent, evening', ids(plan([Pt(18, 2, 'tent')])) === 'zelt:jetzt raum:jetzt entscheiden:2027-01-07 licht:2027-01-08 bescheid:2027-01-08 radar:2027-01-09', ids(plan([Pt(18, 2, 'tent')])));
ok('tasks: outside past 21', ids(plan([Pt(20, 2)])).includes('decken:2027-01-08') && !ids(plan([Pt(20, 2)])).includes('zelt'));
ok('tasks: hot afternoon', ids(plan([Pt(14, 2)]), [W(14, 16, 0, 10, 25)], 21).includes('schatten:2027-01-08') && !ids(plan([Pt(14, 2)]), [W(14, 16, 0, 10, 24)], 21).includes('schatten'));
ok('tasks: first forecast only beyond 14 days', ids(plan([Pt(14, 2)], '2027-06-12'), [], 21).includes('vorhersage:2027-05-29') && !ids(plan([Pt(14, 2)])).includes('vorhersage'));
ok('tasks: a date gone by moves to now', ids(plan([Pt(14, 2)]), [], 21, evMs(D, 9)) === 'raum:jetzt entscheiden:jetzt bescheid:jetzt radar:2027-01-09');
ok('tasks: no programme', ids(plan([])) === 'bescheid:2027-01-08');
const t0 = evTasks(plan([Pt(18, 2, 'tent')]), C([]), null), ticked = evToggle(plan([Pt(18, 2, 'tent')]), t0[0]);
ok('tasks: a ticked one stays without its condition', evTasks({ ...ticked, points: [Pt(18, 2, 'in')] }, C([]), null).some((t) => t.id === 'zelt' && t.done));
const own = { ...plan([Pt(18, 2)]), own: [{ id: 'o1', title: 'Kuchen; Kerzen, Gäste' }] };
const ics = evIcs(own, evTasks(own, C([]), null), NOW);
ok('ics: event in UTC, tasks all day, text escaped', ics.includes('DTSTART:20270109T170000Z') && ics.includes('DTEND:20270109T190000Z') && ics.includes('DTSTART;VALUE=DATE:20270107') && ics.includes('SUMMARY:Kuchen\\; Kerzen\\, Gäste'));
ok('ics: CRLF, lines up to 75 bytes, ids unique', ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75) && new Set(ics.match(/UID:.*/g)).size === ics.match(/BEGIN:VEVENT/g)?.length);
ok('ics: no programme is an all-day event', evIcs(plan([]), [], NOW).includes('DTSTART;VALUE=DATE:20270109') && !/Infinity|NaN/.test(evIcs(plan([]), [], NOW)));
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, Modul `evTasks` nicht gefunden.
- [ ] **Step 3: `evTasks.ts` umsetzen.** Titel und Bedingungen aus der Tabelle der Spec. Radarblick 2 Stunden vor dem ersten Punkt. `entscheiden` ist der Stichtag (`deadline`). Eigene Aufgaben stehen unter „Jetzt“. Ohne Sonnenwert entfällt `licht`.
- [ ] **Step 4: `evCal.ts` umsetzen.** Eigener Erzeuger, weil `icsOf` nur einen Termin mit Uhrzeit kann; Maskieren und Umbrechen nach demselben Muster (`src/route/tourDetailModel.ts:250`). „Jetzt“-Aufgaben liegen ganztägig auf heute. Erledigte entfallen.
- [ ] **Step 5: Bestehen sehen.** Run: `npm run verify:event`. Expected: alle ok.
- [ ] **Step 6: Commit** `feat(event): tasks by date and calendar file`

---

### Task 5: Link und Speicher

**Files:**
- Create: `src/event/evLink.ts`, `src/event/evStore.ts`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: Tasks 1 und 3 (`EvSeen`).
- Produces: `evEncode(plan: EvPlan): string` (`#p=…`) · `evDecode(hash: string): EvPlan | null` · `evShareUrl(plan: EvPlan, origin: string, live: boolean): string` · `type EvBox = Pick<Storage, 'getItem' | 'setItem'>` · `evPlans(box: EvBox, todayISO: string): EvPlan[]` (neuester zuerst) · `evSave(box: EvBox, plan: EvPlan, todayISO: string): boolean` · `evDelete(box: EvBox, id: string, todayISO: string): boolean` · `evReadSeen(box: EvBox, id: string): EvSeen | null` · `evWriteSeen(box: EvBox, id: string, s: EvSeen): boolean`

- [ ] **Step 1: Failing test**

```ts
const full = { ...own, title: 'Fest für Jörg & Zoë', alt: 'Gasthaus „Hafen“', limits: { gustKmh: 45, rainPct: 30 }, done: [{ id: 'raum', title: 'x' }] };
const back = evDecode(evEncode(full));
ok('link: there and back', !!back && back.title === full.title && back.alt === full.alt && back.dateISO === D && back.place?.name === 'Konstanz' && back.limits.gustKmh === 45 && short(back.points) === short(full.points), back);
ok('link: tasks stay at home', back?.own.length === 0 && back.done.length === 0);
ok('link: broken ones are refused', ['', '#p=', '#p=abc', evEncode(full).slice(0, -9), '#x=1'].every((h) => evDecode(h) === null));
const forged = (x: object) => evDecode(evEncode({ ...full, ...x } as EvPlan));
ok('link: foreign country and impossible date refused', forged({ place: { name: 'Paris', lat: 48.85, lon: 2.35, country: 'FR' } }) === null && forged({ dateISO: '2027-02-31' }) === null);
ok('link: values are bounded', forged({ limits: { gustKmh: 999, rainPct: -5 } })?.limits.gustKmh === 90 && (forged({ title: 'x'.repeat(500) })?.title.length ?? 999) <= 60 && (forged({ points: Array.from({ length: 99 }, (_, i) => Pt(8, 1, 'out', `p${i}`)) })?.points.length ?? 99) <= 24);
ok('link: before release it carries the switch', evShareUrl(full, 'https://x.de', false).startsWith('https://x.de/eventplaner?ev=1#p=') && evShareUrl(full, 'https://x.de', true).startsWith('https://x.de/eventplaner#p='));

const box = (): EvBox & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, s) => { m.set(k, s); } }; };
const b1 = box(), mk = (id: string, updatedMs: number, dateISO = D) => ({ ...full, id, updatedMs, dateISO }), today = '2027-01-02';
const b2 = box(); evSave(b1, mk('a', 1), today); evPlans(b1, today); evSave(b2, mk('a', 1), today); evSave(b2, mk('b', 2), today);
for (const [k, s] of b2.m) b1.m.set(k, s); // the other window wrote in between
evSave(b1, mk('a', 3), today);
ok('store: two windows keep both plans', evPlans(b1, today).map((p) => p.id).join() === 'a,b');
for (let i = 0; i < 25; i++) evSave(b1, mk(`n${i}`, 10 + i), today);
ok('store: 20 at most, the oldest goes', evPlans(b1, today).length === 20 && evPlans(b1, today)[0].id === 'n24');
ok('store: past plans stay 30 days', evPlans(b1, '2027-02-08').length === 20 && evPlans(b1, '2027-02-09').length === 0);
ok('store: full or broken', evSave({ getItem: () => null, setItem: () => { throw new Error('full'); } }, mk('a', 1), today) === false && evPlans({ getItem: () => '{kaputt', setItem: () => {} }, today).length === 0);
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, Modul `evLink` nicht gefunden.
- [ ] **Step 3: `evLink.ts` umsetzen.** Kurzes JSON-Feld mit Version 1, UTF-8, base64url. `evDecode` prüft jedes Feld; Namen höchstens 60 Zeichen, 24 Punkte.
- [ ] **Step 4: `evStore.ts` umsetzen.** Schlüssel `ev.plans` und `ev.seen` (`ev` gehört dem Schalter). Vor jedem Schreiben neu lesen und nur den eigenen Plan ersetzen. Gespeicherte Pläne laufen durch dieselbe Feldprüfung wie der Link.
- [ ] **Step 5: Bestehen sehen.** Run: `npm run verify:event`. Expected: alle ok.
- [ ] **Step 6: Commit** `feat(event): share link and plans kept in the browser`

---

### Task 6: Daten laden

**Files:**
- Create: `src/event/evSun.ts`, `src/event/evRadar.ts`, `src/event/evUsual.ts`, `src/event/evLoad.ts`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: Tasks 1 und 2; `getFusionForecast(opts, 'event')`; `exceedance` (`src/pointForecast/cubeSource.ts`); `sunAltitudeDeg` (`src/photo/sun.ts`); `createRadarNowcastSamplerNc` (`src/nowcast/radarNowcastNc.ts`); `RadarNowcastSampler` (`src/pointForecast/radarNowcast.ts`); `MeteostatSource`, `RankedStation`, `makeArchive`, `Archive` (`src/history/`); `loadWarnings` (`src/dashboard/data/extras.ts`).
- Produces:
  - `evSun(dateISO: string, lat: number, lon: number): { dawn: number; rise: number; set: number; dusk: number } | null` (Stunden; Dämmerung bei −6°)
  - `type EvRain = { kind: 'none' } | { kind: 'now'; wet: boolean } | { kind: 'ahead'; wet: boolean; changeMin: number | null }` · `evRain(s: RadarNowcastSampler | null, lat: number, lon: number, nowMs: number): EvRain` · `evRainText(r: EvRain): string | null`
  - `evStation(ranked: readonly RankedStation[], heightM: number | null): RankedStation | null` · `interface EvUsual { p10: number; p90: number; lo: number; hi: number; wetYears: number; years: number }` · `evUsualOf(a: Archive, month: number, day: number): EvUsual | null`
  - `evLatest<T>(deliver: (v: T) => void): (job: (signal: AbortSignal) => Promise<T>) => void`
  - Hooks: `useEvWeather(place: Location | null): { state: 'loading' | 'ready' | 'failed'; wx: EvWx[]; heightM: number | null; stampMs: number | null; reload: () => void }` · `useEvRain(place: Location | null, on: boolean): EvRain` · `useEvUsual(place, heightM, dateISO: string, on: boolean): { state: 'loading' | 'ready' | 'none'; usual: EvUsual | null; station: RankedStation | null }` · `useEvWarnings(place, fromMs: number, toMs: number): WarningIn[]`

- [ ] **Step 1: Failing test** (wartet mit `await`; die Ausgabe der Summe bleibt die letzte Zeile der Datei)

```ts
const near = (x: number | undefined, a: number, b: number) => x !== undefined && x > a && x < b;
ok('sun: Konstanz in June and January', near(evSun('2027-06-12', 47.66, 9.175)?.set, 21.2, 21.5) && near(evSun('2027-01-01', 47.66, 9.175)?.set, 16.5, 16.8));
const radar = (f: (min: number) => number | null, frames = 25, last = 120) => ({ sample: (_a: number, _b: number, ms: number) => f((ms - NOW) / 60_000), meta: { source: 'radolan_rv', country: 'DE', frameCount: frames, validFromMs: NOW, validUntilMs: NOW + last * 60_000 } }) as RadarNowcastSampler;
ok('radar: rain ahead', evRainText(evRain(radar((m) => (m >= 50 ? 1 : 0)), 47, 9, NOW)) === 'Regen in etwa 50 Minuten');
ok('radar: rain ends', evRainText(evRain(radar((m) => (m < 30 ? 1 : 0)), 47, 9, NOW)) === 'Der Regen hört in etwa 30 Minuten auf');
ok('radar: one picture only', evRainText(evRain(radar((m) => (m < 5 ? 1 : null), 1, 0), 47, 9, NOW)) === 'Es regnet gerade' && evRainText(evRain(null, 47, 9, NOW)) === null);
ok('radar: dry for two hours', evRainText(evRain(radar(() => 0), 47, 9, NOW)) === 'Die nächsten 2 Stunden trocken');
const rs = (id: string, distanceKm: number, elevation: number | null) => ({ id, distanceKm, elevation }) as RankedStation;
ok('usual: station within 40 km and 300 m', evStation([rs('a', 41, 400), rs('b', 10, 701), rs('c', 40, 700)], 400)?.id === 'c' && evStation([rs('a', 10, null)], 400) === null && evStation([], 400) === null);
const seen: string[] = [], run = evLatest<string>((v) => { seen.push(v); }), wait = (ms: number, v: string) => () => new Promise<string>((r) => { setTimeout(() => r(v), ms); });
run(wait(40, 'Köln')); run(wait(5, 'Bern')); await new Promise((r) => { setTimeout(r, 80); });
ok('load: the slower first place never shows', seen.join() === 'Bern', seen);
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, Modul `evSun` nicht gefunden.
- [ ] **Step 3: Die drei reinen Module umsetzen.** `evSun` tastet die Sonnenhöhe minütlich über `evMs(dateISO, 0…30)` ab (Horizont −0,833°), weil `computeLightWindows` den Tag des Browsers nimmt. `evRain` prüft alle 5 Minuten bis höchstens 120, nass ab 0,1 mm/h. `evUsualOf` nutzt `usual` für die Spanne und `sameDate` für Jahre mit mindestens 1 mm; unter 15 Jahren `null`.
- [ ] **Step 4: `evLoad.ts` umsetzen.** `evLatest` bricht den vorigen Auftrag ab und verwirft dessen Antwort. Eine Fusion-Abfrage mit 336 Stunden je Ort, `onUpdate` übernehmen, ohne `cube.v2` `evWxFromHours`. `heightM` aus `v2.point.hTrue`. Archiv: die letzten 30 vollen Jahre, erst die Station prüfen, dann laden. Alle Quellen per `import()`. Warnungen nur, wenn das Event in den nächsten 72 Stunden beginnt, gefiltert auf seine Zeit.
- [ ] **Step 5: Bestehen sehen.** Run: `npm run verify:event` und `npm run typecheck`. Expected: alle ok, keine Typfehler.
- [ ] **Step 6: Commit** `feat(event): forecast, radar, sun and usual weather for a place`

---

### Task 7: Seite, Start und neue Kachel

**Files:**
- Create: `src/event/evFlag.ts`, `src/event/EvPage.tsx`, `src/event/EvStart.tsx`, `src/event/evUi.tsx`, `src/event/ev.css`, `src/router/pages/EventRoute.tsx`
- Modify: `src/App.tsx:18`, `src/router/routes.ts:39,80,266,326,585`, `src/router/router.tsx:171`, `src/nav/featureRail.tsx:18,109,139,179`, `src/SearchPage.tsx:85,110-129,362,717,760,858-873`, `src/SearchPage.css:637`, `scripts/generate-seo.mjs:445,465,600`, `netlify.toml:1214`
- Test: `scripts/verify-event.ts`, `src/router/routes.ts` (`verifyRoutes`)

**Interfaces:**
- Consumes: Tasks 1, 5, 6; `useAppNav`, `FeatureRail`, `useLocationSuggest`, `geocodeDACH`, `reverseGeocode`, `getFavorites`.
- Produces: `EV_LIVE = false` · `evFlagFrom(search?: string, stored?: string | null, live?: boolean): boolean` · `rememberEvFlag(search: string): void` · `type EvTab = 'tag' | 'ablauf' | 'aufgaben' | 'planb'` · `evUrl(id?: string, tab?: EvTab): string` und `evView(search: string): { id: string | null; tab: EvTab }` (in `evUi.tsx`; `/eventplaner`, `/eventplaner?plan=<id>&bereich=tag`, Ablauf ohne `bereich`) · in `EvPage.tsx` `interface EvViewProps { plan: EvPlan; change: (next: EvPlan, undoable?: boolean) => void; undo: (() => void) | null; weather: ReturnType<typeof useEvWeather>; nowMs: number; say: (text: string) => void }` für alle vier Bereiche
- `evFlag.ts` bleibt ohne Importe, weil Startseite und Leiste es laden.

- [ ] **Step 1: Failing test**

```ts
ok('flag: off until Jan says so, query beats storage', EV_LIVE === false && !evFlagFrom('', null) && evFlagFrom('?ev=1', '0') && !evFlagFrom('?ev=0', '1') && evFlagFrom('', '1') && evFlagFrom('', null, true));
ok('address: views', evUrl() === '/eventplaner' && evUrl('k1') === '/eventplaner?plan=k1' && evUrl('k1', 'tag') === '/eventplaner?plan=k1&bereich=tag' && evView('?plan=k1&bereich=quatsch').tab === 'ablauf' && evView('').id === null);
```

und in `verifyRoutes()`:

```ts
add('[EV] /eventplaner ist eine Route; bis EV_LIVE noindex und ohne Sitemap', routeForPath('/eventplaner')?.def.id === 'eventplaner' && metaForPath('/eventplaner').noindex === !EV_LIVE && sitemapPaths().some((x) => x.path === '/eventplaner') === EV_LIVE);
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event` und `npm run verify:routing`. Expected: beide FAIL.
- [ ] **Step 3: Adresse anschließen** nach dem Muster von Gletscher (`id: 'eventplaner'`, `path: '/eventplaner'`, `aliases: []`, `featureId: 'event'`, `subs: null`, `noindex: !EV_LIVE`).
  - Titel „Eventplaner: dein Fest und das Wetter“, h1 „Plane dein Fest mit dem Wetter“.
  - Beschreibung „Hochzeit, Grillabend oder etwas anderes: Ablauf, Wetter je Programmpunkt, Aufgaben und Plan B für Orte in Deutschland, Österreich und der Schweiz.“
  - Lead: „Sag, was du planst, wo und wann. Der Eventplaner von buscosun zeigt für jeden Programmpunkt, ob das Wetter passt, was du sonst tun kannst und wie genau die Vorhersage zu diesem Zeitpunkt schon ist. Ohne Konto, gespeichert nur in deinem Browser.“
  - `EventRoute` lädt `EvPage` nach und antwortet ohne Schalter mit `NotFoundRoute`. In `generate-seo.mjs` `flagGateScript('ev', EV_LIVE)`, Vorladen für `cdn.buscosun-data.com` und `EvPage`. In `netlify.toml` `/eventplaner` → `/eventplaner.html`.
- [ ] **Step 4: Kachel auf der Startseite.** `FEATURE.event` (`eyebrow: 'Eventplaner'`, `title: 'Passt das Wetter zu deinem Fest?'`), Klasse `tile-plan`, Bereich `['planen']`, nur mit `evFlagFrom()`, im Raster direkt hinter `{seaTile}`.
  - Sie geht als flacher Streifen über die ganze Rasterbreite (4, 3 oder 2 Spalten). So bleiben alle Reihen voll, und ohne Schalter ändert sich nichts. Reihenfolge: Tablet `order: 10` nach Seewetter, Telefon `order: 4` nach Tourenplanung.
  - Inhalt: links Kennwort, Titel und „Hochzeit, Grillabend oder etwas anderes: Ablauf, Wetter und Plan B an einem Ort.“, rechts ein gezeichnetes Tagesband (Himmel von hell zu dunkel, drei Programmpunkte, ein blauer Regenstreifen). Am Telefon steht das Band unter dem Text. Bewegung höchstens wie bei den Nachbarn und aus bei `prefers-reduced-motion`. Keine Daten laden.
  - Dazu: `TOOL_TILE_COUNT = 13` und Abzug ohne Schalter, Paletteneintrag `13` „Eventplaner“ / „Ablauf · Wetter · Plan B“, Link im Fuß, Zeichen in der Leiste (Kalenderblatt mit Sonne, Strich wie die übrigen), `rememberEvFlag` beim Öffnen. Ohne Schalter fehlt alles davon.
- [ ] **Step 5: Rahmen und Start.** `EvPage` nach `AbShell`: Leiste, Kopf mit Zeichen, Titel und Teilen-Platz, am Rechner Reiter oben, am Telefon unten (Tag, Ablauf, Aufgaben, Plan B; erst mit Plan). Änderungen speichern sofort; `evSave === false` zeigt „Dieser Plan wird nicht gespeichert“. `EvStart` wie in der Spec: Satz mit drei antippbaren Wörtern, Auswahl darunter, „Plan zeigen“, „Deine Pläne“.
  - Die App merkt sich keinen zuletzt benutzten Ort. Vorbelegt wird der Ort des letzten Plans, sonst der erste Favorit, sonst leer.
  - Texte: „Der Eventplaner kennt nur Orte in Deutschland, Österreich und der Schweiz.“ · „Dein Standort ist nicht freigegeben. Such den Ort über seinen Namen.“ · Unbekannte Plan-Kennung in der Adresse: „Diesen Plan gibt es in diesem Browser nicht“, Weg zum Start.
- [ ] **Step 6: Bestehen sehen.** Run: `npm run verify:event`, `npm run verify:routing`, `npm run typecheck`. Expected: alle ok. `verify:routing` braucht für die Shells einen frischen `npm run build`.
- [ ] **Step 7: Ansehen** auf `http://localhost:5173/?ev=1` und `/eventplaner?ev=1`, 1440×900, 900×1200 und 390×844: Kachel füllt ihre Reihe, keine Lücke im Raster, Start bedienbar mit Tastatur und Finger. Mit `?ev=0` sieht die Startseite aus wie vorher.
- [ ] **Step 8: Commit** `feat(event): page, start sentence and tile on the start page, behind ?ev=1`

---

### Task 8: Ablauf

**Files:**
- Create: `src/event/evBand.ts`, `src/event/EvBand.tsx`, `src/event/EvPoint.tsx`
- Modify: `src/event/EvPage.tsx`, `src/event/ev.css`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: `EvViewProps`, Tasks 1 bis 3, `evSun`, `useEvWarnings`, `useEvUsual`.
- Produces: `evRange(points: readonly EvPoint[]): [number, number]` · `evDrag(start: number, hours: number, deltaPx: number, pxPerHour: number): number` · `evLanes(points: readonly EvPoint[]): Record<string, { lane: number; of: number }>` · `EvBand(props: EvViewProps)` · `EvPoint(props: EvViewProps & { id: string; onClose: () => void })`

- [ ] **Step 1: Failing test**

```ts
ok('band: 8 to 24, grows to 0 and 30', evRange([Pt(18, 2)]).join() === '8,24' && evRange([Pt(6.5, 1), Pt(23, 3.5)]).join() === '6,27' && evRange([]).join() === '8,24');
ok('band: drag snaps to half hours and stays inside', evDrag(18, 2, 30, 44) === 18.5 && evDrag(18, 2, 9, 44) === 18 && evDrag(18, 2, 9999, 44) === 28 && evDrag(18, 2, -9999, 44) === 0);
const L = evLanes([Pt(14, 2, 'out', 'a'), Pt(15, 2, 'out', 'b'), Pt(18, 1, 'out', 'c')]);
ok('band: overlapping side by side', L.a.of === 2 && L.b.of === 2 && L.a.lane !== L.b.lane && L.c.of === 1, L);
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, Modul `evBand` nicht gefunden.
- [ ] **Step 3: `evBand.ts` umsetzen**, dann Step 1 erneut: alle ok.
- [ ] **Step 4: Band bauen.** Bis 899 px senkrecht mit 44 px je Stunde, ab 900 px waagrecht. Getrennte Spuren für Wetter und Licht. Ziehen nur am Griff mit Pointer Events und `touch-action: none` allein auf dem Griff; am Ende genau ein Rückgängig-Schritt. Über dem Band: Antwortsatz, knappe und heikle Punkte, amtliche Warnungen wörtlich mit Absender und Link auf `/warnungen`, „Beste Zeit finden“, „Rückgängig“, Genauigkeit der Stufen und Stand der Vorhersage. Über 14 Tage: übliche Spanne mit Station und Entfernung, ohne Urteil. Ohne Station: „Für diesen Ort gibt es keine passende Messreihe in der Nähe.“ Bei `failed`: „Die Vorhersage lädt gerade nicht“ und „Noch einmal laden“.
- [ ] **Step 5: Feld zum Punkt bauen** wie in der Spec (Name, Wetter, Rat, Vorschlag als Knopf, Beginn und Dauer mit Plus und Minus, Draußen / Im Zelt / Drinnen, Entfernen). Grüner Streifen aus `evGoodStarts`. Am Telefon Blatt von unten, am Rechner unter dem Band. Escape schließt, der Fokus kehrt zum Punkt zurück.
- [ ] **Step 6: Prüfen und ansehen.** Run: `npm run verify:event`, `npm run typecheck`. Dann 390×844 und 1440×900: nahes Datum, gemischte Stufen, Datum im Juni, überlappende Punkte, leeres Programm. Seite scrollt neben dem Griff normal.
- [ ] **Step 7: Commit** `feat(event): the day as a band with weather, light and programme`

---

### Task 9: Tag, Aufgaben und Plan B

**Files:**
- Create: `src/event/EvDay.tsx`, `src/event/EvTasks.tsx`, `src/event/EvPlanB.tsx`, `src/event/evSave.ts`
- Modify: `src/event/EvPage.tsx`, `src/event/evPlan.ts`, `src/event/ev.css`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: `EvViewProps`, `evDayRow`, `evBestDay`, `evTasks`, `evToggle`, `evIcs`, `evTip`.
- Produces: `EvDay`, `EvTasks`, `EvPlanB` (je `(props: EvViewProps)`) · `evIndoors(points: readonly EvPoint[], ids: readonly string[]): EvPoint[]` und `evMessage(plan: EvPlan, ids: readonly string[]): string` in `evPlan.ts` · `evSaveFile(data: string, type: string, name: string): void` in `evSave.ts` (wie `src/route/TourDetail.tsx:522`)

- [ ] **Step 1: Failing test**

```ts
const two = [Pt(18, 2, 'out', 'a'), Pt(20, 2, 'tent', 'b')];
ok('plan B: only the named points go inside', evIndoors(two, ['a']).map((p) => p.spot).join() === 'in,tent');
ok('plan B: message', evMessage({ ...plan(two), alt: 'Gasthaus am Hafen' }, ['a', 'b']) === 'Grillabend am Sa, 9. Januar: Wegen des Wetters sind wir bei a und b drinnen, Gasthaus am Hafen. Die Uhrzeiten bleiben.'
  && evMessage(plan(two), ['a']) === 'Grillabend am Sa, 9. Januar: Wegen des Wetters sind wir bei a drinnen. Die Uhrzeiten bleiben.'
  && evMessage(plan(two), []) === 'Grillabend am Sa, 9. Januar: Es bleibt alles wie geplant.');
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, `evIndoors` fehlt.
- [ ] **Step 3: Beide Funktionen umsetzen**, dann Step 1 erneut: alle ok.
- [ ] **Step 4: `EvDay`.** 14 Zeilen am Telefon, 14 Säulen am Rechner, mit Höchstwert, Regenrisiko, Zeichen und Wort; „grob“ ab `coarse`. Oben bester Tag mit „Diesen Tag nehmen“ (rückgängig machbar), Schalter „Nur Samstag und Sonntag vorschlagen“ anfangs an. Über 14 Tage entfernt: was üblich ist und „Die erste Vorhersage gibt es am {Datum}“.
- [ ] **Step 5: `EvTasks`.** Gruppen nach Datum, zuerst „Jetzt“, Stichtag hervorgehoben, Zähler „2 von 8 erledigt“, eigene Aufgabe (höchstens 80 Zeichen) anlegen und löschen, „In meinen Kalender“ lädt `buscosun-<datum>.ics`.
- [ ] **Step 6: `EvPlanB`.** Grenzen als Satz „Ab Böen von 50 km/h oder 40 % Regenrisiko geht es nach drinnen.“, Plus und Minus erst nach „Grenzen ändern“, darunter „Das sind Vorgaben, keine amtlichen Sicherheitswerte.“ und mit Zelt „Was dein Zelt aushält, sagt der Verleiher.“ Feld „Wohin ihr ausweicht“, heikle Punkte oben, „Plan B übernehmen“ stellt genau diese auf drinnen. Nach dem Übernehmen nennt die Nachricht weiter die umgestellten Punkte. Scheitert das Kopieren, wird der Text markiert.
- [ ] **Step 7: Prüfen und ansehen.** Run: `npm run verify:event`, `npm run typecheck`. Dann 390×844 und 1440×900, nah und im Juni. Die `.ics` in einem Kalender öffnen: Umlaute, Uhrzeit, ganztägige Aufgaben stimmen.
- [ ] **Step 8: Commit** `feat(event): day comparison, tasks and plan B`

---

### Task 10: Teilen, Gästeansicht und der Tag selbst

**Files:**
- Create: `src/event/EvShare.tsx`
- Modify: `src/event/EvPage.tsx`, `src/event/EvBand.tsx`, `src/event/evPlan.ts`, `src/router/pages/EventRoute.tsx`, `src/event/ev.css`
- Test: `scripts/verify-event.ts`

**Interfaces:**
- Consumes: `evEncode`, `evDecode`, `evShareUrl`, `evReadSeen`, `evWriteSeen`, `evSeen`, `evChanges`, `useEvRain`, `evRainText`, `evIcs`, `evSaveFile`.
- Produces: `evLater(points: readonly EvPoint[], dateISO: string, nowMs: number): EvPoint[]` in `evPlan.ts` · `EvShare(props: { plan: EvPlan; onClose: () => void })` · `EvBand` bekommt `readOnly?: boolean`

- [ ] **Step 1: Failing test**

```ts
ok('today: only what has not begun moves', evLater([Pt(16, 2, 'out', 'a'), Pt(18, 2, 'out', 'b'), Pt(28, 2, 'in', 'c')], D, evMs(D, 17)).map((p) => p.start).join() === '16,19,28');
```

- [ ] **Step 2: Scheitern sehen.** Run: `npm run verify:event`. Expected: FAIL, `evLater` fehlt.
- [ ] **Step 3: `evLater` umsetzen**, dann Step 1 erneut: alle ok.
- [ ] **Step 4: Teilen.** Eigenes Blatt statt `ShareButton` (der liest nur Adressen aus `shareAdapters.ts`): Gerätedialog, sonst Link kopieren. Dabei steht „Der Link zeigt den Plan von jetzt. Änderst du etwas, schick ihn neu.“ und „Deine Aufgaben werden nicht geteilt.“
- [ ] **Step 5: Gästeansicht** bei `#p=`: Band ohne Griffe, frisches Wetter, Ort zum Ausweichen, „In meinen Kalender“ (nur das Event), „Eigenen Plan machen“. Nichts wird gespeichert. Ist das Event vorbei: „Dieses Event ist vorbei“. Kaputt: „Dieser Link ist unvollständig“ und Weg zum Start.
- [ ] **Step 6: Tag selbst und Änderungen.** Radarzeile mit „Radar“ benannt, Aktualisierung alle 5 Minuten nur bei sichtbarer Seite. „Alles eine Stunde später“ nur bei `kind: 'ahead'` mit Regen und noch nicht begonnenen Punkten. „Seit {Tag, Uhrzeit} geändert“ aus `evChanges`; der neue Stand wird erst geschrieben, wenn die Vorhersage da ist und der alte mindestens 6 Stunden alt ist.
- [ ] **Step 7: Prüfen und ansehen.** Run: `npm run verify:event`, `npm run typecheck`. Link in einem privaten Fenster öffnen; in den Netzwerkanfragen taucht der Teil hinter `#` nicht auf.
- [ ] **Step 8: Commit** `feat(event): share link, guest view, radar on the day`

---

### Task 11: Abschluss

**Files:**
- Modify: `budget.json` (nur falls überschritten), `docs/superpowers/specs/2027-01-01-eventplaner-design.md` (Status)

- [ ] **Step 1: Alles prüfen.** Run nacheinander: `npm run build` (enthält Typen, SEO- und Routenprüfung), `npm run verify:event`, `npm run verify:share`, `npm run budget`. Expected: alle Exit 0. Überschreitet nur `totalJs` die 2472 KB, Grenze von Hand auf den gemessenen Wert plus höchstens 3 KB heben und in `note` vorn begründen. Steigt `eagerJs` über 118, den Grund beheben statt die Grenze zu heben.
- [ ] **Step 2: Durchgehen** bei 390×844 und 1440×900: Start → Plan → Punkt verschieben → beste Zeit → Rückgängig → Tag wechseln → Aufgabe abhaken → Plan B übernehmen → teilen → Gästeansicht. Je ein Ort in DE, AT, CH. Ohne Netz bleiben Plan und Aufgaben bedienbar. Nur mit Tastatur einmal durch. Bilder aller Bereiche an Jan.
- [ ] **Step 3: Commit** `feat(event): budget note and approved design`
- [ ] **Step 4: An Jan übergeben:** Ziehen auf einem echten Telefon ausprobieren. Danach entscheidet Jan über Hochladen und über `EV_LIVE = true`.
