/**
 * Prozedurale Mock-Sprite-Texturen für den HD-2D-Spike (K3).
 *
 * 3 Test-Gegner (128×128-Zellen = 128 Texel/m, 4 Lauf-Frames) im 512²-Atlas,
 * Palettenfarben, 1-px-Kontur (×4 hochskaliert), Lichtkante oben-links
 * (Grafik-Bibel v2 §6.1). Echte 8-Richtungs-Sheets kommen später aus der
 * Asset-Schmiede (m11-assets-*, px:512) — hier nur Spiegel-Logik.
 * Final-Gegner: ~1,5–2 m → 192–256 px Sprite bei 128 Texel/m.
 *
 * Dom-„512px Look“ (21:45Z): 512-px-Atlas, Mipmaps + lineares Verkleinern,
 * Vergrößerung bleibt Nearest (magFilter). Gezeichnet wird weiterhin in 32²
 * pro Sprite und nearest ×4 in die Zelle hochskaliert — echte 512-px-Inhalte
 * liefert die Asset-Schmiede, diese Datei liefert die Atlas-/Sampler-Infra.
 */
import * as THREE from "three";
import { PAL } from "../palette";

export const ATLAS_COLS = 4; // Frames
export const ATLAS_ROWS = 4; // 3 Typen + 1 Reserve-Reihe → Atlas exakt 512²
export const CELL = 128; // 128 Texel/m (Dom „512px Look“)
const BASE = 32; // Zeichnung in 32², nearest ×4 in die 128er-Zelle
const UPSCALE = CELL / BASE;

/** Legacy-PNG-freie Canvas-Zeichnung: Pixel direkt setzen (32²-Quellzelle). */
function drawSprite(
  img: ImageData,
  ox: number,
  oy: number,
  frame: number,
  kind: number,
): void {
  const put = (x: number, y: number, c: number) => {
    if (x < 0 || y < 0 || x >= BASE || y >= BASE) return;
    const i = ((oy + y) * (BASE * ATLAS_COLS) + (ox + x)) * 4;
    img.data[i] = (c >> 16) & 0xff;
    img.data[i + 1] = (c >> 8) & 0xff;
    img.data[i + 2] = c & 0xff;
    img.data[i + 3] = 255;
  };

  const bob = [0, 1, 2, 1][frame]; // Lauf-Bob 0-1-2-1
  const leg = frame === 1 ? 1 : frame === 3 ? -1 : 0;

  if (kind === 0) {
    // Moorratte: breiter flacher Körper, Stummelbeine (füllt die Zelle aus)
    const body = PAL[30], dark = PAL[29], light = PAL[31];
    for (let y = 8; y <= 27; y++) {
      for (let x = 4; x <= 28; x++) {
        const edge = y === 8 || y === 27 || x === 4 || x === 28;
        const top = y <= 11;
        let c: number = body;
        if (edge) c = PAL[0];
        else if (top) c = light;
        else if (y >= 23 || x <= 7) c = dark;
        put(x, y - bob, c);
      }
    }
    put(23, 12 - bob, PAL[13]); // Auge
    put(8 + leg, 28 - bob, PAL[0]);
    put(23 - leg, 28 - bob, PAL[0]);
  } else if (kind === 1) {
    // Irrlicht: schwebende Flamme (keine Beine, Bob stärker)
    const core = PAL[22], mid = PAL[19], edge = PAL[17];
    const lift = 3 - bob;
    for (let y = 0; y <= 15; y++) {
      const half = 3 + Math.floor((15 - y) / 4);
      for (let x = 13 - half; x <= 18 + half; x++) {
        const c: number = y > 10 ? core : y > 6 ? mid : edge;
        put(x, y + lift, c);
      }
    }
    put(13, 8 + lift, PAL[0]);
    put(18, 8 + lift, PAL[0]);
  } else {
    // Moorleiche: aufrechter Körper, hangende Arme, schleppende Beine
    const body = PAL[16], dark = PAL[14], light = PAL[18];
    for (let y = 8; y <= 24; y++) {
      for (let x = 11; x <= 20; x++) {
        const edge = y === 8 || x === 11 || x === 20;
        let c: number = body;
        if (edge) c = PAL[0];
        else if (y <= 10) c = light;
        else if (y >= 20) c = dark;
        put(x, y - bob, c);
      }
    }
    for (let x = 12; x <= 19; x++) put(x, 7 - bob, PAL[0]); // Kopf-Kontur
    for (let y = 9; y <= 12; y++) { put(11, y - bob, PAL[0]); put(20, y - bob, PAL[0]); }
    put(14, 10 - bob, PAL[13]); // Glutaugen
    put(17, 10 - bob, PAL[13]);
    put(12 + leg, 25 - bob, PAL[0]);
    put(18 - leg, 25 - bob, PAL[0]);
  }
}

/** Atlas-Textur: 512², Zellen 128×128 (128 Texel/m). Mipmaps + trilinear
 *  beim Verkleinern (Dom 21:45Z), Vergrößerung bleibt Nearest (§6.1). */
export function makeEnemyAtlas(): THREE.Texture {
  const cv = document.createElement("canvas");
  cv.width = CELL * ATLAS_COLS; // 512
  cv.height = CELL * ATLAS_ROWS; // 512
  const ctx = cv.getContext("2d")!;
  // Zeichnung in 32²-Quellzellen, nearest ×4 in die 128er-Zellen blitten
  const src = ctx.createImageData(BASE * ATLAS_COLS, BASE * ATLAS_ROWS);
  for (let kind = 0; kind < 3; kind++) { // 3 Typen; Reihe 4 bleibt Reserve
    for (let frame = 0; frame < ATLAS_COLS; frame++) {
      drawSprite(src, frame * BASE, kind * BASE, frame, kind);
    }
  }
  const dst = ctx.createImageData(cv.width, cv.height);
  const srcW = BASE * ATLAS_COLS;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < srcW; x++) {
      const si = (y * srcW + x) * 4;
      if (src.data[si + 3] === 0) continue;
      const c = (src.data[si] << 16) | (src.data[si + 1] << 8) | src.data[si + 2];
      const bx = x * UPSCALE, by = y * UPSCALE; // 32²-Quellpixel → 4×4-Block
      for (let dy = 0; dy < UPSCALE; dy++) {
        for (let dx = 0; dx < UPSCALE; dx++) {
          const px = bx + dx, py = by + dy;
          const di = (py * cv.width + px) * 4;
          dst.data[di] = (c >> 16) & 0xff;
          dst.data[di + 1] = (c >> 8) & 0xff;
          dst.data[di + 2] = c & 0xff;
          dst.data[di + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; // Zeile 0 im Shader = oberste Canvas-Zeile (Typ 0)
  tex.magFilter = THREE.NearestFilter; // Vergrößerung pixelig (Dom 21:45Z)
  tex.minFilter = THREE.LinearMipmapLinearFilter; // trilinear beim Verkleinern
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Weiche Kontakt-Ellipse (Bodenschatten der Billboards, §6.3). */
export function makeShadowTexture(): THREE.Texture {
  const s = 32;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(0.6, "rgba(0,0,0,0.3)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.LinearFilter; // Schatten darf weich sein
  tex.minFilter = THREE.LinearFilter;
  return tex;
}
