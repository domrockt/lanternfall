/**
 * tests/render3d-anker-props-jitter.test.ts — Lane m11-render3d-propsgltf-anker-jitter (K4).
 *
 * Zwei belegte Bedarfe an bindingOffsetPosition (propsGltf.ts), Vorher-Belege
 * ~/games/.evidence/m11-render3d-propsgltf-anker-jitter/ (probe-vorher.json,
 * vorher-headless.json):
 *
 * K2 — Ruinen-Landmarks OHNE Jitter: der 2–4-m-Jitter verschob die 4 Anker-
 *      Props (RUIN_LANDMARK_TYPE_IDS) 2,7–4,0 m vom details-Anker weg — im
 *      Nah-Frame am Anker stand teils KEIN Prop ("Wisp am Anker liest sich
 *      ohne Prop nicht"). Der Budget/Culling-Verdacht ist datenbelegt
 *      widerlegt (Singleton-Reservierung wählt 4/4 bei 22/22 Build-Ankern) —
 *      gepinnt als Schutz gegen künftige Budget-Änderungen.
 * K3 — Feldrand-Clamp: gerenderte Positionen werden auf die 1,5-m-Marge
 *      (SSOT worldgen/props.ts) geclampt; vorher 20 Verstöße feldweit
 *      (u. a. ruin_column 126.444/6.353 → 128.003/2.672, Fallback renderte
 *      ruin_fence bei z = 1.176 IN der Wand). Kernband bleibt bitgleich.
 *
 * Fremde Positions-Pins (tests/render3d-ruinen-props.test.ts,
 * tests/render3d-pilz-tris-budget.test.ts) werden hier NICHT berührt —
 * die Tests rechnen ihre Erwartungen über dieselben Funktionen.
 */
import { describe, expect, it, vi } from "vitest";
import { FIELD, FIELD_M, walkableAt } from "../src/render3d/worldfield";
import { placeProps, PROP_FELDRAND_MARGE_M, RUIN_LANDMARK_TYPE_IDS, ruinLandmarks, type PropInstance } from "../src/worldgen/props";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";
import {
  bindingOffsetPosition,
  PROP_GLB_BINDINGS,
  PROP_WORLDGEN_SEED,
  selectInstancesWithinBudget,
} from "../src/render3d/propsGltf";

const LANDMARKS = RUIN_LANDMARK_TYPE_IDS;
const MARGE = PROP_FELDRAND_MARGE_M;

function instanzenFuerSeed(seed: number): PropInstance[] {
  return [...placeProps(FIELD, seed, MOOR_SET), ...placeProps(FIELD, seed, RUINS_SET)];
}

/** Replik des VORHER-Verhaltens (ohne Landmark-Ausnahme, ohne Clamp) — Pin
 *  für den Kernband-Bitgleichheits-Nachweis. Hash 1:1 aus propsGltf.ts. */
function bindingHash(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function bindingHashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function altOffset(typeId: string, x: number, y: number): { x: number; z: number } {
  const s = bindingHashStr(typeId) | 0;
  const angle = bindingHash(s, (x * 100) | 0, (y * 100) | 0) * Math.PI * 2;
  const r = 2 + bindingHash(s ^ 0x5bf03635, (x * 100) | 0, (y * 100) | 0) * (4 - 2);
  const nx = x + Math.cos(angle) * r;
  const nz = y + Math.sin(angle) * r;
  if (!walkableAt(nx, nz)) return { x, z: y };
  return { x: nx, z: nz };
}

describe("bindingOffsetPosition — Anker-Landmarks (K2)", () => {
  it("4 Landmarks stehen OHNE Jitter exakt an der placeProps-Basis (= details-Anker)", () => {
    const insts = instanzenFuerSeed(PROP_WORLDGEN_SEED);
    const anker = ruinLandmarks(insts);
    expect(anker.map((a) => a.typeId).sort()).toEqual([...LANDMARKS].sort());
    for (const a of anker) {
      const p = bindingOffsetPosition(a.typeId, a.x, a.y);
      expect(p.x).toBe(a.x); // bitgleich: kein Jitter
      expect(p.z).toBe(a.y);
    }
    // Und die placeProps-Basis selbst liegt im Marge-Band (placeProps-Garantie):
    for (const a of anker) {
      expect(a.x).toBeGreaterThanOrEqual(MARGE);
      expect(a.y).toBeGreaterThanOrEqual(MARGE);
      expect(a.x).toBeLessThanOrEqual(FIELD_M - MARGE);
      expect(a.y).toBeLessThanOrEqual(FIELD_M - MARGE);
    }
  });

  it("Budget/Culling-Verdacht widerlegt: alle 4 Landmarks bei 22 Build-Ankern gewählt (K2-Pin)", () => {
    const insts = instanzenFuerSeed(PROP_WORLDGEN_SEED);
    const candidates = insts
      .filter((i) => PROP_GLB_BINDINGS[i.typeId])
      .map((i) => ({ typeId: i.typeId, inst: i, tris: PROP_GLB_BINDINGS[i.typeId].tris }));
    const anchors: [number, number][] = [];
    for (let cx = 0; cx < 4; cx++) for (let cy = 0; cy < 4; cy++) anchors.push([(cx + 0.5) * 32, (cy + 0.5) * 32]);
    anchors.push([1, 1], [FIELD_M - 1, 1], [1, FIELD_M - 1], [FIELD_M - 1, FIELD_M - 1], [28.8, 47.5], [101, 48.8]);
    expect(anchors.length).toBe(22);
    for (const [ax, az] of anchors) {
      const { chosen } = selectInstancesWithinBudget(candidates, 5000, { anchorX: ax, anchorZ: az });
      const types = new Set(chosen.map((c) => c.typeId));
      for (const t of LANDMARKS) {
        expect(types.has(t), `Landmark ${t} fehlt bei Build-Anker ${ax},${az}`).toBe(true);
      }
    }
  });

  it("Nicht-Landmarks behalten den 2–4-m-Jitter (Kernband, Erhalt-Pin)", () => {
    const insts = instanzenFuerSeed(PROP_WORLDGEN_SEED).filter(
      (i) => !LANDMARKS.includes(i.typeId)
        && i.x >= 16 && i.x <= FIELD_M - 16 && i.y >= 16 && i.y <= FIELD_M - 16, // Kernband
    );
    expect(insts.length).toBeGreaterThan(20);
    for (const inst of insts) {
      const p = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
      const d = Math.hypot(p.x - inst.x, p.z - inst.y);
      if (d === 0) continue; // walkableAt-Fallback: Offset unverwerfbar → Basis (Alt-Verhalten)
      expect(d).toBeGreaterThanOrEqual(2);
      expect(d).toBeLessThanOrEqual(4);
    }
  });
});

describe("bindingOffsetPosition — Feldrand-Clamp (K3)", () => {
  it("0 gerenderte Positionen außerhalb der 1,5-m-Marge (vorher: 20, Seed 1234)", () => {
    for (const seed of [PROP_WORLDGEN_SEED, 7, 99]) {
      for (const inst of instanzenFuerSeed(seed)) {
        const p = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
        expect(p.x, `${inst.typeId} x=${p.x} (seed ${seed})`).toBeGreaterThanOrEqual(MARGE);
        expect(p.z, `${inst.typeId} z=${p.z} (seed ${seed})`).toBeGreaterThanOrEqual(MARGE);
        expect(p.x, `${inst.typeId} x=${p.x} (seed ${seed})`).toBeLessThanOrEqual(FIELD_M - MARGE);
        expect(p.z, `${inst.typeId} z=${p.z} (seed ${seed})`).toBeLessThanOrEqual(FIELD_M - MARGE);
      }
    }
  });

  it("Repro der Vorgänger-Lane: ruin_column (126.444, 6.353) landet NICHT mehr auf der Wandflucht", () => {
    const insts = instanzenFuerSeed(PROP_WORLDGEN_SEED);
    const col = insts.find((i) => i.typeId === "ruin_column" && Math.abs(i.x - 126.444) < 0.01 && Math.abs(i.y - 6.353) < 0.01);
    expect(col).toBeDefined();
    const p = bindingOffsetPosition(col!.typeId, col!.x, col!.y);
    expect(p.x).toBeLessThanOrEqual(FIELD_M - MARGE); // vorher exakt 128.003
    expect(p.z).toBeGreaterThanOrEqual(MARGE); // vorher 2.672 lag im wallProfile-Band
  });

  it("Kernband-Bitgleich: Positionen, die der Vorher-Code im Band ließ, sind bitgleich", () => {
    let geprueft = 0;
    let geclampt = 0;
    for (const inst of instanzenFuerSeed(PROP_WORLDGEN_SEED)) {
      if (LANDMARKS.includes(inst.typeId)) continue; // K2-Ausnahme separat gepinnt
      const alt = altOffset(inst.typeId, inst.x, inst.y);
      const neu = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
      const altImBand =
        alt.x >= MARGE && alt.x <= FIELD_M - MARGE && alt.z >= MARGE && alt.z <= FIELD_M - MARGE;
      if (altImBand) {
        expect(Object.is(neu.x, alt.x), `${inst.typeId} ${inst.x},${inst.y}`).toBe(true);
        expect(Object.is(neu.z, alt.z), `${inst.typeId} ${inst.x},${inst.y}`).toBe(true);
        geprueft++;
      } else {
        geclampt++;
      }
    }
    expect(geprueft).toBeGreaterThan(200); // Kernband unverändert …
    expect(geclampt).toBeGreaterThan(0); // … Randband tatsächlich geclampt (vorher 20)
  });

  it("Geclampte Position ist begehbar oder Fallback auf die Basis (walkableAt-Vertrag)", () => {
    for (const inst of instanzenFuerSeed(PROP_WORLDGEN_SEED)) {
      const p = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
      const begehbar = walkableAt(p.x, p.z);
      if (!begehbar) {
        expect(p.x).toBe(inst.x);
        expect(p.z).toBe(inst.y);
      }
    }
  });
});

describe("bindingOffsetPosition — Determinismus (K4, 3 Seeds)", () => {
  it("gleicher Seed ⇒ identische Positionen; wiederholte Aufrufe bitgleich", () => {
    for (const seed of [1234, 7, 99]) {
      const a = instanzenFuerSeed(seed).map((i) => bindingOffsetPosition(i.typeId, i.x, i.y));
      const b = instanzenFuerSeed(seed).map((i) => bindingOffsetPosition(i.typeId, i.x, i.y));
      expect(a.length).toBe(b.length);
      for (let k = 0; k < a.length; k++) {
        expect(Object.is(a[k].x, b[k].x)).toBe(true);
        expect(Object.is(a[k].z, b[k].z)).toBe(true);
      }
    }
  });

  it("Feld-Build trägt die Fixe: Landmark-Matrizen an der Basis, 0 Instanzen außerhalb der Marge", async () => {
    vi.stubGlobal("fetch", (() => Promise.resolve(new Response("fehlt", { status: 404 }))) as typeof fetch);
    const { PropFieldGltf } = await import("../src/render3d/propsGltf");
    const field = new PropFieldGltf(FIELD_M / 2, FIELD_M / 2);
    const status = await field.ready;
    // Kein GLB im Test (fetch 404) → alle gebundenen Typen laufen auf den
    // Fallback an DENSELBEN Positionen — die Matrizen tragen trotzdem die Fixe.
    const ankerBasis = new Map(ruinLandmarks(instanzenFuerSeed(PROP_WORLDGEN_SEED)).map((a) => [a.typeId, { x: a.x, z: a.y }]));
    let landmarkGeprueft = 0;
    let total = 0;
    let ausserhalb = 0;
    const m = new (await import("three")).Matrix4();
    const pos = new (await import("three")).Vector3();
    for (const child of field.group.children) {
      const mesh = child as unknown as { isInstancedMesh?: boolean; count: number; getMatrixAt(i: number, m: unknown): void };
      if (!mesh.isInstancedMesh) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.decompose(pos, new (await import("three")).Quaternion(), new (await import("three")).Vector3());
        total++;
        if (pos.x < MARGE || pos.z < MARGE || pos.x > FIELD_M - MARGE || pos.z > FIELD_M - MARGE) ausserhalb++;
        const p = pos.x.toFixed(3);
        const q = pos.z.toFixed(3);
        for (const [typeId, basis] of ankerBasis) {
          if (p === basis.x.toFixed(3) && q === basis.z.toFixed(3)) landmarkGeprueft++;
        }
      }
    }
    // Re-Pin (K2 m11-look-lichtung-komposition-r2): die Kompositions-Streuung
    // duennt Lichtung/Pfad gewollt aus -> weniger gerenderte Instanzen (gemessen
    // 132, vorher >150). Vertrag bleibt: 0 Instanzen ausserhalb der Marge und
    // die 4 Landmarks exakt an der placeProps-Basis.
    expect(total).toBeGreaterThan(120);
    expect(ausserhalb).toBe(0); // Feldrand-Clamp im echten Build-Pfad
    expect(landmarkGeprueft).toBe(4); // 4 Landmarks exakt am details-Anker
    expect(status.ready).toBe(true);
    vi.unstubAllGlobals();
  });
});
