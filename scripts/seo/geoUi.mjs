/**
 * Charts and maps of the place, region and country pages (audit/seo-redesign.md). Pure HTML/SVG from the climate data;
 * the pictures come from R2 (scripts/seo/relief/), their frames from data/relief-maps.json.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PICTURES, esc, foldout, n0, n1, placeName } from './ui.mjs';

const MAPS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'data', 'relief-maps.json'), 'utf8'));
export const RELIEF_MAPS = MAPS;
const SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** Colour of a yearly mean temperature: blue at the summits, ochre in the Rhine valley. */
const STOPS = [[-8, [58, 96, 150]], [2, [104, 150, 176]], [7, [205, 196, 160]], [9.5, [217, 156, 92]], [12.5, [178, 74, 38]]];
export function tint(t) {
  let i = 0;
  while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++;
  const [a, p] = STOPS[i], [b, q] = STOPS[i + 1], f = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return `#${p.map((c, k) => Math.round(c + (q[k] - c) * f).toString(16).padStart(2, '0')).join('')}`;
}

// ---- Year charts of a place --------------------------------------------------------------------------------------------

const bars = (rows, key, cls, unit) => {
  const max = Math.max(...rows.map((r) => r[key]), 1);
  return `<div class="yr ${cls}">${rows.map((r, i) => `<div title="${SHORT[i]}: ${n0(r[key])} ${unit}"><span>${n0(r[key])}</span><b style="height:${(r[key] / max * 76).toFixed(1)}%"></b></div>`).join('')}</div>`;
};
export function yearCharts(c) {
  const lo = Math.min(...c.rows.map((r) => r.tmin), 0) - 4, hi = Math.max(...c.rows.map((r) => r.tmax)) + 4;
  const y = (v) => +((hi - v) / (hi - lo) * 100).toFixed(1);
  const temp = c.rows.map((r) => `<div><span class="hi" style="bottom:${(100 - y(r.tmax)).toFixed(1)}%">${n0(r.tmax)}°</span><b style="top:${y(r.tmax)}%;bottom:${(100 - y(r.tmin)).toFixed(1)}%;background:linear-gradient(${tint(r.tmax / 1.9)},${tint(r.tmin / 1.9)})"></b><span class="lo" style="top:${y(r.tmin)}%">${n0(r.tmin)}°</span></div>`).join('');
  const raster = c.kind === 'raster';
  return `<p class="cap first">Mittlerer Höchst- und Tiefstwert je Monat in °C</p>
        <div class="yr temp"><i class="zero" style="top:${y(0)}%"></i>${temp}</div><div class="yr mon">${SHORT.map((m) => `<div>${m}</div>`).join('')}</div>
        ${raster ? `<p class="cap">Regen und Schnee in Millimeter</p>${bars(c.rows, 'rr', 'rain', 'mm')}<p class="cap">Sonnenschein in Stunden</p>${bars(c.rows, 'sun', 'sun', 'h')}`
    : `<p class="cap">Anteil der Tage mit Regen oder Schnee in Prozent</p>${bars(c.rows, 'wet', 'rain', '%')}`}`;
}
export function monthTable(c) {
  const raster = c.kind === 'raster';
  const head = ['Monat', 'Höchstwert', 'Tiefstwert', ...(raster ? ['Niederschlag', 'Sonnenschein'] : ['Tage mit Regen'])];
  return foldout('Alle Monatswerte als Tabelle', `<div class="tw numt"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${c.rows.map((r) => `<tr><th scope="row">${r.month}</th><td>${n1(r.tmax)} °C</td><td>${n1(r.tmin)} °C</td>${raster ? `<td>${n0(r.rr)} mm</td><td>${n0(r.sun)} h</td>` : `<td>${n0(r.wet)} %</td>`}</tr>`).join('')}</tbody></table></div>`);
}
const KINDS = [['frost', 'Frosttage', 'nachts unter 0 °C', '#5E8FB4'], ['snow', 'Tage mit Schneedecke', '', '#9DB9C9'], ['ice', 'Eistage', 'ganztags unter 0 °C', '#3E6A94'], ['summer', 'Sommertage', 'ab 25 °C', '#D9945A'], ['hot', 'Heiße Tage', 'ab 30 °C', '#B5482E']];
export const dayBars = (days) => `<div class="days">${KINDS.filter(([k]) => days[k] != null).map(([k, label, what, col]) => `<div><p><b>${n0(days[k])}</b> ${label}${what ? ` <span>${what}</span>` : ''}</p><i><u style="width:${(days[k] / 365 * 100).toFixed(1)}%;background:${col}"></u></i></div>`).join('')}</div>`;
export function dayLight(sun) {
  const f = (z) => { const [h, m] = z.split(':').map(Number); return (h + m / 60) / 24 * 100; };
  return `<div class="light" role="img" aria-label="Helle Stunden je Monat zwischen Sonnenaufgang und Sonnenuntergang">${sun.map((s, i) => `<div title="${SHORT[i]}: ${s.sunrise} bis ${s.sunset} Uhr"><i><b style="top:${f(s.sunrise).toFixed(1)}%;bottom:${(100 - f(s.sunset)).toFixed(1)}%"></b></i><span>${SHORT[i][0]}</span></div>`).join('')}<em>6 Uhr</em><em>12 Uhr</em><em>18 Uhr</em></div>`;
}
export function heightBar(p, t) {
  const pos = Math.max(1, Math.min(99, (p.ele - t.min) / Math.max(1, t.max - t.min) * 100));
  return `<div class="alt" role="img" aria-label="${esc(placeName(p))} auf ${n0(p.ele)} m, Gelände im Umkreis von 10 km zwischen ${n0(t.min)} und ${n0(t.max)} m"><i></i><b${pos > 60 ? ' class="r"' : ''} style="left:${pos.toFixed(1)}%"><span>${esc(placeName(p))}<br>${n0(p.ele)} m</span></b><u>${n0(t.min)} m</u><u>${n0(t.max)} m</u></div>`;
}

// ---- Relief pictures and maps ------------------------------------------------------------------------------------------

export const reliefImage = (slug, ext = 'webp') => `${PICTURES}/ort/${slug}.${ext}`;
export function heroPicture(p) {
  return `<picture><source media="(max-width:860px)" srcset="${reliefImage(`${p.slug}-m`)}" width="900" height="1000"><img src="${reliefImage(p.slug)}" width="1600" height="760" alt="Relief der Landschaft um ${esc(placeName(p))}" fetchpriority="high" decoding="async"></picture><div class="pin" aria-hidden="true"><i></i><span>${esc(placeName(p))}</span></div>`;
}
const onMap = (box, p) => {
  const n = 2 ** box.z * 256;
  return [((p.lon + 180) / 360 * n - box.x0) / box.w * 100, ((1 - Math.asinh(Math.tan(p.lat * Math.PI / 180)) / Math.PI) / 2 * n - box.y0) / box.h * 100];
};
/** Large towns that get a name on the map, most important first; regions without one of them fall back to their places. */
const BIG = ['berlin', 'hamburg', 'muenchen', 'wien', 'koeln', 'zuerich', 'frankfurt-am-main', 'stuttgart', 'leipzig', 'innsbruck', 'hannover', 'bern', 'graz', 'nuernberg', 'dresden', 'salzburg', 'bremen', 'freiburg', 'rostock', 'kiel',
  'kassel', 'erfurt', 'linz', 'klagenfurt', 'genf', 'basel', 'lugano', 'saarbruecken', 'muenster', 'dortmund', 'magdeburg', 'mainz', 'trier', 'bregenz', 'chur', 'luzern', 'lausanne', 'sitten', 'st-gallen', 'karlsruhe', 'ulm', 'konstanz',
  'wuerzburg', 'regensburg', 'augsburg', 'passau', 'garmisch-partenkirchen', 'flensburg', 'luebeck', 'schwerin', 'potsdam', 'cottbus', 'chemnitz', 'goerlitz', 'halle', 'jena', 'koblenz', 'kaiserslautern', 'aachen', 'bielefeld', 'duesseldorf', 'essen', 'goettingen', 'oldenburg', 'osnabrueck', 'emden', 'fulda', 'darmstadt', 'giessen', 'villach', 'lienz', 'eisenstadt', 'st-poelten', 'thun', 'interlaken', 'zermatt', 'davos', 'st-moritz', 'winterthur', 'locarno', 'bellinzona'];
const importance = (slug) => { const i = BIG.indexOf(slug); return i < 0 ? 999 : i; };
/** Greedy placement: a name is dropped when it would cover another name or leave the picture (sizes for a 620 px wide map).
 * `wide` names would do so on a phone (354 px) and are hidden there. */
function tags(box, rows, max) {
  const W = 620, H = W * box.h / box.w, done = [], out = [], phone = [], k = 354 / W;
  const order = [...rows].sort((a, b) => importance(a.p.slug) - importance(b.p.slug) || placeName(a.p).length - placeName(b.p).length);
  for (const r of order) {
    if (out.length >= max) break;
    const [px, py] = onMap(box, r.p), x = px / 100 * W, y = py / 100 * H, w = placeName(r.p).length * 8.2 + 42;
    for (const left of [false, true]) {
      const a = left ? x - 10 - w : x + 10, b = { a, b: a + w, c: y - 15, d: y + 15 };
      if (b.a < 0 || b.b > W || b.c < 0 || b.d > H || done.some((q) => b.a < q.b && q.a < b.b && b.c < q.d && q.c < b.d)) continue;
      done.push(b, { a: x - 8, b: x + 8, c: y - 8, d: y + 8 });
      const pw = placeName(r.p).length * 7 + 38, pa = left ? x * k - 10 - pw : x * k + 10, q = { a: pa, b: pa + pw, c: y * k - 12, d: y * k + 12 };
      const wide = q.a < -8 || q.b > 362 || phone.some((o) => q.a < o.b && o.a < q.b && q.c < o.d && o.c < q.d);
      if (!wide) phone.push(q);
      out.push(`<span class="tag${left ? ' l' : ''}${wide ? ' wide' : ''}" data-s="${r.p.slug}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%">${esc(placeName(r.p))}</span>`);
      break;
    }
  }
  return out.join('');
}
/**
 * Map with one dot per place. The dots repeat the links of the list below the map, so they stay out of the tab order;
 * the script switches them to the temperature of this hour when it is available.
 */
export function placeMap(key, rows, { alt, labels = 8, small = false }) {
  const box = MAPS.maps[key];
  if (!box) throw new Error(`no relief map "${key}" in data/relief-maps.json (scripts/seo/relief/export-points.mjs explains how to build it)`);
  const means = rows.map((r) => r.mean).sort((a, b) => a - b), q = (f) => means[Math.round((means.length - 1) * f)];
  const from = small ? -2 : q(0.06), to = small ? 12 : Math.max(q(0.97), q(0.06) + 1);
  const colour = small ? tint : (t) => tint(1 + Math.max(0, Math.min(1, (t - from) / (to - from))) * 11.5);
  const dots = [...rows].sort((a, b) => b.mean - a.mean).map((r) => {
    const [x, y] = onMap(box, r.p);
    return `<a href="/wetter/${r.p.slug}/" class="dot${small ? ' s' : ''}" data-s="${r.p.slug}" data-m="${n1(r.mean)} °C" title="${esc(placeName(r.p))}" tabindex="-1" aria-hidden="true" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;background:${colour(r.mean)}"></a>`;
  }).join('');
  const bar = [0, 0.25, 0.5, 0.75, 1].map((f) => colour(from + (to - from) * f)).join();
  const width = box.w / box.h < 0.72 ? Math.round(760 * box.w / box.h) : null;
  return `<figure data-map="${key}"><div class="pick" role="group" aria-label="Werte auf der Karte" hidden><button type="button" value="now" aria-pressed="false">Jetzt</button><button type="button" value="mean" aria-pressed="true">Im Jahresmittel</button></div>
        <div class="map"${width ? ` style="max-width:${width}px"` : ''}><img src="${PICTURES}/karte/${key}.webp" width="${box.w}" height="${box.h}" alt="${esc(alt)}" fetchpriority="high" decoding="async">${dots}${tags(box, rows, labels)}</div>
        <p class="leg"><span>${n1(from)} °C</span><i style="background:linear-gradient(90deg,${bar})"></i><span>${n1(to)} °C</span> Mittlere Jahrestemperatur 1991 bis 2020</p></figure>`;
}
export { tint as meanTint };
