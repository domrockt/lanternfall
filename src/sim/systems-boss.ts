/**
 * M11 S3/S5-Fortsetzung (Lane m11-sim-boss-chest-port, Briefing K1): Boss-Timing
 * als dediziertes Sim-Modul — phaser-frei, 60-Hz-Takt (`src/sim/clock.ts`).
 *
 * Umfang (op-für-op zum m10/m11-Stand, KEIN Verhaltens-/Balance-Change):
 * - Boss-Spawn-Zeitpunkte: alle 5 min (`bossSpawnSecond`, Bosse 0–4) plus
 *   Endboss ab `FINAL_BOSS_AT` (30:00) mit Dämmerungs-Gate — Schedule als
 *   reine Funktion, op-für-op zu `Run.trySpawnScheduledBosses` (v1).
 * - Angriffs-Timer und Catch-up-Akkumulation als EIN komponierter reiner
 *   Schritt (`stepBossAgentTiming`), op-für-op zum Timing-Block von
 *   `BossSystem.update` (age/Phase/Angriff) — `src/systems/BossSystem.ts`
 *   wurde nur gelesen, nie geändert (Briefing).
 * - Catch-up-Tempo (`bossSpeedFor`) op-für-op zur Konsumstelle in
 *   `BossSystem.update` (`bossCatchupSpeed` mit Phase-3-Aufschlag).
 * - Wartelisten-Timer (`stepPendingTimers`) op-für-op zum `PendingAction`-
 *   Decay in `BossSystem.update`.
 *
 * Bereits extrahierte reine Boss-Primitive bleiben SSOT in
 * `src/sim/systems-waves.ts` (Lane m11-split-systems-3, bitgleich getestet):
 * `stepBossDirector`, `accrueBossCatchup`, `stepBossAttackTimer`. Dieses Modul
 * re-exportiert sie als Boss-API und komponiert sie — keine Doppel-Kerne.
 *
 * Import-Regel: ganz `src/sim` importiert nie `phaser`/`three`
 * (Guard: tests/sim-render-guard.test.ts + tests/sim-boss-chest-port.test.ts).
 * Abhängigkeiten sind rein: `src/logic/bosses`, `src/logic/scaling` (phaser-frei,
 * Transitiv-Check im Guard) und `src/sim/systems-waves`.
 */
import { bossCatchupSpeed, bossPhase } from "../logic/bosses";
import { FINAL_BOSS_AT, bossSpawnSecond } from "../logic/scaling";
import {
  accrueBossCatchup,
  stepBossAttackTimer,
  stepBossDirector,
  type BossAgentTiming,
} from "./systems-waves";

// ── Re-Exports (SSOT-Primitives aus systems-waves + scaling) ─────────────────

export { accrueBossCatchup, stepBossAttackTimer, stepBossDirector };
export type { BossAgentTiming };
export { FINAL_BOSS_AT, bossSpawnSecond };

/** Anzahl Bosse im Run (0..5, Endboss = 5). v1: BOSSES.length / Flags-Array. */
export const BOSS_COUNT = 6;

/** Start-Timer des ersten Angriffs nach Spawn (v1: BossSystem.spawn, timer 1.2). */
export const BOSS_AGENT_FIRST_ATTACK_S = 1.2;

/**
 * Boss-Spawn-Schedule als reine Funktion: Bosse 0–4 fällig ab
 * `bossSpawnSecond(i)` = (i+1) * 5 * 60 s (alle 5 min), Endboss (5) ab
 * `FINAL_BOSS_AT` (30:00). Genau die Spawn-Sekunden der v1-Referenz
 * (docs/baselines/m11-v1-fullrun-guard.json: 300/600/900/1200/1500/1800).
 * Frisches Array je Aufruf — Abnahme-/Test-Helfer, kein Hot-Path-Allokat.
 */
export function bossSpawnSchedule(): number[] {
  return [
    bossSpawnSecond(0),
    bossSpawnSecond(1),
    bossSpawnSecond(2),
    bossSpawnSecond(3),
    bossSpawnSecond(4),
    FINAL_BOSS_AT,
  ];
}

// ── Agent-Timing (op-für-op zu BossSystem.update, Timing-Block) ──────────────

/**
 * Zeitlicher Zustand eines Boss-Agenten (Teilmenge des v1-`BossAgent` +
 * `EnemyRuntime`-Zeitfelder), strukturell kompatibel zum Adapter:
 * `BossSystem` kann den Agent direkt hereinreichen, ohne Zustand zu kopieren.
 */
export interface BossSimAgent extends BossAgentTiming {
  /** Run-Zeit des Agenten in Sekunden (v1: `boss.age += dt`). */
  age: number;
  /** Aktuelle Phase (1..3; v1: `agent.phase`, Nicht-Endboss immer 1). */
  phase: number;
  /** Angriffs-Zähler für die Wahl (v1: `boss.attackCounter++`). */
  attackCounter: number;
}

/** Ergebnis eines Agent-Timing-Schritts (siehe `stepBossAgentTiming`). */
export interface BossTimingStep {
  /** Neue Phase nach dem Schritt (1..3). */
  phase: number;
  /** true, wenn die Phase diesen Schritt gewechselt hat (v1: bossPhase-Event). */
  phaseChanged: boolean;
  /** Sekunden in Folge jenseits der Catch-up-Distanz (M10-boss-lure-fair). */
  farSeconds: number;
  /**
   * true = Angriff fällig. Der Aufrufer setzt danach den Timer auf das
   * Angriffs-Intervall (`launch()`, v1) — die Angriffs-AUSWAHL bleibt im
   * Adapter (Hazards/Sprites sind Phaser-nah).
   */
  attackDue: boolean;
}

/**
 * Ein Agent-Timing-Schritt, op-für-op zum Timing-Block von
 * `BossSystem.update` (m10-Stand), in v1-Reihenfolge:
 * 1. `boss.age += dt`.
 * 2. Phase: Endboss (Index 5) aus HP-Ratio via `bossPhase`, sonst 1;
 *    Wechsel als `phaseChanged` melden (v1 emittiert dann "bossPhase").
 * 2b. Wartelisten-Timer: in v1 läuft der `PendingAction`-Decay zwischen
 *    Phase und Catch-up (`stepPendingTimers` hier als getrennte Funktion —
 *    unabhängige Zustände, Verhalten identisch).
 * 3. Catch-up-Akkumulation (`accrueBossCatchup`, Schwelle
 *    `BOSS_CATCHUP_DIST` 360 px, Reset darunter) — läuft UNABHÄNGIG vom
 *    View (v1: Bewegung außerhalb des View-Gates).
 * 4. Angriffs-Timer nur im View decays (`stepBossAttackTimer` hinter
 *    inView-Gate — m10-boss-lure-fair: keine unsichtbaren Telegraphs).
 *
 * Reine Funktion auf dem Agenten (mutiert age/phase/timer/farSeconds wie
 * v1); Bewegung, Separation und Angriffsausführung bleiben beim Aufrufer.
 */
export function stepBossAgentTiming(
  agent: BossSimAgent,
  dt: number,
  hpRatio: number,
  isFinalBoss: boolean,
  dist: number,
  inView: boolean,
): BossTimingStep {
  agent.age += dt;
  const phase = isFinalBoss ? bossPhase(hpRatio) : 1;
  const phaseChanged = phase !== agent.phase;
  agent.phase = phase;
  const farSeconds = accrueBossCatchup(agent, dt, dist);
  const attackDue = inView && stepBossAttackTimer(agent, dt);
  return { phase, phaseChanged, farSeconds, attackDue };
}

/**
 * Catch-up-Tempo, op-für-op zur Konsumstelle in `BossSystem.update`:
 * `bossCatchupSpeed(baseSpeed, Endboss in Phase 3 ? 1.25 : 1, dist, farSeconds)`.
 * Grundtempo bleibt unverändert (kein Balance-Eingriff; der Faktor greift nur
 * jenseits der Drift-Schwelle).
 */
export function bossSpeedFor(
  baseSpeed: number,
  farSeconds: number,
  dist: number,
  isFinalBossPhase3: boolean,
): number {
  return bossCatchupSpeed(baseSpeed, isFinalBossPhase3 ? 1.25 : 1, dist, farSeconds);
}

/**
 * Wartelisten-Timer, op-für-op zum `PendingAction`-Decay in
 * `BossSystem.update` (v1: je Eintrag `timer -= dt`, feuert bei `<= 0` und
 * wird aus der Liste entfernt). Mutiert das Array in-place (Reihenfolge der
 * verbleibenden Einträge erhalten, wie v1-Splice von hinten) und liefert die
 * Anzahl der diesem Schritt fälligen Aktionen — die Aktionen selbst ruft der
 * Adapter (Schließungen sind Phaser-nah und bleiben draußen).
 */
export function stepPendingTimers(timers: number[], dt: number): number {
  let fired = 0;
  let w = 0;
  for (let i = 0; i < timers.length; i++) {
    const t = timers[i] - dt;
    if (t <= 0) {
      fired += 1;
      continue;
    }
    timers[w] = t;
    w += 1;
  }
  timers.length = w;
  return fired;
}
