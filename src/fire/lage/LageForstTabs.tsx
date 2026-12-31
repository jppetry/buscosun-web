/** Tabs 4 "Lage" and 5 "Forst" of both fire dossiers, one lazy chunk (audit/brand-dossier-lage-forst.md). */
import './lageForst.css';
import type { DossierTarget } from './lageGeo';
import { LageTab } from './LageTab';
import { ForstTab } from '../forst/ForstTab';

export default function LageForstTabs({ chapter, target, nowMs, signalsMissing = false }: { chapter: 4 | 5; /** `null` = the detections are still loading. */ target: DossierTarget | null; nowMs: number; /** The detections could not be loaded: say so instead of "no signal". */ signalsMissing?: boolean }) {
  if (!target) return <p className="lf-note" role="status">Wärmesignale werden geladen …</p>;
  const Tab = chapter === 4 ? LageTab : ForstTab;
  return (
    <div className="lf" role="tabpanel" aria-label={chapter === 4 ? 'Lage' : 'Forst'}>
      {signalsMissing && <p className="lf-note">Die Wärmesignale der Satelliten konnten nicht geladen werden. {target.mapped ? 'Gezeigt ist die kartierte Fläche.' : 'Gezeigt ist nur der Ort des Brandes.'}</p>}
      <Tab key={target.id} target={target} nowMs={nowMs} />
    </div>
  );
}
