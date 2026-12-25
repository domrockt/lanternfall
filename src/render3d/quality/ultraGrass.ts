/** Ultra: dichteres Gras — eigener InstancedMesh-Layer (1 Draw-Call) auf
 *  Friedhofs-Grasflaeche (nicht auf Weg/Platz/Teich), mit Wind + Laternenlicht. */
import * as THREE from "three";
import type { AppContext } from "../app/context";
import {
  buildGrassTextureData, GRASS_TEXTURE_PX, GRASS_VARIANTS, GRASS_QUAD_M,
  GRASS_TINT_MIX, GRASS_TONE_MIN, GRASS_TONE_MAX,
  GRASS_FOOT_DARK, GRASS_FOOT_BAND, GRASS_SWAY_MIN, GRASS_SWAY_MAX,
} from "../grass";

const MAX_INSTANCES = 3200;
const WINDOW_M = 32;
const STEP_M = 0.44;

function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const VERT = /* glsl */ `
  uniform float uTime;
  attribute float aVariant;
  attribute float aTone;
  attribute float aSway;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vTint;
  varying float vTone;
  void main() {
    vec4 w0 = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 origin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float ph = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float flipU = step(0.5, ph);
    float uu = mix(uv.x, 1.0 - uv.x, flipU);
    vUv = vec2((uu + aVariant) * ${(1 / GRASS_VARIANTS).toFixed(4)}, uv.y);
    vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
    vec4 w = w0;
    float sway = sin(uTime * 1.6 + w.x * 0.9 + w.z * 0.6 + ph * 6.283) * 0.06 * uv.y;
    sway *= mix(${GRASS_SWAY_MIN.toFixed(2)}, ${GRASS_SWAY_MAX.toFixed(2)}, aSway);
    w.x += floor(sway * 32.0) / 32.0;
    vTint = fract(ph * ${GRASS_TINT_MIX.toFixed(3)});
    vTone = aTone;
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uRamp[4];
  uniform vec3 uMoonDir;
  uniform vec3 uMoonCol;
  uniform vec3 uAmb;
  uniform vec3 uLanternPos;
  uniform vec2 uLanternParams;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vTint;
  varying float vTone;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float edgeA = smoothstep(0.35, 0.65, tex.a);
    if (edgeA < 0.02) discard;
    float k = tex.g;
    vec3 alb = k < 0.36 ? mix(uRamp[0] * ${GRASS_FOOT_DARK.toFixed(2)}, uRamp[0], smoothstep(${GRASS_FOOT_BAND[0].toFixed(2)}, ${GRASS_FOOT_BAND[1].toFixed(2)}, k))
             : (k < 0.56 ? uRamp[1]
             : (k < 0.83 ? uRamp[2] : uRamp[3]));
    alb *= mix(${GRASS_TONE_MIN.toFixed(2)}, ${GRASS_TONE_MAX.toFixed(2)}, vTone) * (0.94 + 0.12 * vTint);
    alb *= vec3(0.62, 0.66, 0.58);
    vec3 n = normalize(mix(vNormal, vec3(0.0, 1.0, 0.0), 0.65));
    vec3 mdir = normalize(uMoonDir + vec3(1e-4));
    float ndl = max(0.0, dot(n, mdir));
    vec3 col = alb * (uAmb + uMoonCol * (0.35 + 0.65 * ndl) * 1.15);
    vec3 d = uLanternPos - vWorld;
    float dist = length(d);
    float lr = max(1.0, uLanternParams.y);
    float att = clamp(1.0 - dist / lr, 0.0, 1.0);
    float ld = clamp(dot(n, normalize(d + vec3(0.0, 0.25, 0.0))) * 0.6 + 0.4, 0.0, 1.0);
    float lan = att * att * uLanternParams.x * (0.4 + 0.6 * ld);
    col += alb * vec3(1.0, 0.62, 0.32) * lan * 2.2;
    col += alb * vec3(0.25, 0.35, 0.55) * (1.0 - att) * 0.35;
    gl_FragColor = vec4(col, edgeA);
  }
`;

export function createUltraGrass(ctx: AppContext) {
  const group = new THREE.Group();
  group.name = "ultra-grass";
  const texture = new THREE.DataTexture(
    buildGrassTextureData(90210),
    GRASS_TEXTURE_PX * GRASS_VARIANTS,
    GRASS_TEXTURE_PX,
    THREE.RGBAFormat,
  );
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uRamp: { value: [0x101812, 0x18241a, 0x222e20, 0x2f3c2b].map((v) => new THREE.Color(v)) },
      uMoonDir: { value: new THREE.Vector3(-0.55, 0.75, -0.35).normalize() },
      uMoonCol: { value: new THREE.Vector3(0.42, 0.5, 0.68) },
      uAmb: { value: new THREE.Vector3(0.1, 0.12, 0.19) },
      uLanternPos: { value: new THREE.Vector3(0, 1.1, 0) },
      uLanternParams: { value: new THREE.Vector2(1, 5.6) },
      uTime: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });

  // Drei gekreuzte Quads (0,5 m) wie die bestehende Gras-Ebene.
  const base = new THREE.PlaneGeometry(GRASS_QUAD_M, GRASS_QUAD_M);
  base.translate(0, GRASS_QUAD_M / 2, 0);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const q = base.clone();
    q.rotateY((i * Math.PI) / 3);
    parts.push(q.toNonIndexed());
  }
  const pos: number[] = [], uv: number[] = [], nor: number[] = [];
  for (const p of parts) {
    pos.push(...(p.attributes.position.array as Float32Array));
    uv.push(...(p.attributes.uv.array as Float32Array));
    nor.push(...(p.attributes.normal.array as Float32Array));
    p.dispose();
  }
  base.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));

  const variants = new Float32Array(MAX_INSTANCES);
  const tones = new Float32Array(MAX_INSTANCES);
  const sways = new Float32Array(MAX_INSTANCES);
  const variantAttr = new THREE.InstancedBufferAttribute(variants, 1);
  const toneAttr = new THREE.InstancedBufferAttribute(tones, 1);
  const swayAttr = new THREE.InstancedBufferAttribute(sways, 1);
  geo.setAttribute("aVariant", variantAttr);
  geo.setAttribute("aTone", toneAttr);
  geo.setAttribute("aSway", swayAttr);

  const mesh = new THREE.InstancedMesh(geo, material, MAX_INSTANCES);
  mesh.name = "ultra-grass-mesh";
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  group.add(mesh);
  ctx.scene.add(group);

  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const axisY = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const ort = (ctx.world as { ortField?: { heightAt?: (x: number, z: number) => number } } | undefined)?.ortField;
  const heightAt = ort?.heightAt ?? (() => 0.03);
  let lastCell = "";
  let lastPlayerX = Number.NaN, lastPlayerZ = Number.NaN;
  let count = 0;

  function rebuild(camX: number, camZ: number, playerX: number, playerZ: number): void {
    const half = WINDOW_M / 2;
    const gx0 = Math.floor((camX - half) / STEP_M);
    const gx1 = Math.floor((camX + half) / STEP_M);
    const gz0 = Math.floor((camZ - half) / STEP_M);
    const gz1 = Math.floor((camZ + half) / STEP_M);
    let n = 0;
    for (let gx = gx0; gx <= gx1 && n < MAX_INSTANCES; gx++) {
      for (let gz = gz0; gz <= gz1 && n < MAX_INSTANCES; gz++) {
        const h1 = hash(gx, gz, 0x51a7c0de);
        if (h1 > 0.11) continue;
        const h2 = hash(gx, gz, 0x2545f491);
        const h3 = hash(gx, gz, 0x1234abcd);
        const x = (gx + h2) * STEP_M;
        const z = (gz + h3) * STEP_M;
        const dx = x - camX, dz = z - camZ;
        if (dx * dx + dz * dz > half * half) continue;
        const y = heightAt(x, z);
        // Friedhof: Pfad/Platz (-0.012) und Teich (-0.14) bleiben frei; Gras/Beete > 0.005.
        if (!(y > 0.005)) continue;
        const dpx = x - playerX, dpz = z - playerZ;
        const dp = Math.sqrt(dpx * dpx + dpz * dpz);
        if (dp < 2.2 + h1 * 1.4) continue;
        const rot = h2 * Math.PI * 2;
        const scale = 0.48 + h3 * 0.36;
        const scaleXZ = scale * (0.55 + h2 * 0.2);
        p.set(x, y - 0.025, z);
        quat.setFromAxisAngle(axisY, rot);
        s.set(scaleXZ, scale, scaleXZ);
        matrix.compose(p, quat, s);
        mesh.setMatrixAt(n, matrix);
        variants[n] = Math.floor(h3 * GRASS_VARIANTS) % GRASS_VARIANTS;
        tones[n] = hash(gx, gz, 0x9e3779b1);
        sways[n] = hash(gx, gz, 0x7f4a7c15);
        n++;
      }
    }
    count = n;
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    variantAttr.needsUpdate = true;
    toneAttr.needsUpdate = true;
    swayAttr.needsUpdate = true;
  }

  return {
    group,
    get count() { return count; },
    update(cameraPos: { x: number; z: number }, tSec: number, playerX: number, playerZ: number, lantern: THREE.Vector3): void {
      material.uniforms.uTime.value = tSec;
      const u = material.uniforms.uLanternPos.value as THREE.Vector3;
      u.copy(lantern);
      const cell = `${Math.floor(cameraPos.x / 2)}:${Math.floor(cameraPos.z / 2)}`;
      const moved = !Number.isFinite(lastPlayerX) || Math.hypot(playerX - lastPlayerX, playerZ - lastPlayerZ) > 1.2;
      if (cell !== lastCell || moved) {
        lastCell = cell;
        lastPlayerX = playerX;
        lastPlayerZ = playerZ;
        rebuild(cameraPos.x, cameraPos.z, playerX, playerZ);
      }
    },
    dispose(): void {
      ctx.scene.remove(group);
      geo.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
