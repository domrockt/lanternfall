/**
 * tests/render3d-lantern-replace.test.ts — Lane m11-render3d-lantern-replace-verify (K3).
 *
 * Pinnt den Shader-Wrap `applyLanternReaction` / `replaceRealMain`
 * (src/render3d/materials.ts, Fix nach Reviewer-Empfehlung b zu Karte #18368):
 *   (a) Tabellentests je Befund-Fall (K1, Beleg
 *       ~/games/.evidence/m11-render3d-lantern-replace-verify/replace-befund-before.json):
 *       „void main()" in Zeilen-/Blockkommentar oder String-ähnlichem Text VOR dem
 *       echten Entry darf NICHT umbenannt werden (vor dem Fix: 2-main-Shader);
 *       der erste ECHTE Entry wird getroffen.
 *   (b) Kommentar-main NACH dem echten Entry: Patch korrekt (der konservative
 *       Call-Site-Guard in lights.ts bleibt unverändert — Lane-Grenze).
 *   (c) doppeltes main: erstes ECHTES wird umbenannt (Verhalten wie vor dem Fix).
 *   (d) Idempotenz: Flag UND bereits gewrappte Source (lfLanternOrigMain) → false.
 *   (e) Bitgleichheit: ohne Kommentar/String im Source ist der gepatchte Output
 *       EXAKT der des alten `src.replace("void main()", …)` + LANTERN_GLSL —
 *       Fixture stammt aus dem Vorher-Befundlauf (K1).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  applyLanternReaction,
  replaceRealMain,
  type LanternUniforms,
} from "../src/render3d/materials";

function makeLanternUniforms(): LanternUniforms {
  return {
    uLanternPos: { value: new THREE.Vector3(1, 2, 3) },
    uLanternParams: { value: new THREE.Vector2(1.4, 9) },
  };
}

function patch(src: string): { ok: boolean; frag: string | null; mat: THREE.Material } {
  const mat = new THREE.ShaderMaterial({ fragmentShader: src });
  const ok = applyLanternReaction(mat, makeLanternUniforms());
  return { ok, frag: ok ? (mat as THREE.ShaderMaterial).fragmentShader : null, mat };
}

/** Echte main-Definitionen im Ergebnis (Kommentar-/Text-Vorkommen haben kein " {"). */
function mainDefs(frag: string): { main: number; orig: number } {
  return {
    main: (frag.match(/void main\(\)\s*\{/g) ?? []).length,
    orig: (frag.match(/void lfLanternOrigMain\(\)\s*\{/g) ?? []).length,
  };
}

const LEGACY_LINE = "// void main() — Legacy-Entry (Kommentar)\n";
const LEGACY_BLOCK = "/* void main() — Legacy-Entry (Blockkommentar) */\n";
const LEGACY_TEXT = '// Debug-Hinweis: "void main()" kommt spaeter\n';
const TAIL = "varying vec3 vWorld;\nvoid main() { gl_FragColor = vec4(vWorld, 1.0); }\n";

/** Befund-Fälle aus K1 (Vorher: je ein 2-main-Shader). */
const CASES: { name: string; src: string; legacy: string }[] = [
  { name: "Zeilenkommentar VOR echtem Entry", src: LEGACY_LINE + TAIL, legacy: LEGACY_LINE.trim() },
  { name: "Blockkommentar VOR echtem Entry", src: LEGACY_BLOCK + TAIL, legacy: LEGACY_BLOCK.trim() },
  { name: "String-/Textfall VOR echtem Entry", src: LEGACY_TEXT + TAIL, legacy: LEGACY_TEXT.trim() },
];

describe("render3d-lantern-replace: Wrap trifft den ersten ECHTEN void main()", () => {
  it.each(CASES)("$name — Kommentar/Text bleibt UNVERÄNDERT, echtes main wird umbenannt", ({ src, legacy }) => {
    const { ok, frag } = patch(src);
    expect(ok).toBe(true);
    expect(frag).not.toBeNull();
    // Kommentar-/Text-Vorkommen nicht angetastet (vor dem Fix: hier stand das Rename).
    expect(frag).toContain(legacy);
    // Genau 1 echte main-Definition (der LANTERN_GLSL-Wrap) + umbenannter Entry.
    const defs = mainDefs(frag!);
    expect(defs).toEqual({ main: 1, orig: 1 });
    // Rename landete am echten Entry (vor dem Legacy-Vorkommen liegt nur der Kommentar).
    expect(frag!.indexOf("void lfLanternOrigMain() {")).toBeGreaterThan(-1);
    expect(frag!.indexOf(legacy)).toBeLessThan(frag!.indexOf("void lfLanternOrigMain() {"));
  });

  it("Kommentar-main NACH echtem Entry — Patch korrekt (Entry umbenannt, Kommentar unangetastet)", () => {
    const { ok, frag } = patch(TAIL + LEGACY_LINE);
    expect(ok).toBe(true);
    expect(mainDefs(frag!)).toEqual({ main: 1, orig: 1 });
    expect(frag).toContain(LEGACY_LINE.trim());
  });

  it("doppeltes main — erstes ECHTES wird umbenannt (wie vor dem Fix)", () => {
    const { ok, frag } = patch(TAIL + "void main() { gl_FragColor = vec4(0.0); }\n");
    expect(ok).toBe(true);
    // Erstes main umbenannt, zweites bleibt (Source war schon invalide — kein Tuning).
    expect(frag!.indexOf("void lfLanternOrigMain() {")).toBeGreaterThan(-1);
    expect(frag!.indexOf("void lfLanternOrigMain() {")).toBeLessThan(frag!.lastIndexOf("void main() {"));
    expect(mainDefs(frag!)).toEqual({ main: 2, orig: 1 });
  });

  it("NUR Kommentar-main (kein echter Entry) → false, Shader unverändert", () => {
    const src = LEGACY_LINE + "varying vec3 vWorld;\n";
    const mat = new THREE.ShaderMaterial({ fragmentShader: src });
    expect(applyLanternReaction(mat, makeLanternUniforms())).toBe(false);
    expect((mat as THREE.ShaderMaterial).fragmentShader).toBe(src);
    expect(mat.userData.lfLanternApplied).toBeUndefined();
  });
});

describe("render3d-lantern-replace: Idempotenz / Eigener-Term-Vertrag unangetastet", () => {
  it("bereits gepatchtes Material (Flag) → false", () => {
    const mat = new THREE.ShaderMaterial({ fragmentShader: TAIL });
    const lu = makeLanternUniforms();
    expect(applyLanternReaction(mat, lu)).toBe(true);
    expect(applyLanternReaction(mat, lu)).toBe(false);
  });

  it("bereits gewrappte Source ohne Flag (z. B. geteilte Source, neues Material) → false", () => {
    const { frag } = patch(TAIL);
    const mat2 = new THREE.ShaderMaterial({ fragmentShader: frag! });
    expect(applyLanternReaction(mat2, makeLanternUniforms())).toBe(false);
    expect(mat2.userData.lfLanternApplied).toBeUndefined();
  });

  it("eigener Laterne-Term (uLantern) und fehlendes vWorld → false (wie bisher)", () => {
    const lu = makeLanternUniforms();
    const withLantern = new THREE.ShaderMaterial({
      fragmentShader: "uniform vec3 uLanternPos;\nvoid main() { gl_FragColor = vec4(uLanternPos, 1.0); }",
    });
    expect(applyLanternReaction(withLantern, lu)).toBe(false);
    const noWorld = new THREE.ShaderMaterial({ fragmentShader: "void main() { gl_FragColor = vec4(1.0); }" });
    expect(applyLanternReaction(noWorld, lu)).toBe(false);
  });

  it("Uniforms referenz-geteilt, needsUpdate gesetzt (Contract unverändert)", () => {
    const lu = makeLanternUniforms();
    const mat = new THREE.ShaderMaterial({ fragmentShader: TAIL });
    const sm = mat as THREE.ShaderMaterial;
    const versionBefore = sm.version; // Material.needsUpdate = true → version++
    expect(applyLanternReaction(mat, lu)).toBe(true);
    expect(sm.uniforms.uLanternPos).toBe(lu.uLanternPos);
    expect(sm.uniforms.uLanternParams).toBe(lu.uLanternParams);
    expect(sm.version).toBe(versionBefore + 1);
  });
});

describe("render3d-lantern-replace: Bitgleichheit für bestehende Laternen-Materialien", () => {
  /** Vorher-Befundlauf (K1): gepatchter Output des referenz detail-artigen Shaders. */
  const REF_SRC = "precision highp float;\nvarying vec3 vWorld;\nvoid main() {\n  gl_FragColor = vec4(vWorld, 1.0);\n}\n";
  const EVIDENCE_FIXTURE = "precision highp float;\nvarying vec3 vWorld;\nvoid lfLanternOrigMain() {\n  gl_FragColor = vec4(vWorld, 1.0);\n}\n\nuniform vec3 uLanternPos;\nuniform vec2 uLanternParams; // x gain, y radius\nvoid main() {\n  lfLanternOrigMain();\n  float lfD = length(vWorld - uLanternPos);\n  // Lane m11-render3d-props-matband K2: Reaktion effektiv im Laternenkreis\n  // (~5,5 m, quadratischer Ease-out 1-(d/r)^2 wie Boden-Kreis worldfield.ts),\n  // statt flach im 12-m-Uniform-Radius (Zielbild F6). Mond/Ambient: unberührt.\n  float lfR = min(uLanternParams.y, 5.50);\n  float lfL = uLanternParams.x * max(0.0, 1.0 - (lfD / lfR) * (lfD / lfR));\n  // Warm-Tint identisch zu Terrain (worldfield.ts) / Billboards (art-director-\n  // abgenommen): kühle Nacht-Basis → warme Laterne im Radius.\n  vec3 lfWarm = mix(vec3(0.85, 0.95, 1.1), vec3(1.2, 1.05, 0.8), clamp(lfL * 1.4, 0.0, 1.0));\n  gl_FragColor.rgb *= (1.0 + lfL) * lfWarm;\n}";

  /** Angehängter Wrap-Block inkl. führendem "\n", aus dem Vorher-Fixture extrahiert. */
  const LANTERN_GLSL_APPENDED = EVIDENCE_FIXTURE.slice(
    EVIDENCE_FIXTURE.indexOf("\nuniform vec3 uLanternPos;"),
  );

  it("Fixture-Verankerung: referenz detail-artiger Shader wird EXAKT wie vor dem Fix gepatcht", () => {
    const { ok, frag } = patch(REF_SRC);
    expect(ok).toBe(true);
    expect(frag).toBe(EVIDENCE_FIXTURE);
  });

  it.each([
    ["detail-artig (vWorld, kein uLantern)", "varying vec3 vWorld;\nvoid main() { gl_FragColor = vec4(vWorld, 1.0); }"],
    ["mehrere main-Erwähnungen im Code NICHT nötig — call-ähnlicher Text", "varying vec3 vWorld;\n// call lfLanternOrigMain() later\nvoid main() { gl_FragColor = vec4(vWorld, 1.0); }"],
  ])("%s — ohne Kommentar-main bitgleich zum alten replace()-Verhalten", (_n, src) => {
    const { ok, frag } = patch(src);
    const oldBehaviour = src.replace("void main()", "void lfLanternOrigMain()") + LANTERN_GLSL_APPENDED;
    expect(ok).toBe(true);
    expect(frag).toBe(oldBehaviour);
  });

  it("replaceRealMain: ohne Kommentare/Strings identisch zu String.replace (Property über Fälle)", () => {
    const sources = [
      "void main() {}",
      "x void main() y void main() z",
      "\n\nvoid main()\n{\n}\n",
    ];
    for (const s of sources) {
      expect(replaceRealMain(s)).toBe(s.replace("void main()", "void lfLanternOrigMain()"));
    }
    // Kein echter Entry: null (String.replace würde unverändert lassen — bewusst
    // anders: der Wrap darf einen Shader ohne echtes main nicht "patchen").
    expect(replaceRealMain("void  main() {}")).toBeNull();
    expect(replaceRealMain("void main () {}")).toBeNull();
  });

  it("replaceRealMain: Kommentar-/String-Blöcke werden übersprungen (→ null bzw. echtes Entry)", () => {
    expect(replaceRealMain("// void main()\nvoid other() {}")).toBeNull();
    expect(replaceRealMain("/* void main() */")).toBeNull();
    expect(replaceRealMain('const char* s = "void main()";')).toBeNull();
    expect(replaceRealMain('/* String mit // und " darin */ void main() {}')).toBe(
      '/* String mit // und " darin */ void lfLanternOrigMain() {}',
    );
    expect(replaceRealMain("// https://example.org void main()\nvoid main() {}")).toBe(
      "// https://example.org void main()\nvoid lfLanternOrigMain() {}",
    );
    // Escape im String-Block (" ... \" ... void main() ... ") übersprungen.
    expect(replaceRealMain('"a \\" void main()" void main() {}')).toBe(
      '"a \\" void main()" void lfLanternOrigMain() {}',
    );
  });
});
