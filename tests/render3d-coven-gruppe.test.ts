/**
 * Tests: Coven-GRUPPE (Priesterin + 2 Akolythen) im Render3D-Pfad.
 * Lane m11-render3d-coven-gruppe, Grafik-Todo v2 Zeile 2.6.
 *
 * Gepinnt (K3):
 * - Gruppen-Parameter aus K2 (Game-Probe 15/15): 3 Rollen, Abstands-Band,
 *   Facing-Bezug (Front = 0, Okkant 0–7), Höhen-Band 2,4–3,0 m mit
 *   Bildhöhen-Reserve bei der Game-Kamera (dist 25 / fov 25 / 720 px,
 *   ≈ 43,3 px/m → ≥ 15 % Bildhöhe verlangt ≥ 2,5 m).
 * - Bodenkontakt: Fußanker = unterer Alpha-Rand des Sheets (footPadFrac),
 *   Priesterin bleibt dominant (größte Höhe).
 * - composition.json liefert genau 3 gültige forgeParts (8×8 @128 px);
 *   parseCovenForgeParts verwirft unvollständige Kompositionen hart.
 * - Erhalt-Pflichten: BellGolemPropLayer (SWAY 0,07 rad / Klöppel Z_M 0,32 /
 *   Glut 0xffb84d) und MoorQueenPropLayer-Konstanten unverändert.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";

import {
  BELL_GOLEM_CLAPPER_EMISSIVE_COLOR,
  BELL_GOLEM_CLAPPER_Z_M,
  BELL_GOLEM_SWAY_RAD,
  COVEN_GROUP,
  COVEN_OUTLINE,
  COVEN_ROLES,
  MOOR_QUEEN_GLOW_COLOR,
  MOOR_QUEEN_HOVER_M,
  MOOR_QUEEN_PROP_HEIGHT_M,
  MOOR_QUEEN_PROP_URL,
  MOOR_QUEEN_SWAY_RAD,
  MOOR_QUEEN_YAW_RAD,
  WORLD_HEIGHT_M,
  parseCovenForgeParts,
  covenOutlineUv,
  covenRoleFacing,
  covenRoleHeight,
  covenRoleOf,
  covenRoleOffset,
  type CovenRole,
} from "../src/render3d/bosses";

const COMPOSITION = JSON.parse(
  readFileSync("public/v2/bosses/coven/composition.json", "utf8"),
) as unknown;

/** Vorgabe-Band 12:15Z (Grafik-Todo 2.6): Bosse 2,4–3,0 m, ≥ 15 % Bildhöhe. */
const BAND = { minM: 2.4, maxM: 3.0, minHeightFrac: 0.15 } as const;
/** Game-Kamera: 720 px Höhe, 25° fov, dist 25 → 3,0 m ≈ 130 px (K1/K4-Probe). */
const PX_PER_M = 130 / 3;

describe("Coven-Gruppe: drei Figuren, feste Rollen (Priesterin zuerst)", () => {
  it("hat genau drei Rollen in fester Reihenfolge", () => {
    expect(COVEN_ROLES).toEqual(["priesterin", "akolyth1", "akolyth2"]);
  });

  it("ordnet forgePart-IDs den Rollen zu und lehnt Fremd-IDs ab", () => {
    expect(covenRoleOf("coven_priesterin")).toBe("priesterin");
    expect(covenRoleOf("coven_akolyth1")).toBe("akolyth1");
    expect(covenRoleOf("coven_akolyth2")).toBe("akolyth2");
    expect(covenRoleOf("coven_orakel")).toBeNull();
    expect(covenRoleOf("")).toBeNull();
  });
});

describe("Coven-Gruppe: Platzierung (K2, belegt durch Game-Probe)", () => {
  it("Akolythen stehen seitlich versetzt und hinter der Priesterin (kein Blob)", () => {
    expect(COVEN_GROUP.spreadM).toBeGreaterThanOrEqual(2.0);
    expect(COVEN_GROUP.spreadM).toBeLessThanOrEqual(3.0);
    expect(COVEN_GROUP.depthM).toBeGreaterThan(0); // Tiefenstaffelung
    expect(covenRoleOffset("priesterin")).toEqual([0, 0]);
    const [ax1, az1] = covenRoleOffset("akolyth1");
    const [ax2, az2] = covenRoleOffset("akolyth2");
    expect(ax1).toBe(-COVEN_GROUP.spreadM); // links
    expect(ax2).toBe(COVEN_GROUP.spreadM); // rechts
    expect(az1).toBe(COVEN_GROUP.depthM);
    expect(az2).toBe(COVEN_GROUP.depthM);
    // Seitenabstand beider Akolythen zueinander (K1: 137 px → 199 px nach Fix)
    expect(ax2 - ax1).toBeGreaterThanOrEqual(4.0);
  });

  it("jede Figur liegt im Boss-Größenband und schafft ≥ 15 % Bildhöhe", () => {
    for (const role of COVEN_ROLES) {
      const h = covenRoleHeight(role);
      expect(h).toBeGreaterThanOrEqual(BAND.minM);
      expect(h).toBeLessThanOrEqual(BAND.maxM);
      // Bildhöhen-Reserve: gemessen 2,75 m → 15,3 %, 3,0 m → 18,1 %
      expect(Math.round(h * PX_PER_M)).toBeGreaterThanOrEqual(Math.ceil(BAND.minHeightFrac * 720));
    }
  });

  it("Priesterin bleibt dominant (größte Höhe, vorne in der Mitte)", () => {
    expect(COVEN_GROUP.heightsM.priesterin).toBeGreaterThan(COVEN_GROUP.heightsM.akolyth1);
    expect(COVEN_GROUP.heightsM.priesterin).toBeGreaterThan(COVEN_GROUP.heightsM.akolyth2);
    expect(COVEN_GROUP.heightsM.priesterin).toBe(3.0);
  });

  it("Facing ist ein gültiger Oktant und für alle Rollen Front (0) zum Spieler", () => {
    for (const role of COVEN_ROLES) {
      const dir = covenRoleFacing(role);
      expect(Number.isInteger(dir)).toBe(true);
      expect(dir).toBeGreaterThanOrEqual(0);
      expect(dir).toBeLessThanOrEqual(7);
      // K2: keine Drehung ohne Messbefund (kein Blind-Tuning) — Front = 0
      expect(dir).toBe(0);
      expect(COVEN_GROUP.facing[role]).toBe(0);
    }
  });

  it("Silhouetten-Trennung und Schatten-Vertrag sind gepinnt", () => {
    expect(COVEN_GROUP.minGapPx).toBe(8);
    expect(COVEN_GROUP.shadowScaleFrac).toBe(0.55);
    expect(COVEN_GROUP.groundLiftM).toBe(0);
    expect(COVEN_GROUP.depthM).toBe(0.3);
  });
});

describe("Coven-Gruppe: Bodenkontakt (Fußanker = Sheet-Alpha-Rand)", () => {
  it("footPadFrac entspricht dem gemessenen unteren Alpha-Rand (dir 0, min über 8 Frames)", () => {
    expect(COVEN_GROUP.footPadFrac.priesterin).toBeCloseTo(2 / 128, 6);
    expect(COVEN_GROUP.footPadFrac.akolyth1).toBeCloseTo(4 / 128, 6);
    expect(COVEN_GROUP.footPadFrac.akolyth2).toBeCloseTo(3 / 128, 6);
  });

  it("Absenkung bleibt klein (< 0,1 m) und nie negativ", () => {
    for (const role of COVEN_ROLES) {
      const sink = covenRoleHeight(role) * COVEN_GROUP.footPadFrac[role];
      expect(sink).toBeGreaterThanOrEqual(0);
      expect(sink).toBeLessThan(0.1);
    }
  });
});

describe("Coven-Gruppe: composition.json forgeParts", () => {
  it("liefert genau 3 gültige Forge-Teile mit 8×8-Sheets @128 px", () => {
    const parts = parseCovenForgeParts(COMPOSITION);
    expect(parts).toHaveLength(3);
    expect(parts.map((p) => covenRoleOf(p.id))).toEqual(["priesterin", "akolyth1", "akolyth2"]);
    for (const p of parts) {
      expect(p.cellPx).toBe(128);
      expect(p.cols).toBe(8);
      expect(p.rows).toBe(8);
      expect(p.framesPerDir).toBe(8);
      expect(p.rect).toEqual([0, 0, 1024, 1024]);
      expect(p.atlas).toMatch(/^coven_(priesterin|akolyth[12])\/atlas\.png$/);
      expect(p.atlasNormal).toMatch(/^coven_(priesterin|akolyth[12])\/atlas_normal\.png$/);
    }
    // Jede Rolle hat ihren eigenen Atlas (kein gemeinsamer Root-Atlas).
    expect(new Set(parts.map((p) => p.atlas)).size).toBe(3);
  });

  it("verwirft unvollständige Kompositionen statt sie halb zu rendern", () => {
    const base = parseCovenForgeParts(COMPOSITION);
    expect(parseCovenForgeParts(null)).toEqual([]);
    expect(parseCovenForgeParts({})).toEqual([]);
    expect(parseCovenForgeParts({ forgeParts: base.slice(0, 2) })).toEqual([]);
    expect(parseCovenForgeParts({ forgeParts: [...base, base[0]] })).toEqual([]);
    const broken = { forgeParts: [{ ...base[0], rect: [0, 0, 1024] }, base[1], base[2]] };
    expect(parseCovenForgeParts(broken)).toEqual([]);
    const noHeight = { forgeParts: [{ ...base[0], heightM: 0 }, base[1], base[2]] };
    expect(parseCovenForgeParts(noHeight)).toEqual([]);
  });
});

describe("Coven-Gruppe: Silhouetten-Kontur (AD-R1 Punkt 1+3, kein Re-Forge)", () => {
  it("ist dunkelrot, 1 Texel breit und nicht aufhellend-hell", () => {
    const [r, g, b] = COVEN_OUTLINE.colorLinear;
    expect(COVEN_OUTLINE.texels).toBe(1);
    expect(r).toBeGreaterThan(0.15); // steht gegen den Nachtboden
    expect(r).toBeLessThan(0.4); // bleibt dunkelrot, kein Glow/Saum
    expect(g).toBeLessThan(0.1);
    expect(b).toBeLessThan(0.1);
    expect(r).toBeGreaterThan(g * 5); // Rot-Dominanz (Rot/Grün-Trennung)
    expect(r).toBeGreaterThan(b * 5);
  });

  it("rechnet den Kontur-Radius als exakt 1 Atlas-Texel in UV (1024er Atlas)", () => {
    expect(covenOutlineUv(1024, 1024)).toEqual([1 / 1024, 1 / 1024]);
    expect(covenOutlineUv(512, 256)).toEqual([1 / 512, 1 / 256]);
  });
});

describe("Erhalt-Pflicht: Nachbar-Layer in bosses.ts unverändert", () => {
  it("BellGolem: SWAY 0,07 rad, Klöppel Z_M 0,32, Glut 0xffb84d", () => {
    expect(BELL_GOLEM_SWAY_RAD).toBe(0.07);
    expect(BELL_GOLEM_CLAPPER_Z_M).toBe(0.32);
    expect(BELL_GOLEM_CLAPPER_EMISSIVE_COLOR).toBe(0xffb84d);
  });

  it("MoorQueen: Prop-URL/Höhe und Pose-Konstanten unverändert", () => {
    expect(MOOR_QUEEN_PROP_URL).toBe("/v2/enemies/moor-queen/model.glb");
    expect(MOOR_QUEEN_PROP_HEIGHT_M).toBe(WORLD_HEIGHT_M.moor_queen);
    expect(MOOR_QUEEN_GLOW_COLOR).toBe(0x59ffe6);
    expect(MOOR_QUEEN_HOVER_M).toBe(0.15);
    expect(MOOR_QUEEN_SWAY_RAD).toBe(0.035);
    expect(MOOR_QUEEN_YAW_RAD).toBe(0.12);
  });
});

// Absichtlich unbenutzt: hält CovenRole im Test-Import sichtbar für typsichere
// Erweiterungen der Pins (Rollen-Array oben ist der eigentliche Vertrag).
const _roles: readonly CovenRole[] = COVEN_ROLES;
void _roles;
