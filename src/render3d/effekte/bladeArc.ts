/**
 * K474 (EFFEKTE): Klingenbogen des Kettenflegels (flail) statt grauem
 * Boden-Zackenring.
 *
 * Befund (Team, Kopf ebd31977): Der alte Flail-Schwung war ein flaches
 * Boden-Decal (`flail-swing`, GroundFxLayer) mit zwei gespiegelten Sicheln
 * (L5+ Rückschwung) — im Standbild ein gleich breites, gleich helles graues
 * Zackenband ohne Anfang, Richtung und Licht. Diese Datei zeichnet den
 * Schwung neu als:
 *  - echte 3D-Klinge (dunkler kalter Stahl, schmale helle Mondkante) am
 *    Trefferradius, 0,9-1,3 m lang, 0,8 m über dem Boden;
 *  - Schweif 90 Grad hinter der Klinge (an der Klinge schmal/hell, nach
 *    hinten breiter/dunkler/durchsichtig bis 0, Fasern längs der Bahn);
 *  - weicher Schatten darunter auf dem Boden;
 *  - kurzer Funke + Knochensplitter in Flugrichtung, 0,15 s.
 *
 * Gameplay bleibt unberührt: Radius, Bogen (±π/2.2 um die Blickachse, ab L5
 * beidseitig) und Takt kommen aus `src/data/weapons.ts` / der Sim. Die
 * gezeichnete Schneide liegt exakt auf dem Trefferradius (Test).
 *
 * Beleuchtung: MeshStandardMaterial ohne Eigenfarbe — Mond (kalt),
 * Laterne/Feuer (warm) und scene.environment färben die Klinge; nur die
 * schmale Mondkante ist etwas heller.
 */
import * as THREE from "three";
import { WEAPONS } from "../../data/weapons";
import { pxToM } from "../../sim/units";
import { heightNearest } from "../worldfield";

/** Fester Vertrag des Flail-Klingenbogens (Test + Beleg). */
export const FLAIL_BLADE = {
  /** Höhe über dem Boden (0,7-0,9 m). */
  heightM: 0.8,
  /** Schweif hinter der Klinge (70-110 Grad). */
  trailArcRad: (90 * Math.PI) / 180,
  /** Sichtbare Dauer eines Schwungs (wie das alte Decal 0,30 s). */
  durationS: 0.3,
  /** Klingenlänge je Stufe (0,9-1,3 m). */
  bladeLenMinM: 0.9,
  bladeLenMaxM: 1.3,
  /** Treffer-Sektor der Sim (`FLAIL_HALF_ARC_RAD = π/2.2`). */
  halfArcRad: Math.PI / 2.2,
  /** Treffer-Funke/Splitter leben 0,15 s. */
  hitFxS: 0.15,
  /** Weicher Schatten darunter (max. Deckung). */
  shadowAlpha: 0.4,
  /** Gleichzeitige Schwünge (Kapazität). */
  cap: 6,
  /** Klingen-Segmente längs des Bogens. */
  seg: 6,
  /** Schweif-Segmente. */
  trailSeg: 16,
  /** Schatten-Segmente. */
  shadowSeg: 12,
} as const;

export interface FlailBladeSpec {
  level: number;
  radiusM: number;
  bladeLenM: number;
  /** Winkelbreite der Klinge am Trefferradius (Bogenlänge / Radius). */
  bladeArcRad: number;
  /** 1 = ein Bogen vorn; 2 = zusätzlich der gespiegelte Bogen hinten (L5+). */
  blades: 1 | 2;
  halfArcRad: number;
  trailArcRad: number;
  durationS: number;
  heightM: number;
}

/** Nächstliegende Flail-Stufe (1..8) zu einem Trefferradius in px. */
export function flailLevelForRadiusPx(radiusPx: number): number {
  const levels = (WEAPONS.flail.levels ?? []) as readonly { level?: number; radius?: number }[];
  if (levels.length === 0) return 1;
  if (!(radiusPx > 0)) return levels[levels.length - 1].level ?? levels.length;
  let best = 1;
  let bestD = Number.POSITIVE_INFINITY;
  for (let i = 0; i < levels.length; i++) {
    const r = levels[i].radius ?? 0;
    if (!(r > 0)) continue;
    const d = Math.abs(r - radiusPx);
    if (d < bestD) { bestD = d; best = levels[i].level ?? i + 1; }
  }
  return best;
}

/**
 * Sichtbarer Schwung-Vertrag aus dem Trefferradius der Sim (px).
 * Klinge: Länge wächst mit der Stufe 0,9 -> 1,3 m; ab L5 zweite Klinge
 * (beidseitig, wie `count >= 2` in weapons.ts). Der Kreisradius bleibt der
 * Trefferradius — höhere Stufen werden nicht nur ein größerer Kreis.
 */
export function flailBladeSpec(radiusPx: number): FlailBladeSpec {
  const levels = (WEAPONS.flail.levels ?? []) as readonly { level?: number; radius?: number; count?: number }[];
  const level = flailLevelForRadiusPx(radiusPx);
  const lv = levels.find((l) => (l.level ?? 0) === level) ?? levels[level - 1];
  const radiusPxEff = radiusPx > 0 ? radiusPx : (lv?.radius ?? 94);
  const radiusM = pxToM(radiusPxEff);
  const t = Math.min(1, Math.max(0, (level - 1) / 7));
  const bladeLenM = FLAIL_BLADE.bladeLenMinM + (FLAIL_BLADE.bladeLenMaxM - FLAIL_BLADE.bladeLenMinM) * t;
  const bothSides = (lv?.count ?? 1) >= 2;
  return {
    level,
    radiusM,
    bladeLenM,
    bladeArcRad: bladeLenM / Math.max(0.25, radiusM),
    blades: bothSides ? 2 : 1,
    halfArcRad: FLAIL_BLADE.halfArcRad,
    trailArcRad: FLAIL_BLADE.trailArcRad,
    durationS: FLAIL_BLADE.durationS,
    heightM: FLAIL_BLADE.heightM,
  };
}

/** Äußerer Schneidenradius eines Schwungs in m (muss = Trefferradius sein). */
export function flailBladeTipRadiusM(spec: FlailBladeSpec): number {
  return spec.radiusM;
}

/** Liegt ein Punkt (relativ zum Helden) im gezeichneten Treffer-Sektor? */
export function flailBladeCovers(spec: FlailBladeSpec, dxM: number, dzM: number, lookAngle: number): boolean {
  const d = Math.hypot(dxM, dzM);
  if (d > spec.radiusM + 1e-6) return false;
  const a = Math.atan2(dzM, dxM);
  const diff = (x: number, y: number): number => {
    let v = x - y;
    while (v > Math.PI) v -= Math.PI * 2;
    while (v < -Math.PI) v += Math.PI * 2;
    return Math.abs(v);
  };
  if (diff(a, lookAngle) <= spec.halfArcRad) return true;
  return spec.blades >= 2 && diff(a, lookAngle + Math.PI) <= spec.halfArcRad;
}

interface Swing {
  active: boolean;
  age: number;
  cx: number;
  cz: number;
  groundY: number;
  lookAngle: number;
  spec: FlailBladeSpec;
  seed: number;
}

interface HitParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number;
  life: number;
  size: number;
  r: number; g: number; b: number;
  active: boolean;
}

const TRAIL_VERT = /* glsl */ `
attribute vec2 aUv;   // x = Bogenlaenge in m ab Klinge, y = 0 innen .. 1 aussen
attribute float aT;   // 0 an der Klinge .. 1 hinten
varying vec2 vUv;
varying float vT;
void main() {
  vUv = aUv;
  vT = aT;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const TRAIL_FRAG = /* glsl */ `
precision highp float;
uniform float uLife;
uniform float uSeed;
varying vec2 vUv;
varying float vT;
float hash11(float n) { return fract(sin(n * 127.1 + uSeed * 13.7) * 43758.5453); }
float vnoise(float x, float y) {
  float ix = floor(x), iy = floor(y);
  float fx = fract(x), fy = fract(y);
  fx = fx * fx * (3.0 - 2.0 * fx);
  fy = fy * fy * (3.0 - 2.0 * fy);
  float a = hash11(ix + iy * 57.0);
  float b = hash11(ix + 1.0 + iy * 57.0);
  float c = hash11(ix + (iy + 1.0) * 57.0);
  float d = hash11(ix + 1.0 + (iy + 1.0) * 57.0);
  return mix(mix(a, b, fx), mix(c, d, fx), fy);
}
void main() {
  // Fasern laengs der Bahn: fein ueber die Breite (y), langsam entlang des Bogens (x).
  float f1 = vnoise(vUv.y * 11.0 + 3.0, vUv.x * 1.6);
  float f2 = vnoise(vUv.y * 23.0 + 9.0, vUv.x * 2.9 + 4.0);
  float fiber = 0.32 + 0.68 * (0.62 * f1 + 0.38 * f2);
  // Quer weiche Kanten (kein Saegezahn).
  float edge = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
  // An der Klinge hell/schmal, nach hinten dunkler und bis 0 durchsichtig.
  float along = smoothstep(0.0, 0.05, vT) * pow(max(0.0, 1.0 - vT), 1.15);
  float a = edge * along * fiber * uLife * 0.88;
  if (a <= 0.004) discard;
  vec3 front = vec3(0.40, 0.46, 0.56);
  vec3 back = vec3(0.06, 0.075, 0.10);
  vec3 col = mix(front, back, clamp(vT * 1.15, 0.0, 1.0));
  gl_FragColor = vec4(col * (0.55 + 0.45 * fiber), a);
}
`;

const SHADOW_VERT = /* glsl */ `
attribute vec2 aUv;
attribute float aT;
varying vec2 vUv;
varying float vT;
void main() {
  vUv = aUv;
  vT = aT;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHADOW_FRAG = /* glsl */ `
precision highp float;
uniform float uLife;
uniform float uAlpha;
varying vec2 vUv;
varying float vT;
void main() {
  // Weicher Schatten: quer glockig, laengs an beiden Enden auslaufend.
  float across = smoothstep(0.0, 0.42, vUv.y) * (1.0 - smoothstep(0.58, 1.0, vUv.y));
  float along = smoothstep(0.0, 0.28, vT) * (1.0 - smoothstep(0.72, 1.0, vT));
  float a = across * along * uAlpha * uLife;
  if (a <= 0.003) discard;
  gl_FragColor = vec4(0.01, 0.012, 0.018, a);
}
`;

const PARTICLE_VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
uniform float uPxPerM;
varying vec4 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPxPerM / max(1.0, -mv.z), 1.0, 24.0);
  vColor = aColor;
  gl_Position = projectionMatrix * mv;
}
`;

const PARTICLE_FRAG = /* glsl */ `
precision highp float;
varying vec4 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float a = smoothstep(1.0, 0.25, d) * vColor.a;
  if (a <= 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}
`;

const SPLINTER_FRAG = /* glsl */ `
precision highp float;
varying vec4 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  // Kleiner heller Knochensplitter (Diamant).
  float d = abs(p.x) * 2.2 + abs(p.y) * 1.1;
  float a = smoothstep(0.62, 0.25, d) * vColor.a;
  if (a <= 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}
`;

/**
 * Dynamische Klingenbogen-Ebene. Ein Group mit:
 *  - Klingenkoerper (dunkler Stahl, MeshStandardMaterial)
 *  - schmale Mondkante (heller kalter Stahl)
 *  - Schweif (transparent, Fasern)
 *  - weicher Schatten am Boden
 *  - Funken (additiv) + Knochensplitter (normal)
 * Alle Puffer sind vorallokiert; update() schreibt nur Float32Arrays.
 */
export class BladeArcLayer {
  readonly group = new THREE.Group();
  readonly metrics = {
    active: 0,
    blades: 0,
    radiusM: 0,
    bladeLenM: 0,
    bladeArcDeg: 0,
    trailArcDeg: 0,
    heightM: FLAIL_BLADE.heightM,
    hits: 0,
    hitParticles: 0,
    updateMsAvg: 0,
    updateMsMax: 0,
  };

  private readonly swings: Swing[] = [];
  private cursor = 0;
  private readonly tablet: boolean;
  private readonly lowResH: () => number;
  private readonly fovDeg: () => number;

  // Klinge (Koerper + Kante)
  private readonly bodyGeo: THREE.BufferGeometry;
  private readonly edgeGeo: THREE.BufferGeometry;
  private readonly bodyPos: Float32Array;
  private readonly bodyNorm: Float32Array;
  private readonly edgePos: Float32Array;
  private readonly edgeNorm: Float32Array;
  private readonly bodyMesh: THREE.Mesh;
  private readonly edgeMesh: THREE.Mesh;

  // Schweif
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailPos: Float32Array;
  private readonly trailUv: Float32Array;
  private readonly trailT: Float32Array;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailMat: THREE.ShaderMaterial;

  // Schatten
  private readonly shadowGeo: THREE.BufferGeometry;
  private readonly shadowPos: Float32Array;
  private readonly shadowUv: Float32Array;
  private readonly shadowT: Float32Array;
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.ShaderMaterial;

  // Partikel
  private readonly sparkCap = 48;
  private readonly splinterCap = 36;
  private readonly sparks: HitParticle[] = [];
  private readonly splinters: HitParticle[] = [];
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly splinterGeo: THREE.BufferGeometry;
  private readonly sparkPos: Float32Array;
  private readonly sparkCol: Float32Array;
  private readonly sparkSize: Float32Array;
  private readonly splinterPos: Float32Array;
  private readonly splinterCol: Float32Array;
  private readonly splinterSize: Float32Array;
  private readonly sparkMat: THREE.ShaderMaterial;
  private readonly splinterMat: THREE.ShaderMaterial;
  private readonly sparkPoints: THREE.Points;
  private readonly splinterPoints: THREE.Points;

  constructor(scene: THREE.Scene, opts: { tablet?: boolean; lowResH?: () => number; fovDeg?: () => number } = {}) {
    this.tablet = opts.tablet === true;
    this.lowResH = opts.lowResH ?? (() => 720);
    this.fovDeg = opts.fovDeg ?? (() => 45);
    this.group.name = "blade-arc";

    const cap = FLAIL_BLADE.cap;
    const maxBlades = cap * 2;
    const seg = this.tablet ? 4 : FLAIL_BLADE.seg;
    const trailSeg = this.tablet ? 10 : FLAIL_BLADE.trailSeg;
    const shadowSeg = this.tablet ? 8 : FLAIL_BLADE.shadowSeg;

    for (let i = 0; i < cap; i++) {
      this.swings.push({
        active: false, age: 0, cx: 0, cz: 0, groundY: 0, lookAngle: 0,
        spec: flailBladeSpec(94), seed: i + 1,
      });
    }

    // --- Klinge: 5-Punkt-Querschnitt (Kante, obere Fase, Rücken oben,
    // Rücken unten, untere Fase) x (seg+1) Laengssegmente. ---
    const ring = 5;
    const bodyVertsPerBlade = ring * (seg + 1);
    this.bodyPos = new Float32Array(maxBlades * bodyVertsPerBlade * 3);
    const bodyIdx: number[] = [];
    for (let b = 0; b < maxBlades; b++) {
      const base = b * bodyVertsPerBlade;
      for (let s = 0; s < seg; s++) {
        for (let k = 0; k < ring; k++) {
          const k2 = (k + 1) % ring;
          const a = base + s * ring + k;
          const b1 = base + s * ring + k2;
          const c = base + (s + 1) * ring + k;
          const d = base + (s + 1) * ring + k2;
          bodyIdx.push(a, c, b1, b1, c, d);
        }
      }
    }
    this.bodyNorm = new Float32Array(maxBlades * bodyVertsPerBlade * 3);
    this.bodyGeo = new THREE.BufferGeometry();
    this.bodyGeo.setAttribute("position", new THREE.BufferAttribute(this.bodyPos, 3));
    this.bodyGeo.setAttribute("normal", new THREE.BufferAttribute(this.bodyNorm, 3));
    this.bodyGeo.setIndex(bodyIdx);
    this.bodyGeo.setDrawRange(0, 0);
    this.bodyGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x46515f,
      metalness: 0.7,
      roughness: 0.4,
      envMapIntensity: 1.0,
      side: THREE.DoubleSide,
      fog: true,
    });
    bodyMat.name = "blade-arc-steel";
    this.bodyMesh = new THREE.Mesh(this.bodyGeo, bodyMat);
    this.bodyMesh.name = "blade-arc-body";
    this.bodyMesh.frustumCulled = false;
    this.bodyMesh.renderOrder = 3;

    // --- schmale Mondkante: duenner Streifen am Aussenradius (r in [R-w,R]),
    // oben und aussen sichtbar. ---
    const edgeVertsPerBlade = 4 * (seg + 1); // 2 Linien (r=R, r=R-w) x 2 Hoehen (oben/unten) -> als Band oben + Seite
    this.edgePos = new Float32Array(maxBlades * edgeVertsPerBlade * 3);
    const edgeIdx: number[] = [];
    for (let b = 0; b < maxBlades; b++) {
      const base = b * edgeVertsPerBlade;
      // 4 Punkte je Segment: (R-0.04,oben) (R,oben) (R,unten) (R-0.04,unten)
      for (let s = 0; s < seg; s++) {
        const o = base + s * 4;
        const n = base + (s + 1) * 4;
        edgeIdx.push(o, n, o + 1, o + 1, n, o + 2, o + 2, n, o + 3, o, o + 1, n);
      }
    }
    this.edgeNorm = new Float32Array(maxBlades * edgeVertsPerBlade * 3);
    this.edgeGeo = new THREE.BufferGeometry();
    this.edgeGeo.setAttribute("position", new THREE.BufferAttribute(this.edgePos, 3));
    this.edgeGeo.setAttribute("normal", new THREE.BufferAttribute(this.edgeNorm, 3));
    this.edgeGeo.setIndex(edgeIdx);
    this.edgeGeo.setDrawRange(0, 0);
    this.edgeGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xc8d8ea,
      metalness: 0.5,
      roughness: 0.25,
      emissive: 0x1a2635,
      emissiveIntensity: 0.35,
      envMapIntensity: 1.0,
      side: THREE.DoubleSide,
      fog: true,
    });
    edgeMat.name = "blade-arc-moon-edge";
    this.edgeMesh = new THREE.Mesh(this.edgeGeo, edgeMat);
    this.edgeMesh.name = "blade-arc-edge";
    this.edgeMesh.frustumCulled = false;
    this.edgeMesh.renderOrder = 4;

    // --- Schweif: Ribbon mit 2 Vertices je Laengssegment. ---
    const trailVertsPerBlade = 2 * (trailSeg + 1);
    this.trailPos = new Float32Array(maxBlades * trailVertsPerBlade * 3);
    this.trailUv = new Float32Array(maxBlades * trailVertsPerBlade * 2);
    this.trailT = new Float32Array(maxBlades * trailVertsPerBlade);
    const trailIdx: number[] = [];
    for (let b = 0; b < maxBlades; b++) {
      const base = b * trailVertsPerBlade;
      for (let s = 0; s < trailSeg; s++) {
        const a = base + s * 2;
        const c = base + (s + 1) * 2;
        trailIdx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPos, 3));
    this.trailGeo.setAttribute("aUv", new THREE.BufferAttribute(this.trailUv, 2));
    this.trailGeo.setAttribute("aT", new THREE.BufferAttribute(this.trailT, 1));
    this.trailGeo.setIndex(trailIdx);
    this.trailGeo.setDrawRange(0, 0);
    this.trailGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.trailMat = new THREE.ShaderMaterial({
      uniforms: { uLife: { value: 1 }, uSeed: { value: 1 } },
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.name = "blade-arc-trail";
    this.trailMesh.frustumCulled = false;
    this.trailMesh.renderOrder = 5;

    // --- Schatten: Ribbon auf dem Boden. ---
    const shadowVertsPerBlade = 2 * (shadowSeg + 1);
    this.shadowPos = new Float32Array(maxBlades * shadowVertsPerBlade * 3);
    this.shadowUv = new Float32Array(maxBlades * shadowVertsPerBlade * 2);
    this.shadowT = new Float32Array(maxBlades * shadowVertsPerBlade);
    const shadowIdx: number[] = [];
    for (let b = 0; b < maxBlades; b++) {
      const base = b * shadowVertsPerBlade;
      for (let s = 0; s < shadowSeg; s++) {
        const a = base + s * 2;
        const c = base + (s + 1) * 2;
        shadowIdx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    this.shadowGeo = new THREE.BufferGeometry();
    this.shadowGeo.setAttribute("position", new THREE.BufferAttribute(this.shadowPos, 3));
    this.shadowGeo.setAttribute("aUv", new THREE.BufferAttribute(this.shadowUv, 2));
    this.shadowGeo.setAttribute("aT", new THREE.BufferAttribute(this.shadowT, 1));
    this.shadowGeo.setIndex(shadowIdx);
    this.shadowGeo.setDrawRange(0, 0);
    this.shadowGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.shadowMat = new THREE.ShaderMaterial({
      uniforms: { uLife: { value: 1 }, uAlpha: { value: FLAIL_BLADE.shadowAlpha } },
      vertexShader: SHADOW_VERT,
      fragmentShader: SHADOW_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });
    this.shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    this.shadowMesh.name = "blade-arc-shadow";
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = -8;

    // --- Partikel ---
    for (let i = 0; i < this.sparkCap; i++) this.sparks.push(this.blankParticle());
    for (let i = 0; i < this.splinterCap; i++) this.splinters.push(this.blankParticle());
    const mkGeo = (cap2: number) => {
      const g = new THREE.BufferGeometry();
      const pos = new Float32Array(cap2 * 3);
      const col = new Float32Array(cap2 * 4);
      const size = new Float32Array(cap2);
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("aColor", new THREE.BufferAttribute(col, 4));
      g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      return { g, pos, col, size };
    };
    const sg = mkGeo(this.sparkCap);
    this.sparkGeo = sg.g; this.sparkPos = sg.pos; this.sparkCol = sg.col; this.sparkSize = sg.size;
    const lg = mkGeo(this.splinterCap);
    this.splinterGeo = lg.g; this.splinterPos = lg.pos; this.splinterCol = lg.col; this.splinterSize = lg.size;
    this.sparkMat = new THREE.ShaderMaterial({
      uniforms: { uPxPerM: { value: 400 } },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.splinterMat = new THREE.ShaderMaterial({
      uniforms: { uPxPerM: { value: 400 } },
      vertexShader: PARTICLE_VERT,
      fragmentShader: SPLINTER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.name = "blade-arc-sparks";
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 6;
    this.sparkPoints.visible = false;
    this.splinterPoints = new THREE.Points(this.splinterGeo, this.splinterMat);
    this.splinterPoints.name = "blade-arc-splinters";
    this.splinterPoints.frustumCulled = false;
    this.splinterPoints.renderOrder = 6;
    this.splinterPoints.visible = false;

    this.group.add(
      this.shadowMesh, this.trailMesh, this.bodyMesh, this.edgeMesh,
      this.sparkPoints, this.splinterPoints,
    );
    scene.add(this.group);
  }

  private blankParticle(): HitParticle {
    return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0, size: 0, r: 0, g: 0, b: 0, active: false };
  }

  /** Einen Flail-Schwung starten. `lookAngle` = atan2(dirZ, dirX). */
  spawn(cx: number, cz: number, lookAngle: number, radiusPx: number, seed = 1): void {
    const slot = this.swings[this.cursor];
    this.cursor = (this.cursor + 1) % this.swings.length;
    const spec = flailBladeSpec(radiusPx);
    slot.active = true;
    slot.age = 0;
    slot.cx = cx;
    slot.cz = cz;
    slot.groundY = heightNearest(cx, cz);
    slot.lookAngle = lookAngle;
    slot.spec = spec;
    slot.seed = seed;
    this.metrics.radiusM = +spec.radiusM.toFixed(3);
    this.metrics.bladeLenM = +spec.bladeLenM.toFixed(3);
    this.metrics.bladeArcDeg = +((spec.bladeArcRad * 180) / Math.PI).toFixed(1);
    this.metrics.trailArcDeg = +((spec.trailArcRad * 180) / Math.PI).toFixed(1);
  }

  /**
   * Treffer-Funke + Knochensplitter in Flugrichtung (Klingen-Tangente +
   * etwas nach aussen), 0,15 s. Findet den passenden aktiven Schwung.
   */
  spawnHit(x: number, z: number): void {
    let best: Swing | null = null;
    let bestD = 4;
    for (const s of this.swings) {
      if (!s.active) continue;
      const dx = x - s.cx, dz = z - s.cz;
      if (!flailBladeCovers(s.spec, dx, dz, s.lookAngle)) continue;
      const d = Math.abs(Math.hypot(dx, dz) - s.spec.radiusM);
      if (d < bestD) { bestD = d; best = s; }
    }
    if (!best) return;
    this.metrics.hits++;
    const swing = best;
    const cx = swing.cx;
    const cz = swing.cz;
    const ang = Math.atan2(z - cz, x - cx);
    // Flugrichtung: Tangente der Schwungbahn (+ Winkel) + radial nach aussen.
    let tx = -Math.sin(ang), tz = Math.cos(ang);
    const rx = Math.cos(ang), rz = Math.sin(ang);
    let dx = tx * 0.82 + rx * 0.57, dz = tz * 0.82 + rz * 0.57;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const gy = heightNearest(x, z);
    const seed = (this.metrics.hits * 7919 + swing.seed * 31) >>> 0;
    const rnd = (i: number) => {
      let v = (seed + i * 2654435761) >>> 0;
      v ^= v >>> 15; v = Math.imul(v, 2246822519) >>> 0; v ^= v >>> 13;
      return (v >>> 0) / 4294967296;
    };
    // 5 Funken (warm, additiv) + 4 Knochensplitter (blass, normal).
    for (let i = 0; i < 6; i++) {
      const p = this.takeParticle(this.sparks);
      if (!p) break;
      const spread = (rnd(i) - 0.5) * 1.1;
      const ca = Math.cos(spread), sa = Math.sin(spread);
      const fx = dx * ca - dz * sa, fz = dx * sa + dz * ca;
      const sp = 3.4 + rnd(i + 11) * 2.4;
      p.x = x + (rnd(i + 21) - 0.5) * 0.18;
      p.y = gy + 0.72 + (rnd(i + 31) - 0.5) * 0.22;
      p.z = z + (rnd(i + 41) - 0.5) * 0.18;
      p.vx = fx * sp; p.vy = 0.5 + rnd(i + 51) * 1.3; p.vz = fz * sp;
      p.age = 0; p.life = FLAIL_BLADE.hitFxS * (0.8 + 0.2 * rnd(i + 61));
      p.size = 0.085 + 0.045 * rnd(i + 71);
      p.r = 1.0; p.g = 0.74 + 0.12 * rnd(i + 81); p.b = 0.34 + 0.16 * rnd(i + 91);
      p.active = true;
    }
    for (let i = 0; i < 5; i++) {
      const p = this.takeParticle(this.splinters);
      if (!p) break;
      const spread = (rnd(i + 101) - 0.5) * 1.5;
      const ca = Math.cos(spread), sa = Math.sin(spread);
      const fx = dx * ca - dz * sa, fz = dx * sa + dz * ca;
      const sp = 2.1 + rnd(i + 111) * 1.6;
      p.x = x + (rnd(i + 121) - 0.5) * 0.22;
      p.y = gy + 0.76 + (rnd(i + 131) - 0.5) * 0.26;
      p.z = z + (rnd(i + 141) - 0.5) * 0.22;
      p.vx = fx * sp; p.vy = 0.7 + rnd(i + 151) * 1.5; p.vz = fz * sp;
      p.age = 0; p.life = FLAIL_BLADE.hitFxS * (0.85 + 0.15 * rnd(i + 161));
      p.size = 0.095 + 0.045 * rnd(i + 171);
      p.r = 0.82; p.g = 0.80; p.b = 0.69;
      p.active = true;
    }
  }

  private takeParticle(list: HitParticle[]): HitParticle | null {
    for (let i = 0; i < list.length; i++) if (!list[i].active) return list[i];
    return null;
  }

  /** Frame-Update: Schwünge altern, Geometrie/Puffer schreiben. */
  update(dt: number): void {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    let liveSwings = 0;
    let liveBlades = 0;
    let bCursor = 0;
    let tCursor = 0;
    let sCursor = 0;
    const seg = this.tablet ? 4 : FLAIL_BLADE.seg;
    const trailSeg = this.tablet ? 10 : FLAIL_BLADE.trailSeg;
    const shadowSeg = this.tablet ? 8 : FLAIL_BLADE.shadowSeg;
    const bodyVertsPerBlade = 5 * (seg + 1);
    const edgeVertsPerBlade = 4 * (seg + 1);
    const trailVertsPerBlade = 2 * (trailSeg + 1);
    const shadowVertsPerBlade = 2 * (shadowSeg + 1);
    let seedMax = 1;

    for (let si = 0; si < this.swings.length; si++) {
      const sw = this.swings[si];
      if (!sw.active) continue;
      sw.age += dt;
      if (sw.age >= sw.spec.durationS) {
        sw.active = false;
        continue;
      }
      liveSwings++;
      const spec = sw.spec;
      const p = Math.min(1, sw.age / spec.durationS);
      const R = spec.radiusM;
      const yc = sw.groundY + spec.heightM;
      const lifeFade = Math.min(1, (1 - p) / 0.22);
      seedMax = Math.max(seedMax, sw.seed);
      // Klinge laeuft von Sektor-Anfang bis Sektor-Ende (Blickachse ± halfArc).
      // Fuehrende Kante (Klingenspitze) erreicht beide Sektorraender exakt.
      for (let bi = 0; bi < spec.blades; bi++) {
        const center = sw.lookAngle + (bi === 0 ? 0 : Math.PI);
        const sectorStart = center - spec.halfArcRad;
        const sectorEnd = center + spec.halfArcRad;
        const sweepSpan = Math.max(0, 2 * spec.halfArcRad - spec.bladeArcRad);
        const tipAngle = sectorStart + spec.bladeArcRad + sweepSpan * p;
        const bladeStart = tipAngle - spec.bladeArcRad;

        // --- Klinge + Mondkante ---
        if (bCursor < this.swings.length * 2) {
          const bBase = bCursor * bodyVertsPerBlade * 3;
          const eBase = bCursor * edgeVertsPerBlade * 3;
          for (let s = 0; s <= seg; s++) {
            const u = s / seg; // 0 hinten (Heel) .. 1 vorn (Spitze)
            const ang = bladeStart + spec.bladeArcRad * u;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            // Breite/Tiefe: beide Enden spitz zulaufend, Mitte voll.
            const taper = Math.sin(Math.PI * (0.12 + 0.82 * u));
            const w = 0.21 * (0.32 + 0.68 * taper);
            const h = 0.075 * (0.30 + 0.70 * taper);
            const rEdge = R;
            const rBevel = R - Math.min(0.045, w * 0.35);
            const rSpine = R - w;
            const ringPts: Array<[number, number]> = [
              [rEdge, yc + 0.004],
              [rBevel, yc + h * 0.52],
              [rSpine, yc + h * 0.30],
              [rSpine, yc - h * 0.30],
              [rBevel, yc - h * 0.52],
            ];
            const nr = [0.55, 0.30, 0.05, 0.05, 0.30];
            const ny = [0.84, 0.95, 1.0, -1.0, -0.95];
            for (let k = 0; k < 5; k++) {
              const o = bBase + (s * 5 + k) * 3;
              const r = ringPts[k][0];
              this.bodyPos[o] = sw.cx + ca * r;
              this.bodyPos[o + 1] = ringPts[k][1];
              this.bodyPos[o + 2] = sw.cz + sa * r;
              this.bodyNorm[o] = ca * nr[k];
              this.bodyNorm[o + 1] = ny[k];
              this.bodyNorm[o + 2] = sa * nr[k];
            }
            // Mondkante: 4 Punkte (R-0.035 oben, R oben, R unten, R-0.035 unten)
            const ew = Math.min(0.03, w * 0.3);
            const eh = Math.max(0.012, h * 0.34);
            const eo = eBase + s * 4 * 3;
            const epts: Array<[number, number]> = [
              [rEdge - ew, yc + eh],
              [rEdge, yc + 0.006],
              [rEdge, yc - 0.006],
              [rEdge - ew, yc - eh],
            ];
            const enr = [0.20, 0.65, 0.95, 0.30];
            const eny = [0.98, 0.76, -0.30, -0.95];
            for (let k = 0; k < 4; k++) {
              this.edgePos[eo + k * 3] = sw.cx + ca * epts[k][0];
              this.edgePos[eo + k * 3 + 1] = epts[k][1];
              this.edgePos[eo + k * 3 + 2] = sw.cz + sa * epts[k][0];
              this.edgeNorm[eo + k * 3] = ca * enr[k];
              this.edgeNorm[eo + k * 3 + 1] = eny[k];
              this.edgeNorm[eo + k * 3 + 2] = sa * enr[k];
            }
          }
          bCursor++;
        }

        // --- Schweif hinter der Klinge (trailArc, an der Klinge schmal/hell) ---
        if (tCursor < this.swings.length * 2) {
          const aFront = bladeStart;
          const aBack = Math.max(sectorStart, aFront - spec.trailArcRad);
          const span = aFront - aBack;
          const tBase = tCursor * trailVertsPerBlade;
          for (let s = 0; s <= trailSeg; s++) {
            const t = s / trailSeg; // 0 an der Klinge .. 1 hinten
            const ang = aFront - span * t;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const width = 0.09 + 0.50 * Math.pow(t, 0.85);
            const outer = R + 0.015 - 0.05 * t;
            const inner = outer - width;
            const y = yc - 0.02 - 0.06 * t;
            const v0 = tBase + s * 2;
            this.trailPos[v0 * 3] = sw.cx + ca * inner;
            this.trailPos[v0 * 3 + 1] = y;
            this.trailPos[v0 * 3 + 2] = sw.cz + sa * inner;
            this.trailPos[(v0 + 1) * 3] = sw.cx + ca * outer;
            this.trailPos[(v0 + 1) * 3 + 1] = y;
            this.trailPos[(v0 + 1) * 3 + 2] = sw.cz + sa * outer;
            const arcLen = span * t * R;
            this.trailUv[v0 * 2] = arcLen; this.trailUv[v0 * 2 + 1] = 0;
            this.trailUv[(v0 + 1) * 2] = arcLen; this.trailUv[(v0 + 1) * 2 + 1] = 1;
            this.trailT[v0] = t; this.trailT[v0 + 1] = t;
          }
          tCursor++;
        }

        // --- weicher Schatten am Boden (unter Klinge + halbem Schweif) ---
        if (sCursor < this.swings.length * 2) {
          const aFrontS = tipAngle;
          const aBackS = Math.max(sectorStart, aFrontS - spec.bladeArcRad - spec.trailArcRad * 0.65);
          const spanS = aFrontS - aBackS;
          const shBase = sCursor * shadowVertsPerBlade;
          for (let s = 0; s <= shadowSeg; s++) {
            const t = s / shadowSeg; // 0 vorn .. 1 hinten
            const ang = aFrontS - spanS * t;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const rIn = R - 0.44;
            const rOut = R + 0.22;
            const x0 = sw.cx + ca * rIn, z0 = sw.cz + sa * rIn;
            const x1 = sw.cx + ca * rOut, z1 = sw.cz + sa * rOut;
            const v0 = shBase + s * 2;
            this.shadowPos[v0 * 3] = x0;
            this.shadowPos[v0 * 3 + 1] = heightNearest(x0, z0) + 0.022;
            this.shadowPos[v0 * 3 + 2] = z0;
            this.shadowPos[(v0 + 1) * 3] = x1;
            this.shadowPos[(v0 + 1) * 3 + 1] = heightNearest(x1, z1) + 0.022;
            this.shadowPos[(v0 + 1) * 3 + 2] = z1;
            this.shadowUv[v0 * 2] = t; this.shadowUv[v0 * 2 + 1] = 0;
            this.shadowUv[(v0 + 1) * 2] = t; this.shadowUv[(v0 + 1) * 2 + 1] = 1;
            this.shadowT[v0] = 1 - t; this.shadowT[v0 + 1] = 1 - t;
          }
          sCursor++;
        }
        liveBlades++;
      }
    }

    // Geometrie-Umfang setzen und neu hochladen.
    this.bodyGeo.setDrawRange(0, bCursor * (seg * 5 * 6));
    this.edgeGeo.setDrawRange(0, bCursor * (seg * 12));
    this.trailGeo.setDrawRange(0, tCursor * trailSeg * 6);
    this.shadowGeo.setDrawRange(0, sCursor * shadowSeg * 6);
    (this.bodyGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.edgeGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.getAttribute("aUv") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeo.getAttribute("aT") as THREE.BufferAttribute).needsUpdate = true;
    (this.shadowGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.shadowGeo.getAttribute("aUv") as THREE.BufferAttribute).needsUpdate = true;
    (this.shadowGeo.getAttribute("aT") as THREE.BufferAttribute).needsUpdate = true;
    (this.bodyGeo.getAttribute("normal") as THREE.BufferAttribute).needsUpdate = true;
    (this.edgeGeo.getAttribute("normal") as THREE.BufferAttribute).needsUpdate = true;
    this.bodyMesh.visible = bCursor > 0;
    this.edgeMesh.visible = bCursor > 0;
    this.trailMesh.visible = tCursor > 0;
    this.shadowMesh.visible = sCursor > 0;
    this.trailMat.uniforms.uSeed.value = seedMax;
    this.trailMat.uniforms.uLife.value = 1;
    this.shadowMat.uniforms.uLife.value = 1;

    // Partikel altern und schreiben.
    const pxPerM = this.lowResH() / (2 * Math.tan((this.fovDeg() * Math.PI) / 360));
    this.sparkMat.uniforms.uPxPerM.value = pxPerM;
    this.splinterMat.uniforms.uPxPerM.value = pxPerM;
    let sparkLive = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      if (p.active) {
        p.age += dt;
        if (p.age >= p.life) p.active = false;
      }
      if (!p.active) {
        this.sparkSize[i] = 0;
        this.sparkCol[i * 4 + 3] = 0;
        continue;
      }
      const k = 1 - p.age / p.life;
      p.vy -= 6.5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      this.sparkPos[i * 3] = p.x; this.sparkPos[i * 3 + 1] = p.y; this.sparkPos[i * 3 + 2] = p.z;
      this.sparkSize[i] = p.size * (0.7 + 0.5 * k);
      this.sparkCol[i * 4] = p.r; this.sparkCol[i * 4 + 1] = p.g; this.sparkCol[i * 4 + 2] = p.b;
      this.sparkCol[i * 4 + 3] = Math.min(1, k * 1.6);
      sparkLive++;
    }
    let splinterLive = 0;
    for (let i = 0; i < this.splinters.length; i++) {
      const p = this.splinters[i];
      if (p.active) {
        p.age += dt;
        if (p.age >= p.life) p.active = false;
      }
      if (!p.active) {
        this.splinterSize[i] = 0;
        this.splinterCol[i * 4 + 3] = 0;
        continue;
      }
      const k = 1 - p.age / p.life;
      p.vy -= 8.0 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      this.splinterPos[i * 3] = p.x; this.splinterPos[i * 3 + 1] = p.y; this.splinterPos[i * 3 + 2] = p.z;
      this.splinterSize[i] = p.size * (0.8 + 0.3 * k);
      this.splinterCol[i * 4] = p.r; this.splinterCol[i * 4 + 1] = p.g; this.splinterCol[i * 4 + 2] = p.b;
      this.splinterCol[i * 4 + 3] = Math.min(1, k * 1.8);
      splinterLive++;
    }
    (this.sparkGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.sparkGeo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.sparkGeo.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;
    (this.splinterGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.splinterGeo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.splinterGeo.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;
    this.sparkPoints.visible = sparkLive > 0;
    this.splinterPoints.visible = splinterLive > 0;

    this.metrics.active = liveSwings;
    this.metrics.blades = liveBlades;
    this.metrics.hitParticles = sparkLive + splinterLive;
    this.group.visible = liveSwings > 0 || sparkLive > 0 || splinterLive > 0;
    if (t0 > 0) {
      const ms = performance.now() - t0;
      this.metrics.updateMsAvg = this.metrics.updateMsAvg * 0.95 + ms * 0.05;
      if (ms > this.metrics.updateMsMax) this.metrics.updateMsMax = ms;
    }
  }

  /** Alles leeren (Neustart / Dispose). */
  clear(): void {
    for (const s of this.swings) s.active = false;
    for (const p of this.sparks) p.active = false;
    for (const p of this.splinters) p.active = false;
    this.update(0);
    this.metrics.active = 0;
    this.metrics.blades = 0;
    this.metrics.hitParticles = 0;
    this.group.visible = false;
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
    this.bodyGeo.dispose();
    this.edgeGeo.dispose();
    this.trailGeo.dispose();
    this.shadowGeo.dispose();
    this.sparkGeo.dispose();
    this.splinterGeo.dispose();
    (this.bodyMesh.material as THREE.Material).dispose();
    (this.edgeMesh.material as THREE.Material).dispose();
    this.trailMat.dispose();
    this.shadowMat.dispose();
    this.sparkMat.dispose();
    this.splinterMat.dispose();
  }
}
