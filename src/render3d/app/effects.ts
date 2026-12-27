/** Effekt-Ebene, Waffen-VFX, Pickups, Truhen-Buehne, Schadenszahlen. */
import * as THREE from "three";
import type { AppContext } from "./context";
import {
  WeaponShotTracker, LIVE_EVO_SIGNATURE_IDS, LIVE_EVO_ANGLE_DEG, LIVE_EVO_RADIUS_M,
  LIVE_EVO_RADIUS_STEP_M, LIVE_EVO_MAX_LIVE, LIVE_SHOT_MUZZLE_OFFSET_M,
  liveEvoSignatureIdsFor, wireChestBindEvents,
  type WeaponProjectileView, type LiveWeaponShot, type ChestBindCursors,
} from "./shared";
import { weaponVfxPlan, type WeaponVfxPlan, type WeaponVfxQuadSpec } from "../weaponsVfx";
import { FxLayer } from "../fx";
import { setGroundFxDefaultSegments } from "../groundFx";
import { PickupsLayer } from "../pickups";
import { ChestStage } from "../chest";
import { SimEventsBridge } from "../simEventsBridge";
import { SimEventRing, SIM_WEAPON_ID } from "../../sim/events";
import { pxToM } from "../../sim/units";
import { heightNearest } from "../worldfield";
// EFFEKTE: neue 3D-Zaubereffekte (Feuerball/Blitz) haengen hier ein.
import { SpellVfxLayer, type SpellProjectileView, type SpellStormEvent } from "../effekte/spellVfx";
import { createVerdeckungFade } from "../effekte/verdeckung";
import { WispVfxLayer } from "../effekte/wispFx";
import { BladeArcLayer } from "../effekte/bladeArc";
import { liveWeaponRadiusPx } from "../weaponRadiusLive";
import { MudTrailLayer } from "../effekte/mudTrail";
import { EnemyShotsVfxLayer } from "../effekte/enemyShots";
import { HitVfxLayer } from "../effekte/hitVfx";
import { Schattenwurf } from "../licht/schattenwurf";
import { SpielerFeedback } from "../effekte/spielerFeedback";
import { WaffenLicht, WAFFEN_LICHT } from "../effekte/waffenLicht";
import { ENEMY_LIST } from "../../data";

export function createEffects(ctx: AppContext) {
  const { profile, q, scene, sim, bindSource, source, camera, renderer } = ctx;
  const tabletQuality = profile.tablet;
  const damageNumbers = ctx.damageNumbers;
  const fxRing = new SimEventRing();
  ctx.fxRing = fxRing;
  const fxProducer = bindSource?.simView
    ? new SimEventsBridge(bindSource.simView.enemies, fxRing)
    : null;
  fxProducer?.markBaseline();
  const hitProducer = (bindSource?.simView?.enemies as unknown as {
    hitProducer?: { addHitSink?: (s: unknown) => boolean } | null;
  } | undefined)?.hitProducer;
  let spellVfx: SpellVfxLayer | null = null;
  const damageHitSink = {
    onSimHit(_tick: number, index: number, x: number, y: number, damage: number, weaponId: number): void {
      damageNumbers.spawn(pxToM(x), pxToM(y), damage, false, index);
      if (spellVfx && weaponId === SIM_WEAPON_ID.ember) {
        // "Gegner brennt kurz": Flamme folgt dem getroffenen Gegner, solange er lebt.
        const ents = (bindSource as unknown as {
          entities?: Array<{ uid: number; x: number; y: number; alive: boolean }>;
        } | null)?.entities;
        let e: { uid: number; x: number; y: number; alive: boolean } | undefined;
        if (ents) {
          for (let i = 0; i < ents.length; i++) {
            if (ents[i].uid === index) { e = ents[i]; break; }
          }
        }
        const follow = e
          ? {
              get x(): number { return pxToM(e!.x); },
              get z(): number { return pxToM(e!.y); },
              get yGround(): number { return heightNearest(pxToM(e!.x), pxToM(e!.y)); },
              get alive(): boolean { return e!.alive; },
            }
          : undefined;
        spellVfx.spawnEmberBurn(x, y, follow);
      }
    },
  };
  hitProducer?.addHitSink?.(damageHitSink);

  const pickups = tabletQuality ? new PickupsLayer(scene, { tablet: true }) : new PickupsLayer(scene);
  pickups.mesh.name = "pickups";
  (pickups.mesh.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
  const pickupsRing = new SimEventRing();
  const pickupsProducer = bindSource?.simView
    ? new SimEventsBridge(bindSource.simView.enemies, pickupsRing)
    : null;
  pickupsProducer?.markBaseline();

  const chestStage = new ChestStage(scene, { ring: fxRing });
  chestStage.mesh.name = "chest";
  chestStage.shadows.name = "chest-shadows";
  const chestBindCursors: ChestBindCursors = { spawn: 0, open: 0 };

  const levelUpAnchor = { x: sim.playerX, z: sim.playerZ };
  const spielerFeedback = new SpielerFeedback(scene, tabletQuality);
  const waffenLicht = new WaffenLicht(scene, tabletQuality, camera);
  if (tabletQuality) setGroundFxDefaultSegments(8);
  const hitVfx = new HitVfxLayer({
    scene,
    tablet: tabletQuality,
    camera,
    lowResH: () => ctx.lowRes?.h ?? (typeof window !== "undefined" ? window.innerHeight : 720),
    fovDeg: () => camera.fov || 45,
  });
  // K496: projizierte Laternenschatten (Figuren/Requisiten/Held).
  const schattenwurf = new Schattenwurf({
    scene,
    tablet: tabletQuality,
    sim,
    figureGroup: ctx.figures.figure3d.group,
    propsGroup: ctx.world.props.group,
    ortDef: ctx.ortDef ?? null,
    lights: ctx.lighting.lights,
  });
  // K474: Flail-Schwung = 3D-Klingenbogen (Klinge + Schweif + Schatten +
  // Treffer-Funke/Splitter) statt flachem Boden-Decal.
  const bladeArc = new BladeArcLayer(scene, {
    tablet: tabletQuality,
    lowResH: () => ctx.lowRes?.h ?? (typeof window !== "undefined" ? window.innerHeight : 720),
    fovDeg: () => camera.fov || 45,
  });
  const fxBaseOptions = { levelUpAnchor };
  const fx = new FxLayer(scene, fxRing, {
    ...fxBaseOptions,
    onHit: (x, z, damage, weaponId) => {
      hitVfx.spawn(x, z, damage);
      if (weaponId === SIM_WEAPON_ID.flail) bladeArc.spawnHit(x, z);
      if (weaponId === SIM_WEAPON_ID.frost) spawnKurzLicht("frost", x, z);
    },
    hitImpactSkip: (weaponId) => weaponId === SIM_WEAPON_ID.flail,
    onLevelUp: (x, z) => spielerFeedback.levelUp(x, z),
    tablet: tabletQuality,
    lowResH: () => ctx.lowRes?.h ?? (typeof window !== "undefined" ? window.innerHeight : 720),
    fovDeg: () => camera.fov || 45,
  });
  // K353: Gegner nahe Mira blenden mit Punktraster (alphaHash/Dither) aus —
  // auch auf dem Tablet. Mauern nutzen echte Durchsicht (foregroundFade).
  const verdeckungFade = createVerdeckungFade(scene, { enemyFade: true });
  fx.group.name = "fx";

  spellVfx = new SpellVfxLayer({
    scene,
    camera,
    tablet: tabletQuality,
    playSound: (id: string) => { ctx.hud.flow?.audio.play(id); },
    lowResH: () => ctx.lowRes?.h ?? (typeof window !== "undefined" ? window.innerHeight : 720),
    fovDeg: () => camera.fov || 45,
    fireTech: (q.get("fxtech") === "shells" || q.get("fxtech") === "hybrid") ? q.get("fxtech") as "shells" | "hybrid" : "raymarch",
    linearOutput: true,
    waffenLicht,
    schattenwurf,
  });
  const wispVfx = new WispVfxLayer({
    scene,
    tablet: tabletQuality,
    lowResH: () => ctx.lowRes?.h ?? (typeof window !== "undefined" ? window.innerHeight : 720),
    fovDeg: () => camera.fov || 45,
  });
  const mudTrail = new MudTrailLayer(scene, { tablet: tabletQuality });
  const enemyShotsVfx = new EnemyShotsVfxLayer({
    scene,
    tablet: tabletQuality,
    playSound: (id: string) => { ctx.hud.flow?.audio.play(id); },
    lowResH: () => ctx.lowRes?.h ?? (typeof window !== "undefined" ? window.innerHeight : 720),
    fovDeg: () => camera.fov || 45,
  });
  const mudlingType = ENEMY_LIST.findIndex((e) => e.id === "mudling");
  const mudPoints: { x: number; z: number }[] = [];

  const fxWeaponEnabled = q.get("fx") !== "0";
  const LIVE_PROJECTILE_CAP = 512;
  const weaponShotTracker = new WeaponShotTracker(LIVE_PROJECTILE_CAP);
  const weaponShotBuf: LiveWeaponShot[] = new Array(LIVE_PROJECTILE_CAP);
  for (let i = 0; i < LIVE_PROJECTILE_CAP; i++) {
    weaponShotBuf[i] = { weaponId: "", slot: 0, x: 0, y: 0, vx: 0, vy: 0 };
  }
  const projectilePool: readonly WeaponProjectileView[] | null = bindSource
    ? (((bindSource as unknown as { projectiles?: readonly WeaponProjectileView[] }).projectiles) ?? null)
    : null;
  let weaponVfxSpawns = 0;
  let weaponVfxSkipped = 0;
  let lastHeroAttackSpawns = 0;
  const weaponVfxSpawnsByWeapon: Record<string, number> = {};
  type MutableQuad = { -readonly [K in keyof WeaponVfxQuadSpec]: WeaponVfxQuadSpec[K] };
  const flailChainPlan: WeaponVfxPlan | null = (() => {
    const base = weaponVfxPlan("flail");
    if (!base || !base.ground) return null;
    const chain = base.quads.slice(1);
    if (chain.length < 3) return null;
    const quads = chain.map((q) => ({ ...q, dx: 0, dz: 0 })) as MutableQuad[];
    return { ...base, ground: null, sprite: null, quads } as WeaponVfxPlan;
  })();
  let weaponVfxChainSpawns = 0;
  function spawnFlailChain(dirX: number, dirY: number, x: number, z: number, salt: number): void {
    if (!flailChainPlan) return;
    const q = flailChainPlan.quads as readonly MutableQuad[];
    if (q[0]) { q[0].dx = dirX * 0.25; q[0].dz = dirY * 0.25; }
    if (q[1]) { q[1].dx = dirX * 0.5; q[1].dz = dirY * 0.5; }
    if (q[2]) { q[2].dx = dirX * 0.75; q[2].dz = dirY * 0.75; }
    fx.spawnWeaponFx(flailChainPlan, x, z, salt);
    weaponVfxChainSpawns++;
  }
  const liveEvoLastSpawn: number[] = LIVE_EVO_SIGNATURE_IDS.map(() => Number.NEGATIVE_INFINITY);
  const liveEvoTtl: number[] = LIVE_EVO_SIGNATURE_IDS.map(() => 0);
  const liveEvoAllowed: number[] = [];
  let liveEvoCursor = 0;
  let liveEvoTime = 0;
  let liveEvoSpawns = 0;

  // K513: kurze Waffenlichter (Frost) ausserhalb der Zauber-Pools.
  interface KurzLicht { art: "frost"; x: number; z: number; age: number; dauer: number; staerke: number; }
  const kurzLichter: KurzLicht[] = [];
  function spawnKurzLicht(art: "frost", x: number, z: number): void {
    kurzLichter.push({ art, x, z, age: 0, dauer: 0.26, staerke: WAFFEN_LICHT.frostStaerke });
    if (kurzLichter.length > 8) kurzLichter.shift();
  }
  function updateKurzLichter(dt: number): void {
    for (let i = kurzLichter.length - 1; i >= 0; i--) {
      const l = kurzLichter[i];
      l.age += dt;
      if (l.age >= l.dauer) { kurzLichter.splice(i, 1); continue; }
      const k = 1 - l.age / l.dauer;
      waffenLicht.melde({
        id: `kurz-${i}-${l.art}`,
        x: l.x, y: heightNearest(l.x, l.z) + 0.45, z: l.z,
        farbe: WAFFEN_LICHT.frostFarbe,
        staerke: l.staerke * k,
        reichweite: 1.8,
        vorrang: 1.2,
        art: l.art,
      });
    }
  }
  function feedLiveWeaponVfx(dt: number): void {
    if (!fxWeaponEnabled) return;
    liveEvoTime += dt;
    const spell = spellVfx;
    if (projectilePool) {
      const n = weaponShotTracker.detect(projectilePool, weaponShotBuf);
      for (let i = 0; i < n; i++) {
        const s = weaponShotBuf[i];
        const plan = weaponVfxPlan(s.weaponId);
        if (!plan) { weaponVfxSkipped++; continue; }
        const vlen = Math.hypot(s.vx, s.vy) || 1;
        const mx = sim.playerX + (s.vx / vlen) * LIVE_SHOT_MUZZLE_OFFSET_M;
        const mz = sim.playerZ + (s.vy / vlen) * LIVE_SHOT_MUZZLE_OFFSET_M;
        // ember/storm laufen ueber die raumlichen Zaubareffekte (K26/K27),
        // flail ueber den 3D-Klingenbogen (K474); die alten flachen
        // Schuss-Quads bleiben fuer die uebrigen Waffen.
        if (s.weaponId === "flail") {
          bladeArc.spawn(sim.playerX, sim.playerZ, Math.atan2(s.vy, s.vx),
            liveWeaponRadiusPx("flail") || 94, s.slot + 1);
          ctx.hud.flow?.audio.play(s.weaponId);
        } else if (s.weaponId === "ember") {
          ctx.hud.flow?.audio.play("ember");
        } else if (s.weaponId === "storm") {
          // Blitz laeuft ueber die raumlichen Zaubareffekte.
        } else if (s.weaponId === "frost") {
          fx.spawnWeaponFx(plan, mx, mz, s.slot + 1);
          ctx.hud.flow?.audio.play(s.weaponId);
          spawnKurzLicht("frost", sim.playerX + (s.vx / vlen) * 1.2, sim.playerZ + (s.vy / vlen) * 1.2);
        } else {
          fx.spawnWeaponFx(plan, mx, mz, s.slot + 1);
          ctx.hud.flow?.audio.play(s.weaponId);
        }
        weaponVfxSpawns++;
        weaponVfxSpawnsByWeapon[s.weaponId] = (weaponVfxSpawnsByWeapon[s.weaponId] ?? 0) + 1;
      }
    }
    if (bindSource) {
      const events = bindSource.fireEvents;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const plan = weaponVfxPlan(ev.weaponId);
        if (!plan) { weaponVfxSkipped++; continue; }
        const mx = sim.playerX + ev.dirX * LIVE_SHOT_MUZZLE_OFFSET_M;
        const mz = sim.playerZ + ev.dirY * LIVE_SHOT_MUZZLE_OFFSET_M;
        if (ev.weaponId === "flail") {
          bladeArc.spawn(sim.playerX, sim.playerZ, Math.atan2(ev.dirY, ev.dirX),
            liveWeaponRadiusPx("flail") || 94, (ev.tick % 97) + 1);
          ctx.hud.flow?.audio.play(ev.weaponId);
        } else if (ev.weaponId === "ember") {
          ctx.hud.flow?.audio.play("ember");
        } else if (ev.weaponId === "storm") {
          // Blitz laeuft ueber die raumlichen Zaubareffekte.
        } else if (ev.weaponId === "frost") {
          fx.spawnWeaponFx(plan, mx, mz, (ev.tick % 97) + 1);
          ctx.hud.flow?.audio.play(ev.weaponId);
          spawnKurzLicht("frost", sim.playerX + ev.dirX * 1.2, sim.playerZ + ev.dirY * 1.2);
        } else {
          fx.spawnWeaponFx(plan, mx, mz, (ev.tick % 97) + 1);
          ctx.hud.flow?.audio.play(ev.weaponId);
        }
        weaponVfxSpawns++;
        weaponVfxSpawnsByWeapon[ev.weaponId] = (weaponVfxSpawnsByWeapon[ev.weaponId] ?? 0) + 1;
      }
      events.length = 0;
      const stormEvents = (bindSource as unknown as { stormEvents?: SpellStormEvent[] }).stormEvents;
      if (stormEvents && stormEvents.length > 0) {
        for (let i = 0; i < stormEvents.length; i++) spell?.spawnStormEvent(stormEvents[i]);
        stormEvents.length = 0;
      }
    }
    spell?.syncEmberProjectiles(projectilePool as readonly SpellProjectileView[] | null, dt);
    maybeSpawnLiveEvoSignature();
  }
  function maybeSpawnLiveEvoSignature(): void {
    if (!bindSource || LIVE_EVO_SIGNATURE_IDS.length === 0) return;
    if ((bindSource.enemyCount?.() ?? 0) <= 0) return;
    const allowedIds = liveEvoSignatureIdsFor(bindSource.combatMode, bindSource.evolutionsAccepted);
    if (allowedIds.length === 0) return;
    liveEvoAllowed.length = 0;
    for (let k = 0; k < LIVE_EVO_SIGNATURE_IDS.length; k++) {
      if (allowedIds.includes(LIVE_EVO_SIGNATURE_IDS[k])) liveEvoAllowed.push(k);
    }
    if (liveEvoAllowed.length === 0) return;
    let live = 0;
    for (let k = 0; k < LIVE_EVO_SIGNATURE_IDS.length; k++) {
      if (liveEvoTime - liveEvoLastSpawn[k] < liveEvoTtl[k]) live++;
    }
    if (live >= LIVE_EVO_MAX_LIVE) return;
    const i = liveEvoAllowed[liveEvoCursor % liveEvoAllowed.length];
    const plan = weaponVfxPlan(LIVE_EVO_SIGNATURE_IDS[i]);
    if (!plan) return;
    const a = (LIVE_EVO_ANGLE_DEG[i] * Math.PI) / 180;
    const r = LIVE_EVO_RADIUS_M + (i % 2) * LIVE_EVO_RADIUS_STEP_M;
    fx.spawnWeaponFx(plan, sim.playerX + Math.cos(a) * r, sim.playerZ + Math.sin(a) * r, i + 1);
    liveEvoLastSpawn[i] = liveEvoTime;
    liveEvoTtl[i] = plan.ttl;
    liveEvoSpawns++;
    liveEvoCursor = (i + 1) % LIVE_EVO_SIGNATURE_IDS.length;
  }
  function disposeFx(): void {
    spielerFeedback.dispose();
    waffenLicht.clear();
    bladeArc.dispose();
    hitVfx.dispose();
    schattenwurf.dispose();
    enemyShotsVfx.dispose();
    wispVfx.dispose();
    spellVfx?.dispose();
    scene.remove(fx.group);
    for (const child of fx.group.children) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  }

  const damageNumbersScratch = new THREE.Vector3();
  function observeTicks(tick: number): void {
    if (fxProducer) fxProducer.observeTick(tick);
    if (pickupsProducer) pickupsProducer.observeTick(tick);
  }
  function updatePickupsAndChest(dt: number): void {
    const tSec = source.animTime();
    const lights = ctx.lighting.lights;
    pickups.drainEvents(pickupsRing);
    if (bindSource && bindSource.heartDropQueue.length > 0) {
      for (const h of bindSource.heartDropQueue) pickups.dropHeart(h.x, h.y);
      bindSource.heartDropQueue.length = 0;
    }
    // sim.playerX/Z sind bereits Meter (stepSim rechnet intern mToPx).
    const heartsBefore = pickups.heartsCollected;
    pickups.stepSim(dt, sim.playerX, sim.playerZ);
    if (pickups.lastCollectedCount > 0) {
      if (pickups.heartsCollected > heartsBefore) spielerFeedback.heal();
      else spielerFeedback.pickup();
      ctx.hud.flow?.collectPulse?.();
    }
    pickups.render(lights.lantern.position, tSec);
    if (bindSource) {
      wireChestBindEvents(chestStage, bindSource.chestSpawnEvents, bindSource.chestOpenEvents, chestBindCursors);
      chestStage.step(dt * 1000, lights.lantern.position, source.tickNow?.() ?? 0, tSec);
    }
  }
  function setLevelUpAnchor(): void {
    levelUpAnchor.x = sim.playerX;
    levelUpAnchor.z = sim.playerZ;
  }
  function updateFx(dt: number): void {
    const tSec = source.animTime();
    feedLiveWeaponVfx(dt);
    const tFx = performance.now();
    fx.update(dt, camera);
    bladeArc.update(dt);
    hitVfx.update(dt);
    verdeckungFade.update(camera, sim.playerX, heightNearest(sim.playerX, sim.playerZ), sim.playerZ, dt);
    spellVfx?.update(dt, camera);
    enemyShotsVfx.update(dt, bindSource as unknown as Parameters<EnemyShotsVfxLayer["update"]>[1]);
    wispVfx.update(dt, camera, sim, source.enemyCount?.() ?? sim.count);
    mudPoints.length = 0;
    if (mudlingType >= 0) {
      const n = Math.min(sim.count, 64);
      for (let i = 0; i < n; i++) {
        if (sim.type[i] === mudlingType) mudPoints.push({ x: sim.x[i], z: sim.z[i] });
      }
    }
    mudTrail.update(sim.time, mudPoints, heightNearest);
    schattenwurf.update(ctx.lighting.lights.lantern.position);
    updateKurzLichter(dt);
    waffenLicht.update(ctx.lighting.lights.lantern.intensity);
    spielerFeedback.update(dt, ctx.lighting.lights.lantern.position);
    {
      const rec = (scene.userData as { spielerRecede?: { x: number; z: number; r: number; k: number } }).spielerRecede;
      if (rec) {
        const g = ctx.world?.grass?.group;
        if (g) (g.userData as Record<string, unknown>).recede = rec;
        const mg = ctx.world?.mist?.group;
        if (mg) (mg.userData as Record<string, unknown>).recede = rec;
      }
    }
    const fxJs = performance.now() - tFx;
    ctx.metrics.fxJsAvg = ctx.metrics.fxJsAvg * 0.95 + fxJs * 0.05;
    if (fxJs > ctx.metrics.fxJsMax) ctx.metrics.fxJsMax = fxJs;
    void tSec;
  }
  function updateDamageNumbers(dt: number): void {
    const project = (wx: number, wz: number, y: number): { x: number; y: number } | null => {
      const v = damageNumbersScratch.set(wx, heightNearest(wx, wz) + y, wz).project(camera);
      if (v.z > 1 || v.z < -1) return null;
      return {
        x: (v.x * 0.5 + 0.5) * Math.max(1, window.innerWidth),
        y: (1 - (v.y * 0.5 + 0.5)) * Math.max(1, window.innerHeight),
      };
    };
    const mira = project(sim.playerX, sim.playerZ, 0.9);
    damageNumbers.update(dt, project, mira ? {
      x: mira.x, y: mira.y,
      radius: Math.max(38, Math.min(64, Math.max(1, window.innerWidth) * 0.036)),
    } : null);
  }
  function resetCounters(): void {
    weaponVfxSpawns = 0;
    weaponVfxChainSpawns = 0;
    weaponVfxSkipped = 0;
    liveEvoSpawns = 0;
    lastHeroAttackSpawns = 0;
    for (const id of Object.keys(weaponVfxSpawnsByWeapon)) delete weaponVfxSpawnsByWeapon[id];
    spellVfx?.resetStats();
  }
  /** STRUKTUR L6: Effekt-/Pickup-/Truhenzustand fuer einen Neustart leeren. */
  function resetRun(): void {
    bladeArc.clear();
    fxRing.reset();
    pickupsRing.reset();
    fxProducer?.markBaseline();
    pickupsProducer?.markBaseline();
    chestBindCursors.spawn = 0;
    chestBindCursors.open = 0;
    pickups.resetRun();
    chestStage.resetRun();
    spielerFeedback.reset();
    waffenLicht.clear();
    kurzLichter.length = 0;
    resetCounters();
  }

  const handle = {
    fxRing, fxProducer, pickups, pickupsRing, pickupsProducer, chestStage, fx, bladeArc, spellVfx, wispVfx, enemyShotsVfx, verdeckungFade, mudTrail, schattenwurf, spielerFeedback, waffenLicht,
    fxWeaponEnabled, projectilePool, disposeFx, resetCounters, resetRun,
    observeTicks, updatePickupsAndChest, updateFx, updateDamageNumbers, setLevelUpAnchor,
    get weaponVfxSpawns() { return weaponVfxSpawns; },
    set weaponVfxSpawns(v: number) { weaponVfxSpawns = v; },
    get lastHeroAttackSpawns() { return lastHeroAttackSpawns; },
    set lastHeroAttackSpawns(v: number) { lastHeroAttackSpawns = v; },
    get weaponVfxChainSpawns() { return weaponVfxChainSpawns; },
    get weaponVfxSkipped() { return weaponVfxSkipped; },
    get liveEvoSpawns() { return liveEvoSpawns; },
    get weaponVfxSpawnsByWeapon() { return weaponVfxSpawnsByWeapon; },
    update(dt: number) { updatePickupsAndChest(dt); updateFx(dt); updateDamageNumbers(dt); },
  };
  ctx.effects = handle;
  return handle;
}

export const name = "effects";
export const create = createEffects;
