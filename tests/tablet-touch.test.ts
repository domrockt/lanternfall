import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { pointerAxesFromDrag, pointerAxesFromTouchDrag } from "../src/render3d/main";
import { propModelCandidates } from "../src/render3d/propTable";
import { percentile } from "../src/render3d/messung";
import { render3dMainSource } from "./_render3d-source";

const FLOW = readFileSync(fileURLToPath(new URL("../src/game/flow3d.ts", import.meta.url)), "utf8");
const FLOWUI = readFileSync(fileURLToPath(new URL("../src/ui/flow-ui.ts", import.meta.url)), "utf8");
const THEME = readFileSync(fileURLToPath(new URL("../src/ui/theme.ts", import.meta.url)), "utf8");
const MAIN = render3dMainSource();

describe("Tablet Touch: schwebender Stick relativ zum Aufsetzpunkt", () => {
  it("Delta (0,0) = 0; rechts = -x; oben (dy<0) = +z; geklemmt", () => {
    expect(pointerAxesFromDrag(0, 0, 1280, 800)).toEqual({ x: 0, z: 0 });
    const right = pointerAxesFromDrag(100, 0, 1280, 800);
    expect(right.x).toBeLessThan(0);
    expect(right.z).toBe(0);
    const up = pointerAxesFromDrag(0, -100, 1280, 800);
    expect(up.z).toBeGreaterThan(0);
    expect(up.x).toBe(0);
    const far = pointerAxesFromDrag(9999, -9999, 1280, 800);
    expect(far).toEqual({ x: -1, z: 1 });
    expect(pointerAxesFromDrag(10, 10, 0, 0)).toEqual({ x: 0, z: 0 });
  });

  it("gleiche Fingerbewegung an anderer Stelle ergibt gleiche Achsen", () => {
    // Der Aufsetzpunkt geht nur als Delta ein — kein Bildmitten-Bezug.
    const rect = { left: 0, top: 0, width: 1280, height: 800 };
    const a = pointerAxesFromTouchDrag(200, 200, 320, 140, rect, 1280, 800);
    const b = pointerAxesFromTouchDrag(900, 600, 1020, 540, rect, 1280, 800);
    expect(a).toEqual(b);
    const other = pointerAxesFromTouchDrag(900, 600, 900, 600, rect, 1280, 800);
    expect(other).toEqual({ x: 0, z: 0 });
    expect(a).not.toEqual(other);
    expect(MAIN).toContain("pointerAxesFromTouchDrag(");
    expect(MAIN).toContain("pointerDrag.startX");
  });
});

describe("Tablet Touch: echte Menue-Knoepfe in FlowUi (Menues, Eisen&Pergament)", () => {
  it("Titel/Auswahl/Pause/Ergebnis haben echte Buttons >= 48 CSS-px", () => {
    expect(THEME).toMatch(/\.lf-btn\{[^}]*min-height:\s*(4[89]|[5-9]\d)px/s);
    expect(THEME).toMatch(/\.lf-btn\{[^}]*min-width:\s*\d+px/s);
    expect(FLOWUI).toContain('data-action="title-start"');
    expect(FLOWUI).toContain('data-action="char-start"');
    expect(FLOWUI).toContain('data-action="pause-resume"');
    expect(FLOWUI).toContain('data-action="result-restart"');
    expect(FLOWUI).toContain('data-action="result-title"');
    expect(THEME).toContain("touch-action:manipulation");
    expect(FLOWUI).toContain("pointerType === \"touch\"");
    expect(FLOWUI).toContain("Ziehen");
    expect(FLOW).toContain("FlowUi");
  });
});

describe("Tablet Texturen: props-v3-Fernstufe und ASTC-Auswahl", () => {
  it("preferV3 waehlt auch bei file===fallback props-v3 und die Fernstufe", () => {
    const statue = propModelCandidates("ruinen-statue", true, "fern");
    expect(statue[0]).toBe("/v2/props-v3/ruinen-statue-fern.glb");
    const grab = propModelCandidates("ruinen-grab", true, "fern");
    expect(grab[0]).toBe("/v2/props-v3/grab-1-fern.glb");
    // PC-Default bleibt unveraendert.
    expect(propModelCandidates("ruinen-statue")).toEqual(["/v2/props/ruinen-statue.glb"]);
  });
});

describe("Messmodus-Helfer", () => {
  it("percentile interpoliert p95/p99 und bleibt bei leerer Liste 0", () => {
    expect(percentile([], 0.95)).toBe(0);
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([10, 20, 30, 40], 0.95)).toBeCloseTo(38.5, 6);
  });
});
