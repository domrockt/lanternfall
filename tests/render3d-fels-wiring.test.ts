// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { describe, expect, it } from "vitest";
import {
  ROCK_FOOT_AO,
  ROCK_LIGHT_RAMP,
  ROCK_ROLE_X,
  ROCK_ROLE_Z,
  TERRAIN_FRAG_SRC,
} from "../src/render3d/worldfield";
import { ROCK_SET, makeRockTile } from "../assets/world/rock-set";

/**
 * Lane m11-render3d-fels-wiring (K2) — Fels-Material an der Mauer/Klippe.
 *
 * Dom 2026-11-30T00:00Z „Kartenrand: Felsoberfläche statt grauer Quader":
 * die Barrier-Wände/Klippe bekommen die Fels-Kacheln aus rock-set (Vorgänger
 * m11-worldgen-fels-tex-generator, Merge e22f1327). Diese Tests pinnen:
 *  1. TERRAIN_FRAG enthält den Fels-Zweig (Uniforms, Wandnormale-UV, Krone-/Fuß-
 *     Bänder, AO-Kontakt) und schaltet ihn NUR für role ≠ 0 (aRock).
 *  2. Boden-Pfad bleibt UNVERÄNDERT hinter dem Fels-Zweig (ERHALT der Pins der
 *     Vorgänger-Lanes: boden-licht, boden-flatgreen, matschpfad) — Reihenfolge-
 *     Pin: wet/moor/path kommen NACH dem Rock-Return.
 *  3. Kachel-Skala = ROCK_SET.tileM (4 m → 128 Texel/m, G4 des Vorgängers).
 *  4. Kachel-Datenbasis deterministisch (gleicher Welt-Seed → byteidentisch, G5).
 */
describe("render3d-fels-wiring: Fels-Zweig im TERRAIN_FRAG", () => {
  it("Rock-Zweig existiert und ist an aRock.role gekoppelt", () => {
    expect(TERRAIN_FRAG_SRC).toContain("varying vec3 vRock;");
    expect(TERRAIN_FRAG_SRC).toContain("uniform sampler2D uRockBase;");
    expect(TERRAIN_FRAG_SRC).toContain("uniform sampler2D uRockCrown;");
    expect(TERRAIN_FRAG_SRC).toContain("uniform sampler2D uRockFoot;");
    expect(TERRAIN_FRAG_SRC).toContain("if (vRock.x > 0.5) {");
  });

  it("UV nach Wandnormale: u = Welt-Koordinate entlang der Wand (role 1 ↔ x, role 2 ↔ z)", () => {
    // role > 1.5 → Wand entlang z (O-/W-Flächen) → u = world.z
    expect(TERRAIN_FRAG_SRC).toContain("float uRock = vRock.x > 1.5 ? vWorld.z : vWorld.x;");
    // Krone klebt an topY (dTop), Fuß an contactY (dBot) — Schichten horizontal
    expect(TERRAIN_FRAG_SRC).toContain("float dTop = max(0.0, vRock.y - vWorld.y);");
    expect(TERRAIN_FRAG_SRC).toContain("float dBot = max(0.0, vWorld.y - vRock.z);");
    expect(TERRAIN_FRAG_SRC).toContain("float crownMask = 1.0 - smoothstep(0.55, 0.75, dTop);");
    expect(TERRAIN_FRAG_SRC).toContain("float footMask = 1.0 - smoothstep(0.65, 0.875, dBot);");
  });

  it("Kachel-Skala = ROCK_SET.tileM (4 m → 128 Texel/m)", () => {
    expect(ROCK_SET.tileM).toBe(4);
    expect(TERRAIN_FRAG_SRC).toContain(`vWorld.y / ${ROCK_SET.tileM.toFixed(1)}`);
  });

  it("AO-Kontakt am Wandfuß (weiche Kante) und Fels-Licht-Rampe injiziert", () => {
    expect(TERRAIN_FRAG_SRC).toContain(
      `smoothstep(0.0, ${ROCK_FOOT_AO.band.toFixed(2)}, dBot)`,
    );
    expect(TERRAIN_FRAG_SRC).toContain(
      `${ROCK_LIGHT_RAMP.mid.toFixed(2)}, ${ROCK_LIGHT_RAMP.low.toFixed(2)}`,
    );
  });

  it("ERHALT: Boden-Pfad (wet/moor/path) liegt NACH dem Fels-Return (bitgleich für role = 0)", () => {
    const rockReturn = TERRAIN_FRAG_SRC.indexOf("if (vRock.x > 0.5) {");
    const groundWet = TERRAIN_FRAG_SRC.indexOf("float wet = clamp(1.0 - vWorld.y / 0.3");
    const groundMoor = TERRAIN_FRAG_SRC.indexOf("float moorDist = length(vWorld - uCamPos);");
    const groundPath = TERRAIN_FRAG_SRC.indexOf("float pwRaw = clamp(vPath, 0.0, 1.0);");
    expect(rockReturn).toBeGreaterThan(-1);
    expect(groundWet).toBeGreaterThan(rockReturn);
    expect(groundMoor).toBeGreaterThan(rockReturn);
    expect(groundPath).toBeGreaterThan(rockReturn);
    // Boden hat keine Fels-Rolle (aRock Nullen im buildTerrainGeometry-Pfad)
    expect(ROCK_ROLE_X).toBe(1);
    expect(ROCK_ROLE_Z).toBe(2);
  });
});

describe("render3d-fels-wiring: Kachel-Datenbasis (rock-set-Konsum)", () => {
  it("Determinismus G5: gleicher Welt-Seed → byteidentische Kacheln", () => {
    const a = makeRockTile("fels_basis", 1234);
    const b = makeRockTile("fels_basis", 1234);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(a.size).toBe(ROCK_SET.px);
  });
});
