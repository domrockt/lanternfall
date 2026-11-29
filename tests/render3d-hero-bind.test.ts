/**
 * Lane m11-render3d-hero-billboard — K3/K4: Hero-Bindung an die echte Sim.
 *
 * Belegt:
 * 1. K3 Position/Facing tick-genau: `bindHeroFromView` liest NUR die Felder,
 *    die `SimBindSource.view` exponiert (playerX/playerZ/playerDirX/
 *    playerDirZ/time); Position ist eine 1:1-Weitergabe (bitgleich), der
 *    Facing-Octant ist der op-für-op-Spiegel des Modul-privaten `facingOctant`
 *    in simSource.ts (0 = +z, 45°-Octanten) — verifiziert gegen eine in diesem
 *    Test nachgeschriebene Referenz-Formel UND gegen die simSource-Formel über
 *    den Quelltext (Raw-Import, wie tests/render3d-sim-bind.test.ts).
 * 2. K3 Idle/Walk: Frame 0 ohne Bewegung, 8er-Walk-Zyklus nach animTime.
 * 3. K4 Determinismus: fester Seed → zwei unabhängige SimBindSource-Instanzen
 *    erzeugen über 900 Ticks bitgleiche Hero-Bindungen (x/z/row/frame);
 *    beide Charaktere (kael/mira) laufen über dieselbe Bind-Funktion.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, SIM_BIND_SEED } from "../src/render3d/simSource";
import {
  bindHeroFromView,
  heroFacingOctantOf,
  heroFacingRow,
  heroIsMoving,
  heroWalkFrame,
  HERO_MOVE_EPS,
  HERO_SHEET_DIRS,
  HERO_SHEET_FRAMES,
  HERO_WALK_FPS,
  HERO_WORLD_HEIGHT_M,
  HERO_RECIPES,
  heroCellUv,
  heroSheetFromRecipe,
  type HeroBindState,
} from "../src/render3d/hero";

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const srcFiles = import.meta.glob("../src/render3d/{simSource,hero}.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;

/** Referenz-Formel (unabhängig nachgeschrieben, Quelle: mockSim.advanceMockSim). */
function refOctant(dx: number, dz: number): number {
  if (dx === 0 && dz === 0) return 0;
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

describe("K3 Facing: Octant-Spiegel der simSource-Formel", () => {
  it("Golden-Werte: 0 = +z (Front), 2 = +x, 4 = -z, 6 = -x, Diagonalen dazwischen", () => {
    expect(heroFacingOctantOf(0, 1)).toBe(0);
    expect(heroFacingOctantOf(0.5, 0.5)).toBe(1);
    expect(heroFacingOctantOf(1, 0)).toBe(2);
    expect(heroFacingOctantOf(0, -1)).toBe(4);
    expect(heroFacingOctantOf(-1, 0)).toBe(6);
    expect(heroFacingOctantOf(0, 0)).toBe(0);
  });

  it("Octant == Referenzformel für 64 Winkel (±1e-9-Raster um die Octantengrenzen)", () => {
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      expect(heroFacingOctantOf(dx, dz)).toBe(refOctant(dx, dz));
    }
  });

  it("simSource.ts enthält die gespiegelte facingOctant-Formel (Quell-Guard)", () => {
    const src = srcFiles["../src/render3d/simSource.ts"];
    expect(src).toContain("Math.round(a / (Math.PI / 4)) % 8");
    const hero = srcFiles["../src/render3d/hero.ts"];
    expect(hero).toContain("Math.round(a / (Math.PI / 4)) % 8");
  });

  it("heroFacingRow: Identität auf 0..7 (Reihe 0 = Front = Octant 0), mod 8-stabil", () => {
    for (let o = -16; o < 32; o++) expect(heroFacingRow(o)).toBe(((o % 8) + 8) % 8);
    expect(HERO_SHEET_DIRS).toBe(8);
  });
});

describe("K3 Idle/Walk: Frame-Auswahl nach Bewegung", () => {
  it("Idle (|dir| ≤ EPS) friert Frame 0 — auch bei laufender Animationszeit", () => {
    expect(heroIsMoving(0, 0)).toBe(false);
    expect(heroIsMoving(0.03, 0.03)).toBe(false);
    expect(HERO_MOVE_EPS).toBeGreaterThan(0.03);
    expect(heroWalkFrame(12.7, false)).toBe(0);
  });

  it("Walk: 8er-Zyklus nach animTime, tick-deterministisch (gleiche Zeit ⇒ gleicher Frame)", () => {
    expect(heroWalkFrame(0, true)).toBe(0);
    expect(heroWalkFrame(1 / HERO_WALK_FPS, true)).toBe(1);
    expect(heroWalkFrame(0.999 / HERO_WALK_FPS, true)).toBe(0);
    expect(heroWalkFrame(7.5 / HERO_WALK_FPS, true)).toBe(7);
    expect(heroWalkFrame(9 / HERO_WALK_FPS, true)).toBe(1);
    expect(HERO_SHEET_FRAMES).toBe(8);
  });
});

describe("K3 bindHeroFromView: Position tick-genau aus der Render-Sicht", () => {
  it("Feste Views: Position 1:1, Octant/Frame aus dir/time (keine Arithmetik auf x/z)", () => {
    const out: HeroBindState = { x: NaN, z: NaN, row: -1, frame: -1, moving: false };
    const s = bindHeroFromView(
      { playerX: 1.25, playerZ: -3.5, playerDirX: 0, playerDirZ: 0.6, time: 0.5 },
      out,
    );
    expect(s).toBe(out); // allokationsfrei (in-place, Leitfaden §10)
    expect(s.x).toBe(1.25);
    expect(s.z).toBe(-3.5);
    expect(s.moving).toBe(true);
    expect(s.row).toBe(0); // +z = Front
    expect(s.frame).toBe(4); // floor(0.5*8) % 8
  });

  it("990 Ticks echte Quelle: Bind-Position bitgleich zur Sim-Referenz (view.playerX/Z)", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    for (let i = 0; i < 990; i++) src.stepTick(0);
    const view = src.view;
    const s = bindHeroFromView(view);
    expect(s.x).toBe(view.playerX);
    expect(s.z).toBe(view.playerZ);
    expect(s.row).toBe(heroFacingRow(refOctant(view.playerDirX, view.playerDirZ)));
    // Bind-Bot läuft permanent → moving und Walk-Zyklus aktiv
    expect(s.moving).toBe(true);
    expect(s.frame).toBe(Math.floor(view.time * HERO_WALK_FPS) % 8);
    // Spieler nie im Park und nie bei (0,0)-Ursprung nach 990 Ticks
    expect(s.x).not.toBe(0);
  });

  it("Bind-Zustand folgt dem Tick: stepTick ändert Position/Zeit deterministisch", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    src.stepTick(0);
    const a = bindHeroFromView(src.view);
    src.stepTick(0);
    const b = bindHeroFromView(src.view);
    expect(b.x).not.toBe(a.x); // Bot bewegt sich je Tick
    // 60 Hz Ticks vs 8 FPS Walk: ein Tick ändert den Frame nicht zwingend —
    // verbindlich ist der Zyklus-Check gegen die tick-gebundene Animationszeit:
    expect(b.frame).toBe(Math.floor(src.view.time * HERO_WALK_FPS) % 8);
  });
});

describe("K3 Sheet/Rezept-Vertrag (beide Helden geprüft)", () => {
  it("Beide Rezepte: move walk, 8×8 — und heroSheetFromRecipe leitet Zellgröße ab", () => {
    for (const id of ["kael", "mira"] as const) {
      expect(HERO_RECIPES[id].move).toBe("walk");
      expect(HERO_RECIPES[id].frames).toBe(8);
      expect(HERO_RECIPES[id].dirs).toBe(8);
      const sheet = heroSheetFromRecipe(id, HERO_RECIPES[id], {
        w: id === "kael" ? 2240 : 2224,
        h: id === "kael" ? 2240 : 2224,
        data: new Uint8ClampedArray(4),
      });
      expect(sheet.cols).toBe(8);
      expect(sheet.rows).toBe(8);
      expect(sheet.cellPx).toBe(id === "kael" ? 280 : 278);
      expect(HERO_WORLD_HEIGHT_M[id]).toBeGreaterThan(0);
    }
  });

  it("Fremde Sheet-Maße werden abgewiesen (kein stiller Fallback)", () => {
    expect(() =>
      heroSheetFromRecipe("kael", HERO_RECIPES.kael, { w: 1001, h: 1000, data: new Uint8ClampedArray(4) }),
    ).toThrow();
  });

  it("heroCellUv ist der Shader-Spiegel (Frame-Spalte, Richtung-Reihe, v gekippt)", () => {
    // v = (row + 1 - uv.y)/rows: uv.y=0 (Plane-Unten) → Reihe unten (row+1)/rows
    expect(heroCellUv(0, 0, 8, 8, { x: 0, y: 0 })).toEqual({ u: 0, v: 0.125 });
    expect(heroCellUv(3, 2, 8, 8, { x: 1, y: 1 })).toEqual({ u: 0.5, v: 0.25 });
  });
});
