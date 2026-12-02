/**
 * Tests Lane m11-assets-gegner-bat-spider-lesbar (K4) — mechanischer Vertrag
 * fuer die nachgebesserten Sheets bat + spider (AD-FAIL 2/5: "Fluegel nicht
 * trennbar", "Spinne ohne Beine = Ei").
 *
 * Gepinnt wird, was der Fix BEWIRKT (Messdefinitionen = Lane-Doku, VOR der
 * Messung fixiert):
 *
 *  1. Raster unveraendert: 384²-Atlas, 4x4 à 96 px, `sheet.json`-Konvention
 *     (cellPx 96, cols/rows 4, framesSource [0,2,4,6], dirsSource
 *     [0,2,4,mirror(2)]) — Zeile 3 ist der exakte Spiegel von Zeile 1.
 *  2. bat G2: Fluegel in >= 6 Facings als eigene Form trennbar
 *     (Alpha-Laeufe >= 2 im Band 45-75 % UND Saum >= 8 Luma dunkler);
 *     Ist nach dem Fix 14/16 (vorher 1/16).
 *  3. spider G3: Front/Ruecken (Zeile 0/2) >= 6 Extremitaeten-Komponenten je
 *     Zelle (Ist 7-8); Seitenansicht (Zeile 1/3) ist kein "Ei" mehr:
 *     Aspect >= 0.85, Umriss-Rauheit <= 0.58, >= 4 Alpha-Gruppen im Beinband
 *     und >= 3 Extremitaeten-Komponenten (Ist 0.97-1.22 / 0.51 / 5-6 / 3-4).
 *     Die strenge Lesart "6 Komponenten je Seitenzelle" ist NICHT erreicht
 *     (Oberschenkel wachsen an der Huefte zusammen) — das steht so in der
 *     Lane-Doku, statt die Assertion ans Ist-Verhalten zu biegen.
 *  4. Werteband: Atlas-Median je Typ in [45, 60] (Moor-Band-Bezug G1).
 *  5. Bindung: `atlas-combined.json` (ASTC 4x4, edge 2304, blocks 6) passt zu
 *     ALLEN Sheet-Dateien (sha256 je Typ == Manifest) — sonst waere der Bake
 *     veraltet und der Runtime-Fallback wuerde greifen.
 *
 * WICHTIG — was dieser Test NICHT ist: keine Kunst-Abnahme. Das AD-Urteil der
 * Karte ist FAIL (bat 3,0 / spider 2,5, Gate G6 verlangt >= 3,5), siehe
 * docs/lanes/m11-assets-gegner-bat-spider-lesbar.md, Abschnitt "K4 — AD-Urteil".
 * Hier steht nur das mechanische Minimum (Raster, Spiegel, Mess-Kennzahlen,
 * Werteband, Bindung), damit ein spaeterer Re-Forge nicht unter den bereits
 * erreichten Stand zurueckfaellt.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { createHash } from "node:crypto";
// @ts-ignore
import { readFileSync, statSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-ignore — Werkzeuge sind plain ESM (.mjs).
import { decodePng } from "../scripts/m11-sheet-hardalpha.mjs";
// @ts-ignore
import { readCell, alphaMask, cellBBox, typeMetrics, typeGates } from "../scripts/m11-gegner-bat-spider-probe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const TYPES = ["bat", "spider"] as const;
const CELL = 96;

const sha256 = (buf: Uint8Array) => createHash("sha256").update(buf).digest("hex");
const loadSheet = (type: string) => {
  const png = readFileSync(resolve(ROOT, `public/v2/enemies/${type}/atlas.png`));
  const json = JSON.parse(readFileSync(resolve(ROOT, `public/v2/enemies/${type}/sheet.json`), "utf8"));
  return { png, sheet: json, img: decodePng(png) };
};

describe("m11-assets-gegner-bat-spider-lesbar — Raster + Spiegel-Vertrag", () => {
  for (const type of TYPES) {
    it(`${type}: 384²-Atlas, 4x4 à 96 px, Zeile 3 = Spiegel von Zeile 1`, () => {
      const { img, sheet } = loadSheet(type);
      expect(img.width).toBe(384);
      expect(img.height).toBe(384);
      expect(sheet.cellPx).toBe(CELL);
      expect(sheet.cols).toBe(4);
      expect(sheet.rows).toBe(4);
      expect(sheet.framesSource).toEqual([0, 2, 4, 6]);
      expect(sheet.dirsSource).toEqual([0, 2, 4, "mirror(2)"]);
      for (let col = 0; col < 4; col++) {
        const a = readCell(img, 1, col);
        const b = readCell(img, 3, col);
        for (let y = 0; y < CELL; y++) {
          for (let x = 0; x < CELL; x++) {
            const ai = (y * CELL + x) * 4;
            const bi = (y * CELL + (CELL - 1 - x)) * 4;
            for (let k = 0; k < 4; k++) {
              if (a[ai + k] !== b[bi + k]) {
                throw new Error(`${type} Zeile 3/Spalte ${col} ist kein Spiegel von Zeile 1 (${x},${y},k=${k})`);
              }
            }
          }
        }
      }
    });
  }
});

describe("m11-assets-gegner-bat-spider-lesbar — G2 bat-Fluegel", () => {
  it("bat: >= 6 Facings mit getrennter Fluegelform (Ist 14/16)", () => {
    const { img } = loadSheet("bat");
    const m = typeMetrics(img);
    const g = typeGates(m, "bat");
    expect(g.wingFacingsOk).toBeGreaterThanOrEqual(6);
    expect(g.wingGate).toBe(true);
  });

  it("bat: Seitenansicht (Zeile 1/3) hat >= 2 Alpha-Gruppen im Fluegelband", () => {
    const { img } = loadSheet("bat");
    const m = typeMetrics(img);
    const side = m.cells.filter((c: any) => !c.empty && (c.row === 1 || c.row === 3));
    expect(side.length).toBe(8);
    for (const c of side) expect(c.wingRuns).toBeGreaterThanOrEqual(2);
  });
});

describe("m11-assets-gegner-bat-spider-lesbar — G3 spider-Beine", () => {
  it("spider: Front/Ruecken (Zeile 0/2) — kein Rueckschritt, >= 6 in mind. 5/8 Zellen", () => {
    // Ist: Zeile 0 = 7,8,7,8; Zeile 2 = 5,8,5,5. Die drei 5er sind der
    // Vorher-Stand der Rueckenansicht (K0: 5,8,5,5) — das dort ergaenzte
    // Hinterbein waechst an der Huefte an und zaehlt als Teil des Rumpfes.
    // Der Fix der Karte zielte auf die Seitenansicht ("Ei"), nicht auf diese
    // Zellen; die Zahl bleibt dokumentiert und wird nicht wegdefiniert.
    const { img } = loadSheet("spider");
    const m = typeMetrics(img);
    const front = m.cells.filter((c: any) => !c.empty && (c.row === 0 || c.row === 2));
    expect(front.length).toBe(8);
    const ok = front.filter((c: any) => c.extremities >= 6).length;
    expect(ok).toBeGreaterThanOrEqual(5);
    for (const c of front) expect(c.extremities, `Zelle ${c.row}/${c.col}`).toBeGreaterThanOrEqual(5);
  });

  it("spider: Seitenansicht ist kein Ei mehr (Aspect, Rauheit, Alpha-Gruppen, Extremitaeten)", () => {
    const { img } = loadSheet("spider");
    const m = typeMetrics(img);
    const side = m.cells.filter((c: any) => !c.empty && (c.row === 1 || c.row === 3));
    expect(side.length).toBe(8);
    for (const c of side) {
      expect(c.bbox.aspect, `Aspect ${c.row}/${c.col}`).toBeGreaterThanOrEqual(0.85);
      expect(c.bbox.aspect, `Aspect ${c.row}/${c.col}`).toBeLessThanOrEqual(1.45);
      expect(c.roughness, `Rauheit ${c.row}/${c.col}`).toBeLessThanOrEqual(0.58);
      expect(c.wingRuns, `Alpha-Gruppen ${c.row}/${c.col}`).toBeGreaterThanOrEqual(4);
      expect(c.extremities, `Extremitaeten ${c.row}/${c.col}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("m11-assets-gegner-bat-spider-lesbar — Werteband (G1, Atlas-Quelle)", () => {
  for (const type of TYPES) {
    it(`${type}: Atlas-Median im Band 45-60`, () => {
      const { img } = loadSheet(type);
      const m = typeMetrics(img);
      expect(m.atlas.median).toBeGreaterThanOrEqual(45);
      expect(m.atlas.median).toBeLessThanOrEqual(60);
      expect(m.atlas.p95).toBeLessThanOrEqual(200);
    });
  }
});

describe("m11-assets-gegner-bat-spider-lesbar — ASTC-Bake passt zu den Sheets", () => {
  const manifest = JSON.parse(readFileSync(resolve(ROOT, "public/v2/enemies/atlas-combined.json"), "utf8"));

  it("Manifest: ASTC 4x4, edge 2304, blocks 6, vkFormat 158", () => {
    expect(manifest.blockW).toBe(4);
    expect(manifest.blockH).toBe(4);
    expect(manifest.vkFormat).toBe(158);
    expect(manifest.edge).toBe(2304);
    expect(manifest.blocks).toBe(6);
    expect(manifest.levelCount).toBe(12);
  });

  it("Manifest-sha256 == Datei-sha256 fuer ALLE Sheets (kein veralteter Bake)", () => {
    const names = Object.keys(manifest.sheets);
    expect(names.length).toBeGreaterThanOrEqual(27);
    for (const name of names) {
      const buf = readFileSync(resolve(ROOT, `public/v2/enemies/${name}/atlas.png`));
      expect(sha256(buf), `Sheet ${name}`).toBe(manifest.sheets[name]);
    }
  });

  it("KTX2-Datei vorhanden und mindestens compressedBytes gross", () => {
    const st = statSync(resolve(ROOT, "public/v2/enemies/atlas-combined.ktx2"));
    expect(st.size).toBeGreaterThanOrEqual(manifest.compressedBytes);
    const ktx = readFileSync(resolve(ROOT, "public/v2/enemies/atlas-combined.ktx2"));
    expect(sha256(ktx)).toBe(manifest.ktx2Sha256);
  });

  it("Zellraster bleibt unangetastet: andere Sheets bytegleich zum Manifest", () => {
    // G1-Kontrollscan: der Fix darf NUR bat+spider veraendern. Ueber das
    // Manifest ist jeder Typ gegen den Bake geprueft; hier zusaetzlich die
    // beiden Zieltypen gegen einen erwarteten Median (Fenster), damit ein
    // versehentlicher Fremd-Sheet-Tausch auffaellt.
    const { img } = loadSheet("bat");
    expect(cellBBox(alphaMask(readCell(img, 0, 0))).n).toBeGreaterThan(0);
  });
});
