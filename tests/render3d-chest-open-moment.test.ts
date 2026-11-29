/**
 * Lane m11-render3d-chest-open-moment (K2–K4): Öffnungs-Moment der
 * Truhe-Bühne (src/render3d/chest.ts) — CHEST_OPEN-Ramp mit der Bühne
 * gekoppelt (Glow/Emissive-Kurve über die Öffnungsdauer) + kurzer
 * Scale-/Glanz-Akzent am Öffnungs-Punkt.
 *
 * Pins (Abnahme):
 * 1. Ramp-Phase deterministisch — Kurve nur aus der Sim-SSOT (ageMs), Anstieg
 *    bis Burst-Peak, quadratisches Ausklingen bis TTL, kein harter Schnitt.
 * 2. Akzent nur während Öffnung — Pop/Glanz außerhalb des Öffnungsfensters 0.
 * 3. Near-White-Band — Glow-Treiber über die ganze Dauer ≤ 1.0.
 * 4. SSOT-Kopplung — Bühnen-Zustandsmaschine bleibt tick-genau bitgleich
 *    (Despawn bei TTL) und liefert je Tick dieselbe Ramp-Phase.
 *
 * three-frei (nur die reinen Funktionen + ChestStageLogic).
 */
import { describe, expect, it } from "vitest";
import {
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  CHEST_OPENING_TTL_MS,
  chestGlowPhase,
} from "../src/sim/systems-chest";
import {
  CHEST_OPEN_ACCENT,
  ChestStageLogic,
  chestOpenGlow,
  chestOpenPop,
  chestOpenRamp,
  chestOpenShine,
} from "../src/render3d/chest";
import { SIM_TICK_STEP } from "../src/sim/clock";

const DT_MS = SIM_TICK_STEP * 1000; // 16.666… ms je festem Tick

describe("render3d-chest-open-moment: Ramp-Phase deterministisch (Pin 1)", () => {
  it("Kurve ist eine reine Funktion von ageMs (deterministisch an Sim-Tick)", () => {
    for (let age = 0; age <= CHEST_OPENING_TTL_MS + DT_MS; age += DT_MS) {
      const a = chestOpenRamp(age);
      const b = chestOpenRamp(age);
      expect(a).toBe(b); // derselbe Tick → derselbe Wert, kein RNG/Wallclock
    }
  });

  it("Anstieg mit der SSOT-Glow-Phase bis zum Burst-Peak", () => {
    let prev = -1;
    for (let age = 0; age <= CHEST_OPEN_BURST_MS; age += DT_MS) {
      const v = chestOpenRamp(age);
      expect(v).toBeGreaterThanOrEqual(prev); // monotoner Anstieg
      expect(v).toBeCloseTo(chestGlowPhase(age), 12); // SSOT-Hebel
      prev = v;
    }
    expect(prev).toBeCloseTo(1, 12); // Peak 1 beim Burst (Loot-Moment)
  });

  it("quadratisches Ausklingen bis TTL — kein harter Schnitt (K1-Befund)", () => {
    expect(chestOpenRamp(-1)).toBe(0); // ohne Öffnung
    expect(chestOpenRamp(CHEST_OPENING_TTL_MS)).toBe(0); // am Despawn 0
    expect(chestOpenRamp(CHEST_OPENING_TTL_MS + 500)).toBe(0);
    const early = chestOpenRamp(CHEST_OPEN_BURST_MS + 100);
    const late = chestOpenRamp(CHEST_OPENING_TTL_MS - DT_MS);
    expect(late).toBeGreaterThan(0); // weiches Ende, kein Sprung auf 0
    expect(late).toBeLessThan(early); // Decay-Trend sichtbar
  });

  it("Glow-Treiber deterministisch: Ramp × Puls + Glanz, gleiche Eingabe → gleicher Wert", () => {
    for (let tick = 0; tick < 8; tick++) {
      const age = Math.round((CHEST_OPEN_LID_MS + 40) / DT_MS) * DT_MS;
      const t = tick * SIM_TICK_STEP;
      const a = chestOpenGlow(age, chestGlowPhase(age), t, 0.618);
      const b = chestOpenGlow(age, chestGlowPhase(age), t, 0.618);
      expect(a).toBe(b);
      expect(a).toBeGreaterThan(0);
    }
  });
});

describe("render3d-chest-open-moment: Akzent nur während Öffnung (Pin 2)", () => {
  it("Scale-Pop: Peak genau beim Deckel-Moment, außerhalb des Fensters 0", () => {
    expect(chestOpenPop(-1)).toBe(0); // nicht geöffnet
    expect(chestOpenPop(0)).toBe(0); // Start der Öffnung
    expect(chestOpenPop(CHEST_OPEN_LID_MS)).toBeCloseTo(1, 12); // Peak = Deckel
    expect(chestOpenPop(CHEST_OPEN_LID_MS * 2)).toBe(0); // Fenster zu
    expect(chestOpenPop(CHEST_OPEN_LID_MS * 2 + DT_MS)).toBe(0);
    expect(chestOpenPop(CHEST_OPENING_TTL_MS)).toBe(0); // lange zu
    // Kurze Dauer: Fenster = 2·LID (560 ms) ≪ TTL 1600 ms.
    expect(CHEST_OPEN_LID_MS * 2).toBeLessThan(CHEST_OPENING_TTL_MS / 2);
  });

  it("Glanz-Blitz: nur im Fenster [LID, LID + shineMs], Amplitude ≤ shinePeak", () => {
    const { shineMs, shinePeak } = CHEST_OPEN_ACCENT;
    expect(chestOpenShine(CHEST_OPEN_LID_MS - DT_MS)).toBe(0); // vor dem Deckel
    expect(chestOpenShine(CHEST_OPEN_LID_MS)).toBe(0); // Blitz startet
    const peak = chestOpenShine(CHEST_OPEN_LID_MS + shineMs / 2);
    expect(peak).toBeCloseTo(shinePeak, 12);
    expect(chestOpenShine(CHEST_OPEN_LID_MS + shineMs)).toBe(0); // Blitz zu
    expect(shinePeak).toBeLessThanOrEqual(1); // Near-White-Band
  });

  it("Glow-Treiber außerhalb der Öffnung 0 (kein Akzent auf geschlossener Truhe)", () => {
    expect(chestOpenGlow(-1, 0, 0, 0)).toBe(0);
    expect(chestOpenGlow(CHEST_OPENING_TTL_MS, 1, 0, 0)).toBe(0);
    expect(chestOpenGlow(CHEST_OPENING_TTL_MS + DT_MS, 1, 1, 0)).toBe(0);
  });
});

describe("render3d-chest-open-moment: Near-White-Band (Pin 3)", () => {
  it("Glow-Treiber ≤ 1.0 über die ganze Öffnungsdauer und alle Tick-Phasen", () => {
    let max = 0;
    for (let tick = 0; tick < 128; tick++) {
      const t = tick * SIM_TICK_STEP;
      for (let age = 0; age < CHEST_OPENING_TTL_MS; age += DT_MS) {
        max = Math.max(max, chestOpenGlow(age, chestGlowPhase(age), t, (age % 3) * 0.618));
      }
    }
    expect(max).toBeLessThanOrEqual(1.0);
    expect(max).toBeGreaterThan(0.9); // der Moment zündet trotzdem voll
  });
});

describe("render3d-chest-open-moment: SSOT-Kopplung der Bühne (Pin 4)", () => {
  it("Bühne bleibt tick-genau bitgleich (Despawn bei TTL) und Ramp je Tick = Kurve(ageMs)", () => {
    const logic = new ChestStageLogic();
    expect(logic.spawn(2, 3)).toBe(0);
    expect(logic.open()).toBe(0);
    let despawnAge = -1;
    for (let tick = 1; tick <= Math.ceil(CHEST_OPENING_TTL_MS / DT_MS) + 2; tick++) {
      logic.step(DT_MS);
      const s = logic.slotState(0)!;
      if (!s.active) {
        despawnAge = tick;
        break;
      }
      // Sichtzustand = SSOT: Alter und Glow-Phase exakt aus der Sim.
      expect(s.ageMs).toBeCloseTo(tick * DT_MS, 9);
      expect(s.glowPhase).toBe(chestGlowPhase(s.ageMs));
      // Ramp-Phase des Öffnungs-Moments = Kurve über die Öffnungsdauer.
      expect(chestOpenRamp(s.ageMs)).toBeCloseTo(chestOpenRamp(tick * DT_MS), 12);
    }
    // Despawn bei TTL (Tick 96: ageMs erreicht exakt 1600 ms), danach geparkt.
    expect(despawnAge).toBe(Math.round(CHEST_OPENING_TTL_MS / DT_MS));
    expect(logic.metrics.despawned).toBe(1);
    expect(logic.liveCount()).toBe(0);
  });
});
