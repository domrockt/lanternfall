/**
 * Heap-Budget-Renderer-Guard (Lane m10-heap-budget-renderer-valid, K1/K3,
 * Backlog Argus 17:14Z Teil 2 — Schwester: m10-fullrun-renderer-valid
 * #13787/#13788): Doms Regel "in jedem Perf-Beleg den WebGL-Renderer
 * mitschreiben (Abnahme ungueltig bei SwiftShader)" gilt auch fuer das
 * Heap-Tor scripts/m10-heap-budget.mjs (Muster: fullrun-renderer-valid.test.ts,
 * perf.mjs/m10-v10-device-10min.mjs aus 9bcc1e41).
 * 1) Verhalten (gemockt, kein Browser): iGPU-String valid, SwiftShader/leer
 *    invalid — genau die Pfade, die m10-heap-budget.mjs ueber rendererValid()
 *    nimmt; fehlender GL ("none") wird auf "" gemappt und ist nie valide.
 * 2) Quell-Guard: m10-heap-budget.mjs importiert lf-renderer.mjs, mappt
 *    fehlenden GL ("none") auf "", schreibt rendererString + rendererValid +
 *    invalid ins Output-JSON und zieht rendererValid in den Exit-Code
 *    (rendererValid=false => Exit 1).
 * 3) Unangetastet (K2): Retry-Logik (withRetry/classifyError/UNMESSBAR-Cause)
 *    und die HARD/SOFT-Tor-Felder bleiben bytegleich — nur Renderer-Felder
 *    kommen neu dazu; UNMESSBAR ohne Messung behaelt Exit 0.
 */
import { expect, describe, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-expect-error – reine JS-Helper aus dem .mjs-Skript, keine d.ts vorhanden
import { isSwiftShader, rendererValid } from "../scripts/lf-renderer.mjs";

const HEAP_BUDGET = readFileSync(new URL("../scripts/m10-heap-budget.mjs", import.meta.url), "utf8");

/** Der echte iGPU-String aus den Mesa-RPL-S-Belegen (Test-Chrome auf Intel-iGPU). */
const IGPU = "ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL 4.6)";
/** SwiftShader-Variante aus DevTools-Headless (ungueltig). */
const SWIFT = "ANGLE (Google, SwiftShader, OpenGL 4.1)";

describe("heap-budget Renderer-Guard: Verhalten (gemockt, kein Browser)", () => {
  it("valider iGPU-Pfad: rendererValid=true (Lauf waere regelkonform)", () => {
    expect(isSwiftShader(IGPU)).toBe(false);
    expect(rendererValid(IGPU)).toBe(true);
  });

  it("SwiftShader-Pfad: rendererValid=false => invalid => Exit 1", () => {
    expect(isSwiftShader(SWIFT)).toBe(true);
    expect(rendererValid(SWIFT)).toBe(false);
    // Varianten, wie Headless/Emulation sie liefern koennen:
    expect(rendererValid("SwiftShader")).toBe(false);
    expect(rendererValid("ANGLE (SwiftShader Vulkan Device)")).toBe(false);
  });

  it("fehlender Renderer ist nie valide (Skript mappt GL 'none' => '')", () => {
    // Genau das Mapping aus m10-heap-budget.mjs: fehlender GL liefert "none".
    const rendererObjNone = { renderer: "none", vendor: "none" };
    const mapped = rendererObjNone.renderer === "none" ? "" : String(rendererObjNone.renderer ?? "");
    expect(mapped).toBe("");
    expect(rendererValid(mapped)).toBe(false);
    // leerer String (getRendererString-Fallback) ebenfalls nie valide:
    expect(rendererValid("")).toBe(false);
  });
});

describe("heap-budget Renderer-Guard: Quell-Guard scripts/m10-heap-budget.mjs", () => {
  it("importiert den Helper lf-renderer.mjs (rendererValid)", () => {
    expect(HEAP_BUDGET).toMatch(/import\s*\{\s*rendererValid\s*\}\s*from\s+"\.\/lf-renderer\.mjs"/);
    expect(HEAP_BUDGET).toMatch(/rendererValid\(rendererString\)/);
  });

  it("mappt fehlenden GL ('none') auf '' und behandelt ihn als ungueltig", () => {
    expect(HEAP_BUDGET).toMatch(/renderer\.renderer === "none" \? "" : String\(renderer\.renderer \?\? ""\)/);
  });

  it("schreibt rendererString + rendererValid + invalid ins Output-JSON", () => {
    expect(HEAP_BUDGET).toMatch(/rendererString:\s*measure\?\.rendererString \?\? ""/);
    expect(HEAP_BUDGET).toMatch(/rendererValid:\s*measure\?\.rendererValid \?\? false/);
    expect(HEAP_BUDGET).toMatch(/invalid:\s*measure != null && !measure\.rendererValid/);
  });

  it("Exit-Code haengt am Renderer-Tor: rendererValid=false => Exit 1", () => {
    expect(HEAP_BUDGET).toMatch(/const exitCode = measure != null && !measure\.rendererValid \? 1 : 0;/);
    expect(HEAP_BUDGET).toMatch(/process\.exit\(exitCode\)/);
  });

  it("K2 unangetastet: Retry-Logik und Tor-Felder stehen weiterhin im Skript", () => {
    for (const marker of [
      "withRetry", "classifyError", "RETRYABLE_CLASSES", "buildCause",
      "evaluateHeapGate", "gate.fatal = fatal;", "gate.cause", "MEASUREMENT_ATTEMPTS",
      "windowPeaks", "softFloorVerdict", "endDeltaPct",
    ]) {
      expect(HEAP_BUDGET).toContain(marker);
    }
  });

  it("K2 unangetastet: PFLICHT-Feld renderer bleibt im JSON (Objekt mit vendor)", () => {
    expect(HEAP_BUDGET).toMatch(/renderer:\s*measure\?\.renderer \?\? \{ renderer: "none", vendor: "none" \}/);
  });
});
