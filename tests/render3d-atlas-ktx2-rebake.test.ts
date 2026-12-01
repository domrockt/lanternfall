// Vertragstest der Lane m11-render3d-atlas-ktx2-rebake (K4):
// Der kombinierte ASTC-Atlas (public/v2/enemies/atlas-combined.*) muss zum
// aktuellen per-Typ-Sheet-Satz passen. Geprueft werden nur die committeten
// Deliverables + die reinen Parser-Funktionen aus src/render3d/sprites.ts
// (kein src/render3d/**-Edit, kein Umgehen des Stale-Guards: die Runtime
// entscheidet weiterhin selbst ueber Manifest-Checksumme + Capability).
//
// Warum diese Pins: der Guard in sprites.ts vergleicht FNV-1a-32 des
// Runtime-Bakes mit manifest.checksum. Aendert eine Lane ein Sheet, ohne neu
// zu backen, bindet der Renderer stillschweigend 2304² RGBA8 (28,3 MB) statt
// ASTC (7,08 MB). Der Sheet-Satz-Hash + ktx2Hash machen diese Drift sichtbar,
// ohne den Browser zu brauchen.
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { createHash } from "node:crypto";
// @ts-ignore
import { existsSync, readFileSync, readdirSync } from "node:fs";
// @ts-ignore
import { resolve } from "node:path";
import {
  ATLAS_COLS,
  CELL,
  VK_FORMAT_ASTC_4X4_UNORM_BLOCK,
  VK_FORMAT_ASTC_6X6_UNORM_BLOCK,
  parseKtx2Astc,
} from "../src/render3d/sprites";

const ROOT = resolve("public/v2/enemies");
const KTX2_PATH = resolve(ROOT, "atlas-combined.ktx2");
const MANIFEST_PATH = resolve(ROOT, "atlas-combined.json");

interface Manifest {
  vkFormat: number;
  blockW: number;
  blockH: number;
  edge: number;
  blocks: number;
  levelCount: number;
  compressedBytes: number;
  checksum: number;
  bakedAt: string;
  sheets: Record<string, string>;
  sheetSetSha256: string;
  ktx2Sha256: string;
  payloadSha256: string;
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
const ktx2 = readFileSync(KTX2_PATH);

function sha256(buf: Uint8Array | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** per-Typ-Sheets auf Platte (Ordnernamen mit atlas.png). */
function sheetHashes(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of readdirSync(ROOT, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = resolve(ROOT, e.name, "atlas.png");
    if (existsSync(p)) out[e.name] = sha256(readFileSync(p));
  }
  return out;
}

describe("Manifest ↔ KTX2-Container (Rebake-Stand)", () => {
  const ab = ktx2.buffer.slice(ktx2.byteOffset, ktx2.byteOffset + ktx2.byteLength);
  const parsed = parseKtx2Astc(ab);

  it("KTX2-Header ist gueltig und passt zum Manifest", () => {
    expect(parsed).not.toBeNull();
    expect(parsed!.vkFormat).toBe(manifest.vkFormat);
    expect(parsed!.width).toBe(manifest.edge);
    expect(parsed!.height).toBe(manifest.edge);
    expect(parsed!.levels.length).toBe(manifest.levelCount);
    // Kante = Blockzahl × Zellraster (6 × 4 × 96 = 2304), keine Hardpin-Zahl.
    expect(manifest.edge).toBe(manifest.blocks * ATLAS_COLS * CELL);
  });

  it("vkFormat, Blockgroesse und Level-Bytes folgen der ASTC-Formel", () => {
    const expected = new Map([
      [VK_FORMAT_ASTC_4X4_UNORM_BLOCK, [4, 4]],
      [VK_FORMAT_ASTC_6X6_UNORM_BLOCK, [6, 6]],
    ]);
    const block = expected.get(manifest.vkFormat);
    expect(block).toBeDefined();
    expect([manifest.blockW, manifest.blockH]).toEqual(block);

    let sum = 0;
    for (const lv of parsed!.levels) {
      const blocks = Math.ceil(lv.width / manifest.blockW) * Math.ceil(lv.height / manifest.blockH);
      expect(lv.data.length).toBe(blocks * 16);
      sum += lv.data.length;
    }
    expect(manifest.compressedBytes).toBe(sum);
    // Abnahme-Grenze der Lane: <= 8 MB komprimiert (Mips eingeschlossen).
    expect(manifest.compressedBytes).toBeLessThanOrEqual(8_000_000);
  });
});

describe("Manifest referenziert alle per-Typ-Sheets mit passender Checksumme", () => {
  const onDisk = sheetHashes();

  it("Sheet-Liste ist vollstaendig (kein Sheet fehlt/ueberzaehlig)", () => {
    expect(Object.keys(manifest.sheets).sort()).toEqual(Object.keys(onDisk).sort());
    expect(Object.keys(onDisk).length).toBeGreaterThanOrEqual(8); // mind. die 8 gehaerteten Typen
  });

  it("je Sheet passt der gespeicherte sha256 zum File", () => {
    for (const [type, hash] of Object.entries(manifest.sheets)) {
      expect(onDisk[type], `Sheet ${type} fehlt auf Platte`).toBeDefined();
      expect(hash, `Sheet ${type} driftet seit dem Bake — neu backen`).toBe(onDisk[type]);
    }
  });

  it("Sheet-Satz-Hash (sortiert type:sha256) ist reproduzierbar", () => {
    const recomputed = sha256(
      Object.keys(onDisk).sort().map((t) => `${t}:${onDisk[t]}`).join("\n"),
    );
    expect(manifest.sheetSetSha256).toBe(recomputed);
  });

  it("die 8 gehaerteten Typen der hardalpha-Lane sind im Satz", () => {
    for (const t of ["banshee", "skeleton", "scarecrow", "bogzombie", "cultist", "harpy", "imp", "golem"]) {
      expect(manifest.sheets[t], `${t} fehlt im Re-Bake`).toBeTruthy();
    }
  });
});

describe("Determinismus-/Integritaets-Pins", () => {
  it("ktx2Sha256 passt zur committeten Datei", () => {
    expect(manifest.ktx2Sha256).toBe(sha256(ktx2));
  });

  it("payloadSha256 ist der Inhalt ohne Zeitstempel (zwei Bakes ⇒ gleicher Wert)", () => {
    const { bakedAt: _b, payloadSha256: _p, ...payload } = manifest;
    expect(manifest.bakedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(manifest.payloadSha256).toBe(sha256(JSON.stringify(payload)));
    expect(manifest.payloadSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("checksum (Stale-Guard-Vertrag) ist gesetzt, nicht der RGBA8-Platzhalter", () => {
    // FNV-1a-32 des Runtime-Bakes; 0 wäre ein Nie-gebacken-Platzhalter.
    expect(Number.isInteger(manifest.checksum)).toBe(true);
    expect(manifest.checksum).toBeGreaterThan(0);
  });
});
