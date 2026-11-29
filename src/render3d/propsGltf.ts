/**
 * Echte Schmiede-Requisiten für den HD-2D-Proto (Lane m11-proto-sight, K1).
 *
 * Die 4 abgenommenen Prop-GLBs aus m11-props-recipes (done-Ergebnisse,
 * .assetforge/done/) als InstancedMesh je Typ (Leitfaden §7.2) statt der
 * Platzhalter-Klötze des Spikes. GLB wird per fetch(/v2/props/<name>.glb)
 * geladen — das Beleg-Skript serviert die Dateien per Route-Interception aus
 * .assetforge/done (kein GLB-Kopieren ins Repo; echtes Asset-Serving kommt mit
 * M11-world/public-v2). Fehlt die Route (Dev ohne Beleg-Skript), lädt die
 * Szene ohne Props und meldet das über propsReady.
 *
 * Abgenommene Rezepte (art-director Runde 3, docs/lanes/m11-props-recipes.md):
 *  - moor-baum-totholz v2 (1779, 4/5) · moor-laternenpfahl (55c9, 4/5)
 *  - ruinen-grab (2982, 4/5)           · ruinen-torbogen v2 (dd1a, 4/5)
 * NICHT geladen (dokumentierte Lücken, kein Ersatz gebaut):
 *  - moor-set-deko (Worker-FAILED) · moor-findling (2/5) · ruinen-obelisk (2/5)
 *  - ruinen-set-steine v2 (optisch 4/5, aber ~967k Tris — §7.2-Budget, uninstanziierbar)
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toonGradientMap } from "./materials";
import { hashR, heightNearest, walkableAt } from "./worldfield";

interface PropRecipe {
  /** Dateiname unter /v2/props/ (ohne .glb). */
  name: string;
  /** Zielhöhe in Metern — GLB wird auf die reale Weltgröße normiert. */
  targetHeight: number;
  /** Instanzanzahl. */
  count: number;
  /** Schatten ab > 0,7 m (§7.2). */
  shadow: boolean;
  /** Mindest-/Maximalabstand zum Feldzentrum (m) — Verteilung. */
  rMin: number;
  rMax: number;
  seed: number;
}

/** Die 4 abgenommenen Rezepte; Verteilung deterministisch über hashR. */
const RECIPES: PropRecipe[] = [
  { name: "moor-baum-totholz", targetHeight: 5.0, count: 14, shadow: true, rMin: 6, rMax: 40, seed: 901 },
  { name: "moor-laternenpfahl", targetHeight: 2.8, count: 10, shadow: true, rMin: 5, rMax: 30, seed: 902 },
  { name: "ruinen-grab", targetHeight: 1.3, count: 12, shadow: false, rMin: 8, rMax: 38, seed: 903 },
  { name: "ruinen-torbogen", targetHeight: 3.6, count: 3, shadow: true, rMin: 12, rMax: 30, seed: 904 },
];

export const PROP_BASE_URL = "/v2/props";

/** Beleg-Hook: Momentaufnahme für das Shot-Skript. */
export interface PropsStatus {
  ready: boolean;
  loaded: string[];
  failed: string[];
  /** Je Rezept eine Beispiel-Instanz (für Nahaufnahmen des Shot-Skripts). */
  samples: { name: string; x: number; z: number }[];
}

function placeInstances(count: number, rMin: number, rMax: number, seed: number, cx: number, cz: number): { x: number; z: number; rot: number; scale: number }[] {
  const out: { x: number; z: number; rot: number; scale: number }[] = [];
  let guard = 0;
  while (out.length < count && guard < count * 400) {
    guard++;
    const a = hashR(guard, seed, seed) * Math.PI * 2;
    const r = rMin + hashR(guard * 3, seed, 17) * (rMax - rMin);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (!walkableAt(x, z)) continue;
    out.push({ x, z, rot: hashR(guard, seed, 31) * Math.PI * 2, scale: 0.85 + hashR(guard, seed, 41) * 0.35 });
  }
  return out;
}

/** GLB-Szene → ein gemergtes Mesh (Position/Normal/UV, Weltraum) + Albedo-Textur. */
function extractGeometryAndMap(gltfScene: THREE.Object3D): { geo: THREE.BufferGeometry; map: THREE.Texture | null; size: THREE.Vector3 } {
  const geos: THREE.BufferGeometry[] = [];
  let map: THREE.Texture | null = null;
  gltfScene.updateMatrixWorld(true);
  gltfScene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    geos.push(g);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.map && !map) map = mat.map;
  });
  if (geos.length === 0) throw new Error("kein Mesh im GLB");
  const merged = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
  merged.computeBoundingBox();
  const size = new THREE.Vector3();
  merged.boundingBox?.getSize(size);
  return { geo: merged, map, size };
}

export class PropFieldGltf {
  readonly group = new THREE.Group();
  readonly status: PropsStatus = { ready: false, loaded: [], failed: [], samples: [] };
  readonly ready: Promise<PropsStatus>;

  constructor(centerX: number, centerZ: number) {
    this.status = { ready: false, loaded: [], failed: [], samples: [] };
    this.ready = this.load(centerX, centerZ).catch((e) => {
      console.error("[props-gltf] Load-Fehler:", e);
      return this.status;
    });
  }

  private async load(cx: number, cz: number): Promise<PropsStatus> {
    const loader = new GLTFLoader();
    const gradient = toonGradientMap();
    for (const recipe of RECIPES) {
      try {
        const res = await fetch(`${PROP_BASE_URL}/${recipe.name}.glb`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const gltf = await loader.parseAsync(buf, "");
        const { geo, map, size } = extractGeometryAndMap(gltf.scene);
        // Normierung auf reale Weltgröße (Schmiede-Export-Einheiten variieren).
        const s = recipe.targetHeight / Math.max(0.001, size.y);
        geo.scale(s, s, s);
        geo.translate(0, 0, 0); // Ursprung bleibt am Fuß (y-min → 0)
        geo.computeBoundingBox();
        const min = geo.boundingBox ? geo.boundingBox.min.y : 0;
        geo.translate(0, -min, 0);

        const mat = new THREE.MeshToonMaterial({
          map: map ?? null,
          gradientMap: gradient,
          color: map ? 0xffffff : new THREE.Color(0xb0b0b0),
        });
        const mesh = new THREE.InstancedMesh(geo, mat, recipe.count);
        mesh.castShadow = recipe.shadow;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie

        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const pos = new THREE.Vector3();
        const scl = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0);
        const spots = placeInstances(recipe.count, recipe.rMin, recipe.rMax, recipe.seed, cx, cz);
        for (let i = 0; i < Math.min(recipe.count, spots.length); i++) {
          const sp = spots[i];
          pos.set(sp.x, heightNearest(sp.x, sp.z), sp.z);
          q.setFromAxisAngle(up, sp.rot);
          scl.set(sp.scale, sp.scale, sp.scale);
          m.compose(pos, q, scl);
          mesh.setMatrixAt(i, m);
        }
        mesh.count = Math.min(recipe.count, spots.length);
        mesh.instanceMatrix.needsUpdate = true;
        this.group.add(mesh);
        if (spots[0]) this.status.samples.push({ name: recipe.name, x: spots[0].x, z: spots[0].z });
        this.status.loaded.push(`${recipe.name}(${mesh.count}×, h=${size.y.toFixed(2)}→${recipe.targetHeight}m)`);
      } catch (e) {
        this.status.failed.push(`${recipe.name}: ${String(e)}`);
      }
    }
    this.status.ready = true;
    return this.status;
  }
}
