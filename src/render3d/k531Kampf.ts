/**
 * K531 (KAMERA): Kampfgefuehl-Integration fuer Kamera, Wackeln, eigenes
 * Trefferfeedback, Laternenflackern und Todes-Langsamkeit. Die Regeln stehen
 * in ../k531Regeln.ts (three-frei/testbar), hier nur die Szene-/DOM-Anbindung.
 */
import * as THREE from "three";
import type { AppContext } from "./app/context";
import { getSettings } from "../audio/settings";
import { ENEMY_LIST } from "../data";
import {
  K531CameraFollow, K531Shake, K531FlashLimiter,
  K531_HURT_FLASH_S, K531_LANTERN_HIT_FLICKER_S, K531_LOW_HP_RATIO,
  K531_DEATH_SLOW_S, K531_LANTERN_FALL_M,
  k531IsHeavyHit, k531RegisterHeavyHit, k531ResetHeavyHits, k531HeavySlowActive,
  k531HurtSide, k531HurtGradient, k531HurtFlashOpacity,
  k531DeathTimeScale, k531DeathLanternFall, k531DeathLanternFade,
  type K531ShakeKind, type K531HurtSide,
} from "./k531Regeln";
import type { SimHitSink } from "./simEventsBridge";

const nowS = (): number => (typeof performance !== "undefined" ? performance.now() / 1000 : Date.now() / 1000);

export interface K531Kampf {
  followCamera(dt: number, px: number, pz: number): { x: number; z: number; leadX: number; leadZ: number; errorM: number };
  applyShake(camera: THREE.PerspectiveCamera): void;
  update(dt: number): void;
  lanternFactor(tSec: number): number;
  deathTimeScale(): number;
  lanternDeathOffset(): { fallM: number; fade: number };
  debug(): {
    hurtSide: K531HurtSide | null;
    hurtAge: number;
    shakeKind: K531ShakeKind | null;
    deathAge: number;
    lowHp: boolean;
    hpRatio: number;
    lanternFlicker: number;
  };
  reset(): void;
}

export function createK531Kampf(ctx: AppContext): K531Kampf {
  const follow = new K531CameraFollow();
  const shake = new K531Shake();
  const flashLimiter = new K531FlashLimiter();

  let hurtSide: K531HurtSide | null = null;
  let hurtAge = 999;
  let hitFlickerAge = 999;
  let lastHurtSerial = -1;
  let hpRatio = 1;
  let shakeKind: K531ShakeKind | null = null;
  let shakeKindAge = 999;
  let deathAge = -1;
  let deathTriggered = false;
  let lastResultFinished = false;
  let lastHurtSource = "";
  let lastBossAttackStart: number[] = [];
  let prevBossHp: number[] = [];
  const exploderDefs = new Set<number>();
  for (let i = 0; i < ENEMY_LIST.length; i++) if (ENEMY_LIST[i]?.archetype === "exploder") exploderDefs.add(i);
  const prevExploderAlive = new Map<number, { x: number; z: number; alive: boolean; frame: number }>();
  let frameSeq = 0;
  const deathOffset = { fallM: 0, fade: 1 };
  let hurtStyleKey = "";

  // DOM-Rand auf der Seite, von der der Treffer kam (Mitte bleibt frei).
  let hurtEl: HTMLDivElement | null = null;
  if (typeof document !== "undefined") {
    hurtEl = document.createElement("div");
    hurtEl.id = "lf-k531-hurt-side";
    hurtEl.style.cssText =
      "position:fixed;inset:0;z-index:15;pointer-events:none;opacity:0;transition:none;";
    document.body.appendChild(hurtEl);
  }

  // Schwer-Treffer: 40..60 ms nur die getroffene Figur verlangsamen.
  const hitSink: SimHitSink = {
    onSimHit(_tick: number, index: number, _x: number, _y: number, damage: number, weaponId: number): void {
      if (k531IsHeavyHit(weaponId, damage)) k531RegisterHeavyHit(index, nowS());
    },
  };
  const hitProducer = (ctx.bindSource?.simView?.enemies as unknown as {
    hitProducer?: { addHitSink?: (s: SimHitSink) => boolean } | null;
  } | undefined)?.hitProducer;
  hitProducer?.addHitSink?.(hitSink);

  function lanternFactorAt(tSec: number): number {
    let f = 1;
    if (hitFlickerAge >= 0 && hitFlickerAge < K531_LANTERN_HIT_FLICKER_S) {
      const env = 1 - hitFlickerAge / K531_LANTERN_HIT_FLICKER_S;
      f *= 1 - 0.32 * env * (0.5 + 0.5 * Math.sin(tSec * 42));
    }
    if (hpRatio > 0 && hpRatio < K531_LOW_HP_RATIO && deathAge < 0) {
      // Unter 25 % Leben: Laterne wird unruhig (leises, unregelmaessiges Flackern).
      const w = 0.5 + 0.5 * Math.sin(tSec * 9.5);
      const w2 = 0.5 + 0.5 * Math.sin(tSec * 23.7 + 1.3);
      f *= 1 - 0.11 * w - 0.06 * w2;
    }
    return Math.max(0.2, Math.min(1.15, f));
  }

  function triggerShake(kind: K531ShakeKind, strength = 1): void {
    if (!getSettings().shake) return;
    if (shake.trigger(kind, true, nowS(), strength)) {
      shakeKind = kind;
      shakeKindAge = 0;
    }
  }

  function reset(): void {
    follow.reset();
    shake.reset();
    flashLimiter.reset();
    k531ResetHeavyHits();
    hurtSide = null;
    hurtAge = 999;
    hitFlickerAge = 999;
    lastHurtSerial = -1;
    hpRatio = 1;
    shakeKind = null;
    shakeKindAge = 999;
    deathAge = -1;
    deathTriggered = false;
    lastResultFinished = false;
    lastBossAttackStart = [];
    prevBossHp = [];
    prevExploderAlive.clear();
    hurtStyleKey = "";
    if (hurtEl) hurtEl.style.opacity = "0";
  }

  function update(dtRaw: number): void {
    const realDt = Math.max(0, Math.min(0.1, Number.isFinite(dtRaw) ? dtRaw : 0));
    hurtAge += realDt;
    hitFlickerAge += realDt;
    shakeKindAge += realDt;
    frameSeq++;
    const src = ctx.bindSource as unknown as {
      hurtSerial?: number;
      lastHurtDirX?: number;
      lastHurtDirZ?: number;
      lastHurtSource?: string;
      hp?: number;
      maxHp?: number;
      runFinished?: boolean;
      resultReason?: string | null;
      bossView?: {
        count: number; x: Float32Array; z: Float32Array; alive: Uint8Array;
        angriffStart: Float32Array; angriffArt: Uint8Array; hpRatio?: Float32Array;
      };
      entities?: Array<{ uid: number; defIndex: number; x: number; y: number; alive: boolean }>;
    } | null;

    // Eigenes Trefferfeedback: Richtung, Laternenflackern, HP-Anteil.
    if (src && typeof src.hurtSerial === "number") {
      if (lastHurtSerial < 0) lastHurtSerial = src.hurtSerial;
      if (src.hurtSerial !== lastHurtSerial) {
        lastHurtSerial = src.hurtSerial;
        const dirX = src.lastHurtDirX ?? 0;
        const dirZ = src.lastHurtDirZ ?? 0;
        lastHurtSource = src.lastHurtSource ?? "";
        if (flashLimiter.allow(nowS())) {
          hurtSide = k531HurtSide(dirX, dirZ);
          hurtAge = 0;
        }
        hitFlickerAge = 0;
        if (lastHurtSource === "explode") triggerShake("explosionNear", 0.9);
        if (lastHurtSource === "boss_hazard" || lastHurtSource === "boss_contact") triggerShake("bossSlam", 1);
      }
      const hp = src.hp ?? 1;
      const maxHp = Math.max(1, src.maxHp ?? 1);
      hpRatio = Math.max(0, Math.min(1, hp / maxHp));
    }

    // Boss-Schlag: Angriff beginnt (Einschlagzeit) und Boss ist nah genug.
    const bv = src?.bossView;
    if (bv) {
      for (let i = 0; i < bv.count; i++) {
        const hpNow = bv.hpRatio?.[i] ?? 0;
        if (prevBossHp[i] !== undefined && bv.alive[i] && hpNow < prevBossHp[i] - 0.0005) {
          k531RegisterHeavyHit(1000 + i, nowS());
        }
        prevBossHp[i] = hpNow;
        if (!bv.alive[i]) { lastBossAttackStart[i] = -1; continue; }
        const aS = bv.angriffStart?.[i] ?? -1;
        if (aS > 0.5 && aS !== lastBossAttackStart[i]) {
          lastBossAttackStart[i] = aS;
          const dx = (bv.x[i] ?? 0) - ctx.sim.playerX;
          const dz = (bv.z[i] ?? 0) - ctx.sim.playerZ;
          if (Math.hypot(dx, dz) <= 6.5) triggerShake("bossSlam", 1);
        } else if (aS <= 0.5) {
          lastBossAttackStart[i] = -1;
        }
      }
    }

    // Explosion nah: exploder-Gegner stirbt in der Naehe der Heldin.
    const ents = src?.entities;
    if (ents) {
      const px = ctx.sim.playerX, pz = ctx.sim.playerZ;
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i];
        if (!e || e.uid === undefined || !exploderDefs.has(e.defIndex)) continue;
        const prev = prevExploderAlive.get(e.uid);
        const ex = e.x * 0.03125, ez = e.y * 0.03125;
        if (prev) {
          prev.frame = frameSeq;
          if (prev.alive && !e.alive) {
            if (Math.hypot(prev.x - px, prev.z - pz) <= 4.5) triggerShake("explosionNear", 0.9);
          }
          prev.x = ex; prev.z = ez; prev.alive = e.alive;
        } else {
          prevExploderAlive.set(e.uid, { x: ex, z: ez, alive: e.alive, frame: frameSeq });
        }
      }
      if (prevExploderAlive.size > 0 && (frameSeq & 63) === 0) {
        for (const [uid, v] of prevExploderAlive) {
          if (v.frame !== frameSeq) prevExploderAlive.delete(uid);
        }
      }
    }

    // Tod: 0,8 s langsamer + Laterne faellt und erlischt; erst danach Ergebnis.
    const finished = !!src?.runFinished;
    const dead = finished && src?.resultReason === "death";
    if (dead) {
      if (!deathTriggered) {
        deathTriggered = true;
        deathAge = 0;
        triggerShake("playerDeath", 1);
      } else {
        deathAge += realDt;
      }
    } else if (!finished) {
      deathAge = -1;
      deathTriggered = false;
    }
    lastResultFinished = finished;

    // DOM-Rand aktualisieren (nur bei Aenderung schreiben, Tablet-Budget).
    if (hurtEl) {
      let key = "";
      if (hurtSide && hurtAge < K531_HURT_FLASH_S) {
        key = hurtSide + "|" + k531HurtFlashOpacity(hurtAge).toFixed(2);
        if (key !== hurtStyleKey) {
          hurtEl.style.background = k531HurtGradient(hurtSide);
          hurtEl.style.opacity = k531HurtFlashOpacity(hurtAge).toFixed(2);
          hurtStyleKey = key;
        }
      } else if (hurtStyleKey !== "0") {
        hurtEl.style.opacity = "0";
        hurtStyleKey = "0";
      }
    }
    void dtRaw;
  }

  return {
    followCamera(dt, px, pz) {
      return follow.step(dt, px, pz);
    },
    applyShake(camera) {
      const o = shake.offset(nowS());
      if (o.x === 0 && o.y === 0 && o.z === 0) return;
      if (!getSettings().shake) return;
      camera.position.x += o.x;
      camera.position.y += o.y;
      camera.position.z += o.z;
      camera.updateMatrixWorld();
    },
    update,
    lanternFactor: lanternFactorAt,
    deathTimeScale() {
      return deathAge >= 0 ? k531DeathTimeScale(deathAge) : 1;
    },
    lanternDeathOffset() {
      if (deathAge < 0) { deathOffset.fallM = 0; deathOffset.fade = 1; }
      else {
        deathOffset.fallM = K531_LANTERN_FALL_M * k531DeathLanternFall(deathAge);
        deathOffset.fade = k531DeathLanternFade(deathAge);
      }
      return deathOffset;
    },
    debug() {
      return {
        hurtSide,
        hurtAge,
        shakeKind,
        deathAge,
        lowHp: hpRatio > 0 && hpRatio < K531_LOW_HP_RATIO,
        hpRatio,
        lanternFlicker: lanternFactorAt(ctx.frame?.tSec ?? 0),
      };
    },
    reset,
  };
}
