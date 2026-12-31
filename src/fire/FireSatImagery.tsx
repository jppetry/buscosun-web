/**
 * SAT1 — die Dossier-Karte „Satellitenbild" (`audit/brandradar-satellitenbilder.md` §4/§7).
 *
 * EINE Komponente für beide Dossiers (Live-Brand UND Historie-Ereignis) — deshalb strukturelle
 * Props statt `FireRecord` (Muster `MiniMapTarget`, BD2f). Darstellung nach Jans Entscheidung:
 * Umschalter „Vorher | Während | Nachher" + Tagesleiste aller Aufnahmetage mit Wolken-%.
 *
 * Der Bildabruf läuft über `fetch` → Blob → ObjectURL statt über ein nacktes `<img src>`, weil
 * nur so der Header `Data-Present: false` lesbar ist („an diesem Tag kein Bild" — benannter
 * Leerzustand statt Leerbild). Die gewählte Szene ist dossier-interner Zustand, nie Permalink
 * (Präzedenz: die markierte Brand-Kennung, `fireState.ts`).
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExpandButton, useExpandedFrame } from '../components/ExpandButton';
import {
  cloudLabel, copernicusBrowserUrl, fetchSat, fetchSatImagery, PHASE_LABEL, prefetchS2Day, S2_COG_ORIGIN, SAT_ATTRIBUTION,
  SAT_SOURCE_LABEL, sat10Enabled, satLabel, snapshotUrl, SNAP_H, SNAP_W, type SatImagery, type SatPhase, type SatScene,
} from './detail/fireSatImagery';
import { detectionRects30m } from './detail/satDetections';
import type { FirmsRow } from './sources/firmsHotspots';
import { Fold } from './dossier/FireLook';

/** SAT2a: der 10-m-Viewer ist ein eigener Lazy-Chunk — er lädt erst mit dem Klick (NerdPanel-Muster). */
const FireCogViewer = lazy(() => import('./FireCogViewer'));
const SatCompare = lazy(() => import('./SatCompare'));

export interface SatTarget {
  lat: number;
  lon: number;
  /** Brand-BBox [W, S, O, N] oder `null` (Historie-Ereignis: Punkt-Herleitung im Modul). */
  bbox: readonly [number, number, number, number] | null;
  firstMs: number | null;
  lastMs: number | null;
  /**
   * SAT3: die FIRMS-Zeilen des Laufs — ALLE, das Bild zeigt die in seinem Ausschnitt
   * (§13.2 (1)). `null`/fehlend = der Aufrufer hat keine (Historie-Ereignis); die Fußnote sagt es.
   */
  detections?: readonly FirmsRow[] | null;
  /** Die Fläche des Brands aus „Karte · markiert" (Registry-Features); fehlt/leer ⇒ BBox-Rechteck. */
  shape?: readonly GeoJSON.Feature[] | null;
}

/** Rahmenfarbe wie „Karte · markiert" (`--br-mark`, `FireMiniMap`) — dort mit Füllung, hier ohne. */
const MARK = '#FFB03D';

/** Alle Ringe (außen und Löcher) der Flächen in [lon, lat] — dieselben Linien, die die Minikarte zieht. */
function polygonRings(fs: readonly GeoJSON.Feature[] | null | undefined): number[][][] {
  const out: number[][][] = [];
  for (const f of fs ?? []) {
    const g = f.geometry;
    if (g?.type === 'Polygon') out.push(...g.coordinates);
    else if (g?.type === 'MultiPolygon') for (const p of g.coordinates) out.push(...p);
  }
  return out;
}

// Sitzungs-Cache der geladenen Bilder: kein Doppelabruf beim Hin- und Herschalten (V-SAT-1:
// strikt on-demand, nie ein Vorladen); Verdrängung gibt die ObjectURL wieder frei.
type SnapState = { kind: 'img'; url: string } | { kind: 'nodata' } | { kind: 'error' };
const _snaps = new Map<string, Promise<SnapState>>();
const SNAP_CACHE_MAX = 48;

function loadSnapshot(url: string): Promise<SnapState> {
  const hit = _snaps.get(url);
  if (hit) return hit;
  const p = (async (): Promise<SnapState> => {
    try {
      // The image service renders on request and is sometimes silent: deadline 15 s for the head, one second try (`set`).
      const r = await fetchSat(url, undefined, { firstByteMs: 15_000, totalMs: 40_000, tries: 2 });
      if (!r.ok) return { kind: 'error' };
      if (r.headers.get('Data-Present') === 'false') return { kind: 'nodata' };
      return { kind: 'img', url: URL.createObjectURL(new Blob([r.buf], { type: r.headers.get('Content-Type') ?? 'image/jpeg' })) };
    } catch {
      return { kind: 'error' };
    }
  })();
  p.then((s) => { if (s.kind === 'error') _snaps.delete(url); }); // Ausfall nicht merken
  if (_snaps.size >= SNAP_CACHE_MAX) {
    const [oldKey, oldP] = _snaps.entries().next().value as [string, Promise<SnapState>];
    _snaps.delete(oldKey);
    void oldP.then((s) => { if (s.kind === 'img') URL.revokeObjectURL(s.url); });
  }
  _snaps.set(url, p);
  return p;
}

/** Opens the connection (DNS, TCP, TLS) to a host that is asked a moment later — a fresh hint each time, an idle socket closes after seconds. */
function preconnect(origin: string): void {
  if (typeof document === 'undefined') return;
  document.head.querySelector(`link[rel="preconnect"][href="${origin}"]`)?.remove();
  const l = document.createElement('link');
  l.rel = 'preconnect'; l.href = origin; l.crossOrigin = 'anonymous';
  document.head.appendChild(l);
}

const fmtDay = (dayIso: string): string => {
  const [y, m, d] = dayIso.split('-');
  return `${d}.${m}.${y}`;
};
/** Clouds of a day as a small picture: sun, sun behind a cloud, cloud. */
function CloudIcon({ pct }: { pct: number | null }) {
  const p = { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
  if (pct == null) return null;
  if (pct <= 20) return <svg {...p}><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19" /></svg>;
  return <svg {...p}>{pct <= 60 && <path d="M8 3v1.500M3 8h1.500M4.500 4.500l1 1M12 4.500l-1 1M5.200 10.500A3.500 3.500 0 0 1 11 6.700" />}<path d="M9 20a4.500 4.500 0 0 1-.500-8.900 5.500 5.500 0 0 1 10.400 1.400A3.800 3.800 0 0 1 18 20Z" /></svg>;
}
const cloudShort = (pct: number | null): string => (pct != null ? `${Math.round(pct)} %` : '– %');
const fmtDayShort = (dayIso: string): string => `${dayIso.slice(8, 10)}.${dayIso.slice(5, 7)}.`;

/** The scene the block shows first: the after image documents the scar — else during, else before, else the newest. */
/** The fire frame of the pictures: the fire bbox, without one a small box around the fire (~0.6 km). */
const fireBoxAround = (lat: number, lon: number): readonly [number, number, number, number] => {
  const dLat = 0.0027; const dLon = dLat / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
};

const startScene = (data: SatImagery): SatScene | null => data.pick.after ?? data.pick.during ?? data.pick.before ?? data.scenes.at(-1) ?? null;

/**
 * Jan 2026-11-10: starts the satellite picture while the dossier chapter "Brand" is still open — scene search, then the first picture
 * (the one the block would pick) and the day search of the 10 m view. The block takes the same promises from the caches
 * (`fetchSatImagery`, `loadSnapshot`, `stacDayJson`), so opening the chapter finds the picture ready. Never throws; a miss costs one request.
 */
export function warmSatImagery(t: Pick<SatTarget, 'lat' | 'lon' | 'bbox' | 'firstMs' | 'lastMs' | 'shape'>, nowMs: number): void {
  void (async () => {
    try {
      const data = await fetchSatImagery(t.lat, t.lon, t.bbox, t.firstMs, t.lastMs, nowMs);
      const scene = startScene(data);
      if (!scene) return;
      // On a Sentinel-2 day the chapter shows the 10 m view, not the 30 m picture: its chunk and the tiles of its start view
      // are what took long (≈ 2 MB per tile). On other days the 30 m picture is the one shown.
      if (scene.sat === 's2' && sat10Enabled()) {
        preconnect(S2_COG_ORIGIN);
        const outline = t.bbox ?? fireBoxAround(t.lat, t.lon);
        // Size of the chapter's picture frame (`.br-ds-satbild .br-sat-frame`: up to 820 px wide, 3:2 from 768 px, else square).
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const w = Math.max(280, Math.min(820, vw - 60)), h = Math.round(w / (vw >= 768 ? 1.5 : 1));
        const m = await import('./FireCogViewer');
        await m.warmCogView(t.lat, t.lon, scene.dayIso, outline, polygonRings(t.shape), w, h);
      } else {
        void loadSnapshot(snapshotUrl(data.bbox, scene.dayIso, scene.sat));
      }
    } catch { /* warm start is a bonus */ }
  })();
}

export function SatImageryBlock({ t, nowMs }: { t: SatTarget; nowMs: number }) {
  const [im, setIm] = useState<{ kind: 'loading' } | { kind: 'ok'; data: SatImagery }>({ kind: 'loading' });
  const [selDay, setSelDay] = useState<string | null>(null);
  const [snap, setSnap] = useState<SnapState | { kind: 'loading' } | null>(null);
  /** SAT2a: Tag, an dem die 10-m-Ansicht per ✕ geschlossen wurde (Sitzungszustand, nie Permalink). */
  const [closed10, setClosed10] = useState<string | null>(null);
  /** SAT3: Detektions-Rechtecke über dem 30-m-Bild (Sitzungszustand, default an). */
  const [showDet, setShowDet] = useState(false);
  // Jan 2026-11-07: enlarge button on the 30 m picture (top right); the frame, its frames and rings scale together.
  const [big, setBig] = useState(false);
  useExpandedFrame(big, () => setBig(false));
  /** Before and after in one picture (loads only when opened). */
  const [cmp, setCmp] = useState(false);
  const [below, setBelow] = useState<HTMLDivElement | null>(null);
  const daysRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    setIm({ kind: 'loading' }); setSelDay(null); setSnap(null); setBig(false); setClosed10(null); setCmp(false);
    void fetchSatImagery(t.lat, t.lon, t.bbox, t.firstMs, t.lastMs, nowMs)
      .then((data) => { if (alive) setIm({ kind: 'ok', data }); });
    return () => { alive = false; };
    // nowMs bewusst NICHT in den Deps — ein Ticken lädt nicht neu (Muster WeatherBlock).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.lat, t.lon, t.firstMs, t.lastMs]);

  const data = im.kind === 'ok' ? im.data : null;
  // Startbild: das Nachher-Bild dokumentiert die Narbe — sonst „während", sonst „vorher".
  const scene: SatScene | null = useMemo(() => {
    if (!data) return null;
    if (selDay) return data.scenes.find((s) => s.dayIso === selDay) ?? null;
    return startScene(data);
  }, [data, selDay]);

  // SAT3: die Rechtecke in Bildpixeln — Plate-Carrée, linear aus derselben BBox wie der Abruf.
  const detRects = useMemo(
    () => (data && scene && t.detections ? detectionRects30m(t.detections, data.bbox, SNAP_W, SNAP_H, scene.dayIso) : []),
    [data, scene, t.detections],
  );
  // Umrandung wie „Karte · markiert": die Brand-BBox, ohne BBox ein kleiner Kasten um den Brandort (~0,6 km) — es gibt sie bei JEDEM Brand.
  const outline = useMemo<readonly [number, number, number, number]>(() => {
    return t.bbox ?? fireBoxAround(t.lat, t.lon);
  }, [t.bbox, t.lat, t.lon]);
  // Brand-BBox [W, S, O, N] → Bildpixel des Snapshots ([S, W, N, O], Plate-Carrée, linear in Grad).
  const bboxRect = useMemo(() => {
    if (!data || !outline) return null;
    const [s0, w0, n0, e0] = data.bbox;
    const [bw, bs, be, bn] = outline;
    if (!(e0 > w0) || !(n0 > s0)) return null;
    const x = ((bw - w0) / (e0 - w0)) * SNAP_W;
    const y = ((n0 - bn) / (n0 - s0)) * SNAP_H;
    const w = ((be - bw) / (e0 - w0)) * SNAP_W;
    const h = ((bn - bs) / (n0 - s0)) * SNAP_H;
    // Mindestgröße: bei ~18 km Bildausschnitt wäre ein einzelnes Pixel-Rechteck sonst kaum zu sehen.
    const mw = Math.max(w, 16); const mh = Math.max(h, 16);
    return { x: x - (mw - w) / 2, y: y - (mh - h) / 2, w: mw, h: mh };
  }, [data, outline]);
  // Die Registry-Fläche (wie „Karte · markiert") als SVG-Pfad im Bildmaß — vorrangig vor dem BBox-Rechteck.
  // Schlüssel nach Inhalt: Aufrufer bauen die Features je Render neu — der 10-m-Viewer soll nur bei echter Änderung neu zeichnen.
  const shapeKey = JSON.stringify(polygonRings(t.shape));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rings = useMemo(() => polygonRings(t.shape), [shapeKey]);
  const shapePath = useMemo(() => {
    if (!data || rings.length === 0) return null;
    const [s0, w0, n0, e0] = data.bbox;
    if (!(e0 > w0) || !(n0 > s0)) return null;
    return rings.map((ring) => ring.map(([lon, lat], i) =>
      `${i ? 'L' : 'M'}${(((lon - w0) / (e0 - w0)) * SNAP_W).toFixed(1)},${(((n0 - lat) / (n0 - s0)) * SNAP_H).toFixed(1)}`).join('') + 'Z').join('');
  }, [data, rings]);
  const ringMarks = useMemo(() => {
    const seen = new Map<string, { cx: number; cy: number; after: boolean }>();
    for (const r of detRects) {
      const cx = r.x + r.w / 2; const cy = r.y + r.h / 2;
      const k = `${Math.round(cx / 12)}:${Math.round(cy / 12)}`;
      const prev = seen.get(k);
      if (!prev) seen.set(k, { cx, cy, after: r.after });
      else if (prev.after && !r.after) prev.after = false;
    }
    return [...seen.values()].slice(0, 40);
  }, [detRects]);
  const cmpRings = useMemo(() => (rings.length ? rings : [[[outline[0], outline[1]], [outline[2], outline[1]], [outline[2], outline[3]], [outline[0], outline[3]]]]), [rings, outline]);
  /** Wie viele Rahmen aus dem Nennmaß stammen — muss im Satz stehen, sobald es einer ist. */
  const nominalCount = detRects.filter((r) => r.nominal).length;

  // Die 10-m-Ansicht gibt es nur für Sentinel-2-Szenen (Landsat: kein anonymer COG-Pfad, 30 m).
  // Jans Auftrag 2026-10-14: an Sentinel-2-Tagen öffnet die 10-m-Ansicht von selbst. Jan 2026-11-22: abgeleitet statt per Effekt
  // gesetzt — sonst stand beim ersten Bild jeder Szene kurz die 30-m-Ansicht da und holte das NASA-GIBS-Bild.
  const cog10 = !!scene && scene.sat === 's2' && sat10Enabled() && closed10 !== scene.dayIso;
  const setCog10 = (on: boolean) => setClosed10(on ? null : scene?.dayIso ?? null);

  useEffect(() => {
    // Das 30-m-Bild nur holen, wenn es gezeigt wird (ohne 10-m-Ansicht oder nach ✕).
    if (!data || !scene || cog10 || cmp) { setSnap(null); return; }
    let alive = true;
    setSnap({ kind: 'loading' });
    void loadSnapshot(snapshotUrl(data.bbox, scene.dayIso, scene.sat))
      .then((s) => { if (alive) setSnap(s); });
    return () => { alive = false; };
  }, [data, scene, cog10, cmp]);

  useEffect(() => {
    if (!cog10 || scene?.sat !== 's2') return;
    // Cold start: viewer chunk, day search and the connection to the image bucket start together instead of one after the other.
    void import('./FireCogViewer').catch(() => undefined);
    prefetchS2Day(t.lat, t.lon, scene.dayIso);
    preconnect(S2_COG_ORIGIN);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, cog10]);

  // The chosen day stands in the middle of the strip, not somewhere outside it.
  const dayShown = scene?.dayIso;
  useEffect(() => {
    const strip = daysRef.current, on = strip?.querySelector<HTMLElement>('.is-on');
    if (strip && on) strip.scrollLeft = on.offsetLeft - strip.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  }, [dayShown, cmp]);

  if (im.kind === 'loading') {
    return <p className="br-muted br-wx-loading">Aufnahmetage für den Brandort werden gesucht …</p>;
  }
  if (!data || !scene) {
    return (
      <>
        <ul className="fire-fp-reasons br-muted">{data?.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        <p className="br-note">{SAT_SOURCE_LABEL}. {SAT_ATTRIBUTION}.</p>
      </>
    );
  }

  const phases = (['before', 'during', 'after'] as SatPhase[]);
  const { before, after } = data.pick;
  const on10 = sat10Enabled();
  const canCompare = !!before && !!after && before.sat === 's2' && after.sat === 's2' && on10;
  const comparing = cmp && canCompare;
  // On a wide page the frame is 3:2, on touch screens square (dossierLook.css).
  const touch = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px), (max-width: 1439px) and (pointer: coarse)').matches;
  return (
    <>
      {t.firstMs != null && (
        <div className="br-sat-seg" role="group" aria-label="Phase wählen">
          {phases.map((p) => {
            const pick = data.pick[p];
            return (
              <button
                key={p} type="button" disabled={!pick}
                className={!comparing && scene.phase === p ? 'is-on' : undefined} aria-pressed={!comparing && scene.phase === p}
                title={pick ? `${fmtDay(pick.dayIso)} · ${cloudLabel(pick.cloudPct)}` : 'keine Szene — Grund unter dem Bild'}
                onClick={() => { if (pick) { setCmp(false); setSelDay(pick.dayIso); } }}
              >{PHASE_LABEL[p]}<small>{pick ? <><CloudIcon pct={pick.cloudPct} />{fmtDayShort(pick.dayIso)}</> : 'kein Bild'}</small></button>
            );
          })}
          <button
            type="button" disabled={!canCompare} className={comparing ? 'is-on' : undefined} aria-pressed={comparing}
            title={canCompare ? 'Vorher und Nachher in einem Bild, Trennlinie zum Ziehen' : 'braucht je eine Sentinel-2-Aufnahme davor und danach'}
            onClick={() => setCmp(true)}
          >Vergleich<small>{canCompare ? 'ziehen' : 'fehlt'}</small></button>
        </div>
      )}

      {comparing && before && after && (
        <div className="br-sat-frame">
          <Suspense fallback={<p className="br-sat-wait br-muted">Beide Bilder werden geladen …</p>}>
            <SatCompare lat={t.lat} lon={t.lon} days={[before.dayIso, after.dayIso]} labels={[fmtDay(before.dayIso), fmtDay(after.dayIso)]} box={outline} rings={cmpRings} aspect={touch ? 1 : 1.5} />
          </Suspense>
        </div>
      )}
      {!comparing && (() => { const frame = (
      <div className={`br-sat-frame${cog10 ? '' : ' is-30'}${big && !cog10 ? ' ui-frame-big' : ''}`}>
        {cog10 && (
          <Suspense fallback={<p className="br-sat-wait br-muted">10-m-Ansicht wird geladen …</p>}>
            <FireCogViewer
              key={scene.dayIso}
              lat={t.lat} lon={t.lon} dayIso={scene.dayIso}
              fireStartIso={t.firstMs != null ? new Date(t.firstMs).toISOString().slice(0, 10) : null}
              fallbackUrl={copernicusBrowserUrl(t.lat, t.lon, scene.dayIso)}
              detections={t.detections ?? null}
              fireBbox={outline}
              fireShape={rings}
              onClose={() => setCog10(false)}
              credit={`Copernicus Sentinel-2 · ${scene.dayIso.slice(0, 4)}`}
              below={below}
            />
          </Suspense>
        )}
        {!cog10 && snap?.kind === 'img' && (
          <img src={snap.url} alt={`Satellitenbild vom ${fmtDay(scene.dayIso)} (${satLabel(scene.sat)}, Echtfarbe, 30 m)`} />
        )}
        {/* SAT3: Detektions-Rechtecke als SVG im Bildmaß — Bild und Rahmen teilen das 5:4 von SNAP_W/SNAP_H,
            das Bild wird nur skaliert, nie beschnitten (§13.2 (3)); die viewBox deckt sich damit pixelgenau. */}
        {!cog10 && snap?.kind === 'img' && showDet && detRects.length > 0 && (
          <svg className="br-sat-det" viewBox={`0 0 ${SNAP_W} ${SNAP_H}`} preserveAspectRatio="none" aria-hidden="true">
            {detRects.map((r, i) => (
              <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} className={r.after ? 'is-after' : undefined} />
            ))}
          </svg>
        )}
        {/* Fundort-Ringe: das FIRMS-Rechteck ist bei 18+ km Bildausschnitt nur ~10 px groß und geht im Gelände unter —
            der Ring (HTML, nicht verzerrt) sagt dem Betrachter, WO er suchen muss. Ein Ring je ~12-px-Zelle. */}
        {!cog10 && snap?.kind === 'img' && showDet && ringMarks.length > 0 && (
          <div className="br-sat-rings" aria-hidden="true">
            {ringMarks.map((m, i) => (
              <span
                key={i}
                className={`br-sat-ring${m.after ? ' is-after' : ''}`}
                style={{ left: `${(m.cx / SNAP_W) * 100}%`, top: `${(m.cy / SNAP_H) * 100}%` }}
              />
            ))}
          </div>
        )}
        {/* Rahmen wie „Karte · markiert" (Registry-Fläche, sonst BBox; Orange, 2 px), aber ohne Füllung — im Bildmaß wie die Detektionsrechtecke. */}
        {!cog10 && snap?.kind === 'img' && (shapePath || bboxRect) && (
          <svg className="br-sat-det" viewBox={`0 0 ${SNAP_W} ${SNAP_H}`} preserveAspectRatio="none" aria-hidden="true">
            {shapePath
              ? <path d={shapePath} vectorEffect="non-scaling-stroke" style={{ fill: 'none', stroke: MARK, strokeWidth: 2 }} />
              : bboxRect && <rect x={bboxRect.x} y={bboxRect.y} width={bboxRect.w} height={bboxRect.h} vectorEffect="non-scaling-stroke" style={{ fill: 'none', stroke: MARK, strokeWidth: 2, filter: 'none' }} />}
          </svg>
        )}
        {!cog10 && snap?.kind === 'img' && t.detections && (
          <button
            type="button" className="br-sat-dettoggle" aria-pressed={showDet}
            onClick={() => setShowDet((v) => !v)}
            title="FIRMS-Detektionen als Pixelgrundfläche ein-/ausblenden"
          >
            Detektionen{detRects.length > 0 ? ` · ${detRects.length}` : ' · keine im Bild'}
          </button>
        )}
        {!cog10 && snap?.kind === 'img' && <span className="br-sat-credit">NASA GIBS · HLS (Sentinel-2/Landsat)</span>}
        {!cog10 && snap?.kind === 'img' && <ExpandButton expanded={big} onClick={() => setBig((b) => !b)} />}
        {!cog10 && snap?.kind === 'loading' && <p className="br-sat-wait br-muted">Bild wird geladen …</p>}
        {!cog10 && snap?.kind === 'nodata' && (
          <p className="br-sat-wait br-muted">Für den {fmtDay(scene.dayIso)} liegt noch kein Bild auf dem Bilddienst —
            frische Aufnahmen brauchen 2–3 Tage Verarbeitung. Anderen Tag wählen.</p>
        )}
        {!cog10 && snap?.kind === 'error' && (
          <p className="br-sat-wait br-muted">Der Bilddienst ist gerade nicht erreichbar — später erneut öffnen.</p>
        )}
      </div>
      ); return big && !cog10 ? createPortal(frame, document.body) : frame; })()}
      <p className="br-sat-caption">
        {comparing && before && after
          ? <>Zieh die Linie: links <strong>{fmtDay(before.dayIso)}</strong>, rechts <strong>{fmtDay(after.dayIso)}</strong></>
          : <>
              <strong>{fmtDay(scene.dayIso)}</strong> · {cog10 ? 'Sentinel-2, Original 10 m' : satLabel(scene.sat)} · {cloudLabel(scene.cloudPct)}
              {!cog10 && scene.phase && <> · {PHASE_LABEL[scene.phase]}</>}
            </>}
      </p>
      {!comparing && cog10 && <div ref={setBelow} className="br-cog-below" />}
      {!comparing && !cog10 && scene.sat === 's2' && sat10Enabled() && (
        <p className="br-cog-open">
          <button type="button" onClick={() => setCog10(true)}>
            In 10 m ansehen — lädt je nach Zoom ~1–10 MB
          </button>
        </p>
      )}

      <div className="br-sat-days" ref={daysRef} role="group" aria-label="Aufnahmetag wählen">
        {data.scenes.map((s) => (
          <button
            key={s.dayIso} type="button"
            className={`br-sat-day${!comparing && s.dayIso === scene.dayIso ? ' is-on' : ''}${s.phase ? ` is-${s.phase}` : ''}`}
            aria-label={`${fmtDay(s.dayIso)}, ${cloudLabel(s.cloudPct)}`}
            onClick={() => { setCmp(false); setSelDay(s.dayIso); }}
          >
            <span>{fmtDayShort(s.dayIso)}</span>
            <span className="br-sat-day-cloud"><CloudIcon pct={s.cloudPct} />{cloudShort(s.cloudPct)}</span>
          </button>
        ))}
      </div>
      {t.firstMs != null && <p className="dl-daykey"><span><i style={{ background: '#6f8f5a' }} />vorher</span><span><i style={{ background: '#dd6a2b' }} />während</span><span><i style={{ background: '#5c5447' }} />nachher</span><span>% = Wolken der Szene</span></p>}

      {data.notes.length > 0 && (
        <ul className="fire-fp-reasons br-muted">{data.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
      )}
      <Fold label="Was das Bild zeigt und was nicht">
      {/* SAT3: was die Rechtecke sind — und warum sie in der Historie fehlen. */}
      {!cog10 && !comparing && (t.detections
        ? (showDet && detRects.length > 0 && snap?.kind === 'img' && (
          <p className="br-sat-detnote br-muted">
            Ringe zeigen, wo die Detektionen liegen; das Rechteck darin ist die FIRMS-Pixelgrundfläche — das Feuer liegt irgendwo darin, nicht in der Mitte. Jede Detektion
            bekommt ihren Rahmen, auch auf dem Vorher-Bild; gestrichelt und blasser heißt: diese Aufnahme entstand
            VOR der Detektion, dort ist an diesem Tag noch nichts zu sehen.
            {nominalCount > 0 && ` ${nominalCount === detRects.length ? 'Alle' : `${nominalCount} der`} Rahmen stehen im Nennmaß (VIIRS 375 m), weil die Zeile keine gemessene Pixelbreite trägt.`}
            {' '}Die Narbe selbst grenzt der dNBR-Modus der 10-m-Ansicht ein.
          </p>
        ))
        : <p className="br-sat-detnote br-muted">Detektions-Rechtecke gibt es nur im Live-Dossier — für Ereignisse aus dem Archiv liegen die FIRMS-Zeilen nicht vor.</p>)}
      <p className="br-note">
        {SAT_SOURCE_LABEL} — bei kleinen Bränden (unter ~10–20 ha) zeigt das 30-m-Bild oft keine sichtbare Narbe.
        Der Wolkenanteil gilt je Szene, nicht am Brandort.
        {on10 && scene.sat === 'landsat'
          && ' Die 10-m-Ansicht in der App gibt es nur an Sentinel-2-Tagen (Landsat misst 30 m).'}
      </p>
      </Fold>
      <p className="dl-lic">
        <a className="dl-out" href={copernicusBrowserUrl(t.lat, t.lon, scene.dayIso)} target="_blank" rel="noopener">
          In 10 m im Copernicus Browser öffnen
        </a><br />
        {SAT_ATTRIBUTION}.
      </p>
    </>
  );
}
