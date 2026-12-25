/** Ultra-Qualitaetsstufe: buendelt alle eigenen Ultra-Bausteine und haengt sie
 *  ueber kleine Hooks in die bestehende Pipeline (Tablet/PC bleiben unberuehrt). */
import type * as THREE from "three";
import type { AppContext } from "../app/context";
import type { UltraPostHooks } from "../post";
import { parseUltraFeatures, type UltraFeature } from "./ultraConfig";
import { createUltraPost } from "./ultraPost";
import { createUltraWater } from "./ultraWater";
import { createUltraGrass } from "./ultraGrass";
import { createUltraParticles } from "./ultraParticles";
import { createUltraTextureUpgrader } from "./ultraTextures";
import { applyUltraTerrain } from "./ultraTerrain";

export interface UltraRuntime {
  hooks: UltraPostHooks;
  features: ReadonlySet<UltraFeature>;
  update(dt: number): void;
  stats(): Record<string, unknown>;
  dispose(): void;
}

export function createUltraRuntime(ctx: AppContext): UltraRuntime {
  const features = parseUltraFeatures(ctx.q.get("ultra"));
  const on = (f: UltraFeature): boolean => features.has(f);

  // GTAO und der volumetrische Nebel teilen sich den Depth-Pass; zusammen
  // erzeugte GTAO auf dem Scanboden ein dunkles Rechteck. Der Nebel hat
  // Vorrang (Ferne lesbar), GTAO bleibt per ?ultra=all,-fog verfuegbar.
  const fogOn = on("fog");
  const post = createUltraPost(ctx, { ao: on("ao") && !fogOn, fog: fogOn });
  const water = on("water") ? createUltraWater(ctx) : null;
  const grass = on("grass") ? createUltraGrass(ctx) : null;
  const particles = on("particles") ? createUltraParticles(ctx) : null;
  const textures = on("tex") ? createUltraTextureUpgrader(ctx) : null;
  const terrainRelief = on("relief") ? applyUltraTerrain(ctx) : false;
  if (textures) textures.scan();

  const prevHooks = post.hooks;
  const hooks: UltraPostHooks = {
    afterScene(renderer, camera, width, height) {
      if (water) {
        const tSec = ctx.frame?.tSec ?? 0;
        water.renderReflection(renderer, camera as THREE.PerspectiveCamera, tSec);
      }
      prevHooks.afterScene(renderer, camera, width, height);
    },
    get aoTexture() { return prevHooks.aoTexture; },
    get aoStrength() { return prevHooks.aoStrength; },
    get fogTexture() { return prevHooks.fogTexture; },
    get fogStrength() { return prevHooks.fogStrength; },
    resize(width, height) {
      prevHooks.resize?.(width, height);
      water?.resize(width, height);
    },
    dispose() {
      prevHooks.dispose?.();
    },
  };

  let frameCount = 0;
  let texScans = 0;

  function update(dt: number): void {
    void dt;
    frameCount++;
    const tSec = ctx.frame?.tSec ?? ctx.source?.animTime?.() ?? 0;
    post.setTime(tSec);
    const sim = ctx.sim as { playerX: number; playerZ: number };
    const lantern = (ctx.lighting?.lights?.lantern?.position ?? { x: 0, y: 1, z: 0 }) as THREE.Vector3;
    const camera = ctx.camera;
    if (grass) grass.update(camera.position, tSec, sim.playerX, sim.playerZ, lantern);
    if (particles) particles.update(tSec, sim.playerX, sim.playerZ, lantern);
    if (ctx.lighting?.ultraShadows?.applyLoaded) ctx.lighting.ultraShadows.applyLoaded();
    // Neue Props/Figuren laden asynchron: Textur-Upgrade periodisch nachziehen.
    if (textures && frameCount % 30 === 0 && texScans < 80) {
      textures.scan();
      texScans++;
    }
  }

  function dispose(): void {
    hooks.dispose?.();
    water?.dispose();
    grass?.dispose();
    particles?.dispose();
  }

  const runtime: UltraRuntime = {
    hooks,
    features,
    update,
    dispose,
    stats() {
      return {
        quality: "ultra",
        features: [...features],
        ao: post.stats.ao,
        fog: post.stats.fog,
        water: water ? { ponds: water.pondCount, patched: water.patched } : null,
        grass: grass ? grass.count : 0,
        particles: particles ? 320 : 0,
        textures: textures ? textures.appliedCount : 0,
        terrainRelief,
      };
    },
  };
  if (typeof window !== "undefined") {
    (window as unknown as { __lfUltra?: unknown }).__lfUltra = {
      stats: () => runtime.stats(),
      features: [...features],
    };
  }
  return runtime;
}
