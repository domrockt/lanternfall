/**
 * K314/K351 (EFFEKTE): sichtbare Gegner-/Boss-Geschosse im 3D-Lauf.
 *
 * Liest die gespiegelte `enemyShotView` der Bind-Sim (jedes aktive
 * enemyShots-Objekt) und zeichnet je Art ein koerperliches, beleuchtetes Ding:
 * - spit   (Gift): dunkler moosiger Klumpen mit Schweif (kein Neonball)
 * - bone   (Knochen): scharfkantiger Splitterschwarm, ocker-beige (kein Weiss)
 * - shadow (Fluch): dunkle violette Wolke (kein heller Halo)
 * - fire   (Horror): dunkler Glutklumpen mit Schweif, warm unter der Laterne
 * Alle Koerper nutzen MeshStandardMaterial (Szene-Licht + eigener kleiner
 * Beitrag aus dem Lichter-Vorrat), weiche Rauch-/Staubkanten (SmokeSystem),
 * Funken und Flugspur. Keine Allokation im Frame-Hot-Path.
 */
import * as THREE from "three";
import { heightNearest } from "../worldfield";
import { SmokeSystem, SparkSystem } from "./particles";
import { findeVorrat, type LichtVorrat } from "../licht/vorrat";
import { zaehleGeschoss } from "../beweis";
import {
  ENEMY_SHOT_KINDS,
  ENEMY_SHOT_SPECS,
  enemyShotTier,
  type EnemyShotKind,
  type EnemyShotTier,
} from "./enemyShotSpec";

export interface EnemyShotSourceView {
  /** Spielerpose (Meter) fuer die Ursprung-zu-Bahn-Glaettung. */
  readonly view?: { readonly playerX: number; readonly playerZ: number };
  readonly enemyShotView: {
    count: number;
    x: Float32Array;
    z: Float32Array;
    vx: Float32Array;
    vz: Float32Array;
    kind: Uint8Array;
    heightM: Float32Array;
    age: Float32Array;
    /** Visueller Ursprungsversatz Koerpermitte -> Mund/Hand/Knochen (Meter). */
    offX?: Float32Array;
    offZ?: Float32Array;
    /** STRUKTUR K337: Absender fuer den Beweiszaehler. */
    owner?: Int16Array;
  };
  enemyShotImpacts: { x: number; y: number; kind: EnemyShotKind; hitPlayer: boolean; tick: number }[];
}

export interface EnemyShotsVfxOptions {
  scene: THREE.Scene;
  tablet: boolean;
  playSound?: (id: string) => void;
  lowResH?: () => number;
  fovDeg?: () => number;
}

export interface EnemyShotsMetrics {
  active: number;
  rendered: number;
  impacts: number;
  sparks: number;
  smoke: number;
  byKind: Record<EnemyShotKind, number>;
}

const SHOT_CAP = 256;
const IMPACT_CAP_PC = 32;
const IMPACT_CAP_TABLET = 20;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function linearColor(c: readonly [number, number, number]): THREE.Color {
  return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
}

function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of nonIndexed) total += g.getAttribute("position").count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  let off = 0;
  for (const g of nonIndexed) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const pa = p.array as ArrayLike<number>;
    const na = n.array as ArrayLike<number>;
    for (let i = 0; i < p.count * 3; i++) {
      pos[off * 3 + i] = pa[i];
      norm[off * 3 + i] = na[i];
    }
    off += p.count;
  }
  for (const g of nonIndexed) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

/** Deterministische, organische Oberflaechenwobbel (kein Zufall, kein RNG). */
function lumpy(g: THREE.BufferGeometry, amp: number, seed: number): THREE.BufferGeometry {
  const p = g.getAttribute("position");
  const arr = p.array as Float32Array;
  for (let i = 0; i < p.count; i++) {
    const x = arr[i * 3], y = arr[i * 3 + 1], z = arr[i * 3 + 2];
    const n = Math.sin(x * 7.1 + seed) * Math.sin(y * 8.3 - seed * 1.7) * Math.sin(z * 6.7 + seed * 2.3)
      + 0.5 * Math.sin(x * 13.7 - y * 11.1 + z * 9.3 + seed * 0.7);
    const k = 1 + amp * n;
    arr[i * 3] = x * k;
    arr[i * 3 + 1] = y * k;
    arr[i * 3 + 2] = z * k;
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

function blob(r: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, amp: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return lumpy(g, amp, seed);
}

/** Geometrie je Art (charakteristische Groesse ~1, per Instanz auf sizeM skaliert). */
function buildShotGeometry(kind: EnemyShotKind): THREE.BufferGeometry {
  switch (kind) {
    case "spit": {
      // Dunkler Klumpen mit Schweif nach hinten (-Z): Hauptkoerper + 3 Tropfen.
      const parts = [
        blob(0.50, 0, 0, 0.06, 0.92, 0.86, 1.00, 0.10, 1.3),
        blob(0.34, 0.04, -0.03, -0.40, 0.88, 0.82, 1.12, 0.12, 2.1),
        blob(0.23, -0.03, 0.02, -0.72, 0.86, 0.80, 1.18, 0.12, 3.4),
        blob(0.14, 0.02, -0.01, -0.98, 0.85, 0.80, 1.25, 0.10, 4.7),
      ];
      return mergeGeometries(parts);
    }
    case "bone": {
      // Knochensplitter: doppelt spitzes Bruchstueck + kleiner Neben-Splitter.
      const a = new THREE.ConeGeometry(0.15, 1.10, 5, 2);
      a.rotateX(Math.PI / 2);
      a.translate(0, 0, 0.10);
      lumpy(a, 0.07, 5.2);
      const b = new THREE.ConeGeometry(0.13, 0.92, 5, 2);
      b.rotateX(-Math.PI / 2);
      b.translate(0.02, 0.01, -0.10);
      lumpy(b, 0.07, 6.4);
      const c = new THREE.ConeGeometry(0.055, 0.44, 4, 1);
      c.rotateX(Math.PI / 2);
      c.rotateY(0.55);
      c.rotateZ(0.35);
      c.translate(0.20, 0.10, 0.06);
      lumpy(c, 0.08, 7.1);
      return mergeGeometries([a, b, c]);
    }
    case "shadow": {
      // Dunkle Wolke aus mehreren unregelmaessigen Ballen (kein Ring/Halo).
      const parts = [
        blob(0.42, 0.00, 0.00, 0.00, 1.05, 0.90, 1.08, 0.16, 8.1),
        blob(0.28, 0.33, 0.10, 0.10, 1.00, 0.92, 1.05, 0.18, 9.3),
        blob(0.30, -0.31, -0.09, -0.08, 1.02, 0.95, 1.00, 0.16, 10.5),
        blob(0.24, 0.11, 0.25, -0.18, 0.95, 0.90, 1.10, 0.18, 11.2),
        blob(0.25, -0.12, -0.22, 0.20, 0.95, 0.90, 1.08, 0.16, 12.6),
        blob(0.18, 0.02, 0.03, -0.44, 0.90, 0.85, 1.25, 0.16, 13.4),
      ];
      return mergeGeometries(parts);
    }
    case "fire":
    default: {
      // Glutklumpen mit Schweif (wie Gift, aber waermer/laenger).
      const parts = [
        blob(0.46, 0, 0, 0.08, 0.86, 0.82, 1.02, 0.11, 14.1),
        blob(0.31, 0.03, 0.02, -0.38, 0.84, 0.80, 1.16, 0.13, 15.3),
        blob(0.20, -0.02, -0.02, -0.70, 0.82, 0.78, 1.24, 0.12, 16.2),
        blob(0.11, 0.01, 0.01, -0.95, 0.82, 0.78, 1.30, 0.10, 17.5),
      ];
      return mergeGeometries(parts);
    }
  }
}

interface Batch {
  kind: EnemyShotKind;
  core: THREE.InstancedMesh;
  count: number;
}

interface ImpactSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  size: number;
  kind: EnemyShotKind;
  seed: number;
  puffAcc: number;
}

export class EnemyShotsVfxLayer {
  readonly tier: EnemyShotTier;
  readonly group: THREE.Group;
  private readonly scene: THREE.Scene;
  private readonly playSound: (id: string) => void;
  private readonly lowResH: () => number;
  private readonly fovDeg: () => number;
  private readonly sparks: SparkSystem;
  private readonly smoke: SmokeSystem;
  private readonly batches: Record<EnemyShotKind, Batch>;
  private readonly impacts: ImpactSlot[] = [];
  private readonly impactCap: number;
  private readonly trailAcc = new Float32Array(SHOT_CAP);
  private readonly prevAge = new Float32Array(SHOT_CAP);
  private readonly dummy = new THREE.Object3D();
  private readonly qYaw = new THREE.Quaternion();
  private readonly qRoll = new THREE.Quaternion();
  private readonly smokeColor = new THREE.Color();
  private time = 0;
  private seq = 1;
  private rngState = 0x314c0de;
  private impactsSpawned = 0;
  private launchesSpawned = 0;
  private vorrat: LichtVorrat | null = null;
  private vorratChecked = false;
  private readonly ownerZaehler = new Int32Array(64);
  private readonly ownerBeruehrt = new Int16Array(64);
  private lastMetrics: EnemyShotsMetrics = {
    active: 0, rendered: 0, impacts: 0, sparks: 0, smoke: 0,
    byKind: { spit: 0, bone: 0, shadow: 0, fire: 0 },
  };

  constructor(opts: EnemyShotsVfxOptions) {
    this.scene = opts.scene;
    this.tier = enemyShotTier(opts.tablet);
    this.playSound = opts.playSound ?? (() => {});
    this.lowResH = opts.lowResH ?? (() => (typeof window !== "undefined" ? window.innerHeight : 720));
    this.fovDeg = opts.fovDeg ?? (() => 45);
    this.group = new THREE.Group();
    this.group.name = "enemy-shots-vfx";
    this.scene.add(this.group);

    this.sparks = new SparkSystem(this.tier.maxSparks);
    this.sparks.points.name = "enemy-shot-sparks";
    this.sparks.points.renderOrder = 8;
    this.group.add(this.sparks.points);

    this.smoke = new SmokeSystem(opts.tablet ? 110 : 240);
    this.smoke.points.name = "enemy-shot-smoke";
    this.smoke.points.renderOrder = 5;
    this.group.add(this.smoke.points);

    this.batches = {} as Record<EnemyShotKind, Batch>;
    for (const kind of ENEMY_SHOT_KINDS) {
      const spec = ENEMY_SHOT_SPECS[kind];
      const geo = buildShotGeometry(kind);
      const coreMat = new THREE.MeshStandardMaterial({
        color: linearColor(spec.core),
        roughness: spec.roughness,
        metalness: 0.0,
        flatShading: false,
      });
      if (spec.emissive > 0) {
        coreMat.emissive = linearColor([spec.core[0] * 0.7, spec.core[1] * 0.7, spec.core[2] * 0.7]);
        coreMat.emissiveIntensity = spec.emissive;
      }
      const core = new THREE.InstancedMesh(geo, coreMat, SHOT_CAP);
      core.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      core.frustumCulled = false;
      core.count = 0;
      core.name = `enemy-shot-${kind}`;
      core.renderOrder = 6;
      this.group.add(core);
      this.batches[kind] = { kind, core, count: 0 };
    }

    this.impactCap = opts.tablet ? IMPACT_CAP_TABLET : IMPACT_CAP_PC;
    for (let i = 0; i < this.impactCap; i++) {
      this.impacts.push({
        active: false, x: 0, y: 0, z: 0, age: 0, life: 0, size: 0,
        kind: "spit", seed: i + 1, puffAcc: 0,
      });
    }
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private takeImpact(): ImpactSlot {
    for (let i = 0; i < this.impacts.length; i++) {
      if (!this.impacts[i].active) return this.impacts[i];
    }
    let oldest = this.impacts[0];
    for (let i = 1; i < this.impacts.length; i++) {
      if (this.impacts[i].age / Math.max(1e-4, this.impacts[i].life) >
          oldest.age / Math.max(1e-4, oldest.life)) oldest = this.impacts[i];
    }
    return oldest;
  }

  private spawnPuff(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, size: number, grow: number,
    c: readonly [number, number, number], peak: number,
  ): void {
    this.smoke.spawn(x, y, z, vx, vy, vz, life, size, grow, c[0], c[1], c[2], peak);
  }

  private spawnBurst(
    x: number, z: number, kind: EnemyShotKind, heightM: number,
    sizeScale: number, lifeScale: number, sparkMul: number, sound: boolean,
  ): void {
    const spec = ENEMY_SHOT_SPECS[kind];
    const gy = heightNearest(x, z);
    const slot = this.takeImpact();
    slot.active = true;
    slot.x = x;
    slot.y = gy + heightM;
    slot.z = z;
    slot.age = 0;
    slot.life = Math.max(0.06, spec.impactLifeS * lifeScale);
    slot.size = spec.impactRadiusM * sizeScale;
    slot.kind = kind;
    slot.seed = this.seq++;
    slot.puffAcc = 0;
    // Staub-/Rauchwolke mit weichem Rand (Normal-Blending, kein Leuchtball).
    const puffs = Math.max(2, Math.round((this.tier.name === "tablet" ? 3 : 6) * sparkMul));
    for (let k = 0; k < puffs; k++) {
      const a = this.rand() * Math.PI * 2;
      const r = this.rand() * 0.16;
      const sp = 0.25 + this.rand() * 0.55;
      this.spawnPuff(
        x + Math.cos(a) * r, slot.y + (this.rand() - 0.5) * 0.14, z + Math.sin(a) * r,
        Math.cos(a) * sp, 0.18 + this.rand() * 0.45, Math.sin(a) * sp,
        0.35 + this.rand() * 0.35, slot.size * (0.28 + this.rand() * 0.18), slot.size * 0.9,
        spec.smoke, spec.smokePeak,
      );
    }
    // Funken (additiv, aber klein und warm/elementgetreu, nie weisse Platte).
    const count = Math.max(2, Math.round(spec.impactSparks * this.tier.impactSparks * sparkMul));
    for (let k = 0; k < count; k++) {
      const a = this.rand() * Math.PI * 2;
      const sp = 0.55 + this.rand() * 1.35;
      const up = 0.35 + this.rand() * 1.15;
      const c = k % 4 === 0 ? spec.glow : spec.core;
      this.sparks.spawn(
        x, slot.y, z,
        Math.cos(a) * sp, up, Math.sin(a) * sp,
        0.16 + this.rand() * 0.26, 0.032 + this.rand() * 0.040,
        c[0] * 0.85, c[1] * 0.85, c[2] * 0.85, -5.0, 2.2,
      );
    }
    if (sound) {
      this.impactsSpawned++;
      this.playSound("hit");
    }
  }

  /** Liest aktive Geschosse + Einschlaege der Bind-Sim und zeichnet sie. */
  update(dt: number, source: EnemyShotSourceView | null): void {
    this.time += dt;
    const pointScale = (this.lowResH() * 0.5 / Math.tan((this.fovDeg() * Math.PI) / 360)) * 1.45;
    this.sparks.setPointScale(pointScale);
    this.smoke.setPointScale(pointScale);
    if (!this.vorratChecked) {
      this.vorrat = findeVorrat(this.scene);
      this.vorratChecked = true;
    }

    if (source) {
      const list = source.enemyShotImpacts;
      if (list.length > 0) {
        for (let i = 0; i < list.length; i++) {
          const ev = list[i];
          this.spawnBurst(ev.x, ev.y, ev.kind, ENEMY_SHOT_SPECS[ev.kind].flightHeightM * 0.92,
            ev.hitPlayer ? 1.05 : 0.85, ev.hitPlayer ? 1.12 : 0.88, ev.hitPlayer ? 1.2 : 0.85, true);
        }
        list.length = 0;
      }
    }

    for (const kind of ENEMY_SHOT_KINDS) this.batches[kind].count = 0;
    let ownerBeruehrtN = 0;
    let lightSlots = 0;

    if (source) {
      const v = source.enemyShotView;
      const n = Math.min(v.count, SHOT_CAP);
      const owners = v.owner;
      for (let i = 0; i < n; i++) {
        const kind = ENEMY_SHOT_KINDS[v.kind[i]] ?? "spit";
        const spec = ENEMY_SHOT_SPECS[kind];
        const sx = v.x[i];
        const sz = v.z[i];
        const vx = v.vx[i];
        const vz = v.vz[i];
        const age = v.age[i];
        const speed = Math.hypot(vx, vz);
        const offX = v.offX ? v.offX[i] : 0;
        const offZ = v.offZ ? v.offZ[i] : 0;
        const px = source.view ? source.view.playerX : sx;
        const pz = source.view ? source.view.playerZ : sz;
        const rem = Math.hypot(px - sx, pz - sz);
        const glide = rem > 1e-3 && speed > 1e-3
          ? rem / (rem + speed * Math.max(0, age))
          : Math.max(0, 1 - age / 0.25);
        const x = sx + offX * glide;
        const z = sz + offZ * glide;
        const h = v.heightM[i] > 0 ? v.heightM[i] : spec.flightHeightM;
        const gy = heightNearest(x, z);
        const y = gy + h + Math.sin(this.time * 6 + i * 1.7) * 0.03;
        const yaw = speed > 1e-4 ? Math.atan2(vx, vz) : 0;
        const dx = speed > 1e-4 ? vx / speed : 0;
        const dz = speed > 1e-4 ? vz / speed : 1;

        const isNew = age < this.prevAge[i] - 0.01 || (age <= 0.055 && this.prevAge[i] <= 0.001);
        if (isNew) {
          this.trailAcc[i] = 0;
          this.launchesSpawned++;
          // Startstaub + leichter Rauch am Ursprung (weiche Kante).
          for (let k = 0; k < (this.tier.name === "tablet" ? 2 : 3); k++) {
            this.spawnPuff(
              sx + offX + (this.rand() - 0.5) * 0.18, gy + h + (this.rand() - 0.5) * 0.16,
              sz + offZ + (this.rand() - 0.5) * 0.18,
              (this.rand() - 0.5) * 0.4, 0.15 + this.rand() * 0.3, (this.rand() - 0.5) * 0.4,
              0.32 + this.rand() * 0.25, spec.sizeM * 0.7, spec.sizeM * 0.8,
              spec.smoke, spec.smokePeak * 0.85,
            );
          }
          for (let k = 0; k < this.tier.launchSparks; k++) {
            const a = this.rand() * Math.PI * 2;
            const sp = 0.35 + this.rand() * 0.85;
            this.sparks.spawn(
              x, y, z,
              dx * 0.8 + Math.cos(a) * sp, 0.25 + this.rand() * 0.7, dz * 0.8 + Math.sin(a) * sp,
              0.14 + this.rand() * 0.16, 0.030 + this.rand() * 0.032,
              spec.core[0] * 0.85, spec.core[1] * 0.85, spec.core[2] * 0.85, -3.5, 2.0,
            );
          }
        }
        this.prevAge[i] = age;

        // Flugspur: weicher Rauch/Schleim + kleine Funken fallen zurueck.
        this.trailAcc[i] += dt * this.tier.trailRate;
        while (this.trailAcc[i] >= 1) {
          this.trailAcc[i] -= 1;
          const lat = (this.rand() - 0.5) * 0.26;
          const back = 0.18 + this.rand() * 0.22;
          const tx = x - dx * back - dz * lat;
          const tz = z - dz * back + dx * lat;
          this.spawnPuff(
            tx, y + (this.rand() - 0.5) * 0.16, tz,
            -dx * (0.15 + this.rand() * 0.3), 0.08 + this.rand() * 0.22, -dz * (0.15 + this.rand() * 0.3),
            0.34 + this.rand() * 0.28, spec.sizeM * (0.55 + this.rand() * 0.22), spec.sizeM * 0.75,
            spec.smoke, spec.smokePeak * (0.7 + this.rand() * 0.3),
          );
          if (this.rand() < 0.55) {
            const c = this.rand() < 0.4 ? spec.glow : spec.core;
            this.sparks.spawn(
              tx, y + (this.rand() - 0.5) * 0.14, tz,
              -dx * (0.25 + this.rand() * 0.45), 0.10 + this.rand() * 0.28, -dz * (0.25 + this.rand() * 0.45),
              0.16 + this.rand() * 0.20, 0.028 + this.rand() * 0.034,
              c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, -1.6, 1.7,
            );
          }
        }

        // Eigener kleiner Lichtbeitrag aus dem Vorrat (nie Vorrang vor Laterne).
        if (this.vorrat && lightSlots < (this.tier.name === "tablet" ? 8 : 16)) {
          const flick = 0.88 + 0.12 * Math.sin(this.time * 17 + i * 2.3);
          this.vorrat.melde({
            id: `enemy-shot-${i}`,
            pos: { x, y, z },
            farbe: spec.lightColor,
            staerke: spec.lightStrength * flick,
            reichweite: spec.lightRange,
            vorrang: spec.lightPriority,
          });
          lightSlots++;
        }

        const batch = this.batches[kind];
        const idx = batch.count++;
        const roll = spec.spin !== 0 ? this.time * spec.spin + i * 0.9 : 0;
        const pulse = kind === "fire"
          ? 1 + 0.07 * Math.sin(this.time * 17 + i * 2.1)
          : kind === "shadow"
            ? 1 + 0.06 * Math.sin(this.time * 9 + i * 1.3)
            : 1 + 0.03 * Math.sin(this.time * 12 + i * 1.9);
        // Leichtes Schwanken quer zur Bahn (Materie, kein starrer Marker).
        const sway = Math.sin(this.time * 7.3 + i * 1.37) * 0.025;
        this.qYaw.setFromAxisAngle(Y_AXIS, yaw);
        this.qRoll.setFromAxisAngle(Z_AXIS, roll);
        this.dummy.quaternion.copy(this.qYaw).multiply(this.qRoll);
        this.dummy.position.set(x - dz * sway, y, z + dx * sway);
        this.dummy.scale.setScalar(spec.sizeM * pulse);
        this.dummy.updateMatrix();
        batch.core.setMatrixAt(idx, this.dummy.matrix);
        if (owners) {
          const ow = owners[i];
          let code = -1;
          if (ow >= 0) code = ow;
          else if (ow <= -2) code = 30 + (-ow - 2);
          if (code >= 0 && code < 64) {
            if (this.ownerZaehler[code] === 0) this.ownerBeruehrt[ownerBeruehrtN++] = code;
            this.ownerZaehler[code]++;
          }
        }
      }
    }
    for (let k = 0; k < ownerBeruehrtN; k++) {
      const code = this.ownerBeruehrt[k];
      const anzahl = this.ownerZaehler[code];
      this.ownerZaehler[code] = 0;
      const owner = code < 30 ? code : -(code - 30 + 2);
      zaehleGeschoss(owner, anzahl);
    }

    let active = 0;
    const byKind: Record<EnemyShotKind, number> = { spit: 0, bone: 0, shadow: 0, fire: 0 };
    for (const kind of ENEMY_SHOT_KINDS) {
      const b = this.batches[kind];
      active += b.count;
      byKind[kind] = b.count;
      b.core.count = b.count;
      if (b.count > 0) b.core.instanceMatrix.needsUpdate = true;
    }

    // Einschlaege: weiche Staubwolke waechst und verliert sich (kein Blitzball).
    let ic = 0;
    for (let i = 0; i < this.impacts.length; i++) {
      const s = this.impacts[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) { s.active = false; continue; }
      const spec = ENEMY_SHOT_SPECS[s.kind];
      s.puffAcc += dt * (this.tier.name === "tablet" ? 8 : 14);
      while (s.puffAcc >= 1) {
        s.puffAcc -= 1;
        const a = this.rand() * Math.PI * 2;
        const r = (0.15 + this.rand() * 0.35) * s.size;
        this.spawnPuff(
          s.x + Math.cos(a) * r, s.y + (this.rand() - 0.3) * 0.22, s.z + Math.sin(a) * r,
          Math.cos(a) * 0.22, 0.12 + this.rand() * 0.25, Math.sin(a) * 0.22,
          0.30 + this.rand() * 0.30, s.size * (0.32 + this.rand() * 0.18), s.size * 0.8,
          spec.smoke, spec.smokePeak * 0.75,
        );
      }
      ic++;
    }

    this.sparks.update(dt);
    this.smoke.update(dt);
    this.lastMetrics = {
      active,
      rendered: active,
      impacts: ic,
      sparks: this.sparks.count,
      smoke: this.smoke.count,
      byKind,
    };
  }

  metrics(): EnemyShotsMetrics {
    return { ...this.lastMetrics, byKind: { ...this.lastMetrics.byKind } };
  }

  counters(): { impacts: number; launches: number } {
    return { impacts: this.impactsSpawned, launches: this.launchesSpawned };
  }

  clear(): void {
    for (const kind of ENEMY_SHOT_KINDS) {
      const b = this.batches[kind];
      b.count = 0;
      b.core.count = 0;
    }
    for (const s of this.impacts) s.active = false;
    this.sparks.clear();
    this.smoke.clear();
    this.trailAcc.fill(0);
    this.prevAge.fill(0);
    this.lastMetrics = {
      active: 0, rendered: 0, impacts: 0, sparks: 0, smoke: 0,
      byKind: { spit: 0, bone: 0, shadow: 0, fire: 0 },
    };
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.sparks.dispose();
    this.smoke.dispose();
    for (const kind of ENEMY_SHOT_KINDS) {
      const b = this.batches[kind];
      b.core.geometry.dispose();
      (b.core.material as THREE.Material).dispose();
      b.core.dispose();
    }
  }
}
