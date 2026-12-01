/**
 * m11-render3d-fx-lod-fenster (K6-Vertrag, eingeführt mit K3): das
 * Entfernungs-LOD-Fenster der Effekt-Ebene deckt das SICHTBARE Bodensband der
 * Spiel-Kamera (gemessen in K1: 9,98 … 24,84 m vor der Kamera), und die
 * Daempfung endet im Fernband auf einem Alpha-Boden statt auf 0.
 *
 * Pins (Vertrag, nicht Ist-Verhalten):
 * 1. Fenster: FX_LOD.farM >= gemessener Bildrand (24,84 m), nearM <= unterem
 *    Bildrand (9,98 m) — die LOD-Kante liegt NICHT im sichtbaren Bild.
 * 2. Sichtbarkeit: ein Effekt am Bildrand (24 m) und im Fernband (21 m) wird
 *    GERENDERT (renderedQuads 1, lodSkipped 0) und behaelt Alpha >= 0,4 der
 *    vollen Intensitaet (K3-Alpha-Boden), statt linear auf 0 zu laufen.
 * 3. Caps bleiben der Deckel: FX_CAP_DEFAULT 64/12 unveraendert und in der
 *    Simulation (Chaos-Strom) eingehalten.
 * 4. lodSkippedQuads-Vertrag: jenseits farM entfaellt die INSTANZ
 *    (lodSkippedQuads zaehlt), der Slot bleibt AKTIV und altert weiter
 *    (liveQuads zaehlt ihn), und rendered + capSkipped + lodSkipped = live.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SimEventRing, SIM_EVENT } from "../src/sim/events";
import {
  FX_CAP_DEFAULT,
  FX_INTENSITY,
  FX_LOD,
  FxLayer,
} from "../src/render3d/fx";

/** Bildrand-Distanzen der Spiel-Kamera (K1-Probe, gleicher Lauf). */
export const BORDER_NEAR_M = 9.98;
export const BORDER_FAR_M = 24.84;

function makeFx(options?: ConstructorParameters<typeof FxLayer>[2]): {
  fx: FxLayer;
  ring: SimEventRing;
} {
  const scene = new THREE.Scene();
  const ring = new SimEventRing(512);
  const fx = new FxLayer(scene, ring, options);
  return { fx, ring };
}

/** Kamera exakt ueber dem Anker: XZ-Distanz eines Punktes = Radius zur Kamera. */
function makeCamera(cx: number, cz: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(25, 16 / 9, 0.5, 300);
  cam.position.set(cx, 10, cz);
  cam.lookAt(cx, 0, cz - 1);
  cam.updateMatrixWorld();
  return cam;
}

/** Ein Treffer-Effekt in gegebener XZ-Distanz zum Kamera-Anker (50,50). */
function pushHitAt(ring: SimEventRing, distM: number, tick = 0): void {
  const x = Math.round((50 + distM) * 32);
  const y = Math.round(50 * 32);
  ring.pushHit(tick, 1, x, y, 0);
}

describe("K6 Fenster deckt das sichtbare Bodensband", () => {
  it("FX_LOD-Fenster reicht vom unteren bis zum gemessenen oberen Bildrand", () => {
    expect(FX_LOD.farM).toBeGreaterThanOrEqual(BORDER_FAR_M);
    expect(FX_LOD.nearM).toBeLessThanOrEqual(BORDER_NEAR_M + 0.1);
    // Fenster muss das sichtbare Band vollstaendig enthalten:
    expect(FX_LOD.farM - FX_LOD.nearM).toBeGreaterThanOrEqual(BORDER_FAR_M - BORDER_NEAR_M);
  });
});

describe("K6 Sichtbarkeit bis zum Bildrand + Alpha-Boden", () => {
  it("Effekt am Bildrand (24 m) wird gerendert (kein LOD-Skip)", () => {
    const { fx, ring } = makeFx();
    pushHitAt(ring, 24);
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    expect(fx.metrics.renderedQuads).toBe(1);
    expect(fx.metrics.lodSkippedQuads).toBe(0);
  });

  it("Alpha im Fernband faellt auf den Boden 0,4 — nicht auf 0", () => {
    // Referenz: gleicher Effekt direkt an der Kamera (LOD-Faktor 1).
    const near = makeFx();
    pushHitAt(near.ring, 0);
    near.fx.update(1 / 60, makeCamera(50, 50));
    const nearI = near.fx.quads.find((s) => s.active)!.effIntensity;

    const far = makeFx();
    pushHitAt(far.ring, 24); // raw LOD = 1 - 14/15 = 0,067
    far.fx.update(1 / 60, makeCamera(50, 50));
    const farSlot = far.fx.quads.find((s) => s.active)!;
    const ratio = farSlot.effIntensity / nearI;
    expect(ratio).toBeGreaterThanOrEqual(FX_LOD.minAlpha - 0.01);
    expect(ratio).toBeLessThanOrEqual(FX_LOD.minAlpha + 0.01);
    expect(farSlot.effIntensity).toBeGreaterThan(0);
  });

  it("Alpha-Boden ist der Hebel: lodMinAlpha 0 stellt das lineare Ausblenden wieder her", () => {
    const { fx, ring } = makeFx({ lodMinAlpha: 0 });
    pushHitAt(ring, 24);
    fx.update(1 / 60, makeCamera(50, 50));
    const slot = fx.quads.find((s) => s.active)!;
    // Ohne Boden bleibt am Bildrand fast nichts uebrig (das war der K1-Befund):
    expect(slot.effIntensity).toBeLessThan(FX_INTENSITY.hitBase * 0.1);
  });

  it("Fenster-Mitte blendet weiter ab (Boden erst im Fernband)", () => {
    const at = (d: number): number => {
      const { fx, ring } = makeFx();
      pushHitAt(ring, d);
      fx.update(1 / 60, makeCamera(50, 50));
      return fx.quads.find((s) => s.active)!.effIntensity;
    };
    expect(at(12)).toBeLessThan(at(0));
    expect(at(12)).toBeGreaterThan(at(24));
    expect(at(24)).toBeGreaterThan(0.3 * at(0)); // Boden haelt das Fernband sichtbar
  });
});

describe("K6 Caps bleiben der Deckel", () => {
  it("FX_CAP_DEFAULT unveraendert 64/12", () => {
    expect(FX_CAP_DEFAULT).toEqual({ quads: 64, rings: 12 });
  });

  it("Chaos-Strom (500 Ereignisse): renderedQuads <= 64, renderedRings <= 12", () => {
    const { fx, ring } = makeFx();
    for (let i = 0; i < 500; i++) {
      const a = i * 2.399963;
      const r = 2 + (i % 30); // 2..31 m, teils jenseits des Fensters
      const x = Math.round((50 + Math.cos(a) * r) * 32);
      const y = Math.round((50 + Math.sin(a) * r) * 32);
      if (i % 5 === 0) ring.pushDeath(i, i, x, y);
      else if (i % 25 === 0) ring.pushBoss(i, 0, x, y);
      else ring.pushHit(i, i, x, y, 10 + (i % 20));
    }
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    fx.update(1 / 60, cam);
    expect(fx.metrics.liveQuads).toBeGreaterThan(FX_CAP_DEFAULT.quads);
    expect(fx.metrics.renderedQuads).toBeLessThanOrEqual(FX_CAP_DEFAULT.quads);
    expect(fx.metrics.renderedRings).toBeLessThanOrEqual(FX_CAP_DEFAULT.rings);
  });
});

describe("K6 lodSkippedQuads-Vertrag", () => {
  it("jenseits farM: Instanz faellt weg, Slot bleibt aktiv und altert weiter", () => {
    const { fx, ring } = makeFx();
    pushHitAt(ring, 40); // > FX_LOD.farM
    const cam = makeCamera(50, 50);
    fx.update(1 / 60, cam);
    expect(fx.metrics.renderedQuads).toBe(0);
    expect(fx.metrics.lodSkippedQuads).toBe(1);
    const slot = fx.quads.find((s) => s.active);
    expect(slot).toBeDefined();
    expect(slot!.kind).toBe(SIM_EVENT.HIT);
    const ageAfterFirst = slot!.age;
    fx.update(0.05, cam);
    expect(slot!.age).toBeGreaterThan(ageAfterFirst);
    expect(fx.metrics.lodSkippedQuads).toBe(1);
  });

  it("Bilanz: rendered + capSkipped + lodSkipped = live (Cap und LOD ueberschneiden sich nicht)", () => {
    const { fx, ring } = makeFx({ capQuads: 8 });
    for (let i = 0; i < 60; i++) {
      const r = 2 + (i % 28);
      pushHitAt(ring, r, i);
    }
    fx.update(1 / 60, makeCamera(50, 50));
    const m = fx.metrics;
    expect(m.renderedQuads + m.capSkippedQuads + m.lodSkippedQuads).toBe(m.liveQuads);
  });
});
