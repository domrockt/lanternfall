/**
 * v3 Kamera-Rig: Nachthimmel mit dunklen ziehenden Wolken und Vollmond im
 * Weltraum (STIL.md: realistische Dark Fantasy, flacher Boden, natuerliche
 * Brennweite).
 *
 * Der Himmel ist EINE grosse Kugel, die der Kamera folgt (unendlich weit);
 * der Mond eine deckende Scheibe mit weichem Hof in fester Weltrichtung.
 * Beide mit Tiefentest: Aeste, Kapelle und Nebel davor verdecken den Mond;
 * der Mond liegt nie ueber dem Boden. Tablet-Stufe: weniger Segmente und
 * 2 statt 4 Rausch-Oktaven (billig, kein Raymarching, kein Extra-Ziel).
 */
import * as THREE from "three";
import { CLEAN_MOON_DIR } from "./lights";

const SKY_RADIUS = 280;
const MOON_DIST = 270;
/** Scheibendurchmesser in der Mond-Textur (Anteil der Quad-Breite). */
const MOON_DISC_FRAC = 0.56;
/** Gewuenschter Scheibendurchmesser als Anteil der Bildhoehe. */
export const MOON_IMAGE_FRAC = 0.15;

function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function makeMoonTexture(): THREE.DataTexture {
  const S = 256;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  const rDisc = MOON_DISC_FRAC;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - c) / c, dy = (y - c) / c;
      const r = Math.hypot(dx, dy);
      const o = (y * S + x) * 4;
      if (r < rDisc) {
        const edge = Math.max(0, Math.min(1, (rDisc - r) / 0.012));
        const u = dx / rDisc, v = dy / rDisc;
        const maria =
          0.55 * valueNoise(u * 2.4 + 3.1, v * 2.4 - 1.7) +
          0.30 * valueNoise(u * 4.7 - 2.2, v * 4.7 + 4.3) +
          0.15 * valueNoise(u * 9.1 + 1.3, v * 9.1 - 3.8);
        const mariaK = Math.max(0, Math.min(1, (maria - 0.46) / 0.18));
        const craters =
          0.55 * valueNoise(u * 7.5 + 11.0, v * 7.5 + 5.0) +
          0.45 * valueNoise(u * 15.0 - 4.0, v * 15.0 + 8.0);
        const craterK = Math.max(0, Math.min(1, (craters - 0.56) / 0.12));
        const limb = Math.sqrt(Math.max(0, 1 - (r / rDisc) * (r / rDisc)));
        let lum = 0.95 - 0.24 * mariaK - 0.09 * craterK;
        lum *= 0.86 + 0.14 * limb;
        const R = Math.round(Math.min(255, lum * 236));
        const G = Math.round(Math.min(255, lum * 242));
        const B = Math.round(Math.min(255, lum * 252));
        d[o] = R; d[o + 1] = G; d[o + 2] = B;
        d[o + 3] = Math.round(edge * 255);
      } else {
        const t = Math.max(0, 1 - (r - rDisc) / (1 - rDisc));
        const halo = Math.pow(t, 2.4) * 0.58;
        d[o] = 150; d[o + 1] = 175; d[o + 2] = 215;
        d[o + 3] = Math.round(halo * 255);
      }
    }
  }
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

function makeSkyFrag(octaves: number): string {
  return /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uCloud;
uniform vec3 uCloudLit;
uniform vec3 uMoonDir;
uniform vec3 uMoonGlow;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < ${octaves}; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 4.1);
    a *= 0.5;
  }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float elev = d.y;
  float up = clamp(elev, 0.0, 1.0);
  // Am Horizont exakt Nebelfarbe, darueber dunkle Nacht.
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.30, up));
  // Dunkle, langsam ziehende Wolkenbaenke (nur ueber dem Horizont).
  vec2 cuv = d.xz / max(0.09, elev + 0.24) * 1.0;
  cuv += vec2(uTime * 0.0032, uTime * 0.0012);
  float n = fbm(cuv * 1.15 + vec2(2.3, 1.1));
  float n2 = fbm(cuv * 2.5 - vec2(4.1, 2.7));
  float veil = smoothstep(0.22, 0.55, n * 0.72 + n2 * 0.28);
  veil *= smoothstep(0.0, 0.05, elev) * (1.0 - smoothstep(0.62, 1.0, elev) * 0.55);
  float md = max(dot(d, normalize(uMoonDir)), 0.0);
  // Wolkenkanten in Mondnaehe leicht aufgehellt, sonst dunkle Wolken.
  vec3 cloudCol = mix(uCloud, uCloudLit, pow(md, 6.0) * 0.7);
  col = mix(col, cloudCol, veil * 0.95);
  // Weiter, weicher Mondschein-Hof — nur ueber dem Horizontband, damit am
  // Horizont exakt die Nebelfarbe steht (keine harte Kante zum Boden).
  col += uMoonGlow * (pow(md, 24.0) * 0.10 + pow(md, 96.0) * 0.16) * smoothstep(0.03, 0.18, elev);
  // Horizontband exakt Nebelfarbe: Himmel, Nebel und ferner Boden gehen
  // stufenlos ineinander ueber.
  col = mix(uHorizon, col, smoothstep(0.0, 0.045, elev));
  if (elev < 0.0) {
    col = uHorizon;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
}

export interface CameraRigOptions {
  tablet?: boolean;
}

export interface CameraRig {
  readonly group: THREE.Group;
  readonly moon: THREE.Mesh;
  readonly moonDir: THREE.Vector3;
  update(camera: THREE.Camera, time: number, fogColor?: THREE.Color): void;
}

export function createCameraRig(opts: CameraRigOptions = {}): CameraRig {
  const tablet = opts.tablet === true;
  const group = new THREE.Group();
  group.name = "camera-rig";

  const moonDir = CLEAN_MOON_DIR.clone().normalize();
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: makeSkyFrag(tablet ? 2 : 4),
    uniforms: {
      uZenith: { value: new THREE.Color(0x04070d) },
      uHorizon: { value: new THREE.Color(0x202a35) },
      uCloud: { value: new THREE.Color(0x05080d) },
      uCloudLit: { value: new THREE.Color(0x3c4754) },
      uMoonDir: { value: moonDir.clone() },
      uMoonGlow: { value: new THREE.Color(0x9fb8dc) },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  skyMat.userData.noCurvature = true;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(SKY_RADIUS, tablet ? 14 : 24, tablet ? 8 : 12),
    skyMat,
  );
  sky.name = "sky-dome";
  sky.renderOrder = -1000;
  sky.frustumCulled = false;
  group.add(sky);

  const moonMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: makeMoonTexture() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        gl_FragColor = vec4(pow(c.rgb, vec3(2.2)), c.a);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  moonMat.userData.noCurvature = true;
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), moonMat);
  moon.name = "moon";
  moon.renderOrder = -900;
  moon.frustumCulled = false;
  group.add(moon);

  const forwardScratch = new THREE.Vector3();
  return {
    group,
    moon,
    moonDir,
    update(camera: THREE.Camera, time: number, fogColor?: THREE.Color): void {
      skyMat.uniforms.uTime.value = time;
      if (fogColor) skyMat.uniforms.uHorizon.value.copy(fogColor);
      group.position.copy(camera.position);
      moonDir.copy(CLEAN_MOON_DIR).normalize();
      skyMat.uniforms.uMoonDir.value.copy(moonDir);
      // Mond am Himmel: Gruppe folgt der Kamera; lokale Mondposition ist die
      // feste Weltrichtung * Distanz (unendlich weit, bewegt sich nicht mit
      // dem Boden). Groesse exakt MOON_IMAGE_FRAC der Bildhoehe.
      moon.position.copy(moonDir).multiplyScalar(MOON_DIST);
      moon.quaternion.copy(camera.quaternion);
      camera.updateMatrixWorld();
      forwardScratch.set(0, 0, -1).applyQuaternion(camera.quaternion);
      const p11 = camera.projectionMatrix.elements[5];
      const depth = Math.max(1, MOON_DIST * Math.max(0.05, moonDir.dot(forwardScratch)));
      const quadH = (2 * MOON_IMAGE_FRAC * depth) / (Math.max(1e-4, p11) * MOON_DISC_FRAC);
      moon.scale.set(quadH, quadH, 1);
    },
  };
}
