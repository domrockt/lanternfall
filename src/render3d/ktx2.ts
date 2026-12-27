/**
 * Direkter ASTC/KTX2-Loader fuer das Tablet-Profil (kein Basis-Transcoder):
 * die gebackenen KTX2-Dateien (scripts/figures3d/make_tablet_ktx2.py) tragen
 * eine fertige ASTC-Mip-Kette und werden per CompressedTexture hochgeladen.
 * Faellt ASTC (WEBGL_compressed_texture_astc) aus, liefert der Loader null und
 * der Aufrufer nimmt wie bisher PNG/JPG (Rueckfall).
 */
import * as THREE from "three";
import { ktx2ImWorker, ktx2ParseRoh } from "../laden/arbeit";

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
  const roh = ktx2ParseRoh(buf);
  if (!roh) return null;
  const b = new Uint8Array(buf);
  return {
    vkFormat: roh.vkFormat,
    width: roh.width,
    height: roh.height,
    levels: roh.levels.map((l) => ({
      data: b.subarray(l.offset, l.offset + l.length),
      width: l.width,
      height: l.height,
    })),
  };
}

/** K355: KTX2 im Worker lesen; Level sind Sichten auf den uebertragenen Puffer. */
export async function parseKtx2AstcAsync(buf: ArrayBuffer): Promise<ParsedKtx2 | null> {
  const { buf: b2, roh } = await ktx2ImWorker(buf);
  const b = new Uint8Array(b2);
  return {
    vkFormat: roh.vkFormat,
    width: roh.width,
    height: roh.height,
    levels: roh.levels.map((l) => ({
      data: b.subarray(l.offset, l.offset + l.length),
      width: l.width,
      height: l.height,
    })),
  };
}

export function ktx2TexturAusGeparst(parsed: ParsedKtx2, opts: LoadKtx2Options = {}): THREE.CompressedTexture | null {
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
}

/** K355: KTX2-Textur aus Paket-Bytes (Worker, Ergebnis-Puffer uebertragen). */
export async function ktx2TexturAusBytes(bytes: Uint8Array, opts: LoadKtx2Options = {}): Promise<THREE.CompressedTexture | null> {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const parsed = await parseKtx2AstcAsync(ab);
  if (!parsed) return null;
  return ktx2TexturAusGeparst(parsed, opts);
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
    let ab = await res.arrayBuffer();
    // K553: grosse KTX2 (Friedhof-Atlas) liegen gzip-komprimiert im Paket;
    // DecompressionStream entpackt sie ohne Hauptfaden-Kopie.
    const head = new Uint8Array(ab, 0, Math.min(2, ab.byteLength));
    if (head.length === 2 && head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== "undefined") {
      const stream = new Blob([ab]).stream().pipeThrough(new DecompressionStream("gzip"));
      ab = await new Response(stream).arrayBuffer();
    }
    const parsed = await parseKtx2AstcAsync(ab);
    if (!parsed) return null;
    return ktx2TexturAusGeparst(parsed, opts);
  } catch {
    return null;
  }
}
