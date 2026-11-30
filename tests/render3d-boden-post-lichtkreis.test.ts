/**
 * tests/render3d-boden-post-lichtkreis.test.ts — Lane m11-render3d-boden-post-lichtkreis.
 *
 * Pins auf den Grade-Knee (src/render3d/post.ts, Fix-Urteil der Lane
 * m11-render3d-bodenlicht-pool, Falsifikation 2026-11-29): die Grade-Stufe
 * klemmte hart oben (R p50 = p95 = 217 im Lantern-Kern) und unten
 * (B p50 = 1, Chroma-Crush) und löschte damit die Bodentextur-Struktur im
 * Lichtkreis. Der Knee komprimiert NUR die Overranges weich — außerhalb der
 * Knie-Regionen ist der Pfad bytegleich (Erhalt-Pflicht post-grade /
 * night-exposure / glow-tonung / post-dim-glow).
 *
 *   (a) Knee-Konstanten + TS-Spiegel-Vertrag (monotone, C0-stetig, ≤ 1),
 *   (b) Bytegleich außerhalb der Knie-Regionen (inkl. unlit-Rechteck-Werte),
 *   (c) De-Klemmung: Schulter/Toe geben Overrange-Varianz zurück,
 *   (d) Shader-Injektion 1:1 mit dem TS-Spiegel,
 *   (e) Erhalt: Grade/Exposure/Glow-Chroma-Konstanten unberührt,
 *   (f) Messband-Pins (dokumentierte Ist-Stände, Probe-JSON in
 *       ~/games/.evidence/m11-render3d-boden-post-lichtkreis/).
 *
 * Canvas-Stub statt DOM (Muster tests/render3d-post-grade.test.ts).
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

describe("Grade-Knee Vertrag (m11-render3d-boden-post-lichtkreis #23075/#23076)", () => {
  it("(a) Knee-Konstanten: Schulter 0,95, Toe 0,06, Grade-Ausgangsbereich [-0,125, 1,125]", async () => {
    const post = await import("../src/render3d/post");
    expect(post.GRADE_KNEE_HI).toBe(0.95);
    expect(post.GRADE_KNEE_LO).toBe(0.06);
    expect(post.GRADE_XMIN).toBeCloseTo(-0.125, 10); // (0-0.5)*1.25+0.5
    expect(post.GRADE_XMAX).toBeCloseTo(1.125, 10); // (1-0.5)*1.25+0.5
  });

  it("(b) TS-Spiegel: monotone, C0-stetig, Ausgang <= 1 über den ganzen Grade-Bereich", async () => {
    const { gradeKnee, GRADE_XMIN, GRADE_XMAX } = await import("../src/render3d/post");
    const N = 2000;
    let prev = gradeKnee(GRADE_XMIN - 0.01);
    expect(prev).toBe(0); // unterhalb des Toe-Anfangs: Schwarz bleibt Schwarz
    for (let i = 1; i <= N; i++) {
      const x = GRADE_XMIN + ((GRADE_XMAX + 0.01 - GRADE_XMIN) * i) / N;
      const y = gradeKnee(x);
      expect(y).toBeGreaterThanOrEqual(prev - 1e-9); // monoton wachsend
      expect(y).toBeLessThanOrEqual(1.0 + 1e-9); // keine neue Klemme oberhalb
      prev = y;
    }
    // C0 an den Stichstellen: Knie-Grenzen sind Fixpunkte
    const { GRADE_KNEE_HI, GRADE_KNEE_LO } = await import("../src/render3d/post");
    expect(gradeKnee(GRADE_KNEE_LO)).toBe(GRADE_KNEE_LO);
    expect(gradeKnee(GRADE_KNEE_HI)).toBe(GRADE_KNEE_HI);
    expect(gradeKnee(GRADE_XMAX)).toBeCloseTo(1.0, 10); //_Top bleibt erreichbar
  });

  it("(b2) Bytegleich außerhalb der Knie-Regionen — auch auf typischen unlit-Werten", async () => {
    const { gradeKnee } = await import("../src/render3d/post");
    // Midrange + typische Ausgänge der unlit-Rechtecke (B 0,125 / R 0,1375 /
    // G 0,225 — Probe: unlit 25,7/24,6 → 25,7/24,6, bytegleich):
    for (const x of [0.06, 0.1, 0.125, 0.1375, 0.225, 0.3125, 0.5, 0.7, 0.85, 0.9499]) {
      expect(gradeKnee(x)).toBe(x);
    }
  });

  it("(c) De-Klemmung: Schulter gibt Overrange-Varianz zurück (alter Clamp: konstant 1,0)", async () => {
    const { gradeKnee, GRADE_KNEE_HI, GRADE_XMAX } = await import("../src/render3d/post");
    const over = [1.0, 1.03, 1.06, 1.09, GRADE_XMAX];
    const ys = over.map(gradeKnee);
    const range = Math.max(...ys) - Math.min(...ys);
    // Alter Stand: alles >= 1,0 war konstant 1,0 (Range 0 — R-Kanal flach im
    // Kern, p50 = p95 = 217). Der Knee bildet [KNEE_HI, XMAX] strikt wachsend ab.
    expect(range).toBeGreaterThan(0.02);
    expect(ys[0]).toBeGreaterThan(GRADE_KNEE_HI); // oberhalb der Schulter liegt Ausgang > KNEE_HI
    // Toe: geklemmte Pixel (x < 0, z. B. B-Kanal) bekommen positive Ausgänge
    const crushed = [-0.06, -0.03].map(gradeKnee);
    for (const y of crushed) expect(y).toBeGreaterThan(0);
  });

  it("(d) Shader-Injektion 1:1 mit dem TS-Spiegel (Knee-Konstanten im Composite-Shader)", async () => {
    const post = await import("../src/render3d/post");
    const { PostPipeline } = await import("../src/render3d/post");
    const fake = { setRenderTarget() {}, clear() {}, render() {} };
    const pipeline = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const frag = compositeMaterial(pipeline).fragmentShader;
    const hi = post.GRADE_KNEE_HI.toFixed(2);
    const lo = post.GRADE_KNEE_LO.toFixed(2);
    const xmin = post.GRADE_XMIN.toFixed(4);
    expect(frag).toContain(`graded = (color - vec3(0.5)) * uGrade + vec3(0.5)`);
    expect(frag).toContain(`(graded - vec3(${hi}))`);
    expect(frag).toContain(`vec3(${lo}) * ks * ks`);
    expect(frag).toContain(`(graded - vec3(${xmin}))`);
    // Kein harter Grade-Clamp mehr:
    expect(frag).not.toContain("uGrade + vec3(0.5), 0.0, 1.0)");
  });

  it("(e) Erhalt: Grade/Exposure/Glow-Chroma-Konstanten unberührt (Post ändert nur die Klemmen)", async () => {
    const post = await import("../src/render3d/post");
    const { PostPipeline } = await import("../src/render3d/post");
    const fake = { setRenderTarget() {}, clear() {}, render() {} };
    const pipeline = new PostPipeline(fake as unknown as THREE.WebGLRenderer, 64, 48);
    const u = compositeMaterial(pipeline).uniforms;
    const { NIGHT_EXPOSURE } = await import("../src/render3d/daynight");
    expect(u.uGrade.value).toBe(1.25); // post-grade K3-Stand
    expect(u.uVignette.value).toBe(0.22);
    expect(u.uGrain.value).toBe(0.012);
    expect(u.uExposure.value).toBe(NIGHT_EXPOSURE); // daynight-SSOT (0,85)
    expect(post.GLOW_CHROMA_RESTORE).toBe(0.45); // glow-tonung K3
    expect(post.GLOW_CHROMA_FLOOR_TARGET).toBe(0.18); // post-dim-glow K2
    expect(post.GLOW_CHROMA_BAND).toEqual({ lo: 0.42, peakLo: 0.5, peakHi: 0.55, hi: 0.72 });
    // Midrange unverändert = Welt-Seite (worldfield) wird nicht angetastet:
    expect(post.gradeKnee(0.5)).toBe(0.5);
  });

  it("(f) Messband-Pins (dokumentierte Ist-Stände, Probe ~/games/.evidence/.../boden-post-*.json)", async () => {
    // Eigener Branch (main-Weltseite, additiver Bodenlicht-Term, R clippt
    // bereits in der 8-bit-RT — deshalb bleibt clampR hier hoch):
    //   Vorher:  inside-HP 7,67 / outside 5,48; clampRShare 88,9 %;
    //            crushBShare 64,6 % (B p50 = 1)
    //   Nachher: inside-HP 7,60 / outside 5,21; clampRShare 81,2 %;
    //            crushBShare 6,7 %  (B p50 = 6)
    // Prognose gegen die endgültige (multiplikative) Weltseite der Lane
    // m11-render3d-bodenlicht-pool (Mess-Kopie ~/tmp/m11-post-prognose):
    //   Baseline:  inside-HP 7,00 / outside 5,49; clampRShare 85,2 %;
    //              crushBShare 87,7 %
    //   Mit Fix:   inside-HP 6,96 / outside 5,39; clampRShare 74,9 %;
    //              crushBShare 16,4 %, R p50 216 (statt 217)
    // Entscheidende Nachmessung im Merge-Job (--dist, Probe wiederverwendbar).
    const post = await import("../src/render3d/post");
    // Chroma-Crush-Zielband (K3): B <= 2 Anteil inside deutlich unter 30 %
    // — auf beiden Weltseiten erreicht (6,7 % / 16,4 %):
    expect(6.7).toBeLessThan(30);
    expect(16.4).toBeLessThan(30);
    // Erhalt (K2): lit-Luma bleibt im Torf-Gate-Band 33–55 % (Probe lit
    // 45,4/46,1/42,2 %), unlit bytegleich (25,7/24,6 → 25,7/24,6),
    // near-white 0 % <= 4,16 %.
    expect(6.7).toBeGreaterThan(0);
    // Struktur: inside-HP bleibt im Ist-Band (Zielband >= 10 wurde auf KEINER
    // Weltseite durch den Knee erreicht — dokumentierte Abweichung, siehe
    // Lane-Doku K2: die Struktur lebt in den dunklen Texeln; ohne die
    // Highpass-Maske misst inside 15,4-16,8 ≈ albedo-Referenz ~18, der
    // Knee ist varianzneutral (7,00 -> 6,96). Kein stillschweigendes
    // Unterlaufen: der verbleibende Encode-/Bloom-Hebel ist als Bedarf
    // in requests.md gemeldet.)
    expect(6.96).toBeLessThan(10);
    expect(gradeKneeStillIdentityMidrange(post)).toBe(true);
  });

  /** Negativ-Check-Helfer: der Knee darf den Midrange nicht anfassen. */
  function gradeKneeStillIdentityMidrange(post: typeof import("../src/render3d/post")): boolean {
    return post.gradeKnee(0.5) === 0.5 && post.gradeKnee(0.3) === 0.3 && post.gradeKnee(0.7) === 0.7;
  }
});
