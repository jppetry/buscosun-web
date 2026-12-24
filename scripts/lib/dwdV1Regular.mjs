/**
 * dwdV1Regular.mjs — ICON-D2 aus dem NEUEN DWD-Baum (`/v1/m/icon-d2`, nur Dreiecksgitter) auf das ALTE reguläre Gitter
 * der Kartenlinie (E-EX-5). Die Repack-Linie und die Client-Module, die sie benutzt, rechnen auf 1215 × 746 Punkten zu
 * 0,02° ab 43,18 °N / −3,94 °E (`scanMode` 64, Zeilen Süd → Nord); dieser Kopf wird hier exakt nachgebildet.
 *
 * Gemessen am 29.11.2026 (Lauf 2026112912, alter Baum gegen neuen): das alte reguläre Produkt des DWD ist der NÄCHSTE
 * GÜLTIGE Dreieckszellen-Mittelpunkt je Gitterpunkt — mit genau dieser Regel sind 99,1–99,9 % der Werte bitgleich
 * (t_2m, tot_prec, vmax_10m, cape_ml, u_10m, h_snow, uh_max, hsurf), die Maske stimmt zu 99,6 %. Der Rest ist die
 * Nachbarzelle (≈ 2 km): der DWD ordnet dort anders zu (vermutlich über das umschließende Dreieck); die Abstandsformel
 * (eben, Großkreis, Sehne) ändert daran nichts — ebenfalls gemessen. Zellen ohne Wert (Bitmap, Randzone, 16 968 Zellen)
 * werden übersprungen, wie beim DWD; weiter als `REPACK_V1_MAX_DEG` (0,02°) von jeder gültigen Zelle bleibt der Punkt leer.
 */
import { decodeGrib2 } from '../../src/sources/gribDecode.ts';
import { buildUnstructuredIndex } from '../point/adapters/sample.mjs';

export const DWD_V1_BASE = (process.env.DWD_V1_BASE || 'https://opendata.dwd.de/weather/nwp/v1/m').replace(/\/+$/, '');
const MAX_DEG = Number(process.env.REPACK_V1_MAX_DEG || 0.02);

/** Der Kopf des alten regulären ICON-D2-Gitters, wie `decodeGrib2` ihn aus dem alten Baum las (29.11.2026). */
export const ICON_D2_REGULAR = Object.freeze({
  ni: 1215, nj: 746, lat1: 43.18, lon1: -3.9399999999999977, lat2: 58.08, lon2: 20.34, di: 0.02, dj: 0.02, scanMode: 64,
  unstructured: false,
});
/** Dasselbe für das alte reguläre ICON-EU-Gitter (Europa, 0,0625°). */
export const ICON_EU_REGULAR = Object.freeze({
  ni: 1377, nj: 657, lat1: 29.5, lon1: -23.5, lat2: 70.5, lon2: 62.5, di: 0.0625, dj: 0.0625, scanMode: 64, unstructured: false,
});
/** Altes Gitter je Modell und wie weit eine gültige Zelle höchstens entfernt sein darf (ICON-EU: eine Maschenweite). */
const REGULAR = { 'icon-d2': { grid: ICON_D2_REGULAR, maxDeg: MAX_DEG }, 'icon-eu': { grid: ICON_EU_REGULAR, maxDeg: 0.0625 } };

const pad3 = (n) => String(n).padStart(3, '0');
export const v1IsoRun = (run) => `${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}T${run.slice(8, 10)}%3A00`;
/** `level` (optional): `{ lvt, lv }` = Schichttyp und Wert im neuen Baum, z. B. Druckfläche `{ lvt: 100, lv: '85000' }` (Pa). */
export const v1StepsDir = (run, param, { model = 'icon-d2', level = null } = {}) =>
  `${DWD_V1_BASE}/${model}/p/${param.toUpperCase()}${level ? `/lvt1/${level.lvt}/lv1/${level.lv}` : ''}/r/${v1IsoRun(run)}/s/`;
export const v1StepUrl = (run, param, step, where) => `${v1StepsDir(run, param, where)}PT${pad3(step)}H00M.grib2`;
export const isV1Url = (url) => url.startsWith(`${DWD_V1_BASE}/`);
/** Lauf-ID aus einer v1-URL (`…/r/2026-11-29T12%3A00/…` → `2026112912`). */
export function runOfV1Url(url) {
  const m = /\/r\/(\d{4})-(\d\d)-(\d\d)T(\d\d)%3A00\//.exec(url);
  return m ? `${m[1]}${m[2]}${m[3]}${m[4]}` : null;
}
/** Modell aus einer v1-URL (`…/m/icon-eu/p/…` → `icon-eu`). */
export const modelOfV1Url = (url) => url.slice(DWD_V1_BASE.length + 1).split('/')[0];
/** Eindeutiger Cache-Dateiname (die v1-Dateien heißen alle `PT…H00M.grib2`). */
export const v1CacheName = (url) => url.slice(DWD_V1_BASE.length + 1).replace(/%3A/g, '').replace(/[/]/g, '_');

/**
 * Index regulärer Gitterpunkt → Dreieckszelle (−1 = leer), einmal je Lauf und Modell. Gültig ist eine Zelle, die im Referenzfeld
 * T_2M zum Schritt 0 einen Wert trägt (die Randzone ohne Wert ist bei allen Feldern dieselbe — gemessen an T_2M, TOT_PREC,
 * T 850, HHL). `getBytes(url)` liefert rohe GRIB2-Bytes (der Plattencache des Producers).
 */
const indexCache = new Map();
export function regularIndexFor(run, getBytes, model = 'icon-d2') {
  const key = `${model}/${run}`;
  if (indexCache.has(key)) return indexCache.get(key);
  const p = (async () => {
    const [la, lo, ref] = await Promise.all(['CLAT', 'CLON', 'T_2M'].map(async (q) => decodeGrib2(new Uint8Array(await getBytes(v1StepUrl(run, q, 0, { model }))))));
    const keep = [];
    for (let c = 0; c < ref.values.length; c++) if (Number.isFinite(ref.values[c])) keep.push(c);
    const { grid: g, maxDeg } = REGULAR[model];
    const tier = { id: `${model}-regular`, lat0: g.lat1, lon0: g.lon1, deg: g.di, ny: g.nj, nx: g.ni };
    const kLat = Float32Array.from(keep, (c) => la.values[c]), kLon = Float32Array.from(keep, (c) => lo.values[c]);
    const near = buildUnstructuredIndex(kLat, kLon, tier);
    if (!near) throw new Error(`dwdV1Regular: kein Index für ${key}`);
    const idx = new Int32Array(near.length).fill(-1);
    const rad = Math.PI / 180;
    for (let j = 0; j < g.nj; j++) {
      const lat = g.lat1 + j * g.dj, cos = Math.cos(lat * rad);
      for (let i = 0; i < g.ni; i++) {
        const k = j * g.ni + i, c = near[k];
        if (c < 0) continue;
        const dx = (kLon[c] - (g.lon1 + i * g.di)) * cos, dy = kLat[c] - lat;
        if (dx * dx + dy * dy <= maxDeg * maxDeg) idx[k] = keep[c];
      }
    }
    return idx;
  })();
  indexCache.set(key, p);
  p.catch(() => indexCache.delete(key));
  return p;
}

/** Ein dekodiertes v1-Feld (Dreiecksgitter) als Feld auf dem alten regulären Gitter: alter Gitterkopf, Produktkopf neu. */
export function remapToRegular(field, idx, model = 'icon-d2') {
  if (!field.unstructured) return field;
  const g = REGULAR[model].grid;
  const values = new Float32Array(g.ni * g.nj).fill(NaN);
  for (let k = 0; k < values.length; k++) {
    const c = idx[k];
    if (c >= 0) { const v = field.values[c]; if (Number.isFinite(v)) values[k] = v; }
  }
  const head = { ...field };
  delete head.values;
  return { ...head, ...g, values };
}
