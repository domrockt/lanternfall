/**
 * M11-S5 (Lane m11-split-systems-3): SSOT-Migration — die Implementierung
 * liegt jetzt in `src/sim/systems-waves.ts` (phaser-frei, Sim-Kern). Dieses
 * Modul re-exportiert 1:1, damit `Run` und `PickupSystem` import-stabil
 * bleiben (S3-1-Präzedenz; die Bindung des Runtime-Pfads an die Sim folgt mit
 * der P1-Anbindung). Kein Verhaltens-/Balance-Change.
 */
export {
  applyXp,
  gemStageForValue,
  levelForXp,
  totalXpForLevel,
  xpProgress,
  xpToNext,
  XP_ENDGAME_MULT,
  XP_ENDGAME_START_N,
  GEMS,
  GEM_VALUE_RAMP,
  type GemMeta,
  type GemSize,
  type XpResult,
  type XpState,
} from "../sim/systems-waves";
