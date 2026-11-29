/**
 * m11-sim-feedback-adapter K2: auditiver Doppeltest des Feedback-Konsums.
 *
 * Muster: tests/sim-events.test.ts (K3 der split-events-Lane, „Adapter testet
 * gegen beide Renderer-Interfaces“) — hier erweitert auf die produktive Kette:
 *   SimEventRing → SimEventAdapter → GameRendererChain(SimEventTelemetry,
 *   SimFeedbackRenderer(Fake-Host)).
 *
 * Belegt:
 *  1. Feedback-Zuordnung 1:1 zur K1-Inventur (docs/lanes/m11-sim-feedback-adapter.md):
 *     HIT→"hit", DEATH→"kill", CHEST→"chest", BOSS→"bossWarn"+Boss-Musik+Banner,
 *     LEVEL_UP→"levelup", SPAWN→kein Feedback.
 *  2. Auditiver Doppeltest: derselbe Event-Strom erzeugt gegen zwei Fake-Hosts
 *     IDENTISCHE Audio-/Banner-Aufruffolgen (der Konsum hängt nicht am Host) —
 *     auch nach Ring-Überlauf.
 *  3. Kette: Telemetrie und Feedback sehen JEDES Ereignis in Ring-Reihenfolge,
 *     1 Ereignis = genau 1 Aufruf je Stufe; Telemetrie-Zählung unverändert exakt.
 *  4. Ring-Vertrag: der Konsum pusht nie (drain wirft sonst RangeError).
 */
import { describe, expect, it } from "vitest";
import { SIM_EVENT, SimEventRing, type SimEvent } from "../src/sim/events";
import {
  GameRendererChain, SimEventAdapter, SimEventTelemetry, SimFeedbackRenderer,
  type SimFeedbackHost, type SimFeedbackSound,
} from "../src/scenes/sim-event-adapter";

/** Fake-Host 1: protokolliert Host-Aufrufe als Textzeilen. */
class RecorderHost implements SimFeedbackHost {
  readonly calls: string[] = [];
  playSound(sound: SimFeedbackSound): void { this.calls.push(`sound ${sound}`); }
  startBossMusic(): void { this.calls.push("music boss"); }
  showBossIntroBanner(bossIndex: number): void { this.calls.push(`banner ${bossIndex}`); }
  playEventFx(kind: "chest" | "bossIntro", x: number, y: number, bossIndex: number): void {
    this.calls.push(`fx ${kind} ${x},${y} ${bossIndex}`);
  }
}

/** Fake-Host 2: eigenes Interface-Shape (strukturierter Datensatz statt Text). */
interface HostCall2 { k: "sound" | "music" | "banner" | "fx"; v: string }
class StructHost implements SimFeedbackHost {
  readonly calls: HostCall2[] = [];
  playSound(sound: SimFeedbackSound): void { this.calls.push({ k: "sound", v: sound }); }
  startBossMusic(): void { this.calls.push({ k: "music", v: "boss" }); }
  showBossIntroBanner(bossIndex: number): void { this.calls.push({ k: "banner", v: String(bossIndex) }); }
  playEventFx(kind: "chest" | "bossIntro", x: number, y: number, bossIndex: number): void {
    this.calls.push({ k: "fx", v: `${kind} ${x},${y} ${bossIndex}` });
  }
}

/** Kanonischer Event-Strom: alle 6 Kinds, Reihenfolge + Inhalte fix. */
function feed(ring: SimEventRing): void {
  ring.pushSpawn(3, 42, 100, 200, false);
  ring.pushHit(3, 42, 101, 201, 2.5);
  ring.pushSpawn(4, 43, 300, 400, true);
  ring.pushBoss(5, 2, 500, 600);
  ring.pushDeath(6, 42, 102, 202);
  ring.pushChest(7, 800, 900);
  ring.pushLevelUp(7, 5);
}

/** Drain mit Telemetrie + Feedback-Host (Produktiv-Kette wie in Run). */
function drainChain(ring: SimEventRing, host: SimFeedbackHost): SimEventTelemetry {
  const telemetry = new SimEventTelemetry();
  new SimEventAdapter(new GameRendererChain(telemetry, new SimFeedbackRenderer(host))).drain(ring);
  return telemetry;
}

describe("SimFeedbackRenderer: Zuordnung 1:1 zur K1-Inventur", () => {
  it("HIT→hit · DEATH→kill · CHEST→chest · LEVEL_UP→levelup · SPAWN→nichts", () => {
    const host = new RecorderHost();
    const ring = new SimEventRing();
    ring.pushSpawn(1, 1, 0, 0, false);
    ring.pushHit(1, 1, 5, 5, 3);
    ring.pushDeath(2, 1, 6, 6);
    ring.pushChest(3, 7, 8);
    ring.pushLevelUp(3, 4);
    drainChain(ring, host);
    expect(host.calls).toEqual([
      "sound hit",
      "sound kill",
      "sound chest",
      "fx chest 7,8 -1",
      "sound levelup",
    ]);
  });

  it("BOSS → Intro-FX + bossWarn + Boss-Musik + Banner-Trigger (Reihenfolge wie Direktpfad)", () => {
    const host = new RecorderHost();
    const ring = new SimEventRing();
    ring.pushBoss(9, 3, 10, 20);
    drainChain(ring, host);
    expect(host.calls).toEqual(["fx bossIntro 10,20 3", "sound bossWarn", "music boss", "banner 3"]);
  });

  it("SPAWN erzeugt keinen Host-Aufruf (kein Spawn-Feedback im Ist-Zustand)", () => {
    const host = new RecorderHost();
    const ring = new SimEventRing();
    ring.pushSpawn(1, 9, 1, 2, true);
    expect(drainChain(ring, host).total).toBe(1);
    expect(host.calls).toEqual([]);
  });
});

describe("Auditiver Doppeltest: identische Host-Aufruffolgen gegen beide Interfaces", () => {
  it("derselbe Strom → Recorder- und Struct-Host identisch", () => {
    const ringA = new SimEventRing();
    feed(ringA);
    const hostA = new RecorderHost();
    drainChain(ringA, hostA);

    const ringB = new SimEventRing();
    feed(ringB);
    const hostB = new StructHost();
    drainChain(ringB, hostB);

    expect(hostB.calls).toHaveLength(9);
    const expected = (c: HostCall2): string =>
      c.k === "sound" ? `sound ${c.v}`
        : c.k === "music" ? "music boss"
          : c.k === "fx" ? `fx ${c.v}`
            : `banner ${c.v}`;
    expect(hostA.calls).toEqual(hostB.calls.map(expected));
    expect(hostA.calls).toEqual([
      "sound hit", "fx bossIntro 500,600 2", "sound bossWarn", "music boss", "banner 2",
      "sound kill", "sound chest", "fx chest 800,900 -1", "sound levelup",
    ]);
  });

  it("stabil nach Ring-Überlauf (älteste überschrieben, Konsum folgt dem Ring)", () => {
    const build = (): SimEventRing => {
      const ring = new SimEventRing(8);
      feed(ring);
      // 12 weitere HIT-Events → die ersten 10 Einträge fallen aus dem 8er-Ring.
      for (let i = 0; i < 12; i++) ring.pushHit(20 + i, 100 + i, i, i, i);
      return ring;
    };
    const hostA = new RecorderHost();
    drainChain(build(), hostA);
    const hostB = new StructHost();
    drainChain(build(), hostB);
    expect(hostA.calls).toEqual(hostB.calls.map((c) =>
      c.k === "sound" ? `sound ${c.v}` : c.k === "music" ? "music boss" : `banner ${c.v}`));
    // Im 8er-Ring überleben genau die letzten 8 Ereignisse (hit4..hit11) —
    // die 5 Host-audible Feedback-Ereignisse des.Feedstroms sind verfallen,
    // der Konsum folgt exakt dem Ring.
    expect(hostA.calls).toEqual(Array.from({ length: 8 }, () => "sound hit"));
  });
});

describe("GameRendererChain: Telemetrie + Feedback sehen jedes Ereignis (1:1)", () => {
  it("Zählung exakt, Reihenfolge Ring-getreu, 1 Ereignis = 1 Aufruf je Stufe", () => {
    const host = new RecorderHost();
    const ring = new SimEventRing();
    feed(ring);
    const telemetry = drainChain(ring, host);
    expect(telemetry.total).toBe(7);
    expect(telemetry.counts[SIM_EVENT.SPAWN]).toBe(2);
    expect(telemetry.counts[SIM_EVENT.HIT]).toBe(1);
    expect(telemetry.counts[SIM_EVENT.DEATH]).toBe(1);
    expect(telemetry.counts[SIM_EVENT.CHEST]).toBe(1);
    expect(telemetry.counts[SIM_EVENT.BOSS]).toBe(1);
    expect(telemetry.counts[SIM_EVENT.LEVEL_UP]).toBe(1);
    expect(telemetry.lastTick).toBe(7);
    // 7 Ereignisse → genau 9 Host-Aufrufe (SPAWN stumm; BOSS zählt 4: FX +
    // bossWarn + Musik + Banner; CHEST zählt 2: SFX + FX).
    expect(host.calls).toHaveLength(9);
    expect(ring.count).toBe(0);
  });

  it("Der Konsum pusht nie in denselben Ring (Drain-Vertrag bleibt intakt)", () => {
    const ring = new SimEventRing();
    feed(ring);
    const pushedBefore = ring.pushed;
    const host = new RecorderHost();
    expect(() => drainChain(ring, host)).not.toThrow();
    expect(ring.pushed).toBe(pushedBefore);
  });
});
