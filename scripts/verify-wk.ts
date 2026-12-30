/** verify:wk — tables of the weather map in the new layout (audit/wetterkarte-neu.md). No browser, no network. */
import { readFileSync } from 'node:fs';
import {
  WK_ADDS, WK_IDS, WK_MAPS, WK_SCALES, WK_THEMES, calmName, colorOf, gridRamp, mainLayer, rainRampLinear, rainRampLog, wkIdOf, wkInsets, windRamp,
} from '../src/map/wk/wkMaps.ts';
import type { LayerKey } from '../src/MapView.tsx';

let bad = 0, n = 0;
const add = (name: string, ok: boolean, info = '') => { n++; if (!ok) bad++; console.log(`${ok ? '✔' : '✘'} ${name}${info ? ` — ${info}` : ''}`); };
const alpha = (css: string) => (/^rgba\(/.test(css) ? Number(/,\s*([\d.]+)\)$/.exec(css)![1]) : css === 'transparent' ? 0 : 1);

add('A1 every map hangs in exactly one theme, every theme lists its own maps',
  WK_IDS.every((id) => WK_THEMES.filter((t) => t.maps.includes(id)).length === 1) && WK_THEMES.every((t) => t.maps.every((id) => WK_MAPS[id].theme === t.key)), `${WK_IDS.length} maps, ${WK_THEMES.length} themes`);
add('A2 layer key + sub-choice lead back to the same map', WK_IDS.every((id) => {
  const m = WK_MAPS[id];
  return wkIdOf(m.layer, { windLevel: m.windLevel ?? 'surface', sat: m.sat ?? 'eu_rgb', snow: m.snow ?? 'depth' }) === id;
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
  const src = ['wkSay.ts', 'wkMaps.ts', 'WkShell.tsx', 'WkPlaceCard.tsx'].map((f) => readFileSync(new URL(`../src/map/wk/${f}`, import.meta.url), 'utf8')).join('\n');
  const text = [...src.matchAll(/'([^'\n]{3,})'|`([^`\n]{3,})`/g)].map((m) => m[1] ?? m[2]).join('\n');
  add('E1 wording: never „sicher"/„unsicher", no emoji', !/\b(un)?sicher\b/i.test(text) && !/\p{Extended_Pictographic}/u.test(text));
  add('E2 a failed warning source never reads as „no warnings"', /nicht abrufbar/.test(src) && /Das heißt nicht, dass keine gelten/.test(src));
}
console.log(`\nverify:wk — ${n - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
