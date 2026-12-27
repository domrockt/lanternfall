/**
 * K120: Leichtes Tablet-Material fuer Requisiten/Props (kein PMREM-IBL auf
 * Adreno). Lambert (diffus) statt PBR-GGX spart auf ~100k Prop-Tris mehrere
 * Millisekunden; Karte, Normale, Emissive, Farbe und Nebel bleiben erhalten.
 */
import * as THREE from "three";

export function toTabletLambert(src: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    color: src.color.clone(),
    map: src.map ?? null,
    emissive: src.emissive.clone(),
    emissiveMap: src.emissiveMap ?? null,
    emissiveIntensity: src.emissiveIntensity,
    normalMap: src.normalMap ?? null,
    normalScale: src.normalScale ? src.normalScale.clone() : new THREE.Vector2(1, 1),
    side: src.side,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    alphaToCoverage: src.alphaToCoverage || (src.alphaTest ?? 0) > 0,
    depthWrite: src.depthWrite,
    depthTest: src.depthTest,
    vertexColors: src.vertexColors,
    fog: src.fog,
  });
  m.name = src.name ? `${src.name}-tablet` : "tablet-lambert";
  m.normalMapType = src.normalMapType;
  return m;
}
