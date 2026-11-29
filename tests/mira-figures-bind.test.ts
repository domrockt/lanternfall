/**
 * Lane m11-assets-mira-bind — K3: Feste Pins für die Bindung der Mira-Albedo
 * (R2-PASS 4/5, docs/lanes/m11-assets-mira-albedo.md) an den v2-Renderpfad.
 *
 * Gepinnt werden:
 * 1. Gebundener Pfad: FIGURE_SHEET_SOURCES.mira → /v2/figures/mira/
 *    (mira_albedo.png + mira.json), Dateien existieren, md5 byte-identisch zum
 *    art-director-verifizierten Deliverable (Restpunkt-Patch ist Bind-Kontext,
 *    NICHT eine Umschreibung der Datei).
 * 2. Textur-Pixelgröße UNVERÄNDERT: 278-px-Sheet (2224², 8 dirs × 8 frames) —
 *    der bekannte Sheet-px-Drift (angefragt 512) ist ein separater Lead-/Infra-
 *    Hebel und wird hier NICHT geändert.
 * 3. Restpunkt 1 (Pflicht): 187 Salmon-px (255,138,107) row 6 f4–6
 *    (x87–106, y229–263) → patchMiraBootSalmon ersetzt sie zu Cream/Hellton
 *    wie row 7 f0; 187 → 0, idempotent, keine Kollateralschäden (nur das
 *    Fenster ändert sich, Alpha byte-identisch), Rezept v5 unangetastet.
 * 4. Restpunkt 3: 17 Salmon-px row 7 y200–208 (Umhang/Kleid-Grenze) bleiben als
 *    legitime Ausnahme unangetastet (Zensus vor/nach Patch identisch).
 * 5. Lippen-/Brauen-Familie + Augen im 56-px-Spielfenster: Mund-Box row 0
 *    enthält (122,31,46) (Lippen-Familie), Brauen-Box (122,51,26) (Brauen-
 *    Familie) — auf Sheet-Ebene UND Braue im 56-px-Downsample; Augen (row 0
 *    beidseitig dunkel + Glanzpunkt, row 2/6 Seitenauge) sind im 56-px-
 *    Downsample lesbar. Mund ist im 56-px-Downsample dokumentiert 0 px
 *    („dünn/v5-treu", Retouch-Lane R2) — der Familien-Pin liegt auf Sheet-Ebene.
 * 6. Kein Salmon auf Wangen/Hand: Salmon (legitime Haar-/Umhang-Farbe) darf in
 *    rows 0/2/6 (front/diag/side — Wangen + Handrücken sichtbar) NICHT innerhalb
 *    von Haut-Inseln liegen (alle 8 Nachbarn Hautfamilie) — 0 px in allen 24
 *    Frames.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/crypto bereit.
import { createHash } from "node:crypto";
// @ts-ignore — s. o.
import { readFileSync } from "node:fs";
import { decodePng } from "../scripts/terrain-coverage.mjs";
import {
  FIGURE_SHEET_SOURCES,
  MIRA_BOOT_PATCH,
  MIRA_ROW7_SALMON_EXCEPTION,
  countFigureSalmon,
  patchMiraBootSalmon,
  type FigureSheetImg,
} from "../src/render3d/billboards";

const ALBEDO_PATH = "public/v2/figures/mira/mira_albedo.png";
const LAYOUT_PATH = "public/v2/figures/mira/mira.json";
/** md5 des art-director-verifizierten R2-PASS-Deliverables (Retouch-Lane K4). */
const DELIVERABLE_MD5 = "c0b298253777b8a0d4ded6591dc87604";
const CELL = 278;
const RAW = new Uint8ClampedArray(decodePng(readFileSync(ALBEDO_PATH)).data);
const RAW_W = decodePng(readFileSync(ALBEDO_PATH)).width;
/** Copy-Fabrik (Patch-Tests arbeiten auf Kopien, RAW bleibt Referenz). */
function sheetCopy(): FigureSheetImg {
  return { w: RAW_W, h: RAW.length / 4 / RAW_W, data: new Uint8ClampedArray(RAW) };
}
const px = (img: FigureSheetImg, x: number, y: number): [number, number, number, number] => {
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
};
/** 56-px-Spielfenster-Downsample (exakte Logik des Retouch-Probes: f = h/56, (i*f|0)). */
function downsample56(img: FigureSheetImg, row: number, frame: number): FigureSheetImg {
  const f = CELL / 56;
  const tw = Math.round(CELL / f);
  const out = new Uint8ClampedArray(tw * 56 * 4);
  for (let y = 0; y < 56; y++) {
    for (let x = 0; x < tw; x++) {
      const s = ((row * CELL + Math.floor(y * f)) * img.w + frame * CELL + Math.floor(x * f)) * 4;
      const d = (y * tw + x) * 4;
      out[d] = img.data[s]; out[d + 1] = img.data[s + 1]; out[d + 2] = img.data[s + 2]; out[d + 3] = img.data[s + 3];
    }
  }
  return { w: tw, h: 56, data: out };
}
const DARK = (p: [number, number, number, number]) => p[3] > 127 && p[0] + p[1] + p[2] < 150;
const SKIN_FAMILY = new Set([
  [255, 248, 230].join(","), [255, 238, 176].join(","), [242, 237, 216].join(","),
]);
/** Erlaubte Stiefel-Fenster-Familie (gemessen an row 6 f4 nach dem Patch —
 * Kontur/Leder/Cream/Graytone wie row 7 f0; Salmon ist NICHT darin). */
const BOOT_FAMILY = new Set([
  [6, 7, 12].join(","), [43, 20, 16].join(","), [77, 34, 20].join(","), [122, 51, 26].join(","),
  [242, 237, 216].join(","), [217, 221, 205].join(","), [107, 124, 134].join(","), [143, 160, 166].join(","),
  [255, 238, 176].join(","), // warmer Hellton aus dem Schacht-Kontext (Nachbar-Majorität, 1 px)
]);
function boxScan(
  img: FigureSheetImg, row: number, frame: number, x0: number, x1: number, y0: number, y1: number,
  pred: (p: [number, number, number, number]) => boolean, cell = CELL,
): number {
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (pred(px(img, frame * cell + x, row * cell + y))) n++;
    }
  }
  return n;
}
/** Salmon INSIDE Haut: alle 8 Nachbarn ∈ SKIN_FAMILY (Wangen/Hand-Prüfung). */
function interiorSkinSalmon(img: FigureSheetImg, row: number, frame: number): number {
  let n = 0;
  for (let y = 1; y < CELL - 1; y++) {
    for (let x = 1; x < CELL - 1; x++) {
      const p = px(img, frame * CELL + x, row * CELL + y);
      if (!(p[0] === 255 && p[1] === 138 && p[2] === 107 && p[3] > 127)) continue;
      let allSkin = true;
      for (let dy = -1; dy <= 1 && allSkin; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const q = px(img, frame * CELL + x + dx, row * CELL + y + dy);
          if (!SKIN_FAMILY.has([q[0], q[1], q[2]].join(","))) { allSkin = false; break; }
        }
      }
      if (allSkin) n++;
    }
  }
  return n;
}

describe("mira-figures-bind: gebundener Pfad + Sheet-Vertrag (278 px unverändert)", () => {
  it("pinnt die gebundene Quelle: /v2/figures/mira/ (Albedo + Layout-JSON)", () => {
    expect(FIGURE_SHEET_SOURCES.mira.albedoUrl).toBe("/v2/figures/mira/mira_albedo.png");
    expect(FIGURE_SHEET_SOURCES.mira.layoutUrl).toBe("/v2/figures/mira/mira.json");
    // Dateien existieren und sind der md5-verifizierte R2-PASS-Stand:
    const raw = readFileSync(ALBEDO_PATH);
    expect(createHash("md5").update(raw).digest("hex")).toBe(DELIVERABLE_MD5);
    const layout = JSON.parse(readFileSync(LAYOUT_PATH, "utf8")) as { px: number; directions: number; frames: number };
    expect(layout.px).toBe(278);
    expect(layout.directions).toBe(8);
    expect(layout.frames).toBe(8);
  });

  it("Textur-Pixelgröße unverändert: 278-px-Sheet (2224², 8×8) — kein Sheet-px-Drift-Fix in dieser Lane", () => {
    const d = decodePng(readFileSync(ALBEDO_PATH));
    expect(d.width).toBe(278 * 8);
    expect(d.height).toBe(278 * 8);
    expect(sheetCopy().w).toBe(2224);
    expect(sheetCopy().h).toBe(2224);
  });
});

describe("mira-figures-bind: Restpunkt 1 — Stiefelspitze row 6 f4-6 (187 Salmon -> Cream/Hellton)", () => {
  const R = MIRA_BOOT_PATCH;
  it("Baseline: exakt 187 Salmon-px im Fenster (54/68/65 je Frame), Rezept-Fenster unverändert", () => {
    expect([R.row, R.x0, R.x1, R.y0, R.y1]).toEqual([6, 87, 106, 229, 263]);
    expect(R.frames).toEqual([4, 5, 6]);
    for (const [f, n] of [[4, 54], [5, 68], [6, 65]] as const) {
      expect(countFigureSalmon(sheetCopy(), R.row, [f], R.x0, R.x1, R.y0, R.y1)).toBe(n);
    }
    expect(countFigureSalmon(sheetCopy(), R.row, R.frames, R.x0, R.x1, R.y0, R.y1)).toBe(187);
  });

  it("Patch: 187 -> 0, alle ersetzten Farben aus der Stiefel-Familie (wie row 7 f0), Alpha byte-identisch", () => {
    const img = sheetCopy();
    expect(patchMiraBootSalmon(img)).toBe(187);
    expect(countFigureSalmon(img, R.row, R.frames, R.x0, R.x1, R.y0, R.y1)).toBe(0);
    // Nur die tatsächlich ERSETZTEN Pixel (Diff gegen Rohstand) müssen in der
    // Stiefel-Familie liegen — ursprüngliche Kontext-Pixel bleiben unangetastet:
    const rawRef = sheetCopy();
    let changedChecked = 0;
    for (const f of R.frames) {
      for (let y = R.y0; y <= R.y1; y++) {
        for (let x = R.x0; x <= R.x1; x++) {
          const p = px(img, f * CELL + x, R.row * CELL + y);
          const q = px(rawRef, f * CELL + x, R.row * CELL + y);
          if (q[0] === 255 && q[1] === 138 && q[2] === 107) {
            expect(BOOT_FAMILY.has([p[0], p[1], p[2]].join(","))).toBe(true);
            changedChecked++;
          }
        }
      }
    }
    expect(changedChecked).toBe(187);
    // Alpha im Fenster byte-identisch (nur Farbe wird ersetzt):
    for (const f of R.frames) {
      for (let y = R.y0 - 8; y <= R.y1 + 8; y++) {
        for (let x = R.x0 - 8; x <= R.x1 + 8; x++) {
          expect(px(img, f * CELL + x, R.row * CELL + y)[3])
            .toBe(px(rawRef, f * CELL + x, R.row * CELL + y)[3]);
        }
      }
    }
  });

  it("keine Kollateralschäden: außerhalb des Fensters byte-identisch (rows 0-7, Stichprobe + Frame-Diff)", { timeout: 30000 }, () => {
    const img = sheetCopy();
    const rawCopy = sheetCopy();
    patchMiraBootSalmon(img);
    const a = img.data, b = rawCopy.data;
    for (let row = 0; row < 8; row++) {
      for (let frame = 0; frame < 8; frame++) {
        const inWindow = row === R.row && (R.frames as readonly number[]).includes(frame);
        for (let y = 0; y < CELL; y += 3) {
          for (let x = 0; x < CELL; x += 3) {
            if (inWindow && x >= R.x0 - 8 && x <= R.x1 + 8 && y >= R.y0 - 8 && y <= R.y1 + 8) continue;
            const ai = ((row * CELL + y) * img.w + frame * CELL + x) * 4;
            const bi = ((row * CELL + y) * rawCopy.w + frame * CELL + x) * 4;
            for (let c = 0; c < 4; c++) {
              if (a[ai + c] !== b[bi + c]) {
                throw new Error(`Diff bei row ${row} f${frame} (${x},${y}) ch${c}: ${a[ai + c]} != ${b[bi + c]}`);
              }
            }
          }
        }
      }
    }
  });

  it("idempotent: zweiter Patch-Lauf ändert nichts (0)", () => {
    const img = sheetCopy();
    expect(patchMiraBootSalmon(img)).toBe(187);
    expect(patchMiraBootSalmon(img)).toBe(0);
  });
});

describe("mira-figures-bind: Restpunkt 3 — 17 Salmon-px row 7 y200-208 legitime Ausnahme", () => {
  it("Zensus row 7 y200-208 = 17 und vom Patch unberührt (vor/nach identisch)", () => {
    expect([MIRA_ROW7_SALMON_EXCEPTION.row, MIRA_ROW7_SALMON_EXCEPTION.y0, MIRA_ROW7_SALMON_EXCEPTION.y1])
      .toEqual([7, 200, 208]);
    const before = countFigureSalmon(sheetCopy(), 7, [0, 1, 2, 3, 4, 5, 6, 7], 0, CELL - 1, 200, 208);
    expect(before).toBe(MIRA_ROW7_SALMON_EXCEPTION.expectedCount);
    const img = sheetCopy();
    patchMiraBootSalmon(img);
    const after = countFigureSalmon(img, 7, [0, 1, 2, 3, 4, 5, 6, 7], 0, CELL - 1, 200, 208);
    expect(after).toBe(before);
  });
});

describe("mira-figures-bind: Lippen-/Brauen-Familie + Augen (56-px-Spielfenster)", () => {
  const img = sheetCopy();
  patchMiraBootSalmon(img); // Prüfung gegen die GEBUNDENE (gepatchte) Textur

  it("Mund row 0 f0 (Box x102-120, y98-106) aus der Lippen-Familie (122,31,46) — Sheet-Ebene", () => {
    expect(boxScan(img, 0, 0, 102, 121, 98, 107,
      (p) => p[0] === 122 && p[1] === 31 && p[2] === 46)).toBeGreaterThanOrEqual(1);
  });
  it("Braue row 0 f0 (Box x104-142, y72-80) aus der Brauen-Familie (122,51,26) — Sheet UND 56-px", () => {
    expect(boxScan(img, 0, 0, 104, 143, 72, 81,
      (p) => p[0] === 122 && p[1] === 51 && p[2] === 26)).toBeGreaterThanOrEqual(1);
    const ds = downsample56(img, 0, 0);
    // Box-Mapping x104-142,y72-80 → 56-px-Raster (f = 278/56):
    expect(boxScan(ds, 0, 0, 21, 29, 14, 17, DARK, ds.w)).toBeGreaterThanOrEqual(1);
  });
  it("Augen lesbar: row 0 beidseitig dunkel + Glanzpunkt; row 2/6 Seitenauge im 56-px-Downsample", () => {
    // row 0 (Front): dunkle Iris-Pixel + heller Glanzpunkt in der Augen-Box:
    expect(boxScan(img, 0, 0, 106, 141, 78, 93, DARK)).toBeGreaterThanOrEqual(2);
    expect(boxScan(img, 0, 0, 106, 141, 78, 93,
      (p) => p[0] === 255 && p[1] === 248 && p[2] === 230)).toBeGreaterThanOrEqual(1);
    // Seitenauge row 2 im 56-px-Downsample (Box x154-167, y78-94 → ds 31-33/15-19):
    expect(boxScan(downsample56(img, 2, 0), 0, 0, 31, 34, 15, 20, DARK, 56)).toBeGreaterThanOrEqual(1);
    // Seitenauge row 6 im 56-px-Downsample (Box x98-105, y81-92 → ds 19-21/16-18):
    expect(boxScan(downsample56(img, 6, 0), 0, 0, 19, 23, 16, 20, DARK, 56)).toBeGreaterThanOrEqual(1);
  });

  it("kein Salmon auf Wangen/Hand: 0 Salmon-px innerhalb von Haut-Inseln (rows 0/2/6, alle 8 Frames)", { timeout: 30000 }, () => {
    for (const row of [0, 2, 6] as const) {
      for (let frame = 0; frame < 8; frame++) {
        expect(interiorSkinSalmon(img, row, frame)).toBe(0);
      }
    }
  });
});
