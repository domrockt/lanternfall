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

  /**
   * Reviewer-Befund K6: 24,84 m ist der Bildrand in der MITTE. Der sichtbare
   * BODEN-ECKPUNKT (NDC ±1/1) liegt weiter weg, weil die obere Bildkante bei
   * NDC x ≠ 0 hinter der Mitte liegt. Dieser Test rechnet die Eckdistanz aus
   * dem echten Kamera-Modell (CAM_SETUP.game) fuer die Ziel-Viewports — die
   * LOD-Hartkante MUSS dahinter liegen, sonst schneidet sie (mit Alpha-Boden
   * 0,5) sichtbar in die Bildecken.
   */
  it("Fernkante liegt hinter dem Boden-ECKPUNKT des Bildes (16:9 und 780x360)", () => {
    const corner = (aspect: number): number => {
      const tilt = (50 * Math.PI) / 180;
      const dist = 25;
      const lift = 0.6;
      const eyeY = Math.sin(tilt) * dist;
      const eyeZ = -Math.cos(tilt) * dist;
      const target = [0, lift, 0];
      const sub = (a: number[], b: number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const norm = (a: number[]): number[] => {
        const l = Math.hypot(a[0], a[1], a[2]);
        return [a[0] / l, a[1] / l, a[2] / l];
      };
      const fwd = norm(sub(target, [0, eyeY, eyeZ]));
      const cross = (a: number[], b: number[]): number[] => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
      const right = norm(cross(fwd, [0, 1, 0]));
      const up = cross(right, fwd);
      const tanY = Math.tan((25 * Math.PI) / 360);
      const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      // NDC y=1 (obere Kante) am NDC x=±1 (Bildecke) auf dem BODEN (y=0 —
      // der Glow-Mittelpunkt liegt 0,7 m hoeher und trifft den Rand 1 m
      // frueher, das ist die K1-Probe mit 24,84 m). x skaliert mit der Tiefe
      // (Kamera blickt geradeaus, fwd.x = 0) — deshalb exakt einsetzbar.
      let prev = 0;
      for (let dz = 0.5; dz <= 60; dz += 0.02) {
        const depth = fwd[1] * (0 - eyeY) + fwd[2] * dz;
        const x = depth * tanY * aspect;
        const v = [x, 0 - eyeY, dz];
        const ndcY = dot(v, up) / (depth * tanY);
        if (prev < 1 && ndcY >= 1) return Math.hypot(x, dz);
        prev = ndcY;
      }
      return Infinity;
    };
    const c169 = corner(16 / 9);
    const c780 = corner(780 / 360);
    // Referenz-Groessen (Boden-Ecke, reviewer-Befund): 28,6 m / 29,9 m.
    expect(c169).toBeGreaterThan(28.2);
    expect(c169).toBeLessThan(29.0);
    expect(c780).toBeGreaterThan(29.5);
    expect(c780).toBeLessThan(30.2);
    // Der Vertrag: die Hartkante liegt HINTER beiden Ecken.
    expect(FX_LOD.farM).toBeGreaterThan(c169 + 1);
    expect(FX_LOD.farM).toBeGreaterThan(c780 + 1);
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
    pushHitAt(far.ring, 24); // raw LOD = 1 - 14/22 = 0,364 -> Boden greift
    far.fx.update(1 / 60, makeCamera(50, 50));
    const farSlot = far.fx.quads.find((s) => s.active)!;
    const ratio = farSlot.effIntensity / nearI;
    expect(ratio).toBeGreaterThanOrEqual(FX_LOD.minAlpha - 0.01);
    expect(ratio).toBeLessThanOrEqual(FX_LOD.minAlpha + 0.01);
    expect(farSlot.effIntensity).toBeGreaterThan(0);
  });

  it("Alpha-Boden ist der Hebel: lodMinAlpha 0 stellt das lineare Ausblenden wieder her", () => {
    const withFloor = makeFx();
    pushHitAt(withFloor.ring, 24);
    withFloor.fx.update(1 / 60, makeCamera(50, 50));
    const floorI = withFloor.fx.quads.find((s) => s.active)!.effIntensity;

    const linear = makeFx({ lodMinAlpha: 0 });
    pushHitAt(linear.ring, 24);
    linear.fx.update(1 / 60, makeCamera(50, 50));
    const linearI = linear.fx.quads.find((s) => s.active)!.effIntensity;

    // Ohne Boden bleibt am Bildrand nur der lineare Rest (bei 24 m von 10..32:
    // 14/22 = 0,64 Daempfung, also 36 % Rest); mit Boden ist es > 2x heller.
    // Zusaetzlich absolut gepinnt: der lineare Rest liegt unter 20 % der
    // Nahreferenz (bei 0 m: voll) — die alte 10-%-Zusage war an farM 25
    // gebunden (reviewer K6).
    expect(linearI).toBeGreaterThan(0);
    expect(linearI).toBeLessThan(floorI * 0.75);
    expect(linearI).toBeLessThan(FX_INTENSITY.hitBase * 0.4);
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

describe("K6 Grenzfaelle (reviewer K6)", () => {
  it("lodMinAlpha NaN faellt auf den Default zurueck (kein NaN im Alpha)", () => {
    const { fx, ring } = makeFx({ lodMinAlpha: Number.NaN });
    pushHitAt(ring, 24);
    fx.update(1 / 60, makeCamera(50, 50));
    const slot = fx.quads.find((s) => s.active)!;
    expect(Number.isFinite(slot.effIntensity)).toBe(true);
    expect(slot.effIntensity).toBeGreaterThan(FX_INTENSITY.hitBase * FX_LOD.minAlpha * 0.9);
    expect(Number.isFinite(fx.quadColArray[3])).toBe(true);
  });

  it("lodFarM == lodNearM: kein NaN/Infinity, Instanz bleibt auf dem Boden", () => {
    const { fx, ring } = makeFx({ lodNearM: 20, lodFarM: 20 });
    pushHitAt(ring, 20);
    expect(() => fx.update(1 / 60, makeCamera(50, 50))).not.toThrow();
    const slot = fx.quads.find((s) => s.active)!;
    expect(Number.isFinite(slot.effIntensity)).toBe(true);
    expect(slot.effIntensity).toBeGreaterThan(0);
    expect(fx.metrics.renderedQuads).toBe(1);
  });

  it("exakt auf farM wird noch gerendert, knapp dahinter nicht (Kante ist >)", () => {
    const atFar = makeFx();
    pushHitAt(atFar.ring, FX_LOD.farM);
    atFar.fx.update(1 / 60, makeCamera(50, 50));
    expect(atFar.fx.metrics.renderedQuads).toBe(1);
    expect(atFar.fx.metrics.lodSkippedQuads).toBe(0);

    const beyond = makeFx();
    pushHitAt(beyond.ring, FX_LOD.farM + 0.5);
    beyond.fx.update(1 / 60, makeCamera(50, 50));
    expect(beyond.fx.metrics.renderedQuads).toBe(0);
    expect(beyond.fx.metrics.lodSkippedQuads).toBe(1);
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
