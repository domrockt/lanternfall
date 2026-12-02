// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { createHash } from "node:crypto";
// @ts-ignore
import { existsSync, readFileSync, readdirSync } from "node:fs";
// @ts-ignore
import { dirname, join, resolve } from "node:path";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// @ts-ignore — Werkzeuge sind plain ESM (.mjs), Vitest loest sie auf.
import * as hardalpha from "../scripts/m11-sheet-hardalpha.mjs";
// @ts-ignore
import * as konturProbe from "../scripts/m11-gegner-kontur-probe.mjs";
const { hardenSheet, loadSheet, neutralLightTone, toneChroma } = hardalpha as any;
const { CHROMA_NEUTRAL, measureType } = konturProbe as any;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
// Fuenf betroffene Klassen dieser Lane (scarecrow/bogzombie/imp sind nur
// Konsistenz-Nachzug des gemeinsamen Kontur-Passes, s. Lane-Doku K1).
const TYPES = ["skeleton", "banshee", "cultist", "harpy", "golem"];

// Grenzen VOR der Messung festgeschrieben (Briefing/AD-R2):
// isolierte Farbinseln in Zelle (0,0) und Innen-Albedo-Median (Wert-Drift).
const ISLAND_LIMIT: Record<string, number> = { skeleton: 12, banshee: 8, cultist: 6, harpy: 5, golem: 0 };
const INTERIOR_MEDIAN: Record<string, number> = { skeleton: 216.3, banshee: 207.0, cultist: 100.2, harpy: 116.8, golem: 110.4 };

function alphaAtlas(rgba: Uint8Array) {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) out[j] = rgba[i + 3];
  return out;
}

function diffBytes(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return Math.max(a.length, b.length);
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

function frameAlphaStats(rgba: Uint8Array, width: number, cell: number, cols: number, rows: number) {
  const frames = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let pixels = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          if (rgba[((cy * cell + y) * width + cx * cell + x) * 4 + 3] !== 255) continue;
          pixels++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      frames.push({ pixels, bbox: pixels ? [x0, y0, x1, y1] : null });
    }
  }
  return frames;
}

function interiorMedian(rgba: Uint8Array, width: number, height: number) {
  const A = (x: number, y: number): number => (x < 0 || y < 0 || x >= width || y >= height ? 0 : rgba[(y * width + x) * 4 + 3]);
  const values = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (rgba[o + 3] !== 255) continue;
      if (A(x - 1, y) !== 255 || A(x + 1, y) !== 255 || A(x, y - 1) !== 255 || A(x, y + 1) !== 255) continue;
      values.push(0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]);
    }
  }
  values.sort((a, b) => a - b);
  const m = values.length >> 1;
  return values.length % 2 ? values[m] : (values[m - 1] + values[m]) / 2;
}

const measured = new Map(TYPES.map((t) => [t, measureType(t)]));

describe("m11-assets-gegner-kontur-speckle: Kontur-Ton neutral", () => {
  it("Lichtkante je Klasse = hellster Ton mit Chroma < 0,25", () => {
    for (const t of TYPES) {
      const s = loadSheet(t);
      const palette = [...new Set(
        Array.from({ length: s.img.rgba.length / 4 }, (_, i) => {
          const o = i * 4;
          if (s.img.rgba[o + 3] !== 255) return null;
          return (s.img.rgba[o] << 16) | (s.img.rgba[o + 1] << 8) | s.img.rgba[o + 2];
        }).filter((v) => v !== null),
      )].map((k) => [(k >> 16) & 255, (k >> 8) & 255, k & 255]);
      const light = neutralLightTone(palette);
      expect(light, `${t}: kein Lichtton`).not.toBeNull();
      expect(toneChroma(light), `${t}: Kontur-Chroma`).toBeLessThan(CHROMA_NEUTRAL);
    }
  });

  it("Golem-Halo: 0 Randtexel mit hellem NICHT-neutralem Ton", () => {
    expect(measured.get("golem").haloEdgeTexels).toBe(0);
    for (const t of TYPES) expect(measured.get(t).haloEdgeTexels, t).toBe(0);
  });
});

describe("m11-assets-gegner-kontur-speckle: Sprinkles/Inseln", () => {
  it("isolierte Farbinseln Zelle (0,0) unter der Briefing-Grenze", () => {
    for (const t of TYPES) {
      expect(measured.get(t).islandsCell00, `${t}: Inseln`).toBeLessThanOrEqual(ISLAND_LIMIT[t]);
    }
  });

  it("isolierte Lichtkanten (Treppen) je Klasse <= 2 %", () => {
    for (const t of TYPES) {
      expect(measured.get(t).isolatedPercent, `${t}: isolierte Lichtkanten`).toBeLessThanOrEqual(2);
    }
  });
});

describe("m11-assets-gegner-kontur-speckle: Erhaltung", () => {
  it("hardenSheet aendert Alpha nicht (BBox + Pixelzahl je Frame bitgleich)", () => {
    for (const t of TYPES) {
      const s = loadSheet(t);
      const before = frameAlphaStats(s.img.rgba, s.img.width, s.cell, s.cols, s.rows);
      const out = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
      const after = frameAlphaStats(out.rgba, s.img.width, s.cell, s.cols, s.rows);
      expect(after, `${t}: Alpha-Frames`).toEqual(before);
      expect(alphaAtlas(out.rgba), `${t}: Alpha-Kanal`).toEqual(alphaAtlas(s.img.rgba));
    }
  });

  it("Kein Wert-Drift: Innen-Albedo-Median +-2, <= 8 Toene", () => {
    for (const t of TYPES) {
      const s = loadSheet(t);
      const med = interiorMedian(s.img.rgba, s.img.width, s.img.height);
      expect(Math.abs(med - INTERIOR_MEDIAN[t]), `${t}: Innen-Median ${med}`).toBeLessThanOrEqual(2);
      expect(measured.get(t).paletteCount, `${t}: Toene`).toBeLessThanOrEqual(8);
    }
  });

  it("deterministisch + idempotent (Sheet ist Fixpunkt des Werkzeugs)", () => {
    for (const t of TYPES) {
      const s = loadSheet(t);
      const a = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
      const b = hardenSheet(s.img.rgba, s.img.width, s.img.height, s.cell, s.cols, s.rows);
      expect(diffBytes(a.rgba, b.rgba), `${t}: deterministisch`).toBe(0);
      expect(diffBytes(a.rgba, s.img.rgba), `${t}: idempotent`).toBe(0);
    }
  });
});

describe("m11-assets-gegner-kontur-speckle: Atlas-Manifest", () => {
  const manifest = JSON.parse(readFileSync(join(REPO, "public/v2/enemies/atlas-combined.json"), "utf8"));
  const sha = (buf: Uint8Array): string => createHash("sha256").update(buf).digest("hex");

  it("Sheet-Hashes im Manifest == Einzelatlanten (0 Abweichungen)", () => {
    for (const t of TYPES) {
      const disk = sha(readFileSync(join(REPO, "public/v2/enemies", t, "atlas.png")));
      expect(manifest.sheets[t], `${t}: Manifest-Hash`).toBe(disk);
    }
  });

  it("Sheets-Zahl == Verzeichnisse mit atlas.png", () => {
    const root = join(REPO, "public/v2/enemies");
    type DirEnt = { isDirectory(): boolean; name: string };
    const dirs = (readdirSync(root, { withFileTypes: true }) as unknown as DirEnt[])
      .filter((e) => e.isDirectory() && existsSync(join(root, e.name, "atlas.png")))
      .map((e) => e.name);
    expect(Object.keys(manifest.sheets).sort()).toEqual(dirs.sort());
  });

  it("Atlas-Geometrie bleibt 2304²/6 Bloecke und ist ASTC-faehig (4x4)", () => {
    expect(manifest.edge).toBe(2304);
    expect(manifest.blocks).toBe(6);
    expect(manifest.vkFormat).toBe(158); // ASTC 4x4
    expect(manifest.blockW).toBe(4);
    expect(manifest.blockH).toBe(4);
  });
});
