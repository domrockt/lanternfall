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

// --- Toon-Lichtbaender (Lane m11-look-toon-lichtbaender, Hebel 2) -----------

/**
 * Toon-Lichtbänder — 1:1 der Hebel 2 der Lookdev-Leiter
 * (`(interner Beleg)` LIGHT_GLSL `lightAt`/`band3`, Stufe 2).
 *
 * Warum: die 15-m-Scheibe kam aus dem Laternen-PointLight auf den
 * MeshToonMaterial-Kacheln (K0: warm_pct 16,9 %, mit Post +11,4 pp). Der
 * Lookdev-Lichtpool ist stattdessen ein PRODUKT aus Abstand und NdotL, das
 * danach in 3 harte Stufen quantisiert wird → drei konzentrische Ringe, die
 * vom Relief gebrochen werden. Boden und Props teilen sich diese Uniforms.
 */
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
 *  lant = gain · max(0, 1 − (d/radius)²) (quadratischer Ease-out wie der
 *  Boden-Kreis, worldfield.ts `1−(rho/R)²`; 0 am/über dem Radius → außerhalb
 *  des Licht-Radius bleibt das Material UNVERÄNDERT, „keine Konstante wenn
 *  Quelle fehlt"). gain 0 → identisch 1·neutral (Test K4 pinnt beides).
 *  Lane m11-render3d-props-matband K2: ABFALL jetzt quadratisch (Zielbild F6:
 *  „quadratischer Abfall“) — der RADIUS-Schnitt aufs Zielband passiert
 *  darüber (propLanternReaction / LANTERN_GLSL), diese Funktion bleibt der
 *  ungeklemmte Spiegel. */
export function lanternReaction(
  dist: number,
  gain: number,
  radius: number,
): { lant: number; brighten: number; warm: number } {
  const x = Math.min(1, Math.max(0, dist / radius));
  const lant = gain * (1 - x * x);
  return {
    lant,
    brighten: 1 + lant, // nie > 1 + gain → kein Fullbright
    warm: Math.min(1, lant * 1.4), // Mischfaktor kalt→warm (wie Terrain/Billboards)
  };
}

/** Zielband der Prop-/Detail-Material-Reaktion (Lane m11-render3d-props-matband
 *  K2): Zielbild F6 — die Licht-Reaktion lebt im Laternenkreis (~5–6 m,
 *  quadratischer Abfall), NICHT flächig im 12-m-Radius (LANTERN_RADIUS,
 *  lights.ts — fremd gepinnt, unangetastet). Der Schnitt passiert IM Patch:
 *  effektiver Radius = min(uLanternParams.y, diese Konstante) — siehe
 *  LANTERN_GLSL. Mond-/Ambient-Anteile werden nicht berührt. */
export const PROP_LANTERN_REACTION_RADIUS_M = 5.5;

/** Geklemmter Spiegel des GLSL-Terms (Test pinnt Konstante + Abfall):
 *  lanternReaction mit dem EFFKTIVEN Radius min(uniform, Zielband). */
export function propLanternReaction(
  dist: number,
  gain: number,
  uniformRadius: number = 12, // LANTERN_RADIUS (lights.ts) — nur der Default
) {
  return lanternReaction(dist, gain, Math.min(uniformRadius, PROP_LANTERN_REACTION_RADIUS_M));
}

export const LANTERN_GLSL = `
uniform vec3 uLanternPos;
uniform vec2 uLanternParams; // x gain, y radius
void main() {
  lfLanternOrigMain();
  float lfD = length(vWorld - uLanternPos);
  // Lane m11-render3d-props-matband K2: Reaktion effektiv im Laternenkreis
  // (~5,5 m, quadratischer Ease-out 1-(d/r)^2 wie Boden-Kreis worldfield.ts),
  // statt flach im 12-m-Uniform-Radius (Zielbild F6). Mond/Ambient: unberührt.
  float lfR = min(uLanternParams.y, ${PROP_LANTERN_REACTION_RADIUS_M.toFixed(2)});
  float lfL = uLanternParams.x * max(0.0, 1.0 - (lfD / lfR) * (lfD / lfR));
  // Warm-Tint identisch zu Terrain (worldfield.ts) / Billboards (art-director-
  // abgenommen): kühle Nacht-Basis → warme Laterne im Radius.
  vec3 lfWarm = mix(vec3(0.85, 0.95, 1.1), vec3(1.2, 1.05, 0.8), clamp(lfL * 1.4, 0.0, 1.0));
  gl_FragColor.rgb *= (1.0 + lfL) * lfWarm;
}`;

/** Rename-Target des Wraps (echter Entry wird daraus, LANTERN_GLSL ruft ihn). */
const LF_ORIG_MAIN = "void lfLanternOrigMain()";

/**
 * Rein/testbar (Lane m11-render3d-lantern-replace-verify, K2): ersetzt das erste
 * ECHTE `void main()` im GLSL-Quelltext durch `void lfLanternOrigMain()`.
 * Kommentar-Blocken (Zeilen- und Blockkommentar) und String-ähnlichen Blöcken (`"`, `'`, `` ` ``, mit
 * `\`-Escape) werden übersprungen — steht „void main()" nur dort, wird `null`
 * geliefert (statt das Vorkommen im Kommentar zu treffen und einen 2-main-Shader
 * zu erzeugen, Befund K1, (interner Beleg)).
 * Ohne Kommentar/String im Source bitgleich zum alten
 * `src.replace("void main()", …)` (K3 pinnt das).
 */
export function replaceRealMain(src: string): string | null {
  const needle = "void main()";
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      i += 2;
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i = i < n ? i + 2 : n;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const q = c;
      i++;
      while (i < n && src[i] !== q) {
        if (src[i] === "\\") i++;
        i++;
      }
      i = i < n ? i + 1 : n;
      continue;
    }
    if (src.startsWith(needle, i)) {
      return src.slice(0, i) + LF_ORIG_MAIN + src.slice(i + needle.length);
    }
    i++;
  }
  return null;
}

/**
 * Patcht ein ShaderMaterial EINMALIG mit dem Laterne-Falloff-Term (K3).
 * Voraussetzungen: eigener ECHTER `void main()` (Kommentar-/String-Vorkommen
 * zählen nicht — replaceRealMain), `varying vec3 vWorld`, und KEIN eigener
 * Laterne-Term (Quelle enthält kein uLantern — Terrain/Wasser/Billboards
 * überspringen sich selbst). Uniform-Objekte werden REFERENZ-GETEILT übernommen.
 * Rückgabe true = gepatcht (false = ungeeignet oder schon gepatcht).
 */
/** Deklarations-Check MIT Grenze (Lane vworld-shader-fehler, K2): matcht genau
 * `varying vec3 vWorld;` — NICHT mehr das Präfix von `varying vec3 vWorldW`
 * (MOON_SIL_FRAG, eliteRim.ts, deklariert KEIN vWorld). Vorher matchte
 * includes("varying vec3 vWorld") auch vWorldW → alle 4 Wraps (Lantern/
 * Firefly/Pilz/Wisp) landeten fälschlich auf dem Elite-Mondrand-Material →
 * 'vWorld' : undeclared identifier (Shader-Errors je Boot, Elite-Rim broken). */
export const LF_VWORLD_DECL_RE = /\bvarying\s+vec3\s+vWorld\s*;/;

export function applyLanternReaction(
  mat: THREE.Material,
  lu: LanternUniforms,
): boolean {
  const sm = mat as THREE.ShaderMaterial;
  if (!sm.isShaderMaterial || !sm.fragmentShader) return false;
  const src = sm.fragmentShader;
  if (mat.userData.lfLanternApplied) return false; // idempotent
  if (src.includes("uLantern")) return false; // eigener Laterne-Term (Terrain/Billboards)
  if (src.includes(LF_ORIG_MAIN)) return false; // schon gewrappt (ohne Flag, z. B. geteilte Source)
  if (!LF_VWORLD_DECL_RE.test(src)) return false; // braucht Welt-Position (Grenz-Regex, kein vWorldW-Präfix-Match)
  const patched = replaceRealMain(src);
  if (patched === null) return false; // kein echter Entry (nur Kommentar/String)
  mat.userData.lfLanternApplied = true;
  sm.uniforms.uLanternPos = lu.uLanternPos;
  sm.uniforms.uLanternParams = lu.uLanternParams;
  sm.fragmentShader = patched + LANTERN_GLSL;
  sm.needsUpdate = true;
  return true;
}
