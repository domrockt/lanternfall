/**
 * KARTE K376: Bodenmaterial nach Neigung und Hoehe.
 * Vertex-Attribut aGelaende = (Boeschung 0..1, Hoehe m, Senke/Schlamm 0..1,
 * Graskante oben 0..1), im Bodennetz aus Hoehenkarte/Normale berechnet.
 * Der Fragment-Einschub faerbt:
 *  - Boeschung: nackte dunkle Erde mit Wurzeln und einzelnen Steinen
 *  - obere Kante: Gras haengt 10-20 cm ueber (Graskante)
 *  - Kuppe (hoch, flach): kurzes fahles Gras
 *  - Senke SW: nasser dunkler Schlamm mit Pfuetzen
 * Keine neuen Texturzugriffe (alles prozedural aus Weltkoordinaten).
 */

import { k489Alt } from "../shaderAlt";

export const GELAENDE_BOESCHUNG_START_DEG = 13;
export const GELAENDE_BOESCHUNG_VOLL_DEG = 22;

export function gelaendeVertexDecl(): string {
  return /* glsl */ `
attribute vec4 aGelaende;
varying vec4 vGelaende;
`;
}

export function gelaendeVertexAssign(): string {
  return "vGelaende = aGelaende;";
}

/** K376 R1: Unregelmaessiges Rauschwerk (Wert-Rauschen, 3 gedrehte Oktaven,
 *  keine periodischen sin-Produkte, kein Texturzugriff). */
export function gelaendeNoiseGlsl(): string {
  return /* glsl */ `
float gHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.45);
  return fract(p.x * p.y);
}
float gNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = gHash21(i);
  float b = gHash21(i + vec2(1.0, 0.0));
  float c = gHash21(i + vec2(0.0, 1.0));
  float d = gHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float gFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    s += a * gNoise2(p);
    p = m * p * 2.07 + vec2(19.3, 7.1);
    a *= 0.5;
  }
  return s / 0.875;
}
`;
}

export function gelaendeMaterialGlsl(pc: boolean): string {
  const p = pc ? "gwp" : "wp";
  // K489: Auf flachem Boden (keine Boeschung/Kante/Kuppe/Senke) sind alle
  // Rauschterme mit 0 multipliziert; der Block wird dann uebersprungen
  // (gleiches Bild, spart 6 fBm/Noise-Auswertungen je Pixel).
  if (k489Alt()) {
    return /* glsl */ `
  {
    // K376 R1: Material nach Neigung/Hoehe (Boeschung, Graskante, Kuppe, Senke).
    // Alle Variation aus unregelmaessigem Wert-Rauschen in Weltkoordinaten,
    // keine periodischen sin-Muster, keine Texturzugriffe.
    float gSlope = clamp(vGelaende.x, 0.0, 1.0);
    float gY = vGelaende.y;
    float gMud = clamp(vGelaende.z, 0.0, 1.0);
    float gRim = clamp(vGelaende.w, 0.0, 1.0);
    float gN1 = gFbm(${p} * 0.58 + vec2(3.1, 7.7));
    float gN2 = gFbm(${p} * 1.37 + vec2(11.3, 4.2));
    float gN3 = gNoise2(${p} * 5.3 + vec2(2.0, 5.0));
    // --- Boeschung: nackte dunkle Erde mit Bodentextur-Rest, Wurzeln, Steinen
    vec3 gEarth = mix(col, col * vec3(0.62, 0.50, 0.38), 0.72) * (0.84 + 0.34 * gN1);
    gEarth *= 0.92 + 0.16 * gN2;
    float gRidge = 1.0 - abs(2.0 * gNoise2(${p} * 0.82 + vec2(2.3, 8.1)) - 1.0);
    float gRoot = smoothstep(0.86, 0.97, gRidge) * (0.45 + 0.55 * gN1);
    gEarth *= mix(1.0, 0.42, gRoot);
    float gStoneN = gFbm(${p} * 1.9 + vec2(4.0, 12.0));
    float gStone = smoothstep(0.66, 0.74, gStoneN) * (0.55 + 0.45 * gN2);
    // K394: Steine in der Erde dunkel wie die uebrigen Steine (linear ~0.036,
    // knapp ueber der Erde; Hanglicht multipliziert danach beide gleich).
    // Das alte 0.27 linear las sich auf Mondhaengen als weisse Flecken.
    vec3 gStoneCol = vec3(0.036, 0.034, 0.030) * (0.74 + 0.38 * gN3);
    gEarth = mix(gEarth, gStoneCol, clamp(gStone * 0.78, 0.0, 1.0));
    col = mix(col, gEarth, gSlope);
    // --- Graskante oben: Gras haengt 10-20 cm unregelmaessig ueber die Boeschung
    float gLip = smoothstep(0.30, 0.72, gRim) * (0.68 + 0.32 * gN2);
    vec3 gLipCol = mix(col, col * vec3(0.72, 0.98, 0.52), 0.65) * (0.88 + 0.22 * gN1);
    col = mix(col, gLipCol, clamp(gLip, 0.0, 1.0) * 0.88);
    // --- Kuppe: kurzes fahles Gras (hoch und flach), weiche Flecken statt Salz
    float gCrest = smoothstep(0.55, 1.15, gY) * (1.0 - smoothstep(0.12, 0.45, gSlope));
    float gLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    // K394: fahles Kuppengras gedeckt und moosgruen halten; das alte
    // 1.42/1.38/1.02 auf helle Scanstuecke las sich als weisse Flecken
    // (Tor Nord rechts/links, Grabfeld NW oben).
    vec3 gPale = mix(vec3(gLum), col, 0.62) * vec3(0.94, 1.04, 0.74);
    gPale *= 0.86 + 0.20 * gN1 + 0.06 * gN2;
    col = mix(col, gPale, gCrest * 0.58);
    // --- Senke SW: nasser dunkler Schlamm mit unregelmaessigen Pfuetzen
    float gMudCol = clamp(gMud, 0.0, 1.0);
    vec3 gMudAlbedo = col * vec3(0.30, 0.26, 0.22) * (0.82 + 0.30 * gN1);
    float gPudN = gFbm(${p} * 0.43 + vec2(13.0, 2.0));
    float gPud = smoothstep(0.52, 0.62, gPudN) * gMudCol;
    gMudAlbedo = mix(gMudAlbedo, vec3(0.032, 0.040, 0.045), gPud * 0.92);
    col = mix(col, gMudAlbedo, gMudCol * 0.94);
    ${pc ? `gGroundRough = mix(gGroundRough, 0.94, gSlope);
    gGroundRough = mix(gGroundRough, 0.32, gPud);
    gGroundMatte = max(gGroundMatte, max(gSlope * 0.90, gMudCol * 0.62));
    gGroundMatte = max(gGroundMatte, gPud * 0.92);
    gGroundN = normalize(mix(gGroundN, vec3(0.0, 1.0, 0.0), gPud * 0.92));` : `N = normalize(mix(N, vec3(0.0, 1.0, 0.0), gPud * 0.92));
    puddle = max(puddle, gPud);`}
  }
`;
  }
  return /* glsl */ `
  {
    // K376 R1: Material nach Neigung/Hoehe (Boeschung, Graskante, Kuppe, Senke).
    // Alle Variation aus unregelmaessigem Wert-Rauschen in Weltkoordinaten,
    // keine periodischen sin-Muster, keine Texturzugriffe.
    float gSlope = clamp(vGelaende.x, 0.0, 1.0);
    float gY = vGelaende.y;
    float gMudCol = clamp(vGelaende.z, 0.0, 1.0);
    float gRim = clamp(vGelaende.w, 0.0, 1.0);
    float gCrest = smoothstep(0.55, 1.15, gY) * (1.0 - smoothstep(0.12, 0.45, gSlope));
    float gPud = 0.0;
    if (max(max(gSlope, gRim), max(gCrest, gMudCol)) > 0.0001) {
      float gN1 = gFbm(${p} * 0.58 + vec2(3.1, 7.7));
      float gN2 = gFbm(${p} * 1.37 + vec2(11.3, 4.2));
      float gN3 = gNoise2(${p} * 5.3 + vec2(2.0, 5.0));
      // --- Boeschung: nackte dunkle Erde mit Bodentextur-Rest, Wurzeln, Steinen
      vec3 gEarth = mix(col, col * vec3(0.62, 0.50, 0.38), 0.72) * (0.84 + 0.34 * gN1);
      gEarth *= 0.92 + 0.16 * gN2;
      float gRidge = 1.0 - abs(2.0 * gNoise2(${p} * 0.82 + vec2(2.3, 8.1)) - 1.0);
      float gRoot = smoothstep(0.86, 0.97, gRidge) * (0.45 + 0.55 * gN1);
      gEarth *= mix(1.0, 0.42, gRoot);
      float gStoneN = gFbm(${p} * 1.9 + vec2(4.0, 12.0));
      float gStone = smoothstep(0.66, 0.74, gStoneN) * (0.55 + 0.45 * gN2);
      // K394: Steine in der Erde dunkel wie die uebrigen Steine (linear ~0.036,
      // knapp ueber der Erde; Hanglicht multipliziert danach beide gleich).
      // Das alte 0.27 linear las sich auf Mondhaengen als weisse Flecken.
      vec3 gStoneCol = vec3(0.036, 0.034, 0.030) * (0.74 + 0.38 * gN3);
      gEarth = mix(gEarth, gStoneCol, clamp(gStone * 0.78, 0.0, 1.0));
      col = mix(col, gEarth, gSlope);
      // --- Graskante oben: Gras haengt 10-20 cm unregelmaessig ueber die Boeschung
      float gLip = smoothstep(0.30, 0.72, gRim) * (0.68 + 0.32 * gN2);
      vec3 gLipCol = mix(col, col * vec3(0.72, 0.98, 0.52), 0.65) * (0.88 + 0.22 * gN1);
      col = mix(col, gLipCol, clamp(gLip, 0.0, 1.0) * 0.88);
      // --- Kuppe: kurzes fahles Gras (hoch und flach), weiche Flecken statt Salz
      float gLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // K394: fahles Kuppengras gedeckt und moosgruen halten; das alte
      // 1.42/1.38/1.02 auf helle Scanstuecke las sich als weisse Flecken
      // (Tor Nord rechts/links, Grabfeld NW oben).
      vec3 gPale = mix(vec3(gLum), col, 0.62) * vec3(0.94, 1.04, 0.74);
      gPale *= 0.86 + 0.20 * gN1 + 0.06 * gN2;
      col = mix(col, gPale, gCrest * 0.58);
      // --- Senke SW: nasser dunkler Schlamm mit unregelmaessigen Pfuetzen
      vec3 gMudAlbedo = col * vec3(0.30, 0.26, 0.22) * (0.82 + 0.30 * gN1);
      float gPudN = gFbm(${p} * 0.43 + vec2(13.0, 2.0));
      gPud = smoothstep(0.52, 0.62, gPudN) * gMudCol;
      gMudAlbedo = mix(gMudAlbedo, vec3(0.032, 0.040, 0.045), gPud * 0.92);
      col = mix(col, gMudAlbedo, gMudCol * 0.94);
    }
    ${pc ? `gGroundRough = mix(gGroundRough, 0.94, gSlope);
    gGroundRough = mix(gGroundRough, 0.32, gPud);
    gGroundMatte = max(gGroundMatte, max(gSlope * 0.90, gMudCol * 0.62));
    gGroundMatte = max(gGroundMatte, gPud * 0.92);
    gGroundN = normalize(mix(gGroundN, vec3(0.0, 1.0, 0.0), gPud * 0.92));` : `N = normalize(mix(N, vec3(0.0, 1.0, 0.0), gPud * 0.92));
    puddle = max(puddle, gPud);`}
  }
`;
}

/** K376 Schritt 3: Hanglicht-Attribut aHang = (Mondseite -1..1, Neigung 0..1,
 *  Hangfuss 0..1, Kante 0..1). */
export function hangVertexDecl(): string {
  return /* glsl */ `
attribute vec4 aHang;
varying vec4 vHang;
`;
}

export function hangVertexAssign(): string {
  return "vHang = aHang;";
}

export function hangLightGlsl(): string {
  return /* glsl */ `
  {
    // K376: Hanglicht in die Bodenfarbe gebacken. Mondseite hell, Rueckseite
    // dunkel; Umgebungslicht mit der Neigung abschwaechen; Hangfuss 25 %
    // dunkler, Kante 15 % heller (Werte exakt im Faktor).
    float gHangSide = clamp(vHang.x, -1.0, 1.0);
    float gHangSlope = clamp(vHang.y, 0.0, 1.0);
    float gHangFoot = clamp(vHang.z, 0.0, 1.0);
    float gHangEdge = clamp(vHang.w, 0.0, 1.0);
    // K491: Mondseite rund +10 % sichtbar (Koeffizient 10 -> 12, Kappung
    // 6.0 -> 7.5), Rueckseite rund -8 % (0.42 -> 0.35); die alte Kappung
    // 0.42/6.0 sattigte beide Seiten, nach K161 fehlte der Abstand auf den
    // 5 Haengen (gruft/teichufer < 1,65). Ebene bleibt 1.0.
    float gHang = (1.0 + 12.00 * gHangSide)
                * (1.0 - 0.22 * gHangSlope)
                * (1.0 - 0.25 * gHangFoot)
                * (1.0 + 0.15 * gHangEdge);
    col *= clamp(gHang, 0.35, 7.5);
  }
`;
}
