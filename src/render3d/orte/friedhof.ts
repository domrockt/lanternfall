/**
 * ORT 1: Der ummauerte Friedhof (docs/v3/ORT-FRIEDHOF.md, FESTER-FRIEDHOF.md)
 *
 * EINZIGE QUELLE: src/render3d/orte/friedhof.fest.json.
 * Jedes Teil steht dort fest (Modell, x, z, Drehung, Groesse, Neigung); es
 * gibt keine Zufallsfunktion und keine Streuregel mehr fuer den Friedhof.
 * Kollision, Auftauchorte, Weltkarte und Darstellung lesen dieselbe Datei.
 *
 * Lokale Koordinaten (Meter): Ursprung = Mitte, +x = Osten, +z = Sueden
 * (Norden = -z). Weltbezug centerWorld 64/64, world = center - local.
 */
import type { OrtDef } from "./types";
// @ts-ignore Node/Vite JSON import attribute (siehe festJson.d.ts)
import festRaw from "./friedhof.fest.json" with { type: "json" };

export interface FestOrt {
  id: string;
  name: string;
  x: number;
  z: number;
  blickfangId: string;
  bild: string;
}

export interface FriedhofFest extends OrtDef {
  format: string;
  orte: FestOrt[];
}

const FEST = festRaw as unknown as FriedhofFest;

export const FRIEDHOF_FEST: FriedhofFest = FEST;
export const FRIEDHOF: OrtDef = FEST;
export const FRIEDHOF_ORTE: FestOrt[] = FEST.orte;

export const ORTE: Record<string, OrtDef> = {
  friedhof: FRIEDHOF,
};
