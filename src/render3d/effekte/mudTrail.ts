/**
 * K196 (EFFEKTE): Schlammspur des Mudlings. Weiches hinterlaesst eine Spur:
 * dunkle, nasse Bodenflecken, die hinter dem bewegten Gegner entstehen und
 * ueber ~5 s verblassen. Instanziert (1 Draw Call), kein Licht/Post.
 */
import * as THREE from "three";

interface TrailSlot {
  active: boolean;
  x: number; z: number; y: number;
  age: number; ttl: number; size: number; rot: number;
}

export interface TrailPoint { x: number; z: number; }

export class MudTrailLayer {
  readonly mesh: THREE.InstancedMesh;
  readonly group = new THREE.Group();
  private slots: TrailSlot[] = [];
  private cursor = 0;
  private lastT = -1;
  private lastX = new Float32Array(64);
  private lastZ = new Float32Array(64);
  private hasLast = new Uint8Array(64);
  private alpha: THREE.InstancedBufferAttribute;
  private dummy = new THREE.Object3D();
  private cap: number;

  constructor(scene: THREE.Scene, opts: { tablet?: boolean } = {}) {
    this.cap = opts.tablet ? 96 : 192;
    for (let i = 0; i < this.cap; i++) {
      this.slots.push({ active: false, x: 0, z: 0, y: 0, age: 0, ttl: 5, size: 0.4, rot: 0 });
    }
    // Flache Einheitsflaeche in XZ (uv 0..1), Instanzen drehen/skalieren nur.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([
      -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5,
    ], 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    geo.computeVertexNormals();
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(this.cap), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aAlpha", this.alpha);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { uColor: { value: new THREE.Color(0x3a2818) } },
      vertexShader: `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vec2 d = vUv - 0.5;
          float r = length(d) * 2.0;
          float ang = atan(d.y, d.x);
          float edge = 0.72 + 0.15 * sin(ang * 3.0 + 1.7) + 0.09 * sin(ang * 5.0 - 0.6);
          float a = smoothstep(edge + 0.16, edge - 0.16, r);
          // feuchter Kern etwas dichter, weicher Rand
          a *= 0.72 + 0.28 * smoothstep(0.75, 0.15, r);
          a *= vAlpha;
          if (a < 0.012) discard;
          gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.cap);
    this.mesh.name = "mudling-trail";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -0.5;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.mesh);
    scene.add(this.group);
  }

  reset(): void {
    for (const s of this.slots) s.active = false;
    this.hasLast.fill(0);
    this.lastT = -1;
    this.mesh.count = 0;
  }

  clear(): void { this.reset(); }

  /** points: laufende Mudling-Positionen; heightAt liefert Bodenhoehe. */
  update(time: number, points: readonly TrailPoint[], heightAt: (x: number, z: number) => number): void {
    if (time < this.lastT - 0.01) this.reset();
    const dt = this.lastT < 0 ? 0 : Math.max(0, Math.min(0.1, time - this.lastT));
    this.lastT = time;
    for (const s of this.slots) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.ttl) s.active = false;
    }
    const n = Math.min(points.length, 64);
    const seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = points[i];
      seen[i] = 1;
      if (!this.hasLast[i]) {
        this.hasLast[i] = 1; this.lastX[i] = p.x; this.lastZ[i] = p.z;
        continue;
      }
      const dx = p.x - this.lastX[i], dz = p.z - this.lastZ[i];
      const d = Math.hypot(dx, dz);
      if (d > 2.2) {
        this.lastX[i] = p.x; this.lastZ[i] = p.z;
        continue;
      }
      if (d >= 0.14) {
        const f = 0.45;
        const x = this.lastX[i] + dx * f;
        const z = this.lastZ[i] + dz * f;
        const s = this.slots[this.cursor % this.cap];
        this.cursor++;
        s.active = true;
        s.x = x; s.z = z; s.y = heightAt(x, z);
        s.age = 0;
        s.ttl = 5.2 + ((this.cursor * 37) % 100) / 100 * 1.5;
        s.size = 0.40 + ((this.cursor * 53) % 100) / 100 * 0.26;
        s.rot = ((this.cursor * 71) % 360) * Math.PI / 180;
        // naechsten Schritt vom aktuellen Punkt aus messen, damit die Spur folgt
        this.lastX[i] = p.x; this.lastZ[i] = p.z;
      }
    }
    for (let i = 0; i < 64; i++) if (!seen[i]) this.hasLast[i] = 0;
    // Instanzen schreiben
    let count = 0;
    for (const s of this.slots) {
      if (!s.active) continue;
      const t = s.age / s.ttl;
      const fadeIn = Math.min(1, s.age / 0.12);
      const fadeOut = Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45));
      this.dummy.position.set(s.x, s.y + 0.013, s.z);
      this.dummy.rotation.set(0, s.rot, 0);
      const sc = s.size * (0.85 + 0.25 * t);
      this.dummy.scale.set(sc, 1, sc);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(count, this.dummy.matrix);
      (this.alpha.array as Float32Array)[count] = 0.72 * fadeIn * fadeOut;
      count++;
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}
