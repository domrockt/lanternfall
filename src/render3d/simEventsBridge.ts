/**
 * M11-S2 (Lane m11-render3d-sim-events-bridge, K1/K2): Produzenten-Seite des
 * S2-Ereignisvertrags für den 3D-Entry.
 *
 * PROBLEM: Im 3D-Entry ist die Sim-Quelle die SoA-Sicht (SimBindSource-Pfad,
 * src/render3d/simSource.ts) — sie produziert heute KEINE SimEvents, die
 * Effekt-Ebene (Paar-Job m11-render3d-fx-layer) hätte also nichts zu
 * konsumieren. Diese Brücke leitet die Ereignisse TICK-GENAU aus dem
 * Tick-zu-Tick-Vergleich der EnemySoA-Felder ab und schreibt sie in einen
 * SimEventRing (Vertrag: src/sim/events.ts, Takt `SIM_EVENTS_TICK_HZ`).
 *
 * DETEKTOR (K1): je Tick wird jeder Slot als „aktiv“ gelesen
 * (`i < count` UND `flags[i] & ENEMY_FLAGS.alive`) und gegen den Stand des
 * VORHERIGEN Ticks verglichen:
 * - inaktiv → aktiv  = SPAWN (aux = 1 bei Elite-Flag `ENEMY_FLAGS.elite`,
 *   sonst 0; Position = aktuelle SoA-Position des Slots),
 * - aktiv → inaktiv  = DEATH (Position = letzte aktive Position des Slots —
 *   die SoA-Position eines toten Slots ist Stale-Daten, wir verwenden den
 *   letzten Snapshot, nicht den aktuellen Stand; aux = 1 bei Elite, sonst 0 —
 *   Passthrough des Elite-Snapshots, Lane m11-render3d-elite-death-aux K3,
 *   keine Interpretation, Konsum folgt in eigener Karte).
 * Der ERSTE `observeTick`-Aufruf nach Konstruktion (oder `markBaseline`)
 * etabliert nur die Baseline und emittiert NICHT — der Bestand zum Bind-Zeit-
 * punkt ist keine Spawn-Unterhaltung (Anschluss an laufende Sim).
 *
 * SLOT-STABILITÄT (Vertragsannahme, dokumentiert): EnemySoA ist ein Pool mit
 * stabilen Slot-Indizes (Slots wandern nicht — die Sim-Bind-Quelle entfernt
 * keine Entitäten aus der Liste, tote Slots bleiben inaktiv). Ein Sim-Kern,
 * der Slots swap-removet, würde die Delta-Semantik brechen; das ist kein
 * Regressionsszenario des aktuellen S1-Kerns.
 *
 * KEINE ALLOKATION IM HOT PATH (Android-Regel): der Detektor hält
 * Vorallokationen (Uint8Array/Float64Array je Kapazität), `observeTick`
 * liest/schreibt nur; Ereignisse gehen über die allokationsfreien
 * `pushSpawn`/`pushDeath`-Slots des Rings. Pushen passiert NUR in
 * `observeTick` — nie während `drain` (Vertrag events.ts: der Consumer
 * drainiert nach dem Tick, die Brücke ist im Drain still).
 *
 * RING-ACCOUNTING (K2): Kapazität/Überlauf zählt `dropped` im Ring
 * (Messsignal, kein Stillstand — der Consumer verliert nie die aktuellste
 * Sicht). Tick-Stempel ist der übergebene SIM-TICK (`tickNow()` der Quelle),
 * NIEMALS die Wanduhr. Die Brücke legt `dropped`/`pushed`/`lastTick` und die
 * Emit-Zähler je Art als Messgrößen offen (Probe/Telemetrie).
 *
 * HIT-ANSCHLUSS (Lane m11-render3d-hit-live-bind K2): Der Delta-Detektor kann
 * Treffer NICHT sehen (er liest nur alive/Position — Schaden und Waffe kennt er
 * nicht). Die Bind-Quelle (`simSource.ts`) kennt beides am Treffer-Ort und
 * meldet jeden überlebten Treffer an ihre HIT-Sinks; diese Brücke meldet sich
 * beim Bau an (`hitProducer` auf der SoA-Sicht, siehe `SimHitProducer`) und
 * übersetzt den Sink-Aufruf 1:1 in `ring.pushHit(...)` — derselbe Ring, den der
 * Consumer (`FxLayer.update`) je Frame drainiert. Damit erreicht der echte
 * SimKampf des `?sim=bind`-Entry den Tile-/Tint-Pfad aus fx.ts.
 *
 * Der Push passiert im Sim-Schritt (`stepTick` → `stepCombat`), der immer VOR
 * dem Drain des Frames liegt (main.ts: advance → observeTick → fx.update) —
 * der Ring-Vertrag „kein Push während des Drains" bleibt eingehalten.
 * Tödliche Treffer erzeugen KEIN HIT (v1-Semantik: `Run.ts:350-351` pusht bei
 * `killed` DEATH statt HIT) — der DEATH kommt wie bisher aus dem Delta-Detektor,
 * also keine Doppel-Emission.
 *
 * IMPORT-GUARD: diese Datei importiert nie phaser/three (nur src/sim/**),
 * wie src/render3d/simSource.ts (Test: tests/render3d-sim-events-bridge.test.ts).
 */

import { ENEMY_FLAGS } from "../sim/state";
import type { EnemyCoreArrays } from "../sim/view";
import {
  DEFAULT_SIM_EVENT_CAPACITY,
  SimEventRing,
  type SimEventHandler,
} from "../sim/events";

/**
 * Empfänger eines SimKampf-Treffers (Lane m11-render3d-hit-live-bind K2).
 * `weaponId` ist die numerische Kennung aus `src/sim/events.ts`
 * (`simWeaponIdOf`), `index` der stabile Enemy-Slot (uid), `damage` in
 * v1-HP-Einheiten. Aufruf erfolgt im Sim-Schritt — Implementierungen dürfen
 * nicht allokieren und nicht drainieren.
 */
export interface SimHitSink {
  onSimHit(tick: number, index: number, x: number, y: number, damage: number, weaponId: number): void;
}

/**
 * Produzenten-Seite des HIT-Anschlusses: die Bind-Quelle (`simSource.ts`)
 * bietet diese beiden Methoden an. Angemeldete Sinks bekommen JEDEN
 * überlebten Treffer genau einmal (keine Doppel-Emission, kein Treffer ohne
 * Sink-Aufruf).
 */
export interface SimHitProducer {
  addHitSink(sink: SimHitSink): boolean;
  removeHitSink(sink: SimHitSink): boolean;
}

/**
 * Strukturelle Träger-Form der SoA-Sicht: `SimBindSource` hängt ihren
 * HIT-Produzenten als eigene Eigenschaft an `simView.enemies` (das Objekt, das
 * `main.ts` der Brücke übergibt). So findet die Brücke den Produzenten OHNE
 * Verdrahtungs-Zeile in main.ts (Claim-Grenze dieser Lane). Fehlt die
 * Eigenschaft (reine Test-SoA, Fremdquelle), bleibt der HIT-Pfad aus.
 */
export type HitProducerCarrier = { hitProducer?: SimHitProducer | null };

/**
 * Ereignisbrücke: Delta-Detektor über die SoA-Sicht → SimEventRing.
 *
 * Verbrauch (Paar-Job fx-layer): je Tick `observeTick(quelle.tickNow())`
 * NACH dem Sim-Schritt, danach `ring.drain(handler)` (oder `drain`).
 */
export class SimEventsBridge implements SimHitSink {
  /** Drain-fertiger Ereignisring (Vertrag src/sim/events.ts). */
  readonly ring: SimEventRing;

  private readonly enemies: EnemyCoreArrays;
  /** Aktiv-Markierung des Vorticks je Slot (0/1, Vorallokation). */
  private readonly prevActive: Uint8Array;
  /** Letzte aktive Position je Slot (Todes-Position, Vorallokation). */
  private readonly prevX: Float64Array;
  private readonly prevY: Float64Array;
  /** Elite-Markierung je Slot (Snapshot, Vorallokation — Lane
   *  m11-render3d-elite-death-aux K3): wird bei SPAWN/solange aktiv aus dem
   *  SoA-Flag gelesen und beim DEATH-Delta 1:1 als aux durchgereicht — der
   *  Passthrough hängt NICHT vom Stale-Flag-Stand des toten Slots ab. */
  private readonly prevElite: Uint8Array;
  /** Baseline etabliert? Erster Tick emittiert nicht (siehe Header). */
  private baselineDone = false;
  /** Messgrößen (K2): letzter gesehener SIM-Tick (keine Wanduhr). */
  lastTick = -1;
  /** Emit-Zähler je Art (Telemetrie — seit Brücken-Konstruktion). */
  spawnsEmitted = 0;
  deathsEmitted = 0;
  /** HIT-Emit-Zähler (Lane m11-render3d-hit-live-bind, Telemetrie). */
  hitsEmitted = 0;
  /** Am HIT-Produzenten der Quelle angemeldet? (Anschluss-Status, Probe). */
  hitAttached = false;

  constructor(enemies: EnemyCoreArrays, ring: SimEventRing = new SimEventRing(DEFAULT_SIM_EVENT_CAPACITY)) {
    this.enemies = enemies;
    this.ring = ring;
    const cap = enemies.capacity;
    this.prevActive = new Uint8Array(cap);
    this.prevX = new Float64Array(cap);
    this.prevY = new Float64Array(cap);
    this.prevElite = new Uint8Array(cap);
    // HIT-Anschluss (K2): meldet sich beim Produzenten der Quelle an, falls die
    // SoA-Sicht einen trägt (Bind-Quelle). Reine Test-/Fremd-SoA: kein Effekt.
    const producer = (enemies as EnemyCoreArrays & HitProducerCarrier).hitProducer;
    if (producer && typeof producer.addHitSink === "function") {
      this.hitAttached = producer.addHitSink(this);
    }
  }

  /**
   * SimKampf-Treffer (Sink-Vertrag): EIN überlebter Treffer → EIN HIT-Ereignis
   * im Ring, tick-genau gestempelt (SIM-Tick aus der Quelle, keine Wanduhr).
   * Wird im Sim-Schritt aufgerufen (vor dem Drain des Frames) — kein Push
   * während des Drains, keine Allokation (Ring-Slot wird überschrieben).
   */
  onSimHit(tick: number, index: number, x: number, y: number, damage: number, weaponId: number): void {
    this.ring.pushHit(tick, index, x, y, damage, weaponId);
    this.hitsEmitted++;
  }

  /** HIT-Anschluss lösen (Szenen-Reset/Tests; ohne Anschluss ein No-op). */
  detachHitSink(): void {
    if (!this.hitAttached) return;
    const producer = (this.enemies as EnemyCoreArrays & HitProducerCarrier).hitProducer;
    producer?.removeHitSink(this);
    this.hitAttached = false;
  }

  /** Überlaufzähler des Rings (Messsignal, seit Ring-Konstruktion). */
  get dropped(): number {
    return this.ring.dropped;
  }

  /** Gesamtzahl gepushter Ereignisse (seit Ring-Konstruktion, Telemetrie). */
  get pushed(): number {
    return this.ring.pushed;
  }

  /**
   * Setzt den aktuellen SoA-Stand als Baseline OHNE Emit (Szenen-Reset /
   * Anschluss an eine bereits laufende Sim: Bestand ist kein Spawn).
   * Allokationsfrei (in-place).
   */
  markBaseline(): void {
    this.snapshot();
    this.baselineDone = true;
  }

  /**
   * Ein Sim-Tick: Delta gegen den Vortick ermitteln und Ereignisse in den
   * Ring pushen (drain-fertig bis zum nächsten `drain`).
   *
   * Der erste Aufruf etabliert nur die Baseline (kein Emit). Rückgabe:
   * Anzahl in DIESEM Tick gepushter Ereignisse (0 beim Baseline-Tick).
   * Allokationsfrei; Push NUR hier, nie während `drain` (Vertrag).
   */
  observeTick(tick: number): number {
    if (!this.baselineDone) {
      this.snapshot();
      this.baselineDone = true;
      this.lastTick = tick;
      return 0;
    }
    const e = this.enemies;
    const cap = e.capacity;
    const count = e.count < cap ? e.count : cap;
    const flags = e.flags;
    const x = e.x;
    const y = e.y;
    const prev = this.prevActive;
    const prevX = this.prevX;
    const prevY = this.prevY;
    const prevElite = this.prevElite;
    const ring = this.ring;
    let pushed = 0;
    for (let i = 0; i < cap; i++) {
      const active = i < count && (flags[i] & ENEMY_FLAGS.alive) !== 0;
      const was = prev[i] === 1;
      const elite = (flags[i] & ENEMY_FLAGS.elite) !== 0;
      if (active && !was) {
        // SPAWN: neuer aktiver Slot, aux = Elite-Markierung (Vertrag events.ts).
        ring.pushSpawn(tick, i, x[i], y[i], elite);
        prevElite[i] = elite ? 1 : 0;
        this.spawnsEmitted++;
        pushed++;
      } else if (!active && was) {
        // DEATH: Position = letzte AKTIVE Position (Snapshot), nicht der
        // möglicherweise bereits geparkte/stale SoA-Stand des toten Slots.
        // aux = Elite-Snapshot (K3-Passthrough, Vertrag events.ts: DEATH aux
        // = 1 bei Elite, sonst 0) — ohne Interpretation.
        ring.pushDeath(tick, i, prevX[i], prevY[i], prevElite[i] === 1);
        this.deathsEmitted++;
        pushed++;
      }
      if (active) {
        prevX[i] = x[i];
        prevY[i] = y[i];
        // Elite ist lebenslang stabil; trotzdem je Tick nachziehen, falls
        // eine Sim-Quelle das Flag erst nach dem Spawn setzt (gleiche
        // Snapshot-Technik wie prevX/prevY).
        prevElite[i] = elite ? 1 : 0;
      }
      prev[i] = active ? 1 : 0;
    }
    this.lastTick = tick;
    return pushed;
  }

  /**
   * Bequemlichkeit: Ring an den Empfänger drehen (oldest→newest, Vertrag
   * events.ts). Die Brücke pusht während dieses Aufrufs nicht.
   */
  drain(handler: SimEventHandler): void {
    this.ring.drain(handler);
  }

  /** SoA-Stand als neue Vortick-Referenz nehmen (ohne Emit). */
  private snapshot(): void {
    const e = this.enemies;
    const cap = e.capacity;
    const count = e.count < cap ? e.count : cap;
    const flags = e.flags;
    for (let i = 0; i < cap; i++) {
      const active = i < count && (flags[i] & ENEMY_FLAGS.alive) !== 0;
      this.prevActive[i] = active ? 1 : 0;
      if (active) {
        this.prevX[i] = e.x[i];
        this.prevY[i] = e.y[i];
        this.prevElite[i] = (flags[i] & ENEMY_FLAGS.elite) !== 0 ? 1 : 0;
      }
    }
  }
}
