/**
 * Gemeinsame Material-Helfer für den HD-2D-Spike.
 *
 * Toon-Lambert mit 3 Stufen (Leitfaden §6.2): MeshToonMaterial (three 0.187:
 * gradientMap nur dort) + gradientMap mit 3 Stufen und NearestFilter —
 * kein PBR, keine Glanzlichter außer Emissive.
 *
 * Lane m11-render3d-player-light (K3): Laterne-Reaktion für Welt-Shader-
 * Materialien, die KEINE eigene Laterne haben (Boden-DetailGras/Kiesel/Laub —
 * deren Shader kennt nur Fog/Mist). `applyLanternReaction` wrapped das
 * Fragment-Shader-main EINMALIG (idempotent, Flag in material.userData) und
 * multipliziert die Ausgabe mit einem warmen Falloff-Term um uLanternPos —
 * hell/warm im Licht-Radius, 0 außerhalb, kein Fullbright (Deckel 1 + gain).
 * Terrain/Wasser/Billboards haben eigene Laterne-Terme und werden übersprungen.
 */
import * as THREE from "three";

let gradient: THREE.DataTexture | null = null;

/** 3-stufige Toon-Rampe (Schatten / Basis / Licht), NearestFilter.
 *  RGBA mit replizierten Kanälen — RedFormat würde .gb=0 liefern (rot-only Licht).
 *  Lane m11-render3d-lighting-mood K3: an das dunklere Moor-Licht-Rig angeglichen —
 *  Schatten-Stufe 90→70, Basis 160→145 (Requisiten sinken in die Nacht-Stimmung),
 *  Licht-Stufe bleibt 255 (Near-White-Tor, art-director-Kriterium §6.4). */
export function toonGradientMap(): THREE.DataTexture {
  if (gradient) return gradient;
  const steps = [70, 145, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => {
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  });
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  gradient = tex;
  return tex;
}

// --- Laterne-Reaktion (Lane m11-render3d-player-light, K3) ------------------

/** Geteilte Laterne-Uniforms (K3): von LightsRig befüllt (Referenz-geteilt —
 *  ein update() erreicht ALLE gepatchten Materialien, 0 Allokationen im Frame). */
export interface LanternUniforms {
  /** Welt-Position der Laterne (Spieler). */
  uLanternPos: { value: THREE.Vector3 };
  /** x = Gain (Flacker-folgend), y = Radius (m). */
  uLanternParams: { value: THREE.Vector2 };
}

/** Rein/testbar: Falloff-Term der Laterne-Reaktion — `(1 + lant) · warm`,
 *  lant = gain · max(0, 1 − d/radius) (0 am/über dem Radius → außerhalb des
 *  Licht-Radius bleibt das Material UNVERÄNDERT, „keine Konstante wenn Quelle
 *  fehlt"). gain 0 → identisch 1·neutral (Test K4 pinnt beides). */
export function lanternReaction(
  dist: number,
  gain: number,
  radius: number,
): { lant: number; brighten: number; warm: number } {
  const lant = gain * Math.max(0, 1 - dist / radius);
  return {
    lant,
    brighten: 1 + lant, // nie > 1 + gain → kein Fullbright
    warm: Math.min(1, lant * 1.4), // Mischfaktor kalt→warm (wie Terrain/Billboards)
  };
}

const LANTERN_GLSL = `
uniform vec3 uLanternPos;
uniform vec2 uLanternParams; // x gain, y radius
void main() {
  lfLanternOrigMain();
  float lfD = length(vWorld - uLanternPos);
  float lfL = uLanternParams.x * max(0.0, 1.0 - lfD / uLanternParams.y);
  // Warm-Tint identisch zu Terrain (worldfield.ts) / Billboards (art-director-
  // abgenommen): kühle Nacht-Basis → warme Laterne im Radius.
  vec3 lfWarm = mix(vec3(0.85, 0.95, 1.1), vec3(1.2, 1.05, 0.8), clamp(lfL * 1.4, 0.0, 1.0));
  gl_FragColor.rgb *= (1.0 + lfL) * lfWarm;
}`;

/**
 * Patcht ein ShaderMaterial EINMALIG mit dem Laterne-Falloff-Term (K3).
 * Voraussetzungen: eigener `void main()`, `varying vec3 vWorld`, und KEIN
 * eigener Laterne-Term (Quelle enthält kein uLantern — Terrain/Wasser/Billboards
 * überspringen sich selbst). Uniform-Objekte werden REFERENZ-GETEILT übernommen.
 * Rückgabe true = gepatcht (false = ungeeignet oder schon gepatcht).
 */
export function applyLanternReaction(
  mat: THREE.Material,
  lu: LanternUniforms,
): boolean {
  const sm = mat as THREE.ShaderMaterial;
  if (!sm.isShaderMaterial || !sm.fragmentShader) return false;
  const src = sm.fragmentShader;
  if (mat.userData.lfLanternApplied) return false; // idempotent
  if (src.includes("uLantern")) return false; // eigener Laterne-Term (Terrain/Billboards)
  if (!src.includes("varying vec3 vWorld")) return false; // braucht Welt-Position
  if (!src.includes("void main()")) return false;
  mat.userData.lfLanternApplied = true;
  sm.uniforms.uLanternPos = lu.uLanternPos;
  sm.uniforms.uLanternParams = lu.uLanternParams;
  sm.fragmentShader = src.replace("void main()", "void lfLanternOrigMain()") + LANTERN_GLSL;
  sm.needsUpdate = true;
  return true;
}
