/** Start: Query/Quellen, DOM, Renderer/Szene/Kamera, Modulreihenfolge. */
import * as THREE from "three";
import { createContext, type AppContext, type AppModule } from "./context";
import { createProfile, surfaceSizeFor } from "./profile";
import { ultraFeatureOn } from "../quality/ultraConfig";
import { debugCreateMockSource } from "../mockSim";
import { enableBindCombat, setHitStopDefault, setDefaultOrt, setTabletDefault, createSimBindSource, SIM_BIND_SEED, type BindBotMode } from "../simSource";
import { FRIEDHOF } from "../orte/friedhof";
import { localToWorld } from "../orte/ortGeometry";
import { createSimBindSource as _c } from "../simSource";
import { PostPipeline } from "../post";
import { findWalkableAnchor } from "../worldfield";
import { bootMoorQueenPropProbe, bootBellGolemPropProbe } from "../bosses";
import { createDebugApi } from "./debugApi";
import { createLoop } from "./loop";
import type { RendererOptions } from "./shared";
import type { CharacterId } from "../../data/types";
import { installiereFetchSchlange, setzeTabletProfil } from "../../laden/fetch";
import { installiereBildAufschub } from "../../laden/bildAufschub";
import { starteTitelVorladen } from "./tabletPrefetch";

// K355: fetch-Schlange schon beim Modulstart, damit gen-fx (Modul-Top-Level)
// fx-bake.json und /sfx/ zurueckhaelt.
installiereFetchSchlange();

export function startApp(options: RendererOptions, modules: AppModule[]): void {
  const k553Mark = (n: string): void => {
    try { if (typeof performance !== "undefined" && typeof performance.mark === "function") performance.mark(`lf-boot-${n}`); } catch {}
  };
  const mark = (n: string): void => { try { performance.mark(n); } catch { /* egal */ } };
  mark("lf-boot-start");
  // STRUKTUR L7: fetch priority high (Startpaket) / low (Rest), max 6 parallel.
  installiereFetchSchlange();
  installiereBildAufschub();
  const q = new URLSearchParams(location.search);
  const profile = createProfile(q);
  const tabletQuality = profile.tablet;
  setzeTabletProfil(tabletQuality);
  if (tabletQuality && q.get("prewarm") !== "0" && q.get("start") !== "1" && !q.get("sim")) {
    starteTitelVorladen();
  }
  const probe = profile.probe;
  const dbg = profile.dbg;
  const loadingEl = typeof document !== "undefined" ? document.getElementById("lf-loading") : null;
  const loadingFill = typeof document !== "undefined" ? document.getElementById("lf-loading-fill") : null;
  const loadingStep = typeof document !== "undefined" ? document.getElementById("lf-loading-step") : null;
  const loadingPct = typeof document !== "undefined" ? document.getElementById("lf-loading-pct") : null;
  const testEl = typeof document !== "undefined" ? document.getElementById("lf-test-hinweis") : null;
  const setLoading = (p: number, step: string): void => {
    const pct = Math.max(0, Math.min(1, p));
    if (loadingFill) loadingFill.style.width = `${Math.round(pct * 100)}%`;
    if (loadingPct) loadingPct.textContent = `${Math.round(pct * 100)} %`;
    if (loadingStep) loadingStep.textContent = step;
  };
  const setTestHinweis = (text?: string): void => {
    if (!testEl) return;
    if (text === undefined) { testEl.style.display = "none"; return; }
    testEl.textContent = `Testmodus: ${text}`;
    testEl.style.display = "block";
  };
  if (q.has("test")) setTestHinweis(q.get("test") && q.get("test") !== "1" ? q.get("test") ?? undefined : "Messung");
  const statusEl = document.getElementById("lf3d-status");
  if (statusEl && q.get("debug") === "1") statusEl.style.display = "block";
  // K522: Textschatten ueber WebGL kostet am Tablet Bildzeit (M317); Status
  // ist nur Diagnose und bleibt lesbar.
  if (statusEl && tabletQuality) statusEl.style.textShadow = "none";
  const canvas = document.createElement("canvas");
  const stage = document.createElement("div");
  stage.style.cssText = "position:relative;display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;overflow:hidden;background:#06070c;";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  stage.appendChild(canvas);
  document.body.appendChild(stage);
  const resFactor = profile.resFactor;
  // Spur KARTE: fester Ort (Friedhof) aus src/render3d/orte/friedhof.ts statt
  // prozeduraler Streuung; ?ort=0 haelt die alte Welt fuer Proben bereit.
  const ortDef = options.ort !== undefined
    ? options.ort
    : (q.get("ort") === "0" ? null : FRIEDHOF);
  const anchor = ortDef ? localToWorld(ortDef, ortDef.playerStart.x, ortDef.playerStart.z) : findWalkableAnchor();
  const dprNow = (): number => (typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1);
  const initSurf = surfaceSizeFor(window.innerWidth, window.innerHeight, dprNow(), resFactor);
  mark("lf-boot-vor-renderer");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: probe,
  });
  mark("lf-boot-nach-renderer");
  renderer.setSize(initSurf.w, initSurf.h, false);
  renderer.setPixelRatio(1);
  k553Mark("renderer");
  // Shader-Diagnose (getProgramInfoLog) blockiert die erste Nutzung eines
  // Programms synchron (gemessen 69 Aufrufe = 6,3 s). Ohne Diagnose laedt
  // drei die Uniforms/Attribute weiter, wartet aber nicht auf das Log.
  // Mit ?shadercheck=1 bleibt die Diagnose fuer Fehlersuche an.
  renderer.debug.checkShaderErrors = q.get("shadercheck") === "1";
  renderer.shadowMap.enabled = true;
  // K120: Tablet nutzt die eingefrorene 2048er-Mondkarte mit 1 Tap
  // (BasicShadowMap). PCFShadowMap war in three r187 ein 5-Tap-Vogeldisk und
  // kostete auf Props/Held ~3-4 ms/Bild; 1 Tap bringt 7:00/15:00 auf 30 fps.
  // K352: three r187 ersetzt PCFSoftShadowMap beim ersten Render selbst durch
  // PCFShadowMap; direkt PCF setzen haelt die Shader-Defines (SHADOWMAP_TYPE_PCF)
  // beim Vorwaermen und im Spiel gleich (sonst zweiter Kompilierlauf).
  renderer.shadowMap.type = tabletQuality ? THREE.BasicShadowMap : THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, initSurf.w / initSurf.h, 0.5, 300);
  scene.add(camera);
  // Tablet: 2x-MSAA kostet am Redmi nichts (26,4 -> 26,3 ms) und glaettet Kanten;
  // Szene bleibt 1280x800, die Leinwand ist nativ 2560x1600 (bikubisch + Schaerfe).
  mark("lf-boot-vor-post");
  const post = new PostPipeline(renderer, initSurf.w, initSurf.h, profile.ultra && ultraFeatureOn(q, "aa") ? 8 : tabletQuality ? 2 : 4, tabletQuality);
  mark("lf-boot-nach-post");
  if (q.get("smaa") === "0") post.setSmaaEnabled(false);
  post.setDofEnabled(false);
  k553Mark("post");
  if (dbg === "nolantern" || dbg === "nomoon") { /* applied in lighting after creation */ }
  const injected = options.simSource ?? null;
  const mockDebug = q.get("mock") === "1";
  if (!injected && !mockDebug) {
    throw new Error(
      "[lf3d] Keine SimSource: Entry verweigert den Start — ?sim=bind (echte Sim-Kette) oder ?mock=1 (Debug-Mock) erforderlich.",
    );
  }
  mark("lf-boot-vor-source");
  const source = injected ?? debugCreateMockSource();
  mark("lf-boot-nach-source");
  const sim = source.view;
  const isMockSource = source.kind === "mock";
  const bindSource = injected !== null && !isMockSource ? (injected as any) : null;
  const playerCombat = bindSource?.combatMode === "player";
  const lowRes = { w: initSurf.w, h: initSurf.h };
  const hudRes = { w: 1280, h: 720 };
  const clock = { last: performance.now(), rafId: 0, bootReady: false, contextLost: false, appHidden: false };
  const metrics = {
    jsAvg: 0, jsMax: 0, billboardsAvg: 0, billboardsMax: 0, detailsAvg: 0, detailsMax: 0,
    worldAvg: 0, worldMax: 0, hudAvg: 0, hudMax: 0, fxJsAvg: 0, fxJsMax: 0,
    postTSec: 0, postRenderAvg: 0, postRenderMax: 0, hudOpsCount: 0,
  };
  const ctx = createContext({
    profile, q, options, anchor, ortDef, canvas, canvas2: canvas, stage, renderer, scene, camera, post, clock,
    source, sim, injected, isMockSource, bindSource, playerCombat, flow: null, lowRes, hudRes, metrics,
    statusEl, loadingEl, loadingFill, loadingStep, loadingPct, setLoading, setTestHinweis, initSurf,
  } as any) as AppContext;
  for (const mod of modules) {
    mark(`lf-boot-mod-${mod.name}-vor`);
    const inst = mod.create(ctx);
    if (inst) (ctx.modules ??= {})[mod.name] = inst;
    mark(`lf-boot-mod-${mod.name}-nach`);
    k553Mark(`mod-${mod.name}`);
  }
  mark("lf-boot-module-ende");
  // Szene-Reihenfolge der Bereiche wie im gewachsenen Entry (Renderer-Sortierung):
  // ground-pebbles vor world, powerups vor props, pickups/chest vor figures3d.
  const moveBefore = (obj: any, anchor: any): void => {
    if (!obj || !anchor) return;
    const arr = scene.children;
    const oi = arr.indexOf(obj);
    const ai = arr.indexOf(anchor);
    if (oi < 0 || ai < 0) return;
    arr.splice(oi, 1);
    const ni = arr.indexOf(anchor);
    arr.splice(ni, 0, obj);
  };
  const insertBefore = (objs: any[], anchor: any): void => {
    if (!anchor) return;
    const arr = scene.children;
    const list = objs.filter((o) => o && arr.includes(o));
    for (const o of list) arr.splice(arr.indexOf(o), 1);
    let ni = arr.indexOf(anchor);
    if (ni < 0) return;
    for (const o of list) arr.splice(ni++, 0, o);
  };
  moveBefore(ctx.world.groundProps.group, ctx.world.world.group);
  moveBefore(ctx.hud.powerupsLayer.mesh, ctx.world.props.group);
  insertBefore([
    ctx.effects.pickups.mesh,
    ctx.effects.chestStage.mesh,
    ctx.effects.chestStage.shadows,
    (ctx.effects.chestStage as any).contact,
  ], ctx.figures.figure3d.group);
  ctx.hud.initFlow();
  k553Mark("flow");
  const offTokens = String(q.get("off") ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (offTokens.length) {
    scene.traverse((o) => {
      const nm = (o.name || "").toLowerCase();
      if (nm && offTokens.some((t) => nm === t || nm.includes(t))) o.visible = false;
    });
  }
  renderer.info.autoReset = false;
  mark("lf-boot-vor-loop");
  createLoop(ctx);
  mark("lf-boot-nach-loop");
  ctx.debugApi = createDebugApi(ctx);
  mark("lf-boot-ende");
}

export function bootBrowser(): void {
  const q = new URLSearchParams(location.search);
  const tablet = q.get("quality") === "tablet";
  setTabletDefault(tablet);
  const propProbe = q.get("propProbe") === "moor-queen";
  const propProbeBellGolem = q.get("propProbe") === "bell-golem";
  const simBind = q.get("sim") === "bind";
  const mockDebug = q.get("mock") === "1";
  // Spur KARTE: Standard-Ort Friedhof fuer alle Spielpfade (?ort=0 = alte Welt).
  setDefaultOrt(q.get("ort") === "0" ? null : FRIEDHOF);
  const hitStopEnabled = q.get("hitstop") !== "0";
  setHitStopDefault(hitStopEnabled);
  if (q.get("deko") === "1") { void import("../dekoScene").then((m) => m.startDekoScene()); } else if (propProbe) {
    bootMoorQueenPropProbe();
  } else if (propProbeBellGolem) {
    bootBellGolemPropProbe();
  } else if (!simBind && !mockDebug) {
    // M2-Normalstart: Titel -> Charakterwahl -> Run (echte Sim, vollstaendiger
    // Spielpfad mit Spieler-HP/Tod, Archetyp-KI, Boss-Angriffen und Ergebnis).
    enableBindCombat("player");
    const seedRaw = Number(q.get("seed"));
    const seed = Number.isFinite(seedRaw) && seedRaw > 0 ? Math.floor(seedRaw) : SIM_BIND_SEED;
    const charRaw = q.get("char") ?? q.get("character");
    const character: CharacterId | undefined = charRaw === "mira" || charRaw === "kael" ? charRaw : undefined;
    const botRaw = q.get("bot") ?? q.get("auto");
    const bot: BindBotMode = botRaw === "good" ? "good" : botRaw === "weak" ? "weak" : "none";
    const autoStart = q.get("start") === "1" || q.get("start") === "run" || q.get("auto") === "1" || (botRaw !== null && botRaw !== "");
    try { performance.mark("lf-boot-sim-start"); } catch {}
    const source = createSimBindSource(seed, { combat: "player", fullGame: true, character, bot, god: q.get("god") === "1", tablet, horde: q.get("horde") !== "0" });
    try { performance.mark("lf-boot-sim-ende"); } catch {}
    startAppWithBrowserModules({ simSource: source, flowMode: autoStart ? "run" : "title", initialCharacter: character, seed });
  } else if (simBind && (q.get("seed") || q.get("char") || q.get("character"))) {
    enableBindCombat(q.get("combat") === "bot" ? "bot" : "player");
    const seedRaw = Number(q.get("seed"));
    const seed = Number.isFinite(seedRaw) && seedRaw > 0 ? Math.floor(seedRaw) : SIM_BIND_SEED;
    const charRaw = q.get("char") ?? q.get("character");
    const character: CharacterId | undefined = charRaw === "mira" || charRaw === "kael" ? charRaw : undefined;
    startAppWithBrowserModules({
      simSource: createSimBindSource(seed, { character, fullGame: q.get("full") === "1", god: q.get("god") === "1", tablet }),
      flowMode: "run", initialCharacter: character, seed,
    });
  } else {
    if (simBind && q.get("combat") !== "0") enableBindCombat(q.get("combat") === "bot" ? "bot" : "player");
    startAppWithBrowserModules(simBind ? { simSource: createSimBindSource() } : {});
  }
}

// Von main.ts gesetzt, damit bootBrowser die sichtbare Modulliste nutzt.
let startAppWithBrowserModules: (options: RendererOptions) => void = () => {};
export function setBrowserStarter(fn: (options: RendererOptions) => void): void {
  startAppWithBrowserModules = fn;
}
