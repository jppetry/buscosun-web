/**
 * The controls of the plan (start, movement type, tempo, direction, breaks, battery) — shared by the result of phase TE and the
 * simple view (`TourLive.tsx`, phase TN). Moved out of `TourResultV2.tsx` unchanged.
 */
import { useState } from 'react';
import SpeedProfileConfig from './SpeedProfileConfig';
import StartTimeConfig from './StartTimeConfig';
import BreaksConfig from './BreaksConfig';
import EbikeBatteryPanel from './EbikeBatteryPanel';
import { MOVEMENT_TYPES, type MovementId, type MovementType } from './movementTypes';
import type { SpeedProfile } from './speedModel';
import type { BreakConfig } from './breaks';
import type { EbikeConfig, EbikeResult } from './ebikeBattery';
import type { TourTrack } from './tourTrack';
import { IconLoop } from './routeIcons';
import './tourResult.css';

type Direction = 'forward' | 'reverse';
export type PlanSection = 'start' | 'type' | 'tempo' | 'more';

export function PlanControls(p: {
  section: PlanSection | 'all'; type: MovementType; profile: SpeedProfile; breakCfg: BreakConfig; ebikeCfg: EbikeConfig;
  ebikeResult: EbikeResult | null; track: TourTrack; loop: boolean; direction: Direction; startMs: number;
  onStart: (ms: number) => void; onType: (id: MovementId) => void; onProfile: (pr: SpeedProfile) => void;
  onBreaks: (c: BreakConfig) => void; onEbike: (c: EbikeConfig) => void; onDirection: (d: Direction) => void;
}) {
  const [typeOpen, setTypeOpen] = useState(p.section === 'type');
  const all = p.section === 'all';
  const show = (s: PlanSection) => all || p.section === s;
  const types = (
    <div className="te-types" role="radiogroup" aria-label="Bewegungsart">
      {MOVEMENT_TYPES.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={p.type.id === m.id} className={`te-chip${p.type.id === m.id ? ' is-on' : ''}`} onClick={() => { p.onType(m.id); setTypeOpen(false); }}>
          <span className="te-pill-ic">{m.icon}</span>{m.label}
        </button>
      ))}
    </div>
  );
  return (
    <div className="te-plan">
      {show('start') && <div className="te-plan-sec tp"><StartTimeConfig value={p.startMs} onChange={p.onStart} /></div>}
      {show('type') && <div className="te-plan-sec"><span className="te-lbl">Bewegungsart</span>{types}<p className="te-mute te-small">Eine andere Art setzt Tempo und Pausen auf ihre Vorgaben.</p></div>}
      {show('tempo') && (
        <div className="te-plan-sec tp">
          {typeOpen && !all ? types : (
            <SpeedProfileConfig type={p.type} profile={p.profile} track={p.track} onChange={p.onProfile} onChangeType={() => setTypeOpen(true)} showHead={false} />
          )}
        </div>
      )}
      {all && (
        <div className="te-plan-sec tp">
          <span className="te-lbl">Richtung</span>
          {p.loop ? <p className="te-mute"><IconLoop size={14} /> Rundtour erkannt — Richtung egal</p> : (
            <div className="tp-seg" role="group">
              <button type="button" className={`tp-seg-btn${p.direction === 'forward' ? ' is-active' : ''}`} onClick={() => p.onDirection('forward')}>Hinweg</button>
              <button type="button" className={`tp-seg-btn${p.direction === 'reverse' ? ' is-active' : ''}`} onClick={() => p.onDirection('reverse')}>Rückwärts</button>
            </div>
          )}
        </div>
      )}
      {show('more') && (
        <div className="te-plan-sec tp">
          <BreaksConfig track={p.track} cfg={p.breakCfg} onChange={p.onBreaks} />
          {p.type.id === 'ebike' && p.ebikeResult && <div className="rd-ebike-panel"><EbikeBatteryPanel cfg={p.ebikeCfg} onChange={p.onEbike} result={p.ebikeResult} /></div>}
        </div>
      )}
    </div>
  );
}
