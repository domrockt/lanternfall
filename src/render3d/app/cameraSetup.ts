/** Kamera-Rig, Spiel-/Sight-Kamera und Mock-Spielerbewegung. */
import * as THREE from "three";
import type { AppContext } from "./context";
import {
  CAM_SETUP, GAME_CAM_SPEC, sightLookAtY, sightCloseupAnchor, sightLookAtForCamera,
  sightCloseupFocusY, sightCloseupDolly, sightHideHeroEnabled, sightHeroVisibleForCamera,
  resolveSightLookAtFromStatus, sightAnchorIdFromParam, resolveSightAnchorFromAnchors,
  type CamName,
} from "./shared";
import { createCameraRig } from "../cameraRig";
import { applyGameCamera, effectiveFovDeg } from "../gameCamera";
import { GAME_CAM_FAR_M } from "../cameraSpec";
import { cullOrtFieldFar } from "../gameCull";
import { heightNearest } from "../worldfield";
import { wispRuinAnchors } from "../details";
import { createForegroundFade } from "../foregroundFade";
import { setViewAspect } from "../viewField";

export function createCameraSetup(ctx: AppContext) {
  const { profile, q, scene, camera, sim, lowRes } = ctx;
  const cameraRig = createCameraRig({ tablet: profile.tablet });
  scene.add(cameraRig.group);
  ctx.cameraRig = cameraRig;
  const foregroundFade = createForegroundFade(scene);

  let camName: CamName = "game";
  let pose: { x: number; z: number } | null = null;
  let walk: { t0: number; seconds: number } | null = null;
  const WALK_LEG_M = 5;
  let sightLookAtName: string | null = q.get("sightLookAt");
  let sightLookAtTarget: { name: string; x: number; z: number; heightM: number | null } | null = null;
  let sightAnchorId = sightAnchorIdFromParam(q.get("sightAnchor"));
  let sightHideHero = sightHideHeroEnabled(q.get("sightHideHero"), ctx.options.sightHideHero);
  const numParam = (v: string | null): number | null => {
    if (v === null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  let sightFocusY: number | null = numParam(q.get("sightFocusY"));
  let sightDollyM: number | null = numParam(q.get("sightDolly"));
  const camAnchorScratch = { x: 0, z: 0, fromProp: false };
  // Dezenter Vorausblick der Spielkamera in Laufrichtung (max 1,5 m, weich).
  let camLeadX = 0, camLeadZ = 0, camLeadLastT = -1, camLeadLastPx = 0, camLeadLastPz = 0;

  function attachProps(props: any, view: any): void {
    void props.ready.then(() => {
      if (sightAnchorId) {
        sightLookAtTarget = resolveSightAnchorFromAnchors(sightAnchorId, wispRuinAnchors(), props.status.loaded);
        if (!sightLookAtTarget) {
          console.warn(`[lf3d] ?sightAnchor=${sightAnchorId} unbekannt — Default-Pfad (Spieler-Pose)`);
          sightAnchorId = null;
        }
        return;
      }
      if (sightLookAtName) {
        sightLookAtTarget = resolveSightLookAtFromStatus(sightLookAtName, props.status, { x: view.playerX, z: view.playerZ });
        if (!sightLookAtTarget) {
          console.warn(`[lf3d] ?sightLookAt=${sightLookAtName} unbekannt — Default-Pfad (Spieler-Pose)`);
        }
      }
    });
  }

  function applyMockPlayer(now: number, dt: number, view: any, anchor: { x: number; z: number }): void {
    const injected = ctx.injected;
    if (injected) return;
    if (walk) {
      const wt = (now - walk.t0) / 1000;
      const leg = ((Math.floor(wt / (walk.seconds / 4)) % 4) + 4) % 4;
      const frac = (wt / (walk.seconds / 4)) % 1;
      const dirs: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      const [dx, dz] = dirs[leg];
      view.playerX += dx * WALK_LEG_M * dt / (walk.seconds / 4);
      view.playerZ += dz * WALK_LEG_M * dt / (walk.seconds / 4);
      void frac;
    } else if (pose) {
      view.playerX = pose.x;
      view.playerZ = pose.z;
    } else {
      const tSec = view.time;
      view.playerX = anchor.x + Math.sin(tSec * 0.12) * 6;
      view.playerZ = anchor.z + Math.cos(tSec * 0.12) * 6;
    }
  }

  function update(dt: number): void {
    const world = ctx.world?.world;
    const setup = CAM_SETUP[camName];
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    if (camName === "game") {
      // Vorausblick in Laufrichtung: weich, hoechstens 1,5 m (Spielbarkeit bei
      // flacher Kamera, Kamera-Werte selbst unveraendert).
      const dtLead = camLeadLastT < 0 ? 0 : Math.min(0.1, Math.max(0, tSec - camLeadLastT));
      if (dtLead > 0) {
        const vx = (sim.playerX - camLeadLastPx) / dtLead;
        const vz = (sim.playerZ - camLeadLastPz) / dtLead;
        const tx = Math.max(-1.5, Math.min(1.5, vx * 0.22));
        const tz = Math.max(-1.5, Math.min(1.5, vz * 0.22));
        const k = 1 - Math.exp(-dtLead * 4.0);
        camLeadX += (tx - camLeadX) * k;
        camLeadZ += (tz - camLeadZ) * k;
        const len = Math.hypot(camLeadX, camLeadZ);
        if (len > 1.5) { camLeadX *= 1.5 / len; camLeadZ *= 1.5 / len; }
      }
      camLeadLastT = tSec; camLeadLastPx = sim.playerX; camLeadLastPz = sim.playerZ;
      sightCloseupAnchor(sim.playerX + camLeadX, sim.playerZ + camLeadZ, null, camAnchorScratch);
      const groundY = heightNearest(camAnchorScratch.x, camAnchorScratch.z);
      const aspect = lowRes.w / Math.max(1, lowRes.h);
      setViewAspect(aspect);
      const fovEff = effectiveFovDeg(GAME_CAM_SPEC);
      const texel = (2 * GAME_CAM_SPEC.dist * Math.tan((fovEff * Math.PI) / 360)) / lowRes.h;
      const sx = Math.round(camAnchorScratch.x / texel) * texel;
      const sz = Math.round(camAnchorScratch.z / texel) * texel;
      applyGameCamera(camera, sx, sz, groundY, GAME_CAM_SPEC, aspect);
    } else if (setup.eye && setup.target) {
      camera.fov = setup.fov;
      camera.updateProjectionMatrix();
      camera.position.set(...setup.eye);
      camera.lookAt(...setup.target);
    } else {
      const lookProp = sightLookAtForCamera(camName, sightLookAtTarget);
      sightCloseupAnchor(sim.playerX, sim.playerZ, lookProp, camAnchorScratch);
      const groundY = heightNearest(camAnchorScratch.x, camAnchorScratch.z);
      const tilt = ((setup.tiltDeg ?? 50) * Math.PI) / 180;
      const dist = setup.dist ?? 14;
      const eyeDist = sightCloseupDolly(camName === "closeup" ? sightDollyM : null, dist);
      const focusY = camName === "closeup" ? sightFocusY : null;
      const texel = (2 * dist * Math.tan((setup.fov * Math.PI) / 360)) / lowRes.h;
      const sx = Math.round(camAnchorScratch.x / texel) * texel;
      const sz = Math.round(camAnchorScratch.z / texel) * texel;
      camera.position.set(sx, groundY + Math.sin(tilt) * eyeDist, sz - Math.cos(tilt) * eyeDist);
      camera.fov = setup.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(sx, groundY + sightLookAtY(lookProp?.heightM, sightCloseupFocusY(focusY, setup.lift ?? 0.6)), sz);
    }
    world?.setBackdropMode(camName === "game" ? "game" : camName === "overview" ? "overview" : "reference");
    cameraRig.update(camera, tSec, scene.fog?.color);
    // K178: Himmel/Mond und ferne Ort-Kacheln im Spiel nicht zeichnen
    // (Menue/andere Kameras behalten sie).
    const gameMode = camName === "game";
    cameraRig.group.visible = !gameMode;
    const moonCam = ctx.lighting?.lights?.moon?.shadow?.camera as THREE.PerspectiveCamera | undefined;
    if (moonCam && (moonCam.layers.mask & 4) === 0) moonCam.layers.enable(2);
    if (ctx.world?.ortField) cullOrtFieldFar(ctx.world.ortField, camera, GAME_CAM_FAR_M, gameMode);
    foregroundFade.update(camera, sim.playerX, heightNearest(sim.playerX, sim.playerZ), sim.playerZ, dt);
  }

  function updateWorldRim(): void {
    const props = ctx.world?.props;
    if (props) props.updateMoonRim(camera);
  }

  const handle = {
    cameraRig,
    update,
    updateWorldRim,
    applyMockPlayer,
    attachProps,
    get camName() { return camName; },
    get pose() { return pose; },
    get walk() { return walk; },
    get sightLookAtTarget() { return sightLookAtTarget; },
    get sightHideHero() { return sightHideHero; },
    sight: {
      cameras: Object.keys(CAM_SETUP),
      setCamera: (name: string) => {
        if (name in CAM_SETUP) camName = name as CamName;
        return camName;
      },
      setPose: (x: number, z: number) => {
        walk = null;
        pose = { x, z };
      },
      startWalk: (seconds: number) => {
        pose = null;
        walk = { t0: performance.now(), seconds };
      },
      player: () => ({ x: sim.playerX, z: sim.playerZ }),
      setLookAt: (name: string | null) => {
        sightLookAtName = name;
        sightAnchorId = null;
        sightLookAtTarget = name
          ? resolveSightLookAtFromStatus(name, ctx.world.props.status, { x: sim.playerX, z: sim.playerZ })
          : null;
        return sightLookAtTarget;
      },
      lookAt: () => sightLookAtTarget,
      setAnchor: (id: string | null) => {
        sightAnchorId = sightAnchorIdFromParam(id);
        sightLookAtName = null;
        sightLookAtTarget = sightAnchorId
          ? resolveSightAnchorFromAnchors(sightAnchorId, wispRuinAnchors(), ctx.world.props.status.loaded)
          : null;
        return sightLookAtTarget;
      },
      setHideHero: (on: boolean) => {
        sightHideHero = on;
        return sightHideHero;
      },
      hideHero: () => sightHideHero,
      setFocusY: (y: number | null) => {
        sightFocusY = y !== null && Number.isFinite(y) ? y : null;
        return sightFocusY;
      },
      focusY: () => sightFocusY,
      setDolly: (m: number | null) => {
        sightDollyM = m !== null && Number.isFinite(m) && m > 0 ? m : null;
        return sightDollyM;
      },
      dolly: () => sightDollyM,
    },
  };
  ctx.cameraSetup = handle;
  return handle;
}

export const name = "cameraSetup";
export const create = createCameraSetup;
