/**
 * Phase TN — start page of the simple route view: choose the activity, open a file, look at an example or draw. Reading and
 * checking a file stays in `RoutePage.tsx`; examples and drawings go the same way as a parsed file.
 */
import { lazy, Suspense, useEffect, useMemo, useState, type DragEvent } from 'react';
import { ACCEPT_ATTR } from './routeFormats';
import { TOUR_MODES, type TourMode } from './tourMode';
import { ModeIcon } from './tourModeIcons';
import type { TourExample } from './TourStartMap';
import './tourLive.css';

const TourStartMap = lazy(() => import('./TourStartMap'));

interface Props {
  mode: TourMode;
  onMode: (m: TourMode) => void;
  onFile: (file: File) => void;
  /** Example or drawing: name and [lon, lat] points. */
  onPoints: (name: string, points: Array<[number, number]>) => void;
  isMobile: boolean;
  /** Name and message of a file that could not be read. */
  error: { fileName: string; message: string } | null;
  busy: string | null;
  /** The address asked for the 3D view, which needs a route first. */
  hint3d: boolean;
}

export default function TourStart({ mode, onMode, onFile, onPoints, isMobile, error, busy, hint3d }: Props) {
  const [data, setData] = useState<{ attribution: string; routes: TourExample[] } | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [over, setOver] = useState(false);
  useEffect(() => {
    let off = false;
    fetch('/tour-beispiele.json').then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d) setData(d); }).catch(() => { /* no examples: opening and drawing still work */ });
    return () => { off = true; };
  }, []);
  const list = useMemo(() => (data?.routes ?? []).filter((r) => r.mode === (mode === 'ebike' ? 'rad' : mode)), [data, mode]);
  const choose = (id: string) => { const r = list.find((x) => x.id === id); if (r) onPoints(r.name, r.points); };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); };

  return (
    <section className={`tl-start${drawing ? ' is-drawing' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={drop}>
      <Suspense fallback={<div className="tl-smap" />}>
        <TourStartMap examples={list} drawing={drawing} onPick={choose} onDrawn={(p) => onPoints('Gezeichnete Strecke', p)} onCancel={() => setDrawing(false)} isMobile={isMobile} />
      </Suspense>
      {!drawing && (
        <div className="tl-pick">
          <h1>Erlebe das Wetter deiner Tour, bevor du losgehst</h1>
          <div className="tl-modes" role="group" aria-label="Sportart">
            {TOUR_MODES.map((m) => <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => onMode(m.id)}><ModeIcon id={m.id} />{m.label}</button>)}
          </div>
          {hint3d && <p className="tl-tip">Die 3D-Karte braucht erst eine Strecke.</p>}
          <label className={`tl-b tl-drop${over ? ' is-over' : ''}`}>
            <input type="file" accept={ACCEPT_ATTR} disabled={busy != null} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg>
            <span>{busy ? 'Wird gelesen …' : 'Strecke öffnen'}<small>{busy ?? 'GPX, TCX, FIT, KML oder KMZ'}</small></span>
          </label>
          {error && <p className="tl-err" role="alert">{error.fileName}: {error.message}</p>}
          {list.length > 0 && (
            <div className="tl-ex">
              <p>Oder ein Beispiel ansehen</p>
              {list.map((r) => <button key={r.id} type="button" onClick={() => choose(r.id)}>{r.name}<span>{Math.round(r.km)}&nbsp;km</span></button>)}
            </div>
          )}
          <button type="button" className="tl-b is-light" onClick={() => setDrawing(true)}>Lieber selbst zeichnen</button>
          {data && <p className="tl-tip tl-src">Beispielstrecken: {data.attribution.replace(/^Wege: /, '')}</p>}
        </div>
      )}
    </section>
  );
}
