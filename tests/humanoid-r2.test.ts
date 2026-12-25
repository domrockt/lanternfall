/**
 * Rezept-Pins für die 16 Humanoid-Gegner-Typen (Lane m11-enemies-humanoid-16-r2, Karte #17566).
 *
 * Geprüft wird die REZEPT-Ebene (nicht der Render): Nach den art-director-FAILs der
 * Vorgänger-Lane (docs/lanes/m11-enemies-humanoid-16.md) müssen die korrigierten Rezepte
 * dauerhaft zwei Dinge einhalten:
 *  1. Hexenhut-Trigger-Wörter ABWESEND (Fehlerklasse "Hexenhut": pointed/witch/wizard hat
 *     erzeugt Kegel-Kappen statt Kapuzen/Helme — Lehre witchling K1: Rezept ohne "witch").
 *  2. Stil-Vorgaben ANWESEND: px 512 / 8 dirs / 8 frames / elev 35 / move walk,
 *     "three ... shading tones" (Flat-Toon-Stufen) und eine positive Dither-Band-Klausel
 *     ("dither only as ..." bzw. "dither band" statt verbotener Negativ-Klauseln wie
 *     "no speckles", die die Schmiede ignoriert — Lehre bogzombie 8f6d86ff).
 * Rezepte: assets/recipes/enemies/<typ>.json (nur gelesen).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — s. o.
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
// Muster tests/audio-mix.test.ts: __dirname als globale Deklaration.
declare const __dirname: string;

const TYPES = [
  "bogzombie", "cultist", "knight", "imp",
  "skeleton", "ghoul", "wraith", "banshee",
  "witchling", "lich", "voidcaller",
  "scarecrow", "golem", "gargoyle",
  "harpy", "abom",
] as const;

const HEXENHUT_TRIGGER = [/witch hat/i, /pointed hat/i, /cone[- ]shaped hat/i, /wizard hat/i];

interface Recipe {
  name: string;
  description: string;
  move: string;
  px: number;
  dirs: number;
  frames: number;
  elev: number;
}

function loadRecipe(type: string): Recipe {
  const p = resolve(__dirname, "..", "assets", "recipes", "enemies", `${type}.json`);
  return JSON.parse(readFileSync(p, "utf8")) as Recipe;
}

describe("humanoid-r2: Rezept-Schema (Stil-Vorgaben anwesend)", () => {
  for (const type of TYPES) {
    it(`${type}: px 512, 8 dirs x 8 frames, elev 35, move walk`, () => {
      const r = loadRecipe(type);
      expect(r.name).toBe(type);
      expect(r.px).toBe(512);
      expect(r.dirs).toBe(8);
      expect(r.frames).toBe(8);
      expect(r.elev).toBe(35);
      expect(r.move).toBe("walk");
    });
  }
});

describe("humanoid-r2: Flat-Toon-Stil-Vorgaben anwesend (Lehre Speckles/Flat-Fills)", () => {
  for (const type of TYPES) {
    it(`${type}: 'three ... shading tones' + positive Dither-Band-Klausel`, () => {
      const r = loadRecipe(type);
      expect(r.description).toMatch(/three [a-z ]*shading tones/);
      // Positive Klausel statt Verbots-Klausel: "dither only as ..." (Bänder an Kanten)
      // bzw. imp-Formulierung "1-2 pixel wide dither band".
      expect(r.description).toMatch(/dither only as|dither band/);
    });
  }
});

describe("humanoid-r2: Hexenhut-Trigger-Wörter abwesend (Fehlerklasse Kegel-Kappe)", () => {
  for (const type of TYPES) {
    it(`${type}: kein Hexenhut-Trigger im Rezept`, () => {
      const r = loadRecipe(type);
      for (const trigger of HEXENHUT_TRIGGER) {
        expect(r.description).not.toMatch(trigger);
      }
    });
  }

  it("witchling: 'witch' kommt in der Beschreibung nicht vor (K1-Lehre: Rezept ohne 'witch')", () => {
    const r = loadRecipe("witchling");
    expect(r.description.toLowerCase()).not.toContain("witch");
  });
});
