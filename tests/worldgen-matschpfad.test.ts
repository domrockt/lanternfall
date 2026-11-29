/**
 * Matschpfad (Grafik-Todo 1.2, Lane m11-worldgen-matschpfad, K4).
 *
 * Pins:
 *  - Determinismus: gleicher Seed → bitgleiche Polylines/Pfadmaske; anderer
 *    Seed → andere Maske. Kein unseeded Rng (alles über pathHash + Cache).
 *  - Korridor-Vertrag: Pfad-Gewicht > 0 NUR im Korridor (Abstand zur Spur
 *    ≤ PATH_FADE_M + Toleranz); Kern = 1 auf der Spur; 0 weit außerhalb.
 *  - K2-Befund-Vertrag: Hauptspur läuft in der +z-Halbebene (dirZ ≥ 0.5) —
 *    Game-Kamera blickt +z (CAM_SETUP game), sonst ist der Pfad im Nah-Shot
 *    unsichtbar (163,7°-Vorfall, Seed 1234).
 *  - Feldgrenzen: alle Spurpunkte bleiben im Feld (Rand-SAUM frei).
 *  - Render-Verdrahtung: TERRAIN_FRAG injiziert Pfad-Material 1:1 (vPath,
 *    dbg=path-Maske, Dither-Korn) — Konstanten aus PATH_MATERIAL.
 */
import { describe, expect, it } from "vitest";
import {
  PATH_CORE_M,
  PATH_FADE_M,
  pathCorridors,
  pathHash,
  polylineDist,
  pathMainPoint,
  pathWeight,
} from "../src/worldgen/worldfield";
import { PATH_MATERIAL, TERRAIN_FRAG_SRC } from "../src/render3d/worldfield";

const SEED = 1234;
const FIELD_M = 96;

describe("Matschpfad: Determinismus (2 Seeds)", () => {
  it("gleicher Seed → bitgleiche Polylines und Pfadmaske", () => {
    const a = pathCorridors(SEED, FIELD_M);
    const b = pathCorridors(SEED, FIELD_M);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Pfadmaske an Stichproben (Kern, Kante, außerhalb)
    const samples: [number, number][] = [
      [48, 48],
      [50, 52],
      [44, 46],
      [60, 60],
      [10, 80],
      [90, 10],
    ];
    for (const [x, z] of samples) {
      expect(pathWeight(x, z, SEED, FIELD_M)).toBe(pathWeight(x, z, SEED, FIELD_M));
    }
    // Auch Seed 42 deterministisch (2. Pflicht-Seed)
    const c = pathCorridors(42, FIELD_M);
    expect(JSON.stringify(c)).toBe(JSON.stringify(pathCorridors(42, FIELD_M)));
  });

  it("anderer Seed → andere Pfadmaske (nicht versehentlich konstant)", () => {
    const w1234 = pathWeight(50, 52, SEED, FIELD_M);
    const w42 = pathWeight(50, 52, 42, FIELD_M);
    expect(w1234).not.toBe(w42);
    // Haupt-Winkel je Seed unterschiedlich
    const a = pathCorridors(SEED, FIELD_M);
    const b = pathCorridors(42, FIELD_M);
    const angleA = Math.atan2(a.main[3].z - a.main[0].z, a.main[3].x - a.main[0].x);
    const angleB = Math.atan2(b.main[3].z - b.main[0].z, b.main[3].x - b.main[0].x);
    expect(Math.abs(angleA - angleB)).toBeGreaterThan(0.01);
  });

  it("pathHash ist deterministisch und stabil", () => {
    expect(pathHash(12, 34, 56)).toBe(pathHash(12, 34, 56));
    expect(pathHash(12, 34, 56)).not.toBe(pathHash(12, 35, 56));
  });
});

describe("Matschpfad: Korridor-Vertrag (kein Pfad außerhalb des Korridors)", () => {
  const corridors = pathCorridors(SEED, FIELD_M);
  const allLines = [corridors.main, ...corridors.branches];

  /** Unabhängiger Referenz-Abstand (kein pathWeight-Code). */
  function corridorDist(x: number, z: number): number {
    return Math.min(...allLines.map((line) => polylineDist(x, z, line)));
  }

  it("Gewicht > 0 nur im Korridor (Raster 1 m über das ganze Feld)", () => {
    const tol = 0.75; // Polyline-Abstand ≈ Spurabstand, Verständnistoleranz
    let checked = 0;
    for (let x = 0; x <= FIELD_M; x += 1) {
      for (let z = 0; z <= FIELD_M; z += 1) {
        const w = pathWeight(x, z, SEED, FIELD_M);
        const d = corridorDist(x, z);
        if (w > 0.01) {
          checked++;
          expect(d).toBeLessThanOrEqual(PATH_FADE_M + tol);
        } else {
          expect(d).toBeGreaterThanOrEqual(PATH_FADE_M - tol);
        }
      }
    }
    expect(checked).toBeGreaterThan(300); // Korridor real vorhanden (~450 Rasterzellen)
  });

  it("Kern = 1 auf der Spur, 0 weit außerhalb", () => {
    for (const p of [corridors.main[5], corridors.main[15], corridors.main[25]]) {
      expect(pathWeight(p.x, p.z, SEED, FIELD_M)).toBe(1);
    }
    // Feld-Ecken: ≥ 20 m von jeder Spur (Seitenarme laufen bis in den Rand-SAUM)
    for (const [x, z] of [[2, 2], [94, 2], [2, 94], [94, 94]] as const) {
      expect(corridorDist(x, z)).toBeGreaterThan(20);
      expect(pathWeight(x, z, SEED, FIELD_M)).toBe(0);
    }
  });

  it("Profil = weiches smoothstep über den unabhängigen Spur-Abstand", () => {
    // Unabhängige Referenz: w(x) = 1 − smoothstep(PATH_CORE_M, PATH_FADE_M,
    // corridorDist(x)) — pins das weiche Übergangs-Profil (keine harte Kante)
    // gegen einen separaten Abstand-Nachbau (nicht pathWeight-Code).
    const smooth = (e0: number, e1: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const samples: [number, number][] = [
      [48, 48], [50, 52], [46, 51], [40, 55], [30, 60], [20, 65],
      [52, 60], [55, 45], [60, 40], [35, 35], [25, 45], [70, 30],
    ];
    for (const [x, z] of samples) {
      const expected = 1 - smooth(PATH_CORE_M, PATH_FADE_M, corridorDist(x, z));
      const w = pathWeight(x, z, SEED, FIELD_M);
      expect(Math.abs(w - expected)).toBeLessThan(0.02);
    }
  });
});

describe("Matschpfad: Sichtbarkeits-Verträge", () => {
  it("Hauptspur läuft in der +z-Halbebene (dirZ ≥ 0.5) — K2-Befund", () => {
    for (const seed of [SEED, 42, 777]) {
      const c = pathCorridors(seed, FIELD_M);
      const angle = Math.atan2(c.main[3].z - c.main[0].z, c.main[3].x - c.main[0].x);
      expect(Math.sin(angle)).toBeGreaterThanOrEqual(0.5);
    }
  });

  it("Spur startet am Spawnpunkt (Feld-Zentrum = Anker bei begehbarer Mitte)", () => {
    const c = pathCorridors(SEED, FIELD_M);
    expect(c.main[0].x).toBe(FIELD_M / 2);
    expect(c.main[0].z).toBe(FIELD_M / 2);
    expect(pathWeight(FIELD_M / 2, FIELD_M / 2, SEED, FIELD_M)).toBe(1);
  });

  it("alle Spurpunkte bleiben im Feld (Rand-SAUM ≥ 2 m)", () => {
    const c = pathCorridors(SEED, FIELD_M);
    for (const p of [...c.main, ...c.branches.flat()]) {
      expect(p.x).toBeGreaterThanOrEqual(2);
      expect(p.x).toBeLessThanOrEqual(FIELD_M - 2);
      expect(p.z).toBeGreaterThanOrEqual(2);
      expect(p.z).toBeLessThanOrEqual(FIELD_M - 2);
    }
  });

  it("pathMainPoint liegt auf der Spur (Kern-Gewicht 1)", () => {
    for (const t of [0, 0.25, 0.5, 1]) {
      const p = pathMainPoint(t, SEED, FIELD_M);
      expect(pathWeight(p.x, p.z, SEED, FIELD_M)).toBe(1);
    }
  });
});

describe("Matschpfad: Render-Verdrahtung (1:1-Injektion, K2)", () => {
  it("TERRAIN_FRAG trägt Pfad-Material, Dither, Details und dbg-Maske", () => {
    expect(TERRAIN_FRAG_SRC).toContain("varying float vPath");
    expect(TERRAIN_FRAG_SRC).toContain("uDbg > 2.5"); // dbg=path → Pfadmaske (Rot)
    // Abdunkelung 1:1 aus PATH_MATERIAL.darkening (kanalweise, braun statt schwarz)
    expect(TERRAIN_FRAG_SRC).toContain(
      `vec3(1.0 - ${PATH_MATERIAL.darkening[0].toFixed(2)} * pw, ` +
        `1.0 - ${PATH_MATERIAL.darkening[1].toFixed(2)} * pw, ` +
        `1.0 - ${PATH_MATERIAL.darkening[2].toFixed(2)} * pw)`,
    );
    // sparse Eigen-Details (Kiesel-Cluster + Wurzel-Striche, art-director R1
    // Punkt 3) — Noise-Cluster, kein Zell-Hash (Lattice-Artefakt)
    expect(TERRAIN_FRAG_SRC).toContain(
      `vnoise(vWorld.xz * ${PATH_MATERIAL.detailPebbleFreq[0].toFixed(1)}) * 0.65 + vnoise(vWorld.xz * ${PATH_MATERIAL.detailPebbleFreq[1].toFixed(1)} + 17.3) * 0.35`,
    );
    expect(TERRAIN_FRAG_SRC).toContain(
      `smoothstep(${PATH_MATERIAL.detailPebbleBand[0].toFixed(2)}, ${PATH_MATERIAL.detailPebbleBand[1].toFixed(2)}, detHi)`,
    );
    expect(TERRAIN_FRAG_SRC).toContain(
      `smoothstep(${PATH_MATERIAL.detailRootBand[0].toFixed(2)}, ${PATH_MATERIAL.detailRootBand[1].toFixed(2)}, vnoise(vWorld.xz * ${PATH_MATERIAL.detailRootFreq.toFixed(1)} + 41.2))`,
    );
    // Nass-Glanz-Patches 1:1, blaugrün-kühl, NUR im Kern (art-director R1 Punkt 1)
    expect(TERRAIN_FRAG_SRC).toContain(`vnoise(vWorld.xz * ${PATH_MATERIAL.glossFreq.toFixed(2)})`);
    expect(TERRAIN_FRAG_SRC).toContain(
      PATH_MATERIAL.glossTone.map((v) => v.toFixed(2)).join(", "),
    );
    expect(TERRAIN_FRAG_SRC).toContain(
      `smoothstep(${PATH_MATERIAL.glossCoreBand[0].toFixed(2)}, ${PATH_MATERIAL.glossCoreBand[1].toFixed(2)}, pwRaw)`,
    );
    // Kanten-Dither: 1-Texel-Korn, nur in der Übergangs-Band
    expect(TERRAIN_FRAG_SRC).toContain(`${PATH_MATERIAL.dither.toFixed(2)} * pwEdge`);
    expect(TERRAIN_FRAG_SRC).toContain(`${PATH_MATERIAL.ditherTexelsPerM}.0`);
  });

  it("Material greift nur lokal am Pfad (pwRaw > 0.001-Gate)", () => {
    const block = TERRAIN_FRAG_SRC.slice(TERRAIN_FRAG_SRC.indexOf("float pwRaw"));
    expect(block).toContain("if (pwRaw > 0.001)");
    expect(block).toContain("pwEdge"); // Dither nur in der Band
  });

  it("Pfad-Material ist gedeckt (brauner Schlamm, nass kühler als Grund)", () => {
    // gesättigtes Nass-Braun im Kern (art-director R2-Kriterium: R ≥ G > B,
    // wärmer als umgebendes Gras — Selbstmessung R3: Kern 48/44/50 vs Gras
    // 34/59/56 → R−B = −2 vs −22)
    const bt = PATH_MATERIAL.brownTone;
    expect(bt[0]).toBeGreaterThan(bt[1]);
    expect(bt[1]).toBeGreaterThan(bt[2]);
    expect(bt[0] / bt[1]).toBeGreaterThanOrEqual(1.4); // R-Antrieb
    // darkening nur noch leichte B-Dämpfung (R unangetastet, braun bleibt hell genug)
    const [dr, dg, db] = PATH_MATERIAL.darkening;
    expect(dr).toBeLessThan(dg);
    expect(dg).toBeLessThan(db); // kanalweise: R > G > B-Retention → braun
    // Nass-Spiegel blaugrün-kühl (G/B > R)
    expect(PATH_MATERIAL.glossTone[2]).toBeGreaterThan(PATH_MATERIAL.glossTone[0]);
    // Glanz NUR im Kern (nicht über die Schlamm-Kante hinaus)
    expect(PATH_MATERIAL.glossCoreBand[0]).toBeGreaterThan(0);
    expect(PATH_MATERIAL.glossCoreBand[1]).toBeLessThanOrEqual(0.9);
  });

  it("Korridor-Konstanten: Kern schmaler als Fade (weiche Übergänge)", () => {
    expect(PATH_CORE_M).toBeLessThan(PATH_FADE_M);
    expect(PATH_FADE_M - PATH_CORE_M).toBeGreaterThanOrEqual(0.5);
  });
});
