/**
 * PC-Bilder als BC7-KTX2 (aus UASTC gebacken, scripts/windows/bake_pc_boss_ktx2.py).
 * Standard-KTX2 v20, vkFormat BC7_UNORM_BLOCK/BC7_SRGB_BLOCK, unkomprimierte
 * Level (supercompressionScheme 0). Kein Basis-Transcoder zur Laufzeit: BC7
 * geht direkt in die GPU (EXT_texture_compression_bptc, Windows/D3D11).
 */
import * as THREE from "three";

const MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const VK_BC7_UNORM = 145;
const VK_BC7_SRGB = 146;

let bptcSupport: boolean | null = null;
export function bc7UploadSupported(): boolean {
  if (bptcSupport !== null) return bptcSupport;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    bptcSupport = !!gl?.getExtension("EXT_texture_compression_bptc");
  } catch {
    bptcSupport = false;
  }
  return bptcSupport;
}

/** Dateiname fuer das PC-Modell (ohne eingebettete PNG/JPG) oder Rueckfall. */
export function pcFigureModelFile(): string {
  return bc7UploadSupported() ? "model_pc.glb" : "model.glb";
}

export interface Bc7Level { data: Uint8Array; width: number; height: number; }
export interface ParsedBc7 { vkFormat: number; width: number; height: number; levels: Bc7Level[]; }

export function parseKtx2Bc7(buf: ArrayBuffer): ParsedBc7 | null {
  const b = new Uint8Array(buf);
  if (b.length < 80) return null;
  for (let i = 0; i < MAGIC.length; i++) if (b[i] !== MAGIC[i]) return null;
  const dv = new DataView(buf);
  const vkFormat = dv.getUint32(12, true);
  if (vkFormat !== VK_BC7_UNORM && vkFormat !== VK_BC7_SRGB) return null;
  const width = dv.getUint32(20, true);
  const height = dv.getUint32(24, true);
  const levelCount = dv.getUint32(40, true);
  if (dv.getUint32(44, true) !== 0) return null; // nur unkomprimierte Level
  if (dv.getUint32(32, true) > 1 || dv.getUint32(36, true) !== 1) return null; // keine Arrays/Cubemaps
  if (!width || !height || !levelCount) return null;
  if (80 + levelCount * 24 > b.length) return null;
  const levels: Bc7Level[] = [];
  for (let l = 0; l < levelCount; l++) {
    const e = 80 + l * 24;
    const off = Number(dv.getBigUint64(e, true));
    const len = Number(dv.getBigUint64(e + 8, true));
    if (!Number.isSafeInteger(off) || !Number.isSafeInteger(len) || off + len > b.length) return null;
    const w = Math.max(1, width >> l);
    const h = Math.max(1, height >> l);
    const need = Math.ceil(w / 4) * Math.ceil(h / 4) * 16;
    if (len !== need) return null;
    levels.push({ data: b.slice(off, off + len), width: w, height: h });
  }
  return { vkFormat, width, height, levels };
}

export interface LoadBc7Options {
  colorSpace?: THREE.ColorSpace;
  anisotropy?: number;
}

export async function loadBc7Ktx2(url: string, opts: LoadBc7Options = {}): Promise<THREE.CompressedTexture> {
  if (!bc7UploadSupported()) throw new Error("EXT_texture_compression_bptc fehlt");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const parsed = parseKtx2Bc7(await res.arrayBuffer());
  if (!parsed) throw new Error(`${url}: kein BC7-KTX2`);
  const tex = new THREE.CompressedTexture(
    parsed.levels as unknown as { data: Uint8Array; width: number; height: number }[],
    parsed.width,
    parsed.height,
    THREE.RGBA_BPTC_Format,
    THREE.UnsignedByteType,
  );
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = opts.colorSpace ?? THREE.NoColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

/** Ersetzt bei einem PC-Modell (model_pc.glb, ohne eingebettete Bilder) die
 *  Materialkarten durch die BC7-KTX2-Dateien. Gibt false zurueck, wenn das
 *  Modell schon eigene Bilder traegt (Rueckfall model.glb) oder BC7 fehlt. */
export async function applyPcFigureMaps(
  gltf: { scene: THREE.Object3D },
  id: string,
): Promise<boolean> {
  if (!bc7UploadSupported()) return false;
  const mats = new Set<THREE.MeshStandardMaterial>();
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m && (m as unknown as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) {
      const u = m.userData as Record<string, unknown> | undefined;
      if (u?.lfAlbedo || u?.lfNormal || u?.lfRoughness) mats.add(m);
    }
  });
  if (!mats.size) return false;
  const base = `/v2/figures3d/${id}`;
  const cache = new Map<string, Promise<THREE.CompressedTexture>>();
  const load = (role: string, colorSpace: THREE.ColorSpace) => {
    let p = cache.get(role);
    if (!p) {
      p = loadBc7Ktx2(`${base}/${role}_bc7.ktx2`, { colorSpace, anisotropy: 4 });
      cache.set(role, p);
    }
    return p;
  };
  const [albedo, normal, roughness] = await Promise.all([
    load("albedo", THREE.SRGBColorSpace),
    load("normal", THREE.NoColorSpace),
    load("roughness", THREE.NoColorSpace),
  ]);
  for (const m of mats) {
    const u = m.userData as Record<string, unknown>;
    if (u.lfAlbedo) m.map = albedo;
    if (u.lfNormal) m.normalMap = normal;
    if (u.lfRoughness) {
      m.roughnessMap = roughness;
      if (u.lfMetalness) m.metalnessMap = roughness;
    }
    m.needsUpdate = true;
  }
  return true;
}
