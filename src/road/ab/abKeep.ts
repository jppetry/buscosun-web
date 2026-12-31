/** Autobahn page — the chosen way and the places used last, kept in this browser only. */
import { abCity } from './abCities';
import type { AbPick } from './abLook';
import type { AbPlace } from './abNet';
import { buildAbUrl, parseAbUrl } from './abUrl';

const TRIP = 'ab.trip', PLACES = 'ab.orte';
export interface AbEnds { from: AbPlace; to: AbPlace }
const query = (e: AbEnds): string => buildAbUrl(e).split('?')[1];
/** This visit's trip first (also one from a shared link), then the last chosen one. */
export const abSaved = (): AbEnds | null => { try { const u = parseAbUrl(sessionStorage.getItem(TRIP) ?? localStorage.getItem(TRIP) ?? ''); return u.from && u.to ? { from: u.from, to: u.to } : null; } catch { return null; } };
export const abVisit = (e: AbEnds): void => { try { sessionStorage.setItem(TRIP, query(e)); } catch { /* private mode */ } };
export const abSave = (e: AbEnds): void => { try { localStorage.setItem(TRIP, query(e)); } catch { /* private mode */ } };
export const abExample = (): AbEnds => ({ from: abCity('München') as AbPlace, to: abCity('Nürnberg') as AbPlace });

/** Kept in the form of an address, so whatever is read back went through its parser. */
export function abRecent(): AbPlace[] { try { return (JSON.parse(localStorage.getItem(PLACES) ?? '[]') as unknown[]).slice(0, 5).flatMap((s) => (typeof s === 'string' ? parseAbUrl(s).from ?? [] : [])); } catch { return []; } }
export function abAddRecent(p: AbPlace): void { try { localStorage.setItem(PLACES, JSON.stringify([p, ...abRecent().filter((x) => x.n !== p.n)].slice(0, 5).map((x) => query({ from: x, to: x })))); } catch { /* private mode */ } }

/** What the map and the signs share while the page is open: the hour, and what the signs are narrowed to. */
export const abKeep: { hour: number; pick: AbPick['id'] | null } = { hour: 0, pick: null };
