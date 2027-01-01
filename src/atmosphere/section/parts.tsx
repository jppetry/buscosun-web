/** Vertical section — sheets: choose a place, lay the line yourself. */
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { geocodeDACH } from '../../geocode';
import type { GeoPoint } from '../../threed/sectionGeometry';
import type { Location } from '../../types';
import { useLocationSuggest } from '../../useLocationSuggest';
import { CUT_MAX_POINTS } from '../atmosphereUrl';
import { KNOWN, type KnownPlace } from './line';

const LineMap = lazy(async () => { await import('../../threed/threed.css'); return import('../../threed/ThreeDMap'); });

const P = { search: 'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M16 16l5 5', close: 'm6 6 12 12M18 6 6 18', pause: 'M8.5 6v12M15.5 6v12' } as const;
export const Icon = ({ k, size = 20 }: { k: keyof typeof P; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} strokeWidth={k === 'pause' ? 3.4 : undefined} aria-hidden="true"><path d={P[k]} /></svg>;
export const Play = () => <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden="true"><path d="M8 5.5v13l11-6.5Z" fill="currentColor" /></svg>;

export function Sheet({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  useEffect(() => { const p = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = p; }; }, []);
  // Into the page root: its colours and styles hang there.
  return createPortal(
    <dialog ref={ref} className={wide ? 'is-wide' : undefined} aria-label={title} onCancel={(e) => { e.preventDefault(); close.current(); }} onClick={(e) => { if (e.target === e.currentTarget) close.current(); }}>
      <header><h2 tabIndex={-1} autoFocus>{title}</h2><button type="button" className="vs-x" aria-label="Schließen" onClick={() => close.current()}><Icon k="close" size={22} /></button></header>
      {children}
    </dialog>, document.querySelector('.vs') ?? document.body);
}

function Outline({ p }: { p: KnownPlace }) {
  return <svg viewBox="0 0 100 46" preserveAspectRatio="none" aria-hidden="true"><path d={`M0 46${[...p.mini].map((c, i) => `L${((i / (p.mini.length - 1)) * 100).toFixed(1)} ${(40 - (parseInt(c, 36) / 35) * 32).toFixed(1)}`).join('')}L100 46Z`} /></svg>;
}
export const Tiles = ({ on, onPick }: { on: string | null; onPick: (l: Location) => void }) => (
  <div className="vs-tiles">{KNOWN.map((p) => <button key={p.id} type="button" className={`vs-tile${p.id === on ? ' is-sel' : ''}`} onClick={() => onPick(p.loc)}><span><b>{p.loc.name}</b><small>{p.sub}</small></span><Outline p={p} /></button>)}</div>
);

/** Reads a saved tour as a line of at most 24 points. */
function TourFile({ onLine, say }: { onLine: (p: GeoPoint[], name: string) => void; say: (s: string) => void }) {
  return (
    <label className="vs-btn vs-q vs-file">Eigene Tour laden
      <input type="file" aria-label="Eigene Tour laden" accept=".gpx,.tcx,.fit,.kml,.kmz" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        say('Die Tour wird gelesen …');
        try { const { tourFileToCutLine } = await import('../../threed/tourImport'); const t = await tourFileToCutLine(f); say(''); onLine(t.points, t.name); }
        catch (err) { say(`Die Datei konnte nicht gelesen werden. ${err instanceof Error ? err.message : ''}`); }
      }} />
    </label>
  );
}

export function PlaceSheet({ on, onPick, onLine, onClose }: { on: string | null; onPick: (l: Location) => void; onLine: (p: GeoPoint[], name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), [hits, setHits] = useState<Location[]>([]), [say, setSay] = useState('');
  useLocationSuggest(q, setHits);
  const pick = (l: Location) => { onClose(); onPick(l); };
  const go = async () => {
    if (q.trim().length < 2) return;
    setSay('Wird gesucht …');
    try { const r = await geocodeDACH(q.trim()); if (r.length === 1) pick(r[0]); else { setHits(r); setSay(r.length ? '' : 'Dazu gibt es keinen Ort in Deutschland, Österreich oder der Schweiz.'); } }
    catch { setSay('Die Suche ist gerade nicht erreichbar. Versuch es gleich noch einmal.'); }
  };
  return (
    <Sheet title="Wo willst du hineinschauen?" onClose={onClose}>
      <form className="vs-find" onSubmit={(e) => { e.preventDefault(); void go(); }}><Icon k="search" /><input type="search" value={q} aria-label="Ort, Berg oder Postleitzahl" placeholder="Ort, Berg oder Postleitzahl" autoComplete="off" enterKeyHint="search" onChange={(e) => { setQ(e.target.value); setSay(''); }} /></form>
      <p className="vs-fine" role="status">{say || 'Du wählst nur den Ort. Die Linie über Berg und Tal legen wir für dich.'}</p>
      {hits.length > 0 ? <div className="vs-rows">{hits.map((l) => { const [head, ...rest] = l.name.split(','); return <button key={`${l.lat},${l.lon}`} type="button" onClick={() => pick(l)}><b>{head}</b>{rest.length > 0 && <small>{rest.slice(0, 3).join(',').trim()}</small>}</button>; })}</div> : <Tiles on={on} onPick={pick} />}
      <TourFile say={setSay} onLine={(p, n) => { onClose(); onLine(p, n); }} />
      <p className="vs-fine">Dateien: GPX, TCX, FIT, KML oder KMZ. Sie bleiben auf deinem Gerät, nur die vereinfachte Linie steht im Link.</p>
    </Sheet>
  );
}

export function LineSheet({ start, center, onLine, onClose }: { start: GeoPoint[]; center: GeoPoint; onLine: (p: GeoPoint[], name: string | null) => void; onClose: () => void }) {
  const [pts, setPts] = useState(start), [say, setSay] = useState(''), name = useRef<string | null>(null);
  return (
    <Sheet title="Linie selbst legen" onClose={onClose} wide>
      <div className="vs-editor"><Suspense fallback={null}><LineMap center={center} points={pts} onChange={(p) => { setPts(p.slice(0, CUT_MAX_POINTS)); setSay(p.length > CUT_MAX_POINTS ? `Mehr als ${CUT_MAX_POINTS} Punkte gehen nicht.` : ''); }} /></Suspense></div>
      <ul className="vs-how"><li><b>Auf die Karte tippen</b> hängt einen Punkt an.</li><li><b>Einen Punkt ziehen</b> verschiebt ihn.</li><li><b>Einen Punkt antippen</b> löscht ihn.</li></ul>
      {say && <p className="vs-say" role="status">{say}</p>}
      <button type="button" className="vs-btn" disabled={pts.length < 2} onClick={() => { onClose(); onLine(pts, name.current); }}>{pts.length < 2 ? 'Setze mindestens zwei Punkte' : 'Schnitt zeigen'}</button>
      <div className="vs-two"><button type="button" className="vs-btn vs-q" disabled={!pts.length} onClick={() => { setPts([]); name.current = null; }}>Alle Punkte löschen</button><TourFile say={setSay} onLine={(p, n) => { setPts(p); name.current = n; }} /></div>
    </Sheet>
  );
}
