/**
 * EINE Quelle der freigegebenen Spielkamera (Vorgabe 24.12.2026, STIL.md):
 * dist 17 m, tilt 50 Grad, fov 45, lift 0,6. Alle Kamera-, Ort-, Boss- und
 * Deko-Pfade lesen diese Werte; nichts haelt eigene Kopien.
 * Three-frei, damit auch simSource/viewField/ortSicht sie importieren koennen.
 */
export interface GameCamSpec {
  dist: number;
  tiltDeg: number;
  /** Vertikaler Oeffnungswinkel (Grad) fuer Anzeige/Texel-Naeherung. */
  fov: number;
  lift: number;
  /** Vertikale Objektiv-Verschiebung (NDC, positiv = Bildinhalt nach unten). */
  shiftNdc?: number;
}

export const GAME_CAM_SPEC: GameCamSpec = {
  dist: 17,
  tiltDeg: 50,
  fov: 45,
  lift: 0.6,
};

/** Ferngrenze der Spielkamera (m): oberer Bildrand blickt 26,2 Grad nach
 *  unten, sichtbarer Boden endet ~15,6 m vor dem Spieler. Jenseits ~30 m ist
 *  im Spiel nichts mehr sichtbar (Himmel/Mond/Fern-LODs nicht zeichnen). */
export const GAME_CAM_FAR_M = 32;
