/**
 * K513 (EFFEKTE): Ersatz fuer die entfernten gezeichneten Kreise um Mira.
 *
 *  - Aufsammeln (Edelstein): Laterne glimmt 0,2 s um 15 % heller.
 *  - Stufe: 0,6 s warmer Funkenwirbel steigt aus der Laterne; Gras und Nebel
 *    im Umkreis von 2 m weichen kurz (recedeK).
 *  - Heilung: kurzer roter Schimmer am Mantel (healK, in heroLight gepatcht).
 *
 * Keine Allokation im Frame-Hot-Path; Funken kommen aus dem bestehenden
 * SparkSystem (additive Punkte, kein Rand, keine Scheibe).
 */
import * as THREE from "three";
import { SparkSystem } from "./particles";

export const SPIELER_FEEDBACK = {
  pickupBoost: 0.15,
  pickupS: 0.2,
  levelUpS: 0.6,
  levelUpRecedeR: 2.0,
  levelUpSparks: 30,
  healS: 0.28,
  healPeak: 0.95,
} as const;

function bump(t: number, dur: number): number {
  if (!(t >= 0) || t >= dur) return 0;
  const u = t / dur;
  // Schneller Anstieg (0..0,08), Plateau, weicher Abfall (0,72..1).
  const ein = Math.min(1, u / 0.08);
  const aus = 1 - Math.max(0, (u - 0.72) / 0.28);
  return Math.min(ein, aus);
}

export class SpielerFeedback {
  private readonly scene: THREE.Scene;
  private readonly sparks: SparkSystem;
  private readonly tablet: boolean;
  private readonly rngState = { s: 0x5135eed };
  private pickupAge = 99;
  private levelAge = 99;
  private healAge = 99;
  private levelX = 0;
  private levelZ = 0;
  private sparkAcc = 0;
  private time = 0;
  /** Letzte gesetzte Werte (Probe/Test). */
  lanternK = 1;
  healK = 0;
  recedeK = 0;
  recedeX = 0;
  recedeZ = 0;
  sparksSpawned = 0;

  constructor(scene: THREE.Scene, tablet = false) {
    this.scene = scene;
    this.tablet = tablet;
    this.sparks = new SparkSystem(tablet ? 40 : 64);
    this.sparks.points.name = "spieler-funken";
    this.sparks.points.renderOrder = 9;
    this.sparks.setPointScale(tablet ? 520 : 700);
    scene.add(this.sparks.points);
  }

  private rand(): number {
    const r = this.rngState;
    r.s = (Math.imul(r.s, 1664525) + 1013904223) >>> 0;
    return r.s / 4294967296;
  }

  /** Aufsammeln: Laterne glimmt 0,2 s um 15 % heller. */
  pickup(): void {
    this.pickupAge = 0;
  }

  /** Stufe: 0,6 s warmer Funkenwirbel aus der Laterne, Gras/Nebel weichen 2 m. */
  levelUp(x: number, z: number): void {
    this.levelAge = 0;
    this.levelX = x;
    this.levelZ = z;
    this.sparkAcc = 0;
  }

  /** Heilung: kurzer roter Schimmer am Mantel. */
  heal(): void {
    this.healAge = 0;
  }

  update(dt: number, lantern: THREE.Vector3): void {
    const d = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    this.time += d;
    this.pickupAge += d;
    this.levelAge += d;
    this.healAge += d;

    const pk = bump(this.pickupAge, SPIELER_FEEDBACK.pickupS);
    this.lanternK = 1 + SPIELER_FEEDBACK.pickupBoost * pk;
    this.healK = SPIELER_FEEDBACK.healPeak * bump(this.healAge, SPIELER_FEEDBACK.healS);

    const lv = bump(this.levelAge, SPIELER_FEEDBACK.levelUpS);
    this.recedeK = lv;
    this.recedeX = lantern.x;
    this.recedeZ = lantern.z;

    if (this.levelAge < SPIELER_FEEDBACK.levelUpS) {
      const t = this.levelAge / SPIELER_FEEDBACK.levelUpS;
      // Funkenwirbel: Spiralbahn um die Laterne, steigt 0,9 m nach oben.
      const rate = this.tablet ? 34 : 52;
      this.sparkAcc += d * rate * (0.55 + 0.45 * Math.sin(Math.PI * t));
      while (this.sparkAcc >= 1) {
        this.sparkAcc -= 1;
        const ang = t * Math.PI * 2 * 2.2 + this.rand() * 0.5;
        const rad = 0.10 + 0.18 * this.rand() + 0.10 * t;
        const y = lantern.y - 0.28 + t * 0.95 + (this.rand() - 0.5) * 0.10;
        const x = lantern.x + Math.cos(ang) * rad;
        const z = lantern.z + Math.sin(ang) * rad;
        const tx = -Math.sin(ang) * (0.55 + 0.35 * this.rand());
        const tz = Math.cos(ang) * (0.55 + 0.35 * this.rand());
        const vy = 0.55 + 0.55 * this.rand();
        const warm = 0.55 + 0.45 * this.rand();
        this.sparks.spawn(
          x, y, z,
          tx, vy, tz,
          0.26 + 0.22 * this.rand(),
          0.032 + 0.026 * this.rand(),
          1.15, 0.58 + 0.24 * warm, 0.16 + 0.10 * warm,
          0.35, 0.9,
        );
        this.sparksSpawned++;
      }
    }
    this.sparks.update(d);
    (this.scene.userData as Record<string, unknown>).spielerRecede = {
      x: this.recedeX, z: this.recedeZ, r: SPIELER_FEEDBACK.levelUpRecedeR, k: this.recedeK,
    };
  }

  reset(): void {
    this.pickupAge = 99;
    this.levelAge = 99;
    this.healAge = 99;
    this.lanternK = 1;
    this.healK = 0;
    this.recedeK = 0;
    this.sparks.clear();
  }

  dispose(): void {
    this.scene.remove(this.sparks.points);
    this.sparks.dispose();
  }
}
