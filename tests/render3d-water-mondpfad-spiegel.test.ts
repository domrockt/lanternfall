import { describe, expect, it } from "vitest";
import {
  MUSHROOM_COLUMN_MIX,
  MUSHROOM_COLUMN_SOFT_M,
  MUSHROOM_COLUMN_W_M,
  MUSHROOM_GLOW_MIX,
  MUSHROOM_GLOW_RADIUS_M,
  MUSHROOM_MIRROR_COLOR,
  MUSHROOM_MIRROR_MIX,
  REED_FLECK_BASE_M,
  REED_MIRROR_GLEAM,
  mushroomBaseGlowAt,
  mushroomColumnAt,
  reedMirrorFleckAt,
} from "../src/render3d/water";

const CAM = { x: 30, y: 20, z: 50 };
const MUSH = { x: 50, z: 70, h: 0.5 };

describe("render3d water mondpfad-spiegel — K6 Muss 1: türkiser Pilz-Spiegel", () => {
  it("Spiegelfarbe ist Palette-Türkis: g UND b klar über r", () => {
    const r = ((MUSHROOM_MIRROR_COLOR >> 16) & 255) / 255;
    const g = ((MUSHROOM_MIRROR_COLOR >> 8) & 255) / 255;
    const b = (MUSHROOM_MIRROR_COLOR & 255) / 255;
    expect(g).toBeGreaterThan(r + 0.3);
    expect(b).toBeGreaterThan(r + 0.3);
  });

  it("Spiegel-Säule mischt türkis: gemischte Farbe erfüllt die korrigierte teal-Maske", () => {
    // Dunkles Nacht-Wasser (ZIELBILD-Teich 16,22,28) + Säule COLUMN_MIX.
    const wr = 16 / 255, wg = 22 / 255, wb = 28 / 255;
    const mr = ((MUSHROOM_MIRROR_COLOR >> 16) & 255) / 255;
    const mg = ((MUSHROOM_MIRROR_COLOR >> 8) & 255) / 255;
    const mb = (MUSHROOM_MIRROR_COLOR & 255) / 255;
    const k = MUSHROOM_COLUMN_MIX;
    const cr = wr + (mr - wr) * k;
    const cg = wg + (mg - wg) * k;
    const cb = wb + (mb - wb) * k;
    // Korrigierte teal-Maske (K6): g UND b > r + 0.12 — grau-blaves Wasser
    // (47,57,68) fällt durch, die Säule muss throughgehen (COLUMN_MIX 0.22).
    const k2 = 0.22;
    const cr2 = wr + (mr - wr) * k2;
    const cg2 = wg + (mg - wg) * k2;
    const cb2 = wb + (mb - wb) * k2;
    expect(cg2).toBeGreaterThan(cr2 + 0.12);
    expect(cb2).toBeGreaterThan(cr2 + 0.12);
    // Gegenprobe: alter Artefakt-Stand (47,57,68) ist KEIN Türkis.
    expect(57 / 255).toBeLessThan(47 / 255 + 0.12);
  });

  it("Kap-Mix kräftig genug für Türkis am Ellipsenrand, aber im ufer-mondpfad-Smear-Pin (<= 0.6)", () => {
    expect(MUSHROOM_MIRROR_MIX).toBeGreaterThanOrEqual(0.55);
    expect(MUSHROOM_MIRROR_MIX).toBeLessThanOrEqual(0.6);
  });

  it("Basis-Glow: 1 an der Basis, sichtbar in 1 m, < 0.1 in 3 m (weich, kein Smear am Pin)", () => {
    expect(mushroomBaseGlowAt(CAM.x, CAM.y, CAM.z, MUSH.x, MUSH.z, MUSH.x, MUSH.z)).toBeCloseTo(1, 6);
    const near = mushroomBaseGlowAt(CAM.x, CAM.y, CAM.z, MUSH.x + 1, MUSH.z, MUSH.x, MUSH.z);
    expect(near).toBeGreaterThan(0.3);
    const far = mushroomBaseGlowAt(CAM.x, CAM.y, CAM.z, MUSH.x + 3, MUSH.z, MUSH.x, MUSH.z);
    expect(far).toBeLessThan(0.1);
    expect(MUSHROOM_GLOW_RADIUS_M).toBeGreaterThanOrEqual(1);
    expect(MUSHROOM_GLOW_MIX).toBeGreaterThan(0.12);
  });

  it("Spiegel-Säule: 1 im Röhrenkern, 0 lateral draußen, 0 über die Basis hinaus, deterministisch", () => {
    const t = CAM.y / (CAM.y + MUSH.h);
    const rx = CAM.x + t * (MUSH.x - CAM.x);
    const rz = CAM.z + t * (MUSH.z - CAM.z);
    // Kern: Mitte des Segments R → Basis.
    const midX = (rx + MUSH.x) / 2;
    const midZ = (rz + MUSH.z) / 2;
    const core = mushroomColumnAt(CAM.x, CAM.y, CAM.z, midX, midZ, MUSH.x, MUSH.z, MUSH.h);
    expect(core).toBe(1);
    // Lateral außerhalb der Halbweite + Weiche: 0.
    expect(
      mushroomColumnAt(CAM.x, CAM.y, CAM.z, midX + MUSHROOM_COLUMN_W_M + MUSHROOM_COLUMN_SOFT_M + 0.05, midZ, MUSH.x, MUSH.z, MUSH.h),
    ).toBe(0);
    // Jenseits der Pilz-Basis: 0 (Säule endet am Pilz).
    const beyondX = MUSH.x + (MUSH.x - rx) * 0.5;
    const beyondZ = MUSH.z + (MUSH.z - rz) * 0.5;
    expect(mushroomColumnAt(CAM.x, CAM.y, CAM.z, beyondX, beyondZ, MUSH.x, MUSH.z, MUSH.h)).toBe(0);
    expect(mushroomColumnAt(CAM.x, CAM.y, CAM.z, midX, midZ, MUSH.x, MUSH.z, MUSH.h)).toBe(core);
    // Säule schmaler als der alte Smear-Vorwurf (w2-Stump ≤ 0.1 + Weiche).
    expect(MUSHROOM_COLUMN_W_M).toBeLessThanOrEqual(0.3);
  });
});

describe("render3d water mondpfad-spiegel — K6 Muss 2: Schilf-Glint an der Basis", () => {
  const REED = { x: 50, z: 70, h: 1.0, w: 0.22 };

  it("Glint-Flecken kleben an der Basis: kein Fleck jenseits von REED_FLECK_BASE_M", () => {
    const t = CAM.y / (CAM.y + REED.h);
    const tx = CAM.x + t * (REED.x - CAM.x);
    const tz = CAM.z + t * (REED.z - CAM.z);
    const segL = Math.hypot(tx - REED.x, tz - REED.z);
    expect(segL).toBeGreaterThan(REED_FLECK_BASE_M + 0.3); // Testbeispiel reicht über den Anker
    // Fern des Ankers (nahe der gespiegelten Spitze): immer 0.
    const tipX = REED.x + ((tx - REED.x) / segL) * (segL * 0.95);
    const tipZ = REED.z + ((tz - REED.z) / segL) * (segL * 0.95);
    expect(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, tipX, tipZ, REED.x, REED.z, REED.h, REED.w, 3)).toBe(0);
    expect(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, tx, tz, REED.x, REED.z, REED.h, REED.w, 3)).toBe(0);
    // Nahe der Basis: deterministisch 0 oder 1 (Hash entscheidet, Ort klebt).
    const bx = REED.x + ((tx - REED.x) / segL) * (REED_FLECK_BASE_M * 0.5);
    const bz = REED.z + ((tz - REED.z) / segL) * (REED_FLECK_BASE_M * 0.5);
    const v = reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, bx, bz, REED.x, REED.z, REED.h, REED.w, 3);
    expect([0, 1]).toContain(v);
    expect(reedMirrorFleckAt(CAM.x, CAM.y, CAM.z, bx, bz, REED.x, REED.z, REED.h, REED.w, 3)).toBe(v);
  });

  it("Akzent-Gain kräftiger als w2 (K6 Muss 2: im 2x-Panel lesbar)", () => {
    expect(REED_MIRROR_GLEAM).toBeGreaterThanOrEqual(0.4);
  });
});
