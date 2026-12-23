import type { Feature, MultiLineString, Position } from 'geojson';
import type { StreetIndex } from './street-index';
import type { Streets } from './streets';

/**
 * Voies hors jeu (option C, validée le 23/12/2026) : présentes sur le fond de carte, mais qui ne
 * comptent pas. La carte les estompe, pour qu'on ne les confonde pas avec une rue à faire.
 */

/** public/streets/hors-jeu.json (scripts/extract-hors-jeu.mjs) : voies écartées dès l'extraction. */
export interface OutOfPlayFile {
  date?: string;
  /** [lon, lat, lon, lat, …] par voie. */
  lines: number[][];
}

/**
 * Tous les traits hors jeu, en un seul objet (rapide à dessiner) :
 *  - les voies écartées à l'extraction (accès privés, voies de service sans nom, parkings…) ;
 *  - les voies du référentiel qui ne comptent pas (`minor`) : terrains fermés au public, tronçons
 *    retirés à la main, petits bouts de chemin sans nom.
 * Pas les allées des parcs (elles comptent pour le parc), ni les trottoirs et pistes le long d'une
 * rue : marcher dessus compte pour la rue, les estomper ferait croire le contraire.
 */
export function outOfPlayLines(index: StreetIndex | null, streets: Streets | null, file: OutOfPlayFile | null): Feature<MultiLineString> {
  const coordinates: Position[][] = [];
  for (const flat of file?.lines ?? []) {
    const line: Position[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) line.push([flat[i], flat[i + 1]]);
    if (line.length > 1) coordinates.push(line);
  }
  if (index && streets) {
    for (const st of index.streets) {
      if (!st.minor || st.park || st.segmentIds.every((id) => index.sides.has(id))) continue;
      for (const id of st.segmentIds) {
        const seg = streets.byId.get(id);
        if (seg && seg.coords.length > 1) coordinates.push(seg.coords);
      }
    }
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } };
}
