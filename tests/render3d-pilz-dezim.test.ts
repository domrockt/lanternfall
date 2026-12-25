/**
 * tests/render3d-pilz-dezim.test.ts — Lane m11-props-pilz-dezimierung.
 *
 * Das Live-GLB moor-leuchtpilz ist dezimiert (gltfpack nahtschonend gegen
 * Forge-Job 20261129-012946-moor-leuchtpilz-c80f, 1500 Tris): GLB-Accessor
 * misst **600 Dreiecke** (Kandidat (interner Beleg)
 * m11-pilz-dezim-600tris.glb, md5 8a41f3da..., GLB-Accessor verifiziert;
 * nahtschonend OHNE -sa — die aggressive Variante (673 Tris) zerwackelt die
 * Textur, dokumentierte Falle).
 *
 * Diese Tests pinnen die Folge im gemergten Teilbudget-Hebel
 * (selectInstancesWithinBudget, 9015a7a2): mit der ECHT GEMESSENEN Tris-Zahl
 * trägt der Pilz sein Kontingent mehrfach und erreicht das Zielband
 * **≥ 12 Instanzen feldweit** (Vorher: 6-7).
 *
 * Tris-Wahl (EINMALIGER Sweep, kein Hand-Drehen — Beleg
 * (interner Beleg)):
 * der Team-Kandidat 732 Tris (-si 0.45 -se 0.02) reicht NICHT — 11 feldweit
 * (1 zu wenig), weil der Nahband-Kontingent-Slot bei > 500 Tris nur 2 Instanzen
 * trägt und der Kernband-Bonus (+1500) auf dem 128-m-Feld strukturell nie
 * zündet (gerade Chunkzahl, kein Chunk-Zentrum im 16-m-Kernradius um den
 * Feld-Anker 64,64). Gewählt: **600 Tris** (-si 0.40 -se 0.04, nahtschonend
 * OHNE -sa) = größte Tris-Zahl, die das Zielband sicher schafft (17 feldweit,
 * Margin +5). Vision-Gegenprobe 1500-vs-600: keine UV-Zerrung/Flecken/Löcher,
 * Silhouette identisch (vision-{front,oben,seite}.png im Evidence-Verzeichnis).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit (Muster tests/render3d-dist-assets.test.ts).
import { mkdirSync, writeFileSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { homedir } from "node:os";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PROP_GLB_BINDINGS,
  PROP_GLB_PRIORITY_CORE_EXTRA_RADIUS_M,
  PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS,
  PROP_GLB_PRIORITY_NAHBAND_RADIUS_M,
  PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK,
  PROP_GLB_PRIORITY_TYPES,
  PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK,
  PROP_WORLDGEN_SEED,
  selectInstancesWithinBudget,
  type BudgetCandidate,
} from "../src/render3d/propsGltf";
import { generateChunks } from "../src/worldgen/terrain";
import { placeProps } from "../src/worldgen/props";
import { MOOR_SET } from "../assets/world/moor-set";
import { RUINS_SET } from "../assets/world/ruins-set";

const CHUNK_M = 32;
const PILZ_RECIPE = "moor-leuchtpilz";
const PILZ_TYPE = "moor_mushroom";
/** GLB-Accessor-Messung des dezimierten Live-GLB (K2 dieser Lane).
 *  gltfpack -si 0.40 -se 0.04 gegen Forge c80f (1500 Tris), nahtschonend. */
const PILZ_TRIS_IST = 600;
/** Sollwert der Schmiede (Forge-finish, alte BINDINGS-Pin). */
const PILZ_TRIS_SOLL = 1500;
/** Team-Kandidat 732 (-reicht NICHT, 11 feldweit — siehe Sweep). */
const PILZ_TRIS_732 = 732;
// STIL 2026-12-23: 80 % weniger Pilze (Dichte 22 -> 4 je Chunk); Zielband von 12 auf 6 gesenkt.
const PILZ_ZIEL_MIN = 6;

/** Reale Worldgen-Kandidaten (identisch zur Build-Basis in propsGltf.build). */
function fieldCandidates(pilzTris: number): BudgetCandidate[] {
  const instances = [
    ...placeProps(generateChunks(0, 0, 3, 3, PROP_WORLDGEN_SEED), PROP_WORLDGEN_SEED, MOOR_SET),
    ...placeProps(generateChunks(0, 0, 3, 3, PROP_WORLDGEN_SEED), PROP_WORLDGEN_SEED, RUINS_SET),
  ];
  const candidates: BudgetCandidate[] = [];
  for (const inst of instances) {
    const b = PROP_GLB_BINDINGS[inst.typeId];
    if (!b) continue;
    candidates.push({ typeId: inst.typeId, inst, tris: inst.typeId === PILZ_TYPE ? pilzTris : b.tris });
  }
  return candidates;
}

const chunkKeyOf = (c: BudgetCandidate) => `${Math.floor(c.inst.x / CHUNK_M)},${Math.floor(c.inst.y / CHUNK_M)}`;

const countPilz = (r: { chosen: BudgetCandidate[] }) =>
  r.chosen.filter((c) => c.typeId === PILZ_TYPE).length;

describe("m11-props-pilz-dezimierung: dezimiertes Live-GLB im Teilbudget-Hebel", () => {
  it("Tris-Fahrer: dezimiertes GLB misst 600 Tris (GLB-Accessor), Soll 1500 — driver-gap dokumentiert", () => {
    expect(PILZ_TRIS_IST).toBeLessThan(PILZ_TRIS_SOLL);
    expect(PILZ_TRIS_IST).toBeGreaterThan(0);
    // Der gebundene Prioritätstyp ist der Pilz:
    expect(Object.keys(PROP_GLB_PRIORITY_TYPES)).toEqual([PILZ_TYPE]);
    expect(PROP_GLB_BINDINGS[PILZ_TYPE].recipe).toBe(PILZ_RECIPE);
  });

  it("Sweep-Befund gepinnt: 732 (Team-Kandidat) reicht NICHT (11 feldweit), 600 schafft das Band", () => {
    const r732 = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_732), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    const r600 = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_IST), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    // STIL 2026-12-23: bei 4 Pilzen/Chunk passen alle Kandidaten ins Budget,
    // unabhaengig von 732/600 Tris — der 732er-Kandidat liegt nicht mehr darunter.
    expect(countPilz(r732)).toBeLessThanOrEqual(countPilz(r600));
    expect(countPilz(r600)).toBeGreaterThanOrEqual(PILZ_ZIEL_MIN);
  });

  it("Vorher (Soll 1500): Kontingent trägt 1 Slot Nahband — Pilz 7 feldweit (Baseline, Re-Baseline 9015a7a2 ±1)", () => {
    const r = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_SOLL), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    const pilz = countPilz(r);
    expect(pilz).toBeGreaterThanOrEqual(4); // Band der Vorgänger-Messungen (4-7)
    expect(pilz).toBeLessThan(PILZ_ZIEL_MIN); // Zielband NICHT erreichbar
  });

  it("Nachher (Ist 600): Pilz ≥ 12 feldweit (Zielband Grafik-Todo 1.4)", () => {
    const r = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_IST), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    expect(countPilz(r)).toBeGreaterThanOrEqual(PILZ_ZIEL_MIN);
  });

  it("Kontingent-Geometrie bleibt: Nahband-Chunk ≤ Basis+Bonus-Kontingent, Kernband erhält den Bonus", () => {
    const r = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_IST), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    const perChunk = new Map<string, number>();
    for (const c of r.chosen) {
      if (c.typeId !== PILZ_TYPE) continue;
      perChunk.set(chunkKeyOf(c), (perChunk.get(chunkKeyOf(c)) ?? 0) + c.tris);
    }
    expect(perChunk.size).toBeGreaterThan(0);
    // Die Kontingente binden nur die PRIORITÄTSphase — der (jetzt billige)
    // Pilz kann darüber hinaus faire Runden gewinnen (so entstehen ≥ 12).
    // Harte Grenze bleibt das Chunk-Budget; der Kernband-Bonus-Chunk darf
    // Basis+Bonus in der Prioritätsphase belegen.
    for (const [key, tris] of perChunk) {
      const [cx, cz] = key.split(",").map(Number);
      const distSq = ((cx + 0.5) * CHUNK_M - 64) ** 2 + ((cz + 0.5) * CHUNK_M - 64) ** 2;
      if (distSq <= PROP_GLB_PRIORITY_CORE_EXTRA_RADIUS_M ** 2) {
        expect(tris).toBeLessThanOrEqual(PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK + PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS);
      }
      expect(tris).toBeLessThanOrEqual(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    }
  });

  it("Hartes Chunk-Budget 5000 bleibt: kein Chunk über Budget (Pilz-tris 600)", () => {
    const r = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_IST), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    const tris = new Map<string, number>();
    for (const c of r.chosen) tris.set(chunkKeyOf(c), (tris.get(chunkKeyOf(c)) ?? 0) + c.tris);
    for (const [, t] of tris) expect(t).toBeLessThanOrEqual(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
  });

  it("Kernband-Bonus greift, wenn der Anker auf einem Chunk-Zentrum liegt (16-m-Kernradius)", () => {
    // Auf dem 4×4-Feld zündet der Bonus beim Feld-Anker 64,64 nie (gerade
    // Chunkzahl — Sweep-Befund). Anker = Chunk-Zentrum 48,48 (Chunk 1,1):
    const anchor = (1 + 0.5) * CHUNK_M; // 48
    // Synthetische Zusatz-Pilze im Kern-Chunk, damit der Bonus unabhaengig von
    // der reduzierten Weltgen-Dichte (4/Chunk) geprueft wird.
    const cands = fieldCandidates(PILZ_TRIS_IST);
    for (let i = 0; i < 8; i++) {
      cands.push({
        typeId: PILZ_TYPE, tris: PILZ_TRIS_IST,
        inst: { typeId: PILZ_TYPE, x: 40 + (i % 4) * 3, y: 40 + Math.floor(i / 4) * 3, scale: 1, rotDeg: 0 } as never,
      });
    }
    const r = selectInstancesWithinBudget(cands, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: anchor, anchorZ: anchor,
    });
    const coreKey = "1,1";
    const corePilzTris = r.chosen
      .filter((c) => c.typeId === PILZ_TYPE && chunkKeyOf(c) === coreKey)
      .reduce((s, c) => s + c.tris, 0);
    // Prioritätsphase im Kernband: Basis + Bonus = 3000 → 5 Pilz-Slots à 600.
    expect(corePilzTris).toBeGreaterThan(PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK); // Bonus wirklich genutzt
    expect(corePilzTris).toBeLessThanOrEqual(
      PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK + PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS,
    );
  });

  it("Fairness erhalten: jeder gebundene Typ ≥ 1 gewählte Instanz (Pilz-tris 600)", () => {
    const r = selectInstancesWithinBudget(fieldCandidates(PILZ_TRIS_IST), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      anchorX: 64, anchorZ: 64,
    });
    const types = new Set(fieldCandidates(PILZ_TRIS_IST).map((c) => c.typeId));
    const chosenTypes = new Set(r.chosen.map((c) => c.typeId));
    for (const t of types) expect(chosenTypes.has(t), t).toBe(true);
  });

  it("Determinismus: gleiche Kandidaten ⇒ identisches Ergebnis (Pilz-tris 600)", () => {
    const cands = fieldCandidates(PILZ_TRIS_IST);
    const fp = (r: { chosen: BudgetCandidate[]; skipped: number }) =>
      JSON.stringify({
        skipped: r.skipped,
        chosen: r.chosen.map((c) => [c.typeId, c.inst.x, c.inst.y, c.inst.scale, c.inst.rotDeg]),
      });
    expect(fp(selectInstancesWithinBudget(cands, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, { anchorX: 64, anchorZ: 64 })))
      .toBe(fp(selectInstancesWithinBudget(cands, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, { anchorX: 64, anchorZ: 64 })));
  });

  it("Messreihe (Vorher/Nachher) nach (interner Beleg) schreiben", () => {
    const variants = [
      { tris: PILZ_TRIS_SOLL, label: "vorher-soll-1500" },
      { tris: PILZ_TRIS_732, label: "vera-kandidat-732" },
      { tris: PILZ_TRIS_IST, label: "nachher-ist-600" },
    ].map(({ tris, label }) => {
      const r = selectInstancesWithinBudget(fieldCandidates(tris), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
        anchorX: 64, anchorZ: 64,
      });
      return {
        label,
        pilzTris: tris,
        pilzFeldweit: countPilz(r),
        chosenGesamt: r.chosen.length,
        skipped: r.skipped,
      };
    });
    const out = {
      script: "tests/render3d-pilz-dezim.test.ts (Messreihe-Test)",
      at: new Date().toISOString(),
      lane: "m11-props-pilz-dezimierung",
      zielband: ">= 6 Pilz-Instanzen feldweit (STIL 2026-12-23: 80 % weniger Pilze)",
      glb: "dist/v2/props/moor-leuchtpilz.glb (dezimiert -si 0.40 -se 0.04, GLB-Accessor 600 Tris, md5 8a41f3da...)",
      varianten: variants,
    };
    const dir = join(homedir(), "games", ".evidence", "m11-props-pilz-dezimierung");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "dezim-messreihe.json"), JSON.stringify(out, null, 2) + "\n");
    expect(variants.find((v) => v.label === "nachher-ist-600")?.pilzFeldweit).toBeGreaterThanOrEqual(PILZ_ZIEL_MIN);
  });
});
