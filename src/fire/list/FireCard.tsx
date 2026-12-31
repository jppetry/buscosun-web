/**
 * The body of a fire card in the lists (season/month and live window): the aerial picture with the area to scale, then
 * strength and time as graphics with their numbers. Purely presentational; every value and its origin comes from the caller.
 */
import type { ReactNode } from 'react';
import { StrengthBar } from './FireCardParts';
import './fireList.css';

export interface FireCardBodyProps {
  thumb: ReactNode;
  name: string;
  /** Country, district. */
  place: ReactNode;
  placeTitle?: string;
  /** State of the fire: a badge (live) or a short line (look-back). */
  badge?: ReactNode;
  area: { val: ReactNode; sub: ReactNode; title?: string; tone?: string };
  strength: { mw: number | null; val: ReactNode; sub: ReactNode; title?: string; grey?: boolean };
  time: { lbl: string; val: ReactNode; sub: ReactNode; strip: ReactNode; title?: string };
}

export function FireCardBody({ thumb, name, place, placeTitle, badge, area, strength, time }: FireCardBodyProps) {
  return (
    <>
      <span className="ff-main">
        {thumb}
        <span className="ff-tx">
          <span className="br-fire-name ff-name">{name}</span>
          <span className="ff-place" title={placeTitle}>{place}</span>
          {badge}
          <span className="ff-area" title={area.title || undefined}>
            <b>{area.val}</b>
            <em className={area.tone ? `is-${area.tone}` : undefined}>{area.sub}</em>
          </span>
        </span>
      </span>
      <span className="ff-row" title={strength.title || undefined}>
        <span className="ff-lbl">Stärke</span><StrengthBar mw={strength.mw} grey={strength.grey} /><b>{strength.val}</b>
        <em>{strength.sub}</em>
      </span>
      <span className="ff-row" title={time.title || undefined}>
        <span className="ff-lbl">{time.lbl}</span>{time.strip}<b>{time.val}</b>
        <em>{time.sub}</em>
      </span>
    </>
  );
}
