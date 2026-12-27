/**
 * MENUES K514: Titelbild wie ein Filmplakat (feste 3D-Kamera, nur Titel).
 *
 * Das Spiel behaelt seine freigegebene Kamera (dist 17 m, tilt 50 Grad,
 * fov 45, lift 0,6). Nur im Zustand "title" gilt diese eigene, feste Kamera:
 *  - Augenhoehe 1,35 m ueber Grund (1,2-1,8 m), fov 45,
 *  - Mira rechts im rechten Drittel (ca. 68,5 % Bildbreite), ca. 49 % der
 *    Bildhoehe, Dreiviertelansicht mit Laterne in der Hand,
 *  - Himmel mit Mond (8,5 % Bildhoehe) links oben hinter kahlen Aesten,
 *    Wolken ziehen langsam davor; Horizont bei ca. 40 % (Himmel 30-40 %),
 *  - drei Tiefenschichten: Vordergrund (Grabsteine/Gras, titleDressing),
 *    Mitte Mira und Weg, hinten Kapelle und Mauer im Nebel,
 *  - Leben: Mantel/Haar im Wind, Laterne schwingt und flackert, Nebel zieht,
 *    alle 10 s ein Hintergrund-Ereignis (Kapellenlicht / Kraehe).
 * Beim Verlassen des Titels werden Nebel, Blickrichtung und Buehne
 * zurueckgesetzt; die Spielkamera bleibt unveraendert.
 */
import * as THREE from "three";
import type { AppContext } from "../render3d/app/context";
import { cullOrtFieldFar } from "../render3d/gameCull";
import { heightNearest } from "../render3d/worldfield";
import { updateBodenNebelState } from "../render3d/nebel/bodenNebel";
import type { FlowState } from "./flow3d";
import { createTitleDressing, type TitleEventState } from "./titleDressing";

export const TITLE_CAM_EYE_HEIGHT_M = 1.2;
export const TITLE_CAM_FOV = 45;
/** Kamera steht suedwestlich von Mira (Weltversatz: +x = westlich, -z = suedlich). */
export const TITLE_CAM_OFFSET = { x: 1.0, z: -4.0 } as const;
/** Horizontlinie im Bild (Anteil von oben): 0,42 -> Himmel 30-40 %. */
export const TITLE_CAM_HORIZON_FRAC = 0.42;
/** Mira-Mitte im rechten Drittel (Anteil der Bildbreite). */
export const TITLE_MIRA_SCREEN_X = 0.685;
/** Titel-Mond: links oben (Bearing -12 Grad, Elevation 12 Grad) und 8,5 % Bildhoehe. */
export const TITLE_MOON_DIR = { x: 0.204, y: 0.208, z: 0.957 } as const;
export const TITLE_MOON_IMAGE_FRAC = 0.085;
/** Titel-Nebel: Vordergrund scharf, Kapelle/Mauer im Dunst. */
export const TITLE_CINE_FOG_NEAR_M = 3;
export const TITLE_CINE_FOG_FAR_M = 44;
/** Dreiviertelansicht: Mira um 0,55 rad aus der Kameralinie gedreht. */
export const TITLE_MIRA_FACING_OFFSET = -0.55;

export interface TitleVec3 {
  x: number;
  y: number;
  z: number;
}

export interface TitlePose {
  eye: TitleVec3;
  target: TitleVec3;
  fov: number;
  yaw: number;
  pitch: number;
}

const DEG = Math.PI / 180;

/** Bearing (Bogenmass) eines Weltvektors, 0 = Norden (+z), positiv = Bildrechts (-x). */
export function titleBearing(dx: number, dz: number): number {
  return Math.atan2(-dx, dz);
}

/** Kamerapose nur aus Anker, Seitenverhaeltnis und Bodenhoehe (rein, testbar). */
export function titleCameraPose(
  anchor: { x: number; z: number },
  aspect: number,
  cameraGroundY = 0,
): TitlePose {
  const a = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 1.6;
  const eye: TitleVec3 = {
    x: anchor.x + TITLE_CAM_OFFSET.x,
    y: cameraGroundY + TITLE_CAM_EYE_HEIGHT_M,
    z: anchor.z + TITLE_CAM_OFFSET.z,
  };
  const bMira = titleBearing(anchor.x - eye.x, anchor.z - eye.z);
  const halfTan = Math.tan((TITLE_CAM_FOV * DEG) / 2);
  const angleRight = Math.atan((2 * TITLE_MIRA_SCREEN_X - 1) * halfTan * a);
  const yaw = bMira - angleRight;
  const pitch = (TITLE_CAM_HORIZON_FRAC - 0.5) * TITLE_CAM_FOV * DEG;
  const cp = Math.cos(pitch);
  const fx = -Math.sin(yaw) * cp;
  const fy = Math.sin(pitch);
  const fz = Math.cos(yaw) * cp;
  const target: TitleVec3 = { x: eye.x + fx * 10, y: eye.y + fy * 10, z: eye.z + fz * 10 };
  return { eye, target, fov: TITLE_CAM_FOV, yaw, pitch };
}

/** Dreiviertel-Blickwinkel Miras zur Kamera (Modellfront = +z). */
export function titleMiraFacing(anchor: { x: number; z: number }): number {
  const dx = TITLE_CAM_OFFSET.x;
  const dz = TITLE_CAM_OFFSET.z;
  return Math.atan2(dx, dz) + TITLE_MIRA_FACING_OFFSET;
}

function makeWarmGlowTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.4);
      const hot = Math.max(0, 1 - r * 1.5);
      const o = (y * S + x) * 4;
      d[o] = 255;
      d[o + 1] = Math.round(145 + 75 * hot);
      d[o + 2] = Math.round(50 + 90 * hot);
      d[o + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface TitleCine {
  /** Wendet die Titel-Kamera an (state === "title") oder stellt den Normalzustand her. */
  update(state: FlowState, ctx: AppContext): void;
  elapsedS(): number;
  eventState(): TitleEventState;
  /** Wartet auf das optionale Vordergrund-/Himmel-Requisit (fuer Belege). */
  dressingReady(): Promise<void>;
}

export function createTitleCine(ctx: AppContext): TitleCine {
  const anchor = { x: ctx.anchor.x, z: ctx.anchor.z };
  let elapsed = 0;
  let lastNow = -1;
  let activePrev = false;
  let savedFog: { near: number; far: number } | null = null;
  let dressing: ReturnType<typeof createTitleDressing> | null = null;
  let event: TitleEventState = { chapel: 0, crow: 0, active: "none", ageS: 0 };
  const poseScratch = { eye: new THREE.Vector3(), target: new THREE.Vector3() };
  const moonDir = new THREE.Vector3(TITLE_MOON_DIR.x, TITLE_MOON_DIR.y, TITLE_MOON_DIR.z).normalize();
  const fwd = new THREE.Vector3();
  const lanternPos = new THREE.Vector3();
  const qDelta = new THREE.Quaternion();
  const eDelta = new THREE.Euler();
  let glow: THREE.Sprite | null = null;
  let lanternBone: THREE.Object3D | null = null;
  let cloakA: THREE.Object3D | null = null;
  let cloakB: THREE.Object3D | null = null;
  let headBone: THREE.Object3D | null = null;
  let neckBone: THREE.Object3D | null = null;
  let bonesFrom: THREE.Object3D | null = null;
  const dimmedSprites: Array<{ sprite: THREE.Sprite; color: THREE.Color; sx: number; sy: number }> = [];
  const tintedMats: Array<{ mat: THREE.MeshStandardMaterial; color: THREE.Color }> = [];

  const dimBackgroundLanterns = (c: AppContext): void => {
    if (dimmedSprites.length > 0) return;
    const dg = c.world?.ortField?.detailsGroup as THREE.Group | undefined;
    if (!dg) return;
    dg.traverse((o) => {
      const sp = o as THREE.Sprite;
      if (!sp.isSprite) return;
      const m = sp.material as THREE.SpriteMaterial;
      if (!m || !m.color) return;
      if (m.color.r > 0.55 && m.color.r > m.color.b * 1.6 && sp.scale.x >= 0.8) {
        dimmedSprites.push({ sprite: sp, color: m.color.clone(), sx: sp.scale.x, sy: sp.scale.y });
        m.color.multiplyScalar(0.34);
        sp.scale.set(sp.scale.x * 0.55, sp.scale.y * 0.55, 1);
      }
    });
  };

  const restoreBackgroundLanterns = (): void => {
    for (const d of dimmedSprites) {
      const m = d.sprite.material as THREE.SpriteMaterial;
      if (m?.color) m.color.copy(d.color);
      d.sprite.scale.set(d.sx, d.sy, 1);
    }
    dimmedSprites.length = 0;
  };

  /** K509-Fallback, falls der KAMERA-Mantel noch nicht eingemergt ist:
   *  Titel-Mantel dunkel halten (0,08-0,25), sobald K509 da ist unberuehrt. */
  const tintTitleCoat = (c: AppContext): void => {
    if (tintedMats.length > 0) return;
    const hero = c.figures?.figureHero3d;
    const root = hero?.group?.getObjectByName?.("fig3d-mira") as THREE.Object3D | undefined;
    if (!root) return;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const raw of mats) {
        const mat = raw as THREE.MeshStandardMaterial;
        if (!mat || mat.userData?.lfHeroBody !== true) continue;
        if (mat.userData?.lfHeroLocalScale !== undefined) continue; // K509 aktiv
        tintedMats.push({ mat, color: mat.color.clone() });
        mat.color.multiplyScalar(0.13);
        mat.needsUpdate = true;
      }
    });
  };

  const restoreTitleCoat = (): void => {
    for (const t of tintedMats) {
      t.mat.color.copy(t.color);
      t.mat.needsUpdate = true;
    }
    tintedMats.length = 0;
  };

  const restoreFog = (): void => {
    const fog = ctx.scene.fog as THREE.Fog | null;
    if (fog && (fog as unknown as { isFog?: boolean }).isFog && savedFog) {
      fog.near = savedFog.near;
      fog.far = savedFog.far;
    }
    savedFog = null;
  };

  const ensureGlow = (): THREE.Sprite => {
    if (glow) return glow;
    glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeWarmGlowTexture(),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }));
    glow.name = "title-lantern-glow";
    glow.scale.set(0.36, 0.36, 1);
    glow.renderOrder = 7;
    glow.visible = false;
    ctx.scene.add(glow);
    return glow;
  };

  const findBones = (root: THREE.Object3D): void => {
    if (bonesFrom === root) return;
    bonesFrom = root;
    lanternBone = root.getObjectByName("lantern") ?? null;
    cloakA = root.getObjectByName("cloak_a") ?? null;
    cloakB = root.getObjectByName("cloak_b") ?? null;
    headBone = root.getObjectByName("head") ?? null;
    neckBone = root.getObjectByName("neck") ?? null;
  };

  const applyWind = (root: THREE.Object3D, t: number): void => {
    findBones(root);
    const addRot = (bone: THREE.Object3D | null, rx: number, ry: number, rz: number): void => {
      if (!bone) return;
      eDelta.set(rx, ry, rz, "XYZ");
      qDelta.setFromEuler(eDelta);
      bone.quaternion.multiply(qDelta);
    };
    // Mantel: zwei Knochen, weicher Wind mit Boeen.
    const gust = 0.72 + 0.28 * Math.sin(t * 0.47) + 0.16 * Math.sin(t * 1.13 + 0.8);
    addRot(cloakA, 0.13 * gust + 0.06 * Math.sin(t * 2.1), 0.03 * Math.sin(t * 1.3 + 0.4), 0.06 * Math.sin(t * 1.7 + 2.0));
    addRot(cloakB, 0.18 * gust + 0.08 * Math.sin(t * 2.6 + 0.5), 0.04 * Math.sin(t * 1.6 + 1.1), 0.08 * Math.sin(t * 2.0 + 1.0));
    // Haar folgt Kopf/Nacken mit minimalem Windschwingen.
    addRot(headBone, 0.018 * Math.sin(t * 1.4 + 0.2), 0.030 * Math.sin(t * 0.9 + 0.6), 0.016 * Math.sin(t * 1.8));
    addRot(neckBone, 0.010 * Math.sin(t * 1.1 + 0.9), 0.018 * Math.sin(t * 0.8), 0.008 * Math.sin(t * 1.5 + 1.2));
    // Laterne schwingt sanft am Handknochen.
    addRot(lanternBone, 0.13 * Math.sin(t * 2.35) + 0.05 * Math.sin(t * 4.1 + 0.7), 0, 0.11 * Math.sin(t * 1.9 + 0.4));
  };

  if (typeof window !== "undefined") {
    (window as unknown as { __lfTitle?: unknown }).__lfTitle = {
      durationS: 0,
      elapsedS: () => elapsed,
      eventState: () => event,
      moonDir: TITLE_MOON_DIR,
      eyeHeightM: TITLE_CAM_EYE_HEIGHT_M,
      fov: TITLE_CAM_FOV,
      horizonFrac: TITLE_CAM_HORIZON_FRAC,
      miraScreenX: TITLE_MIRA_SCREEN_X,
      moonImageFrac: TITLE_MOON_IMAGE_FRAC,
      dressingReady: () => (dressing ? dressing.ready : Promise.resolve()),
      debug: () => {
        const cam = ctx.camera;
        return {
          eye: { x: cam.position.x, y: cam.position.y, z: cam.position.z },
          aspect: cam.aspect,
          fov: cam.fov,
          event,
          moonVisible: !!(ctx.cameraRig && ctx.cameraRig.moon.visible),
        };
      },
    };
  }

  return {
    elapsedS: () => elapsed,
    eventState: () => event,
    dressingReady: () => (dressing ? dressing.ready : Promise.resolve()),
    update(state: FlowState, c: AppContext): void {
      if (state !== "title") {
        if (activePrev) {
          restoreFog();
          if (c.figures?.figure3d?.group) c.figures.figure3d.group.visible = true;
          if (c.figures?.figureBoss3d?.group) c.figures.figureBoss3d.group.visible = true;
          if (c.figures?.billboards?.mesh) c.figures.billboards.mesh.visible = true;
          if (c.figures?.billboards?.shadows) c.figures.billboards.shadows.visible = true;
          c.figures?.figureHero3d?.setFacing?.(null);
          restoreBackgroundLanterns();
          restoreTitleCoat();
          dressing?.dispose();
          if (glow) glow.visible = false;
        }
        activePrev = false;
        lastNow = -1;
        return;
      }
      const now = c.frame?.now ?? (typeof performance !== "undefined" ? performance.now() : 0);
      if (!activePrev) {
        elapsed = 0;
        lastNow = now;
        activePrev = true;
        const fog = c.scene.fog as THREE.Fog | null;
        if (fog && (fog as unknown as { isFog?: boolean }).isFog) {
          savedFog = { near: fog.near, far: fog.far };
        }
        if (!dressing) dressing = createTitleDressing(c.scene, anchor);
        dressing.group.visible = true;
        bonesFrom = null;
        dimBackgroundLanterns(c);
        tintTitleCoat(c);
      } else if (lastNow >= 0) {
        elapsed += Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
      }

      const camera = c.camera;
      const lowRes = c.lowRes;
      const aspect = lowRes.w / Math.max(1, lowRes.h);
      const camGroundY = heightNearest(anchor.x + TITLE_CAM_OFFSET.x, anchor.z + TITLE_CAM_OFFSET.z);
      const pose = titleCameraPose(anchor, aspect, camGroundY);
      poseScratch.eye.set(pose.eye.x, pose.eye.y, pose.eye.z);
      poseScratch.target.set(pose.target.x, pose.target.y, pose.target.z);
      camera.position.copy(poseScratch.eye);
      camera.fov = pose.fov;
      camera.aspect = aspect;
      camera.near = 0.2;
      camera.far = 320;
      camera.updateProjectionMatrix();
      camera.lookAt(poseScratch.target);
      camera.updateMatrixWorld();

      const fog = c.scene.fog as THREE.Fog | null;
      if (fog && (fog as unknown as { isFog?: boolean }).isFog) {
        fog.near = TITLE_CINE_FOG_NEAR_M;
        fog.far = TITLE_CINE_FOG_FAR_M;
      }

      const rig = c.cameraRig;
      if (rig) {
        rig.group.visible = true;
        // Wolken im Himmel langsam ziehen lassen (Titelzeit statt pausierter Simzeit).
        rig.update(camera, elapsed, c.scene.fog?.color);
        // Titelmond: eigene Richtung (links oben), Groesse 8,5 % Bildhoehe.
        const sky = rig.group.getObjectByName("sky-dome") as THREE.Mesh | undefined;
        const skyMat = sky?.material as THREE.ShaderMaterial | undefined;
        if (skyMat?.uniforms?.uMoonDir) skyMat.uniforms.uMoonDir.value.copy(moonDir);
        camera.getWorldDirection(fwd);
        const p11 = camera.projectionMatrix.elements[5];
        const depth = Math.max(1, 270 * Math.max(0.05, moonDir.dot(fwd)));
        const quadH = (2 * TITLE_MOON_IMAGE_FRAC * depth) / (Math.max(1e-4, p11) * 0.56);
        rig.moon.position.copy(moonDir).multiplyScalar(270);
        rig.moon.quaternion.copy(camera.quaternion);
        rig.moon.scale.set(quadH, quadH, 1);
        rig.moon.visible = true;
      }

      // Titel ist eine reine Szene: die beim Start vorbereitete Gegnergruppe
      // nicht eingefroren im Bild stehen lassen (im Spiel sofort wieder sichtbar).
      if (c.figures?.figure3d?.group) c.figures.figure3d.group.visible = false;
      if (c.figures?.figureBoss3d?.group) c.figures.figureBoss3d.group.visible = false;
      if (c.figures?.billboards?.mesh) c.figures.billboards.mesh.visible = false;
      if (c.figures?.billboards?.shadows) c.figures.billboards.shadows.visible = false;

      const hero = c.figures?.figureHero3d;
      if (hero && hero.id !== "mira" && hero.setHero) hero.setHero("mira");
      c.figures?.heroLayer?.setHero?.("mira");
      const lights = c.lighting?.lights;
      if (hero?.update) {
        hero.setFacing?.(titleMiraFacing(anchor));
        const view = c.source.view as { playerX: number; playerZ: number; playerDirX: number; playerDirZ: number };
        void view;
        hero.update({
          playerX: anchor.x,
          playerZ: anchor.z,
          playerDirX: 0,
          playerDirZ: 0,
          time: elapsed + 1.0,
        }, lights?.lantern?.position ?? lanternPos);
        const heroRoot = hero.group.getObjectByName("fig3d-mira") ?? hero.group;
        applyWind(heroRoot, elapsed);
        heroRoot.updateMatrixWorld(true);
        findBones(heroRoot);
        if (lanternBone) lanternBone.getWorldPosition(lanternPos);
        else lanternPos.set(anchor.x, camGroundY + 1.05, anchor.z);
      } else {
        lanternPos.set(anchor.x, camGroundY + 1.05, anchor.z);
      }

      // Laterne in der Hand: hellster warmer Punkt, schwingt und flackert.
      const flick = 1 + 0.11 * Math.sin(elapsed * 7.3) + 0.06 * Math.sin(elapsed * 13.1 + 1.7) + 0.04 * Math.sin(elapsed * 23.7);
      if (lights) {
        lights.lantern.position.copy(lanternPos);
        lights.lantern.intensity *= 1.25 * flick;
        if (lights.lanternShadow) lights.lanternShadow.intensity *= 1.25 * flick;
      }
      const g = ensureGlow();
      g.visible = true;
      g.position.copy(lanternPos);
      (g.material as THREE.SpriteMaterial).opacity = Math.min(1, 1.0 * flick);
      (g.material as THREE.SpriteMaterial).color.setRGB(1.0, 0.74, 0.42);
      const gs = 0.52 * (0.92 + 0.12 * flick);
      g.scale.set(gs, gs, 1);
      if (elapsed > 0.05 && dimmedSprites.length === 0) dimBackgroundLanterns(c);
      if (elapsed > 0.05 && tintedMats.length === 0) tintTitleCoat(c);

      // Nebel zieht (Bodennebelzeit auf Titelzeit statt pausierter Simzeit).
      if (lights) {
        updateBodenNebelState(anchor.x, anchor.z, elapsed, {
          x: lanternPos.x,
          y: lanternPos.y,
          z: lanternPos.z,
          intensity: lights.lantern.intensity,
        });
      }

      if (dressing) event = dressing.update(elapsed, camera, moonDir, anchor);
      else event = { chapel: 0, crow: 0, active: "none", ageS: 0 };

      const moonCam = c.lighting?.lights?.moon?.shadow?.camera as THREE.PerspectiveCamera | undefined;
      if (moonCam && (moonCam.layers.mask & 4) === 0) moonCam.layers.enable(2);
      if (c.world?.ortField) cullOrtFieldFar(c.world.ortField, camera, 48, false);
      c.world?.world?.setBackdropMode?.("reference");
    },
  };
}
