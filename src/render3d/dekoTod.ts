/**
 * K207: Todes-Sturz der Flieger (bat, reaper_bat, harpy, gargoyle, crow).
 *
 * Der tiefste Punkt der verformten Haut faellt mit 9,8 m/s2 bis zum Boden,
 * prallt klein zurueck, bleibt liegen (0,55 s) und loest sich dann auf (0,3 s).
 * Der Aufprall erzeugt Staub und Steinbrocken. Die reine Fallkurve ist als
 * Funktion exportiert, damit sie ohne Browser testbar ist.
 */
import * as THREE from "three";
import { SmokeSystem } from "./effekte/particles";

export const TOD_G = 9.8;
export const TOD_BOUNCE_H = 0.05;
export const TOD_BOUNCE_S = 0.14;
export const TOD_HOLD_S = 0.55;
export const TOD_DISSOLVE_S = 0.3;
/** Gesamtlebensdauer eines Todes im Sim-Ring (Fall + Rueckprall + Liegen + Aufloesen). */
export const TOD_RING_S = 2.2;

/** Zeit bis zum ersten Bodenkontakt des tiefsten Punkts (s). */
export function todImpactTime(h0: number): number {
  if (!(h0 > 0)) return 0;
  return Math.sqrt((2 * h0) / TOD_G);
}

/**
 * Soll-Hoehe des tiefsten Punkts der verformten Haut ueber dem Boden (m).
 * Vor dem Aufprall freier Fall aus h0, danach ein kleiner Rueckprall, dann 0.
 */
export function todMinHeight(h0: number, age: number): number {
  const start = Math.max(0, h0);
  const tHit = todImpactTime(start);
  if (age <= tHit) {
    const t = Math.max(0, age);
    return Math.max(0, start - 0.5 * TOD_G * t * t);
  }
  const tb = age - tHit;
  if (tb < TOD_BOUNCE_S) {
    const u = tb / TOD_BOUNCE_S;
    return Math.min(TOD_BOUNCE_H, start * 0.22) * Math.sin(Math.PI * u) * (1 - 0.35 * u);
  }
  return 0;
}

/** Beginn des Aufloesens: nach Rueckprall + 0,8 s Liegen. */
export function todDissolveStart(h0: number): number {
  return todImpactTime(Math.max(0, h0)) + TOD_BOUNCE_S + TOD_HOLD_S;
}

export function todDissolve(h0: number, age: number): number {
  const start = todDissolveStart(h0);
  return Math.min(1, Math.max(0, (age - start) / TOD_DISSOLVE_S));
}

/** Staubwolken + Steinbrocken am Aufprallort (kleiner fester Pool). */
export class TodImpactLayer {
  readonly group = new THREE.Group();
  private readonly dust: SmokeSystem;
  private readonly shards: THREE.InstancedMesh;
  private readonly shardCap = 48;
  private readonly sp = new Float32Array(this.shardCap * 3);
  private readonly sv = new Float32Array(this.shardCap * 3);
  private readonly sl = new Float32Array(this.shardCap);
  private readonly sml = new Float32Array(this.shardCap);
  private readonly ss = new Float32Array(this.shardCap);
  private readonly sr = new Float32Array(this.shardCap * 3);
  private readonly sspin = new Float32Array(this.shardCap * 2);
  private readonly sground = new Float32Array(this.shardCap);
  private readonly dummy = new THREE.Object3D();
  private shardCount = 0;

  constructor() {
    this.group.name = "deko-tod-impact";
    this.dust = new SmokeSystem(48);
    this.dust.points.visible = false;
    this.dust.points.name = "deko-tod-dust";
    const geo = new THREE.IcosahedronGeometry(1, 0);
    // K203: dunkle Asche/dunkelrot statt hellem Gestein (0x928d82 leuchtete im
    // Tod als helle weisse/hellgraue Brocken; K202: nichts hell/gelb/weiss).
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a1b18, roughness: 1.0, metalness: 0.0 });
    this.shards = new THREE.InstancedMesh(geo, mat, this.shardCap);
    this.shards.name = "deko-tod-shards";
    this.shards.frustumCulled = false;
    this.shards.count = 0;
    this.shards.visible = false;
    this.group.add(this.dust.points, this.shards);
  }

  /** Aufprall: Staubfahne + Steinbrocken (deterministisch aus Seed). */
  spawn(x: number, z: number, groundY: number, scale = 1): void {
    const dust = 10;
    for (let i = 0; i < dust; i++) {
      const a = (i / dust) * Math.PI * 2 + 0.4;
      const r = (0.24 + 0.11 * ((i * 7) % 5)) * scale;
      const sp = (0.55 + 0.18 * ((i * 3) % 4)) * scale;
      this.dust.spawn(
        x + Math.cos(a) * r, groundY + 0.10 + 0.05 * (i % 3), z + Math.sin(a) * r,
        Math.cos(a) * sp, 0.32 + 0.08 * (i % 3), Math.sin(a) * sp,
        0.65 + 0.05 * (i % 4), (0.28 + 0.06 * (i % 3)) * scale, 0.42 * scale,
        0.50, 0.46, 0.40, 0.55,
      );
    }
    const n = 10;
    for (let k = 0; k < n; k++) {
      let i = this.shardCount;
      if (i >= this.shardCap) i = (k * 5 + Math.floor(groundY * 13)) % this.shardCap;
      else this.shardCount++;
      const a = (k / n) * Math.PI * 2 + 0.7;
      const sp = (0.85 + 0.25 * ((k * 3) % 4)) * scale;
      this.sp[i * 3] = x + Math.cos(a) * 0.28 * scale;
      this.sp[i * 3 + 1] = groundY + 0.12;
      this.sp[i * 3 + 2] = z + Math.sin(a) * 0.28 * scale;
      this.sv[i * 3] = Math.cos(a) * sp;
      this.sv[i * 3 + 1] = (1.45 + 0.2 * (k % 3)) * scale;
      this.sv[i * 3 + 2] = Math.sin(a) * sp;
      this.sml[i] = 0.68 + 0.05 * (k % 4);
      this.sl[i] = this.sml[i];
      this.ss[i] = (0.055 + 0.018 * (k % 4)) * scale;
      this.sr[i * 3] = k * 1.3;
      this.sr[i * 3 + 1] = k * 2.1;
      this.sr[i * 3 + 2] = k * 0.7;
      this.sspin[i * 2] = ((k * 37) % 11) - 5;
      this.sspin[i * 2 + 1] = ((k * 53) % 13) - 6;
      this.sground[i] = groundY;
    }
    this.dust.points.visible = true;
    this.shards.visible = true;
  }

  counts(): { dust: number; shards: number } {
    return { dust: this.dust.count, shards: this.shardCount };
  }

  reset(): void {
    this.dust.clear();
    this.dust.points.visible = false;
    this.shardCount = 0;
    this.shards.count = 0;
    this.shards.visible = false;
  }

  update(dt: number): void {
    const h = typeof window !== "undefined" ? window.innerHeight : 540;
    const pointScale = (h * 0.5 / Math.tan((45 * Math.PI) / 360)) * 1.2;
    this.dust.setPointScale(pointScale);
    this.dust.update(dt);
    this.dust.points.visible = this.dust.count > 0;
    let n = this.shardCount;
    for (let i = 0; i < n; i++) {
      this.sl[i] -= dt;
      if (this.sl[i] <= 0) {
        n--;
        if (i !== n) {
          for (let c = 0; c < 3; c++) {
            this.sp[i * 3 + c] = this.sp[n * 3 + c];
            this.sv[i * 3 + c] = this.sv[n * 3 + c];
            this.sr[i * 3 + c] = this.sr[n * 3 + c];
          }
          this.sl[i] = this.sl[n];
          this.sml[i] = this.sml[n];
          this.ss[i] = this.ss[n];
          this.sspin[i * 2] = this.sspin[n * 2];
          this.sspin[i * 2 + 1] = this.sspin[n * 2 + 1];
          this.sground[i] = this.sground[n];
        }
        i--;
        continue;
      }
      this.sv[i * 3 + 1] -= 13.5 * dt;
      for (let c = 0; c < 3; c++) this.sp[i * 3 + c] += this.sv[i * 3 + c] * dt;
      if (this.sp[i * 3 + 1] < this.sground[i] + this.ss[i] * 0.5) {
        this.sp[i * 3 + 1] = this.sground[i] + this.ss[i] * 0.5;
        this.sv[i * 3 + 1] = Math.abs(this.sv[i * 3 + 1]) * 0.28;
        this.sv[i * 3] *= 0.55;
        this.sv[i * 3 + 2] *= 0.55;
        this.sspin[i * 2] *= 0.4;
        this.sspin[i * 2 + 1] *= 0.4;
      }
      this.sr[i * 3] += this.sspin[i * 2] * dt;
      this.sr[i * 3 + 1] += this.sspin[i * 2 + 1] * dt;
      const t = Math.max(0, this.sl[i] / this.sml[i]);
      const s = this.ss[i] * Math.min(1, t * 4.0);
      this.dummy.position.set(this.sp[i * 3], this.sp[i * 3 + 1], this.sp[i * 3 + 2]);
      this.dummy.rotation.set(this.sr[i * 3], this.sr[i * 3 + 1], this.sr[i * 3 + 2]);
      this.dummy.scale.set(s * 1.2, s * 0.78, s);
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(i, this.dummy.matrix);
    }
    this.shardCount = n;
    this.shards.count = n;
    this.shards.visible = n > 0;
    if (n > 0) this.shards.instanceMatrix.needsUpdate = true;
  }
}
