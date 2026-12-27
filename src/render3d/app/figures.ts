/** Gegner-Billboards, 3D-Figuren (VAT/GLB), Held und Bosse. */
import * as THREE from "three";
import type { AppContext } from "./context";
import { BillboardLayer } from "../billboards";
import { HeroLayer, type HeroId } from "../hero";
import { Figure3DLayer, FigureHero3DLayer, FigureBoss3DLayer, SkeletonSpriteLayer } from "../figures3d";
import { BossBillboardLayer, BOSS_SPAWN_ANCHOR_FRONT_M, BOSS_SPAWN_ANCHOR_SIDE_M, loadBossTextures } from "../bosses";
import { sightHeroVisibleForCamera } from "./shared";
import { heightNearest } from "../worldfield";
import { LIGHT_RIG } from "../lights";
import { setBeweisAktiv } from "../beweis";
import { applyHeroHaltung } from "../heroHaltung";

export function createFigures(ctx: AppContext) {
  // STRUKTUR K337: Beweiszaehler nur im echten Lauf (Sim), nicht auf der Buehne.
  setBeweisAktiv(ctx.source.kind === "sim");
  const { profile, q, scene, sim, bindSource, camera } = ctx;
  const tabletQuality = profile.tablet;
  const lights = ctx.lighting.lights;
  const billboards = new BillboardLayer(sim, scene, tabletQuality || q.get("figures") !== "legacy");
  billboards.mesh.name = "billboards";
  billboards.shadows.name = "billboards-shadows";
  ctx.billboards = billboards;

  let bossLayer: BossBillboardLayer | null = null;
  const bossLoad = bindSource
    ? (tabletQuality || q.get("figures") !== "legacy"
        ? Promise.resolve({ loaded: [] as string[], failed: [] as string[] })
        : loadBossTextures("/v2/bosses")
        .then(({ sets }) => {
          bossLayer = new BossBillboardLayer(sets, scene);
          bossLayer.spawnIntro = true;
          bossLayer.spawnAnchorFrontM = BOSS_SPAWN_ANCHOR_FRONT_M;
          bossLayer.spawnAnchorSideM = BOSS_SPAWN_ANCHOR_SIDE_M;
          bossLayer.group.name = "bosses";
          bossLayer.shadows.name = "bosses-shadows";
          return { loaded: sets.map((s) => s.manifest.id), failed: [] as string[] };
        })
        .catch((e) => {
          console.warn("[main] Boss-Layer nicht geladen:", e);
          bossLayer = null;
          return { loaded: [], failed: ["bossLayer"] };
        }))
    : null;

  const heroLayer = tabletQuality || q.get("figures") !== "legacy" ? new HeroLayer(scene, undefined, true) : new HeroLayer(scene);
  // ?figures=legacy schaltet auf die alten Pixel-Sheets zurueck.
  const v3FiguresEnabled = q.get("figures") !== "legacy";
  // K217: optionale Zusatzklasse nur fuer Belegfilme (?figextras=bell_golem);
  // das normale Spiel laedt unveraendert nur die 30 ENEMY_LIST-Gegner.
  const figExtras = (q.get("figextras") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const figure3d = new Figure3DLayer(scene, tabletQuality, figExtras);
  figure3d.setCullCamera(camera);
  const figureSprite = new SkeletonSpriteLayer(scene, 1.12, tabletQuality);
  const figureHero3d = new FigureHero3DLayer(scene, tabletQuality);
  const figureBoss3d = new FigureBoss3DLayer(scene, tabletQuality);
  camera.layers.enable(1);
  camera.layers.enable(2);
  lights.moon.layers.enable(1);
  lights.hemi.layers.enable(1);
  lights.ambient.layers.enable(1);
  void figure3d.ready.then((r) => {
    if (r.failed.length) console.warn(`[main] Figure3D unvollstaendig: ${r.failed.join("; ")}`);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.name.startsWith("fig3d-") || mesh.name.includes("sprites") || (mesh.userData as { lfTweaked?: boolean }).lfTweaked) return;
      const m = mesh.material as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
      const matType = m as unknown as { isMeshStandardMaterial?: boolean; isMeshLambertMaterial?: boolean };
      if (m && (matType.isMeshStandardMaterial || matType.isMeshLambertMaterial)) {
        m.color.multiply(new THREE.Color(0.90, 0.88, 0.84));
        m.emissiveIntensity = Math.min(m.emissiveIntensity, 0.2);
        m.needsUpdate = true;
      }
      if (!tabletQuality && mesh.name.startsWith("fig3d-")) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      const inst = mesh as THREE.InstancedMesh;
      if (inst.isInstancedMesh && mesh.name.startsWith("fig3d-") && !mesh.name.includes("sprites")) {
        const n = Math.min(1024, inst.instanceMatrix.count);
        const col = new THREE.Color();
        for (let i = 0; i < n; i++) {
          const h1 = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin((i + 1) * 78.233) * 12543.123) % 1;
          const v = 0.84 + h1 * 0.24;
          col.setRGB(v * (0.96 + h2 * 0.08), v * (0.95 + h1 * 0.06), v * (0.88 + h2 * 0.08));
          inst.setColorAt(i, col);
        }
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        const mat = mesh.material as THREE.Material | undefined;
        if (mat) mat.needsUpdate = true;
      }
    });
  });
  void figureBoss3d.ready.then((r) => {
    if (r.failed.length) console.warn(`[main] Boss3D unvollstaendig: ${r.failed.join("; ")}`);
  });
  void figureHero3d.ready.then(() => {
    scene.traverse((o) => {
      if (o.name === "fig3d-mira" || o.name === "fig3d-kael") {
        o.scale.setScalar(1.0);
        o.traverse((c) => {
          const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (m && m.isMeshStandardMaterial) {
            if (o.name === "fig3d-kael") m.color.multiply(new THREE.Color(1.15, 1.08, 1.0));
            m.needsUpdate = true;
          }
        });
      }
    });
  });
  // K1 (Attribution): Hero-Meshes sind in HeroLayer privat (heroes-Map,
  // HeroBillboard.mesh/shadow) — von hier aus nicht benennbar.
  void heroLayer.ready.then((r) => {
    if (ctx.options.initialCharacter) heroLayer.setHero(ctx.options.initialCharacter);
    if (r.failed.length) {
      console.warn(`[main] Hero-Layer unvollständig geladen: ${r.failed.join("; ")}`);
      if (heroLayer.id === "kael") heroLayer.setHero("mira");
    }
  });

  let figTexCounter = 0;
  const upgradeTex = (tex: THREE.Texture): void => {
    if ((tex as unknown as { isCompressedTexture?: boolean }).isCompressedTexture) return;
    if (!tex.image) return;
    let dirty = false;
    if (tex.magFilter !== THREE.LinearFilter) { tex.magFilter = THREE.LinearFilter; dirty = true; }
    if (tex.minFilter !== THREE.LinearMipmapLinearFilter) { tex.minFilter = THREE.LinearMipmapLinearFilter; dirty = true; }
    const mips = (tex as { mipmaps?: unknown[] }).mipmaps;
    const hasMips = Array.isArray(mips) && mips.length > 0;
    if (!hasMips && !tex.generateMipmaps) { tex.generateMipmaps = true; dirty = true; }
    if (tex.anisotropy !== 8) { tex.anisotropy = 8; dirty = true; }
    if (dirty) tex.needsUpdate = true;
  };
  function upgradeFigureTextures(): void {
    // Tablet nutzt KTX2/VAT und keine Billboards; der Szenen-Durchlauf alle
    // 5 Frames kostet dort nur Main-Thread-Zeit (K47).
    if (tabletQuality) return;
    if ((figTexCounter++ % 5) !== 0) return;
    scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (!mat || !mat.uniforms) return;
      const sh = mat.uniforms.uSheet?.value as THREE.Texture | undefined;
      if (sh) upgradeTex(sh);
      if ((o as THREE.Mesh).name === "billboards") {
        const a = mat.uniforms.uAtlas?.value as THREE.Texture | undefined;
        if (a && !(a as unknown as { isCompressedTexture?: boolean }).isCompressedTexture && a.image) {
          let dirty = false;
          if (a.magFilter !== THREE.LinearFilter) { a.magFilter = THREE.LinearFilter; dirty = true; }
          if (a.minFilter !== THREE.LinearFilter) { a.minFilter = THREE.LinearFilter; dirty = true; }
          if (a.generateMipmaps) { a.generateMipmaps = false; dirty = true; }
          if (a.anisotropy !== 1) { a.anisotropy = 1; dirty = true; }
          if (dirty) a.needsUpdate = true;
        }
        if (mat.uniforms.uClassThresh) mat.uniforms.uClassThresh.value = 0;
      }
    });
  }

  function updateBillboardsAndFigures(_dt: number): void {
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    const tBillboards = performance.now();
    if (!tabletQuality) billboards.update(sim, lights.lantern.position, tSec);
    if (v3FiguresEnabled) {
      billboards.mesh.visible = false;
      billboards.shadows.visible = false;
    }
    figure3d.update(sim, lights.lantern.position, tSec);
    figureSprite.update(sim, lights.lantern.position, tSec);
    const billboardsJs = performance.now() - tBillboards;
    ctx.metrics.billboardsAvg = ctx.metrics.billboardsAvg * 0.95 + billboardsJs * 0.05;
    if (billboardsJs > ctx.metrics.billboardsMax) ctx.metrics.billboardsMax = billboardsJs;
  }

  function updateBossesAndHero(_dt: number): void {
    const tSec = (ctx.frame?.tSec ?? ctx.source.animTime());
    const tick = ctx.source.tickNow?.() ?? 0;
    const camName = ctx.cameraSetup.camName;
    const sightHideHero = ctx.cameraSetup.sightHideHero;
    if (bossLayer && bindSource) {
      bossLayer.setLantern(lights.lantern.position);
      bossLayer.syncMirror(bindSource.bossView, lights.lantern.position, tick);
      if (v3FiguresEnabled) {
        bossLayer.group.visible = false;
        bossLayer.shadows.visible = false;
      }
    }
    if (bindSource && v3FiguresEnabled) {
      figureBoss3d.syncMirror(bindSource.bossView, lights.lantern.position, tick);
    } else {
      figureBoss3d.enabled = false;
    }
    heroLayer.update(sim, lights.lantern.position);
    figureHero3d.enabled = v3FiguresEnabled;
    // K303: Waffentimer/Ziel nur lesend an die Zauber-Geste geben (vor dem Update).
    figureHero3d.setCastPreview(bindSource?.readWeaponCastPreview?.() ?? null);
    figureHero3d.update(sim, lights.lantern.position);
    if (v3FiguresEnabled) {
      lights.lantern.position.copy(figureHero3d.lanternWorld);
      // FREMD (v3-KAMERA): Lichtquellen-Hoehe aus LIGHT_RIG (flacheres Streiflicht zeigt Relief).
      lights.lantern.position.y = heightNearest(sim.playerX, sim.playerZ) + LIGHT_RIG.lantern.height;
    }
    if (ctx.effects.weaponVfxSpawns > ctx.effects.lastHeroAttackSpawns) {
      ctx.effects.lastHeroAttackSpawns = ctx.effects.weaponVfxSpawns;
      // K303: Mira spielt ihre Geste aus der Sim-Vorschau; Kael behaelt den Clip-Trigger.
      if (figureHero3d.id !== "mira") figureHero3d.triggerAttack();
    }
    applyHeroHaltung(ctx); // FREMD (KAMERA K499): Kampfhaltung/Schlag-Overlay/Licht an der Laterne
    const heroBb = heroLayer.active;
    if (heroBb && (!sightHeroVisibleForCamera(camName, sightHideHero) || v3FiguresEnabled)) {
      heroBb.mesh.visible = false;
      heroBb.shadow.visible = false;
    }
    if (!sightHeroVisibleForCamera(camName, sightHideHero)) figureHero3d.enabled = false;
  }

  const handle = {
    billboards, bossLayer, bossLoad, heroLayer, v3FiguresEnabled,
    figure3d, figureSprite, figureHero3d, figureBoss3d,
    updateBillboardsAndFigures, updateBossesAndHero, upgradeFigureTextures,
    update(dt: number) { updateBillboardsAndFigures(dt); },
  };
  ctx.figures = handle;
  return handle;
}

export const name = "figures";
export const create = createFigures;
