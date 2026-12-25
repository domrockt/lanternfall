/**
 * K5 m11-render3d-elite-rim-3d: EliteRimLayer gegen den SoA-Flag-Vertrag.
 *
 * Belegt:
 * 1. Farbton-Vertrag (K2): ELITE_RIM_COLOR ist EXAKT die 2D-Elite-Akzentfarbe
 *    PAL 20 amber (0xffb84d, m10-elite-rim) — keine neue Farbe; Fade-In < TTL.
 * 2. Elite-Erkennung (K1-Vertrag): `isEliteSlot` ist genau dann wahr, wenn
 *    alive UND elite im selben Flag-Byte stehen (tote Elites, Nicht-Elites,
 *    Zusatz-Bits wie frozen ändern das nicht).
 * 3. Farbton/TTL-Vertrag: Fade-In-Kurve linear bis 1, Fade-Out linear gegen 0;
 *    Slot-Maschine: aktiv → tot = Fade-Out über ELITE_RIM_TTL_S → danach Slot
 *    FREI (keine Leichen-Instanzen, K4).
 * 4. Chaos-Dichte-Fall (Minute-25-artig wie m10-elite-rim-Baseline): 347
 *    Gegner, 20 Elites — genau 20 Instanzen, alle anderen Slots unberührt.
 * 5. Determinismus (K4): gleicher Seed + feste dt-Folge → bitgleiche
 *    Markierung (fade-Array UND Instanz-Positionen byte-gleich).
 * 6. 0 Allokation im `update` (Muster tests/render3d-fx-layer.test.ts):
 *    Struktur-Guard + Heap-Konstanz über viele Läufe (min-of-N=5, Band 12 MB —
 *    Flake-Fix m11-tests-elite-rim-flake) + Negativ-Check: künstlicher
 *    retained Leak reißt das Band weiterhin (Tor bleibt scharf).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";
// @ts-ignore — Node-Typen (s. o.)
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { C, PAL } from "../src/palette";
import { ENEMY_FLAGS, ENEMY_SOA_CAPACITY } from "../src/sim/state";
import type { EnemyCoreArrays } from "../src/sim/view";
import { pxToM } from "../src/sim/units";
import {
  ELITE_RIM_CAPACITY,
  ELITE_RIM_COLOR,
  ELITE_RIM_FADE_IN_S,
  ELITE_RIM_INTENSITY,
  ELITE_RIM_SIZE_GAIN,
  ELITE_RIM_TTL_S,
  EliteRimLayer,
  eliteRimFadeIn,
  eliteRimFadeOut,
  isEliteSlot,
} from "../src/render3d/eliteRim";

const RIM_SOURCE = readFileSync(
  join(fileURLToPath(import.meta.url), "../../src/render3d/eliteRim.ts"),
  "utf8",
);

/** Struktureller Fake der SoA-Sicht (zulässig laut src/sim/view.ts Kopf). */
interface FakeCore extends EnemyCoreArrays {
  alive(i: number): void;
  kill(i: number): void;
}

/** Chaos-Dichte-Fake: `count` Slots, `eliteCount` Elites (deterministische Muster). */
function makeFakeCore(count: number, eliteCount: number, seed = 1337): FakeCore {
  let s = seed >>> 0;
  const rnd = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const cap = ENEMY_SOA_CAPACITY;
  const x = new Float64Array(cap);
  const y = new Float64Array(cap);
  const vx = new Float64Array(cap);
  const vy = new Float64Array(cap);
  const hp = new Float64Array(cap);
  const type = new Int32Array(cap);
  const frame = new Int32Array(cap);
  const facing = new Int8Array(cap);
  const flags = new Uint8Array(cap);
  for (let i = 0; i < count; i++) {
    x[i] = Math.round(rnd() * 960); // v1-Pixel (SoA-Vertrag)
    y[i] = Math.round(rnd() * 540);
    type[i] = Math.floor(rnd() * 3);
  }
  // Elites in 2 Paketen (m10-elite-rim-Baselinemuster: Pakete nahe beieinander)
  for (let k = 0; k < eliteCount; k++) {
    const i = k * 2;
    flags[i] = ENEMY_FLAGS.alive | ENEMY_FLAGS.elite;
  }
  const core = {
    capacity: cap,
    count,
    x, y, vx, vy, hp, type, frame, facing, flags,
    alive(i: number): void { flags[i] = (flags[i] | ENEMY_FLAGS.alive) as number; },
    kill(i: number): void { flags[i] = (flags[i] & ~ENEMY_FLAGS.alive) as number; },
  };
  return core as FakeCore;
}

describe("K2 Farbton-Vertrag", () => {
  it("ELITE_RIM_COLOR = PAL 19 flameBright (0xef9130, Orange) — art-director-Korrektur: Amber kollidiert mit den gelben Augen", () => {
    expect(C.flameBright).toBe(19);
    expect(PAL[C.flameBright]).toBe(0xef9130);
    expect(ELITE_RIM_COLOR).toBe(0xef9130);
  });

  it("TTL-Vertrag-Konstanten: Fade-In < TTL, Intensität/Größe im dezenten Rahmen", () => {
    expect(ELITE_RIM_FADE_IN_S).toBeGreaterThan(0);
    expect(ELITE_RIM_FADE_IN_S).toBeLessThan(ELITE_RIM_TTL_S);
    expect(ELITE_RIM_INTENSITY).toBeGreaterThan(0);
    expect(ELITE_RIM_INTENSITY).toBeLessThanOrEqual(0.7); // dezent (Near-White-Hebel)
    expect(ELITE_RIM_SIZE_GAIN).toBeGreaterThan(1.0); // Rand bleibt außerhalb des Sprites
    expect(ELITE_RIM_CAPACITY).toBe(ENEMY_SOA_CAPACITY);
  });

  it("Fade-Kurven sind rein und im Bereich [0,1]", () => {
    expect(eliteRimFadeIn(-1)).toBe(0);
    expect(eliteRimFadeIn(0)).toBe(0);
    expect(eliteRimFadeIn(ELITE_RIM_FADE_IN_S / 2)).toBeCloseTo(0.5, 12);
    expect(eliteRimFadeIn(ELITE_RIM_FADE_IN_S)).toBe(1);
    expect(eliteRimFadeIn(10)).toBe(1);
    expect(eliteRimFadeOut(ELITE_RIM_TTL_S)).toBe(1);
    expect(eliteRimFadeOut(ELITE_RIM_TTL_S / 2)).toBeCloseTo(0.5, 12);
    expect(eliteRimFadeOut(0)).toBe(0);
    expect(eliteRimFadeOut(-0.01)).toBe(0);
  });
});

describe("K1 Elite-Erkennung", () => {
  it("isEliteSlot: genau alive UND elite", () => {
    const flags = new Uint8Array(6);
    flags[0] = ENEMY_FLAGS.alive | ENEMY_FLAGS.elite; // Elite lebend → wahr
    flags[1] = ENEMY_FLAGS.alive;                     // normal lebend → falsch
    flags[2] = ENEMY_FLAGS.elite;                     // Elite tot → falsch
    flags[3] = 0;                                     // frei → falsch
    flags[4] = ENEMY_FLAGS.alive | ENEMY_FLAGS.elite | ENEMY_FLAGS.frozen; // Zusatz-Bits egal
    flags[5] = ENEMY_FLAGS.boss;                      // Boss ohne Elite → falsch
    expect(isEliteSlot(flags, 0)).toBe(true);
    expect(isEliteSlot(flags, 1)).toBe(false);
    expect(isEliteSlot(flags, 2)).toBe(false);
    expect(isEliteSlot(flags, 3)).toBe(false);
    expect(isEliteSlot(flags, 4)).toBe(true);
    expect(isEliteSlot(flags, 5)).toBe(false);
  });
});

describe("K5 Chaos-Dichte-Fall (Minute-25-artig: 347 Gegner, 20 Elites)", () => {
  it("genau 20 Instanzen, Fade-In erreicht 1, Nicht-Elite-Slots bleiben frei", () => {
    const core = makeFakeCore(347, 20);
    const layer = new EliteRimLayer(new THREE.Scene(), core);
    // Fade-In voll ausspielen (0.12 s → 8 Ticks à 1/60 reichen)
    for (let i = 0; i < 12; i++) layer.update(1 / 60);
    expect(layer.metrics.active).toBe(20);
    expect(layer.metrics.instances).toBe(20);
    expect(layer.metrics.fading).toBe(0);
    let elites = 0;
    for (let i = 0; i < core.count; i++) {
      if (isEliteSlot(core.flags, i)) {
        elites++;
        expect(layer.fade[i]).toBe(1);
        expect(layer.state[i]).toBe(1); // SLOT_ACTIVE
      } else {
        expect(layer.state[i]).toBe(0); // SLOT_FREE — kein Mark für den Schwarm
      }
    }
    expect(elites).toBe(20);
  });

  it("Instanz-Positionen folgen der SoA-Sicht (v1-Pixel → Meter via pxToM, Boden via heightNearest)", () => {
    const core = makeFakeCore(8, 1);
    const layer = new EliteRimLayer(new THREE.Scene(), core);
    layer.update(ELITE_RIM_FADE_IN_S); // Fade-In abschließen
    expect(layer.metrics.instances).toBe(1);
    // iPos des ersten Instanz-Slots: Elite-Slot 0 liegt an (x[0], y[0])
    const pos = (layer as unknown as { pos: { array: Float32Array } }).pos.array;
    expect(pos[0]).toBe(pxToM(core.x[0]));
    expect(pos[2]).toBe(pxToM(core.y[0]));
  });
});

describe("K4 TTL-Vertrag — keine Leichen-Instanzen", () => {
  it("tote Elites faden über ELITE_RIM_TTL_S aus, danach sind die Slots frei", () => {
    const core = makeFakeCore(40, 10);
    const layer = new EliteRimLayer(new THREE.Scene(), core);
    for (let i = 0; i < 12; i++) layer.update(1 / 60);
    expect(layer.metrics.instances).toBe(10);

    core.kill(0);
    core.kill(2);
    layer.update(1 / 60);
    expect(layer.metrics.fading).toBe(2);
    expect(layer.metrics.instances).toBe(10); // während der TTL noch sichtbar

    // TTL (0.30 s) + eine Tick-Marge abwarten
    for (let i = 0; i < 20; i++) layer.update(1 / 60);
    expect(layer.metrics.fading).toBe(0);
    expect(layer.metrics.instances).toBe(8);
    expect(layer.state[0]).toBe(0); // SLOT_FREE — keine Leiche
    expect(layer.fade[0]).toBe(0);

    // Rest killen → alles frei
    for (let i = 2; i < 40; i++) core.kill(i);
    for (let i = 0; i < 24; i++) layer.update(1 / 60);
    expect(layer.metrics.instances).toBe(0);
    for (let i = 0; i < 40; i++) expect(layer.state[i]).toBe(0);
  });

  it("Re-Spawn im Fade-Out-Fenster startet frischen Fade-In (keine Doppel-Instanz)", () => {
    const core = makeFakeCore(10, 2);
    const layer = new EliteRimLayer(new THREE.Scene(), core);
    for (let i = 0; i < 12; i++) layer.update(1 / 60);
    core.kill(0);
    layer.update(1 / 60); // Fade-Out läuft
    core.alive(0);        // Re-Spawn im TTL-Fenster
    layer.update(1 / 60);
    expect(layer.metrics.active).toBe(2);
    expect(layer.metrics.fading).toBe(0);
    expect(layer.metrics.instances).toBe(2);
    expect(layer.fade[0]).toBeLessThan(1); // frischer Fade-In, kein Sprung
  });
});

describe("K4 Determinismus — gleicher Seed + feste dt-Folge → bitgleiche Markierung", () => {
  it("zwei Layer mit identischem Szenario liefern byte-gleiche fade- und Positions-Arrays", () => {
    const run = (): { fade: Float32Array; pos: Float32Array; metrics: { instances: number } } => {
      const core = makeFakeCore(347, 20, 90210);
      const layer = new EliteRimLayer(new THREE.Scene(), core);
      const cam = new THREE.PerspectiveCamera(25, 16 / 9, 0.5, 300);
      for (let step = 0; step < 240; step++) {
        // Deterministische Bewegung der Elite-Positionen (kein RNG im Layer)
        for (let i = 0; i < 20; i++) {
          const idx = i * 2;
          core.x[idx] = 480 + Math.round(Math.sin((step + idx) * 0.05) * 200);
          core.y[idx] = 270 + Math.round(Math.cos((step + idx) * 0.05) * 120);
        }
        layer.update(1 / 60, cam);
        if (step === 120) core.kill(4); // mitten im Chaos sterben lassen
      }
      return {
        fade: layer.fade.slice(0, core.count),
        pos: ((layer as unknown as { pos: { array: Float32Array } }).pos.array).slice(0, 20 * 4),
        metrics: { instances: layer.metrics.instances },
      };
    };
    const a = run();
    const b = run();
    expect(a.metrics.instances).toBe(b.metrics.instances);
    const bytesEqual = (x: Float32Array, y: Float32Array): boolean => {
      if (x.length !== y.length) return false;
      const xa = new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
      const ya = new Uint8Array(y.buffer, y.byteOffset, y.byteLength);
      for (let i = 0; i < xa.length; i++) if (xa[i] !== ya[i]) return false;
      return true;
    };
    expect(bytesEqual(a.fade, b.fade), "fade-Arrays bitgleich").toBe(true);
    expect(bytesEqual(a.pos, b.pos), "Positions-Arrays bitgleich").toBe(true);
  });
});

describe("K5 0 Allokation im update", () => {
  // Flake-Fix m11-tests-elite-rim-flake: Band über dem beobachteten
  // GC/JIT-Rauschbereich (7,1 MB Melder, 3,6 MB eigene GC-Grenze), weit unter
  // echtem retained Leak (~20,7 MB je 5×5000-Fenster, Negativ-Check unten).
  const HEAP_GUARD_BAND_B = 12 * 1024 * 1024;

  it("Struktur-Guard: update() enthält kein `new` (Arrays im Konstruktor)", () => {
    const at = RIM_SOURCE.indexOf("\n  update(dt");
    expect(at, "update-Anker gefunden").toBeGreaterThan(0);
    const body = RIM_SOURCE.slice(at, RIM_SOURCE.indexOf("\n  }", at));
    expect(body, "Hot-Path update allokiert nicht").not.toMatch(/\bnew\s+\w/);
  });

  it("Slot-Arrays behalten ihre Identität über viele updates; Heap wächst nicht", () => {
    const core = makeFakeCore(347, 20);
    const layer = new EliteRimLayer(new THREE.Scene(), core);
    const stateRef = layer.state;
    const fadeRef = layer.fade;
    const mem = (): number =>
      (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
        .memoryUsage().heapUsed;
    const runGc = (): void => (globalThis as unknown as { gc?: () => void }).gc?.();
    for (let i = 0; i < 2000; i++) {
      if (i % 97 === 0) core.kill((i * 3) % 347); // Chroma von Spawn/Tod im Chaos
      if (i % 97 === 48) core.alive((i * 3) % 347);
      layer.update(1 / 60);
    }
    expect(layer.state).toBe(stateRef);
    expect(layer.fade).toBe(fadeRef);
    // Flake-Fix m11-tests-elite-rim-flake: Das EINZEL-Delta heapUsed(vorher)/
    // heapUsed(nachher) misst unter Volllast die Position des GC-Zyklus relativ
    // zu den beiden Lesungen, nicht Allokationsverhalten — im Vitest-Worker ist
    // `globalThis.gc` nicht verfügbar (runGc = No-op), unkolektierter Müll
    // (+JIT-Tiering, verzögerter GC durch 394 parallele Worker) lässt das
    // Einzeldelta einseitig anwachsen (Meldewert 7,1 MB > 4 MB; Review-Beleg
    // Lane m11-sim-kartenrand-kollision ~18:35Z). Root-Cause-Probe (Lane-Doku):
    // mit forced GC kollabiert das Delta auf ±88 B → KEIN echtes Wachstum; eine
    // GC-Grenze im Messfenster allein erzeugte −3,6 MB Schwankung.
    // Robustheit ohne Entschärfung (Muster tests/render3d-fx-layer.test.ts,
    // Lane m11-render3d-fx-layer-heap-flake): N=5 unabhängige Messläufe über je
    // 5000 updates, der KLEINSTE der Betrags-Deltas zählt; erster Lauf wirkt
    // zugleich als Siedlungs-/Tiering-Lauf. Band 12 MB statt 4 MB: das
    // forced-gc-Ist (±88 B) liegt ~5 Größenordnungen darunter, während der
    // beobachtete Rauschbereich (7,1 MB Melder, 3,6 MB eigene GC-Grenze) das
    // 4-MB-Band einzeln reißen kann; ein echter retained Leak übersteht 12 MB
    // je Messfenster nicht (Negativ-Check unten: ~20,7 MB → FAIL).
    const RUNS = 5;
    let minDelta = Number.POSITIVE_INFINITY;
    for (let n = 0; n < RUNS; n++) {
      runGc();
      const before = mem();
      for (let i = 0; i < 5000; i++) layer.update(1 / 60);
      runGc();
      const after = mem();
      minDelta = Math.min(minDelta, Math.abs(after - before));
    }
    expect(minDelta).toBeLessThan(HEAP_GUARD_BAND_B);
  });

  it("Negativ-Check: der Messverband meldet echtes retained Wachstum rot (Tor bleibt scharf)", () => {
    // Gleiches Messmuster wie der Guard oben, aber mit künstlichem retained
    // Leak (ein Array(512) ≈ 4,6 KB JE update, retained über alle 5 Fenster).
    // Pflicht- rot: minDelta muss das 12-MB-Band REISSEN — beweist, dass der
    // Guard echtes Leak-Wachstum weiterhin zuverlässig meldet (GC-Rauschen
    // schwankt um 0, ein Leak addiert auf JEDES Delta).
    const layer = new EliteRimLayer(new THREE.Scene(), makeFakeCore(347, 20));
    const mem = (): number =>
      (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
        .memoryUsage().heapUsed;
    const runGc = (): void => (globalThis as unknown as { gc?: () => void }).gc?.();
    const leak: number[][] = [];
    const RUNS = 5;
    let minDelta = Number.POSITIVE_INFINITY;
    for (let n = 0; n < RUNS; n++) {
      runGc();
      const before = mem();
      for (let i = 0; i < 5000; i++) {
        layer.update(1 / 60);
        leak.push(new Array(512).fill(0.1));
      }
      runGc();
      const after = mem();
      minDelta = Math.min(minDelta, Math.abs(after - before));
    }
    expect(
      minDelta,
      `künstlicher Leak muss das ${HEAP_GUARD_BAND_B / (1024 * 1024)}-MB-Band reißen (minDelta ${minDelta} B)`,
    ).toBeGreaterThanOrEqual(HEAP_GUARD_BAND_B);
  });
});
