/**
 * Lane m11-sim-nan-quelle (K3): Invariante „Sim-Positionen bleiben endlich“.
 *
 * K1-Befund (Belege `~/games/.evidence/m11-sim-nan-quelle/vorher.json`):
 * In der Bot-Drift-Szene entsteht im harten 20-min-Limit **kein** NaN
 * (62 529 Ticks per Tick geprüft) — die Briefing-Spur „Bot-Drift → Sim-Entität
 * mit NaN“ ist auf dem aktuellen Stand nicht reproduzierbar. Ein Blind-Fix an
 * `src/sim/` ist damit unzulässig (Abnahmekriterium).
 *
 * Dieser Test pinnt deshalb den Ist-Zustand als Vertrag: unter der härtesten
 * im Spiel erreichbaren Last (dichter Schwarm am Spawn-Ring, Kampf mit sechs
 * Waffen, fixer Seed ⇒ deterministisch) bleiben alle Sim-Positionen endlich —
 * inklusive der Meter-Sicht (`simView.enemies`), die der Render-Pfad an
 * `heightNearest` übergibt. Er ist damit der Regressionsschutz für die
 * worldfield-Guard-Eingaben (K4: Guard-Fälle = 0) und schlägt an, wenn eine
 * künftige Änderung doch einen nicht-finiten Erst-Erzeuger einführt.
 *
 * Zusätzlich die dokumentierten Randbedingungen einzeln: 0-Länge-Richtung,
 * 0-Abstand-Knockback, 0-Abstand-Separation, Ziel exakt auf Projektilposition.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, type SimBindSource } from "../src/render3d/simSource";
import { knockbackVector } from "../src/logic/combat";
import { resolveCrowdSeparation, separationPush } from "../src/logic/separation";
import { stepPlayerMovement } from "../src/sim/systems-movement";
import { stepProjectileKinematics } from "../src/sim/systems-combat";

/** Sim-Quelle mit den im Test beobachteten internen Feldern (kein neuer Vertrag). */
interface SimInternals {
  px: number;
  py: number;
  entities: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    hp: number;
    uid: number;
    defIndex: number;
  }[];
  bossState: ({ x: number; y: number; dirX: number; dirY: number; hp: number; alive: boolean } | null)[];
  spawnAt: (id: string, x: number, y: number, elite?: boolean) => void;
}

const SEED = 90210;
const TICKS = 6000; // ≥ 5000 Ticks Vertrag (100 Sim-Sekunden)
const BURST_AT = 240; // nach 4 Sim-Sekunden dichter Schwarm
const BURST_COUNT = 400;

/** Erste nicht-finite Sim-Koordinate oder null. */
function firstNonFinite(src: SimBindSource, tick: number): string | null {
  const any = src as unknown as SimInternals;
  if (!Number.isFinite(any.px)) return `tick ${tick}: player.px=${any.px}`;
  if (!Number.isFinite(any.py)) return `tick ${tick}: player.py=${any.py}`;
  for (let i = 0; i < any.entities.length; i++) {
    const e = any.entities[i];
    for (const k of ["x", "y", "vx", "vy", "hp"] as const) {
      if (!Number.isFinite(e[k])) {
        return `tick ${tick}: enemy[${i}] uid=${e.uid} defIndex=${e.defIndex} ${k}=${e[k]}`;
      }
    }
  }
  for (let i = 0; i < any.bossState.length; i++) {
    const b = any.bossState[i];
    if (!b || !b.alive) continue;
    for (const k of ["x", "y", "dirX", "dirY", "hp"] as const) {
      if (!Number.isFinite(b[k])) return `tick ${tick}: boss[${i}] ${k}=${b[k]}`;
    }
  }
  // Meter-Sicht des Render-Pfads (Guard-Eingaben von heightNearest).
  const view = src.simView.enemies;
  for (let i = 0; i < view.capacity; i++) {
    for (const k of ["x", "y", "vx", "vy"] as const) {
      if (!Number.isFinite(view[k][i])) {
        return `tick ${tick}: simView.enemies.${k}[${i}]=${view[k][i]}`;
      }
    }
  }
  return null;
}

describe("m11-sim-nan-quelle: Randbedingungen erzeugen kein NaN", () => {
  it("0-Länge-Richtung (dx=dy=0) bleibt endlich, moving=false", () => {
    const r = stepPlayerMovement(100.5, 200.25, { dx: 0, dy: 0, speed: 64, terrainFactor: 1, dt: 1 / 60 });
    expect(r.moving).toBe(false);
    expect(r.x).toBe(100.5);
    expect(r.y).toBe(200.25);
    for (const v of [r.x, r.y, r.lookX, r.lookY]) expect(Number.isFinite(v)).toBe(true);
  });

  it("0-Abstand-Knockback (Quelle == Ziel) ergibt 0,0 statt 0/0", () => {
    const kb = knockbackVector(42, 42, 42, 42, 120);
    expect(kb).toEqual({ vx: 0, vy: 0 });
  });

  it("0-Abstand-Separation nutzt den UID-Fallback (endlich)", () => {
    const push = separationPush(10, 10, 8, 10, 10, 8, 77);
    expect(push).not.toBeNull();
    expect(Number.isFinite(push!.x)).toBe(true);
    expect(Number.isFinite(push!.y)).toBe(true);
    const nodes = [
      { x: 10, y: 10, radius: 8, uid: 1, alive: true },
      { x: 10, y: 10, radius: 8, uid: 2, alive: true },
    ];
    resolveCrowdSeparation(nodes, { maxIterations: 2 });
    for (const n of nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
  });

  it("Projektil mit Ziel exakt auf eigener Position bleibt endlich", () => {
    const r = stepProjectileKinematics(50, 50, 0, 0, 1, {
      dt: 1 / 60,
      hasTarget: true,
      targetX: 50,
      targetY: 50,
      weaponId: "ember",
    });
    for (const v of [r.x, r.y, r.vx, r.vy, r.life]) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("m11-sim-nan-quelle: dichter Schwarm über 6000 Ticks endlich (Seed fix)", () => {
  it("Determinismus-Lauf mit erzwungenem 400er-Burst: alle Positionen endlich", { timeout: 120_000 }, () => {
    const src = createSimBindSource(SEED, { combat: true });
    const any = src as unknown as SimInternals;

    let maxEntities = 0;
    let bad: string | null = null;
    for (let t = 0; t < TICKS && bad === null; t++) {
      if (t === BURST_AT) {
        // Härteste erreichbare Last: Ring um den Bot (Muster der Perf-Probe,
        // 500er-Burst). spawnAt clampt selbst an die SSOT-Weltgrenze.
        for (let i = 0; i < BURST_COUNT; i++) {
          const a = (i / BURST_COUNT) * Math.PI * 2;
          const r = 420 + ((i * 37) % 160);
          any.spawnAt("bog_rat", any.px + Math.cos(a) * r, any.py + Math.sin(a) * r);
        }
      }
      src.stepTick();
      if (any.entities.length > maxEntities) maxEntities = any.entities.length;
      bad = firstNonFinite(src, t);
    }

    // Nicht vakuum: der Burst ist wirklich materialisiert (Pool-Deckel 1024).
    // Kampf tötet im selben Tick schon die ersten Treffer — ≥ 90 % reichen.
    expect(maxEntities).toBeGreaterThanOrEqual(Math.floor(BURST_COUNT * 0.9));
    expect(bad).toBeNull();
    expect(src.tickNow()).toBe(TICKS);
  });
});
