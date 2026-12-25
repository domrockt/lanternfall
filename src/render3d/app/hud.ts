/** HUD-Overlay, Level-up-Feed/Panel, Powerups-Build, Evolution-Hinweis und Spielablauf. */
import * as THREE from "three";
import type { AppContext } from "./context";
import {
  createHudOverlay, demoHudCoreState, hudViewModelWithBoss, LevelupPanelFeed,
  levelupCardIndexAtClient, levelupOfferSeed, setLevelupPanelSource,
  type LevelupPanelFields, type BossBannerViewModel, type HudStateSource,
} from "../hud";
import { PowerupsLayer, POWERUP_OFFER_SEED } from "../powerups";
import { evolutionReadyList } from "../../logic/evolution";
import { generateOffers, type Offer } from "../../logic/levelup";
import { SeededRng } from "../../logic/rng";
import { createGameFlow, type GameFlow } from "../../game/flow3d";
import { SIM_EVENT, type SimEvent, type SimEventHandler } from "../../sim/events";
import { SimBindSource, SIM_BIND_SEED } from "../simSource";
import { liveBossBannerFields } from "./shared";
import type { CharacterId } from "../../data/types";
import type { EvoReadyItem } from "../../ui/hud-core";

export function createHud(ctx: AppContext) {
  const { profile, q, scene, source, sim, bindSource, playerCombat, canvas2, camera, lowRes } = ctx;
  const tabletQuality = profile.tablet;
  const hudOverlay = createHudOverlay();
  ctx.stage.appendChild(hudOverlay.canvas);
  ctx.hudOverlay = hudOverlay;
  const levelupFeed = new LevelupPanelFeed();
  ctx.levelupFeed = levelupFeed;
  const powerupsLayer = new PowerupsLayer(scene, { offerSeed: POWERUP_OFFER_SEED });
  powerupsLayer.mesh.name = "powerups";
  ctx.powerupsLayer = powerupsLayer;

  let evoReadySig = "";
  let evoReadyItems: EvoReadyItem[] = [];
  const liveEvoReadyItems = (): EvoReadyItem[] => {
    const sig = powerupsLayer.build.weapons.map((w) => `${w.id}:${w.level}`).join(",")
      + "|" + powerupsLayer.build.passives.map((p) => `${p.id}:${p.level}`).join(",");
    if (sig !== evoReadySig) {
      evoReadySig = sig;
      evoReadyItems = evolutionReadyList(
        powerupsLayer.build.weapons, powerupsLayer.build.passives,
      ).map((e) => ({ name: e.name }));
    }
    return evoReadyItems;
  };
  let demoEvolutionReady: EvoReadyItem[] | null = null;
  const hudSource: HudStateSource = bindSource
    ? () => ({
        time: bindSource.elapsedSeconds,
        level: bindSource.level,
        kills: bindSource.kills,
        xpRatio: bindSource.xpRatio(),
        hp: bindSource.hp,
        maxHp: bindSource.maxHp,
        weapons: powerupsLayer.build.weapons.map((w) => ({ id: w.id, level: w.level })),
        passives: powerupsLayer.build.passives.map((p) => ({ id: p.id, level: p.level })),
        ...liveBossBannerFields(bindSource.bossView, sim.time),
        evolutionReady: liveEvoReadyItems(),
      })
    : () => demoHudCoreState(sim.time);

  let lastLevelupFields: LevelupPanelFields | null = null;
  let lastLevelupResolution: { level: number; index: number; timeout: boolean; offerId: string } | null = null;
  function applyLevelupResolutionFrom(res: ReturnType<LevelupPanelFeed["takeResolution"]>): void {
    if (!res) return;
    powerupsLayer.grantLevelUp(res.offers, res.index);
    const chosen = res.offers[res.index];
    lastLevelupResolution = {
      level: res.level, index: res.index, timeout: res.timeout,
      offerId: chosen ? `${chosen.kind}:${chosen.id}:${chosen.level}` : "",
    };
    levelupFeed.resume(powerupsLayer.build.weapons, powerupsLayer.build.passives);
  }
  let panelClockS = 0;
  let levelupFocus = 0;
  let levelupHints: string[] = [];
  const levelupFanout: SimEventHandler = {
    onSimEvent(event: Readonly<SimEvent>): void {
      if (event.kind === SIM_EVENT.LEVEL_UP) {
        levelupHints = evolutionReadyList(
          powerupsLayer.build.weapons, powerupsLayer.build.passives,
        ).map((e) => e.name);
        levelupFocus = 0;
        if (playerCombat) {
          levelupFeed.begin(event.aux, powerupsLayer.build.weapons, powerupsLayer.build.passives);
          return;
        }
      }
      powerupsLayer.onSimEvent(event);
      levelupFeed.onSimEvent(event);
    },
  };
  if (bindSource) {
    if (bindSource.combatMode === "player") powerupsLayer.build = bindSource.playerStartBuild();
    bindSource.chestRewardTarget = {
      getBuild: () => powerupsLayer.build,
      setBuild: (b: any) => { powerupsLayer.build = b; },
    };
    setLevelupPanelSource(() => {
      const f = levelupFeed.fields(panelClockS, powerupsLayer.build.weapons, powerupsLayer.build.passives);
      if (!f) return null;
      const out = { ...f, focusIndex: levelupFocus, evoReady: levelupHints };
      lastLevelupFields = out;
      return out;
    });
  }
  if (ctx.isMockSource) {
    sim.playerX = ctx.anchor.x;
    sim.playerZ = ctx.anchor.z;
    for (let i = 0; i < sim.count; i++) {
      sim.x[i] += ctx.anchor.x;
      sim.z[i] += ctx.anchor.z;
    }
  }

  function resolveAutoLevelup(): void {
    if (!playerCombat || !levelupFeed.open) return;
    let idx = 0;
    if (bindSource && bindSource.bot === "good") {
      const f = levelupFeed.fields(panelClockS, powerupsLayer.build.weapons, powerupsLayer.build.passives);
      if (f && f.offers.length > 0) idx = bindSource.pickBestOfferIndex(f.offers);
    }
    levelupFeed.pick(idx);
    applyLevelupResolutionFrom(levelupFeed.takeResolution());
  }
  function advanceSimInternal(seconds: number): number {
    const ticks = Math.max(0, Math.round((Number(seconds) || 0) * 60));
    for (let i = 0; i < ticks; i++) {
      if (bindSource?.result().finished) break;
      if (bindSource) bindSource.events.drain(levelupFanout);
      if (playerCombat && levelupFeed.open) resolveAutoLevelup();
      if (source instanceof SimBindSource) source.stepTick(0);
      else source.advance(1 / 60);
    }
    if (bindSource) bindSource.events.drain(levelupFanout);
    if (playerCombat && levelupFeed.open) resolveAutoLevelup();
    return source.animTime();
  }

  let flow: GameFlow | null = null;
  function initFlow(): void {
    if (!bindSource) return;
    const options = ctx.options;
    const initialScene = options.flowMode === "title" ? "title" : "run";
    const initialCharacter = options.initialCharacter;
    const projScratch = new THREE.Vector3();
    flow = createGameFlow({
      source: bindSource,
      initialScene,
      initialCharacter,
      seed: options.seed ?? SIM_BIND_SEED,
      levelupOpen: () => levelupFeed.open,
      getBuild: () => powerupsLayer.build,
      setCharacter: (id) => {
        bindSource.setPlayerCharacter(id);
        powerupsLayer.build = bindSource.playerStartBuild();
        ctx.figures.heroLayer.setHero(id);
      },
      pickLevelUp: (index) => {
        levelupFeed.pick(index);
        applyLevelupResolutionFrom(levelupFeed.takeResolution());
      },
      advanceSim: (seconds) => { advanceSimInternal(seconds); },
      drainEvents: () => { bindSource.events.drain(levelupFanout); },
      projectToClient: (xM, zM, y = 0.8) => {
        projScratch.set(xM, y, zM).project(camera);
        if (!Number.isFinite(projScratch.x) || !Number.isFinite(projScratch.y)) return null;
        const rect = canvas2.getBoundingClientRect();
        const cx = (projScratch.x + 1) * 0.5 * lowRes.w;
        const cy = (1 - projScratch.y) * 0.5 * lowRes.h;
        return {
          x: rect.left + (cx / lowRes.w) * rect.width,
          y: rect.top + (cy / lowRes.h) * rect.height,
        };
      },
      getRestartUrl: (char, seed) => {
        const u = new URL(location.href);
        u.searchParams.delete("mock");
        u.searchParams.delete("sim");
        u.searchParams.set("char", char);
        u.searchParams.set("seed", String(seed));
        u.searchParams.set("start", "1");
        const bot = u.searchParams.get("bot") ?? u.searchParams.get("auto");
        if (bot) u.searchParams.set("bot", bot);
        return u.toString();
      },
      getTitleUrl: () => {
        const u = new URL(location.href);
        for (const k of ["start", "char", "character", "bot", "auto", "sim", "mock", "god"]) {
          u.searchParams.delete(k);
        }
        return u.toString();
      },
      touchInput: ctx.input?.pointerDrag,
    });
    flow.setLevelupFieldsGetter(() => lastLevelupFields);
    ctx.flow = flow;
  }

  let hudOpsCount = 0;
  let lastHudState: ReturnType<HudStateSource> | null = null;
  let lastHudBanner: BossBannerViewModel | null = null;
  let hudMsAvg = 0;
  let hudMsMax = 0;
  function tickClock(dt: number): void { panelClockS += dt; }
  function takeResolution(): void {
    if (playerCombat) {
      const res = levelupFeed.takeResolution();
      applyLevelupResolutionFrom(res);
    }
  }
  function update(dt: number): void {
    void dt;
    bindSource?.events.drain(levelupFanout);
    if (playerCombat && levelupFeed.open && bindSource && (bindSource.bot === "good" || bindSource.bot === "weak")) {
      resolveAutoLevelup();
    }
    lastHudState = hudSource();
    lastHudState = !bindSource && demoEvolutionReady
      ? { ...lastHudState, evolutionReady: demoEvolutionReady }
      : lastHudState;
    const hudRes = ctx.hudRes as { w: number; h: number };
    const hudVm = hudViewModelWithBoss(hudRes.w, hudRes.h, lastHudState);
    lastHudBanner = hudVm.boss;
    const tHud = performance.now();
    hudOpsCount = hudOverlay.draw(hudVm);
    const hudJs = performance.now() - tHud;
    hudMsAvg = hudMsAvg * 0.95 + hudJs * 0.05;
    if (hudJs > hudMsMax) hudMsMax = hudJs;
  }

  // Panel-Eingabe (Tastatur/Pointer) — Griffe nur bei offenem Panel.
  window.addEventListener("keydown", (e: KeyboardEvent) => {
    if (!levelupFeed.open) return;
    const n = lastLevelupFields?.offers.length ?? 0;
    if (n === 0) return;
    if (e.key >= "1" && e.key <= "3") {
      const index = Number(e.key) - 1;
      if (index < n) {
        levelupFocus = index;
        levelupFeed.pick(index);
        e.preventDefault();
      }
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      levelupFocus = (levelupFocus + n - 1) % n;
      e.preventDefault();
    } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      levelupFocus = (levelupFocus + 1) % n;
      e.preventDefault();
    } else if (e.key === "Enter" || e.key === " ") {
      levelupFeed.pick(Math.min(levelupFocus, n - 1));
      e.preventDefault();
    }
  });
  window.addEventListener("pointerdown", (e: PointerEvent) => {
    if (!levelupFeed.open) return;
    if (e.button !== 0 || !e.isPrimary) return;
    const canvasEl = hudOverlay.canvas;
    const idx = levelupCardIndexAtClient(
      e.clientX, e.clientY, canvasEl.getBoundingClientRect(),
      canvasEl.width, canvasEl.height,
      lastLevelupFields?.offers.length ?? 0,
    );
    if (idx < 0) return;
    levelupFocus = idx;
    levelupFeed.pick(idx);
    e.preventDefault();
  });

  const handle = {
    hudOverlay, levelupFeed, powerupsLayer, hudSource, levelupFanout,
    initFlow, update, tickClock, takeResolution, resolveAutoLevelup, advanceSimInternal, liveEvoReadyItems,
    get flow() { return flow; },
    get panelClockS() { return panelClockS; },
    get lastLevelupFields() { return lastLevelupFields; },
    get levelupHints() { return levelupHints; },
    get lastLevelupResolution() { return lastLevelupResolution; },
    get lastHudState() { return lastHudState; },
    get lastHudBanner() { return lastHudBanner; },
    get hudOpsCount() { return hudOpsCount; },
    get hudMs() { return { avg: hudMsAvg, max: hudMsMax }; },
    get demoEvolutionReady() { return demoEvolutionReady; },
    set demoEvolutionReady(v: EvoReadyItem[] | null) { demoEvolutionReady = v; },
  };
  ctx.hud = handle;
  return handle;
}

export const name = "hud";
export const create = createHud;
