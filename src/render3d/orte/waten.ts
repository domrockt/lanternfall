/**
 * KARTE K376: Waten im Teich.
 * - Wasser ist halb durchsichtig (OrtField), Beine unter der Wasserlinie
 *   werden dadurch dunkler.
 * - Schmaler heller Ring am Bein (je watender Figur).
 * - Zwei Wellenringe beim Gehen; alle Ringe aller Figuren zeichnet EIN
 *   InstancedMesh in genau einem Zeichenaufruf.
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { worldToLocal } from "./ortGeometry";
import { heightAtLocal } from "./hoehe";

/** Wasseroberflaeche des Friedhofsteichs (friedhof.fest.json water[0].surfaceY). */
export const ORT_WASSER_Y = -0.55;

export const WATEN_MAX_FIGUREN = 64;
export const WATEN_RING_KAPAZITAET = WATEN_MAX_FIGUREN * 3;

export interface WatenSim {
  playerX: number;
  playerZ: number;
  count: number;
  x: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vz: Float32Array;
}

/** Steht die Figur im Teich (Wasserlinie ueber dem Boden)? */
export function watenAt(ort: OrtDef, wx: number, wz: number): { waten: boolean; y: number } {
  const l = worldToLocal(ort, wx, wz);
  for (const w of ort.water) {
    if (w.shape !== "ellipse") continue;
    const rx = Math.max(1e-4, w.w * 0.5), rz = Math.max(1e-4, w.d * 0.5);
    const q = Math.hypot((l.x - w.x) / rx, (l.z - w.z) / rz);
    if (q > 1.06) continue;
    const gh = heightAtLocal(l.x, l.z);
    if (gh < w.surfaceY - 0.02) return { waten: true, y: w.surfaceY };
  }
  return { waten: false, y: 0 };
}

function makeRingTexture(): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1;
      const v = (y + 0.5) / S * 2 - 1;
      const r = Math.hypot(u, v);
      // K376 R1: schmaler Ring (2 cm Band bei r=0,36 m), nach aussen auslaufend.
      const inner = Math.min(1, Math.max(0, (r - 0.94) / 0.02));
      const outer = Math.min(1, Math.max(0, (1.0 - r) / 0.04));
      const a = Math.min(inner, outer);
      const o = (y * S + x) * 4;
      data[o] = 255; data[o + 1] = 255; data[o + 2] = 255;
      data[o + 3] = Math.round(a * a * 255);
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class WatenRinge {
  readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({
      map: makeRingTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      color: 0xffffff,
      opacity: 0.72,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.mat.name = "ort-waten-ring";
    this.mesh = new THREE.InstancedMesh(geo, this.mat, WATEN_RING_KAPAZITAET);
    this.mesh.name = "ort-waten-ringe";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
  }

  private push(wx: number, y: number, wz: number, radius: number, r: number, g: number, b: number): void {
    if (this.mesh.count >= WATEN_RING_KAPAZITAET) return;
    this.tmpP.set(wx, y + 0.004, wz);
    this.tmpS.set(radius * 2, 1, radius * 2);
    this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
    this.mesh.setMatrixAt(this.mesh.count, this.tmpM);
    this.tmpC.setRGB(r, g, b);
    this.mesh.setColorAt(this.mesh.count, this.tmpC);
    this.mesh.count++;
  }

  /** Aktualisiert alle Ringe in einem Durchgang (0 Allokationen). */
  update(ort: OrtDef, sim: WatenSim, time: number): void {
    this.mesh.count = 0;
    const wasserY = ort.water[0]?.surfaceY ?? ORT_WASSER_Y;
    const add = (wx: number, wz: number, vx: number, vz: number, seed: number) => {
      const w = watenAt(ort, wx, wz);
      if (!w.waten) return;
      // Schmaler dunkelblauer Ring am Bein (wie Wasser, dezent).
      this.push(wx, w.y, wz, 0.36, 0.055, 0.085, 0.115);
      const speed = Math.hypot(vx, vz);
      if (speed > 0.25) {
        // Zwei Wellenringe beim Gehen (versetzte Phase, nach aussen laufend).
        for (let k = 0; k < 2; k++) {
          const phase = (time * 0.75 + seed * 0.37 + k * 0.5) % 1;
          const rad = 0.42 + 0.62 * phase;
          const a = (1 - phase) * 0.85;
          this.push(wx, w.y, wz, rad, 0.068 * a, 0.102 * a, 0.136 * a);
        }
      }
      void wasserY;
    };
    add(sim.playerX, sim.playerZ, 0, 0, 0);
    const n = Math.min(sim.count, WATEN_MAX_FIGUREN);
    for (let i = 0; i < n; i++) {
      add(sim.x[i], sim.z[i], sim.vx[i], sim.vz[i], i + 1);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
