/**
 * K3 Lane m11-render3d-cheststage-live-wiring: ChestStage an den Live-Entry
 * gebunden (main.ts) — die Truhen-Bühne konsumiert die echten Beleg-Arrays
 * der Bind-Quelle (chestSpawnEvents/chestOpenEvents) im Frame-Pfad.
 *
 * Belegt:
 * 1. Verkabelungs-Wächter (Rohtext-Muster wie
 *    tests/render3d-main-chest-reward.test.ts): main.ts baut die ChestStage im
 *    Spiel-Entry (ring: fxRing), konsumiert je Frame über wireChestBindEvents
 *    die Beleg-Arrays der BIND-QUELLE und hält den Bühnenschritt VOR fx.update
 *    (CHEST-Ring-Ereignis → Drain im selben Frame). Die chestRewardTarget-
 *    Bindung (merge-m11-render3d-main-chest-reward-target) bleibt unangetastet.
 * 2. Consumer-Verhalten an Fixtures (node-seitig, kein window): Spawn-Ereignis
 *    → geschlossene Truhe an pxToM(x/y); Öffnungs-Ereignis → Öffnung am Slot
 *    der Ereignis-Position (openAt, nicht „älteste" — die Öffnungs-Reihenfolge
 *    im Spiel folgt der Spielernähe); Cursor zählt weiter; erneuter Konsum mit
 *    unveränderten Arrays ist idempotent (0 neue Spawns/Öffnungen).
 * 3. Erhalt: ChestStageLogic-Optik/SSOT unverändert — open() (älteste)
 *    verhält sich bitgleich (Regression gegen die Bestands-Semantik).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { wireChestBindEvents, type ChestBindCursors } from "../src/render3d/main";
import { ChestStageLogic, type ChestSlotState } from "../src/render3d/chest";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

/** Fixtur-Stage: protokolliert spawn/ensureOpenAt (Positionen in Metern). */
const fixtureStage = () => {
  const calls: { kind: "spawn" | "ensureOpenAt"; x: number; z: number }[] = [];
  return {
    calls,
    spawn: (xM: number, zM: number): number => {
      calls.push({ kind: "spawn", x: xM, z: zM });
      return calls.filter((c) => c.kind === "spawn").length - 1;
    },
    ensureOpenAt: (xM: number, zM: number): number => {
      calls.push({ kind: "ensureOpenAt", x: xM, z: zM });
      return calls.filter((c) => c.kind === "ensureOpenAt").length - 1;
    },
  };
};

describe("K3 m11-render3d-cheststage-live-wiring: main.ts-Verkabelung (Live-Entry)", () => {
  it("Rohtext-Pin: main.ts baut die ChestStage im Entry an fxRing (Muster FxLayer)", () => {
    expect(MAIN_SOURCE).toContain('import { ChestStage } from "./chest";');
    expect(MAIN_SOURCE).toContain("const chestStage = new ChestStage(scene, { ring: fxRing });");
    // Beleg-Hook für Probe/Abnahme (m11-chest-live-nachher.json liest ihn).
    expect(MAIN_SOURCE).toContain("chest: {");
  });

  it("Rohtext-Pin: Frame-Pfad konsumiert die Bind-Quell-Arrays + Bühnenschritt VOR fx.update", () => {
    expect(MAIN_SOURCE).toContain(
      "wireChestBindEvents(chestStage, bindSource.chestSpawnEvents, bindSource.chestOpenEvents, chestBindCursors);",
    );
    expect(MAIN_SOURCE).toContain(
      "chestStage.step(dt * 1000, lights.lantern.position, source.tickNow?.() ?? 0, tSec);",
    );
    // Reihenfolge-Wächter: der Bühnenschritt (mit fxRing-Push beim lid-Moment)
    // liegt VOR dem fx.update-Drain im Frame-Pfad (Vertrag events.ts).
    const stepIdx = MAIN_SOURCE.indexOf("chestStage.step(dt * 1000");
    const fxIdx = MAIN_SOURCE.indexOf("fx.update(dt, camera);");
    expect(stepIdx).toBeGreaterThan(-1);
    expect(fxIdx).toBeGreaterThan(stepIdx);
  });

  it("Rohtext-Pin: chestRewardTarget-Bindung unangetastet (Erhalt merge-m11-render3d-main-chest-reward-target)", () => {
    expect(MAIN_SOURCE).toContain("bindSource.chestRewardTarget = {");
    expect(MAIN_SOURCE).toContain("getBuild: () => powerupsLayer.build,");
    expect(MAIN_SOURCE).toContain("setBuild: (b) => { powerupsLayer.build = b; },");
  });

  it("Consumer: Spawn-Ereignis → geschlossene Truhe an pxToM-Position, Öffnung am Ereignis-Slot, Cursor idempotent", () => {
    const stage = new ChestStageLogic();
    const cursors: ChestBindCursors = { spawn: 0, open: 0 };
    const spawns = [{ x: 1024, y: 2048 }]; // px → m = 32 / 64
    const opens = [{ x: 1024, y: 2048 }];

    wireChestBindEvents(stage, spawns, [], cursors);
    expect(cursors).toEqual({ spawn: 1, open: 0 });
    const slot = stage.slotState(0) as Readonly<ChestSlotState>;
    expect(slot.active).toBe(true);
    expect(slot.closed).toBe(true);
    expect(slot.x).toBe(1024 / 32);
    expect(slot.z).toBe(2048 / 32);

    wireChestBindEvents(stage, spawns, opens, cursors);
    expect(cursors).toEqual({ spawn: 1, open: 1 });
    const opened = stage.slotState(0) as Readonly<ChestSlotState>;
    expect(opened.opening).toBe(true);
    expect(stage.metrics.opened).toBe(1);

    // Idempotent: erneuter Konsum derselben Arrays (Cursor unverändert hoch)
    // erzeugt KEINE neuen Spawns/Öffnungen.
    wireChestBindEvents(stage, spawns, opens, cursors);
    expect(cursors).toEqual({ spawn: 1, open: 1 });
    expect(stage.metrics.spawned).toBe(1);
    expect(stage.metrics.opened).toBe(1);
  });

  it("Consumer: Öffnungs-Reihenfolge folgt der Ereignis-Position, nicht dem Spawn (openAt)", () => {
    const stage = new ChestStageLogic();
    const cursors: ChestBindCursors = { spawn: 0, open: 0 };
    const spawns = [{ x: 320, y: 320 }, { x: 640, y: 640 }];
    wireChestBindEvents(stage, spawns, [], cursors);
    // Spieler erreicht die ZWEITE Truhe zuerst: ihr Öffnungs-Ereignis kommt
    // zuerst — openAt öffnet Slot 1, nicht die älteste (Slot 0).
    wireChestBindEvents(stage, spawns, [{ x: 640, y: 640 }], cursors);
    const s0 = stage.slotState(0) as Readonly<ChestSlotState>;
    const s1 = stage.slotState(1) as Readonly<ChestSlotState>;
    expect(s1.opening).toBe(true);
    expect(s0.opening).toBe(false);
    expect(s0.closed).toBe(true);
  });

  it("Consumer: ensureOpenAt hebt die Bühne NACH, wenn der Spawn fehlt (Debug-Kette debugOpenChest)", () => {
    const stage = new ChestStageLogic();
    const cursors: ChestBindCursors = { spawn: 0, open: 0 };
    // Debug-Kette: KEIN chestSpawnEvents, nur das Öffnungs-Ereignis.
    const spawns: { x: number; y: number }[] = [];
    wireChestBindEvents(stage, spawns, [{ x: 2100, y: 2048 }], cursors);
    const slot = stage.slotState(0) as Readonly<ChestSlotState>;
    expect(slot.active).toBe(true);
    expect(slot.opening).toBe(true);
    expect(slot.x).toBe(2100 / 32);
    expect(slot.z).toBe(2048 / 32);
    expect(stage.metrics.spawned).toBe(1);
    expect(stage.metrics.opened).toBe(1);
    // Regulärer Fall bleibt bitgleich: Spawn vorhanden → ensure öffnet NUR
    // den vorhandenen Slot (kein zweiter Spawn).
    const stage2 = new ChestStageLogic();
    const cursors2: ChestBindCursors = { spawn: 0, open: 0 };
    wireChestBindEvents(stage2, [{ x: 320, y: 320 }], [], cursors2);
    wireChestBindEvents(stage2, [{ x: 320, y: 320 }], [{ x: 320, y: 320 }], cursors2);
    expect(stage2.metrics.spawned).toBe(1);
    expect(stage2.metrics.opened).toBe(1);
  });
});

describe("K3 Erhalt: ChestStageLogic.open() bleibt 'älteste geschlossene' (bitgleiche Semantik)", () => {
  it("open() ohne Position öffnet Slot 0 bei zwei geschlossenen Truhen", () => {
    const stage = new ChestStageLogic();
    stage.spawn(1, 1);
    stage.spawn(2, 2);
    expect(stage.open()).toBe(0);
    const s0 = stage.slotState(0) as Readonly<ChestSlotState>;
    expect(s0.opening).toBe(true);
  });
});
