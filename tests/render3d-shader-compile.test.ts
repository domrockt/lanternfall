/**
 * tests/render3d-shader-compile.test.ts — Lane m11-render3d-vworld-shader-fehler.
 *
 * Rückfall-Tor für den vWorldW-Präfix-Match-Defekt (0-JS-Fehler-Tor der
 * Abnahme; Belege: docs/lanes/m11-vworld-shader-fehler.md, Probe
 * ~/games/.evidence/m11-render3d-vworld-shader-fehler/):
 *
 * Vorher matchte `includes("varying vec3 vWorld")` auch das PRÄFIX von
 * `varying vec3 vWorldW` (MOON_SIL_FRAG, eliteRim.ts — deklariert KEIN vWorld)
 * → alle 4 Wraps (Lantern/Firefly/Pilz/Wisp) landeten fälschlich auf dem
 * Elite-Mondrand-Material → GLSL-Kompilierfehler `'vWorld' : undeclared
 * identifier` je Boot. Fix: Grenz-Regex LF_VWORLD_DECL_RE.
 *
 * Gepinnt:
 *  1. LF_VWORLD_DECL_RE akzeptiert exakt `varying vec3 vWorld;`-Deklarationen
 *     (Whitespace/Präzision-roh) und lehnt `vWorldW`/`vWorldNormal`-Präfixe ab.
 *  2. MOON_SIL-ähnliche Fragmente (vNormalW/vWorldW/vBaseY, KEIN vWorld) werden
 *     von applyLanternReaction UND patch{Firefly,Pilz,Wisp}Reaction NICHT
 *     gepatcht (Rückgabe false, Shader unverändert, keine Uniforms).
 *  3. Jeder Wrap-GLSL-String (FIREFLY/PILZ/WISP/LANTERN) referenziert vWorld —
 *     der Deklarations-Gate ist also zwingend nötig — und bleibt
 *     Ein-main-Vertrag (genau 1 void main, Aufruf des umbenannten Orig-Main).
 *  4. vWorld-Deklarationen werden weiterhin gepatcht (kein Über-Schiessen:
 *     Boden-Detail/Terrain-ähnliche Shader docken unverändert an).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { applyLanternReaction, LF_VWORLD_DECL_RE, type LanternUniforms } from "../src/render3d/materials";
import { FIREFLY_GLSL, LightsRig, PILZ_GLSL, WISP_GLSL } from "../src/render3d/lights";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

/** Deklarationszeilen von MOON_SIL_FRAG (eliteRim.ts Z. 1179 ff., nicht exportiert):
 *  deklariert vNormalW/vWorldW/vBaseY — KEIN vWorld. Der Fragment-Body endet
 *  wie das Original mit einem echten void main (Wichtig: VOR dem Fix landete
 *  genau dieses Material unter allen 4 Wraps). */
const MOON_SIL_LIKE_FRAG = `
precision highp float;
uniform vec3 uColor;
uniform vec3 uMoonDir;
varying vec3 vNormalW;
varying vec3 vWorldW;
varying float vBaseY;
void main() {
  float d = dot(normalize(vNormalW), uMoonDir);
  gl_FragColor = vec4(uColor * d, 1.0);
}`;

/** Boden-Detail/Terrain-ähnlich: deklariert vWorld wirklich. */
const VWORLD_FRAG = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  gl_FragColor = vec4(vWorld, 1.0);
}`;

function rig(): LightsRig {
  return new LightsRig(new THREE.Scene());
}

function lanternUniforms(): LanternUniforms {
  return {
    uLanternPos: { value: new THREE.Vector3(0, 2.2, 0) },
    uLanternParams: { value: new THREE.Vector2(1, 15) },
  };
}

describe("LF_VWORLD_DECL_RE: Deklarations-Check mit Grenze (Rückfall-Tor)", () => {
  it("akzeptiert exakte vWorld-Deklarationen (Whitelist-Formate)", () => {
    expect(LF_VWORLD_DECL_RE.test("varying vec3 vWorld;")).toBe(true);
    expect(LF_VWORLD_DECL_RE.test("varying  vec3   vWorld ;")).toBe(true);
    expect(LF_VWORLD_DECL_RE.test("precision highp float;\nvarying vec3 vWorld;\nvoid main(){}")).toBe(true);
  });

  it("lehnt vWorldW/vWorldNormal-Präfixe ab (Defekt-Wurzel, piniert)", () => {
    expect(LF_VWORLD_DECL_RE.test("varying vec3 vWorldW;")).toBe(false);
    expect(LF_VWORLD_DECL_RE.test("varying vec3 vWorldNormal;")).toBe(false);
    expect(LF_VWORLD_DECL_RE.test(MOON_SIL_LIKE_FRAG)).toBe(false);
    // das alte includes()-Verhalten würde hier fälschlich greifen — Differenz piniert:
    expect(MOON_SIL_LIKE_FRAG.includes("varying vec3 vWorld")).toBe(true);
    expect(LF_VWORLD_DECL_RE.test(MOON_SIL_LIKE_FRAG)).toBe(false);
  });
});

describe("MOON_SIL-ähnliche Materialien werden von keinem Wrap gepatcht", () => {
  it("applyLanternReaction: false, Shader unverändert, keine Uniforms", () => {
    const mat = new THREE.ShaderMaterial({ fragmentShader: MOON_SIL_LIKE_FRAG });
    const orig = mat.fragmentShader;
    expect(applyLanternReaction(mat, lanternUniforms())).toBe(false);
    expect(mat.fragmentShader).toBe(orig);
    expect((mat as THREE.ShaderMaterial).uniforms.uLanternPos).toBeUndefined();
    expect(mat.userData.lfLanternApplied).toBeUndefined();
  });

  it("patch{Firefly,Pilz,Wisp}Reaction: false, Shader unverändert", () => {
    const r = rig();
    const patchFirefly = (m: THREE.Material) => (r as unknown as { patchFireflyReaction: (m: THREE.Material) => boolean }).patchFireflyReaction(m);
    const patchPilz = (m: THREE.Material) => (r as unknown as { patchPilzReaction: (m: THREE.Material) => boolean }).patchPilzReaction(m);
    const patchWisp = (m: THREE.Material) => (r as unknown as { patchWispReaction: (m: THREE.Material) => boolean }).patchWispReaction(m);
    for (const patch of [patchFirefly, patchPilz, patchWisp]) {
      const mat = new THREE.ShaderMaterial({ fragmentShader: MOON_SIL_LIKE_FRAG });
      const orig = mat.fragmentShader;
      expect(patch(mat)).toBe(false);
      expect(mat.fragmentShader).toBe(orig);
      expect(mat.userData.lfFireflyApplied).toBeUndefined();
      expect(mat.userData.lfPilzApplied).toBeUndefined();
      expect(mat.userData.lfWispApplied).toBeUndefined();
    }
  });
});

describe("Wrap-GLSL: referenzierte Identifier + Ein-main-Vertrag", () => {
  const wraps: Array<[string, string, string]> = [
    ["FIREFLY_GLSL", FIREFLY_GLSL, "lfFireflyOrigMain();"],
    ["PILZ_GLSL", PILZ_GLSL, "lfPilzOrigMain();"],
    ["WISP_GLSL", WISP_GLSL, "lfWispOrigMain();"],
  ];

  it.each(wraps)("%s referenziert vWorld und hält den Ein-main-Vertrag", (_name, glsl, call) => {
    // vWorld-Referenz: ohne Deklarations-Gate wäre jeder Wrap auf vWorldW-
    // Materialien ein Kompilierfehler — deshalb ist der Gate zwingend.
    expect(glsl).toContain("vWorld");
    expect(glsl.split("void main()").length - 1).toBe(1);
    expect(glsl).toContain(call);
  });

  it("LANTERN-Vertrag (applyLanternReaction): gepatchtes Fragment bleibt EIN main und nutzt vWorld", () => {
    const mat = new THREE.ShaderMaterial({ fragmentShader: VWORLD_FRAG });
    expect(applyLanternReaction(mat, lanternUniforms())).toBe(true);
    const src = mat.fragmentShader;
    expect(src.split("void main()").length - 1).toBe(1);
    expect(src).toContain("void lfLanternOrigMain()");
    expect(src).toContain("vWorld");
    expect((mat as THREE.ShaderMaterial).uniforms.uLanternPos).toBeDefined();
  });

  it("kein Über-Schießen: echte vWorld-Shader werden weiterhin gepatcht", () => {
    const r = rig();
    const patchFirefly = (m: THREE.Material) => (r as unknown as { patchFireflyReaction: (m: THREE.Material) => boolean }).patchFireflyReaction(m);
    const mat = new THREE.ShaderMaterial({ fragmentShader: VWORLD_FRAG });
    expect(patchFirefly(mat)).toBe(true);
    expect(mat.fragmentShader.split("void main()").length - 1).toBe(1);
    expect(mat.fragmentShader).toContain("lfFireflyOrigMain();");
  });
});
