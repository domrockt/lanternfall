/**
 * K55 (v3-KAMERA): Requisiten zwischen Kamera und Mira weich ausblenden.
 *
 * Grosse Objekte (Saeulen, Laternenpfahl, Baeume, Grabsteine, Mauern ...) aus
 * props/landmarks, die naeher an der Kamera stehen als Mira und viel Bild
 * verdecken, werden per Alpha-Hash-Dither ueber 0,2 s ausgeblendet. Der
 * Schatten bleibt: der Shadow-Pass nutzt das Depth-Material und sieht die
 * Fade-Werte nicht. Die Kamera bleibt unveraendert.
 *
 * InstancedMesh (props) bekommt dafuer ein eigenes InstancedBufferAttribute
 * `instanceFade` je Instanz; Landmark-Gruppen (eigene Materialien) werden
 * ueber opacity + alphaHash geblendet.
 */
import * as THREE from "three";

export const FOREGROUND_FADE_SECONDS = 0.2;
/** Ab dieser Bildflaeche (Anteil) gilt ein Objekt vor Mira als Verdeckung. */
export const FOREGROUND_AREA_FRAC = 0.05;
const DETECT_INTERVAL = 0.08;

/** Weicher Sichtkorridor Kamera -> Mira (50-Grad-Kamera, K178): nur was
 *  zwischen Kamera und Mira nahe der Sichtlinie steht, blendet aus; kein
 *  rechteckiges Objektloch mehr. */
const FADE_INNER_M = 0.75;
const FADE_OUTER_M = 2.0;
const fadeUniforms = {
  uFgCam: { value: new THREE.Vector3() },
  uFgHero: { value: new THREE.Vector3() },
  uFgInner: { value: FADE_INNER_M },
  uFgOuter: { value: FADE_OUTER_M },
  uFgOn: { value: 0 },
};

const FG_VERT_PARS = /* glsl */ `
varying vec3 vFgWorld;
`;
const FG_VERT_BODY = /* glsl */ `
#ifdef USE_INSTANCING
  vFgWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vFgWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
`;
const FG_FRAG_PARS = /* glsl */ `
uniform vec3 uFgCam;
uniform vec3 uFgHero;
uniform float uFgInner;
uniform float uFgOuter;
uniform float uFgOn;
varying vec3 vFgWorld;
float lfFgFade(vec3 w) {
  if (uFgOn < 0.5) return 1.0;
  vec3 ab = uFgHero - uFgCam;
  float len2 = max(dot(ab, ab), 1e-6);
  float t = dot(w - uFgCam, ab) / len2;
  if (t <= 0.0 || t >= 0.98) return 1.0;
  vec3 p = uFgCam + ab * t;
  float d = distance(w, p);
  return smoothstep(uFgInner, uFgOuter, d);
}
`;

export function foregroundFadeStep(current: number, target: number, dt: number): number {
  const step = Math.max(0, dt) / FOREGROUND_FADE_SECONDS;
  if (current < target) return Math.min(target, current + step);
  if (current > target) return Math.max(target, current - step);
  return target;
}

export function foregroundOccludes(
  dist: number,
  heroDist: number,
  areaFrac: number,
  overlapsHero: boolean,
): boolean {
  if (!(dist < heroDist - 0.3)) return false;
  return areaFrac > FOREGROUND_AREA_FRAC || overlapsHero;
}

interface FadeItem {
  mesh: THREE.Mesh | null;
  index: number;
  obj: THREE.Object3D | null;
  bbox: THREE.Box3;
  attr: THREE.InstancedBufferAttribute | null;
  mats: THREE.Material[];
  origOpacity: number[];
  current: number;
  target: number;
}

interface InstancedBinding {
  mesh: THREE.InstancedMesh;
  attr: THREE.InstancedBufferAttribute;
  wholeAttr: THREE.InstancedBufferAttribute;
  mats: THREE.Material[];
}

/** K293: zusammenhaengender niedriger Mauerzug (z. B. Suedmauer): alle
 *  Stuecke blenden gemeinsam aus oder bleiben gemeinsam sichtbar. */
interface FadeGroup {
  items: FadeItem[];
  box: THREE.Box3;
}

const INSTANCED_VERT_PARS = /* glsl */ `
attribute float instanceFade;
attribute float instanceWhole;
varying float vInstanceFade;
varying float vInstanceWhole;
`;
const INSTANCED_FRAG_PARS = /* glsl */ `
varying float vInstanceFade;
varying float vInstanceWhole;
float lfFgInstance(vec3 w) {
  // K329: nur der niedrige Suedmauerzug blendet als Ganzes aus; hohe
  // Mauerstuecke/Props blenden im weichen Sichtkorridor raeumlich aus.
  float f = lfFgFade(w);
  return vInstanceWhole >= 0.5 ? vInstanceFade : mix(f, 1.0, vInstanceFade);
}
`;

/** K77-Stein-Shader (Tablet) liest instanceFade/alphaHash selbst; fuer den
 *  weichen Sichtkorridor wird lfFgFade(vK77World) in den Fragment-Shader
 *  eingesetzt (sonst bleibt ein rechteckiges Instanzloch in der Mauer). */
function isMauerName(name: string): boolean {
  return /mauer|bruchstein/i.test(name);
}

function patchNativeMaterial(mat: THREE.Material, soft = false): void {
  if (mat.userData?.lfFgNativeSpatial) return;
  const sm = mat as THREE.ShaderMaterial;
  if (!sm.fragmentShader || !sm.uniforms) return;
  const decl = `uniform vec3 uFgCam;
uniform vec3 uFgHero;
uniform float uFgInner;
uniform float uFgOuter;
uniform float uFgOn;
float lfFgFade(vec3 w) {
  if (uFgOn < 0.5) return 1.0;
  vec3 ab = uFgHero - uFgCam;
  float len2 = max(dot(ab, ab), 1e-6);
  float t = dot(w - uFgCam, ab) / len2;
  if (t <= 0.0 || t >= 0.98) return 1.0;
  vec3 p = uFgCam + ab * t;
  float d = distance(w, p);
  return smoothstep(uFgInner, uFgOuter, d);
}
void main() {`;
  let f = sm.fragmentShader;
  if (!f.includes("void main() {")) return;
  f = f.replace("void main() {", decl);
  // Nur Objekte, die foregroundFade als Ganzes ausblendet (instanceFade < 1),
  // duerfen den Sichtkorridor nutzen; nicht erfasste Teile (z. B. niedrige
  // Suedmauer-Stuecke) bleiben vollstaendig sichtbar (keine Steinreste-Reihe).
  f = f.replace(
    "vec4 diffuseColor = vec4(max(outCol, vec3(0.0)), vK77Fade);",
    "float fgA = vK77Fade >= 0.999 ? 1.0 : mix(lfFgFade(vK77World), 1.0, vK77Fade);\n  vec4 diffuseColor = vec4(max(outCol, vec3(0.0)), fgA);",
  );
  f = f.replace("if (vK77Fade < 0.999) {", "if (fgA < 0.999) {");
  sm.fragmentShader = f;
  if (soft) {
    mat.transparent = true;
    mat.alphaHash = false;
    mat.depthWrite = false;
  }
  sm.uniforms.uFgCam = fadeUniforms.uFgCam;
  sm.uniforms.uFgHero = fadeUniforms.uFgHero;
  sm.uniforms.uFgInner = fadeUniforms.uFgInner;
  sm.uniforms.uFgOuter = fadeUniforms.uFgOuter;
  sm.uniforms.uFgOn = fadeUniforms.uFgOn;
  mat.userData.lfFgNativeSpatial = true;
  mat.customProgramCacheKey = () => "lf-foreground-fade-spatial-native";
  mat.needsUpdate = true;
}

function patchInstancedMaterial(mat: THREE.Material, soft = false): THREE.Material {
  // K77: Stein-Shader liest instanceFade/alphaHash bereits selbst -> weicher
  // Sichtkorridor wird direkt in seinen Fragment-Shader gepatcht.
  if (mat.userData?.lfFadeNative) {
    patchNativeMaterial(mat, soft);
    return mat;
  }
  const m = mat.clone();
  // K353: Mauern blenden mit echter Durchsicht (Blending) statt Punktraster.
  m.alphaHash = !soft;
  m.transparent = soft;
  m.depthWrite = !soft;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fadeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${FG_VERT_PARS}\n${INSTANCED_VERT_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${FG_VERT_BODY}\n#ifdef USE_INSTANCING\n  vInstanceFade = instanceFade;\n  vInstanceWhole = instanceWhole;\n#else\n  vInstanceFade = 1.0;\n  vInstanceWhole = 0.0;\n#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FG_FRAG_PARS}\n${INSTANCED_FRAG_PARS}`)
      .replace("#include <alphahash_fragment>", "diffuseColor.a *= lfFgInstance(vFgWorld);\n#include <alphahash_fragment>");
  };
  m.customProgramCacheKey = () => soft ? "lf-foreground-fade-spatial-instanced-soft" : "lf-foreground-fade-spatial-instanced";
  m.needsUpdate = true;
  return m;
}

function patchMeshMaterial(mat: THREE.Material, origOpacity: number[], soft = false): number {
  const idx = origOpacity.length;
  origOpacity.push(mat.opacity);
  if (!mat.userData.lfFadePatched) {
    // K353: Mauern mit echter Durchsicht statt Punktraster.
    mat.alphaHash = !soft;
    mat.transparent = soft || mat.transparent;
    if (soft) mat.depthWrite = false;
    mat.userData.lfFadePatched = true;
    mat.userData.lfFgSpatial = true;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      prev?.call(mat, shader, renderer);
      Object.assign(shader.uniforms, fadeUniforms);
      if (shader.vertexShader.includes("#include <common>")) {
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${FG_VERT_PARS}`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>\n${FG_VERT_BODY}`);
      }
      if (shader.fragmentShader.includes("#include <common>")) {
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${FG_FRAG_PARS}`);
      }
      if (shader.fragmentShader.includes("#include <alphahash_fragment>")) {
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <alphahash_fragment>", "diffuseColor.a *= lfFgFade(vFgWorld);\n#include <alphahash_fragment>");
      }
    };
    mat.customProgramCacheKey = () => soft ? "lf-foreground-fade-spatial-mesh-soft" : "lf-foreground-fade-spatial-mesh";
    mat.needsUpdate = true;
  }
  return idx;
}

function materialList(obj: THREE.Object3D): THREE.Material[] {
  const out: THREE.Material[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material;
    if (Array.isArray(mat)) out.push(...mat);
    else if (mat) out.push(mat);
  });
  return [...new Set(out)];
}

function isCandidateGroupChild(name: string): boolean {
  if (!/^(prop|propextra|propfb):/.test(name)) return false;
  return !/leuchtpilz|mushroom|moos|moss|bush|reed|geroell|decal|pebble|grass/i.test(name);
}

function bboxHeight(b: THREE.Box3): number {
  return b.max.y - b.min.y;
}

export interface ForegroundFade {
  update(camera: THREE.Camera, heroX: number, heroY: number, heroZ: number, dt: number): void;
  /** Nur fuer Tests/Belege: sichtbare Fade-Werte (1 = sichtbar, 0 = ausgeblendet). */
  state(): { items: number; faded: number };
}

export function createForegroundFade(scene: THREE.Scene): ForegroundFade {
  const items: FadeItem[] = [];
  const lowGroups: FadeGroup[] = [];
  const registered = new WeakSet<THREE.Object3D>();
  const bindings = new Map<THREE.InstancedMesh, InstancedBinding>();
  let detectClock = DETECT_INTERVAL;
  let camera: THREE.Camera = new THREE.PerspectiveCamera();
  let rimMat: THREE.ShaderMaterial | null = null;

  const corner = new THREE.Vector3();
  const heroFoot = new THREE.Vector3();
  const heroHead = new THREE.Vector3();
  const proj = new THREE.Vector3();
  const center = new THREE.Vector3();
  const instMat = new THREE.Matrix4();
  const tmpBox = new THREE.Box3();

  function registerInstanced(mesh: THREE.InstancedMesh): void {
    const srcGeo = mesh.geometry;
    if (!srcGeo.boundingBox) srcGeo.computeBoundingBox();
    if (!srcGeo.boundingBox) return;
    const useMesh = mesh;
    useMesh.updateWorldMatrix(true, false);
    // Eigene Geometrie-Huelle je Mesh: OrtField-Kacheln teilen sich die
    // Modellgeometrie, jedes InstancedMesh braucht aber sein eigenes
    // instanceFade-Attribut (gleiche Buffer, nur neues Attribut).
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(srcGeo.attributes)) {
      g.setAttribute(name, a as THREE.BufferAttribute);
    }
    if (srcGeo.index) g.setIndex(srcGeo.index);
    g.drawRange.start = srcGeo.drawRange.start;
    g.drawRange.count = srcGeo.drawRange.count;
    g.boundingBox = srcGeo.boundingBox.clone();
    g.boundingSphere = srcGeo.boundingSphere ? srcGeo.boundingSphere.clone() : null;
    useMesh.geometry = g;
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(useMesh.count).fill(1), 1);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("instanceFade", attr);
    const wholeAttr = new THREE.InstancedBufferAttribute(new Float32Array(useMesh.count).fill(0), 1);
    wholeAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("instanceWhole", wholeAttr);
    const soft = isMauerName(useMesh.name || "") || isMauerName(useMesh.parent?.name || "");
    const rawMat = useMesh.material;
    const srcMats = Array.isArray(rawMat) ? rawMat : [rawMat];
    const mats = srcMats.map((m) => patchInstancedMaterial(m, soft));
    useMesh.material = Array.isArray(rawMat) ? mats : mats[0];
    const binding: InstancedBinding = { mesh: useMesh, attr, wholeAttr, mats };
    bindings.set(useMesh, binding);
    const count = useMesh.count;
    const lowItems: FadeItem[] = [];
    const lowBox = new THREE.Box3();
    for (let i = 0; i < count; i++) {
      useMesh.getMatrixAt(i, instMat);
      instMat.premultiply(useMesh.matrixWorld);
      tmpBox.copy(g.boundingBox!).applyMatrix4(instMat);
      if (bboxHeight(tmpBox) < 0.7) {
        const it: FadeItem = {
          mesh: useMesh, index: i, obj: null, bbox: tmpBox.clone(),
          attr, mats: [], origOpacity: [], current: 1, target: 1,
        };
        lowItems.push(it);
        items.push(it);
        lowBox.union(tmpBox);
        continue;
      }
      items.push({
        mesh: useMesh, index: i, obj: null, bbox: tmpBox.clone(),
        attr, mats: [], origOpacity: [], current: 1, target: 1,
      });
    }
    const size = new THREE.Vector3();
    lowBox.getSize(size);
    if (lowItems.length >= 3 && Math.max(size.x, size.z) > 6) {
      lowGroups.push({ items: lowItems, box: lowBox.clone() });
      // K329: niedriger Mauerzug bleibt Ganz-Instanz-Fade (K293); alle
      // anderen Instanzen blenden raeumlich weich ueber lfFgFade aus.
      for (const it of lowItems) wholeAttr.setX(it.index, 1);
      wholeAttr.needsUpdate = true;
    }
  }

  function registerObject(obj: THREE.Object3D): void {
    obj.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty() || bboxHeight(box) < 0.7) return;
    const mats = materialList(obj);
    if (mats.length === 0) return;
    let soft = isMauerName(obj.name || "") || isMauerName(obj.parent?.name || "");
    obj.traverse((o) => { if (isMauerName(o.name || "")) soft = true; });
    const origOpacity: number[] = [];
    for (const m of mats) patchMeshMaterial(m, origOpacity, soft);
    items.push({
      mesh: null, index: -1, obj, bbox: box, attr: null,
      mats, origOpacity, current: 1, target: 1,
    });
  }

  function patchRimMaterial(mat: THREE.ShaderMaterial): void {
    if (mat.userData.lfFadePatched) return;
    mat.userData.lfFadePatched = true;
    mat.vertexShader = mat.vertexShader
      .replace("void main() {", `#ifdef USE_INSTANCING
attribute float instanceFade;
#endif
varying float vInstanceFade;
void main() {
#ifdef USE_INSTANCING
  vInstanceFade = instanceFade;
#else
  vInstanceFade = 1.0;
#endif`);
    mat.fragmentShader = mat.fragmentShader
      .replace("varying float vBaseY;", "varying float vBaseY;\nvarying float vInstanceFade;")
      .replace("vec3 o = min(uColor * (w * fade * uIntensity), vec3(1.0));",
        "vec3 o = min(uColor * (w * fade * uIntensity), vec3(1.0));\n  o *= vInstanceFade;");
    mat.needsUpdate = true;
  }

  function scan(): void {
    const props = scene.getObjectByName("props");
    if (props) {
      for (const child of props.children) {
        if (registered.has(child)) continue;
        const im = child as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
          // K140: Tablet-Props sind je Modell gemergt und direkte Kinder der
          // props-Gruppe. Nicht als "erledigt" markieren, wenn sie kein
          // Legacy-Name sind: der userData.foregroundFade-Durchlauf unten
          // registriert sie (sonst blieb die Statue vor Mira stehen).
          if (isCandidateGroupChild(im.name)) {
            registered.add(child);
            registerInstanced(im);
          }
          continue;
        }
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          if (isCandidateGroupChild(child.name)) {
            registered.add(child);
            registerObject(child);
          }
          continue;
        }
        registered.add(child);
      }
      // Mond-Rim des Requisiten-Layers (verschachtelte Gruppe): teilt die
      // Geometrie/instanceFade der Requisiten-Instanz -> Rim blendet mit aus.
      if (!rimMat) {
        props.traverse((o) => {
          if (rimMat) return;
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mat = mesh.material as THREE.ShaderMaterial;
          if (mat && mat.isShaderMaterial && mat.uniforms && "uBand" in mat.uniforms && "uIntensity" in mat.uniforms) {
            rimMat = mat;
            patchRimMaterial(mat);
          }
        });
        if (rimMat) {
          props.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh || mesh.material !== rimMat) return;
            const g = mesh.geometry;
            if (!g.getAttribute("instanceFade")) {
              const n = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
              g.setAttribute("instanceFade", new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1));
            }
          });
        }
      }
    }
    // OrtField (Friedhof): KARTE markiert statische Requisiten-Meshes und das
    // Tor mit userData.foregroundFade; sie haengen unter der props-Gruppe.
    if (props) {
      props.traverse((o) => {
        if ((!o.userData?.foregroundFade && o.name !== "ort-prop-bruchsteinmauer") || registered.has(o)) return;
        registered.add(o);
        if ((o as THREE.InstancedMesh).isInstancedMesh) registerInstanced(o as THREE.InstancedMesh);
        else registerObject(o);
      });
    }
    const landmarks = scene.getObjectByName("landmarks");
    if (landmarks) {
      for (const child of landmarks.children) {
        if (registered.has(child)) continue;
        registered.add(child);
        const name = child.name || "";
        if (/pond|water|bank|far-tree/i.test(name)) continue;
        if ((child as THREE.Mesh).isMesh) {
          const mat = (child as THREE.Mesh).material as THREE.Material | undefined;
          if (mat && /pond|water|bank/i.test(mat.name || "")) continue;
        }
        registerObject(child);
      }
    }
  }

  function screenBox(
    box: THREE.Box3,
    W: number,
    H: number,
    out: { x0: number; x1: number; y0: number; y1: number; ok: boolean },
  ): void {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      corner.set(
        k & 1 ? box.max.x : box.min.x,
        k & 2 ? box.max.y : box.min.y,
        k & 4 ? box.max.z : box.min.z,
      );
      proj.copy(corner).applyMatrix4(camera.matrixWorldInverse);
      if (proj.z > -0.05) { out.ok = false; return; }
      proj.copy(corner).project(camera);
      const x = (proj.x * 0.5 + 0.5) * W;
      const y = (1 - (proj.y * 0.5 + 0.5)) * H;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    out.x0 = Math.max(0, x0); out.x1 = Math.min(W, x1);
    out.y0 = Math.max(0, y0); out.y1 = Math.min(H, y1);
    out.ok = out.x1 > out.x0 && out.y1 > out.y0;
  }

  const sb = { x0: 0, x1: 0, y0: 0, y1: 0, ok: false };

  function detect(heroX: number, heroY: number, heroZ: number): void {
    const W = typeof window !== "undefined" ? window.innerWidth : 1920;
    const H = typeof window !== "undefined" ? window.innerHeight : 1080;
    if (W <= 0 || H <= 0) return;
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    heroFoot.set(heroX, heroY, heroZ);
    heroHead.set(heroX, heroY + 1.8, heroZ);
    const heroDist = Math.hypot(heroX - camera.position.x, heroZ - camera.position.z);
    const hf = heroFoot.clone().project(camera);
    const hh = heroHead.clone().project(camera);
    const hfx = (hf.x * 0.5 + 0.5) * W, hfy = (1 - (hf.y * 0.5 + 0.5)) * H;
    const hhx = (hh.x * 0.5 + 0.5) * W, hhy = (1 - (hh.y * 0.5 + 0.5)) * H;
    const heroH = Math.max(24, Math.abs(hfy - hhy));
    const padX = heroH * 0.4;
    const rx0 = Math.min(hfx, hhx) - padX, rx1 = Math.max(hfx, hhx) + padX;
    const ry0 = Math.min(hfy, hhy) - heroH * 0.1;
    const ry1 = Math.max(hfy, hhy) + heroH * 0.1;
    // K77: gebackene Stein-Requisiten direkt vor Miras Fuessen (z. B. die
    // kniende Statue knapp unter der Helden-Box) sind durch das neue
    // Steinmaterial heller als in ALT und sollen dort ebenfalls ausblenden.
    // PC/ALT (?k77=0) bleiben bei der engen K55-Box.
    const ry1K77 = Math.max(hfy, hhy) + heroH * 0.5;
    for (const it of items) {
      it.bbox.getCenter(center);
      const dist = Math.hypot(center.x - camera.position.x, center.z - camera.position.z);
      let target = 1;
      if (dist < heroDist - 0.3) {
        screenBox(it.bbox, W, H, sb);
        if (sb.ok) {
          const areaFrac = ((sb.x1 - sb.x0) * (sb.y1 - sb.y0)) / (W * H);
          const mat = it.mesh && !Array.isArray(it.mesh.material)
            ? (it.mesh.material as THREE.Material)
            : null;
          const isK77 = !!(mat && mat.userData?.k77Probe);
          const overlapsHero = sb.x1 >= rx0 && sb.x0 <= rx1 && sb.y1 >= ry0 && sb.y0 <= (isK77 ? ry1K77 : ry1);
          if (foregroundOccludes(dist, heroDist, areaFrac, overlapsHero)) target = 0;
        }
      }
      it.target = target;
    }
    for (const grp of lowGroups) {
      let target = 1;
      screenBox(grp.box, W, H, sb);
      if (sb.ok) {
        const areaFrac = ((sb.x1 - sb.x0) * (sb.y1 - sb.y0)) / (W * H);
        // Ganzer Mauerzug im unteren Vordergrund: gemeinsam ausblenden (ganz
        // weg statt einzelner stehen gebliebener Steine).
        if (areaFrac > 0.02 && sb.y0 > H * 0.55) target = 0;
      }
      for (const it of grp.items) it.target = target;
    }
  }

  function applyItem(it: FadeItem): void {
    if (it.attr) {
      it.attr.setX(it.index, it.current);
      it.attr.needsUpdate = true;
    } else if (it.obj) {
      for (let i = 0; i < it.mats.length; i++) {
        const mat = it.mats[i];
        // Weicher Sichtkorridor im Shader: kein rechteckiges Objektloch.
        if (mat.userData?.lfFgSpatial) continue;
        mat.opacity = it.origOpacity[i] * it.current;
      }
    }
  }

  return {
    update(cam: THREE.Camera, heroX: number, heroY: number, heroZ: number, dt: number): void {
      camera = cam;
      fadeUniforms.uFgCam.value.copy(cam.position);
      fadeUniforms.uFgHero.value.set(heroX, heroY + 0.9, heroZ);
      fadeUniforms.uFgOn.value = 1;
      detectClock += dt;
      if (detectClock >= DETECT_INTERVAL) {
        detectClock = 0;
        scan();
        detect(heroX, heroY, heroZ);
      }
      const touched = new Set<InstancedBinding>();
      for (const it of items) {
        const prev = it.current;
        it.current = foregroundFadeStep(it.current, it.target, dt);
        if (it.current !== prev || it.current !== it.target) {
          applyItem(it);
          if (it.mesh) {
            const b = bindings.get(it.mesh as THREE.InstancedMesh);
            if (b) touched.add(b);
          }
        }
      }
      for (const b of touched) b.attr.needsUpdate = true;
    },
    state(): { items: number; faded: number } {
      let faded = 0;
      for (const it of items) if (it.current < 0.999) faded++;
      return { items: items.length, faded };
    },
  };
}
