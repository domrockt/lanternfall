/** Licht-Rig, Helden-Licht/Glow und Biom-Tint. */
import * as THREE from "three";
import type { AppContext } from "./context";
import { LightsRig, LIGHT_RIG } from "../lights";
import { biomeWeights } from "../../worldgen/biome";
import { WORLD_SEED } from "../terrain";
import { heightNearest } from "../worldfield";
import { applyUltraLighting } from "../quality/ultraLighting";
import { ultraFeatureOn } from "../quality/ultraConfig";
import { createHeroLight } from "../heroLight";
import { LichtVorrat, VORRAT_PC, VORRAT_TABLET } from "../licht/vorrat";
import { waffenLichtUniforms } from "../effekte/waffenLicht";

export function createLighting(ctx: AppContext) {
  const { scene, profile, sim } = ctx;
  const tabletQuality = profile.tablet;
  // K335: genau n feste PointLights fuer die ganze Szene (Tablet 6, PC 10).
  const vorrat = new LichtVorrat(scene, tabletQuality ? VORRAT_TABLET : VORRAT_PC);
  ctx.lichtVorrat = vorrat;
  const lights = new LightsRig(scene, tabletQuality, vorrat);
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
  const heroLight = createHeroLight(scene);
  const heroGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: heroGlowTex, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.42, depthWrite: false, fog: false,
  }));
  heroGlow.scale.set(0.9, 0.9, 1);
  heroGlow.renderOrder = 5;
  scene.add(heroGlow);
  const biomeScratch = new Float32Array(3);

  function update(_dt: number): void {
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    const k531 = ctx.k531 as { lanternFactor?: (t: number) => number; lanternDeathOffset?: () => { fallM: number; fade: number } } | undefined;
    const dOff = k531?.lanternDeathOffset?.() ?? { fallM: 0, fade: 1 };
    const lanternK = (ctx.figures?.figureHero3d?.lanternLightK ?? 1)
      * (k531?.lanternFactor?.(tSec) ?? 1) * dOff.fade * (ctx.bindSource?.orteLichtFaktor ?? 1);
    const boost = ctx.effects?.spielerFeedback?.lanternK ?? 1;
    waffenLichtUniforms.uSpielerLaterneK.value = boost;
    lights.update(sim.playerX, sim.playerZ, tSec, lanternK * boost);
    const heroGy = heightNearest(sim.playerX, sim.playerZ);
    heroGlow.position.set(sim.playerX - 0.42, heroGy + 1.12, sim.playerZ + 0.28);
    const v3FiguresEnabled = ctx.figures?.v3FiguresEnabled ?? (ctx.q.get("figures") !== "legacy");
    if (v3FiguresEnabled) {
      lights.lanternGlow.visible = false;
      lights.lanternBody.visible = false;
      heroGlow.visible = false;
      lights.lantern.intensity = LIGHT_RIG.lantern.intensity * lanternK * boost;
      lights.lantern.position.set(
        sim.playerX - 0.55,
        heroGy + 1.6 - dOff.fallM,
        sim.playerZ + 0.18,
      );
    } else {
      heroGlow.visible = true;
    }
    // K335: heroLamp + glowLight + fillLight sind EIN Held-Licht am Vorrat.
    vorrat.melde({
      id: "held",
      pos: { x: sim.playerX - 0.35, y: heroGy + 1.35, z: sim.playerZ + 0.25 },
      farbe: 0xffb870,
      staerke: (v3FiguresEnabled ? (tabletQuality ? 3.1 : 2.85) : 3.2) * lanternK,
      reichweite: tabletQuality ? 3.2 : 3.6,
      vorrang: 50, // Held-Licht bleibt immer im Vorrat (Vorrang vor fernen Laternen)
    });
    heroLight.update(ctx, heroGy);
    lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  }

  function endeBild(dt: number, camera: THREE.Camera): void {
    // Position der Laterne wurde ggf. in figures.ts auf die Hand gesetzt.
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    const heroGy = heightNearest(sim.playerX, sim.playerZ);
    lights.syncLanternShadow(tSec, heroGy, dt, tabletQuality);
    vorrat.melde({
      id: "laterne",
      pos: lights.lantern.position,
      farbe: LIGHT_RIG.lantern.color,
      staerke: lights.lantern.intensity,
      reichweite: lights.lantern.distance,
      vorrang: 1e6,
      decay: LIGHT_RIG.lantern.decay,
    });
    vorrat.update(dt, camera);
  }

  const handle = { lights, vorrat, heroGlow, update, endeBild, ultraShadows };
  ctx.lighting = handle;
  return handle;
}

export const name = "lighting";
export const create = createLighting;
