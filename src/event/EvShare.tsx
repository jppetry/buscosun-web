/** Event planner — sharing: the plan itself is the link (behind `#`, so no server sees it). The device's own dialog, else copying. */
import { useRef, useState } from 'react';
import { EV_LIVE } from './evFlag';
import { evShareUrl } from './evLink';
import type { EvPlan } from './evPlan';
import { evPlaceName } from './EvStart';
import { evDayText } from './evTime';
import { EvSheet, Ico } from './evUi';

export function EvShare({ plan, onClose }: { plan: EvPlan; onClose: () => void }) {
  const [note, setNote] = useState(''), box = useRef<HTMLInputElement>(null), url = evShareUrl(plan, window.location.origin, EV_LIVE), device = typeof navigator.share === 'function';
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setNote('Der Link ist kopiert.'); } catch { box.current?.focus(); box.current?.select(); setNote('Kopieren ging nicht. Der Link ist markiert, du kannst ihn so übernehmen.'); }
  };
  const share = async () => {
    try { await navigator.share({ title: plan.title, text: [`${plan.title} am ${evDayText(plan.dateISO)}`, evPlaceName(plan.place)].filter(Boolean).join(', '), url }); } catch (e) {
      // Cancelled is an answer, not a failure: no second way is pushed then.
      if ((e as { name?: string } | null)?.name !== 'AbortError') await copy();
    }
  };
  return (
    <EvSheet title="Plan teilen" onClose={onClose}>
      <p>Wer den Link öffnet, sieht Ablauf, Wetter und Plan B, kann aber nichts ändern.</p>
      <label className="ev-field">Link<input ref={box} readOnly value={url} onFocus={(e) => e.currentTarget.select()} /></label>
      <div className="ev-sharing">
        {device && <button type="button" className="ev-btn" onClick={() => void share()}><Ico k="share" size={20} />Teilen</button>}
        <button type="button" className={`ev-btn${device ? ' is-lite' : ''}`} onClick={() => void copy()}>Link kopieren</button>
      </div>
      <p role="status" className="ev-copied">{note}</p>
      <p className="ev-note">Der Link zeigt den Plan von jetzt. Änderst du etwas, schick ihn neu. Deine Aufgaben werden nicht geteilt.</p>
    </EvSheet>
  );
}
