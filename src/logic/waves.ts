/**
 * M11-S5 (Lane m11-split-systems-3): SSOT-Migration — die Implementierung
 * liegt jetzt in `src/sim/systems-waves.ts` (phaser-frei, Sim-Kern). Dieses
 * Modul re-exportiert 1:1, damit `Spawner` und Abnahme-Skripte import-stabil
 * bleiben (S3-1-Präzedenz; die Bindung des Runtime-Pfads an die Sim folgt mit
 * der P1-Anbindung). Kein Verhaltens-/Balance-Change.
 */
export {
  advanceSpawnBudget,
  directorPlan,
  elitePackCount,
  pickEnemy,
  ringSpawnOffsets,
  simulateEnemyCoverage,
  spawnRateForMinute,
  splitSpawnBurst,
  streamSpawnOffsets,
  SPAWN_FRAME_BUDGET,
  type CoverageSimResult,
  type SpawnBurstSplit,
} from "../sim/systems-waves";
