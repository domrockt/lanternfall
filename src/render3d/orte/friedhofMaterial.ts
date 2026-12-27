/**
 * K340 (2. Stand): einheitliche dunkle Stein-/Erdfarben fuer den festen
 * Friedhof (Bildurteil: Steine dunkelgrau, Albedo 0,16-0,24, Saettigung <0,12;
 * PC und Tablet gleich; Erdhuegel in Bodenfarbe statt dunkelrot).
 *
 * Die GLB-Albedokarten werden beim Laden auf Graustufen mit festem Mittelwert
 * gezogen (Canvas, nur im Browser; Node-Tests pruefen die reine Pixelhilfe).
 */
import * as THREE from "three";

export const STONE_ALBEDO_MEAN = 0.23;
export const EARTH_ALBEDO_MEAN = 0.20;
export const STONE_MAX_SAT = 0.12;
/** K357: lose Steinbrocken (Geroell/Kiesel) dunkler als Grabsteine. */
export const LOOSE_ROCK_ALBEDO_MEAN = 0.15;

const STONE_RE = /^(grab-|grabstein|eisenkreuz$|kreuz-klein|kapelle|gruft|mausoleum|denkmal|sensenmann|weinender|kopflose|kniende|sarkophag|beinhaus|wasserspeier|ruinen-|mauerrest|bruchstein|geroell-|stein-|kiesel(-|$)|kindergrab)/;

/** K357: lose Brocken (Geroell/Kiesel) noch dunkler und glanzfrei. */
export function isLooseRockModel(name: string): boolean {
  return /^(geroell-|stein-(gross|mittel)|kiesel(-|$))/.test(name);
}

/** Gehoert dieses Modell zu den Steinteilen (gleicher dunkler Grauton)? */
export function isStoneModel(name: string): boolean {
  if (name === "grabglocke" || name.startsWith("grab-aufgebrochen")) return false;
  return STONE_RE.test(name);
}

/**
 * Reine Pixelhilfe: zieht eine RGBA-Albedokarte auf Graustufen mit
 * Zielmittelwert (optional mit Erdtint). Gibt Mittelwert und Saettigung zurueck.
 */
export function normalizeAlbedoPixels(
  data: Uint8ClampedArray,
  targetMean: number,
  tint: [number, number, number] = [1, 1, 1],
): { mean: number; saturation: number } {
  const n = Math.floor(data.length / 4);
  if (n <= 0) return { mean: 0, saturation: 0 };
  let sumL = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    sumL += (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255;
  }
  const meanL = sumL / n;
  const scale = meanL > 1e-5 ? targetMean / meanL : 1;
  let sumL2 = 0;
  let sumS = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const l = ((0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255) * scale;
    const r = Math.min(1, Math.max(0, l * tint[0]));
    const g = Math.min(1, Math.max(0, l * tint[1]));
    const b = Math.min(1, Math.max(0, l * tint[2]));
    data[o] = Math.round(r * 255);
    data[o + 1] = Math.round(g * 255);
    data[o + 2] = Math.round(b * 255);
    data[o + 3] = 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sumS += mx > 1e-6 ? (mx - mn) / mx : 0;
    sumL2 += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return { mean: sumL2 / n, saturation: sumS / n };
}

/** Normalisiert eine Textur im Browser (Canvas, max. 1024 px) neu. */
export function normalizeTexture(
  tex: THREE.Texture | null | undefined,
  targetMean: number,
  tint?: [number, number, number],
): THREE.Texture | null | undefined {
  if (!tex || typeof document === "undefined") return tex;
  const img = tex.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
  if (!img || !img.width || !img.height) return tex;
  try {
    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return tex;
    ctx.drawImage(img, 0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h);
    normalizeAlbedoPixels(id.data, targetMean, tint);
    ctx.putImageData(id, 0, 0);
    const out = new THREE.CanvasTexture(c);
    out.flipY = tex.flipY;
    out.wrapS = tex.wrapS;
    out.wrapT = tex.wrapT;
    out.magFilter = tex.magFilter;
    out.minFilter = tex.minFilter;
    out.colorSpace = THREE.SRGBColorSpace;
    out.anisotropy = tex.anisotropy;
    out.needsUpdate = true;
    return out;
  } catch {
    return tex;
  }
}

/** Steinmaterial: dunkelgrau, matt, PC/Tablet gleiche Albedo. */
export function applyStoneLook(mat: THREE.MeshStandardMaterial, looseRock = false): void {
  // K357: lose Brocken (hellblaue Geroellsteine) auf denselben dunklen
  // Grauton wie die Grabsteine, kein Glanz, keine Blaufaerbung.
  const mean = looseRock ? LOOSE_ROCK_ALBEDO_MEAN : STONE_ALBEDO_MEAN;
  mat.map = (normalizeTexture(mat.map, mean) as THREE.Texture | null) ?? mat.map;
  mat.emissiveMap = null;
  mat.emissive.setHex(0x000000);
  mat.emissiveIntensity = 0;
  if (mat.map) mat.color.setHex(0xffffff);
  else mat.color.setHex(0x333333);
  mat.roughness = looseRock ? 0.97 : Math.max(mat.roughness ?? 1, 0.9);
  mat.metalness = 0;
  mat.envMapIntensity = looseRock ? 0.08 : 0.3;
}

/** Erdhuegel: gewoelbte Erde in gedeckter Bodenfarbe (kein Dunkelrot). */
export function applyEarthLook(mat: THREE.MeshStandardMaterial): void {
  mat.map = (normalizeTexture(mat.map, EARTH_ALBEDO_MEAN, [1.0, 0.86, 0.70]) as THREE.Texture | null) ?? mat.map;
  if (mat.map) mat.color.setHex(0xffffff);
  else mat.color.setHex(0x6b5b48);
  mat.roughness = Math.max(mat.roughness ?? 1, 0.94);
  mat.metalness = 0;
  mat.envMapIntensity = 0.22;
}
