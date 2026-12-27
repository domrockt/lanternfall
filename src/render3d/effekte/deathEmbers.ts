/**
 * K411 (EFFEKTE): Verloesch-Funken bei Gegnertod statt grosser weicher
 * Billboards (vorher FX_QUAD DEATH, 1,3 m Scheibe). Klein (hoechstens 4 px
 * im 1280x720-Bild), wenige (hoechstens 12 gleichzeitig), steigen auf und
 * verglimmen (Farbe kuehlt warm -> rot, Groesse/Deckkraft fallen).
 * Keine Allokation im Frame-Hot-Path.
 */
import * as THREE from "three";

/** Harte Obergrenze gleichzeitig sichtbarer Todes-Funken (K411). */
export const DEATH_EMBER_CAP = 12;
/** Funken je Gegnertod (PC / Tablet); Kapazitaet deckelt die Summe auf 12. */
export const DEATH_EMBERS_PC = 4;
export const DEATH_EMBERS_TABLET = 3;
/** Groesster Bildpunkt-Durchmesser im 1280x720-Belegbild (K411). */
export const DEATH_EMBER_MAX_PX = 4;
/** Basisgroesse in Welt-Metern (vor Punkt-Skalierung), bewusst winzig. */
export const DEATH_EMBER_SIZE_MIN = 0.040;
export const DEATH_EMBER_SIZE_MAX = 0.050;

const HOT: readonly [number, number, number] = [0.88, 0.70, 0.34];
const COOL: readonly [number, number, number] = [0.58, 0.18, 0.05];

const VERT = /* glsl */ `
uniform float uPointScale;
uniform float uMaxPx;
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPointScale / max(0.15, -mv.z), 1.0, uMaxPx);
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const FRAG = /* glsl */ `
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

/** Bildpunktgroesse eines Funkens (Framebuffer-px) — Spiegel des Vertex-Shaders. */
export function emberPointPx(aSize: number, pointScale: number, depth: number, maxPx: number): number {
  const raw = aSize * pointScale / Math.max(0.15, depth);
  return Math.max(1, Math.min(maxPx, raw));
}

/** Punkt-Skala wie HitVfx/SpellVfx: Pixelgroesse in der Zeichenflaeche (lowResH). */
export function emberPointScale(lowResH: number, fovDeg: number): number {
  return (lowResH * 0.5 / Math.tan((fovDeg * Math.PI) / 360)) * 1.45;
}

/** Maximal erlaubter Punktdurchmesser in der Zeichenflaeche: 4 px im 720p-Bild. */
export function emberMaxPx(lowResH: number): number {
  return DEATH_EMBER_MAX_PX * (lowResH / 720);
}

export class DeathEmberSystem {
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
  private active = 0;
  private readonly material: THREE.ShaderMaterial;
  private rngState = 0x411c0de;

  constructor() {
    const cap = DEATH_EMBER_CAP;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.px = new Float32Array(cap);
    this.py = new Float32Array(cap);
    this.pz = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.vz = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.baseSize = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uPointScale: { value: 1260 }, uMaxPx: { value: 4 } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.name = "death-embers";
    this.points.renderOrder = 8;
    this.points.frustumCulled = false;
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  setPointScale(v: number): void {
    this.material.uniforms.uPointScale.value = v;
  }

  setMaxPx(v: number): void {
    this.material.uniforms.uMaxPx.value = v;
  }

  /** Ein Todesort: `count` kleine Funken mit Auftrieb. */
  spawnBurst(x: number, y: number, z: number, count: number): void {
    const n = Math.max(1, Math.min(DEATH_EMBER_CAP, Math.floor(count)));
    for (let k = 0; k < n; k++) {
      let i = this.active;
      if (i >= DEATH_EMBER_CAP) {
        // Aeltester Funke weicht (Slot 0), deterministisch; active bleibt <= 12.
        i = 0;
      } else {
        this.active++;
      }
      const a = this.rand() * Math.PI * 2;
      const lat = 0.05 + this.rand() * 0.16;
      this.px[i] = x + (this.rand() - 0.5) * 0.18;
      this.py[i] = y + (this.rand() - 0.5) * 0.12;
      this.pz[i] = z + (this.rand() - 0.5) * 0.18;
      this.vx[i] = Math.cos(a) * lat;
      this.vy[i] = 0.55 + this.rand() * 0.55;
      this.vz[i] = Math.sin(a) * lat;
      const life = 0.55 + this.rand() * 0.45;
      this.life[i] = life;
      this.maxLife[i] = life;
      this.baseSize[i] = DEATH_EMBER_SIZE_MIN + this.rand() * (DEATH_EMBER_SIZE_MAX - DEATH_EMBER_SIZE_MIN);
      this.pos[i * 3] = this.px[i];
      this.pos[i * 3 + 1] = this.py[i];
      this.pos[i * 3 + 2] = this.pz[i];
      this.col[i * 3] = HOT[0];
      this.col[i * 3 + 1] = HOT[1];
      this.col[i * 3 + 2] = HOT[2];
      this.size[i] = this.baseSize[i];
      this.alpha[i] = 1;
    }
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
        }
        i--;
        continue;
      }
      const k = Math.max(0, 1 - 0.9 * dt);
      this.vx[i] *= k;
      this.vz[i] *= k;
      // Auftrieb: Funken steigen auf, statt am Boden zu stehen.
      this.vy[i] = this.vy[i] * k + 0.45 * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      const o = i * 3;
      this.pos[o] = this.px[i];
      this.pos[o + 1] = this.py[i];
      this.pos[o + 2] = this.pz[i];
      // Verglimmen: Farbe kuehlt warm -> rot, Groesse und Helligkeit fallen.
      this.col[o] = COOL[0] + (HOT[0] - COOL[0]) * t;
      this.col[o + 1] = COOL[1] + (HOT[1] - COOL[1]) * t;
      this.col[o + 2] = COOL[2] + (HOT[2] - COOL[2]) * t;
      this.size[i] = this.baseSize[i] * (0.45 + 0.55 * t);
      this.alpha[i] = t;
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

  get pointScale(): number {
    return this.material.uniforms.uPointScale.value as number;
  }

  get maxPx(): number {
    return this.material.uniforms.uMaxPx.value as number;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
