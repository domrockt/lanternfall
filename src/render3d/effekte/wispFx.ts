/**
 * K85 (EFFEKTE): Irrlicht-Flammen um den Schaedel (wisp VFX).
 *
 * Der Wisp-Gegner ist seit FIGUREN nur noch ein schwebender Schaedel
 * (fig3d-wisp, Hoehe 0.57 m, Schwebehoehe 0.35 m). Dieses Modul setzt um jede
 * lebende Wisp-Instanz der Sim einen raeumlichen kalten Flammenmantel:
 * - Flammenkoerper: 3 gestaffelte 3D-Huellen (Kern weiss-cyan, Mitte
 *   cyan-gruen, aussen blau-gruen) als EIN InstancedMesh, im Vertex-Shader
 *   zu 4-5 duennen, unregelmaessigen Zungen um den hellen Kern verformt,
 *   additiv mit weichem Rand (kein Ring, kein Aufkleber). Folgt Position und
 *   Geschwindigkeit des Schaedels.
 * - Glut am Schaedel: kleine additive Glutpunkte (SparkSystem) steigen aus
 *   dem Schaedel/Flammenkranz und vergluehen kalt.
 * - Dunkler Aschenschweif: dunkle, kuehle Schwaden + kleine graue
 *   Ascheflocken (SmokeSystem), die hinter dem Schaedel nach oben/weg
 *   driften, den Schaedel nicht verdecken und als dunkle Rauchspur lesbar
 *   bleiben.
 * - Licht auf die Umgebung: 1 (Tablet) bzw. 2 (PC) kleine kalte Punktlichter
 *   an den naechsten Wisp-Instanzen, Intensitaet weit unter der warmen Laterne
 *   (66 cd) und ohne Schatten; der Schein leuchtet Schaedel/Boden leicht kalt.
 *
 * PC und Tablet teilen dieselbe Flammenform (gleiche Radien, Farben, Shader);
 * die Tablet-Stufe spart nur Instanzen/Partikel/Lichter. Keine Allokation im
 * Frame-Hot-Path (feste Puffer, deterministische Seeds).
 */
import * as THREE from "three";
import type { SimView } from "../mockSim";
import { heightNearest } from "../worldfield";
import { ENEMY_LIST } from "../../data";
import { FX_LIGHT_V2 } from "../fxLights";
import { SparkSystem, SmokeSystem } from "./particles";

/** Sim-Typ-Index des Irrlichts (ENEMY_LIST-Reihenfolge; Mock-Typ 1 = wisp). */
export const WISP_TYPE_INDEX = ENEMY_LIST.findIndex((e) => e.id === "wisp");

/** Geometrie-/Formwerte des Wisp-Effekts (PC und Tablet identisch). */
export const WISP_FX = {
  /** Schaedel-Hoehe/Schwebehoehe aus public/v2/figures3d/manifest.json. */
  skullHeightM: 0.57,
  skullHoverM: 0.35,
  /** GLB-Bounds y 0..0.645 -> Schaedelmitte ueber Grund (0.35 + 0.3225). */
  skullCenterM: 0.6725,
  /** Flammenzentrum leicht ueber der Schaedelmitte (Zungen steigen auf). */
  flameLiftM: 0.08,
  /** Aussenradien der Flammenzonen (etwa Schaedelgroesse, leicht breiter). */
  radiusXZ: 0.29,
  radiusY: 0.42,
  /** Staffelung der drei Huellen relativ zur Aussenform. */
  shellScale: [0.36, 0.70, 1.0] as readonly number[],
  /** Huellenhoehe relativ zur Aussenhoehe (Kern kompakter). */
  shellScaleY: [0.42, 0.80, 1.0] as readonly number[],
  /** Mittlere Anhebung je Huelle (Kern sitzt als Krone ueber dem Schaedel). */
  shellLiftM: [0.18, 0.13, 0.02] as readonly number[],
  /** Helligkeit je Huelle (additiv, Kern am hellsten). */
  shellIntensity: [1.0, 0.64, 0.60] as readonly number[],
  /** Farben linear: Kern weiss-cyan, Mitte cyan-gruen, aussen blau-gruen. */
  shellColorLow: [
    [0.42, 1.10, 1.00],
    [0.04, 0.55, 0.48],
    [0.018, 0.18, 0.34],
  ] as readonly [number, number, number][],
  shellColorHigh: [
    [1.55, 2.10, 1.98],
    [0.28, 1.32, 1.02],
    [0.06, 0.72, 0.66],
  ] as readonly [number, number, number][],
  /** Kalte Lichtfarbe fuer Umgebungsreaktion (FX-Licht-SSOT, Türkis 171°). */
  lightColor: FX_LIGHT_V2.mushroomMirror,
  /** Basisintensitaet je Wisp-Licht (cd) — Laterne hat 66 cd. */
  lightBase: 1.45,
  lightDistance: 2.7,
  /** Kleiner gemalter Kaltlicht-Fleck am Boden (Radius m, additive Stärke). */
  groundRadiusM: 0.50,
  groundIntensity: 0.46,
  /** Pulsbereich der Flamme (unregelmaessig, klein: Wisp ist klein). */
  pulseMin: 0.86,
  pulseMax: 1.14,
  /** Anlauf beim Auftauchen (s). */
  appearS: 0.38,
  /** Partikel-Lebensdauern (s). */
  emberLifeMin: 0.42,
  emberLifeMax: 0.82,
  smokeLifeMin: 1.25,
  smokeLifeMax: 1.85,
  ashLifeMin: 0.90,
  ashLifeMax: 1.45,
  /** Dunkle Aschenschweif-Farbe linear (Spielpfad linear + ACES). */
  ashSmokeColor: [0.010, 0.011, 0.014] as readonly [number, number, number],
  ashFlakeColor: [0.030, 0.032, 0.040] as readonly [number, number, number],
  /** Sichtweite: fernere Wisps bekommen keinen Effekt (Bildrand ~25 m). */
  maxDistanceM: 28,
} as const;

export interface WispFxTier {
  readonly name: "pc" | "tablet";
  readonly maxWisps: number;
  readonly emberCap: number;
  readonly tailCap: number;
  readonly emberRate: number;
  readonly smokeRate: number;
  readonly ashRate: number;
  readonly lights: number;
}

export const WISP_FX_TIERS: Readonly<Record<"pc" | "tablet", WispFxTier>> = {
  pc: {
    name: "pc",
    maxWisps: 64,
    emberCap: 420,
    tailCap: 320,
    emberRate: 20.0,
    smokeRate: 10.0,
    ashRate: 6.0,
    lights: 2,
  },
  tablet: {
    name: "tablet",
    maxWisps: 32,
    emberCap: 180,
    tailCap: 140,
    emberRate: 11.0,
    smokeRate: 5.5,
    ashRate: 3.2,
    lights: 1,
  },
};

export function wispFxTier(tablet: boolean): WispFxTier {
  return tablet ? WISP_FX_TIERS.tablet : WISP_FX_TIERS.pc;
}

/** Form-Signatur (identisch fuer PC und Tablet; nur Instanz-/Partikelzahl sinkt). */
export function wispFlameShapeSignature(tier: WispFxTier): Readonly<Record<string, string | number | boolean>> {
  return {
    primary: "instanced-3d-flame-shells",
    billboardPrimary: false,
    spatial3d: true,
    shellCount: WISP_FX.shellScale.length,
    radiusXZ: WISP_FX.radiusXZ,
    radiusY: WISP_FX.radiusY,
    skullHeightM: WISP_FX.skullHeightM,
    maxWisps: tier.maxWisps,
    lights: tier.lights,
  };
}

export function wispShapeKey(sig: Readonly<Record<string, string | number | boolean>>): string {
  const keys = Object.keys(sig).filter((k) => k !== "maxWisps" && k !== "lights").sort();
  return keys.map((k) => `${k}=${sig[k]}`).join("|");
}

/** Deterministischer Puls 0..1 aus Seed (kein RNG, kein Frame-Alloc). */
export function wispFlamePulse(time: number, seed: number): number {
  const a = Math.sin(time * 7.3 + seed * 11.7) * 0.55;
  const b = Math.sin(time * 13.1 + seed * 5.3 + 1.7) * 0.30;
  const c = Math.sin(time * 3.7 + seed * 17.9 + 0.4) * 0.15;
  const k = Math.max(-1, Math.min(1, a + b + c));
  return WISP_FX.pulseMin + (WISP_FX.pulseMax - WISP_FX.pulseMin) * (k * 0.5 + 0.5);
}

/** Kalte Lichtstaerke eines Wisp-Lichts (cd), gedeckelt unter der Laterne. */
export function wispLightLevel(time: number, seed: number): number {
  const pulse = wispFlamePulse(time, seed);
  return WISP_FX.lightBase * pulse;
}

/**
 * Waehlt bis zu `maxWisps` lebende Wisp-Slots, naechste zum Spieler zuerst
 * (ohne Allokation, deterministisch; Gleichstand per Slot-Index). Schreibt in
 * `out` und liefert die Anzahl.
 */
export function selectNearestWisps(
  sim: Pick<SimView, "type" | "x" | "z">,
  alive: number,
  maxWisps: number,
  cx: number,
  cz: number,
  out: Int32Array,
): number {
  const n = Math.min(Math.max(0, Math.floor(alive)), sim.type.length, out.length);
  const cap = Math.min(Math.max(0, Math.floor(maxWisps)), out.length);
  if (cap === 0) return 0;
  const maxD2 = WISP_FX.maxDistanceM * WISP_FX.maxDistanceM;
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (sim.type[i] !== WISP_TYPE_INDEX) continue;
    const dx = sim.x[i] - cx;
    const dz = sim.z[i] - cz;
    const d2 = dx * dx + dz * dz;
    if (!(d2 <= maxD2)) continue;
    if (count < cap) {
      out[count++] = i;
      continue;
    }
    // Voll: nur den fernsten bisher gewaehlten Slot ersetzen, wenn naeher.
    let farK = 0;
    let farD2 = -1;
    for (let k = 0; k < cap; k++) {
      const j = out[k];
      const jx = sim.x[j] - cx;
      const jz = sim.z[j] - cz;
      const jd2 = jx * jx + jz * jz;
      if (jd2 > farD2) { farD2 = jd2; farK = k; }
    }
    if (d2 < farD2) out[farK] = i;
  }
  return count;
}

const FLAME_VERT = /* glsl */ `
attribute vec3 iCenter;
attribute vec3 iScale;
attribute vec3 iVel;
attribute float iSeed;
attribute float iIntensity;
attribute float iShell;
uniform float uTime;
uniform float uPc;
varying vec3 vWorld;
varying vec3 vCenter;
varying vec3 vNrm;
varying float vSeed;
varying float vShell;
varying float vIntensity;
varying float vUp;
varying float vTongue;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float v = 0.56 * vnoise(p);
  v += 0.30 * vnoise(p * 2.07 + 3.1);
  v += 0.14 * vnoise(p * 4.13 - 1.7);
  return v;
}
// K126: 3-5 duenne, ungleich hohe/verteilte Flammenzungen um den Kern.
// Rueckgabe: x = Zungenstaerke, y = Hoehenfaktor dieser Zunge (0..1).
vec2 tongueField(float ang, float seed, float t, float count, float widthK) {
  float best = 0.0;
  float bestH = 0.5;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float lobeOn = step(fk + 0.5, count);
    float h = fract(sin(seed * 37.1 + fk * 13.7 + 0.5) * 43758.5453);
    float h2 = fract(sin(seed * 91.7 + fk * 7.3 + 1.7) * 24634.6345);
    float ca = fk * 6.2831853 / count + seed * 9.7 + (h - 0.5) * 0.55
      + sin(t * (0.55 + 0.17 * fk) + seed * 4.3 + fk * 2.1) * 0.22;
    float d = ang - ca;
    d = atan(sin(d), cos(d));
    float w = (0.10 + 0.06 * h2) * widthK;
    float l = exp(-(d * d) / (2.0 * w * w)) * lobeOn;
    if (l > best) { best = l; bestH = h; }
  }
  return vec2(best, bestH);
}

void main() {
  vec3 p = normalize(position);
  float t = uTime;
  float sp = length(iVel.xz);
  vec3 velN = sp > 1e-4 ? vec3(iVel.x / sp, 0.0, iVel.z / sp) : vec3(0.0);
  float n1 = fbm3(p * 2.7 + vec3(iSeed * 3.1, -t * 1.9, iSeed * 7.7));
  float n2 = fbm3(p * 5.4 + vec3(-t * 1.3, iSeed * 5.1, t * 0.8));
  float lick = pow(max(0.0, n1 * 0.74 + n2 * 0.50 - 0.16), 1.55);
  vec3 q = p * iScale;
  // Tropfenform: unten breiter, nach oben schmaler; Zungen ziehen nach oben.
  float upN = smoothstep(-0.45, 0.95, p.y);
  float ang = atan(p.z, p.x);
  // K126: 4-5 duenne, ungleiche Zungen um den hellen Kern; der Kern bleibt
  // kompakt, die Huellen reissen zwischen den Zungen auf.
  float coreK = 1.0 - step(0.5, iShell);
  float tCount = iShell < 1.5 ? 4.0 : 5.0;
  // K154: PC-Zungen schmaler, ungleicher hoch, mit breiteren Luecken; Tablet unveraendert.
  // PC richtet die Zungen aller Huellen an derselben Basis aus, sonst fuellen
  // die versetzten Huellen die Luecken wieder zu einem Leuchtkoerper.
  float tSeed = mix(iSeed, iSeed - iShell * 3.71, uPc);
  vec2 tf = tongueField(ang + (n1 - 0.5) * 0.55, tSeed, t, tCount, mix(1.0, 0.92, uPc));
  float tongue = tf.x;
  float tongueK = mix(smoothstep(0.10, 0.66, tongue), smoothstep(0.12, 0.64, tongue), uPc);
  float hVarT = (0.45 + 0.55 * tf.y) * (0.85 + 0.15 * fbm3(vec3(cos(ang) * 1.8, sin(ang) * 1.8, iSeed * 7.3 + t * 0.22)));
  float hVarP = (0.35 + 0.65 * tf.y) * (0.82 + 0.18 * fbm3(vec3(cos(ang) * 1.8, sin(ang) * 1.8, iSeed * 7.3 + t * 0.22)));
  float hVar = mix(hVarT, hVarP, uPc);
  float sep = smoothstep(-0.20, 0.45, p.y) * (1.0 - coreK);
  float radialT = mix(mix(1.00, 0.80, upN), mix(1.08, 0.30, upN), 1.0 - coreK);
  float radialP = mix(mix(1.00, 0.80, upN), mix(1.06, 0.34, upN), 1.0 - coreK);
  float radial = mix(radialT, radialP, uPc);
  float gapMin = mix(0.04, 0.03, uPc);
  float tongueMax = mix(1.16, 1.16, uPc);
  q.xz *= radial * mix(1.0, mix(gapMin, tongueMax, tongueK), sep);
  q.xz *= 1.0 + (n2 - 0.5) * (0.38 - 0.22 * coreK);
  // Zungenspitzen leicht nach aussen ziehen statt in einem Kegel zu verlaufen.
  vec2 dirXZ = normalize(p.xz + vec2(0.0001, 0.0001));
  q.xz += dirXZ * (upN * smoothstep(0.25, 1.0, p.y) * tongueK * 0.16 * iScale.x * (1.0 - coreK));
  q += p * (lick * 0.18 * iScale.y * (0.55 + 0.45 * coreK));
  q.y += upN * iScale.y * (coreK * 0.04 + (1.0 - coreK) * (0.05 + mix(0.85, 0.92, uPc) * tongueK * hVar));
  // K154: PC-Kern etwas kleiner und hoeher, damit der Schaedel frei bleibt.
  q *= mix(1.0, 1.0 - 0.08 * coreK, uPc);
  q.y += uPc * coreK * 0.045;
  // Schaukeln der oberen Zungen (unregelmaessig, seed-phasenversetzt).
  float swayK = smoothstep(-0.1, 1.0, p.y) * iScale.y;
  q.x += sin(t * 2.7 + iSeed * 6.1 + p.y * 2.2) * 0.070 * swayK;
  q.z += cos(t * 2.3 + iSeed * 4.7 + p.y * 2.0) * 0.055 * swayK;
  // Fahrtwind: obere Flammenteile wehen entgegen der Bewegung nach hinten.
  float trail = min(1.5, sp) * (0.10 + 0.16 * upN) * iScale.y * 0.55;
  q.xz -= velN.xz * trail;
  // Flammenmantel sitzt leicht HINTER dem Schaedel (Kamerarichtung): der
  // Schaedel bleibt lesbar, die Zungen umrahmen ihn an Seiten und Krone.
  vec3 toCam = normalize(cameraPosition - iCenter);
  vec3 center = iCenter - toCam * (0.10 + (2.0 - iShell) * 0.06);
  vec3 world = center + q;
  vWorld = world;
  vCenter = center;
  vNrm = normalize(p);
  vSeed = iSeed;
  vShell = iShell;
  vIntensity = iIntensity;
  vUp = p.y;
  vTongue = mix(1.0, tongue, 1.0 - coreK);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FLAME_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uPc;
varying vec3 vWorld;
varying vec3 vCenter;
varying vec3 vNrm;
varying float vSeed;
varying float vShell;
varying float vIntensity;
varying float vUp;
varying float vTongue;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float v = 0.56 * vnoise(p);
  v += 0.30 * vnoise(p * 2.07 + 3.1);
  v += 0.14 * vnoise(p * 4.13 - 1.7);
  return v;
}

void main() {
  vec3 nrm = normalize(vWorld - vCenter);
  vec3 viewDir = normalize(cameraPosition - vWorld);
  // Weicher Rand statt Fresnel-Ring: Dichte faellt zum Silhouettenrand auf 0.
  float facing = max(0.0, dot(nrm, viewDir));
  float soft = smoothstep(0.02, 0.50, facing);
  float softPc = smoothstep(0.0, 0.62, facing);
  float n = fbm3(vWorld * 7.5 + vec3(vSeed * 4.1, -uTime * 2.6, vSeed * 2.3));
  float n2 = fbm3(vWorld * 15.0 + vec3(-uTime * 1.2, vSeed * 5.0, uTime * 0.7));
  vec3 col;
  float dens;
  if (vShell < 0.5) {
    // Heller Kern: weiss-cyan, kompakt und ruhig.
    vec3 colT = mix(vec3(0.42, 1.10, 1.00), vec3(1.55, 2.10, 1.98), smoothstep(0.25, 0.78, n));
    float densT = soft * (0.55 + 0.45 * smoothstep(0.24, 0.72, n * 0.8 + n2 * 0.2)) * (0.68 + 0.32 * smoothstep(-0.4, 0.6, vUp));
    // K154 PC: blasser eisiger Kern, weicher, nicht ausgebrannt.
    vec3 colP = mix(vec3(0.55, 0.74, 0.92), vec3(1.15, 1.45, 1.75), smoothstep(0.30, 0.84, n));
    float densP = softPc * (0.55 + 0.38 * smoothstep(0.30, 0.78, n * 0.8 + n2 * 0.2)) * (0.64 + 0.34 * smoothstep(-0.4, 0.6, vUp));
    col = mix(colT, colP, uPc);
    dens = mix(densT, densP, uPc);
  } else if (vShell < 1.5) {
    // Mittlere Flamme: cyan-gruen mit zerrissenen Zungen.
    vec3 colT = mix(vec3(0.04, 0.55, 0.48), vec3(0.28, 1.32, 1.02), smoothstep(0.28, 0.82, n));
    float tongueMask = smoothstep(0.12, 0.50, vTongue);
    float shape = smoothstep(0.22, 0.62, n * 0.76 + n2 * 0.24 + vUp * 0.10) * tongueMask;
    float densT = soft * shape * (0.55 + 0.45 * smoothstep(-0.45, 0.55, vUp));
    // K154 PC: blaugrau gedaempft, durchscheinend, Zungen mit Luecken.
    vec3 colP = mix(vec3(0.16, 0.28, 0.40), vec3(0.46, 0.66, 0.88), smoothstep(0.28, 0.82, n));
    float tongueMaskP = smoothstep(0.18, 0.58, vTongue);
    float shapeP = smoothstep(0.20, 0.60, n * 0.74 + n2 * 0.26 + vUp * 0.12) * tongueMaskP;
    float wispP = 0.65 + 0.35 * smoothstep(0.18, 0.64, n2);
    float densP = softPc * shapeP * wispP * (0.58 + 0.40 * smoothstep(-0.45, 0.55, vUp));
    col = mix(colT, colP, uPc);
    dens = mix(densT, densP, uPc);
  } else {
    // Aussenmantel: tiefes Blau-Gruen, zerfranst (Luecken zwischen Zungen).
    vec3 colT = mix(vec3(0.018, 0.18, 0.34), vec3(0.06, 0.72, 0.66), smoothstep(0.35, 0.86, n));
    float tongueMask = smoothstep(0.12, 0.50, vTongue);
    float edge = smoothstep(0.28, 0.68, n * 0.80 + n2 * 0.20 + vUp * 0.08) * tongueMask;
    float densT = soft * edge * 0.86;
    // K154 PC: schmaler, dunklerer Aussenrand, duenne Zungen mit Luecken.
    vec3 colP = mix(vec3(0.08, 0.15, 0.25), vec3(0.28, 0.44, 0.62), smoothstep(0.35, 0.86, n));
    float tongueMaskP = smoothstep(0.20, 0.60, vTongue);
    float edgeP = smoothstep(0.24, 0.64, n * 0.78 + n2 * 0.22 + vUp * 0.10) * tongueMaskP;
    float wispP = 0.60 + 0.40 * smoothstep(0.20, 0.66, n2);
    float densP = softPc * edgeP * wispP * 0.82;
    col = mix(colT, colP, uPc);
    dens = mix(densT, densP, uPc);
  }
  float a = dens * vIntensity;
  gl_FragColor = vec4(col * a, 1.0);
}
`;

const GROUND_VERT = /* glsl */ `
attribute vec3 gCenter;
attribute float gRadius;
attribute float gSeed;
attribute float gIntensity;
varying vec2 vUv;
varying vec2 vWorldXZ;
varying float vSeed;
varying float vIntensity;
void main() {
  vec3 world = gCenter + vec3(position.x * gRadius * 2.0, 0.0, position.z * gRadius * 2.0);
  vUv = uv * 2.0 - 1.0;
  vWorldXZ = world.xz;
  vSeed = gSeed;
  vIntensity = gIntensity;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const GROUND_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec2 vWorldXZ;
varying float vSeed;
varying float vIntensity;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  // Weicher, unregelmaessiger Lichtfleck (kein Ring, keine harte Kante).
  float n = vnoise(vWorldXZ * 5.2 + vSeed * 13.7) * 0.6 + vnoise(vWorldXZ * 11.0 - vSeed * 7.1) * 0.4;
  float rr = r + (n - 0.5) * 0.26;
  float fall = 1.0 - smoothstep(0.0, 1.0, rr);
  fall *= fall;
  float edge = smoothstep(1.0, 0.72, r);
  vec3 col = mix(vec3(0.05, 0.32, 0.38), vec3(0.14, 0.72, 0.62), fall * (0.65 + 0.35 * n));
  float a = fall * edge * (0.72 + 0.28 * n) * vIntensity;
  gl_FragColor = vec4(col * a, 1.0);
}
`;

const SHELL_SEGMENTS = 32;
const SHELL_RINGS = 14;
const SLOT_CAP = 1024;

function hash01(i: number, salt = 0): number {
  const x = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export interface WispFxMetrics {
  wisps: number;
  flames: number;
  groundGlow: number;
  embers: number;
  tail: number;
  lights: number;
  maxLight: number;
}

export interface WispFxOptions {
  scene: THREE.Scene;
  tablet: boolean;
  lowResH?: () => number;
  fovDeg?: () => number;
}

export class WispVfxLayer {
  readonly group = new THREE.Group();
  readonly tier: WispFxTier;
  private readonly scene: THREE.Scene;
  private readonly lowResH: () => number;
  private readonly fovDeg: () => number;
  private readonly flameMesh: THREE.InstancedMesh;
  private readonly flameMat: THREE.ShaderMaterial;
  private readonly groundMesh: THREE.InstancedMesh;
  private readonly groundMat: THREE.ShaderMaterial;
  private readonly gCenter: Float32Array;
  private readonly gRadius: Float32Array;
  private readonly gSeed: Float32Array;
  private readonly gIntensity: Float32Array;
  private readonly embers: SparkSystem;
  private readonly tail: SmokeSystem;
  private readonly lights: THREE.PointLight[] = [];
  private readonly iCenter: Float32Array;
  private readonly iScale: Float32Array;
  private readonly iVel: Float32Array;
  private readonly iSeed: Float32Array;
  private readonly iIntensity: Float32Array;
  private readonly iShell: Float32Array;
  private readonly selected: Int32Array;
  private readonly slotInit = new Uint8Array(SLOT_CAP);
  private readonly slotType = new Int16Array(SLOT_CAP);
  private readonly slotSeed = new Float32Array(SLOT_CAP);
  private readonly slotEmberAcc = new Float32Array(SLOT_CAP);
  private readonly slotTailAcc = new Float32Array(SLOT_CAP);
  private readonly slotAshAcc = new Float32Array(SLOT_CAP);
  private readonly slotLastX = new Float32Array(SLOT_CAP);
  private readonly slotLastZ = new Float32Array(SLOT_CAP);
  private readonly rngState = { a: 0x9e3779b9 };
  private time = 0;
  private frameId = 0;
  private lightScale = 1;
  private lastMetrics: WispFxMetrics = { wisps: 0, flames: 0, groundGlow: 0, embers: 0, tail: 0, lights: 0, maxLight: 0 };
  private lightInfoCache: { x: number; y: number; z: number; intensity: number }[] = [];

  constructor(opts: WispFxOptions) {
    this.scene = opts.scene;
    this.tier = wispFxTier(opts.tablet);
    this.lowResH = opts.lowResH ?? (() => (typeof window !== "undefined" ? window.innerHeight : 720));
    this.fovDeg = opts.fovDeg ?? (() => 45);
    this.group.name = "wisp-fx";
    this.scene.add(this.group);

    const cap = this.tier.maxWisps * WISP_FX.shellScale.length;
    this.iCenter = new Float32Array(cap * 3);
    this.iScale = new Float32Array(cap * 3);
    this.iVel = new Float32Array(cap * 3);
    this.iSeed = new Float32Array(cap);
    this.iIntensity = new Float32Array(cap);
    this.iShell = new Float32Array(cap);
    this.selected = new Int32Array(this.tier.maxWisps);

    const sphere = new THREE.SphereGeometry(1, SHELL_SEGMENTS, SHELL_RINGS);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = sphere.index;
    geo.setAttribute("position", sphere.getAttribute("position"));
    geo.setAttribute("normal", sphere.getAttribute("normal"));
    geo.setAttribute("uv", sphere.getAttribute("uv"));
    geo.setAttribute("iCenter", new THREE.InstancedBufferAttribute(this.iCenter, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("iScale", new THREE.InstancedBufferAttribute(this.iScale, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("iVel", new THREE.InstancedBufferAttribute(this.iVel, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("iSeed", new THREE.InstancedBufferAttribute(this.iSeed, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("iIntensity", new THREE.InstancedBufferAttribute(this.iIntensity, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("iShell", new THREE.InstancedBufferAttribute(this.iShell, 1).setUsage(THREE.DynamicDrawUsage));
    this.flameMat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      uniforms: { uTime: { value: 0 }, uPc: { value: opts.tablet ? 0 : 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      // K154: PC-Flamme weich und blaugrau gedaempft; Tablet bleibt additiv.
      blending: THREE.AdditiveBlending,
    });
    this.flameMesh = new THREE.InstancedMesh(geo as unknown as THREE.BufferGeometry, this.flameMat, cap);
    this.flameMesh.frustumCulled = false;
    this.flameMesh.renderOrder = 6;
    this.flameMesh.name = "wisp-flames";
    this.flameMesh.count = 0;
    this.group.add(this.flameMesh);

    // Kleiner gemalter Kaltlicht-Fleck am Boden (additiv, weicher Rand).
    const gCap = this.tier.maxWisps;
    this.gCenter = new Float32Array(gCap * 3);
    this.gRadius = new Float32Array(gCap);
    this.gSeed = new Float32Array(gCap);
    this.gIntensity = new Float32Array(gCap);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    const gGeo = new THREE.InstancedBufferGeometry();
    gGeo.index = plane.index;
    gGeo.setAttribute("position", plane.getAttribute("position"));
    gGeo.setAttribute("uv", plane.getAttribute("uv"));
    gGeo.setAttribute("gCenter", new THREE.InstancedBufferAttribute(this.gCenter, 3).setUsage(THREE.DynamicDrawUsage));
    gGeo.setAttribute("gRadius", new THREE.InstancedBufferAttribute(this.gRadius, 1).setUsage(THREE.DynamicDrawUsage));
    gGeo.setAttribute("gSeed", new THREE.InstancedBufferAttribute(this.gSeed, 1).setUsage(THREE.DynamicDrawUsage));
    gGeo.setAttribute("gIntensity", new THREE.InstancedBufferAttribute(this.gIntensity, 1).setUsage(THREE.DynamicDrawUsage));
    this.groundMat = new THREE.ShaderMaterial({
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.groundMesh = new THREE.InstancedMesh(gGeo as unknown as THREE.BufferGeometry, this.groundMat, gCap);
    this.groundMesh.frustumCulled = false;
    this.groundMesh.renderOrder = 4;
    this.groundMesh.name = "wisp-ground-glow";
    this.groundMesh.count = 0;
    this.group.add(this.groundMesh);

    this.embers = new SparkSystem(this.tier.emberCap);
    this.embers.points.name = "wisp-embers";
    this.embers.points.renderOrder = 8;
    this.tail = new SmokeSystem(this.tier.tailCap);
    this.tail.points.name = "wisp-tail";
    this.tail.points.renderOrder = 5;
    this.group.add(this.embers.points, this.tail.points);

    for (let i = 0; i < this.tier.lights; i++) {
      const l = new THREE.PointLight(WISP_FX.lightColor, 0, WISP_FX.lightDistance, 2);
      l.castShadow = false;
      l.layers.enable(1);
      this.group.add(l);
      this.lights.push(l);
    }
  }

  private rand(): number {
    let a = this.rngState.a;
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    this.rngState.a = a;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Setzt die Effekt-Ebene sichtbar/unsichtbar (A/B-Beleg; Licht folgt). */
  setVisible(v: boolean): boolean {
    this.group.visible = v;
    return this.group.visible;
  }

  /** Skaliert nur die Umgebungs-Lichter (Einzelabschaltung Beleg). */
  setLightScale(k: number): number {
    this.lightScale = Number.isFinite(k) ? Math.max(0, k) : 1;
    return this.lightScale;
  }

  clear(): void {
    this.embers.clear();
    this.tail.clear();
    this.flameMesh.count = 0;
    this.groundMesh.count = 0;
    for (const l of this.lights) l.intensity = 0;
    this.lastMetrics = { wisps: 0, flames: 0, groundGlow: 0, embers: 0, tail: 0, lights: 0, maxLight: 0 };
  }

  metrics(): WispFxMetrics {
    return { ...this.lastMetrics };
  }

  lightInfo(): { x: number; y: number; z: number; intensity: number }[] {
    return this.lightInfoCache.map((v) => ({ ...v }));
  }

  update(dt: number, camera: THREE.Camera, sim: SimView, alive: number): void {
    this.time += dt;
    this.frameId++;
    this.flameMat.uniforms.uTime.value = this.time;
    const pointScale = (this.lowResH() * 0.5 / Math.tan((this.fovDeg() * Math.PI) / 360)) * 1.45;
    this.embers.setPointScale(pointScale);
    this.tail.setPointScale(pointScale);

    const maxW = this.tier.maxWisps;
    const nW = selectNearestWisps(sim, alive, maxW, sim.playerX, sim.playerZ, this.selected);
    const shells = WISP_FX.shellScale.length;
    let inst = 0;
    let groundInst = 0;
    let emberCount = 0;
    let lightCount = 0;
    let maxLight = 0;

    // Fuer die Lichter die zwei naechsten Wisp-Slots bestimmen (ohne Alloc).
    let near0 = -1, near1 = -1, d0 = Infinity, d1 = Infinity;
    for (let k = 0; k < nW; k++) {
      const i = this.selected[k];
      const dx = sim.x[i] - sim.playerX;
      const dz = sim.z[i] - sim.playerZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < d0) { d1 = d0; near1 = near0; d0 = d2; near0 = i; }
      else if (d2 < d1) { d1 = d2; near1 = i; }
    }
    for (const l of this.lights) l.intensity = 0;
    this.lightInfoCache.length = this.lights.length;

    // Kamerarichtung (XZ) fuer die Glut: Glutpunkte bevorzugt auf der
    // sichtbaren Schaedelhaelfte, damit sie nicht hinter dem Schaedel liegen.
    const camDx = camera.position.x - sim.playerX;
    const camDz = camera.position.z - sim.playerZ;
    const camLen = Math.hypot(camDx, camDz) || 1;
    const camNx = camDx / camLen;
    const camNz = camDz / camLen;

    for (let k = 0; k < nW; k++) {
      const i = this.selected[k];
      if (i >= SLOT_CAP) continue;
      const type = sim.type[i];
      if (!this.slotInit[i] || this.slotType[i] !== type) {
        this.slotInit[i] = 1;
        this.slotType[i] = type;
        this.slotSeed[i] = hash01(i, 1);
        this.slotEmberAcc[i] = hash01(i, 2);
        this.slotTailAcc[i] = hash01(i, 3);
        this.slotAshAcc[i] = hash01(i, 4);
        this.slotLastX[i] = sim.x[i];
        this.slotLastZ[i] = sim.z[i];
      } else if (Math.abs(sim.x[i] - this.slotLastX[i]) > 2.5 || Math.abs(sim.z[i] - this.slotLastZ[i]) > 2.5) {
        // Recycled/teleportierter Slot: neu initialisieren, nicht nachziehen.
        this.slotEmberAcc[i] = 0;
        this.slotTailAcc[i] = 0;
        this.slotAshAcc[i] = 0;
        this.slotLastX[i] = sim.x[i];
        this.slotLastZ[i] = sim.z[i];
      }
      this.slotLastX[i] = sim.x[i];
      this.slotLastZ[i] = sim.z[i];

      const x = sim.x[i];
      const z = sim.z[i];
      const gy = heightNearest(x, z);
      const cy = gy + WISP_FX.skullCenterM + WISP_FX.flameLiftM;
      const vx = Number.isFinite(sim.vx?.[i]) ? sim.vx[i] : 0;
      const vz = Number.isFinite(sim.vz?.[i]) ? sim.vz[i] : 0;
      const age = sim.spawnAge ? sim.spawnAge[i] : 999;
      const appear = Number.isFinite(age)
        ? Math.max(0, Math.min(1, age / WISP_FX.appearS))
        : 1;
      const appearE = appear * appear * (3 - 2 * appear);
      if (appearE <= 0.001) continue;
      const seed = this.slotSeed[i];
      const pulse = wispFlamePulse(this.time, seed) * (0.92 + 0.16 * seed);
      const sizeK = (0.94 + 0.12 * seed) * appearE;

      // --- Flammen-Huellen ---
      for (let s = 0; s < shells; s++) {
        if (inst >= maxW * shells) break;
        const o = inst * 3;
        this.iCenter[o] = x;
        this.iCenter[o + 1] = cy + WISP_FX.shellLiftM[s] * appearE;
        this.iCenter[o + 2] = z;
        this.iScale[o] = WISP_FX.radiusXZ * WISP_FX.shellScale[s] * sizeK;
        this.iScale[o + 1] = WISP_FX.radiusY * WISP_FX.shellScaleY[s] * sizeK;
        this.iScale[o + 2] = WISP_FX.radiusXZ * WISP_FX.shellScale[s] * sizeK;
        this.iVel[o] = vx;
        this.iVel[o + 1] = 0;
        this.iVel[o + 2] = vz;
        this.iSeed[inst] = seed + s * 3.71;
        this.iIntensity[inst] = WISP_FX.shellIntensity[s] * pulse * appearE;
        this.iShell[inst] = s;
        inst++;
      }

      // --- Kleiner Kaltlicht-Fleck am Boden ---
      if (groundInst < this.tier.maxWisps) {
        const go = groundInst * 3;
        this.gCenter[go] = x;
        this.gCenter[go + 1] = gy + 0.035;
        this.gCenter[go + 2] = z;
        this.gRadius[groundInst] = WISP_FX.groundRadiusM * (0.94 + 0.12 * seed) * appearE;
        this.gSeed[groundInst] = seed;
        this.gIntensity[groundInst] = WISP_FX.groundIntensity * pulse * appearE;
        groundInst++;
      }

      // --- Glut am Schaedel ---
      this.slotEmberAcc[i] += dt * this.tier.emberRate * appearE;
      while (this.slotEmberAcc[i] >= 1) {
        this.slotEmberAcc[i] -= 1;
        const a = this.rand() * Math.PI * 2;
        const rad = 0.07 + this.rand() * 0.20;
        const ex = x + Math.cos(a) * rad + camNx * 0.16;
        const ez = z + Math.sin(a) * rad + camNz * 0.16;
        const ey = gy + WISP_FX.skullHoverM + 0.06 + this.rand() * 0.54;
        const hot = this.rand();
        // K154: PC-Funken kalt blau-weiss statt gruen-gelb; Tablet unveraendert.
        const pcCold = this.tier.name === "pc";
        this.embers.spawn(
          ex, ey, ez,
          vx * 0.30 + Math.cos(a) * (0.10 + this.rand() * 0.24) + camNx * 0.08,
          0.22 + this.rand() * 0.50,
          vz * 0.30 + Math.sin(a) * (0.10 + this.rand() * 0.24) + camNz * 0.08,
          WISP_FX.emberLifeMin + this.rand() * (WISP_FX.emberLifeMax - WISP_FX.emberLifeMin),
          0.048 + this.rand() * 0.038,
          pcCold ? 0.34 + hot * 0.26 : 0.10 + hot * 0.30,
          pcCold ? 0.60 + hot * 0.36 : 0.74 + hot * 0.76,
          pcCold ? 0.82 + hot * 0.26 : 0.62 + hot * 0.72,
          -0.55, 1.7,
        );
      }

      // --- Dunkler Aschenschweif hinter dem Schaedel, nach oben/weg ---
      this.slotTailAcc[i] += dt * this.tier.smokeRate * appearE;
      while (this.slotTailAcc[i] >= 1) {
        this.slotTailAcc[i] -= 1;
        const lat = (this.rand() - 0.5) * 0.20;
        const back = 0.18 + this.rand() * 0.16;
        const sx = x - camNx * back - vx * 0.08 - camNz * lat;
        const sz = z - camNz * back - vz * 0.08 + camNx * lat;
        const sy = cy + 0.16 + this.rand() * 0.22;
        this.tail.spawn(
          sx, sy, sz,
          -vx * 0.30 - camNx * (0.22 + this.rand() * 0.18) - camNz * lat * 0.5,
          0.45 + this.rand() * 0.35,
          -vz * 0.30 - camNz * (0.22 + this.rand() * 0.18) + camNx * lat * 0.5,
          WISP_FX.smokeLifeMin + this.rand() * (WISP_FX.smokeLifeMax - WISP_FX.smokeLifeMin),
          0.18 + this.rand() * 0.08, 0.42 + this.rand() * 0.23,
          WISP_FX.ashSmokeColor[0], WISP_FX.ashSmokeColor[1], WISP_FX.ashSmokeColor[2],
          0.72 + this.rand() * 0.12,
        );
      }
      this.slotAshAcc[i] += dt * this.tier.ashRate * appearE;
      while (this.slotAshAcc[i] >= 1) {
        this.slotAshAcc[i] -= 1;
        const lat = (this.rand() - 0.5) * 0.22;
        const back = 0.16 + this.rand() * 0.14;
        const ax = x - camNx * back - vx * 0.10 - camNz * lat;
        const az = z - camNz * back - vz * 0.10 + camNx * lat;
        const ay = cy + 0.15 + this.rand() * 0.24;
        this.tail.spawn(
          ax, ay, az,
          -vx * 0.30 - camNx * (0.18 + this.rand() * 0.16) - camNz * lat * 0.5,
          0.38 + this.rand() * 0.32,
          -vz * 0.30 - camNz * (0.18 + this.rand() * 0.16) + camNx * lat * 0.5,
          WISP_FX.ashLifeMin + this.rand() * (WISP_FX.ashLifeMax - WISP_FX.ashLifeMin),
          0.034 + this.rand() * 0.026, 0.020,
          WISP_FX.ashFlakeColor[0], WISP_FX.ashFlakeColor[1], WISP_FX.ashFlakeColor[2],
          0.82,
        );
      }

      // --- Umgebungslicht (nur naechste Wisps) ---
      if (i === near0 || i === near1) {
        const li = lightCount < this.lights.length ? lightCount : -1;
        if (li >= 0) {
          const l = this.lights[li];
          const level = wispLightLevel(this.time, seed) * appearE * this.lightScale;
          l.position.set(x, cy - 0.04, z);
          l.intensity = level;
          if (level > maxLight) maxLight = level;
          this.lightInfoCache[li] = { x, y: cy - 0.04, z, intensity: level };
          lightCount++;
        }
      }
    }

    for (let li = lightCount; li < this.lights.length; li++) {
      this.lights[li].intensity = 0;
      this.lightInfoCache[li] = { x: 0, y: 0, z: 0, intensity: 0 };
    }

    this.flameMesh.count = inst;
    const geo = this.flameMesh.geometry as THREE.InstancedBufferGeometry;
    if (inst > 0) {
      (geo.attributes.iCenter as THREE.InstancedBufferAttribute).needsUpdate = true;
      (geo.attributes.iScale as THREE.InstancedBufferAttribute).needsUpdate = true;
      (geo.attributes.iVel as THREE.InstancedBufferAttribute).needsUpdate = true;
      (geo.attributes.iSeed as THREE.InstancedBufferAttribute).needsUpdate = true;
      (geo.attributes.iIntensity as THREE.InstancedBufferAttribute).needsUpdate = true;
      (geo.attributes.iShell as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
    this.groundMesh.count = groundInst;
    const gGeo = this.groundMesh.geometry as THREE.InstancedBufferGeometry;
    if (groundInst > 0) {
      (gGeo.attributes.gCenter as THREE.InstancedBufferAttribute).needsUpdate = true;
      (gGeo.attributes.gRadius as THREE.InstancedBufferAttribute).needsUpdate = true;
      (gGeo.attributes.gSeed as THREE.InstancedBufferAttribute).needsUpdate = true;
      (gGeo.attributes.gIntensity as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
    this.embers.update(dt);
    this.tail.update(dt);
    emberCount = this.embers.count;
    this.lastMetrics = {
      wisps: nW,
      flames: inst,
      groundGlow: groundInst,
      embers: emberCount,
      tail: this.tail.count,
      lights: lightCount,
      maxLight,
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    const geo = this.flameMesh.geometry;
    geo.dispose();
    this.flameMat.dispose();
    this.groundMesh.geometry.dispose();
    this.groundMat.dispose();
    this.embers.dispose();
    this.tail.dispose();
    for (const l of this.lights) {
      l.removeFromParent();
      l.dispose();
    }
    this.lights.length = 0;
  }
}
