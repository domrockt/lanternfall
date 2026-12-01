/**
 * m11-render3d-waffenparitaet-v1 — GAME.md-Parität je Waffe im Bind-Spielermodus.
 *
 * Vertrag (Claude 2026-12-01, (B)): jede Waffe verhält sich wie ihre v1-Definition
 * in src/data/weapons.ts + CombatSystem — keine neuen Zahlen.
 *
 * K1 (dieser Block): flail = Sektor ±π/2.2 um die Blickachse (v1 fireFlail,
 * NICHT Halbebene), ab `count>=2` zweiter Bogen um +π; frost = Puls mit
 * v1-Slow-Dauer 1,4 s.
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  type SimBindSource,
} from "../src/render3d/simSource";
import { setGameView } from "../src/config";
import { WEAPONS } from "../src/data/weapons";

interface BindWeaponView {
  id: string;
  weaponId: string;
  damage: number;
  cooldown: number;
  count: number;
  radius: number;
  slow?: number;
  freeze?: number;
  timer: number;
}

interface BindEnemyView {
  uid: number;
  hp: number;
  x: number;
  y: number;
  radius: number;
  alive: boolean;
  slowTimer: number;
  freezeTimer: number;
}

interface Probe {
  px: number;
  py: number;
  lookX: number;
  lookY: number;
  weapons: BindWeaponView[];
  entities: BindEnemyView[];
  projectiles: { active: boolean }[];
  fireDirectWeapon(w: BindWeaponView, behavior: string): number;
  spawnAt(id: string, x: number, y: number, elite?: boolean): void;
}

const probeOf = (src: SimBindSource): Probe => src as unknown as Probe;

function placeEnemy(src: SimBindSource, dx: number, dy: number, hp = 100): BindEnemyView {
  const p = probeOf(src);
  p.spawnAt("bogzombie", p.px + dx, p.py + dy);
  const e = p.entities[p.entities.length - 1];
  e.hp = hp;
  return e;
}

function playerSource(): SimBindSource {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  src.stepTick();
  probeOf(src).entities.length = 0;
  return src;
}

/** Punkt auf einem Kreis um den Spieler (Grad, 0° = +x/Blickrichtung). */
function at(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

describe("K1 flail: Halbkreis-Sektor der v1 (nicht Halbebene)", () => {
  it("Sektor ±π/2.2 (81,8°): 60° trifft, 87° nicht mehr (alte Halbebene traf)", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const inside = placeEnemy(src, ...at(60, 40));
    const outside = placeEnemy(src, ...at(87, 40));
    const w = p.weapons[0];
    expect(w.weaponId).toBe("flail");
    const hits = p.fireDirectWeapon(w, "flail");
    expect(hits).toBe(1);
    expect(inside.hp).toBeLessThan(100);
    // 87° liegt hinter dem v1-Bogen (81,8°), aber noch in der alten Halbebene.
    expect(outside.hp).toBe(100);
  });

  it("ab count>=2 (v1 L5 beidseitig) trifft auch der gespiegelte Bogen", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const front = placeEnemy(src, ...at(20, 40));
    const backArc = placeEnemy(src, ...at(170, 40));
    const w = { ...p.weapons[0], count: 2 };
    const hits = p.fireDirectWeapon(w, "flail");
    expect(hits).toBe(2);
    expect(front.hp).toBeLessThan(100);
    expect(backArc.hp).toBeLessThan(100);

    // Mit count=1 bleibt der Gegenbogen unverletzt (gleiche Lage).
    const src1 = playerSource();
    const p1 = probeOf(src1);
    p1.lookX = 1;
    p1.lookY = 0;
    const backArc1 = placeEnemy(src1, ...at(170, 40));
    expect(p1.fireDirectWeapon(p1.weapons[0], "flail")).toBe(0);
    expect(backArc1.hp).toBe(100);
  });

  it("Radius kommt aus der SSOT (flail L1 = 56 px), Treffer außerhalb zählt nicht", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    expect(p.weapons[0].radius).toBe(WEAPONS.flail.levels[0].radius ?? 56);
    const edge = placeEnemy(src, 50, 0);
    const beyond = placeEnemy(src, 70, 0);
    expect(p.fireDirectWeapon(p.weapons[0], "flail")).toBe(1);
    expect(edge.hp).toBeLessThan(100);
    expect(beyond.hp).toBe(100);
  });
});

describe("K1 frost: Puls + v1-Slow-Dauer", () => {
  it("Slow haelt 1,4 s (v1 fireFrost), Freeze aus der Stufe, kein Projektil", () => {
    const src = playerSource();
    const p = probeOf(src);
    const enemy = placeEnemy(src, -30, 10);
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 12, cooldown: 2, count: 1,
      radius: WEAPONS.frost.levels[3].radius ?? 54, timer: 0, slow: 0.4, freeze: 0.6,
    };
    expect(p.fireDirectWeapon(w, "frost")).toBe(1);
    expect(enemy.hp).toBeLessThan(100);
    expect(enemy.slowTimer).toBeCloseTo(1.4, 5);
    expect(enemy.freezeTimer).toBeCloseTo(0.6, 5);
    expect(p.projectiles.filter((q) => q.active)).toHaveLength(0);
  });

  it("Radius aus der SSOT: ausserhalb bleibt unverletzt", () => {
    const src = playerSource();
    const p = probeOf(src);
    const r1 = WEAPONS.frost.levels[0].radius ?? 38;
    const inside = placeEnemy(src, r1 - 4, 0);
    const outside = placeEnemy(src, r1 + 20, 0);
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 6, cooldown: 2, count: 1,
      radius: r1, timer: 0, slow: 0.25, freeze: 0.3,
    };
    expect(p.fireDirectWeapon(w, "frost")).toBe(1);
    expect(inside.hp).toBeLessThan(100);
    expect(outside.hp).toBe(100);
  });
});
