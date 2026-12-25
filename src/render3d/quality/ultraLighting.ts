/** Ultra: hochaufgeloeste, weiche Schatten (Mond + Laterne) und Schattenwerfer.
 *  Lichtfarben/-staerken und Stimmung bleiben unveraendert (LIGHT_RIG). */
import * as THREE from "three";
import type { AppContext } from "../app/context";

export interface UltraLightingHandle {
  applyLoaded(): void;
}

export function applyUltraLighting(
  ctx: AppContext,
  lights: { moon: THREE.DirectionalLight; lantern: THREE.PointLight },
  shadows: boolean,
): UltraLightingHandle {
  const renderer = ctx.renderer;
  const scene = ctx.scene;

  if (shadows) {
    // r187: PCFShadowMap unterstuetzt shadow.radius (Vogel-Disk) — weich + hochaufgeloest.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    lights.moon.castShadow = true;
    lights.moon.shadow.mapSize.set(4096, 4096);
    lights.moon.shadow.radius = 2.4;
    lights.moon.shadow.blurSamples = 12;
    lights.moon.shadow.bias = -0.0005;
    lights.moon.shadow.normalBias = 0.025;
    lights.moon.shadow.autoUpdate = false;
    lights.moon.shadow.needsUpdate = true;

    lights.lantern.castShadow = true;
    lights.lantern.shadow.mapSize.set(2048, 2048);
    lights.lantern.shadow.radius = 3.2;
    lights.lantern.shadow.blurSamples = 12;
    lights.lantern.shadow.bias = -0.0015;
    lights.lantern.shadow.normalBias = 0.03;
    lights.lantern.shadow.autoUpdate = false;
    lights.lantern.shadow.needsUpdate = true;
  }

  // Held/Boss-GLB-Meshes werfen und empfangen Schatten (kommen asynchron).
  let lastScan = -1;
  function applyLoaded(): void {
    if (!shadows) return;
    const now = ctx.frame?.tick ?? -1;
    if (now === lastScan) return;
    lastScan = now;
    scene.traverse((o) => {
      if (!o.name || !o.name.startsWith("fig3d-")) return;
      if (o.name.includes("sprites") || o.name.includes("shadow")) return;
      const root = o as THREE.Object3D;
      if (!root.children.length) return;
      root.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (!mat || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
        if ((mat as THREE.Material).transparent) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
    });
  }

  return { applyLoaded };
}
