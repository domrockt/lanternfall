/**
 * Tests: Coven-Komposition aus Einzel-Rezepten (Lane m11-coven-single-recipes, B2 = a).
 *
 * - 3 Einzel-Rezepte: Muss-Merkmale-Wording, KEIN separate-objects-/Orb-Wording im
 *   Rezept (B2-Befund: schwebende Objekte im Rezept = Versagensmuster der Schmiede)
 * - Subjekt-Atlanten public/v2/bosses/coven/<name>/ (8 Richtungen × 8 Frames, px 96)
 * - Emissive-Orbs als gebackene Glut-Palette-Felder (PAL 16/17/18) im Atlas
 * - composition.json: Schema der Integrate-Lane (parseCovenComposition) + forgeParts
 *   (3 Billboards, Priesterin dominant, Position/Größe/Orb-Felder) + Root-Brücke unangetastet
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { inflateSync } from "node:zlib";
import { parseCovenComposition, validateManifest } from "../src/render3d/bosses";

const COVEN_DIR = new URL("../public/v2/bosses/coven/", import.meta.url);
const RECIPES_DIR = new URL("../assets/recipes/bosses/", import.meta.url);

const SUBJECTS = ["coven_priesterin", "coven_akolyth1", "coven_akolyth2"] as const;

/** Glut-Palette (PAL 16/17/18) — farbbasierter Emissive-Pfad des Boss-Shaders. */
const GLUT = [
  [122, 51, 26],
  [168, 74, 33],
  [207, 107, 38],
] as const;

/** PNG-IHDR-Kurzleser (Breite/Höhe ohne Voll-Decodierung). */
function pngSize(p: string): { w: number; h: number } {
  const b = readFileSync(p);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${p} ist kein PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

/** Minimaler PNG-Decoder für die eigenen Build-Ausgaben (Filter-None, RGBA8). */
function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function decodeOwnPNG(p: string): { w: number; h: number; px: Uint8ClampedArray } {
  const b = readFileSync(p);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${p} ist kein PNG`);
  let off = 8;
  const chunks: Uint8Array[] = [];
  let w = 0;
  let h = 0;
  while (off < b.length) {
    const len = b.readUInt32BE(off);
    const type = b.toString("ascii", off + 4, off + 8);
    if (type === "IHDR") {
      w = b.readUInt32BE(off + 8);
      h = b.readUInt32BE(off + 12);
    } else if (type === "IDAT") {
      chunks.push(b.subarray(off + 8, off + 8 + len));
    } else if (type === "IEND") {
      break;
    }
    off += 12 + len;
  }  const raw = inflateSync(concat(chunks));
  // Filter-None: je Zeile 1 Stride-Byte (0), danach w*4 RGBA-Bytes
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    expect(raw[y * (w * 4 + 1)], `${p}: Zeile ${y} nutzt Filter != None`).toBe(0);
    px.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  }
  return { w, h, px };
}

describe("Coven Einzel-Rezepte (K1)", () => {
  it("existiert für Priesterin + 2 Akolythen und halten die separate-objects-Regel", () => {
    for (const id of SUBJECTS) {
      const p = new URL(`${id}.json`, RECIPES_DIR).pathname;
      expect(existsSync(p), `${p} fehlt`).toBe(true);
      const r = JSON.parse(readFileSync(p, "utf8"));
      // m11-render3d-boss-atlas-rerender K2: 96→512 (512-Render-Pipeline, Wünsche 21:45Z) —
      // gilt für die NEU geschmiedeten Rezepte (akolyth1/2 + Priesterin auf coven.json).
      // coven_priesterin.json bleibt als Fremd-Datei der coven-single-recipes-Lane auf 96.
      if (id === "coven_priesterin") expect(r.px).toBe(96);
      else expect(r.px).toBe(512);
      expect(r.dirs).toBe(8);
      expect(r.frames).toBe(8);
      const d: string = r.description.toLowerCase();
      // Muss-Merkmale (K1-Tabelle Boss-Lane): rote Robe + spitzer Hut
      expect(d).toContain("red");
      expect(d).toContain("pointed");
      // B2-Befund: Orbs NIE im Rezept (separate objects = Versagensmuster)
      expect(d).not.toContain("orb");
      expect(d).not.toContain("floating");
      // Trigger-Wort "witch" meiden (Hexenhut-Prior der Schmiede)
      expect(d).not.toContain("witch");
      // A1-Stil: A-Pose, unbeschattetes Gesicht, hellgrauer Hintergrund, Anti-Speckle
      expect(d).toContain("a-pose");
      expect(d).toContain("evenly lit without shadows");
      expect(d).toContain("plain light grey background");
      expect(d).toContain("three distinct shading tones");
      expect(d).toContain("no speckles");
    }
  });

  it("die 3 Rezepte sind keine Zwillinge (Varianten in Robe/Hut)", () => {
    const descs = SUBJECTS.map((id) =>
      (JSON.parse(readFileSync(new URL(`${id}.json`, RECIPES_DIR).pathname, "utf8")) as { description: string })
        .description,
    );
    expect(new Set(descs).size).toBe(3);
  });
});

describe("Coven Subjekt-Atlanten (K2, public/v2/bosses/coven/<name>)", () => {
  it("existiert je Subjekt: atlas 1024² (8×8 × 128px), Normal 512², gültiges Manifest (m11-render3d-boss-atlas-rerender: 96→128, Bedarf 13:05Z)", () => {
    for (const id of SUBJECTS) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, COVEN_DIR).pathname, "utf8"));
      expect(m.cellPx).toBe(128);
      expect(m.cols).toBe(8);
      expect(m.rows).toBe(8);
      expect(m.framesPerDir).toBe(8);
      expect(m.worldHeightM).toBeGreaterThan(0);
      expect(m.hasNormal).toBe(true);
      expect(typeof m.job).toBe("string");
      expect(m.job.length).toBeGreaterThan(10);
      const a = pngSize(new URL(`${id}/atlas.png`, COVEN_DIR).pathname);
      expect(a.w).toBe(8 * 128);
      expect(a.h).toBe(8 * 128);
      const n = pngSize(new URL(`${id}/atlas_normal.png`, COVEN_DIR).pathname);
      expect(n.w).toBe(8 * 64);
      expect(n.h).toBe(8 * 64);
    }
  });

  it("Emissive-Orbs sind als Glut-Palette-Felder gebacken (PAL 16/17/18 je Subjekt)", () => {
    for (const id of SUBJECTS) {
      const { w, h, px } = decodeOwnPNG(new URL(`${id}/atlas.png`, COVEN_DIR).pathname);
      let glut = 0;
      for (let i = 0; i < w * h * 4; i += 4) {
        for (const g of GLUT) {
          if (px[i] === g[0] && px[i + 1] === g[1] && px[i + 2] === g[2] && px[i + 3] === 255) {
            glut++;
            break;
          }
        }
      }
      // Orb: ~π·r² px je Zelle × 64 Zellen (r 5–7px) → deutlich > 1000
      expect(glut, `${id}: keine Glut-Palette-Orb-Pixel gefunden`).toBeGreaterThan(1000);
    }
  });
});

describe("composition.json (K3, Schema der Integrate-Lane)", () => {
  const comp = JSON.parse(readFileSync(new URL("composition.json", COVEN_DIR).pathname, "utf8"));

  it("wird vom Renderer-Parser akzeptiert (parseCovenComposition ≠ null)", () => {
    expect(parseCovenComposition(comp)).not.toBeNull();
  });

  it("Übergangs-part bleibt im Root-Atlas (Root-Brücke unangetastet)", () => {
    expect(comp.parts).toHaveLength(1);
    expect(comp.parts[0].rect).toEqual([0, 0, 192, 192]);
    // Root-Atlas/-Manifest/bridge.json: unverändert v1-Brücke (Integrate-Tests bleiben grün)
    const m = JSON.parse(readFileSync(new URL("boss.json", COVEN_DIR).pathname, "utf8"));
    expect(validateManifest(m)).toEqual([]);
    expect(m.source).toBe("v1-sprite");
    expect(m.bridge.reason).toBe("B2");
  });

  it("forgeParts: genau 3 Billboards, Priesterin dominant, Positionen/Orbs gültig", () => {
    expect(comp.forgeParts).toHaveLength(3);
    const ids = comp.forgeParts.map((p: { id: string }) => p.id);
    expect(ids).toEqual([...SUBJECTS]);
    const priestess = comp.forgeParts.find((p: { id: string }) => p.id === "coven_priesterin");
    for (const p of comp.forgeParts) {
      expect(p.rect).toEqual([0, 0, 1024, 1024]);
      expect(p.cellPx).toBe(128);
      expect(p.cols).toBe(8);
      expect(p.rows).toBe(8);
      expect(p.heightM).toBeGreaterThan(0);
      expect(p.offset.length).toBe(2);
      expect(Array.isArray(p.orbs)).toBe(true);
      expect(p.orbs.length).toBeGreaterThanOrEqual(1);
      const o = p.orbs[0];
      expect(o.u).toBeGreaterThan(0);
      expect(o.u).toBeLessThan(1);
      expect(o.v).toBeGreaterThan(0);
      expect(o.v).toBeLessThan(1);
      expect(o.rM).toBeGreaterThan(0);
      expect(existsSync(new URL(`${p.atlas}`, COVEN_DIR).pathname)).toBe(true);
    }
    // Priorität: das große Billboard ist die Priesterin
    expect(priestess.heightM).toBeGreaterThan(comp.forgeParts[1].heightM);
    expect(priestess.heightM).toBeGreaterThan(comp.forgeParts[2].heightM);
    // Positionen: Priesterin zentriert, Akolythen links/rechts ohne Deckung
    expect(priestess.offset[0]).toBe(0);
    const xs = comp.forgeParts.map((p: { offset: [number, number] }) => p.offset[0]);
    expect(new Set(xs).size).toBe(3);
  });

  it("forgeParts-Atlassumme dokumentiert (Budget §10: 192 MB Geräte-Texturbudget)", () => {
    let bytes = 0;
    for (const id of SUBJECTS) {
      const a = pngSize(new URL(`${id}/atlas.png`, COVEN_DIR).pathname);
      const n = pngSize(new URL(`${id}/atlas_normal.png`, COVEN_DIR).pathname);
      bytes += a.w * a.h * 4 + n.w * n.h * 4;
    }
    // 3 Subjekte à ~5,0 MB (128 px, m11-render3d-boss-atlas-rerender) ≈ 8,85 MB — gegen das Geräte-Budget (192 MB) locker im Rahmen
    expect(bytes).toBeGreaterThan(6 * 1024 * 1024);
    expect(bytes).toBeLessThan(192 * 1024 * 1024);
  });
});
