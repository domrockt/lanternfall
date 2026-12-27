/**
 * KARTE K540: Bodenmaske des Orts aus gebackener Datei laden, statt sie beim
 * Boot synchron zu berechnen (1024x1024 RGBA, identische Bytes).
 * Node/Test ohne DOM nimmt weiter den bisherigen synchronen Weg.
 */
import * as THREE from "three";
import type { OrtDef } from "./types";
import { buildOrtGroundMaskData, ORT_GROUND_MASK_SIZE } from "./ortGroundMask";

function k540Mark(name: string): void {
  if (typeof performance !== "undefined" && typeof performance.mark === "function") performance.mark(`lf-k540-${name}`);
}

export interface OrtMaskeLaden {
  texture: THREE.DataTexture;
  ready: Promise<void>;
}

function maskeTextur(data: Uint8Array, size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export function makeOrtGroundMaskTextureLaden(ort: OrtDef, size = ORT_GROUND_MASK_SIZE): OrtMaskeLaden {
  if (typeof document === "undefined" || typeof fetch !== "function" || typeof DecompressionStream === "undefined") {
    const { data } = buildOrtGroundMaskData(ort, size);
    return { texture: maskeTextur(data, size), ready: Promise.resolve() };
  }
  const data = new Uint8Array(size * size * 4);
  const texture = maskeTextur(data, size);
  k540Mark("maske-start");
  const ready = (async () => {
    try {
      // K553: unkomprimierte .bin (die Test-App lieferte .gz nicht aus -> 404).
      const res = await fetch(`/v2/orte/${ort.id}.maske.bin`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let ab = await res.arrayBuffer();
      const head = new Uint8Array(ab, 0, Math.min(2, ab.byteLength));
      if (head.length === 2 && head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== "undefined") {
        const stream = new Blob([ab]).stream().pipeThrough(new DecompressionStream("gzip"));
        ab = await new Response(stream).arrayBuffer();
      }
      const raw = new Uint8Array(ab);
      if (raw.length !== data.length) throw new Error(`Groesse ${raw.length} statt ${data.length}`);
      data.set(raw);
      k540Mark("maske-bake-geladen");
    } catch (e) {
      k540Mark("maske-fallback");
      console.warn("[ortField] gebackene Bodenmaske nicht geladen, berechne neu:", e);
      const { data: fallback } = buildOrtGroundMaskData(ort, size);
      data.set(fallback);
    }
    texture.needsUpdate = true;
    k540Mark("maske-ende");
  })();
  return { texture, ready };
}
