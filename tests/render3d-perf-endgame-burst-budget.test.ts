/**
 * Lane m11-perf-endgame-burst-budget (K3): Budget-Guard der Endgame-Effekt-Ebene.
 *
 * K2-Befund (gemessen, Belege (interner Beleg)):
 * die FX-Ebene kostet im M25-Frame 0,007 ms (0,04 % von 16,7 ms), rendert
 * 2–6 Instanzen bei natürlicher Minute-25-Dichte und ≤ 28 im 500er-Burst; der
 * Elite-Rim-Layer ist im Spiel-Entry gar nicht instanziiert (0 ms). Die
 * Endgame-Stalls (100–183 ms) sind auflösungsabhängig (nur 2560×1600, nicht
 * 1280×800 / 780×360) und damit Fill, kein FX-Posten.
 *
 * Diese Datei PINNT den Budget-Vertrag, damit die FX-/Elite-Kosten nicht
 * unbemerkt mit der Gegnerzahl wachsen können:
 * 1. Der harte Instanz-Cap gilt auch bei massivem Ereignis-Überlauf
 *    (2000 Events in einem Drain) — gerendert wird höchstens FX_CAP_DEFAULT.
 * 2. Die Zahl der Attribut-Gruppen (Draw-Calls) ist fest: 2 (Quads + Ringe),
 *    unabhängig von der Last.
 * 3. Fern-LOD: Ereignisse jenseits lodFarM erzeugen keine gerenderte Instanz.
 * 4. Elite-Rim-Dichte-Skalierung ist bei ≥ FULL geklemmt (kein Weiterwachsen
 *    mit der Gegnerzahl; gain ≤ 1 — Near-White-/Lesbarkeits-Vertrag).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SimEventRing } from "../src/sim/events";
import {
  FX_CAP_DEFAULT,
  FX_LOD,
  FX_QUAD_CAPACITY,
  FX_RING_CAPACITY,
  FxLayer,
} from "../src/render3d/fx";
import {
  ELITE_RIM_DENSITY_FULL,
  ELITE_RIM_DENSITY_GAIN_MUL,
  eliteRimDensityScale,
} from "../src/render3d/eliteRim";

function makeCamera(cx: number, cz: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 300);
  cam.position.set(cx, 10, cz - 8);
  cam.lookAt(cx, 0, cz);
  cam.updateMatrixWorld();
  return cam;
}

describe("K3 Budget-Guard: FX-Instanzen bleiben im Cap (500er-Burst)", () => {
  it("2000 Treffer/Tode in EINEM Drain → gerendert ≤ FX_CAP_DEFAULT, live ≤ Kapazität", () => {
    const scene = new THREE.Scene();
    const ring = new SimEventRing(4096);
    const fx = new FxLayer(scene, ring);
    const cam = makeCamera(50, 50);
    for (let i = 0; i < 2000; i++) {
      const a = i * 2.399963;
      const r = 1 + (i % 16); // 1..16 m, alles im bzw. nahe am LOD-Fenster
      const x = Math.round((50 + Math.cos(a) * r) * 32);
      const y = Math.round((50 + Math.sin(a) * r) * 32);
      if (i % 4 === 0) ring.pushDeath(i, i, x, y);
      else ring.pushHit(i, i, x, y, 12);
    }
    fx.update(1 / 60, cam);
    expect(fx.metrics.liveQuads).toBeLessThanOrEqual(FX_QUAD_CAPACITY);
    expect(fx.metrics.renderedQuads).toBeLessThanOrEqual(FX_CAP_DEFAULT.quads);
    expect(fx.metrics.renderedQuads).toBeGreaterThan(0);
  });

  it("Ring-Last (Bosse/Level-Ups) bleibt im Ring-Cap", () => {
    const scene = new THREE.Scene();
    const ring = new SimEventRing(512);
    const fx = new FxLayer(scene, ring);
    for (let i = 0; i < 200; i++) {
      if (i % 2 === 0) ring.pushBoss(i, i % 6, 1600 + i, 1600 + i);
      else ring.pushLevelUp(i, 10 + i);
    }
    fx.update(1 / 60, makeCamera(50, 50));
    expect(fx.metrics.liveRings).toBeLessThanOrEqual(FX_RING_CAPACITY);
    expect(fx.metrics.renderedRings).toBeLessThanOrEqual(FX_CAP_DEFAULT.rings);
  });
});

describe("K3 Budget-Guard: Draw-Call-Vertrag ist lastunabhängig", () => {
  it("die Ebene hat genau 5 Attribut-Gruppen (Quads, Ringe, Decal, Licht, Todes-Funken), egal wie viele Effekte live sind", () => {
    const scene = new THREE.Scene();
    const ring = new SimEventRing(4096);
    const fx = new FxLayer(scene, ring);
    const groupsIdle = fx.group.children.length;
    for (let i = 0; i < 1000; i++) {
      ring.pushHit(i, i, 1600 + (i % 200), 1600 + (i % 120), 10);
    }
    fx.update(1 / 60, makeCamera(50, 50));
    // Vertragsänderung (Lane m11-render3d-vfx-bind-frost-flegel): +2 feste
    // Gruppen (Boden-Decal + additives Lichtband, je EIN Draw-Call = das
    // Briefing-Budget "Draw-Calls +≤2"). Im Leerlauf sind beide unsichtbar
    // (`visible = live > 0`) und kosten damit KEINEN Draw-Call.
    // K411: Todes-Funken sind eine feste 5. Gruppe (ein Draw-Call, lastunabhaengig).
    expect(groupsIdle).toBe(5);
    expect(fx.group.children.length).toBe(5);
    const groundMeshes = fx.group.children
      .flatMap((g) => g.children)
      .filter((o) => (o as THREE.Mesh).isMesh && o.name.startsWith("ground-fx"));
    expect(groundMeshes.length).toBe(2);
    for (const m of groundMeshes) expect(m.visible).toBe(false);
  });
});

describe("K3 Budget-Guard: Fern-LOD deckelt die Sichtweite", () => {
  it("Ereignisse jenseits lodFarM erzeugen KEINE gerenderte Instanz", () => {
    const scene = new THREE.Scene();
    const ring = new SimEventRing(512);
    const fx = new FxLayer(scene, ring);
    // Kamera/Anker bei (50,50); Ereignisse 40 m entfernt (> FX_LOD.farM, aktuell 32 m).
    for (let i = 0; i < 64; i++) {
      ring.pushHit(i, i, Math.round((50 + 40) * 32), Math.round(50 * 32), 10);
    }
    fx.update(1 / 60, makeCamera(50, 50));
    expect(fx.metrics.liveQuads).toBeGreaterThan(0);
    expect(fx.metrics.renderedQuads).toBe(0);
    expect(fx.metrics.lodSkippedQuads).toBeGreaterThan(0);
    expect(FX_LOD.farM).toBeLessThan(40);
  });
});

describe("K3 Budget-Guard: Elite-Rim-Dichte ist geklemmt", () => {
  it("ab ELITE_RIM_DENSITY_FULL wächst die Skalierung nicht weiter (500 = 5000 Gegner)", () => {
    const a = eliteRimDensityScale(ELITE_RIM_DENSITY_FULL);
    const b = eliteRimDensityScale(5000);
    expect(a.gainMul).toBe(b.gainMul);
    expect(a.pulseAmpMul).toBe(b.pulseAmpMul);
    // Vertrag: Dämpfung, nie Verstärkung; Gain bleibt im Near-White-Korridor.
    expect(b.gainMul).toBe(ELITE_RIM_DENSITY_GAIN_MUL);
    expect(b.gainMul).toBeLessThanOrEqual(1);
    expect(b.pulseAmpMul).toBeLessThanOrEqual(1);
  });

  it("unter DENSITY_START unverändert (kein Dämpfen der ruhigen Szene)", () => {
    const s = eliteRimDensityScale(40);
    expect(s.gainMul).toBe(1);
    expect(s.pulseAmpMul).toBe(1);
  });
});
