/**
 * Blitz-Geometrie (K27): raumlicher, verzweigter Blitz aus der Wolke bis zum
 * Boden. Jeder Zweig ist ein 3D-Kreuz aus zwei zueinander senkrechten
 * Ribbon-Streifen (Kern + Halo), kein flaches Sprite.
 *
 * Hauptkanal: Mittelpunkt-Verschiebung, 7 Stufen, Versatz je Stufe halbiert,
 * Ecken <= 35 Grad; Dicke oben 6 cm -> unten 3 cm (voller Durchmesser).
 * Aeste: 5-8, 20-45 Grad nach unten, halbe Dicke der Verzweigung, laufen spitz
 * in der Luft aus, kreuzen nicht und kehren nicht zurueck.
 * Nachverzweigungen (K84): 1-2 je Ast, kuerzer, duenner und dunkler, spitz
 * in der Luft; der Hauptkanal bleibt EIN dicker blauweisser Kanal.
 * Nachzuckungen bauen die Polylinien mit neuem Seed neu.
 */
import * as THREE from "three";
import type { EffectTier } from "./model";
import { SPELL_FX, seededRandom } from "./model";
import { buildBranch, midpointDisplacement, type Vec3 } from "./boltPath";

const BOLT_VERT = /* glsl */ `
attribute float aSide;
attribute float aCore;
attribute float aFade;
varying float vSide;
varying float vCore;
varying float vFade;
void main() {
  vSide = aSide;
  vCore = aCore;
  vFade = aFade;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const BOLT_FRAG = /* glsl */ `
precision highp float;
varying float vSide;
varying float vCore;
varying float vFade;
void main() {
  float isCore = step(0.5, vCore);
  // Schmaler weisser Kern, breiter blauer Schein.
  float edge = exp(-vSide * vSide * mix(2.4, 11.0, isCore));
  vec3 coreCol = vec3(1.32, 1.42, 1.62);
  vec3 haloCol = vec3(0.22, 0.44, 1.05);
  vec3 col = mix(haloCol, coreCol, isCore);
  float a = edge * vFade * mix(0.55, 1.25, isCore);
  gl_FragColor = vec4(col * a, 1.0);
}
`;

const CLOUD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CLOUD_FRAG = /* glsl */ `
precision highp float;
uniform float uSeed;
uniform float uTime;
uniform float uIntensity;
uniform float uPulse;
varying vec2 vUv;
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
float fbm2(vec2 p) {
  float v = 0.0;
  v += 0.55 * vnoise(p);
  v += 0.30 * vnoise(p * 2.07 + 3.1);
  v += 0.15 * vnoise(p * 4.13 - 1.7);
  return v;
}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c * vec2(1.0, 1.25));
  float n = fbm2(vUv * 3.6 + vec2(uSeed * 13.1, uSeed * 7.7 + uTime * 0.25));
  float body = smoothstep(1.02, 0.12, r + (n - 0.5) * 0.55);
  float glow = body * (0.32 + 0.68 * n) * uIntensity;
  vec3 col = mix(vec3(0.18, 0.30, 0.78), vec3(0.55, 0.72, 1.0), n * uPulse);
  gl_FragColor = vec4(col * glow, 1.0);
}
`;

/**
 * Hoehe, ab der ein Punkt senkrecht ueber (x, z) ueber den oberen Bildrand hinaus ist (Vorgabe, 25.12.: der Blitz kommt vom Himmel).
 * Bei 50 Grad Draufsicht sitzt die Kamera nur 13 m hoch; ein fester Startpunkt in 5 m Hoehe stand mitten im Bild. Gerechnet wird mit der
 * echten Kamera, damit es bei jeder Kamera, jedem Seitenverhaeltnis und jedem Ziel im Bild stimmt.
 */
export function skyStartHeightM(camera: THREE.Camera, x: number, groundY: number, z: number, minH = 6, maxH = 18): number {
  const v = new THREE.Vector3();
  camera.updateMatrixWorld();
  for (let h = minH; h <= maxH; h += 0.5) {
    v.set(x, groundY + h, z).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -1.2) return Math.max(minH, h - 0.5); // neben/hinter der Linse: der Kanal laeuft schon aus dem Bild
    v.applyMatrix4(camera.projectionMatrix);
    if (v.y > 1.08 || Math.abs(v.x) > 1.6) return Math.min(maxH, h + 1.5);
  }
  return maxH;
}

interface BoltSlot {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  pos: Float32Array;
  side: Float32Array;
  core: Float32Array;
  fade: Float32Array;
  capacity: number;
  count: number;
  visible: boolean;
}

interface CloudSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  visible: boolean;
}

// Hauptkanal 128 Segmente + 7 Aeste x 16 Segmente, je Kern/Halo-Kreuz.
const MAX_BOLT_VERTS = 14000;

export class LightningRenderer {
  readonly group: THREE.Group;
  private readonly tier: EffectTier;
  private readonly boltMat: THREE.ShaderMaterial;
  private readonly bolts: BoltSlot[] = [];
  private readonly clouds: CloudSlot[] = [];
  private readonly cloudGeo: THREE.PlaneGeometry;
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpToCam = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpSide2 = new THREE.Vector3();
  private readonly tmpP0 = new THREE.Vector3();
  private readonly tmpP1 = new THREE.Vector3();

  constructor(scene: THREE.Scene, tier: EffectTier) {
    this.tier = tier;
    this.group = new THREE.Group();
    this.group.name = "spell-lightning";
    scene.add(this.group);
    this.boltMat = new THREE.ShaderMaterial({
      vertexShader: BOLT_VERT,
      fragmentShader: BOLT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < tier.maxStrikes + 4; i++) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(MAX_BOLT_VERTS * 3);
      const side = new Float32Array(MAX_BOLT_VERTS);
      const core = new Float32Array(MAX_BOLT_VERTS);
      const fade = new Float32Array(MAX_BOLT_VERTS);
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("aSide", new THREE.BufferAttribute(side, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("aCore", new THREE.BufferAttribute(core, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("aFade", new THREE.BufferAttribute(fade, 1).setUsage(THREE.DynamicDrawUsage));
      geo.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(geo, this.boltMat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 9;
      mesh.name = `lightning-bolt-${i}`;
      this.group.add(mesh);
      this.bolts.push({ mesh, geo, pos, side, core, fade, capacity: MAX_BOLT_VERTS, count: 0, visible: false });
    }
    this.cloudGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < tier.maxStrikes; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        uniforms: {
          uSeed: { value: i + 1 },
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uPulse: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.cloudGeo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 5;
      mesh.name = `lightning-cloud-${i}`;
      this.group.add(mesh);
      this.clouds.push({ mesh, mat, visible: false });
    }
  }

  private pushVert(slot: BoltSlot, x: number, y: number, z: number, side: number, core: number, fade: number): void {
    if (slot.count >= slot.capacity) return;
    const i = slot.count++;
    slot.pos[i * 3] = x; slot.pos[i * 3 + 1] = y; slot.pos[i * 3 + 2] = z;
    slot.side[i] = side;
    slot.core[i] = core;
    slot.fade[i] = fade;
  }

  private addRibbon(
    slot: BoltSlot, p0: THREE.Vector3, p1: THREE.Vector3,
    side: THREE.Vector3, w0: number, w1: number, core: number, fade: number,
  ): void {
    const x0 = p0.x - side.x * w0, y0 = p0.y - side.y * w0, z0 = p0.z - side.z * w0;
    const x1 = p0.x + side.x * w0, y1 = p0.y + side.y * w0, z1 = p0.z + side.z * w0;
    const x2 = p1.x + side.x * w1, y2 = p1.y + side.y * w1, z2 = p1.z + side.z * w1;
    const x3 = p1.x - side.x * w1, y3 = p1.y - side.y * w1, z3 = p1.z - side.z * w1;
    this.pushVert(slot, x0, y0, z0, -1, core, fade);
    this.pushVert(slot, x1, y1, z1, 1, core, fade);
    this.pushVert(slot, x2, y2, z2, 1, core, fade);
    this.pushVert(slot, x0, y0, z0, -1, core, fade);
    this.pushVert(slot, x2, y2, z2, 1, core, fade);
    this.pushVert(slot, x3, y3, z3, -1, core, fade);
  }

  private addSegment(
    slot: BoltSlot,
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    camX: number, camY: number, camZ: number,
    coreW0: number, coreW1: number, haloScale: number, fade: number, halo: boolean,
  ): void {
    this.tmpDir.set(bx - ax, by - ay, bz - az);
    const len = this.tmpDir.length();
    if (len < 1e-5) return;
    this.tmpDir.multiplyScalar(1 / len);
    this.tmpMid.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    this.tmpToCam.set(camX - this.tmpMid.x, camY - this.tmpMid.y, camZ - this.tmpMid.z);
    this.tmpSide.crossVectors(this.tmpDir, this.tmpToCam);
    if (this.tmpSide.lengthSq() < 1e-8) this.tmpSide.set(0, 1, 0);
    this.tmpSide.normalize();
    this.tmpSide2.crossVectors(this.tmpDir, this.tmpSide).normalize();
    this.tmpP0.set(ax, ay, az);
    this.tmpP1.set(bx, by, bz);
    const k = halo ? haloScale : 1;
    const w0 = coreW0 * k, w1 = coreW1 * k;
    if (halo) {
      this.addRibbon(slot, this.tmpP0, this.tmpP1, this.tmpSide, w0, w1, 0, fade);
      this.addRibbon(slot, this.tmpP0, this.tmpP1, this.tmpSide2, w0 * 0.8, w1 * 0.8, 0, fade);
    } else {
      this.addRibbon(slot, this.tmpP0, this.tmpP1, this.tmpSide, w0, w1, 1, fade);
      this.addRibbon(slot, this.tmpP0, this.tmpP1, this.tmpSide2, w0 * 0.85, w1 * 0.85, 1, fade);
    }
  }

  /**
   * Zeichnet eine Polylinie als durchgehendes Band (keine Segment-Fugen) mit
   * ueber die Laenge interpolierten Halbbreiten; Kern als 3D-Kreuz mit Halo.
   */
  private addPolyline(
    slot: BoltSlot, pts: readonly Vec3[],
    camX: number, camY: number, camZ: number,
    coreW0: number, coreW1: number, haloScale: number, fade: number, halo: boolean,
  ): void {
    const n = pts.length;
    if (n < 2) return;
    const sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n);
    const s2x = new Float32Array(n), s2y = new Float32Array(n), s2z = new Float32Array(n);
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const cx = camX - p[0], cy = camY - p[1], cz = camZ - p[2];
      let ax = ty * cz - tz * cy, ay = tz * cx - tx * cz, az = tx * cy - ty * cx;
      let al = Math.hypot(ax, ay, az);
      if (al < 1e-6) { ax = 0; ay = 1; az = 0; al = 1; }
      ax /= al; ay /= al; az /= al;
      sx[i] = ax; sy[i] = ay; sz[i] = az;
      // zweite Querachse (Kreuz)
      const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
      const bl = Math.hypot(bx, by, bz) || 1;
      s2x[i] = bx / bl; s2y[i] = by / bl; s2z[i] = bz / bl;
      const t = i / (n - 1);
      w[i] = coreW0 + (coreW1 - coreW0) * t;
    }
    const core = halo ? 0 : 1;
    const k = halo ? haloScale : 1;
    const emitStrip = (
      ax: Float32Array, ay: Float32Array, az: Float32Array, wk: number,
    ): void => {
      for (let i = 0; i < n - 1; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        const w0 = w[i] * k * wk, w1 = w[i + 1] * k * wk;
        const l0x = p0[0] - ax[i] * w0, l0y = p0[1] - ay[i] * w0, l0z = p0[2] - az[i] * w0;
        const r0x = p0[0] + ax[i] * w0, r0y = p0[1] + ay[i] * w0, r0z = p0[2] + az[i] * w0;
        const l1x = p1[0] - ax[i + 1] * w1, l1y = p1[1] - ay[i + 1] * w1, l1z = p1[2] - az[i + 1] * w1;
        const r1x = p1[0] + ax[i + 1] * w1, r1y = p1[1] + ay[i + 1] * w1, r1z = p1[2] + az[i + 1] * w1;
        this.pushVert(slot, l0x, l0y, l0z, -1, core, fade);
        this.pushVert(slot, r0x, r0y, r0z, 1, core, fade);
        this.pushVert(slot, r1x, r1y, r1z, 1, core, fade);
        this.pushVert(slot, l0x, l0y, l0z, -1, core, fade);
        this.pushVert(slot, r1x, r1y, r1z, 1, core, fade);
        this.pushVert(slot, l1x, l1y, l1z, -1, core, fade);
      }
    };
    emitStrip(sx, sy, sz, 1);
    emitStrip(s2x, s2y, s2z, halo ? 0.8 : 0.85);
  }

  /**
   * Baut den sichtbaren Blitz fuer einen Slot neu (Hauptbahn + Aeste).
   * @param intensity 0..1.4 (Photoschutz daempft ueberzaehlige Blitze)
   */
  buildBolt(
    slotIndex: number,
    x: number, groundY: number, z: number,
    cloudHeightM: number,
    seed: number, twitch: number, intensity: number,
    camX: number, camY: number, camZ: number,
  ): void {
    const slot = this.bolts[slotIndex];
    if (!slot) return;
    slot.count = 0;
    const cfg = SPELL_FX.lightning;
    const rng = seededRandom(seed * 977 + twitch * 131 + 7);
    const topX = x + (rng() - 0.5) * 1.4;
    const topZ = z + (rng() - 0.5) * 1.4;
    const topY = groundY + cloudHeightM;
    const bottom: Vec3 = [x, groundY + 0.14, z];
    const main = midpointDisplacement(rng, [topX, topY, topZ], bottom, cfg.mainLevels, 15);
    const topHalf = cfg.topThicknessM * 0.5;
    const botHalf = cfg.bottomThicknessM * 0.5;
    const fade = Math.min(1.3, intensity);
    const haloScale = 2.7;
    this.addPolyline(slot, main, camX, camY, camZ, topHalf, botHalf, 1, fade, false);
    this.addPolyline(slot, main, camX, camY, camZ, topHalf, botHalf, haloScale, fade * 0.92, true);

    // Aeste: 5-8, 20-45 Grad nach unten, halbe Dicke, spitz in der Luft.
    const count = Math.max(
      cfg.branchMinCount,
      Math.min(cfg.branchMaxCount, this.tier.lightningBranches),
    );
    const sectorOffset = rng() * Math.PI * 2;
    const lastIdx = main.length - 1;
    for (let b = 0; b < count; b++) {
      const t = 0.16 + 0.60 * ((b + rng()) / count); // gleichmaessig ueber die Hoehe verteilt
      const idx = Math.min(lastIdx - 1, Math.max(1, Math.round(t * lastIdx)));
      const start = main[idx];
      const tilt = cfg.branchMinDeg + rng() * (cfg.branchMaxDeg - cfg.branchMinDeg);
      const sector = sectorOffset + ((b + 0.15 + 0.7 * rng()) / count) * Math.PI * 2;
      // Laengerer Kanal, laengere Aeste (Bezug: alter 5-m-Blitz), sonst wirkt er oben kahl.
      const reach = (1.0 + rng() * 1.5) * Math.min(2.0, Math.max(1, cloudHeightM / 6));
      const branch = buildBranch(rng, start, x, z, groundY, tilt, sector, reach, 0.6, 4);
      const mainT = idx / lastIdx;
      const parentHalf = topHalf + (botHalf - topHalf) * mainT;
      const bHalf = parentHalf * cfg.branchThicknessRatio;
      const bfade = fade * (0.62 + 0.22 * rng());
      this.addPolyline(slot, branch.points, camX, camY, camZ, bHalf, 0, 1, bfade, false);
      this.addPolyline(slot, branch.points, camX, camY, camZ, bHalf, 0, haloScale, bfade * 0.85, true);

      // Nachverzweigungen (K84): 1-2 je Ast, kuerzer, duenner und dunkler,
      // spitz in der Luft (buildBranch haelt twigMinEndHeightM ein).
      const twigCount = this.tier.name === "tablet" ? 0 : cfg.twigMinPerBranch + (rng() < 0.40 ? 0 : 1);
      const nPts = branch.points.length;
      const branchEnd = branch.points[nPts - 1];
      const parentSpan = Math.hypot(
        branchEnd[0] - start[0], branchEnd[1] - start[1], branchEnd[2] - start[2],
      );
      for (let w = 0; w < twigCount; w++) {
        const tIdx = Math.max(1, Math.min(
          nPts - 3,
          Math.round((0.24 + 0.46 * rng()) * (nPts - 1)),
        ));
        const tStart = branch.points[tIdx];
        const twigTilt = cfg.twigMinDeg + rng() * (cfg.twigMaxDeg - cfg.twigMinDeg);
        const twigAz = branch.azimuth + (rng() - 0.5) * 0.9;
        const twigReach = parentSpan * (
          cfg.twigLengthRatioMin + rng() * (cfg.twigLengthRatioMax - cfg.twigLengthRatioMin)
        );
        const twig = buildBranch(
          rng, tStart, x, z, groundY, twigTilt, twigAz, twigReach,
          cfg.twigMinEndHeightM, cfg.twigLevels,
        );
        const along = 1 - tIdx / (nPts - 1);
        const twigHalf = bHalf * cfg.twigThicknessRatio * (0.60 + 0.40 * along);
        const twigFade = bfade * (cfg.twigFadeMin + rng() * (cfg.twigFadeMax - cfg.twigFadeMin));
        this.addPolyline(slot, twig.points, camX, camY, camZ, twigHalf, 0, 1, twigFade, false);
        this.addPolyline(slot, twig.points, camX, camY, camZ, twigHalf, 0, haloScale, twigFade * 0.85, true);
      }
    }
    slot.geo.setDrawRange(0, slot.count);
    (slot.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (slot.geo.attributes.aSide as THREE.BufferAttribute).needsUpdate = true;
    (slot.geo.attributes.aCore as THREE.BufferAttribute).needsUpdate = true;
    (slot.geo.attributes.aFade as THREE.BufferAttribute).needsUpdate = true;
    slot.mesh.visible = true;
    slot.visible = true;
  }

  /** Kettenblitz zwischen zwei Zielen (Bogen schlaegt leicht nach oben aus). */
  buildChainArc(
    slotIndex: number,
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    seed: number, intensity: number,
    camX: number, camY: number, camZ: number,
  ): void {
    const slot = this.bolts[slotIndex];
    if (!slot) return;
    slot.count = 0;
    const rng = seededRandom(seed * 613 + 19);
    const segs = Math.max(6, Math.floor(this.tier.lightningSegments * 0.45));
    const arcY = 0.7 + Math.min(2.2, Math.hypot(x1 - x0, z1 - z0) * 0.16);
    const pts: Vec3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const env = Math.sin(Math.PI * t);
      const y = y0 + (y1 - y0) * t + env * arcY + (rng() - 0.5) * 0.22 * env;
      pts.push([
        x0 + (x1 - x0) * t + (rng() - 0.5) * 0.5 * env,
        y,
        z0 + (z1 - z0) * t + (rng() - 0.5) * 0.5 * env,
      ]);
    }
    const fade = Math.min(1.2, intensity);
    this.addPolyline(slot, pts, camX, camY, camZ, 0.026, 0.014, 1, fade, false);
    this.addPolyline(slot, pts, camX, camY, camZ, 0.026, 0.014, 2.6, fade * 0.9, true);
    const branches = this.tier.lightningChainBranches;
    for (let b = 0; b < branches; b++) {
      const idx = Math.max(1, Math.min(pts.length - 2, Math.floor((0.25 + 0.5 * rng()) * segs)));
      const start = pts[idx];
      const tilt = 20 + rng() * 25;
      const sector = rng() * Math.PI * 2;
      const branch = buildBranch(rng, start, start[0], start[2], y0 - 0.9, tilt, sector, 0.9, 0.25, 3);
      this.addPolyline(slot, branch.points, camX, camY, camZ, 0.013, 0, 1, fade * 0.55, false);
      this.addPolyline(slot, branch.points, camX, camY, camZ, 0.013, 0, 2.6, fade * 0.5, true);
      // Eine duenne, kuerzere Nachverzweigung je Ketten-Ast.
      const mid = branch.points[Math.floor(branch.points.length * 0.45)];
      const twig = buildBranch(
        rng, mid, start[0], start[2], y0 - 0.9,
        24 + rng() * 22, branch.azimuth + (rng() - 0.5) * 0.8, 0.42, 0.25, 3,
      );
      this.addPolyline(slot, twig.points, camX, camY, camZ, 0.0045, 0, 1, fade * 0.30, false);
      this.addPolyline(slot, twig.points, camX, camY, camZ, 0.0045, 0, 2.6, fade * 0.27, true);
    }
    slot.geo.setDrawRange(0, slot.count);
    (slot.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (slot.geo.attributes.aSide as THREE.BufferAttribute).needsUpdate = true;
    (slot.geo.attributes.aCore as THREE.BufferAttribute).needsUpdate = true;
    (slot.geo.attributes.aFade as THREE.BufferAttribute).needsUpdate = true;
    slot.mesh.visible = true;
    slot.visible = true;
  }

  hideBolt(slotIndex: number): void {
    const slot = this.bolts[slotIndex];
    if (!slot) return;
    slot.mesh.visible = false;
    slot.visible = false;
  }

  setCloud(
    slotIndex: number, x: number, y: number, z: number,
    sizeX: number, sizeY: number, seed: number, time: number, intensity: number, pulse: number,
  ): void {
    const c = this.clouds[slotIndex];
    if (!c) return;
    c.mesh.position.set(x, y, z);
    c.mesh.scale.set(sizeX, sizeY, 1);
    c.mesh.visible = intensity > 0.002;
    c.visible = c.mesh.visible;
    c.mat.uniforms.uSeed.value = seed;
    c.mat.uniforms.uTime.value = time;
    c.mat.uniforms.uIntensity.value = intensity;
    c.mat.uniforms.uPulse.value = pulse;
  }

  hideCloud(slotIndex: number): void {
    const c = this.clouds[slotIndex];
    if (!c) return;
    c.mesh.visible = false;
    c.visible = false;
  }

  billboardClouds(camera: THREE.Camera): void {
    for (const c of this.clouds) {
      if (!c.visible) continue;
      c.mesh.quaternion.copy(camera.quaternion);
    }
  }

  clear(): void {
    for (let i = 0; i < this.bolts.length; i++) this.hideBolt(i);
    for (let i = 0; i < this.clouds.length; i++) this.hideCloud(i);
  }

  get activeBolts(): number {
    let n = 0;
    for (const b of this.bolts) if (b.visible) n++;
    return n;
  }

  dispose(): void {
    for (const b of this.bolts) b.geo.dispose();
    for (const c of this.clouds) c.mat.dispose();
    this.cloudGeo.dispose();
    this.boltMat.dispose();
    this.group.removeFromParent();
  }
}
