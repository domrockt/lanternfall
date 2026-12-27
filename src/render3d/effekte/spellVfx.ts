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
import { findeVorrat, type LichtVorrat } from "../licht/vorrat";
import { WaffenLicht, feuerEinschlagEnvelope, blitzLichtEnvelope, WAFFEN_LICHT } from "./waffenLicht";
import type { Schattenwurf } from "../licht/schattenwurf";
import { SparkSystem, SmokeSystem, RockSystem, DecalSystem, RingSystem, DECAL_VERT } from "./particles";
import { FireVolumeSystem, type FireVolume, type FireTech } from "./fireball";
import { LightningRenderer, skyStartHeightM } from "./lightning";
import { miraCastVfx } from "../figures3d";
import { emberOffsetDecay } from "../heroCastGesture";
import { emberStartSlot } from "../heroCastAim";

export interface SpellProjectileView {
  active: boolean;
  weaponId: string;
  /** K452: Evolutions-ID (z. B. "phoenix") fuer die Vogelform. */
  weaponKey?: string;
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
  /** K513: zentrale Waffenlicht-Auswahl (8 Tablet / 16 PC, naechste zur Bildmitte). */
  waffenLicht?: WaffenLicht;
  /** K513: K496-Schattenwurf fuer kurze harte Blitzschatten. */
  schattenwurf?: Schattenwurf;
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
const IMPACT_LIGHT_CAP = 12;

interface EmberImpactLight {
  active: boolean;
  age: number;
  x: number;
  y: number;
  z: number;
  seed: number;
}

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
  private readonly fxRings: RingSystem;
  private readonly fire: FireVolumeSystem;
  private readonly bolt: LightningRenderer;
  private readonly smokeR: number;
  private readonly smokeG: number;
  private readonly smokeB: number;
  private readonly dustR: number;
  private readonly dustG: number;
  private readonly dustB: number;
  private vorrat: LichtVorrat | null;
  private readonly waffenLicht: WaffenLicht | null;
  private readonly schattenwurf: Schattenwurf | null;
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
  // K303: Feuerball startet an der Hand und fliegt vom Koerper weg; der
  // Startversatz (Hand - Sim-Start) klingt weich auf 0 ab.
  private emberGlideAge = new Float32Array(EMBER_CAP);
  private emberHasGlide = new Uint8Array(EMBER_CAP);
  private emberOffX = new Float32Array(EMBER_CAP);
  private emberOffY = new Float32Array(EMBER_CAP);
  private emberOffZ = new Float32Array(EMBER_CAP);
  private emberStartCursor = 0;
  private palmSparkAcc = 0;
  private handTrailT = 0;
  private handTrailAcc = 0;
  private readonly handTrailPos = new THREE.Vector3();

  private readonly strikes: StrikeSlot[] = [];
  private readonly chains: ChainSlot[] = [];
  private readonly impactLights: EmberImpactLight[] = [];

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
    this.fxRings = new RingSystem(Math.max(6, Math.floor(this.tier.maxDecals / 2)));
    this.fire = new FireVolumeSystem(this.scene, this.tier, opts.fireTech ?? "raymarch");
    this.bolt = new LightningRenderer(this.scene, this.tier);
    this.scene.add(this.sparks.points, this.smoke.points, this.rocks.mesh, this.decals.mesh, this.fxRings.mesh);

    // K335: Feuer-, Blitz- und Hand-Licht melden sich am festen Licht-Vorrat
    // an statt eigene PointLights zu bauen (Anzahl sichtbarer Lichter bleibt
    // konstant, keine Shader-Neuuebersetzung bei Zaubern).
    this.vorrat = findeVorrat(this.scene);
    this.waffenLicht = opts.waffenLicht ?? null;
    this.schattenwurf = opts.schattenwurf ?? null;

    for (let i = 0; i < this.tier.maxStrikes; i++) {
      this.strikes.push({
        active: false, age: 0, x: 0, z: 0, groundY: 0, seed: i + 1,
        boltStarted: false, strikeT: 0, twitch: 0, nextTwitchAt: 0.083, skyH: 12,
        fadeDone: false, boltHidden: false, flashAllowed: false, boltIntensity: 1,
        cloudVisible: false, telegraph: false,
      });
    }
    for (let i = 0; i < IMPACT_LIGHT_CAP; i++) {
      this.impactLights.push({ active: false, age: 0, x: 0, y: 0, z: 0, seed: i + 1 });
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
    this.emberGlideAge = grow(this.emberGlideAge, cap);
    this.emberHasGlide = grow(this.emberHasGlide, cap);
    this.emberOffX = grow(this.emberOffX, cap);
    this.emberOffY = grow(this.emberOffY, cap);
    this.emberOffZ = grow(this.emberOffZ, cap);
    while (this.emberVol.length < cap) this.emberVol.push(null);
  }

  /** Liest den echten Bind-Projektilsatz und fuehrt Flug/Einschlag der Feuerbaelle nach. */
  syncEmberProjectiles(pool: readonly SpellProjectileView[] | null, dt: number): void {
    if (!pool) return;
    this.ensureEmberCapacity(pool.length);
    let activeEmbers = 0;
    for (let i = 0; i < this.emberWasActive.length; i++) {
      if (this.emberWasActive[i] === 1) activeEmbers++;
    }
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
        const sy = g + FLIGHT_H;
        // K303: wichtigstes Geschoss aus der Handflaeche, weitere aus freier
        // Hand/Laterne (nie aus der Koerpermitte).
        let hx = x, hy = sy, hz = z;
        const gesturePalm = miraCastVfx.active && miraCastVfx.weight > 0.5;
        let slot = emberStartSlot(activeEmbers, gesturePalm, this.emberStartCursor);
        if (slot === "palm" && miraCastVfx.palm.lengthSq() <= 1e-8) {
          slot = emberStartSlot(1, false, this.emberStartCursor);
        }
        if (slot === "palm") {
          hx = miraCastVfx.palm.x;
          hy = miraCastVfx.palm.y;
          hz = miraCastVfx.palm.z;
        } else {
          this.emberStartCursor++;
          const src = slot === "lantern" ? miraCastVfx.lantern : miraCastVfx.offHand;
          if (src.lengthSq() > 1e-8) {
            hx = src.x; hy = src.y; hz = src.z;
          } else if (miraCastVfx.hand.lengthSq() > 1e-8) {
            hx = miraCastVfx.hand.x; hy = miraCastVfx.hand.y; hz = miraCastVfx.hand.z;
          }
        }
        activeEmbers++;
        this.emberHasGlide[i] = 1;
        this.emberGlideAge[i] = 0;
        this.emberOffX[i] = hx - x;
        this.emberOffY[i] = hy - sy;
        this.emberOffZ[i] = hz - z;
        const seed = this.seq++;
        const isPhoenix = p.weaponKey === "phoenix";
        const vol = this.fire.spawnFlight(hx, hy, hz, p.vx || 1, p.vy || 0, seed, isPhoenix);
        this.emberVol[i] = vol;
        this.emberLastX[i] = x;
        this.emberLastZ[i] = z;
        this.emberSparkAcc[i] = 0;
        this.emberSmokeAcc[i] = 0;
        this.handTrailT = 0.35;
        this.handTrailAcc = 0;
        this.handTrailPos.set(hx, hy, hz);
        // Entzuendung in Miras Hand: kurzer Funken-/Glutstoss.
        for (let k = 0; k < Math.max(3, Math.floor(this.tier.fireSparksPerBall / 3)); k++) {
          const a = this.rng() * Math.PI * 2;
          const sp = 0.4 + this.rng() * 1.1;
          this.sparks.spawn(
            hx, hy, hz,
            Math.cos(a) * sp, 0.4 + this.rng() * 1.2, Math.sin(a) * sp,
            0.18 + this.rng() * 0.22, 0.06 + this.rng() * 0.05,
            1.1, 0.78, 0.30, -3.0, 2.2,
          );
        }
      } else if (isEmber && was) {
        const x = pxToM(p.x);
        const z = pxToM(p.y);
        const g = heightNearest(x, z);
        let vx = x, vy = g + FLIGHT_H, vz = z;
        if (this.emberHasGlide[i] === 1) {
          this.emberGlideAge[i] += dt;
          if (this.emberGlideAge[i] < 0.25) {
            const k = emberOffsetDecay(this.emberGlideAge[i], 0.25);
            vx = x + this.emberOffX[i] * k;
            vy = g + FLIGHT_H + this.emberOffY[i] * k;
            vz = z + this.emberOffZ[i] * k;
          } else {
            this.emberHasGlide[i] = 0;
          }
        }
        this.fire.syncFlight(this.emberVol[i], vx, vy, vz, p.vx, p.vy);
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
            vx - dx * back - dz * lat, vy + (this.rng() - 0.5) * 0.22, vz - dz * back + dx * lat,
            -dx * (0.5 + this.rng() * 0.9) + (this.rng() - 0.5) * 0.5,
            0.25 + this.rng() * 0.9,
            -dz * (0.5 + this.rng() * 0.9) + (this.rng() - 0.5) * 0.5,
            0.24 + this.rng() * 0.38, 0.05 + this.rng() * 0.055,
            1.1, 0.58 + this.rng() * 0.28, 0.15, -3.2, 1.9,
          );
        }
        this.emberSmokeAcc[i] += dt;
        const smokeEvery = this.tier.name === "tablet" ? 0.13 : 0.08;
        if (!(this.emberHasGlide[i] === 1 && this.emberGlideAge[i] < 0.18) && this.emberSmokeAcc[i] >= smokeEvery) {
          this.emberSmokeAcc[i] = 0;
          // K438: duenner dunkler Rauchfaden hinter dem Schweif (>= 0,5 m).
          const back = 0.50 + this.rng() * 0.20;
          const lat = (this.rng() - 0.5) * 0.28;
          this.smoke.spawn(
            vx - dx * back - dz * lat, vy + 0.03 + this.rng() * 0.16, vz - dz * back + dx * lat,
            -dx * 0.24 + (this.rng() - 0.5) * 0.20, 0.26 + this.rng() * 0.20, -dz * 0.24 + (this.rng() - 0.5) * 0.20,
            0.60 + this.rng() * 0.20, 0.20 + this.rng() * 0.08, 0.40 + this.rng() * 0.16,
            this.smokeR, this.smokeG, this.smokeB, 0.46,
          );
        }
      } else if (!isEmber && was) {
        if (activeEmbers > 0) activeEmbers--;
        const x = this.emberLastX[i];
        const z = this.emberLastZ[i];
        this.spawnEmberImpact(x, z, this.seq++);
        if (this.emberVol[i]) this.fire.releaseFlight(this.emberVol[i]);
        this.emberVol[i] = null;
      }
      if (!isEmber) this.emberHasGlide[i] = 0;
      this.emberWasActive[i] = isEmber ? 1 : 0;
      this.emberPrevLife[i] = p.life;
    }
  }

  /** K303: Glut sammelt sich 0,15 s in der Handflaeche (klein, warmes Licht). */
  private updatePalmCharge(dt: number): void {
    const gather = miraCastVfx.active && miraCastVfx.kind === "throw" ? miraCastVfx.gather : 0;
    if (gather <= 0.001) {
      this.palmSparkAcc = 0;
      return;
    }
    const p = miraCastVfx.palm;
    const flick = 0.88 + 0.12 * Math.sin(this.time * 37);
    const vorrat = this.vorrat ?? (this.vorrat = findeVorrat(this.scene));
    vorrat?.melde({
      id: "zauber-hand",
      pos: p,
      farbe: 0xffa040,
      staerke: gather * (this.tier.name === "tablet" ? 1.8 : 2.6) * flick,
      reichweite: 2.2,
      vorrang: 0.9,
    });
    const rate = this.tier.name === "tablet" ? 16 : 28;
    this.palmSparkAcc += dt * rate * (0.35 + 0.65 * gather);
    while (this.palmSparkAcc >= 1) {
      this.palmSparkAcc -= 1;
      const a = this.rng() * Math.PI * 2;
      const b = (this.rng() - 0.5) * Math.PI;
      const r = 0.10 + this.rng() * 0.12;
      const ox = Math.cos(a) * Math.cos(b) * r;
      const oy = Math.sin(b) * r * 0.7;
      const oz = Math.sin(a) * Math.cos(b) * r;
      const life = 0.10 + this.rng() * 0.05;
      this.sparks.spawn(
        p.x + ox, p.y + oy, p.z + oz,
        -ox / life, -oy / life, -oz / life,
        life, 0.028 + this.rng() * 0.022,
        1.25, 0.66 + this.rng() * 0.18, 0.22, 0, 0.8,
      );
    }
  }

  /** K303: nach dem Abschuss kurzer duenner Rauchfaden an der Hand. */
  private updateHandTrail(dt: number): void {
    if (this.handTrailT <= 0) return;
    this.handTrailT -= dt;
    this.handTrailAcc += dt;
    const every = this.tier.name === "tablet" ? 0.08 : 0.05;
    if (this.handTrailAcc >= every) {
      this.handTrailAcc = 0;
      const p = miraCastVfx.active ? miraCastVfx.palm : this.handTrailPos;
      const fade = Math.max(0, Math.min(1, this.handTrailT / 0.35));
      this.smoke.spawn(
        p.x + (this.rng() - 0.5) * 0.05, p.y + 0.02 + this.rng() * 0.04, p.z + (this.rng() - 0.5) * 0.05,
        (this.rng() - 0.5) * 0.10, 0.22 + this.rng() * 0.18, (this.rng() - 0.5) * 0.10,
        0.34 + this.rng() * 0.14, 0.10 + this.rng() * 0.05, 0.30 + this.rng() * 0.12,
        this.smokeR, this.smokeG, this.smokeB, 0.28 * fade + 0.10,
      );
    }
  }

  private spawnEmberImpact(x: number, z: number, seed: number): void {
    const g = heightNearest(x, z);
    // K452: 0,06 s Blitz (0,45 m), 0,3 s Flammenzungen nach aussen (0,9 m),
    // 0,5 s Rauch, springende/fallende Funken, 0,15 s warmes Umgebungslicht
    // bis 2 m (Boden-Schein + Vorratslicht fuer Figuren), dunkler Fleck.
    this.fire.spawnImpact(x, g, z, seed);
    const tongues = 4;
    for (let k = 0; k < tongues; k++) {
      const a = (k / tongues) * Math.PI * 2 + this.rng() * 0.35;
      const dx = Math.cos(a), dz = Math.sin(a);
      // Start 0,14 m, ~2,45 m/s nach aussen -> Spitze ~0,88 m nach 0,3 s.
      this.fire.spawnAfterburn(
        x + dx * 0.14, g, z + dz * 0.14, seed + 1 + k,
        0.94 + this.rng() * 0.22, dx, dz, 2.25 + this.rng() * 0.45,
      );
    }
    // K513: Einschlaglicht 0,15 s dreifach hell, danach 0,4 s Ausklingen
    // (kein additiver Bodenschein/Ring mehr; echtes Licht auf Boden/Gegner).
    let ls = this.impactLights.find((l) => !l.active);
    if (!ls) ls = this.impactLights[0];
    ls.active = true; ls.age = 0; ls.x = x; ls.y = g + 0.55; ls.z = z; ls.seed = seed;
    this.decals.spawn(x, g + 0.16, z, 0.95, SPELL_FX.fireball.emberScorchS, ((seed * 37) % 97) / 97, 0);
    // Funken springen auf und fallen im Bogen (Schwerkraft, Luftzug).
    for (let k = 0; k < this.tier.impactSparks; k++) {
      const a = (k / Math.max(1, this.tier.impactSparks)) * Math.PI * 2 + this.rng() * 0.8;
      const sp = 1.1 + this.rng() * 2.2;
      const j = 0.85 + this.rng() * 0.15;
      this.sparks.spawn(
        x + Math.cos(a) * 0.08, g + 0.16 + this.rng() * 0.16, z + Math.sin(a) * 0.08,
        Math.cos(a) * sp, 1.7 + this.rng() * 2.1, Math.sin(a) * sp,
        0.42 + this.rng() * 0.34, 0.055 + this.rng() * 0.045,
        1.05 * j, (0.52 + this.rng() * 0.22) * j, 0.12 * j, -9.5, 0.8,
      );
    }
    // K513: Einschlagrauch weicher und kuerzer (kein dunkler runder Ball um
    // den getroffenen Gegner): halbe Lebensdauer, breiter gestreut, duenner.
    const impactPuffs = this.tier.name === "tablet" ? 5 : 7;
    for (let k = 0; k < impactPuffs; k++) {
      const a = (k / impactPuffs) * Math.PI * 2 + this.rng() * 0.5;
      const r = 0.14 + this.rng() * 0.30;
      this.smoke.spawn(
        x + Math.cos(a) * r, g + 0.22 + this.rng() * 0.24, z + Math.sin(a) * r,
        Math.cos(a) * 0.46, 0.52 + this.rng() * 0.36, Math.sin(a) * 0.46,
        SPELL_FX.fireball.emberSmokeS * (0.42 + this.rng() * 0.10),
        0.52 + this.rng() * 0.12, 0.72 + this.rng() * 0.20,
        this.dustR, this.dustG, this.dustB, 0.34,
      );
    }
    // Gluehende Funken steigen langsamer auf und verglimmen.
    const ab = this.tier.afterburnSparks + 1;
    for (let k = 0; k < ab; k++) {
      const a = this.rng() * Math.PI * 2;
      this.sparks.spawn(
        x + Math.cos(a) * 0.16, g + 0.12, z + Math.sin(a) * 0.16,
        Math.cos(a) * 0.30, 0.55 + this.rng() * 0.95, Math.sin(a) * 0.30,
        0.48 + this.rng() * 0.50, 0.035 + this.rng() * 0.035,
        0.86, 0.38, 0.09, -1.4, 1.0,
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
        x + (this.rng() - 0.5) * 0.20, g + 0.30 + this.rng() * 0.30, z + (this.rng() - 0.5) * 0.20,
        Math.cos(a) * sp, 0.5 + this.rng() * 1.0, Math.sin(a) * sp,
        0.30 + this.rng() * 0.35, 0.03 + this.rng() * 0.03,
        0.82, 0.36, 0.09, -1.5, 1.3,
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

    this.updatePalmCharge(dt);
    this.updateHandTrail(dt);
    for (const l of this.impactLights) {
      if (!l.active) continue;
      l.age += dt;
      if (l.age >= WAFFEN_LICHT.einschlagHaltS + WAFFEN_LICHT.einschlagNachS) l.active = false;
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
    this.fxRings.update(dt);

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
    const vorrat = this.vorrat ?? (this.vorrat = findeVorrat(this.scene));
    const wl = this.waffenLicht;
    // K513: Feuer-Einschlag: 0,15 s dreifach hell, dann 0,4 s Ausklingen.
    for (const l of this.impactLights) {
      if (!l.active) continue;
      const env = feuerEinschlagEnvelope(l.age);
      if (env <= 0.001) continue;
      const staerke = 1.0 * env;
      const meldung = {
        id: `impact-${l.seed}`,
        x: l.x, y: l.y, z: l.z,
        farbe: 0xffa050,
        staerke,
        reichweite: 2.0,
        vorrang: 8.5,
        art: "feuer" as const,
      };
      if (wl) wl.melde(meldung);
      else vorrat?.melde({
        id: `zauber-impact-${l.seed}`,
        pos: { x: l.x, y: l.y, z: l.z },
        farbe: 0xffa050,
        staerke,
        reichweite: 2.0,
        vorrang: 3.2,
      });
    }
    // Feuer/Glut/Brand: warmes Licht mit Radius 1,2-2,0 m, flackert leicht,
    // wandert mit dem Volumen (Flug = Projektil, Nachbrennen/Brennen = Ort).
    let li = 0;
    for (const v of this.fire.allVolumes) {
      if (!v.active) continue;
      if (li >= this.tier.fireLights) break;
      if (v.intensity < 0.02) continue;
      li++;
      const flick = 0.88 + 0.12 * Math.sin(this.time * 31 + v.seed * 4.7);
      let base: number;
      let range: number;
      if (v.kind === "flight") {
        base = 1.05;
        range = 1.8;
      } else if (v.kind === "impact") {
        base = 0.85;
        range = 2.0;
      } else if (v.kind === "afterburn") {
        base = 0.72;
        range = 1.5;
      } else {
        base = 0.78;
        range = 1.3;
      }
      const staerke = base * Math.min(1.4, v.intensity) * flick;
      const meldung = {
        id: `feuer-${v.seed}`,
        x: v.x, y: v.y + 0.12, z: v.z,
        farbe: 0xffa040,
        staerke,
        reichweite: range,
        vorrang: 8.0,
        art: "feuer" as const,
      };
      if (wl) wl.melde(meldung);
      else vorrat?.melde({
        id: `zauber-feuer-${v.seed}`,
        pos: { x: v.x, y: v.y + 0.12, z: v.z },
        farbe: 0xffa040,
        staerke,
        reichweite: range,
        vorrang: 2.5,
      });
    }
    // Blitz: 0,08 s kaltes helles Licht (Radius 6 m), dann 0,25 s Nachglimmen;
    // hoechstens 3 Helligkeitsspruenge je Sekunde (flashLimiter).
    let bestFlash = 0;
    let bestStrike: StrikeSlot | null = null;
    for (const s of this.strikes) {
      if (!s.active || !s.boltStarted || !s.flashAllowed) continue;
      const env = blitzLichtEnvelope(s.strikeT);
      if (env <= 0.001) continue;
      if (env > bestFlash) { bestFlash = env; bestStrike = s; }
      const staerke = env * 9.0;
      const meldung = {
        id: `blitz-${s.seed}`,
        x: s.x, y: s.groundY + 0.85, z: s.z,
        farbe: 0xbcd6ff,
        staerke,
        reichweite: WAFFEN_LICHT.blitzRadiusM,
        vorrang: 20,
        art: "blitz" as const,
      };
      if (wl) wl.melde(meldung);
      else vorrat?.melde({
        id: `zauber-blitz-${s.seed}`,
        pos: { x: s.x, y: s.groundY + 0.85, z: s.z },
        farbe: 0xbcd6ff,
        staerke,
        reichweite: WAFFEN_LICHT.blitzRadiusM,
        vorrang: 20,
      });
    }
    // K513: kurze harte Schatten der Figuren vom Blitz (K496-Verfahren).
    this.schattenwurf?.setBlitz(
      bestStrike && bestFlash > 0.01 ? bestStrike.x : 0,
      bestStrike ? bestStrike.groundY : 0,
      bestStrike && bestFlash > 0.01 ? bestStrike.z : 0,
      bestStrike && bestFlash > 0.01 ? bestFlash : 0,
    );
  }

  /** Technik-Umschalter fuer den Technik-Vergleich (raymarch | shells | hybrid). */
  setFireTech(tech: FireTech): string {
    this.fire.setTech(tech);
    return this.fire.fireTech;
  }

  /** Debug-/Beleg-Inszenierung: Feuerball-Flug an Weltposition (Meter). */
  debugFireball(xM: number, zM: number, dirX = 1, dirZ = 0, phoenix = false): boolean {
    const g = heightNearest(xM, zM);
    const vol = this.fire.spawnFlight(xM, g + FLIGHT_H, zM, dirX, dirZ, this.seq++, phoenix);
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
      rings: this.fxRings.count,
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
    this.fxRings.clear();
    for (const s of this.strikes) s.active = false;
    for (const c of this.chains) c.active = false;
    for (const l of this.impactLights) l.active = false;
    for (let i = 0; i < this.emberVol.length; i++) this.emberVol[i] = null;
    this.emberWasActive.fill(0);
    this.schattenwurf?.setBlitz(0, 0, 0, 0);
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.sparks.points, this.smoke.points, this.rocks.mesh, this.decals.mesh, this.fxRings.mesh);
    this.sparks.dispose();
    this.smoke.dispose();
    this.rocks.dispose();
    this.decals.dispose();
    this.fxRings.dispose();
    this.fire.dispose();
    this.bolt.dispose();

  }
}
