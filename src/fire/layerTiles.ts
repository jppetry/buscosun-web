/**
 * The layer tiles of the Brandradar: which picture stands for a layer and which question it answers, in plain words.
 * The pictures are examples made from the layers' own sources (hot day of 8 August 2026, `audit/brandradar-listen-ebenen.md`),
 * never the current state — the tile says „Beispiel“ until the layer is on.
 */
import type { FireLayerId } from './fireModel';

export interface LayerTile { img: string; question: string }

const DIR = '/fire/ebenen/';
export const LAYER_TILE: Partial<Record<FireLayerId, LayerTile>> = {
  fireDanger: { img: `${DIR}gefahr.webp`, question: 'Wie leicht entsteht heute ein Feuer?' },
  fireWeather: { img: `${DIR}feuerwetter.webp`, question: 'Wie trocken ist die Luft?' },
  fireSoilDryness: { img: `${DIR}boden.webp`, question: 'Wie trocken ist der Boden?' },
  fireBurnt: { img: `${DIR}brandflaechen.webp`, question: 'Wo hat es schon gebrannt?' },
  fireFuel: { img: `${DIR}brennmaterial.webp`, question: 'Was könnte überhaupt brennen?' },
  fireContext: { img: `${DIR}schutzgebiete.webp`, question: 'Welche Natur ist geschützt?' },
};

/** Soft hyphens, so a long name in a narrow tile breaks where a reader would break it. */
export const softLabel = (t: string): string => t.replace(/(Boden|Brenn|Schutz|Brand)(?=trocken|material|gebiete|flächen)/g, '$1\u00AD');

/** Two groups by what one wants to know; the first tile of a group is the wide one. */
export const TILE_GROUPS: readonly { title: string; layers: readonly FireLayerId[] }[] = [
  { title: 'Gefahr und Trockenheit', layers: ['fireDanger', 'fireWeather', 'fireSoilDryness'] },
  { title: 'Wald und Fläche', layers: ['fireBurnt', 'fireFuel', 'fireContext'] },
];

export const TILE_NOTE = 'Die Bilder sind Beispiele vom 8. August 2026, nicht der heutige Stand. Bildquellen: Copernicus EFFIS/GWIS (CC BY 4.0), DWD ICON-EU über Open-Meteo, '
  + 'ERA5-Land (Copernicus, über Open-Meteo), Schutzgebiete © OpenStreetMap-Mitwirkende (ODbL).';
