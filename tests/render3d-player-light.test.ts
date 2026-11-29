/**
 * tests/render3d-player-light.test.ts — Lane m11-render3d-player-light (K4).
 *
 * Pinnt die Laterne am Spieler (src/render3d/lights.ts K2 + src/render3d/materials.ts K3):
 *   (a) Licht folgt der Spieler-Position: LightsRig.update(px, pz, t) setzt
 *       lantern UND lanternGlow exakt auf (px, LANTERN_HEIGHT, pz) — Anschluss-
 *       Punkt für die Helden-World-Pos (main.ts füttert sim.playerX/Z; hero.ts
 *       wird von der Lane m11-render3d-hero-billboard belegt und nicht angefasst).
 *   (b) Falloff-Grenzen: lanternFalloff ist 1 am Zentrum, 0 am/über dem Radius
 *       (kein Leuchten außerhalb des Licht-Radius).
 *   (c) Keine Konstante wenn Quelle fehlt: lanternReaction mit dist ≥ radius
 *       oder gain 0 → lant 0 / brighten 1 / warm 0 (Material UNVERÄNDERT);
 *       brighten ≤ 1 + gain (kein Fullbright).
 *   (d) applyLanternReaction: idempotent, referenz-geteilte Uniforms, überspringt
 *       Materialien mit eigenem Laterne-Term (uLantern im Source) und ohne
 *       vWorld-Varying.
 *   (e) Flackern: Intensität/Scale sind zeitabhängig (keine Konstante).
 *
 * Verbindliche Messwerte (Probe scripts/m11-render3d-playerlight-probe.mjs,
 * RPL-S iGPU, ?sim=bind): K1 before game warmFleckNah 19,43 / nah 12,01;
 * K4 after2 game 22,44 / nah 18,51, lumaKontrastNahFern(game) 30 → 38,9,
 * michelsonNah(game) 0,20 → 0,43; Near-White worst 0,07 % → 0,16 % (Tor 4,16 %);
 * lumaMeanFern(fern-Ring) 48,92 → 48,76 (nicht schlechter).
 * Belege: ~/games/.evidence/m11-render3d-player-light/playerlight-{before,after,after2}.*
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  LightsRig,
  GLOW_DITHER_SEAM,
  LANTERN_RADIUS,
  LANTERN_HEIGHT,
  lanternFalloff,
  makeLanternBodyTexture,
  makeLanternGlowTexture,
  MATERIAL_PATCH_INTERVAL_FRAMES,
} from "../src/render3d/lights";
import { PAL, C } from "../src/palette";

/** bindAccents-Retry-Deckel (privat in lights.ts — hier als Literal gepinnt,
 *  ein Abweichen schlägt im Entkopplungs-Test fehl, nicht umgekehrt). */
const RETRY_MAX_ATTEMPTS = 40;
import {
  applyLanternReaction,
  lanternReaction,
  type LanternUniforms,
} from "../src/render3d/materials";

/** Detail-ähnlicher Fragment-Shader (Boden-Detail: vWorld, kein eigener Laterne-Term). */
const DETAIL_LIKE_FRAG = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
uniform vec3 uFog;
void main() {
  gl_FragColor = vec4(vWorld, 1.0);
}`;

function makeLanternUniforms(): LanternUniforms {
  return {
    uLanternPos: { value: new THREE.Vector3(1, 2, 3) },
    uLanternParams: { value: new THREE.Vector2(0.5, LANTERN_RADIUS) },
  };
}

describe("render3d-player-light: Falloff-Grenzen (K2)", () => {
  it("lanternFalloff: 1 am Zentrum, linear, 0 am/über dem Radius", () => {
    expect(lanternFalloff(0)).toBeCloseTo(1, 12);
    expect(lanternFalloff(LANTERN_RADIUS / 2)).toBeCloseTo(0.5, 12);
    expect(lanternFalloff(LANTERN_RADIUS)).toBe(0);
    expect(lanternFalloff(LANTERN_RADIUS + 5)).toBe(0);
    expect(lanternFalloff(-1)).toBeCloseTo(1, 12); // negativ = am Zentrum
  });

  it("monoton fallend innerhalb des Radius", () => {
    let prev = Infinity;
    for (let d = 0; d <= LANTERN_RADIUS; d += 0.5) {
      const f = lanternFalloff(d);
      expect(f).toBeLessThanOrEqual(prev);
      expect(f).toBeGreaterThanOrEqual(0);
      prev = f;
    }
  });
});

describe("render3d-player-light: Material-Reaktion (K3)", () => {
  it("keine Konstante wenn Quelle fehlt: dist ≥ Radius oder gain 0 → unverändert", () => {
    for (const dist of [LANTERN_RADIUS, LANTERN_RADIUS + 0.01, 50]) {
      const r = lanternReaction(dist, 0.5, LANTERN_RADIUS);
      expect(r.lant).toBe(0);
      expect(r.brighten).toBe(1); // keine konstante Aufhellung
      expect(r.warm).toBe(0); // keine konstante Wärme
    }
    const off = lanternReaction(2, 0, LANTERN_RADIUS);
    expect(off.lant).toBe(0);
    expect(off.brighten).toBe(1);
    expect(off.warm).toBe(0);
  });

  it("Falloff im Radius: hellt ab, Deckel 1 + gain (kein Fullbright)", () => {
    const at = lanternReaction(0, 0.5, LANTERN_RADIUS);
    expect(at.brighten).toBeCloseTo(1.5, 12);
    expect(at.warm).toBeLessThanOrEqual(1);
    expect(at.brighten).toBeLessThanOrEqual(1 + 0.5 + 1e-12);
    const mid = lanternReaction(LANTERN_RADIUS * 0.75, 0.5, LANTERN_RADIUS);
    expect(mid.brighten).toBeLessThan(at.brighten);
    expect(mid.brighten).toBeGreaterThan(1);
  });

  it("applyLanternReaction: patcht Boden-Detail-artige Shader einmalig, Uniforms referenz-geteilt", () => {
    const lu = makeLanternUniforms();
    const mat = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    expect(applyLanternReaction(mat, lu)).toBe(true);
    expect(mat.userData.lfLanternApplied).toBe(true);
    expect((mat as THREE.ShaderMaterial).fragmentShader).toContain("lfLanternOrigMain");
    expect((mat as THREE.ShaderMaterial).fragmentShader).toContain(
      // Lane m11-render3d-props-matband K2: Radius-Schnitt aufs Zielband
      // (min mit 5,5) + quadratischer Abfall — Detail-Pin: tests/render3d-
      // props-matband.test.ts. Alter linearer 12-m-Term ist weg.
      "min(uLanternParams.y, 5.50)",
    );
    // Referenz-geteilt: LightsRig-Update erreicht das Material (gleiches Objekt).
    expect((mat as THREE.ShaderMaterial).uniforms.uLanternPos).toBe(lu.uLanternPos);
    expect((mat as THREE.ShaderMaterial).uniforms.uLanternParams).toBe(lu.uLanternParams);
    lu.uLanternPos.value.set(9, 9, 9);
    expect(((mat as THREE.ShaderMaterial).uniforms.uLanternPos.value as THREE.Vector3).x).toBe(9);
    // idempotent
    expect(applyLanternReaction(mat, lu)).toBe(false);
  });

  it("überspringt Materialien mit eigenem Laterne-Term (Terrain/Billboards) und ohne vWorld", () => {
    const lu = makeLanternUniforms();
    const withLantern = new THREE.ShaderMaterial({
      fragmentShader: "uniform vec3 uLanternPos;\nvoid main() { gl_FragColor = vec4(uLanternPos, 1.0); }",
    });
    expect(applyLanternReaction(withLantern, lu)).toBe(false);
    const noWorld = new THREE.ShaderMaterial({
      fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    });
    expect(applyLanternReaction(noWorld, lu)).toBe(false);
    const basic = new THREE.MeshBasicMaterial();
    expect(applyLanternReaction(basic, lu)).toBe(false);
  });
});

describe("render3d-player-light: Licht folgt Spieler-Pos (K2)", () => {
  it("update(px,pz,t) setzt Laterne + Glow an (px, LANTERN_HEIGHT, pz); Flackern nicht konstant", () => {
    const rig = new LightsRig(new THREE.Scene());
    rig.update(3, 4, 0);
    expect(rig.lantern.position.x).toBe(3);
    expect(rig.lantern.position.z).toBe(4);
    expect(rig.lantern.position.y).toBe(LANTERN_HEIGHT);
    expect(rig.lanternGlow.position.equals(rig.lantern.position)).toBe(true);
    expect(rig.lanternBody.position.equals(rig.lantern.position)).toBe(true);
    expect(rig.lantern.color.getHex()).toBe(0xffd77a); // C.lantern (PAL 21)

    // Flackern: Intensität/Scale zeitabhängig („keine Konstante").
    rig.update(3, 4, Math.PI / (2 * 7));
    const iA = rig.lantern.intensity;
    const sA = rig.lanternGlow.scale.x;
    rig.update(3, 4, Math.PI / 7);
    expect(rig.lantern.intensity).not.toBeCloseTo(iA, 6);
    expect(rig.lanternGlow.scale.x).not.toBeCloseTo(sA, 6);

    // Andere Position → Laterne folgt exakt (Spieler-Pos-Anschluss).
    rig.update(-11.5, 42.25, 0);
    expect(rig.lantern.position.x).toBe(-11.5);
    expect(rig.lantern.position.z).toBe(42.25);
    expect(rig.lanternGlow.position.equals(rig.lantern.position)).toBe(true);
  });

  it("Reaktions-Uniforms folgen der Laterne (geteilter Pfad für gepatchte Materialien)", () => {
    const rig = new LightsRig(new THREE.Scene());
    rig.update(5, 6, 0);
    // Interne Uniforms sind privat — über das Verhalten abprüfen: Laterne-Pos
    // wird in dieselbe Vector3-Instanz kopiert, die gepatchte Materialien
    // referenz-geteilt erhalten (Contract in applyLanternReaction getestet).
    expect(rig.lantern.position.x).toBe(5);
    expect(rig.lantern.position.z).toBe(6);
    expect(rig.lanternReactionCount).toBe(0); // keine Materialien im leeren Szenen-Graph
  });
});

// --- Folge-Karte #17791 (m11-render3d-lantern-detail): Körper-Asymmetrie ----
// (bricht den Reticle-/Konzentrik-Eindruck) + mittleres Glow-Band wärmer.
describe("render3d-lantern-detail: Körper-Detail + Glow-Wärme (#17791)", () => {
  it("Laternen-Körper: Deckel + Bügel brechen die horizontale Symmetrie", () => {
    const tex = makeLanternBodyTexture();
    const d = tex.image.data as Uint8Array;
    const at = (x: number, y: number) => (y * 16 + x) * 4;
    const ember = PAL[C.emberBrown];
    const cage = PAL[C.lantern];
    // Bügel: 2 px Haken oben-links (außerhalb des Körpers), Spiegelpixel leer
    expect(d[at(5, 1)]).toBe((ember >> 16) & 255);
    expect(d[at(5, 1) + 3]).toBe(255);
    expect(d[at(4, 2) + 3]).toBe(255);
    expect(d[at(10, 1) + 3]).toBe(0);
    expect(d[at(11, 2) + 3]).toBe(0);
    // Deckel: links-lastige Kante in cage; rechts der Mitte bleibt der Rand
    expect(d[at(4, 3)]).toBe((cage >> 16) & 255);
    expect(d[at(8, 3)]).toBe((cage >> 16) & 255);
    expect(d[at(11, 3)]).toBe((ember >> 16) & 255); // Spiegelpixel NICHT Deckel
    // Ganzkörper-Spiegelcheck: gespiegelte Textur ist NICHT identisch
    let mirrorEqual = true;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 8; x++) {
        const a = at(x, y);
        const b = at(15 - x, y);
        if (
          d[a] !== d[b] || d[a + 1] !== d[b + 1]
          || d[a + 2] !== d[b + 2] || d[a + 3] !== d[b + 3]
        ) mirrorEqual = false;
      }
    }
    expect(mirrorEqual).toBe(false);
  });

  it("Glow: mittlere Bänder um eine Warm-Stufe wärmer (R gesättigt → G −1 Stufe)", () => {
    const tex = makeLanternGlowTexture();
    const d = tex.image.data as Uint8Array;
    const S = 32;
    const c = (S - 1) / 2;
    const core = PAL[C.lantern];
    const halo = PAL[C.lanternWhite];
    const cg = (core >> 8) & 255;
    const hg = (halo >> 8) & 255;
    let seen = [0, 0, 0, 0];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4;
        const a = 1 - Math.hypot(x - c, y - c) / c;
        if (a <= 0) continue;
        const q = a * 4;
        let band = Math.min(3, Math.floor(q));
        // Muss 2 (Lane m11-render3d-scene-nacht-ton): Dither-Saum 0,65 → 0,9 —
        // Spiegel über den Export-Pin statt Hartwert (sonst Drift bei jeder
        // Saum-Änderung; vgl. tests/render3d-scene-nacht-ton.test.ts).
        if (q - band > GLOW_DITHER_SEAM && (x + y) % 2 === 0) band = Math.min(3, band + 1);
        seen[band]++;
        const t = band / 3;
        const gBase = Math.trunc(cg + (hg - cg) * t);
        // Endbänder (0, 3) unverändert; mittlere Bänder (1, 2) −1 Warm-Stufe
        const expectedG = band === 1 || band === 2 ? gBase - 8 : gBase;
        expect(d[i + 1]).toBe(expectedG);
      }
    }
    // alle 4 Bänder kommen in der Textur vor (Pin gegen Degeneration)
    expect(seen.every((n) => n > 0)).toBe(true);
  });
});

// --- #18367 (Härtung a): Material-Patch entkoppelt vom Retry-Fenster --------
describe("render3d-lantern-detail: Material-Patch nach dem Bind-Fenster (#18367)", () => {
  it("Material, das NACH dem bindAccents-Retry-Ende erscheint, wird noch gepatcht", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    // Retry-Fenster erschöpfen (40 × 30 Frames) — vorher war danach Schluss.
    for (let i = 0; i <= RETRY_MAX_ATTEMPTS * 30; i++) rig.update(0, 0, i / 60);
    expect(rig.lanternReactionCount).toBe(0);

    const mat = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
    // ≤ 1 Patch-Intervall später ist das Material gepatcht (entkoppelter Lauf).
    for (let i = 0; i <= MATERIAL_PATCH_INTERVAL_FRAMES; i++) rig.update(0, 0, 0);
    expect(rig.lanternReactionCount).toBe(1);
    expect(mat.userData.lfLanternApplied).toBe(true);
    expect(mat.uniforms.uLanternPos).toBeDefined(); // geteilte Uniforms angedockt
  });

  it("idempotent: keine Doppel-Patches über mehrere Intervalle", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    const mat = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
    for (let i = 0; i < MATERIAL_PATCH_INTERVAL_FRAMES * 3; i++) rig.update(0, 0, 0);
    expect(rig.lanternReactionCount).toBe(1); // nur EINmal gepatcht
    expect((mat as THREE.ShaderMaterial).fragmentShader.split("void main()").length - 1).toBe(1);
  });
});

// --- #18368 (Härtung b): Replace-Verifikation beim Shader-Wrap --------------
describe("render3d-lantern-detail: Replace-Verifikation (#18368)", () => {
  /** Pfologisches Fallbeispiel: erstes „void main()" steht in einem Kommentar —
   *  der naive Replace würde es umbenennen und ein 2-main-Shader hinterlassen. */
  const COMMENT_MAIN_FRAG = `
precision highp float;
varying vec3 vWorld;
uniform vec3 uFog;
// Dokumentation des Original-Entrypoints: void main() {
void main() {
  gl_FragColor = vec4(vWorld, 1.0);
}`;

  it("verifizierter Misserfolg: Patch wird gerollt, Material übersprungen, kein 2-main-Shader", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    const mat = new THREE.ShaderMaterial({
      fragmentShader: COMMENT_MAIN_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
    for (let i = 0; i <= MATERIAL_PATCH_INTERVAL_FRAMES; i++) rig.update(0, 0, 0);
    const sm = mat as THREE.ShaderMaterial;
    expect(rig.lanternReactionCount).toBe(0); // nie als gepatcht gezählt
    expect(sm.fragmentShader.includes("lfLanternOrigMain")).toBe(false); // zurückgerollt
    expect(sm.fragmentShader).toBe(COMMENT_MAIN_FRAG); // exakt das Original (2 Vorkommen im Quelltext: Kommentar + main)
    expect(sm.uniforms.uLanternPos).toBeUndefined(); // Uniforms entfernt
    expect(mat.userData.lfLanternApplied).toBeUndefined(); // Flag gelöscht
    expect(mat.userData.lfLanternRejected).toBe(true); // dauerhaft übersprungen
    // weiterer Lauf: kein erneuter Versuch (Zähler bleibt, kein Churn)
    for (let i = 0; i <= MATERIAL_PATCH_INTERVAL_FRAMES; i++) rig.update(0, 0, 0);
    expect(rig.lanternReactionCount).toBe(0);
    expect(sm.fragmentShader).toBe(COMMENT_MAIN_FRAG); // unverändert Original
    expect(sm.fragmentShader.includes("uLantern")).toBe(false);
  });

  it("Normalfall unverändert: sauberer Shader besteht die Verifikation und bleibt gepatcht", () => {
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    const mat = new THREE.ShaderMaterial({
      fragmentShader: DETAIL_LIKE_FRAG,
      uniforms: { uFog: { value: new THREE.Vector3() } },
    });
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
    for (let i = 0; i <= MATERIAL_PATCH_INTERVAL_FRAMES; i++) rig.update(0, 0, 0);
    const sm = mat as THREE.ShaderMaterial;
    expect(rig.lanternReactionCount).toBe(1);
    expect(sm.fragmentShader.includes("void lfLanternOrigMain()")).toBe(true);
    expect(sm.fragmentShader.split("void main()").length - 1).toBe(1);
    expect(sm.uniforms.uLanternPos).toBeDefined();
    expect(mat.userData.lfLanternRejected).toBeUndefined();
  });
});
