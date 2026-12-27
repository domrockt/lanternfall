/**
 * STRUKTUR K487: LOD-/Culling-Hebel am 4:05-Stand, ohne Aenderung an Balance,
 * Gegnerzahl, Kamera, Stil oder Aufloesung (K120 1280x800 bleibt).
 *
 * 1) K441-Mauer: die gebackene Mauer (ort-fest-mauer, 99.154 Tris) ist ein
 *    Ring um den ganzen Friedhof mit einer riesigen boundingSphere. Dadurch
 *    wird sie in jedem Bild komplett gezeichnet, auch wenn sie ausserhalb des
 *    Sichtkegels liegt. Hier wird die Geometrie beim Laden raeumlich in
 *    8-m-Zellen geteilt (Attribute geteilt, nur Index-Unterlisten); jede
 *    Zelle hat ihre eigene enge boundingSphere und wird vom Frustum-Culling
 *    des Renderers einzeln verworfen. Pixel, Material, Dreiecke bleiben gleich.
 * 2) K436-Kleintiere + K430-Horde auf dem Tablet: die vier Kleintiere
 *    (bog_rat/wolf/spider/centipede) nutzen auf dem Tablet die Fernstufe
 *    (Albedo-/Rim-/Silhouettenmerkmale sitzen im Shader, nicht im Netz);
 *    uebrige Gegner ab 3 m Heldenabstand ebenfalls fern (Nahklasse bleibt
 *    fuer nahe Gegner). PC bleibt unveraendert.
 *
 * Das Modul haengt sich in die eigenen App-Module ein (main.ts/APP_MODULES)
 * und laesst fremde Dateien unberuehrt.
 */
import * as THREE from "three";
import type { AppContext } from "./context";

/** K441-Mauer: Kantenlaenge der raeumlichen Zellen in Metern. */
export const K487_WALL_CELL_M = 8;
/** Tablet: ab diesem Heldenabstand nutzt ein Gegner die Fernstufe. */
export const K487_TABLET_NEAR_KEEP_M = 2.0;
/** K436-Kleintiere: auf dem Tablet immer Fernstufe (Shader-Merkmale bleiben). */
export const K487_SMALL_FAR_IDS: ReadonlySet<string> = new Set([
  "bog_rat", "wolf", "spider", "centipede",
]);

/** Arten, die ihre Nahstufe bis 6 m behalten: Kröte (toad) verliert in der
 *  Fernstufe Sichtbarkeit unter die 3-%-Schwelle (Abnahme Tablet 1:00: 1,6/2,7 %). */
const K487_NEAR_BLEIBT: ReadonlySet<string> = new Set(["toad"]);

/** Entscheidet, ob eine Gegnerklasse auf dem Tablet in die Fernstufe geht. */
export function k487SollFern(id: string, distM: number, tablet: boolean): boolean {
  if (!tablet) return false;
  if (K487_SMALL_FAR_IDS.has(id)) return true;
  if (K487_NEAR_BLEIBT.has(id)) return false;
  return distM > K487_TABLET_NEAR_KEEP_M;
}

/**
 * Teilt eine BufferGeometry raeumlich in Zellen (Dreiecks-Mittelpunkte in
 * Weltkoordinaten). Die Attribute werden geteilt, nur der Index wird je Zelle
 * neu geschrieben; jedes Ergebnis bekommt eine enge boundingBox/boundingSphere.
 */
export function splitWallGeometry(geo: THREE.BufferGeometry, cellM = K487_WALL_CELL_M): THREE.BufferGeometry[] {
  const posAttr = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
  const idxAttr = geo.getIndex();
  if (!posAttr || !idxAttr) return [geo];
  const pos = posAttr.array as ArrayLike<number>;
  const index = idxAttr.array as ArrayLike<number>;
  const ntri = Math.floor(index.length / 3);
  if (ntri < 1) return [geo];
  // Quantisierte Positionen (uint16) -> Weltmeter ueber die gesetzte boundingBox.
  let rawMinX = Infinity, rawMaxX = -Infinity, rawMinY = Infinity, rawMaxY = -Infinity, rawMinZ = Infinity, rawMaxZ = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (x < rawMinX) rawMinX = x; if (x > rawMaxX) rawMaxX = x;
    if (y < rawMinY) rawMinY = y; if (y > rawMaxY) rawMaxY = y;
    if (z < rawMinZ) rawMinZ = z; if (z > rawMaxZ) rawMaxZ = z;
  }
  const bb = geo.boundingBox ?? new THREE.Box3(
    new THREE.Vector3(rawMinX, rawMinY, rawMinZ),
    new THREE.Vector3(rawMaxX, rawMaxY, rawMaxZ),
  );
  const sx = rawMaxX > rawMinX ? (bb.max.x - bb.min.x) / (rawMaxX - rawMinX) : 1;
  const sy = rawMaxY > rawMinY ? (bb.max.y - bb.min.y) / (rawMaxY - rawMinY) : 1;
  const sz = rawMaxZ > rawMinZ ? (bb.max.z - bb.min.z) / (rawMaxZ - rawMinZ) : 1;
  const ox = bb.min.x - rawMinX * sx;
  const oy = bb.min.y - rawMinY * sy;
  const oz = bb.min.z - rawMinZ * sz;
  const cell = Math.max(0.5, cellM);
  const gw = Math.max(1, Math.min(512, Math.ceil((bb.max.x - bb.min.x) / cell) + 1));
  const gh = Math.max(1, Math.min(512, Math.ceil((bb.max.z - bb.min.z) / cell) + 1));
  const cells = gw * gh;
  const counts = new Int32Array(cells);
  const cellOfTri = new Int32Array(ntri);
  for (let t = 0; t < ntri; t++) {
    const a = index[t * 3] * 3, b = index[t * 3 + 1] * 3, c = index[t * 3 + 2] * 3;
    const wx = ((pos[a] + pos[b] + pos[c]) / 3) * sx + ox;
    const wz = ((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3) * sz + oz;
    const ix = Math.max(0, Math.min(gw - 1, Math.floor((wx - bb.min.x) / cell)));
    const iz = Math.max(0, Math.min(gh - 1, Math.floor((wz - bb.min.z) / cell)));
    const k = iz * gw + ix;
    cellOfTri[t] = k;
    counts[k]++;
  }
  const starts = new Int32Array(cells + 1);
  for (let k = 0; k < cells; k++) starts[k + 1] = starts[k] + counts[k];
  const cursor = starts.slice(0, cells);
  const order = new Int32Array(ntri);
  for (let t = 0; t < ntri; t++) order[cursor[cellOfTri[t]]++] = t;
  const use16 = idxAttr.array instanceof Uint16Array;
  const out: THREE.BufferGeometry[] = [];
  for (let k = 0; k < cells; k++) {
    const n = counts[k];
    if (n === 0) continue;
    const sub = use16 ? new Uint16Array(n * 3) : new Uint32Array(n * 3);
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const base = starts[k];
    for (let j = 0; j < n; j++) {
      const t = order[base + j];
      for (let e = 0; e < 3; e++) {
        const vi = index[t * 3 + e];
        sub[j * 3 + e] = vi;
        const x = pos[vi * 3] * sx + ox;
        const y = pos[vi * 3 + 1] * sy + oy;
        const z = pos[vi * 3 + 2] * sz + oz;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }
    const g = new THREE.BufferGeometry();
    for (const name of Object.keys(geo.attributes)) g.setAttribute(name, geo.attributes[name]);
    g.setIndex(new THREE.BufferAttribute(sub, 1));
    const box = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
    g.boundingBox = box;
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    out.push(g);
  }
  return out.length > 0 ? out : [geo];
}

interface WallSplitStats {
  originalMeshes: number;
  originalTris: number;
  chunkMeshes: number;
  chunkTris: number;
}

function splitMauerInScene(ctx: AppContext): WallSplitStats | null {
  const meshes: THREE.Mesh[] = [];
  ctx.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name !== "ort-fest-mauer" || m.userData.k487Chunk) return;
    if (m.userData.k487Split) return;
    const g = m.geometry as THREE.BufferGeometry | undefined;
    const cnt = g ? (g.index ? g.index.count : g.attributes.position?.count ?? 0) : 0;
    if (cnt >= 6000) meshes.push(m);
  });
  if (meshes.length === 0) return null;
  const stats: WallSplitStats = { originalMeshes: 0, originalTris: 0, chunkMeshes: 0, chunkTris: 0 };
  for (const m of meshes) {
    const geo = m.geometry as THREE.BufferGeometry;
    const cnt = geo.index ? geo.index.count : geo.attributes.position.count;
    const tris = Math.floor(cnt / 3);
    const chunks = splitWallGeometry(geo, K487_WALL_CELL_M);
    m.userData.k487Split = true;
    if (chunks.length <= 1) continue;
    const parent = m.parent;
    if (!parent) continue;
    const sichtbar = m.visible;
    stats.originalMeshes++;
    stats.originalTris += tris;
    for (const cg of chunks) {
      const cm = new THREE.Mesh(cg, m.material);
      cm.name = m.name;
      cm.castShadow = m.castShadow;
      cm.receiveShadow = m.receiveShadow;
      cm.renderOrder = m.renderOrder;
      cm.layers.mask = m.layers.mask;
      cm.matrixAutoUpdate = false;
      cm.matrixWorldAutoUpdate = false;
      cm.matrix.copy(m.matrix);
      cm.matrixWorld.copy(m.matrixWorld);
      cm.frustumCulled = true;
      cm.visible = sichtbar;
      cm.userData.k487Chunk = true;
      parent.add(cm);
      stats.chunkMeshes++;
      stats.chunkTris += Math.floor((cg.index ? cg.index.count : cg.attributes.position.count) / 3);
    }
    // Original bleibt als Referenz fuer OrtFest.updateLod erhalten, wird aber
    // nicht mehr gezeichnet (die Zellen tragen dieselben Dreiecke/Material).
    m.visible = false;
  }
  return stats.originalMeshes > 0 ? stats : null;
}

export function createK487Lod(ctx: AppContext) {
  const tablet = !!ctx.profile?.tablet;
  const stats = {
    wall: null as WallSplitStats | null,
    nearRedirected: 0,
    farKept: 0,
  };
  // --- K441-Mauer: raeumliche Zellen mit enger boundingSphere -------------
  let splitDone = false;
  const versucheSplit = (): void => {
    if (splitDone) return;
    const r = splitMauerInScene(ctx);
    if (r) { stats.wall = r; splitDone = true; }
  };
  const ortReady = ctx.world?.ortField?.ready;
  if (ortReady && typeof ortReady.then === "function") {
    void ortReady.then(() => versucheSplit()).catch(() => {});
  }
  if (ctx.world && typeof ctx.world.update === "function") {
    const origWorldUpdate = ctx.world.update;
    ctx.world.update = (dt: number) => {
      if (!splitDone) versucheSplit();
      return origWorldUpdate(dt);
    };
  }
  // --- K436/K430: Tablet-Fernstufe fuer Kleintiere und ab 3 m ---------------
  if (tablet) {
    const f3 = ctx.figures?.figure3d;
    if (f3 && typeof f3.put === "function") {
      const origPut = f3.put.bind(f3);
      let nearToFar = new Map<unknown, unknown>();
      let nearCount = -1;
      const nearTotal = (): number => {
        let n = f3.nearClasses?.size ?? 0;
        if (f3.variantNear) for (const arr of f3.variantNear.values()) n += arr.length;
        return n;
      };
      const rebuild = (): void => {
        const n = nearTotal();
        if (n === nearCount) return;
        nearCount = n;
        const map = new Map<unknown, unknown>();
        if (f3.nearClasses && f3.classes) {
          for (const [type, near] of f3.nearClasses) {
            const far = f3.classes.get(type);
            if (far) map.set(near, far);
          }
        }
        if (f3.variantNear && f3.variantFar && f3.classes) {
          for (const [type, arr] of f3.variantNear) {
            const farArr = f3.variantFar.get(type);
            const base = f3.classes.get(type);
            for (let i = 0; i < arr.length; i++) {
              const far = farArr?.[i] ?? base;
              if (far) map.set(arr[i], far);
            }
          }
        }
        nearToFar = map;
      };
      f3.put = function (c: any, x: number, z: number, facing: number, heightM: number, ...rest: unknown[]) {
        if (nearToFar.size === 0 || nearTotal() !== nearCount) rebuild();
        if (!f3.override && c && nearToFar.has(c)) {
          const id = String(c.meta?.id ?? c.id ?? "");
          const dist = Math.hypot(x - ctx.sim.playerX, z - ctx.sim.playerZ);
          if (k487SollFern(id, dist, true)) {
            const far = nearToFar.get(c);
            if (far) { c = far; stats.nearRedirected++; }
          }
        }
        return origPut(c, x, z, facing, heightM, ...rest);
      };
    }
  }
  const handle = {
    name: "k487Lod",
    tablet,
    stats,
    versucheSplit,
    k487SollFern,
  };
  ctx.k487Lod = handle;
  return handle as unknown as { update?(dt: number): void; resize?(): void; dispose?(): void };
}

export const name = "k487Lod";
export const create = createK487Lod;
