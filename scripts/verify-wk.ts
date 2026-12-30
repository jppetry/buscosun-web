/** verify:wk — tables of the weather map in the new layout (audit/wetterkarte-neu.md). No browser, no network. */
import { readFileSync } from 'node:fs';
import {
  WK_ADDS, WK_IDS, WK_MAPS, WK_SCALES, WK_THEMES, calmName, colorOf, gridRamp, mainLayer, rainRampLinear, rainRampLog, wkIdOf, wkInsets, windRamp,
} from '../src/map/wk/wkMaps.ts';
import { fieldOf, type FieldSources } from '../src/map/wk/wkField.ts';
import { say } from '../src/map/wk/wkSay.ts';
import { ALL_LAYER_KEYS } from '../src/map/layerTypes.ts';
import type { LayerKey } from '../src/MapView.tsx';

let bad = 0, n = 0;
const add = (name: string, ok: boolean, info = '') => { n++; if (!ok) bad++; console.log(`${ok ? '✔' : '✘'} ${name}${info ? ` — ${info}` : ''}`); };
const alpha = (css: string) => (/^rgba\(/.test(css) ? Number(/,\s*([\d.]+)\)$/.exec(css)![1]) : css === 'transparent' ? 0 : 1);

add('A1 every map hangs in exactly one theme, every theme lists its own maps',
  WK_IDS.every((id) => WK_THEMES.filter((t) => t.maps.includes(id)).length === 1) && WK_THEMES.every((t) => t.maps.every((id) => WK_MAPS[id].theme === t.key)), `${WK_IDS.length} maps, ${WK_THEMES.length} themes`);
add('A2 layer key + sub-choice lead back to the same map', WK_IDS.every((id) => {
  const m = WK_MAPS[id];
  return wkIdOf(m.layer, { windLevel: m.windLevel ?? 'surface', sat: m.sat ?? 'eu_rgb', snow: m.snow ?? 'depth', hail: m.hail ?? 'meshs' }) === id;
}));
{
  const s = (...k: LayerKey[]): LayerKey[] => k;
  add('A3 main map: first key that is no addition, else the first key; the start set opens the rain map with wind lines',
    mainLayer(s('nowcast', 'wind')) === 'nowcast' && mainLayer(s('wind', 'nowcast')) === 'nowcast' && mainLayer(s('wind')) === 'wind' && mainLayer(s('warnings', 'wind')) === 'warnings' && mainLayer(s()) === null && WK_ADDS.length === 3);
}
for (const [k, s] of Object.entries(WK_SCALES)) {
  const v = s.stops.map((x) => x[0]), t = s.ticks.map((x) => s.pos(x.v));
  add(`B ${k}: stops and ticks rise, value ⇄ position agree`, v.every((x, i) => !i || x > v[i - 1]) && t.every((x, i) => !i || x > t[i - 1]) && [0.2, 0.5, 0.8].every((p) => Math.abs(s.pos(s.value(p)) - p) < 1e-6));
}
add('C1 nothing there = nothing drawn (rain, wind, thunder, lightning, rotation, snow, fresh snow, hail)',
  (['rain', 'gust', 'gew', 'lpi', 'rot', 'snow', 'neu', 'hag'] as const).every((k) => colorOf(WK_SCALES[k], 0)[3] === 0) && colorOf(WK_SCALES.snow, 0.5)[3] === 0);
{
  const at = (r: Record<number, string>, x: number) => { const k = Object.keys(r).map(Number).sort((a, b) => a - b); let q = k[0]; for (const z of k) if (z <= x + 1e-9) q = z; return alpha(r[q]); };
  add('C2 the handle hides what lies below it and keeps what lies above', at(rainRampLinear(2), 0.05) === 0 && at(rainRampLinear(2), 0.9) > 0.9 && at(rainRampLog(2), 0.1) === 0
    && at(windRamp('gust', 40)(40), 0) === 0 && at(gridRamp('gust', 62)!, 0.2) === 0 && at(gridRamp('gust', 62)!, 0.8) > 0.9 && at(gridRamp('temp', null)!, 0.1) === 1);
  const keys = (r: Record<number, string>) => Object.keys(r).map(Number);
  add('C3 every ramp stays inside the axis 0…1', [rainRampLinear(null), rainRampLog(null), windRamp('w10', null)(40), gridRamp('temp', null)!, gridRamp('snowd', 30)!].every((r) => keys(r).every((x) => x >= 0 && x <= 1)));
}
add('D1 the free field for the map is wider than nothing on every screen', [[320, 560], [360, 640], [390, 844], [640, 900], [820, 1180], [961, 700], [1440, 836], [2560, 1300]].every(([w, h]) => {
  const q = wkInsets(w, h, w < 1024); return w - q.left - q.right > 220 && h - q.top - q.bottom > 150;
}));
add('D2 station names in capitals are calmed, others stay', calmName('WIEN/HOHE WARTE') === 'Wien/Hohe Warte' && calmName('Bad Ragaz') === 'Bad Ragaz', calmName('GRAZ-THALERHOF'));
{
  const left = ALL_LAYER_KEYS.filter((k) => !WK_IDS.some((id) => WK_MAPS[id].layer === k));
  add('F1 every layer of the map engine has a map, except the two left out on purpose', left.join() === 'confidence,flownowcast', left.join(', '));
  // west half 2 degrees above the snow threshold (rain), east half 2 degrees below (snow)
  const uv = (lon: number, lat: number) => [(lon + 180) / 360, (90 - lat) / 180];
  const [x0, y0] = uv(5, 56), [x1, y1] = uv(18, 45), w = 27, h = 23;
  const field = Float32Array.from({ length: w * h }, (_, i) => (i % w < 13 ? 2 : -2));
  const src = { snowline: { field, width: w, height: h, uvBounds: [x0, y0, x1, y1] } } as unknown as FieldSources;
  const f = fieldOf(src, 'grenze', 0, 0)!;
  add('F2 snow line: rain side negative, snow side positive, outside no value', f(7, 50)! < 0 && f(15, 48)! > 0 && f(30, 50) === null);
  const flat = (v: number) => ({ snowline: { field: new Float32Array(w * h).fill(v), width: w, height: h, uvBounds: [x0, y0, x1, y1] } }) as unknown as FieldSources;
  const words = (v: number, ground: number) => say({ id: 'grenze', minutes: 0, field: fieldOf(flat(v), 'grenze', 0, 0), places: [], height: () => ground, until: '', example: false });
  add('F3 snow line in words: below, above and between, 0,65 degrees per 100 m', words(-9, 900).head === 'Es schneit bis ganz unten' && words(20, 900).head.startsWith('Überall Regen')
    && say({ id: 'grenze', minutes: 0, field: (_, lat) => (lat > 50 ? 0.1 : -1.95), places: [], height: () => 900, until: '', example: false }).head === 'In den Alpen schneit es ab etwa 1.200 Metern');
  // two clock hours; north row first: 0,2 in the north, 0,6 in the south, one missing cell in the second hour
  const H = 3_600_000, grid = { width: 2, height: 2, deg: 10, lat0: 45, lon0: 5 };
  const pop = { pop: [{ fromMs: 0, validAt: new Date(H), grid, values: Float32Array.of(0.2, 0.2, 0.6, 0.6) }, { fromMs: H, validAt: new Date(2 * H), grid, values: Float32Array.of(0.2, NaN, 0.6, 0.6) }] } as unknown as FieldSources;
  const q = fieldOf(pop, 'pop', 0.5 * H, 0)!;
  add('F4 chance of rain: percent of the clock hour, north on top, a gap stays a gap', Math.abs(q(10, 50)! - 40) < 1e-3 && q(10, 47)! > q(10, 53)! && q(16.4, 48.2) === null
    && fieldOf(pop, 'pop', H, 0)!(10, 50) === null && fieldOf(pop, 'pop', 2 * H, 0) === null);
  const winter = say({ id: 'poh', minutes: 0, field: null, places: [], height: null, until: '', example: false, error: 'x', hail: { product: 'poh', chMaxCm: null, chPercent: null, deCells: 0, season: false } });
  add('F5 hail chance: out of season it says so instead of an error', winter.quiet === true && !winter.state && /Winterpause/.test(winter.head));
}
{
  add('G1 wind and gusts each have a tile of their own, wind comes right after rain', WK_THEMES[1].key === 'wind' && WK_THEMES[1].maps[0] === 'w10' && !WK_THEMES[1].maps.includes('gust')
    && WK_THEMES[2].name === 'Böen' && WK_THEMES[2].maps.join() === 'gust' && WK_MAPS.gust.layer === 'gust' && WK_MAPS.w10.layer === 'wind');
  add('G6 light mean wind is blue at the ground and aloft, gusts are not', ([['wind', 10], ['wind', 20], ['hoch', 35], ['hoch', 60]] as const).every(([k, v]) => { const c = colorOf(WK_SCALES[k], v); return c[2] > c[1] && c[1] > c[0]; }) && ((c) => c[1] > c[2])(colorOf(WK_SCALES.gust, 30)));
  add('G2 every map names its source and says what it shows', WK_IDS.every((id) => WK_MAPS[id].source.length > 9 && WK_MAPS[id].about.length > 40));
  add('G3 own indices carry no percent sign, probabilities do', WK_SCALES.gew.short === ' von 100' && WK_SCALES.rot.short === ' von 100' && WK_SCALES.pop.short === ' %' && WK_SCALES[WK_MAPS.poh.exScale!].short === ' %');
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const told = ['src/map/wk/wkMaps.ts', 'src/map/wk/wkSay.ts', 'src/map/wk/WkShell.tsx', 'src/map/layerCatalog.ts', 'src/components/LayerInfoPanel.tsx', 'src/router/urlState.ts', 'src/seo/layerSeoTexts.ts',
    'scripts/seo/audiences.mjs', 'scripts/seo/explainers.mjs', 'scripts/seo/tools.mjs'].filter((f) => /Sferics|Linet|Blitz(ortungs)?netz|Blitz[^.]{0,60}(letzten Stunde|60 Min)|Einschläge der letzten|Österreich folgt/.test(read(f)));
  add('G4 lightning is told as what it is (satellite, minutes) everywhere, Austria has its warnings', told.length === 0, told.join(', '));
  const flash = say({ id: 'snowf', minutes: 0, field: () => 12, places: [{ name: 'Oberstdorf', lat: 47.4, lon: 10.3, cc: 'DE', pop: 9900 }] as never, height: null, until: '', since: '04:00', example: false });
  add('G5 fresh snow names the start of the count', /ab 04:00 Uhr/.test(flash.more), flash.more);
  const src = ['wkSay.ts', 'wkMaps.ts', 'WkShell.tsx', 'WkPlaceCard.tsx'].map((f) => readFileSync(new URL(`../src/map/wk/${f}`, import.meta.url), 'utf8')).join('\n');
  const text = [...src.matchAll(/'([^'\n]{3,})'|`([^`\n]{3,})`/g)].map((m) => m[1] ?? m[2]).join('\n');
  add('E1 wording: never „sicher"/„unsicher", no emoji', !/\b(un)?sicher\b/i.test(text) && !/\p{Extended_Pictographic}/u.test(text));
  add('E2 a failed warning source never reads as „no warnings"', /nicht abrufbar/.test(src) && /Das heißt nicht, dass keine gelten/.test(src));
}
console.log(`\nverify:wk — ${n - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
