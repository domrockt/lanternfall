/**
 * M11-S2 (Karte m11-split-events K3, Plan v2.md #3): Phaser-Adapter für
 * Sim→Render-Ereignisse — KONSUM statt Polling.
 *
 * Richtung der Abhängigkeiten (S0-Konvention, siehe src/gfx/render-port.ts):
 *   sim (src/sim/events.ts, phaser-frei) ──stößt in──▶ SimEventRing
 *   Adapter (diese Datei, src/scenes) ──dreht je Frame──▶ GameRenderer
 *
 * Der Adapter implementiert `SimEventHandler` (Objektmethode — der Ring dreht
 * allokationsfrei) und übersetzt jeden Ereignistyp in einen Methodenaufruf am
 * `GameRenderer`. Die Ereignisdaten sind Ring-Slots: Renderer dürfen sie nur
 * innerhalb des Aufrufs behalten.
 *
 * **Stand S3-Phase 1 (K2/K3 m11-sim-feedback-adapter):** Der produktive Renderer
 * ist die Kette `SimEventTelemetry → SimFeedbackRenderer` (GameRendererChain):
 * die Telemetrie bleibt Determinismus-Beleg, der Feedback-Konsum spielt Audio,
 * triggert das Boss-Banner und die Run-seitigen Ereignis-FX (Truhe, Boss-Intro)
 * über den `SimFeedbackHost` (Run). Die direkten Audio-/Banner-/FX-Aufrufe an
 * den migrierten Sim-Stellen sind entfernt; XP-/Evolution-/Victory-/Defeat-
 * Audio und die Dialoge bleiben bewusst direkt (Befund K1,
 * docs/lanes/m11-sim-feedback-adapter.md).
 *
 * Der Doppeltest (tests/sim-events.test.ts) belegt: derselbe Event-Strom
 * erzeugt gegen zwei Renderer-Implementierungen (Record-Renderer A und B)
 * IDENTISCHE Aufrufrfolgen — der Strom hängt nicht am Renderer.
 */

import { SIM_EVENT, type SimEvent, type SimEventHandler, type SimEventRing } from "../sim/events";

/**
 * Renderer-Schnittstelle für Sim-Ereignisse (phaser-frei). Implementiert von
 * dem Phaser-/Three-Renderer (S3–S5) bzw. Mocks im Test.
 */
export interface GameRenderer {
  /** Gegner gespawnt. */
  onEnemySpawn(event: Readonly<SimEvent>): void;
  /** Gegner gestorben. */
  onEnemyDeath(event: Readonly<SimEvent>): void;
  /** Gegner getroffen (nicht gestorben). */
  onEnemyHit(event: Readonly<SimEvent>): void;
  /** Truhe geöffnet. */
  onChestOpened(event: Readonly<SimEvent>): void;
  /** Boss gespawnt. */
  onBossSpawned(event: Readonly<SimEvent>): void;
  /** Level-Up erreicht. */
  onLevelUp(event: Readonly<SimEvent>): void;
}

/**
 * SFX-IDs des Phase-1-Audio-Konsums (Teilmenge der SFX-Keys aus
 * src/audio/mixing.ts; AudioSystem.play akzeptiert denselben Verbund).
 */
export type SimFeedbackSound = "hit" | "kill" | "chest" | "levelup" | "bossWarn";

/**
 * Host-Vertrag des Feedback-Konsums (Phase 1: Audio + Banner, K2
 * m11-sim-feedback-adapter). Implementiert von der Run-Szene; phaser-frei,
 * damit dieser Adapter im Doppeltest mit einem Fake-Host lauffähig bleibt.
 * Der Emit an die UI-Szene (Banner-Inhalt, Dialoge) bleibt Run-/S5-seitig —
 * der Host trägt nur den TRIGGER.
 */
export interface SimFeedbackHost {
  /** SFX am Audio-System spielen (`getAudio().play`). */
  playSound(sound: SimFeedbackSound): void;
  /** Boss-Musik starten (`getAudio().setMusic("boss")`). */
  startBossMusic(): void;
  /** Boss-Intro-Banner-Trigger (Guard + Emit bleiben in Run, siehe K1-Befund). */
  showBossIntroBanner(bossIndex: number): void;
  /**
   * Run-seitiger Ereignis-FX (K3): Truhен-Strahl/Funken bzw. Boss-Intro-Kern.
   * Die Ausführung bleibt in Run (playChestFx/playBossIntroFx — Kamera-, Twen-
   * und suppressEventFx-Logik sind Szenen-Pflicht); nur der TRIGGER kommt
   * über den Ring. FxSystem/CombatSystem werden NICHT berührt (K1-Befund).
   */
  playEventFx(kind: "chest" | "bossIntro", x: number, y: number, bossIndex: number): void;
}

/**
 * Phase-1-Feedback-Konsum (K2 m11-sim-feedback-adapter): übersetzt die
 * Ring-Kinds in Audio-/Banner-Host-Aufrufe — Konsum statt Polling. Die
 * Zuordnung folgt 1:1 der K1-Inventur (docs/lanes/m11-sim-feedback-adapter.md):
 * SPAWN → kein Feedback (Ist-Zustand), HIT → "hit", DEATH → "kill",
 * CHEST → "chest", BOSS → "bossWarn" + Boss-Musik + Banner-Trigger,
 * LEVEL_UP → "levelup". XP-/Evolution-/Victory-/Defeat-Audio bleibt bewusst
 * direkt (K1-Befund: heißer Pfad bzw. sim-wirksame Zeitlupe bzw. Run-Ende).
 */
export class SimFeedbackRenderer implements GameRenderer {
  constructor(private readonly host: SimFeedbackHost) {}

  /** Kein Spawn-Feedback im Ist-Zustand (Inventur K1, Tabelle 1). */
  onEnemySpawn(_event: Readonly<SimEvent>): void {}
  onEnemyHit(_event: Readonly<SimEvent>): void { this.host.playSound("hit"); }
  onEnemyDeath(_event: Readonly<SimEvent>): void { this.host.playSound("kill"); }
  onChestOpened(event: Readonly<SimEvent>): void {
    this.host.playSound("chest");
    this.host.playEventFx("chest", event.x, event.y, -1);
  }
  onBossSpawned(event: Readonly<SimEvent>): void {
    // Reihenfolge wie im bisherigen Direktpfad (spawnBossAt): Intro-FX →
    // Warn-SFX → Boss-Musik → Banner-Trigger.
    this.host.playEventFx("bossIntro", event.x, event.y, event.index);
    this.host.playSound("bossWarn");
    this.host.startBossMusic();
    this.host.showBossIntroBanner(event.index);
  }
  onLevelUp(_event: Readonly<SimEvent>): void { this.host.playSound("levelup"); }
}

/**
 * Zweistufige Renderer-Kette: Telemetrie (Determinismus-Beleg) und produktiver
 * Konsum sehen JEDES Ereignis in Ring-Reihenfolge (1 Ereignis = 1 Aufruf je
 * Stufe). Feste Zwei-Stufen-Kette — keine Schleifen-Allokation.
 */
export class GameRendererChain implements GameRenderer {
  constructor(
    private readonly first: GameRenderer,
    private readonly second: GameRenderer,
  ) {}

  onEnemySpawn(event: Readonly<SimEvent>): void {
    this.first.onEnemySpawn(event);
    this.second.onEnemySpawn(event);
  }
  onEnemyDeath(event: Readonly<SimEvent>): void {
    this.first.onEnemyDeath(event);
    this.second.onEnemyDeath(event);
  }
  onEnemyHit(event: Readonly<SimEvent>): void {
    this.first.onEnemyHit(event);
    this.second.onEnemyHit(event);
  }
  onChestOpened(event: Readonly<SimEvent>): void {
    this.first.onChestOpened(event);
    this.second.onChestOpened(event);
  }
  onBossSpawned(event: Readonly<SimEvent>): void {
    this.first.onBossSpawned(event);
    this.second.onBossSpawned(event);
  }
  onLevelUp(event: Readonly<SimEvent>): void {
    this.first.onLevelUp(event);
    this.second.onLevelUp(event);
  }
}

/**
 * Dreht einen SimEventRing in einen GameRenderer. Eine Instanz je
 * Renderer- Paarung; `drain` je Frame (Run.update, nach den Sim-Schritten).
 */
export class SimEventAdapter implements SimEventHandler {
  constructor(private readonly renderer: GameRenderer) {}

  /** Ring komplett abarbeiten und leeren. */
  drain(ring: SimEventRing): void {
    ring.drain(this);
  }

  /** Ring-Vertrag: ein Ereignis = genau ein Renderer-Aufruf (switch, kein Allok). */
  onSimEvent(event: Readonly<SimEvent>): void {
    switch (event.kind) {
      case SIM_EVENT.SPAWN: this.renderer.onEnemySpawn(event); break;
      case SIM_EVENT.DEATH: this.renderer.onEnemyDeath(event); break;
      case SIM_EVENT.HIT: this.renderer.onEnemyHit(event); break;
      case SIM_EVENT.CHEST: this.renderer.onChestOpened(event); break;
      case SIM_EVENT.BOSS: this.renderer.onBossSpawned(event); break;
      case SIM_EVENT.LEVEL_UP: this.renderer.onLevelUp(event); break;
    }
  }
}

/**
 * Produktiver GameRenderer der S2 (Tick-/Zählerbuchhaltung, kein Gameplay-
 * Einfluss): zählt Ereignisse je Art, merkt letzten Tick. Dient als
 * Determinismus-Beleg (K5: gleicher Seed → bitgleiche Ereignisstatistik) und
 * als Konsum-Nachweis, bis S3–S5 das Feedback auf Renderer-Konsum migrieren.
 */
export class SimEventTelemetry implements GameRenderer {
  /** Ereignisse je Art, indiziert nach SIM_EVENT (feste Länge 6). */
  readonly counts: number[] = [0, 0, 0, 0, 0, 0];
  /** Tick des zuletzt gesehenen Ereignisses (-1 = noch keins). */
  lastTick = -1;
  /** Ereignisse insgesamt. */
  total = 0;

  reset(): void {
    this.counts.fill(0);
    this.lastTick = -1;
    this.total = 0;
  }

  private count(event: Readonly<SimEvent>): void {
    this.counts[event.kind]++;
    this.lastTick = event.tick;
    this.total++;
  }

  onEnemySpawn(event: Readonly<SimEvent>): void { this.count(event); }
  onEnemyDeath(event: Readonly<SimEvent>): void { this.count(event); }
  onEnemyHit(event: Readonly<SimEvent>): void { this.count(event); }
  onChestOpened(event: Readonly<SimEvent>): void { this.count(event); }
  onBossSpawned(event: Readonly<SimEvent>): void { this.count(event); }
  onLevelUp(event: Readonly<SimEvent>): void { this.count(event); }
}
