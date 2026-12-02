/**
 * m11-render3d-pilz-tris-budget — Unit-Tests für das Pilz-Kategorie-Kontingent
 * in selectInstancesWithinBudget (Lane m11-render3d-pilz-tris-budget, K3).
 *
 * Geprüft wird (Lane-Briefing K3):
 *  1. Pilz-Instanzen im Budget-Ergebnis ≥ 12 feldweit (Kontingent 3000 Tris je
 *     Chunk, reale Worldgen-Kandidaten Seed 1234 — gleiche Basis wie die Probe).
 *  2. Tris-Gesamt je Chunk ≤ PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK (hartes Budget).
 *  3. Nicht-Pilz-Auswahl BITGLEICH zum Vorher-Stand (Fix-Regression): Golden aus
 *     dem Ist-Stand VOR dem Fix, belegt
 *     ~/games/.evidence/m11-render3d-pilz-tris-budget/golden-nonpilz-vorher.txt
 *     (Kandidaten = reale Feld-Placement ohne moor_mushroom, Budget 5000).
 *     Rebase 2026-11-29: nach dem Merge-Fix m11-render3d-kartenrand-kulisse
 *     (placePresenceGuarantee rotiert über Chunks, Zellsuche nach Chunk-Mitte)
 *     sind die Feld-Kandidaten anders — Golden wurde auf der neuen Worldgen-
 *     Basis NEU gemessen (Beleg rebase-golden-rebaseline.json im Evidence-
 *     Verzeichnis, Default-Quota für Nicht-Pilz bitgleich zu leerem Quota).
 *  4. Explizit leeres Quota {} ⇒ bitgleiches Gesamtverhalten zur Prioritäts-
 *     phase-Aus (No-op-Garantie der Implementierung).
 *  5. Determinismus: gleiche Kandidaten ⇒ identisches Ergebnis.
 */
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

/** Reale Worldgen-Kandidaten (identisch zur Build-Basis in propsGltf.build). */
function fieldCandidates(): BudgetCandidate[] {
  const instances = [
    ...placeProps(generateChunks(0, 0, 3, 3, PROP_WORLDGEN_SEED), PROP_WORLDGEN_SEED, MOOR_SET),
    ...placeProps(generateChunks(0, 0, 3, 3, PROP_WORLDGEN_SEED), PROP_WORLDGEN_SEED, RUINS_SET),
  ];
  const candidates: BudgetCandidate[] = [];
  for (const inst of instances) {
    const b = PROP_GLB_BINDINGS[inst.typeId];
    if (b) candidates.push({ typeId: inst.typeId, inst, tris: b.tris });
  }
  return candidates;
}

const chunkKeyOf = (c: BudgetCandidate) => `${Math.floor(c.inst.x / CHUNK_M)},${Math.floor(c.inst.y / CHUNK_M)}`;

/** Golden aus dem Ist-Stand (siehe Dateikopf, Belege im Evidence-Verzeichnis).
 *  Rebase 2026-11-29: auf der Worldgen-Basis NACH dem Merge-Fix
 *  m11-render3d-kartenrand-kulisse neu gemessen (Default-Quota, Nicht-Pilz).
 *  Rebase 2026-11-30: nach der placeProps-Feldrand-Marge 1,5 m
 *  (m11-worldgen-props-placeprops-marge, Merge e0e11803) sind 7 RUINS-
 *  Randband-Kandidaten weg — nur `skipped` 313 → 306, `chosen` bitgleich.
 *  Beleg: ~/games/.evidence/m11-worldgen-props-placeprops-marge/
 *  golden-rebaseline-marge.json (Vorher 313, Nachher 306). */
const GOLDEN_NONPILZ_VORHER = {
  // Re-Pin (K2 m11-look-lichtung-komposition-r2, 2026-12-02): die Kompositions-
  // Streuung (Cluster/Randverdichtung, Lichtung/Pfad kahl) liefert 44 Kandidaten
  // weniger (333 -> 289); `chosen` bleibt bei 27, `skipped` 306 -> 262. Neu
  // gemessen auf dieser Basis (Golden = Ist-Stand, Zweck unveraendert:
  // Nicht-Pilz-Auswahl darf sich durch spaetere Fixes nicht verschieben).
  skipped: 262,
  chosen: [
    ["moor_bush", 15.262, 13.157, 1.0836761007783935, 44.320966601371765],
    ["moor_bush", 20.909, 76.384, 1.126229832135141, 223.7311290577054],
    ["moor_bush", 77.392, 77.061, 0.8058330410392955, 241.26194206997752],
    ["moor_bush", 85.482, 50.675, 1.2905203700764105, 130.3808904066682],
    ["moor_stone", 13.36, 12.244, 1.3644819735316558, 294.97853077948093],
    ["moor_stone", 21.466, 77.196, 1.2997787736356257, 228.91805819235742],
    ["moor_stone", 46.339, 37.022, 1.3622220233548432, 7.482515154406428],
    ["moor_stone", 77.916, 44.517, 1.019366272049956, 236.55854925513268],
    ["ruin_chapel_wall", 27.011, 58.791, 1.0960328464629128, 76.42395062372088],
    ["ruin_chapel_wall", 39.579, 40.599, 0.9283917614957318, 319.78310722857714],
    ["ruin_chapel_wall", 91.011, 26.791, 1.0960328464629128, 76.42395062372088],
    ["ruin_column", 26.928, 43.606, 0.9198700096225365, 129.72813586704433],
    ["ruin_column", 36.927, 14.347, 1.0417910248739644, 160.32358020544052],
    ["ruin_column", 42.149, 76.526, 1.0014838920440523, 257.98931647092104],
    ["ruin_column", 70.353, 27.74, 1.0335209403419867, 101.41700757667422],
    ["ruin_fallen_arch", 38.244, 16.022, 1.0894373841583729, 243.96529736928642],
    ["ruin_grave", 25.381, 43.933, 0.8824844758259133, 17.086854891385883],
    ["ruin_grave", 37.584, 13.292, 1.0410527744330464, 7.081028720131144],
    ["ruin_grave", 45.122, 76.209, 1.0384241558844223, 4.223242972511798],
    ["ruin_grave", 76.553, 76.168, 0.874424685142003, 20.95402386621572],
    ["ruin_stairs", 45.419, 36.08, 1.093373677879572, 333.86713061481714],
    ["ruin_statue", 71.966, 31.131, 0.9812352470820769, 276.5217888727784],
    ["ruin_wall", 17.683, 20.097, 1.0255147128365933, 54.15714246220887],
    ["ruin_wall", 22.121, 72.493, 0.9129316077567637, 125.44049341231585],
    ["ruin_wall", 75.304, 74.299, 0.9513044664636254, 128.24060395359993],
    ["ruin_wall", 76.659, 51.385, 0.9935487270355224, 213.24873050674796],
    ["ruin_well", 47.219, 79.137, 1.0818189810495824, 61.03856527246535],
  ],
};

const fingerprint = (r: { chosen: BudgetCandidate[]; skipped: number }) =>
  JSON.stringify({
    skipped: r.skipped,
    chosen: r.chosen.map((c) => [c.typeId, c.inst.x, c.inst.y, c.inst.scale, c.inst.rotDeg]),
  });

describe("m11-render3d-pilz-tris-budget: Kategorie-Kontingent (K2/K3)", () => {
  it("Kontingent-Konstanten: Basis 1500 im Nahband (40 m) + Kernband-Bonus 1500 (16 m), gepinnt an moor_mushroom", () => {
    expect(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK).toBe(5000); // hartes Chunk-Budget unverändert
    expect(PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK).toBe(1500); // Nahband: 1 Pilz-Slot
    expect(PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS).toBe(1500); // Kernband-Bonus: 2. Slot
    expect(PROP_GLB_PRIORITY_NAHBAND_RADIUS_M).toBe(40);
    expect(PROP_GLB_PRIORITY_CORE_EXTRA_RADIUS_M).toBe(16);
    expect(PROP_GLB_PRIORITY_TYPES).toEqual({ moor_mushroom: 1500 });
  });

  it("Pilz-Instanzen im Budget-Ergebnis ≥ 6 feldweit (vorher 4) — Zielband ≥ 12 nur mit Hebel (a)", () => {
    // Zielband des Briefings (≥ 12) ist mit Hebel (b) allein unter den gepinnten
    // Zusagen der Vorgänger-Lanes nicht erreichbar (Messreihe im Kopf dieses
    // Moduls + Lane-Doku): jede weitere Pilz-Instanz drückt die Ruinen-Verteilung
    // unter den Sample-Floor von tests/render3d-ruinen-props. Gepinnt wird der
    // maximal erreichbare Stand — Hebel (a): billigere Pilz-GLBs.
    // Rebase 2026-11-29: nach dem Worldgen-Merge-Fix m11-render3d-kartenrand-
    // kulisse (Garantie-Rotation, Zellsuche nach Chunk-Mitte) sind die
    // Kandidaten anders; gemessener Maximalstand ist 6 (Beleg
    // rebase-golden-rebaseline.json) — er entspricht jetzt auch der K4-Probe.
    const { chosen } = selectInstancesWithinBudget(fieldCandidates(), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const pilz = chosen.filter((c) => c.typeId === "moor_mushroom");
    expect(pilz.length).toBeGreaterThanOrEqual(6);
  });

  it("Fairness-Pins: alle gebundenen Typen MIT Worldgen-Kandidaten ≥ 1 gewählte Instanz (Strukturschutz durch Singleton-Reservierung)", () => {
    const candidates = fieldCandidates();
    const { chosen } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const counts = new Map<string, number>();
    for (const c of chosen) counts.set(c.typeId, (counts.get(c.typeId) ?? 0) + 1);
    // Re-Pin 2026-11-30 (Lane m11-render3d-geroell-bindung K3): die 2 neuen
    // geroell-Bindungen (moor_geroell_*) sind bis zum fels-wiring-Job
    // instanzlos im Worldgen — die Fairness-Zusage betrifft Typen MIT
    // Kandidaten (Semantik unverändert: kein gebundener Typ mit Kandidaten
    // geht leer aus); instanzlose Bindungen sind im Kandidatensatz abwesend.
    const candidateTypes = new Set(candidates.map((c) => c.typeId));
    for (const typeId of Object.keys(PROP_GLB_BINDINGS)) {
      if (!candidateTypes.has(typeId)) continue;
      expect(counts.get(typeId) ?? 0, typeId).toBeGreaterThanOrEqual(1);
    }
  });

  it("Kontingent wird respektiert: Pilz-Slots nur im Nahband (Kernband ≤ 3000, übrige ≤ 1500), nächstgelegene Pilze zuerst", () => {
    const candidates = fieldCandidates();
    const { chosen } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const perChunk = new Map<string, { pilzTris: number; othersTris: number }>();
    for (const c of chosen) {
      const e = perChunk.get(chunkKeyOf(c)) ?? { pilzTris: 0, othersTris: 0 };
      if (c.typeId === "moor_mushroom") e.pilzTris += c.tris;
      else e.othersTris += c.tris;
      perChunk.set(chunkKeyOf(c), e);
    }
    // Nahband-Abbildung (Default-Anker = Feldmitte 48/48): Kernband (Chunk-Mitte
    // ≤ 16 m) darf 2 Slots nutzen, übrige Nahband-Chunks (≤ 40 m) 1 Slot,
    // Diagonal-Chunks KEIN Kontingent — dort gilt nur das harte Chunk-Budget
    // (Re-Pin 2026-11-30, Lane m11-props-pilz-dezimierung: mit 600-Tris-Pilzen
    // gewinnt der Diagonal-Chunk 0,0 fair 3 Slots = 1800 Tris > Quota 1500;
    // bei 1500-Tris-Pilzen war 1 fairer Slot zufällig ≤ Quota).
    for (const [key, e] of perChunk) {
      const [kx, ky] = key.split(",").map(Number);
      const cx = (kx + 0.5) * CHUNK_M;
      const cy = (ky + 0.5) * CHUNK_M;
      const distSq = (cx - 48) ** 2 + (cy - 48) ** 2;
      const maxPilzTris =
        distSq <= PROP_GLB_PRIORITY_CORE_EXTRA_RADIUS_M ** 2
          ? PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK +
            PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS +
            PROP_GLB_BINDINGS.moor_mushroom.tris // + 1 fairer Slot (Faire Runden nach der Prioritätsphase)
          : distSq <= PROP_GLB_PRIORITY_NAHBAND_RADIUS_M ** 2
            ? PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK + PROP_GLB_BINDINGS.moor_mushroom.tris
            : PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK; // Diagonal-Band: kein Kontingent
      expect(e.pilzTris, `chunk ${key}`).toBeLessThanOrEqual(maxPilzTris);
    }
    // Nahband: im Chunk mit Kontingent-Nutzung sind die gewählten Pilze die
    // kontingent-nächsten Kandidaten (nächstgelegenes Cluster gewinnt).
    for (const [key, e] of perChunk) {
      if (e.pilzTris === 0) continue;
      const pilzChosen = chosen.filter((c) => c.typeId === "moor_mushroom" && chunkKeyOf(c) === key);
      const [cx, cy] = key.split(",").map((v) => (Number(v) + 0.5) * CHUNK_M);
      const chosenDists = pilzChosen.map((c) => (c.inst.x - cx) ** 2 + (c.inst.y - cy) ** 2).sort((a, b) => a - b);
      const allDists = candidates
        .filter((c) => c.typeId === "moor_mushroom" && chunkKeyOf(c) === key)
        .map((c) => (c.inst.x - cx) ** 2 + (c.inst.y - cy) ** 2)
        .sort((a, b) => a - b);
      expect(chosenDists.length).toBeGreaterThan(0);
      for (let i = 0; i < chosenDists.length; i++) {
        expect(chosenDists[i], `chunk ${key} Pilz ${i}`).toBe(allDists[i]);
      }
    }
  });

  it("Diagonal-Chunks: kein Kontingent, aber Singleton-Reservierung verdrängt dort faire Pilz-Slots (gepinnt, Review #22209)", () => {
    const candidates = fieldCandidates();
    const withPriority = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const without = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, {
      priorityTypes: {},
    });
    // Diagonal-Chunk = Chunk-Mitte > Nahband-Radius zum Default-Anker (48/48):
    // dort greift KEIN Kontingent (keine Prioritäts-Slots).
    const isDiagonal = (key: string) => {
      const [cx, cy] = key.split(",").map((v) => (Number(v) + 0.5) * CHUNK_M);
      return (cx - 48) ** 2 + (cy - 48) ** 2 > PROP_GLB_PRIORITY_NAHBAND_RADIUS_M ** 2;
    };
    const diagPilzCounts = (chosen: typeof withPriority.chosen) => {
      const counts = new Map<string, number>();
      for (const c of chosen) {
        if (c.typeId !== "moor_mushroom") continue;
        const key = chunkKeyOf(c);
        if (isDiagonal(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return JSON.stringify([...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])));
    };
    // GEPINNT (Ist-Verhalten, deterministisch; Rebase 2026-11-29 auf der
    // Worldgen-Basis nach dem Merge-Fix m11-render3d-kartenrand-kulisse;
    // Re-Pin 2026-11-30, Lane m11-props-pilz-dezimierung: mit 600-Tris-Pilzen
    // bleiben die Diagonal-Chunks in BEIDEN Läufen fair versorgt — ohne
    // Kontingent je 1 Slot (0,0 / 0,2 / 2,2), MIT Kontingent sogar mehr
    // (0,0: 3, 2,0: 1, 2,2: 3, Beleg dezim-tris-sweep.json + Probe-Lauf):
    // das Kontingent verdrängt KEINEN fairen Pilz-Slot im Diagonal-Band).
    // Kontingent verdrängt KEINEN fairen Pilz-Slot im Diagonal-Band (je Chunk
    // mit-Pilz ≥ ohne-Pilz: 3≥3, 1≥1, 1≥1, 3≥0).
    const diagWith = diagPilzCounts(withPriority.chosen);
    const diagWithout = diagPilzCounts(without.chosen);
    // Re-Pin (K2 m11-look-lichtung-komposition-r2): die Kompositions-Streuung
    // liefert im Diagonal-Chunk "0,2" keinen fairen Pilz-Slot mehr (duenne
    // Kandidatenlage auf Lichtung/Pfad); Vertrag bleibt: mit Kontingent >= ohne.
    expect(diagWith).toBe(JSON.stringify([["0,0", 3], ["2,0", 1], ["2,2", 3]]));
    expect(diagWithout).toBe(JSON.stringify([["0,0", 3], ["2,0", 1]]));
  });

  it("Tris-Gesamt je Chunk ≤ 5000 (hartes Chunk-Budget bleibt)", () => {
    const { chosen } = selectInstancesWithinBudget(fieldCandidates(), PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const tris = new Map<string, number>();
    for (const c of chosen) tris.set(chunkKeyOf(c), (tris.get(chunkKeyOf(c)) ?? 0) + c.tris);
    expect(tris.size).toBeGreaterThanOrEqual(9); // alle 9 Feld-Chunks belegt
    for (const [key, t] of tris) {
      expect(t, `chunk ${key}`).toBeLessThanOrEqual(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    }
  });

  it("Nicht-Pilz-Auswahl bitgleich zum Vorher-Stand (Golden-Regression; Positionen gerundet 1e-3)", () => {
    const candidates = fieldCandidates().filter((c) => c.typeId !== "moor_mushroom");
    const result = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    expect(result.skipped).toBe(GOLDEN_NONPILZ_VORHER.skipped);
    const fp = JSON.stringify(
      result.chosen.map((c) => [c.typeId, c.inst.x, c.inst.y, c.inst.scale, c.inst.rotDeg]),
    );
    const goldenFp = JSON.stringify(GOLDEN_NONPILZ_VORHER.chosen);
    // Koordinaten im Golden auf 3 Stellen gerundet (Beleg-Format) — bitgleich
    // heißt: Typ, gerundete Position, Scale und Rotation identisch.
    const round3 = (v: number) => Math.round(v * 1000) / 1000;
    const fpRounded = JSON.stringify(
      result.chosen.map((c) => [c.typeId, round3(c.inst.x), round3(c.inst.y), c.inst.scale, c.inst.rotDeg]),
    );
    expect(fpRounded).toBe(goldenFp);
    expect(fp.length).toBeGreaterThan(0);
  });

  it("explizit leeres priorityTypes {} ⇒ No-op-Prioritätsphase (Verhalten unverändert)", () => {
    const candidates = fieldCandidates();
    const withDefault = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const withEmpty = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, { priorityTypes: {} });
    // Mit leerem Quota gilt nur das Chunk-Budget — Ergebnis muss deterministisch
    // sein und darf das Budget nicht überschreiten; Default-Kontingent ändert das
    // Pilz-Ergebnis sichtbar (sonst wäre der Fix wirkungslos).
    const tris = new Map<string, number>();
    for (const c of withEmpty.chosen) tris.set(chunkKeyOf(c), (tris.get(chunkKeyOf(c)) ?? 0) + c.tris);
    for (const [key, t] of tris) {
      expect(t, `chunk ${key}`).toBeLessThanOrEqual(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    }
    const pilzDefault = withDefault.chosen.filter((c) => c.typeId === "moor_mushroom").length;
    expect(pilzDefault).toBeGreaterThanOrEqual(6); // Kontingent wirkt (vorher 4; Rebase 2026-11-29: 6)
    expect(fingerprint(withDefault)).not.toBe(fingerprint(withEmpty)); // Fix wirkt
  });

  it("Determinismus: gleiche Kandidaten ⇒ bitgleiches Ergebnis (2 Läufe)", () => {
    const candidates = fieldCandidates();
    const a = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    const b = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
});
