/** Frame-Schleife, Prewarm und Kontextverlust; ruft die Module in fester Reihenfolge. */
import * as THREE from "three";
import type { AppContext } from "./context";
import { Messung } from "../messung";
import { pxToM } from "../../sim/units";
import { requestCappedFrame } from "../../ui/frameCap";
import { requestVsyncFrame } from "../../ui/frameCap";
import { createUltraRuntime } from "../quality/ultraRuntime";
import { hochladen, hochladenShader, hochladenShaderArten, hochladenShaderHintergrundGestaffelt, starteShaderHintergrund, hochladenTextur, texturBytes, hatParallelesShaderLink, setzeSpielZielPost, zeichneObjektVerdeckt } from "../../laden/hochladen";
import { shaderSchluessel, istSichtbar, istLeer, type ShaderKandidat } from "../../laden/shader";
import { blendeLeereAus } from "../../laden/leerAusblenden";
import { faelligeEintraege, ladePlan } from "../../laden/plan";
import { setzeLadePhase } from "../../laden/fetch";
import { gibBilderFrei } from "../../laden/bildAufschub";
import { meldeStartBereit, setzeNachOrtRebuild } from "../../laden/ortStart";
import { makeVatFadeMaterial } from "../effekte/verdeckung";
import type { CharacterId } from "../../data/types";
import { tabletTitelLaden } from "./tabletLaden";

/** K426: vorgewaermte Fade-/Schatten-Platzhalter am Leben halten, damit die
 *  Programme im Renderer-Cache bleiben (sonst raeumt three sie beim Dispose). */
const k426Gehalten: Array<THREE.Object3D | THREE.Material> = [];

export function createLoop(ctx: AppContext) {
  const { profile, q, renderer, scene, camera, post, source, sim, bindSource, playerCombat, canvas, lowRes, metrics } = ctx;
  const tabletQuality = profile.tablet;
  const usePost = profile.usePost;
  setzeSpielZielPost(usePost);
  const probe = profile.probe;
  const clock = ctx.clock;
  // Tablet: feste 30 FPS im 60-Hz-rAF. Schwelle 27 ms statt "jeden zweiten
  // rAF ueberspringen": faellt ein vsync aus (Android-Compositor), wuerde der
  // naechste rAF uebersprungen und ein 50-ms-Bild entstehen; so wird bei
  // 33,4 ms gezeichnet. Debug ?hz=60.
  const tabletHalfRate = q.get("hz") !== "60";
  const TABLET_FRAME_MS = 1000 / 30;
  let tabletNextAt = 0;
  let lastStatusAt = 0;
  let lastStatusText = "";
  // K518: In der Pause bleibt die Sim stehen, aber Laterne glimmt und Nebel
  // zieht weiter (eigene visuelle Zeit, kein Sim-Fortschritt).
  let pauseVisualOffset = 0;
  const probeFinish = q.get("finish") === "1";
  // STRUKTUR L3/L4: Ladeplan aus den echten Wellendaten. Startpaket sofort,
  // alles andere spaetestens 45 s vor dem ersten moeglichen Auftritt.
  const vorladenAlles = q.get("vorladen") === "alles";
  // K352: Diagnose-Schalter fuer die Ursachenprobe (An/Aus je Vorwaerme-Teil).
  const k352Aus = new Set((q.get("k352") ?? "").split(",").filter(Boolean));
  const k426Aus = new Set((q.get("k426") ?? "").split(",").filter(Boolean));
  const ohneCompile = k352Aus.has("ohneCompile");
  const ohneInitTexture = k352Aus.has("ohneInitTexture");
  const ohneVorschau = k352Aus.has("ohneVorschau");
  const ohnePcVat = k352Aus.has("ohnePcVat");
  const frameprobe = q.get("frameprobe") === "1";
  let fpLast = 0;
  const startChar = ctx.options.initialCharacter ?? (bindSource as unknown as { character?: CharacterId } | null)?.character ?? "mira";
  const ladeCharacter: CharacterId = startChar === "kael" ? "kael" : "mira";
  const plan = ladePlan({
    seed: ctx.options.seed ?? 90210,
    character: ladeCharacter,
    alles: vorladenAlles,
    fruehTier0: !!bindSource && !bindSource.fullGame,
  });
  const planGestartet = new Set<string>();
  const startePlanEintrag = (id: string, art: string): void => {
    if (planGestartet.has(id)) return;
    planGestartet.add(id);
    if (art === "gegner") {
      const start = plan.start.some((e) => e.art === "gegner" && e.id === id);
      const job = start && ctx.profile.tablet && ctx.figures.figure3d.nutztStartPaket(id) ? ctx.figures.figure3d.sicherStart(id) : ctx.figures.figure3d.sicher(id);
      void job.catch((e: unknown) => console.warn("[laden] Gegner", id, e));
    } else if (art === "boss" && typeof ctx.figures.figureBoss3d.sicher === "function") {
      void ctx.figures.figureBoss3d.sicher(id).catch((e: unknown) => console.warn("[laden] Boss", id, e));
    } else if (art === "held") {
      void ctx.figures.figureHero3d.sicher(id).catch((e: unknown) => console.warn("[laden] Held", id, e));
    }
  };
  const sicherBis = async (tS: number): Promise<void> => {
    const faellig = faelligeEintraege(plan, tS);
    const jobs: Promise<unknown>[] = [];
    for (const e of faellig) {
      planGestartet.add(e.id);
      if (e.art === "gegner") jobs.push(e.start && ctx.profile.tablet && ctx.figures.figure3d.nutztStartPaket(e.id) ? ctx.figures.figure3d.sicherStart(e.id) : ctx.figures.figure3d.sicher(e.id));
      else if (e.art === "boss" && typeof ctx.figures.figureBoss3d.sicher === "function") {
        jobs.push(ctx.figures.figureBoss3d.sicher(e.id));
      } else if (e.art === "held") {
        jobs.push(ctx.figures.figureHero3d.sicher(e.id));
      }
    }
    const res = await Promise.allSettled(jobs);
    for (let i = 0; i < res.length; i++) {
      if (res[i].status === "rejected") console.warn("[laden] sicherBis:", (res[i] as PromiseRejectedResult).reason);
    }
  };
  // STRUKTUR L6: Neustart ohne Seitenwechsel (Sim, Figuren, Effekte, HUD).
  ctx.neustart = (char: CharacterId, seed: number): void => {
    const src = bindSource as unknown as { neuStarten?: (s: number) => void } | null;
    if (!src?.neuStarten) return;
    src.neuStarten(seed);
    ctx.hud.levelupFeed?.reset?.();
    ctx.hud.powerupsLayer && (ctx.hud.powerupsLayer.pops.length = 0);
    if (bindSource?.playerStartBuild) ctx.hud.powerupsLayer.build = bindSource.playerStartBuild();
    ctx.figures.figure3d?.debugReset?.();
    ctx.figures.figure3d?.setOverride?.(null);
    ctx.figures.figureBoss3d?.debugReset?.();
    ctx.figures.figureHero3d?.resetFx?.();
    ctx.figures.heroLayer?.resetFx?.();
    ctx.effects?.resetRun?.();
    ctx.damageNumbers?.clear?.();
    void char;
  };
  ctx.ladePlan = plan;
  ctx.sicherBis = sicherBis;
  ctx.ladePlanTick = (tS: number): void => {
    for (const e of faelligeEintraege(plan, tS)) {
      if (e.art !== "held" && !planGestartet.has(e.id)) startePlanEintrag(e.id, e.art);
    }
  };
  // K475: Teichufer-Modelle (schilf/totholz/stein/kiesel) laden auf dem
  // Tablet nach startBereit asynchron nach. Ihre Texturen vor dem ersten Bild
  // ueber die 3-ms-Schlange hochladen und die Netze bis dahin ausblenden,
  // sonst entsteht beim ersten Zeichnen ein 60-85-ms-GPU-Stillstand.
  const pondBereit = new WeakSet<THREE.Object3D>();
  const pondLaufend = new Set<THREE.Object3D>();
  const pondShoreVorBild = (): void => {
    if (!tabletQuality) return;
    const grp = scene.getObjectByName("pond-shore");
    if (!grp) return;
    for (const o of grp.children) {
      if (pondBereit.has(o) || pondLaufend.has(o)) continue;
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) { pondBereit.add(o); continue; }
      const mats = (Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) as unknown as Array<Record<string, unknown>>;
      const texte = new Set<THREE.Texture>();
      for (const m of mats) {
        if (!m) continue;
        for (const k of ["map", "normalMap", "emissiveMap", "roughnessMap", "metalnessMap", "aoMap", "alphaMap"]) {
          const t = m[k] as THREE.Texture | null;
          if (t && (t as THREE.Texture).isTexture) texte.add(t);
        }
      }
      if (texte.size === 0) { pondBereit.add(o); continue; }
      pondLaufend.add(o);
      mesh.visible = false;
      const jobs: Promise<void>[] = [];
      let i = 0;
      for (const t of texte) {
        jobs.push(hochladenTextur(renderer, t, `pond:${o.name || mesh.name}:${i++}`, texturBytes(t)).catch(() => {}));
      }
      void Promise.all(jobs).then(() => {
        pondLaufend.delete(o);
        pondBereit.add(o);
        mesh.visible = true;
      });
    }
  };
  let finishAvg = 0, finishMax = 0;
  let messung: Messung | null = null;
  if (q.get("messung") === "1") {
    messung = new Messung({
      gl: renderer.getContext() as WebGL2RenderingContext,
      info: renderer.info,
      getSize: () => ({ w: lowRes.w, h: lowRes.h }),
      getResFactor: () => (tabletQuality ? ctx.resolution.dynScale : ctx.resolution.dynScale),
    });
  }
  ctx.messung = messung;
  const flow = ctx.hud.flow;
  const ultra = profile.ultra ? createUltraRuntime(ctx) : null;
  if (ultra) {
    ctx.ultra = ultra;
    post.setUltraHooks(ultra.hooks);
  }

  function frame(now: number): void {
    if (clock.contextLost || clock.appHidden) return;
    if (tabletQuality && tabletHalfRate) {
      // K522: feste 33,3-ms-Rasterung statt Neustart ab jetzt. Ein leicht
      // spaetes Bild rutscht auf den naechsten 60-Hz-Tick, das folgende holt
      // den Rasterplatz wieder ein (kein 33/50-Wechsel ueber 25 fps).
      if (tabletNextAt === 0) tabletNextAt = now;
      if (now + 3 < tabletNextAt) {
        clock.rafId = requestVsyncFrame(frame);
        return;
      }
      tabletNextAt += TABLET_FRAME_MS;
      if (tabletNextAt < now - TABLET_FRAME_MS * 0.5) tabletNextAt = now + TABLET_FRAME_MS;
    }
    const t0 = performance.now();
    const fpGap = frameprobe && fpLast > 0 ? t0 - fpLast : 0;
    fpLast = t0;
    let fpSim = 0, fpFig = 0, fpFx = 0, fpRender = 0, fpHud = 0, fpPump = 0, fpFlow = 0;
    let fpLight = 0, fpBill = 0, fpPow = 0, fpPick = 0, fpBoss = 0;
    const rawDt = Math.max(0, (now - clock.last) / 1000);
    const realDt = Math.min(0.1, rawDt);
    clock.last = now;
    const timeScale = typeof window !== "undefined"
      ? ((window as unknown as { __lfTimeScale?: number }).__lfTimeScale ?? 1)
      : 1;
    let dt = realDt * Math.max(1, Math.min(60, timeScale)) * (ctx.k531?.deathTimeScale?.() ?? 1);
    if (flow?.paused) dt = 0;
    const pauseAmbience = !!flow?.paused && flow?.state === "pause";
    if (pauseAmbience) pauseVisualOffset += realDt;
    renderer.info.reset();
    const tSec = source.animTime() + pauseVisualOffset;
    ctx.frame = { tSec, dt, realDt, now };
    ctx.hud.tickClock(dt);
    ctx.hud.takeResolution();
    const levelupPaused = playerCombat && ctx.hud.levelupFeed.open;
    ctx.frame.levelupPaused = levelupPaused;
    ctx.input.update(dt);
    const tA = frameprobe ? performance.now() : 0;
    if (!levelupPaused) source.advance(dt);
    if (frameprobe) fpSim = performance.now() - tA;
    const tB = frameprobe ? performance.now() : 0;
    const tB1 = frameprobe ? performance.now() : 0;
    ctx.cameraSetup.applyMockPlayer(now, dt, sim, ctx.anchor);
    ctx.effects.observeTicks(source.tickNow?.() ?? 0);
    ctx.effects.setLevelUpAnchor();
    ctx.lighting.update(pauseAmbience ? realDt : dt);
    if (frameprobe) fpLight = performance.now() - tB1;
    const tB2 = frameprobe ? performance.now() : 0;
    ctx.figures.updateBillboardsAndFigures(dt);
    if (frameprobe) fpBill = performance.now() - tB2;
    const tB3 = frameprobe ? performance.now() : 0;
    ctx.hud.powerupsLayer.stepSim(dt);
    ctx.hud.powerupsLayer.render(pxToM(sim.playerX), pxToM(sim.playerZ), ctx.lighting.lights.lantern.position, tSec);
    if (frameprobe) fpPow = performance.now() - tB3;
    const tB4 = frameprobe ? performance.now() : 0;
    ctx.effects.updatePickupsAndChest(dt);
    if (frameprobe) fpPick = performance.now() - tB4;
    const tB5 = frameprobe ? performance.now() : 0;
    ctx.figures.updateBossesAndHero(dt);
    if (frameprobe) fpBoss = performance.now() - tB5;
    if (frameprobe) fpFig = performance.now() - tB;
    const tC = frameprobe ? performance.now() : 0;
    ctx.cameraSetup.update(dt);
    ctx.cameraSetup.updateWorldRim();
    ctx.effects.updateFx(dt);
    ctx.world.update(dt);
    ctx.lighting.endeBild(pauseAmbience ? realDt : dt, ctx.camera); // FREMD (KAMERA K335): Licht-Vorrat nach allem Melden anwenden
    ctx.figures.upgradeFigureTextures();
    ultra?.update(dt);
    blendeLeereAus(scene);
    if (frameprobe) fpFx = performance.now() - tC;
    const tPost = performance.now();
    pondShoreVorBild();
    messung?.beginGpu();
    if (usePost) {
      post.render(scene, camera);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
    messung?.endGpu();
    if (probeFinish) {
      const tf = performance.now();
      renderer.getContext().finish();
      const fd = performance.now() - tf;
      finishAvg = finishAvg * 0.9 + fd * 0.1;
      if (fd > finishMax) finishMax = fd;
    }
    if (frameprobe) fpRender = performance.now() - tPost;
    const tH = frameprobe ? performance.now() : 0;
    metrics.postTSec = tSec;
    ctx.effects.updateDamageNumbers(dt);
    const postJs = performance.now() - tPost;
    metrics.postRenderAvg = metrics.postRenderAvg * 0.95 + postJs * 0.05;
    if (postJs > metrics.postRenderMax) metrics.postRenderMax = postJs;
    ctx.hud.update(dt);
    if (frameprobe) fpHud = performance.now() - tH;
    const tP = frameprobe ? performance.now() : 0;
    // Im Spiel hoechstens 3 ms je Bild fuer Nachladen (Texturen/Netze/Shader).
    hochladen.pump();
    // Fahrplan: naechste Klassen rechtzeitig vor dem ersten Auftritt starten.
    ctx.ladePlanTick?.(source.animTime());
    if (frameprobe) fpPump = performance.now() - tP;

    const hook = (window as unknown as { __lf3d?: { pending?: [number, number][] | null; last?: number[][] } }).__lf3d;
    if (probe && hook?.pending) {
      const gl = renderer.getContext();
      hook.last = hook.pending.map(([x, y]) => {
        const px = new Uint8Array(4);
        gl.readPixels(x, lowRes.h - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Array.from(px.slice(0, 3));
      });
      hook.pending = null;
    }
    if (ctx.statusEl && now - lastStatusAt >= 500) {
      const info = renderer.info;
      const txt =
        `render3d sight | sim ${source.label} | ${source.enemyCount?.() ?? sim.count} enemies | calls ${info.render.calls} tris ${info.render.triangles}`;
      if (txt !== lastStatusText) {
        lastStatusText = txt;
        ctx.statusEl.textContent = txt;
      }
      lastStatusAt = now;
    }
    const tF = frameprobe ? performance.now() : 0;
    flow?.update(realDt);
    messung?.tick(now);
    if (frameprobe) fpFlow = performance.now() - tF;
    const js = performance.now() - t0;
    if (frameprobe && (fpGap > 30 || js > 15)) {
      const w = window as unknown as { __fp?: unknown[] };
      (w.__fp ??= []).push({
        t: +tSec.toFixed(2), gap: +fpGap.toFixed(1), js: +js.toFixed(1),
        sim: +fpSim.toFixed(1), fig: +fpFig.toFixed(1), fx: +fpFx.toFixed(1),
        light: +fpLight.toFixed(1), bill: +fpBill.toFixed(1), pow: +fpPow.toFixed(1), pick: +fpPick.toFixed(1), boss: +fpBoss.toFixed(1),
        ren: +fpRender.toFixed(1), hud: +fpHud.toFixed(1), pump: +fpPump.toFixed(1),
        flow: +fpFlow.toFixed(1),
        lvl: (source as unknown as { level?: number }).level ?? null,
        alive: sim.count, open: !!ctx.hud.levelupFeed?.open,
      });
      if ((w.__fp as unknown[]).length > 120) (w.__fp as unknown[]).shift();
    }
    metrics.jsAvg = metrics.jsAvg * 0.95 + js * 0.05;
    if (js > metrics.jsMax) metrics.jsMax = js;
    ctx.resolution.updateDynRes(tabletQuality ? rawDt : dt);
    if (tabletQuality) clock.rafId = requestVsyncFrame(frame);
    else requestCappedFrame(frame);
  }
  const scheduleFrame = (): void => {
    if (tabletQuality) clock.rafId = requestVsyncFrame(frame);
    else requestCappedFrame(frame);
  };

  const lostEl = document.createElement("div");
  lostEl.style.cssText = "position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;" +
    "background:rgba(6,7,12,0.92);color:#ffd9a0;font:600 20px ui-monospace,monospace;text-align:center;padding:24px;touch-action:none;";
  lostEl.textContent = "GRAFIKKONTEXT VERLOREN — warte auf Wiederherstellung …";
  document.body.appendChild(lostEl);
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    clock.contextLost = true;
    cancelAnimationFrame(clock.rafId);
    flow?.pauseForBackground();
    flow?.audio.suspend();
    lostEl.style.display = "flex";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    clock.contextLost = false;
    lostEl.style.display = "none";
    clock.last = performance.now();
    if (clock.bootReady) scheduleFrame();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      clock.appHidden = true;
      cancelAnimationFrame(clock.rafId);
      flow?.pauseForBackground();
      flow?.audio.suspend();
    } else {
      clock.appHidden = false;
      clock.last = performance.now();
      flow?.audio.resume();
      if (!clock.contextLost && clock.bootReady) scheduleFrame();
    }
  });
  window.addEventListener("pagehide", () => {
    clock.appHidden = true;
    cancelAnimationFrame(clock.rafId);
    flow?.audio.suspend();
  });

  // STRUKTUR L2/L4: Figuren-Netze werden gestaffelt (3 ms im Spiel) hochgeladen.
  ctx.figures?.figure3d?.setUploadContext?.(renderer, scene, camera);
  ctx.figures?.figureHero3d?.setUploadContext?.(renderer, scene, camera);
  ctx.figures?.figureBoss3d?.setUploadContext?.(renderer, scene, camera);
  // K369: Held-Licht-Patch vor dem Kompilieren anwenden (kein neuer Schluessel
  // nach dem Start).
  ctx.figures?.figure3d?.setzePatchHaken?.(() => {
    try { ctx.lighting.update(0); } catch { /* defensiv */ }
    // K352: PC-Gegner bekommen den k8-Fade-Patch (alphaHash + eigener Key)
    // vor dem Vorwaermen, sonst entsteht beim ersten Auftritt ein neues Programm.
    try { ctx.effects?.updateFx?.(0.2); } catch { /* defensiv */ }
  });
  // K369: Nach dem Ort-Rebuild (Rest-Modelle) sofort den Vordergrund-Scan
  // ausloesen, damit neue Meshes gepatcht sind, bevor sie gezeichnet werden.
  const ortMeshesVorher = new WeakSet<THREE.Object3D>();
  const sammleOrtMeshes = (): THREE.Object3D[] => {
    const out: THREE.Object3D[] = [];
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o); });
    return out;
  };
  setzeNachOrtRebuild(() => {
    if (typeof performance !== "undefined") performance.mark("lf-k369-hook-start");
    try { ctx.cameraSetup?.update(0.1); } catch { /* defensiv */ }
    if (typeof performance !== "undefined") performance.mark("lf-k369-hook-scan-ende");
    // K369: Texturen der Rest-Modelle ueber die 3-ms-Schlange hochladen statt
    // alle zusammen beim ersten Bild (74-ms-Block). Meshes bleiben bis dahin
    // unsichtbar.
    try {
      const neu = sammleOrtMeshes().filter((o) => !ortMeshesVorher.has(o));
      const texJobs = new Map<THREE.Texture, Promise<void>>();
      for (const o of neu) {
        const mesh = o as THREE.Mesh;
        const rawMat = mesh.material;
        const mats = (Array.isArray(rawMat) ? rawMat : rawMat ? [rawMat] : []) as unknown as Array<Record<string, unknown>>;
        const texte = new Set<THREE.Texture>();
        for (const m of mats) {
          for (const k of Object.keys(m)) {
            const v = m[k] as THREE.Texture | null;
            if (v && (v as THREE.Texture).isTexture) texte.add(v);
          }
          const u = m.uniforms as Record<string, { value?: unknown }> | undefined;
          if (u) for (const k of Object.keys(u)) {
            const v = u[k]?.value as THREE.Texture | null;
            if (v && (v as THREE.Texture).isTexture) texte.add(v);
          }
        }
        if (texte.size === 0) continue;
        const jobs: Promise<void>[] = [];
        for (const t of texte) {
          let job = texJobs.get(t);
          if (!job) {
            job = hochladenTextur(renderer, t, `${mesh.name}:tex`, texturBytes(t)).catch(() => {});
            texJobs.set(t, job);
          }
          jobs.push(job);
        }
        mesh.visible = false;
        void Promise.all(jobs).then(() => { mesh.visible = true; });
      }
    } catch { /* defensiv */ }
    if (typeof performance !== "undefined") performance.mark("lf-k369-hook-ende");
  });
  const prewarmOn = profile.prewarmOn;
  // STRUKTUR L5: Beim Titel erscheint der Titel sofort (sobald Schrift da ist),
  // das Startpaket laedt dahinter mit einem feinen Balken.
  const titelFrueh = ctx.options.flowMode === "title";
  let startBalken: HTMLDivElement | null = null;
  const setzeBalken = (p: number): void => {
    if (startBalken) startBalken.style.width = `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;
  };
  ctx.startBereit = false;
  let shaderRest: ShaderKandidat[] = [];
  const warmHalten: THREE.Object3D[] = [];
  const prewarmPromise: Promise<void> = (async () => {
    if (!prewarmOn) {
      if (ctx.loadingEl) ctx.loadingEl.style.display = "none";
      // Auch im Probe-Pfad (?prewarm=0) das Startpaket laden, bevor der erste
      // Frame Gegner zeichnet (sonst Ersatzkasse + Protokollfehler, K337).
      hochladen.setModus("laden");
      try { await sicherBis(0); } catch { /* defensiv */ }
      hochladen.setModus("spiel");
      // K522: am Tablet nur ein Upload-Stueck je Bild (GPU-Upload blockiert
      // sonst in Buendeln 50-200 ms, K522-Lastprobe 1:15).
      if (tabletQuality) hochladen.setBudget(0.01);
      // K355: auch ohne Vorwaermen die Startgegner laden, bevor die Sim laeuft
      // (sonst erscheinen Gegner vor ihrer Klasse, z. B. skeleton im PC-Profil).
      try { await ctx.figures.figure3d.ready; } catch { /* defensiv */ }
      const warBereit = clock.bootReady;
      ctx.startBereit = true;
      if (typeof performance !== "undefined") performance.mark("lf-startbereit");
      clock.bootReady = true;
      clock.last = performance.now();
      if (!warBereit && !clock.contextLost && !clock.appHidden) scheduleFrame();
      setTimeout(() => {
        setzeLadePhase(false);
        gibBilderFrei();
        meldeStartBereit();
        hochladenShaderHintergrundGestaffelt(renderer, scene, camera, shaderRest);
        ctx.figures.figure3d.ladeNachStart?.();
      }, 0);
      return;
    }
    // K62: Auch auf dem PC startet der Lauf erst, wenn die Modelle der Welt
    // geladen sind (Ladebild statt grauer Platzhalter in den ersten Sekunden).
    // Titel-Flow: Titel steht schon, Startpaket laedt dahinter (feiner Balken).
    if (titelFrueh && !tabletQuality) {
      try {
        const fonts = (document as unknown as { fonts?: { load?: (f: string) => Promise<unknown> } }).fonts;
        if (fonts?.load) await Promise.race([fonts.load("900 142px Cinzel"), new Promise((r) => setTimeout(r, 800))]);
      } catch { /* defensiv */ }
      if (ctx.loadingEl) ctx.loadingEl.style.display = "none";
      startBalken = document.createElement("div");
      startBalken.id = "lf-start-balken";
      startBalken.style.cssText = "position:fixed;left:0;bottom:0;height:2px;width:0%;z-index:130;pointer-events:none;" +
        "background:linear-gradient(90deg,#7d5c30,#e8b76a);box-shadow:0 0 8px rgba(232,183,106,.45);transition:width .08s linear,opacity .2s linear;opacity:1;";
      document.body.appendChild(startBalken);
      setzeBalken(0.01);
    } else if (ctx.loadingEl) {
      ctx.loadingEl.style.display = "flex";
    }
    const setLoading = (p: number, step: string): void => {
      ctx.setLoading(p, step);
      setzeBalken(p);
    };
    const frameYield = () => new Promise<void>((res) => requestAnimationFrame(() => res()));
    const pumpMitFortschritt = async (von: number, bis: number, label: string, total: number): Promise<void> => {
      let rest = total;
      while (hochladen.offen > 0) {
        hochladen.pump();
        rest = hochladen.offen;
        setLoading(von + (bis - von) * (1 - rest / Math.max(1, total)), label);
        if (hochladen.offen > 0) await frameYield();
      }
      setLoading(bis, label);
    };
    hochladen.zuruecksetzen();
    hochladen.setModus("laden");
    // K407: PC gibt die zurueckgehaltenen FX-Atlas-Bilder schon im Ladeablauf
    // frei und laedt die Atlas-Textur vor startBereit hoch (erster Treffer
    // ~31 s sonst 50 ms GPU-Stillstand durch den ersten Atlas-Upload).
    if (!tabletQuality) gibBilderFrei();
    try {
      // K553: Am Tablet laedt der Titel zuerst nur, was er zeigt (fester
      // Friedhof, Boden, Heldin, Titel-Shader), blendet dann weich vom
      // Ladebild in den Titel und laedt Startgegner/Rest danach mit 8 ms/Bild.
      // Innerhalb von try/finally, damit startBereit/Freigabe sicher kommen.
      if (tabletQuality && titelFrueh) {
        await tabletTitelLaden(ctx, {
          clock,
          setzeBalken,
          starteFrame: () => {
            if (clock.bootReady) return;
            clock.bootReady = true;
            clock.last = performance.now();
            scheduleFrame();
          },
        });
        return;
      }
      setLoading(0.02, "Lade Welt …");
      const waits: Promise<unknown>[] = [
        ctx.world.props.ready, ctx.world.groundProps.ready, ctx.world.grassBushes.ready, ctx.world.mushrooms.ready,
        ctx.world.world.groundReady, ctx.world.landmarks.ready, ctx.figures.figure3d.ready,
        ctx.figures.figureHero3d.ready, ctx.figures.figureBoss3d.ready,
      ];
      if (ctx.figures.bossLoad) waits.push(ctx.figures.bossLoad);
      let done = 0;
      const total = waits.length;
      await Promise.all(waits.map((p) => Promise.resolve(p).catch(() => {}).then(() => {
        done++;
        setLoading(0.05 + 0.42 * (done / total), "Lade Welt …");
      })));
      // Startpaket aus dem Fahrplan (bei ?vorladen=alles alles bis zum Ende).
      if (vorladenAlles) {
        await Promise.all([
          ctx.figures.figureHero3d.sicher("mira").catch(() => {}),
          ctx.figures.figureHero3d.sicher("kael").catch(() => {}),
        ]);
      }
      await sicherBis(vorladenAlles ? Infinity : 0);
      const vatModul = await import("../licht/vatVorwaermen");
      // K522: Tablet laedt ALLE Gegnerklassen und Bosse vor startBereit.
      // Nach startBereit stallen Textur-Uploads und Shader-Links sonst als
      // 50-200-ms-Bilder im laufenden Spiel (auch 9:15/14:15/19:15 im Dauerlauf).
      if (tabletQuality) {
        ctx.vorwaermKlassen = ctx.ladePlan.eintraege
          .filter((e: { art: string }) => e.art === "gegner" || e.art === "boss")
          .map((e: { id: string; art: string }) => ({ id: e.id, art: e.art }));
      }
      await vatModul.klassenNachStart(ctx);
      await vatModul.vatVariantenVorwaermen(ctx); // FREMD (KAMERA K347): VAT-/Renderziel-Varianten im Ladebild backen
      setLoading(0.47, "Lade Figuren …");
      await frameYield();
      const textures = new Map<any, string>();
      const addTex = (t: unknown, name: string): void => {
        const tex = t as any;
        if (!tex || !tex.isTexture) return;
        if (!tex.image && !tex.isCompressedTexture) return;
        // K352: nur das Tablet haelt lazy VAT-Texturen zurueck; PC waermt die
        // Startgegner-VAT-Karte im Ladeablauf vor (sonst Upload-Block im 1. Bild).
        if (tex.userData?.lazy === true && tabletQuality) return;
        if (!textures.has(tex)) textures.set(tex, name);
      };
      // K369: Programm-Varianten der Rest-Ort-Modelle (und der Fade-Patches)
      // mit Platzhaltern vorwaermen, ohne die Modelldateien zu laden. Die
      // echten Patches laufen ueber foregroundFade/verdeckung, damit der
      // kompilierte Shader-Code identisch ist.
      const warmTex = (): THREE.DataTexture => {
        const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
        t.needsUpdate = true;
        return t;
      };
      const warmGeo = (h = 0.02): THREE.BufferGeometry => {
        const g = new THREE.BoxGeometry(0.02, h, 0.02);
        return g;
      };
      const warmInst = (name: string, mat: THREE.Material, geo: THREE.BufferGeometry = warmGeo()): THREE.InstancedMesh => {
        const m = new THREE.InstancedMesh(geo, mat, 1);
        m.name = name;
        m.setMatrixAt(0, new THREE.Matrix4());
        m.instanceMatrix.needsUpdate = true;
        m.frustumCulled = false;
        return m;
      };
      // K352: PC nutzt MeshStandardMaterial (PBR) statt Tablet-Lambert.
      // Die Platzhalter tragen dieselben Karten-Flags wie die echten Rest-Ort-
      // Materialien (map/normal/roughness/ao, alphaTest, transparent, side),
      // damit der Programm-Schluessel identisch ist.
      const warmMat = (opts: {
        map?: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture;
        metalnessMap?: THREE.Texture; aoMap?: THREE.Texture; emissiveMap?: THREE.Texture;
        alphaTest?: number; transparent?: boolean; side?: THREE.Side; physical?: boolean;
      }): THREE.Material => {
        if (tabletQuality) {
          return new THREE.MeshLambertMaterial({
            map: opts.map, normalMap: opts.normalMap, alphaTest: opts.alphaTest,
            transparent: opts.transparent, side: opts.side,
          });
        }
        const args = {
          map: opts.map ?? null, normalMap: opts.normalMap ?? null,
          roughnessMap: opts.roughnessMap ?? null, metalnessMap: opts.metalnessMap ?? null,
          aoMap: opts.aoMap ?? null, emissiveMap: opts.emissiveMap ?? null,
          alphaTest: opts.alphaTest ?? 0, transparent: opts.transparent ?? false,
          side: opts.side ?? THREE.FrontSide, roughness: 1, metalness: 0,
        };
        return opts.physical ? new THREE.MeshPhysicalMaterial(args) : new THREE.MeshStandardMaterial(args);
      };
      try {
        if (!ohneCompile) {
          const plain = new THREE.Group();
          plain.name = "lf-warm-plain";
          plain.userData.lfWarm = true;
          const pTex = warmTex();
          plain.add(warmInst("lf-warm-p1", warmMat({
            map: pTex, normalMap: pTex, alphaTest: 0.5, side: THREE.DoubleSide,
          })));
          plain.add(warmInst("lf-warm-p2", warmMat({
            map: pTex, transparent: true, side: THREE.BackSide,
          })));
          plain.add(warmInst("lf-warm-p3", warmMat({
            map: pTex, transparent: true, side: THREE.FrontSide,
          })));
          if (tabletQuality) {
            // K426 R2: Held-GLB wird auf dem Tablet via applyTabletFigureMaps
            // zu MeshLambert (map+normalMap, fog:false) und linkte sonst beim
            // ersten sichtbaren Bild nach startBereit neu (onBeforeCompile(){}).
            const hTex = warmTex();
            const hMat = new THREE.MeshLambertMaterial({
              map: hTex, normalMap: hTex, fog: false, side: THREE.FrontSide,
            });
            const hMesh = new THREE.Mesh(warmGeo(1.0), hMat);
            hMesh.name = "lf-warm-lam";
            hMesh.frustumCulled = false;
            plain.add(hMesh);
          }
          if (!tabletQuality) {
            const sTex = warmTex();
            const baked = { map: sTex, normalMap: sTex, roughnessMap: sTex, metalnessMap: sTex };
            plain.add(warmInst("lf-warm-s1", warmMat({ ...baked, aoMap: sTex, side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s2", warmMat({ ...baked, side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s3", warmMat({ map: sTex, side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s4", warmMat({ map: sTex, transparent: true, side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s5", warmMat({ ...baked, alphaTest: 0.42, side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s6", warmMat({ ...baked, aoMap: sTex, emissiveMap: sTex, side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s7", warmMat({ side: THREE.DoubleSide })));
            plain.add(warmInst("lf-warm-s8", warmMat({ side: THREE.FrontSide })));
            plain.add(warmInst("lf-warm-s9", warmMat({ map: sTex, side: THREE.DoubleSide, physical: true })));
            plain.add(warmInst("lf-warm-s10", warmMat({ map: sTex, transparent: true, side: THREE.DoubleSide, physical: true })));
          }
          scene.add(plain);
          warmHalten.push(plain);
          const props = scene.getObjectByName("props");
          if (props) {
            const fTex = warmTex();
            const fBaked = { map: fTex, normalMap: fTex, roughnessMap: fTex, metalnessMap: fTex };
            const fg = warmInst("ort-prop-warm-fg", warmMat({
              ...fBaked, aoMap: fTex, alphaTest: tabletQuality ? 0.5 : 0, side: THREE.DoubleSide,
            }));
            fg.userData.foregroundFade = true;
            fg.userData.lfWarm = true;
            props.add(fg);
            warmHalten.push(fg);
            const kTex = warmTex();
            const k8 = warmInst("eiche-warm-k8", warmMat({
              map: kTex, normalMap: kTex, roughnessMap: kTex, metalnessMap: kTex, side: THREE.DoubleSide,
            }));
            k8.userData.lfWarm = true;
            props.add(k8);
            warmHalten.push(k8);
            if (!tabletQuality) {
              // PC-Varianten der Rest-Ort-Modelle (foregroundFade-gepatcht):
              // mit/ohne AO, Karten ohne Normalen (Efeu), Alpha-Test
              // (Gras/Farn), transparent (Spinnweben), Leuchtpilz (emissive).
              const vTex = warmTex();
              const vBaked = { map: vTex, normalMap: vTex, roughnessMap: vTex, metalnessMap: vTex };
              const varianten: Array<[string, Parameters<typeof warmMat>[0]]> = [
                ["fg-ao", { ...vBaked, aoMap: vTex, side: THREE.DoubleSide }],
                ["fg-noao", { ...vBaked, side: THREE.DoubleSide }],
                ["fg-map", { map: vTex, side: THREE.DoubleSide }],
                ["fg-alpha", { ...vBaked, alphaTest: 0.42, side: THREE.DoubleSide }],
                ["fg-blend", { map: vTex, transparent: true, side: THREE.DoubleSide }],
                ["fg-emis", { ...vBaked, aoMap: vTex, emissiveMap: vTex, side: THREE.DoubleSide }],
                ["fg-phys", { map: vTex, side: THREE.DoubleSide, physical: true }],
                ["fg-phys-alpha", { ...vBaked, alphaTest: 0.42, side: THREE.DoubleSide, physical: true }],
              ];
              for (const [name, opt] of varianten) {
                const m = warmInst(`ort-warm-${name}`, warmMat(opt));
                m.userData.lfWarm = true;
                m.userData.foregroundFade = true;
                props.add(m);
                warmHalten.push(m);
              }
              // Nicht-instanzierte Variante fuer den Mesh-Fade-Patch.
              const mTex = warmTex();
              const meshWarm = new THREE.Mesh(warmGeo(1.0), warmMat({
                map: mTex, normalMap: mTex, roughnessMap: mTex, metalnessMap: mTex, aoMap: mTex, side: THREE.DoubleSide,
              }));
              meshWarm.name = "ort-warm-mesh";
              meshWarm.userData.foregroundFade = true;
              meshWarm.userData.lfWarm = true;
              meshWarm.frustumCulled = false;
              props.add(meshWarm);
              warmHalten.push(meshWarm);
            }
          }
          // Scans laufen lassen: foregroundFade patcht Props/Baeume, verdeckung
          // den k8-Baum-Platzhalter.
          try { ctx.cameraSetup?.update(0); } catch { /* defensiv */ }
          try { ctx.effects?.updateFx?.(0); } catch { /* defensiv */ }
        }
      } catch { /* defensiv */ }
      const materials = new Map<THREE.Material, { name: string; obj: THREE.Object3D }>();
      const kandidaten: ShaderKandidat[] = [];
      const addMat = (m: unknown, name: string, obj: THREE.Object3D): void => {
        const mat = m as THREE.Material;
        if (!mat || !(mat as any).isMaterial) return;
        if (!materials.has(mat)) {
          materials.set(mat, { name, obj });
          kandidaten.push({ material: mat, name, objekt: obj });
        }
      };
      const istWarm = (o: THREE.Object3D): boolean => {
        for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData?.lfWarm) return true;
        return false;
      };
      const warmShader: ShaderKandidat[] = [];
      const warmMatSeen = new Set<THREE.Material>();
      const sammleWarm = (o: THREE.Object3D): void => {
        o.traverse((c) => {
          const m = c as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
          for (const mat of mats) {
            if (warmMatSeen.has(mat)) continue;
            warmMatSeen.add(mat);
            warmShader.push({ material: mat, name: `warm:${c.name || c.type}`, objekt: c });
          }
        });
      };
      const restObjekte = new Set<THREE.Object3D>();
      for (const w of warmHalten) sammleWarm(w);
      scene.traverse((o) => {
        if (istWarm(o)) return;
        const anyO = o as any;
        const baseName = anyO.name || anyO.type;
        addTex(anyO.userData?.vatTexture, `${baseName}:vat`);
        const mats = Array.isArray(anyO.material) ? anyO.material : anyO.material ? [anyO.material] : [];
        const geoAny = anyO.geometry as { isInstancedBufferGeometry?: boolean; instanceCount?: number } | undefined;
        const leerInstanced = !!geoAny?.isInstancedBufferGeometry && (geoAny.instanceCount ?? 0) === 0;
        if (mats.length > 0 && (istLeer(o) || !istSichtbar(o) || leerInstanced)) restObjekte.add(o);
        for (const m of mats) {
          const mm = m as Record<string, unknown>;
          for (const k of Object.keys(mm)) addTex(mm[k], `${baseName}:${k}`);
          addMat(m, baseName, o);
          const uniforms = (m as any).uniforms as Record<string, { value: unknown }> | undefined;
          if (uniforms) for (const [k, u] of Object.entries(uniforms)) addTex(u?.value, `${baseName}:u.${k}`);
        }
      });
      if (scene.environment) addTex(scene.environment, "scene:environment");

      // Eine Schlange fuer Texturen, Shader und Netze: 12 ms je Bild beim Laden.
      setLoading(0.48, "Lade Texturen …");
      await frameYield();
      if (!ohneInitTexture) {
        const texList = [...textures.entries()];
        for (const [tex, name] of texList) {
          void hochladenTextur(renderer, tex, name, texturBytes(tex)).catch(() => {});
        }
        await pumpMitFortschritt(0.48, 0.80, "Lade Texturen …", texList.length);
      }

      setLoading(0.80, "Backe Shader …");
      await frameYield();
      // K369: alle Tablet-VAT-Varianten (fern/nah x Emissive) und die
      // Held-Licht-Patches vor dem Backen vorbereiten.
      if (!ohneCompile) {
        if (typeof performance !== "undefined") performance.mark("lf-k369-vat-start");
        if (!(ohnePcVat && !tabletQuality)) {
          try {
            await ctx.figures.figure3d.waermeShaderVarianten?.(renderer, scene, camera, () => {
              try { ctx.lighting.update(0); } catch { /* defensiv */ }
            });
          } catch { /* defensiv */ }
        }
        if (typeof performance !== "undefined") performance.mark("lf-k369-vat-ende");
        // Mondlicht/Schatten vor dem Shader-Backen mit korrektem Ziel aufsetzen.
        try { ctx.lighting.update(0); } catch { /* defensiv */ }
        // K355: nur die Shader-Arten des Startpakets (sichtbare, nicht leere
        // Objekte; gleiche Arten einmal) uebersetzen und parallel fertigstellen.
        // Der eine verdeckte Waerme-Frame unten zeichnet die Szene einmal.
        const nachKey = new Map<string, ShaderKandidat>();
        const restKey = new Map<string, ShaderKandidat>();
        for (const k of kandidaten) {
          const key = shaderSchluessel(k.material, k.objekt);
          const startOk = istSichtbar(k.objekt) && !istLeer(k.objekt);
          if (startOk) { if (!nachKey.has(key)) nachKey.set(key, k); }
          else if (!restKey.has(key)) restKey.set(key, k);
        }
        for (const key of nachKey.keys()) restKey.delete(key);
        const startShader = [...nachKey.values()];
        const restShader = [...restKey.values()];
        // K369: uebrige Shader-Arten VOR startBereit anstossen (Programme
        // entstehen, renderer.info.programs bleibt im Spiel konstant), aber den
        // Link im Hintergrund fertig laufen lassen (Ladezeit bleibt <= K355).
        shaderRest = [];
        hochladen.setzeShaderZahl(startShader.length, kandidaten.length - startShader.length);
        const sofortShader = [...startShader, ...warmShader];
        const alleShader = [...sofortShader, ...restShader];
        if (typeof performance !== "undefined") performance.mark("lf-k369-kand-ende");
        if (hatParallelesShaderLink(renderer)) {
          const restLink = starteShaderHintergrund(renderer, scene, camera, restShader);
          await hochladenShaderArten(renderer, scene, camera, sofortShader, hochladen);
          // K407: PC zeichnet leere/versteckte Rest-Objekte (Pickups, Tod-
          // Staub, FX-Puffer ...) einmal verdeckt, damit Puffer/VAO/Pipeline
          // nicht beim ersten Treffer (~31 s) als 50-ms-Stillstand entstehen.
          if (!tabletQuality && restObjekte.size > 0) {
            try { await restLink; } catch { /* defensiv */ }
            for (const o of restObjekte) {
              try { zeichneObjektVerdeckt(renderer, scene, camera, o); } catch { /* defensiv */ }
            }
          }
        } else {
          for (const k of alleShader) {
            void hochladenShader(renderer, scene, camera, k.material, k.name, hochladen, k.objekt).catch(() => {});
          }
          await pumpMitFortschritt(0.80, 0.93, "Backe Shader …", alleShader.length);
        }
        if (typeof performance !== "undefined") performance.mark("lf-k369-shader-ende");
      }
      // K426: K8-Fade-Klon der echten (mit Held-Licht gepatchten) VAT-
      // Materialien vorwaermen. K347/K416 bauen ihren Fade-Platzhalter aus
      // einem synthetischen Schluessel ohne "-lf-hero-dim"; der erste
      // ausgeblendete Gegner (erster Tod, Sim 6,3 s) linkte darum 280 ms neu.
      if (!ohneCompile) {
        try {
          const gesehen = new Set<string>();
          const fadeRoot = new THREE.Group();
          fadeRoot.name = "k426-fade-warm";
          scene.traverse((o) => {
            const mesh = o as THREE.InstancedMesh;
            if (!mesh.isInstancedMesh || !/^fig3d-.*-(near|far)(-v\d+)?$/.test(mesh.name || "")) return;
            if (!mesh.geometry?.getAttribute?.("aAnim")) return;
            const src = mesh.material as THREE.Material | undefined;
            if (!src || typeof (src as { customProgramCacheKey?: unknown }).customProgramCacheKey !== "function") return;
            const key = String((src as { customProgramCacheKey: () => string }).customProgramCacheKey());
            if (gesehen.has(key)) return;
            gesehen.add(key);
            const geo = mesh.geometry;
            if (!geo.getAttribute("instanceFade")) {
              const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(mesh.instanceMatrix.count, 1)).fill(1), 1);
              attr.setUsage(THREE.DynamicDrawUsage);
              geo.setAttribute("instanceFade", attr);
            }
            const fade = makeVatFadeMaterial(src);
            k426Gehalten.push(fade);
            const p = new THREE.InstancedMesh(geo, fade, 1);
            if (mesh.instanceColor) p.instanceColor = mesh.instanceColor;
            p.count = 1;
            p.visible = true;
            p.frustumCulled = false;
            p.layers.mask = mesh.layers.mask;
            p.setMatrixAt(0, new THREE.Matrix4().makeTranslation(ctx.sim.playerX, 0, ctx.sim.playerZ));
            p.instanceMatrix.needsUpdate = true;
            fadeRoot.add(p);
          });
          if (fadeRoot.children.length > 0) {
            scene.add(fadeRoot);
            // K426 R2: Fade-Klone mit "-lf-hero-dim" in BEIDEN Renderzielen
            // (Leinwand/sRGB und Post-Ziel/sRGB-linear) backen. Bisher fehlte
            // die Renderziel-Variante (z. B. tl-n-q-110-...|k8fade) und linkte
            // auf dem Tablet beim ersten Ausblenden nach startBereit neu.
            // K475: nur anlegen (Link laeuft im Hintergrund weiter, wie bei
            // vatVariantenVorwaermen); das verdeckte Zeichnen blockierte auf
            // den Link und kostete ~660 ms im Startpaket.
            const rtFade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
            const vorZiel = renderer.getRenderTarget();
            if (typeof performance !== "undefined") performance.mark("lf-k475-fade-start");
            try {
              renderer.setRenderTarget(null);
              renderer.compile(fadeRoot, camera, scene);
              renderer.setRenderTarget(rtFade);
              renderer.compile(fadeRoot, camera, scene);
            } catch { /* defensiv */ } finally {
              renderer.setRenderTarget(vorZiel);
              rtFade.dispose();
            }
            if (typeof performance !== "undefined") performance.mark("lf-k475-fade-ende");
            // K426: verdeckt zeichnen (Uniforms/Attribute + GPU-Pipeline des
            // Fade-Klons warm); blockiert nur noch auf den wenigen Fade-Links.
            for (const p of fadeRoot.children) {
              try { zeichneObjektVerdeckt(renderer, scene, camera, p); } catch { /* defensiv */ }
            }
            scene.remove(fadeRoot);
            k426Gehalten.push(fadeRoot);
          }
        } catch { /* defensiv */ }
      }
      // K426 R2: Held-GLB-Material (Tablet-Lambert) exakt aus der Szene
      // verdeckt zeichnen; synthetischer Platzhalter traf den Schluessel nicht.
      if (tabletQuality && !ohneVorschau) {
        try {
          for (const id of ["mira", "kael"]) {
            const hero = scene.getObjectByName(`fig3d-${id}`);
            if (!hero) continue;
            const meshes: THREE.Mesh[] = [];
            hero.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
            for (const m of meshes) {
              try { zeichneObjektVerdeckt(renderer, scene, camera, m); } catch { /* defensiv */ }
            }
          }
        } catch { /* defensiv */ }
      }
      setLoading(0.93, "Waerme Szene …");
      await frameYield();
      // Ein verdeckter Vorschau-Frame backt Shadow-Map und Post-Shader.
      // Mondlicht/Schatten zuerst mit korrektem Ziel (Feldmitte) aufsetzen.
      if (!ohneVorschau) {
        performance.mark("lf-waerme-start");
        try { ctx.lighting.update(0); } catch { /* defensiv */ }
        performance.mark("lf-waerme-licht");
        ctx.lighting.lights.moon.shadow.needsUpdate = true;
        // K426: Schatten-Tiefen-/Distanzprogramm der echten VAT-Materialien
        // im selben Frame backen. K416 ueberspringt seinen Schatten-Durchlauf
        // ohne customDepthMaterial; der erste sichtbare Schattenwerfer
        // (Sim 0,8 s) legte sonst MeshDistance-/MeshDepthMaterial neu an.
        let schattenRoot: THREE.Group | null = null;
        if (!tabletQuality && !k426Aus.has("ohneSchatten")) {
          try {
            scene.traverse((o) => {
              if (schattenRoot) return;
              const mesh = o as THREE.InstancedMesh;
              if (!mesh.isInstancedMesh || !/^fig3d-.*-near(?:-v\d+)?$/.test(mesh.name || "")) return;
              if (!mesh.geometry?.getAttribute?.("aAnim")) return;
              const src = mesh.material as THREE.Material | undefined;
              if (!src) return;
              const p = new THREE.InstancedMesh(mesh.geometry, src, 1);
              if (mesh.instanceColor) p.instanceColor = mesh.instanceColor;
              p.count = 1;
              p.visible = true;
              p.castShadow = true;
              p.receiveShadow = false;
              p.frustumCulled = false;
              p.layers.mask = mesh.layers.mask;
              p.setMatrixAt(0, new THREE.Matrix4().makeTranslation(ctx.sim.playerX, 0, ctx.sim.playerZ));
              p.instanceMatrix.needsUpdate = true;
              const root = new THREE.Group();
              root.name = "k426-schatten-warm";
              root.add(p);
              scene.add(root);
              schattenRoot = root;
            });
          } catch { /* defensiv */ }
        }
        blendeLeereAus(scene);
        try { post.render(scene, camera, 0); } catch { /* defensiv */ }
        if (schattenRoot) {
          scene.remove(schattenRoot);
          k426Gehalten.push(schattenRoot);
        }
        performance.mark("lf-waerme-post");
        await frameYield();
      }
      // K407: PC waermt HUD-Glyphen/Overlay, die Schadenszahl-Leinwand und
      // die FX-Atlas-Textur vor (erste sichtbare Frames/Treffer sonst
      // 50-100 ms Stillstand).
      if (!tabletQuality) {
        try {
          const atlas = ctx.effects?.fx?.spriteAtlas;
          if (atlas && !atlas.ready && !atlas.failed) {
            const tA = performance.now();
            while (!atlas.ready && !atlas.failed && performance.now() - tA < 2000) {
              await new Promise<void>((r) => setTimeout(r, 20));
            }
          }
          if (atlas?.ready && atlas.texture) {
            renderer.initTexture(atlas.texture);
            ctx.effects.updateFx(0);
          }
        } catch { /* defensiv */ }
        try { ctx.hud.update(0); ctx.hud.update(0); } catch { /* defensiv */ }
        try { ctx.damageNumbers?.prewarm?.(); } catch { /* defensiv */ }
        await frameYield();
      }
      setLoading(1, "Fertig");
      // K475: Tablet startet die Frame-Schleife schon waehrend der 80-ms-Warte
      // verdeckt, damit JIT/erste Frames vor startBereit warm sind (die
      // 59/71-ms-Abstaende direkt nach Start verschwinden, ohne Zeit zu kosten).
      if (tabletQuality) {
        clock.bootReady = true;
        clock.last = performance.now();
        if (!clock.contextLost && !clock.appHidden) scheduleFrame();
      }
      await new Promise<void>((res) => setTimeout(res, 80));
    } catch (e) {
      console.warn("[prewarm] uebersprungen:", e);
    } finally {
      if (ctx.loadingEl && !tabletQuality) {
        // K407: PC laesst die ersten sichtbaren Frames (~200 ms) noch hinter
        // dem Ladebild laufen, damit Compositor/GPU/HUD vor der Messung warm sind.
        const overlay = ctx.loadingEl;
        setTimeout(() => { overlay.style.display = "none"; }, 200);
      } else if (ctx.loadingEl) ctx.loadingEl.style.display = "none";
      if (startBalken) {
        setzeBalken(1);
        startBalken.style.opacity = "0";
        const b = startBalken;
        setTimeout(() => b.remove(), 260);
      }
      for (const o of warmHalten) o.parent?.remove(o);
      for (const o of sammleOrtMeshes()) ortMeshesVorher.add(o);
      hochladen.setModus("spiel");
      // K522: am Tablet nur ein Upload-Stueck je Bild (GPU-Upload blockiert
      // sonst in Buendeln 50-200 ms, K522-Lastprobe 1:15).
      if (tabletQuality) hochladen.setBudget(0.01);
      ctx.startBereit = true;
      if (typeof performance !== "undefined") performance.mark("lf-startbereit");
      if (!clock.bootReady) {
        clock.bootReady = true;
        clock.last = performance.now();
        if (!clock.contextLost && !clock.appHidden) scheduleFrame();
      }
      // K355: Ton, fx-bake und FX-Atlas erst NACH startBereit anstossen.
      setTimeout(() => {
        setzeLadePhase(false);
        gibBilderFrei();
        meldeStartBereit();
        hochladenShaderHintergrundGestaffelt(renderer, scene, camera, shaderRest);
        ctx.figures.figure3d.ladeNachStart?.();
        // K426 R2: K416-Klassenpreload (erste 5 Minuten) erst nach startBereit
        // ueber die 3-ms-Schlange laden, nicht im Startpaket. 30 s Abstand,
        // damit der 25-s-Tabletblock (0 neue Programme) nicht belastet wird.
        if (!tabletQuality) setTimeout(() => {
          void import("../licht/vatVorwaermen").then((m) => m.klassenNachStart(ctx)).catch(() => {});
        }, 30000);
      }, 0);
    }
  })();
  void prewarmPromise.catch((e) => console.warn("[prewarm] abgebrochen:", e));
  ctx.prewarmPromise = prewarmPromise;
  ctx.loop = { frame, prewarmPromise, finishMs: () => ({ avg: finishAvg, max: finishMax }) };
  return ctx.loop;
}
