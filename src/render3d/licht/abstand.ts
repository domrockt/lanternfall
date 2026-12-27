/**
 * K406: Punktlicht-Abfall mit Quellen-Ausdehnung.
 * Ersetzt in three.js' getDistanceAttenuation() die reine Lichtdistanz durch
 * sqrt(d^2 + r^2). Fuer decay=2 ergibt das Fenster/(d^2 + r^2), fuer den
 * Decay-1-Laternen des Grundstands Fenster/sqrt(d^2 + r^2): nah an der Quelle
 * (Mauer direkt neben der Laterne) deutlich weicher, in der Ferne praktisch
 * unveraendert. r = 1,2 m (VORBILDER Heldin und Licht).
 */
import { ShaderChunk } from "three";

export const LICHT_QUELLE_RADIUS_M = 1.2;
export const LICHT_QUELLE_RADIUS2 = LICHT_QUELLE_RADIUS_M * LICHT_QUELLE_RADIUS_M;

const ANKER = "float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );";
const EINSAETZE = `lightDistance = sqrt( lightDistance * lightDistance + ${LICHT_QUELLE_RADIUS2.toFixed(2)} );\n\t${ANKER}`;

if (!(ShaderChunk.lights_pars_begin as string).includes("lightDistance * lightDistance +")) {
  ShaderChunk.lights_pars_begin = (ShaderChunk.lights_pars_begin as string)
    .replace("float getDistanceAttenuation( const in float lightDistance,", "float getDistanceAttenuation( in float lightDistance,")
    .replace(ANKER, EINSAETZE);
}
