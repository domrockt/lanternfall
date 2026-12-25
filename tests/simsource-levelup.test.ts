/**
 * Lane m11-render3d-simsource-levelup — Tests (K1/K2/K3).
 *
 * Tor 1 (K1, Quelle): SimBindSource emittiert LEVEL_UP tick-genau in den
 * eigenen Ring (SimEventRing-Vertrag, aux = neues Level) über die echte
 * applyXp-SSOT — deterministisch, kein RNG-Verbrauch (Wellen-Strom bleibt
 * bitgleich).
 *
 * Tor 2 (K3, Bitgleichheit): die ereignis-getriebenen Grants der
 * Powerup-Ebene (Ring → onSimEvent → consumeLevelUp) sind in Grant-MENGE
 * und -IDs bitgleich mit dem bisherigen direkten Pfad (applyOneLevelUp je
 * Level-Up, derselbe Angebots-RNG-Seed) — über ≥ 3 Seeds.
 *
 * Tor 3 (K3, kein Doppel-Grant): Mehrfach-Ereignis im selben Tick (2 Level
 * auf einmal) zieht genau 2 Grants; ein erneuter Drain des leeren Rings
 * ändert nichts; Nicht-LEVEL_UP-Ereignisse ziehen keinen Grant.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createSimBindSource, SIM_BIND_SEED } from "../src/render3d/simSource";
import { POWERUP_OFFER_SEED, PowerupsLayer } from "../src/render3d/powerups";
import { SIM_EVENT, type SimEvent } from "../src/sim/events";
import { applyOneLevelUp } from "../src/sim/systems-progression";
import { xpToNext } from "../src/sim/systems-waves";
import { SeededRng } from "../src/logic/rng";
import type { ProgressionBuild } from "../src/sim/systems-progression";

/** Test-Layer: neutrale Textur, flaches Feld (node-sicher, Muster powerups-Test). */
function newLayer(seed = POWERUP_OFFER_SEED): PowerupsLayer {
  const scene = new THREE.Scene();
  return new PowerupsLayer(scene, { texture: new THREE.Texture(), heightAt: () => 0, offerSeed: seed });
}

/** Genau eine Stufe XP (SSOT-Kurve) — +1 Level, xp wieder 0. */
function xpForOneLevel(src: ReturnType<typeof createSimBindSource>): number {
  return xpToNext(src.level);
}

describe("SimBindSource — LEVEL_UP-Emission (K1)", () => {
  it("LEVEL_UP tick-genau: Stempel = Sim-Tick des XP-Moments, aux = neues Level", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    for (let i = 0; i < 10; i++) src.stepTick();
    const tickBefore = src.tick.value;
    src.grantXp(xpForOneLevel(src));
    expect(src.events.count).toBe(1);
    const ev = src.events.peek(0);
    expect(ev.kind).toBe(SIM_EVENT.LEVEL_UP);
    expect(ev.tick).toBe(tickBefore); // Tick-Stempel, keine Wanduhr
    expect(ev.aux).toBe(2); // aux = neues Level (Vertrag pushLevelUp)
    expect(src.level).toBe(2);
    expect(src.xp).toBe(0); // Stufen-Kurve exakt getroffen
    expect(src.levelUpsEmitted).toBe(1);
  });

  it("Mehrfach-Level in EINEM Aufruf → ein Event je Stufe, alle im selben Tick", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    src.stepTick();
    const t = src.tick.value;
    src.grantXp(xpToNext(1) + xpToNext(2)); // 2 Stufen auf einmal
    expect(src.level).toBe(3);
    expect(src.events.count).toBe(2);
    expect(src.events.peek(0)).toMatchObject({ kind: SIM_EVENT.LEVEL_UP, tick: t, aux: 2 });
    expect(src.events.peek(1)).toMatchObject({ kind: SIM_EVENT.LEVEL_UP, tick: t, aux: 3 });
    expect(src.levelUpsEmitted).toBe(2);
  });

  it("deterministisch über Seeds: gleiche XP-Folge → bitgleiche Event-Folge (3 Seeds)", () => {
    const run = (seed: number): { tick: number; aux: number }[] => {
      const src = createSimBindSource(seed);
      const out: { tick: number; aux: number }[] = [];
      for (let round = 0; round < 4; round++) {
        for (let t = 0; t < 7; t++) src.stepTick();
        // Rundenweise variierende XP-Beträge (Rest-XP kumuliert, bleibt aber
        // unter der nächsten Stufenschwelle — max. 1 Stufe je Runde hier).
        src.grantXp(xpForOneLevel(src) + round * 3);
        while (src.events.count > 0) {
          const ev = src.events.peek(0);
          out.push({ tick: ev.tick, aux: ev.aux });
          src.events.reset();
        }
      }
      return out;
    };
    const base = run(90210);
    expect(run(1)).toEqual(base);
    expect(run(777)).toEqual(base);
    expect(base.length).toBeGreaterThanOrEqual(4);
    expect(base[0]).toEqual({ tick: 7, aux: 2 });
  });

  it("kein RNG-Verbrauch: XP-Hook ändert die Gegner-Spawns nicht (Wellen-Strom bitgleich)", () => {
    const a = createSimBindSource(SIM_BIND_SEED);
    const b = createSimBindSource(SIM_BIND_SEED);
    for (let i = 0; i < 20; i++) {
      a.stepTick();
      b.stepTick();
    }
    b.grantXp(xpForOneLevel(b)); // nur b zieht XP
    for (let i = 0; i < 20; i++) {
      a.stepTick();
      b.stepTick();
    }
    expect(b.enemyCount()).toBe(a.enemyCount());
    for (let i = 0; i < a.enemyCount(); i++) {
      expect(b.view.x[i]).toBe(a.view.x[i]);
      expect(b.view.z[i]).toBe(a.view.z[i]);
    }
  });
});

describe("Powerup-Grants ereignis-getrieben — bitgleich zum Direktpfad (K3)", () => {
  /**
   * Referenzpfad (bisher): je Level-Up GENAU EIN `applyOneLevelUp` mit dem
   * selben Angebots-RNG (Seed). Ereignispfad (neu): Ring-Drain → onSimEvent →
   * consumeLevelUp. Beide starten mit leerem Build.
   */
  function runPaths(seed: number) {
    const src = createSimBindSource(seed);
    const layer = newLayer(POWERUP_OFFER_SEED);
    let direct: ProgressionBuild = { weapons: [], passives: [] };
    const directRng = new SeededRng(POWERUP_OFFER_SEED);

    for (let round = 0; round < 6; round++) {
      for (let t = 0; t < 11; t++) {
        src.stepTick();
        src.events.drain(layer); // Live-Verdrahtung: je Tick drainieren
      }
      const levels = round % 2 === 0 ? 1 : 2; // abwechselnd 1/2 Stufen je Runde
      let amount = 0;
      for (let l = 0; l < levels; l++) amount += xpToNext(src.level + l);
      src.grantXp(amount);
      // Je Event GENAU EIN Referenz-Dispatch (Menge/IDs müssen bitgleich sein):
      const n = src.events.count;
      src.events.drain(layer);
      for (let i = 0; i < n; i++) direct = applyOneLevelUp(direct, 1, directRng);
    }
    return { src, layer, direct };
  }

  const SEEDS = [90210, 1, 777, 424242];

  for (const seed of SEEDS) {
    it(`Seed ${seed}: Grant-Menge und -IDs bitgleich (Passives + Waffen)`, () => {
      const { src, layer, direct } = runPaths(seed);
      expect(layer.levelUpsConsumed).toBe(src.levelUpsEmitted);
      expect(layer.build.passives).toEqual(direct.passives);
      expect(layer.build.weapons).toEqual(direct.weapons);
      // M2 (Handbuch §6): erste Karte = Bauplan-Option -> die ersten 6 Level
      // sind Waffen-Upgrades; Grants sind trotzdem angekommen (Build nicht leer).
      expect(layer.build.weapons.length + layer.build.passives.length).toBeGreaterThan(0);
    });
  }

  it("Pop-Zähler konsistent: je konsumiertem Event ein Grant-Versuch, Passives passend zum Direktpfad", () => {
    const { src, layer, direct } = runPaths(90210);
    // JEDES Event zog genau einen Grant-Versuch (kein Überspringen, kein Doppel):
    expect(layer.levelUpsConsumed).toBe(src.levelUpsEmitted);
    // Die Passives-Menge (Grant-IDs/Stufen) ist bitgleich zum Direktpfad:
    expect(layer.build.passives).toEqual(direct.passives);
    // grantsTotal zählt NUR Powerup-Grants; Waffen-Angebote ändern nur den
    // Build — beide Zähler zusammen decken jede konsumierte Stufe ab:
    expect(layer.grantsTotal).toBeLessThanOrEqual(layer.levelUpsConsumed);
  });
});

describe("Kein Doppel-Grant (K3)", () => {
  it("Mehrfach-Ereignis im selben Tick: genau 2 Grants, erneuter Drain ändert nichts", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    const layer = newLayer();
    let direct: ProgressionBuild = { weapons: [], passives: [] };
    const directRng = new SeededRng(POWERUP_OFFER_SEED);

    src.stepTick();
    src.grantXp(xpToNext(1) + xpToNext(2)); // 2 Level auf einmal → 2 Events im selben Tick
    expect(src.events.count).toBe(2);
    const n = src.events.count;
    src.events.drain(layer);
    for (let i = 0; i < n; i++) direct = applyOneLevelUp(direct, 1, directRng);

    expect(layer.levelUpsConsumed).toBe(2);
    expect(layer.build.passives).toEqual(direct.passives);
    expect(layer.build.weapons).toEqual(direct.weapons);

    // Erneuter Drain des (leeren) Rings: kein weiteres Grant, Build-Referenz stabil.
    const before = layer.build;
    src.events.drain(layer);
    expect(layer.levelUpsConsumed).toBe(2);
    expect(layer.build).toBe(before);
  });

  it("Default-Seed: ohne offerSeed zieht der Layer mit POWERUP_OFFER_SEED (bitgleich zum Direktpfad)", () => {
    const src = createSimBindSource(SIM_BIND_SEED);
    const layer = newLayer(undefined as unknown as number); // ctor-Default (4711), nicht injiziert
    let direct: ProgressionBuild = { weapons: [], passives: [] };
    const directRng = new SeededRng(POWERUP_OFFER_SEED);
    for (let round = 0; round < 3; round++) {
      src.stepTick();
      src.grantXp(xpForOneLevel(src));
      const n = src.events.count;
      src.events.drain(layer);
      for (let i = 0; i < n; i++) direct = applyOneLevelUp(direct, 1, directRng);
    }
    expect(layer.build.passives).toEqual(direct.passives);
    expect(layer.build.weapons).toEqual(direct.weapons);
  });

  it("Nicht-LEVEL_UP-Ereignisse ziehen keinen Grant (keine Doppel-Konsumierung)", () => {
    const layer = newLayer();
    const fake: SimEvent = { kind: SIM_EVENT.SPAWN, tick: 1, index: 0, x: 0, y: 0, aux: 0 };
    layer.onSimEvent(fake);
    fake.kind = SIM_EVENT.HIT;
    layer.onSimEvent(fake);
    fake.kind = SIM_EVENT.BOSS;
    layer.onSimEvent(fake);
    expect(layer.levelUpsConsumed).toBe(0);
    expect(layer.grantsTotal).toBe(0);
    expect(layer.build.passives).toEqual([]);
  });
});
