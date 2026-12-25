import { render3dMainSource } from "./_render3d-source";
/**
 * K4 m11-render3d-sim-bind: Renderer↔Sim-Bindung.
 *
 * Belegt:
 * 1. Quellen-Injektion (K2/K3): Mock-Quelle (Fallback) und echte Sim-Kette
 *    (SimBindSource) erfüllen denselben SimSource-Vertrag; die Render-Sicht
 *    der echten Quelle ist an den ECHTEN SimView (src/sim/view.ts) gebunden
 *    (beginFrame-Tick/Alpha/Anker, enemyCount = min(count, capacity)).
 * 2. Quelle-Gate (K1 m11-render3d-mocksim-entry-fallback): main.ts hat KEINEN
 *    stillen Mock-Fallback mehr — Mock nur noch hinter ausdrücklichem
 *    ?mock=1 (Debug-Label „MOCK (debug)“), sonst verweigert der Entry den
 *    Start (harter throw). Quell-Guard wie in den Sim-Tests.
 * 3. Determinismus (K3): fester Seed → bitgleicher Vergleich. Quelle A läuft
 *    über `advance()` mit unregelmäßigen rAF-dt-Scheiben (Renderer-Pfad,
 *    SimClock-Akkumulator), Quelle B per direktem `stepTick()` — pro Tick
 *    identische Gegnerzahlen und bitgleiche SoA-Positionen.
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import { createMockSource, type SimSource } from "../src/render3d/mockSim";
import {
  createSimBindSource,
  PARK_M,
  SIM_BIND_SEED,
  SimBindSource,
} from "../src/render3d/simSource";
import { SIM_EVENT, type SimEvent } from "../src/sim/events";
import type { ProgressionBuild } from "../src/sim/systems-progression";
import { SIM_TICK_STEP, SIM_TICK_HZ } from "../src/sim/clock";
import { ENEMY_SOA_CAPACITY } from "../src/sim/state";
import { EVOLUTIONS } from "../src/data/evolutions";
import { weaponDef } from "../src/data/weaponIds";
import { GAME_HEIGHT, GAME_WIDTH } from "../src/config";
import { mToPx } from "../src/sim/units";

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const srcFiles = import.meta.glob("../src/render3d/{main,simSource}.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;

describe("K2 Quellen-Injektion: Mock-Fallback und echte Quelle erfüllen denselben Vertrag", () => {
  it("Mock-Quelle: kind=mock, Label markiert den Debug-Kontext deutlich", () => {
    const src = createMockSource();
    expect(src.kind).toBe("mock");
    expect(src.label).toContain("MOCK");
    // Label-Wording seit mocksim-label-Merge (ceff5757): Fallback ist explizit
    // debug-only, Label lautet "MOCK (debug) seed=<seed>" (nie "MOCK (fallback)").
    expect(src.label).toContain("debug");
    expect(src.label).not.toContain("fallback");
    expectTypeOf(src).toExtend<SimSource>();
    // Vertrag: SoA-Sicht + advance/animTime wirken
    expect(src.view.count).toBe(300);
    src.advance(1 / 60);
    expect(src.animTime()).toBeGreaterThan(0);
  });

  it("Echte Quelle: kind=sim, Label nennt Bindung + Seed", () => {
    const src = createSimBindSource();
    expect(src.kind).toBe("sim");
    expect(src.label).toContain("REAL");
    expect(src.label).toContain(String(SIM_BIND_SEED));
    expectTypeOf(src).toExtend<SimSource>();
  });

  it("main.ts: createRenderer nimmt simSource, Mock NUR via ?mock=1 (kein stiller Fallback)", () => {
    const main = render3dMainSource();
    expect(main).toContain("simSource?: SimSource");
    // K1 (mocksim-entry-fallback): deprecated Fallback weg, Debug-Quelle nur
    // hinter ausdrücklichem Flag, Start ohne Quelle wird verweigert.
    expect(main).not.toMatch(/(?<!debug)createMockSource\s*\(/);
    expect(main).toContain("debugCreateMockSource()");
    expect(main).toContain('q.get("mock") === "1"');
    expect(main).toContain("Entry verweigert den Start");
    // Status-Flag: Label/Kind der Quelle landen im lf3d-status und in __lf3d
    expect(main).toContain("sim ${source.label}");
    expect(main).toContain("simSource: {");
    expect(main).toContain("kind: source.kind");
    expect(main).toContain("injected: injected !== null");
  });

  it("simSource.ts importiert nie three/phaser/Szenen (Render-Sicht bleibt frei)", () => {
    const src = srcFiles["../src/render3d/simSource.ts"];
    const TAINT = /(?:^|[\s(])(?:import|export)\s+(?:type\s+)?[^;'"]*?from\s+["'](phaser|three)[^"']*["']|\bimport\s*\(\s*["'](phaser|three)[^"']*["']|\.\.\/scenes\//;
    expect(TAINT.test(src)).toBe(false);
  });
});

describe("K3 Echte SimView-Bindung: Render-Sicht liest NUR aus dem Sim-Vertrag", () => {
  it("beginFrame: Tick/Alpha/Anker des echten SimView folgen dem Sim-Takt", () => {
    const src = createSimBindSource();
    src.stepTick();
    src.stepTick();
    expect(src.simView.tick).toBe(2);
    expect(src.tick.value).toBe(2);
    // Alpha ∈ [0,1) (SimClock-Carry)
    expect(src.simView.alpha).toBeGreaterThanOrEqual(0);
    expect(src.simView.alpha).toBeLessThan(1);
    // Anker = logischer Screen um den Spieler (mToPx-Spiegel, Lücke 10)
    const anchor = src.simView.view;
    expect(anchor.width).toBe(GAME_WIDTH);
    expect(anchor.height).toBe(GAME_HEIGHT);
    expect(anchor.x).toBeCloseTo(mToPx(src.view.playerX) - GAME_WIDTH / 2, 6);
    expect(anchor.y).toBeCloseTo(mToPx(src.view.playerZ) - GAME_HEIGHT / 2, 6);
  });

  it("enemyCount der SimView == lebende Render-Sicht; Kapazität konstant geführt", () => {
    const src = createSimBindSource();
    for (let i = 0; i < 120; i++) src.stepTick(); // 2 Sim-Sekunden
    expect(src.simView.enemyCount).toBe(src.enemyCount());
    // Kapazitäts-Contract (Review-FAIL K1): BillboardLayer friert sim.count
    // beim Bau ein → die Render-Sicht führt IMMER die volle SoA-Kapazität.
    expect(src.view.count).toBe(ENEMY_SOA_CAPACITY);
    expect(src.view.x.length).toBe(ENEMY_SOA_CAPACITY);
  });

  it("Alpha-Vertrag: nur der letzte Frame-Tick trägt den Carry-Rest", () => {
    const src = createSimBindSource();
    // 3 Ticks in EINEM advance(): Ticks 1+2 sind voll konsumiert (alpha 0),
    // Tick 3 trägt den Rest-Akkumulator der SimClock.
    src.advance(3 * SIM_TICK_STEP + 0.005);
    expect(src.tick.value).toBe(3);
    expect(src.simView.alpha).toBeGreaterThan(0);
    expect(src.simView.alpha).toBeLessThan(1);
    // Direkter stepTick ohne Override: alpha = aktueller Carry (0.005/step ≈ 0.3)
    const carry = src.simView.alpha;
    src.stepTick();
    expect(src.simView.alpha).toBe(carry);
    // Explizites Override 0 (abgeschlossener Tick) führt zu alpha 0
    src.stepTick(0);
    expect(src.simView.alpha).toBe(0);
  });

  it("ungenutzte Slots sind geparkt (kein Geister-Render am Weltpunkt 0/0)", () => {
    const src = createSimBindSource();
    for (let i = 0; i < 600; i++) src.stepTick();
    const n = src.enemyCount();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(ENEMY_SOA_CAPACITY);
    for (let i = n; i < ENEMY_SOA_CAPACITY; i++) {
      expect(src.view.x[i]).toBe(PARK_M);
      expect(src.view.z[i]).toBe(PARK_M);
    }
    // Lebende Slots sind NICHT geparkt
    expect(src.view.x[0]).not.toBe(PARK_M);
  });

  it("Gegner bewegen sich Richtung Spieler (Meter-Konversion über pxToM)", () => {
    const src = createSimBindSource();
    for (let i = 0; i < 600; i++) src.stepTick(); // 10 Sim-Sekunden (Rate 0,38/s → erste Spawns ab ~2,6 s)
    expect(src.enemyCount()).toBeGreaterThan(0);
    const before = src.view.x[0];
    for (let i = 0; i < 60; i++) src.stepTick(); // weitere Sekunde Bewegung
    const v = src.view;
    const dx = v.x[0] - v.playerX;
    const dz = v.z[0] - v.playerZ;
    const dist = Math.hypot(dx, dz);
    // Ring-Spawn liegt bei ~380 px = 11,9 m; Annäherung sichtbar und endlich.
    expect(dist).toBeLessThan(12);
    expect(v.x[0]).not.toBe(before);
    expect(Number.isFinite(v.x[0])).toBe(true);
    expect(Number.isFinite(v.z[0])).toBe(true);
  });
});

describe("K3 Determinismus: gleicher Seed → bitgleicher Verlauf (Renderer-Pfad vs. Sim allein)", () => {
  it("advance() über SimClock == stepTick()-Kette (Gegnerzahlen pro Tick + SoA bitgleich)", () => {
    const viaRenderer = createSimBindSource();
    const simAlone = createSimBindSource();

    // Renderer-Pfad: je rAF-Frame ein dt; hier exakt ein Tick pro Aufruf,
    // damit pro Tick verglichen werden kann (unregelmäßige Scheiben: Test unten).
    const counts: number[] = [];
    for (let i = 0; i < 600; i++) {
      viaRenderer.advance(SIM_TICK_STEP);
      counts.push(viaRenderer.enemyCount());
    }

    // Sim allein: exakt 600 feste Ticks, je Tick Zähler
    const countsAlone: number[] = [];
    while (simAlone.tick.value < 600) {
      simAlone.stepTick();
      countsAlone.push(simAlone.enemyCount());
    }

    expect(counts.length).toBe(600);
    expect(countsAlone.length).toBe(600);
    expect(counts).toEqual(countsAlone); // Gegnerzahl PRO TICK bitgleich

    // Positionen/HP bitgleich (SoA-Kern, Float64 — keine Render-Konversion)
    const a = viaRenderer.simView.enemies;
    const b = simAlone.simView.enemies;
    expect(a.count).toBe(b.count);
    for (let i = 0; i < a.count; i++) {
      expect(a.x[i]).toBe(b.x[i]);
      expect(a.y[i]).toBe(b.y[i]);
      expect(a.vx[i]).toBe(b.vx[i]);
      expect(a.vy[i]).toBe(b.vy[i]);
      expect(a.hp[i]).toBe(b.hp[i]);
      expect(a.type[i]).toBe(b.type[i]);
    }
  });

  it("unregelmäßige rAF-Scheiben (30/60/144 Hz + Spikes) ergeben denselben Sim-Verlauf", () => {
    const viaRenderer = createSimBindSource();
    const simAlone = createSimBindSource();
    const frameDt = [1 / 30, 1 / 60, 1 / 144, 1 / 60, 0.05, 1 / 60, 1 / 20, 1 / 60];
    let frames = 0;
    while (viaRenderer.tick.value < 600) {
      viaRenderer.advance(frameDt[frames++ % frameDt.length]);
    }
    // Sim allein auf denselben Tick-Stand angleichen, dann bitgleicher Vergleich
    while (simAlone.tick.value < viaRenderer.tick.value) simAlone.stepTick();
    expect(viaRenderer.tick.value).toBeGreaterThanOrEqual(600);
    const a = viaRenderer.simView.enemies;
    const b = simAlone.simView.enemies;
    expect(a.count).toBe(b.count);
    for (let i = 0; i < a.count; i++) {
      expect(a.x[i]).toBe(b.x[i]);
      expect(a.y[i]).toBe(b.y[i]);
    }
  });

  it("zwei Renderer-Pfad-Läufe mit gleichem Seed sind bitgleich (Probe-Vorbereitung)", () => {
    const r1 = createSimBindSource();
    const r2 = createSimBindSource(SIM_BIND_SEED);
    for (let i = 0; i < 240; i++) {
      r1.advance(SIM_TICK_STEP);
      r2.advance(SIM_TICK_STEP);
    }
    expect(r1.enemyCount()).toBe(r2.enemyCount());
    for (let i = 0; i < r1.enemyCount(); i++) {
      expect(r1.view.x[i]).toBe(r2.view.x[i]);
      expect(r1.view.z[i]).toBe(r2.view.z[i]);
    }
  });

  it("Wellen-Semantik wie die Sim allein: Minute 0 spawn ~0,38/s (Budget-Akkumulator)", () => {
    const src = createSimBindSource();
    for (let i = 0; i < SIM_TICK_HZ * 60; i++) src.stepTick(); // 60 Sim-Sekunden
    // 0,38/s · 60 s ≈ 22,8 → Korridor (Bitgleich-zum-Verlauf ist im Test oben)
    expect(src.enemyCount()).toBeGreaterThanOrEqual(18);
    expect(src.enemyCount()).toBeLessThanOrEqual(28);
  });
});

describe("K3 m11-sim-evo-chest-bind: Truhen-Kette an die Bind-Quelle (SIM_EVENT.CHEST → Annahme)", () => {
  /** Ember L8 + Tome L1 als Annahme-Build (Muster evo-hint-Probe, echte API-Form). */
  const emberTomeBuild = (): ProgressionBuild => ({
    weapons: [{ id: "ember", level: 8, timer: 0 }],
    passives: [{ id: "tome", level: 1 }],
  });

  /** Registriert einen lokalen Annahme-Build als ChestRewardTarget der Quelle
   *  und liefert einen Getter auf den AKTUELLEN Build (setBuild ersetzt die
   *  Referenz — immutable Datenmuster der Progressions-API). */
  const withTarget = (
    src: SimBindSource,
    build: ProgressionBuild,
  ): (() => ProgressionBuild) => {
    let ref = build;
    src.chestRewardTarget = {
      getBuild: () => ref,
      setBuild: (b) => { ref = b; },
    };
    return () => ref;
  };

  /** Drainiert den Quellen-Ring und sammelt die Ereignis-Arten. */
  const drainKinds = (src: SimBindSource): SimEvent[] => {
    const got: SimEvent[] = [];
    src.events.drain({ onSimEvent: (e) => got.push({ ...e }) });
    return got;
  };

  it("CHEST-Event → Evolution angenommen: chestRewards über die echte Progressions-Kette, applyEvolution ersetzt die Basiswaffe (Stufe = maxLevel)", () => {
    const src = createSimBindSource();
    const readBuild = withTarget(src, emberTomeBuild());
    const opened = src.debugOpenChest();
    expect(opened).toBe(true);

    // Vertrag v1 Run.openChest: Truhe als Tick-stempeltes Sim-Ereignis im
    // Quellen-Ring (index = -1, Position = Truhen-Mitte, kein aux).
    const chestEvents = drainKinds(src).filter((e) => e.kind === SIM_EVENT.CHEST);
    expect(chestEvents.length).toBe(1);
    expect(chestEvents[0].index).toBe(-1);
    expect(chestEvents[0].tick).toBe(src.tick.value);

    // Annahme: applyEvolution hat Glutfunke durch Phönixschwarm ersetzt
    // (Stufe = maxLevel), Phoenix-Id aus der echten EVOLUTIONS-SSOT.
    const evoId = EVOLUTIONS.find((e) => e.baseWeapon === "ember")!.id;
    const w = src.chestOpenEvents[0];
    expect(w.evolutionAccepted).toBe(evoId);
    expect(src.evolutionsAccepted).toEqual([{ id: evoId, tick: chestEvents[0].tick }]);
    const after = readBuild();
    const slot = after.weapons.find((x) => x.id === evoId);
    expect(slot).toBeDefined();
    expect(slot!.level).toBe(weaponDef(evoId)!.maxLevel);
    expect(after.weapons.some((x) => x.id === "ember")).toBe(false);
    expect(after.passives.some((p) => p.id === "tome")).toBe(true);
  });

  it("Annahme-Zeitpunkt reproduzierbar: gleicher Seed → gleicher Öffnungs-Tick + bitgleiche Rewards/Builds", () => {
    const a = createSimBindSource();
    const b = createSimBindSource();
    for (let i = 0; i < 30; i++) { a.stepTick(); b.stepTick(); } // gleicher Verlauf
    const readA = withTarget(a, emberTomeBuild());
    const readB = withTarget(b, emberTomeBuild());
    expect(a.debugOpenChest()).toBe(true);
    expect(b.debugOpenChest()).toBe(true);

    expect(a.chestOpenEvents.length).toBe(1);
    expect(b.chestOpenEvents.length).toBe(1);
    expect(a.chestOpenEvents[0].tick).toBe(b.chestOpenEvents[0].tick);
    expect(a.chestOpenEvents[0].rewards).toEqual(b.chestOpenEvents[0].rewards);
    expect(a.evolutionsAccepted).toEqual(b.evolutionsAccepted);
    expect(readA().weapons).toEqual(readB().weapons);
    expect(readA().passives).toEqual(readB().passives);
  });

  it("Bot-Pfad (3c-bis): in Reichweite gespawnte Truhe öffnet der Bot im nächsten Tick (Annahme identisch)", () => {
    const src = createSimBindSource();
    const readBuild = withTarget(src, emberTomeBuild());
    expect(src.debugSpawnChestNearPlayer()).toBeGreaterThanOrEqual(0);
    expect(src.chestOpenEvents.length).toBe(0);
    src.stepTick(); // Bot-Lauf: Nähe-Scan → openChestAt → CHEST → Annahme
    expect(src.chestsOpenedCount).toBe(1);
    const evoId = EVOLUTIONS.find((e) => e.baseWeapon === "ember")!.id;
    expect(src.chestOpenEvents[0].evolutionAccepted).toBe(evoId);
    expect(readBuild().weapons.some((w) => w.id === evoId)).toBe(true);
  });

  it("Ohne registriertes Ziel: Öffnung + Ereignis laufen, keine Annahme (dokumentierter No-op, keine erfundene SSOT)", () => {
    const src = createSimBindSource();
    expect(src.debugOpenChest()).toBe(true);
    expect(src.chestOpenEvents.length).toBe(1);
    expect(src.chestOpenEvents[0].rewards).toEqual([]);
    expect(src.chestOpenEvents[0].evolutionAccepted).toBe(null);
    expect(src.evolutionsAccepted).toEqual([]);
    expect(drainKinds(src).some((e) => e.kind === SIM_EVENT.CHEST)).toBe(true);
  });
});
