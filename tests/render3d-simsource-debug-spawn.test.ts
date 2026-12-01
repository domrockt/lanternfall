/**
 * K3 m11-render3d-simsource-debug-spawn: pinnt den Debug-Spawn-Hook
 * `SimBindSource.debugSpawnEnemyNearPlayer(typ, n, seed)`.
 *
 * Vertrag (Lane-Doku docs/lanes/m11-render3d-simsource-debug-spawn.md):
 *  (a) Aufruf mit (typ, n, seed) erzeugt genau n Gegner des Typs.
 *  (b) alle Distanzen zur Spielerpose liegen in [3, 8] m.
 *  (c) Determinismus: gleicher Seed → identische Positionen.
 *  (d) ohne Aufruf bleibt der Sim-Zustands-Hash unverändert
 *      (kein Seiteneffekt im Normalpfad).
 *  (e) unbekannter Typ → klarer Fehler statt Crash; n <= 0 → No-op.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, type SimBindSource } from "../src/render3d/simSource";
import { ENEMY_FLAGS } from "../src/sim/state";
import { ENEMIES, ENEMY_LIST } from "../src/data/enemies";
import { pxToM } from "../src/sim/units";

/** Spielerpose in Metern (Render-Sicht der Bind-Quelle). */
function playerPose(src: SimBindSource): { x: number; z: number } {
  return { x: src.view.playerX, z: src.view.playerZ };
}

/** Lebende Slots mit planarer Distanz zur Spielerpose (Meter). */
function aliveWithDistance(src: SimBindSource): { type: number; d: number }[] {
  const soa = src.simView.enemies;
  const p = playerPose(src);
  const out: { type: number; d: number }[] = [];
  for (let i = 0; i < soa.count; i++) {
    if ((soa.flags[i] & ENEMY_FLAGS.alive) === 0) continue;
    out.push({
      type: soa.type[i],
      d: Math.hypot(pxToM(soa.x[i]) - p.x, pxToM(soa.y[i]) - p.z),
    });
  }
  return out;
}

/** Deterministischer Hash über den sichtbaren Sim-Zustand (SoA + Tick). */
function stateHash(src: SimBindSource): string {
  const soa = src.simView.enemies;
  const parts: string[] = [String(src.tickNow())];
  for (let i = 0; i < soa.count; i++) {
    parts.push(
      `${soa.x[i].toFixed(4)}|${soa.y[i].toFixed(4)}|${soa.hp[i].toFixed(3)}|` +
        `${soa.type[i]}|${soa.flags[i]}`,
    );
  }
  return parts.join(";");
}

describe("debugSpawnEnemyNearPlayer (m11-render3d-simsource-debug-spawn)", () => {
  it("(a) erzeugt genau n Gegner des Typs", () => {
    const src = createSimBindSource();
    const before = aliveWithDistance(src).length;
    const placed = src.debugSpawnEnemyNearPlayer("bat", 12, 4242);
    const after = aliveWithDistance(src);
    expect(placed).toBe(12);
    expect(after.length - before).toBe(12);
    // Alle neuen Slots tragen den Typ "bat" (defIndex aus ENEMY_LIST).
    const batIndex = ENEMY_LIST.indexOf(ENEMIES.bat);
    const bats = after.filter((e) => e.type === batIndex);
    expect(bats.length).toBeGreaterThanOrEqual(12);
  });

  it("(b) platziert alle Gegner im Ring 3–8 m um die Spielerpose", () => {
    const src = createSimBindSource();
    expect(src.debugSpawnEnemyNearPlayer("ghoul", 16, 777)).toBe(16);
    const near = aliveWithDistance(src);
    expect(near.length).toBe(16);
    for (const e of near) {
      expect(e.d).toBeGreaterThanOrEqual(3);
      expect(e.d).toBeLessThanOrEqual(8);
    }
  });

  it("(c) ist deterministisch: gleicher Seed → identische Positionen", () => {
    const a = createSimBindSource();
    const b = createSimBindSource();
    a.debugSpawnEnemyNearPlayer("crow", 10, 90210);
    b.debugSpawnEnemyNearPlayer("crow", 10, 90210);
    const soa = a.simView.enemies;
    const sob = b.simView.enemies;
    expect(soa.count).toBe(sob.count);
    for (let i = 0; i < soa.count; i++) {
      expect(soa.x[i]).toBe(sob.x[i]);
      expect(soa.y[i]).toBe(sob.y[i]);
      expect(soa.type[i]).toBe(sob.type[i]);
    }
    // Anderer Seed → andere Positionen (kein Zufallspfad, echte Ableitung).
    const c = createSimBindSource();
    c.debugSpawnEnemyNearPlayer("crow", 10, 90211);
    const soc = c.simView.enemies;
    const differ = Array.from({ length: soa.count }).some(
      (_, i) => soa.x[i] !== soc.x[i] || soa.y[i] !== soc.y[i],
    );
    expect(differ).toBe(true);
  });

  it("(d) ohne Aufruf bleibt der Sim-Zustands-Hash unverändert", () => {
    const a = createSimBindSource();
    const b = createSimBindSource();
    for (let i = 0; i < 600; i++) {
      a.stepTick();
      b.stepTick();
    }
    expect(stateHash(a)).toBe(stateHash(b));
    // Der Hook existiert, wird aber nicht aufgerufen → Zustand bleibt gleich.
    expect(typeof a.debugSpawnEnemyNearPlayer).toBe("function");
    expect(stateHash(a)).toBe(stateHash(b));
    // Und ein Aufruf verändert NUR die Gegnerliste, nicht den Tick.
    const tickBefore = a.tickNow();
    a.debugSpawnEnemyNearPlayer("wisp", 4, 1);
    expect(a.tickNow()).toBe(tickBefore);
  });

  it("(e) unbekannter Typ wirft klar, n <= 0 ist No-op", () => {
    const src = createSimBindSource();
    expect(() => src.debugSpawnEnemyNearPlayer("boss_drache" as never, 3, 1)).toThrow(
      /Unbekannter Gegnertyp/,
    );
    const before = aliveWithDistance(src).length;
    expect(src.debugSpawnEnemyNearPlayer("bat", 0, 1)).toBe(0);
    expect(src.debugSpawnEnemyNearPlayer("bat", -5, 1)).toBe(0);
    expect(aliveWithDistance(src).length).toBe(before);
  });
});
