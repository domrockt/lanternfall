/**
 * MENUES K514: Titelbild-Buehne (nur im Zustand "title" sichtbar).
 *
 * Ergaenzt die feste 3D-Szene um die drei Tiefenschichten und die kleinen
 * Lebenszeichen des Titels, ohne Spielkamera, Spielwelt oder Sim anzufassen:
 *  - Vordergrund: dunkle Grabsteine + Gras im Schatten (bestehende GLBs,
 *    asynchron geladen; der Titel erscheint unabhaengig davon sofort),
 *  - Himmel: kahler Ast vor dem Titelmond (bestehendes Eichen-GLB) und
 *    langsam vor dem Mond ziehende Wolken (eigener kleiner Shader),
 *  - Hintergrund-Ereignis alle 10 s (8-15 s): Licht in der Kapelle, danach
 *    eine abfliegende Kraehe (bestehendes Kraehen-GLB, dunkle Silhouette).
 *
 * Alles ist echte 3D-Szene (kein gemaltes Standbild, keine fremden Bilder).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { heightNearest } from "../render3d/worldfield";

export const TITLE_EVENT_PERIOD_S = 10;
export const TITLE_EVENT_CHAPEL_START_S = 1.0;
export const TITLE_EVENT_CROW_START_S = 11.0;
export const TITLE_EVENT_CROW_DURATION_S = 3.6;
export const TITLE_EVENT_CHAPEL_DURATION_S = 2.8;

/** Weltpositionen relativ zum Anker (Mira am Startplatz, Norden = +z). */
export const TITLE_DRESSING = {
  /** Kahler Baum links vorn: Stamm am Bildrand, Krone kreuzt den Mond. */
  tree: { x: 5.0, z: 2.8, scale: 1.0, rotY: 0.6 },
  /** Kleiner kahler Ast auf der Sichtlinie zum Mond (dunkle Silhouette). */
  moonBranch: { file: "/v2/props-v3/eiche-b-mittel.glb", x: 1.94, z: 5.04, scale: 0.72, rotY: 1.3 },
  /** Vordergrund-Grabsteine (links/unten, rechts am Bildrand). */
  graves: [
    { file: "/v2/props-v3/grab-2-mittel.glb", x: 1.3, z: -1.85, scale: 0.52, rotY: Math.PI + 0.18 },
    { file: "/v2/props-v3/grab-3-mittel.glb", x: -0.35, z: -2.0, scale: 0.55, rotY: Math.PI - 0.25 },
  ],
  /** Gras im unteren Vordergrund (x/z relativ zum Anker, Hoehe skaliert). */
  grass: [
    { file: "/v2/props-v3/gras-hoch-a.glb", x: 1.55, z: -1.8, s: 0.85, r: 0.2 },
    { file: "/v2/props-v3/grasbusch-a.glb", x: 0.55, z: -2.25, s: 0.9, r: 1.4 },
    { file: "/v2/props-v3/gras-hoch-a.glb", x: -0.55, z: -2.1, s: 0.75, r: 2.1 },
    { file: "/v2/props-v3/grasbusch-a.glb", x: 2.25, z: -2.4, s: 1.0, r: 0.7 },
    { file: "/v2/props-v3/gras-hoch-a.glb", x: -1.45, z: -1.7, s: 0.9, r: 3.0 },
    { file: "/v2/props-v3/grasbusch-a.glb", x: 0.95, z: -2.55, s: 0.8, r: 4.1 },
    { file: "/v2/props-v3/gras-hoch-a.glb", x: -0.15, z: -2.65, s: 0.7, r: 5.0 },
  ],
  /** 2-3 Skelette als dunkle Umrisse im Nebel hinter Mira (K514-Nachschlag). */
  skeletons: [
    { dx: 0.7, dz: 4.2, scale: 1.0, rotY: 0.35 },
    { dx: 0.2, dz: 5.4, scale: 1.04, rotY: 0.9 },
    { dx: -2.2, dz: 4.6, scale: 0.98, rotY: 2.2 },
  ],
  /** Licht in der Kapelle (Weltversatz relativ zum Anker, Hoehe ueber Grund). */
  chapelLight: { dx: -11.0, dz: 25.8, y: 2.7 },
  /** Kraehe: Start am Ast (links oben) -> Flug ueber den Mond/Himmel nach rechts. */
  crowStart: { dx: 3.1, dy: 2.55, dz: 5.4 },
  crowEnd: { dx: -7.5, dy: 4.1, dz: 15.0 },
} as const;

export interface TitleEventState {
  chapel: number;
  crow: number;
  /** Index des zuletzt begonnenen Ereignisses (fuer Waechter/Film). */
  active: "none" | "chapel" | "crow";
  /** Sekunden seit Beginn des aktiven Ereignisses. */
  ageS: number;
}

function smooth01(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
  return t * t * (3 - 2 * t);
}

/** Reine Ereignis-Auswertung: alle 10 s wechseln Kapellenlicht und Kraehe
 *  (Start 1 s, 11 s, 21 s, 31 s ...; Abstand 10 s liegt in 8-15 s). */
export function titleEventState(elapsedS: number): TitleEventState {
  const t = Math.max(0, Number.isFinite(elapsedS) ? elapsedS : 0);
  const start0 = TITLE_EVENT_CHAPEL_START_S;
  let idx = -1;
  let age = -1;
  if (t >= start0) {
    idx = Math.floor((t - start0) / TITLE_EVENT_PERIOD_S);
    age = t - (start0 + idx * TITLE_EVENT_PERIOD_S);
  }
  let chapel = 0;
  let crow = 0;
  if (idx >= 0 && idx % 2 === 0 && age <= TITLE_EVENT_CHAPEL_DURATION_S) {
    chapel = smooth01(0, 0.45, age) * (1 - smooth01(1.9, TITLE_EVENT_CHAPEL_DURATION_S, age));
    chapel *= 0.78 + 0.22 * Math.sin(t * 13.7) * Math.sin(t * 5.1 + 0.7);
  }
  if (idx >= 0 && idx % 2 === 1 && age <= TITLE_EVENT_CROW_DURATION_S) {
    crow = age / TITLE_EVENT_CROW_DURATION_S;
  }
  const active: TitleEventState["active"] = chapel > 0.001 ? "chapel" : crow > 0 ? "crow" : "none";
  const ageS = active === "none" ? 0 : age;
  return { chapel, crow, active, ageS };
}

function makeGlowTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.3);
      const hot = Math.max(0, 1 - r * 1.45);
      const o = (y * S + x) * 4;
      d[o] = 255;
      d[o + 1] = Math.round(150 + 65 * hot);
      d[o + 2] = Math.round(55 + 85 * hot);
      d[o + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const CLOUD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CLOUD_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 4.1);
    a *= 0.5;
  }
  return s;
}
void main() {
  vec2 uv = vUv * vec2(1.6, 3.2);
  vec2 drift = vec2(uTime * 0.045, uTime * 0.004);
  float n = fbm(uv * 1.35 + vec2(2.3, 1.1) - drift);
  float n2 = fbm(uv * 3.1 - drift * 1.8 + vec2(-3.1, 2.2));
  float v = n * 0.72 + n2 * 0.28;
  // Weiche, dunkle Wolkenbaender, die langsam ueber die Mondmitte ziehen.
  float band = smoothstep(0.44, 0.66, v);
  vec2 c = vUv - 0.5;
  float edge = 1.0 - smoothstep(0.30, 0.49, length(c * vec2(1.15, 1.0)));
  vec3 dark = vec3(0.022, 0.032, 0.048);
  vec3 lit = vec3(0.115, 0.155, 0.215);
  vec3 col = mix(dark, lit, smoothstep(0.46, 0.74, n2) * 0.85);
  gl_FragColor = vec4(col, band * edge * 0.78);
}
`;

interface CrowRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  loaded: boolean;
}

export interface TitleDressing {
  readonly group: THREE.Group;
  readonly ready: Promise<void>;
  update(elapsedS: number, camera: THREE.Camera, moonDir: THREE.Vector3, anchor: { x: number; z: number }): TitleEventState;
  dispose(): void;
}

export function createTitleDressing(scene: THREE.Scene, anchor: { x: number; z: number }): TitleDressing {
  const group = new THREE.Group();
  group.name = "title-dressing";
  group.visible = false;
  scene.add(group);

  const loader = new GLTFLoader();
  const loads: Promise<void>[] = [];
  const loadGltf = (url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null> =>
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
        return r.arrayBuffer();
      })
      .then((buf) => loader.parseAsync(buf, ""))
      .then((g) => ({ scene: g.scene, animations: g.animations ?? [] }))
      .catch(() => null);
  const loadGlb = (url: string): Promise<THREE.Group | null> => loadGltf(url).then((g) => g?.scene ?? null);

  // --- Vordergrund: Grabsteine + Gras ---------------------------------------
  const prepProp = (root: THREE.Group, darken = 1): void => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const raw of mats) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || !mat.isMeshStandardMaterial) continue;
        if (darken !== 1) mat.color.multiplyScalar(darken);
        if (mat.transparent || mat.alphaTest > 0) {
          mat.depthWrite = false;
        }
        mat.envMapIntensity = 0.5;
      }
    });
  };

  for (const g of TITLE_DRESSING.graves) {
    loads.push(
      loadGlb(g.file).then((root) => {
        if (!root) return;
        prepProp(root, 0.32);
        root.position.set(anchor.x + g.x, heightNearest(anchor.x + g.x, anchor.z + g.z), anchor.z + g.z);
        root.rotation.y = g.rotY;
        root.scale.setScalar(g.scale);
        root.name = "title-foreground-grave";
        group.add(root);
      }),
    );
  }

  // Gras: je Datei einmal laden, dann als Mesh-Klone teilen (wenig Speicher).
  const grassFiles = [...new Set(TITLE_DRESSING.grass.map((g) => g.file))];
  const grassCache = new Map<string, THREE.Group>();
  loads.push(
    Promise.all(grassFiles.map(async (f) => {
      const root = await loadGlb(f);
      if (root) grassCache.set(f, root);
    })).then(() => {
      for (const g of TITLE_DRESSING.grass) {
        const src = grassCache.get(g.file);
        if (!src) continue;
        const inst = src.clone(true);
        prepProp(inst, 0.34);
        const wx = anchor.x + g.x;
        const wz = anchor.z + g.z;
        inst.position.set(wx, heightNearest(wx, wz), wz);
        inst.rotation.y = g.r;
        inst.scale.setScalar(g.s);
        inst.name = "title-foreground-grass";
        group.add(inst);
      }
    }),
  );

  // --- Himmel: kahler Ast vor dem Mond --------------------------------------
  const prepBranch = (root: THREE.Group, darken: number): void => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const raw of mats) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (mat && mat.isMeshStandardMaterial) {
          mat.color.multiplyScalar(darken);
          mat.envMapIntensity = 0.25;
        }
      }
    });
  };
  loads.push(
    loadGlb("/v2/props-v3/eiche-a-mittel.glb").then((root) => {
      if (!root) return;
      prepBranch(root, 0.30);
      const t = TITLE_DRESSING.tree;
      const wx = anchor.x + t.x;
      const wz = anchor.z + t.z;
      root.position.set(wx, heightNearest(wx, wz), wz);
      root.rotation.y = t.rotY;
      root.scale.setScalar(t.scale);
      root.name = "title-moon-tree";
      group.add(root);
    }),
  );
  loads.push(
    loadGlb(TITLE_DRESSING.moonBranch.file).then((root) => {
      if (!root) return;
      prepBranch(root, 0.18);
      const b = TITLE_DRESSING.moonBranch;
      const wx = anchor.x + b.x;
      const wz = anchor.z + b.z;
      root.position.set(wx, heightNearest(wx, wz), wz);
      root.rotation.y = b.rotY;
      root.scale.setScalar(b.scale);
      root.name = "title-moon-branch";
      group.add(root);
    }),
  );

  // Wolkenband vor dem Mond (eigener kleiner Shader, echte Szene).
  const cloudMat = new THREE.ShaderMaterial({
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
  });
  cloudMat.userData.noCurvature = true;
  const cloud = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), cloudMat);
  cloud.name = "title-moon-clouds";
  cloud.renderOrder = -880;
  cloud.frustumCulled = false;
  group.add(cloud);

  // --- Skelette als Umriss im Nebel hinter Mira -----------------------------
  const skelMixers: THREE.AnimationMixer[] = [];
  loads.push(
    loadGltf("/v2/figures3d/skeleton/model.glb").then((gltf) => {
      if (!gltf) return;
      const clip = gltf.animations.find((c) => c.name === "idle") ?? gltf.animations[0];
      for (const sk of TITLE_DRESSING.skeletons) {
        const root = cloneSkeleton(gltf.scene) as THREE.Group;
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = false;
          m.receiveShadow = false;
          m.material = new THREE.MeshBasicMaterial({ color: 0x181512, fog: true });
        });
        const wx = anchor.x + sk.dx;
        const wz = anchor.z + sk.dz;
        root.position.set(wx, heightNearest(wx, wz), wz);
        root.rotation.y = sk.rotY;
        root.scale.setScalar(sk.scale);
        root.name = "title-skeleton-silhouette";
        group.add(root);
        if (clip) {
          const mixer = new THREE.AnimationMixer(root);
          mixer.clipAction(clip).play();
          skelMixers.push(mixer);
        }
      }
    }),
  );

  // --- Hintergrund-Ereignisse ----------------------------------------------
  const glowTex = makeGlowTexture();
  const chapelGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffc27a, blending: THREE.AdditiveBlending,
    transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false,
  }));
  const cg = TITLE_DRESSING.chapelLight;
  const cwx = anchor.x + cg.dx;
  const cwz = anchor.z + cg.dz;
  const cgy = heightNearest(cwx, cwz);
  chapelGlow.position.set(cwx, cgy + cg.y, cwz);
  chapelGlow.scale.set(2.6, 3.2, 1);
  chapelGlow.renderOrder = 8;
  chapelGlow.visible = false;
  chapelGlow.name = "title-chapel-light";
  group.add(chapelGlow);

  // Zweiter kleiner Lichtschein im Kapellenfenster (Tuer/Bogen).
  const chapelGlow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd7a0, blending: THREE.AdditiveBlending,
    transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false,
  }));
  chapelGlow2.position.set(cwx - 1.15, cgy + 1.85, cwz - 0.1);
  chapelGlow2.scale.set(1.1, 1.45, 1);
  chapelGlow2.renderOrder = 8;
  chapelGlow2.visible = false;
  chapelGlow2.name = "title-chapel-window";
  group.add(chapelGlow2);

  const crowRig: CrowRig = { root: new THREE.Group(), mixer: null, loaded: false };
  crowRig.root.name = "title-crow";
  crowRig.root.visible = false;
  group.add(crowRig.root);
  loads.push(
    loadGltf("/v2/figures3d/crow/model.glb").then((gltf) => {
      if (!gltf) return;
      // Dunkle Silhouette gegen den Nachthimmel, Groesse ~1,05 m Spannweite.
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1e-3);
      const s = 1.05 / maxDim;
      gltf.scene.scale.setScalar(s);
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.receiveShadow = false;
        m.material = new THREE.MeshBasicMaterial({ color: 0x030408, fog: false });
      });
      crowRig.root.add(gltf.scene);
      crowRig.loaded = true;
      const clip = gltf.animations.find((c) => c.name === "attack") ?? gltf.animations[0];
      if (clip) {
        crowRig.mixer = new THREE.AnimationMixer(gltf.scene);
        crowRig.mixer.clipAction(clip).play();
      }
    }),
  );

  const ready = Promise.allSettled(loads).then(() => undefined);
  const moonDirScratch = new THREE.Vector3();
  const forwardScratch = new THREE.Vector3();

  return {
    group,
    ready,
    update(elapsedS: number, camera: THREE.Camera, moonDir: THREE.Vector3, a: { x: number; z: number }): TitleEventState {
      group.visible = true;
      const ev = titleEventState(elapsedS);
      for (const m of skelMixers) m.update(0.016);
      // Wolkenband: 255 m vor der Kamera, direkt vor dem Titelmond.
      moonDirScratch.copy(moonDir).normalize();
      cloud.position.copy(camera.position).addScaledVector(moonDirScratch, 255);
      cloud.quaternion.copy(camera.quaternion);
      cloudMat.uniforms.uTime.value = elapsedS;
      void forwardScratch;

      // Kapellenlicht.
      chapelGlow.visible = ev.chapel > 0.002;
      chapelGlow2.visible = ev.chapel > 0.002;
      if (chapelGlow.visible) {
        const f = 0.82 + 0.18 * Math.sin(elapsedS * 11.3 + 0.6) * Math.sin(elapsedS * 4.3);
        (chapelGlow.material as THREE.SpriteMaterial).opacity = 0.82 * ev.chapel * f;
        (chapelGlow2.material as THREE.SpriteMaterial).opacity = 0.70 * ev.chapel * (1.6 - f);
        const sc = 1 + 0.14 * ev.chapel * f;
        chapelGlow.scale.set(2.4 * sc, 3.0 * sc, 1);
      }

      // Kraehe: vom Ast ueber den Himmel, dunkle Silhouette.
      const crowActive = ev.crow > 0 && crowRig.loaded;
      crowRig.root.visible = crowActive;
      if (crowActive) {
        const p = Math.max(0, Math.min(1, ev.crow));
        const e = p * p * (3 - 2 * p);
        const s0 = TITLE_DRESSING.crowStart;
        const e0 = TITLE_DRESSING.crowEnd;
        const x = a.x + s0.dx + (e0.dx - s0.dx) * e;
        const z = a.z + s0.dz + (e0.dz - s0.dz) * e;
        const y = s0.dy + (e0.dy - s0.dy) * e + Math.sin(p * Math.PI * 3.0) * 0.35;
        crowRig.root.position.set(x, y, z);
        const dx = (e0.dx - s0.dx);
        const dz = (e0.dz - s0.dz);
        crowRig.root.rotation.set(-0.18, Math.atan2(dx, dz), 0.15 * Math.sin(p * Math.PI * 2));
        crowRig.root.scale.setScalar(1 + 0.15 * Math.sin(p * Math.PI));
        if (crowRig.mixer) crowRig.mixer.update(0.14);
      }
      return ev;
    },
    dispose(): void {
      group.visible = false;
      chapelGlow.visible = false;
      chapelGlow2.visible = false;
      crowRig.root.visible = false;
    },
  };
}
