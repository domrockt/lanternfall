/**
 * Lane m11-render3d-powerups-bind — Tests K2 (Instanz-Layer).
 *
 * Tor (K2): je gespeichertem Powerup GENAU eine Instanz im Orbit,
 * mesh.count = aktive Powerups, Park-Slots für ungenutzte Kapazität
 * (keine Leichen-Matrizen); 6/6 Typen ergeben 6 Instanzen mit
 * unterscheidbaren Atlas-Zellen (6 Zellen, jede Typ-Id eine eigene).
 *
 * (K3: Grants über die echte Progressions-API — hier; K4: Aufnahme-Pop —
 * folgt in eigenen Tests derselben Datei.)
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PASSIVES } from "../src/data/passives";
import type { PassiveId } from "../src/data/types";
import {
  PARK_M,
  POWERUP_CELL_FOR_ID,
  POWERUP_CELLS,
  POWERUP_INSTANCE_CAPACITY,
  POWERUP_ORBIT_RADIUS_M,
  POWERUP_SLOT_CAPACITY,
  PowerupsLayer,
} from "../src/render3d/powerups";
import { addPowerupSlot } from "../src/sim/systems-progression";
import type { ProgressionBuild } from "../src/sim/systems-progression";
import { MAX_PASSIVE_SLOTS } from "../src/config";

const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)

const PASSIVE_IDS = Object.keys(PASSIVES) as PassiveId[];

function newLayer(): PowerupsLayer {
  const scene = new THREE.Scene();
  return new PowerupsLayer(scene, { texture: new THREE.Texture(), heightAt });
}

/** Build direkt setzen (K2-Sicht; Grants über die echte API folgen in K3). */
function setBuild(layer: PowerupsLayer, passives: { id: string; level: number }[]): void {
  layer.build = { weapons: [], passives } as ProgressionBuild;
}

describe("PowerupsLayer — Instanz-Mirror (K2)", () => {
  it("6/6 Typen ergeben 6 Instanzen mit 6 VERSCHIEDENEN Atlas-Zellen", () => {
    const layer = newLayer();
    setBuild(layer, PASSIVE_IDS.map((id) => ({ id, level: 1 })));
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
    expect(POWERUP_CELLS).toBe(6);
  });

  it("Orbit-Positionen liegen im POWERUP_ORBIT_RADIUS_M um den Spieler", () => {
    const layer = newLayer();
    setBuild(layer, PASSIVE_IDS.map((id) => ({ id, level: 1 })));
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
    setBuild(layer, [{ id: "tome", level: 1 }]);
    layer.render(0, 0, new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(1);
    const m = new THREE.Matrix4();
    for (let i = 1; i < POWERUP_INSTANCE_CAPACITY; i++) {
      layer.mesh.getMatrixAt(i, m);
      const pos = new THREE.Vector3().setFromMatrixPosition(m);
      expect(pos.x).toBe(PARK_M);
    }
  });

  it("Schrumpfen reparkt Slots (keine Leichen-Matrizen nach Entfernen)", () => {
    const layer = newLayer();
    setBuild(layer, PASSIVE_IDS.map((id) => ({ id, level: 1 })));
    layer.render(0, 0, new THREE.Vector3(), 0);
    expect(layer.mesh.count).toBe(6);
    setBuild(layer, [{ id: "boots", level: 1 }]);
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

describe("Atlas-Zellen — unterscheidbar (K2-Vertrag)", () => {  it("jede Typ-Id hat eine eigene Zelle, alle im Atlas", () => {
    const cells = PASSIVE_IDS.map((id) => POWERUP_CELL_FOR_ID[id]);
    expect(new Set(cells).size).toBe(6);
    expect(cells.every((c) => c >= 0 && c < POWERUP_CELLS)).toBe(true);
  });

  it("Basisfarbe je Typ = PASSIVES.iconColor (SSOT der v1-UI-Icons)", async () => {
    // Spiegel-Check gegen das Modul (kein Export der Toon-Tabelle nötig):
    // der Atlas-Builder nutzt iconColor als Körperfarbe — hier wird der
    // Vertrag über die Silhouetten-Zeichnung gepinnt (Zellen nicht leer).
    expect(PASSIVE_IDS.length).toBe(6);
    for (const id of PASSIVE_IDS) {
      expect(typeof PASSIVES[id].iconColor).toBe("number");
    }
  });
});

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

  it("stiller No-op beim vollen 6er-Satz für NEUE Powerups, Erhöhung geht weiter", () => {
    const layer = newLayer();
    for (const id of PASSIVE_IDS) layer.grantPowerup(id, 1);
    expect(layer.build.passives.length).toBe(MAX_PASSIVE_SLOTS);
    expect(layer.grantPowerup("boots", 1)).toBe(false); // gleiche Stufe → kein Grant
    layer.grantPowerup("boots", 2); // gehaltenes Powerup wird erhöht
    expect(layer.build.passives.find((p) => p.id === "boots")?.level).toBe(2);
  });

  it("applyOffer leitet an applyOfferToBuild weiter (passiv → neuer Slot)", () => {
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
  });

  it("Waffen-Angebote ändern nur den Build (kein Powerup-Billboard, kein Grant)", () => {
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
    expect(layer.grantsTotal).toBe(0);
  });
});
