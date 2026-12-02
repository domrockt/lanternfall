/**
 * Render3d-Worldfield-NaN-Halt (Lane m11-render3d-worldfield-nan-halt, K3).
 *
 * Vertrag: nicht-finite Weltpositionen (NaN, ±Infinity, 1e30) dürfen den
 * Height-/Chunk-Pfad NIE werfen lassen (`chunkAt → field[NaN] → undefined.cx`
 * tötete den Frame-Loop, Beleg docs/lanes/m11-render3d-worldfield-nan-halt.md)
 * und müssen eine ENDLICHE Höhe bzw. eine gültige Zellklasse liefern.
 *
 * Gegenprobe gegen Regression: gültige Samples bleiben bitgleich — geprüft
 * gegen eine UNABHÄNGIGE Referenzimplementierung der Nearest-Regel über die
 * echten Chunk-Raster (FIELD + generateChunks je Seed), nicht gegen die
 * Ausgabe von heightNearest selbst.
 */
import { describe, expect, it } from "vitest";
import {
  FIELD,
  FIELD_CHUNKS,
  FIELD_M,
  WATER_PLANE_Y,
  cellAt,
  heightNearest,
  walkableAt,
} from "../src/render3d/worldfield";
import { getComposition } from "../src/worldgen/clearing";
import {
  CELL_CLIFF,
  CELL_ROCK,
  CELL_WALKABLE,
  CELL_WATER,
  CHUNK_SIZE,
  GRID,
  generateChunks,
  type ChunkTerrain,
} from "../src/worldgen/terrain";

/** Kompositions-Relief des LIVE-Feldes (Soll-Form K2, m11-look-lichtung-komposition:
 *  heightNearest trägt seit dem Kompositions-Hebel die Lichtungs-/Pfad-Senke).
 *  Gleiche Parameter wie src/render3d/worldfield.ts: Seed 1234, 128 m, Anker Mitte.
 *  Nur für die Live-FIELD-Referenz — Fremd-Seed-Raster (generateChunks) haben
 *  keine Komposition. */
const RELIEF = getComposition({ seed: 1234, fieldM: FIELD_M, anchor: { x: FIELD_M / 2, z: FIELD_M / 2 } });

/** Unabhängige Referenz: Nearest-Rasterhöhe (1-m-Gitter) − Relief + Wasserlinien-Bindung. */
function refHeight(chunks: ChunkTerrain[], x: number, z: number): number {
  const cx = Math.min(FIELD_CHUNKS - 1, Math.max(0, Math.floor(x / CHUNK_SIZE)));
  const cy = Math.min(FIELD_CHUNKS - 1, Math.max(0, Math.floor(z / CHUNK_SIZE)));
  const c = chunks[cy * FIELD_CHUNKS + cx];
  const gx = Math.min(GRID - 1, Math.max(0, Math.round(x) - c.cx * CHUNK_SIZE));
  const gy = Math.min(GRID - 1, Math.max(0, Math.round(z) - c.cy * CHUNK_SIZE));
  const rel = chunks === FIELD ? RELIEF.relief(Math.round(x), Math.round(z)) : 0;
  const raw = c.heights[gy * GRID + gx] - rel;
  return raw < WATER_PLANE_Y ? WATER_PLANE_Y : raw;
}

/** Echte Nicht-Zahlen: werden auf die Feldmitte abgebildet (K2-Semantik). */
const NON_FINITE: [string, number][] = [
  ["NaN", Number.NaN],
  ["+Infinity", Number.POSITIVE_INFINITY],
  ["-Infinity", Number.NEGATIVE_INFINITY],
];

/** Finit, aber absurd weit außerhalb: NICHT umgeschrieben (kein globaler Clamp) —
 *  sie laufen durch den bestehenden Chunk-/Zell-Clamp und müssen endlich bleiben. */
const HUGE_FINITE: [string, number][] = [
  ["1e30", 1e30],
  ["-1e30", -1e30],
];

const ALL_BAD: [string, number][] = [...NON_FINITE, ...HUGE_FINITE];

const FIELD_MID = FIELD_M / 2;

/** Höhenband aus dem ECHTEN Raster (keine Magic Number im Test). */
const FIELD_MAX_H = Math.max(...FIELD.flatMap((c) => [...c.heights]));
const FIELD_MIN_H = Math.min(...FIELD.flatMap((c) => [...c.heights]));

describe("worldfield-nan-halt: nicht-finite Positionen werfen nicht", () => {
  it("heightNearest(NaN/±Infinity/1e30) liefert endliche Höhen (kein Throw)", () => {
    for (const [name, bad] of ALL_BAD) {
      for (const [x, z] of [
        [bad, 10],
        [10, bad],
        [bad, bad],
        [bad, -1e30],
      ] as [number, number][]) {
        let h: number | undefined;
        expect(() => {
          h = heightNearest(x, z);
        }, `heightNearest(${String(x)}, ${String(z)}) [${name}]`).not.toThrow();
        expect(Number.isFinite(h), `${name}: h=${String(h)}`).toBe(true);
        expect(h).toBeGreaterThanOrEqual(WATER_PLANE_Y);
        expect(h).toBeLessThanOrEqual(Math.max(WATER_PLANE_Y, FIELD_MAX_H));
        expect(h).toBeGreaterThanOrEqual(FIELD_MIN_H);
      }
    }
  });

  it("cellAt/walkableAt(NaN) werfen nicht und liefern gültige Klassen", () => {
    const valid = [CELL_WALKABLE, CELL_ROCK, CELL_WATER, CELL_CLIFF];
    for (const [name, bad] of ALL_BAD) {
      let k: number | undefined;
      expect(() => {
        k = cellAt(bad, bad);
      }, `cellAt(${name})`).not.toThrow();
      expect(valid, name).toContain(k);
      expect(() => walkableAt(bad, 64)).not.toThrow();
      expect(typeof walkableAt(64, bad), name).toBe("boolean");
    }
  });

  it("dokumentierte Semantik: nicht-finite Achse = Feldmitte (nur diese Achse)", () => {
    for (const [name, bad] of NON_FINITE) {
      expect(heightNearest(bad, 18.175), name).toBe(heightNearest(FIELD_MID, 18.175));
      expect(heightNearest(7.222, bad), name).toBe(heightNearest(7.222, FIELD_MID));
      expect(heightNearest(bad, bad), name).toBe(heightNearest(FIELD_MID, FIELD_MID));
      expect(cellAt(bad, 55), name).toBe(cellAt(FIELD_MID, 55));
    }
    // Finit-Riesig: unverändert durchgereicht → identisch zur Referenz-Clamp.
    for (const [name, bad] of HUGE_FINITE) {
      expect(heightNearest(bad, 18.175), name).toBe(refHeight(FIELD, bad, 18.175));
      expect(heightNearest(7.222, bad), name).toBe(refHeight(FIELD, 7.222, bad));
    }
  });

  it("kein globaler Clamp: gültige Rand-/Überlauf-Koordinaten bleiben unverändert", () => {
    // ±Infinity/1e30 sind FINIT-kodiert erlaubt (Math.min deckelt) — der Guard
    // greift nur bei nicht-finiten Werten, nie bei gültigem Terrain.
    for (const z of [0, 0.5, 64, 127.999, 128, 1e30]) {
      expect(heightNearest(0, z)).toBe(refHeight(FIELD, 0, z));
      expect(heightNearest(127.6, z)).toBe(refHeight(FIELD, 127.6, z));
    }
  });
});

describe("worldfield-nan-halt: gültige Samples bleiben bitgleich (Pins)", () => {
  it("heightNearest ≡ unabhängige Raster-Referenz auf dem 1-m-Gitter (ganzes Feld)", () => {
    let land = 0;
    let water = 0;
    for (let z = 0; z < FIELD_M; z++) {
      for (let x = 0; x < FIELD_M; x++) {
        const h = heightNearest(x, z);
        const ref = refHeight(FIELD, x, z);
        // Toleranz 1e-6 (K2 m11-look-lichtung-komposition-r2): das Relief kommt aus
        // dem Float32-Cache in worldfield.ts, die Referenz rechnet Float64.
        if (Math.abs(h - ref) > 1e-6) throw new Error(`Raster-Referenz verletzt bei (${x}, ${z}): ${h} !== ${ref}`);
        if (ref === WATER_PLANE_Y) water++;
        else land++;
      }
    }
    expect(land).toBeGreaterThan(1000);
    expect(water).toBeGreaterThan(1000);
  });

  it("Bitgleich auch an fraktionalen/negativen Chunk-Grenzen (Math.round vs Math.floor)", () => {
    // Chunk-Grenzen und Feldränder: heightNearest rundet (GRID-Raster),
    // cellAt floort (CHUNK_SIZE-Maske) — beide dürfen sich nicht verschieben.
    const pts: [number, number][] = [
      [31.6, 31.6], [32.4, 32.4], [31.5, 64.0], [32.5, 96.0],
      [63.6, 95.4], [127.9, 127.1], [0.4, 0.6], [0, 0],
      [-0.4, 10], [-5, 64], [127.9, -0.2], [128.4, 128.4],
    ];
    for (const [x, z] of pts) {
      expect(heightNearest(x, z), `height (${x}, ${z})`).toBe(refHeight(FIELD, x, z));
    }
  });

  it("N Seeds: Nearest-Regel bitgleich über generateChunks-Raster (5 Seeds), Raster je Seed verschieden", () => {
    const seeds = [1234, 7, 99, 2024, 31337];
    const signatures: string[] = [];
    for (const seed of seeds) {
      const chunks = generateChunks(0, 0, FIELD_CHUNKS, FIELD_CHUNKS, seed);
      const samples: number[] = [];
      for (let z = 4; z < FIELD_M; z += 7) {
        for (let x = 3; x < FIELD_M; x += 5) {
          const h = refHeight(chunks, x, z);
          expect(Number.isFinite(h), `seed ${seed} (${x}, ${z})`).toBe(true);
          expect(h).toBeGreaterThanOrEqual(WATER_PLANE_Y);
          samples.push(h);
        }
      }
      // Referenz = Rasterhöhe, nicht eine zweite Kopie der Regel: jeder Wert ist
      // entweder exakt ein Höhenpunkt des passenden Chunks oder die Wasserlinie
      // (Seegrund ist verdeckt, heightNearest bindet an die Wasser-Plane).
      let exact = 0;
      let clamped = 0;
      for (let z = 4; z < FIELD_M; z += 7) {
        for (let x = 3; x < FIELD_M; x += 5) {
          const gx = Math.round(x) % CHUNK_SIZE;
          const gy = Math.round(z) % CHUNK_SIZE;
          const c = chunks[Math.floor(z / CHUNK_SIZE) * FIELD_CHUNKS + Math.floor(x / CHUNK_SIZE)];
          const raw = c.heights[gy * GRID + gx];
          const h = refHeight(chunks, x, z);
          if (raw < WATER_PLANE_Y) {
            expect(h).toBe(WATER_PLANE_Y);
            clamped++;
          } else {
            expect(h).toBe(raw); // bitgleich, kein Clamp
            exact++;
          }
        }
      }
      expect(exact).toBeGreaterThan(100);
      expect(exact + clamped).toBe(samples.length);
      signatures.push(samples.join(","));
    }
    expect(new Set(signatures).size).toBe(seeds.length);
  });

  it("Pin: K6-Anker (7.222, 18.175) bleibt Land ≈ 0.282 m (Referenz aus bodenhoehe-heightnearest)", () => {
    const h = heightNearest(7.222, 18.175);
    expect(h).toBeCloseTo(0.282, 3);
    expect(h).toBeGreaterThan(WATER_PLANE_Y);
    expect(h).toBe(refHeight(FIELD, 7.222, 18.175));
  });

  it("Negativ-Kontrolle: die Aufrufe des Altcodes wären NaN-Indizes (field[NaN]) — Guard greift, Raster existiert", () => {
    // Belegt die Ursache, damit der Test nicht versehentlich grün wird, weil
    // die Indizierung woanders abgefangen wird: field[NaN] ist undefined.
    const idx = Math.min(FIELD_CHUNKS - 1, Math.max(0, Math.floor(Number.NaN / CHUNK_SIZE)));
    expect(Number.isNaN(idx)).toBe(true);
    expect(FIELD[idx as unknown as number]).toBeUndefined();
    // …während der geschützte Pfad einen echten Chunk trifft:
    expect(Number.isFinite(heightNearest(Number.NaN, Number.NaN))).toBe(true);
  });
});
