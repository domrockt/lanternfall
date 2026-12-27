/** Partikel, Erdklumpen und Boden-Decal-Pools der Zaubareffekte (v3 EFFEKTE). */
import * as THREE from "three";
import type { EffectTier } from "./model";
import { heightNearest } from "../worldfield";

const POINT_VERT = /* glsl */ `
uniform float uPointScale;
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPointScale / max(0.15, -mv.z), 1.0, 72.0);
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const SPARK_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.0, r);
  a *= a;
  gl_FragColor = vec4(vColor * vAlpha * a, 1.0);
}
`;

const SMOKE_FRAG = /* glsl */ `
uniform float uSoftOn;
uniform sampler2D tSoftDepth;
uniform vec2 uSoftRes;
uniform vec2 uSoftNearFar;
uniform float uSoftRange;
varying vec3 vColor;
varying float vAlpha;
float lfLinearZ(float d) {
  return uSoftNearFar.x * uSoftNearFar.y / max(uSoftNearFar.y - d * (uSoftNearFar.y - uSoftNearFar.x), 1e-5);
}
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.08, r);
  if (uSoftOn > 0.5) {
    // K486: weicher Uebergang an Geometrie (Tiefenvergleich mit Szenentiefe).
    float sd = texture2D(tSoftDepth, gl_FragCoord.xy / uSoftRes).x;
    float sceneZ = lfLinearZ(sd);
    float fragZ = lfLinearZ(gl_FragCoord.z);
    a *= clamp((sceneZ - fragZ) / max(uSoftRange, 0.01), 0.0, 1.0);
  }
  gl_FragColor = vec4(vColor, vAlpha * a);
}
`;

const SMOKE_FALLBACK_DEPTH = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
SMOKE_FALLBACK_DEPTH.needsUpdate = true;

/** Additive Funken (Feuer, Blitz, Nachbrennen). */
export class SparkSystem {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly baseSize: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private readonly r: Float32Array;
  private readonly g: Float32Array;
  private readonly b: Float32Array;
  private active = 0;
  private readonly capacity: number;
  private readonly material: THREE.ShaderMaterial;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.r = new Float32Array(capacity);
    this.g = new Float32Array(capacity);
    this.b = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: POINT_VERT,
      fragmentShader: SPARK_FRAG,
      uniforms: { uPointScale: { value: 700 } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.name = "spell-sparks";
  }

  setPointScale(v: number): void {
    this.material.uniforms.uPointScale.value = v;
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size: number, cr: number, cg: number, cb: number,
    gravity = -6, drag = 1.6,
  ): void {
    let i = this.active;
    if (i >= this.capacity) {
      // Aeltester Funke weicht (Slot 0), deterministisch.
      i = 0;
    } else {
      this.active++;
    }
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.gravity[i] = gravity; this.drag[i] = drag;
    this.r[i] = cr; this.g[i] = cg; this.b[i] = cb;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 3] = cr; this.col[i * 3 + 1] = cg; this.col[i * 3 + 2] = cb;
    this.size[i] = size; this.alpha[i] = 1;
  }

  update(dt: number): void {
    let n = this.active;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) {
          this.px[i] = this.px[n]; this.py[i] = this.py[n]; this.pz[i] = this.pz[n];
          this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n];
          this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n];
          this.baseSize[i] = this.baseSize[n];
          this.gravity[i] = this.gravity[n]; this.drag[i] = this.drag[n];
          this.r[i] = this.r[n]; this.g[i] = this.g[n]; this.b[i] = this.b[n];
        }
        i--;
        continue;
      }
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vx[i] *= k;
      this.vy[i] = this.vy[i] * k + this.gravity[i] * dt;
      this.vz[i] *= k;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      const o = i * 3;
      this.pos[o] = this.px[i]; this.pos[o + 1] = this.py[i]; this.pos[o + 2] = this.pz[i];
      this.col[o] = this.r[i]; this.col[o + 1] = this.g[i]; this.col[o + 2] = this.b[i];
      this.size[i] = this.baseSize[i] * (0.35 + 0.65 * t);
      this.alpha[i] = Math.min(1, t * 1.6);
    }
    this.active = n;
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.active = 0;
    this.points.geometry.setDrawRange(0, 0);
  }

  get count(): number {
    return this.active;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/** Dunkler Rauch / Dampf (Normal-Blending, weiche Punkte). */
export class SmokeSystem {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly baseSize: Float32Array;
  private readonly grow: Float32Array;
  private readonly r: Float32Array;
  private readonly g: Float32Array;
  private readonly b: Float32Array;
  private readonly peak: Float32Array;
  private active = 0;
  private readonly capacity: number;
  private readonly material: THREE.ShaderMaterial;
  private frontCullOn = false;
  private readonly fcHero = new THREE.Vector3();
  private readonly fcCamPos = new THREE.Vector3();
  private readonly fcCamDir = new THREE.Vector3();
  private readonly fcHeroNdc = new THREE.Vector3();
  private readonly fcP = new THREE.Vector3();
  private readonly fcNdc = new THREE.Vector3();
  private fcRadiusM = 1.8;
  private fcCamera: THREE.Camera | null = null;
  private fcHeroZ = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.r = new Float32Array(capacity);
    this.g = new Float32Array(capacity);
    this.b = new Float32Array(capacity);
    this.peak = new Float32Array(capacity);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: POINT_VERT,
      fragmentShader: SMOKE_FRAG,
      uniforms: {
        uPointScale: { value: 700 },
        uSoftOn: { value: 0 },
        tSoftDepth: { value: SMOKE_FALLBACK_DEPTH },
        uSoftRes: { value: new THREE.Vector2(1, 1) },
        uSoftNearFar: { value: new THREE.Vector2(0.1, 100) },
        uSoftRange: { value: 0.35 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    // Rauch liegt unter dem additiven Feuer (6), damit Flammenzungen vor der
    // dunklen Wolke stehen und nicht von ihr zugedeckt werden.
    this.points.renderOrder = 5;
    this.points.name = "spell-smoke";
  }

  setPointScale(v: number): void {
    this.material.uniforms.uPointScale.value = v;
  }

  /** K486: weiche Tiefenblende an Geometrie (Tiefentextur des Szenenpasses). */
  setSoftDepth(on: boolean, texture: THREE.Texture | null, resW: number, resH: number, near: number, far: number, rangeM: number): void {
    const u = this.material.uniforms;
    u.uSoftOn.value = on && texture ? 1 : 0;
    if (texture) u.tSoftDepth.value = texture;
    (u.uSoftRes.value as THREE.Vector2).set(Math.max(1, resW), Math.max(1, resH));
    (u.uSoftNearFar.value as THREE.Vector2).set(near, far);
    u.uSoftRange.value = rangeM;
  }

  /** K486: Trefferstaub nie vor der Spielfigur (dort ausblenden). */
  setFrontCull(hero: { x: number; y: number; z: number } | null, camera: THREE.Camera | null, radiusM = 1.8): void {
    this.frontCullOn = !!(hero && camera);
    this.fcCamera = camera;
    this.fcRadiusM = radiusM;
    if (hero && camera) {
      this.fcHero.set(hero.x, hero.y, hero.z);
      camera.updateMatrixWorld();
      this.fcCamPos.setFromMatrixPosition(camera.matrixWorld);
      camera.getWorldDirection(this.fcCamDir);
      this.fcHeroZ = this.fcHero.clone().sub(this.fcCamPos).dot(this.fcCamDir);
      this.fcHeroNdc.copy(this.fcHero).project(camera);
    }
  }

  /** Nur fuer Waechter: groesste aktive Lebensdauer (s). */
  maxLifeActive(): number {
    let m = 0;
    for (let i = 0; i < this.active; i++) if (this.maxLife[i] > m) m = this.maxLife[i];
    return m;
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size: number, grow: number,
    cr: number, cg: number, cb: number, peakAlpha = 0.45,
  ): void {
    let i = this.active;
    if (i >= this.capacity) i = 0;
    else this.active++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.baseSize[i] = size; this.grow[i] = grow;
    this.r[i] = cr; this.g[i] = cg; this.b[i] = cb;
    this.peak[i] = peakAlpha;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 3] = cr; this.col[i * 3 + 1] = cg; this.col[i * 3 + 2] = cb;
    this.size[i] = size; this.alpha[i] = 0;
  }

  update(dt: number): void {
    let n = this.active;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) {
          this.px[i] = this.px[n]; this.py[i] = this.py[n]; this.pz[i] = this.pz[n];
          this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n];
          this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n];
          this.baseSize[i] = this.baseSize[n]; this.grow[i] = this.grow[n];
          this.r[i] = this.r[n]; this.g[i] = this.g[n]; this.b[i] = this.b[n];
          this.peak[i] = this.peak[n];
        }
        i--;
        continue;
      }
      this.vx[i] *= Math.max(0, 1 - 0.8 * dt);
      this.vz[i] *= Math.max(0, 1 - 0.8 * dt);
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      const o = i * 3;
      this.pos[o] = this.px[i]; this.pos[o + 1] = this.py[i]; this.pos[o + 2] = this.pz[i];
      this.col[o] = this.r[i]; this.col[o + 1] = this.g[i]; this.col[o + 2] = this.b[i];
      this.size[i] = this.baseSize[i] + this.grow[i] * (1 - t);
      const fadeIn = Math.min(1, (1 - t) * 6);
      this.alpha[i] = fadeIn * t * t * this.peak[i];
      if (this.frontCullOn && this.fcCamera) {
        // K486: liegt der Punkt zwischen Kamera und Spielfigur und ueberdeckt
        // sie (Bildmitte), wird er ausgeblendet -> Figur bleibt lesbar.
        this.fcP.set(this.px[i], this.py[i], this.pz[i]);
        const vz = this.fcP.clone().sub(this.fcCamPos).dot(this.fcCamDir);
        if (vz < this.fcHeroZ - 0.05) {
          const dHero = Math.hypot(this.px[i] - this.fcHero.x, this.pz[i] - this.fcHero.z);
          this.fcNdc.copy(this.fcP).project(this.fcCamera);
          const aspect = this.fcCamera instanceof THREE.PerspectiveCamera ? this.fcCamera.aspect : 1;
          const dx = (this.fcNdc.x - this.fcHeroNdc.x) * aspect;
          const dy = this.fcNdc.y - this.fcHeroNdc.y;
          if (dHero < 1.2 || Math.hypot(dx, dy) < 0.22) this.alpha[i] = 0;
        }
      }
    }
    this.active = n;
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.active = 0;
    this.points.geometry.setDrawRange(0, 0);
  }

  get count(): number {
    return this.active;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/** Aufgeworfene Erdbrocken (InstancedMesh, echte 3D-Koerper). */
export class RockSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly cap: number;
  private active = 0;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size: Float32Array;
  private readonly rx: Float32Array;
  private readonly ry: Float32Array;
  private readonly rz: Float32Array;
  private readonly spinX: Float32Array;
  private readonly spinY: Float32Array;
  private readonly groundY: Float32Array;
  private readonly dummy = new THREE.Object3D();

  constructor(capacity: number) {
    this.cap = capacity;
    // K84: rundliche Erdkrume mit Material (keine schwarzen Icosaeder-Kloetze).
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 1.0, metalness: 0.0 });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.name = "spell-rocks";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.count = 0;
    this.px = new Float32Array(capacity); this.py = new Float32Array(capacity); this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity); this.vy = new Float32Array(capacity); this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity); this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.rx = new Float32Array(capacity); this.ry = new Float32Array(capacity); this.rz = new Float32Array(capacity);
    this.spinX = new Float32Array(capacity); this.spinY = new Float32Array(capacity);
    this.groundY = new Float32Array(capacity);
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size: number, groundY: number,
    seed = 1,
  ): void {
    let i = this.active;
    if (i >= this.cap) i = 0;
    else this.active++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size[i] = size;
    this.groundY[i] = groundY;
    this.rx[i] = (seed * 1.3) % 6.28; this.ry[i] = (seed * 2.1) % 6.28; this.rz[i] = (seed * 0.7) % 6.28;
    this.spinX[i] = ((seed * 37) % 11) - 5;
    this.spinY[i] = ((seed * 53) % 13) - 6;
  }

  update(dt: number): void {
    let n = this.active;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) {
          this.px[i] = this.px[n]; this.py[i] = this.py[n]; this.pz[i] = this.pz[n];
          this.vx[i] = this.vx[n]; this.vy[i] = this.vy[n]; this.vz[i] = this.vz[n];
          this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n];
          this.size[i] = this.size[n]; this.groundY[i] = this.groundY[n];
          this.rx[i] = this.rx[n]; this.ry[i] = this.ry[n]; this.rz[i] = this.rz[n];
          this.spinX[i] = this.spinX[n]; this.spinY[i] = this.spinY[n];
        }
        i--;
        continue;
      }
      this.vy[i] -= 13.5 * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < this.groundY[i] + this.size[i] * 0.5) {
        this.py[i] = this.groundY[i] + this.size[i] * 0.5;
        this.vy[i] = Math.abs(this.vy[i]) * 0.28;
        this.vx[i] *= 0.55; this.vz[i] *= 0.55;
        this.spinX[i] *= 0.4; this.spinY[i] *= 0.4;
      }
      this.rx[i] += this.spinX[i] * dt;
      this.ry[i] += this.spinY[i] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      const s = this.size[i] * Math.min(1, t * 4.0);
      this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      this.dummy.rotation.set(this.rx[i], this.ry[i], this.rz[i]);
      this.dummy.scale.set(s * 1.15, s * 0.8, s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.active = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.active = 0;
    this.mesh.count = 0;
  }

  get count(): number {
    return this.active;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

export const DECAL_VERT = /* glsl */ `
attribute float iAge;
attribute float iSeed;
attribute float iKind;
varying vec2 vUv;
varying float vAge;
varying float vSeed;
varying float vKind;
void main() {
  vUv = uv;
  vAge = iAge;
  vSeed = iSeed;
  vKind = iKind;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const DECAL_FRAG = /* glsl */ `
precision highp float;
uniform float uTablet;
varying vec2 vUv;
varying float vAge;
varying float vSeed;
varying float vKind;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  float v = 0.0;
  v += 0.55 * vnoise(p);
  v += 0.30 * vnoise(p * 2.07 + 3.1);
  v += 0.15 * vnoise(p * 4.13 - 1.7);
  return v;
}
vec2 hash22(vec2 p) {
  return vec2(hash21(p + vec2(1.7, 9.2)), hash21(p + vec2(8.3, 2.8)));
}
float voronoiEdge(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; }
      else if (d < f2) { f2 = d; }
    }
  }
  return sqrt(f2) - sqrt(f1);
}
// Unregelmaessiges Erd-Rissnetz (Voronoi-Fraktur mit Domain-Warp) statt
// radialer Speichen: die Risse folgen keiner Winkelteilung um die Mitte.
float earthCracks(vec2 c, float seed, float ang, float r, float wide) {
  // K148: Auf halber Tablet-Aufloesung sind die feinen Risse (<1 px) nach
  // Post/Upstream nicht mehr lesbar; dort groebere Zellen und breitere Risse.
  vec2 wp = c * mix(2.6, 1.75, wide) + vec2(seed * 5.3, seed * 3.1);
  vec2 warp = vec2(fbm2(wp * 1.15 + 2.3), fbm2(wp * 1.15 + 7.9)) - 0.5;
  float e1 = voronoiEdge(wp * 1.45 + warp * 1.35);
  float e2 = voronoiEdge(wp * 3.05 + warp * 2.1 + 4.7);
  float patchy = smoothstep(0.34, 0.64, fbm2(c * 3.3 + vec2(seed * 11.0, seed * 7.0)));
  float reachN = fbm2(vec2(cos(ang), sin(ang)) * 1.9 + seed * 5.0);
  float reach = mix(0.60, 0.97, reachN);
  float rad = smoothstep(reach, reach - 0.24, r) * smoothstep(0.02, 0.11, r);
  float w1 = mix(0.058, 0.115, wide);
  float w2 = mix(0.040, 0.070, wide);
  float c1 = smoothstep(w1, 0.0, e1);
  float c2 = smoothstep(w2, 0.0, e2) * smoothstep(mix(0.42, 0.54, wide), mix(0.70, 0.78, wide), fbm2(c * 5.1 + seed * 4.0));
  return clamp((c1 + c2 * mix(0.55, 0.30, wide)) * rad * (mix(0.42, 0.72, wide) + mix(0.58, 0.28, wide) * patchy), 0.0, 1.0);
}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;
  float ang = atan(c.y, c.x);
  float n = fbm2(vUv * 4.2 + vec2(vSeed * 17.3, vSeed * 9.1));
  if (vKind < 0.5) {
    // K438: dunkler Brandfleck mit schmalem glimmendem Rand, der in 1,5 s
    // erlischt. Kein leuchtender Fleck: Fuellung verkohlt/dunkel, Glut nur
    // als schmales Band am Rand (keine grosse orange Scheibe).
    float edge = 0.74 + 0.20 * n;
    float burn = smoothstep(edge, edge * 0.35, r);
    float fade = 1.0 - smoothstep(0.78, 1.0, vAge);
    float rim = smoothstep(edge * 0.68, edge * 0.98, r) * smoothstep(edge * 1.06, edge * 0.96, r);
    float heat = exp(-vAge * 3.2);
    float fleck = smoothstep(0.45, 0.85, fbm2(vUv * 8.0 + vSeed * 5.0));
    vec3 charCol = mix(vec3(0.020, 0.016, 0.013), vec3(0.050, 0.034, 0.024), fleck);
    vec3 rimCol = mix(vec3(0.040, 0.026, 0.018), vec3(0.15, 0.035, 0.008), heat * (0.35 + 0.65 * n));
    vec3 col = mix(charCol, rimCol, clamp(rim * 0.85, 0.0, 1.0));
    float alpha = clamp((burn * 0.56 + rim * 0.36 * heat) * fade, 0.0, 0.86);
    gl_FragColor = vec4(col, alpha);
  } else if (vKind < 1.5) {
    // Blitz-Brandfleck (kind 1): unregelmaessige verkohlte Flaeche mit Brandrand
    // und Erd-Rissnetz (Voronoi-Fraktur) bis 2,0 m, keine radialen Speichen.
    if (uTablet > 0.5) {
      // K148 Tablet: ausgefranster Rand mit Luecken, ungleicher Breite,
      // dunklen Brandflecken und heller Glut nur an wenigen Stellen; Risse
      // bleiben bei halber Aufloesung als kraeftige Furchen lesbar.
      float nA = fbm2(vUv * 3.8 + vec2(vSeed * 17.3, vSeed * 9.1));
      float nB = fbm2(vUv * 8.5 + vec2(vSeed * 5.7, vSeed * 12.4));
      float nC = fbm2(vUv * 15.0 - vec2(vSeed * 7.1, vSeed * 3.3));
      float edgeR = 0.54 + 0.34 * nA + 0.14 * (nB - 0.5) + 0.07 * (nC - 0.5);
      float burn = smoothstep(edgeR + 0.07, edgeR - 0.09, r);
      float fleck = smoothstep(0.54, 0.70, fbm2(vUv * 7.0 + vec2(vSeed * 31.0, vSeed * 19.0)));
      float fleckMask = fleck * smoothstep(edgeR + 0.24, edgeR - 0.02, r) * smoothstep(0.15, 0.35, r);
      float charMask = clamp(burn + fleckMask * 0.85, 0.0, 1.0);
      float patchN = fbm2(vec2(ang * 2.6 + vSeed * 13.0, r * 3.2 + vSeed * 4.0));
      float gapN = fbm2(vUv * 11.0 + vec2(vSeed * 23.0, vSeed * 7.0));
      float glowMask = smoothstep(0.42, 0.60, patchN * 0.72 + gapN * 0.28);
      float rimW = 0.032 + 0.055 * smoothstep(0.25, 0.75, nB);
      float rimDist = (r - edgeR + 0.02) / rimW;
      float rim = exp(-rimDist * rimDist) * glowMask * (0.30 + 0.70 * smoothstep(0.30, 0.70, nC));
      float cracks = earthCracks(c, vSeed, ang, r, 1.0);
      float veinN = fbm2(vUv * 1.8 + vec2(vSeed * 19.3, vSeed * 11.7));
      float vein = smoothstep(0.25, 0.65, 0.5 + 0.5 * sin(ang * 3.0 + vSeed * 17.0)) * (0.45 + 0.55 * smoothstep(0.34, 0.48, veinN));
      float fade = 1.0 - smoothstep(0.80, 1.0, vAge);
      float glow = exp(-vAge * 2.4);
      float heat = exp(-vAge * 2.4);
      vec3 charCol = mix(vec3(0.016, 0.014, 0.012), vec3(0.052, 0.032, 0.021), clamp(0.20 + 0.80 * nB, 0.0, 1.0));
      vec3 rimCol = mix(vec3(0.050, 0.034, 0.022), vec3(0.72, 0.22, 0.04), clamp(glow * 1.0, 0.0, 1.0));
      vec3 crackCol = mix(vec3(0.008, 0.007, 0.006), vec3(0.95, 0.38, 0.08), clamp((0.16 + 0.84 * vein) * heat, 0.0, 1.0));
      vec3 col = charCol;
      col = mix(col, rimCol, clamp(rim * 0.95, 0.0, 1.0));
      col = mix(col, crackCol, clamp(cracks * 0.90, 0.0, 1.0));
      float alpha = clamp((charMask * 0.76 + rim * 0.28 + cracks * (0.58 + vein * heat * 0.24)) * fade, 0.0, 0.95);
      gl_FragColor = vec4(col, alpha);
    } else {
      float edgeR = 0.60 + 0.30 * n + 0.08 * (fbm2(vUv * 9.0 + vSeed * 2.0) - 0.5);
      float burn = smoothstep(edgeR + 0.06, edgeR - 0.26, r);
      float rim = smoothstep(edgeR - 0.15, edgeR - 0.01, r) * smoothstep(edgeR + 0.07, edgeR - 0.01, r) * (0.30 + 0.70 * smoothstep(0.28, 0.72, n));
      float cracks = earthCracks(c, vSeed, ang, r, 0.0);
      float fade = 1.0 - smoothstep(0.80, 1.0, vAge);
      float glow = exp(-vAge * 4.6);
      vec3 charCol = vec3(0.020, 0.018, 0.017);
      vec3 rimCol = mix(vec3(0.052, 0.036, 0.025), vec3(0.62, 0.22, 0.04), clamp(glow * 0.75, 0.0, 1.0));
      vec3 crackCol = mix(vec3(0.024, 0.020, 0.017), vec3(0.78, 0.32, 0.06), clamp(glow * 0.65, 0.0, 1.0));
      vec3 col = mix(charCol, rimCol, clamp(rim * 1.10, 0.0, 1.0));
      col = mix(col, crackCol, clamp(cracks * 0.85, 0.0, 1.0));
      float alpha = clamp((burn * 0.62 + rim * 0.34 + cracks * 0.55) * fade, 0.0, 0.95);
      gl_FragColor = vec4(col, alpha);
    }
  } else if (vKind < 2.5) {
    // Glimmende Risse (kind 2): unregelmaessige Erdrisse bis r=1 (Radius 2,0 m),
    // kuehlen von heller Glut zu dunklem Brandriss; kein Speichenring.
    if (uTablet > 0.5) {
      float cracks = earthCracks(c, vSeed, ang, r, 1.0);
      float veinN = fbm2(vUv * 1.8 + vec2(vSeed * 19.3, vSeed * 11.7));
      float vein = smoothstep(0.25, 0.65, 0.5 + 0.5 * sin(ang * 3.0 + vSeed * 17.0)) * (0.45 + 0.55 * smoothstep(0.34, 0.48, veinN));
      float fade = 1.0 - smoothstep(0.82, 1.0, vAge);
      float heat = exp(-vAge * 2.2);
      vec3 hotCol = mix(vec3(0.12, 0.055, 0.025), vec3(1.0, 0.42, 0.10), clamp(heat, 0.0, 1.0));
      vec3 col = mix(vec3(0.016, 0.013, 0.011), hotCol, clamp((0.14 + 0.86 * vein) * heat, 0.0, 1.0));
      float alpha = clamp(cracks * (0.36 + 0.55 * vein * heat) * fade, 0.0, 0.94);
      gl_FragColor = vec4(col, alpha);
    } else {
      float cracks = earthCracks(c, vSeed, ang, r, 0.0);
      float fade = 1.0 - smoothstep(0.82, 1.0, vAge);
      float heat = exp(-vAge * 3.4);
      vec3 hotCol = mix(vec3(0.10, 0.055, 0.032), vec3(1.0, 0.72, 0.34), clamp(heat * 1.2, 0.0, 1.0));
      vec3 col = mix(vec3(0.030, 0.026, 0.022), hotCol, clamp(heat * 1.1, 0.0, 1.0));
      float alpha = clamp(cracks * (0.42 + 0.72 * heat) * fade + cracks * 0.14, 0.0, 0.96);
      gl_FragColor = vec4(col, alpha);
    }
  } else if (vKind < 3.5) {
    // Vorzeichen-Risse (kind 3): kaltes, unregelmaessiges Glimmen entlang
    // feiner Erdrisse, kein Reifen und keine radialen Speichen.
    float cracks = earthCracks(c, vSeed, ang, r, 0.0);
    float pulse = 0.72 + 0.28 * sin(vAge * 70.0 + vSeed * 9.0);
    float fade = 1.0 - smoothstep(0.78, 1.0, vAge);
    vec3 col = vec3(0.55, 0.78, 1.25);
    float alpha = cracks * pulse * fade * 0.90;
    gl_FragColor = vec4(col, alpha);
  } else {
    // Staubwelle (kind 4): weiche, helle Staubschwaden bis r=1 (2,0 m) —
    // keine harte Ringlinie und keine dunklen Klotz-Optik.
    float e = 1.0 - pow(1.0 - clamp(vAge, 0.0, 1.0), 2.2);
    float radius = mix(0.16, 0.84, e);
    float width = mix(0.44, 0.30, e);
    float ringN = fbm2(vec2(ang * 3.1 + vSeed * 7.0, r * 4.0 + vSeed * 3.0));
    float streak = fbm2(vec2(ang * 7.0 - vSeed * 4.0, r * 2.2 + vSeed * 6.0));
    float band = smoothstep(width, 0.0, abs(r - radius - (ringN - 0.5) * 0.34));
    float ragged = smoothstep(0.26, 0.70, ringN * 0.75 + streak * 0.45);
    float fade = 1.0 - smoothstep(0.42, 1.0, vAge);
    vec3 col = mix(vec3(0.065, 0.055, 0.044), vec3(0.16, 0.14, 0.115), ringN);
    float alpha = band * ragged * fade * 0.30;
    gl_FragColor = vec4(col, alpha);
  }
}
`;

const RING_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vAge;
varying float vSeed;
varying float vKind;
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.02) discard;
  if (vKind < 0.5) {
    // Druckwelle: waechst bis exakt an den Rand (Radius 2,0 m) und haelt dort.
    float e = 1.0 - pow(1.0 - clamp(vAge * 1.45, 0.0, 1.0), 3.0);
    float radius = mix(0.12, 0.965, e);
    float width = mix(0.14, 0.065, e);
    float band = smoothstep(width, 0.0, abs(r - radius));
    float hold = 1.0 - smoothstep(0.74, 1.0, vAge);
    float inner = smoothstep(0.92, 0.25, r) * 0.16 * (1.0 - e * 0.5);
    float a = (band * 2.2 + inner) * hold;
    vec3 col = mix(vec3(0.42, 0.60, 1.0), vec3(0.92, 0.97, 1.0), band);
    gl_FragColor = vec4(col * a, 1.0);
  } else if (vKind < 1.5) {
    // Vorzeichen-Ring: fester Radius 2,0 m, kaltes Flackern vor dem Schlag.
    float band = smoothstep(0.12, 0.0, abs(r - 0.955));
    float disc = smoothstep(0.955, 0.88, r) * 0.22;
    float pulse = 0.72 + 0.28 * sin(vAge * 55.0 + vSeed * 9.0);
    float a = (band * 2.6 + disc) * pulse * (1.0 - smoothstep(0.80, 1.0, vAge));
    gl_FragColor = vec4(vec3(0.56, 0.76, 1.0) * a, 1.0);
  } else {
    // K452: warmer Einschlagsschein am Boden bis 2,0 m, 0,15 s (additiv,
    // weicher Rand, keine Scheibe/kein Ring). Hebt Boden/Albedo warm an.
    float fall = pow(clamp(1.0 - r, 0.0, 1.0), 1.15);
    float fade = 1.0 - smoothstep(0.55, 1.0, vAge);
    float pulse = 1.0 - 0.22 * vAge;
    vec3 col = vec3(1.0, 0.40, 0.10) * fall * fade * pulse * 0.040;
    gl_FragColor = vec4(col, 1.0);
  }
}
`;

/** Instanzierte Boden-Decals (Feuer-/Blitz-Brandfleck, Normal-Blending). */
class QuadLayer {
  private static readonly qTmp = new THREE.Quaternion();
  private static readonly pTmp = new THREE.Vector3();
  private static readonly sTmp = new THREE.Vector3();
  private static readonly upTmp = new THREE.Vector3(0, 1, 0);
  private static readonly nTmp = new THREE.Vector3(0, 1, 0);
  private static readonly mTmp = new THREE.Matrix4();
  readonly mesh: THREE.InstancedMesh;
  private readonly cap: number;
  protected active = 0;
  private readonly pos: Float32Array;
  private readonly size: Float32Array;
  private readonly age: Float32Array;
  private readonly seed: Float32Array;
  private readonly kind: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly iAge: Float32Array;
  private readonly iSeed: Float32Array;
  private readonly iKind: Float32Array;
  private readonly attrAge: THREE.InstancedBufferAttribute;
  private readonly attrSeed: THREE.InstancedBufferAttribute;
  private readonly attrKind: THREE.InstancedBufferAttribute;
  private readonly mat: THREE.ShaderMaterial;

  constructor(capacity: number, frag: string, additive: boolean, renderOrder: number, name: string, tablet = false) {
    this.cap = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.seed = new Float32Array(capacity);
    this.kind = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.iAge = new Float32Array(capacity);
    this.iSeed = new Float32Array(capacity);
    this.iKind = new Float32Array(capacity);
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    this.attrAge = new THREE.InstancedBufferAttribute(this.iAge, 1).setUsage(THREE.DynamicDrawUsage);
    this.attrSeed = new THREE.InstancedBufferAttribute(this.iSeed, 1).setUsage(THREE.DynamicDrawUsage);
    this.attrKind = new THREE.InstancedBufferAttribute(this.iKind, 1).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute("iAge", this.attrAge);
    quad.setAttribute("iSeed", this.attrSeed);
    quad.setAttribute("iKind", this.attrKind);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: DECAL_VERT,
      fragmentShader: frag,
      uniforms: { uTablet: { value: tablet ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: additive ? -3 : -2,
      polygonOffsetUnits: additive ? -3 : -2,
    });
    this.mesh = new THREE.InstancedMesh(quad, this.mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.name = name;
    this.mesh.count = 0;
  }

  spawn(x: number, y: number, z: number, size: number, life: number, seed: number, kind: number): void {
    let i = this.active;
    if (i >= this.cap) i = 0;
    else this.active++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.age[i] = 0;
    this.seed[i] = seed;
    this.kind[i] = kind;
  }

  update(dt: number): void {
    let n = this.active;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) {
          this.pos[i * 3] = this.pos[n * 3]; this.pos[i * 3 + 1] = this.pos[n * 3 + 1]; this.pos[i * 3 + 2] = this.pos[n * 3 + 2];
          this.size[i] = this.size[n]; this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n];
          this.age[i] = this.age[n]; this.seed[i] = this.seed[n]; this.kind[i] = this.kind[n];
        }
        i--;
        continue;
      }
      this.age[i] = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
    }
    this.active = n;
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    const q = QuadLayer.qTmp, p = QuadLayer.pTmp, sc = QuadLayer.sTmp, up = QuadLayer.upTmp, nm = QuadLayer.nTmp;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      const sz = this.size[i];
      const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2];
      // K368: Bodenabziehbilder und Ringe legen sich an die Gelaendeneigung.
      const d = 0.5;
      const hx = (heightNearest(x + d, z) - heightNearest(x - d, z)) / (2 * d);
      const hz = (heightNearest(x, z + d) - heightNearest(x, z - d)) / (2 * d);
      nm.set(-hx, 1, -hz).normalize();
      q.setFromUnitVectors(up, nm);
      p.set(x, y, z);
      sc.set(sz, 1, sz);
      QuadLayer.mTmp.compose(p, q, sc);
      QuadLayer.mTmp.toArray(arr, o);
      this.iAge[i] = this.age[i];
      this.iSeed[i] = this.seed[i];
      this.iKind[i] = this.kind[i];
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.attrAge.needsUpdate = true;
    this.attrSeed.needsUpdate = true;
    this.attrKind.needsUpdate = true;
  }

  clear(): void {
    this.active = 0;
    this.mesh.count = 0;
  }

  get count(): number {
    return this.active;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}

export class DecalSystem extends QuadLayer {
  constructor(capacity: number, tablet = false) {
    super(capacity, DECAL_FRAG, false, 2, "spell-decals", tablet);
  }
}

export class RingSystem extends QuadLayer {
  constructor(capacity: number) {
    super(capacity, RING_FRAG, true, 4, "spell-rings");
  }
}

export function makeSparkPools(tier: EffectTier): { sparks: SparkSystem; smoke: SmokeSystem; rocks: RockSystem } {
  return {
    sparks: new SparkSystem(tier.maxSparks),
    smoke: new SmokeSystem(tier.maxSmoke),
    rocks: new RockSystem(tier.earthClods),
  };
}
