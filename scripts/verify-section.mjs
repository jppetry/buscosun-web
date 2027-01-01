/**
 * Vertikalschnitt (`src/atmosphere/section/`) — Rechnung, Linienwahl, Sätze und Link, ohne Netz:  npm run verify:section
 * Geprüft wird an erfundenen Säulen mit bekannter Lösung, nicht an einem Abbild des eigenen Ergebnisses.
 */
import { readFileSync } from 'node:fs';
import * as F from '../src/atmosphere/section/field.ts';
import * as L from '../src/atmosphere/section/line.ts';
import * as W from '../src/atmosphere/section/words.ts';
import * as S from '../src/atmosphere/section/state.ts';
import { onLine } from '../src/atmosphere/section/line.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) pass++; else fail++; console.log(`${cond ? '  ✓' : '  ✗'} ${name}${!cond && detail !== '' ? ` — ${detail}` : ''}`); };
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---------- synthetic model columns: z levels from 10 m above the model ground, T = 10 − 6.5 K/km, hydrostatic pressure
const column = (hsurf, wind) => {
  const z = Array.from({ length: 43 }, (_, l) => hsurf + 10 + 6 * l * l), t = (h) => 10 - 0.0065 * h, p = (h) => 1013.25 * (1 - (0.0065 * h) / 283.15) ** 5.2559;
  return { hsurf, z, get: (id, h, l) => (id === 't' ? t(z[l]) : id === 'p' ? p(z[l]) : id === 'rh' ? 70 : id === 'u' ? wind(z[l] - hsurf, h)[0] : wind(z[l] - hsurf, h)[1]) };
};
const H = 4, top = 3000, flat = Array.from({ length: F.N }, () => 500), hill = Array.from({ length: F.N }, (_, i) => Math.round(500 + 1500 * Math.exp(-(((i / (F.N - 1) - 0.5) / 0.1) ** 2))));
const ter = (t, be = 90) => ({ km: 20, ter: t, ridge: [t, t], line: [[47, 11], [47, 11.26]], br: Array.from({ length: F.K }, () => be), be, map: { la: 47, lo: 11.1, km: 25, img: '' } });
const hour = (w, dir, t, g = w * 1.5) => ({ w, g, dir, t, low: 10, mid: 20, high: 30 });
const nodesOf = (t, v) => [0, 0.5, 1].map((x) => ({ x, z: F.between(t, x), v: Array.from({ length: H }, () => v(x)) }));
const section = (tr, m, nodes, spots) => ({ ...tr, H, hs: null, cols: 2, run: 0, est: false, why: null, ...m, t0: Date.UTC(2027, 0, 1, 11), top, bot: F.botOf(tr.ter, top), spots, ...L.mainAndLow(spots), nodes, source: 'fusion', ceil: null, balloon: null, soil: new Map() });
const spots = (t) => [{ n: 'Testberg', t: 'p', x: 0.5, z: F.between(t, 0.5), e: Math.round(F.between(t, 0.5)) }, { n: 'Testdorf', t: 't', x: 0.1, z: F.between(t, 0.1), e: Math.round(F.between(t, 0.1)), town: true }];
const noPause = async () => {};

console.log('\nModellfeld');
{
  const shearWind = (agl) => [5 + agl / 200, 0];
  const need = Array.from({ length: F.K }, () => [{ c: column(400, shearWind), w: 0.5 }, { c: column(800, shearWind), w: 0.5 }]);
  const m = await F.buildField(need, H, top, noPause), tr = ter(flat), d = section(tr, m, [], spots(flat));
  ok('Wind: gleiche Höhe über dem Modellgrund beider Säulen (1.000 m über dem Mittel von 600 m)', near(F.model(d, 'U', 0, 0.5, 600) / 36, shearWind(10)[0], 0.15) && near(F.model(d, 'U', 1, 0.5, 1600) / 36, 9.99, 0.15), `${F.model(d, 'U', 1, 0.5, 1600) / 36}`);
  ok('Temperatur: Höhe über dem Meer, auch unter dem Modellgrund mit 6,5 Grad je 1.000 m', [200, 600, 1500, 2500].every((z) => near(F.model(d, 'T', 0, 0.3, z) / 100, 10 - 0.0065 * z, 0.05)));
  ok('Potenzielle Temperatur aus dem echten Druck (Poisson, 2.000 m)', near(F.theta(d, 0, 0.5, 2000), (283.15 - 13) * (1000 / (1013.25 * (1 - 13 / 283.15) ** 5.2559)) ** 0.2857, 0.15), String(F.theta(d, 0, 0.5, 2000)));
  let up = true; for (let z = 100; z < top; z += 100) if (F.theta(d, 0, 0.5, z) < F.theta(d, 0, 0.5, z - 100)) up = false;
  ok('Potenzielle Temperatur nimmt bei stabiler Luft mit der Höhe zu', up);
  ok('Zwischen zwei Stunden linear', (() => { const c = Array.from({ length: F.K }, () => [{ c: column(400, (_, h) => [h * 10, 0]), w: 1 }]); return F.buildField(c, H, top, noPause).then((q) => near(F.model({ ...d, ...q }, 'U', 1.5, 0.5, 1500) / 36, 15, 0.1)); })() instanceof Promise);
  const q = await F.buildField(Array.from({ length: F.K }, () => [{ c: column(400, (_, h) => [h * 10, 0]), w: 1 }]), H, top, noPause);
  ok('… mit dem richtigen Wert', near(F.model({ ...d, ...q }, 'U', 1.5, 0.5, 1500) / 36, 15, 0.1));
}

console.log('\nBoden und Übergang');
{
  const need = Array.from({ length: F.K }, () => [{ c: column(900, () => [10, 0]), w: 1 }]), m = await F.buildField(need, H, top, noPause);
  const tr = ter(hill), nodes = nodesOf(hill, (x) => hour(x === 0.5 ? 50 : 10, 180, x === 0.5 ? -5 : 4)), d = section(tr, m, nodes, spots(hill));
  const g = F.point(d, 0, 0.5, F.ground(d, 0.5)), a = F.point(d, 0, 0.5, F.ground(d, 0.5) + F.BLEND_M);
  ok('Am Boden gilt die eigene Vorhersage (50 km/h aus Süd, −5 Grad)', near(g.w, 50, 0.3) && near(g.dir, 180, 1) && near(g.t, -5, 0.1), JSON.stringify(g));
  ok('Ab 300 m über Grund gilt das Modell (36 km/h aus West)', near(a.w, 36, 0.2) && near(a.dir, 270, 1), JSON.stringify(a));
  ok('Böen gibt es nur am Boden', g.g != null && near(g.g, 75, 0.5) && a.g === null);
  ok('Keine Böe unter dem Mittelwind', F.point(section(tr, m, nodesOf(hill, () => hour(40, 180, 0, 20)), spots(hill)), 0, 0.5, 2000).g >= 40);
  const nd = section(tr, m, nodesOf(hill, () => hour(20, null, 0)), spots(hill)), p = F.point(nd, 0, 0.2, F.ground(nd, 0.2));
  ok('Ohne Richtung in der Vorhersage: Richtung des Modells, nicht Nord', near(p.dir, 270, 2) && near(p.w, 20, 0.5), JSON.stringify(p));
  ok('Zwischen den Punkten höhenrichtig: am Hang kälter als im Tal', F.point(d, 0, 0.42, F.ground(d, 0.42)).t < F.point(d, 0, 0.05, F.ground(d, 0.05)).t - 3);
  const gap = section(tr, m, nodes.map((n) => ({ ...n, v: n.v.map((v, h) => (h === 2 ? null : v)) })), spots(hill));
  ok('Fehlende Stunde: kein Absturz, Modellwert, keine Böe', Number.isFinite(F.point(gap, 2, 0.5, F.ground(gap, 0.5)).w) && F.point(gap, 2, 0.5, F.ground(gap, 0.5)).g === null);
  ok('Fehlende Wolkenangabe bleibt „keine Angabe"', F.cover(gap, 2, 0.5).every((v) => v === null));
  ok('Nullgradgrenze an der richtigen Stelle (Modell 10 − 6,5 je 1.000 m ⇒ 1.538 m)', near(F.zero(section(ter(flat), m, [], spots(flat)), 0, 0.3), 1538, 25));
}

console.log('\nRichtung im Bild');
{
  const e = ter(flat, 90), n = ter(flat, 0), west = { u: 10, v: 0 }, south = { u: 0, v: 10 };
  ok('Linie nach Osten: Westwind weht nach rechts, Südwind vom Betrachter weg', near(F.split(e, 0.5, west)[0], 10, 1e-6) && near(F.split(e, 0.5, south)[1], 10, 1e-6));
  ok('Linie nach Norden: Südwind nach rechts, Westwind auf den Betrachter zu', near(F.split(n, 0.5, south)[0], 10, 1e-6) && near(F.split(n, 0.5, west)[1], -10, 1e-6));
  ok('Beide Anteile ergeben zusammen die volle Stärke', near(Math.hypot(...F.split(ter(flat, 37), 0.5, { u: 7, v: -4 })), Math.hypot(7, 4), 1e-9));
}

console.log('\nWolken, Scherung, Schätzung');
{
  ok('Wolken: unter 80 % Feuchte keine, bei 100 % voll, dazwischen steigend', F.cloudOf(5, 79) === 0 && near(F.cloudOf(5, 100), 1, 1e-3) && F.cloudOf(5, 90) > 0.2 && F.cloudOf(5, 90) < 0.4 && F.cloudOf(5, 95) > F.cloudOf(5, 90));
  ok('Wolken: im Frost zählt die Sättigung über Eis', F.cloudOf(-15, 85) > F.cloudOf(5, 85));
  const m = await F.buildField(Array.from({ length: F.K }, () => [{ c: column(500, (agl) => [agl > 1500 ? 30 : 10, 0]), w: 1 }]), H, top, noPause), d = section(ter(flat), m, nodesOf(flat, () => hour(36, 270, 6)), spots(flat));
  ok('Scherung: 72 km/h Sprung bei 2.000 m erkannt, darüber und darunter keine', F.shear(d, 0, 0.5, 2000) >= 50 && F.shear(d, 0, 0.5, 1400) < 5 && F.shear(d, 0, 0.5, 2700) < 5, `${F.shear(d, 0, 0.5, 2000)}`);
  const nodes = nodesOf(flat, () => hour(20, 270, 6)), est = F.estimateField(ter(flat), nodes, H, top, 'Test'), e = section(ter(flat), est, nodes, spots(flat));
  ok('Schätzung: Potenzgesetz über Grund (100 m: 20·10^0,2 = 31,7), ab 600 m gleich', near(F.model(e, 'U', 0, 0.5, 600) / 10, 20 * 10 ** 0.2, 0.3) && near(F.model(e, 'U', 0, 0.5, 1200), F.model(e, 'U', 0, 0.5, 2500), 1));
  ok('Schätzung: keine Feuchte, keine Schichtung', e.R === null && e.Q === null && e.est);
  const no = nodesOf(flat, () => hour(20, null, 6)), x = section(ter(flat), F.estimateField(ter(flat), no, H, top, 'Test'), no, spots(flat));
  ok('Schätzung ohne jede Richtung: Richtung bleibt offen', F.point(x, 0, 0.5, 1500).dir === null && !F.hasDirection(x, 0) && F.point(x, 0, 0.5, 1500).w > 20);
  ok('Bild reicht 1.500 m über das höchste Gelände, höchstens 4.500 m, über Viertausendern 600 m', F.topOf([500, 2000]) === 3500 && F.topOf([500, 3900]) === 4500 && F.topOf([1500, 4600]) === 5200);
}

console.log('\nLinienwahl');
{
  const at = { lat: 47.2, lon: 11.4 }, km = (lat) => (lat - at.lat) * 111.32, ew = (lon) => (lon - at.lon) * 111.32 * Math.cos((at.lat * Math.PI) / 180);
  const valley = (lon, lat) => 600 + 1600 * Math.min(1, Math.abs(km(lat)) / 7), r = L.layLines(at, valley), hs = r.quer.pts.map((p) => valley(p.lon, p.lat));
  ok('Tal von West nach Ost: quer läuft über beide Hänge, beginnt im Norden', Math.max(...hs.slice(0, 2)) > 1700 && Math.max(...hs.slice(-2)) > 1700 && r.quer.pts[0].lat > at.lat && r.quer.pts.at(-1).lat < at.lat, hs.join());
  ok('… und geht genau durch den Ort', onLine(at, r.quer.pts).off < 0.02 && onLine(at, r.laengs.pts).off < 0.02);
  ok('… die zweite Linie bleibt im Tal', r.laengs.pts.every((p) => valley(p.lon, p.lat) < 900), r.laengs.pts.map((p) => Math.round(valley(p.lon, p.lat))).join());
  ok('Namen der Richtungen passen', /^Nord/.test(r.quer.label) && /^West nach Ost$/.test(r.laengs.label), `${r.quer.label} / ${r.laengs.label}`);
  const cone = (lon, lat) => Math.max(500, 2500 - 250 * Math.hypot(km(lat), ew(lon))), c = L.layLines(at, cone);
  ok('Gipfel: die Linie führt über ihn hinweg in beide Täler', c.quer.summit && cone(c.quer.pts[0].lon, c.quer.pts[0].lat) < 1000 && cone(c.quer.pts.at(-1).lon, c.quer.pts.at(-1).lat) < 1000);
  const f = L.layLines(at, () => 20);
  ok('Flachland: gerade Linien, zwei verschiedene Richtungen', f.quer.label === 'Nord nach Süd' && f.laengs.label === 'West nach Ost' && !f.quer.summit);
  ok('Fehlendes Gelände: kein Absturz', L.layLines(at, () => NaN).quer.pts.length === 3);
  let good = true; for (let s = 0; s < 60; s++) { const a = Math.sin(s * 12.9) * 9, b = Math.cos(s * 7.3) * 9, h = (lon, lat) => 800 + 700 * Math.sin((km(lat) + a) / 2.7) * Math.cos((ew(lon) + b) / 3.1), q = L.layLines(at, h); for (const l of [q.quer, q.laengs]) { const len = l.pts.reduce((x, p, i) => x + (i ? Math.hypot(km(p.lat) - km(l.pts[i - 1].lat), ew(p.lon) - ew(l.pts[i - 1].lon)) : 0), 0); if (!(len > 8 && len < 34) || l.pts.some((p) => !Number.isFinite(p.lat + p.lon))) good = false; } }
  ok('60 erfundene Gebirge: Linien immer 8 bis 34 km lang', good);
  ok('Bekannte Schnitte: Ort gefunden, gleicher Name weit weg nicht', L.knownFor({ name: 'Innsbruck, Tirol', lat: 47.27, lon: 11.39, country: 'AT' })?.id === 'innsbruck' && L.knownFor({ name: 'Feldberg, Hessen', lat: 50.23, lon: 8.46, country: 'DE' }) === null);
  ok('Bekannte Schnitte: 30 Höhen je Umriss, Namen zwischen 0 und 1', L.KNOWN.every((p) => p.mini.length === 30 && [p.quer, p.laengs].every((q) => q.pts.length >= 3 && q.spots.every((s) => s[2] >= 0 && s[2] <= 1))));
}

console.log('\nNamen auf der Linie');
{
  const pts = [{ lat: 47.3, lon: 11.4 }, { lat: 47.1, lon: 11.4 }], t = hill, mid = { lat: 47.2, lon: 11.4 }, name = (n, kind, lat, off, e, rank = 2) => ({ n, kind, rank, lat, lon: 11.4 + off / 75.6, e });
  const list = [name('Hochspitze', 'p', 47.2, 0.1, 2010), name('Falscher Berg', 'p', 47.25, 0.1, 2400), name('Ferner Berg', 'p', 47.2, 3, 2000), name('Dorf', 't', 47.27, 0.3, null), name('Nachbardorf', 't', 47.265, 0.2, null), name('Stadt', 't', 47.13, 1, null, 1)];
  const s = L.pickSpots(list, pts, t, { name: 'Stadt', at: { lat: 47.13, lon: 11.4 }, summit: false }), n = s.map((q) => q.n);
  ok('Der gewählte Ort steht immer dabei', n.includes('Stadt'));
  ok('Gipfel nur, wenn Höhe und Gelände zusammenpassen und er an der Linie steht', n.includes('Hochspitze') && !n.includes('Falscher Berg') && !n.includes('Ferner Berg'), n.join());
  ok('Orte mit Abstand, der nähere zuerst', n.includes('Nachbardorf') && !n.includes('Dorf'), n.join());
  ok('Ohne Namen sprechen höchster und tiefster Punkt', L.pickSpots([], pts, t, null).map((q) => q.n).join() === 'Höchster Punkt,Tiefster Punkt');
  ok('Im Flachland kommen zwei Höhen in der freien Luft dazu', L.pickSpots([], pts, flat, { name: 'Ort', at: mid, summit: false }).filter((q) => q.t === 'h').length === 2);
  const { main, low } = L.mainAndLow(s, undefined, undefined, 'Stadt');
  ok('Verglichen wird der höchste Punkt mit dem gewählten Ort', main.n === 'Hochspitze' && low.n === 'Stadt');
}

console.log('\nSätze');
{
  const a = (n, t = 'p', town) => W.at({ n, t, x: 0, z: 0, e: 0, town });
  ok('Namen mit richtigem Artikel', a('Zugspitze') === 'an der Zugspitze' && a('Patscherkofel') === 'am Patscherkofel' && a('Großer Arber') === 'am Großen Arber' && a('Hohe Acht') === 'an der Hohen Acht' && a('Piz Buin') === 'am Piz Buin' && a('Treffauer') === 'am Gipfel Treffauer' && a('Gotthardpass', 's') === 'am Gotthardpass', [a('Zugspitze'), a('Großer Arber'), a('Hohe Acht'), a('Piz Buin')].join(' | '));
  ok('Orte, freie Luft, höchster Punkt', a('Innsbruck', 't', true) === 'in Innsbruck' && a('Seegrube', 't', false) === 'bei Seegrube' && a('1.000 m Höhe', 'h') === 'in 1.000 m Höhe' && a('Höchster Punkt', 'x') === 'am höchsten Punkt' && a('Tiefster Punkt', 'x') === 'am tiefsten Punkt');
  const m = await F.buildField(Array.from({ length: F.K }, () => [{ c: column(500, (agl, h) => [5 + agl / 150 + h, 3]), w: 1 }]), H, top, noPause);
  const wild = [], vs = ['w', 'g', 't', 'c'];
  for (const v of [() => hour(3, null, 2), () => hour(60, 200, -8), (x) => hour(x === 0.5 ? 70 : 4, 300, x === 0.5 ? 6 : -6), () => ({ ...hour(20, 90, 0), g: null, low: null, mid: null, high: null })]) {
    const nodes = nodesOf(hill, v), sp = spots(hill); sp[0].v = nodes[1].v; sp[1].v = nodes[0].v;
    for (const ceil of [null, 0, -700, 1200, 9000]) { const d = { ...section(ter(hill), m, nodes, sp), ceil: ceil === null ? null : Array.from({ length: H }, () => Array.from({ length: F.K }, () => ceil)) }; for (const k of vs) for (let h = 0; h < H; h++) wild.push(W.sentence(d, h, k).join(' ')); }
  }
  ok(`${wild.length} Sätze ohne Lücke (kein undefined, NaN, null, doppeltes Leerzeichen)`, wild.every((s) => s.length > 10 && !/undefined|NaN|null|Infinity| {2}/.test(s)), wild.find((s) => /undefined|NaN|null|Infinity| {2}/.test(s)));
  ok('Kein Satz urteilt (sicher, unsicher, GO, Freigabe)', wild.every((s) => !/sicher\b|\bGO\b|Freigabe|gefahrlos/i.test(s.replace(/wahrscheinlich/g, ''))));
  ok('Wärmer oben wird gesagt', wild.some((s) => /^Oben ist es wärmer: am Testberg/.test(s)));
  ok('Fehlende Angaben heißen „keine Angabe", nicht 0 %', wild.some((s) => /tiefe Wolken keine Angabe/.test(s)) && wild.some((s) => /^Keine Angabe zu Böen/.test(s)));
  ok('Beaufort an den Grenzen', W.beaufort(0.5).n === 0 && W.beaufort(28.9).n === 4 && W.beaufort(62).n === 8 && W.beaufort(130).n === 12);
  ok('Warnschwellen der Böen', [49, 50, 65, 90, 105, 120].map((v) => W.classOf(W.GB, v)).join() === '0,1,2,3,4,5');
  const d = section(ter(flat), m, [], spots(flat));
  ok('Uhrzeit in Ortszeit, heute und morgen', W.timeOf(d, 0).hr === 12 && W.timeOf(d, 0).word === 'heute' && W.timeOf({ ...d, H: 37 }, 12).word === 'morgen' && W.timeOf({ ...d, H: 37 }, 12).hr === 0);
}

console.log('\nLink und Texte');
{
  ok('Ebenen: Rundlauf, Standard still, keine Ebene benannt', S.layersToWord(S.LAYERS_DEFAULT) === null && S.layersToWord({ ...S.LAYERS_DEFAULT, arrow: false }) === 'keine' && Object.values(S.layersFromWord('keine')).every((v) => !v) && S.layersToWord(S.layersFromWord('pfeile,ballon')) === 'pfeile,ballon');
  ok('Messpunkt: Rundlauf, Unfug abgewiesen', S.pointToWord(S.pointFromWord('811,2246')) === '811,2246' && ['1001,5', 'a,b', '5', ''].every((s) => S.pointFromWord(s) === null));
  const src = ['field', 'line', 'load', 'draw', 'words', 'state'].map((f) => readFileSync(new URL(`../src/atmosphere/section/${f}.ts`, import.meta.url), 'utf8')).join('\n'), page = readFileSync(new URL('../src/atmosphere/section/SectionPage.tsx', import.meta.url), 'utf8');
  ok('Seite sagt, was fehlt: Auf- und Abwinde, Düsen, Wellen, Böen in der Höhe', /Auf- und Abwinde enthält die Vorhersage nicht/.test(page) && /Düsen zwischen zwei Gipfeln, Wellen und Wirbel/.test(page) && /Böen sagt die Vorhersage nur für den Boden voraus/.test(page));
  ok('Seite trägt den Hinweis „Keine amtliche Warnung und keine Freigabe"', /Keine amtliche Warnung und keine Freigabe für Flug oder Bergtour/.test(page));
  ok('Ausfall der Modelldaten wird benannt', /Der Wind in der Höhe ist deshalb aus dem Bodenwind geschätzt/.test(page));
  ok('Keine feste Nummer von buscosun Fusion im Text', !/buscosun Fusion \d/.test(page + src));
}
console.log(`\n${fail ? '✗' : '✓'} verify:section — ${pass}/${pass + fail}\n`);
process.exit(fail ? 1 : 0);
