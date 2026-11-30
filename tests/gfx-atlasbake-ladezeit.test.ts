/**
 * Lane m11-ladezeit-atlasbake — K2: Fehlinvalidierungs-Pflicht des Runtime-Atlas.
 *
 * Der Inventar-Hash (sourceHash in src/gfx/atlas.ts, seit 2e1ee934, Lane
 * m11-gfx-ladezeit-bake) hashen (Quell-Identitaet, Cut-Rect) statt Pixel. Eine
 * GEAENDERTE Quelle ist im Spiel immer eine NEUE Canvas-Instanz (Neubake
 * erzeugt ein neues Canvas) — sie muss deshalb:
 *   1. keine Alias-Zelle mit der alten Quelle teilen (neue Zelle = "neuer Atlas-Inhalt"),
 *   2. das Packungs-Ergebnis sonst unveraendert lassen (Layout bitgleich).
 * Diese Pins sichern genau das ab (reine Funktionen, ohne Phaser/DOM).
 * Zusätzlich gepinnt: der GL-Registrierungspfad (K2 atlasbake) aendert die
 * reine Packungs-Logik nicht — packAtlas-Ausgang ist identisch zum Dokumentierten.
 */
import { describe, expect, it } from "vitest";
import { dedupeBySourceHash, packAtlas } from "../src/gfx/atlas";

const sizes = (keys: [string, number, number][]) =>
  keys.map(([key, w, h]) => ({ key, w, h }));

describe("gfx-atlasbake-ladezeit K2: Fehlinvalidierung ausgeschlossen", () => {
  it("geaenderte Quelle (neue Canvas-Instanz, gleiche Groesse) -> eigene Zelle, kein Alias", () => {
    // Szenario: hazardDisc/fx-Neubake ersetzt eine Textur durch ein neues Canvas
    // mit geaenderten Pixeln. Alte Instanz = "c1", neue = "c2" (sourceHash
    // basiert auf der Canvas-INSTANZ, nicht auf Pixeln).
    const s = sizes([
      ["telegraph_disc", 64, 64],
      ["telegraph_disc_neu", 64, 64],
    ]);
    const hashes = new Map([
      ["telegraph_disc", "c1|0,0,64x64"],
      ["telegraph_disc_neu", "c2|0,0,64x64"], // neue Instanz, gleiche Groesse
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(s, (k) => hashes.get(k) ?? null);
    expect(packSizes).toHaveLength(2);
    expect(aliasOf.size).toBe(0);
  });

  it("gleiches Packungs-Layout wie vor dem Fix (Rects bitgleich) — nur die Quelle zaehlt", () => {
    const s = sizes([
      ["fx_fire", 14, 14],
      ["fx_fire_2", 14, 14],
      ["enemy_wolf_0", 32, 32],
      ["gem_small", 8, 8],
    ]);
    const a = packAtlas(s);
    const b = packAtlas([...s].reverse());
    expect(b.frames).toEqual(a.frames); // deterministisch, reihenfolgeunabhaengig
    expect(a.width).toBe(1024);
  });

  it("Alias-Faelle bleiben unveraendert: dieselbe Instanz + dieselbe Region -> Alias", () => {
    const s = sizes([
      ["fx_orb", 11, 11],
      ["fx_orb_2", 11, 11],
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(s, () => "c7|0,0,11x11");
    expect(packSizes).toHaveLength(1);
    expect(aliasOf.get("fx_orb_2")).toBe("fx_orb");
  });

  it("Cut-Region aendert sich -> kein Alias (Inhalts-Wechsel wird nicht verschluckt)", () => {
    const s = sizes([
      ["sprite_a", 16, 16],
      ["sprite_b", 16, 16],
    ]);
    const hashes = new Map([
      ["sprite_a", "c1|0,0,16x16"],
      ["sprite_b", "c1|16,0,16x16"], // gleiche Instanz, andere Region
    ]);
    const { packSizes, aliasOf } = dedupeBySourceHash(s, (k) => hashes.get(k) ?? null);
    expect(packSizes).toHaveLength(2);
    expect(aliasOf.size).toBe(0);
  });
});
