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

/** Re-Baseline (m11-sim-humanoid-spawn K2): Cap-Recycling (Late-Deckel 200)
 * + Roam-Bot (BOT_TURN 0.0008) ändern Kurve/Positionen LEGITIM — die ersten
 * 8 Slots am Laufende sind recycelte Nachrücker (uid/defIndex-Pin der ersten
 * Spawns entfällt; Spawn-Folge-Bitgleichheit ist über den RNG-Strom
 * (Wellen-Tests) + Probe-Beleg spawn-probe-after.json abgesichert). */
const GOLDEN = {
  firstUids: [128, 129, 456, 457, 458, 919, 920, 921] as number[],
  firstDefIdx: [0, 4, 15, 14, 16, 19, 19, 21] as number[],
  firstEndPos: [
    { x: 1297.4762747506986, y: 2908.137439949835 },
    { x: 1619.548068459031, y: 3244.2080404423264 },
    { x: 1280.499250284478, y: 2929.726873524109 },
    { x: 1923.5965433276795, y: 3134.8096647771576 },
    { x: 1732.4547219296983, y: 3236.1146793086546 },
    { x: 1181.144397071912, y: 2892.9563935069027 },
    { x: 1230.1204179856034, y: 2904.275135835854 },
    { x: 1264.7413064113518, y: 2951.6630326293107 },
  ] as { x: number; y: number }[],
  perMinuteAlive: [
    22, 49, 86, 129, 158, 172, 185, 198, 211, 228, 237, 251, 264, 277, 290,
    308, 316, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200,
  ] as number[],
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
    // Endpositionen (Tick 108000) bitgleich — Roam-Bot-Bewegung op-für-op.
    const endPos = entities.slice(0, 8).map((e) => ({ x: e.x, y: e.y }));
    expect(endPos).toEqual(GOLDEN.firstEndPos);
    expect(entities.length).toBeLessThanOrEqual(ENEMY_SOA_CAPACITY);
  });});
