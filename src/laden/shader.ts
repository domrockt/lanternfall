/**
 * STRUKTUR K355 Schritt 4: Shader-Arten des Startpakets zusammenlegen.
 * Gleiche Programmart (Typ, Cache-Key, Textur-/Instanz-Flags, Shader-Quelle)
 * wird nur einmal uebersetzt; der Schluessel ist bewusst groesser als der
 * three-CacheKey (lieber eine Art mehr als eine falsche Zusammenlegung).
 */
import type * as THREE from "three";

export function shaderSchluessel(material: THREE.Material, objekt: THREE.Object3D): string {
  const m = material as unknown as Record<string, unknown>;
  const o = objekt as unknown as { isInstancedMesh?: boolean; instanceColor?: unknown; isSprite?: boolean; isPoints?: boolean; isLine?: boolean };
  const art = o.isInstancedMesh ? `inst${o.instanceColor ? "c" : ""}` : o.isSprite ? "sprite" : o.isPoints ? "points" : o.isLine ? "line" : "mesh";
  const flags = [
    material.type,
    typeof material.customProgramCacheKey === "function" ? material.customProgramCacheKey() : "",
    String(m.onBeforeCompile ?? ""),
    art,
    m.map ? 1 : 0, m.normalMap ? 1 : 0, m.emissiveMap ? 1 : 0, m.roughnessMap ? 1 : 0,
    m.metalnessMap ? 1 : 0, m.aoMap ? 1 : 0, m.alphaMap ? 1 : 0, m.envMap ? 1 : 0,
    m.vertexColors ? 1 : 0, m.transparent ? 1 : 0, m.side ?? 0, (Number(m.alphaTest) || 0) > 0 ? 1 : 0,
    m.depthWrite === false ? 0 : 1, m.depthTest === false ? 0 : 1, m.wireframe ? 1 : 0,
    m.flatShading ? 1 : 0, m.fog === false ? 0 : 1, m.skinning ? 1 : 0, m.morphTargets ? 1 : 0,
    m.blending ?? 0, m.premultipliedAlpha ? 1 : 0, m.toneMapped === false ? 0 : 1,
    m.vertexShader ? String(m.vertexShader) : "",
    m.fragmentShader ? String(m.fragmentShader) : "",
    m.defines ? JSON.stringify(m.defines) : "",
  ];
  return flags.join("|");
}

export interface ShaderKandidat {
  material: THREE.Material;
  name: string;
  objekt: THREE.Object3D;
}

/** Sichtbarkeitskette: ein Objekt unter einem versteckten Elternteil wird nicht gezeichnet. */
export function istSichtbar(objekt: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = objekt; p; p = p.parent) if (p.visible === false) return false;
  return true;
}

/** Leere Instanced-/Points-Objekte zeichnen nichts und brauchen keinen Shader. */
export function istLeer(objekt: THREE.Object3D): boolean {
  const o = objekt as unknown as {
    isInstancedMesh?: boolean; count?: number;
    isPoints?: boolean; geometry?: { attributes?: { position?: { count?: number } }; drawRange?: { count: number } };
  };
  if (o.isInstancedMesh && (o.count ?? 0) === 0) return true;
  if (o.isPoints && (o.geometry?.attributes?.position?.count ?? 0) === 0) return true;
  return false;
}
