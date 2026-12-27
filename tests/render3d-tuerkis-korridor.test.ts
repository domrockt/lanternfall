/**
 * Lane m11-render3d-tuerkis-korridor — Tests.
 *
 * Ziel: türkis-Anteil der Nacht-Szene in den Korridor 3–12 % (ZIELBILD 8,39 %;
 * gepinnte Mess-Definition der tuerkis-Lane: HSV-Hue 165–200°, sat ≥ 0.25,
 * val ≥ 50). Hebel: K1 Pilzlicht-Emissive türkis (props.ts/propsGltf.ts),
 * K2 Irrlicht-Punktlichter (lights.ts), K3 Nachmessen (Probe).
 *
 * Messung: scripts/m11-tuerkis-korridor-probe.mjs (eingefroren nach K1-Baseline,
 * ground 4,04 % — Beleg (interner Beleg)).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  WISP_VIEW_CENTER_X,
  WISP_VIEW_CENTER_Z,
  makeWisps,
  wispGlow,
  wispNightK,
} from "../src/render3d/details";
import {
  WISP_GLSL,
  WISP_LIGHT_COLOR,
  WISP_LIGHT_COUNT,
  WISP_LIGHT_FRAME_COUNT,
  WISP_LIGHT_INTENSITY,
  WISP_LIGHT_PLAYER_COUNT,
  WISP_LIGHT_RADIUS,
  WISP_LIGHT_SELECT_RADIUS,
  LightsRig,
} from "../src/render3d/lights";
import {
  PROP_PILZ_EMISSIVE,
  PROP_PILZ_EMISSIVE_INTENSITY,
  PROP_ZIEL_PILZ_HUT,
  zielEmissive,
  zielEmissiveIntensity,
  zielMaterialColor,
} from "../src/render3d/props";
import { VORRAT_PC } from "../src/render3d/licht/vorrat";

function hsv(hex: number): { h: number; s: number; v: number } {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 0) {
    h = mx === r ? (((g - b) / d) * 60 + 360) % 360 : mx === g ? ((b - r) / d) * 60 + 120 : ((r - g) / d) * 60 + 240;
  }
  return { h, s: mx === 0 ? 0 : d / mx, v: mx * 255 };
}

describe("K1 — Pilzlicht-Emissive türkis (props.ts)", () => {
  it("PROP_PILZ_EMISSIVE liegt im gepinnten türkis-Farbraum (Hue 165–200°, sat ≥ 0.25, val ≥ 50)", () => {
    const { h, s, v } = hsv(PROP_PILZ_EMISSIVE);
    expect(h).toBeGreaterThanOrEqual(165);
    expect(h).toBeLessThanOrEqual(200);
    expect(s).toBeGreaterThanOrEqual(0.25);
    expect(v).toBeGreaterThanOrEqual(50);
  });

  it("Emissive = flache wispTint-AN-Familie (Hue 171–173°, G voll — kein Produkt mit warmem Glow-RGB)", () => {
    expect(PROP_PILZ_EMISSIVE).toBe(0x59ffe6);
    const { h } = hsv(PROP_PILZ_EMISSIVE);
    expect(h).toBeGreaterThanOrEqual(170);
    expect(h).toBeLessThanOrEqual(173);
    expect((PROP_PILZ_EMISSIVE >> 8) & 255).toBe(255); // AN-Stufe: G voll (wispTint ON)
  });

  it("Intensität 0,9: Flächen-Hebel Richtung ZIELBILD-Glow, unter dem verworfenen 1,2 (Kleckseffekt-FAIL der requisiten-farben-Lane)", () => {
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBe(0.9);
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBeLessThan(1.2);
  });

  it("NUR Farbwerte/Intensität: Hut-Multiplikator und Call-Sites unverändert (keine Geometrie-/GLB-/Rezept-Änderung)", () => {
    expect(PROP_ZIEL_PILZ_HUT).toBe(0x62d6cc); // requisiten-farben-Lane-Stand unverändert
    expect(zielMaterialColor("pilz", true)).toBe(PROP_ZIEL_PILZ_HUT);
    expect(zielEmissive("pilz")).toBe(PROP_PILZ_EMISSIVE);
    expect(zielEmissive("stein")).toBe(0x000000);
    expect(zielEmissive("holz")).toBe(0x000000);
    expect(zielEmissiveIntensity("pilz")).toBe(PROP_PILZ_EMISSIVE_INTENSITY);
    expect(zielEmissiveIntensity("stein")).toBe(1);
  });
});

// --- K2 — Irrlicht als Punktlichter (lights.ts) ------------------------------

/** Detail-Shader-Ersatz (wie im glow-punktlicht-Test): braucht vWorld + main. */
const WORLD_LIKE_FRAG = /* glsl */ `
varying vec3 vWorld;
void main() {
  gl_FragColor = vec4(vWorld, 1.0);
}`;

function rig(): LightsRig {
  return new LightsRig(new THREE.Scene());
}

describe("K2 — Irrlicht-Punktlichter (lights.ts, Muster selectFireflyLights)", () => {
  it("Deckel: 4 Lichter (2 Spieler + 2 Frame), Reichweite klein gegen die Laterne (15), türkis flache Lichtfarbe", () => {
    expect(WISP_LIGHT_COUNT).toBe(4);
    expect(WISP_LIGHT_PLAYER_COUNT).toBe(2);
    expect(WISP_LIGHT_FRAME_COUNT).toBe(2);
    expect(WISP_LIGHT_PLAYER_COUNT + WISP_LIGHT_FRAME_COUNT).toBe(WISP_LIGHT_COUNT);
    expect(WISP_LIGHT_RADIUS).toBeLessThan(15);
    expect(WISP_LIGHT_RADIUS).toBe(3.5); // Korrektur 1: 7 überschossen den Korridor (24,0 %) — Fläche ∝ r²
    expect(WISP_LIGHT_SELECT_RADIUS).toBe(16); // wie FIREFLY_LIGHT_SELECT_RADIUS
    const { h, s, v } = hsv(WISP_LIGHT_COLOR);
    expect(h).toBeGreaterThanOrEqual(165); // gepinnter türkis-Farbraum
    expect(h).toBeLessThanOrEqual(200);
    expect(s).toBeGreaterThanOrEqual(0.25);
    expect(v).toBeGreaterThanOrEqual(50);
    expect(WISP_LIGHT_INTENSITY).toBeGreaterThan(0);
  });

  it("WISP_GLSL: genau ein main, Aufruf des umbenannten Einstiegs, flacher türkis Tint (keine Warm-Mischung)", () => {
    expect(WISP_GLSL.split("void main()").length - 1).toBe(1);
    expect(WISP_GLSL).toContain("lfWispOrigMain();");
    expect(WISP_GLSL).toContain("uWispRadius");
    expect(WISP_GLSL).toContain("uniform vec4 uWispLights[4]");
    // Produkt-Falle: Tint flach türkis (0.35, 1.00, 0.90), kein warmes Glow-RGB
    expect(WISP_GLSL).toContain("vec3(0.35, 1.00, 0.90)");
    expect(WISP_GLSL).not.toContain("1.15, 0.95, 0.72"); // Firefly-Warm-Tint
    // Korrektur 1 (K3-Gate): halbe Stärke statt Flutlicht
    expect(WISP_GLSL).toContain("1.0 + 0.40 * lfWf");
    expect(WISP_GLSL).toContain("* lfWf * 0.06");
  });

  it("K335: Wisp-Quellen im festen Vorrat (PC 10 sichtbar), vor dem ersten update aus", () => {
    const scene = new THREE.Scene();
    const r = new LightsRig(scene);
    const lights: THREE.PointLight[] = [];
    scene.traverse((o) => { if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight); });
    expect(lights).toHaveLength(VORRAT_PC);
    for (const l of lights) expect(l.visible).toBe(true);
    expect(r.wispLightInfo.every((i) => i.intensity === 0)).toBe(true);
    expect(r.wispActiveCount).toBe(0);
  });

  it("Rig-Update: Spieler-Picks im Auswahl-Radius, Intensität = WISP_LIGHT_INTENSITY · wispGlow · wispNightK, deterministisch", () => {
    const wisps = makeWisps();
    const r = rig();
    const px = wisps[0].x; // an einer echten Irrlicht-Basis starten
    const pz = wisps[0].y;
    r.update(px, pz, 7.25); // Nacht: wispNightK = 1
    expect(wispNightK(7.25)).toBe(1);
    expect(r.wispActiveCount).toBeGreaterThan(0);
    expect(r.wispActiveCount).toBeLessThanOrEqual(WISP_LIGHT_COUNT);
    const infos = r.wispLightInfo;
    expect(infos.length).toBe(WISP_LIGHT_COUNT);
    // mindestens ein Spieler-nahes Licht (Basis 0 ist nächstliegend)
    const nearest = Math.min(...infos.map((i) => Math.hypot(i.x - px, i.z - pz)));
    expect(nearest).toBeLessThanOrEqual(WISP_LIGHT_SELECT_RADIUS + 1e-6);
    for (let i = 0; i < r.wispActiveCount; i++) {
      const info = infos[i];
      expect(info.y).toBeGreaterThanOrEqual(0.02); // über Grund/Wasserlinie
      // Intensität in (0, WISP_LIGHT_INTENSITY]: Puls · Nacht-Tor
      expect(info.intensity).toBeGreaterThan(0);
      expect(info.intensity).toBeLessThanOrEqual(WISP_LIGHT_INTENSITY + 1e-9);
    }
    // Determinismus: gleiches (px, pz, t) ⇒ bitgleiche Uniforms
    const a = JSON.stringify(r.wispLightInfo);
    r.update(px, pz, 7.25);
    expect(JSON.stringify(r.wispLightInfo)).toBe(a);
    // andere Zeit ⇒ anderer Puls (keine Konstante)
    r.update(px, pz, 7.25 + 0.5);
    expect(JSON.stringify(r.wispLightInfo)).not.toBe(a);
  });

  it("Frame-Picks: 2 Lichter frame-nah am ground-Referenz-Frame (WISP_VIEW_CENTER), Doppel-Belegung vermieden", () => {
    const r = rig();
    // Spieler weit weg von allen Basen UND vom View-Center: nur die 2 Frame-Lichter aktiv.
    r.update(400, 400, 7.25);
    const infos = r.wispLightInfo;
    expect(r.wispActiveCount).toBe(WISP_LIGHT_FRAME_COUNT);
    for (let i = 0; i < WISP_LIGHT_FRAME_COUNT; i++) {
      const d = Math.hypot(infos[i].x - WISP_VIEW_CENTER_X, infos[i].z - WISP_VIEW_CENTER_Z);
      expect(d).toBeLessThanOrEqual(WISP_LIGHT_SELECT_RADIUS + 1e-6);
    }
    for (let i = WISP_LIGHT_FRAME_COUNT; i < WISP_LIGHT_COUNT; i++) {
      expect(infos[i].intensity).toBe(0);
    }
    // Doppel-Belegung: keine zwei Lichter auf derselben Basis (Positionen ~ Drift ⇒ Abstand > 0)
    if (r.wispActiveCount >= 2) {
      const d01 = Math.hypot(infos[0].x - infos[1].x, infos[0].z - infos[1].z);
      expect(d01).toBeGreaterThan(0);
    }
  });

  it("Nacht-Tor: zur Dämmerung (wispNightK → 0) sind ALLE Irrlicht-Lichter aus (Spiegel der WISP-Punkte)", () => {
    const r = rig();
    r.update(WISP_VIEW_CENTER_X, WISP_VIEW_CENTER_Z, 1800); // ROUND_SECONDS: Tag-Anfang
    expect(wispNightK(1800)).toBe(0);
    expect(r.wispActiveCount).toBe(0);
    expect(r.wispLightInfo.every((i) => i.intensity === 0)).toBe(true);
  });

  it("patchWispReaction: dockt an vWorld-Shader, komponiert nach dem Firefly-Wrap, idempotent, Rollback bei Mut", () => {
    const r = rig();
    const patch = (m: THREE.Material) => (r as unknown as { patchWispReaction: (m: THREE.Material) => boolean }).patchWispReaction(m);
    const mat = new THREE.ShaderMaterial({ fragmentShader: WORLD_LIKE_FRAG });
    expect(patch(mat)).toBe(true);
    const src = mat.fragmentShader;
    expect(src.split("void main()").length - 1).toBe(1);
    expect(src).toContain("void lfWispOrigMain()");
    expect(src).toContain("lfWispOrigMain();");
    expect((mat as THREE.ShaderMaterial).uniforms.uWispLights).toBeDefined();
    expect((mat as THREE.ShaderMaterial).uniforms.uWispRadius).toBeDefined();
    expect(patch(mat)).toBe(false); // idempotent
    // ohne vWorld: übersprungen
    const noVWorld = new THREE.ShaderMaterial({ fragmentShader: "void main() { gl_FragColor = vec4(1.0); }" });
    expect(patch(noVWorld)).toBe(false);
    // Mut (zwei mains) → dauerhaft übersprungen, Uniforms weg
    const bad = new THREE.ShaderMaterial({
      fragmentShader: WORLD_LIKE_FRAG + "\nvoid main() { gl_FragColor = vec4(0.0); }",
    });
    expect(patch(bad)).toBe(false);
    expect(bad.userData.lfWispRejected).toBe(true);
    expect((bad as THREE.ShaderMaterial).uniforms.uWispLights).toBeUndefined();
  });
});
