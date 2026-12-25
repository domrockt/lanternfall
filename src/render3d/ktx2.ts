/**
 * Direkter ASTC/KTX2-Loader fuer das Tablet-Profil (kein Basis-Transcoder):
 * die gebackenen KTX2-Dateien (scripts/figures3d/make_tablet_ktx2.py) tragen
 * eine fertige ASTC-Mip-Kette und werden per CompressedTexture hochgeladen.
 * Faellt ASTC (WEBGL_compressed_texture_astc) aus, liefert der Loader null und
 * der Aufrufer nimmt wie bisher PNG/JPG (Rueckfall).
 */
import * as THREE from "three";

export interface Ktx2Level {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface ParsedKtx2 {
  vkFormat: number;
  width: number;
  height: number;
  levels: Ktx2Level[];
}

/** Minimaler KTX2-v20-Parser (supercompressionScheme 0, vkFormat + Level). */
export function parseKtx2Astc(buf: ArrayBuffer): ParsedKtx2 | null {
  const b = new Uint8Array(buf);
  const magic = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb];
  for (let i = 0; i < 8; i++) if (b[i] !== magic[i]) return null;
  const dv = new DataView(buf);
  const vkFormat = dv.getUint32(8, true);
  const width = dv.getUint32(16, true);
  const height = dv.getUint32(20, true);
  const levelCount = dv.getUint32(36, true);
  if (dv.getUint32(40, true) !== 0) return null;
  const levels: Ktx2Level[] = [];
  for (let l = 0; l < levelCount; l++) {
    const off = 68 + l * 32;
    const byteOffset = Number(dv.getBigUint64(off, true));
    const byteLength = Number(dv.getBigUint64(off + 8, true));
    let w = width;
    let h = height;
    for (let s = 0; s < l; s++) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
    levels.push({ data: b.slice(byteOffset, byteOffset + byteLength), width: w, height: h });
  }
  return { vkFormat, width, height, levels };
}

let astcSupport: boolean | null = null;
export function astcUploadSupported(): boolean {
  if (astcSupport !== null) return astcSupport;
  try {
    const cv = document.createElement("canvas");
    const gl = cv.getContext("webgl2");
    astcSupport = !!gl?.getExtension("WEBGL_compressed_texture_astc");
  } catch {
    astcSupport = false;
  }
  return astcSupport;
}

export function astcThreeFormat(vkFormat: number): THREE.CompressedPixelFormat | null {
  if (vkFormat === 158) return THREE.RGBA_ASTC_4x4_Format;
  if (vkFormat === 162) return THREE.RGBA_ASTC_6x6_Format;
  if (vkFormat === 160) return THREE.RGBA_ASTC_5x5_Format;
  if (vkFormat === 161) return THREE.RGBA_ASTC_6x5_Format;
  return null;
}

export interface LoadKtx2Options {
  colorSpace?: THREE.ColorSpace;
  anisotropy?: number;
  wrapS?: THREE.Wrapping;
  wrapT?: THREE.Wrapping;
}

/** Laedt eine ASTC-KTX2-Datei als CompressedTexture (mit fertiger Mip-Kette).
 *  Gibt null zurueck, wenn ASTC fehlt oder die Datei nicht passt. */
export async function loadAstcKtx2(
  url: string,
  opts: LoadKtx2Options = {},
): Promise<THREE.CompressedTexture | null> {
  if (!astcUploadSupported()) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const parsed = parseKtx2Astc(await res.arrayBuffer());
    if (!parsed) return null;
    const fmt = astcThreeFormat(parsed.vkFormat);
    if (!fmt) return null;
    const tex = new THREE.CompressedTexture(
      parsed.levels as unknown as { data: Uint8Array; width: number; height: number }[],
      parsed.width,
      parsed.height,
      fmt,
      THREE.UnsignedByteType,
    );
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = opts.colorSpace ?? THREE.NoColorSpace;
    tex.wrapS = opts.wrapS ?? THREE.ClampToEdgeWrapping;
    tex.wrapT = opts.wrapT ?? THREE.ClampToEdgeWrapping;
    tex.anisotropy = opts.anisotropy ?? 4;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}
