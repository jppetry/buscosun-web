/** Vertical section — classes, colours and sentences (pure). Every sentence names a value, never a verdict. */
import { atSpot, ceiling, cloud, clamp, cover, ground, zero, type Reading, type Section, type Spot } from './field';

export type View = 'w' | 'g' | 't' | 'c';
export const VIEWS: readonly (readonly [View, string])[] = [['w', 'Wind'], ['g', 'Böen'], ['t', 'Temperatur'], ['c', 'Wolken']];

// Wind in Beaufort steps, gusts in the thresholds of the DWD warnings, temperature in 5-degree steps.
export const WB = [0, 20, 29, 39, 62, 75, 118], WN = ['schwach', 'mäßig', 'frisch', 'stark', 'stürmisch', 'Sturm', 'Orkan'], WC = ['#f3ecd9', '#ecd8a8', '#e4b873', '#d58a4e', '#bb523e', '#862a42', '#451736'];
export const GB = [0, 50, 65, 90, 105, 120], GN = ['schwächer', 'Wind', 'Sturm', 'schwer', 'orkanartig', 'Orkan'], GC = [WC[0], WC[2], WC[3], WC[4], WC[5], WC[6]], GW = ['keine markanten Böen', 'Windböen', 'Sturmböen', 'schwere Sturmböen', 'orkanartige Böen', 'Orkanböen'];
export const TB = [-99, -20, -15, -10, -5, 0, 5, 10, 15], TC = ['#2f4a78', '#456799', '#688bb8', '#97b3d1', '#c9d8e4', '#f2e2c4', '#e8c088', '#db965c', '#c2603f'];
export const classOf = (b: readonly number[], v: number) => { let i = 0; while (i < b.length - 1 && v >= b[i + 1]) i++; return i; };
export const isDark = (c: string) => { const n = parseInt(c.slice(1), 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 < 150; };
export const BLANK = '#dde3e0';

const BEAUFORT: readonly (readonly [number, string, string])[] = [
  [1, 'windstill', 'Rauch steigt senkrecht auf.'], [6, 'leiser Zug', 'Kaum zu spüren.'], [12, 'leichte Brise', 'Im Gesicht gerade zu spüren.'], [20, 'schwache Brise', 'Blätter und dünne Zweige bewegen sich.'],
  [29, 'mäßige Brise', 'Zweige bewegen sich, loses Papier fliegt hoch.'], [39, 'frische Brise', 'Kleine Bäume schwanken.'], [50, 'starker Wind', 'Dicke Äste bewegen sich, ein Schirm ist schwer zu halten.'],
  [62, 'steifer Wind', 'Bäume schwanken, gegen den Wind zu gehen ist mühsam.'], [75, 'stürmischer Wind', 'Zweige brechen ab, das Gehen fällt sehr schwer.'], [89, 'Sturm', 'Äste brechen ab, Ziegel können sich lösen.'],
  [103, 'schwerer Sturm', 'Bäume können umstürzen.'], [118, 'orkanartiger Sturm', 'Viele Bäume stürzen um, schwere Schäden.'], [Infinity, 'Orkan', 'Schwerste Schäden sind möglich.'],
];
export const beaufort = (v: number) => { const i = BEAUFORT.findIndex((b) => v < b[0]); return { n: i, name: BEAUFORT[i][1], feel: BEAUFORT[i][2] }; };

export const num = (x: number) => (Math.round(x) || 0).toLocaleString('de-DE').replace('-', '−');
export const deg = (x: number) => `${num(x)}°`;
const r50 = (z: number) => num(Math.round(z / 50) * 50);
const ROSE = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
export const rose = (x: number) => ROSE[Math.round(x / 45) % 8];

const SIDES = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
export const compassWord = (x: number) => SIDES[Math.round((((x % 360) + 360) % 360) / 45) % 8];

// ---------- time (always the local time of the region)
const ZONE = 'Europe/Berlin', part = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('de-DE', { timeZone: ZONE, ...o });
export function timeOf(d: Section, h: number) {
  const t = d.t0 + Math.round(h) * 3_600_000, day = (v: number) => part(v, { year: 'numeric', month: '2-digit', day: '2-digit' }), now = d.t0;
  const word = day(t) === day(now) ? 'heute' : day(t) === day(now + 86_400_000) ? 'morgen' : 'übermorgen';
  return { hr: parseInt(part(t, { hour: '2-digit', hourCycle: 'h23' }), 10), word, short: part(t, { weekday: 'short' }).replace('.', '') };
}
export const said = (d: Section, h: number) => { const t = timeOf(d, h); return `${t.word} um ${t.hr} Uhr`; };
export const stamp = (t: number, minute = false) => part(t, { day: 'numeric', month: 'long', hour: '2-digit', ...(minute ? { minute: '2-digit' } : {}) });

// ---------- names in a sentence
const FEM = /(spitze|wand|kuppe|höhe|alm|alpe|platte|schneide?|zinne|nadel|kanzel|warte|mauer|kappe|nase|scharte|fluh|flue|furka|rotte|leite)$/i;
const MASC = /^(?:piz|pizzo|mont|monte) |(berg|kopf|köpfl|köpfle|kogel|kögele?|kofel|horn|hörnle|joch|jöchl|stein|stock|gipfel|spitz|spitzl|eck|egg|turm|grat|sattel|pass|buckel|bühel|hübel|kulm|nock|fels|felsen|first|zahn|arber|brocken|boden|schrofen|see|palfen|rücken|ries|mandl|kamm|garten|massiv|schauinsland|belchen|blauen|watzmann|säntis|pilatus|ortler|glockner|venediger|dachstein|waxenstein|motta|gotthard)$/i;
const ADJ = /^(Groß|Klein|Hoh|Hinter|Vorder|Ober|Unter|Link|Recht|Mittler|Östlich|Westlich|Südlich|Nördlich|Schwarz|Weiß|Rot|Grün|Alt|Wild|Steinern|Brennend)(er|e|es)\s/;
/** „am Patscherkofel", „an der Zugspitze", „am Großen Arber", „auf Piz Buin", „in Innsbruck". */
export function at(s: Spot): string {
  if (s.t === 'h') return `in ${s.n}`;
  if (s.t === 'x') return s.n.startsWith('Mitte') ? 'in der Mitte der Linie' : `am ${s.n.replace('ter Punkt', 'ten Punkt').toLowerCase().replace('punkt', 'Punkt')}`;
  if (s.t === 't') return s.town === false ? `bei ${s.n}` : `in ${s.n}`;
  const a = ADJ.exec(s.n), bent = a ? s.n.replace(ADJ, `${a[1]}en `) : s.n;
  if (FEM.test(s.n) || a?.[2] === 'e') return `an der ${bent}`;
  return MASC.test(s.n) || a ? `am ${bent}` : `am Gipfel ${s.n}`;
}
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const TIMES = ['', '', 'doppelt', 'dreimal', 'viermal', 'fünfmal', 'sechsmal', 'siebenmal', 'achtmal', 'neunmal', 'zehnmal'];

function outlook(d: Section, m: Spot, k: 'w' | 'g', h: number): string {
  const a = Array.from({ length: d.H }, (_, i) => atSpot(d, i, m)[k] ?? 0), now = Math.round(h);
  let p = now;
  for (let i = now; i < d.H; i++) if (a[i] > a[p]) p = i;
  const max = a[p];
  let calm = -1;
  for (let i = p + 1; i < d.H; i++) if (a.slice(i).every((v) => v < max * 0.55)) { calm = i; break; }
  if (max < 30) return max - a[now] < 6 ? 'Es bleibt ruhig.' : `Am stärksten ${said(d, p)} mit ${num(max)} km/h.`;
  return `${max - a[now] < 6 ? 'Stärker wird es nicht mehr' : `Am stärksten ${said(d, p)} mit ${num(max)} km/h`}${calm > 0 ? `, ab ${said(d, calm).replace(' um ', ' ')} deutlich ruhiger.` : '.'}`;
}
/** The place whose gusts the sentence names: gusts exist only at the ground. */
export const gustSpot = (d: Section) => [...d.spots].filter((s) => s.v).sort((a, b) => Number(b === d.main) - Number(a === d.main) || Number(b === d.low) - Number(a === d.low))[0] ?? d.low;

export function sentence(d: Section, h: number, view: View): [string, string] {
  const A = d.main, B = d.low, a = atSpot(d, h, A), b = atSpot(d, h, B), same = A === B;
  if (view === 'w') {
    if (same) return [`${cap(at(A))} weht Wind mit ${num(a.w)} km/h.`, outlook(d, A, 'w', h)];
    const r = a.w / Math.max(1, b.w), n = Math.round(r);
    const t = a.w < 15 && b.w < 15 ? 'Oben und unten weht kaum Wind.' : b.w < 6 && a.w >= 20 ? `${cap(at(A))} ${num(a.w)} km/h, ${at(B)} fast windstill.`
      : r >= 1.75 ? `${cap(at(A))} weht es rund ${TIMES[n] ?? 'zehnmal'} so stark wie ${at(B)}.` : r <= 0.6 ? `${cap(at(B))} weht es stärker als ${at(A)}.` : 'Oben und unten weht es ähnlich stark.';
    return [t, `Oben ${num(a.w)} km/h, unten ${num(b.w)}. ${outlook(d, A, 'w', h)}`];
  }
  if (view === 'g') {
    const G = gustSpot(d), g = atSpot(d, h, G).g;
    if (g == null) return ['Keine Angabe zu Böen.', 'Die Vorhersage liefert für diese Stunde keinen Wert.'];
    return [`Böen bis ${num(g)} km/h ${at(G)}.`, `${G === B || b.g == null ? '' : `${cap(at(B))} sind es ${num(b.g)} km/h. `}${outlook(d, G, 'g', h)}`];
  }
  if (view === 't') {
    const warm = d.spots.filter((s) => s.v && s.e > B.e + 150).map((s) => ({ s, t: atSpot(d, h, s).t })).sort((x, y) => y.t - x.t)[0], z = zero(d, h, B.x) ?? zero(d, h, A.x);
    const line = z == null ? 'Es herrscht Frost bis zum Boden.' : z >= d.top - 20 ? `Die Nullgradgrenze liegt über ${r50(d.top)} m.` : `Die Nullgradgrenze liegt bei rund ${r50(z)} m.`;
    return [warm && warm.t - b.t >= 1 ? `Oben ist es wärmer: ${at(warm.s)} ${deg(warm.t)}, ${at(B)} ${deg(b.t)}.` : same ? `${cap(at(A))} ${deg(a.t)}.` : `${cap(at(A))} ${deg(a.t)}, ${at(B)} ${deg(b.t)}.`, line];
  }
  const c = cover(d, h, B.x), cb = ceiling(d, h, A.x), pc = (v: number | null) => (v == null ? 'keine Angabe' : `${num(v)} %`);
  const t = d.est ? 'Für diese Linie gibt es kein Wolkenbild.' : d.ceil === undefined ? 'Die Wolkenhöhe wird noch geladen.' : cb == null ? 'Keine Angabe zur Wolkenhöhe.' : cb === 0 ? 'Keine geschlossene Wolkendecke.'
    : cb < 0 || (A.t !== 'h' && cb < A.e - 50) ? (A.t === 'h' ? 'Die Wolken liegen auf.' : `${cap(at(A))} steckst du wahrscheinlich in Wolken.`) : cb > d.top ? `Die Wolken hängen hoch, ab rund ${r50(cb)} m.` : `Die Wolken beginnen bei rund ${r50(cb)} m.`;
  return [t, `So viel Himmel ist ${B.t === 't' ? `über ${B.n}` : 'hier'} bedeckt: tiefe Wolken ${pc(c[0])}, mittelhohe ${pc(c[1])}, hohe ${pc(c[2])}.`];
}

export const frost = (t: number) => (t >= 0.5 ? 'über dem Gefrierpunkt' : t <= -0.5 ? 'Frost' : 'um den Gefrierpunkt');
export function cloudWord(d: Section, h: number, x: number, z: number): string {
  if (!d.R) return 'keine Angabe';
  const c = cloud(d, h, x, Math.max(z, ground(d, x) + 20));
  return c >= 0.5 ? 'wahrscheinlich in Wolken' : c >= 0.1 ? 'einzelne Wolken' : 'wolkenfrei';
}
export const tone = (v: View, p: Reading) => (v === 't' ? TC[classOf(TB, p.t)] : v === 'g' ? (p.g == null ? BLANK : GC[classOf(GB, p.g)]) : WC[classOf(WB, p.w)]);
export const show = (v: View, p: Reading) => (v === 't' ? deg(p.t) : v === 'g' ? (p.g == null ? 'nur am Boden' : `${num(p.g)} km/h`) : `${num(p.w)} km/h`);
/** „2.250 m, über Innsbruck" for a free point. */
export function nearName(d: Section, x: number): string {
  const s = [...d.spots].filter((q) => q.t !== 'h').sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  if (!s) return `${num(x * d.km)} km ab Start`;
  const km = Math.abs(s.x - x) * d.km;
  return s.t === 'x' ? `${num(x * d.km)} km ab Start` : km < 1 ? `über ${s.n}` : `${num(km)} km neben ${s.n}`;
}
export const stepOf = (d: Section) => (d.top - d.bot > 2600 ? 1000 : 500);
export const snap = (v: number, by: number) => Math.round(v / by) * by;
export { clamp };
