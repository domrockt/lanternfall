/**
 * M11-S2 (Karte m11-split-events K4, Plan v2.md #3): Verträge der
 * Sim→Render-Ereignis-Pipeline.
 *
 * Drei Blöcke:
 *  1. Ringpuffer-Vertrag (src/sim/events.ts): FIFO, Tick-Stempel, Überlauf
 *     überschreibt älteste, drain leert, Slot-Wiederverwendung (= keine
 *     Allokation im Hot Path).
 *  2. SimView (src/sim/view.ts): Anker-Parität zu simAnchorView
 *     (ProjectilePool.ts, m10-worldview-anchor-pools) + AABB-Sicht.
 *  3. Guards + Adapter-Doppeltest: src/sim/** importiert nie phaser/three und
 *     liest nie camera.worldView (Plan-Regel, V2-HD2D-Leitfaden); derselbe
 *     Event-Strom erzeugt gegen zwei Mock-Renderer IDENTISCHE Aufruffolgen —
 *     der Strom hängt nicht am Renderer (Tor „Adapter testet gegen beide
 *     Renderer-Interfaces“).
 */
import { describe, expect, it, vi } from "vitest";
import { findSimRenderViolations } from "./sim-render-guard.test";

import {
  DEFAULT_SIM_EVENT_CAPACITY,
  SIM_EVENTS_TICK_HZ,
  SIM_EVENT,
  SIM_WEAPON_ID,
  SIM_WEAPON_ID_BY_ID,
  SimEventRing,
  simWeaponIdOf,
  type SimEvent,
} from "../src/sim/events";
import { simAnchorView, SimView, type EnemyCoreArrays } from "../src/sim/view";
import { GameRenderer, SimEventAdapter, SimEventTelemetry } from "../src/scenes/sim-event-adapter";

// Phaser/atlas werden gestubbt (Anker-Parität lädt ProjectilePool — Unit-Test
// ohne Fenster, gleiche Konvention wie tests/worldview-anchor.test.ts).
vi.mock("phaser", () => ({
  default: { BlendModes: { NORMAL: 0, ADD: 1 }, Math: { Clamp: (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)) } },
}));
vi.mock("../src/gfx/atlas", () => ({
  makeImage: () => ({}),
  applyTexture: () => undefined,
}));

// ── 1. Ringpuffer-Vertrag ────────────────────────────────────────────────────

describe("SimEventRing: Vertrag", () => {
  it("Vertragstakt ist 60 Hz (S1: SIM_TICK_HZ)", () => {
    expect(SIM_EVENTS_TICK_HZ).toBe(60);
  });

  it("push*/drain: FIFO, Tick-Stempel und Nutzdaten bleiben exakt", () => {
    const ring = new SimEventRing(8);
    ring.pushSpawn(5, 11, 100, 200, true);
    ring.pushHit(6, 11, 101, 201, 3.5);
    ring.pushDeath(7, 11, 102, 202);
    ring.pushChest(8, 300, 400);
    ring.pushBoss(9, 2, 500, 600);
    ring.pushLevelUp(10, 4);

    const seen: SimEvent[] = [];
    ring.drain({ onSimEvent: (e) => seen.push({ ...e }) });
    expect(seen.map((e) => e.kind)).toEqual([
      SIM_EVENT.SPAWN, SIM_EVENT.HIT, SIM_EVENT.DEATH,
      SIM_EVENT.CHEST, SIM_EVENT.BOSS, SIM_EVENT.LEVEL_UP,
    ]);
    expect(seen.map((e) => e.tick)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(seen[0]).toMatchObject({ index: 11, x: 100, y: 200, aux: 1 });
    expect(seen[1]).toMatchObject({ index: 11, x: 101, y: 201, aux: 3.5 });
    expect(seen[3]).toMatchObject({ index: -1, x: 300, y: 400 });
    expect(seen[4]).toMatchObject({ index: 2, x: 500, y: 600 });
    expect(seen[5]).toMatchObject({ index: -1, aux: 4 });
    expect(ring.count).toBe(0);
    expect(ring.pushed).toBe(6);
    expect(ring.dropped).toBe(0);
  });

  it("drain leert; danach beginnt der Ring wieder vorn", () => {
    const ring = new SimEventRing(4);
    ring.pushLevelUp(1, 2);
    ring.drain({ onSimEvent: () => undefined });
    ring.pushSpawn(2, 3, 4, 5);
    const out: SimEvent[] = [];
    ring.drain({ onSimEvent: (e) => out.push({ ...e }) });
    // Vertragserweiterung Lane m11-render3d-hit-waffen-id: Altfelder bleiben
    // bitgleich (Erhalt-Pin), die Waffen-Kennung wird separat gepinnt (Feld ist
    // am Ring-Event immer gesetzt). Portiert aus review-fix-post-merge.patch
    // (Lane m11-render3d-fx-nearest, K2).
    const { weaponId, ...legacy } = out[0];
    expect(legacy).toEqual({ kind: SIM_EVENT.SPAWN, tick: 2, index: 3, x: 4, y: 5, aux: 0 });
    expect(weaponId).toBe(SIM_WEAPON_ID.NONE);
    expect(ring.pushed).toBe(2);
  });

  it("Überlauf überschreibt die ÄLTESTEN und zählt dropped", () => {
    const ring = new SimEventRing(3);
    for (let tick = 0; tick < 5; tick++) ring.pushLevelUp(tick, tick + 1);
    expect(ring.count).toBe(3);
    expect(ring.dropped).toBe(2);
    const ticks: number[] = [];
    ring.drain({ onSimEvent: (e) => ticks.push(e.tick) });
    // Die zwei ältesten (Tick 0, 1) sind gewichen — Rest in Reihenfolge:
    expect(ticks).toEqual([2, 3, 4]);
  });

  it("keine Allokation im Hot Path: Slot-Objekte werden wiederverwendet", () => {
    const ring = new SimEventRing(4);
    const first: unknown[] = [];
    ring.pushSpawn(0, 1, 2, 3);
    ring.pushSpawn(1, 4, 5, 6);
    ring.drain({ onSimEvent: (e) => first.push(e) });
    const second: unknown[] = [];
    ring.pushSpawn(2, 7, 8, 9);
    ring.pushSpawn(3, 10, 11, 12);
    ring.drain({ onSimEvent: (e) => second.push(e) });
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
  });

  it("peek liest oldest-first ohne zu entnehmen", () => {
    const ring = new SimEventRing(4);
    ring.pushLevelUp(9, 1);
    ring.pushLevelUp(10, 2);
    expect(ring.peek(0).tick).toBe(9);
    expect(ring.peek(1).tick).toBe(10);
    expect(ring.count).toBe(2);
    expect(() => ring.peek(2)).toThrow(RangeError);
  });

  it("reset verwirft Unbehandeltes; ungueltige Kapazitaet wirft", () => {
    const ring = new SimEventRing(2);
    ring.pushLevelUp(1, 1);
    ring.reset();
    expect(ring.count).toBe(0);
    const drained: number[] = [];
    ring.drain({ onSimEvent: (e) => drained.push(e.tick) });
    expect(drained).toEqual([]);
    expect(() => new SimEventRing(0)).toThrow(RangeError);
    expect(DEFAULT_SIM_EVENT_CAPACITY).toBeGreaterThan(0);
  });

  it("Drain-Vertrag (K1): push während des Drains wirft RangeError — Snapshot-Bound", () => {
    const ring = new SimEventRing(4);
    ring.pushLevelUp(1, 1);
    ring.pushLevelUp(2, 2);
    const seen: number[] = [];
    expect(() =>
      ring.drain({
        onSimEvent: (e) => {
          seen.push(e.tick);
          ring.pushLevelUp(99, 9); // Verstoß gegen den Drain-Vertrag
        },
      }),
    ).toThrow(RangeError);
    // Snapshot-Bound: das while-drain gepushte Event verlängert das Drehen NICHT.
    expect(seen).toEqual([1, 2]);
    // Ring ist konsistent geleert (der Verstoß wird laut gemeldet, nicht still).
    expect(ring.count).toBe(0);
  });

  it("reset-Semantik (K2): dropped/pushed bleiben 'seit Konstruktion'; pro Run zählt Telemetry.reset()", () => {
    const ring = new SimEventRing(2);
    for (let tick = 0; tick < 4; tick++) ring.pushLevelUp(tick, tick + 1); // 2 dropped
    ring.drain({ onSimEvent: () => undefined });
    ring.reset();
    expect(ring.count).toBe(0); // Unbehandeltes verworfen …
    expect(ring.dropped).toBe(2); // … aber Lebensdauer-Zähler stehen
    expect(ring.pushed).toBe(4);

    // Pro-Run-Buchhaltung gehört dem Consumer (SimEventTelemetry.reset):
    const ringRun = new SimEventRing(2);
    for (let tick = 0; tick < 4; tick++) ringRun.pushLevelUp(tick, tick + 1);
    const tel = new SimEventTelemetry();
    new SimEventAdapter(tel).drain(ringRun); // konsumiert nur die 2 überlebenden
    expect(tel.total).toBe(2);
    expect(tel.lastTick).toBe(3);
    tel.reset(); // Run-Reset: Zähler + letzter Tick weg
    expect(tel.total).toBe(0);
    expect(tel.lastTick).toBe(-1);
    expect(tel.counts[SIM_EVENT.LEVEL_UP]).toBe(0);
    // Der Ring-Zähler ist von der Run-Reset unabhängig (Objekt-Lebensdauer):
    expect(ringRun.dropped).toBe(2);
    expect(ringRun.pushed).toBe(4);
  });
});

// ── 2. SimView (Anker + nur-lesende Sicht) ───────────────────────────────────

describe("SimView: Anker-Parität und Sicht", () => {
  it("simAnchorView ist werteidentisch zum Pool-Muster (ProjectilePool.ts)", async () => {
    const { simAnchorView: poolAnchor } = await import("../src/systems/ProjectilePool");
    for (const [sx, sy, cw, ch] of [
      [0, 0, 640, 360], [100.5, -40.25, 480, 360], [780, 360, 860, 360], [1234.75, 99.5, 320, 240],
    ]) {
      expect(simAnchorView(sx, sy, cw, ch)).toEqual(poolAnchor(sx, sy, cw, ch));
    }
  });

  it("beginFrame setzt Tick/Alpha/Anker allokationsfrei (in-place)", () => {
    const view = new SimView(fakeEnemies());
    const a = view.view;
    view.beginFrame(7, 0.5, 100, 50, 640, 360);
    expect(view.tick).toBe(7);
    expect(view.alpha).toBe(0.5);
    expect(view.view).toBe(a); // gleiches Objekt (kein Neuzweig)
    expect(view.view).toEqual({ x: 100 + 320 - 320, y: 50 + 180 - 180, width: a.width, height: a.height });
  });

  it("enemyVisible: AABB um den Anker, count wird kapazitätsgeprüft", () => {
    const enemies = fakeEnemies();
    const view = new SimView(enemies);
    view.beginFrame(0, 0, 320, 180, 640, 360); // Anker x..x+640 / y..y+360
    expect(view.enemyCount).toBe(3);
    expect(view.enemyVisible(0)).toBe(true); // (400, 300) im 320..960 / 180..540
    expect(view.enemyVisible(1)).toBe(false); // (100, 100) außerhalb
    expect(view.enemyVisible(2, 300)).toBe(true); // (50, 500) mit Margin 300
    expect(view.enemyVisible(3)).toBe(false); // OOB-Slot
    enemies.count = 999; // > capacity
    expect(view.enemyCount).toBe(enemies.capacity);
  });

  function fakeEnemies(): EnemyCoreArrays {
    const cap = 4;
    const e: EnemyCoreArrays = {
      capacity: cap,
      x: new Float64Array([400, 100, 50, 0]),
      y: new Float64Array([300, 100, 500, 0]),
      vx: new Float64Array(4),
      vy: new Float64Array(4),
      hp: new Float64Array(4),
      type: new Int32Array(4),
      frame: new Int32Array(4),
      facing: new Int8Array(4),
      flags: new Uint8Array(4),
      count: 3,
    };
    return e;
  }
});

// ── 2b. Waffen-Kennung im HIT-Event (Lane m11-render3d-hit-waffen-id, K3) ────

describe("SimEvent.weaponId: Ring, Producer, Nicht-HIT-Determinismus, Slot-Vertrag", () => {
  it("(a) Ring-Round-trip: pushHit traegt die Kennung, alle anderen Events NONE", () => {
    const ring = new SimEventRing(8);
    ring.pushHit(1, 5, 10, 20, 7, SIM_WEAPON_ID.frost);
    ring.pushSpawn(2, 6, 30, 40, true);
    ring.pushDeath(3, 6, 30, 40, true);
    ring.pushChest(4, 50, 60);
    ring.pushBoss(5, 2, 70, 80);
    ring.pushLevelUp(6, 9);
    ring.pushHit(7, 5, 10, 20, 7); // ohne Argument → NONE
    const seen: SimEvent[] = [];
    ring.drain({ onSimEvent: (e) => seen.push({ ...e }) });
    expect(seen[0].weaponId).toBe(SIM_WEAPON_ID.frost);
    expect(seen[6].weaponId).toBe(SIM_WEAPON_ID.NONE);
    for (const i of [1, 2, 3, 4, 5]) {
      expect(seen[i].weaponId).toBe(SIM_WEAPON_ID.NONE);
    }
  });

  it("(a2) simWeaponIdOf: Basis + Evo stabil, thunder_seal/soul_beacon/leer/unbekannt → NONE", () => {
    expect(SIM_WEAPON_ID_BY_ID).toEqual({
      ember: 1, flail: 2, frost: 3, thorn: 4, storm: 5, lantern: 6,
      phoenix: 7, wrath_pendulum: 8, eternal_winter: 9, thorn_storm: 10,
    });
    for (const [name, id] of Object.entries(SIM_WEAPON_ID_BY_ID)) {
      expect(simWeaponIdOf(name)).toBe(id);
    }
    // Noch ohne eigenes Einschlag-Tile (offener Punkt der Evo-Atlas-Lane):
    expect(simWeaponIdOf("thunder_seal")).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf("soul_beacon")).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf("gibts-nicht")).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf("")).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf(null)).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf(undefined)).toBe(SIM_WEAPON_ID.NONE);
    // Prototype-Kette (reviewer-Befund, portiert in Lane m11-render3d-fx-nearest
    // K2): "toString"/"__proto__"/"constructor" sind KEINE Waffen — ein
    // Record-Lookup ohne hasOwnProperty liefert sonst Funktion/Object.
    expect(simWeaponIdOf("toString")).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf("__proto__")).toBe(SIM_WEAPON_ID.NONE);
    expect(simWeaponIdOf("constructor")).toBe(SIM_WEAPON_ID.NONE);
  });

  it("(b) Produzenten setzen die Kennung aus dem Trefferpfad (Quelltext-Vertrag)", () => {
    // Run.onHit ist Szenen-Glue (Phaser, private Closure) — nicht ohne Fenster
    // instanziierbar. Geprueft wird daher die Push-Stelle im Quelltext.
    //
    // VERTRAGS-AENDERUNG (Lane m11-render3d-hit-live-bind K2, 2026-12-01):
    // Seit dem HIT-Anschluss der Bind-Quelle gibt es ZWEI Produzenten —
    // `src/scenes/Run.ts` (v1-Kampf) und `src/render3d/simEventsBridge.ts`
    // (Render-Bruecke, schreibt `ring.pushHit` im Sink `onSimHit`, gefuettert
    // von `simSource.emitHit` mit `simWeaponIdOf(weaponId)`). Der Pin „genau
    // EIN Produzent" war der Vorher-Stand der Lane m11-render3d-hit-waffen-id
    // und ist durch den belegten Funktionsloch-Fix ueberholt; die
    // Run.ts-Zusagen (Kennung aus dem Trefferpfad, Import-Form) bleiben 1:1.
    // Kommentare/Strings ausblenden, damit kein Doku-Text als "Produzent" zaehlt
    // und eine reine Import-Umsortierung den Test nicht bricht (portiert aus
    // review-fix-post-merge.patch, Lane m11-render3d-fx-nearest K2).
    const strip = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    const producers = Object.entries(modMap)
      .filter(([path]) => path.startsWith("src/"))
      .filter(([, src]) => /\.pushHit\(/.test(strip(src)));
    expect(producers.map(([p]) => p).sort()).toEqual([
      "src/render3d/simEventsBridge.ts",
      "src/scenes/Run.ts",
    ]);
    const bridgeSrc = modMap["src/render3d/simEventsBridge.ts"];
    expect(bridgeSrc).toMatch(/onSimHit\([\s\S]{0,200}?pushHit\(/);
    expect(bridgeSrc).toMatch(/from "\.\.\/sim\/events"/);
    expect(bridgeSrc).toMatch(/onSimHit\([\s\S]{0,160}?weaponId/);
    const runCode = strip(modMap["src/scenes/Run.ts"]);
    expect(runCode.match(/\.pushHit\(/g)?.length).toBe(1);
    expect(runCode).toMatch(/pushHit\([\s\S]{0,200}?simWeaponIdOf\(weaponId\)\)/);
    expect(runCode).toContain("simWeaponIdOf");
  });

  it("(e) Nicht-HIT-Events: Kennung NONE und Event-Hash bitgleich zum Vorher-Vertrag", () => {
    const ring = new SimEventRing(8);
    ring.pushSpawn(10, 1, 100, 200);
    ring.pushDeath(11, 1, 100, 200, true);
    ring.pushChest(12, 300, 400);
    ring.pushBoss(13, 2, 500, 600);
    ring.pushLevelUp(14, 7);
    const events: SimEvent[] = [];
    ring.drain({ onSimEvent: (e) => events.push({ ...e }) });
    expect(events.every((e) => e.weaponId === SIM_WEAPON_ID.NONE)).toBe(true);
    // FNV-1a ueber die SECHS Vorher-Felder (kind,tick,index,x,y,aux) — das neue
    // Feld ist bewusst NICHT Teil des Hashes, damit Nicht-HIT-Stroeme bitgleich
    // bleiben. Literal vor dem Fix berechnet (Lane-Karte #32843).
    const hash = (() => {
      const str = events.map((e) => [e.kind, e.tick, e.index, e.x, e.y, e.aux].join(",")).join(";");
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = (h * 0x01000193) >>> 0;
      }
      return h.toString(16);
    })();
    expect(hash).toBe("e79678e9");
  });

  it("(f) Slot-/Groessenvertrag: ein Feld mehr, gleiche Objekte, keine Allokation je Push", () => {
    const ring = new SimEventRing(4);
    const before: unknown[] = [];
    ring.pushSpawn(0, 1, 2, 3);
    ring.drain({ onSimEvent: (e) => before.push(e) });
    const slot = before[0] as SimEvent;
    expect(Object.keys(slot)).toEqual(["kind", "tick", "index", "x", "y", "aux", "weaponId"]);
    for (let i = 0; i < 500; i++) {
      ring.pushHit(i, i % 4, i, i, 1, SIM_WEAPON_ID.flail);
      ring.drain({ onSimEvent: (e) => { if (e !== slot) throw new Error("neues Slot-Objekt"); } });
    }
    expect(DEFAULT_SIM_EVENT_CAPACITY).toBe(512);
    expect(ring.capacity).toBe(4);
  });
});

// ── 3. Guards über den echten src-Baum ───────────────────────────────────────

// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const srcFiles = import.meta.glob("../src/**/*.{ts,tsx}", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;
const modMap: Record<string, string> = {};
for (const [path, src] of Object.entries(srcFiles)) {
  modMap[path.replace(/^\.\.\//, "")] = src as string;
}

describe("Sim-Import-Guard: src/sim/** (m11-split-events K4)", () => {
  it("src/sim ist vorhanden — der Guard prüft nicht ins Leere", () => {
    const simMods = Object.keys(modMap).filter((m) => m.startsWith("src/sim/"));
    expect(simMods).toContain("src/sim/events.ts");
    expect(simMods).toContain("src/sim/view.ts");
    expect(simMods.length).toBeGreaterThanOrEqual(2);
  });

  it("kein phaser/three-Reach aus src/sim (R1/R2/R3, Analyzer aus sim-render-guard)", () => {
    expect(findSimRenderViolations(modMap)).toEqual([]);
  });

  it("kein worldView-Zugriff im Sim-Pfad (Quelltext-Guard, Anker-Pflicht)", () => {
    // Kommentarfreie Quelltexte: Der HEADER von view.ts dokumentiert das Verbot
    // (nennt worldView also im Kommentar) — geprüft wird nur Code.
    const stripComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    const offenders = Object.keys(modMap)
      .filter((m) => m.startsWith("src/sim/"))
      .filter((m) => /\bworldView\b/.test(stripComments(modMap[m])));
    expect(offenders).toEqual([]);
  });

  it("src/sim/view.ts hat keinen Ring-/Push-Pfad (Adapter-Zusicherung, K1)", () => {
    const viewSrc = modMap["src/sim/view.ts"];
    expect(viewSrc).toBeDefined();
    // Die SimView konsumiert nichts und schreibt nie in einen SimEventRing —
    // sie importiert den Ring nicht einmal (nur der Adapter dreht den Ring).
    expect(viewSrc).not.toContain("SimEventRing");
    expect(viewSrc).not.toMatch(/\bpush[A-Z]/);
  });
});

// ── 4. Adapter-Doppeltest: Event-Strom stabil gegen beide Renderer-Interfaces ─

/** Mock-Renderer 1: protokolliert Methodenaufrufe als Textzeilen. */
class RecorderRenderer implements GameRenderer {
  readonly calls: string[] = [];
  onEnemySpawn(e: Readonly<SimEvent>): void { this.calls.push(`spawn ${e.tick} ${e.index} ${e.x},${e.y} ${e.aux}`); }
  onEnemyDeath(e: Readonly<SimEvent>): void { this.calls.push(`death ${e.tick} ${e.index} ${e.x},${e.y}`); }
  onEnemyHit(e: Readonly<SimEvent>): void { this.calls.push(`hit ${e.tick} ${e.index} ${e.x},${e.y} ${e.aux}`); }
  onChestOpened(e: Readonly<SimEvent>): void { this.calls.push(`chest ${e.tick} ${e.x},${e.y}`); }
  onBossSpawned(e: Readonly<SimEvent>): void { this.calls.push(`boss ${e.tick} ${e.index} ${e.x},${e.y}`); }
  onLevelUp(e: Readonly<SimEvent>): void { this.calls.push(`levelup ${e.tick} ${e.aux}`); }
}

/** Mock-Renderer 2: eigenes Interface-Shape (strukturierter Datensatz statt Text). */
interface Call2 { k: string; tick: number; index: number; x: number; y: number; aux: number }
class StructRenderer implements GameRenderer {
  readonly calls: Call2[] = [];
  onEnemySpawn(e: Readonly<SimEvent>): void { this.calls.push({ k: "spawn", tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); }
  onEnemyDeath(e: Readonly<SimEvent>): void { this.calls.push({ k: "death", tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); }
  onEnemyHit(e: Readonly<SimEvent>): void { this.calls.push({ k: "hit", tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); }
  onChestOpened(e: Readonly<SimEvent>): void { this.calls.push({ k: "chest", tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); }
  onBossSpawned(e: Readonly<SimEvent>): void { this.calls.push({ k: "boss", tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); }
  onLevelUp(e: Readonly<SimEvent>): void { this.calls.push({ k: "levelup", tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); }
}

/** Kanonischer Event-Strom (Reihenfolge + Inhalte fix). */
function feed(ring: SimEventRing): void {
  ring.pushSpawn(3, 42, 100, 200, false);
  ring.pushHit(3, 42, 101, 201, 2.5);
  ring.pushSpawn(4, 43, 300, 400, true);
  ring.pushBoss(5, 2, 500, 600);
  ring.pushDeath(6, 42, 102, 202);
  ring.pushChest(7, 800, 900);
  ring.pushLevelUp(7, 5);
}

describe("SimEventAdapter: Doppeltest gegen beide Renderer-Interfaces", () => {
  it("derselbe Strom → identische Aufruffolgen bei Recorder- und Struct-Renderer", () => {
    const ringA = new SimEventRing();
    feed(ringA);
    const recA = new RecorderRenderer();
    new SimEventAdapter(recA).drain(ringA);

    const ringB = new SimEventRing();
    feed(ringB);
    const recB = new StructRenderer();
    new SimEventAdapter(recB).drain(ringB);

    expect(recA.calls).toHaveLength(7);
    expect(recB.calls).toHaveLength(7);
    // Exakte Feldgleichheit (K3, Vorbereitung S3 — siehe docs/lanes/
    // m11-split-events.md, Abschnitt Abhängigkeits-Notiz): jede Recorder-Zeile
    // muss EXAKT dem Struct-Feldsatz desselben Ereignisses entsprechen. Die
    // Soll-Zeile wird ausschließlich aus den Struct-Feldern gebaut (je Art
    // feste Feldliste) — kein `toContain` mehr, jeder Feldunterschied
    // (Zusatzfeld, fehlendes Feld, vertauschte Position) schlägt an.
    const expectedLine = (c: Call2): string => {
      switch (c.k) {
        case "spawn": return `spawn ${c.tick} ${c.index} ${c.x},${c.y} ${c.aux}`;
        case "hit": return `hit ${c.tick} ${c.index} ${c.x},${c.y} ${c.aux}`;
        case "death": return `death ${c.tick} ${c.index} ${c.x},${c.y}`;
        case "chest": return `chest ${c.tick} ${c.x},${c.y}`;
        case "boss": return `boss ${c.tick} ${c.index} ${c.x},${c.y}`;
        case "levelup": return `levelup ${c.tick} ${c.aux}`;
        default: throw new Error(`unbekannte Ereignisart: ${String(c.k)}`);
      }
    };
    recA.calls.forEach((line, i) => {
      expect(line).toBe(expectedLine(recB.calls[i]));
    });
    // Reihenfolge der Arten ist renderer-unabhängig fix:
    expect(recB.calls.map((c) => c.k)).toEqual([
      "spawn", "hit", "spawn", "boss", "death", "chest", "levelup",
    ]);
  });

  it("Stabilität gegen Ring-Füllstand: gedrain't wird oldest-first, auch nach Überlauf", () => {
    const small = new SimEventRing(4);
    feed(small); // 7 Events in Kapazität 4 → drei älteste gewichen
    const rec = new RecorderRenderer();
    new SimEventAdapter(rec).drain(small);
    expect(rec.calls.map((c) => c.split(" ")[0])).toEqual(["boss", "death", "chest", "levelup"]);
    expect(small.dropped).toBe(3);
    expect(small.count).toBe(0);
  });

  it("Telemetry (produktiver S2-Consumer) zählt je Art und merkt den letzten Tick", () => {
    const ring = new SimEventRing();
    feed(ring);
    const tel = new SimEventTelemetry();
    new SimEventAdapter(tel).drain(ring);
    expect(tel.counts[SIM_EVENT.SPAWN]).toBe(2);
    expect(tel.counts[SIM_EVENT.HIT]).toBe(1);
    expect(tel.counts[SIM_EVENT.DEATH]).toBe(1);
    expect(tel.counts[SIM_EVENT.CHEST]).toBe(1);
    expect(tel.counts[SIM_EVENT.BOSS]).toBe(1);
    expect(tel.counts[SIM_EVENT.LEVEL_UP]).toBe(1);
    expect(tel.total).toBe(7);
    expect(tel.lastTick).toBe(7);
    tel.reset();
    expect(tel.total).toBe(0);
    expect(tel.lastTick).toBe(-1);
  });

  it("Adapter pusht nie in den Ring (Zusicherung zum Drain-Vertrag, K1)", () => {
    const ring = new SimEventRing();
    feed(ring);
    const pushedBefore = ring.pushed;
    new SimEventAdapter(new RecorderRenderer()).drain(ring);
    expect(ring.count).toBe(0);
    // Wäre während des Adapter-Drains auch nur ein Event in den Ring
    // geschrieben worden, hätte der Vertragswächter oben einen RangeError
    // geworfen — `pushed` unverändert belegt zusätzlich: kein Push.
    expect(ring.pushed).toBe(pushedBefore);
  });

  it("1 Ereignis = genau 1 Renderer-Aufruf (Ring-Vertrag am Adapter)", () => {
    const ring = new SimEventRing();
    ring.pushLevelUp(1, 2);
    const rec = new RecorderRenderer();
    const adapter = new SimEventAdapter(rec);
    adapter.drain(ring);
    adapter.drain(ring); // zweiter leerer Dreh ändert nichts
    expect(rec.calls).toEqual(["levelup 1 2"]);
  });
});
