/**
 * v3: Leuchtpilz-Gruppen als echte 3D-Modelle aus props-v3
 * (leuchtpilz-gross.glb / leuchtpilz-klein.glb) — Kappe hoechstens halbe
 * Heldenhoehe, unterschiedlich gross, gedaempftes Tuerkis mit weichem
 * Emissive + kleinem Hof. Gruppen zu 2-4 an Teichufern/Staemmen/Graebern,
 * nicht in der Lichtung.
 *
 * v3-Kamera (Aufploppen-Fix): Die Platzierung ist STATISCH ueber die ganze
 * Welt (Weltposition + fester Hash, kein Spielerfenster, keine Top-N-Auswahl
 * nach Distanz). Frueher wurden Cluster nur im 4,2-24-m-Ring um den Spieler
 * erzeugt und auf 18 Glow-Cluster begrenzt — beim Laufen erschienen und
 * verschwanden Pilzgruppen mitten im Bild. Jetzt wird die Liste EINMAL
 * gebaut; update() aendert nur noch die globale Glow-Helligkeit.
 *
 * v3-Modelle (Merge): 80 % weniger Pilze (5 statt 22 je Teich, 7 % statt 72 %
 * Zellchance), kleinere Kappen, gedaempftes Emissive (1.25 statt 5.2), Hof
 * 0.07 statt 0.16; zusaetzlich feste Standorte an Staemmen/Graebern.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FIELD_M, heightNearest, walkableAt } from "./worldfield";
import { PONDS, LANDMARK_ANCHORS } from "./landmarks";

const CELL_M = 3.0;
const CELL_DICHTE = 0.07;
const MAX_MUSHROOMS = 500;

function hash2(x: number, z: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeGlowTexture(): THREE.DataTexture {
  const S = 48;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot(x - c, y - c) / c;
    const a = r >= 1 ? 0 : Math.pow(1 - r, 3.0);
    const o = (y * S + x) * 4;
    d[o] = 26; d[o + 1] = 118; d[o + 2] = 108; d[o + 3] = Math.round(a * 80);
  }
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface Cluster { x: number; z: number; seed: number; }
interface Shroom { x: number; z: number; y: number; yaw: number; tx: number; tz: number; s: number; gross: boolean; }

/** Statische Welt-Cluster (deterministisch, unabhaengig vom Spieler): Teich-
 *  ufer + feste Staemme/Graeber + verstreute 3-m-Zellen ueber die ganze Karte. */
export function mushroomClusters(): Cluster[] {
  const cl: Cluster[] = [];
  for (let p = 0; p < PONDS.length; p++) {
    const pond = PONDS[p];
    for (let k = 0; k < 5; k++) {
      const a = hash2(p * 13 + k, 71, 311) * Math.PI * 2;
      const rr = pond.r + 0.45 + hash2(p, k, 97) * 0.85;
      const x = pond.x + Math.cos(a) * rr;
      const z = pond.z + Math.sin(a) * rr;
      if (x < 0 || z < 0 || x >= FIELD_M || z >= FIELD_M) continue;
      if (!walkableAt(x, z)) continue;
      cl.push({ x, z, seed: hash2(p * 7 + k, 19, 53) });
    }
  }
  // Bevorzugt an Staemmen und Graebern (nicht in der Lichtung)
  for (let ai = 0; ai < LANDMARK_ANCHORS.length; ai++) {
    const a = LANDMARK_ANCHORS[ai];
    if (!/baum|grab/.test(a.file)) continue;
    const nTry = a.file.includes("baum") ? 2 : 1;
    for (let k = 0; k < nTry; k++) {
      const ang = hash2(ai * 13 + k, 7, 431) * Math.PI * 2;
      const rr = 0.55 + hash2(ai + k, 11, 433) * 0.75;
      const x = a.x + Math.cos(ang) * rr;
      const z = a.z + Math.sin(ang) * rr;
      if (x < 0 || z < 0 || x >= FIELD_M || z >= FIELD_M) continue;
      if (!walkableAt(x, z)) continue;
      if (PONDS.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.5)) continue;
      cl.push({ x, z, seed: hash2(ai * 7 + k, 19, 53) });
    }
  }
  const n = Math.ceil(FIELD_M / CELL_M);
  for (let cz = 0; cz < n; cz++) {
    for (let cx = 0; cx < n; cx++) {
      if (hash2(cx, cz, 7113) > CELL_DICHTE) continue;
      const x = (cx + 0.2 + hash2(cx, cz, 13) * 0.6) * CELL_M;
      const z = (cz + 0.2 + hash2(cx, cz, 29) * 0.6) * CELL_M;
      if (!walkableAt(x, z)) continue;
      if (PONDS.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.5)) continue;
      cl.push({ x, z, seed: hash2(cx, cz, 53) });
    }
  }
  return cl;
}

/** Statische Instanzlisten (gross/klein) — reine Funktion der Welt.
 *  Tablet-Profil: weniger und kleinere Pilze, keine grossen. */
export function mushroomInstances(tablet = false): { gross: Shroom[]; klein: Shroom[]; clusters: Cluster[] } {
  const clusters = mushroomClusters();
  const grossList: Shroom[] = [];
  const kleinList: Shroom[] = [];
  for (const c of clusters) {
    // K387: 3 bis 7 Huete je Gruppe (Tablet 3-5), verschiedene Groessen.
    const n = 3 + Math.floor(hash2(Math.round(c.x * 3), Math.round(c.z * 3), 97) * (tablet ? 3 : 5));
    for (let k = 0; k < n; k++) {
      const a = hash2(Math.round(c.x * 5) + k, Math.round(c.z * 5), 131) * Math.PI * 2;
      const off = 0.18 + 0.44 * hash2(k, Math.round(c.x + c.z), 17);
      const mx = c.x + Math.cos(a) * off;
      const mz = c.z + Math.sin(a) * off;
      const r1 = hash2(Math.round(mx * 7), Math.round(mz * 7), 19);
      const gross = !tablet && r1 < 0.42;
      const s = (gross ? 0.30 + r1 * 0.22 : 0.26 + r1 * 0.18) * (tablet ? 0.72 : 1.0);
      const item: Shroom = {
        x: mx, z: mz, y: heightNearest(mx, mz),
        yaw: hash2(k, Math.round(mx * 3 + mz), 41) * Math.PI * 2,
        tx: (hash2(k, Math.round(mx * 11), 43) - 0.5) * 0.34,
        tz: (hash2(k, Math.round(mz * 11), 47) - 0.5) * 0.34,
        s, gross,
      };
      (gross ? grossList : kleinList).push(item);
    }
  }
  return { gross: grossList, klein: kleinList, clusters };
}

export class MushroomField {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  private readonly mat4 = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly scl = new THREE.Vector3();
  private readonly tilt = new THREE.Euler();
  private grossMesh: THREE.InstancedMesh | null = null;
  private kleinMesh: THREE.InstancedMesh | null = null;
  private glowPoints: THREE.Points | null = null;
  private readonly tabletGlow: boolean;

  constructor(scene: THREE.Scene, tablet = false) {
    this.group.name = "mushroom-field";
    this.tabletGlow = tablet;
    const layout = mushroomInstances(tablet);
    const glowTex = makeGlowTexture();
    const gp = new Float32Array(layout.clusters.length * 3);
    for (let i = 0; i < layout.clusters.length; i++) {
      const c = layout.clusters[i];
      gp[i * 3] = c.x;
      gp[i * 3 + 1] = heightNearest(c.x, c.z) + 0.14;
      gp[i * 3 + 2] = c.z;
    }
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute("position", new THREE.BufferAttribute(gp, 3));
    const glowMat = new THREE.PointsMaterial({
      map: glowTex, color: new THREE.Color().setRGB(0.55, 0.95, 0.90),
      size: tablet ? 0.55 : 0.9, sizeAttenuation: true, blending: THREE.AdditiveBlending,
      transparent: true, opacity: tablet ? 0.06 : 0.08, depthWrite: false,
    });
    const points = new THREE.Points(glowGeo, glowMat);
    points.name = "mushroom-glows";
    points.frustumCulled = false;
    points.renderOrder = 3;
    // K300: kein Leuchtfleck am Boden (Glow-Punkte nicht einhaengen).
    this.glowPoints = null;
    void points;
    scene.add(this.group);
    if (typeof document === "undefined") {
      this.ready = Promise.resolve();
      return;
    }
    const loader = new GLTFLoader();
    const loadMush = async (url: string): Promise<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null> => {
      try {
        const gltf = await loader.loadAsync(url);
        let found: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null = null;
        gltf.scene.traverse((o) => {
          if (found) return;
          const m = o as THREE.Mesh;
          if (m.isMesh) found = { geo: m.geometry, mat: m.material as THREE.MeshStandardMaterial };
        });
        return found;
      } catch (e) {
        console.warn(`[mushrooms] ${url} nicht geladen:`, e);
        return null;
      }
    };
    const suffix = tablet ? "-fern" : "";
    this.ready = Promise.all([
      loadMush(`/v2/props-v3/leuchtpilz-gross${suffix}.glb`),
      loadMush(`/v2/props-v3/leuchtpilz-klein${suffix}.glb`),
    ]).then(([gross, klein]) => {
      const prep = (src: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null, name: string) => {
        if (!src) return null;
        const mat = src.mat;
        // K387: dunkelbraun/moosige, feuchte Huete (feuchte Oberflaeche =
        // niedrigere Rauheit); Leuchten nur gedeckt blaugruen, kein tuerkiser
        // Emissive-Map-Fleck auf der Kappe.
        mat.emissive = new THREE.Color(0x1f4a43);
        mat.emissiveMap = null;
        mat.emissiveIntensity = 0.18;
        mat.color.setRGB(0.42, 0.36, 0.24);
        mat.roughness = 0.52;
        mat.metalness = 0;
        mat.envMapIntensity = 0.25;
        mat.side = THREE.DoubleSide;
        const mesh = new THREE.InstancedMesh(src.geo, mat, MAX_MUSHROOMS);
        mesh.name = name;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        this.group.add(mesh);
        return mesh;
      };
      this.grossMesh = prep(gross, "mushroom-gross");
      this.kleinMesh = prep(klein, "mushroom-klein");
      this.writeList(this.grossMesh, layout.gross);
      this.writeList(this.kleinMesh, layout.klein);
    });
  }

  /** Kein Neuaufbau mehr pro Frame (statische Welt); nur sanftes Pulsieren
   *  der Glow-Punkte. Signatur bleibt fuer den Aufrufer in main.ts. */
  update(_px: number, _pz: number, time: number): void {
    if (this.glowPoints) {
      const base = this.tabletGlow ? 0.06 : 0.08;
      (this.glowPoints.material as THREE.PointsMaterial).opacity = base + 0.015 * Math.sin(time * 1.4);
    }
  }

  private writeList(mesh: THREE.InstancedMesh | null, list: Shroom[]): void {
    if (!mesh) return;
    const n = Math.min(list.length, MAX_MUSHROOMS);
    for (let i = 0; i < n; i++) {
      const it = list[i];
      this.tilt.set(it.tx, it.yaw, it.tz);
      this.quat.setFromEuler(this.tilt);
      this.pos.set(it.x, it.y, it.z);
      this.scl.set(it.s, it.s, it.s);
      this.mat4.compose(this.pos, this.quat, this.scl);
      mesh.setMatrixAt(i, this.mat4);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }
}
