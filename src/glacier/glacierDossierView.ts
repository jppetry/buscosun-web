/**
 * Phase GD (audit/gletscher-dossier-neu.md) — pure view rules of the new dossier: sentences, day labels, interpolation between the three model
 * elevations, areas and tongue tips of the earlier outlines, and the rows of "Alle Werte". DOM-free, so the verifier reads the same rules as the page.
 *
 * Wording rules: nothing about passability or safety, a missing value is said in words with its reason, a projection is a range.
 */
import type { GlacierCatalogEntry, GlacierOrigin } from './glacierContract';
import type { GlacierSnowpackDoc, GlacierSnowpackRow } from './glacierSnowpackContract';
import { GLACIER_SNOWPACK_NOTE } from './glacierSnowpackContract';
import { glacierWeatherFresh, GLACIER_WEATHER_FRESH_MS, GLACIER_WEATHER_WIND_NOTE, type GlacierWeatherRow } from './glacierWeatherContract';
import { compassOf } from './glacierWeatherView';
import type { StnView } from './glacierStationView';
import { bboxOf, latOfMercY, mercY } from './glacierGeo';
import { HUG_KEYS, HUG_TEXT, hugFigure, type HugonnetView, type MassRow, type MeltView, type ProjectionView, type SeasonSummary, dateDeLong } from './glacierSheetModel';
import { fmt0, fmt1, fmt2, fmtKm2, fmtRefYear, fmtSigned } from './glacierView';

const H = 3_600_000;
export const LEVEL_NAME = ['Zunge', 'Mitte', 'Oben'] as const;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

// --- days ------------------------------------------------------------------------------------------------------------------------------
export interface DossierDay { i: number; wd: string; long: string; date: string }
/** The 14 blocks of 24 h from the run hour, named by the local day they begin on. */
export const dossierDays = (t0Ms: number, n = 14): DossierDay[] => Array.from({ length: n }, (_, i) => {
  const d = new Date(t0Ms + i * 24 * H);
  return { i, wd: WD[d.getDay()], long: WD_LONG[d.getDay()], date: `${d.getDate()}.${d.getMonth() + 1}.` };
});

// --- snowpack ----------------------------------------------------------------------------------------------------------------------------
export type PackView = { row: GlacierSnowpackRow; note: string } | { why: string };
/** The snowpack row of glacier `id`, or the reason there is none. `undefined` = still loading. */
export function packView(doc: GlacierSnowpackDoc | null | undefined, id: string, nowMs: number): PackView | null {
  if (doc === undefined) return null;
  if (!doc) return { why: 'Die Schneehöhe dieses Laufs ist nicht ladbar.' };
  const runMs = Date.parse(doc.runAt);
  if (!glacierWeatherFresh(runMs, nowMs)) return { why: `Der letzte Lauf ist ${Math.round((nowMs - runMs) / H)} Stunden alt (Grenze ${GLACIER_WEATHER_FRESH_MS / H} Stunden).` };
  const row = doc.glaciers.find((r) => r.id === id);
  // a glacier whose calculation began later than the chain lacks the snow that fell before: a reason, not a number that is too small
  if (row?.from) return { why: `Für diesen Gletscher rechnet das Modell erst seit dem ${row.from.slice(8, 10)}.${row.from.slice(5, 7)}.; der Schnee davor fehlt.` };
  return row ? { row, note: GLACIER_SNOWPACK_NOTE } : { why: 'Für diesen Gletscher rechnet der Lauf keine Schneehöhe.' };
}
/** The model's depth (cm) at the elevation of a station — `null` outside the elevations of the glacier: no comparison there, nothing extrapolated. */
export const packAtStation = (r: Pick<GlacierSnowpackRow, 'z' | 'hs'>, elev: number): number | null => (elev >= r.z[0] && elev <= r.z[2] ? atElevation(r.z, r.hs, elev) : null);
/** What the depths of the page mean (GH): open terrain, not the mean of the ice. */
export const SNOW_MEANING = 'Gemeint ist offenes Gelände auf dieser Höhe. Auf dem Gletscher liegt im Mittel mehr, je nach Wind und Lawinen.';
/** Depth (cm) at the three elevations: now (`day` null) or at the end of a day. */
export const packDepth = (r: GlacierSnowpackRow, day: number | null): [number, number, number] =>
  (day == null ? [...r.hs] : [r.hsd[0][day], r.hsd[1][day], r.hsd[2][day]]) as [number, number, number];
/** Value at elevation `z`, linear between the three model elevations, constant outside them. */
export function atElevation(z3: readonly number[], v3: readonly number[], z: number): number {
  if (z <= z3[0]) return v3[0];
  if (z >= z3[2]) return v3[2];
  const k = z < z3[1] ? 0 : 1, span = z3[k + 1] - z3[k];
  return span > 0 ? v3[k] + ((v3[k + 1] - v3[k]) * (z - z3[k])) / span : v3[k + 1];
}
/** Elevations over 0 °C at the day's maximum, from the three model heights — the same numbers the page prints beside them. */
export function thawBands(z3: readonly number[], tx3: readonly number[], lo: number, hi: number): [number, number][] {
  const out: [number, number][] = [];
  const stops = [lo, ...z3.filter((z) => z > lo && z < hi), hi];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i], va = atElevation(z3, tx3, a), vb = atElevation(z3, tx3, b);
    if (va <= 0 && vb <= 0) continue;
    const cut = va !== vb ? a + ((b - a) * va) / (va - vb) : a;
    const part: [number, number] = [va > 0 ? a : cut, vb > 0 ? b : cut], last = out[out.length - 1];
    if (last && last[1] >= part[0] - 1) last[1] = part[1]; else out.push(part);
  }
  return out;
}
export function thawText(bands: readonly [number, number][], lo: number, hi: number): string {
  if (!bands.length) return 'Überall unter 0 °C';
  const r = (z: number) => fmt0(Math.round(z / 10) * 10), low = bands[0][0] <= lo, high = bands[bands.length - 1][1] >= hi;
  if (bands.length > 1) return 'An Zunge und oberem Rand über 0 °C';
  return low && high ? 'Überall über 0 °C' : low ? `Über 0 °C bis rund ${r(bands[0][1])} m` : high ? `Über 0 °C ab rund ${r(bands[0][0])} m` : `Über 0 °C zwischen ${r(bands[0][0])} und ${r(bands[0][1])} m`;
}
export const cmText = (cm: number): string => (cm >= 100 ? `${fmt1(cm / 100)} m` : `${fmt0(cm)} cm`);
/** New snow under 1 cm is not a number worth reading. */
export const newSnowText = (cm: number, hi: number | null): string => (cm >= 1 ? `${fmt0(cm)} cm` : hi != null && hi >= 1 ? 'Spuren möglich' : 'keiner');

/** Colour of a depth on the map: pale at little snow, deep blue at 4 m and more. */
export function depthRgba(cm: number): readonly [number, number, number, number] | null {
  if (cm < 1) return null;
  const t = Math.min(1, cm / 400);
  const a = [234, 246, 250], b = [16, 84, 140];
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t), 205];
}
export const THAW_RGBA = [226, 122, 48, 165] as const;

// --- sentences ---------------------------------------------------------------------------------------------------------------------------
const MELT_SENTENCE = (v: number): string => (v < 10 ? 'Das Eis schmilzt heute kaum.' : v < 30 ? 'Das Eis schmilzt heute schwach.' : v < 55 ? 'Das Eis schmilzt heute mäßig.' : v < 80 ? 'Das Eis schmilzt heute stark.' : 'Das Eis schmilzt heute sehr stark.');
/** Days with at least this much new snow at the median elevation are worth a sentence (cm, `set`). */
export const SNOW_NEWS_CM = 5;
export function snowNews(row: GlacierSnowpackRow | null, days: readonly DossierDay[], today: number): string | null {
  if (!row) return null;
  const i = row.hnd[1].findIndex((v, d) => d >= today && v >= SNOW_NEWS_CM);
  if (i < 0) return 'In den nächsten zwei Wochen kommt kaum Neuschnee dazu.';
  const when = i === today ? 'Heute' : i - today < 7 ? `Am ${days[i].long}` : `Am ${days[i].long}, ${days[i].date},`;
  return `${when} kommen rund ${fmt0(row.hnd[1][i])} cm Neuschnee dazu.`;
}
/** The state in one or two sentences (all from the model). */
export function leadSentence(melt: MeltView | null, row: GlacierSnowpackRow | null, days: readonly DossierDay[], today: number): string | null {
  const m = melt && melt.fresh && melt.todayIdx ? MELT_SENTENCE(melt.todayIdx[1]) : null;
  return [m, days.length ? snowNews(row, days, today) : null].filter(Boolean).join(' ') || null;
}
export function snowHeading(row: GlacierSnowpackRow | null): string {
  if (!row) return 'Schnee am Gletscher';
  const max = Math.max(...row.hs), min = Math.min(...row.hs);
  if (max < 1) return 'Kein Schnee im Gelände';
  return min >= 1 ? `Bis zu ${cmText(max)} Schnee im offenen Gelände` : `Oben liegen ${cmText(max)} Schnee, auf Höhe der Zunge keiner`;
}
export function iceHeading(melt: MeltView | null): string {
  const v = melt && melt.fresh && melt.todayIdx ? melt.todayIdx[1] : null;
  if (v == null) return 'Zustand der Oberfläche';
  if (v < 10) return melt!.ice <= 10 ? 'Das Eis ruht unter Schnee' : 'Das Eis schmilzt kaum';
  return v < 30 ? 'Das Eis schmilzt schwach' : v < 55 ? 'Das Eis schmilzt mäßig' : v < 80 ? 'Das Eis schmilzt stark' : 'Das Eis schmilzt sehr stark';
}
export function changeHeading(length: { total: number; from: number } | null, area: { from: [number, number]; pct: number } | null): string {
  if (length && length.total < 0) return `Die Zunge ist seit ${length.from} um ${fmt0(-length.total)} m kürzer geworden`;
  if (area && area.pct <= -0.5) return `Seit ${area.from[0]} ist die Fläche um ${fmt0(-area.pct)} % kleiner geworden`;
  return 'Wie sich der Gletscher verändert';
}

// --- earlier outlines ----------------------------------------------------------------------------------------------------------------------
/** Line colours from the oldest outline to the newest; today's outline has its own. */
export const YEAR_COLOURS: readonly string[] = Object.freeze(['#FF5A36', '#FF9A3C', '#FFD84A', '#D9F27A', '#8FF0C0']);
export const TODAY_COLOUR = '#45DBFF';
type Ring = GeoJSON.Position[];
const polysOf = (g: GeoJSON.Geometry): Ring[][] => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const RAD = Math.PI / 180, R_KM = 6371.0088;
const ringKm2 = (r: Ring): number => {
  let s = 0;
  for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += (b[0] - a[0]) * RAD * (2 + Math.sin(a[1] * RAD) + Math.sin(b[1] * RAD)); }
  return Math.abs((s * R_KM * R_KM) / 2);
};
/** Area of an outline (km², spherical), holes taken off. */
/** Outer rings of an outline as one list of places (camera fit). */
export const outlinePoints = (g: GeoJSON.Geometry): [number, number][] =>
  (g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : []).flat() as [number, number][];
export const areaKm2 = (g: GeoJSON.Geometry): number => polysOf(g).reduce((s, p) => s + p.reduce((q, r, i) => q + (i ? -1 : 1) * ringKm2(r), 0), 0);

export const inGeometry = (g: GeoJSON.Geometry, lon: number, lat: number): boolean => polysOf(g).some((p) => {
  let inside = false;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
});
export type Box = [number, number, number, number];
export const boxesMeet = (a: Box, b: Box): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
export const unionBox = (gs: readonly (GeoJSON.Geometry | null | undefined)[]): Box | null => gs.reduce<Box | null>((u, g) => {
  const b = g ? bboxOf(g) : null;
  return !b ? u : !u ? [...b] : [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])];
}, null);
const thin = (pts: Ring, n: number): Ring => { const k = Math.max(1, Math.floor(pts.length / n)); return k === 1 ? pts : pts.filter((_, i) => i % k === 0); };
const km = (a: GeoJSON.Position, b: GeoJSON.Position): number => { const dx = (a[0] - b[0]) * Math.cos(a[1] * RAD) * 111.32, dy = (a[1] - b[1]) * 111.32; return Math.hypot(dx, dy); };

export interface YearTip { year: number; lon: number; lat: number; colour: string }
/**
 * Where a year's label stands: for the oldest outline the point farthest from ALL ice of today — the end of the lost tongue; every later year and
 * today stand at the point of their outline nearest to that end (a glacier retreats up its own valley). Without an earlier outline there is nothing to label.
 */
export function yearTips(epochs: ReadonlyArray<{ year: number; geometry: GeoJSON.Geometry; colour: string }>, today: GeoJSON.Geometry, ice: readonly GeoJSON.Geometry[], todayYear: number): { tips: YearTip[]; retreatKm: number } {
  const own = thin(polysOf(today).flatMap((p) => p[0]), 1500);
  if (!epochs.length || !own.length) return { tips: [], retreatKm: 0 };
  const box = unionBox([today, ...epochs.map((e) => e.geometry)])!;
  const near = ice.filter((g) => { const b = bboxOf(g); return b != null && boxesMeet(b as Box, box); });
  const iceEdge = thin(near.flatMap((g) => polysOf(g).flatMap((p) => p[0])), 2500);
  const edge = iceEdge.length ? iceEdge : own;
  const tips: YearTip[] = [];
  let retreatKm = 0;
  for (const e of epochs) {
    if (tips.length) {
      const o: GeoJSON.Position = [tips[0].lon, tips[0].lat];
      const at = thin(polysOf(e.geometry).flatMap((x) => x[0]), 1500).reduce((a, b) => (km(b, o) < km(a, o) ? b : a));
      tips.push({ year: e.year, lon: at[0], lat: at[1], colour: e.colour });
      continue;
    }
    let best: GeoJSON.Position | null = null, d = -1;
    for (const p of thin(polysOf(e.geometry).flatMap((x) => x[0]), 500)) {
      let m = Infinity;
      for (const q of edge) { const x = km(p, q); if (x < m) { m = x; if (m <= d) break; } }
      if (m > d) { d = m; best = p; }
    }
    if (best) { tips.push({ year: e.year, lon: best[0], lat: best[1], colour: e.colour }); retreatKm = d; }
  }
  const old = tips[0];
  const t = own.reduce((a, b) => (km(b, [old.lon, old.lat]) < km(a, [old.lon, old.lat]) ? b : a));
  tips.push({ year: todayYear, lon: t[0], lat: t[1], colour: TODAY_COLOUR });
  return { tips, retreatKm };
}
/** Box around the tips with room at every side (at least 350 m), or `null` when the glacier is small enough to show whole. */
export function tongueBox(tips: readonly YearTip[], whole: Box | null): Box | null {
  if (tips.length < 2 || !whole || km([whole[0], whole[1]], [whole[2], whole[3]]) < 3) return null;
  const xs = tips.map((t) => t.lon), ys = tips.map((t) => t.lat);
  const b: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const pad = Math.max(0.35, km([b[0], b[1]], [b[2], b[3]]) * 0.18);
  const px = pad / (111.32 * Math.cos(b[1] * RAD)), py = pad / 111.32;
  return [b[0] - px, b[1] - py, b[2] + px, b[3] + py];
}

/** A still picture of `box` in Web Mercator, widened to the aspect `w`:`h`: the URL of the imagery export and the projection of the lines on it. */
export function stillPicture(box: Box, w: number, h: number): { url: string; xy: (lon: number, lat: number) => [number, number]; box: Box } {
  const M = 20037508.342789244, mx = (lon: number) => (lon * M) / 180, my = (lat: number) => (mercY(lat) * M) / Math.PI;
  let x0 = mx(box[0]), x1 = mx(box[2]), y0 = my(box[1]), y1 = my(box[3]);
  const want = w / h, have = (x1 - x0) / (y1 - y0);
  if (have < want) { const add = ((y1 - y0) * want - (x1 - x0)) / 2; x0 -= add; x1 += add; } else { const add = ((x1 - x0) / want - (y1 - y0)) / 2; y0 -= add; y1 += add; }
  const lonOf = (x: number) => (x * 180) / M, latOf = (y: number) => latOfMercY((y * Math.PI) / M);
  return {
    url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${[x0, y0, x1, y1].map((v) => v.toFixed(1)).join(',')}&bboxSR=3857&imageSR=3857&size=${w},${h}&format=jpg&f=image`,
    xy: (lon, lat) => [((mx(lon) - x0) / (x1 - x0)) * w, ((y1 - my(lat)) / (y1 - y0)) * h],
    box: [lonOf(x0), latOf(y0), lonOf(x1), latOf(y1)],
  };
}
/** SVG path of an outline on a still picture; rings outside the picture are left out. */
export function outlinePath(g: GeoJSON.Geometry, pic: { xy: (lon: number, lat: number) => [number, number]; box: Box }): string {
  return polysOf(g).flat().filter((r) => boxesMeet([Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))], pic.box))
    .map((r) => `M${r.map((p) => pic.xy(p[0], p[1]).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');
}

// --- "Alle Werte" ---------------------------------------------------------------------------------------------------------------------------
export type ValueTopic = 'Wetter' | 'Schnee' | 'Eis' | 'Rückgang';
export const VALUE_TOPICS: readonly ValueTopic[] = ['Wetter', 'Schnee', 'Eis', 'Rückgang'];
export interface ValueRow { topic: ValueTopic; what: string; value: string; origin: GlacierOrigin; source: string }

export function valueRows(a: {
  g: GlacierCatalogEntry; days: readonly DossierDay[]; engine: string | null; wx: GlacierWeatherRow | null; nowT: readonly number[] | null; pack: GlacierSnowpackRow | null; melt: MeltView | null;
  stations: StnView | null; season: SeasonSummary | null; area: { from: [number, number]; to: [number, number]; pct: number } | null; length: { total: number; from: number; to: number } | null;
  lengthSource: string | null; mass: readonly MassRow[]; hug: HugonnetView | null; proj: ProjectionView | null;
}): ValueRow[] {
  const r: ValueRow[] = [];
  const add = (topic: ValueTopic, what: string, value: string, origin: GlacierOrigin, source: string) => r.push({ topic, what, value, origin, source });
  const eng = a.engine ?? 'Modell', SM = `Schneemodell, ${GLACIER_SNOWPACK_NOTE}`;
  const { wx, pack, melt, days } = a;
  if (wx) {
    const at = (i: number) => `${LEVEL_NAME[i]} (${fmt0(wx.z[i])} m)`;
    if (a.nowT) a.nowT.forEach((t, i) => add('Wetter', `Temperatur jetzt, ${at(i)}`, `${fmt1(t)} °C`, 'model', eng));
    days.forEach(({ wd, date }, d) => {
      const x = `${wd} ${date}`;
      for (let i = 0; i < 3; i++) add('Wetter', `${x} Temperatur, ${LEVEL_NAME[i]}`, `${fmt1(wx.tn[i][d])} bis ${fmt1(wx.tx[i][d])} °C`, 'model', eng);
      if (wx.tq) add('Wetter', `${x} Temperatur, Mitte, Spanne einzelner Stunden`, `${fmt1(wx.tq[d][0])} bis ${fmt1(wx.tq[d][1])} °C`, 'model', '10. bis 90. Perzentil');
      if (wx.w) add('Wetter', `${x} Wind`, `${fmt0(wx.w[d])} km/h${wx.wd?.[d] != null ? ` aus ${compassOf(wx.wd[d]!)}` : ''}`, 'model', GLACIER_WEATHER_WIND_NOTE);
      if (wx.gx) add('Wetter', `${x} Stärkste Böe`, `${fmt0(wx.gx[d])} km/h${wx.gq ? ` (${fmt0(wx.gq[d][0])}–${fmt0(wx.gq[d][1])})` : ''}`, 'model', GLACIER_WEATHER_WIND_NOTE);
      if (wx.p) add('Wetter', `${x} Niederschlag`, `${fmt1(wx.p[d])} mm${wx.pq ? ` (${fmt1(wx.pq[d][0])}–${fmt1(wx.pq[d][1])})` : ''}`, 'model', eng);
      if (wx.sn) for (let i = 0; i < 3; i++) add('Schnee', `${x} Neuschnee als Wasserwert, ${LEVEL_NAME[i]}`, `${fmt1(wx.sn[i][d])} mm`, 'model', eng);
      if (wx.c) add('Wetter', `${x} Bewölkung`, `${fmt0(wx.c[d])} %`, 'model', eng);
      if (wx.sl?.[d] != null) add('Wetter', `${x} Schneefallgrenze`, `${fmt0(wx.sl[d]!)} m`, 'model', eng);
    });
  }
  for (const s of a.stations?.stations ?? []) for (const v of s.values) add(v.q === 'snow' || v.q === 'dsnow' ? 'Schnee' : 'Wetter', `${v.label}, ${s.name} (${fmt0(s.elev)} m)`, v.text ?? `Keine Daten: ${v.why ?? ''}`, 'measured', `${s.operator}, ${fmt1(s.km)} km entfernt`);
  if (pack) {
    for (let i = 0; i < 3; i++) {
      const at = `${LEVEL_NAME[i]} (${fmt0(pack.z[i])} m)`;
      add('Schnee', `Schneehöhe im Gelände jetzt, ${at}`, `${fmt0(pack.hs[i])} cm`, 'model', SM);
      add('Schnee', `Wasserwert der Schneedecke, ${at}`, `${fmt0(pack.swe[i])} mm`, 'model', SM);
      [24, 48, 72].forEach((h, k) => add('Schnee', `Neuschnee letzte ${h} Stunden, ${at}`, `${fmt1(pack.hn[i][k])} cm`, 'model', SM));
    }
    days.forEach(({ wd, date }, d) => { for (let i = 0; i < 3; i++) {
      add('Schnee', `${wd} ${date} Neuschnee, ${LEVEL_NAME[i]}`, `${fmt0(pack.hnd[i][d])} cm${pack.hnq ? ` (${fmt0(pack.hnq[i][0][d])}–${fmt0(pack.hnq[i][1][d])})` : ''}`, 'model', SM);
      add('Schnee', `${wd} ${date} Schneehöhe im Gelände am Ende des Tages, ${LEVEL_NAME[i]}`, `${fmt0(pack.hsd[i][d])} cm${pack.hsq ? ` (${fmt0(pack.hsq[i][0][d])}–${fmt0(pack.hsq[i][1][d])})` : ''}`, 'model', SM);
    } });
  }
  if (melt?.fresh) {
    melt.idx.forEach((q, d) => { if (days[d]) add('Eis', `${days[d].wd} ${days[d].date} Schmelzindex`, `${q[1]} von 100 (${q[0]}–${q[2]})`, 'model', 'ohne Einheit, 100 = sehr heißer Sommertag'); });
    melt.zf.forEach((z, d) => { if (z != null && days[d]) add('Wetter', `${days[d].wd} ${days[d].date} Nullgradgrenze, Tagesmaximum`, `${fmt0(z)} m`, 'model', melt.engine); });
    add('Eis', 'Schmelzindex, Mittel 7 Tage', `${melt.ix7[1]} von 100 (${melt.ix7[0]}–${melt.ix7[2]})`, 'model', melt.engine);
    add('Eis', 'Fläche ohne Schneedecke', `${melt.ice} %`, 'model', melt.engine);
    add('Eis', 'Nächte über 0 °C an der Zunge', `${melt.nf} von 13`, 'model', melt.engine);
  }
  const s = a.season?.last;
  if (s) {
    const src = `Sentinel-2, ${dateDeLong(s.date)}`;
    add('Eis', 'Schneefreier Anteil, jüngste klare Szene', `${Math.round((1 - s.snow) * 100)} %`, 'satellite', src);
    if (s.sla != null && s.state === 1) add('Eis', 'Schneegrenze, jüngste klare Szene', `${fmt0(s.sla)} m`, 'satellite', src);
    if (s.aar != null) add('Eis', 'Anteil über der Schneegrenze (AAR)', fmt2(s.aar), 'satellite', src);
  }
  const { g } = a;
  add('Rückgang', 'Fläche', fmtKm2(g.area.km2), 'official', `Inventar ${g.area.source}, ${fmtRefYear(g.area.refYear)}`);
  add('Rückgang', 'Höhe', `${fmt0(g.z[0])}–${fmt0(g.z[2])} m, Mitte ${fmt0(g.z[1])} m`, 'official', g.zSource);
  if (a.area) add('Rückgang', `Flächenänderung ${a.area.from[0]} bis ${a.area.to[0]}`, `${fmtSigned(a.area.pct, 0)} %`, 'official', `Inventare, ${fmtKm2(a.area.from[1])} auf ${fmtKm2(a.area.to[1])}`);
  if (a.length) add('Rückgang', `Längenänderung ${a.length.from} bis ${a.length.to}`, `${fmt0(a.length.total)} m`, 'measured', a.lengthSource ?? 'Messreihe der Zunge');
  for (const m of [...a.mass].reverse()) if (m.ba != null) add('Rückgang', `Massenbilanz ${m.year - 1}/${String(m.year).slice(2)}`, `${fmt0(m.ba)} mm Wasserwert`, 'measured', m.ela != null ? `Gleichgewichtslinie ${fmt0(m.ela)} m` : 'glaziologische Messung');
  for (const p of a.hug?.periods ?? []) if (p) for (const k of HUG_KEYS) { const f = hugFigure(p.q[k]); add('Rückgang', `${HUG_TEXT[k].title}, ${p.label}`, `${f.value} ${f.unit} je Jahr (${f.note})`, 'satellite', 'Hugonnet et al. 2021'); }
  for (const sc of a.proj?.scenarios ?? []) { const n = sc.p50.length - 1; add('Rückgang', `Eis im Jahr 2100, ${sc.label}`, `${fmt0(sc.p10[n])}–${fmt0(sc.p90[n])} % von 2020`, 'model', 'GloGEM, Spanne über 12 Klimamodelle'); }
  const inv = [g.inv.glims && `GLIMS ${g.inv.glims}`, g.inv.sgi && `SGI ${g.inv.sgi}`, g.inv.agi5 != null && `AGI 5 ${g.inv.agi5}`, g.inv.rgi6, g.inv.wgms && `WGMS ${g.inv.wgms}`].filter(Boolean).join(', ');
  if (inv) add('Rückgang', 'Inventar-Nummern', inv, 'official', 'Gletscherinventare');
  return r;
}
