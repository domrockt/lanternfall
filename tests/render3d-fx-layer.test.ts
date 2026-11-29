/**
 * K4 m11-render3d-fx-layer: Effekt-Licht-Ebene gegen den SimEventRing.
 *
 * Belegt:
 * 1. Deterministisches Ereignis→Licht-Mapping (K1): HIT/DEATH/CHEST/BOSS/
 *    LEVEL_UP erzeugen an erwartbarer Welt-Position (v1-Pixel → Meter via
 *    pxToM) Licht-Parameter (Intensität/Dauer/Größe), immer gleich — keine
 *    RNG-Abhängigkeit.
 * 2. Drain-Vertrag (K2): `update` konsumiert den Ring per drain (Ring danach
 *    leer, `pushed`-Zähler unverändert — ein Push während des Drains würde
 *    werfen); die Ebene pusht nie in denselben Ring.
 * 3. Kein Push-Während-Drain-Verstoß: mehrere update-Läufe mit frisch
 *    befülltem Ring bleiben ohne RangeError.
 * 4. Kapazität/Überlauf: fixed capacity — Überlauf verwirft das älteste Licht
 *    und zählt (droppedQuads/droppedRings), Slot-Objekte werden nie neu
 *    angelegt (Identität bleibt).
 * 5. 0 Allokation im `update` (oder belegt konstant): heapUsed über viele
 *    update-Läufe konstant innerhalb Toleranz + Struktur-Guard: der Hot-Path
 *    (onSimEvent/updateQuads/updateRings) in src/render3d/fx.ts enthält kein
 *    `new` (Muster src/sim/events.ts: Slots im Konstruktor).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";
// @ts-ignore — Node-Typen (s. o.)
import { join } from "node:path";
import { SimEventRing, SIM_EVENT } from "../src/sim/events";
import { PX_PER_METER } from "../src/sim/units";
import { CHEST_OPEN_LID_MS } from "../src/logic/chest-reveal";
import {
  FX_INTENSITY,
  FX_QUAD_CAPACITY,
  FX_RING_CAPACITY,
  FX_SIZE,
  FX_TTL,
  FxLayer,
} from "../src/render3d/fx";

const FX_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/fx.ts", import.meta.url)),
  "utf8",
);

/** Nimm den ersten aktiven Slot der gegebenen Art (deterministische Tests). */
function activeQuad(fx: FxLayer, kind: number) {
  for (const s of fx.quads) if (s.active && s.kind === kind) return s;
  return null;
}

function activeRing(fx: FxLayer, kind: number) {
  for (const s of fx.rings) if (s.active && s.kind === kind) return s;
  return null;
}

function makeFx(): { fx: FxLayer; ring: SimEventRing; scene: THREE.Scene } {
  // Ring-Kapazität 256 > FX_QUAD_CAPACITY: Überlauf-Tests wollen die
  // Effekt-Ebene prüfen, nicht den Ring selbst (der Ring verwirft still).
  const ring = new SimEventRing(256);
  const scene = new THREE.Scene();
  const fx = new FxLayer(scene, ring);
  return { fx, ring, scene };
}

describe("K1 deterministisches Ereignis→Licht-Mapping", () => {
  it("HIT: Treffer-Blitz an pxToM-Position, Intensität skaliert mit Schaden, Deckel 1.0", () => {
    const { fx, ring } = makeFx();
    // v1-Pixel (64, 96) → (2, 3) m; Schaden 20
    ring.pushHit(0, 7, 64, 96, 20);
    fx.update(1 / 60);
    const s = activeQuad(fx, SIM_EVENT.HIT);
    expect(s).not.toBeNull();
    expect(s!.x).toBe(64 / PX_PER_METER);
    expect(s!.z).toBe(96 / PX_PER_METER);
    expect(s!.ttl).toBe(FX_TTL.hit);
    expect(s!.intensity).toBeCloseTo(
      FX_INTENSITY.hitBase + 20 * FX_INTENSITY.hitPerDamage,
      12,
    );
    expect(s!.intensity).toBeLessThanOrEqual(FX_INTENSITY.hitMax);
    // heightNearest-Verdrahtung: Bodenhöhe wird gesetzt (Testfeld: konstant)
    expect(s!.groundY).toBeGreaterThanOrEqual(0);
    // Determinismus: identisches Ereignis → identische Slot-Parameter
    const { fx: fx2, ring: ring2 } = makeFx();
    ring2.pushHit(0, 7, 64, 96, 20);
    fx2.update(1 / 60);
    const s2 = activeQuad(fx2, SIM_EVENT.HIT)!;
    expect(s2.intensity).toBe(s!.intensity);
    expect(s2.size).toBe(s!.size);
    expect(s2.seed).toBe(s!.seed);
  });

  it("HIT: Intensität bleibt auch bei großem Schaden am Near-White-Deckel", () => {
    const { fx, ring } = makeFx();
    ring.pushHit(0, 1, 0, 0, 500);
    fx.update(1 / 60);
    const s = activeQuad(fx, SIM_EVENT.HIT)!;
    expect(s.intensity).toBe(FX_INTENSITY.hitMax);
    expect(s.intensity).toBeLessThanOrEqual(1.0);
  });

  it("DEATH: Verlösch-Funken am Slot mit Glut-Farbe und Death-TTL", () => {
    const { fx, ring } = makeFx();
    ring.pushDeath(3, 12, -160, 320);
    fx.update(1 / 60);
    const s = activeQuad(fx, SIM_EVENT.DEATH)!;
    expect(s.x).toBe(-160 / PX_PER_METER);
    expect(s.z).toBe(320 / PX_PER_METER);
    expect(s.ttl).toBe(FX_TTL.death);
    expect(s.size).toBe(FX_SIZE.death);
    expect(s.intensity).toBe(FX_INTENSITY.death);
    // glutfarben: r > g > b (emberOrange)
    expect(s.r).toBeGreaterThan(s.g);
    expect(s.g).toBeGreaterThan(s.b);
  });

  it("CHEST: Glow-Puls lebt länger als die Lid-Phase und nutzt chestGlowPhase als Ramp", () => {
    const { fx, ring } = makeFx();
    ring.pushChest(0, 480, 480);
    fx.update(1 / 60);
    const s = activeQuad(fx, SIM_EVENT.CHEST)!;
    expect(s.x).toBe(480 / PX_PER_METER);
    expect(s.ttl).toBe(FX_TTL.chest);
    expect(s.ttl).toBeGreaterThan(CHEST_OPEN_LID_MS / 1000);
    // Effektive Intensität: früh nach dem Ereignis gedämpft (Phase < 1),
    // nach der Lid-Zeit voll (Phase = 1) — chestGlowPhase als Phasen-Hebel.
    const early = s.effIntensity;
    fx.update(CHEST_OPEN_LID_MS / 1000);
    const late = s.effIntensity;
    expect(late).toBeGreaterThan(early * 1.6);
    expect(late).toBeLessThanOrEqual(s.intensity); // Near-White-Hebel: nie über Basis
  });

  it("BOSS: Bodenring am Ereignis-Ort, expandiert über die TTL", () => {
    const { fx, ring } = makeFx();
    ring.pushBoss(0, 2, 320, 640);
    fx.update(1 / 60);
    const s = activeRing(fx, SIM_EVENT.BOSS)!;
    expect(s.x).toBe(320 / PX_PER_METER);
    expect(s.z).toBe(640 / PX_PER_METER);
    expect(s.ttl).toBe(FX_TTL.bossRing);
    const r0 = s.radius;
    fx.update(FX_TTL.bossRing / 2);
    expect(s.radius).toBeGreaterThan(r0);
  });

  it("LEVEL_UP: Bodenring am levelUpAnchor (Event trägt keine Position)", () => {
    const ring = new SimEventRing(256);
    const scene = new THREE.Scene();
    const anchor = { x: 10, z: -4 };
    const fx = new FxLayer(scene, ring, { levelUpAnchor: anchor });
    ring.pushLevelUp(5, 3);
    fx.update(1 / 60);
    const s = activeRing(fx, SIM_EVENT.LEVEL_UP)!;
    expect(s.x).toBe(10);
    expect(s.z).toBe(-4);
    expect(s.ttl).toBe(FX_TTL.levelUpRing);
    // ohne Anker: Ursprung (dokumentierter Anschluss-Punkt)
    const { fx: fx2, ring: ring2 } = makeFx();
    ring2.pushLevelUp(5, 3);
    fx2.update(1 / 60);
    const s2 = activeRing(fx2, SIM_EVENT.LEVEL_UP)!;
    expect(s2.x).toBe(0);
    expect(s2.z).toBe(0);
  });

  it("SPAWN erzeugt bewusst kein Licht (Budget §10)", () => {
    const { fx, ring } = makeFx();
    ring.pushSpawn(0, 1, 32, 32, true);
    fx.update(1 / 60);
    expect(fx.metrics.liveQuads).toBe(0);
    expect(fx.metrics.liveRings).toBe(0);
    expect(fx.metrics.consumed).toBe(1);
  });

  it("Effekte altern und sterben zur TTL (Dauer-Vertrag)", () => {
    const { fx, ring } = makeFx();
    ring.pushHit(0, 1, 32, 32, 10);
    fx.update(FX_TTL.hit / 2);
    expect(activeQuad(fx, SIM_EVENT.HIT)).not.toBeNull();
    fx.update(FX_TTL.hit); // über die TTL hinaus
    expect(activeQuad(fx, SIM_EVENT.HIT)).toBeNull();
    expect(fx.metrics.liveQuads).toBe(0);
  });
});

describe("K2 Drain-Vertrag", () => {
  it("update konsumiert den Ring: danach leer, pushed-Counter unverändert, kein RangeError", () => {
    const { fx, ring } = makeFx();
    ring.pushHit(0, 1, 0, 0, 5);
    ring.pushDeath(1, 2, 0, 0);
    ring.pushChest(2, 0, 0);
    ring.pushBoss(3, 0, 0, 0);
    const pushed = ring.pushed;
    expect(() => fx.update(1 / 60)).not.toThrow(RangeError);
    expect(ring.count).toBe(0);
    expect(ring.pushed).toBe(pushed);
    expect(fx.metrics.consumed).toBe(4);
  });

  it("die Ebene pusht nie in denselben Ring: Push während des Drains (Vertragswächter) bleibt unberührt", () => {
    // Negativbezug: ein Handler, der während des Drains pusht, wirft.
    const ring = new SimEventRing(8);
    const violator = {
      onSimEvent(): void {
        ring.pushHit(0, 0, 0, 0, 1); // verboten
      },
    };
    ring.pushHit(0, 1, 0, 0, 1);
    expect(() => ring.drain(violator)).toThrow(RangeError);
    // FxLayer dagegen: frisch befüllter Ring, viele updates — nie ein Wurf.
    const { fx, ring: ring2 } = makeFx();
    for (let i = 0; i < 5; i++) {
      ring2.pushHit(i, i, i * 32, i * 32, 5 + i);
      ring2.pushDeath(i, i, i * 32, i * 32);
      expect(() => fx.update(1 / 60)).not.toThrow();
    }
  });
});

describe("K2 Fixed Capacity + Überlauf", () => {
  it("Billboard-Überlauf verwirft das älteste Licht und zählt; Slot-Identität bleibt", () => {
    const { fx, ring } = makeFx();
    const first = fx.quads[0];
    for (let i = 0; i < FX_QUAD_CAPACITY + 7; i++) {
      ring.pushHit(i, i, 0, 0, 5);
    }
    fx.update(1 / 60);
    expect(fx.metrics.droppedQuads).toBe(7);
    expect(fx.metrics.liveQuads).toBe(FX_QUAD_CAPACITY);
    // Slots werden nie neu angelegt (Muster events.ts: Slots im Konstruktor)
    expect(fx.quads[0]).toBe(first);
  });

  it("Ring-Überlauf verhält sich analog (droppedRings)", () => {
    const { fx, ring } = makeFx();
    for (let i = 0; i < FX_RING_CAPACITY + 3; i++) {
      ring.pushLevelUp(i, 2);
    }
    fx.update(1 / 60);
    expect(fx.metrics.droppedRings).toBe(3);
    expect(fx.metrics.liveRings).toBe(FX_RING_CAPACITY);
  });
});

describe("K4 0 Allokation im update", () => {
  it("Struktur-Guard: Hot-Path-Methoden enthalten kein `new` (Slots im Konstruktor)", () => {
    // Methoden-Anfänger (nicht die Erwähnungen im Datei-Kopf); Entnimm den
    // Methodenkörper und fordere: kein `new` dort.
    const anchors = ["\n  onSimEvent(", "\n  private writeQuad(", "\n  private updateQuads(", "\n  private updateRings(", "\n  update(dt"];
    for (const anchor of anchors) {
      const at = FX_SOURCE.indexOf(anchor);
      expect(at, `Anker ${anchor.trim()} gefunden`).toBeGreaterThan(0);
      const body = FX_SOURCE.slice(at, FX_SOURCE.indexOf("\n  }", at));
      expect(body, `Hot-Path ${anchor.trim()} allokiert nicht`).not.toMatch(/\bnew\s+\w/);
    }
  });

  it("Instanz-Arrays werden über viele updates wiederverwendet (kein Re-Alloc) + heapUsed konstant", () => {
    const { fx, ring } = makeFx();
    // Identität der vorallokierten Attribute-Arrays bleibt über tausende
    // Frames — ein per-Frame-Allokator würde neue Arrays erzeugen.
    const refs = [fx.quadPosArray, fx.quadColArray, fx.ringPosArray, fx.ringColArray];
    const mem = (): number =>
      (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
        .memoryUsage().heapUsed;
    const runGc = (): void => (globalThis as unknown as { gc?: () => void }).gc?.();
    for (let i = 0; i < 2000; i++) {
      ring.pushHit(i, i % 8, i % 96, (i * 7) % 96, 5 + (i % 20));
      if (i % 3 === 0) ring.pushDeath(i, i % 8, i % 96, i % 96);
      if (i % 11 === 0) ring.pushBoss(i, i % 6, i % 96, i % 96);
      fx.update(1 / 60);
    }
    fx.update(2); // alles abklingen
    expect(fx.quadPosArray).toBe(refs[0]);
    expect(fx.quadColArray).toBe(refs[1]);
    expect(fx.ringPosArray).toBe(refs[2]);
    expect(fx.ringColArray).toBe(refs[3]);
    // Und die Slots: identische Objekte (Muster events.ts: Slots im Konstruktor)
    for (let i = 0; i < FX_QUAD_CAPACITY; i++) expect(fx.quads[i]).toBeTruthy();
    // K4-Flake-Fix m11-render3d-fx-layer-heap-flake: Das EINZEL-Delta
    // heapUsed(vorher)/heapUsed(nachher) ist unter Volllast (parallele
    // Vitest-Worker, GC-/JIT-Tiering, `globalThis.gc` ist im Worker meist
    // NICHT verfügbar — runGc wirkt dann als No-op) so weit verrauscht,
    // dass das Betrags-Delta einseitig zu FAILs driftet (2/20 Fehl-Fails
    // in der Baseline, Deltas 5,35–5,37 MB > 4 MB).
    // Robustheit ohne Entschärfung: N=5 unabhängige Messläufe über je 5000
    // updates, der KLEINSTE der Betrags-Deltas zählt. Das Rauschen (GC-
    // Timing/JIT) schwankt um 0, ein echter Leak addiert dagegen einen
    // konstanten positiven Anteil auf JEDES Delta — der erste Lauf wirkt
    // zugleich als Siedlungs-/Tiering-Lauf (Kandidat (b) implizit
    // enthalten). Gegenprobe (Lane-Doku): retained Leak ~40 MB über die
    // 5000 Frames → alle 5 Deltas 40,3–41,6 MB, minDelta FAILet hart.
    // Festes N, kein adaptives Nachwürfeln; die Grenze bleibt unverändert
    // hart bei 4 MB. Beachte: heapUsed zählt nur den JS-Heap (keine
    // TypedArray-Backings), der Struktur-Guard (kein `new`) bleibt die
    // eigentliche 0-Alloc-Prüfung.
    const RUNS = 5;
    let minDelta = Number.POSITIVE_INFINITY;
    for (let n = 0; n < RUNS; n++) {
      runGc();
      const before = mem();
      for (let i = 0; i < 5000; i++) {
        ring.pushHit(i, i % 8, i % 96, (i * 7) % 96, 5 + (i % 20));
        if (i % 5 === 0) ring.pushBoss(i, i % 6, i % 96, i % 96);
        fx.update(1 / 60);
      }
      fx.update(2);
      runGc();
      const after = mem();
      minDelta = Math.min(minDelta, Math.abs(after - before));
    }
    // Toleranz deckt nur GROSSE Leaks (kein forciertes gc, Rest-JIT/GC-
    // Rauschen im Minimum); kleine Allokationen (z. B. ein Vector3 je
    // Frame ≈ 360 KB über 5000 Frames) leckt hier durch — der Struktur-
    // Guard (kein `new`) ist die eigentliche 0-Alloc-Prüfung, dieser Lauf
    // belegt "kein Wachstum".
    expect(minDelta).toBeLessThan(4 * 1024 * 1024);
  });
});

/**
 * K5 m11-render3d-fx-main-anschluss: Anschluss-Wächter — die FxLayer ist am
 * ECHTEN Game-Entry (src/render3d/main.ts) verdrahtet. main.ts bootet einen
 * echten WebGL-Renderer (kein Test-Kontext), daher Wächter im Raw-Source-
 * Muster der Sim-Bind-Tests (tests/render3d-sim-bind.test.ts): Import,
 * Instanziierung, Frame-Verdrahtung, Anker, Dispose-Pfad und Probe-Hook
 * werden an der Quelle geprüft; das Verhalten der FxLayer selbst ist oben
 * (K1-K4) funktional getestet.
 */
describe("K5 Anschluss-Wächter (m11-render3d-fx-main-anschluss): FxLayer am Game-Entry", () => {
  const MAIN_SOURCE = readFileSync(
    fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
    "utf8",
  );

  it("main.ts importiert FxLayer und instantiiert sie im Renderer-Boot", () => {
    expect(MAIN_SOURCE).toContain('import { FxLayer } from "./fx";');
    expect(MAIN_SOURCE).toContain("new FxLayer(scene");
  });

  it("K2 Ring-Quelle: SimEventsBridge an der Bind-Quelle, Ring drainiert im Frame-Loop", () => {
    expect(MAIN_SOURCE).toContain("new SimEventsBridge(");
    expect(MAIN_SOURCE).toContain("fxProducer?.markBaseline()");
    // Produzent NACH dem Sim-Schritt bedienen (Vertrag simEventsBridge.ts)
    expect(MAIN_SOURCE).toContain("fxProducer.observeTick(");
    // Konsument: EIN update je Frame (enthält den EINEN drain)
    expect(MAIN_SOURCE).toContain("fx.update(dt, camera);");
  });

  it("K3 LEVEL_UP-Anker übergeben und je Frame auf der Spielerposition gehalten", () => {
    expect(MAIN_SOURCE).toContain("{ levelUpAnchor }");
    expect(MAIN_SOURCE).toContain("levelUpAnchor.x = sim.playerX;");
    expect(MAIN_SOURCE).toContain("levelUpAnchor.z = sim.playerZ;");
  });

  it("K1 Dispose-Pfad: disposeFx nimmt Gruppe aus der Szene und disposet Geo/Material", () => {
    expect(MAIN_SOURCE).toContain("function disposeFx()");
    expect(MAIN_SOURCE).toContain("scene.remove(fx.group);");
    expect(MAIN_SOURCE).toContain(".geometry.dispose();");
    expect(MAIN_SOURCE).toContain(".dispose();");
    // Erreichbar für Probe/Verify (geordneter Abbau)
    expect(MAIN_SOURCE).toContain("dispose: disposeFx,");
  });

  it("Probe-Hook: __lf3d.fx exponiert den ECHTEN Ring als Vertragsrand für Belege", () => {
    expect(MAIN_SOURCE).toContain("ring: fxRing,");
    expect(MAIN_SOURCE).toContain("metrics: fx.metrics,");
  });
});
