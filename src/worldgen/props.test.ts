import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, SHADOW_HEIGHT_M, TEXEL_DENSITY, type PropSet } from "../../assets/world/prop-set";
import { MOOR_SET } from "../../assets/world/moor-set";
import { RUINS_SET } from "../../assets/world/ruins-set";
import { CELL_WALKABLE, CELL_WATER, CHUNK_SIZE, generateChunk, generateChunks, type ChunkTerrain } from "./terrain";
import { comparePropInstances, MAX_PROPS_PER_CHUNK, placeProps, placePropsForChunk, PROP_DENSITY_CAP_FAKTOR, type PropInstance } from "./props";

const SETS: PropSet[] = [MOOR_SET, RUINS_SET];

describe("worldgen Rezept-Regeln (assets/world)", () => {
  it("jeder Typ hält Dreiecksbudget, Schatten-Regel und Texeldichte ein", () => {
    for (const set of SETS) {
      expect(set.props.length).toBeGreaterThanOrEqual(3);
      for (const r of set.props) {
        expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
        expect(r.castsShadow).toBe(r.heightM > SHADOW_HEIGHT_M);
        expect(r.texelDensity).toBe(TEXEL_DENSITY);
        expect(r.densityPerChunk).toBeGreaterThan(0);
        expect(r.placement.maskOnly).toBe("walkable");
        expect(r.placement.minSpacingM).toBeGreaterThan(0);
        expect(r.placement.scaleJitter[0]).toBeLessThanOrEqual(r.placement.scaleJitter[1]);
        expect(r.forgeDraft.parts.length).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe("worldgen Requisiten-Platzierung (deterministisch, nur begehbar)", () => {
  const field = generateChunks(-1, -1, 3, 3, 4242);

  it("gleicher Seed → identische Instanzliste", () => {
    const a = placeProps(field, 4242, MOOR_SET);
    const b = placeProps(field, 4242, MOOR_SET);
    expect(a.length).toBeGreaterThan(0);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("alle Instanzen liegen auf begehbaren Zellen (nie Wasser/Klippe/Fels)", () => {
    for (const set of SETS) {
      for (const inst of placeProps(field, 99, set)) {
        const cx = Math.floor(inst.x / CHUNK_SIZE);
        const cy = Math.floor(inst.y / CHUNK_SIZE);
        const chunk = field.find((c) => c.cx === cx && c.cy === cy);
        expect(chunk).toBeDefined();
        const lx = Math.floor(inst.x) - cx * CHUNK_SIZE;
        const ly = Math.floor(inst.y) - cy * CHUNK_SIZE;
        expect(chunk!.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
        expect(inst.scale).toBeGreaterThan(0);
      }
    }
  });

  it("Mindestabstand je Typ eingehalten (jittertes Gitter)", () => {
    for (const set of SETS) {
      const all = placeProps(field, 7, set);
      for (const r of set.props) {
        const insts = all.filter((i) => i.typeId === r.id);
        for (let i = 0; i < insts.length; i++) {
          for (let j = i + 1; j < insts.length; j++) {
            const d = Math.hypot(insts[i].x - insts[j].x, insts[i].y - insts[j].y);
            // Gitterzellen überlappen nicht; Jitter ∈ [0.3,0.7]·cell → ≥ 0.55·minSpacing sicher.
            expect(d).toBeGreaterThanOrEqual(0.55 * r.placement.minSpacingM);
          }
        }
      }
    }
  });

  it("Dichte pro Chunk trifft grob das Rezept (Hindernis-Ausfälle eingerechnet)", () => {
    for (const set of SETS) {
      for (const r of set.props) {
        const n = placeProps(field, 5, set).filter((i) => i.typeId === r.id).length;
        const expected = r.densityPerChunk * field.length;
        // Rezepte mit vollem Modell-Budget (≥ 1000, z. B. Schmiede-Landmarks 1500)
        // teilen sich das Chunk-Dreiecksload-Cap (PROP_TRIANGLE_BUDGET_PER_CHUNK,
        // 10000) mit den vorherigen Rezepten der Set-Order und können dadurch
        // hungrig sein (Lane m11-render3d-ruinen-bind K2, Messung seed 5: 0
        // Instanzen trotz Dichte 3) — für sie gilt nur die obere Bandgrenze;
        // die Sichtbarkeit im Render-Feld pinnt tests/render3d-ruinen-bind.test.ts
        // (faire Budget-Auswahl, Seed 1234).
        if (r.triangleBudget < 1000) expect(n).toBeGreaterThan(expected * 0.3);
        expect(n).toBeLessThan(expected * 1.8);
      }
    }
  });

  it("Platzierung pro Chunk und Feld sind konsistent (Summe = Feld, identische Optionen beidseitig)", () => {
    // Befund K1 (Lane m11-worldgen-vignetten-legacytest): Der alte Vergleich rief
    // placePropsForChunk (Legacy, keine Vignetten) gegen den placeProps-Default —
    // nach merge-m11-render3d-vignetten-platzierung liefert der Default Vignetten +
    // freie Mitte + Gradient → Legacy-vs-Vignetten-Vergleich, kann falsch rot schlagen.
    // Fix: beide Seiten bekommen dieselben, expliziten Optionen.
    // Merge-Fix m11-render3d-vignetten-platzierung (main): Vergleich Legacy-vs-Legacy —
    // placePropsForChunk ohne Feld-Kontext lässt Vignetten + Präsenz-Garantie weg
    // (die sind feldweit in placeProps); Konsistenz des Vignetten-Pfads pinnt
    // tests/worldgen-props-vignetten.test.ts (Site-Zelle in genau einem Chunk).
    // Vor dem Vignetten-Merge ignorieren beide Funktionen ein 4. Argument (arity 3);
    // die Zuweisung auf die optioniene Signatur hält den Test vor UND nach dem Merge
    // kompilierbar, ohne in die Merge-Claim-Datei (props.ts) zu greifen.
    const placeChunk: (c: ChunkTerrain, seed: number, set: PropSet, opts?: { vignettes?: boolean }) => PropInstance[] =
      placePropsForChunk;
    const placeField: (f: ChunkTerrain[], seed: number, set: PropSet, opts?: { vignettes?: boolean }) => PropInstance[] =
      placeProps;
    // Legacy-Bein immer (beidseitig {vignettes:false}); Vignetten-Bein per Verhaltens-Probe
    // aktiv, sobald die Chunk-Seite Vignetten ohne Feld-Kontext tatsächlich honoriert.
    // KEIN Arity-Guard: Function.length zählt optionale Parameter nicht — ein Merge-Design
    // mit `opts?: …` würde ihn nie scharf schalten und der Test würde still nur Legacy prüfen.
    // Vertrag seit merge-m11-render3d-vignetten-platzierung (props.ts, placeVignettesForChunk):
    // Vignetten sind FELDWEIT — placePropsForChunk ohne opts.field lässt sie bewusst weg
    // (Shore-Filter, Kapellen-Site und Präsenz-Garantie brauchen den Feld-Kontext); deshalb
    // ist {vignettes:true} per-Chunk-vs-Feld keine Summen-Gleichheit. Der Vignetten-Pfad ist
    // in tests/worldgen-props-vignetten.test.ts gepinnt (Site-Zelle in genau einem Chunk,
    // freie Mitte, Gradient, Caps, Legacy-Flag). Der Bein aktiviert sich automatisch, falls
    // eine künftige API auf der Chunk-Seite vergleichbare Vignetten ohne Feld-Kontext liefert.
    const chunkHonorsVignettes =
      JSON.stringify(placeChunk(field[4], 11, RUINS_SET, { vignettes: true })) !==
      JSON.stringify(placeChunk(field[4], 11, RUINS_SET, { vignettes: false }));
    const variants: Array<{ vignettes: boolean }> = [{ vignettes: false }];
    if (chunkHonorsVignettes) variants.push({ vignettes: true });
    for (const opts of variants) {
      const perChunk = field.map((c) => placeChunk(c, 11, RUINS_SET, opts).length).reduce((a, b) => a + b, 0);
      expect(perChunk, `opts=${JSON.stringify(opts)}`).toBe(placeField(field, 11, RUINS_SET, opts).length);
    }
  });

  it("andere Seeds → andere Platzierung", () => {
    const a: PropInstance[] = placePropsForChunk(field[4], 1, MOOR_SET);
    const b = placePropsForChunk(field[4], 2, MOOR_SET);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("Einzelchunk-Generator verträgt sich mit generateChunk (Randfall)", () => {
    const c = generateChunk(0, 0, 31337);
    expect(placePropsForChunk(c, 31337, MOOR_SET).every((i) => i.x >= 0 && i.y >= 0 && i.x < CHUNK_SIZE && i.y < CHUNK_SIZE)).toBe(true);
  });
});

describe("worldgen Requisiten-Determinismus-Härtung (K3)", () => {
  /** Synthetischer Chunk mit einheitlicher Maske (kein terrain.ts nötig). */
  function syntheticChunk(cx: number, cy: number, cell: number): ChunkTerrain {
    return {
      cx,
      cy,
      heights: new Float32Array((CHUNK_SIZE + 1) * (CHUNK_SIZE + 1)),
      mask: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE).fill(cell),
    };
  }

  const fakeSet = {
    props: [
      {
        id: "cap-test",
        densityPerChunk: 4000,
        placement: { minSpacingM: 0.25, scaleJitter: [1, 2], rotJitterDeg: 360, maskOnly: "walkable" },
      },
    ],
  } as unknown as PropSet;

  it("Same-Seed-Identität über zwei unabhängige generateChunks-Aufrufe (byte-identisch inkl. Reihenfolge)", () => {
    for (const set of SETS) {
      const fieldA = generateChunks(-2, -2, 2, 2, 777);
      const fieldB = generateChunks(-2, -2, 2, 2, 777);
      const a = placeProps(fieldA, 777, set);
      const b = placeProps(fieldB, 777, set);
      expect(a.length).toBeGreaterThan(0);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it("Ausgabe ist stabil sortiert (x, y, typeId, …) und jeder Prop liegt in genau einem Chunk", () => {
    for (const set of SETS) {
      const field = generateChunks(-1, -1, 3, 3, 555);
      const all = placeProps(field, 555, set);
      // Sortierung: Komparator erlaubt keine Abwärts-Kante.
      for (let i = 1; i < all.length; i++) {
        expect(comparePropInstances(all[i - 1], all[i])).toBeLessThanOrEqual(0);
      }
      // Genau ein Chunk: Chunk-Koordinate aus Weltposition, lokal 0..CHUNK_SIZE-1.
      for (const inst of all) {
        const cx = Math.floor(inst.x / CHUNK_SIZE);
        const cy = Math.floor(inst.y / CHUNK_SIZE);
        const lx = inst.x - cx * CHUNK_SIZE;
        const ly = inst.y - cy * CHUNK_SIZE;
        expect(lx).toBeGreaterThanOrEqual(0);
        expect(ly).toBeGreaterThanOrEqual(0);
        expect(lx).toBeLessThan(CHUNK_SIZE);
        expect(ly).toBeLessThan(CHUNK_SIZE);
        expect(field.filter((c) => c.cx === cx && c.cy === cy).length).toBe(1);
      }
    }
  });

  it("Wasser-Ausschluss: nur-Wasser-Maske → leer; gemischte Maske → nie auf Wasser", () => {
    const water = syntheticChunk(4, -7, CELL_WATER);
    expect(placePropsForChunk(water, 123, MOOR_SET)).toEqual([]);
    expect(placePropsForChunk(water, 123, RUINS_SET)).toEqual([]);

    const walk = syntheticChunk(-4, 7, CELL_WALKABLE);
    const onWalk = placePropsForChunk(walk, 123, MOOR_SET);
    expect(onWalk.length).toBeGreaterThan(0);
    for (const inst of onWalk) {
      const lx = Math.floor(inst.x) - walk.cx * CHUNK_SIZE;
      const ly = Math.floor(inst.y) - walk.cy * CHUNK_SIZE;
      expect(walk.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
    }
  });

  it("Dichte-Caps: Gesamt-Cap MAX_PROPS_PER_CHUNK greift hart, Rezept-Cap wird nie überschritten", () => {
    const walk = syntheticChunk(0, 0, CELL_WALKABLE);
    // Pathologisches Set (Dichte 4000, Zellgröße 0.25 m → 16384 Kandidaten):
    // ohne Cap würde ein Chunk Tausende Instanzen bekommen.
    const n = placePropsForChunk(walk, 42, fakeSet).length;
    expect(n).toBe(MAX_PROPS_PER_CHUNK);

    // Rezept-Cap: für echte Sets gilt pro Chunk accepted ≤ ceil(density × FAKTOR).
    const field = generateChunks(-1, -1, 3, 3, 4242);
    for (const set of SETS) {
      for (const chunk of field) {
        const perChunk = placePropsForChunk(chunk, 4242, set);
        for (const r of set.props) {
          const nR = perChunk.filter((i) => i.typeId === r.id).length;
          expect(nR).toBeLessThanOrEqual(Math.ceil(r.densityPerChunk * PROP_DENSITY_CAP_FAKTOR));
        }
        expect(perChunk.length).toBeLessThanOrEqual(MAX_PROPS_PER_CHUNK);
      }
    }
  });

  it("Negativer Chunkbereich: Platzierung deterministisch, begehbar und im Chunk", () => {
    // Erster Seed mit begehbaren Zellen in Chunk (-3,-3) — deterministisch gesucht.
    let a: PropInstance[] = [];
    let seed = 0;
    for (seed = 1; seed <= 50; seed++) {
      const chunk = generateChunk(-3, -3, seed);
      if (!chunk.mask.some((c) => c === CELL_WALKABLE)) continue;
      a = placePropsForChunk(chunk, seed, RUINS_SET);
      if (a.length > 0) break;
    }
    expect(a.length).toBeGreaterThan(0);
    const chunk = generateChunk(-3, -3, seed);
    const b = placePropsForChunk(chunk, seed, RUINS_SET);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    for (const inst of a) {
      expect(inst.x).toBeGreaterThanOrEqual(-3 * CHUNK_SIZE);
      expect(inst.y).toBeGreaterThanOrEqual(-3 * CHUNK_SIZE);
      expect(inst.x).toBeLessThan(-2 * CHUNK_SIZE);
      expect(inst.y).toBeLessThan(-2 * CHUNK_SIZE);
      const lx = Math.floor(inst.x) + 3 * CHUNK_SIZE;
      const ly = Math.floor(inst.y) + 3 * CHUNK_SIZE;
      expect(chunk.mask[ly * CHUNK_SIZE + lx]).toBe(CELL_WALKABLE);
    }
  });
});
