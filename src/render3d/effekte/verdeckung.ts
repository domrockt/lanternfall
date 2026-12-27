/**
 * K8 (EFFEKTE): Verdeckung zwischen Kamera und Mira weich ausblenden —
 * Staemme/Baumkronen (0,15 s auf 0) und Gegner (0,15 s auf ENEMY_MIN_FADE,
 * bleiben als Silhouette/Schatten lesbar, nie unsichtbar).
 *
 * K55 (foregroundFade.ts, KAMERA) bleibt fuer Saeulen/Laternenpfahl und alle
 * uebrigen Requisiten unveraendert. Dieses Modul setzt nach K55 (Aufruf in
 * effects.ts updateFx, also nach cameraSetup.update und figures.update) die
 * instanceFade-Werte fuer Baeume und VAT-Gegner; die Kamera bleibt gleich.
 */
import * as THREE from "three";

export const K8_FADE_SECONDS = 0.15;
/** Ausgeblendete Gegner bleiben sichtbar (Dither-Silhouette + Schatten). */
export const ENEMY_MIN_FADE = 0.45;
/** Ab dieser Bildflaeche (Anteil) gilt ein Baum vor Mira als Verdeckung. */
export const TREE_AREA_FRAC = 0.05;
const SCAN_INTERVAL = 0.08;

export function k8FadeStep(current: number, target: number, dt: number): number {
  const step = Math.max(0, dt) / K8_FADE_SECONDS;
  if (current < target) return Math.min(target, current + step);
  if (current > target) return Math.max(target, current - step);
  return target;
}

/**
 * Gegner-Fade ueber die volle Spanne 1 <-> ENEMY_MIN_FADE in 0,15 s (weicher
 * als die absolute Rate von k8FadeStep, die fuer die 0,55-Spanne nur 0,083 s
 * braeuchte). Linear, gleiche Dauer hin und zurueck.
 */
export function k8EnemyFadeStep(current: number, target: number, dt: number): number {
  const step = (Math.max(0, dt) / K8_FADE_SECONDS) * (1 - ENEMY_MIN_FADE);
  if (current < target) return Math.min(target, current + step);
  if (current > target) return Math.max(target, current - step);
  return target;
}

export function k8TreeOccludes(dist: number, heroDist: number, areaFrac: number, overlapsHero: boolean): boolean {
  if (!(dist < heroDist - 0.3)) return false;
  return areaFrac > TREE_AREA_FRAC || overlapsHero;
}

export function k8EnemyOccludes(enemyDist: number, heroDist: number, overlapsHero: boolean): boolean {
  if (!(enemyDist < heroDist - 0.3)) return false;
  return overlapsHero;
}

const INSTANCED_VERT_PARS = /* glsl */ `
attribute float instanceFade;
varying float vInstanceFade;
`;
const INSTANCED_FRAG_PARS = /* glsl */ `
varying float vInstanceFade;
`;

function patchMaterialClone(mat: THREE.Material): THREE.Material {
  const m = mat.clone();
  m.alphaHash = true;
  m.transparent = false;
  m.depthWrite = true;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${INSTANCED_VERT_PARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvInstanceFade = instanceFade;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${INSTANCED_FRAG_PARS}`)
      .replace("#include <alphahash_fragment>", "diffuseColor.a *= vInstanceFade;\n#include <alphahash_fragment>");
  };
  m.customProgramCacheKey = () => "lf-k8-fade-instanced";
  m.needsUpdate = true;
  return m;
}

/** K359: Dither-Material nur fuer tatsaechlich ausgeblendete Gegner. Die
 *  normale Variante bleibt ohne alphaHash/discard (early-Z), weil alphaHash auf
 *  allen 111 Gegner-Materialien am Redmi ~1,5-2 ms kostet. */
export function makeVatFadeMaterial(src: THREE.Material): THREE.Material {
  // K419: Material.copy() klont userData per JSON.stringify/parse. Die
  // VAT-Materialien tragen vatTexture (DataTexture mit grossem Puffer) in
  // userData -> das kostete beim ersten Fade je Gegnerart 35-88 ms und
  // erzeugte langsame Bilder. userData wird geteilt (die Shader-Uniforms
  // haengen ohnehin als Closures an onBeforeCompile), nicht tief kopiert.
  const userData = src.userData;
  src.userData = {};
  let m: THREE.Material;
  try { m = src.clone(); } finally { src.userData = userData; }
  m.userData = userData;
  m.onBeforeCompile = src.onBeforeCompile;
  m.customProgramCacheKey = src.customProgramCacheKey;
  const origCompile = m.onBeforeCompile;
  const origKey = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    origCompile?.call(m, shader, renderer);
    // VAT ersetzt #include <begin_vertex> bereits im Original -> Zuweisung
    // direkt am main-Anfang (sonst bleibt vInstanceFade 0 und alles unsichtbar).
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${INSTANCED_VERT_PARS}`)
      .replace("void main() {", "void main() {\n  vInstanceFade = instanceFade;")
      // K120: VAT ersetzt begin_vertex und liess vPosition undefiniert; der
      // AlphaHash-Schwellwert wurde dadurch auf Adreno Zufallsrauschen.
      .replace("vec3 transformed = vatPos;", "vec3 transformed = vatPos;\n  vPosition = transformed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${INSTANCED_FRAG_PARS}`)
      .replace("#include <alphahash_fragment>", "diffuseColor.a *= vInstanceFade;\n#include <alphahash_fragment>");
  };
  m.customProgramCacheKey = () => `${origKey ? origKey.call(m) : ""}|k8fade`;
  m.alphaHash = true;
  m.transparent = false;
  m.depthWrite = true;
  m.needsUpdate = true;
  return m;
}

function ensureInstancedFade(mesh: THREE.InstancedMesh, vat: boolean): THREE.InstancedBufferAttribute {
  const geo = mesh.geometry;
  let attr = geo.getAttribute("instanceFade") as THREE.InstancedBufferAttribute | undefined;
  if (!attr) {
    const cap = Math.max(mesh.count, mesh.instanceMatrix.count, 1);
    attr = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("instanceFade", attr);
  }
  if (vat) {
    // Material bleibt normal (ohne alphaHash); Fade-Klon wird erst beim
    // tatsaechlichen Ausblenden in updateEnemies gesetzt (K359).
  } else {
    const raw = mesh.material;
    const srcMats = Array.isArray(raw) ? raw : [raw];
    const key = typeof srcMats[0]?.customProgramCacheKey === "function" ? String(srcMats[0].customProgramCacheKey()) : "";
    if (!key.includes("lf-foreground-fade") && !key.includes("lf-k8-fade")) {
      const mats = srcMats.map((m) => patchMaterialClone(m));
      mesh.material = Array.isArray(raw) ? mats : mats[0];
    }
  }
  return attr;
}

interface TreeItem {
  mesh: THREE.InstancedMesh;
  index: number;
  bbox: THREE.Box3;
  attr: THREE.InstancedBufferAttribute;
  current: number;
  target: number;
}

interface EnemyMeshState {
  attr: THREE.InstancedBufferAttribute;
  currents: Float32Array;
  prevCount: number;
  normalMat: THREE.Material | THREE.Material[];
  fadeMat: THREE.Material | THREE.Material[] | null;
  usingFade: boolean;
}

export interface VerdeckungFade {
  update(camera: THREE.Camera, heroX: number, heroY: number, heroZ: number, dt: number): void;
  /** Nur fuer Tests/Belege: Anzahl Baeume/Gegner aktuell unter 0.999. */
  state(): { trees: number; enemies: number; fadedTrees: number; fadedEnemies: number };
}

export interface VerdeckungOptions {
  /** K120: Tablet zeichnet Gegner ohne discard/alphaHash (LRZ); nur Baeume faden. */
  enemyFade?: boolean;
}

export function createVerdeckungFade(scene: THREE.Scene, opts: VerdeckungOptions = {}): VerdeckungFade {
  const enemyFade = opts.enemyFade !== false;
  const trees: TreeItem[] = [];
  const treeMeshes = new WeakSet<THREE.Object3D>();
  const enemies = new Map<THREE.InstancedMesh, EnemyMeshState>();
  let scanClock = SCAN_INTERVAL;

  const corner = new THREE.Vector3();
  const heroFoot = new THREE.Vector3();
  const heroHead = new THREE.Vector3();
  const proj = new THREE.Vector3();
  const center = new THREE.Vector3();
  const instMat = new THREE.Matrix4();
  const tmpBox = new THREE.Box3();
  const sb = { x0: 0, x1: 0, y0: 0, y1: 0, ok: false };

  function scanTrees(): void {
    const props = scene.getObjectByName("props");
    if (!props) return;
    props.traverse((o) => {
      if (treeMeshes.has(o)) return;
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      const name = mesh.name || "";
      if (!/(eiche|baum)/i.test(name)) return;
      treeMeshes.add(o);
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const gb = mesh.geometry.boundingBox;
      if (!gb) return;
      mesh.updateWorldMatrix(true, false);
      const attr = ensureInstancedFade(mesh, false);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, instMat);
        instMat.premultiply(mesh.matrixWorld);
        tmpBox.copy(gb).applyMatrix4(instMat);
        if (tmpBox.max.y - tmpBox.min.y < 0.7) continue;
        trees.push({ mesh, index: i, bbox: tmpBox.clone(), attr, current: 1, target: 1 });
      }
    });
  }

  function scanEnemies(): void {
    if (!enemyFade) return;
    const group = scene.getObjectByName("figures3d");
    if (!group) return;
    group.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      if (!mesh.geometry?.attributes?.aAnim) return;
      if (!/^fig3d-/.test(mesh.name || "")) return;
      if (enemies.has(mesh)) return;
      const attr = ensureInstancedFade(mesh, true);
      // K551: Das undurchsichtige VAT-Material bleibt im Normalfall stehen.
      // Das Fade-Material (alphaHash) wird erst gesetzt, wenn die Figur die
      // Spielfigur wirklich verdeckt; AlphaHash streut sonst auch bei voller
      // Deckkraft Loecher (Tablet-Skelette durchloechert).
      enemies.set(mesh, {
        attr,
        currents: new Float32Array(attr.count).fill(1),
        prevCount: 0,
        normalMat: mesh.material,
        fadeMat: null,
        usingFade: false,
      });
    });
  }

  function screenBox(box: THREE.Box3, W: number, H: number, out: typeof sb): void {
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

  let camera: THREE.Camera = new THREE.PerspectiveCamera();
  let W = 1920, H = 1080;
  let heroDist = 14;
  let rx0 = 0, rx1 = 0, ry0 = 0, ry1 = 0;

  function prepareHero(heroX: number, heroY: number, heroZ: number): void {
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    heroFoot.set(heroX, heroY, heroZ);
    heroHead.set(heroX, heroY + 1.8, heroZ);
    heroDist = heroFoot.distanceTo(camera.position);
    const hf = heroFoot.clone().project(camera);
    const hh = heroHead.clone().project(camera);
    const hfx = (hf.x * 0.5 + 0.5) * W, hfy = (1 - (hf.y * 0.5 + 0.5)) * H;
    const hhx = (hh.x * 0.5 + 0.5) * W, hhy = (1 - (hh.y * 0.5 + 0.5)) * H;
    const heroH = Math.max(24, Math.abs(hfy - hhy));
    const padX = heroH * 0.4;
    rx0 = Math.min(hfx, hhx) - padX; rx1 = Math.max(hfx, hhx) + padX;
    ry0 = Math.min(hfy, hhy) - heroH * 0.1; ry1 = Math.max(hfy, hhy) + heroH * 0.1;
  }

  function updateTrees(dt: number): void {
    for (const it of trees) {
      it.bbox.getCenter(center);
      const dist = center.distanceTo(camera.position);
      let target = 1;
      if (dist < heroDist - 0.3) {
        screenBox(it.bbox, W, H, sb);
        if (sb.ok) {
          const areaFrac = ((sb.x1 - sb.x0) * (sb.y1 - sb.y0)) / (W * H);
          const overlapsHero = sb.x1 >= rx0 && sb.x0 <= rx1 && sb.y1 >= ry0 && sb.y0 <= ry1;
          if (k8TreeOccludes(dist, heroDist, areaFrac, overlapsHero)) target = 0;
        }
      }
      it.target = target;
      it.current = k8FadeStep(it.current, it.target, dt);
      // Immer schreiben: K55 hat denselben instanceFade-Buffer fuer Baeume
      // und laeuft im selben Frame davor (cameraSetup.update -> effects.updateFx).
      it.attr.setX(it.index, it.current);
      it.attr.needsUpdate = true;
    }
  }

  function updateEnemies(dt: number): void {
    // K551: Ist die Heldengruppe ausgeblendet (Form-/Belegaufnahme), darf
    // kein Gegner ausgeblendet werden; sonst blieben AlphaHash-Loecher.
    const heroGroup = scene.getObjectByName("figures3d-hero");
    const heroVisible = !heroGroup || heroGroup.visible;
    for (const [mesh, st] of enemies) {
      const count = mesh.count;
      if (count <= 0) { st.prevCount = 0; continue; }
      const im = mesh.instanceMatrix.array as Float32Array;
      let touched = false;
      for (let i = 0; i < count; i++) {
        const x = im[i * 16 + 12], y = im[i * 16 + 13], z = im[i * 16 + 14];
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        // Schnellfilter: nur Gegner vor Mira (Kameraseite) und in der Naehe.
        let target = 1;
        if (heroVisible && z < heroZ - 0.3 && z > heroZ - 16 && Math.abs(x - heroX) < 6) {
          tmpBox.min.set(x - 0.45, y, z - 0.45);
          tmpBox.max.set(x + 0.45, y + 1.75, z + 0.45);
          tmpBox.getCenter(center);
          const dist = center.distanceTo(camera.position);
          if (dist < heroDist - 0.3) {
            screenBox(tmpBox, W, H, sb);
            if (sb.ok) {
              const overlapsHero = sb.x1 >= rx0 && sb.x0 <= rx1 && sb.y1 >= ry0 && sb.y0 <= ry1;
              if (k8EnemyOccludes(dist, heroDist, overlapsHero)) target = ENEMY_MIN_FADE;
            }
          }
        }
        let cur = st.currents[i] ?? 1;
        if (i >= st.prevCount) cur = 1;
        // K551: ohne sichtbare Heldengruppe (Formaufnahme) sofort voll deckend.
        const next = heroVisible ? k8EnemyFadeStep(cur, target, dt) : 1;
        if (next !== cur || st.attr.getX(i) !== next) {
          st.currents[i] = next;
          st.attr.setX(i, next);
          touched = true;
        }
      }
      if (touched) st.attr.needsUpdate = true;
      st.prevCount = count;
      let anyFaded = false;
      for (let i = 0; i < count; i++) {
        if ((st.currents[i] ?? 1) < 0.999) { anyFaded = true; break; }
      }
      if (!heroVisible) anyFaded = false;
      if (anyFaded !== st.usingFade) {
        if (anyFaded && !st.fadeMat) {
          st.fadeMat = Array.isArray(st.normalMat)
            ? st.normalMat.map((m) => makeVatFadeMaterial(m))
            : makeVatFadeMaterial(st.normalMat);
        }
        mesh.material = anyFaded ? st.fadeMat! : st.normalMat;
        st.usingFade = anyFaded;
      }
    }
  }

  let heroX = 0, heroZ = 0;

  return {
    update(cam: THREE.Camera, hx: number, hy: number, hz: number, dt: number): void {
      camera = cam;
      heroX = hx; heroZ = hz;
      W = typeof window !== "undefined" ? window.innerWidth : 1920;
      H = typeof window !== "undefined" ? window.innerHeight : 1080;
      if (W <= 0 || H <= 0) return;
      scanClock += dt;
      if (scanClock >= SCAN_INTERVAL) {
        scanClock = 0;
        scanTrees();
        scanEnemies();
      }
      prepareHero(hx, hy, hz);
      updateTrees(dt);
      updateEnemies(dt);
    },
    state(): { trees: number; enemies: number; fadedTrees: number; fadedEnemies: number } {
      let fadedTrees = 0;
      for (const t of trees) if (t.current < 0.999) fadedTrees++;
      let fadedEnemies = 0;
      for (const st of enemies.values()) {
        for (let i = 0; i < st.prevCount; i++) if ((st.currents[i] ?? 1) < 0.999) { fadedEnemies++; break; }
      }
      return { trees: trees.length, enemies: enemies.size, fadedTrees, fadedEnemies };
    },
  };
}
