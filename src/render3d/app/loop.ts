/** Frame-Schleife, Prewarm und Kontextverlust; ruft die Module in fester Reihenfolge. */
import type { AppContext } from "./context";
import { Messung } from "../messung";
import { pxToM } from "../../sim/units";
import { requestCappedFrame } from "../../ui/frameCap";
import { requestVsyncFrame } from "../../ui/frameCap";
import { createUltraRuntime } from "../quality/ultraRuntime";

export function createLoop(ctx: AppContext) {
  const { profile, q, renderer, scene, camera, post, source, sim, bindSource, playerCombat, canvas, lowRes, metrics } = ctx;
  const tabletQuality = profile.tablet;
  const usePost = profile.usePost;
  const probe = profile.probe;
  const clock = ctx.clock;
  // Tablet: feste 30 FPS im 60-Hz-rAF. Schwelle 27 ms statt "jeden zweiten
  // rAF ueberspringen": faellt ein vsync aus (Android-Compositor), wuerde der
  // naechste rAF uebersprungen und ein 50-ms-Bild entstehen; so wird bei
  // 33,4 ms gezeichnet. Debug ?hz=60.
  const tabletHalfRate = q.get("hz") !== "60";
  const TABLET_FRAME_MS = 1000 / 30;
  let tabletNextAt = 0;
  const probeFinish = q.get("finish") === "1";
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
      if (tabletNextAt === 0) tabletNextAt = now;
      if (now < tabletNextAt - 6) {
        clock.rafId = requestVsyncFrame(frame);
        return;
      }
      tabletNextAt = now + TABLET_FRAME_MS;
    }
    const t0 = performance.now();
    const realDt = Math.min(0.1, (now - clock.last) / 1000);
    clock.last = now;
    const timeScale = typeof window !== "undefined"
      ? ((window as unknown as { __lfTimeScale?: number }).__lfTimeScale ?? 1)
      : 1;
    let dt = realDt * Math.max(1, Math.min(60, timeScale));
    if (flow?.paused) dt = 0;
    renderer.info.reset();
    const tSec = source.animTime();
    ctx.frame = { tSec, dt, realDt, now };
    ctx.hud.tickClock(dt);
    ctx.hud.takeResolution();
    const levelupPaused = playerCombat && ctx.hud.levelupFeed.open;
    ctx.frame.levelupPaused = levelupPaused;
    ctx.input.update(dt);
    if (!levelupPaused) source.advance(dt);
    ctx.cameraSetup.applyMockPlayer(now, dt, sim, ctx.anchor);
    ctx.effects.observeTicks(source.tickNow?.() ?? 0);
    ctx.effects.setLevelUpAnchor();
    ctx.lighting.update(dt);
    ctx.figures.updateBillboardsAndFigures(dt);
    ctx.hud.powerupsLayer.stepSim(dt);
    ctx.hud.powerupsLayer.render(pxToM(sim.playerX), pxToM(sim.playerZ), ctx.lighting.lights.lantern.position, tSec);
    ctx.effects.updatePickupsAndChest(dt);
    ctx.figures.updateBossesAndHero(dt);
    ctx.cameraSetup.update(dt);
    ctx.cameraSetup.updateWorldRim();
    ctx.effects.updateFx(dt);
    ctx.world.update(dt);
    ctx.figures.upgradeFigureTextures();
    ultra?.update(dt);
    const tPost = performance.now();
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
    metrics.postTSec = tSec;
    ctx.effects.updateDamageNumbers(dt);
    const postJs = performance.now() - tPost;
    metrics.postRenderAvg = metrics.postRenderAvg * 0.95 + postJs * 0.05;
    if (postJs > metrics.postRenderMax) metrics.postRenderMax = postJs;
    ctx.hud.update(dt);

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
    if (ctx.statusEl) {
      const info = renderer.info;
      ctx.statusEl.textContent =
        `render3d sight | sim ${source.label} | ${source.enemyCount?.() ?? sim.count} enemies | calls ${info.render.calls} tris ${info.render.triangles}`;
    }
    flow?.update(realDt);
    messung?.tick(now);
    const js = performance.now() - t0;
    metrics.jsAvg = metrics.jsAvg * 0.95 + js * 0.05;
    if (js > metrics.jsMax) metrics.jsMax = js;
    ctx.resolution.updateDynRes(dt);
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

  const prewarmOn = profile.prewarmOn;
  const prewarmPromise: Promise<void> = (async () => {
    if (!prewarmOn) {
      if (ctx.loadingEl) ctx.loadingEl.style.display = "none";
      clock.bootReady = true;
      clock.last = performance.now();
      if (!clock.contextLost && !clock.appHidden) scheduleFrame();
      return;
    }
    // K62: Auch auf dem PC startet der Lauf erst, wenn die Modelle der Welt
    // geladen sind (Ladebild statt grauer Platzhalter in den ersten Sekunden).
    if (ctx.loadingEl) ctx.loadingEl.style.display = "flex";
    const frameYield = () => new Promise<void>((res) => requestAnimationFrame(() => res()));
    try {
      ctx.setLoading(0.02, "Lade Welt …");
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
        ctx.setLoading(0.05 + 0.42 * (done / total), "Lade Welt …");
      })));
      if (!tabletQuality) {
        ctx.setLoading(1, "Fertig");
        await new Promise<void>((res) => setTimeout(res, 80));
        return;
      }
      await frameYield();
      const textures = new Set<any>();
      const addTex = (t: unknown): void => {
        const tex = t as any;
        if (!tex || !tex.isTexture) return;
        if (!tex.image && !tex.isCompressedTexture) return;
        textures.add(tex);
      };
      scene.traverse((o) => {
        const anyO = o as any;
        addTex(anyO.userData?.vatTexture);
        const mats = Array.isArray(anyO.material) ? anyO.material : anyO.material ? [anyO.material] : [];
        for (const m of mats) {
          const mm = m as Record<string, unknown>;
          for (const k of Object.keys(mm)) addTex(mm[k]);
          const uniforms = (m as any).uniforms as Record<string, { value: unknown }> | undefined;
          if (uniforms) for (const u of Object.values(uniforms)) addTex(u?.value);
        }
      });
      if (scene.environment) addTex(scene.environment);
      const list = [...textures];
      ctx.setLoading(0.48, "Lade Texturen …");
      await frameYield();
      for (let i = 0; i < list.length; i++) {
        try { renderer.initTexture(list[i]); } catch { /* defensiv */ }
        if ((i & 1) === 1 || i === list.length - 1) {
          ctx.setLoading(0.48 + 0.34 * ((i + 1) / Math.max(1, list.length)), "Lade Texturen …");
          await frameYield();
        }
      }
      ctx.setLoading(0.84, "Backe Shader …");
      await frameYield();
      try { await renderer.compileAsync(scene, camera); } catch { /* defensiv */ }
      ctx.setLoading(0.93, "Waerme Szene …");
      await frameYield();
      // Ein verdeckter Vorschau-Frame backt Shadow-Map und Post-Shader.
      // Mondlicht/Schatten zuerst mit korrektem Ziel (Feldmitte) aufsetzen.
      try { ctx.lighting.update(0); } catch { /* defensiv */ }
      ctx.lighting.lights.moon.shadow.needsUpdate = true;
      try { post.render(scene, camera, 0); } catch { /* defensiv */ }
      await frameYield();
      ctx.setLoading(1, "Fertig");
      await new Promise<void>((res) => setTimeout(res, 80));
    } catch (e) {
      console.warn("[prewarm] uebersprungen:", e);
    } finally {
      if (ctx.loadingEl) ctx.loadingEl.style.display = "none";
      clock.bootReady = true;
      clock.last = performance.now();
      if (!clock.contextLost && !clock.appHidden) scheduleFrame();
    }
  })();
  void prewarmPromise.catch(() => {});
  ctx.prewarmPromise = prewarmPromise;
  ctx.loop = { frame, prewarmPromise, finishMs: () => ({ avg: finishAvg, max: finishMax }) };
  return ctx.loop;
}
