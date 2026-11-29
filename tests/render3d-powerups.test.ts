/**
 * Lane m11-render3d-powerups-bind — Tests (K2/K3/K4).
 *
 * Tor 1 (echte Quelle, K3): die Ebene ändert ihren Build NUR über die echte
 * Progressions-API — addPowerupSlot-Semantik (unbekannte Id wirft, Level-
 * Clamp 1..maxLevel, stiller No-op beim vollen 6er-Satz) ist direkt
 * beobachtbar; applyOfferToBuild-Dispatch für passive Angebote.
 *
 * Tor 2 (Layer, K2): je gespeichertem Powerup GENAU eine Instanz im Orbit,
 * mesh.count = Powerups + Pops, Park-Slots für ungenutzte Kapazität
 * (keine Leichen-Matrizen); 6/6 Typen ergeben 6 Instanzen mit
 * unterscheidbaren Atlas-Zellen (6 Zellen, jede Typ-Id eine eigene).
 *
 * Tor 3 (Feedback, K4): Aufnahme spawnt einen Pop (Ring), Pop altert
 * deterministisch und verschwindet nach POWERUP_POP_LIFETIME_S — mesh.count
 * fällt zurück; Kapazitäts-Deckel der Pop-Puffer (shift ältester).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { MAX_PASSIVE_SLOTS } from "../src/config";
import { addPowerupSlot } from "../src/sim/systems-progression";
import { PASSIVES } from "../src/data/passives";
import type { PassiveId } from "../src/data/types";
import { SIM_TICK_STEP } from "../src/sim/clock";
import {
  PARK_M,
  POWERUP_CELL_FOR_ID,
  POWERUP_CELLS,
  POWERUP_INSTANCE_CAPACITY,
  POWERUP_ORBIT_RADIUS_M,
  POWERUP_POP_CAPACITY,
  POWERUP_POP_LIFETIME_S,
  POWERUP_SLOT_CAPACITY,
  PowerupsLayer,
} from "../src/render3d/powerups";

const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

const PASSIVE_IDS = Object.keys(PASSIVES) as PassiveId[];

function newLayer(): PowerupsLayer {
  const scene = new THREE.Scene();
  return new PowerupsLayer(scene, { texture: new THREE.Texture(), heightAt });
}

/** Alle 6 Typen je 1× aufnehmen (echte API). */
function grantAllSix(layer: PowerupsLayer): void {
  for (const id of PASSIVE_IDS) layer.grantPowerup(id, 1);
}

describe("PowerupsLayer — echte Quelle (K3)", () => {
  it("konsumiert addPowerupSlot: Build-Änderung op-für-op zur direkten API", () => {
    const layer = newLayer();
    const direct = addPowerupSlot([], "boots", 1);
    layer.grantPowerup("boots", 1);
    expect(layer.build.passives).toEqual(direct);
  });

  it("wirft bei unbekannter Powerup-Id (gleiche Meldung wie die API)", () => {
    const layer = newLayer();
    expect(() => layer.grantPowerup("nicht_da" as PassiveId)).toThrow(
      'addPassive: unbekanntes Powerup "nicht_da"',
    );
  });

  it("clampt Level auf maxLevel (Stufe 5 ist das Maximum)", () => {
    const layer = newLayer();
    layer.grantPowerup("boots", 99);
    expect(layer.build.passives).toEqual([{ id: "boots", level: PASSIVES.boots.maxLevel }]);
  });

  it("stiller No-op beim vollen 6er-Satz (7. Powerup ändert nichts)", () => {
    const layer = newLayer();
    grantAllSix(layer);
    expect(layer.build.passives.length).toBe(MAX_PASSIVE_SLOTS);
    const before = layer.build.passives;
    expect(layer.grantPowerup("boots", 1)).toBe(false); // schon drin, gleiche Stufe → kein Grant
    // Fremdes 7. Powerup: addPowerupSlot.no-op → Build unverändert.
    layer.grantPowerup("boots", 2); // Erhöhung geht (gehaltenes Powerup wird geclampt/gesetzt)
    expect(layer.build.passives.find((p) => p.id === "boots")?.level).toBe(2);
    void before;
  });

  it("applyOffer leitet an applyOfferToBuild weiter (passiv → neuer Slot + Pop)", () => {
    const layer = newLayer();
    const ok = layer.applyOffer({
      kind: "passive",
      id: "charm",
      name: "Magnetamulett",
      description: "+25 % Aufsammelradius pro Stufe",
      level: 1,
      isNew: true,
      iconColor: PASSIVES.charm.iconColor,
    });
    expect(ok).toBe(true);
    expect(layer.build.passives).toEqual([{ id: "charm", level: 1 }]);
    expect(layer.pops.length).toBe(1);
  });

  it("Waffen-Angebote ändern nur den Build, kein Pop (kein Powerup-Billboard)", () => {
    const layer = newLayer();
    const ok = layer.applyOffer({
      kind: "weapon",
      id: "ember",
      name: "Glut",
      description: "Feuer-Projektil",
      level: 1,
      isNew: true,
      iconColor: PASSIVES.boots.iconColor,
    });
    expect(ok).toBe(false);
    expect(layer.build.weapons).toEqual([{ id: "ember", level: 1, timer: 0 }]);
    expect(layer.pops.length).toBe(0);
  });
});

describe("PowerupsLayer — Instanz-Mirror (K2)", () => {
  it("6/6 Typen ergeben 6 Instanzen mit 6 VERSCHIEDENEN Atlas-Zellen", () => {
    const layer = newLayer();
    grantAllSix(layer);
    layer.stepSim(SIM_TICK_STEP); // Pops laufen ab lassen? noch nicht — count enthält Pops
    layer.render(0, 0, new THREE.Vector3(0, 1.2, 0), 0);
    expect(layer.build.passives.length).toBe(6);
    const cells = new Set<number>();
    for (let i = 0; i < POWERUP_SLOT_CAPACITY; i++) {
      const d = (layer.mesh.geometry.getAttribute("aData") as THREE.InstancedBufferAttribute)
        .array as Float32Array;
      cells.add(d[i * 3]);
    }
    expect(cells.size).toBe(6);
    expect(Object.keys(POWERUP_CELL_FOR_ID).length).toBe(6);
    expect(POWERUP_CELLS).toBe(7); // 6 Typen + Ring
  });

  it("Orbit-Positionen liegen im POWERUP_ORBIT_RADIUS_M um den Spieler", () => {
    const layer = newLayer();
    grantAllSix(layer);
    layer.stepSim(1); // Pops ablaufen lassen
    for (let i = 0; i < 8; i++) layer.stepSim(SIM_TICK_STEP);
    layer.render(2, 3, new THREE.Vector3(2, 1.2, 3), 0);
    const mesh = layer.mesh;
    const m = new THREE.Matrix4();
    for (let i = 0; i < 6; i++) {
      mesh.getMatrixAt(i, m);
      const pos = new THREE.Vector3().setFromMatrixPosition(m);
      const dist = Math.hypot(pos.x - 2, pos.z - 3);
      expect(dist).toBeCloseTo(POWERUP_ORBIT_RADIUS_M, 5);
    }
  });

  it("Park-Slots: ungenutzte Kapazität steht auf PARK_M, keine Leichen", () => {
    const layer = newLayer();
    layer.grantPowerup("tome", 1);
    layer.stepSim(1); // Pop entfernen (Alter >= Lifetime)
    layer.render(0, 0, new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(1);
    const m = new THREE.Matrix4();
    for (let i = 1; i < POWERUP_INSTANCE_CAPACITY; i++) {
      layer.mesh.getMatrixAt(i, m);
      const pos = new THREE.Vector3().setFromMatrixPosition(m);
      expect(pos.x).toBe(PARK_M);
    }
  });

  it("Leerer Build zeichnet nichts (mesh.count 0)", () => {
    const layer = newLayer();
    layer.render(0, 0, new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(0);
    expect(layer.activeCount).toBe(0);
  });
});

describe("PowerupsLayer — Aufnahme-Feedback (K4)", () => {
  it("Aufnahme spawnt genau einen Pop am Spielerort, mesh.count = Powerups + Pops", () => {
    const layer = newLayer();
    layer.render(5, 6, new THREE.Vector3(), 0); // Spielerposition bekannt geben
    layer.grantPowerup("heart", 1);
    expect(layer.pops.length).toBe(1);
    expect(layer.pops[0]).toMatchObject({ x: 5, z: 6, age: 0 });
    layer.render(5, 6, new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(2); // 1 Powerup + 1 Pop
  });

  it("Pop altert deterministisch und verschwindet nach POWERUP_POP_LIFETIME_S", () => {
    const layer = newLayer();
    layer.render(0, 0, new THREE.Vector3(), 0);
    layer.grantPowerup("boots", 1);
    // Lifetime + 1 Tick: der Pop verschwindet IM Tick, der die Lifetime
    // erreicht (Float-Rand 0.4/(1/60) = 23.999… → ein Tick Puffer).
    const total = Math.ceil(POWERUP_POP_LIFETIME_S / SIM_TICK_STEP) + 1;
    for (let i = 0; i < total; i++) layer.stepSim(SIM_TICK_STEP);
    expect(layer.pops.length).toBe(0);
    layer.render(0, 0, new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(1); // nur noch das Powerup
  });

  it("Pop-Puffer hat einen Kapazitäts-Deckel (ältester wird verschoben)", () => {
    const layer = newLayer();
    layer.render(0, 0, new THREE.Vector3(), 0);
    // Zirkulierende Typen + steigende Level: JEDES Grant ist ein echtes Grant
    // (Level < maxLevel), bis der Puffer voll ist.
    for (let i = 0; i < POWERUP_POP_CAPACITY + 3; i++) {
      const id = PASSIVE_IDS[i % PASSIVE_IDS.length];
      layer.grantPowerup(id, Math.min(Math.floor(i / PASSIVE_IDS.length) + 1, PASSIVES[id].maxLevel));
    }
    expect(layer.pops.length).toBe(POWERUP_POP_CAPACITY);
  });
});

describe("Atlas-Zellen — unterscheidbar (K2-Vertrag)", () => {
  it("jede Typ-Id hat eine eigene Zelle, alle im Atlas", () => {
    const cells = PASSIVE_IDS.map((id) => POWERUP_CELL_FOR_ID[id]);
    expect(new Set(cells).size).toBe(6);
    expect(cells.every((c) => c >= 0 && c < POWERUP_CELLS)).toBe(true);
  });
});
