/**
 * K5 m11-render3d-chest-stage: Truhe-Bühne gegen die Sim-Referenz.
 *
 * Der Kern der Lane: die Öffnungs-Zustandsmaschine von src/render3d/chest.ts
 * (ChestStageLogic) konsumiert die Sim-SSOT `stepChestOpenings`
 * (src/sim/systems-chest.ts) — Spawn/Öffnen/Despawn sind deshalb tick-genau
 * bitgleich zu prüfen gegen eine Hand-Referenz der v1-Semantik
 * (ageMs += dtMs, Deckel bei >= CHEST_OPEN_LID_MS, Burst bei >=
 * CHEST_OPEN_BURST_MS, Ende bei >= CHEST_OPENING_TTL_MS, Konstanten aus der
 * 2D-Öffnungs-Sequenz src/logic/chest-reveal.ts, nur Konsum).
 *
 * three-frei (nur ChestStageLogic — der Bake-Teil braucht WebGL, node-Tests
 * laufen ohne).
 */
import { describe, expect, it } from "vitest";
import {
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  CHEST_OPENING_TTL_MS,
} from "../src/sim/systems-chest";
import {
  CHEST_STAGE_CAPACITY,
  ChestStageLogic,
  chestBakeWorldHeight,
  chestGlowBoost,
  chestPartEmissive,
  chestRecipe,
  chestRoleColorHex,
  type ChestStageEvent,
} from "../src/render3d/chest";
import { FX_CHEST_RAMP } from "../src/render3d/fx";
import { SIM_TICK_STEP } from "../src/sim/clock";

const DT_MS = SIM_TICK_STEP * 1000; // 16.666… ms je festem Tick

describe("render3d-chest-stage: Rezept-Konsum", () => {
  it("chest.json liefert die States closed/open mit Deckel-Rotation im open-State", () => {
    const r = chestRecipe();
    expect(r.id).toBe("chest");
    expect(r.states.closed.heightM).toBeGreaterThan(0);
    expect(r.states.open.heightM).toBeGreaterThanOrEqual(r.states.closed.heightM);
    // Deckel-Moment: open-State hat Parts mit rotDeg/pivotM, closed keine.
    expect(r.states.closed.parts.some((p) => p.rotDeg && p.pivotM)).toBe(false);
    const lid = r.states.open.parts.filter((p) => p.rotDeg && p.pivotM);
    expect(lid.length).toBeGreaterThanOrEqual(2); // Deckel + Krone, gleicher Pivot
    expect(lid[0].rotDeg![0]).toBeLessThan(0); // kippt nach hinten auf
  });

  it("Palettenrollen des Rezepts liegen in src/palette.ts (keine Fremdfarbe)", () => {
    const r = chestRecipe();
    const roles = [...r.states.closed.parts, ...r.states.open.parts].map((p) => p.colorRole.split(/[\s(]/)[0]);
    const hexes = roles.map((n) => chestRoleColorHex(n));
    expect(hexes.every((h) => Number.isFinite(h) && h > 0)).toBe(true);
    // Emissive-Vertrag: Schloss-Glow/Inneres/Strahl leuchten ungeschwächt.
    expect(chestPartEmissive("glow (Schluesselglow, emissive)")).toBe(true);
    expect(chestPartEmissive("lanternWhite (Lichtstrahl, emissive)")).toBe(true);
    expect(chestPartEmissive("emberBrown (Koerper)")).toBe(false);
  });

  it("Bake-Framing deckt beide States ab (Reihenfolge closed/open in der Atlas-Textur)", () => {
    const r = chestRecipe();
    expect(chestBakeWorldHeight(r)).toBeGreaterThanOrEqual(r.states.open.heightM);
  });
});

describe("render3d-chest-stage: Spawn/Öffnen/Despawn tick-genau bitgleich (K2/K4)", () => {
  /** Hand-Referenz der v1-Semantik (op-für-op zur SSOT, Konstanten nur Konsum). */
  interface Ref {
    ageMs: number;
    lidTick: number | null;
    burstTick: number | null;
    finishTick: number | null;
  }

  interface RunResult {
    lidTick: number;
    burstTick: number;
    finishTick: number;
    ageMsAtFinish: number;
  }

  /** Treibt die Bühne tick-weise; öffnet bei `openTick`, liefert Ereignis-Ticks. */
  function runStage(openTick: number, ticks: number): RunResult {
    const stage = new ChestStageLogic();
    const slot = stage.spawn(1.5, -2.25);
    expect(slot).toBe(0);
    let lidTick = -1;
    let burstTick = -1;
    let finishTick = -1;
    let ageMsAtFinish = -1;
    for (let t = 1; t <= ticks; t++) {
      if (t === openTick) expect(stage.open()).toBe(slot);
      const n = stage.step(DT_MS);
      const events: readonly ChestStageEvent[] = stage.events();
      for (let e = 0; e < n; e++) {
        const ev = events[e];
        expect(ev.slot).toBe(slot);
        if (ev.event === "lid" && lidTick < 0) lidTick = t;
        if (ev.event === "burst") burstTick = t;
        if (ev.event === "finish") {
          finishTick = t;
          ageMsAtFinish = ev.ageMs; // Stand VOR dem Despawn (SSOT-Summe)
        }
      }
    }
    return { lidTick, burstTick, finishTick, ageMsAtFinish };
  }

  /** Referenz: gleiche Ticks aus der v1-Semantik nachgerechnet. */
  function runReference(openTick: number, ticks: number): RunResult {
    const ref: Ref = { ageMs: 0, lidTick: null, burstTick: null, finishTick: null };
    for (let t = 1; t <= ticks; t++) {
      if (t >= openTick && ref.finishTick === null) {
        // v1: die Öffnung stirbt bei >= TTL (aus der Liste entfernt) — das
        // Alter wächst darüber nicht hinaus (wie die SSOT stepChestOpenings).
        ref.ageMs += DT_MS;
        if (ref.lidTick === null && ref.ageMs >= CHEST_OPEN_LID_MS) ref.lidTick = t;
        if (ref.burstTick === null && ref.ageMs >= CHEST_OPEN_BURST_MS) ref.burstTick = t;
        if (ref.finishTick === null && ref.ageMs >= CHEST_OPENING_TTL_MS) ref.finishTick = t;
      }
    }
    return {
      lidTick: ref.lidTick!,
      burstTick: ref.burstTick!,
      finishTick: ref.finishTick!,
      ageMsAtFinish: ref.ageMs,
    };
  }

  it("Deckel/Burst/TTL-Ticks bitgleich zur Hand-Referenz (open bei Tick 30)", () => {
    const stage = runStage(30, 200);
    const ref = runReference(30, 200);
    expect(stage.lidTick).toBe(ref.lidTick);
    expect(stage.burstTick).toBe(ref.burstTick);
    expect(stage.finishTick).toBe(ref.finishTick);
    // Bitgleich heißt auch: das SSOT-Alter ist exakt dieselbe Float-Summe.
    expect(stage.ageMsAtFinish).toBe(ref.ageMsAtFinish);
    expect(stage.lidTick).toBeGreaterThan(30); // Deckel NACH dem Öffnen
    expect(stage.finishTick).toBeGreaterThan(stage.burstTick!);
  });

  it("bitgleich für mehrere Öffnungs-Ticks (Scheduler-Unabhängigkeit)", () => {
    for (const openTick of [1, 7, 60, 119, 600]) {
      const stage = runStage(openTick, openTick + 130);
      const ref = runReference(openTick, openTick + 130);
      expect(stage.lidTick).toBe(ref.lidTick);
      expect(stage.burstTick).toBe(ref.burstTick);
      expect(stage.finishTick).toBe(ref.finishTick);
      expect(stage.ageMsAtFinish).toBe(ref.ageMsAtFinish);
    }
  });

  it("K4 Despawn: nach TTL aktiv=false, keine Leichen-Instanzen, Slot wiederverwendbar", () => {
    const stage = new ChestStageLogic();
    const slot = stage.spawn(0, 0);
    stage.open();
    for (let t = 0; t < 200; t++) stage.step(DT_MS);
    const s = stage.slotState(slot)!;
    expect(s.active).toBe(false); // geparkt (Skala 0 im Renderer)
    expect(s.ageMs).toBe(-1);
    expect(s.glowPhase).toBe(0);
    expect(stage.liveCount()).toBe(0);
    expect(stage.metrics.despawned).toBe(1);
    // Wiederbeschaffung auf demselben Slot (Pool-Verhalten, kein Wachstum).
    expect(stage.spawn(3, 4)).toBe(slot);
    expect(stage.liveCount()).toBe(1);
  });

  it("Kapazität: Spawns über CHEST_STAGE_CAPACITY werden abgewiesen (-1)", () => {
    const stage = new ChestStageLogic();
    for (let i = 0; i < CHEST_STAGE_CAPACITY; i++) expect(stage.spawn(i, i)).toBe(i);
    expect(stage.spawn(99, 99)).toBe(-1);
  });

  it("Determinismus: zwei Läufe mit gleicher Tick-Folge liefern identische Ereignislisten", () => {
    const drive = (): { ticks: number[]; events: string[] } => {
      const stage = new ChestStageLogic();
      const slot = stage.spawn(2, 3);
      const ticks: number[] = [];
      const events: string[] = [];
      for (let t = 1; t <= 150; t++) {
        if (t === 20) stage.open();
        const n = stage.step(DT_MS);
        const evs = stage.events();
        for (let e = 0; e < n; e++) {
          ticks.push(t);
          events.push(`${evs[e].event}#${evs[e].slot}`);
        }
      }
      void slot;
      return { ticks, events };
    };
    const a = drive();
    const b = drive();
    expect(a).toEqual(b);
  });

  it("K4 Pool-Churn: 50 Spawn/Öffnen/Despawn-Zyklen — keine Leichen, Slots wiederverwendet, bitgleich", () => {
    const CYCLES = 50;
    const OPEN_AT = 10; // Tick-Offset je Zyklus (Öffnung 10 Ticks nach Spawn)
    const CYCLE_TICKS = 130; // > TTL 96 Ticks: Zyklus endet immer mit Despawn

    /** Ein voller Churn-Lauf; liefere Ereignis-Ticks + Slot-Zustands-Timeline. */
    const drive = (): { ticks: number[]; events: string[]; states: string[] } => {
      const stage = new ChestStageLogic();
      const ticks: number[] = [];
      const events: string[] = [];
      const states: string[] = [];
      let spawned = 0;
      for (let t = 1; t <= CYCLES * CYCLE_TICKS; t++) {
        const cycle = Math.floor((t - 1) / CYCLE_TICKS);
        const local = ((t - 1) % CYCLE_TICKS) + 1;
        if (local === 1) {
          // Der vorige Zyklus hat despawnt → Spawn findet Slot 0 wieder frei
          // (Scan von vorn, Pool-Verhalten: konstante Instanzzahl).
          expect(stage.spawn(cycle, cycle * 0.5)).toBe(0);
        }
        if (local === OPEN_AT + 1) expect(stage.open()).toBe(0);
        const n = stage.step(DT_MS);
        const evs = stage.events();
        for (let e = 0; e < n; e++) {
          ticks.push(t);
          events.push(`${evs[e].event}#${evs[e].slot}`);
        }
        // Leichen-Guard: nach jedem Zyklus muss die Bühne leer sein.
        if (local === CYCLE_TICKS) {
          expect(stage.liveCount()).toBe(0);
          states.push(`${stage.metrics.spawned},${stage.metrics.opened},${stage.metrics.despawned}`);
        }
      }
      return { ticks, events, states };
    };

    const a = drive();
    const b = drive();
    expect(a).toEqual(b); // bitgleich bei fixer Tick-Folge
    expect(a.states[CYCLES - 1]).toBe(`${CYCLES},${CYCLES},${CYCLES}`);
    // Jeder Zyklus: lid/burst/finish an denselben Ticks (Relativ-Raster).
    expect(a.ticks.length).toBe(CYCLES * 3);
    expect(a.events.filter((e) => e.startsWith("finish")).length).toBe(CYCLES);
  });
});

describe("render3d-chest-stage: Glow-Hebel (FX_CHEST_RAMP-Konsum)", () => {
  it("Ramp steigt monoton mit der Phase, bleibt in [floor, floor+span], deterministisch", () => {
    // Monotonie in der Phase (feste Zeit → fester Puls-Faktor).
    let prev = -Infinity;
    for (let p = 0; p <= 10; p++) {
      const v = chestGlowBoost(p / 10, 3.3, 1.1);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    // Bereich: Ramp ohne Puls ist [floor, floor+span]; der Puls moduliert
    // innerhalb [1-pulseDepth, 1] — bei Phase 1 und Puls-Peak daher ≈ 1.
    expect(chestGlowBoost(0, 0, 0)).toBeCloseTo(0.35 * 0.85, 12); // floor · Puls(0)
    expect(chestGlowBoost(1, Math.PI / 2 / FX_CHEST_RAMP.pulseFreq, 0))
      .toBeCloseTo(FX_CHEST_RAMP.floor + FX_CHEST_RAMP.span, 12); // Puls-Peak
    // Gleiche Eingaben → gleiche Ausgabe (kein RNG).
    expect(chestGlowBoost(0.5, 3.3, 1.1)).toBe(chestGlowBoost(0.5, 3.3, 1.1));
  });
});
