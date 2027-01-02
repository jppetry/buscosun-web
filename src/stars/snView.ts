/** Stargazing — the address: which page, which place, which night, what the map shows (pure). */
import { CUBE_DOMAIN } from '../point/cubeFormat';
import { snObject } from './snObjects';

export type SnLayer = 'sterne' | 'klar' | 'licht';
export const SN_LAYERS: readonly (readonly [SnLayer, string, string])[] = [['sterne', 'Sterne', 'Wo leuchten sie in dieser Nacht?'], ['klar', 'Klarer Himmel', 'Nur die Vorhersage'], ['licht', 'Stadtlicht', 'Wo ist es dunkel genug?']];
export interface SnAt { lat: number; lon: number; name?: string }
/** `id` = object or event of the page, `date` = the evening the night starts (`null` = tonight), `at` = `null` keeps the last place */
export interface SnView { page: 'map' | 'place' | 'object' | 'event'; id: string; at: SnAt | null; date: string | null; layer: SnLayer }

const round = (v: number) => Math.round(v * 1000) / 1000;
export function snParse(search: string): SnView {
  const q = new URLSearchParams(search), o = q.get('objekt') ?? '', e = q.get('termin') ?? '', d = q.get('nacht') ?? '';
  const spot = /^(\d{1,2}(?:\.\d+)?),(\d{1,2}(?:\.\d+)?)$/.exec(q.get('ort') ?? ''), lat = Number(spot?.[1]), lon = Number(spot?.[2]), c = CUBE_DOMAIN;
  const at = spot && lat >= c.latMin && lat <= c.latMax && lon >= c.lonMin && lon <= c.lonMax ? { lat: round(lat), lon: round(lon), ...(q.get('name') ? { name: q.get('name')!.slice(0, 60) } : {}) } : null;
  const page = snObject(o) ? 'object' : /^[a-z]+-\d{4}-\d\d-\d\d$/.test(e) ? 'event' : q.get('himmel') === '1' ? 'place' : 'map';
  return { page, id: page === 'object' ? o : page === 'event' ? e : '', at, date: /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) ? d : null, layer: SN_LAYERS.find(([k]) => k === q.get('ansicht'))?.[0] ?? 'sterne' };
}
export function snUrl(v: SnView): string {
  const q: string[] = [];
  if (v.at) q.push(`ort=${round(v.at.lat)},${round(v.at.lon)}`);
  if (v.at?.name) q.push(`name=${encodeURIComponent(v.at.name)}`);
  if (v.date) q.push(`nacht=${v.date}`);
  if (v.layer !== 'sterne') q.push(`ansicht=${v.layer}`);
  if (v.page === 'place') q.push('himmel=1');
  if (v.page === 'object') q.push(`objekt=${v.id}`);
  if (v.page === 'event') q.push(`termin=${v.id}`);
  return `/sternennacht${q.length ? `?${q.join('&')}` : ''}`;
}
