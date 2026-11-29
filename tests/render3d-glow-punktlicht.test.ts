/**
 * tests/render3d-glow-punktlicht.test.ts — Lane m11-render3d-glow-punktlicht.
 *
 * Pins auf die beiden Folge-Karten der Ambient-Life-Lane:
 *
 * K2 (details.ts): Blink-Boden 0.45 (art-director R2-Empfehlung: 0.3 las den
 *   AUS-Zustand matt-braun, nur 1 Tier im Ufer-Still sofort lesbar) —
 *   (a) GLOW_FLOOR = 0.45, im GLOW_VERT-Source gepinnt;
 *   (b) fireflyGlow(t, ph) bleibt in [GLOW_FLOOR, 1], deterministisch und
 *       stetig (keine Sprünge);
 *   (c) AUS-Tönung wärmer: fireflyTint(GLOW_FLOOR) = (1, 0.70, 0.38) — R voll,
 *       B am tiefsten (Glut-Richtung), im AN-Zustand unverändert die
 *       R1-Tönung (1, 0.85, 0.55); GLOW_FRAG-Source enthält die Mischung.
 *
 * Determinismus-Vertrag (Ambient-Life-Lane, unverändert): alles reine
 * Funktionen aus t + Welt-Hash-Phase — gleicher Tick ⇒ gleicher Wert.
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * ambient-life-Test.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  FIREFLY_COUNT,
  GLOW_FLOOR,
  GLOW_FRAG,
  GLOW_VERT,
  detailSwayPhase,
  fireflyDrift,
  fireflyGlow,
  fireflyGroundY,
  fireflyHover,
  fireflyTint,
  makeFireflies,
  selectFireflyLights,
} from "../src/render3d/details";
import {
  FIREFLY_GLSL,
  FIREFLY_LIGHT_COUNT,
  FIREFLY_LIGHT_RADIUS,
  FIREFLY_LIGHT_SELECT_RADIUS,
  LightsRig,
} from "../src/render3d/lights";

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

describe("K2: Blink-Boden 0.45 + wärmere AUS-Tönung", () => {
  it("GLOW_FLOOR ist 0.45 und steht im Vertex-Shader-Source", () => {
    expect(GLOW_FLOOR).toBe(0.45);
    expect(GLOW_VERT).toContain("0.450");
    expect(GLOW_VERT).toContain("0.550 * pulse * pulse");
  });

  it("fireflyGlow bleibt in [GLOW_FLOOR, 1] — nie tiefer als der Boden", () => {
    for (let t = 0; t < 20; t += 0.05) {
      for (const ph of [0, 1.3, 2.9, 5.1]) {
        const g = fireflyGlow(t, ph);
        expect(g).toBeGreaterThanOrEqual(GLOW_FLOOR - 1e-9);
        expect(g).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  it("fireflyGlow ist deterministisch und stetig (keine Sprünge)", () => {
    // deterministisch: gleiche Eingaben ⇒ bitgleicher Wert
    expect(fireflyGlow(7.25, detailSwayPhase(48.2, 47.1)))
      .toBe(fireflyGlow(7.25, detailSwayPhase(48.2, 47.1)));
    // stetig: benachbarte Zeitpunkte springen nicht über 0.05
    for (const ph of [0, 2.2, 4.9]) {
      let prev = fireflyGlow(0, ph);
      for (let t = 0.01; t < 12; t += 0.01) {
        const g = fireflyGlow(t, ph);
        expect(Math.abs(g - prev)).toBeLessThan(0.05);
        prev = g;
      }
    }
  });

  it("AUS-Zustand tönt wärmer (R2: matt-braun weg), AN-Zustand = R1-Tönung", () => {
    const off = fireflyTint(GLOW_FLOOR);
    expect(off[0]).toBeCloseTo(1.0, 5); // R voll — Glut-Richtung
    expect(off[1]).toBeCloseTo(0.7, 5);
    expect(off[2]).toBeCloseTo(0.38, 5); // B am tiefsten
    const on = fireflyTint(1);
    expect(on[0]).toBeCloseTo(1.0, 5);
    expect(on[1]).toBeCloseTo(0.85, 5); // unverändert zur R1-Tönung
    expect(on[2]).toBeCloseTo(0.55, 5);
    // G und B steigen monoton mit dem Glow (wärmer = duster unten)
    for (let g = GLOW_FLOOR; g < 1; g += 0.01) {
      expect(fireflyTint(g + 0.01)[1]).toBeGreaterThanOrEqual(fireflyTint(g)[1] - 1e-9);
      expect(fireflyTint(g + 0.01)[2]).toBeGreaterThanOrEqual(fireflyTint(g)[2] - 1e-9);
    }
    // Source enthält die Mischung mit den gepinnten Endpunkten UND die
    // sRGB-Intensität (K2-Korrektur: toLinear nur auf die Farbe)
    expect(GLOW_FRAG).toContain("mix(vec3(1.00, 0.70, 0.38), vec3(1.00, 0.85, 0.55)");
    expect(GLOW_FRAG).toContain("toLinear(warm) * vGlow");
  });

  it("Regalstand Ambient-Life bleibt: 15 Glühwürmchen (Korridor 8–15), Phase aus Welt-Hash", () => {
    const flies = makeFireflies();
    expect(flies.length).toBeGreaterThanOrEqual(8);
    expect(flies.length).toBeLessThanOrEqual(15);
    expect(FIREFLY_COUNT).toBe(15);
    // gleicher Aufruf ⇒ bitgleiche Platzierung (Build-Zeit, kein Zufall)
    expect(makeFireflies().map((f) => `${f.x},${f.y}`)).toEqual(flies.map((f) => `${f.x},${f.y}`));
  });
});

describe("K3: ≤ 4 echte Punktlichter (deterministisch, Radius begrenzt)", () => {
  /** Detail-ähnlicher Fragment-Shader (Boden-Detail: vWorld, eigener main). */
  const DETAIL_LIKE_FRAG = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
uniform vec3 uFog;
void main() {
  gl_FragColor = vec4(vWorld, 1.0);
}`;

  /** Terrain-ähnlich: eigener Laterne-Term, kein Boden-Detail-Patch — der
   *  Firefly-Wrap dockt an den LETZTEN main (hier der einzige). */
  const TERRAIN_LIKE_FRAG = `
precision highp float;
varying vec3 vWorld;
uniform vec3 uLanternPos;
void main() {
  float d = distance(vWorld, uLanternPos);
  gl_FragColor = vec4(vec3(d), 1.0);
}`;

  /** Wie applyLanternReaction gepatcht hat: Einstieg heißt lfLanternOrigMain,
   *  danach folgt der Laterne-Wrap-main — der Firefly-Wrap muss an den
   *  ÄUSSEREN main andocken (genau 1 main bleibt). */
  const LANTERN_WRAPPED_FRAG = `
precision highp float;
varying vec3 vWorld;
void lfLanternOrigMain() {
  gl_FragColor = vec4(vWorld, 1.0);
}
void main() {
  lfLanternOrigMain();
}`;

  function rig(): LightsRig {
    return new LightsRig(new THREE.Scene());
  }

  it("Deckel: genau 4 Lichter im Rig, Radius begrenzt, kein Welt-Licht", () => {
    expect(FIREFLY_LIGHT_COUNT).toBe(4);
    expect(FIREFLY_LIGHT_RADIUS).toBeLessThan(12); // klein gegen Laterne (15)
    const r = rig();
    expect(r.fireflyLights.length).toBe(FIREFLY_LIGHT_COUNT);
    for (const l of r.fireflyLights) {
      expect(l.castShadow).toBe(false); // Budget §10
      expect(l.intensity).toBe(0); // vor dem ersten update: aus
    }
    // FIREFLY_GLSL: ein main, Aufruf des umbenannten Einstiegs, Reichweite
    expect(FIREFLY_GLSL.split("void main()").length - 1).toBe(1);
    expect(FIREFLY_GLSL).toContain("lfFireflyOrigMain();");
    expect(FIREFLY_GLSL).toContain("uFireflyRadius");
  });

  it("selectFireflyLights: max-Deckel, Radius, deterministisch, Index-Tiebreak", () => {
    const pts = [
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 },
    ];
    const out: number[] = new Array(pts.length).fill(0);
    const n = selectFireflyLights(pts, 0, 0, 4, 100, out);
    expect(n).toBe(4);
    expect(out.slice(0, 4)).toEqual([0, 1, 2, 3]); // nächste zuerst
    // Radius: außerhalb zählt nicht
    const out2: number[] = new Array(pts.length).fill(0);
    expect(selectFireflyLights(pts, 0, 0, 4, 2.5, out2)).toBe(3);
    // Determinismus: gleiche Eingaben ⇒ gleiche Auswahl
    const out3: number[] = new Array(pts.length).fill(0);
    selectFireflyLights(pts, 2, 0, 4, 100, out3);
    const out4: number[] = new Array(pts.length).fill(0);
    selectFireflyLights(pts, 2, 0, 4, 100, out4);
    expect(out3.slice(0, 4)).toEqual(out4.slice(0, 4));
    // Distanz-Gleichstand: niedrigerer Index gewinnt
    const tie = [{ x: 5, y: 0 }, { x: -5, y: 0 }];
    const outTie: number[] = new Array(tie.length).fill(0);
    selectFireflyLights(tie, 0, 0, 1, 100, outTie);
    expect(outTie[0]).toBe(0);
  });

  it("Rig-Update: Lichter folgen den nächsten Glühwürmchen, Intensität aus fireflyGlow, deterministisch", () => {
    const flies = makeFireflies();
    const r = rig();
    // Erstes Update baut die Basen (Build-Zeit). Anker: Position eines echten
    // Tieres (die Tiere sitzen an den Ufern — der Welt-Anker kann leer sein).
    const px = flies[0].x;
    const pz = flies[0].y;
    r.update(px, pz, 7.25);
    expect(r.fireflyActiveCount).toBeGreaterThan(0);
    expect(r.fireflyActiveCount).toBeLessThanOrEqual(FIREFLY_LIGHT_COUNT);
    const infos = r.fireflyLightInfo;
    expect(infos.length).toBe(FIREFLY_LIGHT_COUNT);
    for (let i = 0; i < r.fireflyActiveCount; i++) {
      const info = infos[i];
      // im Auswahl-Radius um den Spieler (kein Welt-Licht)
      const dx = info.x - px, dz = info.z - pz;
      expect(Math.hypot(dx, dz)).toBeLessThanOrEqual(FIREFLY_LIGHT_SELECT_RADIUS + 1e-6);
      // Intensität = fireflyGlow(t, phase der Basis) ∈ [floor, 1]
      expect(info.intensity).toBeGreaterThanOrEqual(GLOW_FLOOR - 1e-6);
      expect(info.intensity).toBeLessThanOrEqual(1 + 1e-6);
      // Position über dem Boden (Grundhöhe + Schwebehöhe ± Drift)
      expect(info.y).toBeGreaterThanOrEqual(0.02);
    }
    // Determinismus: gleiches (px, pz, t) ⇒ bitgleiche Uniforms
    const a = JSON.stringify(r.fireflyLightInfo);
    r.update(px, pz, 7.25);
    expect(JSON.stringify(r.fireflyLightInfo)).toBe(a);
    // andere Zeit ⇒ andere Intensität (gepulst, keine Konstante)
    r.update(px, pz, 7.25 + 0.5);
    expect(JSON.stringify(r.fireflyLightInfo)).not.toBe(a);
    // weit weg von allen Tieren: Auswahlradius leer → alle aus
    r.update(200, 200, 7.25);
    expect(r.fireflyActiveCount).toBe(0);
    expect(r.fireflyLightInfo.every((i) => i.intensity === 0)).toBe(true);
  });

  it("patchFireflyReaction: dockt an Boden-Detail UND Terrain- UND Lantern-Wrap, idempotent, Rollback bei Mut", () => {
    const r = rig();
    // privater Patch über (mat as any) — der Test pinnt das Verhalten.
    const patch = (m: THREE.Material) => (r as unknown as { patchFireflyReaction: (m: THREE.Material) => boolean }).patchFireflyReaction(m);

    const detail = new THREE.ShaderMaterial({ fragmentShader: DETAIL_LIKE_FRAG });
    expect(patch(detail)).toBe(true);
    const src1 = detail.fragmentShader;
    expect(src1.split("void main()").length - 1).toBe(1);
    expect(src1).toContain("void lfFireflyOrigMain()");
    expect(src1).toContain("lfFireflyOrigMain();");
    expect(src1).toContain("uniform vec4 uFireflyLights[4]");
    expect((detail as THREE.ShaderMaterial).uniforms.uFireflyLights).toBeDefined();
    expect(patch(detail)).toBe(false); // idempotent

    const terrain = new THREE.ShaderMaterial({ fragmentShader: TERRAIN_LIKE_FRAG });
    expect(patch(terrain)).toBe(true);
    expect(terrain.fragmentShader.split("void main()").length - 1).toBe(1);
    expect(terrain.fragmentShader).toContain("lfFireflyOrigMain();");

    const wrapped = new THREE.ShaderMaterial({ fragmentShader: LANTERN_WRAPPED_FRAG });
    expect(patch(wrapped)).toBe(true);
    expect(wrapped.fragmentShader.split("void main()").length - 1).toBe(1);
    expect(wrapped.fragmentShader).toContain("void main() {\n  lfFireflyOrigMain();");

    // ohne vWorld: übersprungen
    const noVWorld = new THREE.ShaderMaterial({ fragmentShader: "void main() { gl_FragColor = vec4(1.0); }" });
    expect(patch(noVWorld)).toBe(false);

    // Mut (zwei mains im Source) → Rollback, dauerhaft übersprungen
    const bad = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG + "\nvoid main() { gl_FragColor = vec4(0.0); }",
    });
    const orig = bad.fragmentShader;
    expect(patch(bad)).toBe(false);
    expect(bad.fragmentShader).toBe(orig);
    expect(bad.userData.lfFireflyRejected).toBe(true);
    expect((bad as THREE.ShaderMaterial).uniforms.uFireflyLights).toBeUndefined();
    expect(patch(bad)).toBe(false);
  });

  it("Drift-Spiegel entspricht dem GLOW_VERT-Source (Licht wandert MIT dem Tier)", () => {
    // Formel-Literal im Shader gepinnt (Tippfehler-Schutz):
    expect(GLOW_VERT).toContain("sin(t * 0.31 + ph) * 0.9 + sin(t * 0.13 + ph * 2.1) * 0.5");
    expect(GLOW_VERT).toContain("cos(t * 0.27 + ph * 0.7) * 0.9 + cos(t * 0.17 + ph) * 0.5");
    for (let t = 0; t < 30; t += 0.1) {
      for (const ph of [0, 1.7, 4.2]) {
        const d = fireflyDrift(t, ph);
        expect(Math.abs(d[0])).toBeLessThanOrEqual(1.4 + 1e-9);
        expect(Math.abs(d[1])).toBeLessThanOrEqual(0.25 + 1e-9);
        expect(Math.abs(d[2])).toBeLessThanOrEqual(1.4 + 1e-9);
      }
    }
    expect(fireflyDrift(3.3, 1.1)).toEqual(fireflyDrift(3.3, 1.1));
  });

  it("fireflyGroundY/Hover: getrennte Höhen (GLOW_VERT addiert iPos.y + iMeta.x), deterministisch", () => {
    const flies = makeFireflies();
    for (const f of flies.slice(0, 5)) {
      const ground = fireflyGroundY(f);
      const hover = fireflyHover(f);
      expect(ground).toBeGreaterThanOrEqual(0.02 - 1e-9);
      expect(hover).toBeGreaterThanOrEqual(0.35 - 1e-9);
      expect(hover).toBeLessThanOrEqual(0.35 + 0.75 + 1e-9);
      // deterministisch
      expect(fireflyGroundY(f)).toBe(ground);
      expect(fireflyHover(f)).toBe(hover);
    }
  });
});
