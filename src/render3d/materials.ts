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
 * (`~/games/.lookdev/lookdev.js` LIGHT_GLSL `lightAt`/`band3`, Stufe 2).
 *
 * Warum: die 15-m-Scheibe kam aus dem Laternen-PointLight auf den
 * MeshToonMaterial-Kacheln (K0: warm_pct 16,9 %, mit Post +11,4 pp). Der
 * Lookdev-Lichtpool ist stattdessen ein PRODUKT aus Abstand und NdotL, das
 * danach in 3 harte Stufen quantisiert wird → drei konzentrische Ringe, die
 * vom Relief gebrochen werden. Boden und Props teilen sich diese Uniforms.
 */
export const TOON_BAND_THRESHOLDS = [0.05, 0.2, 0.42] as const;
export const TOON_BAND_LEVELS = [0, 0.32, 0.62, 1] as const;
export const TOON_MOON_THRESHOLDS = [0.25, 0.55, 0.78] as const;
/** Laternen-Lichtpool im Spiel (m) — Lookdev-Wert, kein 12/15-m-Flutlicht. */
export const TOON_POOL_RADIUS_M = 5.4;
/** Laternen-Farbe auf neutralem Albedo (Lookdev uLCol[0]). */
export const TOON_LANTERN_COLOR = [2.5, 1.55, 0.55] as const;
/** Mond-Ambient (Lookdev uAmb) — kühles Nacht-Grundlicht. */
export const TOON_AMBIENT = [0.1, 0.12, 0.19] as const;
/** Verstärkung des Band-Terms im Boden-Licht. Historie: worldfield 2,1 →
 *  1,95 (Iteration 2 der Vorgänger-Lane, warm_pct-Gate). AD-R3 (02:xxZ) hat
 *  gemessen, dass der Poolkern 8–14 Luma unter dem Zielbild liegt und der
 *  nächste Hebel genau dieser Gain ist: **2,45** (Kern 64–74 → 73–77, Ziel 78;
 *  Mittelband 56–62, Ziel 59). Die Ringe bleiben (0/0,32/0,62/1,0); der
 *  warm_pct-Korridor ist per AD-Entscheidung jetzt 3–6 (Zielbild 3,3).
 *  Messung: docs/lanes/m11-look-toon-lichtbaender-rest.md K1c. */
export const TOON_POOL_GAIN = 2.45;
/** Wie stark die Ringfarbe in die Laternen-Wärme kippt (worldfield 1,4 →
 *  1,25): die äußeren Ringe bleiben torfig statt orange-gesättigt. */
export const TOON_POOL_TINT_GAIN = 1.25;

/** K1 (m11-render3d-props-band-dither): Kanten-Dither der PROP-Bandschwelle —
 *  dieselbe Technik wie der Pool (`m11-render3d-laternenpool-kontur`: Bayer-4x4
 *  auf der Weltposition, kein Zeitterm ⇒ zwischen Frames stabil). Amplitude
 *  ±12 mm verschiebt die Isolinie am nahen Requisiten-Band um ≈1 px (Spielkamera
 *  ≈116 px/m am Spieler); 48 Zellen/m (≈2,1 cm) halten den Saum bei 1-2 px,
 *  statt die harte 4-8-px-Treppe stehen zu lassen. Ringe/Radius/Gain
 *  unveraendert — der Term sitzt NUR auf der Distanz vor `lfAtt`. */
export const PROP_BAND_DITHER_M = 0.012;
export const PROP_BAND_DITHER_CELLS_PER_M = 48;

/** Rein/testbar (K1): Bayer-4x4-Wert an einer Weltposition, 0…15/16.
 *  1:1-Spiegel von `lfPropBayer4` im unten gepatchten GLSL (Test-Pin). */
export function propBandBayer4(wx: number, wz: number): number {
  const MATRIX = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ] as const;
  const m = (v: number) => ((Math.floor(v) % 4) + 4) % 4;
  return MATRIX[m(wz)][m(wx)] / 16;
}

/** Rein/testbar (K1): Distanz-Offset (m) des Prop-Band-Dithers an einer
 *  Weltposition, ±PROP_BAND_DITHER_M. Nicht-isotrope Flächen und ferne
 *  Requisiten (Bandstufe 0) bleiben unveraendert: die Verschiebung wirkt nur
 *  dort, wo die Schwelle in Reichweite des Offsets liegt. */
export function propBandDitherOffset(wx: number, wz: number): number {
  return (propBandBayer4(wx * PROP_BAND_DITHER_CELLS_PER_M, wz * PROP_BAND_DITHER_CELLS_PER_M) - 0.5)
    * (2 * PROP_BAND_DITHER_M);
}

/** Rein/testbar (K1): JS-Spiegel des gepatchten Fragment-Terms — `band3` auf
 *  `att²·(0.35+0.65·NdotL)` mit um `propBandDitherOffset` verschobener Distanz.
 *  Deterministisch (nur Weltposition), 0 ausserhalb des Radius, Ausgabe immer
 *  eine der vier Stufen (0 / 0.32 / 0.62 / 1) — kein Fullbright. */
export function lanternBandTermDithered(
  dist: number,
  ndl: number,
  wx: number,
  wz: number,
  radius: number = TOON_POOL_RADIUS_M,
): number {
  return lanternBandTerm(dist + propBandDitherOffset(wx, wz), ndl, radius);
}

/** Rein/testbar: 4-stufige Quantisierung (Lookdev `band3`, Stufe 2). */
export function band3(v: number, a: number, b: number, c: number): number {
  return v > c ? 1 : v > b ? 0.62 : v > a ? 0.32 : 0;
}

/** Rein/testbar: Laternen-Lichtpool-Term des Lookdevs
 *  `band3(att² · (0.35 + 0.65·NdotL))`, att = 1−d/R (geklemmt).
 *  0 außerhalb des Radius, 3 Ringe innerhalb (Test pinnt die Stufen). */
export function lanternBandTerm(dist: number, ndl: number, radius: number = TOON_POOL_RADIUS_M): number {
  const att = Math.min(1, Math.max(0, 1 - dist / radius));
  const l = att * att * (0.35 + 0.65 * Math.min(1, Math.max(0, ndl)));
  return band3(l, TOON_BAND_THRESHOLDS[0], TOON_BAND_THRESHOLDS[1], TOON_BAND_THRESHOLDS[2]);
}

/** Rein/testbar: Mond-Band (Lookdev `band3(NdotL·0.5+0.5)`, Schwellen 0.25/0.55/0.78). */
export function moonBandTerm(ndl: number): number {
  const v = Math.min(1, Math.max(0, ndl * 0.5 + 0.5));
  return band3(v, TOON_MOON_THRESHOLDS[0], TOON_MOON_THRESHOLDS[1], TOON_MOON_THRESHOLDS[2]);
}

/** Geteilte Uniforms der Toon-Bänderung (LightsRig befüllt sie je Frame —
 *  Referenz-geteilt, 0 Allokationen; Test pinnt die Referenz). */
export interface ToonBandUniforms {
  uBandLanternPos: { value: THREE.Vector3 };
  uBandLanternCol: { value: THREE.Vector3 };
  /** x = Radius (m), y = Flicker-Gain des Laternen-Terms. */
  uBandLanternParams: { value: THREE.Vector2 };
  /** K1 (m11-render3d-props-band-ab-zertifizierung): 1 = Dither an
   *  (ausgelieferter Default, bitgleich zum Stand des Dither-Commits),
   *  0 = Dither aus. Nur fuer das Same-Frame-A/B der Probe — kein Zeitterm,
   *  keine Spielmechanik; wird ausschliesslich ueber `setPropBandDither`
   *  bzw. den Mess-Hook `globalThis.__lf3dBandDither` veraendert. */
  uBandDither: { value: number };
}

const bandUniforms: ToonBandUniforms = {
  uBandLanternPos: { value: new THREE.Vector3(0, 1.7, 0) },
  uBandLanternCol: { value: new THREE.Vector3(...TOON_LANTERN_COLOR) },
  uBandLanternParams: { value: new THREE.Vector2(TOON_POOL_RADIUS_M, 1) },
  uBandDither: { value: 1 },
};

export function toonBandUniforms(): ToonBandUniforms {
  return bandUniforms;
}

/** Schaltet den Prop-Band-Dither (0/1) um. Default 1 = unveraendertes
 *  Auslieferungsverhalten. Fuer das Same-Frame-A/B (Lane
 *  m11-render3d-props-band-ab-zertifizierung K1): derselbe Frame wird mit
 *  Dither an und aus gerendert, Kamera/Pose/Seed/dt bleiben identisch. */
export function setPropBandDither(on: boolean): number {
  bandUniforms.uBandDither.value = on ? 1 : 0;
  return bandUniforms.uBandDither.value;
}

export function propBandDitherEnabled(): boolean {
  return bandUniforms.uBandDither.value !== 0;
}

// Mess-Hook (Muster `__lf3d.grass.setVisible`): NUR Probe/Abnahme, kein
// Spielverhalten. Der Default bleibt an; erst die Probe schaltet fuer den
// zweiten Pass auf 0 und danach wieder auf 1.
(globalThis as unknown as Record<string, unknown>).__lf3dBandDither = {
  set: (on: boolean) => setPropBandDither(on === true),
  get: () => bandUniforms.uBandDither.value,
};

const BAND_GLSL = /* glsl */`
uniform vec3 uBandLanternPos;
uniform vec3 uBandLanternCol;
uniform vec2 uBandLanternParams; // x = Radius (m), y = Gain
uniform float uBandDither;       // 1 = Dither an (Default), 0 = aus (A/B-Messung)
varying vec3 vLFWorld;
float lfBand3(float v, float a, float b, float c){ return v > c ? 1.0 : (v > b ? 0.62 : (v > a ? 0.32 : 0.0)); }
// K1 (m11-render3d-props-band-dither): Bayer-4x4-Kanten-Dither (wie der Pool).
// Quelle ist NUR die Weltposition (kein Zeitterm) → zwischen Frames stabil,
// kein Flackern; die harte 4-8-px-Treppe wird ein 1-2-px-Strichpunktel-Saum.
float lfPropBayerRow(float x, float a, float b, float c, float d){
  return x < 0.5 ? a : (x < 1.5 ? b : (x < 2.5 ? c : d));
}
float lfPropBayer4(vec2 wp){
  vec2 i = mod(floor(wp), 4.0);
  float r0 = lfPropBayerRow(i.x,  0.0,  8.0,  2.0, 10.0);
  float r1 = lfPropBayerRow(i.x, 12.0,  4.0, 14.0,  6.0);
  float r2 = lfPropBayerRow(i.x,  3.0, 11.0,  1.0,  9.0);
  float r3 = lfPropBayerRow(i.x, 15.0,  7.0, 13.0,  5.0);
  return lfPropBayerRow(i.y, r0, r1, r2, r3) / 16.0;
}
`;

/** Injektion der Bänder nach der Fertigstellung der Farbe: der Mond bleibt der
 *  3-stufigen Toon-Rampe (toonGradientMap) überlassen, die Laterne kommt als
 *  eigener quantisierter Term OBEN drauf (Lookdev-Reihenfolge ambient+moon+lantern). */
const BAND_FRAG = /* glsl */`
  {
    vec3 lfN = normalize((vec4(normalize(normal), 0.0) * viewMatrix).xyz);
    vec3 lfToL = uBandLanternPos - vLFWorld;
    // K1 (m11-render3d-props-band-dither): ±0,012 m Bayer-Dither auf der
    // Distanz. Nur Pixel, deren Bandschwelle in Reichweite des Offsets liegt,
    // wechseln die Stufe (glatte Flaechen/Bandstufe 0 bleiben unveraendert).
    float lfDitherM = (lfPropBayer4(vLFWorld.xz * ${PROP_BAND_DITHER_CELLS_PER_M.toFixed(1)}) - 0.5)
                      * ${(2 * PROP_BAND_DITHER_M).toFixed(3)} * uBandDither;
    float lfDist = length(lfToL) + lfDitherM;
    float lfAtt = clamp(1.0 - lfDist / max(uBandLanternParams.x, 1e-3), 0.0, 1.0);
    float lfLd = clamp(dot(lfN, lfToL / max(lfDist, 1e-3)) * 0.8 + 0.2, 0.0, 1.0);
    float lfBand = lfBand3(lfAtt * lfAtt * (0.35 + 0.65 * lfLd), ${TOON_BAND_THRESHOLDS[0].toFixed(2)}, ${TOON_BAND_THRESHOLDS[1].toFixed(2)}, ${TOON_BAND_THRESHOLDS[2].toFixed(2)});
    gl_FragColor.rgb += diffuseColor.rgb * uBandLanternCol * lfBand * uBandLanternParams.y;
  }`;

/**
 * Patcht ein MeshToonMaterial (Boden/Props/Bosse — alles mit toonGradientMap)
 * EINMALIG mit den Toon-Lichtbändern. Die Standard-Licht-Schleife (Mond,
 * Schatten, Akzent-Lichter) bleibt unangetastet; nur der breite glatte
 * Laternen-Anteil des PointLights wird in lights.ts auf den Pool-Radius
 * geklemmt. Rückgabe true = gepatcht (false = kein Toon-Material/zu oft).
 */
export function applyToonBands(mat: THREE.Material, u: ToonBandUniforms = bandUniforms): boolean {
  const toon = mat as THREE.MeshToonMaterial;
  if (!(toon as unknown as { isMeshToonMaterial?: boolean }).isMeshToonMaterial) return false;
  if (mat.userData.lfToonBands) return false; // idempotent
  mat.userData.lfToonBands = true;
  const prev = toon.onBeforeCompile;
  toon.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(toon, shader, renderer);
    shader.uniforms.uBandLanternPos = u.uBandLanternPos;
    shader.uniforms.uBandLanternCol = u.uBandLanternCol;
    shader.uniforms.uBandLanternParams = u.uBandLanternParams;
    shader.uniforms.uBandDither = u.uBandDither;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLFWorld;")
      .replace(
        "#include <project_vertex>",
        [
          "#include <project_vertex>",
          // Instanz-Weltposition (Reviewer-Befund 02:50Z): `transformed` ist an
          // dieser Stelle VOR der Instanz-Matrix (three r0.187 project_vertex:
          // `mvPosition = instanceMatrix * mvPosition` passiert erst IM Include).
          // Ohne den Zweig wäre vLFWorld für JEDE Instanz der Mesh-Ursprung —
          // die Bänder träfen die Props nicht, und nahe am Ursprung leuchteten
          // alle Instanzen eines Typs gleichzeitig (Sprung statt Pool).
          "  vec4 lfWorld4 = vec4(transformed, 1.0);",
          "#ifdef USE_INSTANCING",
          "  lfWorld4 = instanceMatrix * lfWorld4;",
          "#endif",
          "  vLFWorld = (modelMatrix * lfWorld4).xyz;",
        ].join("\n"),
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${BAND_GLSL}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${BAND_FRAG}`);
  };
  toon.needsUpdate = true;
  return true;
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
 * zu erzeugen, Befund K1, ~/games/.evidence/m11-render3d-lantern-replace-verify/).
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
