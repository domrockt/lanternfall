import { describe, expect, it } from "vitest";
import { ENEMY_FLAGS, EnemySoA, ENEMY_FRAME_NONE, ENEMY_TYPE_NONE, PlayerSoA } from "../src/sim/state";
import { pxToM } from "../src/sim/units";

function source(over: Partial<Parameters<EnemySoA["setFrom"]>[1]> & object): EnemyMirrorHost {
  return {
    x: 100, y: 200, vx: 3, vy: -4, hp: 12.5,
    alive: true, boss: false, elite: false,
    freezeTimer: 0, slowTimer: 0, slowFactor: 0, telegraph: 0,
    ...over,
  } as EnemyMirrorHost;
}

/** struktureller Host (wie EnemyRuntime, ohne Phaser-Import). */
type EnemyMirrorHost = Parameters<EnemySoA["setFrom"]>[1];

describe("sim/state — SoA-Kern", () => {
  it("spiegelt Kernfelder slot-genau (Index = Listenposition)", () => {
    const soa = new EnemySoA(8);
    const list = [
      source({ x: 1, y: 2, vx: 0.5, vy: -0.25, hp: 8 }),
      source({ x: 4090, y: 3, hp: 99 }),
    ];
    soa.syncFrom(list, () => 3);
    expect(soa.count).toBe(2);
    expect(soa.x[0]).toBe(1);
    expect(soa.y[1]).toBe(3);
    expect(soa.vx[0]).toBe(0.5);
    expect(soa.hp[1]).toBe(99);
    expect(soa.type[0]).toBe(3);
    expect(soa.frame[0]).toBe(ENEMY_FRAME_NONE);
    expect(soa.type[5]).toBe(ENEMY_TYPE_NONE);
  });

  it("respektiert die Kapazität (Pool-Deckel)", () => {
    const soa = new EnemySoA(4);
    const list = Array.from({ length: 10 }, (_, i) => source({ x: i }));
    soa.syncFrom(list, () => 0);
    expect(soa.count).toBe(4);
  });

  it("Flags spiegeln den v1-Status", () => {
    const soa = new EnemySoA(4);
    soa.setFrom(0, source({
      alive: true, boss: true, elite: true,
      freezeTimer: 0.5, slowTimer: 0, slowFactor: 0.4, telegraph: 1,
    }), 0);
    expect(soa.flags[0] & ENEMY_FLAGS.alive).toBeTruthy();
    expect(soa.flags[0] & ENEMY_FLAGS.boss).toBeTruthy();
    expect(soa.flags[0] & ENEMY_FLAGS.elite).toBeTruthy();
    expect(soa.flags[0] & ENEMY_FLAGS.frozen).toBeTruthy();
    expect(soa.flags[0] & ENEMY_FLAGS.slowed).toBeTruthy();
    expect(soa.flags[0] & ENEMY_FLAGS.telegraph).toBeTruthy();
    soa.setFrom(1, source({ alive: false }), 0);
    expect(soa.flags[1] & ENEMY_FLAGS.alive).toBeFalsy();
  });

  it("Meter-Sichten gehen ausschließlich über units.ts (pxToM)", () => {
    const soa = new EnemySoA(2);
    soa.setFrom(0, source({ x: 64, y: 32 }), 0);
    expect(soa.mx(0)).toBe(pxToM(64));
    expect(soa.mx(0)).toBe(2);
    expect(soa.my(0)).toBe(1);
    const p = new PlayerSoA();
    p.set(128, 96, 30, 1, 0);
    expect(p.mx()).toBe(pxToM(128));
    expect(p.my()).toBe(3);
    expect(p.hp[0]).toBe(30);
  });
});
