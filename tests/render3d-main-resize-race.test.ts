/**
 * Tests Lane m11-render3d-main-probe-nan (K3): pinnt den Fix für den
 * NaN-Projektionsmatrix-Schadenspfad.
 *
 * Root-Cause (K1, docs/lanes/m11-render3d-main-probe-nan.md — KEIN Resize-
 * Rennzustand): `setResolution(undefined, undefined)` (Probe-Aufrufer mit
 * kaputter page.evaluate-Desstruktion) schrieb `camera.aspect = w / h`
 * UNGESCHÜTZT → NaN → `updateProjectionMatrix()` → projectionMatrix[0] = NaN
 * → NaN-Frustum culled die gesamte Szene (schwarze Frames), kein Selbstheil
 * (der Frame-Loop schreibt nie camera.aspect).
 *
 * Verträge:
 * - validResolution lehnt GENAU die Paare ab, die NaN/Infinity in `w / h`
 *   oder ein degeneriertes Frustum erzeugen (NaN/±Infinity/undefined/<1).
 * - Für alle akzeptierten Paare ist `w / h` finit — aspect kann nie NaN werden.
 * - Source-Pin: der Guard steht in setResolution VOR der ersten
 *   Zustandsänderung (renderer.setSize), damit der Fix nicht still entfernbar
 *   ist; `camera.aspect =` kommt in main.ts genau einmal vor (in setResolution,
 *   hinter dem Guard).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { validResolution } from "../src/render3d/main";
import { render3dMainSource } from "./_render3d-source";

const MAIN_SRC = render3dMainSource();

describe("render3d-main-resize-race (K3): validResolution-Guard", () => {
  it("lehnt genau die Werte ab, die camera.aspect zu NaN machen würden (K1-Mechanik)", () => {
    // Der belegte Schadensfall: setResolution(undefined, undefined)
    expect(validResolution(undefined, undefined)).toBe(false);
    expect(validResolution(undefined, 720)).toBe(false);
    expect(validResolution(1280, undefined)).toBe(false);
    // NaN/±Infinity in jeder Position
    expect(validResolution(Number.NaN, 720)).toBe(false);
    expect(validResolution(1280, Number.NaN)).toBe(false);
    expect(validResolution(Number.POSITIVE_INFINITY, 720)).toBe(false);
    expect(validResolution(1280, Number.NEGATIVE_INFINITY)).toBe(false);
    // Degenerierte Größen (0/negativ → aspect 0/Infinity, RT 0×0)
    expect(validResolution(0, 720)).toBe(false);
    expect(validResolution(1280, 0)).toBe(false);
    expect(validResolution(-1, 720)).toBe(false);
    // Fremde Typen (Probe-Aufrufer serialisiert kaputt)
    expect(validResolution("1280", 720)).toBe(false);
    expect(validResolution(1280, null)).toBe(false);
  });

  it("akzeptiert gültige Paare — w/h bleibt finit (bytegleiches Verhalten)", () => {
    for (const [w, h] of [[1280, 720], [960, 540], [2560, 1600], [640, 360], [1, 1]]) {
      expect(validResolution(w, h)).toBe(true);
      expect(Number.isFinite((w as number) / (h as number))).toBe(true);
    }
  });

  it("Gegenprobe: jeder abgelehnte Paartyp würde KEIN finites w/h ≥ 1 liefern", () => {
    const rejected: Array<[unknown, unknown]> = [
      [undefined, undefined], [Number.NaN, 720], [1280, Number.NaN],
      [Number.POSITIVE_INFINITY, 720], [0, 0], ["1280", 720],
    ];
    for (const [w, h] of rejected) {
      if (typeof w === "number" && typeof h === "number") {
        // Numerischer Fall: Ratio wäre NaN/Infinity oder degeneriert (< 1).
        const ratio = w / h;
        expect(Number.isFinite(ratio) && ratio >= 1).toBe(false);
      } else {
        // Typ-Fall: erst der typeof-Guard im Helper verhindert die Zwangsumwandlung.
        expect(typeof w === "number" && typeof h === "number").toBe(false);
      }
    }
  });
});

describe("render3d-main-resize-race (K3): Source-Pins am Fix", () => {
  it("setResolution prüft validResolution VOR der ersten Zustandsänderung", () => {
    const fn = MAIN_SRC.slice(MAIN_SRC.indexOf("function setResolution"));
    const guard = fn.indexOf("if (!validResolution(w, h))");
    const apply = fn.indexOf("applySceneSize(w, h)");
    expect(guard).toBeGreaterThan(-1);
    expect(apply).toBeGreaterThan(guard);
    // applySceneSize setzt Renderer/Post/Kamera (renderer.setSize + camera.aspect).
    const helper = MAIN_SRC.slice(MAIN_SRC.indexOf("function applySceneSize"), MAIN_SRC.indexOf("function layoutHud"));
    expect(helper).toContain("renderer.setSize(w, h, false)");
    expect(helper).toContain("camera.aspect = w / h");
    // Verworfen → return OHNE Zustandsänderung
    expect(fn.slice(guard, guard + 220)).toContain("return;");
  });

  it("camera.aspect = kommt in main.ts genau einmal vor (in setResolution, hinter dem Guard)", () => {
    const occurrences = MAIN_SRC.split("camera.aspect =").length - 1;
    expect(occurrences).toBe(1);
  });

  it("der Frame-Loop schreibt camera.aspect nie (kein zweiter Schreibpfad)", () => {
    const loop = MAIN_SRC.slice(
      MAIN_SRC.indexOf("function frame(now: number): void"),
      MAIN_SRC.indexOf("function setResolution"),
    );
    expect(loop.includes("camera.aspect")).toBe(false);
  });
});
