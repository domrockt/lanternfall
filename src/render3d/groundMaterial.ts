/**
 * Gemeinsames Bodenmaterial fuer WorldField und OrtField (Spur UMGEBUNG).
 *
 * Beide Welten benutzen dieselben gescannten Poly-Haven-Bodenkarten
 * (moor_color/moor_nrh: Farbe, Normalen, Rauheit, Hoehe), dieselbe 4-Kanal-
 * Mischmaske (R Moos/Gras, G Weg/Erde, B Grab/Fels, A Naehe) und dieselben
 * Shader-Pfade:
 *  - PC und Tablet (K79): dasselbe MeshStandardMaterial mit NRH-Normalen,
 *    Hoehen-AO, nassen Senken und Pfuetzen; das Tablet laedt die Karten als
 *    KTX2 (ASTC), ohne ASTC Rueckfall auf die Scan-Karten.
 */
import * as THREE from "three";
import { loadAstcKtx2 } from "./ktx2";
import { LANTERN_SHADOW } from "./licht/schatten";
import { WAFFEN_LICHT_GLSL, waffenLichtUniforms } from "./effekte/waffenLicht";

// K566: Am Tablet bricht der Waffenlicht-Loop im Boden-Shader beim ersten
// freien Slot ab (die Uniforms sind lueckenlos von 0 an gefuellt, nach Naehe
// zur Bildmitte sortiert). Der 8er-Loop lief je Bodenpixel durch und war der
// teuerste neue Posten bei 40+ Gegnern (5:00/8:00).
const WAFFEN_LICHT_GLSL_TABLET = WAFFEN_LICHT_GLSL.replace(
  "if (lp.w <= 0.001) continue;",
  "if (lp.w <= 0.001) break;",
);

export const GROUND_TEX_BASE = "/v2/textures/ground";
/** Detailmaterial-Kacheln in Metern (1024 px -> 301-379 px/m). */
export const GROUND_TILE = { mud: 3.4, moss: 2.7, earth: 3.0 } as const;

export type GroundMoodUniforms = {
  uLightDir: { value: THREE.Vector3 };
  uCamPos: { value: THREE.Vector3 };
  uLanternPos: { value: THREE.Vector3 };
  uFog: { value: THREE.Vector3 };
  uNightFog: { value: THREE.Vector3 };
}

export type GroundDetailUniforms = {
  uGroundMask: { value: THREE.Texture };
  uGroundColor: { value: THREE.Texture };
  uGroundNRH: { value: THREE.Texture };
  uGroundDetail: { value: number };
  uGroundWet: { value: number };
  uGroundGain: { value: number };
  uGroundLanternPos: { value: THREE.Vector3 };
}

export type TabletGroundUniforms = {
  uGroundMask: { value: THREE.Texture };
  uGroundColor: { value: THREE.Texture };
  uGroundNRH: { value: THREE.Texture };
  uGroundDetail: { value: number };
  uGroundWet: { value: number };
  uGroundGain: { value: number };
  uLightDir: { value: THREE.Vector3 };
  uCamPos: { value: THREE.Vector3 };
  uLanternPos: { value: THREE.Vector3 };
  uFog: { value: THREE.Vector3 };
  uNightFog: { value: THREE.Vector3 };
  uFogNear: { value: number };
  uFogFar: { value: number };
  uLanternShadowMap: { value: THREE.Texture | null };
  uLanternShadowMatrix: { value: THREE.Matrix4 };
  uLanternShadowOn: { value: number };
  uLanternShadowStrength: { value: number };
  uLanternShadowTexel: { value: THREE.Vector2 };
  uSpielerLaterneK: { value: number };
  uWaffenLichtPos: { value: THREE.Vector4[] };
  uWaffenLichtFarbe: { value: THREE.Vector4[] };
};

export function makeGroundDetailUniforms(mask: THREE.DataTexture): GroundDetailUniforms {
  const empty: THREE.Texture = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  empty.needsUpdate = true;
  // Tablet-tauglich: 4 Texturzugriffe je Pixel (Maske + vorgemischte Farbe 2x + NRH).
  // Die vorgemischten Karten liegen als moor_color.jpg / moor_nrh.png (PC) bzw.
  // moor_color.ktx2 / moor_nrh.ktx2 (Tablet) unter /v2/textures/ground/.
  return {
    uGroundMask: { value: mask },
    uGroundColor: { value: empty },
    uGroundNRH: { value: empty },
    uGroundDetail: { value: 0 },
    uGroundWet: { value: 1 },
    uGroundGain: { value: 1 },
    uGroundLanternPos: { value: new THREE.Vector3() },
  };
}

const GROUND_VERT_PARS = /* glsl */ `
varying vec3 vGroundWorld;
`;
const GROUND_FRAG_PARS = /* glsl */ `
varying vec3 vGroundWorld;
uniform sampler2D uGroundMask;
uniform sampler2D uGroundColor;
uniform sampler2D uGroundNRH;
uniform float uGroundDetail;
uniform float uGroundWet;
uniform float uGroundGain;
uniform vec3 uGroundLanternPos;
vec3 gGroundN;
float gGroundRough;
float gGroundPuddle;
float gGroundMatte;
`;

export const GROUND_MAP_CHUNK = /* glsl */ `
  vec2 gwp = vGroundWorld.xz;
  vec2 guv = gwp / 128.0;
  vec4 gmask = texture2D(uGroundMask, guv);
  float gMoss = gmask.r;
  float gPath = gmask.g;
  float gRock = gmask.b;
  float gWetMask = gmask.a;
  if (uGroundDetail > 0.5) {
    // 4 Sampler gesamt: Maske, Farbe 3.9 m, Farbe 7.9 m (bricht Kachelung), NRH.
    // Gescannte Poly-Haven-Karten (brown_mud_03): Farbe entsaettigt (< 0.25),
    // R/G Normale, B Rauheit, A Hoehe. Kein Eigen-Orange im Albedo.
    // K111: Kachel 3,8 m -> Laub (6,3-9,3 cm) und Kiesel (4,5-8,9 cm)
    // liegen in der geforderten 2-10-cm-Groesse und bleiben als Stuecke lesbar.
    vec3 tile = texture2D(uGroundColor, gwp / 3.8).rgb;
    vec3 tile2 = texture2D(uGroundColor, gwp / 7.6 + vec2(0.37, 0.19)).rgb;
    vec3 tileC = texture2D(uGroundColor, gwp / 4.4 + vec2(0.07, 0.31)).rgb;
    vec4 nrh = texture2D(uGroundNRH, gwp / 3.8);
    vec3 col = mix(tile, tile2, 0.18);
    // K178: Weg matte rechnen (kein blauer Mond-Spiegelstreifen in der Draufsicht).
    float gMatte = clamp(gRock * 0.92 + gMoss * 0.92 + gPath * 0.85, 0.0, 1.0);
    gGroundMatte = gMatte;
    // K111: nur dezenter Hochpass (kein 1,55-faches Aufhellen); auf Weg/Plaza
    // fast aus, damit nasse Flaeche nicht als weisse Sprenkel-Gischt kippt.
    float lDetail = dot(tile - tileC, vec3(0.2126, 0.7152, 0.0722));
    col *= clamp(1.0 + 0.88 * lDetail * mix(0.55, 1.0, gMatte), 0.70, 1.40);
    float h = nrh.a;
    // Grosse, neutrale Wolken (nur Helligkeit, keine sichtbare Wiederholung).
    float cloud = 0.5 + 0.5 * sin(gwp.x * 0.17 + sin(gwp.y * 0.13) * 2.1)
                * sin(gwp.y * 0.19 + sin(gwp.x * 0.11) * 1.7);
    float cloud2 = 0.5 + 0.5 * sin(gwp.x * 0.41 + 1.7 + sin(gwp.y * 0.29) * 1.9)
                 * sin(gwp.y * 0.37 + 0.4 + sin(gwp.x * 0.23) * 1.5);
    col *= mix(0.78, 1.12, cloud);
    col *= mix(0.94, 1.06, cloud2);
    // Maske: Moos/Gras graugruen, Grabfeld dunkler braungrau, Weg/Plaza
    // helleres nasses Kies-/Lehmgrau (K90: Material/Helligkeit trennt Weg/Plaza
    // vom Grabfeld und Gras, auch im Nebel; kein Orange mehr im Albedo).
    // Mondlicht ist kalt/blau: Gras- und Grabfeld-Tints kompensieren das
    // (Gras bleibt gruen, Grabfeld braun statt graublau).
    col *= mix(vec3(1.0), vec3(0.30, 0.48, 0.18), gMoss * 0.94);
    col *= mix(vec3(1.0), vec3(0.73, 0.645, 0.58), gRock * 0.94);
    // K115 (FREMD KAMERA): Pfad-Albedo gedaempft (1.00/1.08/1.16), sonst
    // silbern/ausgebrannt unter K102-Licht; Trennung Weg > Grabfeld bleibt.
    col = mix(col, col * vec3(1.00, 1.08, 1.16), gPath * 0.92);
    // K111: nasse Wegflaeche als zusammenhaengende dunkle Flaeche - Kontrast
    // der einzelnen Stuecke auf dem Weg daempfen, kuehl und ruhig halten.
    float colL = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(colL) * vec3(0.92, 0.99, 1.08), gPath * 0.14);
    // Relief aus der Hoehenkarte: Fugen dunkel, Stuecke leicht hell.
    // K111: weich (0.80..1.14) statt harter weisser Spitzen (0.46..1.32).
    float relief = mix(0.78, 1.18, smoothstep(0.04, 0.86, h));
    relief = mix(relief, mix(0.86, 1.08, smoothstep(0.04, 0.86, h)), gMatte * 0.75);
    col *= relief;
    // Naehe/Pfuetzen: nur tiefe Senken auf nassem Pfad, fast schwarz, spiegelglatt.
    float low = 1.0 - smoothstep(0.10, 0.40, h);
    float puddleN = 0.5 + 0.5 * sin(gwp.x * 0.57 + sin(gwp.y * 0.41) * 1.8)
                  * sin(gwp.y * 0.49 + sin(gwp.x * 0.33) * 1.6);
    float puddleTh = mix(0.76, 0.58, gPath);
    float puddle = smoothstep(puddleTh, puddleTh + 0.21, gWetMask * 0.70 + low * 0.50 + puddleN * 0.14);
    // K90: Grabfeld/Gras bleiben matt und dunkel; nasse Glanzstellen/Pfuetzen
    // sitzen auf Weg/Plaza (klares Material, nicht ueberall verstreut).
    puddle *= 1.0 - 0.85 * gMatte;
    float wet = clamp(gWetMask * 0.55 * uGroundWet, 0.0, 1.0) * (1.0 - 0.65 * gMatte);
    col *= mix(1.0, 0.80, wet * 0.6);
    // K111: nasse Wegflaeche grossflaechig abdunkeln (zusammenhaengend).
    float pathWet = gPath * clamp(gWetMask * 0.90 + 0.35 * smoothstep(0.35, 0.75, cloud), 0.0, 1.0);
    col *= mix(1.0, 0.80, pathWet * 0.72);
    col = mix(col, col * vec3(0.17, 0.19, 0.21), puddle * 0.92);
    // Scan ist bereits entsaettigt (< 0.25); nicht wieder aufsaettigen
    // (sonst wird das warme Laternenlicht flach orange, K7/K90). Gras und
    // Grabfeld bleiben gedeckt (K7: Saettigung im Laternenkreis <= 0.43).
    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, mix(0.70, 0.50, gMatte));
    // K161: K140-Koernung/Gradient erhalten (Kontrast um 0,045 linear, Mittel bleibt).
    col = max((col - vec3(0.020)) * 1.32 + vec3(0.020), vec3(0.0));
    // Im Laternenkreis die Materialantwort leicht anheben (Relief bleibt ueber
    // die echte Punktlicht-Quelle erhalten, kein eingebranntes Orange).
    float lantD = distance(gwp, uGroundLanternPos.xz);
    // K102-Rest: Materialantwort im Laternenkreis 6,5 m (wie vor K111 gemessen).
    col *= 0.88 * (1.0 + 0.16 * (1.0 - smoothstep(0.0, 6.5, lantD)));
    // v3-KAMERA: das warme Licht kommt aus der echten Laternen-Punktlicht-
    // Quelle (lights.ts LIGHT_RIG); Material, Normale und Rauheit bleiben.
    diffuseColor.rgb = col * uGroundGain;
    // Normale aus gepackter NRH (R/G) in voller Staerke; Pfuetzen flach.
    vec2 nx = nrh.rg * 2.0 - 1.0;
    vec3 nT = vec3(nx.x, sqrt(max(0.05, 1.0 - dot(nx, nx))), nx.y);
    // 26.12.: Y ist oben. Bis dahin stand hier (nT.z, nT.y) vertauscht: der ganze
    // Boden wurde beleuchtet wie eine Wand nach Sueden (Lichtfleck 3 m neben Mira,
    // Huegel unsichtbar). Waechter: tests/boden-normale.test.ts
    float ns = 1.15;
    vec3 nW = normalize(vec3(nT.x * ns, max(0.15, nT.y), nT.z * ns));
    gGroundN = normalize(mix(nW, vec3(0.0, 1.0, 0.0), puddle * 0.92));
    float rghBase = clamp(nrh.b, 0.08, 0.95);
    gGroundRough = mix(rghBase, 0.16, wet * 0.35);
    // Grabfeld/Gras matt (kein verstreutes Glitzern), Weg/Plaza nasse breite
    // Glanzflaeche (verdichteter Kies/Lehm).
    gGroundRough = mix(gGroundRough, 0.88, clamp(gRock * 0.92 + gMoss * 0.85, 0.0, 1.0));
    // K115: Weg/Pfuetze matt (0.80/0.45) statt spiegelglatt (0.17/0.045).
    gGroundRough = mix(gGroundRough, 0.80, gPath * 0.70);
    // K161 (Vorgabe): leichte nasse Stellen auf dem Weg, Rauheit 0.35-0.5 ->
    // mattes Glaenzen nur in Mond- und Laternenlicht (kein Spiegelstreifen).
    gGroundRough = mix(gGroundRough, 0.44, gPath * clamp(gWetMask * 1.6, 0.0, 1.0) * 0.85);
    gGroundRough = mix(gGroundRough, 0.45, puddle * 0.94);
    gGroundPuddle = puddle;
  } else {
    float cloud0 = 0.5 + 0.5 * sin(gwp.x * 0.17 + sin(gwp.y * 0.13) * 2.1)
                 * sin(gwp.y * 0.19 + sin(gwp.x * 0.11) * 1.7);
    diffuseColor.rgb = mix(vec3(0.09, 0.075, 0.06), vec3(0.19, 0.15, 0.11), cloud0) * uGroundGain;
    gGroundN = vec3(0.0, 1.0, 0.0);
    gGroundRough = 0.55;
    gGroundPuddle = 0.0;
    gGroundMatte = 0.0;
  }
`;

// ---------------------------------------------------------------------------
// Tablet-Boden (K79): realistischer, guenstiger Ein-Pass-Shader mit denselben
// PC-Karten (lineare Farbe, NRH-Normalen/Rauheit/Hoehe) und denselben Masken/
// Pfuetzen wie der PC; ohne PBR/IBL/Schatten-Sampling, damit 30 fps halten.
// Kein Toon-Ramp, keine 1,75-fache Saettigung.
// ---------------------------------------------------------------------------
export function makeTabletGroundUniforms(mask: THREE.DataTexture, mood: GroundMoodUniforms): TabletGroundUniforms {
  const empty: THREE.Texture = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  empty.needsUpdate = true;
  return {
    uGroundMask: { value: mask },
    uGroundColor: { value: empty },
    uGroundNRH: { value: empty },
    uGroundDetail: { value: 0 },
    uGroundWet: { value: 1 },
    uGroundGain: { value: 1 },
    uLightDir: mood.uLightDir,
    uCamPos: mood.uCamPos,
    uLanternPos: mood.uLanternPos,
    uFog: mood.uFog,
    uNightFog: mood.uNightFog,
    uFogNear: { value: 12 },
    uFogFar: { value: 44 },
    uLanternShadowMap: LANTERN_SHADOW.uLanternShadowMap,
    uLanternShadowMatrix: LANTERN_SHADOW.uLanternShadowMatrix,
    uLanternShadowOn: LANTERN_SHADOW.uLanternShadowOn,
    uLanternShadowStrength: LANTERN_SHADOW.uLanternShadowStrength,
    uLanternShadowTexel: LANTERN_SHADOW.uLanternShadowTexel,
    ...waffenLichtUniforms,
  };
}

const TABLET_GROUND_VERT = /* glsl */ `
varying highp vec3 vGroundWorld;
varying highp vec3 vGroundNormalW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vGroundWorld = wp.xyz;
  // K389: Hochachse ist Y; Hangneigung aus der Flaechennormale zaehlt mit.
  vGroundNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const TABLET_GROUND_FRAG = /* glsl */ `
precision mediump float;
varying highp vec3 vGroundWorld;
varying highp vec3 vGroundNormalW;
uniform sampler2D uGroundMask;
uniform sampler2D uGroundColor;
uniform sampler2D uGroundNRH;
uniform float uGroundDetail;
uniform float uGroundWet;
uniform float uGroundGain;
uniform highp vec3 uCamPos;
uniform highp vec3 uLanternPos;
uniform vec3 uLightDir;
uniform vec3 uFog;
uniform vec3 uNightFog;
uniform float uFogNear;
uniform float uFogFar;
// K543: Weltposition (~50-100 m) und Tiefe nicht in mediump (16 Bit)
// projizieren; sonst fallen Zeilen auf denselben Wert und die Schattenkante
// zerfaellt in Streifen.
uniform highp sampler2D uLanternShadowMap;
uniform highp mat4 uLanternShadowMatrix;
uniform float uLanternShadowOn;
uniform float uLanternShadowStrength;
uniform highp vec2 uLanternShadowTexel;
uniform float uSpielerLaterneK;
${WAFFEN_LICHT_GLSL_TABLET}

float lfLanternShadow(highp vec3 world) {
  if (uLanternShadowOn < 0.5) return 1.0;
  highp vec4 sc = uLanternShadowMatrix * vec4(world, 1.0);
  if (sc.w <= 0.0001) return 1.0;
  highp vec3 p = sc.xyz / sc.w;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  float bias = 0.0025;
  // K488: 2 statt 5 Taps (diagonal, weiche Kante bleibt; spart Sampling am Tablet).
  highp float lit = 0.0;
  lit += step(p.z - bias, texture2D(uLanternShadowMap, p.xy + uLanternShadowTexel * vec2(1.0, 1.0)).r);
  lit += step(p.z - bias, texture2D(uLanternShadowMap, p.xy - uLanternShadowTexel * vec2(1.0, 1.0)).r);
  return mix(1.0, lit * 0.5, uLanternShadowStrength);
}

void main() {
  highp vec2 wp = vGroundWorld.xz;
  vec3 col;
  vec3 N;
  float puddle = 0.0;
  float pathWet = 0.0;
  float gPath = 0.0;
  // K489: Laternenabstand einmal statt zweimal (Innen- und Aussenkreis).
  // K543: Weltabstaende/vektoren highp rechnen (Weltkoordinaten > 64).
  highp float lantD = distance(wp, uLanternPos.xz);
  if (uGroundDetail > 0.5) {
    vec4 mask = texture2D(uGroundMask, wp / 128.0);
    // K156: 2 Texturzugriffe (Maske, Farbe) wie die K77-Probeecke; das Relief
    // ist in die 2048er Farbe gebacken (make_tablet_ground.py), Kachel 3,8 m
    // wie PC/K111 -> scharfe Koernung bei K149-Budget.
    vec3 tile = texture2D(uGroundColor, wp / 3.8).rgb;
    col = tile;
    float gMoss = mask.r;
    gPath = mask.g;
    float gRock = mask.b;
    float gWetMask = mask.a;
    float gMatte = clamp(gRock * 0.92 + gMoss * 0.92, 0.0, 1.0);
    // K405: glatte Wolke (2 Sinus statt fract-Saegezahn). fract(wp.x*0.081)*
    // fract(wp.y*0.067+0.37) sprang an jeder 12,35-m-/14,9-m-Grenze von 1 auf
    // 0 -> gerade senkrechte/waagerechte Lichtkante quer durch die Welt.
    // Mittel 0,25 wie vorher (Helligkeit PC/Tablet gleich), keine Kante.
    float cloud = 0.25 + 0.25
      * sin(wp.x * 0.43 + wp.y * 0.17 + 1.7)
      * sin(wp.y * 0.49 - wp.x * 0.19 + 0.4);
    col *= mix(0.79, 1.07, cloud);
    // K7/K90 Masken-Toenung auch im Tablet-Pfad: Moos graugruen, Grabfeld
    // dunkler braungrau, Weg/Plaza heller+kuehler (kein Orange-Boost).
    col *= mix(vec3(1.0), vec3(0.30, 0.50, 0.18), gMoss * 0.92);
    // K161 (Rueckgabe): Grabfeld dunkel/neutral mit ALT-Luma (0.356), kein Rost, kein Blaustich.
    // Vorher (0.70,0.28,0.10) rostig; 4a0f8628 (0.73,0.645,0.58) machte das Tablet ~1,9x zu hell.
    col *= mix(vec3(1.0), vec3(0.40, 0.35, 0.315), gRock * 0.92);
    col *= mix(1.0, 0.48, gRock);
    col *= mix(1.0, 0.72, gMoss);
    // K111: Weg/Plaza kuehl, aber gedaempft (kein 1,28/1,64/2,10-Weissfrost);
    // Kontrast der Stuecke auf dem Weg daempfen -> nasse dunkle Flaeche.
    col = mix(col, col * vec3(1.02, 1.12, 1.24), gPath * 0.92);
    float colL = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(colL) * vec3(0.92, 0.99, 1.08), gPath * 0.14);
    // K405: Pfuetzenphase ebenfalls stetig (fract erzeugte gerade diagonale
    // Kanten mit harten Pfuetze/Nicht-Pfuetze-Spruengen).
    float puddleN = 0.5 + 0.5
      * sin(wp.x * 1.45 + wp.y * 1.19 + sin(wp.y * 0.83 - wp.x * 0.71) * 1.6);
    float puddleTh = mix(0.76, 0.58, gPath);
    puddle = smoothstep(puddleTh, puddleTh + 0.21, gWetMask * 0.70 + puddleN * 0.14);
    float wet = clamp(gWetMask * 0.55 * uGroundWet, 0.0, 1.0);
    col *= mix(1.0, 0.80, wet * 0.6);
    pathWet = gPath * clamp(gWetMask * 0.90 + 0.35 * cloud, 0.0, 1.0);
    col *= mix(1.0, 0.74, pathWet * 0.78);
    col = mix(col, col * vec3(0.17, 0.19, 0.21), puddle * 0.92);
    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, mix(0.72, 0.50, clamp(gMoss + gRock, 0.0, 1.0)));
    // K161: K140-Koernung/Gradient erhalten (Kontrast um 0,045 linear, Mittel bleibt).
    col = max((col - vec3(0.022)) * 1.32 + vec3(0.022), vec3(0.0));
    // K156: gleicher Albedo-Faktor wie PC (0.88 * 1.18 im Kreis); der warme
    // Laternenkreis kommt wie am PC additiv nach dem Licht (unten).
    col *= 0.88 * (1.0 + 0.18 * (1.0 - smoothstep(0.0, 4.8, lantD)));
    N = normalize(vGroundNormalW);
  } else {
    float cloud0 = 0.5 + 0.5 * sin(wp.x * 0.17 + sin(wp.y * 0.13) * 2.1)
                 * sin(wp.y * 0.19 + sin(wp.x * 0.11) * 1.7);
    col = mix(vec3(0.09, 0.075, 0.06), vec3(0.19, 0.15, 0.11), cloud0);
    N = normalize(vGroundNormalW);
  }
  vec3 albedo = col * uGroundGain;
  // Realistisches Licht: Mond (Fuehrung) + Himmel (Aufhellung) + Laterne (1/d^2).
  vec3 Lm = uLightDir;
  float ndl = max(dot(N, Lm), 0.0);
  // Kalibriert auf den PC-PBR-Wert (three teilt diffus durch PI, Mond steht
  // flach bei ndl~0.065; ohne IBL traegt der Himmel ~0,12-0,18 bei).
  // K156: auf die PC-Lichtwerte abgestimmt (Ambient 0x3b6a92*1,364/PI,
  // Mond 0xaec2de*3,6/PI, Laterne 0xffa050*44/PI); die fruehere blaue
  // nearFog-Waschung entfaellt.
  // K394: Mond auf PC-PBR-Massstab (0xaec2de linear * 3,6 / PI ~ 0.48/0.62/0.84).
  // Vorher 1.70/2.22/3.00 (3,5x zu stark): auf Mondhaengen kippte der Boden mit
  // der gebackenen Relief-Koernung in weisse Sprenkel (Mittel 0,31-0,37, >0,60
  // bis 9,5 %). Kein Farbfaktor, sondern dieselbe Lichtstaerke wie am PC.
  // K482: Mondfarbe entsaettigt (kuehl, gruenlich-grau statt tuerkis); vorher
  // 0.62/0.82/1.10 -> Gras im Mondhang kippte auf dem Tablet ins Tuerkise.
  vec3 moon = vec3(0.72, 0.78, 0.84) * ndl;
  vec3 amb = vec3(0.228, 0.475, 0.798);
  // K394: Tablet-Filllicht (lights.ts: 0xa8c4e0, 4.2, Position 0/7/-28) auch
  // im Boden-Shader. Vorher fehlte es hier (nur Standard-Materialien), die
  // Rueckseiten liefen im Tablet auf 0,012 ab (PC 0,04-0,06).
  vec3 fillDir = normalize(vec3(0.0, 7.0, -28.0));
  vec3 fill = vec3(0.39, 0.55, 0.76) * (4.2 / 3.14159265) * max(dot(N, fillDir), 0.0);
  highp vec3 Lw = uLanternPos - vGroundWorld;
  float ld2 = dot(Lw, Lw);
  float lantAtt = 1.0 / max(ld2, 0.30);
  float lantN = max(dot(N, Lw * inversesqrt(max(ld2, 1e-4))), 0.0);
  // K496: Lichtkreis-Tiefe ohne Rand: innen warmgelb, aussen dunkler und roeter.
  float lfT = clamp((sqrt(ld2) - 1.0) / 5.0, 0.0, 1.0);
  vec3 lanternCol = mix(vec3(1.0, 0.66, 0.30), vec3(1.0, 0.27, 0.05), lfT);
  vec3 lantern = lanternCol * lantAtt * (0.15 + 0.85 * lantN) * 30.0 * uSpielerLaterneK;
  float lfSh = lfLanternShadow(vGroundWorld);
  vec3 outCol = albedo * (amb + moon + fill + lantern * lfSh);
  // K161: nasse Wegstellen/Pfuetzen auch auf dem Tablet als mattes, breites
  // Glaenzen (entspricht PC-Rauheit 0,44); weich, kein Spiegelstreifen.
  vec3 Vd = normalize(uCamPos - vGroundWorld);
  vec3 LwD = normalize(Lw);
  float wetSheen = clamp(pathWet * 0.85 + puddle * 0.90, 0.0, 1.0);
  float mSheen = pow(max(dot(N, normalize(Lm + Vd)), 0.0), 10.0);
  float lSheen = pow(max(dot(N, normalize(LwD + Vd)), 0.0), 10.0) * lantN * min(1.0, lantAtt * 0.20);
  outCol += (vec3(0.22, 0.27, 0.34) * mSheen + vec3(0.55, 0.30, 0.12) * lSheen) * wetSheen * 0.045;
 // K486: kein additiver Lichtkranz/Kreis. Eigenfarbe bleibt; im
  // Laternenlicht wird nur die Saettigung gedeckelt (Erde braun, Gras oliv,
  // Stein grau), das echte Licht faellt stetig nach aussen.
  float lfD = distance(wp, uLanternPos.xz);
  float lfW = 1.0 - smoothstep(1.4, 4.6, lfD);
  // Breiter, neutraler Streulicht-Anteil (sehr weich ueber 9 m, kein Kranz,
  // keine Kreisscheibe) glaettet den Abfall und haelt die Saettigung niedrig.
  float lfBounce = 1.0 - smoothstep(0.0, 9.0, lfD);
  outCol += vec3(0.096, 0.067, 0.030) * lfBounce;
  outCol += albedo * lfWaffenLicht(vGroundWorld, N) * 32.0;
  float lfL = dot(outCol, vec3(0.2126, 0.7152, 0.0722));
  outCol = mix(vec3(lfL), outCol, mix(1.0, 1.0, lfW));
  // K482: weiche Tonwertkurve vor dem Nebel — hebt die dunklen Halme leicht
  // an und senkt harte weisse Spitzen (Punkte > 2x Mittel), ohne die Farbe zu
  // drehen; PC bleibt unveraendert.
  outCol = pow(max(outCol, vec3(0.0)), vec3(0.94));
  // Distanz) statt fest 12..44 m — keine harte Bodenkante am Mesh-Rand.
  highp vec3 gd = vGroundWorld - uCamPos;
  float dist = length(gd);
  float fogF = smoothstep(uFogNear, uFogFar, dist) * mix(1.0, 0.25, gPath);
  outCol = mix(outCol, uFog, fogF);
  // K161: Wegton auch nach Licht/Nebel warm halten (Hue 20-40, kein Blaustich).
  outCol *= mix(vec3(1.0), vec3(0.96, 1.07, 0.80), gPath);
  gl_FragColor = vec4(outCol, 1.0);
}
`;

export function makeTabletGroundMaterial(uniforms: TabletGroundUniforms): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: TABLET_GROUND_VERT,
    fragmentShader: TABLET_GROUND_FRAG,
    fog: false,
  });
  mat.name = "tablet-ground";
  mat.userData.groundKind = "tablet";
  mat.userData.groundUniforms = uniforms;
  mat.userData.groundScan = { relief: true };
  return mat;
}

export function makeGroundMaterial(mask: THREE.DataTexture): {
  mat: THREE.MeshStandardMaterial;
  uniforms: GroundDetailUniforms;
} {
  const uniforms = makeGroundDetailUniforms(mask);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.60,
  });
  mat.name = "ground-scan";
  mat.userData.groundKind = "pc";
  mat.userData.groundUniforms = uniforms;
  mat.userData.groundScan = { relief: true };
  // K228: Der flache Mond (3,7 Grad) wirft an der unebenen Mauer Krone eine
  // schmale, hellblaue Lichtschneise mit gerader Schattenkante auf den Boden.
  // Nur der Boden weicht die Mond-Schattenkante breit auf (14x PCF-Radius,
  // ~3 m), Requisiten/Figuren behalten ihre Schatten; Kamera/Licht unveraendert.
  const k228LightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
    "directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ]",
    "directionalLightShadow.shadowRadius * 14.0, vDirectionalShadowCoord[ i ]",
  );
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, waffenLichtUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${GROUND_VERT_PARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vGroundWorld = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${GROUND_FRAG_PARS}\n${WAFFEN_LICHT_GLSL}`)
      .replace("#include <lights_fragment_begin>", k228LightsBegin)
      .replace("#include <map_fragment>", GROUND_MAP_CHUNK)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gGroundRough;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normalize(vNormal) + (viewMatrix * vec4(gGroundN.x, 0.0, gGroundN.z, 0.0)).xyz / max(gGroundN.y, 0.2));")
      .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n  radiance *= mix(1.0, 0.06, gGroundPuddle);")
      // K90: Grabfeld/Gras matt - kein blauer Umgebungs-/Mond-Glanz, der den
      // braungruenen Albedo-Tint im flachen Kamerawinkel ueberdeckt; Weg/Plaza
      // behaelt seinen nassen Glanz (gMatte = 0).
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.indirectSpecular *= mix(1.0, 0.38, gGroundMatte) * mix(1.0, 0.05, gPath);\n  reflectedLight.directSpecular *= mix(1.0, 0.28, gGroundMatte) * mix(1.0, 0.30, gPath);")
      // Ausgebrannte Weissflaechen vermeiden (Pixel ueber 245): HDR-Kappe vor
      // ACES (3.0 linear -> ~243 sRGB), Glanz/Schatten bleiben erhalten.
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\n  gl_FragColor.rgb += diffuseColor.rgb * lfWaffenLicht(vGroundWorld, vec3(0.0, 1.0, 0.0)) * 10.0;\n  { float lfD = distance(vGroundWorld.xz, uGroundLanternPos.xz); float lfW = 1.0 - smoothstep(1.4, 4.6, lfD); float lfBounce = 1.0 - smoothstep(0.0, 9.0, lfD); gl_FragColor.rgb += vec3(0.096, 0.067, 0.030) * lfBounce; float lfL = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor.rgb = mix(vec3(lfL), gl_FragColor.rgb, mix(1.0, 1.0, lfW)); }\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.55));\n  gl_FragColor.rgb *= mix(vec3(1.0), vec3(1.12, 1.42, 0.66), gPath);")
      // K161: Weg behaelt auch im Fernnebel seinen warmen Lehmton (Nebel auf dem Weg 35 %).
      .replace("#include <fog_fragment>", "#ifdef USE_FOG\n  #ifdef FOG_EXP2\n    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );\n  #else\n    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );\n  #endif\n  fogFactor *= mix(1.0, 0.25, gPath);\n  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#endif");
  };
  mat.customProgramCacheKey = () => "ground-scan-v30-normale-k376";
  return { mat, uniforms };
}

export function loadGroundTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(url).then((t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    return t;
  });
}

/** Laedt Scan-Farbe + NRH (Normalen/Rauheit/Hoehe) in ein Bodenmaterial.
 *  Tablet: KTX2/ASTC (3 Sampler); ohne ASTC Rueckfall auf die Scan-Karten. */
export async function loadGroundScanTextures(
  mat: THREE.Material,
  tablet: boolean,
  tag = "ground",
): Promise<void> {
  const uniforms = mat.userData?.groundUniforms as GroundDetailUniforms | TabletGroundUniforms | undefined;
  if (!uniforms || typeof document === "undefined") return;
  if (tablet) {
    const rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 };
    let c: THREE.Texture | null = null;
    let nrh: THREE.Texture | null = null;
    try {
      [c, nrh] = await Promise.all([
        // K79: Farbe ist linear vorgebacken (Adreno dekodiert sRGB-ASTC nicht).
        loadAstcKtx2(`${GROUND_TEX_BASE}/moor_color.ktx2`, { ...rep, colorSpace: THREE.NoColorSpace }),
        loadAstcKtx2(`/v2/struktur/moor_nrh_leer.ktx2`, { ...rep, colorSpace: THREE.NoColorSpace }),
      ]);
    } catch {
      c = null;
      nrh = null;
    }
    let source: "ktx2" | "fallback" = "ktx2";
    if (!c || !nrh) {
      source = "fallback";
      try {
        [c, nrh] = await Promise.all([
          loadGroundTexture(`${GROUND_TEX_BASE}/moor_color.jpg`, true),
          loadGroundTexture(`/v2/struktur/moor_nrh_leer.png`, false),
        ]);
      } catch (e) {
        console.warn(`[${tag}] Tablet-Boden nicht geladen, grobe Farbe bleibt:`, e);
        return;
      }
    }
    uniforms.uGroundColor.value = c;
    uniforms.uGroundNRH.value = nrh;
    uniforms.uGroundDetail.value = 1;
    mat.userData.groundScan = { ...(mat.userData.groundScan ?? {}), relief: true, source };
    return;
  }
  try {
    const [c, nrh] = await Promise.all([
      loadGroundTexture(`${GROUND_TEX_BASE}/moor_color.jpg`, true),
      loadGroundTexture(`${GROUND_TEX_BASE}/moor_nrh.png`, false),
    ]);
    uniforms.uGroundColor.value = c;
    uniforms.uGroundNRH.value = nrh;
    uniforms.uGroundDetail.value = 1;
    mat.userData.groundScan = { ...(mat.userData.groundScan ?? {}), relief: true, source: "pc" };
  } catch (e) {
    console.warn(`[${tag}] Moor-Boden nicht geladen, grobe Karte bleibt:`, e);
  }
}
