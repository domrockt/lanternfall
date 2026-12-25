import { describe, expect, it } from "vitest";
import {
  CHEST_DETAIL,
  applyChestDetail,
  chestBakeWorldHeight,
  chestPartEmissive,
  chestRecipe,
  chestRoleColorHex,
} from "../src/render3d/chest";
import { C, PAL } from "../src/palette";

/**
 * Lane m11-render3d-chest-kern-geometrie (K2/K3): Der Detail-Pass der
 * Truhen-Bake ist eine reine Pixel-Funktion (kein WebGL) und wird hier mit
 * einer synthetischen Zelle geprueft: gestufter Kern statt Weissblock,
 * Deckel-Rim/Fase, Plankenfugen, Eisenband-Hellkante — ohne Alpha-Loecher.
 */
const W = 64;
const H = 64;
const set = (d: Uint8ClampedArray, x: number, y: number, hex: number, a = 255) => {
  const i = (y * W + x) * 4;
  d[i] = (hex >> 16) & 255;
  d[i + 1] = (hex >> 8) & 255;
  d[i + 2] = hex & 255;
  d[i + 3] = a;
};
const luma = (d: Uint8ClampedArray, x: number, y: number) => {
  const i = (y * W + x) * 4;
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
};
const countOpaque = (d: Uint8ClampedArray) => {
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++;
  return n;
};

/** Synthetische Truhe: Deckel (Holz) oben, Kern-Rechteck, Koerper + 2 Baender. */
function syntheticChest(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4);
  const wood = PAL[C.emberBrown];
  const metal = PAL[C.blueGrey];
  for (let y = 0; y < H; y++) {
    for (let x = 10; x < 54; x++) {
      if (y < 24) set(d, x, y, wood); // Deckelflaeche
      else set(d, x, y, wood); // Koerper
    }
  }
  // Eisenbaender links/rechts (blueGrey, 4 px breit).
  for (let y = 0; y < H; y++) {
    for (const x0 of [12, 50]) for (let x = x0; x < x0 + 4; x++) set(d, x, y, metal);
  }
  // Kern: flaches lanternWhite-Rechteck (das AD-Bild: 32x29-Weissblock).
  const beam = PAL[C.lanternWhite];
  for (let y = 6; y < 22; y++) for (let x = 24; x < 44; x++) set(d, x, y, beam);
  return d;
}

describe("applyChestDetail — Kern-Silhouette", () => {
  it("ersetzt den Weissblock durch eine gestufte Flamme (nur eine kleine Spitze bleibt weiss)", () => {
    const d = syntheticChest();
    // Der Bake schreibt den Strahl als flaches lanternWhite (MeshBasicMaterial);
    // erst der Welt-Shader hebt ihn ueber 250 Luma — hier zaehlt die Farbe.
    const warmWhite = (d2: Uint8ClampedArray, x: number, y: number) => {
      const i = (y * W + x) * 4;
      return d2[i + 3] > 127 && d2[i] >= 250 && d2[i + 1] >= 235 && d2[i + 2] >= 215;
    };
    const whiteBefore = (() => {
      let n = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (warmWhite(d, x, y)) n++;
      return n;
    })();
    expect(whiteBefore).toBe(20 * 16); // 320 px Weissblock
    applyChestDetail(d, W, H, "open");
    let whiteAfter = 0, minY = H, maxY = -1, minX = W, maxX = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (d[(y * W + x) * 4 + 3] <= 127) continue;
        if (warmWhite(d, x, y)) {
          whiteAfter++;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
        }
      }
    }
    // Kern-Spitze: <= 2 % des alten Blocks, bbox deutlich schmaler als 20 px.
    expect(whiteAfter).toBeGreaterThan(0);
    expect(whiteAfter).toBeLessThanOrEqual(whiteBefore * 0.02);
    expect(maxX - minX + 1).toBeLessThanOrEqual(8);
  });

  it("laesst die Silhouette intakt (keine Alpha-Loecher beim Zuruecknehmen des Strahls)", () => {
    const before = syntheticChest();
    const after = syntheticChest();
    applyChestDetail(after, W, H, "open");
    expect(countOpaque(after)).toBe(countOpaque(before));
  });
});

describe("applyChestDetail — Detailstruktur", () => {
  const run = () => {
    const d = syntheticChest();
    applyChestDetail(d, W, H, "open");
    return d;
  };

  it("Deckel-Rim: oberste 1-2 Zeilen sind die hellste Flaeche, darunter eine dunkle Fase", () => {
    const d = run();
    const rim = luma(d, 30, 0);
    expect(rim).toBeGreaterThan(luma(d, 30, 4));
    expect(rim).toBeGreaterThan(luma(d, 30, 30));
    // Rim-Farbe = Palettenrolle `lantern` (heller als die Deckelflaeche).
    expect(d[(0 * W + 30) * 4]).toBe((PAL[C.lantern] >> 16) & 255);
    // Fase 1 px unter dem Rim: dunkler als der Rim.
    expect(luma(d, 30, CHEST_DETAIL.rimRows)).toBeLessThan(rim);
  });

  it("Plankenfugen: 2 dunkle Zeilen quer ueber das Holz", () => {
    const d = run();
    const seamColor = PAL[C.emberShadow];
    let seamRows = 0;
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i + 3] > 127 && ((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) === seamColor) n++;
      }
      if (n > 20) seamRows++;
    }
    // Fase-Zeile + 2 Plankenfugen = 3 volle Querzeilen in `emberShadow`.
    expect(seamRows).toBeGreaterThanOrEqual(3);
  });

  it("Eisenbaender: 1 px Hellkante (mist) am linken Rand jedes blueGrey-Bands", () => {
    const d = run();
    const band = PAL[C.mist];
    let hits = 0;
    for (let y = 25; y < H - 2; y++) {
      const i = (y * W + 12) * 4;
      if (((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) === band) hits++;
    }
    expect(hits).toBeGreaterThan(20);
  });

  it("Rezept-Erhalt: States closed/open und der Strahl bleiben emissiv (Vertrag)", () => {
    const r = chestRecipe();
    expect(r.states.closed.parts.length).toBeGreaterThan(0);
    expect(r.states.open.parts.length).toBeGreaterThan(0);
    expect(chestPartEmissive("lanternWhite (Lichtstrahl, emissive)")).toBe(true);
    expect(chestPartEmissive("emberBrown (Truhen-Koerper, Holz)")).toBe(false);
    // Bake-Framing unveraendert (Quadrate-Frame wie die Bake).
    expect(chestBakeWorldHeight(r)).toBeCloseTo(0.63 * 1.08 + 0.1, 6);
    expect(chestRoleColorHex("lantern")).toBe(PAL[C.lantern]);
  });

  it("leere Zelle: kein Crash, keine Aenderung", () => {
    const d = new Uint8ClampedArray(W * H * 4);
    applyChestDetail(d, W, H, "closed");
    expect(countOpaque(d)).toBe(0);
  });
});

describe("CHEST_DETAIL — benannte Hebel (K2/K3, keine Hand-Tuning-Werte)", () => {
  it("pinnt Rim/Fugen/Kern-Stufen", () => {
    expect(CHEST_DETAIL.rimRows).toBe(2);
    expect(CHEST_DETAIL.seamAt).toEqual([0.7, 0.84]);
    expect(CHEST_DETAIL.coreMidFrom).toBeLessThan(CHEST_DETAIL.coreTopFrom);
    expect(CHEST_DETAIL.coreTopWidth).toBeLessThan(CHEST_DETAIL.coreMidWidth);
    expect(CHEST_DETAIL.lidLitMix).toBeGreaterThanOrEqual(0);
    expect(CHEST_DETAIL.lidLitMix).toBeLessThanOrEqual(1);
  });
});
