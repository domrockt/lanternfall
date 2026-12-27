/**
 * KARTE K507: Kleine Ringe, wenn Spielfigur oder Gegner durch eine Pfuetze
 * gehen. Dauer 0,5 s, hoechstens 12 gleichzeitig, EIN InstancedMesh (1 Draw).
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { inPfuetzeAt } from "./nassheit";
import type { WatenSim } from "./waten";

export const PFUETZE_RING_MAX = 12;
export const PFUETZE_RING_TTL_S = 0.5;
const SPAWN_ABSTAND_S = 0.16;

interface RingSlot {
  active: boolean;
  x: number; y: number; z: number;
  age: number;
  seed: number;
}

function makePfuetzeRingTexture(): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = ((x + 0.5) / S) * 2 - 1;
      const v = ((y + 0.5) / S) * 2 - 1;
      const r = Math.hypot(u, v);
      // Weicher schmaler Ring (kein harter Rand), aussen auslaufend.
      const inner = Math.min(1, Math.max(0, (r - 0.80) / 0.10));
      const outer = Math.min(1, Math.max(0, (1.0 - r) / 0.12));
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

export class PfuetzenRinge {
  readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly slots: RingSlot[] = [];
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();
  private lastT = -1;
  private lastPX = 0;
  private lastPZ = 0;
  private hasLastP = false;
  private lastSpawnP = -1;
  private readonly lastSpawnE = new Float32Array(64);
  private readonly hasLastE = new Uint8Array(64);
  private cursor = 0;
  private spawned = 0;

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({
      map: makePfuetzeRingTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      color: 0xffffff,
      opacity: 0.42,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.mat.name = "ort-pfuetze-ring";
    this.mesh = new THREE.InstancedMesh(geo, this.mat, PFUETZE_RING_MAX);
    this.mesh.name = "ort-pfuetze-ringe";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    for (let i = 0; i < PFUETZE_RING_MAX; i++) {
      this.slots.push({ active: false, x: 0, y: 0, z: 0, age: 0, seed: i });
    }
  }

  private spawn(x: number, y: number, z: number): void {
    let slot: RingSlot | null = null;
    for (const s of this.slots) if (!s.active) { slot = s; break; }
    if (!slot) {
      // Alle 12 belegt: aeltesten Ring ersetzen (nie mehr als 12 gleichzeitig).
      slot = this.slots[this.cursor % PFUETZE_RING_MAX];
      this.cursor++;
    }
    slot.active = true;
    slot.x = x; slot.y = y; slot.z = z;
    slot.age = 0;
    slot.seed = this.spawned++;
  }

  /** Aktualisiert die Ringe; heightAt liefert die Bodenhoehe in Weltmetern. */
  update(
    ort: OrtDef,
    sim: WatenSim,
    time: number,
    heightAt: (wx: number, wz: number) => number,
  ): void {
    if (time < this.lastT - 0.01) {
      for (const s of this.slots) s.active = false;
      this.hasLastP = false;
      this.hasLastE.fill(0);
      this.lastSpawnP = -1;
      this.lastT = -1;
    }
    const dt = this.lastT < 0 ? 0 : Math.max(0, Math.min(0.1, time - this.lastT));
    this.lastT = time;
    for (const s of this.slots) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= PFUETZE_RING_TTL_S) s.active = false;
    }
    // Spielfigur: nur wenn sie sich durch eine Pfuetze bewegt.
    const px = sim.playerX, pz = sim.playerZ;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) {
      this.hasLastP = false;
    } else {
      if (!this.hasLastP) {
        this.lastPX = px; this.lastPZ = pz; this.hasLastP = true;
      } else {
        const moved = Math.hypot(px - this.lastPX, pz - this.lastPZ);
        const speed = dt > 1e-4 ? moved / dt : 0;
        if (moved > 3.0) {
          // Teleport/Neustart: kein Ring.
          this.lastPX = px; this.lastPZ = pz;
        } else if (speed > 0.3 && moved > 0.002) {
          if (inPfuetzeAt(ort, px, pz) && (this.lastSpawnP < 0 || time - this.lastSpawnP >= SPAWN_ABSTAND_S)) {
            this.spawn(px, heightAt(px, pz), pz);
            this.lastSpawnP = time;
          }
        }
        if (moved > 0.002) { this.lastPX = px; this.lastPZ = pz; }
      }
    }
    // Gegner: dieselbe Pfuetzen-Abfrage, je Gegner ein Mindestabstand.
    const n = Math.min(sim.count, 64);
    for (let i = 0; i < n; i++) {
      const ex = sim.x[i], ez = sim.z[i];
      if (!Number.isFinite(ex) || !Number.isFinite(ez)) continue;
      const speed = Math.hypot(sim.vx[i] ?? 0, sim.vz[i] ?? 0);
      if (speed <= 0.25) continue;
      if (!this.hasLastE[i] || time - this.lastSpawnE[i] >= SPAWN_ABSTAND_S) {
        if (inPfuetzeAt(ort, ex, ez)) {
          this.spawn(ex, heightAt(ex, ez), ez);
          this.hasLastE[i] = 1;
          this.lastSpawnE[i] = time;
        }
      }
    }
    // Instanzen schreiben (hoechstens 12).
    let count = 0;
    for (const s of this.slots) {
      if (!s.active) continue;
      const t = Math.min(1, s.age / PFUETZE_RING_TTL_S);
      const rad = 0.12 + 0.30 * t;
      this.tmpP.set(s.x, s.y + 0.018, s.z);
      this.tmpS.set(rad * 2, 1, rad * 2);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      this.mesh.setMatrixAt(count, this.tmpM);
      const a = (1 - t) * 0.85;
      this.tmpC.setRGB(0.52 * a, 0.58 * a, 0.64 * a);
      this.mesh.setColorAt(count, this.tmpC);
      count++;
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
