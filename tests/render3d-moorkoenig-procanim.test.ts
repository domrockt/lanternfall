/**
 * Tests: moor_queen Prop-Bindung + prozedurale Schweb-Animation
 * (Lane m11-render3d-moorkoenig-procanim-bind, bell_golem-Muster Vorgabe 16:35Z;
 * Präzedenz tests/render3d-bell-golem-procanim.test.ts).
 *
 * Gepinnt:
 * - Bindung: Prop-GLB-URL (Lane m11-assets-moorkoenig-prop-anim, Konzept bc29
 *   v1) + Boss-Höhe = Bestandsvertrag WORLD_HEIGHT_M.moor_queen = 2,5 m
 *   (Rezept advanced.height_m, Boss-Band Vorgabe 12:15Z 2,4–3,0 m).
 * - Determinismus: gleicher Sim-Tick ⇒ exakt gleiche Pose; keine Wanduhr.
 * - Keine Per-Frame-Allokation: moorQueenPose beschreibt ein vorab allokiertes
 *   Objekt (identische Referenz), Werte werden vollständig überschrieben.
 * - Schweb/gleit (KEIN Biped-Gang): würdevolle Latten — Hover-Periode >= 2 s
 *   (vs. bell_golem Stampfen 0,5 s), Kippen < 3°, Gleit-Yaw <= ~7°, alles
 *   Kosinus/Sinus aus dem Tick, Ruhelage bei t=0.
 * - türkis GLOW (adRestpunkt der Asset-Lane): SSOT-Farbe 0x59ffe6, 3 Spots
 *   (Krone/Brust/Sockel), Puls-Band, Basis-Opazität.
 * - Spawn-Intro intakt (Präzedenz m11-render3d-boss-spawn-intro): die Bestands-
 *   Kurven bossSpawnRise/bossSpawnAlpha werden nur gelesen — Start, Overshoot,
 *   exaktes Ende, t045-Moment (0,45 s = 27 Ticks).
 * - v1-Sprite-Fallback: fehlendes GLB ⇒ Quelle "v1-sprite" (Bestandsvertrag).
 */
import { describe, expect, it } from "vitest";
import {
  BOSS_SPAWN_ALPHA_START,
  BOSS_SPAWN_INTRO_TICKS,
  BOSS_SPAWN_RISE_START,
  MOOR_QUEEN_DRIFT_M,
  MOOR_QUEEN_DRIFT_TICKS,
  MOOR_QUEEN_GLOW_BASE,
  MOOR_QUEEN_GLOW_COLOR,
  MOOR_QUEEN_GLOW_PULSE,
  MOOR_QUEEN_GLOW_SPOTS,
  MOOR_QUEEN_GLOW_TICKS,
  MOOR_QUEEN_HOVER_M,
  MOOR_QUEEN_HOVER_TICKS,
  MOOR_QUEEN_PROP_HEIGHT_M,
  MOOR_QUEEN_PROP_URL,
  MOOR_QUEEN_SWAY_RAD,
  MOOR_QUEEN_SWAY_TICKS,
  MOOR_QUEEN_YAW_RAD,
  MOOR_QUEEN_YAW_TICKS,
  WORLD_HEIGHT_M,
  bossSpawnAlpha,
  bossSpawnRise,
  moorQueenPose,
  moorQueenRenderSource,
} from "../src/render3d/bosses";

describe("moor_queen Bindung: Prop-GLB + Boss-Höhe (Bestandsvertrag)", () => {
  it("Prop-URL zeigt auf die Asset-Lane-Deliverables (Konzept bc29 v1)", () => {
    expect(MOOR_QUEEN_PROP_URL).toBe("/v2/enemies/moor-queen/model.glb");
  });

  it("Boss-Höhe = WORLD_HEIGHT_M.moor_queen = 2,5 m (advanced.height_m, Band 2,4–3,0)", () => {
    expect(MOOR_QUEEN_PROP_HEIGHT_M).toBe(WORLD_HEIGHT_M.moor_queen);
    expect(MOOR_QUEEN_PROP_HEIGHT_M).toBe(2.5);
    expect(MOOR_QUEEN_PROP_HEIGHT_M).toBeGreaterThanOrEqual(2.4);
    expect(MOOR_QUEEN_PROP_HEIGHT_M).toBeLessThanOrEqual(3.0);
  });
});

describe("moorQueenPose: Determinismus (gleicher Tick ⇒ gleiche Pose)", () => {
  it("zwei Aufrufe mit gleichem Tick liefern identische Werte", () => {
    const a = moorQueenPose(1234);
    const b = moorQueenPose(1234);
    expect(a.hoverM).toBe(b.hoverM);
    expect(a.swayRad).toBe(b.swayRad);
    expect(a.yawRad).toBe(b.yawRad);
    expect(a.glowPulse).toBe(b.glowPulse);
  });

  it("Periode: Pose bei t und t + LCM-Periode ist exakt gleich", () => {
    // 1440 = LCM(144, 240, 360, 96, 288) — alle fünf Zyklen gleichzeitig
    // geschlossen (Hover, Kippen, Gleiten, Glow, Drift).
    for (const t of [0, 7, 61, 333]) {
      const a = moorQueenPose(t);
      const b = moorQueenPose(t + 1440);
      expect(a.hoverM).toBeCloseTo(b.hoverM, 12);
      expect(a.swayRad).toBeCloseTo(b.swayRad, 12);
      expect(a.yawRad).toBeCloseTo(b.yawRad, 12);
      expect(a.driftM).toBeCloseTo(b.driftM, 12);
      expect(a.glowPulse).toBeCloseTo(b.glowPulse, 12);
    }
  });

  it("keine Wanduhr: Pose hängt NUR vom Tick ab (große Ticks bleiben stabil)", () => {
    const early = moorQueenPose(MOOR_QUEEN_HOVER_TICKS * 100 + 5);
    const late = moorQueenPose(MOOR_QUEEN_HOVER_TICKS * 100000 + 5);
    expect(late.swayRad).toBeCloseTo(early.swayRad, 10);
    expect(late.yawRad).toBeCloseTo(early.yawRad, 10);
    expect(late.hoverM).toBeCloseTo(early.hoverM, 10);
  });
});

describe("moorQueenPose: keine Per-Frame-Allokation", () => {
  it("returned dasselbe vorab allokierte Objekt (Scratch-Vertrag)", () => {
    const a = moorQueenPose(0);
    const b = moorQueenPose(1000);
    expect(b).toBe(a);
  });

  it("alle Felder werden je Aufruf überschrieben (keine Stale-Werte)", () => {
    const tHoverMax = MOOR_QUEEN_HOVER_TICKS / 2; // hover max (72), sway/yaw aktiv
    const a = moorQueenPose(tHoverMax);
    expect(a.hoverM).toBeCloseTo(MOOR_QUEEN_HOVER_M, 12);
    expect(a.swayRad).not.toBe(0);
    expect(a.yawRad).not.toBe(0);
    const rest = moorQueenPose(720); // LCM aller Perioden: alles exakt zurück
    expect(rest.swayRad).toBeCloseTo(0, 12);
    expect(rest.yawRad).toBeCloseTo(0, 12);
    expect(rest.hoverM).toBeCloseTo(0, 12);
  });
});

describe("moorQueenPose: Schweb/gleit — würdevoll, KEIN Biped-Gang", () => {
  it("t=0: Ruhelage — kein Lift, kein Kippen, kein Yaw, keine Drift, Glow auf Basis", () => {
    const p = moorQueenPose(0);
    expect(p.hoverM).toBe(0);
    expect(p.swayRad).toBe(0);
    expect(p.yawRad).toBe(0);
    expect(p.driftM).toBe(0);
    expect(p.glowPulse).toBeCloseTo(MOOR_QUEEN_GLOW_BASE, 12);
  });

  it("Hover-Lift ist LESBAR: 0,15 m = 6 % der Körperhöhe (AD-Band 5–8 %, Runde 1)", () => {
    // AD-Runde 1: 0,0625 m (2,5 %) lasen als „kein Hub" — Band 5–8 % von 2,5 m;
    // SSOT mit dem Atlas-Bake (sheet.json bobAmplitudeM 0,15).
    expect(MOOR_QUEEN_HOVER_M).toBe(0.15);
    expect(MOOR_QUEEN_HOVER_M / MOOR_QUEEN_PROP_HEIGHT_M).toBeGreaterThanOrEqual(0.05);
    expect(MOOR_QUEEN_HOVER_M / MOOR_QUEEN_PROP_HEIGHT_M).toBeLessThanOrEqual(0.08);
  });

  it("Hover-Periode ist WÜRDEVOLL langsam (>= 2 s @60 Hz — kein Stampfen wie bell_golem)", () => {
    // Biped-/Stomp-Zyklen liegen bei ~30 Ticks (0,5 s); Schweb liegt darüber.
    expect(MOOR_QUEEN_HOVER_TICKS).toBeGreaterThanOrEqual(120);
    expect(MOOR_QUEEN_HOVER_TICKS).toBe(144);
  });

  it("Hover-Lift bleibt im Band [0, MOOR_QUEEN_HOVER_M], exakte Rückkehr", () => {
    let maxLift = 0;
    for (let t = 0; t < MOOR_QUEEN_HOVER_TICKS; t++) {
      const p = moorQueenPose(t);
      expect(p.hoverM).toBeGreaterThanOrEqual(0);
      expect(p.hoverM).toBeLessThanOrEqual(MOOR_QUEEN_HOVER_M + 1e-12);
      maxLift = Math.max(maxLift, p.hoverM);
    }
    expect(maxLift).toBeCloseTo(MOOR_QUEEN_HOVER_M, 12);
    expect(moorQueenPose(0).hoverM).toBe(0);
    expect(moorQueenPose(MOOR_QUEEN_HOVER_TICKS).hoverM).toBe(0);
  });

  it("Kippen bleibt sanft (< 3°), Periode 240 Ticks (4 s)", () => {
    expect(MOOR_QUEEN_SWAY_TICKS).toBe(240);
    expect(MOOR_QUEEN_SWAY_RAD).toBeLessThan((3 * Math.PI) / 180);
    const p1 = moorQueenPose(MOOR_QUEEN_SWAY_TICKS / 4);
    expect(p1.swayRad).toBeCloseTo(MOOR_QUEEN_SWAY_RAD, 12);
    const p3 = moorQueenPose((3 * MOOR_QUEEN_SWAY_TICKS) / 4);
    expect(p3.swayRad).toBeCloseTo(-MOOR_QUEEN_SWAY_RAD, 12);
  });

  it("Gleit-Yaw um die Hochachse: Band <= ~7°, Periode 360 Ticks (6 s)", () => {
    expect(MOOR_QUEEN_YAW_TICKS).toBe(360);
    expect(MOOR_QUEEN_YAW_RAD).toBeLessThanOrEqual(0.13);
    const p1 = moorQueenPose(MOOR_QUEEN_YAW_TICKS / 4);
    expect(p1.yawRad).toBeCloseTo(MOOR_QUEEN_YAW_RAD, 12);
  });

  it("Seitliche Gleit-Drift: Band ±0,12 m (~5 % Körperhöhe), Periode 288 Ticks, deterministisch", () => {
    // AD-Runde 1: „keine Drift lesbar" — Drift am Körper-Pivot, Sim-Bindung
    // (pivot.position) unangetastet, Kontaktschatten bleibt am Boden-Punkt.
    expect(MOOR_QUEEN_DRIFT_TICKS).toBe(288);
    expect(MOOR_QUEEN_DRIFT_M / MOOR_QUEEN_PROP_HEIGHT_M).toBeGreaterThanOrEqual(0.04);
    expect(MOOR_QUEEN_DRIFT_M / MOOR_QUEEN_PROP_HEIGHT_M).toBeLessThanOrEqual(0.06);
    const p1 = moorQueenPose(MOOR_QUEEN_DRIFT_TICKS / 4);
    expect(p1.driftM).toBeCloseTo(MOOR_QUEEN_DRIFT_M, 12);
    const p3 = moorQueenPose((3 * MOOR_QUEEN_DRIFT_TICKS) / 4);
    expect(p3.driftM).toBeCloseTo(-MOOR_QUEEN_DRIFT_M, 12);
    for (let t = 0; t < MOOR_QUEEN_DRIFT_TICKS; t++) {
      const d = moorQueenPose(t).driftM;
      expect(Math.abs(d)).toBeLessThanOrEqual(MOOR_QUEEN_DRIFT_M + 1e-12);
    }
  });
});

describe("türkis GLOW (adRestpunkt der Asset-Lane, SSOT 0x59ffe6)", () => {
  it("Farbe = SSOT aus Konzept-Rezept pin_colors / props.ts", () => {
    expect(MOOR_QUEEN_GLOW_COLOR).toBe(0x59ffe6);
  });

  it("3 Spots (Krone/Brust/Sockel), Höhen-Frac geordnet und im (0,1)-Band", () => {
    expect(MOOR_QUEEN_GLOW_SPOTS.length).toBe(3);
    const [crown, chest, base] = MOOR_QUEEN_GLOW_SPOTS;
    expect(crown.frac).toBeGreaterThan(chest.frac);
    expect(chest.frac).toBeGreaterThan(base.frac);
    for (const s of MOOR_QUEEN_GLOW_SPOTS) {
      expect(s.frac).toBeGreaterThan(0);
      expect(s.frac).toBeLessThan(1);
      expect(s.scaleFrac).toBeLessThan(0.3); // Akzent, kein Scheinwerfer
    }
    expect(crown.frac).toBe(0.96);
    expect(chest.frac).toBe(0.72);
    expect(base.frac).toBe(0.08);
  });

  it("Glow-Puls atmet ruhig im Band [BASE-PULSE, BASE+PULSE], Periode 96 Ticks", () => {
    expect(MOOR_QUEEN_GLOW_TICKS).toBe(96);
    expect(MOOR_QUEEN_GLOW_BASE).toBeGreaterThan(0);
    for (let t = 0; t < MOOR_QUEEN_GLOW_TICKS; t++) {
      const p = moorQueenPose(t);
      expect(p.glowPulse).toBeGreaterThanOrEqual(MOOR_QUEEN_GLOW_BASE - MOOR_QUEEN_GLOW_PULSE - 1e-12);
      expect(p.glowPulse).toBeLessThanOrEqual(MOOR_QUEEN_GLOW_BASE + MOOR_QUEEN_GLOW_PULSE + 1e-12);
    }
    expect(moorQueenPose(MOOR_QUEEN_GLOW_TICKS / 4).glowPulse).toBeCloseTo(MOOR_QUEEN_GLOW_BASE + MOOR_QUEEN_GLOW_PULSE, 12);
  });
});

describe("Spawn-Intro intakt (Präzedenz m11-render3d-boss-spawn-intro, Bestandskurven)", () => {
  it("Rise: startet sichtbar (0,35), overshootet weich, endet exakt bei 1", () => {
    expect(bossSpawnRise(0)).toBe(BOSS_SPAWN_RISE_START);
    expect(bossSpawnRise(BOSS_SPAWN_INTRO_TICKS)).toBe(1);
    expect(bossSpawnRise(BOSS_SPAWN_INTRO_TICKS + 100)).toBe(1);
    const mid = bossSpawnRise(BOSS_SPAWN_INTRO_TICKS / 2);
    expect(mid).toBeGreaterThan(BOSS_SPAWN_RISE_START);
    expect(mid).toBeLessThan(1.1); // easeOutBack-Schwung bleibt klein
  });

  it("Alpha: startet bei 0,15, endet exakt bei 1", () => {
    expect(bossSpawnAlpha(0)).toBe(BOSS_SPAWN_ALPHA_START);
    expect(bossSpawnAlpha(BOSS_SPAWN_INTRO_TICKS)).toBe(1);
    expect(bossSpawnAlpha(BOSS_SPAWN_INTRO_TICKS + 100)).toBe(1);
  });

  it("t045-Moment (0,45 s = 27 Ticks): Boss als Gestalt im Aufbau — wie der Präzedenz-Shot", () => {
    const t045 = 27;
    expect(bossSpawnRise(t045)).toBeGreaterThan(1); // Overshoot-Phase
    expect(bossSpawnAlpha(t045)).toBeGreaterThan(BOSS_SPAWN_ALPHA_START);
    expect(bossSpawnAlpha(t045)).toBeLessThan(1);
  });
});

describe("moorQueenRenderSource: v1-Sprite-Fallback (Bestandsvertrag)", () => {
  it("GLB geladen ⇒ prop, GLB fehlgeschlagen ⇒ v1-sprite", () => {
    expect(moorQueenRenderSource(true)).toBe("prop");
    expect(moorQueenRenderSource(false)).toBe("v1-sprite");
  });
});
