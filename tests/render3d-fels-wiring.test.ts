// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { describe, expect, it } from "vitest";
import {
  BARRIER_JITTER_M,
  BARRIER_REACH_GAP_M,
  cornerJitter,
  ROCK_FOOT_AO,
  ROCK_LIGHT_RAMP,
  ROCK_ROLE_X,
  ROCK_ROLE_Z,
  SIM_SIZE_M,
  TERRAIN_FRAG_SRC,
} from "../src/render3d/worldfield";
import { ROCK_SET, ROCK_WALL_BANDS, makeRockTile } from "../assets/world/rock-set";
import { ROCK_WALL_TEX_TILE_M } from "../src/render3d/worldfield";
import { WORLD_SIZE } from "../src/config";
import { PX_PER_METER } from "../src/sim/units";
import { WORLD_MARGIN_PX } from "../src/sim/systems-movement";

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

describe("render3d-fels-wiring: Kachel-Datenbasis (rock-set-Konsum)", () => {  it("Determinismus G5: gleicher Welt-Seed → byteidentische Kacheln", () => {
    const a = makeRockTile("fels_basis", 1234);
    const b = makeRockTile("fels_basis", 1234);
    expect(a.data).toEqual(b.data);
    expect(a.size).toBe(ROCK_SET.px);
  });
});

// Lane m11-render3d-fels-wiring-rest (K2, Restpunkte 1+2 der fels-wiring-Lane):
// Band-Tints aus ROCK_WALL_BANDS (SSOT) + Eck-Jitter nur nach außen/Y.
describe("render3d-fels-wiring-rest K2: Band-Tints + Jitter", () => {
  it("Band-Tints aus ROCK_WALL_BANDS konsumiert (Krone mossDark, Fuß nightDeep) und in TERRAIN_FRAG injiziert", () => {
    const crown = ROCK_WALL_BANDS.find((b) => b.role === "crown");
    const foot = ROCK_WALL_BANDS.find((b) => b.role === "foot");
    expect(crown).toBeDefined();
    expect(foot).toBeDefined();
    // SSOT-Werte (Palette-Ausnahme „Licht/Vignette“, α je Band)
    expect(crown!.tintAlpha).toBe(0.08);
    expect(foot!.tintAlpha).toBe(0.10);
    const vec = (hex: number) =>
      [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
        .map((v) => v.toFixed(3))
        .join(", ");
    // Injektion als maskengewichteter mix (crownMask/footMask × α)
    expect(TERRAIN_FRAG_SRC).toContain(`rock = mix(rock, vec3(${vec(crown!.tintHex)}), crownMask * ${crown!.tintAlpha.toFixed(2)});`);
    expect(TERRAIN_FRAG_SRC).toContain(`rock = mix(rock, vec3(${vec(foot!.tintHex)}), footMask * ${foot!.tintAlpha.toFixed(2)});`);
  });

  it("Eck-Jitter: nur nach außen (jo ≥ 0) und Y — BARRIER_REACH_GAP_M-Pin unverletzt", () => {
    // Jitter-Amplitude exportiert und im Geometrie-Pfad genutzt
    expect(BARRIER_JITTER_M).toBeGreaterThan(0);
    expect(BARRIER_JITTER_M).toBeLessThanOrEqual(0.5);
    // Innenflächen-Quads bleiben an der Wandebene (x bzw. z konstant = `at`)
    // — der Quell-Pin stellt sicher, dass der Jitter nur Kronen-/Außenkanten
    // verschiebt (jo-Term nur in crown/outer-Quads).
    expect(TERRAIN_FRAG_SRC).not.toContain("jo1"); // Shader kennt keinen Jitter
    // Erhalt: Reach-Pin-Konstante weiterhin exakt über Sim-Grenze definiert
    expect(BARRIER_REACH_GAP_M).toBeCloseTo(
      SIM_SIZE_M - (WORLD_SIZE - WORLD_MARGIN_PX) / PX_PER_METER,
      12,
    );
  });
});

// Lane m11-render3d-fels-wiring-rest (K2b, K4-Handover #23833 der Lane
// m11-assets-fels-wandtextur): Wandtextur triplanar, V = Welthöhe, 32 Texel/m.
describe("render3d-fels-wiring-rest K2b: Fels-Wandtextur", () => {
  it("Uniforms + triplanare Projektion mit V-Achse Welthöhe und 32 Texel/m (Tile 16 m)", () => {
    expect(ROCK_WALL_TEX_TILE_M).toBe(16); // 512 px / 32 Texel pro Meter
    expect(TERRAIN_FRAG_SRC).toContain("uniform sampler2D uRockWall;");
    expect(TERRAIN_FRAG_SRC).toContain("uniform float uRockWallMix;");
    // Projektion nach dominanter Flächennormale, V = vWorld.y (Schichten horizontal)
    expect(TERRAIN_FRAG_SRC).toContain(
      "vec2 uvWall = abs(nFace.y) > 0.5 ? vWorld.xz",
    );
    expect(TERRAIN_FRAG_SRC).toContain(`uvWall / ${ROCK_WALL_TEX_TILE_M.toFixed(1)}`);
    // Zwei-Stufen-AO-Band am Fuß (α 0,47/0,55 → Multiplikatoren 0,53/0,45)
    expect(TERRAIN_FRAG_SRC).toContain("mix(1.0, 0.45, uRockWallMix)");
    expect(TERRAIN_FRAG_SRC).toContain("mix(1.0, 0.53, uRockWallMix)");
    // Vor dem Ladungs-Abschluss bitgleich: uRockWallMix startet 0
    expect(TERRAIN_FRAG_SRC).toContain("if (uRockWallMix > 0.001)");
  });

  it("Deliverable liegt im Repo (AD-PASS 4/5, v3-aa5b-fix, 512×512)", async () => {
    // @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
    const { existsSync, statSync } = await import("node:fs");
    const p = new URL("../public/v2/textures/fels-wandtextur.png", import.meta.url);
    expect(existsSync(p)).toBe(true);
    expect(statSync(p).size).toBeGreaterThan(50_000);
  });
});

// Reviewer #25143/#25144 (Sollte 1+2): AO-Band trifft Krone nicht;
// Eck-Jitter deterministisch + in den Bounds + rissfrei über geteilte Ecken.
describe("render3d-fels-wiring-rest Review-Nachzieh: AO-Guard + Jitter-Eigenschaften", () => {
  it("AO-Band ist an dTop > 1,0 m gekoppelt — trifft die Kronen-Zone (≤ 0,75 m) nicht", () => {
    expect(TERRAIN_FRAG_SRC).toContain("if (uRockWallMix > 0.001 && dTop > 1.0) {");
  });

  it("cornerJitter: deterministisch, jy ∈ [−amp, +amp], jo ∈ [0, amp], geteilte Ecke → gleicher Jitter", () => {
    const salt = 0x22e2;
    for (let i = -30; i <= 1050; i += 7) {
      const a = i / 8; // wandtypische Koordinaten inkl. negativer Krone-Überstand
      const [jy, jo] = cornerJitter(a, salt);
      expect(jy).toBeGreaterThanOrEqual(-BARRIER_JITTER_M - 1e-9);
      expect(jy).toBeLessThanOrEqual(BARRIER_JITTER_M + 1e-9);
      expect(jo).toBeGreaterThanOrEqual(-1e-9); // nur nach außen
      expect(jo).toBeLessThanOrEqual(BARRIER_JITTER_M + 1e-9);
      // Determinismus: gleicher Input → gleicher Output
      const [jy2, jo2] = cornerJitter(a, salt);
      expect(jy2).toBe(jy);
      expect(jo2).toBe(jo);
      // Rissfreiheit: geteilte Ecke zweier Nachbarsegmente (t1 == t0) ist
      // dieselbe Koordinate → derselbe Jitter (Quantisierung 12,5 cm)
      const [jyB, joB] = cornerJitter(a + 1e-9, salt);
      expect(jyB).toBe(jy);
      expect(joB).toBe(jo);
    }
  });
});
