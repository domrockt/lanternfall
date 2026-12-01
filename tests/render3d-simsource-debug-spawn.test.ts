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
    // Exakt die NEUEN Slots sind bats (kein Typ-Drift im Hook-Pfad).
    expect(after.slice(before).every((e) => e.type === batIndex)).toBe(true);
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
    // B durchläuft den Hook-EINSTIEG mit reinen No-ops (n = 0): Validierung +
    // RNG-Aufbau dürfen keinen Sim-Zustand anfassen.
    for (let i = 1; i <= 600; i++) {
      a.stepTick();
      b.stepTick();
      if (i === 300) {
        const before = stateHash(b);
        expect(b.debugSpawnEnemyNearPlayer("bat", 0, 99)).toBe(0);
        expect(stateHash(b)).toBe(before);
      }
    }
    // Kein Aufruf mit n > 0 auf beiden Seiten → bitgleicher Zustand.
    expect(stateHash(a)).toBe(stateHash(b));
    // Ein echter Aufruf ändert NUR die Gegnerliste, nie den Tick.
    const tickBefore = a.tickNow();
    expect(a.debugSpawnEnemyNearPlayer("wisp", 4, 1)).toBe(4);
    expect(a.tickNow()).toBe(tickBefore);
  });

  it("(f) Wellen-Strom bleibt unberührt: identische Spawn-Typfolge", () => {
    // Beweis gegen den Briefing-Kern "greift nicht in den Wellen-Generator":
    // Quelle A und B laufen identisch; B bekommt zusätzlich 5 Debug-Ritter.
    // Wäre der Hook am Wellen-RNG beteiligt, wichen Typ und REIHENFOLGE der
    // nächsten 400 Wave-Spawns ab. Ohne Kampf gibt es keine Tode → die
    // SoA-Reihenfolge IST die Spawn-Reihenfolge; die 5 Ritter stehen als
    // geschlossener Block genau hinter dem 200-Tick-Präfix (kein Sortieren,
    // keine Annahme über natürliche Ritter).
    const allTypes = (src: SimBindSource): number[] => {
      const soa = src.simView.enemies;
      const out: number[] = [];
      for (let i = 0; i < soa.count; i++) {
        if ((soa.flags[i] & ENEMY_FLAGS.alive) === 0) continue;
        out.push(soa.type[i]);
      }
      return out;
    };
    const a = createSimBindSource();
    const b = createSimBindSource();
    for (let i = 0; i < 200; i++) {
      a.stepTick();
      b.stepTick();
    }
    const n200 = allTypes(a).length;
    expect(n200).toBeGreaterThan(0);
    const knightIdx = ENEMY_LIST.indexOf(ENEMIES.knight);
    expect(b.debugSpawnEnemyNearPlayer("knight", 5, 31337)).toBe(5);
    for (let i = 0; i < 400; i++) {
      a.stepTick();
      b.stepTick();
    }
    const ta = allTypes(a);
    const tb = allTypes(b);
    expect(tb.length).toBe(ta.length + 5);
    expect(tb.slice(0, n200)).toEqual(ta.slice(0, n200));
    expect(tb.slice(n200, n200 + 5).every((t) => t === knightIdx)).toBe(true);
    expect(tb.slice(n200 + 5)).toEqual(ta.slice(n200));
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

  it("(g) platziert nur auf begehbaren worldfield-Zellen (Seed-Drift-Pin)", async () => {
    // Der Hook spiegelt den worldfield-Seed (1234). Ändert eine Welt-Lane den
    // Seed bzw. die Maske, müssen die platzierten Gegner trotzdem auf
    // begehbaren Zellen des ECHTEN Feldes stehen — sonst FAIL statt stiller
    // Wasser-Spawns in Abnahme-Shots.
    const { walkableAt } = await import("../src/render3d/worldfield");
    const src = createSimBindSource();
    let placed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      placed += src.debugSpawnEnemyNearPlayer("bat", 8, seed);
    }
    expect(placed).toBe(160);
    const soa = src.simView.enemies;
    let checked = 0;
    for (let i = 0; i < soa.count; i++) {
      if ((soa.flags[i] & ENEMY_FLAGS.alive) === 0) continue;
      expect(walkableAt(pxToM(soa.x[i]), pxToM(soa.y[i]))).toBe(true);
      checked++;
    }
    expect(checked).toBe(160);
  });
});
