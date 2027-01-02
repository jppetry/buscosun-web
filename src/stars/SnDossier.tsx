/** Stargazing — what every dossier has: the way back with the five nights on top, and where the numbers come from at the end. */
import { useEffect, useRef, type ReactNode } from 'react';
import { PLACES_ATTRIBUTION } from '../fire/footprint/places';
import ShareButton from '../share/ShareButton';
import type { SnScene } from './SnPage';
import { Ico, NightBar } from './snUi';

export default function SnDossier({ s, nights = true, children }: { s: SnScene; nights?: boolean; children: ReactNode }) {
  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, []);
  return (
    <main className="sn-dos" ref={top} tabIndex={-1}>
      <div className="sn-path"><button type="button" className="sn-tg" onClick={s.back}><Ico k="back" size={18} w={2} /><span>{s.backText}</span></button><button type="button" className="sn-tg sn-ph sn-pr" aria-pressed={s.red} onClick={() => s.setRed(!s.red)}>Rotlicht</button><ShareButton className="sn-share sn-ph" compact />{nights && <NightBar nights={s.nights} now={s.nowMs} on={s.n} pick={(i) => s.open({ date: i ? s.nights[i].dateISO : null })} />}</div>
      {children}
      <section className="sn-sec sn-src"><details><summary>Woher die Angaben kommen</summary><div className="sn-sm">
        <p>Chance auf klaren Himmel: berechnet aus der Vorhersage von buscosun Fusion (Wolken in drei Höhen, Feuchte, Temperatur und Wind). Klar heißt: höchstens 3 von 8 Teilen des Himmels sind bedeckt. Geeicht an 105 Tagen mit gemessenen Wolken, bisher nur aus Herbst und Winter und fast nur aus Deutschland.</p>
        <p>Die drei Stufen: „Gute Chance“ ab 70 %, „Offen“ ab 30 %, darunter „Eher bedeckt“. Auch bei einer guten Chance bleibt es heute Nacht in etwa jeder fünften Stunde bewölkt, in der fünften Nacht in etwa vier von zehn.</p>
        <p>Sonne, Mond, Planeten und Finsternisse: selbst gerechnet, geprüft gegen die Werte der NASA. Sterne und Sternbildlinien: d3-celestial, Olaf Frohn (BSD). Sternschnuppen: Kalender der International Meteor Organization.</p>
        <p>Stadtlicht: nächtliche Satellitenbilder der NASA (Black Marble). Daraus ist die Helligkeit des Himmels gerechnet, geeicht an 35 Messpunkten in Oberösterreich und in und um Berlin. Sie gilt für eine gute, klare Nacht ohne Mond. Für die Schweiz fehlt noch ein Vergleich. Schnee, Dunst, Berge und Lampen direkt neben dir sind nicht berücksichtigt. Die Zahl der Sterne ist ein Richtwert.</p>
        <p>Himmel, Horizont, Häuser und die Blicke durch Fernglas und Teleskop sind gezeichnet, keine Fotos.</p>
        <p dangerouslySetInnerHTML={{ __html: `${PLACES_ATTRIBUTION}. Ortssuche: Photon, Daten von OpenStreetMap.` }} />
      </div></details></section>
    </main>
  );
}
