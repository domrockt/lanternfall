/**
 * Feuerball als raumliches Raymarch-Volumen (K26, Technik a).
 *
 * Der Primärkoerper ist KEIN flaches Billboard: eine Kugel-Begrenzung um Kopf
 * und Flammenzungen, in der ein Fragment-Shader den Sehstrahl 10-16 Schritte
 * weit durch ein 3D-Flammenfeld marschiert:
 * - Flug: Kugel mit hellgelbweissem Kern (40 % des Durchmessers), orangem
 *   Mantel und dunkelrot ausgefranstem Rand; 7 Flammenzungen reissen nach
 *   hinten oben ab. Das Rauschen stroemt mit 2,6 m/s durch das Volumen.
 * - Einschlag: Flammensaeule 1,2 m hoch.
 * - Nachbrennen/Brennen: einzelne Flammen am Boden.
 * PC und Tablet nutzen denselben Shader; die Tablet-Stufe senkt nur Schritte/
 * Oktaven (gleiche Form).
 */
import * as THREE from "three";
import type { EffectTier } from "./model";
import { SPELL_FX } from "./model";
import { FlameShellSystem } from "./fireShell";

export type FireTech = "raymarch" | "shells" | "hybrid";

const TONGUES = SPELL_FX.fireball.tongues;

function buildFireMaterial(tier: EffectTier): THREE.ShaderMaterial {
  const frag = /* glsl */ `
precision highp float;
#define STEPS ${tier.raymarchSteps}
#define OCTAVES ${tier.noiseOctaves}
#define TONGUES ${TONGUES}
uniform vec3 uHead;
uniform vec3 uDir;
uniform vec3 uBoundCenter;
uniform float uBoundR;
uniform float uHeadR;
uniform float uTailLen;
uniform float uKind;
uniform float uSeed;
uniform float uTime;
uniform float uIntensity;
uniform float uPhoenix;
uniform vec3 uTBase[TONGUES];
uniform vec3 uTDir[TONGUES];
uniform vec3 uTMeta[TONGUES];
varying vec3 vWorldPos;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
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
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}
float fbm3(vec3 p) {
  float v = 0.0;
  float amp = 0.56;
  for (int i = 0; i < OCTAVES; i++) {
    v += amp * vnoise(p);
    p = p * 2.03 + vec3(3.1, -1.7, 2.3);
    amp *= 0.48;
  }
  return v;
}
float fbm2(vec3 p) {
  return 0.58 * vnoise(p) + 0.28 * vnoise(p * 2.03 + vec3(3.1, -1.7, 2.3));
}

// Farbrampe nach Temperatur (K438): dunkelrot (aussen, durchscheinend) ->
// rot -> orange -> gelb -> hellgelb nur im innersten Drittel. Keine HDR-Werte
// weit ueber 1, sonst brennt das additive Volumen zu einer flachen gelben
// Scheibe aus (K438-Ursache).
vec3 fireRamp(float temp) {
  vec3 deep = vec3(0.26, 0.016, 0.003);
  vec3 red = vec3(0.68, 0.070, 0.008);
  vec3 orange = vec3(1.22, 0.36, 0.035);
  vec3 yellow = vec3(1.46, 0.96, 0.32);
  vec3 lightYellow = vec3(1.68, 1.40, 0.78);
  vec3 col = mix(deep, red, smoothstep(0.08, 0.30, temp));
  col = mix(col, orange, smoothstep(0.28, 0.54, temp));
  col = mix(col, yellow, smoothstep(0.54, 0.80, temp));
  col = mix(col, lightYellow, smoothstep(0.84, 1.0, temp));
  return col;
}

// Liefert (Dichte, Temperatur 0..1) fuer einen Raumpunkt p.
vec2 field(vec3 p, vec3 F, vec3 U, vec3 S, vec3 np, float n1, float n2) {
  vec3 q = p - uHead;
  if (uKind < 0.5) {
    // --- Flug: Kugel + 7 Flammenzungen nach hinten oben ---
    float R = uHeadR;
    float rad = length(q);
    float edgeR = R * (0.90 + 0.22 * n1 + 0.14 * n2);
    float headMask = smoothstep(edgeR, edgeR * 0.55, rad);
    float coreR = R * 0.48 * (0.86 + 0.24 * n2);
    float core = smoothstep(coreR * 1.30, coreR * 0.42, rad) * headMask;
    float mid = smoothstep(R * 0.84, R * 0.38, rad) * headMask;
    float temp = headMask * mix(0.12, 0.28, smoothstep(edgeR, edgeR * 0.45, rad));
    temp = max(temp, mid * 0.38);
    temp = max(temp, core * 0.92);
    float rimFade = smoothstep(edgeR, edgeR * 0.72, rad);
    float dens = headMask * (0.32 + 0.36 * rimFade) * (0.76 + 0.34 * n2) + core * 0.28;
    // K452 Phoenixschwarm: Vogelform aus der Draufsicht (Kopf/Koerper,
    // zwei zurueckgestreifte Schwingen, Schweiffaecher). Gleiche Shader-
    // familie wie der Glutfunke, nur die Silhouette traegt die Fluegel.
    if (uPhoenix > 0.5) {
      vec3 toCamP = normalize(cameraPosition - uHead);
      vec3 RtP = cross(F, toCamP);
      RtP = length(RtP) > 0.001 ? normalize(RtP) : S;
      float lat = dot(q, RtP);
      float fwd = dot(q, F);
      float bs = clamp((0.12 - fwd) / 0.72, 0.0, 1.0);
      float bf = 0.12 - 0.72 * bs;
      float bd = sqrt(lat * lat + (fwd - bf) * (fwd - bf));
      float br = R * mix(1.02, 0.34, bs) * (0.86 + 0.26 * n2);
      float bodyM = smoothstep(br, br * 0.30, bd);
      float bodyD = bodyM * (0.62 + 0.34 * n2);
      float bodyT = bodyM * mix(0.42, 0.20, bs);
      float W = uTailLen * 0.70;
      float wingD = 0.0;
      float wingT = 0.0;
      for (int sd = -1; sd <= 1; sd += 2) {
        float w = lat * float(sd);
        float wn = clamp(w / W, 0.0, 1.0);
        float chord = mix(0.27, 0.055, wn) * (0.60 + 0.75 * n2);
        float centerF = -0.04 - 0.80 * w;
        float feather = 0.72 + 0.28 * smoothstep(0.25, 0.75, n1);
        float wm = smoothstep(chord, chord * 0.18, abs(fwd - centerF));
        wm *= smoothstep(W, W * 0.82, w) * smoothstep(-0.03, 0.07, w);
        wm *= feather * smoothstep(0.18, 0.58, n1 * 0.72 + n2 * 0.44);
        wingD = max(wingD, wm * 1.02);
        wingT = max(wingT, wm * mix(0.30, 0.10, wn));
      }
      dens = max(dens, max(bodyD, wingD)) * 0.38;
      temp = max(temp, max(bodyT, wingT));
    }
    // Flammenzungen: 7 Laengen um den Kopf verteilt (Basen/Richtungen als
    // Uniforms vorberechnet, keine Trigonometrie je Sample); Wellung ueber
    // das stroemende Rauschen.
    float tdens = 0.0;
    float theat = 0.0;
    // K452: durchgehender Schweifkern direkt hinter dem Kopf (0,8-1,1 m,
    // ausgefranst), damit der Marsch den Schweif nicht zwischen Stichproben
    // verliert.
    float fwdQ = dot(q, F);
    if (fwdQ < R * 0.25) {
      float fs = clamp(-fwdQ / max(uTailLen, 0.10), 0.0, 1.0);
      vec3 qr = q - F * fwdQ;
      float tdist = length(qr);
      float trR = R * mix(0.98, 0.34, fs) * (0.78 + 0.38 * n1);
      float tm = smoothstep(trR, trR * 0.22, tdist);
      tm *= smoothstep(-0.02, 0.06, fs) * (1.0 - smoothstep(0.90, 1.0, fs));
      tm *= 0.60 + 0.40 * smoothstep(0.18, 0.62, n1 * 0.6 + n2 * 0.5);
      tdens = max(tdens, tm * (0.72 - 0.10 * fs));
      theat = max(theat, tm * mix(0.28, 0.10, fs));
    }
    if (dot(q, F) < R * 0.35 && rad > coreR * 0.80) {
      // Zungenfaecher in der Kamerabildebene um die Flugachse: so bleiben
      // alle 7 Zungen als einzelne, nach hinten auslaufende Flammenzungen
      // lesbar (der Volumenkoerper bleibt raumlich, kein Billboard).
      vec3 toCam = normalize(cameraPosition - uHead);
      vec3 Rt = cross(F, toCam);
      Rt = length(Rt) > 0.001 ? normalize(Rt) : S;
      vec3 Ut = normalize(cross(Rt, F));
      vec3 curl = (Ut * (n2 - 0.5) + Rt * (n1 - 0.5)) * 0.24;
      for (int i = 0; i < TONGUES; i++) {
        vec3 tb = uTBase[i];
        vec3 td = uTDir[i];
        vec3 radial = Rt * tb.x + Ut * tb.y;
        vec3 base = uHead + radial * (R * tb.z) - F * (R * 0.20);
        // Flackernde Zungenlaenge (unregelmaessig je Zunge).
        float len = td.x * (0.78 + 0.22 * sin(uTime * 19.0 + float(i) * 2.7 + uSeed * 3.1));
        float r0 = R * td.y;
        vec3 d = normalize(-F * 0.86 + radial * td.z + Ut * uTMeta[i].x);
        vec3 pb = p - base;
        float s = clamp(dot(pb, d) / len, 0.0, 1.0);
        vec3 cl = base + d * (s * len) + curl * (s * s);
        float dist = length(p - cl);
        float u1 = max(0.0, 1.0 - s);
        float taper = pow(u1, 0.30) * (1.0 - 0.20 * s);
        float tr = r0 * taper * (0.86 + 0.28 * n2) + 0.004;
        float m = smoothstep(tr, tr * 0.22, dist) * smoothstep(0.0, 0.06, s + 0.06);
        m *= 0.74 + 0.26 * smoothstep(0.18, 0.62, n1 + 0.40 * n2);
        // Zungenspitze dunkelrot und duenn, Basis orange.
        tdens = max(tdens, m * (0.84 - 0.16 * s));
        theat = max(theat, m * mix(0.32, 0.12, s) * (0.88 + 0.12 * n1));
      }
    }
    dens = max(dens, tdens * (1.0 + 0.28 * n2));
    temp = max(temp, theat);
    return vec2(dens, temp);
  } else if (uKind < 1.5) {
    // --- Einschlagblitz (K438): kompakte Kugel <= 0,5 m, 0,08 s ---
    float R = uHeadR;
    float rad = length(q);
    float edgeR = R * (0.90 + 0.20 * n1);
    float m = smoothstep(edgeR, edgeR * 0.38, rad);
    float coreR = R * 0.24;
    float core = smoothstep(coreR * 1.25, coreR * 0.35, rad);
    float temp = max(m * mix(0.32, 0.70, smoothstep(edgeR, edgeR * 0.25, rad)), core * 0.92);
    float dens = m * (0.36 + 0.38 * n2) + core * 0.34;
    return vec2(dens, temp);
  } else {
    // --- Einzelne Flamme am Boden (Nachbrennen / Brennen am Gegner) ---
    // K438: orange/rot, gelb nur winzig am Fuss; kein ausgebranntes Gelb.
    float H = uTailLen;
    float h = q.y;
    float hn = clamp(h / max(H, 0.05), 0.0, 1.0);
    vec2 sway = vec2(sin(hn * 5.0 - uTime * 10.0 + uSeed * 3.0), cos(hn * 4.0 - uTime * 8.0 + uSeed * 5.0)) * (0.045 * hn * hn);
    float d = length(q.xz - sway);
    float rad = uHeadR * pow(max(0.0, 1.0 - hn), 0.68) * (0.72 + 0.48 * n1) + 0.003;
    float m = smoothstep(rad, rad * 0.28, d) * smoothstep(-0.01, 0.04, h) * (1.0 - smoothstep(H * 0.90, H * 1.02, h));
    float core = smoothstep(uHeadR * 0.46, uHeadR * 0.06, d) * (1.0 - smoothstep(0.0, H * 0.42, h));
    float temp = max(m * mix(0.52, 0.18, hn), core * 0.64);
    float dens = m * (0.46 + 0.28 * n2) + core * 0.14;
    return vec2(dens, temp);
  }
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - ro);
  vec3 oc = ro - uBoundCenter;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - uBoundR * uBoundR;
  float disc = b * b - c;
  if (disc < 0.0) discard;
  float sq = sqrt(disc);
  float t0 = max(0.0, -b - sq);
  float t1 = -b + sq;
  if (t1 <= t0) discard;
  float stepLen = (t1 - t0) / float(STEPS);
  vec3 F = normalize(uDir);
  vec3 U = abs(F.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  U = normalize(U - F * dot(U, F));
  vec3 S = cross(F, U);
  // Rauschen stroemt mit 2,6 m/s: Flug nach hinten, Saeulen/Fammen nach oben.
  vec3 flow = uKind < 0.5 ? (-F * 2.6 + vec3(0.0, 0.9, 0.0)) : vec3(0.0, 2.6, 0.0);
  vec3 acc = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + 0.5) * stepLen);
    vec3 np = (p - flow * uTime) * 6.6 + uSeed * vec3(1.7, 3.1, 2.3);
    float n1 = fbm3(np);
    float n2 = fbm2(np * 2.15 + vec3(3.7, -1.3, 1.1));
    vec2 f = field(p, F, U, S, np, n1, n2);
    if (f.x > 0.003) {
      vec3 col = fireRamp(clamp(f.y, 0.0, 1.0));
      acc += col * f.x * stepLen * 4.4 * uIntensity;
      alpha += f.x * stepLen * 0.55;
      if (alpha > 2.4) break;
    }
  }
  if (alpha < 0.004) discard;
  // Additiv: Feuer verdeckt nichts und dunkelt nie den Hintergrund ab.
  gl_FragColor = vec4(acc, 1.0);
}
`;
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`,
    fragmentShader: frag,
    uniforms: {
      uHead: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3(1, 0, 0) },
      uBoundCenter: { value: new THREE.Vector3() },
      uBoundR: { value: 0.8 },
      uHeadR: { value: 0.22 },
      uTailLen: { value: SPELL_FX.fireball.tailLengthM },
      uKind: { value: 0 },
      uSeed: { value: 1 },
      uTime: { value: 0 },
      uIntensity: { value: 1 },
      uPhoenix: { value: 0 },
      uTBase: { value: Array.from({ length: TONGUES }, () => new THREE.Vector3()) },
      uTDir: { value: Array.from({ length: TONGUES }, () => new THREE.Vector3()) },
      uTMeta: { value: Array.from({ length: TONGUES }, () => new THREE.Vector3()) },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}

export type FireVolumeKind = "flight" | "impact" | "afterburn" | "burn";

export interface FireVolume {
  active: boolean;
  kind: FireVolumeKind;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number; y: number; z: number;
  dirX: number; dirY: number; dirZ: number;
  vx: number; vz: number;
  headR: number; tailLen: number;
  age: number; life: number;
  seed: number;
  intensity: number;
  /** K452: Phoenixschwarm zeigt Vogelform (Fluegel + Koerper + Schweif). */
  phoenix: boolean;
  /** Referenz fuer "Gegner brennt kurz" (Meter; folgt dem Gegner, solange er lebt). */
  follow?: { x: number; z: number; yGround: number; alive: boolean } | null;
  baseY: number;
}

function kindValue(kind: FireVolumeKind): number {
  return kind === "flight" ? 0 : kind === "impact" ? 1 : 2;
}

function frac(x: number): number {
  return x - Math.floor(x);
}

/**
 * Berechnet die 7 Flammenzungen (Basis, Richtung, Laenge/Radiusfaktor) im
 * lokalen Flug-Frame und schreibt sie in die Shader-Uniforms.
 */
function writeTongueUniforms(u: Record<string, THREE.IUniform>, v: FireVolume): void {
  const bases = u.uTBase.value as THREE.Vector3[];
  const dirs = u.uTDir.value as THREE.Vector3[];
  const metas = u.uTMeta.value as THREE.Vector3[];
  for (let i = 0; i < TONGUES; i++) {
    const fi = i;
    const hv = frac(Math.sin(fi * 12.9898 + v.seed * 78.233) * 43758.5453);
    const hv2 = frac(Math.sin(fi * 39.346 + v.seed * 11.135) * 24634.6345);
    const hv3 = frac(Math.sin(fi * 73.156 + v.seed * 3.717) * 13317.341);
    const ang = (fi / TONGUES) * Math.PI * 2 + (hv - 0.5) * 0.42 + v.seed * 0.71;
    // uTBase = (cos, sin, Basisradius/R); uTDir = (Laenge, r0/R, Radialanteil)
    bases[i].set(Math.cos(ang), Math.sin(ang), 0.58 + 0.22 * hv);
    dirs[i].set(v.tailLen * (0.86 + 0.26 * hv), 0.58 + 0.18 * hv3, 0.30 + 0.20 * hv2);
    metas[i].set((hv2 - 0.5) * 0.12 + 0.03, 0, 0);
  }
}

export class FireVolumeSystem {
  readonly group: THREE.Group;
  private readonly volumes: FireVolume[] = [];
  private readonly tier: EffectTier;
  private readonly shells: FlameShellSystem;
  private tech: FireTech;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, tier: EffectTier, tech: FireTech = "raymarch") {
    this.scene = scene;
    this.tier = tier;
    this.tech = tech;
    this.group = new THREE.Group();
    this.group.name = "spell-fire";
    scene.add(this.group);
    const geo = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < tier.maxFireVolumes; i++) {
      const mat = buildFireMaterial(tier);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 6;
      mesh.name = `fire-volume-${i}`;
      this.group.add(mesh);
      this.volumes.push({
        active: false, kind: "flight", mesh, mat,
        x: 0, y: 0, z: 0, dirX: 1, dirY: 0, dirZ: 0, vx: 0, vz: 0,
        headR: SPELL_FX.fireball.coreRadiusM, tailLen: SPELL_FX.fireball.tailLengthM,
        age: 0, life: 1, seed: i + 1, intensity: 1, phoenix: false, follow: null, baseY: 0,
      });
    }
    this.shells = new FlameShellSystem(scene, tier, tier.maxFireVolumes);
  }

  get fireTech(): FireTech {
    return this.tech;
  }

  setTech(tech: FireTech): void {
    this.tech = tech;
    this.shells.mesh.visible = tech !== "raymarch";
    if (tech === "shells") {
      for (const v of this.volumes) v.mesh.visible = false;
    }
  }

  private useRay(): boolean {
    return this.tech !== "shells";
  }

  private take(kind: FireVolumeKind): FireVolume | null {
    let oldest: FireVolume | null = null;
    for (const v of this.volumes) {
      if (!v.active) return v;
      if (!oldest || v.age / Math.max(v.life, 0.001) > oldest.age / Math.max(oldest.life, 0.001)) oldest = v;
    }
    if (!oldest) return null;
    // Fuer den Flug nie einen anderen Flug verdraengen, sonst zuerst Impact/Afterburn opfern.
    if (kind === "flight") {
      let victim: FireVolume | null = null;
      for (const v of this.volumes) {
        if (v.kind === "flight") continue;
        if (!victim || v.age / Math.max(v.life, 0.001) > victim.age / Math.max(victim.life, 0.001)) victim = v;
      }
      if (victim) victim.active = false;
      else return null;
    } else {
      oldest.active = false;
    }
    return oldest;
  }

  spawnFlight(x: number, y: number, z: number, dirX: number, dirZ: number, seed: number, phoenix = false): FireVolume | null {
    const v = this.take("flight");
    if (!v) return null;
    v.active = true; v.kind = "flight";
    v.x = x; v.y = y; v.z = z;
    const l = Math.hypot(dirX, dirZ) || 1;
    v.dirX = dirX / l; v.dirY = 0; v.dirZ = dirZ / l;
    v.headR = SPELL_FX.fireball.coreRadiusM * 0.12;
    v.tailLen = SPELL_FX.fireball.tailLengthM * 0.05;
    v.age = 0; v.life = 999; v.seed = seed; v.intensity = 1.28; v.phoenix = phoenix;
    v.vx = 0; v.vz = 0; v.follow = null; v.baseY = y;
    v.mesh.visible = true;
    return v;
  }

  spawnImpact(x: number, y: number, z: number, seed: number): void {
    const v = this.take("impact");
    if (!v) return;
    v.active = true; v.kind = "impact";
    v.x = x; v.y = y + 0.20; v.z = z;
    v.dirX = 0; v.dirY = 1; v.dirZ = 0;
    v.headR = SPELL_FX.fireball.emberFlashRadiusM;
    v.tailLen = 0.34;
    v.age = 0; v.life = SPELL_FX.fireball.emberFlashS; v.seed = seed; v.intensity = 2.0; v.phoenix = false;
    v.vx = 0; v.vz = 0; v.follow = null; v.baseY = y + 0.20;
    v.mesh.visible = true;
  }

  spawnAfterburn(x: number, y: number, z: number, seed: number, scale = 1, dirX = 0, dirZ = 0, speed = 0): void {
    const v = this.take("afterburn");
    if (!v) return;
    v.active = true; v.kind = "afterburn";
    v.x = x; v.y = y + 0.02; v.z = z;
    v.dirX = 0; v.dirY = 1; v.dirZ = 0;
    v.vx = dirX * speed; v.vz = dirZ * speed;
    v.headR = 0.14 * scale; v.tailLen = 0.60 * scale;
    v.age = 0; v.life = SPELL_FX.fireball.emberAfterburnS;
    v.seed = seed; v.intensity = 2.2; v.phoenix = false;
    v.follow = null; v.baseY = y + 0.02;
    v.mesh.visible = true;
  }

  spawnBurn(x: number, y: number, z: number, seed: number, follow?: FireVolume["follow"]): void {
    const v = this.take("burn");
    if (!v) return;
    v.active = true; v.kind = "burn";
    v.x = x; v.y = y + 0.02; v.z = z;
    v.dirX = 0; v.dirY = 1; v.dirZ = 0;
    v.vx = 0; v.vz = 0;
    v.headR = 0.072; v.tailLen = 0.34;
    v.age = 0; v.life = SPELL_FX.fireball.emberBurnS;
    v.seed = seed; v.intensity = 1.4; v.phoenix = false;
    v.follow = follow ?? null;
    v.baseY = y + 0.02;
    v.mesh.visible = true;
  }

  update(dt: number, time: number): void {
    const useRay = this.useRay();
    for (const v of this.volumes) {
      if (!v.active) {
        if (v.mesh.visible) v.mesh.visible = false;
        continue;
      }
      v.age += dt;
      if (v.kind === "flight") {
        // Flughoehe/Hauptradius kommen vom Orts-Sync; hier nur Entzuendung/Flackern.
        const ig = Math.min(1, v.age / 0.25);
        const ease = 1 - (1 - ig) * (1 - ig);
        v.headR = SPELL_FX.fireball.coreRadiusM * (0.12 + 0.88 * ease * ease);
        v.tailLen = SPELL_FX.fireball.tailLengthM * (0.05 + 0.95 * ease * ease);
        v.intensity = (1.28 - 0.10 * ease) * (0.94 + 0.06 * Math.sin(time * 31 + v.seed * 5.3));
      } else if (v.kind === "impact") {
        const t = Math.min(1, v.age / v.life);
        const grow = Math.min(1, v.age / 0.02);
        const e = 1 - (1 - grow) * (1 - grow);
        v.headR = SPELL_FX.fireball.emberFlashRadiusM * (0.92 + 0.08 * e);
        v.tailLen = 0.34;
        v.intensity = Math.pow(1 - t, 0.6) * 2.0;
        if (t >= 1) { v.active = false; v.mesh.visible = false; continue; }
      } else if (v.kind === "afterburn") {
        const t = Math.min(1, v.age / v.life);
        const flick = 0.82 + 0.18 * Math.sin(time * 23 + v.seed * 7.1);
        v.x += v.vx * dt; v.z += v.vz * dt;
        const burst = Math.min(1, v.age / 0.05);
        v.headR = 0.14 * (1 - 0.30 * t) * flick * (0.65 + 0.35 * burst);
        v.tailLen = 0.60 * (1 - 0.18 * t) * flick * (0.70 + 0.30 * burst);
        v.intensity = Math.pow(1 - t, 0.65) * flick * 2.2;
        if (t >= 1) { v.active = false; v.mesh.visible = false; continue; }
      } else if (v.kind === "burn") {
        if (v.follow && v.follow.alive) {
          v.x = v.follow.x;
          v.z = v.follow.z;
          v.baseY = v.follow.yGround + 0.02;
        }
        v.y = v.baseY;
        const t = Math.min(1, v.age / v.life);
        const flick = 0.8 + 0.2 * Math.sin(time * 27 + v.seed * 3.7);
        v.headR = 0.072 * (1 - 0.35 * t) * flick;
        v.tailLen = 0.34 * (1 - 0.25 * t) * flick;
        v.intensity = (1 - t) * (1.4 + 0.1 * flick);
        if (t >= 1) { v.active = false; v.mesh.visible = false; continue; }
      }
      const dirLen = Math.hypot(v.dirX, v.dirY, v.dirZ) || 1;
      const dx = v.dirX / dirLen, dy = v.dirY / dirLen, dz = v.dirZ / dirLen;
      let cx: number, cy: number, cz: number, bound: number;
      if (v.kind === "flight") {
        // Kopf + Zungen (Phoenix: Fluegel bis 0,7*tailLen seitlich): Mitte
        // leicht nach hinten/oben verschieben, Kugel gross genug.
        cx = v.x - dx * v.tailLen * 0.32;
        cy = v.y + v.tailLen * 0.12;
        cz = v.z - dz * v.tailLen * 0.32;
        // Enge Kugel (kleinerer Schritt = Zungen nicht uebersprungen):
        // Kopf bei +0,32L, Schweifspitze bei -0,68L vom Kugelmittelpunkt.
        bound = v.phoenix
          ? Math.max(v.headR * 1.5 + v.tailLen * 0.38, v.tailLen * 0.86 + v.headR * 0.5)
          : Math.max(v.headR * 1.15 + v.tailLen * 0.32, v.tailLen * 0.70 + v.headR * 0.55);
      } else if (v.kind === "impact") {
        cx = v.x;
        cy = v.y;
        cz = v.z;
        bound = Math.min(0.5, v.headR * 1.8);
      } else {
        cx = v.x;
        cy = v.y + v.tailLen * 0.50;
        cz = v.z;
        bound = v.tailLen * 0.68 + v.headR * 2.4;
      }
      v.mesh.visible = useRay;
      if (!useRay) continue;
      v.mesh.position.set(cx, cy, cz);
      v.mesh.scale.setScalar(bound);
      const u = v.mat.uniforms;
      (u.uHead.value as THREE.Vector3).set(v.x, v.y, v.z);
      (u.uDir.value as THREE.Vector3).set(dx, dy, dz);
      (u.uBoundCenter.value as THREE.Vector3).set(cx, cy, cz);
      u.uBoundR.value = bound;
      u.uHeadR.value = v.headR;
      u.uTailLen.value = v.tailLen;
      u.uKind.value = kindValue(v.kind);
      u.uSeed.value = v.seed;
      u.uTime.value = time;
      u.uIntensity.value = v.intensity;
      u.uPhoenix.value = v.phoenix ? 1 : 0;
      if (v.kind === "flight") writeTongueUniforms(u, v);
    }
    this.shells.mesh.visible = this.tech !== "raymarch";
    if (this.tech !== "raymarch") this.shells.update(this.volumes, time);
  }

  /** Flugkoerper folgt dem Sim-Projektil (Position in Metern). */
  syncFlight(v: FireVolume | null, x: number, y: number, z: number, dirX: number, dirZ: number): void {
    if (!v) return;
    v.x = x; v.y = y; v.z = z;
    const l = Math.hypot(dirX, dirZ) || 1;
    v.dirX = dirX / l; v.dirZ = dirZ / l; v.dirY = 0;
  }

  releaseFlight(v: FireVolume | null): void {
    if (!v) return;
    v.active = false;
    v.mesh.visible = false;
  }

  clear(): void {
    for (const v of this.volumes) {
      v.active = false;
      v.mesh.visible = false;
    }
    this.shells.clear();
  }

  get activeCount(): number {
    let n = 0;
    for (const v of this.volumes) if (v.active) n++;
    return n;
  }

  /** Nur-Lese-Liste aller Volumen (Aufrufer prueft `active`; keine Allokation). */
  get allVolumes(): readonly FireVolume[] {
    return this.volumes;
  }

  dispose(): void {
    for (const v of this.volumes) {
      v.mat.dispose();
    }
    this.volumes[0]?.mesh.geometry.dispose();
    this.shells.dispose();
    this.group.removeFromParent();
    void this.scene;
  }
}
