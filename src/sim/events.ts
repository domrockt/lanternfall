/**
 * M11-S2 (Karte m11-split-events K1, Plan v2.md #3): Sim→Render-Ereignisse als
 * Ringpuffer.
 *
 * Die Simulation meldet diskrete Ereignisse (Spawn, Tod, Treffer, Truhe,
 * Bossauftritt, Level-Up) als TICK-STEMPELTE Einträge in einen fest
 * vorallokierten Ring. Der Renderer konsumiert je Frame (Konsum statt
 * Polling, S2-Adapter in src/scenes) — die Sim sammelt nur, sie kennt keinen
 * Render-Typ (Import-Guard: src/sim importiert nie phaser/three).
 *
 * Fester Takt: Ereignisse tragen den Tick des festen Simulationsschritts, in
 * dem sie entstehen — NICHT die Wanduhr. Der v2-Vertragstakt ist 60 Hz und
 * kommt aus EINER Quelle: `SIM_TICK_HZ` aus `src/sim/clock.ts` (Lane
 * m11-sim-view-bind K2 — `SIM_EVENTS_TICK_HZ` ist jetzt eine Weiterleitung,
 * keine Werte-Kopie mehr). Der Live-Codepfad tickt weiter mit dem v1-Raster
 * (SIM_MAX_STEP = 1/20, Run.ts) — das Umbauen des Ticks wäre eine
 * Verhaltensänderung gegen das Determinismus-Tor und passiert erst mit der
 * System-Migration (S3–S5). Der Ring selbst ist tickraten-agnostisch: er
 * nummeriert nur.
 *
 * Keine Allokation im Hot Path (Android-Regel): alle Slots werden im
 * Konstruktor angelegt; `push*` schreibt in vorhandene Slot-Objekte,
 * `drain` iteriert ohne Hilfsarray. Überlauf überschreibt die ältesten
 * Einträge (Ring) und zählt `dropped` — der Renderer verliert nie die
 * aktuelleste Sicht, aber ein Überlauf ist ein Messsignal, kein Stillstand.
 *
 * DRAIN-VERTRAG (Lane m11-sim-events-harden K1): `drain(handler)` fixiert die
 * Schleifengrenze als Snapshot (`const n = this.size`) — ein Handler, der
 * während des Drains in denselben Ring pusht, verlängert die Iteration NICHT.
 * Weil ein solcher Push zugleich die noch nicht gedrehten Slots überschreiben
 * würde (die Schreibposition liegt vor dem Drain-Cursor), ist Pushen während
 * des Drains VERBOTEN; `drain` erkennt den Verstoß (über `pushed`) und wirft
 * einen `RangeError`, statt stillschenkig korrupte Daten zu liefern. Der
 * produktive Adapter (src/scenes/sim-event-adapter.ts) und die SimView
 * (src/sim/view.ts) pushen nie — das ist durch
 * tests/sim-events.test.ts abgesichert (Ring-`pushed` bleibt über den
 * Adapter-Drain konstant; der Vertragswächter selbst schlägt bei jedem Push
 * während des Drains an).
 */

import { SIM_TICK_HZ } from "./clock";

/**
 * Vertragstakt der Tick-Stempel — EINE Quelle (Lane m11-sim-view-bind K2):
 * Weiterleitung von `SIM_TICK_HZ` aus src/sim/clock.ts statt Werte-Duplikat.
 * Der Export bleibt hier bestehen, weil tests/sim-events.test.ts und Adapter
 * den Ereignis-Vertrag an dieser Stelle lesen; der Live-Takt ändert sich
 * dadurch NICHT (60-Hz-Umstellung = Migrations-Tor S3–S5).
 */
export const SIM_EVENTS_TICK_HZ = SIM_TICK_HZ;

/** Ereignisarten (numerisch stabil — Vertragswerte, nicht umsortieren). */
export const SIM_EVENT = {
  /** Gegner gespawnt (`index` = Pool-Slot, `aux` = 1 bei Elite, sonst 0). */
  SPAWN: 0,
  /** Gegner gestorben (`index` = Pool-Slot, `aux` = 1 bei Elite, sonst 0). */
  DEATH: 1,
  /** Gegner getroffen, nicht gestorben (`aux` = Schaden). */
  HIT: 2,
  /** Truhe geöffnet (`index` = -1, Position = Truhen-Mitte). */
  CHEST: 3,
  /** Boss gespawnt (`index` = Boss-Index 0..5). */
  BOSS: 4,
  /** Level-Up erreicht (`aux` = neues Level). */
  LEVEL_UP: 5,
} as const;

/** Diskreter Sim-Ereignistyp (Wertebereich von `SIM_EVENT`). */
export type SimEventKind = (typeof SIM_EVENT)[keyof typeof SIM_EVENT];

/**
 * Numerisch stabile Waffen-Kennung im Sim-Event (Vertragswerte — nicht
 * umsortieren). Die Sim reicht sie 1:1 an den Renderer; `simWeaponIdOf` bildet
 * die v1-String-IDs (`src/data/types.ts` WEAPON_IDS/EVOLUTION_WEAPON_IDS)
 * darauf ab. Seit Lane m11-render3d-hit-evo-atlas haben auch die
 * Evolutionswaffen eigene Kennungen (7–10) und Einschlag-Tiles. Werte
 * außerhalb dieser Tabelle (`thunder_seal`, `soul_beacon`, leer) → NONE:
 * der Renderer fällt dann bitgleich auf das neutrale Default-Tile zurück.
 *
 * Bewusst KEINE Ableitung aus `WEAPON_IDS` per Index: eine Umsortierung der
 * Datentabelle darf den Ereignis-Vertrag nicht verschieben.
 */
export const SIM_WEAPON_ID = {
  /** Keine/unbekannte Waffe (Default für alle Nicht-HIT-Events). */
  NONE: -1,
  ember: 1,
  flail: 2,
  frost: 3,
  thorn: 4,
  storm: 5,
  lantern: 6,
  /**
   * Evolutionswaffen (Lane m11-render3d-hit-evo-atlas): eigene Einschlag-Tiles
   * seit dem 8×10-Atlas. Werte 7–10 sind stabil und werden nie neu belegt —
   * Lücken sind erlaubt, Umsortieren nicht.
   */
  phoenix: 7,
  wrath_pendulum: 8,
  eternal_winter: 9,
  thorn_storm: 10,
} as const;

/** String-Waffen-ID (v1) → numerische Kennung; unbekannt/leer → NONE. */
export const SIM_WEAPON_ID_BY_ID: Readonly<Record<string, number>> = {
  ember: SIM_WEAPON_ID.ember,
  flail: SIM_WEAPON_ID.flail,
  frost: SIM_WEAPON_ID.frost,
  thorn: SIM_WEAPON_ID.thorn,
  storm: SIM_WEAPON_ID.storm,
  lantern: SIM_WEAPON_ID.lantern,
  phoenix: SIM_WEAPON_ID.phoenix,
  wrath_pendulum: SIM_WEAPON_ID.wrath_pendulum,
  eternal_winter: SIM_WEAPON_ID.eternal_winter,
  thorn_storm: SIM_WEAPON_ID.thorn_storm,
};

/**
 * v1-Waffen-ID → Kennung für das HIT-Event. Hot-Path-frei von Allokation
 * (Record-Lookup, liefert eine Zahl); unbekannte IDs (z. B. Evolutionswaffen)
 * und leere Werte ergeben `SIM_WEAPON_ID.NONE`.
 */
export function simWeaponIdOf(weaponId: string | null | undefined): number {
  if (!weaponId) return SIM_WEAPON_ID.NONE;
  // NUR eigene Schluessel: ein Record-Lookup laeuft sonst in die Prototype-
  // Kette ("toString"/"__proto__" liefern Funktion/Object statt Zahl).
  if (!Object.prototype.hasOwnProperty.call(SIM_WEAPON_ID_BY_ID, weaponId)) return SIM_WEAPON_ID.NONE;
  return SIM_WEAPON_ID_BY_ID[weaponId];
}

/** Ein Sim-Ereignis (Slot-Objekt — vom Ring wiederverwendet, nie neu angelegt). */
export interface SimEvent {
  /** Art des Ereignisses (SIM_EVENT). */
  kind: SimEventKind;
  /** Tick des festen Simulationsschritts (Vertragstakt: SIM_EVENTS_TICK_HZ). */
  tick: number;
  /** Pool-/Boss-Slot oder -1 ohne Slotbezug. */
  index: number;
  /** Weltposition (v1-Pixel; S1-Einheitenkontrakt, Umrechnung via units.ts). */
  x: number;
  y: number;
  /** Artabhängiges Zusatzfeld (Schaden, Level, Elite-Markierung …). */
  aux: number;
  /**
   * Numerische Waffen-Kennung (SIM_WEAPON_ID) — nur bei HIT gesetzt, sonst
   * `SIM_WEAPON_ID.NONE` (-1). Der Renderer wählt daraus Einschlag-Tile/Tint;
   * unbekannt/fehlend → bitgleich das neutrale Default.
   *
   * OPTIONAL, weil einzelne Fremd-Lanes (`src/render3d/simSource.ts`,
   * `tests/simsource-levelup.test.ts`) SimEvent-Literale ohne das Feld bauen
   * (Claim-Grenze dieser Lane: dort kein Edit). Der Ring befüllt das Feld
   * immer (`SIM_WEAPON_ID.NONE`); fehlt es an einem Literal, lesen Renderer
   * es als NONE — gleiches Verhalten wie -1.
   */
  weaponId?: number;
}

/** Allokationsfreier Ereignisempfänger (Objekt-Methode statt Closure). */
export interface SimEventHandler {
  onSimEvent(event: Readonly<SimEvent>): void;
}

/** Standardkapazität: Spitzen im Chaos-Endgame (Treffer-Events je Tick). */
export const DEFAULT_SIM_EVENT_CAPACITY = 512;

/**
 * Fester Ringpuffer für Sim→Render-Ereignisse. Alle Slot-Objekte existieren
 * ab Konstruktion — `push*`/`drain` allokieren nichts.
 */
export class SimEventRing {
  readonly capacity: number;
  private readonly slots: SimEvent[];
  /** Index des ältesten unbehandelten Eintrags. */
  private oldest = 0;
  private size = 0;
  private droppedCount = 0;
  private totalPushed = 0;

  constructor(capacity: number = DEFAULT_SIM_EVENT_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`SimEventRing: ungueltige Kapazitaet ${capacity}`);
    }
    this.capacity = capacity;
    this.slots = new Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.slots[i] = {
        kind: SIM_EVENT.SPAWN, tick: 0, index: -1, x: 0, y: 0, aux: 0,
        weaponId: SIM_WEAPON_ID.NONE,
      };
    }
  }

  /** Anzahl unbehandelter Ereignisse im Ring. */
  get count(): number {
    return this.size;
  }

  /**
   * Ereignisse, die durch Überlauf überschrieben wurden — seit Konstruktion;
   * `reset()` setzt diesen Zähler NICHT zurück (Zähler-Semantik, siehe dort).
   */
  get dropped(): number {
    return this.droppedCount;
  }

  /**
   * Ereignisse insgesamt — Telemetrie/Determinismus; seit Konstruktion,
   * `reset()` setzt diesen Zähler NICHT zurück (Zähler-Semantik, siehe dort).
   */
  get pushed(): number {
    return this.totalPushed;
  }

  /** Ältestes unbehandeltes Ereignis (`i`-tes ab dem ältesten). */
  peek(i: number): Readonly<SimEvent> {
    if (i < 0 || i >= this.size) throw new RangeError(`SimEventRing.peek: ${i} außerhalb 0..${this.size - 1}`);
    return this.slots[(this.oldest + i) % this.capacity];
  }

  /**
   * Alle Felder des ältesten Eintrags überschreiben (Kern der push*-Familie).
   * `weaponId` bleibt für alle Nicht-HIT-Events `SIM_WEAPON_ID.NONE` — die
   * anderen push*-Methoden übergeben ihn nicht (Default).
   */
  private write(
    kind: SimEventKind, tick: number, index: number, x: number, y: number, aux: number,
    weaponId: number = SIM_WEAPON_ID.NONE,
  ): void {
    let w: number;
    if (this.size === this.capacity) {
      // Voll: der älteste Eintrag weicht (Ring), Zähler hoch.
      w = this.oldest;
      this.oldest = (this.oldest + 1) % this.capacity;
      this.droppedCount++;
    } else {
      w = (this.oldest + this.size) % this.capacity;
      this.size++;
    }
    const slot = this.slots[w];
    slot.kind = kind;
    slot.tick = tick;
    slot.index = index;
    slot.x = x;
    slot.y = y;
    slot.aux = aux;
    slot.weaponId = weaponId;
    this.totalPushed++;
  }

  /** Gegner gespawnt (`elite` → aux 1, sonst 0). */
  pushSpawn(tick: number, index: number, x: number, y: number, elite = false): void {
    this.write(SIM_EVENT.SPAWN, tick, index, x, y, elite ? 1 : 0);
  }

  /**
   * Gegner gestorben. Optionales Elite-Kennzeichen (Lane m11-render3d-elite-
   * death-aux K2): `elite` → aux = 1, sonst aux = 0. Rückwärtskompatibel —
   * alle bestehenden Aufrufer (ohne Argument) erzeugen bitgleich dieselben
   * Events wie vorher (aux = 0); serialisierte Events ändern sich nur für
   * Elite-Tode. Keine Interpretation auf Renderer-Seite: das Bit wird 1:1
   * durchgereicht (Konsum folgt in eigener Karte, z. B. Elite-Bonus-Pickups).
   */
  pushDeath(tick: number, index: number, x: number, y: number, elite = false): void {
    this.write(SIM_EVENT.DEATH, tick, index, x, y, elite ? 1 : 0);
  }

  /**
   * Gegner getroffen (nicht gestorben), `damage` in v1-HP-Einheiten.
   * `weaponId` = numerische Waffen-Kennung (SIM_WEAPON_ID, Lane
   * m11-render3d-hit-waffen-id); ohne Argument `SIM_WEAPON_ID.NONE` — dann
   * rendert der HIT-Zweig bitgleich das neutrale Default-Tile.
   */
  pushHit(
    tick: number, index: number, x: number, y: number, damage: number,
    weaponId: number = SIM_WEAPON_ID.NONE,
  ): void {
    this.write(SIM_EVENT.HIT, tick, index, x, y, damage, weaponId);
  }

  /** Truhe geöffnet. */
  pushChest(tick: number, x: number, y: number): void {
    this.write(SIM_EVENT.CHEST, tick, -1, x, y, 0);
  }

  /** Boss gespawnt (`bossIndex` 0..5). */
  pushBoss(tick: number, bossIndex: number, x: number, y: number): void {
    this.write(SIM_EVENT.BOSS, tick, bossIndex, x, y, 0);
  }

  /** Level-Up erreicht (`level` = neues Level). */
  pushLevelUp(tick: number, level: number): void {
    this.write(SIM_EVENT.LEVEL_UP, tick, -1, 0, 0, level);
  }

  /**
   * Dreht den Ring im oldest→newest-Vertrag an den Empfänger und leert ihn.
   * Der Empfänger darf die Slot-Objekte NUR innerhalb des Aufrufs behalten —
   * der nächste `push*` überschreibt sie.
   *
   * Drain-Vertrag (K1): die Schleifengrenze ist ein Snapshot (`n = size`), und
   * `handler` darf während dieses Aufrufs NICHT in denselben Ring pushen —
   * ein Verstoß (erkennbar an `pushed`) lässt `drain` einen `RangeError`
   * werfen, nachdem der Ring geleert wurde. Der Adapter pusht nie (Test).
   */
  drain(handler: SimEventHandler): void {
    const n = this.size;
    const pushedBefore = this.totalPushed;
    for (let i = 0; i < n; i++) {
      handler.onSimEvent(this.slots[(this.oldest + i) % this.capacity]);
    }
    this.size = 0;
    if (this.totalPushed !== pushedBefore) {
      throw new RangeError("SimEventRing.drain: push während des Drains ist verboten (Vertrag)");
    }
  }

  /**
   * Alle unbehandelten Ereignisse verwerfen (Szenen-Reset, Pause-Ende).
   *
   * Zähler-Semantik (K2): `count` wird geleert, `dropped`/`pushed` bleiben
   * stehen — sie zählen die LEBENSDAUER des Ring-Objekts ("seit Konstruktion")
   * und sind damit ein kumulatives Laufzeit-/Überlauf-Signal, kein Run-Zähler.
   * Pro-Run-Buchhaltung gehört dem Consumer: `SimEventTelemetry.reset()`
   * (src/scenes/sim-event-adapter.ts) setzt Zähler/letzten Tick je Run zurück.
   */
  reset(): void {
    this.size = 0;
    this.oldest = 0;
  }
}
