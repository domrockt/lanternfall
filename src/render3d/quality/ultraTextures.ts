/** Ultra: volle Texturstufen — maximale Anisotropie, Mipmaps, lineare Filter.
 *  Aendert keine Farben/Belichtung, nur die Abtastqualitaet (Boden, Props, Figuren). */
import * as THREE from "three";
import type { AppContext } from "../app/context";

const TEX_KEYS = [
  "map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "bumpMap", "alphaMap",
] as const;

export function createUltraTextureUpgrader(ctx: AppContext) {
  const maxAniso = Math.min(16, Math.max(1, ctx.renderer.capabilities.getMaxAnisotropy?.() ?? 8));
  let applied = 0;
  const seen = new WeakSet<THREE.Texture>();

  function upgradeTexture(tex: THREE.Texture | null | undefined): void {
    if (!tex || seen.has(tex)) return;
    if ((tex as unknown as { isCompressedTexture?: boolean }).isCompressedTexture) {
      seen.add(tex);
      return;
    }
    seen.add(tex);
    let dirty = false;
    if (tex.anisotropy !== maxAniso) { tex.anisotropy = maxAniso; dirty = true; }
    if (tex.magFilter !== THREE.LinearFilter) { tex.magFilter = THREE.LinearFilter; dirty = true; }
    if (tex.minFilter !== THREE.LinearMipmapLinearFilter) {
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      dirty = true;
    }
    if (!tex.generateMipmaps) { tex.generateMipmaps = true; dirty = true; }
    if (dirty) {
      tex.needsUpdate = true;
      applied++;
    }
  }

  function applyToMaterial(mat: THREE.Material | null | undefined): void {
    if (!mat) return;
    const m = mat as unknown as Record<string, unknown>;
    for (const key of TEX_KEYS) upgradeTexture(m[key] as THREE.Texture | null | undefined);
  }

  function scan(): void {
    ctx.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material;
      if (Array.isArray(mat)) for (const m of mat) applyToMaterial(m);
      else applyToMaterial(mat);
    });
  }

  return {
    scan,
    get appliedCount() { return applied; },
  };
}
