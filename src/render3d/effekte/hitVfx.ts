/**
 * K351 (EFFEKTE): koerperliche Treffer-FX statt gelber Zackensterne.
 *
 * Je HIT-Event (aus FxLayer) entstehen Funken (weiche additive Punkte),
 * Splitter (kleine tumbling InstancedMesh-Splitter mit MeshStandardMaterial,
 * Szene-Licht) und Staub (weiche Normal-Blending-Wolken). Das kurze
 * Trefferlicht kommt aus dem festen Lichter-Vorrat (niedriger Vorrang, nie
 * vor der Laterne). Keine Allokation im Frame-Hot-Path.
 */
import * as THREE from "three";
import { heightNearest } from "../worldfield";
import { SmokeSystem, SparkSystem } from "./particles";
import { findeVorrat, type LichtVorrat } from "../licht/vorrat";

export interface HitVfxOptions {
  scene: THREE.Scene;
  tablet: boolean;
  camera?: THREE.Camera;
  lowResH?: () => number;
  fovDeg?: () => number;
}

/** K486: Trefferstaub-Grenzen (Deckung, Lebensdauer, weiche Tiefe). */
export const HIT_DUST = {
  maxCoverage: 0.35,
  peakAlpha: 0.10, // 4 Puffs ueberlagert <= 1-(0.9)^4 = 0.344 <= 0.35
  maxLifeS: 0.56,
  softRangeM: 0.35,
  puffsPc: 4,
  puffsTablet: 2,
  // Lineares Bodenalbedo (Moor-Erde, an moor_color ~0,05/0,05/0,05 angelehnt);
  // die warme/coole Farbe kommt erst aus dem Szenenlicht (K486 R2).
  baseColor: [0.060, 0.052, 0.042] as const,
} as const;

export interface HitVfxMetrics {
  hits: number;
  sparks: number;
  dust: number;
  shards: number;
}

const SHARD_CAP_PC = 72;
const SHARD_CAP_TABLET = 36;

interface Shard {
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  wx: number; wy: number; wz: number;
  age: number; life: number;
  scale: number;
}

const SHARD_COLOR: readonly [number, number, number] = [0.56, 0.46, 0.31];
const SPARK_COLOR: readonly [number, number, number] = [0.74, 0.38, 0.11];
const SPARK_COLOR2: readonly [number, number, number] = [0.52, 0.20, 0.05];


function linearColor(c: readonly [number, number, number]): THREE.Color {
  return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
}

export class HitVfxLayer {
  readonly group: THREE.Group;
  private readonly scene: THREE.Scene;
  private readonly tablet: boolean;
  private readonly camera: THREE.Camera | null;
  private readonly lowResH: () => number;
  private readonly fovDeg: () => number;
  private readonly sparks: SparkSystem;
  private readonly dust: SmokeSystem;
  private readonly dustScene = new THREE.Scene();
  private readonly heroPosScratch = new THREE.Vector3();
  private heroRoot: THREE.Object3D | null = null;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shards: Shard[] = [];
  private readonly shardCap: number;
  private readonly dummy = new THREE.Object3D();
  private readonly qTmp = new THREE.Quaternion();
  private readonly eTmp = new THREE.Euler();
  private vorrat: LichtVorrat | null = null;
  private vorratChecked = false;
  private hitLightT = 0;
  private hitLightLife = 0.14;
  private hitLightX = 0;
  private hitLightY = 0;
  private hitLightZ = 0;
  private hitLightStrength = 1;
  private rngState = 0x351c0de;
  private seq = 1;
  private hitsSpawned = 0;
  private lastMetrics: HitVfxMetrics = { hits: 0, sparks: 0, dust: 0, shards: 0 };

  constructor(opts: HitVfxOptions) {
    this.scene = opts.scene;
    this.tablet = opts.tablet;
    this.camera = opts.camera ?? null;
    this.lowResH = opts.lowResH ?? (() => (typeof window !== "undefined" ? window.innerHeight : 720));
    this.fovDeg = opts.fovDeg ?? (() => 45);
    this.group = new THREE.Group();
    this.group.name = "hit-vfx";
    this.scene.add(this.group);

    this.sparks = new SparkSystem(this.tablet ? 120 : 260);
    this.sparks.points.name = "hit-sparks";
    this.sparks.points.renderOrder = 9;
    this.group.add(this.sparks.points);

    this.dust = new SmokeSystem(this.tablet ? 64 : 140);
    this.dust.points.name = "hit-dust";
    this.dust.points.renderOrder = 7;
    // K486: eigener Staub-Durchgang nach der Szene, damit die Tiefe fuer die
    // weiche Tiefenblende (Tiefenvergleich) gebunden werden kann.
    this.dustScene.name = "hit-dust-scene";
    this.dustScene.add(this.dust.points);
    (this.scene.userData as Record<string, unknown>).hitDustScene = this.dustScene;
    (this.scene.userData as Record<string, unknown>).hitDustPoints = this.dust.points;
    (this.scene.userData as Record<string, unknown>).hitDustActive = false;
    this.dust.setSoftDepth(true, null, 1, 1, 0.1, 100, HIT_DUST.softRangeM);

    this.shardCap = this.tablet ? SHARD_CAP_TABLET : SHARD_CAP_PC;
    const geo = new THREE.ConeGeometry(0.32, 1.0, 4, 1);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: linearColor(SHARD_COLOR),
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
    });
    this.shardMesh = new THREE.InstancedMesh(geo, mat, this.shardCap);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.count = 0;
    this.shardMesh.name = "hit-splinters";
    this.shardMesh.renderOrder = 8;
    this.group.add(this.shardMesh);
    for (let i = 0; i < this.shardCap; i++) {
      this.shards.push({
        active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, age: 0, life: 0, scale: 1,
      });
    }
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  /** K486: Staubfarbe = Bodenfarbe im Licht der Szene (Mond + Laterne/Fackel/Feuer). */
  private dustColorAt(x: number, y: number, z: number): [number, number, number] {
    const vorrat = this.vorrat ?? (this.vorrat = findeVorrat(this.scene));
    // Kaltes Himmel-/Mondlicht wie am Boden (linear, an den Boden-Shader
    // angelehnt); Punktlichter kommen physikalisch mit 1/d^decay, NdotL und 1/PI
    // dazu, damit der Staub dieselbe Farbe wie der Boden im Szenenlicht traegt.
    let lr = 0.16, lg = 0.30, lb = 0.48;
    if (vorrat) {
      for (const l of vorrat.lights) {
        if (l.intensity <= 0.01) continue;
        const dx = l.position.x - x, dy = l.position.y - y, dz = l.position.z - z;
        const d = Math.max(0.18, Math.sqrt(dx * dx + dy * dy + dz * dz));
        let att = 1 / Math.max(Math.pow(d, l.decay), 0.01);
        if (l.distance > 0) {
          const q = d / l.distance;
          const w = Math.max(0, 1 - q * q * q * q);
          att *= w * w;
        }
        const ndl = Math.max(0, dy / d);
        const k = (l.intensity * att * ndl) / Math.PI;
        lr += l.color.r * k; lg += l.color.g * k; lb += l.color.b * k;
      }
    }
    const b = HIT_DUST.baseColor;
    let r = b[0] * lr, g = b[1] * lg, bl = b[2] * lb;
    // Kappe nur die Helligkeit (Hue/Saettigung bleiben), nie neutralisieren.
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    const maxLum = 0.42;
    if (lum > maxLum) {
      const s = maxLum / lum;
      r *= s; g *= s; bl *= s;
    }
    return [r, g, bl];
  }

  private takeShard(): Shard {
    for (let i = 0; i < this.shards.length; i++) {
      if (!this.shards[i].active) return this.shards[i];
    }
    let oldest = this.shards[0];
    for (let i = 1; i < this.shards.length; i++) {
      if (this.shards[i].age / Math.max(1e-4, this.shards[i].life) >
          oldest.age / Math.max(1e-4, oldest.life)) oldest = this.shards[i];
    }
    return oldest;
  }

  /** Ein Treffer: Funken, Splitter, Staub + kurzes Licht aus dem Vorrat. */
  spawn(x: number, z: number, damage = 20): void {
    const gy = heightNearest(x, z);
    const y = gy + 0.88;
    const dmg01 = Math.min(1, Math.max(0, damage / 80));
    this.hitsSpawned++;
    const nSpark = this.tablet ? 13 : 24;
    for (let k = 0; k < nSpark; k++) {
      const a = this.rand() * Math.PI * 2;
      const sp = 1.0 + this.rand() * 1.9;
      const up = 0.45 + this.rand() * 1.55;
      const c = k % 3 === 0 ? SPARK_COLOR2 : SPARK_COLOR;
      const j = 0.85 + this.rand() * 0.15;
      this.sparks.spawn(
        x + (this.rand() - 0.5) * 0.08, y + (this.rand() - 0.5) * 0.10, z + (this.rand() - 0.5) * 0.08,
        Math.cos(a) * sp, up, Math.sin(a) * sp,
        0.34 + this.rand() * 0.34, 0.065 + this.rand() * 0.055,
        c[0] * j, c[1] * j, c[2] * j, -9.0, 1.7,
      );
    }
    const nShard = this.tablet ? 4 : 9;
    for (let k = 0; k < nShard; k++) {
      const s = this.takeShard();
      const a = this.rand() * Math.PI * 2;
      const sp = 0.7 + this.rand() * 1.4;
      s.active = true;
      s.x = x + (this.rand() - 0.5) * 0.10;
      s.y = y + (this.rand() - 0.5) * 0.14;
      s.z = z + (this.rand() - 0.5) * 0.10;
      s.vx = Math.cos(a) * sp;
      s.vy = 0.55 + this.rand() * 1.35;
      s.vz = Math.sin(a) * sp;
      s.rx = this.rand() * Math.PI * 2;
      s.ry = this.rand() * Math.PI * 2;
      s.rz = this.rand() * Math.PI * 2;
      s.wx = (this.rand() - 0.5) * 18;
      s.wy = (this.rand() - 0.5) * 18;
      s.wz = (this.rand() - 0.5) * 18;
      s.age = 0;
      s.life = 0.44 + this.rand() * 0.30;
      s.scale = (0.15 + this.rand() * 0.12) * (0.85 + 0.3 * dmg01);
    }
    const dustC = this.dustColorAt(x, y, z);
    const nDust = this.tablet ? HIT_DUST.puffsTablet : HIT_DUST.puffsPc;
    for (let k = 0; k < nDust; k++) {
      const a = this.rand() * Math.PI * 2;
      const sp = 0.16 + this.rand() * 0.26;
      const life = Math.min(HIT_DUST.maxLifeS, 0.30 + this.rand() * 0.24);
      this.dust.spawn(
        x + Math.cos(a) * 0.06, y + (this.rand() - 0.5) * 0.10, z + Math.sin(a) * 0.06,
        Math.cos(a) * sp, 0.10 + this.rand() * 0.18, Math.sin(a) * sp,
        life, 0.22 + this.rand() * 0.10, 0.32 + this.rand() * 0.18,
        dustC[0], dustC[1], dustC[2], HIT_DUST.peakAlpha,
      );
    }
    this.hitLightT = this.hitLightLife;
    this.hitLightX = x;
    this.hitLightY = y;
    this.hitLightZ = z;
    this.hitLightStrength = 2.8 + 1.6 * dmg01;
  }

  update(dt: number): void {
    const pointScale = (this.lowResH() * 0.5 / Math.tan((this.fovDeg() * Math.PI) / 360)) * 1.45;
    this.sparks.setPointScale(pointScale);
    this.dust.setPointScale(pointScale);
    if (!this.vorratChecked) {
      this.vorrat = findeVorrat(this.scene);
      this.vorratChecked = true;
    }
    if (this.hitLightT > 0) {
      this.hitLightT = Math.max(0, this.hitLightT - dt);
      const t = this.hitLightT / this.hitLightLife;
      if (this.hitLightT > 0 && this.vorrat) {
        this.vorrat.melde({
          id: "hit-fx",
          pos: { x: this.hitLightX, y: this.hitLightY, z: this.hitLightZ },
          farbe: 0xffa850,
          staerke: this.hitLightStrength * t,
          reichweite: 3.4,
          vorrang: 0.6,
        });
      }
    }
    this.sparks.update(dt);
    if (!this.heroRoot) {
      const hg = this.scene.getObjectByName("figures3d-hero");
      if (hg) this.heroRoot = hg.children.find((c) => c.visible && (c.name || "").startsWith("fig3d-")) ?? null;
    }
    if (this.heroRoot && this.camera) {
      this.heroRoot.getWorldPosition(this.heroPosScratch);
      this.dust.setFrontCull(
        { x: this.heroPosScratch.x, y: this.heroPosScratch.y + 0.9, z: this.heroPosScratch.z },
        this.camera,
      );
    } else {
      this.dust.setFrontCull(null, null);
    }
    this.dust.update(dt);
    (this.scene.userData as Record<string, unknown>).hitDustActive = this.dust.count > 0;
    let live = 0;
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) { s.active = false; continue; }
      const k = Math.max(0, 1 - 1.1 * dt);
      s.vx *= k; s.vz *= k;
      s.vy = s.vy * k - 9.5 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rx += s.wx * dt;
      s.ry += s.wy * dt;
      s.rz += s.wz * dt;
      const t = s.age / s.life;
      const sc = s.scale * (1 - t * t * 0.45);
      this.eTmp.set(s.rx, s.ry, s.rz);
      this.qTmp.setFromEuler(this.eTmp);
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.quaternion.copy(this.qTmp);
      this.dummy.scale.set(sc * 0.55, sc * 0.55, sc);
      this.dummy.updateMatrix();
      this.shardMesh.setMatrixAt(live, this.dummy.matrix);
      live++;
    }
    this.shardMesh.count = live;
    if (live > 0) this.shardMesh.instanceMatrix.needsUpdate = true;
    this.lastMetrics = {
      hits: this.hitsSpawned,
      sparks: this.sparks.count,
      dust: this.dust.count,
      shards: live,
    };
  }

  metrics(): HitVfxMetrics {
    return { ...this.lastMetrics };
  }

  clear(): void {
    this.sparks.clear();
    this.dust.clear();
    for (const s of this.shards) s.active = false;
    this.shardMesh.count = 0;
    this.hitLightT = 0;
    this.lastMetrics = { hits: 0, sparks: 0, dust: 0, shards: 0 };
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.dustScene.remove(this.dust.points);
    delete (this.scene.userData as Record<string, unknown>).hitDustScene;
    delete (this.scene.userData as Record<string, unknown>).hitDustPoints;
    delete (this.scene.userData as Record<string, unknown>).hitDustActive;
    this.sparks.dispose();
    this.dust.dispose();
    this.shardMesh.geometry.dispose();
    (this.shardMesh.material as THREE.Material).dispose();
    this.shardMesh.dispose();
  }
}
