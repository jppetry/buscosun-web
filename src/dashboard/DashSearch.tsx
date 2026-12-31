/** Place search of the dashboard (Nominatim via `geocodeDACH`, the same way as the map's search) — used by both dashboard looks. */
import { useRef, useState } from 'react';
import { useLocationSuggest } from '../useLocationSuggest';
import type { Location } from '../types';

export function DashSearch({ label, onSelect }: { label: string; onSelect: (l: Location) => void }) {
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(false);
  const [hits, setHits] = useState<Location[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const acRef = useRef<AbortController | null>(null);
  useLocationSuggest(q, setHits, focus);
  const search = async () => {
    const query = q.trim();
    if (!query) return;
    acRef.current?.abort();
    const ac = new AbortController();
    acRef.current = ac;
    setMsg('sucht …');
    try {
      const { geocodeDACH } = await import('../geocode');
      const r = await geocodeDACH(query, ac.signal);
      if (r.length === 1) { onSelect(r[0]); setQ(''); setHits(null); setMsg(null); (document.activeElement as HTMLElement | null)?.blur(); return; }
      setHits(r); setMsg(r.length ? null : 'Kein Ort in DE/AT/CH gefunden.');
    } catch (e) {
      if ((e as { name?: string })?.name !== 'AbortError') setMsg('Suche gerade nicht möglich.');
    }
  };
  return (
    <div className="dbd-search">
      <label className="dbd-search-box">
        <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="#8B7355" strokeWidth="1.6" /><line x1="12.5" y1="12.5" x2="16" y2="16" stroke="#8B7355" strokeWidth="1.6" strokeLinecap="round" /></svg>
        <input
          className="dbd-search-input"
          value={focus ? q : ''}
          placeholder={focus ? 'Ort suchen …' : label}
          aria-label={`Ort suchen (aktuell: ${label})`}
          size={Math.max(8, label.length)}
          onFocus={() => setFocus(true)}
          onBlur={() => window.setTimeout(() => { setFocus(false); setHits(null); setMsg(null); }, 150)}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void search(); if (e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
        />
      </label>
      {focus && (hits?.length || msg) ? (
        <div className="dbd-search-drop" role="listbox">
          {msg && <div className="dbd-search-msg">{msg}</div>}
          {hits?.map((h) => (
            <button key={`${h.lat},${h.lon}`} type="button" role="option" aria-selected="false" className="dbd-search-hit"
              onMouseDown={(e) => e.preventDefault()} onClick={() => { onSelect(h); setQ(''); setHits(null); (document.activeElement as HTMLElement | null)?.blur(); }}>
              {h.name} · {h.country}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
