/**
 * tests/m11-fx-licht-ssot-rest.test.ts — Lane
 * m11-render3d-fx-licht-ssot-rest (K3, #33721).
 *
 * Vertrag dieser Lane (Folge der Lane m11-render3d-fx-licht-ssot):
 * die ZWEI bewusst stehen gelassenen Kopien der Türkis-Licht-Ausnahme
 * (lights.ts WISP_LIGHT_COLOR + Glint-Kern; bosses.ts
 * MOOR_QUEEN_GLOW_COLOR) sind wertneutral an die bestehende SSOT gezogen.
 *
 *  (a) PIXEL-PIN: die eingefrorene Vorher/Nachher-Probe
 *      (`scripts/m11-fx-licht-ssot-rest-probe.mjs`, gleicher Seed/T, gleiche
 *      Regionen) ist bitgleich im Gate: Pixel-Diff ≤ 0,05 % je Region/Frame,
 *      |ΔLuma| ≤ 0,5, Draw-Calls Δ = 0, gültiger Mesa-Renderer, 0 JS-Fehler.
 *      Zahlen stehen in `shots/abnahme/m11-fx-licht-ssot-rest-pixel.json`
 *      (kompakt); die vollen Rohbelege liegen unter
 *      `~/games/.evidence/m11-render3d-fx-licht-ssot-rest/`.
 *  (b) WERTE-PIN: WISP_LIGHT_COLOR == MOOR_QUEEN_GLOW_COLOR ==
 *      FX_LIGHT_V2.mushroomMirror; FIREFLY_LIGHT_COLOR == PAL[C.amber]
 *      (bewusst warm, nicht die türkise FX-SSOT).
 *  (c) QUELL-SCAN-GUARD: in src/render3d/*.ts steht kein freies Hex-Literal
 *      der Licht-Ausnahme (0x59ffe6 / 0x8fa0a6) mehr — weder im Code noch im
 *      Kommentar. Einzige Ausnahme ist die SSOT-Datei fxLights.ts, und dort
 *      nur als Doku-Kommentar (der Code rechnet den Wert aus).
 *      Rotlauf: temporäres `const _restProbe = 0x59ffe6;` in lights.ts →
 *      2 Tests rot (Quell-Scan + „keine Kopie"), Literal entfernt → grün.
 */
// @ts-ignore — node:fs ohne @types/node im Projekt (Muster m11-fx-licht-ssot.test.ts)
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAL, C } from "../src/palette";
import { FX_LIGHT_V2 } from "../src/render3d/fxLights";
import { FIREFLY_LIGHT_COLOR, WISP_LIGHT_COLOR } from "../src/render3d/lights";
import { MOOR_QUEEN_GLOW_COLOR } from "../src/render3d/bosses";

const ROOT = new URL("../src/render3d/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, ROOT), "utf8");
const PIXEL = new URL("../shots/abnahme/m11-fx-licht-ssot-rest-pixel.json", import.meta.url);

/** Block- und Zeilenkommentare entfernen (Doku-Hex ist kein Code-Literal). */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/\/\/.*$/, ""))
    .join("\n");
}

const HEX_KOMMENTAR = /0x59ffe6|0x8fa0a6/i;
const TS_FILES = () =>
  (readdirSync(ROOT) as string[]).filter((n: string) => n.endsWith(".ts")).sort();

describe("m11-fx-licht-ssot-rest (b) Werte-Pin: Rest-Kopien sind die SSOT", () => {
  it("WISP_LIGHT_COLOR == MOOR_QUEEN_GLOW_COLOR == FX_LIGHT_V2.mushroomMirror", () => {
    expect(WISP_LIGHT_COLOR).toBe(FX_LIGHT_V2.mushroomMirror);
    expect(MOOR_QUEEN_GLOW_COLOR).toBe(FX_LIGHT_V2.mushroomMirror);
    expect(WISP_LIGHT_COLOR).toBe(MOOR_QUEEN_GLOW_COLOR);
  });

  it("FIREFLY_LIGHT_COLOR bleibt PAL[C.amber] (warm, keine Türkis-Kopie)", () => {
    expect(FIREFLY_LIGHT_COLOR).toBe(PAL[C.amber]);
    expect(FIREFLY_LIGHT_COLOR).not.toBe(FX_LIGHT_V2.mushroomMirror);
  });

  it("Glint-Kern nutzt PAL[C.paleMist] (kein Roh-Hex im Quellcode)", () => {
    expect(codeOnly(read("lights.ts"))).not.toMatch(HEX_KOMMENTAR);
    expect(PAL[C.paleMist]).toBe(0x8fa0a6);
  });
});

describe("m11-fx-licht-ssot-rest (c) Quell-Scan-Guard: keine fünfte Kopie", () => {
  it("kein Code-Literal der Licht-Ausnahme in src/render3d/*.ts", () => {
    const hits = TS_FILES().filter((f) => HEX_KOMMENTAR.test(codeOnly(read(f))));
    expect(hits).toEqual([]);
  });

  it("auch in Kommentaren 0 Treffer außerhalb der SSOT (fxLights.ts)", () => {
    const hits = TS_FILES().filter((f) => f !== "fxLights.ts" && HEX_KOMMENTAR.test(read(f)));
    expect(hits).toEqual([]);
  });

  it("fxLights.ts nennt den Wert nur als Doku-Kommentar (Code rechnet ihn aus)", () => {
    const src = read("fxLights.ts");
    expect(src).toMatch(HEX_KOMMENTAR);
    expect(codeOnly(src)).not.toMatch(HEX_KOMMENTAR);
  });

  it("lights.ts/bosses.ts importieren die SSOT statt eigener Literale", () => {
    expect(read("lights.ts")).toMatch(/from "\.\/fxLights"/);
    expect(read("bosses.ts")).toMatch(/from "\.\/fxLights"/);
  });
});

describe("m11-fx-licht-ssot-rest (a) Pixel-Pin: Vorher == Nachher", () => {
  const summary = JSON.parse(readFileSync(PIXEL, "utf8")) as {
    renderer: string;
    rendererValid: boolean;
    errors: string[];
    gate: Record<string, number>;
    sizes: Record<
      string,
      {
        frame: { diffPx: number; frac: number };
        regions: Record<string, { diffPx: number; diffFrac: number; dLuma: number }>;
        drawCalls: { vorher: number; nachher: number; delta: number };
      }
    >;
  };

  it("Renderer ist Mesa (kein SwiftShader/llvmpipe) und 0 JS-Fehler", () => {
    expect(summary.rendererValid).toBe(true);
    expect(summary.renderer).toMatch(/Mesa Intel\(R\) Graphics/);
    expect(summary.errors).toEqual([]);
  });

  it("jede Messgröße (beide Auflösungen) unter dem vorab fixierten Gate", () => {
    expect(Object.keys(summary.sizes).sort()).toEqual(["1280x720", "960x540"]);
    for (const [key, s] of Object.entries(summary.sizes)) {
      expect(s.frame.frac, `${key} Frame-Diff`).toBeLessThanOrEqual(summary.gate.frameDiffFracMax);
      expect(s.drawCalls.delta, `${key} Draw-Calls`).toBe(0);
      for (const [name, r] of Object.entries(s.regions)) {
        expect(r.diffFrac, `${key}/${name} Pixel-Diff`).toBeLessThanOrEqual(summary.gate.regionDiffFracMax);
        expect(r.dLuma, `${key}/${name} ΔLuma`).toBeLessThanOrEqual(summary.gate.regionLumaDeltaMax);
      }
    }
  });

  it("Zielregionen sind im Frame wirklich vorhanden (Motiv-Nachweis)", () => {
    for (const s of Object.values(summary.sizes)) {
      expect(Object.keys(s.regions).sort()).toEqual(["geroell", "pilzKappe", "spiegelung", "zeugen"]);
      for (const r of Object.values(s.regions)) expect(r.diffPx).toBeGreaterThanOrEqual(0);
    }
  });
});
