/**
 * tests/render3d-lantern-glow-daempfung.test.ts — Lane m11-render3d-lantern-glow-daempfung.
 *
 * Quelle (K1 wisp-nahband, Teamchat 618b6e): der Kern-Warm-Verschub des
 * Nahbands MIT Laterne (Vorher-Basis dieser Lane: −23,84° / +15,85 pp) sollte
 * aus dem additiven Lantern-Glow-Sprite stammen. K2 dieser Lane: kleinster
 * Hebel = Luminanz-Gate auf dem Sprite über Screen-Blend-Faktoren
 * (Beitrag = src·alpha·(1−dst)) — NICHT der Laternen-Lichtkreis auf dem
 * Terrain (PointLight + worldfield-Bodenkreis + applyLanternReaction bleiben
 * unangetastet).
 *
 * Mess-Ergebnis (ehrlich, docs/lanes/m11-render3d-lantern-glow-daempfung.md):
 * die Probe-Metrik bleibt unverändert (mit−ohne −26,66°/+17,67 pp nachher vs.
 * −23,84°/+15,85 pp vorher), weil die warmen Kern-Band-Pixel der Laterne-
 * Ecke entstammen (Glow-Sprite + Held + unmittelbar beleuchteter Boden,
 * dst ≈ 0 ⇒ Screen-Blend ≈ additiv) — OHNE diese Ecke ist der Kern MIT
 * Laterne 171,90°/0,00 % warm vs. OHNE 171,28°/0,00 %: die Wisp-Kerne tragen
 * KEINEN Warm-Verschub. Der Hebel bleibt (deterministisch, Neutralität bei
 * dst = 0, dämpft den theoretischen Übermal-Pfad auf hellen Additiva);
 * Gate-Korrektur ist als Bedarf gemeldet (Team-Kanal/Lane-Doku).
 *
 * Diese Datei pinnt:
 *   (a) Screen-Blend-Konfiguration des Glow-Sprites (Blend-Faktoren, Alpha
 *       unverändert),
 *   (b) glowScreenComposite: Neutralität bei dst = 0 (additiv-identisch),
 *       Beitrag 0 bei dst = 1 (helle Additiva werden nicht übermalt),
 *   (c) onBeforeCompile-Premultiplikation (idempotent, Andockstelle),
 *   (d) ERHALT-Kontrakte: LANTERN_RADIUS 12, uPilzLights-SSOT
 *       (PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE), WISP_LIGHT_COLOR,
 *       GLOW_INNER_ALPHA/GLOW_DITHER_SEAM (Glow-Textur unverändert),
 *       details.ts WISP_TINT_OFF Chroma 0,52 (wisp-nahband-Hebel bitgleich).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  LightsRig,
  GLOW_INNER_ALPHA,
  GLOW_DITHER_SEAM,
  GLOW_PREMULTIPLY_SNIPPET,
  LANTERN_RADIUS,
  WISP_LIGHT_COLOR,
  applyGlowScreenBlend,
  glowScreenComposite,
  makeLanternGlowTexture,
} from "../src/render3d/lights";
import { PROP_PILZ_EMISSIVE } from "../src/render3d/props";
import { WISP_TINT_OFF } from "../src/render3d/details";

/** Sprite-Fragment-Ausschnitt (ShaderLib/sprite.glsl.js) mit der Andockstelle. */
const SPRITE_FRAG_LIKE = `
void main() {
  vec4 diffuseColor = vec4( diffuse, opacity );
  outgoingLight = diffuseColor.rgb;
  gl_FragColor = vec4( outgoingLight, diffuseColor.a );
}`;

describe("lantern-glow-daempfung K2: Screen-Blend des Glow-Sprites", () => {
  it("(a) applyGlowScreenBlend setzt Custom-Blend-Faktoren (Screen-Blend, Alpha-Pass unverändert)", () => {
    const mat = new THREE.SpriteMaterial({ blending: THREE.AdditiveBlending });
    applyGlowScreenBlend(mat);
    expect(mat.blending).toBe(THREE.CustomBlending);
    expect(mat.blendEquation).toBe(THREE.AddEquation);
    // Beitrag = src · (1 − dst): Luminanz-Gate ohne zweite Textur/Uniform.
    expect(mat.blendSrc).toBe(THREE.OneMinusDstColorFactor);
    expect(mat.blendDst).toBe(THREE.OneFactor);
    // Framebuffer-Alpha unverändert (Overlay, kein Alpha-Term des Sprites).
    expect(mat.blendSrcAlpha).toBe(THREE.ZeroFactor);
    expect(mat.blendDstAlpha).toBe(THREE.OneFactor);
  });

  it("(b) glowScreenComposite: dst = 0 additiv-identisch, dst = 1 kein Beitrag", () => {
    // Neutralität auf dunklem Nacht-Terrain: exakt das alte additive Ergebnis.
    expect(glowScreenComposite(0.8, 0.36, 0)).toBeCloseTo(0.8 * 0.36, 12);
    // Helle Additiva (dst = 1) werden NICHT warm übermalt.
    expect(glowScreenComposite(0.8, 0.36, 1)).toBe(1);
    // Auf dem Wisp-Kern (dst ≈ 0.84 im G-Kanal) bleibt der Beitrag klein:
    // 0.36 · (1 − 0.84) ≈ 0.058 statt 0.36 additiv.
    expect(glowScreenComposite(1.0, 0.36, 0.84)).toBeCloseTo(0.84 + 0.36 * 0.16, 12);
    // Monoton: hellerer Hintergrund ⇒ kleinerer Glow-Beitrag (Ergebnis − dst).
    const contrib = (dst: number) => glowScreenComposite(0.5, 0.5, dst) - dst;
    expect(contrib(0.3)).toBeLessThan(contrib(0.1));
  });

  it("(c) onBeforeCompile premultipliziert die Textur-Alpha (dst = 0 bleibt bitgleich additiv), idempotent", () => {
    const mat = new THREE.SpriteMaterial();
    applyGlowScreenBlend(mat);
    expect(mat.onBeforeCompile).toBeTypeOf("function");
    const shader = { fragmentShader: SPRITE_FRAG_LIKE };
    (mat.onBeforeCompile as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader).toContain(GLOW_PREMULTIPLY_SNIPPET);
    expect(shader.fragmentShader).not.toContain("outgoingLight = diffuseColor.rgb;");
    // idempotent: zweiter Lauf verdoppelt nicht.
    (mat.onBeforeCompile as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader.split("* diffuseColor.a").length - 1).toBe(1);
  });

  it("(c2) Fehlende Andockstelle wird laut gemeldet (THREE-Upgrade-Drift), Shader unverändert", () => {
    const mat = new THREE.SpriteMaterial();
    applyGlowScreenBlend(mat);
    const shader = { fragmentShader: "void main() { gl_FragColor = vec4(1.0); }" };
    (mat.onBeforeCompile as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader).toBe("void main() { gl_FragColor = vec4(1.0); }");
  });

  it("(d) LightsRig.lanternGlow nutzt den Screen-Blend (Integration, Position/Opacity-Pins der player-light-Lane laufen weiter)", () => {
    const rig = new LightsRig(new THREE.Scene());
    const mat = rig.lanternGlow.material as THREE.SpriteMaterial;
    expect(mat.blending).toBe(THREE.CustomBlending);
    expect(mat.blendSrc).toBe(THREE.OneMinusDstColorFactor);
    expect(mat.blendDst).toBe(THREE.OneFactor);
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.onBeforeCompile).toBeTypeOf("function");
    // Nur der GLOW-Sprite wird umgestellt — der Laternen-KÖRPER bleibt NormalBlending.
    expect((rig.lanternBody.material as THREE.SpriteMaterial).blending).toBe(THREE.NormalBlending);
  });
});

describe("lantern-glow-daempfung ERHALT-Kontrakte", () => {
  it("LANTERN_RADIUS bleibt 12 (Material-Reaktion, Kontrakt applyLanternReaction)", () => {
    expect(LANTERN_RADIUS).toBe(12);
  });

  it("Pilz-Licht-SSOT: PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE (0x59ffe6), WISP_LIGHT_COLOR 0x59ffe6", () => {
    expect(PROP_PILZ_EMISSIVE).toBe(0x59ffe6);
    expect(WISP_LIGHT_COLOR).toBe(PROP_PILZ_EMISSIVE);
  });

  it("Glow-Textur unverändert: GLOW_INNER_ALPHA 0,72 / GLOW_DITHER_SEAM 0,9 / Kern-Band-Alpha 184", () => {
    expect(GLOW_INNER_ALPHA).toBe(0.72);
    expect(GLOW_DITHER_SEAM).toBe(0.9);
    const tex = makeLanternGlowTexture();
    const data = tex.image.data as Uint8Array;
    expect(data[((16 * 32) + 16) * 4 + 3]).toBe(Math.round(0.72 * 255)); // Zentrum: Band 3
  });

  it("details.ts wisp-nahband-Hebel bitgleich: WISP_TINT_OFF Chroma 0,52, Hue in der gepinnten Familie", () => {
    expect(WISP_TINT_OFF).toEqual([0.08, 0.6, 0.54]);
    const [r, g, b] = WISP_TINT_OFF;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    expect(chroma).toBeCloseTo(0.52, 10);
    let hue = 60 * (((b - r) / chroma) + 2) % 360; // max = g
    if (hue < 0) hue += 360;
    expect(hue).toBeGreaterThan(165); // gepinnte WISP-Familie 165–200°
    expect(hue).toBeLessThan(200);
  });
});
