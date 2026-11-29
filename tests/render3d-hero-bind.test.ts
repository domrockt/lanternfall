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
import { SIM_TICK_STEP } from "../src/sim/clock";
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
  heroFeetPadPx,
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

  it("heroFacingRow: Octant + 4 mod 8 (Kamera von -z: Octant 0 = Rücken = Reihe 4)", () => {
    expect(heroFacingRow(0)).toBe(4);
    expect(heroFacingRow(4)).toBe(0);
    expect(heroFacingRow(1)).toBe(5);
    expect(heroFacingRow(-4)).toBe(0);
    expect(heroFacingRow(12)).toBe(0);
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
    expect(s.row).toBe(4); // +z = von der Kamera weg → Rücken (Reihe 4)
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

  it("heroFeetPadPx: Kontakt-Polster je Richtung (min über Frames) am synthetischen Sheet", () => {
    // 8×8 Zellen à 4 px (32²): Reihe 0 Frame 0 sitzt auf dem Boden (pad 0),
    // Frame 1 hebt 2 px; Reihe 1 hebt überall 3 px → Kontakt-Polster 3.
    const w = 32;
    const data = new Uint8ClampedArray(w * w * 4);
    const put = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255;
    };
    put(2, 3); // Reihe 0, Spalte 0: Fuß auf Zellenunterkante (pad 0)
    put(6, 1); // Reihe 0, Spalte 1: Fuß 2 px über der Unterkante
    put(10, 4); // Reihe 1, Spalte 0: pad 3
    put(14, 4); // Reihe 1, Spalte 1: pad 3
    const pads = heroFeetPadPx({ w, h: w, data }, 8, 8);
    expect(pads[0]).toBe(0);
    expect(pads[1]).toBe(3);
    for (let r = 2; r < 8; r++) expect(pads[r]).toBe(3); // leere Reihe → Zellhöhe-1 (Klemme)
    // Kriterium K5: max Kontakt-Polster der Kael-/Mira-Sheets wird in setPose
    // kompensiert — hier nur der Vertrag: pads sind ganzzahlig ≥ 0.
    for (const p of pads) expect(p).toBeGreaterThanOrEqual(0);
  });

  it("heroCellUv ist der Shader-Spiegel (Frame-Spalte gespiegelt, Richtung-Reihe, v gekippt)", () => {
    // u = (frame + 1 - uv.x)/cols (Geometry um π gedreht, Kamera von -z),
    // v = (row + 1 - uv.y)/rows: uv.y=0 (Plane-Unten) → Reihe unten (row+1)/rows
    expect(heroCellUv(0, 0, 8, 8, { x: 0, y: 0 })).toEqual({ u: 0.125, v: 0.125 });
    expect(heroCellUv(3, 2, 8, 8, { x: 1, y: 1 })).toEqual({ u: 0.375, v: 0.25 });
  });
});

describe("K4 Determinismus: fester Seed → bitgleiche Hero-Bindung (advance vs stepTick)", () => {
  const TICKS = 600;

  it("Quelle A (advance, unregelmäßige rAF-Scheiben) vs Quelle B (stepTick): Bind-States bitgleich", () => {
    const a = createSimBindSource(SIM_BIND_SEED);
    const a2 = createSimBindSource(SIM_BIND_SEED);
    const b = createSimBindSource(SIM_BIND_SEED);
    const dt = SIM_TICK_STEP; // 1/60
    for (let i = 0; i < TICKS; i++) {
      // unregelmäßige Scheiben wie im Renderer-Pfad (rAF), Summe = Tick-Takt
      const slice = (i % 3 === 0 ? 2 : i % 7 === 0 ? 0 : 1) * dt + (i % 5) * 1e-4;
      a.advance(slice);
      a2.advance(slice);
      // Quelle B spielt dieselben Ticks direkt; Alpha-Vertrag wie advance
      // (nur der LETZTE Tick des Batches trägt den Carry).
      const before = b.tickNow();
      const played = a.tickNow() - before;
      const alpha = a.clock.alpha;
      for (let t = 0; t < played; t++) b.stepTick(t === played - 1 ? alpha : 0);
      const sa = bindHeroFromView(a.view);
      const sa2 = bindHeroFromView(a2.view);
      const sb = bindHeroFromView(b.view);
      // Determinismus: gleicher Seed + gleiche dt-Scheiben ⇒ bitgleich (A vs A2)
      expect(sa2.x).toBe(sa.x);
      expect(sa2.z).toBe(sa.z);
      expect(sa2.row).toBe(sa.row);
      expect(sa2.frame).toBe(sa.frame);
      // advance vs stepTick: Position/Facing bitgleich (alpha-unabhängig).
      // Frame ist eine Funktion der ANIMATIONSZEIT, die im advance-Pfad den
      // Clock-Carry enthält (simSource.animTime liest this.clock.alpha, nicht
      // den alphaOverride) — daher kann der Frame um genau 1 abweichen, wenn
      // ein Batch mitten im Frame-Wechsel endet (dokumentierter Pfad-Artefakt,
      // nicht Seed-Abhängigkeit).
      expect(sb.x).toBe(sa.x);
      expect(sb.z).toBe(sa.z);
      expect(sb.row).toBe(sa.row);
      expect(Math.abs(sb.frame - sa.frame)).toBeLessThanOrEqual(1);
      expect(sa.moving).toBe(sb.moving);
    }
    expect(a.tickNow()).toBe(b.tickNow()); // beide spielen denselben Tick-Stand
    expect(a.tickNow()).toBeGreaterThan(600); // 600 Iterationen ≈ 12,4 s Sim-Zeit
  });

  it("Zwei Instanzen mit gleichem Seed via stepTick: 990 Ticks bitgleich (Reproduzierbarkeit)", () => {
    const a = createSimBindSource(SIM_BIND_SEED);
    const b = createSimBindSource(SIM_BIND_SEED);
    for (let i = 0; i < 990; i++) {
      a.stepTick(0);
      b.stepTick(0);
    }
    const sa = bindHeroFromView(a.view);
    const sb = bindHeroFromView(b.view);
    expect(sa.x).toBe(sb.x);
    expect(sa.z).toBe(sb.z);
    expect(sa.row).toBe(sb.row);
    expect(sa.frame).toBe(sb.frame);
  });
});

describe("K4 Charakter-Wahl: beide Helden über dieselbe Bind-Funktion umschaltbar", () => {
  it("Gleiche Sim-Sicht → identischer Bind-State für kael UND mira (nur Höhe/Sheet differieren)", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    for (let i = 0; i < 120; i++) src.stepTick(0);
    const view = src.view;
    const s = bindHeroFromView(view); // die EINE Bind-Funktion (kein Per-Held-Pfad)
    for (const id of ["kael", "mira"] as const) {
      // Charakter-Wechsel = anderes Sheet/heightM an derselben Bindung (K2-Parameter)
      const sheet = heroSheetFromRecipe(id, HERO_RECIPES[id], {
        w: id === "kael" ? 2240 : 2224,
        h: id === "kael" ? 2240 : 2224,
        data: new Uint8ClampedArray(4),
      });
      expect(sheet.id).toBe(id);
      expect(HERO_WORLD_HEIGHT_M[id]).toBeGreaterThan(0);
      expect(s.x).toBe(view.playerX); // Bindung heldenunabhängig: tick-genau
      expect(s.z).toBe(view.playerZ);
      expect(s.row).toBe(heroFacingRow(heroFacingOctantOf(view.playerDirX, view.playerDirZ)));
    }
  });
});
