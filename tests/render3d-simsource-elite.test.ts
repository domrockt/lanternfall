/**
 * K3 m11-render3d-simsource-elite: Guard für das SoA-Elite-Flag der
 * Bind-Quelle (src/render3d/simSource.ts).
 *
 * Befund (requests.md, m11-render3d-elite-rim-3d): spawnAt() setzte
 * `elite: false` hart — die elitePack-Spawns (Minuten 4,10,16,22,28) waren im
 * 3D-Proto unmarkiert, die Rim-Light-Lane bekam das SoA-Flag nicht. Fix #17963:
 * spawnAt/spawnOnRing führen den elite-Parameter durch; exakt die
 * elitePack-Spawns sind Elite (Semantik wie der Run-Adapter,
 * Spawner.spawnElitePack), Normal-Budget-Spawns bleiben elite:false.
 *
 * Belegt:
 * 1. Elite-Pflicht: nach der Minute-4-Grenze tragen GENAU die elitePack-Spawns
 *    das SoA-Flag ENEMY_FLAGS.elite (elitePackCount(4) = 2).
 * 2. Normal-Spawns: Special-Welle (Minute 3) und Budget-Spawns bleiben
 *    elite:false — Elite-Zähler unverändert über die Folgeminute.
 * 3. Kein Verhaltens-Drift: uid/defIndex-Folge und Endpositionen sind
 *    bitgleich zur Vorher-Messung (vor dem Fix,
 *    ~/games/.evidence/m11-render3d-simsource-elite/before.json) — der Fix
 *    verbraucht kein RNG und verschiebt keinen Spawn.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, SimBindSource } from "../src/render3d/simSource";
import { ENEMY_FLAGS, ENEMY_SOA_CAPACITY } from "../src/sim/state";
import { elitePackCount } from "../src/sim/systems-waves";

const TICKS_PER_MINUTE = 3600; // 60 Hz × 60 s

/** Golden aus der Vorher-Messung (Probe vor dem Fix, seed 90210, 30 min). */
const GOLDEN = {
  firstUids: [1, 2, 3, 4, 5, 6, 7, 8],
  firstDefIdx: [0, 0, 0, 3, 3, 0, 1, 5],
  firstEndPos: [
    { x: 1874.390301060741, y: 2383.0693464426 },
    { x: 1989.6337714733947, y: 2441.1768836242554 },
    { x: 1785.6413090200338, y: 2360.9098097597657 },
    { x: 1790.3734345496332, y: 2410.2093081841185 },
    { x: 1778.1149089300698, y: 2329.455394774797 },
    { x: 1990.8637962096602, y: 2299.11179547155 },
    { x: 1807.5188604730592, y: 2398.1005940312716 },
    { x: 2121.0198748326507, y: 2249.353482067583 },
  ],
  perMinuteAlive: [
    22, 49, 86, 129, 174, 222, 274, 330, 390, 458, 524, 595, 670, 749, 832,
    922, 1011, 1024, 1024, 1024, 1024, 1024, 1024, 1024, 1024, 1024, 1024,
    1024, 1024, 1024,
  ],
};

/** Liest alive/elite direkt aus dem SoA-Flag-Bitfeld (echter SimView). */
function countFlags(src: SimBindSource): { alive: number; elite: number } {
  const soa = src.simView.enemies;
  let alive = 0;
  let elite = 0;
  for (let i = 0; i < soa.count; i++) {
    const f = soa.flags[i];
    if (f & ENEMY_FLAGS.alive) {
      alive++;
      if (f & ENEMY_FLAGS.elite) elite++;
    }
  }
  return { alive, elite };
}

describe("m11-render3d-simsource-elite: SoA-Elite-Flag der Bind-Quelle", () => {
  it("Minute-4-Grenze: GENAU die elitePack-Spawns tragen ENEMY_FLAGS.elite", () => {
    const src = createSimBindSource();
    for (let t = 0; t < 4 * TICKS_PER_MINUTE; t++) src.stepTick();
    const { alive, elite } = countFlags(src);
    expect(elitePackCount(4)).toBe(2);
    expect(elite).toBe(elitePackCount(4));
    // Alle Elite-Slots sind lebende Gegner (Flag-Kombination alive|elite).
    const soa = src.simView.enemies;
    for (let i = 0; i < soa.count; i++) {
      if (soa.flags[i] & ENEMY_FLAGS.elite) {
        expect(soa.flags[i] & ENEMY_FLAGS.alive).not.toBe(0);
      }
    }
    expect(alive).toBeGreaterThan(elite);
    // enemyCount() (Z. 271, Merge-Karte 5) bleibt unverändert: SoA-Lebende.
    expect(src.enemyCount()).toBe(alive);
  });

  it("Normal-Spawns bleiben elite:false — Special-Welle (Minute 3) und Budget", () => {
    const src = createSimBindSource();
    for (let t = 0; t < 3 * TICKS_PER_MINUTE; t++) src.stepTick();
    expect(countFlags(src).elite).toBe(0); // Minute-3-Ring: keine Elite
    for (let t = 0; t < TICKS_PER_MINUTE; t++) src.stepTick(); // Minute-4-Grenze
    const atEliteMinute = countFlags(src);
    expect(atEliteMinute.elite).toBe(elitePackCount(4));
    for (let t = 0; t < TICKS_PER_MINUTE; t++) src.stepTick(); // Minute 5 (Budget)
    const afterMinute5 = countFlags(src);
    // Budget-Spawns der Minute 4/5 erzeugen KEINE weiteren Elites.
    expect(afterMinute5.elite).toBe(atEliteMinute.elite);
    expect(afterMinute5.alive).toBeGreaterThan(atEliteMinute.alive);
  });

  it("Kein Verhaltens-Drift: Spawn-Folge und Endpositionen bitgleich zur Vorher-Messung", { timeout: 180000 }, () => {
    const src = createSimBindSource();
    const perMinuteAlive: number[] = [];
    for (let m = 0; m < 30; m++) {
      for (let t = 0; t < TICKS_PER_MINUTE; t++) src.stepTick();
      perMinuteAlive.push(countFlags(src).alive);
    }
    // Lebenden-Folge je Minute identisch (kein Spawn verschoben/gefallen).
    expect(perMinuteAlive).toEqual(GOLDEN.perMinuteAlive);
    // uid/defIndex der ersten Slots (unveränderliche Spawn-Reihenfolge).
    // entities ist TS-privat (Probe-/Test-Lesung, cast wie im Boss-Probe-Muster).
    const entities = (src as unknown as {
      entities: Array<{ uid: number; defIndex: number; x: number; y: number }>;
    }).entities;
    const uids = entities.slice(0, 8).map((e) => e.uid);
    const defIdx = entities.slice(0, 8).map((e) => e.defIndex);
    expect(uids).toEqual(GOLDEN.firstUids);
    expect(defIdx).toEqual(GOLDEN.firstDefIdx);
    // Endpositionen (Tick 108000) bitgleich — gleiche Bewegung, op-für-op.
    const endPos = entities.slice(0, 8).map((e) => ({ x: e.x, y: e.y }));
    for (let i = 0; i < GOLDEN.firstEndPos.length; i++) {
      expect(endPos[i].x).toBe(GOLDEN.firstEndPos[i].x);
      expect(endPos[i].y).toBe(GOLDEN.firstEndPos[i].y);
    }
    expect(entities.length).toBeLessThanOrEqual(ENEMY_SOA_CAPACITY);
  });});
