/** Live record or archive event → what the tabs "Lage" and "Forst" need (`DossierTarget`). Pure. */
import type { FireRecord } from '../footprint/fireRegistry';
import type { FirmsRow } from '../sources/firmsHotspots';
import type { HistoryIndexEntry } from '../history/historyArtifacts';
import type { HistoryEvent } from '../history/historyEvents';
import type { DossierTarget } from './lageGeo';

const PAD = 0.004, MIN = 60_000;

export function liveTarget(r: FireRecord, rows: readonly FirmsRow[] | null): DossierTarget {
  const c = r.sources.cluster, e = r.sources.effis;
  const signals = c && rows ? rows.filter((d) => d.lon >= c.bbox[0] - PAD && d.lon <= c.bbox[2] + PAD && d.lat >= c.bbox[1] - PAD && d.lat <= c.bbox[3] + PAD && d.acqMs >= c.firstMs - MIN && d.acqMs <= c.lastMs + MIN).map((d) => ({ lat: d.lat, lon: d.lon, acqMs: d.acqMs, frp: d.frp })) : [];
  return {
    id: r.id, lat: r.lat, lon: r.lon, bbox: r.bbox, firstMs: r.firstMs ?? e?.firedateMs ?? null, lastMs: r.lastMs ?? e?.finaldateMs ?? r.firstMs ?? e?.firedateMs ?? null,
    country: r.country === 'outside' ? null : r.country, signals,
    mapped: e ? { id: e.id, areaHa: e.areaHa, landcover: e.landcover, percNa2k: e.percNa2k, polys: e.polys } : null,
  };
}

export function historyTarget(entry: HistoryIndexEntry, ev: HistoryEvent | null): DossierTarget {
  const e = ev?.effis ?? null;
  return {
    id: entry.id, lat: entry.lat, lon: entry.lon, bbox: ev?.bbox ?? null, firstMs: entry.firstMs, lastMs: entry.lastMs, country: entry.country,
    signals: (ev?.detections ?? []).map((d) => ({ lat: d.lat, lon: d.lon, acqMs: d.acqMs, frp: d.frp })),
    mapped: e ? { id: e.id, areaHa: e.areaHa, landcover: e.landcover, percNa2k: e.percNa2k, polys: [] } : entry.effisId ? { id: entry.effisId, areaHa: entry.areaKind === 'mapped' ? entry.areaHa : null, landcover: {}, percNa2k: null, polys: [] } : null,
  };
}
