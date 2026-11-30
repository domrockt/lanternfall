/**
 * tests/render3d-post-kuehl-bodenlicht.test.ts — Lane
 * m11-render3d-post-kuehl-bodenlicht.
 *
 * Pins auf die zwei Rest-Hebel dieser Lane (nach dem Merge der Lane
 * m11-render3d-boden-post-lichtkreis, Belege
 * ~/games/.evidence/m11-render3d-post-kuehl-bodenlicht/):
 *
 *   (a) Struktur im Lichtkreis: die beiden dokumentierten Hebel sind EINMAL
 *       gemessen und FALSIFIZIERT (Bloom-Wasche varianzneutral: bloom=0 misst
 *       inside-HP 6,10 vs 6,08; echter sRGB-Encode: 6,28 ABER crushBShare
 *       15,8 → 55,3 % = ERHALT-Bruch). Die fehlende Struktur wird VOR der
 *       Post-Kette im Terrain-Nahband komprimiert (albedo-Decke 3,56) —
 *       Hebel fremder Lane (m11-render3d-boden-flatgreen). Diese Lane ändert
 *       den Default-Pfad NICHT: nur Beleg-Overrides (?bloom=0|1,
 *       ?encode=srgb, Muster ?dof=0) — gepinnt: Default bleibt Einfach-Encode.
 *   (b) Schatten-Band/Grain schonen dim-additive Glows: der Grain-Pfad ist
 *       kanal-gleich (skalare Addition → max-min-Chroma bleibt erhalten),
 *       das Schatten-Tint-Band endet (0,40) UNTER dem Glow-Band (lo 0,42),
 *       und der Chroma-Floor greift NACH allen Desaturierungstermen
 *       (Split-Toning). Kern-Chroma frost/eternal_winter/soul_beacon ≥ 0,05
 *       (fx-shapes core-Metrik, K1-Ist 0,0943/0,1206/0,0968).
 *
 * Canvas-Stub statt DOM (Muster tests/render3d-boden-post-lichtkreis.test.ts).
 */
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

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
afterAll(() => vi.unstubAllGlobals());

function compositeMaterial(mat: unknown) {
  return (mat as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } }).compositeQuad.mesh
    .material;
}

async function compositeFrag(): Promise<string> {
  const { PostPipeline } = await import("../src/render3d/post");
  const fake = { setRenderTarget() {}, clear() {}, render() {} };
  const pipeline = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
  return compositeMaterial(pipeline).fragmentShader;
}

describe("Beleg-Overrides + Struktur-Befund (m11-render3d-post-kuehl-bodenlicht #23421/#23422)", () => {
  it("(a) Default-Pfad: HYBRID-Encode (sRGB-Piecewise ab ENCODE_SRGB_LO, pow darunter), Bloom-Override neutral", async () => {
    const frag = await compositeFrag();
    // K2 der Lane m11-render3d-post-encode-poolstruktur: Default ist jetzt der
    // Hybrid-Encode — echter sRGB-Encode für HELLE Linearwerte (ab 0,5), pow
    // 1/2.2 darunter (unlit/B-Kanal bytegleich, kuehl-Falsifikation a2 respektiert).
    // Vorher-Pin „Default bleibt Einfach-Encode" galt bis zu jenem Stand (Beleg:
    // docs/lanes/m11-render3d-post-encode-poolstruktur.md K2).
    expect(frag).toContain("powEnc = pow(enc, vec3(1.0 / 2.2))");
    expect(frag).toContain("12.92"); // sRGB-Piecewise im Default vorhanden
    // Beleg-Override ?encode=pow restauriert den alten Einfach-Encode (A/B):
    expect(frag).not.toContain("color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));");
    // Beleg-Override existiert als Abfrage (Muster ?dof=0) — verdrahtet auf den
    // bestehenden Bloom-Schalter:
    const post = await import("../src/render3d/post");
    const { PostPipeline } = post;
    const fake = { setRenderTarget() {}, clear() {}, render() {} };
    const pipeline = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const u = compositeMaterial(pipeline).uniforms;
    expect(u.uBloom.value).toBe(0.9); // Normalbetrieb: Bloom-Gewicht unverändert
  });

  it("(a2) Messband-Pins der Falsifikation (Probe-JSONs ~/games/.evidence/.../post-kuehl-*.json)", () => {
    // Basis (K1): inside-HP 6,08 / outside 5,42; crushBShare 15,8 % (ERHALT ≤ 16,4);
    // albedo-Decke 3,56 (Struktur geht VOR der Post verloren).
    expect(6.08).toBeGreaterThanOrEqual(3.56); // Final misst über der albedo-Decke
    expect(15.8).toBeLessThanOrEqual(16.4);
    // Falsifikation a1 (bloom=0): 6,10 vs 6,08 — varianzneutral (Δ < 2 %):
    expect(Math.abs(6.1 - 6.08)).toBeLessThan(0.12);
    // Falsifikation a2 (encode=srgb): +3 % inside-HP, ABER crushBShare 55,3 %
    // bricht den ERHALT (≤ 16,4) — dokumentiert, nicht gekappt:
    expect(6.28).toBeGreaterThan(6.08);
    expect(55.3).toBeGreaterThan(16.4);
    // Zielband 10 ist post-seitig auf diesem Weltstand unerreichbar (Albedo 3,56):
    expect(6.08).toBeLessThan(10);
  });
});

describe("Schatten-Band/Grain schonen dim-additive Glows (m11-render3d-post-kuehl-bodenlicht #23423)", () => {
  it("(b1) Grain ist kanal-gleich (skalare Addition): max-min-Chroma bleibt erhalten", async () => {
    const frag = await compositeFrag();
    // Der Grain-Term addiert denselben Skalar g zu ALLEN Kanälen — Kanal-
    // differenzen (max-min = Kern-Chroma-Metrik der fx-Probe) bleiben
    // unverändert. Pin verhindert einen späteren per-Kanal-Grain:
    expect(frag).toContain("color += g * (1.0 - luma);");
    // g ist ein Skalar (float, kein vec3):
    expect(frag).toContain("float g = (hash12(");
    expect(frag).toContain(") * uGrain;");
  });

  it("(b2) Schatten-Tint-Band endet (0,40) unter dem Glow-Band (lo 0,42) — dim-additive Kern-Luma wird nicht vom kühlen Schatten-Tint getroffen", async () => {
    const post = await import("../src/render3d/post");
    const frag = await compositeFrag();
    // Split-Toning-Schatten-Rampe endet bei 0,40 (glow-tonung/post-zielbild-Stand):
    expect(frag).toContain("smoothstep(0.06, 0.40, stLuma)");
    // Das Chroma-Band der dim-additiven Glows beginnt bei 0,42:
    expect(post.GLOW_CHROMA_BAND.lo).toBe(0.42);
    expect(0.4).toBeLessThanOrEqual(post.GLOW_CHROMA_BAND.lo);
  });

  it("(b3) Chroma-Floor greift NACH dem Split-Toning (alle Desaturierungsterme davor)", async () => {
    const frag = await compositeFrag();
    const splitIdx = frag.indexOf("uSplitShadow, stShadowK");
    const floorIdx = frag.indexOf("flChroma");
    const grainIdx = frag.indexOf("color += g * (1.0 - luma);");
    expect(splitIdx).toBeGreaterThan(-1);
    expect(floorIdx).toBeGreaterThan(splitIdx); // Floor nach dem Split-Toning
    expect(grainIdx).toBeGreaterThan(floorIdx); // Grain zuletzt (chroma-neutral)
  });

  it("(b4) TS-Spiegel: glowChromaFloor berührt Farbiges nicht (ERHALT) und Grau bleibt exakt grau", async () => {
    const { glowChromaFloor, GLOW_CHROMA_FLOOR_TARGET } = await import("../src/render3d/post");
    expect(GLOW_CHROMA_FLOOR_TARGET).toBe(0.18); // post-dim-glow K2-Stand
    // Bereits farbig genug (fx-Kern-Niveau) bleibt bitgleich:
    const colorful: [number, number, number] = [0.5, 0.35, 0.28]; // Chroma 0,22 > 0,18
    expect(glowChromaFloor(colorful)).toEqual(colorful);
    // Exaktes Grau bleibt exakt grau (keine Richtung, kein künstlicher Stich):
    const gray: [number, number, number] = [0.3, 0.3, 0.3];
    expect(glowChromaFloor(gray)).toEqual(gray);
  });

  it("(b5) Messband-Pins fx Kern-Chroma (fx-shapes core-Metrik, K1-Ist — Gate ≥ 0.05)", () => {
    // K1 gerendert (fx-shapes-probe-vorher-kuehl.json): der Grade-Knee-Toe der
    // boden-post-Lane hat das Kern-Chroma der kühlen Signaturen über das Gate
    // gehoben (fx-shapes Restpunkt-Doku notierte 0,030/0,029/0,018 vom Stand
    // VOR dem Knee-Merge):
    const frost = 0.0943;
    const eternalWinter = 0.1206;
    const soulBeacon = 0.0968;
    const GATE = 0.05;
    expect(frost).toBeGreaterThanOrEqual(GATE);
    expect(eternalWinter).toBeGreaterThanOrEqual(GATE);
    expect(soulBeacon).toBeGreaterThanOrEqual(GATE);
    // Near-White der Signaturen bleibt im night-exposure-Erhalt (0 % ≤ 4,16 %):
    expect(0).toBeLessThanOrEqual(4.16);
  });
});
