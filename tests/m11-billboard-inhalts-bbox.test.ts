/**
 * Lane m11-render3d-billboard-inhalts-bbox — K1 Vertrag: Quad = Inhalts-BBox.
 *
 * Hintergrund: Die Gegner-Billboards hingen ursprünglich an der vollen 96-px-
 * Atlas-Zelle. Liegt der Inhalts-BBox-Hebel nicht an, erscheint jeder Typ um
 * 1/fill zu klein (abom 1/0,885 = 1,13). Dieser Test pinnt die Kette
 *   Atlas-Zelle → Alpha-BBox (th 127) → Quad-Höhe → Bodenanker
 * unabhängig von der Vorgänger-Lane und für die 5 Typen des Briefings.
 *
 * Wichtig (Ist-Stand 2026-12-02): Der Hebel ist auf main AKTIV —
 * `enemyBillboardHeightM()` in src/render3d/billboards.ts:1013. Der Test
 * pinnt deshalb die REINE Kette (Formeln, Synthese-Zelle) und den
 * Atlas-Iststand der 5 Typen. Die Produktions-Verdrahtung
 * `computeContentFill()` → `contentFillForType()` → `billboardHeightFor()`
 * ist privat und wird hier NICHT abgedeckt; sie hängt an der gerenderten
 * Probe (`scripts/m11-billboard-bbox-probe.mjs`, 30/30 im Band) und am
 * bestehenden Klassenband-Test.
 *
 * Briefing-Grenze „kein Typ > 1,20“ ist gegen das SSOT-Band mathematisch
 * nicht haltbar: knight füllt 76/96 = 0,792 → 1/0,792 = 1,263. Das Band
 * (6–8 % bei 1,1 m, proportional, ±0,3 pp) verlangt diese Kompensation.
 * Der Test pinnt daher ≤ 1,28 und hält knight > 1,20 ausdrücklich fest.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { join } from "node:path";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore — .mjs-Werkzeug ohne Deklarationsdatei (nur Mess-Helfer).
import { decodePng, alphaBbox } from "../scripts/m11-wisp-zellbleed-import.mjs";
import {
  BILLBOARD_ALPHA_TEST_BYTE,
  ENEMY_ENVELOPE_TARGET_FACTOR,
  HEIGHT_BY_CLASS,
  billboardGroundOffsetM,
  enemyBillboardHeightM,
  enemyEnvelopeHeightM,
  measureCellContent,
} from "../src/render3d/billboards";

const CELL = 96;
const COLS = 4;
const ROWS = 4;
const ATLAS_PX = 384;
const ROOT = join(fileURLToPath(new URL("..", import.meta.url)));

/**
 * Briefing-Typen; `fill` = Produktionswert aus `computeContentFill`
 * (K0-Probe 2026-12-02, Bake-DataTexture). Der PNG-Atlas weicht durch das
 * Bake-Resampling um ≤ 3 px ab (siehe `measureAtlasCell`).
 */
const TYPES = [
  { id: "abom", h: 1.5, fill: 0.885 },
  { id: "voidcaller", h: 1.35, fill: 0.896 },
  { id: "reaper_bat", h: 1.15, fill: 0.906 },
  { id: "knight", h: 1.25, fill: 0.813 },
  { id: "ghoul", h: 1.1, fill: 0.875 },
];

function measureAtlasCell(id: string): { fill: number; padFracOfTallest: number } {
  const img = decodePng(readFileSync(join(ROOT, "public/v2/enemies", id, "atlas.png")));
  expect(img.width, id).toBe(ATLAS_PX);
  expect(img.height, id).toBe(ATLAS_PX);
  let maxH = 0;
  let padOfMax = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      // alphaBbox nutzt `>= th`, der Shader/measureCellContent `> 127`
      // (BILLBOARD_ALPHA_TEST_BYTE) → hier 128, damit beide dasselbe meinen.
      const b = alphaBbox(img.rgba, img.width, col * CELL, row * CELL, CELL, BILLBOARD_ALPHA_TEST_BYTE + 1);
      if (!b) continue;
      const h = b.maxy - b.miny + 1;
      if (h > maxH) {
        maxH = h;
        padOfMax = CELL - (b.maxy + 1);
      }
    }
  }
  return { fill: maxH / CELL, padFracOfTallest: padOfMax / CELL };
}

/** Kompensationsfaktor OHNE den 1,06-Hüllkurven-Zielterm. */
function fillCompensation(h: number, fill: number): number {
  return enemyBillboardHeightM(h, fill) / enemyEnvelopeHeightM(h);
}

describe("Inhalts-BBox: reine Kette (ohne Atlas)", () => {
  it("96/96-Zelle → Faktor 1,0 (keine Vergrößerung)", () => {
    expect(fillCompensation(1.5, 96 / 96)).toBeCloseTo(1.0, 10);
    expect(enemyBillboardHeightM(1.5, 1.0)).toBeCloseTo(1.5 * ENEMY_ENVELOPE_TARGET_FACTOR, 10);
  });

  it("84/96-Zelle → Faktor 1,143 ±1 % (96/84)", () => {
    const f = fillCompensation(1.2, 84 / 96);
    expect(f).toBeCloseTo(96 / 84, 10);
    expect(Math.abs(f - 1.142857142857) / 1.142857142857).toBeLessThan(0.01);
  });

  it("entartete Füllung (0/NaN) → keine Kompensation, kein Infinity", () => {
    expect(fillCompensation(1.5, 0)).toBeCloseTo(1, 10);
    expect(fillCompensation(1.5, Number.NaN)).toBeCloseTo(1, 10);
  });

  it("measureCellContent: 84 px Inhalt + 3 px Bodenrand in 96er-Zelle", () => {
    // Synthetische Zelle: Alpha nur in Zeilen 9..92 (84 px), darunter 3 leer.
    const data = new Uint8Array(CELL * CELL * 4);
    for (let y = 9; y <= 92; y++) {
      for (let x = 0; x < CELL; x++) data[(y * CELL + x) * 4 + 3] = 255;
    }
    const m = measureCellContent(data, CELL, 0, 0, CELL, BILLBOARD_ALPHA_TEST_BYTE);
    expect(m.fill).toBeCloseTo(84 / 96, 10);
    expect(m.bottomPadFrac).toBeCloseTo(3 / 96, 10);
  });
});

describe("Inhalts-BBox: 5 Briefing-Typen gegen den echten Atlas", () => {
  it("heightM-Pin = HEIGHT_BY_CLASS (SSOT)", () => {
    for (const t of TYPES) expect(HEIGHT_BY_CLASS.get(t.id), t.id).toBe(t.h);
  });

  it("Zellfüllung (Shader-Schwelle) bleibt beim K0-Wert (±3 px Bake-Resampling)", () => {
    // 3 px = 0,031 der Zelle. Ein Rückfall auf die volle 96er-Zelle
    // (fill 1,0) liegt ≥ 8 px daneben und fällt damit sicher auf.
    for (const t of TYPES) {
      expect(Math.abs(measureAtlasCell(t.id).fill - t.fill), t.id).toBeLessThanOrEqual(3 / CELL);
    }
  });

  it("Kompensationsfaktor 1,10–1,28; knight belegt die Briefing-Grenze 1,20", () => {
    const factors = TYPES.map((t) => ({ id: t.id, f: fillCompensation(t.h, t.fill) }));
    for (const { id, f } of factors) {
      expect(f, id).toBeGreaterThan(1.09);
      expect(f, id).toBeLessThanOrEqual(1.28);
    }
    // knight (76/96) und harpy (79/96) brauchen > 1,20 — ein 1,20-Deckel
    // würde das SSOT-Band reißen (siehe Dateikopf).
    expect(factors.find((x) => x.id === "knight")!.f).toBeGreaterThan(1.2);
  });

  it("Bodenanker-Formel-Pin (Identität): Offset = Bodenrand × Quad, sichtbarer Fuß 0 m", () => {
    // Rein algebraischer Pin (deckt das Entfernen/Verändern des Offsets ab).
    // Die GEMESSENE Aussage ist feetOffPx <= 0,8 px aus der Render-Probe
    // (K0/K2), nicht diese Identität.
    for (const t of TYPES) {
      const { fill, padFracOfTallest: pad } = measureAtlasCell(t.id);
      const quad = enemyBillboardHeightM(t.h, fill);
      const off = billboardGroundOffsetM(t.h, quad, pad, false);
      // Geometry-Ursprung liegt an den Füßen (geo.translate(0,0.5,0)),
      // pos.y = Boden − off, sichtbarer Fuß = pos.y + pad·quadH.
      const visibleBottom = -off + pad * quad;
      expect(Math.abs(visibleBottom), t.id).toBeLessThanOrEqual(1e-12);
    }
  });
});
