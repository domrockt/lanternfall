/**
 * Lader fuer den fest gebackenen Friedhof (public/v2/orte/friedhof.bin +
 * friedhof-atlas.jpg). Liest die Datei EINMAL, legt alle Puffer als Sicht
 * auf den ArrayBuffer an (keine Umrechnung, keine Kopie), erzeugt je
 * 12x12-m-Kachel ein Mesh mit naher und ferner Stufe (<= 1/4 Dreiecke).
 *
 * Eckpunkte: Position uint16 (Weltmeter), Normale int8, UV uint16,
 * Teilenummer uint16 (Abblenden ueber kleine Datentextur), Verdeckung und
 * Kontaktschatten uint8, Farbe uint8.
 */
import * as THREE from "three";
import { loadAstcKtx2 } from "../ktx2";

export const FEST_MAGIC = "LFFEST01";
export const FEST_MAX_DRAW_CALLS = 25;
export const FEST_MAX_TRIANGLES = 450000; // K433/K421: 0,45 Mio Dreiecke im Bild erlaubt
export const FEST_MAX_BYTES = 12 * 1024 * 1024;
export const FEST_FAR_M = 10;

export interface FestPart {
  min: [number, number, number];
  max: [number, number, number];
  fade: boolean;
  group: number;
}

export interface FestTileRecord {
  tx: number;
  tz: number;
  near: { offset: number; vertices: number; indices: number };
  far: { offset: number; vertices: number; indices: number };
  indexType: number;
}

export interface FestParsed {
  version: number;
  checksum: string;
  fingerprint: string;
  partCount: number;
  meshCount: number;
  atlasWidth: number;
  atlasHeight: number;
  posScale: [number, number, number];
  posOffset: [number, number, number];
  materialCount: number;
  parts: FestPart[];
  tiles: FestTileRecord[];
  dataOffset: number;
  nearTris: number;
  farTris: number;
}

function align4(n: number): number { return (n + 3) & ~3; }

export function parseFestHeader(buffer: ArrayBuffer): FestParsed {
  const dv = new DataView(buffer);
  const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, 8));
  if (magic !== FEST_MAGIC) throw new Error(`ortFest: falsche Kennung ${magic}`);
  let off = 8;
  const version = dv.getUint32(off, true); off += 4;
  const hashBytes = new Uint8Array(buffer, off, 32);
  let checksum = "";
  for (let i = 0; i < 32; i++) checksum += hashBytes[i].toString(16).padStart(2, "0");
  off += 32;
  let fingerprint = "";
  if (version >= 2) {
    const fpBytes = new Uint8Array(buffer, off, 32);
    for (let i = 0; i < 32; i++) fingerprint += fpBytes[i].toString(16).padStart(2, "0");
    off += 32;
  }
  const partCount = dv.getUint32(off, true); off += 4;
  const meshCount = dv.getUint32(off, true); off += 4;
  const atlasWidth = dv.getUint32(off, true); off += 4;
  const atlasHeight = dv.getUint32(off, true); off += 4;
  const posScale: [number, number, number] = [dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true)];
  off += 12;
  const posOffset: [number, number, number] = [dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true)];
  off += 12;
  const materialCount = dv.getUint32(off, true); off += 4;
  const parts: FestPart[] = [];
  for (let i = 0; i < partCount; i++) {
    const min: [number, number, number] = [dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true)];
    const max: [number, number, number] = [dv.getFloat32(off + 12, true), dv.getFloat32(off + 16, true), dv.getFloat32(off + 20, true)];
    const fade = dv.getUint8(off + 24) !== 0;
    const group = dv.getUint16(off + 25, true);
    off += 28;
    parts.push({ min, max, fade, group });
  }
  const tiles: FestTileRecord[] = [];
  let nearTris = 0, farTris = 0;
  for (let i = 0; i < meshCount; i++) {
    const tx = dv.getInt16(off, true); const tz = dv.getInt16(off + 2, true);
    const nearOffset = dv.getUint32(off + 4, true);
    const nearV = dv.getUint32(off + 8, true);
    const nearI = dv.getUint32(off + 12, true);
    const farOffset = dv.getUint32(off + 16, true);
    const farV = dv.getUint32(off + 20, true);
    const farI = dv.getUint32(off + 24, true);
    const indexType = dv.getUint8(off + 28);
    off += 32;
    tiles.push({
      tx, tz,
      near: { offset: nearOffset, vertices: nearV, indices: nearI },
      far: { offset: farOffset, vertices: farV, indices: farI },
      indexType,
    });
    nearTris += nearI / 3;
    farTris += farI / 3;
  }
  return {
    version, checksum, fingerprint, partCount, meshCount, atlasWidth, atlasHeight, posScale, posOffset,
    materialCount, parts, tiles, dataOffset: off, nearTris, farTris,
  };
}

function lodLayout(offset: number, v: number, ic: number, indexType: number): {
  pos: number; nor: number; uv: number; part: number; occ: number; contact: number; tint: number; idx: number;
} {
  let o = offset;
  const pos = o; o += align4(v * 3 * 2);
  const nor = o; o += align4(v * 3);
  const uv = o; o += align4(v * 2 * 2);
  const part = o; o += align4(v * 2);
  const occ = o; o += align4(v);
  const contact = o; o += align4(v);
  const tint = o; o += align4(v * 3);
  const idx = o; o += ic * (indexType === 2 ? 2 : 4);
  return { pos, nor, uv, part, occ, contact, tint, idx };
}

function makeLodGeometry(
  buffer: ArrayBuffer, offset: number, v: number, ic: number, indexType: number,
  posScale: [number, number, number], posOffset: [number, number, number],
): THREE.BufferGeometry {
  const L = lodLayout(offset, v, ic, indexType);
  const posArr = new Uint16Array(buffer, L.pos, v * 3);
  const norArr = new Int8Array(buffer, L.nor, v * 3);
  const uvArr = new Uint16Array(buffer, L.uv, v * 2);
  const partArr = new Uint16Array(buffer, L.part, v);
  const occArr = new Uint8Array(buffer, L.occ, v);
  const contactArr = new Uint8Array(buffer, L.contact, v);
  const tintArr = new Uint8Array(buffer, L.tint, v * 3);
  const idxArr = indexType === 2 ? new Uint16Array(buffer, L.idx, ic) : new Uint32Array(buffer, L.idx, ic);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(posArr, 3, false));
  g.setAttribute("normal", new THREE.BufferAttribute(norArr, 3, true));
  g.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2, true));
  g.setAttribute("aPart", new THREE.BufferAttribute(partArr, 1, false));
  g.setAttribute("aOcc", new THREE.BufferAttribute(occArr, 1, true));
  g.setAttribute("aContact", new THREE.BufferAttribute(contactArr, 1, true));
  g.setAttribute("color", new THREE.BufferAttribute(tintArr, 3, true));
  g.setIndex(new THREE.BufferAttribute(idxArr, 1));
  // Bounding-Box aus den quantisierten Werten (keine Kopie der Puffer)
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < v; i++) {
    const x = posArr[i * 3] * posScale[0] + posOffset[0];
    const y = posArr[i * 3 + 1] * posScale[1] + posOffset[1];
    const z = posArr[i * 3 + 2] * posScale[2] + posOffset[2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const box = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
  g.boundingBox = box;
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

// K433: feste Mauer-Atlaszelle (col 7, row 7) im 8x9-Atlas 4096x4608.
const MAUER_CELL = { col: 7, row: 7, cell: 512, pad: 8, content: 496, cols: 8, rows: 9 };

function makeFestMaterial(
  atlas: THREE.Texture | null, tablet: boolean,
  posScale: [number, number, number], posOffset: [number, number, number],
  fadeTex: THREE.DataTexture, fadeWidth: number,
  normalAtlas: THREE.Texture | null, roughAtlas: THREE.Texture | null,
  fgUniforms: { uFgCam: { value: THREE.Vector3 }; uFgHero: { value: THREE.Vector3 }; uFgOn: { value: number } },
  mauer = false,
  wallFirstPart = 0,
  wallRanges: [number, number][] = [],
): THREE.Material {
  const common = {
    map: atlas,
    vertexColors: true,
    alphaHash: true,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    fog: true,
  };
  const mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial = tablet
    ? new THREE.MeshLambertMaterial({
        ...common,
        // K497: Mauer bekommt auch im Tablet-Profil die Normalkarte
        // (Steinkanten fangen das Laternenlicht); uebrige Kacheln bleiben ohne.
        ...(mauer ? { normalMap: normalAtlas, normalScale: new THREE.Vector2(1, -1) } : {}),
      })
    : new THREE.MeshStandardMaterial({
        ...common,
        normalMap: normalAtlas,
        normalScale: new THREE.Vector2(1, -1),
        roughnessMap: roughAtlas,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.7,
      });
  mat.name = tablet ? "ort-fest-lambert" : "ort-fest-standard";
  const uPosScale = new THREE.Vector3(...posScale);
  const uPosOffset = new THREE.Vector3(...posOffset);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPosScale = { value: uPosScale };
    shader.uniforms.uPosOffset = { value: uPosOffset };
    shader.uniforms.uFadeTex = { value: fadeTex };
    shader.uniforms.uFadeWidth = { value: fadeWidth };
    shader.uniforms.uFgCam = fgUniforms.uFgCam;
    shader.uniforms.uFgHero = fgUniforms.uFgHero;
    shader.uniforms.uFgOn = fgUniforms.uFgOn;
    if (mauer) {
      shader.uniforms.uWallFirstPart = { value: wallFirstPart };
      const wr = new Array(32).fill(null).map((_, i) => new THREE.Vector2(...(wallRanges[i] ?? [0, 3.2])));
      shader.uniforms.uWallRange = { value: wr };
      // K497: Tablet-Mauer kalibriert (Fill 0xa8c4e0 zu stark, IBL fehlt);
      // PC bleibt unveraendert. Werte am Spielbild 1:00 abgeglichen.
      // K497: Tablet-Mauer bekommt dasselbe Licht wie der PC: Ambient 1:1,
      // blauer Fill (Directional 0) und Mond (Directional 1) gedrosselt,
      // fehlendes PMREM-IBL als analytisches Nacht-Hemisphaerenlicht.
      shader.uniforms.uWallFillK = { value: 0.25 };
      shader.uniforms.uWallMoonK = { value: 0.25 };
      shader.uniforms.uWallPointK = { value: 1.40 };
      shader.uniforms.uWallIndK = { value: 1.00 };
      shader.uniforms.uWallWeather = { value: 1.0 };
      shader.uniforms.uWallIblK = { value: 0.30 };
      shader.uniforms.uWallIblColor = { value: new THREE.Vector3(0.42, 0.36, 0.48) };
      (mat.userData as any).lfWallShader = shader;
    }
    const uWallU0 = (MAUER_CELL.col * MAUER_CELL.cell + MAUER_CELL.pad) / (MAUER_CELL.cell * MAUER_CELL.cols);
    const uWallUScale = MAUER_CELL.content / (MAUER_CELL.cell * MAUER_CELL.cols);
    const uWallV0 = (MAUER_CELL.row * MAUER_CELL.cell + MAUER_CELL.pad) / (MAUER_CELL.cell * MAUER_CELL.rows);
    const uWallVScale = MAUER_CELL.content / (MAUER_CELL.cell * MAUER_CELL.rows);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
uniform vec3 uPosScale;
uniform vec3 uPosOffset;
attribute float aPart;
attribute float aOcc;
attribute float aContact;
varying float vPart;
varying float vEnv;
varying vec3 vFgWorld;${mauer ? `
uniform float uWallFirstPart;
uniform vec2 uWallRange[32];
varying float vWallContact;
varying float vWallTop;
varying float vWallBottom;
varying float vWallNY;
varying float vWallS;
const float LF_WALL_U0 = ${uWallU0.toFixed(9)};
const float LF_WALL_US = ${uWallUScale.toFixed(9)};
const float LF_WALL_V0 = ${uWallV0.toFixed(9)};
const float LF_WALL_VS = ${uWallVScale.toFixed(9)};` : ""}`)
      .replace("#include <begin_vertex>", `vec3 transformed = position * uPosScale + uPosOffset;
vFgWorld = transformed;
vPart = aPart;
vEnv = aOcc;${mauer ? `
int lfWi = int(aPart - uWallFirstPart + 0.5);
vec2 lfWr = (lfWi >= 0 && lfWi < 32) ? uWallRange[lfWi] : vec2(0.0, 3.2);
vWallBottom = lfWr.x;
vWallTop = lfWr.y;
vWallContact = aContact;
vWallNY = normal.y;
vWallS = (abs(normal.x) > abs(normal.z)) ? transformed.z : transformed.x;` : ""}`);
    if (mauer) {
      // K441: UV erst im Fragment wickeln. fract() im Vertex-Shader machte aus
      // uv=1.0 eine 0.0 und zog die ganze Atlaszelle als hellen Streifen ueber
      // die letzte Dreiecksspalte; zugleich hatte wrap_uv_split die Naht-
      // Dreiecke beschnitten (Spalte bis 12 cm, Licht scheint durch).
      const wrapChunk = (name: string, key: string) =>
        (THREE as any).ShaderChunk[name].replaceAll(key, `lfMauerUv(${key})`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <map_fragment>", wrapChunk("map_fragment", "vMapUv"))
        .replace("#include <normal_fragment_maps>", wrapChunk("normal_fragment_maps", "vNormalMapUv"))
        .replace("#include <roughnessmap_fragment>", wrapChunk("roughnessmap_fragment", "vRoughnessMapUv"));
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
${mauer ? `const float LF_WALL_U0 = ${uWallU0.toFixed(9)};
const float LF_WALL_US = ${uWallUScale.toFixed(9)};
const float LF_WALL_V0 = ${uWallV0.toFixed(9)};
const float LF_WALL_VS = ${uWallVScale.toFixed(9)};
vec2 lfMauerUv(vec2 u) {
  return vec2(LF_WALL_U0 + fract(u.x) * LF_WALL_US, LF_WALL_V0 + fract(u.y) * LF_WALL_VS);
}
uniform float uWallFillK;
uniform float uWallMoonK;
uniform float uWallPointK;
uniform float uWallIndK;
uniform float uWallIblK;
uniform vec3 uWallIblColor;
uniform float uWallWeather;
varying float vWallContact;
varying float vWallTop;
varying float vWallBottom;
varying float vWallNY;
varying float vWallS;
float lfWallHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float lfWallNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = lfWallHash(i);
  float b = lfWallHash(i + vec2(1.0, 0.0));
  float c = lfWallHash(i + vec2(0.0, 1.0));
  float d = lfWallHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float lfWallFbm(vec2 p) {
  return 0.55 * lfWallNoise(p) + 0.30 * lfWallNoise(p * 2.07 + 13.1) + 0.15 * lfWallNoise(p * 4.13 + 7.7);
}` : ""}
uniform sampler2D uFadeTex;
uniform float uFadeWidth;
uniform vec3 uFgCam;
uniform vec3 uFgHero;
uniform float uFgOn;
varying float vPart;
varying float vEnv;
varying vec3 vFgWorld;
float lfFgFade(vec3 w) {
  if (uFgOn < 0.5) return 1.0;
  vec3 ab = uFgHero - uFgCam;
  float len2 = max(dot(ab, ab), 1e-6);
  float t = dot(w - uFgCam, ab) / len2;
  if (t <= 0.0 || t >= 0.98) return 1.0;
  vec3 p = uFgCam + ab * t;
  float d = distance(w, p);
  return smoothstep(0.75, 2.0, d);
}`)
      .replace("#include <lights_fragment_begin>", (() => {
        if (!(mauer && tablet)) return "#include <lights_fragment_begin>";
        // K497: Tablet-Mauer: der zusaetzliche blaue Fill-Licht (Directional
        // Index 0) wird im Wandmaterial gedrosselt, Punkt/Spot leicht
        // angehoben, damit die Wand wie auf dem PC im Laternenlicht steht.
        let c = (THREE as any).ShaderChunk.lights_fragment_begin as string;
        c = c.replace("getDirectionalLightInfo( directionalLight, directLight );",
          "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= ( UNROLLED_LOOP_INDEX == 0 ) ? uWallFillK : uWallMoonK;");
        c = c.replace("getPointLightInfo( pointLight, geometryPosition, directLight );",
          "getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= uWallPointK;");
        c = c.replace("getSpotLightInfo( spotLight, geometryPosition, directLight );",
          "getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.color *= uWallPointK;");
        return c;
      })())
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
reflectedLight.indirectDiffuse *= vEnv;
reflectedLight.indirectSpecular *= vEnv;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>${mauer && tablet ? `
reflectedLight.indirectDiffuse *= uWallIndK;
reflectedLight.indirectSpecular *= uWallIndK;
// K497: Ersatz fuer das fehlende PMREM-IBL des Tablets auf der Mauer
// (warmer Nacht-Horizont wie auf dem PC), damit PC/Tablet dieselbe Wandfarbe haben.
reflectedLight.indirectDiffuse += diffuseColor.rgb * uWallIblColor * uWallIblK;` : ""}`)
      .replace("#include <color_fragment>", mauer ? `#include <color_fragment>
if (uWallWeather > 0.5) {
  float lfFaceV = 1.0 - smoothstep(0.35, 0.8, abs(vWallNY));
  float lfS = vWallS;
  float lfY = vFgWorld.y;
  float lfTopDist = max(0.0, vWallTop - lfY);
  // Fuss feucht und dunkler (0-40 cm ueber Grund, aus aContact).
  float lfFoot = (1.0 - smoothstep(0.50, 0.86, vWallContact)) * lfFaceV;
  lfFoot *= 0.72 + 0.28 * lfWallNoise(vec2(lfS * 1.4, lfY * 2.2));
  // Senkrechte Laufspuren unter jeder 4.-8. Deckplatte, max 24 % dunkler.
  float lfCellW = 3.1;
  float lfCi = floor(lfS / lfCellW);
  float lfPres = step(0.22, lfWallHash(vec2(lfCi, 17.0)));
  float lfCenter = (lfCi + 0.25 + 0.5 * lfWallHash(vec2(lfCi, 31.0))) * lfCellW;
  float lfWidth = 0.07 + 0.09 * lfWallHash(vec2(lfCi, 47.0));
  float lfShape = 1.0 - smoothstep(lfWidth * 0.55, lfWidth * 1.8, abs(lfS - lfCenter));
  float lfLen = 0.8 + 1.5 * lfWallHash(vec2(lfCi, 59.0));
  float lfDown = 1.0 - smoothstep(lfLen * 0.25, lfLen, lfTopDist);
  float lfWob = lfWallNoise(vec2(lfS * 7.0, lfY * 1.1 + lfCi * 2.3));
  float lfStreak = lfPres * lfShape * lfDown * (0.55 + 0.45 * lfWob) * lfFaceV;
  float lfDark = min(0.28, max(lfFoot * 0.24, lfStreak * 0.23));
  diffuseColor.rgb *= (1.0 - lfDark);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.92, 0.90, 0.86), lfFoot * 0.55);
  // Moos an der Oberkante (auch Decksteine), fleckig.
  float lfMossTop = (1.0 - smoothstep(0.03, 0.42, lfTopDist))
    * (0.35 + 0.65 * lfWallNoise(vec2(lfS * 1.6, 5.3)))
    * (0.35 + 0.65 * lfWallFbm(vec2(lfS * 0.7, lfY * 0.9)));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.83, 0.55), clamp(lfMossTop, 0.0, 1.0) * 0.62);
  // Moos in einzelnen Fugen (Textur-Fugenmoos, in Weltkoordinaten maskiert).
  float lfMapMoss = smoothstep(0.03, 0.12, sampledDiffuseColor.g - sampledDiffuseColor.r) * lfFaceV;
  lfMapMoss *= smoothstep(0.32, 0.62, lfWallFbm(vec2(lfS * 0.42, lfY * 0.42)));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 1.04, 0.90), lfMapMoss);
}
#include <color_fragment>` : "#include <color_fragment>")
      .replace("#include <alphahash_fragment>", `
vec4 fgSample = texture2D(uFadeTex, vec2((vPart + 0.5) / uFadeWidth, 0.5));
float fgFade = fgSample.r;
float fgWhole = fgSample.g;
// K329: hohe Mauerstuecke duerfen nie als ganzes Rechteck verschwinden;
// nur niedrige Reihen (fgWhole) blenden ganz aus, sonst wirkt der weiche
// Sichtkorridor (fgFade 0 -> Korridor, fgFade 1 -> voll sichtbar).
float fgCorridor = lfFgFade(vFgWorld);
float fgAlpha = fgWhole > 0.5 ? fgFade : mix(fgCorridor, 1.0, fgFade);
diffuseColor.rgb *= 0.88;
diffuseColor.a *= fgAlpha;
#include <alphahash_fragment>`)
      ;
  };
  mat.customProgramCacheKey = () => mauer ? (tablet ? "lf-ort-fest-v2-mauer-t" : "lf-ort-fest-v2-mauer") : "lf-ort-fest-v2";
  return mat;
}

export interface OrtFestOptions {
  tablet: boolean;
  binUrl?: string;
  atlasUrl?: string;
  normalUrl?: string;
  roughUrl?: string;
  /** Fuer Tests: fertige Puffer statt fetch. */
  buffer?: ArrayBuffer;
  atlas?: THREE.Texture | null;
  normalAtlas?: THREE.Texture | null;
  roughAtlas?: THREE.Texture | null;
}

export interface OrtFestStats {
  parts: number;
  tiles: number;
  nearTris: number;
  farTris: number;
  loadMs: number;
  bytes: number;
  atlasBytes: number;
}

export class OrtFest {
  readonly group = new THREE.Group();
  readonly stats: OrtFestStats;
  readonly parts: FestPart[];
  private readonly tiles: { group: THREE.Group; mesh: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; box: THREE.Box3; cx: number; cy: number; cz: number; farNow: boolean }[] = [];
  private readonly fadeData: Uint8Array;
  private readonly fadeWidth: number;
  private readonly fadeTex: THREE.DataTexture;
  private readonly fadeCurrent: Float32Array;
  private readonly fadeTarget: Float32Array;
  private readonly fadeParts: number[] = [];
  private readonly lowGroups: { parts: number[]; box: THREE.Box3 }[] = [];
  private readonly fgUniforms = {
    uFgCam: { value: new THREE.Vector3() },
    uFgHero: { value: new THREE.Vector3() },
    uFgOn: { value: 0 },
  };
  private fadeClock = 1;
  private readonly corner = new THREE.Vector3();
  private readonly heroFoot = new THREE.Vector3();
  private readonly heroHead = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly box = new THREE.Box3();
  private readonly sb = { x0: 0, x1: 0, y0: 0, y1: 0, ok: false };
  private readonly tmpProj = new THREE.Vector3();
  private cameraRef: THREE.Camera | null = null;

  constructor(buffer: ArrayBuffer, atlas: THREE.Texture | null, opts: { tablet: boolean; loadMs?: number; atlasBytes?: number; normalAtlas?: THREE.Texture | null; roughAtlas?: THREE.Texture | null }) {
    const h = parseFestHeader(buffer);
    this.parts = h.parts;
    let fw = 64;
    while (fw < Math.max(64, h.partCount)) fw *= 2;
    this.fadeWidth = fw;
    this.fadeData = new Uint8Array(fw * 4);
    for (let i = 0; i < fw; i++) {
      // K329: R = Teil-Fade, G = 1 nur fuer niedrige Reihen (lowGroups, ganz aus)
      this.fadeData[i * 4] = 255; this.fadeData[i * 4 + 1] = 0;
      this.fadeData[i * 4 + 2] = 255; this.fadeData[i * 4 + 3] = 255;
    }
    this.fadeTex = new THREE.DataTexture(this.fadeData, fw, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.fadeTex.magFilter = THREE.NearestFilter;
    this.fadeTex.minFilter = THREE.NearestFilter;
    this.fadeTex.generateMipmaps = false;
    this.fadeTex.wrapS = THREE.ClampToEdgeWrapping;
    this.fadeTex.wrapT = THREE.ClampToEdgeWrapping;
    this.fadeTex.flipY = false;
    this.fadeTex.needsUpdate = true;
    this.fadeCurrent = new Float32Array(h.partCount).fill(1);
    this.fadeTarget = new Float32Array(h.partCount).fill(1);
    for (let i = 0; i < h.partCount; i++) if (h.parts[i].fade) this.fadeParts.push(i);
    // K293/K329 lowGroups: niedrige Teile (<0,7 m) je 12-m-Kachel gruppieren;
    // mind. 3 Teile und Ausdehnung >6 m blenden als Reihe gemeinsam aus.
    {
      const groups = new Map<number, number[]>();
      for (let i = 0; i < h.partCount; i++) {
        const p = h.parts[i];
        if (!p.group) continue;
        const arr = groups.get(p.group);
        if (arr) arr.push(i); else groups.set(p.group, [i]);
      }
      for (const parts of groups.values()) {
        if (parts.length < 3) continue;
        const box = new THREE.Box3();
        for (const pi of parts) {
          const p = h.parts[pi];
          box.union(new THREE.Box3(new THREE.Vector3(...p.min), new THREE.Vector3(...p.max)));
        }
        const size = box.getSize(new THREE.Vector3());
        if (Math.max(size.x, size.z) > 6) {
          this.lowGroups.push({ parts, box });
          // K329: niedrige Reihe blendet als Ganzes aus (K293), hohe Teile
          // nutzen den weichen Sichtkorridor.
          for (const pi of parts) this.fadeData[pi * 4 + 1] = 255;
        }
      }
    }
    this.fadeTex.needsUpdate = true;
    // K497: Mauer-Teilbereiche (Grund- und Kronenhoehe) fuer Welt-Verwitterung.
    const wallPartSet = new Set<number>();
    for (const rec of h.tiles) {
      if (rec.tx < 90) continue;
      const L = lodLayout(rec.near.offset, rec.near.vertices, rec.near.indices, rec.indexType);
      const pa = new Uint16Array(buffer, L.part, rec.near.vertices);
      for (let i = 0; i < pa.length; i++) wallPartSet.add(pa[i]);
    }
    const wallPartIds = [...wallPartSet].sort((a, b) => a - b);
    const wallFirstPart = wallPartIds.length ? wallPartIds[0] : 0;
    const wallRanges: [number, number][] = [];
    for (const id of wallPartIds) {
      const idx = id - wallFirstPart;
      if (idx < 0 || idx >= 32) continue;
      const pb = h.parts[id];
      wallRanges[idx] = pb ? [pb.min[1], pb.max[1]] : [0, 3.2];
    }
    const mat = makeFestMaterial(atlas, opts.tablet, h.posScale, h.posOffset, this.fadeTex, fw,
      opts.normalAtlas ?? null, opts.roughAtlas ?? null, this.fgUniforms);
    const wallMat = makeFestMaterial(atlas, opts.tablet, h.posScale, h.posOffset, this.fadeTex, fw,
      opts.normalAtlas ?? null, opts.roughAtlas ?? null, this.fgUniforms, true, wallFirstPart, wallRanges);
    for (const rec of h.tiles) {
      const near = makeLodGeometry(buffer, rec.near.offset, rec.near.vertices, rec.near.indices, rec.indexType, h.posScale, h.posOffset);
      const far = makeLodGeometry(buffer, rec.far.offset, rec.far.vertices, rec.far.indices, rec.indexType, h.posScale, h.posOffset);
      const isMauer = rec.tx >= 90; // K433: 2 eigene Mauer-Meshes (Koerper, Decksteine)
      const mesh = new THREE.Mesh(near, isMauer ? wallMat : mat);
      mesh.name = isMauer ? "ort-fest-mauer" : "ort-fest-tile";
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldAutoUpdate = false;
      mesh.updateMatrix();
      const box = near.boundingBox ?? far.boundingBox!;
      const c = box.getCenter(new THREE.Vector3());
      const g = new THREE.Group();
      // K433: nicht als 12-m-Kachel benennen, damit gameCull die grosse Mauer
      // nicht nach Kachel-Koordinaten als "fern" auf Layer 2 ausblendet.
      g.name = isMauer ? `ort-fest-mauer-${rec.tx}` : `ort-tile-${rec.tx}-${rec.tz}`;
      g.matrixAutoUpdate = false;
      g.matrixWorldAutoUpdate = false;
      g.add(mesh);
      g.updateMatrix();
      g.updateMatrixWorld(true);
      this.group.add(g);
      this.tiles.push({ group: g, mesh, near, far, box: box.clone(), cx: c.x, cy: c.y, cz: c.z, farNow: false });
    }
    this.group.name = "ort-fest";
    this.group.matrixAutoUpdate = false;
    this.group.matrixWorldAutoUpdate = false;
    this.group.updateMatrix();
    this.group.updateMatrixWorld(true);
    this.stats = {
      parts: h.partCount,
      tiles: h.meshCount,
      nearTris: h.nearTris,
      farTris: h.farTris,
      loadMs: opts.loadMs ?? 0,
      bytes: buffer.byteLength,
      atlasBytes: opts.atlasBytes ?? 0,
    };
  }

  /** Waehlt nahe/ferne Stufe je Kachel nach Entfernung zu Mira (Weltkoordinaten). */
  updateLod(heroX: number, heroZ: number): void {
    for (const t of this.tiles) {
      const d = Math.hypot(t.cx - heroX, t.cz - heroZ);
      const far = d > FEST_FAR_M;
      if (far !== t.farNow) {
        t.farNow = far;
        t.mesh.geometry = far ? t.far : t.near;
      }
    }
  }

  /** Frustum-Sichtbarkeit je Kachel: was nicht im Bild ist, kostet keinen Aufruf. */
  updateVisibility(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(m);
    for (const t of this.tiles) t.group.visible = frustum.intersectsBox(t.box);
  }

  /** Aktive sichtbare Kacheln (Diagnose; zaehlt nur Kacheln der Hauptebene). */
  visibleTiles(): number {
    let n = 0;
    for (const t of this.tiles) if (t.group.visible && (t.mesh.layers.mask & 1) !== 0) n++;
    return n;
  }

  /** Aktive Dreiecke der sichtbaren Kacheln (Diagnose). */
  activeTriangles(): number {
    let n = 0;
    for (const t of this.tiles) {
      if (!t.group.visible || (t.mesh.layers.mask & 1) === 0) continue;
      const g = t.mesh.geometry as THREE.BufferGeometry;
      n += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    return n;
  }

  /** Abblenden vor Mira: Wert je Teil in der kleinen Datentextur, dazu
   *  Sichtkorridor je Fragment (lfFgFade) und lowGroups wie im alten Weg. */
  updateFade(camera: THREE.Camera, heroX: number, heroY: number, heroZ: number, dt: number): void {
    this.cameraRef = camera;
    this.updateVisibility(camera);
    this.fgUniforms.uFgCam.value.copy(camera.position);
    this.fgUniforms.uFgHero.value.set(heroX, heroY + 0.9, heroZ);
    this.fgUniforms.uFgOn.value = 1;
    this.fadeClock += dt;
    const W = typeof window !== "undefined" ? window.innerWidth : 1920;
    const H = typeof window !== "undefined" ? window.innerHeight : 1080;
    if (W <= 0 || H <= 0) return;
    if (this.fadeClock >= 0.08) {
      this.fadeClock = 0;
      camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      this.heroFoot.set(heroX, heroY, heroZ);
      this.heroHead.set(heroX, heroY + 1.8, heroZ);
      const heroDist = Math.hypot(heroX - camera.position.x, heroZ - camera.position.z);
      const hf = this.heroFoot.clone().project(camera);
      const hh = this.heroHead.clone().project(camera);
      const hfx = (hf.x * 0.5 + 0.5) * W, hfy = (1 - (hf.y * 0.5 + 0.5)) * H;
      const hhx = (hh.x * 0.5 + 0.5) * W, hhy = (1 - (hh.y * 0.5 + 0.5)) * H;
      const heroH = Math.max(24, Math.abs(hfy - hhy));
      const padX = heroH * 0.4;
      const rx0 = Math.min(hfx, hhx) - padX, rx1 = Math.max(hfx, hhx) + padX;
      const ry0 = Math.min(hfy, hhy) - heroH * 0.1;
      const ry1 = Math.max(hfy, hhy) + heroH * 0.1;
      for (const pi of this.fadeParts) {
        const p = this.parts[pi];
        this.box.min.set(p.min[0], p.min[1], p.min[2]);
        this.box.max.set(p.max[0], p.max[1], p.max[2]);
        this.box.getCenter(this.center);
        const dist = Math.hypot(this.center.x - camera.position.x, this.center.z - camera.position.z);
        let target = 1;
        if (dist < heroDist - 0.3) {
          this.screenBox(this.box, W, H);
          if (this.sb.ok) {
            const areaFrac = ((this.sb.x1 - this.sb.x0) * (this.sb.y1 - this.sb.y0)) / (W * H);
            const overlapsHero = this.sb.x1 >= rx0 && this.sb.x0 <= rx1 && this.sb.y1 >= ry0 && this.sb.y0 <= ry1;
            if (areaFrac > 0.05 || overlapsHero) target = 0;
          }
        }
        this.fadeTarget[pi] = target;
      }
      // lowGroups: niedrige Reihen im unteren Vordergrund gemeinsam aus.
      for (const grp of this.lowGroups) {
        this.screenBox(grp.box, W, H);
        if (!this.sb.ok) continue;
        const areaFrac = ((this.sb.x1 - this.sb.x0) * (this.sb.y1 - this.sb.y0)) / (W * H);
        if (areaFrac > 0.02 && this.sb.y0 > H * 0.55) {
          for (const pi of grp.parts) this.fadeTarget[pi] = 0;
        }
      }
    }
    let dirty = false;
    const step = Math.max(0, dt) / 0.2;
    for (const pi of this.fadeParts) {
      const cur = this.fadeCurrent[pi];
      const target = this.fadeTarget[pi];
      let next = cur;
      if (cur < target) next = Math.min(target, cur + step);
      else if (cur > target) next = Math.max(target, cur - step);
      if (next !== cur) {
        this.fadeCurrent[pi] = next;
        this.fadeData[pi * 4] = Math.round(next * 255);
        dirty = true;
      }
    }
    if (dirty) this.fadeTex.needsUpdate = true;
  }

  private screenBox(box: THREE.Box3, W: number, H: number): void {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      this.corner.set(
        k & 1 ? box.max.x : box.min.x,
        k & 2 ? box.max.y : box.min.y,
        k & 4 ? box.max.z : box.min.z,
      );
      const cam = this.cameraRef!;
      this.tmpProj.copy(this.corner).applyMatrix4(cam.matrixWorldInverse);
      if (this.tmpProj.z > -0.05) { this.sb.ok = false; return; }
      this.tmpProj.copy(this.corner).project(cam);
      const x = (this.tmpProj.x * 0.5 + 0.5) * W;
      const y = (1 - (this.tmpProj.y * 0.5 + 0.5)) * H;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    this.sb.x0 = Math.max(0, x0); this.sb.x1 = Math.min(W, x1);
    this.sb.y0 = Math.max(0, y0); this.sb.y1 = Math.min(H, y1);
    this.sb.ok = this.sb.x1 > this.sb.x0 && this.sb.y1 > this.sb.y0;
  }

  fadeState(): { parts: number; faded: number } {
    let faded = 0;
    for (const pi of this.fadeParts) if (this.fadeCurrent[pi] < 0.999) faded++;
    return { parts: this.fadeParts.length, faded };
  }
}

export async function loadOrtFest(opts: OrtFestOptions): Promise<OrtFest> {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const mk = (n: string): void => { try { performance.mark(`lf-k553-fest-${n}`); } catch {} };
  mk("start");
  const binUrl = opts.binUrl ?? (opts.tablet ? "/v2/orte/friedhof.titel.bin" : "/v2/orte/friedhof.bin");
  const atlasUrl = opts.atlasUrl ?? "/v2/orte/friedhof-atlas.jpg";
  const atlasKtx2Url = opts.atlasUrl ? opts.atlasUrl.replace(/\.(jpg|jpeg|png)$/i, ".ktx2") : "/v2/orte/friedhof-atlas.ktx2";
  const normalUrl = opts.normalUrl ?? "/v2/orte/friedhof-atlas-normal.jpg";
  const roughUrl = opts.roughUrl ?? "/v2/orte/friedhof-atlas-rough.jpg";
  let buffer = opts.buffer;
  let atlas = opts.atlas ?? null;
  let normalAtlas = opts.normalAtlas ?? null;
  let roughAtlas = opts.roughAtlas ?? null;
  let atlasBytes = 0;
  if (!buffer) {
    const res = await fetch(binUrl);
    if (!res.ok) throw new Error(`ortFest: ${binUrl} ${res.status}`);
    let ab = await res.arrayBuffer();
    const head = new Uint8Array(ab, 0, Math.min(2, ab.byteLength));
    if (head.length === 2 && head[0] === 0x1f && head[1] === 0x8b && typeof DecompressionStream !== "undefined") {
      const stream = new Blob([ab]).stream().pipeThrough(new DecompressionStream("gzip"));
      ab = await new Response(stream).arrayBuffer();
    }
    buffer = ab;
  }
  mk("bin-ende");
  if (!atlas) {
    // K553: Tablet liest den linear vorgebackenen ASTC/KTX2-Atlas (keine
    // JPG-Dekodierung am Geraet, ~11 MB statt ~96 MB Mipkette); PC bleibt JPG.
    if (opts.tablet) {
      try {
        atlas = await loadAstcKtx2(atlasKtx2Url, {
          colorSpace: THREE.NoColorSpace,
          anisotropy: 4,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping,
        });
      } catch { atlas = null; }
    }
    if (!atlas) {
      const tex = await new THREE.TextureLoader().loadAsync(atlasUrl);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      atlas = tex;
    }
    // Dateigroesse aus dem schon geladenen Resource-Timing statt zweitem HEAD
    // (der HEAD brach als ERR_ABORTED ab und machte Belege ungueltig).
    try {
      const url = opts.tablet && (atlas as unknown as { isCompressedTexture?: boolean } | null)?.isCompressedTexture ? atlasKtx2Url : atlasUrl;
      const abs = typeof location !== "undefined" ? new URL(url, location.href).href : url;
      const liste = typeof performance !== "undefined" && performance.getEntriesByName
        ? [...performance.getEntriesByName(abs), ...performance.getEntriesByName(url)]
        : [];
      const eintrag = liste.length ? liste[liste.length - 1] as PerformanceResourceTiming : null;
      atlasBytes = Number(eintrag?.encodedBodySize ?? 0) || 0;
    } catch {
      atlasBytes = 0;
    }
  }
  // Tablet-Lambert nutzt weder Normalen- noch Rauheitsatlas; frueher wurden
  // beide 2048x2304-JPGs trotzdem geladen und dekodiert (je ~24 MB).
  if (!normalAtlas && atlas && !opts.tablet) {
    const tex = await new THREE.TextureLoader().loadAsync(normalUrl);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    normalAtlas = tex;
  }
  if (!roughAtlas && atlas && !opts.tablet) {
    const tex = await new THREE.TextureLoader().loadAsync(roughUrl);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    roughAtlas = tex;
  }
  mk("atlas-ende");
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  mk("bau-start");
  const fest = new OrtFest(buffer, atlas, { tablet: opts.tablet, loadMs: t1 - t0, atlasBytes, normalAtlas, roughAtlas });
  mk("bau-ende");
  return fest;
}

