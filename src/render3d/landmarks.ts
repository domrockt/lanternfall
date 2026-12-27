/**
 * v3: Komponierte Landmarken entlang der Startroute (weltfest, sauberes 3D).
 *
 * Kapelle, kahle Baeume, Grabsteine, Mauerreste und dunkle Teiche mit hellem
 * Uferrand. Modelle kommen ueber die Tabelle propTable aus /v2/props-v3
 * (Rueckfall /v2/props) und werden als echtes MeshStandardMaterial mit
 * Karten (Farbe, Normale, Rauheit) gerendert. Vorderseite zur Kamera.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { heightNearest, hashR, walkableAt } from "./worldfield";
import { cellAt } from "./worldfield";
import { CELL_WATER } from "../worldgen/terrain";
import { propModelCandidates, propModelEntry, propModelYaw } from "./propTable";
import { fetchGlbBuffer } from "./propsGltf";
import { makePondWaterMaterial } from "./waterLook";

interface PropSpec { file: string; x: number; z: number; h: number; rot: number; }
interface PondSpec { x: number; z: number; r: number; }

const PROPS: PropSpec[] = [
  // --- 0:10-Frame um (75.8, 66.9): +z = Bildoben, -x = Bildrechts ---
  // Kapelle hinten im oberen Bilddrittel (rechts), Lichtung bleibt frei.
  { file: "kapelle", x: 70.9, z: 73.8, h: 7.8, rot: 0 },
  { file: "eiche-a", x: 64.4, z: 69.2, h: 8.4, rot: 0.4 },
  { file: "eiche-b", x: 86.0, z: 70.2, h: 5.9, rot: 2.1 },
  { file: "eiche-c", x: 88.0, z: 61.2, h: 7.13, rot: 1.2 },
  { file: "grab-1", x: 65.9, z: 68.8, h: 1.30, rot: 0.1 },
  { file: "grab-2", x: 77.4, z: 69.8, h: 1.30, rot: -0.15 },
  { file: "grab-3", x: 64.2, z: 70.6, h: 1.05, rot: 0.25 },
  { file: "grab-4", x: 82.6, z: 70.4, h: 0.95, rot: 0.4 },
  { file: "grab-5", x: 66.8, z: 71.0, h: 0.70, rot: 0.5 },
  { file: "grab-2", x: 84.0, z: 66.0, h: 1.30, rot: 0.6 },
  { file: "eisenkreuz", x: 75.4, z: 68.4, h: 1.40, rot: 0.2 },
  { file: "offenes-grab", x: 79.6, z: 68.8, h: 0.35, rot: 0.15 },
  { file: "bruchsteinmauer", x: 65.5, z: 73.2, h: 1.14, rot: 0.25 },
  { file: "bruchsteinmauer", x: 82.0, z: 73.4, h: 1.14, rot: -0.2 },
  { file: "zaun", x: 84.2, z: 67.8, h: 1.20, rot: 0.4 },
  { file: "laterne", x: 76.6, z: 70.0, h: 2.72, rot: 0.3 },
  // --- 1:00-Frame um (70.2, 113.2) ---
  { file: "kapelle", x: 66.8, z: 120.4, h: 7.8, rot: 0 },
  { file: "eiche-a", x: 62.2, z: 111.6, h: 8.4, rot: 0.9 },
  { file: "eiche-b", x: 79.0, z: 116.4, h: 5.9, rot: 2.5 },
  { file: "eiche-c", x: 61.6, z: 107.2, h: 7.13, rot: 1.7 },
  { file: "eiche-b", x: 60.6, z: 115.8, h: 5.9, rot: 0.6 },
  { file: "grab-1", x: 62.2, z: 121.0, h: 1.30, rot: 0 },
  { file: "grab-2", x: 76.4, z: 118.6, h: 1.30, rot: 0.1 },
  { file: "grab-3", x: 62.8, z: 111.0, h: 1.05, rot: -0.1 },
  { file: "grab-4", x: 77.4, z: 111.2, h: 0.95, rot: 0.2 },
  { file: "grab-5", x: 60.4, z: 114.6, h: 0.70, rot: 0.1 },
  { file: "eisenkreuz", x: 61.8, z: 113.2, h: 1.40, rot: -0.15 },
  { file: "offenes-grab", x: 72.8, z: 112.2, h: 0.35, rot: 0.2 },
  { file: "bruchsteinmauer", x: 61.6, z: 109.2, h: 1.14, rot: 0.3 },
  { file: "bruchsteinmauer", x: 66.8, z: 109.0, h: 1.14, rot: -0.2 },
  { file: "zaun", x: 77.8, z: 114.8, h: 1.20, rot: 0.5 },
  { file: "laterne", x: 72.4, z: 115.4, h: 2.72, rot: 0.2 },
  // --- 5:00-Boss-Frame um (88, 96) ---
  { file: "eiche-c", x: 79.6, z: 92.8, h: 7.13, rot: 0.5 },
  { file: "eiche-a", x: 96.4, z: 100.2, h: 8.4, rot: 2.2 },
  { file: "grab-2", x: 82.2, z: 99.4, h: 1.3, rot: 0.2 },
  { file: "grab-4", x: 94.4, z: 92.4, h: 0.95, rot: -0.4 },
  { file: "ruinen-saeule-geborsten", x: 79.4, z: 97.0, h: 2.8, rot: 0.3 },
  { file: "bruchsteinmauer", x: 95.6, z: 96.2, h: 1.14, rot: 0.4 },
  // --- weitere Route (20 s / 30 s / 40 s / 50 s) ---
  { file: "eiche-b", x: 93.0, z: 78.0, h: 5.9, rot: 0.8 },
  { file: "grab-3", x: 87.0, z: 74.0, h: 1.05, rot: 0.1 },
  { file: "grab-1", x: 91.5, z: 90.0, h: 1.30, rot: 0.5 },
  { file: "eiche-c", x: 93.6, z: 103.0, h: 7.13, rot: 1.4 },
  { file: "grab-5", x: 84.0, z: 104.0, h: 0.70, rot: -0.1 },
  // --- Totholz an den Teichufern ---
  { file: "totholz", x: 69.1, z: 63.6, h: 0.55, rot: 1.1 },
  { file: "totholz", x: 81.5, z: 63.7, h: 0.50, rot: 2.4 },
  { file: "totholz", x: 76.5, z: 108.7, h: 0.58, rot: 0.6 },
  { file: "totholz", x: 63.5, z: 110.3, h: 0.52, rot: 1.9 },
  { file: "totholz", x: 93.7, z: 96.5, h: 0.50, rot: 0.3 },
];

/** Anker fuer Pilzgruppen an Staemmen/Graebern (nur lesend). */
export const LANDMARK_ANCHORS: ReadonlyArray<{ file: string; x: number; z: number; h: number }> =
  PROPS.map((p) => ({ file: p.file, x: p.x, z: p.z, h: p.h }));

export const PONDS: PondSpec[] = [
  { x: 70.0, z: 62.8, r: 1.75 },
  { x: 80.6, z: 63.0, r: 1.5 },
  { x: 75.6, z: 109.5, r: 1.95 },
  { x: 64.4, z: 109.6, r: 1.65 },
  { x: 92.8, z: 97.2, r: 1.6 },
];

function pondMaterial(): THREE.MeshPhysicalMaterial {
  return makePondWaterMaterial();
}

function rimMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x6b6558,
    roughness: 0.8,
    metalness: 0.0,
    envMapIntensity: 0.5,
  });
}

function makePondGeometry(radius: number): { water: THREE.BufferGeometry; rim: THREE.BufferGeometry } {
  const seg = 48;
  const water = new THREE.BufferGeometry();
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const radiusAt = (a: number) =>
    radius * (0.86 + 0.14 * Math.sin(a * 3 + radius) + 0.09 * Math.sin(a * 5 + 1.3) + 0.05 * Math.sin(a * 7 + 0.4) + 0.03 * Math.sin(a * 11 + 0.9));
  // center fan
  pos.push(0, 0, 0); uv.push(0.5, 0.5); nor.push(0, 1, 0);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const r = radiusAt(a);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.push(x, 0, z); uv.push(0.5 + x / (radius * 2.4), 0.5 + z / (radius * 2.4)); nor.push(0, 1, 0);
  }
  const idx: number[] = [];
  for (let i = 1; i <= seg; i++) idx.push(0, i + 1, i);
  water.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  water.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  water.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  water.setIndex(idx);

  // Uferrand als schmaler Ring (Geometrie, kein gemaltes Oval)
  const rim = new THREE.BufferGeometry();
  const rp: number[] = [];
  const ruv: number[] = [];
  const rn: number[] = [];
  const rIdx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const r0 = radiusAt(a);
    const r1 = r0 + 0.16 + 0.07 * Math.sin(a * 9 + 0.7);
    for (let k = 0; k < 2; k++) {
      const r = k === 0 ? r0 : r1;
      rp.push(Math.cos(a) * r, k === 0 ? 0.0 : 0.055, Math.sin(a) * r);
      ruv.push(i / seg * 8, k);
      rn.push(0, 1, 0);
    }
    if (i < seg) {
      const b = i * 2;
      rIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  rim.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3));
  rim.setAttribute("normal", new THREE.Float32BufferAttribute(rn, 3));
  rim.setAttribute("uv", new THREE.Float32BufferAttribute(ruv, 2));
  rim.setIndex(rIdx);
  return { water, rim };
}

export class LandmarkField {
  readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly tablet: boolean;
  readonly ready: Promise<void>;

  constructor(scene: THREE.Scene, tablet = false) {
    this.tablet = tablet;
    this.group.name = "landmarks";
    scene.add(this.group);
    this.buildPonds();
    this.buildFarSilhouettes();
    this.ready = (tablet ? this.buildPropsInstanced() : this.buildProps()).then(() => this.buildPondBanks());
  }

  private buildPonds(): void {
    const waterMat = pondMaterial();
    const rimMat = rimMaterial();
    const merged: THREE.BufferGeometry[] = [];
    for (const p of PONDS) {
      let y = heightNearest(p.x, p.z);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        y = Math.max(y, heightNearest(p.x + Math.cos(a) * p.r * 0.85, p.z + Math.sin(a) * p.r * 0.85));
      }
      const { water, rim } = makePondGeometry(p.r);
      if (this.tablet) {
        water.translate(p.x, y + 0.035, p.z);
        merged.push(water);
      } else {
        const waterMesh = new THREE.Mesh(water, waterMat);
        waterMesh.position.set(p.x, y + 0.035, p.z);
        waterMesh.receiveShadow = true;
        waterMesh.renderOrder = 1;
        this.group.add(waterMesh);
      }
      // v3: Uferrand kommt aus teichrand.glb-Steinring (buildPondStones) — der
      // alte glatte Prozedur-Ring (las wie ein blauer Schlauch) entfaellt.
      void rim;
    }
    if (this.tablet && merged.length > 0) {
      const geo = mergeGeometries(merged, false) ?? merged[0];
      const mesh = new THREE.Mesh(geo, waterMat);
      mesh.name = "pond-water";
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      this.group.add(mesh);
    }
  }

  /** Dunkle Baum-Silhouetten als billige Fernstufe (1 InstancedMesh, 2 Quads
   *  je Baum, Alpha-Test 0.4, kein Licht/Schatten) am Rand des Feldes. */
  private buildFarSilhouettes(): void {
    const S = 256;
    const cv = document.createElement("canvas");
    cv.width = S; cv.height = S;
    const ctx = cv.getContext("2d")!;
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = "#000000";
    ctx.lineCap = "round";
    const drawBranch = (x0: number, y0: number, ang: number, len: number, w: number, depth: number) => {
      const x1 = x0 + Math.cos(ang) * len;
      const y1 = y0 - Math.sin(ang) * len;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.5 + Math.sin(ang * 3) * len * 0.12, (y0 + y1) * 0.5, x1, y1);
      ctx.stroke();
      if (depth <= 0) return;
      const n = depth > 2 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const t = 0.45 + k * (0.45 / n);
        const bx = x0 + (x1 - x0) * t;
        const by = y0 + (y1 - y0) * t;
        const a2 = ang + (k === 0 ? -0.62 : k === 1 ? 0.58 : 0.12) * (0.7 + depth * 0.12);
        drawBranch(bx, by, a2, len * (0.58 + 0.1 * (k % 2)), w * 0.58, depth - 1);
      }
    };
    // Stamm + Wurzeln + Krone
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(S * 0.5, S);
    ctx.quadraticCurveTo(S * 0.47, S * 0.72, S * 0.51, S * 0.42);
    ctx.stroke();
    ctx.lineWidth = 10;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(S * 0.5, S * 0.98);
      ctx.quadraticCurveTo(S * (0.5 + s * 0.09), S * 0.96, S * (0.5 + s * 0.22), S);
      ctx.stroke();
    }
    drawBranch(S * 0.51, S * 0.45, Math.PI * 0.62, S * 0.26, 13, 4);
    drawBranch(S * 0.50, S * 0.50, Math.PI * 0.36, S * 0.30, 14, 4);
    drawBranch(S * 0.51, S * 0.42, Math.PI * 0.50, S * 0.24, 11, 4);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: new THREE.Color(0x0c1218), alphaTest: 0.38, alphaToCoverage: true,
      transparent: false, side: THREE.DoubleSide, fog: true, depthWrite: true,
    });
    mat.name = "far-tree-silhouette";
    // gekreuzte Quads
    const g1 = new THREE.PlaneGeometry(1, 1);
    const g2 = new THREE.PlaneGeometry(1, 1);
    g2.rotateY(Math.PI / 2);
    const geo = new THREE.BufferGeometry();
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (const g of [g1, g2]) {
      const base = pos.length / 3;
      const p = g.attributes.position, u = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i) + 0.5, p.getZ(i));
        uv.push(u.getX(i), u.getY(i));
      }
      const ix = g.index!;
      for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const items: { x: number; z: number; y: number; yaw: number; h: number; w: number }[] = [];
    for (let i = 0; i < 64 && items.length < 44; i++) {
      const a = (i / 44) * Math.PI * 2 + hashR(i, 3, 0x1e11) * 0.18;
      const rr = 44 + hashR(i, 7, 0x2f21) * 16;
      const x = 64 + Math.cos(a) * rr;
      const z = 64 + Math.sin(a) * rr;
      if (x < 3 || x > 125 || z < 3 || z > 125) continue;
      if (cellAt(x, z) === CELL_WATER) continue;
      const h = 7.5 + hashR(i, 11, 0x3a31) * 4.0;
      items.push({ x, z, y: heightNearest(x, z) - 0.1, yaw: hashR(i, 13, 0x4b41) * Math.PI, h, w: h * 1.15 });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    mesh.name = "far-tree-silhouettes";
    mesh.count = items.length;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      e.set(0, it.yaw, 0);
      q.setFromEuler(e);
      pv.set(it.x, it.y, it.z);
      sv.set(it.w, it.h, it.w);
      m.compose(pv, q, sv);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  /** Natuerliche Schlammufer (unregelmaessig, flach ins Wasser), Schilf und
   *  Totholz statt Steinring. 2 Draw-Calls fuer alle Teiche. */
  private async buildPondBanks(): Promise<void> {
    const loader = new THREE.TextureLoader();
    let mudMap: THREE.Texture | null = null;
    let mudNrm: THREE.Texture | null = null;
    try {
      [mudMap, mudNrm] = await Promise.all([
        loader.loadAsync("/v2/textures/ground/mud/color.jpg"),
        loader.loadAsync("/v2/textures/ground/mud/normal.jpg"),
      ]);
      for (const t of [mudMap, mudNrm]) {
        t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
        t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true; t.anisotropy = 4;
      }
      mudMap.colorSpace = THREE.SRGBColorSpace;
      mudNrm.colorSpace = THREE.NoColorSpace;
    } catch { /* Fallback einfarbig */ }
    const bankMat = new THREE.MeshStandardMaterial({
      map: mudMap, normalMap: mudNrm, color: new THREE.Color(0.42, 0.35, 0.26),
      roughness: 0.78, metalness: 0.0, envMapIntensity: 0.12, side: THREE.DoubleSide,
    });
    bankMat.name = "pond-mud-bank";
    const bankPos: number[] = [];
    const bankUv: number[] = [];
    const bankIdx: number[] = [];
    const seg = 64;
    for (let pi = 0; pi < PONDS.length; pi++) {
      const p = PONDS[pi];
      const rAt = (a: number) =>
        p.r * (0.86 + 0.14 * Math.sin(a * 3 + p.r) + 0.09 * Math.sin(a * 5 + 1.3)
          + 0.05 * Math.sin(a * 7 + 0.4) + 0.03 * Math.sin(a * 11 + 0.9));
      let yBase = heightNearest(p.x, p.z);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        yBase = Math.max(yBase, heightNearest(p.x + Math.cos(a) * p.r * 0.8, p.z + Math.sin(a) * p.r * 0.8));
      }
      const yWater = yBase + 0.035;
      const base = bankPos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const r0 = rAt(a);
        const rimNoise = 0.10 * Math.sin(a * 9 + pi * 1.7) + 0.06 * Math.sin(a * 13 + 0.4);
        const rings = [
          { r: r0 * 0.95, y: yWater - 0.06 },
          { r: r0 + 0.08 + rimNoise * 0.4, y: yWater - 0.005 },
          { r: r0 + 0.30 + rimNoise * 0.7, y: yWater + 0.030 },
          { r: r0 + 0.62 + rimNoise * 1.2, y: yWater + 0.060 },
        ];
        for (let k = 0; k < rings.length; k++) {
          const x = p.x + Math.cos(a) * rings[k].r;
          const z = p.z + Math.sin(a) * rings[k].r;
          const gy = k >= 2 ? heightNearest(x, z) + 0.012 : rings[k].y;
          bankPos.push(x, gy, z);
          bankUv.push(x / 2.2, z / 2.2);
        }
        if (i < seg) {
          for (let k = 0; k < rings.length - 1; k++) {
            const b = base + i * rings.length + k;
            bankIdx.push(b, b + rings.length, b + 1, b + 1, b + rings.length, b + rings.length + 1);
          }
        }
      }
    }
    const bankGeo = new THREE.BufferGeometry();
    bankGeo.setAttribute("position", new THREE.Float32BufferAttribute(bankPos, 3));
    bankGeo.setAttribute("uv", new THREE.Float32BufferAttribute(bankUv, 2));
    bankGeo.setIndex(bankIdx);
    bankGeo.computeVertexNormals();
    const bank = new THREE.Mesh(bankGeo, bankMat);
    bank.name = "pond-mud-banks";
    bank.receiveShadow = true;
    this.group.add(bank);


  }

  private async loadGlb(file: string): Promise<THREE.Object3D | null> {
    const urls = propModelCandidates(file, this.tablet, this.tablet ? "fern" : "near");
    const fallback = [`/v2/props/${file}.glb?lm=1`];
    const list = urls.length > 0 ? urls : fallback;
    for (const url of list) {
      try {
        const buf = await fetchGlbBuffer(url);
        const gltf = await this.loader.parseAsync(buf, "");
        return gltf.scene;
      } catch {
        /* naechster Kandidat */
      }
    }
    return null;
  }

  private makeGravestone(spec: PropSpec): THREE.Group {
    const g = new THREE.Group();
    const h = spec.h;
    const w = h * 0.46, d = h * 0.14;
    const mat = new THREE.MeshStandardMaterial({ color: 0x6c6a64, roughness: 0.85, metalness: 0.0 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c2b28, roughness: 0.9, metalness: 0.0 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.78, d), mat);
    slab.position.y = h * 0.39;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.5, d, 14, 1, false, 0, Math.PI), mat);
    cap.rotation.x = Math.PI / 2;
    cap.rotation.z = Math.PI / 2;
    cap.position.y = h * 0.78;
    cap.castShadow = true;
    g.add(cap);
    const cv = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 0.34, 0.03), dark);
    cv.position.set(0, h * 0.55, -d * 0.52);
    g.add(cv);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, h * 0.10, 0.03), dark);
    ch.position.set(0, h * 0.60, -d * 0.52);
    g.add(ch);
    g.rotation.y = propModelYaw("ruinen-grab", spec.rot);
    g.position.set(spec.x, heightNearest(spec.x, spec.z) - 0.02, spec.z);
    return g;
  }

  private prepLandmarkMaterial(srcMat: THREE.MeshStandardMaterial | undefined, file: string): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      name: `landmark:${file}`,
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      roughness: srcMat?.roughness ?? 1,
      metalness: srcMat?.metalness ?? 0,
      normalScale: srcMat?.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1, 1),
      side: THREE.DoubleSide,
    });
    mat.envMapIntensity = 0.8;
    if (file.includes("kapelle")) mat.color.multiply(new THREE.Color(0.36, 0.43, 0.56));
    for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap]) {
      if (!tex) continue;
      tex.anisotropy = this.tablet ? 4 : 8;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
    }
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    if (mat.emissiveMap) mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    for (const t of [mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) t.colorSpace = THREE.NoColorSpace;
    return mat;
  }

  /** Tablet: Landmarken je Datei als EINE InstancedMesh (statt 30 Einzel-
   *  Clones mit eigenem Material) und mit der props-v3-Fernstufe. */
  private async buildPropsInstanced(): Promise<void> {
    const byFile = new Map<string, PropSpec[]>();
    for (const spec of PROPS) {
      const list = byFile.get(spec.file);
      if (list) list.push(spec);
      else byFile.set(spec.file, [spec]);
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [file, specs] of byFile) {
      const src = await this.loadGlb(file);
      if (!src) {
        if (file === "ruinen-grab") for (const spec of specs) this.group.add(this.makeGravestone(spec));
        continue;
      }
      src.updateMatrixWorld(true);
      const geos: THREE.BufferGeometry[] = [];
      let srcMat: THREE.MeshStandardMaterial | undefined;
      src.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        let g = mesh.geometry.clone();
        g.applyMatrix4(mesh.matrixWorld);
        if (g.index) g = g.toNonIndexed();
        for (const name of Object.keys(g.attributes)) {
          if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
        }
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) {
          const n = g.attributes.position.count;
          g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        }
        geos.push(g);
        if (!srcMat) srcMat = mesh.material as THREE.MeshStandardMaterial;
      });
      if (geos.length === 0) continue;
      const geo = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
      geo.computeBoundingBox();
      const size = new THREE.Vector3();
      geo.boundingBox?.getSize(size);
      const minY = geo.boundingBox?.min.y ?? 0;
      const mesh = new THREE.InstancedMesh(geo, this.prepLandmarkMaterial(srcMat, file), specs.length);
      mesh.name = `landmark:${file}`;
      mesh.castShadow = file === "kapelle" || file === "moor-baum-totholz";
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i];
        const k = spec.h / Math.max(size.y, 1e-3);
        pos.set(spec.x, heightNearest(spec.x, spec.z) - minY * k - 0.02, spec.z);
        q.setFromAxisAngle(up, propModelYaw(spec.file, spec.rot));
        scl.setScalar(k);
        m4.compose(pos, q, scl);
        mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
    }
  }

  private async buildProps(): Promise<void> {
    const cache = new Map<string, THREE.Object3D | null>();
    for (const spec of PROPS) {
      if (!cache.has(spec.file)) cache.set(spec.file, await this.loadGlb(spec.file));
      const src = cache.get(spec.file);
      if (!src) {
        if (spec.file === "ruinen-grab") {
          this.group.add(this.makeGravestone(spec));
        }
        continue;
      }
      const o = src.clone(true);
      const entry = propModelEntry(spec.file);
      const targetH = spec.h;
      const box = new THREE.Box3().setFromObject(o);
      const size = box.getSize(new THREE.Vector3());
      const k = targetH / Math.max(size.y, 1e-3);
      o.scale.setScalar(k);
      const b2 = new THREE.Box3().setFromObject(o);
      const y = heightNearest(spec.x, spec.z) - b2.min.y - 0.02;
      o.position.set(spec.x, y, spec.z);
      o.rotation.set(0, propModelYaw(spec.file, spec.rot), 0);
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh) return;
        const srcMat = mesh.material as THREE.MeshStandardMaterial;
        const c = srcMat?.color;
        if (c && c.r + c.g + c.b < 0.06 && !srcMat.map) {
          mesh.material = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, fog: true });
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          return;
        }
        const mat = new THREE.MeshStandardMaterial({
          name: `landmark:${spec.file}`,
          map: srcMat?.map ?? null,
          normalMap: srcMat?.normalMap ?? null,
          roughnessMap: srcMat?.roughnessMap ?? null,
          metalnessMap: srcMat?.metalnessMap ?? null,
          emissiveMap: srcMat?.emissiveMap ?? null,
          color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
          roughness: srcMat?.roughness ?? 1,
          metalness: srcMat?.metalness ?? 0,
          emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
          emissiveIntensity: srcMat?.emissiveIntensity ?? 1,
          alphaTest: srcMat?.alphaTest ?? 0,
          alphaToCoverage: (srcMat?.alphaTest ?? 0) > 0,
          transparent: srcMat?.transparent ?? false,
          normalScale: srcMat?.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1, 1),
          side: THREE.DoubleSide,
        });
        mat.envMapIntensity = 0.8;
        if (spec.file.includes("kapelle")) mat.color.multiply(new THREE.Color(0.82, 0.84, 0.86));
        for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap]) {
          if (!tex) continue;
          tex.anisotropy = 8;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
        }
        if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
        if (mat.emissiveMap) mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        for (const t of [mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) t.colorSpace = THREE.NoColorSpace;
        mesh.material = mat;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
      this.group.add(o);
    }
  }

  update(_time: number): void { /* statisch */ }
}
