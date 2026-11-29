/**
 * Lane m11-render3d-elite-rim-chaos (K4): Elite-Rim unter MASSENBEDINGUNGEN.
 *
 * Belegt (Pins, alle deterministisch — kein RNG im Layer, feste dt-Folgen):
 * 1. Dichte-Kurve `eliteRimDensityScale` ist rein + deterministisch: identisch
 *    0 bis DENSITY_START, linear dazwischen, GEBREMST ab DENSITY_FULL; gleiche
 *    Eingabe → identische Ausgabe (Bitgleichheit zweier Aufruf-Serien).
 * 2. Kurve wirkt im Layer bei 458 Gegnern: wirksame Silhouetten-Größe
 *    (iPos.w) = 0.85 × Legacy-Größe, wirksames Puls-Minimum 0.94
 *    (1 − (1−0.85)·0.4) — Band schmaler + Puls gedämpft, Intensität unberührt.
 * 3. Chaos-Masse: 500 Slots / 13 Elites → GENAU 13 Instanzen (kein Leck in
 *    Nicht-Elite-Slots), isEliteSlot findet genau die 13 markierten Slots.
 * 4. Keine Leichen unter Dichte: 3 Elites sterben → Fade-Out über
 *    ELITE_RIM_TTL_S → Slots FREI, Instanzen 13 → 10 (TTL-Vertrag bei Masse).
 * 5. Determinismus bei Masse: zwei Layer, identisches 458-Gegner-Szenario,
 *    feste dt-Folge → fade- UND Positions-Arrays byte-gleich.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ENEMY_FLAGS, ENEMY_SOA_CAPACITY } from "../src/sim/state";
import type { EnemyCoreArrays } from "../src/sim/view";
import {
  ELITE_RIM_DENSITY_FULL,
  ELITE_RIM_DENSITY_GAIN_MUL,
  ELITE_RIM_DENSITY_PULSE_AMP_MUL,
  ELITE_RIM_DENSITY_START,
  ELITE_RIM_PULSE_MIN,
  ELITE_RIM_TTL_S,
  EliteRimLayer,
  eliteRimDensityScale,
  isEliteSlot,
} from "../src/render3d/eliteRim";

/** Struktureller Fake der SoA-Sicht (Muster tests/render3d-elite-rim.test.ts). */
interface FakeCore extends EnemyCoreArrays {
  alive(i: number): void;
  kill(i: number): void;
}

/** Masse-Fake: `count` Slots, die ersten `eliteCount` geradzahligen Slots sind Elites. */
function makeFakeCore(count: number, eliteCount: number, seed = 90210): FakeCore {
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
  for (let k = 0; k < eliteCount; k++) {
    flags[k * 2] = ENEMY_FLAGS.alive | ENEMY_FLAGS.elite;
  }
  return {
    capacity: cap,
    count,
    x, y, vx, vy, hp, type, frame, facing, flags,
    alive(i: number): void { flags[i] = (flags[i] | ENEMY_FLAGS.alive) as number; },
    kill(i: number): void { flags[i] = (flags[i] & ~ENEMY_FLAGS.alive) as number; },
  } as FakeCore;
}

/** Silhouetten-Modus (wie Bind-Pfad): Fake-Atlas, Höhen wie ELITE_RIM_TYPE_HEIGHT. */
function makeLayer(core: FakeCore): EliteRimLayer {
  const scene = new THREE.Scene();
  return new EliteRimLayer(scene, core, {
    atlas: {
      texture: new THREE.Texture(),
      blocks: 4,
      blockForType: (t: number) => t % 4,
    },
  });
}

describe("K2 Dichte-Kurve: rein, deterministisch, geklemmt", () => {
  it("identisch unter DENSITY_START, Konstanten ab DENSITY_FULL, linear dazwischen", () => {
    expect(ELITE_RIM_DENSITY_START).toBe(120);
    expect(ELITE_RIM_DENSITY_FULL).toBe(320);
    expect(ELITE_RIM_DENSITY_GAIN_MUL).toBe(0.85);
    expect(ELITE_RIM_DENSITY_PULSE_AMP_MUL).toBe(0.4);
    expect(eliteRimDensityScale(0).gainMul).toBe(1);
    expect(eliteRimDensityScale(0).pulseAmpMul).toBe(1);
    expect(eliteRimDensityScale(ELITE_RIM_DENSITY_START).gainMul).toBe(1);
    expect(eliteRimDensityScale(ELITE_RIM_DENSITY_FULL).gainMul).toBe(0.85);
    expect(eliteRimDensityScale(458).gainMul).toBe(0.85); // geklemmt (K1-Szenario)
    expect(eliteRimDensityScale(458).pulseAmpMul).toBe(0.4);
    // Linearität: Mitte zwischen START und FULL = Mittelwert der Muls
    const mid = (ELITE_RIM_DENSITY_START + ELITE_RIM_DENSITY_FULL) / 2;
    expect(eliteRimDensityScale(mid).gainMul).toBeCloseTo((1 + 0.85) / 2, 12);
    expect(eliteRimDensityScale(mid).pulseAmpMul).toBeCloseTo((1 + 0.4) / 2, 12);
  });

  it("deterministisch: zwei Aufruf-Serien liefern bitgleiche Werte", () => {
    const counts = [0, 60, 119, 120, 200, 319, 320, 458, 1024];
    const a = counts.map((c) => ({ ...eliteRimDensityScale(c) }));
    const b = counts.map((c) => ({ ...eliteRimDensityScale(c) }));
    for (let i = 0; i < counts.length; i++) {
      expect(b[i].gainMul).toBe(a[i].gainMul);
      expect(b[i].pulseAmpMul).toBe(a[i].pulseAmpMul);
    }
  });

  it("Intensität wird bewusst NICHT skaliert (K1-Sweep-Befund)", () => {
    // Die Kurve hat keinen Intensitäts-Hebel — nur gainMul + pulseAmpMul.
    const out = eliteRimDensityScale(458);
    expect(Object.keys(out).sort()).toEqual(["gainMul", "pulseAmpMul"]);
  });
});

describe("K2/K3 Kurve wirkt im Layer (458-Gegner-Chaos)", () => {
  it("iPos.w = 0.85 × Legacy-Größe; wirksames Puls-Minimum 0.94", () => {
    const core = makeFakeCore(458, 13);
    const legacy = makeLayer(core);
    legacy.densityEnabled = false;
    const scaled = makeLayer(core);
    scaled.densityEnabled = true;
    for (let f = 0; f < 24; f++) {
      legacy.update(1 / 60);
      scaled.update(1 / 60);
    }
    expect(scaled.metrics.instances).toBe(13);
    expect(legacy.metrics.instances).toBe(13);
    const lp = (legacy as unknown as { pos: THREE.InstancedBufferAttribute }).pos.array as Float32Array;
    const sp = (scaled as unknown as { pos: THREE.InstancedBufferAttribute }).pos.array as Float32Array;
    for (let k = 0; k < 13; k++) {
      const legacySize = lp[k * 4 + 3];
      const scaledSize = sp[k * 4 + 3];
      expect(scaledSize).toBeCloseTo(legacySize * ELITE_RIM_DENSITY_GAIN_MUL, 5);
    }
    // Wirksames Puls-Minimum: 1 − (1 − params.pulseMin) · pulseAmpMul
    const uniforms = (scaled as unknown as { uniforms: Record<string, { value: number }> }).uniforms;
    const legacyU = (legacy as unknown as { uniforms: Record<string, { value: number }> }).uniforms;
    expect(legacyU.uPulseMin.value).toBeCloseTo(ELITE_RIM_PULSE_MIN, 12);
    expect(uniforms.uPulseMin.value).toBeCloseTo(1 - (1 - ELITE_RIM_PULSE_MIN) * ELITE_RIM_DENSITY_PULSE_AMP_MUL, 12);
    expect(uniforms.uPulseMin.value).toBeCloseTo(0.94, 12);
    // Intensitäts-Uniform unberührt (K1-Sweep: Intensität ist kein Dichte-Hebel)
    expect(uniforms.uIntensity.value).toBe(legacyU.uIntensity.value);
  });
});

describe("K4 Masse-Verträge (500 Slots / 13 Elites)", () => {
  it("genau 13 Instanzen; isEliteSlot findet genau die 13 markierten Slots", () => {
    const core = makeFakeCore(500, 13);
    let marked = 0;
    for (let i = 0; i < 500; i++) if (isEliteSlot(core.flags, i)) marked++;
    expect(marked).toBe(13);
    const layer = makeLayer(core);
    for (let f = 0; f < 12; f++) layer.update(1 / 60);
    expect(layer.metrics.instances).toBe(13);
    expect(layer.metrics.active).toBe(13);
    expect(layer.metrics.fading).toBe(0);
  });

  it("keine Leichen unter Dichte: 3 Elites sterben → nach TTL Slots FREI, 13 → 10", () => {
    const core = makeFakeCore(500, 13);
    const layer = makeLayer(core);
    for (let f = 0; f < 12; f++) layer.update(1 / 60); // Fade-In
    expect(layer.metrics.instances).toBe(13);
    // 3 Elites sterben (Slots 0, 2, 4)
    core.kill(0);
    core.kill(2);
    core.kill(4);
    // Fade-Out läuft über die TTL (0.3 s = 18 Frames à 1/60; +2 Frames Puffer
    // gegen Float-Rest in der wiederholten Subtraktion)
    for (let f = 0; f < 20; f++) layer.update(1 / 60);
    expect(layer.metrics.fading).toBe(0);
    expect(layer.metrics.instances).toBe(10);
    expect(layer.metrics.active).toBe(10);
    for (const i of [0, 2, 4]) {
      expect(layer.state[i]).toBe(0); // SLOT_FREE — keine Leichen
      expect(layer.fade[i]).toBe(0);
    }
  });

  it("Determinismus bei Masse: zwei Layer, feste dt-Folge → byte-gleiche Arrays", () => {
    const a = makeLayer(makeFakeCore(458, 13));
    const b = makeLayer(makeFakeCore(458, 13));
    for (let f = 0; f < 120; f++) {
      a.update(1 / 60);
      b.update(1 / 60);
    }
    // Ein Elite stirbt mitten in der Folge — auch der Fade-Out muss bitgleich laufen
    for (const core of [a, b]) {
      (core as unknown as { core: FakeCore }).core.kill(6);
    }
    for (let f = 0; f < 40; f++) {
      a.update(1 / 60);
      b.update(1 / 60);
    }
    // Byte-Gleichheit über die Roh-Buffer (TypedArrays, kein Buffer nötig)
    expect(new Uint8Array(b.fade.buffer)).toEqual(new Uint8Array(a.fade.buffer));
    expect(new Uint8Array((b as unknown as { pos: THREE.InstancedBufferAttribute }).pos.array.buffer))
      .toEqual(new Uint8Array((a as unknown as { pos: THREE.InstancedBufferAttribute }).pos.array.buffer));
    expect(new Uint8Array(b.state.buffer)).toEqual(new Uint8Array(a.state.buffer));
  });
});
