/**
 * Feuerball Technik (b): verformte Flammen-Huellen mit Rausch-Shader.
 *
 * Mehrere ineinanderliegende Kugel-Huellen (Icosahedron/Sphere) werden im
 * Vertex-Shader per 3D-Rauschen zu züngelnden Flammenzungen verformt (nach
 * oben und entgegen der Flugrichtung gezogen) und additiv mit Fresnel-Rand
 * gezeichnet. Alle Huellen laufen als EIN InstancedMesh (1 Draw-Call).
 */
import * as THREE from "three";
import type { EffectTier } from "./model";
import type { FireVolume } from "./fireball";

const VERT = /* glsl */ `
attribute vec3 iCenter;
attribute vec3 iTail;
attribute float iHeadR;
attribute float iTailLen;
attribute float iSeed;
attribute float iIntensity;
attribute float iShell;
uniform float uTime;
varying vec3 vCenter;
varying vec3 vWorld;
varying float vSeed;
varying float vIntensity;
varying float vShell;
varying float vNoise;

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
  float v = 0.55 * vnoise(p);
  v += 0.30 * vnoise(p * 2.07 + 3.1);
  v += 0.15 * vnoise(p * 4.13 - 1.7);
  return v;
}
void main() {
  vec3 p = normalize(position);
  float t = uTime;
  float n1 = fbm3(p * 2.9 + vec3(iSeed * 3.1, -t * 2.1, iSeed * 7.7));
  float n2 = fbm3(p * 5.8 + vec3(-t * 1.4, iSeed * 5.1, t * 0.8));
  float lick = pow(max(0.0, n1 * 0.72 + n2 * 0.48 - 0.20), 1.5);
  float back = max(0.0, dot(p, iTail));
  vec3 q = p * (1.0 + 0.42 * lick);
  q.y += 0.34 * lick;
  q += iTail * (back * iTailLen * (0.55 + 0.65 * n2));
  q *= 1.0 - 0.42 * back * (1.0 - 0.6 * n2);
  q *= iHeadR * (0.86 + 0.18 * iShell);
  vec3 world = iCenter + q;
  vCenter = iCenter;
  vWorld = world;
  vSeed = iSeed;
  vIntensity = iIntensity;
  vShell = iShell;
  vNoise = n1;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
varying vec3 vCenter;
varying vec3 vWorld;
varying float vSeed;
varying float vIntensity;
varying float vShell;
varying float vNoise;
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
                 mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
                 mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbm2(vec3 p) {
  return 0.58 * vnoise(p) + 0.30 * vnoise(p * 2.1 + 2.7) + 0.12 * vnoise(p * 4.2 - 1.3);
}
void main() {
  vec3 nrm = normalize(vWorld - vCenter);
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - abs(dot(nrm, viewDir)), 1.6);
  float n = fbm2(vWorld * 8.0 + vec3(vSeed * 4.1, -uTime * 3.4, vSeed * 2.3));
  float edge = smoothstep(0.34, 0.66, n * 0.72 + vNoise * 0.42);
  vec3 col;
  float gain;
  if (vShell < 0.5) {
    col = mix(vec3(1.0, 0.55, 0.12), vec3(1.55, 1.12, 0.52), smoothstep(0.25, 0.8, n));
    gain = 1.55;
  } else if (vShell < 1.5) {
    col = mix(vec3(0.95, 0.24, 0.03), vec3(1.25, 0.62, 0.13), n);
    gain = 1.0;
  } else {
    col = mix(vec3(0.48, 0.045, 0.008), vec3(1.0, 0.28, 0.05), n);
    gain = 0.72;
  }
  float a = edge * (0.20 + 0.80 * fres) * vIntensity * gain;
  gl_FragColor = vec4(col * a, 1.0);
}
`;

export class FlameShellSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.SphereGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly cap: number;
  private readonly iCenter: Float32Array;
  private readonly iTail: Float32Array;
  private readonly iHeadR: Float32Array;
  private readonly iTailLen: Float32Array;
  private readonly iSeed: Float32Array;
  private readonly iIntensity: Float32Array;
  private readonly iShell: Float32Array;
  private readonly shellsPerVolume: number;

  constructor(scene: THREE.Scene, tier: EffectTier, capacity: number) {
    this.shellsPerVolume = tier.name === "tablet" ? 2 : 3;
    this.cap = capacity * this.shellsPerVolume;
    this.geo = new THREE.SphereGeometry(1, 16, 12);
    this.iCenter = new Float32Array(this.cap * 3);
    this.iTail = new Float32Array(this.cap * 3);
    this.iHeadR = new Float32Array(this.cap);
    this.iTailLen = new Float32Array(this.cap);
    this.iSeed = new Float32Array(this.cap);
    this.iIntensity = new Float32Array(this.cap);
    this.iShell = new Float32Array(this.cap);
    const g = new THREE.InstancedBufferGeometry();
    g.index = this.geo.index;
    g.setAttribute("position", this.geo.getAttribute("position"));
    g.setAttribute("normal", this.geo.getAttribute("normal"));
    g.setAttribute("uv", this.geo.getAttribute("uv"));
    g.setAttribute("iCenter", new THREE.InstancedBufferAttribute(this.iCenter, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("iTail", new THREE.InstancedBufferAttribute(this.iTail, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("iHeadR", new THREE.InstancedBufferAttribute(this.iHeadR, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("iTailLen", new THREE.InstancedBufferAttribute(this.iTailLen, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("iSeed", new THREE.InstancedBufferAttribute(this.iSeed, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("iIntensity", new THREE.InstancedBufferAttribute(this.iIntensity, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("iShell", new THREE.InstancedBufferAttribute(this.iShell, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.InstancedMesh(g as unknown as THREE.BufferGeometry, this.mat, this.cap);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.name = "spell-fire-shells";
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  update(volumes: readonly FireVolume[], time: number): void {
    let n = 0;
    for (const v of volumes) {
      if (!v.active || v.intensity < 0.015) continue;
      const dirLen = Math.hypot(v.dirX, v.dirY, v.dirZ) || 1;
      const dx = v.dirX / dirLen, dy = v.dirY / dirLen, dz = v.dirZ / dirLen;
      // Flug: Schweif entgegen Flugrichtung; Standflammen: Schweif nach oben.
      const tx = v.kind === "flight" ? -dx : 0;
      const ty = v.kind === "flight" ? -dy : 1;
      const tz = v.kind === "flight" ? -dz : 0;
      const shells = this.shellsPerVolume;
      for (let s = 0; s < shells; s++) {
        if (n >= this.cap) break;
        this.iCenter[n * 3] = v.x;
        this.iCenter[n * 3 + 1] = v.y;
        this.iCenter[n * 3 + 2] = v.z;
        this.iTail[n * 3] = tx;
        this.iTail[n * 3 + 1] = ty;
        this.iTail[n * 3 + 2] = tz;
        this.iHeadR[n] = v.headR;
        this.iTailLen[n] = v.kind === "flight" ? v.tailLen : v.tailLen * 0.55;
        this.iSeed[n] = v.seed + s * 3.7;
        this.iIntensity[n] = v.intensity;
        this.iShell[n] = s;
        n++;
      }
    }
    this.mesh.count = n;
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    (g.attributes.iCenter as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iTail as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iHeadR as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iTailLen as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iSeed as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iIntensity as THREE.InstancedBufferAttribute).needsUpdate = true;
    (g.attributes.iShell as THREE.InstancedBufferAttribute).needsUpdate = true;
    this.mat.uniforms.uTime.value = time;
  }

  clear(): void {
    this.mesh.count = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}
