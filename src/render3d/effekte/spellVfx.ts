/**
 * Orchestrierung der v3-Zaubareffekte (K26 Feuerball, K27 Blitz).
 *
 * Haengt an der bestehenden Effekt-Ebene (app/effects.ts): liest die
 * Ember-Projektile aus dem Bind-Projektilsatz und die Blitz-Einschlaege aus
 * `bindSource.stormEvents` (neu, tick-genau) und rendert dafuer:
 * - Feuerball: Raymarch-Volumen (Kopf/Schweif/Kern/Hitzeflimmern), Funken,
 *   Rauch, Licht auf Boden/Gegner, Einschlag, Nachbrennen, Brandfleck,
 *   kurzes Brennen am getroffenen Gegner.
 * - Blitz: Wolken-Vorzeichen (0,15 s), raumliche verzweigte Blitzgeometrie
 *   mit 2-3 Nachzuckungen, Lichtstoss mit Schlagschatten, Druckwelle exakt
 *   bis 2,0 m, Erdbrocken, Funken, Dampf, verzweigter Brandfleck.
 *
 * Keine Allokation im Frame-Hot-Path (Pools in Konstruktor-Groesse).
 */
import * as THREE from "three";
import { pxToM } from "../../sim/units";
import { heightNearest } from "../worldfield";
import {
  EFFECT_TIERS, FIREBALL_PHASES, LIGHTNING_PHASES, PHOTOSENSITIVITY, SPELL_FX,
  effectTier, fireballShapeSignature, lightningShapeSignature, shapeKey,
  seededRandom, FlashLimiter, lightningFlashEnvelope, type EffectTier,
} from "./model";
import { SparkSystem, SmokeSystem, RockSystem, DecalSystem, RingSystem, DECAL_VERT } from "./particles";
import { FireVolumeSystem, type FireVolume, type FireTech } from "./fireball";
import { LightningRenderer, skyStartHeightM } from "./lightning";

export interface SpellProjectileView {
  active: boolean;
  weaponId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface SpellStormEvent {
  tick: number;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  chain: boolean;
}

export interface SpellVfxOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  tablet: boolean;
  playSound?: (id: string) => void;
  lowResH?: () => number;
  fovDeg?: () => number;
  fireTech?: FireTech;
  /** Spiel rendert linear + OutputPass (ACES/sRGB); Buehne direkt. */
  linearOutput?: boolean;
}

interface StrikeSlot {
  active: boolean;
  age: number;
  x: number;
  z: number;
  groundY: number;
  seed: number;
  boltStarted: boolean;
  strikeT: number;
  twitch: number;
  nextTwitchAt: number;
  /** Starthoehe ueber dem oberen Bildrand (Blitz kommt vom Himmel). */
  skyH: number;
  fadeDone: boolean;
  boltHidden: boolean;
  flashAllowed: boolean;
  boltIntensity: number;
  cloudVisible: boolean;
  telegraph: boolean;
}

interface ChainSlot {
  active: boolean;
  age: number;
  life: number;
  boltSlot: number;
  seed: number;
  x0: number; z0: number; y0: number;
  x1: number; z1: number; y1: number;
  twitchDone: boolean;
  intensity: number;
}

const FLIGHT_H = SPELL_FX.fireball.flightHeightM;
const EMBER_CAP = 512;

export class SpellVfxLayer {
  readonly tier: EffectTier;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly playSound: (id: string) => void;
  private readonly lowResH: () => number;
  private readonly fovDeg: () => number;
  private readonly sparks: SparkSystem;
  private readonly smoke: SmokeSystem;
  private readonly rocks: RockSystem;
  private readonly decals: DecalSystem;
  private readonly rings: RingSystem;
  private readonly fire: FireVolumeSystem;
  private readonly bolt: LightningRenderer;
  private readonly smokeR: number;
  private readonly smokeG: number;
  private readonly smokeB: number;
  private readonly dustR: number;
  private readonly dustG: number;
  private readonly dustB: number;
  private readonly fireLights: THREE.PointLight[] = [];
  private readonly lightningLights: THREE.PointLight[] = [];
  private readonly shadowSpot: THREE.SpotLight | null = null;
  private readonly shadowTarget = new THREE.Object3D();
  private readonly flashLimiter = new FlashLimiter();
  private readonly rng = seededRandom(0x5eed1234);
  private time = 0;
  private seq = 1;
  private updateMsAvg = 0;
  private updateMsMax = 0;
  private frameCount = 0;
  private flashCount = 0;
  private lastFlashAt = -99;
  private bench = false;
  private benchFire: FireVolume[] = [];
  private benchStrikeAge: number[] = [];

  // Ember-Tracking (Projektil-Slot -> Flug-Volumen)
  private emberWasActive = new Uint8Array(EMBER_CAP);
  private emberPrevLife = new Float32Array(EMBER_CAP);
  private emberVol: (FireVolume | null)[] = new Array(EMBER_CAP).fill(null);
  private emberLastX = new Float32Array(EMBER_CAP);
  private emberLastZ = new Float32Array(EMBER_CAP);
  private emberSparkAcc = new Float32Array(EMBER_CAP);
  private emberSmokeAcc = new Float32Array(EMBER_CAP);

  private readonly strikes: StrikeSlot[] = [];
  private readonly chains: ChainSlot[] = [];

  constructor(opts: SpellVfxOptions) {
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.tier = effectTier(opts.tablet);
    this.playSound = opts.playSound ?? (() => {});
    this.lowResH = opts.lowResH ?? (() => (typeof window !== "undefined" ? window.innerHeight : 720));
    this.fovDeg = opts.fovDeg ?? (() => opts.camera.fov || 45);
    // Dunkler, warm vom Feuer beleuchteter Rauch (deutlich unter der
    // Kernsättigung). Im linearen Spielpfad liegt derselbe Tone nach
    // ACES/sRGB bei ~71/52/42, in der Buehne direkt bei ~69/52/41.
    const lin = opts.linearOutput === true;
    this.smokeR = lin ? 0.045 : 0.27;
    this.smokeG = lin ? 0.025 : 0.205;
    this.smokeB = lin ? 0.017 : 0.16;
    // Weicher, erdfarbener Staub (K84): auf der Buehne direkt sichtbar, im
    // linearen Spielpfad nach ACES/sRGB heller graubraun statt schwarz.
    this.dustR = lin ? 0.100 : 0.34;
    this.dustG = lin ? 0.086 : 0.30;
    this.dustB = lin ? 0.070 : 0.25;

    this.sparks = new SparkSystem(this.tier.maxSparks);
    this.smoke = new SmokeSystem(this.tier.maxSmoke);
    this.rocks = new RockSystem(this.tier.earthClods);
    this.decals = new DecalSystem(this.tier.maxDecals, this.tier.name === "tablet");
    this.rings = new RingSystem(Math.max(6, Math.floor(this.tier.maxDecals / 2)));
    this.fire = new FireVolumeSystem(this.scene, this.tier, opts.fireTech ?? "raymarch");
    this.bolt = new LightningRenderer(this.scene, this.tier);
    this.scene.add(this.sparks.points, this.smoke.points, this.rocks.mesh, this.decals.mesh, this.rings.mesh);

    for (let i = 0; i < this.tier.fireLights; i++) {
      const l = new THREE.PointLight(0xffa040, 0, 7.5, 2);
      l.castShadow = false;
      l.layers.enable(1);
      this.scene.add(l);
      this.fireLights.push(l);
    }
    for (let i = 0; i < this.tier.lightningLights; i++) {
      const l = new THREE.PointLight(0xbcd6ff, 0, 15, 2);
      l.castShadow = false;
      l.layers.enable(1);
      this.scene.add(l);
      this.lightningLights.push(l);
    }
    if (this.tier.shadowFlash) {
      const spot = new THREE.SpotLight(0xc4dcff, 0, 30, 0.95, 0.45, 2);
      spot.castShadow = true;
      spot.shadow.mapSize.set(this.tier.shadowMapSize, this.tier.shadowMapSize);
      spot.shadow.camera.near = 1;
      spot.shadow.camera.far = 26;
      spot.shadow.bias = -0.001;
      spot.shadow.normalBias = 0.04;
      spot.shadow.autoUpdate = false;
      spot.layers.enable(1);
      this.scene.add(spot);
      this.scene.add(this.shadowTarget);
      spot.target = this.shadowTarget;
      this.shadowSpot = spot;
    }

    for (let i = 0; i < this.tier.maxStrikes; i++) {
      this.strikes.push({
        active: false, age: 0, x: 0, z: 0, groundY: 0, seed: i + 1,
        boltStarted: false, strikeT: 0, twitch: 0, nextTwitchAt: 0.083, skyH: 12,
        fadeDone: false, boltHidden: false, flashAllowed: false, boltIntensity: 1,
        cloudVisible: false, telegraph: false,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.chains.push({
        active: false, age: 0, life: 0.24, boltSlot: this.tier.maxStrikes + i, seed: i + 1,
        x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, twitchDone: false, intensity: 1,
      });
    }
  }

  private ensureEmberCapacity(n: number): void {
    if (n <= this.emberWasActive.length) return;
    const cap = Math.max(n, this.emberWasActive.length * 2);
    const grow = <T extends Uint8Array | Float32Array>(a: T, len: number): T => {
      const b = new (a.constructor as { new (n: number): T })(len);
      b.set(a);
      return b;
    };
    this.emberWasActive = grow(this.emberWasActive, cap);
    this.emberPrevLife = grow(this.emberPrevLife, cap);
    this.emberLastX = grow(this.emberLastX, cap);
    this.emberLastZ = grow(this.emberLastZ, cap);
    this.emberSparkAcc = grow(this.emberSparkAcc, cap);
    this.emberSmokeAcc = grow(this.emberSmokeAcc, cap);
    while (this.emberVol.length < cap) this.emberVol.push(null);
  }

  /** Liest den echten Bind-Projektilsatz und fuehrt Flug/Einschlag der Feuerbaelle nach. */
  syncEmberProjectiles(pool: readonly SpellProjectileView[] | null, dt: number): void {
    if (!pool) return;
    this.ensureEmberCapacity(pool.length);
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      const isEmber = p.active && p.weaponId === "ember";
      const was = this.emberWasActive[i] === 1;
      const reused = was && isEmber && p.life > this.emberPrevLife[i] + 0.5;
      if (isEmber && (!was || reused)) {
        if (this.emberVol[i]) this.fire.releaseFlight(this.emberVol[i]);
        const x = pxToM(p.x);
        const z = pxToM(p.y);
        const g = heightNearest(x, z);
        const seed = this.seq++;
        const vol = this.fire.spawnFlight(x, g + FLIGHT_H, z, p.vx || 1, p.vy || 0, seed);
        this.emberVol[i] = vol;
        this.emberLastX[i] = x;
        this.emberLastZ[i] = z;
        this.emberSparkAcc[i] = 0;
        this.emberSmokeAcc[i] = 0;
        // Entzuendung in Miras Hand: kurzer Funken-/Glutstoss.
        for (let k = 0; k < Math.max(3, Math.floor(this.tier.fireSparksPerBall / 3)); k++) {
          const a = this.rng() * Math.PI * 2;
          const sp = 0.4 + this.rng() * 1.1;
          this.sparks.spawn(
            x, g + FLIGHT_H, z,
            Math.cos(a) * sp, 0.4 + this.rng() * 1.2, Math.sin(a) * sp,
            0.18 + this.rng() * 0.22, 0.06 + this.rng() * 0.05,
            1.1, 0.78, 0.30, -3.0, 2.2,
          );
        }
      } else if (isEmber && was) {
        const x = pxToM(p.x);
        const z = pxToM(p.y);
        const g = heightNearest(x, z);
        this.fire.syncFlight(this.emberVol[i], x, g + FLIGHT_H, z, p.vx, p.vy);
        this.emberLastX[i] = x;
        this.emberLastZ[i] = z;
        // Funken + Schweifrauch waehrend des Flugs.
        const dirLen = Math.hypot(p.vx, p.vy) || 1;
        const dx = p.vx / dirLen, dz = p.vy / dirLen;
        this.emberSparkAcc[i] += dt * this.tier.fireSparksPerBall;
        while (this.emberSparkAcc[i] >= 1) {
          this.emberSparkAcc[i] -= 1;
          const back = 0.25 + this.rng() * 0.35;
          const lat = (this.rng() - 0.5) * 0.35;
          this.sparks.spawn(
            x - dx * back - dz * lat, g + FLIGHT_H + (this.rng() - 0.5) * 0.22, z - dz * back + dx * lat,
            -dx * (0.5 + this.rng() * 0.9) + (this.rng() - 0.5) * 0.5,
            0.25 + this.rng() * 0.9,
            -dz * (0.5 + this.rng() * 0.9) + (this.rng() - 0.5) * 0.5,
            0.24 + this.rng() * 0.38, 0.05 + this.rng() * 0.055,
            1.1, 0.58 + this.rng() * 0.28, 0.15, -3.2, 1.9,
          );
        }
        this.emberSmokeAcc[i] += dt;
        const smokeEvery = this.tier.name === "tablet" ? 0.11 : 0.06;
        if (this.emberSmokeAcc[i] >= smokeEvery) {
          this.emberSmokeAcc[i] = 0;
          // Dunkle, warm beleuchtete Rauchwolke hinter den Flammenzungen
          // (>= 0,45 m hinter dem Kopf), deutlich dunkler als der Feuerkern.
          const back = 0.46 + this.rng() * 0.22;
          const lat = (this.rng() - 0.5) * 0.34;
          this.smoke.spawn(
            x - dx * back - dz * lat, g + FLIGHT_H + 0.03 + this.rng() * 0.18, z - dz * back + dx * lat,
            -dx * 0.28 + (this.rng() - 0.5) * 0.24, 0.28 + this.rng() * 0.22, -dz * 0.28 + (this.rng() - 0.5) * 0.24,
            0.85 + this.rng() * 0.25, 0.26 + this.rng() * 0.10, 0.62 + this.rng() * 0.20,
            this.smokeR, this.smokeG, this.smokeB, 0.72,
          );
        }
      } else if (!isEmber && was) {
        const x = this.emberLastX[i];
        const z = this.emberLastZ[i];
        this.spawnEmberImpact(x, z, this.seq++);
        if (this.emberVol[i]) this.fire.releaseFlight(this.emberVol[i]);
        this.emberVol[i] = null;
      }
      this.emberWasActive[i] = isEmber ? 1 : 0;
      this.emberPrevLife[i] = p.life;
    }
  }

  private spawnEmberImpact(x: number, z: number, seed: number): void {
    const g = heightNearest(x, z);
    this.fire.spawnImpact(x, g, z, seed);
    this.fire.spawnAfterburn(x + 0.27, g, z - 0.10, seed + 1, 1.0);
    if (this.tier.name !== "tablet") {
      this.fire.spawnAfterburn(x - 0.25, g, z + 0.16, seed + 2, 0.84);
      this.fire.spawnAfterburn(x + 0.03, g, z + 0.30, seed + 3, 0.70);
    }
    this.decals.spawn(x, g + 0.16, z, 1.55, SPELL_FX.fireball.scorchS, ((seed * 37) % 97) / 97, 0);
    // Flammenstoss-Funken
    for (let k = 0; k < this.tier.impactSparks; k++) {
      const a = this.rng() * Math.PI * 2;
      const sp = 0.7 + this.rng() * 2.6;
      this.sparks.spawn(
        x + Math.cos(a) * 0.08, g + 0.22 + this.rng() * 0.25, z + Math.sin(a) * 0.08,
        Math.cos(a) * sp, 0.7 + this.rng() * 2.4, Math.sin(a) * sp,
        0.28 + this.rng() * 0.5, 0.06 + this.rng() * 0.075,
        1.1, 0.60 + this.rng() * 0.3, 0.14, -5.5, 1.4,
      );
    }
    // Dunkle Rauchwolke steigt hinter der Flammensaeule auf (auf dem Tablet
    // weniger Puffs, gleiche Farbe/Groesse), bleibt unter der Kerntemperatur.
    const impactPuffs = this.tier.name === "tablet" ? 3 : 5;
    for (let k = 0; k < impactPuffs; k++) {
      const a = (k / impactPuffs) * Math.PI * 2 + this.rng() * 0.5;
      const r = 0.12 + this.rng() * 0.22;
      this.smoke.spawn(
        x + Math.cos(a) * r, g + 0.42 + this.rng() * 0.35, z + Math.sin(a) * r,
        Math.cos(a) * 0.16, 0.50 + this.rng() * 0.30, Math.sin(a) * 0.16,
        0.85 + this.rng() * 0.25, 0.28 + this.rng() * 0.06, 0.50 + this.rng() * 0.15,
        this.smokeR, this.smokeG, this.smokeB, 0.64,
      );
    }
    // Nachbrennen: gluehende Funken steigen auf.
    const ab = this.tier.afterburnSparks;
    for (let k = 0; k < ab; k++) {
      const a = this.rng() * Math.PI * 2;
      this.sparks.spawn(
        x + Math.cos(a) * 0.18, g + 0.15, z + Math.sin(a) * 0.18,
        Math.cos(a) * 0.3, 0.5 + this.rng() * 1.1, Math.sin(a) * 0.3,
        0.5 + this.rng() * 0.7, 0.045 + this.rng() * 0.045,
        1.1, 0.52, 0.14, -1.2, 1.1,
      );
    }
  }

  /** Kurzes Brennen am getroffenen Gegner (Hit-Sink ruft das je Ember-Treffer). */
  spawnEmberBurn(xPx: number, yPx: number, follow?: { x: number; z: number; yGround: number; alive: boolean }): void {
    const x = pxToM(xPx);
    const z = pxToM(yPx);
    const g = heightNearest(x, z);
    this.fire.spawnBurn(x, g, z, this.seq++, follow ?? null);
    for (let k = 0; k < this.tier.burnSparks; k++) {
      const a = this.rng() * Math.PI * 2;
      const sp = 0.25 + this.rng() * 0.75;
      this.sparks.spawn(
        x + (this.rng() - 0.5) * 0.25, g + 0.55 + this.rng() * 0.35, z + (this.rng() - 0.5) * 0.25,
        Math.cos(a) * sp, 0.5 + this.rng() * 1.1, Math.sin(a) * sp,
        0.35 + this.rng() * 0.45, 0.04 + this.rng() * 0.04,
        1.1, 0.56, 0.16, -1.5, 1.3,
      );
    }
  }

  /** Blitz-Einschlag (Primaer oder Ketten-Sprung) aus der Sim. */
  spawnStormEvent(ev: SpellStormEvent): void {
    if (ev.chain) {
      this.spawnChain(ev);
      return;
    }
    const x = pxToM(ev.x);
    const z = pxToM(ev.y);
    const g = heightNearest(x, z);
    let slot = this.strikes.find((s) => !s.active);
    if (!slot) {
      slot = this.strikes[0];
      this.bolt.hideBolt(0);
      this.bolt.hideCloud(0);
    }
    const idx = this.strikes.indexOf(slot);
    slot.active = true;
    slot.age = 0;
    slot.x = x; slot.z = z; slot.groundY = g;
    slot.seed = this.seq++;
    slot.boltStarted = false;
    slot.strikeT = 0;
    slot.twitch = 0;
    slot.nextTwitchAt = SPELL_FX.lightning.twitchWindowS / Math.max(1, this.tier.twitches - 1);
    slot.fadeDone = false;
    slot.boltHidden = false;
    slot.flashAllowed = false;
    slot.boltIntensity = 1;
    slot.cloudVisible = true;
    slot.telegraph = true;
    // Vorzeichen: Wolken-Gluehen + kalte, unregelmaessige Erdrisse bis 2,0 m
    // (kein Reifen, keine radialen Speichen); endet mit dem Hauptschlag.
    this.decals.spawn(x, g + 0.16, z, 2 * SPELL_FX.lightning.radiusM, SPELL_FX.lightning.presignS, (slot.seed % 97) / 97, 3);
    this.bolt.hideBolt(idx);
  }

  private spawnChain(ev: SpellStormEvent): void {
    let c = this.chains.find((s) => !s.active);
    if (!c) {
      c = this.chains[0];
      this.bolt.hideBolt(c.boltSlot);
    }
    const x0 = pxToM(ev.fromX), z0 = pxToM(ev.fromY);
    const x1 = pxToM(ev.x), z1 = pxToM(ev.y);
    const y0 = heightNearest(x0, z0) + 0.75;
    const y1 = heightNearest(x1, z1) + 0.75;
    c.active = true;
    c.age = 0;
    c.life = 0.24;
    c.seed = this.seq++;
    c.x0 = x0; c.y0 = y0; c.z0 = z0;
    c.x1 = x1; c.y1 = y1; c.z1 = z1;
    c.twitchDone = false;
    c.intensity = 0.95;
    const cam = this.camera.position;
    this.bolt.buildChainArc(c.boltSlot, x0, y0, z0, x1, y1, z1, c.seed, c.intensity, cam.x, cam.y, cam.z);
    // kleine Funken am Kettenziel
    const g = heightNearest(x1, z1);
    for (let k = 0; k < Math.max(4, Math.floor(this.tier.lightningSparks / 6)); k++) {
      const a = this.rng() * Math.PI * 2;
      const sp = 0.6 + this.rng() * 1.8;
      this.sparks.spawn(
        x1, g + 0.55, z1,
        Math.cos(a) * sp, 0.5 + this.rng() * 1.6, Math.sin(a) * sp,
        0.2 + this.rng() * 0.3, 0.035 + this.rng() * 0.04,
        0.72, 0.86, 1.0, -4.0, 1.5,
      );
    }
  }

  private spawnStormImpact(slot: StrikeSlot, x: number, z: number, g: number, seed: number): void {
    // Kein weisser Reifen: glimmende Risse, Brandrand, Staubwelle bis 2,0 m.
    this.decals.spawn(x, g + 0.16, z, 2 * SPELL_FX.lightning.radiusM, SPELL_FX.lightning.cracksS, (seed % 97) / 97, 2);
    this.decals.spawn(x, g + 0.16, z, 2 * SPELL_FX.lightning.radiusM, SPELL_FX.lightning.scorchS, (seed % 97) / 97, 1);
    this.decals.spawn(x, g + 0.16, z, 2 * SPELL_FX.lightning.radiusM, SPELL_FX.lightning.dustWaveS, ((seed + 11) % 97) / 97, 4);
    // Weiche Staubwolke (K84): breite, helle Schwaden laufen bis ~2,0 m aus,
    // statt dunkler polygoner Bloecke; PC mehr Puffs, Tablet weniger.
    const dustPuffs = this.tier.name === "tablet" ? 10 : 16;
    for (let k = 0; k < dustPuffs; k++) {
      const a = (k / dustPuffs) * Math.PI * 2 + this.rng() * 0.5;
      const r0 = 0.22 + this.rng() * 0.22;
      const sp = 1.8 + this.rng() * 1.1;
      this.smoke.spawn(
        x + Math.cos(a) * r0, g + 0.16 + this.rng() * 0.10, z + Math.sin(a) * r0,
        Math.cos(a) * sp, 0.22 + this.rng() * 0.20, Math.sin(a) * sp,
        0.66 + this.rng() * 0.26, 0.52 + this.rng() * 0.18, 0.62 + this.rng() * 0.32,
        this.dustR, this.dustG, this.dustB, 0.42 + this.rng() * 0.10,
      );
    }
    // Etwas Staub steigt direkt ueber dem Einschlag auf (weicher Kern).
    const centerPuffs = this.tier.name === "tablet" ? 3 : 5;
    for (let k = 0; k < centerPuffs; k++) {
      this.smoke.spawn(
        x + (this.rng() - 0.5) * 0.55, g + 0.22 + this.rng() * 0.35, z + (this.rng() - 0.5) * 0.55,
        (this.rng() - 0.5) * 0.35, 0.28 + this.rng() * 0.25, (this.rng() - 0.5) * 0.35,
        0.62 + this.rng() * 0.24, 0.52 + this.rng() * 0.22, 0.58 + this.rng() * 0.28,
        this.dustR, this.dustG, this.dustB, 0.34 + this.rng() * 0.10,
      );
    }
    // Kleine, runde Erdkruemel statt grosser dunkler Klotze.
    for (let k = 0; k < this.tier.earthClods; k++) {
      const a = this.rng() * Math.PI * 2;
      const r = 0.1 + this.rng() * 0.35;
      const sp = 1.0 + this.rng() * 2.4;
      this.rocks.spawn(
        x + Math.cos(a) * r, g + 0.14, z + Math.sin(a) * r,
        Math.cos(a) * sp, 1.8 + this.rng() * 2.0, Math.sin(a) * sp,
        0.55 + this.rng() * 0.45, 0.012 + this.rng() * 0.022, g, seed + k,
      );
    }
    // Funken (ueberwiegend kalt, einige gluehende Brandspritzer)
    for (let k = 0; k < this.tier.lightningSparks; k++) {
      const a = this.rng() * Math.PI * 2;
      const sp = 1.2 + this.rng() * 4.6;
      const warm = this.rng() < 0.22;
      this.sparks.spawn(
        x + Math.cos(a) * 0.15, g + 0.2 + this.rng() * 0.25, z + Math.sin(a) * 0.15,
        Math.cos(a) * sp, 0.7 + this.rng() * 3.4, Math.sin(a) * sp,
        0.24 + this.rng() * 0.5, 0.032 + this.rng() * 0.055,
        warm ? 1.0 : 0.78, warm ? 0.55 : 0.88, warm ? 0.15 : 1.0, -6.0, 1.3,
      );
    }
    // Dampf
    for (let k = 0; k < this.tier.steamPuffs; k++) {
      const a = this.rng() * Math.PI * 2;
      const r = this.rng() * 0.9;
      this.smoke.spawn(
        x + Math.cos(a) * r, g + 0.18 + this.rng() * 0.2, z + Math.sin(a) * r,
        Math.cos(a) * 0.35, 0.75 + this.rng() * 0.9, Math.sin(a) * 0.35,
        1.1 + this.rng() * 0.9, 0.24 + this.rng() * 0.16, 0.65 + this.rng() * 0.5,
        0.55, 0.63, 0.72, 0.26,
      );
    }
  }

  /** Debug-/Beleg-Inszenierung: n Feuerbaelle + n Blitze gleichzeitig ([rechner]). */
  startBench(nFire = 8, nStrike = 3): void {
    this.bench = true;
    this.benchFire.length = 0;
    this.benchStrikeAge.length = 0;
    this.clear();
    const px = 0, pz = 0;
    for (let i = 0; i < nFire; i++) {
      const a = (i / Math.max(1, nFire)) * Math.PI * 2;
      const x = px + Math.cos(a) * 2.6;
      const z = pz + Math.sin(a) * 2.6;
      const g = heightNearest(x, z);
      const vol = this.fire.spawnFlight(x, g + FLIGHT_H, z, -Math.sin(a), Math.cos(a), i + 1);
      if (vol) this.benchFire.push(vol);
    }
    for (let i = 0; i < nStrike; i++) {
      const a = (i / Math.max(1, nStrike)) * Math.PI * 2 + 0.4;
      const x = px + Math.cos(a) * 4.2;
      const z = pz + Math.sin(a) * 4.2;
      this.benchStrikeAge.push(0);
      this.spawnStormEvent({ tick: 0, x: x * 32, y: z * 32, fromX: 0, fromY: 0, chain: false });
    }
  }

  stopBench(): void {
    this.bench = false;
    this.benchFire.length = 0;
    this.benchStrikeAge.length = 0;
    this.clear();
  }

  update(dt: number, camera: THREE.Camera): void {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    this.time += dt;
    this.frameCount++;
    const scale = (this.lowResH() * 0.5 / Math.tan((this.fovDeg() * Math.PI) / 360)) * 1.45;
    this.sparks.setPointScale(scale);
    this.smoke.setPointScale(scale);

    if (this.bench) {
      // 8 Feuerbaelle kreisen, 3 Blitze zucken dauerhaft (gleiche Shader/Pools).
      const cx = this.camera.position.x;
      const cz = this.camera.position.z;
      // Demo-Positionen um den Spieler-Bildmittelpunkt (Welt 0,0 reicht; Kamera schaut dorthin)
      void cx; void cz;
      for (let i = 0; i < this.benchFire.length; i++) {
        const v = this.benchFire[i];
        if (!v) continue;
        const a = this.time * 0.9 + (i / Math.max(1, this.benchFire.length)) * Math.PI * 2;
        const x = Math.cos(a) * 2.6;
        const z = Math.sin(a) * 2.6;
        const g = heightNearest(x, z);
        this.fire.syncFlight(v, x, g + FLIGHT_H, z, -Math.sin(a), Math.cos(a));
      }
      for (let i = 0; i < this.benchStrikeAge.length; i++) {
        this.benchStrikeAge[i] += dt;
        if (this.benchStrikeAge[i] > 0.72) {
          this.benchStrikeAge[i] = 0;
          const a = (i / Math.max(1, this.benchStrikeAge.length)) * Math.PI * 2 + 0.4;
          const x = Math.cos(a) * 4.2;
          const z = Math.sin(a) * 4.2;
          this.spawnStormEvent({ tick: 0, x: x * 32, y: z * 32, fromX: 0, fromY: 0, chain: false });
        }
      }
    }

    this.fire.update(dt, this.time);
    this.updateStrikes(dt, camera);
    this.updateChains(dt);
    this.updateLights();
    this.bolt.billboardClouds(camera);
    this.sparks.update(dt);
    this.smoke.update(dt);
    this.rocks.update(dt);
    this.decals.update(dt);
    this.rings.update(dt);

    if (t0 > 0) {
      const ms = performance.now() - t0;
      this.updateMsAvg = this.updateMsAvg * 0.92 + ms * 0.08;
      if (ms > this.updateMsMax) this.updateMsMax = ms;
    }
  }

  private updateStrikes(dt: number, camera: THREE.Camera): void {
    const cam = camera.position;
    for (let idx = 0; idx < this.strikes.length; idx++) {
      const s = this.strikes[idx];
      if (!s.active) continue;
      s.age += dt;
      const pre = SPELL_FX.lightning.presignS;
      if (!s.boltStarted) {
        if (s.age < pre) {
          const k = Math.min(1, s.age / pre);
          s.skyH = skyStartHeightM(camera, s.x, s.groundY, s.z);
          const ci = (0.30 + 0.75 * k * k);
          this.bolt.setCloud(
            idx, s.x, s.groundY + s.skyH, s.z,
            8.6, 5.4, s.seed, this.time, ci, k,
          );
          s.cloudVisible = true;
        } else {
          s.boltStarted = true;
          s.skyH = skyStartHeightM(camera, s.x, s.groundY, s.z);
          s.strikeT = 0;
          s.flashAllowed = this.flashLimiter.allow(this.time);
          s.boltIntensity = s.flashAllowed ? 1.0 : 0.38;
          if (s.flashAllowed) {
            this.flashCount++;
            this.lastFlashAt = this.time;
          }
          this.playSound("storm");
          this.spawnStormImpact(s, s.x, s.z, s.groundY, s.seed);
          this.bolt.buildBolt(
            idx, s.x, s.groundY, s.z, s.skyH,
            s.seed, 0, s.boltIntensity, cam.x, cam.y, cam.z,
          );
          s.boltHidden = false;
          s.twitch = 0;
          s.nextTwitchAt = SPELL_FX.lightning.twitchWindowS / Math.max(1, this.tier.twitches - 1);
        }
        continue;
      }
      s.strikeT += dt;
      const st = s.strikeT;
      const totalTw = this.tier.twitches;
      if (s.twitch + 1 < totalTw && st >= s.nextTwitchAt) {
        s.twitch++;
        s.nextTwitchAt += SPELL_FX.lightning.twitchWindowS / Math.max(1, totalTw - 1);
        const inten = s.boltIntensity * (1 - 0.16 * s.twitch);
        this.bolt.buildBolt(
          idx, s.x, s.groundY, s.z, s.skyH,
          s.seed, s.twitch, inten, cam.x, cam.y, cam.z,
        );
      } else if (!s.fadeDone && st >= SPELL_FX.lightning.twitchWindowS + 0.04) {
        s.fadeDone = true;
        this.bolt.buildBolt(
          idx, s.x, s.groundY, s.z, s.skyH,
          s.seed, s.twitch + 1, s.boltIntensity * 0.34, cam.x, cam.y, cam.z,
        );
      }
      if (st >= SPELL_FX.lightning.boltS && !s.boltHidden) {
        s.boltHidden = true;
        this.bolt.hideBolt(idx);
      }
      const cloudFade = 1 - Math.min(1, st / 0.22);
      if (cloudFade > 0.01) {
        this.bolt.setCloud(
          idx, s.x, s.groundY + s.skyH, s.z,
          8.6, 5.4, s.seed, this.time, 1.15 * cloudFade, 1,
        );
      } else if (s.cloudVisible) {
        s.cloudVisible = false;
        this.bolt.hideCloud(idx);
      }
      if (st > SPELL_FX.lightning.boltS + 0.12) {
        s.active = false;
        s.boltHidden = true;
        s.cloudVisible = false;
        this.bolt.hideBolt(idx);
        this.bolt.hideCloud(idx);
      }
    }
  }

  private updateChains(dt: number): void {
    const cam = this.camera.position;
    for (const c of this.chains) {
      if (!c.active) continue;
      c.age += dt;
      if (!c.twitchDone && c.age >= 0.075) {
        c.twitchDone = true;
        this.bolt.buildChainArc(c.boltSlot, c.x0, c.y0, c.z0, c.x1, c.y1, c.z1, c.seed + 17, c.intensity * 0.7, cam.x, cam.y, cam.z);
      }
      if (c.age >= c.life) {
        c.active = false;
        this.bolt.hideBolt(c.boltSlot);
      }
    }
  }

  private updateLights(): void {
    // Feuerlichter: folgen den aktiven Flug-/Einschlag-/Nachbrenn-Volumen.
    let li = 0;
    for (const l of this.fireLights) { l.intensity = 0; }
    for (const v of this.fire.allVolumes) {
      if (!v.active) continue;
      if (li >= this.fireLights.length) break;
      if (v.intensity < 0.02) continue;
      const l = this.fireLights[li++];
      const flick = 0.86 + 0.14 * Math.sin(this.time * 31 + v.seed * 4.7);
      // Flug: K115-Daempfung (flutet den Boden bei 5:00 nicht mehr).
      // Einschlag/Nachbrennen (K83): Licht in die Flammenmitte heben und
      // schwaecher halten, sonst brennt der Boden unter der Lichtquelle aus.
      let base: number;
      let lift: number;
      if (v.kind === "flight") {
        base = this.tier.name === "tablet" ? 4 : 6;
        lift = 0.08;
      } else if (v.kind === "impact") {
        base = 7.5;
        lift = 0.55;
      } else if (v.kind === "afterburn") {
        base = 1.8;
        lift = 0.28;
      } else {
        base = 3;
        lift = 0.08;
      }
      l.position.set(v.x, v.y + lift, v.z);
      l.intensity = base * v.intensity * flick;
    }
    // Blitzlichter: Vorzeichen-Wolke + Einschlag-Lichtstoss.
    for (const l of this.lightningLights) l.intensity = 0;
    let bestFlash = 0;
    let bestStrike: StrikeSlot | null = null;
    let lpi = 0;
    for (const s of this.strikes) {
      if (!s.active) continue;
      const pre = SPELL_FX.lightning.presignS;
      let cloudI = 0;
      let impactI = 0;
      if (!s.boltStarted) {
        const k = Math.min(1, s.age / pre);
        cloudI = k * k * 0.9;
      } else {
        cloudI = Math.exp(-s.strikeT * 12) * 0.7;
        if (s.flashAllowed) impactI = lightningFlashEnvelope(s.strikeT);
      }
      if (impactI > bestFlash) { bestFlash = impactI; bestStrike = s; }
      if (lpi < this.lightningLights.length) {
        const l = this.lightningLights[lpi++];
        if (impactI >= cloudI) {
          l.position.set(s.x, s.groundY + 0.75, s.z);
          l.intensity = impactI * (this.tier.name === "tablet" ? 26 : 34);
        } else {
          l.position.set(s.x, s.groundY + SPELL_FX.lightning.cloudHeightM, s.z);
          l.intensity = cloudI * (this.tier.name === "tablet" ? 20 : 26);
        }
      }
    }
    if (this.shadowSpot) {
      const spot = this.shadowSpot;
      if (bestStrike && bestFlash > 0.01) {
        const s = bestStrike;
        spot.position.set(s.x + 1.8, s.groundY + SPELL_FX.lightning.cloudHeightM + 1.2, s.z + 1.2);
        this.shadowTarget.position.set(s.x, s.groundY, s.z);
        spot.target = this.shadowTarget;
        this.shadowTarget.updateMatrixWorld();
        spot.intensity = bestFlash * 520;
        spot.shadow.needsUpdate = true;
      } else {
        spot.intensity = 0;
      }
    }
  }

  /** Technik-Umschalter fuer den Technik-Vergleich (raymarch | shells | hybrid). */
  setFireTech(tech: FireTech): string {
    this.fire.setTech(tech);
    return this.fire.fireTech;
  }

  /** Debug-/Beleg-Inszenierung: Feuerball-Flug an Weltposition (Meter). */
  debugFireball(xM: number, zM: number, dirX = 1, dirZ = 0): boolean {
    const g = heightNearest(xM, zM);
    const vol = this.fire.spawnFlight(xM, g + FLIGHT_H, zM, dirX, dirZ, this.seq++);
    if (!vol) return false;
    const l = Math.hypot(dirX, dirZ) || 1;
    const dx = dirX / l, dz = dirZ / l;
    for (let k = 0; k < Math.max(8, this.tier.fireSparksPerBall); k++) {
      const back = 0.2 + this.rng() * 0.65;
      const lat = (this.rng() - 0.5) * 0.35;
      this.sparks.spawn(
        xM - dx * back - dz * lat, g + FLIGHT_H + (this.rng() - 0.5) * 0.25, zM - dz * back + dx * lat,
        -dx * (0.4 + this.rng() * 1.0), 0.3 + this.rng() * 0.9, -dz * (0.4 + this.rng() * 1.0),
        0.3 + this.rng() * 0.5, 0.035 + this.rng() * 0.04,
        1.0, 0.55 + this.rng() * 0.25, 0.14, -3.2, 1.8,
      );
    }
    // Dunkle Rauchwolke erst hinter den Flammenzungen (Beleg-Buehne): 7
    // ueberlappende Puffs, PC und Tablet gleiche Wolke.
    const puffs = 7;
    for (let k = 0; k < puffs; k++) {
      const back = 0.40 + k * 0.10 + this.rng() * 0.08;
      const lat = (this.rng() - 0.5) * 0.34;
      this.smoke.spawn(
        xM - dx * back - dz * lat, g + FLIGHT_H + 0.02 + (k % 3) * 0.07 + this.rng() * 0.08, zM - dz * back + dx * lat,
        -dx * 0.26 + (this.rng() - 0.5) * 0.22, 0.26 + this.rng() * 0.22, -dz * 0.26 + (this.rng() - 0.5) * 0.22,
        0.95 + k * 0.04, 0.25 + k * 0.012, 0.55, this.smokeR, this.smokeG, this.smokeB, 0.78,
      );
    }
    return true;
  }

  debugImpact(xM: number, zM: number): void {
    this.spawnEmberImpact(xM, zM, this.seq++);
  }

  debugStorm(xM: number, zM: number): void {
    this.spawnStormEvent({ tick: 0, x: xM * 32, y: zM * 32, fromX: 0, fromY: 0, chain: false });
  }

  /** Deterministischer Beleg-Schritt (Spiel pausiert, Effekt laeuft um dt weiter). */
  debugStep(dt: number, camera: THREE.Camera): void {
    this.update(dt, camera);
  }

  metrics(): Record<string, unknown> {
    const fireSig = fireballShapeSignature(this.tier);
    const boltSig = lightningShapeSignature(this.tier);
    let flight = 0;
    let fireMaxAge = 0;
    let impactAge = -1;
    for (const v of this.fire.allVolumes) {
      if (!v.active) continue;
      if (v.kind === "flight") { flight++; if (v.age > fireMaxAge) fireMaxAge = v.age; }
      if (v.kind === "impact" && v.age > impactAge) impactAge = v.age;
    }
    let activeStrikes = 0;
    let strikeAge = -1;
    let strikeT = -1;
    let strikeBoltStarted = false;
    for (const s of this.strikes) {
      if (!s.active) continue;
      activeStrikes++;
      if (s.age > strikeAge) {
        strikeAge = s.age;
        strikeT = s.strikeT;
        strikeBoltStarted = s.boltStarted;
      }
    }
    return {
      tier: this.tier.name,
      fireTech: this.fire.fireTech,
      shapeKey: shapeKey(fireSig),
      fireShape: fireSig,
      lightningShape: boltSig,
      fireballShapeKey: shapeKey(fireSig),
      lightningShapeKey: shapeKey(boltSig),
      fireballs: flight,
      fireVolumes: this.fire.activeCount,
      fireMaxAge,
      impactAge,
      strikes: activeStrikes,
      strikeAge,
      strikeT,
      strikeBoltStarted,
      bolts: this.bolt.activeBolts,
      sparks: this.sparks.count,
      smoke: this.smoke.count,
      rocks: this.rocks.count,
      decals: this.decals.count,
      rings: this.rings.count,
      flashes: this.flashCount,
      flashLastAt: this.lastFlashAt,
      flashRate: this.flashLimiter.count(this.time),
      maxFlashPerSec: PHOTOSENSITIVITY.maxFlashesPerSec,
      maxBrightFraction: PHOTOSENSITIVITY.maxBrightFraction,
      updateMsAvg: this.updateMsAvg,
      updateMsMax: this.updateMsMax,
      frames: this.frameCount,
      phasesFire: FIREBALL_PHASES,
      phasesLightning: LIGHTNING_PHASES,
      bench: this.bench,
    };
  }

  resetStats(): void {
    this.updateMsAvg = 0;
    this.updateMsMax = 0;
    this.frameCount = 0;
    this.flashCount = 0;
  }

  clear(): void {
    this.fire.clear();
    this.bolt.clear();
    this.sparks.clear();
    this.smoke.clear();
    this.rocks.clear();
    this.decals.clear();
    this.rings.clear();
    for (const s of this.strikes) s.active = false;
    for (const c of this.chains) c.active = false;
    for (let i = 0; i < this.emberVol.length; i++) this.emberVol[i] = null;
    this.emberWasActive.fill(0);
    for (const l of this.fireLights) l.intensity = 0;
    for (const l of this.lightningLights) l.intensity = 0;
    if (this.shadowSpot) this.shadowSpot.intensity = 0;
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.sparks.points, this.smoke.points, this.rocks.mesh, this.decals.mesh, this.rings.mesh);
    this.sparks.dispose();
    this.smoke.dispose();
    this.rocks.dispose();
    this.decals.dispose();
    this.rings.dispose();
    this.fire.dispose();
    this.bolt.dispose();
    for (const l of this.fireLights) l.removeFromParent();
    for (const l of this.lightningLights) l.removeFromParent();
    if (this.shadowSpot) {
      this.shadowSpot.removeFromParent();
      this.shadowTarget.removeFromParent();
    }
  }
}
