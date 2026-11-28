import Phaser from "phaser";
import { weaponDef as resolveWeaponDef } from "../data/weaponIds";
import type { WeaponDef } from "../data/types";
import { C, PAL } from "../palette";
import {
  effectiveCooldown, effectiveDamage, effectiveDuration, effectiveRadius,
  weaponLevel, type AggregateStats,
} from "../logic/stats";
import {
  damageFor,
  bossNearbyInRadius,
  projectileKnockback,
  projectileOverlapsEnemy,
  stepProjectileKinematics,
} from "../sim/systems-combat";
import type { Rng } from "../logic/rng";
import type { EnemyRuntime } from "./EnemyPool";
import { FxSystem, ParticleSystem, FX_GLOW_DEPTH } from "./FxSystem";
import { FX_FRAME_COUNTS, fxFrames } from "../gfx/gen-fx";
import { PHOENIX_FX, SOUL_FX, WRATH_FX, THUNDER_FX, WINTER_FX } from "../data/evolution-weapons";
import { DEPTH } from "../gfx/depth";
import { applyTexture, currentFrame, makeImage } from "../gfx/atlas";
import { DamageNumberSystem } from "./DamageNumbers";
import { deathClassFor, deathFxFor } from "../logic/death";
import { lodFor, fxAlphaFor, type LodState } from "../logic/lod";
import { particlesPerHitFor, type ThermalTier } from "../logic/quality";
import { QUALITY } from "../config";
import { getAudio } from "../audio/AudioSystem";
import { isWeaponsEnabled } from "../debug";
import { ProjectilePool } from "./ProjectilePool";
import type { SpatialHash } from "./SpatialHash";
import type { OwnedWeapon } from "./LevelUpSystem";

export type HitCallback = (enemy: EnemyRuntime, damage: number, weaponId: string, killed: boolean) => void;

/**
 * m10-particles-hit-wiring (K2): Treffer-Funken je Qualitaetsstufe — Verdrahtung
 * von particlesPerHitFor() (Rest-Hebel 1 aus docs/lanes/m10-fx-medium-cap; die
 * Funktion war reine Daten ohne Aufrufort). Referenz ist das High-Budget:
 * Skala 1 auf "high" -> bitgleiches High-Verhalten (crit 5 / normal 2 wie
 * bisher); medium/low/thermal skalieren proportional zum gesenkten Budget.
 * Rein (unit-getestet in tests/particles-hit-wiring.test.ts).
 */
export function hitParticlesFor(crit: boolean, tier: ThermalTier): number {
  const scale = particlesPerHitFor(tier) / particlesPerHitFor("high");
  return Math.max(1, Math.round((crit ? 5 : 2) * scale));
}

/**
 * m10-blend-band-followup (K2): Tiefe des Laterne-Korpus (fireLantern).
 * Die unevolvierte Laterne zieht ihren Korpus (orb_lantern) in ADD-Blend —
 * vorher auf DEPTH.fxLow (7) MITTEN zwischen den NORMAL-FX-Formen: jede
 * sichtbare Laterne kostete 2 zusaetzliche Batch-Flushes (Blend-Grenze
 * rein/raus, Muster docs/lanes/m10-tablet-fx-rootcause.md). Jetzt wandert der
 * ADD-Korpus ins zusammenhaengende Glow-Band FX_GLOW_DEPTH (7.5), in dem auch
 * sein Halo lief. Evolviert (soul_beacon) bleibt der Korpus NORMAL auf fxLow
 * — kein ADD, keine Grenze. Zeichenreihenfolge aus GAME.md unveraendert:
 * Band 7.5 < Gegner 9 < enemyShot 14 (Glows bleiben unter den Gegnern).
 * Pure Funktion (unit-getestet in tests/blend-band-followup.test.ts), Muster
 * glowDepthFor in FxSystem.ts.
 */
export function lanternOrbDepth(evolved: boolean): number {
  return evolved ? DEPTH.fxLow : FX_GLOW_DEPTH;
}

/**
 * M11-S3-2 (K2-Adapter): die deterministische Boss-Fokus-Suche läuft in
 * `src/sim/systems-combat.ts` (bossNearbyInRadius, Op-für-Op-Kopie dieser
 * Funktion, M6-Balance) — hier nur noch der dünne Adapter-Aufruf.
 * V1 (M6-Balance): Ein aktiver Boss im Umkreis von 320 px ist das Ziel des
 * ersten Projektils je Salve. Die übrigen Projektile bleiben auf dem nächsten
 * Trash, damit die Adds nicht außer Kontrolle geraten. Ohne diesen Boss-Fokus
 * schwankt die Bossdauer zwischen 13 und 99 s (Boss im Getümmel unverwundet).
 */
function bossNearby(enemies: readonly EnemyRuntime[], px: number, py: number): EnemyRuntime | null {
  return bossNearbyInRadius(enemies, px, py) as EnemyRuntime | null;
}

export interface CombatContext {
  dt: number;
  playerX: number;
  playerY: number;
  facingX: number;
  facingY: number;
  weapons: OwnedWeapon[];
  enemies: readonly EnemyRuntime[];
  hash: SpatialHash<EnemyRuntime>;
  agg: AggregateStats;
  rng: Rng;
  onHit: HitCallback;
  onHeal?: (amount: number) => void;
}

interface Orb {
  sprite: Phaser.GameObjects.Image;
  halo?: Phaser.GameObjects.Image;
  phase: number;
  /** Spielzeitpunkt der Erzeugung (Anticipation-Ramp, m10-evo-fx-soulpyre). */
  born?: number;
}

interface Swing {
  sprite: Phaser.GameObjects.Image;
  halo: Phaser.GameObjects.Image;
  /** Zornpendel: Pendel-Ring in Zielgroesse (208x208, Draw-Scale 1). */
  ring?: Phaser.GameObjects.Image;
  links: Phaser.GameObjects.Image[];
  weaponId: string;
  baseAngle: number;
  side: number;
  halfArc: number;
  radius: number;
  damage: number;
  knockback: number;
  hit: Set<number>;
  t: number;
  dur: number;
  heal: number;
}

interface WeaponState {
  swings: Swing[];
  orbs: Orb[];
  orbTimeLeft: number;
  orbDamage: number;
  orbRadius: number;
  orbHitAt: Map<number, number>;
  auraTick: number;
  spikeTimer: number;
  /** m10-evo-fx-winter-w2: Windup-Anticipation einmal je Spike-Zyklus (WINTER_FX.windupAt). */
  winterWindup: boolean;
}

interface PendingSeal {
  x: number;
  y: number;
  /** Anticipation-Restzeit bis zum Impact in s. */
  timer: number;
  /** Rest-Sichtzeit nach dem Impact (ganzer Cooldown-Zyklus) in s. */
  hold: number;
  /** Impact bereits ausgelöst? */
  impacted: boolean;
  damage: number;
  chain: number;
  weaponId: string;
  sprite: Phaser.GameObjects.Image;
}

/**
 * Ein gemeinsames Waffen-Framework für alle Behaviors: Cooldowns, Treffer,
 * Rückstoß, Statuseffekte und VFX laufen über dieselben Helfer. Die einzelnen
 * Waffen unterscheiden sich nur in ihrer Feuer-Routine und den Daten aus `weapons.ts`.
 */
export class CombatSystem {
  readonly projectiles: ProjectilePool;
  readonly fx: FxSystem;
  /** Eigener Partikel-Pool (Funken/Splitter/Staub), nicht der Effekt-Cap. */
  readonly particles: ParticleSystem;
  readonly damageNumbers: DamageNumberSystem;
  private lod: LodState = lodFor(0);
  /** Endgame-Effekt-Dämpfung an/aus (Debug kann sie für Vorher-Shots abschalten). */
  fxDamping = true;
  /** Aktueller Alpha-Faktor der Endgame-Dämpfung (1 = ungedämpft). */
  private fxAlpha = 1;
  /** Von Seelenleuchtfeuer aktivierter Magnet-Bonus in px (0 = aus). */
  pickupBonus = 0;
  private readonly scene: Phaser.Scene;
  private readonly states = new Map<string, WeaponState>();
  private clock = 0;
  private readonly scratch: EnemyRuntime[] = [];
  private readonly seals: PendingSeal[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.projectiles = new ProjectilePool(scene);
    this.fx = new FxSystem(scene);
    this.particles = new ParticleSystem(scene);
    this.damageNumbers = new DamageNumberSystem(scene);
  }

  /** Pools vorwaermen (Run-Start): keine Peak-Allokationen/Minute-29-Wachstum. */
  prewarm(): void {
    this.projectiles.prewarm(220);
    this.fx.prewarm(180);
    this.particles.prewarm(280);
  }

  /** M8: M8-View-Faktor fuer Flaechen-/Waffenradien (1 bei 640x360). */
  rangeScale = 1;

  setRangeScale(scale: number): void {
    this.rangeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  }

  /** effectiveRadius mit View-Faktor (nur Laufzeit, Tests bleiben rein). */
  private effRadius(base: number, agg: AggregateStats): number {
    return effectiveRadius(base, agg) * this.rangeScale;
  }

  setLod(lod: LodState): void {
    this.lod = lod;
    this.fx.setMaxActive(lod.fxCap);
    this.particles.setMaxActive(lod.particleCap);
    this.fx.trailsEnabled = lod.trails;
    // M6-Nachtrag: Effekt-Alpha im Endgame dämpfen, damit Gegner im AoE lesbar
    // bleiben (6 Waffen auf Maximalstufe). Vorher/Nachher per Debug umschaltbar.
    this.applyFxDamping();
    this.damageNumbers.setLod(lod);
  }

  /** Alpha-Faktor anwenden: Pool-Effekte UND aktive Brandflächen. */
  private applyFxDamping(): void {
    const target = this.fxDamping ? fxAlphaFor(this.lod.level) : 1;
    if (target === this.fxAlpha) return;
    const ratio = target / this.fxAlpha;
    this.fxAlpha = target;
    this.fx.setAlphaScale(target);
    this.particles.setAlphaScale(target);
    for (const b of this.burns) {
      if (b.sprite) b.sprite.setAlpha(Math.max(0, Math.min(1, b.sprite.alpha * ratio)));
    }
  }

  /** Debug/Abnahme: Endgame-Dämpfung sofort an/aus (auch für aktive Effekte). */
  setFxDamping(enabled: boolean): void {
    this.fxDamping = enabled;
    this.applyFxDamping();
    this.damageNumbers.setDim(enabled
      ? (this.lod.level === "minimal" ? 0.55 : this.lod.level === "reduced" ? 0.8 : 1)
      : 1);
  }

  update(ctx: CombatContext): void {
    this.clock += ctx.dt;
    this.updateWeapons(ctx);
    this.updateSwings(ctx);
    this.updateOrbs(ctx);
    this.updateSeals(ctx);
    this.updateProjectiles(ctx);
    this.updateBurns(ctx);
    this.fx.update(ctx.dt);
    this.particles.update(ctx.dt);
    this.damageNumbers.update(ctx.dt, this.scene.cameras.main);
  }

  private stateFor(id: string): WeaponState {
    let s = this.states.get(id);
    if (!s) {
      s = {
        swings: [], orbs: [], orbTimeLeft: 0, orbDamage: 0, orbRadius: 0,
        orbHitAt: new Map(), auraTick: 0, spikeTimer: 0, winterWindup: false,
      };
      this.states.set(id, s);
    }
    return s;
  }

  private weaponDef(id: string): WeaponDef | null {
    return resolveWeaponDef(id);
  }

  private updateWeapons(ctx: CombatContext): void {
    this.pickupBonus = 0;
    const alive = ctx.enemies.filter((e) => e.alive && e.hp > 0);
    for (const owned of ctx.weapons) {
      const def = this.weaponDef(owned.id);
      if (!def || !def.implemented) continue;
      const stats = weaponLevel(def, owned.level);
      const state = this.stateFor(owned.id);
      owned.timer -= ctx.dt;
      if (state.orbTimeLeft > 0) {
        state.orbTimeLeft -= ctx.dt;
        if (owned.id === "soul_beacon") this.pickupBonus = 42;
      }
      // Ewiger Winter: dauerhafte Aura statt Cooldown-Schuss.
      if (def.behavior === "eternal_winter") {
        this.updateWinter(ctx, stats, state);
        owned.timer = 0;
        continue;
      }
      if (owned.timer > 0) continue;
      if (alive.length === 0) {
        owned.timer = 0;
        continue;
      }
      // m10-m25-density-mode: Mess-Hebel (Befund 3, docs/lanes/m10-v10-gate-guard.md).
      // Nur bei EXPLIZIT deaktiviertem Flag (window.__lf.setWeaponsEnabled(false))
      // entsteht kein Feuer/Projektil und kein Waffen-Sound — ohne Aufruf ist der
      // Pfad bitgleich (Default true, Guard-Test tests/m25-density-mode.test.ts).
      if (!isWeaponsEnabled()) {
        owned.timer = 0;
        continue;
      }
      switch (def.behavior) {
        case "ember": this.fireEmber(owned, ctx, stats, alive); break;
        case "flail": this.fireFlail(owned, ctx, stats, state); break;
        case "frost": this.fireFrost(owned, ctx, stats); break;
        case "thorn": this.fireThorn(owned, ctx, stats); break;
        case "storm": this.fireStorm(owned, ctx, stats, alive); break;
        case "lantern": this.fireLantern(owned, ctx, stats, state); break;
        case "phoenix": this.firePhoenix(owned, ctx, stats, alive); break;
        case "wrath_pendulum": this.fireFlail(owned, ctx, stats, state); break;
        case "thorn_storm": this.fireThornStorm(owned, ctx, stats); break;
        case "thunder_seal": this.fireThunderSeal(owned, ctx, stats); break;
        case "soul_beacon": this.fireLantern(owned, ctx, stats, state); break;
        default: break;
      }
      owned.timer = effectiveCooldown(stats.cooldown, ctx.agg);
      getAudio().playWeapon(owned.id);
    }
  }

  // ── Ember ─────────────────────────────────────────────────────
  private fireEmber(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>, enemies: EnemyRuntime[]): void {
    const count = Math.max(1, stats.count ?? 1);
    const sorted = enemies
      .map((e) => ({ e, d: (e.x - ctx.playerX) ** 2 + (e.y - ctx.playerY) ** 2 }))
      .sort((a, b) => a.d - b.d);
    const bossTarget = bossNearby(enemies, ctx.playerX, ctx.playerY);
    const damage = effectiveDamage(stats.damage, ctx.agg);
    const speed = stats.speed ?? 200;
    const baseAngle = Math.atan2(sorted[0].e.y - ctx.playerY, sorted[0].e.x - ctx.playerX);
    for (let i = 0; i < count; i++) {
      const target = (i === 0 ? bossTarget : null) ?? sorted[i]?.e;
      const angle = target
        ? Math.atan2(target.y - ctx.playerY, target.x - ctx.playerX)
        : baseAngle + (i - (count - 1) / 2) * 0.16;
      this.projectiles.spawn({
        x: ctx.playerX + Math.cos(angle) * 10,
        y: ctx.playerY + Math.sin(angle) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage,
        pierce: stats.pierce ?? 0,
        knockback: stats.knockback ?? 20,
        life: effectiveDuration(2.6, ctx.agg),
        weaponId: owned.id,
        texture: "projectile_ember",
        radius: this.effRadius(4, ctx.agg),
        target: target ?? null,
        // M10-Restpunkt ember-readability: eigener Schweif statt fx_fire —
        // 7x7 (Footprint 37 px statt 75), statisch (keine 6er-Frame-Anim).
        trail: "fx_ember_trail",
        trailFrames: [],
        trailInterval: 0.05,
      });
      // Mündungsglut: eigener Klecks mit Tintenkontur, gedaempft additiv.
      // 0,55 statt 0,95 haelt den Kern unter der Near-White-Schwelle.
      this.fx.spawnAnim("fx_ember_muzzle", ctx.playerX + Math.cos(angle) * 10, ctx.playerY + Math.sin(angle) * 10, {
        life: 0.22, scaleFrom: 0.9, scaleTo: 0.2, alphaFrom: 0.55, alphaTo: 0, additive: true,
      });
    }
  }

  // ── Phönixschwarm ────────────────────────────────────────────
  private firePhoenix(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>, enemies: EnemyRuntime[]): void {
    const count = Math.max(1, stats.count ?? 2);
    const damage = effectiveDamage(stats.damage, ctx.agg);
    const speed = stats.speed ?? 210;
    const sorted = enemies
      .map((e) => ({ e, d: (e.x - ctx.playerX) ** 2 + (e.y - ctx.playerY) ** 2 }))
      .sort((a, b) => a.d - b.d);
    const bossTarget = bossNearby(enemies, ctx.playerX, ctx.playerY);
    for (let i = 0; i < count; i++) {
      const target = (i === 0 ? bossTarget : null) ?? sorted[i % Math.max(1, sorted.length)]?.e ?? null;
      // Fächer: mehrere Vögel dürfen nicht exakt auf derselben Linie starten,
      // sonst überlappen sie zu einem einzigen Sprite und der "Schwarm" ist unsichtbar.
      const fan = (i - (count - 1) / 2) * 0.14;
      const angle = target
        ? Math.atan2(target.y - ctx.playerY, target.x - ctx.playerX) + fan
        : Math.atan2(ctx.facingY, ctx.facingX) + fan;
      const launch = 12 + i * 6;
      const birdSpeed = speed * (0.95 + i * 0.03);
      this.projectiles.spawn({
        x: ctx.playerX + Math.cos(angle) * launch,
        y: ctx.playerY + Math.sin(angle) * launch,
        vx: Math.cos(angle) * birdSpeed,
        vy: Math.sin(angle) * birdSpeed,
        damage,
        pierce: 0,
        knockback: stats.knockback ?? 32,
        life: 2.8,
        weaponId: owned.id,
        texture: "projectile_phoenix",
        radius: this.effRadius(6, ctx.agg),
        target,
        trail: "fx_fire",
        trailFrames: fxFrames("fx_fire", 6),
        trailInterval: 0.04,
        // Normal-Blend, damit Flügel/Kontur des Feuervogels klar lesbar bleiben;
        // der Trail bleibt additiv (siehe updateProjectiles).
        blendAdd: false,
        explodeRadius: this.effRadius(34, ctx.agg),
      });
    }
    // M10-evo-fx-phoenix: Aufbau (Anticipation) ≤ 0,3 s in Zielgröße (14x14,
    // Draw-Scale 1) statt fx_fire @1,4x — klarer Startpunkt des Schwarm-Aufbaus.
    this.fx.spawnAnim(PHOENIX_FX.launchTexture, ctx.playerX, ctx.playerY, {
      life: PHOENIX_FX.launchLife, scaleFrom: 1, scaleTo: 1, alphaFrom: 1, alphaTo: 0, additive: true,
    });
  }

  // ── Flail ─────────────────────────────────────────────────────
  private fireFlail(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>, state: WeaponState): void {
    const damage = effectiveDamage(stats.damage, ctx.agg);
    const radius = this.effRadius(stats.radius ?? 34, ctx.agg);
    const evolved = owned.id === "wrath_pendulum";
    const count = evolved ? 1 : Math.max(1, stats.count ?? 1);
    const base = Math.atan2(ctx.facingY, ctx.facingX);
    const dur = evolved ? 0.32 : 0.24;
    for (let i = 0; i < count; i++) {
      const side = i === 0 ? 1 : -1;
      // M10-evo-fx-zornpendel: Zorn-Kugel mit Draw-Scale 1 (9x9 crisp), der Glut-
      // Glow (fx_wrath_glow 17x17, Scale 1) liefert die Größe — vorher 9x9 @ 1,69x.
      const sprite = makeImage(this.scene, ctx.playerX, ctx.playerY, "flail_ball")
        .setDepth(DEPTH.fxLow)
        .setScale(evolved ? 1 : 1 + radius / 140)
        .setBlendMode(Phaser.BlendModes.NORMAL);
      const links: Phaser.GameObjects.Image[] = [];
      for (let li = 0; li < 8; li++) {
        links.push(makeImage(this.scene, ctx.playerX, ctx.playerY, "chain_link")
          .setDepth(DEPTH.trail).setScale(1).setAlpha(0.85));
      }
      // Zornpendel: gebackener Glut-Glow (17x17 @ 1) statt fx_halo 24x24 @ radius/18.
      const halo = evolved
        ? makeImage(this.scene, ctx.playerX, ctx.playerY, WRATH_FX.glowTexture)
          .setDepth(FX_GLOW_DEPTH)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(1)
          .setAlpha(WRATH_FX.glowAlpha)
        : makeImage(this.scene, ctx.playerX, ctx.playerY, "fx_halo")
          .setDepth(FX_GLOW_DEPTH)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(PAL[C.boneLight])
          .setScale(radius / 18)
          .setAlpha(0.55);
      // Zornpendel: Pendel-Ring in Zielgröße (208x208, Draw-Scale 1) — wachsender
      // Schwung-Bogen (Aufbau → Impact) mit Glut-Treppe, ersetzt fx_smear @ 4,8x
      // und fx_halo @ 8–10,7x am Spieler. Spitze an der Kugel, Spur dahinter.
      let ring: Phaser.GameObjects.Image | undefined;
      if (evolved) {
        ring = makeImage(this.scene, ctx.playerX, ctx.playerY, WRATH_FX.ringFrames[0])
          .setDepth(DEPTH.trail)
          .setBlendMode(Phaser.BlendModes.NORMAL)
          .setScale(1, side)
          .setAlpha(WRATH_FX.ringAlpha);
      }
      state.swings.push({
        sprite,
        halo,
        ring,
        links,
        weaponId: owned.id,
        baseAngle: i === 0 ? base : base + Math.PI,
        side,
        halfArc: evolved ? Math.PI : Math.PI / 2.2,
        radius,
        damage,
        knockback: stats.knockback ?? 50,
        hit: new Set(),
        t: 0,
        dur,
        heal: evolved ? 2 : 0,
      });
    }
    this.fx.burst("fx_spark", ctx.playerX + Math.cos(base) * 12, ctx.playerY + Math.sin(base) * 12, 4, {
      tint: PAL[C.fog], life: 0.18, additive: false,
    });
    // Bewegungsunschärfe-Bogen (Smear-Frames): Metallbogen mit hellem Kern.
    // Zornpendel: der Pendel-Ring in Zielgröße übernimmt die Schwung-Spur
    // (vorher fx_smear 44x16 @ radius/20 ≈ 4,8x = Mixel).
    if (!evolved) {
      this.fx.spawnAnim("fx_smear", ctx.playerX, ctx.playerY, {
        life: dur * 1.25, scaleFrom: radius / 20, scaleTo: radius / 19,
        alphaFrom: 0.75, alphaTo: 0,
        rotation: base + Math.PI / 2,
        tint: PAL[C.boneLight],
        additive: false,
      });
    }
  }

  private updateSwings(ctx: CombatContext): void {
    for (const state of this.states.values()) {
      for (let i = state.swings.length - 1; i >= 0; i--) {
        const s = state.swings[i];
        s.t += ctx.dt;
        const p = Math.min(1, s.t / s.dur);
        const eased = p * p * (3 - 2 * p);
        const angle = s.baseAngle + s.side * (-s.halfArc + eased * s.halfArc * 2);
        const bx = ctx.playerX + Math.cos(angle) * s.radius;
        const by = ctx.playerY + Math.sin(angle) * s.radius;
        s.sprite.setPosition(Math.round(bx), Math.round(by));
        s.sprite.setRotation(angle + this.clock * 7);
        s.halo.setPosition(Math.round(bx), Math.round(by));
        s.halo.setAlpha(0.35 + Math.sin(this.clock * 14) * 0.18);
        // Zornpendel: Ring folgt dem Schwung — Rotation an der Kugelspitze,
        // 3 Frames nach Fortschritt (Aufbau → Impact), Ausblend-Fade am Ende.
        if (s.ring) {
          s.ring.setPosition(Math.round(ctx.playerX), Math.round(ctx.playerY));
          s.ring.setRotation(angle);
          const frameIdx = Math.min(WRATH_FX.ringFrames.length - 1, Math.floor(p * WRATH_FX.ringFrames.length));
          const frameKey = WRATH_FX.ringFrames[frameIdx];
          if (currentFrame(s.ring) !== frameKey) applyTexture(s.ring, frameKey);
          s.ring.setAlpha(p < WRATH_FX.fadeStart
            ? WRATH_FX.ringAlpha
            : WRATH_FX.ringAlpha * (1 - (p - WRATH_FX.fadeStart) / (1 - WRATH_FX.fadeStart)));
        }
        // Bewegungsunschärfe-Bogen direkt am Kugelkopf (deutlich sichtbar).
        if (this.fx.trailsEnabled && (Math.floor(s.t * 60) & 1) === 0) {
          this.fx.spawnAnim("fx_smear", bx, by, {
            life: 0.16, scaleFrom: 0.7, scaleTo: 1.0, alphaFrom: 0.95, alphaTo: 0,
            rotation: angle + Math.PI / 2,
            tint: s.weaponId === "wrath_pendulum" ? PAL[C.amber] : PAL[C.candleWhite],
            additive: false,
          });
        }
        // Echte Kettenglieder entlang einer leicht durchhängenden Linie (nicht gestreckt).
        const cdx = bx - ctx.playerX;
        const cdy = by - ctx.playerY;
        const clen = Math.hypot(cdx, cdy) || 1;
        const cang = Math.atan2(cdy, cdx) + Math.PI / 2;
        s.links.forEach((link, li) => {
          const t = (li + 1) / (s.links.length + 1);
          const sag = Math.sin(t * Math.PI) * 4;
          link.setPosition(
            Math.round(ctx.playerX + cdx * t - (cdy / clen) * sag),
            Math.round(ctx.playerY + cdy * t + (cdx / clen) * sag),
          );
          link.setRotation(cang);
          link.setAlpha(0.9);
        });
        this.fx.spawn({
          texture: "flail_ball", x: bx, y: by, life: 0.22,
          scaleFrom: 0.6, scaleTo: 0.25, alphaFrom: 0.8, alphaTo: 0,
          additive: false, tint: s.weaponId === "wrath_pendulum" ? PAL[C.amber] : PAL[C.blueGrey],
        });
        // Funken am Kugelkopf (nur jeder zweite Frame, spart Draw-Aufrufe).
        if ((Math.floor(s.t * 60) & 1) === 0) {
          this.particles.spawn({
            texture: "fx_star", x: bx, y: by, life: 0.14,
            scaleFrom: 0.7, scaleTo: 0.2, alphaFrom: 0.9, alphaTo: 0,
            additive: true, tint: s.weaponId === "wrath_pendulum" ? PAL[C.lantern] : PAL[C.boneLight],
            depth: DEPTH.fxLow,
          });
        }
        // Treffer: ganzer Sektor, jeder Gegner nur einmal pro Schwung.
        this.scratch.length = 0;
        ctx.hash.queryCircle(ctx.playerX, ctx.playerY, s.radius + 12, this.scratch);
        for (const e of this.scratch) {
          if (!e.alive || e.hp <= 0 || s.hit.has(e.uid)) continue;
          const dx = e.x - ctx.playerX;
          const dy = e.y - ctx.playerY;
          if (Math.hypot(dx, dy) > s.radius + e.radius) continue;
          if (angleDiff(Math.atan2(dy, dx), s.baseAngle) > s.halfArc) continue;
          s.hit.add(e.uid);
          // M11-S3-2 (K2-Adapter): Masse + Impuls aus dem Sim-Kern
          // (hitMassFor/projectileKnockback, Op-für-Op v1).
          const kb = projectileKnockback(ctx.playerX, ctx.playerY, e.x, e.y, s.knockback, e.maxHp);
          e.vx += kb.vx;
          e.vy += kb.vy;
          const killed = this.hitEnemy(e, s.damage, ctx, s.weaponId);
          if (killed) this.killsFx(e, s.weaponId);
          // m10-evo-fx-form-polish (Dom 03:00Z): Treffer-Funken in der Pendel-Farbe
          // (Glut/Rot) statt neutral-weiß — Zorn liest sich als Hitze, nicht als Gift.
          if (s.weaponId === "wrath_pendulum") {
            this.particles.burst("fx_star", e.x, e.y, 3, {
              life: 0.22, scaleFrom: 1.3, scaleTo: 0.2,
              alphaFrom: 0.95, alphaTo: 0, additive: true,
              tint: PAL[s.heal > 0 && killed ? C.crimson : C.hotRed],
              depth: DEPTH.enemyDeath,
            });
          }
          if (s.heal > 0) ctx.onHeal?.(s.heal);
        }
        if (p >= 1) {
          s.sprite.destroy();
          s.halo.destroy();
          s.ring?.destroy();
          for (const link of s.links) link.destroy();
          // Zornpendel Ausklang: kurzer Glut-Rest des vollen Rings (Draw-Scale 1).
          if (s.weaponId === "wrath_pendulum") {
            this.fx.spawnAnim(WRATH_FX.ringFrames[WRATH_FX.ringFrames.length - 1], ctx.playerX, ctx.playerY, {
              life: WRATH_FX.fadeOut, scaleFrom: 1, scaleTo: 1,
              alphaFrom: 0.45, alphaTo: 0, rotation: angle, additive: false,
            });
          }
          state.swings.splice(i, 1);
        }
      }
    }
  }

  // ── Frost ─────────────────────────────────────────────────────
  private fireFrost(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>): void {
    const radius = this.effRadius(stats.radius ?? 38, ctx.agg);
    const damage = effectiveDamage(stats.damage, ctx.agg);
    const slow = stats.slow ?? 0.3;
    const freeze = effectiveDuration(stats.freeze ?? 0.3, ctx.agg);
    for (const e of ctx.enemies) {
      if (!e.alive || e.hp <= 0) continue;
      const d = Math.hypot(e.x - ctx.playerX, e.y - ctx.playerY);
      if (d > radius + e.radius) continue;
      e.slowFactor = Math.max(e.slowFactor, slow);
      e.slowTimer = Math.max(e.slowTimer, 1.4);
      e.freezeTimer = Math.max(e.freezeTimer, freeze);
      const killed = this.hitEnemy(e, damage, ctx, owned.id);
      if (killed) this.killsFx(e);
    }
    this.fx.spawn({
      texture: "ring_frost", x: ctx.playerX, y: ctx.playerY, life: 0.5,
      scaleFrom: 0.5, scaleTo: radius / 47, alphaFrom: 1, alphaTo: 0,
      // Normal-Blend, kein Tint: die Textur bringt ihre Eis-Treppe (inkl. pal5-Kante)
      // selbst mit — ein multiplikativer fogBlue-Tint drückt paleMist auf ~#2c3540
      // (art-director Runde 2, Aura-Siegel 3.5/5) und erreicht den Screen nie.
      additive: false,
    });
    // Eiskristalle/Splitter am Ring (keine Linienringe): 16 große Shards nach außen.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this.particles.spawn({
        texture: "fx_ice",
        frames: fxFrames("fx_ice", 4),
        x: ctx.playerX + Math.cos(a) * radius * 0.70,
        y: ctx.playerY + Math.sin(a) * radius * 0.70,
        vx: Math.cos(a) * 24, vy: Math.sin(a) * 24,
        // K2: Shards ebenfalls Scale <= 1 (vorher 1.5, Mixel-Regel).
        life: 0.7, scaleFrom: WINTER_FX.particleScale, scaleTo: 0.5,
        alphaFrom: 1, alphaTo: 0, rotation: a + Math.PI / 2,
        // Kein fogBlue-Tint: die fx_ice-Textur endet selbst in der Eis-Treppe;
        // der Tint drückte die Shards auf Grau-Blau (#2c3540, art-director FAIL).
        additive: false, depth: DEPTH.fxLow,
      });
    }
    this.fx.spawnAnim("fx_halo", ctx.playerX, ctx.playerY, {
      life: 0.35, scaleFrom: radius / 14, scaleTo: radius / 11,
      alphaFrom: 0.8, alphaTo: 0, additive: true, tint: PAL[C.paleMist],
    });
    this.fx.burst("fx_spark", ctx.playerX, ctx.playerY, 10, {
      tint: PAL[C.paleMist], life: 0.4, additive: true, scaleTo: 0.3,
    });
  }

  // ── Thorn ─────────────────────────────────────────────────────
  private fireThorn(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>): void {
    const count = Math.max(1, stats.count ?? 3);
    const damage = effectiveDamage(stats.damage, ctx.agg);
    const speed = stats.speed ?? 240;
    const base = Math.atan2(ctx.facingY, ctx.facingX);
    const spread = 0.85;
    for (let i = 0; i < count; i++) {
      const angle = base + (i - (count - 1) / 2) * (spread / Math.max(1, count - 1));
      this.projectiles.spawn({
        x: ctx.playerX + Math.cos(angle) * 9,
        y: ctx.playerY + Math.sin(angle) * 9,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage,
        pierce: stats.pierce ?? 0,
        knockback: stats.knockback ?? 12,
        life: effectiveDuration(1.2, ctx.agg),
        weaponId: owned.id,
        texture: "projectile_thorn",
        radius: this.effRadius(4, ctx.agg),
        scale: 1,
        trail: "fx_thorn",
        trailFrames: fxFrames("fx_thorn", 3),
        trailInterval: 0.06,
      });
      this.particles.spawn({
        texture: "fx_thorn", x: ctx.playerX + Math.cos(angle) * 9, y: ctx.playerY + Math.sin(angle) * 9,
        vx: Math.cos(angle) * 40, vy: Math.sin(angle) * 40, life: 0.2,
        // art-director: kein Scale-Tween am Muzzle-Puff — Scale 1, Frame-Fade.
        scaleFrom: 1, scaleTo: 1, alphaFrom: 0.8, alphaTo: 0,
        additive: false, rotation: angle,
      });
    }
  }

  // ── Dornensturm ──────────────────────────────────────────────
  private fireThornStorm(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>): void {
    const count = Math.max(1, stats.count ?? 12);
    const damage = effectiveDamage(stats.damage, ctx.agg);
    const speed = stats.speed ?? 260;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + this.clock * 0.4;
      this.projectiles.spawn({
        x: ctx.playerX + Math.cos(angle) * 9,
        y: ctx.playerY + Math.sin(angle) * 9,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage,
        pierce: 999,
        knockback: stats.knockback ?? 20,
        life: 1.5,
        weaponId: owned.id,
        texture: "projectile_thorn",
        radius: this.effRadius(5, ctx.agg),
        scale: 1,
        trail: "fx_thorn",
        trailFrames: fxFrames("fx_thorn", 3),
        trailInterval: 0.05,
      });
    }
    // Dornenkrone am Ursprung (Aufbau → Impact → Ausklang, 96x96 @ Draw-Scale 1
    // statt ring_burst @ 0,45 + fx_shock @ 0,28 = Matsch-Downscale).
    this.fx.spawn({
      texture: "fx_thorn_crown", frames: fxFrames("fx_thorn_crown", 3),
      x: ctx.playerX, y: ctx.playerY, life: 0.36,
      scaleFrom: 1, scaleTo: 1, alphaFrom: 0.95, alphaTo: 0, additive: false,
    });
    // 16 Dornen-Streaks in Zielgröße (22x22 @ Draw-Scale 1 statt fx_thorn @ 3,0x):
    // Dart + abgelöste Splitter als Ausklang, Rotation = Flugrichtung. Kein
    // Scale-Tween (art-director FAIL 3,5/5: nicht-ganzzahliges Resample = Mixel) —
    // das Schrumpfen übernehmen die 3 Frames (Dart → kürzer → Splitter).
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + this.clock * 0.4;
      this.particles.spawn({
        texture: "fx_thorn_streak", frames: fxFrames("fx_thorn_streak", 3),
        x: ctx.playerX + Math.cos(a) * 16, y: ctx.playerY + Math.sin(a) * 16,
        vx: Math.cos(a) * 78, vy: Math.sin(a) * 78,
        life: 0.8, scaleFrom: 1, scaleTo: 1, alphaFrom: 1, alphaTo: 0,
        rotation: a + Math.PI / 2, additive: false,
      });
    }
  }

  // ── Gewittersiegel ───────────────────────────────────────────
  private fireThunderSeal(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>): void {
    const count = Math.max(1, stats.count ?? 1);
    // Fix (Dom 21:45Z): das Siegel bleibt über die GESAMTE Wirkungsdauer sichtbar
    // — ein voller Cooldown-Zyklus (Anticipation → Impact → Dauer-Puls → Fade),
    // nicht nur 0,55 s Ladezeit + 0,8 s Nachglühen. Textur in Zielgröße, Scale 1.
    const cycle = effectiveCooldown(stats.cooldown, ctx.agg);
    for (let i = 0; i < count; i++) {
      const angle = this.clock + (i / count) * Math.PI * 2;
      const x = ctx.playerX + Math.cos(angle) * 26;
      const y = ctx.playerY + Math.sin(angle) * 26;
      const sprite = makeImage(this.scene, x, y, THUNDER_FX.sealTexture)
        .setDepth(DEPTH.decal)
        .setBlendMode(Phaser.BlendModes.NORMAL)
        .setAlpha(0.0)
        .setScale(1);
      this.seals.push({
        x, y, timer: THUNDER_FX.anticipation, hold: cycle, impacted: false,
        damage: effectiveDamage(stats.damage, ctx.agg),
        chain: stats.chain ?? 8, weaponId: owned.id, sprite,
      });
    }
  }

  private updateSeals(ctx: CombatContext): void {
    const sealFrames = fxFrames(THUNDER_FX.sealTexture, THUNDER_FX.sealFrames);
    for (let i = this.seals.length - 1; i >= 0; i--) {
      const seal = this.seals[i];
      if (!seal.impacted) {
        // Phase 1: Anticipation — Rune lädt hoch (Frames 0→1), Alpha steigt.
        seal.timer -= ctx.dt;
        const p = 1 - Math.max(0, seal.timer) / THUNDER_FX.anticipation;
        const frame = sealFrames[Math.min(1, Math.floor(p * 2))];
        if (currentFrame(seal.sprite) !== frame) applyTexture(seal.sprite, frame);
        seal.sprite.setAlpha(THUNDER_FX.anticipationAlphaFrom + p * (1 - THUNDER_FX.anticipationAlphaFrom));
        seal.sprite.setScale(1 - THUNDER_FX.pulse + Math.sin(this.clock * 12) * THUNDER_FX.pulse);
        if (seal.timer > 0) continue;
        seal.impacted = true;
        // Impact: heller Blitz-Frame am Siegel (Pool-Effekt, Scale 1).
        this.fx.spawnAnim(THUNDER_FX.sealTexture, seal.x, seal.y, {
          life: THUNDER_FX.impactFlashLife,
          frames: [sealFrames[THUNDER_FX.chainImpactFrame]],
          scaleFrom: 1, scaleTo: 1, alphaFrom: 1, alphaTo: 0,
          additive: false, tint: PAL[C.lanternWhite],
        });
        this.fx.spawnAnim("fx_halo", seal.x, seal.y, {
          life: 0.35, scaleFrom: 0.6, scaleTo: 1.4, alphaFrom: 0.9, alphaTo: 0, additive: true,
        });
        // Kettenblitz ausgehend vom Siegel.
        const hit = new Set<number>();
        let last = { x: seal.x, y: seal.y };
        // Genau `chain` Ziele insgesamt (Initialziel + Sprünge), nicht chain+1.
        for (let jump = 0; jump < seal.chain; jump++) {
          let next: EnemyRuntime | null = null;
          let best = 150 * 150;
          for (const e of ctx.enemies) {
            if (!e.alive || e.hp <= 0 || hit.has(e.uid)) continue;
            const d = (e.x - last.x) ** 2 + (e.y - last.y) ** 2;
            if (d < best) { best = d; next = e; }
          }
          if (!next) break;
          this.fx.bolt(last.x, last.y, next.x, next.y, { life: 0.5, tint: PAL[C.lanternWhite] });
          this.fx.spawnAnim(THUNDER_FX.sealTexture, next.x, next.y, {
            life: THUNDER_FX.chainLife,
            frames: [sealFrames[THUNDER_FX.chainImpactFrame]],
            scaleFrom: THUNDER_FX.chainScaleFrom, scaleTo: THUNDER_FX.chainScaleTo,
            alphaFrom: 1, alphaTo: 0, additive: false, tint: PAL[C.lantern],
          });
          this.particles.burst("fx_star", next.x, next.y, 4, {
            life: 0.22, scaleFrom: 0.8, scaleTo: 0.15, alphaFrom: 1, alphaTo: 0, tint: PAL[C.lanternWhite],
          });
          const killed = this.hitEnemy(next, Math.round(seal.damage * (jump === 0 ? 1 : 0.7)), ctx, seal.weaponId);
          if (killed) this.killsFx(next);
          hit.add(next.uid);
          last = next;
        }
        continue;
      }
      // Phase 2: Dauer-Puls — Siegel bleibt lesbar am Boden, Frame 3 pulsiert;
      // erst in den letzten fadeOut-Sekunden blendet es aus (Ausklang).
      seal.hold -= ctx.dt;
      if (seal.hold <= 0) {
        seal.sprite.destroy();
        this.seals.splice(i, 1);
        continue;
      }
      const sustainFrame = sealFrames[3];
      if (currentFrame(seal.sprite) !== sustainFrame) applyTexture(seal.sprite, sustainFrame);
      const fade = Math.min(1, seal.hold / THUNDER_FX.fadeOut);
      seal.sprite.setAlpha((THUNDER_FX.sustainAlpha + Math.sin(this.clock * 8) * THUNDER_FX.sustainPulse) * fade);
      seal.sprite.setScale(1 - THUNDER_FX.pulse + Math.sin(this.clock * 6) * THUNDER_FX.pulse);
    }
  }

  // ── Ewiger Winter ────────────────────────────────────────────
  private updateWinter(ctx: CombatContext, stats: ReturnType<typeof weaponLevel>, state: WeaponState): void {
    const radius = this.effRadius(stats.radius ?? 64, ctx.agg);
    state.auraTick -= ctx.dt;
    if (state.auraTick <= 0) {
      state.auraTick = 0.4;
      const tickDamage = effectiveDamage(Math.max(1, Math.round(stats.damage * 0.28)), ctx.agg);
      for (const e of ctx.enemies) {
        if (!e.alive || e.hp <= 0) continue;
        if ((e.x - ctx.playerX) ** 2 + (e.y - ctx.playerY) ** 2 > (radius + e.radius) ** 2) continue;
        e.slowFactor = Math.max(e.slowFactor, stats.slow ?? 0.5);
        e.slowTimer = Math.max(e.slowTimer, 1.0);
        e.freezeTimer = Math.max(e.freezeTimer, 0.18);
        const killed = this.hitEnemy(e, tickDamage, ctx, "eternal_winter");
        if (killed) this.killsFx(e);
      }
      this.fx.spawn({
        texture: "ring_frost", x: ctx.playerX, y: ctx.playerY, life: 0.45,
        scaleFrom: radius / 47, scaleTo: radius / 47, alphaFrom: 0.55, alphaTo: 0.2,
        additive: false,
      });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + this.clock * 0.3;
        this.particles.spawn({
          texture: "fx_ice", frames: fxFrames("fx_ice", 4),
          x: ctx.playerX + Math.cos(a) * radius * 0.82,
          y: ctx.playerY + Math.sin(a) * radius * 0.82,
          vx: Math.cos(a) * 18, vy: Math.sin(a) * 18,
          // m10-evo-fx-winter-w2 K2 (geparkter Winter-Diff): Scale <= 1 (Mixel-Regel),
          // vorher scaleFrom 1.3 — die Textur wird nie hochskaliert.
          life: 0.6, scaleFrom: WINTER_FX.particleScale, scaleTo: 0.4, alphaFrom: 0.95, alphaTo: 0,
          // Kein fogBlue-Tint (Aura-Siegel-FAIL, art-director Runde 2): Textur-Treppe zeigen.
          rotation: a, additive: false, depth: DEPTH.fxLow,
        });
      }
      // m10-evo-fx-form-polish (Argus 02:00Z, „Element auf einem Standbild ohne
      // Beschriftung erkennbar"): gefrorene Gegner sichtbar machen — Eiskristall-
      // Overlay (fx_ice in Sprite-Pixelgröße, Scale <= 1) über jedem Gegner mit
      // Freeze-Timer; der blaue Tint liegt in Run.ts (freeze -> paleMist).
      // Plus Bodenfrost: kalte, nicht-additive Flocken im Aura-Inneren.
      let frozenShown = 0;
      let frost = 0;
      for (const e of ctx.enemies) {
        if (frost < 8 && ((e.x - ctx.playerX) ** 2 + (e.y - ctx.playerY) ** 2) < radius * radius) {
          frost++;
          this.particles.spawn({
            texture: "fx_ice", frames: fxFrames("fx_ice", 4),
            x: e.x, y: e.y + 6,
            vy: 3, life: 0.7, scaleFrom: 0.6, scaleTo: 0.3,
            alphaFrom: 0.5, alphaTo: 0, additive: false,
            rotation: (e.uid % 4) * 0.9, depth: DEPTH.fxLow,
          });
        }
        if (e.alive && e.hp > 0 && e.freezeTimer > 0 && frozenShown < 12) {
          frozenShown++;
          this.particles.spawn({
            texture: "fx_ice", frames: fxFrames("fx_ice", 4),
            x: e.x, y: e.y - 2,
            vy: -6, life: 0.5, scaleFrom: 0.75, scaleTo: 0.4,
            alphaFrom: 0.9, alphaTo: 0, additive: false,
            rotation: (e.uid % 3) * 1.1, depth: DEPTH.enemy + 0.5,
          });
        }
      }
    }
    state.spikeTimer -= ctx.dt;
    // K2 (geparkter Winter-Diff): Windup-Anticipation — kalter Halo kurz vor dem
    // Eisspitzen-Volley, einmal je Zyklus (WINTER_FX.windupAt/windupLife, 24x24 @ Scale <= 1).
    if (!state.winterWindup && state.spikeTimer > 0 && state.spikeTimer <= WINTER_FX.windupAt) {
      state.winterWindup = true;
      this.fx.spawnAnim(WINTER_FX.windupTexture, ctx.playerX, ctx.playerY, {
        life: WINTER_FX.windupLife, scaleFrom: 0.5, scaleTo: 1,
        alphaFrom: 0, alphaTo: 0.6, additive: false,
      });
    }
    if (state.spikeTimer <= 0) {
      state.spikeTimer = 1.35;
      state.winterWindup = false;
      const count = Math.max(6, stats.count ?? 10);
      const spikeDamage = effectiveDamage(stats.damage, ctx.agg);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + this.clock;
        this.projectiles.spawn({
          x: ctx.playerX + Math.cos(angle) * 14,
          y: ctx.playerY + Math.sin(angle) * 14,
          vx: Math.cos(angle) * 250,
          vy: Math.sin(angle) * 250,
          damage: spikeDamage,
          pierce: 2,
          knockback: 20,
          life: 1.1,
          weaponId: "eternal_winter",
          texture: "projectile_ice",
          radius: this.effRadius(5, ctx.agg),
          trail: "fx_ice",
          trailFrames: fxFrames("fx_ice", 4),
          trailInterval: 0.06,
          blendAdd: true,
        });
      }
      this.fx.spawnAnim("fx_shock", ctx.playerX, ctx.playerY, {
        life: 0.4, scaleFrom: 0.4, scaleTo: 1.0, alphaFrom: 0.7, alphaTo: 0,
        tint: PAL[C.paleMist], additive: true,
      });
    }
  }

  // ── Storm ─────────────────────────────────────────────────────
  private fireStorm(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>, enemies: EnemyRuntime[]): void {
    const visible = enemies.filter((e) =>
      Math.abs(e.x - ctx.playerX) < 290 && Math.abs(e.y - ctx.playerY) < 190);
    const pool = visible.length > 0 ? visible : enemies;
    const count = Math.max(1, stats.count ?? 1);
    const chain = stats.chain ?? 0;
    const damage = effectiveDamage(stats.damage, ctx.agg);
    for (let i = 0; i < count; i++) {
      const target = ctx.rng.pick(pool);
      if (!target || !target.alive || target.hp <= 0) continue;
      this.strike(ctx, target, damage, owned.id);
      let last = target;
      let jumps = 0;
      const hit = new Set<number>([target.uid]);
      while (jumps < chain && jumps < 8) {
        let next: EnemyRuntime | null = null;
        let best = 110 * 110;
        for (const e of enemies) {
          if (!e.alive || e.hp <= 0 || hit.has(e.uid)) continue;
          const d = (e.x - last.x) ** 2 + (e.y - last.y) ** 2;
          if (d < best) { best = d; next = e; }
        }
        if (!next) break;
        this.fx.bolt(last.x, last.y, next.x, next.y, { life: 0.5, tint: PAL[C.lanternWhite] });
        this.strike(ctx, next, Math.round(damage * 0.75), owned.id);
        hit.add(next.uid);
        last = next;
        jumps++;
      }
    }
  }

  private strike(ctx: CombatContext, e: EnemyRuntime, damage: number, weaponId: string): void {
    // Gezackter, verzweigter Blitz vom Himmel + Einschlag-Funken.
    this.fx.bolt(e.x + (e.uid % 3 - 1) * 3, e.y - 78, e.x, e.y, { life: 0.6, tint: PAL[C.lanternWhite] });
    this.fx.bolt(e.x, e.y - 40, e.x + (e.uid % 2 === 0 ? 16 : -16), e.y - 20, {
      life: 0.4, scaleFrom: 0.6, scaleTo: 0.6, tint: PAL[C.glow],
    });
    this.fx.spawnAnim("fx_seal", e.x, e.y, {
      life: 0.45, scaleFrom: 0.1, scaleTo: 0.5, alphaFrom: 1, alphaTo: 0,
      additive: false, tint: PAL[C.amber],
    });
    this.fx.spawnAnim("fx_halo", e.x, e.y, {
      life: 0.3, scaleFrom: 0.6, scaleTo: 1.4, alphaFrom: 0.9, alphaTo: 0, additive: true,
    });
    this.particles.burst("fx_star", e.x, e.y, 9, {
      life: 0.34, scaleFrom: 2.0, scaleTo: 0.25, alphaFrom: 1, alphaTo: 0, tint: PAL[C.glow],
    });
    this.fx.spawnAnim("fx_shock", e.x, e.y + 2, {
      life: 0.3, scaleFrom: 0.25, scaleTo: 0.7, alphaFrom: 0.9, alphaTo: 0,
      additive: true, tint: PAL[C.amber],
    });
    const killed = this.hitEnemy(e, damage, ctx, weaponId);
    if (killed) this.killsFx(e);
  }

  // ── Lantern ───────────────────────────────────────────────────
  private fireLantern(owned: OwnedWeapon, ctx: CombatContext, stats: ReturnType<typeof weaponLevel>, state: WeaponState): void {
    const count = Math.max(1, stats.count ?? 1);
    const radius = this.effRadius(stats.radius ?? 34, ctx.agg) + (owned.id === "soul_beacon" ? 14 : 0);
    state.orbTimeLeft = effectiveDuration(stats.duration ?? 2.4, ctx.agg);
    state.orbDamage = effectiveDamage(stats.damage, ctx.agg);
    state.orbRadius = radius;
    const evolved = owned.id === "soul_beacon";
    while (state.orbs.length < count) {
      // Seelenleuchtfeuer (m10-evo-fx-soulpyre): orb_soul 22x32 in Sprite-Pixel-
      // groesse, Draw-Scale 1 (nie > 1x hochskaliert); Halo als gebackene Stufe 2
      // (48x48) mit Scale 0.9. Seele in Normal-Blend: das Grue-blau bleibt
      // eigenstaendig, kein Gold-Wash.
      const sprite = makeImage(this.scene, ctx.playerX, ctx.playerY, evolved ? SOUL_FX.orbFrames[0] : "orb_lantern")
        .setDepth(lanternOrbDepth(evolved))
        .setScale(evolved ? 1 : 1)
        .setBlendMode(evolved ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
      const halo = evolved
        ? makeImage(this.scene, ctx.playerX, ctx.playerY, SOUL_FX.haloTexture)
          .setDepth(FX_GLOW_DEPTH)
          .setScale(SOUL_FX.haloScale)
          .setAlpha(SOUL_FX.haloAlpha)
          .setBlendMode(Phaser.BlendModes.ADD)
        : makeImage(this.scene, ctx.playerX, ctx.playerY, "fx_halo")
          .setDepth(FX_GLOW_DEPTH)
          .setScale(0.8)
          .setAlpha(0.55)
          .setBlendMode(Phaser.BlendModes.ADD);
      state.orbs.push({ sprite, halo, phase: (state.orbs.length / count) * Math.PI * 2, born: this.clock });
    }
    for (const orb of state.orbs) {
      orb.sprite.setVisible(true);
      if (orb.born === undefined) orb.born = this.clock;
      orb.halo?.setVisible(true);
    }
  }

  private updateOrbs(ctx: CombatContext): void {
    for (const [id, state] of this.states) {
      const active = state.orbTimeLeft > 0;
      // Abgelaufene Treffer-Cooldowns entfernen: UIDs werden nie wiederverwendet,
      // sonst wächst die Map in langen Runs unbegrenzt.
      if (state.orbHitAt.size > 256) {
        for (const [uid, until] of state.orbHitAt) {
          if (until < this.clock) state.orbHitAt.delete(uid);
        }
      }
      const count = state.orbs.length;
      for (let i = 0; i < count; i++) {
        const orb = state.orbs[i];
        if (!active) {
          orb.sprite.setVisible(false);
          orb.halo?.setVisible(false);
          continue;
        }
        const angle = this.clock * (id === "soul_beacon" ? 2.6 : 2.1) + orb.phase;
        const ox = ctx.playerX + Math.cos(angle) * state.orbRadius;
        const oy = ctx.playerY + Math.sin(angle) * state.orbRadius;
        orb.sprite.setPosition(Math.round(ox), Math.round(oy));
        // Seelenleuchtfeuer (m10-evo-fx-soulpyre): Flacker-Frames, Anticipation
        // (<= 0,3 s Aufbau), kurzer Ausklang-Fade und aufsteigende Seelen-Funken.
        if (id === "soul_beacon") {
          const soulIdx = Math.floor(this.clock / SOUL_FX.orbFrameInterval + orb.phase) % SOUL_FX.orbFrames.length;
          const soulFrame = SOUL_FX.orbFrames[soulIdx];
          if (currentFrame(orb.sprite) !== soulFrame) applyTexture(orb.sprite, soulFrame);
          const born = orb.born ?? this.clock;
          const ramp = Math.min(1, (this.clock - born) / SOUL_FX.anticipation);
          const fade = Math.max(0, Math.min(1, state.orbTimeLeft / SOUL_FX.fadeOut));
          orb.sprite.setAlpha(ramp * fade);
          orb.halo?.setPosition(Math.round(ox), Math.round(oy));
          orb.halo?.setAlpha((SOUL_FX.haloAlpha + Math.sin(this.clock * 5 + orb.phase) * SOUL_FX.haloPulse) * fade);
          // Aufsteigender Seelen-Funke: ein kleiner Spark pro Orb im Takt (kein ADD-Stack).
          const tick = Math.floor(this.clock / SOUL_FX.sparkInterval + orb.phase * 3);
          const tickPrev = Math.floor((this.clock - ctx.dt) / SOUL_FX.sparkInterval + orb.phase * 3);
          if (tick !== tickPrev && ramp >= 1) {
            this.fx.spawn({
              texture: SOUL_FX.sparkTexture,
              x: ox, y: oy - 2,
              vx: Math.sin(orb.phase) * 6,
              vy: -22,
              life: 0.5,
              scaleFrom: 0.7, scaleTo: 0.2,
              alphaFrom: 0.9, alphaTo: 0,
              additive: true,
              tint: PAL[SOUL_FX.sparkTint],
              depth: DEPTH.fxLow,
            });
          }
        } else {
          orb.halo?.setPosition(Math.round(ox), Math.round(oy));
          orb.halo?.setAlpha(0.4 + Math.sin(this.clock * 5 + orb.phase) * 0.2);
          orb.sprite.setAlpha(0.65 + Math.sin(this.clock * 6 + orb.phase) * 0.25);
          // Laterne behält den additiven Orb-Trail; die Seele nutzt ihren Sprite-Schweif.
          this.fx.spawnAnim("fx_orb", ox, oy, {
            life: 0.2, scaleFrom: 0.7, scaleTo: 0.2,
            alphaFrom: 0.4, alphaTo: 0, additive: true,
            tint: PAL[C.amber],
          });
        }
        for (const e of ctx.enemies) {
          if (!e.alive || e.hp <= 0) continue;
          if ((e.x - ox) ** 2 + (e.y - oy) ** 2 > (e.radius + 9) ** 2) continue;
          const next = state.orbHitAt.get(e.uid) ?? 0;
          if (this.clock < next) continue;
          state.orbHitAt.set(e.uid, this.clock + 0.3);
          const killed = this.hitEnemy(e, state.orbDamage, ctx, id);
          if (killed) this.killsFx(e);
        }
      }
    }
  }

  // ── Projektile ────────────────────────────────────────────────
  private updateProjectiles(ctx: CombatContext): void {
    for (const p of this.projectiles.active) {
      if (!p.active) continue;
      // M11-S3-2 (K2-Adapter): Kinematik (life decay, Homing, Integration)
      // aus dem Sim-Kern (stepProjectileKinematics, Op-für-Op v1) — die
      // Ergebnisse werden zurückgeschrieben, Sprite-/Trail-Pflege bleibt hier.
      const hasTarget = p.target !== null && p.target.alive && p.target.uid === p.targetUid;
      const step = stepProjectileKinematics(p.x, p.y, p.vx, p.vy, p.life, {
        dt: ctx.dt,
        hasTarget,
        targetX: p.target?.x ?? 0,
        targetY: p.target?.y ?? 0,
        weaponId: p.weaponId,
      });
      p.x = step.x;
      p.y = step.y;
      p.vx = step.vx;
      p.vy = step.vy;
      p.life = step.life;
      p.sprite.setPosition(Math.round(p.x), Math.round(p.y));
      p.sprite.setRotation(Math.atan2(p.vy, p.vx));
      // M10-evo-fx-phoenix: Schwarm-Bewegung über 3 Flatter-Frames (15x11,
      // Zielgröße, Draw-Scale 1). Synchroner Schlag — der Schwarm liest sich
      // als Vogelgruppe, kein per-Projektil-Zustand nötig.
      if (p.weaponId === "phoenix") {
        const flap = Math.floor(this.clock / PHOENIX_FX.birdFrameInterval) % PHOENIX_FX.birdFrames.length;
        const key = PHOENIX_FX.birdFrames[flap];
        if (currentFrame(p.sprite) !== key) applyTexture(p.sprite, key);
      }
      if (p.trail && this.fx.trailsEnabled) {
        p.trailTimer -= ctx.dt;
        if (p.trailTimer <= 0) {
          p.trailTimer = p.trailInterval;
          // Feuervogel-Trail bleibt warm und additiv, auch wenn das Projektil selbst
          // mit Normal-Blend (klare Flügel/Kontur) gerendert wird.
          const phoenixTrail = p.weaponId === "phoenix";
          // M10-evo-fx-dornensturm: Dornen-Trails behalten ihre Natur-Grün-Palette
          // (kein Ember-Orange-Tint mehr, der die Dornen warm verwaschen ließ).
          const thornTrail = p.weaponId === "thorn" || p.weaponId === "thorn_storm";
          // M10-Restpunkt ember-readability: Ember-Schweif gedämpft (alphaFrom
          // 0,4 statt 0,45) — NORMAL-Blend + Orange-Tint bleiben, der kleinere
          // fx_ember_trail-Puff haelt Footprint <= 60 px und Near-White bei 0 %.
          const emberTrail = p.weaponId === "ember";
          this.fx.spawn({
            texture: p.trail,
            frames: p.trailFrames.length > 0 ? p.trailFrames : undefined,
            x: p.x, y: p.y, life: 0.22,
            // Dornen-Trail (art-director FAIL 3,5/5): kein Scale-Tween — Draw-Scale 1
            // und Frame-Decay der 3 14x14-Frames; Alpha 0,6 für Präsenz.
            scaleFrom: thornTrail ? 1 : p.sprite.scaleX * 0.8, scaleTo: thornTrail ? 1 : 0.15,
            alphaFrom: thornTrail ? 0.6 : emberTrail ? 0.4 : 0.45, alphaTo: 0, additive: p.blendAdd || phoenixTrail,
            tint: p.blendAdd || phoenixTrail || thornTrail ? undefined : PAL[C.emberOrange],
          });
        }
      }
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      this.scratch.length = 0;
      ctx.hash.queryCircle(p.x, p.y, p.radius + 16, this.scratch);
      for (const e of this.scratch) {
        if (!e.alive || e.hp <= 0 || p.hit.has(e.uid)) continue;
        // M11-S3-2 (K2-Adapter): Overlap-Test aus dem Sim-Kern (Op-für-Op v1).
        if (!projectileOverlapsEnemy(p.x, p.y, p.radius, e.x, e.y, e.radius)) continue;
        p.hit.add(e.uid);
        // M11-S3-2 (K2-Adapter): Impuls aus dem Sim-Kern (Op-für-Op v1).
        const kb = projectileKnockback(p.x, p.y, e.x, e.y, p.knockback, e.maxHp);
        e.vx += kb.vx;
        e.vy += kb.vy;
        const killed = this.hitEnemy(e, p.damage, ctx, p.weaponId);
        if (killed) this.killsFx(e);
        if (p.explodeRadius > 0) {
          this.explode(ctx, p.x, p.y, p.explodeRadius, Math.round(p.damage * 0.6), p.weaponId);
          p.active = false;
          break;
        }
        if (p.pierce <= 0) {
          p.active = false;
          break;
        }
        p.pierce -= 1;
      }
    }
    this.projectiles.compact();
  }

  private explode(ctx: CombatContext, x: number, y: number, radius: number, damage: number, weaponId: string): void {
    // M10-evo-fx-phoenix: Impact in Zielgröße (fx_boom_phoenix 64x64 ≈ Radius 34,
    // Draw-Scale 1, 4 Frames Aufbau→Ausklang) statt fx_shock @1,13-1,55x +
    // fx_halo @2,1-3,1x. Andere Waffen behalten die alte Optik.
    if (weaponId === "phoenix") {
      this.fx.spawnAnim(PHOENIX_FX.boomTexture, x, y, {
        life: PHOENIX_FX.boomLife, scaleFrom: 1, scaleTo: 1,
        alphaFrom: 0.95, alphaTo: 0, additive: true,
      });
    } else {
      this.fx.spawnAnim("fx_shock", x, y, {
        life: 0.34, scaleFrom: radius / 30, scaleTo: radius / 22,
        alphaFrom: 0.75, alphaTo: 0, additive: true, tint: PAL[C.emberOrange],
      });
      this.fx.spawnAnim("fx_halo", x, y, {
        life: 0.26, scaleFrom: radius / 16, scaleTo: radius / 11,
        alphaFrom: 0.6, alphaTo: 0, additive: true, tint: PAL[C.amber],
      });
    }
    this.fx.burst("fx_fire", x, y, 6, { life: 0.28, additive: true, scaleTo: 0.2 });
    if (weaponId === "phoenix") this.addBurn(x, y, radius, 3.2, 18, weaponId);
    for (const e of ctx.enemies) {
      if (!e.alive || e.hp <= 0) continue;
      // M11-S3-2 (K2-Adapter): Overlap-Test aus dem Sim-Kern (Op-für-Op v1).
      if (!projectileOverlapsEnemy(x, y, radius, e.x, e.y, e.radius)) continue;
      const killed = this.hitEnemy(e, damage, ctx, weaponId);
      if (killed) this.killsFx(e);
    }
  }

  private hitEnemy(e: EnemyRuntime, damage: number, ctx: CombatContext, weaponId: string): boolean {
    const wasAlive = e.hp > 0;
    // M11-S3-2 (K2-Adapter): Boss-Enrage-Skalierung + Crit-Roll + Crit-Schaden
    // aus dem Sim-Kern (damageFor, Op-für-Op v1 — genau ein RNG-Konsum, der
    // Crit-Stream-Reihenfolge bleibt unverändert).
    const { crit, finalDamage } = damageFor(damage, e.boss, e.age, ctx.rng.next());
    e.hp -= finalDamage;
    e.flash = 0.12;
    // Crit ab 15 Schaden als eigene Feedback-Klasse sichtbar (weißer Blitz über Weiß-Kern).
    this.damageNumbers.report(e.uid, e.x, e.y, finalDamage, crit);
    const killed = wasAlive && e.hp <= 0;
    ctx.onHit(e, finalDamage, weaponId, killed);
    // m10-particles-hit-wiring (K2): Anzahl folgt particlesPerHitFor(QUALITY)
    // statt fester Zahl — high bitgleich (hitParticlesFor-Skala 1), medium/low/
    // thermal gesenkt. Optik (life/tint/alpha/scale) und Reihenfolge unverändert.
    this.particles.burst("fx_star", e.x, e.y, hitParticlesFor(crit, QUALITY), {
      life: 0.16, tint: crit ? PAL[C.lanternWhite] : PAL[C.emberOrange],
      scaleTo: 0.12, alphaFrom: 0.9, additive: true,
    });
    return killed;
  }

  private killsFx(e: EnemyRuntime, weaponId?: string): void {
    const cls = deathClassFor(e.def.archetype);
    const spec = deathFxFor(cls, e.boss);
    // m10-evo-fx-form-polish (Dom 03:00Z): Kills durch das Zornpendel dämpfen die
    // grüne Burst-Wolke (kleiner, weniger Shards/Staub) — an den Treffpunkten liest
    // sich Zorn sonst als giftgrüner Schlamm. Death-Spec selbst bleibt in logic/death.ts.
    const wrathDamp = weaponId === "wrath_pendulum" ? 0.55 : 1;
    // Elite sind etwas größer/partikelreicher, aber keine eigene Klasse.
    const eliteScale = e.elite && !e.boss ? 1.15 : 1;
    const count = Math.max(3, Math.round((e.elite && !e.boss ? Math.round(spec.count * 1.4) : spec.count) * wrathDamp));
    const dustCount = Math.max(2, Math.round((e.elite && !e.boss ? Math.round(spec.dustCount * 1.4) : spec.dustCount) * wrathDamp));
    const wrathSpread = spec.spread * (weaponId === "wrath_pendulum" ? 0.7 : 1);
    const shardFrames = fxFrames(spec.shard, FX_FRAME_COUNTS[spec.shard] ?? 1);
    const dustFrames = fxFrames(spec.dust, FX_FRAME_COUNTS[spec.dust] ?? 1);
    // Kontur/Rim: dieselbe Shard-Textur minimal größer und dunkel (nightDeep)
    // hinter den hellen Splittern. Ohne Rim gehen crumble/burst im Moorgrün
    // unter (art-director Runde 1: "nur über Farbe unterscheidbar").
    const rimFrames = fxFrames(spec.rim, FX_FRAME_COUNTS[spec.rim] ?? 1);
    this.particles.burst(spec.rim, e.x, e.y, Math.max(3, Math.round(count * 0.4)), {
      frames: rimFrames,
      life: spec.life * 1.05,
      scaleFrom: spec.scaleFrom * spec.rimScale * eliteScale,
      scaleTo: spec.scaleTo * 1.15,
      // Art R2: Rim als duenner Saum, nicht als Mittelklecks.
      alphaFrom: 0.35, alphaTo: 0,
      vx: wrathSpread * 0.6,
      additive: false,
      tint: PAL[spec.rimTint],
      // 10.5: über Boss-Sprite (10), aber unter dem hellen Haupt-Burst (11).
      depth: DEPTH.enemyDeath - 0.5,
    });
    // Vier klar unterscheidbare Tod-Klassen: Anzahl, Größe, Dauer, Streuung,
    // Farbe und Textur kommen vollständig aus der deterministischen Spec.
    // Bosse nutzen die skalierte Spec mit eigener Kern-Textur.
    this.particles.burst(spec.shard, e.x, e.y, count, {
      frames: shardFrames,
      life: spec.life,
      scaleFrom: spec.scaleFrom * eliteScale,
      scaleTo: spec.scaleTo,
      alphaFrom: cls === "dissolve" ? 0.65 : 0.95, alphaTo: 0,
      vx: wrathSpread,
      additive: spec.additive,
      tint: PAL[spec.tint],
      // enemyDeath (11) liegt über Gegnern (9): im 300er-Gedränge sonst unsichtbar.
      depth: DEPTH.enemyDeath,
    });
    this.particles.burst(spec.dust, e.x, e.y, dustCount, {
      frames: dustFrames,
      life: spec.dustLife,
      scaleFrom: spec.dustScale * eliteScale,
      scaleTo: 0.2,
      alphaFrom: 0.4, alphaTo: 0,
      vx: wrathSpread * 0.6,
      additive: spec.additive,
      tint: PAL[spec.dustTint],
      depth: DEPTH.enemyDeath,
    });
    // Lesbarer Kern: heller Mittelpunkt, der die Silhouette verankert.
    // Art R2: Kern deutlich groesser und als letzter Burst (Depth 11.2).
    const core = cls === "burst" ? "fx_star" : cls === "sputter" ? "fx_star" : "";
    if (cls === "burst") {
      // Dunkle Tropfen-Ring aussen statt Mittelklecks: 8 nightDeep-Chunks
      // auf Radius 12 px, danach der helle Blob-Spray.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.particles.spawn({
          texture: spec.rim, frames: rimFrames,
          x: e.x + Math.cos(a) * 12, y: e.y + Math.sin(a) * 12,
          vx: Math.cos(a) * 40, vy: Math.sin(a) * 40,
          life: spec.life, scaleFrom: spec.scaleFrom * 0.85, scaleTo: spec.scaleTo,
          alphaFrom: 0.5, alphaTo: 0, additive: false,
          tint: PAL[C.nightDeep], depth: DEPTH.enemyDeath - 0.5,
        });
      }
    }
    if (cls === "crumble") {
      // 4 lange, schmale Knochensplitter fallen nach unten (kein Zahnrad-Ring).
      for (let i = 0; i < 4; i++) {
        const dir = i % 2 === 0 ? -1 : 1;
        this.particles.spawn({
          texture: spec.shard, frames: shardFrames,
          x: e.x + dir * (3 + i * 2), y: e.y,
          vx: dir * (36 + i * 9), vy: 55 + i * 12,
          life: spec.life * 1.15, scaleFrom: 1.1 + i * 0.12, scaleTo: 0.2,
          aspect: 0.42, alphaFrom: 0.95, alphaTo: 0, additive: false,
          tint: PAL[C.boneLight], depth: DEPTH.enemyDeath,
        });
      }
    }
    if (cls === "sputter") {
      // 6 senkrechte Flammenzungen (non-uniform aspect) statt duenner Punkte.
      for (let i = 0; i < 6; i++) {
        this.particles.spawn({
          texture: "fx_death_dust", frames: dustFrames,
          x: e.x + (i - 2.5) * 4, y: e.y + 2,
          vx: (i - 2.5) * 26, vy: -28 - i * 6,
          life: spec.life * 1.2, scaleFrom: 1.5, scaleTo: 0.2,
          aspect: 0.4, alphaFrom: 0.95, alphaTo: 0, additive: true,
          tint: PAL[C.flameBright], depth: DEPTH.enemyDeath,
        });
      }
    }
    if (core) {
      this.particles.burst(core, e.x, e.y, 1, {
        life: spec.life * 0.7,
        scaleFrom: spec.scaleFrom * 1.2,
        scaleTo: 0.2,
        alphaFrom: 1, alphaTo: 0,
        additive: true,
        tint: PAL[cls === "burst" ? C.lanternWhite : C.flameBright],
        depth: DEPTH.enemyDeath + 0.2,
      });
    }
    if (cls === "dissolve" || e.boss) {
      this.fx.spawnAnim("fx_halo", e.x, e.y, {
        life: spec.life * 0.6,
        scaleFrom: spec.scaleFrom * 0.5,
        scaleTo: e.boss ? spec.scaleFrom * 1.6 : spec.scaleFrom,
        alphaFrom: 0.8, alphaTo: 0, additive: true,
        tint: PAL[spec.tint],
      });
    }
  }

  // ── Brandflächen (Evolution) ─────────────────────────────────
  private burns: { x: number; y: number; r: number; life: number; tick: number; dps: number; weaponId: string; sprite: Phaser.GameObjects.Image }[] = [];

  addBurn(x: number, y: number, r: number, life: number, dps: number, weaponId: string): void {
    // Max. 10 Brandflächen: sonst überdecken Dutzende Glut-Ringe die Gegner.
    if (this.burns.length >= 10) {
      const old = this.burns.shift();
      old?.sprite.destroy();
    }
    // M10-evo-fx-phoenix: Brandfleck in Zielgröße (fx_burn_phoenix 64x64,
    // Draw-Scale 1) statt fx_fire 14x14 @2,2x — Ausklang ohne Mixel.
    const phoenix = weaponId === "phoenix";
    const sprite = makeImage(this.scene, x, y, phoenix ? PHOENIX_FX.burnTexture : "fx_fire")
      .setDepth(DEPTH.decal).setBlendMode(Phaser.BlendModes.NORMAL).setAlpha(0.55)
      .setScale(phoenix ? 1 : (r / 22) * 1.4, phoenix ? 1 : (r / 22) * 1.0);
    this.burns.push({ x, y, r, life, tick: 0, dps, weaponId, sprite });
  }

  private updateBurns(ctx: CombatContext): void {
    for (let i = this.burns.length - 1; i >= 0; i--) {
      const b = this.burns[i];
      b.life -= ctx.dt;
      b.tick -= ctx.dt;
      const burnAlpha = (this.lod.level === "minimal" ? 0.26 : 0.46) * this.fxAlpha;
      b.sprite.setAlpha(Math.max(0, Math.min(burnAlpha, b.life * 0.6)) * (0.8 + Math.sin(this.clock * 9) * 0.2));
      // M10-evo-fx-phoenix: Phönix-Brandfleck flackert über 3 eigene Frames,
      // Ausklang = Frame-Fortschritt + Alpha-Fade über die Lebenszeit.
      if (b.weaponId === "phoenix") {
        const age = PHOENIX_FX.burnLife - b.life;
        const bf = PHOENIX_FX.burnTextureFrames > 0
          ? fxFrames(PHOENIX_FX.burnTexture, PHOENIX_FX.burnTextureFrames)[Math.floor(age / PHOENIX_FX.burnFrameInterval) % PHOENIX_FX.burnTextureFrames]
          : PHOENIX_FX.burnTexture;
        if (currentFrame(b.sprite) !== bf) applyTexture(b.sprite, bf);
      } else {
        const burnFrames = fxFrames("fx_fire", 6);
        const bf = burnFrames[Math.floor(this.clock * 8 + b.x) % 6];
        if (currentFrame(b.sprite) !== bf) applyTexture(b.sprite, bf);
      }
      if (b.life <= 0) {
        b.sprite.destroy();
        this.burns.splice(i, 1);
        continue;
      }
      if (b.tick > 0) continue;
      b.tick = 0.25;
      for (const e of ctx.enemies) {
        if (!e.alive || e.hp <= 0) continue;
        if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 > (b.r + e.radius) ** 2) continue;
        const killed = this.hitEnemy(e, Math.round(b.dps * 0.25), ctx, b.weaponId);
        if (killed) this.killsFx(e);
      }
    }
  }

  /**
   * Entfernt den Runtime-State einer Waffe, z. B. wenn eine Evolution die
   * Basiswaffe im Slot ersetzt. Ohne das würden alte Orbs/Swings weiterleben.
   */
  clearWeaponState(id: string): void {
    const state = this.states.get(id);
    if (!state) return;
    for (const s of state.swings) { s.sprite.destroy(); s.halo.destroy(); s.ring?.destroy(); for (const link of s.links) link.destroy(); }
    for (const orb of state.orbs) { orb.sprite.destroy(); orb.halo?.destroy(); }
    this.states.delete(id);
  }

  clear(): void {
    for (const state of this.states.values()) {
      for (const s of state.swings) { s.sprite.destroy(); s.halo.destroy(); s.ring?.destroy(); for (const link of s.links) link.destroy(); }
      for (const orb of state.orbs) { orb.sprite.destroy(); orb.halo?.destroy(); }
    }
    this.states.clear();
    for (const b of this.burns) b.sprite.destroy();
    this.burns.length = 0;
    for (const s of this.seals) s.sprite.destroy();
    this.seals.length = 0;
    this.projectiles.releaseAll();
    this.fx.clear();
    this.particles.clear();
  }
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}
