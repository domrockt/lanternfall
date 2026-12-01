/**
 * tests/render3d-chest-closeup-optik.test.ts — Vertrag der Truhen-Optik im
 * Closeup (Board #31019, Lane m11-render3d-chest-closeup-optik).
 *
 * Gepinnt werden die REINEN Werte/Funktionen aus src/render3d/chest.ts:
 * - Deckelbreite-Formel (Deckel = Korpus + 2 px)
 * - Holz-/Kontur-/Glint-Farben sind Paletten-Einträge (kein Freihand-Hex)
 * - Teile-Klassifikation (Deckel/Korpus/emissiv/Beschlag) aus dem Rezept
 * - Finish-Pass auf einer synthetischen Zelle: Deckel opak + gekürzt,
 *   3 Holz-Luma-Bänder im Korpus, 1-px-ink-Kontur an allen 4 Außenkanten,
 *   kein solider 3×3-Block mit Luma >= 240 (Innenlicht als Dither-Glint).
 * KEIN Screenshot-Vergleich (die Bild-Messung liegt in
 * scripts/m11-chest-closeup-optik-probe.mjs, Belege in der Lane-Doku).
 */
import { describe, expect, it } from "vitest";
import {
  CHEST_FINISH,
  CHEST_MASK,
  applyChestFinish,
  chestBandIndex,
  chestLidWidthPx,
  chestPartClass,
  chestRecipe,
} from "../src/render3d/chest";
import { C, PAL } from "../src/palette";

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Synthetische Zelle: Korpus 16 px breit (Zeilen 14..23), Deckel 20 px
 *  (Zeilen 4..13) → der Finish-Pass muss den Deckel auf 18 px kürzen. */
function makeCell() {
  const w = 24;
  const h = 24;
  const data = new Uint8ClampedArray(w * h * 4);
  const mask = new Uint8Array(w * h);
  const put = (x: number, y: number, hex: number, cls: number) => {
    const i = (y * w + x) * 4;
    data[i] = (hex >> 16) & 255;
    data[i + 1] = (hex >> 8) & 255;
    data[i + 2] = hex & 255;
    data[i + 3] = 255;
    mask[y * w + x] = cls;
  };
  for (let y = 14; y <= 23; y++) for (let x = 4; x <= 19; x++) put(x, y, PAL[C.emberBrown], CHEST_MASK.body);
  for (let y = 4; y <= 13; y++) for (let x = 2; x <= 21; x++) put(x, y, PAL[C.flameBright], CHEST_MASK.lid);
  // Innenlicht: 6×6 emissiver Vollblock (Luma >= 240) → muss gedithert werden.
  for (let y = 6; y <= 11; y++) for (let x = 9; x <= 14; x++) put(x, y, PAL[C.lanternWhite], CHEST_MASK.emissive);
  return { w, h, data, mask };
}

describe("CHEST_FINISH — Paletten-Vertrag (kein Freihand-Hex)", () => {
  it("Kontur ist der dunkelste Palettenwert (ink)", () => {
    expect(CHEST_FINISH.contour).toBe(PAL[C.ink]);
  });

  it("Korpus-Holz = 3 Palettenwerte mit steigender Luma (emberDark→emberOrange)", () => {
    expect([...CHEST_FINISH.woodBands]).toEqual([PAL[C.emberDark], PAL[C.emberBrown], PAL[C.emberOrange]]);
    const lumas = CHEST_FINISH.woodBands.map((hex) => luma((hex >> 16) & 255, (hex >> 8) & 255, hex & 255));
    expect(lumas[0]).toBeLessThan(lumas[1]);
    expect(lumas[1]).toBeLessThan(lumas[2]);
  });

  it("Innenlicht-Glint und Lichtkante sind Palettenwerte", () => {
    expect([CHEST_FINISH.glintHi, CHEST_FINISH.glintLo]).toEqual([PAL[C.lanternWhite], PAL[C.lantern]]);
    expect(CHEST_FINISH.topLight).toBe(PAL[C.lantern]);
    expect(CHEST_FINISH.seam).toBe(PAL[C.emberShadow]);
    expect(CHEST_FINISH.hotLuma).toBe(240);
  });

  it("Deckelbreite = Korpusbreite + 2 px (Formel)", () => {
    expect(CHEST_FINISH.lidWidthPlusPx).toBe(2);
    expect(chestLidWidthPx(92)).toBe(94);
    expect(chestLidWidthPx(16)).toBe(18);
  });

  it("Band-Index deckt 0..bands-1 über die Zeilen ab (unten = 0)", () => {
    expect(chestBandIndex(23, 14, 23, 3)).toBe(0);
    expect(chestBandIndex(18, 14, 23, 3)).toBe(1);
    expect(chestBandIndex(14, 14, 23, 3)).toBe(2);
    expect(chestBandIndex(0, 14, 23, 3)).toBe(2);
    expect(chestBandIndex(99, 14, 23, 3)).toBe(0);
  });
});

describe("chestPartClass — Rezept-Klassifikation", () => {
  const recipe = chestRecipe();

  it("open: Deckel = alles, was um den Scharnier-Pivot rotiert", () => {
    const lidParts = recipe.states.open.parts.filter((p) => p.rotDeg && p.pivotM);
    expect(lidParts.length).toBeGreaterThan(0);
    for (const p of lidParts) expect(chestPartClass(p, "open")).toBe(CHEST_MASK.lid);
  });

  it("closed: Deckel-Rollen (Deckel-Krone/-Frontkante/Deckelband) zählen zum Deckel", () => {
    const lidRoles = recipe.states.closed.parts
      .filter((p) => chestPartClass(p, "closed") === CHEST_MASK.lid)
      .map((p) => p.colorRole);
    expect(lidRoles.some((r) => r.includes("Deckel-Krone"))).toBe(true);
    expect(lidRoles.some((r) => r.includes("Deckelband"))).toBe(true);
    // Der Korpus selbst ist KEIN Deckel.
    expect(chestPartClass({ colorRole: "emberBrown (Truhen-Koerper, Holz)" } as never, "closed")).toBe(CHEST_MASK.body);
  });

  it("emissive Teile bleiben unangetastet (Glint/Dither), Metall/Gold ist Beschlag", () => {
    const emissive = recipe.states.closed.parts.filter((p) => p.colorRole.includes("emissive"));
    expect(emissive.length).toBeGreaterThan(0);
    for (const p of emissive) expect(chestPartClass(p, "closed")).toBe(CHEST_MASK.emissive);
    expect(chestPartClass({ colorRole: "blueGrey (Metallband links)" } as never, "closed")).toBe(CHEST_MASK.trim);
    expect(chestPartClass({ colorRole: "amber (Schloss-Beschlag)" } as never, "closed")).toBe(CHEST_MASK.trim);
  });
});

describe("applyChestFinish — Pixel-Vertrag auf der synthetischen Zelle", () => {
  const alpha = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4 + 3];
  const rgb = (d: Uint8ClampedArray, w: number, x: number, y: number) => {
    const i = (y * w + x) * 4;
    return (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
  };

  it("Deckel wird auf Korpusbreite + 2 px gekürzt und ist voll opak", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    // Deckelzeilen: 18 px (x 3..20) statt 20 px (x 2..21).
    for (let y = 5; y <= 13; y++) {
      expect(alpha(data, w, 2, y)).toBe(0);
      expect(alpha(data, w, 21, y)).toBe(0);
      expect(alpha(data, w, 3, y)).toBe(255);
      expect(alpha(data, w, 20, y)).toBe(255);
    }
    // Korpus: 16 px (x 4..19) unverändert.
    expect(alpha(data, w, 3, 20)).toBe(0);
    expect(alpha(data, w, 4, 20)).toBe(255);
    expect(alpha(data, w, 19, 20)).toBe(255);
    expect(alpha(data, w, 20, 20)).toBe(0);
  });

  it("Korpus hat 3 Holz-Luma-Bänder + Fugen (8-Bit-Quantisierung)", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    const seen = new Set<number>();
    for (let y = 15; y <= 23; y++) {
      for (let x = 6; x <= 17; x++) {
        const i = (y * w + x) * 4;
        const hex = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        if (hex === CHEST_FINISH.seam) continue; // Fugen zählen nicht als Band
        seen.add(Math.round(luma(data[i], data[i + 1], data[i + 2])));
      }
    }
    const wood = [...seen].filter((l) => l < 150);
    expect(wood.length).toBeGreaterThanOrEqual(3);
  });

  it("1-px-Kontur (ink) auf allen vier Außenkanten", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    expect(rgb(data, w, 3, 8)).toBe(CHEST_FINISH.contour); // Deckel links
    expect(rgb(data, w, 20, 8)).toBe(CHEST_FINISH.contour); // Deckel rechts
    expect(rgb(data, w, 11, 4)).toBe(CHEST_FINISH.contour); // Deckel oben
    expect(rgb(data, w, 11, 23)).toBe(CHEST_FINISH.contour); // Korpus unten
    expect(rgb(data, w, 4, 20)).toBe(CHEST_FINISH.contour); // Korpus links
    expect(rgb(data, w, 19, 20)).toBe(CHEST_FINISH.contour); // Korpus rechts
  });

  it("Innenlicht: kein solider 3×3-Block mit Luma >= 240 (Dither statt Vollblock)", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    let largest = 0;
    const dp = new Int32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (data[i + 3] <= 127) continue;
        if (luma(data[i], data[i + 1], data[i + 2]) < CHEST_FINISH.hotLuma) continue;
        const left = x > 0 ? dp[y * w + x - 1] : 0;
        const up = y > 0 ? dp[(y - 1) * w + x] : 0;
        const diag = x > 0 && y > 0 ? dp[(y - 1) * w + x - 1] : 0;
        dp[y * w + x] = 1 + Math.min(left, up, diag);
        if (dp[y * w + x] > largest) largest = dp[y * w + x];
      }
    }
    expect(largest).toBeLessThan(3);
  });

  it("Silhouette wächst nicht: Zeile 3 (über dem Deckel) bleibt leer", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    for (let x = 0; x < w; x++) expect(alpha(data, w, x, 3)).toBe(0);
  });
});
