/** HD rain radar — "Mehr": sharpness, approach line, the detailed view with everything the page could do before, the sources. */
import { useEffect, useRef } from 'react';
import type { DachMeta } from '../../sources/radarDach';
import { hdClock } from './hdSay';

/** Parts of the detailed view (`?detail=`). */
export const HD_CLASSIC = ['karte', 'ereignisse', 'verlauf', 'summen', 'blitze', 'zellen', 'hoehe'] as const;
export type HdClassic = (typeof HD_CLASSIC)[number];
const ITEMS: readonly (readonly [HdClassic, string, string])[] = [
  ['ereignisse', 'Ereignisse', 'Die letzten und nächsten 48 Stunden am Ort'], ['verlauf', 'Minutenverlauf', 'Als Diagramm, mit Schneefallgrenze'],
  ['summen', 'Regensummen', 'Wie viel gefallen ist und noch kommt'], ['blitze', 'Blitze', 'Auf der Karte'], ['zellen', 'Gewitterzellen', 'Mit Zugbahn und betroffenen Orten'],
  ['hoehe', 'Höhenbild', 'Der Regen über dem Ort im Schnitt'], ['karte', 'Alle Kartenebenen', 'Die bisherige Ansicht'],
];

interface Props { hd: boolean; line: boolean; onHd: (v: boolean) => void; onLine: (v: boolean) => void; onClose: () => void; onOpen: (v: HdClassic) => void; now: number | null; src: DachMeta['src'] | null }
export default function HdMore({ hd, line, onHd, onLine, onClose, onOpen, now, src }: Props) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = dlg.current; if (d && !d.open) d.showModal(); }, []);
  const seg = (label: string, on: boolean, set: (v: boolean) => void, a: string, b: string) => (
    <div className="hdr-seg" role="group" aria-label={label}><button type="button" aria-pressed={on} onClick={() => set(true)}>{a}</button><button type="button" aria-pressed={!on} onClick={() => set(false)}>{b}</button></div>
  );
  return (
    <dialog className="hdr-dlg" ref={dlg} aria-labelledby="hdr-dt" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="hdr-dh"><h2 id="hdr-dt">Mehr</h2><button type="button" className="hdr-tile" aria-label="Schließen" onClick={() => dlg.current?.close()}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div>
      <ul className="hdr-keep">{ITEMS.map(([k, n, t]) => <li key={k}><button type="button" onClick={() => onOpen(k)}><b>{n}</b><span>{t}</span></button></li>)}</ul>
      <div className="hdr-opt"><div><b>Schärfe der Messung</b><p>250 m gibt es für Deutschland, sichtbar beim Heranzoomen.</p></div>{seg('Schärfe', hd, onHd, '250 m', '1 km')}</div>
      <div className="hdr-opt"><div><b>Anflug zeigen</b><p>Die Linie zeigt, was in 15, 30, 45 und 60 Minuten bei dir ankommt.</p></div>{seg('Anflug', line, onLine, 'An', 'Aus')}</div>
      <h3>Woher die Daten kommen</h3>
      <p className="hdr-src">
        Deutschland: Deutscher Wetterdienst, Radarverbund (250 m und 1 km) und Niederschlagsart{src && src.de.kind !== 'measured' ? '; die Niederschlagsart fehlt gerade und ist aus Höhe und Schneegrenze geschätzt' : ''}. Österreich: GeoSphere Austria, INCA (1 km, alle 15 Minuten, CC BY 4.0){src?.at.kind === 'inca' ? ' mit Niederschlagsart' : '; die Niederschlagsart ist aus Höhe und Schneegrenze geschätzt'}. Schweiz und Liechtenstein: MeteoSchweiz, Radar (1 km); Schnee aus Höhe und Schneegrenze geschätzt.
      </p>
      <p className="hdr-src">
        Alle Messungen laufen alle 5 Minuten zu einem Bild zusammen{now ? `, zuletzt um ${hdClock(now)} Uhr` : ''}. Die Vorhersage reicht 2 Stunden: Regen und Schnee ziehen mit der gemessenen Bewegung weiter. Ob dabei Schnee oder Regen fällt, ist in Deutschland und der Schweiz geschätzt. Hagel ist das, was das Radar in Deutschland gerade erkennt, keine Warnung und keine Vorhersage; für Österreich und die Schweiz sind keine Hageldaten eingebunden. Zentimeter Schnee pro Stunde sind grob aus Millimetern Wasser umgerechnet.
      </p>
      <p className="hdr-src">
        Karte: OpenFreeMap, © OpenMapTiles, © OpenStreetMap-Mitwirkende. Orte: GeoNames (CC BY 4.0). Gelände: Terrain Tiles auf AWS (Mapzen/Tilezen). Daten bearbeitet. <a href="/lizenzen/" target="_blank" rel="noopener">Quellen und Lizenzen</a>
      </p>
    </dialog>
  );
}
