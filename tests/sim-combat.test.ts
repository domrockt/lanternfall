import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync, readdirSync } from "node:fs";
// @ts-ignore — dito.
import { join } from "node:path";
import { SpatialHash } from "../src/systems/SpatialHash";
import { knockbackVector } from "../src/logic/combat";
import { knockbackFor } from "../src/logic/feedback";
import { rollCrit, critDamage } from "../src/logic/damage-numbers";
import {
  BOSS_FOCUS_RADIUS_PX,
  DEFAULT_TURN_RATE,
  PHOENIX_TURN_RATE,
  bossNearbyInRadius,
  damageFor,
  hitMassFor,
  projectileKnockback,
  projectileOverlapsEnemy,
  stepProjectileKinematics,
} from "../src/sim/systems-combat";

/**
 * M11-S3-2 (m11-split-systems-2 K3): Verhaltens- und Paritätstest für den
 * migrierten Kampf-/Projektil-Kern. Tor der Lane: KEIN Verhaltens-/Balance-
 * Change — deshalb laufen der neue Pfad (src/sim/systems-combat.ts, von der
 * K2-Adapter-Seite CombatSystem.ts konsumiert) und eine UNVERÄNDERTE KOPIE
 * der v1-Arithmetik (CombatSystem.ts m10-Stand: updateProjectiles, hitEnemy,
 * bossNearby, explode-Overlap) mit denselben mulberry32-gewürfelten Eingaben
 * und müssen BITGLEICHE Ergebnisse liefern (`toBe` — keine Toleranz).
 * PRNG-Muster wie tests/sim-movement.test.ts / tests/separation-crowd.test.ts.
 *
 * Der K2-Adapter spiegelt die Gegner-Kernfelder (x/y/vx/vy/hp — Feldform von
 * S1 EnemySoA) strukturell, ruft je Treffer die Sim-Funktionen und schreibt
 * sofort zurück — genau die S1/S3-1-Adapter-Form (Entity bleibt Live-Wahrheit).
 * Der E2E-Loop am Dateiende prüft beide Pfade über 30 Substeps mit SpatialHash.
 */

/** Deterministischer PRNG (mulberry32), damit "seed-stabil" pruefbar ist. */
declare const __dirname: string;
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── v1-Referenz (UNVERÄNDERTE Kopien der Arithmetik aus CombatSystem.ts,
      m10-Stand — vor der K2-Adapter-Umstellung) ───────────────────────────── */

interface RefProj {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  weaponId: string;
  target: { x: number; y: number; alive: boolean; uid: number } | null;
  targetUid: number;
}

/** v1 updateProjectiles Zeilen 1098–1114 (m10-Stand). */
function v1StepProjectile(p: RefProj, dt: number): void {
  p.life -= dt;
  if (p.target && p.target.alive && p.target.uid === p.targetUid) {
    const desired = Math.atan2(p.target.y - p.y, p.target.x - p.x);
    const current = Math.atan2(p.vy, p.vx);
    let diff = desired - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turnRate = p.weaponId === "phoenix" ? 3 : 6;
    const turn = Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
    const speed = Math.hypot(p.vx, p.vy);
    const angle = current + turn;
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/** v1 updateProjectiles Zeile 1159 / explode Zeile 1205 (m10-Stand). */
function v1Overlap(
  px: number, py: number, pRadius: number,
  ex: number, ey: number, eRadius: number,
): boolean {
  return (ex - px) ** 2 + (ey - py) ** 2 <= (eRadius + pRadius) ** 2;
}

/** v1 updateProjectiles Zeile 1161 / updateSwings Zeile 554 (m10-Stand). */
function v1Mass(maxHp: number): number {
  return Math.max(0.6, Math.min(2.5, maxHp / 60));
}

/** v1 updateProjectiles Zeilen 1162–1164 (m10-Stand). */
function v1Knockback(
  px: number, py: number, ex: number, ey: number, base: number, maxHp: number,
): { vx: number; vy: number } {
  const mass = v1Mass(maxHp);
  return knockbackVector(px, py, ex, ey, knockbackFor(base, mass));
}

/** v1 hitEnemy Zeilen 1216–1218 (m10-Stand). */
function v1Damage(damage: number, isBoss: boolean, bossAge: number, roll: number): {
  crit: boolean;
  finalDamage: number;
} {
  const scaled = isBoss && bossAge > 20 ? damage * (1 + (bossAge - 20) * 0.1) : damage;
  const crit = rollCrit(roll);
  const finalDamage = crit ? critDamage(scaled) : scaled;
  return { crit, finalDamage };
}

/** v1 bossNearby Zeilen 68–74 (m10-Stand). */
interface RefEnemy {
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  boss: boolean;
}
/** Volle strukturelle Sicht (CombatEnemyView ohne Import). */
type FullEnemy = RefEnemy & {
  vx: number; vy: number; radius: number; maxHp: number; uid: number; age: number;
};
function v1BossNearby(enemies: readonly RefEnemy[], px: number, py: number): RefEnemy | null {
  for (const e of enemies) {
    if (!e.alive || e.hp <= 0 || !e.boss) continue;
    if ((e.x - px) ** 2 + (e.y - py) ** 2 <= 320 * 320) return e;
  }
  return null;
}

/* ── 1. Projektil-Kinematik: bitgleich (Homing an/aus, phoenix/ember) ─────── */

describe("systems-combat: Projektil-Kinematik", () => {
  it("ist bitgleich zur v1-Arithmetik (40 gewürfelte Fälle, Homing an/aus)", () => {
    const r = rng(0xc0ba + 1);
    for (let i = 0; i < 40; i++) {
      const hasTarget = r() < 0.7;
      const weaponId = ["ember", "phoenix", "thorn", "frost"][Math.floor(r() * 4)];
      const target = hasTarget
        ? { x: r() * 1280 - 64, y: r() * 720 - 36, alive: r() < 0.9, uid: 1000 + i }
        : null;
      const p: RefProj = {
        x: r() * 1280 - 64,
        y: r() * 720 - 36,
        vx: (r() - 0.5) * 600,
        vy: (r() - 0.5) * 600,
        life: r() * 2.4,
        weaponId,
        target,
        targetUid: target?.uid ?? 0,
      };
      const dt = 1 / 60;
      const v1: RefProj = { ...p, target: target ? { ...target } : null };
      const sim = stepProjectileKinematics(p.x, p.y, p.vx, p.vy, p.life, {
        dt,
        hasTarget: p.target !== null && p.target.alive && p.target.uid === p.targetUid,
        targetX: p.target?.x ?? 0,
        targetY: p.target?.y ?? 0,
        weaponId: p.weaponId,
      });
      v1StepProjectile(v1, dt);
      expect(sim.x).toBe(v1.x);
      expect(sim.y).toBe(v1.y);
      expect(sim.vx).toBe(v1.vx);
      expect(sim.vy).toBe(v1.vy);
      expect(sim.life).toBe(v1.life);
    }
  });

  it("nimmt mehrere Substeps ohne Drift (Kette von 30 Schritten, gleiche Ergebnisse)", () => {
    const r = rng(0x5e7 + 2);
    const target = { x: 500, y: 300, alive: true, uid: 7 };
    const p: RefProj = { x: 100, y: 100, vx: 240, vy: -90, life: 2, weaponId: "ember", target, targetUid: 7 };
    const s = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, life: p.life };
    const dt = 1 / 60;
    for (let i = 0; i < 30; i++) {
      v1StepProjectile(p, dt);
      const step = stepProjectileKinematics(s.x, s.y, s.vx, s.vy, s.life, {
        dt, hasTarget: true, targetX: target.x, targetY: target.y, weaponId: "ember",
      });
      s.x = step.x; s.y = step.y; s.vx = step.vx; s.vy = step.vy; s.life = step.life;
    }
    expect(s.x).toBe(p.x);
    expect(s.y).toBe(p.y);
    expect(s.vx).toBe(p.vx);
    expect(s.vy).toBe(p.vy);
    expect(s.life).toBe(p.life);
  });
});

/* ── 2. Overlap / Masse / Knockback ───────────────────────────────────────── */

describe("systems-combat: Overlap, Masse, Knockback", () => {
  it("Overlap ist bitgleich inklusive exakter Grenze (Berührung = Treffer)", () => {
    const r = rng(0x0be + 3);
    for (let i = 0; i < 40; i++) {
      const px = r() * 1280, py = r() * 720, pr = 2 + r() * 8;
      const ex = r() * 1280, ey = r() * 720, er = 4 + r() * 14;
      expect(projectileOverlapsEnemy(px, py, pr, ex, ey, er)).toBe(v1Overlap(px, py, pr, ex, ey, er));
    }
    // Exakte Grenze: Distanz == Radiussumme ist TREFFER (v1: > ⇒ weiter).
    expect(projectileOverlapsEnemy(0, 0, 4, 9, 0, 5)).toBe(true);
    expect(v1Overlap(0, 0, 4, 9, 0, 5)).toBe(true);
    // Knapp außerhalb.
    expect(projectileOverlapsEnemy(0, 0, 4, 9.0001, 0, 5)).toBe(false);
  });

  it("hitMassFor ist bitgleich (Klemmen 0.6/2.5, Referenz 60 HP)", () => {
    expect(hitMassFor(60)).toBe(1);
    expect(hitMassFor(0)).toBe(0.6);
    expect(hitMassFor(1000)).toBe(2.5);
    const r = rng(0x4a55 + 4);
    for (let i = 0; i < 20; i++) {
      const maxHp = r() * 400;
      expect(hitMassFor(maxHp)).toBe(v1Mass(maxHp));
    }
  });

  it("projectileKnockback ist bitgleich (40 gewürfelte Treffer)", () => {
    const r = rng(0x9b0c + 5);
    for (let i = 0; i < 40; i++) {
      const px = r() * 1280, py = r() * 720;
      const ex = px + (r() - 0.5) * 60, ey = py + (r() - 0.5) * 60;
      const base = r() * 30, maxHp = r() * 400;
      const sim = projectileKnockback(px, py, ex, ey, base, maxHp);
      const ref = v1Knockback(px, py, ex, ey, base, maxHp);
      expect(sim.vx).toBe(ref.vx);
      expect(sim.vy).toBe(ref.vy);
    }
  });
});

/* ── 3. Schadensanwendung (Boss-Enrage, Crit-Roll) ────────────────────────── */

describe("systems-combat: damageFor", () => {
  it("ist bitgleich (Enrage-Grenzen 19.9/20/45, Crit an/aus)", () => {
    const cases: Array<[number, boolean, number, number]> = [
      [10, false, 0, 0.07], // Crit bei normalem Gegner
      [10, false, 0, 0.08], // knapp kein Crit (rollCrit: roll < 0.08)
      [10, false, 0, 0.5],
      [12, true, 19.9, 0.5], // Enrage noch aus
      [12, true, 20, 0.5], // Schwelle exakt: kein Enrage (v1: age > 20)
      [12, true, 20.0001, 0.5], // Enrage an
      [12, true, 45, 0.5],
      [12, true, 45, 0.01], // Enrage + Crit
    ];
    for (const [dmg, boss, age, roll] of cases) {
      const sim = damageFor(dmg, boss, age, roll);
      const ref = v1Damage(dmg, boss, age, roll);
      expect(sim.crit).toBe(ref.crit);
      expect(sim.finalDamage).toBe(ref.finalDamage);
    }
    const r = rng(0xd4ce + 6);
    for (let i = 0; i < 40; i++) {
      const dmg = Math.round(r() * 40), age = r() * 60, roll = r(), boss = r() < 0.3;
      const sim = damageFor(dmg, boss, age, roll);
      const ref = v1Damage(dmg, boss, age, roll);
      expect(sim.crit).toBe(ref.crit);
      expect(sim.finalDamage).toBe(ref.finalDamage);
    }
  });
});

/* ── 4. Boss-Fokus ────────────────────────────────────────────────────────── */

describe("systems-combat: bossNearbyInRadius", () => {
  it("ist bitgleich (Reihenfolge, tote/sterbende Bosse, 320-px-Grenze)", () => {
    const r = rng(0xb055 + 7);
    for (let i = 0; i < 30; i++) {
      const enemies: FullEnemy[] = [];
      const n = 2 + Math.floor(r() * 8);
      for (let j = 0; j < n; j++) {
        enemies.push({
          x: r() * 1280,
          y: r() * 720,
          hp: r() < 0.15 ? 0 : r() * 300,
          alive: r() < 0.9,
          boss: r() < 0.3,
          vx: 0,
          vy: 0,
          radius: 6 + r() * 8,
          maxHp: 40 + r() * 260,
          uid: j + 1,
          age: r() * 50,
        });
      }
      const px = r() * 1280, py = r() * 720;
      const sim = bossNearbyInRadius(enemies, px, py);
      const ref = v1BossNearby(enemies, px, py);
      expect(sim === null).toBe(ref === null);
      if (sim && ref) {
        expect(sim).toBe(ref); // dasselbe Objekt (erster Treffer in Reihenfolge)
      }
    }
    // Grenze: Boss exakt bei 320 px Abstand ist Fokus (v1: <=).
    const at320: FullEnemy = {
      x: 320, y: 0, hp: 5, alive: true, boss: true,
      vx: 0, vy: 0, radius: 8, maxHp: 100, uid: 99, age: 0,
    };
    expect(bossNearbyInRadius([at320], 0, 0)).toBe(at320);
    // Struktur-Erfüllung ohne Import: EnemyRuntime-ähnliche Objekte laufen
    // über denselben Pfad (strukturelle Sichten, S1/S3-1-Präzedenz).
  });

  it("Konstanten-Drift-Schutz (v1-Werte m10-Stand)", () => {
    expect(PHOENIX_TURN_RATE).toBe(3);
    expect(DEFAULT_TURN_RATE).toBe(6);
    expect(BOSS_FOCUS_RADIUS_PX).toBe(320);
  });
});

/* ── 5. E2E: 30-Substep-Kampf v1-Loop vs. K2-Adapter-Pfad (SpatialHash) ───── */

describe("systems-combat: E2E-Parität v1-Loop vs. Adapter-Pfad", () => {
  interface Proj {
    x: number; y: number; vx: number; vy: number; life: number;
    damage: number; pierce: number; knockback: number; radius: number;
    weaponId: string; active: boolean; hit: Set<number>;
    target: Enemy | null; targetUid: number;
  }
  interface Enemy {
    x: number; y: number; vx: number; vy: number; hp: number;
    radius: number; maxHp: number; uid: number; alive: boolean; boss: boolean; age: number;
  }

  /** v1-Loop (CombatSystem.updateProjectiles m10-Stand, auf Entities). */
  function v1Loop(
    projs: Proj[],
    hash: SpatialHash<Enemy>,
    scratch: Enemy[],
    dt: number,
    roll: () => number,
  ): void {
    for (const p of projs) {
      if (!p.active) continue;
      v1StepProjectile(p, dt);
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      scratch.length = 0;
      hash.queryCircle(p.x, p.y, p.radius + 16, scratch);
      for (const e of scratch) {
        if (!e.alive || e.hp <= 0 || p.hit.has(e.uid)) continue;
        if (!v1Overlap(p.x, p.y, p.radius, e.x, e.y, e.radius)) continue;
        p.hit.add(e.uid);
        const kb = v1Knockback(p.x, p.y, e.x, e.y, p.knockback, e.maxHp);
        e.vx += kb.vx;
        e.vy += kb.vy;
        const { finalDamage } = v1Damage(p.damage, e.boss, e.age, roll());
        e.hp -= finalDamage;
        if (e.hp <= 0) e.alive = false;
        if (p.pierce <= 0) {
          p.active = false;
          break;
        }
        p.pierce -= 1;
      }
    }
  }

  /** K2-Adapter-Loop (CombatSystem.ts nach der Umstellung, auf Entities + Sim). */
  function adapterLoop(
    projs: Proj[],
    hash: SpatialHash<Enemy>,
    scratch: Enemy[],
    dt: number,
    roll: () => number,
  ): void {
    for (const p of projs) {
      if (!p.active) continue;
      const hasTarget = p.target !== null && p.target.alive && p.target.uid === p.targetUid;
      const step = stepProjectileKinematics(p.x, p.y, p.vx, p.vy, p.life, {
        dt, hasTarget, targetX: p.target?.x ?? 0, targetY: p.target?.y ?? 0, weaponId: p.weaponId,
      });
      p.x = step.x; p.y = step.y; p.vx = step.vx; p.vy = step.vy; p.life = step.life;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      scratch.length = 0;
      hash.queryCircle(p.x, p.y, p.radius + 16, scratch);
      for (const e of scratch) {
        if (!e.alive || e.hp <= 0 || p.hit.has(e.uid)) continue;
        if (!projectileOverlapsEnemy(p.x, p.y, p.radius, e.x, e.y, e.radius)) continue;
        p.hit.add(e.uid);
        const kb = projectileKnockback(p.x, p.y, e.x, e.y, p.knockback, e.maxHp);
        e.vx += kb.vx;
        e.vy += kb.vy;
        const { finalDamage } = damageFor(p.damage, e.boss, e.age, roll());
        e.hp -= finalDamage;
        if (e.hp <= 0) e.alive = false;
        if (p.pierce <= 0) {
          p.active = false;
          break;
        }
        p.pierce -= 1;
      }
    }
  }

  /**
   * Paritäts-Modell: JEDE Loop bekommt JE Substep einen frischen Stream mit
   * demselben Seed — der k-te Treffer im Substep konsumiert in beiden Loops
   * denselben Roll. (Ein fortlaufend geteilter Stream würde den Adapter
   * weiterzählen lassen — das misst Parität nicht, sondern Verschiebung.)
   */
  it("30 Substeps: hp/Positionen/Alive-Kills bitgleich (Crit-Roll je Substep frisch, gleicher Seed)", () => {
    const setup = () => {
      const r = rng(0xf00d + 9);
      const enemies: Enemy[] = [];
      const hash = new SpatialHash<Enemy>(64);
      for (let i = 0; i < 60; i++) {
        const e: Enemy = {
          x: 320 + (r() - 0.5) * 500,
          y: 180 + (r() - 0.5) * 280,
          vx: 0, vy: 0,
          hp: 20 + r() * 200,
          radius: 5 + r() * 6,
          maxHp: 40 + r() * 260,
          uid: i + 1,
          alive: true,
          boss: i === 0,
          age: r() * 50,
        };
        enemies.push(e);
        hash.insert(e);
      }
      const projs: Proj[] = [];
      for (let i = 0; i < 12; i++) {
        projs.push({
          x: 320, y: 180,
          vx: (r() - 0.5) * 500,
          vy: (r() - 0.5) * 500,
          life: 0.5 + r() * 2,
          damage: 5 + r() * 20,
          pierce: Math.floor(r() * 4),
          knockback: r() * 12,
          radius: 4,
          weaponId: i % 4 === 0 ? "phoenix" : "ember",
          active: true,
          hit: new Set(),
          target: i % 3 === 0 ? enemies[Math.floor(r() * 60)] : null,
          targetUid: 0,
        });
        projs[i].targetUid = projs[i].target?.uid ?? 0;
      }
      return { enemies, hash, projs };
    };

    const a = setup();
    const b = setup();
    const scratchA: Enemy[] = [];
    const scratchB: Enemy[] = [];
    const dt = 1 / 60;
    for (let s = 0; s < 30; s++) {
      v1Loop(a.projs, a.hash, scratchA, dt, rng(0xfeed + 10 + s));
      adapterLoop(b.projs, b.hash, scratchB, dt, rng(0xfeed + 10 + s));
    }
    for (let i = 0; i < 60; i++) {
      expect(b.enemies[i].hp).toBe(a.enemies[i].hp);
      expect(b.enemies[i].vx).toBe(a.enemies[i].vx);
      expect(b.enemies[i].vy).toBe(a.enemies[i].vy);
      expect(b.enemies[i].alive).toBe(a.enemies[i].alive);
    }
    for (let i = 0; i < 12; i++) {
      expect(b.projs[i].x).toBe(a.projs[i].x);
      expect(b.projs[i].y).toBe(a.projs[i].y);
      expect(b.projs[i].active).toBe(a.projs[i].active);
      expect(b.projs[i].pierce).toBe(a.projs[i].pierce);
    }
  });
});

/* ── 6. Guards: Import-Regel + EINZIGE Umrechnungsstelle ──────────────────── */

describe("systems-combat: Guards", () => {
  const simDir = join(__dirname, "..", "src", "sim");

  it("src/sim/** importiert nie phaser/three/Szenen (Import-Guard)", () => {
    for (const f of readdirSync(simDir)) {
      if (!f.endsWith(".ts")) continue;
      const src = readFileSync(join(simDir, f), "utf8");
      expect(src, `${f} importiert phaser/three/Szenen`).not.toMatch(
        /from\s+["'](phaser|three|\.\.\/scenes|\.\.\/\.\.\/scenes)/,
      );
    }
    // Existenz: die migrierte Kampf-Datei ist da.
    expect(readdirSync(simDir)).toContain("systems-combat.ts");
  });

  it("keine px/m-Arithmetik (/32, *32) außerhalb src/sim/units.ts", () => {
    const files = [
      join(simDir, "systems-combat.ts"),
      join(simDir, "systems-movement.ts"),
      join(__dirname, "..", "src", "systems", "CombatSystem.ts"),
      join(__dirname, "..", "src", "systems", "ProjectilePool.ts"),
    ];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      const code = src
        .split("\n")
        .filter((l: string) => !l.trim().startsWith("*") && !l.trim().startsWith("//") && !l.trim().startsWith("/*"))
        .join("\n");
      expect(code, `${f} rechnet px/32 bzw. px*32 — Umrechnung gehört in src/sim/units.ts`).not.toMatch(
        /\/\s*32\b|\*\s*32\b/,
      );
    }
  });
});
