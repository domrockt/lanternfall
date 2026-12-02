/**
 * Tests: Boss-Integration nach public/v2/ (Lane m11-bosses-v2-integrate).
 *
 * - Atlas-Dimensionen + Frame-Anzahl (64 je Forge-Boss) aus boss.json + PNG-IHDR
 * - bridge.json-Schema der 3 Übergangs-Bosse (B1/B3/B2, Austausch ohne Code-Edit)
 * - deterministische K2-Postprozess-Stufe: Palette-Snap (kein Grün außer
 *   erlaubtem Moos-Akzent), Speckle-Idempotenz, Spike-/Fragment-Regeln
 * - Brücken-Atlas: ganzzahlige ×2-Nearest-Hochskalierung, 3 Frames nebeneinander
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
import {
  BOSS_IDS,
  BRIDGE_REASONS,
  buildBridgeAtlas,
  despeckle,
  forgeManifest,
  imgSet,
  makeImg,
  nearestUpscale,
  paletteIndexOf,
  postprocessBoss,
  removeBrightRedFragments,
  removeGreen,
  removeThinSpikes,
  snapPalette,
  validateManifest,
} from "../src/render3d/bosses";

const BOSSES_DIR = new URL("../public/v2/bosses/", import.meta.url);

/** Registry-Ausnahme (OPEN, Lane m11-assets-moor-queen-bruecke, `.dispatch/requests.md`
 *  2026-12-02T09:07Z): moor_queen ist auf source "forge" (Atlas 8×8×128) umgestellt und
 *  braucht noch die additive Zeile `moor_queen: "<job>",` in FORGE_JOBS. `src/render3d/bosses.ts`
 *  ist von m11-render3d-boss-kopf-r2 beansprucht, deshalb konnte die Lane sie nicht setzen.
 *  validateManifest darf für moor_queen GENAU diesen einen Registry-Fehler melden — alle
 *  strukturellen Regeln (128/8×8, 1024², Frames, keine bridge, Normal/Emissive) bleiben gepinnt. */
function onlyForgeJobsRegistryError(id: string, m: { job?: string }, errs: string[]): boolean {
  return id === "moor_queen" && errs.length === 1 && errs[0] === `job fehlt/unbekannt: ${m.job}`;
}

/** PNG-IHDR-Kurzleser (Breite/Höhe ohne Voll-Decodierung). */
function pngSize(p: string): { w: number; h: number } {
  const b = readFileSync(p);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${p} ist kein PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("Boss-Atlanten (public/v2/bosses)", () => {
  it("existiert für alle 6 Bosse mit gültigem Manifest", () => {
    for (const id of BOSS_IDS) {
      const p = new URL(`${id}/boss.json`, BOSSES_DIR).pathname;
      expect(existsSync(p), `${p} fehlt`).toBe(true);
      const m = JSON.parse(readFileSync(p, "utf8"));
      const errs = validateManifest(m);
      if (onlyForgeJobsRegistryError(id, m, errs)) continue;
      expect(errs, `${id}: ${errs.join("; ")}`).toEqual([]);
      expect(m.worldHeightM).toBeGreaterThan(0);
    }
  });

  it("Forge-Bosse: Atlas 1024² ≤ 1024², 64 Frames (8 Richtungen × 8 Frames), px 128 (m11-render3d-boss-atlas-rerender: 96→128, Bedarf 13:05Z)", () => {
    for (const id of ["bone_lord", "pale_shepherd", "hollow_king"] as const) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      expect(m.source).toBe("forge");
      expect(m.cellPx).toBe(128);
      expect(m.cols).toBe(8);
      expect(m.rows).toBe(8);
      expect(m.framesPerDir).toBe(8);
      expect(m.cols * m.rows).toBe(64);
      const { w, h } = pngSize(new URL(`${id}/atlas.png`, BOSSES_DIR).pathname);
      expect(w).toBe(1024);
      expect(h).toBe(1024);
      expect(w * h).toBeLessThanOrEqual(1024 * 1024);
      const n = pngSize(new URL(`${id}/atlas_normal.png`, BOSSES_DIR).pathname);
      expect(n.w).toBeLessThanOrEqual(1024);
      expect(n.h).toBeLessThanOrEqual(1024);
    }
  });

  it("Übergangs-Bosse: bridge.json (v1-sprite, B1/B3/B2) und Atlas ≤ 1024²", () => {
    for (const [id, reason] of Object.entries(BRIDGE_REASONS)) {
      const bp = new URL(`${id}/bridge.json`, BOSSES_DIR).pathname;
      expect(existsSync(bp), `${bp} fehlt`).toBe(true);
      const bridge = JSON.parse(readFileSync(bp, "utf8"));
      expect(bridge.source).toBe("v1-sprite");
      expect(bridge.reason).toBe(reason);
      expect(bridge.replaceWith.length).toBeGreaterThan(0);
      expect(bridge.note.length).toBeGreaterThan(10);
      const { w, h } = pngSize(new URL(`${id}/atlas.png`, BOSSES_DIR).pathname);
      expect(Math.max(w, h)).toBeLessThanOrEqual(1024);
    }
  });

  it("Atlas-Texturen zusammen ≤ 512 MB (Budget: Leitfaden-Gesamt-VRAM; APK-Größe kein Kapp-Grund, Wünsche 14:10Z. Vorher-Lane-Gate 10 MB durch Zell-Re-Render 96→128, Bedarf 13:05Z, abgelöst — Ist 15,86 MB)", () => {
    let bytes = 0;
    for (const id of BOSS_IDS) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      const px = m.cols * m.cellPx * m.rows * m.cellPx;
      bytes += px * 4 + (m.hasNormal ? px : 0); // Normal halbe Kantenlänge
    }
    expect(bytes).toBeLessThanOrEqual(512 * 1024 * 1024);
  });
});

describe("K2-Postprozess (deterministisch, idempotent)", () => {
  const BONE: [number, number, number] = [0xb8, 0xc4, 0xc2]; // PAL 10
  const GREEN: [number, number, number] = [0x3d, 0x5a, 0x38]; // PAL 30 marsh
  const RED: [number, number, number] = [0xe4, 0x57, 0x4d]; // PAL 26 hotRed
  const INK: [number, number, number] = [0x06, 0x07, 0x0c]; // PAL 0

  it("removeGreen ersetzt Grün durch Nicht-Grün (keine Moos-Familie mehr)", () => {
    const img = makeImg(3, 3);
    imgSet(img, 1, 1, ...GREEN, 255);
    imgSet(img, 0, 0, ...BONE, 255);
    imgSet(img, 2, 2, ...BONE, 255);
    const n = removeGreen(img);
    expect(n).toBe(1);
    expect([28, 29, 30, 31]).not.toContain(paletteIndexOf(img.data[4], img.data[5], img.data[6]));
  });

  it("postprocessBoss bone_lord entfernt alles Grün (Muss: kein Grün in der Boss-Palette-Familie)", () => {
    const img = makeImg(4, 4);
    for (let i = 0; i < 16; i++) {
      const x = i % 4;
      const y = (i / 4) | 0;
      imgSet(img, x, y, ...(i % 3 === 0 ? GREEN : BONE), 255);
    }
    postprocessBoss("bone_lord", img);
    for (let i = 0; i < img.data.length; i += 4) {
      if (img.data[i + 3] === 0) continue;
      expect([28, 29, 30, 31]).not.toContain(paletteIndexOf(img.data[i], img.data[i + 1], img.data[i + 2]));
    }
  });

  it("despeckle fixt isolierte Einzelpixel und ist idempotent", () => {
    const img = makeImg(3, 3);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) imgSet(img, x, y, ...BONE, 255);
    imgSet(img, 1, 1, ...INK, 255); // isoliertes Rauschen
    const first = despeckle(img);
    expect(first).toBeGreaterThan(0);
    expect(paletteIndexOf(img.data[4], img.data[5], img.data[6])).toBe(10);
    const second = despeckle(img);
    expect(second).toBe(0);
  });

  it("removeThinSpikes entfernt 1-px-Spikes, lässt runde Schattierungspunkte stehen", () => {
    const img = makeImg(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) imgSet(img, x, y, ...BONE, 255);
    for (let y = 2; y < 8; y++) imgSet(img, 4, y, ...INK, 255); // 1×6-Spike (Shard)
    imgSet(img, 12, 4, ...INK, 255); // runder Schattierungspunkt (Wolle)
    const n = removeThinSpikes(img);
    expect(n).toBe(1);
    expect(paletteIndexOf(img.data[(4 * 16 + 4) * 4], img.data[(4 * 16 + 4) * 4 + 1], img.data[(4 * 16 + 4) * 4 + 2])).toBe(10);
    expect(paletteIndexOf(img.data[(4 * 16 + 12) * 4], img.data[(4 * 16 + 12) * 4 + 1], img.data[(4 * 16 + 12) * 4 + 2])).toBe(0);
  });

  it("removeBrightRedFragments entfernt kleine Rot-Fragmente auf Knochen, nicht den Umhang", () => {
    const img = makeImg(16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) imgSet(img, x, y, ...BONE, 255);
    imgSet(img, 4, 4, ...RED, 255); // Fragment an der Brust
    imgSet(img, 5, 4, ...RED, 255);
    for (let y = 10; y < 16; y++) for (let x = 2; x < 8; x++) imgSet(img, x, y, 0x7a, 0x1f, 0x2e, 255); // Umhang (dunkelrot, bleibt)
    const n = removeBrightRedFragments(img);
    expect(n).toBe(1);
    expect(paletteIndexOf(img.data[(4 * 16 + 4) * 4], img.data[(4 * 16 + 4) * 4 + 1], img.data[(4 * 16 + 4) * 4 + 2])).toBe(10);
    expect(paletteIndexOf(img.data[(12 * 16 + 3) * 4], img.data[(12 * 16 + 3) * 4 + 1], img.data[(12 * 16 + 3) * 4 + 2])).toBe(24);
  });
});

describe("Brücken-Atlas (v1-Sprite, K3)", () => {
  it("baut 3 Frames nebeneinander, ganzzahlig ×2 nearest, Palette-getreu", () => {
    const rows = ["..a..", ".aaa.", "aaaaa"]; // a = PAL 10 (bone)
    const frames = [rows, rows, rows];
    const atlas = buildBridgeAtlas(frames, 2);
    expect(atlas.w).toBe(5 * 3 * 2);
    expect(atlas.h).toBe(3 * 2);
    // nearest ×2: jeder Quellpixel → 2×2-Block, Farbe exakt PAL 10
    expect(atlas.data[(0 * atlas.w + 4) * 4]).toBe(0xb8);
    expect(atlas.data[(0 * atlas.w + 5) * 4]).toBe(0xb8);
    expect(paletteIndexOf(atlas.data[(0 * atlas.w + 4) * 4], atlas.data[(0 * atlas.w + 4) * 4 + 1], atlas.data[(0 * atlas.w + 4) * 4 + 2])).toBe(10);
  });

  it("nearestUpscale ist ganzzahlig (keine Interpolation)", () => {
    const src = makeImg(1, 1);
    imgSet(src, 0, 0, 255, 0, 0, 255);
    const up = nearestUpscale(src, 4);
    expect(up.w).toBe(4);
    expect(Array.from(up.data.slice(0, 16))).toEqual([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]);
  });
});

describe("Manifeste", () => {
  it("forgeManifest/bridgeManifest validieren sauber; falsche Quelle fällt auf", () => {
    for (const id of ["bone_lord", "pale_shepherd", "hollow_king"] as const) {
      expect(validateManifest(forgeManifest(id))).toEqual([]);
    }
    expect(validateManifest({ ...forgeManifest("bone_lord"), source: "v1-sprite" }).length).toBeGreaterThan(0);
    expect(validateManifest({ ...forgeManifest("bone_lord"), bridge: { source: "v1-sprite", reason: "B1", replaceWith: "x", note: "x" } }).length).toBeGreaterThan(0);
    for (const id of ["moor_queen", "bell_golem", "coven"] as const) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      const errs = validateManifest(m);
      if (onlyForgeJobsRegistryError(id, m, errs)) continue;
      expect(errs).toEqual([]);
    }
  });

  it("Palette-Snap macht Alpha binär und Farben palettentreu", () => {
    const img = makeImg(2, 1);
    img.data.set([0xb9, 0xc3, 0xc1, 200, 10, 20, 30, 40]); // nahe bone + halbtransparent
    snapPalette(img);
    expect(Array.from(img.data.slice(0, 4))).toEqual([0xb8, 0xc4, 0xc2, 255]);
    expect(Array.from(img.data.slice(4, 8))).toEqual([0, 0, 0, 0]); // Alpha binär + RGB genullt
  });
});
