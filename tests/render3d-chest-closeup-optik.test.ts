/**
 * tests/render3d-chest-closeup-optik.test.ts — Vertrag der Truhen-Optik im
 * Closeup (Board #31019, Lane m11-render3d-chest-closeup-optik).
 *
 * Gepinnt werden die REINEN Werte/Funktionen aus src/render3d/chest.ts:
 * - Deckelbreite-Formel (Deckel = Korpus + 2 px)
 * - Holz-/Kontur-/Licht-Farben sind Paletten-Einträge (kein Freihand-Hex)
 * - Teile-Klassifikation (Deckel/Korpus/emissiv/Beschlag) aus dem Rezept
 * - Finish-Pass auf synthetischen Zellen: Deckel opak + gekürzt, 3 Holz-
 *   Luma-Bänder, Kontur (emberShadow) an den Seiten / ink unten, Alpha-Spalt
 *   im offenen Zustand geschlossen, Licht als 2-Zeilen-Band (kein 1-px-Gitter,
 *   kein solider 3×3-Block >= 240 Luma) und V-förmig begrenzter Austritt.
 * KEIN Screenshot-Vergleich (die Bild-Messung liegt in
 * scripts/m11-chest-closeup-optik-probe.mjs, Belege in der Lane-Doku).
 */
import { describe, expect, it } from "vitest";
import {
  CHEST_FINISH,
  CHEST_MASK,
  applyChestFinish,
  CHEST_LID_PLANKS,
  chestBandIndex,
  chestBandIndexWeighted,
  chestLidWidthPx,
  chestLightHalfWidth,
  chestPartClass,
  chestPlankSeamPx,
  chestRecipe,
} from "../src/render3d/chest";
import { C, PAL } from "../src/palette";

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const lumaHex = (hex: number) => luma((hex >> 16) & 255, (hex >> 8) & 255, hex & 255);

/** Geschlossene Zelle: Korpus 16 px (Zeilen 14..23), Deckel 20 px (4..13)
 *  → der Finish-Pass muss den Deckel auf 18 px kürzen. */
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
  return { w, h, data, mask };
}

/** Offene Zelle: Deckel 4..10, Alpha-Spalt 11..13 (nur ein Lichtstutzen),
 *  Korpus 14..23; ein emissiver Strahl läuft in den Korpus hinein. */
function makeOpenCell() {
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
  for (let y = 4; y <= 10; y++) for (let x = 3; x <= 20; x++) put(x, y, PAL[C.flameBright], CHEST_MASK.lid);
  // Lichtstutzen im Spalt (Alpha nur hier) + Strahl auf dem Korpus.
  for (let y = 11; y <= 13; y++) for (let x = 9; x <= 14; x++) put(x, y, PAL[C.lanternWhite], CHEST_MASK.emissive);
  for (let y = 14; y <= 19; y++) for (let x = 9; x <= 14; x++) put(x, y, PAL[C.lanternWhite], CHEST_MASK.emissive);
  return { w, h, data, mask };
}

const alpha = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4 + 3];
const rgb = (d: Uint8ClampedArray, w: number, x: number, y: number) => {
  const i = (y * w + x) * 4;
  return (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
};
const lumAt = (d: Uint8ClampedArray, w: number, x: number, y: number) => {
  const i = (y * w + x) * 4;
  return luma(d[i], d[i + 1], d[i + 2]);
};
/** Größte solide Quadratkante aller Pixel mit Luma >= hotLuma. */
function largestHotBlock(d: Uint8ClampedArray, w: number, h: number): number {
  let largest = 0;
  const dp = new Int32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha(d, w, x, y) <= 127) continue;
      if (lumAt(d, w, x, y) < CHEST_FINISH.hotLuma) continue;
      const left = x > 0 ? dp[y * w + x - 1] : 0;
      const up = y > 0 ? dp[(y - 1) * w + x] : 0;
      const diag = x > 0 && y > 0 ? dp[(y - 1) * w + x - 1] : 0;
      dp[y * w + x] = 1 + Math.min(left, up, diag);
      if (dp[y * w + x] > largest) largest = dp[y * w + x];
    }
  }
  return largest;
}

describe("CHEST_FINISH — Paletten-Vertrag (kein Freihand-Hex)", () => {
  it("Kontur: emberShadow an Holzseiten, ink nur gegen den Boden", () => {
    expect(CHEST_FINISH.contour).toBe(PAL[C.emberShadow]);
    expect(CHEST_FINISH.contourBottom).toBe(PAL[C.ink]);
    // Seitenkontur bleibt deutlich dunkler als jede Holzstufe.
    expect(lumaHex(CHEST_FINISH.contour)).toBeLessThan(lumaHex(PAL[C.emberDark]) * 0.75);
  });

  it("Korpus-Holz = 3 Palettenwerte mit steigender Luma (emberDark→emberOrange)", () => {
    expect([...CHEST_FINISH.woodBands]).toEqual([PAL[C.emberDark], PAL[C.emberBrown], PAL[C.emberOrange]]);
    const lumas = CHEST_FINISH.woodBands.map(lumaHex);
    expect(lumas[0]).toBeLessThan(lumas[1]);
    expect(lumas[1]).toBeLessThan(lumas[2]);
  });

  it("Licht: 2 Palettenwerte, warme Oberkante, Innenraum aus der Palette", () => {
    expect([CHEST_FINISH.glintHi, CHEST_FINISH.glintLo]).toEqual([PAL[C.lanternWhite], PAL[C.lantern]]);
    expect(CHEST_FINISH.topLight).toBe(PAL[C.lantern]);
    expect(CHEST_FINISH.topLightWarm).toBe(PAL[C.flame]);
    expect(CHEST_FINISH.innerRoom).toBe(PAL[C.emberShadow]);
    expect(CHEST_FINISH.lidSeam).toBe(PAL[C.ink]);
    expect(CHEST_FINISH.hotLuma).toBe(240);
    // Der Lichtkern muss heller sein als die Lichtkante (Wirkung bleibt).
    expect(lumaHex(CHEST_FINISH.glintHi)).toBeGreaterThan(lumaHex(CHEST_FINISH.topLight));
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

  it("Deckel-Planken sind ungleich hoch (Summe 1, 4 Bretter)", () => {
    const sum = CHEST_LID_PLANKS.reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
    expect(CHEST_LID_PLANKS.length).toBe(4);
    // Je Deckelplanke eine Palettenfarbe (Index 3 darf nicht ins Leere laufen).
    expect(CHEST_FINISH.lidBands.length).toBe(CHEST_LID_PLANKS.length);
    expect(new Set(CHEST_LID_PLANKS).size).toBe(4); // keine zwei gleich hoch
    // Innerhalb einer 100-Zeilen-Tafel liegen die Grenzen bei 18/40/68.
    expect(chestBandIndexWeighted(0, 0, 99, CHEST_LID_PLANKS)).toBe(0);
    expect(chestBandIndexWeighted(17, 0, 99, CHEST_LID_PLANKS)).toBe(0);
    expect(chestBandIndexWeighted(18, 0, 99, CHEST_LID_PLANKS)).toBe(1);
    expect(chestBandIndexWeighted(40, 0, 99, CHEST_LID_PLANKS)).toBe(2);
    expect(chestBandIndexWeighted(68, 0, 99, CHEST_LID_PLANKS)).toBe(3);
    expect(chestBandIndexWeighted(99, 0, 99, CHEST_LID_PLANKS)).toBe(3);
  });

  it("Lichtbreite verjüngt sich mit der Tiefe und bleibt mindestens 2 px", () => {
    expect(chestLightHalfWidth(0)).toBe(CHEST_FINISH.lightMaxHalfPx);
    expect(chestLightHalfWidth(1)).toBeLessThan(chestLightHalfWidth(0));
    expect(chestLightHalfWidth(99)).toBe(2);
  });

  it("Plankenfugen sind unregelmäßig, versetzt je Band und deterministisch", () => {
    const seams = chestPlankSeamPx(4, 19, 0);
    expect(seams.length).toBeGreaterThanOrEqual(3);
    expect([...chestPlankSeamPx(4, 19, 0)]).toEqual(seams); // deterministisch
    expect(chestPlankSeamPx(4, 19, 1)).not.toEqual(seams); // je Band versetzt
    const diffs = seams.slice(1).map((x, i) => x - seams[i]);
    expect(new Set(diffs).size).toBeGreaterThan(1); // nicht äquidistant
    for (const x of seams) {
      expect(x).toBeGreaterThan(4);
      expect(x).toBeLessThan(19);
    }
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

  it("emissive Teile bleiben Klassifikation emissive, Metall/Gold ist Beschlag", () => {
    const emissive = recipe.states.closed.parts.filter((p) => p.colorRole.includes("emissive"));
    expect(emissive.length).toBeGreaterThan(0);
    for (const p of emissive) expect(chestPartClass(p, "closed")).toBe(CHEST_MASK.emissive);
    expect(chestPartClass({ colorRole: "blueGrey (Metallband links)" } as never, "closed")).toBe(CHEST_MASK.trim);
    expect(chestPartClass({ colorRole: "amber (Schloss-Beschlag)" } as never, "closed")).toBe(CHEST_MASK.trim);
  });
});

describe("applyChestFinish — Pixel-Vertrag (geschlossene Zelle)", () => {
  it("Deckel wird auf Korpusbreite + 2 px gekürzt und ist voll opak", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    for (let y = 5; y <= 13; y++) {
      expect(alpha(data, w, 2, y)).toBe(0);
      expect(alpha(data, w, 21, y)).toBe(0);
      expect(alpha(data, w, 3, y)).toBe(255);
      expect(alpha(data, w, 20, y)).toBe(255);
    }
    expect(alpha(data, w, 3, 20)).toBe(0);
    expect(alpha(data, w, 4, 20)).toBe(255);
    expect(alpha(data, w, 19, 20)).toBe(255);
    expect(alpha(data, w, 20, 20)).toBe(0);
  });

  it("Deckel und Korpus sind getrennt: ink-Fuge + 1 px Überstandsschatten", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    expect(rgb(data, w, 11, 13)).toBe(CHEST_FINISH.lidSeam);
    expect(rgb(data, w, 11, 14)).toBe(CHEST_FINISH.overhangShadow);
    // Darunter beginnt Holz (heller als der Schatten).
    expect(lumAt(data, w, 11, 15)).toBeGreaterThan(lumaHex(CHEST_FINISH.overhangShadow));
  });

  it("Korpus hat 3 Holz-Luma-Bänder + Fugen (8-Bit-Quantisierung)", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    const seen = new Set<number>();
    for (let y = 16; y <= 23; y++) {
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

  it("1-px-Kontur an allen vier Außenkanten (Seiten emberShadow, unten ink)", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    expect(rgb(data, w, 3, 8)).toBe(CHEST_FINISH.contour); // Deckel links
    expect(rgb(data, w, 20, 8)).toBe(CHEST_FINISH.contour); // Deckel rechts
    expect(rgb(data, w, 11, 4)).toBe(CHEST_FINISH.contour); // Deckel oben
    expect(rgb(data, w, 11, 23)).toBe(CHEST_FINISH.contourBottom); // Korpus unten
    expect(rgb(data, w, 4, 20)).toBe(CHEST_FINISH.contour); // Korpus links
    expect(rgb(data, w, 19, 20)).toBe(CHEST_FINISH.contour); // Korpus rechts
  });

  it("kein (0,0,0): ungefüllte Bake-Flächen bekommen eine Palettenfarbe", () => {
    const { w, h, data, mask } = makeCell();
    // Simuliert die ungefüllte Deckelunterseite der Bake (reines Schwarz).
    for (let y = 10; y <= 12; y++) for (let x = 6; x <= 16; x++) {
      const i = (y * w + x) * 4;
      data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; data[i + 3] = 255;
      mask[y * w + x] = CHEST_MASK.none;
    }
    applyChestFinish(data, w, h, mask);
    for (let y = 10; y <= 12; y++) for (let x = 6; x <= 16; x++) {
      expect(rgb(data, w, x, y)).not.toBe(0);
      expect(rgb(data, w, x, y)).not.toBe(0x000000);
    }
  });

  it("Finish-Pass schreibt nur Palettenfarben (kein (0,0,0), kein NaN-Schwarz)", () => {
    const pal = new Set<number>(PAL.map((hex: number) => hex & 0xffffff));
    for (const make of [makeCell, makeOpenCell]) {
      const { w, h, data, mask } = make();
      applyChestFinish(data, w, h, mask);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (alpha(data, w, x, y) <= 127) continue;
          expect(pal.has(rgb(data, w, x, y))).toBe(true);
        }
      }
    }
  });

  it("Silhouette wächst nicht: Zeile 3 (über dem Deckel) bleibt leer", () => {
    const { w, h, data, mask } = makeCell();
    applyChestFinish(data, w, h, mask);
    for (let x = 0; x < w; x++) expect(alpha(data, w, x, 3)).toBe(0);
  });
});

describe("applyChestFinish — Pixel-Vertrag (offene Zelle)", () => {
  it("Alpha-Spalt zwischen Deckel und Korpus ist geschlossen (eine Silhouette)", () => {
    const { w, h, data, mask } = makeOpenCell();
    applyChestFinish(data, w, h, mask);
    for (let y = 11; y <= 13; y++) {
      for (let x = 4; x <= 19; x++) expect(alpha(data, w, x, y)).toBe(255);
    }
    // Scharnier-Stege sind Holz, der Innenraum dahinter dunkel.
    expect(lumaHex(rgb(data, w, 5, 12))).toBeLessThan(lumaHex(PAL[C.emberOrange]));
    expect(rgb(data, w, 5, 12)).toBe(CHEST_FINISH.woodBands[1]);
  });

  it("Innenlicht: kein solider 3×3-Block mit Luma >= 240 (kein Vollblock)", () => {
    const { w, h, data, mask } = makeOpenCell();
    applyChestFinish(data, w, h, mask);
    expect(largestHotBlock(data, w, h)).toBeLessThan(3);
  });

  it("kein 1-px-Gitter: Lichtzeilen sind zeilenweise einfarbig (2-Zeilen-Bänder)", () => {
    const { w, h, data, mask } = makeOpenCell();
    applyChestFinish(data, w, h, mask);
    let checkedRows = 0;
    for (let y = 11; y <= 13; y++) {
      const core: number[] = [];
      for (let x = 10; x <= 13; x++) core.push(rgb(data, w, x, y));
      expect(new Set(core).size).toBe(1);
      checkedRows++;
    }
    expect(checkedRows).toBe(3);
  });

  it("Lichtaustritt ist V-förmig begrenzt (schmaler und flacher als der Korpus)", () => {
    const { w, h, data, mask } = makeOpenCell();
    applyChestFinish(data, w, h, mask);
    const hotRow = (y: number) => {
      let n = 0;
      for (let x = 4; x <= 19; x++) if (lumAt(data, w, x, y) >= CHEST_FINISH.hotLuma) n++;
      return n;
    };
    const near = hotRow(14);
    const far = hotRow(18);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(10); // nie über die ganze Korpusbreite
    expect(far).toBeLessThanOrEqual(near);
    // Unterhalb der Spill-Zeilen kein Lichtkern mehr.
    expect(hotRow(14 + CHEST_FINISH.lightSpillRows + 1)).toBe(0);
  });
});
