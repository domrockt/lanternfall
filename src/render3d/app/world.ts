/** Weltfeld, Boden, Details, Requisiten, Gras, Pilze, Nebel, Gluehwuermchen, Landmarken. */
import * as THREE from "three";
import type { AppContext } from "./context";
import {
  WorldField, setGroundReliefEnabled, setHeightOverride, heightNearest,
} from "../worldfield";
import { OrtField } from "../orte/ortField";
import type { OrtDef } from "../orte/types";
import { SIM_BIND_SEED } from "../simSource";
import { GroundPebbleField } from "../groundProps";
import { GrassBushField } from "../bushField";
import { DetailLayer } from "../details";
import { createGrassField, type GrassLantern } from "../grass";
import { MushroomField } from "../mushrooms";
import { MistField, FireflySwarm } from "../mist";
import { LandmarkField } from "../landmarks";
import { createOrteLocken } from "../orte/orteLocken";
import { PondShoreField } from "../pondShore";
import { PropFieldGltf, PROP_BASE_URL, PROP_GLB_BINDINGS, PROP_GLB_EXTRAS } from "../propsGltf";
import { preloadGlbUrl } from "../propsGltf";
import { propGlbPreloadUrls, runPreload } from "./shared";

export function createWorld(ctx: AppContext) {
  const { profile, scene, sim, anchor, injected, isMockSource } = ctx;
  const tabletQuality = profile.tablet;
  const dbg = profile.dbg;
  setGroundReliefEnabled(!tabletQuality);
  // Spur KARTE: fester Ort (Friedhof) statt prozeduraler Welt; ?ort=0 haelt
  // die alte Welt fuer Proben bereit.
  const ortDef = (ctx.ortDef ?? null) as OrtDef | null;
  const ortField = ortDef
    ? new OrtField(ortDef, { seed: ctx.options.seed ?? SIM_BIND_SEED, tablet: tabletQuality })
    : null;
  const pondShore = ortField && ortDef
    ? new PondShoreField(scene, ortDef, (wx, wz) => ortField.heightAt(wx, wz), tabletQuality)
    : null;
  setHeightOverride(ortField ? ortField.heightAt : null);
  const world: WorldField | OrtField = ortField ?? new WorldField(dbg, tabletQuality);
  world.setFineRelief(!tabletQuality);
  const groundProps = new GroundPebbleField(scene, tabletQuality, ortDef, ortField?.heightAt);
  if (dbg === "nopebbles") groundProps.group.visible = false;
  if (dbg === "nopatch") world.setFineRelief(false);
  world.group.name = "world";
  scene.add(world.group);
  if (dbg === "nowater") world.group.children[1].visible = false;
  if (dbg === "noterrain") world.group.children[0].visible = false;
  const details = ortField
    ? {
        group: ortField.detailsGroup,
        update: (camPos: THREE.Vector3, camRight: THREE.Vector3, time: number): void =>
          ortField.updateDetails(camPos, camRight, time),
      }
    : new DetailLayer({ decals: false });
  details.group.name = "details";
  scene.add(details.group);
  if (dbg === "nodetails") details.group.visible = false;

  const propsPreloadState = {
    urls: ortField ? [] : propGlbPreloadUrls(PROP_GLB_BINDINGS, PROP_GLB_EXTRAS, PROP_BASE_URL, tabletQuality, tabletQuality ? "fern" : "near"),
    progress: 0,
    loaded: 0,
    failed: 0,
  };
  const propsPreloadJob = runPreload(propsPreloadState.urls, (url) => preloadGlbUrl(url) as unknown as Promise<Response>, (p) => {
    propsPreloadState.progress = p;
  });
  void propsPreloadJob.then((r) => {
    propsPreloadState.loaded = r.loaded;
    propsPreloadState.failed = r.failed;
  }).catch(() => {});
  const props = ortField
    ? ortField.props
    : new PropFieldGltf(
        injected !== null && !isMockSource ? sim.playerX : anchor.x,
        injected !== null && !isMockSource ? sim.playerZ : anchor.z,
        tabletQuality,
      );
  scene.add(props.group);
  props.group.name = "props";

  const mushrooms = ortField
    ? { group: new THREE.Group(), ready: Promise.resolve(), update: (_px: number, _pz: number, _t: number): void => {} }
    : new MushroomField(scene, tabletQuality);
  const mist = ortField
    ? { group: new THREE.Group(), update: (_px: number, _pz: number, _t: number): void => {} }
    : new MistField(scene, tabletQuality);
  const fireflies = new FireflySwarm(scene, tabletQuality);
  const landmarks = ortField
    ? { group: new THREE.Group(), ready: Promise.resolve(), update: (_t: number): void => {} }
    : new LandmarkField(scene, tabletQuality);
  const grass = createGrassField({
    props: props.status.samples,
    clearing: {
      x: injected !== null && !isMockSource ? sim.playerX : anchor.x,
      z: injected !== null && !isMockSource ? sim.playerZ : anchor.z,
    },
  });
  scene.add(grass.group);
  grass.group.visible = false;
  const grassBushes = ortField
    ? { group: ortField.scatterGroup, ready: ortField.ready, count: 0, update: (): void => {} }
    : new GrassBushField(scene, {
        x: injected !== null && !isMockSource ? sim.playerX : anchor.x,
        z: injected !== null && !isMockSource ? sim.playerZ : anchor.z,
      }, tabletQuality);
  if (dbg === "nograss") grassBushes.group.visible = false;
  let grassBushesVisible = true;
  const grassLamp: GrassLantern = {
    x: ctx.lights.lantern.position.x,
    y: ctx.lights.lantern.position.y,
    z: ctx.lights.lantern.position.z,
    gain: 1,
    radius: 5.6,
  };

  const orteLocken = createOrteLocken(ctx);
  const camRight = new THREE.Vector3();
  const camRightVector = (out: THREE.Vector3) => out.set(1, 0, 0).applyQuaternion(ctx.camera.quaternion);
  // K149: Tablet-Boden nutzt denselben linearen Szenen-Nebel wie PC/Himmel
  // (vorher Palette-blueGrey = ~2x zu hell -> weisses Band am Horizont).
  const tabletGroundFog = (() => {
    if (!tabletQuality || !ortField) return null;
    const mesh = ortField.group.getObjectByName("ort-terrain") as THREE.Mesh | undefined;
    const u = (mesh?.material as THREE.ShaderMaterial | undefined)?.uniforms;
    if (!u?.uFog || !u?.uNightFog) return null;
    return {
      uFog: u.uFog.value as THREE.Vector3,
      uNightFog: u.uNightFog.value as THREE.Vector3,
      uFogNear: u.uFogNear as { value: number } | undefined,
      uFogFar: u.uFogFar as { value: number } | undefined,
    };
  })();
  function update(_dt: number): void {
    const camera = ctx.camera;
    const lights = ctx.lighting.lights;
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    const tWorld = performance.now();
    world.update(camera.position, lights.lantern.position, tSec, sim.playerX, sim.playerZ);
    if (ortField) ortField.updateWaten(sim as unknown as { playerX: number; playerZ: number; count: number; x: Float32Array; z: Float32Array; vx: Float32Array; vz: Float32Array }, tSec);
    if (tabletGroundFog && scene.fog) {
      const fc = scene.fog.color;
      tabletGroundFog.uFog.set(fc.r, fc.g, fc.b);
      tabletGroundFog.uNightFog.set(fc.r, fc.g, fc.b);
      const linearFog = scene.fog as THREE.Fog;
      if (tabletGroundFog.uFogNear !== undefined && typeof linearFog.near === "number") tabletGroundFog.uFogNear.value = linearFog.near;
      if (tabletGroundFog.uFogFar !== undefined && typeof linearFog.far === "number") tabletGroundFog.uFogFar.value = linearFog.far;
    }
    const worldJs = performance.now() - tWorld;
    ctx.metrics.worldAvg = ctx.metrics.worldAvg * 0.95 + worldJs * 0.05;
    if (worldJs > ctx.metrics.worldMax) ctx.metrics.worldMax = worldJs;
    const tDetails = performance.now();
    details.update(camera.position, camRightVector(camRight), tSec);
    const detailsJs = performance.now() - tDetails;
    ctx.metrics.detailsAvg = ctx.metrics.detailsAvg * 0.95 + detailsJs * 0.05;
    if (detailsJs > ctx.metrics.detailsMax) ctx.metrics.detailsMax = detailsJs;
    const lp = lights.lantern.position;
    grassLamp.x = lp.x; grassLamp.y = lp.y; grassLamp.z = lp.z;
    if (grass.group.visible) grass.update(camera.position, tSec, grassLamp);
    grassBushes.group.visible = dbg !== "nograss" && grassBushesVisible;
    mushrooms.update(sim.playerX, sim.playerZ, tSec);
    mist.update(sim.playerX, sim.playerZ, tSec);
    fireflies.update(sim.playerX, sim.playerZ, tSec);
    landmarks?.update(tSec);
    orteLocken.update(tSec);
  }
  function setGrassVisible(v: boolean): boolean {
    grassBushesVisible = v;
    grassBushes.group.visible = v;
    return grassBushes.group.visible;
  }

  const handle = {
    world, ortField, groundProps, details, props, mushrooms, mist, fireflies, landmarks, grass, grassBushes, orteLocken,
    propsPreloadState, update, setGrassVisible,
    get grassVisible() { return grassBushes.group.visible; },
  };
  ctx.world = handle;
  ctx.cameraSetup?.attachProps?.(props, sim);
  return handle;
}

export const name = "world";
export const create = createWorld;
