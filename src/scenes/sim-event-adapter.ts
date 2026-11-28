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
 * **Stand S2 (bewusst minimal, kein Verhaltens-/Balance-Change):** Der
 * bestehende Feedback-Pfad (Audio/FX/scene.events in Run.ts) bleibt UNANGETASTET
 * — ihn auf den Ring umzuziehen würde Feedback-Zeitpunkte verschieben und das
 * Determinismus-/Golden-Frame-Tor dieser Lane riskieren. Der produktive
 * `GameRenderer` ist zunächst `SimEventTelemetry` (Tick-/Zählerbuchhaltung,
 * Determinismus-Beleg K5); die Migration des Feedbacks auf Renderer-Konsum
 * passiert in S3–S5, wenn die gemischten Systeme in src/sim ziehen und dort
 * NICHT MEHR scene.events erreichen können — dann ist der Ring der einzige
 * Weg (Konsum statt Polling, Plan v2.md #3).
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
