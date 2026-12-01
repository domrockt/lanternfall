/**
 * tests/render3d-pilzglow-kappe-dampf.test.ts — Lane m11-render3d-pilzglow-kappe-dampf (K3).
 *
 * Vertrag der K2-Aenderung in src/render3d/lights.ts (die „pale Riesenkappe"
 * war der Pilz-Glow-Sprite + die additive Bodenscheibe, Vorlane
 * m11-render3d-rim-kosmetik-kappe, Commit 943ad8edc):
 *
 *  (a) NAHBAND-DAEMPFUNG als reine Funktion: pilzNearDampAt(dist) faellt im
 *      Nahband (0..PILZ_NEAR_BAND_M) smoothstep auf PILZ_NEAR_DAMP_MIN und ist
 *      ab Bandende exakt 1 (Glow-Groesse × f, Scheiben-Opacity × f in
 *      updatePilzGlows) — monoton, deterministisch, ohne Zustand.
 *  (b) BODENLICHT BLEIBT: ausserhalb des Nahbands wird NICHTS gedaempft
 *      (f ≡ 1 ⇒ Laternenkreis-/Fernboden unveraendert), die Laternen-/Mond-
 *      Konstanten und die 3 Pilz-Punktlichter sind unangetastet. Die konkrete
 *      Luma-Messung (fixes Bodenrechteck +0,2 % gegen K1) steht im Probe-JSON
 *      und in der Lane-Doku K4 — kein Literal im Test.
 *  (c) DETERMINISMUS: zwei Laeufe der reinen Funktionen und zwei
 *      Rig-Updates mit gleichem Eingang liefern identische Werte.
 *
 * Zusaetzlich gepinnt (Regressionsschutz des Fixes): der Glow-Falloff ist
 * stetig/monoton (keine Band-Stufen mehr), die Textur-Mitte traegt weiter den
 * Deckkraft-Knopf (Fremd-Pin tests/render3d-fernglint-basis.test.ts), und die
 * Scheibe nutzt die eigene, weiche Rampe.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  LANTERN_HEIGHT,
  LANTERN_RADIUS,
  LightsRig,
  MOON_SHADOW_TAKT,
  PILZ_BASE_OPACITY,
  PILZ_GLOW_OPACITY,
  PILZ_LIGHT_COUNT,
  PILZ_LIGHT_INTENSITY,
  PILZ_LIGHT_RADIUS,
  PILZ_GLOW_TEX_SIZE,
  PILZ_NEAR_BAND_M,
  PILZ_NEAR_DAMP_MIN,
  PILZ_LIGHT_COLOR,
  makePilzBaseTexture,
  makePilzGlowTexture,
  pilzBaseScaleAt,
  pilzGlowScaleAt,
  pilzNearDampAt,
} from "../src/render3d/lights";

function pilzMeshAt(positions: Array<[number, number, number]>): THREE.InstancedMesh {
  const mat = new THREE.MeshToonMaterial();
  mat.emissive = new THREE.Color(PILZ_LIGHT_COLOR);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.35, 0.2), mat, positions.length);
  const m = new THREE.Matrix4();
  positions.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); mesh.setMatrixAt(i, m); });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** Rig mit zwei Pilz-Clustern: einer NAH am Spieler (2 m), einer FERN (12 m). */
function rigWithNearAndFar(): LightsRig {
  const scene = new THREE.Scene();
  const rig = new LightsRig(scene);
  scene.add(pilzMeshAt([[0.2, 0.2, 2], [12, 0.2, 0]]));
  for (let i = 0; i < 32; i++) rig.update(0, 0, 1.0); // Bindungs-Raster 30 Frames
  return rig;
}

describe("K3 (a) Nahband-Daempfung als reine Funktion", () => {
  it("Floor am Cluster, exakt 1 ab Bandende, monoton, stetig", () => {
    expect(pilzNearDampAt(0)).toBeCloseTo(PILZ_NEAR_DAMP_MIN, 6);
    expect(pilzNearDampAt(-5)).toBeCloseTo(PILZ_NEAR_DAMP_MIN, 6); // negativ = 0
    expect(pilzNearDampAt(PILZ_NEAR_BAND_M)).toBe(1);
    expect(pilzNearDampAt(PILZ_NEAR_BAND_M + 40)).toBe(1); // kein Abdunkeln fern
    expect(PILZ_NEAR_DAMP_MIN).toBeGreaterThan(0.4); // Nahband darf nicht ausblenden
    expect(PILZ_NEAR_DAMP_MIN).toBeLessThan(1);
    let prev = -1;
    for (let d = 0; d <= PILZ_NEAR_BAND_M + 2; d += 0.05) {
      const v = pilzNearDampAt(d);
      expect(v).toBeGreaterThanOrEqual(PILZ_NEAR_DAMP_MIN);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12); // monoton steigend
      prev = v;
    }
    // Stetig: kein Sprung am Bandende (links < 1, rechts = 1, Delta klein).
    expect(1 - pilzNearDampAt(PILZ_NEAR_BAND_M - 0.01)).toBeLessThan(1e-4);
    // Smoothstep-Mitte = Mittelwert der Endpunkte.
    expect(pilzNearDampAt(PILZ_NEAR_BAND_M / 2)).toBeCloseTo((PILZ_NEAR_DAMP_MIN + 1) / 2, 6);
  });

  it("Wirkung im Rig: Glow-Groesse × f, Scheiben-Opacity × f — fern unveraendert", () => {
    const rig = rigWithNearAndFar();
    expect(rig.pilzClusterCount).toBe(2);
    const nearDist = Math.hypot(0.2, 2);
    const farDist = 12;
    const near = { glow: rig.pilzGlows[0], base: rig.pilzBases[0] };
    const far = { glow: rig.pilzGlows[1], base: rig.pilzBases[1] };
    expect(near.glow.scale.x).toBeCloseTo(pilzGlowScaleAt(nearDist) * pilzNearDampAt(nearDist), 5);
    expect(far.glow.scale.x).toBeCloseTo(pilzGlowScaleAt(farDist), 5);
    expect((near.base.material as THREE.MeshBasicMaterial).opacity)
      .toBeCloseTo(PILZ_BASE_OPACITY * pilzNearDampAt(nearDist), 6);
    expect((far.base.material as THREE.MeshBasicMaterial).opacity)
      .toBeCloseTo(PILZ_BASE_OPACITY, 6); // Fernband: volles Bodenlicht
    // Die Scheiben-Groesse ist NICHT gedaempft (Bodenflaeche bleibt).
    expect(near.base.scale.x).toBeCloseTo(pilzBaseScaleAt(nearDist), 5);
    // Nahband ist wirklich kleiner/transparenter als ohne Daempfung.
    expect(near.glow.scale.x).toBeLessThan(pilzGlowScaleAt(nearDist));
    expect((near.base.material as THREE.MeshBasicMaterial).opacity).toBeLessThan(PILZ_BASE_OPACITY);
  });
});

describe("K3 (b) Bodenlicht im Laternenkreis bleibt", () => {
  it("Laternen-/Mond-Konstanten unangetastet (kein globales Abdunkeln)", () => {
    expect(LANTERN_RADIUS).toBe(12);
    expect(LANTERN_HEIGHT).toBe(1.7);
    expect(MOON_SHADOW_TAKT).toBe(2);
  });

  it("Bodenlicht: Vertrag — im Laternenkreis/ausserhalb des Nahbands gilt f = 1", () => {
    // Die LUMA-Messung (fixes Bodenrechteck 160x120 @ (40,400), fern der
    // Pilz-Quelle: 92,27 -> 92,45 = +0,2 % gegen K1) steht im Probe-JSON
    // ~/games/.evidence/m11-render3d-pilzglow-kappe-dampf/…-{vorher,nachher}.json
    // und in der Lane-Doku K4; ein Unit-Test kann sie ohne Browser nicht
    // fuehren und soll sie deshalb auch nicht als Literal behaupten.
    // Vertrag, der sie traegt: ausserhalb des Nahbands wird nichts gedaempft …
    for (let d = PILZ_NEAR_BAND_M; d <= 60; d += 0.5) expect(pilzNearDampAt(d)).toBe(1);
    expect(pilzNearDampAt(LANTERN_RADIUS)).toBe(1); // Laternenkreis liegt im unveraenderten Band
    // … und die Bodenlichter selbst (3 echte Punktlichter) sind unveraendert.
    expect(PILZ_LIGHT_COUNT).toBe(3);
    expect(PILZ_LIGHT_RADIUS).toBe(4);
    expect(PILZ_LIGHT_INTENSITY).toBe(1.5);
  });
});

describe("K3 (c) Determinismus", () => {
  it("reine Funktionen: Reihenfolge/Historie aendert das Ergebnis nicht", () => {
    // Kein Selbstvergleich: erst alle Werte ziehen, dann in umgekehrter
    // Reihenfolge erneut — identische Zuordnung dist -> Faktor.
    const ds = Array.from({ length: 41 }, (_, i) => i * 0.5);
    const fwd = ds.map((d) => pilzNearDampAt(d) * pilzGlowScaleAt(d));
    const rev = [...ds].reverse().map((d) => pilzNearDampAt(d) * pilzGlowScaleAt(d)).reverse();
    expect(rev).toEqual(fwd);
  });

  it("Rig: 5 weitere Updates mit gleichem Eingang aendern nichts (keine Akkumulation)", () => {
    const snap = (rig: LightsRig) => rig.pilzGlows.map((g, i) => [
      g.position.toArray(), g.scale.toArray(), g.visible,
      (rig.pilzBases[i].material as THREE.MeshBasicMaterial).opacity,
    ]);
    const rig = rigWithNearAndFar();
    const a = snap(rig);
    for (let i = 0; i < 5; i++) rig.update(0, 0, 1.0);
    expect(snap(rig)).toEqual(a); // gleicher Rig, gleicher Eingang
    expect(snap(rigWithNearAndFar())).toEqual(a); // frisches Rig, gleiches Ergebnis
  });
});

describe("K3 Regressionsschutz: weicher Falloff + weiche Scheibe", () => {
  it("Glow-Textur: stetig fallendes Alpha (keine Band-Stufen), Mitte = Deckkraft-Knopf", () => {
    const tex = makePilzGlowTexture();
    const data = tex.image.data as Uint8Array;
    const S = 32;
    const row = S >> 1;
    expect(data[(row * S + (S >> 1)) * 4 + 3]).toBe(Math.round(PILZ_GLOW_OPACITY * 255));
    expect(data[0 * S + 0 + 3]).toBe(0); // Rand-Ecke: kein Quadrat-Blob
    // Monoton fallend nach aussen — und KEINE Band-Signatur mehr: das alte
    // Profil hatte 4 konstante Alpha-Plateaus, das neue >= 6 verschiedene Werte
    // und nirgends ein Plateau >= 4 Texel.
    const alphas: number[] = [];
    for (let x = S >> 1; x < S; x++) alphas.push(data[(row * S + x) * 4 + 3]);
    for (let i = 1; i < alphas.length; i++) expect(alphas[i]).toBeLessThanOrEqual(alphas[i - 1]);
    expect(new Set(alphas).size).toBeGreaterThanOrEqual(6); // alt: 4 Baender
    let run = 1;
    for (let i = 1; i < alphas.length; i++) {
      run = alphas[i] === alphas[i - 1] ? run + 1 : 1;
      if (alphas[i] !== 0) expect(run).toBeLessThan(4); // 0 am Rand ist erlaubt
    }
    expect(alphas[alphas.length - 1]).toBe(0); // Rand laeuft weich auf 0 aus
  });

  it("Gerenderte Glow-Textur: 96 Texel (3 m x 32 Texel/m, AD-K4-Hebel) statt 32", () => {
    // AD-Abnahme Runde 1: 32 Texel ueber 3,0 m = 9,4 cm/Texel gegen 3,1 cm
    // Szenenraster -> Rechteck-Kern mit 6-px-Treppen bei 2560. Darum 3 m x 32/m.
    expect(PILZ_GLOW_TEX_SIZE).toBe(96);
    const rig = rigWithNearAndFar();
    const map = (rig.pilzGlows[0].material as THREE.SpriteMaterial).map as THREE.DataTexture;
    expect(map.image.width).toBe(PILZ_GLOW_TEX_SIZE);
    const data = map.image.data as Uint8Array;
    const S = PILZ_GLOW_TEX_SIZE;
    const c = (S - 1) / 2;
    const at = (x: number, y: number) => data[(y * S + x) * 4 + 3];
    expect(at(Math.round(c), Math.round(c))).toBe(Math.round(PILZ_GLOW_OPACITY * 255));
    expect(at(0, 0)).toBe(0);
    // monoton fallend vom Zentrum nach aussen (kein Band-Plateau ausser Kern)
    let prev = 256;
    for (let x = Math.round(c); x < S; x++) {
      const a = at(x, Math.round(c));
      expect(a).toBeLessThanOrEqual(prev);
      prev = a;
    }
    expect(prev).toBe(0);
  });

  it("Boden-Scheibe: eigene weiche Rampe (Peak 1, Rand 0), lineare Filterung", () => {
    const tex = makePilzBaseTexture();
    const data = tex.image.data as Uint8Array;
    const S = 32;
    // Mittel-Texel liegt bei d = 0,0456 -> (1-d)^1,5 = 0,932 -> 238; Peak 255
    // erst am exakten Zentrum (d = 0). Plateau-frei, monoton.
    expect(data[((S >> 1) * S + (S >> 1)) * 4 + 3]).toBeGreaterThanOrEqual(230);
    expect(data[3]).toBe(0);
    expect(tex.magFilter).toBe(THREE.LinearFilter);
    expect(tex.minFilter).toBe(THREE.LinearFilter);
    // Farbe = SSOT-Teal (keine Kopie).
    expect([data[0], data[1], data[2]]).toEqual([
      (PILZ_LIGHT_COLOR >> 16) & 255, (PILZ_LIGHT_COLOR >> 8) & 255, PILZ_LIGHT_COLOR & 255,
    ]);
  });
});
