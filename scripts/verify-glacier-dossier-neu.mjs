#!/usr/bin/env node
/**
 * verify-glacier-dossier-neu.mjs — Phase GD (`audit/gletscher-dossier-neu.md`): the new dossier (`GlacierDossier.tsx`). No network, no browser.
 *
 *   A  flag: new dossier by default, `?gldos=0` brings the former one back, both from the same JSX in the page
 *   B  snow: depth at the run hour and at the end of a day, interpolation by elevation, stale or missing runs say why, negative control
 *   C  thaw: elevations over 0 °C from the SAME three model heights as the printed values, inversion included
 *   D  earlier outlines: labels at the end of the lost tongue, area with holes, still picture and its lines agree
 *   E  nothing left out: every former building block stands in the new page; one map, no shader, no new tile host
 *   F  wording: origin on every value, "berechnet, noch nicht nachgemessen", no verdict on passability, no single year for a projection
 *   G  layout: container widths for desktop, tablet and phone, touch targets, former components keep their own look
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-glacier-dossier-neu.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as V from '../src/glacier/glacierDossierView.ts';
import { glacierDossierFrom } from '../src/glacier/glacierFlag.ts';
import { glacierForbiddenWords } from '../src/glacier/glacierContract.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const checks = [];
const add = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const page = code(src('src/glacier/GlacierPage.tsx')), dos = code(src('src/glacier/GlacierDossier.tsx')), pan = code(src('src/glacier/GlacierDossierPanels.tsx'));
const map = code(src('src/glacier/GlacierSheetMap.tsx')), css = src('src/glacier/glacierDossier.css');

// A — flag
add('A1 Ohne Angabe gilt das neue Dossier, `?gldos=0` das bisherige, `?gldos=1` das neue auch bei ausgeschaltetem Schalter', glacierDossierFrom('') === true && glacierDossierFrom('?gldos=0') === false && glacierDossierFrom('?gldos=1', false) === true && glacierDossierFrom('', false) === false);
add('A2 Die Seite lädt je nach Schalter eine der zwei Dateien nach (kein fester Import)', /NEW_DOSSIER \? import\('\.\/GlacierDossier'\) : import\('\.\/GlacierBrief'\)/.test(page) && !/^import GlacierDossier /m.test(page));

// B — snow
const zeros = Array(14).fill(0), ramp = Array.from({ length: 14 }, (_, i) => i);
const row = { id: 'gl_x', f: 'own', z: [2000, 3000, 4000], hs: [40, 200, 300], hsd: [ramp.map((i) => 40 + i), ramp.map((i) => 200 + 10 * i), ramp.map((i) => 300 + 10 * i)], hnd: [zeros, ramp.map((i) => (i === 3 ? 37 : 1)), zeros], swe: [10, 60, 90], hn: [0, 0, 0] };
add('B1 Schneehöhe: ohne Tag der Stand zum Lauf, mit Tag der Stand am Ende dieses Tages', String(V.packDepth(row, null)) === '40,200,300' && String(V.packDepth(row, 5)) === '45,250,350', V.packDepth(row, 5));
add('B2 Zwischen den drei Höhen linear, darüber und darunter der Randwert', near(V.atElevation(row.z, [0, 100, 300], 2500), 50) && near(V.atElevation(row.z, [0, 100, 300], 3500), 200) && V.atElevation(row.z, [0, 100, 300], 1000) === 0 && V.atElevation(row.z, [0, 100, 300], 9000) === 300);
const T0 = Date.UTC(2026, 11, 28, 17), doc = { run: '2026122817', runAt: new Date(T0).toISOString(), glaciers: [row] };
const fresh = V.packView(doc, 'gl_x', T0 + 3 * 3600e3), stale = V.packView(doc, 'gl_x', T0 + 19 * 3600e3), none = V.packView(doc, 'gl_y', T0 + 3600e3);
add('B3 Frischer Lauf: Zeile mit dem Satz „noch nicht nachgemessen“; älter als 18 Stunden oder ohne Zeile: ein Grund, keine Zahl', fresh && 'row' in fresh && /nicht nachgemessen/.test(fresh.note) && stale && 'why' in stale && none && 'why' in none, JSON.stringify({ stale, none }));
const late = V.packView({ ...doc, glaciers: [{ ...row, from: '2026-12-20' }] }, 'gl_x', T0 + 3 * 3600e3);
add('B3b Beginnt die Rechnung eines Gletschers später als die der anderen, steht der Grund mit Datum da, nicht die zu kleine Schneehöhe', late && 'why' in late && /20\.12\./.test(late.why), JSON.stringify(late));
add('B4 Lädt noch ist nicht dasselbe wie fehlt', V.packView(undefined, 'gl_x', T0) === null && 'why' in V.packView(null, 'gl_x', T0));
add('B5 Zentimeter unter 1 m, darüber Meter; Neuschnee unter 1 cm ist keine Zahl', V.cmText(76) === '76 cm' && V.cmText(250) === '2,5 m' && V.newSnowText(0.4, 6) === 'Spuren möglich' && V.newSnowText(0.4, 0.2) === 'keiner' && V.newSnowText(17.4, null) === '17 cm');
add('B7 Vergleich mit einer Station nur innerhalb der Höhen des Gletschers, dort zwischen den Modellhöhen gerechnet; darüber und darunter keine Zahl', near(V.packAtStation(row, 2500), 120) && V.packAtStation(row, 1999) === null && V.packAtStation(row, 4001) === null && V.packAtStation(row, 2000) === 40);
{
  const cli = code(src('src/glacier/glacierClient.ts')), fn = cli.slice(cli.indexOf('function loadSnowpack'), cli.indexOf('function loadSnowpack') + 900);
  add('B8 Die Seite liest nur die Rechnung ohne Niederschlagsfaktor (`snowpack/open/`) und nimmt nichts anderes: fehlt sie, steht dort ein Grund, nie der Wert mit Faktor', /glacierSnowpackOpenRunPath\(run\)/.test(fn) && /rules\.precip\.rule === 'open' \? d : null/.test(fn) && !/glacierSnowpackRunPath/.test(cli));
}
add('B9 Was gemeint ist, steht bei der Zahl: offenes Gelände auf dieser Höhe, auf dem Gletscher im Mittel mehr; die Station im Umriss steht groß mit Messung und Rechnung, ohne zu behaupten, dass sie auf Eis steht', /offenes Gelände auf dieser Höhe/.test(V.SNOW_MEANING) && /im Mittel mehr, je nach Wind und Lawinen/.test(V.SNOW_MEANING) && /\{` \$\{SNOW_MEANING\}`\}/.test(pan) && /stations\?\.from === 'outline' && st\.km === 0/.test(pan) && /innerhalb des Gletscherumrisses\. Ob sie auf Eis steht/.test(pan) && !/Wind verteilt Schnee sehr ungleich/.test(pan));
add('B10 Die Überschrift sagt nicht „auf dem Eis“: die Zahl gilt für offenes Gelände', V.snowHeading(row) === 'Bis zu 3,0 m Schnee im offenen Gelände' && [null, row, { ...row, hs: [0, 0, 0] }, { ...row, hs: [0, 50, 90] }].every((r) => !/auf dem (Eis|Gletscher)/.test(V.snowHeading(r))), V.snowHeading(row));
const days = V.dossierDays(T0);
add('B6 Der Satz oben nennt den nächsten Tag mit deutlich Neuschnee beim Namen, nicht den kleinen Wert davor', days[3].long === 'Donnerstag' && /Donnerstag/.test(V.leadSentence(null, row, days, 0) ?? '') && /37 cm/.test(V.leadSentence(null, row, days, 0) ?? ''), V.leadSentence(null, row, days, 0));

// C — thaw
const z3 = [1725, 3147, 4125];
const warm = V.thawBands(z3, [0.5, -4.3, -5], 1639, 4119);
add('C1 Aletsch am 28.12.2026: nur unten über 0 °C, Grenze zwischen Zunge und Mitte (nicht die 2.487 m des Schmelzlaufs)', warm.length === 1 && warm[0][0] === 1639 && warm[0][1] > 1725 && warm[0][1] < 2000 && V.thawText(warm, 1639, 4119) === 'Über 0 °C bis rund 1.870 m', V.thawText(warm, 1639, 4119));
const inv = V.thawBands(z3, [-2, 3, -4], 1639, 4119);
add('C2 Kaltluft im Tal: warmes Band in der Mitte, Text nennt beide Grenzen', inv.length === 1 && inv[0][0] > 1725 && inv[0][1] < 4125 && /^Über 0 °C zwischen /.test(V.thawText(inv, 1639, 4119)), JSON.stringify(inv));
add('C3 Überall kalt, überall warm, unten und oben warm', V.thawText(V.thawBands(z3, [-1, -2, -3], 1639, 4119), 1639, 4119) === 'Überall unter 0 °C' && V.thawText(V.thawBands(z3, [5, 4, 3], 1639, 4119), 1639, 4119) === 'Überall über 0 °C' && V.thawBands(z3, [2, -2, 2], 1639, 4119).length === 2);
add('C4 Profil und Farbe auf der Karte rechnen mit dem Tageshöchstwert des Wetterlaufs; die Karte „Friert es“ mit seinem Tiefstwert an der Zunge', /thawBands\(row\.z, row\.tx\.map/.test(pan) && /wx\.row\.tx\.map\(\(v\) => v\[day\]\)/.test(dos) && /tongueMin=\{wx\?\.row\.tn\[0\]/.test(dos));

// D — earlier outlines
const sq = (x0, y0, x1, y1, hole) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], ...(hole ? [hole] : [])] });
const dense = (x0, y0, x1, y1, n = 40) => { const r = []; const L = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]; for (let i = 0; i < 4; i++) for (let k = 0; k < n; k++) r.push([L[i][0] + ((L[i + 1][0] - L[i][0]) * k) / n, L[i][1] + ((L[i + 1][1] - L[i][1]) * k) / n]); r.push(L[0]); return { type: 'Polygon', coordinates: [r] }; };
const now = dense(8, 46.5, 8.02, 46.55), e73 = dense(8, 46.48, 8.02, 46.55), e50 = dense(8, 46.45, 8.02, 46.55);
const T = V.yearTips([{ year: 1850, geometry: e50, colour: '#a' }, { year: 1973, geometry: e73, colour: '#b' }], now, [now], 2023);
const lat = Object.fromEntries(T.tips.map((t) => [t.year, t.lat]));
add('D1 Die Jahre stehen am Ende der verlorenen Zunge und folgen dem Rückzug talaufwärts', near(lat[1850], 46.45, 1e-9) && near(lat[1973], 46.48, 1e-9) && near(lat[2023], 46.5, 1e-9) && near(T.retreatKm, 5.57, 0.05), JSON.stringify(T));
add('D2 Ohne früheren Umriss keine Beschriftung', V.yearTips([], now, [now], 2025).tips.length === 0);
const a = V.areaKm2(sq(8, 46, 8.01, 46.01)), h = V.areaKm2(sq(8, 46, 8.01, 46.01, [[8.002, 46.002], [8.008, 46.002], [8.008, 46.008], [8.002, 46.008], [8.002, 46.002]]));
add('D3 Fläche in km², Löcher abgezogen', near(a, 0.86, 0.02) && near(h / a, 0.64, 0.01), `${a} ${h}`);
const pic = V.stillPicture([8, 46.45, 8.02, 46.5], 1440, 760), c = pic.xy(8.01, 46.475), p0 = pic.xy(pic.box[0], pic.box[3]);
add('D4 Standbild: Ausschnitt im Seitenverhältnis des Bildes, Linien und Bild haben denselben Bezug (obere linke Ecke = 0/0, Mitte = Mitte)', near(c[0], 720, 1) && near(c[1], 380, 1.5) && near(p0[0], 0, 0.5) && near(p0[1], 0, 0.5) && /bboxSR=3857/.test(pic.url) && /size=1440(,|%2C)760/.test(pic.url), `${c} ${p0} ${pic.url}`);
add('D5 „Verlorene Fläche“ zieht das heutige Eis ALLER Gletscher der Region ab', /ice: outlines\.all/.test(dos) && /destination-out/.test(map));
add('D6 Zusammengewachsene Umrisse tragen einen Stern und den Hinweis, dass die Fläche nicht vergleichbar ist', /shared \? ' \*'/.test(dos) && /nicht direkt vergleichbar/.test(dos));

// E — nothing left out
const blocks = ['TabHeute', 'TabSaison', 'TabTour', 'TabLangzeit', 'TabQuellen', 'GlacierWeatherCard', 'GlacierSnowLadder', 'GlacierStationsHeute', 'GlacierSatImagery', 'ShareButton'];
const missing = blocks.filter((b) => !new RegExp(`<${b}[ \\n]`).test(dos));
add(`E1 Funktionserhalt: alle bisherigen Bausteine stehen im neuen Dossier (${blocks.length})`, missing.length === 0, missing.join(', '));
add('E2 CSV, Folgen, eigene Seite, Zur Karte, Gletscher wechseln, 3D, Regler, Schneegrenze und Zeitpunkt sind bedienbar', ['seriesCsv(', 'onFollow', 'onOpenSheet', 'onBack', 'onSwitch', "v: '3d'", 'Vorher – nachher', 'Schneegrenze', 'label="Zeitpunkt"'].every((x) => dos.includes(x)));
add('E3 Eine einzige Karte je Dossier, auch groß; kein eigener Shader, keine eigene Ebene', (dos.match(/<GlacierSheetMap /g) ?? []).length === 1 && !/type: 'custom'|gl\.createShader|onBeforeCompile/.test(map + dos + pan));
const hosts = [...new Set([...(src('src/glacier/glacierDossierView.ts') + dos + pan).matchAll(/https:\/\/([^/'"`]+)/g)].map((m) => m[1]))].sort();
add('E4 Kein neuer Bild-Anbieter: nur Esri für das Standbild, sonst reine Verweise', hosts.join() === 'lawinen.report,server.arcgisonline.com,www.alpenvereinaktiv.com', hosts);
add('E5 Ohne `extra` bleibt die Karte die alte (Vergrößern-Knopf, Drehknöpfe, keine neuen Ebenen)', /gated && !extra && <ExpandButton/.test(map) && /!rotCtl\.current && !latest\.current\.extra/.test(map) && /if \(latest\.current\.extra\) \{\n\s+const px/.test(map));
add('E6 Die übrige Seite ist in der großen Ansicht nicht erreichbar, der Fokus kehrt zurück', /c\.inert = true/.test(dos) && /c\.inert = false/.test(dos) && /opener\.current\?\.focus/.test(dos));

// F — wording
const said = [...(dos + pan + code(src('src/glacier/glacierDossierView.ts'))).matchAll(/'([^'\n]*[a-zäöü]{3}[^'\n]*)'|>([^<>{}\n]{4,})</g)].map((m) => m[1] ?? m[2]).join('\n');
add('F1 Kein verbotenes Wort (Urteil über Begehbarkeit oder Sicherheit)', glacierForbiddenWords(said).length === 0, glacierForbiddenWords(said));
add('F1n Gegenprobe: der Wortprüfer schlägt an', glacierForbiddenWords('Der Gletscher ist sicher begehbar').length > 0);
add('F2 „noch nicht nachgemessen“ steht bei Schneehöhe und Neuschnee, im Startbild und beim Antippen', /berechnet, nicht nachgemessen/.test(dos) && /noch nicht nachgemessen/.test(dos) && /Schneehöhe und Neuschnee sind \{note\}/.test(pan));
add('F3 Alle vier Herkunftszeichen haben Namen für Vorleseprogramme', /role="img" aria-label=\{l\}/.test(pan) && ['measured', 'model', 'satellite', 'official'].every((o) => css.includes(`.gl-nd-o.is-${o}`)));
add('F4 Zukunft: Spanne über Klimamodelle, Satz aus `projectionSentence`', /projectionSentence\(proj!\)/.test(pan) && /Spanne über 12 Klimamodelle/.test(pan));

// G — layout
add('G1 Das Dossier misst seine eigene Breite: Stufen 900, 760 und 640 px', /container: nd \/ inline-size/.test(css) && [900, 760, 640].every((w) => css.includes(`@container nd (max-width: ${w}px)`)));
add('G2 Schaltflächen in Karte und Leiste mindestens 44 px hoch', /\.gl-nd-tog \{ min-height: 44px/.test(css) && /\.gl-nd-zoom button \{ width: 44px; height: 44px/.test(css) && /\.gl-nd-nav button \{ flex: none; min-height: 48px/.test(css));
add('G3 Bisherige Bausteine in den Aufklappern behalten ihr Aussehen (keine Regel auf jede `section`, jedes `h2`, jeden `button`)', !/^\s*\.gl-nd (section|h2|button|svg text)\b/m.test(css) && /:where\(\.gl-nd\) button/.test(css));
const open = [...css.matchAll(/^\s*([^@{}\n/][^{}\n]*)\{/gm)].map((m) => m[1].trim()).filter((s) => !/gl-nd|is-neu|is-drawer|has-bar/.test(s));
add('G5 Schräge Kamera: Mittelpunkt eingefroren, kein `setZoom`, Gelände nur einmal gesetzt, Abstand begrenzt (sonst steht sie bei kleinen steilen Gletschern im Berg)', /TILTED_MAX_ZOOM = 14\.2/.test(map) && !/map\.setZoom\(/.test(map) && (map.match(/freezeElevation: true/g) ?? []).length >= 5 && /!latest\.current\.extra \|\| !map\.getTerrain\(\)\) map\.setTerrain/.test(map) && /setCenterClampedToGround\(true\)/.test(map));
add('G6 Kleine Flächen: Achse und Balken zeigen genug Stellen, gesperrte Farben nennen den Grund im Text', /const dec = step >= 1/.test(pan) && !/className="is-v">\{fmt1/.test(pan) && /darum fehlen die Farben/.test(dos));
add('G4 Jede Regel gilt nur für das neue Dossier, die alte Seite bleibt unberührt', open.length === 0, open.join(' | '));

const failed = checks.filter((x) => !x.ok);
for (const x of checks) console.log(`${x.ok ? 'OK  ' : 'FAIL'} ${x.name}${x.ok ? '' : `\n       ${x.detail}`}`);
console.log(`\nverify:glacier-dossier-neu ${checks.length - failed.length}/${checks.length}`);
process.exit(failed.length ? 1 : 0);
