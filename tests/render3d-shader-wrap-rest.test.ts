/**
 * tests/render3d-shader-wrap-rest.test.ts — Lane m11-render3d-shader-wrap-rest.
 *
 * Rest-Tor der Wrap-Sites (Ergänzung zu tests/render3d-shader-compile.test.ts,
 * das das Grenz-Regex-Verhalten selbst pinnt). Belege:
 * docs/lanes/m11-render3d-shader-wrap-rest.md,
 * ~/games/.evidence/m11-render3d-shader-wrap-rest/.
 *
 * Gepinnt:
 *  1. Grenz-Regex-Pin JEDE Wrap-Site: alle 4 Sites (materials.ts
 *     applyLanternReaction + lights.ts patch{Firefly,Pilz,Wisp}Reaction) nutzen
 *     denselben geteilten Guard LF_VWORLD_DECL_RE — vWorldW-Präfix matcht NIE,
 *     exaktes `varying vec3 vWorld;` muss matchen.
 *  2. Quell-grep: KEIN Code-`includes("varying vec3 vWorld")`-Substring-Match
 *     mehr in materials.ts/lights.ts (Kommentarzeilen ausgenommen).
 *  3. Wrap-GLSL je Site referenziert vWorld (Deklarations-Gate also nötig) und
 *     ruft genau den umbenannten Orig-Main (Ein-main-Vertrag je Site).
 *  4. Nebenfund-Kommentar: lights.ts nennt die realen PROP_PILZ_EMISSIVE-Farben
 *     (0x59ffe6, SSOT props.ts:254) — der falsche 0x3fd0c9-Wert ist weg.
 *  5. Probe-Tore (scripts/m11-shader-wrap-rest-probe.mjs): 0 jsErrors,
 *     0 kaputte Materialien — als Quell-Pin auf die Gate-Konstanten.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/url bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { LF_VWORLD_DECL_RE } from "../src/render3d/materials";
import { FIREFLY_GLSL, PILZ_GLSL, WISP_GLSL } from "../src/render3d/lights";
import { LANTERN_GLSL } from "../src/render3d/materials";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

/** Zeilen-Weißraum/Kommentarpräfix streichen (Dok-Kommentare sind keine Sites). */
const codeLines = (src: string) =>
  src.split("\n").filter((l) => !/^[ \t]*[/*]/.test(l));

describe("render3d-shader-wrap-rest: Grenz-Guard an allen Wrap-Sites", () => {
  it("Regex: exakte vWorld-Deklaration matcht, vWorldW/vWorldX-Präfix NIE", () => {
    expect(LF_VWORLD_DECL_RE.test("varying vec3 vWorld;")).toBe(true);
    expect(LF_VWORLD_DECL_RE.test("varying  vec3  vWorld ;")).toBe(true);
    expect(LF_VWORLD_DECL_RE.test("varying vec3 vWorldW;")).toBe(false);
    expect(LF_VWORLD_DECL_RE.test("varying vec3 vWorldX;")).toBe(false);
    expect(LF_VWORLD_DECL_RE.test("varying vec4 vWorld;")).toBe(false);
    expect(LF_VWORLD_DECL_RE.test("avarying vec3 vWorld;")).toBe(false);
  });

  it("alle 4 Wrap-Sites nutzen den geteilten Guard (materials.ts 1×, lights.ts 3×)", () => {
    const mats = read("../src/render3d/materials.ts");
    const lights = read("../src/render3d/lights.ts");
    expect(mats.match(/LF_VWORLD_DECL_RE\.test\(/g)?.length).toBe(1);
    expect(lights.match(/LF_VWORLD_DECL_RE\.test\(/g)?.length).toBe(3);
    // lights.ts importiert denselben Guard aus materials.ts (kein Duplikat):
    expect(lights).toContain('import { applyLanternReaction, LF_VWORLD_DECL_RE');
  });

  it("kein includes(\"varying vec3 vWorld\")-Substring-Match mehr in Code-Zeilen", () => {
    for (const f of ["../src/render3d/materials.ts", "../src/render3d/lights.ts"]) {
      const offenders = codeLines(read(f)).filter((l) =>
        /includes\(\s*[`"']varying vec3 vWorld/.test(l));
      expect(offenders, `${f}: ${offenders.join(" | ")}`).toEqual([]);
    }
  });
});

describe("render3d-shader-wrap-rest: Wrap-GLSL je Site braucht die Deklaration", () => {
  const sites: Array<[string, string, string]> = [
    ["lantern", LANTERN_GLSL, "lfLanternOrigMain"],
    ["firefly", FIREFLY_GLSL, "lfFireflyOrigMain"],
    ["pilz", PILZ_GLSL, "lfPilzOrigMain"],
    ["wisp", WISP_GLSL, "lfWispOrigMain"],
  ];

  for (const [name, glsl, origMain] of sites) {
    it(`${name}: referenziert vWorld und ruft genau ${origMain} (Ein-main-Vertrag)`, () => {
      expect(/\bvWorld\b/.test(glsl), `${name} referenziert vWorld`).toBe(true);
      expect(glsl).toContain(origMain);
      expect(glsl.split("void main()").length - 1).toBe(1);
      expect(glsl).not.toMatch(/\bvWorldW\b/); // kein Präfix-Leak in den Wrap-GLSL
    });
  }
});

describe("render3d-shader-wrap-rest: Nebenfund + Probe-Tore", () => {
  it("Pilz-Farben SSOT: 0x3fd0c9 nur 1x als Historie im Korrektur-Kommentar, nie in Code-Zeilen", () => {
    const lights = read("../src/render3d/lights.ts");
    const props = read("../src/render3d/props.ts");
    const fxLights = read("../src/render3d/fxLights.ts");
    // Lane m11-render3d-fx-licht-ssot: der Farb-Definitionsort ist fxLights.ts
    // (einziger v2-SSOT); props.ts re-exportiert den Wert nur noch unter dem
    // alten Namen, damit die Verbraucher/Pins stabil bleiben.
    expect(props).toContain("export const PROP_PILZ_EMISSIVE = FX_LIGHT_V2.pilzEmissive;");
    expect(fxLights).toContain("FX_LIGHT_V2_HUE_DEG = 171");
    // Lane m11-render3d-fx-licht-ssot-rest (#33719): der Kommentar nennt den
    // Hex-Wert nicht mehr (Quell-Scan-Guard); die SSOT-Kette bleibt derselbe
    // Ausdruck — PROP_PILZ_EMISSIVE wird als fxLights-Ableitung dokumentiert.
    expect(lights).toContain("PROP_PILZ_EMISSIVE (= Ableitung");
    expect(lights).toContain("FX_LIGHT_V2.pilzEmissive");
    // SSOT-Fix (merge-m11-render3d-pilz-emissive-const, 4628154d):
    // PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE = 0x59ffe6 — der alte Briefing-Wert
    // 0x3fd0c9 ist KEINE Laufzeit-Farbe mehr. Gepinnt statt gelockert: genau
    // EINE Erwähnung in lights.ts, ausschließlich als Historie im SSOT-Korrektur-
    // Kommentar (Kommentarzeile), 0 in Code-Zeilen.
    const hits: string[] = lights.split("\n").filter((l: string) => l.includes("0x3fd0c9"));
    expect(hits.length, `0x3fd0c9-Fundstellen: ${hits.join(" | ")}`).toBe(1);
    expect(
      hits.every((l: string) => /^[ \t]*[/*]/.test(l)),
      `0x3fd0c9 in Code-Zeile: ${hits.join(" | ")}`,
    ).toBe(true);
  });

  it("Probe-Tore sind auf 0 Fehler gepinnt (jsErrors, Shader-Fehler, kaputte Materialien)", () => {
    const probe = read("../scripts/m11-shader-wrap-rest-probe.mjs");
    expect(probe).toContain("export const GATE_JS_ERRORS = 0;");
    expect(probe).toContain("export const GATE_BROKEN_MATERIALS = 0;");
    expect(probe).toContain("export const GATE_PROPS_DIFF_PX = 200;");
  });
});
