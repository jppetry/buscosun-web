/**
 * dwdV1.mjs — der NEUE DWD-Baum `/weather/nwp/v1/m/` (E-EX-5, QUELLENMATRIX §6): ab 30.11.2026 der einzige.
 *
 * Am Verzeichnis gemessen (29.11.2026):
 *   <base>/<modell>/p/<PARAM>/r/<JJJJ-MM-TTTHH%3A00>/s/PT<HHH>H<MM>M.grib2                    Einzelfläche
 *   <base>/<modell>/p/<PARAM>/lvt1/100/lv1/<Pa>/r/<lauf>/s/…                                  Druckfläche (85000 = 850 hPa)
 *   <base>/<modell>/p/<PARAM>/lvt1/150/lv1/<n>/r/<lauf>/s/…                                   Modellfläche (T 1…65, HHL 1…66 bei D2)
 *   <base>/<modell>/p/<PARAM>/r/<lauf>/e/<NN>/s/…                                             EPS: ein Member je Datei (D2-EPS 20, EU-EPS/ICON-EPS 40)
 *   Zeitinvariant (CLAT, CLON, HSURF, HHL) je Lauf unter `s/PT000H00M.grib2`; Z0 je Schritt. Bei den EPS liegen selbst
 *   CLAT/CLON je Member (`…/r/<lauf>/e/01/s/PT000H00M.grib2`) — das Gitter ist für alle Member dasselbe, gelesen wird 01.
 * Nur Dreiecksgitter (GDT 101), rohes GRIB2 mit CCSDS (kein bz2) — `decodeGrib2` liest das unverändert (wie AICON).
 * ICON-D2-EPS legt `TOT_PREC` viertelstündlich ab (PT006H15M …); gelesen wird nur die volle Stunde.
 */
import { fetchGribField, headOk, pad3, runIdBack } from './shared.mjs';

export const DWD_V1 = process.env.DWD_V1_BASE || 'https://opendata.dwd.de/weather/nwp/v1/m';

/** Lauf-ID `JJJJMMTTHH` → `JJJJ-MM-TTTHH%3A00` (der Doppelpunkt kodiert, wie am Verzeichnis). */
export const v1Run = (run) => `${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}T${run.slice(8, 10)}%3A00`;
export const v1Step = (h, min = 0) => `PT${pad3(h)}H${String(min).padStart(2, '0')}M.grib2`;

/**
 * URL eines Felds. `opts.pa` = Druckfläche in Pa, `opts.ml` = Modellfläche (Nummer), `opts.member` = EPS-Member (1-basiert).
 */
export function v1Url(model, param, run, step, { pa = null, ml = null, member = null } = {}) {
  const lev = pa != null ? `/lvt1/100/lv1/${pa}` : ml != null ? `/lvt1/150/lv1/${ml}` : '';
  const mem = member != null ? `/e/${String(member).padStart(2, '0')}` : '';
  return `${DWD_V1}/${model}/p/${param}${lev}/r/${v1Run(run)}${mem}/s/${v1Step(step)}`;
}

/**
 * Zellmittelpunkte (CLAT/CLON) eines Modells, einmal je Prozess und Modell. Das Gitter ist laufinvariant; liegt es zum
 * gefragten Lauf (noch) nicht, wird bis zu `back` Läufe zurück gesucht. Gecacht wird das PROMISE (PD-F2a), ein
 * Fehlschlag wird verworfen, damit er nicht für den Rest des Laufs klebt.
 */
const cellsCache = new Map();
export function v1Cells(model, run, slotH, back = 8, { member = null } = {}) {
  if (cellsCache.has(model)) return cellsCache.get(model);
  const o = member != null ? { member } : {};
  const p = (async () => {
    const t0 = Date.parse(`${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}T${run.slice(8, 10)}:00:00Z`);
    for (let b = 0; b <= back; b++) {
      const r = runIdBack(t0, slotH, b);
      if (!(await headOk(v1Url(model, 'CLAT', r, 0, o)))) continue;
      const [lat, lon] = await Promise.all([fetchGribField(v1Url(model, 'CLAT', r, 0, o), { bz2: false }), fetchGribField(v1Url(model, 'CLON', r, 0, o), { bz2: false })]);
      if (lat && lon && lat.values.length === lon.values.length) return { lat: lat.values, lon: lon.values, run: r };
    }
    return null;
  })();
  cellsCache.set(model, p);
  p.then((v) => { if (v == null) cellsCache.delete(model); }, () => cellsCache.delete(model));
  return p;
}

/** Für Prüfungen: der Cache ist prozessweit. */
export function v1CellsReset() { cellsCache.clear(); }
