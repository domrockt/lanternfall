/**
 * K406-neu: geteilte Laternen-Schatten-Uniforms fuer den Tablet-Boden.
 * Die Laterne wirft EINE 512er-Schattenkarte (Spot von oben, Layer 2).
 * PC-Boden empfaengt sie ueber das Standard-Licht-Sampling; der Tablet-Boden
 * ist ein eigener Shader und liest dieselbe Karte ueber diese Uniforms.
 */
import * as THREE from "three";

export const LANTERN_SHADOW = {
  uLanternShadowMap: { value: null as THREE.Texture | null },
  uLanternShadowMatrix: { value: new THREE.Matrix4() },
  uLanternShadowOn: { value: 0 },
  /** Wie stark die Schattenkarte den Laternenanteil des Tablet-Bodens daempft. */
  uLanternShadowStrength: { value: 0.62 },
  uLanternShadowTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
};
