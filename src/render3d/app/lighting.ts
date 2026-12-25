/** Licht-Rig, Helden-Licht/Glow und Biom-Tint. */
import * as THREE from "three";
import type { AppContext } from "./context";
import { LightsRig, LIGHT_RIG } from "../lights";
import { biomeWeights } from "../../worldgen/biome";
import { WORLD_SEED } from "../terrain";
import { heightNearest } from "../worldfield";
import { applyUltraLighting } from "../quality/ultraLighting";
import { ultraFeatureOn } from "../quality/ultraConfig";

export function createLighting(ctx: AppContext) {
  const { scene, profile, sim } = ctx;
  const tabletQuality = profile.tablet;
  const lights = new LightsRig(scene, tabletQuality);
  ctx.lights = lights;
  const ultraShadows = profile.ultra
    ? applyUltraLighting(ctx, lights, ultraFeatureOn(ctx.q, "shadows"))
    : undefined;
  if (tabletQuality) {
    // Tablet: Laterne wirft keinen Schatten; Mondlicht/Schatten wird EINMAL
    // als 128-m-Weltkarte (2048, 16 px/m) gebacken (siehe lights.update).
    lights.lantern.castShadow = false;
    const msc = lights.moon.shadow.camera;
    msc.left = -88; msc.right = 88; msc.top = 88; msc.bottom = -88;
    msc.near = 1; msc.far = 220;
    msc.updateProjectionMatrix();
    lights.moon.shadow.mapSize.set(2048, 2048);
  }
  const heroLamp = new THREE.PointLight(0xffb066, tabletQuality ? 2.4 : 4.2, tabletQuality ? 3.0 : 3.4, 2);
  heroLamp.layers.set(1);
  // K178: auf dem Tablet bleibt heroLamp fuer die Heldin an (Layer 1 = nur
  // Held, keine Gegner); die Laterne war fuer die 50-Grad-Draufsicht zu schwach.
  scene.add(heroLamp);
  const heroGlowTex = (() => {
    const S = 64;
    const d = new Uint8Array(S * S * 4);
    const c = (S - 1) / 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.4);
      const o = (y * S + x) * 4;
      d[o] = 255; d[o + 1] = 205; d[o + 2] = 130; d[o + 3] = Math.round(a * 255);
    }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  })();
  const heroGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: heroGlowTex, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.42, depthWrite: false, fog: false,
  }));
  heroGlow.scale.set(0.9, 0.9, 1);
  heroGlow.renderOrder = 5;
  scene.add(heroGlow);
  const biomeScratch = new Float32Array(3);

  function update(_dt: number): void {
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    lights.update(sim.playerX, sim.playerZ, tSec);
    heroLamp.position.set(sim.playerX - 0.35, heightNearest(sim.playerX, sim.playerZ) + 1.35, sim.playerZ + 0.25);
    heroGlow.position.set(sim.playerX - 0.42, heightNearest(sim.playerX, sim.playerZ) + 1.12, sim.playerZ + 0.28);
    const v3FiguresEnabled = ctx.figures?.v3FiguresEnabled ?? (ctx.q.get("figures") !== "legacy");
    if (v3FiguresEnabled) {
      lights.lanternGlow.visible = false;
      lights.lanternBody.visible = false;
      heroGlow.visible = false;
      heroLamp.visible = true;
      heroLamp.intensity = tabletQuality ? 2.4 : 1.0;
      lights.lantern.intensity = LIGHT_RIG.lantern.intensity;
      lights.lantern.position.set(
        sim.playerX - 0.55,
        heightNearest(sim.playerX, sim.playerZ) + 1.6,
        sim.playerZ + 0.18,
      );
    } else {
      heroGlow.visible = true;
      heroLamp.intensity = 3.2;
    }
    lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  }

  const handle = { lights, heroLamp, heroGlow, update, ultraShadows };
  ctx.lighting = handle;
  return handle;
}

export const name = "lighting";
export const create = createLighting;
