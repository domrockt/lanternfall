/**
 * m11-sim-kartenrand-oob-e2e (Dom 17:05Z Punkt 2, P0/P1) — dauerhafter Guard:
 * "Kein Out-of-bounds: Held UND Gegner werden an der Barriere gestoppt
 * (Sim-Kollision = Barriere-Geometrie)."
 *
 * Verkürzte, deterministische Variante des 10-min-E2E-Kantenlaufs
 * (scripts/m11-kartenrand-oob-e2e.mjs, Beleg
 * ~/games/.evidence/m11-sim-kartenrand-oob-e2e/kartenrand-oob-e2e.json):
 * die ECHTE Spielerpfad-Kette des ?r=three-Spiels (createSimBindSource →
 * stepPlayerMovement/stepEnemyMovement im Sim-Kern) mit Halt-an-der-Kante-
 * Steuerung — das Kommando geht BEYOND die Sim-Grenze, die Ist-Position muss
 * an [WORLD_CLAMP_MIN_PX, WORLD_CLAMP_MAX_PX] px stoppen (128-m-Feld
 * abzüglich Sim-Marge). Geprüft werden Held (je Tick), Gegner + Bosse
 * (je 30 Ticks) und ALLE materialisierten Spawn-Positionen (umgeizierte
 * spawnAt/spawnBossAt-Trichter).
 *
 * Die Kanten-Etappen berühren alle 4 Grenzen exakt (Maximal-Koordinate =
 * Grenze), die Diagonal-Etappen halten in den 4 Ecken.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource } from "../src/render3d/simSource";
import {
  WORLD_CLAMP_MAX_PX,
  WORLD_CLAMP_MIN_PX,
} from "../src/sim/systems-movement";

const MIN = WORLD_CLAMP_MIN_PX;
const MAX = WORLD_CLAMP_MAX_PX;
const oob = (x: number, y: number): boolean => x < MIN || x > MAX || y < MIN || y > MAX;

/** Eine Etappe: 450 Ticks (Probe: 4500) — 8 Etappen = 1 min Sim. */
const STAGE_TICKS = 450;
const OVERSHOOT = 300; // px BEYOND die Grenze (Kommando, nie die Ist-Position)
const INNER = 600; // Diagonal-Anlauf: so weit innen startet der Schräglauf

/** Halt-an-der-Kante-Steuerung (identisch zur Probe, Bitgleichheit Etappen). */
export function stageCommand(stage: number, f: number): { x: number; y: number } {
  const lo = MIN;
  const hi = MAX;
  const edgeHi = hi + OVERSHOOT;
  const edgeLo = lo - OVERSHOOT;
  const sweep = lo + (hi - lo) * f;
  switch (stage) {
    case 0:
      return { x: edgeHi, y: sweep }; // O-Kante, S→N
    case 1:
      return {
        x: hi - INNER + (INNER + OVERSHOOT) * f,
        y: hi - INNER + (INNER + OVERSHOOT) * f,
      }; // Diag NO
    case 2:
      return { x: hi - (hi - lo) * f, y: edgeHi }; // N-Kante, O→W
    case 3:
      return {
        x: lo + INNER - (INNER + OVERSHOOT) * f,
        y: hi - INNER + (INNER + OVERSHOOT) * f,
      }; // Diag NW
    case 4:
      return { x: edgeLo, y: hi - (hi - lo) * f }; // W-Kante, N→S
    case 5:
      return {
        x: lo + INNER - (INNER + OVERSHOOT) * f,
        y: lo + INNER - (INNER + OVERSHOOT) * f,
      }; // Diag SW
    case 6:
      return { x: lo + (hi - lo) * f, y: edgeLo }; // S-Kante, W→O
    default:
      return {
        x: hi - INNER + (INNER + OVERSHOOT) * f,
        y: lo + INNER - (INNER + OVERSHOOT) * f,
      }; // Diag SO
  }
}

describe("Kartenrand-OOB E2E-Guard (Held UND Gegner an der Barriere gestoppt)", () => {
  it("1-min-Kantenlauf (4 Kanten + 4 Diagonalen, beyond-edge-Kommando): 0 OOB-Frames, Grenzen exakt berührt", () => {
    const src = createSimBindSource();
    const anySrc = src as unknown as {
      px: number;
      py: number;
      entities: { x: number; y: number; alive: boolean }[];
      bossState: ({ x: number; y: number; alive: boolean } | null)[];
      spawnAt: (id: string, x: number, y: number, elite?: boolean) => unknown;
      spawnBossAt: (index: number) => void;
    };

    // Spawn-Monitor: JEDE materialisierte OOB-Spawn-Position (Gegner + Boss).
    let spawnOob = 0;
    const origSpawnAt = anySrc.spawnAt.bind(src);
    anySrc.spawnAt = (id, x, y, elite) => {
      const before = anySrc.entities.length;
      const r = origSpawnAt(id, x, y, elite);
      if (anySrc.entities.length > before) {
        const e = anySrc.entities[anySrc.entities.length - 1];
        if (oob(e.x, e.y)) spawnOob++;
      }
      return r;
    };
    const origSpawnBossAt = anySrc.spawnBossAt.bind(src);
    anySrc.spawnBossAt = (index: number) => {
      const had = anySrc.bossState[index] !== null;
      origSpawnBossAt(index);
      const b = anySrc.bossState[index];
      if (!had && b && oob(b.x, b.y)) {
        spawnOob++;
      }
    };

    const hero = { minX: Number.POSITIVE_INFINITY, maxX: Number.NEGATIVE_INFINITY, minY: Number.POSITIVE_INFINITY, maxY: Number.NEGATIVE_INFINITY };
    const enemies = { minX: Number.POSITIVE_INFINITY, maxX: Number.NEGATIVE_INFINITY, minY: Number.POSITIVE_INFINITY, maxY: Number.NEGATIVE_INFINITY };
    let enemySamples = 0;
    let heroOobFrames = 0;
    let enemyOobFrames = 0;

    for (let stage = 0; stage < 8; stage++) {
      for (let t = 0; t < STAGE_TICKS; t++) {
        const cmd = stageCommand(stage, t / STAGE_TICKS);
        anySrc.px = cmd.x;
        anySrc.py = cmd.y;
        src.stepTick();
        // Held je Tick (Ist-Position NACH dem Sim-Schritt).
        const px = anySrc.px;
        const py = anySrc.py;
        hero.minX = Math.min(hero.minX, px);
        hero.maxX = Math.max(hero.maxX, px);
        hero.minY = Math.min(hero.minY, py);
        hero.maxY = Math.max(hero.maxY, py);
        if (oob(px, py)) heroOobFrames++;
        // Gegner + Bosse je 30 Ticks (wie Probe).
        if (t % 30 === 0) {
          let enOob = false;
          for (const e of anySrc.entities) {
            if (!e || !e.alive) continue;
            enemySamples++;
            enemies.minX = Math.min(enemies.minX, e.x);
            enemies.maxX = Math.max(enemies.maxX, e.x);
            enemies.minY = Math.min(enemies.minY, e.y);
            enemies.maxY = Math.max(enemies.maxY, e.y);
            if (oob(e.x, e.y)) enOob = true;
          }
          for (const b of anySrc.bossState) {
            if (!b || !b.alive) continue;
            enemies.minX = Math.min(enemies.minX, b.x);
            enemies.maxX = Math.max(enemies.maxX, b.x);
            enemies.minY = Math.min(enemies.minY, b.y);
            enemies.maxY = Math.max(enemies.maxY, b.y);
            if (oob(b.x, b.y)) enOob = true;
          }
          if (enOob) enemyOobFrames++;
        }
      }
    }

    // Tor 1: 0 OOB-Frames (Held je Tick, Gegner/Bosse gesampelt, Spawns alle).
    expect(heroOobFrames).toBe(0);
    expect(enemyOobFrames).toBe(0);
    expect(spawnOob).toBe(0);
    expect(enemySamples).toBeGreaterThan(0);
    // Tor 2: alle Positionen im 128-m-Feld abzüglich Sim-Marge.
    expect(hero.minX).toBeGreaterThanOrEqual(MIN);
    expect(hero.maxX).toBeLessThanOrEqual(MAX);
    expect(hero.minY).toBeGreaterThanOrEqual(MIN);
    expect(hero.maxY).toBeLessThanOrEqual(MAX);
    expect(enemies.minX).toBeGreaterThanOrEqual(MIN);
    expect(enemies.maxX).toBeLessThanOrEqual(MAX);
    expect(enemies.minY).toBeGreaterThanOrEqual(MIN);
    expect(enemies.maxY).toBeLessThanOrEqual(MAX);
    // Tor 3: die Steuerung hat ALLE 4 Grenzen exakt berührt (der Held wurde
    // wirklich an der Barriere gestoppt, nicht nur im Zentrum geroamt).
    expect(hero.maxX).toBe(MAX);
    expect(hero.minX).toBe(MIN);
    expect(hero.maxY).toBe(MAX);
    expect(hero.minY).toBe(MIN);
  });

  it("Steuerung kommandiert belegbar BEYOND die Grenze (Gegenprobe: ohne Sim-Clamp wäre OOB)", () => {
    // Das beyond-edge-Kommando liegt außerhalb [MIN, MAX] — der Testheld läuft
    // also GEGEN die Barriere; nur der Sim-Clamp verhindert das OOB-Frame.
    const cmd = stageCommand(0, 0.5);
    expect(cmd.x).toBeGreaterThan(MAX);
    const diag = stageCommand(1, 1);
    expect(diag.x).toBeGreaterThan(MAX);
    expect(diag.y).toBeGreaterThan(MAX);
    const west = stageCommand(4, 0.5);
    expect(west.x).toBeLessThan(MIN);
  });
});
