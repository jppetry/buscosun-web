/**
 * The weather map shell, data side: which maps there are, how they are called, their colour scales and the colour ramps handed to
 * the WebGL layers. Pure (no DOM, no map) — `scripts/verify-wk.ts` runs it in Node.
 *
 * One map is shown at a time. A map is a name for a state the map engine (`MapView`) already has: a layer key plus, for a few,
 * a sub-choice (wind level, satellite product, snow mode).
 */
import type { LayerKey } from '../../MapView';
import { PRECIP_VMAX, precipToU8Log } from '../../scalar/RainLayer';

export type WkId =
  | 'rain' | 'temp' | 'stat' | 'gust' | 'w10' | 'w850' | 'w700' | 'w500' | 'sat' | 'welt'
  | 'thunder' | 'light' | 'lpi' | 'cells' | 'hail' | 'rot' | 'snowd' | 'snowf' | 'warn' | 'pop' | 'wolk' | 'poh' | 'grenze';
export type WkTheme = 'regen' | 'temp' | 'wind' | 'boe' | 'himmel' | 'gew' | 'schnee' | 'warn';
export type ScaleId = 'rain' | 'temp' | 'wind' | 'gust' | 'hoch' | 'gew' | 'poh' | 'lpi' | 'rot' | 'snow' | 'neu' | 'hag' | 'pop' | 'wolk' | 'grenze';
export type WindLevelChoice = 'surface' | 850 | 700 | 500;

export interface WkMap {
  theme: WkTheme;
  /** Short name on the pill. */
  name: string;
  /** Full title in the overview, where the pill name alone says too little. */
  title: string;
  /** One line: what the map answers. */
  text: string;
  /** Who measured or calculated what is on the map — checked against the code that loads it (audit/wetterkarte-neu.md §6). */
  source: string;
  /** What exactly is shown, in plain words. */
  about: string;
  layer: LayerKey;
  scale?: ScaleId;
  /** No time slider: the picture exists only for now. */
  nowOnly?: boolean;
  windLevel?: WindLevelChoice;
  sat?: 'eu_rgb' | 'world_ir';
  snow?: 'depth' | 'fresh';
  hail?: 'meshs' | 'poh';
  /** Scale of the example weather, where the real map has classes instead of a scale. */
  exScale?: ScaleId;
  /** Quiet on most days: can be looked at with invented, labelled example weather. */
  example?: boolean;
}

export const WK_MAPS: Record<WkId, WkMap> = {
  rain: { theme: 'regen', name: 'Regen', title: 'Regen', text: 'Wo es regnet oder schneit und wohin es zieht', layer: 'nowcast', scale: 'rain',
    source: 'Wetterradar von DWD, GeoSphere Austria und MeteoSchweiz',
    about: 'Bei „jetzt“ gemessen, danach zwei Stunden in die Zukunft gerechnet, wie der Regen weiterzieht. Deutschland, die Nordschweiz und Westösterreich kommen vom DWD, das übrige Österreich von GeoSphere. Für die übrige Schweiz rechnet buscosun aus dem Radar von MeteoSchweiz.' },
  pop: { theme: 'regen', name: 'Regen-Chance', title: 'Regen-Chance', text: 'Wie wahrscheinlich es in dieser Stunde regnet oder schneit', layer: 'poprob', scale: 'pop',
    source: 'buscosun Fusion',
    about: 'Die Chance auf Regen oder Schnee in der vollen Stunde. buscosun Fusion mischt dafür mehrere Wettermodelle.' },
  w10: { theme: 'wind', name: 'Am Boden', title: 'Wind', text: 'Wie stark und woher es weht', layer: 'wind', scale: 'wind', windLevel: 'surface',
    source: 'DWD, Modell ICON-D2',
    about: 'Der mittlere Wind in 10 Metern Höhe. Einzelne Windstöße sind deutlich stärker, die zeigt die Karte „Böen“.' },
  w850: { theme: 'wind', name: 'in 1.500 m', title: 'Wind in 1.500 m', text: 'Für Berge, Drachen und Gleitschirm', layer: 'wind', scale: 'hoch', windLevel: 850,
    source: 'DWD, Modell ICON-D2',
    about: 'Der mittlere Wind auf der Druckfläche 850 hPa, das sind rund 1.500 Meter über dem Meer. Höhere Berge ragen darüber hinaus.' },
  w700: { theme: 'wind', name: '3.000 m', title: 'Wind in 3.000 m', text: 'Wind auf Höhe der Alpengipfel', layer: 'wind', scale: 'hoch', windLevel: 700,
    source: 'DWD, Modell ICON-D2',
    about: 'Der mittlere Wind auf der Druckfläche 700 hPa, das sind rund 3.000 Meter über dem Meer.' },
  w500: { theme: 'wind', name: '5.500 m', title: 'Wind in 5.500 m', text: 'Treibt Tiefs und Gewitter an', layer: 'wind', scale: 'hoch', windLevel: 500,
    source: 'DWD, Modell ICON-D2',
    about: 'Der mittlere Wind auf der Druckfläche 500 hPa, das sind rund 5.500 Meter über dem Meer.' },
  gust: { theme: 'boe', name: 'Böen', title: 'Böen', text: 'Die stärksten Windstöße der Stunde', layer: 'gust', scale: 'gust',
    source: 'DWD, Modell ICON-D2',
    about: 'Der stärkste Windstoß der Stunde in 10 Metern Höhe. Der Wind dazwischen ist schwächer, den zeigt die Karte „Wind“.' },
  temp: { theme: 'temp', name: 'Vorhersage', title: 'Temperatur', text: 'Lufttemperatur in 2 Metern Höhe', layer: 'temp', scale: 'temp',
    source: 'DWD, Modell ICON-D2. Zahlen an größeren Orten: buscosun Fusion',
    about: 'Die Farben zeigen das Modell, umgerechnet auf die echte Höhe des Geländes. Die Zahlen an größeren Orten sind dieselben wie in der Ortsvorhersage.' },
  stat: { theme: 'temp', name: 'Gemessen', title: 'Messstationen', text: 'Was die Wetterstationen gerade messen', layer: 'stations', scale: 'temp', nowOnly: true,
    source: 'Wetterstationen von DWD, GeoSphere Austria und MeteoSchweiz',
    about: 'Echte Messwerte, keine Vorhersage. Tippe eine Station an, dann siehst du alle Werte und die Uhrzeit.' },
  sat: { theme: 'himmel', name: 'Satellit', title: 'Satellit', text: 'Die Wolken von oben', layer: 'sat', sat: 'eu_rgb', nowOnly: true,
    source: 'Wettersatellit Meteosat von EUMETSAT, aufbereitet vom DWD',
    about: 'Ein echtes Bild aus dem All, alle drei Stunden neu. Am Tag in Farbe, nachts aus der Wärmestrahlung der Wolken.' },
  wolk: { theme: 'himmel', name: 'Wolken', title: 'Wolken', text: 'Wie viel vom Himmel bedeckt ist', layer: 'clouds', scale: 'wolk',
    source: 'DWD, Modell ICON-D2',
    about: 'Tiefe, mittlere und hohe Wolken aus dem Modell, zusammengerechnet zu einem Wert für den ganzen Himmel.' },
  welt: { theme: 'himmel', name: 'Welt', title: 'Satellit Welt', text: 'Wolken rund um die Erde', layer: 'sat', sat: 'world_ir', nowOnly: true,
    source: 'Mehrere Wettersatelliten, zusammengesetzt vom DWD',
    about: 'Die Wärmestrahlung der Wolken, alle drei Stunden neu. Je kälter eine Wolke ist, desto höher reicht sie.' },
  thunder: { theme: 'gew', name: 'Gewittergefahr', title: 'Gewittergefahr', text: 'Wo sich Gewitter bilden können', layer: 'thunder', scale: 'gew', example: true,
    source: 'buscosun, berechnet aus dem DWD-Modell ICON-D2',
    about: 'Ein eigener Wert von 0 bis 100 aus Energie, Sperrschicht und Blitzbereitschaft der Luft. Er ist keine Wahrscheinlichkeit in Prozent.' },
  light: { theme: 'gew', name: 'Blitze jetzt', title: 'Blitze jetzt', text: 'Wo es in den letzten Minuten geblitzt hat', layer: 'lightning', nowOnly: true, example: true,
    source: 'Wettersatellit MTG von EUMETSAT, aufbereitet vom DWD',
    about: 'Der Satellit sieht das Aufleuchten der Blitze in den Wolken. Die Karte zeigt ungefähr die letzten fünf Minuten. Wo genau ein Blitz einschlägt, erkennt er nicht.' },
  lpi: { theme: 'gew', name: 'Blitze erwartet', title: 'Blitze erwartet', text: 'Wo das Modell Blitze rechnet', layer: 'lightningfc', scale: 'lpi', example: true,
    source: 'DWD, Modell ICON-D2',
    about: 'Der Blitz-Index des Modells, eine Vorhersage. Gemessene Blitze zeigt die Karte „Blitze jetzt“.' },
  cells: { theme: 'gew', name: 'Zugbahnen', title: 'Zugbahnen', text: 'Wohin jede Gewitterzelle zieht', layer: 'cells', nowOnly: true, example: true,
    source: 'DWD, Verfahren KONRAD3D aus dem Wetterradar',
    about: 'Der Umriss einer Zelle ist gemessen, ihre Bahn für die nächste Stunde vorhergesagt. Beides kommt vom DWD, alle fünf Minuten neu.' },
  hail: { theme: 'gew', name: 'Hagel', title: 'Hagel', text: 'Wo Hagel fällt und wie groß', layer: 'hail', hail: 'meshs', exScale: 'hag', nowOnly: true, example: true,
    source: 'Wetterradar von MeteoSchweiz (Fläche) und DWD (Zellen)',
    about: 'Die Fläche zeigt die größte zu erwartende Korngröße, von April bis September. Die Zellen zeigen, wo das deutsche Radar Hagel erkennt.' },
  poh: { theme: 'gew', name: 'Hagel-Chance', title: 'Hagel-Chance', text: 'Wie wahrscheinlich gerade Hagel fällt', layer: 'hail', hail: 'poh', exScale: 'poh', nowOnly: true, example: true,
    source: 'Wetterradar von MeteoSchweiz (Fläche) und DWD (Zellen)',
    about: 'Wie wahrscheinlich in einer Gewitterwolke Hagel ist, von April bis September aus dem Schweizer Radar. Es reicht ein Stück über die Grenze.' },
  rot: { theme: 'gew', name: 'Drehende Gewitter', title: 'Drehende Gewitter', text: 'Verdacht auf besonders heftige Gewitter', layer: 'rotation', scale: 'rot', example: true,
    source: 'buscosun, berechnet aus dem DWD-Modell ICON-D2',
    about: 'Ein eigener Wert von 0 bis 100 dafür, wie stark sich die Aufwinde im Modell drehen. Er ist nur ein Verdacht, keine Wahrscheinlichkeit in Prozent und keine Warnung.' },
  snowd: { theme: 'schnee', name: 'Schneedecke', title: 'Schneedecke', text: 'Wie hoch der Schnee liegt', layer: 'snow', scale: 'snow', snow: 'depth',
    source: 'DWD, Modell ICON-D2',
    about: 'Die Schneehöhe, wie das Modell sie rechnet. Sie ist nicht gemessen und kann in Tälern und an Graten abweichen.' },
  snowf: { theme: 'schnee', name: 'Neuschnee', title: 'Neuschnee', text: 'Was seit dem Start der Vorhersage dazukommt', layer: 'snow', scale: 'neu', snow: 'fresh', example: true,
    source: 'DWD, Modell ICON-D2',
    about: 'Aller Schnee, der seit dem Start der Modellrechnung bis zur gewählten Uhrzeit fällt. Das Modell startet alle drei Stunden neu.' },
  grenze: { theme: 'schnee', name: 'Schneefallgrenze', title: 'Schneefallgrenze', text: 'Wo es schneit, wenn etwas fällt, und wo es regnet', layer: 'snowline', scale: 'grenze',
    source: 'buscosun, berechnet aus dem DWD-Modell ICON-D2',
    about: 'Aus Temperatur und Geländehöhe berechnet und an Messungen von DWD-Stationen angepasst.' },
  warn: { theme: 'warn', name: 'Warnungen', title: 'Warnungen', text: 'Amtliche Warnungen für dein Gebiet', layer: 'warnings',
    source: 'DWD, GeoSphere Austria und MeteoSchweiz',
    about: 'Die amtlichen Warnungen der drei Wetterdienste, im Wortlaut und alle fünf Minuten neu.' },
};
export const WK_IDS = Object.keys(WK_MAPS) as WkId[];

export const WK_THEMES: readonly { key: WkTheme; name: string; accent: string; maps: WkId[] }[] = ([
  ['regen', 'Regen', '#3A6FA8'], ['wind', 'Wind', '#2F8799'], ['boe', 'Böen', '#B0893A'], ['temp', 'Temperatur', '#C97B47'], ['himmel', 'Himmel', '#6B7A8F'],
  ['gew', 'Gewitter', '#7C6BC4'], ['schnee', 'Schnee', '#5B8DBE'], ['warn', 'Warnungen', '#B5482E'],
] as [WkTheme, string, string][]).map(([key, name, accent]) => ({ key, name, accent, maps: WK_IDS.filter((id) => WK_MAPS[id].theme === key) }));
export const themeOf = (id: WkId) => WK_THEMES.find((t) => t.key === WK_MAPS[id].theme)!;

/** Which map a layer key stands for (first one; the sub-choices decide between the wind, satellite and snow maps). */
export function wkIdOf(layer: LayerKey, sub: { windLevel: WindLevelChoice; sat: 'eu_rgb' | 'world_ir'; snow: 'depth' | 'fresh'; hail: 'meshs' | 'poh' }): WkId | null {
  return WK_IDS.find((id) => {
    const m = WK_MAPS[id];
    return m.layer === layer && (m.windLevel === undefined || m.windLevel === sub.windLevel)
      && (m.sat === undefined || m.sat === sub.sat) && (m.snow === undefined || m.snow === sub.snow) && (m.hail === undefined || m.hail === sub.hail);
  }) ?? null;
}

/** Layers that can lie on top of another map ("Dazu zeigen"). */
export const WK_ADDS = ['wind', 'stations', 'warnings'] as const satisfies readonly LayerKey[];
export type WkAdd = (typeof WK_ADDS)[number];
/** The main map of a set of layers: the first one that is not only an addition, else the first key. */
export function mainLayer(keys: readonly LayerKey[]): LayerKey | null {
  return keys.find((k) => !(WK_ADDS as readonly LayerKey[]).includes(k)) ?? keys[0] ?? null;
}

/** Germany, Austria and Switzerland with a hair of air: start view and "show everything". */
export const WK_BOX: [[number, number], [number, number]] = [[5.75, 45.75], [17.25, 55.1]];
/** Free edges of the map between the panels, for framing (container size in px; `floatHead` = the floating head of touch devices). */
export function wkInsets(w: number, h: number, floatHead: boolean): { top: number; right: number; bottom: number; left: number } {
  if (w <= 640) return h < 720 ? { top: 70, right: 4, bottom: 262, left: 4 } : { top: 76, right: 4, bottom: 286, left: 4 };
  const top = floatHead ? 76 : 14;
  return w <= 960 ? { top, right: 20, bottom: 170, left: 196 } : { top, right: 110, bottom: 122, left: w < 1240 ? 252 : 342 };
}

// ---------------------------------------------------------------------------------------------------------------
// Scales
// ---------------------------------------------------------------------------------------------------------------

type Stop = readonly [value: number, hex: string, alpha: number];
export interface WkScale {
  unit: string;
  /** Short unit behind a value. */
  short: string;
  stops: readonly Stop[];
  ticks: readonly { v: number; label: string; word?: string }[];
  format: (v: number) => string;
  /** Position on the bar, 0 (bottom) … 1. */
  pos: (v: number) => number;
  value: (pos: number) => number;
  /** The layer has no ramp of its own: no handle to hide weak values. */
  fixed?: true;
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** German number with a real minus sign; never "−0". */
export const de = (v: number, digits = 0): string => {
  const r = Number(v.toFixed(digits));
  return (r === 0 ? 0 : r).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
};
/** GeoSphere sends its station names in capitals ("WIEN/HOHE WARTE"). */
export const calmName = (n: string): string => (n !== n.toUpperCase() ? n : n.toLowerCase().replace(/(^|[\s/(.-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()));
const linear = (lo: number, hi: number) => ({
  pos: (v: number) => clamp((v - lo) / (hi - lo), 0, 1),
  value: (p: number) => lo + clamp(p, 0, 1) * (hi - lo),
});
const tick = (v: number, label: string, word?: string) => ({ v, label, word });
const RAIN_LO = 0.05, RAIN_HI = 20;
const GUST = ['#5F8F86', '#5F8F86', '#6FAE8C', '#A2CC86', '#F2D65A', '#EE9A36', '#DB4A32', '#C23A78', '#B45BD0'];
const WIND_ALPHA = [0, 0.12, 0.6, 0.92, 1, 1, 1, 1, 1];
/** Mean wind in blue, as on the previous map (navy, teal, then yellow to violet), but bound to fixed speeds. */
const WIND = ['#1F5592', '#1F5592', '#2C80B4', '#35A9BA', '#5CC79A', '#F2D65A', '#EE9A36', '#DB4A32', '#B45BD0'];
const windStops = (kmh: number[], colors = GUST, alpha = WIND_ALPHA): Stop[] => kmh.map((v, i) => [v, colors[i], alpha[i]]);
const DANGER: readonly Stop[] = [[0, '#F7E058', 0], [8, '#F7E058', 0], [22, '#F7E058', 0.6], [35, '#F5B642', 0.95], [55, '#EE7C2C', 1], [78, '#D83838', 1], [100, '#CC3FAE', 1]];

export const WK_SCALES: Record<ScaleId, WkScale> = {
  rain: {
    unit: 'mm pro Stunde', short: ' mm',
    stops: [[0.05, '#7DB9E8', 0], [0.1, '#6FB0E6', 0.5], [0.5, '#4A9AE2', 0.9], [1, '#2F7FDB', 1], [2, '#3CC382', 1], [4, '#F5C832', 1], [7, '#EE7336', 1], [12, '#D8393C', 1], [20, '#D04AB0', 1]],
    ticks: [tick(0.1, '0,1'), tick(0.5, '0,5', 'leicht'), tick(2, '2', 'mäßig'), tick(10, '10', 'stark'), tick(20, '20')],
    format: (v) => de(v, v < 5 ? 1 : 0),
    pos: (v) => clamp(Math.log(Math.max(v, RAIN_LO) / RAIN_LO) / Math.log(RAIN_HI / RAIN_LO), 0, 1),
    value: (p) => RAIN_LO * (RAIN_HI / RAIN_LO) ** clamp(p, 0, 1),
  },
  temp: {
    unit: 'Grad', short: '°',
    stops: [[-20, '#5B3E96', 1], [-12, '#4767B4', 1], [-5, '#6FA6D6', 1], [0, '#C9E2EC', 1], [4, '#F1EDCF', 1], [7, '#F5E0AE', 1], [10, '#EFC57C', 1], [15, '#DE9A55', 1], [22, '#C96A3A', 1], [29, '#B8322C', 1], [35, '#7E1732', 1]],
    ticks: [tick(-20, '−20'), tick(-10, '−10'), tick(0, '0', 'Frost'), tick(10, '10'), tick(20, '20'), tick(30, '30')],
    format: (v) => de(Math.round(v)), ...linear(-20, 35),
  },
  /** Mean wind near the ground: rarely above 60 km/h, so the colours change earlier than on the gust map. */
  wind: {
    unit: 'km/h', short: ' km/h', stops: windStops([0, 5, 12, 20, 30, 42, 58, 78, 100], WIND, [0, 0.35, 0.75, 0.95, 1, 1, 1, 1, 1]),
    ticks: [tick(0, '0'), tick(20, '20', 'mäßig'), tick(39, '39', 'stark'), tick(62, '62', 'stürmisch'), tick(89, '89', 'Sturm')],
    format: (v) => de(Math.round(v)), ...linear(0, 100),
  },
  gust: {
    unit: 'km/h', short: ' km/h', stops: windStops([0, 10, 25, 40, 55, 75, 100, 120, 140]),
    ticks: [tick(0, '0'), tick(40, '40', 'stark'), tick(62, '62', 'stürmisch'), tick(89, '89', 'Sturm'), tick(118, '118', 'Orkan')],
    format: (v) => de(Math.round(v)), ...linear(0, 140),
  },
  hoch: {
    unit: 'km/h', short: ' km/h', stops: windStops([0, 15, 35, 60, 85, 110, 140, 170, 200], WIND),
    ticks: [0, 50, 100, 150, 200].map((v) => tick(v, String(v))),
    format: (v) => de(Math.round(v)), ...linear(0, 200),
  },
  /** An index of its own, no probability: never with a percent sign. */
  gew: {
    unit: 'Index 0 bis 100', short: ' von 100', stops: DANGER,
    ticks: [tick(20, '20', 'gering'), tick(50, '50', 'möglich'), tick(80, '80', 'hoch'), tick(100, '100')],
    format: (v) => de(Math.round(v)), ...linear(0, 100),
  },
  /** Only for the example weather, like `hag`. */
  poh: {
    unit: 'Prozent', short: ' %', stops: DANGER,
    ticks: [tick(20, '20', 'gering'), tick(50, '50', 'möglich'), tick(80, '80', 'hoch'), tick(100, '100')],
    format: (v) => de(Math.round(v)), ...linear(0, 100),
  },
  lpi: {
    unit: 'Blitz-Index', short: '',
    stops: [[0, '#FFEE78', 0], [0.6, '#FFEE78', 0], [1.5, '#FFEE78', 0.8], [3, '#FFB030', 1], [8, '#F0563C', 1], [15, '#DE3488', 1], [30, '#B457E8', 1]],
    ticks: [tick(2, '2', 'wenige'), tick(10, '10'), tick(20, '20', 'viele'), tick(30, '30')],
    format: (v) => de(Math.round(v)), ...linear(0, 30),
  },
  rot: {
    unit: 'Index 0 bis 100', short: ' von 100',
    stops: [[0, '#7D6CB4', 0], [14, '#7D6CB4', 0], [24, '#7D6CB4', 0.7], [40, '#957CD2', 0.95], [60, '#B58CEB', 1], [80, '#DDB2F8', 1], [100, '#FFFFFF', 1]],
    ticks: [tick(20, '20', 'gering'), tick(50, '50', 'erhöht'), tick(80, '80', 'hoch'), tick(100, '100')],
    format: (v) => de(Math.round(v)), ...linear(0, 100),
  },
  snow: {
    unit: 'Zentimeter', short: ' cm',
    stops: [[0, '#3E6AA6', 0], [0.6, '#3E6AA6', 0], [1.5, '#3E6AA6', 0.8], [10, '#4F86C6', 0.95], [30, '#7FB2E4', 1], [60, '#BBDAF4', 1], [100, '#FFFFFF', 1], [150, '#E6C4F4', 1]],
    ticks: [1, 30, 60, 100, 150].map((v) => tick(v, String(v))),
    format: (v) => de(Math.round(v)), ...linear(0, 150),
  },
  neu: {
    unit: 'Zentimeter', short: ' cm',
    stops: [[0, '#3E6AA6', 0], [0.4, '#3E6AA6', 0], [1, '#4577B6', 0.9], [10, '#7FB2E4', 1], [25, '#FFFFFF', 1], [50, '#E6C4F4', 1]],
    ticks: [1, 10, 25, 50].map((v) => tick(v, String(v))),
    format: (v) => de(Math.round(v)), ...linear(0, 50),
  },
  pop: {
    unit: 'Prozent', short: ' %',
    stops: [[0, '#6FB0E6', 0], [5, '#6FB0E6', 0], [15, '#6FB0E6', 0.6], [30, '#4A9AE2', 0.95], [55, '#3F6FDB', 1], [80, '#6B4FD0', 1], [100, '#A04AC8', 1]],
    ticks: [tick(20, '20'), tick(50, '50', 'möglich'), tick(80, '80', 'hoch'), tick(100, '100')],
    format: (v) => de(Math.round(v)), ...linear(0, 100),
  },
  wolk: {
    unit: 'Prozent bedeckt', short: ' %', fixed: true,
    stops: [[0, '#DCE1E8', 0], [10, '#DCE1E8', 0.05], [40, '#DCE1E8', 0.45], [75, '#DCE1E8', 0.8], [100, '#D3D8E0', 0.95]],
    ticks: [tick(0, '0', 'klar'), tick(50, '50', 'wolkig'), tick(100, '100', 'bedeckt')],
    format: (v) => de(Math.round(v)), ...linear(-5, 105),
  },
  /** Degrees below the temperature at which snow and rain are equally likely (`snowLine.ts`). */
  grenze: {
    unit: 'Grad', short: '°', fixed: true,
    stops: [[-3, '#A9CDF2', 0], [-0.15, '#A9CDF2', 0], [0.15, '#A9CDF2', 0.62], [3, '#C4DDF7', 0.7]],
    ticks: [tick(-3, 'Regen'), tick(3, 'Schnee')],
    format: (v) => (v >= 0 ? 'fällt als Schnee' : 'fällt als Regen'), ...linear(-3, 3),
  },
  /** Only for the example weather; the real hail map keeps its official classes (`hailField.ts`). */
  hag: {
    unit: 'cm Korngröße', short: ' cm',
    stops: [[0, '#96CDEB', 0], [0.35, '#96CDEB', 0], [0.7, '#96CDEB', 0.95], [1.8, '#5ABEBE', 1], [3, '#EBAF3C', 1], [4.4, '#D64B37', 1], [6, '#C04AB0', 1]],
    ticks: [tick(1, '1', 'klein'), tick(2, '2'), tick(4, '4', 'groß'), tick(6, '6')],
    format: (v) => de(v, 1), ...linear(0, 6),
  },
};

export type Rgba = [r: number, g: number, b: number, a: number];
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Colour of a value, mixed between the stops along the bar position (what the eye compares). Alpha 0…1. */
export function colorOf(s: WkScale, v: number): Rgba {
  const p = s.pos(v), st = s.stops;
  let j = 0;
  while (j < st.length - 2 && p > s.pos(st[j + 1][0])) j++;
  const a = st[j], b = st[j + 1], pa = s.pos(a[0]), pb = s.pos(b[0]);
  const f = pb > pa ? clamp((p - pa) / (pb - pa), 0, 1) : 1;
  const ca = rgb(a[1]), cb = rgb(b[1]);
  return [ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f, a[2] + (b[2] - a[2]) * f];
}
export const cssOf = (c: Rgba, alpha = c[3]): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Number(alpha.toFixed(3))})`;
/** 256 RGBA entries along the bar position (small pictures, the bar itself). */
export function lutOf(s: WkScale): Uint8ClampedArray {
  const out = new Uint8ClampedArray(1024);
  for (let i = 0; i < 256; i++) {
    const c = colorOf(s, s.value(i / 255));
    out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = c[3] * 255;
  }
  return out;
}

/**
 * Ramp for a WebGL layer: keys are the layer's own axis 0…1 (`toAxis(value)`), values CSS colours. `cut` hides everything below a
 * value ("nur starke Werte"). `extra` continues the scale beyond its bar.
 */
export function layerRamp(s: WkScale, toAxis: (v: number) => number, cut: number | null = null, extra: readonly Stop[] = []): Record<number, string> {
  const out: Record<number, string> = {};
  const all = [...s.stops, ...extra];
  const put = (axis: number, css: string) => { out[clamp(axis, 0, 1)] = css; };
  const first = all[0], last = all[all.length - 1];
  const at = (v: number): Rgba => (v > s.stops[s.stops.length - 1][0] && extra.length ? [...rgb(last[1]), last[2]] : colorOf(s, v));
  // the axis below and above the scale keeps the end colours
  put(0, cssOf([...rgb(first[1]), cut != null ? 0 : first[2]] as Rgba));
  put(1, cssOf([...rgb(last[1]), last[2]] as Rgba));
  for (const [v, hex, a] of all) {
    const x = toAxis(v);
    if (x < 0 || x > 1) continue;
    put(x, cssOf([...rgb(hex), cut != null && v < cut ? 0 : a] as Rgba));
  }
  // the ends of the axis lie inside the scale: take the colour there, not the end colour
  if (toAxis(first[0]) < 0) for (let i = 0; i < all.length - 1; i++) {
    const xa = toAxis(all[i][0]), xb = toAxis(all[i + 1][0]);
    if (xa < 0 && xb >= 0) { const v = all[i][0] + (all[i + 1][0] - all[i][0]) * (-xa / (xb - xa)); put(0, cssOf(at(v), cut != null && v < cut ? 0 : at(v)[3])); }
  }
  if (toAxis(last[0]) > 1) for (let i = 0; i < all.length - 1; i++) {
    const xa = toAxis(all[i][0]), xb = toAxis(all[i + 1][0]);
    if (xa <= 1 && xb > 1) { const v = all[i][0] + (all[i + 1][0] - all[i][0]) * ((1 - xa) / (xb - xa)); put(1, cssOf(at(v), cut != null && v < cut ? 0 : at(v)[3])); }
  }
  if (cut != null) {
    const x = toAxis(cut), c = at(cut);
    if (x > 0 && x <= 1) { put(x - 0.004, cssOf(c, 0)); put(x, cssOf(c, Math.max(c[3], 0.35))); }
  }
  return out;
}

const RAIN_BEYOND: readonly Stop[] = [[50, '#A23BC0', 1], [120, '#6E2A9C', 1]];
/** Linear radar plane (0…20 mm/h). */
export const rainRampLinear = (cut: number | null) => layerRamp(WK_SCALES.rain, (mm) => mm / PRECIP_VMAX, cut);
/** Logarithmic radar plane (0,06…200 mm/h). */
export const rainRampLog = (cut: number | null) => layerRamp(WK_SCALES.rain, (mm) => precipToU8Log(mm) / 255, cut, RAIN_BEYOND);

/** Value axis of the grid layers: the picture stores 0…1 over [lo, hi] of the scale's own unit. */
export const LAYER_AXIS: Partial<Record<WkId, readonly [lo: number, hi: number]>> = {
  temp: [-20, 40], gust: [0, 144], thunder: [0, 100], lpi: [0, 30], rot: [0, 100], snowd: [0, 150], snowf: [0, 50], pop: [0, 100],
};
export function gridRamp(id: WkId, cut: number | null): Record<number, string> | null {
  const ax = LAYER_AXIS[id], sc = WK_MAPS[id].scale;
  return ax && sc ? layerRamp(WK_SCALES[sc], (v) => (v - ax[0]) / (ax[1] - ax[0]), cut) : null;
}
/** Wind layer: its axis is the speed over the frame's own maximum (`maxMs`, m/s). */
export const windRamp = (id: WkId, cut: number | null) => (maxMs: number): Record<number, string> =>
  layerRamp(WK_SCALES[WK_MAPS[id].scale ?? 'gust'], (kmh) => kmh / 3.6 / maxMs, cut);

/** `?wk=alt` = the map page as before. */
export function wkEnabledFrom(search: string = typeof location !== 'undefined' ? location.search : ''): boolean {
  try { return new URLSearchParams(search).get('wk') !== 'alt'; } catch { return true; }
}
