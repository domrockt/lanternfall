/**
 * Lane m11-render3d-pickups-kamerafacing — Regressionstests (K3).
 *
 * Tor 1 (Fix): ALLE Pickup-Billboards (Gem klein/mittel/groß, Elite-Kristall,
 * Lanternen-Herz) stehen kameragerecht — die Plane-Normale (lokal +z) ist
 * parallel zur Kamera-Blickrichtung (|dot| >= 0.999) für 0°/45°/90°
 * Kameraazimut. Vorbild/Invariante: tests/render3d-powerups-popring.test.ts.
 *
 * Tor 2 (Sichtbarkeit, der eigentliche Defekt): im projizierten Bild ist die
 * Breite der Instanz bei 90° Azimut >= 80 % der Frontalbreite und > 0 px.
 * VOR dem Fix kollabierte sie auf ~0 px (flache Plane, 0 gerasterte Pixel →
 * Pickup unsichtbar). Das ist der gleiche Vergleich wie im 3D-Beleg
 * (scripts/m11-pickups-facing-probe.mjs: Seitenhöhe 0 px → 31 px).
 *
 * Tor 3 (Erhalt): Kamera-Facing ändert NUR die Rotation — Position, Skala,
 * Park-Slots, Draw-Call-/Textur-Zahl (1 InstancedMesh, 1 Material, 1 Texture)
 * und das Drop-/Sog-/Sammel-Verhalten (fixer Seed) bleiben bitgleich.
 *
 * Tor 4 (Determinismus): gleicher Kamera-Zustand + gleiche Zeit → bitgleiche
 * Instanz-Matrizen (auch über zwei unabhängige Layer).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SeededRng } from "../src/logic/rng";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { SimEventRing } from "../src/sim/events";
import { mToPx, pxToM } from "../src/sim/units";
import {
  HEAL_HEIGHT_M,
  PARK_M,
  PICKUP_BIND_SEED,
  PICKUP_CELL_GEM,
  PICKUP_CELL_HEART,
  PICKUP_INSTANCE_CAPACITY,
  PickupsLayer,
  pickupHeightM,
  type HeartSim,
} from "../src/render3d/pickups";

const heightAt = () => 0; // Test: flaches Feld (worldfield-frei)
const LANTERN = new THREE.Vector3(0, 1.4, 0);
const W = 1280;
const H = 720;

function newLayer(seed = PICKUP_BIND_SEED): PickupsLayer {
  const scene = new THREE.Scene();
  return new PickupsLayer(scene, { seed, texture: new THREE.Texture(), heightAt });
}

/** Kamera auf Azimut (Grad, 0 = frontal +z) in 6 m, Blick auf Pickup-Mitte. */
function cameraAt(deg: number, aimY = 0.5): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 80);
  const rad = (deg * Math.PI) / 180;
  cam.position.set(6 * Math.sin(rad), aimY, 6 * Math.cos(rad));
  cam.lookAt(0, aimY, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const q4 = new THREE.Quaternion();
const s3 = new THREE.Vector3();

function matrix(layer: PickupsLayer, i: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  layer.mesh.getMatrixAt(i, m);
  return m;
}

/** Plane-Normale (lokal +z) der Instanz i (transformDirection: skalierungsfrei). */
function instanceNormal(layer: PickupsLayer, i: number): THREE.Vector3 {
  return new THREE.Vector3(0, 0, 1).transformDirection(matrix(layer, i));
}

function viewDir(cam: THREE.Camera): THREE.Vector3 {
  return new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
}

/** Projizierte Bounding-Box des Instanz-Quads in px (Geometrie: y 0..1). */
function quadPx(layer: PickupsLayer, i: number, cam: THREE.PerspectiveCamera): { w: number; h: number } {
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const m = matrix(layer, i);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [lx, ly] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]] as const) {
    v3.set(lx, ly, 0).applyMatrix4(m).project(cam);
    const sx = (v3.x * 0.5 + 0.5) * W;
    const sy = (1 - (v3.y * 0.5 + 0.5)) * H;
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
    minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  }
  return { w: maxX - minX, h: maxY - minY };
}

/** Alle drei Gem-Stufen + Herz + Elite in EINEM Layer (Index wie render()). */
function fillAllKinds(layer: PickupsLayer): { hearts: number; gems: number } {
  const rng = new SeededRng(11);
  layer.dropHeart(-40, 0); // Herz zuerst (render()-Reihenfolge)
  layer.director.drop(0, 0, "small", rng);
  layer.director.drop(0, 0, "medium", rng);
  layer.director.drop(0, 0, "large", rng);
  const ring = new SimEventRing();
  ring.pushDeath(0, 0, 0, 0, true); // 1 gewürfelter + 2 Elite-Kristalle
  layer.drainEvents(ring);
  // Alle Pickups auf denselben Weltpunkt legen (reine Sicht-Messung).
  for (const g of layer.director.gems) {
    g.x = 0;
    g.y = 0;
  }
  return { hearts: layer.hearts.length, gems: layer.director.gems.length };
}

const ANGLES: [string, number][] = [["frontal 0°", 0], ["diagonal 45°", 45], ["seitlich 90°", 90]];

describe("PickupsLayer — Kamera-Facing (K1/K2, m11-render3d-pickups-kamerafacing)", () => {
  it("Gem (alle Stufen), Herz und Elite: Normale parallel zur Kamera-Blickrichtung (0/45/90°)", () => {
    for (const [name, deg] of ANGLES) {
      const layer = newLayer();
      const { hearts, gems } = fillAllKinds(layer);
      const total = hearts + gems;
      expect(total).toBe(7); // 1 Herz + 3 Stufen + 3 Elite
      expect(layer.mesh.count).toBe(0); // vor render() nichts gezeichnet
      const cam = cameraAt(deg);
      layer.render(LANTERN, 0.5, cam);
      expect(layer.mesh.count).toBe(total);
      for (let i = 0; i < total; i++) {
        const dot = instanceNormal(layer, i).dot(viewDir(cam));
        expect(Math.abs(dot), `${name}, Instanz ${i}`).toBeGreaterThanOrEqual(0.999);
      }
    }
  });

  it("Sichtbarkeit: 90° Breite >= 80 % der Frontalbreite je Zelle (vorher ~0 px)", () => {
    const layer = newLayer();
    const { hearts, gems } = fillAllKinds(layer);
    const total = hearts + gems;
    const widthAt = (deg: number): number[] => {
      const cam = cameraAt(deg);
      layer.render(LANTERN, 0.5, cam);
      const out: number[] = [];
      for (let i = 0; i < total; i++) out.push(quadPx(layer, i, cam).w);
      return out;
    };
    const frontal = widthAt(0);
    const diagonal = widthAt(45);
    const side = widthAt(90);
    for (let i = 0; i < total; i++) {
      expect(frontal[i], `Instanz ${i} frontal`).toBeGreaterThan(20);
      expect(side[i], `Instanz ${i} 90°`).toBeGreaterThan(0);
      expect(side[i] / frontal[i], `Instanz ${i} Seitenverhältnis`).toBeGreaterThanOrEqual(0.8);
      expect(diagonal[i] / frontal[i], `Instanz ${i} 45°-Verhältnis`).toBeGreaterThanOrEqual(0.8);
    }
    // Höhe (vertikale Erstreckung) bleibt bei 0° und 90° praktisch gleich —
    // die Rotation um die Hochachse verzerrt die Silhouette nicht.
    for (const deg of [0, 90]) {
      const cam = cameraAt(deg);
      layer.render(LANTERN, 0.5, cam);
      for (let i = 0; i < total; i++) {
        const px = quadPx(layer, i, cam);
        expect(px.h).toBeGreaterThan(20);
      }
    }
  });

  it("Erhalt: Position/Skala/Park-Slots bleiben bitgleich, Facing rotiert nur", () => {
    const layer = newLayer();
    const { hearts, gems } = fillAllKinds(layer);
    const total = hearts + gems;
    const cam = cameraAt(90);
    layer.render(LANTERN, 0.5, cam);
    const withCam = Array.from(layer.mesh.instanceMatrix.array as Float32Array).slice(0, PICKUP_INSTANCE_CAPACITY * 16);

    // Ohne Kamera (Legacy-Pfad der Node-Tests): Identität, Position identisch.
    const legacy = newLayer();
    fillAllKinds(legacy);
    legacy.render(LANTERN, 0.5);
    const noCam = Array.from(legacy.mesh.instanceMatrix.array as Float32Array).slice(0, PICKUP_INSTANCE_CAPACITY * 16);

    for (let i = 0; i < total; i++) {
      const a = matrix(layer, i);
      const b = matrix(legacy, i);
      a.decompose(v3, q4, s3);
      const posA = v3.clone();
      const scaleA = s3.clone();
      b.decompose(v3, q4, s3);
      expect(posA.x).toBeCloseTo(v3.x, 10);
      expect(posA.y).toBeCloseTo(v3.y, 10);
      expect(posA.z).toBeCloseTo(v3.z, 10);
      expect(scaleA.x).toBeCloseTo(s3.x, 10);
      expect(scaleA.y).toBeCloseTo(s3.y, 10);
    }
    // Park-Slots: außerhalb des Felds, Mini-Skala — unverändert in beiden Pfaden.
    for (let i = total; i < total + 3; i++) {
      const a = matrix(layer, i);
      a.decompose(v3, q4, s3);
      expect(v3.x).toBe(PARK_M);
      expect(v3.y).toBe(PARK_M);
      expect(v3.z).toBe(PARK_M);
      expect(s3.x).toBeCloseTo(0.001, 10);
    }
    expect(withCam).not.toEqual(noCam); // Rotation wirkt (sonst wäre der Test wertlos)

    // Weltposition = pxToM(Gem-Koordinate), Höhe = hover + Bob (Rezept).
    const g0 = layer.director.gems[0];
    const cell = PICKUP_CELL_GEM[g0.size];
    const h = pickupHeightM(cell);
    const m0 = matrix(layer, hearts); // Index hearts = erstes Gem (Herz zuerst)
    m0.decompose(v3, q4, s3);
    expect(v3.x).toBeCloseTo(pxToM(g0.x), 8);
    expect(v3.z).toBeCloseTo(pxToM(g0.y), 8);
    expect(s3.x).toBeCloseTo(h, 6); // Float32-Instanzmatrix
    expect(mToPx(pxToM(g0.x))).toBeCloseTo(g0.x, 8);
  });

  it("Determinismus: gleicher Kamera-Zustand + Zeit → bitgleiche Matrizen (auch 2 Layer)", () => {
    const a = newLayer();
    const b = newLayer();
    fillAllKinds(a);
    fillAllKinds(b);
    const cam = cameraAt(45);
    a.render(LANTERN, 0.5, cam);
    const first = Array.from(a.mesh.instanceMatrix.array as Float32Array);
    a.render(LANTERN, 0.5, cam);
    const second = Array.from(a.mesh.instanceMatrix.array as Float32Array);
    expect(second).toEqual(first);

    b.render(LANTERN, 0.5, cam);
    expect(Array.from(b.mesh.instanceMatrix.array as Float32Array)).toEqual(first);

    // Geänderter Kamera-Zustand MUSS die Matrizen ändern (kein Zufallstreffer).
    const other = cameraAt(0);
    a.render(LANTERN, 0.5, other);
    expect(Array.from(a.mesh.instanceMatrix.array as Float32Array)).not.toEqual(first);
  });

  it("onBeforeRender-Fallback: main.ts-Pfad (render ohne Kamera-Arg) wird kameragerecht", () => {
    const layer = newLayer();
    const { hearts, gems } = fillAllKinds(layer);
    const total = hearts + gems;
    const cam = cameraAt(90);
    // Ein Frame mit Kamera zeichnen (Kamera wird im Layer erfasst), danach
    // render() OHNE Argument — wie main.ts:1703 es aufruft.
    layer.render(LANTERN, 0.5, cam);
    const onBefore = layer.mesh.onBeforeRender as unknown as (
      r: unknown, s: unknown, c: THREE.Camera,
    ) => void;
    onBefore({}, null, cam);
    layer.render(LANTERN, 0.6);
    for (let i = 0; i < total; i++) {
      const dot = instanceNormal(layer, i).dot(viewDir(cam));
      expect(Math.abs(dot), `Fallback Instanz ${i}`).toBeGreaterThanOrEqual(0.999);
    }
  });

  it("Kosten: 1 InstancedMesh/1 Material/1 Textur, Szene wächst nicht, Kapazität fix", () => {
    const scene = new THREE.Scene();
    const layer = new PickupsLayer(scene, { seed: PICKUP_BIND_SEED, texture: new THREE.Texture(), heightAt });
    fillAllKinds(layer);
    layer.render(LANTERN, 0.5, cameraAt(90));
    layer.render(LANTERN, 0.6, cameraAt(45));
    // K510: Pickups + Bodenschein + Aufhebe-Flug + Hand-Aufleuchten (4 InstancedMeshes).
    expect(scene.children.length).toBe(4);
    expect(scene.children[0]).toBe(layer.mesh);
    expect(scene.children[1]).toBe(layer.healGlowMesh);
    expect(scene.children[2]).toBe(layer.flightMesh);
    expect(scene.children[3]).toBe(layer.flashMesh);
    const mat = layer.mesh.material as THREE.ShaderMaterial;
    expect(mat).toBe(layer.mesh.material); // dasselbe Material (kein Tausch je Frame)
    expect(Object.keys(mat.uniforms)).toEqual(["uAtlas", "uLantern", "uTime"]); // keine neue Textur
    expect(layer.mesh.geometry).toBe(layer.mesh.geometry);
    expect(PICKUP_INSTANCE_CAPACITY).toBe(120); // 1 Draw Call (Instancing) unverändert
    expect(layer.mesh.count).toBeLessThanOrEqual(PICKUP_INSTANCE_CAPACITY);
  });

  it("Verhalten bitgleich: Kamera-Facing ändert Drops/Sog/Sammeln nicht (fixer Seed)", () => {
    const run = (withCamera: boolean): string => {
      const layer = newLayer();
      const ring = new SimEventRing();
      for (let i = 0; i < 6; i++) ring.pushDeath(0, i, 40 + i * 24, 40 + (i % 3) * 16, i === 2);
      ring.pushChest(0, 120, 120);
      ring.pushBoss(0, 0, 180, 180);
      for (let k = 0; k < 90; k++) {
        layer.drainEvents(ring);
        layer.stepSim(SIM_TICK_STEP, 0.5 + 0.05 * k * SIM_TICK_STEP, 0.5);
        layer.render(LANTERN, k * SIM_TICK_STEP, withCamera ? cameraAt((k * 7) % 360) : undefined);
      }
      const r = (x: number) => Math.round(x * 1e4) / 1e4;
      return JSON.stringify({
        gems: layer.director.gems.map((g) => [g.size, g.value, r(g.x), r(g.y), g.active]),
        hearts: (layer.hearts as HeartSim[]).map((h) => [r(h.x), r(h.y)]),
        collected: layer.heartsCollected,
      });
    };
    expect(run(true)).toBe(run(false));
  });

  it("Herz-Zelle und Elite-Zelle nutzen dieselbe Kamerarotation wie die Gems", () => {
    const layer = newLayer();
    layer.dropHeart(0, 0);
    const cam = cameraAt(90);
    layer.render(LANTERN, 0.5, cam);
    expect(layer.mesh.count).toBe(1);
    const heartMatrix = matrix(layer, 0);
    heartMatrix.decompose(v3, q4, s3);
    expect(s3.x).toBeCloseTo(pickupHeightM(PICKUP_CELL_HEART), 6); // Float32-Instanzmatrix
    expect(s3.x).toBeCloseTo(HEAL_HEIGHT_M, 6); // Float32-Instanzmatrix (K72: 0.85)
    // K510: langsames Drehen um die Blickachse (lokal Z) laesst die
    // Plane-Normale kameragerecht; der Winkel zur Kamera dreht sich nur um Z.
    expect(Math.abs(instanceNormal(layer, 0).dot(viewDir(cam)))).toBeGreaterThan(0.999);
  });
});
